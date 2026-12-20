import type { EntityState } from "../shared/hass";

/**
 * The closed list of domains whose entities default to `active_states: ["on"]`.
 * Other domains, even ones that report `on`, are plain unless configured,
 * because whether their states are good or an alert is the user's call.
 */
const onOffDomains: ReadonlySet<string> = new Set([
  "binary_sensor",
  "input_boolean",
  "switch",
  "light",
  "fan",
  "siren",
  "humidifier",
  "remote",
]);

/** Whether the entity ID's domain is one of the on/off domains. */
export function isOnOffDomain(entityId: string): boolean {
  return onOffDomains.has(entityId.split(".")[0] ?? "");
}

export type Appearance = "unavailable" | "active" | "inactive" | "plain";

/**
 * The states that make an entity item active, or undefined for a plain item.
 * The default depends on the configured entity ID's domain only, never on the
 * entity's current state or availability.
 */
export function effectiveActiveStates(
  entityId: string,
  configured: readonly string[] | undefined,
): readonly string[] | undefined {
  const rule = configured ?? (isOnOffDomain(entityId) ? ["on"] : undefined);
  return rule && rule.length > 0 ? rule : undefined;
}

/**
 * Decide an entity item's appearance state: unavailable or missing first, then
 * its active rule, then plain. `unknown` is an ordinary state for the rule.
 */
export function entityAppearance(
  state: Pick<EntityState, "state"> | undefined,
  activeStates: readonly string[] | undefined,
): Appearance {
  if (!state || state.state === "unavailable") return "unavailable";
  if (!activeStates) return "plain";
  return activeStates.includes(state.state) ? "active" : "inactive";
}
