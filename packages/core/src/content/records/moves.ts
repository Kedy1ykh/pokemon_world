import { z } from 'zod';
import { typeIdSchema } from './base-tables';

export const MOVE_FAMILY_ID = 'moves' as const;

export const MOVE_CATEGORIES = ['physical', 'special', 'status'] as const;
export type MoveCategory = (typeof MOVE_CATEGORIES)[number];
export const moveCategorySchema = z.enum(MOVE_CATEGORIES);

/** The closed target vocabulary declared by Showdown's Gen IX move data. */
export const MOVE_TARGETS = [
  'adjacent-ally-or-self',
  'adjacent-foe',
  'all',
  'all-adjacent',
  'all-adjacent-foes',
  'allies',
  'ally-side',
  'ally-team',
  'any',
  'foe-side',
  'normal',
  'random-normal',
  'scripted',
  'self',
] as const;
export type MoveTarget = (typeof MOVE_TARGETS)[number];
export const moveTargetSchema = z.enum(MOVE_TARGETS);

/** Battle flags carried by Showdown move data; always stored sorted. */
export const MOVE_FLAG_IDS = [
  'allyanim',
  'bite',
  'bullet',
  'bypasssub',
  'cantusetwice',
  'charge',
  'contact',
  'dance',
  'defrost',
  'distance',
  'failcopycat',
  'failencore',
  'failinstruct',
  'failmefirst',
  'failmimic',
  'futuremove',
  'gravity',
  'heal',
  'metronome',
  'minimize',
  'mirror',
  'mustpressure',
  'noassist',
  'nonsky',
  'noparentalbond',
  'nosketch',
  'nosleeptalk',
  'pledgecombo',
  'powder',
  'protect',
  'pulse',
  'punch',
  'recharge',
  'reflectable',
  'slicing',
  'snatch',
  'sound',
  'wind',
] as const;
export type MoveFlag = (typeof MOVE_FLAG_IDS)[number];
export const moveFlagSchema = z.enum(MOVE_FLAG_IDS);

export const MOVE_STATUS_CONDITIONS = [
  'brn',
  'par',
  'psn',
  'tox',
  'slp',
  'frz',
] as const;
export type MoveStatusCondition = (typeof MOVE_STATUS_CONDITIONS)[number];
export const moveStatusConditionSchema = z.enum(MOVE_STATUS_CONDITIONS);

export const MOVE_STAT_KEYS = [
  'atk',
  'def',
  'spa',
  'spd',
  'spe',
  'accuracy',
  'evasion',
] as const;
export type MoveStatKey = (typeof MOVE_STAT_KEYS)[number];

export const MOVE_WEATHERS = ['sun', 'rain', 'sandstorm', 'snow'] as const;
export type MoveWeather = (typeof MOVE_WEATHERS)[number];
export const moveWeatherSchema = z.enum(MOVE_WEATHERS);

export const MOVE_TERRAINS = ['electric', 'grassy', 'misty', 'psychic'] as const;
export type MoveTerrain = (typeof MOVE_TERRAINS)[number];
export const moveTerrainSchema = z.enum(MOVE_TERRAINS);

export const MOVE_HAZARDS = [
  'stealth-rock',
  'spikes',
  'toxic-spikes',
  'sticky-web',
] as const;
export type MoveHazard = (typeof MOVE_HAZARDS)[number];
export const moveHazardSchema = z.enum(MOVE_HAZARDS);

export const MOVE_SCREENS = ['reflect', 'light-screen', 'aurora-veil'] as const;
export type MoveScreen = (typeof MOVE_SCREENS)[number];
export const moveScreenSchema = z.enum(MOVE_SCREENS);

const moveIdSchema = z.string().regex(/^[a-z][a-z0-9-]*$/);
const stageValueSchema = z
  .number()
  .int()
  .min(-6)
  .max(6)
  .refine((value) => value !== 0, {
    message: 'A stat stage change must be non-zero.',
  });

