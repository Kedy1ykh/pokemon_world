# M2 gate: commands, acceptance verification, and handoff

This note records the M2 gate wiring from #135 (M2-29) and the verification of
the M2 Systems complete contract from #49. The snapshot base is
`m2-rules-items` at `5ff3254` (2026-12-30), with M2-01 through M2-28 merged.
Re-run the commands below for the current branch status; the gates are
authoritative, not this note.

M2 delivers systems on the M0/M1 spine and adds no world content: Hearthplain
remains the only authored world content. Since M2-29, `pnpm validate` defaults
to the cumulative **M2 gate**, while `pnpm validate:m1-gate` stays pinned to
the checked-in M1 configuration (the 27-species `design/m1-gate.json` pin).
Since M3-01 (#156), `--m2-gate` reads the checked-in `design/m2-gate.json`
pin for the retained M2 content scope, the 312-species starter selection, the
M2-required asset scope, and the M2 slice acceptance plan, so the pinned M2
gate stays green as M3 changes the live content scope, asset requirements,
and acceptance manifest. `validate --m3-gate` is the explicit M3
content-complete mode; `pnpm validate` stays the M2 gate until the M3
close-out (#232) flips it. See
[content-pipeline.md](content-pipeline.md#m3-content-complete-gate-pinned-m2-gate-and-full-scope-reporting).
The no-slice-shortcut/no-M3-content audit is
[m2-audit.md](m2-audit.md); the retained M1 record is
[m1-gate.md](m1-gate.md).

## Gate commands

| Command | Role |
|---|---|
| `pnpm typecheck` | Strict TypeScript project-reference build across all layers. |
| `pnpm arch:check` | Package boundaries and headless-environment check. |
| `pnpm validate` | **Blocking** offline cumulative M2 gate; runs `validate --m2-gate`. This is the default package gate since M2-29. |
| `pnpm validate:m1-gate` | **Blocking** offline M1 gate, pinned to the checked-in M1 configuration (`validate --m1-gate`). |
| `pnpm validate:m2-gate` | Explicit alias of the cumulative M2 gate (`validate --m2-gate`). |
| `pnpm acquisition:plan` | Deterministic report of the slice single-save acquisition plan and its canonical hash; the gates enforce the plan. |
| `pnpm slice:coverage` | Deterministic report of derived slice coverage, pending roots, and handler staging; reads the M1 pin. |
| `pnpm coverage:handlers` | Deterministic report of the full in-scope handler set, declarations, implementations, gaps, and the 350-move / 14-ability declarative/inert behavior table. |
| `pnpm assets:coverage` | Deterministic whole-corpus asset coverage report: M2-required vs M3-pending forms, starters, and audio slots, plus missing/placeholder/fallback findings. |
| `pnpm test` | Full Vitest suite at the content, rules, save-service, adapter, acceptance, and UI seams. |
| `pnpm build` | Production web build (PWA manifest and service worker), content bundle build, downloadable static site, deterministic size checks, and the acceptance release scan. |
| `pnpm size:check` | Deterministic budgets (shell, boot content, maps, first-build audio) and the Phaser no-physics guard. |
| `pnpm smoke:slice` | Production-build Chromium slice journey; bridge-free and needs the built shell/content. |
| `pnpm acceptance:headless` | Headless bootstrap→completion pilot on one save through the real headless app, domain, and save code; executes the headless-layer U/S matrix checks and writes evidence under `.generated/acceptance/headless/`. |
| `pnpm acceptance:browser` | Chromium and Firefox offline browser lanes against the acceptance build; each lane downloads all content, disables the network, runs the slice plan and browser matrix checks, forces reloads/restarts, and writes evidence under `.generated/acceptance/browser/`. WebKit is informational only. |
| `pnpm acceptance:scan` / `pnpm acceptance:verify` | Release-build marker scan (run by `pnpm build`) and the acceptance-build bridge presence check. |

The lower-level CLI `validate` without a gate flag remains a non-blocking
report for authoring and the two-mode negative tests. `--m1-gate` and
`--m2-gate` are mutually exclusive (`GATE-MODE-CONFLICT`).

### What the default M2 gate checks

`pnpm validate` runs the cumulative gate and reports one structured JSON
report. It retains the M0/M1 content contract and replaces the M1
configuration assertions one-for-one:

- **M0/M1 counts and contracts remain:** 1,025 species, 1,143 forms, 778 moves,
  295 abilities, 600 item rows, 522 evolution outcomes, 487 wild entries, 833
  appearances, 8 Glasshouse exhibits, 94 unique species, 25 natures, 18 types,
  the 312-species starter pool, and the retained Hearthplain slice roots (9
  maps, 2 quests, 35 slice wild entries, 41 slice items, 0 pending roots).
- **Starter selection:** the 27-species subset assertion becomes
  `M2-STARTER-SELECTION`, requiring `design/starters.json` selection `all`
  (312 records unchanged). The M1 gate keeps the 27-species pin.
- **Handlers:** the slice handler-staging rule becomes full in-scope handler
  completeness: 961 handlers — 428 move, 281 ability, and 252 item (204 held +
  23 ball + 25 battle-use) — all declared and implemented, with zero
  undeclared or unimplemented (`M2-HANDLER-UNDECLARED`,
  `M2-HANDLER-UNIMPLEMENTED`). The 350 declarative-effect moves and 14
  inert-in-singles abilities are explicit rows in the behavior table.
- **Extracted slice handler staging:** the M1 gate still enforces the original
  staging rule against the pinned M1 configuration; milestone labels remain
  historical metadata and the M2 gate does not relabel handlers.
- **Full form and evolution rules:** all 1,143 forms, 99 variant-flag forms
  (58 regional + 41 persistent non-regional), 19 battle forms, 4 per-save
  alternatives, and 522 evolution outcomes are validated across the roster;
  the M1 gate keeps its derived slice counts as reporting.
- **Slice acquisition plan:** the M2 gate derives the single-save plan, checks
  it against the recorded plan and `planHash` preserved in the checked-in
  `design/m2-gate.json` pin, and fails on `ACQUISITION-PLAN-*`. Passing
  `--acceptance-manifest` checks an explicit manifest instead.
- **Asset and manifest coverage:** the M2-required form/starter/audio slots
  (including the 312-starter placeholder/fallback coverage) must be present;
  M3-pending gaps are reported but do not fail the M2 gate.

The M1 gate (`pnpm validate:m1-gate`) keeps the M0 content contract plus the
M1 slice roots and staging rule, with the slice starter selection and asset
scope read from the checked-in M1 pin.

## CI

The PR gate, [.github/workflows/ci.yml](../.github/workflows/ci.yml), stays
offline. Setup is the only network step: frozen-lockfile install and the
Playwright Chromium download. Gate steps run with package fetching disabled:
typecheck, architecture boundaries, `pnpm validate` (the cumulative M2 gate),
`pnpm validate:m1-gate` (the pinned M1 gate), slice coverage, the full test
suite, the production build (including the static build, size checks, and
acceptance release scan), deterministic size checks, and the production
Chromium slice smoke. The PR gate does not run the acceptance lanes.

The nightly gate, [.github/workflows/nightly.yml](../.github/workflows/nightly.yml),
runs on a schedule and on `workflow_dispatch` in three ordered jobs:
headless, then Chromium, then Firefox (`needs` chain). The browser jobs install
Playwright Chromium and Firefox separately in setup into the shared workspace
browser path, and upload the lane evidence (report, save artifacts, and failure
screenshot/trace when present) as GitHub artifacts. Each lane runs exactly
once with no automatic retry; a failed, skipped, timed-out, missing, or
invalid gating run fails the job. The Firefox job downloads the Chromium
evidence and uses the Chromium final save for the S11 cross-browser import.

## Final acceptance verification

| M2 contract | Verified by |
|---|---|
| **961 handlers** (428 move + 281 ability + 252 item: 204 held + 23 balls + 25 battle-use), 350 declarative moves, 14 inert abilities | `pnpm validate` M2 report counts (`handlersInScope`/`Declared`/`Implemented` 961, zero undeclared/unimplemented); `pnpm coverage:handlers`; `tests/handler-coverage.test.ts`, `tests/roster-behavior-table.test.ts`, the `tests/battle-*-m2-*.test.ts` handler suites, `tests/battle-handlers.test.ts`, and `tests/battle-item-handlers.test.ts`. |
| **600 items** (204 held, 198 obtainable, 23 balls, 277 TMs, 46 evolution items, 13 form-change items, 21 mints) | M2 report counts (`items` 600, `itemEconomyRows` 600 and the role counts); `tests/items.test.ts`, `tests/field-item-*.test.ts`, `tests/battle-bag-items.test.ts`, `tests/battle-item-m2-battle-use.test.ts`, and the item/starter limit tests. |
| **522 evolutions** | M2 report counts (`evolutionOutcomes` 522, `evolutionGraphEdges` 522); `tests/evolutions.test.ts`, `tests/evolution-content.test.ts`, `tests/evolution-context.test.ts`, `tests/evolution-controller.test.ts`, `tests/evolution-flow.test.ts`, `tests/evolution-full-coverage.test.ts`, and `tests/progression-evolution.test.ts`. |
| **99 / 19 / 4 forms** (99 variant-flag, 19 battle, 4 per-save alternatives; 1,143 total) | M2 report counts (`forms` 1,143, `variantFlags` 99, `battleForms` 19, `perSaveAlternatives` 4); `tests/forms.test.ts`, `tests/species-forms.test.ts`, `tests/form-change.test.ts`, `tests/battle-form-triggers-m2.test.ts`, and `tests/m2-final-gate.test.ts`. |
| **27 screens** and the full #26 interface/accessibility pass | `APP_SCREENS` and `UI_SCREEN_ART_KEYS` are both 27; the asset manifest requires all 27 `ui:screen-*` backdrops; the `tests/ui-*.test.tsx` suites, `tests/settings-availability.test.ts`, `tests/keyboard-input.test.ts`, `tests/control-bindings.test.ts`, and `tests/m2-final-gate.test.ts` cover the flows, remapping, focus, screen-reader semantics, and keyboard-only operation. |
| **Save v2 and pins** | `SAVE_SCHEMA_VERSION = 2`, the v2 snapshot schema with the `pins` section, and the pure 1→2 `SAVE_MIGRATIONS` step; immutable v1/v2 fixtures; `tests/save-*.test.ts`, `tests/save-pins*.test.ts`, `tests/save-migration-export.test.ts`, `tests/idb-save-service.test.ts`, and `tests/save-integrity-matrix.test.tsx`. |
| **PWA / offline** | `pnpm build` emits the production PWA manifest/service worker and the static build; `pnpm build:static`; `tests/pwa-manifest.test.ts`, `tests/offline-content-plan.test.ts`, `tests/offline-content-service.test.ts`, `tests/offline-content-version.test.ts`, `tests/static-build.test.ts`, `tests/ui-offline.test.tsx`, and the wiring check in `tests/m2-final-gate.test.ts`; the Chromium and Firefox acceptance lanes download all content, disable the network, reload/restart, and require no successful external request. |
| **U1–U21 and S1–S16 matrices** | `UNIQUE_SLOT_MATRIX_ROW_IDS` (21 rows) and `SAVE_INTEGRITY_MATRIX_ROW_IDS` (16 rows); `tests/unique-slot-matrix.test.ts` and `tests/save-integrity-matrix.test.tsx` execute every slice-applicable row/subcase and cover pending rows' mechanics with fixtures; both acceptance pilots assert the exact content-derived `pending-content` sets. |
| **Three acceptance layers green on slice content** | Layer 1: the blocking slice acquisition plan in `pnpm validate` and `acceptance/manifest.json`. Layer 2: `pnpm acceptance:headless` on one save with forced save/load boundaries and headless matrix checks. Layer 3: `pnpm acceptance:browser` Chromium then Firefox offline on the slice plan with real IndexedDB/service worker. Evidence is written under `.generated/acceptance/` (ignored build output); the recorded local runs on 2026-12-30 passed all three, shared plan hash `sha256-002745dca29a8c4cd09ca8bf91d2fc6f9cd0bd28adf40979e15bf6f6b809b882`, content version `sha256-6f45ea2eea674478634a93b07e4566e0872188fdfecebfb3c104c930c77ea672`. `tests/m2-final-gate.test.ts` verifies the acceptance scripts and PR/nightly lane wiring. The separate production smoke (`pnpm smoke:slice`) is the bridge-free PR gate. |
| **Full 312-species starter pool** | M2 report counts (`starterPool` 312, selection `all`); M1 pin still 27 species; `pnpm assets:coverage` reports 312 M2-required starter records with 0 pending; `tests/starter-selection.test.ts`, `tests/starters-limits.test.ts`, `tests/save-starter.test.ts`, and `tests/asset-coverage.test.ts` cover the roll, validation, and placeholder fallback. |
| **Follower** | `tests/follower.test.ts` and `tests/follower-scene.test.tsx` cover the #27 party-lead derivation, trailing/reappear behavior, form sprite/fallback, no save field, and presentation-only boundary; the runtime integration is described in [architecture.md](architecture.md). |
| **Manifest coverage** | `pnpm assets:coverage` reports 3,463 runtime entries (894 final + 2,569 placeholders), 0 missing M2-required art or audio slots, 371 M2-required forms and 312 M2-required starters; `tests/asset-coverage.test.ts`, `tests/asset-manifest.test.ts`, `tests/m2-art-pack.test.ts`, and the report assertion in `tests/m2-final-gate.test.ts` cover the report, fallback/placeholder policy, and art pack. |
| **No slice-only shortcut or M3 content** | [m2-audit.md](m2-audit.md) audits the save shape, content, input/acceptance boundary, UI path, offline behavior, and test seams. |

The automated gate summary is in `tests/m2-final-gate.test.ts`: the content
counts and both validation gates, manifest coverage, the 27 screens, save v2
player pins, both matrix row sets, follower exports, PWA/offline wiring, and
the PR/nightly CI lane wiring.

## M2 effort and gate status

- **Effort:** the accepted M2 effort remains **46 pw (35–62)** from #45 and
  #49, retained without re-baseline. The follower is inside that envelope; the
  art/audio rows remain provisional after the #10/#21 AI amendments. The
  first calibration checkpoint (#87) re-baselined only the M3
  content-authoring row.
- **Gates:** `pnpm validate` (cumulative M2 gate) and `pnpm validate:m1-gate`
  (pinned M1 gate) pass with zero issues; the M0/M1 count and schema
  contracts remain; `pnpm test`, `pnpm build` (including size checks and the
  acceptance release scan), and `pnpm smoke:slice` are the PR gate; the
  three acceptance layers pass on slice content and the nightly workflow is
  wired as above.
- **Final gate run status (snapshot base, 2026-12-30):** `pnpm typecheck`
  passed; `pnpm arch:check` passed; both validation gates passed with zero
  issues; `pnpm test` passed 172 files / 2,598 tests; `pnpm build` (web, PWA,
  content, static site, size checks, and acceptance release scan) and
  `pnpm size:check` passed; `pnpm smoke:slice` passed in about 211 s;
  `pnpm acceptance:headless` passed 110/110 checks; `pnpm acceptance:browser`
  passed Chromium (109/109 checks, about 361 s) and Firefox (110/110 checks,
  about 301 s) with zero offline external requests and an identical S11
  cross-browser save. The acceptance evidence is ignored build output under
  `.generated/acceptance/`.
- **M2 is complete.** M3 and M4 are separate milestone records and are **not
  authorized** by this record.

## M3 handoff

M3 authors the remaining world content and the 93 Legendary/Mythical quest
handlers on the M2 contract. It does not need generic rule, item, form,
starter, interface, offline, save, or acceptance system work:

1. **Rules and handlers.** All 961 in-scope handlers, 600 item rows, 522
   evolutions, 99 variant-flag / 19 battle / 4 alternative forms, 25 natures,
   three AI tiers, and the 312-species starter pool are live. Add the 93 quest
   handlers through the code-owned handler contract (declared scope and
   allowed writes) and cover every closed condition/effect/reward/flag kind
   with fixtures, without adding a content-specific branch to the engine.
2. **Save and IDs.** Schema v2 (full canonical save + up to ten per-save pins,
   pure v1→v2 migration, immutable v1/v2 fixtures) is canonical. Keep the
   stable content IDs; later milestones add content, not a migration, unless
   an ID is removed or renamed. The 94-slot unique ledger, quests/flags,
   starter roll, badges/league facts, and completion marks stay unchanged.
3. **Content.** M2 added no zones, sub-areas, maps, wild entries, quests, side
   content, trainers, gyms, or other world content. M3 authors the remaining
   zones, maps, wild entries, quests, shops, field tasks, cast, dialogue,
   species/forms, and assets through the same canonical → override → design
   families, map compiler, quest schema, and asset/audio manifests. Test
   fixtures stay test-only. The Hearthplain slice roots remain in
   `design/slice.json`; add new roots only as configured scope.
4. **Assets.** `design/starters.json` stays on the full pool and
   `design/m1-gate.json` keeps the 27-species pin. Replace the 2,565 derived
   starter placeholders and the 772 M3-pending forms slot by slot; the
   whole-corpus `pnpm assets:coverage` report tracks the remainder, and
   M2-required gaps still fail `pnpm validate`.
5. **Acceptance.** The planner, U/slot matrix, and S/save-integrity matrix are
   parameterized by content scope and green on the slice with exact
   `pending-content` sets. M3 extends the target set to the full 1,025
   species / 99 flags / 94 quests and updates `acceptance/manifest.json`
   (plan, hash, content version) as a reviewable change; it also supplies the
   first-hour tutorial prompt content and completion acknowledgements/credits
   content. The full matrix and cross-browser migration runs are the M3 gate;
   WebKit stays informational.
6. **Offline and delivery.** The PWA, service worker, Download All Content,
   and downloadable static build are proven on slice content. M3 supplies the
   content the offline pack carries; M4 measures the full offline-media
   ceiling, packages/validates the release installable PWA and static ZIP, and
   runs the final browser matrix and release checks.
7. **Gates and CI.** `pnpm validate` is the cumulative M2 gate and
   `pnpm validate:m1-gate` stays pinned; the PR gate stays offline and the
   nightly workflow runs headless then Chromium then Firefox with evidence
   artifacts and no automatic retry. M3/M4 remain separate milestone records.
