import { isRecord } from "../shared/is-record";
import { isValidEntityId } from "../shared/entity-id";
import { type Condition, classifyBound } from "./conditions";
import { type Problem, warning } from "./problems";

/** A usable condition, or nothing when it was skipped (with a warning, if any). */
interface Parsed {
  condition?: Condition;
}

const present = (value: unknown) => value !== undefined && value !== null;
/** Blank strings count as absent, as in Home Assistant's falsy checks. */
const given = (value: unknown) =>
  present(value) && !(typeof value === "string" && value.trim() === "");

/** Deepest nesting of logical conditions that is parsed; a guard for cycles. */
const maxDepth = 32;

/** The condition objects on the path being parsed, to catch a self-reference. */
type Ancestors = ReadonlySet<object>;

/** `state` or `state_not`: a string or a list of strings, nothing else. */
function stateList(
  raw: unknown,
  path: string,
  problems: Problem[],
): string[] | undefined {
  const list = Array.isArray(raw) ? raw : [raw];
  const states: string[] = [];
  for (const entry of list) {
    if (typeof entry === "string") states.push(entry);
    else {
      problems.push(
        warning(
          path,
          typeof entry === "number"
            ? 'numbers never match here; quote the state, such as "0"; the condition is skipped'
            : typeof entry === "boolean"
              ? 'YAML read this as a boolean; quote "on" and "off"; the condition is skipped'
              : "must be a state string or a list of them; the condition is skipped",
        ),
      );
      return undefined;
    }
  }
  return states;
}

/**
 * The condition's entity: `entity_id`, then `entity`, then the item's own.
 * A present but unusable value is not replaced by a later one.
 */
function conditionEntity(
  raw: Record<string, unknown>,
  defaultEntity: string | undefined,
  path: string,
  problems: Problem[],
): string | undefined {
  const explicit = given(raw.entity_id) ? raw.entity_id : raw.entity;
  const candidate = given(explicit) ? explicit : defaultEntity;
  if (isValidEntityId(candidate)) return candidate;
  problems.push(
    warning(
      path,
      given(explicit)
        ? "entity is not a valid entity ID; the condition is skipped"
        : "has no entity; the condition is skipped",
    ),
  );
  return undefined;
}

function conditionAttribute(
  raw: unknown,
  path: string,
  problems: Problem[],
): { ok: boolean; value: string | undefined } {
  if (!given(raw)) return { ok: true, value: undefined };
  if (typeof raw === "string") return { ok: true, value: raw };
  problems.push(
    warning(path, "attribute must be a name; the condition is skipped"),
  );
  return { ok: false, value: undefined };
}

function parseLeaf(
  raw: Record<string, unknown>,
  kind: "state" | "numeric_state",
  defaultEntity: string | undefined,
  path: string,
  problems: Problem[],
): Parsed {
  const entity = conditionEntity(raw, defaultEntity, path, problems);
  if (!entity) return {};
  const attribute = conditionAttribute(raw.attribute, path, problems);
  if (!attribute.ok) return {};

  if (kind === "state") {
    // `state` wins over `state_not`, as in Home Assistant.
    const negate = !present(raw.state);
    const source = negate ? raw.state_not : raw.state;
    if (!present(source)) {
      problems.push(
        warning(path, "needs state or state_not; the condition is skipped"),
      );
      return {};
    }
    const states = stateList(source, path, problems);
    return states
      ? {
          condition: {
            kind: "state",
            entity,
            attribute: attribute.value,
            states,
            negate,
          },
        }
      : {};
  }

  if (!present(raw.above) && !present(raw.below)) {
    problems.push(
      warning(path, "needs above or below; the condition is skipped"),
    );
    return {};
  }
  // A literal bound that can never be a number is ignored with a warning,
  // never read as Number(true). With no usable bound left the condition has
  // neither above nor below, so it is skipped like one that never had them;
  // kept, it would be met by any number and could hide the item through `not`.
  const above = classifyBound(raw.above);
  const below = classifyBound(raw.below);
  const outcome = above || below ? "it is ignored" : "the condition is skipped";
  for (const key of ["above", "below"] as const)
    if (present(raw[key]) && !classifyBound(raw[key]))
      problems.push(
        warning(path, `${key} must be a number or an entity ID; ${outcome}`),
      );
  if (!above && !below) return {};
  return {
    condition: {
      kind: "numeric_state",
      entity,
      attribute: attribute.value,
      above,
      below,
    },
  };
}

