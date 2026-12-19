import { describe, expect, it } from "vitest";
import {
  effectiveActiveStates,
  entityAppearance,
} from "../../src/status/appearance";

describe("default active states", () => {
  it("defaults the eight on/off domains to on", () => {
    for (const domain of [
      "binary_sensor",
      "input_boolean",
      "switch",
      "light",
      "fan",
      "siren",
      "humidifier",
      "remote",
    ])
      expect(effectiveActiveStates(`${domain}.x`, undefined)).toEqual(["on"]);
  });

  it("leaves every other domain plain, including ones that report on and off", () => {
    for (const domain of [
      "lock",
      "cover",
      "media_player",
      "automation",
      "script",
      "update",
      "calendar",
      "schedule",
      "sensor",
    ])
      expect(effectiveActiveStates(`${domain}.x`, undefined)).toBeUndefined();
  });

  it("uses a configured list in any domain", () => {
    expect(effectiveActiveStates("lock.door", ["unlocked"])).toEqual([
      "unlocked",
    ]);
    expect(effectiveActiveStates("light.a", ["off"])).toEqual(["off"]);
  });

  it("makes an empty list a plain item, even in an on/off domain", () => {
    expect(effectiveActiveStates("switch.a", [])).toBeUndefined();
    expect(effectiveActiveStates("lock.a", [])).toBeUndefined();
  });
});

describe("appearance order", () => {
  const rule = ["on"];
  it("is unavailable for a missing state object or unavailable state, whatever the rule", () => {
    for (const states of [rule, ["unavailable", "on"], undefined]) {
      expect(entityAppearance(undefined, states)).toBe("unavailable");
      expect(entityAppearance({ state: "unavailable" }, states)).toBe(
        "unavailable",
      );
    }
  });

  it("matches raw states exactly and case-sensitively", () => {
    expect(entityAppearance({ state: "on" }, rule)).toBe("active");
    expect(entityAppearance({ state: "off" }, rule)).toBe("inactive");
    expect(entityAppearance({ state: "On" }, rule)).toBe("inactive");
    expect(entityAppearance({ state: "0" }, ["0"])).toBe("active");
  });

  it("treats unknown as an ordinary state", () => {
    expect(entityAppearance({ state: "unknown" }, rule)).toBe("inactive");
    expect(entityAppearance({ state: "unknown" }, ["unknown"])).toBe("active");
    expect(entityAppearance({ state: "unknown" }, undefined)).toBe("plain");
  });

  it("makes every available state plain without a rule", () => {
    for (const state of ["on", "off", "unknown", "locked"])
      expect(entityAppearance({ state }, undefined)).toBe("plain");
  });
});
