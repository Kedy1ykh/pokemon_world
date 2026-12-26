# M1 authoring-velocity checkpoint

- **Ticket:** [#87](https://github.com/Kedy1ykh/pokemon_world/issues/87) (M1-H3); parent [#48](https://github.com/Kedy1ykh/pokemon_world/issues/48)
- **Measurement date:** 2026-12-26 (Asia/Singapore)
- **Status:** first calibration checkpoint recorded; the M3 content-authoring row is re-baselined.

## Measurement method

The method is an **owner-reported retrospective estimate**, explicitly chosen
for this checkpoint. No contemporaneous owner-hours log exists in the
repository or in the local DSH records. The owner supplied the figures on
2026-12-26 as **2 focused hours for each of the five required buckets**.

- The measurement unit is the owner's focused hours, including the owner's
  prompting and review of the AI-assisted authored content. Agent execution
  time is not owner capacity and is excluded from the calibration.
- The figures are rounded whole-hour estimates, not an instrumented time
  study. The measurement date is the date the estimate was recorded.
- The second authoring-velocity checkpoint, after M3 wave 1, must test this
  estimate at scale.

In scope: the whole M1 content-authoring row, grouped into the five required
buckets:

- **Sub-areas** — Starter Town, Millrace Run, Quarry Stair, Old Barrow and
  their service interiors, including the starter handoff, shop/healing
  content, bike/dash task, cast, dialogue and interactions.
- **Wild entries** — the 35 Hearthplain primary wild entries and their
  authored spawn/encounter content.
- **Orris** — the Orris seed-crate Request and its journal, flags, reward and
  world change.
- **Marlow** — Marlow's Normal gym, team, battle plan, dialogue and badge.
- **Diancie** — Diancie's four-beat quest, its content and its unique
  encounter.

Out of scope: engineering and code-owned handlers, the content pipeline and
validators, tests, art, audio and QA. Art, audio and QA hours were not
recorded; this log records none.

## Measured owner hours

| Required bucket | Owner-reported focused hours |
|---|---:|
| Sub-areas | 2.0 |
| Wild entries | 2.0 |
| Orris quest | 2.0 |
| Marlow's gym | 2.0 |
| Diancie's quest | 2.0 |
| **Total** | **10.0 h (= 0.25 pw)** |

The M1 build-plan comparator is **3 / 4 / 6 pw** (low / expected / high) =
**120 / 160 / 240 focused hours** at 40 hours per person-week. The measured
10 h is 6.25% of the 4 pw expected and is below the 3 pw low band, so it
triggers the first calibration re-baseline.

## Agent-session context (not used for calibration)

DSH session spans for the five primary content-ticket sessions were:

| Ticket | Session label | Wall-clock span |
|---|---|---:|
| #72 | Starter Town overworld | 73.9 min |
| #74 | Hearthplain field | 45.4 min |
| #82 | Orris quest runtime | 40.4 min |
| #83 | Marlow gym | 65.5 min |
| #84 | Diancie quest | 84.5 min |
| **Total** | | **309.7 min (5.2 h)** |

These sessions include implementation and test work in those tickets, and
the Marlow and Diancie sessions overlap; the sum is agent session time, not
elapsed calendar time. Adjacent tickets (such as the starter-handoff dialogue
ticket) and merge sessions are excluded. This figure is context only: it is
neither content-only nor owner capacity, and it did not enter the calibration.

## First calibration checkpoint

The owner-approved calibration rule is a uniform ratio:

`10 measured owner hours / 160 planned expected hours = 0.0625`

That ratio is applied to the M3 content-authoring row and recalculates the
dependent totals:

| Measure (person-weeks) | Low | Expected | High |
|---|---:|---:|---:|
| M3 content authoring, original | 40.0 | 63.0 | 92.0 |
| M3 content authoring, re-baselined | 2.5 | 3.9 | 5.8 |
| M3 total, original | 102.0 | 158.0 | 224.0 |
| M3 total, re-baselined | 64.5 | 98.9 | 137.8 |
| M0–M4 total, original | 182.0 | 268.0 | 378.0 |
| M0–M4 total, re-baselined | 144.5 | 208.9 | 291.8 |

Display values are rounded to one decimal; the exact expected values are
63 × 0.0625 = 3.9375 pw for M3 content and sums derived from the unrounded
row. The content-authoring row total moves from 47 / 73 / 107 to
9.5 / 13.9 / 20.8 pw. With the accepted capacity baseline (~15 focused hours
per week, 0.375 FTE), the re-baselined expected total is ~10.7 years
(low–high ~7.4–15.0 years), and M0–M3 is ~9.9 years.

The M1 plan row is not rewritten; the measured M1 content estimate is recorded
above. Per #87's content-only scope, only the future M3 content row and its
dependent totals are re-baselined. The AI-affected art and audio rows are not
re-baselined here; [#22](../research/22-build-plan.md) now marks that work as
deferred rather than implying #87 owns it. No code or content scope is added
by this checkpoint.

## Limitations

- This is a single-zone slice with one side quest, one gym and one
  Legendary/Mythical quest, measured by rounded owner recollection. It is a
  checkpoint estimate, not a precision extrapolation.
- The M3 content mix is much broader than M1 (93 Legendary/Mythical quests,
  30 side quests, the main quest and League content, supporting cast and
  trainer content). The post-wave-1 checkpoint is the intended validation.
- Owner hours are not independently verifiable; the method and its limits are
  recorded here so the estimate is not mistaken for an instrumented log.

## References

- [research/22-build-plan.md](../research/22-build-plan.md) — §5, the
  re-baselined effort grid, capacity conversion and calibration checkpoints.
- [docs/m1-gate.md](m1-gate.md) — M1 gate status and exit-criteria assessment.
- [docs/m1-audit.md](m1-audit.md) — no-slice-shortcut audit.
