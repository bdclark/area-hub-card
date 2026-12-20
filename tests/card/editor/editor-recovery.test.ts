// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AreaHubCardEditor } from "../../../src/card/editor/area-hub-card-editor";
import { parseConfig } from "../../../src/card/config";
import { change, field } from "./editor-form-helper";

import { registerNativeFeatures } from "../features/ha-feature-stubs";

beforeAll(() => {
  registerNativeFeatures();
  if (!customElements.get("hui-card-features-editor"))
    customElements.define(
      "hui-card-features-editor",
      class extends HTMLElement {},
    );
});
afterEach(() => {
  document.body.replaceChildren();
  vi.useRealTimers();
});

function makeEditor(config: Record<string, unknown>) {
  const editor = new AreaHubCardEditor();
  document.body.append(editor);
  editor.setConfig(config);
  return editor;
}
function warnings(editor: AreaHubCardEditor) {
  return [...(editor.shadowRoot?.querySelectorAll('[role="alert"]') ?? [])]
    .map((el) => el.textContent)
    .join(" ");
}

describe("editor validation and recovery", () => {
  it("retains invalid and unknown values through an unrelated edit, then clears repaired warnings", async () => {
    const config = {
      area: "kitchen",
      icon_color: "banana",
      sensor_classes: 4,
      style_vars: { "--feature-height": "{{ 56 }}px" },
      grid_options: { rows: "auto" },
      visibility: [{ condition: "screen" }],
      custom_key: { value: 3 },
      features: [{ type: "area-controls", controls: ["switch"] }],
    };
    const snapshot = structuredClone(config);
    const editor = makeEditor(config);
    const changes: Record<string, unknown>[] = [];
    editor.addEventListener("config-changed", (event) =>
      changes.push((event as CustomEvent).detail.config),
    );
    await editor.updateComplete;
    expect(warnings(editor)).toContain("icon_color");
    expect(warnings(editor)).toContain("sensor_classes");
    expect(warnings(editor)).toContain("custom_key");
    expect(warnings(editor)).not.toContain("grid_options");
    expect(warnings(editor)).not.toContain("visibility");
    expect(changes).toHaveLength(0);
    expect(field(editor, "icon_color")).toBeUndefined();
    change(editor, { name: "Lounge" });
    expect(changes.at(-1)).toEqual({ ...config, name: "Lounge" });
    expect(config).toEqual(snapshot);
    expect(() => parseConfig(config)).toThrow("sensor_classes");
    const repaired: Record<string, unknown> = {
      ...config,
      icon_color: "red",
      sensor_classes: [],
    };
    delete repaired.custom_key;
    editor.setConfig(repaired);
    await editor.updateComplete;
    expect(warnings(editor)).toBe("");
    expect(field(editor, "icon_color")).toBeDefined();
    expect(changes).toHaveLength(1);
  });

  it("opens malformed fields safely and preserves them while editing a valid action", async () => {
    const config = {
      area: 42,
      name: {},
      icon: [],
      sensor_classes: false,
      alert_classes: null,
      exclude_entities: {},
      icon_state_source: "bad",
      icon_state_entity: 6,
      light_switch_label: {},
      icon_color: 3,
      icon_presentation: "solid",
      features: {},
      features_position: "top",
      style_vars: [],
      icon_tap_action: [],
    };
    const editor = makeEditor(config);
    await editor.updateComplete;
    expect(warnings(editor)).toContain("area");
    expect(warnings(editor)).toContain("features");
    expect(warnings(editor)).toContain("style_vars");
    let saved: unknown;
    editor.addEventListener(
      "config-changed",
      (event) => (saved = (event as CustomEvent).detail.config),
    );
    change(editor, { tap_action: { action: "none" } });
    expect(saved).toEqual({ ...config, tap_action: { action: "none" } });
  });

  it("warns for a missing conditional entity and accepts its visual repair", async () => {
    const editor = makeEditor({ area: "kitchen", icon_state_source: "entity" });
    await editor.updateComplete;
    expect(warnings(editor)).toContain("icon_state_entity");
    let saved: unknown;
    editor.addEventListener(
      "config-changed",
      (event) => (saved = (event as CustomEvent).detail.config),
    );
    change(editor, { icon_state_entity: "light.a" });
    await editor.updateComplete;
    expect(warnings(editor)).not.toContain("required");
    expect(saved).toEqual({
      area: "kitchen",
      icon_state_source: "entity",
      icon_state_entity: "light.a",
    });
  });

  it("warns after the registration grace period and recovers when the element registers", async () => {
    vi.useFakeTimers();
    const editor = makeEditor({
      area: "kitchen",
      features: [{ type: "custom:editor-late-recovery" }],
    });
    await editor.updateComplete;
    expect(warnings(editor)).not.toContain("not registered");
    await vi.advanceTimersByTimeAsync(1000);
    change(editor, { name: "Edited during registration" });
    await vi.advanceTimersByTimeAsync(1000);
    await editor.updateComplete;
    expect(warnings(editor)).toContain("features[0].type");
    expect(warnings(editor)).toContain("dashboard resource");
    customElements.define("editor-late-recovery", class extends HTMLElement {});
    await Promise.resolve();
    await editor.updateComplete;
    expect(warnings(editor)).not.toContain("features[0].type");
  });

  it("ignores stale registration callbacks after config replacement and disconnect", async () => {
    vi.useFakeTimers();
    const editor = makeEditor({
      area: "kitchen",
      features: [{ type: "custom:editor-old-feature" }],
    });
    editor.setConfig({ area: "kitchen", features: [] });
    customElements.define("editor-old-feature", class extends HTMLElement {});
    await vi.advanceTimersByTimeAsync(2000);
    await editor.updateComplete;
    expect(warnings(editor)).toBe("");
    editor.setConfig({
      area: "kitchen",
      features: [{ type: "custom:editor-disconnected-feature" }],
    });
    editor.remove();
    expect(vi.getTimerCount()).toBe(0);
  });
});
