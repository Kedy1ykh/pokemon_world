# PokéWorld

PokéWorld is a fan-made, offline-capable Pokémon game project. The repository currently contains the blueprint/research notes and the completed **M0 Foundation** data spine: the pinned toolchain, package boundaries, an architecture check, the content pipeline with pinned PokeAPI/Showdown snapshots, the production base tables (types, 18×18 type chart, natures, battle rules), the 778 in-scope moves and their handler contract, the 295 in-scope abilities and their handler or inert-in-singles declarations, the 1,025 species and 1,143 forms (1,025 default + 58 regional + 41 persistent non-regional + 19 battle) with form design rules and 99 variant flags, the resolved learnsets for every form, the 600 items and their item economy, the 522 offline evolution outcomes, the 15 encounter zones with 487 wild entries, 833 zone appearances, 27 active habitats, and 8 Glasshouse exhibits, the 312-species starter pool and per-save limits, the save-facing record shapes, the versioned quest/dialogue schema with fixtures only, the headless content loader, deterministic content addressing, a minimal production shell, and the offline PR gate.

M0 adds no player-facing content, game rules, maps, quests, saves, art, or audio. M0-05 admits the base tables plus moves, abilities, species, and default forms; M0-06 adds the alternate forms; M0-07 resolves one learnset per form with event rows stripped and method flags preserved; M0-08 admits items and their item economy; M0-09 admits encounters and the Glasshouse; M0-10 adds the offline evolution outcomes; M0-11 adds the starter pool, limits, unique/variant facts, and save-facing records; M0-12 adds the quest/dialogue schema and its 16 `QST-*` codes without a corpus; M0-13 fixes the boot/lazy bundle partition; M0-14 completes the validation gate, negative suite, offline CI, and this documentation.

## Toolchain

Pin the accepted stack from issue #23:

| Tool | Version |
|---|---|
| Node | 22.23.1 pinned in `.nvmrc`; `engines` accepts `>=22.12 <23` |
| pnpm | 12.30.1 (`packageManager`, `engines`) |
| TypeScript | 7.1.2 (strict) |
| Vite | 8.4.4 |
| Vitest | 5.1.2 |
| Zod | 4.6.7 |
| Phaser | 4.3.0 |
| React / ReactDOM | 19.3.1 |
| Tiled | 1.12.2 (external editor; no maps in M0) |

Phaser, React, Tiled, and the rest of the accepted stack are pinned as the baseline. No Phaser scene, screen, or game rule is built in M0.

```bash
corepack enable
corepack prepare pnpm@12.30.1 --activate
pnpm install --frozen-lockfile
```

Without corepack, run the same pinned pnpm through `npx pnpm@12.30.1 ...`. `.npmrc` sets `engine-strict`, so a different pnpm/Node version is rejected rather than silently used.

## Commands

| Command | What it does |
|---|---|
| `pnpm typecheck` | Strict TypeScript project-reference build across all layers. |
| `pnpm arch:check` | Automated inward-dependency and headless-environment check. |
| `pnpm validate` | Offline validation of the committed production content (canonical → overrides → design, then revalidation). |
| `pnpm validate --content-dir <dir>` | Validates a copied or mutated content tree, used by the negative fixtures. |
| `pnpm test` | Vitest suite at the pipeline and loader seams. |
| `pnpm build` | Builds the minimal production shell, builds the production content bundle, and checks size budgets. |
| `pnpm size:check` | Deterministic gzip size checks for the app shell (≤ 600 KB) and boot content (≤ 1 MB). |
| `pnpm data:fetch` | The **only** network command: downloads the locked PokeAPI/Showdown files into `.cache/upstream/` and verifies every SHA-256. |
| `pnpm data:import` | Offline: verifies the snapshot cache against the lock and writes canonical families, crosswalks, and the rejection report. |
| `pnpm content:build` | Offline: validates and writes `.generated/content/` (manifest plus content-addressed chunks). |
| `pnpm content:fixture:build` | Writes `.generated/fixture-content/` with `manifest.json` and content-addressed chunks. |
| `pnpm content:fixture:validate` | Validates the test-only fixture family without writing output. |

