# M3-13 Tansy team move deviation

`research/17-gym-teams.csv` lists Tansy's Bug gym at top level 14 with:

- Butterfree — Confusion, Gust, Poison Powder, Sleep Powder
- Beautifly — Absorb, Gust, Stun Spore, Morning Sun
- Beedrill — Rage, Fury Attack, Twineedle, Focus Energy

The production gym validator requires every authored gym move to be a
level-up move at or below the member's level, and Glimmerwood's band tops out
at level 14. Beautifly's Stun Spore (level 15) and Morning Sun (level 17) and
Beedrill's Focus Energy (level 20) fail that rule, so the accepted roster
cannot pass validation exactly as listed.

Decision for M3-13 (approved by the ticket lead): keep the accepted species,
abilities, natures, held items, 3-Pokémon team, and top level 14. Butterfree
keeps its four accepted moves. The three illegal entries are omitted rather
than changing the member levels, changing the zone band, or relaxing the
gym-move validator; the only level-14-legal level-up moves left are
Beautifly's Absorb and Gust and Beedrill's Rage, Fury Attack, and Twineedle.
Tansy's Boss plan opens with Butterfree's Sleep Powder and prefers only moves
the authored roster knows. The team still uses its accepted Sitrus Berry and
Silver Powder held items.

This note and the matching comment in `tests/gym-content.test.ts` record the
deviation so it can be reconciled against the source roster in a later content
pass.
