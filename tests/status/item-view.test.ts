// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { parseStatusConfig } from "../../src/status/config";
import { resolveRow, sameRow } from "../../src/status/item-view";
import { makeHass, stateObject } from "../shared/hass-fixture";

const type = "custom:area-hub-status";
const row = (items: unknown[], hass: unknown, context = {}, extra = {}) =>
  resolveRow(parseStatusConfig({ type, items, ...extra }), hass, context);

describe("before states load", () => {
  it("renders no items rather than showing them as not found", () => {
    for (const hass of [undefined, null, {}, { states: undefined }]) {
      const view = row([{ type: "entity", entity: "light.a" }], hass);
      expect(view.items).toEqual([]);
      expect(view.listName).toBeUndefined();
    }
  });
});

describe("identity and labels", () => {
  it("labels with the default name then Home Assistant's formatted state", () => {
    const hass = makeHass([
      stateObject("light.a", "on", { entity_name: "Lamp" }),
    ]);
    const [item] = row([{ type: "entity", entity: "light.a" }], hass).items;
    expect(item?.label).toBe("Kitchen Lamp, On");
  });

  it("uses name parts, and a string name as entered", () => {
    const hass = makeHass([
      stateObject("light.a", "off", { entity_name: "Lamp" }),
    ]);
    const views = row(
      [
        { type: "entity", entity: "light.a", name: { type: "entity" } },
        { type: "entity", entity: "light.a", name: "Reading lamp" },
      ],
      hass,
    ).items;
    expect(views.map((v) => v.label)).toEqual([
      "Lamp, Off",
      "Reading lamp, Off",
    ]);
  });

  it("follows a device rename for the default name but not for a string name", () => {
    const hass = makeHass([
      stateObject("light.a", "on", { entity_name: "Lamp" }),
    ]);
    hass.formatEntityName.mockImplementation(() => "Renamed Lamp");
    const [defaulted, text] = row(
      [
        { type: "entity", entity: "light.a" },
        { type: "entity", entity: "light.a", name: "Fixed" },
      ],
      hass,
    ).items;
    expect(defaulted?.label).toBe("Renamed Lamp, On");
    expect(text?.label).toBe("Fixed, On");
  });

  it("falls back to the friendly name and entity ID when formatting fails", () => {
    const hass = makeHass([
      stateObject("light.a", "on", { friendly_name: "Friendly" }),
      stateObject("light.b", "on"),
    ]);
    hass.formatEntityName.mockImplementation(() => {
      throw new Error("boom");
    });
    hass.formatEntityState.mockReturnValue("");
    const labels = row(
      [
        { type: "entity", entity: "light.a" },
        { type: "entity", entity: "light.b" },
      ],
      hass,
    ).items.map((v) => v.label);
    expect(labels).toEqual(["Friendly, on", "light.b, on"]);
  });

  it("names the list for the area, or Status without one, only while items render", () => {
    const hass = makeHass([stateObject("light.a", "on")]);
    const items = [{ type: "entity", entity: "light.a" }];
    expect(row(items, hass, { area_id: "kitchen" }).listName).toBe(
      "Kitchen status",
    );
    expect(row(items, hass, { area_id: "unknown_area" }).listName).toBe(
      "Status",
    );
    hass.areas.unnamed = { name: "" };
    expect(row(items, hass, { area_id: "unnamed" }).listName).toBe("Status");
    expect(row(items, hass).listName).toBe("Status");
    expect(
      row([{ type: "entity" }], hass, { area_id: "kitchen" }).listName,
    ).toBeUndefined();
    expect(row([], hass).listName).toBeUndefined();
  });
});

describe("icons", () => {
  it("uses the entity's own icon, by state reference, unless one is configured", () => {
    const state = stateObject("light.a", "on");
    const hass = makeHass([state]);
    hass.entities["light.a"] = { icon: "x" };
    const [auto, explicit] = row(
      [
        { type: "entity", entity: "light.a" },
        { type: "entity", entity: "light.a", icon: "mdi:lamp" },
      ],
      hass,
    ).items;
    expect(auto).toMatchObject({
      icon: undefined,
      iconState: state,
      iconEntry: hass.entities["light.a"],
    });
    expect(explicit).toMatchObject({ icon: "mdi:lamp", iconState: undefined });
  });
});

