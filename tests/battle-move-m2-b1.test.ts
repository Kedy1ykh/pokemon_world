import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  BATTLE_HANDLER_IMPLEMENTATIONS,
  createBattle,
  moveRecordSchema,
  resolveTurn,
  type AbilityRecord,
  type BattleChoice,
  type BattleContent,
  type BattleEvent,
  type BattleState,
  type FormRuntimeRecord,
  type ItemRecord,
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

const ABILITY_RECORDS: readonly AbilityRecord[] = [
  makeAbility('huge-power', 'Huge Power', 'huge-power'),
  makeAbility('plus', 'Plus'),
  makeAbility('multitype', 'Multitype'),
];

const CUSTOM_MONS: readonly {
  species: SpeciesRecord;
  forms: FormRuntimeRecord[];
}[] = [
  makeMon({
    id: 'test-huge-power',
    types: ['normal'],
    abilityId: 'huge-power',
  }),
  makeMon({ id: 'test-plus', types: ['normal'], abilityId: 'plus' }),
  makeMon({ id: 'test-multitype', types: ['normal'], abilityId: 'multitype' }),
  makeMon({ id: 'test-tank', types: ['normal'], baseStats: { hp: 400 } }),
];

const TEST_ITEMS: readonly ItemRecord[] = [
  makeItem({
    id: 'iron-ball',
    name: 'Iron Ball',
    holdable: true,
    consumable: false,
  }),
  makeItem({
    id: 'flame-orb',
    name: 'Flame Orb',
    holdable: true,
    consumable: false,
  }),
  makeItem({
    id: 'sitrus-berry',
    name: 'Sitrus Berry',
    holdable: true,
    consumable: true,
  }),
  makeItem({
    id: 'ability-shield',
    name: 'Ability Shield',
    holdable: true,
    consumable: false,
  }),
  makeItem({
    id: 'test-nonfling',
    name: 'Test Nonfling',
    holdable: true,
    consumable: false,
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

const CUSTOM_MOVES: readonly MoveRecord[] = [
  makeMove({ id: 'test-dark-130', type: 'dark', basePower: 130 }),
  makeMove({ id: 'test-dark-95', type: 'dark', basePower: 95 }),
  makeMove({ id: 'test-water-85', type: 'water', basePower: 85 }),
  makeMove({ id: 'test-water-170', type: 'water', basePower: 170 }),
  makeMove({ id: 'test-bug-40', type: 'bug', basePower: 40 }),
  makeMove({ id: 'test-bug-80', type: 'bug', basePower: 80 }),
  makeMove({ id: 'test-bug-160', type: 'bug', basePower: 160 }),
  makeMove({
    id: 'test-grass-80',
    type: 'grass',
    category: 'special',
    basePower: 80,
  }),
  makeMove({
    id: 'test-ice-70',
    type: 'ice',
    category: 'special',
    basePower: 70,
  }),
  makeMove({ id: 'test-electric-100', type: 'electric', basePower: 100 }),
  makeMove({ id: 'test-electric-200', type: 'electric', basePower: 200 }),
  makeMove({
    id: 'test-fire-100-special',
    type: 'fire',
    category: 'special',
    basePower: 100,
  }),
  makeMove({
    id: 'test-fire-70-special',
    type: 'fire',
    category: 'special',
    basePower: 70,
  }),
  makeMove({
    id: 'test-fire-200-special',
    type: 'fire',
    category: 'special',
    basePower: 200,
  }),
  makeMove({ id: 'test-grass-80-phys', type: 'grass', basePower: 80 }),
  makeMove({ id: 'test-grass-120-phys', type: 'grass', basePower: 120 }),
  makeMove({ id: 'test-half-accuracy', basePower: 40, accuracy: 50 }),
  makeMove({ id: 'test-gravity-move', basePower: 40, flags: ['gravity'] }),
];

const CONTENT: BattleContent = buildBattleContent({
  moves: [...STANDARD_MOVES, ...CANONICAL_MOVES, ...CUSTOM_MOVES],
  abilities: [...STANDARD_ABILITIES, ...ABILITY_RECORDS],
  items: TEST_ITEMS,
  species: [...STANDARD_SPECIES, ...CUSTOM_MONS.map((mon) => mon.species)],
  forms: [...STANDARD_FORMS, ...CUSTOM_MONS.flatMap((mon) => mon.forms)],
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

describe('M2 move batch b1 — conditional damage and type handlers', () => {
  it('fails First Impression after the first turn out', () => {
    const state = start(
      singleBattle({
        playerMoves: ['first-impression'],
        opponentMoves: ['test-swords-dance'],
      }),
    );
    const first = attack(state, 'first-impression', 'test-swords-dance');
    expect(damageEvents(first).length).toBeGreaterThan(0);

    const second = attack(
      first.state,
      'first-impression',
      'test-swords-dance',
    );
    expect(eventOf(second.events, 'move-failed')).toBeDefined();
    expect(damageEvents(second)).toHaveLength(0);
  });

  it('doubles Fishious Rend when the target has not acted yet', () => {
    const fast = start(
      singleBattle({
        playerSpecies: 'test-fast',
        opponentSpecies: 'test-slow',
        playerMoves: ['fishious-rend'],
        opponentMoves: ['test-swords-dance'],
      }),
    );
    const fastResult = attack(fast, 'fishious-rend', 'test-swords-dance');
    const fastBaseline = attack(
      start(
        singleBattle({
          playerSpecies: 'test-fast',
          opponentSpecies: 'test-slow',
          playerMoves: ['test-water-170'],
          opponentMoves: ['test-swords-dance'],
        }),
      ),
      'test-water-170',
      'test-swords-dance',
    );
    expect(damageEvents(fastResult)[0]?.amount).toBe(
      damageEvents(fastBaseline)[0]?.amount,
    );

    const slow = start(
      singleBattle({
        playerSpecies: 'test-slow',
        opponentSpecies: 'test-fast',
        playerMoves: ['fishious-rend'],
        opponentMoves: ['test-swords-dance'],
      }),
    );
    const slowResult = attack(slow, 'fishious-rend', 'test-swords-dance');
    const slowBaseline = attack(
      start(
        singleBattle({
          playerSpecies: 'test-slow',
          opponentSpecies: 'test-fast',
          playerMoves: ['test-water-85'],
          opponentMoves: ['test-swords-dance'],
        }),
      ),
      'test-water-85',
      'test-swords-dance',
    );
    expect(damageEvents(slowResult)[0]?.amount).toBe(
      damageEvents(slowBaseline)[0]?.amount,
    );
  });

  it('doubles Fishious Rend against a target that switched in this turn', () => {
    const state = createBattle(
      makeBattleInit({
        player: makeSide([
          makeCombatant({
            instanceId: 'player-1',
            speciesId: 'test-fast',
            moves: [{ moveId: 'fishious-rend' }],
          }),
        ]),
        opponent: makeSide([
          makeCombatant({
            instanceId: 'opponent-1',
            speciesId: 'test-slow',
            moves: [{ moveId: 'test-swords-dance' }],
          }),
          makeCombatant({
            instanceId: 'opponent-2',
            speciesId: 'test-slow',
            moves: [{ moveId: 'test-swords-dance' }],
          }),
        ]),
      }),
      CONTENT,
      constantRng(1),
    ).state;
    const switched = attack(state, 'fishious-rend', {
      type: 'switch',
      partyIndex: 1,
    });
    expect(active(switched.state, 'opponent').instanceId).toBe('opponent-2');

    const baseline = attack(
      start(
        singleBattle({
          playerSpecies: 'test-fast',
          opponentSpecies: 'test-slow',
          playerMoves: ['test-water-170'],
          opponentMoves: ['test-swords-dance'],
        }),
      ),
      'test-water-170',
      'test-swords-dance',
    );
    expect(damageEvents(switched, { side: 'opponent' })[0]?.amount).toBe(
      damageEvents(baseline, { side: 'opponent' })[0]?.amount,
    );
  });

  it('Fissure knocks out a lower-level target and improves with level difference', () => {
    const state = start(
      singleBattle({
        playerSpecies: 'test-fast',
        opponentSpecies: 'test-slow',
        playerLevel: 100,
        opponentLevel: 50,
        playerMoves: ['fissure'],
      }),
    );
    const result = attack(state, 'fissure', pass, sequenceRng([50]));
    expect(eventOf(result.events, 'move-missed')).toBeUndefined();
    expect(active(result.state, 'opponent').fainted).toBe(true);
    expect(damageEvents(result)[0]?.amount).toBe(
      active(result.state, 'opponent').maxHp,
    );
  });

  it('Fissure ignores accuracy and evasion stages', () => {
    const state = start(
      singleBattle({
        playerSpecies: 'test-fast',
        opponentSpecies: 'test-slow',
        playerMoves: ['fissure'],
        playerExtra: { statStages: { accuracy: -6 } },
        opponentExtra: { statStages: { evasion: 6 } },
      }),
    );
    const result = attack(state, 'fissure', pass, sequenceRng([10]));
    expect(eventOf(result.events, 'move-missed')).toBeUndefined();
    expect(active(result.state, 'opponent').fainted).toBe(true);
  });

  it('Fissure fails against a higher-level target', () => {
    const state = start(
      singleBattle({
        playerSpecies: 'test-fast',
        opponentSpecies: 'test-slow',
        playerLevel: 50,
        opponentLevel: 100,
        playerMoves: ['fissure'],
      }),
    );
    const result = attack(state, 'fissure');
    expect(eventOf(result.events, 'move-failed')).toBeDefined();
    expect(active(result.state, 'opponent').hp).toBe(
      active(result.state, 'opponent').maxHp,
    );
  });

  it('Flame Burst deals its Fire damage', () => {
    const burst = attack(
      start(singleBattle({ playerMoves: ['flame-burst'] })),
      'flame-burst',
    );
    const baseline = attack(
      start(singleBattle({ playerMoves: ['test-fire-70-special'] })),
      'test-fire-70-special',
    );
    expect(damageEvents(burst, { side: 'opponent' })[0]?.amount).toBe(
      damageEvents(baseline, { side: 'opponent' })[0]?.amount,
    );
  });

  it('Fleur Cannon lowers the user’s Sp. Atk after a hit', () => {
    const state = start(singleBattle({ playerMoves: ['fleur-cannon'] }));
    const result = attack(state, 'fleur-cannon');
    expect(damageEvents(result).length).toBeGreaterThan(0);
    expect(active(result.state, 'player').statStages.spa).toBe(-2);
  });

  it('Fleur Cannon does not lower Sp. Atk on a miss', () => {
    const state = start(
      singleBattle({
        playerSpecies: 'test-fast',
        opponentSpecies: 'test-slow',
        playerMoves: ['fleur-cannon'],
      }),
    );
    const result = attack(state, 'fleur-cannon', pass, sequenceRng([95]));
    expect(eventOf(result.events, 'move-missed')).toBeDefined();
    expect(active(result.state, 'player').statStages.spa).toBe(0);
  });

  it('Flower Shield boosts every active Grass type and fails without one', () => {
    const state = start(
      singleBattle({
        playerSpecies: 'test-grass',
        opponentSpecies: 'test-grass',
        playerMoves: ['flower-shield'],
      }),
    );
    const result = attack(state, 'flower-shield');
    expect(active(result.state, 'player').statStages.def).toBe(1);
    expect(active(result.state, 'opponent').statStages.def).toBe(1);

    const noGrass = start(
      singleBattle({
        playerSpecies: 'test-normal',
        opponentSpecies: 'test-water',
        playerMoves: ['flower-shield'],
      }),
    );
    const failed = attack(noGrass, 'flower-shield');
    expect(eventOf(failed.events, 'move-failed')).toBeDefined();
  });

  it('Flying Press combines Fighting and Flying effectiveness', () => {
    const superEffective = attack(
      start(
        singleBattle({
          opponentSpecies: 'test-grass',
          playerMoves: ['flying-press'],
        }),
      ),
      'flying-press',
    );
    expect(
      eventOf(superEffective.events, 'effectiveness')?.effectiveness,
    ).toBe('super-effective');

    const neutral = attack(
      start(
        singleBattle({
          opponentSpecies: 'test-rock',
          playerMoves: ['flying-press'],
        }),
      ),
      'flying-press',
    );
    expect(neutral.events.some((event) => event.kind === 'effectiveness')).toBe(
      false,
    );
  });

  it('Focus Punch fails when the user is damaged before acting', () => {
    const state = start(
      singleBattle({
        playerSpecies: 'test-slow',
        opponentSpecies: 'test-fast',
        playerMoves: ['focus-punch'],
        opponentMoves: ['test-tackle'],
      }),
    );
    const result = attack(state, 'focus-punch', 'test-tackle');
    expect(eventOf(result.events, 'move-failed')).toBeDefined();
    expect(
      damageEvents(result, { moveId: 'focus-punch' }),
    ).toHaveLength(0);
  });

  it('Focus Punch hits when the user is not damaged before acting', () => {
    const state = start(
      singleBattle({
        playerMoves: ['focus-punch'],
        opponentMoves: ['test-swords-dance'],
      }),
    );
    const result = attack(state, 'focus-punch', 'test-swords-dance');
    expect(eventOf(result.events, 'move-failed')).toBeUndefined();
    expect(damageEvents(result, { moveId: 'focus-punch' }).length).toBeGreaterThan(
      0,
    );
  });

  it('Follow Me fails in a single battle', () => {
    const state = start(singleBattle({ playerMoves: ['follow-me'] }));
    const result = attack(state, 'follow-me');
    expect(eventOf(result.events, 'move-failed')).toBeDefined();
  });

  it('Forest’s Curse adds the Grass type and cannot add it twice', () => {
    const state = start(
      singleBattle({
        playerMoves: ['forests-curse'],
        opponentMoves: ['test-swords-dance'],
      }),
    );
    const added = attack(state, 'forests-curse', 'test-swords-dance');
    expect(active(added.state, 'opponent').types).toContain('grass');

    const again = attack(added.state, 'forests-curse', 'test-swords-dance');
    expect(eventOf(again.events, 'move-failed')).toBeDefined();
    expect(
      active(again.state, 'opponent').types.filter((type) => type === 'grass'),
    ).toHaveLength(1);
  });

  it('Forest’s Curse removes the added type when the target switches out', () => {
    const state = createBattle(
      makeBattleInit({
        player: makeSide([
          makeCombatant({
            instanceId: 'player-1',
            speciesId: 'test-normal',
            moves: [{ moveId: 'forests-curse' }],
          }),
        ]),
        opponent: makeSide([
          makeCombatant({
            instanceId: 'opponent-1',
            speciesId: 'test-normal',
            moves: [{ moveId: 'test-swords-dance' }],
          }),
          makeCombatant({
            instanceId: 'opponent-2',
            speciesId: 'test-normal',
            moves: [{ moveId: 'test-swords-dance' }],
          }),
        ]),
      }),
      CONTENT,
      constantRng(1),
    ).state;
    const cursed = attack(state, 'forests-curse', 'test-swords-dance');
    expect(active(cursed.state, 'opponent').types).toContain('grass');

    const switched = resolveTurn(
      cursed.state,
      { player: pass, opponent: { type: 'switch', partyIndex: 1 } },
      CONTENT,
      constantRng(1),
    );
    expect(switched.state.opponent.party[0]!.types).not.toContain('grass');
  });

  it('Foul Play uses the target’s Attack and Attack stages, not the user’s', () => {
    const baseline = attack(
      start(
        singleBattle({
          playerSpecies: 'test-strong',
          opponentSpecies: 'test-normal',
          playerMoves: ['test-dark-95'],
          opponentMoves: ['test-swords-dance'],
        }),
      ),
      'test-dark-95',
      'test-swords-dance',
    );
    const baselineDamage = damageEvents(baseline)[0]?.amount;

    const foulPlay = attack(
      start(
        singleBattle({
          playerSpecies: 'test-normal',
          opponentSpecies: 'test-strong',
          playerMoves: ['foul-play'],
          opponentMoves: ['test-swords-dance'],
        }),
      ),
      'foul-play',
      'test-swords-dance',
    );
    expect(damageEvents(foulPlay)[0]?.amount).toBe(baselineDamage);

    const userDropped = attack(
      start(
        singleBattle({
          playerSpecies: 'test-normal',
          opponentSpecies: 'test-strong',
          playerMoves: ['foul-play'],
          opponentMoves: ['test-swords-dance'],
          playerExtra: { statStages: { atk: -2 } },
        }),
      ),
      'foul-play',
      'test-swords-dance',
    );
    expect(damageEvents(userDropped)[0]?.amount).toBe(baselineDamage);

    const targetBoosted = attack(
      start(
        singleBattle({
          playerSpecies: 'test-normal',
          opponentSpecies: 'test-strong',
          playerMoves: ['foul-play'],
          opponentMoves: ['test-swords-dance'],
          opponentExtra: { statStages: { atk: 2 } },
        }),
      ),
      'foul-play',
      'test-swords-dance',
    );
    const boostedBaseline = attack(
      start(
        singleBattle({
          playerSpecies: 'test-strong',
          opponentSpecies: 'test-normal',
          playerMoves: ['test-dark-95'],
          opponentMoves: ['test-swords-dance'],
          playerExtra: { statStages: { atk: 2 } },
        }),
      ),
      'test-dark-95',
      'test-swords-dance',
    );
    expect(damageEvents(targetBoosted)[0]?.amount).toBe(
      damageEvents(boostedBaseline)[0]?.amount,
    );
  });

  it('Freeze-Dry is super effective against Water and can freeze', () => {
    const state = start(
      singleBattle({
        opponentSpecies: 'test-water',
        playerMoves: ['freeze-dry'],
      }),
    );
    const result = attack(state, 'freeze-dry', pass, constantRng(1));
    expect(eventOf(result.events, 'effectiveness')?.effectiveness).toBe(
      'super-effective',
    );
    expect(active(result.state, 'opponent').status).toBe('frz');

    const iceBaseline = attack(
      start(
        singleBattle({
          opponentSpecies: 'test-water',
          playerMoves: ['test-ice-70'],
        }),
      ),
      'test-ice-70',
      pass,
      constantRng(50),
    );
    const freezeDry = attack(
      start(
        singleBattle({
          opponentSpecies: 'test-water',
          playerMoves: ['freeze-dry'],
        }),
      ),
      'freeze-dry',
      pass,
      constantRng(50),
    );
    expect(damageEvents(freezeDry)[0]!.amount).toBeGreaterThan(
      damageEvents(iceBaseline)[0]!.amount,
    );
  });

  it('Frenzy Plant forces a recharge turn after it hits', () => {
    const state = start(
      singleBattle({
        playerMoves: ['frenzy-plant', 'test-tackle'],
        opponentSpecies: 'test-tank',
        opponentMoves: ['test-swords-dance'],
      }),
    );
    const first = attack(state, 'frenzy-plant', 'test-swords-dance');
    expect(damageEvents(first, { moveId: 'frenzy-plant' }).length).toBeGreaterThan(
      0,
    );
    expect(
      active(first.state, 'player').volatiles.some(
        (volatile) => volatile.id === 'mustrecharge',
      ),
    ).toBe(true);

    const recharge = attack(first.state, 'test-tackle', 'test-swords-dance');
    expect(
      eventOf(recharge.events, 'move-blocked')?.reason,
    ).toBe('recharge');
    expect(damageEvents(recharge, { moveId: 'test-tackle' })).toHaveLength(0);
    expect(
      active(recharge.state, 'player').volatiles.some(
        (volatile) => volatile.id === 'mustrecharge',
      ),
    ).toBe(false);

    const next = attack(recharge.state, 'test-tackle', 'test-swords-dance');
    expect(damageEvents(next, { moveId: 'test-tackle' }).length).toBeGreaterThan(
      0,
    );
  });

  it('Frost Breath always lands a critical hit', () => {
    const state = start(
      singleBattle({
        playerSpecies: 'test-fast',
        opponentSpecies: 'test-slow',
        playerMoves: ['frost-breath'],
      }),
    );
    const result = attack(state, 'frost-breath', pass, constantRng(50));
    expect(eventOf(result.events, 'critical-hit')).toBeDefined();
  });

  it('Fury Cutter doubles on consecutive hits and resets when interrupted', () => {
    const base = (moveId: string) =>
      damageEvents(
        attack(
          start(
            singleBattle({
              opponentSpecies: 'test-tank',
              playerMoves: [moveId],
            }),
          ),
          moveId,
        ),
      )[0]?.amount;
    const expected = [base('test-bug-40'), base('test-bug-80'), base('test-bug-160')];

    let state = start(
      singleBattle({
        opponentSpecies: 'test-tank',
        playerMoves: ['fury-cutter', 'test-tackle'],
      }),
    );
    for (const amount of expected) {
      const result = attack(state, 'fury-cutter');
      expect(damageEvents(result)[0]?.amount).toBe(amount);
      state = result.state;
    }

    const interrupted = attack(state, 'test-tackle');
    const reset = attack(interrupted.state, 'fury-cutter');
    expect(damageEvents(reset)[0]?.amount).toBe(base('test-bug-40'));
  });
});

describe('M2 move batch b1 — items, combos, and field control', () => {
  it('Fling uses a held item’s power and consumes the item', () => {
    const flung = attack(
      start(
        singleBattle({
          playerMoves: ['fling'],
          opponentMoves: ['test-swords-dance'],
          playerExtra: { heldItemId: 'iron-ball' },
        }),
      ),
      'fling',
      'test-swords-dance',
    );
    const baseline = attack(
      start(
        singleBattle({
          playerMoves: ['test-dark-130'],
          opponentMoves: ['test-swords-dance'],
        }),
      ),
      'test-dark-130',
      'test-swords-dance',
    );
    expect(damageEvents(flung, { side: 'opponent' })[0]?.amount).toBe(
      damageEvents(baseline, { side: 'opponent' })[0]?.amount,
    );
    expect(active(flung.state, 'player').heldItemId).toBeNull();
    expect(
      eventsOf(flung.events, 'item-consumed').some(
        (event) => event.side === 'player' && event.itemId === 'iron-ball',
      ),
    ).toBe(true);
  });

  it('Fling fails without a flingable item', () => {
    const noItem = attack(
      start(singleBattle({ playerMoves: ['fling'] })),
      'fling',
    );
    expect(eventOf(noItem.events, 'move-failed')).toBeDefined();
    expect(damageEvents(noItem)).toHaveLength(0);

    const nonFling = attack(
      start(
        singleBattle({
          playerMoves: ['fling'],
          playerExtra: { heldItemId: 'test-nonfling' },
        }),
      ),
      'fling',
    );
    expect(eventOf(nonFling.events, 'move-failed')).toBeDefined();
    expect(active(nonFling.state, 'player').heldItemId).toBe('test-nonfling');
  });

  it('Fling still consumes the held item when the throw misses', () => {
    const result = attack(
      start(
        singleBattle({
          playerSpecies: 'test-fast',
          opponentSpecies: 'test-slow',
          playerMoves: ['fling'],
          playerExtra: {
            heldItemId: 'iron-ball',
            statStages: { accuracy: -6 },
          },
          opponentExtra: { statStages: { evasion: 6 } },
        }),
      ),
      'fling',
      pass,
      sequenceRng([50]),
    );
    expect(eventOf(result.events, 'move-missed')).toBeDefined();
    expect(active(result.state, 'player').heldItemId).toBeNull();
  });

  it('Fling applies a thrown item’s status and lets the target eat a berry', () => {
    const burned = attack(
      start(
        singleBattle({
          playerMoves: ['fling'],
          playerExtra: { heldItemId: 'flame-orb' },
        }),
      ),
      'fling',
    );
    expect(active(burned.state, 'opponent').status).toBe('brn');

    const healed = attack(
      start(
        singleBattle({
          playerMoves: ['fling'],
          opponentHp: 40,
          playerExtra: { heldItemId: 'sitrus-berry' },
        }),
      ),
      'fling',
    );
    const dealt = damageEvents(healed, { side: 'opponent' })[0]?.amount ?? 0;
    const maxHp = active(healed.state, 'opponent').maxHp;
    expect(active(healed.state, 'opponent').hp).toBe(
      40 - dealt + Math.floor(maxHp / 4),
    );
    expect(active(healed.state, 'player').heldItemId).toBeNull();
  });

  it('Fling confuses a target that eats a thrown Berry of its decreased flavor', () => {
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
      const flingWithNature = (natureId: string) =>
        attack(
          start(
            singleBattle({
              playerMoves: ['fling'],
              opponentSpecies: 'test-tank',
              playerExtra: { heldItemId: entry.berry },
              opponentExtra: { natureId },
            }),
          ),
          'fling',
        );
      const confused = flingWithNature(entry.confusedNature);
      expect(
        active(confused.state, 'opponent').volatiles.some(
          (volatile) => volatile.id === 'confusion',
        ),
        entry.berry,
      ).toBe(true);
      const safe = flingWithNature(entry.safeNature);
      expect(
        active(safe.state, 'opponent').volatiles.some(
          (volatile) => volatile.id === 'confusion',
        ),
        entry.berry,
      ).toBe(false);
    }
  });

  it('Fusion Bolt and Fusion Flare double after the partner moved successfully', () => {
    const boltPaired = attack(
      start(
        singleBattle({
          playerSpecies: 'test-slow',
          opponentSpecies: 'test-fast',
          playerMoves: ['fusion-bolt'],
          opponentMoves: ['fusion-flare'],
        }),
      ),
      'fusion-bolt',
      'fusion-flare',
    );
    const boltDoubled = attack(
      start(
        singleBattle({
          playerSpecies: 'test-slow',
          opponentSpecies: 'test-fast',
          playerMoves: ['test-electric-200'],
          opponentMoves: ['test-swords-dance'],
        }),
      ),
      'test-electric-200',
      'test-swords-dance',
    );
    expect(damageEvents(boltPaired, { side: 'opponent' })[0]?.amount).toBe(
      damageEvents(boltDoubled, { side: 'opponent' })[0]?.amount,
    );

    const flarePaired = attack(
      start(
        singleBattle({
          playerSpecies: 'test-slow',
          opponentSpecies: 'test-fast',
          playerMoves: ['fusion-flare'],
          opponentMoves: ['fusion-bolt'],
        }),
      ),
      'fusion-flare',
      'fusion-bolt',
    );
    const flareDoubled = attack(
      start(
        singleBattle({
          playerSpecies: 'test-slow',
          opponentSpecies: 'test-fast',
          playerMoves: ['test-fire-200-special'],
          opponentMoves: ['test-swords-dance'],
        }),
      ),
      'test-fire-200-special',
      'test-swords-dance',
    );
    expect(damageEvents(flarePaired, { side: 'opponent' })[0]?.amount).toBe(
      damageEvents(flareDoubled, { side: 'opponent' })[0]?.amount,
    );
  });

  it('does not double Fusion Bolt when the partner move missed', () => {
    const missed = attack(
      start(
        singleBattle({
          playerSpecies: 'test-slow',
          opponentSpecies: 'test-fast',
          playerMoves: ['fusion-bolt'],
          opponentMoves: ['fusion-flare'],
          playerExtra: { statStages: { evasion: 6 } },
          opponentExtra: { statStages: { accuracy: -6 } },
        }),
      ),
      'fusion-bolt',
      'fusion-flare',
      sequenceRng([99, 1, 0]),
    );
    const single = attack(
      start(
        singleBattle({
          playerSpecies: 'test-slow',
          opponentSpecies: 'test-fast',
          playerMoves: ['test-electric-100'],
          opponentMoves: ['test-swords-dance'],
        }),
      ),
      'test-electric-100',
      'test-swords-dance',
      sequenceRng([1, 0]),
    );
    expect(damageEvents(missed, { side: 'opponent' })[0]?.amount).toBe(
      damageEvents(single, { side: 'opponent' })[0]?.amount,
    );
  });

  it('Gastro Acid suppresses the target’s ability', () => {
    const suppressedTurn = attack(
      start(
        singleBattle({
          playerMoves: ['gastro-acid', 'test-swords-dance'],
          opponentSpecies: 'test-huge-power',
          opponentMoves: ['test-tackle', 'test-swords-dance'],
          opponentExtra: { abilityId: 'huge-power' },
        }),
      ),
      'gastro-acid',
      'test-swords-dance',
    );
    expect(
      active(suppressedTurn.state, 'opponent').volatiles.some(
        (volatile) => volatile.id === 'gastro-acid',
      ),
    ).toBe(true);
    const suppressed = attack(
      suppressedTurn.state,
      'test-swords-dance',
      'test-tackle',
    );

    const baselineTurn = attack(
      start(
        singleBattle({
          playerMoves: ['test-swords-dance'],
          opponentSpecies: 'test-huge-power',
          opponentMoves: ['test-tackle', 'test-swords-dance'],
          opponentExtra: { abilityId: 'huge-power' },
        }),
      ),
      'test-swords-dance',
      'test-swords-dance',
    );
    const baseline = attack(
      baselineTurn.state,
      'test-swords-dance',
      'test-tackle',
    );
    const suppressedDamage =
      damageEvents(suppressed, { side: 'player', moveId: 'test-tackle' })[0]
        ?.amount ?? 0;
    const normalDamage =
      damageEvents(baseline, { side: 'player', moveId: 'test-tackle' })[0]
        ?.amount ?? 0;
    expect(suppressedDamage).toBeGreaterThan(0);
    expect(suppressedDamage).toBeLessThan(normalDamage);
  });

  it('Gastro Acid fails against cantsuppress abilities and Ability Shield', () => {
    const cantsuppress = attack(
      start(
        singleBattle({
          playerMoves: ['gastro-acid'],
          opponentSpecies: 'test-multitype',
          opponentMoves: ['test-swords-dance'],
          opponentExtra: { abilityId: 'multitype' },
        }),
      ),
      'gastro-acid',
      'test-swords-dance',
    );
    expect(eventOf(cantsuppress.events, 'move-failed')).toBeDefined();

    const shielded = attack(
      start(
        singleBattle({
          playerMoves: ['gastro-acid'],
          opponentSpecies: 'test-huge-power',
          opponentMoves: ['test-swords-dance'],
          opponentExtra: {
            abilityId: 'huge-power',
            heldItemId: 'ability-shield',
          },
        }),
      ),
      'gastro-acid',
      'test-swords-dance',
    );
    expect(eventOf(shielded.events, 'move-failed')).toBeDefined();
  });

  it('Gastro Acid suppression ends when the target switches out and back in', () => {
    const partyBattle = () =>
      start(
        makeBattleInit({
          kind: 'wild',
          player: makeSide([
            makeCombatant({
              instanceId: 'player-1',
              speciesId: 'test-slow',
              level: 50,
              abilityId: 'battery',
              moves: [{ moveId: 'gastro-acid' }, { moveId: 'test-tackle' }],
            }),
          ]),
          opponent: makeSide([
            makeCombatant({
              instanceId: 'opponent-1',
              speciesId: 'test-huge-power',
              level: 50,
              abilityId: 'huge-power',
              moves: [{ moveId: 'test-tackle' }],
            }),
            makeCombatant({
              instanceId: 'opponent-2',
              speciesId: 'test-normal',
              level: 50,
              abilityId: 'battery',
              moves: [{ moveId: 'test-tackle' }],
            }),
          ]),
        }),
      );
    const suppressed = attack(partyBattle(), 'gastro-acid', pass);
    expect(
      active(suppressed.state, 'opponent').volatiles.some(
        (volatile) => volatile.id === 'gastro-acid',
      ),
    ).toBe(true);
    const switchedOut = attack(suppressed.state, pass, {
      type: 'switch',
      partyIndex: 1,
    });
    const switchedBack = attack(switchedOut.state, pass, {
      type: 'switch',
      partyIndex: 0,
    });
    expect(
      active(switchedBack.state, 'opponent').volatiles.some(
        (volatile) => volatile.id === 'gastro-acid',
      ),
    ).toBe(false);
    const restored = damageEvents(
      attack(switchedBack.state, pass, 'test-tackle'),
      { side: 'player' },
    )[0]?.amount;
    const baseline = damageEvents(
      attack(partyBattle(), pass, 'test-tackle'),
      { side: 'player' },
    )[0]?.amount;
    expect(restored).toBe(baseline);
  });

  it('Gear Up boosts a Plus or Minus user and fails otherwise', () => {
    const boosted = attack(
      start(
        singleBattle({
          playerSpecies: 'test-plus',
          playerExtra: { abilityId: 'plus' },
          playerMoves: ['gear-up'],
        }),
      ),
      'gear-up',
    );
    expect(active(boosted.state, 'player').statStages.atk).toBe(1);
    expect(active(boosted.state, 'player').statStages.spa).toBe(1);

    const failed = attack(
      start(singleBattle({ playerMoves: ['gear-up'] })),
      'gear-up',
    );
    expect(eventOf(failed.events, 'move-failed')).toBeDefined();
  });

  it('Geomancy charges for one turn, then boosts three stats', () => {
    const charging = attack(
      start(
        singleBattle({
          playerMoves: ['geomancy'],
          opponentMoves: ['test-swords-dance'],
        }),
      ),
      'geomancy',
      'test-swords-dance',
    );
    expect(active(charging.state, 'player').statStages.spa).toBe(0);

    const released = attack(
      charging.state,
      'geomancy',
      'test-swords-dance',
    );
    expect(active(released.state, 'player').statStages.spa).toBe(2);
    expect(active(released.state, 'player').statStages.spd).toBe(2);
    expect(active(released.state, 'player').statStages.spe).toBe(2);
  });

  it('Glaive Rush doubles the next incoming move’s damage', () => {
    const glaive = attack(
      start(
        singleBattle({
          playerSpecies: 'test-fast',
          opponentSpecies: 'test-slow',
          playerMoves: ['glaive-rush', 'test-swords-dance'],
          opponentMoves: ['test-tackle'],
        }),
      ),
      'glaive-rush',
      'test-tackle',
    );
    const baseline = attack(
      start(
        singleBattle({
          playerSpecies: 'test-fast',
          opponentSpecies: 'test-slow',
          playerMoves: ['test-swords-dance'],
          opponentMoves: ['test-tackle'],
        }),
      ),
      'test-swords-dance',
      'test-tackle',
    );
    const doubled =
      damageEvents(glaive, { side: 'player', moveId: 'test-tackle' })[0]
        ?.amount ?? 0;
    const normal =
      damageEvents(baseline, { side: 'player', moveId: 'test-tackle' })[0]
        ?.amount ?? 0;
    expect(doubled).toBe(normal * 2);

    const nextTurn = attack(
      glaive.state,
      'test-swords-dance',
      'test-tackle',
    );
    expect(
      active(nextTurn.state, 'player').volatiles.some(
        (volatile) => volatile.id === 'glaive-rush',
      ),
    ).toBe(false);
  });

  it('Glaive Rush makes the next incoming move ignore evasion', () => {
    const glaive = attack(
      start(
        singleBattle({
          playerSpecies: 'test-fast',
          opponentSpecies: 'test-slow',
          playerMoves: ['glaive-rush'],
          opponentMoves: ['test-tackle'],
          playerExtra: { statStages: { evasion: 6 } },
        }),
      ),
      'glaive-rush',
      'test-tackle',
      constantRng(99),
    );
    expect(
      damageEvents(glaive, { side: 'player', moveId: 'test-tackle' }).length,
    ).toBeGreaterThan(0);

    const baseline = attack(
      start(
        singleBattle({
          playerSpecies: 'test-fast',
          opponentSpecies: 'test-slow',
          playerMoves: ['test-swords-dance'],
          opponentMoves: ['test-tackle'],
          playerExtra: { statStages: { evasion: 6 } },
        }),
      ),
      'test-swords-dance',
      'test-tackle',
      constantRng(99),
    );
    expect(eventOf(baseline.events, 'move-missed')).toBeDefined();
  });

  it('Grass Pledge uses its standalone 80 power', () => {
    const pledge = attack(
      start(singleBattle({ playerMoves: ['grass-pledge'] })),
      'grass-pledge',
    );
    const baseline = attack(
      start(singleBattle({ playerMoves: ['test-grass-80'] })),
      'test-grass-80',
    );
    expect(damageEvents(pledge, { side: 'opponent' })[0]?.amount).toBe(
      damageEvents(baseline, { side: 'opponent' })[0]?.amount,
    );
  });

  it('Grassy Glide gains priority on Grassy Terrain while grounded', () => {
    const terrain = attack(
      start(
        singleBattle({
          playerSpecies: 'test-slow',
          opponentSpecies: 'test-fast',
          playerMoves: ['test-grassy-terrain', 'grassy-glide'],
          opponentMoves: ['test-swords-dance', 'test-tackle'],
        }),
      ),
      'test-grassy-terrain',
      'test-swords-dance',
    );
    const boosted = attack(terrain.state, 'grassy-glide', 'test-tackle');
    const boostedUsed = eventsOf(boosted.events, 'move-used');
    expect(
      boostedUsed.findIndex(
        (event) => event.side === 'player' && event.moveId === 'grassy-glide',
      ),
    ).toBeLessThan(
      boostedUsed.findIndex(
        (event) => event.side === 'opponent' && event.moveId === 'test-tackle',
      ),
    );

    const plain = attack(
      start(
        singleBattle({
          playerSpecies: 'test-slow',
          opponentSpecies: 'test-fast',
          playerMoves: ['grassy-glide'],
          opponentMoves: ['test-tackle'],
        }),
      ),
      'grassy-glide',
      'test-tackle',
    );
    const plainUsed = eventsOf(plain.events, 'move-used');
    expect(
      plainUsed.findIndex(
        (event) => event.side === 'opponent' && event.moveId === 'test-tackle',
      ),
    ).toBeLessThan(
      plainUsed.findIndex(
        (event) => event.side === 'player' && event.moveId === 'grassy-glide',
      ),
    );

    const ungroundedTerrain = attack(
      start(
        singleBattle({
          playerSpecies: 'test-flying',
          opponentSpecies: 'test-fast',
          playerMoves: ['test-grassy-terrain', 'grassy-glide'],
          opponentMoves: ['test-swords-dance', 'test-tackle'],
        }),
      ),
      'test-grassy-terrain',
      'test-swords-dance',
    );
    const ungrounded = attack(
      ungroundedTerrain.state,
      'grassy-glide',
      'test-tackle',
    );
    const ungroundedUsed = eventsOf(ungrounded.events, 'move-used');
    expect(
      ungroundedUsed.findIndex(
        (event) => event.side === 'opponent' && event.moveId === 'test-tackle',
      ),
    ).toBeLessThan(
      ungroundedUsed.findIndex(
        (event) => event.side === 'player' && event.moveId === 'grassy-glide',
      ),
    );
  });

  it('Grav Apple is powered up by Gravity and lowers Defense', () => {
    const gravityTurn = attack(
      start(
        singleBattle({
          playerMoves: ['gravity', 'grav-apple'],
          opponentMoves: ['test-swords-dance'],
        }),
      ),
      'gravity',
      'test-swords-dance',
    );
    const powered = attack(
      gravityTurn.state,
      'grav-apple',
      'test-swords-dance',
    );
    const baseline120 = attack(
      start(
        singleBattle({
          playerMoves: ['test-grass-120-phys'],
          opponentMoves: ['test-swords-dance'],
        }),
      ),
      'test-grass-120-phys',
      'test-swords-dance',
    );
    expect(damageEvents(powered, { side: 'opponent' })[0]?.amount).toBe(
      damageEvents(baseline120, { side: 'opponent' })[0]?.amount,
    );
    expect(active(powered.state, 'opponent').statStages.def).toBe(-1);

    const plain = attack(
      start(
        singleBattle({
          playerMoves: ['grav-apple'],
          opponentMoves: ['test-swords-dance'],
        }),
      ),
      'grav-apple',
      'test-swords-dance',
    );
    const baseline80 = attack(
      start(
        singleBattle({
          playerMoves: ['test-grass-80-phys'],
          opponentMoves: ['test-swords-dance'],
        }),
      ),
      'test-grass-80-phys',
      'test-swords-dance',
    );
    expect(damageEvents(plain, { side: 'opponent' })[0]?.amount).toBe(
      damageEvents(baseline80, { side: 'opponent' })[0]?.amount,
    );
    expect(active(plain.state, 'opponent').statStages.def).toBe(-1);
  });

  it('Gravity grounds Flying targets', () => {
    const immune = attack(
      start(
        singleBattle({
          playerMoves: ['test-earthquake'],
          opponentSpecies: 'test-flying',
          opponentMoves: ['test-swords-dance'],
        }),
      ),
      'test-earthquake',
      'test-swords-dance',
    );
    expect(eventOf(immune.events, 'move-immune')).toBeDefined();

    const gravityTurn = attack(
      start(
        singleBattle({
          playerMoves: ['gravity', 'test-earthquake'],
          opponentSpecies: 'test-flying',
          opponentMoves: ['test-swords-dance'],
        }),
      ),
      'gravity',
      'test-swords-dance',
    );
    expect(gravityTurn.state.field.gravityTurns).toBe(4);
    const hit = attack(
      gravityTurn.state,
      'test-earthquake',
      'test-swords-dance',
    );
    expect(eventOf(hit.events, 'move-immune')).toBeUndefined();
    expect(damageEvents(hit, { side: 'opponent' }).length).toBeGreaterThan(0);
  });

  it('Gravity raises move accuracy', () => {
    const gravityTurn = attack(
      start(
        singleBattle({
          playerSpecies: 'test-fast',
          opponentSpecies: 'test-slow',
          playerMoves: ['gravity', 'test-half-accuracy'],
          opponentMoves: ['test-swords-dance'],
        }),
      ),
      'gravity',
      'test-swords-dance',
    );
    const boosted = attack(
      gravityTurn.state,
      'test-half-accuracy',
      'test-swords-dance',
      sequenceRng([70, 1, 0]),
    );
    expect(eventOf(boosted.events, 'move-missed')).toBeUndefined();
    expect(damageEvents(boosted, { side: 'opponent' }).length).toBeGreaterThan(
      0,
    );

    const clear = attack(
      start(
        singleBattle({
          playerSpecies: 'test-fast',
          opponentSpecies: 'test-slow',
          playerMoves: ['test-half-accuracy'],
          opponentMoves: ['test-swords-dance'],
        }),
      ),
      'test-half-accuracy',
      'test-swords-dance',
      sequenceRng([70]),
    );
    expect(eventOf(clear.events, 'move-missed')).toBeDefined();
  });

  it('Gravity does not change OHKO move accuracy', () => {
    const gravityTurn = attack(
      start(
        singleBattle({
          playerSpecies: 'test-fast',
          opponentSpecies: 'test-slow',
          playerLevel: 100,
          opponentLevel: 50,
          playerMoves: ['gravity', 'fissure'],
          opponentMoves: ['test-swords-dance'],
        }),
      ),
      'gravity',
      'test-swords-dance',
    );
    const missed = attack(
      gravityTurn.state,
      'fissure',
      'test-swords-dance',
      sequenceRng([85]),
    );
    expect(eventOf(missed.events, 'move-missed')).toBeDefined();

    const hit = attack(
      missed.state,
      'fissure',
      'test-swords-dance',
      sequenceRng([79]),
    );
    expect(eventOf(hit.events, 'move-missed')).toBeUndefined();
    expect(active(hit.state, 'opponent').fainted).toBe(true);
  });

  it('Gravity blocks gravity-flagged moves and fails when already active', () => {
    const gravityTurn = attack(
      start(
        singleBattle({
          playerMoves: ['gravity', 'test-gravity-move'],
          opponentMoves: ['test-swords-dance'],
        }),
      ),
      'gravity',
      'test-swords-dance',
    );
    const blocked = attack(
      gravityTurn.state,
      'test-gravity-move',
      'test-swords-dance',
    );
    expect(eventOf(blocked.events, 'move-blocked')?.reason).toBe('gravity');
    expect(damageEvents(blocked, { side: 'opponent' })).toHaveLength(0);

    const alreadyActive = attack(
      blocked.state,
      'gravity',
      'test-swords-dance',
    );
    expect(eventOf(alreadyActive.events, 'move-failed')).toBeDefined();
    expect(alreadyActive.state.field.gravityTurns).toBeGreaterThan(0);
  });
});
