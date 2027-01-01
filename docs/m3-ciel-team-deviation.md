# M3-37 Ciel team move deviation

`research/17-gym-teams.csv` lists Ciel's Psychic gym at top level 58 with:

- Alakazam — Psychic, Calm Mind, Shadow Ball, Energy Ball
- Reuniclus — Psychic, Focus Blast, Shadow Ball, Recover
- Bronzong — Gyro Ball, Heavy Slam, Psychic, Stealth Rock
- Sigilyph — Air Slash, Psychic, Shadow Ball, Calm Mind
- Gardevoir — Psychic, Moonblast, Calm Mind, Thunderbolt

The production gym validator requires every authored gym move to be a
level-up move at or below the member's level, and Skyreach's band tops out at
level 58. Shadow Ball, Energy Ball, Focus Blast, Stealth Rock, and Thunderbolt
are machine moves rather than level-up moves for these forms, so the accepted
roster cannot pass validation exactly as listed.

Decision for M3-37 (following the M3-13 Tansy and M3-29 Niv precedent in
`docs/m3-tansy-team-deviation.md` and `docs/m3-niv-team-deviation.md`): keep
the accepted five species, forms, abilities, natures, held items, 5-Pokémon
team, and top level 58. The five illegal machine moves are omitted rather than
changing the member levels, changing the zone band, relaxing the gym-move
validator, or adding replacement moves. Alakazam keeps Psychic and Calm Mind;
Reuniclus keeps Psychic and Recover; Bronzong keeps Gyro Ball and Heavy Slam;
Sigilyph keeps Air Slash and Psychic; Gardevoir keeps Psychic, Moonblast, and
Calm Mind.

Ciel's Boss plan opens with Alakazam's Calm Mind and prefers only moves the
authored roster knows. The accepted plan's Stealth Rock step is therefore
omitted with the move; the plan still pivots through Reuniclus's Recover and
closes with Gardevoir's Psychic. The accepted identity is otherwise intact:
Alakazam and Reuniclus still carry Magic Guard, Bronzong still carries
Levitate, Sigilyph still carries Magic Guard, Gardevoir still carries Trace,
and the accepted held items (Life Orb, Leftovers, Twisted Spoon) are all used.
There is no rematch after the Skyreach badge.

This note and the matching comment in `tests/skyreach-stories.test.ts` record
the deviation so it can be reconciled against the source roster in a later
content pass.
