// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { parseStatusConfig } from "../../../src/status/config";
import { resolveRow, sameRow } from "../../../src/status/item-view";
import {
  interpretTemplateResult,
  renderTemplateValue,
} from "../../../src/shared/template-render";
import { makeHass, stateObject } from "../../shared/hass-fixture";

const type = "custom:area-hub-status";

/** What the fake engine returns for a template; an Error is a render failure. */
let outputs: Record<string, string | Error> = {};
const fail = new Error("render failed");

beforeEach(() => {
  outputs = {};
  vi.stubGlobal("haNunjucks", { env: {} });
  vi.mocked(renderTemplateValue).mockReset();
  vi.mocked(renderTemplateValue).mockImplementation((_hass, template) => {
    const output = outputs[template];
    if (output === undefined) throw new Error(`no fake output for ${template}`);
    if (output instanceof Error) throw output;
    return interpretTemplateResult(output);
  });
  return () => vi.unstubAllGlobals();
});

const row = (items: unknown[], hass: unknown, extra = {}) =>
  resolveRow(parseStatusConfig({ type, items, ...extra }), hass, {});
const one = (item: Record<string, unknown>, hass: unknown = makeHass()) =>
  row([{ type: "template", ...item }], hass);

describe("engine readiness", () => {
  it("shows a diagnostic and renders nothing while the engine is missing", () => {
    vi.stubGlobal("haNunjucks", undefined);
    const hass = makeHass([stateObject("light.a", "on")]);
    const view = row(
      [
        { type: "template", text: "{{ 1 }}" },
        { type: "entity", entity: "light.a" },
      ],
      hass,
    );
    expect(view.items.map((item) => item.index)).toEqual([1]);
    expect(view.problems).toEqual([
      {
        level: "diagnostic",
        path: "items[0]",
        message: "Template engine unavailable",
      },
    ]);
    expect(renderTemplateValue).not.toHaveBeenCalled();
  });

  it("re-checks on every update, so the item appears when an engine does", () => {
    outputs["{{ 1 }}"] = "1";
    const config = parseStatusConfig({
      type,
      items: [{ type: "template", text: "{{ 1 }}" }],
    });
    const hass = makeHass();
    vi.stubGlobal("haNunjucks", undefined);
    expect(resolveRow(config, hass, {}).items).toHaveLength(0);
    vi.stubGlobal("haNunjucks", { env: {} });
    expect(resolveRow(config, hass, {}).items[0]?.chipText).toBe("1");
    vi.stubGlobal("haNunjucks", undefined);
    expect(resolveRow(config, hass, {}).items).toHaveLength(0);
  });

  it("renders nothing, with no diagnostic, before states load", () => {
    vi.stubGlobal("haNunjucks", undefined);
    const view = row([{ type: "template", text: "{{ 1 }}" }], undefined);
    expect(view.items).toEqual([]);
    expect(view.problems).toEqual([]);
  });

  it("never exposes raw template text, even when every field fails", () => {
    outputs["{{ a }}"] = fail;
    const [item] = one({
      icon: "{{ a }}",
      name: "{{ a }}",
      color: "{{ a }}",
      text: "{{ a }}",
      active: "{{ a }}",
    }).items;
    expect(JSON.stringify(item)).not.toContain("{{");
  });
});

