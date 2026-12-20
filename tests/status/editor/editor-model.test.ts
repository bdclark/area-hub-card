// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import {
  appendItem,
  applyFeatureChange,
  applyTypeChange,
  conditionSummary,
  featureFormData,
  moveItem,
  notShownReason,
  openItemAt,
  partitionProblems,
  problemKey,
  reconcileOpenItem,
  removeItem,
  reportFeature,
  summarize,
  tapActionData,
} from "../../../src/status/editor/editor-model";
import {
  entityFormState,
  shownEntityControls,
} from "../../../src/status/editor/entity-editor-model";
import { makeHass, stateObject } from "../../shared/hass-fixture";

const type = "custom:area-hub-status";
const hass = makeHass([
  stateObject("light.a", "on", { entity_name: "Lamp" }),
  stateObject("light.b", "off"),
  stateObject("sensor.t", "21.5"),
  stateObject("binary_sensor.leak", "off"),
]);

const feature = (items: unknown[], extra: Record<string, unknown> = {}) => ({
  type,
  ...extra,
  items,
});

describe("list operations", () => {
  const items = [
    { type: "entity", entity: "light.a", mystery: 1 },
    { type: "entity", entity: "light.b" },
    "not an item",
  ];

  it("appends a bare stub of the chosen type and reports its index", () => {
    const source = feature(items, { alignment: "end", extra: true });
    const entity = appendItem(source, "entity");
    expect(entity.index).toBe(3);
    expect(entity.feature.items).toEqual([...items, { type: "entity" }]);
    expect(entity.feature).toMatchObject({ alignment: "end", extra: true });
    expect(appendItem(source, "template").feature.items).toEqual([
      ...items,
      { type: "template" },
    ]);
    // The saved object is never changed in place.
    expect(source.items).toHaveLength(3);
  });

  it("appends to a feature with no items key, or a null one", () => {
    expect(appendItem({ type }, "entity")).toEqual({
      feature: { type, items: [{ type: "entity" }] },
      index: 0,
    });
    expect(appendItem({ type, items: null }, "template").index).toBe(0);
  });

  it("swaps neighbors and keeps every item object as saved", () => {
    const moved = moveItem(feature(items), 0, 1);
    expect(moved?.items).toEqual([items[1], items[0], items[2]]);
    expect((moved?.items as unknown[])[1]).toBe(items[0]);
    expect(moveItem(feature(items), 2, -1)?.items).toEqual([
      items[0],
      items[2],
      items[1],
    ]);
  });

  it("does nothing at either end of the list", () => {
    expect(moveItem(feature(items), 0, -1)).toBeUndefined();
    expect(moveItem(feature(items), 2, 1)).toBeUndefined();
    expect(moveItem(feature([]), 0, 1)).toBeUndefined();
  });

  it("removes an item without a confirmation step", () => {
    expect(removeItem(feature(items), 1)?.items).toEqual([items[0], items[2]]);
    expect(removeItem(feature(items), 5)).toBeUndefined();
  });
});

describe("the open item", () => {
  const items = [
    { type: "entity", entity: "light.a" },
    { type: "entity", entity: "light.b" },
    { type: "entity", entity: "light.c" },
  ];
  const open = openItemAt(items, 1);

  it("stays open when another item changes", () => {
    const edited = [{ type: "entity", entity: "light.z" }, items[1], items[2]];
    expect(reconcileOpenItem(open, edited)).toBe(open);
  });

  it("stays open when nothing changed, as for the editor's own echo", () => {
    expect(reconcileOpenItem(open, structuredClone(items))).toBe(open);
  });

  it("returns to the list when the item count changes", () => {
    expect(reconcileOpenItem(open, items.slice(1))).toBeUndefined();
    expect(
      reconcileOpenItem(open, [...items, { type: "entity" }]),
    ).toBeUndefined();
  });

  it("returns to the list when the open item itself changes", () => {
    const edited = [items[0], { type: "entity", entity: "light.z" }, items[2]];
    expect(reconcileOpenItem(open, edited)).toBeUndefined();
  });

  it("returns to the list when a reorder puts a different item at the index", () => {
    expect(
      reconcileOpenItem(open, [items[0], items[2], items[1]]),
    ).toBeUndefined();
  });

  it("has nothing to reconcile without an open item", () => {
    expect(reconcileOpenItem(undefined, items)).toBeUndefined();
  });
});

