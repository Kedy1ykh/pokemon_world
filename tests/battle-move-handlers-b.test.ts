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
  transcriptMessages,
  type BattleChoice,
  type BattleContent,
  type BattleEvent,
  type BattleHandlerImplementation,
  type BattleState,
  type FormRuntimeRecord,
  type MoveRecord,
  type SpeciesRecord,
} from '@pokeworld/core';
import {
  STANDARD_ABILITIES,
  STANDARD_FORMS,
  STANDARD_MOVES,
  STANDARD_SPECIES,
  buildBattleContent,
  constantRng,
  makeAbility,
  makeBattleInit,
  makeCombatant,
  makeItem,
  makeMon,
  makeMove,
  makeSide,
  singleBattle,
} from './support/battle-fixtures';

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
);
const canonicalDir = path.join(repoRoot, 'content/pokemon/canonical');

const CANONICAL_MOVES: readonly MoveRecord[] = Object.values(
  (
    JSON.parse(readFileSync(path.join(canonicalDir, 'moves.json'), 'utf8')) as {
      records: Record<string, unknown>;
    }
  ).records,
).map((raw) => moveRecordSchema.parse(raw));

const ABILITY_IDS = [
  'plus',
  'minus',
  'insomnia',
  'vital-spirit',
  'simple',
  'truant',
  'own-tempo',
  'sticky-hold',
] as const;

const ABILITY_RECORDS = [
  ...ABILITY_IDS.map((id) => makeAbility(id)),
  makeAbility('test-double-secondary', 'Test Double Secondary', 'test-double-secondary'),
  makeAbility('test-sheer-force', 'Test Sheer Force', 'test-sheer-force'),
];

function abilityMon(id: string, abilityId: string): {
  species: SpeciesRecord;
  forms: FormRuntimeRecord[];
} {
  return makeMon({ id, types: ['normal'], abilityId });
}

function weightMon(id: string, weightKg: number): {
  species: SpeciesRecord;
  forms: FormRuntimeRecord[];
} {
  const mon = makeMon({ id, types: ['normal'] });
  mon.forms[0]!.weightKg = weightKg;
  return mon;
}

const CUSTOM_MONS: readonly {
  species: SpeciesRecord;
  forms: FormRuntimeRecord[];
}[] = [
  ...ABILITY_IDS.map((id) => abilityMon(`test-${id}`, id)),
  abilityMon('test-double-secondary', 'test-double-secondary'),
  abilityMon('test-sheer-force', 'test-sheer-force'),
  ...([5, 10, 25, 50, 100, 250] as const).map((weight) =>
    weightMon(`test-weight-${weight}`, weight),
  ),
  makeMon({
    id: 'test-def-wall',
    types: ['normal'],
    baseStats: { def: 50, spd: 200 },
  }),
  makeMon({
    id: 'test-spdef-wall',
    types: ['normal'],
    baseStats: { def: 200, spd: 50 },
  }),
  makeMon({
    id: 'test-tank',
    types: ['normal'],
    baseStats: { hp: 400 },
  }),
];

const TEST_ITEMS = [
  makeItem({ id: 'test-orb', name: 'Test Orb', holdable: true }),
  makeItem({ id: 'test-cube', name: 'Test Cube', holdable: true }),
  makeItem({
    id: 'oran-berry',
    name: 'Oran Berry',
    holdable: true,
    consumable: true,
  }),
  makeItem({
    id: 'sitrus-berry',
    name: 'Sitrus Berry',
    holdable: true,
    consumable: true,
  }),
  makeItem({
    id: 'lum-berry',
    name: 'Lum Berry',
    holdable: true,
    consumable: true,
  }),
  makeItem({
    id: 'leppa-berry',
    name: 'Leppa Berry',
    holdable: true,
    consumable: true,
  }),
  makeItem({
    id: 'wiki-berry',
    name: 'Wiki Berry',
    holdable: true,
    consumable: true,
  }),
  makeItem({
    id: 'mago-berry',
    name: 'Mago Berry',
    holdable: true,
    consumable: true,
  }),
  makeItem({
    id: 'iapapa-berry',
    name: 'Iapapa Berry',
    holdable: true,
    consumable: true,
  }),
];

const CUSTOM_MOVES = [
  makeMove({
    id: 'test-psychic-80',
    type: 'psychic',
    category: 'special',
    basePower: 80,
  }),
];

