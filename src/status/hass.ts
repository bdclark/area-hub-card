import { isRecord } from "../shared/is-record";

/** The slice of a Home Assistant state object the feature reads. */
export interface EntityState {
  entity_id: string;
  state: string;
  attributes: Record<string, unknown>;
}

/** Home Assistant's name parts, as the Tile card's `name` accepts them. */
export type NamePart =
  | { type: "entity" | "device" | "area" | "floor" }
  | { type: "text"; text: string };

/**
 * Home Assistant state and formatters arrive as untyped input. Narrow them here
 * so the rest of the feature never touches `unknown`.
 */
export interface StatusHass {
  states: Record<string, unknown>;
  areas: Record<string, unknown>;
  entities: Record<string, unknown>;
  formatEntityName:
    ((state: EntityState, parts?: NamePart[]) => unknown) | undefined;
  /**
   * The optional second argument formats a state other than the entity's
   * current one, as Home Assistant's own state picker does.
   */
  formatEntityState:
    ((state: EntityState, value?: string) => unknown) | undefined;
}

/** Returns undefined until Home Assistant has loaded `hass.states`. */
export function narrowHass(value: unknown): StatusHass | undefined {
  if (!isRecord(value) || !isRecord(value.states)) return undefined;
  const fn = (name: string) =>
    typeof value[name] === "function"
      ? (value[name] as (...args: unknown[]) => unknown).bind(value)
      : undefined;
  return {
    states: value.states,
    areas: isRecord(value.areas) ? value.areas : {},
    entities: isRecord(value.entities) ? value.entities : {},
    formatEntityName: fn("formatEntityName") as StatusHass["formatEntityName"],
    formatEntityState: fn(
      "formatEntityState",
    ) as StatusHass["formatEntityState"],
  };
}

/** The state object for an entity, by reference, or undefined if it has none. */
export function entityStateOf(
  hass: StatusHass,
  entityId: string,
): EntityState | undefined {
  const state = hass.states[entityId];
  if (
    !isRecord(state) ||
    typeof state.state !== "string" ||
    !isRecord(state.attributes)
  )
    return undefined;
  return state as unknown as EntityState;
}

/** The area's name, or undefined when the registry has no usable name for it. */
export function areaNameOf(
  hass: StatusHass,
  areaId: string,
): string | undefined {
  const area = hass.areas[areaId];
  return isRecord(area) && typeof area.name === "string" && area.name
    ? area.name
    : undefined;
}

function text(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value : undefined;
}

/**
 * Home Assistant's default entity name (device name then entity name) or, with
 * name parts, the formatted parts. A formatter that is missing or throws falls
 * back to the friendly name and then the entity ID, so a label always exists.
 */
export function formatName(
  hass: StatusHass,
  state: EntityState,
  parts: NamePart[] | undefined,
): string {
  try {
    const formatted = text(
      parts
        ? hass.formatEntityName?.(state, parts)
        : hass.formatEntityName?.(state),
    );
    if (formatted) return formatted;
  } catch {
    // Fall through to the attribute and entity ID.
  }
  return text(state.attributes.friendly_name) ?? state.entity_id;
}

/** Home Assistant's localized, unit-aware state text. */
export function formatState(hass: StatusHass, state: EntityState): string {
  try {
    const formatted = text(hass.formatEntityState?.(state));
    if (formatted) return formatted;
  } catch {
    // Use the raw state below.
  }
  return state.state;
}
