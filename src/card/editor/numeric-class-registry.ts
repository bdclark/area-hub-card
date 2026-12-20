import { isRecord } from "../../shared/is-record";

type RequestStatus = "idle" | "pending" | "success" | "failed";
const RETRY_DELAY_MS = 5000;

export class NumericClassRegistry {
  private active = false;
  private identity: unknown;
  private send: (() => Promise<unknown>) | undefined;
  private status: RequestStatus = "idle";
  private generation = 0;
  private retry: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly changed: (classes: readonly string[] | undefined) => void,
  ) {}

  update(hass: unknown): void {
    const client =
      isRecord(hass) && typeof hass.callWS === "function" ? hass : undefined;
    const identity = client ? (client.connection ?? client.callWS) : undefined;
    if (identity !== this.identity) {
      this.cancel();
      this.identity = identity;
      this.status = "idle";
      this.changed(undefined);
    }
    const callWS = client?.callWS;
    this.send =
      typeof callWS === "function"
        ? () =>
            callWS.call(client, {
              type: "sensor/numeric_device_classes",
            }) as Promise<unknown>
        : undefined;
    this.load();
  }

  connect(): void {
    this.active = true;
    this.load();
  }

  disconnect(): void {
    this.active = false;
    this.cancel();
  }

  private cancel(): void {
    this.generation++;
    clearTimeout(this.retry);
    this.retry = undefined;
    // Successful data remains cached for this connection when the editor is
    // temporarily detached to show a nested feature editor.
    if (this.status !== "success") this.status = "idle";
  }

  private current(generation: number): boolean {
    return this.active && generation === this.generation;
  }

  private load(): void {
    if (!this.active || !this.send || this.status !== "idle") return;
    const send = this.send;
    const generation = this.generation;
    this.status = "pending";
    void Promise.resolve()
      .then(() => (this.current(generation) ? send() : undefined))
      .then((response: unknown) => {
        if (!this.current(generation)) return;
        if (
          !isRecord(response) ||
          !Array.isArray(response.numeric_device_classes)
        ) {
          throw new Error("Invalid numeric device-class response");
        }
        this.status = "success";
        this.changed(
          response.numeric_device_classes.filter(
            (item): item is string => typeof item === "string",
          ),
        );
      })
      .catch(() => {
        if (!this.current(generation)) return;
        this.status = "failed";
        this.changed(undefined);
        // State updates may arrive frequently. Retry on this timer, rather than
        // turning each hass assignment into another websocket request.
        this.retry = setTimeout(() => {
          if (!this.current(generation)) return;
          this.retry = undefined;
          this.status = "idle";
          this.load();
        }, RETRY_DELAY_MS);
      });
  }
}
