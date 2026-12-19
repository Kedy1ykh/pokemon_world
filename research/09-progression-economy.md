# 09 — Progression, catching, and battle economy

**Ticket:** [Progression, catching, and battle economy](https://github.com/Kedy1ykh/pokemon_world/issues/20) · **Status:** resolved 2026-12-19
**Artifacts:** [evolution methods](09-evolution-methods.csv) · [wild levels](09-wild-levels.csv) · [move coverage](09-moves.csv) · [TMs](09-tms.csv) · [balls](09-balls.csv) · [items and prices](09-items.csv) · [validator](09-progression-economy-validate.py)

This note records the progression, catching, and battle-economy decisions accepted in #20 and the machine-checkable tables that carry the detail. It is a design artifact, not implementation. The locked battle contract is [Battle ruleset and move/ability coverage](https://github.com/Kedy1ykh/pokemon_world/issues/15); the world, habitat, and form decisions it builds on are [Open-world exploration, traversal, and soft gating](https://github.com/Kedy1ykh/pokemon_world/issues/12), [Continent geography, biomes, and region-inspired zones](https://github.com/Kedy1ykh/pokemon_world/issues/14), [Legendary and Mythical quest framework](https://github.com/Kedy1ykh/pokemon_world/issues/17), [Alternate forms: acquisition, battle behavior, and Pokédex treatment](https://github.com/Kedy1ykh/pokemon_world/issues/18), and [Habitat and acquisition design for all species](https://github.com/Kedy1ykh/pokemon_world/issues/19).

## 1. Headline decisions

- **Leveling.** Canonical species growth rates from the frozen PokeAPI data (255 slow, 399 medium-fast, 67 fast, 261 medium-slow, 29 erratic, 14 fluctuating), the Gen IX EXP formula, an always-on Exp. Share giving battle participants 100% and other conscious party members 50%, EXP from catches, and a hard level cap of 100. No badge-based obedience cap: any Pokémon obeys at any level; badges gate only League entry ([Continent geography, biomes, and region-inspired zones](https://github.com/Kedy1ykh/pokemon_world/issues/14)).
- **Defeat and retreat.** A lost battle returns the player to the last healing point, fully restores the party for free, and costs no money or items. Ordinary wild fleeing leaves the player in the overworld; a Legendary-site defeat or flee uses the retryable retreat in [Open-world exploration, traversal, and soft gating](https://github.com/Kedy1ykh/pokemon_world/issues/12). Run stays free.
- **Healing, field use, storage.** Healing points are free and restore HP, PP, status, and fainted party members; resting advances the time phase ([Habitat and acquisition design for all species](https://github.com/Kedy1ykh/pokemon_world/issues/19)). Standard medicine works from the bag outside battle as well as in battle. Storage is unlimited, and party/box management and held-item changes are available from the menu anywhere outside battle, with healing points offering the same; no PC fees.
- **Catching.** The Gen IX catch formula from #15 is unchanged. The ball roster is the 23 modern non-event balls in `09-balls.csv`, with Gen IX catch modifiers and the Gen IX Ultra Beast rule; the Master Ball is one per save and never sold. The full ball roster, modifiers, prices, and sources are in `09-balls.csv`.
- **Economy.** One currency, Poké Dollars (₽). Canonical mainline buy prices where a usable canonical price exists, plus the authored anchors below; sell at 50% of buy price. Money comes from trainer battles, authored pickups, quest rewards, and selling; no wagers, no Battle Points, no crafting, no auctions, no haggling. Rare Candy is not sold.
- **Shops.** Four tiers keyed to the settlement's zone band, restocking forever, with no badge or story gate. Harborline's city bonus and the Cloudspire Observatory research shop carry the specialty stock. The exact item-by-item tier, vendor, and source is in `09-items.csv`.
- **Moves.** TMs are reusable and cost 3,000₽ each. The TM catalogue is the **277** in-scope machine moves; all are purchasable from T2 shops, with optional early authored pickups. A free, unlimited Move Reminder at every healing point teaches every move with any non-machine flag in the current form's canonical learnset. Moves can be forgotten freely from the summary outside battle. No separate Move Tutor service.
- **Abilities and natures.** All legal ability and nature outcomes remain reachable without breeding. Wild and starter instances roll only non-hidden abilities; Ability Capsule switches among non-hidden abilities, Ability Patch switches to/from the hidden ability, and the canonical **21** mints change natures. All three are unlimited at the Cloudspire Observatory research shop for Poké Dollars; no Battle Points. The four other neutral natures (Hardy, Docile, Bashful, Quirky) have no mint and come only from rolls.
- **Held items.** Every standard in-battle held item is in scope; the implemented set is **204** items and **198** are obtainable. The difference is six Power items implemented for their battle Speed effect but excluded from acquisition by Q24 as EV items. Full details and the exact exclusions are in §5.
- **Evolution.** 522 evolution outcomes: 484 species evolution routes (478 non-Legendary/Mythical evolved species plus six Legendary/Mythical evolution routes), 29 evolved regional forms, and 9 persistent evolution-outcome forms. Canonical methods are preserved where portable; every non-portable or excluded trigger has an explicit offline Troth equivalent; all trade paths are replaced. The full 522-row table is `09-evolution-methods.csv`.
- **Wild levels.** 487 wild entries (453 roots + 34 wild forms) across 833 zone appearances (487 primary + 346 secondary). Each appearance has one fixed level by rarity inside the zone band, with 50/30/15/5 tier weights; exceptions are listed in §7. The full table is `09-wild-levels.csv`.
- **Trainers and bosses.** All optional trainers are visible and interaction-started, and rest at a healing point makes them rematchable at levels inside their zone band. Gym leaders' fixed teams sit at the top of the venue's zone band; the Elite Four and Champion are the fixed 55–70 challenge; Boss AI is the #15 tier; there is no EV/IV and no level scaling. Badges gate only League entry. Team sizes are bounded at gyms 3–5, Elite Four 5, Champion 6. The actual leader types, eligible teams, rival, and ordinary trainer classes are a new child ticket, [Gym, Elite Four, Champion, rival, and ordinary trainer teams](https://github.com/Kedy1ykh/pokemon_world/issues/40) (see §11).

## 2. Counts at a glance

| Area | Count | Where |
|---|---:|---|
| Wild entries | 487 (453 species roots + 26 regional wild forms + 8 persistent wild forms) | `09-wild-levels.csv` |
| Wild zone appearances | 833 (487 primary + 346 secondary) | `09-wild-levels.csv` |
| Evolution outcomes | 522 (484 species + 29 regional forms + 9 persistent forms) | `09-evolution-methods.csv` |
| Evolution items | 46 (45 chosen offline items + Everstone) | `09-items.csv` |
| Balls | 23 | `09-balls.csv`, `09-items.csv` |
| TMs | 277 machine moves | `09-tms.csv` |
| Implemented move coverage | 778 (773 from #15 + 5 admitted form moves) | `09-moves.csv` |
| Move Reminder coverage | 766 moves (every move with a non-machine flag) | `09-moves.csv` |
| Machine-only moves | 12 (TM is the only route) | `09-moves.csv` |
| Held items | 204 implemented; 198 obtainable | `09-items.csv` |
| Mints | 21 | `09-items.csv` |
| Item/price rows | 600 | `09-items.csv` |

**Coverage extension (Q26).** Building the form tables exposed two gaps between #15's counts and the forms admitted by [Alternate forms: acquisition, battle behavior, and Pokédex treatment](https://github.com/Kedy1ykh/pokemon_world/issues/18). The user admitted both:

1. **Five form-specific moves** outside #15's 773-move count: Behemoth Blade (Zacian Crowned), Behemoth Bash (Zamazenta Crowned), Blood Moon (Ursaluna Bloodmoon), Mirror Shot (Wormadam Trash Cloak), and Surging Strikes (Urshifu Rapid Strike). They are in the admitted forms' canonical learnsets, so the effective implemented move coverage is **778**. All five are non-machine and the Move Reminder teaches them.
2. **Twenty-nine Past-marked held items** needed by in-scope species: 17 Silvally memories, 4 Genesect drives, and 8 species items (Thick Club, Metal Powder, Quick Powder, Lucky Punch, Stick, Leek, Deep Sea Tooth, Deep Sea Scale). They are admitted; the implemented held-item set is 204.

The 295 machine moves in the frozen Showdown dump include **18** machine moves that appear only on out-of-scope forms or totems. They are not TMs here. Fifteen of those 18 are still implemented via in-scope non-machine flags and are taught by the Move Reminder; three (Embargo, Secret Power, Sky Drop) are not implemented at all on this map.

## 3. Leveling, EXP, and the level curve

- **Growth rates:** species-specific, canonical from the frozen PokeAPI snapshot. Do not unify or replace them.
- **EXP formula:** Gen IX. EXP Share is always on: participants get 100%, other conscious party members get 50%; fainted members get none. Catching awards EXP. The cap is level 100.
- **Obedience:** no badge-based obedience cap. Badges gate only League entry.
- **Anti-grind:** all visible trainers are optional and interaction-started. Resting at a healing point makes optional trainers rematchable at levels inside their zone band. No level scaling and no forced repeat battles. A normal party following the authored content should reach each zone's band, the 55–70 League, and the 70–100 dex-completion range without dedicated grinding. The level curve is the zone-band table below; it is a calibration target, not a lock.

| Zone / target | Band | Expected entry → exit |
|---|---|---:|
| Hearthplain | 5–10 | 5 → 10 |
| Glimmerwood | 8–14 | 8 → 14 |
| Mirewood Basin | 8–14 | 8 → 14 |
| Harborline | 12–18 | 12 → 18 |
| Cinderworks | 15–22 | 15 → 22 |
| Sunscar Badlands | 18–26 | 18 → 26 |
| Cinder Caldera | 20–28 | 20 → 28 |
| Canopy Reach | 24–32 | 24 → 32 |
| Frostveil Highlands | 28–36 | 28 → 36 |
| Wayfarer Ruins | 34–44 | 34 → 44 |
| Tideglass Archipelago | 36–46 | 36 → 46 |
| Spireward Range | 40–50 | 40 → 50 |
| Skyreach Spires | 48–58 | 48 → 58 |
| Deepreach | 52–64 | 52 → 64 |
| The Seam | 60–70 | 60 → 70 |
| The League | 55–70 | 55 → 70 |
| Dex completion | 70–100 | 70 → 100 |

Gym leaders' teams sit at the top of the venue's band: Hearthplain 10, Glimmerwood 14, Cinderworks 22, Cinder Caldera 28, Sunscar 26, Frostveil 36, Harborline 18, Skyreach 58. The eight gyms are challengeable in any order. The Elite Four and Champion are fixed at 55–70. All trainer and boss battles are optional until started, and rest enables rematches.

## 4. Catching and the ball roster

The catch formula is the Gen IX formula in #15 (species catch rate, HP factor, ball modifier, status modifier, three shake checks, critical capture, no pity). The roster is the 23 modern non-event balls; Cherish, Park, Safari, Sport, Strange, and the Legends: Arceus balls are excluded. The detailed modifiers, including the Gen IX Ultra Beast rule (every ball except Beast Ball and Master Ball has a 0.1× catch modifier on Ultra Beasts), are in `09-balls.csv`. The post-catch effects of Heal, Friend, and Luxury Balls are excluded with out-of-battle item effects (Q24); their catch modifiers are 1×.

- **Master Ball:** one per save, never sold, fixed pickup in the sealed chamber of **the Tombs in Wayfarer Ruins** (band 34–44), independent of main quest, side quests, badges, dex count, and Legendary state.
- **Beast Ball:** 5× on Ultra Beasts, 0.1× otherwise; it is the only ball besides Master Ball without the Ultra Beast 0.1× penalty.
- **Apricorn balls:** seven, sold by the Harborline Ball Artisan at 1,000₽ each. Dream Ball is 3,000₽ at the Harborline Ball Artisan and at T3 general shops; Beast Ball is 5,000₽ at T4.
- **Water-dependent balls:** Dive Ball is 3.5× on water encounters (swim/surf/dive/underwater); Lure Ball is 4× on a Pokémon on or in water (Gen IX). There is no separate fishing minigame; these conditions use the existing water-encounter situations.
- **Time/cave-dependent balls:** Dusk Ball is 3× in a cave/underground habitat or at night (dusk or night).

## 5. Economy, items, and shops

### 5.1 Currency and money

- One currency: Poké Dollars (₽). No Battle Points, no secondary currencies, no auctions, no crafting, no haggling, no wagers.
- Trainer battles award **50₽ × the highest level on the trainer's team**, doubled for gym leaders, Elite Four, Champion, and rival battles. Wild battles award no money. Rematches award the same amount. Quest rewards may add money at the quest's discretion.
- Selling returns 50% of buy price. Key, quest, and form-change items are not sellable. Master Ball and Rare Candy are never sold.

### 5.2 Authored price anchors

The item table starts from the canonical PokeAPI cost where a usable Poké Dollar price exists and overrides these anchors (all in ₽):

| Item group | Authored price |
|---|---:|
| TMs (all 277) | 3,000 |
| Apricorn balls (Fast, Friend, Heavy, Level, Love, Lure, Moon) | 1,000 each |
| Dream Ball | 3,000 |
| Beast Ball | 5,000 |
| Ability Capsule | 10,000 |
| Ability Patch | 30,000 |
| Each of the 21 mints | 20,000 |
| Linking Cord | 8,000 |
| Black Augurite / Peat Block / Metal Alloy | 3,000 each |
| Type-override group (Arceus plates, Silvally memories, Genesect drives, species orbs) | 10,000 each |
| Booster Energy | 10,000 |

The type-override group is 44 items (19 plates, 17 memories, 4 drives, and four species orbs: Adamant Orb, Lustrous Orb, Griseous Orb, Soul Dew). It uses the 10,000₽ group price even where PokeAPI lists a lower cost. Booster Energy is 10,000₽ and sits at T4. The other positive PokeAPI costs are used directly (for example, Potions 200₽, Great Balls 600₽, Ability Shield 20,000₽, and Clear Amulet 30,000₽).

Punching Glove is 15,000₽ and sits at T4 with Ability Shield, Clear Amulet, Mirror Herb, Covert Cloak, Loaded Dice, and Booster Energy. The exact per-item tier, vendor, tier, source, and buy/sell prices are in `09-items.csv`.

### 5.3 Shop tiers

| Tier | Settlements / zones |
|---|---|
| T1 | Hearthplain, Glimmerwood, Mirewood Basin |
| T2 | Harborline, Cinderworks, Sunscar Badlands, Cinder Caldera |
| T3 | Canopy Reach, Frostveil Highlands, Wayfarer Ruins, Tideglass Archipelago |
| T4 | Spireward Range, Skyreach Spires, Deepreach, The Seam, The League |

The Seam has no shop; Deepreach stocks for it. T1 sells Poké/Great Balls, basic medicine, and the cheap battle-use items (X-items, Dire Hit, Guard Spec). T2 adds Ultra Ball, the ten standard specialty balls (Net, Dive, Nest, Repeat, Timer, Luxury, Premier, Dusk, Heal, Quick), all 277 TMs, common evolution items, berries, gems, type-boosters, and the standard held items costing under 10,000₽. T3 adds Dream Ball, the Linking Cord and the three zero-cost evolution items, and the 10,000–19,999₽ battle items. T4 adds Beast Ball, the 20,000₽+ battle items, and the named T4 held items. Harborline's city bonus is the Ball Artisan (Apricorn balls and Dream Ball) alongside T2 stock. Cloudspire Observatory's research shop sells Ability Capsule, Ability Patch, and all 21 mints; it is accessible without badges. Every shop restocks; there is no finite shop stock and no badge or story gate.

### 5.4 Held items, EX/IV exclusions, and quest items

The implemented in-battle held-item set is **204**:

- **170** standard Showdown items with in-battle hooks, minus the 6 EV berries (Grepa, Hondew, Kelpsy, Pomeg, Qualot, Tamato), whose only effect is EV reduction and which are not battle items;
- **11** standard held items handled by engine rules rather than data hooks: Binding Band, Blunder Policy, Damp Rock, Grip Claw, Heat Rock, Heavy-Duty Boots, Icy Rock, Light Clay, Protective Pads, Smooth Rock, and Terrain Extender;
- **29** admitted Past items: the 17 Silvally memories, 4 Genesect drives, and 8 species items (Thick Club, Metal Powder, Quick Powder, Lucky Punch, Stick, Leek, Deep Sea Tooth, Deep Sea Scale).

**198** of the 204 are obtainable. The six Power items (Power Anklet, Power Band, Power Belt, Power Bracer, Power Lens, Power Weight) are implemented for their battle Speed effect but excluded from acquisition by Q24 as EV items. They have no acquisition route.

Other obtainable-set exclusions (all recorded in `09-items.csv` or explicitly out of scope):

- out-of-battle/field effects: Repels, Escape Rope/Dig, Amulet Coin, Lucky Egg, Soothe Bell, Cleanse Tag, the Exp Share item, PP Ups, vitamins, feathers, Bottle Caps, EV berries, EV-training Power items, and other out-of-battle/EV/IV items;
- breeding/egg items, loot/vendor trash, nonstandard curatives (Sacred Ash, Moomoo Milk, Sweet Heart, Lava Cookie, Old Gateau, Casteliacone, and similar), and nonstandard drinks;
- Chipped Pot and Masterpiece Teacup (excluded antique/masterpiece forms) and the six non-default Sweet flavors (only Strawberry Sweet is the Alcremie evolution item);
- Mega Stones, Z-Crystals, Dynamax Crystals, Tera Shards, and other gimmick items;
- Past held items not admitted (for example Berserk Gene, Pink Bow, Polkadot Bow, Macho Brace, old Gen II berries);
- CAP/Future/Unobtainable items, the excluded ball families, and all post-Gen-IX/CAP content.

The exceptions that are in scope are the evolution-control **Everstone** (3,000₽ at T2; suppresses evolution, not consumed) and the **form-change actions/items** admitted by #18/#19 (Rotom Catalog, Oricorio Nectar, Reveal Glass, Meteorite, Adamant Crystal, Lustrous Globe, Griseous Core, Gracidea, Prison Bottle, Zygarde Cube, and the three Ogerpon masks). The six held form-change items and the seven key form-change items are listed in `09-items.csv`; they are not sold. Legendary/Mythical form-change items remain species-quest rewards ([Legendary and Mythical quest framework](https://github.com/Kedy1ykh/pokemon_world/issues/17)); Rotom Catalog and Oricorio Nectar are fixed world items in Cinderworks and Hearthplain's flower meadow respectively (#19).

## 6. Moves, TMs, and the Move Reminder

- **Implemented move coverage:** 778 moves. This is #15's 773 plus the five admitted form-specific moves (Behemoth Blade, Behemoth Bash, Blood Moon, Mirror Shot, Surging Strikes). `09-moves.csv` carries every move, its method flags, whether it is a TM, whether the Move Reminder covers it, and the notes for special cases.
- **TM catalogue:** 277 moves, every move with a machine flag in an in-scope canonical learnset. All 277 are reusable TMs priced at 3,000₽, sold at T2+ shops, and restocked forever. A subset may also appear as early authored world pickups or quest rewards; the placement is #28/content work and is never the only route.
- **Machine-only moves:** 12 moves have only the M flag and are TM-only: Alluring Voice, Blast Burn, Chilling Water, Frenzy Plant, Hard Press, Hydro Cannon, Pounce, Psychic Noise, Supercell Slam, Temper Flare, Trailblaze, and Upper Hand.
- **Move Reminder:** free, unlimited, at every healing point. It teaches every move in the current form's canonical learnset that has at least one non-machine flag (level-up, egg, tutor, reminder, or legacy Virtual Console). That is 766 of the 778 moves. Moves with both a machine and a non-machine flag are available from both the TM and the reminder. There is no separate Move Tutor service.
- **Egg-only routes:** no breeding and no eggs. Egg-only moves are routed through the Move Reminder because the reminder accepts any non-machine flag.
- **Legacy Virtual Console moves:** the ten moves whose only flag is V (Bone Club, Bubble, Constrict, Flash, Karate Chop, Meditate, Psywave, Razor Wind, Spike Cannon, Twineedle) are taught by the Move Reminder.
- **Admitted form moves:** the five form-specific moves are non-machine and are taught by the Move Reminder in the relevant form.
- **Out-of-scope machine moves:** the 18 machine moves that appear only on out-of-scope forms/totems are not TMs. Fifteen of them are implemented through in-scope non-machine flags and are taught by the Move Reminder; Embargo, Secret Power, and Sky Drop are not implemented on this map.
- **Forgetting moves:** free from the summary menu outside battle, unlimited.
- **Level 100:** a Pokémon whose level-up evolution condition is met can still evolve from an **Evolve** action in the summary, so the cap never strands an evolution. (A #26 UI handoff.)
- **Per-form availability:** the TM list and Move Reminder use the current form's canonical learnset (#18). Moves learned before a form change persist; new moves are checked against the current form's learnset.

## 7. Abilities, natures, and healing

- **Ability/nature outcomes:** all legal outcomes remain reachable without breeding. Wild and starter instances roll only non-hidden abilities (a species with no non-hidden ability rolls its hidden one). **Ability Capsule** (10,000₽) switches among non-hidden abilities; **Ability Patch** (30,000₽) switches to/from the hidden ability; **the 21 mints** (20,000₽ each) change nature. All are unlimited at the Cloudspire Observatory research shop; no Battle Points.
- **Neutral natures:** the canonical mints cover the 20 non-neutral natures plus Serious. Hardy, Docile, Bashful, and Quirky have no mint and come only from rolls. No Troth neutral mints are added.
- **Healing points:** free full restoration of HP, PP, status, and fainted members; resting advances the time phase. Field medicine works; no money or item loss on whiteout.
- **Friendship:** every acquired Pokémon starts at 70. Gains are +10 per level gained by that Pokémon and +5 per battle the conscious party wins; no gains from walking or item spam, and no losses from fainting. The canonical thresholds (17 links at 160, 3 at 220) apply. Friendship is a data-model and summary value (#24/#26); Soothe Bell is excluded.

## 8. Evolution

### 8.1 Coverage and method

`09-evolution-methods.csv` has 522 rows: 484 species outcomes, 29 regional-form outcomes, and 9 persistent-form outcomes. The 484 species outcomes are the 478 non-Legendary/Mythical evolved species in #19 plus the six Legendary/Mythical evolution routes: Silvally (Type: Null, friendship 160), Cosmoem (Cosmog, level 43), Solgaleo and Lunala (Cosmoem, level 53; player chooses), Urshifu (Kubfu, Scroll of Darkness or Scroll of Waters), and Melmetal (Meltan, Meltan Candy). The six evolution routes fill the species' unique slot only if it is free (#17); evolving into an already-owned Legendary/Mythical is refused.

The general rules:

- Canonical level/item/time/move conditions are preserved where they work offline. Trade evolutions are gone: plain trade uses the Linking Cord, trade-with-item uses the canonical held item directly on the Pokémon, and the Karrablast/Shelmet trade-for pair uses a Linking Cord while the counterpart is in the party. Location-based evolutions use the use-item alternative where the data has one (Thunder Stone, Ice Stone, Leaf Stone) or an explicit Troth site.
- Every evolution prompt is cancelable; a cancelled evolution consumes nothing and can be re-offered. Item/method evolutions add no level requirement. An Everstone suppresses evolution. Evolution into an owned Legendary/Mythical is refused.
- Time windows: “day” means dawn or day; “night” means dusk or night; only Lycanroc-Dusk requires dusk itself. Weather conditions are the zone's deterministic cycle (#19).
- Cosmetic-form evolutions (Maushold family size, Dudunsparce segments, Vivillon patterns, Alcremie decorations, Polteageist/Card forms, Sinistcha forms, Gastrodon/Sawsbuck/Floette/Florges colors, and the like) use the default form; their cosmetic alternatives are excluded ([Alternate forms: acquisition, battle behavior, and Pokédex treatment](https://github.com/Kedy1ykh/pokemon_world/issues/18)).
- Gender-keyed attributes (Meowstic, Oinkologne, Basculegion) are automatic; the evolution does not require a gender choice. Actual gender-gated evolutions (Burmy/Wormadam, Combee/Vespiquen, Salandit/Salazzle, Snorunt/Froslass, Kirlia/Gallade, etc.) keep their gender conditions.

### 8.2 Special offline replacements

The full table is in `09-evolution-methods.csv`; the non-obvious replacements are:

| Outcome | Condition |
|---|---|
| Hydrapple (Dipplin) | level up knowing **Dragon Pulse** (replaces excluded Dragon Cheer) |
| Malamar (Inkay) | level up knowing **Topsy-Turvy** (replaces the upside-down console) |
| Annihilape (Primeape) | level up knowing **Rage Fist** (not 20 uses) |
| Wyrdeer (Stantler) | level up knowing **Psyshield Bash** (not 20 agile uses; egg-only move supplied by the Move Reminder) |
| Overqwil (Hisuian Qwilfish) | level up knowing **Barb Barrage** |
| Basculegion (White-Striped Basculin) | after **294 recoil damage**, level up; gender sets the attribute; the counter is shown in the summary (#26) |
| Milotic (Feebas) | use the **Prism Scale** (not Beauty) |
| Magnezone / Probopass / Vikavolt | use a **Thunder Stone** (not locations) |
| Crabominable | use an **Ice Stone** |
| Leafeon / Glaceon | use a **Leaf Stone / Ice Stone** (not special rocks) |
| Sylveon (Eevee) | friendship ≥ 160 while knowing a Fairy-type move (not affection) |
| Pawmot / Brambleghast / Rabsca | level up after **1,000 steps with the Pokémon in the party** (no Let's Go/following mode required) |
| Runerigus (Galarian Yamask) | take a single hit of at least **49 damage at the Written Stair** in Wayfarer Ruins, then level up |
| Ursaluna (Ursaring) | use a **Peat Block** at night at the **Lunar/Solar Observatory** in Wayfarer Ruins during lunar weather |
| Wormadam (Burmy) | female Burmy at level 20; the player chooses **Plant, Sandy, or Trash** cloak; the outcome is permanent |
| Gourgeist (Pumpkaboo) | use a **Linking Cord**; Pumpkaboo's size is preserved (this covers the Small/Large/Super form outcomes) |
| Alcremie (Milcery) | use a **Strawberry Sweet** (default form; the other six Sweet flavors and decorations are excluded) |
| Nincada → Ninjask / Shedinja | level 20; Shedinja also joins if a party slot is free and a Poké Ball is in the bag (the ball is consumed) |
| Escavalier / Accelgor | use a **Linking Cord** while Shelmet / Karrablast is in the party |
| Solgaleo / Lunala | level 53; the player chooses at the prompt; both unique quest slots remain independently available |
| Urshifu | use the **Scroll of Darkness** or **Scroll of Waters**; only one exists per save (Generation VIII quest), so the other style is unavailable on that save |
| Melmetal | use the **Meltan Candy** quest item (Generation VII quest); fills Melmetal's unique slot only if free |
| Gholdengo | use **999 Gimmighoul Coins**; a Gimmighoul Chest yields 100 coins on defeat/capture and respawns under #19's normal respawn rule, so the loop is bounded at 10 chests; coins are not sold |
| Tyrogue → Hitmonlee / Hitmonchan / Hitmontop | Attack > Defense / Attack < Defense / equal at level 20 |
| Toxtricity | level 30; nature sets Amped or Low Key; mints can target a nature |
| Rockruff → Lycanroc | level 25; Midday during day, Midnight during night, Dusk during dusk for Own Tempo |

### 8.3 The 12 non-regional-pre-evolution regional forms

These 12 forms keep their canonical item/time/move condition but require it in the form's Troth-analogue zone; the default form keeps its condition anywhere else. All 29 evolved regional forms have an offline route.

| Form | Pre-evolution | Condition + zone |
|---|---|---|
| Alolan Raichu | Pikachu | Thunder Stone in **Tideglass Archipelago** |
| Alolan Exeggutor | Exeggcute | Leaf Stone in **Tideglass Archipelago** |
| Alolan Marowak | Cubone | level 28 at night in **Tideglass Archipelago** |
| Galarian Weezing | Koffing | level 35 in **Cinderworks** |
| Galarian Mr. Mime | Mime Jr. | level up knowing Mimic in **Frostveil Highlands** |
| Hisuian Typhlosion | Quilava | level 36 in **Cinder Caldera** |
| Hisuian Samurott | Dewott | level 36 in **Mirewood Basin** |
| Hisuian Lilligant | Petilil | Sun Stone in **Sunscar Badlands** |
| Hisuian Braviary | Rufflet | level 54 in **Spireward Range** |
| Hisuian Sliggoo | Goomy | level 40 in **Mirewood Basin** |
| Hisuian Decidueye | Dartrix | level 36 in **Glimmerwood** |
| Hisuian Avalugg | Bergmite | level 37 in **Frostveil Highlands** |

The other 17 evolved regional forms come from regional pre-evolutions and use their canonical methods without a Troth-zone condition. The three Galarian Legendary birds are per-save quest form choices, not evolution outcomes (#19).

## 9. Wild levels, spawn weights, and encounters

Every wild entry with a primary zone and rarity in `08-habitat-acquisition.csv` has one fixed level per zone appearance inside the zone band. The rule is deterministic:

- **common** = band low
- **uncommon** = band low + 2
- **rare** = band high − 1
- **very rare** = band high

Secondary ranges use the same rule in their own (never lower) band. No random level variance. The 487 primary entries are 453 species roots plus 34 wild forms (26 regional and 8 persistent); the 346 secondary appearances bring the table to 833 rows. Each appearance carries its habitat, zone, band, level, time/weather condition, and rarity tier; secondary rows repeat the primary species' condition.

Each zone's rarity tier shares are exactly 50/30/15/5, and species/forms within a tier are equally weighted: `spawn_weight` = tier share ÷ the number of wild entries of that tier in that zone. That count includes both primary and secondary appearances in the zone. The visible-spawn ranges remain #19's (common 4–8, uncommon 2–4, rare 1–2, very rare 1). The full per-zone split is in `09-wild-levels.csv`.

**Exceptions:**

- Ursaluna Bloodmoon stays at **level 40** at the Bloodmoon Fen in Mirewood Basin, outside its zone band (a fixed repeatable apex, not one-per-save).
- The eight Glasshouse exhibits keep their fixed levels from #19: Rhyhorn 22, Tauros 22, Lapras 32, Dondozo 16, Aerodactyl 53, Klawf 45, Eiscue 32, Cryogonal 32.
- Starters start at level 5 (#16).
- Legendary/Mythical unique encounters use the **top level of their lair site's zone band** (The Seam layers → 70); a species acquired via an evolution route uses the evolution method/level. There is no global level floor: a Legendary whose lair is in Hearthplain is level 10, one in Deepreach 64. The per-species quest tickets choose the lair and therefore the level. This keeps #17's “only gates are field-ability access and the fixed level bands.”

## 10. Trainers, bosses, and the new roster ticket

- **Ordinary trainers:** visible, optional, interaction-started; levels inside their zone band; Trainer AI (#15); rematchable after resting at a healing point at the same band; awards 50₽ × highest level on team (doubled for gym leaders, Elite Four, Champion, and rival battles).
- **Gyms:** eight fixed leader teams at the top of the venue's band, challengeable in any order, Boss AI, flat stats, held items allowed. Team size 3–5. Badges gate League entry only.
- **Elite Four and Champion:** fixed 55–70 challenge; five Pokémon per Elite Four member, six for the Champion; Boss AI; flat stats; held items allowed.
- **Rival:** the friendly peer's teams and progression are part of the content ticket; the rival battles are doubled under the prize formula.
- **No EV/IV, no level scaling, no mandatory battles.** Every trainer battle is optional until started; only a started quest or boss battle must be finished.

The actual eight leader types, eligible teams and cast identities, the Elite Four and Champion teams, the rival's teams, and the ordinary trainer classes/rosters belong to [Gym, Elite Four, Champion, rival, and ordinary trainer teams](https://github.com/Kedy1ykh/pokemon_world/issues/40), blocked by [Progression, catching, and battle economy](https://github.com/Kedy1ykh/pokemon_world/issues/20) (mechanics) and [Side-quest system and open-world narrative density](https://github.com/Kedy1ykh/pokemon_world/issues/22) (supporting-cast/side-quest structure). The gym types/rosters were originally handed to the battle and progression tickets by #14; #15 closed without them, and #20 settles the mechanical framework here.

## 11. Handoffs and boundaries

- **[Pokémon and battle data model](https://github.com/Kedy1ykh/pokemon_world/issues/24):** encode canonical growth rates, the always-on Exp. Share behavior, level cap 100 and no obedience cap, friendship (start 70; +10 per level; +5 per battle), the 600-row item/price source table (or the subset it needs), the 23 balls and their modifiers, the 277 TMs and their move flags, all 778 implemented moves with method flags including V and the 5 admitted form moves, current-form learnset and Move Reminder availability, the 522 evolution methods and their items/conditions, wild levels/weights, the 4 shop tiers, and the hard per-save limits (one Master Ball, 999 Gimmighoul Coins, one Kubfu Scroll per save, the 94 one-per-save Legendary/Mythical unique slots, the four per-save form alternatives, and the permanent evolution-outcome forms).
- **[Controls, menus, accessibility, and presentation](https://github.com/Kedy1ykh/pokemon_world/issues/26):** the level-100 Evolve action; the recoil counter; friendship display; Move Reminder/forget-move UI; the item bag and shop/shop-tier UI; storage/PC; the Per-form moves and TM use. Soothe Bell and out-of-battle effects are excluded.
- **[Continent layout, route graph, and point-of-interest list](https://github.com/Kedy1ykh/pokemon_world/issues/28):** the sealed chamber of the Tombs (Master Ball); the finite Rare Candy pickups; the optional early TM pickups; the Cloudspire Observatory research shop; the Harborline Ball Artisan; the Gimmighoul Chest loop; the Written Stair and Lunar/Solar Observatory sites.
- **[Battle animation, catch sequence, and feedback](https://github.com/Kedy1ykh/pokemon_world/issues/29):** the 23 ball visuals, the Gen IX Ultra Beast 0.1× feedback, critical capture, and the Master Ball.
- **Generation I–IX quest batches (#31–#39):** the Legendary/Mythical site-band encounter levels; the one Scroll per save for Kubfu; the Meltan Candy item; the Gimmighoul Coin loop; the six evolution routes and the per-save form choices. The shared Legendary/Mythical form-change items remain quest rewards.
- **New child ticket:** [Gym, Elite Four, Champion, rival, and ordinary trainer teams](https://github.com/Kedy1ykh/pokemon_world/issues/40) — the actual gym/Elite Four/Champion/rival/trainer teams and cast, as described in §10.
- **Map:** [Progression, catching, and battle economy](https://github.com/Kedy1ykh/pokemon_world/issues/20) is resolved; this note and the CSVs are the record. The #15 move count is read with the 773→778 extension recorded here.

## 12. Out of scope

Implementation; breeding and eggs; EV/IV training; shiny hunting; Battle Facilities; online trading/PvP; Battle Points; crafting; auctions; Repels/field utilities; out-of-battle item/ability effects except the explicit evolution/form-change items; Mega Evolution, Z-Moves, Dynamax/Gigantamax, Terastallization; doubles; CAP/Future/Unobtainable/non-mainline content; post-Gen-IX content; and the excluded item/move/form cases listed above.

## 13. Sources and verification

- **PokeAPI** frozen CSV snapshot: species, forms, items, item names/costs/categories, moves, move names, abilities, types, growth rates, evolution chains. [PokeAPI](https://pokeapi.co/).
- **Pokémon Showdown** frozen data snapshot (commit `71f3f3178ae50583272f9686a29c6c3a877f3e6f`, 2026-12-16): canonical learnsets, move method flags (L/M/E/T/R/V/S), standard and Past held-item effects. [pokemon-showdown](https://github.com/smogon/pokemon-showdown).
- **Bulbapedia** ball catch-modifier table, Gen IX rules, including the Ultra Beast 0.1× rule: [Poké Ball](https://bulbapedia.bulbagarden.net/wiki/Pok%C3%A9_Ball). Ball art/names are TPC assets; the project's asset stance is unchanged (#10).
- **Exp. Share** split (participants 100%, other party members 50%): [Experience](https://bulbapedia.bulbagarden.net/wiki/Experience#Experience_gain_in_battle).
- The move/item/form coverage and the 18 out-of-scope machine-move difference were checked against the frozen Showdown dump; the committed `09-moves.csv` and `09-items.csv` are the machine-checkable records.

Run:

```bash
python3 research/09-progression-economy-validate.py
```

The validator checks the 487/833 wild levels and weights, the 522 evolution outcomes and their items, the 600-row item/price table and shop tiers, the 23 balls, the 277 TMs, the 778/277/766/12 move coverage, the admitted 5 moves and 29 items, the excluded items, and the 12 regional-form zone mapping. It exits 0 only when every check passes.
