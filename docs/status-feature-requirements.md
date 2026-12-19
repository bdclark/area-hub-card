# Area Hub Status Feature: First-Release Requirements

**Status:** Agreed first-release contract, revised 2026-12-18. This replaces the
multi-entity status/count/value contract consolidated on 2026-12-16 (kept for
reference in `status-feature-requirements.old.md`). It describes a future card
feature; it does not describe shipped functionality or expand the Area Hub Card
baseline. Items marked **Open** need a product decision before implementation of
the affected behavior; the decision register lists them.

**How to read this document:** Requirements numbered `SF-*` define the first
release. The acceptance scenarios check them together in Home Assistant. The
decision register records settled and open choices; the implementation checks
and definition of done identify remaining implementation and release work.

## Purpose and relationship to the card

Provide a compact, visually consistent row of single-entity and template-driven
indicators and chips, without requiring a general-purpose control feature or
custom CSS for ordinary configuration. Use one feature type with ordered items
and allow multiple instances of that feature.

This document is the primary development specification for the status feature.
The [Area Hub Card requirements](card-requirements.md) are a secondary reference
and remain authoritative for existing host behavior. Consult relevant sections
only when the task affects or depends on those contracts. In particular, AH-05
owns feature slots and dashboard sizing; AH-11 owns feature hosting and context;
AH-13 owns card-level style overrides and template handling; AH-14 owns the
single alert badge attached to the card icon. This feature does not change those
contracts.

Direction:

- Each item has one **type** that says where its data comes from: one entity, or
  templates. Area-class aggregation is reserved as a later item type.
- Presentation follows content: an item with no text is an indicator, an item
  with text is a chip.
- Hiding uses a single “hide when inactive” toggle for the common case, which
  keeps `unknown`, `unavailable`, and missing items visible, plus Home
  Assistant's standard visibility conditions in YAML for anything else.
- Active styling uses a small exact-match rule for entities, with an `["on"]`
  default for on/off entities such as lights, switches, and binary sensors, and
  a boolean template for template items. There is no general condition engine.
- Reuse Home Assistant's own formats and controls wherever they exist, rather
  than inventing equivalents: `state_content` and name parts as on the Tile
  card, dashboard visibility conditions, `hass-action` tap actions,
  `ha-state-icon` and `formatEntityName` for identity, and Home Assistant's
  selectors in the editor. When a choice is otherwise open, prefer what Home
  Assistant already does.
- Accessibility matches Home Assistant's built-in card features: real buttons
  with labels for interactive items, no color-only status, and theme-aware
  focus. Custom focus management and keyboard scrolling are out of scope.
- Normal appearance needs no styling overrides. Item height is in the editor;
  feature/item YAML style maps with templates remain available.

### Why the previous contract was replaced

The 2026-12-16 contract let one item summarize several entities or an area
device class. Most of its complexity followed from that: partial-availability
results (`2+`, `—`, `+`/`?` markers), group identity defaults, group inspection
targets, per-domain active-state requirements, and staged editor transitions
between source variants. Single-entity items remove those cases, templates
cover deliberate aggregation, and the host card's secondary text (AH-04) and
alert badge (AH-14) continue to cover area-class readings and alerts.

## Consistent terminology

| Term                       | Meaning in this document                                                                                                                                                   |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Host card**              | The Home Assistant card containing the feature, initially Area Hub Card.                                                                                                   |
| **Status feature**         | One configured instance of this custom card feature.                                                                                                                       |
| **Feature slot**           | The space assigned by the host to one feature instance, regardless of its item count.                                                                                      |
| **Item**                   | One configured unit inside the status feature.                                                                                                                             |
| **Item type**              | Where an item's data comes from: `entity` or `template`. `area` is reserved.                                                                                               |
| **Indicator**              | A circular, icon-only presentation. Use “indicator,” not “badge,” “bubble,” or “activity,” for this shape.                                                                 |
| **Chip**                   | An elongated, fully rounded presentation containing an icon and text. Use “chip” consistently rather than “pill.”                                                          |
| **Item icon**              | The glyph inside an indicator or chip. It is distinct from the host's card icon.                                                                                           |
| **Item text**              | The visible text inside a chip: an entity's formatted state or a rendered template.                                                                                        |
| **Item name**              | A human-readable description used in the accessible label and tooltip. It is not visible text.                                                                             |
| **Active rule**            | The rule deciding whether an item is styled active or inactive: `active_states` for entities, `active` for templates.                                                      |
| **Rule item**              | An item with an active rule. It is styled active or inactive.                                                                                                              |
| **Plain item**             | An item without an active rule. It is never tinted; its icon may take a configured color.                                                                                  |
| **Active / inactive**      | A rule item whose rule matches or does not: the entity's known state against `active_states`, or a template's `active` result. `unknown` counts as inactive unless listed. |
| **Unavailable appearance** | An entity that is `unavailable` or not found: neither active nor inactive, shown neutral with the marker (SF-06).                                                          |
| **Confirmed inactive**     | Inactive with a state other than `unknown`. The only case `hide_when_inactive` hides.                                                                                      |
| **Marker**                 | The small `?` on an indicator, or `—` as chip text, for the unavailable appearance. Distinct from diagnostics.                                                             |
| **Neutral**                | The theme's inactive icon color on the neutral background: how inactive, plain, and unavailable items look.                                                                |
| **On/off domain**          | One of the domains that default to `active_states: ["on"]` (SF-04).                                                                                                        |
| **Dormant field**          | A field belonging to the other item type: preserved through round trips and ignored.                                                                                       |
| **Visibility**             | Whether an item is rendered, decided by `hide_when_inactive` and `visibility` conditions.                                                                                  |
| **Interactive item**       | An item with an enabled tap action (SF-11). All other items are **passive**.                                                                                               |
| **Alert badge**            | Reserved for the host's badge attached to its card icon under AH-14. This feature contains no alert badges.                                                                |

Problems are reported at four levels, from most to least severe. Use these
names consistently:

| Level               | Effect                                                                                                    |
| ------------------- | --------------------------------------------------------------------------------------------------------- |
| **Feature error**   | `setConfig` throws and the host shows its feature error box. Only for a malformed feature object (SF-01). |
| **Item diagnostic** | The item renders nothing, and the editor shows why. Siblings keep working.                                |
| **Field warning**   | That field uses its fallback and the item still renders; the editor shows the warning under the field.    |
| **Hint**            | Advice only, such as the naming hint in SF-10. Nothing is wrong.                                          |

None of these change saved YAML, and none is shown on the dashboard itself
except a feature error, which the host displays.

“Control” is reserved for functionality that changes something. An item that
opens More-info or navigates remains an indicator or chip with a tap action;
the first release has no state-changing actions.

## First-release requirements

### SF-01 — Feature boundary and host integration

Implement one registered Home Assistant custom card feature named
**Area Hub Status** with type `custom:area-hub-status`. It has an ordered `items`
list and works through the normal feature mechanism, without a special rendering
path in Area Hub Card. It must not depend on `custom-card-features` being
installed.

Re-evaluate results when configuration or relevant states change.

#### Host context

Area Hub Card renders each feature in its own slot, inside Home Assistant's
feature container, with the context `{ area_id, exclude_entities }`. The status
feature uses that context as follows:

- **`area_id`** names the row's accessibility list (“<area name> status,” SF-10)
  and lets the editor prioritize the area's entities in pickers. First-release
  items need no area otherwise.
- **`exclude_entities`** is ignored. Items name their entities explicitly, so an
  item whose entity the card excludes from its own area scans still shows it.
  Document this difference from the card.

#### Registration and the feature picker

Register through `window.customCardFeatures` with `configurable: true`, so it
appears in Home Assistant's feature picker with its editor. Provide
`isSupported(hass, context)`, returning true only when `context.area_id` is set.
The feature is then offered for Area Hub Card and Home Assistant's Area Card,
but not for Tile cards or other hosts, matching the compatibility table below.

Both the 2026.5.0 baseline and release 20261125.6 call `isSupported(hass,
context)`, with a context of `{ entity_id?, area_id? }`, and mark the older
`supported(stateObj)` as deprecated; do not provide `supported`. Both versions
also call `getStubConfig(hass, context)` when the feature is added.

#### Configuration errors and `setConfig`

Area Hub Card calls each feature's `setConfig` with a copy of its configuration
to detect errors, and replaces the whole feature with an error box if it throws.
The status feature's `setConfig` therefore throws only for a malformed feature
object: a missing or wrong `type`, or `items` that is present but not a list.
Every item-level problem, including an unknown item type or an entry that is
not an object, is recorded and shown as an item diagnostic (SF-13), never
thrown, so valid sibling items keep working. `setConfig` must not modify the
object it receives.

#### Click isolation

Area Hub Card already stops clicks inside a feature slot from reaching the card's
own actions. The feature still stops propagation from its own items, including
items with action `none`, so it behaves correctly in hosts that do not isolate
clicks the same way.

#### Slot and alignment

Each instance occupies one host feature slot. Host feature position and item
alignment are separate settings: Bottom/Inline chooses the slot; alignment
chooses where the rendered items sit inside it. Each instance can have its own
alignment.

Hiding all items leaves the feature empty but does not remove the host's
allocated slot or promote other features. The feature does not add an
empty-state message to the dashboard. The editor may explain why nothing
currently appears.

#### Distribution

Ship the feature in the existing self-contained `dist/area-hub-card.js` bundle,
using the same repository, release version, dashboard resource, and installation
path as Area Hub Card. Retain `hacs.json`'s `filename: area-hub-card.js` and the
single-artifact build contract.

Loading that resource registers both the card and the feature, including its
feature-picker and editor registration, without requiring a card instance to be
rendered. Registration uses the standard custom-feature mechanism.

Share formatting, style evaluation, template evaluation, and validation with the
card through modules independent of the card element. The feature receives
configuration, current Home Assistant state, and standard context; it must not
reach into a host card instance's private implementation. A standalone feature
build is not planned (Deferred scope).

#### Host compatibility

| Host                              | First-release commitment                                                    |
| --------------------------------- | --------------------------------------------------------------------------- |
| `custom:area-hub-card`            | Only required host; complete behavior and visual-editor support             |
| Native Home Assistant Area Card   | Optional compatibility target; failures or limitations do not block release |
| Tile Card and other feature hosts | Outside initial support commitments                                         |

Retain Home Assistant **2026.5.0** as the minimum supported version. Verify all
required behavior on that baseline and a current stable release with Area Hub
Card, including Bottom/Inline placement, editor round trips, sizing, scrolling,
and tap actions. Required-host failures are release blockers; do not silently
raise the minimum or weaken these requirements.

Because first-release items need no area context, other hosts are more likely to
work than under the previous contract. That is not a support commitment: give
native Area Card a focused optional check, document tested versions and
limitations if it passes, and defer it otherwise. Registration alone is not a
claim of compatibility.

### SF-02 — Item types and presentation

| Type       | Data                                                    | Indicator when             | Chip when              | Active rule              |
| ---------- | ------------------------------------------------------- | -------------------------- | ---------------------- | ------------------------ |
| `entity`   | Exactly one entity                                      | `state_content` is omitted | `state_content: state` | Optional `active_states` |
| `template` | Templates for icon, color, name, text, and active state | `text` is omitted or blank | `text` is configured   | Optional `active`        |
| `area`     | Reserved; see Deferred scope                            | —                          | —                      | —                        |

`type` is required; never infer it. An unrecognized `type`, including `area`, is
an item diagnostic and renders nothing for that item.

Presentation is decided by configuration, not by a runtime result. An item
configured as a chip stays a chip when its text is unavailable or renders
empty, so the row does not shift as states change. There is no separate shape
selector.

