import {
  MAPS_FAMILY_ID,
  MAP_INDEX_FAMILY_ID,
  QUEST_FAMILY_IDS,
  WORLD_INDEX_FAMILY_ID,
  WILD_ENTRY_FAMILY_ID,
  ZONE_APPEARANCE_FAMILY_ID,
  castEntrySchema,
  mapIndexRecordSchema,
  runtimeMapSchema,
  zoneWeatherForPhase,
  wildEntryRecordSchema,
  worldIndexRecordSchema,
  zoneAppearanceRecordSchema,
  type HabitatRecord,
  type MapIndexRecord,
  type RuntimeMapRecord,
  type SaveSnapshot,
  type WildEntryRecord,
  type WorldIndexRecord,
  type ZoneAppearanceRecord,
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
  /** The authored habitats keyed by id; each names its #29 battle stage. */
  readonly habitatsById: Readonly<Record<string, HabitatRecord>>;
  /** Content-authored fallback fill colours for environment art assets. */
  readonly assetColors: Readonly<Record<string, string>>;
  /** Resolved T0 overworld sheets when the composition root supplies a URL resolver. */
  readonly art?: WorldArt;
  /** The compiled Map-screen index keyed by map id (one site list per map). */
  readonly worldIndexByMapId: Readonly<Record<string, WorldIndexRecord>>;
  loadAppearance(appearanceId: string): Promise<ZoneAppearanceRecord>;
  loadWildEntry(entryId: string): Promise<WildEntryRecord>;
  loadMap(mapId: string): Promise<RuntimeMapRecord>;
}

export interface WorldArt {
  /** Environment sheet URLs keyed by manifest asset id (`env:*`). */
  readonly environmentUrls: Readonly<Record<string, string>>;
  /** Environment sheet grids keyed by manifest asset id (`env:*`). */
  readonly environmentSheets: Readonly<Record<string, WorldEnvironmentSheet>>;
  /** Actor sheet URLs keyed by manifest asset id (`sprite:*`). */
  readonly actorUrls: Readonly<Record<string, string>>;
  /** T0 NPC sheet row keyed by content cast id; the player has its own sheet. */
  readonly npcSpriteRows: Readonly<Record<string, number>>;
  /** T2 PMD overworld sheets keyed by form key. */
  readonly overworldSprites: Readonly<Record<string, WorldOverworldSprite>>;
}

export interface WorldOverworldSprite {
  readonly url: string;
  readonly frameWidth: number;
  readonly frameHeight: number;
  readonly columns: number;
  readonly rows: number;
}

export interface WorldEnvironmentSheet {
  readonly frameWidth: number;
  readonly frameHeight: number;
  readonly columns: number;
  readonly rows: number;
}

export interface LoadWorldCatalogOptions {
  /** Maps a manifest-local file to the local URL the scene loads. */
  resolveAssetUrl?(file: string): string;
}

export function locationKey(zoneId: string, subAreaId: string): string {
  return `${zoneId}/${subAreaId}`;
}

/** The deterministic weather for a location at the save's current time phase. */
export function weatherForLocation(
  snapshot: Pick<SaveSnapshot, 'time' | 'location'>,
  world: Pick<WorldCatalog, 'zonesById'>,
  zoneId?: string | null,
): string | undefined {
  const resolvedZoneId = zoneId ?? snapshot.location?.zoneId;
  if (resolvedZoneId === undefined || resolvedZoneId === null) return undefined;
  const zone = world.zonesById[resolvedZoneId];
  if (zone === undefined) return undefined;
  return zoneWeatherForPhase(zone, snapshot.time.phase);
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
  options: LoadWorldCatalogOptions = {},
): Promise<WorldCatalog> {
  const indexIds = [...session.listRecordIds(MAP_INDEX_FAMILY_ID)].sort();
  const indexRecords = await Promise.all(
    indexIds.map((id) =>
      session.getRecord(MAP_INDEX_FAMILY_ID, id, mapIndexRecordSchema),
    ),
  );
  const zones = await session.listZones();
  const habitats = await session.listHabitats();
  const worldIndexIds = [...session.listRecordIds(WORLD_INDEX_FAMILY_ID)].sort();
  const worldIndexRecords = await Promise.all(
    worldIndexIds.map((id) =>
      session.getRecord(WORLD_INDEX_FAMILY_ID, id, worldIndexRecordSchema),
    ),
  );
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
  const habitatsById: Record<string, HabitatRecord> = {};
  for (const habitat of habitats) habitatsById[habitat.id] = habitat;
  const assets = await session.listAssets();
  const assetColors: Record<string, string> = {};
  const environmentUrls: Record<string, string> = {};
  const environmentSheets: Record<string, WorldEnvironmentSheet> = {};
  const actorUrls: Record<string, string> = {};
  const overworldSprites: Record<string, WorldOverworldSprite> = {};
  for (const asset of assets) {
    if (asset.fallbackColor !== undefined) {
      assetColors[asset.id] = asset.fallbackColor;
    }
    if (options.resolveAssetUrl !== undefined && !asset.placeholder) {
      if (asset.tier === 'T0' && asset.id.startsWith('env:')) {
        environmentUrls[asset.id] = options.resolveAssetUrl(asset.file);
        if (asset.spriteSheet !== undefined) {
          environmentSheets[asset.id] = { ...asset.spriteSheet };
        }
      } else if (asset.tier === 'T0' && asset.id.startsWith('sprite:')) {
        actorUrls[asset.id] = options.resolveAssetUrl(asset.file);
      } else if (
        asset.tier === 'T2' &&
        asset.id.startsWith('overworld:') &&
        asset.spriteSheet !== undefined
      ) {
        overworldSprites[asset.id.slice('overworld:'.length)] = {
          url: options.resolveAssetUrl(asset.file),
          ...asset.spriteSheet,
        };
      }
    }
  }
  const npcSpriteRows: Record<string, number> = {};
  if (options.resolveAssetUrl !== undefined) {
    const castIds = [...session.listRecordIds(QUEST_FAMILY_IDS.cast)].sort();
    const cast = await Promise.all(
      castIds.map((id) =>
        session.getRecord(QUEST_FAMILY_IDS.cast, id, castEntrySchema),
      ),
    );
    for (const entry of cast) {
      if (entry.overworldSpriteRow !== undefined) {
        npcSpriteRows[entry.id] = entry.overworldSpriteRow;
      }
    }
  }
  const worldIndexByMapId: Record<string, WorldIndexRecord> = {};
  for (const record of worldIndexRecords) {
    worldIndexByMapId[record.id] = record;
  }
  return {
    contentVersion: session.contentVersion,
    indexByMapId,
    mapIdByLocation,
    startMapId,
    startAnchorId,
    zonesById,
    habitatsById,
    assetColors,
    ...(options.resolveAssetUrl === undefined
      ? {}
      : {
          art: {
            environmentUrls,
            environmentSheets,
            actorUrls,
            npcSpriteRows,
            overworldSprites,
          },
        }),
    worldIndexByMapId,
    loadAppearance: (appearanceId) =>
      session.getRecord(
        ZONE_APPEARANCE_FAMILY_ID,
        appearanceId,
        zoneAppearanceRecordSchema,
      ),
    loadWildEntry: (entryId) =>
      session.getRecord(WILD_ENTRY_FAMILY_ID, entryId, wildEntryRecordSchema),
    loadMap: (mapId) =>
      session.getRecord(MAPS_FAMILY_ID, mapId, runtimeMapSchema),
  };
}
