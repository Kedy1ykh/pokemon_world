import {
  LEAGUE_FAMILY_ID,
  isLeagueOpponentCategory,
  leagueRecordSchema,
  type LeagueRecord,
} from '@pokeworld/core';
import type { ContentSession } from '../index';
import type { ServiceTarget } from './services';

/**
 * Authored League content. The family holds the accepted Elite Four and
 * Champion gauntlet plus a reserved `field-lead` category for the main quest's
 * story battle. A record is resolved by the world object its handler
 * interaction targets; no League id is written into application rules.
 */
export interface LeagueCatalog {
  readonly records: Readonly<Record<string, LeagueRecord>>;
}

function recordAt(
  catalog: LeagueCatalog,
  target: ServiceTarget,
): LeagueRecord | null {
  const matches = Object.values(catalog.records).filter(
    (record) =>
      record.zoneId === target.zoneId &&
      record.subAreaId === target.subAreaId &&
      record.objectId === target.objectId,
  );
  matches.sort(
    (left, right) =>
      (left.leagueOrder ?? Number.MAX_SAFE_INTEGER) -
        (right.leagueOrder ?? Number.MAX_SAFE_INTEGER) ||
      (left.id < right.id ? -1 : left.id > right.id ? 1 : 0),
  );
  return matches[0] ?? null;
}

/** Every accepted League opponent (elite-four and champion) in gauntlet order. */
export function leagueOpponents(
  catalog: LeagueCatalog,
): readonly LeagueRecord[] {
  return Object.values(catalog.records)
    .filter((record) => isLeagueOpponentCategory(record.category))
    .sort(
      (left, right) =>
        (left.leagueOrder ?? Number.MAX_SAFE_INTEGER) -
          (right.leagueOrder ?? Number.MAX_SAFE_INTEGER) ||
        (left.id < right.id ? -1 : left.id > right.id ? 1 : 0),
    );
}

/**
 * The League opponent at a target. Only elite-four/champion records match, so
 * the `world.league` handler can never start a future field-lead record.
 */
export function findLeagueAt(
  catalog: LeagueCatalog,
  target: ServiceTarget,
): LeagueRecord | null {
  const matches = leagueOpponents(catalog).filter(
    (record) =>
      record.zoneId === target.zoneId &&
      record.subAreaId === target.subAreaId &&
      record.objectId === target.objectId,
  );
  return matches[0] ?? null;
}

/**
 * Any League-family record at a target (including a future field-lead). The
 * `world.field-lead` handler added in #225 uses this instead of the opponent
 * filter.
 */
export function findLeagueRecordAt(
  catalog: LeagueCatalog,
  target: ServiceTarget,
): LeagueRecord | null {
  return recordAt(catalog, target);
}

export async function loadLeagueCatalog(
  session: ContentSession,
): Promise<LeagueCatalog> {
  const ids = [...session.listRecordIds(LEAGUE_FAMILY_ID)].sort();
  const records = await Promise.all(
    ids.map((id) =>
      session.getRecord(LEAGUE_FAMILY_ID, id, leagueRecordSchema),
    ),
  );
  return {
    records: Object.fromEntries(
      records.map((record) => [record.id, record] as const),
    ),
  };
}
