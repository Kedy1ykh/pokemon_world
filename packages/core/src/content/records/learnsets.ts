import { z } from 'zod';

export const LEARNSET_FAMILY_ID = 'learnsets' as const;

/**
 * The accepted learnset methods. Showdown's event (`S`) and Dream World (`D`)
 * rows never reach canonical data, so neither appears here.
 */
export const LEARNSET_METHOD_IDS = [
  'level-up',
  'machine',
  'egg',
  'tutor',
  'reminder',
  'virtual-console',
] as const;
export type LearnsetMethodId = (typeof LEARNSET_METHOD_IDS)[number];
export const learnsetMethodIdSchema = z.enum(LEARNSET_METHOD_IDS);

export const learnsetIdSchema = z.string().regex(/^[a-z][a-z0-9-]*$/);
export type LearnsetId = z.infer<typeof learnsetIdSchema>;

const moveIdSchema = z.string().regex(/^[a-z][a-z0-9-]*$/);

/**
 * One learned move and its methods. `level-up` carries a level; every other
 * method is a boolean flag. The canonical pipeline validates that only the
 * admitted method names, legal levels, and true flags are present, so this
 * schema accepts the raw method map shape the validator reports on.
 */
export const learnsetMethodsSchema = z
  .record(z.string().min(1), z.union([z.boolean(), z.number().int()]))
  .refine((methods) => Object.keys(methods).length > 0, {
    message: 'A learnset entry needs at least one method.',
  });
export type LearnsetMethods = z.infer<typeof learnsetMethodsSchema>;

export const learnsetEntrySchema = z.strictObject({
  moveId: moveIdSchema,
  methods: learnsetMethodsSchema,
});
export type LearnsetEntry = z.infer<typeof learnsetEntrySchema>;

export const learnsetRecordSchema = z.strictObject({
  id: learnsetIdSchema,
  /**
   * The latest Showdown generation contributing admitted substantive rows.
   * Later virtual-console-only rows may also be attached to the record.
   */
  generation: z.number().int().min(1).max(9),
  entries: z.array(learnsetEntrySchema),
});
export type LearnsetRecord = z.infer<typeof learnsetRecordSchema>;