describe("availability presentation", () => {
  const hass = makeHass([
    stateObject("binary_sensor.leak", "unavailable"),
    stateObject("binary_sensor.leak2", "unknown"),
    stateObject("lock.door", "unknown"),
  ]);
  const view = (item: Record<string, unknown>) =>
    row([{ type: "entity", ...item }], hass).items[0]!;

  it("marks unavailable items, never tints them, and ignores color", () => {
    const item = view({ entity: "binary_sensor.leak", color: "red" });
    expect(item).toMatchObject({
      appearance: "unavailable",
      marker: true,
      color: undefined,
    });
    expect(item.label).toBe("Kitchen Thing, Unavailable");
    expect(
      view({ entity: "binary_sensor.leak", active_states: ["unavailable"] })
        .appearance,
    ).toBe("unavailable");
  });

  it("shows a missing entity with the link-off icon, even with an explicit icon", () => {
    const item = view({ entity: "light.gone", icon: "mdi:lamp", color: "red" });
    expect(item).toMatchObject({
      appearance: "unavailable",
      marker: true,
      icon: "mdi:link-variant-off",
      iconState: undefined,
      color: undefined,
    });
  });

  it("names a missing entity by a text name or its ID, never by name parts", () => {
    expect(view({ entity: "light.gone" }).label).toBe("light.gone, Not found");
    expect(view({ entity: "light.gone", name: "Old lamp" }).label).toBe(
      "Old lamp, Not found",
    );
    expect(view({ entity: "light.gone", name: { type: "entity" } }).label).toBe(
      "light.gone, Not found",
    );
  });

  it("reports the not-found warning on the entity field", () => {
    const result = row([{ type: "entity", entity: "light.gone" }], hass);
    expect(result.problems).toEqual([
      {
        level: "warning",
        path: "items[0].entity",
        message: "Entity not found",
      },
    ]);
  });

  it("gives unknown no marker, and keeps a plain item's color", () => {
    const item = view({ entity: "lock.door", color: "teal" });
    expect(item).toMatchObject({
      appearance: "plain",
      marker: false,
      color: "var(--teal-color)",
    });
    expect(item.label).toBe("Kitchen Thing, Unknown");
    expect(view({ entity: "binary_sensor.leak2" }).appearance).toBe("inactive");
  });
});

describe("appearance and color by domain", () => {
  const hass = makeHass([
    stateObject("light.a", "on"),
    stateObject("light.b", "off"),
    stateObject("lock.a", "unlocked"),
    stateObject("switch.a", "on"),
  ]);
  const view = (item: Record<string, unknown>) =>
    row([{ type: "entity", ...item }], hass).items[0]!;

  it("tints on/off domains when on and never tints a lock by default", () => {
    expect(view({ entity: "light.a" }).appearance).toBe("active");
    expect(view({ entity: "light.b" }).appearance).toBe("inactive");
    expect(view({ entity: "lock.a" }).appearance).toBe("plain");
  });

  it("applies color to the active color of a rule item only while active", () => {
    expect(view({ entity: "light.a", color: "red" }).color).toBe(
      "var(--red-color)",
    );
    expect(view({ entity: "light.b", color: "red" }).color).toBeUndefined();
  });

  it("keeps an icon accent on a plain item with an empty rule, on or off", () => {
    const item = view({
      entity: "switch.a",
      active_states: [],
      color: "amber",
    });
    expect(item).toMatchObject({
      appearance: "plain",
      color: "var(--amber-color)",
    });
  });
});