const TEST_ABILITY_HANDLERS: readonly BattleHandlerImplementation[] = [
  {
    kind: 'ability',
    handlerId: 'test-double-secondary',
    hooks: {
      'modify-secondary-chance': (_context, event) => {
        event.chance *= 2;
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'test-sheer-force',
    hooks: {
      'move-start': (_context, event) => {
        event.flags.suppressSecondary = true;
      },
      'modify-damage': (_context, event) => {
        if (event.side !== event.current.side) return;
        if (!event.flags.hasSecondary) return;
        event.damage.finalMultiplier *= 1.3;
      },
    },
  },
];

const CONTENT: BattleContent = buildBattleContent({
  moves: [...STANDARD_MOVES, ...CANONICAL_MOVES, ...CUSTOM_MOVES],
  abilities: [...STANDARD_ABILITIES, ...ABILITY_RECORDS],
  items: TEST_ITEMS,
  species: [...STANDARD_SPECIES, ...CUSTOM_MONS.map((mon) => mon.species)],
  forms: [...STANDARD_FORMS, ...CUSTOM_MONS.flatMap((mon) => mon.forms)],
  handlers: [...BATTLE_HANDLER_IMPLEMENTATIONS, ...TEST_ABILITY_HANDLERS],
});

function move(moveId: string): BattleChoice {
  return { type: 'move', moveId };
}

const pass: BattleChoice = { type: 'none' };

function eventOf<K extends BattleEvent['kind']>(
  events: readonly BattleEvent[],
  kind: K,
): Extract<BattleEvent, { kind: K }> | undefined {
  return events.find(
    (event): event is Extract<BattleEvent, { kind: K }> =>
      event.kind === kind,
  );
}

function eventsOf<K extends BattleEvent['kind']>(
  events: readonly BattleEvent[],
  kind: K,
): Extract<BattleEvent, { kind: K }>[] {
  return events.filter(
    (event): event is Extract<BattleEvent, { kind: K }> => event.kind === kind,
  );
}

function active(state: BattleState, side: 'player' | 'opponent') {
  const sideState = side === 'player' ? state.player : state.opponent;
  return sideState.party[sideState.activeIndex]!;
}

function start(init: ReturnType<typeof singleBattle>): BattleState {
  return createBattle(init, CONTENT, constantRng(1)).state;
}

function damageEvents(events: readonly BattleEvent[]) {
  return eventsOf(events, 'damage');
}

function attack(
  state: BattleState,
  moveId: string,
  opponent: BattleChoice = pass,
  rng = constantRng(1),
) {
  return resolveTurn(
    state,
    { player: move(moveId), opponent },
    CONTENT,
    rng,
  );
}

describe('part B damage, power, and type handlers', () => {
  it('sets Low Kick power from target weight thresholds', () => {
    // Low Kick is Fighting-type and the weight fixtures are Normal-type, so
    // the neutral damage values are doubled by type effectiveness.
    const expected = new Map<number, number>([
      [5, 16],
      [10, 32],
      [25, 48],
      [50, 62],
      [100, 78],
      [250, 92],
    ]);
    for (const [weight, damage] of expected) {
      const state = start(
        singleBattle({
          playerMoves: ['low-kick'],
          opponentSpecies: `test-weight-${weight}`,
        }),
      );
      const result = attack(state, 'low-kick');
      expect(damageEvents(result.events)[0]?.amount, `weight ${weight}`).toBe(
        damage,
      );
    }
  });

  it('scales Power Trip with the user’s positive stat boosts', () => {
    const state = start(
      singleBattle({
        playerMoves: ['power-trip'],
        opponentSpecies: 'test-water',
        playerExtra: {
          statStages: { def: 2, spa: 1, accuracy: 1, evasion: 1 },
        },
      }),
    );
    const result = attack(state, 'power-trip');
    expect(damageEvents(result.events)[0]?.amount).toBe(46);
  });

  it('sets Reversal power from remaining HP', () => {
    const state = start(
      singleBattle({
        playerMoves: ['reversal'],
        opponentSpecies: 'test-water',
        playerHp: 5,
      }),
    );
    const result = attack(state, 'reversal');
    expect(damageEvents(result.events)[0]?.amount).toBe(77);
  });

  it('deals half the target’s current HP with Super Fang', () => {
    const state = start(
      singleBattle({ playerMoves: ['super-fang'] }),
    );
    const result = attack(state, 'super-fang');
    expect(damageEvents(result.events)[0]).toEqual(
      expect.objectContaining({ amount: 87, remainingHp: 88 }),
    );
  });

  it('doubles Wake-Up Slap on a sleeping target and wakes it', () => {
    const state = start(
      singleBattle({
        playerMoves: ['wake-up-slap'],
        opponentSpecies: 'test-water',
        opponentExtra: { status: 'slp', sleepTurns: 3 },
      }),
    );
    const result = attack(state, 'wake-up-slap');
    expect(damageEvents(result.events)[0]?.amount).toBe(54);
    expect(active(result.state, 'opponent').status).toBeNull();
  });

  it('resolves Psyshock against the target’s Defense stat', () => {
    const psyshock = attack(
      start(
        singleBattle({
          playerSpecies: 'test-strong',
          opponentSpecies: 'test-def-wall',
          playerMoves: ['psyshock'],
        }),
      ),
      'psyshock',
    );
    const regular = attack(
      start(
        singleBattle({
          playerSpecies: 'test-strong',
          opponentSpecies: 'test-def-wall',
          playerMoves: ['test-psychic-80'],
        }),
      ),
      'test-psychic-80',
    );
    expect(damageEvents(psyshock.events)[0]!.amount).toBeGreaterThan(
      damageEvents(regular.events)[0]!.amount,
    );
    const psyshockWall = attack(
      start(
        singleBattle({
          playerSpecies: 'test-strong',
          opponentSpecies: 'test-spdef-wall',
          playerMoves: ['psyshock'],
        }),
      ),
      'psyshock',
    );
    const regularWall = attack(
      start(
        singleBattle({
          playerSpecies: 'test-strong',
          opponentSpecies: 'test-spdef-wall',
          playerMoves: ['test-psychic-80'],
        }),
      ),
      'test-psychic-80',
    );
    expect(damageEvents(psyshockWall.events)[0]!.amount).toBeLessThan(
      damageEvents(regularWall.events)[0]!.amount,
    );
  });

  it('uses Revelation Dance as the user’s primary type', () => {
    const state = start(
      singleBattle({
        playerSpecies: 'test-fire',
        opponentSpecies: 'test-grass',
        playerMoves: ['revelation-dance'],
      }),
    );
    const result = attack(state, 'revelation-dance');
    expect(eventOf(result.events, 'effectiveness')?.effectiveness).toBe(
      'super-effective',
    );
  });

  it('doubles Terrain Pulse and changes its type in a terrain', () => {
    const initial = start(
      singleBattle({
        playerMoves: ['test-electric-terrain', 'terrain-pulse'],
        opponentSpecies: 'test-water',
      }),
    );
    const terrain = attack(initial, 'test-electric-terrain');
    const result = attack(terrain.state, 'terrain-pulse');
    expect(damageEvents(result.events)[0]?.amount).toBe(100);
    expect(eventOf(result.events, 'effectiveness')?.effectiveness).toBe(
      'super-effective',
    );
  });

  it('changes Thunder accuracy in rain and sun', () => {
    const rainState = attack(
      start(
        singleBattle({
          playerMoves: ['test-rain-dance', 'thunder'],
          opponentSpecies: 'test-water',
        }),
      ),
      'test-rain-dance',
    ).state;
    const rainHit = attack(rainState, 'thunder', pass, constantRng(99));
    expect(eventOf(rainHit.events, 'move-missed')).toBeUndefined();
    expect(damageEvents(rainHit.events).length).toBeGreaterThan(0);

    const clearMiss = attack(
      start(
        singleBattle({
          playerMoves: ['thunder'],
          opponentSpecies: 'test-water',
        }),
      ),
      'thunder',
      pass,
      constantRng(99),
    );
    expect(eventOf(clearMiss.events, 'move-missed')).toBeDefined();
  });

  it('blocks Synchronoise when the target shares no type with the user', () => {
    const same = attack(
      start(singleBattle({ playerMoves: ['synchronoise'] })),
      'synchronoise',
    );
    expect(damageEvents(same.events)).toHaveLength(1);
    const different = attack(
      start(
        singleBattle({
          playerMoves: ['synchronoise'],
          opponentSpecies: 'test-water',
        }),
      ),
      'synchronoise',
    );
    expect(damageEvents(different.events)).toHaveLength(0);
    expect(eventOf(different.events, 'move-immune')).toBeDefined();
  });

  it('reflects the last special hit with Mirror Coat and fails otherwise', () => {
    const state = start(
      singleBattle({
        playerSpecies: 'test-bulky',
        playerMoves: ['mirror-coat'],
        opponentSpecies: 'test-strong',
        opponentMoves: ['test-fire-blast'],
      }),
    );
    const reflected = resolveTurn(
      state,
      { player: move('mirror-coat'), opponent: move('test-fire-blast') },
      CONTENT,
      constantRng(1),
    );
    const damage = damageEvents(reflected.events);
    expect(damage).toHaveLength(2);
    expect(damage[1]).toEqual(
      expect.objectContaining({
        moveId: 'mirror-coat',
        amount: damage[0]!.amount * 2,
      }),
    );

    const physical = attack(
      start(
        singleBattle({
          playerSpecies: 'test-bulky',
          playerMoves: ['mirror-coat'],
        }),
      ),
      'mirror-coat',
      move('test-tackle'),
    );
    expect(eventOf(physical.events, 'move-failed')).toBeDefined();
    expect(damageEvents(physical.events)).toHaveLength(1);
  });

  it('doubles Retaliate on the turn after an ally fainted', () => {
    const init = makeBattleInit({
      player: makeSide([
        makeCombatant({
          instanceId: 'player-1',
          speciesId: 'test-normal',
          currentHp: 1,
          moves: [{ moveId: 'test-tackle' }],
        }),
        makeCombatant({
          instanceId: 'player-2',
          speciesId: 'test-normal',
          moves: [{ moveId: 'retaliate' }],
        }),
      ]),
      opponent: makeSide([
        makeCombatant({
          instanceId: 'opponent-1',
          speciesId: 'test-water',
          moves: [{ moveId: 'test-tackle' }],
        }),
      ]),
    });
    const faint = resolveTurn(
      createBattle(init, CONTENT, constantRng(1)).state,
      { player: pass, opponent: move('test-tackle') },
      CONTENT,
      constantRng(1),
    );
    expect(faint.state.phase).toBe('replacement');
    const resumed = applyAction(
      faint.state,
      { type: 'switch', partyIndex: 1 },
      CONTENT,
      constantRng(1),
    );
    const result = attack(resumed.state, 'retaliate');
    expect(damageEvents(result.events)[0]?.amount).toBe(81);
  });
});

describe('part B multi-turn, charge, and lock handlers', () => {
  it('charges Solar Beam for a turn and fires it on the next', () => {
    const initial = start(
      singleBattle({
        playerMoves: ['solar-beam'],
        opponentSpecies: 'test-normal',
      }),
    );
    const charged = attack(initial, 'solar-beam');
    expect(damageEvents(charged.events)).toHaveLength(0);
    expect(active(charged.state, 'player').lockedMove).toEqual(
      expect.objectContaining({ moveId: 'solar-beam', turnsRemaining: 1 }),
    );
    expect(
      transcriptMessages(charged.events).some((line) => line.includes('absorbed light')),
    ).toBe(true);
    const fired = attack(charged.state, 'solar-beam');
    expect(damageEvents(fired.events)[0]?.amount).toBe(46);
    expect(active(fired.state, 'player').lockedMove).toBeNull();
  });

  it('skips the Solar Beam charge in harsh sunlight', () => {
    const sun = attack(
      start(
        singleBattle({
          playerMoves: ['test-sunny-day', 'solar-beam'],
          opponentSpecies: 'test-normal',
        }),
      ),
      'test-sunny-day',
    );
    const fired = attack(sun.state, 'solar-beam');
    expect(damageEvents(fired.events)[0]?.amount).toBe(46);
    expect(fired.events.some((event) => event.kind === 'move-failed')).toBe(false);
  });

  it('halves Solar Beam power in rain', () => {
    const rain = attack(
      start(
        singleBattle({
          playerMoves: ['test-rain-dance', 'solar-beam'],
          opponentSpecies: 'test-normal',
        }),
      ),
      'test-rain-dance',
    );
    const charged = attack(rain.state, 'solar-beam');
    const fired = attack(charged.state, 'solar-beam');
    expect(damageEvents(fired.events)[0]?.amount).toBe(24);
  });

  it.each(['petal-dance', 'thrash'] as const)(
    'locks %s for 2-3 turns and confuses the user at the end',
    (moveId) => {
      const initial = start(
        singleBattle({
          playerMoves: [moveId],
          opponentSpecies: 'test-tank',
        }),
      );
      let state = initial;
      for (let turn = 1; turn <= 3; turn += 1) {
        const result = attack(state, moveId);
        state = result.state;
        if (turn < 3) {
          expect(active(state, 'player').volatiles.some((v) => v.id === 'confusion')).toBe(false);
          expect(active(state, 'player').lockedMove).not.toBeNull();
        }
      }
      expect(active(state, 'player').lockedMove).toBeNull();
      expect(
        active(state, 'player').volatiles.some((v) => v.id === 'confusion'),
      ).toBe(true);
      expect(
        active(state, 'player').volatiles.find((v) => v.id === 'confusion'),
      ).toMatchObject({ sourceSide: 'player', sourceMoveId: moveId });
    },
  );

  it('doubles Rollout power each hit and stops after five hits', () => {
    let state = start(
      singleBattle({
        playerMoves: ['rollout'],
        opponentSpecies: 'test-tank',
      }),
    );
    const amounts: number[] = [];
    for (let hit = 1; hit <= 5; hit += 1) {
      const result = attack(state, 'rollout');
      amounts.push(...damageEvents(result.events).map((event) => event.amount));
      state = result.state;
    }
    expect(amounts).toEqual([12, 24, 46, 92, 183]);
    expect(active(state, 'player').lockedMove).toBeNull();
    expect(active(state, 'player').volatiles.some((v) => v.id === 'rollout')).toBe(false);
  });

  it('ends Rollout early on a miss', () => {
    let state = start(
      singleBattle({
        playerMoves: ['rollout'],
        opponentSpecies: 'test-tank',
      }),
    );
    const first = attack(state, 'rollout');
    state = first.state;
    expect(active(state, 'player').lockedMove).not.toBeNull();
    const missed = attack(state, 'rollout', pass, constantRng(99));
    expect(eventOf(missed.events, 'move-missed')).toBeDefined();
    expect(active(missed.state, 'player').lockedMove).toBeNull();
    expect(
      active(missed.state, 'player').volatiles.some((v) => v.id === 'rollout'),
    ).toBe(false);
  });

  it('locks Uproar for three turns and prevents sleep', () => {
    let state = start(
      singleBattle({
        playerMoves: ['uproar'],
        opponentSpecies: 'test-tank',
        opponentMoves: ['rest'],
      }),
    );
    for (let turn = 1; turn <= 3; turn += 1) {
      const result = attack(state, 'uproar', turn === 2 ? move('rest') : pass);
      state = result.state;
    }
    expect(active(state, 'player').lockedMove).toBeNull();
    expect(active(state, 'player').volatiles.some((v) => v.id === 'uproar')).toBe(false);
    expect(active(state, 'opponent').status).toBeNull();
    expect(
      state.opponent.effects.some((effect) => effect.handlerId === 'uproar'),
    ).toBe(false);
  });
});

describe('part B status, volatile, and field handlers', () => {
  it('drains a seeded target at the end of each turn', () => {
    const state = start(
      singleBattle({
        playerMoves: ['leech-seed'],
        playerHp: 100,
      }),
    );
    const result = attack(state, 'leech-seed');
    expect(active(result.state, 'opponent').hp).toBe(154);
    expect(active(result.state, 'player').hp).toBe(121);
    expect(
      active(result.state, 'opponent').volatiles.some((v) => v.id === 'leech-seed'),
    ).toBe(true);
  });

  it('fails Leech Seed against Grass types', () => {
    const result = attack(
      start(
        singleBattle({
          playerMoves: ['leech-seed'],
          opponentSpecies: 'test-grass',
        }),
      ),
      'leech-seed',
    );
    expect(active(result.state, 'opponent').volatiles).toEqual([]);
    expect(eventOf(result.events, 'move-immune')).toBeDefined();
  });

  it('prevents switching while trapped by Mean Look', () => {
    const init = makeBattleInit({
      player: makeSide([
        makeCombatant({
          instanceId: 'player-1',
          speciesId: 'test-normal',
          moves: [{ moveId: 'test-tackle' }],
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
          speciesId: 'test-normal',
          moves: [{ moveId: 'mean-look' }],
        }),
      ]),
    });
    const first = resolveTurn(
      createBattle(init, CONTENT, constantRng(1)).state,
      { player: pass, opponent: move('mean-look') },
      CONTENT,
      constantRng(1),
    );
    expect(
      active(first.state, 'player').volatiles.find((v) => v.id === 'mean-look')?.traps,
    ).toBe(true);
    const trapped = resolveTurn(
      first.state,
      { player: { type: 'switch', partyIndex: 1 }, opponent: pass },
      CONTENT,
      constantRng(1),
    );
    expect(eventOf(trapped.events, 'action-rejected')?.reason).toBe('trapped');
    expect(trapped.state.player.activeIndex).toBe(0);
  });

  it('wraps the target and deals binding residual damage', () => {
    const state = start(
      singleBattle({
        playerMoves: ['wrap'],
        opponentSpecies: 'test-tank',
      }),
    );
    const result = attack(state, 'wrap');
    expect(damageEvents(result.events).map((event) => event.amount)).toEqual([
      9, 59,
    ]);
    const target = active(result.state, 'opponent');
    expect(target.hp).toBe(407);
    expect(target.volatiles).toEqual([
      expect.objectContaining({
        id: 'partially-trapped',
        handlerId: 'wrap',
        traps: true,
        turnsRemaining: 5,
      }),
    ]);
  });

  it('rests to full HP, cures status, and sleeps deterministically', () => {
    const state = start(
      singleBattle({
        playerMoves: ['rest'],
        playerHp: 50,
        playerExtra: { status: 'brn' },
      }),
    );
    const result = attack(state, 'rest');
    const user = active(result.state, 'player');
    expect(user.hp).toBe(user.maxHp);
    expect(user.status).toBe('slp');
    expect(user.sleepTurns).toBe(2);

    const full = attack(
      start(singleBattle({ playerMoves: ['rest'] })),
      'rest',
    );
    expect(eventOf(full.events, 'move-failed')).toBeDefined();
    expect(active(full.state, 'player').status).toBeNull();
  });

  it('protects the side with Safeguard from opponent status and confusion', () => {
    let state = start(
      singleBattle({
        playerMoves: ['safeguard'],
        opponentMoves: ['test-will-o-wisp', 'supersonic'],
      }),
    );
    state = attack(state, 'safeguard').state;
    const statused = resolveTurn(
      state,
      { player: pass, opponent: move('test-will-o-wisp') },
      CONTENT,
      constantRng(1),
    );
    state = statused.state;
    expect(active(state, 'player').status).toBeNull();
    expect(eventOf(statused.events, 'move-failed')).toBeDefined();
    const confused = resolveTurn(
      state,
      { player: pass, opponent: move('supersonic') },
      CONTENT,
      constantRng(1),
    );
    expect(
      active(confused.state, 'player').volatiles.some((v) => v.id === 'confusion'),
    ).toBe(false);
    expect(eventOf(confused.events, 'move-failed')).toBeDefined();
  });

  it('doubles Speed under Tailwind', () => {
    let state = start(
      singleBattle({
        playerSpecies: 'test-slow',
        playerMoves: ['tailwind', 'test-tackle'],
        opponentSpecies: 'test-slow',
        opponentMoves: ['test-tackle'],
      }),
    );
    state = attack(state, 'tailwind').state;
    expect(state.player.effects).toEqual([
      expect.objectContaining({ id: 'tailwind', handlerId: 'tailwind' }),
    ]);
    const result = resolveTurn(
      state,
      { player: move('test-tackle'), opponent: move('test-tackle') },
      CONTENT,
      constantRng(1),
    );
    expect(
      eventsOf(result.events, 'move-used').map((event) => event.side),
    ).toEqual(['player', 'opponent']);
  });

  it('blocks status moves with Taunt before they can act', () => {
    let state = start(
      singleBattle({
        playerMoves: ['taunt'],
        opponentMoves: ['test-swords-dance', 'test-tackle'],
      }),
    );
    state = attack(state, 'taunt').state;
    const result = resolveTurn(
      state,
      { player: pass, opponent: move('test-swords-dance') },
      CONTENT,
      constantRng(1),
    );
    expect(eventOf(result.events, 'move-blocked')?.reason).toBe('taunt');
    expect(active(result.state, 'opponent').statStages.atk).toBe(0);
  });

  it('delays Yawn’s sleep to the end of the next turn', () => {
    let state = start(
      singleBattle({
        playerMoves: ['yawn'],
      }),
    );
    state = attack(state, 'yawn').state;
    expect(active(state, 'opponent').status).toBeNull();
    const slept = resolveTurn(
      state,
      { player: pass, opponent: pass },
      CONTENT,
      constantRng(1),
    );
    expect(active(slept.state, 'opponent').status).toBe('slp');
    expect(active(slept.state, 'opponent').volatiles.some((v) => v.id === 'yawn')).toBe(false);
  });

  it.each([
    ['supersonic', 'test-water'],
    ['sweet-kiss', 'test-water'],
    ['teeter-dance', 'test-water'],
    ['swagger', 'test-water'],
  ] as const)('confuses the target with %s', (moveId, opponentSpecies) => {
    const result = attack(
      start(
        singleBattle({
          playerMoves: [moveId],
          opponentSpecies,
        }),
      ),
      moveId,
    );
    expect(
      active(result.state, 'opponent').volatiles.some((v) => v.id === 'confusion'),
    ).toBe(true);
    if (moveId === 'swagger') {
      expect(active(result.state, 'opponent').statStages.atk).toBe(2);
    }
  });

  it('removes Flying for the turn with Roost and restores it at turn end', () => {
    const state = start(
      singleBattle({
        playerSpecies: 'test-flying',
        playerHp: 50,
        playerMoves: ['roost'],
        opponentSpecies: 'test-slow',
        opponentMoves: ['test-earthquake'],
      }),
    );
    const result = attack(state, 'roost', move('test-earthquake'));
    expect(damageEvents(result.events)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ side: 'player', moveId: 'test-earthquake' }),
      ]),
    );
    expect(active(result.state, 'player').types).toEqual(['flying']);
    expect(active(result.state, 'player').hp).toBe(98);
  });

  it('resolves Wish at the end of the next turn for the original user’s max HP', () => {
    let state = start(
      singleBattle({
        playerHp: 50,
        playerMoves: ['wish'],
      }),
    );
    state = attack(state, 'wish').state;
    expect(active(state, 'player').hp).toBe(50);
    const resolved = resolveTurn(
      state,
      { player: pass, opponent: pass },
      CONTENT,
      constantRng(1),
    );
    expect(active(resolved.state, 'player').hp).toBe(137);
    expect(transcriptMessages(resolved.events)).toContain('The wish came true!');
  });

  it('stores and releases Stockpile boosts with Spit Up and Swallow', () => {
    let state = start(
      singleBattle({
        playerMoves: ['stockpile', 'spit-up'],
      }),
    );
    state = attack(state, 'stockpile').state;
    expect(active(state, 'player').statStages.def).toBe(1);
    expect(active(state, 'player').statStages.spd).toBe(1);
    expect(active(state, 'player').volatiles).toEqual([
      expect.objectContaining({ id: 'stockpile', handlerId: 'stockpile' }),
    ]);
    const spit = attack(state, 'spit-up');
    expect(damageEvents(spit.events)[0]?.amount).toBe(58);
    expect(active(spit.state, 'player').statStages.def).toBe(0);
    expect(active(spit.state, 'player').statStages.spd).toBe(0);
    expect(active(spit.state, 'player').volatiles).toEqual([]);

    let swallowState = start(
      singleBattle({
        playerHp: 50,
        playerMoves: ['stockpile', 'swallow'],
      }),
    );
    swallowState = attack(swallowState, 'stockpile').state;
    const swallowed = attack(swallowState, 'swallow');
    expect(active(swallowed.state, 'player').hp).toBe(93);
    expect(active(swallowed.state, 'player').statStages.def).toBe(0);
    expect(active(swallowed.state, 'player').volatiles).toEqual([]);
  });

  it('eats a held Berry with Stuff Cheeks and Pluck', () => {
    const stuffed = attack(
      start(
        singleBattle({
          playerHp: 100,
          playerMoves: ['stuff-cheeks'],
          playerExtra: { heldItemId: 'oran-berry' },
        }),
      ),
      'stuff-cheeks',
    );
    expect(active(stuffed.state, 'player').hp).toBe(110);
    expect(active(stuffed.state, 'player').statStages.def).toBe(2);
    expect(active(stuffed.state, 'player').heldItemId).toBeNull();

    const plucked = attack(
      start(
        singleBattle({
          playerHp: 100,
          playerMoves: ['pluck'],
          opponentSpecies: 'test-water',
          opponentExtra: { heldItemId: 'oran-berry' },
        }),
      ),
      'pluck',
    );
    expect(active(plucked.state, 'player').hp).toBe(110);
    expect(active(plucked.state, 'opponent').heldItemId).toBeNull();
    expect(active(plucked.state, 'opponent').hp).toBe(151);
  });

  it('Pluck confuses its eater when the Berry flavor stat matches the nature', () => {
    const cases = [
      { berry: 'wiki-berry', confusedNature: 'adamant', safeNature: 'lonely' },
      { berry: 'mago-berry', confusedNature: 'brave', safeNature: 'adamant' },
      {
        berry: 'iapapa-berry',
        confusedNature: 'lonely',
        safeNature: 'brave',
      },
    ] as const;
    for (const entry of cases) {
      const pluckWithNature = (natureId: string) =>
        attack(
          start(
            singleBattle({
              playerMoves: ['pluck'],
              opponentSpecies: 'test-water',
              opponentExtra: { heldItemId: entry.berry },
              playerExtra: { natureId },
            }),
          ),
          'pluck',
        );
      const confused = pluckWithNature(entry.confusedNature);
      expect(
        active(confused.state, 'player').volatiles.some(
          (volatile) => volatile.id === 'confusion',
        ),
        entry.berry,
      ).toBe(true);
      const safe = pluckWithNature(entry.safeNature);
      expect(
        active(safe.state, 'player').volatiles.some(
          (volatile) => volatile.id === 'confusion',
        ),
        entry.berry,
      ).toBe(false);
    }
  });

  it('pays Shed Tail HP, transfers only the Substitute, and switches', () => {
    const init = makeBattleInit({
      player: makeSide([
        makeCombatant({
          instanceId: 'player-1',
          speciesId: 'test-normal',
          moves: [{ moveId: 'shed-tail' }],
          statStages: { atk: 2 },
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
          speciesId: 'test-normal',
          moves: [{ moveId: 'test-tackle' }],
        }),
      ]),
    });
    const result = resolveTurn(
      createBattle(init, CONTENT, constantRng(1)).state,
      { player: move('shed-tail'), opponent: pass },
      CONTENT,
      constantRng(1),
    );
    expect(result.state.phase).toBe('replacement');
    expect(result.state.pendingReplacement?.reason).toBe('self-switch');
    expect(active(result.state, 'player').hp).toBe(87);
    expect(
      active(result.state, 'player').volatiles.find((v) => v.id === 'substitute')?.data,
    ).toBe(43);
    const switched = applyAction(
      result.state,
      { type: 'switch', partyIndex: 1 },
      CONTENT,
      constantRng(1),
    );
    const incoming = active(switched.state, 'player');
    expect(incoming.instanceId).toBe('player-2');
    expect(incoming.statStages.atk).toBe(0);
    expect(
      incoming.volatiles.find((v) => v.id === 'substitute')?.data,
    ).toBe(43);
  });

  it('fails Shed Tail at half HP or with no bench', () => {
    const noBench = attack(
      start(singleBattle({ playerMoves: ['shed-tail'] })),
      'shed-tail',
    );
    expect(eventOf(noBench.events, 'move-failed')).toBeDefined();

    const init = makeBattleInit({
      player: makeSide([
        makeCombatant({
          instanceId: 'player-1',
          speciesId: 'test-normal',
          currentHp: 87,
          moves: [{ moveId: 'shed-tail' }],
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
          speciesId: 'test-normal',
          moves: [{ moveId: 'test-tackle' }],
        }),
      ]),
    });
    const weak = resolveTurn(
      createBattle(init, CONTENT, constantRng(1)).state,
      { player: move('shed-tail'), opponent: pass },
      CONTENT,
      constantRng(1),
    );
    expect(active(weak.state, 'player').volatiles).toEqual([]);
  });
});

