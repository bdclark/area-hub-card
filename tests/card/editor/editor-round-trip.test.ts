// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AreaHubCardEditor } from "../../../src/card/editor/area-hub-card-editor";
import { parseConfig } from "../../../src/card/config";
import {
  readEditorConfig,
  mergeEditorChange,
} from "../../../src/card/editor/editor-config";
import { change, field, form } from "./editor-form-helper";
import { registerNativeFeatures } from "../features/ha-feature-stubs";

beforeAll(() => {
  registerNativeFeatures();
  for (const tag of [
    "ha-form",
    "hui-card-features",
    "hui-card-features-editor",
  ]) {
    if (!customElements.get(tag))
      customElements.define(tag, class extends HTMLElement {});
  }
});
afterEach(() => document.body.replaceChildren());

async function make(config: Record<string, unknown>) {
  const editor = new AreaHubCardEditor();
  const events: Record<string, unknown>[] = [];
  editor.addEventListener("config-changed", (event) =>
    events.push((event as CustomEvent).detail.config),
  );
  editor.setConfig(config);
  document.body.append(editor);
  await vi.waitFor(() =>
    expect(
      editor.shadowRoot?.querySelector("hui-card-features-editor"),
    ).not.toBeNull(),
  );
  return { editor, events };
}
function featureChange(editor: AreaHubCardEditor, features: unknown[]) {
  editor.shadowRoot!.querySelector("hui-card-features-editor")!.dispatchEvent(
    new CustomEvent("features-changed", {
      detail: { features },
      bubbles: true,
    }),
  );
}
const original = () => ({
  type: "custom:area-hub-card",
  area: "kitchen",
  name: " ",
  icon: "",
  sensor_classes: ["temperature", "humidity", "temperature", "custom"],
  alert_classes: [],
  exclude_entities: [],
  icon_state_source: "none",
  icon_state_entity: "input_boolean.remote",
  light_switch_label: "inactive",
  features: [
    {
      type: "area-controls",
      controls: ["switch", "light"],
      nested: { retain: [1, 2] },
    },
  ],
  style_vars: { "--feature-height": "{{ 42 }}px" },
  grid_options: { rows: "auto", columns: 6 },
});

