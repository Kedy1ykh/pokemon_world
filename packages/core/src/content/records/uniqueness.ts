import { z } from 'zod';
import { speciesIdSchema } from './species';

export const UNIQUE_SPECIES_FAMILY_ID = 'unique-species' as const;
export const VARIANT_FORMS_FAMILY_ID = 'variant-forms' as const;

const referenceIdSchema = speciesIdSchema;

export const uniqueSpeciesEvolutionRouteSchema = z.strictObject({
  outcomeId: referenceIdSchema,
  sourceFormKey: referenceIdSchema,
  targetFormKey: referenceIdSchema,
});
export type UniqueSpeciesEvolutionRoute = z.infer<
  typeof uniqueSpeciesEvolutionRouteSchema
>;

/**
 * One species-level unique slot per Legendary/Mythical species. `forms`
 * lists every admitted form because all of them share the single slot.
 */
export const uniqueSpeciesFactSchema = z.strictObject({
  id: referenceIdSchema,
  dexNumber: z.number().int().positive(),
  name: z.string().min(1),
  legendary: z.boolean(),
  mythical: z.boolean(),
  forms: z
    .array(referenceIdSchema)
    .min(1)
    .refine(
      (forms) => new Set(forms).size === forms.length,
      { message: 'Unique species forms must be unique.' },
    ),
  hasEvolutionRoute: z.boolean(),
  evolutionRoutes: z.array(uniqueSpeciesEvolutionRouteSchema),
});
export type UniqueSpeciesFact = z.infer<typeof uniqueSpeciesFactSchema>;

/** One of the 99 persistent forms that carries an optional variant flag. */
export const variantFormFactSchema = z.strictObject({
  id: referenceIdSchema,
  speciesId: referenceIdSchema,
  kind: z.enum(['regional', 'persistent']),
  alternativeTo: referenceIdSchema.optional(),
});
export type VariantFormFact = z.infer<typeof variantFormFactSchema>;
