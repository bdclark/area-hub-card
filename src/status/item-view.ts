import { isTemplateEngineReady } from "../shared/template-render";
import type { Appearance } from "./appearance";
import type { Alignment, ItemConfig, StatusConfig } from "./config";
import { resolveEntityItem } from "./entity/entity-item-view";
import {
  type EntityState,
  type StatusHass,
  areaNameOf,
  narrowHass,
} from "./hass";
import { diagnostic, type Problem } from "./problems";
import { resolveFeatureStyles, resolveItemStyles } from "./style-overrides";
import { type TapDispatch, sameDispatch } from "./tap-action";
import { resolveTemplateItem } from "./template/template-item-view";

/** Everything the renderer needs for one visible item. */
export interface ItemView {
  index: number;
  /** The item's `entity`; a template item may have none. */
  entityId: string | undefined;
  appearance: Appearance;
  /**
   * The chip's visible text, or undefined for an indicator. Fixed by
   * configuration, so a chip stays a chip while its state changes.
   */
  chipText: string | undefined;
  /** Whether the `?` marker is shown. Chips show `—` instead. */
  marker: boolean;
  /** An explicit or not-found icon; undefined means Home Assistant's own. */
  icon: string | undefined;
  /**
   * The entity's state object, by reference, when its icon comes from the
   * entity: `ha-state-icon` can read attributes this feature does not, and
   * Home Assistant replaces a state object only when that entity changes.
   */
  iconState: EntityState | undefined;
  /** The entity's registry entry, by reference, for icon translations. */
  iconEntry: unknown;
  /** CSS color from `color`: the active color of a rule item or a plain item's icon. */
  color: string | undefined;
  /**
   * Accepted item-scope `style_vars`, applied after `color` on the same
   * element so an item-local override wins.
   */
  styleVars: ReadonlyMap<string, string>;
  /**
   * The resolved item name without the state or rule suffix. The label is
   * built from it, so a change here always changes the label too.
   */
  name: string;
  label: string;
  /** What a tap fires; undefined makes the item passive. */
  tap: TapDispatch | undefined;
  problems: Problem[];
}

export interface RowView {
  alignment: Alignment;
  itemHeight: number | undefined;
  /**
   * Custom properties for the feature's host element: accepted feature-scope
   * `style_vars`, and `--feature-height` from `item_height` when it is set
   * (its competing style values were already dropped).
   */
  hostVars: ReadonlyMap<string, string>;
  /** Accessible name for the list; undefined while no item is rendered. */
  listName: string | undefined;
  items: ItemView[];
  /** Configuration problems plus runtime ones such as a missing entity. */
  problems: Problem[];
}

export interface StatusContext {
  area_id?: string;
}

/**
 * A view before item-scope styles, which `resolveRow` adds exactly once, plus
 * whether the item renders; hidden items still report problems.
 */
export interface Resolved {
  view: Omit<ItemView, "styleVars">;
  visible: boolean;
}

/** One configured item resolved against `hass`, whether or not it renders. */
export interface ItemEntry {
  index: number;
  /** Undefined when nothing can be drawn: rejected, engine missing, or no `hass`. */
  view: ItemView | undefined;
  visible: boolean;
  /** Everything known about the item, including problems of a hidden one. */
  problems: Problem[];
}

/**
 * Resolve one item. The row and the editor's list share this, so the list
 * previews exactly what the dashboard draws, including items it hides.
 */
