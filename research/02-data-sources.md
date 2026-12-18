# 02 — Machine-readable Pokémon data sources and licensing

**Ticket:** `issues/02-data-sources.md` · **Status:** research complete (2026-12-18)
**Question:** Which machine-readable datasets can supply species, forms, moves, abilities, items, learnsets, evolutions, and artwork, with what coverage and licensing constraints?

---

## 1. Method and source snapshots

All empirical counts below were computed on **2026-12-18** from the primary repositories, not from third-party summaries.

| Source | Snapshot | How fetched |
|---|---|---|
| PokeAPI repo (CSV data) | commit `b5b860c21d16c158c53cf5a26bc576fac17ea1e9`, pulled 2026-12-17; data committed through 2026-12-17 | `raw.githubusercontent.com/PokeAPI/pokeapi/master/data/v2/csv/*.csv` |
| PokeAPI live API / docs | live 2026-12-18; `x-pokeapi-deploy-date: 1795441227` | `https://pokeapi.co/api/v2/`, `https://pokeapi.co/docs/v2` |
| PokeAPI/sprites | pushed 2026-12-04 | raw file HEAD checks + repo metadata |
| Pokémon Showdown server | commit `71f3f3178ae50583272f9686a29c6c3a877f3e6f`, 2026-12-16 | `raw.githubusercontent.com/smogon/pokemon-showdown/master/data/*` |
| Bulbapedia | live pages blocked by Cloudflare (HTTP 403); copyright page read from Wayback snapshot `20261202145059` | Wayback `id_` snapshot; `r.jina.ai` (rate-limited during this pass) |

Supporting artifacts live under `research/_sources/data-sources/`:
`pokeapi-csv/` (raw CSVs), `showdown/` (raw Showdown data + docs), `bulbapedia/copyrights.html`,
`showdown_dump.json`, `showdown-analysis.txt`, `learnset-compare.txt`, `analyze_showdown.js`,
`learnset_compare.py`, `crosscheck.py`.

**Access notes (verified):**
- PokeAPI is directly reachable; `GET https://pokeapi.co/api/v2/pokemon-species?limit=1` returns `count: 1025`.
- Bulbapedia direct GET returned **HTTP 403 "Just a moment..."** (Cloudflare). Wayback works; `r.jina.ai` worked earlier for other agents but returned **429 per-IP rate limit** during this pass.
- The browser binary was not available; all research was done with HTTP fetches.

---

## 2. Bottom line

1. **PokeAPI is the best canonical key and structural backbone** for this game: 1,025 species, stable numeric species/form IDs, 57 regional forms, base stats, types, abilities, evolution graph (702 evolution rows with rich conditions), items, and a large sprite library. Its code/data repo is **BSD-3-Clause**; its sprites repo is **CC0 for the repository** but the images remain **© The Pokémon Company**.
2. **Pokémon Showdown is the best current-generation mechanics/learnset validator**: MIT-licensed server repo, clean slug IDs, complete current learnsets, per-DLC snapshots (`gen9preDLC`, `gen9DLC1`, base = DLC2), and event/tutor code flags. It is not a complete Pokédex: it omits non-battle data, includes CAP/non-dex and post-scope entries that must be filtered, and simplifies evolution methods.
3. **Bulbapedia is the canonical tiebreaker and the manual source** for event-only distributions/abilities, exact evolution conditions, availability, form naming, and Legendary/Mythical categories. Its content is **CC BY-NC-SA 2.5**; direct scraping is blocked and access is rate-limited, so it should be used for targeted manual verification, not bulk import.
4. **No source grants rights to Pokémon IP.** Code/data licenses (BSD-3-Clause, MIT, CC BY-NC-SA, CC0) do **not** cover Pokémon names, characters, artwork, or audio. For a non-commercial fan project, use the permissive licenses and attribute everything; the IP risk remains and is not solvable by a data license.
5. **The data now contains post-Gen-IX content** (Legends: Z-A, Mega Dimension, Champions, 49 new Mega forms, move 920, 8 new abilities). The locked scope is 1,025 species through Gen IX plus regional forms and **no Mega/Gigantamax/Terastal gimmicks**, so the import must use an allowlist and filter these out.

---

## 3. Field-by-field coverage comparison

Legend: ✅ complete for the locked scope · ⚠️ usable with caveats/filtering · ❌ absent or requires manual sourcing. “Bulbapedia” is manual-web-source coverage, not a machine API.

