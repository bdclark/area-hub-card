import { AreaHubConfig, isRecord } from "./config";
import { isCustomPropertyName, supportsCssValue } from "./css-support";
import { hasTemplateSyntax } from "./template-syntax";
import { renderTemplateValue } from "./template-render";

/** How one known variable is validated. */
export interface StyleVarRule {
  /** CSS property the value is checked against with the browser. */
  property?: string;
  /** Extra check for values the browser cannot judge; returns a problem. */
  validate?: (value: string) => string | undefined;
}

/** The variables one scope knows, and keys it refuses outright. */
export interface StyleVarSchema {
  known: Readonly<Record<string, StyleVarRule>>;
  /** Key to the warning shown when that key is set at this scope. */
  rejected?: Readonly<Record<string, string>>;
}

const cardProperties: Readonly<Record<string, string>> = {
  "--area-hub-card-primary-font-size": "font-size",
  "--area-hub-card-primary-font-weight": "font-weight",
  "--area-hub-card-primary-color": "color",
  "--area-hub-card-secondary-font-size": "font-size",
  "--area-hub-card-secondary-font-weight": "font-weight",
  "--area-hub-card-secondary-color": "color",
  "--area-hub-card-icon-size": "width",
  "--area-hub-card-icon-container-size": "width",
  "--area-hub-card-main-row-min-height": "min-height",
  "--area-hub-card-background": "background",
  "--area-hub-card-border-color": "border-color",
};

export const cardStyleVarSchema: StyleVarSchema = {
  known: Object.fromEntries(
    Object.entries(cardProperties).map(([key, property]) => [
      key,
      { property },
    ]),
  ),
};

export interface ResolvedStyleVars {
  values: ReadonlyMap<string, string>;
  warnings: string[];
}

interface StyleValue {
  key: string;
  value?: string;
  warning?: string;
}

export interface PreparedStyleVars {
  resolve(hass: unknown): ResolvedStyleVars;
}

function checkedValue(
  key: string,
  path: string,
  rendered: unknown,
  rule: StyleVarRule | undefined,
): StyleValue {
  const property = rule?.property;
  const invalid = (message: string): StyleValue => ({
    key,
    warning: `${path}: ${message}`,
  });
  if (rendered == null) return invalid("rendered value is empty");
  if (typeof rendered === "number" && !Number.isFinite(rendered))
    return invalid("rendered value must be finite");
  if (
    typeof rendered !== "string" &&
    typeof rendered !== "number" &&
    typeof rendered !== "boolean"
  )
    return invalid("rendered value is invalid");
  if (typeof rendered === "boolean" && property)
    return invalid(`rendered value is invalid for ${property}`);
  const value = String(rendered);
  if (!value.trim()) return invalid("rendered value is empty");
  if (property && !supportsCssValue(property, value))
    return invalid(`rendered value is invalid for ${property}`);
  const problem = rule?.validate?.(value);
  if (problem) return invalid(problem);
  return { key, value };
}

// Prepare once per configuration, without caching mutable HA state across updates.
// Static CSS checks are independent of state; template results still need validation.
export function prepareStyleVars(
  entries: Readonly<Record<string, unknown>> = {},
  schema: StyleVarSchema = cardStyleVarSchema,
  basePath = "style_vars",
): PreparedStyleVars {
  const prepared = Object.entries(entries).map(
    ([key, configured]): ((hass: unknown) => StyleValue) => {
      const path = `${basePath}[${JSON.stringify(key)}]`;
      const rule = schema.known[key];
      let fixed: StyleValue;
      if (!isCustomPropertyName(key))
        fixed = { key, warning: `${path}: invalid CSS custom-property name` };
      else if (schema.rejected && key in schema.rejected)
        fixed = { key, warning: `${path}: ${schema.rejected[key]}` };
      else if (typeof configured !== "string")
        fixed = { key, warning: `${path}: value must be a string` };
      else if (hasTemplateSyntax(configured)) {
        return (hass) => {
          if (!isRecord(hass)) return { key };
          try {
            const rendered = renderTemplateValue(
              hass as unknown as Parameters<typeof renderTemplateValue>[0],
              configured,
            );
            if (rendered === undefined) return { key };
            return checkedValue(key, path, rendered, rule);
          } catch {
            return { key, warning: `${path}: template could not be rendered` };
          }
        };
      } else fixed = checkedValue(key, path, configured, rule);
      return () => fixed;
    },
  );
  return {
    resolve(hass) {
      const values = new Map<string, string>();
      const warnings: string[] = [];
      for (const entry of prepared) {
        const { key, value, warning } = entry(hass);
        if (value !== undefined) values.set(key, value);
        if (warning) warnings.push(warning);
      }
      return { values, warnings };
    },
  };
}

export function resolveStyleVars(
  config: AreaHubConfig,
  hass: unknown,
): ResolvedStyleVars {
  return prepareStyleVars(config.style_vars).resolve(hass);
}

export function applyStyleVars(
  element: HTMLElement,
  previous: ReadonlyMap<string, string>,
  next: ReadonlyMap<string, string>,
): void {
  for (const key of previous.keys()) {
    if (!next.has(key)) element.style.removeProperty(key);
  }
  for (const [key, value] of next) {
    if (previous.get(key) !== value) element.style.setProperty(key, value);
  }
}
