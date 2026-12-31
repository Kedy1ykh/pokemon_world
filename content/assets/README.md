# Slice, M2, and M3 asset manifest and packs

This directory is the authored source for the asset manifest (#70) and the M2
art pack (#125). The content pipeline validates it, emits the runtime `assets`
family, copies the vendored files into the generated content bundle, and
writes `ASSETS.md` plus `OFL-NOTICES.md`. Nothing here is fetched at runtime:
every entry names a local file under `files/`.

```text
content/assets/
  manifest/
    scope.json   # slice coverage roots (zones, extra form keys, evolutions)
    forms.json   # battle/dex/overworld + T1 battle variant slots (full follower corpus)
    art.json     # T0 player/NPC sprite slots + the placeholder terminal
    ui.json      # T0 UI chrome, 27 screen backdrops, clean components, badges, balls, sheet + 600 per-item icons
    env.json     # T0 environment (Hearthplain + 13 zone sets), props, buildings and the 8 battle backdrops
    font.json    # the one OFL font slot
    audio.json   # M1/M2 + M3 music, stingers, SFX, ambience + placeholders
    cries.json   # TPC cries and synthesized fallback slots
  files/         # vendored local files, paths referenced by entries
    art/pokeapi/ # T1 battle/dex default sprites (1,143 forms, shared)
    art/pokeapi/items/ # 298 T1 PokeAPI item sprites
    art/pokeapi/animated|back|shiny|back-shiny/ # T1 battle variants
    art/t0/      # AI-generated T0 UI, environment, sprite and icon art (incl. 279 item icons)
    art/pmd/     # T2 PMD SpriteCollab Idle overworld sheets (978 species files)
    audio/cries/ # T1 TPC cries (1,142 files, 1,143 primary slots)
    audio/cry-fallback/ # synthesized fallback cries (1,143 files)
    audio/music|stingers|sfx/ # AI-generated first-build audio
    audio/ambience/ # two CC0 ambience beds
    fonts/silkscreen/ # one OFL font
    placeholders/placeholder-art.svg
    placeholders/placeholder-audio.wav
  licenses/      # pack-level license texts and source record
```

The authored pack has 11,129 final entries and 51 placeholders: the 48
documented overworld fallbacks (the 47 PMD SpriteCollab species gaps, including
Trumbeak, plus `gimmighoul-roaming`) and the three `placeholder:` terminals.
The final pack includes the AI-generated T0 art (including 279 original
per-item icons), music, stingers, signature SFX, the M3 audio catalogue and
1,143 synthesized cry fallbacks; T1 battle/dex sprites for all 1,143 forms, 298
T1 item sprites and battle variants; 978 T2 PMD overworld species sheets plus
117 admitted-alternate base-species aliases; TPC primary cries for all 1,143
canonical forms from 1,142 unique files; two CC0 ambience beds; and the OFL
font. All per-form slots are now authored, so the pipeline derives no starter
placeholders and the runtime `assets` family holds 11,180 entries. The 600
per-item item icons are `ui:item-icon-<itemId>` entries: 298 PokeAPI T1
sprites, 23 balls reusing the existing T0 ball files, and 279 original
AI-generated T0 icons (277 TMs plus `old-stick` and `oricorio-nectar`). The
legacy `ui:item-icons` sheet remains in the manifest for the M2 pin and as the
runtime compatibility fallback. The T1/T2/CC0/OFL files are vendored from the pinned
web sources recorded in
[`licenses/README.md`](licenses/README.md); they are accepted under the #10
tiers, not legal clearance. The AI-generated originals are disclosed there
and recorded with `authorship: "ai-generated"`.

The authored pack is slice-scoped, not corpus-scoped. The `m1-integration`
content derives the slice forms from `scope.json`:

- every wild entry appearance in the coverage zones (Hearthplain, whose entries
  already include the 27 slice starters);
- every starter selection form when the effective selection is a `subset` (M1
  runs use the pinned 27-species subset; the committed live `all` selection
  adds nothing beyond the Hearthplain wild set);
- the explicit `coverage.formKeys` roots (Diancie and Carbink for the mythical
  quest);
- every form reachable through the design evolution outcomes when
  `followEvolutions` is true.

Starter forms outside that slice asset scope receive derived placeholder
entries at load time. The derivation reads the fixed 312-species starter pool,
not the effective validation selection, so the entries exist in every build
including `pnpm content:build` and M1 runs. Each missing slot gets the
corresponding placeholder for its partition: the seven art slots fall back to
`placeholder:art`; a `cry:<formKey>` placeholder falls back to
`cry-fallback:<formKey>` and `placeholder:audio-one-shot`, and a
`cry-fallback:<formKey>` placeholder falls back to
`placeholder:audio-one-shot`. Slice forms are excluded, so a missing final slot
on one of the 86 slice forms still fails `ASSET-MISSING`. Authored entries
always win: adding a real or authored placeholder entry for a slot replaces
that derived placeholder while the form's other missing slots stay covered.

For each derived form the pipeline requires the three existing form
`assetKeys` (`battle:<formKey>`, `dex:<formKey>`, `overworld:<formKey>`), the
four T1 battle variant slots (`battle-animated:<formKey>`,
`battle-back:<formKey>`, `battle-shiny:<formKey>`,
`battle-back-shiny:<formKey>`), both `cry:<formKey>` and
`cry-fallback:<formKey>`. It also derives the 18 type badges, 6 status badges,
23 ball sprites and the fixed `requiredSlots` declared by each category file.
The `ui` category additionally requires the five clean runtime components
(`ui:panel`, `ui:battle-panel`, `ui:button`, `ui:button-primary`,
`ui:button-danger`) derived from the T0 chrome and battle-UI frame design.
Those components carry no baked text so the runtime can draw dynamic menu and
battle content over them; the two T0 presentation atlases remain the reference
pack art. The 79 animated T1 battle GIFs whose native canvas was not 96×96 are
normalized to 96×96 logical canvases, preserving native scale (downscaling
only when larger), frame timing and loop; the manifest records the
modification.

## M2 art pack (#125)

The authored pack adds 34 final T0 entries for the M2-owned presentation art:

- **Battle backdrops.** `env:backdrop-battle` is the M1 shared stage and maps
  to the `grassland` #29 archetype. Seven new 960×540 backdrops complete the
  eight accepted environment archetypes: `env:backdrop-forest`,
  `env:backdrop-cave`, `env:backdrop-water`, `env:backdrop-snow`,
  `env:backdrop-volcanic`, `env:backdrop-ruins` and `env:backdrop-anomaly`.
  Each new backdrop falls back to the shared `env:backdrop-battle`, then
  `placeholder:art`, and carries a content-authored `fallbackColor`. The
  battle catalog resolves all eight. The closed archetype vocabulary lives in
  `@pokeworld/core`; each authored habitat record and zone record names its
  stage in `battleBackdrop`. Wild battles use the spawn habitat's stage and
  trainer or unique battles use the current zone's stage; an omitted field
  defaults to the shared grassland backdrop.
- **Screen art.** Twenty-seven 640×360 backdrops cover the 27-screen interface
  as `ui:screen-<key>` entries. The required keys are `title`, `save-list`,
  `name-entry`, `starter-select`, `intro`, `pause`, `party`, `pokedex`, `bag`,
  `storage`, `map`, `journal`, `shop`, `healing`, `battle`, `dialogue`,
  `message-log`, `save-menu`, `settings`, `download-all-content`, `credits`,
  `certificate`, `recovery`, `tutorial`, `evolution-confirm`,
  `move-learning` and `evolution`. The screen art is label-free so the runtime
  draws every menu, battle, dialogue and evolution surface over it; each
  entry falls back to the clean `ui:panel` frame and then `placeholder:art`.
  The menu catalog resolves the 27 URLs and the app publishes them as
  `--pw-screen-<key>-url` custom properties.

Both sets are declared in their category `requiredSlots`, so the validation
gate rejects a missing M2 art slot with `ASSET-MISSING` and the deterministic
`assets:coverage` report counts each one as `m2-required`. The generator is
[`tools/art/generate_m2_art.py`](../../tools/art/generate_m2_art.py); it draws
every pixel from code, writes `tools/art/m2-art-mapping.json`, and has no
external image inputs. Regenerating needs Python 3.10+ and Pillow; the script
is an offline authoring tool and is not part of the pnpm gate.

## M3 zone environment pack (#159)

The M3 zone environment pack adds 39 final T0 entries for Glimmerwood, Mirewood
Basin and the 11 wave-2 zones (the 13 accepted M3 zones). Each zone carries
the same environment set Hearthplain established, so its accepted sub-area
maps and service interiors (gym, archive/lab, shop, healing) draw from one
authored set:

- `env:<zone>-tileset` — 256×256, 8×8 cells of 32 px, the opaque terrain and
  interior tiles (ground, paths, water, stone, foliage, fences, roofs, walls,
  windows, doors, signs, lanterns);
- `env:<zone>-props` — 256×128, 8×4 cells of 32 px, the transparent prop
  vocabulary (trees, bushes, rocks, flowers, crops, fences, furniture, well,
  trail marker, beehive, planter);
- `env:<zone>-buildings` — 512×256, 2×2 cells of 256×128, the transparent
  archive, gym, healing/shop and cottage fronts.

The cell layouts match the Hearthplain sheets, so the authored `artFrame`
vocabulary resolves unchanged for every zone; only the palette and per-zone
motif differ. Every entry carries a `spriteSheet` grid. The world catalog
exposes those grids as `environmentSheets`, and the overworld scene loads and
draws the tileset/props/buildings named by the current map's `assetId` instead
of a slice literal. The 39 entries are in `env.json`'s `requiredSlots`, so
`pnpm assets:coverage` accounts for all 13 zones and reports each slot as
present. Each entry is final (`placeholder: false`), `tier: "T0"`,
`authorship: "ai-generated"` (tool/model disclosed in `author`), CC0-1.0,
and falls back through its Hearthplain counterpart to `placeholder:art`.

The generator is
[`tools/art/generate_m3_zone_env_art.py`](../../tools/art/generate_m3_zone_env_art.py);
it draws every pixel from Pillow vector primitives with seeded randomness and
the shared Silkscreen label font, writes
`tools/art/m3-zone-art-mapping.json`, and has no external image inputs. Each
zone palette follows its accepted biome and landmark (Glimmerwood's moss and
teal, Mirewood's bog green, Cinder Caldera's basalt and lava, Frostveil's
snow, Deepreach's crystal, Tideglass's coral, and so on). Regenerating needs
Python 3.10+ and Pillow; the script is an offline authoring tool and is not
part of the pnpm gate.

## M3 human sprite pack (#160)

The M3 human sprite pack adds 86 final T0 entries for the accepted human
sprite corpus:

- `sprite:human-supporting-<castId>` — 30 supporting-cast overworld sheets
  (one unique four-direction sheet per named supporting NPC, #41);
- `sprite:human-battle-cast-<castId>` and
  `sprite:trainer-battle-cast-<castId>` — the 13 named battle-cast characters
  (8 gym leaders, 4 Keepers, Champion Tarn) with one overworld sheet and one
  trainer battle sprite each (#40);
- `sprite:human-class-<classId>` and `sprite:trainer-class-<classId>` — the 12
  ordinary trainer classes with one shared overworld sheet and one shared
  trainer battle sprite each (#40);
- `sprite:human-core-<castId>` — the Archivist, the Concord Director, Wren,
  and the Concord field lead; `sprite:trainer-core-<castId>` adds the trainer
  battle sprites for Wren and the Concord field lead. The M1 `sprite:player`
  covers the core player, and the M1 `sprite:npc-set` remains the shared
  generic/additional human sheet.

An overworld sheet is 128×32, one row of four 32 px direction frames in the
same down/left/right/up order as the M1 `sprite:npc-set` rows, and carries a
`spriteSheet` grid. A trainer battle sprite is a single 96×96 front-facing
frame. Each entry is final (`placeholder: false`), `tier: "T0"`,
`authorship: "ai-generated"` (tool/model disclosed in `author`), CC0-1.0, and
falls back to the shared `sprite:npc-set` and then `placeholder:art`. The
human sprite ids are the stable keys cast and trainer content records can
reference; the world catalog exposes every T0 `sprite:` file through
`actorUrls`.

The generator is
[`tools/art/generate_m3_human_sprites.py`](../../tools/art/generate_m3_human_sprites.py);
it draws every pixel from Pillow primitives with seeded colour and silhouette
choices derived from the cast or class id, writes
`tools/art/m3-human-sprite-mapping.json`, and has no external image inputs.
Regenerating needs Python 3.10+ and Pillow; the script is an offline authoring
tool and is not part of the pnpm gate.

## M3 full cry corpus (#164)

The full cry corpus adds 2,114 final entries so every canonical form has both
`cry:<formKey>` and `cry-fallback:<formKey>` slots. It extends the 86 M1
slice-form entries rather than rebuilding them.

- **Primary TPC cries.** 1,143 final `cry:<formKey>` T1 entries from 1,142
  unique vendored files in `files/audio/cries/`. A form with a PokeAPI form id
  uses `audio/cries/<pokeapiId>.ogg` from the pinned PokeAPI/cries commit
  `b3a9044bb839b5e3152aaa536c7b463a0fcf0140`. `cherrim-sunshine` has no
  distinct form cry and intentionally shares the species-default `cherrim`
  file `421.ogg`, with the shared file noted in its manifest modification.
  These are the only two primary slots that share a file.
- **Upstream MP3 payloads.** Five pinned PokeAPI/cries payloads are MP3 audio
  under `.ogg` paths (`melmetal`, `meltan`, `oricorio-pom-pom`, `pikachu` and
  `ursaluna-bloodmoon`). The vendor tool transcodes them to true Ogg Vorbis
  with ffmpeg/libvorbis; their manifest entries record `format: "ogg"` and the
  modification, and the mapping records `transcodedFrom: "mp3"`. All 1,143
  primary slots are Ogg Vorbis.
- **Fallback bank.** 1,143 final `cry-fallback:<formKey>` T0 entries, one per
  canonical form, in `files/audio/cry-fallback/`. The 86 M1 slice files keep
  their #86 provenance and bytes; the 1,057 missing files were synthesized with
  the same `build_cry` design into 48 kHz mono Ogg Vorbis one-shots. Every
  fallback is `authorship: "ai-generated"`, CC0-1.0, and falls back to
  `placeholder:audio-one-shot`.

Each primary falls back through its own form's fallback and then
`placeholder:audio-one-shot`. `cries.json` keeps `requiredSlots: []`; the cry
slots are derived per form and the coverage report accounts for all 2,286.

The reviewed authoring tools are
[`tools/audio/vendor_tpc_cries.py`](../../tools/audio/vendor_tpc_cries.py), the
explicit network authoring step that is never runtime code, and
[`tools/audio/generate_m3_cry_fallbacks.py`](../../tools/audio/generate_m3_cry_fallbacks.py),
the deterministic offline fallback generator. They write
`tools/audio/m3-tpc-cry-mapping.json` and
`tools/audio/m3-cry-fallback-mapping.json` and both support `--verify-only`.
No runtime code fetches audio over the network.

## M3 form battle/dex pack (#161)

The M3 form battle/dex pack adds 6,342 final T1 entries for the 1,057 forms
the M1 pack did not author. The 86 M1 forms and their 516 battle/dex/variant
entries are left untouched. Every one of the 1,143 admitted forms now has its
six slots:

- `battle:` and `dex:` share one 96×96 static front PNG at
  `art/pokeapi/{stem}.png`, matching the M1 convention;
- `battle-animated:` is the Gen V animated front at
  `art/pokeapi/animated/{stem}.gif`;
- `battle-back:`, `battle-shiny:` and `battle-back-shiny:` are the back,
  shiny-front and shiny-back PNGs under `art/pokeapi/back/`, `shiny/` and
  `back-shiny/`.

The pinned source is PokeAPI/sprites at `d7b009d9`. The pack writes 5,284 new
files: 4,228 static PNGs (front, back, shiny, shiny-back) and 1,056 animated
GIFs. Most forms use the crosswalk's `pokeapi.id`; Cherrim Sunshine, the one
admitted alternate without a PokeAPI row, uses the repository's existing
`421-sunshine` sprite stem. Xerneas has no Gen V animated file at the pin, so
`battle-animated:xerneas` is a final static alias to `art/pokeapi/716.png`
with fallback `battle:xerneas` and `placeholder:art` and its own modification
note. No placeholder is authored for it.

All 1,142 animated GIFs have a 96×96 canvas. 1,080 needed normalization (1,002
of them in this pack) and 62 were already 96×96 and are copied verbatim,
matching the seven M1 files that needed no modification. Normalization uses
the M1 ImageMagick pipeline (`-coalesce`, Mitchell-filter `-resize 96x96>`
only for a larger canvas, transparent `-extent 96x96`, `-layers Optimize`),
preserving native scale, frame timing and loop; every modified entry records
that fact.

The vendoring tool is
[`tools/art/vendor_m3_form_sprites.py`](../../tools/art/vendor_m3_form_sprites.py)
with its mapping at
`tools/art/m3-form-battle-dex-mapping.json`. A full run needs Python 3.10+,
Pillow and ImageMagick 7 and may use the network to fetch the pinned raw
files; `--verify-only` is local. It is an offline authoring tool and is not
part of any pnpm gate or runtime path.

## M3 audio catalogue (#163)

The M3 audio catalogue adds 44 final T0 entries that complete the #21 score and
one-shot bank to 24 loops, 3 stingers and 40 SFX:

- 13 zone field loops `music:field-<zone>` — Glimmerwood, Mirewood Basin,
  Harborline (field), Canopy Reach, Cinderworks, Sunscar Badlands, Cinder
  Caldera, Frostveil Highlands, Wayfarer Ruins, Tideglass Archipelago,
  Spireward Range, Skyreach Spires, and Deepreach (Hearthplain already ships);
- three battle loops `music:battle-league`, `music:battle-legendary`, and
  `music:battle-seam` (wild and trainer battles already ship);
- `music:harborline` (Harborline settlement), `music:facility` (shared
  healing/shop/storage interior), and `music:credits`;
- `stinger:completion`, the only new stinger. The delivered `stinger:victory`
  and `stinger:acquisition` are not re-authored or double-counted;
- the pinned 24-cue SFX set: `sfx:menu-open`, `sfx:menu-close`,
  `sfx:bag-open`, `sfx:party-open`, `sfx:pc-open`, `sfx:tab-move`,
  `sfx:screen-transition`, `sfx:door`, `sfx:stairs`, `sfx:pickup`,
  `sfx:field-heal`, `sfx:waypoint`, `sfx:bike-dash`, `sfx:run-away`,
  `sfx:stat-up`, `sfx:stat-down`, `sfx:status-tick`, `sfx:low-hp`,
  `sfx:move-miss`, `sfx:super-effective`, `sfx:not-very-effective`,
  `sfx:badge-get`, `sfx:quest-update`, and `sfx:tm-learn` (the M1 16 stay,
  for 40 total).

Every new id is in `audio.json`'s `requiredSlots`, so `pnpm assets:coverage`
and `pnpm m3:coverage` account for all of them. Each entry is final
(`placeholder: false`), `tier: "T0"`, `authorship: "ai-generated"` (tool/model
disclosed in `author`), CC0-1.0, and carries a local `audio/.../*.ogg` file,
provenance at the #163 issue, and the documented fallback (`placeholder:audio-loop`
for loops, `placeholder:audio-one-shot` for the fanfare and SFX). Loops record
`loop: true` with `loopStartSeconds: 0` and `loopEndSeconds` equal to the
duration; the fanfare and SFX record `loop: false`.

The generator is
[`tools/audio/generate_m3_audio.py`](../../tools/audio/generate_m3_audio.py), an
offline Python/ffmpeg authoring tool built on the M1 synthesis engine; it
writes `tools/audio/m3-audio-mapping.json`. The applier is
[`tools/audio/apply_m3_audio.py`](../../tools/audio/apply_m3_audio.py) and the
independent technical verifier is
[`tools/audio/verify_m3_audio.py`](../../tools/audio/verify_m3_audio.py); its
result is recorded in
[`docs/m3-audio-verification.md`](../../docs/m3-audio-verification.md).
Regeneration needs Python 3.10+ and ffmpeg; none of these tools run in the
pnpm gate.

The 20 MB first-build audio budget continues to measure the frozen M1/M2
package pinned in `tools/audio/first-build-audio-ids.json` (25 fixed cues and
the 86 slice form cry slots, 8,872,761 bytes of files). The M3 catalogue and
the #164 cry corpus are reported separately by `pnpm size:check` as
`full-audio` with no ceiling; the full offline-media ceiling remains an M4
measurement.

## Manifest entry fields

Every entry carries stable provenance and fallback facts:

- `id` — a stable logical id whose prefix is its partition: `battle:`,
  `battle-animated:`, `battle-back:`, `battle-shiny:`, `battle-back-shiny:`,
  `dex:`, `overworld:`, `ui:`, `env:`, `sprite:`, `font:`, `music:`, `stinger:`,
  `sfx:`, `ambience:`, `cry:`, `cry-fallback:` or `placeholder:`;
- `tier` — `T0`, `T1` or `T2`; T3 never ships and is rejected;
- `placeholder` + `authorship` — `true`/`placeholder` for stand-ins, or
  `false`/`human` or `false`/`ai-generated` for final assets; AI-generated
  entries are permitted and must be disclosed;
- `source`, `author`, `license`, optional `licenseUrl`, optional `copyright`,
  `url`, `modifications` — provenance metadata; final entries need an
  `https://` URL, placeholders use `local:`;
- `format`, `file` — the local vendored file, relative to `files/`; a URL or a
  path outside the pack is rejected;
- `fallback` — ordered logical ids tried when the file cannot be loaded. Every
  non-`placeholder:` entry must have at least one fallback, every fallback must
  resolve, and cycles are rejected. Chains terminate at a `placeholder:` entry;
- `audio` — audio entries carry `durationSeconds`, `loop`, `loopStartSeconds`
  and `loopEndSeconds`; music and ambience must loop, stingers/SFX/cries are
  one-shots.

The same logical id may appear only once across every manifest source file.
Art and audio source files may only declare ids from their own category;
`placeholder:` ids are shared by both. A final font entry must carry an OFL
license (`OFL-*`) and a copyright notice so `OFL-NOTICES.md` can be generated.
An error location is either a source-file path or `assets.<logical-id>`.

## Replacing placeholders

The authored non-terminal placeholder is `overworld:trumbeak`. A future asset
can replace it, any derived starter placeholder, or any terminal placeholder,
without a code change:

1. Put the delivered file under `files/` and keep the entry's `id` (and the
   form `assetKey`/cry slot) unchanged.
2. Update `tier`, `source`, `author`, `license` (and `licenseUrl`/`copyright`
   for OFL or other attribution requirements), `url`, `modifications`,
   `format` and `file`.
3. Set `placeholder: false` and `authorship: "human"` or `"ai-generated"` as
   applicable. For AI-generated work, name the generating tool/model in
   `author` and disclose the authorship in the credits.
4. Keep a fallback chain ending in the relevant `placeholder:*` entry (for
   example animated T1 sprites fall back to static, then to placeholder). A
   format fallback (OGG primary to MP3) is a separate logical entry in the same
   chain, for example `music:title` -> `music:title-mp3` ->
   `placeholder:audio-loop`.
5. Run `pnpm validate` and `pnpm content:build`.

For a derived starter placeholder, steps 1–3 mean adding the entry to the
appropriate category source (`forms.json` for art slots, `cries.json` for cry
slots) with `placeholder: false` and the real authored provenance, plus the
same fallback chain. The loader keeps that entry and derives placeholders only
for the slots that still have none.

Audio cue ids in the first-build package are:

- music: `music:title`, `music:field-hearthplain`, `music:town`,
  `music:battle-wild`, `music:battle-trainer`;
- stingers: `stinger:victory`, `stinger:acquisition`;
- SFX: `sfx:menu-move`, `sfx:confirm`, `sfx:cancel`, `sfx:error`,
  `sfx:text-tick`, `sfx:encounter-whoosh`, `sfx:ball-throw`,
  `sfx:ball-shake`, `sfx:ball-catch`, `sfx:ball-break`, `sfx:hit`,
  `sfx:faint`, `sfx:level-up`, `sfx:evolution`, `sfx:heal`, `sfx:item-get`;
- ambience: `ambience:field-outdoor`, `ambience:town`.
- cry fallbacks: `cry-fallback:<formKey>` for every slice form; each primary
  `cry:<formKey>` falls back to it, then to `placeholder:audio-one-shot`.

The full cry corpus extends those first-build ids to every canonical form; the
first-build audio budget continues to count only the 86 slice forms' cry files.

`sfx:ball-catch` is the accepted "ball click/catch" one-shot and
`sfx:item-get` is the accepted item-get spelling.

## Generated output and runtime use

`pnpm content:build` writes, alongside `manifest.json` and the hashed chunks:

- an `assets` boot family whose records are the validated manifest entries;
- `assets/<entry.file>` for every referenced local file;
- `ASSETS.md` (deterministic per-asset credits) and `OFL-NOTICES.md`.

Generated output is deterministic and timestamp-free. `.generated/content` is
served at `/content/` by the Vite dev/preview middleware in `apps/web`; a
production host must map the built content directory to `/content/` as well so
the browser loads only local, same-origin files.

Application code reads entries through `ContentSession.getAsset(id)` /
`listAssets()` from `@pokeworld/application`. The portable audio service is
`createAudioService` from `@pokeworld/adapters/audio`; browser code imports the
browser-safe `@pokeworld/adapters/browser` entry (never the node entry) and
constructs the Web Audio backend with `createWebAudioBackend`. The service
implements the accepted #21 playback contract: gesture unlock, no playback
before the gesture, three-channel mix (Music 70%, SFX 80%, Cries 70%) plus
master mute, 0.3–0.5 s music crossfades, one-shot stingers, lazy music,
preloaded SFX, on-demand cries, suspend/resume, and fallback-to-placeholder on
a failed local load.
