# M1 no-slice-shortcut audit

- **Audit date:** 2026-12-25 (pack-status and #87 checkpoint update 2026-12-26)
- **Base:** `m1-integration` at `fb44b09` (Marlow's gym #83, Diancie #84, the
  production Chromium smoke #95, the battle Bag-item handlers #97, and the #95
  late-autosave race fix merged), with the #96 CI/docs/audit work and the #98
  review fixes applied; the AI-generated #85/#86 art and audio pack was added
  2026-12-26; the #87 authoring-velocity checkpoint was recorded 2026-12-26
  (owner-reported retrospective estimate; see
  [m1-authoring-velocity.md](m1-authoring-velocity.md))
- **Scope:** save shape, content IDs, starter configuration, handler staging and
  pipeline, and the absence of slice-only save formats, content shortcuts,
  test seams, or UI bypasses.
- **Method:** read the production sources and authored content, ran the
  validation/coverage/size/test commands, and searched the runtime sources for
  test hooks, acceptance bridges, and slice-specific IDs.

The audit snapshot includes the final slice content (#83 Marlow gym, #84
Diancie), the #95 production Chromium smoke (including its late-autosave race
fix), #97's battle Bag-item handlers, and #98's handler-contract and
content-driven presentation fixes. No slice content or journey ticket is
pending at this snapshot; the art and audio packs and their runtime wiring are
complete, and the authoring-velocity checkpoint (#87) is recorded. The M1 gate
is complete as recorded in [m1-gate.md](m1-gate.md).

## 1. Full save shape — pass

The save is the canonical full #25/#42/#48 snapshot, version 1, defined by
`saveSnapshotBodyV1Schema` in `packages/core/src/save/snapshot.ts`. It carries
player, bag, party, boxes, Dex records, **all 94 unique slots**, quests, flags,
world state, location, last healing point, time, starter roll, chosen starter,
rival starter, progress (badges/league), completion marks, playtime, and
last-saved time. Device settings are stored separately and derived state is
never stored.

Evidence:

- `packages/core/src/save/snapshot.ts` (`SAVE_SCHEMA_VERSION = 1`, strict
  schema); `sections/` contains every section.
- `packages/core/src/save/validate.ts` iterates every unique species in
  `SaveContentFacts` and fails with `SAVE-UNIQUE-SLOT-MISSING` /
  `SAVE-UNIQUE-SLOT-DUPLICATE`; battle forms are rejected.
- `tests/save-fixture.test.ts` asserts the checked-in fixture has 94 unique
  slots; `tests/save-snapshot.test.ts`, `tests/save-records.test.ts`,
  `tests/save-migration-export.test.ts`, and `tests/idb-save-service.test.ts`
  cover the schema, recovery, export/import, and migrations.
- Three slots and active-plus-three-recovery snapshots are implemented in
  `packages/adapters/src/save/idb-save-service.ts` (`slice(0, 3)` recovery
  window) through the `SaveService` port in
  `packages/application/src/ports.ts`.

The #95 late-autosave race fix keeps newer live flags and quest state when an
older write completes late (`internal.writeSucceeded` no longer rolls the live
snapshot back); the regression is covered in
`tests/world-services-handlers.test.ts`.

No slice-only save fields, reduced slot count, or slice-only schema were found.

## 2. Canonical IDs and content source — pass

Slice records use the same canonical content families and IDs as the M0 spine
and later milestones: species/form/move/ability/item/evolution IDs are the
canonical game keys; new slice records (maps, quests, shops, field tasks,
assets) live in the normal authored layers and reference those IDs. Save
references are resolved through `SaveContentFacts` (`species`, `forms`,
`abilityIds`, `natureIds`, `moveIds`, `itemIds`, unique species, quests, flags,
and starter pool); there is no slice ID remapping.

The slice's scope is configuration, not a second content source:
`content/pokemon/design/slice.json` contains only root IDs (zone, gym, quest,
field-task, shop, starter-kit, and reward IDs), and content coverage is derived
from authored records. Canonical M0 counts remain unchanged: 1,025 species,
1,143 forms, 778 moves, 295 abilities, 600 items, 522 evolution outcomes, 487
wild entries, 833 zone appearances, 8 Glasshouse exhibits, 94 unique species,
and the 312-species starter pool.

## 3. Starter pool configuration — pass

`content/pokemon/design/starters.json` contains the fixed **312** pool records
and `selection: { kind: "subset", speciesIds: [...27] }`. The 27 are the
starter-eligible primary wild species of Hearthplain (Pidgey … Smoliv), not a
rewritten pool. `selectStarterPool` applies the selection at runtime; coverage
and validation reject a selection that drifts from the slice wild set
(`SLICE-STARTER-SELECTION`). The slice tests assert the 312 records and the
27-species selection; M2 (#126) flipped the live selection to `all` without
editing records or migrating saves.

This section records the M1 audit snapshot. After #126 the live selection is
`{ "kind": "all" }`; the checked-in `design/m1-gate.json` pin holds the same
27-species subset, and the 312 records are unchanged.

## 4. Handler milestones and implementations — pass

The rule is enforced by derived coverage, not by hand lists: every
slice-reachable move, ability, and item handler must be declared `M1` and have
a registered implementation. At the audit snapshot `pnpm slice:coverage`
reports **122 move + 68 ability + 41 item = 231** reachable handlers, all
declared `M1` and all implemented; declared `M2`, undeclared, unimplemented,
and non-slice `M1` counts are zero.

Evidence:

- Declarations and implementations live in
  `packages/core/src/content/handlers/` and
  `packages/core/src/battle/handlers/implementations/`; the
  `*-implementations.ts` existence lists drive coverage.
- `packages/content-pipeline/src/production/sliceCoverage.ts` emits
  `SLICE-HANDLER-MILESTONE`, `SLICE-HANDLER-UNDECLARED`,
  `SLICE-HANDLER-UNIMPLEMENTED`, and `SLICE-HANDLER-NONSLICE-M1` in gate mode.
- `tests/slice-coverage.test.ts` covers the positive derivation and each
  negative handler case; `pnpm validate:m1-gate` enables the M1 gate (the
  default `pnpm validate` is now the cumulative M2 gate and keeps the
  slice-root checks).
- Item design records may carry the authored `battleUse: true` marker for
  Battle Bag use; those item ids resolve runtime `use-item` handlers keyed by
  item id even when their held-item behavior is inert. The derived coverage
  includes them without a code list (`content/pokemon/design/items.json`,
  `sliceCoverage.ts`; #97).

Every ball handler counted as implemented supplies its behavior through the
handler contract: each declares the `ballModifier` hook, and catch resolution
dispatches that hook with no per-ball switch
(`packages/core/src/battle/handlers/implementations/ball.ts`,
`packages/core/src/battle/catch.ts`). `tests/battle-handlers.test.ts` requires
every coverage-counted handler to expose at least one runtime behavior, and
`tests/battle-item-handlers.test.ts` requires every ball handler to declare
`ballModifier`, so a hollow `hooks: {}` stub cannot pass. Non-slice handlers
remain `M2` as the spec requires.

## 5. Content pipeline and slice derivation — pass

M1 content enters through the same M0 layers (`canonical/` generated,
`overrides/`, `design/`), the same quest/dialogue family, the map compiler, and
the asset/audio manifest pipeline. Maps are authored `.tmj` sources compiled
offline; quests are validated by the 16 `QST-*` codes; assets/audio are
manifest entries with provenance, fallback chains, and local files; the
generated bundle is content-addressed and timestamp-free. `pnpm content:build`
writes `.generated/content` from the same validated content.

The slice content itself is the accepted M1 content: 35 Hearthplain wild
entries, 2 quests (Orris and Diancie), 9 map sources, four sub-areas plus
Heart-Cut and service interiors, the starter configuration, 41 slice items
including the 23-ball family, and the derived handler/asset coverage. All
configured slice roots are now authored (`pendingRoots: []`), and the strict
gate reports no pending roots. No hand-picked coverage list or slice-only
content family was found.

## 6. Test seams — pass

No test-only acceptance bridge, no `window.__*` debug hook, and no test-only
save/memory path in the production shell were found (the runtime search for
`window.__`, `acceptance`, `test-only`, `testOnly`, and `bypass` returned no
hits). `apps/web/src/main.tsx` composes the real catalogs with
`createIdbSaveService` and the real browser content session; there is no
alternate save path or gameplay-state injection. Tests work at the documented
seams (content pipeline, headless rules, save service, and the production
browser). The #95 production Chromium journey exists, uses the real app,
IndexedDB, and content with no acceptance bridge, and is wired into CI after
the production build. It passes locally (~134–252 s test / ~2.2–4.2 m wall)
with the documented system-Chrome fallback; CI installs bundled Chromium in
setup.

> M2-23 note: the M1 audit above describes the production shell at M1. M2 adds
> a separate `--mode acceptance` build and
> `@pokeworld/application/acceptance` subpath; the production/release graph
> still resolves `main.tsx`'s acceptance seam to a disabled module, and
> `pnpm acceptance:scan` enforces that no bridge or build-flag marker reaches
> `apps/web/dist` or `.generated/static`. See [acceptance.md](acceptance.md).

## 7. UI bypass — pass

The UI dispatches commands and subscribes to the application state; it does
not mutate gameplay state or write saves directly. `OverworldView` /
`OverworldScene` are readers/commanders, and the Phaser scene is a pure view.
`main.tsx` wires the save service into the controller; autosaves and manual
saves share the controller/save-service path. The slice-minimum screens do not
hold private gameplay state or expose a hidden acceptance action.

## 8. Art runtime integration and authoring velocity — pass

- **#85 (M1-H1) slice art pack — complete:** the 61 AI-generated T0 art slots
  (55 UI, 4 environment, 2 player/NPC), 86 T1 `battle:` and 86 T1 `dex:`
  PokeAPI default sprites, the four T1 battle variants (86 animated, 86 back,
  86 shiny-front and 86 shiny-back), 85 T2 PMD SpriteCollab overworld Idle
  sheets with Trumbeak on the documented placeholder, and the OFL Silkscreen
  font are recorded in the manifest. AI authorship is disclosed on the generated
  entries. The game consumes battle/dex, back and animated front sprites, the
  shared backdrop, ball sprites and type/status badges, the T0 environment
  tileset/props/buildings, the T0 player/NPC sheets, the T2 PMD overworld
  sprites, the T0 item-icon sheet and the OFL font. It also consumes the five
  clean runtime T0 components derived from the chrome/battle-UI design
  (`ui:panel`, `ui:battle-panel`, `ui:button`, `ui:button-primary`,
  `ui:button-danger`) through the menu and battle catalogs; the labelled
  presentation atlases remain the reference pack art. The panel frame covers
  menus, dialogs, the GBA dialogue/system boxes, and battle HUD, message and
  control panels; the title and save-list screens retain their layouts and use
  the T0 button skin. The 79 animated GIFs
  with non-96×96 native canvases are normalized to 96×96 logical canvases,
  preserving native scale, frame timing and loop. T1 shiny slots are validated
  and fallback-wired, but M1 has no shiny source so the runtime does not select
  them; that is an M2-or-later display path, not a missing pack slot.
- **#86 (M1-H2) first-build audio pack — complete:** the 86 TPC cry primaries,
  both CC0 ambience beds, the AI-generated 5 loops, 2 stingers and 16 signature
  SFX, and the 86 synthesized cry fallbacks are final and vendored. The
  first-build audio budget reports 8,876,805 raw bytes across 198 files against
  the 20 MB limit. Title, field/town and battle music, stingers, SFX, cries, and
  the environment-driven ambience beds are wired into the runtime. The
  technical verification record is committed at
  [audio-verification.md](audio-verification.md); audio was not auditioned by
  ear.
- **#87 (M1-H3) authoring-velocity checkpoint — recorded:**
  [m1-authoring-velocity.md](m1-authoring-velocity.md) records the
  owner-reported retrospective estimate of 2 focused hours per required bucket
  (10 h total; measurement date 2026-12-26; method and limits disclosed).
  Against the planned 4 pw (160 h) M1 content estimate, the 10 h is 0.0625× and
  below the 3 pw low band. The first calibration checkpoint re-baselined the
  M3 content-authoring row from 40/63/92 to 2.5/3.9/5.8 pw and updated the
  dependent totals. Art, audio and QA hours were not recorded; the AI-affected
  art/audio rows are explicitly deferred. The method is not an instrumented
  time study.

The authoring-velocity checkpoint is recorded and does not create a slice-only
format or shortcut. No open M1 prerequisite remains; the M1 gate is complete.

## 9. Presentation content — pass

The four presentation paths flagged in the #98 review are now content- or
config-driven:

- Battle-end field music reads the current zone's authored `fieldMusicId`
  (`selectFieldMusicId`; `content/pokemon/design/encounters/hearthplain.json`).
  Validation rejects a missing slice cue or a cue that does not resolve to a
  declared music asset (`ZONE-FIELD-MUSIC`), and no cue id is hardcoded in
  rules.
- Overworld placeholder prop fills come from environment asset
  `fallbackColor` metadata (`content/assets/manifest/env.json`,
  `WorldCatalog.assetColors`), validated as `ASSET-ENV-COLOR`; the scene has
  no per-asset id branches.
- The handoff cast is the content entry marked `handoff: true`; its script and
  map placement are resolved from that entry (`DialogueCatalog.getHandoffCast`,
  `apps/web/src/main.tsx`). Gate mode requires exactly one core handoff entry
  (`QST-ID`).
- The bike/dash check is a fixed core `FIELD_ABILITY_IDS` vocabulary rule
  applied in the application selector `selectBikeDashUnlocked`. `bike-dash` is
  a domain-level capability id, not slice root content, and no scene or UI
  holds the literal.

No slice-only special case or new save field was introduced. M2 can add
zones, field cues, and asset colours through the same content families.

## Conclusion

The save shape, canonical IDs, starter pool configuration, handler
milestones/implementations, content pipeline, test seams, and UI path pass the
no-slice-shortcut audit. The #95 production Chromium smoke is present and
wired into the gate. The authoring-velocity checkpoint (#87) is recorded and
all M1 exit criteria pass; the M1 gate is complete (see
[m1-gate.md](m1-gate.md)).

> M2-29 note: the M2 no-slice-shortcut and no-M3-content audit is
> [m2-audit.md](m2-audit.md); the current gate record and M3 handoff are
> [m2-gate.md](m2-gate.md). The M1 gate remains available as
> `pnpm validate:m1-gate`.
