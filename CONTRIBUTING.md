# Contributing

## Build from source

Use Node.js 24 (see [`.nvmrc`](.nvmrc)) and npm. From the repository root, run
`npm ci` to install dependencies and `npm run build` to produce the single
browser module at `dist/area-hub-card.js`. You can use that file for
[manual installation](README.md#manual-installation).

## Develop against Home Assistant

The [local Home Assistant harness](dev/ha/README.md) runs a disposable instance
with fixture entities, a visual editor playground, and dashboards for checking
card behavior. Its guide covers Docker and browser setup, exact Home Assistant
versions, and run reports.

To use an existing Home Assistant instance, run `npm run dev` and add
`http://localhost:4000/area-hub-card.js` as a JavaScript module dashboard resource.
If you view Home Assistant from another device, replace `localhost` with the
development machine's reachable address. Refresh the dashboard after a rebuild.

## Run checks

```sh
npm run typecheck
npm run lint
npm run format:check
npm test
npm run build
```

For changes that affect dashboard behavior, check the affected workflow on Home
Assistant **2026.5.0** and the current stable release. The harness guide covers
the browser suite, the headed rebuild check, and the Python checks run by
[CI](.github/workflows/ci.yml). When changing the editor, verify that unrelated
YAML values survive a visual edit and save.

Use [Conventional Commits](https://www.conventionalcommits.org/) for commit
messages. The local commit hook checks them after `npm ci`.
