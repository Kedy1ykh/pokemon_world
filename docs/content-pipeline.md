# Content pipeline (M0 production base tables)

This note records the M0-02 production pipeline: pinned PokeAPI and Pokémon Showdown snapshots become the generated base tables that later families build on. It is an implementation note for the M1 implementer, not a new design decision.

M0-02 admits only the base tables: the 18 types, the 18×18 type chart, the 25 natures, and the battle-rules input facts. Species, forms, moves, abilities, items, learnsets, evolutions, and encounters are still out of scope.

## Layers and merge order

One merge order, applied in this sequence:

1. **Canonical** — normalized facts generated from the pinned upstream cache. Canonical files are generated and never hand-edited:
   - `canonical/types.json` (18 in-scope types)
   - `canonical/type-chart.json` (18 attacking rows × 18 defending columns)
   - `canonical/natures.json` (25 natures)
   - `crosswalk/types.json` and `crosswalk/natures.json` (upstream source ids; never runtime)
   - `rejection-report.json` (out-of-scope upstream content with counts and reasons)
2. **Canonical override** — hand-authored, sourced field-level corrections in `overrides/<family>.json`. Each override names one entity, one dot-separated field path, a `set` or `remove` operation, a source with a retrieval date, and a reason. Duplicate `(entity, path)` overrides fail. An override that sets the value already present, or removes an absent field, fails as stale. Whole-record replacement is unsupported. Paths beginning with `design` are rejected. The merged record is revalidated with the family schema.
3. **Design** — hand-authored Troth rulings. For M0-02 design data contains:
   - `design/types.json` — the 18-type allowlist used as the scope filter at import, plus the out-of-scope reason catalogue.
   - `design/battle-rules.json` — the accepted battle-rules input facts. Design-only families are merged after overrides and revalidated.

The merged result is revalidated after the layers are applied. `pnpm validate` and `pnpm content:build` emit nothing when validation has any error.

## Production layout

```text
content/pokemon/
  upstream.lock.json
  rejection-report.json                      # generated
  canonical/types.json                       # generated
  canonical/type-chart.json                  # generated
  canonical/natures.json                     # generated
  crosswalk/types.json                       # generated, never runtime
  crosswalk/natures.json                     # generated, never runtime
  overrides/types.json
  overrides/type-chart.json
  overrides/natures.json
  design/types.json                          # allowlist + out-of-scope reasons
  design/battle-rules.json
```

Generated files use sorted object keys, sorted record ids, no timestamps, no paths, and no build metadata, and end with a newline. Repeated imports are byte-identical.

## Upstream lock and snapshot cache

`upstream.lock.json` pins:

- source id, repository, and commit for PokeAPI and Showdown;
- the SHA-256 (`sha256-<hex>`) of every fetched source file;
- the snapshot date.

The current pins are PokeAPI commit `b5b860c21d16c158c53cf5a26bc576fac17ea1e9`, Showdown commit `71f3f3178ae50583272f9686a29c6c3a877f3e6f`, and snapshot date `2026-12-18`.

Raw snapshots live at `.cache/upstream/<sourceId>/<repo-relative-path>` and are ignored by git. They are not needed by `pnpm validate`, `pnpm content:build`, `pnpm test`, or `pnpm build`.

- `pnpm data:fetch` is the **only** command that uses the network. It reads the lock, downloads each pinned file from `https://raw.githubusercontent.com/<repository>/<commit>/<path>`, verifies the SHA-256, and writes it to the cache. A missing file, HTTP error, unsafe path, or hash mismatch fails with a `PROVENANCE-*` code.
- `pnpm data:import` is offline. It verifies every locked cache file, reads `design/types.json`, and regenerates the canonical files, crosswalks, and rejection report. Missing or drifted cache files fail with `PROVENANCE-CACHE-MISSING` or `PROVENANCE-HASH-MISMATCH` and nothing is written.
- `pnpm validate` is offline and does not need the cache. It checks the lock shape and that the base-table source files are pinned (`PROVENANCE-SOURCE-MISSING` if not), then validates the committed merged content.
- A refresh is a deliberate PR: update `upstream.lock.json`, run `pnpm data:fetch`, run `pnpm data:import`, review the generated diff, then run the gate.

## Base-table facts