describe("template item identity defaults", () => {
  it("uses the information icon and Status without an entity", () => {
    const [item] = one({}).items;
    expect(item).toMatchObject({
      icon: "mdi:information-outline",
      iconState: undefined,
      label: "Status",
      entityId: undefined,
      marker: false,
    });
  });

  it("takes the entity's own icon and Home Assistant's name", () => {
    const state = stateObject("sensor.a", "5", { entity_name: "Temp" });
    const [item] = one({ entity: "sensor.a" }, makeHass([state])).items;
    expect(item?.icon).toBeUndefined();
    expect(item?.iconState).toBe(state);
    expect(item?.label).toBe("Kitchen Temp");
  });

  it("falls back to the not-found icon and the entity ID, with a warning", () => {
    const view = one({ entity: "sensor.gone" });
    expect(view.items[0]).toMatchObject({
      icon: "mdi:link-variant-off",
      label: "sensor.gone",
      marker: false,
      appearance: "plain",
    });
    expect(view.problems).toEqual([
      {
        level: "warning",
        path: "items[0].entity",
        message: "Entity not found",
      },
    ]);
  });

  it("lets an explicit or templated icon and name win over the entity", () => {
    outputs["{{ i }}"] = "mdi:rendered";
    outputs["{{ n }}"] = "Rendered";
    const gone = one({
      entity: "sensor.gone",
      icon: "{{ i }}",
      name: "{{ n }}",
    }).items[0];
    expect(gone).toMatchObject({ icon: "mdi:rendered", label: "Rendered" });
    const found = one(
      { entity: "sensor.a", icon: "mdi:fixed", name: "Fixed" },
      makeHass([stateObject("sensor.a", "5")]),
    ).items[0];
    expect(found).toMatchObject({
      icon: "mdi:fixed",
      iconState: undefined,
      label: "Fixed",
    });
  });

  it("treats a malformed entity as omitted in every way", () => {
    outputs["{{ t }}"] = "x";
    const view = one({ entity: "nope", text: "{{ t }}" });
    expect(view.items[0]).toMatchObject({
      icon: "mdi:information-outline",
      tap: undefined,
      label: "Status, x",
    });
    expect(renderTemplateValue).toHaveBeenCalledWith(
      expect.anything(),
      "{{ t }}",
      {},
    );
    expect(view.problems.map((p) => p.message)).toEqual(["Invalid entity ID"]);
  });

  it("falls back for an empty result without a warning", () => {
    outputs["{{ e }}"] = "None";
    const view = one({ icon: "{{ e }}", name: "{{ e }}", color: "{{ e }}" });
    expect(view.items[0]).toMatchObject({
      icon: "mdi:information-outline",
      label: "Status",
      color: undefined,
    });
    expect(view.problems).toEqual([]);
  });

  it("falls back with a warning for a render error, per field", () => {
    outputs["{{ bad }}"] = fail;
    outputs["{{ ok }}"] = "mdi:fine";
    const view = one({
      icon: "{{ ok }}",
      name: "{{ bad }}",
      color: "{{ bad }}",
    });
    expect(view.items[0]).toMatchObject({ icon: "mdi:fine", label: "Status" });
    expect(view.problems.map((p) => [p.level, p.path])).toEqual([
      ["warning", "items[0].name"],
      ["warning", "items[0].color"],
    ]);
  });

  it("warns for a boolean icon and shows a boolean name as lowercase text", () => {
    outputs["{{ t }}"] = "True";
    const view = one({ icon: "{{ t }}", name: "{{ t }}" });
    expect(view.items[0]).toMatchObject({
      icon: "mdi:information-outline",
      label: "true",
    });
    expect(view.problems.map((p) => p.path)).toEqual(["items[0].icon"]);
  });

  it("passes the entity as the only context, and only when valid", () => {
    outputs["{{ entity }}"] = "x";
    one({ entity: "sensor.a", text: "{{ entity }}" });
    expect(renderTemplateValue).toHaveBeenLastCalledWith(
      expect.anything(),
      "{{ entity }}",
      { entity: "sensor.a" },
    );
    one({ text: "{{ entity }}" });
    expect(renderTemplateValue).toHaveBeenLastCalledWith(
      expect.anything(),
      "{{ entity }}",
      {},
    );
  });
});

describe("template item colors", () => {
  it("applies a rendered or literal color to plain and active items", () => {
    outputs["{{ c }}"] = " red ";
    expect(one({ color: "{{ c }}" }).items[0]?.color).toBe("var(--red-color)");
    expect(one({ color: "#ff0000" }).items[0]?.color).toBe("#ff0000");
    expect(one({ color: "red", active: true }).items[0]).toMatchObject({
      appearance: "active",
      color: "var(--red-color)",
    });
  });

  it("keeps an inactive rule item neutral", () => {
    expect(
      one({ color: "red", active: false }).items[0]?.color,
    ).toBeUndefined();
  });

  it("warns for a rendered color that is invalid or a boolean", () => {
    for (const rendered of ["state", "none", "not-a-color", "true"]) {
      outputs["{{ c }}"] = rendered;
      const view = one({ color: "{{ c }}" });
      expect(view.items[0]?.color).toBeUndefined();
      expect(view.problems.map((p) => p.path)).toEqual(["items[0].color"]);
    }
  });
});

