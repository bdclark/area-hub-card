// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AreaHubCard } from "../../../src/card/area-hub-card";
import { AreaHubCardEditor } from "../../../src/card/editor/area-hub-card-editor";
import { change, field, form, forms } from "./editor-form-helper";

import { registerNativeFeatures } from "../features/ha-feature-stubs";

beforeAll(() => {
  registerNativeFeatures();
  for (const tag of ["ha-form", "hui-card-features-editor"]) {
    if (!customElements.get(tag))
      customElements.define(tag, class extends HTMLElement {});
  }
});
afterEach(() => document.body.replaceChildren());
async function make(config: Record<string, unknown>, hass?: unknown) {
  const editor = (await AreaHubCard.getConfigElement()) as AreaHubCardEditor;
  if (hass) editor.hass = hass;
  const events: Record<string, unknown>[] = [];
  editor.addEventListener("config-changed", (event) =>
    events.push((event as CustomEvent).detail.config),
  );
  document.body.append(editor);
  editor.setConfig(config);
  await editor.updateComplete;
  return { editor, events };
}

async function featureEditorReady(editor: AreaHubCardEditor) {
  await new Promise((resolve) => setTimeout(resolve));
  await editor.updateComplete;
}

describe("Home Assistant form editor", () => {
  it("renders Interactions as a group and Features as a panel around the feature list", async () => {
    const { editor, events } = await make({ area: "kitchen" });
    await featureEditorReady(editor);
    const panel = editor.shadowRoot!.querySelector("ha-expansion-panel")!;
    expect(panel.getAttribute("header")).toBe("Features");
    expect(panel.querySelector("hui-card-features-editor")).not.toBeNull();
    expect(panel.querySelector("ha-icon")?.getAttribute("icon")).toBe(
      "mdi:list-box",
    );
    expect(forms(editor)[0]!.schema.at(-1)).toMatchObject({
      type: "expandable",
      title: "Interactions",
    });
    const featuresForm = panel.querySelector("ha-form") as HTMLElement & {
      data: Record<string, unknown>;
    };
    featuresForm.dispatchEvent(
      new CustomEvent("value-changed", {
        bubbles: true,
        composed: true,
        detail: {
          value: { ...featuresForm.data, features_position: "inline" },
        },
      }),
    );
    expect(events).toEqual([{ area: "kitchen", features_position: "inline" }]);
  });

  it("starts with Features collapsed, keeps its state across re-renders and ignores nested panel events", async () => {
    const { editor } = await make({ area: "kitchen" });
    await featureEditorReady(editor);
    const panel = () => editor.shadowRoot!.querySelector("ha-expansion-panel")!;
    expect((panel() as HTMLElement & { expanded: boolean }).expanded).toBe(
      false,
    );
    panel().dispatchEvent(
      new CustomEvent("expanded-changed", { detail: { expanded: true } }),
    );
    panel()
      .querySelector("hui-card-features-editor")!
      .dispatchEvent(
        new CustomEvent("expanded-changed", {
          bubbles: true,
          detail: { expanded: false },
        }),
      );
    editor.setConfig({ area: "kitchen", name: "Kitchen" });
    await editor.updateComplete;
    expect((panel() as HTMLElement & { expanded: boolean }).expanded).toBe(
      true,
    );
  });

  it("uses HA form selectors and leaves displayed defaults out of saved YAML", async () => {
    const { editor, events } = await make({ area: "kitchen" });
    expect(
      editor.shadowRoot?.querySelector("input,select,ha-selector"),
    ).toBeNull();
    expect(field(editor, "name")?.selector).toEqual({ text: {} });
    expect(field(editor, "area")?.selector).toEqual({ area: {} });
    expect(field(editor, "style_vars")).toBeUndefined();
    expect(form(editor).data).toMatchObject({
      sensor_classes: ["temperature", "humidity"],
      icon_state_source: "area_lighting",
      features_position: "bottom",
      icon_presentation: "plain",
    });
    change(editor, {});
    expect(events).toHaveLength(0);
    change(editor, { name: "Kitchen Lab" });
    expect(events.at(-1)).toEqual({ area: "kitchen", name: "Kitchen Lab" });
  });

  it("preserves supplied blank values, templates, nested features and unknown keys", async () => {
    const original = {
      area: "kitchen",
      name: " ",
      icon: "",
      features: [{ type: "area-controls", controls: ["switch", "light"] }],
      style_vars: { "--feature-height": "{{ 56 }}px" },
      grid_options: { rows: "auto" },
      custom_key: { nested: true },
    };
    const snapshot = structuredClone(original);
    const { editor, events } = await make(original);
    expect(form(editor).data.name).toBe(" ");
    change(editor, { area: "bedroom" });
    expect(events.at(-1)).toEqual({ ...original, area: "bedroom" });
    expect(original).toEqual(snapshot);
    expect(editor.shadowRoot?.textContent).toContain("custom_key");
  });

  it("initializes from the latest YAML and clears only deliberately changed overrides", async () => {
    const { editor, events } = await make({
      area: "kitchen",
      name: "Old",
      icon: "mdi:home",
    });
    editor.setConfig({ area: "kitchen", name: "Latest", icon: "mdi:sofa" });
    await editor.updateComplete;
    expect(form(editor).data).toMatchObject({
      name: "Latest",
      icon: "mdi:sofa",
    });
    change(editor, { name: "" });
    await editor.updateComplete;
    expect(events.at(-1)).toEqual({ area: "kitchen", icon: "mdi:sofa" });
    change(editor, { icon: undefined });
    expect(events.at(-1)).toEqual({ area: "kitchen" });
  });

  it("preserves explicit empty lists and None through unrelated changes", async () => {
    const config = {
      area: "kitchen",
      sensor_classes: [],
      alert_classes: [],
      exclude_entities: [],
      features: [],
      icon_state_source: "none",
    };
    const { editor, events } = await make(config);
    change(editor, { name: "Lounge" });
    expect(events.at(-1)).toEqual({ ...config, name: "Lounge" });
  });

  it("updates class suggestions for area and exclusions and retains ordered custom classes", async () => {
    const hass = {
      callWS: async () => ({
        numeric_device_classes: ["temperature", "humidity", "illuminance"],
      }),
      entities: {
        "sensor.lux": { area_id: "kitchen" },
        "binary_sensor.motion": { area_id: "kitchen" },
      },
      states: {
        "sensor.lux": {
          state: "unavailable",
          attributes: { device_class: "illuminance" },
        },
        "binary_sensor.motion": {
          state: "off",
          attributes: { device_class: "motion" },
        },
      },
      devices: {},
      localize: () => "",
    };
    const { editor, events } = await make({ area: "kitchen" }, hass);
    const options = (name: string) =>
      (
        field(editor, name)?.selector.select as { options: { value: string }[] }
      ).options.map((item) => item.value);
    await vi.waitFor(() =>
      expect(options("sensor_classes")).toContain("illuminance"),
    );
    expect(options("alert_classes")).toContain("motion");
    change(editor, {
      sensor_classes: ["illuminance", "temperature", "custom"],
      alert_classes: ["motion", "custom_alert"],
    });
    await editor.updateComplete;
    change(editor, {
      exclude_entities: ["sensor.lux", "binary_sensor.motion"],
    });
    await editor.updateComplete;
    expect(options("sensor_classes")).toContain("illuminance");
    expect(options("alert_classes")).toContain("motion");
    expect(events.at(-1)).toMatchObject({
      sensor_classes: ["illuminance", "temperature", "custom"],
      alert_classes: ["motion", "custom_alert"],
    });
    change(editor, { sensor_classes: [], alert_classes: [] });
    await editor.updateComplete;
    expect(options("sensor_classes")).not.toContain("illuminance");
    expect(options("alert_classes")).not.toContain("motion");
  });

  it("loads the numeric class registry without limiting custom classes", async () => {
    const callWS = vi.fn(async () => ({
      numeric_device_classes: ["temperature", "humidity", "power"],
    }));
    const { editor } = await make(
      { area: "kitchen", sensor_classes: ["custom"] },
      { callWS, states: {}, entities: {}, devices: {} },
    );
    await vi.waitFor(() =>
      expect(callWS).toHaveBeenCalledWith({
        type: "sensor/numeric_device_classes",
      }),
    );
    expect(
      (
        field(editor, "sensor_classes")?.selector.select as {
          custom_value: boolean;
        }
      ).custom_value,
    ).toBe(true);
    expect(form(editor).data.sensor_classes).toEqual(["custom"]);
  });

  it("retains inactive values while showing the applicable conditional field", async () => {
    const original = {
      area: "kitchen",
      icon_state_source: "none",
      icon_state_entity: "sensor.remote",
      light_switch_label: "lighting",
      exclude_entities: ["light.hidden"],
    };
    const { editor, events } = await make(original);
    expect(field(editor, "icon_state_entity")).toBeUndefined();
    expect(field(editor, "light_switch_label")).toBeUndefined();
    change(editor, { icon_state_source: "entity" });
    await editor.updateComplete;
    expect(field(editor, "icon_state_entity")?.selector).toEqual({
      entity: {},
    });
    expect(
      form(editor).computeHelper(field(editor, "icon_state_entity")!),
    ).toContain("Only an on state");
    change(editor, {
      icon_state_source: "area_lighting",
      icon_presentation: "tinted",
    });
    await editor.updateComplete;
    expect(field(editor, "light_switch_label")).toBeDefined();
    expect(events.at(-1)).toEqual({
      ...original,
      icon_state_source: "area_lighting",
      icon_presentation: "tinted",
    });
  });

  it("keeps an entity-source draft until the required entity is selected", async () => {
    const { editor, events } = await make({ area: "kitchen" });
    change(editor, { icon_state_source: "entity" });
    await editor.updateComplete;
    expect(events).toHaveLength(0);
    expect(form(editor).data.icon_state_source).toBe("entity");
    change(editor, { icon_state_entity: "sensor.remote" });
    expect(events.at(-1)).toEqual({
      area: "kitchen",
      icon_state_source: "entity",
      icon_state_entity: "sensor.remote",
    });
  });

  it("retains missing labels and displays registry names in the HA select schema", async () => {
    const hass = {
      connection: {
        sendMessagePromise: vi.fn(async () => [
          { label_id: "lighting", name: "Lighting switch" },
        ]),
        subscribeEvents: vi.fn(async () => () => {}),
      },
    };
    const { editor, events } = await make(
      { area: "kitchen", light_switch_label: "missing" },
      hass,
    );
    await vi.waitFor(() =>
      expect(
        JSON.stringify(field(editor, "light_switch_label")?.selector),
      ).toContain("missing (missing)"),
    );
    expect(
      JSON.stringify(field(editor, "light_switch_label")?.selector),
    ).toContain("Lighting switch");
    change(editor, { light_switch_label: "lighting" });
    expect(events.at(-1)).toEqual({
      area: "kitchen",
      light_switch_label: "lighting",
    });
  });

  it("edits independent actions without rewriting their nested data and targets", async () => {
    const original = {
      area: "kitchen",
      tap_action: { action: "navigate", navigation_path: "/old" },
      icon_tap_action: {
        action: "perform-action",
        perform_action: "light.toggle",
        data: { transition: 2 },
        target: { entity_id: ["light.kitchen"] },
      },
    };
    const { editor, events } = await make(original);
    expect(field(editor, "tap_action")?.selector).toEqual({
      ui_action: {
        default_action: "none",
        actions: ["none", "navigate", "url", "perform-action"],
      },
    });
    change(editor, {
      tap_action: { action: "url", url_path: "https://example.com" },
    });
    await editor.updateComplete;
    expect(events.at(-1)).toEqual({
      ...original,
      tap_action: { action: "url", url_path: "https://example.com" },
    });
    change(editor, { icon_tap_action: { action: "none" } });
    await editor.updateComplete;
    expect(events.at(-1)?.icon_tap_action).toEqual({ action: "none" });
    change(editor, { tap_action: undefined });
    expect(events.at(-1)).not.toHaveProperty("tap_action");
  });

  it("retains incomplete action drafts while allowing another field to change", async () => {
    const { editor, events } = await make({ area: "kitchen" });
    change(editor, { tap_action: { action: "navigate", navigation_path: "" } });
    await editor.updateComplete;
    expect(events).toHaveLength(0);
    expect(form(editor).data.tap_action).toEqual({
      action: "navigate",
      navigation_path: "",
    });
    change(editor, { name: "Draft" });
    await editor.updateComplete;
    expect(events.at(-1)).toEqual({ area: "kitchen", name: "Draft" });
    editor.setConfig(events.at(-1));
    await editor.updateComplete;
    expect(form(editor).data.tap_action).toEqual({
      action: "navigate",
      navigation_path: "",
    });
    change(editor, {
      tap_action: { action: "navigate", navigation_path: "/kitchen" },
    });
    expect(events.at(-1)).toEqual({
      area: "kitchen",
      name: "Draft",
      tap_action: { action: "navigate", navigation_path: "/kitchen" },
    });
  });

  it("clears the optional source back to its default without deleting retained conditional values", async () => {
    const { editor, events } = await make({
      area: "kitchen",
      icon_state_source: "entity",
      icon_state_entity: "light.a",
      light_switch_label: "lighting",
    });
    change(editor, { icon_state_source: undefined });
    await editor.updateComplete;
    expect(events.at(-1)).toEqual({
      area: "kitchen",
      icon_state_entity: "light.a",
      light_switch_label: "lighting",
    });
    expect(form(editor).data.icon_state_source).toBe("area_lighting");
    expect(field(editor, "light_switch_label")).toBeDefined();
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

    await vi.waitFor(() =>
      expect(
        editor.shadowRoot?.querySelector("hui-card-features-editor"),
      ).not.toBeNull(),
    );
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

    await vi.waitFor(() =>
      expect(
        editor.shadowRoot?.querySelector("hui-card-features-editor"),
      ).not.toBeNull(),
    );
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
    expect(result).toBeUndefined();
    editor.remove();
  });
});
