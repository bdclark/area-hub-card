import { isRecord } from "./config";

export function watchLabels(
  hass: unknown,
  onChange: (labels: ReadonlyMap<string, string> | undefined) => void,
): () => void {
  if (!isRecord(hass) || !isRecord(hass.connection)) return () => {};
  const connection = hass.connection;
  if (
    typeof connection.sendMessagePromise !== "function" ||
    typeof connection.subscribeEvents !== "function"
  )
    return () => {};
  const sendMessagePromise = connection.sendMessagePromise.bind(
    connection,
  ) as (message: { type: string }) => Promise<unknown>;
  const subscribeEvents = connection.subscribeEvents.bind(connection) as (
    callback: () => void,
    eventType: string,
  ) => Promise<unknown>;

  let active = true;
  let generation = 0;
  const refresh = () => {
    if (!active) return;
    const request = ++generation;
    // A registry event can overlap an earlier list request. Only the newest
    // request may publish either data or an unavailable result.
    void Promise.resolve()
      .then(() =>
        active
          ? sendMessagePromise({ type: "config/label_registry/list" })
          : undefined,
      )
      .then((response: unknown) => {
        if (!active || request !== generation) return;
        if (!Array.isArray(response))
          throw new Error("Invalid label registry response");
        onChange(
          new Map(
            response
              .filter(isRecord)
              .flatMap((entry) =>
                typeof entry.label_id === "string" &&
                typeof entry.name === "string"
                  ? [[entry.label_id, entry.name] as [string, string]]
                  : [],
              ),
          ),
        );
      })
      .catch(() => {
        if (active && request === generation) onChange(undefined);
      });
  };
  refresh();
  const unsubscribe = Promise.resolve()
    .then(() =>
      active ? subscribeEvents(refresh, "label_registry_updated") : undefined,
    )
    .catch(() => undefined);
  return () => {
    if (!active) return;
    active = false;
    generation++;
    void unsubscribe
      .then((stop: unknown) => {
        if (typeof stop === "function") stop();
      })
      .catch(() => undefined);
  };
}
