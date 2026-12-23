import { z } from 'zod';
import { speciesIdSchema } from './species';
import { itemIdSchema } from './items';

export const LIMITS_FAMILY_ID = 'limits' as const;
export const LIMIT_RECORD_KINDS = ['item', 'form-alternative'] as const;
export type SaveLimitKind = (typeof LIMIT_RECORD_KINDS)[number];

const limitIdSchema = speciesIdSchema;

const uniqueItemIdsSchema = z
  .array(itemIdSchema)
  .min(1)
  .refine(
    (ids) => new Set(ids).size === ids.length,
    { message: 'Item limit ids must be unique.' },
  );

/**
 * One per-save limit over items. Grouping several item ids in one record
 * pools them under a single counter (the two Kubfu Scrolls are one choice).
 */
export const itemLimitRecordSchema = z.strictObject({
  id: limitIdSchema,
  kind: z.literal('item'),
  itemIds: uniqueItemIdsSchema,
  limit: z.number().int().positive(),
});
export type ItemSaveLimit = z.infer<typeof itemLimitRecordSchema>;

/** A per-save alternative between two forms of the same unique species. */
export const formAlternativeLimitRecordSchema = z.strictObject({
  id: limitIdSchema,
  kind: z.literal('form-alternative'),
  baseFormKey: speciesIdSchema,
  alternativeFormKey: speciesIdSchema,
  limit: z.number().int().positive(),
});
export type FormAlternativeSaveLimit = z.infer<
  typeof formAlternativeLimitRecordSchema
>;

export const saveLimitRecordSchema = z.discriminatedUnion('kind', [
  itemLimitRecordSchema,
  formAlternativeLimitRecordSchema,
]);
export type SaveLimitRecord = z.infer<typeof saveLimitRecordSchema>;
