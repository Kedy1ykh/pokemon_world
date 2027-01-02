# Acceptance manifest

`manifest.json` is the checked-in acceptance manifest shared by the headless
and browser acceptance layers. It pins the four lane seeds, the content and
save-schema versions, and the canonical acquisition plan.

- `manifestVersion` — version of this acceptance-manifest contract.
- `contentVersion` / `contentFormatVersion` — the generated production
  content the lanes accept.
- `saveSchemaVersion` — the save schema the lanes accept.
- `seeds` — one uint32 seed for `bootstrap`, `completion`, `uniqueness`, and
  `save-integrity`. Scenario seeds derive deterministically from these.
- `plan` — the content-derived full-corpus single-save acquisition plan that
  both pilots execute: all 1,025 species, all 99 persistent form flags, and
  all 94 Legendary/Mythical quests.
- `planHash` — the canonical hash of `plan`. The planner's gate checks both
  together with `requirePlanHash` in `validate --m3-gate`; the retained M2 gate
  keeps checking the frozen slice plan against `design/m2-gate.json`. A
  content change that changes the plan updates the manifest as a reviewable
  change.

The manifest is validated by `validateAcceptanceManifest` in
`@pokeworld/application/acceptance` and is compiled into the acceptance build
only. See [docs/acceptance.md](../docs/acceptance.md) for the build separation,
bridge surface, save port, and bootstrap contract.
