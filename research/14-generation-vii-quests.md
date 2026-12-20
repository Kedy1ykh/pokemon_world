# 14 — Generation VII Legendary and Mythical quest designs

**Ticket:** [Generation VII Legendary and Mythical quest designs](https://github.com/Kedy1ykh/pokemon_world/issues/37) · **Status:** resolved 2026-12-20

This note records the sixteen Generation VII quest designs accepted in the ticket. It is a design artifact, not implementation.

Inputs: [Legendary and Mythical quest framework](https://github.com/Kedy1ykh/pokemon_world/issues/17), [Legendary Pokémon lore dossier](https://github.com/Kedy1ykh/pokemon_world/issues/4), [Mythical Pokémon lore dossier](https://github.com/Kedy1ykh/pokemon_world/issues/8), [Alternate forms: acquisition, battle behavior, and Pokédex treatment](https://github.com/Kedy1ykh/pokemon_world/issues/18), [Habitat and acquisition design for all species](https://github.com/Kedy1ykh/pokemon_world/issues/19), [Progression, catching, and battle economy](https://github.com/Kedy1ykh/pokemon_world/issues/20), [Continent layout, route graph, and point-of-interest list](https://github.com/Kedy1ykh/pokemon_world/issues/28), and the Generation I–VI resolutions.

## 1. Batch decisions

### Sites and levels

| Species | Confrontation site | Level | Interior | Signature beat |
|---|---|---:|---|---|
| Type: Null | Dead Line (Cinderworks; secondary lair; no gate) | 22 | The Suppression Lab | The Suppression Array |
| Silvally | Underthroat (Deepreach; primary lair; Climb) | 64 | The Beast-Killer Station | The Memory Cradle |
| Tapu Koko | Storm-Wreck (Tideglass; secondary lair; Swim/Dive zone) | 46 | The Conflict Post | The Storm-Duel |
| Tapu Lele | Drowned Bell (Mirewood; primary lair; no gate) | 14 | The Life-Spring | The Life-Mending |
| Tapu Bulu | Overgrown Temple (Canopy Reach; secondary lair; no gate) | 32 | The Harvest-Court | The Festival Kindling |
| Tapu Fini | Island Shrines (Tideglass; secondary lair; Swim/Dive zone) | 46 | The Hope-Spring | The Mist-Passage |
| Cosmog | Starfall Sinkhole (Sunscar; primary lair; no gate) | 26 | The Nebula Cradle | The Cradle Calm |
| Cosmoem | Meteor Field (Skyreach; secondary lair; Glide) | 58 | The Star-Cocoon | The Starlight Tithe |
| Solgaleo | Boiling Crown (Cinder Caldera; primary lair; Climb rim, Glide descent) | 28 | The Sun-Heart | The Sun-Reed Dawn |
| Lunala | Lunar/Solar Observatory (Wayfarer Ruins; secondary lair; no gate) | 44 | The Moon-Stair | The Moon-Phase Vigil |
| Necrozma | The Warp (Seam layer; Glide across the Seam chasm) | 70 | The Prism Core | The Prism Wound |
| Magearna | Sunken Lock (Mirewood; secondary lair; no gate) | 14 | The Lock-Works | The Soul-Heart Winding |
| Marshadow | Haunted Grove (Glimmerwood; secondary lair; no gate) | 14 | The Shadow Ring | The Shadow Trace |
| Zeraora | First Marker (Spireward Range; secondary lair, South Foot; no gate) | 50 | The Lightning Post | The Lightning Redirection |
| Meltan | Millrace Cave (Hearthplain; secondary lair; no gate) | 10 | The Sluice-Box | The Sluice-Box |
| Melmetal | Spoil Mines (Cinderworks; secondary lair; no gate) | 22 | The Living Forge | The Living Forge |

Levels follow [Progression, catching, and battle economy](https://github.com/Kedy1ykh/pokemon_world/issues/20): the top of the lair site's zone band, and 70 in the Seam. This batch uses all five lairs unused by Generations I–VI — **Millrace Cave, Sunken Lock, Dead Line, First Marker, and Underthroat** — plus the Seam's unused **Warp** layer, and ten cross-batch shared sites: Storm-Wreck (Kyogre), Drowned Bell (Suicune), Overgrown Temple (Celebi, Cobalion), Island Shrines (Mew, Phione, Meloetta), Starfall Sinkhole (Jirachi), Meteor Field (Kyurem), Boiling Crown (Moltres, Azelf), Lunar/Solar Observatory (Cresselia, Darkrai), Haunted Grove (Thundurus), and Spoil Mines (Registeel, Terrakion). All sixteen confrontation sites are distinct within the batch. Lairs and layers are shared and reusable; these assignments reserve nothing. No new lairs, zones, overworld sub-areas, or Seam layers; every named interior is an authored room or state of an existing site.

Gates are the existing ones: the Sunken Lock's Swim/Dive task, the Underthroat's Climb descent, the Seam's Glide chasm, the Warp's Ultra Beast wild roots and deep-sea pod, the Boiling Crown's Climb/Glide, the Meteor Field's Glide, the Tideglass zone's Swim/Dive, the Spoil Mines, the Dead Line rail corridor, the First Marker in the Spireward South Foot, and the Tombs' Master Ball chamber are all untouched. The Warp's Ultra Beast wild roots coexist with Necrozma's Prism Core unique pocket. Non-confrontation trial scenes reuse existing landmarks as site states: the Dead Line's signal posts; the Underthroat station's cradles; the Storm-Wreck's holds and trial ring; the Drowned Bell's altar, bog pools, and spring outlets; the Overgrown Temple's gardens, blessing-stone, and fire bowls; the shrine-road's standing stones and mist-veils; the Starfall Sinkhole's rim and basin lamps; the Meteor Field's crater rim, star-mirrors, and paths; the Boiling Crown's rim mirrors and dawn-stones; the observatory's terrace and lunar clock; the Crystal Gallery's prism shelf, the Sun-Tombs' sun-lamp, and the Tideglass Deep's moon-lantern for Necrozma's light-debts; the lock-works' chambers; the Haunted Grove's shadow-marks; the First Marker's wall and rods; the millrace's tide-screws; and the Spoil Mines' seams.

### Acquisition and retry

All sixteen species use the standard unique encounter: visible only at the confrontation stage, a wild-style single battle with Run available, the standard Gen IX catch, and capture fills the species' unique slot and closes the quest. After player defeat, fleeing, or knocking the unique out, the same instance remains and the site is immediately re-enterable, with no cooldown. No species uses an authored gift, hatch, evolution episode, or choice acquisition.

The five Generation VII Legendary/Mythical evolution routes remain the settled optional routes per [Progression, catching, and battle economy](https://github.com/Kedy1ykh/pokemon_world/issues/20): Type: Null → Silvally (friendship ≥ 160), Cosmog → Cosmoem (level 43), Cosmoem → Solgaleo or Lunala (level 53 choice), and Meltan → Melmetal (Meltan Candy). Each fills the target's unique slot only if free; an evolution into an already-owned species is refused. Where a target is already owned by evolution, its quest remains completable and resolves against the owned instance: the unique does not spawn, the beats still play, and no second instance is created. Every other species in the batch is caught only through its own quest.

All quest artifacts and trial state persist through failed encounters; none is consumed by failure. The **Meltan Candy** is the only inventory delivery. No capture requires the Master Ball, and its Tombs pickup is untouched.

### The Light Ledger

The nine Light-arc quests — Necrozma, Solgaleo, Lunala, Cosmog, Cosmoem, and the four guardian tapus — share **The Light Ledger**, the Wayfarers' record of the Blinding One. The Blinding One (Necrozma) once gave light to Troth and the worlds beyond, and was wounded when its light was stolen; it now draws light inward to survive. The sun emissary Solgaleo and the moon emissary Lunala gave Troth its days and nights and left Cosmog heirs in the keeping of the four guardian deities, who keep four guardian lights at their shrines: the **Storm-Light** (conflict) at Storm-Wreck, the **Life-Light** at the Drowned Bell, the **Harvest-Light** (abundance) at the Overgrown Temple, and the **Hope-Light** at the Island Shrines. With the Blinding One wounded, the four lights dim and Troth's light drains toward the Seam's Warp.

Each of the nine quests has its own five-beat treatment and resolves its own register: Solgaleo restores the dawn at the Boiling Crown; Lunala restores the moon at the Lunar/Solar Observatory; Cosmog calms a wormhole at the Starfall Sinkhole; Cosmoem feeds the star-cocoon at the Meteor Field; each tapu restores its own guardian light; and Necrozma returns the three stolen light-shards at the Warp's Prism Core. The frame is shared lore and places only: no quest checks another species' completion, no capture is a prerequisite, no register flag gates another quest, and each world-state change is local. The frame may echo the unfinished bargain but never advances or resolves a main-quest chapter; the light arc's completion is not tracked as an arc-completion flag or a main-quest step. Z-Moves, Z-Crystals, and Tapunium Z are excluded; the ledger's light and the guardian lights are in-world phenomena, not mechanics.

### The beast-killer project

Type: Null and Silvally share the Troth work that built chimeras to fight the Ultra Beasts emerging from the Seam: the project's last lab-car sleeps on Cinderworks' Dead Line, and its last station guards Deepreach's Underthroat. Type: Null is the suppressed prototype; Silvally is the chimera that finally found a partner. The project's other individuals are scripted background and site states, not obtainable instances. Type: Null's quest captures Type: Null and frees its helmet; Silvally's quest wakes its RKS System. The friendship evolution remains the optional route and fills Silvally's slot only if free; if Silvally is already owned, the evolution is refused and Silvally's quest resolves against the owned instance. The Silvally Memories remain held-item type overrides; the Memory-shards are quest artifacts, not Memories and not rewards. There is no capture prerequisite between the two quests.

### Magearna, Marshadow, and Zeraora

The three standalones have four-beat quests. Magearna's Soul-Heart and its maker's story are origin lore; Original Color and Mega Magearna are excluded. Marshadow's quest uses the shadow-guide of the Rainbow Hero frame, cross-linked to Ho-Oh as lore only; its Z-Move is excluded. Zeraora's quest clears its name, cross-linked to Lugia's storm-front pairing as lore only. No prerequisites.

### Meltan and Melmetal

Meltan and Melmetal each have their own four-beat quest. Meltan's quest delivers the **Meltan Candy** on acquisition; using it evolves Meltan into Melmetal if Melmetal's unique slot is free. Melmetal's quest captures Melmetal independently; if Melmetal is already owned by evolution, its quest resolves against the owned instance. If Melmetal's slot is filled, Meltan's evolution is refused. The old **Sluice-Box** is the Troth-authored event-item analog of the Mystery Box; there is no GO, online service, Mystery Gift, or event distribution. Meltan's swarm and Melmetal's rusted ruin are scripted site states, not extra obtainable instances. Meltan is the only Mythical that evolves; there is no breeding.

### Forms and items

- **No admitted forms in this batch.** Necrozma's Dusk Mane and Dawn Wings fusion forms, Ultra Necrozma, and their fusion items are excluded; its encounter is default Necrozma. Magearna's Original Color form and Mega Magearna are excluded; its encounter is default Magearna. The tapus, Cosmog, Cosmoem, Solgaleo, Lunala, Type: Null, Silvally, Marshadow, Zeraora, Meltan, and Melmetal have no admitted forms. Silvally's Memories are held-item type overrides (17 Memories), not forms and not variant flags; the full Memories remain held items in the settled item set and are not delivered by these quests.
- **The Meltan Candy is the only inventory delivery.** It is delivered by Meltan's quest on acquisition, is permanent until used, is not lost on failed encounters, is consumed on use (the evolution), and needs no shop or event. All other trial pieces — the Sun-Reed, the light-shards, the shell-statue pieces, the clockwork hearts, the forge-hearts, the Memory-shards, and the rest — are quest artifacts or site states, not inventory rewards.
- **No new currency, TMs, moves, or economy.** Canonical moves and abilities (Sunsteel Strike, Moongeist Beam, Prismatic Laser, Photon Geyser, Multi-Attack, Fleur Cannon, Spectral Thief, Plasma Fists, Double Iron Bash, and the rest) follow the normal data and learnset rules; no signature beat grants a move. No Mega Evolution, Z-Moves, Z-Crystals, Dynamax/Gigantamax, or Terastallization appear as mechanics; the light, rainbow, storm, and forge motifs are in-world phenomena.
- **No new named cast.** Each entry uses roles only; names and reuse belong to [Supporting cast and NPC roster](https://github.com/Kedy1ykh/pokemon_world/issues/41).
- **No main-quest staging.** None of these quests stages a Legendary or Mythical in the main quest, and none requires the main quest, league, badge, or another species' quest.
- **Lore populations.** Cosmog, Type: Null, Silvally, and Meltan have multiple individuals in canon; the species-level one-per-save reading applies. Additional individuals in their lore are scripted background or site states, and no second obtainable instance spawns.

### Signature claims

The sixteen signature beats are **The Suppression Array** (Type: Null), **The Memory Cradle** (Silvally), **The Storm-Duel** (Tapu Koko), **The Life-Mending** (Tapu Lele), **The Festival Kindling** (Tapu Bulu), **The Mist-Passage** (Tapu Fini), **The Cradle Calm** (Cosmog), **The Starlight Tithe** (Cosmoem), **The Sun-Reed Dawn** (Solgaleo), **The Moon-Phase Vigil** (Lunala), **The Prism Wound** (Necrozma), **The Soul-Heart Winding** (Magearna), **The Shadow Trace** (Marshadow), **The Lightning Redirection** (Zeraora), **The Sluice-Box** (Meltan), and **The Living Forge** (Melmetal). None reuses a Generation I–VI signature, and no two share one.

## 2. Type: Null — #0772

**Species and included forms.** Type: Null (#0772), Legendary, Normal. No admitted forms. Troth scaffolding is original; the documented lore is the artificial chimera built for the beast-killer project to fight Ultra Beasts, its power and agility suppressed by a heavy control helmet, and its evolution into Silvally when it finds a trusted partner. The project's other individuals are scripted background, not obtainable instances.

**Lore sources.** [Type: Null](https://bulbapedia.bulbagarden.net/wiki/Type:_Null_(Pok%C3%A9mon)); [Beast killer project](https://bulbapedia.bulbagarden.net/wiki/Beast_killer_project); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation VII. Dossier: [03-legendary-lore.md](https://github.com/Kedy1ykh/pokemon_world/blob/main/research/03-legendary-lore.md).

**Premise.** The Dead Line's last sealed lab-car hums with a suppression field, and the line's lamps have gone dark. Read the three override marks, drop the suppression array, free the chimera from its helmet, and meet Type: Null.

**Beats (4).**

1. **Lead — "The Sealed Lab-Car."** Goal: learn why the Dead Line's last rail car is sealed and humming. Action: hear the Dead Line's rail-warden; examine the sealed lab-car, its three override marks, and the stasis lamp. State: quest open; journal; three override marks identified. Location: Dead Line.
2. **Trial — "The Three Override Marks."** Goal: learn the release order and gather the three override keys. Action: at the line's three signal posts, read each override mark and take its override key; each mark gives one step of the release order; a wrong key resets that signal. State: three override keys; release order learned. Location: three signal posts on the Dead Line.
3. **Trial, signature — "The Suppression Array."** Goal: drop the helmet's suppression field and free Type: Null. Action: in the lab-car, set the three override keys in the release order; each key drops one layer of the suppression field; the third releases the helmet and Type: Null steps out of the stasis cradle; a wrong order shuts the lab-car and resets the array (no damage). State: helmet released; suppression array down; quest at confrontation stage. Location: Dead Line lab-car.
4. **Confrontation — "The Beast-Killer Car."** Goal: meet and capture Type: Null. Action: in the lab-car, Type: Null stands freed; battle and catch. State: unique slot filled; species registered; quest closed; the lab-car's array is down and the line's lamps go quiet (world-state). Location: Dead Line lair interior, the Suppression Lab.

**Discovery leads.** Social: the Dead Line's rail-warden. Environmental: the sealed lab-car's three override marks and its humming stasis lamp. Journal prose: *"The rail-warden says the last car on the Dead Line has hummed since before the Concord came, and no one has opened it. Three override marks sit on the car's door, and behind them a stasis lamp burns with a suppressed, animal glow."* No markers.

**Signature beat.** The Suppression Array — the three override keys set in the release order to drop the helmet's suppression layers and free the chimera. Only Type: Null's suppression helmet and the beast-killer project produce it. It is distinct from Genesect's Four Hunter-Molts and Silvally's Memory Cradle; no other quest frees a helmeted unique.

**Confrontation site and interior.** Dead Line (Cinderworks; secondary lair; no gate); interior: the Suppression Lab.

**Encounter and acquisition.** Type: Null at level 22; visible unique at the confrontation stage only; wild-style single battle with Run available; standard Gen IX catch; capture fills the unique slot and closes the quest. No forms. On acquisition, friendship ≥ 160 opens the settled evolution route to Silvally; it fills Silvally's unique slot only if free, and if Silvally is already owned the evolution is refused.

**Rewards.** The acquisition; journal/codex entry; NPC bond with the rail-warden; the lab-car's suppression array is down and the line's lamps go quiet (world-state). No item, move, currency, or exclusive battle power. The override keys are quest artifacts or site states, not inventory rewards, and are restored or not consumed by failure.

**Failure, retry, and save.** Standard unique retreat and retry; the same instance remains at the Suppression Lab; the override-key, signal-post, and array flags persist; no quest artifact is consumed by failure. Save state: unique slot, quest stage, three override-key flags, three signal-post flags, suppression-array state, and helmet state.

**Cross-references and open questions.** The beast-killer project with [Silvally](#3-silvally--0773): evolution route and shared lore only, no capture prerequisite. Type: Null's Ultra Beast association is lore only; the Ultra Beast wild roots in the Warp and Rift are untouched and no Ultra Beast capture is required. Silvally's Arceus parallel is lore only. Framework [Legendary and Mythical quest framework](https://github.com/Kedy1ykh/pokemon_world/issues/17); forms [Alternate forms](https://github.com/Kedy1ykh/pokemon_world/issues/18); level rule [Progression, catching, and battle economy](https://github.com/Kedy1ykh/pokemon_world/issues/20); site [Continent layout](https://github.com/Kedy1ykh/pokemon_world/issues/28); scenes [Supporting cast and NPC roster](https://github.com/Kedy1ykh/pokemon_world/issues/41). No open questions.

## 3. Silvally — #0773

**Species and included forms.** Silvally (#0773), Legendary, Normal. No admitted forms; Silvally's Memories are held-item type overrides (17 Memories), not forms. Troth scaffolding is original; the documented lore is the evolved Type: Null whose control mask breaks when it finds a trusted partner, whose RKS System changes its type with Memories, culminating in Multi-Attack, and who was built to fight Ultra Beasts with a deliberate resemblance to Arceus.

**Lore sources.** [Silvally](https://bulbapedia.bulbagarden.net/wiki/Silvally_(Pok%C3%A9mon)); [Beast killer project](https://bulbapedia.bulbagarden.net/wiki/Beast_killer_project); [Arceus](https://bulbapedia.bulbagarden.net/wiki/Arceus_(Pok%C3%A9mon)) (parallel); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation VII. Dossier: [03-legendary-lore.md](https://github.com/Kedy1ykh/pokemon_world/blob/main/research/03-legendary-lore.md).

**Premise.** The beast-killer project's last station stands at the Underthroat, guarding the way to the Seam, its three beast-sign lamps gone dormant. Read the beast-sign order, gather the three Memory-shards, wake Silvally's RKS System at the Memory Cradle, and meet the chimera that finally trusted a partner.

**Beats (4).**

1. **Lead — "The Beast-Killer Station."** Goal: learn why the Underthroat station's watch-lamps have gone dim and the deep stair is guarded. Action: hear the Deepreach entrance post's beast-watcher; examine the station's three dormant beast-sign plaques and the dim Memory Cradle. State: quest open; journal. Location: the Underthroat station.
2. **Trial — "The Three Memory-Shards."** Goal: learn the beast-sign order and gather the three Memory-shards. Action: at the station's three cradles, read each beast-sign and take its Memory-shard; each sign gives one step of the order; a wrong cradle resets that shard. State: three Memory-shards; sign order learned. Location: the beast-killer station's cradles.
3. **Trial, signature — "The Memory Cradle."** Goal: wake Silvally's RKS System and open the deep stair. Action: at the Memory Cradle, set the three shards in the beast-sign order; each lights one face of Silvally's crest and one Memory-type; the third wakes RKS System and Silvally steps out of the station's shadow; a wrong order resets the cradle. State: RKS System awake; Memory Cradle open; quest at confrontation stage. Location: the Memory Cradle in the Underthroat station.
4. **Confrontation — "The Underthroat Station."** Goal: meet and capture Silvally. Action: at the cradle, Silvally stands; battle and catch. State: unique slot filled; species registered; quest closed; the station's RKS light wakes and the deep stair to the Seam opens (world-state). Location: Underthroat lair interior, the Beast-Killer Station.

**Discovery leads.** Social: the Deepreach entrance post's beast-watcher. Environmental: the station's three dormant beast-sign plaques and the dim Memory Cradle. Journal prose: *"The beast-watcher says the old station above the Underthroat has been dark since the last beast came up, and its sign-lamps no longer burn. Three plaques show three beasts; beside them a cradle holds three empty sockets."* No markers.

**Signature beat.** The Memory Cradle — the three Memory-shards set in the beast-sign order to wake Silvally's RKS System and open the deep stair. Only Silvally's RKS System, its Memory-driven type nature, and the beast-killer project produce it. It is distinct from Arceus's Seventeen Judgments (a type-chart trial) and Type: Null's Suppression Array; the shards are quest artifacts, not Memories.

**Confrontation site and interior.** Underthroat (Deepreach; primary lair; Climb); interior: the Beast-Killer Station. The station's three cradles are authored rooms or states of the Underthroat.

**Encounter and acquisition.** Silvally at level 64; visible unique at the confrontation stage only; wild-style single battle with Run available; standard Gen IX catch; capture fills the unique slot and closes the quest. No forms; the 17 Memories remain held items and are not delivered here. If Silvally is already owned by evolving Type: Null (friendship ≥ 160), its slot is filled: the confrontation does not spawn a second instance and the quest resolves against the owned Silvally (no capture battle; the cradle beat acknowledges the owned instance). If Silvally's quest captures it first, Type: Null can no longer evolve into Silvally (slot filled; evolution refused).

**Rewards.** The acquisition; journal/codex entry; NPC bond with the beast-watcher; the station's RKS light wakes and the deep stair to the Seam opens (world-state). No item, move, currency, or exclusive battle power. The Memory-shards are quest artifacts or site states, not inventory rewards.

**Failure, retry, and save.** Standard unique retreat and retry; the same instance remains at the Beast-Killer Station; the Memory-shard, crest, and RKS flags persist; no quest artifact is consumed by failure. Save state: unique slot, quest stage, three Memory-shard flags, three crest flags, RKS System state, and the deep-stair gate.

**Cross-references and open questions.** The beast-killer project with [Type: Null](#2-type-null--0772): evolution route and shared lore only, no capture prerequisite. Arceus ([Generation IV](https://github.com/Kedy1ykh/pokemon_world/issues/34)) is a narrative parallel only; no Plates, no Arceus capture. Ultra Beasts are lore only; the Warp and Rift wild roots are untouched. Framework [Legendary and Mythical quest framework](https://github.com/Kedy1ykh/pokemon_world/issues/17); forms [Alternate forms](https://github.com/Kedy1ykh/pokemon_world/issues/18); level rule [Progression, catching, and battle economy](https://github.com/Kedy1ykh/pokemon_world/issues/20); site [Continent layout](https://github.com/Kedy1ykh/pokemon_world/issues/28); scenes [Supporting cast and NPC roster](https://github.com/Kedy1ykh/pokemon_world/issues/41). No open questions.

## 4. Tapu Koko — #0785

**Species and included forms.** Tapu Koko (#0785), Legendary, Electric/Fairy. No admitted forms. Troth scaffolding is original; the documented lore is the guardian deity of conflict, who resides in the Ruins of Conflict, chooses kahunas, and is honoured in trials; the guardian deities are kind but can be cruel when angered, and were defeated by the light trio in the old light myth. Tapunium Z and the Guardian of Alola Z-Move are excluded.

**Lore sources.** [Tapu Koko](https://bulbapedia.bulbagarden.net/wiki/Tapu_Koko_(Pok%C3%A9mon)); [Guardian deities](https://bulbapedia.bulbagarden.net/wiki/Guardian_deities); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation VII. Dossier: [03-legendary-lore.md](https://github.com/Kedy1ykh/pokemon_world/blob/main/research/03-legendary-lore.md).

**Premise.** Storm-Wreck's conflict-shrine has gone dark: the guardian's shell-statue lies broken in the wreck, and the storm-trial cannot begin. Recover the three statue pieces, restore the statue on the trial posts, pass the storm-duel, and meet Tapu Koko.

**Beats (5).**

1. **Lead — "The Silent Storm-Post."** Goal: learn why Storm-Wreck's conflict-shrine has gone dark and the storm-trial cannot begin. Action: hear the Tideglass fishing hamlet's storm-watch fisher; examine the empty statue plinth and the three dark trial posts. State: quest open; journal. Location: Storm-Wreck; the fishing hamlet.
2. **Trial — "The Three Tide-Marks."** Goal: recover the shell-statue and learn the trial order. Action: follow the wreck's three tide-marks; at each of the wreck's three holds, take one shell-statue piece and read its tide-mark; each mark gives one step of the trial order; a wrong hold resets that mark. State: three shell-statue pieces; trial order learned. Location: Storm-Wreck's three holds.
3. **Trial — "The Shell-Statue Restored."** Goal: restore the guardian's statue and arm the storm-trial. Action: at Storm-Wreck's trial ring, set the three shell-statue pieces in the tide order; each seats a piece; the third restores the shell-statue and charges the three storm-rods; a wrong order resets the post. State: shell-statue restored; three storm-rods charged; quest at confrontation stage. Location: Storm-Wreck's trial ring.
4. **Trial, signature — "The Storm-Duel."** Goal: pass the guardian's storm-trial and earn its charge. Action: at the trial ring, parry the three lightning strikes with the restored shell-statue in the order the storm-rods fire; each parry proves a step of worth; a missed parry resets that strike (no damage); the third parry clears the storm and wakes the conflict-light; Tapu Koko appears. State: storm-duel passed; conflict-light relit (world-state); quest at confrontation stage. Location: Storm-Wreck's trial ring.
5. **Confrontation — "The Conflict Post."** Goal: meet and capture Tapu Koko. Action: at the trial ring, Tapu Koko rises; battle and catch. State: unique slot filled; species registered; quest closed; the storm settles and the trial ring shines again (world-state). Location: Storm-Wreck lair interior, the Conflict Post.

**Discovery leads.** Social: the Tideglass fishing hamlet's storm-watch fisher. Environmental: the empty statue plinth and the three dark trial posts. Journal prose: *"The storm-watch fisher says the trial ring at Storm-Wreck has been silent since the guardian's shell-statue broke, and three posts stand dark around the ring. Something in the wreck still hums when the tide runs."* No markers.

**Signature beat.** The Storm-Duel — the three lightning strikes parried with the restored shell-statue in the storm-rods' order to prove worth and wake the conflict-light. Only Tapu Koko's storm, its conflict-trial role, and its shell-statue produce it. It is distinct from Zeraora's Lightning Redirection (channelling a storm into a marker) and from every Generation I–VI signature; no Z-Move or battle rule is involved.

**Confrontation site and interior.** Storm-Wreck (Tideglass; secondary lair; Swim/Dive zone); interior: the Conflict Post. The storm-island overlook's Glide gate is untouched.

**Encounter and acquisition.** Tapu Koko at level 46; visible unique at the confrontation stage only; wild-style single battle with Run available; standard Gen IX catch; capture fills the unique slot and closes the quest. No forms; no Tapunium Z, Z-Crystal, or Z-Move.

**Rewards.** The acquisition; journal/codex entry; NPC bond with the storm-watch fisher; the conflict-light relit and the storm-trial restored (world-state). No item, move, currency, or exclusive battle power. The shell-statue pieces and storm-rods are quest artifacts or site states, not inventory rewards.

**Failure, retry, and save.** Standard unique retreat and retry; the same instance remains at the Conflict Post; the tide-mark, statue-piece, rod, and duel flags persist; no quest artifact is consumed by failure. Save state: unique slot, quest stage, three tide-mark flags, three statue-piece flags, three rod flags, duel state, and conflict-light state.

**Cross-references and open questions.** The Light Ledger with [Cosmog](#8-cosmog--0789), [Cosmoem](#9-cosmoem--0790), [Solgaleo](#10-solgaleo--0791), [Lunala](#11-lunala--0792), [Necrozma](#12-necrozma--0800), and the other three tapus: shared lore and places only, no capture prerequisite. The tapus' caretaking of Cosmog is lore only. Storm-Wreck is shared with Kyogre (Generation III) with no conflict. Framework [Legendary and Mythical quest framework](https://github.com/Kedy1ykh/pokemon_world/issues/17); forms [Alternate forms](https://github.com/Kedy1ykh/pokemon_world/issues/18); level rule [Progression, catching, and battle economy](https://github.com/Kedy1ykh/pokemon_world/issues/20); site [Continent layout](https://github.com/Kedy1ykh/pokemon_world/issues/28); scenes [Supporting cast and NPC roster](https://github.com/Kedy1ykh/pokemon_world/issues/41). No open questions.

## 5. Tapu Lele — #0786

**Species and included forms.** Tapu Lele (#0786), Legendary, Psychic/Fairy. No admitted forms. Troth scaffolding is original; the documented lore is the guardian deity of life, who resides in the Ruins of Life and is honoured in trials and festivals; the tapus are protective of their islands, people, and Pokémon, but destructive when angered. Tapunium Z and the Guardian of Alola Z-Move are excluded.

**Lore sources.** [Tapu Lele](https://bulbapedia.bulbagarden.net/wiki/Tapu_Lele_(Pok%C3%A9mon)); [Guardian deities](https://bulbapedia.bulbagarden.net/wiki/Guardian_deities); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation VII. Dossier: [03-legendary-lore.md](https://github.com/Kedy1ykh/pokemon_world/blob/main/research/03-legendary-lore.md).

**Premise.** The Drowned Bell's healing spring has soured and its bell-blossom cradle is torn; the guardian light of life is dimming. Learn the grafting order, gather three bell-blossom cuttings, mend the stems, clear the outlets, and meet Tapu Lele.

**Beats (5).**

1. **Lead — "The Soured Spring."** Goal: learn why the Drowned Bell's spring has soured and the shrine's life-light is dimming. Action: hear the Mirewood stilt hamlet's spring-keeper; examine the soured spring and the three torn bell-blossom stems at the altar. State: quest open; journal. Location: the Drowned Bell.
2. **Trial — "The Three Bell-Stems."** Goal: learn the grafting order and gather three living cuttings. Action: read the three stem-rings at the Drowned Bell's altar; at the bog's three authored pools, take the matching bell-blossom cuttings; each ring gives one step of the grafting order; a wrong pool resets that ring. State: three cuttings; grafting order learned. Location: the Drowned Bell's altar and the bog pools.
3. **Trial, signature — "The Life-Mending."** Goal: mend the three bell-blossoms and restore the spring. Action: at the Drowned Bell's cradle, graft the three cuttings in the spring's order; each takes root and clears the spring (world-state: the water clears); a wrong graft withers that stem and resets it (no damage); the third graft rings the Life-Bell and opens the spring chamber. State: three stems mended; spring restored; Life-Bell rung; quest at confrontation stage. Location: the Drowned Bell's cradle.
4. **Trial — "The Soured Outlets."** Goal: clear the spring's three outlets. Action: at the spring's three outlets, clear each of the blight in the same order; each outlet runs clear and steadies the spring; a wrong outlet re-clouds it. State: three outlets cleared; spring steady. Location: the Drowned Bell's spring outlets.
5. **Confrontation — "The Life-Spring."** Goal: meet and capture Tapu Lele. Action: in the spring chamber, Tapu Lele rises; battle and catch. State: unique slot filled; species registered; quest closed; the spring heals and the shrine's life-light returns (world-state). Location: Drowned Bell lair interior, the Life-Spring.

**Discovery leads.** Social: the Mirewood stilt hamlet's spring-keeper. Environmental: the soured spring and the three torn bell-blossom stems at the Drowned Bell's altar. Journal prose: *"The spring-keeper says the Drowned Bell's spring turned bitter the week the bell stopped ringing, and three bell-blossom stems lie torn beside the altar. The bog's pools still hold living cuttings, if anyone could read the old stem-rings."* No markers.

**Signature beat.** The Life-Mending — the three bell-blossom cuttings grafted in the spring's order to clear the water, ring the Life-Bell, and open the spring chamber. Only Tapu Lele's life role and the bell-blossom spring produce it. It is distinct from Shaymin's Gratitude Bloom (restoring a corrupted grove) and Xerneas's Rootheart Planting (returning dormant tokens); this is a graft-and-restore of a living spring.

**Confrontation site and interior.** Drowned Bell (Mirewood; primary lair; no gate); interior: the Life-Spring.

**Encounter and acquisition.** Tapu Lele at level 14; visible unique at the confrontation stage only; wild-style single battle with Run available; standard Gen IX catch; capture fills the unique slot and closes the quest. No forms; no Tapunium Z, Z-Crystal, or Z-Move.

**Rewards.** The acquisition; journal/codex entry; NPC bond with the spring-keeper; the spring heals and the shrine's life-light returns (world-state). No item, move, currency, or exclusive battle power. The cuttings and stem-rings are quest artifacts or site states, not inventory rewards.

**Failure, retry, and save.** Standard unique retreat and retry; the same instance remains at the Life-Spring; the stem-ring, cutting, graft, and outlet flags persist; no quest artifact is consumed by failure. Save state: unique slot, quest stage, three stem-ring flags, three cutting flags, three graft flags, three outlet flags, Life-Bell state, and spring chamber gate.

**Cross-references and open questions.** The Light Ledger with [Cosmog](#8-cosmog--0789), [Cosmoem](#9-cosmoem--0790), [Solgaleo](#10-solgaleo--0791), [Lunala](#11-lunala--0792), [Necrozma](#12-necrozma--0800), and the other three tapus: shared lore and places only, no capture prerequisite. Drowned Bell is shared with Suicune (Generation II) with no conflict. Framework [Legendary and Mythical quest framework](https://github.com/Kedy1ykh/pokemon_world/issues/17); forms [Alternate forms](https://github.com/Kedy1ykh/pokemon_world/issues/18); level rule [Progression, catching, and battle economy](https://github.com/Kedy1ykh/pokemon_world/issues/20); site [Continent layout](https://github.com/Kedy1ykh/pokemon_world/issues/28); scenes [Supporting cast and NPC roster](https://github.com/Kedy1ykh/pokemon_world/issues/41). No open questions.

## 6. Tapu Bulu — #0787

**Species and included forms.** Tapu Bulu (#0787), Legendary, Grass/Fairy. No admitted forms. Troth scaffolding is original; the documented lore is the guardian deity of abundance, who resides in the Ruins of Abundance; it is known for its great strength, its lazy streak during festivals, its bull-like shell, and the lush growth that can heal wounds and nourish plants. Tapunium Z and the Guardian of Alola Z-Move are excluded.

**Lore sources.** [Tapu Bulu](https://bulbapedia.bulbagarden.net/wiki/Tapu_Bulu_(Pok%C3%A9mon)); [Guardian deities](https://bulbapedia.bulbagarden.net/wiki/Guardian_deities); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation VII. Dossier: [03-legendary-lore.md](https://github.com/Kedy1ykh/pokemon_world/blob/main/research/03-legendary-lore.md).

**Premise.** The Overgrown Temple's harvest festival has lapsed and the guardian's abundance has withdrawn; the terraced orchards are barren. Gather the festival seeds, set the harvest offerings, light the three festival fires, and wake Tapu Bulu.

**Beats (5).**

1. **Lead — "The Barren Terraces."** Goal: learn why the Overgrown Temple's harvest has failed. Action: hear the Canopy Reach terraced camp's orchard-keeper; examine the three cold festival-fire bowls and the idle blessing-stone. State: quest open; journal. Location: the Overgrown Temple.
2. **Trial — "The Three Festival Seeds."** Goal: learn the kindling order and gather three festival-fire seeds. Action: at the temple's three authored gardens, take each garden's festival seed and read its kindling-mark; each mark gives one step of the kindling order; a wrong garden resets that mark. State: three seeds; kindling order learned. Location: the Overgrown Temple's gardens.
3. **Trial — "The Harvest Offerings."** Goal: set the three harvest offerings and wake the blessing-stone. Action: at the temple's blessing-stone, set the three harvest offerings (first-fruit, blossom, grain) in the kindling order; each blesses a terrace (world-state); a wrong offering resets the stone. State: three offerings set; three terraces blessed; blessing-stone awake. Location: the temple's blessing-stone.
4. **Trial, signature — "The Festival Kindling."** Goal: light the three festival fires and wake Bulu. Action: at the temple's three fire bowls, light the fires with the seeds in the kindling order; each fire wakes a growth-court and stirs the guardian's strength; the third opens the Harvest-Court and Bulu wakes from the temple's great bough. State: three fires lit; Harvest-Court open; quest at confrontation stage. Location: the Overgrown Temple's fire bowls.
5. **Confrontation — "The Harvest-Court."** Goal: meet and capture Tapu Bulu. Action: in the Harvest-Court, Tapu Bulu wakes; battle and catch. State: unique slot filled; species registered; quest closed; the orchards flower and the harvest returns (world-state). Location: Overgrown Temple lair interior, the Harvest-Court.

**Discovery leads.** Social: the Canopy Reach terraced camp's orchard-keeper. Environmental: the three cold festival-fire bowls and the idle blessing-stone. Journal prose: *"The orchard-keeper says the terraces have borne nothing since the harvest festival lapsed, and the three fire bowls at the Overgrown Temple lie cold. The temple's blessing-stone waits beside them, its old offering-niches empty."* No markers.

**Signature beat.** The Festival Kindling — the three festival fires lit with the seeds in the kindling order to wake the growth-courts and the guardian. Only Tapu Bulu's abundance role, its festival customs, and the orchard temple produce it. It is distinct from Ho-Oh's Rite of Seven Colors (seven coloured daises), Celebi's Threefold Grove (past/present/future restoration), and every other signature.

**Confrontation site and interior.** Overgrown Temple (Canopy Reach; secondary lair; no gate); interior: the Harvest-Court.

**Encounter and acquisition.** Tapu Bulu at level 32; visible unique at the confrontation stage only; wild-style single battle with Run available; standard Gen IX catch; capture fills the unique slot and closes the quest. No forms; no Tapunium Z, Z-Crystal, or Z-Move.

**Rewards.** The acquisition; journal/codex entry; NPC bond with the orchard-keeper; the orchards flower and the harvest returns (world-state). No item, move, currency, or exclusive battle power. The seeds and offerings are quest artifacts or site states, not inventory rewards.

**Failure, retry, and save.** Standard unique retreat and retry; the same instance remains at the Harvest-Court; the seed, offering, fire, and blessing flags persist; no quest artifact is consumed by failure. Save state: unique slot, quest stage, three seed flags, three offering flags, blessing-stone state, three fire flags, and Harvest-Court gate.

**Cross-references and open questions.** The Light Ledger with [Cosmog](#8-cosmog--0789), [Cosmoem](#9-cosmoem--0790), [Solgaleo](#10-solgaleo--0791), [Lunala](#11-lunala--0792), [Necrozma](#12-necrozma--0800), and the other three tapus: shared lore and places only, no capture prerequisite. Overgrown Temple is shared with Celebi (Generation II) and Cobalion (Generation V) with no conflict. Framework [Legendary and Mythical quest framework](https://github.com/Kedy1ykh/pokemon_world/issues/17); forms [Alternate forms](https://github.com/Kedy1ykh/pokemon_world/issues/18); level rule [Progression, catching, and battle economy](https://github.com/Kedy1ykh/pokemon_world/issues/20); site [Continent layout](https://github.com/Kedy1ykh/pokemon_world/issues/28); scenes [Supporting cast and NPC roster](https://github.com/Kedy1ykh/pokemon_world/issues/41). No open questions.

## 7. Tapu Fini — #0788

**Species and included forms.** Tapu Fini (#0788), Legendary, Water/Fairy. No admitted forms. Troth scaffolding is original; the documented lore is the guardian deity of hope, who resides in the Ruins of Hope — the shrine said to be where life ends its journey; it manipulates water, gains energy from ocean currents, shrouds its surroundings in mist, and is both respected and feared. Tapunium Z and the Guardian of Alola Z-Move are excluded.

**Lore sources.** [Tapu Fini](https://bulbapedia.bulbagarden.net/wiki/Tapu_Fini_(Pok%C3%A9mon)); [Guardian deities](https://bulbapedia.bulbagarden.net/wiki/Guardian_deities); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation VII. Dossier: [03-legendary-lore.md](https://github.com/Kedy1ykh/pokemon_world/blob/main/research/03-legendary-lore.md).

**Premise.** A mist has sealed the Island Shrines and a wandering soul cannot cross to its rest. Read the tide-marks, carry the soul-lantern through the mist-veils, part the mist fully, and meet Tapu Fini.

**Beats (5).**

1. **Lead — "The Shrouded Shrine."** Goal: learn why the Island Shrines are sealed in mist and a soul cannot cross. Action: hear the Tideglass fishing hamlet's shrine-keeper; examine the sealed mist and the dark hope-lantern at the shrine gate. State: quest open; journal. Location: the Island Shrines.
2. **Trial — "The Three Tide-Marks."** Goal: learn the tide order. Action: read the three tide-marks on the shrine road's standing stones (ebb, slack, flood); each shows one step. State: tide order learned. Location: the Island Shrines' road.
3. **Trial — "The Soul-Lantern's Way."** Goal: carry the soul-lantern through the three mist-veils. Action: take the soul-lantern from the shrine gate and carry it through the three mist-veils; at each station, set the lantern in the tide order to thin the veil; a wrong station thickens that veil and resets it (no damage). State: three veils parted; mist thinning. Location: the three mist-veils.
4. **Trial, signature — "The Mist-Passage."** Goal: part the mist fully and let the soul cross. Action: at the shrine's inner pool, set the soul-lantern on the three tide-stones in the tide order; each set stone clears a ring of mist; the third parts the mist fully, the soul crosses (world-state), and the Hope-Spring opens; Fini rises. State: mist fully parted; soul crossed; Hope-Spring open; quest at confrontation stage. Location: the Island Shrines' inner pool.
5. **Confrontation — "The Hope-Spring."** Goal: meet and capture Tapu Fini. Action: at the Hope-Spring, Tapu Fini rises; battle and catch. State: unique slot filled; species registered; quest closed; the mist parts and the shrine road is clear (world-state). Location: Island Shrines lair interior, the Hope-Spring.

**Discovery leads.** Social: the Tideglass fishing hamlet's shrine-keeper. Environmental: the sealed mist and the dark hope-lantern at the shrine gate. Journal prose: *"The shrine-keeper says the Island Shrines have been wrapped in mist since the tide turned wrong, and the old hope-lantern at the gate has gone dark. The road's standing stones still show ebb, slack, and flood."* No markers.

**Signature beat.** The Mist-Passage — the soul-lantern set on the three tide-stones in the tide order to part the mist and let the soul cross. Only Tapu Fini's mist, its water control, and its hope-journey shrine produce it. It is distinct from Hoopa's Ringed Hoard (returning stolen things through rings), Kyogre's Pressure Gate, and every other signature.

**Confrontation site and interior.** Island Shrines (Tideglass; secondary lair; Swim/Dive zone); interior: the Hope-Spring.

**Encounter and acquisition.** Tapu Fini at level 46; visible unique at the confrontation stage only; wild-style single battle with Run available; standard Gen IX catch; capture fills the unique slot and closes the quest. No forms; no Tapunium Z, Z-Crystal, or Z-Move.

**Rewards.** The acquisition; journal/codex entry; NPC bond with the shrine-keeper; the mist parts and the shrine road is clear (world-state). No item, move, currency, or exclusive battle power. The soul-lantern and tide-stones are quest artifacts or site states, not inventory rewards.

**Failure, retry, and save.** Standard unique retreat and retry; the same instance remains at the Hope-Spring; the tide-mark, lantern, veil, and tide-stone flags persist; no quest artifact is consumed by failure. Save state: unique slot, quest stage, tide-order state, three veil flags, three tide-stone flags, soul-crossed state, and Hope-Spring gate.

**Cross-references and open questions.** The Light Ledger with [Cosmog](#8-cosmog--0789), [Cosmoem](#9-cosmoem--0790), [Solgaleo](#10-solgaleo--0791), [Lunala](#11-lunala--0792), [Necrozma](#12-necrozma--0800), and the other three tapus: shared lore and places only, no capture prerequisite. Island Shrines is shared with Mew (Generation I), Phione (Generation IV), and Meloetta (Generation V) with no conflict. Framework [Legendary and Mythical quest framework](https://github.com/Kedy1ykh/pokemon_world/issues/17); forms [Alternate forms](https://github.com/Kedy1ykh/pokemon_world/issues/18); level rule [Progression, catching, and battle economy](https://github.com/Kedy1ykh/pokemon_world/issues/20); site [Continent layout](https://github.com/Kedy1ykh/pokemon_world/issues/28); scenes [Supporting cast and NPC roster](https://github.com/Kedy1ykh/pokemon_world/issues/41). No open questions.

## 8. Cosmog — #0789

**Species and included forms.** Cosmog (#0789), Legendary, Psychic. No admitted forms. Troth scaffolding is original; the documented lore is the nebula-like baby hypothesized to be an Ultra Beast and the pre-evolution of Solgaleo and Lunala; the light myth says Solgaleo and Lunala created Cosmog as heirs and gave them to the guardian deities to watch over; Cosmog opens Ultra Wormholes under extreme stress, which can injure it. The multiple-individual lore is read through the species-level one-per-save rule; the tapus' other heirs are scripted background, not obtainable instances.

**Lore sources.** [Cosmog](https://bulbapedia.bulbagarden.net/wiki/Cosmog_(Pok%C3%A9mon)); [Light trio](https://bulbapedia.bulbagarden.net/wiki/Light_trio); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation VII. Dossier: [03-legendary-lore.md](https://github.com/Kedy1ykh/pokemon_world/blob/main/research/03-legendary-lore.md).

**Premise.** A star has fallen into the Starfall Sinkhole and the oasis is flickering; a frightened Cosmog heir is opening a wormhole at the Nebula Cradle. Read the star-signs, calm it with the three calm-offerings, relight the basin lamps, and meet Cosmog.

**Beats (5).**

1. **Lead — "The Fallen Star's Cry."** Goal: learn why the Starfall Sinkhole's oasis is flickering and a wormhole shimmers above the water. Action: hear the Sunscar oasis town's star-reader; examine the fallen star's glow and the wormhole shimmer at the sinkhole. State: quest open; journal. Location: the Starfall Sinkhole; the oasis town.
2. **Trial — "The Three Star-Signs."** Goal: learn the calming order. Action: at the sinkhole rim's three star-signs, read each sign; each gives one step of the calming order (light, warmth, stillness). State: calming order learned. Location: the Starfall Sinkhole's rim.
3. **Trial, signature — "The Cradle Calm."** Goal: calm the frightened Cosmog and close the wormhole. Action: at the Nebula Cradle, set the three calm-offerings (star-lamp, warm stone, still-water bowl) in the calming order; each settles part of the wormhole; a wrong order makes the wormhole flare and resets that offering (no damage); the third closes the wormhole and the Cosmog settles into the Cradle. State: wormhole closed; Cosmog calm; quest at confrontation stage. Location: the Nebula Cradle.
4. **Trial — "The Oasis Lamps."** Goal: relight the sinkhole's three basin lamps to steady the oasis. Action: at the three basin lamps, re-light them in the calming order; each steadies the oasis (world-state); a wrong lamp gutters and resets. State: three basin lamps lit; oasis steady. Location: the Starfall Sinkhole's basin lamps.
5. **Confrontation — "The Nebula Cradle."** Goal: meet and capture Cosmog. Action: at the Cradle, Cosmog floats up; battle and catch. State: unique slot filled; species registered; quest closed; the oasis stabilizes and the wormhole closes for good (world-state). Location: Starfall Sinkhole lair interior, the Nebula Cradle.

**Discovery leads.** Social: the Sunscar oasis town's star-reader. Environmental: the fallen star's glow and the wormhole shimmer at the sinkhole. Journal prose: *"The star-reader says a star came down into the Sinkhole last night and the oasis water has been flickering ever since, and a ring of light shivers above the sinkhole. Three old star-signs stand at the rim; the fallen star is crying."* No markers.

**Signature beat.** The Cradle Calm — the three calm-offerings set in the calm order to settle a frightened Cosmog and close its wormhole. Only Cosmog's stress-opened wormholes and its fragile nebula nature produce it. It is distinct from Celebi's Threefold Grove, Cosmoem's Starlight Tithe, and Necrozma's Prism Wound; it is a non-battle calming set-piece, not a capture battle.

**Confrontation site and interior.** Starfall Sinkhole (Sunscar; primary lair; no gate); interior: the Nebula Cradle.

**Encounter and acquisition.** Cosmog at level 26; visible unique at the confrontation stage only; wild-style single battle with Run available; standard Gen IX catch; capture fills the unique slot and closes the quest. No forms. On acquisition, the settled evolution routes apply: Cosmog → Cosmoem at level 43, then Cosmoem → Solgaleo or Lunala at level 53 by choice; each fills its target's slot only if free. If a target is already owned, the evolution is refused and that target's quest resolves against the owned instance.

**Rewards.** The acquisition; journal/codex entry; NPC bond with the star-reader; the oasis stabilizes and the wormhole closes for good (world-state). No item, move, currency, or exclusive battle power. The calm-offerings are quest artifacts or site states, not inventory rewards.

**Failure, retry, and save.** Standard unique retreat and retry; the same instance remains at the Nebula Cradle; the star-sign, offering, wormhole, and basin-lamp flags persist; no quest artifact is consumed by failure. Save state: unique slot, quest stage, three star-sign flags, three offering flags, wormhole state, three basin-lamp flags, and Nebula Cradle gate.

**Cross-references and open questions.** The Light Ledger with [Cosmoem](#9-cosmoem--0790), [Solgaleo](#10-solgaleo--0791), [Lunala](#11-lunala--0792), [Necrozma](#12-necrozma--0800), and the four tapus: shared lore and places only, no capture prerequisite. Cosmog's evolution line and the four slots are per [Legendary and Mythical quest framework](https://github.com/Kedy1ykh/pokemon_world/issues/17): each species has its own quest and slot, so both Solgaleo and Lunala remain obtainable in one save. No breeding and no egg route. Framework [Legendary and Mythical quest framework](https://github.com/Kedy1ykh/pokemon_world/issues/17); forms [Alternate forms](https://github.com/Kedy1ykh/pokemon_world/issues/18); level rule [Progression, catching, and battle economy](https://github.com/Kedy1ykh/pokemon_world/issues/20); site [Continent layout](https://github.com/Kedy1ykh/pokemon_world/issues/28); scenes [Supporting cast and NPC roster](https://github.com/Kedy1ykh/pokemon_world/issues/41). No open questions.

## 9. Cosmoem — #0790

**Species and included forms.** Cosmoem (#0790), Legendary, Psychic. No admitted forms. Troth scaffolding is original; the documented lore is the immobile cosmic cocoon of ancient Alola that absorbs starlight and dust until it evolves, and is one of the heaviest Pokémon; at the altar, the sun or moon ritual lets it evolve into Solgaleo or Lunala. The multiple-individual lore is read through the species-level one-per-save rule.

**Lore sources.** [Cosmoem](https://bulbapedia.bulbagarden.net/wiki/Cosmoem_(Pok%C3%A9mon)); [Light trio](https://bulbapedia.bulbagarden.net/wiki/Light_trio); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation VII. Dossier: [03-legendary-lore.md](https://github.com/Kedy1ykh/pokemon_world/blob/main/research/03-legendary-lore.md).

**Premise.** The Meteor Field's star-mirrors have gone dark and a heavy star-cocoon sits at the field's center; the Cosmoem heir is starving for starlight. Aim the star-mirrors, feed the cocoon in constellation order, set the meteor wards, and meet Cosmoem.

**Beats (5).**

1. **Lead — "The Heavy Star."** Goal: learn why the Meteor Field's star-mirrors have gone dark and a heavy cocoon sits at the field's center. Action: hear the Cloudspire Observatory's star-counter; examine the three dark star-mirrors and the cocoon's faint glow. State: quest open; journal. Location: the Meteor Field.
2. **Trial — "The Three Star-Mirrors."** Goal: learn the constellation order and realign the three star-mirrors. Action: at the Meteor Field's crater rim, realign each star-mirror to its constellation star; each mirror shows one step of the constellation order; a wrong mirror resets that star. State: three mirrors aimed; constellation order learned. Location: the Meteor Field's crater rim.
3. **Trial, signature — "The Starlight Tithe."** Goal: feed the cocoon and open its inner chamber. Action: at the Star-Cocoon, aim the three star-mirrors in the constellation order so their starlight falls on the cocoon; each feeding brightens the cocoon and lightens the field; the third opens the Cocoon's inner chamber; a wrong order darkens it and resets the mirror. State: cocoon fed; inner chamber open; quest at confrontation stage. Location: the Star-Cocoon.
4. **Trial — "The Meteor Wards."** Goal: keep the stirred meteor shower from striking the field. Action: at the field's three paths, set the three meteor-wards in the same order; each ward turns its meteors (scripted; no damage); a wrong ward lets that path flare and resets it. State: three wards set; field calm. Location: the Meteor Field's paths.
5. **Confrontation — "The Star-Cocoon."** Goal: meet and capture Cosmoem. Action: at the Cocoon, Cosmoem glows; battle and catch. State: unique slot filled; species registered; quest closed; the field's mirrors shine again (world-state). Location: Meteor Field lair interior, the Star-Cocoon.

**Discovery leads.** Social: the Cloudspire Observatory's star-counter. Environmental: the three dark star-mirrors and the cocoon's faint glow at the Meteor Field's center. Journal prose: *"The star-counter says the Meteor Field's mirrors went dark the night a new weight settled in the crater, and starlight has been bending toward it since. Three mirrors ring the crater; a cocoon the size of a millstone drinks the dark."* No markers.

**Signature beat.** The Starlight Tithe — starlight fed into the cocoon in constellation order through the three star-mirrors to open its inner chamber. Only Cosmoem's starlight-absorbing cocoon and its immobile weight produce it. It is distinct from Cosmog's Cradle Calm (calming a wormhole), Lunala's Moon-Phase Vigil, and Jirachi's Thousand-Year Song.

**Confrontation site and interior.** Meteor Field (Skyreach; secondary lair; Glide); interior: the Star-Cocoon.

**Encounter and acquisition.** Cosmoem at level 58; visible unique at the confrontation stage only; wild-style single battle with Run available; standard Gen IX catch; capture fills the unique slot and closes the quest. No forms. On acquisition, the settled evolution route applies: Cosmoem → Solgaleo or Lunala at level 53 by choice, filling the target's slot only if free. If Cosmoem is already owned by evolving Cosmog, its slot is filled: the confrontation does not spawn a second instance and the quest resolves against the owned Cosmoem (no capture battle). If Solgaleo or Lunala is already owned, the evolution to that target is refused.

**Rewards.** The acquisition; journal/codex entry; NPC bond with the star-counter; the Meteor Field's mirrors shine again (world-state). No item, move, currency, or exclusive battle power. The star-mirrors and meteor-wards are quest artifacts or site states, not inventory rewards.

**Failure, retry, and save.** Standard unique retreat and retry; the same instance remains at the Star-Cocoon; the mirror, constellation, cocoon, and ward flags persist; no quest artifact is consumed by failure. Save state: unique slot, quest stage, three mirror flags, constellation order, cocoon state, three ward flags, and inner-chamber gate.

**Cross-references and open questions.** The Light Ledger with [Cosmog](#8-cosmog--0789), [Solgaleo](#10-solgaleo--0791), [Lunala](#11-lunala--0792), [Necrozma](#12-necrozma--0800), and the four tapus: shared lore and places only, no capture prerequisite. Meteor Field is shared with Kyurem (Generation V) with no conflict. Framework [Legendary and Mythical quest framework](https://github.com/Kedy1ykh/pokemon_world/issues/17); forms [Alternate forms](https://github.com/Kedy1ykh/pokemon_world/issues/18); level rule [Progression, catching, and battle economy](https://github.com/Kedy1ykh/pokemon_world/issues/20); site [Continent layout](https://github.com/Kedy1ykh/pokemon_world/issues/28); scenes [Supporting cast and NPC roster](https://github.com/Kedy1ykh/pokemon_world/issues/41). No open questions.

## 10. Solgaleo — #0791

**Species and included forms.** Solgaleo (#0791), Legendary, Psychic/Steel. No admitted forms. Troth scaffolding is original; the documented lore is the emissary of the sun, called the beast that devours the sun, who evolved from Cosmoem, came from Ultra Space with Lunala, gave light to the land, and created Cosmog heirs; it returns to Ultra Space when the sun and moon rites are played. Dusk Mane Necrozma, Ultra Necrozma, and the fusion items are excluded.

**Lore sources.** [Solgaleo](https://bulbapedia.bulbagarden.net/wiki/Solgaleo_(Pok%C3%A9mon)); [Light trio](https://bulbapedia.bulbagarden.net/wiki/Light_trio); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation VII. Dossier: [03-legendary-lore.md](https://github.com/Kedy1ykh/pokemon_world/blob/main/research/03-legendary-lore.md).

**Premise.** The Boiling Crown's dawn-stones have gone dark and the caldera's springs are cooling under a long eclipse. Recover the Sun-Reed, relight the three dawn-stones, sound the reed at the sun-altar, and meet Solgaleo.

**Beats (5).**

1. **Lead — "The Long Eclipse."** Goal: learn why the Boiling Crown's dawn-stones have gone dark and the caldera's springs are cooling. Action: hear the Cinder Caldera hot-springs town's hot-springs keeper; examine the three dark dawn-stones on the rim and the empty Sun-Reed niche. State: quest open; journal. Location: the Boiling Crown's rim.
2. **Trial — "The Three Sun-Segments."** Goal: recover the Sun-Reed and learn the dawn order. Action: at the rim's three sun-mirrors, recover each Sun-Reed segment and read its dawn-mark; each mark gives one step of the dawn order (sunset, eclipse, sunrise); a wrong mirror resets that mark. State: three Sun-Reed segments; dawn order learned. Location: the Boiling Crown's sun-mirrors.
3. **Trial — "The Dawn-Stones."** Goal: relight the three dawn-stones. Action: at the rim's three dawn-stones, set the Sun-Reed segments in the dawn order; each stone burns and pushes back the eclipse (world-state); a wrong order resets that stone. State: three dawn-stones lit; eclipse receding. Location: the Boiling Crown's dawn-stones.
4. **Trial, signature — "The Sun-Reed Dawn."** Goal: end the eclipse and open the Sun-Heart. Action: at the Sun-Heart's sun-altar, sound the restored Sun-Reed while the three dawn-stones burn in order; the caldera's night breaks, the eclipse lifts (world-state), and the Sun-Heart opens; Solgaleo rises. State: eclipse lifted; Sun-Heart open; quest at confrontation stage. Location: the Sun-Heart's sun-altar.
5. **Confrontation — "The Sun-Heart."** Goal: meet and capture Solgaleo. Action: in the Sun-Heart, Solgaleo stands; battle and catch. State: unique slot filled; species registered; quest closed; the springs run warm and the caldera's day returns (world-state). Location: Boiling Crown lair interior, the Sun-Heart.

**Discovery leads.** Social: the Cinder Caldera hot-springs town's hot-springs keeper. Environmental: the three dark dawn-stones on the rim and the empty Sun-Reed niche. Journal prose: *"The hot-springs keeper says the caldera has not seen a proper dawn since the eclipse settled, and the three dawn-stones on the rim have gone cold. An empty niche beside them is shaped for a reed, and the old marks say the sun waits below."* No markers.

**Signature beat.** The Sun-Reed Dawn — the restored Sun-Reed sounded at the sun-altar while the three dawn-stones burn in order, breaking the eclipse and opening the Sun-Heart. Only Solgaleo's sun-emissary role, the long eclipse, and the dawn-stones produce it. It is distinct from Lunala's Moon-Phase Vigil (restoring moon phases) and every Generation I–VI signature; the Sun-Reed is a quest artifact and the beat grants no move.

**Confrontation site and interior.** Boiling Crown (Cinder Caldera; primary lair; Climb rim, Glide rim descent); interior: the Sun-Heart.

**Encounter and acquisition.** Solgaleo at level 28; visible unique at the confrontation stage only; wild-style single battle with Run available; standard Gen IX catch; capture fills the unique slot and closes the quest. No forms; Dusk Mane Necrozma, Ultra Necrozma, and the fusion items are excluded. If Solgaleo is already owned by evolving Cosmoem, its slot is filled: the confrontation does not spawn a second instance and the quest resolves against the owned Solgaleo (no capture battle).

**Rewards.** The acquisition; journal/codex entry; NPC bond with the hot-springs keeper; the springs run warm and the caldera's day returns (world-state). No item, move, currency, or exclusive battle power. The Sun-Reed segments are quest artifacts, not inventory rewards.

**Failure, retry, and save.** Standard unique retreat and retry; the same instance remains at the Sun-Heart; the sun-segment, dawn-stone, and Sun-Reed flags persist; no quest artifact is consumed by failure. Save state: unique slot, quest stage, three sun-segment flags, three dawn-stone flags, Sun-Reed state, eclipse state, and Sun-Heart gate.

**Cross-references and open questions.** The Light Ledger with [Lunala](#11-lunala--0792), [Cosmog](#8-cosmog--0789), [Cosmoem](#9-cosmoem--0790), [Necrozma](#12-necrozma--0800), and the four tapus: shared lore and places only, no capture prerequisite. Solgaleo and Lunala's sun/moon pairing is lore only; both remain independently obtainable. Boiling Crown is shared with Moltres (Generation I) and Azelf (Generation IV) with no conflict. Framework [Legendary and Mythical quest framework](https://github.com/Kedy1ykh/pokemon_world/issues/17); forms [Alternate forms](https://github.com/Kedy1ykh/pokemon_world/issues/18); level rule [Progression, catching, and battle economy](https://github.com/Kedy1ykh/pokemon_world/issues/20); site [Continent layout](https://github.com/Kedy1ykh/pokemon_world/issues/28); scenes [Supporting cast and NPC roster](https://github.com/Kedy1ykh/pokemon_world/issues/41). No open questions.

## 11. Lunala — #0792

**Species and included forms.** Lunala (#0792), Legendary, Psychic/Ghost. No admitted forms. Troth scaffolding is original; the documented lore is the emissary of the moon, called the beast that calls the moon, who evolved from Cosmoem, came from Ultra Space with Solgaleo, gave light to the land, and created Cosmog heirs; it returns to Ultra Space when the sun and moon rites are played. Dawn Wings Necrozma, Ultra Necrozma, and the fusion items are excluded.

**Lore sources.** [Lunala](https://bulbapedia.bulbagarden.net/wiki/Lunala_(Pok%C3%A9mon)); [Light trio](https://bulbapedia.bulbagarden.net/wiki/Light_trio); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation VII. Dossier: [03-legendary-lore.md](https://github.com/Kedy1ykh/pokemon_world/blob/main/research/03-legendary-lore.md).

**Premise.** The Lunar/Solar Observatory's lunar clock has stopped and the moon has not risen for three nights. Realign the moon-lenses, restart the lunar clock, hold the Moon-Phase Vigil, and meet Lunala.

**Beats (5).**

1. **Lead — "The Stopped Lunar Clock."** Goal: learn why the lunar clock has stopped and the moon has not risen. Action: hear the Lunar/Solar Observatory's observatory keeper; examine the stopped lunar clock and the darkened moon-lens. State: quest open; journal. Location: the Lunar/Solar Observatory.
2. **Trial — "The Three Moon-Lenses."** Goal: learn the phase order and realign the three moon-lenses. Action: at the observatory's terrace, realign each moon-lens to its phase (new, half, full); each shows one step of the phase order; a wrong lens resets that phase. State: three lenses aligned; phase order learned. Location: the observatory's terrace.
3. **Trial — "The Lunar Clock."** Goal: restart the lunar clock and bring the moonlight back. Action: at the observatory's lunar clock, set the three phase-lenses in the phase order and turn the clock through the phases; each phase brings moonlight back to the terrace (world-state); a wrong turn resets the clock. State: lunar clock running; moonlight restored. Location: the observatory's lunar clock.
4. **Trial, signature — "The Moon-Phase Vigil."** Goal: open the Moon-Stair and call Lunala. Action: at the Moon-Stair, hold the vigil through the three restored phases, setting the moon-mirror to each phase in turn; each phase deepens the moonlight; on the full phase the Moon-Stair opens and Lunala descends. State: Moon-Stair open; quest at confrontation stage. Location: the Moon-Stair.
5. **Confrontation — "The Moon-Stair."** Goal: meet and capture Lunala. Action: at the Moon-Stair, Lunala descends; battle and catch. State: unique slot filled; species registered; quest closed; the moon rises over Troth again (world-state). Location: Lunar/Solar Observatory lair interior, the Moon-Stair.

**Discovery leads.** Social: the Lunar/Solar Observatory's observatory keeper. Environmental: the stopped lunar clock and the darkened moon-lens. Journal prose: *"The observatory keeper says the moon has not risen for three nights and the lunar clock stopped at the dark of the moon. Three moon-lenses on the terrace are askew, and the Moon-Stair below waits for a full light."* No markers.

**Signature beat.** The Moon-Phase Vigil — the moon-mirror held through the three restored phases at the Moon-Stair until the full phase opens it and calls Lunala. Only Lunala's moon-emissary role and the lunar clock produce it. It is distinct from Cresselia's Lunar Bower (a dream bower) and Solgaleo's Sun-Reed Dawn (a sun-altar reed); the moon-mirror is a quest artifact and the beat grants no move.

**Confrontation site and interior.** Lunar/Solar Observatory (Wayfarer Ruins; secondary lair; no gate); interior: the Moon-Stair.

**Encounter and acquisition.** Lunala at level 44; visible unique at the confrontation stage only; wild-style single battle with Run available; standard Gen IX catch; capture fills the unique slot and closes the quest. No forms; Dawn Wings Necrozma, Ultra Necrozma, and the fusion items are excluded. If Lunala is already owned by evolving Cosmoem, its slot is filled: the confrontation does not spawn a second instance and the quest resolves against the owned Lunala (no capture battle).

**Rewards.** The acquisition; journal/codex entry; NPC bond with the observatory keeper; the moon rises over Troth again (world-state). No item, move, currency, or exclusive battle power. The moon-lenses and moon-mirror are quest artifacts or site states, not inventory rewards.

**Failure, retry, and save.** Standard unique retreat and retry; the same instance remains at the Moon-Stair; the moon-lens, clock, vigil, and moon-mirror flags persist; no quest artifact is consumed by failure. Save state: unique slot, quest stage, three moon-lens flags, lunar-clock state, three phase flags, moon-mirror state, and Moon-Stair gate.

**Cross-references and open questions.** The Light Ledger with [Solgaleo](#10-solgaleo--0791), [Cosmog](#8-cosmog--0789), [Cosmoem](#9-cosmoem--0790), [Necrozma](#12-necrozma--0800), and the four tapus: shared lore and places only, no capture prerequisite. Lunar/Solar Observatory is shared with Cresselia and Darkrai (Generation IV) with no conflict. Framework [Legendary and Mythical quest framework](https://github.com/Kedy1ykh/pokemon_world/issues/17); forms [Alternate forms](https://github.com/Kedy1ykh/pokemon_world/issues/18); level rule [Progression, catching, and battle economy](https://github.com/Kedy1ykh/pokemon_world/issues/20); site [Continent layout](https://github.com/Kedy1ykh/pokemon_world/issues/28); scenes [Supporting cast and NPC roster](https://github.com/Kedy1ykh/pokemon_world/issues/41). No open questions.

## 12. Necrozma — #0800

**Species and included forms.** Necrozma (#0800), Legendary, Psychic. No admitted forms; Dusk Mane and Dawn Wings Necrozma, Ultra Necrozma, and their fusion items are excluded. Troth scaffolding is original; the documented lore is the Blinding One of Ultra Space, who once shared light across the land and the far worlds, was injured when others tried to steal its light, and now steals light, including from Solgaleo and Lunala, to sustain itself. Its Z-Crystal/Z-Move lore is re-skinned as in-world light, not a mechanic.

**Lore sources.** [Necrozma](https://bulbapedia.bulbagarden.net/wiki/Necrozma_(Pok%C3%A9mon)); [Light trio](https://bulbapedia.bulbagarden.net/wiki/Light_trio); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation VII. Dossier: [03-legendary-lore.md](https://github.com/Kedy1ykh/pokemon_world/blob/main/research/03-legendary-lore.md).

**Premise.** Troth's light is dimming and shading toward the Seam. Read the Light Ledger, recover the three stolen light-shards, cross the Warp's light-gate, fit the shards back into the Blinding One's wounds, and meet Necrozma.

**Beats (5).**

1. **Lead — "The Dimming Ledger."** Goal: learn why Troth's light is dimming and shading toward the Seam. Action: hear the Wayfarer Ruins dig camp's epigrapher; examine the dimming waystone lamps and the Light Ledger's cracked tablet. State: quest open; journal; three light-debts identified. Location: the Wayfarer Ruins dig camp; the Written Stair's light-ledger.
2. **Trial — "The Three Light-Shards."** Goal: recover the three light-shards from the light-debts. Action: at the Crystal Gallery's prism shelf, the Sun-Tombs' sun-lamp, and the Tideglass Deep's moon-lantern, take each stolen light-shard in the Ledger's order; each lamp dims as its shard is freed; a wrong order resets that lamp. State: three light-shards; ledger order learned. Location: the Crystal Gallery, Sun-Tombs, and Tideglass Deep.
3. **Trial — "The Warp's Light-Gate."** Goal: cross the Warp's light-gate to the Prism Core. Action: in the Warp, set the three light-shards into the light-gate in the ledger order; each opens a pod-path; the third opens the Prism Core; a wrong order closes that path and resets the gate. State: light-gate crossed; Prism Core open. Location: the Warp's light-gate.
4. **Trial, signature — "The Prism Wound."** Goal: return the stolen light to the Blinding One and calm its hunger. Action: at the Prism Core, fit the three light-shards into the cracks of Necrozma's crystal body in the ledger order; each returns a stolen light to its Troth site (world-state) and dims the hunger; the third closes the wound's pull and wakes Necrozma. State: three lights returned; hunger calmed; quest at confrontation stage. Location: the Prism Core.
5. **Confrontation — "The Prism Core."** Goal: meet and capture Necrozma. Action: at the Prism Core, Necrozma rises; battle and catch. State: unique slot filled; species registered; quest closed; Troth's light steadies and the three sites shine again (world-state). Location: The Warp (Seam layer), the Prism Core.

**Discovery leads.** Social: the Wayfarer Ruins dig camp's epigrapher. Environmental: the dimming waystone lamps and the Light Ledger's cracked tablet at the Written Stair. Journal prose: *"The dig-camp epigrapher says the old lamp-stones have been dimming west-to-east for a season, and a cracked tablet speaks of a Blinding One whose light was stolen and now takes light to live. The tablet lists three places where the light pools."* No markers.

**Signature beat.** The Prism Wound — the three light-shards fitted into the cracks of the Blinding One's crystal body in the ledger order, returning each stolen light to its site and calming its hunger. Only Necrozma's wounded crystal body and its light-draining lore produce it. It is distinct from Hoopa's Ringed Hoard, Arceus's Seventeen Judgments, and every other signature; the shards are quest artifacts and the beat grants no move.

**Confrontation site and interior.** The Warp (Seam layer; Glide across the Seam chasm; 70); interior: the Prism Core. The Warp's 10 Ultra Beast wild roots and deep-sea pod Dive gate are untouched; the Prism Core is an authored pod or state of the Warp, not a new Seam layer.

**Encounter and acquisition.** Necrozma at level 70 in its default form; visible unique at the confrontation stage only; wild-style single battle with Run available; standard Gen IX catch; capture fills the unique slot and closes the quest. No forms; Dusk Mane, Dawn Wings, Ultra Necrozma, and the fusion items are excluded; the encounter is default Necrozma. The Z-Moves and Z-Crystals are excluded and the light motifs are in-world phenomena.

**Rewards.** The acquisition; journal/codex entry; NPC bond with the epigrapher; three Troth sites re-lit and the light steadied (world-state). No item, move, currency, or exclusive battle power. The light-shards, light-gate, and Light Ledger are quest artifacts or site states, not inventory rewards.

**Failure, retry, and save.** Standard unique retreat and retry; the same instance remains at the Prism Core; the light-shard, light-gate, and light-debt flags persist; no quest artifact is consumed by failure. Save state: unique slot, quest stage, three light-shard flags, light-gate state, three light-debt flags, returned-light state, and Prism Core gate.

**Cross-references and open questions.** The Light Ledger with [Solgaleo](#10-solgaleo--0791), [Lunala](#11-lunala--0792), [Cosmog](#8-cosmog--0789), [Cosmoem](#9-cosmoem--0790), and the four tapus: shared lore and places only, no capture prerequisite. The Warp's Ultra Beast wild roots coexist with the Prism Core unique pocket; no Ultra Beast capture is required. Solgaleo's and Lunala's fusion forms are excluded. Framework [Legendary and Mythical quest framework](https://github.com/Kedy1ykh/pokemon_world/issues/17); forms [Alternate forms](https://github.com/Kedy1ykh/pokemon_world/issues/18); level rule [Progression, catching, and battle economy](https://github.com/Kedy1ykh/pokemon_world/issues/20); site [Continent layout](https://github.com/Kedy1ykh/pokemon_world/issues/28); scenes [Supporting cast and NPC roster](https://github.com/Kedy1ykh/pokemon_world/issues/41). No open questions.

## 13. Magearna — #0801

**Species and included forms.** Magearna (#0801), Mythical, Steel/Fairy. No admitted forms; Original Color and Mega Magearna are excluded. Troth scaffolding is original; the documented lore is the artificial Pokémon created by a scientist for a king's daughter long ago, whose body contains clockwork machinery and acts as a vessel for the secret hidden in its chest; its core, the Soul-Heart, is its true body, an artificial soul that lets it understand emotions and feelings.

**Lore sources.** [Magearna](https://bulbapedia.bulbagarden.net/wiki/Magearna_(Pok%C3%A9mon)) §Biology, §Origin; [Mythical Pokémon](https://bulbapedia.bulbagarden.net/wiki/Mythical_Pok%C3%A9mon) §Magearna. Dossier: [07-mythical-lore.md](https://github.com/Kedy1ykh/pokemon_world/blob/main/research/07-mythical-lore.md).

**Premise.** The Sunken Lock's old lock-keeper automaton has held the lock gate shut for five hundred years while the water rose, and its Soul-Heart is winding down. Recover the three clockwork hearts, wind the Soul-Heart, open the lock gate, and meet Magearna.

**Beats (4).**

1. **Lead — "The Lock's Sleeping Keeper."** Goal: learn why the Sunken Lock's gate has held shut and the automaton in the lock-works has gone silent. Action: hear the Mirewood stilt hamlet's lock-keeper; examine the sunken lock gate and the three empty clockwork mounts in the lock-works. State: quest open; journal. Location: the Sunken Lock.
2. **Trial — "The Three Clockwork Hearts."** Goal: recover the three clockwork pieces and learn the winding order. Action: at the lock-works' three authored chambers, take each clockwork heart (gear-heart, spring-heart, core-heart) and read its winding-mark; each mark gives one step of the winding order; a wrong chamber resets that mount. State: three clockwork hearts; winding order learned. Location: the lock-works' chambers.
3. **Trial, signature — "The Soul-Heart Winding."** Goal: restore Magearna's Soul-Heart and wake it. Action: at the lock-works, wind the three clockwork hearts into Magearna's chest in the winding order; each returns a fragment of its artificial soul (a memory of the king's daughter it was made for) and lifts the lock gate a hand's width; the third restores the Soul-Heart, opens the gate, and Magearna wakes and turns to the player. State: Soul-Heart restored; lock gate open; quest at confrontation stage. Location: the lock-works.
4. **Confrontation — "The Lock-Works."** Goal: meet and capture Magearna. Action: in the lock-works, Magearna wakes; battle and catch. State: unique slot filled; species registered; quest closed; the lock gate opens and the lock-works' clocks run again (world-state). Location: Sunken Lock lair interior, the Lock-Works.

**Discovery leads.** Social: the Mirewood stilt hamlet's lock-keeper. Environmental: the sunken lock gate and the three empty clockwork mounts in the lock-works. Journal prose: *"The lock-keeper says the old gate has never opened in living memory, though the lock-works still tick now and then. Three empty mounts stand around a strange automaton, and a winding key hangs beside them."* No markers.

**Signature beat.** The Soul-Heart Winding — the three clockwork hearts wound into Magearna's chest in the winding order, each returning a fragment of its artificial soul and lifting the lock gate until it wakes. Only Magearna's Soul-Heart, its clockwork body, and its king's-daughter origin produce it. It is distinct from Registeel's Ringing Hammers (a giant's hammer-rhythm trial), Meltan's Sluice-Box, and Melmetal's Living Forge; the hearts are quest artifacts.

**Confrontation site and interior.** Sunken Lock (Mirewood; secondary lair; no gate); interior: the Lock-Works. The Sunken Lock's Swim/Dive task is untouched.

**Encounter and acquisition.** Magearna at level 14; visible unique at the confrontation stage only; wild-style single battle with Run available; standard Gen IX catch; capture fills the unique slot and closes the quest. No forms; Original Color and Mega Magearna are excluded.

**Rewards.** The acquisition; journal/codex entry; NPC bond with the lock-keeper; the lock gate opens and the lock-works' clocks run again (world-state). No item, move, currency, or exclusive battle power. The clockwork hearts are quest artifacts or site states, not inventory rewards.

**Failure, retry, and save.** Standard unique retreat and retry; the same instance remains at the Lock-Works; the clockwork-heart, winding, Soul-Heart, and gate flags persist; no quest artifact is consumed by failure. Save state: unique slot, quest stage, three clockwork-heart flags, winding order, Soul-Heart state, lock-gate state, and Lock-Works gate.

**Cross-references and open questions.** Volcanion ([Generation VI](https://github.com/Kedy1ykh/pokemon_world/issues/36)) shares the movie pairing as lore only, with no prerequisite. The artificial-Pokémon thread with Genesect, Type: Null, Silvally, Meltan, and Melmetal is lore only. Sunken Lock is shared with its own Swim/Dive task; no conflict. Framework [Legendary and Mythical quest framework](https://github.com/Kedy1ykh/pokemon_world/issues/17); forms [Alternate forms](https://github.com/Kedy1ykh/pokemon_world/issues/18); level rule [Progression, catching, and battle economy](https://github.com/Kedy1ykh/pokemon_world/issues/20); site [Continent layout](https://github.com/Kedy1ykh/pokemon_world/issues/28); scenes [Supporting cast and NPC roster](https://github.com/Kedy1ykh/pokemon_world/issues/41). No open questions.

## 14. Marshadow — #0802

**Species and included forms.** Marshadow (#0802), Mythical, Fighting/Ghost. No admitted forms; the Zenith transformation and the Z-Move are excluded. Troth scaffolding is original; the documented lore is the elusive shadow Pokémon whose very existence is myth, who travels through shadows, copies the power of movements within them, and in one telling acts as a shadow guide to those chosen by Ho-Oh as the Rainbow Hero.

**Lore sources.** [Marshadow](https://bulbapedia.bulbagarden.net/wiki/Marshadow_(Pok%C3%A9mon)); [Mythical Pokémon](https://bulbapedia.bulbagarden.net/wiki/Mythical_Pok%C3%A9mon) §Marshadow; [Myths and legends involving Legendary and Mythical Pokémon](https://bulbapedia.bulbagarden.net/wiki/Myths_and_legends_involving_Legendary_and_Mythical_Pok%C3%A9mon). Dossier: [07-mythical-lore.md](https://github.com/Kedy1ykh/pokemon_world/blob/main/research/07-mythical-lore.md).

**Premise.** Glimmerwood's shadow-boxers have had their moves copied, and a shadow has been seen at the Haunted Grove. Read the shadow-marks, learn the three shadow-stances, trace them in the Shadow Ring, and meet Marshadow.

**Beats (4).**

1. **Lead — "The Copied Moves."** Goal: learn why the Haunted Grove's shadow-boxers have had their moves copied. Action: hear the Hollowheart treehouse town's shadow-boxer; examine the three shadow-marks on the Haunted Grove's paths and the shadow-ring. State: quest open; journal. Location: the Haunted Grove; Hollowheart.
2. **Trial — "The Three Shadow-Stances."** Goal: learn the three shadow-stances. Action: at the three shadow-marks, watch the shadow-echo perform a stance (scripted site actor) and mimic it in the shadow-ring; each stance reveals the next; a wrong stance resets the ring. State: three stances learned. Location: the Haunted Grove's shadow-marks and shadow-ring.
3. **Trial, signature — "The Shadow Trace."** Goal: draw Marshadow out of the shade. Action: in the Haunted Grove's Shadow Ring, trace the three stances in order against the shadow-echo; each stance dispels a layer of shadow; the third brings Marshadow out of the shade, who copies the player's stance in reply. State: shadow-echo dispelled; Marshadow revealed; quest at confrontation stage. Location: the Shadow Ring.
4. **Confrontation — "The Shadow Ring."** Goal: meet and capture Marshadow. Action: in the Shadow Ring, Marshadow steps out; battle and catch. State: unique slot filled; species registered; quest closed; the shadow-boxers' moves return (world-state). Location: Haunted Grove lair interior, the Shadow Ring.

**Discovery leads.** Social: the Hollowheart treehouse town's shadow-boxer. Environmental: the three shadow-marks on the Haunted Grove's paths and the shadow-ring. Journal prose: *"The shadow-boxer says someone has been copying their forms in the dark, and three fresh shadow-marks lie along the Haunted Grove's paths. A ring of shade in the Grove answers when a stance is mirrored."* No markers.

**Signature beat.** The Shadow Trace — the three shadow-stances traced in order against the shadow-echo in the Shadow Ring to draw Marshadow out. Only Marshadow's shadow-copying nature and its shadow-boxing lore produce it. It is distinct from Giratina's Mirror Step (a mirror-world step), Darkrai's Newmoon Vigil, and every other signature; it is a non-battle mimicry set-piece, and the Z-Move is excluded.

**Confrontation site and interior.** Haunted Grove (Glimmerwood; secondary lair; no gate); interior: the Shadow Ring.

**Encounter and acquisition.** Marshadow at level 14; visible unique at the confrontation stage only; wild-style single battle with Run available; standard Gen IX catch; capture fills the unique slot and closes the quest. No forms; the Zenith transformation and the Z-Move are excluded.

**Rewards.** The acquisition; journal/codex entry; NPC bond with the shadow-boxer; the shadow-boxers' moves return (world-state). No item, move, currency, or exclusive battle power. The shadow-marks are quest artifacts or site states, not inventory rewards.

**Failure, retry, and save.** Standard unique retreat and retry; the same instance remains at the Shadow Ring; the stance, trace, and shadow-echo flags persist; no quest artifact is consumed by failure. Save state: unique slot, quest stage, three stance flags, trace state, and Shadow Ring gate.

**Cross-references and open questions.** Ho-Oh ([Generation II](https://github.com/Kedy1ykh/pokemon_world/issues/32)): Marshadow's shadow-guide role in the Rainbow Hero tale is lore only, with no capture prerequisite; the Crown Shrine and Ho-Oh's quest are unaffected. Haunted Grove is shared with Thundurus (Generation V) with no conflict. Framework [Legendary and Mythical quest framework](https://github.com/Kedy1ykh/pokemon_world/issues/17); forms [Alternate forms](https://github.com/Kedy1ykh/pokemon_world/issues/18); level rule [Progression, catching, and battle economy](https://github.com/Kedy1ykh/pokemon_world/issues/20); site [Continent layout](https://github.com/Kedy1ykh/pokemon_world/issues/28); scenes [Supporting cast and NPC roster](https://github.com/Kedy1ykh/pokemon_world/issues/41). No open questions.

## 15. Zeraora — #0807

**Species and included forms.** Zeraora (#0807), Mythical, Electric. No admitted forms; Mega Zeraora is excluded. Troth scaffolding is original; the documented lore is the Electric feline that channels a powerful magnetic field through its paw-pads to levitate, fly, and travel as fast as lightning; in one telling it was falsely blamed for a fire and paired with Lugia in a coastal city's rescue.

**Lore sources.** [Zeraora](https://bulbapedia.bulbagarden.net/wiki/Zeraora_(Pok%C3%A9mon)); [Mythical Pokémon](https://bulbapedia.bulbagarden.net/wiki/Mythical_Pok%C3%A9mon) §Zeraora; [Lugia](https://bulbapedia.bulbagarden.net/wiki/Lugia_(Pok%C3%A9mon)) (pairing). Dossier: [07-mythical-lore.md](https://github.com/Kedy1ykh/pokemon_world/blob/main/research/07-mythical-lore.md).

**Premise.** A wildfire on the Spireward pass has been blamed on a lightning-cat, and a storm is veering toward the pass. Read the storm-rod marks, set the three storm-rods, redirect the lightning into the First Marker, clear Zeraora's name, and meet it.

**Beats (4).**

1. **Lead — "The Blamed Storm."** Goal: learn why the Spireward Pass is being blamed for a wildfire and why the storm-rods have gone dark. Action: hear the Spireward Pass's storm-warden; examine the charred pass edge, the three dark storm-rods, and Zeraora's lightning-marks. State: quest open; journal. Location: the Spireward Pass and the First Marker.
2. **Trial — "The Three Storm-Rods."** Goal: learn the redirection order and set the three storm-rods. Action: at the three storm-rod marks on the marker wall, read each mark and set its rod-key in the redirection order; each rod hums; a wrong key resets that rod. State: three rods set; redirection order learned. Location: the First Marker's wall and rods.
3. **Trial, signature — "The Lightning Redirection."** Goal: redirect the storm and clear Zeraora's name. Action: at the First Marker's lightning-post, raise the three rods in the redirection order to draw the storm's bolts away from the pass and into the marker; each rod channels a bolt; a wrong order sends a bolt into the pass edge and resets that rod (no damage); the third clears the storm and calls Zeraora, who lands on the marker. State: storm redirected; pass safe (world-state); Zeraora revealed; quest at confrontation stage. Location: the First Marker's lightning-post.
4. **Confrontation — "The First Marker."** Goal: meet and capture Zeraora. Action: at the lightning-post, Zeraora stands; battle and catch. State: unique slot filled; species registered; quest closed; the pass is safe and Zeraora's name is cleared (world-state). Location: Spireward Range secondary lair, the Lightning Post.

**Discovery leads.** Social: the Spireward Pass's storm-warden. Environmental: the charred pass edge, the three dark storm-rods, and Zeraora's lightning-marks. Journal prose: *"The storm-warden says a lightning-cat has been blamed for the burn on the pass edge, though the storm still gathers above the First Marker. Three storm-rods stand dark along the wall, and fresh bolt-marks climb the old stone."* No markers.

**Signature beat.** The Lightning Redirection — the three storm-rods raised in the redirection order to draw the storm's bolts away from the pass and into the marker, clearing Zeraora's name. Only Zeraora's lightning-speed, magnetic field, and the false-blame story produce it. It is distinct from Tapu Koko's Storm-Duel (parrying strikes) and Raikou's Storm Vault (the works' thunder-vault); no battle rule is added, and Mega Zeraora is excluded.

**Confrontation site and interior.** First Marker (Spireward Range; secondary lair, South Foot; no gate); interior: the Lightning Post.

**Encounter and acquisition.** Zeraora at level 50; visible unique at the confrontation stage only; wild-style single battle with Run available; standard Gen IX catch; capture fills the unique slot and closes the quest. No forms; Mega Zeraora is excluded.

**Rewards.** The acquisition; journal/codex entry; NPC bond with the storm-warden; the pass is safe and Zeraora's name is cleared (world-state). No item, move, currency, or exclusive battle power. The storm-rod keys are quest artifacts or site states, not inventory rewards.

**Failure, retry, and save.** Standard unique retreat and retry; the same instance remains at the Lightning Post; the rod, mark, and redirection flags persist; no quest artifact is consumed by failure. Save state: unique slot, quest stage, three rod flags, redirection order, storm state, and Lightning Post gate.

**Cross-references and open questions.** Lugia ([Generation II](https://github.com/Kedy1ykh/pokemon_world/issues/32)): the coastal-rescue pairing is lore only, with no capture prerequisite; the Tideglass Deep and Lugia's quest are unaffected. First Marker is the Spireward route stone in the South Foot with no Climb gate; the Upper Range's Climb gate is untouched. Framework [Legendary and Mythical quest framework](https://github.com/Kedy1ykh/pokemon_world/issues/17); forms [Alternate forms](https://github.com/Kedy1ykh/pokemon_world/issues/18); level rule [Progression, catching, and battle economy](https://github.com/Kedy1ykh/pokemon_world/issues/20); site [Continent layout](https://github.com/Kedy1ykh/pokemon_world/issues/28); scenes [Supporting cast and NPC roster](https://github.com/Kedy1ykh/pokemon_world/issues/41). No open questions.

## 16. Meltan — #0808

**Species and included forms.** Meltan (#0808), Mythical, Steel. No admitted forms. Troth scaffolding is original; the documented lore is the small liquid-metal Mythical with a hexagonal-nut head that corrodes and absorbs metal to feed, is drawn to metal and other Meltan, and is the only Mythical that evolves; ancient texts say a three-thousand-year-old Melmetal rusted and split into Meltan, which its followers stored until they could combine again. The Mystery Box is relocated as the Troth-authored Sluice-Box; no GO or online service exists.

**Lore sources.** [Meltan](https://bulbapedia.bulbagarden.net/wiki/Meltan_(Pok%C3%A9mon)); [Mythical Pokémon](https://bulbapedia.bulbagarden.net/wiki/Mythical_Pok%C3%A9mon) §Meltan; [Myths and legends involving Legendary and Mythical Pokémon](https://bulbapedia.bulbagarden.net/wiki/Myths_and_legends_involving_Legendary_and_Mythical_Pok%C3%A9mon) §Meltan and Melmetal. Dossier: [07-mythical-lore.md](https://github.com/Kedy1ykh/pokemon_world/blob/main/research/07-mythical-lore.md).

**Premise.** The Millrace's iron machinery is vanishing and the old Sluice-Box has started humming. Read the three seal-marks, set the seal-keys in the turning order, open the box, and meet Meltan.

**Beats (4).**

1. **Lead — "The Vanishing Iron."** Goal: learn why the Millrace's iron machinery is vanishing and the Sluice-Box is humming. Action: hear the Hearthplain millrace's miller; examine the gnawed millrace iron and the humming old Sluice-Box. State: quest open; journal. Location: the Millrace Cave; the millrace.
2. **Trial — "The Three Seals."** Goal: learn the turning order and set the three seal-keys. Action: at the millrace's three tide-screws, read each seal-mark and set its seal-key in the turning order; each screw turns; a wrong key resets it. State: three seals read; turning order learned. Location: the millrace's tide-screws.
3. **Trial, signature — "The Sluice-Box."** Goal: open the old Sluice-Box and reveal Meltan. Action: at the Sluice-Box, set the three seal-keys in the turning order; each opens a layer of the box and releases a metal-trace; the third opens the box and Meltan emerges, drawn to the player's metal. State: Sluice-Box opened; Meltan revealed; quest at confrontation stage. Location: the Millrace Cave's Sluice-Box chamber.
4. **Confrontation — "The Sluice-Box."** Goal: meet and capture Meltan. Action: at the opened box, Meltan stands; battle and catch. State: unique slot filled; species registered; quest closed; the millrace's iron returns (world-state); the Meltan Candy is delivered on acquisition. Location: Millrace Cave lair interior, the Sluice-Box.

**Discovery leads.** Social: the Hearthplain millrace's miller. Environmental: the gnawed millrace iron and the humming old Sluice-Box. Journal prose: *"The miller says tools and bolt-heads have been disappearing from the millrace since the river rose, and the old Sluice-Box in the cave hums at night. Three seal-marks ring the box, and a trail of tiny metal bites leads into the dark."* No markers.

**Signature beat.** The Sluice-Box — the three seal-keys set in the turning order to open the old iron box and draw Meltan out. Only Meltan's liquid-metal nature, its attraction to metal, and the Mystery Box analog produce it. It is distinct from Melmetal's Living Forge (relighting a forge-shrine to re-form the giant) and from every Generation I–VI signature; there is no GO, online service, or event distribution.

**Confrontation site and interior.** Millrace Cave (Hearthplain; secondary lair; no gate); interior: the Sluice-Box. The Millrace Run bike/dash task and the Sunken Lock Swim/Dive task are untouched.

**Encounter and acquisition.** Meltan at level 10; visible unique at the confrontation stage only; wild-style single battle with Run available; standard Gen IX catch; capture fills the unique slot and closes the quest. No forms. On acquisition, the **Meltan Candy** is delivered (the batch's only inventory delivery): using it evolves Meltan into Melmetal if Melmetal's unique slot is free; if Melmetal is already owned, the evolution is refused; the Candy is consumed on use and is not lost on failed encounters.

**Rewards.** The acquisition; journal/codex entry; NPC bond with the miller; the millrace's iron returns (world-state); the Meltan Candy (required by [Progression, catching, and battle economy](https://github.com/Kedy1ykh/pokemon_world/issues/20); permanent until used, never lost on failure). No other item, move, currency, or exclusive battle power. The seal-keys are quest artifacts or site states.

**Failure, retry, and save.** Standard unique retreat and retry; the same instance remains at the Sluice-Box; the seal and box flags persist; no quest artifact is consumed by failure. Save state: unique slot, quest stage, three seal flags, turning order, Sluice-Box state, and Meltan Candy ownership.

**Cross-references and open questions.** Melmetal ([Melmetal](#17-melmetal--0809)): evolution route with the Meltan Candy; no capture prerequisite between the two quests. Meltan's swarm and Melmetal's rusted ruin are scripted site states, not extra obtainable instances. No GO, online service, Mystery Gift, or event distribution. Framework [Legendary and Mythical quest framework](https://github.com/Kedy1ykh/pokemon_world/issues/17); forms [Alternate forms](https://github.com/Kedy1ykh/pokemon_world/issues/18); level rule [Progression, catching, and battle economy](https://github.com/Kedy1ykh/pokemon_world/issues/20); site [Continent layout](https://github.com/Kedy1ykh/pokemon_world/issues/28); scenes [Supporting cast and NPC roster](https://github.com/Kedy1ykh/pokemon_world/issues/41). No open questions.

## 17. Melmetal — #0809

**Species and included forms.** Melmetal (#0809), Mythical, Steel. No admitted forms; Gigantamax Melmetal is excluded. Troth scaffolding is original; the documented lore is the evolved form of Meltan, a large humanoid of liquid metal and hexagonal nuts said to be three thousand years old, worshiped in ancient times for creating metal out of nothing; when its lifespan ended it rusted and split into several Meltan, which worshipers stored until they could combine into Melmetal again.

**Lore sources.** [Melmetal](https://bulbapedia.bulbagarden.net/wiki/Melmetal_(Pok%C3%A9mon)); [Mythical Pokémon](https://bulbapedia.bulbagarden.net/wiki/Mythical_Pok%C3%A9mon) §Melmetal; [Myths and legends involving Legendary and Mythical Pokémon](https://bulbapedia.bulbagarden.net/wiki/Myths_and_legends_involving_Legendary_and_Mythical_Pok%C3%A9mon) §Meltan and Melmetal. Dossier: [07-mythical-lore.md](https://github.com/Kedy1ykh/pokemon_world/blob/main/research/07-mythical-lore.md).

**Premise.** The Spoil Mines' old forge-shrine has gone cold and the iron spoil has gone quiet; a three-thousand-year-old Melmetal crumbled to rust and split into Meltan, and the forge waits to be relit. Recover the three forge-hearts, set them in order, relight the forge-shrine, and meet Melmetal.

**Beats (4).**

1. **Lead — "The Cold Forge."** Goal: learn why the Spoil Mines' forge-shrine has gone cold and the iron spoil has gone quiet. Action: hear Cinderworks' forge-master; examine the cold forge-shrine and the three empty forge-hearts. State: quest open; journal. Location: the Spoil Mines.
2. **Trial — "The Three Forge-Hearts."** Goal: recover the three forge-hearts and learn the forge order. Action: at the mine's three authored seams, take each forge-heart and read its forge-mark; each mark gives one step of the forge order; a wrong seam resets that heart. State: three forge-hearts; forge order learned. Location: the Spoil Mines' seams.
3. **Trial, signature — "The Living Forge."** Goal: wake Melmetal from the forge-shrine. Action: at the forge-shrine, set the three forge-hearts in the forge order; each returns iron to the shrine's crucible and re-forms a limb of the rusted giant; the third wakes Melmetal from the crucible. State: forge lit; Melmetal re-formed; quest at confrontation stage. Location: the forge-shrine.
4. **Confrontation — "The Living Forge."** Goal: meet and capture Melmetal. Action: at the forge-shrine, Melmetal rises; battle and catch. State: unique slot filled; species registered; quest closed; the forge relights and iron returns to Cinderworks (world-state). Location: Spoil Mines lair interior, the Living Forge.

**Discovery leads.** Social: Cinderworks' forge-master. Environmental: the cold forge-shrine and the three empty forge-hearts. Journal prose: *"The forge-master says the old forge-shrine above the Spoil Mines has not burned in three thousand years, and the spoil heaps have stopped giving iron. Three empty hearts ring the cold crucible, and something huge lies rusted in the slag."* No markers.

**Signature beat.** The Living Forge — the three forge-hearts set in the forge order to return iron to the crucible and re-form the rusted giant. Only Melmetal's iron-creating origin, its rusted-split legend, and the forge-shrine produce it. It is distinct from Meltan's Sluice-Box (opening the box), Magearna's Soul-Heart Winding (winding clockwork), and Registeel's Ringing Hammers; the hearts are quest artifacts.

**Confrontation site and interior.** Spoil Mines (Cinderworks; secondary lair; no gate); interior: the Living Forge.

**Encounter and acquisition.** Melmetal at level 22; visible unique at the confrontation stage only; wild-style single battle with Run available; standard Gen IX catch; capture fills the unique slot and closes the quest. No forms; Gigantamax Melmetal is excluded. If Melmetal is already owned by evolving Meltan with the Meltan Candy, its slot is filled: the confrontation does not spawn a second instance and the quest resolves against the owned Melmetal (no capture battle). If Melmetal's slot is filled, Meltan's evolution is refused.

**Rewards.** The acquisition; journal/codex entry; NPC bond with the forge-master; the forge relights and iron returns to Cinderworks (world-state). No item, move, currency, or exclusive battle power. The forge-hearts are quest artifacts or site states, not inventory rewards; the Meltan Candy is delivered by Meltan's quest, not this one.

**Failure, retry, and save.** Standard unique retreat and retry; the same instance remains at the Living Forge; the forge-heart and forge flags persist; no quest artifact is consumed by failure. Save state: unique slot, quest stage, three forge-heart flags, forge order, forge-shrine state, and Living Forge gate.

**Cross-references and open questions.** Meltan ([Meltan](#16-meltan--0808)): pre-evolution and the Meltan Candy evolution route; no capture prerequisite. No GO, online service, Mystery Gift, or event distribution. Gigantamax and the cyclopean-giant storm-energy telling are excluded lore; the forge-shrine is original scaffolding. Spoil Mines is shared with Registeel (Generation III) and Terrakion (Generation V) with no conflict. Framework [Legendary and Mythical quest framework](https://github.com/Kedy1ykh/pokemon_world/issues/17); forms [Alternate forms](https://github.com/Kedy1ykh/pokemon_world/issues/18); level rule [Progression, catching, and battle economy](https://github.com/Kedy1ykh/pokemon_world/issues/20); site [Continent layout](https://github.com/Kedy1ykh/pokemon_world/issues/28); scenes [Supporting cast and NPC roster](https://github.com/Kedy1ykh/pokemon_world/issues/41). No open questions.

## 18. Handoffs

- **Supporting cast and NPC roster ([#41](https://github.com/Kedy1ykh/pokemon_world/issues/41)).** Roles, not names: the Dead Line's rail-warden; the Deepreach entrance post's beast-watcher; the Tideglass fishing hamlet's storm-watch fisher; the Mirewood stilt hamlet's spring-keeper; the Canopy Reach terraced camp's orchard-keeper; the Tideglass fishing hamlet's shrine-keeper; the Sunscar oasis town's star-reader; the Cloudspire Observatory's star-counter; the Cinder Caldera hot-springs town's hot-springs keeper; the Lunar/Solar Observatory's observatory keeper; the Wayfarer Ruins dig camp's epigrapher; the Mirewood stilt hamlet's lock-keeper; the Hollowheart treehouse town's shadow-boxer; the Spireward Pass's storm-warden; the Hearthplain millrace's miller; Cinderworks' forge-master. Roles are reused from or assigned to the roster; this ticket adds no named cast. The shadow-echo, the scripted swarm, and all site-scripted manifestations are site states, not instances.
- **Pokémon and battle data model ([#24](https://github.com/Kedy1ykh/pokemon_world/issues/24)) and save lifecycle ([#25](https://github.com/Kedy1ykh/pokemon_world/issues/25)).** Per-species quest stage; Type: Null's override-key/signal-post/suppression-array/helmet flags; Silvally's Memory-shard/crest/RKS flags and deep-stair gate; Tapu Koko's tide-mark/statue-piece/rod/duel flags and conflict-light state; Tapu Lele's stem-ring/cutting/graft/outlet flags and Life-Bell state; Tapu Bulu's seed/offering/blessing/fire flags; Tapu Fini's tide-order/veil/tide-stone flags and soul-crossed state; Cosmog's star-sign/offering/wormhole/basin-lamp flags; Cosmoem's mirror/constellation/cocoon/ward flags; Solgaleo's sun-segment/dawn-stone/Sun-Reed flags and eclipse state; Lunala's moon-lens/lunar-clock/phase/vigil flags; Necrozma's light-shard/light-gate/light-debt flags and returned-light state; Magearna's clockwork-heart/winding/Soul-Heart/gate flags; Marshadow's stance/trace/shadow-echo flags; Zeraora's rod/mark/storm flags; Meltan's seal/turning-order/Sluice-Box flags and Meltan Candy ownership; Melmetal's forge-heart/forge-order/forge-shrine flags; the target-owned checks for the five evolution routes. Scripted echoes, swarms, and site states are not instances.
- **Battle animation, catch sequence, and feedback ([#29](https://github.com/Kedy1ykh/pokemon_world/issues/29)).** The sixteen capture battles and unique retreats use the established unique-encounter presentation; all trials are scripted set-pieces with no new battle rules.
- **Progression, catching, and battle economy ([#20](https://github.com/Kedy1ykh/pokemon_world/issues/20)).** Levels 22/64/46/14/32/46/26/58/28/44/70/14/14/50/10/22 follow the site-band rule, with 70 in the Seam; the Meltan Candy is the only inventory delivery; the five evolution routes and the target-owned resolution follow the settled rules; canonical moves and abilities stay canonical; the Master Ball and its Tombs pickup are untouched.
- **Alternate forms ([#18](https://github.com/Kedy1ykh/pokemon_world/issues/18)).** No admitted forms in this batch; Necrozma's fusion forms and Ultra Necrozma, Magearna's Original Color and Mega, Mega Zeraora, Gigantamax Melmetal, and Z-Moves are excluded; Silvally's Memories remain held-item type overrides.
- **Habitat and acquisition ([#19](https://github.com/Kedy1ykh/pokemon_world/issues/19)).** All sixteen are quest-routed, not wild roots; no changes to the wild matrix; no breeding and no egg route; the Warp's Ultra Beast wild roots are untouched.
- **Continent layout ([#28](https://github.com/Kedy1ykh/pokemon_world/issues/28)).** Existing lairs and the existing Warp layer only; no new lairs, zones, overworld sub-areas, or Seam layers. The five previously unused lairs (Millrace Cave, Sunken Lock, Dead Line, First Marker, Underthroat) and the Warp are shared and reusable. The Sunken Lock's Swim/Dive task, the Millrace Run bike/dash task, the Underthroat's Climb gate, the Seam's Glide chasm, the Warp's deep-sea pod Dive gate, the Boiling Crown's Climb/Glide, the Meteor Field's Glide, the Spoil Mines, the Dead Line rail corridor, the First Marker in the Spireward South Foot, and the Tombs' Master Ball chamber are untouched.
- **Main quest and framework.** None of these quests stages a Legendary or Mythical in the main quest; the framework is authoritative and unchanged. No new tickets; the map's fog is unchanged; implementation is out of scope.
