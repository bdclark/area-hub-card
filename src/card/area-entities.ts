import type { Hass } from "../shared/hass";
import { isRecord } from "../shared/is-record";

export interface AreaEntity {
  entityId: string;
  domain: string;
  entry: Record<string, unknown>;
  state: Record<string, unknown>;
  attributes: Record<string, unknown>;
}

export function areaEntities(
  hass: Hass | undefined,
  areaId: string,
  excludeEntities: readonly string[] = [],
): AreaEntity[] {
  if (!hass) return [];
  const devices = hass.devices;
  const excluded = new Set(excludeEntities);
  const result: AreaEntity[] = [];

  for (const [entityId, entry] of Object.entries(hass.entities)) {
    const state = hass.states[entityId];
    if (!isRecord(entry) || !isRecord(state) || excluded.has(entityId))
      continue;
    if (
      entry.hidden_by ||
      entry.entity_category === "config" ||
      entry.entity_category === "diagnostic"
    )
      continue;

    const device =
      typeof entry.device_id === "string"
        ? devices[entry.device_id]
        : undefined;
    const effectiveArea =
      entry.area_id || (isRecord(device) ? device.area_id : undefined);
    if (effectiveArea !== areaId) continue;

    result.push({
      entityId,
      domain: entityId.split(".", 1)[0] ?? "",
      entry,
      state,
      attributes: isRecord(state.attributes) ? state.attributes : {},
    });
  }
  return result;
}

export function sensorClassSuggestions(
  hass: Hass | undefined,
  areaId: string,
  excludeEntities: readonly string[],
  numericClasses: readonly string[] | undefined,
  selected: readonly string[],
  eligible?: readonly AreaEntity[],
): string[] {
  const candidates = (eligible ?? areaEntities(hass, areaId, excludeEntities))
    .filter((entity) => entity.domain === "sensor")
    .map((entity) => entity.attributes.device_class)
    .filter(
      (value): value is string =>
        typeof value === "string" && (numericClasses?.includes(value) ?? false),
    );
  return [...new Set(["temperature", "humidity", ...selected, ...candidates])];
}
