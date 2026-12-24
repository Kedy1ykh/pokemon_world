import type { GrowthRate } from '../content/records/species';

/**
 * The canonical Gen IX growth-rate curves plus the awarded-experience formula
 * and the always-on Exp. Share split. Level 1 is always zero experience.
 */
export function experienceForLevel(growthRate: GrowthRate, level: number): number {
  if (!Number.isInteger(level) || level < 1 || level > 100) {
    throw new RangeError('Levels run from 1 to 100.');
  }
  if (level === 1) return 0;
  const n = level;
  const n3 = n * n * n;
  switch (growthRate) {
    case 'fast':
      return Math.floor((4 * n3) / 5);
    case 'medium-fast':
      return n3;
    case 'medium-slow':
      return Math.max(0, Math.floor((6 * n3) / 5 - 15 * n * n + 100 * n - 140));
    case 'slow':
      return Math.floor((5 * n3) / 4);
    case 'erratic':
      if (n <= 50) return Math.floor((n3 * (100 - n)) / 50);
      if (n <= 68) return Math.floor((n3 * (150 - n)) / 100);
      if (n <= 98) {
        return Math.floor(
          (n3 * Math.floor((1911 - 10 * n) / 3)) / 500,
        );
      }
      return Math.floor((n3 * (160 - n)) / 100);
    case 'fluctuating':
      if (n < 15) {
        return Math.floor((n3 * (Math.floor((n + 1) / 3) + 24)) / 50);
      }
      if (n <= 36) return Math.floor((n3 * (n + 14)) / 50);
      return Math.floor((n3 * (Math.floor(n / 2) + 32)) / 50);
  }
}

export interface ExperienceGainInput {
  readonly baseExperience: number;
  readonly defeatedLevel: number;
  /** Trainer battles multiply the base award by 1.5. */
  readonly trainerBattle?: boolean;
}

/**
 * The full award for one defeated opponent before the party split:
 * `floor(baseExperience * defeatedLevel / 5)`, then ×1.5 for a trainer battle,
 * rounded down.
 */
export function experienceGainForDefeat(input: ExperienceGainInput): number {
  if (
    !Number.isInteger(input.baseExperience) ||
    input.baseExperience < 0 ||
    !Number.isInteger(input.defeatedLevel) ||
    input.defeatedLevel < 1
  ) {
    throw new RangeError('A defeated opponent needs a valid base experience and level.');
  }
  const base = Math.floor(
    (input.baseExperience * input.defeatedLevel) / 5,
  );
  return input.trainerBattle === true ? Math.floor((base * 3) / 2) : base;
}

/** Always-on Exp. Share: participants 100%, other conscious members 50%. */
export function expShareGain(fullGain: number, participant: boolean): number {
  return participant ? fullGain : Math.floor(fullGain / 2);
}
