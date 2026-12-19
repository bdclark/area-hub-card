import { configValuesEqual } from "../editor-config";
import { isValidEntityId } from "../entity-id";
import { isRecord } from "../is-record";
import { isTemplateEngineReady } from "../template-render";
import { effectiveActiveStates } from "./appearance";
import {
  type ItemConfig,
  type StatusConfig,
  parseStatusConfig,
} from "./config";
import {
  normalizeActiveStates,
  normalizeColor,
  normalizeIcon,
  normalizeName,
} from "./entity-fields";
import { narrowHass } from "./hass";
import { type ItemEntry, resolveItemEntry } from "./item-view";
import { type Problem } from "./problems";
import { resolveFeatureStyles } from "./style-overrides";
import { parseTapAction, statusActions } from "./tap-action";

/**
 * Pure editor logic: list operations, the open-item rule, what each control
 * shows, and what a change writes. Nothing here touches Lit or the DOM, and no
 * function modifies the configuration it is given.
 */

export type ItemType = "entity" | "template";
export type FeatureObject = Record<string, unknown>;

/** The saved items; anything but a list reads as empty. */
export function featureItems(feature: FeatureObject): unknown[] {
  return Array.isArray(feature.items) ? feature.items : [];
}

function withItems(feature: FeatureObject, items: unknown[]): FeatureObject {
  return { ...feature, items };
}

/** What a control writes when cleared: no key, never `""` or `null`. */
export function isCleared(value: unknown): boolean {
  return (
    value === undefined ||
    value === null ||
    value === "" ||
    (Array.isArray(value) && value.length === 0)
  );
}

export function setKey(
  target: Record<string, unknown>,
  key: string,
  value: unknown,
): Record<string, unknown> {
  const next = { ...target };
  if (isCleared(value)) delete next[key];
  else next[key] = value;
  return next;
}

// ---- List operations ------------------------------------------------------

/** Appends a stub, which is saved as is; it shows its diagnostic until filled in. */
export function appendItem(
  feature: FeatureObject,
  type: ItemType,
): { feature: FeatureObject; index: number } {
  const items = featureItems(feature);
  return {
    feature: withItems(feature, [...items, { type }]),
    index: items.length,
  };
}

/** Undefined when the move would leave the list as it is (an end button). */
export function moveItem(
  feature: FeatureObject,
  index: number,
  direction: -1 | 1,
): FeatureObject | undefined {
  const items = [...featureItems(feature)];
  const target = index + direction;
  if (
    index < 0 ||
    index >= items.length ||
    target < 0 ||
    target >= items.length
  )
    return undefined;
  [items[index], items[target]] = [items[target], items[index]];
  return withItems(feature, items);
}

export function removeItem(
  feature: FeatureObject,
  index: number,
): FeatureObject | undefined {
  const items = featureItems(feature);
  if (index < 0 || index >= items.length) return undefined;
  return withItems(
    feature,
    items.filter((_item, position) => position !== index),
  );
}

/** Replace one item, leaving every other item and feature key untouched. */
export function replaceItem(
  feature: FeatureObject,
  index: number,
  item: unknown,
): FeatureObject {
  const items = [...featureItems(feature)];
  items[index] = item;
  return withItems(feature, items);
}

// ---- Open item ------------------------------------------------------------

/** The item being edited, with what it looked like when the editor last wrote. */
export interface OpenItem {
  index: number;
  /** The list length, so adding or removing any item closes the view. */
  count: number;
  snapshot: string;
}

export function openItemAt(items: readonly unknown[], index: number): OpenItem {
  return {
    index,
    count: items.length,
    snapshot: JSON.stringify(items[index] ?? null),
  };
}

/**
 * Apply a change made outside the editor. The item stays open only when the
 * list has the same length and the item at that index is unchanged, so edits
 * to other items leave it open while a reorder or an edit of the item itself
 * returns to the list, never to a different item than the user expects.
 */
export function reconcileOpenItem(
  open: OpenItem | undefined,
  items: readonly unknown[],
): OpenItem | undefined {
  if (!open) return undefined;
  if (items.length !== open.count) return undefined;
  return JSON.stringify(items[open.index] ?? null) === open.snapshot
    ? open
    : undefined;
}

