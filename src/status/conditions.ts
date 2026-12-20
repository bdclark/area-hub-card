import { isValidEntityId } from "../shared/entity-id";
import { type EntityState } from "../shared/hass";

/**
 * A visibility condition after validation. Only usable conditions exist as
 * values here; unusable ones were skipped, with a warning, by the parser.
 */
export type Condition =
  | {
      kind: "state";
      entity: string;
      attribute: string | undefined;
      /** The comparison list, and whether it is negated (`state_not`). */
      states: readonly string[];
      negate: boolean;
    }
  | {
      kind: "numeric_state";
      entity: string;
      attribute: string | undefined;
      /** Undefined when the bound is absent. */
      above: Bound | undefined;
      below: Bound | undefined;
    }
  | { kind: "and" | "or" | "not"; children: Condition[] };

/** A numeric bound: a literal value or another entity's state. */
export type Bound =
  { kind: "value"; value: unknown } | { kind: "entity"; entityId: string };

export type StateLookup = (entityId: string) => EntityState | undefined;

const unknownState = "unknown";

/** The compared text: a missing entity, or a missing or null attribute, reads as `unknown`. */
function comparedText(
  state: EntityState | undefined,
  attribute: string | undefined,
): string {
  if (!state) return unknownState;
  if (attribute === undefined) return state.state;
  const value = state.attributes[attribute];
  if (value === undefined || value === null) return unknownState;
  // Home Assistant compares `String(value)`, so an array reads "1,2".
  return String(value);
}

/** The value `numeric_state` converts; undefined when there is nothing to convert. */
function numericSource(
  state: EntityState | undefined,
  attribute: string | undefined,
): unknown {
  if (!state) return undefined;
  return attribute === undefined ? state.state : state.attributes[attribute];
}

/**
 * Resolve a bound to a number. A bound that converts to NaN is `undefined`:
 * Home Assistant ignores it. A string shaped like an entity ID with no state
 * is read as plain text, so "1.5" is a number and "sensor.gone" is ignored.
 */
function boundValue(
  bound: Bound | undefined,
  lookup: StateLookup,
): number | undefined {
  if (!bound) return undefined;
  const raw =
    bound.kind === "entity"
      ? (lookup(bound.entityId)?.state ?? bound.entityId)
      : bound.value;
  if (typeof raw !== "string" && typeof raw !== "number") return undefined;
  const value = Number(raw);
  return Number.isNaN(value) ? undefined : value;
}

/**
 * Whether a string bound names an entity rather than a number, as Home
 * Assistant reads it. A literal that can never be a number, such as `true`,
 * `"20°C"`, or `"sensor.temp-1"` (not a valid entity ID), is no bound: Home
 * Assistant would ignore it silently, so the parser warns instead. An entity
 * bound is kept even if its state is not a number, since that can change.
 */
export function classifyBound(raw: unknown): Bound | undefined {
  if (typeof raw === "string" && isValidEntityId(raw))
    return { kind: "entity", entityId: raw };
  if (typeof raw !== "number" && typeof raw !== "string") return undefined;
  return Number.isNaN(Number(raw)) ? undefined : { kind: "value", value: raw };
}

/** Evaluate one validated condition against the current states. */
export function evaluateCondition(
  condition: Condition,
  lookup: StateLookup,
): boolean {
  switch (condition.kind) {
    case "state": {
      const text = comparedText(lookup(condition.entity), condition.attribute);
      return condition.states.includes(text) !== condition.negate;
    }
    case "numeric_state": {
      const source = numericSource(
        lookup(condition.entity),
        condition.attribute,
      );
      // A missing entity or attribute is not a number; `""` and null are 0.
      if (source === undefined) return false;
      const value = Number(source);
      if (Number.isNaN(value)) return false;
      const above = boundValue(condition.above, lookup);
      const below = boundValue(condition.below, lookup);
      return (
        (above === undefined || value > above) &&
        (below === undefined || value < below)
      );
    }
    case "and":
      return condition.children.every((c) => evaluateCondition(c, lookup));
    case "or":
      return condition.children.some((c) => evaluateCondition(c, lookup));
    case "not":
      return !condition.children.every((c) => evaluateCondition(c, lookup));
  }
}

/** Visible when every remaining top-level condition is met, and when none remain. */
export function conditionsMet(
  conditions: readonly Condition[],
  lookup: StateLookup,
): boolean {
  return conditions.every((c) => evaluateCondition(c, lookup));
}
