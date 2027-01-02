import type { LeagueRecord } from '../content/records/league';
import { isLeagueOpponentCategory } from '../content/records/league';
import { addUniqueValue, replaceSaveBody } from '../save/mutate';
import type { SaveSnapshot } from '../save/snapshot';

/** All eight gym badges are required to enter the League gauntlet. */
export const LEAGUE_ENTRY_BADGE_COUNT = 8;

export interface LeagueBattleState {
  /** Whether the gauntlet battle can be started now. */
  readonly available: boolean;
  /** Whether this opponent has already been beaten, which disables a rematch. */
  readonly won: boolean;
  /** Whether the accepted eight-badge entry requirement is met. */
  readonly badgesMet: boolean;
  /** Whether every earlier Keeper in the gauntlet has been beaten. */
  readonly orderReady: boolean;
}

type LeagueOrderRecord = Pick<
  LeagueRecord,
  'winFlag' | 'leagueOrder' | 'category'
>;

/**
 * Resolve one League opponent's state from a save (#40). The gauntlet is
 * optional: eight badges gate entry, the Keepers are faced in fixed order,
 * a win sets the persistent win flag and disables the battle permanently, and
 * a loss leaves every fact unchanged. No quest, completion mark, or other
 * League state is read; only badges and the earlier Keepers' win flags.
 */
export function leagueBattleState(
  snapshot: Pick<SaveSnapshot, 'flags' | 'progress'>,
  opponent: LeagueOrderRecord,
  opponents: readonly LeagueOrderRecord[],
): LeagueBattleState {
  const won = snapshot.flags.includes(opponent.winFlag);
  const badgesMet =
    snapshot.progress.badges.length >= LEAGUE_ENTRY_BADGE_COUNT;
  const order = opponent.leagueOrder;
  const priorWon =
    order === undefined
      ? false
      : opponents
          .filter(
            (candidate) =>
              isLeagueOpponentCategory(candidate.category) &&
              candidate.leagueOrder !== undefined &&
              candidate.leagueOrder < order,
          )
          .every((candidate) => snapshot.flags.includes(candidate.winFlag));
  // The Champion's order rule only ever consults the four opponent categories;
  // a future field-lead record in the same family is ignored.
  const orderReady = order !== undefined && priorWon;
  return {
    available: !won && badgesMet && orderReady,
    won,
    badgesMet,
    orderReady,
  };
}

export interface FieldLeadBattleState {
  /** Whether the story battle can be started now. */
  readonly available: boolean;
  /** Whether the field lead has been beaten, which disables a rematch. */
  readonly won: boolean;
}

/**
 * Resolve the main quest's field-lead battle state (#40/#225). The story
 * battle is optional, needs no badge, no League order, and no other quest: a
 * win sets the persistent win flag and disables the battle permanently, and a
 * loss leaves every fact unchanged so the same battle stays open. Only the
 * win record is read.
 */
export function fieldLeadBattleState(
  snapshot: Pick<SaveSnapshot, 'flags'>,
  record: Pick<LeagueRecord, 'winFlag'>,
): FieldLeadBattleState {
  const won = snapshot.flags.includes(record.winFlag);
  return { available: !won, won };
}

/**
 * Record the Champion's victory inside the battle-end snapshot: the Champion
 * win flag is written by the reward session's flag list, and this hook adds
 * the accepted `progress.league.championDefeated` fact and the `champion`
 * completion mark in the same snapshot/autosave. Nothing here is a quest
 * effect or a new save field.
 */
export function recordLeagueChampionVictory(
  snapshot: SaveSnapshot,
): SaveSnapshot {
  const alreadyChampion = snapshot.completion.marks.includes('champion');
  if (alreadyChampion && snapshot.progress.league.championDefeated) {
    return snapshot;
  }
  return replaceSaveBody(snapshot, {
    progress: {
      ...snapshot.progress,
      league: { ...snapshot.progress.league, championDefeated: true },
    },
    completion: {
      ...snapshot.completion,
      marks: addUniqueValue(snapshot.completion.marks, 'champion'),
    },
  });
}