describe('part B last-move, stat, and ability handlers', () => {
  it('copies the target’s last move with Mimic and Mirror Move', () => {
    let mimicState = start(
      singleBattle({
        playerMoves: ['mimic'],
        opponentMoves: ['tackle'],
      }),
    );
    mimicState = resolveTurn(
      mimicState,
      { player: pass, opponent: move('tackle') },
      CONTENT,
      constantRng(1),
    ).state;
    const mimicked = attack(mimicState, 'mimic');
    expect(active(mimicked.state, 'player').moves).toEqual([
      {
        moveId: 'tackle',
        pp: CONTENT.moves['tackle']!.pp,
        maxPp: CONTENT.moves['tackle']!.pp,
      },
    ]);

    let mirrorState = start(
      singleBattle({
        playerMoves: ['mirror-move'],
        opponentMoves: ['tackle'],
      }),
    );
    mirrorState = resolveTurn(
      mirrorState,
      { player: pass, opponent: move('tackle') },
      CONTENT,
      constantRng(1),
    ).state;
    const mirrored = attack(mirrorState, 'mirror-move');
    expect(
      eventsOf(mirrored.events, 'move-used')
        .filter((event) => event.side === 'player')
        .map((event) => event.moveId),
    ).toEqual(['mirror-move', 'tackle']);
    expect(active(mirrored.state, 'opponent').hp).toBeLessThan(175);
  });

  it('copies stat stages with Psych Up and swaps Attack/Sp. Atk with Power Swap', () => {
    const psych = attack(
      start(
        singleBattle({
          playerMoves: ['psych-up'],
          opponentExtra: {
            statStages: { atk: 2, spa: -1, accuracy: 3, evasion: -2, def: 1 },
          },
        }),
      ),
      'psych-up',
    );
    expect(active(psych.state, 'player').statStages).toEqual(
      expect.objectContaining({
        atk: 2,
        spa: -1,
        accuracy: 3,
        evasion: -2,
        def: 1,
      }),
    );

    const swapped = attack(
      start(
        singleBattle({
          playerMoves: ['power-swap'],
          playerExtra: { statStages: { atk: 2, spa: -1, def: 1 } },
          opponentExtra: { statStages: { atk: -2, spa: 3, def: -1 } },
        }),
      ),
      'power-swap',
    );
    expect(active(swapped.state, 'player').statStages).toEqual(
      expect.objectContaining({ atk: -2, spa: 3, def: 1 }),
    );
    expect(active(swapped.state, 'opponent').statStages).toEqual(
      expect.objectContaining({ atk: 2, spa: -1, def: -1 }),
    );
  });

  it('clears hazards and raises Speed with Rapid Spin', () => {
    let state = start(
      singleBattle({
        playerMoves: ['rapid-spin'],
        opponentMoves: ['test-stealth-rock'],
      }),
    );
    state = resolveTurn(
      state,
      { player: pass, opponent: move('test-stealth-rock') },
      CONTENT,
      constantRng(1),
    ).state;
    expect(state.player.hazards['stealth-rock']).toBe(1);
    const spun = attack(state, 'rapid-spin');
    expect(spun.state.player.hazards['stealth-rock']).toBe(0);
    expect(active(spun.state, 'player').statStages.spe).toBe(1);
  });

  it('swaps held items with Trick and Switcheroo', () => {
    for (const moveId of ['trick', 'switcheroo'] as const) {
      const result = attack(
        start(
          singleBattle({
            playerMoves: [moveId],
            playerExtra: { heldItemId: 'test-orb' },
            opponentExtra: { heldItemId: 'test-cube' },
          }),
        ),
        moveId,
      );
      expect(active(result.state, 'player').heldItemId).toBe('test-cube');
      expect(active(result.state, 'opponent').heldItemId).toBe('test-orb');
    }
    const empty = attack(
      start(singleBattle({ playerMoves: ['trick'] })),
      'trick',
    );
    expect(eventOf(empty.events, 'move-failed')).toBeDefined();
  });

  it('changes abilities with Simple Beam, Worry Seed, and Skill Swap', () => {
    const simple = attack(
      start(singleBattle({ playerMoves: ['simple-beam'] })),
      'simple-beam',
    );
    expect(active(simple.state, 'opponent').abilityId).toBe('simple');

    const truant = attack(
      start(
        singleBattle({
          playerMoves: ['simple-beam'],
          opponentSpecies: 'test-truant',
          opponentExtra: { abilityId: 'truant' },
        }),
      ),
      'simple-beam',
    );
    expect(active(truant.state, 'opponent').abilityId).toBe('truant');
    expect(eventOf(truant.events, 'move-failed')).toBeDefined();

    const worried = attack(
      start(
        singleBattle({
          playerMoves: ['worry-seed'],
          opponentExtra: { status: 'slp', sleepTurns: 3 },
        }),
      ),
      'worry-seed',
    );
    expect(active(worried.state, 'opponent').abilityId).toBe('insomnia');
    expect(active(worried.state, 'opponent').status).toBeNull();

    const skill = attack(
      start(
        singleBattle({
          playerSpecies: 'test-plus',
          opponentSpecies: 'test-minus',
          playerMoves: ['skill-swap'],
          playerExtra: { abilityId: 'plus' },
          opponentExtra: { abilityId: 'minus' },
        }),
      ),
      'skill-swap',
    );
    expect(active(skill.state, 'player').abilityId).toBe('minus');
    expect(active(skill.state, 'opponent').abilityId).toBe('plus');
  });

  it('boosts Plus/Minus holders with Magnetic Flux and grounded Grass types with Rototiller', () => {
    const flux = attack(
      start(
        singleBattle({
          playerSpecies: 'test-plus',
          playerMoves: ['magnetic-flux'],
          playerExtra: { abilityId: 'plus' },
        }),
      ),
      'magnetic-flux',
    );
    expect(active(flux.state, 'player').statStages.def).toBe(1);
    expect(active(flux.state, 'player').statStages.spd).toBe(1);
    const noFlux = attack(
      start(singleBattle({ playerMoves: ['magnetic-flux'] })),
      'magnetic-flux',
    );
    expect(eventOf(noFlux.events, 'move-failed')).toBeDefined();

    const rot = attack(
      start(
        singleBattle({
          playerMoves: ['rototiller'],
          opponentSpecies: 'test-grass',
        }),
      ),
      'rototiller',
    );
    expect(active(rot.state, 'opponent').statStages.atk).toBe(1);
    expect(active(rot.state, 'opponent').statStages.spa).toBe(1);
    expect(active(rot.state, 'player').statStages.atk).toBe(0);
    const noGrass = attack(
      start(singleBattle({ playerMoves: ['rototiller'] })),
      'rototiller',
    );
    expect(eventOf(noGrass.events, 'move-failed')).toBeDefined();
  });

  it('resolves Splash and Round as harmless one-turn moves', () => {
    const splash = attack(
      start(singleBattle({ playerMoves: ['splash'] })),
      'splash',
    );
    expect(transcriptMessages(splash.events)).toContain(
      'But nothing happened!',
    );
    const round = attack(
      start(
        singleBattle({
          playerMoves: ['round'],
          opponentSpecies: 'test-water',
        }),
      ),
      'round',
    );
    expect(damageEvents(round.events)).toHaveLength(1);
  });
});

