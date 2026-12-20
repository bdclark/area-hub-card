import {
  type EntityState,
  type StatusHass,
  entityStateOf,
  formatName,
} from "./hass";

/** Not-found icon for an entity item, and for a template item's missing entity. */
export const notFoundIcon = "mdi:link-variant-off";

/** A template item with no usable `entity` has nothing to take an icon from. */
export const defaultTemplateIcon = "mdi:information-outline";

/** The label of a template item with neither `entity` nor `name`. */
export const defaultTemplateName = "Status";

/** Compact chip text for data that is unavailable, missing, or empty. */
export const unavailableChipText = "—";

/**
 * The icon and name a template item uses when its own `icon` or `name` is
 * unset or renders empty. The dashboard, the editor's previews, and its
 * helper text all describe this one result, so they cannot disagree.
 */
export type TemplateIdentity =
  /** The entity has a state: Home Assistant's icon for it, and its name. */
  | { source: "entity"; entityId: string; state: EntityState; name: string }
  /** A valid entity with no state: the not-found icon and the entity ID. */
  | { source: "not-found"; entityId: string; icon: string; name: string }
  /** No usable entity: the template item's own icon and name. */
  | { source: "none"; icon: string; name: string };

/**
 * Resolve a template item's automatic identity. Without `hass` no state can
 * be found, so an item with an entity reads as not found; callers that would
 * mislead by saying so before states load check `hass` themselves.
 */
export function templateIdentity(
  hass: StatusHass | undefined,
  entityId: string | undefined,
): TemplateIdentity {
  if (!entityId)
    return {
      source: "none",
      icon: defaultTemplateIcon,
      name: defaultTemplateName,
    };
  const state = hass ? entityStateOf(hass, entityId) : undefined;
  return hass && state
    ? {
        source: "entity",
        entityId,
        state,
        name: formatName(hass, state, undefined),
      }
    : { source: "not-found", entityId, icon: notFoundIcon, name: entityId };
}
