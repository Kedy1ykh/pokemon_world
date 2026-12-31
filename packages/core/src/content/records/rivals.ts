import { z } from 'zod';
import {
  castIdSchema,
  flagIdSchema,
  objectIdSchema,
  subAreaIdSchema,
  zoneIdSchema,
} from './quests';
import { gymRosterMemberSchema } from './gyms';

export const RIVAL_BATTLES_FAMILY_ID = 'rival-battles' as const;
export const RIVAL_BATTLE_SCHEMA_VERSION = 1 as const;

/** A rival battle's win flag lives under the world's rival namespace. */
export const RIVAL_WIN_FLAG_PREFIX = 'world.rival.' as const;
const RIVAL_WIN_FLAG_SUFFIX = '.won' as const;

/** Whether a flag is a rival battle's persistent win record. */
export function isRivalWinFlag(flagId: string): boolean {
  return (
    flagId.startsWith(RIVAL_WIN_FLAG_PREFIX) &&
    flagId.endsWith(RIVAL_WIN_FLAG_SUFFIX) &&
    flagId.length >
      RIVAL_WIN_FLAG_PREFIX.length + RIVAL_WIN_FLAG_SUFFIX.length
  );
}

/**
 * The accepted rival progression from #40: badge count, battle level, and
 * team size (fixed partners plus the rolled starter ace). The schedule is
 * fixed rules, not content ids; the records carry the cast, teams, and sites.
 */
export const RIVAL_BATTLE_MILESTONES = [
  { badgeCount: 0, level: 5, teamSize: 2 },
  { badgeCount: 2, level: 16, teamSize: 3 },
  { badgeCount: 4, level: 27, teamSize: 4 },
  { badgeCount: 6, level: 39, teamSize: 5 },
  { badgeCount: 8, level: 55, teamSize: 6 },
] as const;
export type RivalBattleMilestone = (typeof RIVAL_BATTLE_MILESTONES)[number];

const kebabId = z.string().regex(/^[a-z][a-z0-9-]*$/, 'expected a kebab-case id');

/**
 * One fixed partner on a rival's team. It carries the same authored member
 * facts as a gym roster member; the rolled starter ace is appended by the
 * battle resolver as the last slot and is never authored here.
 */
export const rivalBattlePartnerSchema = gymRosterMemberSchema;
export type RivalBattlePartner = z.infer<typeof rivalBattlePartnerSchema>;

/**
 * One authored rival battle: its rival, accepted milestone, site binding,
 * persistent win flag, Trainer AI, and fixed partner team. Every rival battle
 * is optional and has no rematch after its win; the win flag is the only
 * battle record and is never refreshed by resting.
 */
export const rivalBattleRecordSchema = z.strictObject({
  id: kebabId,
  castId: castIdSchema,
  trainerName: z.string().min(1),
  badgeCount: z.number().int().min(0).max(8),
  level: z.number().int().min(1).max(100),
  zoneId: zoneIdSchema,
  subAreaId: subAreaIdSchema,
  objectId: objectIdSchema,
  winFlag: flagIdSchema,
  ai: z.strictObject({
    tier: z.literal('trainer'),
  }),
  partners: z.array(rivalBattlePartnerSchema).min(1).max(5),
});
export type RivalBattleRecord = z.infer<typeof rivalBattleRecordSchema>;
