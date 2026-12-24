import { z } from 'zod';
import { MAP_ENVIRONMENTS } from '../../world/objects';

export const WORLD_INDEX_FAMILY_ID = 'world-index' as const;
export const WORLD_INDEX_SCHEMA_VERSION = 1 as const;

const kebabId = z.string().regex(/^[a-z][a-z0-9-]*$/, 'expected a kebab-case id');

/**
 * How the Map screen groups a named site. Waypoints are discovered by their
 * interaction effect; every other category is discovered under fog as a POI
 * (the save stores it in `discoveredPois`).
 */
export const WORLD_SITE_CATEGORIES = ['waypoint', 'poi', 'healing', 'lair'] as const;
export type WorldSiteCategory = (typeof WORLD_SITE_CATEGORIES)[number];
export const worldSiteCategorySchema = z.enum(WORLD_SITE_CATEGORIES);

export const worldIndexSiteSchema = z.strictObject({
  /** The site object id; also the waypoint/POI id the save stores. */
  id: kebabId,
  siteKind: kebabId,
  category: worldSiteCategorySchema,
  label: z.string().min(1),
  tileX: z.number().int().nonnegative(),
  tileY: z.number().int().nonnegative(),
});
export type WorldIndexSite = z.infer<typeof worldIndexSiteSchema>;

/**
 * One map's compiled world index: the named sites the Map screen and waypoint
 * rules read without parsing Tiled or loading any other map chunk.
 */
export const worldIndexRecordSchema = z
  .strictObject({
    schemaVersion: z.literal(WORLD_INDEX_SCHEMA_VERSION),
    id: kebabId,
    zoneId: kebabId,
    subAreaId: kebabId,
    name: z.string().min(1),
    environment: z.enum(MAP_ENVIRONMENTS),
    width: z.number().int().positive(),
    height: z.number().int().positive(),
    tileWidth: z.number().int().positive(),
    tileHeight: z.number().int().positive(),
    /** Instanced quest interiors disable fast travel with a visible reason. */
    fastTravel: z.enum(['allowed', 'disabled']),
    fastTravelReason: z.string().min(1).optional(),
    sites: z.array(worldIndexSiteSchema),
  })
  .superRefine((record, context) => {
    if (record.fastTravel === 'disabled' && record.fastTravelReason === undefined) {
      context.addIssue({
        code: 'custom',
        path: ['fastTravelReason'],
        message: 'A map that disables fast travel must give the visible reason.',
      });
    }
    const ids = new Set<string>();
    record.sites.forEach((site, index) => {
      if (ids.has(site.id)) {
        context.addIssue({
          code: 'custom',
          path: ['sites', index, 'id'],
          message: `World index site id "${site.id}" is not unique.`,
        });
      }
      ids.add(site.id);
      if (site.tileX >= record.width || site.tileY >= record.height) {
        context.addIssue({
          code: 'custom',
          path: ['sites', index],
          message: `World index site "${site.id}" is outside the map.`,
        });
      }
    });
  });
export type WorldIndexRecord = z.infer<typeof worldIndexRecordSchema>;
