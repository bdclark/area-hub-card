# Local Home Assistant harness

The harness starts a disposable Home Assistant instance, loads a fresh build of
Area Hub Card, and seeds the entities and dashboards used for interactive
development and browser tests. It downloads the separately installed Custom Card
Features resource and Material You theme at the versions pinned in
[versions.json](versions.json).

## Setup

Use local Docker, Node.js 24 (see [`.nvmrc`](../../.nvmrc)), npm, and uv. The
harness supports macOS and Linux and requires Python 3.11 or newer. uv can
provision Python and keeps dependencies in the repository's `.venv`.

Start Docker and run these commands from the repository root.

```sh
npm ci
uv sync --locked
npx playwright install chromium
```

To use Firefox or WebKit (Safari's engine), also install it, for example
`npx playwright install webkit`.

On Linux, use `npx playwright install --with-deps chromium` to include browser
system libraries. Interactive and headed runs need a graphical session. Use
`xvfb-run -a` on headless Linux. The harness uses the selected Docker context
unless `DOCKER_HOST` is set. Use a local Docker endpoint because Home Assistant's
configuration is bind-mounted from the local filesystem.

## Run the harness

| Command                       | Purpose                                        |
| ----------------------------- | ---------------------------------------------- |
| `npm run ha:serve`            | Open the editor and lab with a build watcher.  |
| `npm run test:e2e`            | Run the headless browser suite.                |
| `npm run test:ha:serve`       | Verify the headed editor and rebuild workflow. |
| `npm run test:harness`        | Run Python harness unit tests without Docker.  |
| `npm run lint:python`         | Check Python code with Ruff.                   |
| `npm run format:python:check` | Check Python formatting with Ruff.             |

Every command runs in Chromium unless you add `--browser firefox` or
`--browser webkit`, for example `npm run ha:serve -- --browser webkit` or
`npm run test:e2e -- --browser webkit -- --grep layout`. In test mode it picks
the matching Playwright project, and the `serve` project launches the same
browser. Playwright's WebKit is close to Safari's layout engine but is not
Safari or the Home Assistant iOS app, so still check a real device before a
release. CI runs Chromium only.

The default is Home Assistant **2026.5.0**. Use `--ha current` (or `--ha stable`)
to pull and run the current stable image. If the pull fails, the run stops.
Use an exact release at or above the baseline to reproduce a report. The
harness reuses cached exact-release images when available and checks the
version reported by the running instance.

```sh
npm run ha:serve -- --ha current
npm run test:e2e -- --ha 2026.12.2
npm run test:e2e -- --ha current -- --project=serve
```

In test mode, put Playwright options after the second `--`. For example,
`npm run test:e2e -- -- --headed` runs the browser suite with a visible window.

## Interactive development

`ha:serve` opens an authenticated Chromium window at **Editor playground** in
edit mode. Open **Area Hub Lab** from the sidebar. Edit cards and change fixture
states as needed. Refresh the browser after a successful rebuild to load the
new JavaScript and keep the current Home Assistant session. Failed rebuilds
leave the last successful module in place. The harness stages builds in a
per-session directory separate from `dist/`.

Restart the session after editing the harness configuration, dashboard seeds,
or verification module. Copy any YAML you want to retain before closing the
browser or pressing Ctrl-C. Both actions stop the session. Each new invocation
gets fresh configuration, temporary files, and a loopback port.

### Material You theme

Each session installs [Material You 5.0.12](https://github.com/Nerwyn/material-you-theme/tree/5.0.12)
and verifies that Home Assistant loaded it. Open your user profile from the
sidebar, then select **Material You** under **Browser settings → Theme**. You can
switch between light and dark mode there. The selection lasts for that browser
session; select it again after starting a new harness session.

This installs the standalone theme YAML. The separate Material You Utilities
companion module and optional fonts are not installed.

## Fixtures and dashboards

[configuration.yaml](configuration.yaml) defines the fixture entities and
helper defaults. The runner derives stable entity IDs from template unique IDs
by stripping the `area_hub_` prefix and adding the domain. It creates Kitchen,
Living Room, and Bedroom, assigns the fixture entities to Kitchen, and labels
Harness Switch **Lighting**. Kitchen has two temperature sensors and uses their
median. Bedroom has no control entities, and `missing_area` is reserved for
missing-area cases.

- [Area Hub Lab](dashboards/lab.yaml) covers layout, sizing, sensor summaries,
  icon state, actions, alerts, and styling. Use the lab or Home Assistant UI to
  change the fixture helpers. The [visual verification module](www/area-hub-verification.mjs)
  is a separate dashboard resource used by the lab.
- [Editor playground](dashboards/editor.yaml) has an editable card with native
  Area Controls and a custom service-call feature. The automated editor tests
  reset its configuration before each test.

When changing a fixture, keep the dashboard seeds and verification module
aligned with its entity ID. The headless browser suite runs the lab's computed
checks at Full and 240 px widths. It also operates native light/switch controls
and two Custom Features Rows in Bottom and Inline placement, checking real
entity states, visible state updates, and isolation from the card body action.
The custom editor test edits a button, drags its feature row into a new position,
reloads the dashboard, switches between YAML and visual mode, and reopens the
custom editor. It compares the entire saved dashboard configuration to ensure
nested actions, templates, explicit controls, and unrelated options survive.

CI runs both headless and headed suites against `baseline` and `current` in
separate matrix jobs. `current` pulls the stable image on every run; the lifecycle
report records the actual Home Assistant version and image digest. Failure
artifacts are named separately for each matrix entry. Use the
[visual acceptance checklist](../../docs/visual-acceptance-checklist.md) for
the separate keyboard, browser zoom, and screen-reader checks.

## Reports and cleanup

Find run reports under `test-results/ha/<mode>-<run-id>/`. Start with
`lifecycle.json` for the requested Home Assistant tag, actual version and image
digest, and cleanup results. Browser failure screenshots and context are saved
under `browser/` when available.

The runner cleans up on normal exit, browser close, Ctrl-C, and startup or test
failure. Shutdown can take about 30 seconds if the browser is unresponsive.
To exercise the failure path, run `npm run test:e2e -- -- --project=missing` and
check that the run fails with both `container_removed` and
`temporary_files_removed` set to `true`. If setup or cleanup fails, the report's
`error` field says why, and the run report and retained logs show which stage
failed.

The runner turns off testcontainers' Ryuk reaper by default, because its
startup fails intermittently on Docker Desktop ("Port mapping ... is not
available") before Home Assistant starts. Set
`TESTCONTAINERS_RYUK_DISABLED=false` to turn it back on for a run. Without Ryuk,
a run that is killed outright (`kill -9`, a crash) can leave its Home Assistant
container running. The next run lists any harness containers it finds, without
removing them, since one may belong to a run still in progress. When no other
run is in progress, remove them with:

```bash
docker rm -f $(docker ps -aq --filter label=area-hub-card.harness=true)
```
