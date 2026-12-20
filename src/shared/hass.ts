import { isRecord } from "./is-record";

/** The slice of a Home Assistant state object the card and feature read. */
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
 * Home Assistant state, registries and formatters arrive as untyped input.
 * Narrow them here so the rest of the code never touches `unknown`.
 */
export interface Hass {
  states: Record<string, unknown>;
  /**
   * Undefined until Home Assistant has loaded the area registry, which can
   * arrive after the first `hass` object, so an area that is not there yet
   * reads as pending rather than missing.
   */
  areas: Record<string, unknown> | undefined;
  entities: Record<string, unknown>;
  devices: Record<string, unknown>;
  /** `hass.config.unit_system`: preferred units by measurement. */
  unitSystem: Record<string, unknown>;
  /** Passed through as is; formatters narrow the fields they read. */
  locale: unknown;
  formatEntityName:
    ((state: EntityState, parts?: NamePart[]) => unknown) | undefined;
  /**
   * The optional second argument formats a state other than the entity's
   * current one, as Home Assistant's own state picker does.
   */
  formatEntityState:
    ((state: EntityState, value?: string) => unknown) | undefined;
  /** Home Assistant's translation lookup; read results with `formatterText`. */
  localize: ((key: string) => unknown) | undefined;
}

/** Returns undefined until Home Assistant has loaded `hass.states`. */
export function narrowHass(value: unknown): Hass | undefined {
  if (!isRecord(value) || !isRecord(value.states)) return undefined;
  const fn = (name: string) =>
    typeof value[name] === "function"
      ? (value[name] as (...args: unknown[]) => unknown).bind(value)
      : undefined;
  const config = isRecord(value.config) ? value.config : {};
  return {
    states: value.states,
    areas: isRecord(value.areas) ? value.areas : undefined,
    entities: isRecord(value.entities) ? value.entities : {},
    devices: isRecord(value.devices) ? value.devices : {},
    unitSystem: isRecord(config.unit_system) ? config.unit_system : {},
    locale: value.locale,
    formatEntityName: fn("formatEntityName") as Hass["formatEntityName"],
    formatEntityState: fn("formatEntityState") as Hass["formatEntityState"],
    localize: fn("localize") as Hass["localize"],
  };
}

/** The state object for an entity, by reference, or undefined if it has none. */
export function entityStateOf(
  hass: Hass,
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
export function areaNameOf(hass: Hass, areaId: string): string | undefined {
  return nonblankText(areaOf(hass, areaId)?.name);
}

/** The value when it is a string with visible text. */
export function nonblankText(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value : undefined;
}

/** The area's registry entry, or undefined when it has none. */
export function areaOf(
  hass: Hass,
  areaId: string,
): Record<string, unknown> | undefined {
  const area = hass.areas?.[areaId];
  return isRecord(area) ? area : undefined;
}

/**
 * The text a Home Assistant formatter returns, or undefined when it is
 * missing, throws, or returns anything but nonblank text, so each caller can
 * fall back to text of its own.
 */
export function formatterText(format: () => unknown): string | undefined {
  try {
    return nonblankText(format());
  } catch {
    return undefined;
  }
}

/**
 * Home Assistant's default entity name (device name then entity name) or, with
 * name parts, the formatted parts. A formatter that is missing or throws falls
 * back to the friendly name, the entity registry name and then the entity ID,
 * so a label always exists.
 */
export function formatName(
  hass: Hass,
  state: EntityState,
  parts: NamePart[] | undefined,
): string {
  return (
    formatterText(() =>
      parts
        ? hass.formatEntityName?.(state, parts)
        : hass.formatEntityName?.(state),
    ) ??
    nonblankText(state.attributes.friendly_name) ??
    registryNameOf(hass, state.entity_id) ??
    state.entity_id
  );
}

function registryNameOf(hass: Hass, entityId: string): string | undefined {
  const entry = hass.entities[entityId];
  return isRecord(entry) ? nonblankText(entry.name) : undefined;
}

/** Home Assistant's localized, unit-aware state text. */
export function formatState(hass: Hass, state: EntityState): string {
  return formatterText(() => hass.formatEntityState?.(state)) ?? state.state;
}
