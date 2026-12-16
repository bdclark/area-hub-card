# Home Assistant Area Hub Card

Area Hub Card is a custom Home Assistant dashboard card under development. It displays a selected area's name and icon, hosts Home Assistant card features, and supports a focused visual editor.

## Development

Use Node.js 24 (see `.nvmrc`) and npm. Install dependencies with `npm ci`. The local harness below creates an initialized Home Assistant instance for development and testing.

To use an existing Home Assistant instance instead, run `npm run dev`. This builds the card, watches source files for changes, and serves the built JavaScript module at `http://localhost:4000/area-hub-card.js`.

In a development Home Assistant instance, add that URL as a **JavaScript module** dashboard resource. If Home Assistant is viewed from another device, replace `localhost` with a development-host address reachable by that device. Refresh the dashboard after a rebuild to load the new module.

### Local Home Assistant harness

Use the [local harness](dev/ha/README.md) for an initialized, disposable Home
Assistant instance. Install uv and start Docker, then run:

```sh
uv sync --locked
npx playwright install chromium
npm run ha:serve
```

The harness completes onboarding, creates the fixture entities, assigns areas and
labels, installs the separate Custom Card Features resource, and opens an
authenticated browser. **Editor playground** supports visual editing; **Area Hub
Lab** contains twelve views for layout, styling, actions, alerts, and other manual
checks. Source rebuilds are watched: refresh to load changes while retaining your
session edits. Close the browser or press Ctrl-C to remove the environment.

`npm run test:e2e` runs headless browser checks against the same setup.
`npm run test:ha:serve` verifies the headed browser and rebuild workflow.
Home Assistant image selectors are configured in [versions.json](dev/ha/versions.json).
2026.5.0 is the pinned default baseline. `--ha current` pulls and runs `stable`;
`--ha 2026.12.2` selects an exact release. Each run records the actual HA version
and image digest for diagnosing compatibility failures.
No manual onboarding or registry assignments are needed. The harness replaces
the former Compose workflow; existing local Compose volumes are not used or
automatically removed.

For a production-style local artifact, run `npm run build` and copy `dist/area-hub-card.js` into Home Assistant's `www` directory. The file is served there as `/local/area-hub-card.js`; add that path as a JavaScript module dashboard resource. The `dist/` directory is git-ignored.

The card can be loaded with:

```yaml
type: custom:area-hub-card
area: kitchen
```

Replace `kitchen` with an area ID from the Home Assistant instance.

You can also select **Add card → Area Hub Card** in Home Assistant’s card picker.
The picker supplies an existing area as the starting configuration; change it in
the visual editor. When adding a card manually in YAML, include a nonempty `area`
before switching to the visual editor’s area selector.

### Per-card styling

Use YAML `style_vars` to set CSS custom properties on one card. Values may be
static or [ha-nunjucks templates](https://github.com/Nerwyn/ha-nunjucks) that
read the current Home Assistant state. The template engine is bundled with Area
Hub Card.

```yaml
type: custom:area-hub-card
area: kitchen
style_vars:
  --area-hub-card-border-color: "{{ 'red' if is_state('binary_sensor.kitchen_door', 'on') else None }}"
  --area-hub-card-primary-color: "var(--primary-color)"
  --area-hub-card-main-row-min-height: 64px
```

When a template produces no usable value, its per-card override is removed so
the theme or Home Assistant fallback applies. Invalid entries stay in YAML and
produce a warning in the visual editor. The local lab’s Per-card styling and Visual acceptance views provide
examples and checks for the supported properties and their fallbacks.

## Project checks

| Command                | Purpose                              |
| ---------------------- | ------------------------------------ |
| `npm run typecheck`    | Check TypeScript without emitting JS |
| `npm run lint`         | Run ESLint with no warnings allowed  |
| `npm run format`       | Format files with Prettier           |
| `npm run format:check` | Check formatting without edits       |
| `npm test`             | Run Vitest tests once                |
| `npm run build`        | Build and verify the single JS file  |

Commits use [Conventional Commits](https://www.conventionalcommits.org/). Husky runs commitlint on commit messages after `npm ci`; for example, `feat: add area selection` is accepted.
