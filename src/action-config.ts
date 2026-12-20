import { isValidEntityId } from "./entity-id";
import { isRecord } from "./is-record";

export type ActionProblemKind = "deferred" | "unknown" | "malformed";

export interface ActionProblem {
  /** Where the problem is, such as `tap_action.navigation_path`. */
  path: string;
  kind: ActionProblemKind;
  message: string;
}

// State-changing actions a surface may not support yet, reported apart from
// strings Home Assistant has never had.
const deferredActions: ReadonlySet<string> = new Set([
  "toggle",
  "perform-action",
]);

const requiredPath: Readonly<Record<string, string>> = {
  navigate: "navigation_path",
  url: "url_path",
  "perform-action": "perform_action",
};

function malformed(path: string, message: string): ActionProblem {
  return { path, kind: "malformed", message };
}

/**
 * Check an action object against the actions a surface allows, without
 * throwing. Problems come back in checking order so a caller that can only
 * report one, as the card does, reports the first. `confirmation` is left for
 * Home Assistant's action handler to interpret.
 */
export function checkAction(
  action: unknown,
  allowed: readonly string[],
  path: string,
): ActionProblem[] {
  try {
    return checkActionFields(action, allowed, path);
  } catch {
    // Configuration is external input; a throwing getter or proxy must surface
    // as a problem the caller can report, not as an uncaught exception.
    return [malformed(path, `${path} has an invalid action`)];
  }
}

/**
 * Whether a More-info `entity` is unset. Null and blank count as omitted, as
 * Home Assistant's handler reads them: it falls back to the config's entity.
 */
export function isUnsetEntity(value: unknown): boolean {
  return (
    value === undefined ||
    value === null ||
    (typeof value === "string" && value.trim() === "")
  );
}

function checkActionFields(
  action: unknown,
  allowed: readonly string[],
  path: string,
): ActionProblem[] {
  if (!isRecord(action) || typeof action.action !== "string") {
    return [malformed(path, `${path} has an invalid action`)];
  }
  const name = action.action;
  if (!allowed.includes(name)) {
    const kind = deferredActions.has(name) ? "deferred" : "unknown";
    return [
      {
        path,
        kind,
        message:
          kind === "deferred"
            ? `${path} has a deferred action "${name}"`
            : `${path} has an unknown action "${name}"`,
      },
    ];
  }

  const problems: ActionProblem[] = [];
  // Deliberately keyed off perform-action being allowed: only a surface that
  // supports it (the card) type-checks the stray string fields, data and
  // target; elsewhere fields that do not apply are ignored.
  const checksActionPayload = allowed.includes("perform-action");
  if (checksActionPayload) {
    for (const key of Object.values(requiredPath)) {
      if (key in action && typeof action[key] !== "string") {
        problems.push(
          malformed(`${path}.${key}`, `${path}.${key} must be a string`),
        );
      }
    }
  }
  const nested = requiredPath[name];
  if (
    nested &&
    (typeof action[nested] !== "string" || !action[nested].trim())
  ) {
    problems.push(
      malformed(`${path}.${nested}`, `${path}.${nested} is required`),
    );
  }
  if (name === "more-info" && !isUnsetEntity(action.entity)) {
    if (!isValidEntityId(action.entity)) {
      problems.push(
        malformed(`${path}.entity`, `${path}.entity must be an entity ID`),
      );
    }
  }
  if (checksActionPayload) {
    if ("data" in action && !isRecord(action.data)) {
      problems.push(
        malformed(`${path}.data`, `${path}.data must be an object`),
      );
    }
    if ("target" in action && !isRecord(action.target)) {
      problems.push(
        malformed(`${path}.target`, `${path}.target must be an object`),
      );
    }
    if (isRecord(action.target)) {
      for (const key of ["entity_id", "device_id", "area_id"]) {
        const target = action.target[key];
        if (
          target !== undefined &&
          typeof target !== "string" &&
          !(
            Array.isArray(target) &&
            target.every((id) => typeof id === "string")
          )
        ) {
          problems.push(
            malformed(
              `${path}.target.${key}`,
              `${path}.target.${key} must be an ID or list of IDs`,
            ),
          );
        }
      }
    }
  }
  return problems;
}
