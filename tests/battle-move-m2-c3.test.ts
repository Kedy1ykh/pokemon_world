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
  makeAbility('test-ability-a', 'Test Ability A'),
  makeAbility('test-ability-b', 'Test Ability B'),
  makeAbility('multitype', 'Multitype'),
  makeAbility('sheer-force', 'Sheer Force', 'sheer-force'),
  makeAbility('skill-link', 'Skill Link', 'skill-link'),
  makeAbility('static', 'Static', 'static'),
  makeAbility('damp', 'Damp', 'damp'),
];

const CUSTOM_MONS: readonly {
  species: SpeciesRecord;
  forms: FormRuntimeRecord[];
}[] = [
  makeMon({ id: 'test-copy-user', types: ['normal'], abilityId: 'test-ability-a' }),
  makeMon({ id: 'test-copy-target', types: ['normal'], abilityId: 'test-ability-b' }),
  makeMon({ id: 'test-multitype', types: ['normal'], abilityId: 'multitype' }),
  makeMon({ id: 'test-sheer-force', types: ['normal'], abilityId: 'sheer-force' }),
  makeMon({ id: 'test-skill-link', types: ['normal'], abilityId: 'skill-link' }),
  makeMon({ id: 'test-static', types: ['normal'], abilityId: 'static' }),
  makeMon({ id: 'test-damp', types: ['normal'], abilityId: 'damp' }),
  makeMon({
    id: 'test-physical-attacker',
    types: ['normal'],
    baseStats: { atk: 200, spa: 10 },
  }),
  makeMon({
    id: 'test-special-attacker',
    types: ['normal'],
    baseStats: { atk: 10, spa: 200 },
  }),
  makeMon({
    id: 'test-tie-attacker',
    types: ['normal'],
    baseStats: { atk: 200, spa: 100, spe: 200 },
  }),
  makeMon({
    id: 'test-tie-wall',
    types: ['normal'],
    baseStats: { def: 200, spd: 100, spe: 50 },
  }),
  makeMon({
    id: 'test-physical-wall',
    types: ['normal'],
    baseStats: { def: 250, spd: 10 },
  }),
];

const TEST_ITEMS: readonly ItemRecord[] = [
  makeItem({
    id: 'ability-shield',
    name: 'Ability Shield',
    holdable: true,
    consumable: false,
    behavior: { kind: 'handler', handlerId: 'ability-shield' },
  }),
  makeItem({
    id: 'focus-sash',
    name: 'Focus Sash',
    holdable: true,
    consumable: true,
    behavior: { kind: 'handler', handlerId: 'focus-sash' },
  }),
  makeItem({
    id: 'binding-band',
    name: 'Binding Band',
    holdable: true,
    consumable: false,
    behavior: { kind: 'handler', handlerId: 'binding-band' },
  }),
  makeItem({
    id: 'loaded-dice',
    name: 'Loaded Dice',
    holdable: true,
    consumable: false,
  }),
  makeItem({
    id: 'utility-umbrella',
    name: 'Utility Umbrella',
    holdable: true,
    consumable: false,
    behavior: { kind: 'handler', handlerId: 'utility-umbrella' },
  }),
];

