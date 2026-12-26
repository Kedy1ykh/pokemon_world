import { accuracyStageMultiplier } from './stages';

/**
 * Final accuracy percentage for a move. A null base accuracy never misses.
 * Accuracy and evasion stages are applied, then the percentage is clamped to
 * 0-100 and floored; stage bonuses can therefore guarantee a hit.
 */
export function moveAccuracyChance(
  baseAccuracy: number | null,
  accuracyStage: number,
  evasionStage: number,
): number {
  if (baseAccuracy === null) return 100;
  const chance =
    (baseAccuracy * accuracyStageMultiplier(accuracyStage)) /
    accuracyStageMultiplier(evasionStage);
  return Math.max(0, Math.min(100, Math.floor(chance)));
}
