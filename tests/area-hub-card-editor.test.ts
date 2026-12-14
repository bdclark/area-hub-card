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
  it("shows a feature path warning without rewriting the supplied feature", async () => {
    const editor = (await AreaHubCard.getConfigElement()) as AreaHubCardEditor;
    const original = {
      area: "kitchen",
      features: [{ type: "custom:nohyphen", nested: { value: 1 } }],
      grid_options: { rows: "auto" },
    };
    const events: CustomEvent[] = [];
    editor.addEventListener("config-changed", (event) =>
      events.push(event as CustomEvent),
    );
    document.body.append(editor);
    editor.setConfig(original);
    await editor.updateComplete;
    expect(
      editor.shadowRoot?.querySelector('[role="alert"]')?.textContent,
    ).toContain("features[0].type");
    expect(events).toHaveLength(0);

    editor.shadowRoot?.querySelector("ha-selector")?.dispatchEvent(
      new CustomEvent("value-changed", {
        detail: { value: "bedroom" },
        bubbles: true,
      }),
    );
    expect(events.at(-1)?.detail.config).toEqual({
      ...original,
      area: "bedroom",
    });
    editor.remove();
  });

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

  it("suggests eligible alert classes and preserves empty and ordered choices", async () => {
    const editor = (await AreaHubCard.getConfigElement()) as AreaHubCardEditor;
    editor.hass = {
      entities: {
        "binary_sensor.kitchen_door": { area_id: "kitchen" },
        "binary_sensor.kitchen_motion": { area_id: "kitchen" },
        "binary_sensor.hidden": { area_id: "kitchen", hidden_by: "user" },
      },
      states: {
        "binary_sensor.kitchen_door": {
          state: "unavailable",
          attributes: { device_class: "door" },
        },
        "binary_sensor.kitchen_motion": {
          state: "off",
          attributes: { device_class: "motion" },
        },
        "binary_sensor.hidden": {
          state: "on",
          attributes: { device_class: "smoke" },
        },
      },
      devices: {},
      localize: () => "",
    };
    const original = {
      area: "kitchen",
      alert_classes: [],
      grid_options: { rows: "auto" },
      style_vars: { "--area-hub-card-background": "blue" },
    };
    const events: Record<string, unknown>[] = [];
    editor.addEventListener("config-changed", (event) =>
      events.push((event as CustomEvent).detail.config),
    );
    document.body.append(editor);
    editor.setConfig(original);
    await editor.updateComplete;
    const selector = editor.shadowRoot?.querySelectorAll(
      "ha-selector",
    )[3] as HTMLElement & {
      value: string[];
      selector: {
        select: {
          options: { value: string }[];
          reorder: boolean;
          custom_value: boolean;
        };
      };
    };
    expect(selector.value).toEqual([]);
    expect(selector.selector.select.options.map(({ value }) => value)).toEqual([
      "door",
      "motion",
    ]);
    expect(selector.selector.select.reorder).toBe(true);
    expect(selector.selector.select.custom_value).toBe(true);
    expect(events).toHaveLength(0);
    selector.dispatchEvent(
      new CustomEvent("value-changed", {
        detail: { value: [] },
        bubbles: true,
      }),
    );
    expect(events).toHaveLength(0);
    selector.dispatchEvent(
      new CustomEvent("value-changed", {
        detail: { value: ["motion", "door", "custom"] },
        bubbles: true,
      }),
    );
    expect(events.at(-1)).toEqual({
      ...original,
      alert_classes: ["motion", "door", "custom"],
    });
    await editor.updateComplete;
    editor.setConfig({ ...original, alert_classes: ["custom", "door"] });
    await editor.updateComplete;
    expect(
      (
        editor.shadowRoot?.querySelectorAll("ha-selector")[3] as HTMLElement & {
          value: string[];
        }
      ).value,
    ).toEqual(["custom", "door"]);
    editor.remove();
  });

  it("edits icon source, exclusions, and presentation while preserving inactive fields", async () => {
    const editor = (await AreaHubCard.getConfigElement()) as AreaHubCardEditor;
    const original = {
      area: "kitchen",
      icon_state_source: "none",
      icon_state_entity: "sensor.remote",
      light_switch_label: "lighting_switch",
      exclude_entities: ["light.excluded"],
      grid_options: { rows: "auto" },
      style_vars: { "--area-hub-card-background": "red" },
    };
    const events: Record<string, unknown>[] = [];
    editor.addEventListener("config-changed", (event) =>
      events.push((event as CustomEvent).detail.config),
    );
    document.body.append(editor);
    editor.setConfig(original);
    await editor.updateComplete;
    expect(events).toHaveLength(0);
    expect(
      (
        editor.shadowRoot?.querySelector(
          'select[aria-label="Icon state source"]',
        ) as HTMLSelectElement
      ).value,
    ).toBe("none");

    const source = editor.shadowRoot?.querySelector(
      'select[aria-label="Icon state source"]',
    ) as HTMLSelectElement;
    source.value = "entity";
    source.dispatchEvent(new Event("change", { bubbles: true }));
    expect(events.at(-1)).toEqual({ ...original, icon_state_source: "entity" });
    await editor.updateComplete;
    expect(editor.shadowRoot?.textContent).toContain("Only an on state");

    const exclusions = editor.shadowRoot?.querySelectorAll("ha-selector")[4];
    exclusions?.dispatchEvent(
      new CustomEvent("value-changed", {
        detail: { value: ["light.excluded", "switch.labeled"] },
        bubbles: true,
      }),
    );
    expect(events.at(-1)).toEqual({
      ...original,
      icon_state_source: "entity",
      exclude_entities: ["light.excluded", "switch.labeled"],
    });
    await editor.updateComplete;

    const presentation = editor.shadowRoot?.querySelector(
      'select[aria-label="Icon presentation"]',
    ) as HTMLSelectElement;
    presentation.value = "tinted";
    presentation.dispatchEvent(new Event("change", { bubbles: true }));
    expect(events.at(-1)).toHaveProperty("icon_presentation", "tinted");
    expect(events.at(-1)).toHaveProperty(
      "light_switch_label",
      "lighting_switch",
    );
    expect(events.at(-1)).toHaveProperty("grid_options.rows", "auto");
    editor.remove();
  });

  it("waits for an entity before committing the entity source", async () => {
    const editor = (await AreaHubCard.getConfigElement()) as AreaHubCardEditor;
    const events: Record<string, unknown>[] = [];
    editor.addEventListener("config-changed", (event) =>
      events.push((event as CustomEvent).detail.config),
    );
    document.body.append(editor);
    editor.setConfig({ area: "kitchen" });
    await editor.updateComplete;
    const source = editor.shadowRoot?.querySelector(
      'select[aria-label="Icon state source"]',
    ) as HTMLSelectElement;
    source.value = "entity";
    source.dispatchEvent(new Event("change", { bubbles: true }));
    await editor.updateComplete;
    expect(events).toHaveLength(0);
    const entity = [
      ...(editor.shadowRoot?.querySelectorAll("ha-selector") ?? []),
    ].find(
      (item) =>
        "entity" in
          ((item as HTMLElement & { selector: Record<string, unknown> })
            .selector ?? {}) &&
        !(
          item as HTMLElement & {
            selector: { entity?: { multiple?: boolean } };
          }
        ).selector.entity?.multiple,
    );
    entity?.dispatchEvent(
      new CustomEvent("value-changed", {
        detail: { value: "sensor.remote" },
        bubbles: true,
      }),
    );
    expect(events.at(-1)).toEqual({
      area: "kitchen",
      icon_state_source: "entity",
      icon_state_entity: "sensor.remote",
    });
    editor.remove();
  });

  it("shows registry label names and retains a missing saved label for repair", async () => {
    const editor = (await AreaHubCard.getConfigElement()) as AreaHubCardEditor;
    editor.hass = {
      connection: {
        sendMessagePromise: vi.fn(async () => [
          { label_id: "lighting_switch", name: "Lighting switch" },
        ]),
        subscribeEvents: vi.fn(async () => () => {}),
      },
    };
    document.body.append(editor);
    editor.setConfig({ area: "kitchen", light_switch_label: "missing" });
    await vi.waitFor(() =>
      expect(editor.shadowRoot?.textContent).toContain("missing (missing)"),
    );
    const label = editor.shadowRoot?.querySelector(
      'select[aria-label="Switch label"]',
    ) as HTMLSelectElement;
    expect(label.value).toBe("missing");
    expect(
      [...label.options].map((option) => option.textContent?.trim()),
    ).toContain("Lighting switch");
    expect(editor.shadowRoot?.textContent).toContain("light_switch_label:");

    let saved: Record<string, unknown> | undefined;
    editor.addEventListener("config-changed", (event) => {
      saved = (event as CustomEvent).detail.config;
    });
    label.value = "lighting_switch";
    label.dispatchEvent(new Event("change", { bubbles: true }));
    expect(saved).toEqual({
      area: "kitchen",
      light_switch_label: "lighting_switch",
    });
    editor.remove();
  });

  it("edits both standard actions without rewriting the other action or unrelated YAML", async () => {
    const editor = (await AreaHubCard.getConfigElement()) as AreaHubCardEditor;
    const original = {
      area: "kitchen",
      tap_action: { action: "navigate", navigation_path: "/old" },
      icon_tap_action: {
        action: "perform-action",
        perform_action: "light.toggle",
        data: { transition: 2 },
        target: { entity_id: "light.kitchen" },
      },
      grid_options: { rows: "auto" },
      style_vars: { "--area-hub-card-background": "red" },
    };
    const events: Record<string, unknown>[] = [];
    editor.addEventListener("config-changed", (event) =>
      events.push((event as CustomEvent).detail.config),
    );
    document.body.append(editor);
    editor.setConfig(original);
    await editor.updateComplete;
    const actions = [
      ...(editor.shadowRoot?.querySelectorAll("ha-selector") ?? []),
    ].filter(
      (element) =>
        "ui_action" in
        ((element as HTMLElement & { selector: Record<string, unknown> })
          .selector ?? {}),
    ) as (HTMLElement & {
      value: unknown;
      selector: { ui_action: { actions: string[] } };
    })[];
    expect(actions).toHaveLength(2);
    expect(actions[0]?.value).toEqual(original.tap_action);
    expect(actions[1]?.value).toEqual(original.icon_tap_action);
    expect(actions[0]?.selector.ui_action.actions).toEqual([
      "none",
      "navigate",
      "url",
      "perform-action",
    ]);
    expect(events).toHaveLength(0);

    actions[0]?.dispatchEvent(
      new CustomEvent("value-changed", {
        detail: { value: { action: "url", url_path: "https://example.com" } },
        bubbles: true,
      }),
    );
    expect(events.at(-1)).toEqual({
      ...original,
      tap_action: { action: "url", url_path: "https://example.com" },
    });
    await editor.updateComplete;
    const nextActions = [
      ...(editor.shadowRoot?.querySelectorAll("ha-selector") ?? []),
    ].filter(
      (element) =>
        "ui_action" in
        ((element as HTMLElement & { selector: Record<string, unknown> })
          .selector ?? {}),
    );
    nextActions[1]?.dispatchEvent(
      new CustomEvent("value-changed", {
        detail: { value: { action: "none" } },
        bubbles: true,
      }),
    );
    expect(events.at(-1)).toEqual({
      ...original,
      tap_action: { action: "url", url_path: "https://example.com" },
      icon_tap_action: { action: "none" },
    });
    editor.remove();
  });

  it("waits for a complete action before emitting editor configuration", async () => {
    const editor = (await AreaHubCard.getConfigElement()) as AreaHubCardEditor;
    const events: CustomEvent[] = [];
    editor.addEventListener("config-changed", (event) =>
      events.push(event as CustomEvent),
    );
    document.body.append(editor);
    editor.setConfig({ area: "kitchen" });
    await editor.updateComplete;
    let action = [
      ...(editor.shadowRoot?.querySelectorAll("ha-selector") ?? []),
    ].find(
      (element) =>
        "ui_action" in
        ((element as HTMLElement & { selector: Record<string, unknown> })
          .selector ?? {}),
    ) as HTMLElement & { value: unknown };
    action.dispatchEvent(
      new CustomEvent("value-changed", {
        detail: { value: { action: "navigate", navigation_path: "" } },
        bubbles: true,
      }),
    );
    expect(events).toHaveLength(0);
    await editor.updateComplete;
    action = [
      ...(editor.shadowRoot?.querySelectorAll("ha-selector") ?? []),
    ].find(
      (element) =>
        "ui_action" in
        ((element as HTMLElement & { selector: Record<string, unknown> })
          .selector ?? {}),
    ) as HTMLElement & { value: unknown };
    expect(action.value).toEqual({ action: "navigate", navigation_path: "" });
    action.dispatchEvent(
      new CustomEvent("value-changed", {
        detail: { value: { action: "navigate", navigation_path: "/kitchen" } },
        bubbles: true,
      }),
    );
    expect(events.at(-1)?.detail.config).toEqual({
      area: "kitchen",
      tap_action: { action: "navigate", navigation_path: "/kitchen" },
    });
    editor.remove();
  });
});
