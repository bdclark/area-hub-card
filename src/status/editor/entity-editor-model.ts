import { configValuesEqual } from "../../card/editor/editor-config";
import { isValidEntityId } from "../../shared/entity-id";
import { effectiveActiveStates } from "../appearance";
import { setKey, tapActionData, withoutBlankValues } from "./editor-model";
import {
  normalizeActiveStates,
  normalizeColor,
  normalizeIcon,
  normalizeName,
} from "../entity/entity-fields";

/**
 * Pure editor logic for an entity item's view, beside `editor-model.ts`:
 * what each control shows and what a change writes.
 */

/** The keys that have a control on an entity item's view. */
export const entityControls: ReadonlySet<string> = new Set([
  "entity",
  "state_content",
  "active_states",
  "icon",
  "name",
  "color",
  "hide_when_inactive",
  "tap_action",
]);

export interface EntityFormState {
  /** What each control shows; a placeholder is never part of it. */
  data: Record<string, unknown>;
  entityId: string | undefined;
  /** Whether the item has an active rule, which sets the color label. */
  ruleItem: boolean;
  /** The text shown while Active states is empty. */
  activeStatesPlaceholder: string | undefined;
}

export const activeStatesPlaceholders = {
  onOff: "on (default for on/off entities)",
  none: "None (no active styling)",
  plain: "None: plain item (set in YAML)",
} as const;

/**
 * Describe an entity item's controls from its saved values alone, so a stub
 * with no entity yet, which renders nothing, still gets a working view. Values
 * a control cannot represent show empty and stay in the saved item.
 */
export function entityFormState(raw: Record<string, unknown>): EntityFormState {
  const entityId = isValidEntityId(raw.entity) ? raw.entity : undefined;
  const active = normalizeActiveStates(raw.active_states, "active_states");
  const icon = normalizeIcon(raw.icon, "icon");
  const name = normalizeName(raw.name, "name");
  const color = normalizeColor(raw.color, "color");
  const rule =
    entityId !== undefined &&
    effectiveActiveStates(entityId, active.value) !== undefined;
  const configured = active.value;
  return {
    entityId,
    ruleItem: rule,
    activeStatesPlaceholder:
      configured && configured.length > 0
        ? undefined
        : configured
          ? activeStatesPlaceholders.plain
          : rule
            ? activeStatesPlaceholders.onOff
            : activeStatesPlaceholders.none,
    data: {
      entity: typeof raw.entity === "string" ? raw.entity : undefined,
      state_content:
        raw.state_content === "state" ||
        (Array.isArray(raw.state_content) &&
          raw.state_content.length === 1 &&
          raw.state_content[0] === "state"),
      active_states: active.value,
      icon: icon.value,
      name:
        name.value?.kind === "text"
          ? name.value.value
          : name.value?.kind === "parts"
            ? name.value.parts
            : undefined,
      // The saved name or value, not the resolved CSS, so the picker shows
      // the theme color the user chose.
      color: color.value !== undefined ? raw.color : undefined,
      hide_when_inactive: raw.hide_when_inactive === true,
      tap_action: tapActionData(raw.tap_action),
    },
  };
}

/**
 * Merge the controls the user changed into the saved item. Controls whose
 * value equals what was displayed are skipped, so opening and saving never
 * rewrites a blank, a dormant field, or a value the control cannot show.
 */
export function applyEntityChange(
  raw: Record<string, unknown>,
  displayed: Record<string, unknown>,
  value: Record<string, unknown>,
  shown: ReadonlySet<string>,
): Record<string, unknown> | undefined {
  let next = raw;
  for (const key of entityControls) {
    if (!shown.has(key) || configValuesEqual(value[key], displayed[key]))
      continue;
    const incoming = value[key];
    if (key === "state_content" || key === "hide_when_inactive") {
      next = setKey(
        next,
        key,
        incoming === true
          ? key === "state_content"
            ? "state"
            : true
          : undefined,
      );
    } else if (key === "active_states") {
      next = setKey(
        next,
        key,
        Array.isArray(incoming) && incoming.every((s) => typeof s === "string")
          ? incoming
          : undefined,
      );
    } else if (key === "entity") {
      next = setKey(
        next,
        key,
        typeof incoming === "string" ? incoming.trim() : undefined,
      );
    } else if (key === "tap_action") {
      next = setKey(next, key, withoutBlankValues(incoming));
    } else next = setKey(next, key, incoming);
  }
  return configValuesEqual(next, raw) ? undefined : next;
}

/** An entity item's controls on screen: Hide when inactive is for rule items. */
export function shownEntityControls(state: EntityFormState): Set<string> {
  const shown = new Set(entityControls);
  if (!state.ruleItem) shown.delete("hide_when_inactive");
  return shown;
}
