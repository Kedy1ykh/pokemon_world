# Test-only moves source fixture

This directory is a small pinned slice of the production PokeAPI/Showdown
snapshot used by the offline moves importer tests:

- `upstream.lock.json` pins the base-table files and the move source files
  (PokeAPI `moves.csv` and `move_names.csv`, Showdown `moves.ts`, plus the
  four base-table source files those imports depend on).
- `cache/` holds those real pinned files at the same relative paths the
  production cache uses.

It is **test-only**. It is not the production snapshot, is not read by
`pnpm validate`, `pnpm content:build`, `pnpm build`, or `pnpm size:check`,
and the production raw snapshot stays gitignored at `.cache/upstream/`.
