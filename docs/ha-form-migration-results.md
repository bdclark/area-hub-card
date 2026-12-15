# Home Assistant form migration

The ordinary editor fields now use Home Assistant's `ha-form` renderer, including text, dropdown, area, entity, icon, class, color, and action selectors. The custom editor wrapper retains field warnings, dynamic suggestions, conditional fields, incomplete action/source drafts, and Home Assistant's feature editor. This addresses AH-10 while preserving AH-11 feature configuration and AH-13's YAML-only style map.

## Configuration preservation

The form displays defaults without saving them. Its complete change payload is compared with the displayed data, and only changed fields are merged into the original configuration. Blank overrides, explicit empty lists, inactive source fields, unknown keys, grid options, and nested feature values retain their semantics during unrelated edits. Invalid fields are omitted from the form schema and remain in the saved configuration with repair warnings. Drafts survive Home Assistant echoing an emitted configuration back into the editor; a different YAML configuration initializes the form afresh.

The form schema is kept stable between updates unless its actual fields or suggestions change. Home Assistant's Area Card editor provides the lazy loading path for `ha-form`, including a fresh-load case where the feature editor has already registered independently.

## Verification

- Typecheck, lint, formatting, and 63 tests passed. Tests exercise full form payloads, omitted defaults, explicit empties, blank values, latest YAML initialization, ordered custom classes, entity-source drafts, action drafts and targets, missing labels, invalid-value recovery, feature reorder and nested edits, and lazy component loading.
- The production bundle and artifact check passed using `npx vite build --bypass-lock`; the normal build command encountered the existing development watcher lock.
- On Home Assistant 2026.12.2, the saved lab card opened with native form fields and no pending Save. Changing Name retained its feature configuration, actions, conditional fields, grid options, and style map in YAML. Changing Plain to Tinted in a draft preserved whitespace-only Name, an empty icon, explicit empty sensor/alert/feature lists, None source, an unknown key, and a template string.
- From minimal YAML on 2026.12.2, choosing Selected state entity exposed the unrestricted entity selector without committing incomplete configuration. Choosing an input boolean saved only `icon_state_source` and `icon_state_entity` alongside the original minimal keys.
- On Home Assistant 2026.5.0, the editor opened from a fresh navigation with native HA form fields and the feature editor. Editing Name, including typing successive characters, retained the same explicit empty values, unknown key, grid options, and template string through a YAML round trip.
- Verification drafts were cancelled on both instances, leaving their saved lab cards intact. No compatibility conflict was found for this migration.