A template item's `text` that is an empty or whitespace-only literal counts as
omitted, so the item is an indicator; the editor removes the key when the field
is cleared. A `text` template that renders empty still makes a chip showing `—`
(SF-05).

The same entity may appear in several items. Preserve configured item order and
do not sort active items ahead of inactive ones.

### SF-03 — Entity items

An entity item has one required `entity` ID. Users may choose any entity,
including entities outside the host area. The editor's entity picker prioritizes
entities in the host area when one is available.

Two cases are kept apart:

- **Configuration error:** `entity` is missing, not a string, or not in
  `domain.object_id` form, including a new item before an entity is picked. The
  item gets an item diagnostic and renders nothing.
- **Entity not found:** the ID is well-formed but has no state in Home
  Assistant, as after an entity is deleted or renamed. This is a runtime case,
  not a configuration error: the item renders with SF-06's “Not found”
  appearance, so the user can see that it needs attention.

`state_content` is optional. It uses the same key as Home Assistant's Tile card
and badges, so later releases can add values without new syntax:

| `state_content`       | Presentation | Item text                                       |
| --------------------- | ------------ | ----------------------------------------------- |
| Omitted               | Indicator    | None                                            |
| `state`, or `[state]` | Chip         | Home Assistant's formatted state for the entity |

As in Home Assistant, the value may be a single string or a list. The first
release supports only `state`. Any other value, including Home Assistant's own
`last_changed`, `last_updated`, or an attribute name, or a list containing one,
is a field warning, and the item renders as an indicator. The value is
preserved so a later release can support it.

Formatted state uses Home Assistant's own formatting, including localized state
text, units, and display precision. Preserve valid zero readings. Textual states
are valid chip text; a chip need not be numeric.

The state is not always the reading a user expects. A `climate` entity's state
is its operating mode, such as “Heat,” not its temperature, as on Home
Assistant's Tile card. Document this, with the alternatives: a template item
with `text: "{{ state_attr(entity, 'current_temperature') }}°"`, or an entity
item for the room's temperature sensor.

Other content is deferred, and template items already cover it:

| Content                 | Why deferred                                                         | Template item alternative                                    |
| ----------------------- | -------------------------------------------------------------------- | ------------------------------------------------------------ |
| Name                    | Names are never visible text (SF-10); long names would truncate      | `text: "{{ state_attr(entity, 'friendly_name') }}"`          |
| An attribute            | Needs an attribute picker and formatting rules in the editor         | `text: "{{ attr_value_translated(entity, 'attribute') }}"`   |
| Last changed or updated | Relative times need a timer to stay current, which the feature lacks | `relative_time`, which updates only on state changes (SF-05) |

### SF-04 — Active rules and visibility

#### Entity active rule

`active_states` is an optional nonempty list of raw state strings. The item is
active when the entity's current raw state exactly matches one entry. Matching
is case-sensitive and uses raw Home Assistant states, not localized text. Quote
YAML state strings such as `"on"` and `"0"`.

| Situation                                  | Result                                                         |
| ------------------------------------------ | -------------------------------------------------------------- |
| `active_states` configured                 | Rule item, using the configured list                           |
| Omitted, entity domain is an on/off domain | Rule item, defaulting to `["on"]`                              |
| Omitted, any other domain                  | Plain item: no active/inactive styling                         |
| Entity state is `unknown`                  | Active only if `unknown` is listed; otherwise inactive (SF-06) |
| Entity `unavailable` or missing            | Unavailable appearance (SF-06), never active, even if listed   |

The on/off domains are those whose states are just `on` and `off`:
`binary_sensor`, `input_boolean`, `switch`, `light`, `fan`, `siren`,
`humidifier`, and `remote`. Each gets the same default, `["on"]`; there are no
per-domain state lists. Domains whose states carry their own meaning, such as
`lock` (`unlocked`), `cover` (`open`), and `media_player` (`playing`), stay plain
unless configured, because whether those states are good or an alert is the
user's call.

The default depends on the domain in the configured entity ID, not on the
entity's current state or availability. Do not use truthy/falsy interpretation:
`"off"` and `"0"` have no implicit meaning. Keep only “state is one of these
values.”
`active_states` does not support numeric comparisons, attribute predicates,
negation such as “anything but `off`,” or durations, and these are not planned
(Deferred scope): a template `active` rule or a Home Assistant helper entity
supplies more complex signals.

#### Template active rule

A template item's optional `active` value is a template, or a literal `true` or
`false`. The item is a rule item when `active` is configured. It is active when
the result is boolean `true` and inactive when it is boolean `false`.
`ha-nunjucks` already returns a boolean for a rendered `true` or `false` in any
case, so `{{ count > 0 }}` works without extra handling. Any other result,
including an empty result or a render error, is a field warning: render the item
inactive and keep the rest of the item working. Do not interpret other strings
or numbers as truthy.

#### Visibility

Two optional settings decide whether an item renders. Both must allow it:

1. `hide_when_inactive` covers the common case of hiding an item unless it is
   active, without repeating its entity or states.
2. `visibility` takes Home Assistant dashboard conditions for anything else.

Visibility and active styling are otherwise independent. A hidden item is not
rendered and has no focus stop. Items appearing or disappearing shift their
neighbors; do not reserve space for hidden items.

##### `hide_when_inactive`

A boolean, defaulting to `false`. When `true`, a rule item is hidden only while
it is **confirmed inactive**:

| Item result                                 | Rendered with `hide_when_inactive: true`   |
| ------------------------------------------- | ------------------------------------------ |
| Active                                      | Yes                                        |
| Inactive                                    | No                                         |
| Entity `unknown`                            | Yes, without a marker                      |
| Entity `unavailable` or missing             | Yes, with its SF-06 `?` or `—`             |
| Template `active` renders an invalid result | Yes, inactive styling with a field warning |

Unknown, unavailable, and missing items stay visible so that an alert whose
sensor has not reported, or has dropped offline, is not silently hidden. An
invalid template result is not confirmed inactive, so the item also stays
visible; the field warning explains why.

On a plain item, which has no active rule, `hide_when_inactive` is ignored with a
field warning. In the editor it appears as a **Hide when inactive** toggle, shown
only for rule items.

##### `visibility`

An optional list of conditions in Home Assistant's dashboard visibility shape.
All listed conditions must be met. An omitted or empty list is always met.
`visibility` is YAML-only in the first release (SF-13).

Support these condition types, all present in both the 2026.5.0 baseline and
current Home Assistant releases:

| Condition       | Fields                                                                                   |
| --------------- | ---------------------------------------------------------------------------------------- |
| `state`         | Optional `entity`/`entity_id`, optional `attribute`, and `state` or `state_not`          |
| `numeric_state` | Optional `entity`/`entity_id`, optional `attribute`, and at least one of `above`/`below` |
| `and`           | `conditions`: a list; met when all are met                                               |
| `or`            | `conditions`: a list; met when any is met                                                |
| `not`           | `conditions`: a list; met when not all are met                                           |

Evaluate them with these rules, which follow Home Assistant's frontend
(`validate-condition.ts`) on both supported versions:

| Rule                     | Behavior                                                                                                              |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| Entity                   | `entity_id` if present, otherwise `entity`, otherwise the item's `entity`. With none of these, warn and treat as met. |
| Missing entity           | `state` compares against `unknown`. `numeric_state` is not met.                                                       |
| Attribute                | Compare the attribute's value as a string; a missing or null attribute compares as `unknown`.                         |
| `state`                  | Met when the state is in the list (a single string counts as a one-item list). Raw states, exact, case-sensitive.     |
| `state_not`              | Met when the state is not in the list. A missing or `unavailable` entity therefore meets `state_not: "off"`.          |
| Both `state`/`state_not` | `state` wins, as in Home Assistant.                                                                                   |
| `numeric_state` value    | Parse the state as a number; a non-numeric state (including `unknown`/`unavailable`) is not met.                      |
| `above` / `below`        | Strict: state > `above` and state < `below`. A bound that is an entity ID uses that entity's numeric state.           |
| Invalid bound            | A bound that is not a number or a resolvable entity is ignored, as in Home Assistant.                                 |
| Empty `and`/`or`/`not`   | Met.                                                                                                                  |

Defaulting `entity` to the item's entity matches Home Assistant, which falls back
to the card's context entity in the same way. Accepting `entity_id` matches
current releases, which also accept the core automation shape; write `entity`
when the feature generates a condition.

Two deliberate differences from Home Assistant:

- **State values are compared literally.** Home Assistant also treats a `state`
  or `state_not` value that is an entity ID as that entity's current state. This
  feature does not; document it as a known difference.
- **Unsupported conditions are met, not failed.** Home Assistant evaluates an
  unrecognized condition as an incomplete state condition, which hides the card.
  Here, `screen`, `user`, `time`, `location`, `view_columns`, core automation
  conditions such as `template` or `sun`, and any unknown type are preserved,
  produce a field warning, and are treated as met, so a typo never silently
  hides an item. Dashboards already handle screen and user visibility at the
  card or section level.

Because `state: "on"` is not met when an entity is unavailable, the `visibility`
form hides unavailable alerts. Document `hide_when_inactive` as the way to hide
quiet alerts while keeping offline sensors visible.

##### Update tracking

An item's visibility depends on every entity its conditions read, including
entities used as `above`/`below` bounds. If the feature limits re-rendering to
changes in entities it uses, include these condition entities, or visibility will
go stale.

### SF-05 — Template items

Template items are the escape hatch for anything an entity item cannot express,
such as counts across several entities or state-dependent icons. Entity items
remain the default: they are fully editable with pickers and validated fields.
Do not allow templates in entity item fields; use a template item instead.

#### Fields

Only `icon`, `color`, `name`, `text`, `active`, and `style_vars` values accept
templates. `entity`, `state_content`, `hide_when_inactive`, `visibility`, and
`tap_action` are always literal.

A field value containing `{{ }}` or `{% %}`, including across line breaks, is a
template; any other string is a literal. Use the same detection as card
`style_vars` under AH-13; the package's own `hasTemplate` check misses templates
that span lines.

A literal number in YAML, such as `text: 0` or `name: 123`, is read as its
string form. A literal boolean is valid only for `active`. Any other non-string
value is a field warning and uses the field's fallback.

| Field    | Rendered as                          | Empty, nullish, or error result                  |
| -------- | ------------------------------------ | ------------------------------------------------ |
| `icon`   | Icon string, such as `mdi:door-open` | Default icon (below); warning on error only      |
| `color`  | Color, as in SF-07                   | Theme default; warning on error or invalid color |
| `name`   | Item name for label and tooltip      | Default name (below); warning on error only      |
| `text`   | Chip text, displayed as rendered     | Chip shows `—`; warning on error only            |
| `active` | Boolean, under SF-04                 | Inactive; warning                                |

#### Rendered results

Render every templated field and templated `style_vars` value through the
card's shared `renderTemplateValue` (`src/template-render.ts`), which card
`style_vars` already use. It renders through a derived copy of the shared
`ha-nunjucks` environment with HTML escaping turned off, so `&`, `<`, `>`, and
quotes in states or names come through as typed, including a literal `&amp;`.
The shared environment's own escaping is left unchanged, because other cards on
the page use it. Display stays safe because Lit escapes text itself.

`renderTemplateValue` keeps `ha-nunjucks`' result handling, so the feature
interprets results as follows:

- **Empty results.** `None`, `null`, and `undefined` render as an empty string,
  so a template can deliberately fall back by rendering nothing.
