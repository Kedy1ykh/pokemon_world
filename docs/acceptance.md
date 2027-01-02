# Acceptance build, bridge, and manifest (M2-23)

This note describes the acceptance-only runtime boundary. The acquisition
planner, U/S matrices, and headless/browser pilots are separate M2 tickets;
they build on the contract recorded here.

## Build separation

The acceptance bridge, its deterministic seed plumbing, and the
fault-injecting save port are never part of the production build graph.

- `pnpm build:web` / `pnpm build` run the normal Vite production mode into
  `apps/web/dist`. The Vite config resolves the composition seam
  (`apps/web/src/acceptance/runtime.ts`) to
  `apps/web/src/acceptance/runtime-disabled.ts`, a module whose
  `createAcceptanceRuntime()` returns `null`. The production bundle therefore
  contains no bridge global, no deterministic streams, and no fault-injecting
  save port.
- `pnpm build:acceptance` runs `vite build --mode acceptance` into
  `apps/web/dist-acceptance`. That mode resolves the real runtime and injects
  the checked-in `acceptance/manifest.json` through the build-time
  `virtual:pokeworld-acceptance-manifest` module.
- `pnpm acceptance:scan` is the release-build assertion. It scans
  `apps/web/dist` and `.generated/static` for acceptance-only markers
  and fails with `ACCEPTANCE-RELEASE-MARKER` if any are present. `pnpm build`
  runs this scan after the production build, static assembly, and size checks,
  so the offline PR gate cannot ship a bridge by accident.
- `pnpm acceptance:verify` runs the same scan with `--expect present` against
  `apps/web/dist-acceptance`, proving an acceptance build actually exposes the
  bridge before a browser pilot uses it.

The production Chromium smoke (`pnpm smoke:slice`) is unchanged and remains
bridge-free: it runs against `apps/web/dist`, not the acceptance build.

## Bridge surface

The acceptance runtime installs one read-only global,
`window.__POKEWORLD_ACCEPTANCE_BRIDGE__`, with this semantic surface:

- `manifest` and `phase` (`bootstrap` or `completion`);
- `seedSession(seed)` resets the deterministic starter/battle RNG stream and
  the deterministic id stream. A fresh bridge starts from the manifest's
  `bootstrap` lane seed, and `beginCompletion(seed?)` defaults to the
  `completion` lane seed. Seeds are never written to a save; the save stores
  the rolled values only;
- `dispatch(command)` accepts a production `AppCommand`. Internal
  orchestration commands (`internal.*`) are refused, so the bridge exposes no
  general state setter;
- `getState()` and `currentSnapshot()` return read-only deep copies for
  assertions;
- `bootstrapLoadout(request?)` applies and commits the bootstrap checkpoint;
- `armSaveBarrier(label?)`, `waitForSaveBarrier()`, `releaseSaveBarrier()`,
  and `setSaveWriteFailure(reason | null)` control the acceptance save port.
- `readSlot(slotId)`, `flushAutosave()`, and `commitAutosave(trigger)` let the
  browser pilot inspect the real save service and exercise every accepted
  autosave trigger through the production controller. They do not add a
  state setter.
- `exportSaveFile(slotId, { raw? })` and `importSaveFile(slotId, text)` are
  the S11/S16 save-transfer hooks. They serialize a production export (or
  raw recovery data) and validate, migrate, and import a save file through
  the production save service.

The same headless implementation is exported from
`@pokeworld/application/acceptance` (`createAcceptanceBridge`,
`createAcceptanceSavePort`, `createSeededRandomSource`,
`createDeterministicIdGenerator`, `bootstrapAccessFromWorld`, and
`validateAcceptanceManifest`) so the headless pilot can consume the same
contract without a browser.

The acceptance build also exposes the browser scenario driver as
`window.__POKEWORLD_ACCEPTANCE_PILOT__`. It receives the app's already-loaded
content and the bridge, and drives the shared acquisition plan only through the
bridge's semantic commands and production save path; it has no general state
setter and is absent from the release build, like the bridge.

## Bootstrap loadout

The bootstrap loadout is the sole explicit state-preparation path. It only
accepts a save whose sole owned Pokémon is the committed starter, and it
changes only:

- the starter's level, experience, current HP, and a level-legal move set
  derived from the current form's learnset;
- the wallet and ordinary Bag stock;
- the content-derived field abilities and discovered waypoints.

It never changes caught/form/unique/quest/flag state, refuses per-save-limited
items, and is unavailable after the bridge enters the completion phase. The
resulting snapshot is validated with the production save invariants before it
is written through the production save service. No save field is added.

