import {
  type ActionProblem,
  checkAction,
  isUnsetEntity,
} from "../shared/action-config";
import { isRecord } from "../shared/is-record";
import { type StatusHass, entityStateOf } from "./hass";
import { type Problem, warning } from "./problems";

/** The actions the feature supports; state-changing ones are deferred. */
export const statusActions: readonly string[] = [
  "none",
  "more-info",
  "navigate",
  "url",
];

/** The tap action of an item, as configuration says it, before `hass`. */
export type TapConfig =
  /** `tap_action` omitted or null: More-info for the item's entity. */
  | { kind: "default" }
  /** A valid explicit action, kept as written, including `confirmation`. */
  | { kind: "explicit"; action: Record<string, unknown> }
  /** An invalid action; its problems were reported and the item is passive. */
  | { kind: "passive" };

/** What a tap does: the `hass-action` config to fire. Undefined means passive. */
export interface TapDispatch {
  /** The item's entity; Home Assistant falls back to it for More-info. */
  entity: string | undefined;
  /** The same object every update, so views compare by reference. */
  tapAction: Record<string, unknown>;
}

// One shared object keeps the default's identity stable between updates.
const defaultMoreInfo: Record<string, unknown> = { action: "more-info" };

function passiveMessage(problem: ActionProblem): string {
  // The shared check words each message around its path; a Problem already
  // carries the path, so keep only what follows it.
  const rest = problem.message.startsWith(problem.path)
    ? problem.message.slice(problem.path.length).trim()
    : problem.message;
  return `${rest}; the item is passive`;
}

/**
 * Validate an item's `tap_action` without modifying it. Every problem is a
 * field warning and leaves the item passive; the saved value is untouched.
 */
export function parseTapAction(
  raw: unknown,
  path: string,
): { tap: TapConfig; problems: Problem[] } {
  if (raw === undefined || raw === null)
    return { tap: { kind: "default" }, problems: [] };
  const found = checkAction(raw, statusActions, path);
  // `checkAction` already rejects non-objects; this only narrows the type.
  if (found.length || !isRecord(raw))
    return {
      tap: { kind: "passive" },
      problems: found.map((problem) =>
        warning(problem.path, passiveMessage(problem)),
      ),
    };
  // An unset More-info entity is left out of the dispatched copy, so Home
  // Assistant targets the item's entity: its handler would try a whitespace
  // string as an entity ID. The saved value is untouched.
  if (
    raw.action === "more-info" &&
    "entity" in raw &&
    isUnsetEntity(raw.entity)
  ) {
    const action = { ...raw };
    delete action.entity;
    return { tap: { kind: "explicit", action }, problems: [] };
  }
  return { tap: { kind: "explicit", action: raw }, problems: [] };
}

/**
 * Decide whether an item is interactive now. More-info needs a target with a
 * state object, so an item whose target is missing is passive until the
 * target appears; `navigate` and `url` never depend on state.
 */
export function resolveTap(
  tap: TapConfig,
  entityId: string | undefined,
  hass: StatusHass,
  path: string,
): { dispatch: TapDispatch | undefined; problems: Problem[] } {
  if (tap.kind === "passive") return { dispatch: undefined, problems: [] };
  if (tap.kind === "default") {
    // A default target without a state is the same condition the item's
    // "Entity not found" warning already reports, so no second warning here.
    // An explicit More-info target is a separate choice and warns below.
    const dispatch =
      entityId && entityStateOf(hass, entityId)
        ? { entity: entityId, tapAction: defaultMoreInfo }
        : undefined;
    return { dispatch, problems: [] };
  }

  const { action } = tap;
  if (action.action === "none") return { dispatch: undefined, problems: [] };
  const dispatch = { entity: entityId, tapAction: action };
  if (action.action !== "more-info") return { dispatch, problems: [] };

  const override =
    typeof action.entity === "string" ? action.entity : undefined;
  const target = override ?? entityId;
  const warn = (message: string) => ({
    dispatch: undefined,
    problems: [
      warning(
        override ? `${path}.entity` : path,
        `${message}; the item is passive`,
      ),
    ],
  });
  if (!target) return warn("More-info has no target entity");
  if (entityStateOf(hass, target)) return { dispatch, problems: [] };
  // Without an override the target is the item's own entity, whose
  // "Entity not found" warning already reports this, as for the default.
  return override
    ? warn("Target not found")
    : { dispatch: undefined, problems: [] };
}

export function sameDispatch(
  a: TapDispatch | undefined,
  b: TapDispatch | undefined,
): boolean {
  if (!a || !b) return a === b;
  return a.entity === b.entity && a.tapAction === b.tapAction;
}
