import { isItemVisible } from "../common-fields";
import { type StatusHass, entityStateOf } from "../hass";
import { templateIdentity, unavailableChipText } from "../identity";
import type { Resolved } from "../item-view";
import { type Problem, warning } from "../problems";
import { resolveTap } from "../tap-action";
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
): Resolved {
  const base = `items[${item.index}]`;
  const problems: Problem[] = [...item.problems];
  const { entityId } = item;
  const identity = templateIdentity(hass, entityId);
  if (identity.source === "not-found")
    problems.push(warning(`${base}.entity`, "Entity not found"));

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
  const displayName = name.value ?? identity.name;
  const label = [
    displayName,
    item.chip ? text.value : undefined,
    rule ? (rule.active ? "Active" : "Inactive") : undefined,
  ]
    .filter((part) => part)
    .join(", ");

  const view: Resolved["view"] = {
    index: item.index,
    entityId,
    appearance,
    chipText: item.chip ? (text.value ?? unavailableChipText) : undefined,
    marker: false,
    // An explicit or rendered icon wins, even over the not-found icon; the
    // entity supplies one only when nothing else does.
    ...(icon.value
      ? { icon: icon.value, iconState: undefined, iconEntry: undefined }
      : identity.source === "entity"
        ? {
            icon: undefined,
            iconState: identity.state,
            iconEntry: hass.entities[identity.entityId],
          }
        : { icon: identity.icon, iconState: undefined, iconEntry: undefined }),
    // Neutral appearances ignore `color`, as for entity items.
    color:
      appearance === "active" || appearance === "plain"
        ? color.value
        : undefined,
    name: displayName,
    label,
    tap: tap.dispatch,
    problems,
  };

  // Like entity items, only a confirmed inactive item hides: an unusable
  // `active` value keeps the item visible beside its warning.
  const confirmedInactive = rule?.valid === true && !rule.active;
  return {
    view,
    visible: isItemVisible(item, confirmedInactive, (id) =>
      entityStateOf(hass, id),
    ),
  };
}