describe("template item text and chips", () => {
  it("shows text as rendered, in a chip fixed by configuration", () => {
    outputs["{{ t }}"] = "  2 open ";
    const [item] = one({ text: "{{ t }}" }).items;
    expect(item).toMatchObject({ chipText: "2 open", label: "Status, 2 open" });
  });

  it("is an indicator when text is omitted or a blank literal", () => {
    expect(one({}).items[0]?.chipText).toBeUndefined();
    expect(one({ text: "  " }).items[0]?.chipText).toBeUndefined();
  });

  it("keeps a chip with a dash when the text renders empty or fails", () => {
    outputs["{{ e }}"] = "";
    outputs["{{ bad }}"] = fail;
    const empty = one({ text: "{{ e }}" });
    expect(empty.items[0]).toMatchObject({ chipText: "—", label: "Status" });
    expect(empty.problems).toEqual([]);
    const broken = one({ text: "{{ bad }}", icon: "mdi:x", active: true });
    expect(broken.items[0]).toMatchObject({
      chipText: "—",
      icon: "mdi:x",
      appearance: "active",
    });
    expect(broken.problems.map((p) => p.path)).toEqual(["items[0].text"]);
  });

  it("shows a literal as typed and a rendered boolean as lowercase text", () => {
    outputs["{{ t }}"] = "TRUE";
    expect(one({ text: "True" }).items[0]?.chipText).toBe("True");
    expect(one({ text: "{{ t }}" }).items[0]?.chipText).toBe("true");
    expect(one({ text: 0 }).items[0]?.chipText).toBe("0");
  });

  it("does not escape HTML characters in text or names", () => {
    outputs["{{ n }}"] = "Tom & Jerry's <b>";
    const [item] = one({ name: "{{ n }}", text: "{{ n }}" }).items;
    expect(item?.chipText).toBe("Tom & Jerry's <b>");
    expect(item?.label).toBe("Tom & Jerry's <b>, Tom & Jerry's <b>");
  });
});

describe("template item active rule and labels", () => {
  it.each([
    ["true", "active", "Active"],
    ["False", "inactive", "Inactive"],
  ])("reads a rendered %s", (rendered, appearance, word) => {
    outputs["{{ a }}"] = rendered;
    const view = one({ name: "Door", active: "{{ a }}" });
    expect(view.items[0]).toMatchObject({ appearance, label: `Door, ${word}` });
    expect(view.problems).toEqual([]);
  });

  it.each(["yes", "on", "1", ""])(
    "renders inactive with a warning for a rendered %j",
    (rendered) => {
      outputs["{{ a }}"] = rendered;
      const view = one({ name: "Door", active: "{{ a }}" });
      expect(view.items[0]).toMatchObject({
        appearance: "inactive",
        label: "Door, Inactive",
      });
      expect(view.problems.map((p) => [p.level, p.path])).toEqual([
        ["warning", "items[0].active"],
      ]);
    },
  );

  it("renders inactive with a warning for a render error", () => {
    outputs["{{ a }}"] = fail;
    const view = one({ active: "{{ a }}" });
    expect(view.items[0]?.appearance).toBe("inactive");
    expect(view.problems.map((p) => p.path)).toEqual(["items[0].active"]);
  });

  it("reads literal true, false, and a bad literal like a rendered result", () => {
    expect(one({ active: true }).items[0]?.appearance).toBe("active");
    expect(one({ active: " False " }).items[0]?.appearance).toBe("inactive");
    const bad = one({ active: "yes" });
    expect(bad.items[0]?.appearance).toBe("inactive");
    expect(bad.problems.map((p) => p.path)).toEqual(["items[0].active"]);
    expect(renderTemplateValue).not.toHaveBeenCalled();
  });

  it("is plain without a rule, and adds no state word to the label", () => {
    const [item] = one({ name: "Count", text: "2", active: " " }).items;
    expect(item).toMatchObject({ appearance: "plain", label: "Count, 2" });
  });

  it("labels a chip with name, text, then the rule word", () => {
    outputs["{{ t }}"] = "2";
    const [item] = one({
      name: "Open windows",
      text: "{{ t }}",
      active: true,
    }).items;
    expect(item?.label).toBe("Open windows, 2, Active");
  });

  it("never reads the entity's state for the label or availability", () => {
    const hass = makeHass([stateObject("sensor.a", "unavailable")]);
    const [item] = one({ entity: "sensor.a", name: "Probe" }, hass).items;
    expect(item).toMatchObject({
      appearance: "plain",
      marker: false,
      label: "Probe",
    });
  });
});

describe("template item visibility", () => {
  const hass = makeHass([stateObject("light.a", "on")]);
  const hideable = {
    type: "template",
    active: "{{ a }}",
    hide_when_inactive: true,
  };

  it("hides only a confirmed inactive rule item", () => {
    outputs["{{ a }}"] = "false";
    expect(row([hideable], hass).items).toHaveLength(0);
    outputs["{{ a }}"] = "true";
    expect(row([hideable], hass).items).toHaveLength(1);
  });

  it("keeps an item with an unusable active value visible", () => {
    outputs["{{ a }}"] = "yes";
    const view = row([hideable], hass);
    expect(view.items).toHaveLength(1);
    expect(view.items[0]?.appearance).toBe("inactive");
    outputs["{{ a }}"] = fail;
    expect(row([hideable], hass).items).toHaveLength(1);
  });

  it("evaluates conditions against the item's entity by default", () => {
    const item = {
      type: "template",
      entity: "light.a",
      visibility: { condition: "state", state: "off" },
    };
    expect(row([item], hass).items).toHaveLength(0);
    expect(
      row([item], makeHass([stateObject("light.a", "off")])).items,
    ).toHaveLength(1);
  });

  it("still reports a hidden item's problems", () => {
    const view = row(
      [
        {
          type: "template",
          entity: "light.gone",
          active: false,
          hide_when_inactive: true,
        },
      ],
      hass,
    );
    expect(view.items).toHaveLength(0);
    expect(view.problems.map((p) => p.message)).toEqual(["Entity not found"]);
  });
});

