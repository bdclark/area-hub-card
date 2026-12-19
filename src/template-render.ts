import "ha-nunjucks";
import type { renderTemplate } from "ha-nunjucks";

type TemplateHass = Parameters<typeof renderTemplate>[0];

interface TemplateEnvironment {
  opts: Record<string, unknown>;
  renderString(template: string, context: object): string;
}

interface SharedTemplates {
  env?: TemplateEnvironment;
  hass?: TemplateHass;
}

function sharedTemplates(): SharedTemplates | undefined {
  return (globalThis as { haNunjucks?: SharedTemplates }).haNunjucks;
}

/** The package returns raw template text when its shared environment is absent. */
export function isTemplateEngineReady(): boolean {
  return sharedTemplates()?.env != null;
}

/**
 * Render CSS as text, preserving literal entities, safe strings and CSS escapes.
 * Inherit the package's helpers and loaders, but give this render its own options:
 * changing shared autoescape would affect other cards, and decoding HTML after
 * rendering would also change literal text that the engine never escaped.
 */
export function renderTemplateValue(
  hass: TemplateHass,
  template: string,
  context: Readonly<Record<string, unknown>> = {},
): string | boolean | undefined {
  const shared = sharedTemplates();
  if (!shared?.env) return undefined;
  const env: TemplateEnvironment = Object.create(shared.env);
  env.opts = { ...shared.env.opts, autoescape: false };

  // HA helpers read the current hass from the package's shared object.
  shared.hass = hass;
  const states: Record<string, Record<string, unknown>> = {};
  if (template.includes("_states")) {
    for (const [entityId, state] of Object.entries(hass.states)) {
      const [domain, id] = entityId.split(".");
      if (domain && id) (states[domain] ??= {})[id] = state;
    }
  }
  return interpretTemplateResult(
    env.renderString(template, { ...context, hass, _states: states }),
  );
}

/**
 * Normalize rendered text, or a literal string written where a template is
 * allowed, the way ha-nunjucks does: trim it, treat `None`, `null` and
 * `undefined` as empty, and read `true`/`false` in any case as booleans.
 */
export function interpretTemplateResult(raw: string): string | boolean {
  const rendered = raw.trim();
  if (["undefined", "null", "None"].includes(rendered)) return "";
  const lower = rendered.toLowerCase();
  if (lower === "true" || lower === "false") return lower === "true";
  return rendered;
}