const CUSTOM_MOVES: readonly MoveRecord[] = [
  makeMove({ id: 'test-fighting-60', type: 'fighting', basePower: 60 }),
  makeMove({ id: 'test-fighting-90', type: 'fighting', basePower: 90 }),
  makeMove({ id: 'test-fighting-120', type: 'fighting', basePower: 120 }),
  makeMove({
    id: 'test-fighting-physical-85',
    type: 'fighting',
    basePower: 85,
  }),
  makeMove({
    id: 'test-electric-70-special',
    type: 'electric',
    category: 'special',
    basePower: 70,
  }),
  makeMove({
    id: 'test-electric-140-special',
    type: 'electric',
    category: 'special',
    basePower: 140,
  }),
  makeMove({
    id: 'test-poison-physical-90',
    type: 'poison',
    basePower: 90,
  }),
  makeMove({
    id: 'test-poison-special-90',
    type: 'poison',
    category: 'special',
    basePower: 90,
  }),
  makeMove({
    id: 'test-iron-defense',
    category: 'status',
    target: 'self',
    basePower: null,
    effect: { kind: 'stat-stage', boosts: { def: 2 } },
  }),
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

type TurnResult = ReturnType<typeof resolveTurn>;

function start(init: ReturnType<typeof singleBattle>): BattleState {
  return createBattle(init, CONTENT, constantRng(1)).state;
}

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

function eventOf<K extends BattleEvent['kind']>(
  events: readonly BattleEvent[],
  kind: K,
): Extract<BattleEvent, { kind: K }> | undefined {
  return events.find(
    (event): event is Extract<BattleEvent, { kind: K }> =>
      event.kind === kind,
  );
}

function damageEvents(
  result: TurnResult,
  options: { side?: Side; moveId?: string; source?: string } = {},
) {
  return eventsOf(result.events, 'damage').filter(
    (event) =>
      (options.side === undefined || event.side === options.side) &&
      (options.moveId === undefined || event.moveId === options.moveId) &&
      (options.source === undefined || event.source === options.source),
  );
}

describe('M2 move batch c3 — status, healing, and utility moves', () => {
  it('Refresh cures burn and fails without a curable status', () => {
    const state = start(
      singleBattle({
        playerMoves: ['refresh'],
        opponentMoves: ['test-swords-dance'],
        playerExtra: { status: 'brn' },
      }),
    );
    const cured = attack(state, 'refresh', 'test-swords-dance');
    expect(active(cured.state, 'player').status).toBeNull();
    expect(eventOf(cured.events, 'status-cured')).toBeDefined();

    const healthy = start(
      singleBattle({
        playerMoves: ['refresh'],
        opponentMoves: ['test-swords-dance'],
      }),
    );
    const failed = attack(healthy, 'refresh', 'test-swords-dance');
    expect(eventOf(failed.events, 'move-failed')).toBeDefined();
    expect(eventOf(failed.events, 'status-cured')).toBeUndefined();
  });

  it('Revival Blessing revives a fainted party member at half HP and switches out', () => {
    const init = makeBattleInit({
      player: makeSide([
        makeCombatant({
          instanceId: 'player-1',
          speciesId: 'test-fast',
          moves: [{ moveId: 'revival-blessing' }],
        }),
        makeCombatant({
          instanceId: 'player-2',
          speciesId: 'test-normal',
          currentHp: 0,
          moves: [{ moveId: 'test-tackle' }],
        }),
      ]),
      opponent: makeSide([
        makeCombatant({
          instanceId: 'opponent-1',
          speciesId: 'test-slow',
          moves: [{ moveId: 'test-swords-dance' }],
        }),
      ]),
    });
    const state = createBattle(init, CONTENT, constantRng(1)).state;
    const revivedMaxHp = state.player.party[1]!.maxHp;
    const result = attack(
      state,
      'revival-blessing',
      'test-swords-dance',
    );
    const revived = result.state.player.party[1]!;
    expect(revived.fainted).toBe(false);
    expect(revived.hp).toBe(Math.floor(revivedMaxHp / 2));
    expect(eventOf(result.events, 'heal')).toBeDefined();
    expect(result.state.phase).toBe('replacement');
    expect(result.state.pendingReplacement?.reason).toBe('self-switch');

    const switched = applyAction(
      result.state,
      { type: 'switch', partyIndex: 1 },
      CONTENT,
      constantRng(1),
    );
    expect(switched.state.player.activeIndex).toBe(1);
  });

  it('Revival Blessing fails when no party member has fainted', () => {
    const state = start(
      singleBattle({
        playerMoves: ['revival-blessing'],
        opponentMoves: ['test-swords-dance'],
      }),
    );
    const result = attack(state, 'revival-blessing', 'test-swords-dance');
    expect(eventOf(result.events, 'move-failed')).toBeDefined();
    expect(eventOf(result.events, 'heal')).toBeUndefined();
    expect(result.state.phase).toBe('active');
  });

  it('Role Play copies the target ability', () => {
    const state = start(
      singleBattle({
        playerSpecies: 'test-copy-user',
        opponentSpecies: 'test-copy-target',
        playerMoves: ['role-play'],
        opponentMoves: ['test-swords-dance'],
        playerExtra: { abilityId: 'test-ability-a' },
        opponentExtra: { abilityId: 'test-ability-b' },
      }),
    );
    const result = attack(state, 'role-play', 'test-swords-dance');
    expect(active(result.state, 'player').abilityId).toBe('test-ability-b');
  });

  it('Role Play fails on a target ability that cannot be copied', () => {
    const state = start(
      singleBattle({
        playerSpecies: 'test-copy-user',
        opponentSpecies: 'test-multitype',
        playerMoves: ['role-play'],
        opponentMoves: ['test-swords-dance'],
        playerExtra: { abilityId: 'test-ability-a' },
        opponentExtra: { abilityId: 'multitype' },
      }),
    );
    const result = attack(state, 'role-play', 'test-swords-dance');
    expect(eventOf(result.events, 'move-failed')).toBeDefined();
    expect(active(result.state, 'player').abilityId).toBe('test-ability-a');
  });

  it('Role Play fails when the user already has the target ability', () => {
    const state = start(
      singleBattle({
        playerSpecies: 'test-copy-user',
        opponentSpecies: 'test-copy-user',
        playerMoves: ['role-play'],
        opponentMoves: ['test-swords-dance'],
        playerExtra: { abilityId: 'test-ability-a' },
        opponentExtra: { abilityId: 'test-ability-a' },
      }),
    );
    const result = attack(state, 'role-play', 'test-swords-dance');
    expect(eventOf(result.events, 'move-failed')).toBeDefined();
    expect(active(result.state, 'player').abilityId).toBe('test-ability-a');
  });

  it('Role Play is blocked by the user Ability Shield', () => {
    const state = start(
      singleBattle({
        playerSpecies: 'test-copy-user',
        opponentSpecies: 'test-copy-target',
        playerMoves: ['role-play'],
        opponentMoves: ['test-swords-dance'],
        playerExtra: {
          abilityId: 'test-ability-a',
          heldItemId: 'ability-shield',
        },
        opponentExtra: { abilityId: 'test-ability-b' },
      }),
    );
    const result = attack(state, 'role-play', 'test-swords-dance');
    expect(eventOf(result.events, 'move-failed')).toBeDefined();
    expect(active(result.state, 'player').abilityId).toBe('test-ability-a');
  });

  it('Shore Up heals half, or two thirds in sandstorm, and fails at full HP', () => {
    const base = start(
      singleBattle({
        playerSpecies: 'test-ground',
        playerHp: 1,
        playerMoves: ['shore-up'],
        opponentMoves: ['test-swords-dance'],
      }),
    );
    const maxHp = active(base, 'player').maxHp;
    const healed = attack(base, 'shore-up', 'test-swords-dance');
    expect(eventOf(healed.events, 'heal')?.amount).toBe(
      Math.floor(maxHp / 2),
    );

    const sandState = start(
      singleBattle({
        playerSpecies: 'test-ground',
        playerHp: 1,
        playerMoves: ['test-sandstorm', 'shore-up'],
        opponentMoves: ['test-swords-dance'],
      }),
    );
    const weatherTurn = attack(sandState, 'test-sandstorm', 'test-swords-dance');
    expect(weatherTurn.state.field.weather?.kind).toBe('sandstorm');
    const sandHealed = attack(
      weatherTurn.state,
      'shore-up',
      'test-swords-dance',
    );
    expect(eventOf(sandHealed.events, 'heal')?.amount).toBe(
      Math.floor((maxHp * 2) / 3),
    );

    const full = start(
      singleBattle({
        playerMoves: ['shore-up'],
        opponentMoves: ['test-swords-dance'],
      }),
    );
    const failed = attack(full, 'shore-up', 'test-swords-dance');
    expect(eventOf(failed.events, 'move-failed')).toBeDefined();
    expect(eventOf(failed.events, 'heal')).toBeUndefined();
  });
});

describe('M2 move batch c3 — damage and conditional moves', () => {
  it('Revenge doubles power only when the target damaged the user this turn', () => {
    const stateFor = (playerMove: string, opponentMove: string) =>
      start(
        singleBattle({
          playerSpecies: 'test-slow',
          opponentSpecies: 'test-fast',
          playerMoves: [playerMove],
          opponentMoves: [opponentMove],
        }),
      );
    const doubled = attack(
      stateFor('revenge', 'test-tackle'),
      'revenge',
      'test-tackle',
    );
    const reference120 = attack(
      stateFor('test-fighting-120', 'test-tackle'),
      'test-fighting-120',
      'test-tackle',
    );
    const baseline = attack(
      stateFor('revenge', 'test-swords-dance'),
      'revenge',
      'test-swords-dance',
    );
    const reference60 = attack(
      stateFor('test-fighting-60', 'test-swords-dance'),
      'test-fighting-60',
      'test-swords-dance',
    );
    expect(damageEvents(doubled, { side: 'opponent' })[0]?.amount).toBe(
      damageEvents(reference120, { side: 'opponent' })[0]?.amount,
    );
    expect(damageEvents(baseline, { side: 'opponent' })[0]?.amount).toBe(
      damageEvents(reference60, { side: 'opponent' })[0]?.amount,
    );
  });

  it('Rising Voltage doubles on grounded targets in Electric Terrain', () => {
    const attackWithTerrain = (
      attackingMove: string,
      opponentSpecies: string,
      withTerrain: boolean,
    ) => {
      const state = start(
        singleBattle({
          opponentSpecies,
          playerMoves: [
            withTerrain ? 'test-electric-terrain' : 'test-swords-dance',
            attackingMove,
          ],
          opponentMoves: ['test-swords-dance'],
        }),
      );
      const first = attack(
        state,
        withTerrain ? 'test-electric-terrain' : 'test-swords-dance',
        'test-swords-dance',
      );
      const second = attack(first.state, attackingMove, 'test-swords-dance');
      return damageEvents(second, { side: 'opponent' })[0]?.amount;
    };

    expect(attackWithTerrain('rising-voltage', 'test-normal', true)).toBe(
      attackWithTerrain('test-electric-140-special', 'test-normal', true),
    );
    expect(attackWithTerrain('rising-voltage', 'test-normal', false)).toBe(
      attackWithTerrain('test-electric-70-special', 'test-normal', false),
    );
    expect(attackWithTerrain('rising-voltage', 'test-flying', true)).toBe(
      attackWithTerrain('test-electric-70-special', 'test-flying', true),
    );
  });

  it('Ruination halves the target current HP', () => {
    const state = start(
      singleBattle({
        opponentSpecies: 'test-bulky',
        playerMoves: ['ruination'],
        opponentMoves: ['test-swords-dance'],
      }),
    );
    const targetHp = active(state, 'opponent').hp;
    const result = attack(state, 'ruination', 'test-swords-dance');
    expect(
      damageEvents(result, { side: 'opponent', moveId: 'ruination' })[0]
        ?.amount,
    ).toBe(Math.max(1, Math.floor(targetHp / 2)));
  });

  it('Ruination misses on a failed accuracy roll', () => {
    const state = start(
      singleBattle({
        playerSpecies: 'test-fast',
        opponentSpecies: 'test-bulky',
        playerMoves: ['ruination'],
        opponentMoves: ['test-swords-dance'],
      }),
    );
    const missed = attack(
      state,
      'ruination',
      'test-swords-dance',
      sequenceRng([90]),
    );
    expect(eventOf(missed.events, 'move-missed')).toBeDefined();
    expect(damageEvents(missed, { side: 'opponent' })).toHaveLength(0);
  });

  it('Sacred Sword ignores the target defense boosts', () => {
    const stateFor = (playerMove: string, defStage: number) =>
      start(
        singleBattle({
          playerSpecies: 'test-strong',
          opponentSpecies: 'test-bulky',
          playerMoves: [playerMove],
          opponentMoves: ['test-swords-dance'],
          opponentExtra: { statStages: { def: defStage } },
        }),
      );
    const sacred = attack(
      stateFor('sacred-sword', 2),
      'sacred-sword',
      'test-swords-dance',
    );
    const reference = attack(
      stateFor('test-fighting-90', 2),
      'test-fighting-90',
      'test-swords-dance',
    );
    const unboosted = attack(
      stateFor('test-fighting-90', 0),
      'test-fighting-90',
      'test-swords-dance',
    );
    expect(damageEvents(sacred, { side: 'opponent' })[0]?.amount).toBe(
      damageEvents(unboosted, { side: 'opponent' })[0]?.amount,
    );
    expect(damageEvents(reference, { side: 'opponent' })[0]?.amount).toBeLessThan(
      damageEvents(unboosted, { side: 'opponent' })[0]?.amount ?? 0,
    );
  });

  it('Secret Sword uses the target Defense while remaining Special', () => {
    const stateFor = (playerMove: string) =>
      start(
        singleBattle({
          playerSpecies: 'test-strong',
          opponentSpecies: 'test-physical-wall',
          playerMoves: [playerMove],
          opponentMoves: ['test-swords-dance'],
        }),
      );
    const secret = attack(stateFor('secret-sword'), 'secret-sword', 'test-swords-dance');
    const reference = attack(
      stateFor('test-fighting-physical-85'),
      'test-fighting-physical-85',
      'test-swords-dance',
    );
    expect(damageEvents(secret, { side: 'opponent' })[0]?.amount).toBe(
      damageEvents(reference, { side: 'opponent' })[0]?.amount,
    );
  });

  it('Seismic Toss deals fixed damage equal to the user level', () => {
    const state = start(
      singleBattle({
        playerLevel: 42,
        opponentSpecies: 'test-bulky',
        playerMoves: ['seismic-toss'],
        opponentMoves: ['test-swords-dance'],
      }),
    );
    const result = attack(state, 'seismic-toss', 'test-swords-dance');
    expect(
      damageEvents(result, { side: 'opponent', moveId: 'seismic-toss' })[0]
        ?.amount,
    ).toBe(42);
  });

  it('Seismic Toss is blocked by Ghost type immunity', () => {
    const state = start(
      singleBattle({
        opponentSpecies: 'test-ghost',
        playerMoves: ['seismic-toss'],
        opponentMoves: ['test-swords-dance'],
      }),
    );
    const result = attack(state, 'seismic-toss', 'test-swords-dance');
    expect(eventOf(result.events, 'move-immune')).toBeDefined();
    expect(damageEvents(result, { side: 'opponent' })).toHaveLength(0);
  });

  it('Sheer Cold is an OHKO but fails against Ice types and higher levels', () => {
    const state = start(
      singleBattle({
        opponentSpecies: 'test-bulky',
        playerMoves: ['sheer-cold'],
        opponentMoves: ['test-swords-dance'],
      }),
    );
    const target = active(state, 'opponent');
    const targetMaxHp = target.maxHp;
    const result = attack(state, 'sheer-cold', 'test-swords-dance');
    expect(active(result.state, 'opponent').fainted).toBe(true);
    expect(
      damageEvents(result, { side: 'opponent', moveId: 'sheer-cold' })[0]
        ?.amount,
    ).toBe(targetMaxHp);

    const ice = start(
      singleBattle({
        opponentSpecies: 'test-ice',
        playerMoves: ['sheer-cold'],
        opponentMoves: ['test-swords-dance'],
      }),
    );
    const iceResult = attack(ice, 'sheer-cold', 'test-swords-dance');
    expect(eventOf(iceResult.events, 'move-failed')).toBeDefined();
    expect(active(iceResult.state, 'opponent').fainted).toBe(false);

    const higher = start(
      singleBattle({
        playerLevel: 40,
        opponentLevel: 50,
        playerMoves: ['sheer-cold'],
        opponentMoves: ['test-swords-dance'],
      }),
    );
    const higherResult = attack(higher, 'sheer-cold', 'test-swords-dance');
    expect(eventOf(higherResult.events, 'move-failed')).toBeDefined();
    expect(active(higherResult.state, 'opponent').fainted).toBe(false);
  });

  it('Shell Side Arm chooses the stronger category and can poison', () => {
    const physical = start(
      singleBattle({
        playerSpecies: 'test-physical-attacker',
        playerMoves: ['shell-side-arm'],
        opponentMoves: ['test-swords-dance'],
      }),
    );
    const physicalRef = start(
      singleBattle({
        playerSpecies: 'test-physical-attacker',
        playerMoves: ['test-poison-physical-90'],
        opponentMoves: ['test-swords-dance'],
      }),
    );
    const physicalResult = attack(
      physical,
      'shell-side-arm',
      'test-swords-dance',
    );
    const physicalRefResult = attack(
      physicalRef,
      'test-poison-physical-90',
      'test-swords-dance',
    );
    expect(
      damageEvents(physicalResult, { side: 'opponent' })[0]?.amount,
    ).toBe(
      damageEvents(physicalRefResult, { side: 'opponent' })[0]?.amount,
    );
    expect(active(physicalResult.state, 'opponent').status).toBe('psn');

    const special = start(
      singleBattle({
        playerSpecies: 'test-special-attacker',
        playerMoves: ['shell-side-arm'],
        opponentMoves: ['test-swords-dance'],
      }),
    );
    const specialRef = start(
      singleBattle({
        playerSpecies: 'test-special-attacker',
        playerMoves: ['test-poison-special-90'],
        opponentMoves: ['test-swords-dance'],
      }),
    );
    const specialResult = attack(
      special,
      'shell-side-arm',
      'test-swords-dance',
    );
    const specialRefResult = attack(
      specialRef,
      'test-poison-special-90',
      'test-swords-dance',
    );
    expect(
      damageEvents(specialResult, { side: 'opponent' })[0]?.amount,
    ).toBe(
      damageEvents(specialRefResult, { side: 'opponent' })[0]?.amount,
    );
  });

  it('Shell Side Arm makes contact only with its physical choice', () => {
    const physical = start(
      singleBattle({
        playerSpecies: 'test-physical-attacker',
        opponentSpecies: 'test-static',
        playerMoves: ['shell-side-arm'],
        opponentMoves: ['test-swords-dance'],
        opponentExtra: { abilityId: 'static' },
      }),
    );
    const physicalResult = attack(
      physical,
      'shell-side-arm',
      'test-swords-dance',
    );
    expect(active(physicalResult.state, 'player').status).toBe('par');

    const special = start(
      singleBattle({
        playerSpecies: 'test-special-attacker',
        opponentSpecies: 'test-static',
        playerMoves: ['shell-side-arm'],
        opponentMoves: ['test-swords-dance'],
        opponentExtra: { abilityId: 'static' },
      }),
    );
    const specialResult = attack(
      special,
      'shell-side-arm',
      'test-swords-dance',
    );
    expect(active(specialResult.state, 'player').status).toBeNull();
  });

  it('Shell Side Arm breaks a category tie with a random pick', () => {
    const tieState = (playerMove: string) =>
      start(
        singleBattle({
          playerSpecies: 'test-tie-attacker',
          opponentSpecies: 'test-tie-wall',
          playerMoves: [playerMove],
          opponentMoves: ['test-swords-dance'],
          playerExtra: { status: 'brn' },
        }),
      );
    const physicalTie = attack(
      tieState('shell-side-arm'),
      'shell-side-arm',
      'test-swords-dance',
      sequenceRng([0, 1, 1, 50]),
    );
    const physicalRef = attack(
      tieState('test-poison-physical-90'),
      'test-poison-physical-90',
      'test-swords-dance',
      constantRng(1),
    );
    expect(
      damageEvents(physicalTie, { side: 'opponent' })[0]?.amount,
    ).toBe(damageEvents(physicalRef, { side: 'opponent' })[0]?.amount);
    const physicalRefDamage =
      damageEvents(physicalRef, { side: 'opponent' })[0]?.amount ?? 0;

    const specialTie = attack(
      tieState('shell-side-arm'),
      'shell-side-arm',
      'test-swords-dance',
      sequenceRng([1, 1, 1, 50]),
    );
    const specialRef = attack(
      tieState('test-poison-special-90'),
      'test-poison-special-90',
      'test-swords-dance',
      constantRng(1),
    );
    expect(
      damageEvents(specialTie, { side: 'opponent' })[0]?.amount,
    ).toBe(damageEvents(specialRef, { side: 'opponent' })[0]?.amount);
    const specialRefDamage =
      damageEvents(specialRef, { side: 'opponent' })[0]?.amount ?? 0;
    // Burn halves physical damage only, so the reference moves differ and the
    // tie test can tell which category Shell Side Arm chose.
    expect(physicalRefDamage).toBeLessThan(specialRefDamage);
  });
});

describe('M2 move batch c3 — secondary status and residual effects', () => {
  it('Rock Climb confuses on its secondary roll and not when it fails', () => {
    const state = start(
      singleBattle({
        playerMoves: ['rock-climb'],
        opponentMoves: ['test-swords-dance'],
      }),
    );
    const confused = attack(state, 'rock-climb', 'test-swords-dance');
    expect(
      active(confused.state, 'opponent').volatiles.some(
        (volatile) => volatile.id === 'confusion',
      ),
    ).toBe(true);

    const missedState = start(
      singleBattle({
        playerSpecies: 'test-fast',
        opponentSpecies: 'test-bulky',
        playerMoves: ['rock-climb'],
        opponentMoves: ['test-swords-dance'],
      }),
    );
    const noConfusion = attack(
      missedState,
      'rock-climb',
      'test-swords-dance',
      sequenceRng([0, 1, 1, 50]),
    );
    expect(
      active(noConfusion.state, 'opponent').volatiles.some(
        (volatile) => volatile.id === 'confusion',
      ),
    ).toBe(false);
    expect(damageEvents(noConfusion, { side: 'opponent' })).toHaveLength(1);
  });

  it('Signal Beam confuses on a 10% roll and not when it fails', () => {
    const state = start(
      singleBattle({
        playerMoves: ['signal-beam'],
        opponentMoves: ['test-swords-dance'],
      }),
    );
    const confused = attack(state, 'signal-beam', 'test-swords-dance');
    expect(
      active(confused.state, 'opponent').volatiles.some(
        (volatile) => volatile.id === 'confusion',
      ),
    ).toBe(true);

    const state2 = start(
      singleBattle({
        playerSpecies: 'test-fast',
        opponentSpecies: 'test-bulky',
        playerMoves: ['signal-beam'],
        opponentMoves: ['test-swords-dance'],
      }),
    );
    const noConfusion = attack(
      state2,
      'signal-beam',
      'test-swords-dance',
      sequenceRng([1, 1, 50]),
    );
    expect(
      active(noConfusion.state, 'opponent').volatiles.some(
        (volatile) => volatile.id === 'confusion',
      ),
    ).toBe(false);
  });

  it('Scald burns and thaws a frozen target', () => {
    const state = start(
      singleBattle({
        playerMoves: ['scald'],
        opponentMoves: ['test-swords-dance'],
      }),
    );
    const burned = attack(state, 'scald', 'test-swords-dance');
    expect(active(burned.state, 'opponent').status).toBe('brn');

    const frozenState = start(
      singleBattle({
        playerSpecies: 'test-fast',
        opponentSpecies: 'test-bulky',
        playerMoves: ['scald'],
        opponentMoves: ['test-swords-dance'],
        opponentExtra: { status: 'frz' },
      }),
    );
    const thawed = attack(
      frozenState,
      'scald',
      'test-swords-dance',
      sequenceRng([1, 1, 50]),
    );
    expect(active(thawed.state, 'opponent').status).toBeNull();

    // A frozen target is thawed and does not also get burned by the same hit.
    const frozenRoll = start(
      singleBattle({
        playerSpecies: 'test-fast',
        opponentSpecies: 'test-bulky',
        playerMoves: ['scald'],
        opponentMoves: ['test-swords-dance'],
        opponentExtra: { status: 'frz' },
      }),
    );
    const thawedNoBurn = attack(frozenRoll, 'scald', 'test-swords-dance');
    expect(active(thawedNoBurn.state, 'opponent').status).toBeNull();
  });

  it('Scorching Sands and Sandsear Storm burn on their secondary rolls', () => {
    for (const moveId of ['scorching-sands', 'sandsear-storm']) {
      const state = start(
        singleBattle({
          playerMoves: [moveId],
          opponentMoves: ['test-swords-dance'],
        }),
      );
      const result = attack(state, moveId, 'test-swords-dance');
      expect(
        damageEvents(result, { side: 'opponent', moveId }),
      ).toHaveLength(1);
      expect(active(result.state, 'opponent').status).toBe('brn');
    }
  });

  it('Sandsear Storm ignores accuracy and evasion in rain', () => {
    const dryState = start(
      singleBattle({
        playerSpecies: 'test-fast',
        opponentSpecies: 'test-slow',
        playerMoves: ['sandsear-storm'],
        opponentMoves: ['test-swords-dance'],
        opponentExtra: { statStages: { evasion: 2 } },
      }),
    );
    const missed = attack(
      dryState,
      'sandsear-storm',
      'test-swords-dance',
      sequenceRng([50]),
    );
    expect(eventOf(missed.events, 'move-missed')).toBeDefined();

    const rainState = start(
      singleBattle({
        playerSpecies: 'test-fast',
        opponentSpecies: 'test-slow',
        playerMoves: ['test-rain-dance', 'sandsear-storm'],
        opponentMoves: ['test-swords-dance'],
        opponentExtra: { statStages: { evasion: 2 } },
      }),
    );
    const rainTurn = attack(rainState, 'test-rain-dance', 'test-swords-dance');
    expect(rainTurn.state.field.weather?.kind).toBe('rain');
    const hit = attack(
      rainTurn.state,
      'sandsear-storm',
      'test-swords-dance',
      sequenceRng([1, 1, 50]),
    );
    expect(damageEvents(hit, { side: 'opponent' })).toHaveLength(1);
    expect(eventOf(hit.events, 'move-missed')).toBeUndefined();

    const umbrellaState = start(
      singleBattle({
        playerSpecies: 'test-fast',
        opponentSpecies: 'test-slow',
        playerMoves: ['test-rain-dance', 'sandsear-storm'],
        opponentMoves: ['test-swords-dance'],
        opponentExtra: {
          statStages: { evasion: 2 },
          heldItemId: 'utility-umbrella',
        },
      }),
    );
    const umbrellaRain = attack(
      umbrellaState,
      'test-rain-dance',
      'test-swords-dance',
    );
    const umbrellaMiss = attack(
      umbrellaRain.state,
      'sandsear-storm',
      'test-swords-dance',
      sequenceRng([50]),
    );
    expect(eventOf(umbrellaMiss.events, 'move-missed')).toBeDefined();
  });

  it('Sand Tomb traps the target and deals a residual eighth', () => {
    const state = start(
      singleBattle({
        opponentSpecies: 'test-bulky',
        playerMoves: ['sand-tomb'],
        opponentMoves: ['test-swords-dance'],
      }),
    );
    const targetMaxHp = active(state, 'opponent').maxHp;
    const result = attack(state, 'sand-tomb', 'test-swords-dance');
    const target = active(result.state, 'opponent');
    expect(
      target.volatiles.find((volatile) => volatile.id === 'partially-trapped'),
    ).toMatchObject({ handlerId: 'sand-tomb', traps: true });
    expect(
      damageEvents(result, {
        side: 'opponent',
        source: 'other',
      }).some((event) => event.amount === Math.floor(targetMaxHp / 8)),
    ).toBe(true);
  });

  it('Sand Tomb residual damage uses Binding Band and never traps Ghosts', () => {
    const banded = start(
      singleBattle({
        opponentSpecies: 'test-bulky',
        playerMoves: ['sand-tomb'],
        opponentMoves: ['test-swords-dance'],
        playerExtra: { heldItemId: 'binding-band' },
      }),
    );
    const targetMaxHp = active(banded, 'opponent').maxHp;
    const bandedResult = attack(banded, 'sand-tomb', 'test-swords-dance');
    expect(
      damageEvents(bandedResult, {
        side: 'opponent',
        source: 'other',
      }).some((event) => event.amount === Math.floor(targetMaxHp / 6)),
    ).toBe(true);

    const ghost = start(
      singleBattle({
        opponentSpecies: 'test-ghost',
        playerMoves: ['sand-tomb'],
        opponentMoves: ['test-swords-dance'],
      }),
    );
    const ghostResult = attack(ghost, 'sand-tomb', 'test-swords-dance');
    expect(
      active(ghostResult.state, 'opponent').volatiles.find(
        (volatile) => volatile.id === 'partially-trapped',
      )?.traps,
    ).toBe(false);
  });

  it('Salt Cure hurts for an eighth, or a quarter on Water and Steel', () => {
    for (const [species, divisor] of [
      ['test-bulky', 8],
      ['test-water', 4],
      ['test-steel', 4],
    ] as const) {
      const state = start(
        singleBattle({
          opponentSpecies: species,
          playerMoves: ['salt-cure'],
          opponentMoves: ['test-swords-dance'],
        }),
      );
      const maxHp = active(state, 'opponent').maxHp;
      const result = attack(state, 'salt-cure', 'test-swords-dance');
      expect(
        active(result.state, 'opponent').volatiles.some(
          (volatile) => volatile.id === 'salt-cure',
        ),
      ).toBe(true);
      expect(
        damageEvents(result, {
          side: 'opponent',
          source: 'other',
        }).some((event) => event.amount === Math.floor(maxHp / divisor)),
      ).toBe(true);
    }
  });

  it('Sheer Force suppresses the Salt Cure secondary', () => {
    const state = start(
      singleBattle({
        playerSpecies: 'test-sheer-force',
        playerMoves: ['salt-cure'],
        opponentMoves: ['test-swords-dance'],
        playerExtra: { abilityId: 'sheer-force' },
      }),
    );
    const result = attack(state, 'salt-cure', 'test-swords-dance');
    expect(
      active(result.state, 'opponent').volatiles.some(
        (volatile) => volatile.id === 'salt-cure',
      ),
    ).toBe(false);
  });

  it('Scale Shot hits multiple times and changes the user stats', () => {
    const state = start(
      singleBattle({
        opponentSpecies: 'test-bulky',
        playerMoves: ['scale-shot'],
        opponentMoves: ['test-swords-dance'],
      }),
    );
    const result = attack(state, 'scale-shot', 'test-swords-dance');
    expect(damageEvents(result, { side: 'opponent' })).toHaveLength(2);
    expect(eventOf(result.events, 'multi-hit')?.hits).toBe(2);
    const user = active(result.state, 'player');
    expect(user.statStages.def).toBe(-1);
    expect(user.statStages.spe).toBe(1);
  });

  it('Scale Shot hits five times under Skill Link and does not boost on an immunity', () => {
    const linked = start(
      singleBattle({
        playerSpecies: 'test-skill-link',
        opponentSpecies: 'test-bulky',
        playerMoves: ['scale-shot'],
        opponentMoves: ['test-swords-dance'],
        playerExtra: { abilityId: 'skill-link' },
      }),
    );
    const linkedResult = attack(linked, 'scale-shot', 'test-swords-dance');
    expect(damageEvents(linkedResult, { side: 'opponent' })).toHaveLength(5);
    expect(eventOf(linkedResult.events, 'multi-hit')?.hits).toBe(5);

    const immune = start(
      singleBattle({
        opponentSpecies: 'test-fairy',
        playerMoves: ['scale-shot'],
        opponentMoves: ['test-swords-dance'],
      }),
    );
    const immuneResult = attack(immune, 'scale-shot', 'test-swords-dance');
    expect(eventOf(immuneResult.events, 'move-immune')).toBeDefined();
    expect(active(immuneResult.state, 'player').statStages.def).toBe(0);
    expect(active(immuneResult.state, 'player').statStages.spe).toBe(0);
  });

  it('Scale Shot keeps its two-hit roll without Loaded Dice and rolls four with it', () => {
    const scaleShot = (heldItemId?: string) =>
      attack(
        start(
          singleBattle({
            opponentSpecies: 'test-bulky',
            playerMoves: ['scale-shot'],
            opponentMoves: ['test-swords-dance'],
            ...(heldItemId === undefined
              ? {}
              : { playerExtra: { heldItemId } }),
          }),
        ),
        'scale-shot',
        'test-swords-dance',
      );
    const base = scaleShot();
    expect(damageEvents(base, { side: 'opponent' })).toHaveLength(2);
    expect(eventOf(base.events, 'multi-hit')?.hits).toBe(2);

    const dice = scaleShot('loaded-dice');
    expect(damageEvents(dice, { side: 'opponent' })).toHaveLength(4);
    expect(eventOf(dice.events, 'multi-hit')?.hits).toBe(4);
  });
});

describe('M2 move batch c3 — recharge, two-turn, and self-KO moves', () => {
  it('Roar of Time and Rock Wrecker force a recharge turn', () => {
    for (const moveId of ['roar-of-time', 'rock-wrecker']) {
      const state = start(
        singleBattle({
          playerSpecies: 'test-fast',
          opponentSpecies: 'test-slow',
          playerMoves: [moveId, 'test-tackle'],
          opponentMoves: ['test-swords-dance'],
        }),
      );
      const first = attack(state, moveId, 'test-swords-dance');
      expect(damageEvents(first, { side: 'opponent' })).toHaveLength(1);
      expect(
        active(first.state, 'player').volatiles.some(
          (volatile) => volatile.id === 'mustrecharge',
        ),
      ).toBe(true);

      const ppBefore = active(first.state, 'player').moves.find(
        (slot) => slot.moveId === 'test-tackle',
      )!.pp;
      const second = attack(first.state, 'test-tackle', 'test-swords-dance');
      expect(
        second.events.some(
          (event) =>
            event.kind === 'move-blocked' && event.reason === 'recharge',
        ),
      ).toBe(true);
      expect(damageEvents(second, { side: 'opponent' })).toHaveLength(0);
      expect(
        active(second.state, 'player').moves.find(
          (slot) => slot.moveId === 'test-tackle',
        )!.pp,
      ).toBe(ppBefore);

      const third = attack(second.state, 'test-tackle', 'test-swords-dance');
      expect(damageEvents(third, { side: 'opponent' })).toHaveLength(1);
    }
  });

  it('Self-Destruct damages the target and faints the user even on a miss', () => {
    const state = start(
      singleBattle({
        playerSpecies: 'test-bulky',
        opponentSpecies: 'test-bulky',
        playerMoves: ['self-destruct'],
        opponentMoves: ['test-swords-dance'],
      }),
    );
    const result = attack(state, 'self-destruct', 'test-swords-dance');
    expect(damageEvents(result, { side: 'opponent' })).toHaveLength(1);
    expect(active(result.state, 'player').fainted).toBe(true);
    expect(active(result.state, 'player').hp).toBe(0);
    expect(
      eventsOf(result.events, 'faint').some((event) => event.side === 'player'),
    ).toBe(true);

    const missState = start(
      singleBattle({
        playerSpecies: 'test-fast',
        playerMoves: ['self-destruct'],
        opponentMoves: ['test-swords-dance'],
        opponentExtra: { statStages: { evasion: 6 } },
      }),
    );
    const missed = attack(
      missState,
      'self-destruct',
      'test-swords-dance',
      sequenceRng([50]),
    );
    expect(eventOf(missed.events, 'move-missed')).toBeDefined();
    expect(active(missed.state, 'player').fainted).toBe(true);
    expect(damageEvents(missed, { side: 'opponent' })).toHaveLength(0);
  });

  it('Damp prevents Self-Destruct and its user does not faint', () => {
    const state = start(
      singleBattle({
        playerMoves: ['self-destruct'],
        opponentSpecies: 'test-damp',
        opponentMoves: ['test-swords-dance'],
        opponentExtra: { abilityId: 'damp' },
      }),
    );
    const result = attack(state, 'self-destruct', 'test-swords-dance');
    expect(eventOf(result.events, 'move-failed')).toBeDefined();
    expect(active(result.state, 'player').fainted).toBe(false);
    expect(damageEvents(result, { side: 'opponent' })).toHaveLength(0);
  });

  it('Self-Destruct does not faint when sleep prevents the move', () => {
    const state = start(
      singleBattle({
        playerSpecies: 'test-bulky',
        playerMoves: ['self-destruct'],
        opponentMoves: ['test-swords-dance'],
        playerExtra: { status: 'slp', sleepTurns: 3 },
      }),
    );
    const result = attack(state, 'self-destruct', 'test-swords-dance');
    expect(
      result.events.some(
        (event) => event.kind === 'move-blocked' && event.reason === 'sleep',
      ),
    ).toBe(true);
    expect(active(result.state, 'player').fainted).toBe(false);
  });

  it('Shadow Force charges semi-invulnerably and strikes next turn', () => {
    const state = start(
      singleBattle({
        playerSpecies: 'test-fast',
        opponentSpecies: 'test-water',
        playerMoves: ['shadow-force'],
        opponentMoves: ['test-tackle'],
      }),
    );
    const charge = attack(state, 'shadow-force', 'test-tackle');
    expect(
      active(charge.state, 'player').volatiles.some(
        (volatile) => volatile.id === 'semi-invulnerable',
      ),
    ).toBe(true);
    expect(
      charge.events.some(
        (event) =>
          event.kind === 'move-missed' &&
          event.message.includes('avoided the attack!'),
      ),
    ).toBe(true);
    expect(damageEvents(charge, { side: 'player' })).toHaveLength(0);

    const strike = attack(charge.state, pass, pass);
    expect(
      damageEvents(strike, { side: 'opponent', moveId: 'shadow-force' }),
    ).toHaveLength(1);
    expect(
      active(strike.state, 'player').volatiles.some(
        (volatile) => volatile.id === 'semi-invulnerable',
      ),
    ).toBe(false);
    expect(active(strike.state, 'player').lockedMove).toBeNull();
  });

  it('Shadow Force clears semi-invulnerability when the strike misses', () => {
    const state = start(
      singleBattle({
        playerSpecies: 'test-fast',
        opponentSpecies: 'test-water',
        playerMoves: ['shadow-force'],
        opponentMoves: ['test-swords-dance'],
        opponentExtra: { statStages: { evasion: 6 } },
      }),
    );
    const charge = attack(state, 'shadow-force', 'test-swords-dance');
    const missed = attack(charge.state, pass, pass, sequenceRng([50]));
    expect(eventOf(missed.events, 'move-missed')).toBeDefined();
    expect(
      active(missed.state, 'player').volatiles.some(
        (volatile) => volatile.id === 'semi-invulnerable',
      ),
    ).toBe(false);
    expect(active(missed.state, 'player').lockedMove).toBeNull();
  });

  it('Shadow Force breaks Protect used on the striking turn', () => {
    const state = start(
      singleBattle({
        playerSpecies: 'test-fast',
        opponentSpecies: 'test-water',
        playerMoves: ['shadow-force'],
        opponentMoves: ['test-swords-dance', 'detect'],
      }),
    );
    const charge = attack(state, 'shadow-force', 'test-swords-dance');
    const strike = attack(charge.state, pass, 'detect');
    expect(
      active(strike.state, 'opponent').volatiles.some(
        (volatile) =>
          volatile.id === 'protect' || volatile.id === 'stall',
      ),
    ).toBe(false);
    expect(
      damageEvents(strike, { side: 'opponent', moveId: 'shadow-force' }),
    ).toHaveLength(1);
  });
});

describe('M2 move batch c3 — Shell Trap and Focus Sash interaction', () => {
  it('Shell Trap activates only after a physical hit and then damages the attacker', () => {
    const state = start(
      singleBattle({
        playerSpecies: 'test-bulky',
        playerMoves: ['shell-trap'],
        opponentMoves: ['test-tackle'],
      }),
    );
    const result = attack(state, 'shell-trap', 'test-tackle');
    expect(
      damageEvents(result, { side: 'opponent', moveId: 'shell-trap' }),
    ).toHaveLength(1);
    expect(
      active(result.state, 'player').volatiles.some(
        (volatile) => volatile.id === 'shell-trap',
      ),
    ).toBe(false);
  });

  it('Shell Trap fails when not hit by a physical move', () => {
    for (const opponentMove of ['test-swords-dance', 'test-water-gun']) {
      const state = start(
        singleBattle({
          playerSpecies: 'test-bulky',
          playerMoves: ['shell-trap'],
          opponentMoves: [opponentMove],
        }),
      );
      const result = attack(state, 'shell-trap', opponentMove);
      const failure = eventOf(result.events, 'move-failed');
      expect(failure?.message).toContain("can't use Shell Trap");
      expect(damageEvents(result, { side: 'opponent' })).toHaveLength(0);
    }
  });

  it('Focus Sash keeps a full-HP target alive against Sheer Cold', () => {
    const state = start(
      singleBattle({
        opponentSpecies: 'test-bulky',
        playerMoves: ['sheer-cold'],
        opponentMoves: ['test-swords-dance'],
        opponentExtra: { heldItemId: 'focus-sash' },
      }),
    );
    const result = attack(state, 'sheer-cold', 'test-swords-dance');
    expect(active(result.state, 'opponent').hp).toBe(1);
    expect(active(result.state, 'opponent').fainted).toBe(false);
  });
});
