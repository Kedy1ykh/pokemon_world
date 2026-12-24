import {
  GYMS_FAMILY_ID,
  gymRecordSchema,
  type GymRecord,
} from '@pokeworld/core';
import type { ContentSession } from '../index';
import type { ServiceTarget } from './services';

/**
 * Authored gym content. Like shops and field tasks, a gym is an ordinary
 * content record resolved by the world object its handler interaction
 * targets; no gym id is written into application rules.
 */
export interface GymCatalog {
  readonly gyms: Readonly<Record<string, GymRecord>>;
}

export function findGymAt(
  gyms: GymCatalog,
  target: ServiceTarget,
): GymRecord | null {
  return (
    Object.values(gyms.gyms).find(
      (gym) =>
        gym.zoneId === target.zoneId &&
        gym.subAreaId === target.subAreaId &&
        gym.objectId === target.objectId,
    ) ?? null
  );
}

export async function loadGymCatalog(
  session: ContentSession,
): Promise<GymCatalog> {
  const ids = [...session.listRecordIds(GYMS_FAMILY_ID)].sort();
  const records = await Promise.all(
    ids.map((id) => session.getRecord(GYMS_FAMILY_ID, id, gymRecordSchema)),
  );
  return {
    gyms: Object.fromEntries(records.map((gym) => [gym.id, gym] as const)),
  };
}
