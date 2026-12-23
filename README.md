# PokéWorld

PokéWorld is a fan-made, offline-capable Pokémon game project. The repository currently contains the blueprint/research notes and the **M0-01 walking skeleton**: the pinned toolchain, package boundaries, an architecture check, the test-only content-pipeline seam, deterministic content addressing, a minimal production shell, and the offline PR gate.

M0-01 adds no player-facing content, game rules, maps, quests, saves, art, or audio.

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
| Tiled | 1.12.2 (external editor; no maps in M0-01) |

Phaser, React, Tiled, and the rest of the accepted stack are pinned as the baseline. No Phaser scene, screen, or game rule is built in M0-01.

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
| `pnpm validate` | Validates the test-only fixture family through the content pipeline. |
| `pnpm test` | Vitest suite at the pipeline and loader seams. |
| `pnpm build` | Builds the minimal production shell, builds the fixture bundle, and checks size budgets. |
| `pnpm size:check` | Deterministic gzip size checks for the app shell (≤ 600 KB) and boot content (≤ 1 MB). |
| `pnpm content:fixture:build` | Writes `.generated/fixture-content/` with `manifest.json` and content-addressed chunks. |
| `pnpm content:fixture:validate` | Same validation as `pnpm validate`, without writing output. |

All commands after install are offline. No content-pipeline command performs network access in M0-01. M0-02 will add the single upstream fetch command, `pnpm data:fetch`.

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

- `@pokeworld/core` — headless domain: content records, manifest schema, content loader, validation report types, content-addressing primitives. It may import only `zod`; it has no Phaser, DOM, IndexedDB, Node, or network access.
- `@pokeworld/application` — headless orchestration: opens content by loading boot chunks and exposing typed lookups. Also environment-free.
- `@pokeworld/adapters` — environment-facing adapters such as chunk sources (in-memory and directory-backed).
- `@pokeworld/content-pipeline` — the authoring/build side: snapshot lock verification, canonical import, overrides, design merge, validation, and bundle emission.
- `apps/web` — the minimal production shell. It builds through Vite but renders no game screen.

`pnpm arch:check` enforces the package dependency direction, forbids cross-package relative imports, and rejects external imports/globals in the headless layers.

## Content pipeline seam

See [docs/content-pipeline.md](docs/content-pipeline.md) for the canonical → override → design layering, the generated-output boundary, and the test-only fixture contract. The fixture under `packages/content-pipeline/fixtures/fixture-family/` is **not admitted game content**; M0-02 replaces it with the real pinned upstream import.

## CI

PR CI runs from a frozen lockfile, then typechecks, runs the architecture check, validates, tests, builds the production output, and runs the deterministic size checks. Gate steps run with package fetching disabled; only the frozen install accesses the registry.
