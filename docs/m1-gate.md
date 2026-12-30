# M1 gate: commands, exit criteria, and status

This note records the M1 gate wiring from #96 and the assessment of the #45 §2
exit criteria. The original audit snapshot was based on `m1-integration` at `fb44b09`
(Marlow's gym #83, Diancie #84, the production Chromium smoke #95, the battle
Bag-item handlers #97, and the #95 late-autosave race fix merged; 2026-12-25),
with the CI/docs/audit work of #96 and the #98 review fixes applied; the
AI-generated #85/#86 art and audio pack and the #87 authoring-velocity
checkpoint were recorded on 2026-12-26. Re-run the commands below for the
current branch status; the gate is authoritative, not this note. M2-29 flipped
the default `pnpm validate` to the cumulative M2 gate; this note records the
M1 contract, which stays available as `pnpm validate:m1-gate`. See
[m2-gate.md](m2-gate.md) for the current gate and M3 handoff.

## Gate commands

| Command | Role |
|---|---|
| `pnpm typecheck` | Strict TypeScript build. |
| `pnpm arch:check` | Package boundaries and headless-environment check. |
| `pnpm validate` | **Blocking** offline cumulative M2 gate (the default since M2-29); see [m2-gate.md](m2-gate.md). |
| `pnpm validate:m1-gate` | **Blocking** offline M1 gate pinned to the M1 configuration. Runs `validate --m1-gate`: full M0 content contract plus the M1 slice roots, 35 Hearthplain entries, 4 sub-areas, pinned 27-species starter subset, Orris, Diancie, Marlow, bike/dash, maps/waypoints/healing/POIs, handler staging/implementation, and asset/audio manifest coverage/fallback. |
| `pnpm validate:m2-gate` | Explicit alias of the cumulative M2 gate: retained slice-root checks, full-pool starter selection, the complete 961-handler in-scope contract, and the slice acquisition plan checked against the recorded plan in `acceptance/manifest.json`. |
| `pnpm acquisition:plan` | Deterministic report of the slice single-save acquisition plan and its canonical hash; the validation gates enforce the plan. |
| `pnpm slice:coverage` | Deterministic report of derived slice coverage and pending roots, read from the checked-in M1 starter pin; not the blocking gate. |
| `pnpm coverage:handlers` | Deterministic report of full in-scope handler coverage and the declarative/inert behavior table; not the blocking gate. |
| `pnpm test` | Full Vitest suite at the content, rules, save-service, adapter, and UI seams. |
| `pnpm build` | Production web build, content bundle build, static site assembly, size checks, and the acceptance release scan. |
| `pnpm size:check` | Deterministic budgets (shell, boot, maps, first-build audio) and the Phaser no-physics guard. |
| `pnpm smoke:slice` | Production-build Chromium slice journey; requires the built shell/content and starts/cleans up its own local preview server. CI uses bundled Chromium; local machines without it use the documented system-Chrome fallback ([apps/web/e2e/README.md](../apps/web/e2e/README.md)). |

## CI gate

`.github/workflows/ci.yml` keeps setup and gate steps separate:

1. **Setup (network only here):** checkout, pinned pnpm, pinned Node, frozen
   lockfile install, and `pnpm --filter @pokeworld/web exec playwright install
   --with-deps chromium`. The browser cache is
   `.cache/ms-playwright` under the workspace and is passed to the smoke step
   through `PLAYWRIGHT_BROWSERS_PATH`.
2. **Offline proof:** the gate steps assert the job-level
   `npm_config_offline=true` / `pnpm_config_offline=true` environment before
   running.
3. **Gate (offline):** typecheck, architecture boundaries, the cumulative M2
   validation (`pnpm validate`), the pinned M1 validation
   (`pnpm validate:m1-gate`), slice coverage, tests, production build
   (including the static build, size checks, and acceptance release scan),
   deterministic size checks, and the production Chromium slice smoke.

The smoke script is `pnpm --filter @pokeworld/web smoke:slice` →
`playwright test --config playwright.config.ts`. Its Playwright `webServer`
runs `vite preview` on `127.0.0.1:4173`, maps `/content/` to
`.generated/content`, and needs the prior build; CI has no separate server
step. CI does not set `PW_CHANNEL`: the setup step installs bundled Chromium
and the job shares `PLAYWRIGHT_BROWSERS_PATH` with the smoke.

The job timeout is 30 minutes; the smoke budget is at most 10 minutes. Setup
steps override offline mode only for package fetching and the browser download.

## M0 contracts kept intact

The M0 count/validation contract remains enforced in M1: 1,025 species, 1,143
forms (1,025/58/41/19), 778 moves, 295 abilities, 600 items, 522 evolution
outcomes, 487 wild entries, 833 appearances, 25 natural habitats, 8 Glasshouse
exhibits, 94 unique species, and the 312-species starter pool. Validation
reports those counts together with the derived slice counts. The negative M0
fixtures and the M0 report test are unchanged; the new M1 checks are additive.

## M1 pin and M2 foundation (#100)

The M1 starter configuration is pinned in `content/pokemon/design/m1-gate.json`
(the 27-species subset). The M1 gate and slice coverage read that pin instead
of the mutable `design/starters.json` selection, so #126 flips the live design
selection to `{ "kind": "all" }` without moving the M1 contract. Asset
loading receives the same pinned starter selection, so required starter
art/audio slots and the derived slice asset forms stay on the 27-species M1
configuration; the cumulative M2 gate and `pnpm assets:coverage` report still
read the live selection. The 285 starters outside the slice asset scope get
labeled placeholders derived from the fixed 312-species pool, so the full pool
is covered in every build without masking missing final slots on slice forms.
A missing pin fails the gate with
`M1-GATE-PIN-MISSING`.

The cumulative M2 gate is available as `pnpm validate:m2-gate`. It keeps the
slice-root checks, requires the full-pool starter selection, and enforces
declaration and implementation of the full in-scope handler set (961: 428
move, 281 ability, 252 item = 204 held + 23 ball + 25 battle-use). At #100 the
report exposed the staging gaps: 10 undeclared battle-use items (`elixir`,
`ether`, `full-heal`, `full-restore`, `hyper-potion`, `max-elixir`,
`max-ether`, `max-potion`, `max-revive`, `revive`) and 720
declared-but-unimplemented handlers. The rules-complete checkpoint (#127)
closes them: the same content-derived report shows all 961 declared and
implemented with zero undeclared or unimplemented handlers, and the 350
declarative-effect moves, 14 inert-in-singles abilities, and all 600 item rows
resolve to their accepted behaviors. `pnpm coverage:handlers` reports the same
derivation without failing. The M2 gate also derives the slice single-save
acquisition plan and requires the matching plan and hash recorded in
`acceptance/manifest.json`. Since M2-29 the default `pnpm validate` runs that
gate; `pnpm validate:m1-gate` keeps the M1 contract above pinned to the M1
configuration.

The 350 declarative-effect moves and 14 inert-in-singles abilities have a
derived behavior table in the handler coverage report and a deterministic
behavior-test suite in `tests/roster-behavior-table.test.ts`.

## M1 exit criteria from #45 §2

The accepted criteria are in `research/22-build-plan.md` §2. Current assessment:

| Exit criterion | Status | Evidence / remaining item |
|---|---|---|
| A browser session completes every slice item on one save, with the PR smoke and slice tests green. | **Pass** | The #95 production Chromium journey exists and passes locally (~134–252 s test / ~2.2–4.2 m wall with the system-Chrome fallback, well under the 10-minute budget); CI installs bundled Chromium in setup and runs it after the production build. The slice tests are green. |
| The 27-species M1 pin and the full 312-species live pool are isolated by configuration. | **Pass** | `design/starters.json` holds 312 records and `selection: { kind: "all" }`; `design/m1-gate.json` pins the 27-species subset; `selectStarterPool` applies either selection; the M1 gate and slice coverage stay on the pin and the M2 gate/`assets:coverage` use the live pool. No pool records are rewritten. |
| The slice's measured content-authoring velocity is recorded and filed as the first calibration checkpoint; re-baseline M3 if needed. | **Pass — owner-reported retrospective estimate** | [m1-authoring-velocity.md](m1-authoring-velocity.md) records 2 owner-reported focused hours per required bucket, 10 h total, with measurement method and date (2026-12-26). That is 6.25% of the 4 pw (160 h) expected and below the 3 pw (120 h) low; it triggered the M3 re-baseline: M3 content 40/63/92 → 2.5/3.9/5.8 pw, M3 total 102/158/224 → 64.5/98.9/137.8 pw, and overall 182/268/378 → 144.5/208.9/291.8 pw. The measurement is retrospective, not an instrumented timer. |
| The slice content is included in the acceptance plan from the start; no slice-only save format or content shortcut survives into M2. | **Pass for save/content/pipeline/art** | The no-slice-shortcut audit is in [m1-audit.md](m1-audit.md). The full save shape, canonical IDs, starter configuration, handler milestones, and pipeline are in place. #85, #86 and #87 are complete. |

## M1 prerequisite status

| Ticket | Requirement | Status |
|---|---|---|
| #85 (M1-H1) | Slice T0/T1/T2 art pack and manifest provenance. | **Closed — complete.** The 61 T0 art slots (55 UI, 4 environment, 2 player/NPC), 86 T1 `battle:`/`dex:` sprites, the four T1 battle variants (86 animated, 86 back, 86 shiny, 86 shiny-back), 85 T2 PMD overworld sheets and the OFL font are final. The runtime consumes battle/dex, back and animated front sprites, the backdrop, ball/type/status art, the T0 environment tileset/props/buildings, the T0 player/NPC sheets, the T2 PMD overworld sprites, the T0 item-icon sheet and the OFL font, plus the five clean T0 runtime components (menu/dialog/dialogue frame, battle frame, and normal/primary/danger button skins) resolved through the menu and battle catalogs. The pack grew from 56 to 61 T0 entries for those clean components; the original labelled presentation atlases remain reference art, not runtime UI. The 79 non-96×96 animated GIFs are normalized to 96×96 logical canvases with native scale, frame timing and loop preserved. T1 shiny slots are validated and fallback-wired but not selected by M1 content because the slice has no shiny source; that is an M2-or-later display path, not a missing pack slot. Trumbeak's overworld gap is the one allowed non-terminal placeholder. |
| #86 (M1-H2) | First-build audio pack (five loops, victory/acquisition stingers, 16 SFX, two ambience beds, cries + fallback) and provenance. | **Closed — complete.** The 5 loops, 2 stingers, 16 signature SFX, 86-form synthesized cry fallback, 86 TPC cry primaries and both CC0 ambience beds are final. Title, field/town and battle music, stingers, SFX, cries, and the environment-driven ambience beds are wired into the runtime. The full-corpus fallback bank remains M2/M3. The technical loudness/format/loop verification record is committed at [audio-verification.md](audio-verification.md); it is not a listening test. |
| #87 (M1-H3) | Authoring-velocity log and first calibration checkpoint, with any M3 re-baseline. | **Closed — complete.** [m1-authoring-velocity.md](m1-authoring-velocity.md) records the owner-reported retrospective estimate (2 h per bucket, 10 h total; measurement 2026-12-26), the method and its limits, and the first M3 re-baseline. Art, audio and QA hours were not recorded; the AI-affected art/audio rows are explicitly deferred. |

The authored manifest has 894 final and four placeholder entries (the Trumbeak
overworld gap and three `placeholder:` terminals). At load time the pipeline
derives 2,565 more labeled placeholders for the 285 starters outside the slice
asset scope (nine per-form slots each), so the runtime `assets` family has
3,463 entries: 894 final and 2,569 placeholders. The M2 art pack (#125) adds
the seven remaining #29 battle backdrops and 27 T0 screen backdrops; they are
final T0 entries wired into the battle and menu catalogs and leave the M1 gate
green. Placeholders remain labelled
in the manifest and generated credits and are listed by the asset coverage
report; validation and the first-build audio budget remain active. The
T1/T2/CC0/OFL provenance is pinned in the vendored pack and
`content/assets/licenses/`, but it is not legal clearance. AI-generated T0 art
and audio provenance is recorded in the manifests and generated credits; no
human authorship is claimed for those files. No art, audio or QA hours are
asserted here; the content-authoring hours are recorded in
[m1-authoring-velocity.md](m1-authoring-velocity.md).

## Final gate status

- `pnpm validate` / `pnpm validate:m1-gate` pass with zero issues: quests 2,
  maps 9, 41 slice items, pendingRoots 0. All 231 slice-reachable handlers
  (122 move / 68 ability / 41 item) are declared `M1` and implemented.
- `pnpm slice:coverage` succeeds and reports `pendingRoots: []`.
- `pnpm smoke:slice` exists and passes locally with the system-Chrome fallback
  (about 134–252 s test / about 2.2–4.2 m wall); CI runs it with bundled Chromium
  after the production build.
- #85, #86 and #87 are complete. All M1 exit criteria are met, and the
  code/content gate and smoke are green; the M1 gate is complete.
