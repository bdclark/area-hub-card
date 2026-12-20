import { describe, expect, it } from "vitest";
import {
  areaNameOf,
  entityStateOf,
  formatName,
  formatterText,
  narrowHass,
} from "../../src/shared/hass";
import { makeHass, stateObject } from "./hass-fixture";

describe("entityStateOf", () => {
  it("returns the state object itself", () => {
    const state = stateObject("light.a", "on");
    const hass = narrowHass(makeHass([state]))!;
    expect(entityStateOf(hass, "light.a")).toBe(state);
  });

  it("rejects states without a string state or an attributes record", () => {
    const raw = makeHass();
    Object.assign(raw.states, {
      "light.a": { entity_id: "light.a", state: "on" },
      "light.b": { entity_id: "light.b", state: "on", attributes: null },
      "light.c": { entity_id: "light.c", state: 1, attributes: {} },
    });
    const hass = narrowHass(raw)!;
    for (const id of ["light.a", "light.b", "light.c", "light.none"])
      expect(entityStateOf(hass, id)).toBeUndefined();
  });
});

describe("narrowHass", () => {
  it("waits for states, and keeps an unloaded area registry apart from an empty one", () => {
    expect(narrowHass(undefined)).toBeUndefined();
    expect(narrowHass({ areas: {} })).toBeUndefined();
    expect(narrowHass({ states: {} })?.areas).toBeUndefined();
    expect(narrowHass({ states: {}, areas: {} })?.areas).toEqual({});
  });

  it("defaults other registries and the unit system to empty", () => {
    const hass = narrowHass({ states: {}, entities: null, devices: [] })!;
    expect(hass.entities).toEqual({});
    expect(hass.devices).toEqual({});
    expect(hass.unitSystem).toEqual({});
  });

  it("reads the unit system and passes the locale through", () => {
    const locale = { language: "de", number_format: "decimal_comma" };
    const hass = narrowHass({
      states: {},
      config: { unit_system: { temperature: "°C" } },
      locale,
    })!;
    expect(hass.unitSystem).toEqual({ temperature: "°C" });
    expect(hass.locale).toBe(locale);
  });

  it("binds formatters and localize to the original hass object", () => {
    const raw = {
      states: {},
      prefix: "x",
      formatEntityState(this: { prefix: string }) {
        return this.prefix;
      },
      localize(this: { prefix: string }, key: string) {
        return `${this.prefix}:${key}`;
      },
    };
    const state = stateObject("light.a", "on");
    const hass = narrowHass(raw)!;
    expect(hass.formatEntityState?.(state)).toBe("x");
    expect(hass.localize?.("ui.common.on")).toBe("x:ui.common.on");
    expect(
      narrowHass({ states: {}, localize: "not a function" })!.localize,
    ).toBeUndefined();
  });
});

describe("formatterText", () => {
  it("keeps nonblank text and rejects anything else", () => {
    expect(formatterText(() => "On")).toBe("On");
    for (const value of [undefined, null, "", "  ", 1, {}])
      expect(formatterText(() => value)).toBeUndefined();
  });

  it("turns a throwing formatter into undefined", () => {
    expect(
      formatterText(() => {
        throw new Error("frontend error");
      }),
    ).toBeUndefined();
  });
});

describe("areaNameOf", () => {
  it("reads a nonempty name and tolerates an unloaded registry", () => {
    const hass = narrowHass(makeHass())!;
    expect(areaNameOf(hass, "kitchen")).toBe("Kitchen");
    expect(areaNameOf(hass, "missing")).toBeUndefined();
    expect(
      areaNameOf({ ...hass, areas: { blank: { name: "  " } } }, "blank"),
    ).toBeUndefined();
    expect(
      areaNameOf({ ...hass, areas: undefined }, "kitchen"),
    ).toBeUndefined();
  });
});

describe("formatName", () => {
  it("falls back to the friendly name, the registry name, then the entity ID", () => {
    const raw = makeHass([
      stateObject("light.a", "on", { friendly_name: "Lamp" }),
    ]);
    raw.formatEntityName.mockImplementation(() => {
      throw new Error("frontend error");
    });
    const state = raw.states["light.a"]!;
    expect(formatName(narrowHass(raw)!, state, undefined)).toBe("Lamp");
    state.attributes.friendly_name = " ";
    raw.entities["light.a"] = { name: "Desk lamp" };
    expect(formatName(narrowHass(raw)!, state, undefined)).toBe("Desk lamp");
    raw.entities["light.a"] = { name: null };
    expect(formatName(narrowHass(raw)!, state, undefined)).toBe("light.a");
  });
});
