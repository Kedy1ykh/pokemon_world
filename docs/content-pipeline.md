# Content pipeline (M0 walking skeleton)

This note records the M0-01 content-pipeline seam: the one path a content family takes from pinned input to a runtime lookup. It is an implementation note for the M1 implementer, not a new design decision.

## Layers and merge order

One merge order, applied in this sequence:

1. **Canonical** — normalized facts generated from a pinned input snapshot. Canonical data is generated and never hand-edited.
2. **Canonical override** — sourced field-level corrections. Each override names one entity, one field, a `set` or `remove` operation, a source with a retrieval date, and a reason. Duplicate entity-and-field overrides fail. An override that sets the value already present, or removes an absent field, fails as stale. Whole-record replacement and design-field edits are rejected.
3. **Design** — Troth-authored rulings. The fixture's design layer adds a synthetic fixture-only role; in the production model design data owns coverage, admission, encounters, economy, limits, and starter data. Design values live under the record's `design` branch and never masquerade as canonical facts.

The merged result is revalidated after the layers are applied. The pipeline emits nothing when validation has any error.

## Test-only fixture family

`packages/content-pipeline/fixtures/fixture-family/` holds the walking-skeleton family `fixture-records`:

```text
lock.json
snapshot/fixture-records.json
overrides.json
design.json
bundle.json
```

- `lock.json` records the snapshot revision, snapshot date, and the SHA-256 of every pinned source file. Import verifies the hashes before reading content and fails with `FIXTURE-LOCK-MISMATCH` if the bytes drifted.
- The snapshot is deliberately unordered and carries an ignored extra field. Canonical import sorts records by logical ID and keeps only admitted fields.
- The overrides prove both operations: `set` one field (`alpha.power`) and `remove` one field (`beta.notes`).
- The design layer is required for every canonical record; a missing ruling fails with `CONTENT-DESIGN-MISSING`. The fixture's `role` value is synthetic test data and does not admit game content.
- The bundle plan proves boot and lazy chunks with a dependency edge. It is packaging configuration, not design data, and M0-13 will own the production partition.

The fixture is **not admitted game content**. It is not under `content/` and is not part of the web shell. M0-02 removes it from the production path when the real PokeAPI/Showdown acquisition lands.

## Generated output boundary

`pnpm content:fixture:build` writes:

```text
.generated/fixture-content/
  manifest.json
  chunks/<sha256-hex>.json
```

- A chunk's file name is the hex digest of its canonical JSON bytes. The manifest records each chunk's logical chunk ID, `sha256-<hex>` content hash, UTF-8 byte size, and sorted dependencies.
- The manifest lists every family and a logical record ID → chunk ID index, plus sorted boot chunks and the deterministic `contentVersion`.
- `contentVersion` is `sha256-` plus the SHA-256 of the canonical JSON of the manifest body (format version, boot chunks, chunks, families). It changes only when content or packaging changes.
- No timestamps, paths, or build metadata are written into generated files. Repeated builds are byte-identical.

Generated output is never hand-edited and is ignored by git. The loader reads a manifest and chunks through the injected chunk source and never scans directories. The M0-01 web shell only imports the content format version; it ships no manifest, chunk, or game screen.

## Headless loading seam

The one runtime seam is the headless content loader:

```ts
const session = await openContent(manifest, chunkSource);
const record = await session.getRecord('fixture-records', 'alpha', fixtureRecordSchema);
```

- The loader validates the manifest, verifies each loaded chunk's content hash and byte size, and resolves dependencies before returning a record.
- `openContent` resolves the manifest and loads the boot chunks through the injected `ChunkSource` port. Lazy chunks load on first lookup by logical ID.
- An unknown family or record fails with a stable error code (`CONTENT-UNKNOWN-FAMILY`, `CONTENT-UNKNOWN-RECORD`). A manifest mismatch fails before loading with `CONTENT-MANIFEST-INVALID`; a chunk mismatch fails with `CONTENT-CHUNK-INTEGRITY`.
- `DirectoryChunkSource` and `MemoryChunkSource` are adapters. The headless core only knows the `ChunkSource` port.

The one authoring seam is the pipeline command surface (`pnpm content:fixture:build` / `pnpm content:fixture:validate`). Tests drive that surface, then load the emitted bundle through the loader; they do not assert on importer internals.

## Boundaries and offline contract

- `@pokeworld/core` may import only `zod`; `@pokeworld/application` may import only the core. Neither may use DOM, IndexedDB, Node built-ins, or network globals. `pnpm arch:check` enforces this, together with the inward package dependency matrix.
- Adapters and the content pipeline are the only layers that touch environment I/O. The web shell is the only Vite entry.
- `pnpm validate`, `pnpm test`, `pnpm typecheck`, `pnpm build`, and `pnpm size:check` never fetch upstream content. M0-01 has no content network command; the future `pnpm data:fetch` command (M0-02) is the only upstream fetch step.
- PR CI installs from the frozen lockfile and runs the gate steps with package fetching disabled.
- Accepted deterministic budgets: production app shell ≤ 600 KB gzip, boot content ≤ 1 MB gzip. `pnpm size:check` checks both and reports a stable JSON report.