describe('part B weather healing and secondary-effect handlers', () => {
  it('heals half in clear weather with Moonlight and full-HP fails', () => {
    const healed = attack(
      start(
        singleBattle({
          playerHp: 50,
          playerMoves: ['moonlight'],
        }),
      ),
      'moonlight',
    );
    expect(active(healed.state, 'player').hp).toBe(137);
    const full = attack(
      start(singleBattle({ playerMoves: ['moonlight'] })),
      'moonlight',
    );
    expect(eventOf(full.events, 'move-failed')).toBeDefined();
  });

  it('heals two thirds in sun with Morning Sun', () => {
    const sun = attack(
      start(
        singleBattle({
          playerHp: 50,
          playerMoves: ['test-sunny-day', 'morning-sun'],
        }),
      ),
      'test-sunny-day',
    );
    const healed = attack(sun.state, 'morning-sun');
    expect(active(healed.state, 'player').hp).toBe(166);
  });

  it('heals one quarter in rain with Synthesis', () => {
    const rain = attack(
      start(
        singleBattle({
          playerHp: 50,
          playerMoves: ['test-rain-dance', 'synthesis'],
        }),
      ),
      'test-rain-dance',
    );
    const healed = attack(rain.state, 'synthesis');
    expect(active(healed.state, 'player').hp).toBe(93);
  });

  it('lowers the user’s Attack and Defense after Superpower hits', () => {
    const result = attack(
      start(
        singleBattle({
          playerMoves: ['superpower'],
          opponentSpecies: 'test-water',
        }),
      ),
      'superpower',
    );
    expect(damageEvents(result.events)[0]?.amount).toBe(46);
    expect(active(result.state, 'player').statStages.atk).toBe(-1);
    expect(active(result.state, 'player').statStages.def).toBe(-1);
  });

  it('confuses with Psybeam and respects secondary-chance modifiers', () => {
    const beam = attack(
      start(
        singleBattle({
          playerMoves: ['psybeam'],
          opponentSpecies: 'test-water',
        }),
      ),
      'psybeam',
    );
    expect(
      active(beam.state, 'opponent').volatiles.some((v) => v.id === 'confusion'),
    ).toBe(true);

    const doubled = attack(
      start(
        singleBattle({
          playerSpecies: 'test-double-secondary',
          playerMoves: ['psybeam'],
          opponentSpecies: 'test-water',
          playerExtra: { abilityId: 'test-double-secondary' },
        }),
      ),
      'psybeam',
      pass,
      constantRng(15),
    );
    expect(
      active(doubled.state, 'opponent').volatiles.some((v) => v.id === 'confusion'),
    ).toBe(true);

    const normalChance = attack(
      start(
        singleBattle({
          playerMoves: ['psybeam'],
          opponentSpecies: 'test-water',
        }),
      ),
      'psybeam',
      pass,
      constantRng(15),
    );
    expect(
      active(normalChance.state, 'opponent').volatiles.some((v) => v.id === 'confusion'),
    ).toBe(false);
  });

  it('suppresses Psybeam confusion under Sheer Force while boosting damage', () => {
    const normal = attack(
      start(
        singleBattle({
          playerMoves: ['psybeam'],
          opponentSpecies: 'test-water',
        }),
      ),
      'psybeam',
    );
    const sheer = attack(
      start(
        singleBattle({
          playerSpecies: 'test-sheer-force',
          playerMoves: ['psybeam'],
          opponentSpecies: 'test-water',
          playerExtra: { abilityId: 'test-sheer-force' },
        }),
      ),
      'psybeam',
    );
    expect(
      active(sheer.state, 'opponent').volatiles.some((v) => v.id === 'confusion'),
    ).toBe(false);
    expect(damageEvents(sheer.events)[0]!.amount).toBeGreaterThan(
      damageEvents(normal.events)[0]!.amount,
    );
  });

  it('rolls paralysis and flinch independently with Thunder Fang', () => {
    const state = start(
      singleBattle({
        playerSpecies: 'test-fast',
        playerMoves: ['thunder-fang'],
        opponentMoves: ['test-tackle'],
      }),
    );
    const result = resolveTurn(
      state,
      { player: move('thunder-fang'), opponent: move('test-tackle') },
      CONTENT,
      constantRng(1),
    );
    expect(eventOf(result.events, 'move-blocked')?.reason).toBe('flinch');
    expect(active(result.state, 'opponent').status).toBe('par');
    expect(damageEvents(result.events).every((event) => event.side === 'opponent')).toBe(true);
  });

  it('picks a random major status with Tri Attack', () => {
    const result = attack(
      start(
        singleBattle({
          playerMoves: ['tri-attack'],
          opponentSpecies: 'test-water',
        }),
      ),
      'tri-attack',
    );
    expect(active(result.state, 'opponent').status).toBe('par');
  });

  it('paralyzes with Thunder Wave except on immune targets', () => {
    const paralyzed = attack(
      start(singleBattle({ playerMoves: ['thunder-wave'] })),
      'thunder-wave',
    );
    expect(active(paralyzed.state, 'opponent').status).toBe('par');

    const ground = attack(
      start(
        singleBattle({
          playerMoves: ['thunder-wave'],
          opponentSpecies: 'test-ground',
        }),
      ),
      'thunder-wave',
    );
    expect(active(ground.state, 'opponent').status).toBeNull();
    expect(eventOf(ground.events, 'move-immune')).toBeDefined();

    const electric = attack(
      start(
        singleBattle({
          playerMoves: ['thunder-wave'],
          opponentSpecies: 'test-electric',
        }),
      ),
      'thunder-wave',
    );
    expect(active(electric.state, 'opponent').status).toBeNull();
    expect(eventOf(electric.events, 'move-failed')).toBeDefined();
  });

  it('paralyzes with Thunder’s 30 percent secondary', () => {
    const result = attack(
      start(
        singleBattle({
          playerMoves: ['thunder'],
          opponentSpecies: 'test-water',
        }),
      ),
      'thunder',
    );
    expect(active(result.state, 'opponent').status).toBe('par');
  });
});