- **Types** come from PokeAPI `types.csv` (`data/v2/csv/types.csv`). The design allowlist selects the 18 in-scope types; each canonical type carries its game id and display name.
- **Type chart** comes from PokeAPI `type_efficacy.csv`, with an import-time cross-check against Showdown `typechart.ts`. A disagreement fails import with `TYPE-CHART-SOURCE-DISAGREEMENT`. Each row is `{ id, multipliers }` keyed by attacking type and mapping every in-scope defending type to `0`, `0.5`, `1`, or `2`. Neutral entries are explicit; completeness is validated (`TYPE-CHART-COMPLETE`).
- **Natures** come from Showdown `natures.ts`. Each record is `{ id, name, increasedStat, decreasedStat }` with stats `atk`, `def`, `spa`, `spd`, `spe`, and `null` for neutral natures.
- **Battle rules** are design data (`design/battle-rules.json`, record id `gen-ix`) carrying the accepted inputs: flat IVs 31 and EVs 0, level cap 100, always-on Exp. Share with participant/other/fainted shares `1 / 0.5 / 0`, starting friendship 70 with `+10` per level and `+5` per battle, no obedience cap, and the Gen IX catch formula inputs with three shake checks, critical capture on, and no pity. Validation pins these accepted values with `RULES-*` codes.

### Scope filtering and rejection report

Scope filtering happens at import against the design allowlist. Any upstream type outside the allowlist is rejected and recorded in `rejection-report.json`; the importer derives all counts from the data and does not hardcode the final counts.

For the current pins, PokeAPI `types.csv` has 21 entries and Showdown `typechart.ts` has 19, producing four rejection records: `stellar`, `unknown`, and `shadow` from PokeAPI, and `stellar` from Showdown. Rejection reasons and details come from `design/types.json` `outOfScope` (falling back to a generic `TYPE-OUT-OF-SCOPE` reason for an unlisted extra). The report shape is:

```json
{
  "schemaVersion": 1,
  "family": "rejection-report",
  "counts": {
    "total": 4,
    "byFamily": { "types": 4 },
    "bySource": { "pokeapi": 3, "showdown": 1 },
    "byReason": { "TYPE-OUT-OF-SCOPE": 4 }
  },
  "records": [
    { "family": "types", "source": "pokeapi", "id": "stellar", "reason": "TYPE-OUT-OF-SCOPE", "detail": "..." }
  ]
}
```

Records are sorted deterministically. Validation checks that the counts match the records, that recorded rejections are not admitted to canonical data or the allowlist, and that every design `outOfScope` entry appears in the report.

## Headless loading seam

`pnpm content:build` validates the merged content and writes:

```text
.generated/content/
  manifest.json
  chunks/<sha256-hex>.json
```

Until M0-13 replaces the partition, the bundle is one boot chunk per family (`types-boot`, `type-chart-boot`, `natures-boot`, `battle-rules-boot`) plus the manifest. A chunk's file name is the hex digest of its canonical JSON bytes. The manifest records each chunk's logical chunk id, `sha256-<hex>` content hash, UTF-8 byte size, and sorted dependencies, plus each family's record-id → chunk-id index, sorted boot chunks, and the deterministic `contentVersion`. `contentVersion` is `sha256-` plus the SHA-256 of the canonical JSON of the manifest body.

The one runtime seam is the headless loader, exposed through `@pokeworld/application`:

```ts
const session = await openContent(manifest, chunkSource);
await session.getType('fairy');
await session.getTypeChart();
await session.getNature('adamant');
await session.listNatures();
await session.getBattleRules();
session.listRecordIds('natures');
```

- `getRecord` remains the generic lookup; the typed base-table lookups wrap the core record schemas.
- `listRecordIds(familyId)` reads the manifest's family index and is what `listNatures` / `getTypeChart` use.
- The loader validates the manifest, verifies each chunk's hash and byte size, resolves dependencies, and fails unknown families/records with `CONTENT-UNKNOWN-FAMILY` / `CONTENT-UNKNOWN-RECORD`. It never scans a directory.

`DirectoryChunkSource` and `MemoryChunkSource` are adapters. The headless core only knows the `ChunkSource` port.

## Validation and stable codes

`pnpm validate` (offline) prints one structured JSON report: `{ ok, scope: "production", issues: [...], counts, contentVersion? }`. Every issue has `code`, `severity`, `location`, and `message`, with expected/actual values where useful. Warnings are reserved for non-blocking authoring notes; this ticket emits none.

Stable code families:

- `CONTENT-*` — files, JSON, schema, record counts.
- `PROVENANCE-*` — lock shape, required pinned files, cache presence and hashes.
- `SCOPE-*` — design allowlist and canonical scope agreement.
- `REJECTION-*` — rejection-report counts, ordering, missing entries, conflicts.
- `CROSSWALK-*` — missing/extra crosswalk rows and required upstream sources.
- `CONTENT-OVERRIDE-*` — override schema, duplicates, stale values, targets, paths, whole-record attempts, design-field attempts, and invalid post-override values.
- `TYPE-CHART-*`, `NATURE-*`, `RULES-*` — base-table completeness and accepted facts.

Negative tests drive the command surface, mutate a copied content directory, and assert the stable code and location. Tests do not assert on importer internals.

