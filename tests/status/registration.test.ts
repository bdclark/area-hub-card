// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

beforeEach(() => {
  vi.resetModules();
  delete window.customCardFeatures;
});
afterEach(() => {
  delete window.customCardFeatures;
});

describe("isSupported", () => {
  it("is true only when the context has an area", async () => {
    const { isSupported } = await import("../../src/status/registration");
    expect(isSupported({}, { area_id: "kitchen" })).toBe(true);
    expect(isSupported({}, { entity_id: "light.a" })).toBe(false);
    expect(isSupported({}, {})).toBe(false);
    expect(isSupported({}, { area_id: "" })).toBe(false);
    expect(isSupported({}, { area_id: 5 })).toBe(false);
    expect(isSupported({}, undefined)).toBe(false);
  });
});

describe("registration", () => {
  it("adds a configurable picker entry with isSupported but no deprecated supported", async () => {
    await import("../../src/status/area-hub-status");
    const entry = window.customCardFeatures?.find(
      (f) => f.type === "area-hub-status",
    );
    expect(entry).toMatchObject({
      type: "area-hub-status",
      name: "Area Hub Status",
      configurable: true,
    });
    expect(typeof entry?.isSupported).toBe("function");
    expect(entry).not.toHaveProperty("supported");
    expect(customElements.get("area-hub-status")).toBeDefined();
  });

  it("registers once when the resource loads twice, keeping other features", async () => {
    const other = { type: "other-feature" };
    window.customCardFeatures = [other];
    await import("../../src/status/area-hub-status");
    vi.resetModules();
    // The second evaluation creates a new class; the element stays defined.
    await import("../../src/status/area-hub-status");
    expect(window.customCardFeatures).toHaveLength(2);
    expect(window.customCardFeatures?.[0]).toBe(other);
  });

  it("starts a new feature with an empty item list that setConfig accepts", async () => {
    const { AreaHubStatus } = await import("../../src/status/area-hub-status");
    const stub = AreaHubStatus.getStubConfig();
    expect(stub).toEqual({ type: "custom:area-hub-status", items: [] });
    const element = document.createElement("area-hub-status") as HTMLElement & {
      setConfig(config: unknown): void;
    };
    expect(() => element.setConfig(stub)).not.toThrow();
  });

  it("supplies its visual editor through the feature class", async () => {
    const { AreaHubStatus } = await import("../../src/status/area-hub-status");
    const editor = AreaHubStatus.getConfigElement();
    expect(editor.localName).toBe("area-hub-status-editor");
    expect(customElements.get("area-hub-status-editor")).toBeDefined();
  });

  it("is registered with the card bundle entry", async () => {
    await import("../../src/area-hub-card");
    expect(customElements.get("area-hub-status")).toBeDefined();
    expect(customElements.get("area-hub-status-editor")).toBeDefined();
    expect(
      window.customCardFeatures?.some((f) => f.type === "area-hub-status"),
    ).toBe(true);
  });
});
