import { checkAction } from "./action-config";
import { themeColorNames } from "./theme-color";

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

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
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

export function validateConfigField(field: ConfigField, value: unknown): void {
  if (field === "area" && (typeof value !== "string" || !value.trim())) {
    throw new Error("Area Hub Card requires a nonempty area ID in area");
  }
  if (field === "name" && typeof value !== "string") {
    throw new Error("Area Hub Card: name must be a string");
  }
  if (field === "icon" && typeof value !== "string") {
    throw new Error("Area Hub Card: icon must be a string");
  }
  if (
    field === "sensor_classes" &&
    (!Array.isArray(value) || !value.every((item) => typeof item === "string"))
  ) {
    throw new Error("Area Hub Card: sensor_classes must be a list of strings");
  }
  if (
    field === "alert_classes" &&
    (!Array.isArray(value) || !value.every((item) => typeof item === "string"))
  ) {
    throw new Error("Area Hub Card: alert_classes must be a list of strings");
  }
  if (
    field === "icon_state_source" &&
    (typeof value !== "string" ||
      !["area_lighting", "entity", "none"].includes(value))
  ) {
    throw new Error("Area Hub Card: icon_state_source is invalid");
  }
  if (field === "icon_state_entity" && typeof value !== "string") {
    throw new Error("Area Hub Card: icon_state_entity must be a string");
  }
  if (field === "light_switch_label" && typeof value !== "string") {
    throw new Error("Area Hub Card: light_switch_label must be a string");
  }
  if (
    field === "icon_color" &&
    (typeof value !== "string" ||
      !(
        themeColorNames.has(value) ||
        /^#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(value)
      ))
  ) {
    throw new Error("Area Hub Card: icon_color is invalid");
  }
  if (
    field === "icon_presentation" &&
    value !== "plain" &&
    value !== "tinted"
  ) {
    throw new Error("Area Hub Card: icon_presentation must be plain or tinted");
  }
  if (field === "features" && !Array.isArray(value)) {
    throw new Error("Area Hub Card: features must be a list");
  }
  if (
    field === "features_position" &&
    value !== "bottom" &&
    value !== "inline"
  ) {
    throw new Error(
      "Area Hub Card: features_position must be bottom or inline",
    );
  }
  if (
    field === "exclude_entities" &&
    (!Array.isArray(value) ||
      !value.every((entity) => typeof entity === "string"))
  ) {
    throw new Error(
      "Area Hub Card: exclude_entities must be a list of entity IDs",
    );
  }
  if (field === "style_vars" && !isRecord(value)) {
    throw new Error("Area Hub Card: style_vars must be an object");
  }
  if (field === "tap_action" || field === "icon_tap_action") {
    const [problem] = checkAction(value, cardActions, field);
    if (problem) {
      // The card has always reported every unusable action name the same way.
      const message =
        problem.kind === "malformed"
          ? problem.message
          : `${field} has an invalid action`;
      throw new Error(`Area Hub Card: ${message}`);
    }
  }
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
