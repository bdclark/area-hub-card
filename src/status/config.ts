import { isRecord } from "../is-record";
import { isValidEntityId } from "../entity-id";
import { effectiveActiveStates } from "./appearance";
import {
  type StyleEntries,
  parseCommonFields,
  parseStyleEntries,
} from "./common-fields";
import { dropHeightStyles } from "./style-schema";
import type { Condition } from "./conditions";
import {
  type ItemName,
  normalizeActiveStates,
  normalizeColor,
  normalizeIcon,
  normalizeName,
  normalizeStateContent,
} from "./entity-fields";
import type { Problem } from "./problems";
import { type TapConfig } from "./tap-action";
import {
  type TemplateItemConfig,
  parseTemplateItem,
} from "./template-item-config";

export const statusFeatureType = "custom:area-hub-status";

export type Alignment = "start" | "end";

export interface EntityItemConfig {
  kind: "entity";
  /** Position in the saved `items` list; paths and editor state refer to it. */
  index: number;
  entityId: string;
  icon: string | undefined;
  name: ItemName | undefined;
  /** CSS color resolved from `color`. */
  color: string | undefined;
  /** Undefined when omitted or invalid; `[]` makes the item plain. */
  activeStates: readonly string[] | undefined;
  /** True when `state_content: state` makes the item a chip. */
  chip: boolean;
  /** True only on a rule item; a plain item ignores the setting. */
  hideWhenInactive: boolean;
  /** Usable conditions only; unusable ones were skipped with a warning. */
  visibility: Condition[];
  tap: TapConfig;
  /** Item-scope `style_vars` as written; checked and rendered per update. */
  styleVars: StyleEntries;
  problems: Problem[];
}

/** An item that renders nothing; its problems say why. */
export interface RejectedItem {
  kind: "rejected";
  index: number;
  problems: Problem[];
}

export type ItemConfig = EntityItemConfig | TemplateItemConfig | RejectedItem;

export interface StatusConfig {
  alignment: Alignment;
  /** Requested height in pixels; undefined follows the style and 32 px chain. */
  itemHeight: number | undefined;
  /**
   * Feature-scope `style_vars` as written, minus the height values that
   * `item_height` overrides; checked and rendered per update.
   */
  styleVars: StyleEntries;
  items: ItemConfig[];
  /** Problems with the feature object itself, not with one item. */
  problems: Problem[];
}

function diagnostic(path: string, message: string): Problem {
  return { level: "diagnostic", path, message };
}

function rejected(index: number, path: string, message: string): RejectedItem {
  return { kind: "rejected", index, problems: [diagnostic(path, message)] };
}

function parseEntityItem(
  raw: Record<string, unknown>,
  index: number,
): ItemConfig {
  const base = `items[${index}]`;
  const entity = raw.entity;
  if (entity === undefined || entity === null || entity === "")
    return rejected(index, `${base}.entity`, "is required");
  if (!isValidEntityId(entity))
    return rejected(index, `${base}.entity`, "Invalid entity ID");

  const icon = normalizeIcon(raw.icon, `${base}.icon`);
  const name = normalizeName(raw.name, `${base}.name`);
  const color = normalizeColor(raw.color, `${base}.color`);
  const active = normalizeActiveStates(
    raw.active_states,
    `${base}.active_states`,
  );
  const content = normalizeStateContent(
    raw.state_content,
    `${base}.state_content`,
  );
  const common = parseCommonFields(
    raw,
    base,
    entity,
    effectiveActiveStates(entity, active.value) !== undefined,
  );
  return {
    kind: "entity",
    index,
    entityId: entity,
    icon: icon.value,
    name: name.value,
    color: color.value,
    activeStates: active.value,
    chip: content.value === "state",
    hideWhenInactive: common.hideWhenInactive,
    visibility: common.visibility,
    tap: common.tap,
    styleVars: common.styleVars,
    problems: [
      ...[icon, name, color, active, content].flatMap((f) =>
        f.problem ? [f.problem] : [],
      ),
      ...common.tapProblems,
      ...common.hideProblems,
      ...common.visibilityProblems,
      ...common.styleProblems,
    ],
  };
}

function parseItem(raw: unknown, index: number): ItemConfig {
  const base = `items[${index}]`;
  if (!isRecord(raw))
    return rejected(index, base, "must be an object with a type");
  switch (raw.type) {
    case "entity":
      return parseEntityItem(raw, index);
    case "template":
      return parseTemplateItem(raw, index);
    case undefined:
    case null:
      return rejected(
        index,
        `${base}.type`,
        "is required (entity or template)",
      );
    default:
      return rejected(
        index,
        `${base}.type`,
        `unsupported item type ${JSON.stringify(raw.type)}; use entity or template`,
      );
  }
}

function parseAlignment(raw: unknown, problems: Problem[]): Alignment {
  if (raw === undefined || raw === null || raw === "start") return "start";
  if (raw === "end") return "end";
  problems.push({
    level: "warning",
    path: "alignment",
    message: "must be start or end; start is used",
  });
  return "start";
}

function parseItemHeight(
  raw: unknown,
  problems: Problem[],
): number | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) return raw;
  problems.push({
    level: "warning",
    path: "item_height",
    message:
      "must be a positive number of pixels; the automatic height is used",
  });
  return undefined;
}

/**
 * Parse a status feature object without modifying it. Throws only when the
 * feature object itself is malformed, because the host replaces the whole
 * feature with an error box when `setConfig` throws; every item problem is
 * recorded instead so sibling items keep working.
 */
export function parseStatusConfig(raw: unknown): StatusConfig {
  if (!isRecord(raw))
    throw new Error("The status feature configuration must be an object");
  if (raw.type !== statusFeatureType)
    throw new Error(`type: must be ${statusFeatureType}`);
  if (
    raw.items !== undefined &&
    raw.items !== null &&
    !Array.isArray(raw.items)
  )
    throw new Error("items: must be a list");

  const problems: Problem[] = [];
  const alignment = parseAlignment(raw.alignment, problems);
  const itemHeight = parseItemHeight(raw.item_height, problems);
  const style = parseStyleEntries(raw.style_vars, "style_vars");
  if (style.problem) problems.push(style.problem);
  let styleVars = style.entries;
  if (itemHeight !== undefined) {
    // `item_height` always wins, so the feature-local height values are
    // dropped before they are checked or applied, whatever order the
    // properties are set in.
    const dropped = dropHeightStyles(styleVars);
    if (dropped.removed) {
      styleVars = dropped.entries;
      problems.push({
        level: "warning",
        path: "item_height",
        message:
          "takes precedence over the height set in style_vars, which is ignored",
      });
    }
  }
  const items = ((raw.items as unknown[] | null | undefined) ?? []).map(
    (item, index) => parseItem(item, index),
  );
  return { alignment, itemHeight, styleVars, items, problems };
}