| Field | PokeAPI v2 | Pokémon Showdown `data/` | Bulbapedia (manual) |
|---|---|---|---|
| **Species / National Dex** | ✅ **1,025 species** (IDs 1–1025, no gaps); `pokemon.csv` has **1,351** entries (1,025 default + 326 alternate forms); `pokemon_species.csv` flags `is_legendary`, `is_mythical`, `is_baby`, `evolves_from_species_id`, `evolution_chain_id`. Gen IX = **120 species** (906–1025). | ✅ 1,025 National Dex numbers present, **no gaps**. Base `Pokedex` = 1,519 entries: 1,025 base species, 355 alternate forms with a dex number, 37 cosmetic/no-number forms, and 102 non-dex entries (`num <= 0`: CAP/Custom such as Syclant/Cresceidon plus `missingno`). `num` is the dex key; `isNonstandard` is absent on species. | ✅ Canonical roster and category pages (e.g. List of Pokémon by National Pokédex number). No API. |
| **Regional forms** | ✅ **57 regional forms across 55 species**: Alolan 18, Galarian 19 (incl. Darmanitan-Galar), Hisuian 16, Paldean 4 (3 Tauros breeds + Wooper). Form rows carry `form_identifier` (`alola`, `galar`, `galar-standard`, `galar-zen`, `hisui`, `paldea`, `paldea-combat-breed`, …), `introduced_in_version_group_id`, `is_battle_only`. Also 1 event cap (`pikachu-alola-cap`). | ✅ **57 playable regional forms** matched 1:1 to PokeAPI after slug fixes. Showdown additionally has **4 non-regional lookalikes** under `forme`: `Raticate-Alola-Totem`, `Marowak-Alola-Totem`, `Pikachu-Alola`, `Darmanitan-Galar-Zen`. | ✅ Canonical form naming and which forms count as regional; needed for Tauros breed names and Darmanitan/Zen semantics. |
| **Base stats** | ✅ `pokemon_stats.csv` for every `pokemon` ID (8,106 rows; 6 stats each). | ✅ `baseStats` on 1,482 entries; **1 disagreement** with PokeAPI on the default form: **Minior** — PokeAPI default `minior-red-meteor` = 60/60/100/60/100/60; Showdown base `Minior` = 60/100/60/100/60/120 (Core form), with `Minior-Meteor` as a separate battle-only entry. | ✅ Canonical stats; resolves Minior/default-form question and form-specific stats. |
| **Types** | ✅ `pokemon_types.csv`; `pokemon_form_types.csv` for the 35 form type-overrides; `type_efficacy.csv` (324 rows) and `type_efficacy_past.csv` (118 rows). | ✅ `pokedex.ts` types + `data/typechart.ts` (19 entries incl. `???`/Stellar). After case normalization, **0 type differences** with PokeAPI across 1,025 species. | ✅ Canonical; confirms type chart and form typings. |
| **Abilities** | ✅ `abilities.csv` 375 rows = **315 main-series + 60 non-main-series** (Conquest, IDs 10001–10060). `pokemon_abilities.csv` has `is_hidden` and slot; `pokemon_abilities_past.csv` (569 rows) records past-gen ability changes. **Caveat:** carries one generic `embody-aspect` instead of four form-specific Embody Aspect abilities. | ✅ 322 entries: 314 names overlap PokeAPI main-series; 4 form-specific `Embody Aspect` abilities; 1 `No Ability`; 3 CAP (Mountaineer/Rebound/Persistent). Hidden slot encoded as `H`. **8 abilities marked `Future`** (Aura Guard, Dragonize, Eelevate, Fire Mane, Mega Sol, Piercing Drill, Special Order, Spicy Spray) are post-SV content that PokeAPI also includes. | ✅ Authoritative for hidden-ability availability and event-only abilities. |
| **Moves** | ✅ `moves.csv` 938 rows: **920 numbered moves** (IDs 1–920, no gaps) + 18 Shadow moves (10001–10018). Includes 36 Z-move entries as physical/special pairs (e.g. `acid-downpour--physical`, `acid-downpour--special`). **Does not contain G-Max moves.** `move_changelog.csv` (204 rows), `move_effect_changelog`, `move_flags`, `move_meta`. | ✅ 954 entries: 920 numbered core moves + 33 G-Max moves (`num: 1000`) + 17 Hidden Power variants (plus `Hidden Power`) + 3 CAP moves (negative `num`: Paleo Wave, Shadow Strike, Polar Flare) + `Nihil Light` (`isNonstandard: "Future"`). **207 moves marked `Past`**, 13 `LGPE`, 12 `Unobtainable`, 33 `Gmax`, 3 `CAP`. Core sets agree with PokeAPI after collapsing Z-move variants/Hidden Power/Shadow/G-Max/CAP. | ✅ Authoritative for move names, effects, and availability. |
| **Learnsets** | ⚠️ Present for every species and many forms (`pokemon_moves.csv`, **665,810 rows**), but **DLC is folded into the base game**: version groups `the-teal-mask` (26), `the-indigo-disk` (27), SwSh `the-isle-of-armor` (21) and `the-crown-tundra` (22) have **0 rows**; all DLC mon/move learnsets sit under `scarlet-violet` (25) / `sword-shield` (20). SV learnsets have methods: level-up 12,917; egg 1,633; machine 39,409; reminder 300; form-change 6; light-ball-egg 1. **No event-only moves.** | ✅ **1,289 learnset keys** (includes forms); all 1,025 base species present. Base learnsets include **SV + DLC1 + DLC2**. Gen 9 codes: `9L` 13,732, `9M` 40,029, `9E` 1,829, `9S` 580 (event), `9R` 12. **Phase mods**: `gen9predlc` (1,167 keys; excludes Ogerpon/Dipplin etc.), `gen9dlc1` (1,270 keys; excludes Archaludon/Hydrapple/Terapagos/Pecharunt/Gouging Fire/Iron Crown etc.), base = DLC2. | ✅ Canonical for event-only moves, level-up lists, and availability rulings. |
| **Items** | ✅ `items.csv` **2,223 items** across all categories: all-machines 338, dynamax-crystals 300, tm-materials 222, unused 122, plot-advancement 101, mega-stones 92, gameplay 82, picnic 81, species-candies 80, held-items 72, evolution 40, z-crystals 29, etc. **175 flag `holdable`**. Includes key items, TMs, Z-Crystals (`normalium-z--held`), Mega Stones, unused placeholders. Showdown-only items include many because PokeAPI uses `--held` suffixes or omits old Gen II items. | ⚠️ 587 entries, **battle-relevant only**: 249 standard, 284 `Past`, 45 `Future`, 4 `Legends`, 3 `Unobtainable`, 2 `CAP`. No key items, TMs, unused slots or most consumables. 53 Showdown items not in PokeAPI (mostly Z-Crystal name mismatch, old Gen II berries/items, `berserkgene`, `mail`, `leek`, `pinkbow`, `polkadotbow`, CAP item). **62 PokeAPI holdable items are absent from Showdown** (potions, X-items, flutes, evolution items, etc.). | ✅ Authoritative for item names, categories, availability and effects. |
| **Evolution methods** | ✅ **702 rows** in `pokemon_evolution.csv` (641 `is_default=1`, 61 `is_default=0`), keyed by `evolved_species_id` + `version_group_id`; **18 triggers** incl. `level-up`, `trade`, `use-item`, `shed`, `spin`, `tower-of-darkness`, `tower-of-waters`, `three-critical-hits`, `take-damage`, `in-battle-level-up`, `agile-style-move`, `strong-style-move`, `recoil-damage`, `use-move`, `three-defeated-bisharp`, `gimmighoul-coins`, `meltan-candies`. Rich fields: `trigger_item_id` 95, `minimum_level` 421, `gender_id` 14, `location_id` 31, `held_item_id` 84, `time_of_day` 89, `known_move_id` 16, `known_move_type_id` 2, `minimum_happiness` 20, `minimum_beauty` 3, `minimum_affection` 1, `relative_physical_stats` 2, `trade_species_id` 2, `needs_overworld_rain` 2, `turn_upside_down` 1, `needs_multiplayer` 1, `near_special_rock` 12, `region_id` 13, `required_pokemon_form_id` 128, `evolved_pokemon_form_id` 178, `used_move_id` 4, `minimum_move_count` 4, `minimum_steps` 3, `minimum_damage_taken` 4, `nature_bitmask` 2, `condition_expression` 71, `percentage_chance` 8. **Caveat:** rows are spread across version groups (1:72, 3:50, 5:62, 8:65, 11:83, 15:90, 17:51, 20:115, 24:34, 25:53, 26:3, 27:2, 30:2); choose the current/latest method. | ⚠️ Parent links cover **640 of 641** base-species edges; **Melmetal has no `prevo`** (Meltan missing). Current-only methods (no per-version history), simplified encoding: `useItem` 71, `trade` 32, `levelFriendship` 21, `levelMove` 16, `other` 15, `levelHold` 4, `levelExtra` 3, plus plain `evoLevel`; 51 `evoCondition` strings. E.g. Leafeon is current Leaf Stone (PokeAPI has historical location rows too); Sylveon `levelExtra` + condition; Sirfetch’d/Overqwil/Basculegion/Gholdengo/Urshifu are prose `other` conditions. | ✅ Canonical, especially for new/complex conditions and version differences; needed to resolve Showdown prose vs PokeAPI structured fields. |
| **Sprites / artwork** | ✅ `sprites/pokemon/{id}.png` default pixel sprites; `other/official-artwork/`, `other/home/` (PNG), `other/showdown/` (GIF), `other/dream-world/`; per-generation folders. **Sampled Gen IX checks:** default, official-artwork and HOME files exist for 906, 1000, 1008, 1009–1025 and regional IDs 10250/10253. **Gaps found:** `other/showdown/{1008,1017,1024,1025}.gif` returned **404** (Miraidon, Ogerpon, Terapagos, Pecharunt); `versions/generation-ix/scarlet-violet/{906,1017,1025}.png` returned 404 (per-game folders incomplete for Gen IX; `generation-ix` contains `scarlet-violet`, `legends-za`, `champions`). Newer default pixel sprites are **community-made from Smogon** (repo CONTRIBUTING). | ⚠️ No sprites in the server repo; Showdown sprites live in the **client repo** (`play.pokemonshowdown.com/sprites/`) and are mirrored by PokeAPI (`other/showdown`). Credits list Layell (X/Y, Sun/Moon projects), leparagon (Sun/Moon, Sword/Shield), PKParaíso (Gen 6–8 ripping), Veekun (Gen 5 data). Missing GIFs are the same gaps seen in PokeAPI’s mirror. | ✅ Canonical for what a form/sprite *is*; not an asset library. |
| **DLC / Gen IX coverage** | ✅ 120 Gen IX species; Teal Mask and Indigo Disk content exists (species, moves, abilities, items, forms), but **no per-DLC version-group rows** (see Learnsets). **Post-Gen-IX content is now present:** version groups `legends-za` (30), `mega-dimension` (31), `champions` (32); 49 new Mega forms in `mega-dimension`; move 920 Nihil Light in `legends-za`; `champions` uses move method 12 “train”. | ✅ Base = SV + DLC1 + DLC2; `gen9dlc1` and `gen9predlc` give phase snapshots. Also contains Legends Z-A (`gen9legends` mod, learnsets) and **Future/Champions-era content** (`Future` moves/abilities; `9R` etc.). Base includes all 120 Gen IX species and all 57 regional forms. | ✅ Canonical for DLC availability and what was added when. |

