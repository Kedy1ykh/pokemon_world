import { z } from 'zod';
import { assetIdSchema } from '../../assets/manifest';
import { subAreaIdSchema, zoneIdSchema } from './quests';
import {
  MAP_ENVIRONMENTS,
  runtimeMapObjectSchema,
  runtimeMapSpawnSchema,
} from '../../world/objects';

export const MAPS_FAMILY_ID = 'maps' as const;
export const MAP_INDEX_FAMILY_ID = 'map-index' as const;
export const MAP_SCHEMA_VERSION = 1 as const;
export const MAP_INDEX_SCHEMA_VERSION = 1 as const;

/** Accepted #48 map budgets: one runtime map is at most 128x128 tiles and 1 MB gzip. */
export const MAP_MAX_TILES = 128 as const;
export const MAP_MAX_GZIP_BYTES = 1024 * 1024;
/** Accepted #23 dynamic-lighting limit: no more than ten lights on one map. */
export const MAP_MAX_LIGHTS = 10 as const;

const mapIdSchema = z
  .string()
  .regex(/^[a-z][a-z0-9-]*$/, 'expected a kebab-case map id');
const anchorIdSchema = z
  .string()
  .regex(/^[a-z][a-z0-9-]*$/, 'expected a kebab-case anchor id');

/* ------------------------------------------------------------------ */
/* Authored Tiled (`.tmj`) source schemas                              */
/* ------------------------------------------------------------------ */

/**
 * Tiled stores custom properties as an ordered array. The compiler reads the
 * named properties it knows and rejects unknown required shapes; unrelated
 * Tiled metadata is tolerated by the source schema.
 */
export const mapSourcePropertySchema = z.looseObject({
  name: z.string().min(1),
  type: z.string().min(1).optional(),
  value: z.unknown(),
});
export type MapSourceProperty = z.infer<typeof mapSourcePropertySchema>;

export const mapSourceTileSchema = z.looseObject({
  id: z.number().int().nonnegative(),
  /** Tiled renamed tile `type` to `class`; either spelling is accepted. */
  type: z.string().min(1).optional(),
  class: z.string().min(1).optional(),
  properties: z.array(mapSourcePropertySchema).optional(),
});
export type MapSourceTile = z.infer<typeof mapSourceTileSchema>;

/**
 * An embedded tileset (Tiled inlines it in the map file). The runtime asset
 * manifest slot is the `assetId` custom property; `image` is Tiled's required
 * image reference and is kept for source provenance only.
 */
export const mapSourceTilesetSchema = z.looseObject({
  firstgid: z.number().int().positive(),
  name: z.string().min(1),
  tilewidth: z.number().int().positive(),
  tileheight: z.number().int().positive(),
  tilecount: z.number().int().positive(),
  columns: z.number().int().positive(),
  image: z.string().min(1),
  imagewidth: z.number().int().positive(),
  imageheight: z.number().int().positive(),
  properties: z.array(mapSourcePropertySchema).optional(),
  tiles: z.array(mapSourceTileSchema).optional(),
});
export type MapSourceTileset = z.infer<typeof mapSourceTilesetSchema>;

export const mapSourceTileLayerSchema = z.looseObject({
  type: z.literal('tilelayer'),
  name: z.string().min(1),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  /** CSV/plain JSON data is a number array; Base64 data is a string. */
  data: z.union([z.array(z.number().int().nonnegative()), z.string()]),
  encoding: z.string().min(1).optional(),
  compression: z.string().min(1).optional(),
  visible: z.boolean().optional(),
  opacity: z.number().optional(),
});
export type MapSourceTileLayer = z.infer<typeof mapSourceTileLayerSchema>;

