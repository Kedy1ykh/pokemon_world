# Content pipeline (M0 foundation, M1 Hearthplain slice, and M2 systems complete)

This note records the production content pipeline: pinned PokeAPI and Pokémon
Showdown snapshots become the generated content that later families build on,
and M1 adds the authored Hearthplain slice content, derived slice coverage, and
the strict M1 gate. M2 adds full-roster handler/asset coverage, the
312-starter placeholder derivation, the checked-in acceptance plan, and the
cumulative M2 gate that `pnpm validate` now defaults to. It is an
implementation note, not a new design decision.

M0-02 admitted the base tables: the 18 types, the 18×18 type chart, the 25 natures, and the battle-rules input facts. M0-03 adds the 778 in-scope moves and the shared handler contract. M0-04 adds the 295 in-scope abilities with a handler id or an explicit inert-in-singles marker. M0-05 adds the 1,025 species and their default forms. M0-06 admits the 118 alternate forms and their design rules, bringing forms to 1,143. M0-07 resolves one learnset per admitted form, keyed by learnset id, with event rows stripped. M0-08 adds the 600 items and their item economy. M0-09 adds the 15 encounter zones, 487 wild entries, 833 zone appearances, and 8 Glasshouse exhibits. M0-10 adds the 522 offline evolution outcomes. M0-11 adds the 312-species starter pool, the named per-save limits, the unique/variant facts, and the save-facing record shapes. M0-12 adds the versioned quest/dialogue schema and its 16 `QST-*` codes with no corpus. M0-13 fixes the boot/lazy bundle partition. M0-14 completes the validation gate, the negative suite, offline CI, and this documentation.

M1 adds the slice root configuration (`design/slice.json`), the authored
Hearthplain map, quest/dialogue, shop, field-task, and asset/audio content,
derived slice coverage, and the strict `pnpm validate` gate. It does not
change the M0 counts or the canonical content IDs.

M2 adds no world content: the authored Hearthplain slice remains the only
world content. It adds no zones, sub-areas, maps, wild entries, quests, side
content, trainers, or gyms. The M2 changes are systems and contract coverage on
the M0/M1 content spine: the full in-scope handler and asset coverage, the
full-pool starter selection, the checked-in slice acquisition plan and
acceptance manifest, save schema v2 (per-save pins) in core, and the 27-screen
interface/offline/acceptance work described in
[architecture.md](architecture.md).

## Layers and merge order

One merge order, applied in this sequence:

