import { supportsCssValue } from "./css-support";

/** Home Assistant's 25 theme color names, as the Tile card's color picker offers. */
export const themeColorNames: ReadonlySet<string> = new Set([
  "primary",
  "accent",
  "red",
  "pink",
  "purple",
  "deep-purple",
  "indigo",
  "blue",
  "light-blue",
  "cyan",
  "teal",
  "green",
  "light-green",
  "lime",
  "yellow",
  "amber",
  "orange",
  "deep-orange",
  "brown",
  "light-grey",
  "grey",
  "dark-grey",
  "blue-grey",
  "black",
  "white",
]);

/** Names Home Assistant resolves in YAML but its picker does not list. */
const yamlOnlyColorNames: ReadonlySet<string> = new Set([
  "primary-text",
  "secondary-text",
  "disabled",
]);

/**
 * Resolve a color the way Home Assistant's `computeCssColor` does: a theme name
 * becomes its `--<name>-color` variable, and any other value must be a CSS
 * color the browser accepts. Returns undefined for anything else, including
 * the picker's `state` and `none` values and blank text, so callers can warn
 * and use their default.
 */
export function resolveThemeColor(value: unknown): string | undefined {
  if (typeof value !== "string" || !value.trim()) return undefined;
  if (themeColorNames.has(value) || yamlOnlyColorNames.has(value))
    return `var(--${value}-color)`;
  return supportsCssValue("color", value) ? value : undefined;
}
