# 08 — Habitat and acquisition completion matrix

**Ticket:** [Habitat and acquisition design for all species](https://github.com/Kedy1ykh/pokemon_world/issues/19) · **Status:** resolved 2026-12-19
**Artifacts:** [matrix CSV](08-habitat-acquisition.csv) · [validator](08-habitat-acquisition-validate.py)

This is the per-entry completion map for the 1,025-species roster and its admitted forms. It records the acquisition rules accepted in the ticket and puts every species and every admitted persistent form on at least one offline route. It is a design artifact, not implementation.

## 1. Headline coverage

| Class | Entries | Route |
|---|---:|---|
| Species | 1,025 | 453 wild roots + 478 evolutions + 94 Legendary/Mythical quests |
| Regional forms | 58 | 26 wild + 29 evolution + 3 quest form choices |
| Persistent non-regional forms | 41 | 24 form-change + 9 evolution outcomes + 8 instance-generation wild forms |
| Battle forms | 19 | Automatic in battle; no separate acquisition and no variant flag |
| **Matrix rows** | **1,143** | 1,025 + 99 persistent forms + 19 battle forms |

The 453 wild roots are **423 ordinary species** distributed across the 14 zones plus **30 in the Seam** (10 Ultra Beast roots and 20 Paradox roots). The 94 Legendary/Mythical species are quest-routed; six of them — Silvally, Cosmoem, Solgaleo, Lunala, Urshifu and Melmetal — also have a real evolution route, which fills the same unique slot and resolves against the owned instance under [Legendary and Mythical quest framework](https://github.com/Kedy1ykh/pokemon_world/issues/17). Manaphy's PokeAPI Phione link is an artifact and was removed.

No ordinary species is gift-only or side-quest-only. Every route is available on every save; there are no version exclusives. All 99 admitted persistent forms have an offline route. Four non-default forms — Galarian Articuno, Galarian Zapdos, Galarian Moltres and Urshifu Rapid Strike — are **per-save choices against their base form**: a save can obtain one or the other, not both. Completion remains 1,025 species; all variant flags remain optional.

## 2. How to read the matrix

- `entry_kind` is `species`, `regional_form`, `persistent_form` or `battle_form`.
- `completion_required` is `true` for the 1,025 species only. `variant_flag` is `true` for the 99 admitted persistent forms only.
- `acquisition_class` is the required route class: `wild_root`, `evolution`, `legendary_quest`, `wild_form`, `evolution_form`, `form_change`, `legendary_form_choice` or `battle_automatic`.
- `primary_zone` and `primary_habitat` locate required wild species and wild forms. Form-change item sites use `site_zone` and `site_habitat`; evolution-only and quest-only forms have no wild zone.
- `secondary_zones` and `secondary_habitats` are optional range extensions for wild roots. They use the primary habitat and condition, never a lower level band, and do not count toward the 25–35 primary quota.
- `rarity`, `level_band`, `time_condition` and `weather_condition` apply to wild entries. `level_band` is the zone band from [Continent geography](https://github.com/Kedy1ykh/pokemon_world/issues/14); exact per-species levels and spawn weights remain with [Progression, catching, and battle economy](https://github.com/Kedy1ykh/pokemon_world/issues/20).
- `site_zone` / `site_habitat` are used for fixed form-change item placements. `special_route` records the ordinary-species form-change items, the Own Tempo Rockruff route, and the Bloodmoon apex.
- `per_save_alternative` and `alternative_to` identify the four per-save form choices.
- `glasshouse_biome` and `glasshouse_level` identify the eight optional Glasshouse exhibits.

## 3. Zone distribution

Primary wild-root counts are in the 25–35 band in every zone. The 14-zone total is 423; The Seam adds 30.

| Zone | Level band | Primary wild roots |
|---|---|---:|
| Hearthplain | 5–10 | 35 |
| Glimmerwood | 8–14 | 30 |
| Mirewood Basin | 8–14 | 29 |
| Harborline | 12–18 | 32 |
| Cinderworks | 15–22 | 30 |
| Sunscar Badlands | 18–26 | 34 |
| Cinder Caldera | 20–28 | 30 |
| Canopy Reach | 24–32 | 32 |
| Frostveil Highlands | 28–36 | 26 |
| Wayfarer Ruins | 34–44 | 30 |
| Tideglass Archipelago | 36–46 | 33 |
| Spireward Range | 40–50 | 29 |
| Skyreach Spires | 48–58 | 26 |
| Deepreach | 52–64 | 27 |
| The Seam | 60–70 | 30 |

The 30 Seam roots are split **Warp = 10 Ultra Beasts, Rift = 20 Paradox species**. The Inverse has no wild roots in this pass; it remains available for the otherworldly unique-quest confrontations. Naganadel is not a wild root; it is reached by evolving Poipole in the Warp.

All 25 natural habitat categories are used by at least one wild root, and every zone uses its signature habitat set: for example, Glimmerwood uses forest, bamboo, flower glades, root caves, ruins, a sacred grove and the Haunted Grove; Wayfarer Ruins uses ruins, tombs, caves, the dream/psychic observatory, a sacred grove, highland and the dig camp; Tideglass uses ocean, coast, reef, sea caves and island ruins; Deepreach uses cave, underground, cave water and sealed-ruin habitats.

The optional secondary ranges are populated for 216 wild roots (one or two per species). They are an optional breadth layer, not a completion requirement.

### Rarity and conditions

- Every zone has all four rarity tiers, with a rough per-zone mix of **50% common, 30% uncommon, 15% rare, 5% very rare** and at least one rare and one very rare. Pseudo-legendary roots are rare or very rare.
- 115 entries carry a condition gate (103 species and 12 forms). The matrix supports a time phase, a weather state, or both; this pass uses at most one condition per entry.
- Time advances in game and resting at a healing point reaches the next phase. Weather is a deterministic, repeating zone cycle shown in the matrix and below; no real-time or random weather is used.
- Deepreach and The Seam have no time/weather gates. Their fixed conditions are `crystal` and `anomaly`.

| Zone | Dawn | Day | Dusk | Night |
|---|---|---|---|---|
| Hearthplain | clear | clear | rain | mist |
| Glimmerwood | fog | mist | fog | rain |
| Mirewood Basin | rain | rain | downpour | bog mist |
| Harborline | clear | clear | salt fog | storm |
| Cinderworks | steam | clear | steam | smog |
| Sunscar Badlands | clear | heat haze | sandstorm | clear |
| Cinder Caldera | ashfall | ashfall | steam | clear |
| Canopy Reach | mist | rain | rain | monsoon |
| Frostveil Highlands | snow | snow | blizzard | aurora |
| Wayfarer Ruins | clear | dry wind | clear | lunar |
| Tideglass Archipelago | clear | rain | storm | storm |
| Spireward Range | cloud | cloud | snow | clear |
| Skyreach Spires | cloud sea | wind | cloud sea | clear |
| Deepreach | crystal | crystal | crystal | crystal |
| The Seam | anomaly | anomaly | anomaly | anomaly |

## 4. Forms

- **58 regional forms.** 26 basic ordinary forms are wild-capturable in authored Troth habitats; 29 evolved forms are reached by evolution from their regional pre-evolution; the 3 Galarian birds are unique-quest form choices. The 12 evolved regional forms whose pre-evolution is non-regional require a Troth-specific condition while the default form keeps its own offline route; exact methods belong to #20. Every regional form is fixed, never switchable, and its variant flag is optional.
- **10 regional-evolution species** — Perrserker, Sirfetch’d, Mr. Rime, Cursola, Obstagoon, Runerigus, Overqwil, Sneasler, Clodsire and Basculegion — are reached by evolving their regional pre-evolution; they are not separate wild species.
- **41 persistent non-regional forms.** 24 use a form-change action; 9 are evolution outcomes (including Lycanroc Dusk and Urshifu Rapid Strike); 8 are instance-generation variants (Basculin Blue-Striped, Pumpkaboo Small/Large/Super, Tatsugiri Droopy/Stretchy, Gimmighoul Roaming, Ursaluna Bloodmoon). All eight instance variants have fixed visible wild routes, not random-only or gift-only routes.
- **19 battle forms** are automatic in battle and carry no variant flag.
- **Four per-save form choices** are documented in §5. All other forms are ordinary collection routes.

## 5. Special routes and Glasshouse

- **Own Tempo Rockruff** — one fixed visible spawn in Spireward Range, mountain habitat, at dusk; the ability is guaranteed, with no gift and no ability roll. The Lycanroc Dusk form requires this individual.
- **Rotom Catalog** — fixed, permanent and non-consumed acquisition in Cinderworks (the Steamheart/works; industrial habitat). It switches the five admitted Rotom forms.
- **Oricorio Nectar** — fixed, permanent and non-consumed acquisition in Hearthplain's flower meadow. It switches the three admitted Oricorio forms.
- **Ursaluna Bloodmoon** — fixed visible apex at the Bloodmoon Fen in Mirewood Basin's marsh, at night. It is a special level-40 encounter outside the Mirewood band, repeatable after resting or leaving, and is not a one-per-save species. This is the one deliberate apex exception.
- **Gimmighoul** — the base species row is the Chest form and is wild in Wayfarer Ruins; Roaming is a separate persistent-form wild entry. Chest remains the evolution route to Gholdengo.
- **Per-save form choices** — Galarian Articuno, Galarian Zapdos, Galarian Moltres and Urshifu Rapid Strike. Each is obtained by choosing that form at its unique quest or evolution; the base form cannot also be held in that save. The base forms are not variant flags; completion is unaffected.

The Glasshouse is an optional curated exhibit venue, not a wild zone and not part of the completion proof. Its eight fixed-level exhibits are:

| Biome | Exhibits |
|---|---|
| Savanna | Rhyhorn (level 22), Tauros (level 22) |
| Coastal | Lapras (level 32), Dondozo (level 16) |
| Canyon | Aerodactyl (level 53), Klawf (level 45) |
| Polar | Eiscue (level 32), Cryogonal (level 32) |

Every exhibit species also has a standard wild route. No species, form or completion entry depends on the Glasshouse, and no exhibit is a unique Legendary/Mythical.

## 6. Validation

Run:

```text
python3 research/08-habitat-acquisition-validate.py
```

The validator reads the committed CSV and roster data and checks the 1,143 rows, the 1,025-species partition, species and form counts, acquisition channels, zone quotas, habitat membership, conditions, rarity distributions, secondary ranges, the four per-save choices, the special routes, and the Glasshouse roster. It also checks that all 25 natural habitats are covered and that every zone uses its signature habitat set.

## 7. Handoffs and caveats

- Exact evolution methods, item gates, per-species encounter levels and spawn weights remain with [Progression, catching, and battle economy](https://github.com/Kedy1ykh/pokemon_world/issues/20). The 12 regional forms whose pre-evolution is non-regional need both a regional-form route and a distinct default-form route.
- `form_change` items for Legendary/Mythical species remain quest rewards under #17. The two ordinary-species form-change sites are fixed at Cinderworks and Hearthplain. The data model and save state for forms remain with [Pokémon and battle data model](https://github.com/Kedy1ykh/pokemon_world/issues/24) and [Save, autosave, and new-game lifecycle](https://github.com/Kedy1ykh/pokemon_world/issues/25).
- The three Galarian-bird choices and the Urshifu style choice must be honored by the relevant per-species quest designs in the nine generation batches.
- Habitat assignment is authored design, not a per-species canonical habitat audit. PokeAPI's legacy habitat data exists only for part of the roster; its capture rates were used as the starting rarity signal. The balance, levels and spawn weights can be tuned later without changing the route proof.
- The Inverse having no wild roots and the Bloodmoon apex using a special level are the only intentional exceptions to zone-band distribution. The matrix records both.
- Manaphy's PokeAPI pre-evolution artifact was removed. No version exclusives and no ordinary gift-only routes exist.
