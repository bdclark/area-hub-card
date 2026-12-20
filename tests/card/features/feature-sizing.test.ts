// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AreaHubCard } from "../../../src/card/area-hub-card";
import { registerNativeFeatures } from "./ha-feature-stubs";

const measurements = vi.fn();
beforeAll(() => {
  registerNativeFeatures();
  customElements.define(
    "hui-card-features",
    class extends HTMLElement {
      constructor() {
        super();
        const feature = document.createElement("hui-card-feature");
        const controls = document.createElement(
          "hui-area-controls-card-feature",
        );
        const group = document.createElement("ha-control-button-group");
        for (const left of [0, 48]) {
          const button = document.createElement("ha-control-button");
          button.getBoundingClientRect = () => {
            measurements();
            return new DOMRect(left, 0, 40, 42);
          };
          group.append(button);
        }
        controls.attachShadow({ mode: "open" }).append(group);
        feature.attachShadow({ mode: "open" }).append(controls);
        this.attachShadow({ mode: "open" }).append(feature);
      }
    },
  );
});
afterEach(() => {
  document.body.replaceChildren();
  measurements.mockClear();
  vi.unstubAllGlobals();
});
async function flush() {
  await new Promise((resolve) => setTimeout(resolve, 0));
}
const hass = () => ({
  areas: { kitchen: { name: "Kitchen" } },
  devices: {},
  entities: {
    "light.a": { area_id: "kitchen" },
    "sensor.a": { area_id: "kitchen" },
  },
  states: {
    "light.a": { state: "off", attributes: {} },
    "sensor.a": { state: "20", attributes: { device_class: "temperature" } },
  },
});

describe("feature sizing invalidation", () => {
  it("skips unchanged and sensor-only updates but remeasures control, theme, style, and context changes", async () => {
    const card = new AreaHubCard();
    const features = [{ type: "area-controls" }];
    const config = { area: "kitchen", features };
    const state = hass();
    card.hass = state;
    card.setConfig(config);
    document.body.append(card);
    await flush();
    const initial = measurements.mock.calls.length;
    expect(initial).toBe(2);
    card.requestUpdate();
    await flush();
    card.hass = {
      ...state,
      states: {
        ...state.states,
        "sensor.a": { ...state.states["sensor.a"], state: "25" },
      },
    };
    await flush();
    expect(card.shadowRoot!.querySelector(".secondary")!.textContent).toBe(
      "25",
    );
    expect(measurements).toHaveBeenCalledTimes(initial);
    card.hass = {
      ...state,
      states: { ...state.states, "light.a": { state: "on", attributes: {} } },
    };
    await flush();
    expect(measurements).toHaveBeenCalledTimes(initial + 2);
    card.hass = { ...state, themes: { darkMode: true } };
    await flush();
    expect(measurements).toHaveBeenCalledTimes(initial + 4);
    card.setConfig({
      ...config,
      style_vars: { "--ha-control-button-group-spacing": "20px" },
    });
    await flush();
    expect(measurements).toHaveBeenCalledTimes(initial + 6);
    card.setConfig({ ...config, exclude_entities: ["light.a"] });
    await flush();
    expect(measurements).toHaveBeenCalledTimes(initial + 8);
    card.setConfig({ ...config, features_position: "inline" });
    await flush();
    expect(measurements).toHaveBeenCalledTimes(initial + 10);
  });

  it("observes width only for native controls and cleans up the observer", async () => {
    let resize!: ResizeObserverCallback;
    const disconnect = vi.fn(),
      observe = vi.fn();
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback: ResizeObserverCallback) {
          resize = callback;
        }
        disconnect = disconnect;
        observe = observe;
      },
    );
    const card = new AreaHubCard();
    card.hass = hass();
    card.setConfig({ area: "kitchen" });
    document.body.append(card);
    await flush();
    expect(observe).not.toHaveBeenCalled();
    card.setConfig({ area: "kitchen", features: [{ type: "area-controls" }] });
    await flush();
    expect(observe).toHaveBeenCalledWith(card);
    const notify = (width: number) =>
      resize(
        [{ contentRect: { width } } as ResizeObserverEntry],
        {} as ResizeObserver,
      );
    const initial = measurements.mock.calls.length;
    notify(320);
    await flush();
    expect(measurements).toHaveBeenCalledTimes(initial + 2);
    notify(320);
    await flush();
    expect(measurements).toHaveBeenCalledTimes(initial + 2);
    card.remove();
    const count = measurements.mock.calls.length;
    notify(240);
    await flush();
    expect(disconnect).toHaveBeenCalledTimes(1);
    expect(measurements).toHaveBeenCalledTimes(count);
    document.body.append(card);
    notify(320);
    await flush();
    expect(measurements).toHaveBeenCalledTimes(count + 2);
  });
});
