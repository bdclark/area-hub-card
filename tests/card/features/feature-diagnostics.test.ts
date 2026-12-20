// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FeatureDiagnostics } from "../../../src/card/features/feature-diagnostics";
import { ensureFeatureHost } from "../../../src/shared/ha-elements";
import { registerNativeFeatures } from "./ha-feature-stubs";

vi.mock(import("../../../src/shared/ha-elements"), async (importOriginal) => ({
  ...(await importOriginal()),
  ensureFeatureHost: vi.fn(async () => {}),
}));
registerNativeFeatures();
beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(ensureFeatureHost).mockReset().mockResolvedValue(undefined);
});
afterEach(() => {
  vi.useRealTimers();
});

describe("shared feature diagnostics", () => {
  it("requests a render when reattaching resolves entries again", async () => {
    customElements.define("diagnostics-reattach", class extends HTMLElement {});
    const changed = vi.fn();
    const diagnostics = new FeatureDiagnostics(changed);
    diagnostics.setFeatures([{ type: "custom:diagnostics-reattach" }]);
    diagnostics.connect();
    diagnostics.disconnect();
    changed.mockClear();
    diagnostics.setFeatures([{ type: "custom:diagnostics-reattach" }]);
    diagnostics.connect();
    expect(diagnostics.pending(0)).toBe(false);
    expect(changed).toHaveBeenCalled();
    diagnostics.disconnect();
  });

  it("keeps a resource's deadline through nested edits and validates its latest configuration after late registration", async () => {
    const changed = vi.fn();
    const diagnostics = new FeatureDiagnostics(changed);
    diagnostics.setFeatures([
      { type: "custom:diagnostics-late", entries: [1] },
    ]);
    diagnostics.connect();
    await vi.advanceTimersByTimeAsync(1000);
    const latest = { type: "custom:diagnostics-late", entries: [2] };
    diagnostics.setFeatures([latest]);
    await vi.advanceTimersByTimeAsync(1000);
    expect(diagnostics.issue(0)).toContain("custom feature is not registered");
    expect(diagnostics.pending(0)).toBe(false);
    const configure = vi.fn();
    customElements.define(
      "diagnostics-late",
      class extends HTMLElement {
        setConfig(config: unknown) {
          configure(config);
        }
      },
    );
    await Promise.resolve();
    expect(diagnostics.issue(0)).toBeUndefined();
    expect(configure).toHaveBeenCalledWith(latest);
    expect(configure.mock.calls[0]?.[0]).not.toBe(latest);
    diagnostics.disconnect();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("restarts the deadline for a new type and ignores callbacks after replacement or disposal", async () => {
    const changed = vi.fn();
    const diagnostics = new FeatureDiagnostics(changed);
    diagnostics.setFeatures([{ type: "custom:diagnostics-old" }]);
    diagnostics.connect();
    await vi.advanceTimersByTimeAsync(1000);
    diagnostics.setFeatures([{ type: "custom:diagnostics-new" }]);
    customElements.define("diagnostics-old", class extends HTMLElement {});
    await vi.advanceTimersByTimeAsync(1000);
    expect(diagnostics.pending(0)).toBe(true);
    expect(diagnostics.issue(0)).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1000);
    expect(diagnostics.issue(0)).toContain("features[0].type");
    diagnostics.disconnect();
    const calls = changed.mock.calls.length;
    customElements.define("diagnostics-new", class extends HTMLElement {});
    await Promise.resolve();
    expect(changed).toHaveBeenCalledTimes(calls);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("recovers registration within the grace period without producing an error", async () => {
    const diagnostics = new FeatureDiagnostics(vi.fn());
    diagnostics.setFeatures([{ type: "custom:diagnostics-early" }]);
    diagnostics.connect();
    await vi.advanceTimersByTimeAsync(999);
    customElements.define(
      "diagnostics-early",
      class extends HTMLElement {
        setConfig() {}
      },
    );
    await Promise.resolve();
    await vi.advanceTimersByTimeAsync(2000);
    expect(diagnostics.issue(0)).toBeUndefined();
    expect(diagnostics.pending(0)).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
    diagnostics.disconnect();
  });

  it("keeps custom resource errors distinct from unknown built-ins when native loading completes late", async () => {
    let finish: (() => void) | undefined;
    vi.mocked(ensureFeatureHost).mockReturnValue(
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
    );
    const diagnostics = new FeatureDiagnostics(vi.fn());
    diagnostics.connect();
    expect(ensureFeatureHost).not.toHaveBeenCalled();
    diagnostics.setFeatures([
      { type: "custom:diagnostics-never" },
      { type: "not-real" },
      { type: "toggle" },
    ]);
    await vi.advanceTimersByTimeAsync(2000);
    const missing = diagnostics.issue(0);
    expect(missing).toContain("custom feature is not registered");
    finish?.();
    await Promise.resolve();
    expect(diagnostics.issue(0)).toBe(missing);
    expect(diagnostics.issue(1)).toContain("features[1].type: Unknown type");
    expect(diagnostics.issue(2)).toBeUndefined();
    diagnostics.disconnect();
  });
});
