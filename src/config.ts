export type FeaturePosition = "bottom" | "inline";

export interface AreaHubConfig {
  area: string;
  name?: string;
  icon?: string;
  sensor_classes?: string[];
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
