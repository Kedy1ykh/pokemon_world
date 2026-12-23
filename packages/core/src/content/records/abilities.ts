import { z } from 'zod';

export const ABILITY_FAMILY_ID = 'abilities' as const;

const abilityIdSchema = z.string().regex(/^[a-z][a-z0-9-]*$/);

/**
 * An ability record carries its game-owned identity and exactly one of a
 * handler id or an explicit inert-in-singles marker. Showdown callback bodies
 * are never stored.
 */
export const abilityRecordSchema = z
  .strictObject({
    id: abilityIdSchema,
    name: z.string().min(1),
    handlerId: abilityIdSchema.optional(),
    inertInSingles: z.literal(true).optional(),
  })
  .superRefine((record, context) => {
    const hasHandler = record.handlerId !== undefined;
    const hasInertMarker = record.inertInSingles !== undefined;
    if (hasHandler === hasInertMarker) {
      context.addIssue({
        code: 'custom',
        path: hasHandler ? ['inertInSingles'] : ['handlerId'],
        message:
          'An ability must declare exactly one of handlerId or inertInSingles.',
      });
    }
  });
export type AbilityRecord = z.infer<typeof abilityRecordSchema>;
