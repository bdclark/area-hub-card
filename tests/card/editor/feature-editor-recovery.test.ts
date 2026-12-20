// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { AreaHubCardEditor } from "../../../src/card/editor/area-hub-card-editor";
import { AreaHubCard } from "../../../src/card/area-hub-card";
import { EditorFeatures } from "../../../src/card/editor/editor-features";
import { registerNativeFeatures } from "../features/ha-feature-stubs";
import { change } from "./editor-form-helper";

registerNativeFeatures();
customElements.define("ha-form", class extends HTMLElement {});
customElements.define("hui-card-features", class extends HTMLElement {});
// Model the native editor's actual object-key and string-type assumptions.
customElements.define(
  "hui-card-features-editor",
  class extends HTMLElement {
    private keys = new WeakMap<object, number>();
    private current: Record<string, unknown>[] = [];
    set features(features: Record<string, unknown>[]) {
      features.forEach((feature, index) => {
        this.keys.set(feature, index);
        if (typeof feature.type !== "string")
          throw new Error("Feature type must be a string");
      });
      this.current = features;
    }
    get features() {
      return this.current;
    }
  },
);
customElements.define(
  "review-configurable-feature",
  class extends HTMLElement {
    setConfig(config: Record<string, unknown>): void {
      if (!Array.isArray(config.entries))
        throw new Error("entries must be a list");
      // Model a feature that normalizes its input to ensure probing uses a copy.
      config.normalized = true;
    }
  },
);

const hass = {
  areas: { kitchen: { name: "Kitchen" } },
  states: {},
  localize: () => "",
};
type NativeEditor = HTMLElement & { features: Record<string, unknown>[] };
function native(editor: AreaHubCardEditor): NativeEditor {
  return editor.shadowRoot!.querySelector(
    "hui-card-features-editor",
  )! as NativeEditor;
}
function emit(editor: AreaHubCardEditor, features: unknown[]) {
  native(editor).dispatchEvent(
    new CustomEvent("features-changed", {
      detail: { features },
      bubbles: true,
    }),
  );
}
function warnings(editor: AreaHubCardEditor): string {
  return [...editor.shadowRoot!.querySelectorAll("[data-feature-index]")]
    .map((el) => el.textContent)
    .join(" ");
}
async function make(features: unknown[]) {
  const editor = new AreaHubCardEditor();
  editor.hass = hass;
  const config = {
    area: "kitchen",
    features,
    grid_options: { rows: "auto" },
    style_vars: { "--feature-height": "{{ 42 }}px" },
  };
  const events: Record<string, unknown>[] = [];
  editor.addEventListener("config-changed", (event) =>
    events.push((event as CustomEvent).detail.config),
  );
  editor.setConfig(config);
  document.body.append(editor);
  await vi.waitFor(() => expect(native(editor)).not.toBeNull());
  return { editor, config, events };
}
afterEach(() => {
  document.body.replaceChildren();
  vi.useRealTimers();
});

