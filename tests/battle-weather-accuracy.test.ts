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
  type BattleContent,
  type BattleEvent,
  type BattleState,
  type MoveRecord,
} from '@pokeworld/core';
import {
  REAL_ITEMS,
  STANDARD_MOVES,
  buildBattleContent,
  constantRng,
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

const CONTENT: BattleContent = buildBattleContent({
  moves: [...STANDARD_MOVES, ...CANONICAL_MOVES],
  items: REAL_ITEMS,
  handlers: BATTLE_HANDLER_IMPLEMENTATIONS,
});

type TurnResult = ReturnType<typeof resolveTurn>;

function move(moveId: string): BattleChoice {
  return { type: 'move', moveId };
}

const pass: BattleChoice = { type: 'none' };

function start(moveId: string, options: { heldItemId?: string } = {}): BattleState {
  return createBattle(
    singleBattle({
      playerSpecies: 'test-fast',
      opponentSpecies: 'test-slow',
      playerMoves: [moveId],
      opponentMoves: ['test-swords-dance'],
      ...(options.heldItemId === undefined
        ? {}
        : { opponentExtra: { heldItemId: options.heldItemId } }),
    }),
    CONTENT,
    constantRng(1),
  ).state;
}

function attack(
  state: BattleState,
  moveId: string,
  rng = constantRng(1),
): TurnResult {
  return resolveTurn(
    state,
    { player: move(moveId), opponent: pass },
    CONTENT,
    rng,
  );
}

function startInWeather(
  weatherMove: string,
  moveId: string,
  options: { playerHeldItem?: string; opponentHeldItem?: string } = {},
): BattleState {
  const state = createBattle(
    singleBattle({
      playerSpecies: 'test-fast',
      opponentSpecies: 'test-slow',
      playerMoves: [weatherMove, moveId],
      opponentMoves: ['test-swords-dance'],
      ...(options.playerHeldItem === undefined
        ? {}
        : { playerExtra: { heldItemId: options.playerHeldItem } }),
      ...(options.opponentHeldItem === undefined
        ? {}
        : { opponentExtra: { heldItemId: options.opponentHeldItem } }),
    }),
    CONTENT,
    constantRng(1),
  ).state;
  const setup = resolveTurn(
    state,
    { player: move(weatherMove), opponent: pass },
    CONTENT,
    constantRng(1),
  );
  return setup.state;
}

function missed(result: TurnResult, moveId: string): boolean {
  return result.events.some(
    (event) => event.kind === 'move-missed' && event.moveId === moveId,
  );
}

function damaged(result: TurnResult, moveId: string): boolean {
  return result.events.some(
    (event: BattleEvent) =>
      event.kind === 'damage' &&
      event.side === 'opponent' &&
      event.moveId === moveId &&
      event.amount > 0,
  );
}

const RAIN_ACCURACY_MOVES = [
  'thunder',
  'hurricane',
  'bleakwind-storm',
  'sandsear-storm',
  'wildbolt-storm',
] as const;

const SUN_ACCURACY_MOVES = ['thunder', 'hurricane'] as const;

describe('weather-dependent move accuracy reads the target side weather', () => {
  it.each(RAIN_ACCURACY_MOVES)(
    '%s keeps its normal accuracy in clear weather and auto-hits in rain without Utility Umbrella',
    (moveId) => {
      const clear = attack(start(moveId), moveId, constantRng(99));
      expect(missed(clear, moveId)).toBe(true);
      expect(damaged(clear, moveId)).toBe(false);

      const rain = startInWeather('test-rain-dance', moveId);
      expect(rain.field.weather?.kind).toBe('rain');
      const rainHit = attack(rain, moveId, constantRng(99));
      expect(missed(rainHit, moveId)).toBe(false);
      expect(damaged(rainHit, moveId)).toBe(true);
    },
  );

  it.each(RAIN_ACCURACY_MOVES)(
    '%s ignores rain for accuracy when the target holds Utility Umbrella',
    (moveId) => {
      const targetUmbrella = startInWeather('test-rain-dance', moveId, {
        opponentHeldItem: 'utility-umbrella',
      });
      expect(targetUmbrella.field.weather?.kind).toBe('rain');
      const targetMiss = attack(targetUmbrella, moveId, constantRng(99));
      expect(missed(targetMiss, moveId)).toBe(true);
      expect(damaged(targetMiss, moveId)).toBe(false);
    },
  );

  it.each(RAIN_ACCURACY_MOVES)(
    '%s still reads the target-side rain when the attacker holds Utility Umbrella',
    (moveId) => {
      const attackerUmbrella = startInWeather('test-rain-dance', moveId, {
        playerHeldItem: 'utility-umbrella',
      });
      const hit = attack(attackerUmbrella, moveId, constantRng(99));
      expect(missed(hit, moveId)).toBe(false);
      expect(damaged(hit, moveId)).toBe(true);
    },
  );

  it.each(SUN_ACCURACY_MOVES)(
    '%s uses 50 accuracy in sun unless the target holds Utility Umbrella',
    (moveId) => {
      const sun = startInWeather('test-sunny-day', moveId);
      expect(sun.field.weather?.kind).toBe('sun');
      // 60 fails a 50% check but succeeds against the base 70% accuracy.
      const sunMiss = attack(sun, moveId, constantRng(60));
      expect(missed(sunMiss, moveId)).toBe(true);

      const targetUmbrella = startInWeather('test-sunny-day', moveId, {
        opponentHeldItem: 'utility-umbrella',
      });
      const umbrellaHit = attack(targetUmbrella, moveId, constantRng(60));
      expect(missed(umbrellaHit, moveId)).toBe(false);
      expect(damaged(umbrellaHit, moveId)).toBe(true);

      const attackerUmbrella = startInWeather('test-sunny-day', moveId, {
        playerHeldItem: 'utility-umbrella',
      });
      const attackerUmbrellaMiss = attack(
        attackerUmbrella,
        moveId,
        constantRng(60),
      );
      expect(missed(attackerUmbrellaMiss, moveId)).toBe(true);
    },
  );

  it('Blizzard auto-hits in snow regardless of which side holds Utility Umbrella', () => {
    const targetUmbrella = startInWeather('test-snowscape', 'blizzard', {
      opponentHeldItem: 'utility-umbrella',
    });
    const targetHit = attack(targetUmbrella, 'blizzard', constantRng(99));
    expect(missed(targetHit, 'blizzard')).toBe(false);
    expect(damaged(targetHit, 'blizzard')).toBe(true);

    const attackerUmbrella = startInWeather('test-snowscape', 'blizzard', {
      playerHeldItem: 'utility-umbrella',
    });
    const attackerHit = attack(attackerUmbrella, 'blizzard', constantRng(99));
    expect(missed(attackerHit, 'blizzard')).toBe(false);
    expect(damaged(attackerHit, 'blizzard')).toBe(true);

    const clear = attack(start('blizzard'), 'blizzard', constantRng(99));
    expect(missed(clear, 'blizzard')).toBe(true);
  });
});
