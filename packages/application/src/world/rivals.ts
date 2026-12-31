import {
  RIVAL_BATTLES_FAMILY_ID,
  rivalBattleState,
  rivalBattleRecordSchema,
  type RivalBattleRecord,
  type SaveSnapshot,
} from '@pokeworld/core';
import type { ContentSession } from '../index';
import type { ServiceTarget } from './services';

/**
 * Authored rival battles. Like gyms, a rival battle is an ordinary content
 * record resolved by the world object its handler interaction targets; no
 * rival battle id is written into application rules.
 */
export interface RivalCatalog {
  readonly rivals: Readonly<Record<string, RivalBattleRecord>>;
}

export function findRivalAt(
  rivals: RivalCatalog,
  target: ServiceTarget,
  snapshot: Pick<SaveSnapshot, 'flags' | 'rivalStarter' | 'progress'>,
): RivalBattleRecord | null {
  const atSite = Object.values(rivals.rivals)
    .filter(
      (rival) =>
        rival.zoneId === target.zoneId &&
        rival.subAreaId === target.subAreaId &&
        rival.objectId === target.objectId,
    )
    .sort(
      (left, right) =>
        left.badgeCount - right.badgeCount ||
        (left.id < right.id ? -1 : left.id > right.id ? 1 : 0),
    );
  if (atSite.length === 0) return null;
  // Multiple rival battles can share one rival's site. Offer the next
  // eligible one by badge milestone; a won battle never becomes available.
  return (
    atSite.find((rival) => rivalBattleState(snapshot, rival).available) ??
    atSite[0]!
  );
}

export async function loadRivalCatalog(
  session: ContentSession,
): Promise<RivalCatalog> {
  const ids = [...session.listRecordIds(RIVAL_BATTLES_FAMILY_ID)].sort();
  const records = await Promise.all(
    ids.map((id) =>
      session.getRecord(RIVAL_BATTLES_FAMILY_ID, id, rivalBattleRecordSchema),
    ),
  );
  return {
    rivals: Object.fromEntries(records.map((rival) => [rival.id, rival] as const)),
  };
}
