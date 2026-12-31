# Vendored asset licenses and source record

Retrieved 2026-12-25; T1 variant files and AI-generated originals added
2026-12-26; the M2 art pack (#125) added its 34 T0 files on 2026-12-28; the
M3 full cry corpus (#164) added 1,056 TPC files and 1,057 synthesized fallback
cries on 2026-12-31; the M3-07 follower and item-icon corpus (#162) added
pinned PMD sheets, PokeAPI item sprites, and original T0 icons on 2026-12-31;
the M3 form battle/dex pack (#161) added 5,284 more T1 PokeAPI/sprites files on
2026-12-31.
Runtime files live under `../files`; these texts and this record are
pack-level provenance and are not loaded at runtime.

The accepted T1/T2 sources are used under the fan-project asset tiers in
[#10](https://github.com/Kedy1ykh/pokemon_world/issues/10). This record and the
licenses below are not legal clearance.

| Source | Pinned revision | Local use | Terms | License text |
|---|---|---|---|---|
| [PokeAPI/sprites](https://github.com/PokeAPI/sprites) | `d7b009d97244ac1454f6ef44ed808ad5b9f8edab` | 1,143 static 96×96 front PNGs from `sprites/pokemon/{stem}.png` shared by `battle:`/`dex:` (the 117 PokeAPI-mapped alternates at 10001+ and Cherrim Sunshine's `421-sunshine` stem included), plus 1,142 animated front GIFs and 1,143 each of back, shiny-front and shiny-back PNGs for the T1 battle variants. The 1,080 animated GIFs whose native canvas was not 96×96 are normalized to 96×96 logical canvases (native scale preserved, downscaling only when larger, frame timing and loop preserved), 62 were already 96×96 and copied verbatim, and the manifest records the modification. Xerneas has no Gen V animated file, so `battle-animated:xerneas` is a final static alias to the 96×96 front sprite. M3-07 adds 298 item sprites from `sprites/items/{identifier}.png` as `ui:item-icon-<itemId>`, byte-for-byte unchanged (the 23 balls reuse the existing T0 ball files instead). Animated credits: Caruban, Lucidious89 and contributors via [Eevee Expo resource 1544](https://eeveeexpo.com/resources/1544/); Smogon community, KingOfThe-X-Roads, DoveKyle and FallenDeity per the upstream README. | Images © The Pokémon Company; repository distributed under CC0 1.0. T1 canon fan use. | [`pokeapi-sprites-licence.txt`](pokeapi-sprites-licence.txt) |
| [PokeAPI/cries](https://github.com/PokeAPI/cries) | `b3a9044bb839b5e3152aaa536c7b463a0fcf0140` | 1,142 unique `cries/pokemon/latest/{id}.ogg` files covering all 1,143 primary form slots (86 slice files kept; 1,056 fetched for M3). `cherrim-sunshine` intentionally shares the species-default `cherrim` `421.ogg`. Five pinned payloads (`melmetal`, `meltan`, `oricorio-pom-pom`, `pikachu`, `ursaluna-bloodmoon`) are MP3 audio under `.ogg` paths and are vendored byte-for-byte with format `mp3`. | Audio © The Pokémon Company; repository distributed under CC0 1.0. T1 canon fan use. | [`pokeapi-cries-license.txt`](pokeapi-cries-license.txt) |
| [PMD SpriteCollab](https://github.com/PMDCollab/SpriteCollab) | `c63b0dba873eb89ac5be0286437e1e7244d7e785` | 978 `sprite/{id}/Idle-Anim.png` species sheets (85 existing + 893 added by M3-07), renamed to `art/pmd/{id}/idle-anim.png` with image bytes unchanged; the manifest's per-form `author` values come from each species' `credits.txt`, filtered to Idle contributors and mapped through `credit_names.txt`; each `spriteSheet` grid comes from the species' `AnimData.xml` Idle frame size and the sheet dimensions. 117 admitted-alternate forms reuse their base species' file as an authored alias. The 47 species with no sheet at this pin (including Trumbeak) and `gimmighoul-roaming` keep documented placeholders. | CC BY-NC 4.0 for community contributions; Pokémon characters © The Pokémon Company. T2 community use. | [`pmd-spritecollab-license.md`](pmd-spritecollab-license.md) |
| [OpenGameArt: Ambient Bird Sounds](https://opengameart.org/content/ambient-bird-sounds) | file retrieved 2026-12-25 | `ambience:field-outdoor` | CC0 1.0; author isaiah658 | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) |
| [Freesound: Town Square Ambience](https://freesound.org/people/ftpalad/sounds/119934/) | public HQ preview retrieved 2026-12-25 | `ambience:town`; MP3 preview transcoded to OGG Vorbis at 48 kHz | CC0 1.0; author ftpalad | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) |
| [Google Fonts: Silkscreen](https://github.com/google/fonts/tree/main/ofl/silkscreen) | `ba5b6e57f9ba58c967fbe54dafb5eaa12fcc77c9` | `font:body` | SIL Open Font License 1.1; Copyright 2001 The Silkscreen Project Authors | [`silkscreen-ofl.txt`](silkscreen-ofl.txt) |

## AI-generated originals

The 61 T0 Hearthplain art files (including the five clean runtime components
derived from the T0 chrome/battle-UI design) and the 109 first-build audio files (five
music loops, two stingers, 16 signature SFX and 86 synthesized cry fallbacks)
were generated locally for this project on 2026-12-26 by DeepSeek Harness
(deepseek-flash) under the amended #10/#21. They are recorded with
`authorship: "ai-generated"` and dedicated under CC0-1.0. They are original
procedural/synthesized work: no third-party samples or official game art,
music or audio were used, and no human authorship or commissioning is claimed.
The manifest and generated `ASSETS.md` carry per-entry provenance.

The M2 art pack (#125) adds 34 more T0 art files on 2026-12-28: seven
960x540 battle backdrops completing the eight #29 environment archetypes and
27 640x360 screen backdrops for the full interface. They were generated by the same deterministic
local generator (`tools/art/generate_m2_art.py`, DeepSeek Harness
`deepseek-flash`) with no external image inputs, are recorded with
`authorship: "ai-generated"`, and are dedicated under CC0-1.0. Their
per-entry provenance and AI disclosure are in `manifest/env.json`,
`manifest/ui.json`, and generated `ASSETS.md`.

The M3 audio catalogue (#163) adds 44 more T0 AI-generated audio files on
2026-12-31: 19 music loops (13 zone field cues, three battle cues, the
Harborline settlement cue, the shared facility cue, and the credits loop), the
completion fanfare, and 24 signature one-shots. They were generated by the same
deterministic local synthesis engine extended in
`tools/audio/generate_m3_audio.py` (DeepSeek Harness, `deepseek-flash`), with
no samples or network inputs, are recorded with `authorship: "ai-generated"`,
and are dedicated under CC0-1.0. The victory and acquisition stingers are the
unchanged M1 files. Their per-entry provenance and AI disclosure are in
`manifest/audio.json` and generated `ASSETS.md`.

The T1/T2/CC0/OFL files above are distinct from these locally generated
originals. The manifest and its generated `ASSETS.md`/`OFL-NOTICES.md` carry
the per-entry provenance; this record carries the source and license facts.

The M3 full cry corpus (#164) adds 1,057 T0 fallback cry files on 2026-12-31,
bringing the synthesized fallback bank to 1,143. They were generated locally
by `tools/audio/generate_m3_cry_fallbacks.py` (DeepSeek Harness,
`deepseek-flash`) with the same deterministic `build_cry` synthesis, no
third-party samples, and no generative-model audio inputs; the 86 M1 slice
fallback files are unchanged. The manifest and generated `ASSETS.md` disclose
the tool/model and CC0 dedication per entry. The 1,142 TPC primary files are
vendored from the pinned PokeAPI/cries source above and are not AI-generated.

The M3-07 item-icon corpus (#162) adds 279 more original T0 icons on
2026-12-31, generated deterministically from code only
(`tools/art/author_m3_follower_item_corpus.py`) with no external image inputs:
277 type-coloured TM icons plus `old-stick` and `oricorio-nectar`. They are
recorded with `authorship: "ai-generated"`, author DeepSeek Harness
(`deepseek-flash`), and dedicated under CC0-1.0; the manifest, generated
`ASSETS.md`, and this record disclose that authorship. They are not official
item art and no human authorship is claimed. The 23 ball item icons reuse the
M1 AI-generated T0 ball files; the 298 remaining item icons are the PokeAPI
T1 sprites above.
