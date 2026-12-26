import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  BATTLE_HANDLER_IMPLEMENTATIONS,
  applyAction,
  createBattle,
  moveRecordSchema,
  resolveTurn,
  type BattleChoice,
  type BattleContent,
  type BattleEvent,
  type BattleRng,
  type BattleState,
  type FormRuntimeRecord,
  type ItemRecord,
  type MoveRecord,
  type SpeciesRecord,
} from '@pokeworld/core';
import {
  STANDARD_FORMS,
  STANDARD_MOVES,
  STANDARD_SPECIES,
  buildBattleContent,
  constantRng,
  makeBattleInit,
  makeCombatant,
  makeForm,
  makeItem,
  makeMon,
  makeMove,
  makeSide,
  makeSpecies,
  sequenceRng,
  singleBattle,
} from './support/battle-fixtures';

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
);
const canonicalMoves = JSON.parse(
  readFileSync(
    path.join(repoRoot, 'content/pokemon/canonical/moves.json'),
    'utf8',
  ),
) as { records: Record<string, unknown> };
const CANONICAL_MOVES: readonly MoveRecord[] = Object.values(
  canonicalMoves.records,
).map((raw) => moveRecordSchema.parse(raw));

const TANK = makeMon({
  id: 'test-m2c2-tank',
  types: ['normal'],
  baseStats: { hp: 400, def: 200, spd: 200 },
});
const MIXED = makeMon({
  id: 'test-m2c2-mixed',
  types: ['normal'],
  baseStats: { hp: 400, def: 300, spd: 50 },
});
const TAUROS = makeMon({
  id: 'test-tauros',
  types: ['normal'],
  battleForms: [
    { key: 'tauros-paldea-combat-breed', types: ['fighting'] },
    { key: 'tauros-paldea-blaze-breed', types: ['fire'] },
    { key: 'tauros-paldea-aqua-breed', types: ['water'] },
  ],
});
const ARCEUS_SPECIES: SpeciesRecord = {
  ...makeSpecies({ id: 'test-m2c2-arceus' }),
  dexNumber: 493,
};
const ARCEUS_FORM: FormRuntimeRecord = makeForm({
  key: 'test-m2c2-arceus',
  types: ['normal'],
});

const TEST_ITEMS: readonly ItemRecord[] = [
  makeItem({
    id: 'leftovers',
    name: 'Leftovers',
    holdable: true,
    consumable: false,
  }),
  makeItem({
    id: 'loaded-dice',
    name: 'Loaded Dice',
    holdable: true,
    consumable: false,
  }),
];

const CUSTOM_MOVES: readonly MoveRecord[] = [
  makeMove({ id: 'test-ghost-50', type: 'ghost', basePower: 50 }),
  makeMove({ id: 'test-ghost-100', type: 'ghost', basePower: 100 }),
  makeMove({ id: 'test-ghost-350', type: 'ghost', basePower: 350 }),
  makeMove({ id: 'test-normal-40', type: 'normal', basePower: 40 }),
  makeMove({ id: 'test-normal-80', type: 'normal', basePower: 80 }),
  makeMove({ id: 'test-normal-120', type: 'normal', basePower: 120 }),
  makeMove({ id: 'test-psychic-phys-80', type: 'psychic', basePower: 80 }),
  makeMove({ id: 'test-psychic-phys-100', type: 'psychic', basePower: 100 }),
  makeMove({ id: 'test-psychic-phys-120', type: 'psychic', basePower: 120 }),
  makeMove({
    id: 'test-psychic-special-100',
    type: 'psychic',
    category: 'special',
    basePower: 100,
  }),
  makeMove({
    id: 'test-heal-move',
    category: 'status',
    target: 'self',
    basePower: null,
    flags: ['heal'],
    effect: { kind: 'heal', fraction: [1, 2] },
  }),
  makeMove({
    id: 'test-drain-move',
    type: 'normal',
    basePower: 100,
    effect: { kind: 'drain', fraction: [1, 2] },
  }),
  makeMove({
    id: 'test-aurora-veil-move',
    category: 'status',
    target: 'ally-side',
    basePower: null,
    effect: { kind: 'screen', screen: 'aurora-veil' },
  }),
];

const CONTENT: BattleContent = buildBattleContent({
  moves: [...STANDARD_MOVES, ...CANONICAL_MOVES, ...CUSTOM_MOVES],
  items: TEST_ITEMS,
  species: [
    ...STANDARD_SPECIES,
    TANK.species,
    MIXED.species,
    TAUROS.species,
    ARCEUS_SPECIES,
  ],
  forms: [
    ...STANDARD_FORMS,
    ...TANK.forms,
    ...MIXED.forms,
    ...TAUROS.forms,
    ARCEUS_FORM,
  ],
  handlers: BATTLE_HANDLER_IMPLEMENTATIONS,
});

type Side = 'player' | 'opponent';

function move(moveId: string): BattleChoice {
  return { type: 'move', moveId };
}

const pass: BattleChoice = { type: 'none' };

function start(init: ReturnType<typeof singleBattle>): BattleState {
  return createBattle(init, CONTENT, constantRng(1)).state;
}

type TurnResult = ReturnType<typeof resolveTurn>;

function attack(
  state: BattleState,
  player: BattleChoice | string,
  opponent: BattleChoice | string = pass,
  rng = constantRng(1),
): TurnResult {
  return resolveTurn(
    state,
    {
      player: typeof player === 'string' ? move(player) : player,
      opponent: typeof opponent === 'string' ? move(opponent) : opponent,
    },
    CONTENT,
    rng,
  );
}

