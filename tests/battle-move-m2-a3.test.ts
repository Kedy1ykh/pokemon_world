import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  BATTLE_HANDLER_IMPLEMENTATIONS,
  createBattle,
  moveRecordSchema,
  resolveTurn,
  type BattleChoice,
  type BattleCombatantInit,
  type BattleContent,
  type BattleEvent,
  type BattleState,
  type Combatant,
  type MoveRecord,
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
  makeMon,
  makeMove,
  makeSide,
} from './support/battle-fixtures';

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
);
const CANONICAL_MOVES: readonly MoveRecord[] = Object.values(
  (
    JSON.parse(
      readFileSync(
        path.join(repoRoot, 'content/pokemon/canonical/moves.json'),
        'utf8',
      ),
    ) as { records: Record<string, unknown> }
  ).records,
).map((raw) => moveRecordSchema.parse(raw));

const ABILITY_RECORDS = [
  makeAbility('comatose'),
  makeAbility('sheer-force', 'Sheer Force', 'sheer-force'),
];

const CUSTOM_MONS = [
  makeMon({ id: 'test-comatose', types: ['normal'], abilityId: 'comatose' }),
  makeMon({ id: 'test-sheer', types: ['normal'], abilityId: 'sheer-force' }),
];

const CUSTOM_MOVES = [
  makeMove({
    id: 'test-electric-100',
    type: 'electric',
    category: 'special',
    basePower: 100,
  }),
];

const CONTENT: BattleContent = buildBattleContent({
  moves: [...STANDARD_MOVES, ...CANONICAL_MOVES, ...CUSTOM_MOVES],
  abilities: [...STANDARD_ABILITIES, ...ABILITY_RECORDS],
  species: [...STANDARD_SPECIES, ...CUSTOM_MONS.map((mon) => mon.species)],
  forms: [...STANDARD_FORMS, ...CUSTOM_MONS.flatMap((mon) => mon.forms)],
  handlers: BATTLE_HANDLER_IMPLEMENTATIONS,
});

function move(moveId: string): BattleChoice {
  return { type: 'move', moveId };
}

const pass: BattleChoice = { type: 'none' };

function combatant(
  instanceId: string,
  speciesId: string,
  moves: readonly string[],
  extra: Partial<BattleCombatantInit> = {},
): BattleCombatantInit {
  return makeCombatant({
    instanceId,
    speciesId,
    moves: moves.map((moveId) => ({ moveId })),
    ...extra,
  });
}

function startBattle(
  playerParty: readonly BattleCombatantInit[],
  opponentParty: readonly BattleCombatantInit[],
): BattleState {
  return createBattle(
    makeBattleInit({
      player: makeSide(playerParty),
      opponent: makeSide(opponentParty),
    }),
    CONTENT,
    constantRng(1),
  ).state;
}

type TurnResult = ReturnType<typeof resolveTurn>;