describe("editor configuration preservation", () => {
  it("distinguishes valid repeated classes from invalid configuration", () => {
    const config = original();
    expect(() => parseConfig(config)).not.toThrow();
    const read = readEditorConfig(config);
    expect(read.invalid.has("sensor_classes")).toBe(false);
    expect(read.unrepresentable.has("sensor_classes")).toBe(true);
    const invalid = readEditorConfig({ ...config, sensor_classes: [42, 42] });
    expect(invalid.invalid.has("sensor_classes")).toBe(true);
    expect(invalid.unrepresentable.has("sensor_classes")).toBe(false);
    expect(read.warnings.join(" ")).toMatch(/sensor_classes:.*repeated.*YAML/);
    expect(read.controls.sensor_classes).toEqual(config.sensor_classes);
    expect(read.saved).toBe(config);
  });

  it("keeps repeated classes out of the native selector while preserving them through unrelated edits and cloned echoes", async () => {
    const config = original();
    const snapshot = structuredClone(config);
    const { editor, events } = await make(config);
    expect(field(editor, "sensor_classes")).toBeUndefined();
    expect(field(editor, "name")).toBeDefined();
    expect(events).toHaveLength(0);
    // A complete native payload may contain a changed projection for a field
    // the editor cannot represent; only displayed controls may update saved YAML.
    change(editor, {
      name: "Lounge",
      sensor_classes: ["temperature", "humidity", "custom"],
    });
    expect(events).toEqual([{ ...config, name: "Lounge" }]);
    editor.setConfig(structuredClone(events[0]));
    await editor.updateComplete;
    expect(field(editor, "sensor_classes")).toBeUndefined();
    change(editor, { icon_presentation: "tinted" });
    expect(events.at(-1)).toEqual({
      ...config,
      name: "Lounge",
      icon_presentation: "tinted",
    });
    expect(config).toEqual(snapshot);
  });

  it("restores the selector and clears the warning after YAML repair, including an explicit empty list", async () => {
    const config = original();
    const { editor, events } = await make(config);
    for (const sensor_classes of [["humidity", "custom", "temperature"], []]) {
      const repaired = { ...config, sensor_classes };
      editor.setConfig(repaired);
      await editor.updateComplete;
      expect(field(editor, "sensor_classes")).toBeDefined();
      expect(form(editor).data.sensor_classes).toEqual(sensor_classes);
      expect(editor.shadowRoot!.textContent).not.toContain("repeated");
      change(editor, { name: "After repair" });
      expect(events.at(-1)).toEqual({ ...repaired, name: "After repair" });
    }
  });

  it.each([
    {},
    { features: [] },
    { features: [{ type: "area-controls", controls: ["light"] }] },
  ])(
    "does not emit configuration for unchanged feature lists: %j",
    async (options) => {
      const config = {
        area: "kitchen",
        ...options,
        grid_options: { rows: "auto" },
      };
      const { editor, events } = await make(config);
      featureChange(editor, structuredClone(options.features ?? []));
      expect(events).toHaveLength(0);
      change(editor, { name: "Edited" });
      expect(events).toEqual([{ ...config, name: "Edited" }]);
    },
  );

  it("does not replace an invalid saved feature field with the native editor's empty fallback", async () => {
    const config = { area: "kitchen", features: { invalid: true } };
    const { editor, events } = await make(config);
    featureChange(editor, []);
    expect(events).toHaveLength(0);
    change(editor, { name: "Repair later" });
    expect(events).toEqual([{ ...config, name: "Repair later" }]);
  });

  it("deliberately clears the last feature and keeps that explicit empty list on subsequent no-ops", async () => {
    const config = original();
    const { editor, events } = await make(config);
    featureChange(editor, []);
    expect(events).toEqual([{ ...config, features: [] }]);
    await editor.updateComplete;
    featureChange(editor, []);
    expect(events).toHaveLength(1);
    editor.setConfig(structuredClone(events[0]));
    await editor.updateComplete;
    change(editor, { name: "Empty features retained" });
    expect(events.at(-1)).toEqual({
      ...config,
      features: [],
      name: "Empty features retained",
    });
  });

  it("ignores equivalent full form, feature, and nested-save payloads even when object keys differ in order", async () => {
    const config = {
      ...original(),
      sensor_classes: ["temperature", "humidity"],
    };
    const { editor, events } = await make(config);
    const full = structuredClone(form(editor).data);
    change(editor, full);
    const feature = config.features[0]!;
    featureChange(editor, [
      {
        nested: { retain: [1, 2] },
        controls: [...feature.controls],
        type: feature.type,
      },
    ]);
    let save: ((value: unknown) => void) | undefined;
    editor.addEventListener("edit-sub-element", (event) => {
      save = (event as CustomEvent).detail.saveConfig;
    });
    editor.shadowRoot!.querySelector("hui-card-features-editor")!.dispatchEvent(
      new CustomEvent("edit-detail-element", {
        detail: { subElementConfig: { index: 0 } },
        bubbles: true,
      }),
    );
    expect(save).toBeTypeOf("function");
    save?.(structuredClone(feature));
    expect(events).toHaveLength(0);
  });

  it("keeps original nested values for semantic no-op merges while distinguishing an absent key", () => {
    const saved = original();
    const previous = readEditorConfig(saved).controls;
    const merged = mergeEditorChange(
      saved,
      previous,
      structuredClone(previous),
    );
    expect(merged).toEqual(saved);
    expect(merged.features).toBe(saved.features);
    expect(merged.grid_options).toBe(saved.grid_options);
    const cleared = { ...previous };
    delete cleared.name;
    expect(mergeEditorChange(saved, previous, cleared)).not.toHaveProperty(
      "name",
    );
  });
});
