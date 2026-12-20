import { effectiveActiveStates, entityAppearance } from "../appearance";
import { isItemVisible } from "../common-fields";
import type { EntityItemConfig } from "../config";
import {
  type EntityState,
  type StatusHass,
  entityStateOf,
  formatName,
  formatState,
} from "../hass";
import { notFoundIcon, unavailableChipText } from "../identity";
import type { Resolved } from "../item-view";
import { warning } from "../problems";
import { resolveTap } from "../tap-action";

function buildEntityView(
  item: EntityItemConfig,
  hass: StatusHass,
  state: EntityState | undefined,
): Resolved["view"] {
  const activeStates = effectiveActiveStates(item.entityId, item.activeStates);
  const appearance = entityAppearance(state, activeStates);
  const problems = [...item.problems];
  const tap = resolveTap(
    item.tap,
    item.entityId,
    hass,
    `items[${item.index}].tap_action`,
  );
  problems.push(...tap.problems);

  if (!state) {
    problems.push(warning(`items[${item.index}].entity`, "Entity not found"));
    // Without a state object, name parts have nothing to format; only a text
    // name or the entity ID can identify the item.
    const name = item.name?.kind === "text" ? item.name.value : item.entityId;
    return {
      index: item.index,
      entityId: item.entityId,
      appearance,
      chipText: item.chip ? unavailableChipText : undefined,
      marker: !item.chip,
      icon: notFoundIcon,
      iconState: undefined,
      iconEntry: undefined,
      color: undefined,
      name,
      label: `${name}, Not found`,
      tap: tap.dispatch,
      problems,
    };
  }

  const name =
    item.name?.kind === "text"
      ? item.name.value
      : formatName(hass, state, item.name?.parts);
  const unavailable = appearance === "unavailable";
  const stateText = formatState(hass, state);
  return {
    index: item.index,
    entityId: item.entityId,
    appearance,
    // The label carries the reason; the visible chip text stays compact.
    chipText: item.chip
      ? unavailable
        ? unavailableChipText
        : stateText
      : undefined,
    marker: unavailable && !item.chip,
    icon: item.icon,
    iconState: item.icon ? undefined : state,
    iconEntry: item.icon ? undefined : hass.entities[item.entityId],
    // Neutral appearances ignore `color`: unavailable never takes it, and an
    // inactive rule item keeps its inactive look.
    color:
      appearance === "active" || appearance === "plain"
        ? item.color
        : undefined,
    name,
    label: stateText ? `${name}, ${stateText}` : name,
    tap: tap.dispatch,
    problems,
  };
}

/**
 * Both settings must allow the item. `hide_when_inactive` hides only a
 * confirmed inactive item: `unknown`, unavailable, and missing entities stay
 * visible so an offline or not-yet-reporting sensor is never silently hidden.
 */
export function resolveEntityItem(
  item: EntityItemConfig,
  hass: StatusHass,
): Resolved {
  const state = entityStateOf(hass, item.entityId);
  const view = buildEntityView(item, hass, state);
  const confirmedInactive =
    view.appearance === "inactive" && state?.state !== "unknown";
  return {
    view,
    visible: isItemVisible(item, confirmedInactive, (id) =>
      entityStateOf(hass, id),
    ),
  };
}
