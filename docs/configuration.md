# Area Hub Card configuration

Use the visual editor for routine setup and YAML for per-card styling. Every
card needs `type: custom:area-hub-card` and a Home Assistant area ID.

## Options

Defaults apply when the key is omitted.

| Key                  | Default                           | What it controls                                                                                    |
| -------------------- | --------------------------------- | --------------------------------------------------------------------------------------------------- |
| `type`               | Required                          | Use `custom:area-hub-card`.                                                                         |
| `area`               | Required                          | Home Assistant area ID, such as `kitchen`.                                                          |
| `name`               | Area name                         | Primary text override. A blank value uses the area name.                                            |
| `icon`               | Area icon, then `mdi:texture-box` | Icon override, such as `mdi:sofa`. A blank value uses the default.                                  |
| `sensor_classes`     | `[temperature, humidity]`         | Ordered list of numeric sensor device classes. Use `[]` to hide readings.                           |
| `alert_classes`      | `[]`                              | Ordered list of binary sensor device classes to consider for the alert badge.                       |
| `exclude_entities`   | `[]`                              | Entity IDs to omit from automatic area scans and built-in Area Controls.                            |
| `icon_state_source`  | `area_lighting`                   | Choose `area_lighting`, `entity`, or `none`. See [Icon state and actions](#icon-state-and-actions). |
| `icon_state_entity`  | Unset                             | Entity ID required when `icon_state_source` is `entity`.                                            |
| `light_switch_label` | Unset                             | Directly assigned switch label ID used with `area_lighting`.                                        |
| `icon_color`         | `primary`                         | Theme color name or hex color for the active icon. Quote hex colors in YAML.                        |
| `icon_presentation`  | `plain`                           | Choose `plain` for a transparent background or `tinted` for a subtle background while active.       |
| `tap_action`         | `{ action: none }`                | Action for the card body.                                                                           |
| `icon_tap_action`    | `{ action: none }`                | Independent action for the icon.                                                                    |
| `features`           | `[]`                              | Ordered list of Home Assistant card feature configurations.                                         |
| `features_position`  | `bottom`                          | Choose `bottom` or `inline`.                                                                        |
| `style_vars`         | `{}`                              | YAML-only map of CSS custom properties to string values or templates.                               |

## Area membership, readings, and alerts

Automatic scans use the area assigned to each entity. When an entity has no
area of its own, it inherits its device's area. Hidden entities, configuration
and diagnostic entities, and IDs in `exclude_entities` are omitted. A scan
requires an entity registry entry and a current state object.

- **Readings.** The card displays readings in `sensor_classes` order and skips
  classes without usable values. An area-designated temperature or humidity
  entity takes precedence, even if it is excluded or assigned elsewhere. If
  that entity has no usable reading, the card omits the class.
- **Aggregation.** Without an area designation, temperature and humidity can
  also use current readings from climate entities, and humidity can use
  humidifiers. A usable sensor on the same device takes precedence over those
  attributes. The card aggregates the largest group of readings with matching
  units. On a tie it prefers the Home Assistant configured unit when applicable,
  then the group containing the alphabetically first entity ID. It sums
  `power`, `apparent_power`, `reactive_power`, `energy`, `reactive_energy`,
  `current`, `gas`, `monetary`, `volume`, and `water`. Other classes use
  the median.
- **Alerts.** The card shows one badge for the first class in `alert_classes`
  with an eligible binary sensor that is `on`. If several entities match that
  class, the alphabetically first entity ID supplies the badge.

## Icon state and actions

- `area_lighting` activates the icon when an eligible light is `on`. To count
  a switch too, assign a label directly to the switch entity and select that
  label in the card editor. YAML uses the label ID.
- `entity` activates the icon when `icon_state_entity` has the state `on`.
  This explicit entity can be outside the card's area or listed in
  `exclude_entities`.
- `none` keeps the icon inactive.

For either tap action, use `none`, `navigate` with `navigation_path`, `url` with
`url_path`, or `perform-action` with `perform_action` and optional `target` and
`data`. Tapping the icon only runs the icon action. Alerts sit on the icon and
share its tap behavior.

This example opens a room view from the card body and toggles a light from its
icon. Use IDs and a dashboard URL path from your instance.

```yaml
type: custom:area-hub-card
area: kitchen
alert_classes: [door, motion]
tap_action:
  action: navigate
  navigation_path: /lovelace/kitchen
icon_tap_action:
  action: perform-action
  perform_action: light.toggle
  target:
    entity_id: light.kitchen_ceiling
```

## Card features and sizing

Add **Area Controls** in the visual editor or use `type: area-controls` in
`features`. With `controls` omitted, Area Hub Card requests every control type
Home Assistant supports for the area. An explicit `controls` list supplies its
own selection and order.

For a **Custom Features Row**, install
[Custom Card Features](https://github.com/Nerwyn/custom-card-features) as a
separate dashboard resource. The project uses **4.11.3** for compatibility checks.
Give entity-dependent controls an explicit entity ID. Area Hub Card supplies
area context to features, and each feature defines its own settings and support
for that context.

```yaml
type: custom:area-hub-card
area: kitchen
features:
  - type: area-controls
  - type: custom:service-call
    entries:
      - type: button
        entity_id: light.kitchen_ceiling
        value_attribute: state
        icon: mdi:lightbulb
        tap_action:
          action: perform-action
          perform_action: light.toggle
          target:
            entity_id: light.kitchen_ceiling
features_position: bottom
grid_options:
  rows: auto
```

With **Bottom**, each feature gets a full-width row below the main content.
With **Inline**, the first feature goes beside the room name and readings, and
remaining features go in pairs below. A final unpaired feature spans its row.

A card without features defaults to six columns and one row in Sections.
Bottom adds one grid row per feature. Inline with features uses at least twelve
columns. Use Home Assistant's `grid_options.rows: auto` for the card to fit
features whose height differs from the fixed grid rows. A feature keeps its
assigned slot if it has no controls to show. If a custom feature shows a loading
or registration error, check that its dashboard resource is installed and loaded.

## Per-card styling

Add `style_vars` in YAML to set CSS custom properties on one card. Each value
must be a string. The bundled [ha-nunjucks](https://github.com/Nerwyn/ha-nunjucks)
template engine can use current Home Assistant state.

```yaml
type: custom:area-hub-card
area: kitchen
style_vars:
  --area-hub-card-border-color: "{{ 'red' if is_state('binary_sensor.kitchen_door', 'on') else None }}"
  --area-hub-card-primary-color: "var(--primary-color)"
  --area-hub-card-main-row-min-height: "64px"
```

A valid per-card value takes precedence over an inherited theme value and the
Home Assistant fallback. Empty results, template errors, and invalid concrete
values for card-owned properties remove the per-card override. The visual editor
preserves the YAML and shows a warning. The browser resolves `var()` expressions.
Supply a CSS fallback for an optional variable, for example
`var(--room-accent, red)`. Other CSS custom properties can pass through to
hosted features if those features use them.

| CSS custom property                     | Controls                        | Home Assistant fallback                                            |
| --------------------------------------- | ------------------------------- | ------------------------------------------------------------------ |
| `--area-hub-card-primary-font-size`     | Primary text size               | `--ha-tile-info-primary-font-size` → `--ha-font-size-m`            |
| `--area-hub-card-primary-font-weight`   | Primary text weight             | `--ha-tile-info-primary-font-weight` → `--ha-font-weight-medium`   |
| `--area-hub-card-primary-color`         | Primary text color              | `--ha-tile-info-primary-color` → `--primary-text-color`            |
| `--area-hub-card-secondary-font-size`   | Secondary text size             | `--ha-tile-info-secondary-font-size` → `--ha-font-size-s`          |
| `--area-hub-card-secondary-font-weight` | Secondary text weight           | `--ha-tile-info-secondary-font-weight` → `--ha-font-weight-normal` |
| `--area-hub-card-secondary-color`       | Secondary text color            | `--ha-tile-info-secondary-color` → `--primary-text-color`          |
| `--area-hub-card-icon-size`             | Icon glyph size                 | `--mdc-icon-size` → 24 px                                          |
| `--area-hub-card-icon-container-size`   | Visible icon container size     | `--tile-icon-size` → 36 px                                         |
| `--area-hub-card-main-row-min-height`   | Main content row minimum height | `--row-height` → 56 px                                             |
| `--area-hub-card-background`            | Card surface background         | `--ha-card-background` → `--card-background-color` → white         |
| `--area-hub-card-border-color`          | Card border color               | `--ha-card-border-color` → `--divider-color` → `#e0e0e0`           |
