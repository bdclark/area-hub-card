import type { StyleVarRule, StyleVarSchema } from "../shared/style-vars";
import type { StyleEntries } from "./common-fields";

const prefix = "--area-hub-status-";

/** Variables both scopes accept, each with the property its value is checked as. */
const sharedProperties: Readonly<Record<string, string>> = {
  "icon-size": "width",
  "font-size": "font-size",
  "chip-padding": "padding-inline",
  "chip-max-width": "max-width",
  "active-color": "color",
  "active-icon-color": "color",
  "inactive-color": "color",
  "plain-color": "color",
  "text-color": "color",
  "neutral-background": "background-color",
  "item-border": "border",
};

/** Geometry shared by every item in a row, so only the feature may set it. */
const featureProperties: Readonly<Record<string, string>> = {
  [`${prefix}item-height`]: "height",
  [`${prefix}gap`]: "gap",
  [`${prefix}border-radius`]: "border-radius",
  "--feature-height": "height",
  "--feature-button-spacing": "gap",
  "--feature-border-radius": "border-radius",
};

/**
 * Browser-time substitution cannot be judged until the browser resolves it, so
 * such values are accepted, as for the card's own variables.
 */
const hasSubstitution = (value: string) => /\b(?:var|env)\(/i.test(value);

/**
 * CSS.supports("opacity", …) accepts out-of-range values and percentages, and
 * the active background multiplies the value by 100%, so only a plain number
 * from 0 through 1 is usable.
 */
function validateOpacity(value: string): string | undefined {
  if (hasSubstitution(value)) return undefined;
  const text = value.trim();
  if (/^(?:\d+\.?\d*|\.\d+)$/.test(text)) {
    const number = Number(text);
    if (number >= 0 && number <= 1) return undefined;
  }
  return "value must be a plain number from 0 through 1";
}

const opacityRule: StyleVarRule = { validate: validateOpacity };

const sharedKnown: Record<string, StyleVarRule> = {
  ...Object.fromEntries(
    Object.entries(sharedProperties).map(([suffix, property]) => [
      `${prefix}${suffix}`,
      { property },
    ]),
  ),
  [`${prefix}active-background-opacity`]: opacityRule,
};

export const featureStyleSchema: StyleVarSchema = {
  known: {
    ...sharedKnown,
    ...Object.fromEntries(
      Object.entries(featureProperties).map(([key, property]) => [
        key,
        { property },
      ]),
    ),
  },
};

export const itemStyleSchema: StyleVarSchema = {
  known: sharedKnown,
  rejected: Object.fromEntries(
    Object.keys(featureProperties).map((key) => [
      key,
      "not allowed at item scope",
    ]),
  ),
};

/** The two variables `item_height` replaces, whichever one a theme would use. */
const heightKeys = ["--feature-height", `${prefix}item-height`];

/** Remove the height values `item_height` overrides; the input is unchanged. */
export function dropHeightStyles(entries: StyleEntries): {
  entries: StyleEntries;
  removed: boolean;
} {
  const removed = heightKeys.some((key) => key in entries);
  if (!removed) return { entries, removed };
  return {
    entries: Object.fromEntries(
      Object.entries(entries).filter(([key]) => !heightKeys.includes(key)),
    ),
    removed,
  };
}
