# 17 — Gym, Elite Four, Champion, rival, and ordinary trainer teams

**Ticket:** [Gym, Elite Four, Champion, rival, and ordinary trainer teams](https://github.com/Kedy1ykh/pokemon_world/issues/40) · **Status:** resolved 2026-12-21

This note records the gym, League, rival, field-lead, and ordinary-trainer roster decisions accepted in the ticket. It is a design artifact, not implementation. The eight venue types, the **32** gym Pokémon, the **26** League Pokémon, the **6** field-lead Pokémon, the **15** fixed rival partners, and all **96** ordinary class rosters are fixed in the CSVs below.

Inputs: [Canonical roster and evolution inventory](https://github.com/Kedy1ykh/pokemon_world/issues/2), [Machine-readable Pokémon data sources and licensing](https://github.com/Kedy1ykh/pokemon_world/issues/3), [Alternate forms: acquisition, battle behavior, and Pokédex treatment](https://github.com/Kedy1ykh/pokemon_world/issues/18), [Habitat and acquisition design for all species](https://github.com/Kedy1ykh/pokemon_world/issues/19), [Progression, catching, and battle economy](https://github.com/Kedy1ykh/pokemon_world/issues/20), [Main quest premise, tone, and optional league](https://github.com/Kedy1ykh/pokemon_world/issues/11), [Side-quest system and open-world narrative density](https://github.com/Kedy1ykh/pokemon_world/issues/22), [Continent geography, biomes, and region-inspired zones](https://github.com/Kedy1ykh/pokemon_world/issues/14), [Battle ruleset and move/ability coverage](https://github.com/Kedy1ykh/pokemon_world/issues/15), [Continent layout, route graph, and point-of-interest list](https://github.com/Kedy1ykh/pokemon_world/issues/28), and the map.

**Artifacts:** [cast](17-cast.csv) · [gym teams](17-gym-teams.csv) · [League teams](17-league-teams.csv) · [field-lead team](17-field-lead-team.csv) · [rival teams](17-rival-teams.csv) · [trainer classes](17-trainer-classes.csv) · [trainer rosters](17-trainer-rosters.csv) · [validator](17-trainer-rosters-validate.py)

## 1. Battle cast

The gym leaders, Elite Four, and Champion are **thirteen new named battle-cast characters**: eight gym leaders, four Keepers, and the reigning Champion. They are distinct from the 27–30 supporting cast in [Supporting cast and NPC roster](https://github.com/Kedy1ykh/pokemon_world/issues/41) and from the core cast. The rival **Wren** and the **Concord field lead** are core-cast identities; the field lead's proper name and battle dialogue remain with main-quest content. All names are working names.

| Cast id | Name | Title | Side | Type | Venue |
|---|---|---|---|---|---|
| marlow | Marlow | Millkeeper | Gym | Normal | Hearthplain starter town |
| tansy | Tansy | Silk-weaver | Gym | Bug | Hollowheart treehouse town |
| maren | Maren | Lighthouse keeper | Gym | Water | Harborline city |
| kett | Kett | Signal foreman | Gym | Electric | Cinderworks industrial town |
| bram | Bram | Fossil prospector | Gym | Ground | Sunscar oasis town |
| rhea | Rhea | Springkeeper | Gym | Fire | Cinder Caldera hot-springs town |
| niv | Niv | Ice-fisher | Gym | Ice | Frostveil ice-fishing town |
| ciel | Ciel | Astronomer | Gym | Psychic | Cloudspire Observatory |
| hale | Hale | Keeper of Memory | Elite Four | Ghost | The Crown |
| rook | Rook | Keeper of Craft | Elite Four | Steel | The Crown |
| oriel | Oriel | Keeper of Oath | Elite Four | Dragon | The Crown |
| linnet | Linnet | Keeper of Wonder | Elite Four | Fairy | The Crown |
| tarn | Tarn | Champion of Troth | Champion | Mixed | The Crown |
| wren | Wren | League hopeful | Rival | — | Hearthplain starter town |
| concord-field-lead | the Concord field lead | Field lead | Core cast | — | The Reckoning (main quest) |

Each of the thirteen new named characters gets **one unique original overworld sprite and one unique original trainer battle sprite**. Wren and the field lead use core-cast sprites. Every gym leader, Keeper, Champion, and the rival has **one short pre-battle line and one short post-battle line** (two dialogue states, no staged scene). The field lead authors no dialogue here; both lines are blank and stay with the main-quest content.

**AI tiers:** gym leaders, Elite Four, Champion, and the field lead use **Boss AI** with the authored plan in the cast CSV. The rival uses the **Trainer AI** tier; the rival is not in the Boss tier list in [Battle ruleset and move/ability coverage](https://github.com/Kedy1ykh/pokemon_world/issues/15). Ordinary trainers use the Trainer AI tier. The field-lead battle is the one required main-quest battle and is explicitly a Boss-AI story battle in this ticket.

## 2. Gyms

The eight gyms are monotype, independent, and challengeable in any order. Every venue team sits at the top of the venue's zone band; sizes ramp 3/3/4/4/4/4/5/5. The type-to-venue mapping follows the local wild roster: Cinderworks has thirteen Electric lines and only a handful of Steel, and Skyreach has eleven-plus Psychic lines, so the industrial gym is Electric and the observatory gym is Psychic rather than Steel and Flying.

**Team construction:** each team is local-first (species available as a wild root or an evolution in the venue zone, admitted regional forms included), monotype with dual-type species allowed when they carry the leader's type, ordinary-only (no Legendary, Mythical, Ultra Beast, or Paradox), and uses no species repeated between gym teams. Every member has a fixed held item, ability, nature, and four moves; each team has one ace (the last slot) and a Boss battle plan. Stats are flat (31 IVs, 0 EVs); no Mega Evolution, Z-Moves, Dynamax/Gigantamax, or Terastallization.

| Venue (zone) | Type | Top level | Leader | Team (ace last) |
|---|---|---:|---|---|
| Hearthplain starter town | Normal | 10 | Marlow | Lillipup, Wooloo, **Eevee** |
| Hollowheart treehouse town (Glimmerwood) | Bug | 14 | Tansy | Butterfree, Beautifly, **Beedrill** |
| Harborline city | Water | 18 | Maren | Drizzile, Qwilfish, Alomomola, **Wartortle** |
| Cinderworks industrial town | Electric | 22 | Kett | Luxio, Magnemite, Togedemaru, **Raichu** |
| Sunscar oasis town | Ground | 26 | Bram | Mudbray, Donphan, Hippopotas, **Alolan Dugtrio** |
| Cinder Caldera hot-springs town | Fire | 28 | Rhea | Magby, Torkoal, Hisuian Growlithe, **Ceruledge** |
| Frostveil ice-fishing town | Ice | 36 | Niv | Alolan Ninetales, Alolan Sandslash, Galarian Darmanitan, Lapras, **Mamoswine** |
| Cloudspire Observatory (Skyreach Spires) | Psychic | 58 | Ciel | Alakazam, Reuniclus, Bronzong, Sigilyph, **Gardevoir** |

The five local forms used by the gyms are Alolan Dugtrio (Sunscar), Hisuian Growlithe (Cinder Caldera), and Alolan Ninetales, Alolan Sandslash, and Galarian Darmanitan (Frostveil). All are admitted forms from [Alternate forms: acquisition, battle behavior, and Pokédex treatment](https://github.com/Kedy1ykh/pokemon_world/issues/18). Each member's exact held item, ability, nature, four moves, and the leader's Boss plan are in [17-gym-teams.csv](17-gym-teams.csv) and [17-cast.csv](17-cast.csv). A gym victory awards its badge; badges gate League entry only.

## 3. Elite Four and Champion

The League is a fixed gauntlet at **The Crown**. The four Keepers are monotype, five Pokémon each, at ascending level anchors **55, 59, 63, and 67**; the Champion fields six Pokémon at levels 68–70 and is mixed-type. All are ordinary-only, Boss AI, with fixed held items, abilities, natures, moves, and an authored plan. The Champion's ace is Tyranitar.

| Order | Keeper | Type | Level | Team (ace last) |
|---:|---|---|---:|---|
| 1 | Hale, Keeper of Memory | Ghost | 55 | Mimikyu, Aegislash, Chandelure, Mismagius, **Gengar** |
| 2 | Rook, Keeper of Craft | Steel | 59 | Corviknight, Magnezone, Excadrill, Scizor, **Metagross** |
| 3 | Oriel, Keeper of Oath | Dragon | 63 | Garchomp, Salamence, Dragonite, Haxorus, **Dragapult** |
| 4 | Linnet, Keeper of Wonder | Fairy | 67 | Grimmsnarl, Clefable, Hatterene, Sylveon, **Togekiss** |
| 5 | Tarn, Champion of Troth | Mixed | 68–70 | Rotom (68), Milotic (69), Lucario (69), Goodra (69), Volcarona (69), **Tyranitar (70)** |

The eight gym teams, the four Keeper teams, the Champion's team, and the field-lead team share no species with each other; the rival's fixed-partner lines are the only repeated species and repeat only along their own evolution lines across the five rival battles.

## 4. Rival

**Wren** is the friendly same-town peer: league-mad, future-facing, and a foil to the main quest's bargain. The five rival battles are optional League milestones at **0, 2, 4, 6, and 8 badges**, at levels **5, 16, 27, 39, and 55**, with team sizes **2, 3, 4, 5, and 6**. The final battle sits at the League gate after the eighth badge. Each rival battle awards the doubled prize from [Progression, catching, and battle economy](https://github.com/Kedy1ykh/pokemon_world/issues/20); rival battles do not rematch.

Wren's **starter** is always the ace (last slot). It is the rival's separately rolled starter from [Starter randomizer and selection experience](https://github.com/Kedy1ykh/pokemon_world/issues/16): its species is whatever the rival's roll gives it, it is taken to the highest level-up evolution legal at the battle level, its ability and nature come from the roll, and its moves are the best four level-up moves available at or below the battle level. The starter holds no item. The remaining slots are **fixed partners** that evolve along their own lines:

| Battle | Badges | Level | Size | Fixed partners |
|---:|---:|---:|---:|---|
| 1 | 0 | 5 | 2 | Pidgey |
| 2 | 2 | 16 | 3 | Pidgey, Herdier |
| 3 | 4 | 27 | 4 | Pidgeotto, Herdier, Dubwool |
| 4 | 6 | 39 | 5 | Pidgeot, Stoutland, Dubwool, Talonflame |
| 5 | 8 | 55 | 6 | Pidgeot, Stoutland, Dubwool, Talonflame, Diggersby |

The fixed partners' exact items, abilities, natures, and moves are in [17-rival-teams.csv](17-rival-teams.csv); the first two battles are itemless and the partners carry fixed items from battle 3 onward. The rival's starter placeholder is recorded in the same CSV; it is not one of the 15 fixed partners.

## 5. Ordinary trainer classes

There are **twelve original Troth classes**, each with four **tier rosters** aligned to the existing T1–T4 shop tiers and **base** and **rematch** versions:

| Class id | Class | Role | Flavour |
|---|---|---|---|
| ridgewalker | Ridgewalker | Back-country traveler | Knows every pass in Troth and carries a weather rock. |
| campsite-keeper | Campsite keeper | Rest-stop keeper | Runs the roadside camps; feeds travelers and battles strays. |
| angler | Angler | Fisher | Fishes the rivers, lakes, and harbor walls. |
| concord-surveyor | Concord surveyor | Surveyor | Surveys routes for the Concord's infrastructure work. |
| archive-student | Archive student | Student | Studies at Harborline Academy; bright, curious, and prone to over-teaching. |
| field-naturalist | Field naturalist | Naturalist | Observes Troth's flora and fauna with a battered sketchbook. |
| relic-collector | Relic collector | Collector | Hunts Wayfarer relics and old stones. |
| duelist | Duelist | Road duelist | Battle-hungry road duelist who tests every passer-by. |
| road-carrier | Road carrier | Courier | Couriers on the shrine-roads; fast, load-bearing, and always late. |
| storyteller | Storyteller | Tale-teller | Collects and performs old tales at firesides. |
| shrine-pilgrim | Shrine pilgrim | Pilgrim | Walks the old waystone roads. |
| tinker | Tinker | Repairer | Repairs clocks, lamps, and rail fittings. |

**Roster model.** Each class has a T1, T2, T3, and T4 base roster and rematch roster: **96 rosters / 288 roster rows** in [17-trainer-rosters.csv](17-trainer-rosters.csv). Base sizes are 2/2/3/3 and rematch sizes are 3/3/4/4. Base rosters use the zone band high − 2; rematch rosters use the zone band high, still inside the band. Species are drawn from the tier's zone wild roots and evolutions, are ordinary-only, use default forms, are legal at the tier's minimum base/rematch level, and are not repeated within a roster. The content layer places individual trainers and picks the tier roster from the zone's existing shop tier; per-appearance placement stays below this map's layout layer.

**Derived fields.** Ordinary trainers derive their movesets as the last four level-up moves available at or below the battle level, use the first non-hidden ability, and have the neutral Hardy nature. Only T2, T3, and T4 rematch rosters carry a held item: one type-boosting item for the ace's primary type, on the ace (the last slot). Base rosters and T1 rematches are itemless. No other held-item rule applies to ordinary trainers.

**Rematches.** The first battle uses the base roster. After resting at a healing point, each defeated ordinary trainer is rematchable once per rest using the rematch roster, at levels inside the same zone band, with the same prize formula; further rests allow further rematches. Ordinary trainers are optional, visible, and interaction-started. They use Trainer AI. Side-quest trainer battles and mini-bosses draw from these classes; mini-boss identities and teams remain with side-quest content per [Side-quest system and open-world narrative density](https://github.com/Kedy1ykh/pokemon_world/issues/22).

Example — **Ridgewalker**:

| Tier | Base | Rematch |
|---|---|---|
| T1 | Wooper, Doduo | Wooper, Doduo, Rookidee |
| T2 | Sandshrew, Starly | Sandshrew, Staravia, Rhyhorn |
| T3 | Dwebble, Nosepass, Swinub | Dwebble, Nosepass, Swinub, Lileep |
| T4 | Golem, Rhydon, Steelix | Golem, Rhydon, Steelix, Aerodactyl |

Each class gets one shared original overworld sprite and one shared original trainer battle sprite. No class has bespoke per-instance art or authored dialogue beyond battle framing.

## 6. The required field-lead battle

The Concord field lead's one required main-quest battle uses a fixed six-Pokémon ordinary team at levels 46–48 with Boss AI and an authored plan:

**Galvantula (46), Crobat (46), Gyarados (47), Steelix (47), Conkeldurr (48), Copperajah (48, ace).**

Exact items, abilities, natures, and moves are in [17-field-lead-team.csv](17-field-lead-team.csv); the Boss plan is in [17-cast.csv](17-cast.csv). The battle is part of the optional main quest, is completable with zero badges, and uses no new battle rules. The field lead's proper name and battle dialogue remain with main-quest content.

The six side-quest mini-bosses (2–4 ordinary, non-Legendary Pokémon at the top of the zone band, Boss AI) remain with side-quest content and draw from the ordinary class rosters; no mini-boss identity or team is authored in this ticket.

## 7. Prize and rematch facts

The prize facts from [Progression, catching, and battle economy](https://github.com/Kedy1ykh/pokemon_world/issues/20) are unchanged: **50₽ × the highest level on the trainer's team**, doubled for gym leaders, Elite Four, Champion, and rival battles; the same amount on rematches; no wagers, Battle Points, crafting, auctions, or haggling. Gym leaders, Elite Four, Champion, rival battles, and the field-lead battle are one-time battles with no rematch (the doubled prize applies on the one win). Ordinary trainers rematch after rest as described above. A whiteout costs no money or items.

## 8. Counts and presentation budget

| Item | Count |
|---|---:|
| New named battle cast (8 gym leaders + 4 Keepers + Champion) | 13 |
| Unique new human sprites for that cast (overworld + trainer battle) | 26 |
| Ordinary trainer classes | 12 |
| Shared class sprites (overworld + trainer battle) | 24 |
| Gym team Pokémon | 32 |
| League Pokémon (4 × 5 + 6) | 26 |
| Field-lead Pokémon | 6 |
| Fixed rival partners across five battles | 15 |
| Variable rival starter slots | 5 |
| Ordinary class rosters (12 classes × 4 tiers × base/rematch) | 96 |
| Ordinary roster rows | 288 |
| Authored fixed boss/rival Pokémon (32 + 26 + 6 + 15) | 79 |
| Short pre/post battle lines (gyms, Elite Four, Champion, rival) | 28 |

The field lead uses core-cast sprites and contributes no dialogue here. The ordinary classes add 24 shared sprites, bringing the new human art count in this ticket to 50 sprites; the rival and field lead use core-cast sprites counted elsewhere. No new species, forms, zones, sub-areas, lairs, or Seam layers are added, and no move, ability, item, or species is created.

## 9. Validation and handoffs

`python3 research/17-trainer-rosters-validate.py` passes. It checks cast counts and uniqueness; gym sizes, top levels, types, local sourcing, ordinary-only species, held items, abilities, natures, four legal moves, no repeated gym species, one ace, and Boss AI plans; League sizes/levels/types/order and the Champion's six; the field-lead team; the five rival battles, starter placeholder, fixed partners, levels, and prizes' structural inputs; and all 96 class rosters (sizes, tiers, local sourcing, legality at the tier minimums, items, and class metadata). Move, ability, and nature legality are checked against the pinned Showdown snapshot used by the map (`research/_sources/data-sources/showdown_dump.json`, gitignored); the remaining checks use the committed roster, evolution, wild-level, item, and move tables. If the snapshot is absent the validator exits with an instruction to fetch it.

Handoffs:

- [Pokémon and battle data model](https://github.com/Kedy1ykh/pokemon_world/issues/24): the team data references the species, forms, moves, and items defined there; this pack supplies the roster content and the fixed ability/nature/move fields.
- [Side-quest system and open-world narrative density](https://github.com/Kedy1ykh/pokemon_world/issues/22): side-quest trainer battles use the twelve classes; mini-bosses draw from the class rosters, with identities and teams left to side-quest content.
- [First-hour route and tutorial content](https://github.com/Kedy1ykh/pokemon_world/issues/30): the first-hour trainers draw from the twelve classes and their T1 rosters.
- [Supporting cast and NPC roster](https://github.com/Kedy1ykh/pokemon_world/issues/41): the thirteen named battle-cast characters are outside the 27–30 supporting cast; Wren and the field lead are core cast.
- [Controls, menus, accessibility, and presentation](https://github.com/Kedy1ykh/pokemon_world/issues/26) and [Battle animation, catch sequence, and feedback](https://github.com/Kedy1ykh/pokemon_world/issues/29): the trainer battle sprites and League/Champion cue mapping use this cast; the presentation budgets are the two shared class sprites and the unique named sprites above.
- Content authoring: ordinary trainer placement, gym/League/field-lead dialogue scripts beyond the short lines here, the field lead's proper name, and mini-boss teams remain content-layer work. No implementation ticket is added to the map.
