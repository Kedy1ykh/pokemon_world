import { z } from 'zod';

export const badgeIdSchema = z
  .string()
  .regex(/^[a-z][a-z0-9-]*$/, 'expected a kebab-case badge id');

/** Badges and league facts are play-state, not completion marks. */
export const badgeStateSchema = z
  .array(badgeIdSchema)
  .refine((ids) => new Set(ids).size === ids.length, {
    message: 'A badge may only be earned once.',
  });

export const leagueStateSchema = z.strictObject({
  championDefeated: z.boolean(),
});
export type LeagueState = z.infer<typeof leagueStateSchema>;

export const progressStateSchema = z.strictObject({
  badges: badgeStateSchema,
  league: leagueStateSchema,
});
export type ProgressState = z.infer<typeof progressStateSchema>;

export const NEW_GAME_PROGRESS: ProgressState = Object.freeze({
  badges: [],
  league: { championDefeated: false },
});
