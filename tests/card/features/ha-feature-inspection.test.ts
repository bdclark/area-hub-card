// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  areaControlsForHost,
  inspectFeatureHost,
} from "../../../src/card/features/ha-feature-host";

function deferred() {
  let resolve!: () => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<void>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
function tree() {
  const host = document.createElement("hui-card-features");
  const feature = document.createElement("hui-card-feature");
  const controls = document.createElement("hui-area-controls-card-feature");
  const group = document.createElement("ha-control-button-group");
  const error = document.createElement("hui-error-card");
  Object.assign(error, { _config: { message: "Invalid controls" } });
  host.attachShadow({ mode: "open" }).append(feature);
  feature.attachShadow({ mode: "open" }).append(controls, error);
  controls.attachShadow({ mode: "open" }).append(group);
  const buttons = [0, 48].map((left) => {
    const button = document.createElement("ha-control-button");
    vi.spyOn(button, "getBoundingClientRect").mockReturnValue(
      new DOMRect(left, 0, 40, 40),
    );
    group.append(button);
    return button;
  });
  document.body.append(host);
  return { host, feature, controls, group, buttons, error };
}
async function flush() {
  // Inspection awaits each native update in order, even for non-Lit stubs.
  for (let i = 0; i < 4; i++) await Promise.resolve();
}
afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe("native feature inspection", () => {
  it("reuses geometry only for the same group and sizing inputs", async () => {
    const nodes = tree();
    await inspectFeatureHost(nodes.host, () => true, "same inputs");
    await inspectFeatureHost(nodes.host, () => true, "same inputs");
    expect(nodes.buttons[0]!.getBoundingClientRect).toHaveBeenCalledTimes(1);
    await inspectFeatureHost(nodes.host, () => true, "changed inputs");
    expect(nodes.buttons[0]!.getBoundingClientRect).toHaveBeenCalledTimes(2);
    nodes.error.remove();
    expect(
      await inspectFeatureHost(nodes.host, () => true, "changed inputs"),
    ).toBeUndefined();
  });
  it("waits for nested updates, sizes controls, and reads the native error", async () => {
    const nodes = tree();
    const pending = deferred();
    Object.assign(nodes.controls, { updateComplete: pending.promise });
    const inspection = inspectFeatureHost(nodes.host, () => true);
    await flush();
    expect(nodes.group.style.minWidth).toBe("");
    pending.resolve();
    expect(await inspection).toBe("Invalid controls");
    expect(nodes.group.style.minWidth).toBe("88px");
  });

  it("retains control spacing in right-to-left layouts", async () => {
    const nodes = tree();
    vi.mocked(nodes.buttons[0]!.getBoundingClientRect).mockReturnValue(
      new DOMRect(48, 0, 40, 40),
    );
    vi.mocked(nodes.buttons[1]!.getBoundingClientRect).mockReturnValue(
      new DOMRect(0, 0, 40, 40),
    );
    await inspectFeatureHost(nodes.host, () => true);
    expect(nodes.group.style.minWidth).toBe("88px");
  });

  it.each(["host", "feature", "controls"] as const)(
    "contains a rejected %s update without applying stale sizing or errors",
    async (stage) => {
      const nodes = tree();
      const pending = deferred();
      Object.assign(nodes[stage], { updateComplete: pending.promise });
      const inspection = inspectFeatureHost(nodes.host, () => true);
      await flush();
      pending.reject(new Error("native update rejected"));
      await expect(inspection).resolves.toBeUndefined();
      expect(nodes.group.style.minWidth).toBe("");
    },
  );

  it.each([
    ["host", "configuration"],
    ["feature", "configuration"],
    ["controls", "configuration"],
    ["host", "disconnect"],
    ["feature", "disconnect"],
    ["controls", "disconnect"],
  ] as const)(
    "ignores a pending %s update after %s replacement",
    async (stage, reason) => {
      const nodes = tree();
      const pending = deferred();
      let current = true;
      Object.assign(nodes[stage], { updateComplete: pending.promise });
      const inspection = inspectFeatureHost(nodes.host, () => current);
      await flush();
      if (reason === "configuration") current = false;
      else nodes.host.remove();
      pending.resolve();
      expect(await inspection).toBeUndefined();
      expect(nodes.group.style.minWidth).toBe("");
      expect(nodes.buttons[0]!.getBoundingClientRect).not.toHaveBeenCalled();
    },
  );

  it.each(["feature", "controls"] as const)(
    "ignores a replaced native %s subtree",
    async (stage) => {
      const nodes = tree();
      const pending = deferred();
      Object.assign(nodes[stage], { updateComplete: pending.promise });
      const inspection = inspectFeatureHost(nodes.host, () => true);
      await flush();
      nodes[stage].replaceWith(document.createElement(nodes[stage].localName));
      pending.resolve();
      expect(await inspection).toBeUndefined();
      expect(nodes.group.style.minWidth).toBe("");
    },
  );

  it("tolerates missing native structure and falls back when error internals change", async () => {
    const bare = document.createElement("hui-card-features");
    document.body.append(bare);
    expect(await inspectFeatureHost(bare, () => true)).toBeUndefined();
    bare.attachShadow({ mode: "open" }).append(document.createElement("div"));
    expect(await inspectFeatureHost(bare, () => true)).toBeUndefined();
    const nodes = tree();
    nodes.controls.remove();
    Object.assign(nodes.error, { _config: "changed internal API" });
    expect(await inspectFeatureHost(nodes.host, () => true)).toBe(
      "invalid nested configuration",
    );
    nodes.error.remove();
    expect(await inspectFeatureHost(nodes.host, () => true)).toBeUndefined();
  });

  it("leaves explicit controls unchanged and tolerates unavailable private defaults", () => {
    const feature = { type: "area-controls" };
    expect(areaControlsForHost(feature)).toBe(feature);
    customElements.define(
      "hui-area-controls-card-feature",
      class extends HTMLElement {
        get _controls(): unknown {
          throw new Error("private getter changed");
        }
      },
    );
    expect(areaControlsForHost(feature)).toBe(feature);
    const explicit = { type: "area-controls", controls: [] };
    expect(areaControlsForHost(explicit)).toBe(explicit);
  });
});
