# Architecture (M0 spine, M1 Hearthplain slice, and M2 systems complete)

This note records the implemented architecture through M2 on the M0 spine. It
complements [content-pipeline.md](content-pipeline.md) (authoring and
validation), [m2-gate.md](m2-gate.md) (M2 gate and acceptance verification), and
[m1-gate.md](m1-gate.md) (the retained M1 gate). The accepted design
authorities remain #23 (stack, architecture, budgets), #25 (save lifecycle),
#42 (quests/dialogue), #44 (evolution/level-up), #48 (M1 spec), and #49 (M2
spec).

## Packages and dependency direction

```text
@pokeworld/web
  -> @pokeworld/adapters (browser-safe entry)
  -> @pokeworld/application
  -> @pokeworld/core

@pokeworld/content-pipeline (authoring/build side)
  -> @pokeworld/core
```

| Package | M2 responsibility |
|---|---|
| `@pokeworld/core` | Headless content schemas/handler contracts, the full Generation IX battle engine and all 961 handlers, progression, quests/dialogue, encounters, economy, world and map rules, the save v2 schema/validators and v1→v2 migration, the acquisition planner, U1–U21/S1–S16 matrix derivations, and asset/manifest types. Imports only `zod`; no Phaser, DOM, IndexedDB, Node, or network. |
| `@pokeworld/application` | One serializable `AppState`, typed commands, pure handlers/selectors, the app controller and command effects, autosave, new-game/starter orchestration, catalogs, save content facts, the full screen/settings/remapping/accessibility state, and save pins. No environment I/O. Its acceptance-only bridge, bootstrap loadout, deterministic seeds, and fault-injecting save port live behind `@pokeworld/application/acceptance`. |
| `@pokeworld/adapters` | Phaser overworld and battle scenes, the follower, React DOM overlays for the 27 screens, the IndexedDB save service, the audio service/backend, input bindings, the PWA/service-worker offline content service, and browser clock/random/id sources. |
| `@pokeworld/content-pipeline` | Canonical import, overrides, design merge, maps, quests, assets/audio manifests, the 312-starter placeholder derivation, slice-coverage and full handler/asset coverage, validation gates, and deterministic bundle emission. |
| `apps/web` | The playable shell: loads the built content manifest, composes the real catalogs, IndexedDB save service, audio, and UI, and renders the game. |

`pnpm arch:check` enforces the inward dependency matrix, forbids cross-package
relative imports, and rejects environment access in the headless layers.

## State ownership

- The application owns one serializable state tree (`AppState`). UI and scenes
  dispatch commands and subscribe to state; they never mutate gameplay state
  directly.
- Pure handlers reduce a command to the next state plus explicit effects
  (audio, save writes, catalogs). The controller executes effects; the battle
  engine, quests, capture, progression, and evolution rules stay in core.
- The overworld pauses while a battle runs rather than being destroyed; the
  battle result is committed atomically through the application and save
  service.
- The Phaser scenes are views: they receive snapshots and redraw. The
  overworld scene never dispatches commands or writes a save.
- Content is accessed only through the generated content manifest and
  `ContentSession`; there is no runtime directory scanning and no runtime fetch
  of authored content.

## Slice configuration and handler milestones

The slice is described by root IDs in `content/pokemon/design/slice.json`:
zones, gyms, quests, field tasks, shops, starter-kit items, and reward items.
No slice root list or derived count lives in rules, scenes, or UI.

Presentation facts are authored content as well: a zone record names its
`fieldMusicId` (the battle-end cue) and `battleBackdrop` (its #29 battle
stage), a habitat record names its `battleBackdrop`, environment art entries author a
`fallbackColor` used by the overworld's placeholder prop blocks, and the cast
entry marked `handoff` identifies the new-game handoff cast whose `scriptId`
and map placement are resolved from content. The bike/dash check is a fixed
core `FIELD_ABILITY_IDS` domain rule applied in an application selector, not
slice content, so scenes and UI carry no slice literal.

