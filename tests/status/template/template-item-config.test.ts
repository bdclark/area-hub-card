// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { parseStatusConfig } from "../../../src/status/config";
import type { TemplateItemConfig } from "../../../src/status/template/template-item-config";

const type = "custom:area-hub-status";

function templateItem(fields: Record<string, unknown>): TemplateItemConfig {
  const [item] = parseStatusConfig({
    type,
    items: [{ type: "template", ...fields }],
  }).items;
  if (item?.kind !== "template") throw new Error("expected a template item");
  return item;
}

function entityItem(fields: Record<string, unknown>) {
  const [item] = parseStatusConfig({
    type,
    items: [{ type: "entity", entity: "light.a", ...fields }],
  }).items;
  if (item?.kind !== "entity") throw new Error("expected an entity item");
  return item;
}

const warnings = (item: { problems: { level: string; path: string }[] }) =>
  item.problems.map((problem) => [problem.level, problem.path]);

describe("template item entity", () => {
  it("accepts an omitted, null, or blank entity without a warning", () => {
    for (const entity of [undefined, null, "", "  "]) {
      const item = templateItem({ entity });
      expect(item.entityId).toBeUndefined();
      expect(item.problems).toEqual([]);
    }
  });

  it("keeps a valid entity, which need not exist", () => {
    expect(templateItem({ entity: "sensor.gone" }).entityId).toBe(
      "sensor.gone",
    );
  });

  it("treats a malformed entity as omitted with a field warning, not a diagnostic", () => {
    for (const entity of [5, "nope", "sensor.{{ x }}", ["a.b"], true]) {
      const item = templateItem({ entity });
      expect(item.kind).toBe("template");
      expect(item.entityId).toBeUndefined();
      expect(item.problems).toEqual([
        {
          level: "warning",
          path: "items[0].entity",
          message: "Invalid entity ID",
        },
      ]);
    }
  });
});

describe("template item fields", () => {
  it("tells a template from a literal, including across line breaks", () => {
    const item = templateItem({
      icon: "{{ 'mdi:a' }}",
      name: "{% if true %}\nx\n{% endif %}",
      color: "red",
      text: "{{\n states('sensor.a')\n}}",
    });
    expect(item.icon).toEqual({ kind: "template", source: "{{ 'mdi:a' }}" });
    expect(item.name).toMatchObject({ kind: "template" });
    expect(item.color).toEqual({ kind: "literal", value: "var(--red-color)" });
    expect(item.text).toMatchObject({ kind: "template" });
    expect(item.problems).toEqual([]);
  });

  it("treats blank literals as omitted, so a blank text is an indicator", () => {
    const item = templateItem({ icon: " ", name: "", color: " ", text: "  " });
    for (const field of [item.icon, item.name, item.color, item.text])
      expect(field).toEqual({ kind: "omitted" });
    expect(item.chip).toBe(false);
    expect(item.problems).toEqual([]);
  });

  it("makes any configured text a chip, including a number read as text", () => {
    expect(templateItem({ text: 0 }).text).toEqual({
      kind: "literal",
      value: "0",
    });
    expect(templateItem({ text: 0 }).chip).toBe(true);
    expect(templateItem({ name: 123 }).name).toEqual({
      kind: "literal",
      value: "123",
    });
    // A literal is displayed as typed, not interpreted.
    expect(templateItem({ text: "True" }).text).toEqual({
      kind: "literal",
      value: "True",
    });
  });

  it("warns for a non-text value and keeps a chip when text is the bad field", () => {
    const item = templateItem({
      icon: true,
      name: ["x"],
      color: { a: 1 },
      text: false,
    });
    expect(warnings(item)).toEqual([
      ["warning", "items[0].icon"],
      ["warning", "items[0].name"],
      ["warning", "items[0].color"],
      ["warning", "items[0].text"],
    ]);
    expect(item.chip).toBe(true);
    expect(item.problems[1]?.message).toContain("name parts");
  });

  it("validates literal icon and color like an entity item does", () => {
    expect(templateItem({ icon: " mdi:door " }).icon).toEqual({
      kind: "literal",
      value: "mdi:door",
    });
    for (const color of ["state", "none", "not-a-color"]) {
      const item = templateItem({ color });
      expect(item.color).toEqual({ kind: "invalid" });
      expect(warnings(item)).toEqual([["warning", "items[0].color"]]);
    }
  });
});

