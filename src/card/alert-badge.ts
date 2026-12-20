import { areaEntities, AreaEntity } from "./area-entities";
import { AreaHubConfig } from "./config";
import { isRecord } from "../shared/is-record";

export function selectAlert(
  config: AreaHubConfig,
  hass: unknown,
  entities?: readonly AreaEntity[],
): AreaEntity | undefined {
  const classes = config.alert_classes ?? [];
  if (!classes.length) return undefined;
  const eligible = (
    entities ?? areaEntities(hass, config.area, config.exclude_entities ?? [])
  )
    .filter(
      ({ domain, state }) => domain === "binary_sensor" && state.state === "on",
    )
    .sort((a, b) =>
      a.entityId < b.entityId ? -1 : a.entityId > b.entityId ? 1 : 0,
    );
  for (const deviceClass of classes) {
    const selected = eligible.find(
      ({ attributes }) => attributes.device_class === deviceClass,
    );
    if (selected) return selected;
  }
  return undefined;
}

export function alertClassSuggestions(
  hass: unknown,
  areaId: string,
  excludeEntities: readonly string[],
  selected: readonly string[],
  eligible?: readonly AreaEntity[],
): string[] {
  const candidates = (eligible ?? areaEntities(hass, areaId, excludeEntities))
    .filter(({ domain }) => domain === "binary_sensor")
    .map(({ attributes }) => attributes.device_class)
    .filter((value): value is string => typeof value === "string");
  return [...new Set([...selected, ...candidates])];
}

export function alertDescription(
  config: AreaHubConfig,
  hass: unknown,
  alert: AreaEntity,
): string {
  const area =
    isRecord(hass) && isRecord(hass.areas)
      ? hass.areas[config.area]
      : undefined;
  const areaName =
    isRecord(area) && typeof area.name === "string" ? area.name : config.area;
  const entityName =
    isRecord(hass) && typeof hass.formatEntityName === "function"
      ? String(hass.formatEntityName(alert.state))
      : typeof alert.attributes.friendly_name === "string"
        ? alert.attributes.friendly_name
        : typeof alert.entry.name === "string"
          ? alert.entry.name
          : alert.entityId;
  const stateName =
    isRecord(hass) && typeof hass.formatEntityState === "function"
      ? String(hass.formatEntityState(alert.state))
      : "Active";
  return `${areaName}, ${entityName}, ${stateName}`;
}
