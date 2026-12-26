# 22 — Build plan: sequencing, milestones, content budget, and effort

**Ticket:** [Build sequencing, milestones, content budget, and effort estimate](https://github.com/Kedy1ykh/pokemon_world/issues/45) · **Status:** resolved 2026-12-23; first calibration checkpoint recorded 2026-12-26

This note records the planning decisions accepted in #45: the path from the resolved blueprint to an implementable build. It is a planning artifact, not implementation — it writes no code, no game content, no implementation tickets, and no release date. The design decisions it builds on all live in their own tickets; this note only fixes sequence, gates, budget, and effort.

Inputs: the map, every resolved scope decision, and [End-to-end acceptance tests for all-species obtainability, Legendary uniqueness, and save integrity](https://github.com/Kedy1ykh/pokemon_world/issues/43). The plan starts from the repository state at resolution: blueprint notes and research only — no package manifest, source tree, content directory, data snapshot, or CI configuration yet.

## 1. Decisions accepted

- **Team and capacity baseline.** One owner-developer, part-time (~15 focused hours/week, 0.375 FTE), with AI coding tooling for engineering-language work. No paid staff and no fixed release date. Effort is reported in **person-weeks** (1 pw = 40 focused hours) so it rescales to any capacity. Commissioned audio is the only planned cash outlay and is shown separately; its price is not estimated here.
- **Plan endpoints.** The first vertical slice (M1) and the content-complete build (M3), with M0 Foundation, M2 Systems complete, and M4 Release candidate as gates on the way. Effort headlines cover M1 and M3 as #45 asks; M4 is the release gate.
- **First vertical slice.** The **Hearthplain slice** (§2), not the whole first-hour belt.
- **Slice starter pool.** A temporary **27-species slice pool** — the starter-eligible species already in Hearthplain's wild entries — for M1; the full **312-species** starter pool switches on at M2.
- **Slice audio.** M1 carries the full [Audio direction and sourcing](https://github.com/Kedy1ykh/pokemon_world/issues/21) first-build audio package, superseding the earlier two-cue shorthand.
- **Sequencing.** Risk-first engineering and region-first content: data/validation foundation → vertical slice → systems complete → content in playable-region waves → release candidate.
- **Milestones.** Five gates, M0–M4. M2 is content-neutral for world content; M3 is the single content build-out; M4 adds no content.
- **Content budget and effort grid.** Recorded in §4 and §5.
- **Capacity baseline.** Keep the solo part-time baseline; record the resulting calendar and the FTE conversion table; put no release date or target horizon in the plan.
- **Calibration.** Measure content-authoring velocity at the end of M1 and after the first-hour belt wave (M3 wave 1), and re-baseline the M3 content row before scaling. No separate contingency buffer: the high column is the envelope.

## 2. The first vertical slice (M1): Hearthplain

The slice is **Hearthplain end-to-end**, using only the content needed to prove each system and the authoring path. Player-facing content:

- **New game.** Three save slots; the six-starter roll from the **27-species slice starter pool** (Pidgey, Rattata, Doduo, Drowzee, Eevee, Mareep, Skitty, Electrike, Bidoof, Patrat, Lillipup, Minccino, Deerling, Bunnelby, Fletchling, Flabébé, Spritzee, Swirlix, Pikipek, Skwovet, Rookidee, Gossifleur, Wooloo, Milcery, Sprigatito, Fidough, Smoliv — the starter-eligible primary wild entries of Hearthplain, derived from the roster and wild-level tables); six distinct species shown together with no reroll; starter at level 5 with rolled ability and nature and its canonical level-≤5 moves; the Archivist's starter handoff with the starter kit (10 Poké Balls, 5 Potions, 3,000₽) and the Pokédex.
- **World.** Hearthplain's four sub-areas — Starter Town (the Hearthmark, the Archivist's archive and starter lab, healing/shop, Marlow's gym), Millrace Run, Quarry Stair, and Old Barrow — walkable in the chosen 2.5D direction, with the zone's 35 wild entries; the three Hearthplain lairs as visible sites (Quarry Stair is the one entered); the Hearthplain field-healing point; waypoint discovery and the fog-of-war map; the bike/dash task at Millrace Run. Glimmerwood and Mirewood Basin stay out of the slice.
- **Loop.** Wild encounter → complete single battle → capture → level-up → one evolution → save/reload/export → journal and message log.
- **Content proofs.** One Hearthplain side quest — the Orris seed-crate Request — with its journal entry, flags, and reward; Marlow's gym (Normal, top level 10) with its authored team and battle plan; Diancie's four-beat quest at Quarry Stair (the Carbink dance, the Diamond Storm, the Heart-Cut confrontation and capture), including the unique-slot save behavior and the retryable unique retreat.
- **Presentation.** The hybrid visual direction, one shared battle backdrop, the GBA-style dialogue box (no character portraits), the 18 type badges, 6 status badges, 23 ball sprites, basic item icons, and one OFL font.
- **Audio.** The #21 first-build minimum: 5 loops (title/Troth theme, Hearthplain field cue, shared town cue, wild battle, trainer battle), 1 victory stinger, 16 signature one-shots, 2 CC0 ambience beds, and TPC cries plus the fallback bank for the slice's species.
- **Technical.** IndexedDB saves with atomic snapshots and last-3 recovery; export/import; the PR smoke (production-build Chromium); slice domain and headless tests; and an authoring-velocity log for the slice's content.

**What the slice must prove.** That the full risky spine works end-to-end on one save: the data spine (species, forms, moves, learnsets, encounters) into a complete battle engine with the real presentation layer; 2.5D overworld, dialogue, journal, and quest schema + code-owned handler; the save contract under a unique capture and a gym; the T0/T1/T2 art and audio pipelines; and a measured authoring velocity for the content path (Q7 calibration).

**Exit criteria.**
- A browser session can complete every item above on one save, with the PR smoke and slice tests green.
- The 27-species pool and the full 312-species pool are isolated by configuration, so M2 flips the pool without content changes.
- The slice's measured content-authoring velocity is recorded and filed as the first calibration checkpoint.
- The slice content is included in the acceptance plan from the start; no slice-only save format or content shortcut survives into M2.

**Not in the slice:** Glimmerwood and Mirewood, the Climb/Swim-Dive/Glide tasks, the main quest, the League, Wren's rival battles, the full 312-species starter pool, the other 93 Legendary/Mythical quests, the other 30 side quests, the other 7 gyms, the 30 supporting cast, the 8 Glasshouse exhibits, the full audio catalogue, and the full art/icon corpus. Those are M2/M3 scope.

## 3. Sequencing and milestone gates

### M0 — Foundation (the data spine)

Repository and toolchain scaffold (strict TypeScript, Phaser, Vite, Tiled, Node/pnpm pinning from [Engine, architecture, and offline delivery](https://github.com/Kedy1ykh/pokemon_world/issues/23)); the pinned PokeAPI/Showdown import; field-level overrides and the design layer (starter pool, encounters, item economy, limits); schemas and Zod validation; the headless-core skeleton; the PR CI gate.

**Gate:** the whole [Pokémon and battle data model](https://github.com/Kedy1ykh/pokemon_world/issues/24) validates and loads deterministically — **1,025 species; 1,143 form records; 778 moves; 295 abilities; 600 item rows; 23 balls; 277 TMs; 522 evolution outcomes; 25 natures; 18×18 type chart; 487 wild entries / 833 appearances; 312-species starter pool; 8 Glasshouse exhibits; 94 unique species; 4 form alternatives; 99 variant-flag forms** — with provenance checks, deterministic import, and headless skeleton tests green. The quest schema and its 16 blocking codes are scaffolded here and enforced as the corpus arrives; the single-save acquisition-plan validator lands with the acceptance tooling (M2). No player-facing content, art, or audio production.

**What it proves:** the data and validation spine every later stage builds on.

### M1 — Hearthplain vertical slice

As specified in §2.

**Gate:** §2 exit criteria. **Expected 37 pw (26–52).**

### M2 — Systems complete

Content-neutral for world content; the slice's content remains the only content in play.

- **All rules live:** the full Generation IX single-battle ruleset; all **778 moves** and **295 abilities** implemented and tested; 23 balls; 600 item rows (204 held items, 198 obtainable); 522 evolution outcomes; all 99 persistent forms, 19 battle forms, and 4 form alternatives; all 25 natures; three AI tiers; and the full **312-species starter pool**.
- **All presentation and interface:** all ~27 screens/overlays (title, save list/import, naming, starter selection, intro, pause hub, Party, Pokédex, Bag, Storage, Map, Journal, Shop, healing, battle command panel, dialogue box, message log, save, settings, download-all-content, credits, certificate, recovery, tutorial callouts, evolution confirm, move-learning overlay, evolution scene); the 7 remaining battle backdrops; full UI art; keyboard/mouse remapping, text scale/speed/auto-advance, reduced motion, stronger hints, and DOM screen-reader semantics.
- **Save, offline, audio:** the full 3-slot save lifecycle, active + 3 recovery snapshots, migrations, export/import, corruption paths; PWA plus downloadable static build and full offline download; audio playback/mix and the remaining commissioned batches launched so M3 delivery is not blocked.
- **Harnesses:** the U1–U21 unique-slot matrix and S1–S16 save-integrity matrix; Vitest/fast-check/fake-indexeddb suites; the headless and browser acceptance layers and the PR/nightly CI gates; the full content manifest.

**Gate:** every rule and handler implemented and tested; all ~27 screens; the U/S matrices and the three acceptance layers pass on the slice's content; the 312-species starter pool and all form rules are live; no content feature requires system work in M3.

**What it proves:** no missing mechanic — M3 is content at scale on a stable system. **Expected 46 pw (35–62).**

### M3 — Content complete

The single content build-out, in four waves plus close-out:

1. **Wave 1 — first-hour belt completion.** Glimmerwood and Mirewood Basin (2 zones, 8 sub-areas, 67 wild entries / 101 appearances, 6 lairs); the remaining 8 of the 9 first-hour side quests (including the 3 Site trials / mini-bosses Dabney, Lark, and Minter); the Climb, Swim/Dive, and Glide tasks; Glimmerwood's gym (Tansy); Wren's 0-badge battle; the first-hour tutorial prompts complete. This wave closes with the second authoring-velocity checkpoint.
2. **Wave 2 — remaining world in level-band/route order.** Harborline, Cinderworks, Sunscar Badlands, Cinder Caldera, Canopy Reach, Frostveil Highlands, Wayfarer Ruins, Tideglass Archipelago, Spireward Range, Skyreach Spires, Deepreach, then The Seam. Adds 11 zones + 3 Seam layers, 45 sub-areas + 4 instanced interiors (Glasshouse and the Warp, Rift, and Inverse), 385 wild entries / 697 appearances, 33 lairs + 3 Seam layers, 22 standard side quests (+ up to 3 optional Site trials to the ceiling), 6 gyms, the 12 ordinary trainer classes / 96 rosters, the 8 Glasshouse exhibits, and the remaining landmarks, routes, waypoints, shops, and gates.
3. **Wave 3 — remaining 93 Legendary/Mythical quests, in nine generation batches.** Gen I 5, II 6, III 10, IV 14, V 13, VI 5, VII 16, VIII 12, IX 12; 425 beats; 93 confrontation rooms; all 93 unique slots. (Diancie was the slice's one quest.)
4. **Wave 4 — main quest, League, rival, Champion.** The main quest's 6 beats (including the field-lead battle), the League gauntlet (Elite Four + Champion Tarn), Wren's remaining four rival battles, and the completion acknowledgements and credits content.
5. **Close-out.** Final content audit, balance, full acceptance runs, and bug triage.

**Gate:** every content quantity in §4 present; all three acceptance layers green (single-save acquisition plan, headless pilot, Chromium + Firefox offline browser pilot); all PR/nightly/release gates pass; no content placeholders beyond the documented fallbacks; authoring velocity re-baselined after wave 1.

**What it proves:** the complete game. **Expected 98.9 pw (64.5–137.8)** — the single largest milestone.

### M4 — Release candidate

No new content. Set the **measured full offline-media ceiling** from the content-complete asset manifest (the map's release-stage fog item); measure payload and performance (shell ≤600 KB gzip, boot ≤1 MB gzip, map ≤1 MB gzip, audio 20 MB first build / 130 MB full, 60 fps at 1920×1080, load and save budgets); run the browser matrix (Chromium + Firefox; WebKit informational); complete credits/ASSETS/manifest and `CONTRIBUTING.md`; run the release checks; verify the acceptance bridge is absent from the release build; produce the installable PWA and downloadable static ZIP.

**Gate:** release checks pass, budgets are measured and recorded, credits/manifest are complete, and offline completion is proven in Chromium and Firefox.

**What it proves:** shippable. **Expected 15 pw (10–23).**

### Milestone summary

| Milestone | What it must prove | Content added | Expected pw (low–high) |
|---|---|---|---:|
| M0 Foundation | Data spine validates and loads deterministically | none (data/validators only) | 12 (9–17) |
| M1 Hearthplain slice | The full risky spine on one save | Hearthplain slice | 37 (26–52) |
| M2 Systems complete | No missing mechanic | none (world content) | 46 (35–62) |
| M3 Content complete | The complete game | all remaining content | 98.9 (64.5–137.8) |
| M4 Release candidate | Shippable | none | 15 (10–23) |
| **Total** | | | **208.9 (144.5–291.8)** |

## 4. Content budget by milestone

Additions per milestone; "—" means nothing new.

| Item | M0 Foundation | M1 Hearthplain slice | M2 Systems | M3 Content | M4 RC |
|---|---|---|---|---|---|
| Zones | — | 1 | — | 13 | — |
| Maps (61 counted + 94 quest rooms) | — | 4 sub-areas + 1 lair room (+ service interiors) | — | 53 sub-areas + 4 instanced interiors + **93 lair rooms** (+ service interiors) | — |
| Lairs / Seam layers used | — | 1 | — | 44 (41 lairs + 3 Seam layers) | — |
| Wild entries / appearances | 487 / 833 imported + validated | 35 / 35 | — | 452 / 798 | — |
| Species | 1,025 validated | Hearthplain set + 27-species slice pool | full 312 starter pool enabled | all 1,025 obtainable; 99 variant flags | — |
| Legendary/Mythical quests / beats | — | 1 / 4 (Diancie) | — | 93 / 425 | — |
| Side quests | — | 1 | — | 30 (+ up to 3 ceiling) | — |
| Main quest | — | — | — | 6 beats | — |
| Gyms / other trainers | — | 1 gym (Marlow) | — | 7 gyms; Elite Four + Champion; 5 rival battles; 12 classes / 96 rosters; field-lead; 3 mini-bosses | — |
| Supporting cast | — | — | — | 30 / 94 dialogue states + battle lines | — |
| Glasshouse | — | — | — | 8 exhibits | — |
| Audio | — | #21 first-build package | commission remaining batches | 19 loops, 2 stingers, 24–44 SFX, 1,025 fallback cries | — |
| Art | — | Hearthplain T0 art; slice T1/T2 manifest; battle UI | 7 backdrops; full UI art | 13 zones' environment art; ~80 human sprites; full icon + manifest coverage | — |
| Acceptance | validators + CI | slice tests + PR smoke | U1–U21, S1–S16; headless + browser layers | all three layers green | offline ceiling, perf/payload, release checks |

Notes:
- The **94 confrontation interiors** (named rooms/pockets/states inside lairs and Seam layers, one per Legendary/Mythical quest) are not part of the 61 map units (57 sub-areas + 4 instanced interiors). The slice carries one (Quarry Stair's Heart-Cut); M3 carries 93. Small service interiors (gym, lab, shop, healing rooms) are also authored rooms outside the 61 and are counted in content-authoring effort, not in the map-unit totals.
- The 61 counted map units = 57 overworld sub-areas + 4 instanced interiors (Glasshouse + Warp/Rift/Inverse). The belt's 12 sub-areas (4 per belt zone) split M1 (4) / wave 1 (8); the other 45 sub-areas and all 4 instanced interiors land in wave 2.
- The first-hour belt's 9 side quests split 1 (slice) + 8 (wave 1); the remaining 22 standard side quests land in wave 2; the 3 optional Site trials to the 34 ceiling are open content, not required for completion.
- The 94 Legendary/Mythical quests split 1 (slice, Diancie) + 93 (wave 3); the M3 beat count 425 = 429 − 4.

## 5. Effort estimate

### Grid

Person-weeks (1 pw = 40 focused hours), low / expected / high.

| Workstream | M0 | M1 | M2 | M3 | M4 | Total |
|---|---|---|---|---|---|---:|
| Engineering | 6 / 8 / 11 | 11 / 15 / 20 | 24 / 30 / 39 | 18 / 27 / 37 | 3 / 5 / 7 | 62 / 85 / 114 |
| Content authoring | 2 / 3 / 4 | 3 / 4 / 6 | 0 | 2.5 / 3.9 / 5.8 | 2 / 3 / 5 | 9.5 / 13.9 / 20.8 |
| Art (T0 + manifest) | 0 | 7 / 11 / 15 | 4 / 6 / 9 | 26 / 41 / 56 | 1 / 2 / 3 | 38 / 60 / 83 |
| Audio (commissioned) | 0 | 3 / 4 / 6 | 3 / 4 / 6 | 12 / 18 / 26 | 1 / 1 / 2 | 19 / 27 / 40 |
| QA / acceptance | 1 / 1 / 2 | 2 / 3 / 5 | 4 / 6 / 8 | 6 / 9 / 13 | 3 / 4 / 6 | 16 / 23 / 34 |
| **Total** | **9 / 12 / 17** | **26 / 37 / 52** | **35 / 46 / 62** | **64.5 / 98.9 / 137.8** | **10 / 15 / 23** | **144.5 / 208.9 / 291.8** |

### Drivers of the expected column

- **Engineering (85 pw).** M0 8: toolchain/CI, import, schemas, validators, skeleton. M1 15: slice systems. M2 30: all rules, moves, abilities, items, forms and handlers (~13); interface and accessibility (~6); save/offline (~4); forms/quest engine/validators (~4); harnesses and CI (~3). M3 27: 93 quest handlers (~11), content integration (~8), acceptance fixes (~8). M4 5: release engineering, budgets, browser matrix.
- **Content authoring (13.9 pw).** M0 3: overrides and data curation. M1 4: slice. M3 3.9: the original 63 pw driver mix — 93 Legendary/Mythical quest scripts and data, 30 side quests, main quest, supporting cast + battle lines, map assembly including 93 lair rooms, encounters/trainers/items/shops placement, curation, balance — scaled by the first M1 checkpoint's 0.0625 ratio. M4 3: final content polish.
- **Art (60 pw).** M1 11: Hearthplain T0 art, slice T1/T2 manifest, battle UI. M2 6: 7 backdrops, full UI art. M3 41: 13 zones' environment art (~17), ~80 human sprites (~14), icons (~3), manifest/coverage (~3), rooms and polish (~4). M4 2.
- **Audio (27 pw, commissioned).** M1 4: first-build package. M2 4: batches in flight. M3 18: remaining 19 loops, 2 stingers, 24–44 SFX, full 1,025 fallback cry bank. M4 1. Cash cost is separate and unestimated.
- **QA / acceptance (23 pw).** M0 1: test design. M1 3: slice regression. M2 6: U/S matrices and the three acceptance layers. M3 9: full content QA and acceptance runs. M4 4: release validation.

### Assumptions and limits

- These were **planning estimates**, not measured rates: no time, benchmark, or pricing data existed in the blueprint. The first M1 checkpoint (2026-12-26) re-baselined the M3 content-authoring row from an owner-reported retrospective estimate; the other rows remain planning estimates, and the first-hour-belt checkpoint retests them.
- **1 pw = 40 focused hours**; the grid is delivery effort, not elapsed time.
- **Engineering assumes AI coding tooling.** These estimates were built when writing and art were human-authored under [Fan-project asset stance and distribution](https://github.com/Kedy1ykh/pokemon_world/issues/10) and audio was commissioned under [Audio direction and sourcing](https://github.com/Kedy1ykh/pokemon_world/issues/21). #10 and #21 now permit AI-generated or AI-assisted art, music, and writing (amended 2026-12-25). #87 has now re-baselined only the M3 content-authoring row, from owner-reported retrospective M1 hours; the AI-affected art and audio rows were not re-baselined and are explicitly deferred (see §7).
- **The high column is the envelope.** No separate contingency buffer is added.
- The build starts from zero implementation (the repository holds the blueprint and research only).
- Commissioned audio's 27 pw is external production effort, not owner hours; the owner's commissioning/review time is small and absorbed in the milestones.

### Capacity conversion (accepted baseline)

At the accepted baseline (one owner-developer, ~15 focused h/week ≈ 0.375 FTE), the re-baselined expected 208.9 pw is ~10.7 years; the low–high range is ~7.4–15.0 years. M1 (37 pw) is ~1.9 years at that baseline; content-complete (M0–M3 = 193.9 pw) is ~9.9 years. Commissioned audio runs in parallel and does not consume owner hours.

| Capacity | Expected | Low–high |
|---|---:|---:|
| 0.375 FTE (~15 h/week, accepted baseline) | ~10.7 years | ~7.4–15.0 years |
| 0.5 FTE (~20 h/week) | ~8.0 years | ~5.6–11.2 years |
| 1 FTE (~40 h/week) | ~4.0 years | ~2.8–5.6 years |
| 2 FTE | ~2.0 years | ~1.4–2.8 years |
| 3 FTE | ~1.3 years | ~0.9–1.9 years |
| 4 FTE | ~1.0 years | ~0.7–1.4 years |

These are conversions of the same effort grid, not schedule commitments; no release date or target horizon is set. Capacity is the lever: scope is locked by the map's decisions, so shortening the calendar means adding capacity, not removing scope.

### Calibration checkpoints

- **End of M1 (recorded 2026-12-26):** the owner reported 2 focused hours for each of the five required buckets (10 h total) on a retrospective basis. Against the planned 4 pw (160 h) expected, the 0.0625 ratio re-baselined the M3 content-authoring row from 40/63/92 to 2.5/3.9/5.8 pw. The method, limits and full arithmetic are in [docs/m1-authoring-velocity.md](../docs/m1-authoring-velocity.md).
- **After M3 wave 1 (first-hour belt):** count actual hours for the belt's content; re-baseline the remainder of waves 2–4.
- Both checkpoints update this note or its successor rather than hiding the revision in a status report.

## 6. Deferred, contingent, and unestimable

- **Audio commission price and lead time.** #5 says obtain quotes; #21 fixes the package but not the price. The 27 pw production effort is estimated; the cash cost is not.
- **Art commission cost**, if T0 art is ever commissioned instead of owner-made: not estimated.
- **Content-authoring velocity.** The first M1 checkpoint is an owner-reported retrospective estimate, 10 h for the slice, which re-baselined the M3 content row to 3.9 pw expected; the method is in [m1-authoring-velocity.md](../docs/m1-authoring-velocity.md). The first-hour-belt checkpoint must still measure velocity at scale; 22 of 31 target side quests are not yet authored beyond the 9 first-hour quests, and the main quest exists only as one chapter fixture. Final dialogue volume is unknown until drafting.
- **Full offline-media ceiling.** The map's sole remaining "Not yet specified" item: set once the first content-complete asset manifest is measured, before public release (M4).
- **Runtime performance.** No hands-on benchmarks exist (FPS, load, memory, map-size validation); measured at the M4 release gate.
- **Asset manifest total payload.** Per-set coverage and average sizes are measured; the shipping total is not.
- **Asset sourcing details.** Item-icon strategy for the 600-row item set; ball-sprite sourcing tier; core-cast/player sprite count; final OFL font family.
- **Placement below the layout layer.** Per-appearance spawn nodes, `spawnAnchorId` values, item pickups, shop stock, and individual ordinary-trainer placement; estimated as placement work, counts not fixed.
- **Release date and target horizon.** Not set; only the capacity conversion table is recorded.
- **Implementation backlog.** No per-task breakdown, assignments, or implementation tickets are produced here; implementation remains out of scope for the map.

## 7. Risks and levers

- **Calendar is the headline risk.** The accepted solo part-time baseline implies a ~10.7-year expected build (range ~7.4–15.0). The plan records that plainly rather than treating it as a schedule commitment; the FTE table shows the lever.
- **The art, audio, and writing estimates assumed human authorship or commission.** The M3 content-authoring row was re-baselined at the M1 checkpoint from owner-reported retrospective hours; the art and audio rows were not rescaled and remain provisional. Art and content authoring together are 73.9 of the 208.9 expected person-weeks, and audio is a separate 27 pw commission row. #10 and #21 now permit AI-generated or AI-assisted art, music, and writing (amended 2026-12-25), so the art/audio rows may still be far off; they must be re-baselined separately before the plan is treated as current.
- **The first-hour belt is the calibration gate.** If measured authoring velocity is worse than the re-baselined 3.9 pw M3 content row implies, the correction happens before the zone and quest waves, not after them.
- **Audio lead time and price are unverified.** Obtaining quotes early in M1 de-risks the only planned cash outlay and the commissioned lead time.
- **Known asset gaps are handled by the manifest/fallback chain** settled in #10/#18/#27: 60 missing PMD overworld entries, the Xerneas animated-sprite gap, the 14 Gen-9 static fallbacks, and the 99-form art coverage are placeholders/fallbacks, not scope changes.
- **One-owner continuity.** The baseline has no redundancy; the milestone notes are the handoff, and the M0/M1 artifacts (schemas, manifest, velocity log) are the contracts a second contributor would pick up.
- **Scope is fixed by the map.** Any scope reduction is a new destination-level decision, not a lever inside this plan.

## 8. Handoff

This plan ends at decisions. Implementation is a separate effort and is out of scope for the map; the first implementation step implied is M0 Foundation. The map's only remaining "Not yet specified" item is the release-stage full offline-media ceiling, to be measured in M4. The first M1 checkpoint re-baselined the M3 content-authoring row; the second checkpoint re-baselines the remainder after the first-hour belt wave.
