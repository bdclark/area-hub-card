export type FeaturePosition = "bottom" | "inline";
export type IconStateSource = "area_lighting" | "entity" | "none";
export type IconPresentation = "plain" | "tinted";
export type TapAction = Record<string, unknown> & {
  action: "none" | "navigate" | "url" | "perform-action";
};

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
        iconColorNames.has(value) ||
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
    const action = value;
    if (
      !isRecord(action) ||
      typeof action.action !== "string" ||
      !["none", "navigate", "url", "perform-action"].includes(action.action)
    ) {
      throw new Error(`Area Hub Card: ${field} has an invalid action`);
    }
    for (const key of ["navigation_path", "url_path", "perform_action"]) {
      if (key in action && typeof action[key] !== "string") {
        throw new Error(`Area Hub Card: ${field}.${key} must be a string`);
      }
    }
    const nestedField =
      action.action === "navigate"
        ? "navigation_path"
        : action.action === "url"
          ? "url_path"
          : action.action === "perform-action"
            ? "perform_action"
            : undefined;
    if (
      nestedField &&
      (typeof action[nestedField] !== "string" || !action[nestedField].trim())
    ) {
      throw new Error(`Area Hub Card: ${field}.${nestedField} is required`);
    }
    if ("data" in action && !isRecord(action.data)) {
      throw new Error(`Area Hub Card: ${field}.data must be an object`);
    }
    if ("target" in action && !isRecord(action.target)) {
      throw new Error(`Area Hub Card: ${field}.target must be an object`);
    }
    if (isRecord(action.target)) {
      for (const key of ["entity_id", "device_id", "area_id"]) {
        const target = action.target[key];
        if (
          target !== undefined &&
          typeof target !== "string" &&
          !(
            Array.isArray(target) &&
            target.every((id) => typeof id === "string")
          )
        ) {
          throw new Error(
            `Area Hub Card: ${field}.target.${key} must be an ID or list of IDs`,
          );
        }
      }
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
