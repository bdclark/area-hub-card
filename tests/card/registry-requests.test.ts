// @vitest-environment jsdom
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { AreaHubCardEditor } from "../../src/card/editor/area-hub-card-editor";
import { AreaHubCard } from "../../src/card/area-hub-card";
import { watchLabels } from "../../src/card/label-registry";
import { field } from "./editor/editor-form-helper";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
const classes = (values: string[]) => ({ numeric_device_classes: values });
function hassFor(
  connection: unknown,
  callWS?: (message: unknown) => Promise<unknown>,
) {
  return {
    connection,
    ...(callWS ? { callWS } : {}),
    areas: { kitchen: { name: "Kitchen" } },
    devices: {},
    entities: {
      "sensor.lux": { area_id: "kitchen" },
      "sensor.power": { area_id: "kitchen" },
      "switch.labeled": { area_id: "kitchen", labels: ["lighting"] },
    },
    states: {
      "sensor.lux": {
        state: "10",
        attributes: { device_class: "illuminance" },
      },
      "sensor.power": { state: "5", attributes: { device_class: "power" } },
      "switch.labeled": { state: "on", attributes: {} },
    },
  };
}
async function settle(editor?: AreaHubCardEditor) {
  await vi.advanceTimersByTimeAsync(0);
  if (editor?.isConnected) await editor.updateComplete;
}
async function makeEditor(hass: unknown) {
  const editor = new AreaHubCardEditor();
  editor.setConfig({ area: "kitchen", light_switch_label: "lighting" });
  editor.hass = hass;
  document.body.append(editor);
  await settle(editor);
  return editor;
}
function options(editor: AreaHubCardEditor, name = "sensor_classes") {
  const select = field(editor, name)?.selector.select as {
    options: { value: string; label: string }[];
  };
  return select.options;
}
beforeAll(() => {
  for (const tag of [
    "ha-form",
    "hui-card-features",
    "hui-card-features-editor",
  ]) {
    if (!customElements.get(tag))
      customElements.define(tag, class extends HTMLElement {});
  }
});
beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  document.body.replaceChildren();
  vi.useRealTimers();
});

