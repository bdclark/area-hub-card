import { configValuesEqual } from "../../card/editor/editor-config";
import {
  isCleared,
  setKey,
  tapActionData,
  withoutBlankValues,
} from "./editor-model";
import { parseTemplateItem } from "../template/template-item-config";

/**
 * Pure editor logic for a template item's view, beside `editor-model.ts`:
 * what each control shows and what a change writes.
 */

/** The fields edited through the template selector. */
export const templateFieldKeys = [
  "text",
  "active",
  "icon",
  "name",
  "color",
] as const;

const templateFieldSet: ReadonlySet<string> = new Set(templateFieldKeys);

/** The keys that have a control on a template item's view. */
export const templateControls: ReadonlySet<string> = new Set([
  "entity",
  "text",
  "active",
  "icon",
  "name",
  "color",
  "hide_when_inactive",
  "tap_action",
]);

export interface TemplateFormState {
  /** What each control shows; a placeholder is never part of it. */
  data: Record<string, unknown>;
  entityId: string | undefined;
  /** Whether `active` is set and not blank, which sets the color label. */
  ruleItem: boolean;
}

/**
 * A saved template value as text. Numbers read as their string form, and a
 * boolean `active` as `true` or `false`; anything else, such as name parts,
 * cannot be shown in a template field and stays in the saved item.
 */
function shownText(raw: unknown, allowBoolean: boolean): string | undefined {
  if (typeof raw === "string") return raw;
  if (typeof raw === "number" && Number.isFinite(raw)) return String(raw);
  if (allowBoolean && typeof raw === "boolean") return String(raw);
  return undefined;
}

/** Describe a template item's controls from its saved values alone. */
export function templateFormState(
  raw: Record<string, unknown>,
): TemplateFormState {
  const parsed = parseTemplateItem(raw, 0);
  return {
    entityId: parsed.entityId,
    ruleItem: parsed.active.kind !== "none",
    data: {
      entity: typeof raw.entity === "string" ? raw.entity : undefined,
      text: shownText(raw.text, false),
      active: shownText(raw.active, true),
      icon: shownText(raw.icon, false),
      name: shownText(raw.name, false),
      color: shownText(raw.color, false),
      hide_when_inactive: raw.hide_when_inactive === true,
      tap_action: tapActionData(raw.tap_action),
    },
  };
}

/** A template item's controls on screen: Hide when inactive needs an `active`. */
export function shownTemplateControls(state: TemplateFormState): Set<string> {
  const shown = new Set(templateControls);
  if (!state.ruleItem) shown.delete("hide_when_inactive");
  return shown;
}

/**
 * Merge the controls the user changed into the saved item. A control whose
 * value equals what was displayed is skipped, and so is a blank that replaces
 * another blank, so opening and saving never rewrites `icon: ""` or a value
 * the control cannot show. The template selector's own blank, whichever form
 * it takes, removes the key.
 */
export function applyTemplateChange(
  raw: Record<string, unknown>,
  displayed: Record<string, unknown>,
  value: Record<string, unknown>,
  shown: ReadonlySet<string>,
): Record<string, unknown> | undefined {
  let next = raw;
  for (const key of templateControls) {
    if (!shown.has(key)) continue;
    const incoming = value[key];
    const before = displayed[key];
    if (configValuesEqual(incoming, before)) continue;
    if (templateFieldSet.has(key)) {
      if (isBlankText(incoming) && isBlankText(before)) continue;
      next = setKey(
        next,
        key,
        typeof incoming === "string" && incoming.trim() ? incoming : undefined,
      );
    } else if (key === "hide_when_inactive") {
      next = setKey(next, key, incoming === true ? true : undefined);
    } else if (key === "entity") {
      next = setKey(
        next,
        key,
        typeof incoming === "string" ? incoming.trim() : undefined,
      );
    } else if (key === "tap_action") {
      next = setKey(next, key, withoutBlankValues(incoming));
    }
  }
  return configValuesEqual(next, raw) ? undefined : next;
}

function isBlankText(value: unknown): boolean {
  return isCleared(value) || (typeof value === "string" && value.trim() === "");
}
