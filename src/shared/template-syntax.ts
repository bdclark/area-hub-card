/**
 * Whether a string is a template: `{{ }}` or `{% %}`, including across line
 * breaks, which the `ha-nunjucks` package's own `hasTemplate` check misses.
 * Card `style_vars` and the status feature share this one detection. It lives
 * apart from the renderer so configuration parsing never loads the engine.
 */
export function hasTemplateSyntax(value: string): boolean {
  return /{{.*?}}|{%.*?%}/s.test(value);
}

/**
 * Normalize rendered text, or a literal string written where a template is
 * allowed, the way ha-nunjucks does: trim it, treat `None`, `null` and
 * `undefined` as empty, and read `true`/`false` in any case as booleans.
 * It lives here, apart from the renderer, so configuration parsing never loads
 * the engine.
 */
export function interpretTemplateResult(raw: string): string | boolean {
  const rendered = raw.trim();
  if (["undefined", "null", "None"].includes(rendered)) return "";
  const lower = rendered.toLowerCase();
  if (lower === "true" || lower === "false") return lower === "true";
  return rendered;
}
