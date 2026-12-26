import { z } from 'zod';

export const SPECIES_FAMILY_ID = 'species' as const;

export const speciesIdSchema = z.string().regex(/^[a-z][a-z0-9-]*$/);

export const GROWTH_RATES = [
  'slow',
  'medium-fast',
  'fast',
  'medium-slow',
  'erratic',
  'fluctuating',
] as const;
export type GrowthRate = (typeof GROWTH_RATES)[number];
export const growthRateSchema = z.enum(GROWTH_RATES);

/**
 * A gender ratio is either absent (genderless) or a pair of fractions that
 * sum to one. PokeAPI's eighths become exact binary fractions.
 */
export const genderRatioSchema = z
  .strictObject({
    male: z.number().min(0).max(1),
    female: z.number().min(0).max(1),
  })
  .refine((ratio) => Math.abs(ratio.male + ratio.female - 1) < 1e-9, {
    message: 'A gender ratio must split one whole between male and female.',
  });
export type GenderRatio = z.infer<typeof genderRatioSchema>;

const speciesFormKeysSchema = z
  .array(speciesIdSchema)
  .min(1)
  .refine((keys) => new Set(keys).size === keys.length, {
    message: 'Species form keys must be unique.',
  });

export const speciesRecordSchema = z
  .strictObject({
    id: speciesIdSchema,
    dexNumber: z.number().int().positive(),
    name: z.string().min(1),
    generation: z.number().int().min(1).max(9),
    isLegendary: z.boolean(),
    isMythical: z.boolean(),
    isUltraBeast: z.boolean(),
    isParadox: z.boolean(),
    isBaby: z.boolean(),
    /**
     * True when the species can still evolve. Battle content adds this from
     * the evolution graph so Eviolite can read it; canonical species records
     * may omit it.
     */
    isNfe: z.boolean().optional(),
    growthRate: growthRateSchema,
    baseExperience: z.number().int().nonnegative(),
    catchRate: z.number().int().positive(),
    baseFriendship: z.number().int().nonnegative(),
    genderRatio: genderRatioSchema.nullable(),
    defaultFormKey: speciesIdSchema,
    formKeys: speciesFormKeysSchema,
  })
  .superRefine((species, context) => {
    if (species.formKeys[0] !== species.defaultFormKey) {
      context.addIssue({
        code: 'custom',
        path: ['formKeys', 0],
        message: 'The default form key must be the first ordered form key.',
      });
    }
    if (!species.formKeys.includes(species.defaultFormKey)) {
      context.addIssue({
        code: 'custom',
        path: ['defaultFormKey'],
        message: 'The default form key must be listed in formKeys.',
      });
    }
  });
export type SpeciesRecord = z.infer<typeof speciesRecordSchema>;
