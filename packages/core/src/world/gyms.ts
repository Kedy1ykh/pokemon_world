import { badgeIdSchema } from '../save/sections/progress';
import type { SaveSnapshot } from '../save/snapshot';
import { addUniqueValue, replaceSaveBody } from '../save/mutate';

/** True when the save has earned this badge. */
export function hasBadge(
  snapshot: SaveSnapshot,
  badgeId: string,
): boolean {
  return snapshot.progress.badges.includes(badgeId);
}

/**
 * Award a badge once. The existing save badge schema and order are kept; a
 * second award of the same badge is a no-op, so a repeated victory can never
 * duplicate the fact.
 */
export function awardBadge(
  snapshot: SaveSnapshot,
  badgeId: string,
): SaveSnapshot {
  badgeIdSchema.parse(badgeId);
  if (hasBadge(snapshot, badgeId)) return snapshot;
  return replaceSaveBody(snapshot, {
    progress: {
      ...snapshot.progress,
      badges: addUniqueValue(snapshot.progress.badges, badgeId),
    },
  });
}