describe("order and duplicates", () => {
  it("keeps configured order and allows the same entity twice", () => {
    const hass = makeHass([
      stateObject("light.a", "on"),
      stateObject("light.b", "off"),
    ]);
    const items = row(
      [
        { type: "entity", entity: "light.b" },
        { type: "entity", entity: "light.a" },
        { type: "entity", entity: "light.b" },
      ],
      hass,
    ).items;
    expect(items.map((v) => [v.index, v.entityId])).toEqual([
      [0, "light.b"],
      [1, "light.a"],
      [2, "light.b"],
    ]);
  });

  it("skips rejected items but keeps their original indexes and problems", () => {
    const hass = makeHass([stateObject("light.a", "on")]);
    const result = row(
      [{ type: "entity" }, { type: "entity", entity: "light.a" }],
      hass,
    );
    expect(result.items.map((v) => v.index)).toEqual([1]);
    expect(result.problems).toMatchObject([
      { level: "diagnostic", path: "items[0].entity" },
    ]);
  });
});

describe("change comparison", () => {
  const items = [{ type: "entity", entity: "light.a" }];
  const resolve = (hass: unknown) => row(items, hass);

  it("treats an unrelated hass update as no change", () => {
    const a = stateObject("light.a", "on");
    const first = resolve(makeHass([a, stateObject("sensor.z", "1")]));
    const second = resolve(makeHass([a, stateObject("sensor.z", "2")]));
    expect(sameRow(first, second)).toBe(true);
  });

  it("detects a changed state, label, or state object", () => {
    const first = resolve(makeHass([stateObject("light.a", "on")]));
    expect(
      sameRow(first, resolve(makeHass([stateObject("light.a", "off")]))),
    ).toBe(false);
    // Same label and appearance, but the entity object changed (an attribute).
    expect(
      sameRow(
        first,
        resolve(makeHass([stateObject("light.a", "on", { icon: "mdi:x" })])),
      ),
    ).toBe(false);
  });

  it("detects an item appearing, a renamed device, and an alignment change", () => {
    const hass = makeHass([stateObject("light.a", "on")]);
    const base = resolve(hass);
    expect(sameRow(base, resolve(makeHass()))).toBe(false);
    hass.formatEntityName.mockImplementation(() => "Other");
    expect(sameRow(base, resolve(hass))).toBe(false);
    const state = hass.states["light.a"];
    expect(
      sameRow(
        resolve(makeHass(state ? [state] : [])),
        row(items, makeHass(state ? [state] : []), {}, { alignment: "end" }),
      ),
    ).toBe(false);
  });

  it("changes when the item height or the area name changes", () => {
    const hass = makeHass([stateObject("light.a", "on")]);
    expect(
      sameRow(row(items, hass, {}, { item_height: 40 }), row(items, hass)),
    ).toBe(false);
    expect(
      sameRow(row(items, hass, { area_id: "kitchen" }), row(items, hass)),
    ).toBe(false);
  });
});

