import { AreaHubConfig, isRecord, parseConfig } from "./config";

const fields = [
  "area",
  "name",
  "icon",
  "sensor_classes",
  "alert_classes",
  "exclude_entities",
  "icon_state_source",
  "icon_state_entity",
  "light_switch_label",
  "icon_color",
  "icon_presentation",
  "tap_action",
  "icon_tap_action",
  "features",
  "features_position",
  "style_vars",
] as const;
const supported = new Set<string>([
  ...fields,
  "type",
  "grid_options",
  "visibility",
]);

export interface EditorConfig {
  saved: Record<string, unknown>;
  controls: AreaHubConfig;
  invalid: ReadonlySet<string>;
  warnings: string[];
}

export function readEditorConfig(value: unknown): EditorConfig {
  if (!isRecord(value))
    throw new Error("Area Hub Card requires a configuration object");
  const controls: AreaHubConfig = { area: "" };
  const invalid = new Set<string>();
  const warnings: string[] = [];
  for (const field of fields) {
    if (!(field in value) && field !== "area") continue;
    try {
      // Validate each field through the runtime contract. The conditional entity
      // requirement is checked below so an unrelated invalid field cannot hide it.
      parseConfig({
        area: "editor-validation",
        ...(field === "icon_state_source"
          ? { icon_state_entity: "editor.placeholder" }
          : {}),
        [field]: value[field],
      });
      Object.assign(controls, { [field]: value[field] });
    } catch (error) {
      invalid.add(field);
      warnings.push(
        `${error instanceof Error ? error.message : field}. Correct ${field} in YAML.`,
      );
    }
  }
  if (
    controls.icon_state_source === "entity" &&
    !controls.icon_state_entity?.trim()
  ) {
    warnings.push(
      "icon_state_entity: a nonempty entity ID is required. Select an entity or correct it in YAML.",
    );
  }
  for (const key of Object.keys(value)) {
    if (!supported.has(key))
      warnings.push(
        `${key}: unknown option; remove or correct this key in YAML. Its value is preserved.`,
      );
  }
  return { saved: value, controls, invalid, warnings };
}

export function mergeEditorChange(
  saved: Record<string, unknown>,
  previous: AreaHubConfig,
  next: AreaHubConfig,
): Record<string, unknown> {
  const result = { ...saved };
  for (const key of new Set([...Object.keys(previous), ...Object.keys(next)])) {
    if (previous[key] === next[key] && key in previous === key in next)
      continue;
    if (key in next) result[key] = next[key];
    else delete result[key];
  }
  return result;
}
