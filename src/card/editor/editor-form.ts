import { formatterText } from "../../shared/hass";
import {
  AreaHubConfig,
  ConfigField,
  IconStateSource,
  TapAction,
} from "../config";

export interface FormField {
  name: ConfigField;
  required?: boolean;
  selector: Record<string, unknown>;
}

export interface FormGroup {
  type: "expandable";
  name: string;
  title: string;
  icon: string;
  // Keeps the grouped fields at the top level of the form data, so saved
  // configuration keys are unchanged.
  flatten: true;
  schema: FormField[];
}

export type FormSchemaEntry = FormField | FormGroup;

const interactionFields: ReadonlySet<string> = new Set([
  "tap_action",
  "icon_tap_action",
]);

export interface FormLayout {
  /** Ungrouped fields followed by the Interactions group, when it has fields. */
  main: FormSchemaEntry[];
  /** Fields rendered in the Features section above the feature list. */
  features: FormField[];
}

export function formLayout(fields: readonly FormField[]): FormLayout {
  const interactions = fields.filter((field) =>
    interactionFields.has(field.name),
  );
  return {
    main: [
      ...fields.filter(
        (field) =>
          !interactionFields.has(field.name) &&
          field.name !== "features_position",
      ),
      ...(interactions.length
        ? [
            {
              type: "expandable" as const,
              name: "interactions",
              title: "Interactions",
              icon: "mdi:gesture-tap",
              flatten: true as const,
              schema: interactions,
            },
          ]
        : []),
    ],
    features: fields.filter((field) => field.name === "features_position"),
  };
}

export const formLabels: Readonly<Record<string, string>> = {
  area: "Area",
  name: "Name",
  icon: "Icon",
  sensor_classes: "Sensor classes",
  alert_classes: "Alert classes",
  exclude_entities: "Exclude entities from area scans",
  icon_state_source: "Icon state source",
  icon_state_entity: "Icon state entity",
  light_switch_label: "Switch label (optional)",
  icon_color: "Active icon color",
  icon_presentation: "Icon presentation",
  tap_action: "Card tap action",
  icon_tap_action: "Icon tap action",
  features_position: "Features position",
};
export const computeFormLabel = (field: FormField): string =>
  formLabels[field.name] ?? field.name;
export const computeFormHelper = (field: FormField): string | undefined =>
  field.name === "icon_state_entity"
    ? "Only an on state activates the icon."
    : undefined;

export function formData(
  config: AreaHubConfig,
  source: IconStateSource | undefined,
  actions: Partial<Record<"tap_action" | "icon_tap_action", TapAction>>,
): Record<string, unknown> {
  // Defaults are for display only. Compare form changes with this projection
  // before merging intentional edits into the original saved configuration.
  return {
    area: config.area,
    name: config.name ?? "",
    icon: config.icon ?? "",
    sensor_classes: config.sensor_classes ?? ["temperature", "humidity"],
    alert_classes: config.alert_classes ?? [],
    exclude_entities: config.exclude_entities ?? [],
    icon_state_source: source ?? config.icon_state_source ?? "area_lighting",
    icon_state_entity: config.icon_state_entity ?? "",
    light_switch_label: config.light_switch_label ?? "",
    icon_color: config.icon_color ?? "primary",
    icon_presentation: config.icon_presentation ?? "plain",
    tap_action: actions.tap_action ?? config.tap_action,
    icon_tap_action: actions.icon_tap_action ?? config.icon_tap_action,
    features_position: config.features_position ?? "bottom",
  };
}

export function formSchema(
  data: Record<string, unknown>,
  unavailable: ReadonlySet<string>,
  sensors: string[],
  alerts: string[],
  labels: ReadonlyMap<string, string> | undefined,
  localize: ((key: string) => unknown) | undefined,
): FormField[] {
  const classes = (values: string[], domain: string) => ({
    select: {
      reorder: true,
      multiple: true,
      custom_value: true,
      options: values.map((value) => ({
        value,
        label:
          formatterText(() =>
            localize?.(`component.${domain}.entity_component.${value}.name`),
          ) ?? value,
      })),
    },
  });
  const select = (options: { value: string; label: string }[]) => ({
    select: { mode: "dropdown", options },
  });
  const labelOptions = [...(labels ?? [])]
    .sort((a, b) => a[1].localeCompare(b[1]))
    .map(([value, label]) => ({ value, label }));
  if (
    typeof data.light_switch_label === "string" &&
    data.light_switch_label &&
    !labels?.has(data.light_switch_label)
  ) {
    labelOptions.unshift({
      value: data.light_switch_label,
      label: `${data.light_switch_label}${labels ? " (missing)" : ""}`,
    });
  }
  const action = {
    ui_action: {
      default_action: "none",
      actions: ["none", "navigate", "url", "perform-action"],
    },
  };
  const fields: FormField[] = [
    { name: "area", required: true, selector: { area: {} } },
    { name: "name", selector: { text: {} } },
    { name: "icon", selector: { icon: {} } },
    { name: "sensor_classes", selector: classes(sensors, "sensor") },
    { name: "alert_classes", selector: classes(alerts, "binary_sensor") },
    { name: "exclude_entities", selector: { entity: { multiple: true } } },
    {
      name: "icon_state_source",
      selector: select([
        { value: "area_lighting", label: "Area lighting" },
        { value: "entity", label: "Selected state entity" },
        { value: "none", label: "None" },
      ]),
    },
    ...(data.icon_state_source === "entity"
      ? [{ name: "icon_state_entity" as const, selector: { entity: {} } }]
      : []),
    ...(data.icon_state_source === "area_lighting"
      ? [
          {
            name: "light_switch_label" as const,
            selector: select([
              { value: "", label: "No switch label" },
              ...labelOptions,
            ]),
          },
        ]
      : []),
    {
      name: "icon_color",
      selector: {
        ui_color: {
          default_color: "primary",
          include_state: false,
          include_none: false,
        },
      },
    },
    {
      name: "icon_presentation",
      selector: select([
        { value: "plain", label: "Plain" },
        { value: "tinted", label: "Tinted" },
      ]),
    },
    { name: "tap_action", selector: action },
    { name: "icon_tap_action", selector: action },
    {
      name: "features_position",
      selector: select([
        { value: "bottom", label: "Bottom" },
        { value: "inline", label: "Inline" },
      ]),
    },
  ];
  return fields.filter((field) => !unavailable.has(field.name));
}
