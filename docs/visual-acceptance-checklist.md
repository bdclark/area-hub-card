# Visual and accessibility acceptance

Use this checklist on Home Assistant 2026.5.0 and the harness's current pinned release, with Custom Card Features 4.11.3 installed separately. It covers AH-05, AH-06, AH-08, AH-09, AH-11, AH-13, and AH-14. Record the version, browser, theme, actual browser zoom, and any failures. A DOM accessibility inspection does not complete the physical screen-reader check.

## Preparation

1. Start the development server and both Home Assistant containers using the README instructions. Existing containers need a restart after adding the verification resource to `configuration.yaml`.
2. Assign the registered light, switch, fan, covers, numeric sensors, and binary sensors to Kitchen. Preserve each instance's original helper states and appearance settings so they can be restored afterward.
3. Open **Area Hub Lab → Visual acceptance**. The development-only `/local/area-hub-verification.mjs` module renders real Area Hub cards with current Home Assistant state and installed features. It is not part of the production bundle. Increment its resource URL version after changing it to avoid browser module caching.

## Computed styles and natural layout

- [ ] Run **Run computed checks** at Full and 240 px fixture widths; all 104 checks must pass. Do not change theme or helper state during a run. The report waits for CSS transitions before comparing computed values.
- [ ] Each of the 11 public properties accepts its valid concrete value, rejects its invalid concrete value, takes precedence over an inherited value, inherits when its override is invalid, and resumes the Home Assistant fallback when inheritance is removed.
- [ ] The Border fallback fixture changes red → inherited blue → red, then uses gray from `--divider-color` when the inherited card variable is removed. The runner changes only that fixture's frontend state snapshot; it does not call a service or change the real entity.
- [ ] Bottom and Inline fixtures retain every slot for 0–5 items, have equal first-row halves for Inline, and keep horizontal scrolling inside Area Controls slots at narrow widths.
- [ ] The Default motion icon fixture resolves a native device-class icon without a state icon override; Registry icon override displays a star from its frontend registry snapshot. These checks do not edit real entities.
- [ ] The custom features genuinely render at 24 px and 80 px, with their natural card layouts containing them. Their height is configured in the feature's own `styles`, not inferred from an outer custom property that the feature host may override.

## Sections and other views

- [ ] Open **Compact sizing**. The no-feature Area Hub fixed and automatic cards match the native compact Area Card at 56 px with default styling. Primary-only cards and the 0/3 px border pairs also retain equal fixed/automatic heights. Larger text/icons and an 80 px main-row minimum still grow automatic rows.
- [ ] Open **Sections acceptance**. Bottom defaults have 1–6 rows for 0–5 features; Inline defaults have 1, 1, 2, 2, 3, 3 rows. Every Inline card with features spans 12 columns. Paired lower slots have equal widths and an unpaired final slot spans the interior.
- [ ] Compare 24 px and 80 px custom rows in fixed and automatic sizing. Fixed footprints remain based on configured item count. Arbitrarily tall features may exceed a fixed footprint; automatic sizing must contain them.
- [ ] Open **Feature layout**. The first Inline feature clears both borders; blank and inapplicable slots keep their configured positions. Tab to an offscreen Area Control and confirm the slot scrolls it into view.
- [ ] Open **Masonry**. The no-feature card and Inline card use their natural content heights and remain within available width.

## Visual and keyboard checks

- [ ] In both Light and Dark mode, inspect the long-name card and Readable alert card at narrow width. Text stays on one line with ellipsis, secondary text has no extra line gap, and the badge stays attached to the icon without covering nearby text.
- [ ] Tab from Fixture width to the long-name card body, then icon. Both have a visible focus outline. The full name remains in their accessible names even when its visible text is truncated.
- [ ] In **Actions**, verify body → icon → feature control order, skipping surfaces configured as Nothing. Enter and Space activate only the focused surface. Feature controls and badge taps do not trigger the body action.
- [ ] Repeat the light/dark badge and layout checks at actual **200% browser zoom**. Confirm the browser's zoom indicator reads 200%; changing viewport width or CSS scale is not a substitute. Restore the original zoom afterward.

## Physical screen reader

- [ ] Using VoiceOver or another screen reader, focus the actionable card body and icon. Hear the full primary name and “{primary name} icon” respectively; the icon's description adds the area, selected entity name, and localized active state.
- [ ] With the icon action set to Nothing, find the alert in reading order without a new keyboard stop. The decorative badge glyph must not be announced again.
- [ ] In **Alert badge**, change active door/motion inputs. The selected description updates or disappears without a stale value or repeated live announcements. Restore the original inputs afterward.

## Recorded run: December 14, 2026

The browser-computed matrix passed 100/100 at Full and 240 px on both Home Assistant 2026.5.0 and 2026.12.2. The Sections matrix matched the expected slot order, widths, and fixed footprints on both versions. Actual 24/80 px automatic-row heights were approximately 99.6/155.6 px for Bottom and 57.6/95.6 px for Inline, including borders. Fixed 80 px examples intentionally demonstrate the documented fixed-footprint limit.

The long-name fixtures were inspected in Light and Dark modes on both versions, including an active alert. The current-release fixture truncated its 407 px name into a 174 px text region at a 240 px card width. Body and icon keyboard focus each showed a 2 px outline. The badge was 16 px with a 36 px icon container; the DOM retained the localized alert description and marked the badge decorative. Keyboard focus scrolled the offscreen final Area Control into view on both versions. The baseline Sections matrix also fit at a mobile width, with Inline cards measuring 304 px and no card horizontal overflow. Temporary viewport overrides were reset, theme mode was restored to Auto, and the baseline door helper was restored to off.

Typecheck, lint, formatting, JavaScript syntax validation of the development module, and all 60 existing tests passed. The production build and single-artifact check passed using `npx vite build --bypass-lock`, because the existing watcher held the normal build lock. Both Home Assistant configurations passed validation before loading the new resource. No additional production styling defect was found in these checks.

**Open manual gates:** physical screen-reader output and actual 200% browser zoom. Native app control timed out for Chrome and VoiceOver. Browser keyboard zoom did not change the measured viewport or pixel ratio, and access to browser settings was blocked by browser URL policy. These gates are not marked passed. Complete them before V1 sign-off.
