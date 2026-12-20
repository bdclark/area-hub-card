import { describe, expect, it } from "vitest";
import { entityStateOf, narrowHass } from "../../src/status/hass";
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
