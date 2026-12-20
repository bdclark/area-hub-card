// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import type { AreaHubStatus } from "../../src/status/area-hub-status";
import { parseStatusConfig } from "../../src/status/config";
import { resolveRow, sameRow } from "../../src/status/item-view";
import {
  makeHass,
  stateObject,
  type FixtureState,
} from "../shared/hass-fixture";

beforeAll(async () => {
  await import("../../src/status/area-hub-status");
});
afterEach(() => document.body.replaceChildren());

const type = "custom:area-hub-status";
const resolve = (items: unknown[], states: FixtureState[]) =>
  resolveRow(parseStatusConfig({ type, items }), makeHass(states), {
    area_id: "kitchen",
  });
const entity = (id: string, extra: Record<string, unknown> = {}) => ({
  type: "entity",
  entity: id,
  ...extra,
});

describe("hide_when_inactive", () => {
  const hide = { hide_when_inactive: true };

  it("hides only a confirmed inactive rule item", () => {
    const shown = (state: string) =>
      resolve([entity("light.a", hide)], [stateObject("light.a", state)]).items
        .length;
    expect(shown("on")).toBe(1);
    expect(shown("off")).toBe(0);
    // Unknown stays visible without a marker; unavailable stays with one.
    expect(shown("unknown")).toBe(1);
    expect(shown("unavailable")).toBe(1);
    const [unknown] = resolve(
      [entity("light.a", hide)],
      [stateObject("light.a", "unknown")],
    ).items;
    expect(unknown).toMatchObject({ appearance: "inactive", marker: false });
    const [unavailable] = resolve(
      [entity("light.a", hide)],
      [stateObject("light.a", "unavailable")],
    ).items;
    expect(unavailable?.marker).toBe(true);
  });

  it("keeps a missing entity visible with its not-found appearance", () => {
    const [item] = resolve([entity("light.gone", hide)], []).items;
    expect(item).toMatchObject({ appearance: "unavailable", marker: true });
  });

  it("hides an item whose active_states exclude the current state", () => {
    const item = entity("lock.door", {
      active_states: ["unlocked"],
      ...hide,
    });
    expect(resolve([item], [stateObject("lock.door", "locked")]).items).toEqual(
      [],
    );
    expect(
      resolve([item], [stateObject("lock.door", "unlocked")]).items,
    ).toHaveLength(1);
  });

  it("shows an item whose active_states include unknown as active", () => {
    const item = entity("sensor.s", { active_states: ["unknown"], ...hide });
    expect(
      resolve([item], [stateObject("sensor.s", "unknown")]).items[0]
        ?.appearance,
    ).toBe("active");
  });

  it("warns and is ignored on a plain item, in any domain", () => {
    for (const extra of [{ active_states: [] }, {}]) {
      const id = Object.keys(extra).length ? "light.a" : "sensor.s";
      const view = resolve(
        [entity(id, { ...extra, ...hide })],
        [stateObject(id, "off")],
      );
      expect(view.items).toHaveLength(1);
      expect(view.problems).toEqual([
        expect.objectContaining({
          level: "warning",
          path: "items[0].hide_when_inactive",
        }),
      ]);
    }
  });

  it("does not warn when a plain item sets it to false", () => {
    const view = resolve(
      [entity("sensor.s", { hide_when_inactive: false })],
      [stateObject("sensor.s", "1")],
    );
    expect(view.problems).toEqual([]);
  });

  it("warns for a non-boolean value and treats it as false", () => {
    for (const value of ["true", 1, {}]) {
      const view = resolve(
        [entity("light.a", { hide_when_inactive: value })],
        [stateObject("light.a", "off")],
      );
      expect(view.items).toHaveLength(1);
      expect(view.problems).toEqual([
        expect.objectContaining({ path: "items[0].hide_when_inactive" }),
      ]);
    }
    const nulled = resolve(
      [entity("light.a", { hide_when_inactive: null })],
      [stateObject("light.a", "off")],
    );
    expect(nulled.problems).toEqual([]);
  });

  it("changes visibility with the state and keeps item order and indexes", () => {
    const config = [
      entity("light.a", hide),
      entity("switch.b"),
      entity("light.c", hide),
    ];
    const indexes = (a: string, c: string) =>
      resolve(config, [
        stateObject("light.a", a),
        stateObject("switch.b", "off"),
        stateObject("light.c", c),
      ]).items.map((item) => item.index);
    expect(indexes("on", "on")).toEqual([0, 1, 2]);
    expect(indexes("off", "on")).toEqual([1, 2]);
    expect(indexes("off", "off")).toEqual([1]);
  });
});

