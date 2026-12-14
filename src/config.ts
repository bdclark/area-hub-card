export type FeaturePosition = "bottom" | "inline";
export type IconStateSource = "area_lighting" | "entity" | "none";
export type IconPresentation = "plain" | "tinted";

const iconColorNames = new Set([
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

export interface AreaHubConfig {
  area: string;
  name?: string;
  icon?: string;
  sensor_classes?: string[];
  icon_state_source?: IconStateSource;
  icon_state_entity?: string;
  light_switch_label?: string;
  icon_color?: string;
  icon_presentation?: IconPresentation;
  features?: unknown[];
  features_position?: FeaturePosition;
  exclude_entities?: string[];
  tap_action?: Record<string, unknown> & { action: string };
  [key: string]: unknown;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseConfig(value: unknown): AreaHubConfig {
  if (!isRecord(value)) {
    throw new Error("Area Hub Card requires a configuration object");
  }
  if (typeof value.area !== "string" || !value.area.trim()) {
    throw new Error("Area Hub Card requires a nonempty area ID in area");
  }
  if ("name" in value && typeof value.name !== "string") {
    throw new Error("Area Hub Card: name must be a string");
  }
  if ("icon" in value && typeof value.icon !== "string") {
    throw new Error("Area Hub Card: icon must be a string");
  }
  if (
    "sensor_classes" in value &&
    (!Array.isArray(value.sensor_classes) ||
      !value.sensor_classes.every((item) => typeof item === "string"))
  ) {
    throw new Error("Area Hub Card: sensor_classes must be a list of strings");
  }
  if (
    "icon_state_source" in value &&
    !["area_lighting", "entity", "none"].includes(
      String(value.icon_state_source),
    )
  ) {
    throw new Error("Area Hub Card: icon_state_source is invalid");
  }
  if (
    "icon_state_entity" in value &&
    typeof value.icon_state_entity !== "string"
  ) {
    throw new Error("Area Hub Card: icon_state_entity must be a string");
  }
  if (
    value.icon_state_source === "entity" &&
    !String(value.icon_state_entity ?? "").trim()
  ) {
    throw new Error("Area Hub Card: icon_state_entity is required");
  }
  if (
    "light_switch_label" in value &&
    typeof value.light_switch_label !== "string"
  ) {
    throw new Error("Area Hub Card: light_switch_label must be a string");
  }
  if (
    "icon_color" in value &&
    (typeof value.icon_color !== "string" ||
      !(
        iconColorNames.has(value.icon_color) ||
        /^#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(
          value.icon_color,
        )
      ))
  ) {
    throw new Error("Area Hub Card: icon_color is invalid");
  }
  if (
    "icon_presentation" in value &&
    value.icon_presentation !== "plain" &&
    value.icon_presentation !== "tinted"
  ) {
    throw new Error("Area Hub Card: icon_presentation must be plain or tinted");
  }
  if ("features" in value && !Array.isArray(value.features)) {
    throw new Error("Area Hub Card: features must be a list");
  }
  if (
    "features_position" in value &&
    value.features_position !== "bottom" &&
    value.features_position !== "inline"
  ) {
    throw new Error(
      "Area Hub Card: features_position must be bottom or inline",
    );
  }
  if (
    "exclude_entities" in value &&
    (!Array.isArray(value.exclude_entities) ||
      !value.exclude_entities.every((entity) => typeof entity === "string"))
  ) {
    throw new Error(
      "Area Hub Card: exclude_entities must be a list of entity IDs",
    );
  }
  if (
    "tap_action" in value &&
    (!isRecord(value.tap_action) ||
      !["none", "navigate", "url", "perform-action"].includes(
        String(value.tap_action.action),
      ))
  ) {
    throw new Error("Area Hub Card: tap_action has an invalid action");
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
