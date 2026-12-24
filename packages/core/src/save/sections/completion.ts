import { z } from 'zod';
import { completionMarkIdSchema } from '../../content/records/quests';

/**
 * The three permanent marks (main quest, Champion, Pokédex Complete) plus the
 * credits-seen flag. Marks are only ever added; the load invariant refuses a
 * duplicate, never a reordering.
 */
export const completionStateSchema = z.strictObject({
  marks: z
    .array(completionMarkIdSchema)
    .refine((marks) => new Set(marks).size === marks.length, {
      message: 'A completion mark may only be set once.',
    }),
  creditsSeen: z.boolean(),
});
export type CompletionState = z.infer<typeof completionStateSchema>;

export const NEW_GAME_COMPLETION: CompletionState = Object.freeze({
  marks: [],
  creditsSeen: false,
});
