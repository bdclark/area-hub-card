// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import {
  type EntityItemConfig,
  parseStatusConfig,
} from "../../src/status/config";
import { formatProblem } from "../../src/status/problems";

const type = "custom:area-hub-status";

function parseItems(items: unknown[]) {
  return parseStatusConfig({ type, items }).items;
}
function entityItem(fields: Record<string, unknown>): EntityItemConfig {
  const [item] = parseItems([{ type: "entity", entity: "light.a", ...fields }]);
  if (item?.kind !== "entity") throw new Error("expected an entity item");
  return item;
}

describe("feature object", () => {
  it("throws only for a malformed feature object", () => {
    for (const bad of [
      undefined,
      null,
      "x",
      [],
      {},
      { type: "custom:other" },
      { type: "area-hub-status" },
      { type, items: {} },
      { type, items: "light.a" },
    ])
      expect(() => parseStatusConfig(bad)).toThrow();
  });

  it("accepts an empty or omitted item list, including null", () => {
    for (const items of [undefined, null, []])
      expect(parseStatusConfig({ type, items })).toMatchObject({
        items: [],
        alignment: "start",
        itemHeight: undefined,
        problems: [],
      });
  });

  it("does not modify the object it receives", () => {
    const original = {
      type,
      alignment: "end",
      item_height: 40,
      items: [
        { type: "entity", entity: "light.a", active_states: "on" },
        "bad",
        { type: "entity", entity: "nope" },
      ],
    };
    const snapshot = structuredClone(original);
    parseStatusConfig(original);
    expect(original).toEqual(snapshot);
  });

  it("reads alignment and falls back to start with a warning", () => {
    expect(parseStatusConfig({ type, alignment: "end" }).alignment).toBe("end");
    const bad = parseStatusConfig({ type, alignment: "center" });
    expect(bad.alignment).toBe("start");
    expect(bad.problems).toMatchObject([
      { level: "warning", path: "alignment" },
    ]);
    expect(parseStatusConfig({ type, alignment: null }).problems).toEqual([]);
  });

  it("accepts only a finite positive item height", () => {
    expect(parseStatusConfig({ type, item_height: 48 }).itemHeight).toBe(48);
    for (const value of [0, -4, "40", NaN, Infinity, true, []]) {
      const parsed = parseStatusConfig({ type, item_height: value });
      expect(parsed.itemHeight).toBeUndefined();
      expect(parsed.problems).toMatchObject([
        { level: "warning", path: "item_height" },
      ]);
    }
    expect(parseStatusConfig({ type, item_height: null }).problems).toEqual([]);
  });
});

describe("item diagnostics", () => {
  it("rejects entries that are not objects without throwing", () => {
    const items = parseItems([
      "light.a",
      null,
      4,
      [],
      { type: "entity", entity: "light.a" },
    ]);
    expect(items.map((item) => item.kind)).toEqual([
      "rejected",
      "rejected",
      "rejected",
      "rejected",
      "entity",
    ]);
    expect(items[1]?.problems).toMatchObject([
      { level: "diagnostic", path: "items[1]" },
    ]);
  });

  it("rejects a missing, unknown, or reserved type", () => {
    const items = parseItems([
      {},
      { type: null },
      { type: "area" },
      { type: "x" },
    ]);
    expect(items.map((item) => item.problems)).toMatchObject([
      [{ level: "diagnostic", path: "items[0].type" }],
      [{ level: "diagnostic", path: "items[1].type" }],
      [{ level: "diagnostic", path: "items[2].type" }],
      [{ level: "diagnostic", path: "items[3].type" }],
    ]);
  });

  it("rejects an entity item with a missing or malformed entity", () => {
    const items = parseItems([
      { type: "entity" },
      { type: "entity", entity: "" },
      { type: "entity", entity: 5 },
      { type: "entity", entity: "light" },
      { type: "entity", entity: "light.kitchen lamp" },
      { type: "entity", entity: "Light.A" },
    ]);
    items.slice(0, 5).forEach((item, index) => {
      expect(item.kind).toBe("rejected");
      expect(item.problems).toMatchObject([
        { level: "diagnostic", path: `items[${index}].entity` },
      ]);
    });
    // Home Assistant's rule is a word, a dot, and a word; case is not checked.
    expect(items[5]?.kind).toBe("entity");
  });

  it("keeps valid siblings working beside a rejected item", () => {
    const items = parseItems([
      { type: "entity" },
      { type: "entity", entity: "light.a" },
    ]);
    expect(items[0]?.kind).toBe("rejected");
    expect(items[1]).toMatchObject({ kind: "entity", index: 1 });
  });

  it("formats a problem as path, colon, message", () => {
    expect(
      formatProblem({
        level: "diagnostic",
        path: "items[2].entity",
        message: "is required",
      }),
    ).toBe("items[2].entity: is required");
  });

  it("states the quoted invalid-entity text", () => {
    const [item] = parseItems([{ type: "entity", entity: "nope" }]);
    expect(item?.problems[0]?.message).toBe("Invalid entity ID");
  });
});