`pnpm slice:coverage` derives reachability from authored content: the zone's
wild appearances, the effective starter selection (slice coverage reads the
checked-in M1 pin), learnsets, abilities, forms, evolution outcomes gated by
obtainable items/conditions, slice item roots, and the 23-ball catch family.
It reports every reachable move, ability, and item handler. `pnpm validate`
defaults to the cumulative M2 gate; `pnpm validate:m1-gate` runs the pinned M1
gate and the same derivation in **M1 gate mode** (`--m1-gate`), which fails
on:

- `SLICE-ROOT-PENDING` — a configured root has no authored record;
- `SLICE-HANDLER-MILESTONE` — a slice-reachable handler is declared `M2`;
- `SLICE-HANDLER-UNDECLARED` — a slice-reachable handler has no declaration;
- `SLICE-HANDLER-UNIMPLEMENTED` — a slice-reachable handler has no runtime
  implementation;
- `SLICE-HANDLER-NONSLICE-M1` — a non-slice handler is declared `M1`;
- `SLICE-STARTER-SELECTION` — the pinned 27-species subset is not the
  starter-eligible primary wild set;
- `SLICE-DESIGN-MISSING` — the slice configuration is absent.

The rule is: every handler the slice can reach is declared `M1` and has a
registered implementation; every handler the slice cannot reach stays `M2`.
Slice coverage reads the checked-in **M1 pin** (`design/m1-gate.json`) for the
starter selection, so the 27-species contract is independent of the mutable
`design/starters.json` selection. Asset loading consumes the same pinned
starter-selection family input for M1/slice runs, so required starter
art/audio slots follow the pin; the cumulative M2 gate reads the live
selection.
Declarations live with the canonical handler contract
(`packages/core/src/content/handlers/`); implementations live in the same
registry and are listed in the per-family `*-implementations.ts` existence
lists consumed by coverage. A handler is never considered implemented just
because a declaration or test fixture exists. An authored item-design record
may carry `battleUse: true`; those item ids join item handler coverage as
runtime `use-item` handlers keyed by the item id even when the item's held
behavior is inert (`content/pokemon/design/items.json`,
`sliceCoverage.ts`). The marker is content data, not a code list. The M1
slice's reachable set is currently 122 move, 68 ability, and 41 item handlers
(231 total) — all declared `M1` and implemented; counts are derived and will
grow as M2/M3 content lands.

Ball handlers declare the `ballModifier` hook on their implementation. Catch
resolution dispatches that hook and holds no per-ball condition or formula
switch; the handler tests require every counted handler to supply at least
one runtime behavior (a hook or the ball-modifier hook), so a hollow stub
cannot pass the gate.

The cumulative M2 gate (`--m2-gate`, the `pnpm validate` default) derives the
full in-scope handler set
from content — bespoke move handlers, handler-bearing abilities, held-item
handlers, ball handlers, and design-declared `battleUse` items — and requires
every id to be declared and implemented (`M2-HANDLER-UNDECLARED`,
`M2-HANDLER-UNIMPLEMENTED`). It replaces milestone-label staging with
completeness, requires the full-pool starter selection
(`M2-STARTER-SELECTION`), and keeps the slice-root checks. Declarative-effect
moves and inert-in-singles abilities are explicit non-handler rows in the
derived behavior table. `pnpm coverage:handlers` reports the same scope,
declarations, implementations, gaps, and behavior table without blocking;
the M1 gate remains available, pinned to the checked-in M1 configuration.

## Save schema and recovery model

The save is the canonical full #25/#42/#48 snapshot, not a slice-only shape.
The current production schema version is `SAVE_SCHEMA_VERSION = 2`; version 2
adds the per-save player pins section. A pure v1→v2 migration defaults pins
empty. Immutable checked-in v1 and v2 fixtures and migration-chain tests cover
the chain, and a stored v1 snapshot is migrated in memory without rewriting
the row: the next successful write keeps the unchanged v1 snapshot as the
recovery copy. The schema (`saveSnapshotBodyV2Schema` in
`packages/core/src/save/snapshot.ts`) contains:

- `schemaVersion`, `contentVersion`, and a payload checksum;
- player name/money, bag/key/held items and TMs, party and boxes as Pokémon
  instances, every DexRecord, and all 94 unique slots;
- quests and flags, world flags/NPC/side-quest state, location, last healing
  point, time phase/progress, starter roll, chosen starter, and rival starter;
