import {
  type PreparedStyleVars,
  type StyleVarSchema,
  prepareStyleVars,
} from "../shared/style-vars";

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

const cardStyleVarSchema: StyleVarSchema = {
  known: Object.fromEntries(
    Object.entries(cardProperties).map(([key, property]) => [
      key,
      { property },
    ]),
  ),
};

export function prepareCardStyleVars(
  entries: Readonly<Record<string, unknown>> = {},
): PreparedStyleVars {
  return prepareStyleVars(entries, cardStyleVarSchema);
}
