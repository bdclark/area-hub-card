import { AreaHubConfig, isRecord } from "../card/config";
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

/** One rejected entry: where it is, and what is wrong with it. */
export interface StyleVarProblem {
  path: string;
  message: string;
}

export interface ResolvedStyleVars {
  values: ReadonlyMap<string, string>;
  /** `path: message` text, in the card editor's format. */
  warnings: string[];
  /** The same warnings with the path kept apart, for structured reporting. */
  problems: StyleVarProblem[];
}

interface StyleValue {
  key: string;
  value?: string;
  problem?: StyleVarProblem;
}

export interface PreparedStyleVars {
  /** `context` adds variables to every template, as `entity` does on an item. */
  resolve(
    hass: unknown,
    context?: Readonly<Record<string, unknown>>,
  ): ResolvedStyleVars;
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
    problem: { path, message },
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
    ([key, configured]): ((
      hass: unknown,
      context?: Readonly<Record<string, unknown>>,
    ) => StyleValue) => {
      const path = `${basePath}[${JSON.stringify(key)}]`;
      const rule = schema.known[key];
      let fixed: StyleValue;
      if (!isCustomPropertyName(key))
        fixed = {
          key,
          problem: { path, message: "invalid CSS custom-property name" },
        };
      else if (schema.rejected && key in schema.rejected)
        fixed = { key, problem: { path, message: schema.rejected[key] ?? "" } };
      else if (typeof configured !== "string")
        fixed = { key, problem: { path, message: "value must be a string" } };
      else if (hasTemplateSyntax(configured)) {
        return (hass, context) => {
          if (!isRecord(hass)) return { key };
          try {
            const rendered = renderTemplateValue(
              hass as unknown as Parameters<typeof renderTemplateValue>[0],
              configured,
              // Without a context the call stays what the card always made.
              ...(context ? [context] : []),
            );
            if (rendered === undefined) return { key };
            return checkedValue(key, path, rendered, rule);
          } catch {
            return {
              key,
              problem: { path, message: "template could not be rendered" },
            };
          }
        };
      } else fixed = checkedValue(key, path, configured, rule);
      return () => fixed;
    },
  );
  return {
    resolve(hass, context) {
      const values = new Map<string, string>();
      const warnings: string[] = [];
      const problems: StyleVarProblem[] = [];
      for (const entry of prepared) {
        const { key, value, problem } = entry(hass, context);
        if (value !== undefined) values.set(key, value);
        if (problem) {
          problems.push(problem);
          warnings.push(`${problem.path}: ${problem.message}`);
        }
      }
      return { values, warnings, problems };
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