### Region-specific comparisons (base data, 1,025 species)
- **Base stats:** 1,024/1,025 agree; only **Minior** differs (default-form choice: Meteor vs Core).
- **Types:** 1,025/1,025 agree after case normalization.
- **Abilities:** 1,022/1,025 agree. Three differences are **event-only ability forms**, not random errors: **Greninja** (Showdown adds Battle Bond alongside Torrent/Protean), **Zygarde** (Showdown base has both Aura Break and Power Construct; PokeAPI splits Power Construct into a separate Pokémon), **Rockruff** (Showdown base has Own Tempo; PokeAPI has a separate `rockruff-own-tempo` form).
- **Regional forms:** 54/54 slug-matched forms agree on stats/types/abilities; the one ability difference is **Darmanitan-Galar-Zen** (PokeAPI marks Zen Mode hidden; Showdown lists only Zen Mode on the Zen form). Unmatched slugs requiring manual mapping: `darmanitan-galar-standard`→`Darmanitan-Galar`, `tauros-paldea-{combat,blaze,aqua}-breed`→`Tauros-Paldea-{Combat,Blaze,Aqua}`, `pikachu-alola-cap`→`Pikachu-Alola` (cap is event-only in PokeAPI).
- **SV learnsets:** **1,006/1,025 species match exactly** between PokeAPI `scarlet-violet` and Showdown base gen-9 codes. All 19 differences are **Showdown-only moves**, and nearly all are `9S` event moves (e.g. Celebrate on Pikachu/Pawmi/Tandemaus/Charcadet/Toedscool/Flabébé/Steenee, Belly Drum on Charizard, Fly/Present on Pikachu, Hoopa Hyperspace Fury, Lucario Bullet Punch, Meltan’s four event moves). Non-event differences: Deoxys (PokeAPI has no SV rows; Showdown carries Gen-III-derived 9L/9M codes), Shaymin Quick Attack, Dugtrio Scary Face (`9M`), Basculegion Last Respects (`9E` egg move — PokeAPI lists Basculegion without it).
- **Level-up levels:** 10,744 level-up move occurrences checked; **0 level mismatches**.
- **Regional-form learnsets:** 53 exact matches; only **Zoroark-Hisui** differs (Showdown adds `happyhour` as `9S` event move); PokeAPI has no SV learnset rows for 14 of the regional forms (forms not in SV, e.g. Alolan Rattata/Raichu line, some Galarian/Hisuian forms).
- **Evolution parent edges:** PokeAPI has 641 parented species; Showdown misses only **Melmetal ← Meltan**.

