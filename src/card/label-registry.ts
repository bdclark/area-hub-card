import { isRecord } from "../shared/is-record";

function createLabelWatcher(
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
  const addReady =
    typeof connection.addEventListener === "function"
      ? connection.addEventListener.bind(connection)
      : undefined;
  const removeReady =
    typeof connection.removeEventListener === "function"
      ? connection.removeEventListener.bind(connection)
      : undefined;
  if (addReady && removeReady) addReady("ready", refresh);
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
    if (addReady && removeReady) removeReady("ready", refresh);
    void unsubscribe
      .then((stop: unknown) => {
        if (typeof stop === "function") stop();
      })
      .catch(() => undefined);
  };
}

interface SharedLabels {
  listeners: Set<(labels: ReadonlyMap<string, string> | undefined) => void>;
  loaded: boolean;
  value: ReadonlyMap<string, string> | undefined;
  stop: () => void;
}

const sharedLabels = new WeakMap<object, SharedLabels>();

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
  let shared = sharedLabels.get(connection);
  if (!shared) {
    shared = {
      listeners: new Set(),
      loaded: false,
      value: undefined,
      stop: () => {},
    };
    sharedLabels.set(connection, shared);
    const entry = shared;
    entry.stop = createLabelWatcher(hass, (labels) => {
      entry.loaded = true;
      entry.value = labels;
      entry.listeners.forEach((listener) => listener(labels));
    });
  }
  const entry = shared;
  let active = true;
  const listener = (labels: ReadonlyMap<string, string> | undefined) => {
    if (active) onChange(labels);
  };
  entry.listeners.add(listener);
  if (entry.loaded) listener(entry.value);
  return () => {
    if (!active) return;
    active = false;
    entry.listeners.delete(listener);
    if (!entry.listeners.size) {
      // Discard the snapshot with the final subscriber. A later mount reloads
      // rather than reusing data that may have changed while nobody was watching.
      sharedLabels.delete(connection);
      entry.stop();
    }
  };
}
