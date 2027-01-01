# M3-29 Niv team move deviation

`research/17-gym-teams.csv` lists Niv's Ice gym at top level 36 with:

- Alolan Ninetales — Blizzard, Aurora Beam, Aurora Veil, Confuse Ray
- Alolan Sandslash — Blizzard, Icicle Crash, Iron Head, Slash
- Galarian Darmanitan — Ice Punch, Ice Fang, Headbutt, Uproar
- Lapras — Ice Beam, Surf, Confuse Ray, Ice Shard
- Mamoswine — Earthquake, Ice Shard, Ancient Power, Mist

The production gym validator requires every authored gym move to be a
level-up move at or below the member's level, and Frostveil's band tops out at
level 36. Lapras's Ice Beam (level 45) and Surf (not a level-up move) and
Mamoswine's Earthquake (level 51) fail that rule, so the accepted roster cannot
pass validation exactly as listed.

Decision for M3-29 (following the M3-13 Tansy precedent in
`docs/m3-tansy-team-deviation.md`): keep the accepted five species, forms,
abilities, natures, held items, 5-Pokémon team, and top level 36. Ninetales,
Sandslash, and Darmanitan keep their four accepted moves each. The three
illegal entries are omitted rather than changing the member levels, changing
the zone band, or relaxing the gym-move validator; Lapras keeps Confuse Ray
and Ice Shard, and Mamoswine keeps Ice Shard, Ancient Power, and Mist.

Niv's Boss plan opens with Ninetales's Aurora Veil and prefers only moves the
authored roster knows. The accepted identity is otherwise intact: Ninetales
still leads with Snow Warning, Sandslash still carries Slush Rush, Mamoswine
still holds its Life Orb, and all five accepted held items are used. There is
no rematch after the Frostveil badge.

This note and the matching comment in `tests/frostveil-stories.test.ts` record
the deviation so it can be reconciled against the source roster in a later
content pass.