- **Booleans outside `active`.** A rendered `true` or `false`, in any case,
  becomes a boolean in every field. In `text` and `name`, display a boolean as
  lowercase `true` or `false`. In `icon` and `color`, it is invalid: warn and
  use the fallback.
- **Trimming.** Results are trimmed of surrounding whitespace.

`renderTemplateValue` currently takes no template context. Extend it with an
optional context argument for the `entity` variable below, rather than adding a
second renderer, so the card and the feature keep one rendering path.

#### The `entity` field

An optional `entity` field ties a template item to one entity without making it
an entity item. When set, it:

- is available to every template on the item as the variable `entity`, holding
  the entity ID, so a template can be reused by changing one field;
- supplies the default icon and name when `icon` or `name` is omitted, blank, or
  renders empty, as for an entity item (SF-10);
- is the default entity for `visibility` conditions (SF-04); and
- makes More-info the default tap action and is its default target (SF-11).

It does **not** drive availability. A template item never shows the SF-06 `?`
marker, even when its `entity` is unavailable; its templates decide what to
show. Document this, with an example that renders `—` for an unavailable entity
if the user wants that behavior.

Example: a temperature chip that turns active above 26 °C, using the entity's
own icon, name, and formatted state:

```yaml
- type: template
  entity: sensor.kitchen_temperature
  text: "{{ state_translated(entity) }}"
  active: "{{ states(entity) | float(0) > 26 }}"
  color: red
```

#### Evaluation and updates

Render templates as described under Rendered results, passing the item's
`entity` (when set) as template context. No `ha-nunjucks` global is named
`entity`, so the variable does not shadow a function.

`ha-nunjucks` starts asynchronously, after Home Assistant's connection is ready,
and its shared environment (`window.haNunjucks.env`) does not exist until then.
`renderTemplateValue` returns no result while it is missing, and
`isTemplateEngineReady()` reports it, so the feature distinguishes these cases:

- **Not ready yet:** template items render nothing, as before states load
  (SF-06), and re-check on the next update. Entity items are unaffected.
- **Startup failed:** if `ha-nunjucks` gives up, for example after a connection
  timeout, it removes its environment and does not retry. Treat the engine as
  failed once states have loaded and no environment exists after the next
  update. Each template item then shows one item diagnostic, “Template engine
  unavailable,” and renders nothing.

Never display a raw, unrendered template.

A template can read any entity, so the feature cannot know which state changes
affect it. Re-render template items on every Home Assistant state update, even if
other items limit their updates to the entities they use. Keep each field's last
rendered output and redraw an item only when an output changes, so frequent
updates do not cause needless rendering. Compare resolved values, after
defaults are applied, not raw template output: an `entity`-derived default icon
can change with state, such as an open versus closed door, while every template
output stays the same.

Templates using time functions such as `now()` or `relative_time` re-render only
when some Home Assistant state changes. Do not add a timer in the first release;
document that such templates may lag.

A failing field never prevents the item's other fields, other items, or the host
from working. Do not save rendered results into configuration.

#### Engine behavior to document

Templates run in the browser through `ha-nunjucks` 1.7.9 or later, not through
Home Assistant's server-side Jinja engine. User documentation must say:

- **Syntax is Nunjucks, not Jinja.** Most Home Assistant template functions are
  implemented, but regular expressions, Python string methods, and some edge
  cases differ. Results may not match Developer Tools. Link the `ha-nunjucks`
  function list.
- **`state_translated` includes units here.** In `ha-nunjucks` it uses the
  frontend's own entity formatter, the same one entity chips use, so it returns
  units and display precision (for example “21.5 °C”). Home Assistant's
  server-side `state_translated` does not include units.
- **Typos render empty, not as errors.** An undefined name, such as `entty`
  for `entity`, renders as empty text, so the field silently uses its fallback.
  Use the editor's live preview to catch these.
- **No HTML escaping.** `&`, `<`, `>`, and quotes display as rendered; no
  `| safe` filter is needed.
- **Registry-based functions may be briefly empty.** `ha-nunjucks` loads the
  label and entity registries asynchronously after startup. Templates using
  label, area, or registry helpers can render empty on the first render and
  correct themselves on the next state update.
- **The engine version is shared.** `ha-nunjucks` keeps one environment on the
  page, and the newest version loaded by any custom card replaces it for every
  card. Template behavior can therefore change when another card is installed or
  updated. This already applies to card `style_vars`.

### SF-06 — Availability

An entity item depends on one entity. Home Assistant distinguishes “no value yet”
from “not responding,” and the feature does too:

- **`unknown`** is a state. It means there is no value yet, and for some
  entities, such as a `button`, `scene`, or `event` that has never been used, it
  is the normal resting state. It gets no marker.
- **`unavailable`** and a missing state object mean the entity is not
  responding or does not exist. These are actionable and get the `?` marker.

| State                      | Indicator                               | Chip                                      | Can be active?                          | With `hide_when_inactive` | Label reason  |
| -------------------------- | --------------------------------------- | ----------------------------------------- | --------------------------------------- | ------------------------- | ------------- |
| `unknown`                  | Neutral icon, no marker                 | Neutral, Home Assistant's formatted state | Only if `unknown` is in `active_states` | Stays visible             | “Unknown”     |
| `unavailable`              | Neutral icon with a small `?`           | Neutral, text `—`                         | Never                                   | Stays visible             | “Unavailable” |
| Entity has no state object | `mdi:link-variant-off` with a small `?` | Neutral, text `—`                         | Never                                   | Stays visible             | “Not found”   |

A chip at `unknown` shows Home Assistant's formatted text for it, the localized
“Unknown,” as the tile card does. Chips at `unavailable` or with no state object
show the compact `—`, and the label carries the reason.

`unknown` stays visible under `hide_when_inactive` even though it is not active:
a leak sensor at `unknown` after a restart is not confirmed dry, so it should not
vanish. This is the only place `unknown` is treated differently from other
states.

The `?` marker and `—` text make unavailability visible without relying on
color. Unavailable and missing items are hidden only by an explicit `visibility`
condition (SF-04).

Template items have no availability behavior of their own: their templates
decide what to show. A template render error uses the fallbacks in SF-05 and a
field warning; it does not add a `?` marker.

#### Marker treatment

Draw the `?` marker at the upper inline-end corner inside the indicator's visible
shape, starting at approximately 10 px. Use a contrasting theme foreground rather
than a severity color, with a small surface-colored knockout only if needed to
separate it from the icon. The marker stays inside the item and does not change
row alignment or the item's size. Chips use `—` instead of a marker and never
show both.

The marker is decorative: hide it from assistive technology and include the
reason in the item's label instead (SF-10). Do not add warning triangles, red
error styling, animations, or reduced item opacity for unavailable data.

#### Before states load

If `hass` or `hass.states` is not yet available, render no items rather than
showing them as not found. Once `hass.states` exists, an entity with no state
object is “Not found.” Home Assistant loads states before it renders a dashboard,
so this mainly covers the first render of a feature. Entities whose integrations
are still starting report `unavailable` and render under the table above.

### SF-07 — Colors

A tinted background means one thing: the item is active. Every other state uses
the same neutral surface. Color on a plain item is an icon accent only, and chip
text stays readable unless there is no data to show.

| Item state          | Icon                                                  | Chip text                | Background                  |
| ------------------- | ----------------------------------------------------- | ------------------------ | --------------------------- |
| Active rule item    | Active icon color; the active color by default        | Theme primary text color | Active color at 20% opacity |
| Inactive rule item  | Neutral theme icon color                              | Theme primary text color | Neutral surface             |
| Plain item          | `color` when configured, otherwise neutral icon color | Theme primary text color | Neutral surface             |
| Unknown (SF-06)     | Neutral icon color, no marker                         | Theme primary text color | Neutral surface             |
| Unavailable (SF-06) | Neutral; indicators add `?`                           | `—`, neutral icon color  | Neutral surface             |

Resolve the default active color through `--primary-color`. Resolve neutral icons,
and the unavailable `—`, through `--state-icon-color` with
`--secondary-text-color` as fallback. Use `--primary-text-color` for chip text.
The neutral surface defaults to the primary text color mixed at 8% with
transparent; confirm it in light/dark visual checks. Apply opacity to
backgrounds only; icons and text stay fully opaque. Items have no border by
default.

Inactive chips keep normal text because their text is still information, such as
“Idle” or a count of `0`. The neutral background and icon distinguish them from
active chips, consistent with Home Assistant's tile icons.

Each item has one optional `color`:

- On a rule item it sets the active color, which drives both the active icon and
  the active tint. Inactive appearance stays neutral.
- On a plain item it colors the icon only. The background stays neutral, so a
  tint is never shown for an item that is not active.

Chip text never takes the item's color. Clearing the color restores the theme
default. Accept Home Assistant's shared color-picker theme/named choices and
custom hex values; template items may also render a color (SF-05). Do not infer
colors from domain, device class, or state.

