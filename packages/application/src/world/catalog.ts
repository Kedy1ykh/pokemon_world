import {
  MAPS_FAMILY_ID,
  MAP_INDEX_FAMILY_ID,
  mapIndexRecordSchema,
  runtimeMapSchema,
  type MapIndexRecord,
  type RuntimeMapRecord,
  type ZoneRecord,
} from '@pokeworld/core';
import type { ContentSession } from '../index';

/**
 * The world as the application needs it. The map index and zones are small
 * boot/lazy lookups; a runtime map chunk is loaded only when the player
 * enters that map, through the content session (never a directory scan).
 */
export interface WorldCatalog {
  readonly contentVersion: string;
  readonly indexByMapId: Readonly<Record<string, MapIndexRecord>>;
  /** Keyed by `${zoneId}/${subAreaId}`. */
  readonly mapIdByLocation: Readonly<Record<string, string>>;
  readonly startMapId: string | null;
  readonly startAnchorId: string | null;
  readonly zonesById: Readonly<Record<string, ZoneRecord>>;
  loadMap(mapId: string): Promise<RuntimeMapRecord>;
}

export function locationKey(zoneId: string, subAreaId: string): string {
  return `${zoneId}/${subAreaId}`;
}

export function findMapIndex(
  catalog: WorldCatalog,
  zoneId: string,
  subAreaId: string,
): MapIndexRecord | null {
  const mapId = catalog.mapIdByLocation[locationKey(zoneId, subAreaId)];
  if (mapId === undefined) return null;
  return catalog.indexByMapId[mapId] ?? null;
}

export function findStartMapIndex(
  catalog: WorldCatalog,
): MapIndexRecord | null {
  if (catalog.startMapId === null) return null;
  return catalog.indexByMapId[catalog.startMapId] ?? null;
}

/**
 * The map holding a named NPC. Used by the composition root to resolve the
 * handoff entry from content (where the Archivist is) instead of duplicating
 * a sub-area id in application code.
 */
export async function findNpcMapIndex(
  catalog: WorldCatalog,
  npcId: string,
): Promise<MapIndexRecord | null> {
  const ids = Object.keys(catalog.indexByMapId).sort();
  for (const id of ids) {
    const index = catalog.indexByMapId[id]!;
    const map = await catalog.loadMap(index.id);
    if (map.objects.some((object) => object.kind === 'npc' && object.id === npcId)) {
      return index;
    }
  }
  return null;
}

/**
 * Build the world catalog from content. Index records are a boot family, so
 * this loads no map chunk; `loadMap` resolves one lazy map chunk on demand.
 */
export async function loadWorldCatalog(
  session: ContentSession,
): Promise<WorldCatalog> {
  const indexIds = [...session.listRecordIds(MAP_INDEX_FAMILY_ID)].sort();
  const indexRecords = await Promise.all(
    indexIds.map((id) =>
      session.getRecord(MAP_INDEX_FAMILY_ID, id, mapIndexRecordSchema),
    ),
  );
  const zones = await session.listZones();
  const indexByMapId: Record<string, MapIndexRecord> = {};
  const mapIdByLocation: Record<string, string> = {};
  let startMapId: string | null = null;
  let startAnchorId: string | null = null;
  for (const record of indexRecords) {
    indexByMapId[record.id] = record;
    mapIdByLocation[locationKey(record.zoneId, record.subAreaId)] = record.id;
    if (record.startMap) {
      startMapId = record.id;
      startAnchorId = record.startAnchorId;
    }
  }
  const zonesById: Record<string, ZoneRecord> = {};
  for (const zone of zones) zonesById[zone.id] = zone;
  return {
    contentVersion: session.contentVersion,
    indexByMapId,
    mapIdByLocation,
    startMapId,
    startAnchorId,
    zonesById,
    loadMap: (mapId) =>
      session.getRecord(MAPS_FAMILY_ID, mapId, runtimeMapSchema),
  };
}
