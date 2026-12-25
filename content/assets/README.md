# Slice asset manifest and pack

This directory is the authored source for the M1 asset manifest (#70). The
content pipeline validates it, emits the runtime `assets` family, copies the
vendored files into the generated content bundle, and writes `ASSETS.md` plus
`OFL-NOTICES.md`. Nothing here is fetched at runtime: every entry names a local
file under `files/`.

```text
content/assets/
  manifest/
    scope.json   # slice coverage roots (zones, extra form keys, evolutions)
    forms.json   # battle:/dex:/overworld: form slots
    art.json     # original sprite slots + its placeholder terminal
    ui.json      # UI chrome, type/status badges, ball sprites, item icons
    env.json     # environment, props, buildings and the shared backdrop
    font.json    # the one OFL font slot
    audio.json   # first-build music, stingers, SFX, ambience + placeholders
    cries.json   # cry slots for the slice forms
  files/         # vendored local files, paths referenced by entries
    art/pokeapi/ # T1 battle/dex sprites (86 files, shared by both slots)
    art/pmd/     # T2 PMD SpriteCollab Idle overworld sheets (85 files)
    audio/cries/ # T1 TPC cries (86 files)
    audio/ambience/ # two CC0 ambience beds
    fonts/silkscreen/ # one OFL font
    placeholders/placeholder-art.svg
    placeholders/placeholder-audio.wav
  licenses/      # pack-level license texts and source record
```

At this snapshot the manifest has 346 final entries and 83 placeholders
(including the three `placeholder:` terminals). The final T1/T2/CC0/OFL
entries are vendored from the pinned web sources recorded in
[`licenses/README.md`](licenses/README.md); they are accepted under the #10
tiers, not legal clearance. The remaining placeholders are the 56 original
T0 art slots, one PMD overworld gap, the 23 music/stinger/SFX
slots, and the three terminals. The synthesized cry fallback
bank and separate animated/back/shiny T1 slots are additional work, not
existing manifest entries.

The pack is slice-scoped, not corpus-scoped. The `m1-integration` content
derives the slice forms from `scope.json`:

- every wild entry appearance in the coverage zones (Hearthplain);
- every starter selection form when `design/starters.json` configures a
  `subset` (the accepted 27-species pool; today the M0 `all` selection adds
  nothing, and the Hearthplain entries already include the slice starters);
- the explicit `coverage.formKeys` roots (Diancie and Carbink for the mythical
  quest);
- every form reachable through the design evolution outcomes when
  `followEvolutions` is true.

For each derived form the pipeline requires the three existing form
`assetKeys` (`battle:<formKey>`, `dex:<formKey>`, `overworld:<formKey>`) and a
`cry:<formKey>` slot. It also derives the 18 type badges, 6 status badges,
23 ball sprites and the fixed `requiredSlots` declared by each category file.

## Manifest entry fields

Every entry carries stable provenance and fallback facts:

- `id` — a stable logical id whose prefix is its partition: `battle:`, `dex:`,
  `overworld:`, `ui:`, `env:`, `sprite:`, `font:`, `music:`, `stinger:`, `sfx:`,
  `ambience:`, `cry:` or `placeholder:`;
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

## Replacing the remaining placeholders (T0 art #85 / audio #86)

The 346 final web-vendored entries cover the accepted T1/T2 primary slots,
the two CC0 ambience beds, and the OFL font. Final art and audio replace the
remaining 83 placeholder entries without a code change:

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

Audio cue ids in the first-build package are:

- music: `music:title`, `music:field-hearthplain`, `music:town`,
  `music:battle-wild`, `music:battle-trainer`;
- stingers: `stinger:victory`, `stinger:acquisition`;
- SFX: `sfx:menu-move`, `sfx:confirm`, `sfx:cancel`, `sfx:error`,
  `sfx:text-tick`, `sfx:encounter-whoosh`, `sfx:ball-throw`,
  `sfx:ball-shake`, `sfx:ball-catch`, `sfx:ball-break`, `sfx:hit`,
  `sfx:faint`, `sfx:level-up`, `sfx:evolution`, `sfx:heal`, `sfx:item-get`;
- ambience: `ambience:field-outdoor`, `ambience:town`.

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
