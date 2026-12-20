import { isOnOffDomain } from "../appearance";
import {
  entityStateOf,
  formatState,
  type EntityState,
  type StatusHass,
} from "../hass";

/** One suggestion in the Active states list: the raw state and its label. */
export interface StateOption {
  value: string;
  label: string;
}

/**
 * The fixed states of domains that report them. Home Assistant's own picker
 * carries a longer table; these are the ones a status row is likely to watch.
 * Anything else is reachable by typing.
 */
const domainStates: Readonly<Record<string, readonly string[]>> = {
  alarm_control_panel: [
    "disarmed",
    "armed_home",
    "armed_away",
    "armed_night",
    "armed_vacation",
    "armed_custom_bypass",
    "arming",
    "pending",
    "disarming",
    "triggered",
  ],
  cover: ["open", "closed", "opening", "closing"],
  device_tracker: ["home", "not_home"],
  lock: [
    "locked",
    "unlocked",
    "locking",
    "unlocking",
    "jammed",
    "open",
    "opening",
  ],
  media_player: [
    "off",
    "on",
    "idle",
    "playing",
    "paused",
    "standby",
    "buffering",
  ],
  person: ["home", "not_home"],
  vacuum: ["cleaning", "docked", "idle", "paused", "returning", "error"],
  valve: ["open", "closed", "opening", "closing"],
};

/** The strings in a state attribute, or none when it is not a list of them. */
function listAttribute(state: EntityState, name: string): string[] {
  const value = state.attributes[name];
  return Array.isArray(value)
    ? value.filter((entry): entry is string => typeof entry === "string")
    : [];
}

/**
 * The states to suggest for an entity item's Active states. Home Assistant's
 * own state picker knows more per-domain lists than this; the editor accepts
 * typed values, so a state missing here is still reachable.
 *
 * Order: the on/off pair or the domain's fixed states, the states the entity
 * declares, its current state, then `unavailable` and `unknown`. Values already chosen are always
 * included so each shows as a chip, even one the entity no longer reports.
 * Labels are Home Assistant's own localized state text, so a device class
 * reads "Detected" and "Clear" while the saved value stays the raw state.
 */
export function activeStateOptions(
  hass: StatusHass | undefined,
  entityId: string,
  selected: readonly string[] = [],
): StateOption[] {
  const state = hass ? entityStateOf(hass, entityId) : undefined;
  const values = [
    ...(isOnOffDomain(entityId) ? ["on", "off"] : []),
    ...(domainStates[entityId.split(".")[0] ?? ""] ?? []),
    ...(state
      ? [
          ...listAttribute(state, "options"),
          // A climate entity's states are its HVAC modes.
          ...(entityId.startsWith("climate.")
            ? listAttribute(state, "hvac_modes")
            : []),
          state.state,
        ]
      : []),
    "unavailable",
    "unknown",
    ...selected,
  ];
  const currentLabel = hass && state ? formatState(hass, state) : undefined;
  return [...new Set(values)].map((value) => ({
    value,
    label: labelFor(hass, state, value, currentLabel),
  }));
}

function labelFor(
  hass: StatusHass | undefined,
  state: EntityState | undefined,
  value: string,
  currentLabel: string | undefined,
): string {
  if (!hass || !state) return value;
  try {
    const label = hass.formatEntityState?.(state, value);
    // A formatter that ignores the second argument answers with the current
    // state's text for every value; show the raw value instead of repeating it.
    if (
      typeof label === "string" &&
      label.trim() &&
      (value === state.state || label !== currentLabel)
    )
      return label;
  } catch {
    // Show the raw value below.
  }
  return value;
}