Users who want a state-dependent signal with a tint should give the item an
active rule (`active_states`, or a template item's `active`) rather than
templating a plain item's color. A templated plain color stays a subtle icon
accent by design.

In the editor, label the picker **Active color** for rule items and **Icon
color** for plain items.

The active icon color defaults to the active color but can be overridden
separately through `--area-hub-status-active-icon-color` (SF-12). Together with
`--area-hub-status-active-background-opacity`, this allows a solid active
surface with a contrasting icon, for example:

```yaml
- type: entity
  entity: binary_sensor.kitchen_leak
  color: red
  style_vars:
    --area-hub-status-active-background-opacity: "1"
    --area-hub-status-active-icon-color: var(--text-primary-color)
```

No animations, flashing, threshold palettes, or separate icon/background pickers
in the editor. Tint strength, the active icon color, the neutral background,
borders, and typography stay in YAML style overrides (SF-12).

### SF-08 — Alignment, order, and overflow

Offer feature-level `alignment: start | end`, defaulting to `start`. These follow
the reading direction: left/right in left-to-right dashboards, reversed in
right-to-left. Align the visible group within the slot without stretching items.
Each instance keeps its configured alignment when the host switches Bottom/Inline
placement. No Center or space-between option.

Keep one horizontal line, vertically centered, with natural item widths. End
alignment does not reverse configured order. No per-item positioning or
wrapping; use multiple feature instances for additional rows.

Use CSS logical properties (`inline-start`/`inline-end`, `margin-inline`, and
similar) throughout so right-to-left layout needs no separate code path.

#### Long chip text

Chips use natural width up to a default **160 px maximum for the whole chip**,
including icon and padding. Keep text on one line with an ellipsis when needed.
Never clip the icon to satisfy the cap. The full text stays in the item's label
and tooltip (SF-10).

Expose `--area-hub-status-chip-max-width` at feature and item scope, YAML-only.

#### Horizontal scrolling

Keep overflowing content reachable in a scroll container inside the assigned
slot. Do not widen the host, wrap, shrink items, or drop later items.

- When items fit, honor Start/End alignment. When they overflow, start at the
  first configured item for either alignment, so End alignment never strands
  leading content. Implement End alignment with `margin-inline-start: auto` on
  the first rendered item, not `justify-content: flex-end`, which pushes
  overflowing content past the start edge where it cannot be scrolled to.
- Do not reset the scroll position on state updates, and do not auto-scroll to
  newly shown items. Lit keeps the row's DOM between updates, so this needs no
  extra position tracking.
- Support touch swiping, trackpad scrolling, Shift+wheel, and the scrollbar. Do
  not convert vertical mouse-wheel movement into horizontal scrolling.
- Use `scrollbar-width: thin`. The scrollbar appears only while the row
  overflows. It must not clip items or focus rings; in automatic rows the row may
  grow by the scrollbar's height while overflowing.
- No edge fade or other “more content” cue, and no scroll-arrow buttons. A
  partly visible item at the edge and the scrollbar signal that more exists.
  Tracking scroll position for a cue needs listeners and resize observers, and
  the CSS-only alternative, scroll-driven animations, is not yet reliable in
  every supported browser.

Keyboard access follows from SF-10: interactive items are buttons, and the
browser scrolls a focused button into view. The row itself is not a Tab stop,
and there are no custom arrow-key bindings. Passive items past the edge remain in
the accessibility tree for screen readers. Users who need every item visible at
once should use more space or additional feature instances.

### SF-09 — Compact dimensions and height

| Dimension                                  | Default                                         |
| ------------------------------------------ | ----------------------------------------------- |
| Indicator diameter and chip visible height | 32 px                                           |
| Item icon glyph                            | 18 px                                           |
| Chip text                                  | Home Assistant body font, 12 px at font scale 1 |
| Gap between items                          | 6 px                                            |
| Chip horizontal padding                    | 10 px                                           |
| Gap between a chip's icon and text         | 4 px, starting value for visual tuning          |
| Corners                                    | Circle / fully rounded ends                     |

The visible shape is also the pointer target. There is no enlarged invisible hit
area. At the 32 px default, items meet the WCAG 2.2 AA minimum target size of
24 × 24 px. If an override makes an interactive item's visible height smaller
than 24 px, reserve a 24 × 24 px layout box centered on the shape so targets do
not crowd each other; passive items have no minimum.

Use the same visible height for indicators and chips. Respect Home Assistant font
scaling: when an item's content (icon, text, padding) needs more height than
requested, grow all rendered items in the instance to that height together,
rather than clipping or producing uneven heights. Hidden items do not contribute.

The row's natural height is the effective item height. The host's grid height is
a separate quantity under AH-05: smaller content does not reduce fixed Sections
row recommendations, and `grid_options.rows: auto` gives intrinsic height. Hiding
every item does not remove the host's feature slot.

#### Height configuration

Offer an optional feature-level `item_height` number in pixels, labeled **Item
height**, with helper text: “Visible indicator and chip height.” Require a finite
positive value when supplied. Unset follows the rest of the order below, ending
at the 32 px fallback; opening and saving the editor must not write an
explicit `32`.

Resolve requested height in this order:

1. Explicit `item_height`.
2. Feature-local `style_vars`: `--feature-height` wins over
   `--area-hub-status-item-height`.
3. Inherited `--area-hub-status-item-height`, such as from a theme or host
   `style_vars`.
4. 32 px fallback.

`item_height` is first because it is the explicit configuration field the editor
shows; a change there must always take effect. Apply it last, as
`--feature-height` on the feature's host element, so it overrides any
`style_vars` value. When `item_height` and a feature-local height in
`style_vars` are both set, show a field warning on **Item height** that the
style value is being ignored. Neither value is rewritten.

Home Assistant's feature container sets `--feature-height: 42px` and
`--feature-button-spacing: 12px` locally in both the 2026.5.0 baseline and
current releases, so `var(--feature-height, 32px)` alone would inherit 42 px.
Establish compact defaults on this feature's host element instead:

```css
:host {
  --feature-height: var(--area-hub-status-item-height, 32px);
  --feature-button-spacing: var(--area-hub-status-gap, 6px);
  --feature-border-radius: var(--area-hub-status-border-radius, 999px);
}
```

An inherited generic 42 px height or 12 px spacing therefore does not replace
the compact defaults. A generic variable set directly in this feature's
`style_vars` overrides the local mapping, except that `item_height` overrides
both height variables. Spacing and rounding remain YAML-only.

In fixed Sections rows, Area Hub Card gives each bottom feature a full
dashboard grid row (AH-05); the card sizes that row to fit a default 42 px
feature beside its 56 px main row. A 32 px status row therefore leaves roughly
24 px spare, comfortably enough for a thin scrollbar. Confirm this in the normal
browser checks.

### SF-10 — Item icons, names, and accessibility

#### Identity defaults

| Item type               | Default icon                                                              | Default name                                       |
| ----------------------- | ------------------------------------------------------------------------- | -------------------------------------------------- |
| Entity                  | Entity's configured icon, otherwise Home Assistant's state-dependent icon | Home Assistant's default entity name (below)       |
| Entity, not found       | `mdi:link-variant-off`                                                    | The configured entity ID                           |
| Template, with `entity` | As for an entity item                                                     | As for an entity item                              |
| Template, no `entity`   | `mdi:information-outline`                                                 | “Status” (English, like the feature's own strings) |

Draw entity-derived icons with Home Assistant's `ha-state-icon`, as the card's
alert badge already does. It applies the entity's own icon setting,
state-dependent icons, and icon translations, so the feature does not
reimplement Home Assistant's icon rules. An entity's automatic icon may change
with state; an explicit `icon` stays fixed. The `?` marker must remain
distinguishable on custom icons.

#### Names

Resolve entity names with Home Assistant's `formatEntityName`, as the card's
alert badge does. With no `name`, its default in both supported versions is the
device name followed by the entity name, such as “Kitchen Leak Sensor
Moisture,” without the area.

An entity item's `name` uses the same format as Home Assistant's Tile card. It
is either:

- a **string**, used as entered; or
- **name parts**: one part or a list, each `{ type: entity }`, `{ type: device }`,
  `{ type: area }`, `{ type: floor }`, or `{ type: text, text: "…" }`. The parts
  are passed to `formatEntityName`, which joins them with a space. For example,
  `name: { type: entity }` drops the device name.

The editor uses Home Assistant's `entity_name` selector for entity items, which
offers the parts, combinations of them, and custom text in both supported
versions. A template item's `name` is a plain string or a template (SF-05) and
does not accept name parts. Name parts on an entity whose state is not found
fall back to the configured entity ID.

Clearing or blanking `icon` or `name` restores the automatic default without
rewriting YAML. Entity, device, and area renames and language changes update
derived names; a string name stays as entered. The editor previews the resolved
icon and name without saving them.

Names describe the item, not its result: do not derive “open” or “safe” from an
active rule. Names appear in the label and tooltip, never as visible text.

A template item with neither `entity` nor `name` is labelled “Status,” so
several of them are indistinguishable to a screen reader. The editor shows a
hint, not a warning, on such items: “Add a name so screen readers can tell this
item apart.”

Per-state icon overrides, separate tooltip text, and visible-name toggles are
not provided; template items cover state-dependent icons and names.

#### Accessibility baseline

Match the accessibility of Home Assistant's built-in card features. The first
release requires:

- **The row is a list.** Give the row `role="list"` and each rendered item
  `role="listitem"`, so screen readers announce the row and its item count.
  Give the list an accessible name: “<area name> status” when the host provides
  an area context, otherwise “Status.” Hidden items are not rendered and are not
  counted.
- **Interactive items are buttons.** Inside its list item, render each
  interactive item as a native `<button>` with an accessible label. Enter or
  Space activates it once.
- **Passive items use visible-to-screen-reader text, not `aria-label`.** A
  passive item has no button and no Tab stop. Put its label in visually hidden
  text inside the list item. ARIA does not allow `aria-label` on a generic
  element, and several screen readers ignore it there.
- **Labels combine name and current result.** Use the item name, then the chip
  text or the localized entity state, then any SF-06 reason. Examples:
  “Kitchen window, Open”; “Kitchen temperature, 21.5 °C”; “Kitchen moisture,
  Unavailable”; “Doorbell button, Unknown.” Do not repeat a reason that the
  formatted state already says, as with `unknown`. For plain indicators, the
  localized state is enough; do not guess meanings from custom `active_states`.
  Labels do not describe the tap action; the button role already signals that
  the item does something.
- **Decorative parts are hidden.** Hide the item icon, the `?` marker, and the
  visible chip text from assistive technology, since the label already carries
  them.
- **No color-only status for unavailability.** Unavailability uses the `?`
  marker or `—` (SF-06). Active versus inactive is conveyed by color and tint
  visually, as in Home Assistant's tile icons, and by the label for screen
  readers.
- **Forced colors.** Under `@media (forced-colors: active)`, where the browser
  replaces colors and backgrounds, give active items a 1 px `Highlight` border
  and other items none, so active and inactive remain distinguishable. This
  overrides `item-border` only in that mode.
- **Visible, unclipped focus.** Draw the focus ring inside the item, using an
  `outline` with a negative `outline-offset` equal to its width, in Home
  Assistant's focus color. The scroll container clips anything outside the
  row's height, so an outer ring would be cut off. Do not suppress the ring.
- **Logical properties** for right-to-left layout (SF-08).

#### Strings and localization

Text that Home Assistant formats or translates, such as entity states,
“Unknown,” and “Unavailable,” comes from Home Assistant in the user's language.
The feature's own strings, such as “Not found,” the “Status” fallback name, and
the list name, follow the card's existing approach: Home Assistant translations
where Home Assistant owns the string, English otherwise. Full feature
localization is out of scope for the first release.

#### Tooltips

Give each item a native `title` containing the same text as its label. Tooltips
appear on pointer hover only; most dashboards are used on touch devices where
they never appear, so a tooltip must never be the only way to get information
that matters. Do not build a custom tooltip component or depend on Home
Assistant's internal tooltip element.

Some screen readers may read a `title` that matches the label a second time, as
a description. Check this with a real screen reader. If it happens, move `title`
from the button to the list item so it is no longer the button's description.

#### Out of scope for the first release

Custom focus recovery and restoration, a keyboard-focusable scroll row, enlarged
invisible targets, live announcements, and localizing the feature's own strings
are left out. Deferred scope gives the reason for each.

### SF-11 — Tap actions

Each item has an optional `tap_action` using Home Assistant's standard action
configuration. Support these actions:

| Action      | Behavior                                      |
| ----------- | --------------------------------------------- |
| `more-info` | Opens More-info for the item's target (below) |
| `navigate`  | Opens `navigation_path` in the dashboard      |
| `url`       | Opens `url_path`                              |
| `none`      | Nothing; the item is passive                  |

Validate them with the card's existing action validation, extended to accept
`more-info`, rather than a separate validator. `navigate` and `url` use the same
required fields and rules as the card's own `tap_action`. Home Assistant's
optional `confirmation` setting is preserved and honored, since Home Assistant
handles it.

#### Default action

When `tap_action` is omitted:

| Item                        | Default     |
| --------------------------- | ----------- |
| Entity item                 | `more-info` |
| Template item with `entity` | `more-info` |
| Template item, no `entity`  | `none`      |

This matches Home Assistant's badges and Mushroom's entity chips, where tapping
an item opens its details. Users opt out with `tap_action: { action: none }`.
The editor shows the default as a placeholder and never saves it.

#### More-info target

An optional `tap_action.entity` sets the More-info target. Otherwise the target
is the item's `entity`. A target may be any entity, including one outside the
host area. It affects the action only, not the item's data, name, or icon.

| Target condition                                       | Behavior                                              |
| ------------------------------------------------------ | ----------------------------------------------------- |
| State object exists, including `unknown`/`unavailable` | Interactive: opens More-info                          |
| Target has no state object                             | Rendered as passive; field warning “Target not found” |
| `more-info` set explicitly with no resolvable target   | Rendered as passive; field warning                    |

Rendering a missing target as passive keeps the item's data visible and avoids a
button that does nothing. If the target appears later, the item becomes
interactive on the next update. This rule applies only to `more-info`;
`navigate` and `url` items are always interactive when valid.

#### Dispatch

Fire Home Assistant's `hass-action` event with the item's action configuration,
as the card does for its own actions, for example
`{ config: { entity, tap_action }, action: "tap" }`. Home Assistant resolves the
More-info target from `tap_action.entity`, falling back to `entity`, and handles
navigation, URLs, and confirmation. Do not call internal dialog or navigation
APIs directly.

Item taps must not trigger the host's body or icon actions, including when the
item's action is `none`. Blank row space keeps the same isolation. Area Hub Card
already stops clicks at the feature slot, and the feature also stops them itself
(SF-01).

#### Deferred

State-changing actions (`toggle`, `perform-action`) are deferred: on a dense row
of 32 px targets an accidental tap is easy, and Home Assistant's area controls
feature already covers toggling devices in an area. Hold and double-tap gestures
wait for user demand. Deferred scope records both and the compatibility rule for
state-changing actions.

### SF-12 — Custom style overrides

Support YAML-only `style_vars` maps at feature and item level, accepting static
CSS values, `var()` references, and templates, as card `style_vars` do under
AH-13. Overrides affect only their feature instance or item. The visual editor
does not edit style maps but preserves them and reports field-specific warnings.

Feature scope controls shared geometry, typography, padding, and default colors.
Item scope controls icon and text size, chip padding, chip maximum width, colors,
and tint strength. Height, inter-item spacing, and rounding are feature-scoped;
reject them at item scope, including their standard aliases, with a field warning
that affects only the invalid override.

#### Public variables

All names use the `--area-hub-status-` prefix.

| Variable suffix             | Default / fallback                                              | Scope        |
| --------------------------- | --------------------------------------------------------------- | ------------ |
| `item-height`               | 32 px                                                           | Feature      |
| `gap`                       | 6 px                                                            | Feature      |
| `border-radius`             | 999 px, producing fully rounded surfaces                        | Feature      |
| `icon-size`                 | 18 px                                                           | Feature/item |
| `font-size`                 | Home Assistant small body size, normally 12 px                  | Feature/item |
| `chip-padding`              | 10 px horizontally                                              | Feature/item |
| `chip-max-width`            | 160 px for whole chips                                          | Feature/item |
| `active-color`              | Theme primary color                                             | Feature/item |
| `active-icon-color`         | The resolved active color                                       | Feature/item |
| `inactive-color`            | Theme state-icon color → secondary text color                   | Feature/item |
| `plain-color`               | Neutral theme icon color                                        | Feature/item |
| `text-color`                | Theme primary text color                                        | Feature/item |
| `active-background-opacity` | 0.2                                                             | Feature/item |
| `neutral-background`        | `color-mix(in srgb, var(--primary-text-color) 8%, transparent)` | Feature/item |
| `item-border`               | `none`                                                          | Feature/item |

- `active-color` drives the active tint and, unless `active-icon-color` is set,
  the active icon.
- `active-icon-color` colors only the active icon. Set it with a background
  opacity of `1` for a solid active surface (SF-07).
- `inactive-color` colors inactive and unavailable icons, and the unavailable
  `—` in chips.
- `plain-color` colors a plain item's icon only. It never tints the
  background.
- `text-color` applies to chip text in every state except unavailable. Icon or
  tint overrides do not recolor text.
- `active-background-opacity` applies only to active rule items and affects the
  background only.
- `neutral-background` is the complete background for every state except active,
  so it can be any color, including `transparent`.
- `item-border` is a CSS `border` value applied to every item in every state. It
  defaults to `none`. Combined with `neutral-background`, it allows an outlined
  look, for example
  `--area-hub-status-neutral-background: var(--card-background-color)` with
  `--area-hub-status-item-border: 1px solid var(--divider-color)`. The border
  draws inside the item's size, so it does not change item height or row layout.

Because only active items are tinted, the active background can always be
computed from `active-color`, and every other background is
`neutral-background`. The stylesheet never needs to detect whether a color
variable was set.

Continue supporting feature-level `--feature-height`, `--feature-button-spacing`,
and `--feature-border-radius` through SF-09's mapping. Do not alias the rest of
the table to standard variables. Leave namespaced properties unset when not
overridden so inherited theme values work. Other valid custom properties may pass
through as scoped CSS values, as in AH-13, without becoming a stable contract.

#### Inheritance from themes and the host card

Namespaced variables inherit like any CSS custom property. Setting one in a Home
Assistant theme, or in the host card's own `style_vars`, styles every status
feature beneath it. The card's `style_vars` already pass through custom
properties it does not own (AH-13), so no card change is needed:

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

Document this as the recommended way to style many cards consistently: themes
for a whole dashboard, card `style_vars` for one card, feature or item
`style_vars` only for exceptions. A feature or item value overrides an inherited
one, per the precedence below.

#### Precedence

For item appearance:

1. Accepted item-local style override.
2. The item's `color` option, where applicable.
3. Accepted feature-local style override.
4. Inherited theme or host value.
5. Documented fallback.

The `color` option supplies `active-color` on a rule item and `plain-color` on a
plain item. It never supplies `active-icon-color` directly; that variable falls
back to the resolved active color, so an item-local `active-icon-color` override
is needed only for a different icon color.

Height follows SF-09's order, in which `item_height` comes first. Removing an
override resumes the remaining chain.

#### Templates and validation

Reuse the card's template evaluation and validation. Templates in style maps
produce CSS values only; they do not control visibility, names, icons, or
actions (template items use their own fields for those). Empty, nullish, failed,
or invalid results remove the previous local override rather than leaving stale
styling, and warn about that property. One invalid property must not affect
other styling, items, or the host.

Validate each public variable's concrete value with one browser check, as AH-13
does for card variables:

| Variables                                                                          | Checked as                            |
| ---------------------------------------------------------------------------------- | ------------------------------------- |
| `active-color`, `active-icon-color`, `inactive-color`, `plain-color`, `text-color` | `color`                               |
| `neutral-background`                                                               | `background-color`                    |
| `item-border`                                                                      | `border`                              |
| `item-height` and `--feature-height`                                               | `height`, positive                    |
| `icon-size`                                                                        | `width`, positive                     |
| `font-size`                                                                        | `font-size`, positive                 |
| `chip-max-width`                                                                   | `max-width`, positive                 |
| `gap` and `--feature-button-spacing`                                               | `gap`, nonnegative                    |
| `chip-padding`                                                                     | `padding-inline`, nonnegative         |
| `border-radius` and `--feature-border-radius`                                      | `border-radius`, nonnegative          |
| `active-background-opacity`                                                        | A finite number from zero through one |

Values containing `var()` or other browser-time substitution follow AH-13: they
are accepted, but a valid result is not guaranteed. Other custom properties pass
through without a typed check, including unrecognized names under the reserved
`--area-hub-status-` prefix, so a later release can add variables without
breaking configurations that already set them.

Templated item `style_vars` follow the same update rule as template items
(SF-05): re-evaluate on every state update, but redraw only when a rendered value
changes. For state-dependent appearance, document template item fields as the
preferred tool and `style_vars` templates as the advanced option.

### SF-13 — Visual editor and configuration recovery

#### Placement

Home Assistant opens a custom feature's editor as a sub-page of the host card's
features list, with its own back arrow and a YAML toggle for the whole feature.
The status feature's editor lives inside that sub-page and manages one more
level itself: the items. Do not reuse Home Assistant's internal sub-element
editor for this level; track which item is open as the editor's own state.

Build forms with `ha-form` and selectors, as the card editor does, and reuse the
card's round-trip handling so that opening and saving never writes inferred or
default values.

#### List view

The editor opens on the list view:

1. **Alignment** (Start/End) and **Item height** (SF-09), side by side.
2. One row per item, in configured order.
3. An **Add item** button.

Each row shows:

- the item's resolved icon, drawn with its current appearance (active tint,
  neutral, or `?`), so the list doubles as a status preview;
- the item's resolved name (SF-10), except that a template item with neither
  `entity` nor `name` shows “Template item” rather than “Status,” and an entity
  stub with no entity yet shows “Entity item”;
- a summary line: type, “indicator” or “chip,” and short hints such as “hides
  when inactive” or “2 conditions”;
- a warning icon when the item has any field warning or item diagnostic; and
- buttons to move the item up, move it down, edit it, and delete it.

Clicking the row or its edit button opens the item view. With no items, show
“Add an item to get started” above the Add item button. The feature's
`getStubConfig` returns `{ type: custom:area-hub-status, items: [] }`.

**Reordering** uses the move up and move down buttons. The first item's up
button and the last item's down button stay in place and focusable but do
nothing, and are shown dimmed, so other buttons do not shift. Do not depend on
Home Assistant's internal drag-and-drop component in the first release.

**Deleting** removes the item immediately, without a confirmation step, as Home
Assistant's own features list does. The editor dialog's Cancel discards it along
with any other unsaved change.

**Adding** asks for the type, Entity or Template, saves a stub
(`{ type: entity }` or `{ type: template }`) at the end of the list, and opens
its item view. An entity stub has no entity yet; it shows the normal item
diagnostic until one is picked, rather than being held back from the
configuration.

Duplicating an item is out of scope for the first release.

Every list button has an accessible label naming its item, such as “Move Kitchen
leak up.”

#### Item view

The item view has a back button labeled with the item's resolved name, then a
**Type** selector, offering Entity and Template only, then that type's fields,
then any item diagnostic. An item with the reserved `area` type shows its
diagnostic and no Type selector, so its configuration is preserved untouched.
Show only fields relevant to the type and current values:

| Control               | Entity item                                              | Template item                                |
| --------------------- | -------------------------------------------------------- | -------------------------------------------- |
| Entity                | Required picker                                          | Optional picker (exposed as `entity`, SF-05) |
| Show state as text    | Toggle; on writes `state_content: state`, off removes it | —                                            |
| Text                  | —                                                        | Template field; empty means indicator        |
| Active states         | Picker, with the SF-04 default shown                     | —                                            |
| Active                | —                                                        | Template field                               |
| Icon                  | Icon picker                                              | Template field                               |
| Name                  | `entity_name` selector: name parts or custom text        | Template field                               |
| Color                 | Color picker, labeled per SF-07                          | Template field                               |
| Hide when inactive    | Toggle, shown for rule items only                        | Toggle, shown when `active` is set           |
| Tap action            | Action selector, default More-info shown                 | Action selector, default per `entity`        |
| Visibility conditions | Read-only summary at the end; YAML-only                  | Read-only summary at the end; YAML-only      |

Show automatic values as placeholders, such as “Automatic” for the icon, the
resolved entity name for the name, and “on (default for on/off entities)” for
active states. Never save a placeholder.

Show each field's warning under that field. If the open item is removed or
reordered through the feature's YAML toggle, return to the list view.

**Entity picker:** prioritize entities in the host's area using the editor's
`context.area_id`. Area Hub Card's editor passes `{ area_id, exclude_entities }`
as context when it opens a feature, and Home Assistant's element editor sets
`context` on the feature's editor in both supported versions. If `context` is
missing, as in another host, show the normal picker.

**Active states:** use Home Assistant's `state` selector with
`multiple: true` and `entity_id` set to the item's entity. Both supported
versions support multiple selection, suggest the entity's known states, and
accept custom values, which covers states the entity has not reported yet.
Leave `active_states` unset until the user changes it.

#### Template fields

Render template fields with Home Assistant's `template` selector, which provides
a code editor, with `preview: false`. The selector's own preview, on by default
in both supported versions, renders through Home Assistant's server-side Jinja
engine, which can disagree with `ha-nunjucks`. Under each template field, show
the feature's own live preview of its rendered result, using the same rendering
as the dashboard (SF-05), plus that field's warning if any. The preview
matters because results can differ from Developer Tools (SF-05). Literal values
entered in these fields are saved as plain strings. Show a short note linking the `ha-nunjucks` function list.

#### Visibility conditions

The **Hide when inactive** toggle covers the common case. `visibility` conditions
are YAML-only in the first release. At the end of the item view, show a short
read-only summary, such as “Shown only when 2 conditions are met,” or “No
visibility conditions,” with a note to edit them in YAML, plus any condition
warnings. Preserve the list unchanged through every editor change.

Do not embed Home Assistant's own conditions editor. It is an internal element,
and its supported shapes differ between the 2026.5.0 baseline and current
releases. Reconsider a visual conditions editor after the first release.

#### Type changes

Changing an item's type keeps the common fields (`icon`, `name`, `color`,
`hide_when_inactive`, `visibility`, `tap_action`, `style_vars`) and the shared
`entity` key, and preserves the other type's fields as dormant values, so
switching back restores them. Dormant fields are allowed by the schema (see
Configuration recovery). Do not convert fields between types, such as turning
`state_content: state` into a `text` template; that would be inference.