- badges/league progress facts, completion marks, playtime, and last-saved
  time;
- up to ten player pins (bare discovered map-site ids, at most one per
  location, no custom labels).

Derived state (weather, Dex counts, completion predicates, battle forms) and
device settings are never stored in the save. The save projects the earned
badge ids, so content can require one specific badge (`{ badge: "<id>" }`)
instead of only a badge count. A battle form is rejected by load validation.
All 94 unique species require a slot even though only Diancie is reachable in
M1; an acquired slot needs exactly one owned instance, an unacquired slot
needs none, and per-save form alternatives share one ledger.
Pins are validated against the authored map sites and the save's discovered
waypoints/POIs: unknown, undiscovered, duplicate, or over-limit pins refuse
the load into recovery. Pins are playable state, not device settings; they
persist through the accepted autosave triggers, manual save, and the
tab-hidden best-effort write, and add no autosave trigger. The Map overlay
places and removes pins on discovered locations and the keyboard-accessible
pin list lists every discovered location with the same ten-pin limit.
Flags must be declared in `flags.json`, except the derived `discovery.<id>`
flags written by a discovery effect: load validation accepts one when `<id>`
is an authored discovery, so recording a discovery needs no separate flag
declaration.

Storage and lifecycle (`packages/adapters/src/save/idb-save-service.ts` and
`packages/application/src/save/`):

- Three slots (`slot-1`…`slot-3`) with automatic labels; device settings live
  in a separate IndexedDB store.
- Each write commits an immutable snapshot row and the slot's active/recovery
  pointer in one transaction. The active snapshot plus the three most recent
  prior successful snapshots are retained as the recovery window.
- A failed, aborted, quota-limited, or unavailable write leaves the previous
  active snapshot and recovery window untouched and reports a truthful failure
  reason for retry.
- The checksum excludes the checksum field itself. On load the service checks
  schema version and checksum, refuses newer schemas, runs the pure migration
  chain, then runs content-dependent load invariants. A violation does not load
  gameplay state; it preserves the bad data for raw export and offers the
  recovery path.
- Export is one checksummed JSON envelope per slot; import inspects, migrates,
  and validates before writing a chosen slot. Recovery starts from the newest
  valid snapshot in the active-plus-recovery window.
- Autosave uses the shared snapshot path and the accepted trigger list:
  `zone-transition`, `battle-end`, `healing-rest`, `unique-acquisition`,
  `evolution`, `key-item-pickup`, `quest-beat`, `gym-league-milestone`, and
  `tab-hidden`. M1 adds no others. Manual save and autosave share the same
  service.
- New Game writes a starter-pending snapshot immediately with the six rolled
  species, abilities, and natures stored as values. Choosing the starter
  commits it as seen and caught, rolls the rival's starter, and moves to the
  handoff. The one domain acquisition operation commits the instance, unique
  slot, Dex update, quest state, and completion state in one write.

The full contract is covered by `tests/save-*.test.ts`, `tests/autosave.test.ts`,
`tests/idb-save-service.test.ts`, and `tests/acquisition.test.ts`.

## World, maps, assets, and audio

- **Maps.** Tiled `.tmj` sources under `content/maps/` (one map per file) are
  compiled at build time into typed runtime scene data. The game never parses
  Tiled files at runtime. Maps have ground/detail/overhead/object layers,
  validated object kinds, required site/spawn/transition rules, a 128×128 tile
  cap, a ten-light cap, and a per-map 1 MB gzip budget.
- **World state.** Visible spawn nodes (no tall-grass random encounters),
  fixed levels/rarities/weights/gates/respawn rules, waypoints/fog/fast travel,
  service interactions, field tasks, and local world changes are authored
  content and saved flags. No quest changes another quest's state.
