# 12 — Generation V Legendary and Mythical quest designs

**Ticket:** [Generation V Legendary and Mythical quest designs](https://github.com/Kedy1ykh/pokemon_world/issues/35) · **Status:** resolved 2026-12-20

This note records the thirteen Generation V quest designs accepted in the ticket. It is a design artifact, not implementation.

Inputs: [Legendary and Mythical quest framework](https://github.com/Kedy1ykh/pokemon_world/issues/17), [Legendary Pokémon lore dossier](https://github.com/Kedy1ykh/pokemon_world/issues/4), [Mythical Pokémon lore dossier](https://github.com/Kedy1ykh/pokemon_world/issues/8), [Alternate forms: acquisition, battle behavior, and Pokédex treatment](https://github.com/Kedy1ykh/pokemon_world/issues/18), [Habitat and acquisition design for all species](https://github.com/Kedy1ykh/pokemon_world/issues/19), [Progression, catching, and battle economy](https://github.com/Kedy1ykh/pokemon_world/issues/20), [Continent layout, route graph, and point-of-interest list](https://github.com/Kedy1ykh/pokemon_world/issues/28), and the Generation I–IV resolutions.

## 1. Batch decisions

### Sites and levels

| Species | Confrontation site | Level | Interior | Signature beat |
|---|---|---:|---|---|
| Victini | Sea Caves (Harborline; primary lair; Swim/Dive) | 18 | The Liberty Grotto | The Given Victory |
| Cobalion | Overgrown Temple (Canopy Reach; secondary lair; no gate) | 32 | The Standing Hall | The Still Command |
| Terrakion | Spoil Mines (Cinderworks; secondary lair; no gate) | 22 | The Escape Vault | The Shielded Small |
| Virizion | Root Caves (Glimmerwood; primary lair; no gate) | 14 | The Gale Gallery | The Gale Run |
| Tornadus | Aurora Spire (Frostveil Highlands; primary lair; Climb) | 36 | The Eye of the Gale | The Turning Gale |
| Thundurus | Haunted Grove (Glimmerwood; secondary lair; no gate) | 14 | The Charred Heart | The Enriching Bolt |
| Reshiram | Tombs (Wayfarer Ruins; secondary lair; no gate) | 44 | The Hall of True Testimony | The Ringing Testimony |
| Zekrom | Works Tunnels (Cinderworks; primary lair; no gate) | 22 | The Dark Dynamo | The Unlit District |
| Landorus | Old Barrow (Hearthplain; secondary lair; no gate) | 10 | The Under-Barrow | The Tail's Furrow |
| Kyurem | Meteor Field (Skyreach Spires; secondary lair; Glide) | 58 | The Unfilled Seat | The Unfilled Seat |
| Keldeo | Tanglefall (Canopy Reach; primary lair; no gate) | 32 | The Fourth Cut | The Pledge Basin |
| Meloetta | Island Shrines (Tideglass Archipelago; secondary lair; Swim/Dive zone) | 46 | The Sunken Choir | The Three-Part Round |
| Genesect | Bone Quarry (Sunscar Badlands; secondary lair; no gate) | 26 | The Deep Cradle | The Four Hunter-Molts |

Levels follow [Progression, catching, and battle economy](https://github.com/Kedy1ykh/pokemon_world/issues/20): the top of the lair site's zone band. No Seam layer is used in this batch. Lairs are shared and reusable; these assignments reserve nothing. No new lairs, zones, overworld sub-areas, or Seam layers are added; every interior named below is an authored room or state of an existing site. The Tombs' Master Ball sealed chamber is untouched by these quests.

The cross-batch shared sites are Sea Caves (new), Overgrown Temple (Celebi), Spoil Mines (Registeel), Root Caves (new), Aurora Spire (Articuno), Haunted Grove (new), Tombs (new; its Master Ball chamber is untouched), Works Tunnels (Raikou), Old Barrow (new), Meteor Field (new; Deoxys's star-scar lead is unaffected), Tanglefall (Latios), Island Shrines (Mew and Phione), and Bone Quarry (Groudon). All thirteen sites are distinct within this batch.

### Acquisition and retry

Every species uses the standard unique encounter: visible only at the confrontation stage, a wild-style single battle with Run available, the standard Gen IX catch, and capture fills the species' unique slot and closes the quest. After player defeat, fleeing, or knocking out the unique, the same instance remains and the site is immediately re-enterable, with no cooldown. All quest artifacts and trial state persist through failed encounters; none is consumed by failure. Quest artifacts are not inventory rewards and are not counted in the economy. The Reveal Glass is the only inventory delivery in this batch (Section 1.4). No capture requires the Master Ball, and its Tombs pickup is untouched.

### Scope and forms

- **Included forms.** Tornadus, Thundurus, and Landorus each have their admitted persistent Therian Forme via the Reveal Glass. The encounter starts in the default Incarnate Forme. The Reveal Glass is delivered on acquisition by whichever of the three Forces of Nature quests the save completes first, is permanent and never consumed, and switches the owned instance freely outside battle from the summary menu. The Therian variant flag registers the first time that form is obtained. The later Enamorus quest ([Generation VIII](https://github.com/Kedy1ykh/pokemon_world/issues/38)) inherits the same single item.
- **No other admitted forms.** Meloetta's Pirouette Forme is an admitted **battle form** triggered by Relic Song in battle; it is not separately acquired, carries no variant flag, and needs no quest item. Keldeo's Resolute Form is excluded (battle-identical, purely visual) and Secret Sword is an ordinary canonical learnset/reminder matter. Kyurem's Black/White forms are excluded fusion forms, and the DNA Splicers are excluded with them. Genesect's four Drives are held-item type overrides, not forms, with no form record or variant flag; they remain the four obtainable Past held items sold at T3+ General shops ([Progression, catching, and battle economy](https://github.com/Kedy1ykh/pokemon_world/issues/20)). Victini, Cobalion, Terrakion, Virizion, Reshiram, and Zekrom have no admitted forms.
- **No new inventory items.** The Reveal Glass is the only delivery. The Unnumbered Pass, the Light Shard, the Dark Shard, the star-iron and shed shell, the three master-water gourds, the tide-chime, the three season-wheel tokens, the field-shrine offerings, the stone gates and vigils, the amber molts, and the elemental cutters are quest artifacts or site states, not rewards. The Drives are shop items and are neither required nor consumed by the Genesect quest. No new currency, TMs, moves, or economy; Secret Sword, Relic Song, and all other moves follow the canonical learnset and Move Reminder rules.
- **No new named cast.** Each entry uses roles only; names and reuse belong to [Supporting cast and NPC roster](https://github.com/Kedy1ykh/pokemon_world/issues/41).
- **No main-quest staging.** None of these quests stages a Legendary or Mythical in the main quest, and none requires the main quest or the league.

### The Split Dragon

The three Tao-trio quests share **The Split Dragon**, the Wayfarers' chronicle of the founding dragon that split when two heirs quarreled over the unfinished bargain: Reshiram is the elder's truth, Zekrom is the younger's ideals, and Kyurem is the empty remainder. The Tombs' court (Reshiram), the Works' district (Zekrom), and the Meteor Field crater (Kyurem) are the three sites; each quest records its part of the chronicle in the journal as lore. The frame is cast and lore only: no quest checks another species' completion, no capture is a prerequisite, and no chronicle flag gates another quest. Kyurem's two documented origin tellings — the star-iron crash and the shed shell — are both kept as an in-world scholarly dispute; Kyurem's quest weighs both and leaves the third scale empty, resolving neither. Fusion forms and the DNA Splicers are out of scope per [Alternate forms](https://github.com/Kedy1ykh/pokemon_world/issues/18).

### The Swords' Vigil

The four Swords of Justice and Keldeo quests share **The Swords' Vigil**, the Troth frame relocating the canon Moor of Icirrus myth. The **Moorfire** was a Wayfarer succession war whose fires began in the Cinderworks spoil country and swept the Glimmerwood–Canopy moor. Three sword-horned guardians — Cobalion the leader, Terrakion the strong, Virizion the swift — led the fleeing Pokémon to safety, and the three adopted the orphaned Keldeo. Four local vigil-stones (Overgrown Temple, Spoil Mines, Root Caves, Tanglefall) record the four acts; each quest reads its own local vigil in the journal and never checks another. The frame is lore only, with no capture prerequisite. The film's frost-dragon lesson for Keldeo is echoed as a scripted site trial at the Tanglefall, not as Kyurem's instance and not a prerequisite; Kyurem's own quest is independent.

### The Field-Shrine

The three Forces of Nature quests share **The Field-Shrine**, the orchard shrine at the Old Barrow (the Troth analog of canon's Abundant Shrine). The Wayfarers raised it to wind, thunder, and land with three independent offerings — the wind-vane, the ash bowl, and the seed bowl — and a season-almanac. Tornadus's quest restores the wind-vane, Thundurus's fills the ash bowl, and Landorus's fills the seed bowl; each is an independent site state, no quest checks another, and the shrine shows whichever offerings the save has completed. Enamorus ([Generation VIII](https://github.com/Kedy1ykh/pokemon_world/issues/38)) joins the thread later through the shared Reveal Glass and the spring/field pairing, with no prerequisite. Meloetta's anime guardianship of the Reveal Glass is journal lore only; her quest neither delivers nor requires the item.

### Signature claims

The thirteen signature beats in this batch are The Given Victory, The Still Command, The Shielded Small, The Gale Run, The Turning Gale, The Enriching Bolt, The Ringing Testimony, The Unlit District, The Tail's Furrow, The Unfilled Seat, The Pledge Basin, The Three-Part Round, and The Four Hunter-Molts. None reuses a Generation I–IV signature.

## 2. Victini — #0494

**Species and included forms.** Victini (#0494), Mythical, Psychic/Fire. No admitted forms. Troth scaffolding is original; the canon victory-bringer that creates and shares unlimited energy, the shy-but-caring temperament, Unova Pokédex #000, the eternal flame, and the Liberty Garden encounter are documented.

**Lore sources.** [Victini](https://bulbapedia.bulbagarden.net/wiki/Victini_(Pok%C3%A9mon)); [Mythical Pokémon](https://bulbapedia.bulbagarden.net/wiki/Mythical_Pok%C3%A9mon) §Generation V. Dossier: [07-mythical-lore.md](https://github.com/Kedy1ykh/pokemon_world/blob/main/research/07-mythical-lore.md).

**Premise.** The Harborlight's eternal flame has dimmed and the harbour's festival lamps lie drowned in the tidepools, ever since the victory-bringer stopped giving its fire away. Carry the Unnumbered Pass to the harbor's three flame-rites, give every borrowed victory away, and open the Liberty Grotto.

**Beats (4).**

1. **Lead — "The Dimmed Harborlight."** Goal: learn why the harbor's flame has gone out and the festival lamps have drowned. Action: hear Harborline's Harborlight keeper; examine the three drowned victory-lamps in the tidepools and the sealed flame-niche at the lighthouse foot; read the old mark *"What is given away burns longer"*; take the Unnumbered Pass (quest artifact; the Liberty Pass analog). State: quest open; journal; Unnumbered Pass obtained. Location: Harborline city and harbor; the Harborlight.
2. **Trial — "The Three Gifts."** Goal: turn the borrowed victory-aura back into light. Action: the Unnumbered Pass carries a borrowed victory-aura; at three short authored harbor scenes, the aura has made the player the certain winner of a small contest, and the only way to move it is to give the win away — to a fisher's child who has never placed, a dockhand nursing a small defeat, and a tired trail guide facing one more climb. Each explicit gift relights one drowned lamp; keeping a win instead dims that lamp and resets that scene. State: three gift flags; three lamp flags. Location: Harborline harbor.
3. **Trial, signature — "The Given Victory."** Goal: relight the Harborlight's eternal flame. Action: at the lighthouse's flame-niche, the borrowed aura and the Unnumbered Pass are weighed; the player must give the three relit lamps' victories back into the niche in the order the tidepools show (first lamp → second lamp → third lamp → the niche), each giving up an aura the flame offers to keep. The third gift lifts the niche's seal and opens the Liberty Grotto; the Pass is returned to the niche, not consumed. Keeping the last aura for the "champion's lamp" resets the rite. State: niche seal; Liberty Grotto open; quest at confrontation stage. Location: the Harborlight's flame-niche; the Liberty Grotto threshold.
4. **Confrontation — "The Liberty Grotto."** Goal: meet and capture Victini. Action: enter the tide-worn garden-cave beneath the Harborlight; Victini rises beside the relit flame; battle and catch. State: unique slot filled; species registered; quest closed; the harbor's festival flames burn steady again (world-state). Location: Sea Caves lair interior, the Liberty Grotto.

**Discovery leads.** Social: Harborline's Harborlight keeper. Environmental: the three drowned victory-lamps in the tidepools and the sealed flame-niche at the lighthouse foot. Journal prose: *"The Harborlight keeper says the lighthouse flame dimmed the year the harbour stopped holding its victory festival, and the three lamp-bowls lie drowned in the tidepools. A sealed niche sits at the tower's foot; the old mark reads: what is given away burns longer."* No markers.

**Signature beat.** The Given Victory — the three gifts of a borrowed victory and their return at the flame-niche. Only Victini's victory-bringer, shared-energy, and #000-oddity lore produces it. It is distinct from Azelf's refusals (declining help) because here the player must give something away rather than refuse it.

**Confrontation site and interior.** Sea Caves (Harborline; primary lair; Swim/Dive); interior: the Liberty Grotto.

**Encounter and acquisition.** Victini at level 18; visible unique at the confrontation stage only; wild-style single battle with Run available; standard Gen IX catch; capture fills the unique slot and closes the quest. No forms.

**Rewards.** The acquisition; journal/codex entry; NPC bond with the Harborlight keeper; the harbor's festival flames relight and the victory festival returns (world-state). No item, move, currency, or exclusive battle power. The Unnumbered Pass is a quest artifact or site state, not an inventory reward, and is restored to the niche.

**Failure, retry, and save.** Standard unique retreat and retry; the same instance remains at the Liberty Grotto; the gift and lamp flags persist; no quest artifact is consumed by failure. Save state: unique slot, quest stage, three gift flags, three lamp flags, niche seal, and the Liberty Grotto gate.

**Cross-references and open questions.** Meloetta is a festival-song counterpart only, with no prerequisite. Framework [Legendary and Mythical quest framework](https://github.com/Kedy1ykh/pokemon_world/issues/17); forms [Alternate forms](https://github.com/Kedy1ykh/pokemon_world/issues/18); level rule [Progression, catching, and battle economy](https://github.com/Kedy1ykh/pokemon_world/issues/20); site [Continent layout](https://github.com/Kedy1ykh/pokemon_world/issues/28); scenes [Supporting cast and NPC roster](https://github.com/Kedy1ykh/pokemon_world/issues/41). No open questions.

## 3. Cobalion — #0638

**Species and included forms.** Cobalion (#0638), Legendary, Steel/Fighting. No admitted forms. Troth scaffolding is original; the canon leader of the Swords of Justice, the war that set the Moor of Icirrus forest ablaze, its heart of steel, its glare that makes unruly Pokémon obey, and its adoption of Keldeo are documented.

**Lore sources.** [Cobalion](https://bulbapedia.bulbagarden.net/wiki/Cobalion_(Pok%C3%A9mon)); [Swords of Justice](https://bulbapedia.bulbagarden.net/wiki/Swords_of_Justice); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation V. Dossier: [03-legendary-lore.md](https://github.com/Kedy1ykh/pokemon_world/blob/main/research/03-legendary-lore.md).

**Premise.** The Overgrown Temple's sanctuary herd has not rested since the old vigil-stone cracked; a steel-horned figure stands between the herd and the scorched wall. Hold the temple's three standing-marks, give the three still commands, and open the Standing Hall.

**Beats (5).**

1. **Lead — "The Herd That Will Not Rest."** Goal: find why the sanctuary herd will not rest. Action: hear Canopy Reach's grove-keeper; examine the cracked vigil-stone and the trampled sanctuary at the Overgrown Temple's outer court; read the first line of the carve *"Stand, do not chase"*. State: quest open; journal; vigil-stone identified. Location: Terraced Camp; Overgrown Temple outer court.
2. **Trial — "The Three Standing-Marks."** Goal: re-carve the three standing-marks. Action: at each of the temple's three outer gates, a scripted unruly herd-beast blocks the mark (a site-scripted actor, uncatchable and no battle); the player must stand on the mark and hold ground through a scripted beat rather than chase or retreat. Chasing or retreating resets that gate. State: three standing-mark flags. Location: Overgrown Temple's three outer gates.
3. **Trial, signature — "The Still Command."** Goal: shelter the herd before the scorched wall. Action: at the sanctuary court, the player gives the three commands in the order the vigil-stone shows — stand firm, shelter, follow — to lead the scripted herd into the fire-scar shelter. A wrong command scatters the herd and resets the court. The third command stills the herd and opens the Standing Hall. State: herd sheltered; Standing Hall open. Location: the temple's sanctuary court.
4. **Trial — "The Vigil Read."** Goal: read the temple's vigil and unseal the hall. Action: set the three standing-marks' rubbings in the hall stone's three vigil-cups in the order of the Moorfire remembrance; the stone records the Moorfire history in the journal (lore) and releases the seal. State: vigil read; seal released; quest at confrontation stage. Location: the Standing Hall threshold.
5. **Confrontation — "The Standing Hall."** Goal: meet and capture Cobalion. Action: enter the hall; Cobalion stands between the herd and the scorched wall; battle and catch. State: unique slot filled; species registered; quest closed; the herd settles and the temple's scorch-line greens over (world-state). Location: Overgrown Temple lair interior, the Standing Hall.

**Discovery leads.** Social: Canopy Reach's grove-keeper. Environmental: the cracked vigil-stone and the trampled sanctuary at the Overgrown Temple's outer court. Journal prose: *"The grove-keeper says the temple's sanctuary herd has not rested since the old vigil-stone cracked, and a steel-horned figure has been seen standing between the herd and the scorched wall. The stone's first line reads: stand, do not chase."* No markers.

**Signature beat.** The Still Command — the standing-mark holds and the three commands that shelter the scripted herd. Only Cobalion's herd-leading, steel heart, and compelling-glare lore produces it. It is distinct from Azelf's refusals and from Keldeo's pledge basin.

**Confrontation site and interior.** Overgrown Temple (Canopy Reach; secondary lair; no gate); interior: the Standing Hall.

**Encounter and acquisition.** Cobalion at level 32; visible unique at the confrontation stage only; wild-style single battle with Run available; standard Gen IX catch; capture fills the unique slot and closes the quest. No forms.

**Rewards.** The acquisition; journal/codex entry; NPC bond with the grove-keeper; the herd settles and the temple regrows (world-state); the Moorfire history recorded in the journal (lore). No item, move, currency, or exclusive battle power.

**Failure, retry, and save.** Standard unique retreat and retry; the same instance remains at the Standing Hall; the standing-mark, herd, and vigil flags persist; no quest artifact is consumed by failure. Save state: unique slot, quest stage, three standing-mark flags, herd-sheltered flag, and hall gate.

**Cross-references and open questions.** Swords' Vigil with [Terrakion](#4-terrakion--0639), [Virizion](#5-virizion--0640), and [Keldeo](#12-keldeo--0647): shared Moorfire lore only, no capture prerequisite. Cobalion's film association with Kyurem is lore only; [Kyurem](#11-kyurem--0646) is independent. Framework #17; forms #18 (no forms); level rule #20; site #28; scenes #41. No open questions.

## 4. Terrakion — #0639

**Species and included forms.** Terrakion (#0639), Legendary, Rock/Fighting. No admitted forms. Troth scaffolding is original; the canon strongest Swords member, its earth-shaping escape passage for fleeing Pokémon, its wall-shattering strength, and its protection of small Pokémon from bullies are documented.

**Lore sources.** [Terrakion](https://bulbapedia.bulbagarden.net/wiki/Terrakion_(Pok%C3%A9mon)); [Swords of Justice](https://bulbapedia.bulbagarden.net/wiki/Swords_of_Justice); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation V. Dossier: [03-legendary-lore.md](https://github.com/Kedy1ykh/pokemon_world/blob/main/research/03-legendary-lore.md).

**Premise.** The Spoil Mines' old escape passage has caved in with a small band of tunnel-dwellers still behind the fall; the strongest sword still answers the old oath to break a way out for the small. Clear the three cave-ins, stand the shield-stones against the rockfall, and open the Escape Vault.

**Beats (5).**

1. **Lead — "The Cave-In at the Spoil."** Goal: find why the Spoil Mines' escape passage has collapsed. Action: hear Cinderworks' forge-master; examine the collapsed three-way passage and the small track-marks at the Spoil Mines' mouth; read the carved oath *"The strong break the wall for the small"*. State: quest open; journal. Location: Cinderworks industrial town; Spoil Mines mouth.
2. **Trial — "The Three Cave-Ins."** Goal: clear the three cave-ins. Action: at each collapsed passage, the player must strike the key stone that rings true among three (a site-scripted echo; no battle); the first two clearings free the scripted small tunnel-dwellers from the first two pockets. A wrong strike resets that passage. State: three cave-in flags; the first two small ones freed. Location: Spoil Mines' three passages.
3. **Trial, signature — "The Shielded Small."** Goal: protect the last small one from a fresh rockfall. Action: at the third passage, the rockfall slides toward a scripted small one; the player must stand on the three shield-stones in the order the small one's track-marks show, taking the slide on each stone and letting it break, until the third stone opens the escape. Moving off a shield-stone resets the slide. State: the small ones freed; the passage opened. Location: Spoil Mines' deepest passage.
4. **Trial — "The Old Escape Gate."** Goal: open the vault gate. Action: at the passage's end, a stone gate bears three Moorfire carvings — shield, break, carry; set the three shield-stone fragments in that order; the gate opens. State: gate open; lair at confrontation stage. Location: the Escape Vault threshold.
5. **Confrontation — "The Escape Vault."** Goal: meet and capture Terrakion. Action: enter the vault; Terrakion waits at the break; battle and catch. State: unique slot filled; species registered; quest closed; the passage is safe and the small ones return to the spoil heaps (world-state). Location: Spoil Mines lair interior, the Escape Vault.

**Discovery leads.** Social: Cinderworks' forge-master. Environmental: the collapsed three-way passage and the small track-marks at the Spoil Mines' mouth. Journal prose: *"The forge-master says the Spoil Mines' old escape passage has caved in, and a small band of tunnel-dwellers is still behind the fall. The carved oath at the mouth reads: the strong break the wall for the small."* No markers.

**Signature beat.** The Shielded Small — the three shield-stones that take the rockfall for the last small one. Only Terrakion's earth-shaping escape passage, wall-shattering strength, and anti-bullying oath produces it. It is distinct from Regirock's body assembly and from Cobalion's herd stillness.

**Confrontation site and interior.** Spoil Mines (Cinderworks; secondary lair; no gate); interior: the Escape Vault.

**Encounter and acquisition.** Terrakion at level 22; visible unique at the confrontation stage only; wild-style single battle with Run available; standard Gen IX catch; capture fills the unique slot and closes the quest. No forms.

**Rewards.** The acquisition; journal/codex entry; NPC bond with the forge-master; the passage is safe and the small ones return (world-state); the Moorfire history recorded in the journal (lore). No item, move, currency, or exclusive battle power.

**Failure, retry, and save.** Standard unique retreat and retry; the same instance remains at the Escape Vault; the cave-in, shield, and gate flags persist; no quest artifact is consumed by failure. Save state: unique slot, quest stage, three cave-in flags, small-ones-freed flag, three shield-stone flags, and gate flag.

**Cross-references and open questions.** Swords' Vigil with [Cobalion](#3-cobalion--0638), [Virizion](#5-virizion--0640), and [Keldeo](#12-keldeo--0647): shared Moorfire lore only, no capture prerequisite. Terrakion's film association with Kyurem is lore only; [Kyurem](#11-kyurem--0646) is independent. Framework #17; forms #18 (no forms); level rule #20; site #28; scenes #41. No open questions.

## 5. Virizion — #0640

**Species and included forms.** Virizion (#0640), Legendary, Grass/Fighting. No admitted forms. Troth scaffolding is original; the canon swiftest, most intelligent Swords member, its speed shielding fleeing Pokémon from sparks and embers, its whirlwind sword style, and its forest-sanctuary role are documented.

**Lore sources.** [Virizion](https://bulbapedia.bulbagarden.net/wiki/Virizion_(Pok%C3%A9mon)); [Swords of Justice](https://bulbapedia.bulbagarden.net/wiki/Swords_of_Justice); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation V. Dossier: [03-legendary-lore.md](https://github.com/Kedy1ykh/pokemon_world/blob/main/research/03-legendary-lore.md).

**Premise.** A fire has caught in Glimmerwood's root caves and the draft is pulling it toward the Hollowheart; a green, sword-horned shape has been outrunning the sparks and turning them aside. Trace the three quick paths, close the three ember-vents, and open the Gale Gallery.

**Beats (5).**

1. **Lead — "The Sparks in the Roots."** Goal: find why the root caves keep catching fire. Action: hear Hollowheart's grove-keeper; examine the three scorch-fans and the green hoof-traces at the Root Caves' mouth; read the mark *"The swift one cuts the spark, not the flame"*. State: quest open; journal. Location: Hollowheart; Root Caves mouth.
2. **Trial — "The Three Quick Paths."** Goal: follow the green traces to the three ember-vents. Action: in the root corridors, follow the scripted green traces through three gale-path segments marked by hoof-prints and turning grass; stepping off the trace resets that segment. Each segment ends at an ember-vent with a scripted fleeing herd behind it. State: three path flags. Location: Root Caves' three root corridors.
3. **Trial, signature — "The Gale Run."** Goal: close the three ember-vents before the draft reaches the Hollowheart. Action: at each ember-vent, the player must strike the vent at the beat the sparks show (three scripted prompts), closing each vent and shielding the scripted herd in the next chamber. Missing the beat or stopping mid-run scatters the spark-line and resets that vent. The third vent closes the draft and opens the Gale Gallery. State: three vent flags; herd shielded; gallery open. Location: Root Caves' vent chambers.
4. **Trial — "The Vigil of Green."** Goal: open the gallery gate. Action: the gate bears three root-carvings — horn, leaf, hoof; set the three ember-vent emblems in that order; the gate opens. State: gate open; lair at confrontation stage. Location: the Gale Gallery threshold.
5. **Confrontation — "The Gale Gallery."** Goal: meet and capture Virizion. Action: enter the gallery; Virizion appears; battle and catch. State: unique slot filled; species registered; quest closed; the root fire is out and the Hollowheart's roots green over (world-state). Location: Root Caves lair interior, the Gale Gallery.

**Discovery leads.** Social: Hollowheart's grove-keeper. Environmental: the three scorch-fans and green hoof-traces at the Root Caves' mouth. Journal prose: *"The grove-keeper says the root caves have been catching alight since the dry month, and the herd keeps moving deeper because the sparks travel faster than the wind. Three scorch-fans ring the cave mouth, and green hoof-traces cut across them. The mark says: the swift one cuts the spark, not the flame."* No markers.

**Signature beat.** The Gale Run — the traced speed run that closes the three ember-vents against the spark-line. Only Virizion's speed and spark-shielding lore produces it. It is distinct from Articuno's guided whiteout walk and from Zapdos's struck spire.

**Confrontation site and interior.** Root Caves (Glimmerwood; primary lair; no gate); interior: the Gale Gallery.

**Encounter and acquisition.** Virizion at level 14; visible unique at the confrontation stage only; wild-style single battle with Run available; standard Gen IX catch; capture fills the unique slot and closes the quest. No forms.

**Rewards.** The acquisition; journal/codex entry; NPC bond with the grove-keeper; the root fire goes out and the roots regrow (world-state); the Moorfire history recorded in the journal (lore). No item, move, currency, or exclusive battle power.

**Failure, retry, and save.** Standard unique retreat and retry; the same instance remains at the Gale Gallery; the path, vent, and gate flags persist; no quest artifact is consumed by failure. Save state: unique slot, quest stage, three path flags, three vent flags, herd-shielded flag, and gate flag.

**Cross-references and open questions.** Swords' Vigil with [Cobalion](#3-cobalion--0638), [Terrakion](#4-terrakion--0639), and [Keldeo](#12-keldeo--0647): shared Moorfire lore only, no capture prerequisite. Iron Leaves is Virizion's Paradox relative, rare and repeatable in the Seam and outside quest scope. Framework #17; forms #18 (no forms); level rule #20; site #28; scenes #41. No open questions.

## 6. Tornadus — #0641

**Species and included forms.** Tornadus (#0641), Legendary, Flying. Default Incarnate Forme; the Therian Forme is admitted and switches via the Reveal Glass delivered by this quest (shared with the other Forces of Nature quests). Troth scaffolding is original; the canon wind kami, its frigid storms that change the seasons, its feud with Thundurus, Landorus's discipline, and the Reveal Glass are documented.

**Lore sources.** [Tornadus](https://bulbapedia.bulbagarden.net/wiki/Tornadus_(Pok%C3%A9mon)); [Forces of nature](https://bulbapedia.bulbagarden.net/wiki/Forces_of_nature); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation V. Dossier: [03-legendary-lore.md](https://github.com/Kedy1ykh/pokemon_world/blob/main/research/03-legendary-lore.md).

**Premise.** The harvest wind has come early and cold from the Aurora Spire, and the field-shrine's season-wheels have been turning backward since. Climb the Spire's three ledges, turn the season-wheels, and open the Eye of the Gale.

**Beats (5).**

1. **Lead — "The Wind Out of Season."** Goal: learn why the harvest wind has turned cold. Action: hear the Old Barrow's orchard-warden; examine the three backward-turning season-wheels at the field-shrine and the frost-killed blossoms; read the shrine mark *"When the wind forgets its turn, climb and turn it back"*. State: quest open; journal. Location: Old Barrow field-shrine; Hearthplain orchards.
2. **Trial — "The Three Season-Wheels."** Goal: turn the three reversed season-wheels. Action: at the Aurora Spire's three ledges (Climb), turn each wheel to its marked notch while the gale pauses between gusts (scripted timing); turning during a gust throws the player back to the ledge (no damage) and resets that wheel. State: three wheel flags. Location: Aurora Spire's three ledges.
3. **Trial, signature — "The Turning Gale."** Goal: redirect the gale's eye. Action: at the Spire's top, the three wheels' gusts meet; turn them in the almanac's order — thaw → high sun → first frost — to part the storm and open the Eye of the Gale. A wrong order re-reverses the first wheel. State: gale turned; Eye open; false winter clears from the orchards (world-state). Location: Aurora Spire summit.
4. **Trial — "The Eye's Threshold."** Goal: open the Eye. Action: set the three season-wheel emblems in the Eye's three locks in the order of the growing year; the gale's eye opens onto the lair. State: three lock flags; lair at confrontation stage. Location: the Eye of the Gale threshold.
5. **Confrontation — "The Eye of the Gale."** Goal: meet and capture Tornadus. Action: enter the eye; Tornadus appears in its Incarnate Forme; battle and catch. State: unique slot filled; species registered; quest closed; the false winter lifts and the harvest winds return to season (world-state); the Reveal Glass is delivered if not already owned; the Therian variant flag registers when the form is first taken. Location: Aurora Spire lair interior, the Eye of the Gale.

**Discovery leads.** Social: the Old Barrow's orchard-warden. Environmental: the three backward-turning season-wheels at the field-shrine and the frost-killed blossoms. Journal prose: *"The orchard-warden says the harvest wind has come early and cold, and the season-wheels at the field-shrine have been turning backward since. Three wheels stand over the frosted blossoms; the shrine mark says: when the wind forgets its turn, climb and turn it back."* No markers.

**Signature beat.** The Turning Gale — the three season-wheels turned against the gale at the Aurora Spire's ledges. Only Tornadus's wind-kami and season-changing lore produces it. It is distinct from Zapdos's struck spire (a lightning-vane drawn to a bolt) and from Articuno's guided whiteout walk.

**Confrontation site and interior.** Aurora Spire (Frostveil Highlands; primary lair; Climb); interior: the Eye of the Gale.

**Encounter and acquisition.** Tornadus at level 36 in its Incarnate Forme; visible unique at the confrontation stage only; wild-style single battle with Run available; standard Gen IX catch; capture fills the unique slot and closes the quest. Therian Forme is an admitted persistent form via the Reveal Glass; no battle form.

**Rewards.** The acquisition; journal/codex entry; NPC bond with the orchard-warden; the false winter lifts and the harvest winds return (world-state); the field-shrine's wind-vane restored (site state); the Reveal Glass delivered if not already owned (permanent, never consumed). No other item, move, currency, or exclusive battle power.

**Failure, retry, and save.** Standard unique retreat and retry; the same instance remains at the Eye of the Gale; the wheel, gale, and lock flags persist; no quest artifact is consumed by failure. Save state: unique slot, quest stage, three wheel flags, gale-turned flag, three lock flags, Eye gate, Reveal Glass ownership, and the Therian variant flag.

**Cross-references and open questions.** Forces of Nature with [Thundurus](#7-thundurus--0642) and [Landorus](#10-landorus--0645): shared field-shrine and legend only, no capture prerequisite; the Reveal Glass is one shared item. [Enamorus](https://github.com/Kedy1ykh/pokemon_world/issues/38) (Generation VIII) shares the item and the spring/field pairing, lore only. [Meloetta](#13-meloetta--0648) was the Reveal Glass's guardian in anime lore only. Framework #17; forms #18; level rule #20; site #28; scenes #41. No open questions.

## 7. Thundurus — #0642

**Species and included forms.** Thundurus (#0642), Legendary, Electric/Flying. Default Incarnate Forme; the Therian Forme is admitted and switches via the Reveal Glass delivered by this quest (shared with the other Forces of Nature quests). Troth scaffolding is original; the canon thunder kami, its lightning fires that yet enrich the soil, its feud with Tornadus, Landorus's discipline, and the Reveal Glass are documented.

**Lore sources.** [Thundurus](https://bulbapedia.bulbagarden.net/wiki/Thundurus_(Pok%C3%A9mon)); [Forces of nature](https://bulbapedia.bulbagarden.net/wiki/Forces_of_nature); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation V. Dossier: [03-legendary-lore.md](https://github.com/Kedy1ykh/pokemon_world/blob/main/research/03-legendary-lore.md).

**Premise.** A storm has hung over the Haunted Grove since the dry-season fire, blackening the living branches while the burnt ground grows greener every day; the thunder kami's bolts are feeding the soil and killing the grove. Draw the three bolts into the dead heartwood, clear the fire-scar, and open the Charred Heart.

**Beats (5).**

1. **Lead — "The Storm That Stays."** Goal: find why the storm has hung over the grove since the fire. Action: hear Hollowheart's grove-keeper; examine the three scorch-rings at the Haunted Grove's edge and the unnaturally green burn; read the old mark *"The bolt that feeds must take only the dead"*. State: quest open; journal. Location: Hollowheart; Haunted Grove edge.
2. **Trial — "The Scorch-Rings."** Goal: mark the dead heartwood the storm may take. Action: at each of the grove's three lightning-scars, read the scorch-ring's pattern and mark the dead heartwood it points to with the storm-bait (quest artifact); marking a living tree resets that ring. State: three dead-target flags. Location: Haunted Grove's three rings.
3. **Trial, signature — "The Enriching Bolt."** Goal: draw the three bolts into the dead heartwood. Action: at the grove's storm-ground, raise the storm-bait over each marked heartwood at the charge peak (scripted timing) so the next bolt burns only the dead tree; each strike clears one dead tree and enriches the soil. Missing the peak draws the bolt into the living grove and resets that target. The third bolt opens the Charred Heart's outer seal. State: three bolts drawn; grove cleared. Location: Haunted Grove's storm-ground.
4. **Trial — "The Field-Shrine's Ash."** Goal: carry the enriched ash to the field-shrine. Action: take a measure of the new-enriched ash to the Old Barrow field-shrine and set it in the shrine's ash bowl; the shrine's almanac marks the lightning's season, and the Charred Heart's inner seal releases. State: ash bowl filled (site state); inner seal released; quest at confrontation stage. Location: Old Barrow field-shrine; Haunted Grove.
5. **Confrontation — "The Charred Heart."** Goal: meet and capture Thundurus. Action: enter the heart; Thundurus appears in its Incarnate Forme; battle and catch. State: unique slot filled; species registered; quest closed; the storm clears and the grove's new growth takes (world-state); the Reveal Glass is delivered if not already owned; the Therian variant flag registers when the form is first taken. Location: Haunted Grove lair interior, the Charred Heart.

**Discovery leads.** Social: Hollowheart's grove-keeper. Environmental: the three scorch-rings and the unnaturally green burn at the Haunted Grove's edge. Journal prose: *"The grove-keeper says a storm has hung over the Haunted Grove since the dry-season fire, and the burnt ground grows greener while the living branches blacken. Three scorch-rings mark the grove's edge; the old mark says: the bolt that feeds must take only the dead."* No markers.

**Signature beat.** The Enriching Bolt — drawing the storm's bolts into the dead heartwood at the charge peak. Only Thundurus's double nature of destructive lightning that enriches the soil produces it. It is distinct from Raikou's earthing circuit (a carried key that grounds a storm along a line) and from Zapdos's struck spire.

**Confrontation site and interior.** Haunted Grove (Glimmerwood; secondary lair; no gate); interior: the Charred Heart.

**Encounter and acquisition.** Thundurus at level 14 in its Incarnate Forme; visible unique at the confrontation stage only; wild-style single battle with Run available; standard Gen IX catch; capture fills the unique slot and closes the quest. Therian Forme is an admitted persistent form via the Reveal Glass; no battle form.

**Rewards.** The acquisition; journal/codex entry; NPC bond with the grove-keeper; the storm clears and the grove regrows (world-state); the field-shrine's ash bowl filled (site state); the Reveal Glass delivered if not already owned (permanent, never consumed). No other item, move, currency, or exclusive battle power.

**Failure, retry, and save.** Standard unique retreat and retry; the same instance remains at the Charred Heart; the scorch-ring, bolt, and ash-bowl flags persist; no quest artifact is consumed by failure. Save state: unique slot, quest stage, three dead-target flags, three bolt flags, ash-bowl flag, inner-seal flag, Reveal Glass ownership, and the Therian variant flag.

**Cross-references and open questions.** Forces of Nature with [Tornadus](#6-tornadus--0641) and [Landorus](#10-landorus--0645): shared field-shrine and legend only, no capture prerequisite; the Reveal Glass is one shared item. [Enamorus](https://github.com/Kedy1ykh/pokemon_world/issues/38) shares the item and the legend, lore only. [Meloetta](#13-meloetta--0648) was the Reveal Glass's guardian in anime lore only. Framework #17; forms #18; level rule #20; site #28; scenes #41. No open questions.

## 8. Reshiram — #0643

**Species and included forms.** Reshiram (#0643), Legendary, Dragon/Fire. No admitted forms. Troth scaffolding is original; the canon dragon of truth, the original dragon split by the twin heroes' quarrel, the sealing in the Light Stone, and Turboblaze are documented.

**Lore sources.** [Reshiram](https://bulbapedia.bulbagarden.net/wiki/Reshiram_(Pok%C3%A9mon)); [Tao trio](https://bulbapedia.bulbagarden.net/wiki/Tao_trio); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation V. Dossier: [03-legendary-lore.md](https://github.com/Kedy1ykh/pokemon_world/blob/main/research/03-legendary-lore.md).

**Premise.** In the Wayfarer Tombs, the two-heirs' court has gone silent since the Light Shard dimmed, and three testimonies from the old quarrel remain unresolved. Read the physical clues, ring the judgment-bell only for true accounts, and open the Hall of True Testimony.

**Beats (5).**

1. **Lead — "The Court That Forgot Its Verdict."** Goal: find why the Tombs' court has gone silent. Action: hear the Wayfarer Ruins dig-camp epigrapher; examine the dimmed Light Shard's niche and the three witness-stones in the Tombs' outer court; read the carved line *"Truth is what the bell can bear"*. State: quest open; journal. Location: Wayfarer Ruins dig camp; Tombs outer court.
2. **Trial — "The Three Testimonies."** Goal: resolve the three conflicting accounts. Action: at three witness-stones, each carved with two conflicting accounts of the heirs' quarrel, find the matching physical clue in the court (a scorched banner, a broken seal, a tally-stone) and read which account the clue supports; a wrong reading resets that witness-stone. State: three testimony flags. Location: Tombs' outer court.
3. **Trial, signature — "The Ringing Testimony."** Goal: ring true for each proven account. Action: at the court's judgment-bell, ring once for each true account in the order the Light Shard's facets show; each true ring restores a line of the Split Dragon chronicle in the journal and brightens the Shard. A false ring, or ringing an account not yet proven, breaks the bell's resonance and resets that ring. The third true ring opens the Hall of True Testimony. State: three true rings; Light Shard relit; hall open. Location: Tombs' judgment court.
4. **Trial — "The Light Shard's Niche."** Goal: set the relit Shard in the hall's niche. Action: place the Light Shard in the hall's undivided niche (not the ideals-side niche); the door opens and the Shard's light shows the split truth of the chronicle (journal lore). A false niche resets the Shard. State: niche set; lair at confrontation stage. Location: the Hall of True Testimony threshold.
5. **Confrontation — "The Hall of True Testimony."** Goal: meet and capture Reshiram. Action: enter the hall; Reshiram appears; battle and catch. State: unique slot filled; species registered; quest closed; the court's bell rings true again and the Tombs' chronicle is whole (world-state). Location: Tombs lair interior, the Hall of True Testimony.

**Discovery leads.** Social: the Wayfarer Ruins dig-camp epigrapher. Environmental: the dimmed Light Shard's niche and the three witness-stones in the Tombs' outer court. Journal prose: *"The epigrapher says the court in the Tombs has not rung true since the Light Shard dimmed, and the three witness-stones still hold two accounts of the heirs' quarrel apiece. The Shard's niche is dark; the carved lintel says: truth is what the bell can bear."* No markers.

**Signature beat.** The Ringing Testimony — the three true rings on the judgment-bell. Only Reshiram's truth and the twin-heir court lore produces it. It is distinct from Uxie's memory-page trial and from Landorus's field arbitration, because the player proves accounts from physical clues and rings a bell of truth.

**Confrontation site and interior.** Tombs (Wayfarer Ruins; secondary lair; no gate); interior: the Hall of True Testimony. The Tombs' Master Ball sealed chamber is separate and untouched.

**Encounter and acquisition.** Reshiram at level 44; visible unique at the confrontation stage only; wild-style single battle with Run available; standard Gen IX catch; capture fills the unique slot and closes the quest. No forms.

**Rewards.** The acquisition; journal/codex entry; NPC bond with the dig-camp epigrapher; the court's bell rings true and the chronicle is whole (world-state); the Split Dragon lore in the journal. No item, move, currency, or exclusive battle power. The Light Shard is a quest artifact or site state, not an inventory reward.

**Failure, retry, and save.** Standard unique retreat and retry; the same instance remains at the Hall of True Testimony; the testimony, ring, and niche flags persist; the Light Shard is not consumed by failure. Save state: unique slot, quest stage, three testimony flags, three ring flags, niche flag, and hall gate.

**Cross-references and open questions.** The Split Dragon with [Zekrom](#9-zekrom--0644) and [Kyurem](#11-kyurem--0646): shared chronicle only, no capture prerequisite; the two Kyurem origin tellings are lore only. Fusion forms and the DNA Splicers are excluded per [Alternate forms](https://github.com/Kedy1ykh/pokemon_world/issues/18). Framework #17; forms #18 (no forms); level rule #20; site #28; scenes #41. No open questions.

## 9. Zekrom — #0644

**Species and included forms.** Zekrom (#0644), Legendary, Dragon/Electric. No admitted forms. Troth scaffolding is original; the canon dragon of ideals, the younger twin hero, the sealing in the Dark Stone, balance through yin and yang, and its lightning's haunt of a power-grid city are documented.

**Lore sources.** [Zekrom](https://bulbapedia.bulbagarden.net/wiki/Zekrom_(Pok%C3%A9mon)); [Tao trio](https://bulbapedia.bulbagarden.net/wiki/Tao_trio); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation V. Dossier: [03-legendary-lore.md](https://github.com/Kedy1ykh/pokemon_world/blob/main/research/03-legendary-lore.md).

**Premise.** Cinderworks' new ideal district stands dark: the grid is drawing too hard, the wild fields beyond the works are going dim, and a black thunder runs the tunnels. Balance the three substations and route the three streets without darkening the fields, then open the Dark Dynamo.

**Beats (5).**

1. **Lead — "The Dark District."** Goal: find why the ideal district stands dark. Action: hear Cinderworks' engineer; examine the three unlit street-lamps above the district and the Dark Shard's niche in the Works Tunnels' outer gallery; read the mark *"An ideal that darkens the field is not yet an ideal"*. State: quest open; journal. Location: Cinderworks industrial town; Works Tunnels outer gallery.
2. **Trial — "The Three Substations."** Goal: set each feed to its balanced notch. Action: at the city, works, and field substations, read the load-dial and set the feed-switch to the balanced notch instead of the greedy notch; each balanced setting restores a street lamp and a facet of the Dark Shard. The greedy notch lights the street but dims the Shard and resets that substation. State: three balanced flags. Location: Works Tunnels' three substations.
3. **Trial, signature — "The Unlit District."** Goal: light the three streets without darkening the fields. Action: at the dynamo's distribution board, route the three lines in the order the Dark Shard's facets show while the field-lamp stays lit; each correct route lights a street, and a route that darkens the field resets the board. The third street's light opens the Dark Dynamo. State: three streets lit; field-lamp steady; dynamo open. Location: Works Tunnels' distribution board.
4. **Trial — "The Dark Shard."** Goal: set the relit Shard in the dynamo's niche. Action: place the Dark Shard in the dynamo's niche; the dynamo settles, the inner vault opens, and the Shard shows the younger heir's ideals (journal lore). State: niche set; lair at confrontation stage. Location: the Dark Dynamo threshold.
5. **Confrontation — "The Dark Dynamo."** Goal: meet and capture Zekrom. Action: enter the dynamo; Zekrom appears; battle and catch. State: unique slot filled; species registered; quest closed; the district lights without dimming the fields (world-state). Location: Works Tunnels lair interior, the Dark Dynamo.

**Discovery leads.** Social: Cinderworks' engineer. Environmental: the three unlit street-lamps above the district and the Dark Shard's niche in the Works Tunnels' outer gallery. Journal prose: *"The works' engineer says the new ideal district has stood dark since the grid began drawing too hard, and the wild fields beyond the works have gone dim. Three street-lamps stand unlit above the district; the mark over the tunnels says: an ideal that darkens the field is not yet an ideal."* No markers.

**Signature beat.** The Unlit District — the balanced feeds and the three-street routing that keeps the field-lamp lit. Only Zekrom's ideals, yin-yang balance, and power-grid lore produces it. It is distinct from Raikou's earthing circuit (grounding a storm along a line) and from Thundurus's drawn bolts.

**Confrontation site and interior.** Works Tunnels (Cinderworks; primary lair; no gate); interior: the Dark Dynamo.

**Encounter and acquisition.** Zekrom at level 22; visible unique at the confrontation stage only; wild-style single battle with Run available; standard Gen IX catch; capture fills the unique slot and closes the quest. No forms.

**Rewards.** The acquisition; journal/codex entry; NPC bond with the engineer; the district lights and the fields stay lit (world-state); the Split Dragon lore in the journal. No item, move, currency, or exclusive battle power. The Dark Shard is a quest artifact or site state, not an inventory reward.

**Failure, retry, and save.** Standard unique retreat and retry; the same instance remains at the Dark Dynamo; the substation, street, and niche flags persist; the Dark Shard is not consumed by failure. Save state: unique slot, quest stage, three balanced flags, three street flags, field-lamp flag, niche flag, and dynamo gate.

**Cross-references and open questions.** The Split Dragon with [Reshiram](#8-reshiram--0643) and [Kyurem](#11-kyurem--0646): shared chronicle only, no capture prerequisite. Zekrom's film association with Kyurem is lore only; Kyurem's quest is independent. Fusion forms and the DNA Splicers are excluded per [Alternate forms](https://github.com/Kedy1ykh/pokemon_world/issues/18). Framework #17; forms #18 (no forms); level rule #20; site #28; scenes #41. No open questions.

## 10. Landorus — #0645

**Species and included forms.** Landorus (#0645), Legendary, Ground/Flying. Default Incarnate Forme; the Therian Forme is admitted and switches via the Reveal Glass delivered by this quest (shared with the other Forces of Nature quests). Troth scaffolding is original; the canon Guardian of the Fields, its tail that enriches soil with lightning and wind, its role as Great Landorus who stops Tornadus and Thundurus, the farmers' shrine, and the Hisui spring pairing with Enamorus are documented.

**Lore sources.** [Landorus](https://bulbapedia.bulbagarden.net/wiki/Landorus_(Pok%C3%A9mon)); [Forces of nature](https://bulbapedia.bulbagarden.net/wiki/Forces_of_nature); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation V. Dossier: [03-legendary-lore.md](https://github.com/Kedy1ykh/pokemon_world/blob/main/research/03-legendary-lore.md).

**Premise.** The Old Barrow's orchards have gone hard and its boundary stones are cracked; the two storm kami's quarrel has driven the Guardian of the Fields from the furrows. Reset the boundaries, plow the tail-furrow with wind and bolt, and open the Under-Barrow.

**Beats (5).**

1. **Lead — "The Hard Fields."** Goal: find why the barrow's fields have gone hard. Action: hear the Old Barrow's orchard-warden; examine the three unplowed furrows and the cracked boundary stones at the field-shrine; read the almanac mark *"Wind and bolt, laid together, feed"*. State: quest open; journal. Location: Hearthplain orchards; Old Barrow field-shrine.
2. **Trial — "The Cracked Boundaries."** Goal: reset the three boundary stones. Action: hear the two field-claimants' short authored accounts (the orchard-warden and the terraced farmer) and set each of the three boundary stones to the old alignment the almanac shows; each reset stills one boundary quarrel. A wrong alignment resets that stone. State: three boundary flags. Location: Old Barrow's three boundaries.
3. **Trial, signature — "The Tail's Furrow."** Goal: plow the shrine's furrows with wind and bolt. Action: with the shrine's iron plow (quest artifact), walk the three furrow-lines through the orchard terraces and the shrine's final spiral, setting the wind-token or bolt-token into each turn in the almanac's order — wind → bolt → seed. Each completed furrow greens its field; a wrong turn spills the seed and resets that furrow. Completing the spiral wakes the field-shrine and opens the Under-Barrow. State: three furrow flags; three fields greening; field-shrine awake; lair open. Location: Old Barrow's three orchard furrows and the field-shrine spiral.
4. **Trial — "The Seed Bowl."** Goal: set the harvest's first seed in the field-shrine. Action: carry the first seed from the greened furrow to the field-shrine's seed bowl and set it there; the shrine's keeper marks the harvest restored and the Under-Barrow's seal releases. State: seed bowl filled (site state); lair seal released; quest at confrontation stage. Location: Old Barrow field-shrine.
5. **Confrontation — "The Under-Barrow."** Goal: meet and capture Landorus. Action: enter the barrow; Landorus appears in its Incarnate Forme; battle and catch. State: unique slot filled; species registered; quest closed; the barrow's fields flower and the boundary quarrel ends (world-state); the Reveal Glass is delivered if not already owned; the Therian variant flag registers when the form is first taken. Location: Old Barrow lair interior, the Under-Barrow.

**Discovery leads.** Social: the Old Barrow's orchard-warden. Environmental: the three unplowed furrows and the cracked boundary stones at the field-shrine. Journal prose: *"The orchard-warden says the barrow's fields have gone hard and the boundary stones have cracked since the storm kami began quarrelling over the valley; no one has seen the Guardian of the Fields walk the furrows. Three furrows lie unplowed at the field-shrine; the almanac says: wind and bolt, laid together, feed."* No markers.

**Signature beat.** The Tail's Furrow — the three-furrow plowing with wind and bolt tokens that completes the shrine's spiral. Only Landorus's soil-enriching tail and its role as the peacemaking guardian of the fields produces it. It is distinct from all other field and weather trials in the batch.

**Confrontation site and interior.** Old Barrow (Hearthplain; secondary lair; no gate); interior: the Under-Barrow.

**Encounter and acquisition.** Landorus at level 10 in its Incarnate Forme; visible unique at the confrontation stage only; wild-style single battle with Run available; standard Gen IX catch; capture fills the unique slot and closes the quest. Therian Forme is an admitted persistent form via the Reveal Glass; no battle form.

**Rewards.** The acquisition; journal/codex entry; NPC bond with the orchard-warden; the barrow's fields flower (world-state); the field-shrine's seed bowl filled (site state); the Reveal Glass delivered if not already owned (permanent, never consumed). No other item, move, currency, or exclusive battle power.

**Failure, retry, and save.** Standard unique retreat and retry; the same instance remains at the Under-Barrow; the boundary, furrow, and seed-bowl flags persist; no quest artifact is consumed by failure. Save state: unique slot, quest stage, three boundary flags, three furrow flags, field-shrine-awake flag, seed-bowl flag, lair seal, Reveal Glass ownership, and the Therian variant flag.

**Cross-references and open questions.** Forces of Nature with [Tornadus](#6-tornadus--0641) and [Thundurus](#7-thundurus--0642): shared field-shrine and legend only, no capture prerequisite; the Reveal Glass is one shared item. [Enamorus](https://github.com/Kedy1ykh/pokemon_world/issues/38) (Generation VIII) shares the item and the Hisui spring pairing, lore only. [Meloetta](#13-meloetta--0648) was the Reveal Glass's guardian in anime lore only. Framework #17; forms #18; level rule #20; site #28; scenes #41. No open questions.

## 11. Kyurem — #0646

**Species and included forms.** Kyurem (#0646), Legendary, Dragon/Ice. No admitted forms; Black Kyurem and White Kyurem are excluded fusion forms, and the DNA Splicers are excluded with them. Troth scaffolding is original; the canon empty remainder (wuji) of the original dragon, the two conflicting origin tellings (alien star-iron crash and leftover shell), the Giant Chasm, the night-devouring lore, and Glaciate are documented.

**Lore sources.** [Kyurem](https://bulbapedia.bulbagarden.net/wiki/Kyurem_(Pok%C3%A9mon)); [Tao trio](https://bulbapedia.bulbagarden.net/wiki/Tao_trio); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation V. Dossier: [03-legendary-lore.md](https://github.com/Kedy1ykh/pokemon_world/blob/main/research/03-legendary-lore.md).

**Premise.** The Meteor Field has a cold crater that the old charts say should not be there, and two rival tellings of how it came: a star-iron crash or a shed shell. Weigh both at the crater's three scales, leave the third scale empty, and open the Unfilled Seat.

**Beats (5).**

1. **Lead — "The Crater That Should Not Be."** Goal: learn why a cold crater has opened in the Meteor Field. Action: hear Cloudspire Observatory's star-reader; examine the two rival inscriptions at the crater's mouth — one of star-iron, one of shed shell — and read the line beneath them, *"What was left waits"*. State: quest open; journal; both origin accounts recorded. Location: Cloudspire Observatory; Meteor Field edge.
2. **Trial — "The Two Testaments."** Goal: recover the two pieces of evidence. Action: follow the rim's fall-line to the star-iron at the crater's rim and the inner wall's snag to the shed dragon-scale; taking a living crystal or false shard instead resets that station. State: two testament flags. Location: Meteor Field rim and inner wall.
3. **Trial, signature — "The Unfilled Seat."** Goal: weigh both tellings and leave the third scale empty. Action: at the crater's three scales, place the star-iron on the first, the shed shell-scale on the second, and leave the third empty; the central seat weighs the empty third — the remainder — and opens the Unfilled Seat. Filling the third scale with anything resets the scales. State: scales balanced; third scale empty; lair open. Location: Meteor Field crater center.
4. **Trial — "The Cold Watch."** Goal: cross the crater's inner passage. Action: light the three watch-lamps with the empty scale's cold flame and carry it along the passage's marked stones; stepping off the stones extinguishes the flame and resets the passage. The third watch-lamp opens the lair's inner door. State: three watch-lamp flags; inner door open; quest at confrontation stage. Location: Meteor Field's cold passage.
5. **Confrontation — "The Unfilled Seat."** Goal: meet and capture Kyurem. Action: enter the seat; Kyurem rises; battle and catch. State: unique slot filled; species registered; quest closed; the crater settles and both rival tellings stand side by side (world-state); the Split Dragon lore is completed in the journal. Location: Meteor Field lair interior, the Unfilled Seat.

**Discovery leads.** Social: Cloudspire Observatory's star-reader. Environmental: the cold crater and the two rival inscriptions at the Meteor Field's edge. Journal prose: *"The star-reader says a cold crater has opened in the Meteor Field where the old charts show only scorched rock, and the shell-carvers say it was always there. Two inscriptions stand at the crater's mouth, one of star-iron and one of shed shell; the old line beneath them reads: what was left waits."* No markers.

**Signature beat.** The Unfilled Seat — weighing the two origin testaments and leaving the third scale empty. Only Kyurem's empty-remainder lore and its two conflicting origin tellings produces it. It is distinct from Arceus's type-relief trial and from Reshiram's and Zekrom's courts.

**Confrontation site and interior.** Meteor Field (Skyreach Spires; secondary lair; Glide); interior: the Unfilled Seat.

**Encounter and acquisition.** Kyurem at level 58; visible unique at the confrontation stage only; wild-style single battle with Run available; standard Gen IX catch; capture fills the unique slot and closes the quest. No forms; Black/White Kyurem and the DNA Splicers are excluded.

**Rewards.** The acquisition; journal/codex entry; NPC bonds with the star-reader and the shell-carver (roles); the crater settles and both tellings stand (world-state); the Split Dragon lore in the journal. No item, move, currency, or exclusive battle power. The star-iron, shell-scale, and cold flame are site testaments, not inventory.

**Failure, retry, and save.** Standard unique retreat and retry; the same instance remains at the Unfilled Seat; the testament, scale, and watch-lamp flags persist; no quest artifact is consumed by failure. Save state: unique slot, quest stage, two testament flags, three scale flags, three watch-lamp flags, and inner-door flag.

**Cross-references and open questions.** The Split Dragon with [Reshiram](#8-reshiram--0643) and [Zekrom](#9-zekrom--0644): shared chronicle only, no capture prerequisite. [Keldeo](#12-keldeo--0647)'s frost-dragon lesson is film lore only and does not use Kyurem's instance. Fusion forms and the DNA Splicers are excluded per [Alternate forms](https://github.com/Kedy1ykh/pokemon_world/issues/18). Framework #17; forms #18; level rule #20; site #28; scenes #41. No open questions.

## 12. Keldeo — #0647

**Species and included forms.** Keldeo (#0647), Mythical, Water/Fighting. No admitted forms; Resolute Form is excluded (battle-identical, purely visual). Troth scaffolding is original; the canon youngest and fourth member of the Swords of Justice, orphaned in the war-caused fire and raised by Cobalion, Terrakion, and Virizion, the Pledge Grove training, Secret Sword, and the film's frost-dragon trial are documented.

**Lore sources.** [Keldeo](https://bulbapedia.bulbagarden.net/wiki/Keldeo_(Pok%C3%A9mon)); [Swords of Justice](https://bulbapedia.bulbagarden.net/wiki/Swords_of_Justice); [Mythical Pokémon](https://bulbapedia.bulbagarden.net/wiki/Mythical_Pok%C3%A9mon) §Generation V. Dossier: [07-mythical-lore.md](https://github.com/Kedy1ykh/pokemon_world/blob/main/research/07-mythical-lore.md).

**Premise.** The pledge basin below the Tanglefall has gone dry and the young water-horse that runs the falls has not made its fourth cut since the masters' pools stopped being drawn. Fill the basin from the three masters' pools, keep the fourth lesson, and open the Fourth Cut.

**Beats (5).**

1. **Lead — "The Dry Pledge."** Goal: find why the falls' pledge basin has gone dry. Action: hear the Tanglefall's falls-warden; examine the three empty hoof-cups on the basin's rim and the four-cut stone at the falls' foot; read the mark *"Three teach, the fourth cuts"*. State: quest open; journal. Location: Terraced Camp; Tanglefall foot.
2. **Trial — "The Three Teacher-Pools."** Goal: draw water from the three masters' pools. Action: at the falls' three ledges, fill the three carrying-gourds (quest artifacts) from Cobalion's still pool, Terrakion's stone pool, and Virizion's swift pool; each pool gives one lesson line in the journal. State: three pool flags; three gourds filled. Location: Tanglefall's three ledges.
3. **Trial, signature — "The Pledge Basin."** Goal: fill the basin's three hoof-cups without spilling. Action: carry the three gourds up the falls along the marked ledges, keeping to the dry stones (the wet tiles spill a gourd and refill it at that pool); pour the three waters into the three hoof-cups in the order the four-cut stone shows. The basin fills, reflects a fourth hoof-mark, and opens the Fourth Cut. State: three cups filled; basin open. Location: Tanglefall's pledge basin.
4. **Trial — "The Fourth Lesson."** Goal: pass the masters' final lesson. Action: at the upper ledge, the four-cut stone shows a scripted frost-figure (the film's frost-dragon lesson, a site-scripted echo and not Kyurem's instance); the player takes the three master-marks to the three ledges and calls the fourth cut at the moment the figure passes (scripted timing). The figure shatters into spray and the Fourth Cut's inner door opens. State: fourth-lesson flag; lair inner door open; quest at confrontation stage. Location: Tanglefall's upper ledge.
5. **Confrontation — "The Fourth Cut."** Goal: meet and capture Keldeo. Action: enter the cut; Keldeo appears; battle and catch. State: unique slot filled; species registered; quest closed; the falls run clear and the pledge basin overflows (world-state). Location: Tanglefall lair interior, the Fourth Cut.

**Discovery leads.** Social: the Tanglefall's falls-warden. Environmental: the dry pledge basin and the four-cut stone at the Tanglefall's foot. Journal prose: *"The falls-warden says the pledge basin below the Tanglefall has run dry since the masters' pools stopped being drawn, and the water-horse that runs the falls has not made its fourth cut. Three hoof-cups sit empty on the basin's rim; the four-cut stone says: three teach, the fourth cuts."* No markers.

**Signature beat.** The Pledge Basin — the three-water carry that fills the basin's hoof-cups without spilling. Only Keldeo's Pledge Grove and its three-master training lore produces it. It is distinct from the three Swords' own trials and from Articuno's guided walk.

**Confrontation site and interior.** Tanglefall (Canopy Reach; primary lair; no gate); interior: the Fourth Cut.

**Encounter and acquisition.** Keldeo at level 32; visible unique at the confrontation stage only; wild-style single battle with Run available; standard Gen IX catch; capture fills the unique slot and closes the quest. No forms; Resolute Form is excluded. Secret Sword is not delivered by this quest; it follows the canonical learnset and Move Reminder rules.

**Rewards.** The acquisition; journal/codex entry; NPC bond with the falls-warden; the falls run clear and the basin overflows (world-state); the Moorfire history recorded in the journal (lore). No item, move, currency, or exclusive battle power. The three carrying-gourds and the master-marks are quest artifacts or site states, not inventory.

**Failure, retry, and save.** Standard unique retreat and retry; the same instance remains at the Fourth Cut; the pool, cup, and lesson flags persist; no quest artifact is consumed by failure. Save state: unique slot, quest stage, three pool flags, three cup flags, fourth-lesson flag, and inner-door flag.

**Cross-references and open questions.** Swords' Vigil with [Cobalion](#3-cobalion--0638), [Terrakion](#4-terrakion--0639), and [Virizion](#5-virizion--0640): shared Moorfire lore only, no capture prerequisite; their instances and quests are independent. [Kyurem](#11-kyurem--0646) is the film's frost-dragon lesson in lore only; that trial is a scripted echo and does not require or use Kyurem's instance. Secret Sword and the excluded Resolute Form follow [Alternate forms](https://github.com/Kedy1ykh/pokemon_world/issues/18) and [Progression, catching, and battle economy](https://github.com/Kedy1ykh/pokemon_world/issues/20). Framework #17; level rule #20; site #28; scenes #41. No open questions.

## 13. Meloetta — #0648

**Species and included forms.** Meloetta (#0648), Mythical, Normal/Psychic. Aria Forme is default; Pirouette Forme is an admitted **battle form** triggered by Relic Song in battle, never separately acquired and carrying no variant flag. Troth scaffolding is original; the canon muse of song and dance, its lost melody, Relic Song, the Abyssal Ruins, and its anime guardianship of the Reveal Glass are documented.

**Lore sources.** [Meloetta](https://bulbapedia.bulbagarden.net/wiki/Meloetta_(Pok%C3%A9mon)); [Mythical Pokémon](https://bulbapedia.bulbagarden.net/wiki/Mythical_Pok%C3%A9mon) §Generation V; [Myths and legends](https://bulbapedia.bulbagarden.net/wiki/Myths_and_legends_involving_Legendary_and_Mythical_Pok%C3%A9mon) §Meloetta. Dossier: [07-mythical-lore.md](https://github.com/Kedy1ykh/pokemon_world/blob/main/research/07-mythical-lore.md).

**Premise.** Harborline has forgotten the last verse of its harbor song, and the old bell-stand below the Island Shrines has begun ringing a tune no one knows at high tide. Gather the three verses, ring them in a three-part round at the Sunken Choir, and open the choir.

**Beats (4).**

1. **Lead — "The Forgotten Verse."** Goal: learn why Harborline's harbor song is incomplete. Action: hear Harborline's festival-master; examine the three blank song-steles at the harbour and the tide-worn bell-stand at the Island Shrines' tide-line; read the oldest stele's fourth line, *"Three bells, one round"*; take the tide-chime (quest artifact). State: quest open; journal; tide-chime obtained. Location: Harborline city and harbor; Island Shrines' tide-line.
2. **Trial — "The Three Verses."** Goal: recover the three lost verses. Action: hear three harbor folk (the festival-master, a retired boat-song singer, and a dockside tune-keeper — roles only) each remember one verse; set each verse in the tide-chime; a wrong verse resets that chime. State: three verse flags. Location: Harborline harbor.
3. **Trial, signature — "The Three-Part Round."** Goal: ring the three verses as a three-part round. Action: at the Island Shrines' Sunken Choir (Swim/Dive), ring the three shell-bells in call-and-response with the tide: bell one alone, then bells one and two, then bells one, two, and three, while standing on the choir's three tide-marks; each completed round restores a verse and lights a choir-niche. A missed response resets that round. The third round opens the Sunken Choir. State: three rounds complete; three niches lit; choir open; quest at confrontation stage. Location: Island Shrines' Sunken Choir.
4. **Confrontation — "The Sunken Choir."** Goal: meet and capture Meloetta. Action: enter the choir; Meloetta appears in its Aria Forme; battle and catch. State: unique slot filled; species registered; quest closed; the harbor song returns to Harborline and the choir's bells ring on their own (world-state). Location: Island Shrines lair interior, the Sunken Choir.

**Discovery leads.** Social: Harborline's festival-master. Environmental: the three blank song-steles at the harbour and the tide-worn bell-stand at the Island Shrines' tide-line. Journal prose: *"The festival-master says Harborline has lost the last verse of its harbor song, and the old bell-stand below the Island Shrines has begun ringing a tune no one knows at high tide. Three song-steles stand blank at the harbour; the oldest one's fourth line reads: three bells, one round."* No markers.

**Signature beat.** The Three-Part Round — the call-and-response bell round at the Sunken Choir. Only Meloetta's lost-melody and dance lore produces it. It is distinct from Jirachi's wish-tag song because the player performs a bell round rather than gathers wishes, and from Meloetta's own battle-form trigger, which stays an ordinary battle behavior.

**Confrontation site and interior.** Island Shrines (Tideglass Archipelago; secondary lair; Swim/Dive zone); interior: the Sunken Choir.

**Encounter and acquisition.** Meloetta at level 46 in its Aria Forme; visible unique at the confrontation stage only; wild-style single battle with Run available; standard Gen IX catch; capture fills the unique slot and closes the quest. Pirouette Forme is an admitted battle form triggered by Relic Song in battle; it is never separately acquired and has no variant flag.

**Rewards.** The acquisition; journal/codex entry; NPC bond with the festival-master; the harbor song returns and the choir bells ring on their own (world-state). No item, move, currency, or exclusive battle power. Relic Song is not delivered by this quest; it follows the canonical learnset and Move Reminder rules. The tide-chime is a quest artifact, not inventory.

**Failure, retry, and save.** Standard unique retreat and retry; the same instance remains at the Sunken Choir; the verse and round flags persist; the tide-chime is not consumed by failure. Save state: unique slot, quest stage, three verse flags, three round flags, three niche flags, and choir gate.

**Cross-references and open questions.** Forces of Nature ([Tornadus](#6-tornadus--0641), [Thundurus](#7-thundurus--0642), [Landorus](#10-landorus--0645)): Meloetta was the Reveal Glass's guardian in anime lore only; her quest neither delivers nor requires it, and the Forces quests are independent. Pirouette Forme and Relic Song follow [Alternate forms](https://github.com/Kedy1ykh/pokemon_world/issues/18) and [Progression, catching, and battle economy](https://github.com/Kedy1ykh/pokemon_world/issues/20). Framework #17; level rule #20; site #28; scenes #41. No open questions.

## 14. Genesect — #0649

**Species and included forms.** Genesect (#0649), Mythical, Bug/Steel. No admitted forms; its four Drives are held-item type overrides, not forms, with no form record or variant flag. Troth scaffolding is original; the canon ancient insect feared as the strongest hunter, its revival from a Fossil by Team Plasma, N's cancellation of the project, the secret continuation by a rogue scientist, the cannon, the P2 Laboratory, and the four Drives are documented.

**Lore sources.** [Genesect](https://bulbapedia.bulbagarden.net/wiki/Genesect_(Pok%C3%A9mon)); [Mythical Pokémon](https://bulbapedia.bulbagarden.net/wiki/Mythical_Pok%C3%A9mon) §Generation V; [Genesect (Pokémon) §Origin](https://bulbapedia.bulbagarden.net/wiki/Genesect_(Pok%C3%A9mon)#Origin). Dossier: [07-mythical-lore.md](https://github.com/Kedy1ykh/pokemon_world/blob/main/research/07-mythical-lore.md).

**Premise.** The Bone Quarry's dig has broken into an amber seam older than any fossil in the Sunscar Fossil Lab, and the lab's old sealed lift has begun to hum. Read the survey notes, free the four ancient hunter-molts with the elemental cutters, and open the Deep Cradle.

**Beats (4).**

1. **Lead — "The Amber Seam."** Goal: find why the sealed lift beneath the Bone Quarry has begun to hum. Action: hear the Sunscar Fossil Lab's apprentice; examine the ancient amber seam and the old sealed lift at the quarry's floor; read the faded warning *"The strongest hunter was never the point"*. State: quest open; journal. Location: Sunscar oasis town (Fossil Lab); Bone Quarry floor.
2. **Trial — "The Survey Notes."** Goal: learn the strata order and the four-tool sequence. Action: read the lab's three torn survey notes in the quarry's three survey cuts; they record the strata order, the ancient hunter, the cancelled project, and the secret continuation. A missing note resets that cut's reading. State: three note flags; sequence journaled. Location: Bone Quarry's three survey cuts.
3. **Trial, signature — "The Four Hunter-Molts."** Goal: free the four ancient molts and open the lift. Action: at the amber seam, four ancient insect molts are sealed in amber; free each with the matching elemental cutter (douse, burn, shock, chill — site tools, not the held Drives) in the notes' order; each freed molt lights a lift-plate. A wrong cutter cracks that amber and resets it. The fourth molt opens the sealed lift to the Deep Cradle. State: four molt flags; lift open; quest at confrontation stage. Location: Bone Quarry's amber seam.
4. **Confrontation — "The Deep Cradle."** Goal: meet and capture Genesect. Action: descend the lift; Genesect appears in the Deep Cradle; battle and catch. State: unique slot filled; species registered; quest closed; the lift goes cold and the Fossil Lab seals the seam (world-state). Location: Bone Quarry lair interior, the Deep Cradle.

**Discovery leads.** Social: the Sunscar Fossil Lab's apprentice. Environmental: the ancient amber seam and the old sealed lift at the Bone Quarry's floor. Journal prose: *"The Fossil Lab's apprentice says the Bone Quarry dig has broken into an amber seam older than any fossil in the lab, and a sealed lift beneath the quarry has begun to hum. The faded warning on the lift reads: the strongest hunter was never the point."* No markers.

**Signature beat.** The Four Hunter-Molts — freeing the four ancient insect molts from the amber seam with the elemental cutters in the notes' order. Only Genesect's ancient-hunter origin and its four elemental drives produce it. It is distinct from Mewtwo's splice-vat restraint trial because the player excavates the ancient hunter's own molts rather than shuts down a modern lab.

**Confrontation site and interior.** Bone Quarry (Sunscar Badlands; secondary lair; no gate); interior: the Deep Cradle.

**Encounter and acquisition.** Genesect at level 26; visible unique at the confrontation stage only; wild-style single battle with Run available; standard Gen IX catch; capture fills the unique slot and closes the quest. No forms; its four Drives are held-item type overrides, not forms. The Drives remain the four obtainable Past held items sold at T3+ General shops; the quest neither requires nor consumes them.

**Rewards.** The acquisition; journal/codex entry; NPC bond with the Fossil Lab apprentice; the lift goes cold and the Fossil Lab seals the seam (world-state). No item, move, currency, or exclusive battle power. The three survey notes and the four elemental cutters are quest artifacts or site states, not inventory.

**Failure, retry, and save.** Standard unique retreat and retry; the same instance remains at the Deep Cradle; the note, molt, and lift flags persist; no quest artifact is consumed by failure. Save state: unique slot, quest stage, three note flags, four molt flags, and lift gate.

**Cross-references and open questions.** [Mewtwo](https://github.com/Kedy1ykh/pokemon_world/issues/31) is the film's other featured Pokémon in lore only, with no prerequisite; its Generation I quest is independent. Magearna's artificial-Pokémon origin is a later parallel in lore only. Framework #17; forms #18 (the Drives are held-item type overrides); item availability #19/#20; level rule #20; site #28; scenes #41. No open questions.

## 15. Handoffs

- **Supporting cast and NPC roster ([#41](https://github.com/Kedy1ykh/pokemon_world/issues/41)).** Roles, not names: Harborline's Harborlight keeper; Harborline's festival-master; Canopy Reach's grove-keeper; Cinderworks' forge-master; Hollowheart's grove-keeper; Tanglefall's falls-warden; the Old Barrow's orchard-warden; the Terraced Camp farmer; Cinderworks' engineer; Cloudspire Observatory's star-reader; the Skyreach shell-carver; the Wayfarer Ruins dig-camp epigrapher; the Sunscar Fossil Lab's apprentice; and the two harbor folk for Meloetta's verses. Roles are reused from or assigned to the roster; this ticket adds no named cast.
- **Pokémon and battle data model ([#24](https://github.com/Kedy1ykh/pokemon_world/issues/24)) and save lifecycle ([#25](https://github.com/Kedy1ykh/pokemon_world/issues/25)).** Per-species quest stage; Victini's gift/lamp/niche flags; Cobalion's standing-mark/herd/vigil flags; Terrakion's cave-in/shield/gate flags; Virizion's path/vent/gate flags; Tornadus's wheel/gale/lock flags; Thundurus's dead-target/bolt/ash-bowl flags; Reshiram's testimony/ring/niche flags; Zekrom's balanced/street/field-lamp/niche flags; Landorus's boundary/furrow/shrine/seed-bowl flags; Kyurem's testament/scale/watch-lamp flags; Keldeo's pool/cup/lesson flags; Meloetta's verse/round/niche flags; Genesect's note/molt/lift flags; the Reveal Glass ownership and the Therian variant flags. The scripted herd-beasts, small tunnel-dwellers, frost-figure, storm bolts, and all site-scripted manifestations are site-scripted states, not instances.
- **Battle animation, catch sequence, and feedback ([#29](https://github.com/Kedy1ykh/pokemon_world/issues/29)).** The thirteen capture battles and unique retreats use the established unique-encounter presentation; all trials are scripted set-pieces with no new battle rules.
- **Progression, catching, and battle economy ([#20](https://github.com/Kedy1ykh/pokemon_world/issues/20)).** Levels 18/32/22/14/36/14/44/22/10/58/32/46/26 follow the site-band rule. No new currency, TMs, moves, or items; the Reveal Glass is the only inventory delivery; the Genesect Drives remain the four T3+ shop held items; the Master Ball and its Tombs pickup are untouched.
- **Alternate forms ([#18](https://github.com/Kedy1ykh/pokemon_world/issues/18)).** Tornadus, Thundurus, and Landorus Therian Formes via the one shared Reveal Glass; Meloetta Pirouette is a battle form; Keldeo Resolute, Kyurem Black/White, and the DNA Splicers are excluded; Genesect's Drives are held-item type overrides; no other Gen V species has an admitted form.
- **Habitat and acquisition ([#19](https://github.com/Kedy1ykh/pokemon_world/issues/19)).** All thirteen are quest-routed, not wild roots; no changes to the wild matrix.
- **Continent layout ([#28](https://github.com/Kedy1ykh/pokemon_world/issues/28)).** Existing lairs only; no new lairs, zones, overworld sub-areas, or Seam layers. The Tombs' Master Ball chamber is untouched; the Meteor Field star-scar lead is unaffected; the named interiors are authored rooms or states of existing sites.
- **Later generation batches ([#36](https://github.com/Kedy1ykh/pokemon_world/issues/36)–[#39](https://github.com/Kedy1ykh/pokemon_world/issues/39)).** The thirteen signature beats above are claimed and must not be reused as another quest's signature. The Split Dragon, the Swords' Vigil, and the Field-Shrine are lore frames only; the Enamorus quest ([#38](https://github.com/Kedy1ykh/pokemon_world/issues/38)) inherits the shared Reveal Glass and the Hisui spring pairing. Kyurem's fusion forms are never admitted.
- **Main quest.** None of these quests stages a Legendary or Mythical in the main quest; all thirteen are independent of it and the league. The Split Dragon, the Swords' Vigil, and the Field-Shrine may echo the unfinished bargain but never advance or resolve a main-quest chapter.
- **Framework ([#17](https://github.com/Kedy1ykh/pokemon_world/issues/17)).** Authoritative; no changes to the beat model, discovery, sites, failure/retry, or independence rules.

## 16. Scope and map state

**The Split Dragon**, **The Swords' Vigil**, and **The Field-Shrine** are recorded in [GLOSSARY.md](https://github.com/Kedy1ykh/pokemon_world/blob/main/GLOSSARY.md) as the Troth frames shared by the Tao trio, the Swords of Justice and Keldeo, and the Forces of Nature respectively; no capture prerequisites. No new lairs, zones, overworld sub-areas, battle rules, inventory items (beyond the one shared Reveal Glass), or named cast. No new tickets; no change to the map's fog ("Not yet specified" items are not advanced by this ticket). Implementation remains out of scope.

This resolution is authoritative for the thirteen Generation V species and supersedes the ticket skeleton's placeholder wording.
