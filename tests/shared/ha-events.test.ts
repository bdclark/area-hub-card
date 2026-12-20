// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import {
  fireConfigChanged,
  fireEvent,
  fireTapAction,
} from "../../src/shared/ha-events";

/** An element inside a shadow root, with a listener outside it. */
function shadowedTarget(type: string) {
  const host = document.createElement("div");
  document.body.append(host);
  const inner = document.createElement("span");
  host.attachShadow({ mode: "open" }).append(inner);
  const received: CustomEvent[] = [];
  document.body.addEventListener(type, (event) =>
    received.push(event as CustomEvent),
  );
  return { inner, received, cleanup: () => host.remove() };
}

describe("Home Assistant events", () => {
  it("bubbles out of the element's shadow root with the given detail", () => {
    const { inner, received, cleanup } = shadowedTarget("edit-sub-element");
    const detail = { config: { type: "area-controls" } };
    fireEvent(inner, "edit-sub-element", detail);
    expect(received).toHaveLength(1);
    expect(received[0]!.bubbles).toBe(true);
    expect(received[0]!.composed).toBe(true);
    expect(received[0]!.detail).toBe(detail);
    cleanup();
  });

  it("sends a changed configuration as config-changed", () => {
    const { inner, received, cleanup } = shadowedTarget("config-changed");
    const config = { type: "custom:area-hub-card", area: "kitchen" };
    fireConfigChanged(inner, config);
    expect(received[0]!.detail).toEqual({ config });
    expect(received[0]!.detail.config).toBe(config);
    cleanup();
  });

  it("sends a tap as hass-action with the action config", () => {
    const { inner, received, cleanup } = shadowedTarget("hass-action");
    const config = { entity: "light.a", tap_action: { action: "more-info" } };
    fireTapAction(inner, config);
    expect(received[0]!.detail).toEqual({ config, action: "tap" });
    expect(received[0]!.detail.config).toBe(config);
    cleanup();
  });
});
