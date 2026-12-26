import { z } from 'zod';
import {
  beatIdSchema,
  questIdSchema,
} from '../../content/records/quests';

export const QUEST_SAVE_STATUSES = ['active', 'complete'] as const;
export const questSaveStatusSchema = z.enum(QUEST_SAVE_STATUSES);
export type QuestSaveStatus = z.infer<typeof questSaveStatusSchema>;

/**
 * One discovered quest: its status and current beat. Absence means
 * undiscovered; objective progress, journal prose and failure counters are
 * derived and never stored.
 */
export const questSaveEntrySchema = z.strictObject({
  status: questSaveStatusSchema,
  beatId: beatIdSchema,
});
export type QuestSaveEntry = z.infer<typeof questSaveEntrySchema>;

export const questStateSchema = z.record(questIdSchema, questSaveEntrySchema);
export type QuestStateMap = z.infer<typeof questStateSchema>;

export const EMPTY_QUESTS: QuestStateMap = Object.freeze({});
