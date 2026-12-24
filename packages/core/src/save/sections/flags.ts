import { z } from 'zod';
import { flagIdSchema } from '../../content/records/quests';

/**
 * One shared boolean set for authored quest/world flags and found discovery
 * flags (#42). A flag is present when true; absence means false. World facts
 * that #25 lists under "world flags" (item pickups, opened chests, defeated
 * trainers, NPC state) are authored flags in this set rather than parallel
 * ad-hoc collections.
 */
export const saveFlagsSchema = z
  .array(flagIdSchema)
  .refine((flags) => new Set(flags).size === flags.length, {
    message: 'A flag may only be set once.',
  });
export type SaveFlags = z.infer<typeof saveFlagsSchema>;
