import { renderTemplate } from "ha-nunjucks";

type TemplateHass = Parameters<typeof renderTemplate>[0];

/**
 * ha-nunjucks publishes its shared environment on `window.haNunjucks.env`
 * asynchronously after import. Until then `renderTemplate` returns the raw
 * template text, which must not be mistaken for a rendered value.
 */
export function isTemplateEngineReady(): boolean {
  const shared = (globalThis as { haNunjucks?: { env?: unknown } }).haNunjucks;
  return shared?.env != null;
}

const entities: Readonly<Record<string, string>> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
};

/**
 * Reverse the escaping Nunjucks applies to `{{ }}` output. ha-nunjucks
 * configures its shared environment with autoescape on; turning it off would
 * change rendering for every other card using that environment, so results are
 * decoded here instead. A single pass keeps `&amp;lt;` as the literal `&lt;`
 * the expression produced.
 */
export function decodeTemplateEntities(value: string): string {
  return value.replace(
    /&(?:amp|lt|gt|quot|#39);/g,
    (entity) => entities[entity] ?? entity,
  );
}

/**
 * Render a template that is known to contain template syntax. Returns
 * `undefined` while the engine is not ready. Boolean results are passed
 * through so callers can apply their own handling.
 */
export function renderTemplateValue(
  hass: TemplateHass,
  template: string,
): string | boolean | undefined {
  if (!isTemplateEngineReady()) return undefined;
  // validate=false: the caller's detection includes line breaks, unlike the
  // package's default check.
  const rendered = renderTemplate(hass, template, undefined, false);
  return typeof rendered === "string"
    ? decodeTemplateEntities(rendered)
    : rendered;
}