// ---- Resolved view of the feature -----------------------------------------

export interface ItemReport {
  index: number;
  config: ItemConfig;
  entry: ItemEntry;
  name: string;
  diagnostic: Problem | undefined;
  warnings: Problem[];
  hints: Problem[];
}

export interface FeatureReport {
  config: StatusConfig;
  items: ItemReport[];
  /** Warnings about the feature object itself, not about one item. */
  problems: Problem[];
}

const itemKeyPattern = /^items\[\d+\]\.?([A-Za-z_]*)/;
const featureKeyPattern = /^([A-Za-z_]*)/;

/** The configuration key a problem's path points into, or "" for the item. */
export function problemKey(path: string): string {
  return (itemKeyPattern.exec(path) ?? featureKeyPattern.exec(path))?.[1] ?? "";
}

function conditionCount(raw: unknown): number {
  if (Array.isArray(raw)) return raw.length;
  return isRecord(raw) ? 1 : 0;
}

export function conditionSummary(raw: unknown): string {
  const count = conditionCount(raw);
  if (count === 0) return "No visibility conditions";
  return `Shown only when ${count} ${count === 1 ? "condition is" : "conditions are"} met`;
}

function textName(raw: unknown): string | undefined {
  return typeof raw === "string" && raw.trim() ? raw : undefined;
}

function itemName(config: ItemConfig, raw: unknown, entry: ItemEntry): string {
  const record = isRecord(raw) ? raw : {};
  const view = entry.view;
  if (config.kind === "template") {
    // "Status" would make several such items indistinguishable in the list.
    const named =
      config.name.kind === "literal" || config.name.kind === "template";
    if (!config.entityId && !named) return "Template item";
    return (
      view?.name ?? textName(record.name) ?? config.entityId ?? "Template item"
    );
  }
  if (view) return view.name;
  if (config.kind === "entity") return config.entityId;
  if (record.type === "entity")
    return (
      textName(record.name) ??
      (isValidEntityId(record.entity) ? record.entity : "Entity item")
    );
  return `Item ${config.index + 1}`;
}

/**
 * Resolve every saved item, including hidden ones, the way the dashboard does,
 * so the list can preview them. Throws, like `setConfig`, for a malformed
 * feature object; the editor catches it and leaves the configuration alone.
 */
export function reportFeature(
  feature: FeatureObject,
  rawHass: unknown,
): FeatureReport {
  const config = parseStatusConfig(feature);
  const hass = narrowHass(rawHass);
  const engineReady = isTemplateEngineReady();
  const saved = featureItems(feature);
  const problems = [
    ...config.problems,
    ...(hass ? resolveFeatureStyles(config.styleVars, rawHass).problems : []),
  ];
  const items = config.items.map((item): ItemReport => {
    const entry = resolveItemEntry(item, hass, rawHass, engineReady);
    return {
      index: item.index,
      config: item,
      entry,
      name: itemName(item, saved[item.index], entry),
      diagnostic: entry.problems.find((p) => p.level === "diagnostic"),
      warnings: entry.problems.filter((p) => p.level === "warning"),
      hints: entry.problems.filter((p) => p.level === "hint"),
    };
  });
  return { config, items, problems };
}

/** The reason an item renders nothing, without the item's own path prefix. */
export function notShownReason(problem: Problem): string {
  const key = problemKey(problem.path);
  return key ? `${key}: ${problem.message}` : problem.message;
}

/** The list row's second line. A diagnostic replaces the usual summary. */
export function summarize(report: ItemReport, raw: unknown): string {
  if (report.diagnostic)
    return `Not shown: ${notShownReason(report.diagnostic)}`;
  const { config } = report;
  if (config.kind === "rejected") return "Not shown";
  const parts = [
    config.kind === "entity" ? "Entity" : "Template",
    config.chip ? "chip" : "indicator",
  ];
  if (config.hideWhenInactive) parts.push("hides when inactive");
  const count = conditionCount(isRecord(raw) ? raw.visibility : undefined);
  if (count > 0)
    parts.push(`${count} ${count === 1 ? "condition" : "conditions"}`);
  return parts.join(" · ");
}