describe("the list report", () => {
  it("names and summarizes entity items from their resolved view", () => {
    const items = [
      { type: "entity", entity: "light.a" },
      { type: "entity", entity: "sensor.t", state_content: "state" },
      {
        type: "entity",
        entity: "binary_sensor.leak",
        hide_when_inactive: true,
        visibility: [
          { condition: "state", state: "on" },
          { condition: "numeric_state", above: 1 },
        ],
      },
    ];
    const report = reportFeature(feature(items), hass);
    expect(report.items.map((item) => item.name)).toEqual([
      "Kitchen Lamp",
      "Kitchen Thing",
      "Kitchen Thing",
    ]);
    expect(report.items.map((item, i) => summarize(item, items[i]))).toEqual([
      "Entity · indicator",
      "Entity · chip",
      "Entity · indicator · hides when inactive · 2 conditions",
    ]);
  });

  it("keeps hidden items in the list with their appearance", () => {
    const report = reportFeature(
      feature([
        {
          type: "entity",
          entity: "binary_sensor.leak",
          hide_when_inactive: true,
        },
      ]),
      hass,
    );
    expect(report.items[0]?.entry.visible).toBe(false);
    expect(report.items[0]?.entry.view?.appearance).toBe("inactive");
  });

  it("calls an entity stub 'Entity item' and explains why it is not shown", () => {
    const report = reportFeature(feature([{ type: "entity" }]), hass);
    const [stub] = report.items;
    expect(stub?.name).toBe("Entity item");
    expect(stub?.diagnostic).toMatchObject({
      level: "diagnostic",
      path: "items[0].entity",
    });
    expect(summarize(stub!, { type: "entity" })).toBe(
      "Not shown: entity: is required",
    );
  });

  it("names rejected items from what they carry", () => {
    const report = reportFeature(
      feature([
        { type: "entity", entity: "nope", name: "Leak" },
        { type: "entity", entity: "nope" },
        "text",
        { type: "area" },
        {},
      ]),
      hass,
    );
    expect(report.items.map((item) => item.name)).toEqual([
      "Leak",
      "Entity item",
      "Item 3",
      "Item 4",
      "Item 5",
    ]);
    expect(report.items.every((item) => item.diagnostic)).toBe(true);
    expect(notShownReason(report.items[2]!.diagnostic!)).toBe(
      "must be an object with a type",
    );
    expect(notShownReason(report.items[0]!.diagnostic!)).toBe(
      "entity: Invalid entity ID",
    );
  });

  it("reports the engine diagnostic for template items when it is missing", () => {
    const report = reportFeature(
      feature([{ type: "template", name: "Count", text: "{{ 1 }}" }]),
      hass,
    );
    const [item] = report.items;
    expect(item?.name).toBe("Count");
    expect(item?.diagnostic?.message).toBe("Template engine unavailable");
    expect(summarize(item!, {})).toBe("Not shown: Template engine unavailable");
  });

  it("calls a template item with neither entity nor name 'Template item'", () => {
    const report = reportFeature(
      feature([
        { type: "template" },
        { type: "template", entity: "light.a" },
        { type: "template", name: "Named" },
      ]),
      hass,
    );
    expect(report.items[0]?.name).toBe("Template item");
    expect(report.items[1]?.name).not.toBe("Template item");
  });

  it("counts warnings but not hints, and shows them only without a diagnostic", () => {
    const report = reportFeature(
      feature([
        {
          type: "entity",
          entity: "light.a",
          icon: "{{ x }}",
          tap_action: { action: "toggle" },
        },
        { type: "entity", entity: "light.gone" },
      ]),
      hass,
    );
    expect(report.items[0]?.warnings).toHaveLength(2);
    expect(report.items[0]?.hints).toHaveLength(0);
    expect(report.items[1]?.warnings.map((p) => p.message)).toEqual([
      "Entity not found",
    ]);
    expect(report.items[0]?.diagnostic).toBeUndefined();
  });

  it("collects feature-level warnings apart from items", () => {
    const report = reportFeature(
      feature([], { alignment: "middle", item_height: -1, style_vars: "oops" }),
      hass,
    );
    expect(report.problems.map((p) => p.path)).toEqual([
      "alignment",
      "item_height",
      "style_vars",
    ]);
    expect(report.items).toEqual([]);
  });

  it("throws for a malformed feature object, like setConfig", () => {
    expect(() => reportFeature({ type, items: "x" }, hass)).toThrow(/items/);
    expect(() => reportFeature({ type: "other" }, hass)).toThrow();
  });

  it("describes the saved visibility conditions", () => {
    expect(conditionSummary(undefined)).toBe("No visibility conditions");
    expect(conditionSummary([])).toBe("No visibility conditions");
    expect(conditionSummary("text")).toBe("No visibility conditions");
    expect(conditionSummary({ condition: "state" })).toBe(
      "Shown only when 1 condition is met",
    );
    expect(conditionSummary([{}, {}])).toBe(
      "Shown only when 2 conditions are met",
    );
  });
});