function playerBehindSubstitute(opponentMoves: readonly string[]): BattleState {
  const init = makeBattleInit({
    player: makeSide([
      makeCombatant({
        instanceId: 'player-1',
        speciesId: 'test-normal',
        moves: [{ moveId: 'shed-tail' }],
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
        speciesId: 'test-normal',
        moves: opponentMoves.map((moveId) => ({ moveId })),
      }),
    ]),
  });
  const shed = resolveTurn(
    createBattle(init, CONTENT, constantRng(1)).state,
    { player: move('shed-tail'), opponent: pass },
    CONTENT,
    constantRng(1),
  );
  return applyAction(
    shed.state,
    { type: 'switch', partyIndex: 1 },
    CONTENT,
    constantRng(1),
  ).state;
}

describe('substitute interception for Shed Tail', () => {
  it('absorbs damaging moves and breaks the substitute', () => {
    let state = playerBehindSubstitute(['test-tackle']);
    expect(active(state, 'player').volatiles).toEqual([
      expect.objectContaining({ id: 'substitute', data: 43 }),
    ]);
    const first = resolveTurn(
      state,
      { player: pass, opponent: move('test-tackle') },
      CONTENT,
      constantRng(1),
    );
    state = first.state;
    expect(active(state, 'player').hp).toBe(175);
    expect(
      active(state, 'player').volatiles.find((v) => v.id === 'substitute')?.data,
    ).toBe(19);
    expect(transcriptMessages(first.events)).toContain(
      'The substitute took damage for Test Normal!',
    );

    const second = resolveTurn(
      state,
      { player: pass, opponent: move('test-tackle') },
      CONTENT,
      constantRng(1),
    );
    state = second.state;
    expect(active(state, 'player').hp).toBe(175);
    expect(
      active(state, 'player').volatiles.some((v) => v.id === 'substitute'),
    ).toBe(false);
    expect(transcriptMessages(second.events)).toContain(
      "Test Normal's substitute faded!",
    );
  });

  it('blocks opposing status moves and stat-stage moves', () => {
    let state = playerBehindSubstitute(['test-thunder-wave', 'test-growl']);
    const status = resolveTurn(
      state,
      { player: pass, opponent: move('test-thunder-wave') },
      CONTENT,
      constantRng(1),
    );
    state = status.state;
    expect(active(state, 'player').status).toBeNull();
    expect(eventOf(status.events, 'move-failed')).toBeDefined();

    const stages = resolveTurn(
      state,
      { player: pass, opponent: move('test-growl') },
      CONTENT,
      constantRng(1),
    );
    expect(active(stages.state, 'player').statStages.atk).toBe(0);
    expect(eventOf(stages.events, 'move-failed')).toBeDefined();
  });

  it('blocks damaging-move secondary effects but lets self effects through', () => {
    const state = playerBehindSubstitute(['psybeam']);
    const result = resolveTurn(
      state,
      { player: pass, opponent: move('psybeam') },
      CONTENT,
      constantRng(1),
    );
    expect(active(result.state, 'player').hp).toBe(175);
    expect(
      active(result.state, 'player').volatiles.some((v) => v.id === 'confusion'),
    ).toBe(false);

    const selfEffectState = playerBehindSubstitute(['superpower']);
    const superpower = resolveTurn(
      selfEffectState,
      { player: pass, opponent: move('superpower') },
      CONTENT,
      constantRng(1),
    );
    expect(active(superpower.state, 'player').hp).toBe(175);
    expect(active(superpower.state, 'opponent').statStages.atk).toBe(-1);
    expect(active(superpower.state, 'opponent').statStages.def).toBe(-1);
  });

  it('lets bypasssub moves through the substitute', () => {
    let state = playerBehindSubstitute(['supersonic', 'round']);
    const sound = resolveTurn(
      state,
      { player: pass, opponent: move('supersonic') },
      CONTENT,
      constantRng(1),
    );
    state = sound.state;
    expect(
      active(state, 'player').volatiles.some((v) => v.id === 'confusion'),
    ).toBe(true);

    const bypass = resolveTurn(
      state,
      { player: pass, opponent: move('round') },
      CONTENT,
      constantRng(1),
    );
    expect(active(bypass.state, 'player').hp).toBeLessThan(175);
  });
});