export const moveStageBoostsSchema = z
  .strictObject({
    atk: stageValueSchema.optional(),
    def: stageValueSchema.optional(),
    spa: stageValueSchema.optional(),
    spd: stageValueSchema.optional(),
    spe: stageValueSchema.optional(),
    accuracy: stageValueSchema.optional(),
    evasion: stageValueSchema.optional(),
  })
  .refine((boosts) => Object.keys(boosts).length > 0, {
    message: 'A stat stage effect must change at least one stat.',
  });
export type MoveStageBoosts = z.infer<typeof moveStageBoostsSchema>;

const moveFractionSchema = z
  .tuple([z.number().int().positive(), z.number().int().positive()])
  .refine(([numerator, denominator]) => numerator <= denominator, {
    message: 'A move fraction must not exceed one whole.',
  });

export const moveSecondarySchema = z
  .strictObject({
    chance: z.number().int().min(1).max(100),
    status: moveStatusConditionSchema.optional(),
    boosts: moveStageBoostsSchema.optional(),
    selfBoosts: moveStageBoostsSchema.optional(),
    flinch: z.literal(true).optional(),
  })
  .refine(
    (secondary) =>
      [secondary.status, secondary.boosts, secondary.selfBoosts, secondary.flinch].filter(
        (entry) => entry !== undefined,
      ).length === 1,
    {
      message: 'A secondary effect must carry exactly one effect.',
    },
  );
export type MoveSecondary = z.infer<typeof moveSecondarySchema>;

export const moveEffectSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('damage') }),
  z.strictObject({ kind: z.literal('status'), condition: moveStatusConditionSchema }),
  z.strictObject({ kind: z.literal('stat-stage'), boosts: moveStageBoostsSchema }),
  z.strictObject({ kind: z.literal('secondary'), secondary: moveSecondarySchema }),
  z.strictObject({ kind: z.literal('heal'), fraction: moveFractionSchema }),
  z.strictObject({ kind: z.literal('drain'), fraction: moveFractionSchema }),
  z.strictObject({ kind: z.literal('recoil'), fraction: moveFractionSchema }),
  z.strictObject({
    kind: z.literal('multi-hit'),
    min: z.number().int().min(1).max(10),
    max: z.number().int().min(1).max(10),
  }),
  z.strictObject({ kind: z.literal('weather'), weather: moveWeatherSchema }),
  z.strictObject({ kind: z.literal('terrain'), terrain: moveTerrainSchema }),
  z.strictObject({ kind: z.literal('hazard'), hazard: moveHazardSchema }),
  z.strictObject({ kind: z.literal('screen'), screen: moveScreenSchema }),
  z.strictObject({
    kind: z.literal('forced-switch'),
    direction: z.enum(['self', 'target']),
  }),
  z.strictObject({ kind: z.literal('self-switch') }),
  z.strictObject({ kind: z.literal('bespoke'), handlerId: moveIdSchema }),
]);
export type MoveEffect = z.infer<typeof moveEffectSchema>;

const moveFlagsSchema = z.array(moveFlagSchema).refine(
  (flags) => flags.every((flag, index) => index === 0 || flags[index - 1]! < flag),
  {
    message: 'Move flags must be sorted and unique.',
  },
);

export const moveRecordSchema = z.strictObject({
  id: moveIdSchema,
  name: z.string().min(1),
  type: typeIdSchema,
  category: moveCategorySchema,
  target: moveTargetSchema,
  basePower: z.number().int().nonnegative().nullable(),
  accuracy: z.number().int().min(1).max(100).nullable(),
  pp: z.number().int().positive(),
  priority: z.number().int().min(-7).max(7),
  critStage: z.number().int().min(0).max(6),
  flags: moveFlagsSchema,
  effect: moveEffectSchema,
});
export type MoveRecord = z.infer<typeof moveRecordSchema>;
