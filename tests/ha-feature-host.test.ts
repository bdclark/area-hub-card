// @vitest-environment jsdom

import { describe, expect, it, vi } from "vitest";
import { ensureFeatureEditor } from "../src/ha-feature-host";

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
});