describe("numeric class request recovery", () => {
  it.each(["rejection", "throw", "malformed response"])(
    "retries after %s without retrying on every HA update",
    async (failure) => {
      const callWS = vi.fn().mockResolvedValue(classes(["illuminance"]));
      if (failure === "rejection")
        callWS.mockRejectedValueOnce(new Error("temporary failure"));
      else if (failure === "throw")
        callWS.mockImplementationOnce(() => {
          throw new Error("temporary failure");
        });
      else callWS.mockResolvedValueOnce({ unexpected: true });
      const hass = hassFor({}, callWS);
      const editor = await makeEditor(hass);
      const changed = vi.fn();
      editor.addEventListener("config-changed", changed);
      expect(callWS).toHaveBeenCalledTimes(1);
      expect(options(editor).map((item) => item.value)).not.toContain(
        "illuminance",
      );
      for (let i = 0; i < 20; i++) editor.hass = { ...hass };
      await vi.advanceTimersByTimeAsync(4999);
      expect(callWS).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(1);
      await editor.updateComplete;
      expect(callWS).toHaveBeenCalledTimes(2);
      expect(options(editor).map((item) => item.value)).toContain(
        "illuminance",
      );
      await vi.advanceTimersByTimeAsync(10000);
      expect(callWS).toHaveBeenCalledTimes(2);
      expect(changed).not.toHaveBeenCalled();
    },
  );

  it("keeps a single request pending and caches success across same-connection updates", async () => {
    const pending = deferred<unknown>();
    const callWS = vi.fn(() => pending.promise);
    const hass = hassFor({}, callWS);
    const editor = await makeEditor(hass);
    for (let i = 0; i < 20; i++) editor.hass = { ...hass };
    await settle(editor);
    expect(callWS).toHaveBeenCalledTimes(1);
    pending.resolve(classes(["illuminance"]));
    await settle(editor);
    for (let i = 0; i < 20; i++) editor.hass = { ...hass };
    await settle(editor);
    expect(callWS).toHaveBeenCalledTimes(1);
    editor.remove();
    document.body.append(editor);
    await settle(editor);
    expect(callWS).toHaveBeenCalledTimes(1);
    expect(options(editor).map((item) => item.value)).toContain("illuminance");
  });

  it.each(["success", "failure"])(
    "ignores an old connection's late %s after a newer success",
    async (result) => {
      const old = deferred<unknown>();
      const oldWS = vi.fn(() => old.promise);
      const editor = await makeEditor(hassFor({}, oldWS));
      const newWS = vi.fn(async () => classes(["illuminance"]));
      editor.hass = hassFor({}, newWS);
      await settle(editor);
      expect(newWS).toHaveBeenCalledTimes(1);
      expect(options(editor).map((item) => item.value)).toContain(
        "illuminance",
      );
      if (result === "success") old.resolve(classes(["power"]));
      else old.reject(new Error("old connection failed"));
      await settle(editor);
      await vi.advanceTimersByTimeAsync(10000);
      expect(options(editor).map((item) => item.value)).toContain(
        "illuminance",
      );
      expect(options(editor).map((item) => item.value)).not.toContain("power");
      expect(newWS).toHaveBeenCalledTimes(1);
    },
  );

  it.each(["success", "failure"])(
    "ignores a late %s after disconnect and loads on reconnect",
    async (result) => {
      const pending = deferred<unknown>();
      const callWS = vi
        .fn()
        .mockReturnValueOnce(pending.promise)
        .mockResolvedValue(classes(["illuminance"]));
      const editor = await makeEditor(hassFor({}, callWS));
      editor.remove();
      const update = vi.spyOn(editor, "requestUpdate");
      if (result === "success") pending.resolve(classes(["power"]));
      else pending.reject(new Error("disconnected"));
      await settle();
      expect(update).not.toHaveBeenCalled();
      expect(vi.getTimerCount()).toBe(0);
      document.body.append(editor);
      await settle(editor);
      expect(callWS).toHaveBeenCalledTimes(2);
      expect(options(editor).map((item) => item.value)).toContain(
        "illuminance",
      );
      expect(options(editor).map((item) => item.value)).not.toContain("power");
    },
  );

  it("cancels a scheduled retry on disconnect", async () => {
    const callWS = vi
      .fn()
      .mockRejectedValueOnce(new Error("temporary"))
      .mockResolvedValue(classes(["illuminance"]));
    const editor = await makeEditor(hassFor({}, callWS));
    editor.remove();
    await vi.advanceTimersByTimeAsync(10000);
    expect(callWS).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
    document.body.append(editor);
    await settle(editor);
    expect(callWS).toHaveBeenCalledTimes(2);
  });

  it("replaces a failed connection immediately and cancels its scheduled retry", async () => {
    const oldWS = vi.fn().mockRejectedValue(new Error("closed"));
    const editor = await makeEditor(hassFor({}, oldWS));
    const newWS = vi.fn(async () => classes(["illuminance"]));
    editor.hass = hassFor({}, newWS);
    await settle(editor);
    expect(newWS).toHaveBeenCalledTimes(1);
    expect(options(editor).map((item) => item.value)).toContain("illuminance");
    await vi.advanceTimersByTimeAsync(10000);
    expect(oldWS).toHaveBeenCalledTimes(1);
    expect(newWS).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });
});

function labelWatch(
  requests: ReturnType<typeof deferred<unknown>>[],
  subscription?: ReturnType<typeof deferred<unknown>>,
) {
  let event!: () => void;
  const stop = vi.fn();
  const sendMessagePromise = vi.fn();
  requests.forEach((request) =>
    sendMessagePromise.mockReturnValueOnce(request.promise),
  );
  const updates: (ReadonlyMap<string, string> | undefined)[] = [];
  const dispose = watchLabels(
    {
      connection: {
        sendMessagePromise,
        subscribeEvents: (callback: () => void) => {
          event = callback;
          return subscription?.promise ?? Promise.resolve(stop);
        },
      },
    },
    (labels) => updates.push(labels),
  );
  return { changed: () => event(), stop, sendMessagePromise, updates, dispose };
}
const labels = (name: string) => [{ label_id: "lighting", name }];

