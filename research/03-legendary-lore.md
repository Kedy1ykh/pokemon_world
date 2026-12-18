# Legendary Pokémon lore dossier

**Ticket:** 03-legendary-lore · **Status:** research complete · **Researched:** 2026-12-18 · **Author:** legendary-lore (subagent)

## Scope, roster verification and method

**Canonical source:** Bulbapedia. The roster was verified against two independent Bulbapedia pages: the list at [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) (the "List of Legendary Pokémon" section, with a per-generation count) and the membership of [Category:Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Category:Legendary_Pok%C3%A9mon). The list page states: *"Of the 1029 Pokémon species, 71 are Legendary Pokémon (6.9%). Each released generation has introduced at least three Legendary Pokémon."* The category contains 75 pages: the **71 species pages** listed below plus four meta pages ([Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon), [Myths and legends involving Legendary and Mythical Pokémon](https://bulbapedia.bulbagarden.net/wiki/Myths_and_legends_involving_Legendary_and_Mythical_Pok%C3%A9mon), [Population of Legendary and Mythical Pokémon](https://bulbapedia.bulbagarden.net/wiki/Population_of_Legendary_and_Mythical_Pok%C3%A9mon), [Terminology of Legendary and Mythical Pokémon](https://bulbapedia.bulbagarden.net/wiki/Terminology_of_Legendary_and_Mythical_Pok%C3%A9mon)). The same 71 species appear in both places.

**Counts by generation (71 total):** Gen I 4 · Gen II 5 · Gen III 8 · Gen IV 9 · Gen V 9 · Gen VI 3 · Gen VII 11 · Gen VIII 11 (+ the Galarian forms of Articuno, Zapdos, and Moltres, which Bulbapedia treats as Legendary regional forms of already-counted species) · Gen IX 11.

**Scope guard vs. this project:** the three Galarian birds are the only Legendary regional forms. Ultra Beasts and Paradox Pokémon other than Koraidon/Miraidon are **not** Legendary and are excluded from the 71. Mythical Pokémon (including Pecharunt, Darkrai, Mew, Keldeo, Arceus, etc.) are handled in ticket 07. All 71 species fall inside National Pokédex #0001–#1024, i.e. within the 1,025-species Gen I–IX roster locked by this project; the list page's "1,029 species" total reflects later species beyond this project's scope and introduces no additional Legendaries. (No Bug-type Legendary exists except Silvally holding a Bug Memory; Heatran, Kubfu, Urshifu and coded-but-unobtainable-female Terapagos are the only Legendaries with a possible gender; every Legendary has the Slow leveling rate; most are obtainable once per save file, per [Population of Legendary and Mythical Pokémon](https://bulbapedia.bulbagarden.net/wiki/Population_of_Legendary_and_Mythical_Pok%C3%A9mon).)

**Method and limits.** Bulbapedia itself blocks plain automated requests (Cloudflare), so each page below was fetched through `https://r.jina.ai/<Bulbapedia URL>` on 2026-12-18; page revision stamps in the responses ranged 2025-02-19 to 2026-12-10. Every species in the roster has its own species-page entry below; 66 of 71 species pages came back in normal rendered Markdown and five (Zapdos, Latias, Latios, Groudon, Rayquaza) came back in a simplified text rendering — their content was still readable and cross-checked against the group pages. Per-species lore, locations, types, Abilities, signature moves and Origin notes come from the species pages; group/creation myth comes from the group pages and the Legendary Pokémon overview. **Field order per entry:** Lore → Anchor (region/location/landmark) → Signature (move/ability/item) → Relations → 3 quest hooks → Flag (only where the lore is thin or classification is ambiguous) → Source links. **Quest hooks are original design proposals, not canon** — they are written for a new continent and deliberately avoid reusing existing map geography. Citations are to the species page plus its group page and the overview's generation section; the full URL list is at the end.

**Coverage note.** The brief asked for a complete, design-usable dossier. With 71 species, entries are deliberately concise (one lore paragraph, 3 hooks each) rather than long prose; thin/ambiguous cases are flagged inline (see also the classification section below). This is complete roster coverage with cited facts, not an exhaustive retelling of anime/manga continuity.

## Roster (71 species)

- **Generation I (4):** 144 Articuno, 145 Zapdos, 146 Moltres, 150 Mewtwo
- **Generation II (5):** 243 Raikou, 244 Entei, 245 Suicune, 249 Lugia, 250 Ho-Oh
- **Generation III (8):** 377 Regirock, 378 Regice, 379 Registeel, 380 Latias, 381 Latios, 382 Kyogre, 383 Groudon, 384 Rayquaza
- **Generation IV (9):** 480 Uxie, 481 Mesprit, 482 Azelf, 483 Dialga, 484 Palkia, 485 Heatran, 486 Regigigas, 487 Giratina, 488 Cresselia
- **Generation V (9):** 638 Cobalion, 639 Terrakion, 640 Virizion, 641 Tornadus, 642 Thundurus, 645 Landorus, 643 Reshiram, 644 Zekrom, 646 Kyurem
- **Generation VI (3):** 716 Xerneas, 717 Yveltal, 718 Zygarde
- **Generation VII (11):** 772 Type: Null, 773 Silvally, 785 Tapu Koko, 786 Tapu Lele, 787 Tapu Bulu, 788 Tapu Fini, 789 Cosmog, 790 Cosmoem, 791 Solgaleo, 792 Lunala, 800 Necrozma
- **Generation VIII (11):** 888 Zacian, 889 Zamazenta, 890 Eternatus, 891 Kubfu, 892 Urshifu, 894 Regieleki, 895 Regidrago, 896 Glastrier, 897 Spectrier, 898 Calyrex, 905 Enamorus
- **Generation IX (11):** 1001 Wo-Chien, 1002 Chien-Pao, 1003 Ting-Lu, 1004 Chi-Yu, 1007 Koraidon, 1008 Miraidon, 1014 Okidogi, 1015 Munkidori, 1016 Fezandipiti, 1017 Ogerpon, 1024 Terapagos

- **Legendary regional forms (not additional species):** Galarian Articuno, Galarian Zapdos, Galarian Moltres — forms of #0144/#0145/#0146, introduced in The Crown Tundra (Gen VIII).

Roster order below is grouped by generation and by Bulbapedia's group, in National Pokédex order within each group (Glastrier and Spectrier precede Calyrex by dex number; Bulbapedia lists Calyrex first in its Calyrex/Glastrier/Spectrier treatment). National Pokédex numbers are in the roster above.

## Generation I (4)

### Articuno — Gen I · Ice/Flying · Legendary birds

- **Lore:** Kanto's legendary bird of ice and winter. It appears before doomed travelers lost in icy regions and sometimes guides them to safety; when it flaps its wings it chills the air into snow. It lives on remote permafrost peaks, and its beauty is said to root onlookers to the spot. In the movie The Power of One its ice helped form the ocean's cradle alongside Moltres's fire.
- **Anchor:** Seafoam Islands (Kanto); roams Sinnoh in Platinum; Sea Spirit's Den (Kalos).
- **Signature:** Pressure; Snow Cloak (HA); iconic Mind Reader + Sheer Cold combo; no exclusive item. Galarian form: Psychic/Flying, Competitive, Freezing Glare.
- **Relations:** Legendary birds; viewed as the birds' leader in The Power of One; Galarian counterpart roosts at Dyna Tree Hill.
- **Hooks:** (1) A blizzard seals the new continent's only mountain pass; the bird guides travelers who keep faith and hides from those who demand passage. (2) The winter shrine's eternal ice has cracked; restore its three frost-keystones before spring floods begin. (3) A poacher is trapping lost travelers to lure Articuno into a cage; free them and face the bird's judgement.
- **Flag:** Sharing an iconic move (Sheer Cold) rather than an exclusive one.
- Source: [Articuno (Pokémon)](https://bulbapedia.bulbagarden.net/wiki/Articuno_(Pok%C3%A9mon)); [Legendary birds](https://bulbapedia.bulbagarden.net/wiki/Legendary_birds); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation I

### Zapdos — Gen I · Electric/Flying · Legendary birds

- **Lore:** Kanto's legendary bird of lightning and summer. It spends millennia among thunderclouds, descends with lightning bolts, and gains power when struck; its wings release electricity that can cause thunderstorms. In The Power of One it is said to regulate the ocean's currents, and it is fiercely territorial toward Moltres and Articuno.
- **Anchor:** Power Plant (Kanto); roams Sinnoh in Platinum; Sea Spirit's Den (Kalos).
- **Signature:** Pressure; Static; Lightning Rod (HA in Gen V*); no exclusive move; no item. Galarian form: Fighting/Flying, Defiant, Thunderous Kick.
- **Relations:** Legendary birds; Lugia's storm counterpart; Galarian trio.
- **Hooks:** (1) A failed lightning-rod experiment on a storm plateau has turned the local storms hostile; repair the conductors and earn the bird's respect. (2) A caravan is crossing the grasslands under a storm that follows it; guide them while Zapdos tests the sky. (3) Storm-cultists are harvesting lightning from a sacred cone; stop them before the mountain discharges.
- **Flag:** No current exclusive signature move.
- Source: [Zapdos (Pokémon)](https://bulbapedia.bulbagarden.net/wiki/Zapdos_(Pok%C3%A9mon)); [Legendary birds](https://bulbapedia.bulbagarden.net/wiki/Legendary_birds); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation I

### Moltres — Gen I · Fire/Flying · Legendary birds

- **Lore:** Kanto's legendary bird of fire and spring. It migrates north with spring, brings early warmth to cold lands, heals itself in volcanic magma, and its ember-shedding flight inspired the legend of the phoenix. It has been known to aid travelers lost in mountains.
- **Anchor:** Victory Road and Mt. Ember (Kanto); Mt. Silver Cave (Johto); Sea Spirit's Den (Kalos).
- **Signature:** Pressure; Flame Body; Sky Attack (Gen II signature, no longer exclusive); no item. Galarian form: Dark/Flying, Berserk, Fiery Wrath.
- **Relations:** Legendary birds; its fire with Articuno's ice forms the ocean's cradle in The Power of One; Galarian trio.
- **Hooks:** (1) A dormant volcano's spring thaw is late; climb into the caldera and relight the fire that wakes the season. (2) The festival's eternal flame has gone out; fetch a burning feather from the bird's roost without being burned. (3) Ember poachers are stealing eggs/feathers from a volcanic cave; protect the nest and the bird's territory.
- **Flag:** No current exclusive signature move.
- Source: [Moltres (Pokémon)](https://bulbapedia.bulbagarden.net/wiki/Moltres_(Pok%C3%A9mon)); [Legendary birds](https://bulbapedia.bulbagarden.net/wiki/Legendary_birds); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation I

### Mewtwo — Gen I · Psychic

- **Lore:** An artificial clone of the Mythical Mew, created by Mr. Fuji from Mew's DNA in a Kanto mansion laboratory. It endured gene-splicing experiments, grew vicious, broke free, destroyed the mansion, and fled to Cerulean Cave. The journals treat it as a single creature, though the anime and manga imply multiple Mewtwo have been made.
- **Anchor:** Pokémon Mansion and Cerulean Cave (Kanto); Unknown Dungeon (Kalos).
- **Signature:** Pressure; Unnerve (HA); Psystrike; Mewtwonite X/Y (Mega Evolution is out of scope for this game).
- **Relations:** Mew (Mythical); 'Mew duo' fan term; Team Rocket/Blaine in Pokémon Adventures.
- **Hooks:** (1) An abandoned research lab's logs point to a second clone sleeping in a stasis chamber; decide whether to wake, contain, or free it. (2) Mewtwo tests challengers with psychic illusions of its creators; the trial is about restraint, not strength. (3) A rival faction wants its DNA to restart the project; defend the cave or destroy the research.
- **Flag:** Artificial origin; no creation myth. Multiple individuals implied outside the games.
- Source: [Mewtwo (Pokémon)](https://bulbapedia.bulbagarden.net/wiki/Mewtwo_(Pok%C3%A9mon)); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation I

## Generation II (5)

### Raikou — Gen II · Electric · Legendary beasts

- **Lore:** One of three unnamed Pokémon that died when the Brass Tower in Ecruteak City burned 150 years ago, revived by Ho-Oh as the embodiment of the lightning strike that started the fire. It carries storm clouds and is said to descend with lightning; it distrusts humans but can bond with those who help it. A proverb says a Raikou descends from the sky with each bolt.
- **Anchor:** Burned Tower (Ecruteak City, Johto); roams Johto/Kanto; Trackless Forest (HGSS); Relocator.
- **Signature:** Pressure; Inner Focus (HA); Volt Absorb (HA in some games); no exclusive move; no item.
- **Relations:** Legendary beasts (Raikou = lightning, Entei = fire, Suicune = rain); Ho-Oh resurrected it; Paradox relative Raging Bolt.
- **Hooks:** (1) A ruined tower on the new continent is struck by lightning each solstice; follow the scorched shrines to find the lightning beast. (2) A drought-stricken plateau needs the storm clouds Raikou carries; help it reach the highlands without being shocked. (3) A storm-chaser's metal tower is attracting the beast and endangering a town; tear it down or redirect the bolts.
- **Flag:** Group myth strong, individual myth thin. Multiple individuals implied across games.
- Source: [Raikou (Pokémon)](https://bulbapedia.bulbagarden.net/wiki/Raikou_(Pok%C3%A9mon)); [Legendary beasts](https://bulbapedia.bulbagarden.net/wiki/Legendary_beasts); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation II

### Entei — Gen II · Fire · Legendary beasts

- **Lore:** Revived by Ho-Oh as the flames that consumed the Brass Tower. It races across grasslands to contain its immense power, is said to be born whenever a new volcano appears, and its roar is said to cause an eruption somewhere in the world. It is seen as the bringer of summer's warmth and the passion of magma.
- **Anchor:** Burned Tower (Johto); roams; Trackless Forest (HGSS).
- **Signature:** Pressure; Flash Fire; Sacred Fire (learnable since Gen VI; formerly Ho-Oh's exclusive); no item.
- **Relations:** Legendary beasts; Ho-Oh; Paradox relative Gouging Fire.
- **Hooks:** (1) A new volcanic island is rising off the coast; the beast of fire will be born there, and a town is in its path. (2) A grassland stampede is bearing down on a village; calm Entei and turn the herd. (3) A noble house claims descent from the fire that revived it; their shrine's flame has been stolen.
- **Flag:** Group myth strong, individual myth thin; multiple individuals implied (one per volcano).
- Source: [Entei (Pokémon)](https://bulbapedia.bulbagarden.net/wiki/Entei_(Pok%C3%A9mon)); [Legendary beasts](https://bulbapedia.bulbagarden.net/wiki/Legendary_beasts); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation II

### Suicune — Gen II · Water · Legendary beasts

- **Lore:** Revived by Ho-Oh as the rain that quenched the Brass Tower fire. It embodies the north wind and pure spring water, can walk on water and purify it with a touch, and follows the north wind. It is said to be the closest of the beasts to Ho-Oh and shares a cooperative bond with Unown; Eusine pursues it across Johto. Mascot of Pokémon Crystal.
- **Anchor:** Tin/Burned Tower (Ecruteak City); roams Johto/Kanto; Burned Tower basement; The Under (XD).
- **Signature:** Pressure; Inner Focus (HA); Water Absorb (HA); no exclusive move; no item.
- **Relations:** Legendary beasts; Ho-Oh; Unown; Crystal mascot; Paradox relative Walking Wake.
- **Hooks:** (1) A poisoned lake feeds the continent's rivers; find the source of the poison so Suicune will walk the water and cleanse it. (2) The northern wind has stalled and the fields are sweltering; rebuild the wind-shrine on the northern ridge. (3) A scholar modeled on Eusine wants to capture Suicune; decide whether to help or protect the beast.
- **Flag:** Group myth strong, individual myth thin.
- Source: [Suicune (Pokémon)](https://bulbapedia.bulbagarden.net/wiki/Suicune_(Pok%C3%A9mon)); [Legendary beasts](https://bulbapedia.bulbagarden.net/wiki/Legendary_beasts); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation II

### Lugia — Gen II · Psychic/Flying · Tower duo

- **Lore:** Guardian of the seas and storms. It lived atop the Brass Tower in Ecruteak until the tower burned; it then left for the Whirl Islands. A flutter of its wings can raise house-leveling winds, and it can calm the legendary birds' conflict, though in The Power of One it cannot do so without a human partner. In XD: Gale of Darkness it is corrupted into Shadow Lugia (XD001).
- **Anchor:** Whirl Islands (Johto); Navel Rock (event, Gen III); Tidal Bell; Sea Mauville (ORAS).
- **Signature:** Pressure; Multiscale (HA); Aeroblast; Silver Wing and Tidal Bell (key items); Shadow Lugia has Shadow Blast.
- **Relations:** Tower duo with Ho-Oh; guardian/leader of the legendary birds; Shadow Lugia (XD).
- **Hooks:** (1) The sea is rising and three storm-fronts are converging on the new continent's archipelago; find the drowned cavern where the sea guardian sleeps. (2) A corrupted guardian is being held in a sunken reactor; purify or destroy the machinery binding it. (3) The three seasonal shrines are out of balance; Lugia must be called to calm the birds, but only with a partner.
- **Flag:** Multiple individuals implied in some media (a young Lugia in the anime).
- Source: [Lugia (Pokémon)](https://bulbapedia.bulbagarden.net/wiki/Lugia_(Pok%C3%A9mon)); [Tower duo](https://bulbapedia.bulbagarden.net/wiki/Tower_duo); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation II

### Ho-Oh — Gen II · Fire/Flying · Tower duo

- **Lore:** The rainbow phoenix and guardian of the skies. It perched atop the Bell Tower in Ecruteak, descended after the Brass Tower fire to resurrect three unnamed Pokémon as the legendary beasts, and appears only to the pure of heart, granting eternal happiness to those who witness it. It is summoned with a Rainbow Wing, a Clear Bell, and the Kimono Girls' dance.
- **Anchor:** Bell Tower (Ecruteak City, Johto); Navel Rock (event); Rainbow Wing; Clear Bell.
- **Signature:** Pressure; Regenerator (HA); Sacred Fire (exclusive until Gen VI, now shared with Entei); Rainbow Wing and Clear Bell (key items).
- **Relations:** Tower duo with Lugia; leader/reviver of the legendary beasts; associated with Marshadow in I Choose You!.
- **Hooks:** (1) A sacred tree is dying and the harvest fails; hold a purification rite so the rainbow bird returns. (2) The player must prove purehearted through three trials before Ho-Oh will even appear. (3) A fraudulent cult is selling 'Ho-Oh feathers' to pilgrims; expose them and restore the real shrine.
- **Flag:** Anime/movie appearances are the main source of personality; game myth is strong but brief.
- Source: [Ho-Oh (Pokémon)](https://bulbapedia.bulbagarden.net/wiki/Ho-Oh_(Pok%C3%A9mon)); [Tower duo](https://bulbapedia.bulbagarden.net/wiki/Tower_duo); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation II

## Generation III (8)

### Regirock — Gen III · Rock · Legendary giants

- **Lore:** One of the legendary giants created by Regigigas in its own image, made from rocks. It was worshipped, then feared and sealed away in the Desert Ruins. Its patchwork body rebuilds itself from whatever rocks it finds, and modern scans found no heart or brain inside. Along with the other giants it is tied to braille puzzles and the Sealed Chamber.
- **Anchor:** Desert Ruins (Hoenn); Rock Peak Ruins (Sinnoh/Galar); Ramanas Park (BDSP).
- **Signature:** Clear Body; Sturdy (HA); no exclusive move; no item; braille-puzzle encounters.
- **Relations:** Legendary giants, created by Regigigas; represents the Stone Age in the giants' historical-epoch motif.
- **Hooks:** (1) A desert temple's braille-like inscription warns of a buried golem; solve the inscription to open the chamber. (2) A quarry's stone is vanishing; a self-repairing golem is rebuilding itself from the stockpile. (3) Gather three stone fragments from the continent's corners to repair a broken guardian before it collapses.
- **Flag:** Thin individual lore; group myth carries it.
- Source: [Regirock (Pokémon)](https://bulbapedia.bulbagarden.net/wiki/Regirock_(Pok%C3%A9mon)); [Legendary giants](https://bulbapedia.bulbagarden.net/wiki/Legendary_giants); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation III

### Regice — Gen III · Ice · Legendary giants

- **Lore:** A giant created by Regigigas from ice of the ice age. It cloaks itself in air near -200°C, freezing anything close, and its deep-frozen body survived submersion in molten lava. Worshipped, then feared and sealed in the Island Cave; said to have slept in a glacier for thousands of years.
- **Anchor:** Island Cave (Hoenn); Iceberg Ruins (Sinnoh/Galar); Mt. Coronet.
- **Signature:** Clear Body; Ice Body (HA); no exclusive move; no item.
- **Relations:** Legendary giants, created by Regigigas; represents the Ice Age.
- **Hooks:** (1) A glacier is melting abnormally fast; the golem inside is waking and its cold is the region's only hope of refreezing it. (2) A frozen expedition ship contains a frost-encased core; recover it without waking the giant. (3) The ice-festival's 'everlasting ice' relic is a piece of Regice; the shrine demands it back.
- **Flag:** Thin individual lore; group myth carries it.
- Source: [Regice (Pokémon)](https://bulbapedia.bulbagarden.net/wiki/Regice_(Pok%C3%A9mon)); [Legendary giants](https://bulbapedia.bulbagarden.net/wiki/Legendary_giants); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation III

### Registeel — Gen III · Steel · Legendary giants

- **Lore:** A giant created by Regigigas from magma. Its hollow body is made of a metal harder than any known on Earth that still stretches and shrinks, and it cannot be scratched. Rumored to have been born deep in the planet's mantle; worshipped, then feared and sealed in the Ancient Tomb.
- **Anchor:** Ancient Tomb (Hoenn); Iron Ruins (Sinnoh/Galar); Iron Island.
- **Signature:** Clear Body; Light Metal (HA); no exclusive move; no item.
- **Relations:** Legendary giants, created by Regigigas; represents the Iron Age.
- **Hooks:** (1) A mine's drill has broken against something ancient; the metal golem is beneath and a cave-in has trapped miners. (2) A forge-master needs a sample of its indestructible metal to finish a protective relic for a town. (3) Ringing hammers lead to a hidden tomb; each strike on its door wakes the giant a little more.
- **Flag:** Thin individual lore; group myth carries it.
- Source: [Registeel (Pokémon)](https://bulbapedia.bulbagarden.net/wiki/Registeel_(Pok%C3%A9mon)); [Legendary giants](https://bulbapedia.bulbagarden.net/wiki/Legendary_giants); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation III

### Latias — Gen III · Dragon/Psychic · Eon duo

- **Lore:** The female Eon Pokémon. Gentle, highly intelligent, telepathic, and able to understand human speech; its glass-like down refracts light so it can turn invisible or disguise itself as a human. It forms small herds, lives near water, uses Sight Sharing with Latios, and is pursued by hunters in Alto Mare (Pokémon Heroes).
- **Anchor:** Southern Island (Eon Ticket, Gen III); roams Hoenn; Pewter City via Enigma Stone (HGSS); Altomare (movie).
- **Signature:** Levitate; Mist Ball; Soul Dew (held item); Eon Ticket / Enigma Stone (event access); Latiasite (Mega, out of scope).
- **Relations:** Eon duo with Latios; 'Twin Legendary Pokémon'; counterparts to Mega Latias/Latios.
- **Hooks:** (1) A masked girl in a harbor town is not what she seems; earn her trust while a collector hunts her. (2) A downed Latias is hiding in the reeds after a storm; her brother watches from the clouds. (3) A thief is using light-refracting down to steal relics; only a freely given feather can expose the culprit.
- **Flag:** Event-gated in several games (Eon Ticket / Enigma Stone).
- Source: [Latias (Pokémon)](https://bulbapedia.bulbagarden.net/wiki/Latias_(Pok%C3%A9mon)); [Eon duo](https://bulbapedia.bulbagarden.net/wiki/Eon_duo); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation III

### Latios — Gen III · Dragon/Psychic · Eon duo

- **Lore:** The male Eon Pokémon. Gentle and quick to avoid fights, it flies faster than a jet by tucking its arms, uses telepathy to sense locations and emotions, and only opens its heart to a compassionate Trainer. He shares Sight Sharing with Latias and is the protector of Alto Mare in Pokémon Heroes.
- **Anchor:** Southern Island (Eon Ticket); roams Hoenn; Pewter City via Enigma Stone (HGSS).
- **Signature:** Levitate; Luster Purge; Soul Dew (held item); Eon Ticket / Enigma Stone; Latiosite (Mega, out of scope).
- **Relations:** Eon duo with Latias.
- **Hooks:** (1) A sky-race through eroded canyons against a mysterious blue jet; winning earns a guide to a hidden shrine. (2) A Sight Sharing rite lets the player see through Latios's eyes to find a lost child or relic. (3) Protect his secret roost from a collector who already has Latios's scent.
- **Flag:** Event-gated in several games (Eon Ticket / Enigma Stone).
- Source: [Latios (Pokémon)](https://bulbapedia.bulbagarden.net/wiki/Latios_(Pok%C3%A9mon)); [Eon duo](https://bulbapedia.bulbagarden.net/wiki/Eon_duo); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation III

### Kyogre — Gen III · Water · Super-ancient Pokémon

- **Lore:** One of the super-ancient Pokémon, believed to be the personification of the sea and a maker of oceans. It summons world-covering rainstorms, was hailed as a savior during droughts, and is one of the longest-lived species. It battled Groudon for years until Rayquaza stopped them and sealed Kyogre in the Seafloor Cavern. Team Aqua seeks it to expand the sea. It can undergo Primal Reversion via the Blue Orb.
- **Anchor:** Cave of Origin / Marine Cave and Seafloor Cavern (Hoenn); Embedded Tower (HGSS); Casseroya Lake (SV).
- **Signature:** Drizzle; Primordial Sea (Primal); Origin Pulse; Blue Orb.
- **Relations:** Super-ancient trio with Groudon and Rayquaza; rival of Groudon; Primal Reversion; Team Aqua's target.
- **Hooks:** (1) A drought-stricken coast; a cult wants to wake Kyogre to end it, at the cost of flooding the whole continent. (2) A seafloor cavern's pressure is rising and fishermen report drowned bells; descend before the seal breaks. (3) A blue orb shard is being auctioned; whoever buys it will wake the maker of oceans.
- **Flag:** No thin-lore flag; central to Gen III plot.
- Source: [Kyogre (Pokémon)](https://bulbapedia.bulbagarden.net/wiki/Kyogre_(Pok%C3%A9mon)); [Super-ancient Pokémon](https://bulbapedia.bulbagarden.net/wiki/Super-ancient_Pok%C3%A9mon); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation III

### Groudon — Gen III · Ground · Super-ancient Pokémon

- **Lore:** The super-ancient Pokémon of land, described as a maker of lands who raised continents with magma formations. It summons harsh sunlight that evaporates water and stops floods, was hailed as a savior against deluge, and battled Kyogre until Rayquaza quelled them. Team Magma seeks it to expand the land. It can undergo Primal Reversion via the Red Orb.
- **Anchor:** Cave of Origin / Seafloor Cavern and Mt. Chimney (Hoenn); Embedded Tower (HGSS); Casseroya Lake (SV).
- **Signature:** Drought; Desolate Land (Primal); Precipice Blades; Red Orb.
- **Relations:** Super-ancient trio; rival of Kyogre; Primal Reversion; Team Magma's target.
- **Hooks:** (1) A volcanic island is expanding toward a harbor; the land-maker is waking and only Rayquaza's lore can bind it. (2) A new fault line splits the desert; follow it to a magma chamber where the red orb is kept. (3) A land-grabbing baron is using a stolen Red Orb to dry a wetland.
- **Flag:** No thin-lore flag.
- Source: [Groudon (Pokémon)](https://bulbapedia.bulbagarden.net/wiki/Groudon_(Pok%C3%A9mon)); [Super-ancient Pokémon](https://bulbapedia.bulbagarden.net/wiki/Super-ancient_Pok%C3%A9mon); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation III

### Rayquaza — Gen III · Dragon/Flying · Super-ancient Pokémon

- **Lore:** The super-ancient Pokémon of the atmosphere, which dwells in the ozone layer feeding on water, meteoroids, and particles. Millennia ago it descended to stop Primal Groudon and Primal Kyogre, sealing them away; the Draconid people revere it as their Dragon Lord and built Sky Pillar. It is said to be the first Pokémon to Mega Evolve, without a Mega Stone, via the move Dragon Ascent, and it has a strong rivalry with Deoxys.
- **Anchor:** Sky Pillar (Hoenn); Embedded Tower (HGSS); Crown Tundra (SWSH); Mega Dimension DLC (Legends: Z-A).
- **Signature:** Air Lock; Delta Stream (Mega); Dragon Ascent; no held Mega Stone; Sky Pillar's rainbow stone in lore.
- **Relations:** Super-ancient trio (its members' leader); Draconid worship; rival of Deoxys; Mega Evolution's first user.
- **Hooks:** (1) A meteor heads for the new continent; climb its highest summit — a Sky Pillar analogue — and call the sky dragon. (2) A rival team awakens both weather beasts; Rayquaza's descent is the only way out, but the player must prove worthy. (3) A Draconid-like clan guards the rainbow stone; learn their songs and restore its mural.
- **Flag:** No thin-lore flag.
- Source: [Rayquaza (Pokémon)](https://bulbapedia.bulbagarden.net/wiki/Rayquaza_(Pok%C3%A9mon)); [Super-ancient Pokémon](https://bulbapedia.bulbagarden.net/wiki/Super-ancient_Pok%C3%A9mon); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation III

## Generation IV (9)

### Uxie — Gen IV · Psychic · Lake guardians

- **Lore:** The Being of Knowledge. Created by Arceus from the same egg as Mesprit and Azelf to calm Dialga and Palkia if enraged; Uxie gave humans knowledge and the ability to adapt. It sleeps beneath Lake Acuity, always keeps its eyes closed (seeing them erases memory), and its spirit can leave its body.
- **Anchor:** Lake Acuity / Acuity Cavern (Sinnoh); Alabaster Icelands (Hisui).
- **Signature:** Levitate; Mystical Power (shared by the lake guardians); no item.
- **Relations:** Lake guardians; created by Arceus; linked to the Red Chain (Uxie's Claw) and to calming Dialga/Palkia.
- **Hooks:** (1) A library of forbidden knowledge where readers lose their memories; only Uxie's cave can restore them. (2) A scholar has stolen a memory-crystal; track it to the lake and pass the knowledge trial. (3) Three riddles at the lake unlock the cave, each answer changing which villagers remember the truth.
- **Flag:** Group myth strong; individual material mostly Pokédex entries.
- Source: [Uxie (Pokémon)](https://bulbapedia.bulbagarden.net/wiki/Uxie_(Pok%C3%A9mon)); [Lake guardians](https://bulbapedia.bulbagarden.net/wiki/Lake_guardians); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation IV

### Mesprit — Gen IV · Psychic · Lake guardians

- **Lore:** The Being of Emotion. It taught humans sorrow, pain, and joy. Touching it drains a person's emotions, and it punishes disrespect by throwing emotions into disarray; it is playful and a little mischievous. It resides beneath Lake Verity but famously leaves and roams Sinnoh after first contact.
- **Anchor:** Lake Verity / Verity Cavern (Sinnoh); roams Sinnoh; Obsidian Fieldlands (Hisui).
- **Signature:** Levitate; Mystical Power; no item.
- **Relations:** Lake guardians; created by Arceus; Red Chain (Mesprit's Plume); counterpart to Uxie and Azelf; tied to Darkrai's nightmares thematically.
- **Hooks:** (1) A town has lost the ability to feel; the lake's guardian is the only one who can return emotion to it. (2) A jilted lover's legend says touching Mesprit drains love; follow the roaming presence across three lakes. (3) A theatre troupe stages Mesprit's story and accidentally attracts it; help the performance end well.
- **Flag:** Roams in all Sinnoh games; group myth strong.
- Source: [Mesprit (Pokémon)](https://bulbapedia.bulbagarden.net/wiki/Mesprit_(Pok%C3%A9mon)); [Lake guardians](https://bulbapedia.bulbagarden.net/wiki/Lake_guardians); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation IV

### Azelf — Gen IV · Psychic · Lake guardians

- **Lore:** The Being of Willpower. It gave humans the determination to face challenges; it can control or possess a person's will, and legends say harming it makes humans lose all will forever. It sleeps at the bottom of Lake Valor to preserve the world's balance, and it seems cautious yet caring.
- **Anchor:** Lake Valor / Valor Cavern (Sinnoh); Crimson Mirelands (Hisui).
- **Signature:** Levitate; Mystical Power; no item.
- **Relations:** Lake guardians; created by Arceus; Red Chain (Azelf's Fang).
- **Hooks:** (1) A labor town has become listless; find what is draining its resolve and restore Azelf's lake. (2) A dojo trial of willpower at the lake, where each refusal tests the player's determination. (3) A villain plans to control Azelf to enslave the region's resolve; free it before the ritual completes.
- **Flag:** Group myth strong; individual material mostly Pokédex entries.
- Source: [Azelf (Pokémon)](https://bulbapedia.bulbagarden.net/wiki/Azelf_(Pok%C3%A9mon)); [Lake guardians](https://bulbapedia.bulbagarden.net/wiki/Lake_guardians); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation IV

### Dialga — Gen IV · Steel/Dragon · Pokémon of myth

- **Lore:** The Pokémon of time, created by Arceus at the beginning of existence alongside Palkia and Giratina. It retreated into its own dimension after creation, where time flows at different speeds and directions, and was worshipped by the Diamond Clan as 'almighty Sinnoh'. It has an Origin Forme via the Adamant Crystal.
- **Anchor:** Spear Pillar (Mt. Coronet, Sinnoh); Sinjoh Ruins; Coronet Highlands (Hisui).
- **Signature:** Pressure; Telepathy (HA); Roar of Time; Adamant Orb (held) / Adamant Crystal (Origin Forme).
- **Relations:** Pokémon of myth; Arceus created it; lake guardians calm it; rival/fellow to Palkia and Giratina; Diamond Clan worship.
- **Hooks:** (1) A town relives the same day; Dialga's temple at the mountain's peak is the source of the loop. (2) A splinter of the Adamant Orb is stolen; recover it before time in the valley starts running backwards. (3) A space-time rift is tearing the continent; the player must choose Dialga, Palkia, or a way to calm both.
- **Flag:** Dialga and Palkia are called 'mythical Pokémon' in the Sinnoh games — a different term from Mythical (capital M).
- Source: [Dialga (Pokémon)](https://bulbapedia.bulbagarden.net/wiki/Dialga_(Pok%C3%A9mon)); [Pokémon of myth](https://bulbapedia.bulbagarden.net/wiki/Pok%C3%A9mon_of_myth); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation IV

### Palkia — Gen IV · Water/Dragon · Pokémon of myth

- **Lore:** The Pokémon of space, created by Arceus alongside Dialga and Giratina. Its own dimension is said to be in shreds as if torn to ribbons; it was worshipped by the Pearl Clan as 'almighty Sinnoh'. It has an Origin Forme via the Lustrous Globe.
- **Anchor:** Spear Pillar (Mt. Coronet); Sinjoh Ruins; Coronet Highlands (Hisui).
- **Signature:** Pressure; Telepathy (HA); Spacial Rend; Lustrous Orb (held) / Lustrous Globe (Origin Forme).
- **Relations:** Pokémon of myth; Arceus created it; lake guardians calm it; Pearl Clan worship.
- **Hooks:** (1) A city's districts are being swapped through holes in space; find the shrine at the tear's centre. (2) Recover the Lustrous Globe from a rival guild before they use it to fold the continent. (3) Three thresholds let the player step into Palkia's space; solve the geometry to get back out.
- **Flag:** Same 'mythical Pokémon' terminology caveat as Dialga.
- Source: [Palkia (Pokémon)](https://bulbapedia.bulbagarden.net/wiki/Palkia_(Pok%C3%A9mon)); [Pokémon of myth](https://bulbapedia.bulbagarden.net/wiki/Pok%C3%A9mon_of_myth); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation IV

### Heatran — Gen IV · Fire/Steel

- **Lore:** Said to be the embodiment of the planet's boiling core, birthed from the magma beneath volcanoes such as Mt. Coronet and Reversal Mountain. A Magma Stone can control or seal it; without the stone it rampages and the crater erupts. Its body holds many unsolved mysteries, and it is the only pre-Gen VI Pokémon whose hidden ability is unobtainable without an Ability Patch.
- **Anchor:** Stark Mountain (Sinnoh); Reversal Mountain (Unova); Scorched Slab (Hoenn); Lava Dome Sanctum (Hisui); Cobalt Coastlands (PLA).
- **Signature:** Flash Fire; Flame Body (HA); Magma Storm; Magma Stone (key item).
- **Relations:** No formal group; linked to volcanoes and the Magma Stone; Mega Heatran (Legends: Z-A, out of scope).
- **Hooks:** (1) A Magma Stone has been stolen from a volcanic shrine and the crater is stirring; retrieve it before the mountain blows. (2) A geothermal plant's drill disturbs its nest; evacuate the workers and reseal the vent. (3) A master smith wants a sample of its molten blood to alloy a hero's blade.
- **Flag:** THIN LORE: no creation myth or god role; mostly a volcano guardian. Also male/female, unlike most Legendaries.
- Source: [Heatran (Pokémon)](https://bulbapedia.bulbagarden.net/wiki/Heatran_(Pok%C3%A9mon)); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation IV

### Regigigas — Gen IV · Normal · Legendary giants

- **Lore:** The master of the legendary giants, who created them from rock, ice, magma, electric energy, and crystallized dragon energy, then pulled the continents into place by rope. Ancient people sealed it in Snowpoint Temple; it has seven eyes arranged in a braille-like pattern and moss growing on its back. It can control the giants even if they belong to a Trainer.
- **Anchor:** Snowpoint Temple (Sinnoh); Twist Mountain; Giant's Bed (Crown Tundra); requires the giant trio in most games.
- **Signature:** Slow Start; Crush Grip; usually requires the giant trio in the party to awaken it (all five in the Crown Tundra).
- **Relations:** Creator/leader of the legendary giants; the Golem of Prague and Greek Titans are cited as design origins.
- **Hooks:** (1) Three ruined golem shrines across the continent; bring their keys together to open the titan's temple. (2) A continent-moving myth explains why the new continent's coasts fit together; the titan's knots are still tied. (3) The titan's 'Slow Start' is a curse of age; the player must rouse its heart through trials of patience and kindness.
- **Flag:** Individual personality thin; strong group/creation myth.
- Source: [Regigigas (Pokémon)](https://bulbapedia.bulbagarden.net/wiki/Regigigas_(Pok%C3%A9mon)); [Legendary giants](https://bulbapedia.bulbagarden.net/wiki/Legendary_giants); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation IV

### Giratina — Gen IV · Ghost/Dragon · Pokémon of myth

- **Lore:** The Pokémon of antimatter, created by Arceus in the beginning. Its violent nature led Arceus to banish it to the Distortion World, a dimension where time does not flow and space is unstable, on the reverse side of the Pokémon world; it developed a grudge against its creator and later opposed Volo. It watches the real world from the reverse side and can repair damage by fixing the Reverse World.
- **Anchor:** Distortion World via Turnback Cave and Spring Path (Sinnoh); Sinjoh Ruins; Crown Tundra.
- **Signature:** Pressure; Telepathy (HA); Levitate in Origin Forme; Shadow Force; Griseous Orb / Griseous Core.
- **Relations:** Pokémon of myth; opposed Arceus and Volo; rival to Dialga/Palkia; Altered and Origin Formes.
- **Hooks:** (1) A mirror-lake where reflections move on their own; the Distortion World is bleeding through and the player must cross over. (2) A wronged faction seeks Giratina's old grudge to undo creation; the player must hear its grievance and stop the ritual. (3) Rescue a traveler stranded in the reverse world; puzzles flip gravity and perspective.
- **Flag:** No thin-lore flag; rich inverse-world lore.
- Source: [Giratina (Pokémon)](https://bulbapedia.bulbagarden.net/wiki/Giratina_(Pok%C3%A9mon)); [Pokémon of myth](https://bulbapedia.bulbagarden.net/wiki/Pok%C3%A9mon_of_myth); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation IV

### Cresselia — Gen IV · Psychic

- **Lore:** The crescent-moon Pokémon of hope and good dreams. It resides on Fullmoon Island, and its veil-like wings trail shining particles; those who sleep holding its Lunar Feather are blessed with joyful dreams. It can dispel the nightmares caused by its counterpart Darkrai. Lunar Dance is exclusively its own move.
- **Anchor:** Fullmoon Island (Sinnoh); Crescent Isle (ORAS); Moonview Arena (Crown Tundra).
- **Signature:** Levitate; Lunar Dance (signature); Lunar Feather (key item); no exclusive held item.
- **Relations:** Frequently paired with Darkrai (Mythical) as the 'lunar duo'; otherwise ungrouped.
- **Hooks:** (1) A sleeping plague of nightmares sweeps the continent; sail to a moonlit isle and win the Lunar Feather. (2) A crescent-moon festival's oracle has lost her dreams; restore them before the ceremony. (3) A nightmare spirit is poisoning a dream-sanctuary; Cresselia and her counterpart must be brought into balance.
- **Flag:** THIN LORE: little independent myth; its role is defined by opposing Darkrai (Mythical), handled in ticket 07.
- Source: [Cresselia (Pokémon)](https://bulbapedia.bulbagarden.net/wiki/Cresselia_(Pok%C3%A9mon)); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation IV

## Generation V (9)

### Cobalion — Gen V · Steel/Fighting · Swords of Justice

- **Lore:** Leader of the Swords of Justice. According to legend the three challenged humans to protect Pokémon from losing their homes, and their distrust stems from a war that set the Moor of Icirrus forest ablaze. Cobalion ushered Pokémon to safety, has a heart of steel, and its glare can make unruly Pokémon obey; the trio adopted Keldeo after finding it orphaned in the ashes. It is related to the Paradox Pokémon Iron Crown.
- **Anchor:** Mistralton Cave (Unova); Pathless Plain (ORAS); Rocky World (USUM); North Province (SV).
- **Signature:** Justified; Sacred Sword (group signature in Gen V); no exclusive move; no item.
- **Relations:** Swords of Justice (leader); Keldeo (Mythical) as adopted apprentice; associated with Kyurem in the movie; Paradox relative Iron Crown.
- **Hooks:** (1) A forest fire from an old war is revisited; help Cobalion clear a passage for trapped Pokémon. (2) An orphaned Keldeo-like Pokémon is being hunted; the swords test the player's resolve before revealing it. (3) A dishonest duke is buying land to clear a forest; expose the scheme and rally the Swords.
- **Flag:** Individual lore thin; strong group myth.
- Source: [Cobalion (Pokémon)](https://bulbapedia.bulbagarden.net/wiki/Cobalion_(Pok%C3%A9mon)); [Swords of Justice](https://bulbapedia.bulbagarden.net/wiki/Swords_of_Justice); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation V

### Terrakion — Gen V · Rock/Fighting · Swords of Justice

- **Lore:** The strongest of the Swords of Justice. In legend it shaped the earth to create an escape passage for Pokémon fleeing the Moor of Icirrus fire. It can shatter a castle wall with one blow and will crush anyone, or anything, that bullies a small Pokémon. It is related to the Paradox Pokémon Iron Boulder.
- **Anchor:** Victory Road (Unova); Pathless Plain; Lakeside Cave; West Province (SV).
- **Signature:** Justified; Sacred Sword; no exclusive move; no item.
- **Relations:** Swords of Justice; Keldeo; Paradox relative Iron Boulder; Cobalion's second.
- **Hooks:** (1) A collapsed mine traps Pokémon; Terrakion can smash a tunnel if the player earns its trust first. (2) A bully baron's arena hosts cruel matches; the beast of rock intervenes and the player must shield the weak. (3) A quarry's blasting threatens a sacred moor and its herd; halt the work and find another stone source.
- **Flag:** Individual lore thin; strong group myth.
- Source: [Terrakion (Pokémon)](https://bulbapedia.bulbagarden.net/wiki/Terrakion_(Pok%C3%A9mon)); [Swords of Justice](https://bulbapedia.bulbagarden.net/wiki/Swords_of_Justice); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation V

### Virizion — Gen V · Grass/Fighting · Swords of Justice

- **Lore:** The swiftest and most intelligent of the Swords of Justice. In the Moor of Icirrus legend it used its speed to shield fleeing Pokémon from sparks and embers, and it adopts a whirlwind style before cutting foes with sword-like horns. It is related to the Paradox Pokémon Iron Leaves.
- **Anchor:** Pinwheel Forest (Unova); Pathless Plain; Giant's Bed; Tagtree Thicket (SV).
- **Signature:** Justified; Sacred Sword; no exclusive move; no item.
- **Relations:** Swords of Justice; Keldeo; Paradox relative Iron Leaves.
- **Hooks:** (1) A wildfire races toward a forest sanctuary; Virizion's speed guides a rescue and outruns the flames. (2) A maze-of-gales trial where only grace and speed pass; the player may need a mount. (3) A poacher's net catches the green sword; free it and dismantle the operation.
- **Flag:** Individual lore thin; strong group myth.
- Source: [Virizion (Pokémon)](https://bulbapedia.bulbagarden.net/wiki/Virizion_(Pok%C3%A9mon)); [Swords of Justice](https://bulbapedia.bulbagarden.net/wiki/Swords_of_Justice); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation V

### Tornadus — Gen V · Flying · Forces of nature

- **Lore:** The wind kami of the forces of nature. It whips up frigid storms that blow houses away and change the seasons, is feared by farmers, and has fought Thundurus since the beginning of time. A folktale at the Abundant Shrine says Landorus punished the two for destroying the land. It can assume Therian Forme via the Reveal Glass.
- **Anchor:** Roams Unova; Abundant Shrine (Unova); Bonechill Wastes (Hisui); Cliff World (USUM).
- **Signature:** Prankster; Defiant (HA); Bleakwind Storm; Reveal Glass.
- **Relations:** Forces of nature (Incarnate/Therian Forms); rival Thundurus; disciplined by Landorus; Enamorus as fourth member; Meloetta in the anime.
- **Hooks:** (1) A harvest festival's winds have turned wild; rebuild the Abundant-Shrine analogue and honor Landorus. (2) A flying ship is trapped in a perpetual gale; the wind kami demands a race through its eye. (3) A storm-chaser wants to capture the wind god on film; help or hinder, the weather escalates.
- **Flag:** Individual lore thin; strong group myth.
- Source: [Tornadus (Pokémon)](https://bulbapedia.bulbagarden.net/wiki/Tornadus_(Pok%C3%A9mon)); [Forces of nature](https://bulbapedia.bulbagarden.net/wiki/Forces_of_nature); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation V

### Thundurus — Gen V · Electric/Flying · Forces of nature

- **Lore:** The thunder kami of the forces of nature. It causes forest fires with its lightning, yet the bolts enrich the soil of the land they strike; it is hated and feared by farmers and fights Tornadus endlessly. Landorus punishes the pair when they go too far. It can assume Therian Forme via the Reveal Glass.
- **Anchor:** Roams Unova; Abundant Shrine (Unova); Cobalt Coastlands (Hisui); Cliff World (USUM).
- **Signature:** Prankster; Defiant (HA); Volt Absorb (HA); Wildbolt Storm; Reveal Glass.
- **Relations:** Forces of nature; rival Tornadus; disciplined by Landorus; Enamorus as fourth member.
- **Hooks:** (1) A burned-out town finds its soil suddenly fertile; a faction wants to exploit the thunder god's gift. (2) A blackout is being caused by a storm cloud that never leaves the valley; find why the kami stays. (3) The two storm kami are fighting above the continent; force a truce before the harvest burns.
- **Flag:** Individual lore thin; strong group myth.
- Source: [Thundurus (Pokémon)](https://bulbapedia.bulbagarden.net/wiki/Thundurus_(Pok%C3%A9mon)); [Forces of nature](https://bulbapedia.bulbagarden.net/wiki/Forces_of_nature); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation V

### Landorus — Gen V · Ground/Flying · Forces of nature

- **Lore:** The 'Guardian of the Fields' of the forces of nature. Its tail enriches soil by combining lightning and wind, it brings fertility and harvests, and it is called 'Great Landorus' for stopping Tornadus and Thundurus. In Hisui it and Enamorus were worshipped as gods of field and spring. It can assume Therian Forme via the Reveal Glass.
- **Anchor:** Abundant Shrine (Unova); Obsidian Fieldlands (Hisui); Cliff World (USUM).
- **Signature:** Sand Force; Sheer Force (HA); Intimidate (Therian); Sandsear Storm; Reveal Glass.
- **Relations:** Forces of nature (the enforcer of the trio/quartet); paired with Enamorus as Hisui's spring gods.
- **Hooks:** (1) A famine-struck valley needs Landorus's fertile touch; first stop the two storm kami. (2) A farmers' shrine has collapsed; rebuild it and mediate the water rights dispute. (3) A greedy agribusiness is capturing Landorus to force harvests; free it and restore the fields.
- **Flag:** Individual lore thin; strong group myth.
- Source: [Landorus (Pokémon)](https://bulbapedia.bulbagarden.net/wiki/Landorus_(Pok%C3%A9mon)); [Forces of nature](https://bulbapedia.bulbagarden.net/wiki/Forces_of_nature); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation V

### Reshiram — Gen V · Dragon/Fire · Tao trio

- **Lore:** The dragon of truth. According to Unovan myth, the original dragon split when the twin heroes who founded Unova quarreled over truth and ideals: Reshiram is truth, Zekrom is ideals, and Kyurem is the empty remainder. Reshiram sided with the elder brother, was sealed in the Light Stone after the second battle, and can fuse with Kyurem using the DNA Splicers to become White Kyurem. Mascot of Pokémon Black.
- **Anchor:** Dragonspiral Tower and N's Castle (Unova); Fabled Cave; East Province (SV).
- **Signature:** Turboblaze; Blue Flare; Fusion Flare (with Kyurem); Light Stone (key item); DNA Splicers.
- **Relations:** Tao trio; counterpart Zekrom; fused with Kyurem as White Kyurem; twin heroes.
- **Hooks:** (1) A truth-trial in a court where testimony is magically tested; Reshiram sits as judge and the player must expose a lie. (2) One half of a dragon stone is found in the new continent's caves; a cult wants it for a forced fusion. (3) Two factions claim truth and ideals; the player must reconcile them or choose one, and the legendary responds.
- **Flag:** No thin-lore flag.
- Source: [Reshiram (Pokémon)](https://bulbapedia.bulbagarden.net/wiki/Reshiram_(Pok%C3%A9mon)); [Tao trio](https://bulbapedia.bulbagarden.net/wiki/Tao_trio); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation V

### Zekrom — Gen V · Dragon/Electric · Tao trio

- **Lore:** The dragon of ideals. It sided with the younger twin hero in the Unovan quarrel, was sealed in the Dark Stone after the brothers' sons destroyed the region in a second war, and represents balance through yin and yang. It can fuse with Kyurem using the DNA Splicers to become Black Kyurem. Mascot of Pokémon White.
- **Anchor:** Dragonspiral Tower and N's Castle (Unova); Fabled Cave; South Province (SV).
- **Signature:** Teravolt; Bolt Strike; Fusion Bolt (with Kyurem); Dark Stone (key item); DNA Splicers.
- **Relations:** Tao trio; counterpart Reshiram; fused with Kyurem as Black Kyurem; twin heroes.
- **Hooks:** (1) A revolution's leader invokes Zekrom for a better world; the player must test whether those ideals justify the violence. (2) A power-grid city is haunted by a black dragon's thunder; trace the surges to a hidden stone. (3) Find the Dark Stone before a would-be hero does, and decide who is worthy of ideals.
- **Flag:** No thin-lore flag.
- Source: [Zekrom (Pokémon)](https://bulbapedia.bulbagarden.net/wiki/Zekrom_(Pok%C3%A9mon)); [Tao trio](https://bulbapedia.bulbagarden.net/wiki/Tao_trio); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation V

### Kyurem — Gen V · Dragon/Ice · Tao trio

- **Lore:** The empty remainder (wuji) of the original dragon, waiting for a hero to fill its missing parts. Two contradictory legends: an old Lacunosa tale says Kyurem is an alien that crashed in an icy meteor (perhaps a Dragon Stone) and created the Giant Chasm, devouring anyone found outside at night; Drayden's version says it is what was left when the original dragon split. It fuses with Reshiram or Zekrom into White/Black Kyurem.
- **Anchor:** Giant Chasm (Unova); Gnarled Den; Dalizapa Passage (SV).
- **Signature:** Pressure; Turboblaze/Teravolt (fused); Glaciate; Ice Burn / Freeze Shock (fused); DNA Splicers.
- **Relations:** Tao trio; the original dragon's shell; fuses with Reshiram or Zekrom.
- **Hooks:** (1) A frozen crater where an empty dragon waits for a hero; a villain intends to fuse with it and become the 'complete' dragon. (2) A cold snap traces to a chasm that should not exist; investigate the meteor legend and the town's old curfew. (3) The player must decide whether to restore the original dragon by fusing or to free Kyurem from its emptiness.
- **Flag:** TWO CONFLICTING ORIGIN MYTHS (alien meteor vs leftover shell) — a design opportunity, not a contradiction to hide.
- Source: [Kyurem (Pokémon)](https://bulbapedia.bulbagarden.net/wiki/Kyurem_(Pok%C3%A9mon)); [Tao trio](https://bulbapedia.bulbagarden.net/wiki/Tao_trio); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation V

## Generation VI (3)

### Xerneas — Gen VI · Fairy · Aura trio

- **Lore:** The Pokémon of life and rebirth. Its seven-colored horns share eternal life; it can create and restore vast forests and may alter the Abilities of rare Alpha Pokémon. At the end of its 1,000-year lifespan it releases its remaining life energy into nearby living things and transforms into a dried tree to sleep. A Kalos legend says it brightened the region 800 years ago, birthing a vast forest.
- **Anchor:** Team Flare Secret HQ (Kalos); Wild Zone 11 (Legends: Z-A).
- **Signature:** Fairy Aura; Geomancy; no exclusive item; Active Mode/Neutral Mode.
- **Relations:** Aura trio with Yveltal and Zygarde; Xerneas gives life, Yveltal takes it, Zygarde balances.
- **Hooks:** (1) A dying forest; Xerneas's tree-form sleeps at its heart and the locals have forgotten the rite that wakes it. (2) The thousand-year cycle is due; the tree is releasing its life and a faction wants to hoard it for immortality. (3) A warlord seeks eternal life for his army; the player must decide whether life should be shared or taken.
- **Flag:** No thin-lore flag.
- Source: [Xerneas (Pokémon)](https://bulbapedia.bulbagarden.net/wiki/Xerneas_(Pok%C3%A9mon)); [Aura trio](https://bulbapedia.bulbagarden.net/wiki/Aura_trio); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation VI

### Yveltal — Gen VI · Dark/Flying · Aura trio

- **Lore:** The Pokémon of destruction and death. It absorbs life energy with its wings and tail, is feared by ancient Kalosians, and appears during conflicts; at the end of its lifespan it drains everything around it, wraps itself in a cocoon, and sleeps for 1,000 years. Xerneas and Yveltal keep a delicate balance of the land.
- **Anchor:** Team Flare Secret HQ (Kalos); Rouge District (Legends: Z-A).
- **Signature:** Dark Aura; Oblivion Wing; no exclusive item; dormant as the Cocoon of Destruction.
- **Relations:** Aura trio with Xerneas and Zygarde; Xerneas's opposite; Zygarde monitors the balance.
- **Hooks:** (1) Crops wither in a spreading circle; Yveltal's cocoon has been unearthed near the town. (2) A death cult wants to wake it and 'end the cycle'; the player must decide what justice means. (3) A plague is spreading; the only cure is a feather from the destruction bird itself, and the cost is one life.
- **Flag:** No thin-lore flag.
- Source: [Yveltal (Pokémon)](https://bulbapedia.bulbagarden.net/wiki/Yveltal_(Pok%C3%A9mon)); [Aura trio](https://bulbapedia.bulbagarden.net/wiki/Aura_trio); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation VI

### Zygarde — Gen VI · Dragon/Ground · Aura trio

- **Lore:** The guardian of the ecosystem, composed of Cells and Cores scattered across the world. It monitors Xerneas and Yveltal from caves such as Terminus Cave and Resolution Cave, reverses their Auras with Aura Break, and seeks 'order' or 'balance'. It avoids conflict unless the ecosystem is in grave danger, but may ask humans for help. Forms: 10%, 50%, Complete; Mega Zygarde in Legends: Z-A.
- **Anchor:** Terminus Cave (Kalos); Resolution Cave (Alola); Wild Zone 20 (Legends: Z-A).
- **Signature:** Aura Break; Power Construct; Land's Wrath, Thousand Arrows/Waves, Core Enforcer; Zygarde Cube/Cells/Cores; Zygardite (Mega, out of scope).
- **Relations:** Aura trio (the balancer); Xerneas and Yveltal's counterpart; central to Legends: Z-A.
- **Hooks:** (1) Collect Zygarde Cells across the continent; each cache unlocks a region and reveals the imbalance's source. (2) The ecosystem is out of balance; Zygarde asks the player to serve as its agent, testing trust along the way. (3) A poacher is harvesting Cores; stop them before Complete Forme wakes in wrath.
- **Flag:** Species is composed of many individuals (Cells/Cores); one-per-save is hard to apply literally.
- Source: [Zygarde (Pokémon)](https://bulbapedia.bulbagarden.net/wiki/Zygarde_(Pok%C3%A9mon)); [Aura trio](https://bulbapedia.bulbagarden.net/wiki/Aura_trio); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation VI

## Generation VII (11)

### Type: Null — Gen VII · Normal · Beast killer project

- **Lore:** An artificial chimera created by the Aether Foundation for the beast-killer project under Lusamine, using data on Arceus's myths from the Canalave Library. A heavy control helmet suppresses its power and agility; it evolves into Silvally with high friendship. Several Type: Null were made (three in Alola, a fourth in Galar), and it is explicitly associated with Ultra Beasts.
- **Anchor:** Aether Paradise (Alola); Ancient Poni Path; Macro Cosmos (Galar).
- **Signature:** Battle Armor; no exclusive move; Memories are used later by Silvally; helmet is a suppressant.
- **Relations:** Beast killer project; Silvally; Aether Foundation; associated with Ultra Beasts; a chimera/Frankenstein motif.
- **Hooks:** (1) A lab's suppressed chimera; decide whether to free it and help it find a partner. (2) A weapons program wants Type: Null as a beast-killer; rescue it from three separate facilities. (3) Three helmets, three labs; the third Type: Null is missing and its helmet is transmitting a signal.
- **Flag:** ARTIFICIAL, evolves, not a god or creator figure; multiple individuals confirmed (three/four).
- Source: [Type: Null (Pokémon)](https://bulbapedia.bulbagarden.net/wiki/Type:_Null_(Pok%C3%A9mon)); [Beast killer project](https://bulbapedia.bulbagarden.net/wiki/Beast_killer_project); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation VII

### Silvally — Gen VII · Normal · Beast killer project

- **Lore:** The evolved Type: Null. Once it finds a trusted partner its control mask breaks and its RKS System lets it change type with Memories, culminating in Multi-Attack. It was designed to fight Ultra Beasts and bears a deliberate resemblance to Arceus (type-changing via held items).
- **Anchor:** Evolves from Type: Null; Battle Tower (Galar).
- **Signature:** RKS System; Multi-Attack; Memories (18 type items).
- **Relations:** Evolves from Type: Null; Arceus parallel; Aether Foundation; Ultra Beasts.
- **Hooks:** (1) A Memory-collector's quest: recover the scattered type Memories so Silvally can master its full nature. (2) A friendship trial: raise a Type: Null through the continent's trials until it trusts the player and frees itself. (3) A beast-hunter squad wants Silvally as a weapon; the player must decide whether to hand it over or hide it.
- **Flag:** ARTIFICIAL, evolves; its Arceus parallel is narrative, not biological.
- Source: [Silvally (Pokémon)](https://bulbapedia.bulbagarden.net/wiki/Silvally_(Pok%C3%A9mon)); [Beast killer project](https://bulbapedia.bulbagarden.net/wiki/Beast_killer_project); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation VII

### Tapu Koko — Gen VII · Electric/Fairy · Guardian deities

- **Lore:** Guardian deity of Melemele Island, who resides in the Ruins of Conflict — the shrine where life is tested. Alola's kahunas are chosen by their island's tapu; grand trials are held in their honor. The tapu are kind but can be cruel when angered, and The Light of Alola says they once fought a beast from another dimension, lost, and were rewarded with Tapunium Z.
- **Anchor:** Ruins of Conflict (Melemele Island, Alola).
- **Signature:** Electric Surge; Telepathy (HA); Nature's Madness; Tapunium Z / Guardian of Alola Z-Move (Z-Moves out of scope).
- **Relations:** Guardian deities (quartet); island kahunas; Cosmog heirs; fought/defeated by the light trio in The Light of Alola.
- **Hooks:** (1) A storm-lashed arena trial: contestants risk a lightning duel to prove their worth. (2) The guardian's shell-statue has been stolen; recover it before the island's trial can begin. (3) The tapu tests the player's champion; winning earns its blessing and a tapu-themed relic.
- **Flag:** Individual lore exists but is closely shared across the quartet.
- Source: [Tapu Koko (Pokémon)](https://bulbapedia.bulbagarden.net/wiki/Tapu_Koko_(Pok%C3%A9mon)); [Guardian deities](https://bulbapedia.bulbagarden.net/wiki/Guardian_deities); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation VII

### Tapu Lele — Gen VII · Psychic/Fairy · Guardian deities

- **Lore:** Guardian deity of Akala Island, who resides in the Ruins of Life — the shrine where life is born. The tapu choose kahunas and are honoured in grand trials and festivals; they are protective of their islands, people, and Pokémon, but destructive when angered.
- **Anchor:** Ruins of Life (Akala Island, Alola).
- **Signature:** Psychic Surge; Telepathy (HA); Nature's Madness; Tapunium Z / Guardian of Alola.
- **Relations:** Guardian deities; island kahunas; Cosmog heirs; 'life is born' in the life-cycle shrines.
- **Hooks:** (1) A healing spring guarded by the deity; it demands a fair price in a trial. (2) A butterfly-themed garden trial where contestants must protect fragile life. (3) A collector wants the deity's scales; decide whether to trade, steal, or protect.
- **Flag:** Individual traits mostly design/Pokédex; quartet lore carries it.
- Source: [Tapu Lele (Pokémon)](https://bulbapedia.bulbagarden.net/wiki/Tapu_Lele_(Pok%C3%A9mon)); [Guardian deities](https://bulbapedia.bulbagarden.net/wiki/Guardian_deities); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation VII

### Tapu Bulu — Gen VII · Grass/Fairy · Guardian deities

- **Lore:** Guardian deity of Ula'ula Island, who resides in the Ruins of Abundance — the shrine where life grows. It is known for its great strength, a lazy streak (it does no unnecessary work during its festivals), and its bull-like shell; its lush growth can heal wounds and nourish plants.
- **Anchor:** Ruins of Abundance (Ula'ula Island, Alola).
- **Signature:** Grassy Surge; Telepathy (HA); Nature's Madness; Tapunium Z / Guardian of Alola.
- **Relations:** Guardian deities; island kahunas; cosmetic/ability ties to agriculture and growth.
- **Hooks:** (1) A neglected orchard; the lazy guardian has withdrawn its growth until the villagers rekindle the festival. (2) A logging operation is cutting a sacred grove; rouse the guardian to defend it. (3) A ceremonial bell was stolen from the guardian's shrine; a rural festival hinges on its return.
- **Flag:** Individual traits mostly design/Pokédex; quartet lore carries it.
- Source: [Tapu Bulu (Pokémon)](https://bulbapedia.bulbagarden.net/wiki/Tapu_Bulu_(Pok%C3%A9mon)); [Guardian deities](https://bulbapedia.bulbagarden.net/wiki/Guardian_deities); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation VII

### Tapu Fini — Gen VII · Water/Fairy · Guardian deities

- **Lore:** Guardian deity of Poni Island, who resides in the Ruins of Hope — the shrine where life ends and the 'Ruins of the Other Side'. It can manipulate water, gains energy from ocean currents, shrouds its surroundings in mist, and is both respected and feared; the Ruins of Hope are said to be where life ends its journey.
- **Anchor:** Ruins of Hope (Poni Island, Alola).
- **Signature:** Misty Surge; Telepathy (HA); Nature's Madness; Tapunium Z / Guardian of Alola.
- **Relations:** Guardian deities; island kahunas; its shrine represents the end of the life journey.
- **Hooks:** (1) A fog-bound island where only the pure can pass; the guardian's mist tests the player's heart. (2) A funeral rite; help a wandering soul reach the Ruins of Hope and earn the deity's trust. (3) A fisherman's pact with the sea guardian has gone sour; renegotiate or break the bond.
- **Flag:** Individual traits mostly design/Pokédex; quartet lore carries it.
- Source: [Tapu Fini (Pokémon)](https://bulbapedia.bulbagarden.net/wiki/Tapu_Fini_(Pok%C3%A9mon)); [Guardian deities](https://bulbapedia.bulbagarden.net/wiki/Guardian_deities); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation VII

### Cosmog — Gen VII · Psychic · Light trio

- **Lore:** A nebula-like baby Pokémon, hypothesized to be an Ultra Beast and the pre-evolution of Solgaleo and Lunala. The Light of Alola says Solgaleo/Lunala created several Cosmog as heirs for Alola and gave them to the guardian deities to watch over. Cosmog opens Ultra Wormholes under extreme stress, which can injure or kill it. It is one of the lightest Pokémon; Nebby is the famous individual.
- **Anchor:** Lake of the Sunne / Lake of the Moone (Alola); Freezington (Galar, 'Fwoofy'); evolves at level 43.
- **Signature:** Unaware; no damaging moves besides Struggle; Sun Flute/Moon Flute at the Altar of the Sunne/Moone; Ultra Wormhole power.
- **Relations:** Light trio (pre-evolution); Solgaleo and Lunala as parents/evolutions; guardian deities as caretakers; Ultra Beast hypothesis.
- **Hooks:** (1) Escort a stolen Cosmog across the continent while factions hunt it; it opens a wormhole under stress. (2) A wormhole opens over the sea; find the Cosmog whose fear caused it and calm it before it hurts itself. (3) Protect a Cosmog through its growth until it can evolve at the right altar.
- **Flag:** Multiple individuals confirmed (Nebby, a second, Fwoofy); 'one-per-save' should apply to the final forms or the species as a quest line, not the lore population.
- Source: [Cosmog (Pokémon)](https://bulbapedia.bulbagarden.net/wiki/Cosmog_(Pok%C3%A9mon)); [Light trio](https://bulbapedia.bulbagarden.net/wiki/Light_trio); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation VII

### Cosmoem — Gen VII · Psychic · Light trio

- **Lore:** The 'cocoon of the stars' of ancient Alola, an immobile cosmic orb that absorbs starlight and dust until it evolves. It is one of the shortest and heaviest Pokémon (tied with Celesteela for heaviest). At the Altar, playing the Sun or Moon Flute lets it evolve into Solgaleo or Lunala; the color of its glow in evolution correlates with the result.
- **Anchor:** Evolves from Cosmog at level 43; Altar of the Sunne / Altar of the Moone (Alola).
- **Signature:** Sturdy; no damaging moves; Sun/Moon Flutes; Ultra Wormhole power.
- **Relations:** Light trio (pre-evolution); evolves into Solgaleo or Lunala; Cosmog's cocoon.
- **Hooks:** (1) Carry a Cosmoem to an altar under a specific celestial alignment; it grows heavier with every step. (2) A cult wants to 'hatch' it by force; defend the cocoon through a night-long siege. (3) A sky-observatory quest to find the right day and hour for the flute ritual.
- **Flag:** Multiple individuals implied; stages of the same life cycle, not an independent myth.
- Source: [Cosmoem (Pokémon)](https://bulbapedia.bulbagarden.net/wiki/Cosmoem_(Pok%C3%A9mon)); [Light trio](https://bulbapedia.bulbagarden.net/wiki/Light_trio); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation VII

### Solgaleo — Gen VII · Psychic/Steel · Light trio

- **Lore:** The emissary of the sun, called 'the beast that devours the sun' in ancient times. It evolved from Cosmoem and shines in its Radiant Sun phase; its forehead shows a light-blue compass-rose third eye. Legends say it and Lunala came from Ultra Space, gave light to Alola, defeated the guardian deities (who were then given Tapunium Z), created Cosmog as heirs, and returned to Ultra Space when the Sun and Moon Flutes were played at the Altar of the Sunne.
- **Anchor:** Altar of the Sunne (Alola); Mahalo Trail; Ultra Space; Solgaleo Treat (Snacksworth).
- **Signature:** Full Metal Body; Sunsteel Strike; Solganium Z; N-Solarizer (Necrozma fusion); Sun Flute.
- **Relations:** Light trio; evolves from Cosmog; counterpart Lunala; Necrozma can possess it as Dusk Mane Necrozma; creator of Cosmog heirs.
- **Hooks:** (1) An eclipse festival; the sun-devouring lion returns through a wormhole and the whole town's calendars are wrong. (2) A drought; the Sun Flute's melody must be played at the sun altar, but a rival has taken it. (3) The new continent's sun temple's guardian tests the player; only a selfless champion earns Solgaleo's light.
- **Flag:** No thin-lore flag; rich Alolan mythology.
- Source: [Solgaleo (Pokémon)](https://bulbapedia.bulbagarden.net/wiki/Solgaleo_(Pok%C3%A9mon)); [Light trio](https://bulbapedia.bulbagarden.net/wiki/Light_trio); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation VII

### Lunala — Gen VII · Psychic/Ghost · Light trio

- **Lore:** The emissary of the moon, called 'the beast that calls the moon'. It evolved from Cosmoem and shines in its Full Moon phase; its starscape head and crescent wings mark it as the moon's herald. It shares the Alolan myth of coming from Ultra Space, creating Cosmog heirs with Solgaleo, and returning to Ultra Space at the Altar of the Moone.
- **Anchor:** Altar of the Moone (Alola); Mahalo Trail; Ultra Space; Lunala Treat (Snacksworth).
- **Signature:** Shadow Shield; Moongeist Beam; Lunalium Z; N-Lunarizer; Moon Flute.
- **Relations:** Light trio; evolves from Cosmog; counterpart Solgaleo; Necrozma can possess it as Dawn Wings Necrozma.
- **Hooks:** (1) A moonless night; a town's lunar clock has stopped and the Moon Flute's melody is the only way to call the moon back. (2) A lunar eclipse and a shadowy poacher; protect Lunala's roost while its light is dimmed. (3) A moon-altar pilgrimage; each night the player must solve a lunar-phase puzzle to advance.
- **Flag:** No thin-lore flag; rich Alolan mythology.
- Source: [Lunala (Pokémon)](https://bulbapedia.bulbagarden.net/wiki/Lunala_(Pok%C3%A9mon)); [Light trio](https://bulbapedia.bulbagarden.net/wiki/Light_trio); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation VII

### Necrozma — Gen VII · Psychic · Light trio

- **Lore:** The 'Blinding One', an Ultra Space being that once shared light across Alola and Ultra Space. Injured when the ancestors of the Ultra Recon Squad tried to steal its light, it lost its true form and now steals light — including from Solgaleo and Lunala — to sustain itself. Z-Power, Z-Crystals, Sparkling Stones, and Z-Rings are fragments of its body in lore. Forms: Dusk Mane, Dawn Wings, Ultra Necrozma. Related to Ultra Beasts but not usually considered one.
- **Anchor:** Ten Carat Hill and Mount Lanakila (Alola); Ultra Megalopolis; Socarrat Trail (SV).
- **Signature:** Prism Armor (Neuroforce as Ultra Necrozma); Prismatic Laser, Photon Geyser; Ultranecrozium Z; N-Solarizer / N-Lunarizer.
- **Relations:** Light trio; steals light from Solgaleo and Lunala; creator of Z-Power/Z-Crystals (Z-Moves out of scope for this game); associated with Ultra Recon Squad.
- **Hooks:** (1) The continent's light is dimming; shards of a crystal body are being traded and the Blinding One stirs underground. (2) The Blinding One's injury: decide whether to restore its light or keep it sealed, knowing its hunger. (3) A Z-Crystal-like fossil trade; the player must balance cultural treasure, energy needs, and safety.
- **Flag:** Classification debated (Ultra Beast-like), but Bulbapedia lists it as Legendary. Z-Moves are out of scope: re-skin its light/crystal motifs as an original energy system.
- Source: [Necrozma (Pokémon)](https://bulbapedia.bulbagarden.net/wiki/Necrozma_(Pok%C3%A9mon)); [Light trio](https://bulbapedia.bulbagarden.net/wiki/Light_trio); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation VII

## Generation VIII (11)

### Zacian — Gen VIII · Fairy · Legendary heroes

- **Lore:** One of the legendary heroes of Galar. Three thousand years ago it and Zamazenta, aided by two young humans, defeated Eternatus during the Darkest Day and forced it back into slumber; the two humans became Galar's first kings. It then slumbered as a statue in the Slumbering Weald. Named after Excalibur, it is thought to be the elder sister or rival of Zamazenta and can cast illusions. Holding the Rusted Sword turns it into Crowned Sword (Fairy/Steel).
- **Anchor:** Slumbering Weald (Galar); Tower Summit (Crown Tundra); Energy Plant.
- **Signature:** Intrepid Sword; Behemoth Blade (Crowned Sword); Rusted Sword (held item); Hero of Many Battles form.
- **Relations:** Legendary heroes (duo) with Zamazenta; foe Eternatus; linked to Galar's first kings.
- **Hooks:** (1) A Darkest-Day-like storm; find the sword relic in a misty weald and prove worthy of it. (2) Two human heirs claim the old kings' legacy; the player must choose, or unite them against the real threat. (3) The wolf tests a warrior in a forest of illusions; only a selfless heart finds the altar.
- **Flag:** Individual lore strong; duology with Zamazenta.
- Source: [Zacian (Pokémon)](https://bulbapedia.bulbagarden.net/wiki/Zacian_(Pok%C3%A9mon)); [Legendary heroes](https://bulbapedia.bulbagarden.net/wiki/Legendary_heroes); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation VIII

### Zamazenta — Gen VIII · Fighting · Legendary heroes

- **Lore:** The other legendary hero of Galar. It fought Eternatus alongside Zacian and two young humans 3,000 years ago, then slept as a statue in the Slumbering Weald; it is thought to be Zacian's younger sibling or rival and can cast illusions. Holding the Rusted Shield turns it into Crowned Shield (Fighting/Steel). Its design draws on King Arthur's shield and the Iron Wolf.
- **Anchor:** Slumbering Weald (Galar); Tower Summit (Crown Tundra); Energy Plant.
- **Signature:** Dauntless Shield; Behemoth Bash (Crowned Shield); Rusted Shield (held item); Hero of Many Battles form.
- **Relations:** Legendary heroes (duo) with Zacian; foe Eternatus; Galar's first kings.
- **Hooks:** (1) A citadel under siege; the shield relic is the key to holding the gate until the wolves can strike. (2) A cowardly king's legend; the player must show that true courage is protecting, not conquering. (3) The two wolves must be reunited; bring sword and shield to the weald before the storm returns.
- **Flag:** Individual lore strong; duology with Zacian.
- Source: [Zamazenta (Pokémon)](https://bulbapedia.bulbagarden.net/wiki/Zamazenta_(Pok%C3%A9mon)); [Legendary heroes](https://bulbapedia.bulbagarden.net/wiki/Legendary_heroes); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation VIII

### Eternatus — Gen VIII · Poison/Dragon · Legendary heroes

- **Lore:** A gigantic extraterrestrial Pokémon that arrived inside an asteroid some 20,000 years ago. Three thousand years ago it awakened and caused the Darkest Day, a dark storm threatening to destroy Galar, until Zacian, Zamazenta, and two humans stopped it. Its body leaks Galar particles that cause Dynamax/Gigantamax; pieces of it rained down as Wishing Pieces and Wishing Stars. It has an unobtainable Eternamax form.
- **Anchor:** Tower Summit (Galar); the Max Lair (Crown Tundra) is implied to be its impact site.
- **Signature:** Pressure; Dynamax Cannon and Eternabeam; Eternamax form is boss-only and cannot be acquired; no held item.
- **Relations:** Legendary heroes (foe); source of Dynamax/Gigantamax and Wishing Stars; possibly tied to Uther Pendragon's comet.
- **Hooks:** (1) A meteor crash site radiating energy; a cult wants to wake it, and a company wants to harvest it. (2) A continent-wide energy crisis; the player must stop the harvesting that is destabilizing the ley-lines. (3) A 'Wishing Star' hunt; since Dynamax is out of scope, rework its energy into an original storm-weather phenomenon.
- **Flag:** OUT-OF-SCOPE MECHANIC: its core role is the Dynamax/Gigantamax source (a battle gimmick excluded by the charter); keep the kaiju/threat lore and re-skin the energy. Eternamax is not obtainable.
- Source: [Eternatus (Pokémon)](https://bulbapedia.bulbagarden.net/wiki/Eternatus_(Pok%C3%A9mon)); [Legendary heroes](https://bulbapedia.bulbagarden.net/wiki/Legendary_heroes); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation VIII

### Kubfu — Gen VIII · Fighting

- **Lore:** A small bear cub and martial-arts student, called the 'secret armor' of the Isle of Armor's Master Dojo and gifted by Mustard to the student who passes three trials. It builds fighting energy in its lower abdomen through breathing and focus. Wild Kubfu live in mountains far from Galar; records say they once traveled with people to distant lands. It evolves into Urshifu via one of the Scrolls at the Towers of Two Fists.
- **Anchor:** Master Dojo (Isle of Armor); North Province (SV); evolves at the Towers of Two Fists.
- **Signature:** Inner Focus; no exclusive move; Scroll of Darkness / Scroll of Waters (evolution items).
- **Relations:** Tied to Urshifu (evolution), the Master Dojo, and Mustard; no group myth. DLC-introduced.
- **Hooks:** (1) A dojo's three trials; the reward is a Kubfu, and the final test is which tower scroll it reads. (2) A lost scroll in a mountain tower is being sought by a rival dojo. (3) A rival school trains a Kubfu for war; the player must decide what a 'secret armor' is for.
- **Flag:** THIN LORE, DLC, evolves; rare species with a 7:1 gender ratio (multiple individuals implied).
- Source: [Kubfu (Pokémon)](https://bulbapedia.bulbagarden.net/wiki/Kubfu_(Pok%C3%A9mon)); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation VIII

### Urshifu — Gen VIII · Fighting

- **Lore:** The evolved Kubfu and the 'secret armor' of the Isle of Armor. Its style is determined by which scroll it reads: Single Strike Style (Fighting/Dark, Wicked Blow) or Rapid Strike Style (Fighting/Water, Surging Strikes). Wild Urshifu train by racing across cliffs far from Galar. Gigantamax forms exist but are outside this game's scope.
- **Anchor:** Towers of Two Fists / Master Dojo (Isle of Armor); evolves from Kubfu.
- **Signature:** Unseen Fist; Wicked Blow (Single Strike) / Surging Strikes (Rapid Strike); Scroll of Darkness/Waters; Gigantamax is out of scope.
- **Relations:** Evolves from Kubfu; DLC mascot of The Isle of Armor; tied to Mustard's dojo.
- **Hooks:** (1) Choose a tower and style; each choice changes which faction of the continent's martial world supports the player. (2) A wandering master tests the player's style and teaches the opposing style's counter. (3) A mountain clan wants an Urshifu to settle an old feud; the player must decide the terms.
- **Flag:** THIN LORE, DLC, evolves; Gigantamax out of scope.
- Source: [Urshifu (Pokémon)](https://bulbapedia.bulbagarden.net/wiki/Urshifu_(Pok%C3%A9mon)); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation VIII

### Regieleki — Gen VIII · Electric · Legendary giants

- **Lore:** A giant created by Regigigas from pure electric energy. Because it was too powerful, ancient people fitted it with non-conductive blue rings to restrain it and sealed it in the Split-Decision Ruins. It is said to have the greatest power of any Electric-type Pokémon; if the rings were removed it could unleash its latent power. Chosen alongside Regidrago at the Split-Decision Ruins.
- **Anchor:** Split-Decision Ruins (Crown Tundra); choice between Regieleki and Regidrago.
- **Signature:** Transistor; Thunder Cage; no exclusive item; its insulating rings are the seal.
- **Relations:** Legendary giants (created by Regigigas); paired choice with Regidrago; historical-epoch theme.
- **Hooks:** (1) A power station's energy is being drained by an ancient golem; find the ruins and decide its fate. (2) Remove or keep its insulating rings? The choice changes the region's power grid and the giant's temper. (3) A two-door ruins puzzle: only one giant can be unsealed; the other door is lost until the endgame.
- **Flag:** THIN LORE; newly introduced in DLC; individual myth limited.
- Source: [Regieleki (Pokémon)](https://bulbapedia.bulbagarden.net/wiki/Regieleki_(Pok%C3%A9mon)); [Legendary giants](https://bulbapedia.bulbagarden.net/wiki/Legendary_giants); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation VIII

### Regidrago — Gen VIII · Dragon · Legendary giants

- **Lore:** A giant created by Regigigas from crystallized dragon energy; Regigigas ran out of crystals after building its head, and ancient people sealed it away out of fear of what the completed being would do. It is said to possess the power of every Dragon-type Pokémon and was sealed in the Split-Decision Ruins.
- **Anchor:** Split-Decision Ruins (Crown Tundra); choice between Regieleki and Regidrago.
- **Signature:** Dragon's Maw; Dragon Energy; no exclusive item.
- **Relations:** Legendary giants (created by Regigigas); paired choice with Regieleki; historical-epoch theme (Middle Ages).
- **Hooks:** (1) Complete its head with crystals; what would wake — and is completing it an act of hubris? (2) A dragons' burial ground holds a head-shaped orb that fits the giant's empty core. (3) Rival researchers want its power; the player must choose between science, safety, and the giant's freedom.
- **Flag:** THIN LORE; newly introduced in DLC; individual myth limited.
- Source: [Regidrago (Pokémon)](https://bulbapedia.bulbagarden.net/wiki/Regidrago_(Pok%C3%A9mon)); [Legendary giants](https://bulbapedia.bulbagarden.net/wiki/Legendary_giants); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation VIII

### Glastrier — Gen VIII · Ice

- **Lore:** A proud, aggressive ice horse that once ruled the Crown Tundra as 'lord of the tundra', terrorizing residents, until Calyrex defeated it and made it its loyal steed. It generates extreme cold, freezes the ground to slide at speed, and respects only strength. Mounted by Calyrex via the Reins of Unity, it becomes Ice Rider Calyrex.
- **Anchor:** Crown Shrine (Crown Tundra), after planting Iceroot Carrot; Crown Tundra.
- **Signature:** Chilling Neigh; no exclusive move of its own; Reins of Unity (fusion with Calyrex); Iceroot Carrot (encounter trigger).
- **Relations:** Steed of Calyrex; rival to Spectrier; Crown Tundra's former tyrant.
- **Hooks:** (1) A proud steed terrorizes a mountain town; beat it in battle or earn its respect. (2) The Iceroot Carrot harvest: grow, protect, and harvest the rare crop that draws it out. (3) A frozen-lake race; the horse's arrogance is the key to luring it into the Reins.
- **Flag:** THIN INDEPENDENT LORE: only exists as Calyrex's steed; little creation myth.
- Source: [Glastrier (Pokémon)](https://bulbapedia.bulbagarden.net/wiki/Glastrier_(Pok%C3%A9mon)); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation VIII

### Spectrier — Gen VIII · Ghost

- **Lore:** A proud, arrogant ghost horse that once ruled the Crown Tundra, terrorizing humans. It is active at night, has weak eyesight but keen other senses, and its kicks can separate a soul from its body; it steals the life force of sleeping beings. Calyrex defeated it and made it its steed; with the Reins of Unity it becomes Shadow Rider Calyrex.
- **Anchor:** Crown Shrine (Crown Tundra), after planting Shaderoot Carrot; Crown Tundra.
- **Signature:** Grim Neigh; no exclusive move of its own; Reins of Unity; Shaderoot Carrot (encounter trigger).
- **Relations:** Steed of Calyrex; rival to Glastrier; Crown Tundra's former tyrant.
- **Hooks:** (1) A sleeping village; Spectrier feeds on dreams and the player must trap it before dawn. (2) A midnight ride where the price is a piece of the rider's life force. (3) The Shaderoot Carrot harvest under a moonless sky; only then will it appear.
- **Flag:** THIN INDEPENDENT LORE: only exists as Calyrex's steed; little creation myth.
- Source: [Spectrier (Pokémon)](https://bulbapedia.bulbagarden.net/wiki/Spectrier_(Pok%C3%A9mon)); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation VIII

### Calyrex — Gen VIII · Psychic/Grass

- **Lore:** The 'King of Bountiful Harvests', who ruled all of Galar in ancient times as a merciful king. When the people of Freezington nursed it back to health, it repaid them by defeating the tundra's tyrant (Glastrier or Spectrier) and making it its steed, then spread vegetation and harvests every year. It can speak telepathically, see past/present/future at full power, and can possess a human's body to communicate when weak. It is the mascot of The Crown Tundra.
- **Anchor:** Crown Shrine and Freezington (Crown Tundra).
- **Signature:** Unnerve; As One (fused); Glacial Lance (Ice Rider) / Astral Barrage (Shadow Rider); Reins of Unity.
- **Relations:** Mounted duel with Glastrier/Spectrier; tied to Freezington; a forgotten ancient ruler of Galar.
- **Hooks:** (1) A forgotten king asks to borrow a human vessel in a town where harvests are failing; the player must be that vessel. (2) Recover the Reins of Unity from a rebellious steed and restore the bond between king and horse. (3) Revive the harvest festival; each trial rebuilds a different strand of Calyrex's forgotten legend.
- **Flag:** No thin-lore flag; one of the richer DLC legends.
- Source: [Calyrex (Pokémon)](https://bulbapedia.bulbagarden.net/wiki/Calyrex_(Pok%C3%A9mon)); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation VIII

### Enamorus — Gen VIII · Fairy/Flying · Forces of nature

- **Lore:** The 'Herald of Spring' and fourth member of the forces of nature, said to have arrived from the sea into Hisui. Its love gave rise to fresh life and signalled the end of winter; in Hisui it and Landorus were worshipped as gods of field and spring. Legend says it is kind in love but punishes those who disrespect life. Female-only; can assume Therian Forme via the Reveal Glass.
- **Anchor:** Crimson Mirelands / Scarlet Bog (Hisui); Hisui.
- **Signature:** Cute Charm; Contrary (HA); Overcoat (HA); Springtide Storm; Reveal Glass.
- **Relations:** Forces of nature (quartet); paired with Landorus as Hisui's spring gods; only female member.
- **Hooks:** (1) A winter that will not end; bring the Herald of Spring by restoring the seasonal rites. (2) A village has insulted nature; Enamorus's punishment comes as a blight until amends are made. (3) A love-and-fertility festival; a stolen heart-offering must be returned before spring arrives.
- **Flag:** Introduced in Legends: Arceus (not DLC). Thin but flavorful; group myth strong.
- Source: [Enamorus (Pokémon)](https://bulbapedia.bulbagarden.net/wiki/Enamorus_(Pok%C3%A9mon)); [Forces of nature](https://bulbapedia.bulbagarden.net/wiki/Forces_of_nature); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation VIII

### Galarian Articuno, Galarian Zapdos, and Galarian Moltres — regional forms (Gen VIII)

Bulbapedia lists these separately from the 71 species count as **[regional forms](https://bulbapedia.bulbagarden.net/wiki/Regional_form)** of the Kanto birds. Every few decades they migrate to the Dyna Tree at Dyna Tree Hill in the Crown Tundra, feed on its Berries, and fight each other; their rivalry is less intense than the Kantonian trio's. Their exact relationship to the Kantonian birds is deliberately uncertain (Pokédex entries imply either an original appearance or an unrelated trio). For the one-per-save rule, treat each Galarian form as its own Legendary **form** — decide whether a save may hold both a Kantonian and a Galarian form, or only one bird identity. Key data: Galarian Articuno is Psychic/Flying, Competitive, and Freezing Glare (a psychic gaze that leaves foes frozen in place; also a cockatrice/masquerade motif); Galarian Zapdos is Fighting/Flying, Defiant, and Thunderous Kick (it runs across mountains at ~180 mph and can barely fly); Galarian Moltres is Dark/Flying, Berserk, and Fiery Wrath (a cormorant-like bird whose aura exhausts foes). All three are attributed to the Crown Tundra. **Hooks:** (1) A once-in-decades berry harvest at a giant tree; the three Galarian birds descend to feed and fight, and the player must mediate or study them. (2) A region's bird-watchers dispute whether these are the same three legends or a separate trio; the player's field observations settle it. (3) A Galarian bird is stealing a sacred berry crop; each bird's method (psychic freezing, kicks, dark aura) demands a different approach. **Source:** [Articuno (Pokémon)](https://bulbapedia.bulbagarden.net/wiki/Articuno_(Pok%C3%A9mon)) (Galarian forms in §Biology/§Forms and §Game locations); [Legendary birds](https://bulbapedia.bulbagarden.net/wiki/Legendary_birds).

## Generation IX (11)

### Wo-Chien — Gen IX · Dark/Grass · Treasures of ruin

- **Lore:** One of the treasures of ruin: a row of wooden writing tablets on which a person recorded a king's evil deeds, animated by that person's grudge and clad in dead leaves and vines. It drains the life from plants and can wither whole forests. It was bought by a treasure-obsessed Paldean king; the king's greed woke it and the other treasures, who destroyed the kingdom. It was sealed in the Grasswither Shrine.
- **Anchor:** Grasswither Shrine (Paldea); Area One.
- **Signature:** Tablets of Ruin; Ruination (group move); no held item; shrine/stakes seal it.
- **Relations:** Treasures of ruin (with Chien-Pao, Ting-Lu, Chi-Yu); born from negative human emotion; tied to the Paldean king's greed; draws toward the others.
- **Hooks:** (1) A wooden tablet in a library bears a curse: reading it aloud wakes the worm; solve the stake-shrine. (2) A forest is withering in rings; the source is a buried tablet that a scholar wants preserved. (3) The four treasures are drawn toward the continent's old palace; the player must choose to contain or destroy them.
- **Flag:** Lore added in gameplay; Horizons adds that all four share a grudge and are drawn together.
- Source: [Wo-Chien (Pokémon)](https://bulbapedia.bulbagarden.net/wiki/Wo-Chien_(Pok%C3%A9mon)); [Treasures of ruin](https://bulbapedia.bulbagarden.net/wiki/Treasures_of_ruin); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation IX

### Chien-Pao — Gen IX · Dark/Ice · Treasures of ruin

- **Lore:** A treasure of ruin born from a broken sword: its two blade pieces become fangs, given life by the hatred of people slain by those who wielded it, and clad in snow and ice. It can control up to 100 tons of snow and causes avalanches 'to play'. It was sealed in the Icerend Shrine after the Paldean king's greed unleashed it.
- **Anchor:** Icerend Shrine (Paldea); Area One.
- **Signature:** Sword of Ruin; Ruination; no held item; shrine/stakes seal it.
- **Relations:** Treasures of ruin; born from hatred; Paldean king's greed; drawn toward the others.
- **Hooks:** (1) Find the two halves of a broken sword in a snowfield; the shrine's seal is already cracked. (2) Avalanches are hitting a mountain village; a playful beast is sliding the snow. (3) An arms dealer wants the sword-fangs forged into a weapon; stop the trade.
- **Flag:** Lore mostly plot/trailer; Horizons elaborates group origin.
- Source: [Chien-Pao (Pokémon)](https://bulbapedia.bulbagarden.net/wiki/Chien-Pao_(Pok%C3%A9mon)); [Treasures of ruin](https://bulbapedia.bulbagarden.net/wiki/Treasures_of_ruin); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation IX

### Ting-Lu — Gen IX · Dark/Ground · Treasures of ruin

- **Lore:** A treasure of ruin born from a cracked ritual vessel that became its antlers: a being of fear from ancient humans, clad in layered rock, able to open fissures over 160 feet deep by lowering its head. It was sealed in the Groundblight Shrine after the king's greed unleashed it.
- **Anchor:** Groundblight Shrine (Paldea); Socarrat Trail.
- **Signature:** Vessel of Ruin; Ruination; no held item; shrine/stakes seal it.
- **Relations:** Treasures of ruin; born from fear; Paldean king's greed; drawn toward the others.
- **Hooks:** (1) A canyon is splitting; a ritual vessel is wedged in the fault and the monster beneath is stirring. (2) A mining town is losing its ground; the fissures lead to a sealed shrine. (3) An archaeologist wants the vessel recovered for a museum; the locals want it kept buried.
- **Flag:** Lore mostly plot/trailer; Horizons elaborates group origin.
- Source: [Ting-Lu (Pokémon)](https://bulbapedia.bulbagarden.net/wiki/Ting-Lu_(Pok%C3%A9mon)); [Treasures of ruin](https://bulbapedia.bulbagarden.net/wiki/Treasures_of_ruin); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation IX

### Chi-Yu — Gen IX · Dark/Fire · Treasures of ruin

- **Lore:** A treasure of ruin whose true form is a pair of jade magatama beads that form its eyes, given life by the envy of those who desired them enough to go to war, and clad in flame. Its fire burns over 5,400°F, melting rock to lava it swims through. It was sealed in the Firescourge Shrine after the king's greed unleashed it.
- **Anchor:** Firescourge Shrine (Paldea); Area Two.
- **Signature:** Beads of Ruin; Ruination; no held item; shrine/stakes seal it.
- **Relations:** Treasures of ruin; born from envy; Paldean king's greed; drawn toward the others.
- **Hooks:** (1) A jewelry auction; a pair of jade beads has started a bidding war and a fire. (2) A lake has turned to lava; the seal on the Firescourge Shrine is failing. (3) A merchant is selling the beads as relics of the old king; the buyer is a cult.
- **Flag:** Lore mostly plot/trailer; Horizons elaborates group origin.
- Source: [Chi-Yu (Pokémon)](https://bulbapedia.bulbagarden.net/wiki/Chi-Yu_(Pok%C3%A9mon)); [Treasures of ruin](https://bulbapedia.bulbagarden.net/wiki/Treasures_of_ruin); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation IX

### Koraidon — Gen IX · Fighting/Dragon · Paradox duo

- **Lore:** A Legendary Paradox Pokémon said to be either an ancient ancestor of Cyclizar or a counterpart from another timeline. In the Scarlet Book it is the 'Winged King'. Professor Sada's time machine brought two individuals to Area Zero: a gentle, friendly one and an aggressive, territorial rival that mortally wounded the professor. The friendly one, weakened, escaped to Poco Path and lost its powers, becoming the player's mount. It changes forms to sprint, swim, and glide; its full battle form is Apex Build.
- **Anchor:** Area Zero and Poco Path (Paldea); the Great Crater of Paldea.
- **Signature:** Orichalcum Pulse; Collision Course; no held item; travel builds (Sprinting/Swimming/Gliding); Apex Build.
- **Relations:** Paradox duo with Miraidon; relative/counterpart of Cyclizar; associated with Prof. Sada and the time machine; rival individual in Area Zero.
- **Hooks:** (1) Escort a weakened Koraidon across the continent; each biome's trial restores one of its powers. (2) A time rift releases aggressive ancient Pokémon; close it and face the rival Koraidon. (3) Reach Area Zero's depths to learn why the two Koraidon hate each other — a mirror of the player's own bond.
- **Flag:** PARADOX + LEGENDARY; multiple individuals (two); time-machine origin means it is not a single creator-god; time-travel/Paradox themes are in scope but unrelated to battle gimmicks.
- Source: [Koraidon (Pokémon)](https://bulbapedia.bulbagarden.net/wiki/Koraidon_(Pok%C3%A9mon)); [Paradox duo](https://bulbapedia.bulbagarden.net/wiki/Paradox_duo); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation IX

### Miraidon — Gen IX · Electric/Dragon · Paradox duo

- **Lore:** A Legendary Paradox Pokémon said to be either a descendant of Cyclizar from the distant future or a counterpart from another timeline. In the Violet Book it is the 'Iron Serpent'. Professor Turo's time machine brought two individuals to Area Zero: a friendly one and an aggressive rival. The weakened friendly one escaped to Poco Path and became the player's mount. It changes modes for travel (Drive, Aquatic, Glide) and battles in Ultimate Mode.
- **Anchor:** Area Zero and Poco Path (Paldea); the Great Crater of Paldea.
- **Signature:** Hadron Engine; Electro Drift; no held item; travel modes; Ultimate Mode.
- **Relations:** Paradox duo with Koraidon; relative/counterpart of Cyclizar; associated with Prof. Turo and the time machine; rival individual in Area Zero.
- **Hooks:** (1) Recharge a weakened Miraidon at the continent's storm and energy sites; each restores a mode. (2) A futuristic research institute's portal is leaking future Pokémon; shut it down while protecting the rival Miraidon. (3) A high-speed chase through the continent's biomes; the rival Miraidon must be outrun and calmed.
- **Flag:** PARADOX + LEGENDARY; multiple individuals (two); time-machine origin; future-tech themes fit a new continent without copying Paldea.
- Source: [Miraidon (Pokémon)](https://bulbapedia.bulbagarden.net/wiki/Miraidon_(Pok%C3%A9mon)); [Paradox duo](https://bulbapedia.bulbagarden.net/wiki/Paradox_duo); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation IX

### Okidogi — Gen IX · Poison/Fighting · Loyal Three

- **Lore:** A member of the Loyal Three, Kitakami's supposed 'heroes'. In truth he was a small, weak dog in a faraway land until Pecharunt tamed him with a Binding Mochi and a toxic chain, granting him the strength he wished for. He and the other two stole Ogerpon's masks; Ogerpon defeated them, and the villagers, misunderstanding, built statues and a festival in their honor. Worshipping him is said to grant kindness and make things 'okey-dokey'.
- **Anchor:** Loyalty Plaza / Paradise Barrens / Oni Mountain (Kitakami).
- **Signature:** Toxic Chain; Guard Dog (HA); no exclusive move; Kitakami Mochi (Titan empowerment, story item).
- **Relations:** Loyal Three (with Munkidori and Fezandipiti); servant of Pecharunt (Mythical); Ogerpon's foes; based on Momotarō's dog.
- **Hooks:** (1) A town's hero legend is a lie; follow old masks and a mask-maker's testimony to uncover the truth. (2) The three 'loyal' beasts return for a festival; they are really after the mask, and the player must expose them. (3) A giant mochi-stealing scheme: the trio has been empowered by Pecharunt's mochi; stop the source.
- **Flag:** LEGENDARY ANTAGONIST; the in-game 'hero' myth is deliberately false — don't treat the false version as canon. Tied to Pecharunt (Mythical, ticket 07).
- Source: [Okidogi (Pokémon)](https://bulbapedia.bulbagarden.net/wiki/Okidogi_(Pok%C3%A9mon)); [Loyal Three](https://bulbapedia.bulbagarden.net/wiki/Loyal_Three); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation IX

### Munkidori — Gen IX · Poison/Psychic · Loyal Three

- **Lore:** A member of the Loyal Three. Once a clumsy, dim-witted monkey, he was tamed by Pecharunt's Binding Mochi and toxic chain, which granted him wisdom; he tracked down Ogerpon's den for the mask theft. Worshipping him is said to bring success in life and make everything 'hunky-dory'.
- **Anchor:** Wistful Fields / Oni Mountain (Kitakami).
- **Signature:** Toxic Chain; Frisk (HA); no exclusive move; Kitakami Mochi (story item).
- **Relations:** Loyal Three; servant of Pecharunt; Ogerpon's foe; based on Momotarō's monkey and a mind-reading monkey/Japanese macaque motif.
- **Hooks:** (1) A fortune-teller's sudden foresight is really Munkidori's chain; trace the predictions to a stolen mask. (2) The three statues; study their poses and inscriptions to reconstruct the night of the theft. (3) A mind-reading trial where the monkey's psychic chain exposes the villagers' secret desires.
- **Flag:** LEGENDARY ANTAGONIST; false hero myth; tied to Pecharunt (Mythical).
- Source: [Munkidori (Pokémon)](https://bulbapedia.bulbagarden.net/wiki/Munkidori_(Pok%C3%A9mon)); [Loyal Three](https://bulbapedia.bulbagarden.net/wiki/Loyal_Three); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation IX

### Fezandipiti — Gen IX · Poison/Fairy · Loyal Three

- **Lore:** A member of the Loyal Three. Once a pheasant with short, dull feathers, he was tamed by Pecharunt's Binding Mochi and toxic chain, which granted him beauty; he stole the masks with Okidogi. Worshipping him is said to bring beauty and make everything 'fine and dandy'. He is self-absorbed, distracted by his own reflection, and sings with a lovely voice.
- **Anchor:** Oni Mountain / Loyalty Plaza (Kitakami).
- **Signature:** Toxic Chain; Technician (HA); no exclusive move; Kitakami Mochi (story item).
- **Relations:** Loyal Three; servant of Pecharunt; Ogerpon's foe; based on Momotarō's pheasant and a copper pheasant/geisha motif.
- **Hooks:** (1) A beauty contest where contestants are being charmed and robbed; the culprit's reflection gives him away. (2) Recover the stolen masks from a hidden roost atop Oni Mountain. (3) A village play about the 'heroes' is hijacked by the real Fezandipiti; the audience must see the truth.
- **Flag:** LEGENDARY ANTAGONIST; false hero myth; tied to Pecharunt (Mythical).
- Source: [Fezandipiti (Pokémon)](https://bulbapedia.bulbagarden.net/wiki/Fezandipiti_(Pok%C3%A9mon)); [Loyal Three](https://bulbapedia.bulbagarden.net/wiki/Loyal_Three); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation IX

### Ogerpon — Gen IX · Grass · Loyal Three

- **Lore:** The 'ogre' of Kitakami. It is actually a playful, curious, intelligent Pokémon that lived with a human mask-maker companion; the Loyal Three stole three of its masks and hurt the companion, so Ogerpon defeated them. The villagers, seeing only the aftermath, branded it an evil ogre; the mask-maker's descendants know the truth. Its four masks change its type and give unique Terastallized states. Its cudgel move is Ivy Cudgel, and its masks are its signature items.
- **Anchor:** Dreaded Den and Oni Mountain (Kitakami); The Teal Mask climax.
- **Signature:** Embody Aspect; Ivy Cudgel; Teal, Wellspring, Hearthflame, and Cornerstone Masks; Terastal states (Terastal is out of scope and must be re-skinned).
- **Relations:** Foe of the Loyal Three; associated with Pecharunt (Mythical, their leader); mask maker's companion; Momotarō's oni inverted.
- **Hooks:** (1) A feared 'ogre' is actually protecting the masks; find the mask-maker's descendant and learn the true story. (2) Recover the three stolen masks from the Loyal Three; each mask changes Ogerpon's type and your approach. (3) A mask festival where the player chooses which mask to restore first; the choice colours the ending.
- **Flag:** LEGENDARY, but its core mechanic (Terastal forms) is an out-of-scope gimmick; the four masks and the false-history theme are fully usable.
- Source: [Ogerpon (Pokémon)](https://bulbapedia.bulbagarden.net/wiki/Ogerpon_(Pok%C3%A9mon)); [Loyal Three](https://bulbapedia.bulbagarden.net/wiki/Loyal_Three); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation IX

### Terapagos — Gen IX · Normal

- **Lore:** The origin of the Terastal phenomenon and the mascot of The Indigo Disk. It lived on ancient Paldea until seismic shifts about two million years ago sent it underground, where it slept as the Great Crater formed; one specimen survived by crystallizing itself in the Area Zero Underdepths and is said to be the last of its kind. It is made of Terastal energy, can bombard foes with star-shaped projectiles, and can alter timelines in some capacity. Forms: Normal, Terastal, Stellar.
- **Anchor:** Area Zero Underdepths (Paldea); The Indigo Disk.
- **Signature:** Tera Shift; Tera Shell; Teraform Zero; Tera Starstorm; Stellar Form; no held item; Terastal is out of scope for this game and needs re-skinning.
- **Relations:** Tied to Terastal and Area Zero; possibly tied to the Paradox duo's time machine (the machine used its energy); no group; loosely a legendary 'last of its kind'.
- **Hooks:** (1) A crystal chasm beneath the continent; a lone turtle sleeps at its heart and the player's only guide is a disputed book. (2) A scholar's expedition to prove a 'fictional' Pokémon exists; survive the crystal ecosystem and its guardians. (3) The player must decide whether to harness its crystal power to heal the continent or let it sleep.
- **Flag:** LEGENDARY but its core role is the Terastal gimmick (out of scope); possibly a single last individual ('Lonesome George' motif); gender oddity (only male obtainable).
- Source: [Terapagos (Pokémon)](https://bulbapedia.bulbagarden.net/wiki/Terapagos_(Pok%C3%A9mon)); [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) §Generation IX

## Classification, ambiguity, and thin-lore flags

**Classification choices (all consistent with Bulbapedia, 2026-12-18):**

- **Count:** 71 Legendary species. The Galarian birds are Legendary **forms** (3 extra entries) and should be decided separately for one-per-save and forms handling. The category page's 75 pages = 71 species + 4 meta pages.
- **Koraidon and Miraidon:** Legendary Paradox Pokémon (their article calls them "Legendary Paradox Pokémon"). Other Paradox Pokémon (Walking Wake, Iron Leaves, etc.) are not Legendary. Koraidon/Miraidon have two individuals each in lore and a time-machine origin; one-per-save should apply to the species/quest line, not to their population.
- **Necrozma:** related to Ultra Beasts and sometimes debated, but listed as Legendary and associated with the Light trio; it is not usually considered an Ultra Beast itself. Ultra Beasts themselves (Nihilego, Buzzwole, etc.) are **not** Legendary and should be excluded from the 71.
- **Terapagos, Ogerpon, the Treasures of Ruin, the Loyal Three:** all count as Legendary species in Gen IX. Ogerpon and Terapagos are each tied to an out-of-scope battle gimmick (Terastal); see their entries for re-skin guidance. The Loyal Three are Legendary antagonists whose in-game "hero" myth is deliberately false.
- **Artificial and evolving Legendaries:** Type: Null → Silvally and Kubfu → Urshifu are Legendary species that evolve; Cosmog → Cosmoem → Solgaleo/Lunala are a Legendary evolutionary line; Type: Null, Silvally, and Kubfu are explicitly artificial or DLC-created and not creator-gods. Each of these has multiple known individuals.
- **"Special Pokémon":** a separate official subcategory of Legendary Pokémon restricted in tournaments/battle facilities, mostly game mascots (see the Special Pokémon page). It is useful as a "restricted/boss-tier" tag but is not a separate lore class.
- **Terminology trap:** Dialga and Palkia are called "mythical Pokémon" (lowercase, Japanese *Shinwa no Pokemon*) in the Sinnoh games — a different term from **Mythical** Pokémon, and they remain Legendary. The Pokémon of myth are not Mythicals.

**Event/version gating to be aware of when adapting encounters:**

- Latias/Latios: the non-roaming member is event-gated in several games (Eon Ticket → Southern Island; Enigma Stone → Pewter City).
- Lugia/Ho-Oh: Navel Rock (Gen III) is event-only; in Gold/Silver they are version mascots but not version-exclusive in the same way.
- Regigigas: requires the giant trio (all five giants in more recent games); in Gen IV it effectively required Pal Park or events.
- Heatran's Magma Stone, Cresselia's Lunar Feather, the Sun/Moon Flutes, the DNA Splicers, Reveal Glass, Reins of Unity, Scrolls, masks, Rusted Sword/Shield, and Orbs/Crystals are key items or triggers worth turning into quest artifacts on the new continent.
- None of the 71 is a former Mythical that needs reclassification. The "formerly event-only" concern applies mainly to Mythicals (ticket 07); among Legendaries the sharpest cases are the Eon duo's second member and the Gen III event islands.

**Thin-lore shortlist (give these the most original quest scaffolding):** Heatran, Cresselia, Regieleki, Regidrago, Glastrier, Spectrier, Kubfu, Urshifu, Type: Null, Silvally, Cosmog, Cosmoem, the four Treasures of Ruin (group lore is richer than individual entries), and the Loyal Three (their individual lore is a deliberate falsehood). The trio/duo members (Regis, Swords of Justice, Forces of Nature, Tapus, lake guardians) have strong group myths but thinner individual profiles — write their quests around the group role and the shared shrine system. The richest single-species material sits with the creation/light/aura/hero/calyrex/ogerpon/terapagos entries.

## Strongest candidates for larger multi-chapter arcs

These are the Legendaries whose canon supplies a *region-scale* problem, a cast of factions, artifacts, and a natural escalation across chapters — the best anchors for the game's optional main-quest spine (all on the new continent, using region-inspired biomes rather than recreating existing maps):

1. **The Blinding One / Light trio (Necrozma, Solgaleo, Lunala, Cosmog, the Tapus).** The richest arc material: a theft of light, Z-Crystal fragments as a collectible economy, the Ultra Recon Squad analogue, Cosmog as a fragile heir, and a clear three-stage structure (steal → pursue → restore/choose). Re-skin its light/crystal energy because Z-Moves are out of scope; keep the "light was taken, and the taker is hurting" moral.
2. **The Darkest Day / Legendary heroes (Eternatus, Zacian, Zamazenta, with Kubfu/Urshifu as champion-ascension).** A kaiju-scale catastrophe, two sibling/rival heroes, two human heirs whose claim to the crown is disputed, a sword and shield, and a fall-and-redemption structure. Eternatus's Dynamax source must be re-skinned, but the "energy harvest destabilises the continent" plot is ready-made.
3. **Tao trio (Reshiram, Zekrom, Kyurem).** A single dragon split by truth vs. ideals, two clans, a sealed hero, and an empty shell waiting for a hero. Excellent multi-chapter structure: truth trial → ideals trial → the empty dragon's choice (restore or free). The two conflicting Kyurem origins (alien meteor vs. leftover shell) can be an in-world scholarly dispute.
4. **Pokémon of myth + lake guardians (Dialga, Palkia, Giratina, Uxie, Mesprit, Azelf).** A space-time rift arc, two clans who each think they worship the same god, a banished third, and three lake trials that grant the Red Chain. Giratina's reverse world gives a second map layer and a moral about a grudge. Strong ties to Arceus (Mythical, ticket 07).
5. **Aura trio (Xerneas, Yveltal, Zygarde).** A life/death cycle, a corrupted ecosystem, Zygarde Cells as a region-collection mechanic, and a villain who wants immortality. The 1,000-year tree/cocoon cycle gives the arc a clock. Perfect for a new continent's "balance of nature" spine.
6. **Ogerpon and the Loyal Three / Pecharunt (with the Treasures of Ruin as a parallel "cursed artifacts" arc).** A false-history mystery, four masks, a betrayal, and a legendary whose "evil ogre" reputation is a lie. The treasures add a second four-part artifact hunt with shrines and stakes; both fit an "uncover the truth behind the region's founding myth" structure and are lighter in scope than the cosmic arcs.
7. **Super-ancient Pokémon (Kyogre, Groudon, Rayquaza, with Deoxys/Mega lore avoided).** A weather catastrophe, two rival factions (land vs. sea), a sky dragon as mediator, and a meteor ticking clock. The cleanest "gym-league-side-quest becomes world crisis" arc; Rayquaza's Sky Pillar analogue and the Draconid clan supply culture.
8. **The legendary giants (Regirock, Regice, Registeel, Regieleki, Regidrago, Regigigas).** A puzzle-and-artifact arc built on braille/inscription mechanics, five sealed shrines, and a creator who moved continents. Ideal for puzzle-heavy chapters and a "collect the giant keys" structure; also the most flexible for an original continent's archaeology.
9. **The swords/heroes cluster (Zacian/Zamazenta + Swords of Justice + Keldeo).** A chivalric arc about protecting Pokémon from human conflict, with two human kings' legacy and a marsh-forest war. Good for a chapter-level "defend the wilds" arc; Keldeo is a Mythical, so use it as a supporting quest.
10. **Calyrex, Glastrier, and Spectrier (with Enamorus/Forces of Nature).** A forgotten king, a proud steed, a harvest festival, and a two-branch choice (ice vs. shadow). Best as a mid-length regional chapter that showcases a single biome; the contradictory tundra legend and the "Herald of Spring" give seasonal structure.

**Worth noting for arc design:** the game's one-per-save + storyline rule aligns with Bulbapedia's "most Legendary Pokémon can be obtained only once per save file" (Population page), but the lore implies populations for Cosmog/Cosmoem, Type: Null/Silvally, Kubfu/Urshifu, Koraidon/Miraidon, Terapagos, the birds (herds/multiple in Let's Go), the beasts (a new Entei per volcano), and the Regis (multiple regions). Decide in the save/completion ticket whether the rule is species-level uniqueness (one capture per species per save) or individual-level; the lore supports both, and the quest design should use the "species-level" reading to avoid turning a population into a plot hole.

## Source URL key

All fetch attempts were through `https://r.jina.ai/<url>`; the underlying canonical URLs are below. Species URLs follow `https://bulbapedia.bulbagarden.net/wiki/<Name>_(Pokémon)` (e.g. [Articuno](https://bulbapedia.bulbagarden.net/wiki/Articuno_(Pok%C3%A9mon)), [Type: Null](https://bulbapedia.bulbagarden.net/wiki/Type:_Null_(Pok%C3%A9mon))). Overview, category, group and meta pages cited above:

- [Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Legendary_Pok%C3%A9mon) — overview and per-generation list (retrieved 2026-12-18; page stamp 2026-11-05).
- [Category:Legendary Pokémon](https://bulbapedia.bulbagarden.net/wiki/Category:Legendary_Pok%C3%A9mon) — membership (75 pages; 71 species + 4 meta pages).
- [Population of Legendary and Mythical Pokémon](https://bulbapedia.bulbagarden.net/wiki/Population_of_Legendary_and_Mythical_Pok%C3%A9mon) — one-per-save and population evidence.
- [Terminology of Legendary and Mythical Pokémon](https://bulbapedia.bulbagarden.net/wiki/Terminology_of_Legendary_and_Mythical_Pok%C3%A9mon); [Special Pokémon](https://bulbapedia.bulbagarden.net/wiki/Special_Pok%C3%A9mon); [Myths and legends involving Legendary and Mythical Pokémon](https://bulbapedia.bulbagarden.net/wiki/Myths_and_legends_involving_Legendary_and_Mythical_Pok%C3%A9mon).
- Group pages: [Legendary birds](https://bulbapedia.bulbagarden.net/wiki/Legendary_birds), [Legendary beasts](https://bulbapedia.bulbagarden.net/wiki/Legendary_beasts), [Tower duo](https://bulbapedia.bulbagarden.net/wiki/Tower_duo), [Legendary giants](https://bulbapedia.bulbagarden.net/wiki/Legendary_giants), [Eon duo](https://bulbapedia.bulbagarden.net/wiki/Eon_duo), [Super-ancient Pokémon](https://bulbapedia.bulbagarden.net/wiki/Super-ancient_Pok%C3%A9mon), [Lake guardians](https://bulbapedia.bulbagarden.net/wiki/Lake_guardians), [Pokémon of myth](https://bulbapedia.bulbagarden.net/wiki/Pok%C3%A9mon_of_myth), [Swords of Justice](https://bulbapedia.bulbagarden.net/wiki/Swords_of_Justice), [Forces of nature](https://bulbapedia.bulbagarden.net/wiki/Forces_of_nature), [Tao trio](https://bulbapedia.bulbagarden.net/wiki/Tao_trio), [Aura trio](https://bulbapedia.bulbagarden.net/wiki/Aura_trio), [Beast killer project](https://bulbapedia.bulbagarden.net/wiki/Beast_killer_project), [Guardian deities](https://bulbapedia.bulbagarden.net/wiki/Guardian_deities), [Light trio](https://bulbapedia.bulbagarden.net/wiki/Light_trio), [Legendary heroes](https://bulbapedia.bulbagarden.net/wiki/Legendary_heroes), [Paradox duo](https://bulbapedia.bulbagarden.net/wiki/Paradox_duo), [Treasures of ruin](https://bulbapedia.bulbagarden.net/wiki/Treasures_of_ruin), [Loyal Three](https://bulbapedia.bulbagarden.net/wiki/Loyal_Three).
- Individual species citations are given inline in each entry; the species pages were fetched for all 71 species on 2026-12-18.

**Raw evidence:** the fetched page text is kept alongside this dossier in `research/_sources/` (`legendary-page.txt`, `cat-jina.txt`, `species-*.txt` for all 71, `group-*.txt` for the 25 group/meta pages) so any claim above can be re-checked against the captured source.

**Not used / not relied on:** fan wikis other than Bulbapedia; anime/manga-only plot points are used only when the species page or group page states them as part of the account (e.g. Shadow Lugia, Sight Sharing, The Power of One, The Light of Alola), and are labelled as media-specific where relevant. Quest hooks are the author's designs and carry no citation.


---
*End of dossier. 71 Legendary species + 3 Galarian regional forms; 71 entries. Built from Bulbapedia pages fetched 2026-12-18; all factual claims trace to the cited pages above, and all quest hooks are original design proposals.*
