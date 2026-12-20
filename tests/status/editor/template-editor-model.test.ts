// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import {
  applyTemplateChange,
  shownTemplateControls,
  templateControls,
  templateFormState,
} from "../../../src/status/editor/template-editor-model";

/** The controls change as the user left them; the saved item is the baseline. */
function edit(
  raw: Record<string, unknown>,
  changes: Record<string, unknown>,
): Record<string, unknown> | undefined {
  const state = templateFormState(raw);
  return applyTemplateChange(
    raw,
    state.data,
    { ...state.data, ...changes },
    shownTemplateControls(state),
  );
}

describe("what the template controls show", () => {
  it("shows saved text, numbers, and boolean active as plain text", () => {
    const { data } = templateFormState({
      type: "template",
      text: "{{ 1 }}",
      icon: 5,
      name: "Door",
      color: "red",
      active: true,
      entity: "light.a",
    });
    expect(data).toMatchObject({
      text: "{{ 1 }}",
      icon: "5",
      name: "Door",
      color: "red",
      active: "true",
      entity: "light.a",
    });
  });

  it("leaves a field empty when its value cannot be shown, such as name parts", () => {
    const { data } = templateFormState({
      type: "template",
      name: [{ type: "area" }],
      icon: { nope: true },
      text: false,
      color: null,
    });
    expect(data).toMatchObject({
      name: undefined,
      icon: undefined,
      text: undefined,
      color: undefined,
    });
  });

  it("shows no placeholder or default value", () => {
    const { data } = templateFormState({ type: "template" });
    expect(data).toEqual({
      entity: undefined,
      text: undefined,
      active: undefined,
      icon: undefined,
      name: undefined,
      color: undefined,
      hide_when_inactive: false,
      tap_action: undefined,
    });
  });

  it("shows Hide when inactive only when active is set and not blank", () => {
    const hidden = (raw: Record<string, unknown>) =>
      !shownTemplateControls(templateFormState(raw)).has("hide_when_inactive");
    expect(hidden({ type: "template" })).toBe(true);
    expect(hidden({ type: "template", active: "" })).toBe(true);
    expect(hidden({ type: "template", active: "   " })).toBe(true);
    expect(hidden({ type: "template", active: null })).toBe(true);
    expect(hidden({ type: "template", active: "{{ 1 }}" })).toBe(false);
    expect(hidden({ type: "template", active: false })).toBe(false);
    expect(hidden({ type: "template", active: "false" })).toBe(false);
    // An unusable value is still set, so its toggle stays reachable.
    expect(hidden({ type: "template", active: 3 })).toBe(false);
  });

  it("labels the color by whether the item has a rule", () => {
    expect(templateFormState({ active: "{{ 1 }}" }).ruleItem).toBe(true);
    expect(templateFormState({}).ruleItem).toBe(false);
  });

  it("uses a valid entity as the item's entity and ignores a malformed one", () => {
    expect(templateFormState({ entity: "light.a" }).entityId).toBe("light.a");
    const malformed = templateFormState({ entity: "nope" });
    expect(malformed.entityId).toBeUndefined();
    // The malformed text still shows, so the user can correct it.
    expect(malformed.data.entity).toBe("nope");
  });

  it("shows an unfinished tap action and no tap action for the default", () => {
    expect(
      templateFormState({ tap_action: { action: "navigate" } }).data.tap_action,
    ).toEqual({ action: "navigate" });
    expect(templateFormState({}).data.tap_action).toBeUndefined();
    expect(
      templateFormState({ tap_action: { action: "toggle" } }).data.tap_action,
    ).toBeUndefined();
  });

  it("has a control for every key it manages", () => {
    expect([...templateControls].sort()).toEqual(
      [
        "active",
        "color",
        "entity",
        "hide_when_inactive",
        "icon",
        "name",
        "tap_action",
        "text",
      ].sort(),
    );
  });
});