describe("label registry response ordering", () => {
  it("does not start requests or subscriptions after immediate disposal", async () => {
    const sendMessagePromise = vi.fn();
    const subscribeEvents = vi.fn();
    const updates = vi.fn();
    const dispose = watchLabels(
      { connection: { sendMessagePromise, subscribeEvents } },
      updates,
    );
    dispose();
    await settle();
    expect(sendMessagePromise).not.toHaveBeenCalled();
    expect(subscribeEvents).not.toHaveBeenCalled();
    expect(updates).not.toHaveBeenCalled();
  });

  it.each(["success", "failure"])(
    "ignores an earlier request's late %s after a newer success",
    async (result) => {
      const first = deferred<unknown>();
      const second = deferred<unknown>();
      const watch = labelWatch([first, second]);
      await settle();
      watch.changed();
      await settle();
      expect(watch.sendMessagePromise).toHaveBeenCalledTimes(2);
      second.resolve(labels("New label"));
      await settle();
      if (result === "success") first.resolve(labels("Old label"));
      else first.reject(new Error("old request failed"));
      await settle();
      expect(watch.updates).toHaveLength(1);
      expect(watch.updates[0]?.get("lighting")).toBe("New label");
      watch.dispose();
    },
  );

  it("recovers from the latest request failure on a subsequent registry event", async () => {
    const first = deferred<unknown>();
    const second = deferred<unknown>();
    const third = deferred<unknown>();
    const watch = labelWatch([first, second, third]);
    await settle();
    watch.changed();
    await settle();
    second.reject(new Error("current request failed"));
    await settle();
    first.resolve(labels("Stale"));
    await settle();
    expect(watch.updates).toEqual([undefined]);
    watch.changed();
    await settle();
    third.resolve(labels("Restored"));
    await settle();
    expect(watch.updates.at(-1)?.get("lighting")).toBe("Restored");
    watch.dispose();
  });

  it.each(["success", "failure"])(
    "ignores a late %s and cleans up a subscription resolved after disposal",
    async (result) => {
      const pending = deferred<unknown>();
      const subscription = deferred<unknown>();
      const watch = labelWatch([pending], subscription);
      await settle();
      watch.dispose();
      if (result === "success") pending.resolve(labels("Obsolete"));
      else pending.reject(new Error("disposed"));
      subscription.resolve(watch.stop);
      await settle();
      watch.changed();
      await settle();
      watch.dispose();
      await settle();
      expect(watch.updates).toHaveLength(0);
      expect(watch.sendMessagePromise).toHaveBeenCalledTimes(1);
      expect(watch.stop).toHaveBeenCalledTimes(1);
    },
  );

  it("contains synchronous transport failures", async () => {
    const updates = vi.fn();
    const dispose = watchLabels(
      {
        connection: {
          sendMessagePromise: () => {
            throw new Error("closed");
          },
          subscribeEvents: () => {
            throw new Error("closed");
          },
        },
      },
      updates,
    );
    await settle();
    expect(updates).toHaveBeenCalledWith(undefined);
    dispose();
    await settle();
  });
});

describe("label connection replacement", () => {
  it("updates both card activation and editor labels, then clears them when the connection disappears", async () => {
    const connection = {
      sendMessagePromise: vi.fn(async () => labels("Current label")),
      subscribeEvents: vi.fn(async () => vi.fn()),
    };
    const hass = hassFor(connection);
    const editor = await makeEditor(hass);
    const card = new AreaHubCard();
    card.setConfig({ area: "kitchen", light_switch_label: "lighting" });
    card.hass = hass;
    document.body.append(card);
    await settle(editor);
    await card.updateComplete;
    expect(
      card
        .shadowRoot!.querySelector(".icon-target")!
        .classList.contains("active"),
    ).toBe(true);
    expect(
      options(editor, "light_switch_label").map((item) => item.label),
    ).toContain("Current label");
    const missing = { ...hass, connection: undefined };
    editor.hass = missing;
    card.hass = missing;
    await settle(editor);
    await card.updateComplete;
    expect(
      card
        .shadowRoot!.querySelector(".icon-target")!
        .classList.contains("active"),
    ).toBe(false);
    expect(
      options(editor, "light_switch_label").map((item) => item.label),
    ).not.toContain("Current label");
  });
});