describe('part B switch-interception moves', () => {
  it('intercepts a voluntary switch with doubled-power Pursuit', () => {
    const init = makeBattleInit({
      player: makeSide([
        makeCombatant({
          instanceId: 'player-1',
          speciesId: 'test-normal',
          moves: [{ moveId: 'pursuit' }],
        }),
      ]),
      opponent: makeSide([
        makeCombatant({
          instanceId: 'opponent-1',
          speciesId: 'test-normal',
          moves: [{ moveId: 'test-tackle' }],
        }),
        makeCombatant({
          instanceId: 'opponent-2',
          speciesId: 'test-water',
          moves: [{ moveId: 'test-tackle' }],
        }),
      ]),
    });
    const result = resolveTurn(
      createBattle(init, CONTENT, constantRng(1)).state,
      {
        player: move('pursuit'),
        opponent: { type: 'switch', partyIndex: 1 },
      },
      CONTENT,
      constantRng(1),
    );
    expect(result.state.opponent.activeIndex).toBe(1);
    expect(result.state.opponent.party[0]!.hp).toBe(144);
    expect(active(result.state, 'player').moves[0]!.pp).toBe(19);
    const used = eventsOf(result.events, 'move-used');
    expect(used[0]).toEqual(
      expect.objectContaining({ side: 'player', moveId: 'pursuit' }),
    );
    const sent = eventOf(result.events, 'sent-out');
    expect(
      used.findIndex((event) => event.moveId === 'pursuit'),
    ).toBeLessThan(
      result.events.findIndex((event) => event === sent),
    );
  });

  it('uses base-power Pursuit when the target does not switch', () => {
    const result = resolveTurn(
      createBattle(
        singleBattle({
          playerMoves: ['pursuit'],
          opponentSpecies: 'test-water',
        }),
        CONTENT,
        constantRng(1),
      ).state,
      { player: move('pursuit'), opponent: pass },
      CONTENT,
      constantRng(1),
    );
    const damage = damageEvents(result.events);
    expect(damage[0]?.amount).toBe(16);
    expect(
      active(result.state, 'player').volatiles.some((v) => v.id === 'pursuit'),
    ).toBe(false);
  });

  it('ignores evasion when Pursuit intercepts a switching target', () => {
    const init = makeBattleInit({
      player: makeSide([
        makeCombatant({
          instanceId: 'player-1',
          speciesId: 'test-normal',
          moves: [{ moveId: 'pursuit' }],
        }),
      ]),
      opponent: makeSide([
        makeCombatant({
          instanceId: 'opponent-1',
          speciesId: 'test-normal',
          moves: [{ moveId: 'test-tackle' }],
          statStages: { evasion: 6 },
        }),
        makeCombatant({
          instanceId: 'opponent-2',
          speciesId: 'test-water',
          moves: [{ moveId: 'test-tackle' }],
        }),
      ]),
    });
    const result = resolveTurn(
      createBattle(init, CONTENT, constantRng(1)).state,
      {
        player: move('pursuit'),
        opponent: { type: 'switch', partyIndex: 1 },
      },
      CONTENT,
      constantRng(99),
    );
    expect(eventOf(result.events, 'move-missed')).toBeUndefined();
    expect(
      damageEvents(result.events).some((event) => event.moveId === 'pursuit'),
    ).toBe(true);
  });

  it('succeeds when Sucker Punch’s target selected a damaging move', () => {
    const result = resolveTurn(
      createBattle(
        singleBattle({
          playerMoves: ['sucker-punch'],
          opponentSpecies: 'test-water',
          opponentMoves: ['test-tackle'],
        }),
        CONTENT,
        constantRng(1),
      ).state,
      { player: move('sucker-punch'), opponent: move('test-tackle') },
      CONTENT,
      constantRng(1),
    );
    expect(damageEvents(result.events)[0]).toEqual(
      expect.objectContaining({ moveId: 'sucker-punch', amount: 27 }),
    );
    expect(eventOf(result.events, 'move-failed')).toBeUndefined();
  });

  it('fails Sucker Punch when the target selected a status move or already moved', () => {
    const status = resolveTurn(
      createBattle(
        singleBattle({
          playerMoves: ['sucker-punch'],
          opponentSpecies: 'test-water',
          opponentMoves: ['test-swords-dance'],
        }),
        CONTENT,
        constantRng(1),
      ).state,
      { player: move('sucker-punch'), opponent: move('test-swords-dance') },
      CONTENT,
      constantRng(1),
    );
    expect(eventOf(status.events, 'move-failed')).toBeDefined();
    expect(
      damageEvents(status.events).some(
        (event) => event.moveId === 'sucker-punch',
      ),
    ).toBe(false);
    expect(active(status.state, 'opponent').statStages.atk).toBe(2);

    const faster = resolveTurn(
      createBattle(
        singleBattle({
          playerMoves: ['sucker-punch'],
          opponentSpecies: 'test-fast',
          opponentMoves: ['test-quick'],
        }),
        CONTENT,
        constantRng(1),
      ).state,
      { player: move('sucker-punch'), opponent: move('test-quick') },
      CONTENT,
      constantRng(1),
    );
    expect(eventOf(faster.events, 'move-failed')).toBeDefined();
    expect(
      damageEvents(faster.events).some(
        (event) => event.moveId === 'sucker-punch',
      ),
    ).toBe(false);
  });

  it('fails Sucker Punch when the target switches out', () => {
    const init = makeBattleInit({
      player: makeSide([
        makeCombatant({
          instanceId: 'player-1',
          speciesId: 'test-normal',
          moves: [{ moveId: 'sucker-punch' }],
        }),
      ]),
      opponent: makeSide([
        makeCombatant({
          instanceId: 'opponent-1',
          speciesId: 'test-normal',
          moves: [{ moveId: 'test-tackle' }],
        }),
        makeCombatant({
          instanceId: 'opponent-2',
          speciesId: 'test-water',
          moves: [{ moveId: 'test-tackle' }],
        }),
      ]),
    });
    const result = resolveTurn(
      createBattle(init, CONTENT, constantRng(1)).state,
      {
        player: move('sucker-punch'),
        opponent: { type: 'switch', partyIndex: 1 },
      },
      CONTENT,
      constantRng(1),
    );
    expect(result.state.opponent.activeIndex).toBe(1);
    expect(eventOf(result.events, 'move-failed')).toBeDefined();
    expect(
      damageEvents(result.events).some(
        (event) => event.moveId === 'sucker-punch',
      ),
    ).toBe(false);
  });
});
