import { z } from 'zod';
import { speciesIdSchema } from './species';

export const STARTERS_FAMILY_ID = 'starters' as const;
export const STARTER_SELECTION_FAMILY_ID = 'starter-selection' as const;
export const STARTER_SELECTION_RECORD_ID = 'default' as const;
export const STARTER_POOL_COUNT = 312 as const;

/** One starter-eligible species in the design pool. Rules never live here. */
export const starterPoolEntrySchema = z.strictObject({
  id: speciesIdSchema,
});
export type StarterPoolEntry = z.infer<typeof starterPoolEntrySchema>;

/**
 * The selection is configuration over the fixed pool: `all` serves M2's full
 * pool and `subset` isolates M1's slice pool without editing the 312 records.
 */
export const starterSelectionConfigSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('all') }),
  z.strictObject({
    kind: z.literal('subset'),
    speciesIds: z
      .array(speciesIdSchema)
      .min(1)
      .refine(
        (ids) => new Set(ids).size === ids.length,
        { message: 'Starter subset species ids must be unique.' },
      ),
  }),
]);
export type StarterSelectionConfig = z.infer<typeof starterSelectionConfigSchema>;

export const starterSelectionRecordSchema = z.strictObject({
  id: z.literal(STARTER_SELECTION_RECORD_ID),
  selection: starterSelectionConfigSchema,
});
export type StarterSelectionRecord = z.infer<
  typeof starterSelectionRecordSchema
>;

/**
 * Resolves the configured starter selection against a fixed pool. Unknown
 * species fail loudly; the pool itself is never rewritten.
 */
export function selectStarterPool(
  pool: readonly StarterPoolEntry[],
  config: StarterSelectionConfig,
): StarterPoolEntry[] {
  if (config.kind === 'all') return [...pool];
  const byId = new Map(pool.map((entry) => [entry.id, entry] as const));
  return config.speciesIds.map((speciesId) => {
    const entry = byId.get(speciesId);
    if (entry === undefined) {
      throw new Error(
        `Starter selection names species "${speciesId}" which is not in the pool.`,
      );
    }
    return entry;
  });
}
