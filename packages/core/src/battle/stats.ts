import type {
  BattleRules,
  FormBaseStats,
  FormRuntimeRecord,
  Nature,
  StatId,
} from '../content';
import { statStageMultiplier } from './stages';
import type { BattleStats } from './types';

export function natureMultiplier(nature: Nature, stat: StatId): number {
  if (nature.increasedStat === stat) return 1.1;
  if (nature.decreasedStat === stat) return 0.9;
  return 1;
}

export interface StatCalculationInput {
  form: FormRuntimeRecord;
  level: number;
  natureId: string;
  natures: Readonly<Record<string, Nature>>;
  rules: BattleRules;
}

export interface BaseStatCalculationInput {
  baseStats: FormBaseStats;
  level: number;
  natureId: string;
  natures: Readonly<Record<string, Nature>>;
  rules: BattleRules;
}

export interface CalculatedStats {
  stats: BattleStats;
  maxHp: number;
}

/**
 * Gen IX stat formula with the accepted flat 31 IVs / 0 EVs and all 25
 * natures. The level cap is enforced by battle creation, not silently here.
 */
export function calculateStatsFromBaseStats(
  input: BaseStatCalculationInput,
): CalculatedStats {
  const { baseStats, level, natureId, natures, rules } = input;
  const nature = natures[natureId];
  if (nature === undefined) {
    throw new Error(`Unknown nature "${natureId}".`);
  }
  const iv = rules.stats.ivs;
  const ev = rules.stats.evs;
  const base = baseStats;

  const maxHp =
    Math.floor(((2 * base.hp + iv + Math.floor(ev / 4)) * level) / 100) +
    level +
    10;

  const compute = (stat: StatId): number => {
    const raw = Math.floor(
      ((2 * base[stat] + iv + Math.floor(ev / 4)) * level) / 100,
    );
    return Math.floor((raw + 5) * natureMultiplier(nature, stat));
  };

  return {
    maxHp,
    stats: {
      atk: compute('atk'),
      def: compute('def'),
      spa: compute('spa'),
      spd: compute('spd'),
      spe: compute('spe'),
    },
  };
}

export function calculateCombatantStats(
  input: StatCalculationInput,
): CalculatedStats {
  return calculateStatsFromBaseStats({
    baseStats: input.form.baseStats,
    level: input.level,
    natureId: input.natureId,
    natures: input.natures,
    rules: input.rules,
  });
}

/** Applies a stat stage to a battle stat value. */
export function stagedStat(value: number, stage: number): number {
  return Math.floor(value * statStageMultiplier(stage));
}
