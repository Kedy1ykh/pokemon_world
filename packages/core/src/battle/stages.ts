import type { BattleStatKey, BattleStatStages } from './types';

export const MIN_STAT_STAGE = -6;
export const MAX_STAT_STAGE = 6;

export const BATTLE_STAT_KEYS: readonly BattleStatKey[] = [
  'atk',
  'def',
  'spa',
  'spd',
  'spe',
  'accuracy',
  'evasion',
];

export function emptyStatStages(): BattleStatStages {
  return {
    atk: 0,
    def: 0,
    spa: 0,
    spd: 0,
    spe: 0,
    accuracy: 0,
    evasion: 0,
  };
}

export function clampStage(stage: number): number {
  return Math.max(MIN_STAT_STAGE, Math.min(MAX_STAT_STAGE, stage));
}

/** Gen IX stage multiplier for Attack, Defense, Sp. Atk, Sp. Def, and Speed. */
export function statStageMultiplier(stage: number): number {
  const clamped = clampStage(stage);
  return clamped >= 0 ? (2 + clamped) / 2 : 2 / (2 - clamped);
}

/** Gen IX stage multiplier for accuracy and evasion. */
export function accuracyStageMultiplier(stage: number): number {
  const clamped = clampStage(stage);
  return clamped >= 0 ? (3 + clamped) / 3 : 3 / (3 - clamped);
}

/** Applies a non-zero delta and returns the clamped resulting stage. */
export function applyStageDelta(current: number, delta: number): number {
  return clampStage(current + delta);
}

export const STAT_LABELS: Readonly<Record<BattleStatKey, string>> = {
  atk: 'Attack',
  def: 'Defense',
  spa: 'Sp. Atk',
  spd: 'Sp. Def',
  spe: 'Speed',
  accuracy: 'accuracy',
  evasion: 'evasion',
};

export function statLabel(stat: BattleStatKey): string {
  return STAT_LABELS[stat];
}

export function statStageMessage(
  name: string,
  stat: BattleStatKey,
  actualDelta: number,
  blockedByCap: boolean,
): string {
  const label = statLabel(stat);
  if (actualDelta === 0) {
    return blockedByCap
      ? `${name}'s ${label} won't go any higher!`
      : `${name}'s ${label} won't go any lower!`;
  }
  if (actualDelta >= 2) return `${name}'s ${label} rose sharply!`;
  if (actualDelta === 1) return `${name}'s ${label} rose!`;
  if (actualDelta <= -2) return `${name}'s ${label} fell sharply!`;
  return `${name}'s ${label} fell!`;
}
