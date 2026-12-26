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
  type BattleRng,
  type BattleState,
  type Combatant,
  type MoveRecord,
} from '@pokeworld/core';
import {
  STANDARD_ABILITIES,
  STANDARD_FORMS,
  STANDARD_SPECIES,
  buildBattleContent,
  constantRng,
  makeAbility,
  makeBattleInit,
  makeCombatant,
  makeItem,
  makeMon,
  makeSide,
  sequenceRng,
  type TestContentOptions,
} from './support/battle-fixtures';

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
);
const canonicalMoveFile = JSON.parse(
  readFileSync(
    path.join(repoRoot, 'content/pokemon/canonical/moves.json'),
    'utf8',
  ),
) as { records: Record<string, unknown> };
const CANONICAL_MOVES: readonly MoveRecord[] = Object.values(
  canonicalMoveFile.records,
).map((raw) => moveRecordSchema.parse(raw));

function buildContent(extra: TestContentOptions = {}): BattleContent {
  return buildBattleContent({
    moves: CANONICAL_MOVES,
    handlers: BATTLE_HANDLER_IMPLEMENTATIONS,
    ...extra,
  });
}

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
  content: BattleContent,
  playerParty: readonly BattleCombatantInit[],
  opponentParty: readonly BattleCombatantInit[],
): BattleState {
  return createBattle(
    makeBattleInit({
      player: makeSide(playerParty),
      opponent: makeSide(opponentParty),
    }),
    content,
    constantRng(1),
  ).state;
}

function move(moveId: string): BattleChoice {
  return { type: 'move', moveId };
}

const pass: BattleChoice = { type: 'none' };

type TurnResult = ReturnType<typeof resolveTurn>;

function takeTurn(
  state: BattleState,
  content: BattleContent,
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
    content,
    rng,
  );
}

