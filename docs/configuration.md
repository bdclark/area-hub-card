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

| CSS custom property                            | Controls                                              | Default / Home Assistant fallback                                  |
| ---------------------------------------------- | ----------------------------------------------------- | ------------------------------------------------------------------ |
| `--area-hub-card-primary-font-size`            | Primary text size                                     | `--ha-tile-info-primary-font-size` → `--ha-font-size-m`            |
| `--area-hub-card-primary-font-weight`          | Primary text weight                                   | `--ha-tile-info-primary-font-weight` → `--ha-font-weight-medium`   |
| `--area-hub-card-primary-color`                | Primary text color                                    | `--ha-tile-info-primary-color` → `--primary-text-color`            |
| `--area-hub-card-secondary-font-size`          | Secondary text size                                   | `--ha-tile-info-secondary-font-size` → `--ha-font-size-s`          |
| `--area-hub-card-secondary-font-weight`        | Secondary text weight                                 | `--ha-tile-info-secondary-font-weight` → `--ha-font-weight-normal` |
| `--area-hub-card-secondary-color`              | Secondary text color                                  | `--ha-tile-info-secondary-color` → `--primary-text-color`          |
| `--area-hub-card-icon-size`                    | Icon glyph size                                       | `--mdc-icon-size` → 24 px                                          |
| `--area-hub-card-icon-container-size`          | Visible icon container size                           | `--tile-icon-size` → 36 px                                         |
| `--area-hub-card-icon-container-border-radius` | Icon container and its focus outline rounding         | `--ha-border-radius-md` → 4 px                                     |
| `--area-hub-card-active-background-opacity`    | Active tint strength, a plain number from 0 through 1 | 0.2                                                                |
| `--area-hub-card-main-row-min-height`          | Main content row minimum height                       | `--row-height` → 56 px                                             |
| `--area-hub-card-background`                   | Card surface background                               | `--ha-card-background` → `--card-background-color` → white         |
| `--area-hub-card-border-color`                 | Card border color                                     | `--ha-card-border-color` → `--divider-color` → `#e0e0e0`           |

For a circular icon container with a lighter active tint:

```yaml
type: custom:area-hub-card
area: kitchen
icon_presentation: tinted
style_vars:
  --area-hub-card-icon-container-border-radius: "50%"
  --area-hub-card-active-background-opacity: "0.15"
```

The radius affects the icon container independently of the card and alert badge.
Use `50%` or `999px` for a circle, or a length such as `8px` for rounded corners.
The opacity only affects the active background with `icon_presentation: tinted`;
`0` makes it transparent and `1` makes it solid. Plain and inactive icons keep a
transparent background. Both variables also work as inherited theme values.

## Area Hub Status feature

**Area Hub Status** is a card feature that adds a compact row of indicators and
chips to Area Hub Card: a motion sensor, a leak alert, a temperature reading, or
the number of open windows. It ships in the same `area-hub-card.js` file as the
card, so no separate installation is needed. Loading the dashboard resource
registers both. Add it in the visual editor with **Features → Add feature →
Area Hub Status**, or use `type: custom:area-hub-status` in `features`.

An **indicator** is a 32 px circle with an icon. A **chip** is a rounded shape
with an icon and text. An item with no text is an indicator, and an item with
text is a chip. Which one it is comes from the configuration, not the current
value, so the row does not shift when states change.

```yaml
type: custom:area-hub-card
area: kitchen
features_position: bottom
grid_options:
  rows: auto
features:
  - type: custom:area-hub-status
    alignment: end
    items:
      - type: entity
        entity: binary_sensor.kitchen_motion
      - type: entity
        entity: binary_sensor.kitchen_leak
        color: red
        hide_when_inactive: true
      - type: template
        entity: sensor.kitchen_temperature
        text: "{{ state_translated(entity) }}"
        active: "{{ states(entity) | float(0) > 26 }}"
        color: red
      - type: entity
        entity: sensor.kitchen_humidity
        state_content: state
        visibility:
          - condition: numeric_state
            above: 60
```

### Feature options

