# M3-19 Maren's Black Sludge fix

`research/17-gym-teams.csv` gives Maren's Harborline gym a Qwilfish holding
Black Sludge at top level 18. `content/pokemon/design/gyms.json` authors that
accepted team, held item, ability, nature, moves, and level unchanged.

The battle engine's Black Sludge end-of-turn handler did not check whether its
holder had fainted during the turn. A Poison-type holder that fainted while its
side still had a bench was therefore healed by its own Black Sludge at turn
end and stayed in play, so the accepted Maren team could not be defeated. The
handler now returns for a fainted or zero-HP active, matching Leftovers. No
content, team, level, item, or battle rule changed.

Evidence:

- `tests/gym-flow.test.ts` — the Maren battle flow wins the accepted four
  Pokémon team, awards the Harborline badge and ₽1,800 once, and never
  rematches after the badge.
- `tests/battle-item-m2-a1.test.ts` — "does not restore a Poison-type holder
  that fainted during the turn" fails without the handler guard and passes
  with it.
