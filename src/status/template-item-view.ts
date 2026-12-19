import { conditionsMet } from "./conditions";
import { type StatusHass, entityStateOf, formatName } from "./hass";
import {
  defaultTemplateIcon,
  defaultTemplateName,
  notFoundIcon,
  unavailableChipText,
} from "./identity";
import type { ItemView } from "./item-view";
import type { Problem } from "./problems";
import { resolveTap } from "./tap-action";
import {
  renderActive,
  renderColor,
  renderIcon,
  renderName,
  renderText,
} from "./template-fields";
import type { TemplateItemConfig } from "./template-item-config";

/**
 * Resolve a template item's view. Each field renders on its own with its own
 * fallback, so one failing template never costs the item its other fields.
 * Template items have no availability behavior: the `entity` supplies the
 * variable and the defaults, never a `?` marker or neutral styling.
 */
export function resolveTemplateItem(
  item: TemplateItemConfig,
  hass: StatusHass,
  rawHass: unknown,
): { view: ItemView; visible: boolean } {
  const base = `items[${item.index}]`;
  const problems: Problem[] = [...item.problems];
  const { entityId } = item;
  const state = entityId ? entityStateOf(hass, entityId) : undefined;
  if (entityId && !state)
    problems.push({
      level: "warning",
      path: `${base}.entity`,
      message: "Entity not found",
    });

  const context = entityId ? { entity: entityId } : {};
  const icon = renderIcon(rawHass, item.icon, context, `${base}.icon`);
  const name = renderName(rawHass, item.name, context, `${base}.name`);
  const color = renderColor(rawHass, item.color, context, `${base}.color`);
  const text = renderText(rawHass, item.text, context, `${base}.text`);
  const active = renderActive(rawHass, item.active, context, `${base}.active`);
  for (const rendered of [icon, name, color, text, active])
    if (rendered.problem) problems.push(rendered.problem);

  const tap = resolveTap(item.tap, entityId, hass, `${base}.tap_action`);
  problems.push(...tap.problems);

  const rule = active.value;
  const appearance = rule ? (rule.active ? "active" : "inactive") : "plain";
  const defaultName = state
    ? formatName(hass, state, undefined)
    : (entityId ?? defaultTemplateName);
  const displayName = name.value ?? defaultName;
  // The icon comes from the entity only when nothing else supplies one; an
  // explicit or rendered icon wins, even over the not-found icon.
  const entityIcon = !icon.value && state !== undefined;
  const label = [
    displayName,
    item.chip ? text.value : undefined,
    rule ? (rule.active ? "Active" : "Inactive") : undefined,
  ]
    .filter((part) => part)
    .join(", ");

  const view: ItemView = {
    index: item.index,
    entityId,
    appearance,
    chipText: item.chip ? (text.value ?? unavailableChipText) : undefined,
    marker: false,
    icon: entityIcon
      ? undefined
      : (icon.value ?? (entityId ? notFoundIcon : defaultTemplateIcon)),
    iconState: entityIcon ? state : undefined,
    iconEntry: entityIcon && entityId ? hass.entities[entityId] : undefined,
    // Neutral appearances ignore `color`, as for entity items.
    color:
      appearance === "active" || appearance === "plain"
        ? color.value
        : undefined,
    label,
    tap: tap.dispatch,
    problems,
  };

  // Like entity items, only a confirmed inactive item hides: an unusable
  // `active` value keeps the item visible beside its warning.
  const hiddenInactive =
    item.hideWhenInactive && rule?.valid === true && !rule.active;
  return {
    view,
    visible:
      !hiddenInactive &&
      conditionsMet(item.visibility, (id) => entityStateOf(hass, id)),
  };
}
