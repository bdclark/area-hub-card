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
  unrepresentable: ReadonlySet<string>;
  warnings: string[];
}

export function readEditorConfig(value: unknown): EditorConfig {
  if (!isRecord(value))
    throw new Error("Area Hub Card requires a configuration object");
  const controls: AreaHubConfig = { area: "" };
  const invalid = new Set<string>();
  const unrepresentable = new Set<string>();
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
  const classes = controls.sensor_classes;
  if (classes && new Set(classes).size !== classes.length) {
    unrepresentable.add("sensor_classes");
    warnings.push(
      "sensor_classes: repeated classes are supported in YAML but cannot be edited with this visual selector. Edit sensor_classes in YAML.",
    );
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
        `${key}: unknown option; remove or correct this key in YAML.`,
      );
  }
  return { saved: value, controls, invalid, unrepresentable, warnings };
}

// Configuration objects are parsed YAML data. Ignore object-key order, while
// preserving list order and the distinction between omitted and present keys.
export function configValuesEqual(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) return true;
  if (Array.isArray(left) || Array.isArray(right)) {
    return (
      Array.isArray(left) &&
      Array.isArray(right) &&
      left.length === right.length &&
      left.every((value, index) => configValuesEqual(value, right[index]))
    );
  }
  if (!isRecord(left) || !isRecord(right)) return false;
  const keys = Object.keys(left);
  return (
    keys.length === Object.keys(right).length &&
    keys.every(
      (key) =>
        Object.hasOwn(right, key) && configValuesEqual(left[key], right[key]),
    )
  );
}

export function mergeEditorChange(
  saved: Record<string, unknown>,
  previous: AreaHubConfig,
  next: AreaHubConfig,
): Record<string, unknown> {
  const result = { ...saved };
  for (const key of new Set([...Object.keys(previous), ...Object.keys(next)])) {
    if (
      configValuesEqual(previous[key], next[key]) &&
      Object.hasOwn(previous, key) === Object.hasOwn(next, key)
    )
      continue;
    if (key in next) result[key] = next[key];
    else delete result[key];
  }
  return result;
}