describe("what a change writes", () => {
  const item = { type: "template", mystery: { keep: true } };

  it("writes a typed value as a plain string", () => {
    expect(edit(item, { text: "{{ 1 + 1 }}" })).toEqual({
      ...item,
      text: "{{ 1 + 1 }}",
    });
    expect(edit(item, { active: "true" })).toEqual({ ...item, active: "true" });
    expect(edit(item, { icon: "mdi:home" })).toEqual({
      ...item,
      icon: "mdi:home",
    });
  });

  it("keeps whitespace the user typed inside a value", () => {
    expect(edit(item, { text: " a  b " })).toEqual({ ...item, text: " a  b " });
  });

  it.each([
    ["an empty string, as the template selector emits", ""],
    ["undefined", undefined],
    ["null", null],
    ["only whitespace", "  \n"],
  ])("removes the key when a field is cleared to %s", (_name, cleared) => {
    for (const key of ["text", "active", "icon", "name", "color"]) {
      const saved = { ...item, [key]: "x" };
      const next = edit(saved, { [key]: cleared });
      expect(next).toEqual(item);
      expect(next).not.toHaveProperty(key);
    }
  });

  it("never writes a blank, whatever the control emits", () => {
    for (const key of ["text", "active", "icon", "name", "color", "entity"]) {
      for (const blank of ["", " ", undefined, null]) {
        const next = edit(item, { [key]: blank });
        const written = (next ?? item) as Record<string, unknown>;
        expect(Object.values(written)).not.toContain("");
        expect(Object.values(written)).not.toContain(null);
        expect(Object.values(written)).not.toContain(undefined);
      }
    }
  });

  it("keeps an existing blank until its own field is edited", () => {
    const saved = { ...item, icon: "", text: "", color: "  " };
    // An unrelated edit leaves the blanks alone.
    expect(edit(saved, { name: "Door" })).toEqual({ ...saved, name: "Door" });
    // The selector re-emitting the same blank is not an edit.
    expect(edit(saved, { icon: "", text: undefined })).toBeUndefined();
    // Typing and then clearing removes the key.
    expect(edit(saved, { icon: "mdi:home" })).toEqual({
      ...saved,
      icon: "mdi:home",
    });
    expect(edit({ ...saved, icon: "mdi:home" }, { icon: "" })).toEqual({
      type: "template",
      mystery: { keep: true },
      text: "",
      color: "  ",
    });
  });

  it("returns nothing when nothing changed", () => {
    expect(edit({ ...item, text: "{{ 1 }}", name: "A" }, {})).toBeUndefined();
  });

  it("leaves a value the control cannot show untouched by other edits", () => {
    const saved = { ...item, name: [{ type: "area" }], active: { x: 1 } };
    expect(edit(saved, { text: "t" })).toEqual({ ...saved, text: "t" });
    // Showing it empty and re-emitting empty is not an edit.
    expect(edit(saved, { name: undefined, active: "" })).toBeUndefined();
  });

  it("replaces an unshowable value only when the user types a new one", () => {
    const saved = { ...item, name: [{ type: "area" }] };
    expect(edit(saved, { name: "Door" })).toEqual({ ...saved, name: "Door" });
  });

  it("does not change a number or boolean when shown and left alone", () => {
    const saved = { ...item, icon: 5, active: true };
    expect(edit(saved, {})).toBeUndefined();
  });

  it("writes and removes the entity, trimming what was typed", () => {
    expect(edit(item, { entity: " light.a " })).toEqual({
      ...item,
      entity: "light.a",
    });
    expect(edit({ ...item, entity: "light.a" }, { entity: "" })).toEqual(item);
    expect(edit({ ...item, entity: "light.a" }, { entity: undefined })).toEqual(
      item,
    );
  });

  it("writes Hide when inactive as true and removes it as false", () => {
    const rule = { ...item, active: "{{ 1 }}" };
    expect(edit(rule, { hide_when_inactive: true })).toEqual({
      ...rule,
      hide_when_inactive: true,
    });
    expect(
      edit(
        { ...rule, hide_when_inactive: true },
        { hide_when_inactive: false },
      ),
    ).toEqual(rule);
  });

  it("ignores a control that is not on screen", () => {
    // Without an active rule the toggle is hidden, so a stray value is ignored.
    expect(edit(item, { hide_when_inactive: true })).toBeUndefined();
  });

  it("drops the blank path Home Assistant writes for a new Navigate action", () => {
    expect(
      edit(item, { tap_action: { action: "navigate", navigation_path: "" } }),
    ).toEqual({ ...item, tap_action: { action: "navigate" } });
    expect(edit(item, { tap_action: { action: "url", url_path: "" } })).toEqual(
      { ...item, tap_action: { action: "url" } },
    );
  });

  it("writes an explicit More info and removes a cleared tap action", () => {
    expect(edit(item, { tap_action: { action: "more-info" } })).toEqual({
      ...item,
      tap_action: { action: "more-info" },
    });
    expect(
      edit(
        { ...item, tap_action: { action: "none" } },
        { tap_action: undefined },
      ),
    ).toEqual(item);
  });

  it("keeps a deferred tap action untouched through other edits", () => {
    const saved = { ...item, tap_action: { action: "toggle" } };
    expect(edit(saved, { text: "t" })).toEqual({ ...saved, text: "t" });
  });

  it("never modifies the saved item", () => {
    const saved = Object.freeze({ ...item, text: "x" });
    expect(() => edit(saved, { text: "" })).not.toThrow();
    expect(saved.text).toBe("x");
  });
});
