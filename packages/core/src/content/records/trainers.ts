import { z } from 'zod';
import {
  itemIdSchema,
  ROSTER_TIERS,
  ROSTER_VARIANTS,
  speciesIdSchema,
  trainerClassIdSchema,
} from './quests';

export const TRAINER_CLASSES_FAMILY_ID = 'trainer-classes' as const;
export const TRAINER_ROSTERS_FAMILY_ID = 'trainer-rosters' as const;
export const TRAINER_CLASS_SCHEMA_VERSION = 1 as const;
export const TRAINER_ROSTER_SCHEMA_VERSION = 1 as const;

/** The neutral nature every ordinary-trainer member uses (#40). */
export const ORDINARY_TRAINER_NATURE_ID = 'hardy' as const;
/** Base roster level = zone band high - 2; rematch = zone band high (#40). */
export const ORDINARY_TRAINER_BASE_LEVEL_OFFSET = 2 as const;

/**
 * One ordinary trainer class: its shared presentation metadata and roster
 * model, exactly as accepted in #40. The class carries no per-instance art or
 * dialogue; a placement references the class for its sprites.
 */
export const trainerClassRecordSchema = z.strictObject({
  id: trainerClassIdSchema,
  name: z.string().min(1),
  role: z.string().min(1),
  flavor: z.string().min(1),
  presentation: z.string().min(1),
  rosterModel: z.string().min(1),
  notes: z.string().min(1),
});
export type TrainerClassRecord = z.infer<typeof trainerClassRecordSchema>;

/**
 * One roster row. Species are default forms, so only the species id is
 * authored. Moves, ability, and nature are derived at runtime from the battle
 * level (#40); the ace's held item is authored here.
 */
export const trainerRosterRowSchema = z.strictObject({
  speciesId: speciesIdSchema,
  heldItemId: itemIdSchema.optional(),
});
export type TrainerRosterRow = z.infer<typeof trainerRosterRowSchema>;

/**
 * One class/tier/variant roster. The tier picks the wild-zone group and the
 * variant picks the level rule; the rows are ordered, with the ace last.
 */
export const trainerRosterRecordSchema = z.strictObject({
  id: z.string().min(1),
  classId: trainerClassIdSchema,
  tier: z.enum(ROSTER_TIERS),
  variant: z.enum(ROSTER_VARIANTS),
  rows: z.array(trainerRosterRowSchema).min(2).max(4),
});
export type TrainerRosterRecord = z.infer<typeof trainerRosterRecordSchema>;

/** The natural roster key used by quests and the runtime catalog. */
export function trainerRosterKey(
  classId: string,
  tier: (typeof ROSTER_TIERS)[number],
  variant: (typeof ROSTER_VARIANTS)[number],
): string {
  return `${classId}/${tier}/${variant}`;
}