describe("visibility conditions", () => {
  it("hides an item whose conditions are not met and shows it when they are", () => {
    const item = entity("sensor.s", {
      visibility: [
        {
          condition: "numeric_state",
          entity: "sensor.t",
          above: 20,
        },
      ],
    });
    const at = (value: string) =>
      resolve(
        [item],
        [stateObject("sensor.s", "1"), stateObject("sensor.t", value)],
      ).items.length;
    expect(at("25")).toBe(1);
    expect(at("20")).toBe(0);
    expect(at("unavailable")).toBe(0);
  });

  it("applies both settings: the item must pass both", () => {
    const item = entity("light.a", {
      hide_when_inactive: true,
      visibility: { condition: "state", entity: "switch.s", state: "on" },
    });
    const count = (light: string, sw: string) =>
      resolve(
        [item],
        [stateObject("light.a", light), stateObject("switch.s", sw)],
      ).items.length;
    expect(count("on", "on")).toBe(1);
    expect(count("on", "off")).toBe(0);
    expect(count("off", "on")).toBe(0);
  });

  it("hides an unavailable or missing item only through an explicit condition", () => {
    const item = entity("light.a", {
      visibility: [{ condition: "state", state: "on" }],
    });
    expect(
      resolve([item], [stateObject("light.a", "unavailable")]).items,
    ).toEqual([]);
    expect(resolve([item], []).items).toEqual([]);
  });

  it("renders every item with an unusable condition and reports a warning per skip", () => {
    const view = resolve(
      [
        entity("light.a", {
          visibility: [
            { condition: "screen", media_query: "(min-width: 1px)" },
            { condition: "not", conditions: [{ condition: "user" }] },
          ],
        }),
      ],
      [stateObject("light.a", "off")],
    );
    expect(view.items).toHaveLength(1);
    expect(view.problems.map((p) => p.path)).toEqual([
      "items[0].visibility[0]",
      "items[0].visibility[1].conditions[0]",
    ]);
  });

  it("still reports problems from a hidden item", () => {
    const view = resolve(
      [
        entity("light.a", {
          active_states: "off",
          hide_when_inactive: 1,
          visibility: [
            { condition: "state", state: "off" },
            { condition: "sun" },
          ],
        }),
      ],
      [stateObject("light.a", "on")],
    );
    expect(view.items).toEqual([]);
    expect(view.problems).toHaveLength(2);
  });

  it("compares equal rows as unchanged and a visibility flip as changed", () => {
    const config = parseStatusConfig({
      type,
      items: [
        entity("sensor.s", {
          visibility: [{ condition: "state", entity: "switch.s", state: "on" }],
        }),
      ],
    });
    // Home Assistant keeps the same state object for an entity that did not
    // change, so the fixtures are shared between the two resolutions.
    const sensor = stateObject("sensor.s", "1");
    const states = {
      on: stateObject("switch.s", "on"),
      off: stateObject("switch.s", "off"),
    };
    const at = (sw: "on" | "off") =>
      resolveRow(config, makeHass([sensor, states[sw]]), {});
    expect(sameRow(at("on"), at("on"))).toBe(true);
    expect(sameRow(at("on"), at("off"))).toBe(false);
  });

  it("does not change the saved configuration", () => {
    const raw = {
      type,
      items: [
        entity("light.a", {
          hide_when_inactive: "yes",
          visibility: [{ condition: "sun" }],
        }),
      ],
    };
    const copy = structuredClone(raw);
    resolveRow(parseStatusConfig(raw), makeHass([]), {});
    expect(raw).toEqual(copy);
  });
});

describe("the rendered row", () => {
  async function mount(items: unknown[], states: FixtureState[]) {
    const element = document.createElement("area-hub-status") as AreaHubStatus;
    document.body.append(element);
    element.setConfig({ type, items });
    element.hass = makeHass(states);
    element.context = { area_id: "kitchen" };
    await element.updateComplete;
    return element;
  }
  const rendered = (element: Element) =>
    element.shadowRoot!.querySelectorAll(".item").length;

  it("removes and restores items as states change, without reserving space", async () => {
    const element = await mount(
      [entity("light.a", { hide_when_inactive: true }), entity("switch.b")],
      [stateObject("light.a", "off"), stateObject("switch.b", "on")],
    );
    expect(rendered(element)).toBe(1);
    element.hass = makeHass([
      stateObject("light.a", "on"),
      stateObject("switch.b", "on"),
    ]);
    await element.updateComplete;
    expect(rendered(element)).toBe(2);
  });

  it("drops the list role when every item is hidden", async () => {
    const element = await mount(
      [entity("light.a", { hide_when_inactive: true })],
      [stateObject("light.a", "off")],
    );
    const row = element.shadowRoot!.querySelector(".row")!;
    expect(rendered(element)).toBe(0);
    expect(row.hasAttribute("role")).toBe(false);
    expect(row.hasAttribute("aria-label")).toBe(false);
  });

  it("leaves a hidden item with no button to focus", async () => {
    const element = await mount(
      [
        entity("light.a", {
          visibility: [{ condition: "state", state: "on" }],
        }),
      ],
      [stateObject("light.a", "off")],
    );
    expect(element.shadowRoot!.querySelectorAll("button")).toHaveLength(0);
  });
});
