# PokéWorld

PokéWorld is a fan-made, offline-capable Pokémon game project. The repository
contains the blueprint/research notes and the completed **M0 Foundation** data
spine (1,025 species, 1,143 forms, 778 moves, 295 abilities, 600 items,
522 evolution outcomes, the 15-zone encounter data, the 312-species starter
pool, and the offline content pipeline), the completed **M1 Hearthplain
vertical slice**: the first production-playable game on that spine, and the
completed **M2 Systems complete** milestone: the full ruleset, interface,
offline delivery, and acceptance program on the same slice content.

The slice uses the same canonical → override → design content layers, the same
stable IDs, the same code-owned handler contract, and the same full save schema
as later milestones. Slice scope is configuration and authored content, never
a second content source or a slice-only save format. See
[docs/m2-gate.md](docs/m2-gate.md) for the current gate status and
[docs/m2-audit.md](docs/m2-audit.md) for the no-slice-shortcut/no-M3-content
audit; the M1 gate record remains in [docs/m1-gate.md](docs/m1-gate.md).
M2 is complete; M3 is in progress under its published spec, and M4 remains a
separate milestone record.

The Hearthplain slice content is unchanged from the final M1 state:
`pnpm slice:coverage` reports zero pending
roots: two quests (Orris and Diancie), nine map sources, the 35 Hearthplain
wild entries, the pinned 27-species M1 starter subset (the live selection is
the full 312-species pool), 41 slice items, and 231 slice-reachable handlers
(122 move / 68 ability / 41 item), all declared `M1` and implemented.

