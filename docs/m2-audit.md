# M2 no-slice-shortcut and no-M3-content audit

- **Audit date:** 2026-12-30
- **Base:** `m2-rules-items` at `5ff3254`, with M2-01 through M2-28 merged.
- **Scope:** save shape and schema v2, content IDs and world-content boundary,
  starter configuration, rules/handlers/forms/evolutions, the 27-screen
  interface, the acceptance/test boundary, offline/PWA behavior, and the
  absence of M3 content, slice-only shortcuts, or production test seams.
- **Method:** read the production sources and authored content, ran both
  validation gates plus the handler/asset/slice coverage reports, ran the
  test suite, and searched the production shell, content pipeline, and web
  build boundaries for acceptance hooks, test-only paths, and slice-specific
  IDs.

The M2 gate record is [m2-gate.md](m2-gate.md); the retained M1 audit is
[m1-audit.md](m1-audit.md). M3 and M4 are separate milestone records and are
not authorized by M2.

## 1. Full save shape and schema v2 — pass

The save remains the canonical full #25/#42/#48 snapshot, now at schema
version 2, defined by `saveSnapshotBodyV2Schema` in
`packages/core/src/save/snapshot.ts`. Version 2 adds the per-save `pins`
section (up to ten bare discovered map-site ids, at most one per location, no
custom labels) to the existing full shape. It carries player, bag, party,
boxes, Dex records, all 94 unique slots, quests, flags, world state, location,
last healing point, time, starter roll, chosen starter, rival starter,
progress (badges/league), completion marks, playtime, and last-saved time.
Device settings stay in a separate IndexedDB store; derived state (weather,
Dex counts, completion predicates, battle forms) is never stored.

Evidence:

- `SAVE_SCHEMA_VERSION = 2`; `saveSnapshotBodyV2Schema` adds `pins`;
  `pinsStateSchema` validates the ten-pin limit and uniqueness, and the
  content-dependent load invariants check that a pin names a known, discovered
  location.
- `SAVE_MIGRATIONS` contains the pure version 1→2 step that defaults pins
  empty and recomputes the checksum; immutable v1 and v2 fixtures and the
  migration-chain tests cover it, and the original v1 snapshot stays as a
  recovery copy until the next successful write.
- `packages/core/src/save/invariants.ts` still validates every unique species in
  `SaveContentFacts`; battle forms remain rejected; pins refuse an unknown,
  undiscovered, duplicate, or over-limit load into recovery.
- `tests/save-*.test.ts`, `tests/save-pins*.test.ts`,
  `tests/save-migration-export.test.ts`, `tests/idb-save-service.test.ts`, and
  `tests/save-integrity-matrix.test.tsx` cover the schema, pins, recovery,
  export/import, and migrations.

No slice-only save field, reduced slot count, or slice-only schema was found.

## 2. Content scope and canonical IDs — pass

Content uses the same canonical content families and IDs as the M0 spine and
later milestones: species/form/move/ability/item/evolution IDs are the
canonical game keys; authored slice records (maps, quests, shops, field tasks,
assets) live in the normal authored layers and reference those IDs. Save
references resolve through `SaveContentFacts`; there is no slice ID remapping.

The M0 counts are intact: 1,025 species, 1,143 forms (1,025 default / 58
regional / 41 persistent / 19 battle), 99 variant flags, 4 per-save
alternatives, 778 moves, 295 abilities, 600 items, 522 evolution outcomes,
487 wild entries, 833 appearances, 8 Glasshouse exhibits, 94 unique species,
25 natures, and the 312-species starter pool.

M2 added **no world content**. The authored world content remains the
Hearthplain slice:

- `content/pokemon/design/slice.json` names one zone (`hearthplain`), one gym,
  two quests, one shop, one field task, and the starter-kit/reward item
  roots. It holds root IDs only; coverage is derived from authored records.
- `content/maps/` has the same nine map sources (four Hearthplain sub-areas,
  the archive, healing and shop interiors, Marlow's gym, and the Quarry Stair
  Heart-Cut lair). No Glimmerwood, Mirewood, or other zone map is authored.