export const mapSourceObjectSchema = z.looseObject({
  id: z.number().int().optional(),
  name: z.string().min(1),
  /** Tiled renamed object `type` to `class`; either spelling is accepted. */
  type: z.string().min(1).optional(),
  class: z.string().min(1).optional(),
  x: z.number(),
  y: z.number(),
  width: z.number().nonnegative().optional(),
  height: z.number().nonnegative().optional(),
  rotation: z.number().optional(),
  visible: z.boolean().optional(),
  properties: z.array(mapSourcePropertySchema).optional(),
});
export type MapSourceObject = z.infer<typeof mapSourceObjectSchema>;

export const mapSourceObjectLayerSchema = z.looseObject({
  type: z.literal('objectgroup'),
  name: z.string().min(1),
  objects: z.array(mapSourceObjectSchema),
});
export type MapSourceObjectLayer = z.infer<typeof mapSourceObjectLayerSchema>;

export const mapSourceLayerSchema = z.union([
  mapSourceTileLayerSchema,
  mapSourceObjectLayerSchema,
]);
export type MapSourceLayer = z.infer<typeof mapSourceLayerSchema>;

export const mapSourceSchema = z.looseObject({
  type: z.literal('map'),
  orientation: z.literal('orthogonal'),
  renderorder: z.string().min(1).optional(),
  infinite: z.boolean().optional(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  tilewidth: z.number().int().positive(),
  tileheight: z.number().int().positive(),
  tilesets: z.array(mapSourceTilesetSchema).min(1),
  layers: z.array(mapSourceLayerSchema).min(1),
  properties: z.array(mapSourcePropertySchema).optional(),
});
export type MapSource = z.infer<typeof mapSourceSchema>;

/* ------------------------------------------------------------------ */
/* Compiled runtime map scene data                                    */
/* ------------------------------------------------------------------ */

/**
 * One tileset tile: its Tiled id, the presentation/terrain type the scene
 * maps to a placeholder palette (or to the future tile atlas), and whether a
 * ground-layer occurrence blocks movement.
 */
export const runtimeMapTileSchema = z.strictObject({
  id: z.number().int().nonnegative(),
  type: z
    .string()
    .regex(/^[a-z][a-z0-9-]*$/, 'expected a kebab-case tile type'),
  walkable: z.boolean(),
});
export type RuntimeMapTile = z.infer<typeof runtimeMapTileSchema>;

export const runtimeMapTilesetSchema = z.strictObject({
  firstGid: z.number().int().positive(),
  name: z.string().min(1),
  assetId: assetIdSchema,
  tileCount: z.number().int().positive(),
  columns: z.number().int().positive(),
  tileWidth: z.number().int().positive(),
  tileHeight: z.number().int().positive(),
  tiles: z.array(runtimeMapTileSchema),
});
export type RuntimeMapTileset = z.infer<typeof runtimeMapTilesetSchema>;

export const runtimeMapLayersSchema = z.strictObject({
  ground: z.array(z.number().int().nonnegative()),
  detail: z.array(z.number().int().nonnegative()),
  overhead: z.array(z.number().int().nonnegative()),
});
export type RuntimeMapLayers = z.infer<typeof runtimeMapLayersSchema>;

function tileCount(map: { readonly width: number; readonly height: number }): number {
  return map.width * map.height;
}

/**
 * One compiled, typed map. The game loads this record; it never sees Tiled.
 * `collision` is derived at compile time from non-walkable ground tiles and
 * blocking prop footprints, so every consumer agrees on what blocks movement.
 */
export const runtimeMapSchema = z
  .strictObject({
    schemaVersion: z.literal(MAP_SCHEMA_VERSION),
    id: mapIdSchema,
    name: z.string().min(1),
    zoneId: zoneIdSchema,
    subAreaId: subAreaIdSchema,
    environment: z.enum(MAP_ENVIRONMENTS),
    width: z.number().int().min(1).max(MAP_MAX_TILES),
    height: z.number().int().min(1).max(MAP_MAX_TILES),
    tileWidth: z.number().int().positive(),
    tileHeight: z.number().int().positive(),
    tilesets: z.array(runtimeMapTilesetSchema).min(1),
    layers: runtimeMapLayersSchema,
    collision: z.array(z.boolean()),
    objects: z.array(runtimeMapObjectSchema),
    spawns: z.array(runtimeMapSpawnSchema),
  })
  .superRefine((map, context) => {
    const cells = tileCount(map);
    for (const layer of ['ground', 'detail', 'overhead'] as const) {
      if (map.layers[layer].length !== cells) {
        context.addIssue({
          code: 'custom',
          path: ['layers', layer],
          message: `Layer "${layer}" has ${map.layers[layer].length} cells; expected ${cells}.`,
        });
      }
    }
    if (map.collision.length !== cells) {
      context.addIssue({
        code: 'custom',
        path: ['collision'],
        message: `Collision has ${map.collision.length} cells; expected ${cells}.`,
      });
    }
    const ids = new Set<string>();
    for (const [index, object] of map.objects.entries()) {
      if (ids.has(object.id)) {
        context.addIssue({
          code: 'custom',
          path: ['objects', index, 'id'],
          message: `Object id "${object.id}" is not unique.`,
        });
      }
      ids.add(object.id);
      if (object.kind !== 'light') {
        if (object.x + object.width > map.width * map.tileWidth) {
          context.addIssue({
            code: 'custom',
            path: ['objects', index, 'x'],
            message: `Object "${object.id}" extends past the map's right edge.`,
          });
        }
        if (object.y + object.height > map.height * map.tileHeight) {
          context.addIssue({
            code: 'custom',
            path: ['objects', index, 'y'],
            message: `Object "${object.id}" extends past the map's bottom edge.`,
          });
        }
      }
    }
    const spawnIds = new Set<string>();
    const anchors = new Set<string>();
    for (const [index, spawn] of map.spawns.entries()) {
      if (spawnIds.has(spawn.id)) {
        context.addIssue({
          code: 'custom',
          path: ['spawns', index, 'id'],
          message: `Spawn id "${spawn.id}" is not unique.`,
        });
      }
      spawnIds.add(spawn.id);
      if (anchors.has(spawn.anchorId)) {
        context.addIssue({
          code: 'custom',
          path: ['spawns', index, 'anchorId'],
          message: `Anchor id "${spawn.anchorId}" is not unique.`,
        });
      }
      anchors.add(spawn.anchorId);
      if (spawn.tileX >= map.width || spawn.tileY >= map.height) {
        context.addIssue({
          code: 'custom',
          path: ['spawns', index],
          message: `Spawn "${spawn.id}" is outside the map.`,
        });
      }
    }
    if (map.spawns.filter((spawn) => spawn.role === 'player-start').length !== 1) {
      context.addIssue({
        code: 'custom',
        path: ['spawns'],
        message: 'A map needs exactly one player-start spawn.',
      });
    }
    if (map.objects.filter((object) => object.kind === 'light').length > MAP_MAX_LIGHTS) {
      context.addIssue({
        code: 'custom',
        path: ['objects'],
        message: `A map may author at most ${MAP_MAX_LIGHTS} lights.`,
      });
    }
  });
export type RuntimeMapRecord = z.infer<typeof runtimeMapSchema>;

/**
 * Boot-time map lookup. One record per map, keyed by map id, so the world can
 * resolve a save location's zone/sub-area to a map without loading the lazy
 * map chunk or scanning a directory.
 */
export const mapIndexRecordSchema = z.strictObject({
  schemaVersion: z.literal(MAP_INDEX_SCHEMA_VERSION),
  id: mapIdSchema,
  zoneId: zoneIdSchema,
  subAreaId: subAreaIdSchema,
  name: z.string().min(1),
  environment: z.enum(MAP_ENVIRONMENTS),
  width: z.number().int().min(1).max(MAP_MAX_TILES),
  height: z.number().int().min(1).max(MAP_MAX_TILES),
  startMap: z.boolean(),
  startAnchorId: anchorIdSchema,
});
export type MapIndexRecord = z.infer<typeof mapIndexRecordSchema>;
