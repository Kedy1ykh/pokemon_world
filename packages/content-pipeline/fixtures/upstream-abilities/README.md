# Test-only abilities source fixture

This directory is a small pinned slice of the production PokeAPI/Showdown
snapshot used by the offline ability importer tests:

- `upstream.lock.json` pins the ability source files (PokeAPI `abilities.csv`
  and `ability_names.csv`, Showdown `abilities.ts`) plus the base-table and
  move source files that the combined import reproduces alongside them.
- `cache/` holds those real pinned files at the same relative paths the
  production cache uses.

It is **test-only**. It is not the production snapshot, is not read by
`pnpm validate`, `pnpm content:build`, `pnpm build`, or `pnpm size:check`,
and the production raw snapshot stays gitignored at `.cache/upstream/`.