---

## 4. Licensing and attribution (actual terms)

This is the part that is easy to get wrong: **code license ≠ data license ≠ asset license**.

| Source | Code license | Data/asset license | Attribution / practical constraints |
|---|---|---|---|
| **PokeAPI** ([repo](https://github.com/PokeAPI/pokeapi), [LICENSE.md](https://github.com/PokeAPI/pokeapi/blob/master/LICENSE.md)) | **BSD-3-Clause** (`Copyright (c) 2013–2023 Paul Hallett and PokéAPI contributors`). | Repo data files are distributed under the same BSD-3-Clause repo license; README/LICENSE explicitly state “Pokémon and Pokémon character names are trademarks of Nintendo.” Data provenance: PokeAPI was built on **Veekun** data, then “newer data is scraped from different resources which are considered to be trustful” ([About](https://github.com/PokeAPI/pokeapi.co/blob/master/src/content/docs/about.md)). | Keep copyright notice + disclaimer; no endorsement by PokeAPI/Nintendo. No per-row attribution requirement in BSD-3, but credit PokeAPI and upstream (Veekun/Bulbapedia) in the game credits. |
| **PokeAPI/sprites** ([LICENCE.txt](https://github.com/PokeAPI/sprites/blob/master/LICENCE.txt)) | **CC0 1.0** for the repository. | **“All image contents within are Copyright The Pokémon Company.”** The CC0 dedication does not grant rights to the Pokémon images. | Attribute The Pokémon Company; do not treat CC0 as an image license. Some newer sprites are community works (Smogon projects per [CONTRIBUTING_SPRITES.md](https://github.com/PokeAPI/sprites/blob/master/CONTRIBUTING_SPRITES.md)); credit those projects too. |
| **PokeAPI/cries** ([repo](https://github.com/PokeAPI/cries)) | No license file (GitHub reports `NOASSERTION`). | README says cries were downloaded from **Showdown, Veekun and The Sounds Resource**; these are game audio, i.e. TPC IP. | No clear reuse grant; treat as high-risk for redistribution. Prefer original or licensed audio (see ticket 04). |
| **PokeAPI/api-data** ([repo](https://github.com/PokeAPI/api-data)) | **BSD-3-Clause**. | Static JSON mirror of the API; same caveats as PokeAPI data. | Useful for offline snapshots; regenerated by bot (last push 2026-12-13). |
| **Pokémon Showdown** ([repo](https://github.com/smogon/pokemon-showdown), [LICENSE](https://github.com/smogon/pokemon-showdown/blob/master/LICENSE)) | **MIT** (`Copyright (c) 2011–2026 Guangcong Luo and other contributors`). | The server repo’s data files (`data/*.ts`, `data/mods/*`) are in the MIT-licensed repository. Underlying Pokémon content remains TPC/Nintendo IP; the MIT text covers “the Software” and does not purport to license Pokémon IP. | Include MIT copyright/permission notice. Credit Showdown/Smogon; [credits page](https://pokemonshowdown.com/credits) lists data/sprite contributors (Layell, leparagon, PKParaíso, Veekun) and should be mirrored in game credits. |
| **Pokémon Showdown client** ([repo](https://github.com/smogon/pokemon-showdown-client)) | **AGPL-3.0**. | Sprites live here (`play.pokemonshowdown.com/sprites/`); no separate sprite license file found. | **AGPL is copyleft**; if you copy client code, that affects your project. Prefer taking only data/sprite files and crediting artists. Sprites themselves remain TPC/artist IP. |
| **Pokémon Showdown Dex** ([repo](https://github.com/Zarel/Pokemon-Showdown-Dex)) | **MIT** (README links Showdown LICENSE). | Website/dex implementation; content reuses Showdown data. | Same credits as Showdown. |
| **Bulbapedia** ([Copyrights](https://bulbapedia.bulbagarden.net/wiki/Bulbapedia:Copyrights), read via [Wayback 2026-12-02](http://web.archive.org/web/20261202145059/https://bulbapedia.bulbagarden.net/wiki/Bulbapedia:Copyrights)) | Content: **Creative Commons Attribution-NonCommercial-ShareAlike 2.5** for articles created/edited after 2007-04-15 (earlier revisions 2.0); Wikipedia-derived articles are GFDL. | Pokémon © 2002–2026 Pokémon; © 1995–2026 Nintendo/Creatures Inc./GAME FREAK inc.; TM/® Nintendo. | **You must attribute Bulbapedia, use non-commercially, and license the resulting derived text under the same CC BY-NC-SA terms.** This is compatible with a non-commercial fan project but requires real attribution and share-alike on copied/derived prose. Do not bulk-scrape; Cloudflare blocks plain requests. |
| **Veekun/pokedex** ([repo](https://github.com/veekun/pokedex), [LICENSE](https://github.com/veekun/pokedex/blob/master/LICENSE)) | **MIT**. | README: software MIT; repository “includes data extracted from the Pokémon series of video games”; the author believes fan reference use is fair, and “any use of this library and its included data is **at your own legal risk**.” | **Not recommended as a primary source**: last push 2022, README says project is “languishing,” and data stops around Gen VII. Useful only as historical provenance/PokeAPI lineage. |
| **msikma/pokesprite** ([repo](https://github.com/msikma/pokesprite)) | **MIT**. | Box and inventory sprites ripped from games; Pokémon IP. | Last push 2024-05; **not audited for Gen IX coverage during this pass** (mark unverified). See ticket 04 for asset strategy. |

**IP note (applies to all):** no license above grants rights to Pokémon characters, names, logos, artwork, cries or music. The permissive licenses cover the *compilation/code*; a non-commercial fan game still relies on Nintendo/TPC tolerance. Record attribution for PokeAPI, Showdown/Smogon and its sprite credits, Bulbapedia (if any prose/table is copied), and the individual sprite projects.

**PokeAPI terms (verified from [v2 docs](https://pokeapi.co/docs/v2)):**
- No authentication; consumption-only (`GET`, plus `HEAD`/`OPTIONS` allowed; other methods blocked).
- **No hard rate limit since the November 2018 static-hosting move**, but a **Fair Use Policy** applies: locally cache every resource, limit request frequency, and abusive IPs are permanently banned.
- Blocked URL characters: `.,*%;:'!@+[` in path/query; malformed query strings blocked; only `limit` and `offset` parameters allowed.
- Because data is deployed as static JSON and cached, use the live API sparingly; download the repo CSVs or `api-data` JSON snapshots for bulk import.

---

## 5. Recommended source-of-truth hierarchy

Use **PokeAPI as the structural spine**, **Showdown as the current-generation mechanics/learnset oracle and validator**, and **Bulbapedia as tiebreaker/manual fixer**. Do not let any one source be the sole authority for every field.

| Field | Primary | Validator / tiebreaker | Why |
|---|---|---|---|
| National Dex IDs, species names, categories | **PokeAPI** (`pokemon_species.csv`, ID 1–1025) | Showdown `num`; Bulbapedia for Legendary/Mythical categories | Numeric IDs are stable and unique; Showdown `num` is a clean secondary key. |
| Regional forms and form inventory | **PokeAPI** `pokemon_forms.csv` + `pokemon.csv` (57 forms) | Showdown form list; Bulbapedia naming | PokeAPI has structural form rows and `form_identifier`; Showdown has cleaner display slugs. |
| Base stats, types | **PokeAPI** | Showdown; fix known Minior default-form choice | 1,024/1,025 agreement; one known divergence. |
| Abilities (species-level, hidden flags) | **PokeAPI** `pokemon_abilities.csv` + `is_hidden` | Showdown `abilities` slots; Bulbapedia for event-only forms | PokeAPI exposes hidden flag + past changes; Showdown captures event-ability forms. |
| Move/ability/item mechanics and flags | **Showdown** `moves.ts`/`abilities.ts`/`items.ts` | PokeAPI move/ability/item tables; Bulbapedia for current effect text | Showdown is built for current battle mechanics, has clean slugs and `isNonstandard` flags. |
| Learnsets (SV + DLC) | **Showdown** base learnsets (includes DLC2) | PokeAPI `pokemon_moves` vg25; Showdown `gen9dlc1` / `gen9predlc` for phase | PokeAPI folds DLC into base; Showdown is the only source with per-DLC phase snapshots. |
| Learnset levels | **Showdown** `9L` codes | PokeAPI `minimum_level`/level rows | 10,744 checks, 0 mismatches; either works, but keep one canonical. |
| Items list/categories | **PokeAPI** for complete list + categories; **Showdown** for battle items | Bulbapedia | PokeAPI has 2,223 items incl. key/TM/unused; Showdown only battle items. |
| Evolution graph | **PokeAPI** for edges + structured conditions | Showdown `prevo`/`evos` + `evoCondition`; Bulbapedia for manual conditions | PokeAPI has 702 rows and rich fields; Showdown misses Melmetal and simplifies prose conditions. |
| Event-only moves/abilities/distributions | **Showdown** `9S`/event codes where present; **Bulbapedia** for the authoritative event list | — | PokeAPI does not model event distributions. |
| Legendary/Mythical/UB/Paradox classification | **Bulbapedia categories** | PokeAPI `is_legendary`/`is_mythical` flags | The map explicitly defines Legendary via Bulbapedia categories; PokeAPI flags are close but not identical (see traps). |
| Sprites/artwork | **PokeAPI/sprites** default, HOME, official artwork | Showdown client sprites for animation; ticket 04 for art strategy | Coverage is broad but not complete for Showdown GIFs/per-game folders. |

If a single “source of truth” must be named for implementation: **freeze PokeAPI CSV snapshots as the species/form/master-data spine, freeze Showdown `data/` snapshots as the mechanics/learnset source, and maintain a small, reviewed `overrides/` table for the disagreements and Bulbapedia-verified edge cases.**

---

## 6. Import and validation strategy

### Import pipeline
1. **Freeze inputs by commit SHA** (date-stamped): PokeAPI CSVs at `b5b860c…`; Showdown `data/` at `71f3f31…`. Store raw snapshots under `_sources/` (not in game runtime) and record the SHA in the generated dataset.
2. **Normalize into your own schema**, keyed by `national_dex` (1–1025) + a stable `form_key` you own. Do **not** expose PokeAPI alt-form IDs (`10001+`) or Showdown CAP keys as game IDs.
3. **Apply scope allowlists**:
   - species: only `national_dex` 1–1025;
   - forms: default + 57 regional forms (decide separately which other battle-only/event forms are in scope);
   - exclude Showdown entries with `num <= 0` (CAP/Custom), `missingno`, post-Gen-IX source keys/version groups (`legends-za` 30, `mega-dimension` 31, `champions` 32), and all Mega/Gigantamax/Terastal-only forms and Z-moves;
   - exclude PokeAPI `unused`, `dynamax-crystals`, `mega-stones`, `all-machines`/TM duplicates (unless needed) and 60 non-main-series abilities.
4. **Join PokeAPI and Showdown** on normalized identifiers after an explicit alias table:
   - slug aliases: `darmanitan-galar-standard`→`Darmanitan-Galar`, `tauros-paldea-*-breed`→`Tauros-Paldea-*`, `pikachu-alola-cap`→`Pikachu-Alola`; move `vice-grip`→`visegrip`; item `stick`→`leek`, `health-wing`→`Health Feather`, `normalium-z--held`→`normaliumz`, etc.;
   - PokeAPI identifier vs English name differs for 3 species, 37 moves (mostly Z-move `--physical`/`--special`), 2 abilities, 449 items (accents, renames, `--held`). Prefer matching on PokeAPI `identifier` for species/moves/abilities and English name/ID for items; log every unmatched key.
5. **Learnset merge**: use Showdown base `9*` codes as the canonical SV+DLC learnset; use `gen9dlc1`/`gen9predlc` to tag DLC availability; pull `9S` event moves into a separate `event_only` list (recommended default: **not learnable in normal play**); keep PokeAPI rows to generate the validation diff and to fill forms Showdown omits.
6. **Evolution merge**: use PokeAPI rows (choose latest/current version group per target; prefer `is_default=1`, form-specific rows where relevant) as the master; overlay Showdown `evoItem`/`evoMove`/`evoCondition` and Bulbapedia-verified overrides. For every evolution, store `method_kind`, `level`, `item`, `time`, `location`, `trade_species`, `held_item`, `party_species`, `condition_text`, `source`.
7. **Sprites**: import default pixel `sprites/pokemon/{id}.png` + HOME + official artwork; check per-ID existence against the form list; for missing Showdown GIFs use placeholders or ticket 04’s asset plan.

### Required validation checks (automated in CI/import)
1. **Counts**: 1,025 species; 57 regional forms; all 120 Gen IX species; zero duplicate/missing national dex; no Showdown `num <= 0`; no PokeAPI `dynamax-crystals`/`unused` leaking in.
2. **Crosstab fields**: base stats, types, abilities, region flags for every species/form; fail on any diff not in the reviewed override table (known: Minior stats, Greninja/Zygarde/Rockruff event abilities, Darmanitan-Galar-Zen hidden flag, Embody Aspect).
3. **Learnsets**: per-species set diff PokeAPI vg25 vs Showdown base; level diff on shared `9L`; assert only `9S`/reviewed event moves differ; assert every Gen IX species has a learnset; assert all 57 regional forms have a learnset or an explicit “unavailable in SV” flag.
4. **Evolution graph**: every species has ≤1 parent per current method; every `prevo`/`evos` edge is reciprocal; compare 641 PokeAPI parent edges vs Showdown (known gap: Melmetal); assert all 57 regional form evolutions resolve; flag missing/ ambiguous triggers.
5. **Moves/abilities/items**: compare normalized sets; assert every move referenced by a learnset exists; assert every item referenced by evolution/held-item data exists; assert removed moves (`isNonstandard: Past` / not in SV learnsets) are not learnable; assert event-only moves are isolated.
6. **Naming**: assert no display name collisions; check Unicode names (Nidoran♀/♂, Flabébé, Farfetch’d, Mr. Mime, Type: Null, Mime Jr., Porygon-Z, Ho-Oh, Jangmo-o); keep an ASCII slug plus display name.
7. **Sprites**: every in-scope species/form resolves to an existing file (default + at least one art set); report missing Showdown GIFs and per-game folders as warnings.
8. **Classification**: cross-check `is_legendary`/`is_mythical` against Bulbapedia lists; flag Ultra Beasts/Paradoxes are not Legendary per map definition.

---

## 7. Known data traps and gaps requiring manual Bulbapedia verification

### A. Regional-form IDs and form slugs
- **Alt-form IDs are not National Dex IDs.** PokeAPI alt forms use IDs `10001–10326`; the National Dex count remains 1,025. `pokemon_species.csv` is the species roster; `pokemon.csv` has 1,351 entries; `pokemon_forms.csv` has 1,579 rows (includes 228 extra cosmetic form rows sharing a Pokémon ID, e.g. Unown 28, Vivillon 20, Alcremie).
- **PokeAPI vs Showdown slug mismatches** require aliases: `darmanitan-galar-standard`, `tauros-paldea-*-breed`, `pikachu-alola-cap`; PokeAPI `form_identifier` values like `galar-standard`/`paldea-combat-breed` are not simply `galar`/`paldea`.
- **Display names are wrong to source from PokeAPI form names**: `pokemon_form_names` gives “Alolan Form”, “Galarian Form” (generic), not “Raichu-Alola”. Use species name + form label or Showdown/Bulbapedia for display.
- **PokeAPI includes 1 event cap form** (`pikachu-alola-cap`) under Alola, and Showdown includes totem/cap/Zen lookalikes; do not count these as regional forms. Correct count: **57 regional forms, 55 species**.
- **Non-regional alternate forms**: of 326 non-default `pokemon` entries, 97 are Mega, 34 Gigantamax, 57 regional; the remaining ~138 are other battle-only, cosmetic, event, gender, size and form variants (Deoxys, Rotom, Giratina-Origin, Ogerpon masks, Terapagos, Urshifu, etc.). **The map scope must decide which non-regional forms are supported**; the data will not decide for you.
- **Minior**: PokeAPI default is Meteor form; Showdown base is Core stats with Meteor as battle-only. Pick one canonical definition (Bulbapedia says Minior starts in Meteor Form).
- **Event-only ability forms**: Showdown’s base entries fold Greninja-Battle Bond, Rockruff-Own Tempo and Zygarde-Power Construct into the base species; PokeAPI models them as separate forms/abilities. This is the source of the only 3 ability differences.

### B. Names, spelling and IDs
- PokeAPI identifiers lag display names: `vice-grip` vs “Vise Grip” (Showdown slug `visegrip`); item `stick` vs “Leek”; `health-wing` vs “Health Feather”; `normalium-z--held` vs `normaliumz`; `nidoran-f`/`nidoran-m` (♀/♂); `flabebe` vs Flabébé. **Prefer English display names plus a maintained alias table.**
- PokeAPI form/ability/item identifiers with `--physical`/`--special`/`--held` suffixes create apparent duplicate rows (36 Z-moves; 29 Z-Crystal items). Collapse them for game use.
- Showdown `num` is `0` for `missingno` and negative for CAP/Custom; never join on name alone (`cresceidon`/`syclant` etc. appear in Showdown data and even in mod pokedex overrides).
- Showdown’s `isNonstandard` values (`Past`, `Future`, `LGPE`, `Unobtainable`, `Gmax`, `CAP`, `Legends`) are **format-availability markers**, not a clean “removed in Gen IX” list (e.g. Toxic is standard but not a TM in SV; Hidden Power and Return are Past; max moves are in both).

### C. Move/ability changes and removed moves across generations
- PokeAPI has dedicated history: `move_changelog.csv` (204 rows), `ability_changelog.csv` (52), `pokemon_stats_past.csv` (235), `pokemon_types_past.csv` (36), `pokemon_abilities_past.csv` (569), `type_efficacy_past.csv` (118). Showdown has `data/mods/gen1…gen9` history. Use current Gen IX values; keep history only if the game needs cross-gen behavior.
- **240 standard moves appear in no SV learnset** in PokeAPI (includes Max Moves, removed moves like Karate Chop, Hidden Power, Return, Pursuit, and signature moves of non-SV species like Bolt Beak, Fishious Rend, Obstruct). Showdown marks **207 Past + 13 LGPE + 12 Unobtainable + 33 Gmax + 3 CAP**.
- **Z-moves are split into physical/special variants in PokeAPI** (36 rows for 18 Z-moves) but are single entries in Showdown (odd `num` 623–657 unused). **G-Max moves exist in Showdown (33, `num: 1000`) but not in PokeAPI.** Both are out of scope (no Z-Moves/Dynamax) but must be filtered rather than mis-imported.
- **PokeAPI has Shadow moves (18) not in Showdown**; Showdown has one CAP move named Shadow Strike. Exclude Shadow moves from main-series scope.
- **Showdown includes post-SV moves/abilities** (`Nihil Light` Future, Paleo Wave/Shadow Strike/Polar Flare CAP, 8 Future abilities, `evos`/learnsets for Legends Z-A). PokeAPI includes move 920 Nihil Light and 49 new Mega forms. **Both sources are now ahead of the locked scope** — filter by allowlist and version-group.

### D. DLC / Gen IX availability
- **PokeAPI lumps DLC into base game version groups**: `the-teal-mask` (26) and `the-indigo-disk` (27) have zero learnset rows; `sword-shield` (20) includes Isle of Armor/Crown Tundra; `scarlet-violet` (25) includes Teal Mask/Indigo Disk. Do not infer “base-game only” from PokeAPI version-group membership.
- Showdown gives the only machine-readable split: `gen9predlc` (1,167 keys), `gen9dlc1` (1,270 keys), base (DLC2). Use these to build a `dlc` availability tag per learnset/move.
- PokeAPI’s new version groups 28–32 are real data but out of scope: `red-green-japan` (28)/`blue-japan` (29) are origin-region bookkeeping; `legends-za` (30), `mega-dimension` (31), `champions` (32) are post-Gen-IX. Note `champions` uses move method 12 “train” (9,810 rows).
- PokeAPI includes DLC species/forms with zero SV rows for some regional forms (14) — these are unavailable in SV, not missing data. Record an explicit `obtainable: false` rather than treating them as import errors.

### E. Hidden abilities and event-only content
- `is_hidden` is available per species in PokeAPI (slot 3) and flagged `H` in Showdown. **Hidden-ability availability** (Ability Patch, event-only, version differences) is not encoded by either; verify on Bulbapedia per species.
- **Event-only moves** are the main gap in PokeAPI: Showdown carries **580 Gen-9 `9S` codes**; PokeAPI has none. Examples found in the diff: Celebrate (Pikachu, Flabébé, Steenee, Pawmi, Tandemaus, Charcadet, Toedscool), Pikachu Fly/Present, Charizard Belly Drum, Hoopa Hyperspace Fury, Lucario Bullet Punch, Meltan’s four event moves, Zoroark-Hisui Happy Hour. Decide whether event moves are learnable in the game; if not, strip `9S`.
- **Event-only species/forms** (Mew, Celebi, Jirachi, Deoxys, Darkrai, Shaymin, Arceus, Victini, Keldeo, Meloetta, Genesect, Diancie, Hoopa, Volcanion, Magearna, Marshadow, Zeraora, Meltan/Melmetal, Zarude, Pecharunt; plus event abilities/forms) are **not modelled as event data** in PokeAPI or Showdown. Meltan has **0 SV learnset rows in PokeAPI** while Showdown carries event `9S` moves; Bulbapedia’s event pages are the authority.
- **Legendary/Mythical flags differ from Bulbapedia categories in edge cases**: PokeAPI marks Okidogi, Munkidori, Fezandipiti and Ogerpon `is_legendary=1`, Pecharunt `is_mythical=1`; Paradox species are `is_legendary=0` except Koraidon/Miraidon (`1`); Ultra Beasts are not legendary. The map defines Legendary as Bulbapedia’s Legendary + Mythical categories, so classify from Bulbapedia and use PokeAPI flags only as a cross-check (coordinate with ticket 01/03).

### F. Trade / location / special evolutions
- PokeAPI is substantially richer than Showdown here; use it as primary. Known tricky cases to verify against Bulbapedia: trade-with-item (Milotic via Prism Scale, Escavalier/Accelgor via Shelmet/Karrablast, Rhydon/Electivire/Magmortar item trades), location evolutions (Magnezone, Leafeon/Glaceon in older gens; now stones), time-of-day (Espeon/Umbreon, Lycanroc forms), friendship (many), Tyrogue stat relations, Shedinja’s extra evolution, Inkay upside-down, Malamar; Gen VIII–IX special methods: Sirfetch’d (3 critical hits in one battle), Overqwil (Strong Style Barb Barrage 20 times), Basculegion (294+ recoil without fainting), Ursaluna (Peat Block during full moon), Gholdengo (999 Gimmighoul Coins), Annihilape (Rage Fist 20 times), Kingambit (defeat 3 Bisharp leaders), Dipplin (Syrupy Apple), Hydrapple (Dragon Cheer), Archaludon (Metal Alloy), Palafin (level 38 + form change), Urshifu (Tower of Darkness/Waters), Gimmighoul (coins trigger), and the new Legends Z-A / Champions methods (out of scope).
- PokeAPI `pokemon_evolution` carries multiple rows for the same target across `version_group_id` and `is_default` (e.g. Leafeon: locations in Gen IV/V/VII, Leaf Stone from Gen VIII; Milotic: beauty in Gen III/V, Prism Scale trade from Gen IV onward). **Choose the current game's row, not just the first** — the current-generation method matters for the game.
- Showdown’s evolution encoding is sufficient for a quick graph but not for a complete evolution UI: it covers 640/641 parents, uses prose `evoCondition` for 51 cases, and has all 3 Celestial/other special cases; Melmetal has no `prevo`. Reconcile with PokeAPI.

### G. Sprites
- PokeAPI/sprites is the broadest set, but **showdown GIFs are missing for sampled Gen IX DLC/special IDs** (1008 Miraidon, 1017 Ogerpon, 1024 Terapagos, 1025 Pecharunt) and per-game `versions/generation-ix/*` folders were not populated for sampled IDs. Default pixel, HOME and official artwork files exist for all sampled Gen IX IDs (906–1025 sample).
- Newer default pixel sprites for Gen VI+ are **community-made from Smogon** (see CONTRIBUTING_SPRITES), not official 96×96 assets; quality/style variance is a ticket-04 asset concern.
- Sprite licensing is TPC copyright regardless of repo CC0; see licence table.

### H. Bulbapedia manual-verification checklist
Direct Bulbapedia fetch is Cloudflare-blocked (403). Use `r.jina.ai/<URL>` or Wayback snapshots, sparingly, and record the snapshot date. Canonical pages to consult (not individually fetched in this pass; mark **unverified** until checked):

- [ ] [Bulbapedia:Copyrights](https://bulbapedia.bulbagarden.net/wiki/Bulbapedia:Copyrights) — **verified** (CC BY-NC-SA 2.5; Wayback snapshot 2026-12-02).
- [ ] List of Pokémon by National Pokédex number — confirm 1,025 and any post-Gen-IX additions.
- [ ] List of Pokémon with form differences — confirm 57 regional forms, form names, and whether event caps/totems are excluded.
- [ ] List of Legendary Pokémon / Mythical Pokémon / Ultra Beasts / Paradox Pokémon — classification rulings for ticket 01.
- [ ] List of moves — current move count, removed moves, Z/Max/G-Max inventory, “Vise Grip” spelling, Nihil Light status if relevant.
- [ ] List of Abilities — Embody Aspect variants, Z-A abilities, event abilities.
- [ ] List of items — item names (Leek/Health Feather), Z-Crystal inventory, evolution items, TMs.
- [ ] Evolution — special methods (Sirfetch’d, Overqwil, Basculegion, Ursaluna, Gholdengo, Archaludon, Dipplin/Hydrapple, Urshifu, etc.), version-dependent methods, and form-specific evolutions.
- [ ] List of event Pokémon / event-exclusive moves and abilities — event-only species, moves, abilities, and whether each is needed for “all species obtainable offline”.
- [ ] List of Pokémon by availability / version-exclusive Pokémon — DLC availability (Teal Mask / Indigo Disk) and unobtainable species in SV.
- [ ] Pokémon data structure / index number pages — only if importing raw game indices; not needed if using PokeAPI/Showdown IDs.

---

## 8. Unverified / open items from this pass

- **Bulbapedia body pages** other than Copyrights were **not individually fetched** (Cloudflare + Jina rate limit). The URLs above are canonical starting points; treat their specific contents as unverified until fetched via Wayback/Jina. The 403/Cloudflare block and Wayback availability were verified.
- **Showdown sprite licensing**: no separate per-sprite license file was found in the client repo; credits page names contributors but does not state a reuse license. Marked as unresolved IP/attribution risk.
- **msikma/pokesprite** Gen IX coverage and exact assets were not audited (ticket 04 owns asset survey).
- **Sprite coverage checks were sampled**, not exhaustive across all 1,025 IDs and 57 regional forms. PokeAPI provides an audit tool (`https://pokeapi.github.io/sprites/audit.html`) and `CONTRIBUTING_SPRITES.md` describes the full audit; run that for a definitive gap list.
- **PokeAPI post-Gen-IX data** (Legends Z-A / Mega Dimension / Champions) was observed structurally (version groups, 49 Mega forms, move 920, 8 abilities, method 12) but not exhaustively validated; it is out of scope and should be filtered.
- **Legendary/Mythical classification** was only spot-checked against PokeAPI flags; full Bulbapedia category comparison belongs to ticket 01.

---

## 9. Final recommendation (concise)

**Adopt a dual-source spine with Bulbapedia as tiebreaker:**

- **PokeAPI CSV snapshots (BSD-3-Clause, commit-pinned)** for species IDs, names, the 57 regional forms, base stats, types, abilities, items, evolution graph, and sprites. It is the only source with complete structural IDs and the richest evolution data.
- **Pokémon Showdown `data/` snapshots (MIT, commit-pinned)** for current-gen move/ability/item mechanics, complete SV+DLC learnsets with levels, per-DLC availability (`gen9predlc`/`gen9dlc1`/base), and event-move tagging (`9S`). Use PokeAPI as a learnset cross-check and strip Showdown’s CAP/non-dex/post-Scope entries.
- **Bulbapedia (CC BY-NC-SA 2.5)** as the human-verified tiebreaker for event-only content, special evolution conditions, DLC availability, form naming, Legendary/Mythical categories, and any disagreement. Respect attribution/non-commercial/share-alike and never bulk-scrape.
- **Build a reviewed overrides table** for the ~handful of known differences (Minior default, event abilities, Embody Aspect, Melmetal prevo, DLC learnset split, `visegrip`, event-only moves) rather than silently choosing a winner per field.
- **Validate automatically** with the checks in §6: counts, crosstab stats/types/abilities, learnset set/level diffs, evolution reciprocity, move/item referential integrity, slug/name collisions, sprite existence, and scope filters.
- **Licensing posture:** credit PokeAPI, Showdown/Smogon and its sprite contributors, Bulbapedia (if prose/tables are copied), and TPC; keep the project non-commercial and offline; do not redistribute game audio/cries. No data license removes the underlying Pokémon IP risk.

**One-line answer:** PokeAPI + Showdown + Bulbapedia, used as *structural spine*, *current-gen mechanics/learnset oracle*, and *manual tiebreaker* respectively — with frozen snapshots, explicit scope filters for post-Gen-IX/Mega/CAP/event content, and automated cross-source validation.
