import { isRecord } from "../config";
import { isValidEntityId } from "../entity-id";
import { hasTemplateSyntax, interpretTemplateResult } from "../template-syntax";
import { normalizeColor, normalizeIcon } from "./entity-fields";
import type { Problem } from "./problems";
import { type TapConfig, parseTapAction } from "./tap-action";
import type { Condition } from "./conditions";
import { parseHideWhenInactive, parseVisibility } from "./visibility-config";

/**
 * One templatable field after parsing. Literals are already validated, and a
 * template is kept as written for the renderer; `invalid` has a warning
 * recorded and always uses the field's fallback.
 */
export type TemplateField =
  | { kind: "omitted" }
  | { kind: "literal"; value: string }
  | { kind: "template"; source: string }
  | { kind: "invalid" };

/** A template item's active rule; `none` makes the item plain. */
export type ActiveRule =
  | { kind: "none" }
  | { kind: "fixed"; value: boolean }
  | { kind: "template"; source: string }
  /** A rule item whose value is unusable: inactive, with a warning. */
  | { kind: "invalid" };

export interface TemplateItemConfig {
  kind: "template";
  /** Position in the saved `items` list; paths and editor state refer to it. */
  index: number;
  /** Undefined when omitted or malformed; a malformed value is treated as omitted. */
  entityId: string | undefined;
  icon: TemplateField;
  name: TemplateField;
  color: TemplateField;
  text: TemplateField;
  /** Fixed by configuration: `text` is set, so the item stays a chip. */
  chip: boolean;
  active: ActiveRule;
  /** True only on a rule item; a plain item ignores the setting. */
  hideWhenInactive: boolean;
  /** Usable conditions only; the default entity is the item's `entity`. */
  visibility: Condition[];
  tap: TapConfig;
  problems: Problem[];
}

function warning(path: string, message: string): Problem {
  return { level: "warning", path, message };
}

type Literal = (value: string) => { field: TemplateField; problem?: Problem };

/**
 * Parse a field that accepts a template. A number reads as its string form;
 * a boolean or anything else that is not text is a warning that leaves the
 * field on its fallback. `fallback` finishes the warning's sentence.
 */
function parseField(
  raw: unknown,
  path: string,
  fallback: string,
  literal: Literal,
  problems: Problem[],
  objectHint = "",
): TemplateField {
  if (raw === undefined || raw === null) return { kind: "omitted" };
  const text =
    typeof raw === "number" && Number.isFinite(raw) ? String(raw) : raw;
  if (typeof text !== "string") {
    const hint = isRecord(raw) || Array.isArray(raw) ? objectHint : "";
    problems.push(
      warning(path, `must be text or a template; ${hint}${fallback}`),
    );
    return { kind: "invalid" };
  }
  if (hasTemplateSyntax(text)) return { kind: "template", source: text };
  const parsed = literal(text);
  if (parsed.problem) problems.push(parsed.problem);
  return parsed.field;
}

/** A blank literal counts as omitted, like a cleared editor field. */
const stringLiteral: Literal = (value) => ({
  field: value.trim() ? { kind: "literal", value } : { kind: "omitted" },
});

function fromNormalized(
  normalized: ReturnType<typeof normalizeIcon>,
): ReturnType<Literal> {
  if (normalized.problem)
    return { field: { kind: "invalid" }, problem: normalized.problem };
  return {
    field:
      normalized.value === undefined
        ? { kind: "omitted" }
        : { kind: "literal", value: normalized.value },
  };
}

/** `active`: the template active rule table, row by row. */
function parseActive(
  raw: unknown,
  path: string,
  problems: Problem[],
): ActiveRule {
  if (raw === undefined || raw === null) return { kind: "none" };
  if (typeof raw === "boolean") return { kind: "fixed", value: raw };
  if (typeof raw === "string") {
    if (!raw.trim()) return { kind: "none" };
    if (hasTemplateSyntax(raw)) return { kind: "template", source: raw };
    // A literal goes through the same reading as a rendered result, so a
    // value typed in the editor behaves like one a template produced.
    const value = interpretTemplateResult(raw);
    if (typeof value === "boolean") return { kind: "fixed", value };
    problems.push(
      warning(
        path,
        `must be true, false, or a template, not ${JSON.stringify(raw.trim())}; the item is inactive`,
      ),
    );
    return { kind: "invalid" };
  }
  problems.push(
    warning(path, "must be true, false, or a template; the item is inactive"),
  );
  return { kind: "invalid" };
}

/** `entity`: always literal; anything malformed is treated as omitted. */
function parseTemplateEntity(
  raw: unknown,
  path: string,
  problems: Problem[],
): string | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw === "string" && !raw.trim()) return undefined;
  if (isValidEntityId(raw)) return raw;
  problems.push(warning(path, "Invalid entity ID"));
  return undefined;
}

/**
 * Parse a template item without modifying it. It is never rejected: every
 * problem is a field warning, because a template item can show something
 * without its `entity`, and a bad field loses only its own value.
 */
export function parseTemplateItem(
  raw: Record<string, unknown>,
  index: number,
): TemplateItemConfig {
  const base = `items[${index}]`;
  const problems: Problem[] = [];
  const entityId = parseTemplateEntity(raw.entity, `${base}.entity`, problems);
  const icon = parseField(
    raw.icon,
    `${base}.icon`,
    "the default icon is used",
    (value) => fromNormalized(normalizeIcon(value, `${base}.icon`)),
    problems,
  );
  const name = parseField(
    raw.name,
    `${base}.name`,
    "the default name is used",
    stringLiteral,
    problems,
    "name parts work only on entity items; ",
  );
  const color = parseField(
    raw.color,
    `${base}.color`,
    "the default color is used",
    (value) => fromNormalized(normalizeColor(value, `${base}.color`)),
    problems,
  );
  const text = parseField(
    raw.text,
    `${base}.text`,
    "the chip shows —",
    stringLiteral,
    problems,
  );
  const active = parseActive(raw.active, `${base}.active`, problems);

  const tap = parseTapAction(raw.tap_action, `${base}.tap_action`);
  const hide = parseHideWhenInactive(
    raw.hide_when_inactive,
    `${base}.hide_when_inactive`,
  );
  const isRuleItem = active.kind !== "none";
  if (hide.problem) problems.push(hide.problem);
  else if (hide.value && !isRuleItem)
    problems.push(
      warning(
        `${base}.hide_when_inactive`,
        "is ignored because the item has no active rule",
      ),
    );
  const visibility = parseVisibility(
    raw.visibility,
    entityId,
    `${base}.visibility`,
  );
  return {
    kind: "template",
    index,
    entityId,
    icon,
    name,
    color,
    text,
    chip: text.kind !== "omitted",
    active,
    hideWhenInactive: hide.value && isRuleItem,
    visibility: visibility.conditions,
    tap: tap.tap,
    problems: [...problems, ...tap.problems, ...visibility.problems],
  };
}
