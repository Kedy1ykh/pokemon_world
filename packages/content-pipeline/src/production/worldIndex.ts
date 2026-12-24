import {
  WORLD_INDEX_SCHEMA_VERSION,
  worldIndexRecordSchema,
  worldSiteCategorySchema,
  validationIssue,
  type RuntimeMapRecord,
  type ValidationIssue,
  type WorldIndexRecord,
  type WorldIndexSite,
  type WorldSiteCategory,
} from '@pokeworld/core';
import type { FamilyRecords } from './familyRecords';

export interface WorldIndexSource {
  readonly record: RuntimeMapRecord;
  readonly fastTravel: 'allowed' | 'disabled';
  readonly fastTravelReason?: string;
}

const HEALING_SITE_KINDS = new Set([
  'healing-service',
  'healing-point',
  'field-healing-point',
]);

/** Map an open site kind to the Map screen's discovery category. */
export function worldSiteCategory(siteKind: string): WorldSiteCategory {
  if (siteKind === 'waypoint') return 'waypoint';
  if (siteKind === 'lair') return 'lair';
  if (HEALING_SITE_KINDS.has(siteKind)) return 'healing';
  return 'poi';
}

/**
 * Compile the Map screen's map/site index from the authored runtime maps.
 * This is generated output: sites, categories, coordinates, and the
 * fast-travel policy are derived from map sources, never hand-listed.
 */
export function buildWorldIndex(
  sources: readonly WorldIndexSource[],
  issues: ValidationIssue[],
): { readonly family: FamilyRecords; readonly count: number } {
  const records: Record<string, Record<string, unknown>> = {};
  const seenSiteIds = new Map<string, string>();
  for (const source of [...sources].sort((left, right) =>
    left.record.id < right.record.id ? -1 : left.record.id > right.record.id ? 1 : 0,
  )) {
    const map = source.record;
    const sites: WorldIndexSite[] = [];
    for (const object of map.objects) {
      if (object.kind !== 'site') continue;
      const existing = seenSiteIds.get(object.id);
      if (existing !== undefined) {
        issues.push(
          validationIssue(
            'MAP-SITE-DUPLICATE',
            `maps.${map.id}.objects.${object.id}`,
            `Site "${object.id}" is already authored in map "${existing}"; a site id is one discovery id.`,
            'a unique site id',
            existing,
          ),
        );
        continue;
      }
      seenSiteIds.set(object.id, map.id);
      const category = worldSiteCategory(object.siteKind);
      if (!worldSiteCategorySchema.safeParse(category).success) continue;
      sites.push({
        id: object.id,
        siteKind: object.siteKind,
        category,
        label: object.label,
        tileX: Math.floor(object.x / map.tileWidth),
        tileY: Math.floor(object.y / map.tileHeight),
      });
    }
    sites.sort((left, right) => (left.id < right.id ? -1 : left.id > right.id ? 1 : 0));
    const parsed = worldIndexRecordSchema.safeParse({
      schemaVersion: WORLD_INDEX_SCHEMA_VERSION,
      id: map.id,
      zoneId: map.zoneId,
      subAreaId: map.subAreaId,
      name: map.name,
      environment: map.environment,
      width: map.width,
      height: map.height,
      tileWidth: map.tileWidth,
      tileHeight: map.tileHeight,
      fastTravel: source.fastTravel,
      ...(source.fastTravelReason === undefined
        ? {}
        : { fastTravelReason: source.fastTravelReason }),
      sites,
    });
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        issues.push(
          validationIssue(
            'MAP-WORLD-INDEX',
            `maps.${map.id}.world-index.${issue.path.map(String).join('.')}`,
            issue.message,
          ),
        );
      }
      continue;
    }
    records[map.id] = parsed.data as unknown as Record<string, unknown>;
  }
  return {
    family: {
      schemaVersion: WORLD_INDEX_SCHEMA_VERSION,
      records,
    },
    count: Object.keys(records).length,
  };
}

export type { WorldIndexRecord };
