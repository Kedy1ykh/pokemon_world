import { z } from 'zod';
import {
  itemIdSchema,
  objectIdSchema,
  ROSTER_TIERS,
  ROSTER_VARIANTS,
  speciesIdSchema,
  subAreaIdSchema,
  trainerClassIdSchema,
  zoneIdSchema,
} from './quests';

export const TRAINER_CLASSES_FAMILY_ID = 'trainer-classes' as const;
export const TRAINER_ROSTERS_FAMILY_ID = 'trainer-rosters' as const;
export const TRAINER_PLACEMENTS_FAMILY_ID = 'trainer-placements' as const;
export const TRAINER_CLASS_SCHEMA_VERSION = 1 as const;
export const TRAINER_ROSTER_SCHEMA_VERSION = 1 as const;
export const TRAINER_PLACEMENT_SCHEMA_VERSION = 1 as const;

const kebabId = z.string().regex(/^[a-z][a-z0-9-]*$/, 'expected a kebab-case id');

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

/**
 * The shared overworld sprite asset for a trainer class (#40). Classes carry
 * no per-instance art: every placed ordinary trainer of a class uses this one
 * sprite, matching the art manifest's class sprite id.
 */
export function trainerClassSpriteId(classId: string): string {
  return `sprite:trainer-class-${classId}`;
}

/**
 * One placed ordinary trainer. The placement is the stable flag namespace for
 * its base/rematch flags; the object id binds the map NPC that opens the
 * battle through the `world.trainer` interaction. The tier is the zone's
 * ordinary-trainer tier, and levels, items, moves, ability, and nature derive
 * from the tier roster and the ordinary-trainer rules.
 */
export const trainerPlacementRecordSchema = z.strictObject({
  id: kebabId,
  zoneId: zoneIdSchema,
  subAreaId: subAreaIdSchema,
  objectId: objectIdSchema,
  trainerClassId: trainerClassIdSchema,
  tier: z.enum(ROSTER_TIERS),
});
export type TrainerPlacementRecord = z.infer<typeof trainerPlacementRecordSchema>;
