import { isRecord } from "../../shared/is-record";
import { hasTemplateSyntax } from "../../shared/template-syntax";
import { resolveThemeColor } from "../../shared/theme-color";
import type { NamePart } from "../../shared/hass";
import { type Problem, warning } from "../problems";

export type ItemName =
  { kind: "text"; value: string } | { kind: "parts"; parts: NamePart[] };

/** A normalized field plus the warning, if any, that explains a fallback. */
export interface Field<T> {
  value: T | undefined;
  problem?: Problem;
}

const omitted = <T>(): Field<T> => ({ value: undefined });

function warn<T>(path: string, message: string): Field<T> {
  return { value: undefined, problem: warning(path, message) };
}

/**
 * Template syntax is never rendered or shown on an entity item; the field uses
 * its automatic default and the saved value stays, so switching the item back
 * to a template item restores it. Template items parse their own fields.
 */
function templateWarning<T>(raw: unknown, path: string): Field<T> | undefined {
  if (typeof raw !== "string" || !hasTemplateSyntax(raw)) return undefined;
  return warn(
    path,
    "Templates work only on template items; change the item type or remove the template.",
  );
}

/** `icon`: a string, with blank meaning automatic. */
export function normalizeIcon(raw: unknown, path: string): Field<string> {
  if (raw === undefined || raw === null) return omitted();
  const template = templateWarning<string>(raw, path);
  if (template) return template;
  if (typeof raw !== "string")
    return warn(path, "must be a string; the automatic icon is used");
  return raw.trim() ? { value: raw.trim() } : omitted();
}

/**
 * `color`: a Home Assistant theme color name or a CSS color, as `computeCssColor`
 * reads it. A blank literal counts as omitted, like a cleared editor field.
 * A valid value is passed through as written, without trimming.
 */
export function normalizeColor(raw: unknown, path: string): Field<string> {
  if (raw === undefined || raw === null) return omitted();
  if (typeof raw === "string" && !raw.trim()) return omitted();
  const template = templateWarning<string>(raw, path);
  if (template) return template;
  const css = resolveThemeColor(raw);
  return css
    ? { value: css }
    : warn(
        path,
        "is not a theme color name or CSS color; the default color is used",
      );
}

const namePartTypes = new Set(["entity", "device", "area", "floor"]);

function namePart(raw: unknown): NamePart | undefined {
  if (!isRecord(raw)) return undefined;
  if (typeof raw.type === "string" && namePartTypes.has(raw.type))
    return { type: raw.type as "entity" | "device" | "area" | "floor" };
  if (raw.type === "text" && typeof raw.text === "string")
    return { type: "text", text: raw.text };
  return undefined;
}

/**
 * `name`: a string used as entered, or one name part or a list of them, as on
 * Home Assistant's Tile card. Anything malformed uses the default name.
 */
export function normalizeName(raw: unknown, path: string): Field<ItemName> {
  if (raw === undefined || raw === null) return omitted();
  const template = templateWarning<ItemName>(raw, path);
  if (template) return template;
  if (typeof raw === "string")
    return raw.trim() ? { value: { kind: "text", value: raw } } : omitted();
  const list = Array.isArray(raw) ? raw : [raw];
  // A text part is shown as written, so it follows the same rule as a string.
  const templatePart = list.find(
    (part) =>
      isRecord(part) &&
      part.type === "text" &&
      typeof part.text === "string" &&
      hasTemplateSyntax(part.text),
  );
  if (templatePart)
    return warn(
      path,
      "Templates work only on template items; change the item type or remove the template.",
    );
  const parts = list.map(namePart);
  if (list.length > 0 && parts.every((part) => part !== undefined))
    return { value: { kind: "parts", parts: parts as NamePart[] } };
  return warn(
    path,
    "must be text or name parts (entity, device, area, floor, or text); the default name is used",
  );
}

/**
 * `active_states`: a list of raw state strings, or one string. Numbers read as
 * their string form. One invalid entry invalidates the whole field, because
 * dropping entries would change what the list means; the field is then
 * treated as omitted. `[]` is valid and makes the item plain.
 */
export function normalizeActiveStates(
  raw: unknown,
  path: string,
): Field<string[]> {
  if (raw === undefined || raw === null) return omitted();
  const list = Array.isArray(raw) ? raw : [raw];
  const states: string[] = [];
  for (const [index, entry] of list.entries()) {
    const entryPath = Array.isArray(raw) ? `${path}[${index}]` : path;
    if (typeof entry === "string") states.push(entry);
    else if (typeof entry === "number" && Number.isFinite(entry))
      states.push(String(entry));
    else if (typeof entry === "boolean")
      return warn(
        entryPath,
        `YAML read this as ${entry}; quote "on" and "off" (and "yes" and "no"); the domain default is used`,
      );
    else
      return warn(
        entryPath,
        "must be a state string; the domain default is used",
      );
  }
  return { value: states };
}

/**
 * `state_content`: the Tile card's key, a string or a list. Only `state` is
 * supported, so a chip is `state` or `[state]`. Everything else, including
 * `[]`, other Home Assistant values, and non-strings, warns and leaves the item
 * an indicator; the saved value is never modified.
 */
export function normalizeStateContent(
  raw: unknown,
  path: string,
): Field<"state"> {
  if (raw === undefined || raw === null) return omitted();
  // Unlike `state`, a blank `state_content: ""` is not treated as omitted, and
  // a duplicate such as [state, state] is not collapsed: both warn and stay
  // indicators, because only `state` or [state] is supported.
  const list = Array.isArray(raw) ? raw : [raw];
  if (list.length === 1 && list[0] === "state") return { value: "state" };
  return warn(
    path,
    'only "state" is supported; the item is shown as an indicator',
  );
}
