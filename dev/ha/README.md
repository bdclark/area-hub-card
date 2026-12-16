# Local Home Assistant harness

The harness starts a disposable Home Assistant instance with a fully initialized
lab and editor playground. Python owns the container and fixture setup through
`ha-testcontainer`; TypeScript Playwright owns the browser. Both modes use the
same configuration, registry setup, dashboards, and separately installed resources.
Python dependencies stay in this repository's ignored `.venv`, managed by uv.

## Setup

Use Docker on the local machine, Node.js 24 (see `.nvmrc`), npm, and uv. Python
3.11 or newer is required; uv can provision it. macOS and Linux are supported.
A graphical session is required for serve; on headless Linux use `xvfb-run -a`.

From the repository root:

```sh
npm ci
uv sync --locked
npx playwright install chromium
```

On Linux, `npx playwright install --with-deps chromium` installs browser system
libraries as well. Docker must be running. The selected Docker context is used
unless `DOCKER_HOST` is set. Docker Desktop's selected socket is supported;
remote Docker hosts are not supported because the configuration is bind-mounted
from the local filesystem.

## Commands

```sh
npm run ha:serve                       # interactive baseline, with build watching
npm run ha:serve -- --ha current        # pull and run the latest stable release
npm run test:e2e                       # headless baseline browser checks
npm run test:e2e -- --ha current        # pull stable before running browser checks
npm run test:e2e -- --ha 2026.12.2      # reproduce a report’s exact HA release
npm run ha:serve -- --ha 2026.12.2      # investigate that release interactively
npm run test:e2e -- -- --headed         # forward flags after -- to Playwright
npm run test:ha:serve                   # baseline headed browser/rebuild check
npm run test:e2e -- --ha current -- --project=serve # headed check on stable
npm run test:harness                    # lifecycle failure checks; no Docker needed
npm run lint:python
npm run format:python:check
```

`ha:serve` and `test:e2e` wrap `uv run --locked python dev/ha/run.py serve`
and `uv run --locked python dev/ha/run.py test`. Ordinary `npm test` remains the
Vitest unit suite. Image selectors and the Custom Card Features pin are
centralized in [versions.json](versions.json). The default baseline remains pinned
to **2026.5.0**. `current` selects the moving **stable** tag and explicitly pulls it
before every test or serve run, even when a cached image exists. A failed pull
stops the run instead of falling back to that cache. `--ha stable` is equivalent
to `--ha current`.

Use `--ha YYYY.M.P` to select an exact released HA version for reproduction without
editing the version settings. Explicit releases must be at least the baseline;
beta/development tags are not accepted. Exact release requests retain strict
validation against the version HA reports. For `stable`, the actual reported
release must meet the minimum supported version. Cached exact-release images
are reused; Docker pulls them when missing.

The runner builds the production artifact before starting HA. Images require
network access on first use. Each run downloads the independent Custom Card
Features resource from its pinned GitHub release tag. HACS is not installed and
the downloaded code is not committed or bundled into Area Hub Card.

## Interactive development

Serve opens an authenticated Chromium window at **Editor playground**, already
in edit mode. **Area Hub Lab** is available in the sidebar. Setup runs once before
the browser opens: editing dashboards, changing helper states, and refreshing do
not reset the session. Close the browser window or press Ctrl-C in the terminal
to stop the browser, watcher, and HA environment. Keep that terminal running;
there is no background service or separate down command.

A build watcher stages each successful card rebuild atomically into HA's
`/local/area-hub-card.js`. Refresh the dashboard to load it. Failed rebuilds leave
the last successful module available. Rebuilding does not reset HA or your edits.
Initial builds and watched rebuilds both use private directories, separately
from `dist`, so another session or `npm run dev` cannot replace their artifacts.
Changes to harness configuration, dashboards, or the verification module require
restarting the session. To keep a manually edited card, copy its YAML before exit.

Every invocation starts fresh on a random loopback port with private temporary
files. No named volumes, existing HA instances, or old Compose volumes are used
or removed. Parallel invocations have separate ports, resources, and reports.

## Fixtures and dashboards