function active(state: BattleState, side: Side) {
  const sideState = state[side];
  return sideState.party[sideState.activeIndex]!;
}

function eventsOf<K extends BattleEvent['kind']>(
  events: readonly BattleEvent[],
  kind: K,
): Extract<BattleEvent, { kind: K }>[] {
  return events.filter(
    (event): event is Extract<BattleEvent, { kind: K }> =>
      event.kind === kind,
  );
}

function damageEvents(
  result: TurnResult,
  options: { side?: Side; moveId?: string } = {},
) {
  return eventsOf(result.events, 'damage').filter(
    (event) =>
      (options.side === undefined || event.side === options.side) &&
      (options.moveId === undefined || event.moveId === options.moveId),
  );
}

function eventOf<K extends BattleEvent['kind']>(
  events: readonly BattleEvent[],
  kind: K,
): Extract<BattleEvent, { kind: K }> | undefined {
  return events.find(
    (event): event is Extract<BattleEvent, { kind: K }> =>
      event.kind === kind,
  );
}

describe('M2 move batch c2 — protections, stat effects and tricky moves', () => {
  it('Poltergeist only works while the target holds an item', () => {
    const armed = start(
      singleBattle({
        playerMoves: ['poltergeist'],
        opponentSpecies: 'test-water',
        opponentExtra: { heldItemId: 'leftovers' },
      }),
    );
    const hit = attack(armed, 'poltergeist');
    expect(damageEvents(hit, { moveId: 'poltergeist' }).length).toBe(1);
    expect(active(hit.state, 'opponent').heldItemId).toBe('leftovers');

    const empty = start(
      singleBattle({
        playerMoves: ['poltergeist'],
        opponentSpecies: 'test-water',
      }),
    );
    const failed = attack(empty, 'poltergeist');
    expect(eventOf(failed.events, 'move-failed')).toBeDefined();
    expect(damageEvents(failed)).toHaveLength(0);
  });

  it('Population Bomb checks accuracy for each of its ten hits', () => {
    const full = attack(
      start(
        singleBattle({
          playerSpecies: 'test-fast',
          opponentSpecies: 'test-m2c2-tank',
          playerMoves: ['population-bomb'],
        }),
      ),
      'population-bomb',
    );
    expect(damageEvents(full, { moveId: 'population-bomb' })).toHaveLength(10);
    expect(eventOf(full.events, 'multi-hit')?.hits).toBe(10);

    const stopped = attack(
      start(
        singleBattle({
          playerSpecies: 'test-fast',
          opponentSpecies: 'test-m2c2-tank',
          playerMoves: ['population-bomb'],
        }),
      ),
      'population-bomb',
      pass,
      sequenceRng([50, 1, 1, 99]),
    );
    expect(damageEvents(stopped, { moveId: 'population-bomb' })).toHaveLength(
      1,
    );
    expect(eventOf(stopped.events, 'multi-hit')).toBeUndefined();
  });

  it('Loaded Dice shortens Population Bomb and removes later accuracy checks', () => {
    for (const [hitCountRoll, expectedHits] of [
      [0, 10],
      [3, 7],
      [6, 4],
    ] as const) {
      let accuracyRolls = 0;
      const rng: BattleRng = {
        nextInt: (maxExclusive) => {
          if (maxExclusive === 100) {
            accuracyRolls += 1;
            if (accuracyRolls > 1) {
              throw new Error('Population Bomb rolled accuracy after hit one');
            }
            return 0;
          }
          if (maxExclusive === 7) return hitCountRoll;
          return 1;
        },
      };
      const result = attack(
        start(
          singleBattle({
            playerSpecies: 'test-fast',
            opponentSpecies: 'test-m2c2-tank',
            playerMoves: ['population-bomb'],
            playerExtra: { heldItemId: 'loaded-dice' },
          }),
        ),
        'population-bomb',
        pass,
        rng,
      );
      expect(accuracyRolls).toBe(1);
      expect(
        damageEvents(result, { moveId: 'population-bomb' }),
      ).toHaveLength(expectedHits);
      expect(eventOf(result.events, 'multi-hit')?.hits).toBe(expectedHits);
    }
  });

  it('Power Split averages both combatants’ Attack and Sp. Atk', () => {
    const state = start(
      singleBattle({
        playerSpecies: 'test-strong',
        opponentSpecies: 'test-bulky',
        playerMoves: ['power-split'],
      }),
    );
    const playerAtk = active(state, 'player').stats.atk;
    const playerSpa = active(state, 'player').stats.spa;
    const targetAtk = active(state, 'opponent').stats.atk;
    const targetSpa = active(state, 'opponent').stats.spa;
    const expectedAtk = Math.floor((playerAtk + targetAtk) / 2);
    const expectedSpa = Math.floor((playerSpa + targetSpa) / 2);

    const result = attack(state, 'power-split');
    expect(active(result.state, 'player').stats.atk).toBe(expectedAtk);
    expect(active(result.state, 'opponent').stats.atk).toBe(expectedAtk);
    expect(active(result.state, 'player').stats.spa).toBe(expectedSpa);
    expect(active(result.state, 'opponent').stats.spa).toBe(expectedSpa);
    expect(active(result.state, 'player').statStages.atk).toBe(0);
  });

  it('Power Trick swaps Attack and Defense and toggles off when reused', () => {
    const state = start(
      singleBattle({
        playerSpecies: 'test-bulky',
        opponentSpecies: 'test-m2c2-tank',
        playerMoves: ['power-trick'],
      }),
    );
    const preAtk = active(state, 'player').stats.atk;
    const preDef = active(state, 'player').stats.def;
    expect(preAtk).not.toBe(preDef);

    const first = attack(state, 'power-trick');
    expect(active(first.state, 'player').stats.atk).toBe(preDef);
    expect(active(first.state, 'player').stats.def).toBe(preAtk);
    expect(
      active(first.state, 'player').volatiles.some(
        (volatile) => volatile.id === 'powertrick',
      ),
    ).toBe(true);

    const second = attack(first.state, 'power-trick');
    expect(active(second.state, 'player').stats.atk).toBe(preAtk);
    expect(active(second.state, 'player').stats.def).toBe(preDef);
    expect(
      active(second.state, 'player').volatiles.some(
        (volatile) => volatile.id === 'powertrick',
      ),
    ).toBe(false);
  });

  it('Power Trick restores stats when the user switches out', () => {
    const init = makeBattleInit({
      player: makeSide([
        makeCombatant({
          instanceId: 'player-1',
          speciesId: 'test-bulky',
          moves: [{ moveId: 'power-trick' }],
        }),
        makeCombatant({
          instanceId: 'player-2',
          speciesId: 'test-normal',
          moves: [{ moveId: 'test-tackle' }],
        }),
      ]),
      opponent: makeSide([
        makeCombatant({
          instanceId: 'opponent-1',
          speciesId: 'test-m2c2-tank',
          moves: [{ moveId: 'test-tackle' }],
        }),
      ]),
    });
    const state = createBattle(init, CONTENT, constantRng(1)).state;
    const preAtk = state.player.party[0]!.stats.atk;
    const preDef = state.player.party[0]!.stats.def;
    const used = attack(state, 'power-trick');
    const switched = attack(used.state, { type: 'switch', partyIndex: 1 });
    expect(switched.state.player.party[0]!.stats.atk).toBe(preAtk);
    expect(switched.state.player.party[0]!.stats.def).toBe(preDef);
  });

  it('Power Trick is copied by Baton Pass', () => {
    const init = makeBattleInit({
      player: makeSide([
        makeCombatant({
          instanceId: 'player-1',
          speciesId: 'test-bulky',
          moves: [{ moveId: 'power-trick' }, { moveId: 'baton-pass' }],
        }),
        makeCombatant({
          instanceId: 'player-2',
          speciesId: 'test-strong',
          moves: [{ moveId: 'test-tackle' }],
        }),
      ]),
      opponent: makeSide([
        makeCombatant({
          instanceId: 'opponent-1',
          speciesId: 'test-m2c2-tank',
          moves: [{ moveId: 'test-tackle' }],
        }),
      ]),
    });
    let state = createBattle(init, CONTENT, constantRng(1)).state;
    state = attack(state, 'power-trick').state;
    const incomingAtk = state.player.party[1]!.stats.atk;
    const incomingDef = state.player.party[1]!.stats.def;
    expect(incomingAtk).not.toBe(incomingDef);
    const baton = attack(state, 'baton-pass');
    expect(baton.state.phase).toBe('replacement');
    const replaced = applyAction(
      baton.state,
      { type: 'switch', partyIndex: 1 },
      CONTENT,
      constantRng(1),
    );
    expect(replaced.state.player.party[1]!.stats.atk).toBe(incomingDef);
    expect(replaced.state.player.party[1]!.stats.def).toBe(incomingAtk);
  });

  it('Present rolls damage powers from its one-in-ten gamble', () => {
    for (const [roll, baseline] of [
      [2, 'test-normal-40'],
      [6, 'test-normal-80'],
      [9, 'test-normal-120'],
    ] as const) {
      const present = attack(
        start(
          singleBattle({
            playerSpecies: 'test-fast',
            opponentSpecies: 'test-m2c2-tank',
            playerMoves: ['present'],
          }),
        ),
        'present',
        pass,
        constantRng(roll),
      );
      const reference = attack(
        start(
          singleBattle({
            playerSpecies: 'test-fast',
            opponentSpecies: 'test-m2c2-tank',
            playerMoves: [baseline],
          }),
        ),
        baseline,
        pass,
        constantRng(roll),
      );
      expect(
        damageEvents(present, { moveId: 'present' })[0]?.amount,
      ).toBe(damageEvents(reference, { moveId: baseline })[0]?.amount);
    }
  });

  it('Present heals the target on its low rolls, even through a Substitute', () => {
    const state = start(
      singleBattle({
        playerSpecies: 'test-fast',
        opponentSpecies: 'test-m2c2-tank',
        opponentHp: 20,
        opponentExtra: {
          volatiles: [
            {
              id: 'substitute',
              handlerId: 'substitute',
              data: 80,
              sourceSide: 'opponent',
            },
          ],
        },
        playerMoves: ['present'],
      }),
    );
    const maxHp = active(state, 'opponent').maxHp;
    const result = attack(state, 'present', pass, constantRng(0));
    expect(damageEvents(result)).toHaveLength(0);
    expect(active(result.state, 'opponent').hp).toBe(
      Math.min(maxHp, 20 + Math.round(maxHp / 4)),
    );
  });

  it('Present fails on its heal branch when the target is at full HP', () => {
    const state = start(
      singleBattle({
        playerSpecies: 'test-fast',
        opponentSpecies: 'test-m2c2-tank',
        playerMoves: ['present'],
      }),
    );
    const result = attack(state, 'present', pass, constantRng(0));
    expect(eventOf(result.events, 'move-failed')).toBeDefined();
    expect(damageEvents(result)).toHaveLength(0);
  });

  it('Prismatic Laser forces a recharge turn', () => {
    const state = start(
      singleBattle({
        playerSpecies: 'test-fast',
        opponentSpecies: 'test-m2c2-tank',
        playerMoves: ['prismatic-laser', 'test-tackle'],
      }),
    );
    const first = attack(state, 'prismatic-laser');
    expect(damageEvents(first, { moveId: 'prismatic-laser' })).toHaveLength(1);
    expect(
      active(first.state, 'player').volatiles.some(
        (volatile) => volatile.id === 'mustrecharge',
      ),
    ).toBe(true);

    const recharge = attack(first.state, 'test-tackle');
    expect(eventOf(recharge.events, 'move-blocked')?.reason).toBe('recharge');
    expect(damageEvents(recharge, { moveId: 'test-tackle' })).toHaveLength(0);
    expect(
      active(recharge.state, 'player').volatiles.some(
        (volatile) => volatile.id === 'mustrecharge',
      ),
    ).toBe(false);
  });

  it('Protect blocks an incoming attack and starts the stall counter', () => {
    const state = start(
      singleBattle({
        playerMoves: ['protect'],
        opponentMoves: ['tackle'],
      }),
    );
    const blocked = attack(state, 'protect', 'tackle');
    expect(eventOf(blocked.events, 'move-missed')?.message).toBe(
      'Test Normal protected itself!',
    );
    expect(damageEvents(blocked, { side: 'player' })).toHaveLength(0);
    expect(
      active(blocked.state, 'player').volatiles.find(
        (volatile) => volatile.id === 'stall',
      )?.data,
    ).toBe(3);
  });

  it('Protect fails on a failed stall roll and clears stall', () => {
    const state = start(
      singleBattle({
        playerMoves: ['protect'],
        opponentMoves: ['tackle'],
      }),
    );
    const first = attack(state, 'protect', 'tackle');
    const second = attack(
      first.state,
      'protect',
      'tackle',
      constantRng(1),
    );
    expect(eventOf(second.events, 'move-failed')).toBeDefined();
    expect(damageEvents(second, { side: 'player' })).toHaveLength(1);
    expect(
      active(second.state, 'player').volatiles.some(
        (volatile) => volatile.id === 'stall',
      ),
    ).toBe(false);
  });

  it('Protect’s stall counter triples after each successful repeat', () => {
    const state = start(
      singleBattle({
        playerMoves: ['protect'],
        opponentMoves: ['test-swords-dance'],
      }),
    );
    const first = attack(state, 'protect', 'test-swords-dance');
    const second = attack(
      first.state,
      'protect',
      'test-swords-dance',
      constantRng(0),
    );
    expect(
      active(second.state, 'player').volatiles.find(
        (volatile) => volatile.id === 'stall',
      )?.data,
    ).toBe(9);
  });

  it('Psyblade gains power only in Electric Terrain', () => {
    const baseline = (moveId: string, state: BattleState) =>
      attack(state, moveId, pass, constantRng(1));

    const noTerrain = attack(
      start(
        singleBattle({
          playerSpecies: 'test-fast',
          opponentSpecies: 'test-m2c2-tank',
          playerMoves: ['psyblade'],
        }),
      ),
      'psyblade',
      pass,
      constantRng(1),
    );
    const baseline80 = baseline(
      'test-psychic-phys-80',
      start(
        singleBattle({
          playerSpecies: 'test-fast',
          opponentSpecies: 'test-m2c2-tank',
          playerMoves: ['test-psychic-phys-80'],
        }),
      ),
    );
    expect(
      damageEvents(noTerrain, { moveId: 'psyblade' })[0]?.amount,
    ).toBe(
      damageEvents(baseline80, { moveId: 'test-psychic-phys-80' })[0]?.amount,
    );

    let terrain = start(
      singleBattle({
        playerSpecies: 'test-fast',
        opponentSpecies: 'test-m2c2-tank',
        playerMoves: ['test-electric-terrain', 'psyblade'],
      }),
    );
    terrain = attack(terrain, 'test-electric-terrain').state;
    const boosted = attack(terrain, 'psyblade', pass, constantRng(1));
    let referenceState = start(
      singleBattle({
        playerSpecies: 'test-fast',
        opponentSpecies: 'test-m2c2-tank',
        playerMoves: ['test-electric-terrain', 'test-psychic-phys-120'],
      }),
    );
    referenceState = attack(referenceState, 'test-electric-terrain').state;
    const baseline120 = attack(
      referenceState,
      'test-psychic-phys-120',
      pass,
      constantRng(1),
    );
    expect(
      damageEvents(boosted, { moveId: 'psyblade' })[0]?.amount,
    ).toBe(
      damageEvents(baseline120, { moveId: 'test-psychic-phys-120' })[0]
        ?.amount,
    );
  });

  it('Psychic Fangs shatters screens before dealing damage', () => {
    let state = start(
      singleBattle({
        playerSpecies: 'test-fast',
        opponentSpecies: 'test-m2c2-tank',
        playerMoves: ['psychic-fangs'],
        opponentMoves: [
          'test-reflect',
          'test-light-screen',
          'test-aurora-veil-move',
        ],
      }),
    );
    for (const screenMove of [
      'test-reflect',
      'test-light-screen',
      'test-aurora-veil-move',
    ] as const) {
      state = attack(state, pass, screenMove).state;
    }
    expect(state.opponent.screens.reflect).toBeGreaterThan(0);
    expect(state.opponent.screens['light-screen']).toBeGreaterThan(0);
    expect(state.opponent.screens['aurora-veil']).toBeGreaterThan(0);

    const result = attack(state, 'psychic-fangs');
    expect(damageEvents(result, { moveId: 'psychic-fangs' })).toHaveLength(1);
    expect(result.state.opponent.screens).toMatchObject({
      reflect: 0,
      'light-screen': 0,
      'aurora-veil': 0,
    });
  });

  it('Psychic Noise prevents healing until its two turns expire', () => {
    const state = start(
      singleBattle({
        playerSpecies: 'test-fast',
        opponentSpecies: 'test-m2c2-tank',
        playerMoves: ['psychic-noise'],
        opponentMoves: ['test-heal-move', 'test-swords-dance'],
      }),
    );
    const first = attack(state, 'psychic-noise', 'test-swords-dance');
    const target = active(first.state, 'opponent');
    expect(
      target.volatiles.find((volatile) => volatile.id === 'healblock'),
    ).toMatchObject({
      handlerId: 'psychic-noise',
      sourceMoveId: 'psychic-noise',
    });
    expect(target.hp).toBeLessThan(target.maxHp);

    const hpBefore = target.hp;
    const blocked = attack(first.state, pass, 'test-heal-move');
    expect(eventOf(blocked.events, 'move-blocked')?.reason).toBe('heal-block');
    expect(active(blocked.state, 'opponent').hp).toBe(hpBefore);
    expect(
      active(blocked.state, 'opponent').volatiles.some(
        (volatile) => volatile.id === 'healblock',
      ),
    ).toBe(false);

    const healed = attack(blocked.state, pass, 'test-heal-move');
    expect(active(healed.state, 'opponent').hp).toBeGreaterThan(hpBefore);
  });

  it('Psychic Noise also blocks drain healing', () => {
    let state = start(
      singleBattle({
        playerSpecies: 'test-fast',
        opponentSpecies: 'test-m2c2-tank',
        playerMoves: ['psychic-noise'],
        opponentMoves: ['test-drain-move', 'test-swords-dance'],
      }),
    );
    state = attack(state, 'psychic-noise', 'test-swords-dance').state;
    const hpBefore = active(state, 'opponent').hp;
    const result = attack(state, pass, 'test-drain-move');
    expect(active(result.state, 'opponent').hp).toBe(hpBefore);
    expect(
      eventsOf(result.events, 'heal').filter((event) => event.side === 'opponent'),
    ).toHaveLength(0);
    expect(damageEvents(result, { side: 'player' })).toHaveLength(1);
  });

  it('Psycho Boost lowers the user’s Sp. Atk after a hit but not after a miss', () => {
    const state = start(
      singleBattle({
        playerSpecies: 'test-fast',
        opponentSpecies: 'test-m2c2-tank',
        playerMoves: ['psycho-boost'],
        opponentMoves: ['test-swords-dance'],
      }),
    );
    const hit = attack(state, 'psycho-boost', 'test-swords-dance');
    expect(damageEvents(hit, { moveId: 'psycho-boost' })).toHaveLength(1);
    expect(active(hit.state, 'player').statStages.spa).toBe(-2);

    const miss = attack(
      state,
      'psycho-boost',
      'test-swords-dance',
      constantRng(99),
    );
    expect(eventOf(miss.events, 'move-missed')).toBeDefined();
    expect(active(miss.state, 'player').statStages.spa).toBe(0);
  });

  it('Psycho Shift transfers the user’s status and cures the user', () => {
    const state = start(
      singleBattle({
        playerSpecies: 'test-fast',
        opponentSpecies: 'test-m2c2-tank',
        playerMoves: ['psycho-shift'],
        playerExtra: { status: 'brn' },
      }),
    );
    const result = attack(state, 'psycho-shift');
    expect(active(result.state, 'opponent').status).toBe('brn');
    expect(active(result.state, 'player').status).toBeNull();
  });

  it('Psycho Shift fails when the user or target cannot carry the status', () => {
    const noStatus = attack(
      start(
        singleBattle({
          playerSpecies: 'test-fast',
          opponentSpecies: 'test-m2c2-tank',
          playerMoves: ['psycho-shift'],
        }),
      ),
      'psycho-shift',
    );
    expect(eventOf(noStatus.events, 'move-failed')).toBeDefined();
    expect(active(noStatus.state, 'opponent').status).toBeNull();

    const alreadyStatused = attack(
      start(
        singleBattle({
          playerSpecies: 'test-fast',
          opponentSpecies: 'test-m2c2-tank',
          playerMoves: ['psycho-shift'],
          playerExtra: { status: 'brn' },
          opponentExtra: { status: 'par' },
        }),
      ),
      'psycho-shift',
    );
    expect(eventOf(alreadyStatused.events, 'move-failed')).toBeDefined();
    expect(active(alreadyStatused.state, 'player').status).toBe('brn');
    expect(active(alreadyStatused.state, 'opponent').status).toBe('par');

    const immune = attack(
      start(
        singleBattle({
          playerSpecies: 'test-fast',
          opponentSpecies: 'test-fire',
          playerMoves: ['psycho-shift'],
          playerExtra: { status: 'brn' },
        }),
      ),
      'psycho-shift',
    );
    expect(eventOf(immune.events, 'move-failed')).toBeDefined();
    expect(active(immune.state, 'player').status).toBe('brn');
  });

  it('Psystrike reads the target’s Defense stat', () => {
    const run = (moveId: string) =>
      attack(
        start(
          singleBattle({
            playerSpecies: 'test-normal',
            opponentSpecies: 'test-m2c2-mixed',
            playerMoves: [moveId],
          }),
        ),
        moveId,
        pass,
        constantRng(1),
      );
    const psystrike = damageEvents(run('psystrike'), {
      moveId: 'psystrike',
    })[0]?.amount;
    const physical = damageEvents(run('test-psychic-phys-100'), {
      moveId: 'test-psychic-phys-100',
    })[0]?.amount;
    const special = damageEvents(run('test-psychic-special-100'), {
      moveId: 'test-psychic-special-100',
    })[0]?.amount;
    expect(psystrike).toBe(physical);
    expect(psystrike).toBeLessThan(special!);
  });

  it('Psywave deals level-scaled random damage with a minimum of one', () => {
    const state = start(
      singleBattle({
        playerSpecies: 'test-fast',
        opponentSpecies: 'test-m2c2-tank',
        playerMoves: ['psywave'],
      }),
    );
    const result = attack(state, 'psywave', pass, sequenceRng([99]));
    expect(damageEvents(result, { moveId: 'psywave' })[0]?.amount).toBe(74);

    const low = attack(
      start(
        singleBattle({
          playerLevel: 1,
          playerSpecies: 'test-fast',
          opponentSpecies: 'test-m2c2-tank',
          playerMoves: ['psywave'],
        }),
      ),
      'psywave',
      pass,
      sequenceRng([0]),
    );
    expect(damageEvents(low, { moveId: 'psywave' })[0]?.amount).toBe(1);

    const immune = attack(
      start(
        singleBattle({
          playerSpecies: 'test-fast',
          opponentSpecies: 'test-dark',
          playerMoves: ['psywave'],
        }),
      ),
      'psywave',
    );
    expect(eventOf(immune.events, 'move-immune')).toBeDefined();
    expect(damageEvents(immune)).toHaveLength(0);
  });

  it('Purify cures the target and heals the user', () => {
    const state = start(
      singleBattle({
        playerSpecies: 'test-fast',
        opponentSpecies: 'test-m2c2-tank',
        playerMoves: ['purify'],
        playerHp: 10,
        opponentExtra: { status: 'par' },
      }),
    );
    const maxHp = active(state, 'player').maxHp;
    const result = attack(state, 'purify');
    expect(active(result.state, 'opponent').status).toBeNull();
    expect(active(result.state, 'player').hp).toBe(
      Math.min(maxHp, 10 + Math.ceil(maxHp / 2)),
    );
  });

  it('Purify fails when the target has no status', () => {
    const state = start(
      singleBattle({
        playerSpecies: 'test-fast',
        opponentSpecies: 'test-m2c2-tank',
        playerMoves: ['purify'],
        playerHp: 10,
      }),
    );
    const result = attack(state, 'purify');
    expect(eventOf(result.events, 'move-failed')).toBeDefined();
    expect(active(result.state, 'player').hp).toBe(10);
  });

  it('Quash and Rage Powder fail in a single battle', () => {
    for (const moveId of ['quash', 'rage-powder'] as const) {
      const result = attack(
        start(
          singleBattle({
            playerSpecies: 'test-fast',
            opponentSpecies: 'test-m2c2-tank',
            playerMoves: [moveId],
          }),
        ),
        moveId,
      );
      expect(eventOf(result.events, 'move-failed')).toBeDefined();
    }
  });

  it('Quick Guard blocks positive-priority moves but not normal-priority ones', () => {
    const blocked = attack(
      start(
        singleBattle({
          playerSpecies: 'test-fast',
          opponentSpecies: 'test-slow',
          playerMoves: ['quick-guard'],
          opponentMoves: ['quick-attack'],
        }),
      ),
      'quick-guard',
      'quick-attack',
    );
    expect(eventOf(blocked.events, 'move-missed')?.message).toBe(
      'Test Fast protected itself!',
    );
    expect(damageEvents(blocked, { side: 'player' })).toHaveLength(0);
    expect(
      active(blocked.state, 'player').volatiles.find(
        (volatile) => volatile.id === 'stall',
      )?.data,
    ).toBe(3);

    const normal = attack(
      start(
        singleBattle({
          playerSpecies: 'test-fast',
          opponentSpecies: 'test-slow',
          playerMoves: ['quick-guard'],
          opponentMoves: ['tackle'],
        }),
      ),
      'quick-guard',
      'tackle',
    );
    expect(damageEvents(normal, { side: 'player' }).length).toBeGreaterThan(0);
    expect(
      active(normal.state, 'player').volatiles.some(
        (volatile) => volatile.id === 'stall',
      ),
    ).toBe(true);
  });

  it('Quick Guard adds stall so a following Protect can fail', () => {
    const state = start(
      singleBattle({
        playerSpecies: 'test-fast',
        opponentSpecies: 'test-slow',
        playerMoves: ['quick-guard', 'protect'],
        opponentMoves: ['tackle'],
      }),
    );
    const guard = attack(state, 'quick-guard', 'tackle');
    expect(
      active(guard.state, 'player').volatiles.find(
        (volatile) => volatile.id === 'stall',
      )?.data,
    ).toBe(3);
    const protect = attack(
      guard.state,
      'protect',
      'tackle',
      constantRng(1),
    );
    expect(eventOf(protect.events, 'move-failed')).toBeDefined();
    expect(damageEvents(protect, { side: 'player' }).length).toBeGreaterThan(0);
  });

  it('Rage raises Attack when the user is hit and drops before its next move', () => {
    const state = start(
      singleBattle({
        playerSpecies: 'test-fast',
        opponentSpecies: 'test-slow',
        playerMoves: ['rage', 'test-tackle'],
        opponentMoves: ['test-tackle'],
      }),
    );
    const raged = attack(state, 'rage', 'test-tackle');
    expect(
      damageEvents(raged, { side: 'opponent', moveId: 'rage' }),
    ).toHaveLength(1);
    expect(active(raged.state, 'player').statStages.atk).toBe(1);
    expect(
      active(raged.state, 'player').volatiles.some(
        (volatile) => volatile.id === 'rage',
      ),
    ).toBe(true);

    const next = attack(raged.state, 'test-tackle', 'test-tackle');
    expect(
      active(next.state, 'player').volatiles.some(
        (volatile) => volatile.id === 'rage',
      ),
    ).toBe(false);
    expect(active(next.state, 'player').statStages.atk).toBe(1);
  });

  it('Rage does not trigger from status moves', () => {
    const state = start(
      singleBattle({
        playerSpecies: 'test-fast',
        opponentSpecies: 'test-slow',
        playerMoves: ['rage'],
        opponentMoves: ['test-growl'],
      }),
    );
    const result = attack(state, 'rage', 'test-growl');
    expect(active(result.state, 'player').statStages.atk).toBe(-1);
  });

  it('Rage Fist scales with the number of times the user was hit', () => {
    const baseline = (moveId: string) =>
      attack(
        start(
          singleBattle({
            playerSpecies: 'test-m2c2-tank',
            opponentSpecies: 'test-slow',
            playerMoves: [moveId],
          }),
        ),
        moveId,
        pass,
        constantRng(1),
      );

    const zero = attack(
      start(
        singleBattle({
          playerSpecies: 'test-m2c2-tank',
          opponentSpecies: 'test-slow',
          playerMoves: ['rage-fist'],
        }),
      ),
      'rage-fist',
      pass,
      constantRng(1),
    );
    expect(
      damageEvents(zero, { moveId: 'rage-fist' })[0]?.amount,
    ).toBe(damageEvents(baseline('test-ghost-50'), {
      moveId: 'test-ghost-50',
    })[0]?.amount);

    let state = start(
      singleBattle({
        playerSpecies: 'test-m2c2-tank',
        opponentSpecies: 'test-slow',
        playerMoves: ['rage-fist'],
      }),
    );
    state = attack(state, pass, 'test-tackle').state;
    const oneHit = attack(state, 'rage-fist', pass, constantRng(1));
    expect(active(oneHit.state, 'player').timesAttacked).toBe(1);
    expect(
      damageEvents(oneHit, { moveId: 'rage-fist' })[0]?.amount,
    ).toBe(damageEvents(baseline('test-ghost-100'), {
      moveId: 'test-ghost-100',
    })[0]?.amount);
  });

  it('Rage Fist caps at 350 base power after six hits', () => {
    let state = start(
      singleBattle({
        playerSpecies: 'test-m2c2-tank',
        opponentSpecies: 'test-slow',
        playerMoves: ['rage-fist'],
        opponentMoves: ['test-multi-2'],
      }),
    );
    for (let turn = 0; turn < 3; turn += 1) {
      state = attack(state, pass, 'test-multi-2').state;
    }
    expect(active(state, 'player').timesAttacked).toBe(6);
    const rageFist = attack(state, 'rage-fist', pass, constantRng(1));
    const baseline = attack(
      start(
        singleBattle({
          playerSpecies: 'test-m2c2-tank',
          opponentSpecies: 'test-slow',
          playerMoves: ['test-ghost-350'],
        }),
      ),
      'test-ghost-350',
      pass,
      constantRng(1),
    );
    expect(
      damageEvents(rageFist, { moveId: 'rage-fist' })[0]?.amount,
    ).toBe(damageEvents(baseline, { moveId: 'test-ghost-350' })[0]?.amount);
  });

  it.each([
    ['tauros-paldea-combat-breed', 'test-dark'],
    ['tauros-paldea-blaze-breed', 'test-grass'],
    ['tauros-paldea-aqua-breed', 'test-fire'],
  ] as const)(
    'Raging Bull changes type for the %s form',
    (formKey, targetSpecies) => {
      const result = attack(
        start(
          singleBattle({
            playerSpecies: 'test-tauros',
            playerExtra: { formKey },
            opponentSpecies: targetSpecies,
            playerMoves: ['raging-bull'],
          }),
        ),
        'raging-bull',
      );
      expect(eventOf(result.events, 'effectiveness')?.effectiveness).toBe(
        'super-effective',
      );
    },
  );

  it('Raging Bull stays Normal for base Tauros', () => {
    const result = attack(
      start(
        singleBattle({
          playerSpecies: 'test-tauros',
          opponentSpecies: 'test-dark',
          playerMoves: ['raging-bull'],
        }),
      ),
      'raging-bull',
    );
    expect(eventOf(result.events, 'effectiveness')).toBeUndefined();
  });

  it('Raging Bull shatters screens before dealing damage', () => {
    let state = start(
      singleBattle({
        playerSpecies: 'test-fast',
        opponentSpecies: 'test-m2c2-tank',
        playerMoves: ['raging-bull'],
        opponentMoves: ['test-reflect'],
      }),
    );
    state = attack(state, pass, 'test-reflect').state;
    expect(state.opponent.screens.reflect).toBeGreaterThan(0);
    const result = attack(state, 'raging-bull');
    expect(result.state.opponent.screens.reflect).toBe(0);
    expect(damageEvents(result, { moveId: 'raging-bull' })).toHaveLength(1);
  });

  it('Raging Fury locks the user for 2-3 turns and confuses it at the end', () => {
    let state = start(
      singleBattle({
        playerSpecies: 'test-fast',
        opponentSpecies: 'test-m2c2-tank',
        playerMoves: ['raging-fury'],
      }),
    );
    for (let turn = 1; turn <= 3; turn += 1) {
      state = attack(state, 'raging-fury').state;
      if (turn < 3) {
        expect(active(state, 'player').lockedMove).not.toBeNull();
        expect(
          active(state, 'player').volatiles.some(
            (volatile) => volatile.id === 'confusion',
          ),
        ).toBe(false);
      }
    }
    expect(active(state, 'player').lockedMove).toBeNull();
    expect(
      active(state, 'player').volatiles.find(
        (volatile) => volatile.id === 'confusion',
      ),
    ).toMatchObject({ sourceSide: 'player', sourceMoveId: 'raging-fury' });
  });

  it('Razor Wind charges for a turn, then strikes with a raised crit ratio', () => {
    const state = start(
      singleBattle({
        playerSpecies: 'test-fast',
        opponentSpecies: 'test-m2c2-tank',
        playerMoves: ['razor-wind'],
      }),
    );
    const charged = attack(state, 'razor-wind');
    expect(damageEvents(charged, { moveId: 'razor-wind' })).toHaveLength(0);
    expect(active(charged.state, 'player').lockedMove).toEqual({
      moveId: 'razor-wind',
      turnsRemaining: 1,
    });
    expect(
      active(charged.state, 'player').volatiles.some(
        (volatile) => volatile.id === 'semi-invulnerable',
      ),
    ).toBe(false);

    const fired = attack(charged.state, pass, pass, constantRng(0));
    expect(damageEvents(fired, { moveId: 'razor-wind' })).toHaveLength(1);
    expect(eventOf(fired.events, 'critical-hit')).toBeDefined();
    expect(active(fired.state, 'player').lockedMove).toBeNull();
  });

  it('Razor Wind’s charge turn ignores immunity but its strike respects it', () => {
    const state = start(
      singleBattle({
        playerSpecies: 'test-fast',
        opponentSpecies: 'test-ghost',
        playerMoves: ['razor-wind'],
      }),
    );
    const charged = attack(state, 'razor-wind');
    expect(eventOf(charged.events, 'move-immune')).toBeUndefined();
    expect(active(charged.state, 'player').lockedMove).not.toBeNull();
    const fired = attack(charged.state, pass, pass);
    expect(eventOf(fired.events, 'move-immune')).toBeDefined();
  });

  it('Recycle restores the last consumed item', () => {
    const state = start(
      singleBattle({
        playerSpecies: 'test-fast',
        opponentSpecies: 'test-m2c2-tank',
        playerMoves: ['fling', 'recycle'],
        playerExtra: { heldItemId: 'leftovers' },
      }),
    );
    const flung = attack(state, 'fling');
    expect(active(flung.state, 'player').heldItemId).toBeNull();
    expect(active(flung.state, 'player').lastConsumedItemId).toBe('leftovers');

    const recycled = attack(flung.state, 'recycle');
    expect(active(recycled.state, 'player').heldItemId).toBe('leftovers');
    expect(active(recycled.state, 'player').lastConsumedItemId).toBeNull();
  });

  it('Recycle fails with an item held or nothing to recycle', () => {
    const held = attack(
      start(
        singleBattle({
          playerSpecies: 'test-fast',
          opponentSpecies: 'test-m2c2-tank',
          playerMoves: ['recycle'],
          playerExtra: { heldItemId: 'leftovers' },
        }),
      ),
      'recycle',
    );
    expect(eventOf(held.events, 'move-failed')).toBeDefined();
    expect(active(held.state, 'player').heldItemId).toBe('leftovers');

    const empty = attack(
      start(
        singleBattle({
          playerSpecies: 'test-fast',
          opponentSpecies: 'test-m2c2-tank',
          playerMoves: ['recycle'],
        }),
      ),
      'recycle',
    );
    expect(eventOf(empty.events, 'move-failed')).toBeDefined();
  });

  it('Reflect Type copies the target’s types', () => {
    const state = start(
      singleBattle({
        playerSpecies: 'test-fast',
        opponentSpecies: 'test-fire',
        playerMoves: ['reflect-type'],
      }),
    );
    const result = attack(state, 'reflect-type');
    expect(active(result.state, 'player').types).toEqual(['fire']);
  });

  it('Reflect Type bypasses a Substitute', () => {
    const state = start(
      singleBattle({
        playerSpecies: 'test-fast',
        opponentSpecies: 'test-fire',
        playerMoves: ['reflect-type'],
        opponentExtra: {
          volatiles: [
            {
              id: 'substitute',
              handlerId: 'substitute',
              data: 80,
              sourceSide: 'opponent',
            },
          ],
        },
      }),
    );
    const result = attack(state, 'reflect-type');
    expect(active(result.state, 'player').types).toEqual(['fire']);
  });

  it('Reflect Type fails for Arceus', () => {
    const result = attack(
      start(
        singleBattle({
          playerSpecies: 'test-m2c2-arceus',
          opponentSpecies: 'test-fire',
          playerMoves: ['reflect-type'],
        }),
      ),
      'reflect-type',
    );
    expect(eventOf(result.events, 'move-failed')).toBeDefined();
    expect(active(result.state, 'player').types).toEqual(['normal']);
  });
});
