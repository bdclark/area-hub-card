# Home Assistant Area Hub Card

Area Hub Card is a custom Home Assistant dashboard card under development. It displays a selected area's name and icon, hosts Home Assistant card features, and supports a focused visual editor.

## Development

Use Node.js 24 (see `.nvmrc`) and npm. Install dependencies with `npm ci`, then run `npm run dev`. The dev command builds the card, watches source files for changes, and serves the built JavaScript module at `http://localhost:4000/area-hub-card.js`.

In a development Home Assistant instance, add that URL as a **JavaScript module** dashboard resource. If Home Assistant is viewed from another device, replace `localhost` with a development-host address reachable by that device. Refresh the dashboard after a rebuild to load the new module.

### Local Home Assistant harness

The Docker harness runs two independent Home Assistant versions against the same tracked [fixture configuration](dev/ha/configuration.yaml). It keeps each version's onboarding, area registry, and dashboard edits in a separate Docker volume. The images are pinned to the version 1 minimum, 2026.5.0, and the current verification version, 2026.12.2. The containers bind only to the local machine.

1. Download the separate Custom Features Row 4.11.3 dashboard resource with `npm run ha:features`.
2. Start `npm run dev` in one terminal. Keep it running while testing.
3. Start `npm run ha:baseline` for Home Assistant at [localhost:8124](http://localhost:8124), or `npm run ha:current` for [localhost:8125](http://localhost:8125). Both can run at once.
4. Complete onboarding in each instance. The fixture cards use Home Assistant's predefined `kitchen` area. Assign **Harness Light**, **Harness Switch**, **Harness Temperature A/B**, **Harness Humidity**, and **Harness Power A/B** to Kitchen under Settings → Devices & services → Entities. The light and switch use input booleans; the five registered template sensors use input numbers. Create a label named **Lighting switch** under Settings → Areas, labels & zones → Labels, then assign it directly to **Harness Switch**. Repeat these registry edits in each instance because their registries are separate.
5. Open the **Area Hub Lab** sidebar dashboard. Its tracked [dashboard](dev/ha/dashboard.yaml) has Feature host, Area identity, Sensor summary, and Icon state views. The Sensor summary view includes adjustable input numbers; the Icon state view includes controls for checking live light and switch changes. Use a separate UI-managed dashboard when testing the card's visual editor; Home Assistant does not allow visual edits to a YAML dashboard.

The fixture registers `http://localhost:4000/area-hub-card.js` and `/local/custom-card-features.min.js` as separate JavaScript modules. `localhost:4000` is resolved by the browser, so open Home Assistant on the development machine. After a card rebuild, refresh the dashboard; a hard refresh may be needed if the browser cached the module. To stop either instance without losing its setup, run `npm run ha:down`. To reset both instances completely, run `docker compose --profile baseline --profile current down --volumes`.

The downloaded Custom Features Row file is ignored by Git and is not bundled into Area Hub Card. Updating the current verification version requires changing the pinned `ha-current` image in `compose.yaml`; keep the baseline pinned to 2026.5.0.

The **Visual acceptance** and **Sections acceptance** lab views provide repeatable browser checks for styling, feature geometry, and fixed versus automatic sizing. Follow the [visual and accessibility checklist](docs/visual-acceptance-checklist.md), including its separate physical screen-reader and browser zoom checks, before V1 sign-off. The verification module is a development dashboard resource and is not bundled into the installed card.

For a production-style local artifact, run `npm run build` and copy `dist/area-hub-card.js` into Home Assistant's `www` directory. The file is served there as `/local/area-hub-card.js`; add that path as a JavaScript module dashboard resource. The `dist/` directory is git-ignored.

The card can be loaded with:

```yaml
type: custom:area-hub-card
area: kitchen
```

Replace `kitchen` with an area ID from the Home Assistant instance.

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
produce a warning in the visual editor. The 11 supported card properties and
their fallbacks are listed in the [styling contract](docs/requirements.md#public-styling-variables-version-1).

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
