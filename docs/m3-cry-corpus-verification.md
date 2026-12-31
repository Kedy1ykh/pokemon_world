# M3 full cry corpus verification (#164)

**Result: PASS**

Technical verification of the full form-keyed cry corpus. Audio was not
auditioned by ear. The first-build audio record remains
[`audio-verification.md`](audio-verification.md).

## Scope and counts

| Item | Count |
|---|---:|
| Canonical form keys | 1,143 |
| Final `cry:<formKey>` primary slots | 1,143 |
| Unique TPC files vendored | 1,142 |
| Final `cry-fallback:<formKey>` slots | 1,143 |
| Unique fallback files | 1,143 |
| Derived form cry slots in coverage | 2,286 |
| Audio slots reported present / missing | 2,355 / 0 |
| Runtime assets after the full corpus | 11,180 (11,129 final, 51 placeholder) |

The 86 M1 slice `cry:` entries, the 86 M1 slice `cry-fallback:` entries and
their files are preserved byte-identically. 1,056 TPC files and 1,057 fallback
files were added.

## TPC primary corpus

- Source: PokeAPI/cries pinned commit
  `b3a9044bb839b5e3152aaa536c7b463a0fcf0140`, `cries/pokemon/latest/{id}.ogg`.
- 1,142 unique files (16,595,147 bytes), 1,143 primary form slots.
- `cherrim-sunshine` intentionally shares the species-default `cherrim` file
  `421.ogg`; it is the only two-slot file share and carries a manifest
  modification note.
- All 1,143 primary slots are Ogg Vorbis. Five pinned upstream payloads are
  MP3 audio under `.ogg` paths — `melmetal`, `meltan`, `oricorio-pom-pom`,
  `pikachu`, `ursaluna-bloodmoon` — transcoded to true Ogg Vorbis with
  ffmpeg/libvorbis; they carry `format: "ogg"`, a manifest modification note,
  and `transcodedFrom: "mp3"` in the mapping.
- Every TPC entry is `tier: "T1"`, `authorship: "human"`, author
  `The Pokémon Company`, TPC license/copyright metadata, a pinned raw URL, and
  the chain `cry:<formKey>` -> `cry-fallback:<formKey>` ->
  `placeholder:audio-one-shot`.
- Format, duration and local-file mapping:
  `tools/audio/m3-tpc-cry-mapping.json`
  (SHA-256 `b7fefa457c3a83931c0ce6b5e826a0915d53baa9a5bda2dacf9300435c20387e`).
- TPC file digest (`audio/cries/<id>.ogg:<sha256>` sorted lines):
  `aea7f8ea859b9547f348f5e5056068037102a7764c9efa2054c32caf2fb70f23`.

## Fallback bank

- 1,143 final `cry-fallback:<formKey>` T0 entries, each with
  `cry-fallback:<formKey>` -> `placeholder:audio-one-shot`.
- The 86 M1 files are unchanged; the 1,057 missing files were generated with
  the same deterministic `build_cry` synthesis (seed from form key, canonical
  types, base stats and weight) and the same mastering path. The 1,057 new
  entries record the #164 source/URL and the 86 M1 entries keep #86 provenance.
- All 1,143 fallback files are 48 kHz mono Ogg Vorbis one-shots
  (11,169,062 bytes); duration range 0.460–0.935 s. The generator's mastering
  pass reported zero loudness-target or true-peak warnings (-18 LUFS target,
  true peak <= -1.0 dBTP).
- Every fallback entry is `tier: "T0"`, `authorship: "ai-generated"`, author
  `DeepSeek Harness (deepseek-flash)`, CC0-1.0, with the no-third-party-samples
  modification note.
- Format/duration/local-file mapping:
  `tools/audio/m3-cry-fallback-mapping.json`
  (SHA-256 `df3da6da74dc0c6c512446354631bf12b7a00d61f02fe2d1e1b4d02593ac96e4`).
- Fallback file digest (`audio/cry-fallback/<formKey>.ogg:<sha256>` sorted
  lines): `a13a13895e4fd357abbfb4d2a5d17abb83b367fb2be9365b0deea0d9b33556db`.

## Coverage and credits

`pnpm assets:coverage` reports `ok: true`; all 2,286 form cry slots are
present, with 0 audio placeholders and 0 missing audio slots, and the form cry
completion brings every form's full slot set to final. `m3:coverage` reports
the `assets.audioSlots` category as expected 2,355 / actual 2,355 / ok (31
unrelated M3 gaps remain).

Generated `ASSETS.md` lists every primary and fallback id with its authorship,
license, local file and fallback chain, including the shared `421.ogg` TPC
file and the five upstream MP3 payloads transcoded to Ogg Vorbis.

## Commands run

```text
python3 tools/audio/vendor_tpc_cries.py --verify-only
  verified 1143 primary cries: 0 error(s)
python3 tools/audio/generate_m3_cry_fallbacks.py --verify-only
  verified 1143 fallback cries: 0 error(s)
pnpm assets:coverage
  ok: true; audioSlots present 2355, placeholder 0, missing 0
pnpm m3:coverage
  assets.audioSlots expected 2355, actual 2355, ok: true
```

The vendor script is the explicit network authoring step and is not part of
the pnpm gate. No runtime code fetches audio over the network: every manifest
entry names a local file under `content/assets/files/`.
