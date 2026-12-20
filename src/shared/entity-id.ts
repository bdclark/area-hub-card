/**
 * Home Assistant's own `isValidEntityId` rule (`^(\w+)\.(\w+)$`), identical in
 * every supported version. Shared so cards, features and the editor agree on
 * what counts as an entity ID.
 */
const entityIdPattern = /^(\w+)\.(\w+)$/;

export function isValidEntityId(value: unknown): value is string {
  return typeof value === "string" && entityIdPattern.test(value);
}
