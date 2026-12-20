// @vitest-environment jsdom

import { describe, expect, it, vi } from "vitest";
import { narrowHass } from "../../src/shared/hass";
import {
  areaEntities,
  sensorClassSuggestions,
} from "../../src/card/area-entities";
import { AreaHubCard } from "../../src/card/area-hub-card";
import { parseReading, sensorSummary } from "../../src/card/sensor-summary";

interface Fixture {
  id: string;
  state: unknown;
  attributes?: Record<string, unknown>;
  area?: string | null;
  device?: string;
  deviceArea?: string;
  hidden?: boolean;
  category?: string;
  registered?: boolean;
}

function makeHass(fixtures: Fixture[]) {
  const entities: Record<string, unknown> = {};
  const states: Record<string, unknown> = {};
  const devices: Record<string, unknown> = {};
  for (const fixture of fixtures) {
    states[fixture.id] = {
      entity_id: fixture.id,
      state: fixture.state,
      attributes: fixture.attributes ?? {},
    };
    if (fixture.registered === false) continue;
    entities[fixture.id] = {
      area_id: fixture.area === undefined ? "kitchen" : fixture.area,
      device_id: fixture.device ?? null,
      hidden_by: fixture.hidden ? "user" : null,
      entity_category: fixture.category ?? null,
    };
    if (fixture.device)
      devices[fixture.device] = { area_id: fixture.deviceArea ?? null };
  }
  return {
    areas: { kitchen: { name: "Kitchen" } } as Record<
      string,
      Record<string, unknown>
    >,
    entities,
    states,
    devices,
    config: { unit_system: { temperature: "°C", pressure: "hPa" } },
    locale: { language: "en-US", number_format: "comma_decimal" },
    formatEntityState: vi.fn(
      (state: { state: unknown }) => `formatted ${state.state}`,
    ),
  };
}

function sensor(
  id: string,
  state: unknown,
  sensorClass = "temperature",
  unit = "°C",
  extra: Partial<Fixture> = {},
): Fixture {
  return {
    id: `sensor.${id}`,
    state,
    attributes: { device_class: sensorClass, unit_of_measurement: unit },
    ...extra,
  };
}

