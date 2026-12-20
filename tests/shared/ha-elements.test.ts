// @vitest-environment jsdom

import { describe, expect, it, vi } from "vitest";
import {
  ensureCardForm,
  ensureFeatureEditor,
  ensureFeatureHost,
} from "../../src/shared/ha-elements";

/** Hide the named elements from the registry for one test. */
function hideElements(...names: string[]) {
  const get = customElements.get.bind(customElements);
  return vi
    .spyOn(customElements, "get")
    .mockImplementation((name) =>
      names.includes(name) ? undefined : get(name),
    );
}

describe("Home Assistant feature editor loading", () => {
  it("loads the Area Card editor when the feature host registered first", async () => {
    customElements.define("hui-card-features", class extends HTMLElement {});
    const createCardElement = vi.fn(() => {
      customElements.define(
        "hui-area-card",
        class extends HTMLElement {
          static async getConfigElement(): Promise<HTMLElement> {
            customElements.define(
              "hui-card-features-editor",
              class extends HTMLElement {},
            );
            return document.createElement("div");
          }
        },
      );
      return document.createElement("hui-area-card");
    });
    const loadCardHelpers = vi.fn(async () => ({ createCardElement }));
    vi.stubGlobal("loadCardHelpers", loadCardHelpers);

    try {
      await ensureFeatureEditor();
      expect(loadCardHelpers).toHaveBeenCalledOnce();
      expect(createCardElement).toHaveBeenCalledWith({
        type: "area",
        area: "kitchen",
      });
      expect(customElements.get("hui-card-features-editor")).toBeDefined();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("loads ha-form even if the feature editor has registered independently", async () => {
    if (!customElements.get("hui-card-features-editor"))
      customElements.define(
        "hui-card-features-editor",
        class extends HTMLElement {},
      );
    if (!customElements.get("hui-area-card"))
      customElements.define(
        "hui-area-card",
        class extends HTMLElement {
          static async getConfigElement(): Promise<HTMLElement> {
            return document.createElement("div");
          }
        },
      );
    const areaClass = customElements.get(
      "hui-area-card",
    ) as CustomElementConstructor & {
      getConfigElement: () => Promise<HTMLElement>;
    };
    const load = vi
      .spyOn(areaClass, "getConfigElement")
      .mockResolvedValue(document.createElement("div"));
    try {
      let ready = false;
      const loading = ensureCardForm().then(() => {
        ready = true;
      });
      await vi.waitFor(() => expect(load).toHaveBeenCalledOnce());
      expect(ready).toBe(false);
      customElements.define("ha-form", class extends HTMLElement {});
      await loading;
      expect(ready).toBe(true);
      expect(customElements.get("ha-form")).toBeDefined();
    } finally {
      load.mockRestore();
    }
  });

  it("reports a missing native editor loader instead of waiting indefinitely for the form", async () => {
    const get = customElements.get.bind(customElements);
    const withoutEditor = class extends HTMLElement {};
    const lookup = vi
      .spyOn(customElements, "get")
      .mockImplementation((name) =>
        name === "ha-form"
          ? undefined
          : name === "hui-area-card"
            ? withoutEditor
            : get(name),
      );
    try {
      await expect(ensureCardForm()).rejects.toThrow(
        "Area Card editor is unavailable",
      );
    } finally {
      lookup.mockRestore();
    }
  });

  it("reports a missing native editor loader for the feature editor too", async () => {
    const get = customElements.get.bind(customElements);
    const withoutEditor = class extends HTMLElement {};
    const lookup = vi
      .spyOn(customElements, "get")
      .mockImplementation((name) =>
        name === "hui-card-features-editor"
          ? undefined
          : name === "hui-area-card"
            ? withoutEditor
            : get(name),
      );
    try {
      await expect(ensureFeatureEditor()).rejects.toThrow(
        "Area Card editor is unavailable",
      );
    } finally {
      lookup.mockRestore();
    }
  });
});

describe("Home Assistant feature host loading", () => {
  it("returns without loading anything once the feature host is defined", async () => {
    if (!customElements.get("hui-card-features"))
      customElements.define("hui-card-features", class extends HTMLElement {});
    const loadCardHelpers = vi.fn();
    vi.stubGlobal("loadCardHelpers", loadCardHelpers);
    try {
      await ensureFeatureHost();
      expect(loadCardHelpers).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("reports missing card helpers and retries the load on the next call", async () => {
    for (const tag of ["hui-area-card", "hui-card-features"])
      if (!customElements.get(tag))
        customElements.define(tag, class extends HTMLElement {});
    // A fresh module, so no earlier successful load is remembered.
    vi.resetModules();
    const { ensureFeatureHost: ensureFresh } =
      await import("../../src/shared/ha-elements");
    const lookup = hideElements("hui-area-card", "hui-card-features");
    const createCardElement = vi.fn(() => document.createElement("div"));
    try {
      await expect(ensureFresh()).rejects.toThrow(
        "card helpers are unavailable",
      );
      vi.stubGlobal(
        "loadCardHelpers",
        vi.fn(async () => ({ createCardElement })),
      );
      await ensureFresh();
      expect(createCardElement).toHaveBeenCalledOnce();
    } finally {
      lookup.mockRestore();
      vi.unstubAllGlobals();
    }
  });
});