describe("active_states normalization", () => {
  it("treats a single string as a one-item list", () => {
    expect(entityItem({ active_states: "open" }).activeStates).toEqual([
      "open",
    ]);
  });
  it("keeps a list, in order, and converts numbers to strings", () => {
    expect(entityItem({ active_states: ["on", 0, 1.5] }).activeStates).toEqual([
      "on",
      "0",
      "1.5",
    ]);
    expect(entityItem({ active_states: 3 }).activeStates).toEqual(["3"]);
  });
  it("accepts an empty list as a valid plain-item setting", () => {
    const item = entityItem({ active_states: [] });
    expect(item.activeStates).toEqual([]);
    expect(item.problems).toEqual([]);
  });
  it("treats null as omitted without a warning", () => {
    const item = entityItem({ active_states: null });
    expect(item.activeStates).toBeUndefined();
    expect(item.problems).toEqual([]);
  });
  it("invalidates the whole field for a boolean, naming the quoting fix", () => {
    const item = entityItem({ active_states: [true, "unknown"] });
    expect(item.activeStates).toBeUndefined();
    expect(item.problems).toMatchObject([
      { level: "warning", path: "items[0].active_states[0]" },
    ]);
    expect(item.problems[0]?.message).toContain("quote");
    expect(entityItem({ active_states: false }).activeStates).toBeUndefined();
  });
  it("invalidates the whole field for any other entry", () => {
    for (const value of [[null], [{}], [["on"]], {}, [NaN]]) {
      const item = entityItem({ active_states: value });
      expect(item.activeStates).toBeUndefined();
      expect(item.problems).toMatchObject([{ level: "warning" }]);
    }
  });
});

describe("name normalization", () => {
  it("keeps a string as entered and treats blank as automatic", () => {
    expect(entityItem({ name: " Back door " }).name).toEqual({
      kind: "text",
      value: " Back door ",
    });
    for (const name of ["", "  ", null, undefined]) {
      const item = entityItem({ name });
      expect(item.name).toBeUndefined();
      expect(item.problems).toEqual([]);
    }
  });
  it("accepts one name part or a list", () => {
    expect(entityItem({ name: { type: "entity" } }).name).toEqual({
      kind: "parts",
      parts: [{ type: "entity" }],
    });
    expect(
      entityItem({
        name: [
          { type: "area" },
          { type: "text", text: "Lamp" },
          { type: "floor" },
          { type: "device" },
        ],
      }).name,
    ).toEqual({
      kind: "parts",
      parts: [
        { type: "area" },
        { type: "text", text: "Lamp" },
        { type: "floor" },
        { type: "device" },
      ],
    });
  });
  it("warns and uses the default name for malformed parts or types", () => {
    for (const name of [
      5,
      true,
      [],
      {},
      { type: "other" },
      { type: "text" },
      [{ type: "entity" }, "x"],
    ]) {
      const item = entityItem({ name });
      expect(item.name).toBeUndefined();
      expect(item.problems).toMatchObject([
        { level: "warning", path: "items[0].name" },
      ]);
    }
  });
});