#### Round trips and recovery

Round-trip nested feature and item configuration and unrelated host settings
through YAML and visual editing. Preserve omitted defaults, explicit values,
dormant fields, unknown keys, `visibility` lists, and YAML-only style maps
unless intentionally edited. Never save rendered template results, resolved
defaults, or a guessed repair.

An invalid item produces an item diagnostic without preventing valid siblings
or the host from working. An unrepresentable value stays intact with a field
warning.

## Normative configuration schema

The public feature name is **Area Hub Status**, type `custom:area-hub-status`,
shipped in `dist/area-hub-card.js`. Omission uses the stated behavior without
saving inferred or default values.

- **Templates:** only `icon`, `name`, `color`, `text`, `active`, and
  `style_vars` values accept templates, and only on template items, except
  `style_vars`, which accept them at feature and item scope. Every other field
  is literal (SF-05).
- **Preservation:** unknown keys, and fields belonging to the other item type,
  are preserved through editor round trips and ignored (SF-13).

### Feature object

| Key           | Type                                    | Required / default  | Contract                                                                                                                                |
| ------------- | --------------------------------------- | ------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `type`        | String                                  | Required            | Exactly `custom:area-hub-status`                                                                                                        |
| `items`       | Array of item objects                   | Optional; `[]`      | Ordered; an empty feature is valid and retains its host slot; an entry that is not an object is an item diagnostic, not a feature error |
| `alignment`   | `start` or `end`                        | Optional; `start`   | SF-08                                                                                                                                   |
| `item_height` | Finite positive number                  | Optional; automatic | Requested pixels; SF-09                                                                                                                 |
| `style_vars`  | Map of custom-property names to strings | Optional; `{}`      | Feature scope; SF-12                                                                                                                    |

