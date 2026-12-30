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
- `plan`, the content-derived canonical acquisition plan shared by the
  headless and browser pilots. Its starter is the first of the six candidates
  rolled from the manifest's `bootstrap` seed, so the pilot can execute it;
- `planHash`, the canonical hash of that plan. Both are recorded together and
  must match; `validateAcceptanceManifest` accepts `requirePlanHash: true`
  for the planner's blocking gate.

The manifest is not baked into the production build. Its content version is
pinned; a content change that changes the plan updates the manifest as a
reviewable change. `validateAcceptanceManifest` reports
`ACCEPTANCE-MANIFEST-SCHEMA`, `ACCEPTANCE-MANIFEST-VERSION`, and
`ACCEPTANCE-MANIFEST-PLAN` issues. `pnpm validate:m2-gate` derives the same
plan from content and fails with `ACQUISITION-PLAN-*` when the plan is absent,
unobtainable, or differs from the manifest. `pnpm acquisition:plan` prints the
content-derived plan and hash.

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
alternatives, and unique quests, using the same content-derived slice scope as
the acquisition plan. Each row reports its applicable `subjectIds` and, when
the row cannot run inside the current scope, a `pendingContentIds` list naming
the missing species, forms, quests, evolution-route nodes, or empty content
family. The report also carries the sorted union of pending content ids and
the pending row ids.

On the M2 slice the initial ledger, save-row, capture, encounter, fast-travel,
export/import, recovery, multi-slot, release, rollback, duplicate-rejection,
and wild-spawn rows are green. U3/U4/U5/U10/U16/U17/U18/U19 are reported
`pending-content` with their missing ids because the slice has no gift/choice
unique quest, no unique evolution route, no multi-form unique species, no
per-save form alternative, and only the Diancie unique quest. The full
94-species/all-quest matrix stays at M3. `tests/unique-slot-matrix.test.ts`
executes every slice-applicable row with a forced save/load boundary, covers
every pending row's mechanics with content fixtures (including the production
`pokemon.release` path, forms, evolution chains, and quests), and generates
legal operation sequences with fast-check.

## Save-integrity matrix

`deriveSaveIntegrityMatrix(content, scope)` in
`packages/core/src/acceptance/save-integrity-matrix.ts` derives the S1–S16
matrix from the save content facts, save-schema version, migration steps,
immutable fixture versions, and accepted autosave triggers, using the same
content-derived slice scope as the acquisition plan. Each row reports its
layers, pass criteria, and executable subcases; each subcase reports its
applicable subject ids and, when the current scope cannot run it, the exact
`pendingContentIds`. A row remains green while at least one subcase applies
and is `pending-content` only when none can run.

The derivation marks all 16 rows green on the M2 slice: every row has at least
one applicable subcase. Two content-dependent subcases are `pending-content`:
S13's completion autosave needs the 953 species outside the slice scope, and
S15's derived battle-form state needs the 19 battle forms outside the slice
form scope. The full save-integrity matrix stays at M3.
M2 content has no removed or renamed IDs, so S8 exercises additions and the
refusal of removed/renamed species; the alias-migration exception does not
arise.
`tests/save-integrity-matrix.test.tsx` executes every applicable subcase
across fake IndexedDB, the acceptance fault-injecting port, the autosave
scheduler and controller, and the narrow recovery/save UI checks, and covers
both pending subcases' mechanics with fixtures.

The S11 save-transfer hooks are also exposed on the acceptance bridge as
`exportSaveFile` and `importSaveFile` (listed in
`SAVE_INTEGRITY_BROWSER_HOOKS`). They delegate to the production save service;
the headless matrix test exercises them against two fake-IndexedDB origins, and
the Chromium/Firefox pilot executes the real S11 cross-browser transfer in
M2-28.

## Coverage

`tests/acceptance-manifest.test.ts`, `tests/acceptance-seeds.test.ts`,
`tests/acceptance-bootstrap.test.ts`, `tests/acceptance-save-port.test.ts`,
`tests/acceptance-bridge.test.ts`, and `tests/acceptance-scan.test.ts` cover
the manifest contract, deterministic seeds, bootstrap constraints, the save
port barrier/fault behavior, the semantic-command bridge, and the release
scan's positive and negative cases. `tests/unique-slot-matrix.test.ts` covers
the U1–U21 matrix and pending-content derivation, and
`tests/save-integrity-matrix.test.tsx` covers the S1–S16 matrix, its
pending-content derivation, and the S11 transfer hooks. The real
production/acceptance separation is proved by `pnpm build` (which runs
`acceptance:scan`) and
`pnpm build:acceptance && pnpm acceptance:verify`, not by a unit fixture.