describe("problem placement", () => {
  it("finds the key a problem path points into", () => {
    expect(problemKey("items[2].tap_action.navigation_path")).toBe(
      "tap_action",
    );
    expect(problemKey('items[0].style_vars["--x"]')).toBe("style_vars");
    expect(problemKey("items[0].visibility[1].conditions[0]")).toBe(
      "visibility",
    );
    expect(problemKey("items[0]")).toBe("");
    expect(problemKey("item_height")).toBe("item_height");
    expect(problemKey('style_vars["--x"]')).toBe("style_vars");
  });

  it("puts problems for fields without a control in the YAML settings", () => {
    const problem = (path: string) => ({
      level: "warning" as const,
      path,
      message: "m",
    });
    const { byControl, yaml } = partitionProblems(
      [
        problem("items[0].icon"),
        problem('items[0].style_vars["--x"]'),
        problem("items[0].visibility[0]"),
        problem("items[0].hide_when_inactive"),
        { level: "diagnostic", path: "items[0]", message: "m" },
      ],
      new Set(["icon"]),
    );
    expect([...byControl.keys()]).toEqual(["icon"]);
    expect(yaml.map((p) => p.path)).toEqual([
      'items[0].style_vars["--x"]',
      "items[0].visibility[0]",
      "items[0].hide_when_inactive",
    ]);
  });

  it("moves Hide when inactive to the YAML settings on a plain item", () => {
    const plain = entityFormState({ type: "entity", entity: "sensor.t" });
    expect(shownEntityControls(plain).has("hide_when_inactive")).toBe(false);
    const rule = entityFormState({ type: "entity", entity: "light.a" });
    expect(shownEntityControls(rule).has("hide_when_inactive")).toBe(true);
  });
});

