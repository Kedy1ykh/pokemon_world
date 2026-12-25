# M1 gate: commands, exit criteria, and outstanding items

This note records the M1 gate wiring from #96 and the assessment of the #45 §2
exit criteria. The audit snapshot is based on `m1-integration` at `fb44b09`
(Marlow's gym #83, Diancie #84, the production Chromium smoke #95, the battle
Bag-item handlers #97, and the #95 late-autosave race fix merged; 2026-12-25),
with the CI/docs/audit work of #96 and the #98 review fixes applied. Re-run the commands
below for the current branch status; the gate is authoritative, not this note.

## Gate commands

| Command | Role |
|---|---|
| `pnpm typecheck` | Strict TypeScript build. |
| `pnpm arch:check` | Package boundaries and headless-environment check. |
| `pnpm validate` | **Blocking** offline M1 gate. Runs `validate --m1-gate`: full M0 content contract plus the M1 slice roots, 35 Hearthplain entries, 4 sub-areas, 27-species starter subset, Orris, Diancie, Marlow, bike/dash, maps/waypoints/healing/POIs, handler staging/implementation, and asset/audio manifest coverage/fallback. |
| `pnpm validate:m1-gate` | Explicit alias of the strict gate. |
| `pnpm slice:coverage` | Deterministic report of derived slice coverage and pending roots; not the blocking gate. |
| `pnpm test` | Full Vitest suite at the content, rules, save-service, adapter, and UI seams. |
| `pnpm build` | Production web build, content bundle build, and size checks. |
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
3. **Gate (offline):** typecheck, architecture boundaries, full M1 validation,
   the strict gate alias, slice coverage, tests, production build,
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

## M1 exit criteria from #45 §2

The accepted criteria are in `research/22-build-plan.md` §2. Assessment at the
audit snapshot:

| Exit criterion | Status | Evidence / remaining item |
|---|---|---|
| A browser session completes every slice item on one save, with the PR smoke and slice tests green. | **Pass** | The #95 production Chromium journey exists and passes locally (~137–160 s test / ~2.4–2.7 m wall with the system-Chrome fallback, well under the 10-minute budget); CI installs bundled Chromium in setup and runs it after the production build. The slice tests are green. |
| The 27-species pool and the full 312-species pool are isolated by configuration. | **Pass** | `design/starters.json` holds 312 records and `selection: { kind: "subset", speciesIds: [...27] }`; `selectStarterPool` applies the selection; coverage/validation reject drift. No pool records are rewritten. |
| The slice's measured content-authoring velocity is recorded and filed as the first calibration checkpoint; re-baseline M3 if needed. | **Outstanding — human prerequisite #87 (M1-H3)** | No authoring-velocity log is checked in; no M3 re-baseline has been made. Do not fabricate hours or claim the calibration is done. |
| The slice content is included in the acceptance plan from the start; no slice-only save format or content shortcut survives into M2. | **Pass for save/content/pipeline; art/audio packs open** | The no-slice-shortcut audit is in [m1-audit.md](m1-audit.md). The full save shape, canonical IDs, starter configuration, handler milestones, and pipeline are in place. The art (#85) and audio (#86) packs are partially web-supplied but still open, so the slice's art/audio acceptance items are not closed. |

## Open prerequisites (do not close #88 without them)

| Ticket | Requirement | Status at audit |
|---|---|---|
| #85 (M1-H1) | Slice T0/T1/T2 art pack and manifest provenance. | **Open — partially supplied.** All 86 `battle:`/`dex:` T1 slots, 85 `overworld:` T2 PMD Idle slots, and the OFL font have vendored files and pinned provenance. The 56 original T0 art slots (50 UI, 4 environment, 2 sprite) remain placeholders, as does the Trumbeak overworld gap. No separate animated/back/shiny manifest entries exist. |
| #86 (M1-H2) | First-build audio pack (five loops, victory/acquisition stingers, 16 SFX, two ambience beds, cries + fallback) and provenance. | **Open — partially supplied.** All 86 TPC cry primaries and both CC0 ambience beds have vendored files and provenance. The 5 loops, 2 stingers, and 16 signature SFX remain placeholders; the synthesized cry fallback bank is still absent. |
| #87 (M1-H3) | Authoring-velocity log and first calibration checkpoint, with any M3 re-baseline. | **Open.** Artifact absent. |

The manifest has 346 final and 83 placeholder entries (three of them
`placeholder:` terminals). Placeholders remain labelled in the manifest and
generated credits; validation and the first-build audio budget remain active.
The T1/T2/CC0/OFL provenance is pinned in the vendored pack and
`content/assets/licenses/`, but it is not legal clearance. No T0 art or
score/signature-SFX provenance and no authoring hours are asserted here.

## Final gate status at the audit snapshot

- `pnpm validate` / `pnpm validate:m1-gate` pass with zero issues: quests 2,
  maps 9, 41 slice items, pendingRoots 0. All 231 slice-reachable handlers
  (122 move / 68 ability / 41 item) are declared `M1` and implemented.
- `pnpm slice:coverage` succeeds and reports `pendingRoots: []`.
- `pnpm smoke:slice` exists and passes locally with the system-Chrome fallback
  (about 137–160 s test / about 2.4–2.7 m wall); CI runs it with bundled Chromium
  after the production build.
- Art/audio prerequisites #85/#86 and the measurement prerequisite #87 remain
  open. The code/content gate and the
  smoke are green, but the M1 milestone record must not be reported complete
  and #88 must not be closed until those artifacts land.