function activeOf(
  state: BattleState,
  side: 'player' | 'opponent',
): Combatant {
  const sideState = state[side];
  return sideState.party[sideState.activeIndex]!;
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

function moveDamage(
  result: TurnResult,
  side: 'player' | 'opponent',
  moveId: string,
): number {
  return damageEvents(result, side, { moveId }).reduce(
    (total, event) => total + event.amount,
    0,
  );
}

function hasMoveFailed(result: TurnResult, moveId: string): boolean {
  return result.events.some(
    (event) => event.kind === 'move-failed' && event.moveId === moveId,
  );
}

interface CustomMon {
  id: string;
  types: readonly ('normal' | 'water' | 'dragon' | 'steel' | 'poison' | 'ghost')[];
  baseStats?: Parameters<typeof makeMon>[0]['baseStats'];
  abilityId?: string;
}

function contentWithMon(mon: CustomMon): BattleContent {
  const created = makeMon({
    id: mon.id,
    types: mon.types,
    ...(mon.baseStats === undefined ? {} : { baseStats: mon.baseStats }),
    ...(mon.abilityId === undefined ? {} : { abilityId: mon.abilityId }),
  });
  const abilities = [
    ...STANDARD_ABILITIES,
    ...(mon.abilityId === undefined
      ? []
      : [makeAbility(mon.abilityId, 'Custom Ability')]),
  ];
  return buildContent({
    species: [...STANDARD_SPECIES, created.species],
    forms: [...STANDARD_FORMS, ...created.forms],
    abilities,
  });
}

describe('M2 move handlers batch D3 — status, stat and power handlers', () => {
  it('toxic-thread poisons and lowers Speed, and still lowers Speed when poison is blocked', () => {
    const content = buildContent();
    const poisoned = takeTurn(
      startBattle(
        content,
        [combatant('p1', 'test-normal', ['toxic-thread'])],
        [combatant('o1', 'test-normal', ['tackle'])],
      ),
      content,
      'toxic-thread',
    );
    expect(activeOf(poisoned.state, 'opponent').status).toBe('psn');
    expect(activeOf(poisoned.state, 'opponent').statStages.spe).toBe(-1);

    const steel = takeTurn(
      startBattle(
        content,
        [combatant('p1', 'test-normal', ['toxic-thread'])],
        [combatant('o1', 'test-steel', ['tackle'])],
      ),
      content,
      'toxic-thread',
    );
    expect(activeOf(steel.state, 'opponent').status).toBeNull();
    expect(activeOf(steel.state, 'opponent').statStages.spe).toBe(-1);
    expect(hasMoveFailed(steel, 'toxic-thread')).toBe(true);
  });

  it('venom-drench drops Attack, Sp. Atk and Speed only on a poisoned target', () => {
    const content = buildContent();
    const poisoned = takeTurn(
      startBattle(
        content,
        [combatant('p1', 'test-normal', ['venom-drench'])],
        [combatant('o1', 'test-normal', ['tackle'], { status: 'psn' })],
      ),
      content,
      'venom-drench',
    );
    const target = activeOf(poisoned.state, 'opponent');
    expect(target.statStages.atk).toBe(-1);
    expect(target.statStages.spa).toBe(-1);
    expect(target.statStages.spe).toBe(-1);

    const healthy = takeTurn(
      startBattle(
        content,
        [combatant('p1', 'test-normal', ['venom-drench'])],
        [combatant('o1', 'test-normal', ['tackle'])],
      ),
      content,
      'venom-drench',
    );
    expect(activeOf(healthy.state, 'opponent').statStages.atk).toBe(0);
    expect(hasMoveFailed(healthy, 'venom-drench')).toBe(true);
  });

  it('venoshock doubles its power against a poisoned target', () => {
    const content = buildContent();
    const healthy = takeTurn(
      startBattle(
        content,
        [combatant('p1', 'test-normal', ['venoshock'])],
        [combatant('o1', 'test-normal', ['tackle'])],
      ),
      content,
      'venoshock',
    );
    const poisoned = takeTurn(
      startBattle(
        content,
        [combatant('p1', 'test-normal', ['venoshock'])],
        [combatant('o1', 'test-normal', ['tackle'], { status: 'psn' })],
      ),
      content,
      'venoshock',
    );
    const healthyDamage = moveDamage(healthy, 'opponent', 'venoshock');
    const poisonedDamage = moveDamage(poisoned, 'opponent', 'venoshock');
    expect(healthyDamage).toBeGreaterThan(0);
    expect(poisonedDamage).toBeGreaterThan(healthyDamage * 1.5);
  });

  it('v-create damages the target and drops the user Speed, Defense and Sp. Def', () => {
    const content = buildContent();
    const result = takeTurn(
      startBattle(
        content,
        [combatant('p1', 'test-normal', ['v-create'])],
        [combatant('o1', 'test-normal', ['tackle'])],
      ),
      content,
      'v-create',
    );
    expect(moveDamage(result, 'opponent', 'v-create')).toBeGreaterThan(0);
    const user = activeOf(result.state, 'player');
    expect(user.statStages.spe).toBe(-1);
    expect(user.statStages.def).toBe(-1);
    expect(user.statStages.spd).toBe(-1);
  });

  it('wicked-blow always lands a critical hit', () => {
    const content = buildContent();
    const result = takeTurn(
      startBattle(
        content,
        [combatant('p1', 'test-normal', ['wicked-blow'])],
        [combatant('o1', 'test-normal', ['tackle'])],
      ),
      content,
      'wicked-blow',
      pass,
      constantRng(15),
    );
    expect(
      result.events.some(
        (event) =>
          event.kind === 'critical-hit' && event.moveId === 'wicked-blow',
      ),
    ).toBe(true);
  });

  it('water-pledge uses the standalone 80 power without an ally combo', () => {
    const content = buildContent();
    const pledge = takeTurn(
      startBattle(
        content,
        [combatant('p1', 'test-normal', ['water-pledge'])],
        [combatant('o1', 'test-normal', ['tackle'])],
      ),
      content,
      'water-pledge',
    );
    const pulse = takeTurn(
      startBattle(
        content,
        [combatant('p1', 'test-normal', ['water-pulse'])],
        [combatant('o1', 'test-normal', ['tackle'])],
      ),
      content,
      'water-pulse',
    );
    expect(moveDamage(pledge, 'opponent', 'water-pledge')).toBeGreaterThan(
      moveDamage(pulse, 'opponent', 'water-pulse'),
    );
  });

  it('water-pulse confuses the target on its 20 percent secondary roll', () => {
    const content = buildContent();
    const confused = takeTurn(
      startBattle(
        content,
        [combatant('p1', 'test-normal', ['water-pulse'])],
        [combatant('o1', 'test-normal', ['tackle'])],
      ),
      content,
      'water-pulse',
    );
    expect(
      activeOf(confused.state, 'opponent').volatiles.some(
        (volatile) => volatile.id === 'confusion',
      ),
    ).toBe(true);

    const notConfused = takeTurn(
      startBattle(
        content,
        [combatant('p1', 'test-normal', ['water-pulse'])],
        [combatant('o1', 'test-normal', ['tackle'])],
      ),
      content,
      'water-pulse',
      pass,
      constantRng(99),
    );
    expect(
      activeOf(notConfused.state, 'opponent').volatiles.some(
        (volatile) => volatile.id === 'confusion',
      ),
    ).toBe(false);
  });

  it('weather-ball changes type with the weather and is blocked by Ghost only without weather', () => {
    const content = buildContent();
    const noWeather = startBattle(
      content,
      [combatant('p1', 'test-normal', ['weather-ball'])],
      [combatant('o1', 'test-ghost', ['tackle'])],
    );
    const immune = takeTurn(noWeather, content, 'weather-ball');
    expect(moveDamage(immune, 'opponent', 'weather-ball')).toBe(0);
    expect(
      immune.events.some(
        (event) =>
          event.kind === 'move-immune' && event.moveId === 'weather-ball',
      ),
    ).toBe(true);

    const sunny = startBattle(
      content,
      [combatant('p1', 'test-normal', ['weather-ball'])],
      [combatant('o1', 'test-ghost', ['tackle'])],
    );
    sunny.field.weather = { kind: 'sun', turnsRemaining: 5 };
    const hit = takeTurn(sunny, content, 'weather-ball');
    expect(moveDamage(hit, 'opponent', 'weather-ball')).toBeGreaterThan(0);
  });

  it('wring-out deals more damage to a target with more HP', () => {
    const content = buildContent();
    const full = takeTurn(
      startBattle(
        content,
        [combatant('p1', 'test-normal', ['wring-out'])],
        [combatant('o1', 'test-bulky', ['tackle'])],
      ),
      content,
      'wring-out',
    );
    const low = takeTurn(
      startBattle(
        content,
        [combatant('p1', 'test-normal', ['wring-out'])],
        [combatant('o1', 'test-bulky', ['tackle'], { currentHp: 1 })],
      ),
      content,
      'wring-out',
    );
    expect(moveDamage(full, 'opponent', 'wring-out')).toBeGreaterThan(
      moveDamage(low, 'opponent', 'wring-out'),
    );
  });

  it('water-spout loses power as its user loses HP', () => {
    const content = buildContent();
    const full = takeTurn(
      startBattle(
        content,
        [combatant('p1', 'test-normal', ['water-spout'])],
        [combatant('o1', 'test-bulky', ['tackle'])],
      ),
      content,
      'water-spout',
    );
    const low = takeTurn(
      startBattle(
        content,
        [combatant('p1', 'test-normal', ['water-spout'], { currentHp: 1 })],
        [combatant('o1', 'test-bulky', ['tackle'])],
      ),
      content,
      'water-spout',
    );
    expect(moveDamage(full, 'opponent', 'water-spout')).toBeGreaterThan(
      moveDamage(low, 'opponent', 'water-spout'),
    );
  });

  it('wildbolt-storm never misses in rain and can paralyze', () => {
    const content = buildContent();
    const rainy = startBattle(
      content,
      [combatant('p1', 'test-normal', ['wildbolt-storm'])],
      [combatant('o1', 'test-normal', ['tackle'])],
    );
    rainy.field.weather = { kind: 'rain', turnsRemaining: 5 };
    const hit = takeTurn(
      rainy,
      content,
      'wildbolt-storm',
      pass,
      constantRng(99),
    );
    expect(moveDamage(hit, 'opponent', 'wildbolt-storm')).toBeGreaterThan(0);
    expect(
      hit.events.some(
        (event) =>
          event.kind === 'move-missed' && event.moveId === 'wildbolt-storm',
      ),
    ).toBe(false);

    const dry = takeTurn(
      startBattle(
        content,
        [combatant('p1', 'test-normal', ['wildbolt-storm'])],
        [combatant('o1', 'test-normal', ['tackle'])],
      ),
      content,
      'wildbolt-storm',
      pass,
      constantRng(99),
    );
    expect(
      dry.events.some(
        (event) =>
          event.kind === 'move-missed' && event.moveId === 'wildbolt-storm',
      ),
    ).toBe(true);

    const paralyzing = takeTurn(
      startBattle(
        content,
        [combatant('p1', 'test-normal', ['wildbolt-storm'])],
        [combatant('o1', 'test-normal', ['tackle'])],
      ),
      content,
      'wildbolt-storm',
    );
    expect(activeOf(paralyzing.state, 'opponent').status).toBe('par');
  });

  it('triple-arrows can lower Defense and flinch in the same hit', () => {
    const content = buildContent();
    const result = takeTurn(
      startBattle(
        content,
        [combatant('p1', 'test-fast', ['triple-arrows'])],
        [combatant('o1', 'test-slow', ['tackle'])],
      ),
      content,
      'triple-arrows',
      'tackle',
    );
    expect(activeOf(result.state, 'opponent').statStages.def).toBe(-1);
    expect(
      result.events.some(
        (event) =>
          event.kind === 'move-blocked' &&
          event.side === 'opponent' &&
          event.reason === 'flinch',
      ),
    ).toBe(true);
    expect(damageEvents(result, 'player').length).toBe(0);
  });

  it('volt-tackle deals recoil and can paralyze the target', () => {
    const content = buildContent();
    const result = takeTurn(
      startBattle(
        content,
        [combatant('p1', 'test-normal', ['volt-tackle'])],
        [combatant('o1', 'test-normal', ['tackle'])],
      ),
      content,
      'volt-tackle',
    );
    expect(moveDamage(result, 'opponent', 'volt-tackle')).toBeGreaterThan(0);
    expect(
      damageEvents(result, 'player', { source: 'recoil' }).reduce(
        (total, event) => total + event.amount,
        0,
      ),
    ).toBeGreaterThan(0);
    expect(activeOf(result.state, 'opponent').status).toBe('par');
  });

  it('twineedle hits twice and can poison on each hit', () => {
    const content = buildContent();
    const result = takeTurn(
      startBattle(
        content,
        [combatant('p1', 'test-normal', ['twineedle'])],
        [combatant('o1', 'test-normal', ['tackle'])],
      ),
      content,
      'twineedle',
    );
    expect(damageEvents(result, 'opponent', { moveId: 'twineedle' }).length).toBe(
      2,
    );
    expect(activeOf(result.state, 'opponent').status).toBe('psn');
  });

  it('water-shuriken strikes two to five times', () => {
    const content = buildContent();
    const result = takeTurn(
      startBattle(
        content,
        [combatant('p1', 'test-normal', ['water-shuriken'])],
        [combatant('o1', 'test-bulky', ['tackle'])],
      ),
      content,
      'water-shuriken',
    );
    expect(
      damageEvents(result, 'opponent', { moveId: 'water-shuriken' }).length,
    ).toBe(2);
  });

  it('triple-axel and triple-kick raise power on each successive hit', () => {
    const content = buildContent();
    for (const moveId of ['triple-axel', 'triple-kick'] as const) {
      const result = takeTurn(
        startBattle(
          content,
          [combatant('p1', 'test-normal', [moveId])],
          [combatant('o1', 'test-bulky', ['tackle'])],
        ),
        content,
        moveId,
      );
      const damages = damageEvents(result, 'opponent', {
        moveId,
      }).map((event) => event.amount);
      expect(damages.length).toBe(3);
      expect(damages[0]!).toBeLessThan(damages[1]!);
      expect(damages[1]!).toBeLessThan(damages[2]!);
    }
  });

  it('triple-axel and triple-kick check accuracy for each hit and stop on a miss', () => {
    const content = buildContent();
    for (const moveId of ['triple-axel', 'triple-kick'] as const) {
      const result = takeTurn(
        startBattle(
          content,
          [combatant('p1', 'test-normal', [moveId])],
          [combatant('o1', 'test-bulky', ['tackle'])],
        ),
        content,
        moveId,
        pass,
        sequenceRng([0, 1, 1, 95]),
      );
      expect(damageEvents(result, 'opponent', { moveId }).length).toBe(1);
      expect(
        result.events.some(
          (event) => event.kind === 'move-missed' && event.moveId === moveId,
        ),
      ).toBe(true);
    }
  });

  it('Loaded Dice removes later accuracy checks from triple-axel and triple-kick', () => {
    const content = buildContent({
      items: [
        makeItem({
          id: 'loaded-dice',
          name: 'Loaded Dice',
          holdable: true,
          consumable: false,
        }),
      ],
    });
    for (const moveId of ['triple-axel', 'triple-kick'] as const) {
      let accuracyRolls = 0;
      const rng: BattleRng = {
        nextInt: (maxExclusive) => {
          if (maxExclusive === 100) {
            accuracyRolls += 1;
            if (accuracyRolls > 1) {
              throw new Error(`${moveId} rolled accuracy after hit one`);
            }
            return 0;
          }
          return 1;
        },
      };
      const result = takeTurn(
        startBattle(
          content,
          [
            combatant('p1', 'test-normal', [moveId], {
              heldItemId: 'loaded-dice',
            }),
          ],
          [combatant('o1', 'test-bulky', ['tackle'])],
        ),
        content,
        moveId,
        pass,
        rng,
      );
      expect(accuracyRolls).toBe(1);
      expect(damageEvents(result, 'opponent', { moveId })).toHaveLength(3);
      expect(result.events.some((event) => event.kind === 'move-missed')).toBe(
        false,
      );
    }
  });

  it('upper-hand fails against a non-priority move but flinches a priority move', () => {
    const content = buildContent();
    const failed = takeTurn(
      startBattle(
        content,
        [combatant('p1', 'test-fast', ['upper-hand'])],
        [combatant('o1', 'test-slow', ['tackle'])],
      ),
      content,
      'upper-hand',
      'tackle',
    );
    expect(hasMoveFailed(failed, 'upper-hand')).toBe(true);
    expect(moveDamage(failed, 'opponent', 'upper-hand')).toBe(0);

    const hit = takeTurn(
      startBattle(
        content,
        [combatant('p1', 'test-normal', ['upper-hand'])],
        [combatant('o1', 'test-normal', ['quick-attack'])],
      ),
      content,
      'upper-hand',
      'quick-attack',
    );
    expect(moveDamage(hit, 'opponent', 'upper-hand')).toBeGreaterThan(0);
    expect(
      hit.events.some(
        (event) =>
          event.kind === 'move-blocked' &&
          event.side === 'opponent' &&
          event.reason === 'flinch',
      ),
    ).toBe(true);
  });

  it('whirlpool traps the target and chips it at end of turn', () => {
    const content = buildContent();
    const result = takeTurn(
      startBattle(
        content,
        [combatant('p1', 'test-normal', ['whirlpool'])],
        [combatant('o1', 'test-normal', ['tackle'])],
      ),
      content,
      'whirlpool',
    );
    expect(
      activeOf(result.state, 'opponent').volatiles.some(
        (volatile) =>
          volatile.id === 'partially-trapped' &&
          volatile.handlerId === 'whirlpool' &&
          volatile.traps === true,
      ),
    ).toBe(true);
    const endOfTurn = damageEvents(result, 'opponent', {
      source: 'other',
    }).reduce((total, event) => total + event.amount, 0);
    expect(endOfTurn).toBeGreaterThan(0);
  });

  it('trick-or-treat adds Ghost and switching restores the target types', () => {
    const content = buildContent();
    const state = startBattle(
      content,
      [combatant('p1', 'test-normal', ['trick-or-treat'])],
      [
        combatant('o1', 'test-normal', ['tackle']),
        combatant('o2', 'test-normal', ['tackle']),
      ],
    );
    const added = takeTurn(state, content, 'trick-or-treat');
    expect(activeOf(added.state, 'opponent').types).toContain('ghost');
    expect(activeOf(added.state, 'opponent').types).toContain('normal');
    const switched = takeTurn(
      added.state,
      content,
      pass,
      { type: 'switch', partyIndex: 1 },
    );
    expect(switched.state.opponent.party[0]!.types).toEqual(['normal']);

    const alreadyGhost = takeTurn(
      startBattle(
        content,
        [combatant('p1', 'test-normal', ['trick-or-treat'])],
        [combatant('o1', 'test-ghost', ['tackle'])],
      ),
      content,
      'trick-or-treat',
    );
    expect(hasMoveFailed(alreadyGhost, 'trick-or-treat')).toBe(true);
  });

  it('water-sport weakens Fire moves and fails while already active', () => {
    const content = buildContent();
    const baseline = takeTurn(
      startBattle(
        content,
        [combatant('p1', 'test-fast', ['splash'])],
        [combatant('o1', 'test-slow', ['flamethrower'])],
      ),
      content,
      'splash',
      'flamethrower',
    );
    const sporting = takeTurn(
      startBattle(
        content,
        [combatant('p1', 'test-fast', ['water-sport'])],
        [combatant('o1', 'test-slow', ['flamethrower'])],
      ),
      content,
      'water-sport',
      'flamethrower',
    );
    expect(moveDamage(sporting, 'player', 'flamethrower')).toBeGreaterThan(0);
    expect(moveDamage(sporting, 'player', 'flamethrower')).toBeLessThan(
      moveDamage(baseline, 'player', 'flamethrower'),
    );

    const second = takeTurn(
      sporting.state,
      content,
      'water-sport',
      pass,
    );
    expect(hasMoveFailed(second, 'water-sport')).toBe(true);
  });

  it('wide-guard blocks spread moves but not single-target moves', () => {
    const content = buildContent();
    const blocked = takeTurn(
      startBattle(
        content,
        [combatant('p1', 'test-normal', ['wide-guard'])],
        [combatant('o1', 'test-normal', ['earthquake'])],
      ),
      content,
      'wide-guard',
      'earthquake',
    );
    expect(damageEvents(blocked, 'player')).toHaveLength(0);

    const single = takeTurn(
      startBattle(
        content,
        [combatant('p1', 'test-normal', ['wide-guard'])],
        [combatant('o1', 'test-normal', ['tackle'])],
      ),
      content,
      'wide-guard',
      'tackle',
    );
    expect(damageEvents(single, 'player').length).toBeGreaterThan(0);
  });

  it('trick-room activates and using it again ends the effect', () => {
    const content = buildContent();
    const first = takeTurn(
      startBattle(
        content,
        [combatant('p1', 'test-normal', ['trick-room'])],
        [combatant('o1', 'test-normal', ['tackle'])],
      ),
      content,
      'trick-room',
    );
    expect(first.state.field.trickRoomTurns).toBeGreaterThan(0);
    const second = takeTurn(first.state, content, 'trick-room', pass);
    expect(second.state.field.trickRoomTurns).toBe(0);
    expect(
      second.events.some(
        (event) =>
          event.kind === 'message' &&
          event.message === 'The twisted dimensions returned to normal!',
      ),
    ).toBe(true);
  });
});

describe('M2 move handlers batch D3 — transform and room effects', () => {
  const targetMon: CustomMon = {
    id: 'test-copy',
    types: ['water', 'dragon'],
    baseStats: { atk: 180, spa: 140, spe: 150 },
  };

  it('transform copies species, stats, types, ability, moves and stat stages', () => {
    const content = contentWithMon(targetMon);
    const result = takeTurn(
      startBattle(
        content,
        [
          combatant('p1', 'test-normal', ['transform', 'tackle', 'splash']),
          combatant('p2', 'test-normal', ['tackle']),
        ],
        [
          combatant('o1', 'test-copy', ['flamethrower', 'tackle'], {
            statStages: { atk: 2 },
          }),
        ],
      ),
      content,
      'transform',
    );
    const user = activeOf(result.state, 'player');
    const target = activeOf(result.state, 'opponent');
    expect(user.speciesId).toBe('test-normal');
    expect(user.display).toEqual({
      speciesId: 'test-copy',
      formKey: 'test-copy',
    });
    expect(user.types).toEqual(target.types);
    expect(user.stats).toEqual(target.stats);
    expect(user.abilityId).toBe(target.abilityId);
    expect(user.statStages.atk).toBe(2);
    expect(user.moves.map((slot) => slot.moveId)).toEqual([
      'flamethrower',
      'tackle',
    ]);
    expect(user.moves.map((slot) => slot.pp)).toEqual([5, 5]);
  });

  it('switching out restores the identity Transform replaced', () => {
    const content = contentWithMon(targetMon);
    const state = startBattle(
      content,
      [
        combatant('p1', 'test-normal', ['transform', 'tackle', 'splash']),
        combatant('p2', 'test-normal', ['tackle']),
      ],
      [combatant('o1', 'test-copy', ['flamethrower', 'tackle'])],
    );
    const transformed = takeTurn(state, content, 'transform');
    expect(activeOf(transformed.state, 'player').display).toEqual({
      speciesId: 'test-copy',
      formKey: 'test-copy',
    });
    const switched = takeTurn(
      transformed.state,
      content,
      { type: 'switch', partyIndex: 1 },
      pass,
    );
    const original = switched.state.player.party[0]!;
    expect(original.speciesId).toBe('test-normal');
    expect(original.display).toBeNull();
    expect(original.transform).toBeUndefined();
    expect(original.types).toEqual(['normal']);
    expect(original.moves.map((slot) => slot.moveId)).toEqual([
      'transform',
      'tackle',
      'splash',
    ]);
  });

  it('transform fails when the target is behind a substitute', () => {
    const content = contentWithMon(targetMon);
    const result = takeTurn(
      startBattle(
        content,
        [combatant('p1', 'test-normal', ['transform'])],
        [
          combatant('o1', 'test-copy', ['tackle'], {
            volatiles: [{ id: 'substitute', data: 10 }],
          }),
        ],
      ),
      content,
      'transform',
    );
    expect(hasMoveFailed(result, 'transform')).toBe(true);
    expect(activeOf(result.state, 'player').speciesId).toBe('test-normal');
    expect(activeOf(result.state, 'player').display).toBeNull();
  });

  it('wonder-room swaps which defensive stat special damage reads', () => {
    const wall: CustomMon = {
      id: 'test-wall',
      types: ['normal'],
      baseStats: { def: 220, spd: 40 },
    };
    const content = contentWithMon(wall);
    const baseline = takeTurn(
      startBattle(
        content,
        [combatant('p1', 'test-normal', ['flamethrower'])],
        [combatant('o1', 'test-wall', ['tackle'])],
      ),
      content,
      'flamethrower',
    );
    const state = startBattle(
      content,
      [combatant('p1', 'test-normal', ['wonder-room', 'flamethrower'])],
      [combatant('o1', 'test-wall', ['tackle'])],
    );
    const room = takeTurn(state, content, 'wonder-room');
    expect(room.state.field.wonderRoomTurns).toBeGreaterThan(0);
    const swapped = takeTurn(room.state, content, 'flamethrower');
    const baselineDamage = moveDamage(
      baseline,
      'opponent',
      'flamethrower',
    );
    const swappedDamage = moveDamage(swapped, 'opponent', 'flamethrower');
    expect(swappedDamage).toBeGreaterThan(0);
    expect(swappedDamage).toBeLessThan(baselineDamage);
  });

  it('wonder-room ends when used again', () => {
    const content = buildContent();
    const first = takeTurn(
      startBattle(
        content,
        [combatant('p1', 'test-normal', ['wonder-room'])],
        [combatant('o1', 'test-normal', ['tackle'])],
      ),
      content,
      'wonder-room',
    );
    expect(first.state.field.wonderRoomTurns).toBeGreaterThan(0);
    const second = takeTurn(first.state, content, 'wonder-room', pass);
    expect(second.state.field.wonderRoomTurns).toBe(0);
  });
});
