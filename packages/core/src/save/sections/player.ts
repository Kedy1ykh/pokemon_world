import { z } from 'zod';
import { displayNameSchema } from '../naming';

/** Accepted #16/#48 new-game wallet. This is a game rule, not content data. */
export const NEW_GAME_STARTING_MONEY = 3000 as const;

export const playerStateSchema = z.strictObject({
  name: displayNameSchema,
  money: z.number().int().nonnegative(),
});
export type PlayerState = z.infer<typeof playerStateSchema>;