- **Overworld presentation.** Ground/detail/overhead layers, y-sorted actors
  and props, lighting and weather draw from runtime map data. The ground layer
  can load the T0 environment tileset by tile type, and the player/NPC sheets
  load from T0 actor assets using each cast entry's `overworldSpriteRow`;
  map props/buildings use authored `artFrame` cells from whichever zone
  environment sheet the map names, with the sheet grid carried by the
  manifest's `spriteSheet` metadata and exposed as `environmentSheets`, so the
  scene holds no zone literal; flat-colour fallbacks apply where no frame is
  authored. Visible wild
  spawns use T2 PMD Idle sheets, whose frame grid and columns come from the
  manifest; rows 0/2/4/6 face down/left/up/right.
  The overworld follower is the saved party's active lead (the first
  non-fainted member, shared with the battle's first send-out): a y-sorted T2
  PMD actor trailing the player's recorded tile path by one tile, using the
  current form's sheet with the base-species and marker fallbacks. It hides in
  battle, full-screen menus, scripted beats, transitions, and field-ability
  traversal, reappears beside the player when free walk resumes, and adds no
  HUD, input, interaction, battle effect, or save field.
- **Pokédex, certificate, and credits (#119).** The Pokédex is the pause-hub
  screen backed by a content-derived catalog (`loadPokedexCatalog`): the full
  species roster with name/number search and seen/caught/type/generation/
  category filters, a detail view (identity, types, base stats, abilities,
  evolution, forms panel), and the 99-flag variant checklist. Forms are never
  separate completion entries; the count is caught / total species (1,025 in
  production), and missing M3 form art resolves through the shared menu
  sprite chain (dex → battle → `placeholder:art`). A completion mark newly
  added during play queues a transient acknowledgement; once the beat is safe
  (no battle, dialogue, post-battle box, evolution scene, menu, or blocker),
  the certificate opens reading the three marks and credits-seen. Each newly
  acknowledged mark also opens the certificate with a transient credits offer
  (`completionOffer`), so each completion re-offers the one shared roll
  without per-track save state. Dismissing the certificate's credits offer, or
  closing the credits screen, records the existing credits-seen field when it
  is not yet set and writes the current snapshot. Credits are skippable and
  replayable from the title and pause hub, show the save's species seen/caught,
  badges, main-quest chapters, and playtime, and never close the save. M3
  authors the three per-track acknowledgements and the shared credits-roll
  prose in the UI string catalog; no new save field, mark, or content family
  is added, and M4 finalizes the release credits/ASSETS package.
- **Assets.** `content/assets/manifest/*.json` carries stable logical IDs,
  provenance, license, local vendored files, fallback chains, audio metadata,
  and derived slice-form/UI/ball coverage. `content:build` copies local files
  and emits deterministic `ASSETS.md` and `OFL-NOTICES.md`. Runtime playback
  reads local files only; the source URL is provenance metadata.
- **Audio.** `createAudioService` implements the #21 playback contract:
  gesture unlock, no audio before a gesture, three-channel mix with master
  mute and accepted defaults, suspend/resume, 0.3–0.5 s crossfades, one-shot
  stingers, lazy music, preloaded SFX, on-demand cries, ambience, and fallback
  to placeholders. The current pack carries vendored TPC cries and CC0
  ambience, AI-generated first-build music/stingers/SFX, and the slice's
  synthesized cry fallback. World music and the matching ambience are selected
  from the authored map environment; see [m1-gate.md](m1-gate.md).
- **Interface art.** Pause menus resolve the T0 item-icon sheet for item rows
  and the web shell loads the OFL Silkscreen body font for titles, menu
  headings, bag names and shop actions.
- **Budgets.** `pnpm size:check` enforces the app shell ≤ 600 KB gzip, boot
  content ≤ 1 MB gzip, each runtime map chunk ≤ 1 MB gzip, the first-build
  audio package ≤ 20 MB raw over the frozen M1/M2 audio ids, and the Phaser
  no-physics guard from ADR-0002. The expanded audio corpus is reported
  separately as `full-audio` with no ceiling until the M4 measurement.
  The shell resolves Phaser's supported core entry plus the factories the
  two scenes use, keeping the no-physics build and the same guard.

## Interface and accessibility (M2)

- **27 screens/overlays.** `APP_SCREENS` holds the accepted set: title,
  save-list, name-entry, starter-select, handoff, intro, recovery, import,
  confirm-overwrite, confirm-delete, overworld, pause, pokedex, party, bag,
  storage, save-menu, exit-to-title, settings, download-all-content, map,
  journal, message-log, shop, healing, credits, and certificate. The
  transient battle, dialogue, tutorial, evolution-confirm, move-learning, and
  evolution surfaces are owned by the same command-driven state tree. The
  screen-art key set (`UI_SCREEN_ART_KEYS`) also has 27 entries covering the
  rendered surfaces, and the asset manifest requires every `ui:screen-*`
  backdrop. The M2 pass extended the 21 slice-minimum screens in place and
  added intro, Pokédex, download-all-content, credits, certificate, and
  tutorial callouts; there is no second UI path and no screen beyond this
  set.
- **Settings.** Device-level and available from title and pause, never in
  battle or cutscene. Controls (primary/alternate remapping, conflict
  detection, reset-to-defaults, fixed browser/DOM aliases), Audio
  (Music/SFX/Cries sliders with 70/80/70 defaults and master mute),
  Accessibility (text scale 100/125/150/200%, text speed
  Slow/Normal/Fast/Instant, auto-advance Off/Slow/Normal/Fast, reduced motion
  off by default, tutorial prompts/reset, stronger hints), Battle (Shift/Set
  style), and Offline. Device settings are stored outside the save and never
  migrate it.
- **Tutorial callouts.** The closed moment/surface contract and callout UI are
  complete; individual dismissal, global skip at New Game and in Settings, and
  reset are device-level and add no save field. The production first-hour
  catalog in `packages/application/src/tutorial/first-hour.ts` supplies the
  seven prompt families; action tokens resolve to the current primary bindings
  when a prompt is selected. The `first-control` prompt is location-scoped to
  Hearthplain/Starter Town through the trigger's optional zone/sub-area keys,
  so free control or a tutorial reset elsewhere does not offer it; the gate
  adds no save field. Tests also use a test-only fixture catalog.
- **Accessibility.** Every DOM surface exposes semantic names/roles/state and
  live announcements; core flows are keyboard-only with visible focus, no
  traps, no pointer-only action, and focus return; 200% text/zoom keeps
  essential controls unclipped; text/icon/shape cues accompany color; prompt
  action labels reflect the current primary binding; battle/dialogue/status
  text equivalents exist. The Phaser canvas overworld is explicitly not fully
  playable nonvisually, as accepted in #26.
- **Party, Storage, Bag, Map, Journal, Shop, and battle.** Party and Storage
  expose the full M2 actions (summary, reorder, forget, use item,
  give/take held item, rename, release, level-100 `Evolve`; box
  deposit/withdraw/move/search/rename/release); Bag covers
  medicine/balls/items/TMs/berries/key items with reuse, current-form TM
  legality, and the same filtered view in battle; the Map adds the ten-pin
  per-save overlay and accessible pin list; Journal and the last-100 message
  log are the derived projections; the Shop supports Buy/Sell with the full
  tier structure, 50% sell, and non-sellable key/unique items. Battle stays
  the single 2×2 command/move view with Bag/Party targeting, Shift prompt,
  and no pause/save in battle.

## Offline, PWA, and delivery (M2-19)

- **Installable PWA.** `apps/web/public/manifest.webmanifest` carries the app
  identity, standalone display, and local 192/512 PNG icons; `apps/web/index.html`
  links it. `vite-plugin-pwa` uses the `injectManifest` strategy to build the
  custom `apps/web/sw.js` worker with a precache of the production app shell
  (JS, CSS, HTML, icons, manifest, and registration script). The shell cache is
  versioned by the precache manifest and old shell caches are removed on
  activation.
- **Service worker caching.** The worker serves the app shell precache offline.
  For `/content/` requests it prefers the network and falls back to the active
  versioned offline pack, selected by the small meta pointer. Runtime responses
  are never written into the offline pack, so an online refresh cannot
  partially overwrite a complete pack. A waiting worker takes over on the next
  restart rather than replacing an open game mid-session.
- **Offline pack plan.** `buildOfflineContentPlan` in headless core derives the
  complete pack deterministically from the content manifest and asset family:
  `manifest.json`, every unique chunk hash, and every unique local asset file.
  `offlineContentState` classifies the pack as not downloaded, incomplete,
  current, or an available update. Cache Storage identities live with the
  browser adapter (and are mirrored in `apps/web/sw.js`), not in headless core.
- **Download All Content.** `createOfflineContentService` in the browser adapter
  fetches the plan into a staging cache, verifying the manifest content version
  and every chunk's content hash, copies the complete pack into a cache named
  for its content version, and only then moves the meta pointer the worker
  reads. A failure or cancellation during fetch, copy, or the pointer write
  leaves the previous pack active and keeps the version's verified staging
  cache, so the next attempt resumes from the staged files; obsolete version
  caches are removed after the switch. Updating or clearing the pack only
  touches Cache Storage, never IndexedDB saves. The status also reports whether
  the active service worker has the app shell ready, so Download All Content
  cannot claim offline boot is ready before the worker is active.
- **Settings and screen.** The Settings Offline section and the
  `download-all-content` screen (reachable from the title menu and Settings)
  share one panel that shows the current/update state, the pack's file and
  content-chunk size, and the Download All Content and Remove Offline Content
  actions.
- **Static build.** `pnpm build:static` (part of `pnpm build`) assembles
  `.generated/static` with the production shell and the content bundle under
  `content/`, deterministically and without timestamps. `pnpm static:serve`
  serves it with a plain Node static server, and the existing app-shell and
  content budgets are unchanged.
- **Coverage.** `tests/offline-content-plan.test.ts`,
  `tests/offline-content-service.test.ts`, `tests/offline-content-version.test.ts`,
  `tests/ui-offline.test.tsx`, `tests/pwa-manifest.test.ts`, and
  `tests/static-build.test.ts` cover the plan, cache/update/failure/clear
  behavior, save isolation, content-version/save-schema interaction, the
  Settings and screen actions, the manifest, and the deterministic static build
  and server.

## Test seams and proofs

M1 and M2 tests sit at the seams named in #48 and #49: the content pipeline
(authored inputs in; validated chunks/manifests/reports out), the headless
rules (serializable state plus commands in; deterministic results out), the
save service (snapshot plus storage port in; atomic snapshots/recovery/export
out), the production-built browser (real app and IndexedDB in; the completed
slice journey out), and the acceptance build (the bridge and fault-injecting
save port in; slice plan and matrix evidence out).

- `tests/slice-coverage.test.ts`, `tests/validation-gate.test.ts`,
  `tests/map-content.test.ts`, `tests/asset-manifest.test.ts`, and
  `tests/quest-content.test.ts` cover the pipeline and its negative cases.
- `tests/m2-final-gate.test.ts` verifies the default M2 gate, the pinned M1
  gate, the 27 screens/save v2/matrix contracts, and the acceptance plan
  record; the per-area tests are listed in [m2-gate.md](m2-gate.md).
- Battle, progression, quest, save, world, and UI tests use deterministic RNG
  and fixtures; negative cases assert the intended code/location.
- `apps/web` composes the real IndexedDB save service and real content in
  `main.tsx`. The production build has no test-only acceptance bridge, no
  window debug hook, and no bypass of a real
  acquisition/battle/save/validation step. The separate acceptance mode
  (`apps/web/dist-acceptance`) adds the bridge, deterministic session streams,
  bootstrap loadout, and fault-injecting save port behind the
  `@pokeworld/application/acceptance` subpath; the release scan enforces their
  absence from production artifacts. The content-derived slice acquisition
  plan is derived by a pure planner in `@pokeworld/core`
  (`acceptance/acquisition-plan.ts`) so the content pipeline and the acceptance
  pilots share one implementation; the pipeline validates the plan and records
  it with its hash in the acceptance manifest. See
  [acceptance.md](acceptance.md). The
  #95 production Chromium journey is the browser smoke for the gate.

## M1 handoff to M2 (historical)

M1 leaves the following contracts in place so M2/M3 add content and rules
without a slice migration or rewrite:

1. **Save schema and IDs.** Keep the canonical content IDs. The M1 save shape
   is preserved; M2-03 adds the per-save pins section in schema version 2
   with a pure v1→v2 migration. Later milestones add content, not a
   migration, unless an ID is removed or renamed. The full save shape, all 94
   unique slots, quests/flags, starter roll/rival starter, badges/league
   facts, and completion marks are already present.
2. **Starter pool.** `design/starters.json` `selection` is `{ "kind": "all" }`
   (M2, #126); the pool records and save shape did not change. The checked-in
   M1 pin still keeps the 27-species contract for the M1 gate and slice
   coverage.
3. **Handlers.** Implement the remaining rules/moves/abilities/items/forms and
   mark every newly slice-reachable handler `M1` with a real implementation;
   keep non-reachable handlers `M2`. Do not replace the handler registry with
   content-specific branches.
4. **Content.** Add maps, quests, shops, field tasks, species/forms, dialogue,
   and assets through the same canonical → override → design pipeline and the
   same `design/slice.json` root/coverage mechanism. No second content source
   or slice-only save format is introduced.
5. **UI and accessibility.** M2 adds the full screen set, remapping, text
   scaling/speed, reduced motion, stronger hints, and the accessibility pass
   on top of the same command-driven state tree. The slice-minimum screens do
   not hold private gameplay state. Every DOM surface exposes semantic
   names/roles/state and live announcements; the Phaser canvas overworld is
   explicitly not fully playable nonvisually, as accepted in #26.
6. **Acceptance.** M2 adds the U1–U21/S1–S16 matrices and headless/browser
   acceptance layers. The M1 PR smoke remains the production-browser gate.

The art pack (#85), first-build audio pack (#86), and authoring-velocity
log (#87) are M1 prerequisites, not M2 work; their status is recorded in
[m1-gate.md](m1-gate.md).

## M2 handoff to M3

M2 closes with the systems and contracts M3 builds on:

1. **Rules and content contract.** All 961 in-scope handlers, 600 item rows,
   522 evolutions, 99 variant-flag / 19 battle / 4 per-save-alternative forms,
   25 natures, three AI tiers, and the full 312-species starter pool are live.
   M3 adds the 93 Legendary/Mythical quest handlers and world content on the
   same code-owned handler contract; it does not need generic rule, item,
   form, or starter work.
2. **Save contract.** Schema v2 (the full canonical save plus up to ten
   per-save pins, with the pure v1→v2 migration and immutable v1/v2 fixtures)
   is the canonical shape. M3 adds content and routes, not a migration, unless
   an ID is removed or renamed. The 94 unique-slot ledger, quests/flags,
   starter roll, badges/league facts, and completion marks are unchanged.
3. **Content and pipeline.** M2 added no zones, sub-areas, maps, wild entries,
   quests, side content, trainers, gyms, or other world content; Hearthplain
   remains the only authored world content. M3 authors maps, quests, shops,
   field tasks, species/forms, dialogue, and assets through the same
   canonical → override → design pipeline, map compiler, quest schema, and
   asset/audio manifests. Test fixtures remain test-only.
4. **Interface.** The 27-screen set, the Settings sections (Controls, Audio,
   Accessibility, Battle, Offline), remapping, text controls, reduced motion,
   stronger hints, tutorial callouts, DOM screen-reader semantics, the
   follower, Pokédex, credits/certificate, and Download All Content are in
   place. M3 authors the first-hour tutorial prompt content, completion/
   credits content, and remaining world/screen content on these same screens.
5. **Offline/PWA.** The installable PWA, service worker, complete offline pack,
   and downloadable static build are built and proven offline in Chromium and
   Firefox on slice content. M4 measures the full offline-media ceiling and
   packages the release installable PWA/static ZIP; M3 supplies the content
   the pack carries.
6. **Acceptance.** The acquisition planner, U1–U21/S1–S16 matrices, headless
   pilot, and Chromium/Firefox browser pilot are parameterized by content
   scope and green on the slice content with exact `pending-content` sets.
   M3 supplies the full 1,025-species / 99-flag / 94-quest plan and matrices
   and the remaining acceptance content; M4 repeats the gate as the release
   gate.
7. **Gates and CI.** `pnpm validate` is the cumulative M2 gate;
   `pnpm validate:m1-gate` stays pinned to the M1 configuration. The PR gate
   stays offline (M2 gate, pinned M1 gate, tests, build/size, production
   Chromium smoke), and the nightly workflow runs the headless then
   Chromium/Firefox acceptance lanes with evidence artifacts and no automatic
   retry. M3/M4 are separate milestone records and are not authorized by M2.
