import { checkAction } from "../shared/action-config";
import { isRecord } from "../shared/is-record";
import { themeColorNames } from "../shared/theme-color";

export type FeaturePosition = "bottom" | "inline";
export type IconStateSource = "area_lighting" | "entity" | "none";
export type IconPresentation = "plain" | "tinted";
export type TapAction = Record<string, unknown> & {
  action: "none" | "navigate" | "url" | "perform-action";
};

// The card accepts only these actions; unlike the status feature it runs
// perform-action and does not support more-info.
const cardActions = ["none", "navigate", "url", "perform-action"] as const;

export interface AreaHubConfig {
  area: string;
  name?: string;
  icon?: string;
  sensor_classes?: string[];
  alert_classes?: string[];
  icon_state_source?: IconStateSource;
  icon_state_entity?: string;
  light_switch_label?: string;
  icon_color?: string;
  icon_presentation?: IconPresentation;
  features?: unknown[];
  features_position?: FeaturePosition;
  exclude_entities?: string[];
  tap_action?: TapAction;
  icon_tap_action?: TapAction;
  style_vars?: Record<string, unknown>;
  [key: string]: unknown;
}

export const configFields = [
  "area",
  "name",
  "icon",
  "sensor_classes",
  "alert_classes",
  "icon_state_source",
  "icon_state_entity",
  "light_switch_label",
  "icon_color",
  "icon_presentation",
  "features",
  "features_position",
  "exclude_entities",
  "style_vars",
  "tap_action",
  "icon_tap_action",
] as const;
export type ConfigField = (typeof configFields)[number];

/** A field's check: the error message for an unusable value, if any. */
type FieldCheck = (value: unknown) => string | undefined;

const problem = (message: string) => `Area Hub Card: ${message}`;

const isStringList = (value: unknown): boolean =>
  Array.isArray(value) && value.every((item) => typeof item === "string");

const stringField =
  (field: ConfigField): FieldCheck =>
  (value) =>
    typeof value === "string"
      ? undefined
      : problem(`${field} must be a string`);

const stringListField =
  (field: ConfigField, items = "strings"): FieldCheck =>
  (value) =>
    isStringList(value)
      ? undefined
      : problem(`${field} must be a list of ${items}`);

const oneOfField =
  (
    field: ConfigField,
    allowed: readonly string[],
    message: string,
  ): FieldCheck =>
  (value) =>
    typeof value === "string" && allowed.includes(value)
      ? undefined
      : problem(`${field} ${message}`);

const actionField =
  (field: ConfigField): FieldCheck =>
  (value) => {
    const [found] = checkAction(value, cardActions, field);
    if (!found) return undefined;
    // The card has always reported every unusable action name the same way.
    return problem(
      found.kind === "malformed"
        ? found.message
        : `${field} has an invalid action`,
    );
  };

const hexColor = /^#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

const fieldChecks: Readonly<Record<ConfigField, FieldCheck>> = {
  area: (value) =>
    typeof value === "string" && value.trim()
      ? undefined
      : "Area Hub Card requires a nonempty area ID in area",
  name: stringField("name"),
  icon: stringField("icon"),
  sensor_classes: stringListField("sensor_classes"),
  alert_classes: stringListField("alert_classes"),
  icon_state_source: oneOfField(
    "icon_state_source",
    ["area_lighting", "entity", "none"],
    "is invalid",
  ),
  icon_state_entity: stringField("icon_state_entity"),
  light_switch_label: stringField("light_switch_label"),
  icon_color: (value) =>
    typeof value === "string" &&
    (themeColorNames.has(value) || hexColor.test(value))
      ? undefined
      : problem("icon_color is invalid"),
  icon_presentation: oneOfField(
    "icon_presentation",
    ["plain", "tinted"],
    "must be plain or tinted",
  ),
  features: (value) =>
    Array.isArray(value) ? undefined : problem("features must be a list"),
  features_position: oneOfField(
    "features_position",
    ["bottom", "inline"],
    "must be bottom or inline",
  ),
  exclude_entities: stringListField("exclude_entities", "entity IDs"),
  style_vars: (value) =>
    isRecord(value) ? undefined : problem("style_vars must be an object"),
  tap_action: actionField("tap_action"),
  icon_tap_action: actionField("icon_tap_action"),
};

export function validateConfigField(field: ConfigField, value: unknown): void {
  const message = fieldChecks[field](value);
  if (message) throw new Error(message);
}

export function parseConfig(value: unknown): AreaHubConfig {
  if (!isRecord(value)) {
    throw new Error("Area Hub Card requires a configuration object");
  }
  for (const field of configFields) {
    if (field === "area" || field in value)
      validateConfigField(field, value[field]);
    if (
      field === "icon_state_entity" &&
      value.icon_state_source === "entity" &&
      !String(value.icon_state_entity ?? "").trim()
    ) {
      throw new Error("Area Hub Card: icon_state_entity is required");
    }
  }
  return value as unknown as AreaHubConfig;
}

export function positionOf(config: AreaHubConfig): FeaturePosition {
  return config.features_position ?? "bottom";
}

export function visualRows(config: AreaHubConfig): number {
  const count = config.features?.length ?? 0;
  return positionOf(config) === "bottom"
    ? 1 + count
    : 1 + Math.ceil(Math.max(0, count - 1) / 2);
}
