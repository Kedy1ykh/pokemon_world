import { z } from 'zod';
import { badgeIdSchema } from '../../save/sections/progress';
import {
  abilityIdSchema,
  castIdSchema,
  formKeySchema,
  itemIdSchema,
  moveIdSchema,
  objectIdSchema,
  speciesIdSchema,
  subAreaIdSchema,
  zoneIdSchema,
} from './quests';

export const GYMS_FAMILY_ID = 'gyms' as const;
export const GYM_SCHEMA_VERSION = 1 as const;

const kebabId = z.string().regex(/^[a-z][a-z0-9-]*$/, 'expected a kebab-case id');

/**
 * One fixed roster member. Every value is authored: the level, the ability
 * (which must be on the form), the nature, the held item, and the four
 * level-up-legal moves. The pipeline validates each against canonical
 * content, so a trainer never carries data the battle engine cannot resolve.
 */
export const gymRosterMemberSchema = z
  .strictObject({
    speciesId: speciesIdSchema,
    formKey: formKeySchema,
    level: z.number().int().min(1).max(100),
    abilityId: abilityIdSchema,
    natureId: kebabId,
    heldItemId: itemIdSchema.optional(),
    moves: z
      .array(moveIdSchema)
      .min(1)
      .max(4)
      .refine((moves) => new Set(moves).size === moves.length, {
        message: 'A roster member lists the same move more than once.',
      }),
  })
  .strict();
export type GymRosterMember = z.infer<typeof gymRosterMemberSchema>;

/** The authored Boss AI plan for a gym battle (mirrors BossBattlePlan). */
export const gymBattlePlanSchema = z.strictObject({
  openingMoveId: moveIdSchema.optional(),
  preferredMoveIds: z.array(moveIdSchema).optional(),
  healingItemIds: z.array(itemIdSchema).optional(),
  healBelowHpFraction: z.number().min(0).max(1).optional(),
  switchWhenHpBelowFraction: z.number().min(0).max(1).optional(),
  switchToPartyIndex: z.number().int().nonnegative().optional(),
  lookahead: z.boolean().optional(),
});
export type GymBattlePlan = z.infer<typeof gymBattlePlanSchema>;

/**
 * One authored gym: its site binding, leader, badge, fixed roster, and Boss
 * plan. The gym is ordinary content: the slice root and the generic pipeline
 * validator resolve it by its id with no slice-only code path.
 */
export const gymRecordSchema = z.strictObject({
  id: kebabId,
  name: z.string().min(1),
  zoneId: zoneIdSchema,
  subAreaId: subAreaIdSchema,
  /** The in-map NPC/site object whose world.gym interaction opens the gym. */
  objectId: objectIdSchema,
  leader: z.strictObject({
    trainerName: z.string().min(1),
    castId: castIdSchema,
  }),
  badgeId: badgeIdSchema,
  roster: z.array(gymRosterMemberSchema).min(3).max(5),
  ai: z.strictObject({
    tier: z.literal('boss'),
    plan: gymBattlePlanSchema,
  }),
});
export type GymRecord = z.infer<typeof gymRecordSchema>;
