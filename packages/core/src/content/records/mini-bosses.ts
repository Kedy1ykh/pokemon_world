/**
 * The derived persistent win record for a Site-trial mini-boss. The battle
 * domain writes it once from a real class-roster trainer battle; quests read
 * it through their trial beat's objective. It is never authored as an effect.
 */
export const MINI_BOSS_WIN_FLAG_PREFIX = 'world.miniboss.' as const;
const MINI_BOSS_WIN_FLAG_SUFFIX = '.won' as const;

/** The derived win flag for one mini-boss cast member. */
export function miniBossWinFlag(castId: string): string {
  return `${MINI_BOSS_WIN_FLAG_PREFIX}${castId}${MINI_BOSS_WIN_FLAG_SUFFIX}`;
}

/** Whether a flag is a mini-boss battle's persistent win record. */
export function isMiniBossWinFlag(flagId: string): boolean {
  return (
    flagId.startsWith(MINI_BOSS_WIN_FLAG_PREFIX) &&
    flagId.endsWith(MINI_BOSS_WIN_FLAG_SUFFIX) &&
    flagId.length >
      MINI_BOSS_WIN_FLAG_PREFIX.length + MINI_BOSS_WIN_FLAG_SUFFIX.length
  );
}
