// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import {
  activeStatesPlaceholders,
  applyEntityChange,
  entityControls,
  entityFormState,
  shownEntityControls,
} from "../../../src/status/editor/entity-editor-model";

describe("entity item controls", () => {
  it("shows the three Active states placeholders", () => {
    expect(
      entityFormState({ type: "entity", entity: "light.a" })
        .activeStatesPlaceholder,
    ).toBe(activeStatesPlaceholders.onOff);
    expect(
      entityFormState({ type: "entity", entity: "sensor.t" })
        .activeStatesPlaceholder,
    ).toBe(activeStatesPlaceholders.none);
    const plain = entityFormState({
      type: "entity",
      entity: "light.a",
      active_states: [],
    });
    expect(plain.activeStatesPlaceholder).toBe(activeStatesPlaceholders.plain);
    expect(plain.data.active_states).toEqual([]);
    expect(plain.ruleItem).toBe(false);
  });

  it("shows no placeholder once states are chosen, and never saves one", () => {
    const state = entityFormState({
      type: "entity",
      entity: "sensor.t",
      active_states: ["21.5"],
    });
    expect(state.activeStatesPlaceholder).toBeUndefined();
    expect(state.ruleItem).toBe(true);
    expect(state.data.active_states).toEqual(["21.5"]);
  });

  it("falls back to the domain default for an invalid active_states", () => {
    const state = entityFormState({
      type: "entity",
      entity: "light.a",
      active_states: [true],
    });
    expect(state.data.active_states).toBeUndefined();
    expect(state.activeStatesPlaceholder).toBe(activeStatesPlaceholders.onOff);
  });

  it("treats a stub with no entity as a plain item with empty controls", () => {
    const stub = entityFormState({ type: "entity" });
    expect(stub.ruleItem).toBe(false);
    expect(stub.entityId).toBeUndefined();
    expect(stub.data).toMatchObject({
      entity: undefined,
      state_content: false,
      active_states: undefined,
      icon: undefined,
      name: undefined,
      color: undefined,
      hide_when_inactive: false,
      tap_action: undefined,
    });
  });

  it("shows only what a control can represent", () => {
    const state = entityFormState({
      type: "entity",
      entity: "light.a",
      icon: "{{ 'mdi:x' }}",
      name: "{{ 'x' }}",
      color: "not-a-color-at-all",
      state_content: ["last_changed"],
      tap_action: { action: "toggle" },
    });
    expect(state.data).toMatchObject({
      icon: undefined,
      name: undefined,
      color: undefined,
      state_content: false,
      tap_action: undefined,
    });
  });

  it("keeps showing a Navigate or URL action that has no target yet", () => {
    for (const tap_action of [
      { action: "navigate" },
      { action: "url", url_path: "" },
    ])
      expect(
        entityFormState({ type: "entity", entity: "light.a", tap_action }).data
          .tap_action,
      ).toEqual(tap_action);
  });

  it("shows the saved color name, not the resolved CSS", () => {
    expect(
      entityFormState({ type: "entity", entity: "light.a", color: "red" }).data
        .color,
    ).toBe("red");
  });

  it("shows a single-string or one-item state_content as on", () => {
    for (const state_content of ["state", ["state"]])
      expect(
        entityFormState({ type: "entity", entity: "light.a", state_content })
          .data.state_content,
      ).toBe(true);
  });

  it("shows name parts and explicit actions", () => {
    const state = entityFormState({
      type: "entity",
      entity: "light.a",
      name: [{ type: "device" }, { type: "text", text: "x" }],
      tap_action: { action: "more-info" },
    });
    expect(state.data.name).toEqual([
      { type: "device" },
      { type: "text", text: "x" },
    ]);
    expect(state.data.tap_action).toEqual({ action: "more-info" });
  });
});

