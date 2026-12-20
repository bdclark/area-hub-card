# Area Hub Card

Home Assistant Lovelace card (Lit + TypeScript, built with Vite). See README.md and CONTRIBUTING.md for user and contributor docs.

## Checks

Before considering work complete, run: `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm test`, `npm run build`.
Use `npm run ha:serve` / `npm run test:e2e` for behavior that unit tests with mocks can't establish.

## Compatibility

- Minimum supported Home Assistant is 2026.5.0. Don't raise it or rely on newer APIs without asking; report conflicts instead.
- Treat HA state and registry data as untrusted input. Narrow types at the boundary; don't spread `any`.
- Preserve existing YAML config keys and visual-editor round trips. Config changes must stay backward compatible.

## Structure

- `src/index.ts` is the bundle entry. `src/card/` and `src/status/` hold code for the card and the status feature (each with an `editor/` folder); `src/shared/` holds modules both use. `tests/` mirrors `src/`.
- Keep `area-hub-card.ts` and the editor focused on rendering and coordination. Domain logic (config validation, entity selection, sensor calculations, alert selection) lives in modules with no Lit or DOM dependency, and is shared by the card and editor.
- Split modules that take on more than one job. No catch-all `utils` files or pass-through layers.

## Testing

- New behavior gets focused tests, including edge cases such as missing data, config recovery, ordering and state changes.

## Commits and comments

- Conventional Commits (enforced by commitlint).
- Never put requirement, ticket or plan IDs (e.g. `SF-12`, `AH-3`, step numbers) in commit messages, code comments or test names. Describe the behavior instead.
- Comment only non-obvious reasons, invariants and HA compatibility choices.
