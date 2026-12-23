import { z } from 'zod';
import { learnsetIdSchema } from './learnsets';
import { speciesIdSchema } from './species';

/**
 * Lightweight boot index families. The detail families (`species`, `forms`)
 * stay lazy outside the first-hour belt; these indexes carry only the identity
 * facts needed to resolve a slug, dex number, form key, and learnset id.
 */
export const SPECIES_INDEX_FAMILY_ID = 'species-index' as const;
export const FORM_INDEX_FAMILY_ID = 'form-index' as const;
export const CONTENT_INDEX_SCHEMA_VERSION = 1 as const;

const uniqueFormKeysSchema = z
  .array(speciesIdSchema)
  .min(1)
  .refine((keys) => new Set(keys).size === keys.length, {
    message: 'Species index form keys must be unique.',
  });

export const speciesIndexRecordSchema = z.strictObject({
  id: speciesIdSchema,
  dexNumber: z.number().int().positive(),
  name: z.string().min(1),
  generation: z.number().int().min(1).max(9),
  defaultFormKey: speciesIdSchema,
  formKeys: uniqueFormKeysSchema,
});
export type SpeciesIndexRecord = z.infer<typeof speciesIndexRecordSchema>;

const genderLearnsetIdsSchema = z
  .strictObject({
    male: learnsetIdSchema.optional(),
    female: learnsetIdSchema.optional(),
  })
  .refine(
    (ids) => ids.male !== undefined || ids.female !== undefined,
    { message: 'A form index gender mapping must name at least one gender.' },
  );
export type FormIndexGenderLearnsetIds = z.infer<typeof genderLearnsetIdsSchema>;

export const formIndexRecordSchema = z.strictObject({
  key: speciesIdSchema,
  speciesId: speciesIdSchema,
  label: z.string().min(1),
  learnsetId: learnsetIdSchema.optional(),
  genderLearnsetIds: genderLearnsetIdsSchema.optional(),
});
export type FormIndexRecord = z.infer<typeof formIndexRecordSchema>;
