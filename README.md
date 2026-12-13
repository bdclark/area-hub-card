# Home Assistant Area Hub Card

Area Hub Card is a custom Home Assistant dashboard card under development. The current build is a minimal Lit scaffold that displays its configured area ID; the version 1 behavior is specified in [the requirements](docs/requirements.md).

## Development

Use Node.js 24 (see `.nvmrc`) and npm. Install dependencies with `npm ci`, then run `npm run dev`. The dev command builds the card, watches source files for changes, and serves the built JavaScript module at `http://localhost:4000/area-hub-card.js`.

In a development Home Assistant instance, add that URL as a **JavaScript module** dashboard resource. If Home Assistant is viewed from another device, replace `localhost` with a development-host address reachable by that device. Refresh the dashboard after a rebuild to load the new module.

For a production-style local artifact, run `npm run build` and copy `dist/area-hub-card.js` into Home Assistant's `www` directory. The file is served there as `/local/area-hub-card.js`; add that path as a JavaScript module dashboard resource. The `dist/` directory is git-ignored.

The scaffold can be loaded with:

```yaml
type: custom:area-hub-card
area: kitchen
```

Replace `kitchen` with an area ID from the Home Assistant instance.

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