describe("chips", () => {
  const chipItem = (extra = {}) => ({
    type: "entity",
    entity: "sensor.a",
    name: "Temp",
    state_content: "state",
    ...extra,
  });

  it("shows Home Assistant's formatted state, including a zero reading", () => {
    const hass = makeHass([stateObject("sensor.a", "0")]);
    hass.formatEntityState.mockImplementation(() => "0.0 °C");
    const [item] = row([chipItem()], hass).items;
    expect(item?.chipText).toBe("0.0 °C");
    expect(item?.label).toBe("Temp, 0.0 °C");
    expect(item?.marker).toBe(false);
  });

  it("shows the localized Unknown text as an ordinary state", () => {
    const hass = makeHass([stateObject("sensor.a", "unknown")]);
    const [item] = row([chipItem()], hass).items;
    expect(item?.chipText).toBe("Unknown");
    expect(item?.appearance).toBe("plain");
  });

  it("shows a dash for unavailable while the label carries the reason", () => {
    const hass = makeHass([stateObject("sensor.a", "unavailable")]);
    const [item] = row([chipItem()], hass).items;
    expect(item).toMatchObject({
      chipText: "—",
      marker: false,
      appearance: "unavailable",
      label: "Temp, Unavailable",
    });
  });

  it("omits the separator from the label when the state text is empty", () => {
    const hass = makeHass([stateObject("sensor.a", "")]);
    const [item] = row([chipItem()], hass).items;
    expect(item).toMatchObject({ chipText: "", label: "Temp" });
  });

  it("shows a dash and the not-found icon when the entity has no state", () => {
    const [item] = row([chipItem()], makeHass()).items;
    expect(item).toMatchObject({
      chipText: "—",
      marker: false,
      icon: "mdi:link-variant-off",
      label: "Temp, Not found",
    });
  });

  it("keeps the marker for unavailable indicators and gives them no chip text", () => {
    const hass = makeHass([stateObject("sensor.a", "unavailable")]);
    const [item] = row([chipItem({ state_content: undefined })], hass).items;
    expect(item).toMatchObject({ chipText: undefined, marker: true });
  });

  it("stays a chip when the state text is empty", () => {
    const hass = makeHass([stateObject("sensor.a", "")]);
    hass.formatEntityState.mockImplementation(() => "");
    const [item] = row([chipItem()], hass).items;
    expect(item?.chipText).toBe("");
  });

  it("falls back to the raw state when the formatter is missing", () => {
    const hass = makeHass([stateObject("sensor.a", "21.5")]);
    const [item] = row([chipItem()], {
      ...hass,
      formatEntityState: undefined,
    }).items;
    expect(item?.chipText).toBe("21.5");
  });

  it("is an indicator with a warning for unsupported state_content", () => {
    const hass = makeHass([stateObject("sensor.a", "5")]);
    const view = row([chipItem({ state_content: ["name"] })], hass);
    expect(view.items[0]?.chipText).toBeUndefined();
    expect(view.problems).toMatchObject([
      { level: "warning", path: "items[0].state_content" },
    ]);
  });

  it("detects a changed reading and a chip turning into an indicator", () => {
    // Icons compare state objects by reference, so reuse one per value.
    const states = new Map(
      ["1", "2"].map((v) => [v, stateObject("sensor.a", v)]),
    );
    const at = (value: string) =>
      row([chipItem()], makeHass([states.get(value)!]));
    expect(sameRow(at("1"), at("1"))).toBe(true);
    expect(sameRow(at("1"), at("2"))).toBe(false);
    const indicator = row(
      [chipItem({ state_content: undefined })],
      makeHass([states.get("1")!]),
    );
    expect(sameRow(at("1"), indicator)).toBe(false);
  });
});

describe("tap actions in the resolved row", () => {
  const hass = makeHass([stateObject("light.a", "on")]);

  it("is interactive by default and passive for none", () => {
    const [plain, none] = row(
      [
        { type: "entity", entity: "light.a" },
        { type: "entity", entity: "light.a", tap_action: { action: "none" } },
      ],
      hass,
    ).items;
    expect(plain?.tap?.entity).toBe("light.a");
    expect(none?.tap).toBeUndefined();
  });

  it("adds a runtime warning for a missing More-info target, and clears it", () => {
    const items = [
      {
        type: "entity",
        entity: "light.a",
        tap_action: { action: "more-info", entity: "sensor.x" },
      },
    ];
    const missing = row(items, hass);
    expect(missing.items[0]?.tap).toBeUndefined();
    expect(missing.problems).toEqual([
      {
        level: "warning",
        path: "items[0].tap_action.entity",
        message: "Target not found; the item is passive",
      },
    ]);
    const found = row(
      items,
      makeHass([stateObject("light.a", "on"), stateObject("sensor.x", "1")]),
    );
    expect(found.items[0]?.tap).toBeDefined();
    expect(found.problems).toEqual([]);
  });

  it("keeps a not-found entity item passive by default but navigable when configured", () => {
    const [plain, nav] = row(
      [
        { type: "entity", entity: "light.gone" },
        {
          type: "entity",
          entity: "light.gone",
          tap_action: { action: "navigate", navigation_path: "/x" },
        },
      ],
      hass,
    ).items;
    expect(plain?.tap).toBeUndefined();
    expect(nav?.tap).toBeDefined();
  });

  it("treats a change of interactivity as a change", () => {
    const items = [{ type: "entity", entity: "light.a" }];
    const a = row(items, hass);
    expect(sameRow(a, row(items, { ...hass }))).toBe(true);
    expect(
      sameRow(a, row([{ ...items[0], tap_action: { action: "none" } }], hass)),
    ).toBe(false);
  });
});
