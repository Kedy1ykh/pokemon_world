# Test-only fixture family

This directory is a walking-skeleton fixture for the M0 content pipeline seam. It is **not admitted game content**.

It exists to prove that one content family can travel the whole path:

`pinned fixture snapshot -> canonical -> field-level overrides -> design layer -> validation -> content-addressed bundle and manifest -> headless content loader`

The real pinned PokeAPI/Showdown acquisition and the first production content family replace this fixture in M0-02. Keep it out of `content/` and out of runtime output.

The fixture family is intentionally synthetic: `fixture-records` records carry only a display name, power, tags, optional notes, and a nested design ruling. The lock pins the snapshot file by revision, snapshot date, and SHA-256.
