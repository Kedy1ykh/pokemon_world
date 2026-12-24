import type { TypeId } from '../content';
import type { BattleStatusId, BattleTerrain } from './types';

export const DEFAULT_TERRAIN_TURNS = 5;

export const TERRAIN_SET_MESSAGES: Readonly<Record<BattleTerrain, string>> = {
  electric: 'An electric current ran across the battlefield!',
  grassy: 'Grass grew to cover the battlefield!',
  misty: 'Mist swirled around the battlefield!',
  psychic: 'The battlefield got weird!',
};

export const TERRAIN_END_MESSAGES: Readonly<Record<BattleTerrain, string>> = {
  electric: 'The electricity disappeared from the battlefield.',
  grassy: 'The grass disappeared from the battlefield.',
  misty: 'The mist disappeared from the battlefield.',
  psychic: 'The weirdness disappeared from the battlefield.',
};

/** Grounded types ignore terrain and hazards. Flying is the only type rule. */
export function isTypeGrounded(types: readonly TypeId[]): boolean {
  return !types.includes('flying');
}

export function terrainPreventsStatus(
  terrain: BattleTerrain | null,
  status: BattleStatusId,
  grounded: boolean,
): boolean {
  if (!grounded) return false;
  if (terrain === 'misty') return true;
  if (terrain === 'electric' && status === 'slp') return true;
  return false;
}

export function terrainPreventsConfusion(
  terrain: BattleTerrain | null,
  grounded: boolean,
): boolean {
  return terrain === 'misty' && grounded;
}

export function terrainGrassHeal(
  terrain: BattleTerrain | null,
  grounded: boolean,
  maxHp: number,
): number {
  if (terrain !== 'grassy' || !grounded) return 0;
  return Math.max(1, Math.floor(maxHp / 16));
}

export function terrainBlocksPriority(
  terrain: BattleTerrain | null,
  targetGrounded: boolean,
): boolean {
  return terrain === 'psychic' && targetGrounded;
}

/** Grassy Terrain halves Bulldoze, Earthquake, and Magnitude for grounded users. */
export function terrainMovePowerMultiplier(
  terrain: BattleTerrain | null,
  moveId: string,
  attackerGrounded: boolean,
): number {
  if (terrain !== 'grassy' || !attackerGrounded) return 1;
  if (
    moveId === 'bulldoze' ||
    moveId === 'earthquake' ||
    moveId === 'magnitude'
  ) {
    return 0.5;
  }
  return 1;
}