## Manifest

`acceptance/manifest.json` is the single checked-in source for:

- the four lane seeds (`bootstrap`, `completion`, `uniqueness`,
  `save-integrity`);
- `contentVersion`, `contentFormatVersion`, `saveSchemaVersion`, and
  `manifestVersion`;
- `plan`, the content-derived canonical full-corpus acquisition plan shared
  by the headless and browser pilots. It covers all 1,025 species, all 99
  persistent form flags, and all 94 Legendary/Mythical quests. Its starter is
  the first of the six candidates rolled from the manifest's `bootstrap`
  seed, so the pilot can execute it;
- `planHash`, the canonical hash of that plan. Both are recorded together and
  must match; `validateAcceptanceManifest` accepts `requirePlanHash: true`
  for the planner's blocking gate.

An add-on evolution outcome is never a separate plan step. The main
evolution step that triggers it covers the add-on's target and absorbs its
item use, so the plan neither materializes a second source instance nor asks
the pilot to select the add-on outcome directly. The Shedinja companion of
the Ninjask evolution is the current case: the Ninjask step covers both
species and consumes the Poké Ball. The add-on's own content conditions still
apply at execution: the pilot must leave a free party slot and hold the item
when it confirms the host evolution, then verify the companion instance and
the autosaved snapshot.

The manifest is not baked into the production build. Its content version is
pinned; a content change that changes the plan updates the manifest as a
reviewable change. `validateAcceptanceManifest` reports
`ACCEPTANCE-MANIFEST-SCHEMA`, `ACCEPTANCE-MANIFEST-VERSION`, and
`ACCEPTANCE-MANIFEST-PLAN` issues. `pnpm validate:m3-gate` derives the
full-corpus plan from content and fails with `ACQUISITION-PLAN-*` when the
plan is absent, unobtainable, or differs from the manifest.
`pnpm validate:m2-gate` keeps the retained M2 contract and compares the
frozen slice plan with the `design/m2-gate.json` pin. `pnpm acquisition:plan`
prints the current full-corpus plan and hash.

## Save fault injection

`createAcceptanceSavePort(inner)` decorates the real SaveService (IndexedDB or
fake IndexedDB) without implementing persistence itself. It can hold the next
write at a named pre-commit barrier before the inner service sees it, and can
fail writes with a production failure reason (`quota`, `unavailable`,
`aborted`, `invalid`, `unknown`). The decorator is importable only from the
acceptance module and is absent from the release build, as checked by the
release scan.

## Unique-slot matrix

`deriveUniqueSlotMatrix(content, scope)` in
`packages/core/src/acceptance/unique-slot-matrix.ts` derives the U1–U21 matrix
from the admitted unique species, forms, evolution routes, per-save
alternatives, and unique quests, using the same content-derived full scope as
the acquisition plan. Each row reports its applicable `subjectIds` and, when
the row cannot run inside the current scope, a `pendingContentIds` list naming
the missing species, forms, quests, evolution-route nodes, or empty content
family. The report also carries the sorted union of pending content ids and
the pending row ids.

At the full 1,025-species / 99-flag / 94-quest scope all 21 rows are green
with an empty content-derived `pending-content` set: the initial ledger,
save-row, capture, gift/choice, evolution, encounter, fast-travel,
export/import, recovery, multi-slot, release, rollback, duplicate-rejection,
form-change, quest-after-evolution, per-save-alternative, evolution-chain,
and wild-spawn rows all have applicable content. The confrontation and
fast-travel rows apply to the 93 capture quests that author a battle node;
gift, choice, and evolution routes are covered by the gift/choice, evolution,
and quest-after-evolution rows. `tests/unique-slot-matrix.test.ts` executes
every row at full scope with a forced save/load boundary, keeps the
fixture-only mechanics for the rows that need them, and generates legal
operation sequences with fast-check.

## Save-integrity matrix

`deriveSaveIntegrityMatrix(content, scope)` in
`packages/core/src/acceptance/save-integrity-matrix.ts` derives the S1–S16
matrix from the save content facts, save-schema version, migration steps,
immutable fixture versions, and accepted autosave triggers, using the same
content-derived full scope as the acquisition plan. Each row reports its
layers, pass criteria, and executable subcases; each subcase reports its
applicable subject ids and, when the current scope cannot run it, the exact
`pendingContentIds`. A row remains green while at least one subcase applies
and is `pending-content` only when none can run.