describe("template item tap actions", () => {
  const hass = makeHass([stateObject("light.a", "on")]);

  it("defaults to More-info when the entity has a state", () => {
    expect(one({ entity: "light.a" }, hass).items[0]?.tap).toMatchObject({
      entity: "light.a",
      tapAction: { action: "more-info" },
    });
  });

  it("defaults to none without a usable entity", () => {
    expect(one({}, hass).items[0]?.tap).toBeUndefined();
    expect(one({ entity: "bad" }, hass).items[0]?.tap).toBeUndefined();
  });

  it("is passive for a missing entity, with only the entity warning", () => {
    const view = one({ entity: "light.gone" }, hass);
    expect(view.items[0]?.tap).toBeUndefined();
    expect(view.problems.map((p) => [p.path, p.message])).toEqual([
      ["items[0].entity", "Entity not found"],
    ]);
  });

  it("targets tap_action.entity, and warns when that target is missing", () => {
    const ok = one(
      { tap_action: { action: "more-info", entity: "light.a" } },
      hass,
    );
    expect(ok.items[0]?.tap?.tapAction).toMatchObject({ entity: "light.a" });
    const missing = one(
      { tap_action: { action: "more-info", entity: "light.gone" } },
      hass,
    );
    expect(missing.items[0]?.tap).toBeUndefined();
    expect(missing.problems.map((p) => p.path)).toEqual([
      "items[0].tap_action.entity",
    ]);
  });

  it("warns for More-info with no target at all", () => {
    const view = one({ tap_action: { action: "more-info" } }, hass);
    expect(view.items[0]?.tap).toBeUndefined();
    expect(view.problems.map((p) => p.path)).toEqual(["items[0].tap_action"]);
  });

  it("navigates without an entity", () => {
    const view = one(
      { tap_action: { action: "navigate", navigation_path: "/lovelace/x" } },
      hass,
    );
    expect(view.items[0]?.tap).toMatchObject({ entity: undefined });
  });
});

describe("state changes over time", () => {
  it("redraws when a template result changes and not when nothing does", () => {
    const config = parseStatusConfig({
      type,
      items: [{ type: "template", text: "{{ t }}", active: "{{ a }}" }],
    });
    const hass = makeHass();
    outputs["{{ t }}"] = "1";
    outputs["{{ a }}"] = "false";
    const first = resolveRow(config, hass, {});
    expect(sameRow(first, resolveRow(config, makeHass(), {}))).toBe(true);
    outputs["{{ t }}"] = "2";
    const second = resolveRow(config, hass, {});
    expect(sameRow(first, second)).toBe(false);
    outputs["{{ a }}"] = "true";
    const third = resolveRow(config, hass, {});
    expect(third.items[0]?.appearance).toBe("active");
    expect(sameRow(second, third)).toBe(false);
  });

  it("follows the entity's state-dependent icon by reference", () => {
    const config = parseStatusConfig({
      type,
      items: [{ type: "template", entity: "light.a" }],
    });
    const on = resolveRow(config, makeHass([stateObject("light.a", "on")]), {});
    const off = resolveRow(
      config,
      makeHass([stateObject("light.a", "off")]),
      {},
    );
    expect(sameRow(on, off)).toBe(false);
  });
});

describe("template syntax on entity items", () => {
  it("renders the automatic defaults and never calls the engine", () => {
    const state = stateObject("light.a", "on", { entity_name: "Lamp" });
    const view = row(
      [
        {
          type: "entity",
          entity: "light.a",
          icon: "{{ 'mdi:x' }}",
          name: "{{ 'Name' }}",
          color: "{{ 'red' }}",
        },
      ],
      makeHass([state]),
    );
    expect(view.items[0]).toMatchObject({
      icon: undefined,
      iconState: state,
      label: "Kitchen Lamp, On",
      color: undefined,
    });
    expect(view.problems.map((p) => p.path)).toEqual([
      "items[0].icon",
      "items[0].name",
      "items[0].color",
    ]);
    expect(renderTemplateValue).not.toHaveBeenCalled();
  });
});
