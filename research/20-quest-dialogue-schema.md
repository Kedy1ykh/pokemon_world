# 20 — Quest and dialogue data schema and authoring tooling

**Ticket:** [Quest and dialogue data schema and authoring tooling](https://github.com/Kedy1ykh/pokemon_world/issues/42) · **Status:** resolved 2026-12-22

This note records the decisions accepted in the ticket. It is a design artifact, not implementation: no Zod schema, validator, runtime, or content corpus is written here. It fixes the checked-in data model for quests, dialogue, leads, interactions, journal discoveries, and their runtime state; the authoring workflow; the validation invariants; the test matrix; and the intake map for the content already designed in earlier tickets.

The ticket is **schema-first**: the decision note, validation contract, and a small worked fixture set ship here. The full quest corpus is transcribed during implementation, through the template and validator defined here.

Inputs: the map; [Main quest premise, tone, and optional league](https://github.com/Kedy1ykh/pokemon_world/issues/11); [Legendary and Mythical quest framework](https://github.com/Kedy1ykh/pokemon_world/issues/17); [Alternate forms: acquisition, battle behavior, and Pokédex treatment](https://github.com/Kedy1ykh/pokemon_world/issues/18); [Habitat and acquisition design for all species](https://github.com/Kedy1ykh/pokemon_world/issues/19); [Progression, catching, and battle economy](https://github.com/Kedy1ykh/pokemon_world/issues/20); [Side-quest system and open-world narrative density](https://github.com/Kedy1ykh/pokemon_world/issues/22); [Engine, architecture, and offline delivery](https://github.com/Kedy1ykh/pokemon_world/issues/23); [Pokémon and battle data model](https://github.com/Kedy1ykh/pokemon_world/issues/24); [Save, autosave, and new-game lifecycle](https://github.com/Kedy1ykh/pokemon_world/issues/25); [Controls, menus, accessibility, and presentation](https://github.com/Kedy1ykh/pokemon_world/issues/26); [Continent layout, route graph, and point-of-interest list](https://github.com/Kedy1ykh/pokemon_world/issues/28); [First-hour route and tutorial content](https://github.com/Kedy1ykh/pokemon_world/issues/30); [Battle animation, catch sequence, and feedback](https://github.com/Kedy1ykh/pokemon_world/issues/29); [Gym, Elite Four, Champion, rival, and ordinary trainer teams](https://github.com/Kedy1ykh/pokemon_world/issues/40); [Supporting cast and NPC roster](https://github.com/Kedy1ykh/pokemon_world/issues/41); [Evolution and level-up presentation](https://github.com/Kedy1ykh/pokemon_world/issues/44) (open).

Worked fixtures: [20-quest-fixtures](https://github.com/Kedy1ykh/pokemon_world/tree/main/research/20-quest-fixtures).

## 1. Content family and file layout

Quests and dialogue are a new **design-content family** alongside `content/pokemon/design/`; they are not part of the canonical Pokémon data and never touch the canonical layer.

```text
content/quests/
  version.json                       { "schemaVersion": 1 }
  cast.json                          cast registry (speaker IDs)
  flags.json                         flag registry (authored flags and exclusive groups)
  quests/<quest-id>.json             one quest per file
  dialogue/<script-id>.json          one dialogue script per file
  discoveries/<discovery-id>.json    one journal discovery per file
  interactions/<interaction-id>.json one logical trigger binding per file
```

- **Source of truth.** The checked-in JSON is the authored form. Zod schemas in code are the single source of truth for shapes; a JSON Schema generated from them gives editors completion and validation. There is no in-game editor, no narrative DSL, and no second source of truth. An optional scaffold command may only copy a template.
- **Schema version.** The family carries one integer `schemaVersion` in `content/quests/version.json`, bumped only on a breaking shape change, matching the content-family rule in [Pokémon and battle data model](https://github.com/Kedy1ykh/pokemon_world/issues/24).
- **Generated output.** Runtime quest/dialogue chunks and the Content manifest are build output under `dist/content/`; they are never hand-edited. The build emits deterministic ordering and a `contentVersion` hash, not timestamps.
- **Lazy loading.** All quest and dialogue content is lazy through the Content manifest. Only a generated ID→chunk index is known to boot; no quest text is in the boot bundle. The full offline download enumerates every quest/dialogue chunk. Exact chunk grouping is a packaging choice validated by the manifest; the manifest records chunk IDs, hashes, sizes, and dependencies.
- **No upstream IDs.** Species, forms, items, moves, abilities, zones, sub-areas, lairs, POIs, casts, and trainer classes are referenced by game-owned keys; the upstream crosswalks stay with [Pokémon and battle data model](https://github.com/Kedy1ykh/pokemon_world/issues/24) and the source layout data.

### Identifiers

- **Quest IDs** are immutable, namespaced kebab strings: `main.<slug>` (one main quest), `side.<slug>`, `legendary.<speciesSlug>`, `mythical.<speciesSlug>`. The `kind` field stays `legendary-mythical` for both Legendary and Mythical quests; the ID namespace records the classification.
- **Beat IDs** are unique within their quest; **objective IDs** are unique within their beat. Dialogue script, discovery, interaction, lead, cast, handler, and flag IDs are global and stable.
- **Flag IDs** are `<owner>.<kebab>` where the owner is the quest ID or `world`; derived system facts use their own game-owned IDs (for example `discovery.<id>` for a found journal discovery).
- **References are typed keys**, not bare strings in a shared namespace: `speciesId`, `formKey`, `itemId`, `moveId`, `abilityId`, `zoneId`, `subAreaId`, `lairId`, `waypointId`, `castId`, `trainerClassId`, `scriptId`, `discoveryId`, `interactionId`, and so on. IDs are immutable once shipped.

### Crosswalks

- **Zones and sub-areas** use the IDs in [Continent layout, route graph, and point-of-interest list](https://github.com/Kedy1ykh/pokemon_world/issues/28): `zoneId` plus `subAreaId` as `{ zoneId, subAreaId }`. Sub-area IDs are zone-local.
- **Lairs** have names but no IDs in the layout data. This schema mints stable game-owned lair IDs from the lair names (for example `aurora-spire`) with a crosswalk to the layout's `(zoneId, subAreaId, slot, name)`; all 42 names are unique. Validation checks the crosswalk against `research/10-continent-layout.json`. The map layout, POI counts, waypoints, and geometry do not change.
- **Waypoints** likewise get stable game-owned IDs (from the unique waypoint site names) with a crosswalk to the layout's 60 waypoint rows; `discoverWaypoint` references those IDs.
- **Cast IDs** are the `cast_id` values from [Supporting cast and NPC roster](https://github.com/Kedy1ykh/pokemon_world/issues/41) and [Gym, Elite Four, Champion, rival, and ordinary trainer teams](https://github.com/Kedy1ykh/pokemon_world/issues/40), plus core-cast IDs and content-authored one-off named speakers in the cast registry.
- **Trainer classes and rosters** use the class IDs and tier/variant roster keys from the trainer-roster research (for example `tinker`, `T1`, `rematch`).

## 2. The quest record

There is **one unified `Quest` model** for all three kinds. The shared grammar is beats, objectives, conditions, effects, rewards, leads, and (for Legendary/Mythical quests) the unique-encounter block. Kind-specific validation encodes the prior decisions.

```ts
type Quest = MainQuest | SideQuest | LegendaryMythicalQuest;

interface QuestBase {
  id: QuestId;                       // main.<slug> | side.<slug> | legendary.<species> | mythical.<species>
  kind: 'main' | 'side' | 'legendary-mythical';
  title: string;                     // working title
  journal: { lead: string };         // prose lead shown after in-world discovery
  leads: Lead[];                     // discovery routes
  beats: Beat[];                     // ordered; one active at a time
  rewards?: Effect[];                // kind-allowlisted effects, applied once at completion
  handlerId?: HandlerId;             // optional quest-level bespoke handler
}

interface MainQuest extends QuestBase {
  kind: 'main';
  // beats = the five chapters + epilogue
}

interface SideQuest extends QuestBase {
  kind: 'side';
  shape: 'request' | 'mystery' | 'site-trial';
  zoneId: ZoneId;                    // for per-zone density and journal context
  miniBoss?: MiniBoss;               // Site trial only; at most one
}

interface LegendaryMythicalQuest extends QuestBase {
  kind: 'legendary-mythical';
  speciesId: SpeciesId;
  uniqueEncounter: UniqueEncounter;
}

interface Beat {
  id: BeatId;                        // unique within the quest
  role?: 'lead' | 'trial' | 'confrontation' | 'chapter' | 'epilogue';
  title: string;
  goal: string;                      // player-facing goal (prose)
  journalLead?: string;              // main-quest one-line current lead for this chapter
  objectives: Objective[];           // ordered; all required
  completeWhen?: Condition;          // default: every objective's doneWhen
  effects?: Effect[];                // applied exactly once when the beat completes
  handlerId?: HandlerId;             // optional bespoke choreography (code-owned)
  signatureId?: string;              // Legendary/Mythical: marks the signature beat; globally unique
}

interface Objective {
  id: ObjectiveId;                   // unique within the beat
  text: string;                      // journal text; the journal derives "n/m" from progress
  doneWhen: Condition;               // done state is derived, never stored
  progress?: { flags: FlagId[]; target: number };  // optional n/m display
  assistHint?: string;               // optional Stronger-hints next-step line
}

interface MiniBoss {
  castId: CastId;                    // named mini-boss speaker
  trainerClassId: TrainerClassId;    // ordinary trainer class; its shared sprites
  roster: { tier: 'T1' | 'T2' | 'T3' | 'T4'; variant: 'base' | 'rematch' };
  level: number;                     // must equal the zone band top
  aiTier: 'boss';                    // Boss AI; standard battle rules
}

interface UniqueEncounter {
  speciesId: SpeciesId;              // one of the 94 Legendary/Mythical species
  site: { lairId: LairId } | { seamLayer: 'warp' | 'rift' | 'inverse' };
  level: number;                     // top of the site's zone band, or 70 in the Seam
  formChoice?: {                     // per-save alternative; exclusive flag group
    groupId: string;
    options: { formKey: FormKey; flagId: FlagId }[];
  };
  acquisition: 'capture' | 'gift' | 'choice' | 'evolution';
}
```

### Kind rules

| Rule | Main quest | Side quests | Legendary/Mythical quests |
|---|---|---|---|
| Count | One quest | 2 per zone (one Request, one Mystery) + the three first-hour Site trials + up to three other Site trials = 31–34 | 94 quests, one per Legendary/Mythical species |
| Beats | Five chapters + epilogue | 1–3 | 3–5 |
| Objectives | 1–3 per beat | Exactly one per beat | At least one per beat |
| Roles | `chapter` × 5 then `epilogue` | None | First `lead`, at least one middle `trial`, last `confrontation` |
| Leads | Opening lead | At least one | At least one social and one environmental, independent |
| Signature beat | None | None | Exactly one, with a globally unique `signatureId` |
| Kind block | None | `shape`, `zoneId`, optional `miniBoss` | `speciesId`, `uniqueEncounter` |
| Rewards | World flags, Renewed Bargain mark, journal entries | Reward menu from [Side-quest system and open-world narrative density](https://github.com/Kedy1ykh/pokemon_world/issues/22); no Legendary/Mythical, no new forms, no exclusive battle power, no completion-only route | Acquisition in the final beat, plus optional form-change/signature items or flavor; no currency/grind, no exclusive battle power |

- **Side-quest density:** every zone has one Request and one Mystery; Hearthplain, Glimmerwood, and Mirewood Basin each have one Site trial; at most three other zones have one. No zone has more than three side quests, at most one Site trial per zone, at most six Site trials and six mini-bosses in total. Side quests never use a lair or Seam layer and never target a Legendary/Mythical species or a new species/form.
- **Mini-bosses:** only a Site trial may declare one. A mini-boss is a named member of an existing ordinary trainer class using that class's shared sprites and a fixed tier/rematch roster of 2–4 non-Legendary Pokémon at the top of the zone band, Boss AI, standard rules, one-time reward. The three first-hour mini-bosses use their class's T1 rematch roster, itemless, at level 10/14/14 as fixed in [First-hour route and tutorial content](https://github.com/Kedy1ykh/pokemon_world/issues/30).
- **Main quest:** one quest, five chapters plus epilogue, 1–3 objectives per beat, no Legendary staged, no badge/league/Legendary/other-quest prerequisite, no branching outcome. The epilogue is the closing beat and sets the **Renewed Bargain** mark and journal entry; its optional conversations are world flags/dialogue, not required objectives.

### Beats and objectives

- **Strictly ordered, one active beat at a time.** No parallel or branching beats. Discovery activates the first beat; completing a beat activates the next; completing the final beat completes the quest. Effects fire exactly once at each transition; completion is permanent; nothing reverts.
- **Objectives** within a beat are all required and may complete in any order. A beat's completion condition defaults to every objective's `doneWhen`; an authored `completeWhen` may add conditions. Objective done state and progress are **derived** by evaluating conditions/counters, never stored.
- **Counted objectives** use `progress: { flags, target }` for the journal's `n/m` display and a matching `countAtLeast` condition; the flags are declared. Conditions may also count objectives in the same beat/quest.
- **Signature beats:** exactly one beat per Legendary/Mythical quest carries a globally unique `signatureId`. Validation enforces one per quest and global uniqueness; the semantic requirement that the signature beat is one only that species' lore could produce remains a content-review check.
- **Failure and retry:** there is no failure state, failure counter, pending instance, or decrement effect. A failed Legendary/Mythical encounter leaves the quest at the confrontation stage and the same single instance at its site; a lost battle follows the whiteout rule; rewards and effects are granted once. A lost mini-boss battle may be re-challenged; the reward is granted once. Quest artifacts are never consumed by failure.
- **Optionality:** all quests are independently attemptable and may be ignored indefinitely. A quest never gates or is gated by another quest, the league, badges, or a Legendary/Mythical acquisition (except the Legendary/Mythical quest's own species). Completion tracks and the Pokédex are independent.

## 3. Leads, interactions, and journal discoveries

### Leads

```ts
interface Lead {
  id: LeadId;                        // unique within the quest
  kind: 'social' | 'environmental';
  source: { interactionId: InteractionId } | { discoveryId: DiscoveryId };
  condition?: Condition;             // when present, must match the referenced trigger
}
```

- A **Lead** is a quest-owned declaration of an in-world discovery route. The actual discovery effect is declared once on the referenced interaction (or its discovery) as `{ discoverQuest: questId }`; it is not duplicated on the lead.
- Legendary/Mythical quests need at least one **social** and one **environmental** lead from independent sources; a missed NPC never dead-ends the quest. Side quests need at least one lead; Mysteries may have no giver. The main quest needs its opening lead (the cracked Hearthmark discovery in Starter Town).
- No lead may be gated by another quest; the validator checks this through the dependency analysis in section 9. A `discoveryId` lead source resolves through the interaction that records that discovery; that interaction's effects must also discover the quest.

### Interactions and trigger events

```ts
interface Interaction {
  id: InteractionId;
  target:
    | { kind: 'npc'; castId: CastId }
    | { kind: 'object'; objectId: string; site: SubAreaRef }  // logical note/object
    | { kind: 'site'; site: SubAreaRef };                     // authored site event
  event: 'interact' | 'enter';
  condition?: Condition;
  scriptId?: ScriptId;               // defaults to the cast entry's script for NPCs
  handlerId?: HandlerId;             // bespoke trigger action (battle, scene)
  effects?: Effect[];                // world-level effects; simple flag writes, discoverQuest, ...
}

interface JournalDiscovery {
  id: DiscoveryId;
  title: string;
  prose: string;
  site?: SubAreaRef;                 // logical context; placement stays with world content
}
```

- An **Interaction** is the only runtime trigger binding. It binds a target (a cast NPC, a logical note/object, or a site event) to an event (`interact` or `enter`), a condition, an optional dialogue script, and conditional effects. It is the only place gameplay logic fires from an interaction; dialogue scripts stay logic-free outside prompts/handlers.
- **Trigger events are exactly `interact` and `enter`.** Battle end, evolution, item pickup, dex registration, and unique acquisition are domain state changes that conditions observe, not trigger types. Starting a battle or scene is a handler/trigger action, not an effect.
- **Physical placement, spawn anchors, and object coordinates remain world/Tiled content.** This schema owns only the logical target IDs and site references. [Continent layout, route graph, and point-of-interest list](https://github.com/Kedy1ykh/pokemon_world/issues/28) owns the map and POIs.
- **Journal discoveries** are standalone content, not quests. `recordDiscovery` marks the derived flag `discovery.<id>` and the journal shows title/prose; they never gate anything. `discoverQuest` belongs on interactions/trigger records, not in a quest's own beat/reward effects.

## 4. Unique confrontations and the UniqueSlot

- Each Legendary/Mythical quest carries **one `uniqueEncounter` block**. The final `confrontation` beat is the block's beat; it declares `{ acquireUnique: { speciesId } }` in its effects together with a completion condition on the target species' unique slot being acquired. Validation requires the quest species, encounter block, final beat, and acquisition effect to agree.
- Across content, the **94 Legendary/Mythical species are covered exactly once** by 94 quests. The seed level is the top of the site's zone band, or 70 in the Seam's layers (from [Progression, catching, and battle economy](https://github.com/Kedy1ykh/pokemon_world/issues/20) and the generation batches). Each form option is an admitted form of that species; the per-save form alternative is an exclusive flag group, and the unchosen form is never obtainable in that save.
- Unique confrontations are **not wild entries**; side quests never use a lair or Seam layer and never target a Legendary/Mythical; no main-quest beat stages a Legendary. Acquisition method is `capture` by default, or the authored `gift`, `choice`, or `evolution` episode where canon calls for it.
- **`UniqueSlot` remains the single truth** for ownership ([Pokémon and battle data model](https://github.com/Kedy1ykh/pokemon_world/issues/24)). Acquisition goes through the one domain-level operation: it fills the slot only when free and registers the species. Evolution may fill the slot first; the quest then resolves against the owned instance and closes with no second capture or instance. Failure/retry never writes a pending instance or counter. No save-scumming resistance is added; rollbacks/reloads behave as [Save, autosave, and new-game lifecycle](https://github.com/Kedy1ykh/pokemon_world/issues/25) decides.

## 5. Conditions

Conditions are a **closed, read-only boolean expression** evaluated by the headless core. They never mutate state and contain no arbitrary code. Bespoke checks live in handlers and surface as flags.

```ts
type Condition =
  | { all: Condition[] }
  | { any: Condition[] }
  | { not: Condition }
  | { flag: FlagId }
  | { questStatus: QuestId; status?: 'active' | 'complete'; beatId?: BeatId }
  | { itemAtLeast: { itemId: ItemId; count: number } }
  | { moneyAtLeast: number }
  | { dex: { speciesId: SpeciesId; state: 'seen' | 'caught' } }
  | { variantFlag: { speciesId: SpeciesId; formKey: FormKey } }
  | { uniqueSlot: { speciesId: SpeciesId; state: 'acquired' | 'unacquired' } }
  | { owned: { speciesId: SpeciesId; formKey?: FormKey } }
  | { fieldAbility: FieldAbilityId }       // bike-dash | climb | swim-dive | glide
  | { badgeAtLeast: number }
  | { completionMark: CompletionMarkId }   // renewed-bargain | champion | pokedex-complete
  | { zone: ZoneId }
  | { subArea: SubAreaRef }
  | { timePhase: 'dawn' | 'day' | 'dusk' | 'night' }
  | { weather: WeatherId }                 // the Habitat and acquisition weather states
  | { countAtLeast: { flags?: FlagId[]; objectives?: ObjectiveId[]; n: number } };
```

- **Counted objectives:** `countAtLeast` counts true flags in a declared set, or ready objectives in the same beat/quest; an objective's `progress` descriptor gives the journal its `n/m`.
- **Quest progression restrictions:** quest activation, lead, objective, completion, and beat conditions may read only the quest's own state/flags and non-quest world facts (items, species, dex, field abilities, time/weather, current zone/sub-area, and the quest's own target unique slot). They may not read another quest's status or flags, badges/league progress, completion marks, or another Legendary/Mythical's unique slot. Main-quest chapters may read earlier beats of the same quest. This is the no-gating rule and is validated directly and through flag producers.
- **Dialogue, interaction script selection, and world presentation** may read the whole condition set, including badges, league progress, completion marks, and other quests' states; they never gate.

## 6. Effects, rewards, flags, and handlers

### Effects

```ts
type Effect =
  | { setFlag: FlagId }                      // authored quest/world flag
  | { choose: FlagId }                       // authored flag in an exclusive group; exactly one set
  | { grantItem: { itemId: ItemId; quantity?: number } }
  | { grantMoney: number }
  | { discoverWaypoint: WaypointId }         // typed system effect
  | { grantFieldAbility: FieldAbilityId }    // typed system effect
  | { recordDiscovery: DiscoveryId }         // sets the derived discovery flag
  | { acquireUnique: { speciesId: SpeciesId } } // one domain operation; unique slot
  | { setCompletionMark: CompletionMarkId }  // only renewed-bargain, from the main quest's closing beat
  | { discoverQuest: QuestId };              // interactions/trigger records only
```

- **Monotonic and once-only.** Effects are applied exactly once at their boundary (beat completion, quest completion, or interaction firing). There are **no** clear/remove/consume/fail/decrement effects and no pending-instance effects. `setFlag` is set-only; setting an already-set flag is a no-op. Flags initialize from their registry `initial` value.
- **Typed system effects** update their own domain state (unique slot, dex, waypoints, field abilities, discoveries, completion marks) and are governed by kind allowlists. Only `setFlag` and `choose` write authored flags and obey the ownership rule below.
- **No battle/scene effects.** Starting a battle or a staged scene is a handler or trigger action; the handler returns effects through this vocabulary.
- **Rewards** are a kind-specific subset of effects, declared on the quest and applied once at quest completion:
  - *Side quests:* money, ordinary items (including held and evolution items, and TMs already purchasable elsewhere), a non-exclusive local encounter/spawn assist or guaranteed ordinary encounter (expressed as a quest-owned flag consumed by the encounter content, ordinary species only, no route change), a lore journal entry (`recordDiscovery`), a waypoint, or NPC recognition/local world flags. No Legendary/Mythical, no new forms, no exclusive moves/abilities/stats, no cosmetic-only reward, and nothing that is the sole route to a completion requirement.
  - *Legendary/Mythical quests:* the acquisition is the final beat's effect; optional rewards are form-change/signature key items and flavor rewards (journal/codex entry, letter, title, waypoint, cosmetic, NPC bond). No money/currency or grind, and no exclusive battle power beyond the species' canonical kit.
  - *Main quest:* local world-state flags, journal entries, and the closing **Renewed Bargain** completion mark. No item or currency reward is required.
  - Rewards are permanent to the save and are not consumed by failed attempts.

### Flags

```ts
interface FlagRegistry {
  flags: {
    id: FlagId;                   // <owner>.<slug>; system flags are derived, not hand-declared
    owner: QuestId | 'world';     // the only writer of setFlag/choose writes
    initial: boolean;             // defaults false; initial true counts as a producer
    group?: string;               // exclusive one-of-N group
  }[];
}
```

- **One shared flag set in the save.** Every authored world/quest flag is a declared boolean; quest-owned flags are namespaced by the quest ID, world flags by `world`. Found journal discoveries use derived `discovery.<id>` flags; discovered waypoints and field abilities remain the save's existing typed world state ([Save, autosave, and new-game lifecycle](https://github.com/Kedy1ykh/pokemon_world/issues/25)). Conditions, dialogue, and world systems may read any declared/derived flag.
- **Ownership and writes.** A quest's `setFlag`/`choose` effects and its own handlers may write only that quest's flags; world interactions and world handlers may write only world flags. System flags are written only by their typed effects/domain. A handler is registered with a scope (`world` or one quest ID) and declared allowed flag/effect writes; a quest handler may not write another quest's flags.
- **Exclusive groups.** Flags may declare a `group`; an exclusive group has at least two members, at most one may be initially true, `choose` writes exactly one member of the group, and `setFlag` may not target grouped flags. The Galarian bird form choices are exclusive groups read by their unique encounters.
- **Producers and readers.** Every flag read by content must be declared or derived; every authored flag must have a producer (an initial value, an effect, a handler, or a domain source). Every condition/effect reference resolves; undeclared reads/writes fail validation.

### Handlers

- **Code-owned, ID-addressed.** A handler is the bespoke implementation of a trial or set-piece (whiteout passages, vat sequencing, sail hauling, a scripted strike, a mini-boss battle, a unique-encounter ceremony). Handlers are keyed by game-owned ID and registered in the headless core, the same pattern as the move/ability/item handlers in [Pokémon and battle data model](https://github.com/Kedy1ykh/pokemon_world/issues/24).
- **Contract.** A handler returns effects through the shared vocabulary and never mutates state directly. Its registration declares its scope (`world` or a quest ID) and its allowed flag/effect writes. `pnpm validate` fails on a missing handler ID, and tests/runtime guards fail on an undeclared write. Quest handlers are how quest-specific world objects (seed crates, keystones) set that quest's flags; simple world pickups may instead set world flags through interactions.
- **No dialogue logic.** Handlers may start scripts/staged scenes and battles, but dialogue scripts themselves contain no gameplay effects outside prompt options.

## 7. Dialogue, cast registry, and budgets

```ts
interface DialogueScript {
  id: ScriptId;
  variants: DialogueVariant[];         // ordered; first match wins; exactly one default last
}

interface DialogueVariant {
  id?: string;                         // supporting cast: the roster state key
  condition?: Condition;               // omitted only on the single unconditional default
  budgetFor?: { questId: QuestId; beatId?: BeatId }[];  // dialogue-budget attribution
  statements: Statement[];
}

type Statement =
  | { kind: 'line'; speakerId?: CastId; text: string }  // 1–3 newline-separated lines
  | { kind: 'stage'; actions: StageAction[] }           // one short staged scene block
  | { kind: 'prompt'; prompt: string; options: PromptOption[] };

interface PromptOption { label: string; effects: Effect[]; }

type StageAction =
  | { enter: CastId }
  | { leave: CastId }
  | { move: { actor: CastId; to: string } }
  | { cameraPan: string }
  | { wait: number }
  | { effect: string };
```

- **Condition-selected variants, not branching.** Variants are ordered; the first matching condition wins; exactly one variant has no condition and must be last. There are no jumps, trees, or dialogue-owned gameplay logic. Explicit **prompts** (confirm/cancel or enumerated options) are the only interactivity; each option carries declared effects. The birds' permanent form choice is such a prompt, using `choose` on the exclusive group. Prompts pause auto-advance.
- **Statements** are text boxes (speaker + 1–3 newline lines), minimal declarative staging blocks, and prompts. The renderer owns the visual realization of staging. No portraits, no voice acting, no cinematic pipeline.
- **Text** is inline English for quest, dialogue, and journal prose; there are no per-language keys or catalog for content. UI chrome remains [Controls, menus, accessibility, and presentation](https://github.com/Kedy1ykh/pokemon_world/issues/26)'s English string catalog. No localization beyond English is promised.
- **Supporting-cast state keys.** For the 30 supporting cast, scripts use the roster's `state_keys` as variant IDs and counts: zone locals `base;request;mystery;world` (4), site residents `base;changed` (2), arc roles `base;arc-early;arc-late;arc-done` (4). Validation checks count and keys against the roster. Each named supporting NPC has one overworld sprite and no trainer battle sprite; no new schedules, relationships, romance, or dialogue trees.
- **Budgets.** Each text box is 1–3 lines. Per side quest: ≤40 text-box lines, ≤1 staged scene block, ≤3 named speakers. Per main-quest chapter: ≤2 staged scenes (from [Main quest premise, tone, and optional league](https://github.com/Kedy1ykh/pokemon_world/issues/11)). No numeric line cap is added for Legendary/Mythical quests beyond the per-box rule and references. The first-hour per-entry caps in [First-hour route and tutorial content](https://github.com/Kedy1ykh/pokemon_world/issues/30) are tighter content-review rules; the validator enforces the global caps. A `budgetFor` tag attributes a shared speaker/variant's lines and stage blocks to the quest(s) or chapter; untagged base/ambient lines are not counted against a quest.
- **Quest key lines** live in dialogue scripts referenced from beats/interactions; there is no separate text store.

### Cast registry

```ts
interface CastEntry {
  id: CastId;
  name: string;                        // working display name; proper names remain content
  kind: 'supporting' | 'battle' | 'core' | 'one-off';
  supportingRole?: 'zone-local' | 'site-resident' | 'arc-role';
  scriptId?: ScriptId;                 // required for speaking supporting cast
  rosterRef?: string;                  // crosswalk to the Supporting cast / Gym, Elite Four roster row
}
```

- The registry seeds the 30 supporting cast IDs and state keys from [Supporting cast and NPC roster](https://github.com/Kedy1ykh/pokemon_world/issues/41) and the battle-cast IDs from [Gym, Elite Four, Champion, rival, and ordinary trainer teams](https://github.com/Kedy1ykh/pokemon_world/issues/40). The core cast adds `player`, `archivist`, `director`, and the existing `wren` and `concord-field-lead` IDs. Content-authored one-off named speakers such as the first-hour mini-bosses (`dabney`, `lark`, `minter`) use the same registry; they are outside the 30-name supporting-cast cap and add no sprites.
- Unnamed ambient speakers use a label-only cast entry (or no speaker ID for unsigned narration). Every speaker ID in a line resolves to the registry.
- Proper names, rosters, and final dialogue remain content; the registry fixes the ID space and references.

## 8. Journal projection and save state

### Journal

The journal is a **derived projection**, not a stored log.

- A quest entry exists only after in-world discovery; its fields are computed from quest content + save state: title, category from `kind` (Main, Side, Legendary/Mythical), prose lead, the active beat's objectives (text, derived done/progress, optional assist hint), and done state from quest status. Main-quest active entries also show the active beat's one-line `journalLead`. There is no "available quest" list and no accept/decline modal.
- `JournalDiscovery` records are separate standalone content; their found state is the derived `discovery.<id>` flag. They are never quests and never gate anything.
- The optional **Stronger hints** assist shows an objective's `assistHint` when enabled; it never creates a map marker or HUD tracker. Filters, rendering, text speed/auto-advance, accessibility, and the journal UI remain with [Controls, menus, accessibility, and presentation](https://github.com/Kedy1ykh/pokemon_world/issues/26).
- No journal text, objective text, or per-objective progress is duplicated in the save.

### Save state

The new save fields are exactly:

```ts
interface QuestSaveAdditions {
  quests: Record<QuestId, { status: 'active' | 'complete'; beatId: BeatId | null }>;
  flags: Record<FlagId, true>;   // authored quest/world flags and found discovery flags
}
```

- **Absence means undiscovered.** A quest record is created when discovery commits; `active` always has a current `beatId`, `complete` has `null`. No per-objective state, journal text, failure counter, pending instance, or RNG is stored. The existing records from [Pokémon and battle data model](https://github.com/Kedy1ykh/pokemon_world/issues/24) and [Save, autosave, and new-game lifecycle](https://github.com/Kedy1ykh/pokemon_world/issues/25) (UniqueSlot, owned instances, DexRecord, completion marks, waypoints, field abilities, party, etc.) are unchanged; typed effects update their owning state.
- **Load-time invariants:** every stored quest ID, beat ID, and flag ID resolves to current content; status/beat pairs are consistent; exclusive flag groups hold at most one member; the existing UniqueSlot and owned-instance invariants are unchanged. Unknown or unresolvable IDs refuse the load and enter the recovery path rather than silently dropping state.
- **Versioning and migration.** The save schema version is bumped for the new fields. A save fixture exists for every schema version, with the new version's fixture carrying empty `quests` and `flags`; older snapshots migrate forward through the existing pure chain. Content additions need no migration because game-owned IDs are immutable; removed or renamed IDs require an alias migration unless they fail validation, per [Save, autosave, and new-game lifecycle](https://github.com/Kedy1ykh/pokemon_world/issues/25). Export/import validates the same invariants.
- **Autosave.** Beat completion and unique acquisition/evolution/key-item pickup remain autosave triggers as fixed by [Save, autosave, and new-game lifecycle](https://github.com/Kedy1ykh/pokemon_world/issues/25); this schema adds no trigger. The save lifecycle ticket owns the snapshot/migration engine; [End-to-end acceptance tests for all-species obtainability, Legendary uniqueness, and save integrity](https://github.com/Kedy1ykh/pokemon_world/issues/43) owns browser save-integrity proof.

## 9. Validation contract

`pnpm validate` is the single offline blocking gate for the quest/dialogue family. All invariants below are errors; there are no warnings for quest content. Each error names the file, record ID, JSON path, and invariant code. Semantic originality of signature beats, prose quality, final naming, and content-review-only rules are a checklist, not machine checks.

| Code | Invariant |
|---|---|
| `QST-SCHEMA` | Every record validates against its Zod schema; closed unions; required fields; one record per file for quests, dialogue scripts, discoveries, and interactions with the filename matching the record ID; registries are single files; schema version present. |
| `QST-ID` | Unique IDs in each namespace; immutable game-owned keys; no upstream IDs; every typed reference resolves (species, form, item, move, ability, zone, sub-area, lair, waypoint, POI, cast, trainer class, roster, script, discovery, interaction, flag, quest, beat, objective, handler). |
| `QST-BEAT` | Beats are ordered and non-empty; one active beat at a time; objective counts by kind (side exactly one per beat; LM at least one; main 1–3); roles match kind; every objective has a condition and optional valid progress descriptor; completeWhen defaults to all objectives; no unproduced referenced facts. |
| `QST-SIGNATURE` | Legendary/Mythical: exactly one beat with a signatureId; signature IDs globally unique; first beat `lead`, last `confrontation`, at least one middle `trial`. |
| `QST-LEAD` | LM: ≥1 social and ≥1 environmental lead from independent sources; side: ≥1 lead; main: opening lead; every lead's source resolves to an interaction/discovery that can discover the quest; a lead condition matches the trigger condition; no lead gated by another quest. |
| `QST-UNIQUE` | Exactly 94 Legendary/Mythical quests covering the 94 species once each; quest species = encounter species = final acquisition target; site is a lair or Seam layer; level is band top or 70; form options are admitted forms in an exclusive group; acquisition is one of the four methods; final beat declares `acquireUnique` and the unique-slot completion condition; no LM species is a wild entry; UniqueSlot invariants hold. |
| `QST-SIDE` | Side shape ∈ request/mystery/site-trial; zone resolves; density 31–34 total, 2 standard per zone, ≤3 per zone, ≤1 Site trial per zone, first-hour Site trials present, ≤6 Site trials, ≤6 mini-bosses; no lair/Seam; no new species/form; reward allowlist; miniBoss only on a Site trial, class/roster resolves, 2–4 non-Legendary, level = zone band top, Boss AI. |
| `QST-MAIN` | Exactly one main quest; five chapter beats + epilogue; 1–3 objectives per beat; no Legendary staged; no badge/league/other-quest/Legendary prerequisite; closing Renewed Bargain mark; no branching outcomes. |
| `QST-DIALOGUE` | Scripts have ordered variants, exactly one unconditional default last, no jumps/branching fields; supporting-cast state keys/counts match the roster; line boxes are 1–3 lines; prompts have options with effects; staging actors resolve; side caps (≤40 lines, ≤1 stage, ≤3 named speakers) and main-quest beat cap (≤2 stages) hold via budget attribution; speakers resolve to the cast registry; text is inline English. |
| `QST-JOURNAL` | Every quest has a journal lead and objectives with declared conditions; main-quest chapter beats carry a journalLead; discoveries have title/prose and are recorded only by `recordDiscovery`; no quest gates on a discovery. |
| `QST-FLAG` | Every authored flag declared once with owner, initial value, and optional group; owner matches namespace; grouped flags are exclusive and require `choose`; read/write references resolve; every flag read has a producer (initial true, effect, handler, or domain source); quest/world write permissions hold. |
| `QST-EFFECT` | Closed effect vocabulary; no clear/remove/consume/fail/decrement; typed effects reference existing records; reward allowlists by kind; `discoverQuest` only on interactions/triggers; `acquireUnique` only on LM final beats; `setCompletionMark` only renewed-bargain from the main quest's closing beat. |
| `QST-HANDLER` | Every handlerId resolves in the code-owned registry; handler scope and declared writes are within its owner; handler IDs globally unique; missing handlers fail; undeclared writes fail in tests/runtime guards. |
| `QST-GATE` | No quest progression condition reads another quest's state/flags, badges/league progress, completion marks, or another Legendary/Mythical slot; main-quest chapters may read earlier beats of the same quest; dependencies are traced transitively through flag producers and interaction conditions. |
| `QST-REACH` | Per-quest monotone closure from a fresh save: every quest is discoverable through a lead and every beat/objective is satisfiable without another quest's progress; every fact read has a producer; no dead-end objective or unreachable beat; every flag has a producer; every handler is present; unique acquisition paths are coherent. |
| `QST-MANIFEST` | All quest/dialogue/discovery/interaction content is emitted into lazy chunks; the generated ID→chunk index references every record; no quest text is in boot; the full offline download enumerates every chunk; deterministic ordering and contentVersion; no unreferenced/orphan quest, dialogue, discovery, or interaction content. |

### How reachability and no-gating are proved

- **Monotone closure.** Facts are monotone (flags are set-only; typed effects grant only; items/species/dex/field abilities have obtainable sources in the [Habitat and acquisition design for all species](https://github.com/Kedy1ykh/pokemon_world/issues/19), [Pokémon and battle data model](https://github.com/Kedy1ykh/pokemon_world/issues/24), and [Continent layout, route graph, and point-of-interest list](https://github.com/Kedy1ykh/pokemon_world/issues/28) design data). For each quest, start from the fresh-save state, activate the non-quest world producers and lead triggers whose conditions hold, and collect the facts they produce; then check the quest's first beat can become active. Add that quest's own effects/handlers as producers and repeatedly re-evaluate conditions until the final beat's completion condition holds. If it does not, the quest has an unreachable objective, unproduced fact, or hidden gate. Forbidden facts (another quest's state, badges/league, other Legendary/Mythical slots) are excluded from quest-progress closures.
- **Dependency tracing.** For every quest progression condition, the validator walks the producing effects/interactions/handlers of each flag and fact it reads. If a dependency chain reaches another quest, badge/league progress, completion marks, or another Legendary/Mythical slot, the gate is rejected even when the direct condition only names a world flag. Dialogue/script selection is exempt because it never gates.
- **No simulation.** `pnpm validate` uses the content graph and the domain fact sources, not a runtime playthrough. The headless runtime tests in section 10 prove the state-machine behavior, and browser journeys stay with the acceptance-tests ticket.

## 10. Tests and CI

- **Validator tests.** One positive fixture corpus and at least one minimal negative fixture per invariant above, asserting the specific `QST-*` error code and message; run in Vitest over fixtures and over the real content corpus once it exists.
- **Runtime tests** (Vitest + fast-check) against the new headless quest/dialogue state machine:
  - discovery → beat progression → completion; one active beat; objective counters; condition evaluation; effects and rewards fire once; no state reverts;
  - flag ownership, exclusive groups, initial values, producer/read rules;
  - handler contract: missing handler and undeclared handler/effect writes;
  - dialogue: ordered first-match/default selection, prompts, budget attribution, supporting-cast state keys;
  - journal projection: entry appears only after discovery, objectives/progress/assist hints derive, discoveries are separate;
  - unique acquisition by capture, gift, choice, and evolution; the already-filled slot resolves against the owned instance; retries leave no pending instance and never duplicate;
  - save round-trip, load rejection for unresolvable quest/beat/flag IDs, exclusive-group violation, and migration for the new schema version.
- **Build/manifest tests.** Deterministic chunk generation; boot contains no quest text; the full offline download enumerates every chunk; generated runtime files are never hand-edited.
- **Browser journeys.** Quest/dialogue UI flows and the all-species/save-integrity journeys stay with [End-to-end acceptance tests for all-species obtainability, Legendary uniqueness, and save integrity](https://github.com/Kedy1ykh/pokemon_world/issues/43); this ticket adds no duplicate browser suite. The PR/nightly/pre-release gates from [Engine, architecture, and offline delivery](https://github.com/Kedy1ykh/pokemon_world/issues/23) remain: every PR runs typecheck, `pnpm validate`, Vitest suites, production build, size checks, and the Chromium critical-path smoke test; nightly/pre-release add the full browser, PWA/offline, migration, and full-content-download suites. No blanket coverage-percentage gate; every invariant has an explicit test.
- **Fixtures.** The validator fixtures include the worked fixtures in [20-quest-fixtures](https://github.com/Kedy1ykh/pokemon_world/tree/main/research/20-quest-fixtures) and at least one negative fixture per rule. The save fixtures extend [Save, autosave, and new-game lifecycle](https://github.com/Kedy1ykh/pokemon_world/issues/25)'s schema-version chain.

## 11. Authoring workflow and intake

### Workflow

1. Author or edit checked-in JSON under `content/quests/`; copy the per-kind template (side Request/Mystery/Site trial, Legendary/Mythical, main chapter). A scaffold command, if built, only copies a template.
2. Use the generated JSON Schema for editor completion/validation; Zod remains the source of truth.
3. Run `pnpm validate` (all `QST-*` invariants, offline) and `pnpm test` (validator fixtures and runtime tests) locally; both block every PR per [Engine, architecture, and offline delivery](https://github.com/Kedy1ykh/pokemon_world/issues/23).
4. Run `pnpm build` to generate runtime chunks and the Content manifest; generated files are never hand-edited.
5. Content PR review checks the semantic items the validator cannot prove: signature-beat originality, prose quality and tone, local-only world changes, proper names, no new content beyond the ticket's allowlists, and correct use of existing species/forms/items.
6. No in-game editor, no narrative DSL, no second source of truth, no localization layer for content (English inline). UI chrome remains the [Controls, menus, accessibility, and presentation](https://github.com/Kedy1ykh/pokemon_world/issues/26) string catalog.

### Intake map

| Source | Enters the schema as |
|---|---|
| [Main quest premise, tone, and optional league](https://github.com/Kedy1ykh/pokemon_world/issues/11) | One `main` quest; five chapter beats + epilogue; 1–3 objectives per beat; chapter journal leads; optional epilogue conversations as world flags/dialogue; Renewed Bargain completion mark. |
| [Legendary and Mythical quest framework](https://github.com/Kedy1ykh/pokemon_world/issues/17) | `legendary-mythical` kind; 3–5 beat roles with one signature beat; social + environmental leads; unique-encounter block; UniqueSlot link; no-gating; rewards; retry rules. |
| [Side-quest system and open-world narrative density](https://github.com/Kedy1ykh/pokemon_world/issues/22) | `side` kind; three shapes; 1–3 beats with one objective each; leads; journal; reward allowlist; mini-boss rules; world-state flags; no-fail/no-missable rules; 31–34 density. |
| [First-hour route and tutorial content](https://github.com/Kedy1ykh/pokemon_world/issues/30) | The nine first-hour side quests as content records (the three exemplars are worked fixtures here); first-hour zone Site trials; three mini-bosses; per-entry dialogue caps as review rules; the Hearthmark main-quest lead. |
| [Generation I](https://github.com/Kedy1ykh/pokemon_world/issues/31)–[Generation IX](https://github.com/Kedy1ykh/pokemon_world/issues/39) quest designs | Legendary/Mythical quest records: species/forms, lore source/premise, beats, leads, signature beat, site/lair, encounter, acquisition, rewards, failure/retry, save state. |
| [Pokémon and battle data model](https://github.com/Kedy1ykh/pokemon_world/issues/24) | Species/form/item/move/ability IDs; `PokemonInstance`, `DexRecord`, `UniqueSlot`; the handler pattern; form and encounter facts. |
| [Save, autosave, and new-game lifecycle](https://github.com/Kedy1ykh/pokemon_world/issues/25) | Save schema version; `quests` and `flags` fields; load invariants; migration chain; autosave triggers. |
| [Controls, menus, accessibility, and presentation](https://github.com/Kedy1ykh/pokemon_world/issues/26) | Journal rendering/filters/accessibility; dialogue box, text speed, auto-advance, message log; assist-hint display. |
| [Continent layout, route graph, and point-of-interest list](https://github.com/Kedy1ykh/pokemon_world/issues/28) | Zone/sub-area IDs; lair and waypoint IDs and crosswalks; logical trigger sites; map/Tiled geometry remains there. |
| [Gym, Elite Four, Champion, rival, and ordinary trainer teams](https://github.com/Kedy1ykh/pokemon_world/issues/40) | Battle-cast castIds; trainer classes and tier/variant rosters; mini-boss roster references; the field-lead battle reference. |
| [Supporting cast and NPC roster](https://github.com/Kedy1ykh/pokemon_world/issues/41) | The 30 supporting-cast castIds, roles, and state keys; cast registry seed; no new supporting-cast names. |
| [Alternate forms](https://github.com/Kedy1ykh/pokemon_world/issues/18), [Habitat and acquisition](https://github.com/Kedy1ykh/pokemon_world/issues/19), [Progression, catching, and battle economy](https://github.com/Kedy1ykh/pokemon_world/issues/20) | Form options/variant flags; obtainability and item/level rules; conditions and reward references. |
| [Battle animation, catch sequence, and feedback](https://github.com/Kedy1ykh/pokemon_world/issues/29), [Evolution and level-up presentation](https://github.com/Kedy1ykh/pokemon_world/issues/44) | Presentation boundaries only; battle/evolution timing stays with those tickets. |

**Not transcribed here:** the full 94-quest Legendary/Mythical corpus, all 31–34 side quests, and the main-quest chapter content. They enter through the template and validator during implementation. The main-quest chapter fixture is a chapter-beat fragment because chapter 2–5 content remains with [Main quest premise, tone, and optional league](https://github.com/Kedy1ykh/pokemon_world/issues/11), not this ticket.

## 12. Worked fixtures

The fixture directory holds the schema-level examples accepted with this ticket:

- [side.orchard-second-harvest.json](https://github.com/Kedy1ykh/pokemon_world/blob/main/research/20-quest-fixtures/side.orchard-second-harvest.json) — a **Request**, two beats, one objective per beat, a counted `(0/3)` objective, money + item reward.
- [side.lantern-in-the-flower-glade.json](https://github.com/Kedy1ykh/pokemon_world/blob/main/research/20-quest-fixtures/side.lantern-in-the-flower-glade.json) — a **Mystery** with an environmental lead, a lore journal discovery, and an encounter-assist flag.
- [side.siding-signal.json](https://github.com/Kedy1ykh/pokemon_world/blob/main/research/20-quest-fixtures/side.siding-signal.json) — a **Site trial** with a mini-boss block and local world-change flags.
- [legendary.articuno.json](https://github.com/Kedy1ykh/pokemon_world/blob/main/research/20-quest-fixtures/legendary.articuno.json) — a **Legendary/Mythical** quest with four beats, a signature beat, social + environmental leads, the Galarian form-choice exclusive group, and the unique-encounter block at level 36.
- [main.unfinished-bargain.chapter-1.json](https://github.com/Kedy1ykh/pokemon_world/blob/main/research/20-quest-fixtures/main.unfinished-bargain.chapter-1.json) — the **main quest's first chapter beat** ("The Cracked Road") as a fragment.
- [flags.registry.json](https://github.com/Kedy1ykh/pokemon_world/blob/main/research/20-quest-fixtures/flags.registry.json), [interactions.sample.json](https://github.com/Kedy1ykh/pokemon_world/blob/main/research/20-quest-fixtures/interactions.sample.json), and [discoveries.sample.json](https://github.com/Kedy1ykh/pokemon_world/blob/main/research/20-quest-fixtures/discoveries.sample.json) — the declared flags, lead/object interactions, and lore journal discovery referenced by those examples.

The fixtures are worked schema examples, not the implementation content corpus. Full dialogue scripts, final prose, handler registrations, physical object placement, and the remaining content stay with implementation. Handler IDs inside fixtures are illustrative placeholders for code-owned handlers.

## 13. Handoffs and map state

- [End-to-end acceptance tests for all-species obtainability, Legendary uniqueness, and save integrity](https://github.com/Kedy1ykh/pokemon_world/issues/43) owns browser journeys and the all-species/save-integrity acceptance; it can use the first-hour quests, triggers, and mini-bosses as fixtures.
- [Evolution and level-up presentation](https://github.com/Kedy1ykh/pokemon_world/issues/44) owns the evolution/level-up flow; this schema only carries the evolution outcomes and quest state it consumes.
- [Save, autosave, and new-game lifecycle](https://github.com/Kedy1ykh/pokemon_world/issues/25) owns the snapshot/migration engine and the existing typed world state; this ticket supplies the `quests`/`flags` shape, load invariants, and migration fixture.
- [Controls, menus, accessibility, and presentation](https://github.com/Kedy1ykh/pokemon_world/issues/26) owns journal/dialogue rendering, the assist-hint display, and accessibility.
- [Engine, architecture, and offline delivery](https://github.com/Kedy1ykh/pokemon_world/issues/23) owns the build/manifest pipeline and lazy chunks; this family plugs into it.
- No new map ticket was created; the map's remaining **Not yet specified** items (full offline-media ceiling; build sequencing, milestones, content budget, and effort estimate) are unchanged. Implementation remains out of scope.

New vocabulary is recorded in [GLOSSARY.md](https://github.com/Kedy1ykh/pokemon_world/blob/main/GLOSSARY.md).
