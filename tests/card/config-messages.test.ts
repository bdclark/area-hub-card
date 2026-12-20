import { describe, expect, it } from "vitest";
import {
  type ConfigField,
  configFields,
  validateConfigField,
} from "../../src/card/config";

// Users see these messages in the dashboard and the visual editor, so their
// wording is part of the card's behavior.
const rejected: [ConfigField, unknown, string][] = [
  ["area", "", "Area Hub Card requires a nonempty area ID in area"],
  ["area", "  ", "Area Hub Card requires a nonempty area ID in area"],
  ["area", 7, "Area Hub Card requires a nonempty area ID in area"],
  ["name", 7, "Area Hub Card: name must be a string"],
  ["icon", null, "Area Hub Card: icon must be a string"],
  [
    "sensor_classes",
    "temperature",
    "Area Hub Card: sensor_classes must be a list of strings",
  ],
  [
    "sensor_classes",
    ["temperature", 1],
    "Area Hub Card: sensor_classes must be a list of strings",
  ],
  [
    "alert_classes",
    [null],
    "Area Hub Card: alert_classes must be a list of strings",
  ],
  [
    "icon_state_source",
    "lights",
    "Area Hub Card: icon_state_source is invalid",
  ],
  ["icon_state_source", 1, "Area Hub Card: icon_state_source is invalid"],
  [
    "icon_state_entity",
    ["light.a"],
    "Area Hub Card: icon_state_entity must be a string",
  ],
  [
    "light_switch_label",
    false,
    "Area Hub Card: light_switch_label must be a string",
  ],
  ["icon_color", "chartreuse-ish", "Area Hub Card: icon_color is invalid"],
  ["icon_color", "#12345", "Area Hub Card: icon_color is invalid"],
  ["icon_color", 0x123456, "Area Hub Card: icon_color is invalid"],
  [
    "icon_presentation",
    "bold",
    "Area Hub Card: icon_presentation must be plain or tinted",
  ],
  ["features", {}, "Area Hub Card: features must be a list"],
  [
    "features_position",
    "top",
    "Area Hub Card: features_position must be bottom or inline",
  ],
  [
    "exclude_entities",
    "light.a",
    "Area Hub Card: exclude_entities must be a list of entity IDs",
  ],
  [
    "exclude_entities",
    [1],
    "Area Hub Card: exclude_entities must be a list of entity IDs",
  ],
  ["style_vars", [], "Area Hub Card: style_vars must be an object"],
  ["tap_action", "navigate", "Area Hub Card: tap_action has an invalid action"],
  [
    "tap_action",
    { action: "toggle" },
    "Area Hub Card: tap_action has an invalid action",
  ],
  [
    "icon_tap_action",
    { action: "more-info" },
    "Area Hub Card: icon_tap_action has an invalid action",
  ],
  [
    "tap_action",
    { action: "url" },
    "Area Hub Card: tap_action.url_path is required",
  ],
  [
    "icon_tap_action",
    { action: "perform-action", perform_action: "light.on", data: [] },
    "Area Hub Card: icon_tap_action.data must be an object",
  ],
];

const accepted: [ConfigField, unknown][] = [
  ["area", "kitchen"],
  ["name", ""],
  ["icon", "mdi:sofa"],
  ["sensor_classes", []],
  ["alert_classes", ["door"]],
  ["icon_state_source", "none"],
  ["icon_state_entity", ""],
  ["light_switch_label", "lighting"],
  ["icon_color", "amber"],
  ["icon_color", "#0088cc"],
  ["icon_color", "#08cf"],
  ["icon_presentation", "plain"],
  ["features", []],
  ["features_position", "inline"],
  ["exclude_entities", ["light.a"]],
  ["style_vars", {}],
  ["tap_action", { action: "none" }],
  ["icon_tap_action", { action: "url", url_path: "https://example.com" }],
];

describe("card field validation messages", () => {
  it.each(rejected)(
    "rejects %s %j with its message",
    (field, value, message) => {
      expect(() => validateConfigField(field, value)).toThrow(
        new Error(message),
      );
    },
  );

  it.each(accepted)("accepts %s %j", (field, value) => {
    expect(() => validateConfigField(field, value)).not.toThrow();
  });

  it("covers every configuration field", () => {
    const covered = new Set(rejected.map(([field]) => field));
    expect(configFields.filter((field) => !covered.has(field))).toEqual([]);
  });
});
