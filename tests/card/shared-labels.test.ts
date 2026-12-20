// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AreaHubCard } from "../../src/card/area-hub-card";
import { AreaHubCardEditor } from "../../src/card/editor/area-hub-card-editor";
import { watchLabels } from "../../src/card/label-registry";
import { change } from "./editor/editor-form-helper";

const labels = [{ label_id: "lighting", name: "Lighting" }];
function connection() {
  const events = new Map<string, () => void>();
  const stop = vi.fn();
  return {
    events,
    stop,
    sendMessagePromise: vi.fn(async () => labels),
    subscribeEvents: vi.fn(
      async (callback: () => void): Promise<() => void> => {
        events.set("labels", callback);
        return stop;
      },
    ),
    addEventListener: vi.fn((name: string, callback: () => void) => {
      events.set(name, callback);
    }),
    removeEventListener: vi.fn((name: string) => {
      events.delete(name);
    }),
  };
}
const hassFor = (conn: unknown) => ({
  connection: conn,
  areas: { kitchen: { name: "Kitchen" } },
  devices: {},
  entities: { "switch.a": { area_id: "kitchen", labels: ["lighting"] } },
  states: { "switch.a": { state: "on", attributes: {} } },
});
async function flush() {
  await new Promise((resolve) => setTimeout(resolve, 0));
}
function card(hass: unknown, config: Record<string, unknown> = {}) {
  const card = new AreaHubCard();
  card.hass = hass;
  card.setConfig({ area: "kitchen", ...config });
  document.body.append(card);
  return card;
}
beforeAll(() => {
  for (const tag of [
    "ha-form",
    "hui-card-features",
    "hui-card-features-editor",
  ])
    if (!customElements.get(tag))
      customElements.define(tag, class extends HTMLElement {});
});
afterEach(() => document.body.replaceChildren());

describe("shared label subscriptions", () => {
  it("keeps pending work for remaining listeners and cleans up a late subscription", async () => {
    let finish!: (value: typeof labels) => void;
    let subscribed!: (value: () => void) => void;
    const conn = connection();
    conn.sendMessagePromise.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    conn.subscribeEvents.mockReturnValueOnce(
      new Promise((resolve) => {
        subscribed = resolve;
      }),
    );
    const a = vi.fn(),
      b = vi.fn();
    const stopA = watchLabels(hassFor(conn), a);
    const stopB = watchLabels(hassFor(conn), b);
    await flush();
    stopA();
    finish(labels);
    await flush();
    expect(a).not.toHaveBeenCalled();
    expect(b).toHaveBeenCalledTimes(1);
    stopB();
    subscribed(conn.stop);
    await flush();
    expect(conn.stop).toHaveBeenCalledTimes(1);
    expect(conn.sendMessagePromise).toHaveBeenCalledTimes(1);
  });

  it("shares pending work, cached labels, and refreshes until the final listener leaves", async () => {
    const conn = connection();
    const a = vi.fn();
    const b = vi.fn();
    const c = vi.fn();
    const stopA = watchLabels(hassFor(conn), a);
    const stopB = watchLabels(hassFor(conn), b);
    await flush();
    const stopC = watchLabels(hassFor(conn), c);
    expect(c.mock.calls[0]?.[0].get("lighting")).toBe("Lighting");
    expect(conn.sendMessagePromise).toHaveBeenCalledTimes(1);
    expect(conn.subscribeEvents).toHaveBeenCalledTimes(1);
    stopA();
    stopA();
    conn.events.get("labels")!();
    await flush();
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(2);
    expect(c).toHaveBeenCalledTimes(2);
    stopB();
    await flush();
    expect(conn.stop).not.toHaveBeenCalled();
    stopC();
    await flush();
    expect(conn.stop).toHaveBeenCalledTimes(1);
    expect(conn.removeEventListener).toHaveBeenCalledWith(
      "ready",
      expect.any(Function),
    );
    const stopNew = watchLabels(hassFor(conn), vi.fn());
    await flush();
    expect(conn.sendMessagePromise).toHaveBeenCalledTimes(3);
    expect(conn.subscribeEvents).toHaveBeenCalledTimes(2);
    stopNew();
  });

  it("refreshes on reconnect without adding another registry subscription", async () => {
    const conn = connection();
    const updated = vi.fn();
    const stop = watchLabels(hassFor(conn), updated);
    await flush();
    conn.sendMessagePromise.mockResolvedValueOnce([]);
    conn.events.get("ready")!();
    await flush();
    expect(conn.subscribeEvents).toHaveBeenCalledTimes(1);
    expect(updated.mock.calls.at(-1)?.[0].size).toBe(0);
    stop();
  });

  it("treats two registrations of the same callback as separate consumers", async () => {
    const conn = connection();
    const callback = vi.fn();
    const a = watchLabels(hassFor(conn), callback);
    const b = watchLabels(hassFor(conn), callback);
    await flush();
    a();
    callback.mockClear();
    conn.events.get("labels")!();
    await flush();
    expect(callback).toHaveBeenCalledTimes(1);
    expect(conn.stop).not.toHaveBeenCalled();
    b();
  });

  it("isolates connections while an old connection still has another consumer", async () => {
    const old = connection();
    const next = connection();
    const oldChanged = vi.fn();
    const nextChanged = vi.fn();
    const stopOld = watchLabels(hassFor(old), oldChanged);
    const stopNext = watchLabels(hassFor(next), nextChanged);
    await flush();
    next.sendMessagePromise.mockResolvedValueOnce([]);
    next.events.get("labels")!();
    await flush();
    expect(oldChanged.mock.calls.at(-1)?.[0].size).toBe(1);
    expect(nextChanged.mock.calls.at(-1)?.[0].size).toBe(0);
    stopNext();
    await flush();
    expect(old.stop).not.toHaveBeenCalled();
    stopOld();
  });

  it("subscribes cards only for labeled area lighting and shares the editor picker", async () => {
    const conn = connection();
    const hass = hassFor(conn);
    const a = card(hass);
    const b = card(hass, {
      icon_state_source: "none",
      light_switch_label: "lighting",
    });
    const editor = new AreaHubCardEditor();
    editor.hass = hass;
    editor.setConfig({ area: "kitchen", icon_state_source: "none" });
    document.body.append(editor);
    await flush();
    expect(conn.subscribeEvents).not.toHaveBeenCalled();
    a.setConfig({ area: "kitchen", light_switch_label: "lighting" });
    editor.setConfig({ area: "kitchen" });
    await flush();
    expect(conn.sendMessagePromise).toHaveBeenCalledTimes(1);
    expect(
      a.shadowRoot!.querySelector(".icon-target")!.classList.contains("active"),
    ).toBe(true);
    a.setConfig({
      area: "kitchen",
      icon_state_source: "entity",
      icon_state_entity: "switch.a",
      light_switch_label: "lighting",
    });
    await flush();
    expect(conn.stop).not.toHaveBeenCalled();
    // Entity mode starts as an incomplete visual draft, without emitting a save.
    change(editor, { icon_state_source: "entity" });
    await flush();
    expect(conn.stop).toHaveBeenCalledTimes(1);
    b.setConfig({ area: "kitchen", light_switch_label: "lighting" });
    await flush();
    expect(conn.subscribeEvents).toHaveBeenCalledTimes(2);
    expect(() => b.setConfig({ area: "" })).toThrow();
    await flush();
    expect(conn.stop).toHaveBeenCalledTimes(2);
  });
});