describe("entity item changes", () => {
  const edit = (
    raw: Record<string, unknown>,
    patch: Record<string, unknown>,
  ) => {
    const state = entityFormState(raw);
    return applyEntityChange(
      raw,
      state.data,
      { ...state.data, ...patch },
      shownEntityControls(state),
    );
  };
  const base = { type: "entity", entity: "light.a" };

  it("writes a picked value and nothing else", () => {
    expect(edit(base, { icon: "mdi:lamp" })).toEqual({
      ...base,
      icon: "mdi:lamp",
    });
    expect(edit(base, { color: "red" })).toEqual({ ...base, color: "red" });
    expect(edit(base, { name: [{ type: "entity" }] })).toEqual({
      ...base,
      name: [{ type: "entity" }],
    });
    expect(edit(base, { entity: "light.b" })).toEqual({
      type: "entity",
      entity: "light.b",
    });
  });

  it("reports no change when the controls match what they showed", () => {
    expect(edit(base, {})).toBeUndefined();
    expect(edit({ ...base, icon: "" }, {})).toBeUndefined();
  });

  it("clears each control by removing its key, never writing a blank", () => {
    const full = {
      ...base,
      icon: "mdi:lamp",
      name: "Lamp",
      color: "red",
      active_states: ["on"],
      tap_action: { action: "none" },
    };
    for (const key of [
      "icon",
      "name",
      "color",
      "active_states",
      "tap_action",
    ]) {
      for (const cleared of [undefined, null, "", []]) {
        const next = edit(full, { [key]: cleared });
        expect(next).toBeDefined();
        expect(key in next!).toBe(false);
        expect(Object.values(next!)).not.toContain("");
        expect(Object.values(next!)).not.toContain(null);
      }
    }
  });

  it("removes the entity key when the required picker is cleared", () => {
    expect(edit(base, { entity: undefined })).toEqual({ type: "entity" });
    expect(edit(base, { entity: "" })).toEqual({ type: "entity" });
  });

  it("toggles state_content and hide_when_inactive by writing or removing the key", () => {
    expect(edit(base, { state_content: true })).toEqual({
      ...base,
      state_content: "state",
    });
    expect(
      edit({ ...base, state_content: "state" }, { state_content: false }),
    ).toEqual(base);
    expect(edit(base, { hide_when_inactive: true })).toEqual({
      ...base,
      hide_when_inactive: true,
    });
    expect(
      edit(
        { ...base, hide_when_inactive: true },
        { hide_when_inactive: false },
      ),
    ).toEqual(base);
  });

  it("replaces an unsupported state_content only when the toggle is used", () => {
    const raw = { ...base, state_content: ["last_changed"] };
    expect(edit(raw, { icon: "mdi:lamp" })).toEqual({
      ...raw,
      icon: "mdi:lamp",
    });
    expect(edit(raw, { state_content: true })).toEqual({
      ...base,
      state_content: "state",
    });
  });

  it("saves a chosen list of states, and an explicit More info", () => {
    expect(edit(base, { active_states: ["on", "unknown"] })).toEqual({
      ...base,
      active_states: ["on", "unknown"],
    });
    expect(edit(base, { tap_action: { action: "more-info" } })).toEqual({
      ...base,
      tap_action: { action: "more-info" },
    });
  });

  it("drops the blank path Home Assistant writes when Navigate is chosen", () => {
    expect(
      edit(base, { tap_action: { action: "navigate", navigation_path: "" } }),
    ).toEqual({ ...base, tap_action: { action: "navigate" } });
    expect(
      edit(
        { ...base, tap_action: { action: "navigate", navigation_path: "/a" } },
        { tap_action: { action: "navigate", navigation_path: "" } },
      ),
    ).toEqual({ ...base, tap_action: { action: "navigate" } });
  });

  it("keeps active_states: [] until the user picks states", () => {
    const raw = { ...base, active_states: [] };
    expect(edit(raw, { icon: "mdi:lamp" })).toEqual({
      ...raw,
      icon: "mdi:lamp",
    });
    expect(edit(raw, { active_states: ["on"] })).toEqual({
      ...base,
      active_states: ["on"],
    });
  });

  it("preserves blanks, dormant fields, unknown keys, and YAML-only values", () => {
    const raw = {
      ...base,
      icon: "",
      text: "{{ 1 }}",
      active: "{{ true }}",
      mystery: { nested: [1, 2] },
      visibility: [{ condition: "state", state: "on" }],
      style_vars: { "--area-hub-status-active-color": "red" },
      tap_action: {
        action: "navigate",
        navigation_path: "/x",
        confirmation: true,
      },
    };
    const next = edit(raw, { color: "blue" });
    expect(next).toEqual({ ...raw, color: "blue" });
    expect(next?.icon).toBe("");
  });

  it("ignores a hidden control and an unusable list of states", () => {
    const sensor = { type: "entity", entity: "sensor.t" };
    expect(edit(sensor, { hide_when_inactive: true })).toBeUndefined();
    expect(edit(base, { active_states: [1, 2] })).toBeUndefined();
  });

  it("writes only a changed control's key, leaving the item's key order alone", () => {
    const next = edit(
      { ...base, icon: "mdi:a", color: "red" },
      { icon: "mdi:b" },
    );
    expect(Object.keys(next!)).toEqual(["type", "entity", "icon", "color"]);
  });

  it("covers every control", () => {
    expect([...entityControls].sort()).toEqual([
      "active_states",
      "color",
      "entity",
      "hide_when_inactive",
      "icon",
      "name",
      "state_content",
      "tap_action",
    ]);
  });
});
