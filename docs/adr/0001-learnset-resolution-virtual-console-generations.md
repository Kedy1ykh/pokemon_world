# ADR-0001: Learnset resolution ignores virtual-console-only generations

- Status: Accepted
- Date: 2026-12-24
- Issue: #89 (M1 content fix)

## Context

M0 resolved each form's learnset by taking the highest Showdown generation
code present and keeping only that generation's rows. Pidgey and Rattata have
Gen VIII `8V` (virtual-console) rows alongside Gen VII `7L`/`7M`/`7E`/`7T`
rows, so Generation VIII won and every substantive Gen VII row was dropped,
leaving a learnset with no level-up moves. The same rule left Meltan with an
empty learnset because its only Gen IX rows are event (`S`) rows that are
stripped from canonical data.

## Decision

A generation competes for the learnset only when it contributes at least one
admitted non-virtual-console row (`L`, `E`, `T`, `R`, or a TM-catalogue `M`).
The latest such generation wins and all of its rows are kept. Virtual-console
rows from later generations are retained as `virtual-console` methods, so
accepted Virtual Console learnability survives without letting a
virtual-console-only generation shadow substantive rows. A generation with
only virtual-console rows, or only stripped event/Dream World rows, does not
win while an older generation has substantive rows. If no generation has a
substantive row, the latest generation present wins.

The winning generation supplies the record's `generation` field. Machine
(`M`) rows are admitted only for moves in the accepted 277-move TM catalogue
(`design/moves.json` `tm`); legacy-generation TMs outside that catalogue are
dropped. This keeps the accepted 277-TM, 766-reminder-covered, and
12-machine-only contracts exact.

## Consequences

- Pidgey and Rattata recover their Gen VII level-up moves while keeping the
  accepted `8V` virtual-console rows. Every species in the M1 27-species
  starter pin has a level-up move at level 5 or lower.
- Meltan now resolves from Generation VIII instead of an empty Gen IX
  learnset.
- Generation counts change from 820/282/41 (IX/VIII/VII) to 819/269/55.
  The 1,143 forms, 1,105 learnsets, 778 moves, 277 TMs, 766 reminder-covered
  moves, and 12 machine-only moves remain unchanged.
- `design/moves.json` method flags grow for the restored rows; the generated
  canonical learnsets are still produced only by `pnpm data:import` from the
  pinned cache.
- Derived slice coverage expands: the restored level-up rows make Pursuit and
  Sucker Punch slice-reachable, so their bespoke move-handler declarations move
  from M2 to M1 per the slice contract (their behavior remains the
  slice-handler ticket's work).
- Rollback: revert the resolver rule, this decision, the method-flag updates,
  and the generation-count contract, then re-run `pnpm data:import`.
