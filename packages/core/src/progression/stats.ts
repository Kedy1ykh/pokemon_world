import { calculateStatsFromBaseStats } from '../battle/stats';
import type { BattleStats } from '../battle/types';
import type { PokemonInstance } from '../save/records';
import type { ProgressionContent } from './types';

export interface InstanceStats {
  readonly stats: BattleStats;
  readonly maxHp: number;
}

/**
 * Recompute the combat stats of an owned instance from its current form,
 * level, nature, and the accepted flat IV/EV inputs. Stats other than max HP
 * are derived and never stored.
 */
export function calculateInstanceStats(
  instance: PokemonInstance,
  content: ProgressionContent,
): InstanceStats {
  const form = content.forms[instance.formKey];
  if (form === undefined) {
    throw new Error(`Unknown form "${instance.formKey}".`);
  }
  return calculateStatsFromBaseStats({
    baseStats: form.baseStats,
    level: instance.level,
    natureId: instance.nature,
    natures: content.natures,
    rules: content.rules,
  });
}

export function maxHpForInstance(
  instance: PokemonInstance,
  content: ProgressionContent,
): number {
  return calculateInstanceStats(instance, content).maxHp;
}

/**
 * #44 HP growth: a max-HP rise also raises current HP by the same amount so
 * damage taken stays constant; a fainted Pokémon stays fainted; current HP is
 * clamped to the new maximum.
 */
export function applyMaxHpChange(
  currentHp: number,
  oldMaxHp: number,
  newMaxHp: number,
): number {
  if (currentHp <= 0) return 0;
  const growth = Math.max(0, newMaxHp - oldMaxHp);
  return Math.min(newMaxHp, currentHp + growth);
}