All commands after install are offline except `pnpm data:fetch`. Validation, tests, the production build, and size checks do not need the snapshot cache.

## Package boundaries

Dependencies point inward:

```text
@pokeworld/web (apps/web)
  -> @pokeworld/adapters
  -> @pokeworld/application
  -> @pokeworld/core

@pokeworld/content-pipeline (authoring side)
  -> @pokeworld/core
```

- `@pokeworld/core` — headless domain: content records (base tables, moves, abilities, species, and forms), the code-owned handler registry, manifest schema, content loader, validation report types, content-addressing primitives. It may import only `zod`; it has no Phaser, DOM, IndexedDB, Node, or network access.
- `@pokeworld/application` — headless orchestration: opens content by loading boot chunks and exposing typed lookups (types, type chart, natures, battle rules, moves, abilities, species, and forms). Also environment-free.
- `@pokeworld/adapters` — environment-facing adapters. The M0 root entry (and `@pokeworld/adapters/node`) stays Node-oriented for tooling and tests; `@pokeworld/adapters/browser` is the browser-safe entry (browser chunk source, audio service and Web Audio backend) and must be the import `apps/web` uses; `@pokeworld/adapters/audio` exposes the headless-testable audio service seam. The asset manifest, local placeholder pack and audio contract are documented in `content/assets/README.md`.
- `@pokeworld/content-pipeline` — the authoring/build side: snapshot fetch and lock verification, canonical import, rejection reporting, overrides, design merge, validation, and bundle emission.
- `apps/web` — the minimal production shell. It builds through Vite but renders no game screen.

`pnpm arch:check` enforces the package dependency direction, forbids cross-package relative imports, and rejects external imports/globals in the headless layers.

## Content pipeline seam

See [docs/content-pipeline.md](docs/content-pipeline.md) for the upstream lock and cache, every content family and its record shape, the move/ability/item handler contract, scope filtering and the rejection report, the canonical → override → design layering, the generated-output boundary, the boot/lazy chunk map, the typed loader lookups, the stable validation codes, and the test-only fixture and quest-fixture contracts.

Production content lives under `content/pokemon/`: `upstream.lock.json`, generated `canonical/` and `crosswalk/` files, generated `rejection-report.json`, hand-authored `overrides/`, and hand-authored `design/`. Canonical data is generated and never hand-edited. The fixture under `packages/content-pipeline/fixtures/fixture-family/` is **not admitted game content** and is not read by production commands.

The quest/dialogue family lives separately under `content/quests/` and is **fixtures only in M0**: only the version file is committed. The #42 worked fixtures and the synthetic validation corpus under `packages/content-pipeline/fixtures/quests/` are test-only and are not read by production commands.

## Validation gate

`pnpm validate` prints one structured JSON report: `ok`, `scope: "production"`, `issues`, `counts`, and (when the plan is valid) `contentVersion`. Every failure carries a stable `code`, severity, content `location`, and `expected`/`actual` values; warnings are reserved for non-blocking authoring notes. The report's counts cover the full accepted contract: 1,025 species, 1,143 forms (1,025 / 58 / 41 / 19), 99 variant flags, 94 unique species, four per-save alternatives, six dual-route unique species, the classification counts (71 Legendary, 23 Mythical, 11 Ultra Beast, 20 non-Legendary Paradox, 2 Legendary-and-Paradox, 900 ordinary, 19 Baby), 778 moves, 295 abilities, 600 items (204 held / 198 obtainable / 23 balls / 277 TMs / 46 evolution / 13 form-change / 21 mints), 522 evolution outcomes, 25 natures, the 18×18 type chart, 487 wild entries, 34 wild forms (26 regional + 8 persistent), 833 zone appearances, 8 Glasshouse exhibits, 25 natural habitats, and the 312-species starter pool, plus learnset coverage (778 moves / 277 TMs / 766 reminder-covered / 12 machine-only).

## CI

PR CI runs from a frozen lockfile, then typechecks, runs the architecture check, validates, tests, builds the production output, and runs the deterministic size checks. Gate steps run with package fetching disabled; only the frozen install accesses the registry.