| Key           | Default   | What it controls                                                                                                                                                                                                                                                       |
| ------------- | --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `type`        | Required  | Use `custom:area-hub-status`.                                                                                                                                                                                                                                          |
| `items`       | `[]`      | Ordered list of items. An empty list is valid, and the feature keeps its slot.                                                                                                                                                                                         |
| `alignment`   | `start`   | `start` or `end`. Both follow the reading direction. End alignment keeps the item order.                                                                                                                                                                               |
| `item_height` | Automatic | Visible indicator and chip height in pixels, a positive number. Without it, items are 32 px. An item is never shorter than its icon (18 px) or chip text (about 19 px). Below 24 px, an interactive item adds spacing around itself to keep a 24 × 24 px touch target. |
| `style_vars`  | `{}`      | YAML-only CSS custom properties for this feature. See [Styling](#styling).                                                                                                                                                                                             |

An invalid `alignment` or `item_height` is ignored with a warning in the visual
editor. The saved value is not changed. Each feature instance occupies one slot
of its host card and has its own alignment. For more items than fit, use
**Bottom** placement and add another feature instance for each row. With
**Inline** placement, slots after the first share a row at half width, so they
overflow sooner. A row that is too long scrolls horizontally inside its slot,
starting at the first item for either alignment.

### Item types

Every item needs a `type`. An item with a missing or unknown `type`, including
the reserved `area`, shows nothing on the dashboard, and the visual editor says
why. The other items keep working.

| Type       | Data source                                                      | Chip when                     | Active rule     |
| ---------- | ---------------------------------------------------------------- | ----------------------------- | --------------- |
| `entity`   | One entity, with Home Assistant's own icon, name, and state text | `state_content: state` is set | `active_states` |
| `template` | Templates for icon, color, name, text, and active state          | `text` is set and not blank   | `active`        |

Item order is the configured order. Active items are not moved ahead of
inactive ones. The same entity can appear in more than one item.

### Entity items

An entity item needs `entity`. It can be any entity, including one outside the
card's area or one listed in the card's `exclude_entities`.

| Key                  | What it controls                                                                                                                                                                                                         |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `entity`             | Required entity ID. A valid ID with no state, such as a deleted entity, shows as **Not found** (see below).                                                                                                              |
| `state_content`      | Omit it for an indicator. `state` (or `[state]`) makes a chip showing Home Assistant's formatted state, with units and display precision. Other values are not supported yet: they warn and the item stays an indicator. |
| `active_states`      | Raw states that make the item active, matched exactly and case-sensitively. A single string counts as a one-item list.                                                                                                   |
| `icon`               | Icon override. Blank means automatic. Home Assistant's icon for the entity, including state-dependent icons, is the default.                                                                                             |
| `name`               | A string, or name parts as on the Tile card (`entity`, `device`, `area`, `floor`, and `text`). Blank means automatic.                                                                                                    |
| `color`              | Active color on an item with an active rule, otherwise an icon accent. See [Colors](#colors).                                                                                                                            |
| `hide_when_inactive` | Hide the item while it is confirmed inactive. See [Hiding items](#hiding-items).                                                                                                                                         |
| `visibility`         | YAML-only dashboard visibility conditions. See [Hiding items](#hiding-items).                                                                                                                                            |
| `tap_action`         | What a tap does. See [Tap actions](#tap-actions).                                                                                                                                                                        |
| `style_vars`         | YAML-only CSS custom properties for this item.                                                                                                                                                                           |

The name is never shown as text. It is used in the item's accessible label and
tooltip. With no `name`, the default is Home Assistant's own default entity
name, which is the device name followed by the entity name, such as "Kitchen
Leak Sensor Moisture". Use `name: { type: entity }` to drop the device name.

Entity items do not accept templates. Template syntax in an entity item's
`icon`, `name`, or `color` is ignored with a warning, and the item uses the
automatic value. The text is kept in the YAML so switching the item back to a
template item restores it. Use a template item when you need a template.

**Which items are active.** With `active_states` omitted, an item in one of
eight on/off domains is active when its state is `on`: `binary_sensor`,
`input_boolean`, `switch`, `light`, `fan`, `siren`, `humidifier`, and `remote`.
Every other domain is a **plain item** with no active styling. That includes
`lock`, `cover`, and `media_player`, and domains that also use `on` and `off`,
such as `automation` and `update`, because whether those states are good or an
alert is your decision. List the states that should count as active:

```yaml
- type: entity
  entity: lock.back_door
  active_states: ["unlocked"]
- type: entity
  entity: cover.garage_door
  active_states: ["open", "opening"]
```

`active_states: []` makes any entity a plain item, including a light, and can be
set in YAML only. A plain item is never tinted and ignores
`hide_when_inactive` with a warning. The state `unknown` is active only when
listed. An `unavailable` or missing entity is never active, even if listed.

> **Quote state names in YAML.** Dashboards in YAML mode read unquoted `on`,
> `off`, `yes`, and `no` as booleans, and every dashboard reads unquoted numbers
> as numbers. Write `active_states: ["on"]` and `"0"`. A boolean in
> `active_states` or in a condition's `state` makes that whole field invalid,
> with a warning, rather than guessing which word you meant. A number in
> `active_states` is read as its text, and a number in a condition's `state`
> makes that condition unusable.

A `climate` entity's state is its operating mode, such as "Heat", not its
temperature, as on the Tile card. To show the temperature, use a template item
with `text: "{{ state_attr(entity, 'current_temperature') }}°"`, or an entity
item for the room's temperature sensor. The same approach covers other content
that entity items do not show: use `state_attr(entity, 'friendly_name')` for a
name, `attr_value_translated(entity, 'attribute')` for an attribute, or
`relative_time` for a time.

### Availability

- **`unknown`** is an ordinary state meaning no value yet. It has no marker, a
  chip shows Home Assistant's text for it, and a rule item is inactive unless
  `unknown` is listed.
- **`unavailable`, and an entity with no state**, appear neutral. An indicator
  shows a small `?`, and a chip shows `—`. The item is never active. A missing
  entity also uses the `mdi:link-variant-off` icon, even when you set `icon`.
  The visual editor shows an "Entity not found" warning under the Entity field.

Template items do not show availability markers. Their templates decide what to
show. To show `—` for an unavailable entity, say so in the template:

```yaml
- type: template
  entity: sensor.kitchen_temperature
  text: "{{ '—' if is_state(entity, 'unavailable') else state_translated(entity) }}"
```

Before Home Assistant has loaded its states, the feature shows no items.

### Template items

A template item shows whatever its templates produce. Only `icon`, `color`,
`name`, `text`, `active`, and `style_vars` values accept templates. A value with
`{{ }}` or `{% %}`, including across lines, is a template, and any other string
is literal. A number you write, such as `text: 0`, is read as its text.

| Key      | What it controls                                                                                                                                                                                                                                               |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `entity` | Optional literal entity ID. Never a template. See below.                                                                                                                                                                                                       |
| `text`   | Chip text, shown as rendered. Omitted or blank makes an indicator. A template that renders empty still makes a chip, showing `—`.                                                                                                                              |
| `active` | Makes the item a rule item. `true`, `false`, or a template that gives one of them. Blank means no rule. The string `true` or `false` in any case is accepted. Any other result, such as `yes`, `1`, or an empty result, is a warning and the item is inactive. |
| `icon`   | Icon, such as `mdi:door-open`. Empty means the default icon.                                                                                                                                                                                                   |
| `color`  | Color. Empty means the default color.                                                                                                                                                                                                                          |
| `name`   | Accessible name and tooltip. Empty means the default name.                                                                                                                                                                                                     |

`entity` on a template item is available to every template on the item as the
variable `entity`, which holds the entity ID. It also supplies the default icon
and name, the default entity for `visibility` conditions, and the default
More-info target. It does not make the item show availability. An entity with
no state sets the default icon to `mdi:link-variant-off` and the name to the
entity ID. A malformed `entity` is ignored with an "Invalid entity ID" warning.
The item then shows `mdi:information-outline` and is named "Status".

Without `entity` or `name`, a template item is named "Status" for screen readers,
so several of them cannot be told apart. The visual editor suggests adding a
name.

A template item is a rule item only when it has an `active` value, and it is
labelled "Active" or "Inactive" for screen readers. A template that renders
nothing, `None`, or `null` falls back to the default for `icon`, `color`, and
`name`. A rendered `true` or `false` is shown as typed in `text` and `name` and
is not valid for `icon` and `color`. A failed template falls back for that field
only and warns in the visual editor, and the other fields keep working.

**About the template engine.** Templates run in your browser through
[ha-nunjucks](https://github.com/Nerwyn/ha-nunjucks) 1.7.9 or newer, not in
Home Assistant's server-side Jinja engine. See its function list for what is
available. Keep these differences in mind:

- **The syntax is Nunjucks, not Jinja.** Most Home Assistant template functions
  exist, but regular expressions, Python string methods, and some edge cases
  differ, so a result can differ from Developer Tools.
- **`state_translated` includes units here.** It uses the same formatter as
  entity chips, so you get "21.5 °C". Home Assistant's server-side version does
  not include units.
- **A misspelled function or filter is an error**, such as `stats('x')` or
  `| flaot`. The field uses its fallback and warns in the visual editor. **A
  misspelled variable renders empty with no warning.** That includes `entty`
  passed to `states()`. A filter such as `float(0)` then turns the empty value
  into a real result, so an `active` template can be quietly always `false`.
  Check each template in the visual editor's preview, which shows the resolved
  value and says when it is using a fallback.
- **There is no HTML escaping.** `&`, `<`, `>`, and quotes display as typed. You
  do not need `| safe`.
- **Registry helpers can be empty after startup.** Label, area, and other
  registry helpers load asynchronously, so they can render empty at first and
  correct themselves on the next state update. While another card's newer copy
  of the engine is still starting, helpers such as `number_translated` or the
  date and time helpers can briefly fail. To avoid a visible delay, reference an
  entity that updates often.
- **The engine is shared by every card on the page.** ha-nunjucks keeps one
  environment, and the newest version loaded by any custom card replaces it for
  all of them, including this card's `style_vars`. Template behavior can change
  when another card is installed or updated. This release bundles and was
  tested with ha-nunjucks 1.7.9, on Home Assistant 2026.5.0 and 2026.12.2. It
  was not tested against a newer copy loaded first by another card.
- **If the engine is missing**, because it failed to start or another card removed
  it, template items show nothing and the visual editor reports "Template engine
  unavailable". Entity items are unaffected. Template items return on the next
  update once an engine is available again. Raw template text is never shown.
- **Time functions can lag.** The feature has no timer. Templates using `now()`
  or `relative_time` update when some Home Assistant state changes.

The feature does not track which entities a template reads. Every item is
recomputed on each Home Assistant state update, and only items whose result
changed are redrawn.

### Hiding items

Two optional settings decide whether an item is shown, and both must allow it.
Hidden items take no space and are skipped by keyboard and screen readers.

**`hide_when_inactive: true`** hides a rule item only while it is confirmed
inactive. These stay visible so that an alert is not silently hidden when its
sensor goes offline:

| Item result                        | Shown?                        |
| ---------------------------------- | ----------------------------- |
| Active                             | Yes                           |
| Inactive                           | No                            |
| Entity `unknown`                   | Yes, without a marker         |
| Entity `unavailable` or missing    | Yes, with its `?` or `—`      |
| Template `active` value is invalid | Yes, inactive, with a warning |

On a plain item, `hide_when_inactive` is ignored with a warning. In the visual
editor the **Hide when inactive** toggle appears only for rule items.

**`visibility`** is a list of Home Assistant dashboard conditions, or one
condition, and is YAML-only. The visual editor shows a read-only summary and
leaves the conditions unchanged. It supports `state`, `numeric_state`, `and`,
`or`, and `not`. A condition's entity is `entity_id`, then `entity`, then the
item's own `entity`.

```yaml
visibility:
  - condition: state
    entity: input_boolean.guest_mode
    state: "on"
  - condition: or
    conditions:
      - condition: numeric_state
        entity: sensor.kitchen_humidity
        above: 60
      - condition: state
        state_not: "off"
```

Conditions are evaluated as Home Assistant's own dashboard does. Know these
differences and limits:

- **State values are compared literally.** Home Assistant also treats a `state`
  or `state_not` value that is an entity ID as that entity's state. This feature
  does not.
- **Unusable conditions are skipped, with a warning**, as if they were not in
  the list, so a mistake never hides an item. That covers unsupported types
  (`screen`, `user`, `time`, `location`, `template`, `sun`, and the others), a
  condition with no `condition` key, one without `state`, `state_not`, `above`,
  or `below`, one with no resolvable entity, and a group with no usable
  conditions. Use your dashboard's own screen and user visibility on the card or
  section instead. The skipped conditions stay in your YAML.
- **`state: "on"` is not met by an unavailable or missing entity**, so it hides
  unavailable alerts. To hide a quiet alert but keep an offline sensor visible,
  use `hide_when_inactive`.
- A missing entity compares as `unknown`, and a missing entity in
  `numeric_state` is not met. Numbers are converted as Home Assistant converts
  them. Bounds are strict (`above` is greater than, `below` is less than).

### Colors

Only active items are tinted. Inactive, unavailable, and plain items share a
neutral background, and chip text always stays the normal text color.

`color` accepts a Home Assistant theme color name or a CSS color. On a rule item
it sets the active color for the icon and the tint. On a plain item it colors the
icon only. Clearing it restores the theme default.

- **A theme color name maps to the theme's variable.** `color: red` is Home
  Assistant's theme red, not CSS `red`. The names are `primary`, `accent`, `red`,
  `pink`, `purple`, `deep-purple`, `indigo`, `blue`, `light-blue`, `cyan`,
  `teal`, `green`, `light-green`, `lime`, `yellow`, `amber`, `orange`,
  `deep-orange`, `brown`, `light-grey`, `grey`, `dark-grey`, `blue-grey`,
  `black`, and `white`, plus `primary-text`, `secondary-text`, and `disabled` in
  YAML.
- **Any other value must be a valid CSS color**, such as `"#ff8800"`, `rgb()`, or
  `hsl()`. A value that is not valid, or that is a boolean or blank, is a
  warning and the item uses its default. The color picker's `state` and `none`
  values are not supported. A value with `var()` is accepted, but a working
  result is not guaranteed.

To show a state-dependent tint, give the item an active rule rather than a
templated plain color.

### Tap actions

| `tap_action` | Behavior                                                                       |
| ------------ | ------------------------------------------------------------------------------ |
| Omitted      | More-info for the item's `entity`. Template items without `entity` do nothing. |
| `more-info`  | Opens More-info. An optional `entity` sets another target.                     |
| `navigate`   | Opens `navigation_path` in the dashboard.                                      |
| `url`        | Opens `url_path`.                                                              |
| `none`       | Nothing. The item is passive.                                                  |

An item with a tap action is a button, and every other item is passive, with no
tab stop. `toggle` and `perform-action` are not supported in this release. An
unknown or malformed action is also not run. In each case the visual editor
shows a warning and the item is passive. Your YAML is not changed. A
`confirmation` is passed to Home Assistant unchanged.

A More-info target without a state is a passive item. For the item's own entity,
the "Entity not found" warning covers it. For a `tap_action.entity` with no
state, the visual editor warns "Target not found". The item becomes a button on
the next update after the target appears. `navigate` and `url` items are always
buttons when valid.

Taps on items, passive items, and the blank space in the row never trigger the
card's own body or icon action.

When you pick **Navigate** or **URL** in the visual editor, the address is empty
at first. The editor does not save a blank address, so the action is saved
incomplete, and the item is passive with a warning until you enter the path.

### Styling

Items need no styling for normal use. Set CSS custom properties with a
`style_vars` map on the feature for every item in it, or on a single item. Values
can be CSS, `var()` references, or templates, with the same behavior as card
[per-card styling](#per-card-styling): an empty, failed, or invalid result removes
that one override and the visual editor warns. Other items and the card are not
affected. `entity`, when the item has one, is available as a template variable in
`style_vars` templates on either item type. For a state-dependent look, prefer
`active` and the other template fields, and use `style_vars` templates for
exceptions.

| Variable (prefix `--area-hub-status-`) | Controls                                                        | Default                                             | Scope        |
| -------------------------------------- | --------------------------------------------------------------- | --------------------------------------------------- | ------------ |
| `item-height`                          | Indicator and chip height                                       | 32 px                                               | Feature only |
| `gap`                                  | Space between items                                             | 6 px                                                | Feature only |
| `border-radius`                        | Corner rounding                                                 | 999 px                                              | Feature only |
| `icon-size`                            | Icon glyph size                                                 | 18 px                                               | Feature/item |
| `font-size`                            | Chip text size                                                  | `--ha-font-size-s`                                  | Feature/item |
| `chip-padding`                         | Chip horizontal padding                                         | 10 px                                               | Feature/item |
| `chip-max-width`                       | Whole-chip maximum width                                        | 160 px                                              | Feature/item |
| `active-color`                         | Active tint and, unless set below, the active icon              | `--primary-color`                                   | Feature/item |
| `active-icon-color`                    | Active icon only                                                | The active color                                    | Feature/item |
| `inactive-color`                       | Inactive and unavailable icons, and the `—`                     | `--state-icon-color`, then `--secondary-text-color` | Feature/item |
| `plain-color`                          | Plain item icons                                                | The theme's neutral icon color                      | Feature/item |
| `text-color`                           | Chip text, except the unavailable `—`                           | `--primary-text-color`                              | Feature/item |
| `active-background-opacity`            | Active tint strength, a plain number from 0 through 1           | 0.2                                                 | Feature/item |
| `neutral-background`                   | Background of every state except active                         | 8% of the primary text color                        | Feature/item |
| `item-border`                          | A CSS `border` value for every item, drawn inside the item size | `none`                                              | Feature/item |

Item height, gap, and border radius belong to the whole row. Item-level
`style_vars` reject them, and also `--feature-height`, `--feature-button-spacing`,
and `--feature-border-radius`, with a warning that affects only that override.
The three `--feature-*` names work at feature level as aliases.

**Precedence.** For appearance, an item's own `style_vars` come first, then its
`color`, then feature `style_vars`, then a value inherited from a theme or the
host card, then the default. For height, `item_height` comes first, then feature
`style_vars` (`--feature-height` over `--area-hub-status-item-height`), then an
inherited `--area-hub-status-item-height`, then 32 px. When `item_height` is set
and the feature `style_vars` also set a height, the style value is ignored with a
warning on Item height. Neither value is rewritten.

**Themes and host `style_vars`.** These variables inherit like any CSS custom
property. Set them in a Home Assistant theme for a whole dashboard, in the host
card's `style_vars` for one card, and in feature or item `style_vars` only for
exceptions:

```yaml
type: custom:area-hub-card
area: kitchen
style_vars:
  --area-hub-status-active-color: var(--orange-color)
  --area-hub-status-item-border: 1px solid var(--divider-color)
features:
  - type: custom:area-hub-status
    items:
      - type: entity
        entity: binary_sensor.kitchen_motion
```

A solid active surface with a contrasting icon:

```yaml
- type: entity
  entity: binary_sensor.kitchen_leak
  color: red
  style_vars:
    --area-hub-status-active-background-opacity: "1"
    --area-hub-status-active-icon-color: var(--text-primary-color)
```

Values in `style_vars` of the feature and its items are checked against the type
of each variable above, and `var()` values are accepted without a guarantee. Other
custom properties, including unrecognized names under `--area-hub-status-`, pass
through without a check. `--area-hub-status-*` values set in the card's own
`style_vars` are not checked either, because the card validates only its own
properties, and an invalid inherited value follows normal CSS rules.

### The visual editor

The feature's editor opens from the card's feature list. Its list view has
**Alignment** and **Item height**, one row for each item, and **Add entity item**
and **Add template item**. Each row shows the item's live icon, name, and a
summary, plus buttons to move it up or down, edit it, or delete it. Deleting
does not ask for confirmation, and **Cancel** in the editor dialog discards it
with the other unsaved changes. A row for an item that renders nothing says
"Not shown" and why. A warning icon shows the number of warnings. Duplicating
and dragging items are not provided; use the move buttons.

The item view has the item's **Type** (Entity or Template), its problems, and the
fields for that type: Entity, Show state as text, Active states, Text, Active,
Icon, Name, Color, Hide when inactive, and Tap action. The item view's header
also has a **Documentation** link to the section for the item's type and a
**code editor** toggle that shows only the open item's YAML, with the item's
warnings beneath it. Valid YAML is saved as you type; text that is invalid, or
is not a mapping, is reported and not saved, and leaving the item discards it.
Automatic values appear as
placeholders or helper text and are never saved. Clearing a field removes its
key, and the editor never writes a blank. Template fields have a live preview
that uses the same engine as the dashboard. It says when a field renders empty
and falls back, and it shows the resolved `true` or `false` for `active`.

Warnings appear under the field they concern. Warnings for settings with no
control go in a **YAML settings** section. Choosing a different item type keeps
the shared fields and the entity and leaves the other type's fields in the YAML,
unused, so switching back restores them. A kept field that is not valid for the
new type, such as a template in `icon` on an entity item, shows a warning until
you edit it. Nothing is converted between types.

These settings are YAML-only, and the editor preserves them: `visibility`,
`style_vars` at both levels, `active_states: []`, a value of `state_content`
other than `state`, name parts that the editor cannot show, and any key it does
not know. If you edit the YAML of the open item, the editor returns to the list so
you never edit a different item than you expect. Edits to other items leave the
open item open.

### Differences from the card, and known limitations

- **`exclude_entities` is ignored.** The card passes its list to features, but
  items name their entities explicitly, so an item always shows its entity even
  if the card leaves it out of its own area scans.
- **The entity picker does not prioritize the host area.** Home Assistant's
  picker gives custom editors no way to list the area's entities first, so the
  picker shows the normal full list. It is not restricted, so entities outside
  the area can be chosen.
- **Item taps do not change anything.** `toggle` and `perform-action` are not
  supported, and hold and double-tap are not provided.
- **`visibility` conditions cannot be edited visually** and support only the five
  condition types above.
- **Only `state` is supported in `state_content`.** Use a template item for
  names, attributes, and times.
- **The feature's own text is English**: "Not found", "Active", "Inactive",
  "Status", and the list name "<area name> status". States and other text that
  Home Assistant formats follow your language.
- **Hiding every item keeps the slot.** The card's layout does not jump, and no
  message appears on the dashboard.
- **The row scrolls only by pointer or touch.** There are no arrow buttons or
  edge cues. Tab scrolls a focused button into view.

### Accessibility

The row is a list named "<area name> status", and hidden items are not counted.
Interactive items are buttons that Enter or Space activates, and passive items
have no tab stop. Each item has a label made of its name and current result,
such as "Kitchen window, Open" or "Open windows, 2, Active", and the same text as
a native tooltip. A tooltip appears only on pointer hover, so touch users do not
see it. Entity items read their state, and template rule items add "Active" or
"Inactive". The `?`, `—`, and icons are hidden from assistive technology because
the label carries them. In forced-colors modes, such as Windows high contrast,
active items have a 1 px `Highlight` border and others have none.

The feature uses your theme's colors, so contrast follows the theme. With Home
Assistant's default theme, the neutral icon color on the neutral surface
measures about 4.3:1 in the light theme and 2.8:1 in the dark theme, the
unavailable dash is in the same range, and the default active icon on its tint
is about 2.6:1 in the light theme. Chip text is well above 4.5:1 in both themes.
Active and inactive items also differ in their tint and their label, but if the
icons are hard to read, set `--area-hub-status-inactive-color`,
`--area-hub-status-plain-color`, or an item `color` in your theme or YAML.

### Host support

| Host                              | Support                                                           |
| --------------------------------- | ----------------------------------------------------------------- |
| `custom:area-hub-card`            | Supported, with the visual editor.                                |
| Home Assistant's native Area Card | See the result below. Not part of the support commitment.         |
| Tile card and other hosts         | Not supported. The feature is not offered where there is no area. |

Area Hub Status is offered wherever the host provides an area, which includes
Home Assistant's native Area Card. The feature cannot tell the two hosts apart,
so it does not hide itself there.

**Native Area Card result.** A focused check on Home Assistant 2026.5.0 and
2026.12.2, on December 19, 2026, found no problems. The picker offers Area Hub
Status, and adding it opens the feature's visual editor. Items render at their
normal 32 px height inside the card, with the list named "Kitchen status". A tap
on an interactive item, a passive item, or blank row space does not run the
card's own navigation. The check did not cover the Area Card's other layouts,
placement options, sizing, or long-running use, so treat other behavior as
untested. The feature is not offered for Tile cards.