describe("sensor summary", () => {
  it("accepts only finite decimal readings", () => {
    for (const value of [0, "0", " +.5 ", "-2.5e2", "3.", ".2E+3"]) {
      expect(parseReading(value)).toBeTypeOf("number");
    }
    for (const value of [
      "",
      "  ",
      "NaN",
      "Infinity",
      "0x10",
      "20 °C",
      "1,2",
      Infinity,
      NaN,
      null,
      true,
    ]) {
      expect(parseReading(value)).toBeUndefined();
    }
  });

  it("uses even-count median, zero, class order, and repeated classes", () => {
    const hass = makeHass([
      sensor("a", "20"),
      sensor("b", "22"),
      sensor("humidity", "40", "humidity", "%"),
    ]);
    expect(sensorSummary({ area: "kitchen" }, narrowHass(hass))).toBe(
      "21 °C · 40%",
    );
    expect(
      sensorSummary(
        {
          area: "kitchen",
          sensor_classes: ["humidity", "temperature", "temperature"],
        },
        narrowHass(hass),
      ),
    ).toBe("40% · 21 °C · 21 °C");
    expect(
      sensorSummary({ area: "kitchen", sensor_classes: [] }, narrowHass(hass)),
    ).toBeUndefined();
    hass.states["sensor.a"] = {
      state: "0",
      attributes: { device_class: "temperature", unit_of_measurement: "°C" },
    };
    delete hass.states["sensor.b"];
    expect(
      sensorSummary(
        { area: "kitchen", sensor_classes: ["temperature"] },
        narrowHass(hass),
      ),
    ).toBe("0 °C");
  });

  it("sums unrounded values and rejects invalid sensor states", () => {
    const hass = makeHass([
      sensor("a", "1.23", "power", "W"),
      sensor("b", "2.34", "power", "W"),
      ...["", "  ", "NaN", "Infinity", "0x10", "20 °C"].map((state, index) =>
        sensor(`bad${index}`, state),
      ),
      sensor("valid", "19"),
    ]);
    expect(
      sensorSummary(
        { area: "kitchen", sensor_classes: ["power", "temperature"] },
        narrowHass(hass),
      ),
    ).toBe("3.6 W · 19 °C");
  });

  it("suppresses attribute sources only for a device with a usable sensor", () => {
    const climate = (state: string): Fixture => ({
      id: "climate.kitchen",
      state,
      device: "d1",
      attributes: { current_temperature: 19, current_humidity: 40 },
    });
    const hass = makeHass([
      sensor("temp", "21", "temperature", "°C", { device: "d1" }),
      climate("off"),
    ]);
    expect(
      sensorSummary(
        { area: "kitchen", sensor_classes: ["temperature", "humidity"] },
        narrowHass(hass),
      ),
    ).toBe("21 °C · 40%");
    hass.states["sensor.temp"] = {
      state: "unavailable",
      attributes: { device_class: "temperature", unit_of_measurement: "°C" },
    };
    expect(
      sensorSummary(
        { area: "kitchen", sensor_classes: ["temperature"] },
        narrowHass(hass),
      ),
    ).toBe("19 °C");
    hass.states["climate.kitchen"] = {
      state: "unavailable",
      attributes: { current_temperature: 19 },
    };
    expect(
      sensorSummary(
        { area: "kitchen", sensor_classes: ["temperature"] },
        narrowHass(hass),
      ),
    ).toBeUndefined();
  });

  it("uses humidifier readings, unitless groups, and configured-unit ties", () => {
    const hass = makeHass([
      {
        id: "humidifier.kitchen",
        state: "off",
        attributes: { current_humidity: "41" },
      },
      sensor("humidity", "39", "humidity", "%"),
      sensor("unitless", "7", "illuminance", ""),
      sensor("pressure_a", "1010", "pressure", "hPa"),
      sensor("pressure_b", "14", "pressure", "psi"),
    ]);
    expect(
      sensorSummary(
        {
          area: "kitchen",
          sensor_classes: ["humidity", "illuminance", "pressure"],
        },
        narrowHass(hass),
      ),
    ).toBe("40% · 7 · 1,010 hPa");
  });

  it("selects the largest unit group, then preferred unit or smallest entity ID", () => {
    const hass = makeHass([
      sensor("a", "20"),
      sensor("b", "22"),
      sensor("c", "68", "temperature", "°F"),
      sensor("power_a", "2", "power", "kW"),
      sensor("power_z", "500", "power", "W"),
    ]);
    expect(
      sensorSummary(
        { area: "kitchen", sensor_classes: ["temperature", "power"] },
        narrowHass(hass),
      ),
    ).toBe("21 °C · 2 kW");
    delete hass.states["sensor.b"];
    hass.config.unit_system.temperature = "°F";
    expect(
      sensorSummary(
        { area: "kitchen", sensor_classes: ["temperature"] },
        narrowHass(hass),
      ),
    ).toBe("68 °F");
  });

  it("formats a designated entity itself when the state formatter fails", () => {
    const hass = makeHass([sensor("remote", "19.5")]);
    hass.areas.kitchen!.temperature_entity_id = "sensor.remote";
    hass.formatEntityState.mockImplementation(() => {
      throw new Error("frontend error");
    });
    expect(
      sensorSummary(
        { area: "kitchen", sensor_classes: ["temperature"] },
        narrowHass(hass),
      ),
    ).toBe("19.5 °C");
  });

  it("uses a designated entity without filtering or aggregation fallback", () => {
    const hass = makeHass([
      sensor("backup", "21"),
      sensor("remote", "19", "temperature", "°F", { area: "bedroom" }),
    ]);
    hass.areas.kitchen!.temperature_entity_id = "sensor.remote";
    expect(
      sensorSummary(
        {
          area: "kitchen",
          sensor_classes: ["temperature"],
          exclude_entities: ["sensor.remote"],
        },
        narrowHass(hass),
      ),
    ).toBe("formatted 19");
    expect(hass.formatEntityState).toHaveBeenCalledWith(
      hass.states["sensor.remote"],
    );
    hass.states["sensor.remote"] = { state: "unavailable", attributes: {} };
    expect(
      sensorSummary(
        { area: "kitchen", sensor_classes: ["temperature"] },
        narrowHass(hass),
      ),
    ).toBeUndefined();
  });

  it("filters registry membership, hidden entities, categories, and exclusions for selection and suggestions", () => {
    const hass = makeHass([
      sensor("direct", "20", "temperature", "°C", {
        area: "kitchen",
        device: "other",
        deviceArea: "bedroom",
      }),
      sensor("inherited", "30", "temperature", "°C", {
        area: null,
        device: "kitchen_device",
        deviceArea: "kitchen",
      }),
      sensor("hidden", "99", "temperature", "°C", { hidden: true }),
      sensor("diagnostic", "99", "temperature", "°C", {
        category: "diagnostic",
      }),
      sensor("config", "99", "temperature", "°C", { category: "config" }),
      sensor("unregistered", "99", "temperature", "°C", { registered: false }),
      sensor("outside", "99", "temperature", "°C", { area: "bedroom" }),
      sensor("light", "7", "illuminance", "lx"),
    ]);
    const selected = areaEntities(narrowHass(hass), "kitchen", [
      "sensor.direct",
    ]);
    expect(selected.map((entry) => entry.entityId).sort()).toEqual([
      "sensor.inherited",
      "sensor.light",
    ]);
    expect(
      sensorSummary(
        {
          area: "kitchen",
          sensor_classes: ["temperature"],
          exclude_entities: ["sensor.direct"],
        },
        narrowHass(hass),
      ),
    ).toBe("30 °C");
    expect(
      sensorClassSuggestions(
        narrowHass(hass),
        "kitchen",
        [],
        ["temperature", "humidity", "illuminance"],
        ["custom_class"],
      ),
    ).toEqual(["temperature", "humidity", "custom_class", "illuminance"]);
    expect(
      sensorClassSuggestions(
        narrowHass(hass),
        "kitchen",
        ["sensor.light"],
        ["illuminance"],
        [],
      ),
    ).toEqual(["temperature", "humidity"]);
  });

  it("uses the Home Assistant number preference and omits non-finite aggregates", () => {
    const hass = makeHass([sensor("a", "1234.5", "power", "W")]);
    expect(
      sensorSummary(
        { area: "kitchen", sensor_classes: ["power"] },
        narrowHass(hass),
      ),
    ).toBe("1,234.5 W");
    hass.locale.number_format = "decimal_comma";
    expect(
      sensorSummary(
        { area: "kitchen", sensor_classes: ["power"] },
        narrowHass(hass),
      ),
    ).toBe("1.234,5 W");
    hass.states["sensor.a"] = {
      state: "1e308",
      attributes: { device_class: "power", unit_of_measurement: "W" },
    };
    hass.entities["sensor.b"] = hass.entities["sensor.a"];
    hass.states["sensor.b"] = hass.states["sensor.a"];
    expect(
      sensorSummary(
        { area: "kitchen", sensor_classes: ["power"] },
        narrowHass(hass),
      ),
    ).toBeUndefined();
  });

  it("updates the compact row without changing configured feature sizing", async () => {
    const card = new AreaHubCard();
    document.body.append(card);
    card.setConfig({
      area: "kitchen",
      sensor_classes: ["temperature"],
      features_position: "inline",
      features: [{ type: "area-controls" }],
    });
    const hass = makeHass([sensor("a", "20")]);
    card.hass = hass;
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".secondary")?.textContent).toBe(
      "20 °C",
    );
    expect(
      card.shadowRoot?.querySelector(".secondary")?.getAttribute("title"),
    ).toBe("20 °C");
    expect(card.getGridOptions()).toEqual({
      columns: 12,
      min_columns: 12,
      rows: 1,
      min_rows: 1,
    });
    card.hass = makeHass([sensor("a", "22")]);
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".secondary")?.textContent).toBe(
      "22 °C",
    );
    card.hass = makeHass([]);
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".secondary")).toBeNull();
    card.remove();
  });
});
