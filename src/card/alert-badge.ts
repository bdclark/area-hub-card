import { areaEntities, AreaEntity } from "./area-entities";
import { AreaHubConfig } from "./config";
import {
  type Hass,
  areaNameOf,
  entityStateOf,
  formatterText,
  nonblankText,
} from "../shared/hass";

export function selectAlert(
  config: AreaHubConfig,
  hass: Hass | undefined,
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
  hass: Hass | undefined,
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
  hass: Hass | undefined,
  alert: AreaEntity,
): string {
  const state = hass && entityStateOf(hass, alert.entityId);
  const areaName = (hass && areaNameOf(hass, config.area)) ?? config.area;
  const entityName =
    (state && formatterText(() => hass?.formatEntityName?.(state))) ??
    nonblankText(alert.attributes.friendly_name) ??
    nonblankText(alert.entry.name) ??
    alert.entityId;
  const stateName =
    (state && formatterText(() => hass?.formatEntityState?.(state))) ??
    "Active";
  return `${areaName}, ${entityName}, ${stateName}`;
}
