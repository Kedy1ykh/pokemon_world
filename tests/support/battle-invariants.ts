import { expect } from 'vitest';
import {
  HAZARD_MAX_LAYERS,
  MAX_STAT_STAGE,
  MIN_STAT_STAGE,
  SLEEP_MAX_TURNS,
  TOXIC_MAX_COUNTER,
  type BattleState,
} from '@pokeworld/core';

/**
 * The serializable battle state's public bounds. Property tests and the
 * full-roster integration sweep assert these after every generated turn so a
 * handler cannot corrupt HP, PP, stat stages, or field layers.
 */
export function assertBattleStateInvariants(state: BattleState): void {
  expect(JSON.parse(JSON.stringify(state))).toEqual(state);
  for (const side of ['player', 'opponent'] as const) {
    const sideState = state[side];
    expect(sideState.activeIndex).toBeGreaterThanOrEqual(0);
    expect(sideState.activeIndex).toBeLessThan(sideState.party.length);
    for (const combatant of sideState.party) {
      expect(Number.isInteger(combatant.hp)).toBe(true);
      expect(combatant.hp).toBeGreaterThanOrEqual(0);
      expect(combatant.hp).toBeLessThanOrEqual(combatant.maxHp);
      expect(combatant.fainted).toBe(combatant.hp === 0);
      for (const move of combatant.moves) {
        expect(Number.isInteger(move.pp)).toBe(true);
        expect(move.pp).toBeGreaterThanOrEqual(0);
        expect(move.pp).toBeLessThanOrEqual(move.maxPp);
      }
      for (const stage of Object.values(combatant.statStages)) {
        expect(stage).toBeGreaterThanOrEqual(MIN_STAT_STAGE);
        expect(stage).toBeLessThanOrEqual(MAX_STAT_STAGE);
      }
      expect(combatant.sleepTurns).toBeGreaterThanOrEqual(0);
      expect(combatant.sleepTurns).toBeLessThanOrEqual(SLEEP_MAX_TURNS);
      expect(combatant.toxicCounter).toBeGreaterThanOrEqual(0);
      expect(combatant.toxicCounter).toBeLessThanOrEqual(TOXIC_MAX_COUNTER);
    }
    for (const [hazard, maximum] of Object.entries(HAZARD_MAX_LAYERS)) {
      const layers =
        sideState.hazards[hazard as keyof typeof sideState.hazards];
      expect(layers).toBeGreaterThanOrEqual(0);
      expect(layers).toBeLessThanOrEqual(maximum);
    }
  }
}
