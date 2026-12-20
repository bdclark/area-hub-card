import { describe, expect, it, vi } from "vitest";
import { narrowHass } from "../../../src/shared/hass";
import { activeStateOptions } from "../../../src/status/editor/state-options";
import {
  makeHass,
  stateObject,
  type FixtureState,
} from "../../shared/hass-fixture";

/** A formatter that honors the second argument, as Home Assistant's does. */
const labels: Record<string, string> = {
  on: "Detected",
  off: "Clear",
  unavailable: "Unavailable",
  unknown: "Unknown",
  heat: "Heat",
};

function hassWith(...states: FixtureState[]) {
  const hass = makeHass(states);
  hass.formatEntityState = vi.fn(
    (_state: FixtureState, value?: string) =>
      labels[value ?? _state.state] ?? value ?? _state.state,
  );
  return narrowHass(hass);
}

const values = (options: { value: string }[]) =>
  options.map((option) => option.value);

describe("active state suggestions", () => {
  it("offers on and off with Home Assistant's labels, then unavailable and unknown", () => {
    const hass = hassWith(stateObject("binary_sensor.room", "on"));
    expect(activeStateOptions(hass, "binary_sensor.room")).toEqual([
      { value: "on", label: "Detected" },
      { value: "off", label: "Clear" },
      { value: "unavailable", label: "Unavailable" },
      { value: "unknown", label: "Unknown" },
    ]);
  });

  it("offers the states an entity declares, and its current state", () => {
    const hass = hassWith(
      stateObject("select.mode", "Away", { options: ["Home", "Away", 3] }),
    );
    expect(values(activeStateOptions(hass, "select.mode"))).toEqual([
      "Home",
      "Away",
      "unavailable",
      "unknown",
    ]);
    const sensor = hassWith(
      stateObject("sensor.washer", "running", { options: ["idle", "done"] }),
    );
    expect(values(activeStateOptions(sensor, "sensor.washer"))).toEqual([
      "idle",
      "done",
      "running",
      "unavailable",
      "unknown",
    ]);
  });

  it("uses a climate entity's HVAC modes", () => {
    const hass = hassWith(
      stateObject("climate.den", "heat", { hvac_modes: ["off", "heat"] }),
    );
    expect(values(activeStateOptions(hass, "climate.den"))).toEqual([
      "off",
      "heat",
      "unavailable",
      "unknown",
    ]);
  });

  it("keeps chosen values the entity does not report, in the saved spelling", () => {
    const hass = hassWith(stateObject("sensor.mode", "ok"));
    expect(activeStateOptions(hass, "sensor.mode", ["fault", "ok"])).toEqual([
      { value: "ok", label: "ok" },
      { value: "unavailable", label: "Unavailable" },
      { value: "unknown", label: "Unknown" },
      { value: "fault", label: "fault" },
    ]);
  });

  it("falls back to raw values when the entity or Home Assistant is missing", () => {
    expect(values(activeStateOptions(undefined, "light.a", ["on"]))).toEqual([
      "on",
      "off",
      "unavailable",
      "unknown",
    ]);
    const hass = hassWith();
    expect(activeStateOptions(hass, "light.gone")[0]).toEqual({
      value: "on",
      label: "on",
    });
  });

  it("does not repeat the current state's text for other values", () => {
    const hass = makeHass([stateObject("binary_sensor.room", "on")]);
    // The fixture formatter ignores the second argument.
    const options = activeStateOptions(narrowHass(hass), "binary_sensor.room");
    expect(options.find((option) => option.value === "on")?.label).toBe("On");
    expect(options.find((option) => option.value === "off")?.label).toBe("off");
  });

  it("shows the raw value when the formatter throws or answers blank", () => {
    const hass = makeHass([stateObject("switch.a", "on")]);
    hass.formatEntityState = vi.fn((_s: FixtureState, value?: string) => {
      if (value === "off") throw new Error("no label");
      return value === "unknown" ? "  " : "On";
    });
    const options = activeStateOptions(narrowHass(hass), "switch.a");
    expect(options.find((o) => o.value === "off")?.label).toBe("off");
    expect(options.find((o) => o.value === "unknown")?.label).toBe("unknown");
  });
});

describe("fixed domain states", () => {
  it("offers a cover's and a lock's states without an entity", () => {
    expect(values(activeStateOptions(undefined, "cover.garage"))).toEqual([
      "open",
      "closed",
      "opening",
      "closing",
      "unavailable",
      "unknown",
    ]);
    expect(values(activeStateOptions(undefined, "lock.door"))).toContain(
      "jammed",
    );
  });

  it("does not repeat a state the entity reports", () => {
    const hass = hassWith(stateObject("cover.garage", "open"));
    const all = values(activeStateOptions(hass, "cover.garage"));
    expect(all.filter((value) => value === "open")).toHaveLength(1);
  });
});
