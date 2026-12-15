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

export function resolveStyleVars(
  config: AreaHubConfig,
  hass: unknown,
): ResolvedStyleVars {
  const values = new Map<string, string>();
  const warnings: string[] = [];
  const entries = config.style_vars ?? {};
  for (const [key, configured] of Object.entries(entries)) {
    const path = `style_vars[${JSON.stringify(key)}]`;
    if (!isCustomProperty(key)) {
      warnings.push(`${path}: invalid CSS custom-property name`);
      continue;
    }
    if (typeof configured !== "string") {
      warnings.push(`${path}: value must be a string`);
      continue;
    }

    let rendered: unknown = configured;
    try {
      if (isRecord(hass) && /{{.*?}}|{%.*?%}/s.test(configured)) {
        rendered = renderTemplate(
          hass as unknown as Parameters<typeof renderTemplate>[0],
          configured,
          undefined,
          // Detection above includes line breaks; the package's default check
          // does not, so let the template engine parse the detected template.
          false,
        );
      } else if (/{{.*?}}|{%.*?%}/s.test(configured)) {
        continue;
      }
    } catch {
      warnings.push(`${path}: template could not be rendered`);
      continue;
    }

    if (rendered === null || rendered === undefined) {
      warnings.push(`${path}: rendered value is empty`);
      continue;
    }
    if (typeof rendered === "number" && !Number.isFinite(rendered)) {
      warnings.push(`${path}: rendered value must be finite`);
      continue;
    }
    if (
      typeof rendered !== "string" &&
      typeof rendered !== "number" &&
      typeof rendered !== "boolean"
    ) {
      warnings.push(`${path}: rendered value is invalid`);
      continue;
    }
    if (typeof rendered === "boolean" && key in cardProperties) {
      warnings.push(
        `${path}: rendered value is invalid for ${cardProperties[key]}`,
      );
      continue;
    }
    const value = String(rendered);
    if (!value.trim()) {
      warnings.push(`${path}: rendered value is empty`);
      continue;
    }
    const property = cardProperties[key];
    if (property && !supports(property, value)) {
      warnings.push(`${path}: rendered value is invalid for ${property}`);
      continue;
    }
    values.set(key, value);
  }
  return { values, warnings };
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
