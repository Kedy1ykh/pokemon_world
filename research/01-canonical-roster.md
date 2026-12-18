# Canonical roster and evolution inventory — findings

Ticket: [`01-canonical-roster.md`](https://github.com/Kedy1ykh/pokemon_world/issues/2) · Research date: 2026-12-18 · Scope: research only, no implementation.

**Deliverables**

- Machine-readable roster: [`01-roster.csv`](01-roster.csv) — 1,025 species rows + 57 canonical regional-form rows + 1 borderline row (White-Striped Basculin) = 1,083 rows.
- This narrative.

**Method and sources**

- **PokeAPI (live, fetched 2026-12-18)**: `/pokemon-species` (reports `count: 1025`), per-species records, all 540 evolution chains, all 1,351 `/pokemon` form records. PokeAPI was treated as the structured primary dataset for names, types, genera, National Dex numbers, chain topology, and form records.
- **Bulbapedia (snapshot/rendered, fetched 2026-12-18)**: plain requests are blocked by Cloudflare. Pages were read through `https://r.jina.ai/<URL>` or fresh Wayback Machine snapshots dated 2026-11-05 to 2026-12-17. Wayback snapshot URLs are listed in Sources. Bulbapedia is authoritative for classifications (Legendary/Mythical/Ultra Beast/Paradox), regional forms, baby status, baby/regional definitions, and game-count context.
- **Cross-checks**: Bulbapedia classification name lists were parsed and compared against PokeAPI flags (see §3 and §8). Counts below are unless noted PokeAPI-derived and Bulbapedia-confirmed.
- **Not verified / limits**: individual evolution-method strings in the CSV are PokeAPI's raw condition strings, not independently checked species-by-species against Bulbapedia. Some PokeAPI method entries are version-specific or contain game-specific quirks. Treat the CSV as a build-ready **first pass** for the evolution graph; the caveats in §5.4 and §8 apply.

---

## 1. Headline counts

| Measure | Count | Basis / notes |
|---|---:|---|
| National Pokédex species in locked scope (#0001–#1025) | **1,025** | PokeAPI `/pokemon-species` count; matches map scope |
| Legendary (Bulbapedia category) | **71** | Bulbapedia article states 71; PokeAPI `is_legendary` = 71, identical lists |
| Mythical (Bulbapedia category) | **23** | Bulbapedia article states 23; PokeAPI `is_mythical` = 23, identical lists |
| Ultra Beasts | **11** | Bulbapedia Ultra Beast article: 7 in Sun/Moon + 4 in USUM = 11 (Necrozma excluded; "12 if Necrozma were included in some media") |
| Paradox Pokémon (non-Legendary) | **20** | 10 ancient + 10 future; Bulbapedia lists these under Paradox Pokémon |
| Legendary + Paradox | **2** | Koraidon #1007 and Miraidon #1008 are both Legendary and Paradox |
| Ordinary species | **900** | 1,025 − 71 − 23 − 11 − 20 |
| Regional-form species | **54** | Bulbapedia Regional form: "54 Pokémon currently have regional forms" |
| Regional forms (canonical) | **57** | Bulbapedia Regional form: "57 regional forms currently exist in total"; Meowth has 2, Tauros has 3 |
| Regional forms incl. White-Striped Basculin | **55 species / 58 forms** | Bulbapedia's "sometimes counted" figure |
| Baby Pokémon | **19** | Bulbapedia Baby Pokémon: "Out of 19 baby Pokémon…"; PokeAPI chain `is_baby` = same 19 |
| Basic (first-stage) species, corrected | **541** | 1,025 − 484 species with a real pre-evolution. PokeAPI naive topology gives 540 because of the Phione→Manaphy artifact |
| Real evolution links (species→species) | **484** | PokeAPI merged links = 485; remove the Phione→Manaphy artifact |
| Species with ≥1 evolution (all stages) | **484** | Same as links, since each evolved species has one pre-evolution |
| Basic species with ≥1 evolution (species level) | **340** | Of which 336 are non-Legendary/non-Mythical (the starter-rule starting point) |
| Branching species (immediate children > 1) | **19** | 14 are Basic, non-baby, non-Legendary/Mythical |
| Cross-generational relationships | **70 links** | 53 forward evolutions (earlier gen → later gen) + 17 baby pre-evolutions (later gen → earlier gen) |
| Starter-eligible pool, literal rule | **336** | Non-Legendary/non-Mythical Basic species with ≥1 evolution (includes 19 babies, Poipole, and 3 regional-only evolvers) |
| Starter-eligible pool, recommended ruling | **313** (or **312** if Basculin is excluded) | Excludes babies, Poipole, and species whose default form cannot evolve (§6) |

Legendary and Mythical by generation (both PokeAPI flags and Bulbapedia lists agree):

| Gen | I | II | III | IV | V | VI | VII | VIII | IX | Total |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Legendary | 4 | 5 | 8 | 9 | 9 | 3 | 11 | 11 | 11 | **71** |
| Mythical | 1 | 1 | 2 | 5 | 4 | 3 | 5 | 1 | 1 | **23** |

Species by generation (#0001–#1025): I 151, II 100, III 135, IV 107, V 156, VI 72, VII 88, VIII 96, IX 120. Sum = 1,025.

---

## 2. Authority conflict: 1,025 vs 1,028 / 1,029 — **needs a scope ruling**

The locked map scope says "1,025 National Pokédex species through Generation IX". That is exactly what PokeAPI serves. Bulbapedia's live pages are now ahead of it:

- Bulbapedia's National Pokédex list says: **"As of Pokémon Day 2026, there are 1028 Pokémon in total."** It then has a Generation X section listing three newly revealed species with **unnumbered `#????`** entries: **Browt** (Grass), **Pombon** (Fire), **Gecqua** (Water) — the Gen X first partners. The Gen X / Winds and Waves pages state the games release in **2027** and that these three were the only all-new species revealed at the 2026 Pokémon Day presentation.
- Bulbapedia's **Legendary** and **Mythical** articles both say **"Of the 1029 Pokémon species…"** (71 Legendary / 23 Mythical). That conflicts with the National Dex list's 1,028. I found no fourth Gen X species in Bulbapedia's Gen X or Winds and Waves "New Pokémon" sections, so **1,028 is the consistent count of known species; 1,029 is a page-level discrepancy** on those two articles and should not be treated as a roster fact.
- PokeAPI remains at 1,025 and has not ingested Gen X.

**Implication / recommendation:** Keep the locked roster at **#0001–#1025 (Gen I–IX)**. Gen X species are unreleased, unnumbered, and outside the map's locked scope. Define "full Pokédex" as #0001–#1025 (plus whatever regional-form rule the completion ticket adopts), and record Gen X as out-of-scope future content. If the map instead wants "current roster", the ceiling would become 1,028+ and PokeAPI would no longer be a sufficient data source. This is a decision for the completion ticket, not silently resolved here.

---

## 3. Classification (Legendary, Mythical, Ultra Beast, Paradox, ordinary)

Bulbapedia and PokeAPI agree exactly on Legendary and Mythical membership (71 and 23, same names); PokeAPI does not carry Ultra Beast or Paradox flags, so those were added from Bulbapedia.

- **Legendary (71)** — by gen: I Articuno/Zapdos/Moltres/Mewtwo; II Raikou/Entei/Suicune/Lugia/Ho-Oh; III Regirock/Regice/Registeel/Latias/Latios/Kyogre/Groudon/Rayquaza; IV Uxie/Mesprit/Azelf/Dialga/Palkia/Heatran/Regigigas/Giratina/Cresselia; V Cobalion/Terrakion/Virizion/Tornadus/Thundurus/Reshiram/Zekrom/Landorus/Kyurem; VI Xerneas/Yveltal/Zygarde; VII Type: Null/Silvally/Tapu Koko/Tapu Lele/Tapu Bulu/Tapu Fini/Cosmog/Cosmoem/Solgaleo/Lunala/Necrozma; VIII Zacian/Zamazenta/Eternatus/Kubfu/Urshifu/Regieleki/Regidrago/Glastrier/Spectrier/Calyrex/**Enamorus**; IX Wo-Chien/Chien-Pao/Ting-Lu/Chi-Yu/Koraidon/Miraidon/**Okidogi/Munkidori/Fezandipiti**/Ogerpon/Terapagos.
- **Mythical (23)**: Mew, Celebi, Jirachi, Deoxys, Phione, Manaphy, Darkrai, Shaymin, Arceus, Victini, Keldeo, Meloetta, Genesect, Diancie, Hoopa, Volcanion, Magearna, Marshadow, Zeraora, Meltan, Melmetal, Zarude, Pecharunt.
- **Enamorus is Legendary, not Mythical** in Bulbapedia's current classification (and PokeAPI agrees: `is_legendary=true`, `is_mythical=false`). It is the Gen VIII Legendary #905.
- **Loyal Three (Okidogi, Munkidori, Fezandipiti) are Legendary**, not merely "boss" Pokémon; they are counted in Bulbapedia's 71 and in PokeAPI. **Ogerpon and Terapagos are Legendary**; **Pecharunt is Mythical**.
- **Ultra Beasts (11)**: Nihilego #0793, Buzzwole #0794, Pheromosa #0795, Xurkitree #0796, Celesteela #0797, Kartana #0798, Guzzlord #0799 (Sun/Moon); Poipole #0803, Naganadel #0804, Stakataka #0805, Blacephalon #0806 (USUM). Bulbapedia explicitly separates them from Legendary ("classified differently from Legendary Pokémon"). **Necrozma is not counted**; the article notes "12 if Necrozma were included in some media."
- **Paradox (20 non-Legendary)**: Ancient — Great Tusk #0984, Scream Tail #0985, Brute Bonnet #0986, Flutter Mane #0987, Slither Wing #0988, Sandy Shocks #0989, Roaring Moon #1005, Walking Wake #1009, Gouging Fire #1020, Raging Bolt #1021. Future — Iron Treads #0990, Iron Bundle #0991, Iron Hands #0992, Iron Jugulis #0993, Iron Moth #0994, Iron Thorns #0995, Iron Valiant #1006, Iron Leaves #1010, Iron Boulder #1022, Iron Crown #1023. **Koraidon #1007 and Miraidon #1008** are also Paradox Pokémon but are Legendary; they are counted in the 71 Legendary, not the 20.
- **Tension to record for the quest/one-per-save ticket:** the map says "Ultra Beasts and Paradox Pokémon are rare and repeatable, not Legendary", while also defining "Legendary" as Bulbapedia's Legendary + Mythical categories. Koraidon/Miraidon are both Paradox and Legendary under Bulbapedia, so they should follow the Legendary one-per-save/story rule unless explicitly carved out. The other 20 Paradox, 11 Ultra Beasts, and (per Bulbapedia) Necrozma's case do not count as Legendary.

---

## 4. Regional forms and regional evolutions

Canonical Bulbapedia figure (Regional form page, snapshot 2026-12-09): **"54 Pokémon currently have regional forms, and 57 regional forms currently exist in total (55 and 58, respectively, if White-Striped Basculin is counted as a regional form). Apart from Meowth and Tauros, which have two and three respectively, each Pokémon with a regional form has only one."**

Breakdown of the 57 canonical forms (these are the 57 rows in the CSV):

| Region | Forms | Species | Notes |
|---|---:|---:|---|
| Alolan (Gen VII) | 18 | 18 | All 18 Alolan forms; Pikachu caps and Totem forms excluded |
| Galarian (Gen VIII) | 19 | 19 | Includes Galarian Darmanitan once (Standard/Zen Modes are form differences of it) |
| Hisuian (Gen VIII, Legends: Arceus) | 16 | 16 | All Hisuian forms; includes the three Hisuian starter finals |
| Paldean (Gen IX) | 4 | 2 | Tauros Combat/Blaze/Aqua Breeds (3) + Paldean Wooper (1) |
| **Total** | **57** | **54** | Meowth is the one species with two regional forms (Alolan + Galarian), hence 54 unique species |

- **No regional forms exist beyond Alolan/Galarian/Hisuian/Paldean** as of the 2026-12-09 revision. Bulbapedia's regional form page lists only these four regions.
- **White-Striped Basculin**: Bulbapedia lists it separately as "sometimes considered a regional form" and excludes it from 54/57. It is Hisuian in origin, is a form of Basculin, and evolves into Basculegion. **Ruling needed** whether it counts as a regional form / regional starter line. Including it yields 55 species / 58 forms.
- **Darmanitan**: Galarian Darmanitan has Standard Mode (Ice) and Zen Mode (Ice/Fire); Bulbapedia counts Galarian Darmanitan as one regional form. PokeAPI exposes both `darmanitan-galar-standard` and `darmanitan-galar-zen`; the CSV has one regional row (Standard) plus a note with Zen Mode's Ice/Fire typing.
- **Tauros**: Bulbapedia counts three Paldean regional forms (Combat, Blaze, Aqua Breed); the CSV has three rows.
- **Not regional forms** (do not include in the 54/57 count): Pikachu caps/cosplay, Totem forms, partner forms, Bloodmoon Ursaluna (special Kitakami form, Normal/Ground like regular Ursaluna, not a regional form), White-Striped Basculin (borderline), convergent species (Wiglett/Wugtrio etc. are separate species), and all Mega/Gigantamax/battle-only forms. Bulbapedia's regional form page explicitly distinguishes Bloodmoon Ursaluna, convergent species, and pre-Gen-VII purely aesthetic area variants.
- **Regional Evolutions (new species that require a regional form)**: Bulbapedia's Regional Evolutions table lists **9 new species**:
  - Perrserker #0863 ← Galarian Meowth
  - Sirfetch'd #0865 ← Galarian Farfetch'd
  - Mr. Rime #0866 ← Galarian Mr. Mime
  - Cursola #0864 ← Galarian Corsola
  - Obstagoon #0862 ← Galarian Linoone
  - Runerigus #0867 ← Galarian Yamask
  - Overqwil #0904 ← Hisuian Qwilfish
  - Sneasler #0903 ← Hisuian Sneasel
  - Clodsire #0980 ← Paldean Wooper
- **Regional forms of existing species** are also obtained through form-specific or region-conditioned evolutions. Bulbapedia's regional evolutions table lists the alternate species; the full form-to-form links are in the CSV's regional rows. Key patterns:
  - Regional pre-evolution → regional evolution: Alolan Rattata→Raticate, Sandshrew→Sandslash, Vulpix→Ninetales, Diglett→Dugtrio, Meowth→Persian, Geodude→Graveler→Golem, Grimer→Muk; Galarian Ponyta→Rapidash, Zigzagoon→Linoone, Darumaka→Darmanitan, Slowpoke→Slowbro/Slowking; Hisuian Growlithe→Arcanine, Voltorb→Electrode, Zorua→Zoroark, Sliggoo→Goodra.
  - Non-regional pre-evolution evolves into a regional form under region conditions: Pikachu→Alolan Raichu, Exeggcute→Alolan Exeggutor, Cubone→Alolan Marowak (Alola); Koffing→Galarian Weezing, Mime Jr.→Galarian Mr. Mime (Galar); Cyndaquil→Quilava→**Hisuian** Typhlosion, Oshawott→Dewott→**Hisuian** Samurott, Rowlet→Dartrix→**Hisuian** Decidueye, Petilil→Hisuian Lilligant, Rufflet→Hisuian Braviary, Goomy→Hisuian Sliggoo, Bergmite→Hisuian Avalugg (Hisui).
  - Regional form → new species: the 9 above, plus White-Striped Basculin→Basculegion (borderline).
- PokeAPI's evolution chains now carry `required_pokemon_form` / `evolved_pokemon_form` / `region` fields for most of these, which is what the CSV regional rows use. Some PokeAPI conditions are version-specific or include newer-game alternatives (e.g., Galarian Yamask → Runerigus also at Lumiose City from Legends: Z-A; Eevee → Leafeon/Glaceon listed with older location rocks plus Leaf/Ice Stones). Treat these as raw data, not final game design.
- **Implication for the starter rule**: 21 regional forms are themselves Basic and evolve (20 unique species; Meowth has two). They are not separate species. Recommend keeping the starter pool species-based and deciding these as evolution outcomes/regional variants rather than independent starter candidates.

---

## 5. Evolution graph

### 5.1 Topology

- **Real evolution links: 484**; **species with a pre-evolution: 484**; **first-stage species: 541**.
- PokeAPI's raw chain topology gives 485 links / 540 first-stage species because it structurally places **Phione → Manaphy** with **no evolution details** (`evolution-chain/250`). Bulbapedia is explicit: Phione "is not known to evolve into or from any other Pokémon"; Manaphy's offspring are Phione, "which do not evolve into Manaphy." **This is a PokeAPI data artifact, not an evolution.** The CSV excludes it from both species' evolution data and notes it on both rows.
- PokeAPI chain walk also shows 485 edges if the artifact is counted; all other 484 links have real evolution details.

### 5.2 Branching families

**19 species have more than one immediate evolution.** 14 are Basic, non-baby, non-Legendary/Mythical (i.e., potential starter roots):

- Eevee (8: Vaporeon, Jolteon, Flareon, Espeon, Umbreon, Leafeon, Glaceon, Sylveon)
- Applin (3: Flapple, Appletun, Dipplin)
- Scyther (Scizor, Kleavor)
- Meowth (Persian, Perrserker — Perrserker requires Galarian Meowth)
- Slowpoke (Slowbro, Slowking — Galarian forms are separate regional branches)
- Wooper (Quagsire, Clodsire — Clodsire requires Paldean Wooper)
- Sneasel (Weavile, Sneasler — Sneasler requires Hisuian Sneasel)
- Wurmple (Silcoon, Cascoon)
- Nincada (Ninjask, Shedinja — Shedinja is the special "shed" branch)
- Snorunt (Glalie, Froslass)
- Clamperl (Huntail, Gorebyss — both trade)
- Burmy (Wormadam, Mothim — gender-based; Wormadam form depends on Burmy cloak)
- Yamask (Cofagrigus, Runerigus — Runerigus requires Galarian Yamask)
- Charcadet (Armarouge, Ceruledge)
- Also branching but not eligible starter roots: Gloom (Vileplume/Bellossom), Poliwhirl (Poliwrath/Politoed), Kirlia (Gardevoir/Gallade), Tyrogue (Hitmonlee/Hitmonchan/Hitmontop; baby), Cosmoem (Solgaleo/Lunala; Legendary).

### 5.3 Cross-generational relationships

- **70 cross-generation links**: **53 forward evolutions** (earlier-gen species → later-gen species) and **17 pre-evolutions** (a later-gen baby → earlier-gen evolved form: Pichu→Pikachu, Cleffa→Clefairy, Igglybuff→Jigglypuff, Tyrogue→Hitmonlee/Hitmonchan, Smoochum→Jynx, Elekid→Electabuzz, Magby→Magmar, Azurill→Marill, Wynaut→Wobbuffet, Budew→Roselia, Chingling→Chimecho, Bonsly→Sudowoodo, Mime Jr.→Mr. Mime, Happiny→Chansey, Munchlax→Snorlax, Mantyke→Mantine).
- Forward examples include: Golbat→Crobat, Gloom→Bellossom, Meowth→Perrserker, Primeape→Annihilape, Slowpoke→Slowking, Magneton→Magnezone, Farfetch'd→Sirfetch'd, Onix→Steelix, Chansey→Blissey, Seadra→Kingdra, Mr. Mime→Mr. Rime, Scyther→Scizor/Kleavor, Electabuzz→Electivire, Magmar→Magmortar, Eevee→Espeon/Umbreon/Leafeon/Glaceon/Sylveon, Porygon→Porygon2→Porygon-Z, Togetic→Togekiss, Aipom→Ambipom, Wooper→Clodsire, Murkrow→Honchkrow, Misdreavus→Mismagius, Girafarig→Farigiraf, Dunsparce→Dudunsparce, Gligar→Gliscor, Qwilfish→Overqwil, Sneasel→Weavile/Sneasler, Ursaring→Ursaluna, Piloswine→Mamoswine, Corsola→Cursola, Stantler→Wyrdeer, Linoone→Obstagoon, Kirlia→Gallade, Nosepass→Probopass, Roselia→Roserade, Dusclops→Dusknoir, Snorunt→Froslass, Basculin→Basculegion, Yamask→Runerigus, Bisharp→Kingambit, Applin→Dipplin, Duraludon→Archaludon.
- The full 70-link list with generation pair and method strings is in the CSV (and can be filtered by `pre_evolution`/`evolutions`).

### 5.4 Evolution methods (PokeAPI raw)

- PokeAPI's chains contain **702 method entries** (including version/form variants) across the links. Trigger entries: `level-up` 490, `use-item` 92, `spin` 63 (Alcremie forms), `trade` 31, plus 16 one-off special triggers (`use-move` 2, `recoil-damage` 2, `take-damage` 2, `in-battle-level-up` 2, `three-critical-hits` 1, `strong-style-move` 1, `agile-style-move` 1, `shed` 1, `three-defeated-bisharp` 1, `meltan-candies` 1, `tower-of-darkness` 1, `tower-of-waters` 1, `gimmighoul-coins` 1).
- **Trade**: appears on 31 method entries; **10 species have trade as the only listed evolution method**: Seadra (Kingdra), Clamperl (Huntail/Gorebyss), Boldore (Gigalith), Gurdurr (Conkeldurr), Karrablast (Escavalier), Shelmet (Accelgor), Spritzee (Aromatisse), Swirlix (Slurpuff), Phantump (Trevenant), Pumpkaboo (Gourgeist). Another 15 species have trade as one option among others (Poliwhirl, Kadabra, Machoke, Graveler, Slowpoke, Haunter, Onix, Rhydon, Scyther, Electabuzz, Magmar, Porygon, Porygon2, Feebas, Dusclops). Bulbapedia's Trade Evolution article notes that **in Pokémon Legends: Arceus, trading is not required for trade evolutions**, which is precedent for a single-player rework (e.g., an offline item or link-cable analogue).
- **Friendship**: 20 method entries (e.g., baby evolutions, Eevee→Espeon/Umbreon/Sylveon, Riolu→Lucario, etc.).
- **Location / special rock**: 31 location entries and 12 `near_special_rock` entries; **time of day** 89; **held item** 84; **known move** 16; **gender** 14; **beauty** 3 (Feebas→Milotic line); **affection** 1; **rain** 2 (Sliggoo→Goodra); **upside-down** 1 (Inkay→Malamar); **party species/type** etc.
- **Special one-offs** worth explicit design rulings: Inkay level-up upside down; Alcremie spin + sweet/cream (63 forms); Tandemaus→Maushold family-of-three vs family-of-four (1%/99%, `in-battle-level-up`); Nincada→Shedinja (`shed`); Bisharp→Kingambit (three defeated Bisharp); Gimmighoul→Gholdengo (998/999 coins); Meltan→Melmetal (candies); Kubfu→Urshifu (Tower of Darkness/Waters or scrolls); Galarian Yamask→Runerigus (take damage at Dusty Bowl, and Lumiose City in newer data); Basculin→Basculegion (recoil damage, male/female); Farfetch'd→Sirfetch'd (three critical hits in one battle); Stantler→Wyrdeer (agile-style Psyshield Bash 20 times); Bergmite/Goomy/etc. region conditions.
- **Region-conditioned evolutions (`region` field, 13 edges)** are not portable to a single new continent without a design ruling. Examples: Pikachu→Alolan Raichu, Exeggcute→Alolan Exeggutor, Cubone→Alolan Marowak, Koffing→Galarian Weezing, Mime Jr.→Galarian Mr. Mime, and all Hisuian starter/final evolutions (Cyndaquil line → Hisuian Typhlosion, Oshawott line → Hisuian Samurott, Rowlet line → Hisuian Decidueye, Petilil → Hisuian Lilligant, Rufflet → Hisuian Braviary, Goomy line → Hisuian Sliggoo/Goodra, Bergmite → Hisuian Avalugg). The game must map these to new-continent locations/items or special conditions if it wants all regional forms obtainable.
- **Caveat:** PokeAPI's `condition_expression` / method strings are raw data (e.g., Tandemaus' EC parity, Eevee's multiple old location rocks). Before implementation, each method should be confirmed against the species' Bulbapedia page or the Bulbapedia evolution page. The CSV is intended to make that audit tractable, not to be final tuned rules.

---

## 6. Starter-eligible pool under the ticket rule

Rule: **any non-Legendary, non-Mythical Basic species with at least one evolution.** "Basic" = no pre-evolution (first stage of its family). The literal rule yields **336**. The count is sensitive to three rulings:

| Interpretation | Count | What it includes/excludes |
|---|---:|---|
| **A. Literal, species level** — Basic, non-Legendary/non-Mythical, any evolution in the species' chain (including evolutions that require a regional form) | **336** | Includes 19 baby Pokémon; includes **Poipole** #0803 (Ultra Beast, not L/M); includes **Farfetch'd, Corsola, Qwilfish** (only evolve via regional forms); includes **Basculin** (only White-Striped evolves, and PokeAPI does not flag that method as regional) |
| B. Exclude baby Pokémon from A | **317** | −19 babies |
| C. Exclude baby Pokémon **and Ultra Beasts** from A | **316** | −Poipole; this is the cleanest "non-L/M, non-baby, non-UB" species-level count |
| D. Default form must be able to evolve (regional-form-only evolutions do not count), still incl. babies | **333** | −Farfetch'd, Corsola, Qwilfish |
| E. **Recommended ruling**: default form can evolve + exclude babies + exclude Poipole | **313** | Matches D −19 babies −Poipole |
| F. Same as E but also exclude **Basculin** (only White-Striped Basculin evolves) | **312** | Requires deciding White-Striped Basculin is a regional-form gimmick for starter purposes |

**Recommendation for the ticket:** adopt **E = 313**, with **Basculin** explicitly flagged (312 if excluded) and **Poipole** explicitly excluded as an Ultra Beast. This keeps the pool to ordinary, non-baby, non-UB species whose default form has a real evolution path. If the map prefers the most literal wording, the number is **336** and the same exclusions must be listed as rulings; do not quote 336 as the de facto pool without deciding babies, Poipole, and regional-only evolvers.

**Exclusions and rulings needed**

1. **Legendary/Mythical Basic species with ≥1 evolution (4):** Type: Null #0772 → Silvally, Cosmog #0789 → Cosmoem → Solgaleo/Lunala, Meltan #0808 → Melmetal, Kubfu #0891 → Urshifu. Also **Phione/Manaphy** would be a false pair under PokeAPI's artifact; both are Mythical and neither is a starter candidate. *Ruling: exclude all Legendary/Mythical, including the "basic" ones.*
2. **Baby Pokémon (19):** Pichu, Cleffa, Igglybuff, Togepi, Tyrogue, Smoochum, Elekid, Magby, Azurill, Wynaut, Budew, Chingling, Bonsly, Mime Jr., Happiny, Munchlax, Riolu, Mantyke, Toxel. They are Basic and evolve. *Ruling needed: exclude them from starters (recommended) or allow them.* Bulbapedia notes no baby has a regional form, although Pichu and Mime Jr. evolve into Pokémon that do.
3. **Ultra Beast in the literal pool (1):** Poipole #0803 (Poison; evolves into Naganadel). *Ruling needed: exclude Ultra Beasts from starter eligibility (recommended).* No other Ultra Beast evolves.
4. **Regional-form-only evolvers (3 basic species; +1 borderline):** Farfetch'd #0083 (only Galarian Farfetch'd → Sirfetch'd), Corsola #0222 (only Galarian Corsola → Cursola), Qwilfish #0211 (only Hisuian Qwilfish → Overqwil); **Basculin** #0550 (only White-Striped Basculin → Basculegion). *Ruling needed: if "Basic species with at least one evolution" is read on the species, these qualify; if read on the default form, they do not. Mr. Mime is not Basic (Mime Jr. precedes it), so it is not in this list even though only Galarian Mr. Mime evolves.*
5. **Branching families (14 basic species):** Eevee, Applin, Scyther, Meowth, Slowpoke, Wooper, Sneasel, Wurmple, Nincada, Snorunt, Clamperl, Burmy, Yamask, Charcadet (plus Tyrogue as a baby). *Ruling needed:* whether a random starter with a branch may choose its branch, and how regional branches (Meowth→Perrserker, Wooper→Clodsire, Sneasel→Sneasler, Yamask→Runerigus, Slowpoke→Galarian Slowbro/Slowking) are handled. Eevee's 8 branches is the largest choice.
6. **Special evolution methods among eligible species:** trade-only (7 in recommended pool: Clamperl, Karrablast, Shelmet, Spritzee, Swirlix, Phantump, Pumpkaboo); trade as one option (12 in pool: Slowpoke, Onix, Scyther, Porygon, Feebas, Clamperl, Karrablast, Shelmet, Spritzee, Swirlix, Phantump, Pumpkaboo); plus item, friendship, time, location, move, gender, beauty, weather, Inkay upside-down, etc. (see §5.4). *Ruling needed:* single-player rework of trade evolutions (Legends: Arceus precedent: no trading required), and how special methods are surfaced to players.
7. **Regional forms as starters:** 21 regional forms are Basic and evolve (e.g., Alolan Rattata, Alolan Sandshrew, Alolan Vulpix, Alolan Diglett, Alolan Meowth, Alolan Geodude, Alolan Grimer, Galarian Meowth, Galarian Ponyta, Galarian Zigzagoon, Galarian Darumaka, Galarian Slowpoke, Galarian Yamask, Galarian Corsola, Galarian Farfetch'd, Hisuian Growlithe, Hisuian Voltorb, Hisuian Zorua, Hisuian Qwilfish, Hisuian Sneasel, Paldean Wooper). *Ruling needed:* whether regional forms can roll as starters. Recommended: keep the roll on species; regional form is a region/biome or evolution outcome, not an independent starter.
8. **Starters with DLC/side-game-origin evolutions:** e.g., Scyther→Kleavor (Black Augurite), Stantler→Wyrdeer, Ursaring→Ursaluna (Peat Block), Basculin→Basculegion. If these items/conditions are not obtainable offline, the species still has another evolution, but the completion goal needs every evolution obtainable. Keep in mind for the obtainability ticket.

**Practical starter-pool advice:** the random-starter implementation should define eligibility on the **species** with an explicit rule set (excluding Legendary/Mythical, babies, Ultra Beasts; treating region-only evolvers separately). Whichever count is chosen, publish the exact exclusion list; the CSV's `starter_pool_literal` and `starter_pool_after_rulings` columns encode the literal and recommended (313) sets so downstream tickets can filter.

---

## 7. Other edge cases affecting "all 1,025" or "full Pokédex"

1. **Gen X / scope creep** — see §2. PokeAPI 1,025 vs Bulbapedia 1,028 (and 1,029 on two articles). Lock at 1,025.
2. **Phione/Manaphy** — PokeAPI artifact; corrected in CSV. Do not let it create a fake pre-evolution or affect starter counts (both Mythical anyway).
3. **Koraidon/Miraidon** — Legendary + Paradox; resolve the "Paradox are not Legendary" wording for these two. They are also version mascots/box Legendaries, so the one-per-save + storyline rule should apply unless carved out.
4. **Loyal Three, Ogerpon, Terapagos, Pecharunt** — DLC/Epilogue Legendaries/Mythical; the Legendary list is not just box/trio Legendaries. DLC-only species in Gen IX: **#1009–#1025 (17 species)**; Gen VIII DLC: **#891–#892 and #894–#898 (7 species)**; **Legends: Arceus** added **#899–#905 (7 species)** plus the 16 Hisuian forms. If the game's completion goal says "base-game species only", those would need carving out; the ticket currently says all 1,025, so include them.
5. **Forms that are battle gimmicks / out of scope** — the map excludes Mega Evolution, Z-Moves, Dynamax/Gigantamax, and Terastallization. PokeAPI currently has **1,351** `/pokemon` form records, including **97 Mega** forms (this includes the new Legends: Z-A and Z-A: Mega Dimension Megas such as Mega Raichu X/Y, Mega Chimecho, Mega Baxcalibur, Mega Zeraora, etc.), **34 Gigantamax**, **12 Totem**, and **9 Pikachu cap/cosplay** forms. These are not regional forms and should not be counted toward the 54/57 regional roster. Also treat Primal Kyogre/Groudon, Eternamax Eternatus, Ultra Necrozma, Ash-Greninja, Crowned Zacian/Zamazenta, Origin/Alternate forms, Therian forms, Dusk Mane/Dawn Wings, etc. as battle/special forms outside the "no gimmicks" scope.
6. **Forms to define if "full Pokédex" ever means forms, not species** — besides regional forms, there are many form differences (Unown, Rotom, Deoxys, Wormadam, Shellos/Gastrodon, Basculin, Darmanitan Zen, Deerling/Sawsbuck, Vivillon patterns, Flabébé/Floette/Florges colors, Pumpkaboo/Gourgeist sizes, Lycanroc, Oricorio, Wishiwashi, Minior, Mimikyu, Toxtricity, Alcremie 63, Squawkabilly, Maushold, Dudunsparce, Gimmighoul, Ogerpon masks, Terapagos, etc.). **Recommendation:** define completion at species level (#0001–#1025) plus a separate, explicit regional-form requirement; do not require every cosmetic/battle form.
7. **Disputed/edge classifications** — none found where Bulbapedia and PokeAPI disagree on Legendary/Mythical. The only classification-adjacent disputes are:
   - Koraidon/Miraidon (Legendary + Paradox; see above).
   - Necrozma (not Ultra Beast per Bulbapedia's 11; "sometimes" included in other media).
   - Enamorus (Legendary, not Mythical in current Bulbapedia; earlier fan expectation often treated it as Mythical).
   - Ultra Beasts (internally "sublegendary" until Scarlet/Violet, per Bulbapedia's Ultra Beast page; currently their own group and not counted in the 71).
   - Paradox Pokémon are not Legendary per Bulbapedia's grouping, but Koraidon/Miraidon are both.
8. **DLC "introduced in DLC" vs base species** — see item 4. The map's "all 1,025 species" includes them; the world/quest tickets will need to place DLC and Legends: Arceus species in the new continent rather than relying on original-region DLC availability.
9. **Unnumbered/unreleased species** — Gen X's Browt/Pombon/Gecqua have `#????` on Bulbapedia; they cannot be part of a National Dex completion and are not in PokeAPI. Do not include.
10. **PokeAPI's `is_battle_only` / form records** — PokeAPI's form records include battle-only and cosmetic entries; the CSV's species rows use default-form types. Verify regional form typings in the CSV (they come from PokeAPI's regional `pokemon` records and match Bulbapedia's table for the 57 forms).

---

## 8. Where PokeAPI and Bulbapedia disagree / PokeAPI quirks

| Topic | PokeAPI | Bulbapedia | Resolution used |
|---|---|---|---|
| Total species | 1,025 (`/pokemon-species` count) | 1,028 (National Dex list, as of Pokémon Day 2026); 1,029 stated on Legendary and Mythical articles | Locked scope = 1,025; record 1,028/1,029 as a Bulbapedia internal + scope conflict (§2) |
| Legendary / Mythical counts | 71 / 23 | 71 / 23 | Agree exactly; same lists |
| Ultra Beast / Paradox flags | No flags in `/pokemon-species` | 11 UBs; 20 non-Legendary Paradox + Koraidon/Miraidon | Added from Bulbapedia HTML lists to CSV |
| Regional form count | 60 raw `-alola/-galar/-hisui/-paldea` form records; 58 after removing Pikachu cap + Totem; 57 after removing Darmanitan Zen | 54 species / 57 forms (55 / 58 incl. White-Striped Basculin) | CSV: 57 canonical regional rows + 1 borderline White-Striped Basculin row |
| White-Striped Basculin | A form of Basculin; not flagged as a regional form; its evolution edge uses `req_form:basculin-white-striped` | "Sometimes considered a regional form"; excluded from 54/57 | CSV marks borderline; not in the 57 |
| Phione → Manaphy | Evolution chain 250 has a structural Phione→Manaphy node with **empty** `evolution_details` | "Phione … is not known to evolve"; Manaphy's offspring are Phione, which do not evolve into Manaphy | Treated as a PokeAPI artifact; excluded from evolution graph/CSV |
| Regional form evolution data | Rich form/region fields (`required_pokemon_form`, `evolved_pokemon_form`, `region`) | Regional Evolutions table + individual species pages | Used PokeAPI fields for CSV; cross-check regional evolutions table for the 9 new species |
| Mega / Gmax forms | Includes current Mega forms, including Legends: Z-A additions (97 `-mega` records) | Bulbapedia has current Mega list; map excludes Mega/Gmax | Out of scope; not counted in roster/regional counts |
| Gen X | Absent | 3 new species revealed (Browt, Pombon, Gecqua), unnumbered, 2027 release | Out of locked scope; flagged for ruling |
| Evolution methods | Raw condition/version-specific strings; some newer-game alternatives (e.g., Lumiose City for Runerigus; old location rocks for Leafeon/Glaceon) | Species pages describe canonical/current methods | CSV carries raw PokeAPI strings; verify before implementation |

---

## 9. CSV schema (`01-roster.csv`)

One row per species (1,025) + one row per canonical regional form (57) + one borderline row (White-Striped Basculin) = 1,083 data rows.

Columns:

- `national_dex` — 4-digit National Dex number (same for a species and its regional forms).
- `name` — English species name (PokeAPI `names` en).
- `form`, `region` — blank for base species; regional label and region for regional rows (e.g., `Alolan`/`Alola`, `Paldean (Aqua Breed)`/`Paldea`).
- `types` — default-form types for species rows; form-specific types for regional rows, e.g. `Electric / Psychic`.
- `classification` — `ordinary`, `legendary`, `mythical`, `ultra_beast`, `paradox`, or `legendary+paradox` (Koraidon/Miraidon). Also per-flag columns `is_legendary`, `is_mythical`, `is_ultra_beast`, `is_paradox`, `is_mythical_or_legendary`.
- `is_regional_form`, `is_borderline_regional` — 1 for the 57 canonical regional forms; borderline=1 only for White-Striped Basculin.
- `generation` — Roman numeral I–IX.
- `species_is_basic`, `species_is_baby` — species-level flags (default-form first stage; baby status).
- `pre_evolution` — for species rows, the default-form pre-evolution name; for regional rows, form-specific pre-evolution with method string.
- `evolutions`, `evolution_methods` — default-form immediate evolutions (species rows) or form-specific evolutions (regional rows), with semicolon-separated method strings in PokeAPI notation (e.g., `level-up[level:16]`, `use-item[item:fire-stone]`, `trade[held:kings-rock]`, `level-up[happiness:160, time:day]`, `use-item[item:ice-stone, req_form:vulpix-alola, evo_form:ninetales-alola]`).
- `regional_evolutions` — species rows only: evolutions that require a regional form or a region condition (e.g., Pikachu's Alolan Raichu branch, Meowth's Perrserker, Farfetch'd's Sirfetch'd).
- `starter_pool_literal` — 1 if the species satisfies the literal rule (non-Legendary/Mythical Basic with ≥1 evolution; 336 rows).
- `starter_pool_after_rulings` — 1 for the recommended pool (default form can evolve, non-baby, non-UB; 313 rows).
- `dex_url` — PokeAPI species URL used.
- `notes` — caveats (Phione/Manaphy artifact, Darmanitan Zen, Tauros breeds, White-Striped Basculin, Koraidon Legendary+Paradox).

Not included: full move learnsets, abilities, base stats, evolutions of form differences (e.g., Vivillon/Alcremie variants), or Megas. The `classification` column is the ticket's special classification, not Bulbapedia's "species category" genus (e.g., "Seed Pokémon"); PokeAPI `genera` is available if a separate column is wanted.

---

## 10. Sources

All sources accessed 2026-12-18.

**PokeAPI (live)**
- Species list / count: <https://pokeapi.co/api/v2/pokemon-species/?limit=2000> (count 1025)
- Species records, e.g. <https://pokeapi.co/api/v2/pokemon-species/1025/> (Pecharunt: Gen IX, Mythical), <https://pokeapi.co/api/v2/pokemon-species/905/> (Enamorus: Legendary), <https://pokeapi.co/api/v2/pokemon-species/1007/> (Koraidon: Legendary)
- Evolution chains: <https://pokeapi.co/api/v2/evolution-chain/10/> (Pichu line), <https://pokeapi.co/api/v2/evolution-chain/250/> (Phione→Manaphy artifact, empty details), <https://pokeapi.co/api/v2/evolution-chain/> generally
- Form records: <https://pokeapi.co/api/v2/pokemon?limit=3000> (1,351 forms), e.g. <https://pokeapi.co/api/v2/pokemon/raichu-alola/>, <https://pokeapi.co/api/v2/pokemon/darmanitan-galar-standard/>, <https://pokeapi.co/api/v2/pokemon/basculin-white-striped/>

**Bulbapedia** (rendered via r.jina.ai or read from Wayback Machine snapshots; plain requests are Cloudflare-blocked)
- Regional form: <https://bulbapedia.bulbagarden.net/wiki/Regional_form> (read via r.jina.ai; published 2026-12-09). Exact counts: "54 Pokémon currently have regional forms, and 57 regional forms currently exist in total (55 and 58, respectively, if White-Striped Basculin is counted as a regional form). Apart from Meowth and Tauros, which have two and three respectively, each Pokémon with a regional form has only one." Regional Evolutions table has the 9 new species.
- List of Pokémon by National Pokédex number: <https://bulbapedia.bulbagarden.net/wiki/List_of_Pok%C3%A9mon_by_National_Pok%C3%A9dex_number> — Wayback snapshot <https://web.archive.org/web/20261217171532/https://bulbapedia.bulbagarden.net/wiki/List_of_Pok%C3%A9mon_by_National_Pok%C3%A9dex_number> ("As of Pokémon Day 2026, there are 1028 Pokémon in total"; Gen X section with `#????` Browt/Pombon/Gecqua).
- Legendary Pokémon: <https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon> — Wayback <https://web.archive.org/web/20261207164908/https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon> ("As of Generation IX, there are currently 71 Legendary Pokémon"; "Of the 1029 Pokémon species, 71 are Legendary Pokémon (6.9%)"; Loyal Three section).
- Mythical Pokémon: <https://bulbapedia.bulbagarden.net/wiki/Mythical_Pok%C3%A9mon> — Wayback <https://web.archive.org/web/20261210203707/https://bulbapedia.bulbagarden.net/wiki/Mythical_Pok%C3%A9mon> ("As of Generation IX, there are currently 23 Mythical Pokémon"; "Of the 1029 Pokémon species, 23 are Mythical Pokémon (2.24%)").
- Ultra Beast: <https://bulbapedia.bulbagarden.net/wiki/Ultra_Beast> — Wayback <https://web.archive.org/web/20261215002125/https://bulbapedia.bulbagarden.net/wiki/Ultra_Beast> ("totaling up to 11 Ultra Beasts in total, (12 if Necrozma were to be included in some media)"; UB list #0793–#0799, #0803–#0806).
- Paradox Pokémon: <https://bulbapedia.bulbagarden.net/wiki/Paradox_Pok%C3%A9mon> — Wayback <https://web.archive.org/web/20261207201238/https://bulbapedia.bulbagarden.net/wiki/Paradox_Pok%C3%A9mon> (ancient/future tables; Koraidon/Miraidon included in the group).
- Baby Pokémon: <https://bulbapedia.bulbagarden.net/wiki/Baby_Pok%C3%A9mon> — Wayback <https://web.archive.org/web/20261207161615/https://bulbapedia.bulbagarden.net/wiki/Baby_Pok%C3%A9mon> ("Out of 19 baby Pokémon…"; no baby has a regional form, though Pichu and Mime Jr. evolve into Pokémon that do).
- Trade Evolution: <https://bulbapedia.bulbagarden.net/wiki/Trade_evolution> — Wayback <https://web.archive.org/web/20261204104240/https://bulbapedia.bulbagarden.net/wiki/Trade_evolution> ("In Pokémon Legends: Arceus, trading is not required for trade Evolution").
- List of cross-generational evolutionary lines: <https://bulbapedia.bulbagarden.net/wiki/List_of_cross-generational_evolutionary_lines> — Wayback <https://web.archive.org/web/20261112023939/https://bulbapedia.bulbagarden.net/wiki/List_of_cross-generational_evolutionary_lines>.
- List of Pokémon with form differences: <https://bulbapedia.bulbagarden.net/wiki/List_of_Pok%C3%A9mon_with_form_differences> — Wayback <https://web.archive.org/web/20261212232734/https://bulbapedia.bulbagarden.net/wiki/List_of_Pok%C3%A9mon_with_form_differences>.
- First partner Pokémon: <https://bulbapedia.bulbagarden.net/wiki/First_partner_Pok%C3%A9mon> — Wayback <https://web.archive.org/web/20261206190144/https://bulbapedia.bulbagarden.net/wiki/First_partner_Pok%C3%A9mon>.
- Generation X: <https://bulbapedia.bulbagarden.net/wiki/Generation_X> (read via r.jina.ai, 2026-12-18) — tenth generation starts with Pokémon Winds and Waves in 2027; first partners Browt/Pombon/Gecqua.
- Pokémon Winds and Waves: <https://bulbapedia.bulbagarden.net/wiki/Pok%C3%A9mon_Winds_and_Waves> — Wayback <https://web.archive.org/web/20261217053213/https://bulbapedia.bulbagarden.net/wiki/Pok%C3%A9mon_Winds_and_Waves> ("New Pokémon" lists only Browt, Pombon, Gecqua; release 2027).
- Phione: <https://bulbapedia.bulbagarden.net/wiki/Phione_(Pok%C3%A9mon)> — Wayback <https://web.archive.org/web/20261207092146/https://bulbapedia.bulbagarden.net/wiki/Phione_(Pok%C3%A9mon)> ("It is not known to evolve into or from any other Pokémon, but can be obtained by breeding Manaphy…").
- Manaphy: <https://bulbapedia.bulbagarden.net/wiki/Manaphy_(Pok%C3%A9mon)> — Wayback <https://web.archive.org/web/20261205154737/https://bulbapedia.bulbagarden.net/wiki/Manaphy_(Pok%C3%A9mon)> ("Manaphy's offspring are Phione, which do not evolve into Manaphy").
- Pokémon Legends: Z-A: <https://bulbapedia.bulbagarden.net/wiki/Pok%C3%A9mon_Legends:_Z-A> — Wayback <https://web.archive.org/web/20261216173341/https://bulbapedia.bulbagarden.net/wiki/Pok%C3%A9mon_Legends:_Z-A> (context for new Megas/forms; map excludes Mega Evolution).

**Secondary (only for context on Gen X reveals, not used for counts)**
- IGN, "Here's Every Pokémon Confirmed in Today's Winds and Waves Trailer" (2026-02-27) — three all-new starters only: <https://za.ign.com/pokemon-waves/226813/news/heres-every-pokemon-confirmed-in-todays-winds-and-waves-trailer>
- Nintendo Life, "Pokémon Winds & Waves Starter Pokémon Plush Revealed" (Nov 2026): <https://www.nintendolife.com/news/2026/11/pokemon-winds-and-waves-starter-pokemon-plush-revealed>
- Pokémon press release on Legends: Z-A – Mega Dimension (new Mega forms, not new species): <https://pokemon.gamespress.com/en-GB/Pokemon-Reveals-Two-New-Video-Game-Experiences-Pokemon-Pokopia-and-Pok>

---

## 11. Unverified items and open questions

- **Evolution method strings** are PokeAPI raw; not audited species-by-species against Bulbapedia. The 484-link topology and all counts are cross-checked; individual condition strings (especially version-specific and Z-A-era additions) are not.
- **Bulbapedia's 1,029 figure** on the Legendary/Mythical articles is unexplained and conflicts with the National Dex list's 1,028 and the three revealed Gen X species. Resolve with a scope ruling rather than guessing.
- **DLC/side-game origin boundaries** (#891–892, #894–898; #899–905; #1009–1025) are based on standard Bulbapedia game-introduction data; I did not parse a dedicated "introduced in DLC" list in this pass. Verify if the completion or obtainability ticket needs an exact DLC vs base-game split.
- **Whether "close" regional forms like White-Striped Basculin** are included in the game's regional roster is a design ruling; both counts are given (54/57 vs 55/58).
- **Whether the starter pool uses species-level or default-form-level eligibility** is a design ruling; both counts (336 vs 313, plus 312 variant) are given.
- **Koraidon/Miraidon** classification and one-per-save treatment should be explicitly recorded in the quest/one-per-save ticket.
- **"All 1,025" vs "full Pokédex" scope and Legendary/Mythical optional tension** belong to the completion ticket; this research only notes the roster facts and the map's existing open tension.
