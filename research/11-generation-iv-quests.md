# 11 — Generation IV Legendary and Mythical quest designs

**Ticket:** [Generation IV Legendary and Mythical quest designs](https://github.com/Kedy1ykh/pokemon_world/issues/34) · **Status:** resolved 2026-12-20

This note records the fourteen Generation IV quest designs accepted in the ticket. It is a design artifact, not implementation.

Inputs: [Legendary and Mythical quest framework](https://github.com/Kedy1ykh/pokemon_world/issues/17), [Legendary Pokémon lore dossier](https://github.com/Kedy1ykh/pokemon_world/issues/4), [Mythical Pokémon lore dossier](https://github.com/Kedy1ykh/pokemon_world/issues/8), [Continent geography, biomes, and region-inspired zones](https://github.com/Kedy1ykh/pokemon_world/issues/14), [Continent layout, route graph, and point-of-interest list](https://github.com/Kedy1ykh/pokemon_world/issues/28), [Alternate forms: acquisition, battle behavior, and Pokédex treatment](https://github.com/Kedy1ykh/pokemon_world/issues/18), [Progression, catching, and battle economy](https://github.com/Kedy1ykh/pokemon_world/issues/20), and the Generation I–III resolutions.

## 1. Batch decisions

### Sites and levels

| Species | Confrontation site | Level | Interior | Signature beat |
|---|---|---:|---|---|
| Uxie | Ice Caves (Frostveil Highlands; secondary lair; no gate) | 36 | The Remembering Pool | The Forbidden Index |
| Mesprit | Bog Sinkhole (Mirewood Basin; secondary lair; no gate) | 14 | The Feeling Pool | The Roaming Heart |
| Azelf | Boiling Crown (Cinder Caldera; primary lair; Climb rim, Glide descent) | 28 | The Lake of Will | The Three Refusals |
| Dialga | The Rift (Seam layer; Glide across the Seam chasm) | 70 | The Hourglass | The Repeating Noon |
| Palkia | The Rift (Seam layer; Glide across the Seam chasm) | 70 | The Torn Ribbon | The Folded Districts |
| Heatran | Ash Shrine (Cinder Caldera; secondary lair; no gate) | 28 | The Boiling Heart | The Magma Tide |
| Regigigas | Snowbound Ruins (Frostveil Highlands; secondary lair; no gate) | 36 | The Kneeling Hall | The Seven-Eyed Pattern |
| Giratina | The Inverse (Seam layer; Glide across the Seam chasm) | 70 | The Reverse Side | The Mirror Step |
| Cresselia | Lunar/Solar Observatory (Wayfarer Ruins; secondary lair; no gate) | 44 | The Fullmoon Bower | The Lunar Bower |
| Phione | Island Shrines (Tideglass Archipelago; secondary lair; Swim/Dive whole-zone gate) | 46 | The Warm-Current Hollow | The Sea's Legend |
| Manaphy | Tideglass Deep (Tideglass Archipelago; primary lair; Swim/Dive zone, Dive deep water) | 46 | The Sea Crown | The Sea Crown |
| Darkrai | Lunar/Solar Observatory (Wayfarer Ruins; secondary lair; no gate) | 44 | The Newmoon Room | The Newmoon Vigil |
| Shaymin | Moss Shrines (Glimmerwood; secondary lair; no gate) | 14 | The Gratitude Garden | The Gratitude Bloom |
| Arceus | Written Stair (Wayfarer Ruins; primary lair; no gate) | 44 | The Hall of Origin | The Seventeen Judgments |

The only cross-batch shared sites are Ice Caves (Regice), Boiling Crown (Moltres), the Rift (Deoxys), Island Shrines (Mew), and Tideglass Deep (Lugia). Cresselia and Darkrai share the Lunar/Solar Observatory within this batch. The Inverse was unused by Generations I–III. No new lairs, zones, overworld sub-areas, or Seam layers are added; every interior named below is an authored room or state of an existing site.

### Acquisition and retry

Every species except Manaphy uses the standard unique encounter: visible only at the confrontation stage, a wild-style single battle with Run available, the standard Gen IX catch, and capture fills the species' unique slot and closes the quest. After player defeat, fleeing, or knocking out the unique, the same instance remains and the site is immediately re-enterable, with no cooldown. Manaphy uses an authored hatch (Section 11); it fills the same unique slot and has no capture roll.

All quest artifacts and trial state persist through failed encounters; none is consumed by failure. Quest artifacts are not inventory rewards and are not counted in the economy. The only inventory items delivered by these quests are the four admitted form-change items in Section 1.4. The Manaphy Egg is consumed only by its successful hatch.

### Scope and forms

- **Included forms.** Dialga Origin via Adamant Crystal; Palkia Origin via Lustrous Globe; Giratina Origin via Griseous Core; Shaymin Sky via Gracidea. The four items are delivered on acquisition, are permanent and never consumed, and switch the owned instance freely outside battle from the summary menu. The form's variant flag registers the first time that form is obtained. The encounter itself starts in the default form (Dialga, Palkia, Giratina Altered, Shaymin Land).
- **No other forms.** Arceus has no admitted forms. Its 17 Plates are held-item type overrides with no form record or variant flag, and the Arceus quest neither requires nor delivers them. Uxie, Mesprit, Azelf, Heatran, Regigigas, Cresselia, Phione, Manaphy, and Darkrai have no admitted forms.
- **No new inventory items.** The Magma Stone, mirror-shard, moon-thread, newmoon card, Gracidea bud, giant maker-tokens, Sea's Legend tablets and offerings, and all dream, loop, mirror, and pattern props are quest artifacts or site states, not rewards. No new currency, TMs, moves, or economy; the Master Ball and its Tombs pickup are untouched, and no capture here requires it.
- **No new named cast.** Each entry uses roles only; names and reuse belong to [Supporting cast and NPC roster](https://github.com/Kedy1ykh/pokemon_world/issues/41).
- **No main-quest staging.** None of these quests stages a Legendary or Mythical in the main quest, and none requires the main quest or the league.

### The First Egg

The seven headline-arc quests — Uxie, Mesprit, Azelf, Dialga, Palkia, Giratina, and Arceus — share **The First Egg**, the Wayfarers' creation testament at the Written Stair. Its six inscribed stanzas name the three breaths (time, space, antimatter) and the three voices (knowledge, emotion, will); its last line is the Unwritten Type. Each of the six named species' quest records its stanza in the journal as lore; Arceus's quest reads the six public inscriptions at the Written Stair and stands on the Unwritten Type. The frame is cast and lore only: no quest checks another species' completion, no capture is a prerequisite, no stanza flag gates another quest, and the six stanzas Arceus reads are public site inscriptions, not other quests' flags. The frame echoes the unfinished bargain without advancing or resolving a main-quest chapter.

### Signature claims

The fourteen signature beats in this batch are The Forbidden Index, The Roaming Heart, The Three Refusals, The Repeating Noon, The Folded Districts, The Magma Tide, The Seven-Eyed Pattern, The Mirror Step, The Lunar Bower, The Sea's Legend, The Sea Crown, The Newmoon Vigil, The Gratitude Bloom, and The Seventeen Judgments. None reuses a Generation I–III signature.

## 2. Uxie — #0480

**Species and included forms.** Uxie (#0480), Legendary, Psychic. No admitted forms. Troth scaffolding is original; the canon Being of Knowledge, its creation by Arceus with Mesprit and Azelf, its sleep beneath Lake Acuity with eyes closed, the memory-erasure effect of seeing its eyes, its spirit leaving its body, and its role in calming Dialga and Palkia are documented.

**Lore sources.** [Uxie](https://bulbapedia.bulbagarden.net/wiki/Uxie_(Pok%C3%A9mon)); [Lake guardians](https://bulbapedia.bulbagarden.net/wiki/Lake_guardians); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation IV. Dossier: [03-legendary-lore.md](https://github.com/Kedy1ykh/pokemon_world/blob/main/research/03-legendary-lore.md).

**Premise.** The frozen lake in the Ice Caves has begun returning other people's memories: travelers leave with lives that are not theirs, while Frostveil's ice-fishing town is losing its own history. Uxie sleeps beneath the ice, and its locked reading-rooms hold the only index to the stolen memories. Answer three forbidden pages, trade back what was taken, and open the Remembering Pool.

**Beats (5).**

1. **Lead — "The Borrowed Memories."** Goal: learn why the Ice Caves are returning foreign memories. Action: hear the Frostveil ice-fishing town's memory-keeper; examine the rack of memory-crystals at the Ice Caves' frosted antechamber and its three empty hooks; take a blank memory-tag (quest artifact). State: quest open; journal; three hooks identified. Location: Frostveil ice-fishing town; Ice Caves antechamber.
2. **Trial — "The Three Forbidden Pages."** Goal: answer the three pages and recover the stolen memories. Action: in the Ice Caves' reading-rooms, three forbidden pages name three villagers' lost memories; answer each page's riddle about knowledge and adaptation; each answer restores one villager's memory and hangs a filled memory-tag on a hook. State: three page flags; three memories restored. Location: Ice Caves reading-rooms.
3. **Trial, signature — "The Forbidden Index."** Goal: find the Remembering Pool. Action: read the three tags back to the frozen lake in the order the page margins show; each reading returns a memory to its owner and takes a small memory from the player (one journal line is greyed until the Index is solved; nothing is permanently lost). The third reading clears the ice and reveals the Remembering Pool; the player's memory returns. A wrong order resets the reading, not the quest. State: Index solved; Remembering Pool revealed. Location: Ice Caves' frozen lake.
4. **Trial — "The Closed Eyes."** Goal: open the pool's inner door without looking at Uxie. Action: the door has three eye-niches; the player places the three memory-tags while keeping their own eyes closed (the view narrows to a band, and the player follows the sound of each niche). Opening the eyes resets the tags to the last niche and returns the player to the pool's edge with no damage. State: three eye-niche flags; lair open; quest at confrontation stage. Location: the Remembering Pool.
5. **Confrontation — "The Remembering Pool."** Goal: meet and capture Uxie. Action: enter the pool; Uxie rises with its eyes still closed; battle and catch. State: unique slot filled; species registered; quest closed; the lake settles and the town's memories return (world-state). Location: Ice Caves lair interior, the Remembering Pool.

**Discovery leads.** Social: the Frostveil ice-fishing town's memory-keeper. Environmental: the memory-crystal rack and its three empty hooks at the Ice Caves' antechamber. Journal prose: *"The memory-keeper says travelers have been leaving the Ice Caves with names that are not theirs, and the town's own stories are thinning. Three memory-crystals hang on a rack at the cave mouth, and three hooks stand empty."* No markers.

**Signature beat.** The Forbidden Index — the three forbidden pages, the memory-trade, and the read-back into the lake. Only Uxie's knowledge, memory-erasure, and closed-eye lore produces it. It is distinct from Mewtwo's Creators' Echo: Uxie's trial is a memory exchange at a frozen lake, not a sealed laboratory of illusions.

**Confrontation site and interior.** Ice Caves (Frostveil Highlands; secondary lair; no gate); interior: the Remembering Pool.

**Encounter and acquisition.** Uxie at level 36; visible unique at the confrontation stage only; wild-style single battle with Run available; standard Gen IX catch; capture fills the unique slot and closes the quest. No forms.

**Rewards.** The acquisition; journal/codex entry; the knowledge stanza of the First Egg recorded in the journal (lore); NPC bond with the memory-keeper; the frozen lake settles and the town's memories return (world-state). No item, move, currency, or exclusive battle power. The memory-tags are site objects, not inventory.

**Failure, retry, and save.** Standard unique retreat and retry; the same instance remains at the Remembering Pool; the page, Index, and eye-niche flags persist; no quest artifact is consumed by failure. Save state: unique slot, quest stage, three page flags, three restored-memory flags, Index flag, three eye-niche flags, and lair gate.

**Cross-references and open questions.** Lake guardians thread with [Mesprit](#3-mesprit--0481) and [Azelf](#4-azelf--0482): lore only, no capture prerequisite. The First Egg and [Arceus](#15-arceus--0493): lore only. Framework [Legendary and Mythical quest framework](https://github.com/Kedy1ykh/pokemon_world/issues/17); forms [Alternate forms](https://github.com/Kedy1ykh/pokemon_world/issues/18); level rule [Progression, catching, and battle economy](https://github.com/Kedy1ykh/pokemon_world/issues/20); site [Continent layout](https://github.com/Kedy1ykh/pokemon_world/issues/28); scenes [Supporting cast and NPC roster](https://github.com/Kedy1ykh/pokemon_world/issues/41). No open questions.

## 3. Mesprit — #0481

**Species and included forms.** Mesprit (#0481), Legendary, Psychic. No admitted forms. Troth scaffolding is original; the canon Being of Emotion, its creation by Arceus, its teaching of sorrow, pain, and joy, the emotion-draining touch, its playful roaming, and its tie to the Red Chain are documented.

**Lore sources.** [Mesprit](https://bulbapedia.bulbagarden.net/wiki/Mesprit_(Pok%C3%A9mon)); [Lake guardians](https://bulbapedia.bulbagarden.net/wiki/Lake_guardians); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation IV. Dossier: [03-legendary-lore.md](https://github.com/Kedy1ykh/pokemon_world/blob/main/research/03-legendary-lore.md).

**Premise.** The fen around the Bog Sinkhole has gone numb: the stilt hamlet's people cannot feel joy, grief, or pain, and Mesprit has left its lake to roam Mirewood. Follow the roaming presence through three feeling-sites, restore the three feelings, and open the Feeling Pool.

**Beats (5).**

1. **Lead — "The Flat Fen."** Goal: learn why the fen has gone numb. Action: hear the Mirewood stilt hamlet's fen-warden; examine the three dried feeling-bowls at the Bog Sinkhole rim and the empty seat where Mesprit slept; quest open; journal. Location: Mirewood stilt hamlet; Bog Sinkhole rim.
2. **Trial — "The Three Feelings."** Goal: restore joy, sorrow, and pain. Action: follow Mesprit's shimmering trace to three Mirewood sites — the stilt hamlet (joy), the Sunken Lock's old ford (sorrow), and the Bog Sinkhole's reed-bed (pain). At each, help one person through a short authored act (return a kept festival ribbon, listen to a grief, share the weight of a loss); each act fills a feeling-bowl. The trace is a scripted presence, not the unique instance; Mesprit never battles and never stays. State: three feeling flags; three bowls filled. Location: stilt hamlet, Sunken Lock, Bog Sinkhole.
3. **Trial, signature — "The Roaming Heart."** Goal: follow Mesprit's trace into the sinkhole without catching it. Action: the three filled bowls light a path into the bog; Mesprit's scripted trace flits ahead and away (not the unique instance). The player must walk the lit path, not chase the trace directly: stepping off the path dims the nearest bowl and returns the player to the last marker, with no damage. At the sinkhole's heart, the path opens the Feeling Pool. State: path walked; Feeling Pool revealed; quest at confrontation stage. Location: Bog Sinkhole.
4. **Trial — "The Heart's Door."** Goal: open the pool's door without keeping a feeling. Action: set the three feeling-bowls in the door's three locks in the order the reeds show. The pool's voice offers to let the player keep one feeling forever; taking it empties the bowl and resets that lock. Refuse and set all three. State: three lock flags; lair open. Location: the Feeling Pool.
5. **Confrontation — "The Feeling Pool."** Goal: meet and capture Mesprit. Action: enter the pool; Mesprit appears; battle and catch. State: unique slot filled; species registered; quest closed; the fen feels again (world-state). Location: Bog Sinkhole lair interior, the Feeling Pool.

**Discovery leads.** Social: the Mirewood stilt hamlet's fen-warden. Environmental: the three dried feeling-bowls and Mesprit's empty seat at the Bog Sinkhole rim. Journal prose: *"The fen-warden says the hamlet has stopped feeling the rains, and Mesprit has not slept at the sinkhole since. Three feeling-bowls sit dry on the rim, and the reeds point into the bog."* No markers.

**Signature beat.** The Roaming Heart — the three feeling-restorations and the follow-the-lit-path walk while Mesprit's scripted trace roams ahead. Only Mesprit's roaming, emotion-teaching, and emotion-draining lore produces it. It is distinct from Mew's Mirage Census: Mesprit's trial is a moving trace and emotional restoration, not a mirage census or shrine repair.

**Confrontation site and interior.** Bog Sinkhole (Mirewood Basin; secondary lair; no gate); interior: the Feeling Pool.

**Encounter and acquisition.** Mesprit at level 14; visible unique at the confrontation stage only; wild-style single battle with Run available; standard Gen IX catch; capture fills the unique slot and closes the quest. No forms.

**Rewards.** The acquisition; journal/codex entry; the emotion stanza of the First Egg recorded in the journal (lore); NPC bond with the fen-warden; the fen feels again and the stilt hamlet's moods return (world-state). No item, move, currency, or exclusive battle power. The feeling-bowls remain site objects.

**Failure, retry, and save.** Standard unique retreat and retry; the same instance remains at the Feeling Pool; the feeling, path, and lock flags persist; no quest artifact is consumed by failure. Save state: unique slot, quest stage, three feeling flags, three bowl flags, path-walked flag, three lock flags, and lair gate.

**Cross-references and open questions.** Lake guardians thread with [Uxie](#2-uxie--0480) and [Azelf](#4-azelf--0482): lore only, no capture prerequisite. The First Egg and [Arceus](#15-arceus--0493): lore only. Darkrai's nightmares are a thematic counterpart only; no prerequisite. Framework [Legendary and Mythical quest framework](https://github.com/Kedy1ykh/pokemon_world/issues/17); forms [Alternate forms](https://github.com/Kedy1ykh/pokemon_world/issues/18); level rule [Progression, catching, and battle economy](https://github.com/Kedy1ykh/pokemon_world/issues/20); site [Continent layout](https://github.com/Kedy1ykh/pokemon_world/issues/28); scenes [Supporting cast and NPC roster](https://github.com/Kedy1ykh/pokemon_world/issues/41). No open questions.

## 4. Azelf — #0482

**Species and included forms.** Azelf (#0482), Legendary, Psychic. No admitted forms. Troth scaffolding is original; the canon Being of Willpower, its creation by Arceus, its gift of determination, its control of will, its sleep at Lake Valor, and the loss of will that follows harming it are documented.

**Lore sources.** [Azelf](https://bulbapedia.bulbagarden.net/wiki/Azelf_(Pok%C3%A9mon)); [Lake guardians](https://bulbapedia.bulbagarden.net/wiki/Lake_guardians); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation IV. Dossier: [03-legendary-lore.md](https://github.com/Kedy1ykh/pokemon_world/blob/main/research/03-legendary-lore.md).

**Premise.** The Boiling Crown's crater lake has gone still and the hot-springs town's workers have lost their resolve. A voice at the crater's three gates offers an easier path to anyone who will give up the trial. Pass three refusals, cross the still lake without help, and open the Lake of Will.

**Beats (5).**

1. **Lead — "The Unwilling Crater."** Goal: learn why the crater lake is still and the workers listless. Action: hear the Cinder Caldera hot-springs town's keeper; examine the three refusal stones at the crater rim and the still lake below; quest open; journal. Location: Cinder Caldera hot-springs town; Boiling Crown rim.
2. **Trial — "The First Refusal."** Goal: pass the first gate. Action: at the first rim gate, a voice offers to calm the caldera's heat if the player turns back; refuse with explicit confirmation; the gate opens. Accepting the offer ends the attempt but does not close the quest; the gate can be retried. State: first refusal flag. Location: Boiling Crown rim.
3. **Trial, signature — "The Three Refusals."** Goal: pass all three gates. Action: the three gates offer progressively easier paths — a rope that skips the climb, a shortcut that skips the lake, and a carry that skips the trial. Refuse each; each refusal locks that shortcut and opens the next gate; the third opens the Lake of Will. State: three refusal flags; lake open; quest at confrontation stage. Location: Boiling Crown's three gates.
4. **Trial — "The Still Lake."** Goal: cross the crater lake without accepting help. Action: the lake's stepping-stones appear only while the player stands on the previous stone; the voice offers to hold each stone in place, but accepting resets the crossing. Step through the three stones unaided to reach the lair. State: three crossing flags; lair open. Location: Boiling Crown crater lake.
5. **Confrontation — "The Lake of Will."** Goal: meet and capture Azelf. Action: enter the lake's lair interior; Azelf appears; battle and catch. State: unique slot filled; species registered; quest closed; the crater workers regain their resolve (world-state). Location: Boiling Crown lair interior, the Lake of Will.

**Discovery leads.** Social: the Cinder Caldera hot-springs town's keeper. Environmental: the three refusal stones and the motionless crater lake at the Boiling Crown. Journal prose: *"The hot-springs keeper says the crater lake has not stirred since the workers lost heart, and a voice at the rim offers to make the climb easy. Three refusal stones stand at the rim; the old mark says the lake answers only a will that does not ask to be carried."* No markers.

**Signature beat.** The Three Refusals — the three gates and their explicit refusals, each locking an easier path. Only Azelf's willpower, refusal, and Lake Valor lore produces it. It is distinct from Deoxys's Four Faces: Azelf's trial is refusal at three gates, not four form tests.

**Confrontation site and interior.** Boiling Crown (Cinder Caldera; primary lair; Climb-gated rim and Glide-gated rim descent); interior: the Lake of Will.

**Encounter and acquisition.** Azelf at level 28; visible unique at the confrontation stage only; wild-style single battle with Run available; standard Gen IX catch; capture fills the unique slot and closes the quest. No forms.

**Rewards.** The acquisition; journal/codex entry; the will stanza of the First Egg recorded in the journal (lore); NPC bond with the hot-springs keeper; the crater workers regain their resolve and the lake stirs (world-state). No item, move, currency, or exclusive battle power.

**Failure, retry, and save.** Standard unique retreat and retry; the same instance remains at the Lake of Will; the refusal and crossing flags persist; no quest artifact is consumed by failure. Save state: unique slot, quest stage, three refusal flags, three crossing flags, and lair gate.

**Cross-references and open questions.** Lake guardians thread with [Uxie](#2-uxie--0480) and [Mesprit](#3-mesprit--0481): lore only, no capture prerequisite. The First Egg and [Arceus](#15-arceus--0493): lore only. Framework [Legendary and Mythical quest framework](https://github.com/Kedy1ykh/pokemon_world/issues/17); forms [Alternate forms](https://github.com/Kedy1ykh/pokemon_world/issues/18); level rule [Progression, catching, and battle economy](https://github.com/Kedy1ykh/pokemon_world/issues/20); site [Continent layout](https://github.com/Kedy1ykh/pokemon_world/issues/28); scenes [Supporting cast and NPC roster](https://github.com/Kedy1ykh/pokemon_world/issues/41). No open questions.

## 5. Dialga — #0483

**Species and included forms.** Dialga (#0483), Legendary, Steel/Dragon. Default form; Origin Forme via the Adamant Crystal is admitted and delivered by this quest. The form shares the one instance; Origin's variant flag registers on first obtain. Troth scaffolding is original; the canon Pokémon of time, creation by Arceus, retreat into its own dimension, and the Diamond Clan worship are documented.

**Lore sources.** [Dialga](https://bulbapedia.bulbagarden.net/wiki/Dialga_(Pok%C3%A9mon)); [Pokémon of myth](https://bulbapedia.bulbagarden.net/wiki/Pok%C3%A9mon_of_myth); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation IV. Dossier: [03-legendary-lore.md](https://github.com/Kedy1ykh/pokemon_world/blob/main/research/03-legendary-lore.md).

**Premise.** The Rift has caught the Wayfarer Ruins in a repeating noon: the same bell, the same shadow, the same failed attempt. The Hourglass at the Rift's heart is stuck. Break the loop by carrying one changed action through its three repetitions, set the first second, and open the Hourglass.

**Beats (5).**

1. **Lead — "The Same Noon."** Goal: learn why noon repeats at the Wayfarer Ruins. Action: hear the Wayfarer Ruins dig-camp epigrapher; examine the frozen noon-shadow on the Written Stair and the stopped sun-dial; read the hour-stone's inscription. State: quest open; journal. Location: Wayfarer Ruins dig camp; Written Stair.
2. **Trial — "The Three Changing Marks."** Goal: find the three things that change each loop. Action: in the Rift's entry chamber, observe a water drop, a bell tone, and the shadow's edge; each changes slightly per loop. Mark their order on the hour-stone; a wrong order resets the observation. State: three mark flags. Location: the Rift's entry chamber.
3. **Trial, signature — "The Repeating Noon."** Goal: break the loop. Action: live the same short loop three times, carrying one changed action forward each time — move the bell rope, catch the water drop at the hour-stone, and step into the shadow's edge on the beat. Each loop must follow the mark order; skipping a step resets the noon. The third loop opens the Hourglass. State: three loop flags; Hourglass open; quest at confrontation stage. Location: the Rift's noon chamber and the Hourglass approach.
4. **Trial — "The First Second."** Goal: set the Hourglass's three hands. Action: at the stopped Hourglass, set the hands to the three marks in reverse order; the sand falls and the inner door opens. State: three hand flags; lair open. Location: the Hourglass.
5. **Confrontation — "The Hourglass."** Goal: meet and capture Dialga. Action: enter the Hourglass; Dialga appears; battle and catch. State: unique slot filled; species registered; quest closed; the noon loop breaks and time resumes in the Wayfarer Ruins (world-state). Location: the Rift's Hourglass.

**Discovery leads.** Social: the Wayfarer Ruins dig-camp epigrapher. Environmental: the frozen noon-shadow on the Written Stair and the stopped sun-dial. Journal prose: *"The epigrapher says noon has repeated at the Written Stair since the Rift opened, and every attempt to mark the time ends at the same shadow. The sun-dial has stopped; the hour-stone reads: three marks change, one second remains."* No markers.

**Signature beat.** The Repeating Noon — the three-loop sequence in which one changed action persists across each loop. Only Dialga's time-flow, own-dimension, and first-second lore produces it. It is distinct from Celebi's Threefold Grove: this is a repeating noon loop with carried actions, not a past/present/future restoration.

**Confrontation site and interior.** The Rift (Seam layer; Deepreach; level rule 70; approach: Glide across the Seam chasm); interior: the Hourglass. The Rift's 20 Paradox wild roots coexist; the Hourglass is a unique pocket of the existing layer, not a new layer, zone, or sub-area.

**Encounter and acquisition.** Dialga at level 70 in default form; visible unique at the confrontation stage only; wild-style single battle with Run available; standard Gen IX catch; capture fills the unique slot and closes the quest. On acquisition the Adamant Crystal is delivered; the player may switch to Origin Forme freely outside battle from the summary menu; Origin registers its variant flag on first obtain.

**Rewards.** The acquisition; journal/codex entry; the time stanza of the First Egg recorded in the journal (lore); NPC bond with the dig-camp epigrapher; the Adamant Crystal (required by [Alternate forms](https://github.com/Kedy1ykh/pokemon_world/issues/18); permanent and never consumed); the noon loop breaks and the Written Stair's time resumes (world-state). No other item, move, currency, or exclusive power.

**Failure, retry, and save.** Standard unique retreat and retry; the same instance remains at the Hourglass; the mark, loop, and hand flags persist; no quest artifact is consumed by failure. Save state: unique slot, quest stage, three mark flags, three loop flags, three hand flags, Hourglass gate, Dialga's current form and Origin variant flag, and Adamant Crystal ownership.

**Cross-references and open questions.** Pokémon of myth with [Palkia](#6-palkia--0484) and [Giratina](#9-giratina--0487): lore only, no capture prerequisite. The First Egg and [Arceus](#15-arceus--0493): lore only. The Rift is shared with Generation III's Deoxys and with Palkia; no conflict. Framework [Legendary and Mythical quest framework](https://github.com/Kedy1ykh/pokemon_world/issues/17); forms [Alternate forms](https://github.com/Kedy1ykh/pokemon_world/issues/18); level rule [Progression, catching, and battle economy](https://github.com/Kedy1ykh/pokemon_world/issues/20); site [Continent layout](https://github.com/Kedy1ykh/pokemon_world/issues/28); scenes [Supporting cast and NPC roster](https://github.com/Kedy1ykh/pokemon_world/issues/41). No open questions.

## 6. Palkia — #0484

**Species and included forms.** Palkia (#0484), Legendary, Water/Dragon. Default form; Origin Forme via the Lustrous Globe is admitted and delivered by this quest. The form shares the one instance; Origin's variant flag registers on first obtain. Troth scaffolding is original; the canon Pokémon of space, creation by Arceus, torn own dimension, and Pearl Clan worship are documented.

**Lore sources.** [Palkia](https://bulbapedia.bulbagarden.net/wiki/Palkia_(Pok%C3%A9mon)); [Pokémon of myth](https://bulbapedia.bulbagarden.net/wiki/Pok%C3%A9mon_of_myth); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation IV. Dossier: [03-legendary-lore.md](https://github.com/Kedy1ykh/pokemon_world/blob/main/research/03-legendary-lore.md).

**Premise.** Three pieces of the Rift's borrowed architecture have folded into one another — a Harborline street, a Written Stair step, and a Cinderworks rail — and the Rift's geometry is tearing. Reunite the three pieces by aligning their thresholds, walk the straightened seam, and open the Torn Ribbon.

**Beats (5).**

1. **Lead — "The Wrong-Street."** Goal: learn why three distant places meet in the Rift. Action: hear the Wayfarer Ruins dig-camp epigrapher; examine the folded threshold at the Rift's entry and the three mismatched fragments; quest open; journal. Location: Wayfarer Ruins dig camp; the Rift's entry.
2. **Trial — "The Three Fold-Points."** Goal: find the three thresholds. Action: in the Rift's folded quarter, find the three seams — a Harborline street corner, a Written Stair step, and a Cinderworks rail tie. Each seam has a hinge that can be turned; read each hinge's correct orientation from the way its shadows fall. State: three hinge flags. Location: the Rift's folded quarter.
3. **Trial, signature — "The Folded Districts."** Goal: reunite the three pieces. Action: at each hinge, turn the threshold so the three pieces' edges meet; the pieces shift and lock. When all three are aligned, the folded quarter unfolds into a single straight path to the Torn Ribbon. A wrong alignment slides that piece away and resets its hinge. State: three fold flags; path unfolded; quest at confrontation stage. Location: the Rift's folded quarter.
4. **Trial — "The Straight Way."** Goal: walk the unfolded path without being folded back. Action: the path has three seaming thresholds that close behind the player; step through each at the right moment as the Rift's geometry shifts. If caught, the player returns to the last seam with no damage. State: three seam flags; Torn Ribbon door open. Location: the unfolded path.
5. **Confrontation — "The Torn Ribbon."** Goal: meet and capture Palkia. Action: enter the Torn Ribbon; Palkia appears; battle and catch. State: unique slot filled; species registered; quest closed; the folded pieces return to their places and the Rift's geometry settles (world-state). Location: the Rift's Torn Ribbon.

**Discovery leads.** Social: the Wayfarer Ruins dig-camp epigrapher. Environmental: the folded threshold at the Rift's entry and the three mismatched street, stair, and rail fragments. Journal prose: *"The epigrapher says a Harborline corner, a Written Stair step, and a Cinderworks rail have been meeting in the Rift since the chasm opened. The threshold at the entrance is folded wrong; each piece's shadow points to its missing edge."* No markers.

**Signature beat.** The Folded Districts — the three-piece threshold alignment that unfolds a path through the Rift. Only Palkia's space, own-dimension, and torn-ribbon lore produces it. It is distinct from Rayquaza's Sky Watch (mirror and wind-vanes) and Dialga's Repeating Noon (time loop): this is spatial folding, not weather or time.

**Confrontation site and interior.** The Rift (Seam layer; Deepreach; level rule 70; approach: Glide across the Seam chasm); interior: the Torn Ribbon. The Rift's 20 Paradox wild roots coexist; the Torn Ribbon is a unique pocket of the existing layer, not a new layer, zone, or sub-area.

**Encounter and acquisition.** Palkia at level 70 in default form; visible unique at the confrontation stage only; wild-style single battle with Run available; standard Gen IX catch; capture fills the unique slot and closes the quest. On acquisition the Lustrous Globe is delivered; the player may switch to Origin Forme freely outside battle from the summary menu; Origin registers its variant flag on first obtain.

**Rewards.** The acquisition; journal/codex entry; the space stanza of the First Egg recorded in the journal (lore); NPC bond with the dig-camp epigrapher; the Lustrous Globe (required by [Alternate forms](https://github.com/Kedy1ykh/pokemon_world/issues/18); permanent and never consumed); the folded pieces return to their places and the Rift's geometry settles (world-state). No other item, move, currency, or exclusive power.

**Failure, retry, and save.** Standard unique retreat and retry; the same instance remains at the Torn Ribbon; the hinge, fold, and seam flags persist; no quest artifact is consumed by failure. Save state: unique slot, quest stage, three hinge flags, three fold flags, three seam flags, Torn Ribbon gate, Palkia's current form and Origin variant flag, and Lustrous Globe ownership.

**Cross-references and open questions.** Pokémon of myth with [Dialga](#5-dialga--0483) and [Giratina](#9-giratina--0487): lore only, no capture prerequisite. The First Egg and [Arceus](#15-arceus--0493): lore only. The Rift is shared with Generation III's Deoxys and with Dialga; no conflict. Framework [Legendary and Mythical quest framework](https://github.com/Kedy1ykh/pokemon_world/issues/17); forms [Alternate forms](https://github.com/Kedy1ykh/pokemon_world/issues/18); level rule [Progression, catching, and battle economy](https://github.com/Kedy1ykh/pokemon_world/issues/20); site [Continent layout](https://github.com/Kedy1ykh/pokemon_world/issues/28); scenes [Supporting cast and NPC roster](https://github.com/Kedy1ykh/pokemon_world/issues/41). No open questions.

## 7. Heatran — #0485

**Species and included forms.** Heatran (#0485), Legendary, Fire/Steel. No admitted forms; Mega Heatran is excluded. Troth scaffolding is original; the documented lore is the embodiment of the planet's boiling core, birth from magma beneath volcanoes, the Magma Stone's control or seal, the rampage and crater eruption without it, and the thin-lore flag.

**Lore sources.** [Heatran](https://bulbapedia.bulbagarden.net/wiki/Heatran_(Pok%C3%A9mon)); [Magma Stone](https://bulbapedia.bulbagarden.net/wiki/Magma_Stone); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation IV. Dossier: [03-legendary-lore.md](https://github.com/Kedy1ykh/pokemon_world/blob/main/research/03-legendary-lore.md).

**Premise.** The Ash Shrine's old vents are backing up: the caldera's lava is rising toward the hot-springs town, and the Magma Stone that held the flow has slipped into the shrine's lower chamber. Route the magma through three sluice-stones to cool a walkable crust, return the Magma Stone to the vent-core, and wake the fire at the heart.

**Beats (4).**

1. **Lead — "The Rising Ash."** Goal: learn why the lava is rising. Action: hear the Cinder Caldera hot-springs town's keeper; examine the three jammed sluice-stones at the Ash Shrine mouth and the empty Magma Stone socket; quest open; journal. Location: Cinder Caldera hot-springs town; Ash Shrine mouth.
2. **Trial, signature — "The Magma Tide."** Goal: route the lava and reach the Magma Stone. Action: open the three sluice-stones in the order the lava pulse shows; each opens one channel and closes another, lowering the magma in the next passage and raising it in the one after; cross the cooled crust between pulses; the third sluice reveals the Magma Stone. A wrong order resets the sluices with no damage. State: three sluice flags; path cooled; Magma Stone revealed. Location: Ash Shrine's lava channels.
3. **Trial — "The Stone Returned."** Goal: return the Magma Stone to the vent-core. Action: carry the stone to the vent-core's socket and seat it; the eruption subsides, the lower vent opens, and Heatran's heat is drawn down into the core. The stone stays in the socket. State: stone-seated flag; lair open; quest at confrontation stage. Location: Ash Shrine's vent-core.
4. **Confrontation — "The Boiling Heart."** Goal: meet and capture Heatran. Action: enter the lair's lower vent; Heatran rises; battle and catch. State: unique slot filled; species registered; quest closed; the caldera's flow stabilizes and the hot springs return (world-state). Location: Ash Shrine lair interior, the Boiling Heart.

**Discovery leads.** Social: the Cinder Caldera hot-springs town's keeper. Environmental: the three jammed sluice-stones and the empty Magma Stone socket at the Ash Shrine mouth. Journal prose: *"The hot-springs keeper says the Ash Shrine's vents are backing up and the springs are cooling at the edges. The Magma Stone is gone from its socket, and the three sluice-stones at the shrine mouth are jammed shut."* No markers.

**Signature beat.** The Magma Tide — the three-sluice flow routing and cooled-crust crossing. Only Heatran's magma-core, volcano, and Magma Stone lore produces it. It is distinct from Kyogre's Pressure Gate (three pressure vents) and Moltres's Borrowed Ember (an ember carry): this is routing a lava flow, not equalizing pressure or carrying fire.

**Confrontation site and interior.** Ash Shrine (Cinder Caldera; secondary lair; no gate); interior: the Boiling Heart.

**Encounter and acquisition.** Heatran at level 28; visible unique at the confrontation stage only; wild-style single battle with Run available; standard Gen IX catch; capture fills the unique slot and closes the quest. No forms.

**Rewards.** The acquisition; journal/codex entry; NPC bond with the hot-springs keeper; the caldera's flow stabilizes and the hot springs return (world-state). No item, move, currency, or exclusive battle power. The Magma Stone remains in the vent-core as a site object, not an inventory reward.

**Failure, retry, and save.** Standard unique retreat and retry; the same instance remains at the Boiling Heart; the sluice, cooled-path, and stone-seated flags persist; the Magma Stone is not consumed by failure. Save state: unique slot, quest stage, three sluice flags, cooled-path flag, stone-seated flag, and lair gate.

**Cross-references and open questions.** No group or headline arc; Heatran is a standalone volcano guardian. Moltres's Boiling Crown is a different site and quest; Groudon's fault and Entei's thermal lore are lore only, with no capture prerequisite. Framework [Legendary and Mythical quest framework](https://github.com/Kedy1ykh/pokemon_world/issues/17); forms [Alternate forms](https://github.com/Kedy1ykh/pokemon_world/issues/18); level rule [Progression, catching, and battle economy](https://github.com/Kedy1ykh/pokemon_world/issues/20); site [Continent layout](https://github.com/Kedy1ykh/pokemon_world/issues/28); scenes [Supporting cast and NPC roster](https://github.com/Kedy1ykh/pokemon_world/issues/41). No open questions.

## 8. Regigigas — #0486

**Species and included forms.** Regigigas (#0486), Legendary, Normal. No admitted forms. Troth scaffolding is original; the documented lore is the master of the legendary giants, their making from rock, ice, magma, electric energy, and crystallized dragon energy, the continent-pulling ropes, the ancient seal, the seven braille-like eyes, the moss on its back, and Slow Start.

**Lore sources.** [Regigigas](https://bulbapedia.bulbagarden.net/wiki/Regigigas_(Pok%C3%A9mon)); [Legendary giants](https://bulbapedia.bulbagarden.net/wiki/Legendary_giants); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation IV. Dossier: [03-legendary-lore.md](https://github.com/Kedy1ykh/pokemon_world/blob/main/research/03-legendary-lore.md).

**Premise.** The Giant Testament's Maker stanza has been found, but the titan will not wake: its seven eyes have gone dark and its slow heart has stopped. At Snowbound Ruins, light the seven eye-lamps, echo the titan's seven-eye pattern while Slow Start sets the beat, and rouse the Maker.

**Beats (4).**

1. **Lead — "The Maker's Stanza."** Goal: learn why the Maker will not wake. Action: hear the Wayfarer Ruins dig-camp epigrapher; read the Maker stanza in the Testament Chamber; the epigrapher identifies the seven-eye seal at Snowbound Ruins. State: quest open; journal; Maker stanza read; Snowbound Ruins identified. Location: Wayfarer Ruins dig camp, Testament Chamber.
2. **Trial — "The Seven Sleepers."** Goal: light the seven eye-lamps. Action: at Snowbound Ruins, seven eye-shaped lamps ring the chamber; find the three giant maker-tokens (stone, ice, iron) in the ruin's side niches and set them in the three base sockets; each token wakes one pair of lamps plus the center lamp. State: three token flags; seven eye-lamp flags. Location: Snowbound Ruins.
3. **Trial, signature — "The Seven-Eyed Pattern."** Goal: echo the titan's pattern and wake its heart. Action: the seven eye-lamps blink a growing pattern; the player echoes it on the seven floor plates. Slow Start sets the beat: the lamps blink slowly and the player must step in time; rushing or stepping off-beat resets the pattern to its first length. The pattern grows from three to seven steps; completing the seventh beat wakes the titan's heart and opens the lair. State: pattern-completed flag; heart awake; lair open; quest at confrontation stage. Location: Snowbound Ruins' pattern chamber.
4. **Confrontation — "The Kneeling Hall."** Goal: meet and capture Regigigas. Action: enter the lair; Regigigas rises from its kneeling posture; battle and catch. State: unique slot filled; species registered; quest closed; the titan's heart warms the ruin and the Maker stanza completes (world-state). Location: Snowbound Ruins lair interior, the Kneeling Hall.

**Discovery leads.** Social: the Wayfarer Ruins dig-camp epigrapher. Environmental: the Maker stanza in the Testament Chamber and the dark seven-eye seal at Snowbound Ruins. Journal prose: *"The epigrapher says the Giant Testament's Maker stanza is complete, but the titan's seven eyes are dark. The stanza points to a seven-eye seal in the Snowbound Ruins; Slow Start is not a curse here, but a heartbeat."* No markers.

**Signature beat.** The Seven-Eyed Pattern — the growing seven-eye pattern echoed on seven floor plates, with Slow Start setting the tempo. Only Regigigas's seven eyes, ancient seal, and Slow Start lore produces it. It is distinct from Registeel's Ringing Hammers (three hammer-plates) and Regirock's Stonewrought Body (borrowed tomb stones): this is a timed pattern echo, not a forge rhythm or stone assembly.

**Confrontation site and interior.** Snowbound Ruins (Frostveil Highlands; secondary lair; no gate); interior: the Kneeling Hall.

**Encounter and acquisition.** Regigigas at level 36; visible unique at the confrontation stage only; wild-style single battle with Run available; standard Gen IX catch; capture fills the unique slot and closes the quest. Slow Start is its canonical ability. No forms.

**Rewards.** The acquisition; journal/codex entry; NPC bond with the dig-camp epigrapher; the Maker stanza completes and Snowbound Ruins' heart warms (world-state). No item, move, currency, or exclusive battle power. The maker-tokens remain site objects.

**Failure, retry, and save.** Standard unique retreat and retry; the same instance remains at the Kneeling Hall; the Maker-stanza, token, eye-lamp, and pattern flags persist; no quest artifact is consumed by failure. Save state: unique slot, quest stage, Maker-stanza flag, three token flags, seven eye-lamp flags, pattern-completed flag, and lair gate.

**Cross-references and open questions.** Giant Testament frame: the Maker stanza is inherited from [Generation III Legendary and Mythical quest designs](https://github.com/Kedy1ykh/pokemon_world/issues/33), and the later giant workings remain with [Generation VIII](https://github.com/Kedy1ykh/pokemon_world/issues/38). Regirock, Regice, and Registeel (Generation III) and Regieleki and Regidrago (Generation VIII) are lore only; there is no capture prerequisite and no required stop at any giant shrine. Framework [Legendary and Mythical quest framework](https://github.com/Kedy1ykh/pokemon_world/issues/17); forms [Alternate forms](https://github.com/Kedy1ykh/pokemon_world/issues/18); level rule [Progression, catching, and battle economy](https://github.com/Kedy1ykh/pokemon_world/issues/20); site [Continent layout](https://github.com/Kedy1ykh/pokemon_world/issues/28); scenes [Supporting cast and NPC roster](https://github.com/Kedy1ykh/pokemon_world/issues/41). No open questions.

## 9. Giratina — #0487

**Species and included forms.** Giratina (#0487), Legendary, Ghost/Dragon. Default Altered Forme; Origin Forme via the Griseous Core is admitted and delivered by this quest. The form shares the one instance; Origin's variant flag registers on first obtain. Troth scaffolding is original; the documented lore is the Pokémon of antimatter, creation by Arceus, banishment to the Distortion World, watching the real world from the reverse side, repairing the Reverse World, and the old grudge.

**Lore sources.** [Giratina](https://bulbapedia.bulbagarden.net/wiki/Giratina_(Pok%C3%A9mon)); [Pokémon of myth](https://bulbapedia.bulbagarden.net/wiki/Pok%C3%A9mon_of_myth); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation IV. Dossier: [03-legendary-lore.md](https://github.com/Kedy1ykh/pokemon_world/blob/main/research/03-legendary-lore.md).

**Premise.** The Inverse's reflection of the Written Stair has cracked, and the cracks are bleeding into the real stair: reflections move before their walkers, and the Brass Spire's ruined shadow has reappeared upside down. Walk the mirrored stair with reversed movement, repair the three cracks, and open the Reverse Side.

**Beats (5).**

1. **Lead — "The Wrong Shadow."** Goal: learn why the Written Stair's shadows move before their walkers. Action: hear the Wayfarer Ruins dig-camp epigrapher; examine the inverted shadow of the Brass Spire and the three mirror-cracks at the Written Stair's foot; take the mirror-shard (quest artifact). State: quest open; journal; mirror-shard. Location: Wayfarer Ruins dig camp; Written Stair's foot.
2. **Trial — "The Reverse Stair."** Goal: enter the Inverse and reach the mirrored stair. Action: at the Written Stair's summit altar, hold the mirror-shard to the altar's reflection; the reflection opens onto the Inverse's Reverse Stair. State: Inverse entered; Reverse Stair mapped. Location: Written Stair summit; the Inverse.
3. **Trial, signature — "The Mirror Step."** Goal: climb the mirrored stair. Action: in a mirrored copy of the Written Stair, left/right and up/down are reversed; each input moves the reflection opposite. At three points the stair is cracked; cross each crack by stepping in the reflection's direction (opposite the visual path), repairing it with the shard's light. Wrong steps return the player to the last step, with no damage. Three repairs open the Reverse Side. State: three crack flags; Reverse Side open; quest at confrontation stage. Location: the Inverse's Reverse Stair.
4. **Trial — "The Anti-Altar."** Goal: steady the reflection of the real stair. Action: at the Reverse Side's mirror pool, set the mirror-shard in the anti-altar's socket; the reflection of the Written Stair steadies, and the lair's door opens. State: anti-altar set; lair open. Location: the Reverse Side's mirror pool.
5. **Confrontation — "The Reverse Side."** Goal: meet and capture Giratina. Action: enter the Reverse Side; Giratina emerges from the mirror; battle and catch. State: unique slot filled; species registered; quest closed; the Written Stair's shadows return to normal and the Inverse's cracks close (world-state). Location: the Inverse's Reverse Side.

**Discovery leads.** Social: the Wayfarer Ruins dig-camp epigrapher. Environmental: the inverted shadow of the Brass Spire and the three mirror-cracks at the Written Stair's foot. Journal prose: *"The epigrapher says the Written Stair's shadows have been moving before the walkers, and the Brass Spire's shadow is upside down. Three mirror-cracks at the stair's foot reflect a stair that is not there."* No markers.

**Signature beat.** The Mirror Step — the reversed-movement mirrored stair and its three crack repairs. Only Giratina's Distortion World and reverse-world lore produces it. It is distinct from Latios's Sight-Sharing Rite (shared sight) and Palkia's Folded Districts (threshold alignment): this is mirror movement, not shared vision or folding space.

**Confrontation site and interior.** The Inverse (Seam layer; Deepreach; level rule 70; approach: Glide across the Seam chasm; no wild roots); interior: the Reverse Side. The Reverse Stair is an authored room or state of the Inverse, not a new layer, zone, or sub-area.

**Encounter and acquisition.** Giratina at level 70 in Altered Forme; visible unique at the confrontation stage only; wild-style single battle with Run available; standard Gen IX catch; capture fills the unique slot and closes the quest. On acquisition the Griseous Core is delivered; the player may switch to Origin Forme freely outside battle from the summary menu; Origin registers its variant flag on first obtain.

**Rewards.** The acquisition; journal/codex entry; the antimatter stanza of the First Egg recorded in the journal (lore); NPC bond with the dig-camp epigrapher; the Griseous Core (required by [Alternate forms](https://github.com/Kedy1ykh/pokemon_world/issues/18); permanent and never consumed); the Written Stair's shadows return and the Inverse's cracks close (world-state). No other item, move, currency, or exclusive power.

**Failure, retry, and save.** Standard unique retreat and retry; the same instance remains at the Reverse Side; the mirror-shard, crack, and anti-altar flags persist; the shard is not consumed by failure. Save state: unique slot, quest stage, mirror-shard state, three crack flags, anti-altar flag, lair gate, Giratina's current form and Origin variant flag, and Griseous Core ownership.

**Cross-references and open questions.** Pokémon of myth with [Dialga](#5-dialga--0483) and [Palkia](#6-palkia--0484): lore only, no capture prerequisite. The First Egg and [Arceus](#15-arceus--0493): lore only. The Inverse was unused by Generations I–III; Giratina is its first assigned unique. The Distortion World is not recreated as a zone; the Reverse Stair is an authored room of the existing layer. Framework [Legendary and Mythical quest framework](https://github.com/Kedy1ykh/pokemon_world/issues/17); forms [Alternate forms](https://github.com/Kedy1ykh/pokemon_world/issues/18); level rule [Progression, catching, and battle economy](https://github.com/Kedy1ykh/pokemon_world/issues/20); site [Continent layout](https://github.com/Kedy1ykh/pokemon_world/issues/28); scenes [Supporting cast and NPC roster](https://github.com/Kedy1ykh/pokemon_world/issues/41). No open questions.

## 10. Cresselia — #0488

**Species and included forms.** Cresselia (#0488), Legendary, Psychic. No admitted forms. Troth scaffolding is original; the documented lore is the crescent-moon Pokémon of hope and good dreams, Fullmoon Island, the Lunar Feather, the dispelling of Darkrai's nightmares, and Lunar Dance, with a thin-lore flag.

**Lore sources.** [Cresselia](https://bulbapedia.bulbagarden.net/wiki/Cresselia_(Pok%C3%A9mon)); [Darkrai](https://bulbapedia.bulbagarden.net/wiki/Darkrai_(Pok%C3%A9mon)) (counterpart); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation IV. Dossier: [03-legendary-lore.md](https://github.com/Kedy1ykh/pokemon_world/blob/main/research/03-legendary-lore.md).

**Premise.** The Lunar/Solar Observatory's dreamers are caught in a repeating nightmare, and the moon's reflection in the dream-pool has gone dark. Enter the dream, restore three hope-blooms, and open the Fullmoon Bower so Cresselia can return good dreams to the terrace.

**Beats (4).**

1. **Lead — "The Dark Moon."** Goal: learn why the observatory's dreamers cannot wake rested. Action: hear the Wayfarer Ruins dig-camp's observatory keeper; examine the dark dream-pool and the three closed moon-buds on the lunar terrace; take the moon-thread (quest artifact) that lets the player enter the dream. State: quest open; journal; moon-thread. Location: Lunar/Solar Observatory.
2. **Trial — "The Three Sleepers' Dreams."** Goal: find the three hope-blooms. Action: enter the dream through the dream-pool; in three dream rooms, find a child's lost toy, a researcher's failed notes, and a fisher's empty net. In each, perform a small act of hope — return the toy, read the notes with kindness, mend the net; each act opens one moon-bud. No battle. State: three dream flags; three buds open. Location: the observatory's dream rooms.
3. **Trial, signature — "The Lunar Bower."** Goal: restore the dream and open the Fullmoon Bower. Action: carry the three hope-blooms' light to the dream-pool and set it in the three moon-buds; the full moon fills the pool, the nightmare lifts, and the Fullmoon Bower opens. State: three bloom flags; dream restored; bower open; quest at confrontation stage. Location: the dream-pool.
4. **Confrontation — "The Fullmoon Bower."** Goal: meet and capture Cresselia. Action: enter the Fullmoon Bower; Cresselia appears; battle and catch. State: unique slot filled; species registered; quest closed; the dreamers rest and the dream-pool reflects the moon again (world-state). Location: Lunar/Solar Observatory lair interior, the Fullmoon Bower.

**Discovery leads.** Social: the Wayfarer Ruins dig-camp's observatory keeper. Environmental: the dark dream-pool and the three closed moon-buds on the lunar terrace. Journal prose: *"The observatory keeper says the dreamers wake exhausted and the dream-pool has lost the moon. Three moon-buds stand closed on the terrace, and the keeper's moon-thread can carry a sleeper into the dream."* No markers.

**Signature beat.** The Lunar Bower — the three dream hope-restorations and the moon-bud opening. Only Cresselia's good-dream, hope, and Fullmoon Island lore produces it. It is distinct from Darkrai's Newmoon Vigil (a night watch and a fear faced) and Celebi's Threefold Grove (past, present, and future): this is a dream of hope, not a time walk.

**Confrontation site and interior.** Lunar/Solar Observatory (Wayfarer Ruins; secondary lair; no gate); interior: the Fullmoon Bower.

**Encounter and acquisition.** Cresselia at level 44; visible unique at the confrontation stage only; wild-style single battle with Run available; standard Gen IX catch; capture fills the unique slot and closes the quest. No forms.

**Rewards.** The acquisition; journal/codex entry; NPC bond with the observatory keeper; the dreamers rest and the dream-pool reflects the moon again (world-state). No item, move, currency, or exclusive battle power. The moon-thread remains a quest artifact.

**Failure, retry, and save.** Standard unique retreat and retry; the same instance remains at the Fullmoon Bower; the dream, bud, and bower flags persist; the moon-thread is not consumed by failure. Save state: unique slot, quest stage, moon-thread state, three dream flags, three bud flags, three bloom flags, bower gate, and lair gate.

**Cross-references and open questions.** Lunar duo with [Darkrai](#13-darkrai--0491): lore only, no capture prerequisite; both use the Lunar/Solar Observatory with different interiors. No headline arc. The dream rooms are scripted states of the existing lair, not new sub-areas. Framework [Legendary and Mythical quest framework](https://github.com/Kedy1ykh/pokemon_world/issues/17); forms [Alternate forms](https://github.com/Kedy1ykh/pokemon_world/issues/18); level rule [Progression, catching, and battle economy](https://github.com/Kedy1ykh/pokemon_world/issues/20); site [Continent layout](https://github.com/Kedy1ykh/pokemon_world/issues/28); scenes [Supporting cast and NPC roster](https://github.com/Kedy1ykh/pokemon_world/issues/41). No open questions.

## 11. Phione — #0489

**Species and included forms.** Phione (#0489), Mythical, Water. No admitted forms. One unique instance and colony; no breeding or eggs; Manaphy's quest never produces Phione. Troth scaffolding is original; the documented lore is the warm-sea drifter, its return to its birthplace, its head sac, its pack life, and the Sea's Legend.

**Lore sources.** [Phione](https://bulbapedia.bulbagarden.net/wiki/Phione_(Pok%C3%A9mon)); [Mythical Pokémon](https://bulbapedia.bulbagarden.net/wiki/Mythical_Pok%C3%A9mon) §Generation IV; [Manaphy](https://bulbapedia.bulbagarden.net/wiki/Manaphy_(Pok%C3%A9mon)) (relations). Dossier: [07-mythical-lore.md](https://github.com/Kedy1ykh/pokemon_world/blob/main/research/07-mythical-lore.md).

**Premise.** The Island Shrines' outer islets have lost their warm current; the tidepools are cold and the sea-drifters have not returned. Read the three sea-legend tablets, make the three offerings, and dive at night on the returning current to find the Phione colony.

**Beats (3).**

1. **Lead — "The Cold Shallows."** Goal: learn why the warm current has left the Island Shrines. Action: hear the Tideglass fishing hamlet's tide-priest; examine the three sea-legend tablets on the outer islets and the cold tidepools; quest open; journal. Location: Tideglass fishing hamlet; Island Shrines' outer islets.
2. **Trial, signature — "The Sea's Legend."** Goal: restore the warm current. Action: read the three tablets in the order the tide-priest gives, gather three offerings from the islands (a pink shell, a warm stone, a sprig of sea-grass), and set them on the three tide-altars at night; each offering lights a current-marker. The warm current returns and the three markers point to the lair. No battle. State: three tablet flags; three offering flags; warm current restored; lair at confrontation stage. Location: Island Shrines' outer islets and tide-altars.
3. **Confrontation — "The Warm-Current Hollow."** Goal: meet and capture Phione. Action: dive at night along the lit current into the lair's Warm-Current Hollow; a Phione rises with its colony; battle and catch the unique one. State: unique slot filled; species registered; quest closed; the warm current returns and the shallows bloom (world-state). Location: Island Shrines lair interior, the Warm-Current Hollow.

**Discovery leads.** Social: the Tideglass fishing hamlet's tide-priest. Environmental: the three sea-legend tablets and the cold tidepools on the Island Shrines' outer islets. Journal prose: *"The tide-priest says the warm current has left the outer islets and the sea-drifters have not been seen since. Three tablets stand above the cold pools; the old salt-mark says the sea returns to those who return what they take."* No markers.

**Signature beat.** The Sea's Legend — the three tablets, three offerings, and night dive on the returning current. Only Phione's sea-drifter, birthplace, and Sea's Legend lore produces it. It is distinct from Mew's Mirage Census (three restorations and a hidden island) and Manaphy's Sea Crown (the temple and the egg): this is a current-rite and a night dive.

**Confrontation site and interior.** Island Shrines (Tideglass Archipelago; secondary lair; Swim/Dive whole-zone gate); interior: the Warm-Current Hollow.

**Encounter and acquisition.** Phione at level 46; visible unique at the confrontation stage only; wild-style single battle with Run available; standard Gen IX catch; capture fills the unique slot and closes the quest. No forms. The colony is scripted background, not additional instances. No breeding and no Manaphy prerequisite.

**Rewards.** The acquisition; journal/codex entry; NPC bond with the tide-priest; the warm current returns and the shallows bloom (world-state). No item, move, currency, or exclusive battle power. The tablets and offerings are site objects, not inventory.

**Failure, retry, and save.** Standard unique retreat and retry; the same instance remains at the Warm-Current Hollow; the tablet, offering, and current flags persist; the offerings are not consumed by failure. Save state: unique slot, quest stage, three tablet flags, three offering flags, current-restored flag, and lair gate.

**Cross-references and open questions.** Sea guardians thread with [Manaphy](#12-manaphy--0490): lore only, no capture prerequisite; Manaphy's quest never produces Phione. No breeding; no eggs. No headline arc. Framework [Legendary and Mythical quest framework](https://github.com/Kedy1ykh/pokemon_world/issues/17); forms [Alternate forms](https://github.com/Kedy1ykh/pokemon_world/issues/18); level rule [Progression, catching, and battle economy](https://github.com/Kedy1ykh/pokemon_world/issues/20); site [Continent layout](https://github.com/Kedy1ykh/pokemon_world/issues/28); scenes [Supporting cast and NPC roster](https://github.com/Kedy1ykh/pokemon_world/issues/41). No open questions.

## 12. Manaphy — #0490

**Species and included forms.** Manaphy (#0490), Mythical, Water. No admitted forms. Default Manaphy; acquisition is an authored egg hatch, not a capture battle. Troth scaffolding is original; the documented lore is the Prince of the Sea, the Manaphy Egg, the Temple of the Sea and Sea Crown, Heart Swap, its birth on cold seafloors, and its return to its birthplace.

**Lore sources.** [Manaphy](https://bulbapedia.bulbagarden.net/wiki/Manaphy_(Pok%C3%A9mon)); [Mythical Pokémon](https://bulbapedia.bulbagarden.net/wiki/Mythical_Pok%C3%A9mon) §Generation IV; [Phione](https://bulbapedia.bulbagarden.net/wiki/Phione_(Pok%C3%A9mon)) (relations). Dossier: [07-mythical-lore.md](https://github.com/Kedy1ykh/pokemon_world/blob/main/research/07-mythical-lore.md).

**Premise.** The Tideglass Deep's drowned Sea Crown has begun to hum, and a single Manaphy Egg lies in its outer shrine. The cold current that should carry it to the crown chamber has stopped, and the temple's three outer petals are sealed by old Heart Swaps. Reunite the three swapped pairs, carry the egg through the crown, and let it hatch at the central altar.

**Beats (4).**

1. **Lead — "The Singing Egg."** Goal: learn why the Sea Crown is humming. Action: hear the Tideglass fishing hamlet's tide-priest; examine the humming Sea Crown's outer shrine and the Manaphy Egg in its coral cradle; take the egg (quest artifact); learn that the three outer petals are sealed. State: quest open; journal; Manaphy Egg carried; three petals identified. Location: Tideglass Deep's outer shrine.
2. **Trial — "The Three Reunions."** Goal: open the three crown-petals. Action: at each petal chamber, find a separated pair of ordinary sea Pokémon whose bond was caught in an old Heart Swap; mediate their reunion by carrying one to the other and performing a short authored exchange. Each reunion opens a petal. No battle with the unique; Heart Swap is lore, not a player battle mechanic. State: three reunion flags; three petals open. Location: Sea Crown's three petal chambers.
3. **Trial, signature — "The Sea Crown."** Goal: carry the egg to the central altar. Action: with the three petals open, carry the egg through the crown's heart; its light opens the inner crown and reveals the central altar. State: inner crown open; central altar reached; quest at confrontation stage. Location: the Sea Crown's heart.
4. **Acquisition — "The Prince of the Sea."** Goal: let the egg hatch. Action: place the egg on the central altar; it hatches into Manaphy. State: unique slot filled; species registered; quest closed; the Sea Crown's hum settles and the cold current returns (world-state). Location: the Sea Crown's central altar.

**Discovery leads.** Social: the Tideglass fishing hamlet's tide-priest. Environmental: the humming Sea Crown's outer shrine and the Manaphy Egg in its coral cradle at Tideglass Deep. Journal prose: *"The tide-priest says the Sea Crown has begun to sing beneath the deep and a single egg lies in its outer shrine. Three crown-petals are sealed shut, and the cold current that should carry the egg has stopped."* No markers.

**Signature beat.** The Sea Crown — carrying the egg through the three opened petals while its light opens the inner crown. Only Manaphy's Temple of the Sea, Sea Crown, and egg lore produces it. It is distinct from Phione's Sea's Legend (tablets, offerings, and current) and from the Deoxys Star-Core: this is a temple of the sea opened by the egg, not a meteor core.

**Confrontation site and interior.** Tideglass Deep (Tideglass Archipelago; primary lair; Swim/Dive zone and Dive deep water); interior: the Sea Crown.

**Encounter and acquisition.** Manaphy at level 46; no capture battle and no catch roll. The unique slot fills when the egg hatches at the central altar; the quest closes; there is no Run and no failure state at the hatch. The Manaphy Egg is a quest artifact and is consumed by the hatch. No forms.

**Rewards.** The acquisition; journal/codex entry; NPC bond with the tide-priest; the Sea Crown's hum settles and the cold current returns (world-state). No item, move, currency, or exclusive battle power. No Phione is produced by the hatch.

**Failure, retry, and save.** No capture battle; the egg and the petal/reunion flags persist through a failed approach or a withdrawn dive; the hatch is a one-time success state with no cooldown. Save state: unique slot, quest stage, egg-carried flag, three reunion flags, three petal flags, inner-crown flag, central-altar flag, and hatched flag. The egg is not consumed by failure; it is consumed only by the successful hatch.

**Cross-references and open questions.** Sea guardians thread with [Phione](#11-phione--0489): lore only, no capture prerequisite; Manaphy's quest never produces Phione. No headline arc. Heart Swap is lore; the three pairs are scripted ordinary Pokémon, not unique instances. Framework [Legendary and Mythical quest framework](https://github.com/Kedy1ykh/pokemon_world/issues/17); forms [Alternate forms](https://github.com/Kedy1ykh/pokemon_world/issues/18); level rule [Progression, catching, and battle economy](https://github.com/Kedy1ykh/pokemon_world/issues/20); site [Continent layout](https://github.com/Kedy1ykh/pokemon_world/issues/28); scenes [Supporting cast and NPC roster](https://github.com/Kedy1ykh/pokemon_world/issues/41). No open questions.

## 13. Darkrai — #0491

**Species and included forms.** Darkrai (#0491), Mythical, Dark. No admitted forms; Mega Darkrai is excluded. Troth scaffolding is original; the documented lore is the shadow-like Pokémon that causes nightmares to protect itself, its activity on moonless nights, Newmoon Island and the Member Card, Bad Dreams, Dark Void, and its role as Cresselia's counterpart.

**Lore sources.** [Darkrai](https://bulbapedia.bulbagarden.net/wiki/Darkrai_(Pok%C3%A9mon)); [Mythical Pokémon](https://bulbapedia.bulbagarden.net/wiki/Mythical_Pok%C3%A9mon) §Generation IV; [Cresselia](https://bulbapedia.bulbagarden.net/wiki/Cresselia_(Pok%C3%A9mon)) (counterpart). Dossier: [07-mythical-lore.md](https://github.com/Kedy1ykh/pokemon_world/blob/main/research/07-mythical-lore.md).

**Premise.** The Lunar/Solar Observatory's new-moon chamber has begun to leak nightmares into the terrace, and the sleepers cannot wake. The cause is a Darkrai protecting its territory in the Newmoon Room. Keep the three watch-fires lit through the night, enter the dream, face the dreamer's fear without battle, and open the Newmoon Room.

**Beats (4).**

1. **Lead — "The Moonless Terrace."** Goal: learn why the observatory's sleepers are trapped in nightmares. Action: hear the Wayfarer Ruins dig-camp's observatory keeper; examine the three cold watch-fires and the new-moon mark at the observatory's lower terrace; the keeper gives the newmoon card (quest artifact; event-item analog for the Member Card). State: quest open; journal; newmoon card. Location: Lunar/Solar Observatory's lower terrace.
2. **Trial, signature — "The Newmoon Vigil."** Goal: survive the nightmare night and open the dream door. Action: at the three watch-fires, keep each lit through the night as nightmare shades try to snuff it; stand in a shade's way or relight the fire, and do not leave the terrace. After the third watch, the newmoon card opens the dream door. State: three watch flags; dream door open. Location: Lunar/Solar Observatory's lower terrace.
3. **Trial — "The Dreamer's Fear."** Goal: face the nightmare's source without battling Darkrai. Action: inside the dream (the Newmoon Room's dream state), find the dreamer's fear — a scripted illusion, not an instance — and acknowledge it through a short authored exchange; the nightmare recedes and the dream shows that the room's guardian is protecting itself, not attacking. The unique Darkrai still appears only in the Newmoon Room. State: fear-faced flag; nightmare lifted; quest at confrontation stage. Location: the Newmoon Room's dream state.
4. **Confrontation — "The Newmoon Room."** Goal: meet and capture Darkrai. Action: enter the Newmoon Room; Darkrai emerges; battle and catch. State: unique slot filled; species registered; quest closed; the sleepers wake and the nightmares stop (world-state). Location: Lunar/Solar Observatory lair interior, the Newmoon Room.

**Discovery leads.** Social: the Wayfarer Ruins dig-camp's observatory keeper. Environmental: the three cold watch-fires and the new-moon mark at the observatory's lower terrace. Journal prose: *"The observatory keeper says the sleepers cannot wake, and three watch-fires on the lower terrace keep going out before dawn. A new-moon mark glows beneath the terrace, and the keeper's newmoon card fits it."* No markers.

**Signature beat.** The Newmoon Vigil — the three watch-fires and the night watch, followed by the dreamer's fear faced without battle. Only Darkrai's nightmare, new-moon, and self-protective lore produces it. It is distinct from Cresselia's Lunar Bower (a hope-dream restoration) and Mewtwo's Creators' Echo (a laboratory restraint trial).

**Confrontation site and interior.** Lunar/Solar Observatory (Wayfarer Ruins; secondary lair; no gate); interior: the Newmoon Room.

**Encounter and acquisition.** Darkrai at level 44; visible unique at the confrontation stage only; wild-style single battle with Run available; standard Gen IX catch; capture fills the unique slot and closes the quest. No forms. Darkrai is not a villain; the nightmare is its self-protection, and the dreamer's fear is a scripted illusion, not an instance.

**Rewards.** The acquisition; journal/codex entry; NPC bond with the observatory keeper; the sleepers wake and the nightmares stop (world-state). No item, move, currency, or exclusive battle power. The newmoon card remains a quest artifact with the observatory, not an inventory reward.

**Failure, retry, and save.** Standard unique retreat and retry; the same instance remains at the Newmoon Room; the watch-fire, dream-door, and fear-faced flags persist; the newmoon card is not consumed by failure. Save state: unique slot, quest stage, newmoon-card state, three watch flags, dream-door flag, fear-faced flag, and lair gate.

**Cross-references and open questions.** Lunar duo with [Cresselia](#10-cresselia--0488): lore only, no capture prerequisite; both use the Lunar/Solar Observatory with different interiors. No headline arc. The dream state is an authored state of the existing lair, not a new sub-area. Framework [Legendary and Mythical quest framework](https://github.com/Kedy1ykh/pokemon_world/issues/17); forms [Alternate forms](https://github.com/Kedy1ykh/pokemon_world/issues/18); level rule [Progression, catching, and battle economy](https://github.com/Kedy1ykh/pokemon_world/issues/20); site [Continent layout](https://github.com/Kedy1ykh/pokemon_world/issues/28); scenes [Supporting cast and NPC roster](https://github.com/Kedy1ykh/pokemon_world/issues/41). No open questions.

## 14. Shaymin — #0492

**Species and included forms.** Shaymin (#0492), Mythical, Grass (Land Forme) / Grass-Flying (Sky Forme). Land Forme is default; Sky Forme via the Gracidea is admitted and delivered by this quest. Forms share the one instance; Sky's variant flag registers on first obtain. Troth scaffolding is original; the documented lore is the Gratitude Pokémon, its flower-patch hiding, its dissolving of toxins, its transformation of ruined land into flower fields, its blooming in response to gratitude, the Gracidea transformation, Seed Flare, and Flower Paradise/Oak's Letter.

**Lore sources.** [Shaymin](https://bulbapedia.bulbagarden.net/wiki/Shaymin_(Pok%C3%A9mon)); [Gracidea](https://bulbapedia.bulbagarden.net/wiki/Gracidea); [Mythical Pokémon](https://bulbapedia.bulbagarden.net/wiki/Mythical_Pok%C3%A9mon) §Generation IV. Dossier: [07-mythical-lore.md](https://github.com/Kedy1ykh/pokemon_world/blob/main/research/07-mythical-lore.md).

**Premise.** The Moss Shrines' old flower garden has withered under a season of ash and neglect, and the Gracidea bud in its heart will not bloom. Carry the live bud through three acts of thanks in Glimmerwood, return it to the garden at dawn, and wake the Gratitude Pokémon.

**Beats (4).**

1. **Lead — "The Withered Garden."** Goal: learn why the Moss Shrines' garden has withered. Action: hear the Hollowheart treehouse town's garden-keeper; examine the ash-dusted Gracidea bud and the three empty gratitude-beds at the Moss Shrines; take the live Gracidea bud (quest artifact; not the form-change Gracidea). State: quest open; journal; live bud; three beds identified. Location: Hollowheart treehouse town; Moss Shrines.
2. **Trial — "The Three Thanks."** Goal: earn three acts of gratitude. Action: at three Glimmerwood sites — the Hollowheart treehouse town, the flower glade, and the choked spring — help three people: return a lost seed-pack, clear the choked spring, and mend a garden fence. Each recipient thanks the player; the bud opens one petal. No battle. State: three thanks flags; three petals open. Location: Glimmerwood's Hollowheart, flower glade, and choked spring.
3. **Trial, signature — "The Gratitude Bloom."** Goal: bring the bloom to the garden at dawn. Action: carry the three-petal bud to the Moss Shrines' garden at dawn; the bud opens fully, the ash lifts, the garden blooms, and the lair's inner garden gate opens. State: bloom flag; garden restored; lair gate open; quest at confrontation stage. Location: Moss Shrines' garden.
4. **Confrontation — "The Gratitude Garden."** Goal: meet and capture Shaymin. Action: enter the Moss Shrines' garden interior; Shaymin appears in Land Forme; battle and catch. On acquisition the canonical Gracidea is delivered; the player may switch between Land and Sky Formes freely outside battle. State: unique slot filled; species registered; quest closed; the garden blooms and Glimmerwood's air clears (world-state); Sky's variant flag registers on first obtain. Location: Moss Shrines lair interior, the Gratitude Garden.

**Discovery leads.** Social: the Hollowheart treehouse town's garden-keeper. Environmental: the ash-dusted Gracidea bud and the three empty gratitude-beds at the Moss Shrines. Journal prose: *"The garden-keeper says the Moss Shrines' flower garden has not bloomed since the ash came, and the Gracidea bud in its heart is closed. Three gratitude-beds stand empty; the old mark says the flower opens only for thanks freely given."* No markers.

**Signature beat.** The Gratitude Bloom — the three acts of thanks and the dawn bloom at the garden. Only Shaymin's gratitude, flower-bloom, and Gracidea lore produces it. It is distinct from Jirachi's Thousand-Year Song (three written wishes and a comet song): this is a living bud opened by thanks, not wishes or a comet.

**Confrontation site and interior.** Moss Shrines (Glimmerwood; secondary lair; no gate); interior: the Gratitude Garden.

**Encounter and acquisition.** Shaymin at level 14 in Land Forme; visible unique at the confrontation stage only; wild-style single battle with Run available; standard Gen IX catch; capture fills the unique slot and closes the quest. On acquisition the Gracidea is delivered; the player may switch between Land and Sky Formes freely outside battle; Sky registers its variant flag on first obtain. There is no time-of-day or frozen reversion lock, per [Alternate forms](https://github.com/Kedy1ykh/pokemon_world/issues/18).

**Rewards.** The acquisition; journal/codex entry; NPC bonds with the garden-keeper and the three thanked people; the Gracidea (required by [Alternate forms](https://github.com/Kedy1ykh/pokemon_world/issues/18); permanent and never consumed); the garden blooms and Glimmerwood's air clears (world-state). No other item, move, currency, or exclusive power. The live bud stays in the garden as a site object.

**Failure, retry, and save.** Standard unique retreat and retry; the same instance remains at the Gratitude Garden; the thanks, petal, and bloom flags persist; the live bud is not consumed by failure; the Gracidea is delivered only on acquisition. Save state: unique slot, quest stage, three thanks flags, three petal flags, bloom flag, lair gate, Shaymin's current form and Sky variant flag, and Gracidea ownership.

**Cross-references and open questions.** No headline arc. Celebi's Overgrown Temple is a different site and quest; the later Zarude forest thread is lore only, with no capture prerequisite. No Oak's Letter inventory item; the live bud is a quest artifact. Framework [Legendary and Mythical quest framework](https://github.com/Kedy1ykh/pokemon_world/issues/17); forms [Alternate forms](https://github.com/Kedy1ykh/pokemon_world/issues/18); level rule [Progression, catching, and battle economy](https://github.com/Kedy1ykh/pokemon_world/issues/20); site [Continent layout](https://github.com/Kedy1ykh/pokemon_world/issues/28); scenes [Supporting cast and NPC roster](https://github.com/Kedy1ykh/pokemon_world/issues/41). No open questions.

## 15. Arceus — #0493

**Species and included forms.** Arceus (#0493), Mythical, Normal. No admitted forms; the 17 Plates are held-item type overrides with no form record or variant flag. Troth scaffolding is original; the documented lore is the creator deity, its emergence from an Egg before the universe, its shaping of the world with 1,000 arms, its creation of the Pokémon of myth and the lake guardians, Multitype, Judgment, the Hall of Origin, the Azure Flute, and the Sinjoh Ruins.

**Lore sources.** [Arceus](https://bulbapedia.bulbagarden.net/wiki/Arceus_(Pok%C3%A9mon)); [Pokémon of myth](https://bulbapedia.bulbagarden.net/wiki/Pok%C3%A9mon_of_myth); [Lake guardians](https://bulbapedia.bulbagarden.net/wiki/Lake_guardians); [Mythical Pokémon](https://bulbapedia.bulbagarden.net/wiki/Mythical_Pok%C3%A9mon) §Generation IV. Dossier: [07-mythical-lore.md](https://github.com/Kedy1ykh/pokemon_world/blob/main/research/07-mythical-lore.md).

**Premise.** The Written Stair's creation testament ends mid-line, and the Hall of Origin's 17 type-reliefs have gone dark. Read the First Egg's stanzas, solve the Seventeen Judgments, stand on the Unwritten Type, and meet the creator in the Hall of Origin.

**Beats (5).**

1. **Lead — "The Unwritten Stanza."** Goal: learn why the Written Stair's testament ends mid-line. Action: hear the Wayfarer Ruins dig-camp epigrapher; examine the broken last stanza at the Written Stair's summit altar and the 17 dark type-reliefs in the Hall's antechamber; quest open; journal. Location: Wayfarer Ruins dig camp; Written Stair summit.
2. **Trial — "The Six Stanzas."** Goal: read the six creation stanzas. Action: at the Written Stair's three creation niches (time, space, antimatter) and three spirit niches (knowledge, emotion, will), read the First Egg's six stanzas; each answers a question about the creation myth; all six light the Hall's antechamber. No captures required. State: six stanza flags; antechamber open. Location: Written Stair.
3. **Trial, signature — "The Seventeen Judgments."** Goal: light the 17 type-reliefs. Action: in the Hall of Origin's antechamber, 17 type-reliefs are dark; each poses a type-chart logic prompt. Answer each by choosing the type that resolves it; no Plates and no specific party are required. A wrong answer darkens that relief and can be retried; all 17 lit open the inner gate. State: 17 judgment flags; inner gate open. Location: Hall of Origin antechamber.
4. **Trial — "The Unwritten Type."** Goal: step onto the blank dais. Action: the 18th dais is blank; step onto it without any type boon (the dais ignores the party's types). The inner gate opens onto the Hall of Origin, and the lair's inner door opens. State: Unwritten Type flag; Hall of Origin revealed; quest at confrontation stage. Location: Hall of Origin's inner dais.
5. **Confrontation — "The Hall of Origin."** Goal: meet and capture Arceus. Action: enter the Hall; Arceus descends; battle and catch. State: unique slot filled; species registered; quest closed; the Written Stair's testament completes and its 17 reliefs shine (world-state). Location: Written Stair lair interior, the Hall of Origin.

**Discovery leads.** Social: the Wayfarer Ruins dig-camp epigrapher. Environmental: the broken last stanza at the Written Stair's summit altar and the 17 dark type-reliefs in the Hall's antechamber. Journal prose: *"The epigrapher says the Written Stair's testament stops in the middle of its last line, and the Hall's seventeen type-reliefs have gone dark. Six stanzas are still legible on the stair; the last dais is blank."* No markers.

**Signature beat.** The Seventeen Judgments — the 17 type-relief logic trial and the Unwritten Type dais. Only Arceus's type mastery, Plates, and creation lore produces it. The trial uses site reliefs, not the player's Plates, and is not a collection quest.

**Confrontation site and interior.** Written Stair (Wayfarer Ruins; primary lair; no gate); interior: the Hall of Origin.

**Encounter and acquisition.** Arceus at level 44; visible unique at the confrontation stage only; wild-style single battle with Run available; standard Gen IX catch; capture fills the unique slot and closes the quest. No forms. The 17 Plates remain optional held-item type overrides and are neither required nor delivered by this quest. No captured creation trio or lake guardians are required; the six stanzas Arceus reads are public site inscriptions, not other quests' flags.

**Rewards.** The acquisition; journal/codex entry; NPC bond with the dig-camp epigrapher; the First Egg testament completes and the Written Stair's 17 reliefs shine (world-state). No item, move, currency, or exclusive battle power.

**Failure, retry, and save.** Standard unique retreat and retry; the same instance remains at the Hall of Origin; the stanza, judgment, and Unwritten Type flags persist; no quest artifact is consumed by failure. Save state: unique slot, quest stage, six stanza flags, 17 judgment flags, Unwritten Type flag, and Hall gate.

**Cross-references and open questions.** Pokémon of myth with [Dialga](#5-dialga--0483), [Palkia](#6-palkia--0484), and [Giratina](#9-giratina--0487), and lake guardians with [Uxie](#2-uxie--0480), [Mesprit](#3-mesprit--0481), and [Azelf](#4-azelf--0482): all lore and cast only, with no capture prerequisites. The First Egg frame is lore only. No main-quest staging and no league dependency. The Hall of Origin is an authored interior of the Written Stair lair, not a new sub-area or zone. Framework [Legendary and Mythical quest framework](https://github.com/Kedy1ykh/pokemon_world/issues/17); forms [Alternate forms](https://github.com/Kedy1ykh/pokemon_world/issues/18); level rule [Progression, catching, and battle economy](https://github.com/Kedy1ykh/pokemon_world/issues/20); site [Continent layout](https://github.com/Kedy1ykh/pokemon_world/issues/28); scenes [Supporting cast and NPC roster](https://github.com/Kedy1ykh/pokemon_world/issues/41). No open questions.

## 16. Handoffs

- **Supporting cast and NPC roster ([#41](https://github.com/Kedy1ykh/pokemon_world/issues/41)).** Roles, not names: Frostveil's memory-keeper; Mirewood's fen-warden; Cinder Caldera's hot-springs keeper; the Wayfarer Ruins dig-camp epigrapher and the Testament Chamber's reader; Tideglass's tide-priest; Hollowheart's garden-keeper and the three thanked Glimmerwood folk; the Lunar/Solar Observatory's keeper. These need names or reuse from that ticket's roster; this ticket adds no named cast.
- **Pokémon and battle data model ([#24](https://github.com/Kedy1ykh/pokemon_world/issues/24)) and save lifecycle ([#25](https://github.com/Kedy1ykh/pokemon_world/issues/25)).** Per-species quest stage; Uxie's page/Index/eye-niche flags; Mesprit's feeling/path/lock flags; Azelf's refusal/crossing flags; Dialga's mark/loop/hand flags; Palkia's hinge/fold/seam flags; Heatran's sluice/stone flags; Regigigas's Maker-stanza/token/eye-lamp/pattern flags; Giratina's mirror-shard/crack/anti-altar flags; Cresselia's dream/bud/bloom flags; Phione's tablet/offering/current flags; Manaphy's egg/reunion/petal/inner-crown/hatch flags; Darkrai's watch/dream-door/fear flags; Shaymin's thanks/petal/bloom flags; Arceus's stanza/judgment/Unwritten-Type flags; the four form items and their variant flags; and the six First Egg stanza journal entries (lore only). The scripted dream figures, fear, loop echoes, mirrored stair, pattern lamps, and type-reliefs are site-scripted states, not instances.
- **Battle animation, catch sequence, and feedback ([#29](https://github.com/Kedy1ykh/pokemon_world/issues/29)).** The thirteen capture battles and unique retreats use the established unique-encounter presentation; Manaphy's hatch is a scripted acquisition with no battle; the scripted trials add no battle rules.
- **Progression, catching, and battle economy ([#20](https://github.com/Kedy1ykh/pokemon_world/issues/20)).** Levels 36/14/28/70/70/28/36/70/44/46/46/44/14/44 follow the site-band and Seam rule. No new items, TMs, moves, currency, or economy; the four form-change items are the only inventory deliveries; the Master Ball and its Tombs pickup are untouched.
- **Alternate forms ([#18](https://github.com/Kedy1ykh/pokemon_world/issues/18)).** Dialga, Palkia, and Giratina get their Origin Formes via the Adamant Crystal, Lustrous Globe, and Griseous Core; Shaymin gets Sky Forme via the Gracidea. Arceus has no admitted forms; its Plates are held-item type overrides. No other Gen IV species has an admitted form.
- **Habitat and acquisition ([#19](https://github.com/Kedy1ykh/pokemon_world/issues/19)).** All fourteen are quest-routed, not wild roots; no changes to the wild matrix.
- **Continent layout ([#28](https://github.com/Kedy1ykh/pokemon_world/issues/28)).** Existing lairs and Seam layers only; no new lairs, zones, overworld sub-areas, or layers. The named interiors, dream rooms, Reverse Stair, folded quarter, Noon chamber, and type-relief hall are authored rooms or states of existing sites. The Warp remains unassigned by Generation IV; the Rift is shared by Deoxys, Dialga, and Palkia; the Lunar/Solar Observatory is shared by Cresselia and Darkrai; Ice Caves is shared with Regice; Boiling Crown with Moltres; Island Shrines with Mew; Tideglass Deep with Lugia.
- **Later generation batches ([#35](https://github.com/Kedy1ykh/pokemon_world/issues/35)–[#39](https://github.com/Kedy1ykh/pokemon_world/issues/39)).** The fourteen signature beats above are claimed and must not be reused as another quest's signature. Regigigas's Maker stanza is the Generation IV inheritance of the Giant Testament; the frame passes to Generation VIII for the later giant workings.
- **Main quest.** None of these quests stages a Legendary or Mythical in the main quest; all fourteen are independent of it and the league. The First Egg and the lunar/sea threads may echo the unfinished bargain but never advance or resolve a main-quest chapter.
- **Framework ([#17](https://github.com/Kedy1ykh/pokemon_world/issues/17)).** Authoritative; no changes to the beat model, discovery, sites, failure/retry, or independence rules.

## 17. Scope and map state

**The First Egg** is recorded in [GLOSSARY.md](https://github.com/Kedy1ykh/pokemon_world/blob/main/GLOSSARY.md) as the Wayfarers' creation testament at the Written Stair, shared by the Generation IV lake guardians, creation trio, and Arceus; no capture prerequisites. No new lairs, zones, overworld sub-areas, battle rules, inventory items (beyond the four admitted form-change items), or named cast. No new tickets; no change to the map's fog ("Not yet specified" items are not advanced by this ticket). Implementation remains out of scope.

This resolution is authoritative for the fourteen Generation IV species and supersedes the ticket skeleton's placeholder wording.