### Common item fields

| Key                  | Type                                    | Required / default  | Contract                                                                                      |
| -------------------- | --------------------------------------- | ------------------- | --------------------------------------------------------------------------------------------- |
| `type`               | `entity` or `template`                  | Required            | `area` is reserved; SF-02                                                                     |
| `icon`               | String                                  | Optional; automatic | Blank means automatic; template allowed on template items only                                |
| `name`               | String, or name parts on entity items   | Optional; automatic | Blank means automatic; name parts as on Tile (SF-10); template allowed on template items only |
| `color`              | String                                  | Optional; automatic | SF-07; template allowed on template items only                                                |
| `hide_when_inactive` | Boolean                                 | Optional; `false`   | Rule items only; keeps `unknown`, `unavailable`, and missing items visible; SF-04             |
| `visibility`         | Array of condition objects              | Optional; `[]`      | `state`, `numeric_state`, `and`, `or`, `not`; YAML-only; SF-04                                |
| `tap_action`         | Action object below                     | Optional; per SF-11 | More-info when the item has an entity, otherwise none                                         |
| `style_vars`         | Map of custom-property names to strings | Optional; `{}`      | Item scope; SF-12                                                                             |

### Entity item fields

| Key             | Type                      | Required / default | Contract                                                                                                         |
| --------------- | ------------------------- | ------------------ | ---------------------------------------------------------------------------------------------------------------- |
| `entity`        | Entity ID string          | Required           | `domain.object_id` form; a well-formed ID with no state is “Not found” (SF-06), not a configuration error; SF-03 |
| `state_content` | String or list of strings | Optional; omitted  | Omitted renders an indicator; `state` renders a chip; other values warn; SF-03                                   |
| `active_states` | Nonempty array of strings | Optional           | Exact raw-state match; defaults to `["on"]` for on/off domains (SF-04)                                           |

### Template item fields

| Key      | Type                                | Required / default | Contract                                                                                                                                    |
| -------- | ----------------------------------- | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `entity` | Entity ID string                    | Optional           | Always literal. Template variable, default icon and name, default condition entity, and default More-info target; never availability; SF-05 |
| `text`   | String, usually a template          | Optional           | Configured renders a chip; omitted or a blank literal renders an indicator; SF-02                                                           |
| `active` | Template, or boolean `true`/`false` | Optional           | Makes the item a rule item; SF-04                                                                                                           |

### Action object

`tap_action` is an object with required string `action`: `none`, `more-info`,
`navigate`, or `url`. `more-info` accepts an optional nonempty entity-ID string
`entity`. `navigate` requires `navigation_path` and `url` requires `url_path`, as
for the card's own actions. An optional `confirmation` is preserved and passed
to Home Assistant. Omitting `tap_action` uses the default in SF-11; an
explicitly empty object is malformed. Fields that do not apply to the chosen
action, such as `entity` on `none`, are preserved and ignored. A deferred action
such as `toggle` or `perform-action` is a field warning: the item renders as
passive and the value is preserved.

### Configuration recovery

| Problem                                                      | Recovery / scope                                                                                                            |
| ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| Malformed feature object or `items` container                | `setConfig` throws, so the host shows its feature error; preserve saved configuration; host and other features keep working |
| Invalid `alignment` or `item_height`                         | Field warning; render with Start or automatic height without saving the fallback                                            |
| Item entry that is not an object, such as a string or `null` | Item diagnostic, never thrown from `setConfig`; preserve the entry; render nothing; siblings keep working                   |
| Missing or unknown item `type`, including `area`             | Item diagnostic, never thrown from `setConfig`; item renders nothing; siblings keep working                                 |
| Entity item with a missing or malformed `entity`             | Item diagnostic; item renders nothing                                                                                       |
| Well-formed `entity` with no state                           | Not a configuration error; SF-06 “Not found” appearance                                                                     |
| Blank literal template `text`                                | Treated as omitted; the item is an indicator                                                                                |
| Invalid `active_states`                                      | Field warning; treat as omitted (on/off default or plain item)                                                              |
| Unsupported `state_content` value                            | Field warning; render an indicator                                                                                          |
| Invalid `icon`, `name`, or `color`                           | Field warning; fall back for that field only                                                                                |
| Malformed name parts, or name parts on a template item       | Field warning; use the default name                                                                                         |
| Template render error                                        | Field warning; SF-05 fallback for that field only                                                                           |
| Template engine not ready                                    | Template items render nothing until it is ready; entity items are unaffected                                                |
| Template engine failed to start                              | Item diagnostic “Template engine unavailable” on each template item; render nothing; never show raw template text           |
| Non-string literal in a templatable field                    | Numbers read as strings; booleans valid only for `active`; otherwise field warning and fallback                             |
| Non-boolean `hide_when_inactive`                             | Field warning; treat as `false`                                                                                             |
| `hide_when_inactive` on a plain item                         | Field warning; ignore                                                                                                       |
| Malformed or unsupported visibility condition                | Field warning; treat that condition as met                                                                                  |
| Condition with no resolvable entity                          | Field warning; treat that condition as met                                                                                  |
| Malformed or deferred `tap_action`                           | Field warning; render the item as passive; preserve the value                                                               |
| Unresolvable More-info target                                | Field warning; render the item as passive                                                                                   |
| Invalid style map, property, value, or scope                 | Field warning; ignore that override; other styling and items work                                                           |
| Field belonging to the other item type                       | Preserve as dormant; ignore without a warning                                                                               |
| Unknown key                                                  | Preserve through editor round trips; no behavior promised                                                                   |

Do not classify a valid custom icon as invalid merely because it is not in a
fixed list. Configuration diagnostics are distinct from the SF-06 `?` and `—`
markers. No malformed configuration or runtime fallback may silently change
saved YAML.

## Configuration example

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
      # Indicator, active when on (on/off domain default).
      - type: entity
        entity: binary_sensor.kitchen_motion

      # A light is also an on/off entity, so it is tinted when on. The name
      # uses only the entity's own name, without the device name.
      - type: entity
        entity: light.kitchen_ceiling
        name:
          type: entity

      # Alert-style indicator: hidden while dry; stays visible when unknown,
      # unavailable, or missing.
      - type: entity
        entity: binary_sensor.kitchen_leak
        color: red
        hide_when_inactive: true

      # Template chip using the entity's own icon, name, and formatted state,
      # with units; active above 26 °C.
      - type: template
        entity: sensor.kitchen_temperature
        text: "{{ state_translated(entity) }}"
        active: "{{ states(entity) | float(0) > 26 }}"
        color: red

      # Entity chip with a formatted reading, shown only above 60%. It is a
      # plain item, neutral by default. The condition's entity defaults to the
      # item's entity.
      - type: entity
        entity: sensor.kitchen_humidity
        state_content: state
        visibility:
          - condition: numeric_state
            above: 60

      # Count of open windows as a template chip, active when any is open.
      - type: template
        name: Open windows
        icon: mdi:window-open
        text: >-
          {{ (1 if is_state('binary_sensor.kitchen_window_left', 'on') else 0)
             + (1 if is_state('binary_sensor.kitchen_window_right', 'on') else 0) }}
        active: >-
          {{ is_state('binary_sensor.kitchen_window_left', 'on')
             or is_state('binary_sensor.kitchen_window_right', 'on') }}
        tap_action:
          action: more-info
          entity: binary_sensor.kitchen_windows
