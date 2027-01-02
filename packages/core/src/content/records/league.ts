import { z } from 'zod';
import {
  castIdSchema,
  flagIdSchema,
  objectIdSchema,
  subAreaIdSchema,
  zoneIdSchema,
} from './quests';
import { gymBattlePlanSchema, gymRosterMemberSchema } from './gyms';

export const LEAGUE_FAMILY_ID = 'league' as const;
export const LEAGUE_SCHEMA_VERSION = 1 as const;

/**
 * The accepted League gauntlet: four Elite Four Keepers followed by the
 * Champion. The same family also reserves the `field-lead` category for the
 * main quest's fixed Boss battle; League opponent counts only ever include the
 * two opponent categories below.
 */
export const LEAGUE_OPPONENT_CATEGORIES = ['elite-four', 'champion'] as const;
export type LeagueOpponentCategory = (typeof LEAGUE_OPPONENT_CATEGORIES)[number];
export const LEAGUE_CATEGORIES = [
  ...LEAGUE_OPPONENT_CATEGORIES,
  'field-lead',
] as const;
export type LeagueCategory = (typeof LEAGUE_CATEGORIES)[number];

/** Whether a category is a League opponent (Elite Four or Champion). */
export function isLeagueOpponentCategory(
  category: string,
): category is LeagueOpponentCategory {
  return (LEAGUE_OPPONENT_CATEGORIES as readonly string[]).includes(category);
}

/** A League battle's win flag lives under the world's League namespace. */
export const LEAGUE_WIN_FLAG_PREFIX = 'world.league.' as const;
const LEAGUE_WIN_FLAG_SUFFIX = '.won' as const;

/** Whether a flag is a League opponent's persistent win record. */
export function isLeagueWinFlag(flagId: string): boolean {
  return (
    flagId.startsWith(LEAGUE_WIN_FLAG_PREFIX) &&
    flagId.endsWith(LEAGUE_WIN_FLAG_SUFFIX) &&
    flagId.length >
      LEAGUE_WIN_FLAG_PREFIX.length + LEAGUE_WIN_FLAG_SUFFIX.length
  );
}

/**
 * The field-lead battle lives in the same family but keeps its own flag
 * namespace so no League opponent count or order rule can mistake it for a
 * gauntlet record.
 */
export const FIELD_LEAD_WIN_FLAG_PREFIX = 'world.field-lead.' as const;

/** Whether a flag is the field-lead battle's persistent win record. */
export function isFieldLeadWinFlag(flagId: string): boolean {
  return (
    flagId.startsWith(FIELD_LEAD_WIN_FLAG_PREFIX) &&
    flagId.endsWith(LEAGUE_WIN_FLAG_SUFFIX) &&
    flagId.length >
      FIELD_LEAD_WIN_FLAG_PREFIX.length + LEAGUE_WIN_FLAG_SUFFIX.length
  );
}

/**
 * League gauntlet state never gates a quest: the opponent win records and
 * the admission flag. The field-lead win record is main-quest progress and is
 * intentionally not part of this helper, so the main quest can read it.
 */
export function isLeagueStateFlag(flagId: string): boolean {
  return flagId.startsWith(LEAGUE_WIN_FLAG_PREFIX);
}

/**
 * The accepted gauntlet schedule from #40: fixed order, category, team size,
 * and level anchors. The Champion's team spans 68–70 with the ace at 70 last.
 */
export const LEAGUE_OPPONENT_SCHEDULE = [
  { order: 1, category: 'elite-four', teamSize: 5, minLevel: 55, maxLevel: 55 },
  { order: 2, category: 'elite-four', teamSize: 5, minLevel: 59, maxLevel: 59 },
  { order: 3, category: 'elite-four', teamSize: 5, minLevel: 63, maxLevel: 63 },
  { order: 4, category: 'elite-four', teamSize: 5, minLevel: 67, maxLevel: 67 },
  { order: 5, category: 'champion', teamSize: 6, minLevel: 68, maxLevel: 70 },
] as const;
export type LeagueOpponentSchedule = (typeof LEAGUE_OPPONENT_SCHEDULE)[number];

const kebabId = z.string().regex(/^[a-z][a-z0-9-]*$/, 'expected a kebab-case id');

/**
 * One authored League-family battle: an Elite Four Keeper, the Champion, or
 * the main quest's field-lead story battle. Opponents carry a gauntlet order
 * and the accepted level/team anchors; the field-lead category has no order
 * and keeps its own story rules.
 */
export const leagueRecordSchema = z.strictObject({
  id: kebabId,
  category: z.enum(LEAGUE_CATEGORIES),
  leagueOrder: z.number().int().min(1).max(5).optional(),
  castId: castIdSchema,
  trainerName: z.string().min(1),
  /** Accepted battle type id (`ghost`, `steel`, ..., or `mixed`). */
  type: kebabId.optional(),
  zoneId: zoneIdSchema,
  subAreaId: subAreaIdSchema,
  /** The in-map NPC/site object whose handler interaction opens the battle. */
  objectId: objectIdSchema,
  winFlag: flagIdSchema,
  ai: z.strictObject({
    tier: z.literal('boss'),
    plan: gymBattlePlanSchema,
  }),
  roster: z.array(gymRosterMemberSchema).min(1).max(6),
});
export type LeagueRecord = z.infer<typeof leagueRecordSchema>;
