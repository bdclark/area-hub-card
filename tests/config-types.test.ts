import { describe, expect, it } from "vitest";
import { parseConfig } from "../src/config";
import { readEditorConfig } from "../src/editor-config";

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
