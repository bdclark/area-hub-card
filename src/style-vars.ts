import { renderTemplate } from "ha-nunjucks";
import { AreaHubConfig, isRecord } from "./config";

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

export interface ResolvedStyleVars {
  values: ReadonlyMap<string, string>;
  warnings: string[];
}

function isCustomProperty(key: string): boolean {
  // CSS.supports rejects malformed property names in the browser. The regexp
  // covers the same ordinary identifier forms in test environments without it.
  if (typeof CSS !== "undefined" && typeof CSS.supports === "function") {
    return CSS.supports(key, "initial") && key.startsWith("--");
  }
  return /^--(?:[A-Za-z_]|[^\p{ASCII}])(?:[A-Za-z0-9_-]|[^\p{ASCII}])*$/u.test(
    key,
  );
}

function supports(property: string, value: string): boolean {
  if (typeof CSS !== "undefined" && typeof CSS.supports === "function") {
    return CSS.supports(property, value);
  }
  const probe = document.createElement("div");
  probe.style.setProperty(property, value);
  return probe.style.getPropertyValue(property) !== "";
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
): StyleValue {
  const property = cardProperties[key];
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
  if (property && !supports(property, value))
    return invalid(`rendered value is invalid for ${property}`);
  return { key, value };
}

// Prepare once per configuration, without caching mutable HA state across updates.
// Static CSS checks are independent of state; template results still need validation.
export function prepareStyleVars(
  entries: Readonly<Record<string, unknown>> = {},
): PreparedStyleVars {
  const prepared = Object.entries(entries).map(
    ([key, configured]): ((hass: unknown) => StyleValue) => {
      const path = `style_vars[${JSON.stringify(key)}]`;
      let fixed: StyleValue;
      if (!isCustomProperty(key))
        fixed = { key, warning: `${path}: invalid CSS custom-property name` };
      else if (typeof configured !== "string")
        fixed = { key, warning: `${path}: value must be a string` };
      else if (/{{.*?}}|{%.*?%}/s.test(configured)) {
        return (hass) => {
          if (!isRecord(hass)) return { key };
          try {
            // Detection includes line breaks, unlike the package's default check.
            return checkedValue(
              key,
              path,
              renderTemplate(
                hass as unknown as Parameters<typeof renderTemplate>[0],
                configured,
                undefined,
                false,
              ),
            );
          } catch {
            return { key, warning: `${path}: template could not be rendered` };
          }
        };
      } else fixed = checkedValue(key, path, configured);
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