function takeTurn(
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

function activeOf(state: BattleState, side: 'player' | 'opponent'): Combatant {
  const sideState = state[side];
  return sideState.party[sideState.activeIndex]!;
}

function eventsOf<K extends BattleEvent['kind']>(
  result: TurnResult,
  kind: K,
): Extract<BattleEvent, { kind: K }>[] {
  return result.events.filter(
    (event): event is Extract<BattleEvent, { kind: K }> => event.kind === kind,
  );
}

function damageEvents(
  result: TurnResult,
  side: 'player' | 'opponent',
  options: { moveId?: string; source?: string } = {},
): Extract<BattleEvent, { kind: 'damage' }>[] {
  return result.events.filter(
    (event): event is Extract<BattleEvent, { kind: 'damage' }> =>
      event.kind === 'damage' &&
      event.side === side &&
      (options.moveId === undefined || event.moveId === options.moveId) &&
      (options.source === undefined || event.source === options.source),
  );
}

function damageAmount(
  result: TurnResult,
  moveId: string,
  side: 'player' | 'opponent' = 'opponent',
): number {
  return (
    damageEvents(result, side, { moveId }).reduce(
      (sum, event) => sum + event.amount,
      0,
    )
  );
}

function messages(result: TurnResult): string[] {
  return result.events.flatMap((event) =>
    'message' in event && typeof event.message === 'string'
      ? [event.message]
      : [],
  );
}

describe('batch move-a3 — multi-hit, self-debuff, and HP-scaling moves', () => {
  it('double-iron-bash hits twice and its flinch secondary is suppressed by Sheer Force', () => {
    const state = startBattle(
      [combatant('player-1', 'test-normal', ['double-iron-bash'])],
      [combatant('opponent-1', 'test-bulky', ['test-tackle'])],
    );
    const hit = takeTurn(
      state,
      'double-iron-bash',
      'test-tackle',
      constantRng(1),
    );
    expect(
      damageEvents(hit, 'opponent', { moveId: 'double-iron-bash' }),
    ).toHaveLength(2);
    expect(eventsOf(hit, 'multi-hit')[0]?.hits).toBe(2);
    expect(
      eventsOf(hit, 'move-blocked').some((event) => event.reason === 'flinch'),
    ).toBe(true);
    expect(
      damageEvents(hit, 'player', { moveId: 'test-tackle' }),
    ).toHaveLength(0);

    const sheer = startBattle(
      [
        combatant('player-1', 'test-sheer', ['double-iron-bash'], {
          abilityId: 'sheer-force',
        }),
      ],
      [combatant('opponent-1', 'test-slow', ['test-tackle'])],
    );
    const sheerHit = takeTurn(
      sheer,
      'double-iron-bash',
      'test-tackle',
      constantRng(1),
    );
    expect(
      damageEvents(sheerHit, 'opponent', { moveId: 'double-iron-bash' }),
    ).toHaveLength(2);
    expect(
      eventsOf(sheerHit, 'move-blocked').some(
        (event) => event.reason === 'flinch',
      ),
    ).toBe(false);
    expect(
      damageEvents(sheerHit, 'player', { moveId: 'test-tackle' }),
    ).toHaveLength(1);

    const substituted = startBattle(
      [combatant('player-1', 'test-normal', ['double-iron-bash'])],
      [combatant('opponent-1', 'test-slow', ['test-tackle'])],
    );
    activeOf(substituted, 'opponent').volatiles.push({
      id: 'substitute',
      data: 5,
    });
    const throughSub = takeTurn(
      substituted,
      'double-iron-bash',
      'test-tackle',
      constantRng(1),
    );
    expect(
      activeOf(throughSub.state, 'opponent').volatiles.some(
        (volatile) => volatile.id === 'substitute',
      ),
    ).toBe(false);
    expect(
      eventsOf(throughSub, 'move-blocked').some(
        (event) => event.reason === 'flinch',
      ),
    ).toBe(true);
    expect(
      damageEvents(throughSub, 'player', { moveId: 'test-tackle' }),
    ).toHaveLength(0);
  });

  it('double-shock removes the user Electric type and fails without it', () => {
    const state = startBattle(
      [
        combatant('player-1', 'test-electric', ['double-shock', 'test-tackle']),
        combatant('player-2', 'test-normal', ['test-tackle']),
      ],
      [combatant('opponent-1', 'test-bulky', ['test-tackle'])],
    );
    const hit = takeTurn(state, 'double-shock', pass, constantRng(1));
    expect(
      damageEvents(hit, 'opponent', { moveId: 'double-shock' }),
    ).toHaveLength(1);
    const user = activeOf(hit.state, 'player');
    expect(user.types).not.toContain('electric');
    expect(
      user.volatiles.some((volatile) => volatile.id === 'double-shock'),
    ).toBe(true);

    const switched = takeTurn(
      hit.state,
      { type: 'switch', partyIndex: 1 },
      pass,
      constantRng(1),
    );
    expect(switched.state.player.party[0]!.types).toContain('electric');
    expect(activeOf(switched.state, 'player').instanceId).toBe('player-2');

    const normal = startBattle(
      [combatant('player-1', 'test-normal', ['double-shock'])],
      [combatant('opponent-1', 'test-water', ['test-tackle'])],
    );
    const failed = takeTurn(normal, 'double-shock', pass, constantRng(1));
    expect(
      eventsOf(failed, 'move-failed').some(
        (event) => event.moveId === 'double-shock',
      ),
    ).toBe(true);
    expect(
      damageEvents(failed, 'opponent', { moveId: 'double-shock' }),
    ).toHaveLength(0);
  });

  it('dragon-darts hits twice and stops when the target faints', () => {
    const state = startBattle(
      [combatant('player-1', 'test-normal', ['dragon-darts'])],
      [combatant('opponent-1', 'test-bulky', ['test-tackle'])],
    );
    const hit = takeTurn(state, 'dragon-darts', pass, constantRng(1));
    expect(
      damageEvents(hit, 'opponent', { moveId: 'dragon-darts' }),
    ).toHaveLength(2);
    expect(eventsOf(hit, 'multi-hit')[0]?.hits).toBe(2);

    const fragile = startBattle(
      [combatant('player-1', 'test-normal', ['dragon-darts'])],
      [
        combatant('opponent-1', 'test-frail', ['test-tackle'], {
          currentHp: 10,
        }),
      ],
    );
    const ko = takeTurn(fragile, 'dragon-darts', pass, constantRng(1));
    expect(
      damageEvents(ko, 'opponent', { moveId: 'dragon-darts' }),
    ).toHaveLength(1);
    expect(activeOf(ko.state, 'opponent').fainted).toBe(true);
  });

  it('draco-meteor drops the user Special Attack by two after damage', () => {
    const state = startBattle(
      [combatant('player-1', 'test-normal', ['draco-meteor'])],
      [combatant('opponent-1', 'test-bulky', ['test-tackle'])],
    );
    const hit = takeTurn(state, 'draco-meteor', pass, constantRng(1));
    expect(
      damageEvents(hit, 'opponent', { moveId: 'draco-meteor' }),
    ).toHaveLength(1);
    expect(activeOf(hit.state, 'player').statStages.spa).toBe(-2);
  });

  it('dragon-ascent drops the user Defense and Special Defense by one', () => {
    const state = startBattle(
      [combatant('player-1', 'test-normal', ['dragon-ascent'])],
      [combatant('opponent-1', 'test-bulky', ['test-tackle'])],
    );
    const hit = takeTurn(state, 'dragon-ascent', pass, constantRng(1));
    expect(
      damageEvents(hit, 'opponent', { moveId: 'dragon-ascent' }),
    ).toHaveLength(1);
    expect(activeOf(hit.state, 'player').statStages.def).toBe(-1);
    expect(activeOf(hit.state, 'player').statStages.spd).toBe(-1);
  });

  it('dragon-energy and eruption scale with the user remaining HP', () => {
    for (const [moveId, species] of [
      ['dragon-energy', 'test-strong'],
      ['eruption', 'test-strong'],
    ] as const) {
      const fullState = startBattle(
        [combatant('player-1', species, [moveId])],
        [combatant('opponent-1', 'test-bulky', ['test-tackle'])],
      );
      const full = takeTurn(fullState, moveId, pass, constantRng(1));
      const fullDamage = damageAmount(full, moveId);

      const halfState = startBattle(
        [combatant('player-1', species, [moveId])],
        [combatant('opponent-1', 'test-bulky', ['test-tackle'])],
      );
      const halfUser = activeOf(halfState, 'player');
      halfUser.hp = Math.max(1, Math.floor(halfUser.maxHp / 2));
      const half = takeTurn(halfState, moveId, pass, constantRng(1));
      const halfDamage = damageAmount(half, moveId);
      expect(fullDamage).toBeGreaterThan(halfDamage * 1.5);
    }
  });

  it('dream-eater only hits a sleeping or Comatose target and drains half the damage', () => {
    const awake = startBattle(
      [
        combatant('player-1', 'test-normal', ['dream-eater'], {
          currentHp: 60,
        }),
      ],
      [combatant('opponent-1', 'test-normal', ['test-tackle'])],
    );
    const wakeResult = takeTurn(awake, 'dream-eater', pass, constantRng(1));
    expect(
      eventsOf(wakeResult, 'move-immune').some(
        (event) => event.moveId === 'dream-eater',
      ),
    ).toBe(true);
    expect(
      damageEvents(wakeResult, 'opponent', { moveId: 'dream-eater' }),
    ).toHaveLength(0);
    expect(activeOf(wakeResult.state, 'player').hp).toBe(60);

    const asleep = startBattle(
      [
        combatant('player-1', 'test-normal', ['dream-eater'], {
          currentHp: 60,
        }),
      ],
      [
        combatant('opponent-1', 'test-normal', ['test-tackle'], {
          status: 'slp',
          sleepTurns: 3,
        }),
      ],
    );
    const sleepResult = takeTurn(asleep, 'dream-eater', pass, constantRng(1));
    const drained = damageAmount(sleepResult, 'dream-eater');
    expect(drained).toBeGreaterThan(0);
    expect(activeOf(sleepResult.state, 'player').hp).toBe(
      60 + Math.floor(drained / 2),
    );

    const comatose = startBattle(
      [
        combatant('player-1', 'test-normal', ['dream-eater'], {
          currentHp: 60,
        }),
      ],
      [
        combatant('opponent-1', 'test-comatose', ['test-tackle'], {
          abilityId: 'comatose',
        }),
      ],
    );
    const comatoseResult = takeTurn(
      comatose,
      'dream-eater',
      pass,
      constantRng(1),
    );
    expect(damageAmount(comatoseResult, 'dream-eater')).toBeGreaterThan(0);
  });
});

describe('batch move-a3 — secondary effects, accuracy, and PP', () => {
  it('dynamic-punch confuses on a hit and does nothing on a miss', () => {
    const state = startBattle(
      [combatant('player-1', 'test-fast', ['dynamic-punch'])],
      [combatant('opponent-1', 'test-bulky', ['test-tackle'])],
    );
    const hit = takeTurn(state, 'dynamic-punch', pass, constantRng(1));
    expect(
      damageEvents(hit, 'opponent', { moveId: 'dynamic-punch' }),
    ).toHaveLength(1);
    expect(
      activeOf(hit.state, 'opponent').volatiles.some(
        (volatile) => volatile.id === 'confusion',
      ),
    ).toBe(true);

    const missedState = startBattle(
      [combatant('player-1', 'test-fast', ['dynamic-punch'])],
      [combatant('opponent-1', 'test-bulky', ['test-tackle'])],
    );
    const missed = takeTurn(
      missedState,
      'dynamic-punch',
      pass,
      constantRng(99),
    );
    expect(eventsOf(missed, 'move-missed').some((event) => event.moveId === 'dynamic-punch')).toBe(true);
    expect(
      activeOf(missed.state, 'opponent').volatiles.some(
        (volatile) => volatile.id === 'confusion',
      ),
    ).toBe(false);
  });

  it('eerie-spell deducts three PP from the target last move only when it has moved', () => {
    const state = startBattle(
      [combatant('player-1', 'test-slow', ['eerie-spell'])],
      [combatant('opponent-1', 'test-fast', ['splash'])],
    );
    const before =
      activeOf(state, 'opponent').moves.find((slot) => slot.moveId === 'splash')
        ?.pp ?? 0;
    const hit = takeTurn(state, 'eerie-spell', 'splash', constantRng(1));
    const after = activeOf(hit.state, 'opponent').moves.find(
      (slot) => slot.moveId === 'splash',
    )?.pp;
    // Splash spends its own PP before Eerie Spell deducts three more.
    expect(after).toBe(before - 4);
    expect(
      eventsOf(hit, 'pp-spent').some(
        (event) => event.side === 'opponent' && event.moveId === 'splash',
      ),
    ).toBe(true);

    const fresh = startBattle(
      [combatant('player-1', 'test-fast', ['eerie-spell'])],
      [combatant('opponent-1', 'test-slow', ['splash'])],
    );
    const freshBefore =
      activeOf(fresh, 'opponent').moves.find((slot) => slot.moveId === 'splash')
        ?.pp ?? 0;
    const noLastMove = takeTurn(fresh, 'eerie-spell', 'splash', constantRng(1));
    const freshAfter = activeOf(noLastMove.state, 'opponent').moves.find(
      (slot) => slot.moveId === 'splash',
    )?.pp;
    expect(freshAfter).toBe(freshBefore - 1);
  });

  it('fell-stinger raises Attack by three only when the target faints', () => {
    const koState = startBattle(
      [combatant('player-1', 'test-strong', ['fell-stinger'])],
      [
        combatant('opponent-1', 'test-frail', ['test-tackle'], {
          currentHp: 30,
        }),
      ],
    );
    const ko = takeTurn(koState, 'fell-stinger', pass, constantRng(1));
    expect(activeOf(ko.state, 'opponent').fainted).toBe(true);
    expect(activeOf(ko.state, 'player').statStages.atk).toBe(3);

    const surviveState = startBattle(
      [combatant('player-1', 'test-strong', ['fell-stinger'])],
      [combatant('opponent-1', 'test-bulky', ['test-tackle'])],
    );
    const survived = takeTurn(
      surviveState,
      'fell-stinger',
      pass,
      constantRng(1),
    );
    expect(activeOf(survived.state, 'opponent').fainted).toBe(false);
    expect(activeOf(survived.state, 'player').statStages.atk).toBe(0);
  });

  it('fickle-beam doubles its power on a 30% roll', () => {
    const doubledState = startBattle(
      [combatant('player-1', 'test-normal', ['fickle-beam'])],
      [combatant('opponent-1', 'test-bulky', ['test-tackle'])],
    );
    const doubled = takeTurn(
      doubledState,
      'fickle-beam',
      pass,
      constantRng(1),
    );
    const normalState = startBattle(
      [combatant('player-1', 'test-normal', ['fickle-beam'])],
      [combatant('opponent-1', 'test-bulky', ['test-tackle'])],
    );
    const normal = takeTurn(normalState, 'fickle-beam', pass, constantRng(3));
    expect(damageAmount(doubled, 'fickle-beam')).toBeGreaterThan(
      damageAmount(normal, 'fickle-beam') * 1.6,
    );
  });
});

describe('batch move-a3 — status, terrain, type, and HP manipulation', () => {
  it('electrify makes the target next move Electric for the turn', () => {
    const state = startBattle(
      [combatant('player-1', 'test-water', ['electrify'])],
      [combatant('opponent-1', 'test-slow', ['test-tackle'])],
    );
    const hit = takeTurn(state, 'electrify', 'test-tackle', constantRng(1));
    expect(
      eventsOf(hit, 'effectiveness').some(
        (event) =>
          event.moveId === 'test-tackle' &&
          event.effectiveness === 'super-effective',
      ),
    ).toBe(true);

    const turnOne = startBattle(
      [combatant('player-1', 'test-slow', ['electrify'])],
      [combatant('opponent-1', 'test-fast', ['test-tackle'])],
    );
    const firstTurn = takeTurn(
      turnOne,
      'electrify',
      'test-tackle',
      constantRng(1),
    );
    expect(
      eventsOf(firstTurn, 'move-failed').some(
        (event) => event.moveId === 'electrify',
      ),
    ).toBe(false);
    expect(
      messages(firstTurn).some((message) =>
        message.endsWith(' is electrified!'),
      ),
    ).toBe(true);

    const acted = startBattle(
      [combatant('player-1', 'test-slow', ['electrify'])],
      [combatant('opponent-1', 'test-fast', ['test-tackle'])],
    );
    const advanced = takeTurn(acted, pass, pass, constantRng(1));
    const failed = takeTurn(
      advanced.state,
      'electrify',
      'test-tackle',
      constantRng(1),
    );
    expect(
      eventsOf(failed, 'move-failed').some(
        (event) => event.moveId === 'electrify',
      ),
    ).toBe(true);

    const idle = startBattle(
      [combatant('player-1', 'test-fast', ['electrify'])],
      [combatant('opponent-1', 'test-slow', ['test-tackle'])],
    );
    const idleAdvanced = takeTurn(idle, pass, pass, constantRng(1));
    const noTargetMove = takeTurn(
      idleAdvanced.state,
      'electrify',
      pass,
      constantRng(1),
    );
    expect(
      eventsOf(noTargetMove, 'move-failed').some(
        (event) => event.moveId === 'electrify',
      ),
    ).toBe(true);
  });

  it('electro-drift deals extra damage only when it is super effective', () => {
    const boostedState = startBattle(
      [combatant('player-1', 'test-normal', ['electro-drift'])],
      [combatant('opponent-1', 'test-water', ['test-tackle'])],
    );
    const boosted = takeTurn(
      boostedState,
      'electro-drift',
      pass,
      constantRng(1),
    );
    const plainSuperState = startBattle(
      [combatant('player-1', 'test-normal', ['test-electric-100'])],
      [combatant('opponent-1', 'test-water', ['test-tackle'])],
    );
    const plainSuper = takeTurn(
      plainSuperState,
      'test-electric-100',
      pass,
      constantRng(1),
    );
    const boostedDamage = damageAmount(boosted, 'electro-drift');
    const plainSuperDamage = damageAmount(plainSuper, 'test-electric-100');
    expect(boostedDamage).toBeGreaterThan(plainSuperDamage * 1.25);
    expect(boostedDamage).toBeLessThan(plainSuperDamage * 1.45);

    const neutralState = startBattle(
      [combatant('player-1', 'test-normal', ['electro-drift'])],
      [combatant('opponent-1', 'test-bulky', ['test-tackle'])],
    );
    const neutral = takeTurn(
      neutralState,
      'electro-drift',
      pass,
      constantRng(1),
    );
    const plainNeutralState = startBattle(
      [combatant('player-1', 'test-normal', ['test-electric-100'])],
      [combatant('opponent-1', 'test-bulky', ['test-tackle'])],
    );
    const plainNeutral = takeTurn(
      plainNeutralState,
      'test-electric-100',
      pass,
      constantRng(1),
    );
    expect(damageAmount(neutral, 'electro-drift')).toBe(
      damageAmount(plainNeutral, 'test-electric-100'),
    );
  });

  it('expanding-force is boosted only for a grounded user in Psychic Terrain', () => {
    const baseState = startBattle(
      [combatant('player-1', 'test-normal', ['expanding-force'])],
      [combatant('opponent-1', 'test-bulky', ['test-tackle'])],
    );
    const base = takeTurn(baseState, 'expanding-force', pass, constantRng(1));
    const baseDamage = damageAmount(base, 'expanding-force');

    const boostedState = startBattle(
      [combatant('player-1', 'test-normal', ['expanding-force'])],
      [combatant('opponent-1', 'test-bulky', ['test-tackle'])],
    );
    boostedState.field.terrain = { kind: 'psychic', turnsRemaining: 5 };
    const boosted = takeTurn(
      boostedState,
      'expanding-force',
      pass,
      constantRng(1),
    );
    expect(damageAmount(boosted, 'expanding-force')).toBeGreaterThan(
      baseDamage * 1.3,
    );

    const flyingState = startBattle(
      [combatant('player-1', 'test-flying', ['expanding-force'])],
      [combatant('opponent-1', 'test-bulky', ['test-tackle'])],
    );
    flyingState.field.terrain = { kind: 'psychic', turnsRemaining: 5 };
    const flying = takeTurn(
      flyingState,
      'expanding-force',
      pass,
      constantRng(1),
    );
    expect(damageAmount(flying, 'expanding-force')).toBe(baseDamage);
  });

  it('facade ignores burn while doubling, fillet-away spends HP for boosts, and fire-pledge is standalone',
    () => {
      const facadeHealthy = startBattle(
        [combatant('player-1', 'test-normal', ['facade'])],
        [combatant('opponent-1', 'test-bulky', ['test-tackle'])],
      );
      const healthy = takeTurn(
        facadeHealthy,
        'facade',
        pass,
        constantRng(1),
      );
      const healthyDamage = damageAmount(healthy, 'facade');
      const facadeBurned = startBattle(
        [
          combatant('player-1', 'test-normal', ['facade'], {
            status: 'brn',
          }),
        ],
        [combatant('opponent-1', 'test-bulky', ['test-tackle'])],
      );
      const burned = takeTurn(
        facadeBurned,
        'facade',
        pass,
        constantRng(1),
      );
      expect(damageAmount(burned, 'facade')).toBeGreaterThan(
        healthyDamage * 1.5,
      );

      const fillet = startBattle(
        [combatant('player-1', 'test-normal', ['fillet-away'])],
        [combatant('opponent-1', 'test-normal', ['test-tackle'])],
      );
      const before = activeOf(fillet, 'player');
      const boosted = takeTurn(fillet, 'fillet-away', pass, constantRng(1));
      const after = activeOf(boosted.state, 'player');
      expect(after.statStages.atk).toBe(2);
      expect(after.statStages.spa).toBe(2);
      expect(after.statStages.spe).toBe(2);
      expect(after.hp).toBe(after.maxHp - Math.floor(before.maxHp / 2));

      const halfHp = startBattle(
        [combatant('player-1', 'test-normal', ['fillet-away'])],
        [combatant('opponent-1', 'test-normal', ['test-tackle'])],
      );
      const halfUser = activeOf(halfHp, 'player');
      halfUser.hp = Math.floor(halfUser.maxHp / 2);
      const rejected = takeTurn(halfHp, 'fillet-away', pass, constantRng(1));
      expect(
        eventsOf(rejected, 'move-failed').some(
          (event) => event.moveId === 'fillet-away',
        ),
      ).toBe(true);
      expect(activeOf(rejected.state, 'player').statStages.atk).toBe(0);

      const maxed = startBattle(
        [
          combatant('player-1', 'test-normal', ['fillet-away'], {
            statStages: { atk: 6, spa: 6, spe: 6 },
          }),
        ],
        [combatant('opponent-1', 'test-normal', ['test-tackle'])],
      );
      const capped = takeTurn(maxed, 'fillet-away', pass, constantRng(1));
      expect(
        eventsOf(capped, 'move-failed').some(
          (event) => event.moveId === 'fillet-away',
        ),
      ).toBe(true);
      expect(activeOf(capped.state, 'player').hp).toBe(
        activeOf(capped.state, 'player').maxHp,
      );

      const pledge = startBattle(
        [combatant('player-1', 'test-normal', ['fire-pledge'])],
        [combatant('opponent-1', 'test-bulky', ['test-tackle'])],
      );
      const pledged = takeTurn(pledge, 'fire-pledge', pass, constantRng(1));
      expect(
        damageEvents(pledged, 'opponent', { moveId: 'fire-pledge' }),
      ).toHaveLength(1);
      expect(
        pledged.state.player.effects.some((effect) => effect.id === 'fire-pledge'),
      ).toBe(false);
    });
});

describe('batch move-a3 — protection, self-KO, trapping, and field effects', () => {
  it('electro-shot charges, boosts Special Attack, and fires immediately in rain', () => {
    const chargedState = startBattle(
      [combatant('player-1', 'test-normal', ['electro-shot'])],
      [combatant('opponent-1', 'test-bulky', ['test-tackle'])],
    );
    const charged = takeTurn(
      chargedState,
      'electro-shot',
      pass,
      constantRng(1),
    );
    expect(
      damageEvents(charged, 'opponent', { moveId: 'electro-shot' }),
    ).toHaveLength(0);
    const chargingUser = activeOf(charged.state, 'player');
    expect(chargingUser.statStages.spa).toBe(1);
    expect(chargingUser.lockedMove?.moveId).toBe('electro-shot');

    const fired = takeTurn(charged.state, 'electro-shot', pass, constantRng(1));
    expect(
      damageEvents(fired, 'opponent', { moveId: 'electro-shot' }),
    ).toHaveLength(1);
    expect(activeOf(fired.state, 'player').statStages.spa).toBe(1);
    expect(activeOf(fired.state, 'player').lockedMove).toBeNull();

    const rainState = startBattle(
      [combatant('player-1', 'test-normal', ['electro-shot'])],
      [combatant('opponent-1', 'test-bulky', ['test-tackle'])],
    );
    rainState.field.weather = { kind: 'rain', turnsRemaining: 5 };
    const rainy = takeTurn(rainState, 'electro-shot', pass, constantRng(1));
    expect(
      damageEvents(rainy, 'opponent', { moveId: 'electro-shot' }),
    ).toHaveLength(1);
    expect(activeOf(rainy.state, 'player').statStages.spa).toBe(1);
    expect(activeOf(rainy.state, 'player').lockedMove).toBeNull();

    const immuneState = startBattle(
      [combatant('player-1', 'test-normal', ['electro-shot'])],
      [combatant('opponent-1', 'test-ground', ['test-tackle'])],
    );
    immuneState.field.weather = { kind: 'rain', turnsRemaining: 5 };
    const immune = takeTurn(immuneState, 'electro-shot', pass, constantRng(1));
    expect(
      damageEvents(immune, 'opponent', { moveId: 'electro-shot' }),
    ).toHaveLength(0);
    expect(activeOf(immune.state, 'player').statStages.spa).toBe(1);
  });

  it('electro-shot damage is boosted by Sheer Force', () => {
    const normalState = startBattle(
      [combatant('player-1', 'test-normal', ['electro-shot'])],
      [combatant('opponent-1', 'test-slow', ['test-tackle'])],
    );
    const normalCharge = takeTurn(
      normalState,
      'electro-shot',
      pass,
      constantRng(1),
    );
    const normalStrike = takeTurn(
      normalCharge.state,
      'electro-shot',
      pass,
      constantRng(1),
    );
    const sheerState = startBattle(
      [
        combatant('player-1', 'test-sheer', ['electro-shot'], {
          abilityId: 'sheer-force',
        }),
      ],
      [combatant('opponent-1', 'test-slow', ['test-tackle'])],
    );
    const sheerCharge = takeTurn(
      sheerState,
      'electro-shot',
      pass,
      constantRng(1),
    );
    const sheerStrike = takeTurn(
      sheerCharge.state,
      'electro-shot',
      pass,
      constantRng(1),
    );
    expect(damageAmount(sheerStrike, 'electro-shot')).toBeGreaterThan(
      damageAmount(normalStrike, 'electro-shot') * 1.2,
    );
  });

  it('endure survives a fatal hit for the turn, then expires, and shares the stall counter', () => {
    const state = startBattle(
      [
        combatant('player-1', 'test-frail', ['endure'], {
          currentHp: 20,
        }),
      ],
      [combatant('opponent-1', 'test-strong', ['test-tackle'])],
    );
    const endured = takeTurn(
      state,
      'endure',
      'test-tackle',
      constantRng(1),
    );
    expect(activeOf(endured.state, 'player').fainted).toBe(false);
    expect(activeOf(endured.state, 'player').hp).toBe(1);
    expect(eventsOf(endured, 'faint')).toHaveLength(0);

    const exposed = takeTurn(
      endured.state,
      pass,
      'test-tackle',
      constantRng(1),
    );
    expect(activeOf(exposed.state, 'player').fainted).toBe(true);

    const stalled = startBattle(
      [combatant('player-1', 'test-bulky', ['endure'])],
      [combatant('opponent-1', 'test-normal', ['test-tackle'])],
    );
    const first = takeTurn(stalled, 'endure', pass, constantRng(1));
    const second = takeTurn(first.state, 'endure', pass, constantRng(1));
    expect(
      eventsOf(second, 'move-failed').some(
        (event) => event.moveId === 'endure',
      ),
    ).toBe(true);
    expect(
      activeOf(second.state, 'player').volatiles.some(
        (volatile) => volatile.id === 'endure',
      ),
    ).toBe(false);
  });

  it('explosion faints its user even when the attack is immune', () => {
    const state = startBattle(
      [combatant('player-1', 'test-normal', ['explosion'])],
      [combatant('opponent-1', 'test-bulky', ['test-tackle'])],
    );
    const hit = takeTurn(state, 'explosion', pass, constantRng(1));
    expect(
      damageEvents(hit, 'opponent', { moveId: 'explosion' }),
    ).toHaveLength(1);
    expect(activeOf(hit.state, 'player').fainted).toBe(true);

    const ghost = startBattle(
      [combatant('player-1', 'test-normal', ['explosion'])],
      [combatant('opponent-1', 'test-ghost', ['test-tackle'])],
    );
    const immune = takeTurn(ghost, 'explosion', pass, constantRng(1));
    expect(
      eventsOf(immune, 'move-immune').some(
        (event) => event.moveId === 'explosion',
      ),
    ).toBe(true);
    expect(
      damageEvents(immune, 'opponent', { moveId: 'explosion' }),
    ).toHaveLength(0);
    expect(activeOf(immune.state, 'player').fainted).toBe(true);
  });

  it('explosion still uses the user burn and stat stages while fainting', () => {
    const boostedState = startBattle(
      [
        combatant('player-1', 'test-normal', ['explosion'], {
          statStages: { atk: 2 },
        }),
      ],
      [combatant('opponent-1', 'test-bulky', ['test-tackle'])],
    );
    const boosted = takeTurn(boostedState, 'explosion', pass, constantRng(1));
    const neutralState = startBattle(
      [combatant('player-1', 'test-normal', ['explosion'])],
      [combatant('opponent-1', 'test-bulky', ['test-tackle'])],
    );
    const neutral = takeTurn(neutralState, 'explosion', pass, constantRng(1));
    expect(damageAmount(boosted, 'explosion')).toBeGreaterThan(
      damageAmount(neutral, 'explosion') * 1.5,
    );

    const burnedState = startBattle(
      [
        combatant('player-1', 'test-normal', ['explosion'], {
          status: 'brn',
        }),
      ],
      [combatant('opponent-1', 'test-bulky', ['test-tackle'])],
    );
    const burned = takeTurn(burnedState, 'explosion', pass, constantRng(1));
    expect(damageAmount(burned, 'explosion')).toBeLessThan(
      damageAmount(neutral, 'explosion') * 0.7,
    );
  });

  it('final-gambit deals the user current HP and faints the user only when it hits', () => {
    const state = startBattle(
      [
        combatant('player-1', 'test-normal', ['final-gambit'], {
          currentHp: 60,
        }),
      ],
      [combatant('opponent-1', 'test-bulky', ['test-tackle'])],
    );
    const targetBefore = activeOf(state, 'opponent').hp;
    const hit = takeTurn(state, 'final-gambit', pass, constantRng(1));
    expect(activeOf(hit.state, 'opponent').hp).toBe(targetBefore - 60);
    expect(activeOf(hit.state, 'player').fainted).toBe(true);

    const doubleKo = startBattle(
      [
        combatant('player-1', 'test-normal', ['final-gambit'], {
          currentHp: 60,
        }),
      ],
      [
        combatant('opponent-1', 'test-frail', ['test-tackle'], {
          currentHp: 30,
        }),
      ],
    );
    const both = takeTurn(doubleKo, 'final-gambit', pass, constantRng(1));
    expect(activeOf(both.state, 'opponent').fainted).toBe(true);
    expect(activeOf(both.state, 'player').fainted).toBe(true);

    const ghost = startBattle(
      [
        combatant('player-1', 'test-normal', ['final-gambit'], {
          currentHp: 60,
        }),
      ],
      [combatant('opponent-1', 'test-ghost', ['test-tackle'])],
    );
    const immune = takeTurn(ghost, 'final-gambit', pass, constantRng(1));
    expect(
      eventsOf(immune, 'move-immune').some(
        (event) => event.moveId === 'final-gambit',
      ),
    ).toBe(true);
    expect(activeOf(immune.state, 'player').fainted).toBe(false);
    expect(activeOf(immune.state, 'player').hp).toBe(60);
  });

  it('false-swipe leaves a would-be KO at 1 HP without leaking a volatile', () => {
    const state = startBattle(
      [combatant('player-1', 'test-normal', ['false-swipe'])],
      [
        combatant('opponent-1', 'test-bulky', ['test-tackle'], {
          currentHp: 10,
        }),
      ],
    );
    const hit = takeTurn(state, 'false-swipe', pass, constantRng(1));
    expect(activeOf(hit.state, 'opponent').hp).toBe(1);
    expect(activeOf(hit.state, 'opponent').fainted).toBe(false);
    expect(
      damageEvents(hit, 'opponent', { moveId: 'false-swipe' })[0]?.amount,
    ).toBe(9);
    expect(
      activeOf(hit.state, 'opponent').volatiles.some(
        (volatile) => volatile.id === 'false-swipe',
      ),
    ).toBe(false);

    const oneHp = startBattle(
      [combatant('player-1', 'test-normal', ['false-swipe'])],
      [
        combatant('opponent-1', 'test-bulky', ['test-tackle'], {
          currentHp: 1,
        }),
      ],
    );
    const atOne = takeTurn(oneHp, 'false-swipe', pass, constantRng(1));
    expect(activeOf(atOne.state, 'opponent').hp).toBe(1);
    expect(
      damageEvents(atOne, 'opponent', { moveId: 'false-swipe' }),
    ).toHaveLength(0);

    const healthy = startBattle(
      [combatant('player-1', 'test-normal', ['false-swipe'])],
      [combatant('opponent-1', 'test-bulky', ['test-tackle'])],
    );
    const full = takeTurn(healthy, 'false-swipe', pass, constantRng(1));
    expect(damageAmount(full, 'false-swipe')).toBeGreaterThan(1);
    expect(activeOf(full.state, 'opponent').hp).toBe(
      activeOf(healthy, 'opponent').hp - damageAmount(full, 'false-swipe'),
    );
  });

  it('fairy-lock traps both actives for two turns and does not trap Ghost types', () => {
    const state = startBattle(
      [
        combatant('player-1', 'test-fast', ['fairy-lock', 'test-tackle']),
        combatant('player-2', 'test-normal', ['test-tackle']),
      ],
      [combatant('opponent-1', 'test-normal', ['test-tackle'])],
    );
    const cast = takeTurn(state, 'fairy-lock', pass, constantRng(1));
    expect(
      cast.state.field.fieldEffects.some(
        (effect) => effect.id === 'fairy-lock',
      ),
    ).toBe(true);
    const rejected = takeTurn(
      cast.state,
      { type: 'switch', partyIndex: 1 },
      pass,
      constantRng(1),
    );
    expect(
      eventsOf(rejected, 'action-rejected').some(
        (event) => event.reason === 'trapped',
      ),
    ).toBe(true);

    const expiredTurn = takeTurn(cast.state, pass, pass, constantRng(1));
    expect(
      expiredTurn.state.field.fieldEffects.some(
        (effect) => effect.id === 'fairy-lock',
      ),
    ).toBe(false);
    const allowed = takeTurn(
      expiredTurn.state,
      { type: 'switch', partyIndex: 1 },
      pass,
      constantRng(1),
    );
    expect(activeOf(allowed.state, 'player').instanceId).toBe('player-2');

    const ghost = startBattle(
      [combatant('player-1', 'test-fast', ['fairy-lock'])],
      [
        combatant('opponent-1', 'test-ghost', ['test-tackle']),
        combatant('opponent-2', 'test-normal', ['test-tackle']),
      ],
    );
    const ghostCast = takeTurn(ghost, 'fairy-lock', pass, constantRng(1));
    const ghostSwitch = takeTurn(
      ghostCast.state,
      pass,
      { type: 'switch', partyIndex: 1 },
      constantRng(1),
    );
    expect(
      eventsOf(ghostSwitch, 'action-rejected').some(
        (event) => event.reason === 'trapped',
      ),
    ).toBe(false);
    expect(activeOf(ghostSwitch.state, 'opponent').instanceId).toBe(
      'opponent-2',
    );
  });

  it('fairy-lock blocks fleeing except for Ghost types', () => {
    const locked = startBattle(
      [combatant('player-1', 'test-fast', ['fairy-lock'])],
      [combatant('opponent-1', 'test-slow', ['test-tackle'])],
    );
    const cast = takeTurn(locked, 'fairy-lock', pass, constantRng(1));
    const blocked = takeTurn(
      cast.state,
      { type: 'run' },
      pass,
      constantRng(1),
    );
    expect(eventsOf(blocked, 'run-failed')).toHaveLength(1);

    const ghost = startBattle(
      [combatant('player-1', 'test-ghost', ['fairy-lock'])],
      [combatant('opponent-1', 'test-slow', ['test-tackle'])],
    );
    const ghostCast = takeTurn(ghost, 'fairy-lock', pass, constantRng(1));
    const escaped = takeTurn(
      ghostCast.state,
      { type: 'run' },
      pass,
      constantRng(1),
    );
    expect(eventsOf(escaped, 'run-failed')).toHaveLength(0);
    expect(escaped.state.phase).toBe('ended');
  });

  it('fire-spin traps and chips the target each turn, but Ghost types can switch', () => {
    const state = startBattle(
      [combatant('player-1', 'test-normal', ['fire-spin'])],
      [
        combatant('opponent-1', 'test-bulky', ['test-tackle']),
        combatant('opponent-2', 'test-normal', ['test-tackle']),
      ],
    );
    const spun = takeTurn(state, 'fire-spin', pass, constantRng(1));
    const target = activeOf(spun.state, 'opponent');
    const volatile = target.volatiles.find(
      (entry) => entry.id === 'partially-trapped',
    );
    expect(volatile?.handlerId).toBe('fire-spin');
    expect(volatile?.traps).toBe(true);
    expect(volatile?.turnsRemaining).toBeGreaterThanOrEqual(5);
    expect(
      damageEvents(spun, 'opponent', { moveId: 'fire-spin' }),
    ).toHaveLength(1);
    expect(
      damageEvents(spun, 'opponent', { source: 'other' })[0]?.amount,
    ).toBe(Math.max(1, Math.floor(target.maxHp / 8)));
    const rejected = takeTurn(
      spun.state,
      pass,
      { type: 'switch', partyIndex: 1 },
      constantRng(1),
    );
    expect(
      eventsOf(rejected, 'action-rejected').some(
        (event) => event.reason === 'trapped',
      ),
    ).toBe(true);

    const ghost = startBattle(
      [combatant('player-1', 'test-normal', ['fire-spin'])],
      [
        combatant('opponent-1', 'test-ghost', ['test-tackle']),
        combatant('opponent-2', 'test-normal', ['test-tackle']),
      ],
    );
    const ghostSpin = takeTurn(ghost, 'fire-spin', pass, constantRng(1));
    const ghostTarget = activeOf(ghostSpin.state, 'opponent');
    expect(
      ghostTarget.volatiles.find((entry) => entry.id === 'partially-trapped')
        ?.traps,
    ).not.toBe(true);
    const allowed = takeTurn(
      ghostSpin.state,
      pass,
      { type: 'switch', partyIndex: 1 },
      constantRng(1),
    );
    expect(eventsOf(allowed, 'action-rejected')).toHaveLength(0);
    expect(activeOf(allowed.state, 'opponent').instanceId).toBe('opponent-2');
  });
});
