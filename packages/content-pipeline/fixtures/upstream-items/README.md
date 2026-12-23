# Test-only items source fixture

This directory is a small pinned slice of the production PokeAPI/Showdown
snapshot used by the offline item importer tests:

- `upstream.lock.json` pins the base-table and move files plus the item source
  files (PokeAPI `items.csv` and `item_names.csv`, Showdown `items.ts`).
- `cache/` holds those real pinned files at the same relative paths the
  production cache uses.

It is **test-only**. It is not the production snapshot, is not read by
`pnpm validate`, `pnpm content:build`, `pnpm build`, or `pnpm size:check`,
and the production raw snapshot stays gitignored at `.cache/upstream/`.