describe("template active rule", () => {
  it.each([
    [true, { kind: "fixed", value: true }],
    [false, { kind: "fixed", value: false }],
    ["true", { kind: "fixed", value: true }],
    [" FALSE ", { kind: "fixed", value: false }],
    ["{{ 1 > 0 }}", { kind: "template", source: "{{ 1 > 0 }}" }],
    ["", { kind: "none" }],
    ["   ", { kind: "none" }],
    [undefined, { kind: "none" }],
    [null, { kind: "none" }],
  ])("reads %j", (active, expected) => {
    const item = templateItem({ active });
    expect(item.active).toEqual(expected);
    expect(item.problems).toEqual([]);
  });

  it.each(["yes", "on", "1", "None", 1, { a: 1 }, ["true"]])(
    "makes %j a rule item that warns and renders inactive",
    (active) => {
      const item = templateItem({ active });
      expect(item.active).toEqual({ kind: "invalid" });
      expect(warnings(item)).toEqual([["warning", "items[0].active"]]);
    },
  );
});

describe("template item settings shared with entity items", () => {
  it("ignores hide_when_inactive on a plain item with a warning", () => {
    const plain = templateItem({ hide_when_inactive: true, active: " " });
    expect(plain.hideWhenInactive).toBe(false);
    expect(warnings(plain)).toEqual([
      ["warning", "items[0].hide_when_inactive"],
    ]);
    const rule = templateItem({ hide_when_inactive: true, active: "{{ x }}" });
    expect(rule.hideWhenInactive).toBe(true);
    expect(rule.problems).toEqual([]);
  });

  it("uses the item's entity as the default condition entity", () => {
    const withEntity = templateItem({
      entity: "light.a",
      visibility: { condition: "state", state: "on" },
    });
    expect(withEntity.visibility).toHaveLength(1);
    expect(withEntity.problems).toEqual([]);

    const without = templateItem({
      visibility: { condition: "state", state: "on" },
    });
    expect(without.visibility).toEqual([]);
    expect(warnings(without)).toEqual([["warning", "items[0].visibility"]]);
  });

  it("does not use a malformed entity as the condition entity", () => {
    const item = templateItem({
      entity: "nope",
      visibility: { condition: "state", state: "on" },
    });
    expect(item.visibility).toEqual([]);
  });

  it("reports an invalid tap action as a field warning", () => {
    const item = templateItem({ tap_action: { action: "toggle" } });
    expect(item.tap).toEqual({ kind: "passive" });
    expect(warnings(item)).toEqual([["warning", "items[0].tap_action"]]);
  });

  it("parses a frozen configuration without modifying it", () => {
    const raw = Object.freeze({
      type: "template",
      text: "{{ 1 }}",
      active: "yes",
      entity: "bad",
    });
    expect(() => parseStatusConfig({ type, items: [raw] })).not.toThrow();
  });
});

describe("template syntax on an entity item", () => {
  const message =
    "Templates work only on template items; change the item type or remove the template.";

  it.each(["icon", "name", "color"])(
    "warns for a template in %s and uses the automatic default",
    (field) => {
      const item = entityItem({ [field]: "{{ states('x') }}" });
      expect(item.problems).toEqual([
        { level: "warning", path: `items[0].${field}`, message },
      ]);
      expect(item.icon).toBeUndefined();
      expect(item.name).toBeUndefined();
      expect(item.color).toBeUndefined();
    },
  );

  it("detects a template that spans lines", () => {
    expect(entityItem({ name: "{%\nif x\n%}a{% endif %}" }).problems).toEqual([
      { level: "warning", path: "items[0].name", message },
    ]);
  });

  it("ignores text and active on an entity item without a warning", () => {
    const item = entityItem({ text: "{{ 1 }}", active: "{{ 2 }}" });
    expect(item.problems).toEqual([]);
    expect(item.chip).toBe(false);
  });

  it("leaves a literal icon, name, and color alone", () => {
    const item = entityItem({ icon: "mdi:a", name: "Lamp", color: "red" });
    expect(item.problems).toEqual([]);
    expect(item.icon).toBe("mdi:a");
  });
});
