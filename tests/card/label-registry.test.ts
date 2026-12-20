import { describe, expect, it, vi } from "vitest";
import { LabelSubscription } from "../../src/card/label-registry";

function connection(labels: { label_id: string; name: string }[]) {
  const stop = vi.fn();
  return {
    stop,
    sendMessagePromise: vi.fn(async () => labels),
    subscribeEvents: vi.fn(async () => stop),
  };
}

async function flush() {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

describe("LabelSubscription", () => {
  it("loads labels and their IDs, then reports the change", async () => {
    const changed = vi.fn();
    const subscription = new LabelSubscription(changed);
    subscription.update({
      connection: connection([{ label_id: "lighting", name: "Lighting" }]),
    });
    expect(subscription.labels).toBeUndefined();
    await flush();
    expect(subscription.labels).toEqual(new Map([["lighting", "Lighting"]]));
    expect(subscription.labelIds).toEqual(new Set(["lighting"]));
    expect(changed).toHaveBeenCalledOnce();
    subscription.stop();
  });

  it("keeps one subscription across hass objects that share a connection", async () => {
    const conn = connection([]);
    const subscription = new LabelSubscription(() => {});
    subscription.update({ connection: conn, states: {} });
    subscription.update({ connection: conn, states: { "light.a": {} } });
    await flush();
    expect(conn.subscribeEvents).toHaveBeenCalledOnce();
    subscription.stop();
  });

  it("stops the old subscription and clears labels when the connection changes", async () => {
    const first = connection([{ label_id: "a", name: "A" }]);
    const second = connection([{ label_id: "b", name: "B" }]);
    const changed = vi.fn();
    const subscription = new LabelSubscription(changed);
    subscription.update({ connection: first });
    await flush();
    changed.mockClear();

    subscription.update({ connection: second });
    expect(subscription.labels).toBeUndefined();
    expect(subscription.labelIds).toBeUndefined();
    expect(changed).not.toHaveBeenCalled();
    await flush();
    expect(first.stop).toHaveBeenCalledOnce();
    expect(subscription.labelIds).toEqual(new Set(["b"]));
    subscription.stop();
  });

  it("stops and clears without a usable connection", async () => {
    const conn = connection([{ label_id: "a", name: "A" }]);
    const subscription = new LabelSubscription(() => {});
    subscription.update({ connection: conn });
    await flush();
    subscription.update(undefined);
    await flush();
    expect(conn.stop).toHaveBeenCalledOnce();
    expect(subscription.labels).toBeUndefined();

    subscription.update({ states: {} });
    subscription.update({ connection: "not a connection" });
    expect(subscription.labels).toBeUndefined();
  });

  it("keeps loaded labels after stop and subscribes again on the next update", async () => {
    const conn = connection([{ label_id: "a", name: "A" }]);
    const subscription = new LabelSubscription(() => {});
    subscription.update({ connection: conn });
    await flush();
    subscription.stop();
    await flush();
    expect(conn.stop).toHaveBeenCalledOnce();
    expect(subscription.labelIds).toEqual(new Set(["a"]));

    subscription.update({ connection: conn });
    await flush();
    expect(conn.subscribeEvents).toHaveBeenCalledTimes(2);
    subscription.stop();
  });
});
