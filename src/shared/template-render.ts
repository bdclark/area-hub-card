import "ha-nunjucks";
import type { renderTemplate } from "ha-nunjucks";
import { interpretTemplateResult } from "./template-syntax";

export { interpretTemplateResult };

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

type StatesByDomain = Readonly<
  Record<string, Readonly<Record<string, unknown>>>
>;

/**
 * The per-domain map costs O(all entities), and a card can render several
 * templates per update. Home Assistant's websocket library copies the states
 * object before applying any change, so one `hass.states` identity is one
 * immutable snapshot and its map can be shared. The map is frozen so a
 * template cannot leak edits into later renders.
 */
const statesByDomainCache = new WeakMap<object, StatesByDomain>();

function statesByDomain(source: TemplateHass["states"]): StatesByDomain {
  const cached = statesByDomainCache.get(source);
  if (cached) return cached;
  const domains: Record<string, Record<string, unknown>> = {};
  for (const [entityId, state] of Object.entries(source)) {
    const [domain, id] = entityId.split(".");
    if (domain && id) (domains[domain] ??= {})[id] = state;
  }
  for (const entities of Object.values(domains)) Object.freeze(entities);
  const map = Object.freeze(domains);
  statesByDomainCache.set(source, map);
  return map;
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
  return interpretTemplateResult(
    env.renderString(template, {
      ...context,
      hass,
      _states: template.includes("_states") ? statesByDomain(hass.states) : {},
    }),
  );
}
