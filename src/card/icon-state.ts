import { areaEntities, AreaEntity } from "./area-entities";
import { AreaHubConfig } from "./config";
import { isRecord } from "../shared/is-record";

export function iconActive(
  config: AreaHubConfig,
  hass: unknown,
  labelIds?: ReadonlySet<string>,
  eligible?: readonly AreaEntity[],
): boolean {
  const source = config.icon_state_source ?? "area_lighting";
  if (source === "none") return false;
  if (source === "entity") {
    if (!isRecord(hass) || !isRecord(hass.states)) return false;
    const state = hass.states[config.icon_state_entity ?? ""];
    return isRecord(state) && state.state === "on";
  }

  const label = config.light_switch_label;
  const labelAvailable = label && labelIds?.has(label);
  return (
    eligible ?? areaEntities(hass, config.area, config.exclude_entities ?? [])
  ).some(
    ({ domain, state, entry }) =>
      state.state === "on" &&
      (domain === "light" ||
        (domain === "switch" &&
          labelAvailable &&
          Array.isArray(entry.labels) &&
          entry.labels.includes(label))),
  );
}

export function iconReferenceWarnings(
  config: AreaHubConfig,
  hass: unknown,
  labelIds?: ReadonlySet<string>,
): string[] {
  if (!isRecord(hass)) return [];
  if (config.icon_state_source === "entity") {
    if (!isRecord(hass.states)) return [];
    return config.icon_state_entity &&
      !isRecord(hass.states[config.icon_state_entity])
      ? [
          `icon_state_entity: ${config.icon_state_entity} has no current state; select an available entity`,
        ]
      : [];
  }
  if (
    (config.icon_state_source ?? "area_lighting") === "area_lighting" &&
    config.light_switch_label &&
    labelIds &&
    !labelIds.has(config.light_switch_label)
  ) {
    return [
      `light_switch_label: ${config.light_switch_label} was not found; select an existing label`,
    ];
  }
  return [];
}