describe("feature editor recovery", () => {
  it("protects the native editor and restores every saved value after list operations", async () => {
    const controls = { type: "area-controls", controls: ["switch", "light"] };
    const custom = {
      type: "custom:review-configurable-feature",
      entries: [{ entity_id: "light.a", nested: { value: 1 } }],
    };
    const features = [null, 7, "broken", {}, { type: 42 }, controls, custom];
    const snapshot = structuredClone(features);
    const { editor, config, events } = await make(features);
    expect(native(editor).features).toHaveLength(features.length);
    expect(
      native(editor).features.every((item) => typeof item.type === "string"),
    ).toBe(true);
    for (let index = 0; index < 5; index++)
      expect(warnings(editor)).toContain(`features[${index}]`);
    expect(events).toHaveLength(0);
    change(editor, { name: "Edited name" });
    expect(events.at(-1)).toEqual({ ...config, name: "Edited name" });
    await editor.updateComplete;
    const projected = native(editor).features;
    emit(editor, [projected[6], ...projected.slice(0, 6)]);
    expect(events.at(-1)?.features).toEqual([custom, ...features.slice(0, 6)]);
    await editor.updateComplete;
    const reordered = native(editor).features;
    emit(
      editor,
      reordered.filter((_item, index) => index !== 2),
    );
    expect(events.at(-1)?.features).toEqual([
      custom,
      null,
      "broken",
      {},
      { type: 42 },
      controls,
    ]);
    expect(features).toEqual(snapshot);
    expect(events.at(-1)?.grid_options).toEqual(config.grid_options);
    expect(events.at(-1)?.style_vars).toEqual(config.style_vars);
  });

  it("maps nested edits to the saved index after malformed entries and reorder", async () => {
    const controls = { type: "area-controls", controls: ["light"] };
    const { editor, events } = await make([null, { type: 3 }, controls]);
    emit(editor, [
      native(editor).features[2],
      ...native(editor).features.slice(0, 2),
    ]);
    await editor.updateComplete;
    let save: ((feature: unknown) => void) | undefined;
    editor.addEventListener("edit-sub-element", (event) => {
      save = (event as CustomEvent).detail.saveConfig;
    });
    native(editor).dispatchEvent(
      new CustomEvent("edit-detail-element", {
        detail: { subElementConfig: { index: 0 } },
        bubbles: true,
      }),
    );
    const revised = { ...controls, controls: ["switch", "light"] };
    // Native nested editing can detach the main editor and echo cloned config.
    editor.remove();
    editor.setConfig(structuredClone(events.at(-1)));
    save?.(revised);
    expect(events.at(-1)?.features).toEqual([revised, null, { type: 3 }]);
    const again = { ...revised, controls: ["fan"] };
    save?.(again);
    expect(events.at(-1)?.features).toEqual([again, null, { type: 3 }]);
    document.body.append(editor);
    await editor.updateComplete;
    native(editor).dispatchEvent(
      new CustomEvent("edit-detail-element", {
        detail: { subElementConfig: { index: 0 } },
        bubbles: true,
      }),
    );
    editor.setConfig({ area: "kitchen", features: [null] });
    await editor.updateComplete;
    save?.(controls);
    expect(events.at(-1)?.features).toEqual([again, null, { type: 3 }]);
  });

  it("shares indexed unknown and rejected-feature errors with runtime while retaining inapplicable slots", async () => {
    const features = [
      { type: "not-real" },
      { type: "custom:review-configurable-feature", entries: false },
      { type: "toggle" },
      { type: "area-controls" },
    ];
    const { editor, config, events } = await make(features);
    const card = new AreaHubCard();
    card.hass = hass;
    card.setConfig(config);
    document.body.append(card);
    await vi.waitFor(() =>
      expect(warnings(editor)).toContain("entries must be a list"),
    );
    await card.updateComplete;
    for (const index of [0, 1]) {
      const runtime = card
        .shadowRoot!.querySelector(
          `[data-feature-index="${index}"] .feature-error`,
        )!
        .textContent!.trim();
      const warning = editor
        .shadowRoot!.querySelector(`[data-feature-index="${index}"]`)!
        .textContent!.trim();
      expect(runtime).toBe(warning);
    }
    expect(warnings(editor)).toContain("features[0].type");
    expect(warnings(editor)).not.toContain("features[2]");
    expect(card.shadowRoot!.querySelectorAll(".slot")).toHaveLength(4);
    expect(card.getGridOptions().rows).toBe(5);
    const repaired = {
      ...config,
      features: [
        features[0],
        { type: "custom:review-configurable-feature", entries: [] },
        features[2],
        features[3],
      ],
    };
    editor.setConfig(repaired);
    card.setConfig(repaired);
    await editor.updateComplete;
    await card.updateComplete;
    expect(warnings(editor)).toContain("features[0].type");
    expect(warnings(editor)).not.toContain("features[1]");
    expect(
      card.shadowRoot!.querySelector('[data-feature-index="1"] .feature-error'),
    ).toBeNull();
    expect(events).toHaveLength(0);
    expect(config.features).toEqual(features);
    expect(repaired.features[1]).not.toHaveProperty("normalized");
  });

  it("keeps missing custom registration pending across unrelated edits and recovers after the deadline", async () => {
    vi.useFakeTimers();
    const editor = new AreaHubCardEditor();
    editor.hass = hass;
    editor.setConfig({
      area: "kitchen",
      features: [null, { type: "custom:review-late-editor" }],
    });
    document.body.append(editor);
    await editor.updateComplete;
    await Promise.resolve();
    await editor.updateComplete;
    await vi.advanceTimersByTimeAsync(1000);
    change(editor, { name: "Unrelated" });
    await vi.advanceTimersByTimeAsync(1000);
    await editor.updateComplete;
    expect(warnings(editor)).toContain(
      "features[1].type: custom feature is not registered",
    );
    customElements.define(
      "review-late-editor",
      class extends HTMLElement {
        setConfig() {}
      },
    );
    await Promise.resolve();
    await editor.updateComplete;
    expect(warnings(editor)).not.toContain("features[1]");
    expect(warnings(editor)).toContain("features[0]");
    editor.remove();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("editor feature projection", () => {
  it("preserves duplicate entries, malformed values, and newly added native entries without leaking placeholders", () => {
    const item = { type: "toggle" };
    const saved = [item, item, null, false, { type: ["toggle"] }];
    const projection = new EditorFeatures(saved, [
      undefined,
      undefined,
      "features[2]: fix in YAML",
      "features[3]: fix in YAML",
      "features[4]: fix in YAML",
    ]);
    expect(new Set(projection.features).size).toBe(5);
    const added = { type: "area-controls" };
    expect(projection.restore([...projection.features, added])).toEqual([
      ...saved,
      added,
    ]);
    expect(
      projection.restore([projection.features[4], projection.features[0]]),
    ).toEqual([saved[4], item]);
  });
});
