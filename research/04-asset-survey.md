# 04 — 2.5D sprite, tileset, and audio source survey

**Ticket:** [04-asset-survey.md](https://github.com/Kedy1ykh/pokemon_world/issues/5)
**Researched:** 2026-12-18
**Status:** resolved (research only; no implementation, no assets added to the repo)

## Question

What art, tile, UI, and audio assets are realistically available for a 2.5D fan game covering all 1,025 species plus regional forms, and what are the licensing and consistency trade-offs?

## Method and confidence

- Every coverage number below was measured by direct HTTP requests against the live sources named in the table (PokeAPI API and `PokeAPI/sprites` raw files; `play.pokemonshowdown.com/sprites` directory listings; `PMDCollab/SpriteCollab` `tracker.json`; GitHub repo metadata). Counts are as of 2026-12-18 and will drift as projects update.
- License terms were read from the owning project's own files/pages wherever possible (linked below). Where a page blocked automated access (Cloudflare), I say so and mark the term **unverified** or cite the search-indexed snippet; those items must be re-checked by a human before shipping.
- **Not legal advice.** This is a technical and risk survey, not legal clearance. No one can "license" Pokémon characters or designs for this project: The Pokémon Company has not granted permission and says it is not in a position to review such requests (see Legal baseline).
- Scope guard respected: this file is the only artifact written by this ticket.

---

## TL;DR — recommended stance

1. **No asset path makes a Pokémon fan game legally cleared.** TPC's public position is that it does not grant permission to use Pokémon IP, and its site terms permit only personal, non-commercial home use. Fan-game use is therefore unlicensed derivative work; enforcement is selective, not absent. This blueprint should state that plainly and design for **risk management + substitutable asset packs**, not "safe assets".
2. **Battle sprites:** adopt the **Gen 5-style 96×96 pixel family** as the single battle/dex pixel style — `PokeAPI/sprites` `versions/generation-v/black-white/animated` (1,024/1,025 species + 61/61 regional entries, missing Xerneas #716) with the static `gen5` sprite as fallback, plus `other/showdown` fronts where animated art is missing. This is the only complete, animation-rich, style-consistent pixel-art family covering all species and regional forms. Alternate complete static family: Showdown `gen5` (1,025 + 60/61).
3. **Overworld Pokémon & portraits:** use **PMD SpriteCollab** (CC BY-NC 4.0, 8-direction animated overworld frames + 40×40 portraits; 966/1,026 overworld present, 1,026/1,026 portraits; 57/63 regional-form nodes have overworld sprites) **or**, if its chibi style clashes with the 2.5D diorama, commission 8–12 original overworld sprites for the vertical slice and use PMD only as a placeholder pack.
4. **Environment, UI, fonts, audio should be original or open-licensed**, not ripped. Use CC0/OFL/open packs as placeholders and build an original 2.5D diorama kit as the shipping look. Do not make Showdown battle backdrops, Essentials/community ripped tilesets, or official game music the backbone.
5. **Audio:** original/commissioned score + synthesized/original SFX (or CC0/CC-BY equivalents) is the only defensible plan. Official OSTs (including the tracks Showdown and PokéRogue host) and unlicensed remixes are high-risk. Cries are TPC audio; decide explicitly whether to accept that tier or synthesize original cries.
6. **Ship an asset manifest and credit screen**, with stable asset IDs and automated coverage checks, so any pack (sprites, overworld, audio) can be swapped or removed without breaking the game. This is also the takedown contingency.
7. **Minimum proof of the 2.5D look** is a one-biome vertical slice (art manifest in §9): ~40–60 environment tiles/props, 3–5 buildings, 16-frame player + 3 NPCs, 6–8 species sprites, 1 battle backdrop, 1 battle UI + Pokédex screen, 18 type icons, 1 OFL font, 4–5 music cues, 8–12 SFX, with tilt-shift/DoF, point-light shadows, depth-sorted billboards, and pixel-perfect scaling.

---

## 1. Legal baseline and fan-project risk

These are the primary statements that set the ceiling on everything else.

| Fact | Evidence | Implication |
|---|---|---|
| TPC says it cannot grant permission and asks that Pokémon IP not be used in or associated with a project "in any way". | [Pokémon Support: "Can I use Pokémon images or materials?"](https://support.pokemon.com/hc/en-us/articles/360000634094-Can-I-use-Pok%C3%A9mon-images-or-materials) (direct fetch blocked by Cloudflare; text verified via `r.jina.ai` mirror and the FR/ES versions of the same article) | There is no permission path for a PokéWorld fan game. Every canon asset is unlicensed. |
| pokemon.com Terms of Use: content is for "personal, noncommercial home use only"; users may not "modify, or create derivative works based on, the content"; "our policy is to decline use of our trademarks and copyrights." | [Terms of Use](https://www.pokemon.com/us/legal/terms-of-use) | Non-commercial fan distribution is not authorized; "non-commercial" is not a defense. |
| Legal Information: distribution of derivative works = royalty-free license **from the creator to Pokémon**; Pokémon's use of Fan Art "does not constitute a grant to Fan Art's creator to use the Pokémon intellectual property or Fan Art beyond a personal, noncommercial home use." | [Legal Information](https://www.pokemon.com/us/legal/information) | Fan art does not create a license back. "Personal, noncommercial home use" is the only use TPC frames as permissible. |
| Enforcement history: *Pokémon Uranium* pulled after ~1.5M downloads in 2016; *Pokémon Prism* received a Nintendo cease-and-desist dated Dec 21, 2016; the *Pokémon Essentials* kit/wiki was hit by a DMCA notice from Nintendo in 2018, taking down the Fandom wiki. | [Eurogamer on Uranium](https://www.eurogamer.net/and-thats-that-for-fan-game-pokemon-uranium), [Eurogamer 10-years-later](https://www.eurogamer.net/remembering-pokemon-uranium-fan-game-lives-on-10-years-later), [Prism C&D scan](https://archive.org/details/pokemon-prism-cease-desist), [GameRant on Essentials](https://gamerant.com/pokemon-essentials-game-shut-down-nintendo/), [The Verge](https://www.theverge.com/2018/8/29/17793044/pokemon-essentials-nintendo-takedown-fandom-wiki) | Takedowns have targeted both finished games and the tooling/assets ecosystem. Reputational/scale triggers matter, but the right to demand takedown exists regardless. |
| Nintendo/TPC sued Pocketpair (Palworld) in Sept 2024 — a **patent** suit, not a fan-game copyright suit. | [Nintendo news release, 2024-09-19](https://www.nintendo.co.jp/corporate/release/en/2024/240919.html) | Shows TPC/Nintendo litigate when commercial stakes are high; not direct precedent against free fan games, but a reminder that IP enforcement is multi-front. |
| Large browser fan games survive by remaining free with no monetization (PokéRogue; PokéRogue credits official BGM and game sprites, and its README says assets are licensed CC-BY-NC-SA-4.0 only "to the extent licensable and applicable"). | [PokéRogue README](https://github.com/pagefaultgames/pokerogue), [CREDITS.md](https://github.com/pagefaultgames/pokerogue/blob/main/CREDITS.md), [assets repo](https://github.com/pagefaultgames/pokerogue-assets) | Prior art proves technical feasibility and shows the community norm: free, credited, non-commercial, accepting unlicensed canon assets. It is not a license or a defense. |
| Community fan-game ecosystem treats attribution as mandatory and AI art as disallowed on major forums. | [Eevee Expo resource page notice](https://www.eeveeexpo.com/resources/767/) ("AI-generated content is not allowed on the forums per the Rules and Regulations", [rules](https://eeveeexpo.com/rules/)); huge credit stacks in [Pokémon Eclipse resource pack](https://www.eeveeexpo.com/resources/767/) | Attribution practice and community norms are strong, but they are not licenses from TPC. |

**Risk framing for the blueprint:**

- **No legal clearance.** Treat every canon Pokémon sprite, cry, official OST, type badge, and Pokémon UI motif as TPC/Nintendo IP used without permission. "Fan game, non-commercial" reduces visibility/monetization triggers, not legal exposure.
- **Ripped vs. community-made vs. original matters.** Ripped game rips (veekun rips, PKParaíso, The Spriters Resource, Essentials bundled graphics, Showdown Gen 5/6 backgrounds) are direct copies. Community-made Pokémon sprites (Smogon projects, PMD SpriteCollab, follower sprites) are original drawings **of** TPC characters — still derivative works of TPC IP, but they carry the artist's own non-commercial/attribution terms as an *additional* layer. Original/commissioned art of Pokémon characters is still derivative of TPC IP; it reduces "ripped files" exposure and improves consistency, but does not make it licensed.
- **Clean-room is the only zero-IP-risk path:** original creatures, original world, original name — i.e., not a Pokémon game. Keep that as a fallback branch in the asset design (swappable packs make it feasible), even if it is not the blueprint's chosen direction.
- **Branding:** the working title "PokéWorld" itself uses Pokémon trade dress/name; TPC's terms say it declines trademark use. That is a separate product/branding decision for the map, but the blueprint should flag it (e.g., neutral working title for any public build, or explicit acceptance of fan-project risk).

---

## 2. Species sprites and artwork

### 2.1 The PokeAPI data model (what "all species + regional forms" means operationally)

- PokeAPI `/pokemon-species` count = **1,025**; `/pokemon` count = **1,351**. The extra 326 are forms (Mega, Gigantamax, totem, caps, regional forms, etc.; max ID 10326 as of this check).
- **Regional forms in scope:** 60 entries carry `-alola`/`-galar`/`-hisui`/`-paldea`; adding `basculin-white-striped` (Hisui form without the suffix) gives **61 form entries** mapping to **56 regional-form species**: Alola 18, Galar 19, Hisui 17, Paldea 2 (Paldean Wooper + Tauros). PokeAPI also counts Totem Raticate, Alola Cap Pikachu, and three Paldean Tauros breeds as separate entries. IDs are 10091–10253 for these.
- Blueprint consequence: filter the 1,351 entries down to 1,025 species + 61 regional entries; **never rely on "all `/pokemon`"** (it would silently include out-of-scope Megas/Gmax/Tera forms).
- Source: [PokeAPI sprites README](https://github.com/PokeAPI/sprites/blob/master/README.md) (folder structure, resolutions, credits), live `pokeapi.co/api/v2` responses, and [PokeAPI repo LICENSE](https://github.com/PokeAPI/pokeapi/blob/master/LICENSE.md) (BSD-3-Clause-style code license; "Pokémon and Pokémon character names are trademarks of Nintendo").

### 2.2 Coverage matrix — measured

Legend: ✅ complete for in-scope set; numbers are `species/1,025` and `regional entries/61`. Verified by HTTP HEAD against the exact paths on 2026-12-18.

| Source / path | Species | Regional | Resolution & format | Front/back | Animation | License & attribution | Fan-project risk |
|---|---|---|---|---|---|---|---|
| **PokeAPI `sprites/pokemon/{id}.png`** (default Gen 5-style) | **1,025/1,025** | **61/61** | 96×96 PNG, 4-bit palette (e.g. Pikachu 597 B) | Front + back/shiny/female variants documented in README; spot-checked `back/25.png`, `shiny/25.png`, `female/25.png`, `back/10100.png` | Static | Repo `LICENCE.txt`: "**All image contents within are Copyright The Pokémon Company.** This repository is distributed under CC0 1.0 Universal." Credits Smogon, KingOfThe-X-Roads, DoveKyle, FallenDeity, Caruban/Lucidious89. | High: TPC copyright. The repo-level CC0 claim cannot license TPC images. |
| **PokeAPI `other/official-artwork/{id}.png`** | **1,025/1,025** | **61/61** | 475×475 PNG RGBA (~128 KiB avg → ~169 MiB for 1,351) | Front only (+ custom shiny) | Static | Same TPC copyright; custom shiny art credited to DevMike123, JoseBaGra, Pokétwo in README. | High (TPC; official illustrations). |
| **PokeAPI `other/home/{id}.png`** | **1,025/1,025** | **61/61** | 512×512 PNG RGBA (~122 KiB avg → ~161 MiB) | Front, female, shiny, shiny-female | Static | TPC copyright; "rendered by FallenDeity from original game assets" per README. | High (TPC; official 3D renders). |
| **PokeAPI `versions/generation-v/black-white/animated/{id}.gif`** | **1,024/1,025** (missing #716 Xerneas) | **61/61** | GIF, variable (Pikachu 50×46; ~58 KiB avg → ~76 MiB) | Front + back/shiny/female variants; spot-checked back/shiny | Animated | TPC copyright (community Gen 5-style animated sprites for Gen 6–9 per credits; animated pack credit: Caruban, Lucidious89 & contributors, Eevee Expo resource 1544). | High: TPC + community credits. |
| **PokeAPI `other/showdown/{id}.gif`** | **1,011/1,025** (missing 14 Gen 9: #990–995 Iron Treads/Bundle/Hands/Jugulis/Moth/Thorns, #1006 Iron Valiant, #1008 Miraidon, #1010 Iron Leaves, #1017 Ogerpon, #1022 Iron Boulder, #1023 Iron Crown, #1024 Terapagos, #1025 Pecharunt) | **61/61** | GIF, ~64 KiB avg → ~84 MiB front-only | Front + back + shiny (spot-checked `back/25.gif`) | Animated | Smogon community designs; TPC copyright; PokeAPI credits Smogon. | High. |
| **PokeAPI `versions/…` game sets** (SwSh, BDSP, LA, SV, Champions, icons, types) | All species (per-game folders) | Forms included | Gen 8–9 512×512 WebP (Champions animated), menu icons 68–128 px, type badges 200×40, type symbols 60×60 | Game-dependent | Static except Champions WebP; some Gen 7 GIFs | TPC copyright. | High. |
| **Showdown `sprites/gen5/{name}.png`** | **1,025/1,025** | **60/61** (Totem Raticate absent) | 96×96 PNG, palette | Front; `gen5-back/` exists | Static | No standalone asset license; README says `/sprites/` excluded from client repo. PokeAPI says Smogon allowed use of custom B&W-style sprites for IDs > 650. | High; community-created portion needs credit/permission. |
| **Showdown `sprites/ani/{name}.gif`** | **1,011/1,025** (same 14 Gen 9 gaps) | **60/61** | GIF variable (Pikachu 60×60; Raichu-Alola 92×93) | Front; `ani-back/`, `ani-shiny/` exist | Animated | Same as above. | High. |
| **Showdown `sprites/dex/{name}.png`** | **988/1,025** (37 missing: e.g. Clobbopus, Grapploct, Sinistea, Hattena, Hattrem, Impidimp, Morgrem, Grimmsnarl, Obstagoon, Perrserker, Cursola, Sirfetch'd, Milcery, Falinks, Pincurchin, Snom, Frosmoth, Duraludon, Zacian, Zamazenta, Eternatus, Kubfu, Urshifu, Zarude, Regieleki, Regidrago, Glastrier, Spectrier, Calyrex, Overqwil, Enamorus, Gouging Fire, Raging Bolt, Iron Boulder, Iron Crown, Terapagos, Pecharunt) | **34/61** (missing many Galar/Hisui forms + White-Striped Basculin) | 120×120 (Pikachu) / 128×128 (Raichu-Alola) PNG | Front only | Static | No asset license; TPC + community. | Medium-high; incomplete. |
| **Showdown `sprites/home/{name}.png`** | **1,025/1,025** | **60/61** | 192×192 PNG (Pikachu 14.6 KiB) | Front only | Static | Home renders; TPC. | High. |
| **Showdown built-in trainers/typeicons/itemicons/bwicons/gen6bgs** | — | — | Trainers (variable), typeicons 19 PNG (18 types + Stellar), types 40 incl. Tera, itemicons 581, bwicons 748, gen6bgs 24 battle backdrops | — | — | Trainers page: "**Credit must be given to the appropriate artist if used elsewhere. DO NOT EDIT without permission.**" Backdrops credited to Kyle Dove, Andrew Goodsell, Daniel Kong, Jessica Valencia, Vivian Zou, Quanyails on [Showdown credits](https://pokemonshowdown.com/credits); **no explicit reuse license found (unverified)**. | High. |
| **PMD SpriteCollab** (`sprite/`, `portrait/`) | Overworld **966/1,026** entries; portraits **1,026/1,026** | **57/63** regional nodes overworld; **63/63** portraits | Overworld: per-animation PNG sheets (e.g. Walk 6 frames × 8 directions of 40×40; Idle 40×40 frames; `*-Offsets.png`, `*-Shadow.png`, `AnimData.xml`); portraits 40×40 PNG | 8-direction overworld; front portraits | Animated overworld (Walk, Attack, etc.); dialogue portraits with many emotions | **CC BY-NC 4.0** ([LICENSE.md](https://github.com/PMDCollab/SpriteCollab/blob/master/LICENSE.md)); submission policy requires non-commercial + appropriate credit; per-species `credits.txt`/`tracker.json`; policy forbids modifying official Chunsoft sprites and adding unofficial Pokémon/forms. | Medium-high: artist terms are real, but characters are TPC IP; "Alt"/custom forms exist and must be filtered out for canon scope. |
| **Community follower/overworld sprite packs** (princess-pheonix, SageDeoxys, Wolfang62, Larry Turbo, etc.; Gen 1–8 used across fan games) | No complete Gen 9 set found; per-artist packs | Partial | Typically RPG Maker character sheets / static or 4-dir | Front-side | Some | Scattered per-artist credit rules; **no central license**; see credit stack in [Pokémon Eclipse pack](https://www.eeveeexpo.com/resources/767/). | High + fragmented attribution. |
| **Official artwork elsewhere** (Bulbapedia, PKParaíso, etc.) | Complete by definition | Complete | Various | — | — | TPC; Bulbapedia images are non-free; PKParaíso = rips. | High. Do not bulk-copy. |
| **Original / commissioned / AI-generated** | Depends on scope | — | Any | Any | Any | Original art of Pokémon characters is still derivative of TPC; AI outputs have thin/no copyright protection (see §7). | IP risk remains; AI adds authorship/quality/policy risk. |

**Per-source fan risk in one line:** PokeAPI/Showdown/PMD/community packs are all usable *only* as unlicensed fan-project material; their repo licenses govern the repository/community contributions, not TPC's characters or game rips. PokeAPI's `LICENCE.txt` is the clearest: images are TPC's, repo code/aggregation is CC0.

### 2.3 Style consistency and resolution findings

- **Gen 5-style 96×96 static** is the most style-consistent complete pixel family (official B&W sprites for Gen 1–5; Smogon community Gen 5-style for IDs > 650; Gen 6–9 back/default from community contributors). Animation is **not uniform**: PokeAPI has 1,024/1,025 animated and 61/61 regional animated; Showdown `ani` has 1,011/1,025 + 60/61. Gaps are concentrated in Gen 9 DLC/Paradox species plus Xerneas (#716 animated) and Totem Raticate.
- **Mix at your peril:** official artwork (475 px, painted) and HOME (512 px, 3D render) are not pixel art; using them as battle sprites next to 96 px sprites breaks the "colored 2.5D pixel art" look and creates scale/lighting mismatches. Use them only for menus/Pokédex hero art/title art, or not at all.
- **PMD SpriteCollab** is internally consistent but a different style (Mystery Dungeon chibi, 40×40, 8-direction overworld). It is ideal for top-down/2.5D overworld Pokémon + dialogue portraits, less so as battle sprites.
- **Front/back:** PokeAPI default, `other/showdown`, and Showdown `gen5`/`ani` all have back variants (verified samples). Official artwork, HOME, and PMD portraits are front-only.
- **Showdown `dex` is incomplete** (988 species, 34/61 forms); do not use it as the icon source without a fallback. PokeAPI's per-game icon sets and `home`/default sprites are more complete.

### 2.4 Payload reality (offline, desktop-first browser)

Measured/estimated on 2026-12-18:

| Asset set | Repo/pack size | Estimate for 1,351 entries |
|---|---|---|
| `PokeAPI/sprites` repo metadata | **27,777,246 KB (~26.5 GB)** — includes history; GiHub license field `NOASSERTION` | not shippable; clone/download selected folders |
| Showdown full `sprites.zip` ([index](https://play.pokemonshowdown.com/sprites/)) | **893,043,651 bytes (~852 MiB)** | too large for a default bundle |
| PokeAPI default 96×96 | avg ~1.2 KiB | **~1.6 MiB** |
| PokeAPI `other/showdown` GIFs (front) | avg ~63.6 KiB | **~84 MiB** |
| PokeAPI Gen 5 animated GIFs (front) | avg ~57.8 KiB | **~76 MiB** |
| PokeAPI official artwork 475 px | avg ~128 KiB | **~169 MiB** |
| PokeAPI HOME 512 px | avg ~122 KiB | **~161 MiB** |
| PMD SpriteCollab repo metadata | 2,008,807 KB (~1.9 GiB) | trim to Idle+Walk+portrait set |
| PokéRogue assets repo metadata | 1,695,343 KB (~1.6 GiB) | reference only |

**Blueprint implication:** the complete *static* battle/dex sprite set is tiny (~2 MiB); *animated* sets are ~75–85 MiB; high-res artwork/renders are 160–170 MiB each; full packs are 0.9–26 GB. Bundle the small sets, lazy-load or make hi-res art an optional/offline sidecar pack, and never plan to ship "the whole sprite repo".

---

## 3. Overworld Pokémon sprites and portraits

**PMD SpriteCollab** ([site](https://sprites.pmdcollab.org/), [repo](https://github.com/PMDCollab/SpriteCollab), [README](https://github.com/PMDCollab/SpriteCollab/blob/master/README.md), [LICENSE](https://github.com/PMDCollab/SpriteCollab/blob/master/LICENSE.md)) is the only large, consistently licensed, all-species overworld + portrait source found.

- **Coverage (tracker.json counted):** 1,026 top-level entries (#0000 + 1,025 species). 966 have overworld sprites marked present (`sprite_complete >= 1`); 60 do not (e.g. Simisear #514, #516, #520, #522, #523, #538, #558, #564, #565, #591, #592, #593, #616, #618, #626, #668, #683, #732, #733, #735, #756, #765, #839, #865, #866, #868, #870, #874, #879, #883, #893, #917, #929, #931, #942–#950, #954, #956, #968, #973, #986, #990, #993, #999, #1001–#1003, #1008, #1014, #1020–#1023, #1025). Portraits: 1,026/1,026. Regional-form nodes: 63; overworld 57/63; portraits 63/63. (Some missing overworld entries have a `sprite_link` pending; check the tracker before promising coverage.)
- **Specs:** overworld is 8-direction, per-animation PNG sheets (e.g. `Walk-Anim.png` 240×320 = 6 frames × 8 rows of 40×40; `Idle-Anim.png`; plus `AnimData.xml` with frame durations, `*-Offsets.png`, `*-Shadow.png`); portraits are 40×40 PNG per emotion under `portrait/{species}/{Emotion}.png`; per-species `credits.txt` lists authors. PMD-style animations include Walk, Attack, Idle, Sleep, Hurt, Faint, etc.
- **License / terms:** **CC BY-NC 4.0**; submission policy: "as long as the work is `non-commercial` and `appropriate credit` is given"; no modification/overwriting of official Chunsoft portraits/sprites (shinies excepted); no unofficial Pokémon/forms. Per-species credits are in `credits.txt` / `tracker.json`.
- **Risk:** non-commercial + attribution is satisfiable for this project, but the sprites depict TPC characters, so it is still unlicensed derivative work. Also, the tracker contains alternate/AltColor/beta/custom entries; filter to canon forms in scope. Style is Mystery Dungeon, not mainline 2.5D diorama; decide whether the chibi overworld look is acceptable or use it as placeholder.
- **Follower sprites (community):** Gen 1–8 overworld follower sprites circulate via Eevee Expo/Relic Castle packs (credits: princess-pheonix, SageDeoxys, Wolfang62, Larry Turbo, etc. — see [Pokémon Eclipse credits](https://www.eeveeexpo.com/resources/767/)). No complete Gen 9 set, no central license, and per-artist terms vary. Treat as **fragmented, attribution-heavy, unverified**; useful only if a specific artist's pack is confirmed.
- **Alternative to per-species overworld art:** render only encounter triggers (grass rustle / sparkle / shadow) in the open world and show Pokémon in battle/dex; this removes 1,025 overworld sprites from the critical path. If the 2.5D look needs visible Pokémon, limit to a biome roster (8–20 species) in the vertical slice.

---

## 4. Overworld tilesets, environment, and 2.5D depth

### 4.1 Sources and terms

| Source | What it offers | License / attribution (as verified) | Suitability & risk |
|---|---|---|---|
| **Community Pokémon-style tilesets** — Ekat, Magiscarf, Kyle-Dove/kyledove, princess-phoenix, etc. | Gen 3–5-style towns, routes, interiors, trees, buildings; widely used in RPG Maker fan games | **Ekat's Tiny Interiors:** "free for use for non-commercial projects"; credit Ekat + Heartlessdragoon ([Pokémon Eclipse resource](https://www.eeveeexpo.com/resources/767/)). **Kyledove** (own resource post): "don't forget to give the proper credits… I'd rather people not edit/recolour my sprites — ask me case by case" ([Eevee Expo](https://eeveeexpo.com/resources/942/)); a Chinese mirror of an ORAS thread quotes him as free for non-profit fan works (secondary, **unverified**). **Magiscarf**: public tileset, "all credit goes to Magiscarf" ([PokeCommunity conversion thread](https://www.pokecommunity.com/threads/magiscarfs-public-tileset-converted-to-rpgxp.433073/)); artist's own terms not located (**unverified**). **Princess-Phoenix / Kyle-Dove battle backgrounds** appear in fan packs credited as "ripped from Pokémon Showdown" (**unverified**). | **Style match is excellent; legal/attribution risk high and fragmented.** Many are edits/derivatives of ripped Gen 3/4 tiles. No single license; permission must be confirmed artist-by-artist. Best used only as a prototype reference, not as the shipping backbone. |
| **Pokémon Essentials** (RPG Maker XP kit) | Huge prepackaged set of tiles, sprites, UI, music; reference architecture for a Pokémon-like game | Kit code/art licensed **CC BY-NC-SA 4.0** ([mirror README](https://github.com/synaestheory/essentials)); but README states it "comes bundled with data and graphics extracted from the Pokémon series of video games" and "any use of this copyrighted property is at your own legal risk." Wiki/kit were hit by Nintendo DMCA in 2018. Current community guidelines page was Cloudflare-blocked (**unverified**): [PokeCommunity guidelines](https://www.pokecommunity.com/threads/pok%C3%A9mon-essentials-guidelines-updated-june-2026.414658/). | Cannot ship its bundled graphics: they are game rips + TPC copyright. Useful as a feature/UX reference and as a lesson in takedown risk. |
| **OpenGameArt "Pokemon-inspired 16x16 tiles"** (Red_Voxel) | Small 16×16 top-down tilemap (grass, trees, tall grass, mailbox), DawnBringer32 palette | **CC-BY-SA 3.0** on the page (attribution: RedVoxel; one comment says CC0 — the license field says CC-BY-SA 3.0, treat as **CC-BY-SA 3.0**); [page](https://opengameart.org/content/pokemon-inspired-16x16-tiles) | Safe, tiny; style is a reasonable placeholder, not a full world kit. Share-alike on adaptations. |
| **Liberated Pixel Cup (LPC) base assets** | 32×32 overhead tiles (terrain, trees, buildings, characters, monsters); style guide + huge compatible ecosystem | **CC-BY-SA 3.0 + GPL 3.0** dual; some Sharm/Redshrike assets additionally CC-BY 3.0 with anti-DRM waiver ([project](https://lpc.opengameart.org/), [OGA page](https://opengameart.org/content/liberated-pixel-cup-lpc-base-assets-sprites-map-tiles)) | Strong, genuinely open-licensed fallback kit for prototype/slice. 32×32, 16-bit overhead look; not Pokémon-style; share-alike obligations if adapted. Attribution to all CREDITS.TXT authors. |
| **Kenney packs** — Tiny Town, Roguelike/RPG, UI Pack, Interface Sounds, Music Jingles | 16×16 tiny town tiles (130 assets), characters, UI, audio | **CC0 1.0**; attribution not required ([Tiny Town](https://kenney.nl/assets/tiny-town), [Music Jingles](https://kenney.nl/assets/music-jingles), [support](https://kenney.nl/support)) | Zero legal friction; ideal throwaway placeholder. 16×16 tiny style is far from the target look, so not a final art solution. |
| **Sprout Lands** (Cup Nooble) | 16-bit pastel farm tiles, characters, animals, UI pack; 4-dir walk animations in premium | **Free version:** non-commercial only, no redistribution/resale, credit Cup Nooble/link. **Premium ($3.99+):** commercial or non-commercial, no resale/redistribution; credit asked ([page](https://cupnooble.itch.io/sprout-lands-asset-pack)) | Usable as a non-commercial placeholder or prototype (credit required). Style is cute pastel farm — not Pokémon/2.5D; share-alike not required. |
| **Tiny Swords** (Pixel Frog) | 64×64 grid terrain with elevation/stairs, water, shadows, animated bushes/rocks, buildings, units, UI frames, particles | Free pack: personal & commercial OK, credit optional; **may not redistribute/resell/repackage**; old version explicitly **CC0** ([page](https://pixelfrog-assets.itch.io/tiny-swords)) | Excellent for prototyping 2.5D depth (elevation + shadows) and UI frames; fantasy-RTS style, not Pokémon. No-redistribution clause makes it a bad fit for an open-asset-pack design, fine as compiled placeholder. |
| **Tuxemon** | Open-source monster RPG project: 393 monsters, 208 NPC sprites, 223 items; Tiled maps | Code **GPLv3** ([repo](https://github.com/Tuxemon/Tuxemon)); contributions/art under **CC BY-SA 4.0** per project policy ([wiki](https://wiki.tuxemon.org/index.php?title=Game_Bible)) | Reference architecture + a genuinely open alternative game; assets are original monsters, not Pokémon, and share-alike. Not a drop-in Pokémon look. |
| **LimeZu Modern Interiors** | High-quality 16×16 interiors/tilesets | Paid "Complete Version" license; credits required; free version exists with restrictions; **terms not fully verified here** (search/secondary sources) | Good quality if budget allows; must purchase and follow per-tier terms; not Pokémon style. |
| **Game-icons.net, Twemoji, OpenMoji, Kenney UI** | UI/status/element icons | game-icons **CC BY 3.0** (credit author + site); Twemoji graphics **CC-BY 4.0**; OpenMoji **CC BY-SA 4.0**; Kenney **CC0** | Zero-friction icon fallbacks. Type badges are better done as original 18 badges for cohesive UI. |
| **Original/commissioned tileset** | Exact target look: colored 2.5D diorama, biome-specific | Contract/commission terms (work-for-hire or broad license); credit as agreed | **Recommended shipping path.** No third-party license stacking; the only remaining issue is Pokémon IP in any Pokémon assets, not the environment art. |

### 4.2 2.5D depth techniques (what "HD-2D-style" means and how to build it in a browser)

The reference look is Square Enix's **"HD-2D"** (Octopath Traveler): pixel-art characters and billboards in fully 3D environments with modern post-processing ([HD-2D, Wikipedia](https://en.wikipedia.org/wiki/HD-2D); [Octopath Traveler](https://en.wikipedia.org/wiki/Octopath_Traveler)). Wikipedia's summary of the style:

- 2D pixel-art sprites + **billboard** sprites placed in 3D;
- **point light** casting character/prop shadows;
- **tilt-shift, depth of field, bloom, volumetric lighting/fog, particles, parallax**;
- "diorama" look, camera work more complex than classic 2.5D.

Important naming/legal note: **Square Enix coined and trademarked the term "HD-2D"/"HD2D"** (filings in Europe/Japan, Jan 2019) but, per Wikipedia, **does not own the overall art style**. Recommendation: describe the look as "2.5D pixel art" in the blueprint and avoid "HD-2D" as product branding; do not copy Octopath assets/camera staging wholesale.

**Technique menu for the blueprint (engine-agnostic; to be reconciled with ticket 05):**

1. **True 3D diorama (closest to HD-2D):** Three.js orthographic or narrow-FOV camera; ground as a 3D mesh/tiled plane; buildings/props as low-poly blocks with pixel textures or alpha cutouts; characters/Pokémon as camera-facing billboards with `NearestFilter` textures; point light + shadow map; post-processing chain (tilt-shift, DoF, bloom); depth-sorted transparency. Reference primitives: [OrthographicCamera](https://github.com/mrdoob/three.js/blob/dev/src/cameras/OrthographicCamera.js), [Sprite](https://github.com/mrdoob/three.js/blob/dev/src/objects/Sprite.js), [HorizontalTiltShiftShader](https://github.com/mrdoob/three.js/blob/dev/examples/jsm/shaders/HorizontalTiltShiftShader.js), [VerticalTiltShiftShader](https://github.com/mrdoob/three.js/blob/dev/examples/jsm/shaders/VerticalTiltShiftShader.js), [tilt-shift example](https://threejs.org/examples/#webgl_postprocessing_tilt_shift).
2. **2.5D layered 2D (cheaper, robust):** orthographic tilemap with depth-sorted sprites (Phaser's Display List sorts by `depth`; set higher depth for closer objects — [Phaser guide](https://phaser.io/oss/docs/phaser/concepts/gameobjects/display-list)), parallax backdrops, drop/contact shadows, ambient occlusion sprites, and optional 2D normal-mapped lighting. Good fallback if 3D world cost threatens scope.
3. **Hybrid:** 2D tilemap for gameplay grid + 3D depth corridor for elevation/cliffs, or 3D ground with 2D cutout props; use depth-of-field/tilt-shift to sell the diorama.
4. **Dynamic 2D lighting:** generate normal/parallax/specular/occlusion maps from pixel art with **Laigter** (GPLv3; [repo](https://github.com/azagaya/laigter)) and feed to a 2D lighting shader or Three.js normal-mapped material. Optional for the slice; doubles art processing cost.
5. **Tooling licenses:** [Tiled](https://www.mapeditor.org/) map editor is GPL-2.0+ / BSD-2-Clause (per Debian metadata); [Aseprite](https://aseprite.org/faq/) is paid ($19.99 minimum, proprietary EULA since Aug 2016; assets you make are yours/commercial OK); [LibreSprite](https://libresprite.github.io/) is a free GPL fork; [Piskel](https://github.com/piskelapp/piskel) is Apache-2.0.

**Asset implications of 2.5D that differ from flat 2D (fold into the art plan):**

- Separate **tileable ground textures** (16×16 or 32×32 at 2–4× integer zoom) from **props** (alpha cutouts or 3D blocks); tall objects need **occlusion** (canopy/top pieces) and **shadow masks**.
- Elevation/stairs/water edges need matching tile sets (see Tiny Swords for a good pattern to imitate).
- Character/Pokémon sprites need consistent **pixels-per-world-unit** and a fixed facing convention; 8-direction is expensive, 4-direction or front-billboard is cheaper.
- Battle screens can stay 2D layered (backdrop + platforms + 96×96 sprites + UI) — the 2.5D look is carried mostly by the overworld and post-processing; don't gold-plate battle backdrops.
- Post-processing and pixel-perfect scaling must preserve crisp pixels (nearest filtering, integer scale), or the "pixel art" identity is lost.

---

## 5. UI assets: fonts, icons, type icons, battle backgrounds, item icons

### 5.1 Fonts

| Font | License | Notes |
|---|---|---|
| **Press Start 2P** | SIL OFL 1.1 ([OFL.txt](https://github.com/google/fonts/blob/main/ofl/pressstart2p/OFL.txt)) | 8-bit arcade look; wide; good for headings/title. |
| **Silkscreen** | SIL OFL 1.1 ([OFL.txt](https://github.com/google/fonts/blob/main/ofl/silkscreen/OFL.txt)) | Clean small pixel UI font; good for menus/Pokédex body. |
| **Pixelify Sans** | SIL OFL 1.1 ([OFL.txt](https://github.com/google/fonts/blob/main/ofl/pixelifysans/OFL.txt)) | Readable pixel sans; good for longer text/dialogue. |
| **VT323** | SIL OFL 1.1 ([OFL.txt](https://github.com/google/fonts/blob/main/ofl/vt323/OFL.txt)) | Terminal pixel font; larger x-height; debug/UI alternative. |
| **DotGothic16** | SIL OFL 1.1 ([OFL.txt](https://github.com/google/fonts/blob/main/ofl/dotgothic16/OFL.txt)) | Japanese pixel font with Latin coverage; useful if JP glyphs ever needed. |
| **Pixel Operator** (Jayvee Enaguas) | CC0 1.0 per font listing ([WhatFontIs](https://www.whatfontis.com/FF_Pixel-Operator-Mono-HB-81.font)); **verify license file at source before shipping** | Good mono pixel alternative. |
| **Pokémon GB / "Pokemon" replica fonts** | Fontspace lists "Freeware" ([Pokemon GB](https://www.fontspace.com/pokemon-gb-font-f9621)); not an open license; fan replica of game font | **Avoid.** Replicating the game's typeface is an extra TPC-adjacent risk and unnecessary with OFL fonts. |

Recommendation: one OFL family (Pixelify Sans or Silkscreen for body, Press Start 2P for headings), self-hosted WOFF2, OFL text included in credits. OFL permits bundling/modification but reserves font names; don't rename issues.

### 5.2 Icons, type icons, items, battle backgrounds

- **Type icons (18 types; no Stellar/Tera needed):** available from **PokeAPI `sprites/types/…`** (per-game badges, e.g. Gen 9 200×40 PNG, symbol 60×60) and **Showdown `typeicons/`** (18 standard + Stellar, 32×14-ish PNG) — both are TPC designs and **copyrighted**. Recommendation: draw **18 original type badges** matching the game's UI (a small, bounded art task; ~18 glyphs in 2–3 sizes) — low cost, consistent, removes one TPC-art dependency. If using canon badges, treat as Tier-1 risk and credit TPC (credits are not a license).
- **Item icons:** PokeAPI `sprites/items/` (30×30 and 24×24 PNG); Showdown `itemicons/` 581 files; both TPC. Held items/berries could be a large set; slice only needs a handful (e.g. 6–10 held items + berries), so **original simple icons** are feasible for the slice; a full 1,000-item icon set would realistically lean on PokeAPI item sprites (Tier 1).
- **Battle backgrounds:** Showdown `gen6bgs/` has 24 backdrops (JPG/PNG: meadow, forest, city, beach, caves, desert, library, etc.), credited on [Showdown credits](https://pokemonshowdown.com/credits) to Kyle Dove, Andrew Goodsell, Daniel Kong, Jessica Valencia, Vivian Zou, Quanyails, and others. **No explicit reuse license found** (unverified); these are a mix of game-derived and community art. Do **not** ship them as the backbone. Build **original biome backdrops** (6–10 for the slice; 1 per major biome archetype) — moderate one-off art cost, strong visual return, no third-party claim. Open-license CC0/CC-BY backdrop art from OpenGameArt can serve as placeholder.
- **UI kits:** Kenney UI Pack / RPG UI (CC0) as placeholder panels; game-icons.net (CC BY 3.0) for generic glyphs (bag, save, settings, quest markers); Twemoji (CC-BY 4.0) / OpenMoji (CC BY-SA 4.0) for elemental pictograms if not hand-drawn. Original 9-slice pixel panels + OFL font are recommended for the final look. **Do not reuse Showdown's client code/UI**: client is AGPLv3 (assets excluded from repo; `/sprites/` and `/audio/` are not in the client repo — [README](https://github.com/smogon/pokemon-showdown-client)); server is MIT ([LICENSE](https://github.com/smogon/pokemon-showdown/blob/master/LICENSE)). CSS/HTML layouts aren't the risk; copied Pokémon art is.
- **PokeAPI type coverage note:** type badge sets exist for Gen 3–9 + Champions, including Tera/Stellar (out of scope). Use a single generation's set for consistency if using canon badges.

---

## 6. Audio: music and SFX

### 6.1 What exists and its status

| Source | Content | Terms (verified) | Risk / suitability |
|---|---|---|---|
| **Official game music** (Showdown `/audio/` dir; PokéRogue BGM credits) | Showdown hosts official battle BGM across BW, BW2, DPPt, HGSS, ORAS, SM, XY, Colosseum, XD (mp3+ogg) plus cries; PokéRogue credits official OSTs from PMD Explorers of Sky, BW, BW2, HGSS, XY, ORAS, SM, USUM, SwSh, Legends: Arceus, SV + custom tracks. | No license; TPC/Nintendo/Game Freak music. Showdown's own forum thread calls adding music "a huge copyright liability" ([Smogon thread](https://www.smogon.com/forums/threads/import-background-music-through-youtube-playlists-soundcloud.3713150/)); PokéRogue labels assets CC-BY-NC-SA "to the extent licensable." | **High risk; do not ship official OSTs.** Widely used by fan games, but it is direct copying of commercial music. |
| **Fan remixes / community OSTs** | GlitchxCity, Vetrom, Pokémon Reborn OST, Insurgence (Matt Solomon), Uranium (Emdasche, Alex Naveira), etc. | Copyright their composers; no formal open license found. Community threads say credit is expected and artists are "happy to allow" credit in fan games ([PokeCommunity thread](https://www.pokecommunity.com/threads/what-kinds-of-music-am-i-allowed-to-use-for-my-fangame.540032/) — search-indexed; direct fetch blocked, **unverified** as a general rule). Reborn staff state plainly: "We can't use the official game's soundtracks, because that's against Nintendo (and the law)…" ([Reborn thread](https://www.rebornevo.com/forums/topic/17170-soundtrack/)). | Medium: remixes are derivative of TPC music; original fan compositions are the composer's copyright. **Get explicit written permission** per track, or commission original music. |
| **Open-license music libraries** | OpenGameArt music (CC0/CC-BY/CC-BY-SA/OGA-BY per asset), Incompetech (CC BY 4.0), Pixabay audio (Pixabay Content License), Free Music Archive/ccMixter (per-track CC) | Incompetech: Creative Commons free with credit (CC BY 4.0) or paid Standard license ([licenses](https://incompetech.com/music/royalty-free/licenses/), [FAQ](https://incompetech.com/music/royalty-free/faq.html)). Pixabay: free, no attribution required, may modify; no standalone resale, no trademark use ([license summary](https://pixabay.com/service/license-summary/)). OpenGameArt: check each asset's listed license. | **Recommended fallback / prototyping.** Quality/style hit-or-miss for "Pokémon-like" adventure; avoid NC tracks only if the project ever monetizes (it should not). Track attribution precisely. |
| **Open-license SFX** | Kenney Interface Sounds / Impact Sounds / Sci-fi Sounds; OpenGameArt SFX; Freesound | Kenney: **CC0** ([Music Jingles page](https://kenney.nl/assets/music-jingles), support page confirms all assets CC0/no attribution). Freesound: each sound is CC0, CC-BY 4.0, or CC-BY-NC 4.0 (legacy Sampling+); attribution required for BY; check per sound ([FAQ](https://freesound.org/help/faq/)). | **Recommended.** Freesound is per-file license hygiene; prefer CC0 where possible. |
| **Procedural/synth SFX** | jsfxr (8-bit SFX generator based on sfxr) | **Unlicense** ([jsfxr](https://github.com/chr15m/jsfxr)) | **Recommended for placeholder and UI/retro SFX**; zero licensing friction; outputs are yours. |
| **Pokémon cries** | PokeAPI/cries: all Gen 1–9 in `.ogg`, `latest` and `legacy` variants; sourced from Showdown, Veekun, The Sounds Resource ([README](https://github.com/PokeAPI/cries/blob/main/README.md)) | TPC audio; no license. Same for Showdown `/audio/cries/`. | **High risk (direct TPC audio).** Decision for blueprint: accept as Tier-1 fan-project risk (cries are iconic; fan games all use them) **or** synthesize original "creature voice" cues per species/type. There is no middle ground of "licensed cries." |
| **Offline/asset playback notes** | Audio must work offline; HTML5 audio/WebAudio; OGG preferred; preload small SFX; stream/crossfade music. | — | Keep music as OGG/Opus; a vertical slice needs 4–5 loops + stingers (~3–8 MB each). |

### 6.2 Recommended audio stance

- **Music:** Commission or compose **original** music for the shipping blueprint (a modest set of motifs: title, town, route/biome, wild battle, trainer battle, legendary encounter, victory, Pokémon Center). This is the single highest-leverage "original" investment: it removes direct OST copying, gives the game an identity, and avoids the remix-permission maze. Use Incompetech/OpenGameArt/Pixabay only as prototypes/placeholders; keep a track-level attribution ledger.
- **SFX:** Original/synthesized + Kenney CC0/Freesound CC0; UI clicks, menu, footsteps, encounter whoosh, ball throw/shake/click, hit/status, level-up, heal, item get.
- **Cries:** decide at blueprint level; if risk tolerance is low, use synthesized per-species "voice" derived from type/size/body traits (original audio) and reserve canon cries for an optional pack; if accepted, PokeAPI cries give complete coverage with no attribution beyond TPC.
- **Fan compositions:** only with **written permission** from the composer and a clear statement about remix-of-official-melody vs. original composition; avoid tracks that quote official melodies unless the composer has rights.

---

## 7. Original, commissioned, and AI-generated options

- **Commissioned original art/music** is a proven fan-game pipeline: PokéRogue credits paid commissions for backgrounds (Squip) and trainer/portrait art (pkmn_realidea), plus a logo commission (Gonstar), and dedicated composers for custom biome tracks ([CREDITS.md](https://github.com/pagefaultgames/pokerogue/blob/main/CREDITS.md)). Pricing was not surveyed here; get quotes. Contract terms should cover: scope, exclusivity, credit, right to use in a free fan project, and what happens on takedown. Original art of Pokémon characters remains derivative of TPC IP.
- **Original assets for non-Pokémon elements** (tiles, props, backgrounds, UI, type badges, music, SFX, human trainers/NPCs, logos) can be fully original and carry no TPC copyright — this is where the project can actually be "clean".
- **AI-generated content — legal and community status:**
  - U.S. Copyright Office, Part 2 (Jan 29, 2025): generative AI outputs are protectable **only where a human author determined sufficient expressive elements**; "not the mere provision of prompts"; AI assistance or inclusion of AI material in a larger human work does not bar copyrightability ([USCO AI page](https://www.copyright.gov/ai/), [NewsNet 1060](https://www.copyright.gov/newsnet/2025/1060.html)). Practically: raw AI sprites/tiles/music have thin or no copyright protection; you need substantial human editing/arrangement to claim rights, and the project's only real assets are then the human contributions.
  - AI cannot cure Pokémon IP: an AI-generated Pikachu is still a derivative of Pikachu; AI-generated "Pokémon-style" creatures risk trade-dress/likeness issues, and AI training-data provenance is contested.
  - Community norms: Eevee Expo bans AI-generated content on its forums ([notice](https://www.eeveeexpo.com/resources/767/), [rules](https://eeveeexpo.com/rules/)); asset packs increasingly advertise "No generative AI" (e.g., Sprout Lands, Tiny Swords). Part of the fan-game audience and contributing-artist pool will object.
  - **Verdict:** use AI only as an ideation/blocking tool with human paint-over and documented human authorship, for non-Pokémon elements (tiles, backdrops, UI textures, placeholder music). Do not use raw AI Pokémon art; do not rely on AI outputs as the final style or as protectable assets. Prefer human pixel artists/commissioners for the 2.5D look.
- **Procedural variations** (palette swaps, tile variants, weather/lighting overlays, particle systems) are safe and cheap for extending original environment art; they cannot generate Pokémon designs legitimately.

---

## 8. Recommended realistic asset strategy

### 8.1 Tiering (use in the blueprint and in the credit manifest)

| Tier | Contents | Legal status | Recommended use |
|---|---|---|---|
| **T0 — Original/open-licensed** | Original tiles/backdrops/UI/type badges/trainers/music/SFX; OFL fonts; CC0/CC-BY open assets; tools' outputs | No TPC IP in the asset itself (may still depict Pokémon if it's a Pokémon sprite) | **Shipping look** for environment, UI, audio, typography. |
| **T1 — Canon fan-use** | PokeAPI/Showdown battle sprites; PokeAPI/Showdown cries; TPC type badges/item icons; official artwork/HOME; official OSTs; Showdown backdrops | Unlicensed TPC/Nintendo IP | Use only where coverage/identity demands; document the risk; never monetize; have an off-switch. |
| **T2 — Community-licensed** | PMD SpriteCollab (CC BY-NC 4.0); Smogon sprite projects (credit, non-profit); artist-licensed tilesets (Ekat etc.); fan OSTs (by permission) | Artist terms valid; underlying characters still TPC | Use for overworld/portraits/extra art where style/terms fit; keep per-asset credits; respect NC/credit. |
| **T3 — Ripped/unknown** | Game rips, Essentials bundled graphics, "credit unknown" tilesets/backdrops, unlicensed remixes | No license; direct copies or unknown provenance | **Do not ship.** Prototype-only if at all; keep out of the manifest. |
| **T4 — Clean-room** | Original creatures/world/name, built from T0 assets | Fully distributable | Fallback branch if the project ever needs to publish without IP risk; design packs/IDs to allow it. |

### 8.2 Concrete per-category recommendation for the blueprint

1. **Single asset index:** PokeAPI IDs + names as the canonical key. Generate a local manifest for 1,025 species + 61 regional entries (filter out Mega/Gmax/Tera/totem/cap/breed extras not in scope; or explicitly decide Tauros breeds/Totem/Cap). Include `front`, `back`, `shiny`, `female`, `animated`, `icon`, `overworld`, `portrait`, `cry` slots with source + license/credit per slot.
2. **Battle sprites:** PokeAPI `versions/generation-v/black-white/animated` + `back`/`shiny`; fallback to `versions/generation-v/black-white/{id}.png` (static); for the 14 Gen 9 gaps and Xerneas animated, fall back to Showdown/PokeAPI `other/showdown` where present, then static Gen 5, then a generated silhouette/placeholder. Do **not** mix in 475/512 px renders in battle.
   - Alternative if animated Gen 5 style is not wanted: Showdown `ani` + `ani-back` (1,011 + 60/61) with same fallback chain.
3. **Dex/menu visuals:** default 96×96 sprites scaled nearest-neighbor for list icons; optional hi-res `official-artwork`/`home` only for Pokédex detail/title, in a separate optional pack; Showdown `dex` can be skipped due to gaps.
4. **Overworld Pokémon:** PMD SpriteCollab Idle/Walk (+ portraits) trimmed to in-scope canon forms; if style mismatch is unacceptable, commission 8–12 originals for the slice and use PMD as placeholder. Alternative scope cut: encounter markers only (no follower sprites).
5. **Player/NPC trainers:** original 4-direction pixel sprites (16 frames) + 3–5 NPCs; placeholders from LPC (CC-BY-SA 3.0/GPLv3) or Sprout Lands (free noncommercial w/ credit). Do not use Showdown trainer sprites in the shipping slice (credit + no-edit terms, many are game rips).
6. **Environment:** original 2.5D kit for the slice; placeholders from Kenney Tiny Town (CC0), Tiny Swords free (commercial OK, no redistribution), LPC (CC-BY-SA), OpenGameArt RedVoxel (CC-BY-SA). Community Pokémon-style tilesets are reference/prototype only; Essentials graphics excluded.
7. **UI:** original 9-slice pixel UI + OFL font(s); generic icons from Kenney (CC0) / game-icons (CC BY 3.0); 18 original type badges; original simple item icons for slice; placeholders okay.
8. **Battle backdrops:** original set (6–10 biome/archetype backdrops); no Showdown `gen6bgs` in shipping manifest. OpenGameArt CC0 backdrops as placeholders.
9. **Music:** original/commissioned score; placeholders from Incompetech (CC BY 4.0) / OpenGameArt / Pixabay. No official OSTs/remixes without written permission.
10. **SFX & cries:** synthesized/original + Kenney/Freesound CC0; cries as an explicit decided pack (T1) or synthesized originals.
11. **Tooling/pipeline:** Aseprite (paid; EULA) or LibreSprite/Piskel; Tiled (GPL-2.0+/BSD-2-Clause) with JSON export; Laigter (GPLv3) optional for normal maps; build-time scripts generate coverage report and credits manifest.
12. **Payload plan:** bundle default sprites (~2 MiB) + Gen 5 animated (~76 MiB) + PMD overworld trimmed (measure; only Idle/Walk + portraits) + icons/UI/fonts; keep hi-res art (official artwork/HOME ~160–170 MiB each) out of the core or in an optional sidecar; all assets local for offline play.

### 8.3 Fallbacks and placeholders (so the game always runs)

- **Per-slot fallback chain** in the manifest: preferred source → alternate source → generated placeholder. Example: animated Gen 5 → static Gen 5 → Showdown `ani`/`gen5` → generated silhouette with species initial/type color.
- **Generated placeholder generator:** derive a palette-correct silhouette/badge from the 96×96 default sprite (or a generic "?" token) at build time; never block gameplay on a missing sprite. This also covers Xerneas animated, 14 Gen 9 animated gaps, 60 PMD missing overworld, 37 dex icons, and Totem Raticate.
- **Replaceable packs:** load sprite/overworld/tiles/audio packs through a manifest; the renderer references logical keys (`species:025:front`, `tiles:meadow`, `bg:route_1`), not file paths. A pack can be swapped, downgraded to placeholders, or removed (e.g., after a takedown or to build the clean-room branch) without code changes.
- **Licensing hygiene artifacts:** `ASSETS.md`/in-game credits (source, author, license, URL, modifications); a "no AI" / "AI-assisted" disclosure per asset if AI is used; record all third-party asset URLs and retrieval dates.
- **Takedown contingency (non-technical):** no monetization, no public distribution beyond the intended fan audience, working contact, and an ability to publish a placeholder-only or clean-room build quickly. This does not prevent a takedown; it limits harm.

### 8.4 What to accept as unresolved risk

- Canon sprites/cries/type badges/official art and any label like "PokéWorld"/"Pokémon" carry TPC trademark/copyright exposure. The blueprint should include an explicit **accepted-risk statement** and the clean-room fallback, rather than implying the asset plan is licensed.
- The 41 species with no complete Showdown/PokeAPI animated coverage (14 Gen 9 + Xerneas; plus regional Totem) and 60 PMD overworld gaps are real product gaps that need fallbacks or commissions.
- "Non-commercial" is not a shield; takedown history shows free fan games and tooling are not immune.

---

## 9. Minimum art needed to prove the 2.5D look (vertical slice)

Goal: a **single-biome playable diorama** that demonstrates the target look, the encounter→battle→catch loop, and UI, while exercising the asset pipeline (manifest, fallback chain, credits). Everything else can be placeholder or cut.

**Environment (one biome, e.g. meadow/forest edge + small town gateway):**

- 16×16 or 32×32 tile set at 2–4× integer zoom: grass variants, tall grass, path/dirt, water + shoreline, cliff/elevation + stairs, flowers/bushes, ~40–60 unique tiles/props.
- 3–5 building cutouts (e.g., house, Pokémon Center-like facility, shop, lab/ranch) + 1 interior set (floor, wall, counter, door, furniture props).
- Trees with canopy occlusion layers; rocks, fences, signs, water animation; contact-shadow sprites; optional normal maps for key lights.
- 1 weather/lighting scenario (e.g., golden-hour point light + light shafts/fog + bloom + tilt-shift/DoF).

**Characters & Pokémon:**

- Player: 4-direction walk cycle (4 frames × 4 dirs = 16 frames) + idle.
- 3–5 NPCs (same rig, palette/prop variations).
- 6–8 Pokémon sprites: e.g. 2 starters/evolutions + 2 wild + 1 Legendary; battle fronts/backs from the chosen 96 px family (animated where available), plus 4–6 overworld sprites (PMD or original) for followers/ambient mons.
- 2–3 dialogue portraits for key NPCs (original; or PMD 40×40 placeholders).
- 1 battle backdrop + 1 Legendary encounter backdrop (original).

**UI:**

- Battle HUD: HP/EXP bars, name/level, move menu, type badges (18 original icons), status/weather indicators, target selector, catch/ball UI.
- Pokédex screen: list + detail (sprite, stats, type, habitat), 1 screen.
- Party/menu, save/options, dialogue box, quest/objective sheet.
- 1 font family (2 weights/sizes) + 9-slice panel set; icons for bag, save, settings, map marker.
- 6–10 item/held-item icons.

**Audio:**

- 4–5 music cues: title, town, route/biome, wild battle, trainer/Legendary battle (loops + intro/stinger).
- 8–12 SFX: UI move/confirm/cancel, footsteps, encounter start, ball throw/shake/click, hit, faint, level-up, heal, item get; 1–2 original/synth cries as proof of the cry approach.

**Look/tech acceptance criteria:**

- Camera: orthographic (or narrow-FOV) 2.5D diorama; pixel-perfect nearest-neighbor scaling at 1080p+; 60 fps on a mid-range desktop browser.
- One post-processing pass (tilt-shift/DoF) and one point light casting character/prop shadows; depth-sorted billboards; parallax/background layer.
- Battle screen visually consistent with the overworld (same palette, same 96 px sprite family, same UI chrome).
- Offline: all slice assets bundled locally; no network calls; no external CDN.
- Coverage manifest passes for the slice set; placeholders render for every missing/unselected asset; credits screen lists every third-party asset and license.
- A 20–30 second capture: walk in the diorama → wild encounter → battle → catch → return to overworld; plus the Pokédex screen.

**Art budget note:** T0/T1 arrangement above means the *only* substantial new art for the slice is environment props/buildings, player/NPCs, 6–8 overworld Pokémon (if not using PMD), battle backdrops, UI chrome, and 18 type badges — roughly a small focused pixel-art commission plus UI/music work. Everything species-wide is covered by existing sets with fallbacks.

---

## 10. Open items passed to other tickets / the map

- **Ticket 05 (engine survey):** confirm renderer capability for the chosen 2.5D technique (Three.js orthographic + post-processing vs. Phaser depth-sorted 2D), and whether 8-direction overworld sprites or 4-direction are adopted (affects PMD vs. original sprites).
- **Ticket 06 (world reference):** biome list determines how many original backdrops/tilesets are needed; the slice should pick one biome to prove the look.
- **Map-level decisions:** (a) accept TPC fan-project risk + clean-room fallback; (b) public title/branding ("PokéWorld" uses Pokémon trade dress); (c) whether canon cries/official artwork are in the core build or optional packs; (d) credit/attribution screen and asset manifest policy; (e) no monetization, no paid distribution (already locked).
- **Verify before shipping (marked unverified here):** Smogon Sprite Project thread terms (Cloudflare); individual community tile artists' terms (Magiscarf, princess-phoenix, etc.); Showdown battle-background reuse terms; LimeZu license tiers; Pixel Operator license file; PMD SpriteCollab per-species credits for any subset used; whether any selected community pack changed terms.

---

## 11. Sources

**Legal / enforcement**

- Pokémon Support, "Can I use Pokémon images or materials?" — https://support.pokemon.com/hc/en-us/articles/360000634094-Can-I-use-Pok%C3%A9mon-images-or-materials (Cloudflare-protected; text verified via `r.jina.ai`)
- Pokémon Terms of Use — https://www.pokemon.com/us/legal/terms-of-use
- Pokémon Legal Information — https://www.pokemon.com/us/legal/information
- Eurogamer, Pokémon Uranium takedown — https://www.eurogamer.net/and-thats-that-for-fan-game-pokemon-uranium
- Eurogamer, Uranium 10 years later — https://www.eurogamer.net/remembering-pokemon-uranium-fan-game-lives-on-10-years-later
- Nintendo cease-and-desist to Pokémon Prism (Internet Archive) — https://archive.org/details/pokemon-prism-cease-desist
- GameRant, Pokémon Essentials shut down — https://gamerant.com/pokemon-essentials-game-shut-down-nintendo/
- The Verge, Essentials takedown — https://www.theverge.com/2018/8/29/17793044/pokemon-essentials-nintendo-takedown-fandom-wiki
- Nintendo, patent suit vs. Pocketpair — https://www.nintendo.co.jp/corporate/release/en/2024/240919.html
- U.S. Copyright Office, Copyright and AI — https://www.copyright.gov/ai/ ; NewsNet 1060 — https://www.copyright.gov/newsnet/2025/1060.html
- Eevee Expo rules / AI notice — https://eeveeexpo.com/rules/ ; https://www.eeveeexpo.com/resources/767/

**Species sprites / artwork / data**

- PokeAPI sprites README — https://github.com/PokeAPI/sprites/blob/master/README.md
- PokeAPI sprites LICENCE — https://github.com/PokeAPI/sprites/blob/master/LICENCE.txt
- PokeAPI repo license — https://github.com/PokeAPI/pokeapi/blob/master/LICENSE.md
- PokeAPI API (counts, forms) — https://pokeapi.co/api/v2/pokemon and https://pokeapi.co/api/v2/pokemon-species
- PokeAPI cries — https://github.com/PokeAPI/cries/blob/main/README.md
- Pokémon Showdown sprites index — https://play.pokemonshowdown.com/sprites/
- Pokémon Showdown trainers page (credit/do-not-edit notice) — https://play.pokemonshowdown.com/sprites/trainers/
- Pokémon Showdown client (AGPLv3; assets excluded) — https://github.com/smogon/pokemon-showdown-client
- Pokémon Showdown server (MIT) — https://github.com/smogon/pokemon-showdown
- Showdown credits — https://pokemonshowdown.com/credits
- Smogon Sprite Project thread — https://www.smogon.com/forums/threads/smogon-sprite-project.3647722/ (Cloudflare; search-indexed terms: free to use with credit, free for non-profit use — **unverified direct**)
- Showdown sprites mirror README (community-created license "still being determined; ask first") — https://github.com/nvesp/showdown-sprites
- PMD SpriteCollab — https://sprites.pmdcollab.org/ ; https://github.com/PMDCollab/SpriteCollab ; README; LICENSE.md; tracker.json; example sprite `sprite/0001/` and `portrait/0001/Normal.png`
- Eevee Expo, Pokémon Eclipse resource pack (community credit stack; Ekat terms) — https://www.eeveeexpo.com/resources/767/
- Eevee Expo, Kyledove trainer battlers — https://eeveeexpo.com/resources/942/
- PokeCommunity, Magiscarf public tileset conversion — https://www.pokecommunity.com/threads/magiscarfs-public-tileset-converted-to-rpgxp.433073/
- Pokémon Essentials mirror (CC BY-NC-SA 4.0 + disclaimer) — https://github.com/synaestheory/essentials
- PokéRogue README/licensing — https://github.com/pagefaultgames/pokerogue ; CREDITS — https://github.com/pagefaultgames/pokerogue/blob/main/CREDITS.md ; assets repo — https://github.com/pagefaultgames/pokerogue-assets

**Environment / tools / 2.5D**

- HD-2D — https://en.wikipedia.org/wiki/HD-2D ; Octopath Traveler — https://en.wikipedia.org/wiki/Octopath_Traveler
- Phaser Display List / depth sorting — https://phaser.io/oss/docs/phaser/concepts/gameobjects/display-list
- Three.js OrthographicCamera — https://github.com/mrdoob/three.js/blob/dev/src/cameras/OrthographicCamera.js ; Sprite — https://github.com/mrdoob/three.js/blob/dev/src/objects/Sprite.js ; TiltShift shaders — https://github.com/mrdoob/three.js/blob/dev/examples/jsm/shaders/HorizontalTiltShiftShader.js and `VerticalTiltShiftShader.js`
- Laigter (GPLv3) — https://github.com/azagaya/laigter
- Tiled — https://www.mapeditor.org/ ; license metadata — https://appstream.debian.org/trixie/main/metainfo/tiled.html
- Aseprite FAQ (paid/EULA) — https://aseprite.org/faq/ ; LibreSprite — https://libresprite.github.io/ ; Piskel (Apache-2.0) — https://github.com/piskelapp/piskel
- OpenGameArt, Pokemon-inspired 16x16 tiles (Red_Voxel, CC-BY-SA 3.0) — https://opengameart.org/content/pokemon-inspired-16x16-tiles
- Liberated Pixel Cup — https://lpc.opengameart.org/ ; LPC base assets — https://opengameart.org/content/liberated-pixel-cup-lpc-base-assets-sprites-map-tiles
- Kenney Tiny Town — https://kenney.nl/assets/tiny-town ; support/CC0 — https://kenney.nl/support
- Sprout Lands — https://cupnooble.itch.io/sprout-lands-asset-pack
- Tiny Swords — https://pixelfrog-assets.itch.io/tiny-swords
- Tuxemon — https://github.com/Tuxemon/Tuxemon ; contribution licensing — https://wiki.tuxemon.org/index.php?title=Game_Bible

**UI / icons / fonts**

- game-icons.net (CC BY 3.0) — https://game-icons.net/about.html
- Twemoji (graphics CC-BY 4.0) — https://twemoji.twitter.com/ ; https://github.com/jdecked/twemoji
- OpenMoji (CC BY-SA 4.0) — https://openmoji.org/
- Press Start 2P OFL — https://github.com/google/fonts/blob/main/ofl/pressstart2p/OFL.txt
- Silkscreen OFL — https://github.com/google/fonts/blob/main/ofl/silkscreen/OFL.txt
- Pixelify Sans OFL — https://github.com/google/fonts/blob/main/ofl/pixelifysans/OFL.txt
- VT323 OFL — https://github.com/google/fonts/blob/main/ofl/vt323/OFL.txt
- DotGothic16 OFL — https://github.com/google/fonts/blob/main/ofl/dotgothic16/OFL.txt
- Pixel Operator (CC0 per listing; verify) — https://www.whatfontis.com/FF_Pixel-Operator-Mono-HB-81.font
- Pokemon GB font (Fontspace "Freeware"; fan replica — avoid) — https://www.fontspace.com/pokemon-gb-font-f9621

**Audio**

- Showdown audio directory — https://play.pokemonshowdown.com/audio/
- Smogon thread on music licensing liability — https://www.smogon.com/forums/threads/import-background-music-through-youtube-playlists-soundcloud.3713150/
- Pokémon Reborn soundtrack thread — https://www.rebornevo.com/forums/topic/17170-soundtrack/
- PokeCommunity, music for fangames (search-indexed; blocked) — https://www.pokecommunity.com/threads/what-kinds-of-music-am-i-allowed-to-use-for-my-fangame.540032/
- Incompetech licenses / FAQ — https://incompetech.com/music/royalty-free/licenses/ ; https://incompetech.com/music/royalty-free/faq.html
- Freesound FAQ (licenses) — https://freesound.org/help/faq/
- Pixabay Content License — https://pixabay.com/service/license-summary/
- Kenney Music Jingles (CC0) — https://kenney.nl/assets/music-jingles ; Interface Sounds — https://kenney.nl/assets/interface-sounds ; Impact Sounds — https://kenney.nl/assets/impact-sounds
- jsfxr (Unlicense) — https://github.com/chr15m/jsfxr
- OpenGameArt FAQ / license filters — https://opengameart.org/content/faq