At the full scope the derivation marks all 16 rows green and every subcase
executable, including S13's completion autosave (all 1,025 species are in
scope) and S15's derived battle-form state (all 19 battle forms are in
scope); the pending-subcase and pending-content sets are empty.
M2 content has no removed or renamed IDs, so S8 exercises additions and the
refusal of removed/renamed species; the alias-migration exception does not
arise.
`tests/save-integrity-matrix.test.tsx` executes every subcase across fake
IndexedDB, the acceptance fault-injecting port, the autosave scheduler and
controller, and the narrow recovery/save UI checks.

The S11 save-transfer hooks are also exposed on the acceptance bridge as
`exportSaveFile` and `importSaveFile` (listed in
`SAVE_INTEGRITY_BROWSER_HOOKS`). They delegate to the production save service;
the headless matrix test exercises them against two fake-IndexedDB origins, and
the Chromium/Firefox pilot executes the real S11 cross-browser transfer in
M2-28.

## Headless acceptance pilot (M2-27)

`pnpm acceptance:headless` runs the slice bootstrap→completion plan on one
save through the real headless application, domain, and save code. It:

1. runs production validation (M2 gate) with the checked-in acceptance
   manifest, derives the acquisition plan from content, and compares the
   plan and its hash with the manifest;
2. builds and opens the production content bundle and composes the real
   controller, catalogs, dialogue, world, services, gyms, quests, and battle
   content;
3. starts a new game with the manifest `bootstrap` seed, picks the starter the
   manifest plan names, completes the handoff, applies the accepted bootstrap
   loadout (level 100, ordinary stock, and the content-derived field abilities
   and waypoints), and verifies the checkpoint;
4. executes every plan step in order through the acceptance bridge's
   production semantic commands: wild spawns are walked into and caught with
   production battles, evolutions use the production evolution flow (Rare
   Candy, TM learning where the authored condition needs a move type, and the
   `evolution.request`/`select`/`confirm` scene), and the Unique quest drives
   its authored interactions, handlers, dialogue, and unique capture;
5. forces a save/load boundary through a fresh controller and IndexedDB
   service after the bootstrap checkpoint, after every plan step (including
   the zone batch and the unique acquisition), before and after the final
   target, and separately after export and after import; a failed unique
   encounter also forces a boundary before its retry;
6. derives the U1–U21 and S1–S16 matrices for the slice scope, asserts their
   pending-content sets are exact, and executes the slice-applicable
   save-integrity checks assigned to the headless layer (S13 and S15);
7. exercises the acceptance save port's quota failure/retry and pre-commit
   barrier, then writes the evidence report plus the bootstrap and final save
   artifacts.

Each plan step receives a deterministic scenario seed derived from the
manifest `completion` lane seed and the step id; the bootstrap new game uses
the `bootstrap` lane seed. The save stores only rolled values, never a seed.
Node's `fake-indexeddb` backs the production IndexedDB `SaveService`; no other
save implementation, test-only state setter, or direct IndexedDB write is
used. The bootstrap stock is the only fixture-granted state.

Evidence is written to `.generated/acceptance/headless/report.json`, with
`bootstrap-save.json` and `final-save.json` beside it. The report records the
lane, host, engine and OS, run id and timestamp, content/save/manifest
versions, plan hash, lane seeds, bootstrap and final counts, unique ledger
rows with owner and lineage state, the variant-flag summary, the quest
completion summary, every step's seed/writes/throws/timing, boundary
results, save-write and autosave trigger results, fault-injection results,
the offline assertion, the matrix reports, the exact pending-content entries,
and per-test pass/fail timings. A failed, skipped, timed-out, or invalid run
exits non-zero; the lane budget is 20 minutes.

## Browser acceptance pilot (M2-28)

`pnpm acceptance:browser` runs the Chromium and Firefox lanes; WebKit is
informational and runs only when selected (`--project webkit` or
`--project all`). Each gating lane has a 30-minute target, runs exactly once,
and has no automatic retry. The command builds and validates the generated
content and the acceptance shell (`apps/web/dist-acceptance`), verifies the
acceptance bridge is present in that shell (and absent from a release shell
when one exists), and serves the acceptance build from a plain static server.
`--skip-build` reuses an existing generated content bundle and acceptance
shell.

Each lane:

1. launches a clean persistent browser profile and boots the acceptance shell;
2. completes the real **Download All Content** action from Settings and waits
   for the product's "All content is available offline." status;
3. disables the context network and reloads the shell offline, then requires
   an active service worker to control the page;
