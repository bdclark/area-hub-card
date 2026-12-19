import { renderTemplateValue } from "../template-render";
import { resolveThemeColor } from "../theme-color";
import type { Problem } from "./problems";
import type { ActiveRule, TemplateField } from "./template-item-config";

/** ha-nunjucks reads the whole `hass` object, so the renderer takes it as is. */
type RenderHass = Parameters<typeof renderTemplateValue>[0];

/** The variables every template on an item can read. */
export interface TemplateContext {
  /** The item's `entity`, when valid; the variable holds the entity ID. */
  entity?: string;
}

/** What one field produced; `undefined` means the field's fallback applies. */
interface Rendered<T> {
  value: T | undefined;
  problem?: Problem | undefined;
}

function warning(path: string, message: string): Problem {
  return { level: "warning", path, message };
}

/**
 * Render one template. A render error is this field's warning only, so the
 * item's other fields, other items, and the host keep working. The renderer
 * normalizes results (trimmed, nullish to empty, `true`/`false` to boolean).
 */
function render(
  hass: unknown,
  source: string,
  context: TemplateContext,
  path: string,
  fallback: string,
): { result: string | boolean | undefined; problem?: Problem | undefined } {
  try {
    // The caller has checked the engine, so `undefined` is only a race with
    // another card removing it; treat it as empty rather than as an error.
    const result = renderTemplateValue(
      hass as RenderHass,
      source,
      context.entity ? { entity: context.entity } : {},
    );
    return { result };
  } catch {
    return {
      result: undefined,
      problem: warning(path, `template could not be rendered; ${fallback}`),
    };
  }
}

/** A literal or rendered string field; booleans are the caller's concern. */
function renderField(
  hass: unknown,
  field: TemplateField,
  context: TemplateContext,
  path: string,
  fallback: string,
): { result: string | boolean | undefined; problem?: Problem | undefined } {
  switch (field.kind) {
    case "literal":
      return { result: field.value };
    case "template":
      return render(hass, field.source, context, path, fallback);
    default:
      // A parse-time warning already explains an invalid field.
      return { result: undefined };
  }
}

/** `icon`: empty falls back silently; `true` and `false` are not icons. */
export function renderIcon(
  hass: unknown,
  field: TemplateField,
  context: TemplateContext,
  path: string,
): Rendered<string> {
  const fallback = "the default icon is used";
  const { result, problem } = renderField(hass, field, context, path, fallback);
  if (typeof result === "boolean")
    return {
      value: undefined,
      problem: warning(path, `rendered ${result}, not an icon; ${fallback}`),
    };
  return { value: result || undefined, problem };
}

/** `name`: empty falls back silently; a boolean reads as its lowercase text. */
export function renderName(
  hass: unknown,
  field: TemplateField,
  context: TemplateContext,
  path: string,
): Rendered<string> {
  const { result, problem } = renderField(
    hass,
    field,
    context,
    path,
    "the default name is used",
  );
  if (typeof result === "boolean") return { value: String(result) };
  return { value: result || undefined, problem };
}

/**
 * `text`: displayed as rendered, a boolean as lowercase text. Undefined means
 * the chip shows its `—`, whether the result was empty or the render failed.
 */
export function renderText(
  hass: unknown,
  field: TemplateField,
  context: TemplateContext,
  path: string,
): Rendered<string> {
  const { result, problem } = renderField(
    hass,
    field,
    context,
    path,
    "the chip shows —",
  );
  if (typeof result === "boolean") return { value: String(result) };
  return { value: result || undefined, problem };
}

/**
 * `color`: a literal was resolved when parsed; a rendered value follows the
 * same rule after trimming. An empty result is a deliberate fallback; a
 * boolean or an unusable color warns.
 */
export function renderColor(
  hass: unknown,
  field: TemplateField,
  context: TemplateContext,
  path: string,
): Rendered<string> {
  const fallback = "the default color is used";
  if (field.kind === "literal") return { value: field.value };
  const { result, problem } = renderField(hass, field, context, path, fallback);
  if (result === undefined || result === "")
    return { value: undefined, problem };
  const css =
    typeof result === "string" ? resolveThemeColor(result) : undefined;
  if (css) return { value: css };
  return {
    value: undefined,
    problem: warning(
      path,
      typeof result === "boolean"
        ? `rendered ${result}, not a color; ${fallback}`
        : `rendered ${JSON.stringify(result)}, which is not a theme color name or CSS color; ${fallback}`,
    ),
  };
}

/** The active rule's current result; undefined means a plain item. */
export interface ActiveResult {
  active: boolean;
  /** False for an unusable value, which renders inactive but is not confirmed. */
  valid: boolean;
}

/**
 * `active`: a boolean result is the answer. Any other rendered text, an empty
 * result, and a render error make the item inactive with a warning; no other
 * string is read as truthy.
 */
export function renderActive(
  hass: unknown,
  rule: ActiveRule,
  context: TemplateContext,
  path: string,
): { value: ActiveResult | undefined; problem?: Problem | undefined } {
  const inactive = (message: string) => ({
    value: { active: false, valid: false },
    problem: warning(path, `${message}; the item is inactive`),
  });
  switch (rule.kind) {
    case "none":
      return { value: undefined };
    case "fixed":
      return { value: { active: rule.value, valid: true } };
    case "invalid":
      // Its warning was recorded when the configuration was parsed.
      return { value: { active: false, valid: false } };
    case "template": {
      const { result, problem } = render(
        hass,
        rule.source,
        context,
        path,
        "the item is inactive",
      );
      if (problem) return { value: { active: false, valid: false }, problem };
      if (typeof result === "boolean")
        return { value: { active: result, valid: true } };
      return inactive(
        result
          ? `rendered ${JSON.stringify(result)}, not true or false`
          : "rendered nothing, not true or false",
      );
    }
  }
}