## Test-only fixture family

The M0-01 walking-skeleton fixture remains at `packages/content-pipeline/fixtures/fixture-family/` and its commands remain for test-only use:

- `pnpm content:fixture:build` → `.generated/fixture-content/`
- `pnpm content:fixture:validate`

The fixture is **not admitted game content**. Production commands (`fetch`, `import`, `validate`, `content:build`, `build`, `size:check`) never read it. The fixture pipeline still proves generic canonical → override → design layering and the boot/lazy chunk edge for the M0-01 seam tests.

A small pinned base-table cache lives at `packages/content-pipeline/fixtures/upstream-base-tables/` for offline importer tests; it is test-only and is not the production snapshot. The production cache is `.cache/upstream/`.

## Quest and dialogue schema scaffold (M0-12)

The versioned quest and dialogue family is a separate authored design-content
family under `content/quests/`, beside `content/pokemon/`. M0 has **no quest
corpus**: `content/quests/version.json` declares `schemaVersion: 1` and no
other family files are committed.

Zod schemas in `@pokeworld/core` (`packages/core/src/content/records/quests.ts`)
are the single source of truth for the unified quest model and its closed
condition, effect, reward, flag, beat, objective, cast, dialogue, discovery,
and interaction vocabularies. The content pipeline adds the 16 blocking `QST-*`
codes from #42 with a stable code and content location:

`QST-SCHEMA`, `QST-ID`, `QST-BEAT`, `QST-SIGNATURE`, `QST-LEAD`, `QST-UNIQUE`,
`QST-SIDE`, `QST-MAIN`, `QST-DIALOGUE`, `QST-JOURNAL`, `QST-FLAG`,
`QST-EFFECT`, `QST-HANDLER`, `QST-GATE`, `QST-REACH`, and `QST-MANIFEST`.

`pnpm validate` and `pnpm content:build` accept `--quests-dir <dir>`; it
defaults to the `quests/` sibling of `--content-dir` (`content/quests` for
production). A missing directory or an empty family is valid. When the family
has records it is registered as the manifest families `quests`, `cast`,
`flags`, `dialogue`, `discoveries`, and `interactions`. All of those families
are emitted into lazy chunks named `<family>-lazy` and never enter
`bootChunks`; with an empty family no extra chunk is emitted. The manifest
still carries the record-ID → chunk index. Loader lookups use the generic
`getRecord(familyId, recordId, codec)` seam and fail unknown IDs with
`CONTENT-UNKNOWN-RECORD`.

Handler IDs resolve only against the code-owned registry. The production
registry is intentionally empty in M0, so placeholder handler IDs in test
fixtures cannot pass production validation; tests inject a test-only
declaration. Corpus-scale rules (the 94 Legendary/Mythical coverage and side
density) are parameterized by `QuestCorpusExpectations` and exercised locally
by test fixtures. Production M0 passes no expectations because it has no
corpus; M1 wires the real contract when the corpus arrives.

The #42 worked fixtures are carried verbatim under
`packages/content-pipeline/fixtures/quests/worked/` for schema tests. A small
synthetic production-layout corpus under
`packages/content-pipeline/fixtures/quests/corpus/` drives the validation,
lazy-manifest, loader, and negative tests. Both are test-only and are not read
by production commands.

## Boundaries and offline contract

- `@pokeworld/core` may import only `zod`; `@pokeworld/application` may import only the core. Neither may use DOM, IndexedDB, Node built-ins, or network globals. `pnpm arch:check` enforces this, together with the inward package dependency matrix.
- Adapters and the content pipeline are the only layers that touch environment I/O. The web shell is the only Vite entry.
- `pnpm validate`, `pnpm test`, `pnpm typecheck`, `pnpm build`, and `pnpm size:check` never fetch upstream content.
- PR CI installs from the frozen lockfile and runs typecheck, architecture check, validation, tests, production build, and deterministic size checks with package fetching disabled.
- Accepted deterministic budgets: production app shell ≤ 600 KB gzip, boot content ≤ 1 MB gzip. `pnpm size:check` checks both against `.generated/content` and reports a stable JSON report.

## Adding a later family

M0-03 onward should extend this pipeline without changing the layer order:

1. Add the design allowlist/design files for the new family.
2. Add the canonical generator and crosswalk in `packages/content-pipeline/src/production/`, reading only pinned cache files and applying the design allowlist at import.
3. Add the family's generated rows to the rejection report with reasons.
4. Add the core record schema and the family envelope/override schemas, then register the family in the canonical family table so overrides, crosswalk checks, revalidation, and bundling pick it up.
5. Add typed loader lookups in `@pokeworld/application`.
6. Add command-surface positive and negative tests at the pipeline boundary.