4. runs the same checked-in slice plan as the headless lane through the
   acceptance build, the real application controller, the real IndexedDB save
   service, and the production save validation. The acceptance-only scenario
   driver is exposed as `window.__POKEWORLD_ACCEPTANCE_PILOT__`; like the
   bridge, it is compiled only into the acceptance shell and is covered by the
   release scan. The headless lane executes its plan steps through the same
   `createAcceptancePilotDriver` implementation;
5. forces a browser page reload after every plan step, and closes and reopens
   the persistent browser context at the bootstrap checkpoint, after the
   unique quest acquisition, and after completion. Each boundary continues
   through the production save list and requires the same valid checksum and
   counts before and after;
6. runs the browser save checks: the bootstrap/final invariant assertions, the
   exact slice-scoped U1–U21 and S1–S16 pending-content sets, every accepted
   autosave trigger through the real controller, quota write failure with
   active-snapshot retention and retry, and the pre-commit save barrier held
   before the real save service and released to commit. It also executes the
   browser-held save-integrity subcases: a complete active snapshot, the
   retention window, active-snapshot corruption with recovery fallback,
   all-snapshots corruption with a preserved raw export, v1 fixture import
   migration, invalid import rejection, slot independence, and no false saved
   status after a failed write;
7. records the complete offline download and asserts that no external request
   and no non-service-worker response occurred during the offline phases.
   Same-origin requests cancelled by a page reload are recorded separately as
   cancelled requests, not as network use.

S11 cross-browser transfer is part of the gating run: the Chromium lane
exports its final save artifact, and the Firefox lane imports that file into
slot 2 through the production save service, continues it, and requires the
same checksum and playable state. A Firefox-only run reuses an existing
passing Chromium artifact when one is present; otherwise the required S11
check fails.

Evidence is written to `.generated/acceptance/browser/<project>/report.json`,
with `bootstrap-save.json` and `final-save.json` beside it and a
`summary.json` at the browser root. A failed lane also writes its screenshot,
Playwright trace, storage dump, and last good save when available. A failed,
timed-out, skipped, missing, or invalid gating lane exits non-zero. A WebKit
failure is reported but never changes the command's exit code.

## Coverage

`tests/acceptance-manifest.test.ts`, `tests/acceptance-seeds.test.ts`,
`tests/acceptance-bootstrap.test.ts`, `tests/acceptance-save-port.test.ts`,
`tests/acceptance-bridge.test.ts`, and `tests/acceptance-scan.test.ts` cover
the manifest contract, deterministic seeds, bootstrap constraints, the save
port barrier/fault behavior, the semantic-command bridge, and the release
scan's positive and negative cases. `tests/unique-slot-matrix.test.ts` covers
the U1–U21 matrix and pending-content derivation, and
`tests/save-integrity-matrix.test.tsx` covers the S1–S16 matrix, its
pending-content derivation, and the S11 transfer hooks.
`tests/acceptance-headless.test.ts` covers the headless evidence-report
contract, the missing/pending/failed/over-budget cases, and the pilot's
quest-driving helpers. The real
production/acceptance separation is proved by `pnpm build` (which runs
`acceptance:scan`) and
`pnpm build:acceptance && pnpm acceptance:verify`, not by a unit fixture.
`tests/acceptance-browser.test.ts` covers the browser evidence-report
contract, the WebKit informational rule, the exact S11 import evidence, the
offline/no-request assertions, the browser-context restart requirement, the
30-minute budget, and lane selection.

## Gate and CI wiring (M2-29)

`pnpm validate` remains the cumulative M2 gate, which derives the M2 slice
acquisition plan and checks it (plan and hash) against the
`design/m2-gate.json` pin; `pnpm validate:m3-gate` derives the full-corpus
plan and checks it against `acceptance/manifest.json`; `pnpm validate:m1-gate`
stays pinned to the M1 configuration. The acceptance layers are the blocking
plan checks, `pnpm acceptance:headless`, and `pnpm acceptance:browser`
(Chromium then Firefox). The offline PR workflow (`.github/workflows/ci.yml`)
runs the M2 gate, the pinned M1 gate, the production smoke, and does not run
the acceptance lanes. The nightly workflow
(`.github/workflows/nightly.yml`) runs headless then Chromium then Firefox,
installs Playwright Firefox, uploads each lane's evidence as a GitHub artifact,
and has no automatic retry. See [m2-gate.md](m2-gate.md) for the gate record
and [m2-audit.md](m2-audit.md) for the audit.
