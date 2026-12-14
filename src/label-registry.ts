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
  const refresh = () => {
    void Promise.resolve(
      sendMessagePromise({ type: "config/label_registry/list" }),
    )
      .then((response: unknown) => {
        if (!active) return;
        onChange(
          new Map(
            Array.isArray(response)
              ? response
                  .filter(isRecord)
                  .flatMap((entry) =>
                    typeof entry.label_id === "string" &&
                    typeof entry.name === "string"
                      ? [[entry.label_id, entry.name] as [string, string]]
                      : [],
                  )
              : [],
          ),
        );
      })
      .catch(() => {
        if (active) onChange(undefined);
      });
  };
  refresh();
  const unsubscribe = Promise.resolve(
    subscribeEvents(refresh, "label_registry_updated"),
  ).catch(() => undefined);
  return () => {
    active = false;
    void unsubscribe.then((stop: unknown) => {
      if (typeof stop === "function") stop();
    });
  };
}