- `content/quests/` has the same two quests (Orris's
  `side.orchard-second-harvest` and Diancie's `mythical.diancie`), their
  dialogue, flags, cast, interactions, and discoveries. No other quest,
  side content, trainer, gym, or zone content is authored.
- The 15 zones, 487 wild entries, and 833 appearances are the M0 encounter
  data spine; the slice's authored world encounter roots remain the 35
  Hearthplain wild entries. M2 does not place the other zones' data as world
  content.
- The slice's 41 derived slice items are unchanged; `pnpm slice:coverage`
  reports zero pending roots and the M2 report shows 9 maps, 2 quests, 35
  slice wild entries, 41 slice items, and 27 pinned slice starters.

### M3 content not pulled into M2

| M3 scope | M2 state and evidence |
|---|---|
| 93 Legendary/Mythical quest handlers | Absent. `PRODUCTION_QUEST_HANDLER_REGISTRY` carries only the five world-scoped service seams (`world.shop`, `world.heal`, `world.field-heal`, `world.field-task`, `world.gym`) and the two slice Diancie trial handlers. The closed quest vocabulary and fixtures are complete. |
| Other zones, sub-areas, maps, wild placements, side quests, trainers, gyms | Not authored. The authored map/quest/shop/field-task content is the Hearthplain slice above; `design/slice.json` lists no other roots. |
| First-hour tutorial prompt content | Not authored in M2; authored by M3-16 in `packages/application/src/tutorial/first-hour.ts` (16 records). `packages/application/src/tutorial/catalog.ts` is the complete closed contract; M2 tests exercise it with a test-only fixture catalog. |
| Completion acknowledgements and credits content | Not authored; the certificate and credits screens read the existing completion marks and credits-seen state. |
| Full form acquisition routes, quest deliveries, and world placements | Not authored. M2 implements the form rules for all 1,143 records; non-slice form world routes/placements remain M3 content. |
| Full art/audio/icon corpus | Not pulled. `pnpm assets:coverage` reports 894 final and 2,569 placeholder runtime entries, 371 M2-required forms (772 M3-pending), 312 M2-required starters, and 5,404 M3-pending art slots / 1,544 M3-pending audio slots, with **zero missing M2-required slots**. |
| Full 1,025-species / 99-flag / 94-quest acceptance plan and matrices | Not pulled. The plan is the content-derived slice plan (72 species / 74 steps / 1 quest in the current manifest) recorded in `acceptance/manifest.json`; matrices report the exact content-derived `pending-content` sets. |
| Full audio catalogue and full art corpus | Not pulled; M2 adds only the M2-owned 7 battle backdrops and 27 screen backdrops (plus the already delivered M1 packs). |

No M3 content was added to satisfy the M2 gate.

## 3. Starter pool configuration — pass

`content/pokemon/design/starters.json` keeps the fixed **312** pool records,
unchanged, with `selection: { "kind": "all" }`. The live selection rolls six
distinct candidates from the full pool; the M1 gate and slice coverage read the
checked-in `design/m1-gate.json` 27-species pin, so the M1 contract is
independent of the mutable selection. `selectStarterPool` applies either
selection without rewriting the pool records.

Every starter default form outside the slice asset scope receives the nine
derived per-form slots as labeled placeholders (285 starters × 9 = 2,565),
so the full pool has no missing reference. `pnpm assets:coverage` reports 312
M2-required starter records with 0 pending. The no-rewrite/no-migration result
is covered by `tests/starter-selection.test.ts`,
`tests/starters-limits.test.ts`, `tests/save-starter.test.ts`, and
`tests/asset-coverage.test.ts`.

## 4. Rules, handlers, forms, and evolutions — pass

The M2 gate derives the full in-scope handler set from content (bespoke move
handlers, handler-bearing abilities, held-item handlers, ball handlers, and
design-declared `battleUse` items) and requires declaration and a registered
implementation for every id. At the audit snapshot:

- **961** in-scope handlers: 428 move + 281 ability + 252 item (204 held + 23
  ball + 25 battle-use), all declared and implemented; zero undeclared or
  unimplemented. `pnpm validate` and `pnpm coverage:handlers` report the same
  derivation.
- The **350 declarative-effect moves** and **14 inert-in-singles abilities**
  are explicit rows in the derived behavior table and are behavior-tested by
  `tests/roster-behavior-table.test.ts`; negative tests make an undeclared
  handler report `BATTLE-HANDLER-MISSING` and a declared-unimplemented
  handler report `BATTLE-HANDLER-UNIMPLEMENTED`.
- Every ball handler supplies its behavior through the declared `ballModifier`
  hook (no per-ball engine switch); handler tests require every coverage-counted
  handler to expose a runtime behavior, so a hollow stub cannot pass.
- **522 evolutions** are implemented and validated across the roster; the
  template cases (item/method, day/night, zone, Everstone, level-100, regional
  precedence, per-save alternatives, Shedinja, no chaining, no mid-battle
  evolution) are covered by the evolution suites.
- **99 variant-flag forms** (58 regional + 41 persistent non-regional), **19
  battle forms**, and **4 per-save alternatives** are validated for all 1,143
  records; battle triggers and switch rules resolve to admitted abilities,
  moves, or items. Form changes preserve HP/status/stages/PP/friendship/held
  item/nickname/gender and recompute type/stats/ability; forms share their
  species-level unique slot.
- The handler registries are code-owned, ID-addressed, scope/write-declared,
  and contain no content-specific engine branch or slice ID special case. The
  item path covers the 277 TMs, 46 evolution items, 13 form-change items, 21
  mints, ability items, Rare Candy, Move Reminder, and the 25 battle-use rows.

Evidence includes `tests/handler-coverage.test.ts`,
`tests/roster-behavior-table.test.ts`, `tests/evolutions.test.ts`,
`tests/evolution-full-coverage.test.ts`, `tests/forms.test.ts`,
`tests/form-change.test.ts`, `tests/battle-form-triggers-m2.test.ts`, and the
`tests/battle-*-m2-*.test.ts` handler suites.

## 5. Interface and screens — pass

All 27 screens/overlays exist and there are no screens beyond the accepted
set: `APP_SCREENS` and `UI_SCREEN_ART_KEYS` each have 27 entries, and the
asset manifest requires all 27 `ui:screen-*` backdrops. The M2-21 interface
and accessibility pass extended the existing 21 screens in place and added
intro, Pokédex, download-all-content, credits, certificate, and tutorial
callouts on the same command-driven state tree; no second UI path was added.

Settings is device-level and available from title and pause, with Controls,
Audio, Accessibility, Battle, and Offline sections; pins are per-save playable
state (schema v2), not device settings. The UI dispatches commands and
subscribes to application state; it does not mutate gameplay state or write
saves directly. Every DOM surface carries semantic names/roles/state and live
announcements, core flows are keyboard-only with visible focus and focus
return, prompts reflect the current bindings, and information is not
color-only. The Phaser canvas overworld remains explicitly not fully playable
nonvisually, as accepted in #26.

Evidence: `tests/ui-*.test.tsx`, `tests/settings-availability.test.ts`,
`tests/keyboard-input.test.ts`, `tests/control-bindings.test.ts`,
`tests/device-settings.test.ts`, `tests/m2-final-gate.test.ts`, and the
M2-21 checkpoint's screen/accessibility tests.

## 6. Acceptance boundary and test seams — pass

The acceptance bridge, deterministic session seeds, bootstrap loadout, and
fault-injecting save port are compiled only into the acceptance build
(`apps/web/dist-acceptance`) behind `@pokeworld/application/acceptance` and
the `--mode acceptance` Vite mode. The production build resolves the
composition seam to the disabled runtime, contains no bridge or enabling flag,
and is checked by `pnpm acceptance:scan` (run by `pnpm build`) and
`pnpm acceptance:verify` for the acceptance build. The production PR smoke
(`pnpm smoke:slice`) runs against `apps/web/dist`, uses no bridge, and accepts
a non-deterministic valid starter roll while asserting invariant outcomes.

There is no test-only save or memory path in the production shell, no
`window` debug hook, and no acceptance manifest baked into production. The
acceptance manifest is validated and injected only into the acceptance build
and read by the content validation/pilot tooling. The pilots drive the real
production controller, content loader, battle engine, validation, and save
service through semantic commands; the bootstrap loadout is the sole
fixture-granted state and cannot set caught/form/unique/quest/flag state. Test
fixtures (quest corpus, tutorial prompts, battle-content fixtures) are
test-only and never enter the production content pipeline.

Evidence: `tests/acceptance-scan.test.ts`, `tests/acceptance-bridge.test.ts`,
`tests/acceptance-bootstrap.test.ts`, `tests/acceptance-save-port.test.ts`,
`tests/acceptance-headless.test.ts`, and `tests/acceptance-browser.test.ts`;
the real separation is proved by `pnpm build` (release scan) and
`pnpm build:acceptance && pnpm acceptance:verify`.

## 7. Offline and PWA — pass

The production shell is an installable PWA with a Web App Manifest and a
service worker that precaches the app shell. Content/assets are served from
the local content bundle and the user-initiated Download All Content pack;
the service worker prefers the network for `/content/` but falls back to the
active versioned offline pack, and runtime responses are never written into
that pack. Download All Content stages, verifies manifest version and chunk
hashes, and only then moves the active pointer; a failed update leaves the
previous pack usable, and clearing/updating touches Cache Storage only, never
IndexedDB saves. The downloadable static build is assembled from the
production shell plus the content bundle.

`pnpm data:fetch` remains the only network command; validation, tests, build,
size, and acceptance runs do not fetch upstream content. The Chromium and
Firefox browser lanes download all content, disable the network, reload, and
restart while recording no successful external request.

Evidence: `tests/pwa-manifest.test.ts`,
`tests/offline-content-plan.test.ts`,
`tests/offline-content-service.test.ts`,
`tests/offline-content-version.test.ts`, `tests/static-build.test.ts`,
`tests/ui-offline.test.tsx`, `tests/world-audio.test.ts`, and the browser
acceptance reports under `.generated/acceptance/browser/`.

## 8. UI bypass — pass

The UI dispatches commands and subscribes to the application state; it does
not mutate gameplay state or write saves directly. `OverworldView` /
`OverworldScene` are readers/commanders, and the Phaser scene is a pure view.
`main.tsx` wires the real save service into the controller; autosaves and
manual saves share the controller/save-service path. No screen holds private
gameplay state or exposes a hidden acceptance action. The acceptance-only
surface exists only in the acceptance build, not in the production shell.

## Conclusion

The M2 save shape, canonical content scope, starter configuration, rules and
handlers, form/evolution coverage, 27-screen interface, acceptance/test
boundary, and offline/PWA path all pass the no-slice-shortcut and
no-M3-content audit. Hearthplain remains the only authored world content; the
only M2-added content is M2-owned art (7 battle backdrops and 27 screen
backdrops) and the systems/contract work recorded in
[m2-gate.md](m2-gate.md).
