import { z } from 'zod';

export const BASE_TABLE_FAMILY_IDS = {
  types: 'types',
  typeChart: 'type-chart',
  natures: 'natures',
  battleRules: 'battle-rules',
} as const;

export const TYPE_IDS = [
  'normal',
  'fighting',
  'flying',
  'poison',
  'ground',
  'rock',
  'bug',
  'ghost',
  'steel',
  'fire',
  'water',
  'grass',
  'electric',
  'psychic',
  'ice',
  'dragon',
  'dark',
  'fairy',
] as const;

export type TypeId = (typeof TYPE_IDS)[number];
export const typeIdSchema = z.enum(TYPE_IDS);

export const typeRecordSchema = z.object({
  id: typeIdSchema,
  name: z.string().min(1),
});
export type TypeRecord = z.infer<typeof typeRecordSchema>;

export const typeEffectivenessSchema = z.union([
  z.literal(0),
  z.literal(0.5),
  z.literal(1),
  z.literal(2),
]);
export type TypeEffectiveness = z.infer<typeof typeEffectivenessSchema>;

export const typeChartRowSchema = z.object({
  id: typeIdSchema,
  multipliers: z.partialRecord(typeIdSchema, typeEffectivenessSchema),
});
export type TypeChartRow = z.infer<typeof typeChartRowSchema>;
export type TypeChart = Readonly<Record<TypeId, TypeChartRow>>;

export const STAT_IDS = ['atk', 'def', 'spa', 'spd', 'spe'] as const;
export type StatId = (typeof STAT_IDS)[number];
export const statIdSchema = z.enum(STAT_IDS);

export const natureSchema = z.object({
  id: z.string().regex(/^[a-z][a-z0-9-]*$/),
  name: z.string().min(1),
  increasedStat: statIdSchema.nullable(),
  decreasedStat: statIdSchema.nullable(),
});
export type Nature = z.infer<typeof natureSchema>;

export const BATTLE_RULES_ID = 'gen-ix' as const;

export const battleRulesSchema = z.object({
  id: z.literal(BATTLE_RULES_ID),
  generation: z.literal(9),
  format: z.literal('singles'),
  levelCap: z.number().int().positive(),
  stats: z.object({
    ivs: z.number().int().nonnegative(),
    evs: z.number().int().nonnegative(),
  }),
  expShare: z.object({
    alwaysOn: z.boolean(),
    shares: z.object({
      participant: z.number().nonnegative(),
      other: z.number().nonnegative(),
      fainted: z.number().nonnegative(),
    }),
  }),
  friendship: z.object({
    starting: z.number().int().nonnegative(),
    perLevel: z.number().int().nonnegative(),
    perBattle: z.number().int().nonnegative(),
  }),
  obedienceCap: z.number().int().positive().nullable(),
  catch: z.object({
    formula: z.string().min(1),
    inputs: z.array(z.string().min(1)).min(1),
    shakeChecks: z.number().int().positive(),
    criticalCapture: z.boolean(),
    pity: z.boolean(),
  }),
});
export type BattleRules = z.infer<typeof battleRulesSchema>;