describe("icon and color normalization", () => {
  it("keeps an icon and treats blank as automatic", () => {
    expect(entityItem({ icon: "mdi:door" }).icon).toBe("mdi:door");
    expect(entityItem({ icon: " " }).icon).toBeUndefined();
    const bad = entityItem({ icon: 4 });
    expect(bad.icon).toBeUndefined();
    expect(bad.problems).toMatchObject([
      { level: "warning", path: "items[0].icon" },
    ]);
  });
  it("resolves theme names, CSS colors, and warns for anything else", () => {
    expect(entityItem({ color: "red" }).color).toBe("var(--red-color)");
    expect(entityItem({ color: "secondary-text" }).color).toBe(
      "var(--secondary-text-color)",
    );
    expect(entityItem({ color: "#ff0000" }).color).toBe("#ff0000");
    expect(entityItem({ color: "rebeccapurple" }).color).toBe("rebeccapurple");
    for (const color of ["state", "none", true, 5, "not-a-color"]) {
      const item = entityItem({ color });
      expect(item.color).toBeUndefined();
      expect(item.problems).toMatchObject([
        { level: "warning", path: "items[0].color" },
      ]);
    }
    expect(entityItem({ color: "" }).problems).toEqual([]);
  });
});

it("preserves dormant fields without warnings", () => {
  const item = entityItem({ text: "{{ x }}", active: true, mystery: 1 });
  expect(item.problems).toEqual([]);
});

describe("state_content normalization", () => {
  it("makes a chip from state or a one-item list of state", () => {
    for (const state_content of ["state", ["state"]]) {
      const item = entityItem({ state_content });
      expect(item.chip).toBe(true);
      expect(item.problems).toEqual([]);
    }
  });
  it("renders an indicator, without a warning, when omitted or null", () => {
    for (const extra of [{}, { state_content: null }]) {
      const item = entityItem(extra);
      expect(item.chip).toBe(false);
      expect(item.problems).toEqual([]);
    }
  });
  it("warns and stays an indicator for an empty list, other values, and non-strings", () => {
    for (const state_content of [
      [],
      "name",
      "last_changed",
      ["state", "name"],
      ["state", "state"],
      [1],
      5,
      true,
      { a: 1 },
      "",
    ]) {
      const item = entityItem({ state_content });
      expect(item.chip).toBe(false);
      expect(item.problems).toMatchObject([
        { level: "warning", path: "items[0].state_content" },
      ]);
    }
  });
  it("does not modify the saved value", () => {
    const raw = { type: "entity", entity: "sensor.a", state_content: ["name"] };
    const snapshot = structuredClone(raw);
    parseStatusConfig({ type, items: [raw] });
    expect(raw).toEqual(snapshot);
  });
});

describe("tap_action parsing", () => {
  const entity = (extra: Record<string, unknown>) =>
    parseStatusConfig({
      type: "custom:area-hub-status",
      items: [{ type: "entity", entity: "light.a", ...extra }],
    }).items[0];

  it("defaults when omitted or null and keeps an explicit action as written", () => {
    expect(entity({})).toMatchObject({ tap: { kind: "default" } });
    expect(entity({ tap_action: null })).toMatchObject({
      tap: { kind: "default" },
    });
    const tap_action = { action: "none" };
    expect(entity({ tap_action })).toMatchObject({
      tap: { kind: "explicit", action: tap_action },
      problems: [],
    });
  });

  it("adds a field warning for an invalid action without rejecting the item", () => {
    const item = entity({ tap_action: { action: "toggle" } });
    expect(item).toMatchObject({ kind: "entity", tap: { kind: "passive" } });
    expect(item?.problems).toEqual([
      expect.objectContaining({
        level: "warning",
        path: "items[0].tap_action",
      }),
    ]);
  });
  it("warns and uses the default name for a text part with template syntax", () => {
    for (const text of [
      "{{ foo }}",
      "a {% if x %}b{% endif %}",
      "{{\nfoo\n}}",
    ]) {
      for (const name of [
        { type: "text", text },
        [{ type: "entity" }, { type: "text", text }],
      ]) {
        const item = entityItem({ name });
        expect(item.name).toBeUndefined();
        expect(item.problems).toMatchObject([
          {
            level: "warning",
            path: "items[0].name",
            message: expect.stringContaining("Templates work only"),
          },
        ]);
      }
    }
  });
  it("leaves a text part without template syntax unchanged", () => {
    const item = entityItem({ name: [{ type: "text", text: "{ not } %" }] });
    expect(item.name).toEqual({
      kind: "parts",
      parts: [{ type: "text", text: "{ not } %" }],
    });
    expect(item.problems).toEqual([]);
  });
});
