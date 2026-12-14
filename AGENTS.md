# Working in this repository

## Source of truth

- For V1, use `docs/requirements.md` for behavior, configuration, acceptance cases, and the definition of done. Identify the relevant AH requirements before changing behavior.
- Home Assistant 2026.5.0 is the minimum supported version. Check integrations against that baseline and a current release; report a compatibility conflict instead of silently changing the minimum or the contract.
- Keep changes focused on the requested slice. Preserve existing YAML values and editor round trips unless the requirements explicitly call for a change.

## Code structure

- Keep the Lit card focused on rendering and coordinating updates. Put configuration validation, area/entity selection, sensor calculations, and alert selection in testable modules that do not depend on Lit or the DOM.
- Keep feature hosting, the visual editor, and per-card styling separate from domain calculations. Share selection and validation logic rather than reimplementing it in the card and editor.
- Split a module when it has multiple responsibilities or is hard to follow. Avoid catch-all `utils` files and layers that only forward calls.
- Treat Home Assistant state and registry data as external input: narrow uncertain values at the boundary instead of spreading `any` through the code.

## Tests and review

- Add focused tests for new behavior and meaningful edge cases, especially missing data, configuration recovery, ordering, and state changes. Use a Home Assistant dashboard check for behavior that mocks cannot establish.
- Run `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm test`, and `npm run build` before considering a slice complete.
- Comment on non-obvious reasons, invariants, and Home Assistant compatibility choices; cite an AH requirement when it helps. Do not add comments that merely repeat the code.
- In a handoff or review, state which AH requirements were addressed, what was tested, and any unresolved compatibility risk.
- Do not include requirement ID's in test case descriptions, comments, or commit messages.