1. **Canonical** — normalized facts generated from the pinned upstream cache. Canonical files are generated and never hand-edited:
   - `canonical/types.json` (18 in-scope types)
   - `canonical/type-chart.json` (18 attacking rows × 18 defending columns)
   - `canonical/natures.json` (25 natures)
  - `canonical/moves.json` (778 in-scope moves)
  - `canonical/abilities.json` (295 in-scope abilities)
  - `canonical/species/gen-01.json` … `canonical/species/gen-09.json` (1,025 species, one file per generation)
  - `canonical/forms/gen-01.json` … `canonical/forms/gen-09.json` (1,143 forms: 1,025 default + 58 regional + 41 persistent non-regional + 19 battle, one file per species generation)
  - `canonical/learnsets/gen-01.json` … `canonical/learnsets/gen-09.json` (one resolved learnset record per distinct result, stored under the referencing form's generation)
  - `canonical/items.json` (600 in-scope items)
  - `crosswalk/types.json`, `crosswalk/natures.json`, `crosswalk/moves.json`, `crosswalk/abilities.json`, `crosswalk/species.json`, `crosswalk/forms.json`, `crosswalk/learnsets.json`, and `crosswalk/items.json` (upstream source ids; never runtime)
   - `rejection-report.json` (out-of-scope upstream content with counts and reasons)
2. **Canonical override** — hand-authored, sourced field-level corrections in `overrides/<family>.json`. Each override names one entity, one dot-separated field path, a `set` or `remove` operation, a source with a retrieval date, and a reason. Duplicate `(entity, path)` overrides fail. An override that sets the value already present, or removes an absent field, fails as stale. Whole-record replacement is unsupported. Paths beginning with `design` are rejected. The merged record is revalidated with the family schema.
3. **Design** — hand-authored Troth rulings. Design data currently contains:
   - `design/types.json` — the 18-type allowlist used as the scope filter at import, plus the out-of-scope reason catalogue.
  - `design/moves.json` — the 778-move allowlist with per-move method/coverage flags and the out-of-scope reason catalogue.
  - `design/abilities.json` — the 295-ability allowlist, the ally-only inert-in-singles rulings, and the out-of-scope reason catalogue.
  - `design/roster.json` — the 1,025-species allowlist used as the admission filter at import.
  - `design/forms.json` — one design rule for every admitted form, including defaults: kind, variant flag, acquisition and switch rules, battle-form base and trigger, and per-save alternative status.
  - `design/items.json` and `design/item-economy.json` — the 600-item allowlist/role table and the 600-row item economy.
  - `design/evolutions.json` — the 522 offline evolution outcomes with typed conditions, item consumption, cancellability, and player-choice groups. The canonical PokeAPI rows and evolution graph stay for provenance and cross-checking.
  - `design/starters.json` — the fixed 312-species starter pool plus the selection configuration (`all` or a `subset` of pool species). The committed live selection is `all` (the full pool, #126); the M1 pin in `design/m1-gate.json` retains the 27-species slice subset, and the 312 records are never rewritten to isolate the slice. `design/m2-gate.json` pins the M2 content scope, the 312-species selection, the M2-required asset scope, and the M2 slice acceptance plan; `design/m3-gate.json` carries the accepted M3 full-corpus expectations.
   - `design/limits.json` — the named per-save limits: one Master Ball, one Kubfu Scroll shared by Scroll of Darkness and Scroll of Waters, 999 Gimmighoul Coins, and the four per-save form alternatives. Item limits must agree with the item economy’s `perSaveLimit`.
   - `design/battle-rules.json` — the accepted battle-rules input facts. Design-only families are merged after overrides and revalidated.
  - `design/encounters/<zone-slug>.json` — one file per encounter zone, carrying that zone's definition and appearances (including its #29 `battleBackdrop` stage). `design/encounters/habitats.json`, `wild-entries.json`, and `glasshouse.json` carry the habitat table (each habitat also names its `battleBackdrop`), two-level wild entries, and Glasshouse exhibits. `crosswalk/zone-appearances.json` maps game appearance ids to the exact research appearance ids.

The merged result is revalidated after the layers are applied. `pnpm validate` and `pnpm content:build` emit nothing when validation has any error.

## Production layout

```text
content/pokemon/
  upstream.lock.json
  rejection-report.json                      # generated
  canonical/types.json                       # generated
  canonical/type-chart.json                  # generated
  canonical/natures.json                     # generated
  canonical/moves.json                       # generated
  canonical/abilities.json                   # generated
  canonical/species/gen-01.json … gen-09.json # generated
  canonical/forms/gen-01.json … gen-09.json   # generated, 1,143 forms
  canonical/learnsets/gen-01.json … gen-09.json # generated, resolved per form
  canonical/items.json                       # generated
  canonical/evolutions.json                  # generated, raw PokeAPI provenance rows
  canonical/evolution-graph.json             # generated, normalized source/target edges
  crosswalk/types.json                       # generated, never runtime
  crosswalk/natures.json                     # generated, never runtime
  crosswalk/moves.json                       # generated, never runtime
  crosswalk/abilities.json                   # generated, never runtime
  crosswalk/species.json                     # generated, never runtime
  crosswalk/forms.json                       # generated, never runtime
  crosswalk/learnsets.json                   # generated, never runtime
  crosswalk/items.json                       # generated, never runtime
  overrides/types.json
  overrides/type-chart.json
  overrides/natures.json
  overrides/species.json                     # sourced Ultra Beast / Paradox classification overrides
  overrides/forms.json                       # sourced base Zygarde hidden Power Construct slot
  design/types.json                          # allowlist + out-of-scope reasons
  design/moves.json                          # 778-move allowlist + coverage flags + out-of-scope reasons
  design/abilities.json                      # 295-ability allowlist + inert rulings + out-of-scope reasons
  design/roster.json                         # 1,025-species admission allowlist
  design/forms.json                          # one rule per admitted form
  design/items.json                          # 600-item allowlist + roles + out-of-scope reasons
  design/item-economy.json                   # 600-row item economy
  design/evolutions.json                     # 522 offline evolution outcomes
  design/starters.json                       # 312-species starter pool + selection configuration
  design/limits.json                         # named per-save item limits + four form alternatives
  design/battle-rules.json
  design/slice.json                          # M1 slice root ids (zone/gym/quest/task/shop/kits/rewards)
  design/m1-gate.json                        # M1 starter-selection pin
  design/m2-gate.json                        # M2 content scope, starter, asset, and acceptance pin
  design/m3-gate.json                        # accepted M3 full-corpus expectations
  design/shops.json                          # shop stock and service bindings
  design/field-tasks.json                    # field-ability tasks (M1: bike/dash)
  design/trainer-classes.json                # 12 ordinary trainer classes
  design/trainer-rosters.json                # 96 T1-T4 base/rematch rosters + tier zones + type-boost item map
  design/trainer-placements.json             # placed ordinary trainers: class/tier + map NPC binding
  design/rival-battles.json                  # rival battles: cast, fixed partners, milestone, site, win flag
  design/league.json                         # League gauntlet: Elite Four/Champion plus the main quest field lead
  design/encounters/<zone-slug>.json          # 15 zone files: zone definition + its appearances
  design/encounters/habitats.json             # 27 habitat ids: 25 natural + 2 Seam special
  design/encounters/wild-entries.json         # 487 research sp-/rf-/pf- wild entries
  design/encounters/glasshouse.json           # 8 Glasshouse exhibits
  crosswalk/zone-appearances.json              # game appearance id -> research appearance id
```

The M1 authored families beside `content/pokemon/` are `content/quests/`
(quests, cast, flags, dialogue, discoveries, interactions), `content/maps/`
(Tiled sources), and `content/assets/` (manifest sources and vendored files).

The ordinary-trainer families are `trainer-classes` (the 12 shared-presentation
class records), `trainer-rosters` (96 `${classId}/${tier}/${variant}` records
whose rows are default-form species and the ace's held item), and
`trainer-placements` (the placed trainers described below). The
roster file also carries the tier/zone groups and the type-boost item map the
validator uses. A placed ordinary trainer's rest-refreshed
`world.rematch.<placement>` flag and monotonic
`world.trainer.<placement>.defeated` flag drive base/rematch selection
(`ordinaryTrainerFlags` / `ordinaryTrainerState`); `world.rematch.*` flags must
set `refreshOnRest`.

Placements are `trainer-placements` (`design/trainer-placements.json`): each
record binds a zone/sub-area map NPC to a trainer class and the zone's
ordinary-trainer tier. The map NPC uses the class's shared
`sprite:trainer-class-<classId>` sprite and an explicit unconditioned
`world.trainer` interaction; the
controller starts the class-roster battle (Trainer AI, base roster at band high
minus two, rematch at band high) and the battle-end domain source writes both
placement flags. The validator requires the map NPC, the binding interaction,
the class sprite, the zone's ordinary-trainer tier, the class/tier base and
rematch rosters, and the two declared flags. Shop stock is cumulative across
tiers: a T2 shop may stock T1, T2, and `T2+` items (the TM catalogue uses the
`T2+` floor), and
the stock's individual prices must match the item economy.

The rival-battle family is `rival-battles` (`design/rival-battles.json`): one
record per rival battle with its cast, accepted badge-count/level milestone,
site binding, persistent `world.rival.<battle>.won` flag, Trainer AI, and
fixed partners. The rival's separately rolled starter is appended as the ace
by the battle resolver; it is never authored in the record. The validator
enforces the accepted milestone level and team size, ordinary level-legal
partners, the itemless first two battles, holdable/obtainable later items, and
exactly one `world.rival` interaction at the record's site. The win flag must
not refresh on rest, so a loss leaves the battle available and a win never
rematches; it is written once inside the battle-end snapshot.
All five Wren battles are authored: the 0-badge Starter Town battle plus the
2/4/6-badge battles at Market Port, Industrial Town, and Hot-Springs Town, and
the 8-badge final battle at The Crown beside the League gate. Each later
interaction carries its site sub-area and `badgeAtLeast` milestone (no prior
rival win is required) and uses the same accepted Wren pre/post battle lines,
with an `after-win` variant keyed to that battle's own win flag. Fixed
partners keep their accepted #40 facts; their four moves are accepted from
the form's latest canonical learnset by any admitted method (level-up,
machine, tutor, egg), matching the accepted #17 roster rule. The separately
rolled starter ace still derives its four moves from level-up moves at or
below the battle level, with no held item.
The Starter Town Wren is gated with `visibleWhenFlag: world.handoff-complete`,
and the archive handoff Wren keeps its M2 talk interaction with
`hiddenWhenFlag: world.handoff-complete`, so Wren's handoff presence is
preserved and the battle appears only after the starter handoff.

The League family is `league` (`design/league.json`): one record per Elite Four
Keeper or Champion, plus the main quest's `field-lead` fixed Boss story
battle. Each record carries its category, gauntlet order, cast, site binding,
fixed Boss team/plan, and persistent win flag. The accepted
Elite Four roster is five Pokémon at orders 1–4 (levels 55, 59, 63, 67); the
Champion is six Pokémon at level 68–70 with the level-70 ace last. The
validator enforces order/category/team-size/level anchors, ordinary
default-form members, abilities on the form, natures, fixed holdable/obtainable
items, Boss plan moves, no repeated species within a team, and no species
shared with a gym or another League team. The `field-lead` record carries no
gauntlet order: the validator requires the accepted six members at levels
46–48 with the level-48 ace last, a core-cast entry, and exactly one
`world.field-lead` interaction at the site. Gym, rival, League, and field-lead
moves are accepted when they appear in the form's latest canonical learnset by
any admitted method (level-up, machine, tutor, egg), matching the accepted #17
roster rule; moves absent from that learnset fail. Ordinary trainers are
unaffected: they author no moves and derive their level-up movesets at battle
time.

`world.league` interactions bind a Keeper/Champion NPC, and the controller
starts the fixed Boss battle only with all eight badges and after every earlier
Keeper's win flag is set. The `world.league` win flags
(`world.league.<recordId>.won`) are written once inside the battle-end
snapshot; the Champion victory also sets `progress.league.championDefeated` and
the `champion` completion mark in that same snapshot. The eight-badge entry
gate is content: a `badgeAtLeast: 8` interaction sets `world.league.admitted`,
and the League-hall transition is `visibleWhenFlag` that flag. The M3
League-opponent gate count includes only `elite-four` and `champion` records;
the `field-lead` record shares the family (and its own
`world.field-lead` handler/flag namespace) but never counts as a League
opponent. Quest progression is barred from reading League gauntlet state
(`world.league.*`); the field-lead win record is main-quest progress and the
main quest reads it through its own battle objective.

`world.field-lead` starts the fixed Boss story battle with no badge, League
order, or quest gate. Its win flag (`world.field-lead.<recordId>.won`) is
written once in the battle-end snapshot; the controller advances the main
quest in an `afterVictory` hook in that same snapshot, and a loss leaves every
fact unchanged so the battle can be retried.

Generated files use sorted object keys, sorted record ids, no timestamps, no paths, and no build metadata, and end with a newline. Repeated imports are byte-identical.

### Generated-output boundary

- `canonical/`, `crosswalk/`, and `rejection-report.json` are generated from the pinned snapshot and **committed**; they change only by running `pnpm data:import` after an explicit lock refresh. Hand-editing them is never the path for a data change.
- `overrides/` and `design/` are the hand-authored layers. Every correction or Troth ruling belongs there.
- `.generated/` is build output, ignored by git, and never hand-edited. `pnpm content:build` / `pnpm build` write `.generated/content/` (manifest, content-addressed chunks, copied asset files, and generated credits); the runtime loader consumes only that manifest and those chunks.
- `packages/content-pipeline/fixtures/**` is test-only. No production command reads it.

## Upstream lock and snapshot cache

`upstream.lock.json` pins:

- source id, repository, and commit for PokeAPI and Showdown;
- the SHA-256 (`sha256-<hex>`) of every fetched source file;
- the snapshot date.

The current pins are PokeAPI commit `b5b860c21d16c158c53cf5a26bc576fac17ea1e9`, Showdown commit `71f3f3178ae50583272f9686a29c6c3a877f3e6f`, and snapshot date `2026-12-18`.

Raw snapshots live at `.cache/upstream/<sourceId>/<repo-relative-path>` and are ignored by git. They are not needed by `pnpm validate`, `pnpm content:build`, `pnpm test`, or `pnpm build`.

- `pnpm data:fetch` is the **only** command that uses the network. It reads the lock, downloads each pinned file from `https://raw.githubusercontent.com/<repository>/<commit>/<path>`, verifies the SHA-256, and writes it to the cache. A missing file, HTTP error, unsafe path, or hash mismatch fails with a `PROVENANCE-*` code.
- `pnpm data:import` is offline. It verifies every locked cache file, reads the design allowlists, and regenerates the canonical files, crosswalks, and rejection report. When `design/moves.json` is present it imports the moves family, when `design/abilities.json` is present it imports the abilities family, when `design/roster.json` is present it imports the species and default-form families, and when `design/items.json` is present it imports the item family and item economy; otherwise the earlier families keep their existing behaviour. When both `design/roster.json` and `design/moves.json` are present it also resolves the learnset for every admitted form from the pinned Showdown learnset data. Missing or drifted cache files fail with `PROVENANCE-CACHE-MISSING` or `PROVENANCE-HASH-MISMATCH` and nothing is written.
- `pnpm validate` is offline and does not need the cache. It checks the lock shape and that the base-table source files are pinned (`PROVENANCE-SOURCE-MISSING` if not), then validates the committed merged content.
- A refresh is a deliberate PR: update `upstream.lock.json`, run `pnpm data:fetch`, run `pnpm data:import`, review the generated diff, then run the gate.

## Base-table facts

- **Types** come from PokeAPI `types.csv` (`data/v2/csv/types.csv`). The design allowlist selects the 18 in-scope types; each canonical type carries its game id and display name.
- **Type chart** comes from PokeAPI `type_efficacy.csv`, with an import-time cross-check against Showdown `typechart.ts`. A disagreement fails import with `TYPE-CHART-SOURCE-DISAGREEMENT`. Each row is `{ id, multipliers }` keyed by attacking type and mapping every in-scope defending type to `0`, `0.5`, `1`, or `2`. Neutral entries are explicit; completeness is validated (`TYPE-CHART-COMPLETE`).
- **Natures** come from Showdown `natures.ts`. Each record is `{ id, name, increasedStat, decreasedStat }` with stats `atk`, `def`, `spa`, `spd`, `spe`, and `null` for neutral natures.
- **Battle rules** are design data (`design/battle-rules.json`, record id `gen-ix`) carrying only the accepted input facts: flat IVs 31 and EVs 0, level cap 100, always-on Exp. Share, starting friendship 70, and no obedience cap. Formula and rule constants (catch formula and shake checks, Exp. Share shares, friendship gains) live in the headless rules, never in this data file. Validation pins these accepted values with `RULES-*` codes; the `catch` block and the extra Exp. Share/friendship constants are rejected by the schema.

### Moves and the handler contract

- **Admission.** `design/moves.json` lists the 778 in-scope move ids with their `methods` flags (`L`, `E`, `M`, `R`, `S`, `T`, `V`) and the derived `tm`, `machineOnly`, and `reminder` coverage flags. The 11 excluded moves (Aromatic Mist, Celebrate, Coaching, Dragon Cheer, Frustration, Hail, Happy Hour, Helping Hand, Hidden Power, Return, Tera Blast) are in `outOfScope` with reasons and are absent from canonical data. The importer derives its counts from the allowlist and pinned sources; validation fixes the 778-move contract.
- **Record.** `canonical/moves.json` records carry `id` (the game key aligned with the PokeAPI identifier), English `name`, `type`, `category`, `target`, `basePower`, `accuracy`, `pp`, `priority`, `critStage`, sorted `flags`, and a closed `effect` descriptor. `basePower` is `null` for status and truly variable/fixed-damage moves; `accuracy` is `null` when the move cannot miss. PokeAPI supplies identity and the English name; Showdown supplies Generation IX mechanics.
- **Effect descriptors.** The closed union is `damage`, `status` (a status condition), `stat-stage` (self or target stat/accuracy/evasion stages), `secondary` (one simple chance-based status/boost/self-boost/flinch), `heal`, `drain`, `recoil`, `multi-hit`, `weather`, `terrain`, `hazard`, `screen`, `forced-switch`, `self-switch`, and `bespoke`. A move that is not cleanly expressible by the common descriptors (including anything with Showdown callbacks, conditional logic, or bespoke mechanics) uses `{ kind: "bespoke", handlerId }`. Showdown callback bodies and function source are never stored.
- **Handler registry.** `packages/core/src/content/handlers/` is the typed, code-owned registry shared by moves, abilities, and items. `MOVE_HANDLER_DECLARATIONS` records each bespoke move handler's implementation milestone (`M1` or `M2`); M0 declares handlers but implements no behavior. Validation fails with `MOVE-HANDLER-UNREGISTERED` when a bespoke move names an undeclared handler. Later families extend the same registry and milestone contract.
- **Crosswalk.** `crosswalk/moves.json` maps each game id to `{ pokeapi: { id, identifier }, showdown: { key, num } }`. Import maps Showdown `num` to the PokeAPI move number (for example `vice-grip` ↔ Showdown `visegrip`). Upstream identifiers, keys, numbers, and numeric ids never appear in canonical/runtime records.
- **Rejections.** PokeAPI rows and Showdown entries outside the allowlist are recorded in the rejection report with reasons from `design/moves.json` `outOfScope` or the generic `MOVE-OUT-OF-SCOPE` fallback.

### Abilities and the inert-in-singles marker

- **Admission.** `design/abilities.json` lists the 295 in-scope ability ids. Excluded abilities are absent from canonical data and recorded in the combined rejection report with reasons: CAP and non-mainline spin-off abilities (`ABILITY-CAP`, `ABILITY-NON-MAINLINE`), Future abilities (`ABILITY-FUTURE`), the No Ability placeholder (`ABILITY-NO-ABILITY`), Mega/Primal-only abilities (`ABILITY-MEGA-PRIMAL-ONLY`), and abilities tied to battle/gimmick forms that are not admitted (`ABILITY-GIMMICK-FORM`). The importer derives its counts from the allowlist and pinned sources; validation fixes the 295-ability contract.
- **Record.** `canonical/abilities.json` records carry `id` (the game key aligned with the PokeAPI identifier), English `name`, and exactly one of `handlerId` or `inertInSingles: true`. PokeAPI supplies identity and the English name; Showdown supplies the ability entry that is matched by normalized name (covering apostrophe differences such as Dragon’s Maw / Dragon's Maw and Mind’s Eye / Mind's Eye). Showdown callback bodies and function source are never stored.
- **Inert in singles.** Ally-only abilities are declared inert in `design/abilities.json`: Battery, Commander, Costar, Curious Medicine, Friend Guard, Healer, Hospitality, Minus, Plus, Power of Alchemy, Power Spot, Receiver, Symbiosis, and Telepathy. Every other in-scope ability carries a handler id. Validation requires exactly one declaration, requires the declaration to agree with the design allowlist (`ABILITY-INERT-MISMATCH`), and rejects a malformed marker (`CONTENT-SCHEMA` / `ABILITY-INERT-INVALID`).
- **Handler registry.** `ABILITY_HANDLER_DECLARATIONS` in `packages/core/src/content/handlers/abilities.ts` records the implementation milestone (`M2`) for all 281 handler-bearing abilities. Validation fails with `ABILITY-HANDLER-UNREGISTERED` when a canonical ability names an undeclared handler.
- **Crosswalk.** `crosswalk/abilities.json` maps each game id to `{ pokeapi: { id, identifier }, showdown: { key, num } }`. Upstream identifiers, keys, and numbers never appear in canonical/runtime records.

### Species and forms

- **Admission.** `design/roster.json` lists the 1,025 in-scope species ids and `design/forms.json` lists one rule for every admitted form, including defaults, plus `outOfScope` decisions for excluded forms with reasons. The importer reads the PokeAPI rows `pokemon_species.csv`, `pokemon_species_names.csv`, `pokemon.csv`, `pokemon_forms.csv`, `pokemon_form_names.csv`, `pokemon_stats.csv`, `pokemon_types.csv`, and `pokemon_abilities.csv`, and the Showdown `pokedex.ts`; a species outside the roster is recorded in the rejection report with `ROSTER-OUT-OF-SCOPE`. Non-default PokeAPI rows and Showdown form entries that are not admitted are recorded in the rejection report under the `forms` family, using the `outOfScope` reason and detail when configured and `FORM-OUT-OF-SCOPE` otherwise. Defaults are admitted by the roster; alternates are admitted only when a non-default form rule names them, so the design table, not a hardcoded count, drives the 118 alternates (58 regional, 41 persistent non-regional, 19 battle). Validation fixes 1,025 species and the 1,143-form partition, and rejects any rejected form that appears in canonical data.
- **Species record.** `id` is the kebab-case PokeAPI species identifier, with `dexNumber`, English `name`, `generation`, independent `isLegendary` / `isMythical` / `isUltraBeast` / `isParadox` / `isBaby` booleans, `growthRate`, `baseExperience`, `catchRate`, `baseFriendship`, `genderRatio` (a male/female split that sums to one, or `null` when genderless), `defaultFormKey`, and the ordered `formKeys`. The default form key is always the species slug. `formKeys` is ordered default first, then admitted alternates in the order they appear in `design/forms.json` (the research matrix order: regional, persistent, battle). PokeAPI supplies Legendary, Mythical, and Baby; the 11 Ultra Beasts, 20 non-Legendary Paradox species, and Koraidon/Miraidon are field-level `set` overrides of `isUltraBeast` or `isParadox` in `overrides/species.json`, sourced to Bulbapedia with a retrieval date. Validation fixes the counts at 71 Legendary, 23 Mythical, 11 Ultra Beast, 20 non-Legendary Paradox, 2 Legendary and Paradox, 900 ordinary, and 19 Baby.
- **Form ability overrides.** PokeAPI models Power Construct as a separate Zygarde form and omits it from base Zygarde, while Showdown lists it as base Zygarde's hidden ability. `overrides/forms.json` adds that sourced slot so the Complete Forme battle trigger is reachable from the base form; it changes no form counts or generated files.
- **Form record.** `canonical/forms/gen-01.json` … `gen-09.json` carry one record per admitted form, keyed by the game-owned form key (the species slug for defaults, `<speciesSlug>-<formSlug>` for alternates). A record carries `key`, `speciesId`, `label`, `types`, `baseStats` (`hp`/`atk`/`def`/`spa`/`spd`/`spe`), `abilitySlots` (`slot`, `abilityId`, `hidden`), `weightKg` (PokeAPI weight / 10), `learnsetId`, and logical `assetKeys` of the form `battle:<formKey>`, `dex:<formKey>`, and `overworld:<formKey>`. The strict form schema rejects alternate-form links and upstream ids; `genderOverrides` is the only gender representation (Meowstic, Indeedee, Oinkologne, Basculegion female stats/abilities/types, plus the female `learnsetId` where the resolved learnset differs). Female forms are not admitted records, and Own Tempo Rockruff is not a form.

### Learnsets

- **Resolution.** Each admitted form resolves one learnset from the pinned Showdown `learnsets.ts`, keyed through the form's Showdown crosswalk and the PokeAPI move number (`num` → `moves.csv` identifier). The winning generation is the latest generation that contributes at least one admitted non-virtual-console row; a generation containing only `V` rows, or only stripped `S`/`D` rows, does not shadow an older generation's actual learnset. All rows from the winning generation survive. Rows from later generations survive only when they are `V` (`virtual-console`), so accepted Virtual Console transfer learnability is preserved without letting a Virtual Console-only generation win. If a form has no substantive row at all, the latest generation present wins. A form whose Showdown key has no distinct learnset falls back to the base species learnset and shares its learnset id. A form with its own source keeps the form key as its learnset id.
- **Methods.** Showdown `L` maps to `level-up` with a level (`L0` normalizes to 1 and duplicate level codes collapse), `M` to `machine`, `E` to `egg`, `T` to `tutor`, `R` to `reminder`, and `V` to `virtual-console`. Event (`S`) rows are stripped, Dream World (`D`) rows are not admitted, and moves outside the 778-move design allowlist are dropped. `M` rows are admitted only for moves in the accepted 277-move TM catalogue (`design/moves.json` `tm`); legacy-generation machine rows outside the catalogue are dropped, so the 277-TM and 12-machine-only contracts stay exact. The resolved records cover 778 moves, 277 TMs, 766 reminder-covered moves, and 12 machine-only moves; 819 forms resolve from Generation IX, 269 from VIII, and 55 from VII. The 11 excluded moves are absent.
- **Record.** `canonical/learnsets/gen-NN.json` carries `{ id, generation, entries }`, where `generation` is the latest generation contributing admitted substantive rows and each entry is `{ moveId, methods }`. A record may also carry `virtual-console` entries from a later virtual-console-only generation; those rows are transfer markers and do not change `generation`. `methods` keys are the accepted method names; `level-up` carries a level 1–100 and the other methods are `true`. Files are grouped by the referencing form's generation, and `crosswalk/learnsets.json` maps each learnset id to its Showdown source key. The 41 fallback forms share the default form's learnset id; identical female differences are not duplicated.
- **Validation.** Every form must carry exactly one existing `learnsetId`; the form's learnset file must share the form's generation. Entries must reference only in-scope moves with accepted methods, legal levels, and no event rows, and no learnset may repeat a move. Coverage counts and per-move method sets must match `design/moves.json`, and the loader exposes `getLearnset`, `listLearnsets`, and `getFormLearnset` (optionally for `male` or `female`). Stable codes include `LEARNSET-FORM-MISSING`, `LEARNSET-FORM-DUPLICATE`, `LEARNSET-REFERENCE-UNKNOWN`, `LEARNSET-MOVE-UNKNOWN`, `LEARNSET-EXCLUDED-MOVE`, `LEARNSET-METHOD-UNKNOWN`, `LEARNSET-LEVEL-RANGE`, `LEARNSET-EVENT-ROW`, `LEARNSET-DUPLICATE-MOVE`, and the `LEARNSET-COVERAGE-*` counts. M0 implements no learning, Move Reminder, forgetting, or form-change move retention behavior.
- **Canonical facts and special keys.** PokeAPI provides the facts for 117 of the 118 alternates, including the special key alignments `darmanitan-galar` ↔ PokeAPI `darmanitan-galar-standard`, `minior-core` ↔ PokeAPI `minior-red`, Tauros Paldean breed ids, and `basculin-white-striped`. Cherrim Sunshine has no PokeAPI row and uses the Showdown `Cherrim-Sunshine` entry. Form labels come from the PokeAPI English form name (Showdown name for the Cherrim fallback). The Showdown key is the form key without hyphens except the documented Tauros, Ogerpon mask, and Minior aliases.
- **Design rules.** `design/forms.json` has one rule per form. `kind` is `default`, `regional`, `persistent`, or `battle`; `variantFlag` is true for the 99 admitted persistent forms (58 regional + 41 persistent non-regional) and false for defaults and battle forms. `acquisition` is `wild`, `evolution`, `quest`, `form-change` (with item ids), or `derived`; `switchRule` is `fixed`, `item` (with item ids), or `none`. Regional forms are fixed. Persistent forms are fixed for wild/evolution outcomes, switchable by the canonical form-change item for form-change forms, and battle forms are derived (`none`, `derived`) with `battleForm: { baseFormKey, trigger: { kind, id } }` and no variant flag. The four per-save alternatives (Galarian Articuno, Zapdos, Moltres and Urshifu Rapid Strike) carry `perSaveAlternative: { alternativeTo }`; base forms carry no variant flag and no form is both branches. Battle triggers resolve to admitted abilities, moves, or items; switch and acquisition items must be admitted form-change items.
- **Runtime view.** The canonical form files stay rule-free. `content:build` joins each form with its design rule under `design` in the runtime `forms` family, and the loader's `getForm` / `listForms` return that joined record. The design rule is validated before bundling: one rule per form, correct kind partition and variant flags, battle-form base/trigger resolution, per-save alternative consistency, and item references. Form asset keys are shape-checked, unique, owned by their form, and never file URLs; duplicate, dangling, and wrong-partition keys fail. The M1 asset manifest family resolves those keys, their fallback chains and placeholder files; see **Asset manifest pipeline** below.
- **References and crosswalk.** Form types must resolve against the canonical type table and type chart; ability slots (including gender overrides) must resolve against the 295 canonical abilities. `crosswalk/species.json` maps each species to `{ pokeapi: { id, identifier }, showdown: { key, name } }`, and `crosswalk/forms.json` maps every form to its PokeAPI row (absent for Cherrim Sunshine) and Showdown key/name. Crosswalk rows resolve exactly one canonical record, and the species crosswalk must agree with the species dex number and slug. Upstream ids never appear in canonical/runtime records.

### Encounters and the Glasshouse

- **Zones.** The 15 encounter zones are the 14 continent zones plus `seam` (The Seam). Here "zone" is the encounter-data grouping (see the **Encounter zone** glossary term), not a redefinition of the 14-Zone continent model; The Seam remains a sealed instanced complex. Each zone record carries the continent-layout id, display name, level band, the four-phase `dawn`/`day`/`dusk`/`night` weather cycle, its habitat set, its signature habitat set, and a `firstHourBelt` marker. `hearthplain`, `glimmerwood`, and `mirewood` are the first-hour belt; The Seam is 60–70 and not in the belt. Zone files are `design/encounters/<zone-slug>.json` with the authored envelope `{ schemaVersion, family: "zones", records: [zone], appearances: [...] }`.
- **Habitats.** `habitats.json` has 27 habitat ids: the 25 natural habitats with `natural: true` and the two Seam encounter habitats (`ultra_space_wormhole_alien_world`, `time_space_anomalies`) with `natural: false`. `distortion_reverse_world` is reserved for quest confrontations: it remains in The Seam's allowed habitat set but has no habitat table row and no wild appearance. All 25 natural habitats must be used by at least one primary wild appearance.
- **Two-level wild model.** `wild-entries.json` has 487 entries keeping the research `sp-`/`rf-`/`pf-` ids: 453 species roots, 26 regional forms, and 8 persistent forms. An entry carries `kind` (`species`, `regional-form`, or `persistent-form`), `speciesId`, and `formKey` (the default form for species roots, the admitted alternate form for forms). `zone-appearances` has 833 records: 487 primary and 346 secondary. Each carries zone, habitat, rarity, fixed level, tier weight (the 50/30/15/5 rarity share), per-appearance spawn weight, active spawn range, optional time or weather gate, placement, respawn rule, optional spawn anchor, and optional encounter-level ability guarantee. Appearance ids are game-owned slug ids derived from the research ids; `crosswalk/zone-appearances.json` maps each game id back to the exact research appearance id.
- **Special routes.** Own Tempo Rockruff stays an ability guarantee on the fixed primary Spireward Range mountain appearance at dusk; the base Rockruff form admits Own Tempo as a hidden fourth ability slot so that guaranteed individual can be captured, battled, and evolved into Lycanroc Dusk, and no Own Tempo form exists. Ursaluna Bloodmoon is the single wild level exception: the fixed level-40 Mirewood Basin marsh night very-rare apex. The 94 Legendary/Mythical confrontations are never wild entries. Respawns refresh after leaving the sub-area or resting; no real-time timer exists.
- **Fixed item sources and Chest loop.** Millrace Run's flower meadow authors the one-time Oricorio Nectar pickup and Steamheart's old energy vein authors the one-time Rotom Catalog pickup; both are non-blocking props with a `hiddenWhenFlag` flag, an interact effect that grants the reusable item and sets the flag, and a short examine script. Base Gimmighoul (Chest) remains the wild form in the Tombs; defeating or capturing it pays 100 Gimmighoul Coins in the same battle-end snapshot, capped by the 999 per-save limit, and its ordinary appearance refreshes under the respawn rule.
- **Glasshouse.** `glasshouse.json` has 8 exhibits, two in each biome: Rhyhorn 22 and Tauros 22 (savanna), Lapras 32 and Dondozo 16 (coastal), Aerodactyl 53 and Klawf 45 (canyon), Eiscue 32 and Cryogonal 32 (polar). Each references an admitted species; every exhibit species also has a standard wild route. The Glasshouse is a venue, not a zone, and its exhibits are not wild appearances.
- **Validation.** Validation fixes 15 zones, 487 wild entries, 833 appearances, 8 exhibits, the zone level bands and weather cycles, habitat sets, signature-habitat use, the 25-natural-habitat coverage, four rarity tiers per zone, the 25–35 primary-root quota (The Seam exactly 30), the Bloodmoon/Glasshouse level exceptions, gate support against zone weather cycles, tier and spawn weight sums, primary/secondary placement rules, the Seam Ultra Beast/Paradox partition, the Rockruff guarantee, the Glasshouse roster, and the research crosswalk. Stable codes are `ENCOUNTER-*`, including `ENCOUNTER-QUOTA`, `ENCOUNTER-HABITAT`, `ENCOUNTER-RARITY`, `ENCOUNTER-LEVEL`, `ENCOUNTER-CONDITION`, `ENCOUNTER-WEIGHT`, `ENCOUNTER-PLACEMENT`, and `ENCOUNTER-EXHIBIT`.

### Evolution outcomes and offline reachability (M0-10)

- **Design outcomes.** `design/evolutions.json` carries the 522 offline outcomes, one per target form. Each record names `sourceFormKey`, `targetFormKey`, a closed `method` (`level-up`, `use-item`, `friendship`, `level-up-move`, `special`, or `choice`), typed `conditions`, `cancellable`, and optional `itemUse`, `choiceGroup`, and `uniqueSlotRule` fields. `designText` keeps the research prose for audit only.
- **Typed conditions.** The `EVOLUTION_METHODS` and condition union in `packages/core/src/content/records/evolutions.ts` are closed. Every condition is a fact the shipped game can supply from the owned instance, party, zone, or zone cycle: level, friendship, known move or move type, time phase, zone, weather, gender, stat comparison, party composition or free slot, ability, nature, recoil damage, defeated species, damage taken, critical hits, and coins. Trade, connectivity, a second game, and external clocks are not representable; an external-only condition fails with `EVOLUTION-CONDITION-EXTERNAL`.
- **Kingambit opponent route.** The accepted `three-defeated-bisharp` condition reads the current battle's defeated-species count. The T4 Duelist roster fields three Bisharp; its Deepreach placement (`deepreach-duelist-1`) is reachable with the complete waypoint/field-ability access state and fights at level 62 (base) or 64 (rematch), where Bisharp is obtainable. Both the base and rematch rosters carry the trio; the shared Spireward Duelist placement uses the same roster at its lower band. Bisharp is the only repeated species and tier-non-local species admitted in an ordinary trainer roster. A Bisharp-led party that wins the Deepreach Duelist's base battle receives the Kingambit evolution offer.
- **Item use, choices, and unique slots.** `itemUse.itemId` must resolve to an admitted item and marks the item consumed; evolution-role items must carry that role. Choice outcomes group their branches so exactly one can be selected. Outcomes that fill a Legendary/Mythical unique slot carry `uniqueSlotRule: "fills-if-free"`; the core `canEvolutionFillUniqueSlot` helper refuses to fill an acquired slot.
- **Canonical provenance.** `canonical/evolutions.json` retains the raw PokeAPI `pokemon_evolution` rows and `canonical/evolution-graph.json` is the normalized source/target graph (522 edges). Validation cross-checks every design outcome against the graph, rejects missing or unexpected edges, and checks identity, source, and trigger agreement.
- **Offline routes.** Every species default form and every admitted persistent form resolves through shipped content: 487 wild forms + 522 evolution targets + 91 quest-only forms (88 Legendary/Mythical defaults plus 3 per-save alternative regional birds) + 24 form-change forms + 19 battle forms = 1,143 forms. Battle forms are derived and never acquired. The six unique species with evolution routes use the same species-level slot, and the route classes are validated on both the design and loader surfaces.
- **Validation codes.** `EVOLUTION-*` covers missing/unexpected outcomes and graph edges, duplicate targets and ids, cycles, form/item/move/zone/ability/nature/party references, item role and consumption, choice groups, condition rules, unique-slot rules, and the route proof for species and persistent forms.

### Starter pool, per-save limits, uniqueness, and save-facing records (M0-11)

- **Starter pool.** `design/starters.json` holds the fixed 312-species pool plus `selection` (`{ "kind": "all" }` or a validated `subset` of pool species). The committed live selection is `all`, so new games roll from the full pool; the checked-in M1 pin remains the 27-species subset. Core's `selectStarterPool` applies either selection without rewriting the pool. Validation derives eligibility from the roster, design form rules, and design evolution outcomes (Basic, evolving, not Legendary/Mythical/Baby/Ultra Beast, with no pre-evolution and no regional-only route) and compares that derived set with the pool; no species is special-cased in code. Species such as Basculin fall out because their default form has no evolution outcome. Validation then checks the count, duplicates, admitted-species resolution, and any selection subset.
- **Per-save limits.** `design/limits.json` has exactly seven records: one `master-ball`, one `kubfu-scroll` shared by Scroll of Darkness and Scroll of Waters, 999 `gimmighoul-coin`, and four form-alternative records. Item limits must agree with the item economy's `perSaveLimit`; `LIMIT-*` covers counts, duplicate ids, unknown items/forms, double-spending, split Kubfu counters, economy mismatch and uncovered economy limits, missing expected limits, and both branches of an alternative.
- **Unique and variant facts.** The generated `unique-species` family has one fact for each of the 94 Legendary/Mythical species, each listing every form key that shares its species-level slot, its route flag, and its evolution routes. The generated `variant-forms` family lists the 99 admitted persistent forms (58 regional + 41 persistent non-regional). Six unique species have an evolution route; four forms are per-save alternatives. `UNIQUE-*` rejects wrong counts, mismatched forms, dangling routes, invalid variant facts, and a completion rule that would count variant flags.
- **Save-facing records.** `@pokeworld/core` defines `pokemonInstanceSchema`, `dexRecordSchema`, and `uniqueSlotSchema` and the pure validators `validatePokemonInstance`, `validateDexRecord`, `validateUniqueSlot`, and `validateSaveState`. They resolve every reference against merged content facts and enforce: no battle form persisted; form belongs to the instance species; one species-level unique slot per unique species shared by all its forms; exactly one owned instance for an acquired slot; no owned instance for an unacquired slot; no save holding both branches of a per-save alternative; variant flags only for admitted persistent forms and only on their own species; and a Pokédex completion count of 1,025 species, never variant flags. M0 adds no save storage, slots, autosave, migrations, or recovery; M1 adds the canonical full save schema version 1, the IndexedDB save service, three slots with active-plus-three recovery, export/import, migrations, and autosave. See [architecture.md](architecture.md).

### Scope filtering and rejection report

Scope filtering happens at import against the design allowlist. Any upstream type outside the allowlist is rejected and recorded in `rejection-report.json`; the importer derives all counts from the data and does not hardcode the final counts.

For the base-table family and current pins, PokeAPI `types.csv` has 21 entries and Showdown `typechart.ts` has 19, producing four type rejection records: `stellar`, `unknown`, and `shadow` from PokeAPI, and `stellar` from Showdown. Rejection reasons and details come from `design/types.json` `outOfScope` (falling back to a generic `TYPE-OUT-OF-SCOPE` reason for an unlisted extra). The combined production report contains 3,163 records: 4 types, 336 moves, 107 abilities, 2,227 items, and 489 forms (209 PokeAPI and 280 Showdown form rejections). The type-family shape is:

```json
{
  "schemaVersion": 1,
  "family": "rejection-report",
  "counts": {
    "total": 4,
    "byFamily": { "types": 4 },
    "bySource": { "pokeapi": 3, "showdown": 1 },
    "byReason": { "TYPE-OUT-OF-SCOPE": 4 }
  },
  "records": [
    { "family": "types", "source": "pokeapi", "id": "stellar", "reason": "TYPE-OUT-OF-SCOPE", "detail": "..." }
  ]
}
```

Records are sorted deterministically. Validation checks that the counts match the records, that recorded rejections are not admitted to canonical data or the allowlist, and that every design `outOfScope` entry appears in the report. The importer and validator share one rejection-count/order module and one family-agnostic scope-check helper, so the `SCOPE-*` and `REJECTION-*` sequences stay consistent across families.

## Headless loading seam

`pnpm content:build` validates the merged content and writes:

```text
.generated/content/
  manifest.json
  chunks/<sha256-hex>.json
  assets/<entry.file>            # vendored local asset files
  ASSETS.md                      # generated credits
  OFL-NOTICES.md                 # generated OFL notices
```

The bundle uses the accepted M0-13 boot/lazy partition:

- **Boot:** the base tables and shared design families (`types-boot` with `type-chart-boot`, `natures-boot`, `moves-boot`, `abilities-boot`, `items-boot`, `item-economy-boot`, `battle-rules-boot`, `evolution-graph-boot`, `evolutions-boot`, `starters-boot`, `starter-selection-boot`, `limits-boot`, `unique-species-boot`, `variant-forms-boot`, `assets-boot`), the generated `species-index-boot` and `form-index-boot`, and the first-hour belt's `species-belt`, `forms-belt`, and `learnsets-belt` records. The belt encounter chunks are `encounters-hearthplain`, `encounters-glimmerwood`, and `encounters-mirewood`. Only the belt is booted for encounter metadata too: `zones-boot` holds the three `firstHourBelt` zones, `wild-entries-boot` holds the 102 belt entries referenced by belt appearances, and `habitats-boot` holds the 15 habitats referenced by belt zones and appearances.
- **Lazy:** the remaining species, forms, and learnsets by species generation as `species-gen-01`…`species-gen-09`, `forms-gen-01`…`forms-gen-09`, and `learnsets-gen-01`…`learnsets-gen-09`; one `encounters-<zone>` chunk per zone outside the belt (12 zones, including `encounters-seam`); `encounters-glasshouse` for the Glasshouse exhibits; the non-belt encounter metadata in `zones-lazy` (12 zones), `wild-entries-lazy` (385 entries), and `habitats-lazy` (12 habitats); and one `<family>-lazy` chunk per non-empty quest family.

The species and form index families are generated from the validated detail families. A species index record carries the slug, dex number, name, generation, default form key, and ordered form keys; a form index record carries the form key, species, label, learnset id, and any gender-keyed learnset ids. Detail remains in the belt or generation chunks. The generated chunk dependencies are empty because each chunk payload is self-contained and the loader always loads the full boot set first; any future dependency must point at an existing chunk and stay minimal. A chunk's file name is the hex digest of its canonical JSON bytes. The manifest records each chunk's logical chunk id, `sha256-<hex>` content hash, UTF-8 byte size, and sorted dependencies, plus each family's record-id → chunk-id index, sorted boot chunks, and the deterministic `contentVersion`. `contentVersion` is `sha256-` plus the SHA-256 of the canonical JSON of the manifest body.

The one runtime seam is the headless loader, exposed through `@pokeworld/application`:

```ts
const session = await openContent(manifest, chunkSource);
await session.getType('fairy');
await session.getTypeChart();
await session.getNature('adamant');
await session.listNatures();
await session.getMove('tackle');
await session.listMoves();
await session.getAbility('levitate');
await session.listAbilities();
await session.getSpecies('bulbasaur');
await session.getSpeciesByDexNumber(25);
await session.listSpecies();
await session.getSpeciesIndex('bulbasaur');
await session.getSpeciesIndexByDexNumber(25);
await session.listSpeciesIndex();
await session.getForm('bulbasaur');
await session.listForms();
await session.getFormIndex('bulbasaur');
await session.listFormIndex();
await session.getItem('leftovers');
await session.listItems();
await session.getItemEconomyRow('leftovers');
await session.listItemEconomy();
await session.getBattleRules();
await session.getHabitat('forest');
await session.listHabitats();
await session.getZone('hearthplain');
await session.listZones();
await session.getWildEntry('sp-0001');
await session.listWildEntries();
await session.getZoneAppearance('sp-0001-canopy-reach-primary');
await session.listZoneAppearances();
await session.getGlasshouseExhibit('rhyhorn');
await session.listGlasshouseExhibits();
session.listRecordIds('natures');
```

- `getRecord` remains the generic lookup; the typed base-table lookups wrap the core record schemas.
- `listRecordIds(familyId)` reads the manifest's family index and is what `listNatures` / `listMoves` / `listAbilities` / `listSpecies` / `listForms` / `getTypeChart` use. `openContent` loads only `bootChunks`; reading a full family through `list*` loads that family's lazy generation chunks on demand.
- `getSpeciesByDexNumber` resolves the dex number through the boot species index and then loads that species' detail chunk. `getFormLearnset` resolves the learnset id (including a gender override) through the boot form index before loading only the learnset chunk, without loading the form-detail chunk.
- Encounter lookups are typed by the same pattern: zones, habitats, wild entries, zone appearances, and Glasshouse exhibits resolve by their game-owned ids.
- `getForm` and `listForms` parse the runtime form view, which is the canonical form record joined with its `design` rule; the canonical files on disk remain rule-free.
- The loader validates the manifest, verifies each chunk's hash and byte size, resolves dependencies, and fails unknown families/records with `CONTENT-UNKNOWN-FAMILY` / `CONTENT-UNKNOWN-RECORD`. It never scans a directory.

`DirectoryChunkSource` and `MemoryChunkSource` are adapters. The headless core only knows the `ChunkSource` port.

## Validation and stable codes

`pnpm validate` (offline) prints one structured JSON report: `{ ok, scope: "production", issues: [...], counts, contentVersion? }`. Every failure has a stable `code`, `severity: "error"`, a content `location`, a `message`, and `expected`/`actual` values (serialized as `null` when a side has no meaningful value). Warnings are reserved for non-blocking authoring notes and none are emitted in M0. There is no blanket coverage-percentage gate; each invariant is checked explicitly. Negative tests drive the command surface, mutate a copied content directory, and assert the code and location; `tests/support/content-fixtures.ts` is the single shared helper for the command runner, temp-directory lifecycle and cleanup, JSON editing, tree snapshots, copied production content, and common issue assertions.

The report's `counts` carries the full accepted contract: `species` 1,025; `forms` 1,143 with `defaultForms` 1,025, `regionalForms` 58, `persistentForms` 41, `battleForms` 19; `variantFlags` 99; `uniqueSpecies` 94; `perSaveAlternatives` 4; `dualRouteUniqueSpecies` 6; `legendarySpecies` 71, `mythicalSpecies` 23, `ultraBeastSpecies` 11, `nonLegendaryParadoxSpecies` 20, `legendaryAndParadoxSpecies` 2, `ordinarySpecies` 900, `babySpecies` 19; `moves` 778; `abilities` 295; `items` 600 with `itemEconomyRows` 600, `heldItems` 204, `obtainableHeldItems` 198, `balls` 23, `tms` 277, `evolutionItems` 46, `formChangeItems` 13, `mints` 21; `evolutionOutcomes` 522 and `evolutionGraphEdges` 522; `natures` 25; `types` 18, `typeChartRows` 18, `typeChartCells` 324; `wildEntries` 487, `wildForms` 34 (`regionalWildForms` 26 + `persistentWildForms` 8), `zoneAppearances` 833, `glasshouseExhibits` 8, `zones` 15, `habitats` 27, `naturalHabitats` 25; `starterPool` 312; `limits` 7; `learnsets` 1,105 with `learnsetMoves` 778, `learnsetTms` 277, `learnsetReminderCovered` 766, `learnsetMachineOnly` 12.

Stable code families:

- `CONTENT-*` — files, JSON, schema, record counts.
- `PROVENANCE-*` — lock shape, required pinned files, cache presence and hashes.
- `SCOPE-*` — design allowlist and canonical scope agreement.
- `REJECTION-*` — rejection-report counts, ordering, missing entries, conflicts.
- `CROSSWALK-*` — missing/extra crosswalk rows and required upstream sources.
- `CONTENT-OVERRIDE-*` — override schema, duplicates, stale values, targets, paths, whole-record attempts, design-field attempts, and invalid post-override values.
- `TYPE-CHART-*`, `NATURE-*`, `RULES-*` — base-table completeness and accepted facts.
- `CONTENT-COUNT-MOVES`, `MOVE-*` — the 778-move count, excluded-move absence, move type references, status base power, and move handler resolution.
- `SCOPE-REJECTED-MOVE-ADMITTED` — a rejected move appearing in canonical data.
- `CONTENT-COUNT-ABILITIES`, `ABILITY-*` — the 295-ability count, excluded-ability absence, exactly-one handler/inert declaration, inert/design agreement, and ability handler resolution.
- `SCOPE-REJECTED-ABILITY-ADMITTED` — a rejected ability appearing in canonical data.
- `LEARNSET-*` — form/learnset references and placement, legal levels and methods, event-row absence, duplicate entries, excluded moves, coverage counts, and generation counts.
- `CONTENT-COUNT-ITEMS`, `ITEM-*` — the 600-item and 600-economy count contract, item-group counts, canonical handler resolution, ball modifiers and prices, TM overlays, item-handler and economy-row consistency, and excluded items.
- `CONTENT-COUNT-SPECIES`, `CONTENT-COUNT-FORMS`, `SPECIES-*`, `FORM-*`, `CANONICAL-GENERATION-MISMATCH` — the 1,025-species and 1,143-form counts, classification counts, default-form linkage, form reference resolution, asset-key uniqueness and ownership, generation-file placement, form design rules (`FORM-DESIGN-*`, `FORM-COUNT-*`, `FORM-VARIANT-FLAG`, `FORM-ACQUISITION-RULE`, `FORM-SWITCH-RULE`, `FORM-ALTERNATIVE-*`, `FORM-BATTLE-*`, `FORM-CHANGE-ITEM-*`), and the ordered species `formKeys`.
- `EVOLUTION-*` — the 522-outcome contract, canonical graph cross-check, typed conditions and external-condition rejection, item/move/zone/ability/nature/party references, choice groups, unique-slot rules, acyclicity, and the offline route proof.
- `STARTER-*`, `LIMIT-*`, `UNIQUE-*` — the 312-species starter pool (count, eligibility, exclusions, selection and subset validity), the named per-save limits (item/form references, item-economy agreement, double-spend, Kubfu Scroll grouping, both alternative branches), and the 94 unique species / 99 variant flags / four per-save alternatives / six dual-route unique species facts.
- `ENCOUNTER-*` — the encounter-zone, habitat, wild-entry, appearance, Glasshouse, and crosswalk families: counts, zone facts and first-hour belt markers, habitat table and natural coverage, zone quotas, four rarity tiers and share bands, level bands with the Bloodmoon exception, condition gates against zone weather cycles, tier/spawn weight sums, primary/secondary placement, the Seam Ultra Beast/Paradox partition, the Rockruff ability guarantee, the Glasshouse roster and non-wild venue, and the research appearance crosswalk. Zone `fieldMusicId` references are checked as `ZONE-FIELD-MUSIC`.
- `SIZE-*` — the deterministic app-shell (≤ 600 KB gzip), boot-content (≤ 1 MB gzip), runtime map chunk (≤ 1 MB gzip), and first-build audio (≤ 20 MB raw) budgets, the uncapped `full-audio` corpus report, plus the Phaser no-physics guard, reported separately by `pnpm size:check`.
- `STATIC-*` — the downloadable static build's shell and content inputs, manifest readability, and output-location safety (`STATIC-DIST-MISSING`, `STATIC-CONTENT-MISSING`, `STATIC-CONTENT-MANIFEST`, `STATIC-OUTPUT-UNSAFE`), reported by `pnpm build:static`.
- `SAVE-*` — the pure save-facing record validators in `@pokeworld/core` (instance, dex record, unique slot, cross-record invariants). They are not part of the `pnpm validate` content report.
- `CROSSWALK-SPECIES-MISMATCH` — a species crosswalk row that disagrees with its canonical dex number or slug.
- `SCOPE-REJECTED-SPECIES-ADMITTED` — a roster-rejected species appearing in canonical data.

Negative tests drive the command surface, mutate a copied content directory, and assert the stable code and location. Tests do not assert on importer internals. The shared helper lives in `tests/support/content-fixtures.ts`; `tests/validation-gate.test.ts` covers the report count contract and the missing-economy-row, missing-limit-row, and classification-drift failures, while each family's test file covers its own negative cases.

## Slice configuration, derived coverage, and the M1 gate

The M1 slice is described by root IDs in `content/pokemon/design/slice.json`:
the zone, gym, quest, field-task, shop, starter-kit item, and reward item
roots. Rules, scenes, and UI never hold a slice root list or count. Authoring a
root record in its normal family (a gym, quest, field task, shop, zone, or
service) makes it resolvable without a coverage-code change.

The slice's presentation facts are content too. A zone record authors its
`fieldMusicId`; the gate requires every configured slice zone to name one and
every referenced cue to resolve to a declared music asset (`ZONE-FIELD-MUSIC`).
The cast entry marked `handoff: true` owns the new-game handoff script, and
gate mode requires exactly one such core cast entry (`QST-ID`).

`pnpm slice:coverage` is the deterministic report. It derives reachability from
authored content — the zone's wild appearances, the pinned M1 starter
selection, learnsets, abilities, forms, evolution outcomes gated by
obtainable items and conditions, slice item roots, and the 23-ball catch
family — and reports:

- the derived IDs (zones, wild entries, starter species, species, forms,
  moves, abilities, items, balls, evolution outcomes);
- the reachable move, ability, and item handlers, split into declared `M1`,
  declared `M2`, undeclared, implemented, unimplemented, and non-slice `M1`;
- `pendingRoots`: configured root IDs with no authored record yet.

The default `pnpm validate` script passes `--m2-gate`, so the package command
runs the cumulative M2 gate; `validate:m2-gate` is its explicit alias. The
`validate:m1-gate` script passes `--m1-gate` and stays pinned to the M1
configuration. The lower-level CLI `validate` command without a gate flag
remains available as a non-blocking report for authoring (and for the two-mode
negative tests); `pnpm slice:coverage` is the report-only command.

The M1 starter configuration is pinned in `design/m1-gate.json` (the
27-species subset). Slice coverage reads that pin rather than the mutable
`design/starters.json` `selection`, so the M1 gate and slice coverage stay on
the M1 contract after #126 flipped the live selection to the full pool. The
same pinned selection is supplied to asset loading as the starter-selection
family input, so the required starter art/audio slots, the slice asset forms,
and the asset-coverage classification all follow the pin for M1/slice runs.
The cumulative M2 gate and the whole-corpus `pnpm assets:coverage` report use
the live design selection, so M2 still sees the full 312-starter asset scope.
Starter placeholders for the rest of the pool are derived from the fixed
312-species starter pool rather than the effective selection, so they exist in
every build even when M1 runs use the pinned input.
A gate
run fails with `M1-GATE-PIN-MISSING` when the pin is absent and
`M1-GATE-PIN-UNKNOWN-SPECIES` when the pin names a species outside the fixed
starter pool; `SLICE-STARTER-SELECTION` reports at the pin location when it
drifts from the slice wild starter set. The strict contract enforces
the slice roots, the 35 Hearthplain entries, the 4 sub-areas, the pinned
27-species starter subset, the Orris/Diancie/Marlow/bike-dash content, maps,
waypoints, healing, POIs, and all slice-reachable handlers. Gate-mode failure
codes are:

- `SLICE-ROOT-PENDING` — a configured root has no authored record;
- `SLICE-HANDLER-MILESTONE` — a reachable handler is declared `M2`;
- `SLICE-HANDLER-UNDECLARED` — a reachable handler has no declaration;
- `SLICE-HANDLER-UNIMPLEMENTED` — a reachable handler has no implementation;
- `SLICE-HANDLER-NONSLICE-M1` — a non-slice handler is declared `M1`;
- `SLICE-STARTER-SELECTION` — the selection is not the slice wild starter set;
- `M1-GATE-PIN-MISSING` — the checked-in M1 pin is absent;
- `M1-GATE-PIN-UNKNOWN-SPECIES` — the pin names a species outside the pool;
- `SLICE-DESIGN-MISSING` — `design/slice.json` is missing;
- `ZONE-FIELD-MUSIC` — a slice zone omits its field cue or a zone cue does not
  resolve to a declared music asset.

The handler-milestone rule is: every handler the slice can reach is declared
`M1` and implemented; every handler it cannot reach stays `M2`. Declarations
and implementations live with the code-owned handler registry in
`packages/core/src/content/handlers/`; the per-family `*-implementations.ts`
existence lists are what coverage reads. A declaration or test fixture alone
never counts as an implementation. An authored item-design record may carry
`battleUse: true`; those ids resolve a runtime `use-item` handler keyed by the
item id, so they join item handler coverage even when the item's held behavior
is inert. The marker is content data, not a code list. The M1 suite includes
positive derivations and negative fixtures for each gate-mode code
(`tests/slice-coverage.test.ts`).

At the final M1 content snapshot the gate is fully green with `pendingRoots:
[]`: the authored slice has 2 quests, 9 map sources, 35 wild entries, 41 slice
items, and the pinned 27-species starter subset. All 231 reachable handlers (122
move / 68 ability / 41 item) are declared `M1` and implemented. See
[m1-gate.md](m1-gate.md) for the current gate status and the open
prerequisites.

M2 (#126) flipped `design/starters.json` `selection` from the 27-species subset
to `{ "kind": "all" }`; the checked-in `design/m1-gate.json` pin keeps the M1
contract unchanged. Implement the remaining rules/handlers and keep
milestone declarations as staging metadata: the cumulative M2 gate enforces
declaration and implementation completeness, not labels. Keep the canonical
content IDs; the accepted M2 save change is the schema-version-2 pins section
with its pure v1→v2 migration (#102).

## Full-roster handler coverage and the M2 gate

`pnpm coverage:handlers` (CLI `coverage-handlers`) derives the full in-scope
handler set from content and reports it without failing on known gaps. The
scope is every bespoke move handler, handler-bearing ability, held-item
handler, ball catch handler, and design-declared `battleUse` item, plus the
explicit non-handler behaviors: declarative-effect moves and
`inertInSingles` abilities. The report shape is `{ ok, scope:
"handler-coverage", issues, coverage, counts }`. `coverage` carries:

- `scopes.move`, `scopes.ability`, `scopes['held-item']`, `scopes.ball`, and
  `scopes['battle-use-item']`, each with its content `entries`, distinct
  `handlerIds`, and `declared`, `implemented`, `undeclared`, and
  `unimplemented` lists;
- `declarativeMoves` — the sorted behavior table of 350 `{ id, effectKind }`
  rows;
- `inertAbilities` — the sorted 14 ability ids that are inert in singles;
- `counts` — derived totals for the 778 moves (428 bespoke handlers + 350
  declarative), 295 abilities (281 handlers + 14 inert), 204 held items, 23
  balls, 25 battle-use items, and 961 in-scope handlers, with declaration and
  implementation totals.

At #100 the report derives 961 in-scope handlers: 951 declared, 231
implemented, 10 undeclared, 730 unimplemented, and 720 declared-but-
unimplemented. The 10 undeclared ids are the battle-use items `elixir`,
`ether`, `full-heal`, `full-restore`, `hyper-potion`, `max-elixir`,
`max-ether`, `max-potion`, `max-revive`, and `revive`.

At the rules-complete checkpoint (#127) the same derived report is green:
961 in-scope handlers, all 961 declared and implemented, with no undeclared or
unimplemented ids; 350 declarative-effect moves and 14 inert-in-singles
abilities; and all 600 item rows resolving to a tested behavior family
(`tests/items.test.ts`). `tests/battle-properties.test.ts` adds seeded
fast-check invariants for damage, status, priority, hazards, abilities/items,
AI choices, catch shakes, and unique retreat/capture.
`tests/battle-content-integration.test.ts` samples the full production roster
for AI choice legality and ability/item battle-state invariants.

`pnpm validate:m2-gate` (CLI `validate --m2-gate`) is the cumulative gate. It
keeps the slice-root checks but replaces the M1 handler-staging rule with
full in-scope handler completeness (`M2-HANDLER-UNDECLARED` and
`M2-HANDLER-UNIMPLEMENTED`), replaces the 27-subset assertion with the
full-pool selection requirement (`M2-STARTER-SELECTION`), and reports the same
full-roster counts in its production report, including the same
`handlerCoverage` object shown by `pnpm coverage:handlers`. `--m1-gate` and `--m2-gate` are
mutually exclusive (`GATE-MODE-CONFLICT`). This is the default `pnpm validate`
gate; `validate:m2-gate` remains its explicit alias, and `validate:m1-gate`
keeps the pinned M1 contract green.

`tests/roster-behavior-table.test.ts` is the deterministic behavior-test table:
it runs every declarative-effect move through the headless battle engine,
checks the effect family's observable behavior, and runs every
`inertInSingles` ability to prove it leaves the battle transcript and state
unchanged. Its negative tests make an undeclared handler report
`BATTLE-HANDLER-MISSING` and a declared but unimplemented handler report
`BATTLE-HANDLER-UNIMPLEMENTED`; `tests/handler-coverage.test.ts` drives the
matching M2 gate codes and the content-derived gap lists.

## M3 content-complete gate, pinned M2 gate, and full-scope reporting

M3 changes the live content scope and the live acceptance plan, so #156
(M3-01) adds the M3 gate foundation without authoring world content:

- `design/m2-gate.json` — the checked-in M2 gate pin. It preserves the M2
  content scope (the slice root ids), the full 312-species starter selection,
  the M2-required asset scope (the authored coverage scope plus the 96
  authored/derived fixed required art slots and 25 audio slots), and the M2
  slice acceptance plan (content version, lane seeds, plan, and plan hash).
  `--m2-gate` and `--m3-gate` read the pin for the retained M2 contract, so
  the pinned M2 gate stays green while the live slice configuration, asset
  requirements, or acceptance manifest move on. A missing pin fails with
  `M2-GATE-PIN-MISSING`; a drifted starter list fails with
  `M2-GATE-PIN-STARTERS`. A plan mismatch is reported at
  `design/m2-gate.json.acceptance.*` with the same `ACQUISITION-PLAN-*` codes.
  `design/m1-gate.json` remains the M1 starter pin.
- `design/m3-gate.json` — the accepted full-corpus expectations for zones,
  sub-area maps, lairs, Seam layers, waypoints, quests, supporting and battle
  cast, trainers, gyms, League opponents, rival battles, field tasks,
  Glasshouse exhibits, and the asset/audio corpus. Expectations are counted
  from content (compiled maps, world-index sites, quest shapes, cast and
  dialogue records, and asset coverage) against accepted design quantities.
  The accepted content families are `zones`, `wild-entries`,
  `zone-appearances`, `glasshouse-exhibits`, `field-tasks`, `gyms`,
  `trainer-classes`, `trainer-rosters`, `rival-battles`, and `league`; the
  trainer-roster row expectation counts each `rows` array on `trainer-rosters`
  records, and the battle-cast expectation is the gym plus League cast total.
  The `league` family count counts only `elite-four`/`champion` records; the
  `field-lead` record is reported in the raw family count but never
  as a League opponent.
  The M3 report also counts `trainer-placements` as `trainerPlacements`; the
  accepted corpus quantities do not fix a placement count, so that family is
  validated by its own placement rules instead of a fixed gate expectation.
- `validate --m3-gate` (script `validate:m3-gate`) — the explicit cumulative
  M3 gate. It runs the retained M2 contract against the M2 pin and reports
  every missing M3 corpus quantity as an `M3-GAP` issue with the expected and
  actual values, plus the same structured report in `m3Corpus`. The default
  `pnpm validate` stays the M2 gate until the M3 close-out ticket flips it.
  `coverage-m3` (script `m3:coverage`) prints the same M3 corpus report
  without the retained gate checks. `--m1-gate`, `--m2-gate`, and `--m3-gate`
  are mutually exclusive (`GATE-MODE-CONFLICT`). A missing M3 expectations
  file fails with `M3-GATE-CONFIG-MISSING`.

The M3 asset expectations cover every form and starter slot plus the live
fixed required art/audio slots. A placeholder is accepted only when its slot
id is listed in `design/m3-gate.json.assets.documentedFallbackIds` (the
documented Trumbeak PMD fallback); every other missing or placeholder slot is
an M3 gap. The M2-required subset stays protected by the M2 pin, and the M3
art/audio tickets add their accepted required slots to the live manifest;
`pnpm assets:coverage` remains the report-only asset coverage command.
`tests/m3-gate.test.ts` covers the M3 mode, the M2 pin, the
missing-content report, the mode-conflict rule, and the accepted-design
counts; the gap report on the M2 content is deterministic and contains no
M1/M2/slice failure.

## Single-save acquisition plan (M2-24)

`pnpm acquisition:plan` (CLI `acquisition-plan`) derives the deterministic
full-corpus single-save plan. The planner lives in `@pokeworld/core`
(`deriveAcquisitionPlan`) so the content validator and the acceptance pilots
share one implementation. Its inputs are content facts plus the manifest's
pinned bootstrap seed: the live content supplies all zones, every primary
wild entry, every obtainable item, all 23 balls, all 522 admitted evolution
outcomes, and all 94 Legendary/Mythical quests; the design files supply
forms, evolutions, quests, per-save limits, and starter selection. Nothing in
the planner names a species, form, route, item, or zone.

The content pipeline rolls the six offered starters exactly as the acceptance
bootstrap does (same pool order, nature order, and shared seeded PRNG from
core), and the plan records the first rolled candidate as the chosen starter.
The target set is the complete admitted corpus: every species, every
persistent variant form, and every Legendary/Mythical quest. Those targets are
content-derived and required, so a lost route fails the plan instead of
shrinking the targets. The M2 slice target is still derivable for the pinned
M2 gate. The full plan's accounting is exactly 1,025 species (the starter plus
the other 1,024 acquisitions), 99 persistent variant-form flags (one chosen
branch of each of the four per-save alternatives, never both), and 94
Legendary/Mythical quests. The six quest-routed species with evolution routes
resolve their quests against the owned instance when the evolution is the
chosen route. The plan:

- records the first of the six rolled starters and includes its reachable
  line even when it is outside the slice world content;
- picks exactly one admitted route per target and never a form-change route
  as a first acquisition;
- keeps one branch of every per-save form alternative, choosing the declared
  alternative and never the base form;
- adds extra source instances for branching evolutions through a repeatable
  wild route (for example Eevee's three evolutions need three Eevee) or, for
  an evolution-only intermediate form, through the evolution chain that
  produces it (for example a second Dartrix is a second Rowlet evolved into
  Dartrix);
- adds a resolve-owned quest step when a unique species is acquired by a route
  other than its quest, and never fills a unique slot twice;
- orders evolutions, form changes, and quest resolution after their source
  acquisition, with a deterministic topological order;
- checks consumed item quantities against the named per-save item limits and
  treats form-change items as reusable.

The plan hash is `sha256` over the canonical plan. `pnpm validate:m3-gate`
derives the full plan, fails with `ACQUISITION-PLAN-*` when no valid plan
exists, and checks that `acceptance/manifest.json` records the same plan and
hash. `pnpm validate:m2-gate` derives the slice plan and checks that the
checked-in `design/m2-gate.json` pin records the same plan and hash (the M2
slice acceptance plan it preserves). Passing `--acceptance-manifest <path>`
makes either gate check that manifest instead, which is the
negative-fixture seam. The live `acceptance/manifest.json` carries the full
plan itself so the headless and browser pilots consume the validated plan
directly. The M1 gate also reports plan failures, but only the M2/M3 gates
check a recorded plan. The default `pnpm validate` remains the M2 gate until
the close-out ticket flips it.

Plan issue codes are `ACQUISITION-PLAN-MISSING`,
`ACQUISITION-PLAN-UNOBTAINABLE`, `ACQUISITION-PLAN-QUEST`,
`ACQUISITION-PLAN-STARTER`, `ACQUISITION-PLAN-LIMIT`,
`ACQUISITION-PLAN-ALTERNATIVE`, `ACQUISITION-PLAN-UNIQUE`,
`ACQUISITION-PLAN-ORDER`, and `ACQUISITION-PLAN-HASH` /
`ACQUISITION-PLAN-MISMATCH` for a recorded plan that disagrees with the
content-derived plan.

## Asset manifest pipeline

The slice asset manifest is authored under `content/assets/`; `content/assets/README.md`
is the authoring contract. `pnpm validate` and `pnpm content:build` read every
`content/assets/manifest/*.json` category source plus the coverage `scope.json`,
then validate stable logical ids, provenance fields, local vendored files,
non-empty fallback chains, placeholder and authorship policy, audio duration and loop
points, environment `fallbackColor` fills, partition ownership, form/type/status/ball references and required-slot
coverage. The derived slice forms come from the coverage zones' zone
appearances (Hearthplain's wild set already includes the 27 slice starters), a
configured subset selection when one is used, explicit scope form roots and
reachable evolution targets; each requires its three form asset keys plus a
`cry:<formKey>` slot, the four T1 battle variants (`battle-animated`,
`battle-back`, `battle-shiny`, `battle-back-shiny`), and the synthesized
`cry-fallback:<formKey>` slot. Type badges (18), status badges (6) and ball
sprites (23) are derived from content. Each category file declares its own
fixed required slots.

Every starter default form in the fixed 312-species pool that falls outside the
slice asset scope receives labeled placeholder entries for whichever of its
nine per-form slots has no authored entry: the art slots reuse
`placeholder:art` and the `cry`/`cry-fallback` slots reuse the placeholder
audio terminal. The derivation reads the fixed starter pool, not the effective
validation selection, so `pnpm content:build` and every gate contain the same
entries. Slice forms are excluded from this derivation, so a missing final slot
on one of the 86 slice forms still fails `ASSET-MISSING`; authored entries
always win on the remaining starter forms, so M3 can replace placeholders one
slot at a time. After #161 authored their battle/dex/variant slots and #162
their overworld slots, the 285 starters outside the slice scope retain only
their two cry derived placeholders. The derived entries are ordinary manifest records in the
runtime `assets` family, generated credits, and the coverage report.

`pnpm assets:coverage` (`coverage-assets`) is the deterministic whole-corpus
report. It enumerates every canonical form with its three form asset keys, four
battle variants and primary/fallback cry slots; every starter in the fixed
starter pool with its selection-derived classification; and every audio slot
(the fixed authored required slots plus the derived per-form cries). Slots
derived from the current coverage scope, the current starter selection and the
fixed authored required slots are `m2-required`; the remaining canonical form
slots and starter records are `m3-pending`. The full 312-species starter pool
is M2-required under the committed `all` selection, without a code change or a
hand-maintained slot list. Missing M2-required slots
fail `pnpm validate` with `ASSET-MISSING`; M3-pending gaps are listed in the
report's `gaps` and never fail the gate. The report also lists placeholder
entries and fallback-chain problems (missing chains, dangling targets and every
entry on a cycle). It reads only local content, emits no timestamps, and
repeats byte-identically. `pnpm validate` remains the blocking authority: a
missing M2-required slot is reported there as an `ASSET-MISSING` issue and in
the coverage report's `gaps.missingM2Required`.

The runtime `assets` family holds the validated entries and is booted as
`assets-boot`; the loader returns entries through `ContentSession.getAsset` and
`listAssets`. `content:build` copies each referenced local file to
`.generated/content/assets/<entry.file>` and writes deterministic, timestamp-free
`ASSETS.md` credits and `OFL-NOTICES.md`. No runtime network fetch occurs: the
entry `url` is provenance metadata, while runtime playback uses the local
`file`. T3 entries are rejected. AI-generated or AI-assisted entries are
accepted when their authorship is recorded and disclosed; the generated
credits carry an Authorship column.

The authored pack has 11,129 final entries and 51 placeholders. The final
entries cover the AI-generated T0 art (including the M2 pack's 8 battle
backdrops, 27 screen backdrops, the M3 pack's 39 zone environment sheets, the
M3 human sprite corpus's 86 sprites, and the M3-07 corpus's 279 original item
icons), first-build audio, the M3 audio catalogue (19 loops, the completion
fanfare, and 24 SFX), 298 T1 PokeAPI item sprites, the T1 battle/dex and
animated/back/shiny battle variants for all 1,143 forms (6,342 entries added
by #161, with Xerneas' static animated alias), 978 T2 PMD Idle overworld
species sheets plus 117 admitted-alternate base-species aliases, TPC primary
cries for all 1,143 canonical forms with a synthesized fallback for each, two
CC0 ambience beds, and the OFL font. The 48 authored non-terminal placeholders
are exactly the documented overworld fallbacks: the 47 PMD species gaps
(including Trumbeak) plus `gimmighoul-roaming`; the other three authored
placeholders are the `placeholder:` terminals. The 600
`ui:item-icon-<itemId>` entries sit alongside the retained M2 `ui:item-icons`
sheet (298 PokeAPI T1, 23 reused T0 balls, 279 original AI-generated T0 icons)
and the runtime menu resolves per-item entries with the sheet as fallback. All
per-form slots are now authored, so the pipeline adds no derived starter
placeholders; the runtime holds 11,180 entries: 11,129 final and 51
placeholders. `pnpm size:check` measures the frozen first-build audio package
(the entry ids pinned in `tools/audio/first-build-audio-ids.json`: the 25
M1/M2 fixed cues and the 86 slice cry slots) as unique local files: at most
20 MB raw (`first-build-audio`, `SIZE-AUDIO-BUDGET`). The whole audio corpus
(M3 catalogue plus the #164 cry corpus) is reported separately as `full-audio`
with no ceiling, because the full offline-media ceiling is an M4 measurement.
A missing file fails with `SIZE-AUDIO-FILE-MISSING`. Art files are excluded
from the audio budgets.

Stable codes: `ASSET-SCHEMA`, `ASSET-DUPLICATE`, `ASSET-MISSING`,
`ASSET-DANGLING`, `ASSET-PARTITION`, `ASSET-FALLBACK-MISSING`,
`ASSET-FALLBACK-CYCLE`, `ASSET-TIER-T3`,
`ASSET-PLACEHOLDER`, `ASSET-PROVENANCE`, `ASSET-FILE-MISSING`,
`ASSET-AUDIO-METADATA`, `ASSET-AUDIO-LOOP`, `ASSET-ENV-COLOR`, `ASSET-FONT-LICENSE`,
`ASSET-DIR-MISSING`, `ASSET-MANIFEST-MISSING`, `ASSET-SCOPE-MISSING`.

The adapters are split by environment: `@pokeworld/adapters` (and
`@pokeworld/adapters/node`) stay Node-oriented for M0 tooling, while
`@pokeworld/adapters/browser` exports the browser chunk source, Web Audio
backend and portable audio service without importing any Node built-in.
`@pokeworld/adapters/audio` exports the headless-testable service seam.

## Map compiler and runtime scene data (M1-04)

Authored Tiled maps live one per file at `content/maps/<map-id>.tmj`; the
source directory is read at build time only. The M1 slice authors 9 maps: the
four Hearthplain sub-areas, the archive, healing and shop interiors, Marlow's
gym, and the Quarry Stair Heart-Cut lair. A source is an orthogonal finite
map with embedded tilesets, required `ground`, `detail`, `overhead` tile
layers and one `objects` object layer. Layer data is either CSV/plain JSON
(`data` as a number array) or uncompressed Base64 (`encoding: "base64"`);
compressed layers and flipped/rotated gids are rejected. Each embedded
tileset tile carries a Tiled type/class (its terrain type) and a `walkable`
boolean, and the tileset's `assetId` custom property names its asset-manifest
slot. The map-level custom properties are `id` (equal to the file base name),
`name`, `zoneId`, `subAreaId`, `environment` (`town`, `field`, `interior`),
optional `startMap`, optional comma-separated `requiredSites`, and optional
`allowNoTransitions`.

Objects are pixel-positioned Tiled rectangles named with their stable
kebab-case id; `type`/`class` selects one of the compiler's kinds:

- `prop` — `assetId`, `blocks`, optional `label`/`interactionId`.
- `npc` — `assetId`, `label`, facing, optional `interactionId`; NPC footprints
  block movement so the player faces them from the adjacent tile.
- `site` — an open kebab `siteKind` plus `label` (the Hearthmark, healing
  service, shop, gym, archive lab, waypoint, POI, lair, ...).
- `transition` — `trigger` (`enter` or `interact`), `targetZone`,
  `targetSubArea`, `targetAnchor`.
- `spawn` — `role` (`player-start`, `entry`, or later `wild`), `anchorId`,
  optional facing/`referenceId`.
- `light` — `radius`, `#rrggbb` `color`, `intensity`; at most ten per map.

The compiler validates source shape, layer kinds/sizes, gid bounds, tile
definitions, object ids/types/coordinates, required sites, player-start
spawns, every transition target map and anchor across the map set, the
128×128-tile cap, the ten-light cap, and each compiled map's 1 MB gzip
budget. Stables codes include `MAP-SOURCE-SCHEMA`, `MAP-FILE-NAME`, `MAP-ID`,
`MAP-SIZE`,
`MAP-PROPERTY`, `MAP-LAYER-MISSING`, `MAP-LAYER-DUPLICATE`,
`MAP-LAYER-KIND`, `MAP-LAYER-SIZE`, `MAP-LAYER-ENCODING`, `MAP-LAYER-DATA`,
`MAP-TILE-BOUNDS`, `MAP-TILE-FLAG`, `MAP-TILE-DEFINITION`,
`MAP-TILESET-RANGE`, `MAP-TILESET-SIZE`, `MAP-TILESET-DEFINITION`,
`MAP-OBJECT-ID`,
`MAP-OBJECT-TYPE`, `MAP-OBJECT-BOUNDS`, `MAP-OBJECT-PROPERTY`,
`MAP-SITE-REQUIRED`, `MAP-PLAYER-START`, `MAP-SPAWN-ANCHOR`,
`MAP-SPAWN-BLOCKED`, `MAP-TRANSITION-MISSING`, `MAP-TRANSITION-BLOCKED`,
`MAP-TRANSITION-TARGET`, `MAP-TRANSITION-ANCHOR`, `MAP-START-MAP`,
`MAP-SUBAREA-DUPLICATE`, `MAP-ZONE-UNKNOWN`, `MAP-ASSET-UNKNOWN`, and
`MAP-BUDGET`.

Compiled output is deterministic typed scene data: `maps` holds one record per
map id, and `map-index` is a small boot family that resolves a save
location's zone/sub-area to a map without loading the map chunk. Every map
record has a `layers` grid (`ground`, `detail`, `overhead`), a precomputed
`collision` grid (non-walkable ground tiles, blocking prop footprints, and NPC
footprints), typed `objects`, and `spawns` with tile positions. `maps` is one
lazy chunk per map; `map-index` boots as `map-index-boot`. `ContentSession`
exposes them through `getRecord(MAPS_FAMILY_ID, mapId, runtimeMapSchema)` and
`getRecord(MAP_INDEX_FAMILY_ID, mapId, mapIndexRecordSchema)`; the
application's `loadWorldCatalog` reads the index and loads one map chunk on
demand. `tools/size-check.ts` gives each runtime map chunk its own 1 MB gzip
budget (`SIZE-MAP-BUDGET`). The CLI accepts `--maps-dir` (default
`content/maps`, sibling of `--content-dir`).

`@pokeworld/core` owns the runtime object union (`packages/core/src/world/objects.ts`)
and the pure movement/collision/facing/interaction/anchor rules
(`packages/core/src/world/map.ts`). `@pokeworld/adapters/scenes` renders a map
snapshot with Phaser 4.3 (y-sorted props/NPCs/player, tile-stepped positions,
camera follow, drop shadows, 3/4 oblique block faces, additive lights for the
authored limit, and day/night plus zone-weather overlays); the scene never
dispatches commands or mutates the save. Later map tickets add object kinds by
extending that union and the compiler branch, not by rewriting the loader,
application, or scene.

Transitions accept the same optional `visibleWhenFlag`/`hiddenWhenFlag`
authoring as props, so an opened lair gate is content, not a hardcoded map
branch. A spawn role of `unique` names the confronted species in its
`referenceId`; the application derives its visibility from the owning mythical
quest's confrontation beat and the unique slot, never from a wild entry. The
Heart-Cut's interior is the first authored lair room.

Unique confrontation rooms inside the Seam are separate interior maps in zone
`seam` whose `subAreaId` is the room id, not `warp`, `rift`, or `inverse`. The
M3 gate counts `seamLayers` only from the three accepted Seam layer sub-areas
(`SEAM_LAYERS` in `@pokeworld/core`) and counts every distinct map with a
`role: unique` spawn as `maps.confrontationRooms`, so extra Seam rooms never
inflate the layer count while still counting as rooms.

## Test-only fixture family

The M0-01 walking-skeleton fixture remains at `packages/content-pipeline/fixtures/fixture-family/` and its commands remain for test-only use:

- `pnpm content:fixture:build` → `.generated/fixture-content/`
- `pnpm content:fixture:validate`

The fixture is **not admitted game content**. Production commands (`fetch`, `import`, `validate`, `content:build`, `build`, `size:check`) never read it. The fixture pipeline still proves generic canonical → override → design layering and the boot/lazy chunk edge for the M0-01 seam tests.

A small pinned base-table cache lives at `packages/content-pipeline/fixtures/upstream-base-tables/` for offline base-table importer tests, a pinned moves source fixture lives at `packages/content-pipeline/fixtures/upstream-moves/` for the moves importer tests, a pinned abilities source fixture lives at `packages/content-pipeline/fixtures/upstream-abilities/` for the combined base-table/moves/abilities importer tests, a pinned species source fixture lives at `packages/content-pipeline/fixtures/upstream-species/` for the species, default-form, alternate-form, and gender-override importer tests, and a pinned items source fixture lives at `packages/content-pipeline/fixtures/upstream-items/` for the items importer tests. All are test-only and are not the production snapshot. The production cache is `.cache/upstream/`.

## Quest and dialogue schema (M0-12) and the M1 slice corpus

The versioned quest and dialogue family is a separate authored design-content
family under `content/quests/`, beside `content/pokemon/`.
`content/quests/version.json` declares `schemaVersion: 1`. M0 shipped the
schema scaffold with no corpus; M1 authors the Hearthplain slice corpus:
Orris's Request `side.orchard-second-harvest` with its dialogue states, flags,
and crate interactions, Marlow's gym dialogue, and Diancie's four-beat quest
`mythical.diancie` (the Singing Seam, Carbink Dance, Diamond Storm, and
Heart-Cut confrontation) with its trial handlers, lair interior, and unique
encounter. The remaining side quests and the rest of the Legendary/Mythical
roster stay with their owning tickets.

Zod schemas in `@pokeworld/core` (`packages/core/src/content/records/quests.ts`)
are the single source of truth for the unified quest model and its closed
condition, effect, reward, flag, beat, objective, cast, dialogue, discovery,
and interaction vocabularies. The content pipeline adds the 16 blocking `QST-*`
codes from #42 with a stable code and content location:

`QST-SCHEMA`, `QST-ID`, `QST-BEAT`, `QST-SIGNATURE`, `QST-LEAD`, `QST-UNIQUE`,
`QST-SIDE`, `QST-MAIN`, `QST-DIALOGUE`, `QST-JOURNAL`, `QST-FLAG`,
`QST-EFFECT`, `QST-HANDLER`, `QST-GATE`, `QST-REACH`, and `QST-MANIFEST`.

`pnpm validate` and `pnpm content:build` accept `--quests-dir <dir>`; it
defaults to the `quests/` sibling of `--content-dir` (`content/quests` for
production). A missing directory or an empty family is valid. The manifest
always registers the families `quests`, `cast`, `flags`, `dialogue`,
`discoveries`, and `interactions`; an empty family carries an empty record
index and no chunk. When a family has records it is emitted into a lazy chunk
and never enters `bootChunks`. The manifest still carries the record-ID →
chunk index. Loader lookups use the generic
`getRecord(familyId, recordId, codec)` seam and fail unknown IDs with
`CONTENT-UNKNOWN-RECORD`.

Handler IDs resolve only against the code-owned registry. The production
registry carries only handlers with a declared scope and allowed writes: the
M1 world seams (`world.shop`, `world.heal`, `world.field-heal`,
`world.field-task`, `world.gym`), the M3 `world.rival` and
`world.mini-boss` seams, the M3 `world.trainer` seam for placed ordinary
trainers, and the Diancie trial handlers
`mythical.diancie.carbink-dance` and `mythical.diancie.diamond-storm`, each
declared with the exclusive flag groups it may `choose`. A `world.mini-boss`
interaction binds one NPC cast member to the quest's `miniBoss` declaration;
the controller starts its class-roster trainer battle while the quest is
active at the trial beat, and the win records the derived
`world.miniboss.<castId>.won` flag, which is never authored as an effect.
Placeholder handler IDs in test fixtures cannot pass production validation;
tests inject a test-only declaration. Corpus-scale rules (the 94
Legendary/Mythical coverage and side density) are parameterized by
`QuestCorpusExpectations` and exercised locally by test fixtures. The 16
`QST-*` codes and corpus-dependent rules are blocking for the real M1 slice
content, not only for fixtures.

The #42 worked fixtures are carried verbatim under
`packages/content-pipeline/fixtures/quests/worked/` for schema tests. A small
synthetic production-layout corpus under
`packages/content-pipeline/fixtures/quests/corpus/` drives the validation,
lazy-manifest, loader, and negative tests. Both are test-only and are not read
by production commands; no #42 fixture is admitted content.

M2 completes the generic quest contract without adding production quest
content. The fixture corpus carries a validated example of every closed
condition and effect kind, every quest-kind reward allowlist, an exclusive
flag group, an initial-true flag, both interaction events, all three
interaction targets, and the supporting-cast dialogue state keys. Validation
resolves form, sub-area, wild-species, zone-band, weather-state, and
variant-flag references against the merged content; `weather` uses the
(from content facts) and read as true on older saves that predate them.
Runtime advancement and journal projection receive the current zone's derived
weather without storing it in the save; `countAtLeast.objectives` is scoped to
the owning quest so one quest can never count another's ready objectives. The
save shape stays exactly the existing `quests` and `flags` fields. M3 adds the
closed `{ "badge": "<badgeId>" }` condition for content that must name one
earned badge, such as a gym's post-battle dialogue; the save projection
exposes the earned badge-id set alongside the badge count. Validation treats
it like `badgeAtLeast` when judging quest-progression gates.

### Slice quest content and world changes

The M1 Request `side.orchard-second-harvest` has two beats. The social lead is
Orris's Starter Town interaction, which records the quest and selects the
request, hand-over, or post-quest dialogue variant from saved state. Beat one
is derived from the three world flags `world.orchard.crate.1` through `.3`,
set by three authored Millrace Run crate interactions and their prop objects;
the crate props carry `hiddenWhenFlag` so they disappear once recovered. Beat
two derives from the recovered flag plus the hand-over prompt's
`world.orchard.crates-returned` flag. Its effects set the quest-owned
`side.orchard-second-harvest.orchard-replanted` flag, and the Starter Town
orchard-row props carry `visibleWhenFlag` on that flag so the local world
change appears after the quest. The reward is 1,000₽ plus one Miracle Seed,
granted once on completion. The quest is optional and battle-free, with no
fail state, timer, missable, marker, tracker, or waypoint.

### Diancie quest and the Heart-Cut

`mythical.diancie` is authored from the #36 design. The Singing Seam lead
records the world observations on the Quarry Stair cutting face and
dance-marks; the three pattern-peg and three strut flags are written only by
the two code-owned trial handlers. Each trial step is a two-member exclusive
flag group (`held` and `reset`); a wrong attempt chooses the reset member, so
the earlier held step is cleared without a counter or pending instance.
Progress is derived from the three `held` flags.

The two handlers are invoked by authored interactions through the one guarded
dispatcher (`runQuestHandler`), which checks the declaration scope and every
returned effect kind and flag write before the shared effect path applies
them. The Diamond Storm beat sets `mythical.diancie.heart-cut-open`, which
gates the Quarry Stair lair transition into the authored Heart-Cut map. The
Heart-Cut disables fast travel with a visible reason; its stage-gated unique
spawn node appears only while the quest is on its confrontation beat and the
Diancie unique slot is unacquired. Capturing the level-10 Diancie fills the
unique slot, records the Dex state, closes the quest at its final beat, and
sets the local `mythical.diancie.colony-settled` world flag in the single
battle-end acquisition write. Flee, defeat, and knockout leave the slot
unacquired, the quest on the confrontation beat, and the same node available.
The quest grants no inventory item, currency, form choice, Mega form, or
Diancite.

### Unique capture closure and non-capture routes

On a successful unique capture, the capture closure applies the final beat's
full effect list and the quest's `rewards` through the shared effect path in
the same battle-end autosave that fills the unique slot, records the Dex
state, closes the quest, and writes the static final-beat flags. Items, money,
discoveries, field abilities, discovered waypoints, completion marks, flags,
and `choose` effects all land in that one snapshot. A failed, fled, or
knocked-out capture attempt applies none of them and leaves the same node
available.

A quest or its final beat may declare `handlerId`. The capture closure invokes
each declared handler through `runQuestHandler` with the owning quest's scope
and the declaration's allowed effect kinds and flag writes. The handlers run
after the acquisition and the static final-beat effects/rewards, against that
completed snapshot, so they can read this quest's own inventory and flags;
their returned effects are applied in the same commit. A handler failure
aborts the capture commit instead of saving a partial state. Use a handler for
conditional or shared deliveries (for example, grant an item only while the
bag has none, or grant the item selected by an earlier choice flag); leave
unconditional delivery in the final beat or `rewards`.

Non-capture unique encounters (`acquisition` `gift`, `choice`, or `evolution`)
never activate a map `role: unique` battle node; their authored
interaction/hatch completes the quest. The confrontation room still carries
the `role: unique` spawn for the room gate. When an active capture node has a
`formChoice`, the spawn uses the option whose `flagId` is set in the save and
falls back to the species' default form when none is set.

### Human review checks

The validator enforces the mechanical `QST-*` invariants; some acceptance
criteria stay human checks and are not validator claims:

- Semantic originality of a quest's premise, beats, and signature content.
- Prose quality, voice, and readability of dialogue and journal text.
- Final naming of quests, beats, speakers, and flags.
- Local-only scope of a world change: the orchard rows appear only in Starter
  Town after this quest and do not alter another zone or quest.
- The slice's content review confirms no marker, HUD tracker, waypoint, or
  quest-available list is implied by the authored prose or UI.

These checks are recorded with the content review; automated tests assert the
content records, budgets, references, and the derived journal, not taste.

## Boundaries and offline contract

- `@pokeworld/core` may import only `zod`; `@pokeworld/application` may import only the core. Neither may use DOM, IndexedDB, Node built-ins, or network globals. `pnpm arch:check` enforces this, together with the inward package dependency matrix.
- Adapters and the content pipeline are the only layers that touch environment I/O. The web shell is the only Vite entry.
- `pnpm validate`, `pnpm slice:coverage`, `pnpm assets:coverage`, `pnpm test`, `pnpm typecheck`, `pnpm build`, and `pnpm size:check` never fetch upstream content.
- PR CI performs the frozen install and Playwright Chromium download in setup only. Gate steps run with package fetching disabled: typecheck, architecture check, the cumulative M2 validation (`pnpm validate`), the pinned M1 validation (`pnpm validate:m1-gate`), slice coverage, tests, production build, deterministic size checks, and the production Chromium slice smoke (#95) against the built app with real IndexedDB and content. The smoke self-serves `vite preview` on 127.0.0.1:4173, requires the prior build, and has no separate CI server step; CI uses bundled Chromium, while a local machine without it falls back to system Chrome (documented in `apps/web/e2e/README.md`). The PR gate stays offline and does not run the acceptance lanes.
- Nightly CI (`.github/workflows/nightly.yml`) runs the headless acceptance pilot, then the Chromium browser lane, then the Firefox browser lane. The browser jobs install Playwright Chromium and Firefox in setup, upload the evidence as artifacts, and run each lane once with no automatic retry; the Firefox job downloads the Chromium final save for the S11 cross-browser import.
- Accepted deterministic budgets: production app shell ≤ 600 KB gzip (614,400 bytes), boot content ≤ 1 MB gzip, each runtime map chunk ≤ 1 MB gzip, and the first-build audio package ≤ 20 MB raw; the Phaser no-physics guard must also pass. `pnpm size:check` reports all checks against `.generated/content` in one stable JSON report, including the uncapped `full-audio` corpus measurement (its ceiling is an M4 decision).

## M1 to M2 handoff (historical)

1. **Done (#126):** `design/starters.json` `selection` is `all`; the 312 pool
   records and IDs are unchanged and `design/m1-gate.json` keeps the M1
   27-species pin.
2. Implement the remaining rules and handlers; mark every newly slice-reachable
   handler `M1` with a real implementation and leave non-reachable handlers
   `M2`. Coverage derives the required set from content.
3. Add content through the same canonical → override → design families, map
   compiler, quest corpus, and asset/audio manifests. Add new slice roots to
   `design/slice.json` only when they are part of the configured scope.
4. Keep the canonical save shape; the M2 per-save pins section is the accepted
   schema change (version 2, pure v1→v2 migration, #102). Later milestones add
   content, not a migration, unless an ID is removed or renamed.
5. M2 adds the remaining interface/accessibility work and acceptance matrices
   on the same command-driven state tree. See [architecture.md](architecture.md).

## M2 to M3 handoff

1. **Content boundary.** M2 added no world content. The M0 data spine keeps the
   15 zones, 487 wild entries, 833 appearances, 8 Glasshouse exhibits, and
   1,143 forms; the authored world content remains the Hearthplain slice
   (9 maps, 2 quests, 1 shop, 1 field task, 35 slice wild entries). M3 authors
   the remaining zones, sub-areas, maps, quests, side content, trainers, and
   gyms through the same canonical → override → design families, map
   compiler, quest corpus, and asset/audio manifests. No new content family or
   second content source is needed.
2. **Slice roots.** `design/slice.json` keeps the M1 root list. M3 adds new
   slice roots only when they are part of the configured scope; the M2 gate
   keeps failing on `SLICE-ROOT-PENDING` for any configured root without an
   authored record.
3. **Handlers and quests.** Handler milestone declarations stay historical
   metadata; the M2 gate enforces declaration and implementation completeness,
   not staging labels. M3 adds the 93 Legendary/Mythical quest handlers on the
   code-owned handler contract and adds their quest content; the generic quest
   condition/effect/reward/flag vocabulary is complete.
4. **State and save.** The canonical save is schema v2 with per-save pins and
   the pure v1→v2 migration. Keep the stable IDs; later milestones add content,
   not a migration, unless an ID is removed or renamed. No slice-only save
   field or content shortcut exists to unwind.
5. **Assets.** `design/starters.json` stays on the full 312-species pool, and
   `design/m1-gate.json` keeps the 27-species M1 pin. Starter placeholders are
   derived from the fixed pool and M3 replaces them slot by slot; the
   whole-corpus `pnpm assets:coverage` report lists the M3 remainder and
   continues to fail only on M2-required gaps. Slice forms remain excluded
   from placeholder fallback, so a missing final slice slot still fails.
6. **Acceptance.** The planner and matrices are parameterized by content scope.
   M3 extends the target set to the full 1,025 species / 99 flags / 94 quests
   and updates `acceptance/manifest.json` (plan, hash, and content version) as
   a reviewable change; the checked-in manifest is already the single plan
   source shared by validation and both pilots.
7. **Gates and CI.** `pnpm validate` is the cumulative M2 gate;
   `pnpm validate:m1-gate` stays pinned; the PR gate stays offline and the
   nightly workflow runs headless then Chromium then Firefox acceptance with
   evidence artifacts and no automatic retry. M3/M4 remain separate milestone
   records and are not authorized by M2.

## Adding a later family

M1 onward should extend this pipeline without changing the layer order:

1. Add the design allowlist/design files for the new family.
2. Add the canonical generator and crosswalk in `packages/content-pipeline/src/production/`, reading only pinned cache files and applying the design allowlist at import.
3. Add the family's generated rows to the rejection report with reasons.
4. Add the core record schema and the family envelope/override schemas, then register the family in the canonical family table so overrides, crosswalk checks, revalidation, and bundling pick it up.
5. Add typed loader lookups in `@pokeworld/application`.
6. Add command-surface positive and negative tests at the pipeline boundary.