/** Group problems by the control they belong to; the rest go to YAML settings. */
export function partitionProblems(
  problems: readonly Problem[],
  controls: ReadonlySet<string>,
): { byControl: Map<string, Problem[]>; yaml: Problem[] } {
  const byControl = new Map<string, Problem[]>();
  const yaml: Problem[] = [];
  for (const problem of problems) {
    if (problem.level === "diagnostic") continue;
    const key = problemKey(problem.path);
    if (controls.has(key)) {
      const list = byControl.get(key) ?? [];
      list.push(problem);
      byControl.set(key, list);
    } else yaml.push(problem);
  }
  return { byControl, yaml };
}

// ---- Feature controls -----------------------------------------------------

export const featureControls: ReadonlySet<string> = new Set([
  "alignment",
  "item_height",
]);

/** What the two feature controls show; an invalid saved value shows empty. */
export function featureFormData(feature: FeatureObject): FeatureObject {
  const { alignment, item_height: height } = feature;
  return {
    alignment:
      alignment === undefined || alignment === null
        ? "start"
        : alignment === "start" || alignment === "end"
          ? alignment
          : undefined,
    item_height:
      typeof height === "number" && Number.isFinite(height) && height > 0
        ? height
        : undefined,
  };
}

export function applyFeatureChange(
  feature: FeatureObject,
  displayed: FeatureObject,
  value: FeatureObject,
): FeatureObject | undefined {
  let next = feature;
  for (const key of featureControls) {
    if (configValuesEqual(value[key], displayed[key])) continue;
    const incoming = value[key];
    if (key === "alignment" && incoming !== "start" && incoming !== "end") {
      if (isCleared(incoming)) next = setKey(next, key, undefined);
      continue;
    }
    if (
      key === "item_height" &&
      !isCleared(incoming) &&
      !(
        typeof incoming === "number" &&
        Number.isFinite(incoming) &&
        incoming > 0
      )
    )
      continue;
    next = setKey(next, key, incoming);
  }
  return configValuesEqual(next, feature) ? undefined : next;
}

// ---- Entity item controls --------------------------------------------------

/**
 * The saved tap action to show. An action that is still incomplete, such as
 * Navigate before a path is entered, is passive, but the control must keep
 * showing it or the field that completes it disappears.
 */
function shownTapAction(raw: unknown, passive: boolean): unknown {
  if (!passive) return raw;
  return isRecord(raw) &&
    typeof raw.action === "string" &&
    statusActions.includes(raw.action)
    ? raw
    : undefined;
}

/** What the Tap action control shows for a saved value; empty means default. */
export function tapActionData(raw: unknown): unknown {
  const tap = parseTapAction(raw, "tap_action").tap;
  return tap.kind === "default"
    ? undefined
    : shownTapAction(raw, tap.kind === "passive");
}

/**
 * Home Assistant's action editor writes `navigation_path: ""` when Navigate is
 * chosen. A blank is never saved, so it is dropped and the action stays
 * incomplete until a path is entered.
 */
export function withoutBlankValues(value: unknown): unknown {
  if (!isRecord(value)) return value;
  return Object.fromEntries(
    Object.entries(value).filter(([, entry]) => entry !== ""),
  );
}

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

// ---- Type changes ------------------------------------------------------------

/**
 * Switch an item's type. Only `type` changes: the other type's fields stay as
 * dormant values, and nothing is converted between types.
 */
export function applyTypeChange(
  raw: Record<string, unknown>,
  value: unknown,
): Record<string, unknown> | undefined {
  if ((value !== "entity" && value !== "template") || value === raw.type)
    return undefined;
  return { ...raw, type: value };
}

/** An entity item's controls on screen: Hide when inactive is for rule items. */
export function shownEntityControls(state: EntityFormState): Set<string> {
  const shown = new Set(entityControls);
  if (!state.ruleItem) shown.delete("hide_when_inactive");
  return shown;
}