describe("feature controls", () => {
  it("shows the default alignment and no height until configured", () => {
    expect(featureFormData({ type })).toEqual({
      alignment: "start",
      item_height: undefined,
    });
    expect(
      featureFormData({ type, alignment: "end", item_height: 40 }),
    ).toEqual({ alignment: "end", item_height: 40 });
  });

  it("shows invalid values empty so choosing a valid one is a change", () => {
    expect(
      featureFormData({ type, alignment: "middle", item_height: "tall" }),
    ).toEqual({ alignment: undefined, item_height: undefined });
    const shown = featureFormData({ type, alignment: "middle" });
    expect(
      applyFeatureChange({ type, alignment: "middle" }, shown, {
        ...shown,
        alignment: "start",
      }),
    ).toEqual({ type, alignment: "start" });
  });

  it("never writes the default alignment or height unprompted", () => {
    const shown = featureFormData({ type });
    expect(applyFeatureChange({ type }, shown, { ...shown })).toBeUndefined();
  });

  it("writes and clears item height", () => {
    const shown = featureFormData({ type });
    expect(
      applyFeatureChange({ type }, shown, { ...shown, item_height: 44 }),
    ).toEqual({ type, item_height: 44 });
    const saved = { type, item_height: 44 };
    const current = featureFormData(saved);
    for (const cleared of [undefined, null, ""])
      expect(
        applyFeatureChange(saved, current, {
          ...current,
          item_height: cleared,
        }),
      ).toEqual({ type });
  });

  it("ignores an item height that is not a finite positive number", () => {
    const shown = featureFormData({ type });
    for (const value of [0, -3, Number.NaN, Infinity, "12"])
      expect(
        applyFeatureChange({ type }, shown, { ...shown, item_height: value }),
      ).toBeUndefined();
  });

  it("keeps items, style maps, and unknown keys through a feature change", () => {
    const saved = {
      type,
      items: [{ type: "entity" }],
      style_vars: { "--x": "1" },
      extra: true,
    };
    const shown = featureFormData(saved);
    expect(
      applyFeatureChange(saved, shown, { ...shown, alignment: "end" }),
    ).toEqual({ ...saved, alignment: "end" });
  });
});

describe("type changes", () => {
  const entity = {
    type: "entity",
    entity: "light.a",
    state_content: "state",
    active_states: ["off"],
    icon: "mdi:home",
    mystery: 1,
  };

  it("changes only the type and keeps every other key, in place", () => {
    const next = applyTypeChange(entity, "template");
    expect(next).toEqual({ ...entity, type: "template" });
    expect(Object.keys(next!)).toEqual(Object.keys(entity));
    // Not saved in place.
    expect(entity.type).toBe("entity");
  });

  it("adds nothing and converts nothing between the types", () => {
    const next = applyTypeChange(entity, "template")!;
    expect(next).not.toHaveProperty("text");
    expect(next).not.toHaveProperty("active");
    const back = applyTypeChange(
      { type: "template", text: "{{ 1 }}", active: "true" },
      "entity",
    )!;
    expect(back).not.toHaveProperty("state_content");
    expect(back).not.toHaveProperty("active_states");
  });

  it("restores everything when changing back", () => {
    const template = applyTypeChange(entity, "template")!;
    expect(applyTypeChange(template, "entity")).toEqual(entity);
  });

  it.each([
    ["the same type", "entity"],
    ["the reserved area type", "area"],
    ["an unknown type", "mystery"],
    ["an empty string", ""],
    ["undefined", undefined],
    ["null", null],
    ["a number", 3],
  ])("changes nothing for %s", (_name, value) => {
    expect(applyTypeChange(entity, value)).toBeUndefined();
  });
});

describe("tap action shown", () => {
  it("shows nothing for the default and for an action the control cannot show", () => {
    expect(tapActionData(undefined)).toBeUndefined();
    expect(tapActionData({ action: "toggle" })).toBeUndefined();
    expect(tapActionData({ action: "mystery" })).toBeUndefined();
    expect(tapActionData("none")).toBeUndefined();
  });

  it("shows a valid action and an unfinished one as saved", () => {
    expect(tapActionData({ action: "none" })).toEqual({ action: "none" });
    expect(tapActionData({ action: "navigate" })).toEqual({
      action: "navigate",
    });
    const url = { action: "url", url_path: "https://example.com" };
    expect(tapActionData(url)).toBe(url);
  });
});
