# 19 — First-hour route and tutorial content

**Ticket:** [First-hour route and tutorial content](https://github.com/Kedy1ykh/pokemon_world/issues/30) · **Status:** resolved 2026-12-21

This note records the decisions accepted in the ticket. It is a design artifact, not implementation: full dialogue scripts, per-appearance spawn nodes, `spawnAnchorId` values, generic item pickups, and shop stock remain for the content/implementation layer, as settled by [Continent layout, route graph, and point-of-interest list](https://github.com/Kedy1ykh/pokemon_world/issues/28).

Inputs: the map; [Starter randomizer and selection experience](https://github.com/Kedy1ykh/pokemon_world/issues/16); [Continent geography, biomes, and region-inspired zones](https://github.com/Kedy1ykh/pokemon_world/issues/14); [Continent layout, route graph, and point-of-interest list](https://github.com/Kedy1ykh/pokemon_world/issues/28); [Open-world exploration, traversal, and soft gating](https://github.com/Kedy1ykh/pokemon_world/issues/12); [Main quest premise, tone, and optional league](https://github.com/Kedy1ykh/pokemon_world/issues/11); [Side-quest system and open-world narrative density](https://github.com/Kedy1ykh/pokemon_world/issues/22); [Supporting cast and NPC roster](https://github.com/Kedy1ykh/pokemon_world/issues/41); [Gym, Elite Four, Champion, rival, and ordinary trainer teams](https://github.com/Kedy1ykh/pokemon_world/issues/40); [Progression, catching, and battle economy](https://github.com/Kedy1ykh/pokemon_world/issues/20); [Controls, menus, accessibility, and presentation](https://github.com/Kedy1ykh/pokemon_world/issues/26); [Battle animation, catch sequence, and feedback](https://github.com/Kedy1ykh/pokemon_world/issues/29); [Evolution and level-up presentation](https://github.com/Kedy1ykh/pokemon_world/issues/44) (open); [Quest and dialogue data schema and authoring tooling](https://github.com/Kedy1ykh/pokemon_world/issues/42) (open); [End-to-end acceptance tests for all-species obtainability, Legendary uniqueness, and save integrity](https://github.com/Kedy1ykh/pokemon_world/issues/43) (open).

## 1. The first-hour belt, route, and boundary

The first-hour belt is **Hearthplain** (5–10), **Glimmerwood** (8–14), and **Mirewood Basin** (8–14): the three low-level zones settled in [Continent geography, biomes, and region-inspired zones](https://github.com/Kedy1ykh/pokemon_world/issues/14).

| Zone | Band | Hub / services | Gym venue | Task site | Side-quest hub / resident |
|---|---|---|---|---|---|
| Hearthplain | 5–10 | Starter Town: the Hearthmark, the Archivist's archive and starter lab, healing/shop, field-healing point at the landmark | Hearthplain starter town — Marlow, Normal, top level 10 | Millrace Run (bike/dash); Quarry Stair (Climb) | Orris (zone local); Cobb (resident) |
| Glimmerwood | 8–14 | Hollowheart: treehouse town, healing/shop, field-healing point at the landmark | Hollowheart — Tansy, Bug, top level 14 | Canopy Sail at the Hollowheart (Glide) | Bracken (zone local); Nettle (resident) |
| Mirewood Basin | 8–14 | Stilt Hamlet: service outpost, healing/shop | — | Sunken Lock (Swim/Dive) | Sedge (zone local); Fenwick (resident) |

**Route shape.** The route is a **suggested, unenforced loop**, not a corridor. All three zones, all belt sub-areas, and all four field-ability tasks are open from the handoff; there are no dialogue, badge, story, or field-ability gates on the belt, no quest markers, and no forced follow-up. The player may visit the stops in any order, skip any or all of them, and leave the belt for a higher-band zone at any time.

The suggested stop order is:

1. **Hearthplain Starter Town** — the starter handoff at the Archivist's archive/starter lab, the Hearthmark, the healing/shop service, and Marlow's gym (a visible optional venue).
2. **Millrace Run** — the first wild encounters, the mill and flower meadow (with the fixed Oricorio Nectar), the bike/dash task at the mill, the Millrace Cave lair (visible landmark), and the old rail siding.
3. **Quarry Stair** — the Climb task and the primary lair (visible landmark).
4. **Sunken Lock and Stilt Hamlet (Mirewood Basin)** — the Swim/Dive task at the sluice, then the Stilt Hamlet's healing/shop and Sedge and Fenwick.
5. **Old Barrow (Hearthplain)** — the orchards, olive terraces, and old press, with the road over to Glimmerwood.
6. **Hollowheart (Glimmerwood)** — the Glide task at the Canopy Sail, the town's healing/shop, Tansy's gym (a visible optional venue), and Bracken and Nettle.
7. **Return to Starter Town** with all four field abilities, or leave the belt for any other zone.

The fixed routes connect the starts as follows: Starter Town links to Millrace Run, Quarry Stair, and Old Barrow; R2 links Millrace Run to Sunken Lock; R1 links Old Barrow to Hollowheart. A visit to Quarry Stair or Sunken Lock therefore returns through the hubs on the way to the next stop. This is travel over the fixed graph, not a gate, and the stop order is only a suggestion.

The belt's two gyms — Hearthplain starter town (Marlow, Normal) and Hollowheart treehouse town (Tansy, Bug) — are visible optional stops on the route, not tutorial beats. Gyms and the League are optional; badges gate only League entry, as settled in [Gym, Elite Four, Champion, rival, and ordinary trainer teams](https://github.com/Kedy1ykh/pokemon_world/issues/40).

**End of the first hour.** There is no hard end, marker, or gate. The first hour runs from the starter handoff until the player has all four field abilities or first leaves the belt for another zone, whichever comes first. The belt stays fully open afterwards. The belt's two gyms, nine side quests, and lairs remain optional throughout. Everything outside the belt — the other zones and their side quests, the six other gyms, main-quest chapters 2–5 and the epilogue, all Legendary/Mythical quests, T2+ shops, and TMs — is left to later zones. The evolution tutorial trigger may occur later than the first hour, wherever the first evolution happens.

**Wild encounters.** All first-hour encounters are the fixed visible overworld encounters from [Habitat and acquisition design for all species](https://github.com/Kedy1ykh/pokemon_world/issues/19) and [Progression, catching, and battle economy](https://github.com/Kedy1ykh/pokemon_world/issues/20); no species, form, spawn node, or level is authored here. The Hearthplain band's common wild level is 5 and its rare levels are 9–10; Glimmerwood and Mirewood common level is 8 and rare levels are 13–14.

## 2. Starter handoff, rival, Archivist, and the main-quest lead

- **Starter handoff (the only required beat).** In the Hearthplain archive/starter lab, the Archivist presents the six rolled starters (level 5, with rolled ability and nature), gives the Pokédex, and hosts the choice. Wren is present as the friendly same-town peer and receives a separate starter rolled after the player's choice from the same 312-species pool excluding the player's chosen species. The starter is registered as seen and caught and counts toward the 1,025-species Pokédex; the five unchosen are not registered. See [Starter randomizer and selection experience](https://github.com/Kedy1ykh/pokemon_world/issues/16).
- **Starter kit.** After the starter choice, **Cobb** (archive aide) hands over the starter kit: **10 Poké Balls and 5 Potions**. The new save starts with a **3,000₽** wallet. The Archivist gives the Pokédex, not the kit. The chosen starter's optional nickname is offered at the handoff per [Starter randomizer and selection experience](https://github.com/Kedy1ykh/pokemon_world/issues/16).
- **Wren's 0-badge battle.** Directly after the handoff, Wren waits in Starter Town and offers the optional 0-badge rival battle. Its fixed team is Wren's separately rolled starter (the ace, at level 5) and Pidgey (level 5), two Pokémon, itemless, Trainer AI, with the doubled rival prize; it does not rematch. The battle can be deferred; it is not required and is not a tutorial gate.
- **Main-quest first lead.** A post-handoff Archivist conversation points to the **cracked Hearthmark** in Starter Town. Inspecting the Hearthmark — visible in Starter Town from the start — is the visible inciting incident that opens **The Cracked Road** in the journal with a one-line lead. The Archivist's line and the inspection can happen in either order, and if the Hearthmark has already been inspected the Archivist's line acknowledges it. No marker is placed, no follow-up is forced, and the thread is fully ignorable. Main-quest chapters, scene scripts, and chapter prose remain with [Main quest premise, tone, and optional league](https://github.com/Kedy1ykh/pokemon_world/issues/11).
- **Side-quest threads.** Side quests appear in the journal only after in-world discovery through Orris's, Bracken's, or Sedge's lead (Request and Site-trial leads) or through the environmental clue (Mystery); there is no quest-available indicator and no accept/decline modal. See §5.

## 3. Tutorial prompt families

All tutorial prompts are fixed as contextual, non-blocking callouts anchored to the relevant control or menu, individually dismissible, with a global skip at New Game and in Settings and a reset-tutorials control; skip and dismissal state is device-level, and prompts follow remapping. The New Game naming step includes the initial "Show tutorial prompts" toggle, default On. The starter handoff is the only required beat; every prompt is optional and none gates anything. See [Controls, menus, accessibility, and presentation](https://github.com/Kedy1ykh/pokemon_world/issues/26) and [Starter randomizer and selection experience](https://github.com/Kedy1ykh/pokemon_world/issues/16).

The prompted set is exactly these seven families. Each fires once per device in the order its moment first occurs; there is no fixed linear script. Skipping tutorials suppresses all of them; resetting restores them.

| # | Family | Trigger | Content |
|---|---|---|---|
| 1 | Movement & interaction | First free control of a new save, in the starter town | Move, face, interact, talk/read, with the current primary bindings; the on-screen action prompt is introduced, and the prompt reflects remapping. |
| 2 | Pause hub & saving | First pause-hub open or first autosave, whichever comes first | The hub entries (Party, Pokédex, Bag, Map, Journal, Storage, Save, Settings, Exit to Title), manual save, the autosave status, and where Settings and tutorial reset live. |
| 3 | Battling | First battle of any kind (wild or Wren) | The 2×2 command panel (Fight / Bag / Party / Run), HP/PP readouts, type matchups, Run only in wild battles, and the switch/Shift rule; no pause, Settings, or Save is available in battle. |
| 4 | Catching + guided first catch | First wild encounter after the handoff where the player holds at least one Poké Ball | Weaken the target, then Bag → Poké Ball; the normal Generation IX catch formula with an ordinary Poké Ball, the normal visible species at its fixed level, and no guaranteed catch, special encounter, or new rule. The guided first catch is offered as an accept/dismiss prompt inside that normal battle; declining or dismissing it leaves the normal battle and it is not offered again until a reset. If the player has skipped tutorials it is suppressed; if the player has no Ball it does not fire. |
| 5 | Healing & rest | First healing point visited (settlement service or field-healing point) | Free full heal, resting advances the time phase, and a whiteout returns the player to the last healing point, restores the party for free, and costs no money or items. |
| 6 | Field abilities | First task site, and each of the four sites | One concept prompt at the first task site (permanent, always-on, no HM, no party slot, no consumable; bike/dash raises speed without adding an input), one task prompt at each site naming that site's short action (§4), and one earned notice at each completion. |
| 7 | Evolution | First evolution trigger, wherever it occurs | Evolution is cancelable and changes the species, stats, moves, and ability; the sequence, skip, and reduced-motion presentation remain with [Evolution and level-up presentation](https://github.com/Kedy1ykh/pokemon_world/issues/44). This trigger may occur after the first hour. |

Battle-side prompt and message presentation (the battling and catching prompts and the guided-catch flow inside battle) remains with [Battle animation, catch sequence, and feedback](https://github.com/Kedy1ykh/pokemon_world/issues/29) and the prompt component with [Controls, menus, accessibility, and presentation](https://github.com/Kedy1ykh/pokemon_world/issues/26); this ticket fixes the content and trigger.

## 4. Field-ability tasks

All four tasks are optional, free-order, gate-free, and battle-free; they consume no items and grant the permanent field kit. The player needs no story, badge, or other field ability to do any of them. They use no new map area, NPC slot, or item.

| Ability | Site (fixed) | Task action | Notes |
|---|---|---|---|
| Bike/dash | Millrace Run — the mill | At the mill, Marlow's delivery bike is missing its crank-pin; find the pin at the flower-meadow edge, refit the bike, and test-ride the millrace crossing. | Marlow is the millrace miller and battle-cast gym leader; the task grants the speed upgrade without adding an input. It does not touch the Millrace Cave lair, the mill machinery, or the Sluice-Box. |
| Climb | Quarry Stair | Find the three fallen climbing pegs at the quarry's tool crib and first landing, refit the handhold rail, and climb the repaired switchback. | No named giver is required; the fixed Climb task site. Does not touch the Quarry Stair lair or the Diancie quest. |
| Swim/Dive | Sunken Lock | Clear flood-wood from the sluice intake and turn the lock crank; Fenwick hands over the swim/dive kit. | The fixed Swim/Dive task site. Does not touch the lock-works chambers or the Magearna quest. |
| Glide | Canopy Sail at the Hollowheart | Free the three tangled sail-lines from the treehouse gallery hooks, haul the sail full, and ride the first updraft. | Bracken is the garden-keeper guide; the fixed Glide task site. Separately from the High Walk Site trial. |

## 5. First-hour side quests

The first-hour belt carries **nine** side quests: in each of Hearthplain, Glimmerwood, and Mirewood Basin, one **Request**, one **Mystery**, and one **Site trial**. The zone local is the hub, Request giver, and Site-trial lead; site residents are optional secondary speakers; the Site trials end in a named mini-boss (§6). All nine use the authoring template and acceptance checklist of [Side-quest system and open-world narrative density](https://github.com/Kedy1ykh/pokemon_world/issues/22) and are fully optional: no main-quest, league, Legendary/Mythical, other-side-quest, or completion prerequisite; no fail state, timer, or missable; journal-only tracking after in-world discovery; no markers; local authored world changes only.

**Shared constraints (apply to every entry).** Existing zones, sub-areas, and landmarks only; no new zone or sub-area; no lair or Seam layer; no new species or form; no required evolution; no Legendary/Mythical reward or alteration; no battle-rule, economy, or completion-rule change; rewards from the §5 menu of the side-quest ticket, granted exactly once; no reward is the sole route to any completion requirement. Every held item rewarded is an ordinary T2 shop item (obtainable later at general shops), so the reward is optional early access, not an exclusive. Text-box dialogue is at most 40 lines, one short staged scene, and three named speakers per quest; the per-entry caps below are tighter. Names are working names. The Dialogue column gives the cap and named speakers, not the scripts.

**Standard acceptance checklist (all nine).** Discoverable offline on one save through an authored in-world lead; 1–3 beats, each with a goal, an in-world action, and a persistent state change; journal entry only after discovery, with deterministic objectives and done state; completable with zero main-quest, league, Legendary/Mythical, or other side-quest progress; reward once and completion permanent; state survives save/reload/fast travel; no fail, timer, missable, or lockout; existing sub-areas/landmarks only; no new species/form, lair, Seam layer, or map area; no Legendary/Mythical reward or alteration; local authored world change only; dialogue within caps; every template field filled; implementation details point at their owning ticket.

### Hearthplain

#### H1. Request — "The Orchard's Second Harvest" (working title)

- **Identity:** Request; Hearthplain; Starter Town orchard rows + Millrace Run riverside; 2 beats.
- **Lead and cast:** **Orris** (zone local, orchard-keeper) mentions storm-scattered seed crates — a social lead. Orris is the only named speaker.
- **Beats:**
  1. **Recover the seed crates.** Follow the riverside along Millrace Run and recover three visible seed crates, each an in-world object. State: crates recovered (0/3 → 3/3).
  2. **Return them.** Bring the crates back to Orris in Starter Town. State: the orchard rows are replanted and the orchard's new rows appear.
- **Journal:** prose lead (the storm scattered the new orchard's seed crates along the Millrace); objectives "Recover the seed crates (0/3)" and "Return the seed crates to Orris"; done state.
- **Reward:** 1,000₽ and one Miracle Seed (ordinary T2 held item), once.
- **World state:** new orchard rows in Starter Town; Orris's after-quest line changes.
- **Cross-references:** none gating. The Old Barrow lair and Field-Shrine, the Millrace Cave lair, and the mill's Sluice-Box are untouched.
- **Failure/retry:** none; whiteout rule; no timer or missable; collected crates persist.
- **Dialogue:** ≤20 lines, one speaker (Orris), no staged scene.
- **Checks:** standard checklist pass; 2 beats; existing sites; no battle; no unique species; no lair/Seam; no markers; no fail.

#### H2. Mystery — "The Press-Stone's Hollow" (working title)

- **Identity:** Mystery; Hearthplain; the Old Barrow olive terraces and their old press (within the Old Barrow sub-area, not the barrow lair and not the Field-Shrine); 2 beats.
- **Lead and cast:** no giver. The clue is environmental: the terraces' old press has a loose press-stone with a carved hollow and a chisel-note. **Orris** is the optional hub and optional speaker; the Mystery does not require talking to anyone.
- **Beats:**
  1. **Read the old press.** Examine the loose press-stone at the terraces' press and find the carved hollow and chisel-note naming the missing press-wedge. State: clue found.
  2. **Refit the wedge.** Find the press-wedge in the old terrace-wall niche and refit it. State: the press-stone seats and the press turns again.
- **Journal:** prose lead (the old press's loose stone and the missing wedge); objectives "Read the old press" and "Find the press-wedge"; done state.
- **Reward:** a lore journal entry (the last pressing at Old Barrow) and one Hard Stone (ordinary T2 held item), once.
- **World state:** the old press turns; Orris's terrace line updates; the lore discovery is recorded in the journal.
- **Cross-references:** none gating. The Old Barrow lair, the Field-Shrine, and all Forces of Nature/Enamorus quest content are untouched.
- **Failure/retry:** none; whiteout rule; no timer or missable.
- **Dialogue:** ≤10 lines, one optional speaker (Orris), no staged scene; the carved note carries the clue.
- **Checks:** standard checklist pass; 2 beats; no battle; no unique species; no lair/Seam; no markers.

#### H3. Site trial — "The Siding Signal" (working title)

- **Identity:** Site trial; Hearthplain; the old rail siding at Millrace Run (existing rail corridor; not the Millrace Cave lair and not the mill machinery/Sluice-Box); 2 beats.
- **Lead and cast:** **Orris** (zone local and Site-trial lead) says the old siding's signal lamp has gone dark and a tinker named **Dabney** has camped there. **Dabney** (Tinker) is the mini-boss. Two named speakers.
- **Beats:**
  1. **Free the signal-box.** Reach the old siding and clear the jammed signal-box: reset the semaphore lever and free the seized signal crank. State: the signal-box is freed and the signal arm rises.
  2. **Settle the siding.** Face Dabney, the siding's tinker, in an optional mini-boss battle. State: the mini-boss is beaten, the signal lamp is relit, and the lineside walk opens as a local shortcut.
- **Journal:** prose lead (the dark siding signal and the tinker camped there); objectives "Free the siding signal-box" and "Settle the siding with Dabney"; done state.
- **Reward:** one Magnet (ordinary T2 held item) and the restored siding signal with the opened lineside-walk shortcut, once.
- **World state:** the siding lamp lights; the lineside walk (a local shortcut within Millrace Run) opens; Orris's and Dabney's lines update.
- **Cross-references:** none gating. The Millrace Cave lair, the bike/dash task at the mill, and the mill's machinery/Sluice-Box are untouched; no new map area; no gym, League, or rival battle is reused.
- **Failure/retry:** none; a lost battle follows the whiteout rule and the trial waits; the mini-boss may be re-challenged after a whiteout until won; the reward is granted once.
- **Dialogue:** ≤30 lines, one short staged scene (Dabney's challenge at the signal-box), two speakers (Orris, Dabney).
- **Checks:** standard checklist pass; 2 beats; existing site; mini-boss is a Tinker T1 rematch roster at level 10, itemless, Boss AI; no unique species; no lair/Seam; no markers.

### Glimmerwood

#### G1. Request — "The Moss-Clock" (working title)

- **Identity:** Request; Glimmerwood; Hollowheart's hanging gardens (within the Hollowheart sub-area; not a lair); 2 beats.
- **Lead and cast:** **Bracken** (zone local, garden-keeper) says the hanging gardens' moss-clock has stopped. Bracken is the only named speaker.
- **Beats:**
  1. **Clear the dry channel.** Trace the dry garden channel from the moss-clock to the upper basin and clear the leaf-plug at the intake. State: the feed is cleared and water reaches the clock.
  2. **Reset the clock.** Return to Bracken and reset the moss-clock's counterweight. State: the clock runs and the hanging gardens mist again.
- **Journal:** prose lead (the stopped moss-clock and the dry feeding channel); objectives "Clear the garden's dry channel" and "Reset the moss-clock"; done state.
- **Reward:** 1,000₽ and one Big Root (ordinary T2 held item), once.
- **World state:** the moss-clock runs and the hanging gardens' misting returns; Bracken's line updates.
- **Cross-references:** none gating. The Root Caves, Moss Shrines, and Haunted Grove lairs and the Canopy Sail Glide task are untouched.
- **Failure/retry:** none; whiteout rule; no timer or missable.
- **Dialogue:** ≤20 lines, one speaker (Bracken), no staged scene.
- **Checks:** standard checklist pass; 2 beats; no battle; no unique species; no lair/Seam; no markers.

#### G2. Mystery — "The Lantern in the Flower Glade" (working title; adopted from the worked exemplar)

- **Identity:** Mystery; Glimmerwood; Hollowheart and its flower glade (the glade is an existing feature of the Hollowheart sub-area; not a lair); 2 beats.
- **Lead and cast:** no giver. A note in the Hollowheart tells of a lamplighter and a hooded lantern at the edge of the flower glade. **Bracken** is the optional hub and optional speaker; no giver is required.
- **Beats:**
  1. **Follow the note.** Read the note and find the lantern without its wind-chime in the flower glade. State: clue found.
  2. **Find what it is missing.** Recover the wind-chime from the hollow stump and refit it. State: the lantern lights at dusk.
- **Journal:** prose lead (the lamplighter's note and the silent lantern); objectives "Follow the lamplighter's note" and "Find what the lantern is missing"; done state.
- **Reward:** a lore journal entry and a non-exclusive local encounter assist (ordinary species only, no route change), once.
- **World state:** the lantern lights at dusk; a Hollowheart NPC's line updates.
- **Cross-references:** none gating. No lair or Seam layer; no new species or form.
- **Failure/retry:** none; whiteout rule; no timer or missable.
- **Dialogue:** ≤10 lines, one optional speaker (Bracken), no staged scene.
- **Checks:** standard checklist pass; 2 beats; no battle; no unique species; no lair/Seam; no markers.

#### G3. Site trial — "The High Walk" (working title)

- **Identity:** Site trial; Glimmerwood; Hollowheart's old upper gallery walk (an existing town structure; not a lair); 2 beats.
- **Lead and cast:** **Bracken** (zone local and Site-trial lead) says the disused high walk has a jammed gallery hatch and a duelist named **Lark** has claimed the top. **Nettle** (site resident, shadow-boxer) is a secondary speaker who knows the walk. **Lark** (Duelist) is the mini-boss. Three named speakers.
- **Beats:**
  1. **Free the gallery hatch.** Traverse the high walk from the Hollowheart and free the jammed gallery hatch. State: the hatch is freed and the upper gallery opens.
  2. **Settle the high walk.** Face Lark, the duelist who has claimed the high walk, in an optional mini-boss battle. State: the mini-boss is beaten and the high walk opens as a local shortcut.
- **Journal:** prose lead (the shut high walk and the duelist at the top); objectives "Free the gallery hatch" and "Settle the high walk with Lark"; done state.
- **Reward:** one Scope Lens (ordinary T2 held item) and the opened high-walk shortcut, once.
- **World state:** the high walk opens; Bracken's, Nettle's, and Lark's lines update.
- **Cross-references:** none gating. The Root Caves, Moss Shrines, and Haunted Grove lairs and the Canopy Sail Glide task are untouched; no new map area; no gym, League, or rival battle is reused.
- **Failure/retry:** none; a lost battle follows the whiteout rule and the trial waits; the mini-boss may be re-challenged after a whiteout until won; the reward is granted once.
- **Dialogue:** ≤30 lines, one short staged scene (Lark's challenge on the high walk), three speakers (Bracken, Nettle, Lark).
- **Checks:** standard checklist pass; 2 beats; existing site; mini-boss is a Duelist T1 rematch roster at level 14, itemless, Boss AI; no unique species; no lair/Seam; no markers.

### Mirewood Basin

#### M1. Request — "The Lock-Keeper's Float" (working title)

- **Identity:** Request; Mirewood Basin; Stilt Hamlet and the delta reeds/boardwalk (not the Sunken Lock lock-works, not a lair); 2 beats.
- **Lead and cast:** **Sedge** (zone local, fen-warden) says Fenwick's depth-gauge floats broke loose in the reeds. **Fenwick** (site resident, lock-keeper) is the secondary speaker. Two named speakers.
- **Beats:**
  1. **Recover the floats.** Find the three bright gauge floats in the delta reeds around the Stilt Hamlet (visible objects). State: floats recovered (0/3 → 3/3).
  2. **Refit the gauge.** Return them to Fenwick and fit them. State: the depth-gauge reads again.
- **Journal:** prose lead (the gauge floats scattered in the reeds); objectives "Recover the gauge floats (0/3)" and "Return them to Fenwick"; done state.
- **Reward:** 1,000₽ and one Mystic Water (ordinary T2 held item), once.
- **World state:** the depth-gauge works; Fenwick's line updates.
- **Cross-references:** none gating. The Sunken Lock sluice/lock-works, the Swim/Dive task, the Magearna quest, and the Drowned Bell and Bog Sinkhole lairs are untouched.
- **Failure/retry:** none; whiteout rule; no timer or missable.
- **Dialogue:** ≤20 lines, two speakers (Sedge, Fenwick), no staged scene.
- **Checks:** standard checklist pass; 2 beats; no battle; no unique species; no lair/Seam; no markers.

#### M2. Mystery — "The Counting Posts" (working title)

- **Identity:** Mystery; Mirewood Basin; Stilt Hamlet's stilt posts and boardwalk (not a lair); 2 beats.
- **Lead and cast:** no giver. The clue is environmental: carved tide-tallies on the stilt posts, one with a fresh notch. **Sedge** is the optional hub and optional speaker.
- **Beats:**
  1. **Read the tide-tallies.** Read the carvings on the stilt posts and find the one fresh notch. State: clue found; the fresh mark points under the boardwalk.
  2. **Find the tally-niche.** Follow the mark to the old tally-niche under the boardwalk, open it, and recover the drowned logbook. State: the logbook is recovered and the counting post is restored.
- **Journal:** prose lead (the mismatched tide-tallies and the fresh notch); objectives "Read the stilt-post tallies" and "Find the tally-niche"; done state.
- **Reward:** a lore journal entry (the drowned delta logbook) and one Great Ball (ordinary T1 item), once.
- **World state:** the counting post is restored; Sedge's line updates; the logbook is recorded as a journal discovery.
- **Cross-references:** none gating. The Sunken Lock, Drowned Bell, and Bog Sinkhole lairs are untouched.
- **Failure/retry:** none; whiteout rule; no timer or missable.
- **Dialogue:** ≤10 lines, one optional speaker (Sedge), no staged scene.
- **Checks:** standard checklist pass; 2 beats; no battle; no unique species; no lair/Seam; no markers.

#### M3. Site trial — "The Net-House" (working title)

- **Identity:** Site trial; Mirewood Basin; the Stilt Hamlet's old net-house (an outpost building; not a lair and not the Sunken Lock); 2 beats.
- **Lead and cast:** **Sedge** (zone local and Site-trial lead) says the old net-house hoist is jammed and an angler named **Minter** has taken it over. **Fenwick** (site resident) is a secondary speaker who knows the hoist; **Minter** (Angler) is the mini-boss. Three named speakers.
- **Beats:**
  1. **Clear the net-hoist.** Enter the old net-house and free the seized winch and reset the net rack. State: the hoist is freed and the net-house opens.
  2. **Settle the net-house.** Face Minter, the angler who has taken over the net-house, in an optional mini-boss battle. State: the mini-boss is beaten; the hoist works and the net-house/boardwalk shortcut opens.
- **Journal:** prose lead (the jammed net-house hoist and the angler who took it over); objectives "Clear the net-house hoist" and "Settle the net-house with Minter"; done state.
- **Reward:** one Expert Belt (ordinary T2 held item) and the opened net-house/boardwalk shortcut, once.
- **World state:** the net-house hoist works; the boardwalk shortcut opens; Sedge's, Fenwick's, and Minter's lines update.
- **Cross-references:** none gating. The Sunken Lock sluice/lock-works, the Swim/Dive task, the Magearna quest, and the Drowned Bell and Bog Sinkhole lairs are untouched; no new map area; no gym, League, or rival battle is reused.
- **Failure/retry:** none; a lost battle follows the whiteout rule and the trial waits; the mini-boss may be re-challenged after a whiteout until won; the reward is granted once.
- **Dialogue:** ≤30 lines, one short staged scene (Minter's challenge in the net-house), three speakers (Sedge, Fenwick, Minter).
- **Checks:** standard checklist pass; 2 beats; existing site; mini-boss is an Angler T1 rematch roster at level 14, itemless, Boss AI; no unique species; no lair/Seam; no markers.

## 6. Mini-bosses

The three first-hour Site-trial mini-bosses are **named members of existing ordinary trainer classes**, using that class's shared overworld and trainer battle sprite. They add no new sprites and no new battle-cast entry, and sit outside the 30-name supporting cast. They use the class's fixed **T1 rematch roster** (three Pokémon, itemless) at the top of the zone band, with Boss AI and the ordinary-trainer derived moves, ability, and nature. The names are working names.

| Mini-boss | Class | Site trial (zone) | Level | Fixed team | Sprites |
|---|---|---|---:|---|---|
| Dabney | Tinker | The Siding Signal (Hearthplain) | 10 | Totodile, Mareep, Krabby | Tinker shared overworld + battle sprite |
| Lark | Duelist | The High Walk (Glimmerwood) | 14 | Croagunk, Murkrow, Eevee | Duelist shared overworld + battle sprite |
| Minter | Angler | The Net-House (Mirewood Basin) | 14 | Magikarp, Goldeen, Barboach | Angler shared overworld + battle sprite |

Each battle is part of its Site trial's dialogue budget and is one-time: a whiteout lets the player return and re-challenge, and a win grants the Site trial's reward once. No mini-boss rematches as an ordinary trainer. The T1 rematch species, item rule, and level rule are those of [Gym, Elite Four, Champion, rival, and ordinary trainer teams](https://github.com/Kedy1ykh/pokemon_world/issues/40); the team is within the band and itemless. Mini-bosses are not gym, League, or rival challenges and reuse none of those battles. No new supporting-cast name, dialogue state, or sprite budget is added.

## 7. Items, rewards, and first-hour economy

- **Starter kit:** 10 Poké Balls and 5 Potions from Cobb at the handoff; 3,000₽ starting wallet; Pokédex from the Archivist.
- **Fixed pickup:** the Oricorio Nectar sits in Millrace Run's flower meadow, fixed and permanent by [Habitat and acquisition design for all species](https://github.com/Kedy1ykh/pokemon_world/issues/19). It is a world item, not a quest reward.
- **Shops:** T1 shops in the belt sell the standard T1 stock (Poké/Great Balls, basic medicine, cheap battle-use items); no TMs are in the belt. Shop stock, per-appearance placement, and generic item pickups stay with the content/implementation layer per [Continent layout, route graph, and point-of-interest list](https://github.com/Kedy1ykh/pokemon_world/issues/28).
- **Side-quest rewards:** all are from the [Side-quest system and open-world narrative density](https://github.com/Kedy1ykh/pokemon_world/issues/22) menu, granted once, and none is exclusive. Requests grant 1,000₽ plus one ordinary T2 held item; the three Mysteries grant a lore journal entry plus one ordinary item or a non-exclusive local encounter assist; the three Site trials grant one ordinary T2 held item plus the restored shortcut. The held items are obtainable later at T2 general shops, so the reward is optional early access.

| Quest | Reward (once) | Persistent world change |
|---|---|---|
| H1 The Orchard's Second Harvest | 1,000₽ + Miracle Seed | Starter Town orchard rows replanted; Orris line |
| H2 The Press-Stone's Hollow | Lore entry + Hard Stone | Old Barrow press turns; Orris line |
| H3 The Siding Signal | Magnet + lineside-walk shortcut | Siding signal lamp relit; Orris/Dabney lines |
| G1 The Moss-Clock | 1,000₽ + Big Root | Moss-clock runs; garden misting returns; Bracken line |
| G2 The Lantern in the Flower Glade | Lore entry + local encounter assist | Lantern lights at dusk; Hollowheart line |
| G3 The High Walk | Scope Lens + high-walk shortcut | High walk opens; Bracken/Nettle/Lark lines |
| M1 The Lock-Keeper's Float | 1,000₽ + Mystic Water | Depth-gauge works; Fenwick line |
| M2 The Counting Posts | Lore entry + Great Ball | Counting post restored; Sedge line |
| M3 The Net-House | Expert Belt + net-house/boardwalk shortcut | Net-house hoist works; Sedge/Fenwick/Minter lines |

## 8. Boundaries and handoffs

- **No hard end:** the first hour ends at the four field abilities or on first leaving the belt, whichever comes first; the belt stays open. See §1.
- **Outside the first hour:** the other zones and their side quests, the six other gyms, main-quest chapters 2–5 and the epilogue, all Legendary/Mythical quests, T2+ shops and TMs, and all content beyond the belt.
- **Content layer:** full dialogue scripts and final content writing; per-appearance spawn nodes, `spawnAnchorId` values, generic item pickups, and shop stock ([Continent layout, route graph, and point-of-interest list](https://github.com/Kedy1ykh/pokemon_world/issues/28)); the other-zone side quests are authored during implementation per [Side-quest system and open-world narrative density](https://github.com/Kedy1ykh/pokemon_world/issues/22).
- **Evolution and level-up presentation:** [Evolution and level-up presentation](https://github.com/Kedy1ykh/pokemon_world/issues/44) owns the sequence, skip rules, and reduced-motion presentation; this ticket supplies only the first-trigger evolution prompt.
- **Quest and dialogue schema:** [Quest and dialogue data schema and authoring tooling](https://github.com/Kedy1ykh/pokemon_world/issues/42) owns the checked-in quest/dialogue record model; the nine quests, three mini-bosses, and tutorial trigger map here are authoring fixtures for it.
- **Acceptance tests:** [End-to-end acceptance tests for all-species obtainability, Legendary uniqueness, and save integrity](https://github.com/Kedy1ykh/pokemon_world/issues/43) owns the reproducible end-to-end evidence; the first-hour quests and tutorial triggers are candidate fixtures.
- **Legendary/Mythical content:** all lairs, the Old Barrow Field-Shrine, the Sunken Lock lock-works, and every generation-quest site and beat stay untouched. No main-quest beat is advanced by any first-hour side quest.
- **Implementation of the game:** remains out of scope for the map.

## 9. Verification

- Belt zones: 3 (Hearthplain 5–10, Glimmerwood 8–14, Mirewood Basin 8–14).
- Field-ability tasks and abilities: 4 (bike/dash at Millrace Run; Climb at Quarry Stair; Swim/Dive at Sunken Lock; Glide at the Canopy Sail at Hollowheart); all optional, any order, gate-free, battle-free, permanent.
- Tutorial prompt families: 7; required beats: 1 (the starter handoff); guided first catch: offered, normal formula, no guaranteed catch; prompts device-level, skippable, resettable.
- First-hour side quests: 9 — 3 per zone, one Request, one Mystery, one Site trial per zone; 3 mini-bosses.
- Dialogue caps: each Request ≤20 lines, each Mystery ≤10, each Site trial ≤30; at most 3 named speakers and one short staged scene per quest; all within the side-quest ticket's 40-line/one-scene/three-speaker caps.
- Mini-bosses: Dabney (Tinker; Totodile, Mareep, Krabby; level 10), Lark (Duelist; Croagunk, Murkrow, Eevee; level 14), Minter (Angler; Magikarp, Goldeen, Barboach; level 14); each a T1 rematch roster, itemless, Boss AI, level = zone band high, shared class sprites.
- Side-quest sites: existing zones, sub-areas, and landmarks only; no lair or Seam layer; no new species, form, zone, sub-area, waypoint, or map area; no required evolution; no Legendary/Mythical reward; no gating; no fail, timer, or missable; no markers.
- Rewards: all from the side-quest ticket's menu, granted once, none exclusive; held-item rewards are ordinary T2 shop items; money rewards are 1,000₽; no TMs.
- Items: starter kit 10 Poké Balls + 5 Potions; 3,000₽ starting wallet; Oricorio Nectar fixed in Millrace Run's flower meadow; no other authored first-hour pickups.
- First-hour wild encounters and levels: unchanged from [Habitat and acquisition design for all species](https://github.com/Kedy1ykh/pokemon_world/issues/19) and [Progression, catching, and battle economy](https://github.com/Kedy1ykh/pokemon_world/issues/20).

No validator script is attached: this ticket fixes prose content, prompt triggers, and quest outlines rather than a CSV data set. The counts and cross-references above are checked against the settled roster, class, and zone tables by hand.
