import type { Condition, StateLookup } from "./conditions";
import { conditionsMet } from "./conditions";
import type { Problem } from "./problems";
import { type TapConfig, parseTapAction } from "./tap-action";
import { parseHideWhenInactive, parseVisibility } from "./visibility-config";

export interface CommonFields {
  tap: TapConfig;
  /** True only on a rule item; a plain item ignores the setting. */
  hideWhenInactive: boolean;
  /** Usable conditions only; unusable ones were skipped with a warning. */
  visibility: Condition[];
  /**
   * Returned per field because the two item types have always listed them in
   * different orders relative to their own field problems; the caller
   * assembles the order.
   */
  tapProblems: Problem[];
  hideProblems: Problem[];
  visibilityProblems: Problem[];
}

/**
 * Parse the settings both item types share. `isRuleItem` says whether the
 * item has an active rule, which `hide_when_inactive` depends on.
 */
export function parseCommonFields(
  raw: Record<string, unknown>,
  base: string,
  defaultEntity: string | undefined,
  isRuleItem: boolean,
): CommonFields {
  const tap = parseTapAction(raw.tap_action, `${base}.tap_action`);
  const hide = parseHideWhenInactive(
    raw.hide_when_inactive,
    `${base}.hide_when_inactive`,
  );
  const hideProblems: Problem[] = [];
  if (hide.problem) hideProblems.push(hide.problem);
  else if (hide.value && !isRuleItem)
    hideProblems.push({
      level: "warning",
      path: `${base}.hide_when_inactive`,
      message: "is ignored because the item has no active rule",
    });
  const visibility = parseVisibility(
    raw.visibility,
    defaultEntity,
    `${base}.visibility`,
  );
  return {
    tap: tap.tap,
    hideWhenInactive: hide.value && isRuleItem,
    visibility: visibility.conditions,
    tapProblems: tap.problems,
    hideProblems,
    visibilityProblems: visibility.problems,
  };
}

/**
 * Both settings must allow the item. `hide_when_inactive` hides only an item
 * the caller has confirmed inactive; what counts as confirmed differs by item
 * type, so unknown or missing data stays visible.
 */
export function isItemVisible(
  item: {
    hideWhenInactive: boolean;
    visibility: readonly Condition[];
  },
  confirmedInactive: boolean,
  lookup: StateLookup,
): boolean {
  return (
    !(item.hideWhenInactive && confirmedInactive) &&
    conditionsMet(item.visibility, lookup)
  );
}