```

## Acceptance scenarios

These scenarios are integration journeys: realistic dashboard setups that check
the pieces work together in Home Assistant. They do not restate every rule.
Rule-level behavior is covered by focused unit tests derived from the SF
sections' own tables (see Definition of done).

Each scenario names its evidence:

- **Browser:** automated in the repository's Home Assistant harness, on both
  supported versions.
- **Manual:** checked by a person, because automation cannot establish it.

Unless a scenario says otherwise, the host is an Area Hub Card for an area named
Kitchen, with the status feature at Bottom placement.

### 1. Alerts row (Browser)

Items: `binary_sensor.kitchen_motion`; `binary_sensor.kitchen_leak` with
`color: red` and `hide_when_inactive: true`; a `light`, a `switch`, and a `lock`
with no `active_states`; and an entity item with a blank `entity`.

- Motion on shows a tinted indicator; motion off shows it neutral, in place.
- The leak item is hidden while dry and appears, tinted red, when wet.
- Setting the leak sensor `unavailable` shows it neutral with a `?`; removing
  the entity shows `mdi:link-variant-off` with a `?`, named by its entity ID.
- Setting it `unknown` shows it neutral with no marker, still visible.
- Neither item is ever tinted while `unavailable` or missing.
- A `light` and a `switch` item with no `active_states` are tinted when on and
  neutral when off; a `lock` item with no `active_states` is never tinted.
- The entity item with a blank `entity` shows an item diagnostic and renders
  nothing.
- With no `name`, the motion item's label uses Home Assistant's device-and-entity
  name; with `name: { type: entity }` it uses the entity name alone, and renaming
  the device in Home Assistant updates the first but not the second.

### 2. Readings row (Browser)

Items: `sensor.kitchen_temperature` with `state_content: state`;
`sensor.kitchen_humidity` with `state_content: state` and a `numeric_state`
condition `above: 60` that omits `entity`; a text sensor with a long state.

- The temperature chip shows Home Assistant's formatted state with its unit and
  display precision, including a reading of `0`.
- The humidity chip appears only above 60 and updates as the value crosses it.
- The long chip stops at 160 px with an ellipsis; its label and tooltip carry
  the full text.
- A chip at `unknown` shows Home Assistant's “Unknown”; at `unavailable` it
  shows `—`.

### 3. Template count chip (Browser)

Item: a template chip counting two window sensors, with `active` true when
either is open and `tap_action` More-info targeting
`binary_sensor.kitchen_windows`.

- The count and tint update as each window opens and closes, although neither
  window is the item's `entity`.
- `state_translated(entity)` on a second template item shows the same text, with
  units, as an entity chip for the same sensor.
- A template `name` rendering a device named “Tom & Jerry's” shows exactly that
  in the label and tooltip, not HTML entities.
- On a fresh page load, no template item ever shows raw `{{ }}` text.
- Breaking the `text` template falls back to `—` with a field warning, while
  the icon and active state keep working.
- An `active` result of `yes` warns and renders the item inactive.
- Tapping the chip opens More-info for `binary_sensor.kitchen_windows`.

### 4. Styling (Browser)

- A theme sets `--area-hub-status-active-color`; every status feature on the
  dashboard uses it.
- The card's `style_vars` set a different active color; only that card's
  features change.
- An item's `color` overrides both for that item only.
- `neutral-background: transparent` with an `item-border` gives an outlined look
  without changing item height.
- A leak item with `active-background-opacity: "1"` and an `active-icon-color`
  shows a solid surface with a legible icon.
- A template in an item's `style_vars` changes with state, and an invalid result
  removes the override with a field warning.
- Setting `gap` at item scope warns and leaves row spacing unchanged.

### 5. Overflow and alignment (Browser)

Twelve items in one feature, in a narrow card.

- With End alignment, a short row sits at the end; when the row overflows, it
  starts at the first item and every item can be scrolled to.
- The same holds in a right-to-left language.
- Touch swiping, trackpad, Shift+wheel, and the thin scrollbar all scroll the
  row; the vertical mouse wheel scrolls the page, not the row.
- The scrollbar appears only while overflowing and does not clip items or focus
  rings, in both fixed and automatic Sections rows.
- A state update keeps the scroll position, and a newly shown item does not
  scroll the row.

### 6. Sizing (Browser)

- At normal font scale the row is 32 px high, although Home Assistant's
  container sets a 42 px feature height.
- `item_height: 48` grows the items and row; clearing it restores 32 px, and an
  unchanged save does not write `32`.
- With `item_height: 40` and a feature `style_vars` height of `28px`, items are
  40 px and the editor warns that the style height is ignored.
- `item_height: 20` keeps a 24 × 24 px layout box around interactive items.
- A larger font scale, or a large item `icon-size`, grows all rendered items
  together; a hidden item with a large icon does not.

### 7. Tap actions (Browser)

- An entity item with no `tap_action` opens its own More-info by pointer and by
  Enter and Space, once each.
- `tap_action.entity` on an entity item opens that entity instead, including one
  outside the Kitchen area.
- A template item without `entity` is passive.
- `navigate` opens its path; `url` with `confirmation` asks first.
- `none` makes the item passive.
- A More-info target that does not exist renders the item passive with
  a field warning, and it becomes interactive when the entity appears.
- `toggle` warns and renders the item passive.
- No item tap triggers the card's own tap action, including on Home Assistant's
  Area Card.

### 8. Keyboard and assistive technology (Manual)

- Tab moves through interactive items in configured order, and a focused item
  off-screen scrolls into view. Passive items are skipped.
- The focus ring is fully visible inside each item, including at the scroll
  edges.
- A screen reader announces “Kitchen status, list, N items,” reads each item's
  name, result, and any reason once, and reads passive items through their
  hidden text. Check whether a matching `title` is read twice.
- In Windows high-contrast mode, active items show a border and inactive items
  do not.

### 9. Editor workflow (Browser)

- A new feature from the picker starts with `items: []` and the empty-list
  prompt.
- Add item → Entity appends a stub, opens it, and shows an item diagnostic until
  an entity is picked.
- The list shows each item's live icon, name, summary, and a warning icon where
  needed; move up and down reorder items, with the end buttons dimmed.
- Delete removes an item at once, and the dialog's Cancel restores it.
- In the item view, defaults appear as placeholders and are not saved;
  Hide when inactive appears only for rule items.
- A template field shows a live preview and its warning.
- A template item with neither `entity` nor `name` shows the naming hint, and
  the Name field offers name parts and custom text for entity items.
- An item with `visibility` conditions shows a read-only summary, and the
  conditions survive editing other fields.
- Switching an item from Entity to Template and back restores its entity fields
  and keeps `entity`.
- Removing the open item through the YAML toggle returns to the list.
- A YAML round trip preserves dormant fields, unknown keys, style maps, and
  unsupported `state_content` values.

### 10. Errors and recovery (Browser)

- One item with an unknown `type` shows an item diagnostic while its siblings
  render normally; the card does not show its feature error box.
- A feature whose `items` is not a list shows the card's feature error box, and
  other features and the card keep working.
- An unsupported visibility condition warns and does not hide its item.
- An item whose entity is in the card's `exclude_entities` still shows it.

### 11. Installation and hosts (Browser)

- Loading only `area-hub-card.js` registers the card, the feature, and its
  editor without rendering a card.
- The feature picker offers Area Hub Status for Area Hub Card and Home
  Assistant's Area Card, but not for a Tile card.
- Scenarios 1–10 pass on Home Assistant 2026.5.0 and on the recorded current
  stable release.
- On Home Assistant's Area Card, record what works and any limitations; failures
  do not block release.

## Decision register

Rows follow SF order. **Agreed** decisions are settled for the first release;
**Open** items would still need a product decision. No items are currently
Open.

| Topic             | SF    | Decision                                                                                                                                                                                                                                                                                                 |
| ----------------- | ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Naming            | SF-01 | **Agreed:** Area Hub Status, `custom:area-hub-status`, shipped in `dist/area-hub-card.js`.                                                                                                                                                                                                               |
| Distribution      | SF-01 | **Agreed:** One bundle, one version and resource; no separate feature installation.                                                                                                                                                                                                                      |
| Other hosts       | SF-01 | **Agreed:** Only `custom:area-hub-card` is required; native Area Card optional and non-blocking.                                                                                                                                                                                                         |
| Host contract     | SF-01 | **Agreed:** Offered only where the context has an `area_id`; `setConfig` throws only for a malformed feature object; `exclude_entities` ignored; the feature isolates its own clicks.                                                                                                                    |
| Item model        | SF-02 | **Agreed:** `entity` and `template` item types; `area` reserved. Replaces status/count/value modes and multi-entity sources. A malformed entity ID is a configuration error; a well-formed ID with no state is “Not found.”                                                                              |
| Presentation      | SF-02 | **Agreed:** Indicator or chip follows configured content (`state_content: state`, or `text`), not a runtime result or a shape selector.                                                                                                                                                                  |
| Content values    | SF-03 | **Agreed:** `state_content`, named as in Home Assistant's Tile card and badges, accepts a string or list; the first release supports only `state`. Other values warn and render an indicator; template items cover them meanwhile.                                                                       |
| Active rules      | SF-04 | **Agreed:** Exact raw-state list for entities, defaulting to `["on"]` for on/off domains (`binary_sensor`, `input_boolean`, `switch`, `light`, `fan`, `siren`, `humidifier`, `remote`); `unknown` matches only when listed; `unavailable` and missing never match. Boolean result for template `active`. |
| Hiding            | SF-04 | **Agreed:** `hide_when_inactive` hides only confirmed-inactive items, keeping `unknown`, `unavailable`, and missing visible; YAML-only `visibility` conditions for everything else.                                                                                                                      |
| Conditions        | SF-04 | **Agreed:** `state`, `numeric_state`, `and`, `or`, `not`, evaluated as Home Assistant's frontend does, except literal state values and met-if-unsupported.                                                                                                                                               |
| Templates         | SF-05 | **Agreed:** Render through the card's shared `renderTemplateValue` (escaping off, extended with an `entity` context); render nothing until the engine is ready; re-render on every update but redraw only on change; `entity` supplies the variable, identity, and defaults; no availability marker.     |
| Availability      | SF-06 | **Agreed:** `unknown` is a state with no marker, shown as Home Assistant's text; `unavailable` and missing get `?` or `—` and are never active.                                                                                                                                                          |
| Colors            | SF-07 | **Agreed:** Only active items are tinted; plain-item color is an icon accent; chip text stays primary except for the unavailable `—`.                                                                                                                                                                    |
| Alignment         | SF-08 | **Agreed:** Start by default, selectable End, following reading direction; no Center.                                                                                                                                                                                                                    |
| Overflow          | SF-08 | **Agreed:** Horizontal scroll with End alignment via auto margin; thin scrollbar only while overflowing; no edge cue or scroll buttons.                                                                                                                                                                  |
| Chip width        | SF-08 | **Agreed:** Chips cap at 160 px including icon and padding, with an ellipsis; full text stays in the label and tooltip.                                                                                                                                                                                  |
| Density           | SF-09 | **Agreed:** 32 px items, 18 px icons, HA small text, 10 px chip padding, 6 px gap. Internal icon/text gap remains for visual review.                                                                                                                                                                     |
| Targets           | SF-09 | **Agreed:** Visible shape is the target; 24 × 24 px floor only below that size. Replaces the 40 × 40 px target contract.                                                                                                                                                                                 |
| Height precedence | SF-09 | **Agreed:** `item_height` first, then feature `style_vars`, then inherited, then 32 px; editor warns when a style height is ignored.                                                                                                                                                                     |
| Accessibility     | SF-10 | **Agreed:** Match HA built-in features: row as a named list, buttons with labels, hidden-text labels for passive items, inset focus ring, forced-colors border, native tooltips, logical properties.                                                                                                     |
| Focus management  | SF-10 | **Agreed:** No custom focus recovery or row Tab stop; rely on HA dialog focus and native scroll-into-view.                                                                                                                                                                                               |
| Identity          | SF-10 | **Agreed:** Icons via `ha-state-icon`; entity names via `formatEntityName`, with `name` as a string or Tile-style name parts on entity items; `mdi:link-variant-off` for not found and `mdi:information-outline` for template items without `entity`; a naming hint for unnamed template items.          |
| Localization      | SF-10 | **Agreed:** Home Assistant's text where Home Assistant owns the string; the feature's own strings in English for the first release, as the card does.                                                                                                                                                    |
| Tap actions       | SF-11 | **Agreed:** More-info by default when an item has an entity; `none`, `more-info`, `navigate`, `url`; dispatched via `hass-action`. State-changing actions deferred.                                                                                                                                      |
| Style API         | SF-12 | **Agreed:** Feature/item style maps and 15 public variables, inheritable from themes and card `style_vars`; adds `active-icon-color`, `neutral-background`, `item-border`; drops `secondary-text-color`; renames `value-color` to `plain-color`.                                                         |
| Editor structure  | SF-13 | **Agreed:** List view and item view built by the feature; move up/down buttons; immediate delete; stub on add; no duplicate or drag in the first release.                                                                                                                                                |
| Template editing  | SF-13 | **Agreed:** `template` selector with a live preview and warning per field; fields are never converted when an item's type changes.                                                                                                                                                                       |
| Visibility editor | SF-13 | **Agreed:** Hide when inactive toggle only; conditions YAML-only with a read-only summary. No embedded HA conditions editor.                                                                                                                                                                             |

## Implementation checks and visual tuning

Pre-implementation API questions were answered from Home Assistant's frontend
source at the 2026.5.0 baseline and release 20261125.6, and the answers are
written into SF-01 (`isSupported`, `getStubConfig`) and SF-13 (editor
`context`, the `state` selector with `multiple`, and the `template` selector's
`preview`). The rows below remain. Rendering, interaction, and assistive
technology checks are covered by the acceptance scenarios and Definition of
done, not repeated here.

### Visual tuning

Starting values to settle by eye in light and dark themes; none adds a setting.

| Item              | Starting value and what to check                                                 |
| ----------------- | -------------------------------------------------------------------------------- |
| Internal chip gap | 4 px between icon and text; check density and font scaling                       |
| Neutral surface   | An 8% mix; check readability in light and dark, including with an `item-border`  |
| Marker geometry   | About 10 px; check contrast and containment with custom icons and size overrides |

### Risks to measure

| Risk                  | Pass condition                                                                                                                                                                                                                                                                                                                  | If it fails                                                                                                                                            |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Template update cost  | With 30 template items and frequent state updates, no feature update takes more than 16 ms on a mid-range desktop and the dashboard scrolls smoothly                                                                                                                                                                            | Cache compiled templates, or re-render only when an entity a template reads changes                                                                    |
| Shared engine version | With a newer `ha-nunjucks` loaded first by another card, template items and the card's `style_vars` still render without escaping; record the versions tested. `renderTemplateValue` relies on package internals: the environment's `opts`, deriving a copy of the environment, the shared `hass` slot, and the `_states` shape | Document the conflict and the tested versions; adapt `renderTemplateValue` to the new internals; do not bundle a private engine without a new decision |
| Registry timing       | A template using an area or label helper corrects itself on the first state update after startup                                                                                                                                                                                                                                | Document the delay and a workaround, such as referencing a frequently updating entity                                                                  |

## Definition of done

The feature is implementation-complete when all requirements and acceptance
scenarios are satisfied with `custom:area-hub-card`, with this evidence:

1. **Rule-level unit tests:** Every row of these tables has a focused unit test,
   including the failure rows:
   - SF-02 item types and SF-03 `state_content` values;
   - SF-04 entity and template active rules, `hide_when_inactive`, and the
     visibility evaluation rules;
   - SF-05 template fields and fallbacks;
   - SF-06 availability states;
   - SF-09 height precedence;
   - SF-11 default actions and More-info targets;
   - SF-12 appearance precedence and the validation table; and
   - the Configuration recovery table.

   Also cover identity defaults (SF-10), type changes and non-destructive editor
   round trips (SF-13), and state changes over time, not only single snapshots.

2. **Browser scenarios:** Acceptance scenarios 1–7 and 9–11 pass in the Home
   Assistant harness on 2026.5.0 and a recorded current stable release. Also
   cover Bottom and Inline placement, Masonry intrinsic height, and light and
   dark themes.
3. **Manual checks:** Scenario 8 passes with a real screen reader and Windows
   high-contrast mode. Check touch scrolling and tapping on a representative
   mobile browser, and confirm once by hand that More-info returns focus to its
   item.
4. **Packaging and documentation:** Build one self-contained
   `dist/area-hub-card.js` that registers card and feature. Preserve the HACS
   filename. Document configuration and defaults, `hide_when_inactive` and
   `visibility` behavior, including the unavailable case and the known differences
   from Home Assistant, styling scope and precedence, theme inheritance, and host
   support. Include the template engine notes from SF-05: Nunjucks rather than
   Jinja, the `ha-nunjucks` function list, differences from Developer Tools users
   are likely to hit, registry helpers after startup, and the shared engine
   version.
5. **Repository gates:** Pass `npm run typecheck`, `npm run lint`,
   `npm run format:check`, `npm test`, and `npm run build`, and run affected
   Home Assistant harness checks. Record tested versions and outcomes.

Required-host failures block completion. Optional native Area Card checks do not.
This defines implementation completion, not a requirement to publish a release.

## Deferred scope

This is the single list of what the first release leaves out. Sections give a
one-line reason where it helps and point here. Items fall into three groups:

- **Next candidates** are likely in a later release. Each names the
  first-release rule that lets it arrive without a configuration migration.
- **On request** items wait for user demand.
- **Not planned** items were considered and rejected for the reason given.
  Reopen one only with new evidence, such as repeated user requests that the
  stated alternative does not meet.

### Next candidates

| Feature                                                                                                                  | Compatibility rule in the first release                                                                                                                                                       |
| ------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The `area` item type: area device-class sources with any-active, count, and AH-04 value results and partial availability | `type: area` is reserved. Such an item gets an item diagnostic, renders nothing, and is preserved; the editor's Type selector does not offer it (SF-02, SF-13).                               |
| `state_content` values beyond `state`: name, attributes, last changed or updated, and combinations                       | `state_content` already accepts a string or list; unsupported values warn, render an indicator, and are preserved (SF-03). Template items cover these meanwhile.                              |
| State-changing tap actions: `toggle` and `perform-action`                                                                | These actions are preserved, warn, and render the item passive (SF-11). `confirmation` is already passed through, which a dense row would need.                                               |
| New style variables                                                                                                      | The `--area-hub-status-` prefix is reserved for the feature. Unknown names under it pass through like other custom properties, so new variables never require renaming existing ones (SF-12). |

### On request

- Drag-and-drop reordering and duplicating items in the editor.
- A visual editor for visibility conditions.
- `screen` and `user` visibility conditions, template-based visibility, and
  duration or delay rules. Dashboards already offer `screen` and `user` at the
  card or section level.
- Hold and double-tap gestures, which need gesture handling Home Assistant
  provides only internally.
- Animations, such as a flashing alert.
- Scroll-arrow buttons for overflowing rows.
- Localizing the feature's own strings beyond Home Assistant's translations.
- Hosts beyond Area Hub Card and Home Assistant's Area Card, including Tile.

### Not planned

| Feature                                                                              | Reason                                                                                                  |
| ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| Multiple entities per entity item, or explicit-list aggregation                      | Template items cover combined signals; the `area` type covers area-wide ones                            |
| Numeric comparisons, attribute predicates, negation, or durations in `active_states` | A template `active` rule or a Home Assistant helper entity covers these                                 |
| Templates in entity item fields                                                      | Keeps entity items fully editable with pickers and real validation; template items are the escape hatch |
| Per-state display tables (icon or color per state)                                   | `active_states` plus template item fields cover these                                                   |
| Custom focus recovery when a focused item hides                                      | Focus may fall back to the document, as with other Home Assistant features                              |
| Custom focus restoration after More-info closes                                      | Home Assistant's dialog returns focus; confirmed once by hand                                           |
| A keyboard-focusable scroll row or arrow-key scrolling                               | Tab scrolls interactive items into view; passive rows scroll by pointer, as Home Assistant features do  |
| Enlarged invisible touch targets beyond the 24 px floor                              | Causes overlap and clipping; 32 px items already meet WCAG 2.2 AA                                       |
| Live-region announcements for state changes                                          | Too noisy for a status row; Home Assistant features do not announce                                     |
| An overflow edge cue                                                                 | Needs scroll and resize observers; a partly visible item and the thin scrollbar already signal overflow |
| Wrapping rows                                                                        | Would make the feature's height depend on content, breaking fixed Sections rows                         |
| Dynamic host slot removal when every item is hidden                                  | The slot stays so the card's layout does not jump (SF-01)                                               |
| Replacing the host's secondary text or alert badge                                   | The feature adds a row; it does not take over host content                                              |
| A general CSS editor                                                                 | `style_vars` and the public variables cover supported styling                                           |
| A standalone feature build or separate release lifecycle                             | One bundle, version, and resource keeps installation simple (SF-01)                                     |
| A bundled private copy of `ha-nunjucks`                                              | Would diverge from card `style_vars`; needs a new decision if the shared engine causes problems         |
| Extra badges on items                                                                | The `?` marker is the only overlay; more would crowd 32 px items                                        |

## References and compatibility notes

### Host issue resolved during review

**Resolved:** card `style_vars` templates were HTML-escaped by the shared
`ha-nunjucks` environment, and raw template text reached validation while the
engine was starting. Commit `0abb019` fixed both in the shared
`src/template-render.ts`, which renders with escaping turned off and skips
templates until the engine is ready. Its commit records browser coverage on Home
Assistant 2026.5.0 and 2026.12.2. SF-05 reuses that code.

- [Area Hub Card baseline requirements](card-requirements.md): secondary
  reference for host contracts, AH-04 sensor calculations (now deferred to the
  `area` type), and AH-13 template and style handling.
- [Home Assistant custom card features](https://contributors.home-assistant.io/frontend/custom-ui/card-feature/):
  context, registration, event isolation, and sizing conventions. Verify APIs
  against the 2026.5.0 baseline and a current release.
- [Home Assistant feature container, baseline](https://github.com/home-assistant/frontend/blob/20260429.3/src/panels/lovelace/card-features/hui-card-features.ts)
  and [release 20261125.6](https://github.com/home-assistant/frontend/blob/20261125.6/src/panels/lovelace/card-features/hui-card-features.ts):
  local 42 px height and 12 px spacing defaults.
- Home Assistant frontend custom feature registration
  ([`lovelace_custom_cards.ts`](https://github.com/home-assistant/frontend/blob/20260429.3/src/data/lovelace_custom_cards.ts)),
  feature picker
  ([`hui-card-features-editor.ts`](https://github.com/home-assistant/frontend/blob/20260429.3/src/panels/lovelace/editor/config-elements/hui-card-features-editor.ts)),
  editor context
  ([`hui-element-editor.ts`](https://github.com/home-assistant/frontend/blob/20260429.3/src/panels/lovelace/editor/hui-element-editor.ts)),
  and selectors
  ([`selector.ts`](https://github.com/home-assistant/frontend/blob/20260429.3/src/data/selector.ts)),
  checked at the baseline and release 20261125.6 for SF-01 and SF-13. The
  relevant parts are the same in both.
- [Home Assistant dashboard visibility conditions](https://www.home-assistant.io/dashboards/conditional/):
  the condition shape reused by `visibility`.
- Home Assistant frontend `validate-condition.ts`,
  [baseline](https://github.com/home-assistant/frontend/blob/20260429.3/src/panels/lovelace/common/validate-condition.ts)
  and [release 20261125.6](https://github.com/home-assistant/frontend/blob/20261125.6/src/panels/lovelace/common/validate-condition.ts):
  the evaluation rules summarized in SF-04. `state` and `numeric_state` evaluate
  identically in both; the later release also accepts `entity_id`.
- [WCAG 2.2 target size (minimum)](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html):
  the 24 × 24 px floor used in SF-09.
- [ha-nunjucks](https://github.com/Nerwyn/ha-nunjucks): the frontend template
  engine already used for card `style_vars`. Version 1.7.9 was inspected for
  SF-05: boolean conversion, empty results for nullish values, `state_translated`
  via `hass.formatEntityState`, asynchronous registry loading, and the shared
  page-wide environment.
- [Mushroom chips](https://github.com/piitaya/lovelace-mushroom): inspiration for
  entity and template item types and content-driven presentation.
- [Advanced Area Card](https://github.com/riaan/advanced-area-card): original
  inspiration for compact status presentation.
