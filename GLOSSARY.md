# PokéWorld glossary

Vocabulary for the wayfinder map. This file defines terms only; decisions live in their tickets, and open rulings are linked rather than assumed. Roster counts are researched facts from the 2026-12-18 inventory.

## Roster and species

- **Species** — one National Pokédex entry. The locked roster is **#0001–#1025** (1,025 species, Generations I–IX). A form is not a separate species. See [Canonical roster and evolution inventory](https://github.com/Kedy1ykh/pokemon_world/issues/2) and [Full-Pokédex completion and Legendary optionality](https://github.com/Kedy1ykh/pokemon_world/issues/9) for the Gen X boundary.
- **"All Pokémon"** — in this effort, all 1,025 species in the locked roster plus included regional forms. The three revealed Gen X starters (Browt, Pombon, Gecqua; games due 2027) are outside the locked scope unless the completion ticket rules otherwise.
- **Basic Pokémon** — a species with no pre-evolution. There are 541 in the locked roster.
- **Baby Pokémon** — a Basic Pokémon in the special baby category; there are 19. Starter eligibility is ruled in [Starter randomizer and selection experience](https://github.com/Kedy1ykh/pokemon_world/issues/16).
- **Evolving Basic** — the user's "basic Pokémon that can evolve into stage 2" was clarified to mean any Basic species with at least one evolution, not only three-stage lines. The exact eligible pool is ruled in the starter ticket.
- **Regional form** — an Alolan, Galarian, Hisuian, or Paldean variant of an existing species. There are 57 canonical regional forms across 54 species; 58/55 if White-Striped Basculin is counted. Regional forms are variants, not separate species. See [Alternate forms](https://github.com/Kedy1ykh/pokemon_world/issues/18).
- **Regional evolution** — a new species that evolves from a regional form (for example Galarian Meowth → Perrserker); nine such species exist, plus the borderline White-Striped Basculin → Basculegion.

## Special Pokémon and uniqueness

- **Legendary Pokémon** — Bulbapedia's Legendary category: 71 species. Galarian Articuno, Zapdos, and Moltres are Legendary regional forms, not additional species. On this map, Legendary species are unique per save and have individual storylines. See [Legendary Pokémon lore dossier](https://github.com/Kedy1ykh/pokemon_world/issues/4) and [Legendary and Mythical quest framework](https://github.com/Kedy1ykh/pokemon_world/issues/17).
- **Mythical Pokémon** — Bulbapedia's Mythical category: 23 species. On this map, Mythical species follow the same unique-per-save and storyline rule as Legendaries. See [Mythical Pokémon lore dossier](https://github.com/Kedy1ykh/pokemon_world/issues/8).
- **Ultra Beast** — one of 11 species classified separately from Legendary; rare and repeatable on this map.
- **Paradox Pokémon** — 22 species total: 20 non-Legendary species that are rare and repeatable, plus Koraidon and Miraidon, which are both Legendary and Paradox and therefore follow the Legendary rule.
- **One-per-save** — at most one obtainable instance of a Legendary or Mythical per save. Whether uniqueness is tracked per species or per form, and how battle-form changes share an instance, is ruled in the quest-framework, alternate-forms, and save tickets. A failed encounter never removes the instance permanently: it remains retryable until captured, and no second instance spawns. See [Full-Pokédex completion and Legendary optionality](https://github.com/Kedy1ykh/pokemon_world/issues/9).
- **Legendary/Mythical quest** — an individual 3–5 beat storyline tied to one unique species, ending in its capture. The framework, discovery model, failure/retry rules, and per-species outlines are decided in the quest framework ticket.
- **Full Pokédex** — the game's completion goal: all **1,025 species** (#0001–#1025, Generations I–IX) registered, including the 71 Legendary and 23 Mythical species. Regional forms are variant flags, not separate completion entries; Gen X is out of scope. Completion triggers automatically when the 1,025th species is registered, is permanent for the save, and is independent of main-quest and league progress. See [Full-Pokédex completion and Legendary optionality](https://github.com/Kedy1ykh/pokemon_world/issues/9).
- **Catchable / findable** — every in-scope species must be obtainable offline. The split between wild capture, evolution, gifts, and quests is open in [Habitat and acquisition design for all species](https://github.com/Kedy1ykh/pokemon_world/issues/19).

## Starters and progression

- **Starter options** — six distinct starter-eligible Basic species rolled at the start of a new save and fixed for that save; no reroll is in the charter. Exact pool membership, sampling, and presentation are decided in [Starter randomizer and selection experience](https://github.com/Kedy1ykh/pokemon_world/issues/16).
- **Starter-eligible pool** — originally "any Basic species with at least one evolution"; roster research counts the literal pool at 336, with a recommended 313 after excluding babies, Ultra Beast Poipole, and default-form-only non-evolvers. The final rule is the starter ticket's decision.

## Main quest and league

- **Main quest** — the optional narrative spine of the new continent: **the unfinished bargain**, five chapters plus an epilogue. It is complete with zero badges, no Legendary, and an incomplete Pokédex, and it never gates or is gated by the league. See [Main quest premise, tone, and optional league](https://github.com/Kedy1ykh/pokemon_world/issues/11).
- **The unfinished bargain** — the old civilization's promise of restraint toward the land, broken by a modern infrastructure project and renewed by the player. It is the main quest's premise and in-world truth.
- **Concord** — the chartered infrastructure authority modernizing the continent's old routes and energy veins; its Director and field lead are the main quest's human antagonists. Not a criminal team. (Working name.)
- **Archivist** — the professor/mentor figure who keeps the continent's small archive, anchors the Pokédex and the main quest's first lead, and documents the renewed bargain at the end. (Working name.)
- **Gym** — one of eight optional battle venues across the main zones, each with a fixed leader team and a **Badge**.
- **Badge** — proof of a gym victory; the only gate on **League** entry, and irrelevant to the main quest and the Pokédex.
- **League** — the optional challenge of eight gyms, the Elite Four, and the Champion, challengeable in any order; it concludes in its own short celebration. See [Main quest premise, tone, and optional league](https://github.com/Kedy1ykh/pokemon_world/issues/11).
- **Completion track** — one of three independent ways a save is acknowledged complete: the main quest (mark **Renewed Bargain**), the league (mark **Champion**), or the full Pokédex (mark **Pokédex Complete**). Any order; none is a prerequisite for another.
- **Credits** — the shared optional credits roll offered when any **Completion track** finishes; skippable, replayable, and never closes the save. See [Full-Pokédex completion and Legendary optionality](https://github.com/Kedy1ykh/pokemon_world/issues/9) and [Main quest premise, tone, and optional league](https://github.com/Kedy1ykh/pokemon_world/issues/11).

## World and presentation

- **2.5D** — colored pixel art in a top-down/three-quarter perspective with depth sorting, height, and lighting; not a 3D camera or 3D models. The chosen look is the **Visual direction** below.
- **Visual direction** — the hybrid look chosen in [2.5D visual direction and battle presentation prototype](https://github.com/Kedy1ykh/pokemon_world/issues/13): GBA-era clarity for the battle UI, DS-era depth cues in the world, and HD-2D-style lighting and atmosphere, shown on a single full-screen view with no two-screen split. Detail lives in the ticket.
- **Open world / "Skyrim-style"** — free exploration with optional side quests, an optional main quest, and an optional league, where the player can ignore the main story. The world is **soft-open** (see below); side-quest density is decided in [Side-quest system and open-world narrative density](https://github.com/Kedy1ykh/pokemon_world/issues/22).
- **Soft-open** — the world's gate model: no region is locked by badges, story flags, or league progress, and the whole mainland is reachable on foot from the start. Fixed authored zone level bands make danger the only mainland barrier; a few special sites need field abilities. See [Open-world exploration, traversal, and soft gating](https://github.com/Kedy1ykh/pokemon_world/issues/12).
- **Level band** — the fixed authored range of wild-Pokémon and trainer levels for a zone, shown on the map and on entry; there is no level scaling. See [Open-world exploration, traversal, and soft gating](https://github.com/Kedy1ykh/pokemon_world/issues/12).
- **Field ability** — a permanent, always-on traversal upgrade earned by optional exploration rather than a move, item, party slot, or badge: Swim/Dive, Climb, and Glide, with a bike/dash baseline speed upgrade; there are no HMs and no ride-Pokémon system. Field abilities open the special sites that the soft-open gate names. See [Open-world exploration, traversal, and soft gating](https://github.com/Kedy1ykh/pokemon_world/issues/12).
- **Waypoint** — a discovered town, route stone, or visited landmark that can be a free fast-travel destination. Fast travel is pure navigation: it never triggers an encounter, resets world state, or duplicates a unique instance. See [Open-world exploration, traversal, and soft gating](https://github.com/Kedy1ykh/pokemon_world/issues/12).
- **Fog of war** — the unrevealed part of the map. Exploration, not story progress, reveals terrain and points of interest; landmarks are seen in the world before they are mapped, and there are no quest arrows or compass targets. See [Open-world exploration, traversal, and soft gating](https://github.com/Kedy1ykh/pokemon_world/issues/12).
- **Region-inspired zone** — an original zone on the new continent that draws motifs from classic regions without recreating a canon map. The 14 zone proposals are research inputs, not canon or decisions; the final count, names, and layout belong to [Continent geography, biomes, and region-inspired zones](https://github.com/Kedy1ykh/pokemon_world/issues/14).
- **Canonical reference** — Bulbapedia for Pokémon facts, categories, lore, and evolution details; PokeAPI and Showdown are data sources, with Bulbapedia as tiebreaker.

## Project and assets

- **PokéWorld** — the internal codename for this blueprint, repository, and map. Public builds use a neutral title that avoids Pokémon trade dress. See [Fan-project asset stance and distribution](https://github.com/Kedy1ykh/pokemon_world/issues/10).
- **Public build** — a released build of the game: a free, non-commercial static web build/PWA with no ads, donations, or paid distribution, carrying an unofficial/unaffiliated disclaimer, credits, and a takedown contact. See [Fan-project asset stance and distribution](https://github.com/Kedy1ykh/pokemon_world/issues/10).
- **Canon identity asset** — a Pokémon-owned element that defines the game's subject matter: species names, battle/dex sprites, and cries. Used as unlicensed fan-project material under accepted risk, never as licensed content. See [Fan-project asset stance and distribution](https://github.com/Kedy1ykh/pokemon_world/issues/10).
- **Asset tier** — the provenance/risk class of a third-party asset: **T0** original or open-licensed, **T1** canon identity (unlicensed Pokémon IP), **T2** community-licensed with attribution terms, **T3** ripped or unknown provenance. T0–T2 may ship; T3 never ships. See [Fan-project asset stance and distribution](https://github.com/Kedy1ykh/pokemon_world/issues/10).
- **Asset pack** — a replaceable bundle of assets addressed by stable logical IDs so it can be swapped or removed without changing game code. See [Fan-project asset stance and distribution](https://github.com/Kedy1ykh/pokemon_world/issues/10).
