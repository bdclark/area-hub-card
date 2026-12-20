import { areaEntities, AreaEntity } from "./area-entities";
import { AreaHubConfig } from "./config";
import {
  type Hass,
  areaOf,
  entityStateOf,
  formatterText,
} from "../shared/hass";
import { formatSensorValue } from "./sensor-format";

const NUMBER_RE = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
const SUM_CLASSES = new Set([
  "power",
  "apparent_power",
  "reactive_power",
  "energy",
  "reactive_energy",
  "current",
  "gas",
  "monetary",
  "volume",
  "water",
]);
const UNIT_FIELDS: Record<string, string> = {
  temperature: "temperature",
  pressure: "pressure",
  wind_speed: "wind_speed",
  distance: "length",
  weight: "mass",
  volume: "volume",
  precipitation: "accumulated_precipitation",
};

interface Reading {
  entityId: string;
  deviceId: string | undefined;
  value: number;
  unit: string;
}

export function parseReading(value: unknown): number | undefined {
  if (typeof value === "number")
    return Number.isFinite(value) ? value : undefined;
  if (typeof value !== "string" || !NUMBER_RE.test(value.trim()))
    return undefined;
  const parsed = Number(value.trim());
  return Number.isFinite(parsed) ? parsed : undefined;
}

function deviceId(entity: AreaEntity): string | undefined {
  return typeof entity.entry.device_id === "string"
    ? entity.entry.device_id
    : undefined;
}

function sensorReadings(
  entities: readonly AreaEntity[],
  sensorClass: string,
): Reading[] {
  return entities.flatMap((entity) => {
    if (
      entity.domain !== "sensor" ||
      entity.attributes.device_class !== sensorClass
    )
      return [];
    const value = parseReading(entity.state.state);
    if (value === undefined) return [];
    return [
      {
        entityId: entity.entityId,
        deviceId: deviceId(entity),
        value,
        unit:
          typeof entity.attributes.unit_of_measurement === "string"
            ? entity.attributes.unit_of_measurement
            : "",
      },
    ];
  });
}

function attributeReadings(
  entities: readonly AreaEntity[],
  sensorClass: string,
  sensorDevices: Set<string>,
  temperatureUnit: string,
): Reading[] {
  const sources =
    sensorClass === "temperature"
      ? [
          {
            domain: "climate",
            attribute: "current_temperature",
            unit: temperatureUnit,
          },
        ]
      : sensorClass === "humidity"
        ? [
            { domain: "climate", attribute: "current_humidity", unit: "%" },
            { domain: "humidifier", attribute: "current_humidity", unit: "%" },
          ]
        : [];
  return entities.flatMap((entity) => {
    const source = sources.find(
      (candidate) => candidate.domain === entity.domain,
    );
    if (
      !source ||
      entity.state.state === "unknown" ||
      entity.state.state === "unavailable"
    )
      return [];
    const registeredDevice = deviceId(entity);
    if (registeredDevice && sensorDevices.has(registeredDevice)) return [];
    const value = parseReading(entity.attributes[source.attribute]);
    if (value === undefined) return [];
    return [
      {
        entityId: entity.entityId,
        deviceId: registeredDevice,
        value,
        unit: source.unit,
      },
    ];
  });
}

function selectedGroup(readings: Reading[], preferredUnit: unknown): Reading[] {
  const groups = new Map<string, Reading[]>();
  for (const reading of readings) {
    const group = groups.get(reading.unit) ?? [];
    group.push(reading);
    groups.set(reading.unit, group);
  }
  const ordered = [...groups.entries()].sort(([unitA, a], [unitB, b]) => {
    if (a.length !== b.length) return b.length - a.length;
    if (unitA === preferredUnit && unitB !== preferredUnit) return -1;
    if (unitB === preferredUnit && unitA !== preferredUnit) return 1;
    const firstA = a.map((item) => item.entityId).sort()[0] ?? "";
    const firstB = b.map((item) => item.entityId).sort()[0] ?? "";
    return firstA < firstB ? -1 : firstA > firstB ? 1 : 0;
  });
  return ordered[0]?.[1] ?? [];
}

function aggregate(
  readings: Reading[],
  sensorClass: string,
): number | undefined {
  if (!readings.length) return undefined;
  let result: number;
  if (SUM_CLASSES.has(sensorClass)) {
    result = readings.reduce((total, reading) => total + reading.value, 0);
  } else {
    const values = readings
      .map((reading) => reading.value)
      .sort((a, b) => a - b);
    const middle = Math.floor(values.length / 2);
    result =
      values.length % 2
        ? values[middle]!
        : values[middle - 1]! / 2 + values[middle]! / 2;
  }
  return Number.isFinite(result) ? result : undefined;
}

export function sensorSummary(
  config: AreaHubConfig,
  hass: Hass | undefined,
  eligible?: readonly AreaEntity[],
): string | undefined {
  if (!hass) return undefined;
  const area = areaOf(hass, config.area);
  if (!area) return undefined;
  const entities =
    eligible ?? areaEntities(hass, config.area, config.exclude_entities ?? []);
  const unitSystem = hass.unitSystem;
  const classes = config.sensor_classes ?? ["temperature", "humidity"];
  const results = classes
    .map((sensorClass) => {
      const designatedId =
        sensorClass === "temperature"
          ? area.temperature_entity_id
          : sensorClass === "humidity"
            ? area.humidity_entity_id
            : undefined;
      if (typeof designatedId === "string" && designatedId) {
        const designated = entityStateOf(hass, designatedId);
        const reading = designated && parseReading(designated.state);
        if (!designated || reading === undefined) return undefined;
        const unit = designated.attributes.unit_of_measurement;
        return (
          formatterText(() => hass.formatEntityState?.(designated)) ??
          formatSensorValue(
            reading,
            typeof unit === "string" ? unit : "",
            hass.locale,
          )
        );
      }

      const sensors = sensorReadings(entities, sensorClass);
      const sensorDevices = new Set(
        sensors.flatMap((reading) =>
          reading.deviceId ? [reading.deviceId] : [],
        ),
      );
      const temperatureUnit =
        typeof unitSystem.temperature === "string"
          ? unitSystem.temperature
          : "";
      const readings = [
        ...sensors,
        ...attributeReadings(
          entities,
          sensorClass,
          sensorDevices,
          temperatureUnit,
        ),
      ];
      const preferredUnit = unitSystem[UNIT_FIELDS[sensorClass] ?? ""];
      const group = selectedGroup(readings, preferredUnit);
      const value = aggregate(group, sensorClass);
      return value === undefined
        ? undefined
        : formatSensorValue(value, group[0]?.unit ?? "", hass.locale);
    })
    .filter(
      (result): result is string =>
        typeof result === "string" && result.length > 0,
    );
  return results.length ? results.join(" · ") : undefined;
}
