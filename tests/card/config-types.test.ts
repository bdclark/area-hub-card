import { describe, expect, it } from "vitest";
import {
  ConfigField,
  parseConfig,
  validateConfigField,
} from "../../src/card/config";
import { readEditorConfig } from "../../src/card/editor/editor-config";

describe("configuration enum types", () => {
  it("rejects coerced icon sources and keeps their values available for editor repair", () => {
    for (const source of [
      ["none"],
      ["entity"],
      null,
      undefined,
      0,
      false,
      { toString: () => "none" },
    ]) {
      const config = { area: "kitchen", icon_state_source: source };
      expect(() => parseConfig(config)).toThrow("icon_state_source");
      const editor = readEditorConfig(config);
      expect(editor.invalid.has("icon_state_source")).toBe(true);
      expect(editor.saved.icon_state_source).toBe(source);
    }
    for (const source of ["none", "area_lighting", "entity"]) {
      expect(() =>
        parseConfig({
          area: "kitchen",
          icon_state_source: source,
          icon_state_entity: "light.a",
        }),
      ).not.toThrow();
    }
  });

  it("rejects non-string actions on both surfaces before target execution", () => {
    for (const field of ["tap_action", "icon_tap_action"]) {
      for (const action of [
        ["none"],
        ["navigate"],
        ["url"],
        ["perform-action"],
        null,
        undefined,
        1,
        true,
        { toString: () => "none" },
      ]) {
        const config = { area: "kitchen", [field]: { action } };
        expect(() => parseConfig(config)).toThrow(field);
        const editor = readEditorConfig(config);
        expect(editor.invalid.has(field)).toBe(true);
        expect(editor.saved[field]).toEqual({ action });
      }
      for (const action of [
        { action: "none" },
        { action: "navigate", navigation_path: "/home" },
        { action: "url", url_path: "https://example.com" },
        {
          action: "perform-action",
          perform_action: "light.toggle",
          target: { entity_id: "light.a" },
        },
      ])
        expect(() =>
          parseConfig({ area: "kitchen", [field]: action }),
        ).not.toThrow();
    }
  });
});

const fieldCases: { field: ConfigField; valid: unknown; invalid: unknown }[] = [
  { field: "area", valid: "kitchen", invalid: " " },
  { field: "name", valid: "", invalid: {} },
  { field: "icon", valid: " ", invalid: [] },
  {
    field: "sensor_classes",
    valid: ["illuminance", "illuminance"],
    invalid: [null],
  },
  { field: "alert_classes", valid: [], invalid: [false] },
  { field: "icon_state_source", valid: "none", invalid: ["none"] },
  { field: "icon_state_entity", valid: "switch.outside", invalid: 3 },
  { field: "light_switch_label", valid: "", invalid: null },
  { field: "icon_color", valid: "#abcd", invalid: "state" },
  { field: "icon_presentation", valid: "tinted", invalid: "solid" },
  {
    field: "features",
    valid: [null, { type: "not-yet-registered" }],
    invalid: {},
  },
  { field: "features_position", valid: "inline", invalid: "top" },
  { field: "exclude_entities", valid: ["light.a"], invalid: "light.a" },
  {
    field: "style_vars",
    valid: { "--feature-height": "{{ 56 }}px" },
    invalid: [],
  },
  {
    field: "tap_action",
    valid: { action: "navigate", navigation_path: "/room" },
    invalid: { action: "navigate" },
  },
  {
    field: "icon_tap_action",
    valid: {
      action: "perform-action",
      perform_action: "light.toggle",
      target: { area_id: ["kitchen"] },
    },
    invalid: {
      action: "perform-action",
      perform_action: "light.toggle",
      target: { area_id: [1] },
    },
  },
];

describe("shared field validation", () => {
  it.each(fieldCases)(
    "keeps runtime and editor validation aligned for $field",
    ({ field, valid, invalid }) => {
      const good = { area: "kitchen", [field]: valid };
      expect(() => validateConfigField(field, valid)).not.toThrow();
      expect(parseConfig(good)).toBe(good);
      expect(readEditorConfig(good).invalid.has(field)).toBe(false);
      const bad = { area: "kitchen", [field]: invalid };
      expect(() => validateConfigField(field, invalid)).toThrow(field);
      expect(() => parseConfig(bad)).toThrow(field);
      const editor = readEditorConfig(bad);
      expect(editor.invalid.has(field)).toBe(true);
      expect(editor.saved).toBe(bad);
      expect(editor.saved[field]).toBe(invalid);
    },
  );

  it("separates a valid field from an incomplete dependent configuration", () => {
    expect(() =>
      validateConfigField("icon_state_source", "entity"),
    ).not.toThrow();
    const config = { area: "kitchen", icon_state_source: "entity" };
    expect(() => parseConfig(config)).toThrow("icon_state_entity is required");
    const editor = readEditorConfig(config);
    expect(editor.invalid.has("icon_state_source")).toBe(false);
    expect(editor.warnings.join(" ")).toContain("icon_state_entity");
    expect(editor.controls.icon_state_source).toBe("entity");
    expect(editor.saved).not.toHaveProperty("icon_state_entity");
    expect(() =>
      parseConfig({ ...config, icon_state_entity: "light.outside" }),
    ).not.toThrow();
    const unrelated = readEditorConfig({ area: 7, name: "Valid name" });
    expect(unrelated.controls.name).toBe("Valid name");
    expect(unrelated.invalid.has("area")).toBe(true);
  });
});