The first-build audio pack (#86), the slice art pack (#85), the M2 art pack
(#125), the M3 zone environment pack (#159), the M3 human sprite pack (#160),
the M3 full cry corpus (#164), the M3-07 follower and item-icon corpus
(#162), the M3 form battle/dex pack (#161), and the M3 audio catalogue
(#163) are complete and wired into the runtime. The authored manifest has
11,129 final entries and 51 placeholders: the 48 documented overworld
fallbacks (the 47 PMD SpriteCollab species gaps, including Trumbeak, plus
`gimmighoul-roaming`) and the three `placeholder:` terminals. All per-form
slots are now authored, so the pipeline derives no starter placeholders and
the runtime `assets` family holds 11,180 entries. The M2 pack adds the seven
remaining #29 battle backdrops (eight total
with the shared grassland backdrop) and 27 T0 screen backdrops for the full
interface; the M3 pack adds the 13 zone environment sets (tileset, props and
buildings for Glimmerwood, Mirewood Basin and the 11 wave-2 zones, covering
their accepted sub-areas and service interiors) and 86 human sprites for the
30 supporting cast, 13 battle-cast characters, 12 ordinary trainer classes and
core cast (including the Wren and field-lead trainer sprites). M3-07 adds the
full follower overworld corpus (893 new PMD Idle sheets, 117 admitted-alternate
base-species aliases, and the 47 documented placeholders) and 600 per-item item
icons (298 PokeAPI sprites, 23 reused AI-generated balls, and 279 original
AI-generated T0 icons); the legacy `ui:item-icons` sheet remains for the M2
pin. M3-06 adds the six battle/dex/variant slots for the remaining 1,057
forms: 1,143 shared static battle/dex sprites, 1,143 back, 1,143 shiny-front
and 1,143 shiny-back sprites, 1,142 animated GIFs on 96×96 canvases, and
Xerneas' final static animated alias. The M3 audio catalogue adds the 19
remaining loops (13 zone field cues, 3 battle cues, Harborline, the shared
facility, and credits), the single completion fanfare, and the pinned 24-cue
SFX set (40 SFX total); the victory/acquisition stingers are not re-authored.
The M3 full cry corpus adds final TPC primary cries for all 1,143 canonical
forms and final synthesized fallbacks for all 1,143 forms, preserving the 86
slice entries and files. Every entry records provenance
and AI disclosure. The final pack
includes AI-generated T0 art, music, stingers, signature SFX and 1,143
synthesized cry fallbacks; T1 battle sprites with animated/back/shiny variants;
TPC primary cries for all 1,143 canonical forms from 1,142 unique vendored
files; two CC0 ambience beds; and the OFL font. AI authorship is disclosed in the
manifest and generated credits (see
[`content/assets/licenses/README.md`](content/assets/licenses/README.md)).
The first-build audio technical verification record is
[`docs/audio-verification.md`](docs/audio-verification.md); the M3 audio
catalogue verification record is
[`docs/m3-audio-verification.md`](docs/m3-audio-verification.md); the M3
full cry corpus verification record is
[`docs/m3-cry-corpus-verification.md`](docs/m3-cry-corpus-verification.md).
The M2 gate, the production Chromium smoke, the headless acceptance pilot, and
the Chromium + Firefox offline browser pilot are green on the slice content.
The runtime
uses battle/dex, back and animated front sprites (the animated fronts are
normalized to 96x96 canvases), the habitat/zone-selected #29 backdrop, the
per-screen T0 interface art, ball and badge art, the T0
environment tileset/props/buildings, the T0 player/NPC and T2 PMD overworld
art, the T0 item-icon sheet and the OFL font, and five clean T0 runtime
components derived from the chrome/battle-UI design (the original labelled
atlases remain reference art). T1 shiny slots ship as validated fallback
assets, but M2 has no shiny source and does not select them. The
authoring-velocity checkpoint (#87) is recorded in
[docs/m1-authoring-velocity.md](docs/m1-authoring-velocity.md); the M1 and M2
gates are complete.

## The slice at a glance

- **New game and saves.** Three independent save slots; a starter-pending save
  with six distinct rolled candidates from the full fixed 312-species starter
  pool; rolled ability, nature, and gender; starter
  selection with evolution preview; Archivist handoff; the rival's separately
  rolled starter; the full save snapshot schema **v2** with up to ten per-save
  map pins, a pure v1→v2 migration, active plus three recovery snapshots,
  checksum, export/import, and recovery.
- **Hearthplain.** Four sub-areas (Starter Town, Millrace Run, Quarry Stair,
  Old Barrow), three visible lairs with only Quarry Stair's Heart-Cut entered,
  the 35 Hearthplain primary wild entries as visible spawns, service interiors,
  waypoints/fog/fast travel, the Hearthmark field-healing point, healing, and
  the T1 Starter Town shop.
- **Loop.** A visible wild encounter → complete single battle → capture →
  level-up → at least one evolution, with the full Generation IX single-battle
  ruleset and all 961 in-scope handlers (428 move, 281 ability, 252 item:
  204 held + 23 balls + 25 battle-use), all 522 evolutions, 99 variant-flag /
  19 battle / 4 per-save-alternative forms, seeded transcripts, AI tiers, and
  the accepted battle presentation.
- **Slice proofs.** Orris's two-beat seed-crate Request; Marlow's Normal gym;
  Diancie's four-beat mythical quest with the unique-slot invariant and
  retryable retreat; the Millrace Run bike/dash field task; the journal and the
  last-100 message log.
- **Presentation and audio.** All 27 screens and overlays over one Phaser
  canvas, the full Settings sections (Controls, Audio, Accessibility, Battle,
  Offline), keyboard/mouse remapping, text scaling/speed/auto-advance, reduced
  motion, stronger hints, tutorial callouts, DOM screen-reader semantics, the
  follower, the full Pokédex, credits/certificate, Download All Content, the
  installable PWA and downloadable static build. The asset manifest has
  fallback chains, generated credits, and whole-corpus coverage; the
  first-build audio playback contract remains (five loops, victory and
  acquisition stingers, 16 signature one-shots, two ambience beds, and cries
  with fallback). The full cry corpus is delivered: every canonical form has a
  final TPC primary slot where PokeAPI/cries supplies the file and a synthesized
  fallback, with `cherrim-sunshine` sharing the species-default `421.ogg`.
- **Out of M2.** The other zones and quests, Wren's rival battles, the main
  quest, the 93 Legendary/Mythical quest handlers, the first-hour tutorial
  prompt content, completion/credits content, the full 1,025-species /
  99-flag / 94-quest acceptance plan and matrices, the full art/audio/icon
  corpora, and M4's release packaging and measurements remain M3/M4 scope.

## Toolchain

Pin the accepted stack from issue #23:

| Tool | Version |
|---|---|
| Node | 22.23.1 pinned in `.nvmrc`; `engines` accepts `>=22.12 <23` |
| pnpm | 12.30.1 (`packageManager`, `engines`) |
| TypeScript | 7.1.2 (strict) |
| Vite | 8.4.4 |
| Vitest | 5.1.2 |
| Playwright | 1.66.1 (production Chromium slice smoke and Chromium/Firefox browser acceptance pilot) |
| Zod | 4.6.7 |
| Phaser | 4.3.0 (no-physics core entry + used factories; ADR-0002) |
| React / ReactDOM | 19.3.1 |
| Tiled | 1.12.2 (authored map sources; compiled at build time) |

```bash
corepack enable
corepack prepare pnpm@12.30.1 --activate
pnpm install --frozen-lockfile
```

`corepack` is the documented bootstrap path; the pinned toolchain also
requires the matching Playwright Chromium browser before the smoke runs.

## Commands

| Command | What it does |
|---|---|
| `pnpm typecheck` | Strict TypeScript project-reference build across all layers. |
| `pnpm arch:check` | Automated inward-dependency and headless-environment check. |
| `pnpm validate` | Offline blocking **cumulative M2 gate** (the default): retained M0/M1 contracts and slice roots, full-pool starter selection, the complete 961-handler in-scope contract, the full-roster form/evolution rules, and the content-derived slice acquisition plan checked against the recorded plan preserved in the checked-in `design/m2-gate.json` pin. |
| `pnpm validate:m1-gate` | The pinned **M1 gate**, kept on the checked-in 27-species M1 configuration and the original M1 handler-staging rule. |
| `pnpm validate:m2-gate` | The explicit alias of the default cumulative M2 gate. |
| `pnpm validate:m3-gate` | The explicit cumulative **M3 gate**: the retained M2 contract against the checked-in `design/m2-gate.json` pin plus the accepted full-corpus M3 expectations in `design/m3-gate.json`. Missing M3 content is reported as `M3-GAP`; the default `pnpm validate` stays the M2 gate until the M3 close-out flips it. |
| `pnpm acquisition:plan` | Offline deterministic report of the slice single-save acquisition plan and its canonical hash. This is a report; the validation gates enforce the plan. |
| `pnpm acceptance:headless` | Runs the slice bootstrap→completion plan on one save through the real headless application, domain, and save code, executes the headless-layer matrix checks, and writes the evidence report and bootstrap/final save artifacts under `.generated/acceptance/headless/`. Fails on any failed, skipped, timed-out, or invalid run; 20-minute budget. |
| `pnpm acceptance:browser` | Runs the Chromium and Firefox offline browser lanes against the acceptance build (`--project chromium`, `firefox`, `webkit`, or `all`; WebKit is informational). Each lane starts from a clean profile, completes the real Download All Content action, disables the network, runs the slice plan and browser matrix checks through the real app/IndexedDB/service worker, and forces page reloads and browser-context restarts. The Chromium export and Firefox import prove S11 cross-browser transfer, and every lane writes reports plus save/failure artifacts under `.generated/acceptance/browser/`. Fails on any failed, skipped, timed-out, or invalid gating run; 30-minute target per gating lane and no automatic retry. |
| `pnpm slice:coverage` | Offline deterministic report of the derived slice coverage, pending roots, and handler staging/implementation status. The M1 starter selection comes from the checked-in `design/m1-gate.json` pin. This is a report, not the blocking gate. |
| `pnpm coverage:handlers` | Offline deterministic report of the full in-scope handler set (moves, abilities, held items, balls, battle-use items), declarations, implementations, gaps, and the 350-move / 14-ability declarative/inert behavior table. This is a report, not the blocking gate. |
| `pnpm assets:coverage` | Offline deterministic whole-corpus asset coverage report: M2-required vs M3-pending classification for every form, starter and audio slot, plus missing, placeholder and fallback findings. This is a report, not the blocking gate. |
| `pnpm m3:coverage` | Offline deterministic M3 content report: accepted full-corpus expectations, actual counts, and M3 gaps, without the retained gate checks. |
| `pnpm validate --content-dir <dir>` | Validates a copied or mutated content tree with the cumulative M2 gate, used by negative fixtures. |
| `pnpm test` | Vitest suite at the pipeline, headless-rule, save-service, adapter, and UI seams. |
| `pnpm build` | Builds the production web shell (PWA manifest and service worker), builds the production content bundle, assembles the downloadable static site, runs the deterministic size checks, and runs the acceptance release scan. |
| `pnpm build:acceptance` | Builds the acceptance web shell into `apps/web/dist-acceptance`: the same app plus the acceptance bridge, deterministic session streams, and fault-injecting save port. Never used for release artifacts. |
| `pnpm build:static` | Assembles the downloadable static build at `.generated/static`: the production shell plus `.generated/content` under `content/`. The output is deterministic and servable by any static file server without the dev or preview server. |
| `pnpm static:serve` | Serves `.generated/static` on `http://127.0.0.1:4174/` with a plain Node static server, for manual offline verification. |
| `pnpm size:check` | Deterministic budgets: app shell ≤ 600 KB gzip (614,400 bytes), boot content ≤ 1 MB gzip, each runtime map chunk ≤ 1 MB gzip, first-build audio ≤ 20 MB raw over the frozen M1/M2 package, and the Phaser no-physics guard (`SIZE-PHASER-PHYSICS`). The expanded audio corpus is reported separately as `full-audio` without a ceiling (the full offline-media ceiling is an M4 measurement). |
| `pnpm acceptance:scan` | Release-build assertion: scans the production shell and static build for acceptance bridge/fault-injection markers and fails if any are present. `pnpm build` runs it automatically. |
| `pnpm acceptance:verify` | Scans `apps/web/dist-acceptance` and fails unless the acceptance bridge is present. |
| `pnpm smoke:slice` | Production-build Chromium slice journey. It needs a prior production build and starts/cleans up its own local preview server, using the real app, IndexedDB, and content. CI installs bundled Chromium in setup; on a machine without it, the journey falls back to system Chrome (`PW_CHANNEL=chrome`). See [apps/web/e2e/README.md](apps/web/e2e/README.md). |
| `pnpm data:fetch` | The **only** network command: downloads the locked PokeAPI/Showdown files into `.cache/upstream/` and verifies every SHA-256. |
| `pnpm data:import` | Offline: verifies the snapshot cache against the lock and writes canonical families, crosswalks, and the rejection report. |
| `pnpm content:build` | Offline: validates and writes `.generated/content/` (manifest, content-addressed chunks, copied assets, generated credits). |
| `pnpm content:fixture:build` | Writes `.generated/fixture-content/` with `manifest.json` and content-addressed chunks. |
| `pnpm content:fixture:validate` | Validates the test-only fixture family without writing output. |

All commands after install are offline except `pnpm data:fetch`. Validation,
tests, the production build, and the size checks do not need the snapshot
cache. The smoke serves the built shell and `.generated/content` locally using
real IndexedDB and content; it does not use a test-only save or acceptance
bridge.

## Offline play and the PWA

The production shell is an installable PWA: it ships a Web App Manifest and a
service worker that precaches the app shell. On `/content/` requests the worker
prefers the network and falls back to the active versioned offline pack, so an
online refresh never overwrites a complete pack. The service worker updates on
the next restart rather than taking over an open game.

The **Offline** section in Settings and the **Download All Content** screen
download the complete Offline pack for the current content scope: the manifest,
every content-addressed chunk, and every local asset file. The download is
staged and verified (manifest version and chunk hashes) before it replaces the
current pack. Each version has its own cache and a small meta pointer chooses
the active one; the pointer moves only after the new pack is complete, so a
failed update leaves the previous pack usable. The cached content version is
shown in the same panel, so a content update reports that new content is
available until Download All Content is run again. Updating or clearing the
offline pack only touches Cache Storage; it never opens the save database. The
Offline section also reports when the app shell is not yet ready for offline
boot.

`pnpm build:static` (also part of `pnpm build`) assembles the downloadable
static build at `.generated/static` with the shell and the content bundle under
`content/`. `pnpm static:serve` serves that directory with a plain Node static
server, proving the output needs neither the Vite dev server nor the preview
server. The offline pack plan and update state are headless core logic, the
cache writer is a browser adapter, and the static build is covered by
deterministic build and static-server tests. The Chromium + Firefox offline
acceptance pilot (`pnpm acceptance:browser`) runs the slice plan and browser
save checks against that offline-delivery mechanism.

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

- `@pokeworld/core` — headless domain: content records and the code-owned
  handler registry, the battle engine, capture, EXP/level-up/move learning,
  evolution, encounters, shop/economy, quests/dialogue, the world and
  map/save/asset schemas and pure rules, the canonical save snapshot (schema
  v2), and the acquisition-plan and acceptance-matrix derivations.
  It may import only `zod`; it has no Phaser, DOM, IndexedDB, Node, or network
  access.
- `@pokeworld/application` — headless orchestration: the one serializable
  application state tree, typed commands and pure handlers/selectors, the
  controller (battle entry/exit, map transitions, quests, autosave, new-game
  handoff), catalogs, and save content facts. Environment-free. Its
  acceptance-only bridge, bootstrap, deterministic seeds, and fault-injecting
  save port live behind the `@pokeworld/application/acceptance` subpath and
  are imported only by the acceptance build.
- `@pokeworld/adapters` — environment-facing adapters: Phaser overworld/battle
  scenes, React DOM overlays, the IndexedDB save service, the audio service,
  clock/random/id sources, and input. `@pokeworld/adapters/browser` is the
  browser-safe entry used by `apps/web`; `@pokeworld/adapters/node` and the
  package root stay Node-oriented for tooling and tests.
- `@pokeworld/content-pipeline` — the authoring/build side: snapshot fetch and
  lock verification, canonical import, overrides, design merge, maps, quests,
  assets/audio manifests, slice-coverage derivation, validation, and bundle
  emission.
- `apps/web` — the playable M2 shell. It composes the real catalogs, the real
  IndexedDB save service, and the real content bundle. There is no test-only
  acceptance bridge or `window` debug hook in the production build. The
  separate `--mode acceptance` build adds the bridge and manifest; see
  [docs/acceptance.md](docs/acceptance.md).

`pnpm arch:check` enforces the package dependency direction, forbids
cross-package relative imports, and rejects external imports/globals in the
headless layers.

## Save, content, and gate references

- [docs/architecture.md](docs/architecture.md) — package/state architecture, the
  canonical save schema and recovery model, the M2 handler/interface/offline
  contracts, test seams, and the M3 handoff.
- [docs/content-pipeline.md](docs/content-pipeline.md) — layers, production
  layout, maps, the quest corpus, asset/audio manifests, derived slice coverage,
  and stable validation codes.
- [docs/m1-gate.md](docs/m1-gate.md) — the M1 gate commands, CI steps, the #45
  §2 exit-criteria assessment, and the prerequisite status.
- [docs/m2-gate.md](docs/m2-gate.md) — the M2 gate commands, the full M2
  acceptance verification, the M2 effort record, and the M3 handoff.
- [docs/m1-authoring-velocity.md](docs/m1-authoring-velocity.md) — the M1
  content-authoring hours, measurement method, first calibration checkpoint,
  and M3 re-baseline.
- [docs/m1-audit.md](docs/m1-audit.md) — the no-slice-shortcut audit.
- [docs/m2-audit.md](docs/m2-audit.md) — the M2 no-slice-shortcut and
  no-M3-content audit.
- [docs/acceptance.md](docs/acceptance.md) — the M2-23 acceptance build
  separation, bridge surface, bootstrap loadout, save-port faults, and pinned
  acceptance manifest.
- [docs/adr/](docs/adr/) — accepted architecture decisions (learnset
  resolution, the Phaser no-physics build, and the Phaser scene-ready guard).

## CI

PR CI (`.github/workflows/ci.yml`) installs the pinned toolchain from the
frozen lockfile and installs the Playwright Chromium browser in setup only.
Gate steps then run with package fetching disabled: typecheck, architecture
boundaries, the cumulative M2 validation (`pnpm validate`), the pinned M1
validation (`pnpm validate:m1-gate`), slice coverage, the full test suite, the
production build (including the static build, size checks, and acceptance
release scan), deterministic size checks, and the production Chromium slice
smoke. Package fetching and the browser download are the only network steps;
the PR gate does not run the acceptance lanes.

Nightly CI (`.github/workflows/nightly.yml`) runs the three acceptance layers
in order: the headless pilot (`pnpm acceptance:headless`), then the Chromium
browser lane, then the Firefox browser lane. The browser jobs install
Playwright Chromium and Firefox separately in setup, upload their evidence as
artifacts, and run each lane exactly once with no automatic retry; the Firefox
lane downloads the Chromium final save for the S11 cross-browser import.
Both gates are recorded in [docs/m2-gate.md](docs/m2-gate.md).

The accepted M1 exit criteria and their assessment remain in
[docs/m1-gate.md](docs/m1-gate.md); the authoring-velocity checkpoint (#87) is
recorded in [docs/m1-authoring-velocity.md](docs/m1-authoring-velocity.md).