[configuration.yaml](configuration.yaml) defines the fixture entities and helper
initial values. Template `unique_id` values beginning with `area_hub_` map to
stable entity IDs by removing that prefix and adding the domain. Setup resolves
registered entities by unique ID, normalizes their IDs, and assigns all 15 to
Kitchen. It creates Kitchen, Living Room, Bedroom, and the Lighting switch label,
which is assigned to Harness Switch. Kitchen's temperatures are averaged rather
than selecting one designated sensor. Fixture seeding runs twice and checks the
same identifiers are returned. Helper values and entity availability are checked
before the browser opens.

The template fixtures are a light, switch, fan, shutter, blind, curtain, two
temperature sensors, humidity, two power sensors, two doors, and two motion
sensors. The dedicated Harness Registry Motion entity has a real `mdi:star`
entity-registry override; both motion sensors share the motion helper. Visual
checks use separate state snapshots to exercise their icons independently. Their
input booleans and numbers are adjustable from the lab views or HA's UI. The
switch starts on; other booleans start off. Numeric initial values live in YAML.

Both dashboards are created in storage mode from tracked seeds:

- [Lab](dashboards/lab.yaml): twelve views covering visual verification, feature
  hosting/layout, Masonry, area identity, sensor summaries, icon state, actions,
  alerts, styling, Sections geometry, and compact sizing. The development-only
  [verification module](www/area-hub-verification.mjs) remains a separate resource.
- [Editor playground](dashboards/editor.yaml): a small editable card with native
  Area Controls and a custom service-call feature. Automated editor tests reset
  this dashboard explicitly before each test. Serve never runs those resets.

Add or change template fixtures in the configuration, and their dashboard
examples in the seed YAML. Keep fixture IDs consistent with the verification
module. Only the Kitchen group is populated; Bedroom intentionally has no control
entities, and `missing_area` intentionally does not exist.

## Verification and cleanup

Headless browser checks load all lab views, exercise the native feature editor,
verify saved editor changes after reload, and run the visual panel's 104 computed
checks at Full and 240 px widths. The separate headed check verifies manual edits
survive a watched rebuild and reload, then closes the browser. Neither replaces
physical screen-reader checks or actual browser-zoom acceptance.

Rapid automated navigation disables HA view transitions in that browser context;
serve retains normal animations. Browser URLs use numeric loopback
(`http://127.0.0.1:<port>`), which avoids HA 2026.5's localhost service-worker
registration and its activation reload. Playwright does not stub registration:
its blocked registration resolves without the object HA expects. Browser traces
are disabled because they can capture authentication state. The session descriptor containing the temporary
API token is owner-only and is deleted with the environment.

Each invocation prints its report path under `test-results/ha/<mode>-<run-id>/`.
The credential-free `lifecycle.json` separates the requested `ha_tag` and
`ha_image` from the actual `ha_version`. It also records `image_id` and the running
image’s registry reference in `image_digest` (`ghcr.io/...@sha256:...`), plus the
lifecycle state, container ID, session path, and cleanup outcomes. Version and
image metadata are null until available. The digest is read from the running
container’s image, so a later tag update cannot change the recorded provenance.
The actual version and digest are also printed at startup. Failure logs are
retained there when HA is available. Browser failure screenshots/context are under the run’s `browser/`
directory. These artifacts are ignored by Git.

To verify browser-command failure cleanup deliberately:

```sh
npm run test:e2e -- -- --project=missing
```

That command should fail while reporting both `container_removed: true` and
`temporary_files_removed: true`. Normal completion or browser close reports
`completed`; Ctrl-C reports `interrupted` and exits 130. Shutdown allows
Playwright’s bounded browser cleanup to finish before forcing the runner to exit.
An unresponsive browser can take about 30 seconds to terminate. Startup and setup
failures also go through cleanup, and incomplete cleanup fails the command. On Linux,
root-owned bind-mount files may require a short-lived, network-disabled container
to restore ownership of this run's temporary directory before deletion.
Uncatchable termination such as SIGKILL cannot run normal cleanup handlers.

The published `ha-testcontainer` package eagerly imports Python Playwright even
for container-only use, so the uv environment includes those Python bindings.
There are no Python browser tests or pytest scenario runner in this workflow.