export function resolveItemEntry(
  item: ItemConfig,
  hass: StatusHass | undefined,
  rawHass: unknown,
  engineReady: boolean,
): ItemEntry {
  if (item.kind === "template" && hass && !engineReady)
    return {
      index: item.index,
      view: undefined,
      visible: false,
      problems: [
        ...item.problems,
        diagnostic(`items[${item.index}]`, "Template engine unavailable"),
      ],
    };
  const built =
    hass && item.kind === "entity"
      ? resolveEntityItem(item, hass)
      : hass && item.kind === "template"
        ? resolveTemplateItem(item, hass, rawHass)
        : undefined;
  if (!built || item.kind === "rejected")
    return {
      index: item.index,
      view: undefined,
      visible: false,
      problems: item.problems,
    };
  const styles = resolveItemStyles(
    item.styleVars,
    item.index,
    rawHass,
    item.entityId,
  );
  const view: ItemView = {
    ...built.view,
    styleVars: styles.values,
    problems: [...built.view.problems, ...styles.problems],
  };
  return {
    index: item.index,
    view,
    visible: built.visible,
    problems: view.problems,
  };
}

/**
 * Resolve the whole row from configuration, `hass`, and context. Before
 * `hass.states` exists nothing renders, so items are never shown as missing
 * just because Home Assistant has not finished loading.
 */
export function resolveRow(
  config: StatusConfig,
  rawHass: unknown,
  context: StatusContext,
): RowView {
  const hass = narrowHass(rawHass);
  const items: ItemView[] = [];
  const problems = [...config.problems];
  // Style templates need a usable `hass`, like every other template.
  const featureStyles = hass
    ? resolveFeatureStyles(config.styleVars, rawHass)
    : undefined;
  problems.push(...(featureStyles?.problems ?? []));
  // Re-checked on every update: another card can load a working engine, or
  // remove it, at any time.
  const engineReady = isTemplateEngineReady();
  for (const item of config.items) {
    const entry = resolveItemEntry(item, hass, rawHass, engineReady);
    // A hidden item still contributes its problems, so the editor can report them.
    if (entry.visible && entry.view) items.push(entry.view);
    problems.push(...entry.problems);
  }
  const areaName =
    hass && context.area_id ? areaNameOf(hass, context.area_id) : undefined;
  return {
    alignment: config.alignment,
    itemHeight: config.itemHeight,
    hostVars: hostVars(config, featureStyles?.values),
    listName: items.length
      ? areaName
        ? `${areaName} status`
        : "Status"
      : undefined,
    items,
    problems,
  };
}

function hostVars(
  config: StatusConfig,
  styles: ReadonlyMap<string, string> | undefined,
): ReadonlyMap<string, string> {
  const vars = new Map(styles);
  if (config.itemHeight !== undefined)
    vars.set("--feature-height", `${config.itemHeight}px`);
  return vars;
}

function sameVars(
  a: ReadonlyMap<string, string>,
  b: ReadonlyMap<string, string>,
): boolean {
  return a.size === b.size && [...a].every(([key, v]) => b.get(key) === v);
}

function sameProblems(a: readonly Problem[], b: readonly Problem[]): boolean {
  return (
    a.length === b.length &&
    a.every(
      (problem, i) =>
        problem.level === b[i]?.level &&
        problem.path === b[i]?.path &&
        problem.message === b[i]?.message,
    )
  );
}

function sameItem(a: ItemView, b: ItemView): boolean {
  return (
    a.index === b.index &&
    a.entityId === b.entityId &&
    a.appearance === b.appearance &&
    a.chipText === b.chipText &&
    a.marker === b.marker &&
    a.icon === b.icon &&
    a.iconState === b.iconState &&
    a.iconEntry === b.iconEntry &&
    a.color === b.color &&
    sameVars(a.styleVars, b.styleVars) &&
    a.label === b.label &&
    sameDispatch(a.tap, b.tap) &&
    sameProblems(a.problems, b.problems)
  );
}

/** Field-by-field comparison, so an update that changes nothing redraws nothing. */
export function sameRow(a: RowView, b: RowView): boolean {
  return (
    a.alignment === b.alignment &&
    a.itemHeight === b.itemHeight &&
    sameVars(a.hostVars, b.hostVars) &&
    a.listName === b.listName &&
    a.items.length === b.items.length &&
    a.items.every((item, i) => sameItem(item, b.items[i] as ItemView)) &&
    sameProblems(a.problems, b.problems)
  );
}