function parseCondition(
  raw: unknown,
  defaultEntity: string | undefined,
  path: string,
  problems: Problem[],
  ancestors: Ancestors,
): Parsed {
  if (!isRecord(raw)) {
    problems.push(
      warning(path, "must be a condition object; the condition is skipped"),
    );
    return {};
  }
  const type = raw.condition;
  const nested = type === "and" || type === "or" || type === "not";
  if (nested && (ancestors.has(raw) || ancestors.size >= maxDepth)) {
    problems.push(
      warning(
        path,
        "is nested too deeply or refers to itself; the condition is skipped",
      ),
    );
    return {};
  }
  switch (type) {
    case "state":
    case "numeric_state":
      return parseLeaf(raw, type, defaultEntity, path, problems);
    case "and":
    case "or":
    case "not": {
      // No `conditions` key: Home Assistant counts it as met, so it has no
      // effect and needs no warning.
      if (!present(raw.conditions)) return {};
      const list = Array.isArray(raw.conditions)
        ? raw.conditions
        : [raw.conditions];
      if (list.length === 0) {
        problems.push(
          warning(`${path}.conditions`, "is empty; the condition is skipped"),
        );
        return {};
      }
      const children = parseList(
        list,
        defaultEntity,
        `${path}.conditions`,
        Array.isArray(raw.conditions),
        problems,
        new Set(ancestors).add(raw),
      );
      // All children were skipped, and each already warned.
      return children.length ? { condition: { kind: type, children } } : {};
    }
    case undefined:
      problems.push(
        warning(path, 'has no "condition" type; the condition is skipped'),
      );
      return {};
    default:
      problems.push(
        warning(
          path,
          `unsupported condition ${JSON.stringify(type)}; the condition is skipped`,
        ),
      );
      return {};
  }
}

function parseList(
  list: readonly unknown[],
  defaultEntity: string | undefined,
  path: string,
  indexed: boolean,
  problems: Problem[],
  ancestors: Ancestors,
): Condition[] {
  const out: Condition[] = [];
  for (const [index, entry] of list.entries()) {
    const parsed = parseCondition(
      entry,
      defaultEntity,
      indexed ? `${path}[${index}]` : path,
      problems,
      ancestors,
    );
    if (parsed.condition) out.push(parsed.condition);
  }
  return out;
}

/**
 * Validate a `visibility` value without modifying it. Unusable conditions are
 * skipped with a warning, as if absent, so a mistake can neither hide an item
 * through `not` nor override valid siblings in `or`.
 */
export function parseVisibility(
  raw: unknown,
  defaultEntity: string | undefined,
  path: string,
): { conditions: Condition[]; problems: Problem[] } {
  const problems: Problem[] = [];
  if (!present(raw)) return { conditions: [], problems };
  if (!Array.isArray(raw) && !isRecord(raw)) {
    problems.push(
      warning(path, "must be a list of conditions; visibility is ignored"),
    );
    return { conditions: [], problems };
  }
  const list = Array.isArray(raw) ? raw : [raw];
  return {
    conditions: parseList(
      list,
      defaultEntity,
      path,
      Array.isArray(raw),
      problems,
      new Set(),
    ),
    problems,
  };
}

/** `hide_when_inactive`: a boolean; anything else warns and reads as false. */
export function parseHideWhenInactive(
  raw: unknown,
  path: string,
): { value: boolean; problem?: Problem } {
  if (!present(raw)) return { value: false };
  if (typeof raw === "boolean") return { value: raw };
  return {
    value: false,
    problem: warning(path, "must be true or false; false is used"),
  };
}
