# Test-only upstream base-table fixture

This directory is a small, pinned slice of the production PokeAPI/Showdown
snapshot used by the offline importer tests:

- `upstream.lock.json` pins the four base-table source files (PokeAPI
  `types.csv` and `type_efficacy.csv`, Showdown `typechart.ts` and
  `natures.ts`).
- `cache/` holds those four real pinned files at the same relative paths the
  production cache uses.

It is **test-only**. It is not the production snapshot, is not read by
`pnpm validate`, `pnpm content:build`, `pnpm build`, or `pnpm size:check`, and
the production raw snapshot stays gitignored at `.cache/upstream/`.

Importer tests copy `design/types.json` from `content/pokemon/` and this
fixture's lock into a temporary content directory, then run
`data:import --content-dir <temp> --cache-dir <fixture>/cache`.
