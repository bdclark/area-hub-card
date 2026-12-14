// @vitest-environment jsdom

import { beforeAll, describe, expect, it, vi } from "vitest";
import { AreaHubCard } from "../src/area-hub-card";
import { AreaHubCardEditor } from "../src/area-hub-card-editor";

beforeAll(() => {
  if (!customElements.get("hui-card-features-editor")) {
    customElements.define(
      "hui-card-features-editor",
      class extends HTMLElement {},
    );
  }
});

describe("Area Hub Card editor", () => {
  it("opens through the card API and leaves omitted defaults and supplied keys untouched", async () => {
    const editor = (await AreaHubCard.getConfigElement()) as AreaHubCardEditor;
    const original = {
      area: "kitchen",
      features: [{ type: "area-controls", controls: ["light"] }],
      grid_options: { rows: "auto" },
      style_vars: { "--area-hub-card-primary-color": "red" },
      custom_key: { nested: true },
    };
    const events: CustomEvent[] = [];
    editor.addEventListener("config-changed", (event) =>
      events.push(event as CustomEvent),
    );
    document.body.append(editor);
    editor.setConfig(original);
    await editor.updateComplete;
    await editor.updateComplete;
    expect(events).toHaveLength(0);
    expect(original).not.toHaveProperty("features_position");

    const selector = editor.shadowRoot?.querySelector("ha-selector");
    selector?.dispatchEvent(
      new CustomEvent("value-changed", {
        detail: { value: "bedroom" },
        bubbles: true,
      }),
    );
    expect(events).toHaveLength(1);
    expect(events[0]?.detail.config).toEqual({ ...original, area: "bedroom" });
    expect(events[0]?.detail.config).not.toHaveProperty("features_position");
    editor.remove();
  });

  it("preserves nested controls and unrelated keys through reorder and nested edit", async () => {
    const editor = (await AreaHubCard.getConfigElement()) as AreaHubCardEditor;
    const controls = { type: "area-controls", controls: ["light", "switch"] };
    const button = {
      type: "custom:service-call",
      entries: [{ type: "button", tap_action: { action: "perform-action" } }],
    };
    const original = {
      area: "kitchen",
      features: [controls, button],
      grid_options: { rows: "auto" },
      style_vars: { "--area-hub-card-background": "blue" },
    };
    const events: CustomEvent[] = [];
    editor.addEventListener("config-changed", (event) =>
      events.push(event as CustomEvent),
    );
    document.body.append(editor);
    editor.setConfig(original);
    await editor.updateComplete;
    await editor.updateComplete;

    let featureEditor = editor.shadowRoot?.querySelector(
      "hui-card-features-editor",
    );
    expect(featureEditor).not.toBeNull();
    featureEditor?.dispatchEvent(
      new CustomEvent("features-changed", {
        detail: { features: [button, controls] },
        bubbles: true,
      }),
    );
    expect(events.at(-1)?.detail.config.features).toEqual([button, controls]);
    await editor.updateComplete;

    let saveConfig: ((value: unknown) => void) | undefined;
    editor.addEventListener("edit-sub-element", (event) => {
      saveConfig = (event as CustomEvent).detail.saveConfig;
    });
    featureEditor = editor.shadowRoot?.querySelector(
      "hui-card-features-editor",
    );
    featureEditor?.dispatchEvent(
      new CustomEvent("edit-detail-element", {
        detail: { subElementConfig: { index: 0, type: "feature" } },
        bubbles: true,
      }),
    );
    expect(saveConfig).toBeTypeOf("function");
    const revisedButton = {
      ...button,
      entries: [
        {
          type: "button",
          tap_action: { action: "navigate", navigation_path: "/test" },
        },
      ],
    };
    saveConfig?.(revisedButton);
    expect(events.at(-1)?.detail.config).toEqual({
      ...original,
      features: [revisedButton, controls],
    });
    editor.remove();
  });

  it("does not materialize an empty features default after a feature-list edit", async () => {
    const editor = (await AreaHubCard.getConfigElement()) as AreaHubCardEditor;
    document.body.append(editor);
    editor.setConfig({ area: "kitchen", grid_options: { rows: "auto" } });
    await editor.updateComplete;
    await editor.updateComplete;

    let result: Record<string, unknown> | undefined;
    editor.addEventListener("config-changed", (event) => {
      result = (event as CustomEvent).detail.config;
    });
    editor.shadowRoot?.querySelector("hui-card-features-editor")?.dispatchEvent(
      new CustomEvent("features-changed", {
        detail: { features: [] },
        bubbles: true,
      }),
    );
    expect(result).toEqual({ area: "kitchen", grid_options: { rows: "auto" } });
    editor.remove();
  });

  it("round-trips name and icon overrides without rewriting blank values", async () => {
    const editor = (await AreaHubCard.getConfigElement()) as AreaHubCardEditor;
    const original = {
      area: "kitchen",
      name: " ",
      icon: "",
      features: [{ type: "area-controls", controls: ["light"] }],
      grid_options: { rows: "auto" },
      style_vars: { "--area-hub-card-primary-color": "red" },
    };
    const events: Record<string, unknown>[] = [];
    editor.addEventListener("config-changed", (event) => {
      events.push((event as CustomEvent).detail.config);
    });
    document.body.append(editor);
    editor.setConfig(original);
    await editor.updateComplete;
    expect(events).toHaveLength(0);
    expect(
      (
        editor.shadowRoot?.querySelector(
          'input[aria-label="Name"]',
        ) as HTMLInputElement
      ).value,
    ).toBe(" ");

    const areaSelector = editor.shadowRoot?.querySelector("ha-selector");
    areaSelector?.dispatchEvent(
      new CustomEvent("value-changed", {
        detail: { value: "bedroom" },
        bubbles: true,
      }),
    );
    expect(events.at(-1)).toEqual({ ...original, area: "bedroom" });
    await editor.updateComplete;

    const input = editor.shadowRoot?.querySelector(
      'input[aria-label="Name"]',
    ) as HTMLInputElement;
    input.value = "Lounge";
    input.dispatchEvent(new Event("change", { bubbles: true }));
    expect(events.at(-1)).toEqual({
      ...original,
      area: "bedroom",
      name: "Lounge",
    });
    await editor.updateComplete;

    const iconSelector = editor.shadowRoot?.querySelectorAll("ha-selector")[1];
    iconSelector?.dispatchEvent(
      new CustomEvent("value-changed", {
        detail: { value: "mdi:sofa" },
        bubbles: true,
      }),
    );
    expect(events.at(-1)).toEqual({
      ...original,
      area: "bedroom",
      name: "Lounge",
      icon: "mdi:sofa",
    });
    await editor.updateComplete;

    editor.setConfig({
      ...original,
      name: "Kitchen Latest",
      icon: "mdi:fridge",
    });
    await editor.updateComplete;
    expect(
      (
        editor.shadowRoot?.querySelector(
          'input[aria-label="Name"]',
        ) as HTMLInputElement
      ).value,
    ).toBe("Kitchen Latest");
    expect(
      (
        editor.shadowRoot?.querySelectorAll("ha-selector")[1] as HTMLElement & {
          value: string;
        }
      ).value,
    ).toBe("mdi:fridge");

    input.value = "";
    input.dispatchEvent(new Event("change", { bubbles: true }));
    expect(events.at(-1)).not.toHaveProperty("name");
    await editor.updateComplete;
    editor.shadowRoot?.querySelectorAll("ha-selector")[1]?.dispatchEvent(
      new CustomEvent("value-changed", {
        detail: { value: null },
        bubbles: true,
      }),
    );
    expect(events.at(-1)).not.toHaveProperty("icon");
    expect(events.at(-1)).toHaveProperty("grid_options.rows", "auto");
    editor.remove();
  });

  it("keeps sensor class defaults and explicit empty lists through editor updates", async () => {
    const editor = (await AreaHubCard.getConfigElement()) as AreaHubCardEditor;
    const callWS = vi.fn(async () => ({
      numeric_device_classes: [
        "temperature",
        "humidity",
        "illuminance",
        "power",
      ],
    }));
    editor.hass = {
      callWS,
      entities: {
        "sensor.kitchen_light": {
          area_id: "kitchen",
          hidden_by: null,
          entity_category: null,
        },
      },
      states: {
        "sensor.kitchen_light": {
          state: "unavailable",
          attributes: { device_class: "illuminance" },
        },
      },
      devices: {},
      localize: () => "",
    };
    const original = {
      area: "kitchen",
      features: [{ type: "area-controls" }],
      grid_options: { rows: "auto" },
    };
    const events: Record<string, unknown>[] = [];
    editor.addEventListener("config-changed", (event) =>
      events.push((event as CustomEvent).detail.config),
    );
    document.body.append(editor);
    editor.setConfig(original);
    await editor.updateComplete;
    await Promise.resolve();
    await editor.updateComplete;
    expect(callWS).toHaveBeenCalledWith({
      type: "sensor/numeric_device_classes",
    });
    const selector = editor.shadowRoot?.querySelectorAll(
      "ha-selector",
    )[2] as HTMLElement & {
      value: string[];
      selector: { select: { options: { value: string }[] } };
    };
    expect(selector.value).toEqual(["temperature", "humidity"]);
    expect(
      selector.selector.select.options.map((option) => option.value),
    ).toContain("illuminance");
    expect(events).toHaveLength(0);

    selector.dispatchEvent(
      new CustomEvent("value-changed", {
        detail: { value: ["temperature", "humidity"] },
        bubbles: true,
      }),
    );
    expect(events).toHaveLength(0);
    selector.dispatchEvent(
      new CustomEvent("value-changed", {
        detail: { value: ["illuminance", "temperature", "custom_class"] },
        bubbles: true,
      }),
    );
    expect(events.at(-1)).toEqual({
      ...original,
      sensor_classes: ["illuminance", "temperature", "custom_class"],
    });
    await editor.updateComplete;

    editor.setConfig({ ...original, sensor_classes: [] });
    await editor.updateComplete;
    const refreshed = editor.shadowRoot?.querySelectorAll(
      "ha-selector",
    )[2] as HTMLElement & { value: string[] };
    expect(refreshed.value).toEqual([]);
    refreshed.dispatchEvent(
      new CustomEvent("value-changed", {
        detail: { value: [] },
        bubbles: true,
      }),
    );
    expect(events).toHaveLength(1);
    const name = editor.shadowRoot?.querySelector(
      'input[aria-label="Name"]',
    ) as HTMLInputElement;
    name.value = "Kitchen Lab";
    name.dispatchEvent(new Event("change", { bubbles: true }));
    expect(events.at(-1)).toEqual({
      ...original,
      name: "Kitchen Lab",
      sensor_classes: [],
    });
    editor.remove();
  });
});
