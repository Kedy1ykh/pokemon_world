# 06 — Region-inspired biome and landmark reference

**Ticket:** [06-world-reference](https://github.com/Kedy1ykh/pokemon_world/issues/7) · **Type:** research · **Status:** findings delivered
**Question:** What defining environments, landmarks, cultures, and Legendary associations from the mainline Pokémon regions should inspire the new continent, and what habitat coverage does a single all-species continent need?
**Scope:** design reference only. No continent layout, route graph, or world draft here; that belongs to the geography/traversal tickets.

## Method and sourcing

- Primary source: **Bulbapedia** region, world, Legendary, Mythical, and habitat/biome pages. Bulbapedia sits behind Cloudflare, so pages were read through `https://r.jina.ai/<full Bulbapedia URL>` or Wayback Machine snapshots (`https://web.archive.org/web/2026id_/<URL>`). Canonical citations below are the Bulbapedia URLs; raw fetched copies are cached in `_sources/world/` (not part of the deliverable).
- Cross-check data: **PokeAPI** (`https://pokeapi.co/api/v2/`), which is directly reachable. Regional Pokédex membership (`/api/v2/pokedex/<id>/`) was used to cross-check Legendary/Mythical associations; the archived species payloads already fetched by the roster ticket (`.cache/species/`, read-only) were used for the 1,025-species flags and the legacy habitat tally.
- **Roster caveat:** the locked scope is **1,025 species through Generation IX**. Bulbapedia's live pages (sampled Dec 2026) now state **1,028–1,029 species** and reference *Pokémon Legends: Z-A* / Mega Dimension content; PokeAPI still reports 1,025. Everything below is scoped to Kanto–Paldea plus Hisui/Kitakami/Terarium and side-game regions. Post-Gen-IX regions and species are excluded and flagged, not silently folded in.
- "Unverified" or design-proposal items are marked ⚠ or **proposal**. No canon map was traced or reproduced.

---

## 1. Mainline region profiles

Format: real-world basis → climate → signature biomes → landmarks → settlements → Legendary/Mythical associations.

### Kanto
- **Basis:** real Kantō, Japan; Saffron/Celadon ≈ Tokyo, Vermilion ≈ Yokohama. Named for the real region. ([Kanto](https://bulbapedia.bulbagarden.net/wiki/Kanto))
- **Climate:** very temperate, described as the most temperate of the nine main regions; no weather-coded routes.
- **Biomes:** forests and plains dominate; a large central bay opening southwest; mountain ranges in the north and west; urban cities contrasted with rural towns.
- **Landmarks:** Indigo Plateau & Victory Road (border range with Johto), Viridian Forest, Mt. Moon, Rock Tunnel, Diglett's Cave, Cerulean Cave, Power Plant, Pokémon Tower / Lavender Radio Tower, Pokémon Mansion, Seafoam Islands, Safari Zone / Pal Park, Silph Co.
- **Settlements:** 10 towns/cities — Pallet, Viridian, Pewter, Cerulean, Vermilion, Lavender, Celadon, Fuchsia, Saffron, Cinnabar; 28 routes; pop. 391 (RBY/FRLG).
- **Legendary/Mythical:** Articuno (Seafoam Islands), Zapdos (Power Plant), Moltres (Victory Road), Mewtwo (created in the Pokémon Mansion, hides in Cerulean Cave), Mew (Mythical). Bulbapedia notes Kanto is "the only Pokémon region without any myths related to Pokémon" — its Legendary presence is science/urban-legend flavoured rather than mythic.

### Johto
- **Basis:** real Kansai, Japan; Kyoto ≈ Ecruteak, Osaka ≈ Goldenrod. ([Johto](https://bulbapedia.bulbagarden.net/wiki/Johto))
- **Climate:** temperate, a little wetter than Kanto; rain on some routes (e.g., Route 33).
- **Biomes:** rural and traditional; western lowlands forested and populated; one large eastern mountain range containing Mt. Silver; Blackthorn nestled in mountains; abundant water west/south.
- **Landmarks:** Ruins of Alph (Unown, 1,500-year-old writing), Bell Tower and Burned Tower (Ecruteak), Sprout Tower (Violet), Slowpoke Well, Ilex Forest (perpetual dark canopy), Lake of Rage (crater lake, red Gyarados), Whirl Islands, Dragon's Den, Ice Path, Dark Cave, Union Cave, Mt. Mortar, Mt. Silver, Goldenrod Radio Tower.
- **Settlements:** 10 towns/cities — New Bark, Cherrygrove, Violet, Azalea, Goldenrod, Ecruteak, Olivine, Cianwood, Mahogany, Blackthorn; 20 routes; pop. 452 (HGSS).
- **Legendary/Mythical:** Raikou/Entei/Suicune (three Pokémon killed in the Brass Tower fire, revived by Ho-Oh), Ho-Oh (Bell Tower), Lugia (formerly Brass Tower; now Whirl Islands), Celebi (Mythical; Ilex Forest shrine). Unown (Ruins of Alph) are not Legendary but are a signature "ruins" species.

### Hoenn
- **Basis:** Kyushu, rotated 90° counter-clockwise for the GBA's horizontal screen; name evokes "abundant relations". ([Hoenn](https://bulbapedia.bulbagarden.net/wiki/Hoenn))
- **Climate:** warm, near-equatorial; constant ashfall around Mt. Chimney, extreme sandstorms in the central desert, constant rain in the northeast nourishing rainforest.
- **Biomes:** roughly half water; rainforest, desert, beaches, active volcano (Mt. Chimney), crater city (Sootopolis), tree-house city (Fortree), floating town (Pacifidlog), deep dive routes. Hoenn introduced volcano, jungle, beach and desert environments plus weather-varied routes.
- **Landmarks:** Petalburg Woods, Granite Cave, New Mauville, Mt. Chimney, Cave of Origin, Scorched Slab, Safari Zone, Seafloor Cavern, Sealed Chamber, Southern Island, Meteor Falls, Shoal Cave, Mt. Pyre, Sky Pillar, Island Cave, Desert Ruins, Ancient Tomb, Mirage Tower, Sea Mauville, Battle Frontier.
- **Settlements:** 16 towns/cities — Littleroot, Oldale, Petalburg, Rustboro, Dewford, Slateport, Mauville, Verdanturf, Fallarbor, Lavaridge, Fortree, Lilycove, Mossdeep, Sootopolis, Pacifidlog, Ever Grande; 34 routes (101–134); pop. 598 (RS) / 694 (ORAS).
- **Legendary/Mythical:** Regirock (Desert Ruins), Regice (Island Cave), Registeel (Ancient Tomb), Latias/Latios (Southern Island), Kyogre/Groudon/Rayquaza (Cave of Origin, Seafloor Cavern, Sky Pillar), Jirachi and Deoxys (Mythical; Deoxys from Birth Island and the ORAS Delta Episode).

### Sinnoh
- **Basis:** Hokkaido, plus Sakhalin/Kunashir for the Battle Zone; name evokes "mysterious and profound" and myth. ([Sinnoh](https://bulbapedia.bulbagarden.net/wiki/Sinnoh))
- **Climate:** cool and getting colder; constant snow in the north (Snowpoint, Route 217); fog on Route 210; Stark Mountain's dry volcanic zone; tropical jungle in southern Battle Zone; rain-fed wetlands in the east.
- **Biomes:** Mt. Coronet splits the region; western half rocky coasts, fertile rural land, mining and wind power; eastern half cities, Great Marsh, contests; sparse frozen north; an offshore Battle Zone; three sacred lakes; underground Grand Underground; the Distortion World.
- **Landmarks:** Mt. Coronet and Spear Pillar, Stark Mountain (active volcano, ash, lava caverns), Eterna Forest (Old Chateau, Moss Rock), Great Marsh, Lake Verity/Valor/Acuity, Sendoff Spring and Turnback Cave, Snowpoint Temple, Flower Paradise and Seabreak Path, Newmoon Island, Fullmoon Island, Iron Island, Oreburgh Mine, Valley Windworks, Sunyshore solar walkways, Amity Square, Hearthome, Canalave, Snowpoint, Battle Zone.
- **Settlements:** 14 towns/cities — Twinleaf, Sandgem, Jubilife, Oreburgh, Floaroma, Eterna, Hearthome, Solaceon, Veilstone, Pastoria, Celestic, Canalave, Snowpoint, Sunyshore — plus Fight/Survival/Resort Areas and the League; 30 routes; pop. 704 (DP) / 755 (Pt).
- **Legendary/Mythical:** Uxie/Mesprit/Azelf (Lake Acuity/Verity/Valor), Dialga/Palkia/Giratina (Spear Pillar, Distortion World, Turnback Cave), Heatran (Stark Mountain), Regigigas (Snowpoint Temple), Cresselia (Fullmoon Island); Mythical: Manaphy/Phione, Darkrai (Newmoon Island), Shaymin (Flower Paradise), Arceus (Hall of Origin).
- **Unusual habitat precedent:** the **Distortion World** — a parallel world with non-Euclidean physics, floating islands, no time flow, Giratina as its only known inhabitant; portals at Spear Pillar and Turnback Cave. ([Distortion World](https://bulbapedia.bulbagarden.net/wiki/Distortion_World))

### Unova
- **Basis:** New York City metropolitan area, with landmarks drawn from New York State; theme of a "melting pot" ("one kind"). ([Unova](https://bulbapedia.bulbagarden.net/wiki/Unova))
- **Climate:** the only region whose climate is **seasonal** — spring/summer/autumn/winter each ~30 days, recurring three times a year, changing weather, events and availability. ([Season](https://bulbapedia.bulbagarden.net/wiki/Season_(game_mechanic)))
- **Biomes:** two rivers divide three landmasses joined by five bridges; urban Castelia/Nimbasa/Opelucid, desert Desert Resort and Relic Castle, magnetic Chargestone Cave, forests (Pinwheel, Lostlorn), wetlands (Moor of Icirrus), tundra/ice (Twist Mountain, Giant Chasm), coast and Dive areas, rural western towns.
- **Landmarks:** Dreamyard, Wellspring Cave, Pinwheel Forest, Liberty Garden, Desert Resort, Relic Castle, Battle Subway, Lostlorn Forest, Cold Storage, Mistralton Cave, Chargestone Cave, Celestial Tower, Twist Mountain, Dragonspiral Tower, Moor of Icirrus, Giant Chasm, Undella Bay, Abyssal Ruins, Abundant Shrine, P2 Laboratory, Entralink, Unity Tower, Virbank Complex, Pokéstar Studios, Castelia Sewers, Cave of Being, PWT, Reversal Mountain, Plasma Frigate, Clay Tunnel, Underground Ruins, Strange House, Relic Passage, Seaside Cave; bridges: Skyarrow, Driftveil Drawbridge, Tubeline, Village Bridge, Marvelous Bridge, Marine Tube.
- **Settlements:** 21 settlements — Nuvema, Accumula, Striaton, Nacrene, Castelia, Nimbasa, Driftveil, Mistralton, Icirrus, Opelucid, Lacunosa, Undella, Black City / White Forest, Anville, Aspertia, Floccesy, Virbank, Lentimas, Humilau, plus the League; 23 routes; pop. 949.
- **Legendary/Mythical:** Cobalion/Terrakion/Virizion (Swords of Justice), Tornadus/Thundurus/Landorus (Forces of Nature; Abundant Shrine), Reshiram/Zekrom/Kyurem (Dragonspiral Tower, Giant Chasm); Mythical: Victini (Liberty Garden), Keldeo (Pledge Grove), Meloetta, Genesect (revived at P2 Laboratory).

### Kalos
- **Basis:** northern France; theme of "beauty"; star-shaped region. ([Kalos](https://bulbapedia.bulbagarden.net/wiki/Kalos))
- **Climate:** varied; Mountain Kalos is cooler with snow-covered routes and settlements; a haunted marsh in the north; wet river network.
- **Biomes:** three divisions — **Central Kalos** (forested plains, rivers, few elevation changes, walled towns, castles and châteaux), **Coastal Kalos** (rocky shores SW, lush beaches and forests NW, menhir stones), **Mountain Kalos** (mountainous, snowy, haunted marsh, power plant on a wasteland, Poké Ball Factory, League). Kiloude City is an isolated mountain-ringed city reached by train.
- **Landmarks:** Santalune Forest, Tower of Mastery, Chamber of Emptiness, Parfum Palace, Connecting Cave, Glittering Cave, Reflection Cave, Kalos Power Plant, Azure Bay, Sea Spirit's Den, Poké Ball Factory, Lost Hotel, Frost Cavern, Terminus Cave, Pokémon Village, Geosenge stones/ruins.
- **Settlements:** 16 towns/cities — Vaniville, Aquacorde, Santalune, Lumiose, Camphrier, Cyllage, Ambrette, Geosenge, Shalour, Coumarine, Laverre, Dendemille, Anistar, Couriway, Snowbelle, Kiloude; 22 routes; pop. 1,288.
- **Legendary/Mythical:** Xerneas/Yveltal (life/destruction), Zygarde (ecosystem monitor; Terminus Cave); Mythical: Diancie, Hoopa, Volcanion. Kalos also hosts the Legendary birds at Sea Spirit's Den and Mewtwo in the Unknown Dungeon near Pokémon Village (per Kalos Pokédex).

### Alola
- **Basis:** Hawaii; four natural islands mapped to Oʻahu (Melemele), Maui (Akala), Hawaiʻi (Ulaʻula), Kauaʻi (Poni); each island has a color, nectar/flower and guardian deity. ([Alola](https://bulbapedia.bulbagarden.net/wiki/Alola))
- **Climate:** tropical, warm; Mount Lanakila constantly snows/hails; Ulaʻula is the most varied (harsh sun, sandstorms, rain, snow).
- **Biomes:** four natural islands (forested and mountainous, most towns on coast) plus artificial **Aether Paradise** and uninhabited **Poké Pelago**; Akala has active Wela Volcano and Lush Jungle; Ulaʻula has Haina Desert and Mount Lanakila; Poni is rugged, dominated by Vast Poni Canyon; Melemele's Ten Carat Hill is an underwater-volcano formation.
- **Landmarks:** Ruins of Conflict/Life/Abundance/Hope (the four tapu shrines), Altar of the Sunne/Moone, Lake of the Sunne/Moone, Wela Volcano Park, Lush Jungle, Haina Desert, Vast Poni Canyon, Mount Lanakila, Ten Carat Hill, Verdant Cavern, Seaward Cave, Brooklet Hill, Aether Paradise, Malie Garden, Mount Hokulani & Observatory, Blush Mountain geothermal plant, Thrifty Megamart abandoned site, Resolution Cave, Exeggutor Island, Battle Tree.
- **Settlements:** Iki Town, Hauʻoli City, Heahea City, Paniola Town, Royal Avenue, Konikoni City, Malie City, Tapu Village, Po Town, Seafolk Village, League; 17 routes; pop. 1,005 (USUM).
- **Legendary/Mythical:** Tapu Koko/Lele/Bulu/Fini (island guardians), Cosmog/Cosmoem, Solgaleo/Lunala/Necrozma (Light trio), Type: Null/Silvally (Aether Foundation), Zygarde; Mythical: Magearna, Marshadow, Zeraora, Meltan/Melmetal.
- **Unusual habitat precedent:** **Ultra Space** and Ultra Wormholes, including the Ultra Beast homeworlds and Ultra Megalopolis; **Ultra Beasts are not Legendary** and are treated as repeatable rare encounters per map scope. ([Ultra Space](https://bulbapedia.bulbagarden.net/wiki/Ultra_Space))

### Galar
- **Basis:** United Kingdom — Great Britain (England/Wales, rotated 180°), Isle of Armor ≈ Isle of Man, Crown Tundra ≈ Scotland; theme of "strength"/competition; Industrial Revolution and sports culture. ([Galar](https://bulbapedia.bulbagarden.net/wiki/Galar))
- **Climate:** temperate mainland with a frozen southern Crown Tundra; the Wild Area carries dynamic weather; snow on northern mountains.
- **Biomes:** Slumbering Weald, long central plains, arid rocky edges (Stow-on-Side cliffs, Route 8 ruins), gloomy Glimwood Tangle, tundra and snow mountains around Circhester, the **Wild Area** (lakes, fields, desert, ruins, bridges), industrial Motostoke, coastal towns, Isle of Armor (beaches, forests, caves, rolling hills, Potbottom Desert), Crown Tundra (snowfields, ruins, glacial sea, Dyna Tree).
- **Landmarks:** Wild Area sub-areas (Rolling Fields, Dappled Grove, Watchtower Ruins, East/West Lake Axewell, Axew's Eye, South/North Lake Miloch, Giant's Seat, Motostoke Riverbank, Bridge Field, Stony Wilderness, Dusty Bowl, Giant's Mirror, Hammerlocke Hills, Giant's Cap, Lake of Outrage); Slumbering Weald; Galar Mine 1–2; Glimwood Tangle; Rose Tower/Battle Tower; Energy Plant; Isle of Armor (Master Dojo, Soothing Wetlands, Courageous Cavern, Forest of Focus, Warm-Up Tunnel, Potbottom Desert, Training Lowlands, Towers of Darkness/Waters, Brawlers' Cave); Crown Tundra (Slippery Slope, Max Lair, Freezington, Frostpoint Field, Giant's Bed, Rock Peak/Iron/Iceberg Ruins, Old Cemetery, Snowslide Slope, Tunnel to the Top, Path to the Peak, Crown Shrine, Giant's Foot, Roaring-Sea Caves, Frigid Sea, Three-Point Pass, Split-Decision Ruins, Ballimere Lake, Lakeside Cave, Dyna Tree Hill).
- **Settlements:** 12 towns/cities — Postwick, Wedgehurst, Motostoke, Turffield, Hulbury, Hammerlocke, Stow-on-Side, Ballonlea, Circhester, Spikemuth, Wyndon, Freezington; 10 routes + rail network; pop. 727.
- **Legendary/Mythical:** Zacian/Zamazenta (Slumbering Weald; Darkest Day heroes), Eternatus (crash-landed in a meteor; Hammerlocke), Kubfu/Urshifu (Isle of Armor), Regieleki/Regidrago (Split-Decision Ruins), Calyrex/Glastrier/Spectrier (Crown Tundra; Freezington, Crown Shrine, Dyna Tree), Galarian Articuno/Zapdos/Moltres (Dyna Tree Hill); Mythical: Zarude (dense forests).

### Paldea
- **Basis:** Iberian Peninsula (Spain, Portugal, Andorra); themes of journey/self-discovery and gastronomy; all place names are culinary terms. ([Paldea](https://bulbapedia.bulbagarden.net/wiki/Paldea))
- **Climate:** four provinces with distinct sub-biomes; snowy north; dry west; humid south; a cloud-shrouded central crater.
- **Biomes:** **South** (rolling hills, broad rivers, wetlands/swamps/mudflats, olive groves, canyonlands, beaches), **West** (grassy slopes, high cliffs, Asado Desert, natural rock arch/colonnade), **East** (grasslands, forests, thickets, rocky badlands, mining zone, Tagtree Thicket), **North** (lakes, glaciers, snowy Glaseado range, waterfalls, bamboo forests, Casseroya Lake), four surrounding seas, and the **Great Crater of Paldea** containing **Area Zero** and the **Area Zero Underdepths**.
- **Landmarks:** Naranja/Uva Academy, Grand Olive Orchard, Secluded Beach, Leaking Tower, Colonnade Hollow, Million Volt Skyline, Glaseado's Grasp/Paldea's Highest Peak, Casseroya Falls, Gracia Stones, Fury Falls, Asado Desert, Tagtree Thicket, Socarrat Trail, Dalizapa Passage, Zero Gate, Zero Lab, Area Zero Underdepths. "Ten Sights of Paldea" are an explicit landmark-collection motif.
- **Settlements:** 12 towns/cities — Mesagoza, Cabo Poco, Los Platos, Cortondo, Artazon, Alfornada, Cascarrafa, Porto Marinada, Medali, Levincia, Zapapico, Montenevera; population ≥1,523 (excluding trainers/Team Star bases).
- **Legendary/Mythical:** Wo-Chien/Chien-Pao/Ting-Lu/Chi-Yu (Treasures of Ruin; sealed in Grasswither, Icerend, Firescourge, Groundblight Shrines), Koraidon/Miraidon (Paradox duo, Area Zero), Terapagos (Areas Zero/Underdepths; origin of Terastal), Ogerpon and the Loyal Three (Kitakami), Mythical Pecharunt (Kitakami). **Paradox Pokémon are not Legendary.**

### Hisui (past Sinnoh; Legends: Arceus)
- **Basis:** Hokkaido as *Ezo* — Ainu land before Meiji colonisation; Jubilife Village alludes to early Sapporo. ([Hisui](https://bulbapedia.bulbagarden.net/wiki/Hisui))
- **Climate:** harsher than modern Sinnoh; five sub-regions with own sub-climates and seasonal changes; random weather; **space-time distortions** bring Pokémon/items/people from other times and realities.
- **Biomes:** Obsidian Fieldlands (grass plains, flowers, forests, rivers, Lake Verity), Crimson Mirelands (red-mud swamps, fog, ruins, peat), Cobalt Coastlands (rocky beaches, Firespit Island volcano, Spring Path/Turnback Cave), Coronet Highlands (Mount Coronet, caves, magnetic field, Temple of Sinnoh), Alabaster Icelands (snow, ice, hot springs, Lake Acuity).
- **Landmarks:** Jubilife Village, Prelude Beach, Grandtree Arena, Oreburrow Tunnel, Brava Arena, Solaceon Ruins, Molten Arena, Firespit Island, Moonview Arena, Wayward Cave, Celestica Ruins, Temple of Sinnoh, Icepeak Arena, Snowpoint Temple.
- **Settlements:** Jubilife Village, Diamond Settlement, Pearl Settlement, Ancient Retreat; pop. 111.
- **Legendary/Mythical:** Lake guardians, Heatran, Regigigas, Cresselia, Forces of Nature + **Enamorus** (Herald of Spring), Dialga/Palkia/Giratina (Origin Formes), Mythical Arceus, Phione, Manaphy, Shaymin, Darkrai. Also **Noble Pokémon** (Kleavor, Lilligant, Arcanine, Electrode, Avalugg, Ursaluna) as regional "boss" analogues — not Legendary.

### Kitakami (Scarlet/Violet DLC)
- **Basis:** Iwate/Akita/Aomori in Tōhoku (Towada-Hachimantai); rural mountains, rice paddies, apple orchards. ([Kitakami](https://bulbapedia.bulbagarden.net/wiki/Kitakami))
- **Character:** landlocked, mountainous, dominated by **Oni Mountain**; rivers/lakes around the mountain; one town plus Kitakami Hall.
- **Landmarks:** Kitakami Road, Apple Hills, Reveler's Road, Mossfell Confluence, Fellhorn Gorge, Loyalty Plaza (Loyal Three monument), Infernal Pass, Oni Mountain (Dreaded Den, Oni's Maw, Chilling Waterhead), Crystal Pool, Wistful Fields, Paradise Barrens, Kitakami Wilds, Timeless Woods.
- **Legendary/Mythical:** Loyal Three (Okidogi, Munkidori, Fezandipiti), Ogerpon (four masks), Mythical Pecharunt (master of the Loyal Three). Bloodmoon Ursaluna is unique but not Legendary.
- **Why it matters:** a compact, lore-dense "sacred mountain + rural town + masked-ogre festival" motif; a strong template for a single-zone Legendary quest hub.

### Blueberry Academy / Terarium (Scarlet/Violet DLC)
- Underwater academy in Unova's ocean, reached by undersea tunnel; battle-focused (Double Battles, BB League); its **Terarium** is an artificial dome containing four regulated biomes: **Savanna, Coastal, Canyon, Polar**, plus Chargestone Cavern. The Terarium Core mixes Paldean soil and Kitakami's Crystal Pool water; it deliberately hosts foreign regional forms and first partner Pokémon. ([Blueberry Academy](https://bulbapedia.bulbagarden.net/wiki/Blueberry_Academy), [Terarium](https://bulbapedia.bulbagarden.net/wiki/Terarium))
- **Legendary/Mythical:** Terapagos and Pecharunt appear in the Blueberry Pokédex; Snacksworth at the Entrance hands out **Treats** that trigger Legendary encounters in Paldea (Articuno, Zapdos, Moltres, Raikou, Entei, Suicune, Lugia, Ho-Oh, Latias, Latios, Kyogre, Groudon, Rayquaza, etc.). ([Blueberry Academy § Items](https://bulbapedia.bulbagarden.net/wiki/Blueberry_Academy))

---

## 2. Notable side-game regions

These are the strongest sources of **original biome and landmark motifs** because they are already one-off settings rather than mainline maps.

### Orre (Colosseum / XD: Gale of Darkness)
- **Basis:** Phoenix, Arizona. Arid: a huge desert wasteland plus a small mountainous green region. ([Orre](https://bulbapedia.bulbagarden.net/wiki/Orre))
- **Landmarks:** Mt. Battle (dormant volcano, training mountain), Phenac City (desert oasis city), Pyrite Town, Agate Village (lush green, Relic Stone/Relic Forest honouring Celebi), **The Under** (underground town), Gateon Port, Realgam Tower (suspended Colosseum), Citadark Isle (volcanic island ringed by magma), Cipher Lab/Key Lair, S.S. Libra wreck, Poké Spots (Rock / Oasis / Cave), Outskirt Stand (desert gas station).
- **Culture:** Cipher's **Shadow Pokémon** project; Colosseums instead of Gyms; no Pokémon League; wild Pokémon are rare and confined to a handful of spots. 5 settlements, pop. 113 (Colosseum).
- **Legendary/Mythical:** **Shadow Lugia** (XD001, XD), Ho-Oh (Colosseum), Celebi (Agate Village Relic Stone/Relic Forest), plus snaggable Legendary beasts/birds across the two games. Orre is the canonical home of "corrupted" Pokémon and a pure battle/colosseum culture.

### Fiore (Pokémon Ranger)
- **Basis:** Okayama/Hyōgo prefectures and Shōdo Island. Mountainous; four cities in the cardinal directions, each themed to a **season**: Ringtown (spring), Summerland (summer), Fall City (autumn), Wintown (winter). ([Fiore](https://bulbapedia.bulbagarden.net/wiki/Fiore))
- **Landmarks:** Krokka Tunnel, Sekra Range, Fiore Temple, Jungle Relic, Kisara Plain, Lyra Forest, Olive Jungle, Dusk Factory, Panula Cave, Safra Sea, Waterworks, Go-Rock Base.
- **Culture:** Rangers instead of Trainers; no catching/battling culture.
- **Legendary/Mythical:** Manaphy Egg event; Ranger special missions allow Mew, Celebi, Deoxys. The world history notes Groudon and Kyogre retreat to Fiore to rest after their battle. ([Pokémon world](https://bulbapedia.bulbagarden.net/wiki/Pok%C3%A9mon_world), [Mythical Pokémon § Ranger series](https://bulbapedia.bulbagarden.net/wiki/Mythical_Pok%C3%A9mon))

### Almia (Shadows of Almia)
- **Basis:** Oshima/Hiyama subprefectures of Hokkaido (same real-world root as Sinnoh). ([Almia](https://bulbapedia.bulbagarden.net/wiki/Almia))
- **Biomes:** a volcanic island, a desert, a valley constantly covered in ice, lush forest, beaches, sea caves, highlands.
- **Settlements:** Chicole Village, Vientown, Pueltown, Shiver Camp, Haruba Village, Boyleland.
- **Landmarks:** Ranger School, Vien Forest, Hippowdon Temple, Crysta Cave, Volcano Cave, Nabiki Beach, Marine Cave, Chroma Highlands/Ruins, Hia Valley, Ice Lake, Almia Castle (icy castle), Haruba Desert, Sea of Wailord, Puel Sea, Altru Tower, Oil Field Hideout, Peril Cliffs.
- **Legendary/Mythical:** Celebi, Darkrai, Shaymin (Ranger Net); limited Manaphy Egg.

### Oblivia (Guardian Signs)
- **Basis:** Oki Islands. An archipelago of three major and four minor islands; "many ruins and legends". ([Oblivia](https://bulbapedia.bulbagarden.net/wiki/Oblivia))
- **Landmarks:** Teakwood Forest, Rasp Cavern, Lapras Beach, Coral Sea, Mt. Latolato, Wireless Tower, Hinder Cape, Noir Forest, Old Mansion, Daybreak Ruins, Canal Ruins, Silver Falls, Mt. Sorbet, Oblivia Ruins, **Rainbow Dais**, **Sky Fortress**, a submarine, and the "Sky". Ancient temples: Forest, Fire, Ice, Thunder, Dark, Light and Odd Temples, run by Steelhead oracles; built to honour Arceus.
- **Legendary/Mythical:** Arceus (temples/legends), Latios/Latias (summoning monuments), Raikou/Entei/Suicune, Ho-Oh (Rainbow Dais), Articuno/Moltres/Zapdos (controlled by the villain's flying fortress), Celebi (time travel); Ranger special missions: Mew, Celebi, Phione, Deoxys, Manaphy, Shaymin, Arceus.

### Ransei (Pokémon Conquest)
- **Basis:** feudal Japan; 17 kingdoms, each with a castle and a **Pokémon type theme**. ([Ransei](https://bulbapedia.bulbagarden.net/wiki/Ransei))
- **Kingdoms (type):** Aurora (Normal), Ignis (Fire, volcanoes), Greenleaf (Grass, greenhouse-dome castle), Fontaine (Water, rivers/waterfalls), Pugilis (Fighting, stadium castle), Violight (Electric, spires), Chrysalia (Bug, garden fields), Terrera (Ground, arid plain), Illusio (Psychic, floating rocks), Cragspur (Rock, stony mountains), Viperia (Poison, misty bogs), Yaksha (Dark, shadowy corner), Avia (Flying, castle above clouds), Valora (Steel, iron castle), Spectra (Ghost, floating lights), Nixtorm (Ice, icy mountain), Dragnor (Dragon, tall mountains, Infinite Tower). **Fairy is not represented** (the game predates Fairy).
- **Legendary/Mythical:** the region is shaped like **Arceus**; conquering all 17 kingdoms is said to bring Arceus's return. The Conquest Gallery Pokédex includes 9 Legendary species (Articuno, Registeel, Terrakion, Groudon, Dialga, Reshiram, Zekrom, Rayquaza, Mewtwo) plus Arceus.
- **Why it matters:** the 17 type-kingdoms are the cleanest canon precedent for a **type-themed zone** structure, and a direct warning against 1:1 copying (Ransei is explicitly the Arceus-shaped land of feudal Japan).

### Ferrum (Pokkén Tournament)
- **Basis:** Iriomote Island and Sardinia; name from Latin *ferrum* ("iron"). ([Ferrum](https://bulbapedia.bulbagarden.net/wiki/Ferrum))
- **Character:** battle-sport region; Synergy Stones and Synergy Power; FSBC broadcasts the Ferrum League; Battle AR/Battle Capsule arenas.
- **Areas:** Old Ferrum Town, Techne City, Tellur Town, Ferrum Stadium, Selen Island, Neos City, Haunted House, Thalia Beach. Arenas include Dragon's Nest (Rayquaza statue atop a mountain) and Dark Colosseum (a subspace rift created by Shadow Mewtwo).
- **Legendary/Mythical:** Shadow Mewtwo (feral, Shadow Synergy Stone), Rayquaza (arena icon), Suicune (Battle Pokémon). No wild ecology; a purely battle/arena region.

### Pasio (Pokémon Masters EX)
- **Character:** an artificial island built for the Pokémon Masters League; diverse environments — towns, forests, glaciers, volcanoes, mountains, caves, beaches; imported rock/soil and geodes. ([Pasio](https://bulbapedia.bulbagarden.net/wiki/Pasio))
- **Landmarks:** Centra City, Battle Villa, Champion Stadium, Trainer Lodge, Pasio Academy, villain-team hideouts.
- **Legendary/Mythical:** normally no wild Pokémon; **Hoopa's rings** bring in Legendary/Mythical Pokémon, and space-time distortions bring wild Pokémon temporarily. The seabed is the only known source of sync stones.
- **Why it matters:** the canonical precedent for a **hub region where every Legendary can appear** without a wild habitat — useful precedent for the Legendary quest structure, not for the continent's ecology.

### Lental (New Pokémon Snap)
- **Character:** an archipelago of four main islands plus smaller ones, each a different climate; **Crystabloom** flowers have island variants; the **Illumina phenomenon** makes certain Pokémon glow and grants a barrier that saved the region from a meteor 2,000 years ago. ([Lental](https://bulbapedia.bulbagarden.net/wiki/Lental), [Illumina phenomenon](https://bulbapedia.bulbagarden.net/wiki/Illumina_phenomenon))
- **Islands:** Florio (temperate grassland, freshwater lake, L.E.N.S. lab), Belusylva (mountainous forest, Founja Jungle, Mightywide River, foggy Elsewhere Forest), Maricopia (tropical, blue holes, coral reefs, seafloor), Voluca (Fireflow Volcano, barren badlands, desert, oasis), Durice (permanent ice/snow, Outaway Cave), Aurus (ancient ruins, origin of Crystablooms).
- **Illumina Pokémon:** Meganium, Wishiwashi, Steelix, **Xerneas**.
- **Why it matters:** a compact "one island = one biome + one signature spectacle" pattern, and an explicit link from a Legendary (Xerneas) to a non-combat, wonder-driven location.

### Sevii Islands (FireRed/LeafGreen)
- **Character:** nine main islands (seven settled) far south of Kanto; post-League archipelago with a Team Rocket evolution plot; pop. 212. ([Sevii Islands](https://bulbapedia.bulbagarden.net/wiki/Sevii_Islands))
- **Landmarks:** One–Seven Islands, Navel Rock, Birth Island, Tanoby Ruins (Unown), Altering Cave, Pattern Bush, Lost Cave, Icefall Cave, Ruin Valley, Sevault Canyon, Trainer Tower, Pokémon Network Center.
- **Legendary/Mythical:** the page explicitly lists **Moltres, Lugia, Ho-Oh and Deoxys**. A clean precedent for an optional postgame island chain holding event/legendary content.

### Orange Islands (anime-only)
- **Character:** a large tropical island chain south of Kanto and Johto, created for an anime filler arc; the Orange League is at Pummelo Island. ([Orange Islands](https://bulbapedia.bulbagarden.net/wiki/Orange_Islands))
- **Legendary/Mythical:** *Pokémon the Movie 2000: The Power of One* is set on Shamouti Island in the Orange Islands and features **Lugia** and the three Legendary birds. ([M02](https://bulbapedia.bulbagarden.net/wiki/M02))
- **Caveat:** anime-only, not a core-series region; use only as an island-culture motif, not as a canon map.

---

## 3. Comparison matrix

| Region | Real-world basis | Climate | Signature biomes | Signature landmarks | Settlements (count) | Legendary/Mythical signature | Unique system/mechanic |
|---|---|---|---|---|---|---|---|
| Kanto | Kantō, Japan | Very temperate | Forest/plains, bay, mountains, urban-rural contrast | Indigo Plateau, Mt. Moon, Cerulean Cave, Seafoam, Power Plant | 10 | Birds, Mewtwo, Mew | Gym/League; no myth tradition |
| Johto | Kansai, Japan | Temperate, wetter | Rural lowlands, eastern mountains, forest, crater lake | Ruins of Alph, Bell/Burned Towers, Ilex Forest, Whirl Islands | 10 | Beasts, Ho-Oh, Lugia, Celebi | Towers/shrines; roaming beasts |
| Hoenn | Kyushu (rotated) | Warm/tropical | Ocean ≈ land, rainforest, desert, volcano, beaches | Mt. Chimney, Sky Pillar, Sootopolis crater, Seafloor Cavern | 16 | Weather trio, Regis, Eon duo, Jirachi/Deoxys | Dive, weather routes, ash |
| Sinnoh | Hokkaido (+Sakhalin) | Cool, snowy north | Central mountain, 3 lakes, marsh, snow, volcano isle, underground | Mt. Coronet/Spear Pillar, Stark Mountain, Great Marsh, lakes | 14 + Battle Zone | Creation trio, lake trio, Heatran, Regigigas, Cresselia; Manaphy/Phione, Darkrai, Shaymin, Arceus | Distortion World, underground, fog |
| Unova | NYC metro / NY State | Seasonal (4 seasons) | Metropolis, desert, magnetic cave, forests, wetlands, tundra, coast | Chargestone Cave, Dragonspiral Tower, Desert Resort, Giant Chasm | 21 | Tao trio, Swords, Forces; Victini, Keldeo, Meloetta, Genesect | Seasons, bridges/subway, Entralink |
| Kalos | Northern France | Varied; snowy east | 3 divisions: forested central, coastal, mountainous; châteaux | Parfum Palace, Reflection Cave, Frost Cavern, Terminus Cave, Pokémon Village | 16 | Aura trio; Diancie, Hoopa, Volcanion | Mega Evolution (out of scope), star layout |
| Alola | Hawaii | Tropical; snow on Lanakila | 4 islands, volcano, jungle, desert, canyon, artificial island | Ruins, Altars/Lakes of Sunne & Moone, Vast Poni Canyon, Aether Paradise | 9 + Royal Ave + League | Tapu quartet, Light trio, Type: Null; Magearna, Marshadow, Zeraora, Meltan/Melmetal | Island challenge, Ultra Space/Wormholes, regional forms |
| Galar | UK (GB; IoM; Scotland) | Temperate, frozen tundra | Wild Area, plains, industrial city, tangle, tundra, snow peaks | Wild Area, Slumbering Weald, Crown Tundra ruins, Dyna Tree | 12 | Hero duo, Eternatus, Calyrex, Regis, Galarian birds; Zarude | Dynamax (out of scope), Wild Area, stadium culture |
| Paldea | Iberian Peninsula | Four provinces + crater | South rivers/wetlands/olive/canyon; West desert/cliffs; East forest/badlands; North lake/bamboo/snow; central crater | Great Crater/Area Zero, Glaseado, Casseroya, Asado Desert, Tagtree Thicket | 12 | Treasures of Ruin, Paradox duo, Terapagos, Ogerpon/Loyal Three, Pecharunt | Open-world provinces, Terastal, Area Zero |
| Hisui | Hokkaido/Ezo | Harsh; sub-climates | Fieldlands, mirelands, coastlands, highlands, icelands | Temple of Sinnoh, Celestica Ruins, Firespit Island, Snowpoint Temple | 1 village + 2 settlements | 13 Legendary incl. Enamorus; 5 Mythical incl. Arceus | Noble Pokémon, space-time distortions |
| Kitakami | Tōhoku, Japan | Rural mountain | Oni Mountain, gorge, woods, lake, fields, wasteland, orchard | Oni Mountain, Crystal Pool, Timeless Woods, Loyalty Plaza | 2 | Loyal Three, Ogerpon, Pecharunt | Mask lore, festival, area Zero tie |
| Blueberry/Terarium | Unova ocean (artificial) | Regulated artificial biomes | Savanna, Coastal, Canyon, Polar, Chargestone Cavern | Terarium, Terarium Core, Central Plaza | 0 (academy) | Terapagos/Pecharunt in dex; Snacksworth Treats → Legends in Paldea | Artificial dome biomes, BP/BB League |
| Orre | Phoenix, Arizona | Arid desert | Desert wasteland, small green mountain region, volcano isle, underground town | Mt. Battle, Phenac City, Realgam Tower, Citadark Isle, The Under | 5 | Shadow Lugia, Ho-Oh, Celebi, snaggable Legends | Shadow Pokémon, Colosseums, no League |
| Fiore | Okayama/Hyōgo/Shōdo | Temperate, 4-season cities | Mountain, forest, jungle, sea, cave, factory | Fiore Temple, Jungle Relic, Fiore Temple, Dusk Factory | 4 | Manaphy; Ranger missions (Mew, Celebi, Deoxys) | Ranger capture |
| Almia | Hokkaido (Oshima/Hiyama) | Cold north valley, desert, volcano | Volcano isle, desert, icy valley, forest, highlands, sea cave | Almia Castle, Hippowdon Temple, Altru Tower, Haruba Desert | 6 | Celebi, Darkrai, Shaymin; Manaphy egg | Ranger capture |
| Oblivia | Oki Islands | Maritime archipelago | 7 islands, forests, ruins, coral sea, sky fortress | Rainbow Dais, Sky Fortress, Oblivia Ruins, 7 temples | 3 + resorts | Arceus, Eon duo, beasts, Ho-Oh, birds, Celebi | Ranger signs; time travel |
| Ransei | Feudal Japan | Varied by kingdom | 17 type-themed kingdoms (Normal…Dragon) | Dragnor Infinite Tower, 17 castles | 17 kingdoms | Arceus (region-shaped); 9 Legends in gallery dex | Conquest; type kingdoms |
| Ferrum | Iriomote/Sardinia | Arena-centric | Different arenas; no wilds | Dragon's Nest, Dark Colosseum, Ferrum Stadium | 8 areas | Shadow Mewtwo, Rayquaza, Suicune | Synergy Stones, Pokkén arenas |
| Pasio | Artificial island | Simulated biomes | Towns, forests, glaciers, volcanoes, mountains, caves, beaches | Centra City, Champion Stadium, Battle Villa, Pasio Academy | 1 city | Hoopa-summoned Legends/Mythicals; no native wilds | Sync stones, PML |
| Lental | Archipelago | 4+ island climates | Grassland/lake, forest/jungle/river, tropical reef/seafloor, volcano/badlands/desert, ice/cave, ruins | L.E.N.S., Mightywide River, Fireflow Volcano, Ruins of Remembrance | Research camp | Xerneas (Illumina), Meganium, Wishiwashi, Steelix | Illumina phenomenon, Crystabloom |
| Sevii Islands | Kanto-adjacent archipelago | Maritime | 7 settled islands, caves, ruins, volcano | Navel Rock, Birth Island, Tanoby Ruins, Trainer Tower | 7 island towns | Moltres, Lugia, Ho-Oh, Deoxys | Postgame island chain |
| Orange Islands | Anime-only tropical chain | Tropical | Islands with varied microclimates | Shamouti Island, Pummelo Island | — | Lugia + Legendary birds (M02) | Anime Orange League |

---

## 4. Legendary/Mythical associations (data-backed cross-check)

Legendary/Mythical sets: PokeAPI flags give **71 Legendary + 23 Mythical = 94** among 1,025 species, matching Bulbapedia's [Legendary](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) (71) and [Mythical](https://bulbapedia.bulbagarden.net/wiki/Mythical_Pok%C3%A9mon) (23) counts. The table below is **Pokédex membership** from PokeAPI regional Pokédexes — a zone should use *signature lore* (from the profiles above) rather than dex membership, because dexes import older Legendaries (e.g., Johto's dex lists Kanto's birds/Mewtwo/Mew; Kalos Mountain lists Mewtwo; Alola lists Zygarde; Crown Tundra lists Kanto's birds and Swords).

| Regional dex (PokeAPI id) | Dex size | Legendary count | Mythical count | Notable (dex) |
|---|---|---|---|---|
| Kanto (2) | 151 | 4 | 1 | Articuno, Zapdos, Moltres, Mewtwo / Mew |
| Johto (3, 7) | 251/256 | 9 | 2 | + Raikou, Entei, Suicune, Lugia, Ho-Oh / Celebi |
| Hoenn (4, 15) | 202/211 | 8 | 2 | Regirock/ice/steel, Latias/Latios, Kyogre/Groudon/Rayquaza / Jirachi, Deoxys |
| Sinnoh (5, 6) | 151/210 | 5–6 | 1 | Uxie/Mesprit/Azelf, Dialga/Palkia (+Giratina) / Manaphy |
| Unova (8, 9) | 156/301 | 9 | 4 | Swords, Forces, Reshiram/Zekrom/Kyurem / Victini, Keldeo, Meloetta, Genesect |
| Kalos Central (12) | 153 | 0 | 3 | — / Diancie, Hoopa, Volcanion |
| Kalos Coastal (13) | 153 | 3 | 0 | Articuno, Zapdos, Moltres |
| Kalos Mountain (14) | 151 | 4 | 0 | Xerneas, Yveltal, Zygarde, Mewtwo |
| Alola (16, 21) | 302/403 | 12 | 2–3 | Type: Null/Silvally, Zygarde, Tapu quartet, Cosmog/Cosmoem, Solgaleo/Lunala/Necrozma / Magearna, Marshadow (+Zeraora) |
| Galar (27) | 400 | 5 | 0 | Type: Null/Silvally, Zacian, Zamazenta, Eternatus |
| Isle of Armor (28) | 211 | 2 | 1 | Kubfu, Urshifu / Zarude |
| Crown Tundra (29) | 210 | 14 | 0 | Regis, Galarian birds, Swords, Glastrier, Spectrier, Calyrex |
| Hisui (30) | 242 | 13 | 5 | Lake trio, Heatran, Regigigas, Cresselia, Forces + Enamorus, Dialga/Palkia/Giratina / Arceus, Phione, Manaphy, Shaymin, Darkrai |
| Paldea (31) | 400 | 6 | 0 | Treasures of Ruin, Koraidon, Miraidon |
| Kitakami (32) | 200 | 4 | 0 | Loyal Three, Ogerpon |
| Blueberry (33) | 243 | 1 | 1 | Terapagos / Pecharunt |
| Ransei Conquest Gallery (11) | 200 | 9 | 1 | Articuno, Registeel, Terrakion, Groudon, Dialga, Reshiram, Zekrom, Rayquaza, Mewtwo / Arceus |

Sources: `https://pokeapi.co/api/v2/pokedex/<id>/`; lore from the Bulbapedia region, Legendary, and Mythical pages cited in §1. Mythical titles not in any regional dex (e.g., Mew, Celebi, Jirachi, Deoxys, Arceus, etc.) should be placed by lore, not dex membership.

**Design implication:** if every Legendary/Mythical gets a unique 3–5 beat quest (separate tickets), each **zone** needs at least one lore-bearing landmark or anomaly where a signature Legendary can be anchored without recreating the canon site. The profiles above give ~30 such motif slots (tower, shrine, crater, cloud peak, deep sea floor, meteor field, ancient ruin, corrupted facility, etc.).

---

## 5. Habitat coverage checklist

### 5a. Canon habitat taxonomies (grounding)

1. **FRLG "habitat" Pokédex** — the classic 9-category taxonomy ([List of Pokémon by habitat](https://bulbapedia.bulbagarden.net/wiki/List_of_Pok%C3%A9mon_by_habitat)): Grassland (80), Forest (71), Water's-edge (47), Sea (40), Mountain (45), Rough-terrain (27), Cave (29), Urban (37), Rare (10) — **386 species total (Gens I–III only)**. PokeAPI's `/api/v2/pokemon-habitat/<name>/` endpoints match exactly; its `species.habitat` field is **null for Gens IV–IX** (639 of 1,025 species), so this taxonomy is a baseline, not full coverage. "Rare" is the 10 mythic/legendary species (Articuno, Zapdos, Moltres, Mewtwo, Mew, Unown, Lugia, Ho-Oh, Rayquaza, Deoxys).
2. **Scarlet/Violet "Biome" spawn system** — **23 biomes** governing wild spawns ([Biome](https://bulbapedia.bulbagarden.net/wiki/Biome)): Bamboo Forest, Beach, Cave, Cave Water, Chargestone, Desert, Flower, Forest, Lake, Mine, Mountain, Ocean, Olive, Prairie, Riverside, Rocky Area, Ruins, Snowfield, Swamp, Town, Underground, Volcano, Wasteland. Paldea uses 19; Kitakami 10; the Terarium 14 (+Chargestone). This is the most current, species-linked habitat taxonomy and should be the **primary backbone** for the continent's biome labels.
3. **Terarium macro-biomes** — Savanna, Coastal, Canyon, Polar (plus Chargestone Cavern and the dome itself); each is a curated climate/ecosystem with a regulated temperature and artificial sky. ([Terarium](https://bulbapedia.bulbagarden.net/wiki/Terarium))
4. **B2W2 Habitat List** — location-based areas with field/surf/fishing sections (e.g., Castelia Sewers, Desert Resort, Relic Castle, Chargestone Cave, Moor of Icirrus, Giant Chasm, Abyssal Ruins, Hidden Grotto-like phenomena, etc.); useful precedent for **sub-area habitat displays** per zone. ([Habitat List](https://bulbapedia.bulbagarden.net/wiki/Habitat_List))

### 5b. All-species continent checklist

Tier: **C = Core** (large, physically connected, required for the bulk of species), **S = Secondary** (must exist, may be compact/instanced), **X = Special/anomaly** (instanced or quest-gated, required for a small set). "Anchors" are illustrative species strongly tied to that habitat in canon; verify exact rosters in the roster ticket.

| # | Habitat (checklist item) | Tier | Canon precedents | Required features on the new continent | Illustrative anchors |
|---|---|---|---|---|---|
| 1 | **Ocean / open sea** | C | Hoenn sea routes & Dive; Alola seas; Galar Workout/Frigid Sea | At least 2 large sea zones, deep-water dive section, storm route, ferry lanes, sea legends | Kyogre, Lugia, Wailord, Mantine, Dhelmise, Phione, Manaphy (cold seafloors) |
| 2 | **Coast / beach** | C | Kanto bay & Seafoam; Johto Cianwood; Hoenn beaches; Alola Hauʻoli/Hano; Galar Hulbury | Sand beach, rocky shore, dunes, tidepools, coastal cliffs, port access | Seel/Dewgong, Shellder/Cloyster, Staryu/Starmie, Krabby/Kingler, Pyukumuku, Wimpod, Sandygast |
| 3 | **Coral reef / seafloor** | S | Lental Maricopia Reef & Lental Seafloor; Hoenn underwater | Shallow reef + blue hole + luminous seafloor; dive traversal | Corsola, Mareanie, Lumineon, Wishiwashi, Clamperl, Qwilfish |
| 4 | **Lake / pond** | C | Sinnoh's three lakes; Johto Lake of Rage; Paldea Casseroya; Alola Lake of Sunne/Moone | 3+ distinct lakes (sacred, crater, mountain, lowland ponds); fishing; island shrines | Lake guardians, Magikarp/Gyarados, Psyduck/Golduck, Lotad, Slowpoke, Basculin, Dratini |
| 5 | **River / waterfall** | C | Kalos rivers; Unova's two rivers; Paldea Riverside; Lental Mightywide River | Source-to-sea river with waterfalls, bridges, riverbanks, delta | Poliwag line, Wooper, Buizel, Finneon, Lapras, Milotic, Magikarp |
| 6 | **Marsh / swamp / wetland / bog** | C | Sinnoh Great Marsh; Hisui Crimson Mirelands; Galar Soothing Wetlands; Paldea Swamp | Flooded marsh with fog, mudflats, reeds, peat, rain, boardwalks | Wooper/Quagsire, Croagunk, Shellos/Gastrodon, Goomy, Lotad, Stunfisk, Tympole, Paldean Wooper |
| 7 | **Cave Water / underground lake** | S | Kitakami Chilling Waterhead/Crystal Pool; Paldea Cave Water; Sinnoh underground | Flooded cavern, Underground Lake/Pool, waterfall in a cave, crystal-lit water | Wooper, Psyduck, Goldeen, Barboach, Wishiwashi, Carbink, Sableye, Noibat |
| 8 | **Grassland / prairie / savanna** | C | Kanto plains; Galar Wild Area; Paldea South Province; Terarium Savanna | Big open plains with tall grass, hills, scattered ponds, burrows | Pidgey/Rattata line, Tauros, Ponyta, Mareep, Rookidee, Lechonk, Stantler, Doduo |
| 9 | **Flower meadow / orchard / farmland** | S | Paldea Flower/Olive; Kitakami Apple Hills; Sinnoh Floaroma; Fiore four-season cities | Flower fields, berry/olive/apple orchards, terraced farms, windmills | Shaymin, Comfey, Flabébé, Oricorio, Ribombee, Combee/Vespiquen, Smoliv, Applin, Bounsweet |
| 10 | **Forest (temperate / ancient / dark / foggy)** | C | Kanto Viridian; Johto Ilex; Sinnoh Eterna; Unova Pinwheel/Lostlorn; Galar Glimwood Tangle; Paldea Tagtree | At least 3 forest variants: open wood, dense ancient wood, dark/foggy enchanted wood; canopy, moss, hollows | Celebi, Pikachu, Caterpie/Weedle lines, Stantler, Trevenant, Phantump, Munchlax, Zarude |
| 11 | **Jungle / rainforest / bamboo** | C | Hoenn rainforest; Alola Lush Jungle; Paldea Bamboo Forest; Lental Founja Jungle | Humid rainforest with giant trees, vines, waterfalls; bamboo grove; treehouse settlement | Exeggutor, Toucannon, Passimian, Oranguru, Komala, Pangoro/Pancham, Bounsweet, Tropius |
| 12 | **Mountain / highlands / canyon / badlands** | C | Sinnoh Coronet; Hoenn Mt. Chimney; Galar Snowslide; Paldea Glaseado/Rocky; Kitakami Fellhorn | Continuous central range; canyons, mesas, cliffs, scree, high plateaus; mountain passes | Machop line, Rhyhorn, Aron, Skarmory, Drilbur, Rockruff, Rolycoly, Kleavor, Hisuian Growlithe |
| 13 | **Snowfield / glacier / frozen lake** | C | Sinnoh north; Hisui Alabaster Icelands; Galar Crown Tundra; Alola Lanakila; Paldea Glaseado | Glacier, snowfields, icy cave, frozen lake, hot spring, snowbound village | Snover/Abomasnow, Alolan Vulpix/Ninetales, Swinub/Mamoswine, Cetitan, Glastrier, Regice, Froslass, Eiscue |
| 14 | **Desert / dunes / oasis** | C | Hoenn desert; Unova Desert Resort; Alola Haina; Paldea Asado; Orre wasteland; Galar Potbottom | Sand dunes, sandstone ruins, oasis, sandstorms, caravan town | Trapinch/Vibrava/Flygon, Cacnea/Cacturne, Hippopotas, Sandile, Silicobra, Baltoy, Sandshrew, Sigilyph |
| 15 | **Volcano / ash fields / hot springs** | C | Hoenn Mt. Chimney; Sinnoh Stark Mountain; Alola Wela; Lental Fireflow; Galar Circhester springs | Active volcano, lava tubes, ashfall roads, geothermal springs, crater city | Heatran, Magcargo, Torkoal, Moltres, Volcanion, Coalossal, Turtonator, Salandit, Torkoal |
| 16 | **Wasteland / mine / quarry** | S | Unova Twist Mountain; Kalos Terminus Cave; Galar Galar Mine; Paldea Mine; Lental Barren Badlands | Open-pit mine, abandoned coal/ore mine, toxic badlands, spoil heaps, mine carts/tunnels | Roggenrola/Boldore, Drilbur/Excadrill, Aron/Lairon, Carbink, Klefki, Galarian Yamask, Sableye |
| 17 | **Cave / cavern / crystal / magnetic** | C | Kanto Mt. Moon/Cerulean; Johto Dark Cave; Unova Chargestone; Galar Courageous Cavern; Paldea Colonnade | Limestone caverns, crystal cavern (Chargestone analogue), magnetic fields, lava tube, underground city | Zubat line, Onix/Steelix, Geodude, Carbink, Mawile, Noibat, Dreepy, Magnemite, Nosepass, Minior? |
| 18 | **Underground (deep)** | X | Sinnoh Grand Underground; Paldea Area Zero Underdepths; Unova Clay Tunnel; Kitakami Chilling Waterhead | Deep crystalline cavern/underdepths, underground river, ancient sealed chamber | Carbink, Sableye, Gigalith, Tyranitar, Terapagos (deep), Unown? |
| 19 | **Ruins / ancient sites / towers / shrines** | C | Johto Ruins of Alph & towers; Sinnoh Spear Pillar/Celestica; Unova Relic Castle/Dragonspiral; Paldea shrines; Oblivia temples; Orre Realgam | At least 4 distinct ruin vocabularies: script/tablet ruins, tomb/sarcophagus, temple/pillar summit, sealed shrine; plus one "lost civilization" | Unown, Bronzor/Bronzong, Golett/Golurk, Honedge, Baltoy/Claydol, Cofagrigus, Sigilyph, Regis, Treasures of Ruin, Arceus |
| 20 | **Town / city / port / market** | C | Kanto Saffron/Celadon; Unova Castelia/Nimbasa; Kalos Lumiose; Galar Wyndon; Paldea Mesagoza; Alola Hauʻoli | One true metropolis, 3–5 towns, a port, market street, academy/library, plaza, lighthouse | Pidove, Trubbish, Meowth, Eevee, Growlithe, Magnemite, Abra, Hatenna, Pawmi, Fidough |
| 21 | **Industrial / power / factory / sewer / rail** | C | Kanto Power Plant; Hoenn New Mauville; Unova Virbank Complex/Chargestone; Sinnoh Valley Windworks; Galar Motostoke/Energy Plant; Kalos Power Plant; Orre Cipher Lab | Power plant (solar/geothermal/wind), steam/industrial city, factory, rail/subway, sewers, laboratory, abandoned facility | Koffing/Weezing, Grimer/Muk, Magnemite/Magneton, Voltorb/Electrode, Klang/Klinklang, Garbodor, Varoom, Galarian Weezing |
| 22 | **Sky / peak / cloud / space** | S | Hoenn Sky Pillar; Galar Crown Shrine/peaks; Paldea Glaseado; Oblivia Sky Fortress; Pasio; Lental Elsewhere Forest | Highest peak/summit approach, cloud-layer zone, wind turbines/observatory, meteor field, sky ruins; optional "floating" anomaly | Rayquaza, Articuno/Zapdos/Moltres, Ho-Oh, Lugia, Drifloon, Minior, Clefairy, Deoxys, Elgyem, Starmie |
| 23 | **Cemetery / haunted site** | S | Kanto Pokémon Tower; Johto Burned Tower; Kalos Lost Hotel/Strange House; Alola Hauʻoli Cemetery; Unova Strange House; Galar Old Cemetery | Graveyard, haunted mansion/hotel, ghost-light marsh, abandoned shrine | Gastly line, Misdreavus/Mismagius, Duskull, Shuppet, Litwick, Mimikyu, Sinistea, Greavard, Phantump |
| 24 | **Sacred grove / ancient tree / crystal grove** | S | Johto Ilex; Galar Ballonlea/Glimwood; Kitakami Timeless Woods; Paldea Crystal Pool; Kalos Laverre | Giant ancient tree, glowing crystal pool, sacred spring, moonlit clearing, "fairy ring" | Celebi, Phantump, Xerneas, Clefairy, Carbink, Fomantis, Morelull, Poltchageist |
| 25 | **Ultra Space / wormhole / alien world** | X | Alola Ultra Wormholes, Ultra Megalopolis, Ultra Beast homeworlds; Galar Eternatus meteor; Lental meteor | Instanced "wormhole" zone with alien biome pods (deep sea, jungle, desert, plant, forest, crater, city ruin); no permanent overworld footprint | Ultra Beasts (Nihilego, Buzzwole, Pheromosa, Xurkitree, Celesteela, Kartana, Guzzlord, etc.); Cosmog line; Eternatus? |
| 26 | **Distortion / reverse world** | X | Sinnoh Distortion World; ORAS "gap in the sky"; BDSP Distortion Room; Hisui rifts | Non-Euclidean instanced zone with inverted physics, floating islands, mirror/glitch visuals; accessible only through a story rift | Giratina (Origin), possibly "distorted" echoes |
| 27 | **Time/space anomalies (Area Zero / rifts)** | X | Paldea Area Zero & Underdepths; Hisui space-time distortions; Alola Ultra Wormholes; Pasio distortions | A sealed central crater/anomaly with layered depths, crystalline underdepths, paradox fauna, and a "past/future" visual split | Koraidon, Miraidon, Terapagos, Paradox Pokémon (not Legendary) |
| 28 | **Artificial biome dome / conservatory** | S | Unova Blueberry Academy Terarium | Optional late-game dome housing 4 curated biomes (savanna, coastal, canyon, polar) with regulated climate; useful for regional forms and rare spawns | Regional forms (Alolan, Galarian, Hisuian, Paldean), starters, rare imports |
| 29 | **Battle/arena district** | S | Unova PWT; Galar stadiums; Ferrum arenas; Orre Colosseums; Alola Battle Royal Dome; Paldea academy | League/arena complex with distinct themes, crowd, broadcast; optional, since league is optional | — (facility; not species habitat) |
| 30 | **Dream / psychic / otherworld** | X | Unova Dreamyard/Dream World/Entralink; Sinnoh Fullmoon/Newmoon Islands; Hoenn Mirage Island; Oblivia "Sky" | Optional psychic dreamscape/soft-reality zone; moon-gated island; mirage island | Cresselia, Darkrai, Munna, Drowzee, Hypno, Abra, Uxie/Mesprit/Azelf, Mesprit, Mew |

### 5c. Coverage rules that fall out of the data

- **All 9 FRLG habitats must exist** and be reachable early: Grassland, Forest, Water's-edge, Sea, Mountain, Rough-terrain, Cave, Urban, Rare. (Rare maps to the Legendary/quest layer, not a wild biome.)
- **All 23 S/V biome labels should have at least one zone** (or a sub-area) so every species' spawn rules can be expressed with canon vocabulary: Bamboo Forest, Beach, Cave, Cave Water, Chargestone, Desert, Flower, Forest, Lake, Mine, Mountain, Ocean, Olive, Prairie, Riverside, Rocky Area, Ruins, Snowfield, Swamp, Town, Underground, Volcano, Wasteland.
- **All 4 Terarium macro-biomes** are echoed: Savanna (grassland), Coastal (beach/sea), Canyon (rock/desert), Polar (snow/ice). Because these are artificial, they can be folded into natural zones rather than duplicating a dome; the dome is optional (ticket decision).
- **Species classes that stress coverage** (flag for the roster/geography tickets):
  - *Marine/deep-sea*: Kyogre, Lugia, Manaphy, Phione, Dhelmise, Wailord, Mantine, Clamperl, Relicanth, Chinchou/Lanturn, Finneon, Lumineon.
  - *Freshwater*: Basculin/Basculegion, Goldeen/Seaking, Magikarp/Gyarados, Poliwag line, Wooper/Quagsire, Slowpoke line, Lotad line, Buizel, Finneon, Barboach/Whiscash, Tympole line.
  - *Fossil/ruins/artificial*: Omanyte/Kabuto/Aerodactyl/Lileep/Anorith/Shieldon/Cranidos/Tirtouga/Archen/Tyrunt/Amaura/Dracozolt/Arctozolt/Dracovish/Arctovish (needs a fossil lab or excavation site; P2 Laboratory/Devon/Oreburgh/Mt. Moon precedents), Porygon (lab), Magearna/Meltan/Melmetal/Golett/Baltoy/Klink (constructed), Genesect (fossil + lab).
  - *Extraterrestrial / space*: Clefairy line (moon), Staryu/Starmie, Solrock/Lunatone, Lunatone, Minior, Elgyem/Beheeyem, Deoxys, Eternatus (meteor), Rayquaza (ozone).
  - *Volcanic*: Heatran, Moltres, Volcanion, Magcargo, Torkoal, Coalossal, Turtonator, Salandit, Carkol, Rolycoly, Larvesta/Volcarona.
  - *Snow/ice*: Snover/Abomasnow, Swinub/Mamoswine, Alolan Vulpix/Ninetales, Cetoddle/Cetitan, Glastrier, Regice, Froslass, Snorunt, Spheal, Eiscue, Crabominable, Beartic, Cubchoo.
  - *Desert*: Trapinch/Flygon, Cacnea/Cacturne, Hippopotas/Hippowdon, Sandile/Krokorok/Krookodile, Silicobra/Sandaconda, Baltoy/Claydol, Sigilyph, Sandshrew/Sandslash, Dwebble/Crustle.
  - *Ghost/cemetery/tower*: Gastly line, Misdreavus, Duskull, Shuppet, Litwick line, Mimikyu, Sinistea/Polteageist, Greavard/Houndstone, Phantump/Trevenant, Yamask/Cofagrigus.
  - *Mountain/dragon*: Dratini line (Dragon's Den precedent), Bagon line (Meteor Falls), Gible line, Deino line, Jangmo-o line, Axew line, Trapinch line, Tyrunt, Goomy line, Dreepy line, Aron line, Rhyhorn line, Skarmory, Beldum line (Meteor Falls).
  - *Urban/industrial*: Koffing/Weezing, Grimer/Muk, Magnemite line, Voltorb/Electrode, Trubbish/Garbodor, Pidove, Meowth, Eevee, Growlithe, Varoom/Revavroom, Klawf? (no), Cufant/Copperajah.
  - *Ultra Beasts*: require the Ultra Space/wormhole instanced habitat (or equivalent "breach" sites); repeatable per map scope.
  - *Paradox Pokémon*: require Area Zero/Underdepths-like anomaly (or equivalent "time rift"); repeatable per map scope.
  - *Legendary/Mythical*: each one's signature environment is in §1/§4; under the charter these are one-per-save quest anchors, not wild spawns, so the continent needs **landmark access**, not necessarily a unique biome per Legendary.

---

## 6. Mapping classic-region motifs onto original region-inspired zones

> **Do-not-copy warning.** The map explicitly forbids recreating canon regions as playable maps; they may inspire biomes and landmarks only. Do **not** trace canon layouts, reuse canon settlement/town name sets, mirror the Kanto→Johto or Sinnoh→Hisui geography, or build "Ransei 2". Abstract the motif (e.g., "central dividing mountain with a summit shrine", "forest town built in trees", "desert oasis city"), then **compose 2–3 motifs per original zone**, **swap the cultural/real-world inspiration** (e.g., use a different continent's architecture and festival traditions), and **rename everything**. A zone should never be a 1:1 translation of one region; it should be a new place that *feels* region-inspired.

Proposed original zones (working labels only — **proposals**, not decisions; the geography ticket owns the final names/layout). Each row lists the classic motifs it draws on and what makes it new. The goal is that the union of zones covers every item in §5b and every Legendary signature slot in §4.

| Original zone (proposal) | Classic motifs drawn from | What the zone is | Species/habitat coverage | Anti-copy check |
|---|---|---|---|---|
| **A1 — Hearthplain** | Kanto (temperate starter belt, urban-rural contrast), Johto (rural traditions) | Rolling temperate lowlands with a starter town, a market town, and a rail line toward the big city; first gym/league-free onboarding | Grassland, Prairie, Flower, Forest edge, Town, Riverside, Woodland | New geography: not Kanto's 10-town loop; use a different cultural root (e.g., Mediterranean/Balkan hilltowns) and a river-valley orientation |
| **A2 — Spireward Range** | Sinnoh (central dividing range), Johto (Mt. Silver), Galar (Crown Tundra ruins), Kanto (Victory Road) | Continent's spine: jagged pass, snowbound summit, wind-scoured plateau, ancient summit shrine and hidden cave network | Mountain, Snowfield, Rocky Area, Cave, Ruins, Sky/peak, Chargestone/Magnetic cave | Not a north–south Mt. Coronet cut; make it a diagonal crescent with a volcanic arm, and do not reproduce Spear Pillar's architecture |
| **A3 — Cinder Caldera** | Hoenn (Mt. Chimney, Lavaridge springs, Sootopolis crater), Sinnoh (Stark Mountain), Galar (Circhester springs), Paldea (Firescourge Shrine) | Volcanic highland around an active caldera: ashfall roads, hot springs town, lava-tube caves, crater lake | Volcano, Cave, Cave Water, Wasteland, Mountain, Hot springs, Town, Ruins | Not Hoenn's NW volcano + Sootopolis pairing; combine with an industrial geothermal plant and a distinct caldera-lake village |
| **A4 — Tideglass Archipelago** | Hoenn (sea routes, Dive), Alola (island chain, tapu ruins), Lental (reef/seafloor), Sevii (postgame islands) | A chain of 3–4 islands with a port hub, reef/blue-hole dive, stormy strait, island shrines, and a seafloor trench | Ocean, Coast/Beach, Reef, Seafloor, Lake, Ruins, Town, Sky/sea route | Original island shapes/cultures; not Hawaii's four named islands or Hoenn's 134-route map; each island gets its own microculture (e.g., fishing, storm-calling, astronomy) |
| **A5 — Mirewood Basin** | Sinnoh (Great Marsh), Hisui (Crimson Mirelands), Galar (Soothing Wetlands), Paldea (South Province swamps), Johto (Slowpoke Well) | A vast foggy wetland with peat bogs, red-clay mud, stilted villages, ancient bog offerings, and a hidden sunken ruin | Swamp, Marsh, Riverside, Lake, Cave Water, Ruins, Forest, Town, Fog weather | Not Pastoria/Great Marsh; add rice paddies (Kitakami/Kalos motif), a floating reed village, and unique bog-temple architecture |
| **A6 — Glimmerwood** | Johto (Ilex), Sinnoh (Eterna/Old Chateau), Galar (Glimwood Tangle/Ballonlea), Unova (Lostlorn), Paldea (Tagtree Thicket), Johto (Burned Tower) | An ancient, bioluminescent forest with giant hollow trees, treehouse town, mossy shrines, and a haunted grove | Forest, Bamboo Forest, Flower, Cave, Ruins, Town, Haunted site | Not a copy of Ilex/Eterna/Glimwood; mix bioluminescent fungi, firefly festival culture, and a unique "hollow-tree metropolis" |
| **A7 — Sunscar Badlands** | Orre (desert wasteland, oases), Unova (Desert Resort/Relic Castle), Alola (Haina), Paldea (Asado), Galar (Potbottom) | Arid canyon-and-dune country with an oasis city, sandstone tombs, a fossil dig, an abandoned mine, and a desert gas-station-style outpost | Desert, Rocky Area, Canyon, Mine, Ruins, Cave, Town, Wasteland | Not Orre's Phoenix-by-number or Unova's Relic Castle; add a caravan/star-observatory culture and a sinkhole oasis |
| **A8 — Frostveil Highlands** | Sinnoh (north snow), Hisui (Alabaster Icelands), Galar (Crown Tundra), Alola (Lanakila), Kalos (Frost Cavern) | A frozen highland of glaciers, ice caves, a hot-spring town, snowbound ruins, and an aurora-lit peak | Snowfield, Glacier, Ice cave, Cave, Lake, Mountain, Hot spring, Ruins, Town | Not Snowpoint/Crown Tundra; combine a glacier-carved fjord with a different winter-solstice culture and an ice-fishing village |
| **A9 — Riftward/Deepreach** | Sinnoh (Distortion/Turnback), Paldea (Area Zero/Underdepths), Unova (Chargestone/Clay Tunnel), Kitakami (Chilling Waterhead/Crystal Pool) | A deep cavern system of crystal, magnetic rock, underground rivers, sealed ruins, and a central "underdepths" anomaly; connects to the crater | Cave, Cave Water, Chargestone, Underground, Ruins, Lake, Wasteland, Boss arena | Not a copy of Area Zero's crater or Distortion World's Escher geometry; use a "sunken caldera + crystal vein" identity and a distinct colour/glitch language |
| **A10 — Cinderworks & Harborline** | Kanto (Saffron/Celadon/Vermilion, Power Plant), Unova (Castelia/Nimbasa/Virbank/Subway), Galar (Motostoke/Energy Plant/Wyndon), Kalos (Lumiose/Poké Ball Factory), Alola (Hauʻoli) | Two linked human hubs: a steam/industrial city and a port metropolis with academy, market, lighthouse, bridges, sewers, rail | Town, Industrial, Power Plant, Port, Sewers, Urban, Laboratory, Bridge, Market | Not a 1:1 NYC/Tokyo/London/Paris stand-in; eclectically blend architectural traditions and give each hub a distinct civic function (research vs. trade) |
| **A11 — Canopy Reach** | Hoenn (rainforest), Alola (Lush Jungle), Paldea (Bamboo Forest/Tagtree), Lental (Founja Jungle/Mightywide River), Kalos (Kalos Canyon) | A hot rainforest valley with giant trees, bamboo grove, terraced waterfall village, rope bridges, and a hidden waterfall temple | Jungle, Bamboo, River, Waterfall, Forest, Cave, Ruins, Town | Not Lush Jungle; add a "cloud-forest" elevation gradient and an indigenous-style canopy culture distinct from Alola |
| **A12 — Wayfarer Ruins** | Johto (Ruins of Alph, towers), Sinnoh (Spear Pillar, Celestica), Unova (Relic Castle, Dragonspiral, Abundant Shrine), Alola (ruins/altars), Oblivia (temples, Rainbow Dais), Paldea (shrines) | A "lost civilization" belt of script-rune ruins, sealed shrines, tomb mazes, sky altars, and a lunar/solar observatory | Ruins, Cave, Mountain, Shrine, Desert edge, Jungle edge, Astronomical site | Not Alph/Relic Castle/Spear Pillar; invent one coherent original civilisation with its own script and motifs, spread over 3–4 sub-sites |
| **A13 — Skyreach Spires** | Hoenn (Sky Pillar), Galar (Crown Shrine/peaks), Paldea (Glaseado), Oblivia (Sky Fortress), Pasio (artificial), Lental (Elsewhere Forest) | A high, windy, cloud-wrapped range with observatory, wind turbines, meteor field, floating/ancient sky ruins, and a "peak of the world" quest site | Sky/Peak, Mountain, Cloud forest, Ruins, Meteor field | Not a literal Sky Pillar; combine meteor impact field + cloud sea + observatory unique to this continent |
| **A14 — The Glasshouse (optional)** | Unova (Blueberry Academy/Terarium), Pasio (artificial island), Lental (L.E.N.S.), Ferrum (arena district), Alola (Aether Paradise) | A late-game research conservatory/ark of four curated biomes (savanna, coastal, canyon, polar) plus a battle-arena district; optional, not a substitute for wild zones | Regional forms, starters, rare imports; facilities | Not an underwater Unova school; place it as an above-ground "glasshouse" on the coast or a research island, with its own origin story |

### 6a. Mapping rules to keep it original and buildable

1. **One motif, one new place.** Pull the *function* (starter onboarding = Kanto's Pallet; central mountain = Sinnoh's Coronet; island chain = Alola's archipelago), not the *shape* or *name*.
2. **Compose, don't clone.** Each zone should merge 2–3 region motifs (e.g., A3 = Hoenn volcano + Galar industrial geothermal + Paldea shrine) so no zone is a single-region analogue.
3. **Rotate the real-world inspiration.** Canon regions already used Japan (Kanto/Johto/Hoenn/Sinnoh), NY (Unova), France (Kalos), Hawaii (Alola), UK (Galar), Iberia (Paldea), Arizona (Orre), Greece/Japan islands (Fiore/Almia/Oblivia), feudal Japan (Ransei), Sardinia (Ferrum). The new continent should use a **fresh cultural/architectural root** (or a deliberate blend) for each zone so it doesn't read as a reskin.
4. **Keep the signature survival list per zone:** every zone needs (a) a traversal verb, (b) a landmark silhouette, (c) at least one species class or Legendary anchor, (d) a weather/time-of-day identity. This makes zones feel distinct in 2.5D without sprawling map geometry.
5. **Compress, don't replicate.** 23 S/V biomes + 4 Terarium macro-biomes + special anomalies can fit in ~12–14 zones if each zone carries 2–4 sub-biomes; don't build 23 separate maps.
6. **Legendary slots are landmarks, not biomes.** Use the §4 signature slots to place each Legendary's quest anchor (tower, shrine, crater, deep sea, cloud peak, ruin, anomaly) rather than adding 70 bespoke biomes.
7. **No map copying:** no traced coastlines, no canon route numbering, no canon town names, no canon map music/flag/UI assets. Reuse only abstract environmental motifs and generic Pokémon-ecology patterns.

---

## 7. Source URLs

**Bulbapedia (canonical; read via `https://r.jina.ai/<URL>` or Wayback `https://web.archive.org/web/2026id_/<URL>`):**

- Pokémon world — https://bulbapedia.bulbagarden.net/wiki/Pok%C3%A9mon_world
- Region pages: [Kanto](https://bulbapedia.bulbagarden.net/wiki/Kanto) · [Johto](https://bulbapedia.bulbagarden.net/wiki/Johto) · [Hoenn](https://bulbapedia.bulbagarden.net/wiki/Hoenn) · [Sinnoh](https://bulbapedia.bulbagarden.net/wiki/Sinnoh) · [Unova](https://bulbapedia.bulbagarden.net/wiki/Unova) · [Kalos](https://bulbapedia.bulbagarden.net/wiki/Kalos) · [Alola](https://bulbapedia.bulbagarden.net/wiki/Alola) · [Galar](https://bulbapedia.bulbagarden.net/wiki/Galar) · [Paldea](https://bulbapedia.bulbagarden.net/wiki/Paldea)
- Secondary/DLC: [Hisui](https://bulbapedia.bulbagarden.net/wiki/Hisui) · [Kitakami](https://bulbapedia.bulbagarden.net/wiki/Kitakami) · [Blueberry Academy](https://bulbapedia.bulbagarden.net/wiki/Blueberry_Academy) · [Terarium](https://bulbapedia.bulbagarden.net/wiki/Terarium)
- Side games: [Orre](https://bulbapedia.bulbagarden.net/wiki/Orre) · [Fiore](https://bulbapedia.bulbagarden.net/wiki/Fiore) · [Almia](https://bulbapedia.bulbagarden.net/wiki/Almia) · [Oblivia](https://bulbapedia.bulbagarden.net/wiki/Oblivia) · [Ransei](https://bulbapedia.bulbagarden.net/wiki/Ransei) · [Ferrum](https://bulbapedia.bulbagarden.net/wiki/Ferrum) · [Pasio](https://bulbapedia.bulbagarden.net/wiki/Pasio) · [Lental](https://bulbapedia.bulbagarden.net/wiki/Lental) · [Sevii Islands](https://bulbapedia.bulbagarden.net/wiki/Sevii_Islands) · [Orange Islands](https://bulbapedia.bulbagarden.net/wiki/Orange_Islands)
- Legendary/Mythical: [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) · [Mythical Pokémon](https://bulbapedia.bulbagarden.net/wiki/Mythical_Pok%C3%A9mon)
- Habitats/biomes: [Biome](https://bulbapedia.bulbagarden.net/wiki/Biome) · [List of Pokémon by habitat](https://bulbapedia.bulbagarden.net/wiki/List_of_Pok%C3%A9mon_by_habitat) · [Habitat List](https://bulbapedia.bulbagarden.net/wiki/Habitat_List) · [Habitat (disambiguation)](https://bulbapedia.bulbagarden.net/wiki/Habitat)
- Unusual habitats: [Ultra Space](https://bulbapedia.bulbagarden.net/wiki/Ultra_Space) · [Distortion World](https://bulbapedia.bulbagarden.net/wiki/Distortion_World) · [Illumina phenomenon](https://bulbapedia.bulbagarden.net/wiki/Illumina_phenomenon) · [M02 (The Power of One)](https://bulbapedia.bulbagarden.net/wiki/M02)
- Related mechanics referenced: [Season](https://bulbapedia.bulbagarden.net/wiki/Season_(game_mechanic)) · [Terarium](https://bulbapedia.bulbagarden.net/wiki/Terarium)

**PokeAPI (direct):**

- Species index/count: `https://pokeapi.co/api/v2/pokemon-species/?limit=1025`
- Regional Pokédexes: `https://pokeapi.co/api/v2/pokedex/` and `https://pokeapi.co/api/v2/pokedex/<id>/` (ids 2–9, 11–16, 21, 27–33 used)
- Habitat taxonomy: `https://pokeapi.co/api/v2/pokemon-habitat/<cave|forest|grassland|mountain|rare|rough-terrain|sea|urban|waters-edge>/`

**Raw fetched copies:** `research/_sources/world/` (Bulbapedia pages as fetched, Wayback HTML/text for Biome, Legendary, Mythical, Ultra Space, Distortion World, Habitat, Terarium, M02, Illumina; PokeAPI JSON in `pokeapi/`). Raw copies are provenance only; the URLs above are the citations.

---

## 8. Flags, gaps, and unresolved items

- **Roster drift (important):** the live Bulbapedia Legendary/Mythical pages (Dec 2026) state 1,028–1,029 species and reference *Legends: Z-A* / Mega Dimension; the locked map scope is 1,025 through Gen IX. This reference deliberately excludes Z-A-only content. If the roster ticket later expands the scope, revisit this file for Lumiose City / hyperspace-style region motifs. ⚠
- **"1029" vs "1028":** the two Bulbapedia pages disagree on the species total; treat any post-1,025 count as out-of-scope and defer to the roster ticket.
- **Legendary/Mythical classification:** Bulbapedia's 71 + 23 = 94 counts were confirmed against PokeAPI flags. Ultra Beasts and Paradox Pokémon are explicitly **not** counted, consistent with the map's note; they still need the Ultra Space / Area Zero habitat slots in §5b (items 25–27).
- **Dex membership ≠ signature association:** the §4 table is a data cross-check only. Several dexes import older Legendaries (documented above); a design should anchor each Legendary to its *lore* region/landmark from §1, not its dex id.
- **Not verified in depth:**
  - ⚠ Post-2025 *Legends: Z-A* / Mega Dimension content (Lumiose City, new forms, any new species) — excluded by scope.
  - ⚠ Exact spawn lists per S/V biome were not extracted (Bulbapedia presents them as spawner maps); the 23-biome labels and descriptions are sourced, but individual species-to-biome assignment should be verified against the roster/encounter data.
  - ⚠ Orange Islands is anime-only; its Legendary ties are from *The Power of One* (M02), not from a game region page. Treat as a cultural/island motif only.
  - ⚠ Some side-game region pages are marked incomplete on Bulbapedia (e.g., Orre's XD population; Almia's page lists locations but little narrative); profiles are limited to what those pages state.
  - ⚠ The exact distribution of Kyogre/Groudon resting in Fiore comes from the Pokémon world page's history summary; treat as a lore anecdote, not a gameplay location.
- **Handoff:** the proposals in §6 are design proposals for the geography/traversal ticket, not decisions. The environment-type list in §5b is the checklist to validate "all species obtainable" against; the comparison matrix in §3 is the quick-reference for the new continent's zone pitches.
