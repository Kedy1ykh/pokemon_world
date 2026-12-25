# Vendored asset licenses and source record

Retrieved 2026-12-25. Runtime files live under `../files`; these texts and
this record are pack-level provenance and are not loaded at runtime.

The accepted T1/T2 sources are used under the fan-project asset tiers in
[#10](https://github.com/Kedy1ykh/pokemon_world/issues/10). This record and the
licenses below are not legal clearance.

| Source | Pinned revision | Local use | Terms | License text |
|---|---|---|---|---|
| [PokeAPI/sprites](https://github.com/PokeAPI/sprites) | `d7b009d97244ac1454f6ef44ed808ad5b9f8edab` | 86 default 96×96 PNGs from `sprites/pokemon/{id}.png`, each shared by the `battle:` and `dex:` entries | Images © The Pokémon Company; repository distributed under CC0 1.0. T1 canon fan use. | [`pokeapi-sprites-licence.txt`](pokeapi-sprites-licence.txt) |
| [PokeAPI/cries](https://github.com/PokeAPI/cries) | `b3a9044bb839b5e3152aaa536c7b463a0fcf0140` | 86 `cries/pokemon/latest/{id}.ogg` TPC cries | Audio © The Pokémon Company; repository distributed under CC0 1.0. T1 canon fan use. | [`pokeapi-cries-license.txt`](pokeapi-cries-license.txt) |
| [PMD SpriteCollab](https://github.com/PMDCollab/SpriteCollab) | `c63b0dba873eb89ac5be0286437e1e7244d7e785` | 85 `sprite/{id}/Idle-Anim.png` sheets; the manifest's per-form `author` values come from each `credits.txt`, filtered to Idle contributors | CC BY-NC 4.0 for community contributions; Pokémon characters © The Pokémon Company. T2 community use. Trumbeak has no overworld sheet and keeps its placeholder. | [`pmd-spritecollab-license.md`](pmd-spritecollab-license.md) |
| [OpenGameArt: Ambient Bird Sounds](https://opengameart.org/content/ambient-bird-sounds) | file retrieved 2026-12-25 | `ambience:field-outdoor` | CC0 1.0; author isaiah658 | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) |
| [Freesound: Town Square Ambience](https://freesound.org/people/ftpalad/sounds/119934/) | public HQ preview retrieved 2026-12-25 | `ambience:town`; MP3 preview transcoded to OGG Vorbis at 48 kHz | CC0 1.0; author ftpalad | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) |
| [Google Fonts: Silkscreen](https://github.com/google/fonts/tree/main/ofl/silkscreen) | `ba5b6e57f9ba58c967fbe54dafb5eaa12fcc77c9` | `font:body` | SIL Open Font License 1.1; Copyright 2001 The Silkscreen Project Authors | [`silkscreen-ofl.txt`](silkscreen-ofl.txt) |

The original T0 slice art, the commissioned score/SFX, and the synthesized
cry fallback bank are not part of this web-vendored set. The manifest and its
generated `ASSETS.md`/`OFL-NOTICES.md` carry the per-entry provenance; this
record carries the upstream license texts and retrieval facts.
