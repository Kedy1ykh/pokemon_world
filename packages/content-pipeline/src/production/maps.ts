import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import {
  ASSETS_FAMILY_ID,
  MAPS_FAMILY_ID,
  MAP_INDEX_FAMILY_ID,
  MAP_INDEX_SCHEMA_VERSION,
  MAP_MAX_GZIP_BYTES,
  MAP_MAX_TILES,
  MAP_SCHEMA_VERSION,
  SPECIES_FAMILY_ID,
  WILD_ENTRY_FAMILY_ID,
  WORLD_INDEX_FAMILY_ID,
  ZONE_APPEARANCE_FAMILY_ID,
  ZONE_FAMILY_ID,
  canonicalJson,
  lightObjectSchema,
  mapIndexRecordSchema,
  mapSourceSchema,
  npcObjectSchema,
  propObjectSchema,
  runtimeMapObjectSchema,
  runtimeMapSchema,
  runtimeMapSpawnSchema,
  runtimeMapTileSchema,
  runtimeMapTilesetSchema,
  siteObjectSchema,
  transitionObjectSchema,
  validationIssue,
  type MapEnvironment,
  type MapSourceLayer,
  type MapSourceObject,
  type MapSourceProperty,
  type MapSourceTileLayer,
  type MapSourceTileset,
  type RuntimeMapObject,
  type RuntimeMapRecord,
  type RuntimeMapSpawn,
  type RuntimeMapTile,
  type RuntimeMapTileset,
  type ValidationIssue,
  type WildEntryRecord,
  type ZoneAppearanceRecord,
} from '@pokeworld/core';
import type { FamilyRecords } from './familyRecords';
import { appendPath } from './json';
import { buildWorldIndex } from './worldIndex';

/** Authored Tiled maps live in `content/maps/*.tmj`, one map per file. */
export const MAPS_SOURCE_DIRECTORY = 'maps';
const MAP_SOURCE_EXTENSION = '.tmj';
const MAP_ID_PATTERN = /^[a-z][a-z0-9-]*$/;
const KEBAB_PATTERN = /^[a-z][a-z0-9-]*$/;
const REQUIRED_LAYERS = ['ground', 'detail', 'overhead'] as const;
const OBJECT_LAYER_NAME = 'objects';
const MAP_OBJECT_KINDS = [
  'prop',
  'npc',
  'site',
  'transition',
  'spawn',
  'light',
] as const;
const MAP_ENVIRONMENT_VALUES: readonly MapEnvironment[] = [
  'town',
  'field',
  'interior',
];
const DIRECTIONS = new Set(['up', 'down', 'left', 'right']);
const SPAWN_ROLES = new Set(['player-start', 'entry', 'wild', 'unique']);
const TRANSITION_TRIGGERS = new Set(['enter', 'interact']);
const FLIP_FLAGS = 0xe0000000;

export interface MapContentResult {
  readonly families: Map<string, FamilyRecords>;
  readonly count: number;
}

interface MapSourceFile {
  readonly id: string;
  readonly location: string;
  readonly filePath: string;
}

type PropertyBag = ReadonlyMap<string, unknown>;

function issue(
  issues: ValidationIssue[],
  code: string,
  location: string,
  message: string,
  expected?: unknown,
  actual?: unknown,
): void {
  issues.push(validationIssue(code, location, message, expected, actual));
}

function propertyBag(
  properties: readonly MapSourceProperty[] | undefined,
  location: string,
  issues: ValidationIssue[],
): PropertyBag {
  const bag = new Map<string, unknown>();
  for (const property of properties ?? []) {
    if (bag.has(property.name)) {
      issue(
        issues,
        'MAP-PROPERTY',
        `${location}.properties.${property.name}`,
        `Property "${property.name}" is defined more than once.`,
      );
      continue;
    }
    bag.set(property.name, property.value);
  }
  return bag;
}

function stringProperty(
  bag: PropertyBag,
  name: string,
  location: string,
  issues: ValidationIssue[],
  required: boolean,
): string | undefined {
  const value = bag.get(name);
  if (value === undefined) {
    if (required) {
      issue(
        issues,
        'MAP-PROPERTY',
        `${location}.properties.${name}`,
        `Property "${name}" is required.`,
      );
    }
    return undefined;
  }
  if (typeof value !== 'string' || value.length === 0) {
    issue(
      issues,
      'MAP-PROPERTY',
      `${location}.properties.${name}`,
      `Property "${name}" must be a non-empty string.`,
      'string',
      typeof value,
    );
    return undefined;
  }
  return value;
}

function booleanProperty(
  bag: PropertyBag,
  name: string,
  location: string,
  issues: ValidationIssue[],
  required: boolean,
): boolean | undefined {
  const value = bag.get(name);
  if (value === undefined) {
    if (required) {
      issue(
        issues,
        'MAP-PROPERTY',
        `${location}.properties.${name}`,
        `Property "${name}" is required.`,
      );
    }
    return undefined;
  }
  if (typeof value !== 'boolean') {
    issue(
      issues,
      'MAP-PROPERTY',
      `${location}.properties.${name}`,
      `Property "${name}" must be a boolean.`,
      'boolean',
      typeof value,
    );
    return undefined;
  }
  return value;
}

function numberProperty(
  bag: PropertyBag,
  name: string,
  location: string,
  issues: ValidationIssue[],
  required: boolean,
): number | undefined {
  const value = bag.get(name);
  if (value === undefined) {
    if (required) {
      issue(
        issues,
        'MAP-PROPERTY',
        `${location}.properties.${name}`,
        `Property "${name}" is required.`,
      );
    }
    return undefined;
  }
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    issue(
      issues,
      'MAP-PROPERTY',
      `${location}.properties.${name}`,
      `Property "${name}" must be a finite number.`,
      'number',
      typeof value,
    );
    return undefined;
  }
  return value;
}

function assetIdProperty(
  bag: PropertyBag,
  name: string,
  location: string,
  issues: ValidationIssue[],
  assets: ReadonlySet<string>,
): string | undefined {
  const value = stringProperty(bag, name, location, issues, true);
  if (value === undefined) return undefined;
  if (!assets.has(value)) {
    issue(
      issues,
      'MAP-ASSET-UNKNOWN',
      `${location}.properties.${name}`,
      `Map asset "${value}" is not in the asset manifest.`,
      'an asset manifest id',
      value,
    );
    return undefined;
  }
  return value;
}

function decodeLayerData(
  layer: MapSourceTileLayer,
  cells: number,
  location: string,
  issues: ValidationIssue[],
): number[] | null {
  if (layer.compression !== undefined && layer.compression !== '') {
    issue(
      issues,
      'MAP-LAYER-ENCODING',
      `${location}.compression`,
      'Map layers may be CSV or uncompressed Base64 only.',
      'no compression',
      layer.compression,
    );
    return null;
  }
  if (typeof layer.data === 'string') {
    if (layer.encoding !== 'base64') {
      issue(
        issues,
        'MAP-LAYER-ENCODING',
        `${location}.encoding`,
        'A string layer must declare uncompressed Base64 encoding.',
        'base64',
        layer.encoding,
      );
      return null;
    }
    const buffer = Buffer.from(layer.data, 'base64');
    if (buffer.byteLength !== cells * 4) {
      issue(
        issues,
        'MAP-LAYER-DATA',
        `${location}.data`,
        'The Base64 layer does not hold one 32-bit gid per cell.',
        cells * 4,
        buffer.byteLength,
      );
      return null;
    }
    const values: number[] = [];
    for (let index = 0; index < cells; index += 1) {
      values.push(buffer.readUInt32LE(index * 4));
    }
    return values;
  }
  if (layer.encoding !== undefined && layer.encoding !== 'csv') {
    issue(
      issues,
      'MAP-LAYER-ENCODING',
      `${location}.encoding`,
      'An array layer must use CSV/plain JSON data.',
      'csv',
      layer.encoding,
    );
    return null;
  }
  if (layer.data.length !== cells) {
    issue(
      issues,
      'MAP-LAYER-DATA',
      `${location}.data`,
      'The layer data does not hold one gid per cell.',
      cells,
      layer.data.length,
    );
    return null;
  }
  return layer.data.map((value) => Math.trunc(value));
}

function tileAtGid(
  tilesets: readonly RuntimeMapTileset[],
  gid: number,
): RuntimeMapTile | null {
  for (const tileset of tilesets) {
    if (gid >= tileset.firstGid && gid < tileset.firstGid + tileset.tileCount) {
      return tileset.tiles.find((tile) => tile.id === gid - tileset.firstGid) ?? null;
    }
  }
  return null;
}

function compileTilesets(
  sourceTilesets: readonly MapSourceTileset[],
  map: { readonly tilewidth: number; readonly tileheight: number },
  locationBase: string,
  assets: ReadonlySet<string>,
  issues: ValidationIssue[],
): RuntimeMapTileset[] {
  const compiled: RuntimeMapTileset[] = [];
  const sorted = [...sourceTilesets].sort((left, right) => left.firstgid - right.firstgid);
  let previousEnd = 0;
  for (const tileset of sorted) {
    const location = `${locationBase}.tilesets.${tileset.name}`;
    if (tileset.firstgid <= previousEnd) {
      issue(
        issues,
        'MAP-TILESET-RANGE',
        `${location}.firstgid`,
        'Tileset firstgid ranges overlap.',
        previousEnd + 1,
        tileset.firstgid,
      );
    }
    previousEnd = Math.max(previousEnd, tileset.firstgid + tileset.tilecount - 1);
    if (tileset.tilewidth !== map.tilewidth || tileset.tileheight !== map.tileheight) {
      issue(
        issues,
        'MAP-TILESET-SIZE',
        location,
        'Embedded tileset tiles must match the map tile size.',
        `${map.tilewidth}x${map.tileheight}`,
        `${tileset.tilewidth}x${tileset.tileheight}`,
      );
    }
    const bag = propertyBag(tileset.properties, location, issues);
    const assetId = assetIdProperty(bag, 'assetId', location, issues, assets);
    const seenTileIds = new Set<number>();
    const tiles: RuntimeMapTile[] = [];
    for (const tile of tileset.tiles ?? []) {
      const tileLocation = `${location}.tiles.${tile.id}`;
      if (tile.id >= tileset.tilecount) {
        issue(
          issues,
          'MAP-TILE-BOUNDS',
          tileLocation,
          `Tile id ${tile.id} is outside the tileset's ${tileset.tilecount} tiles.`,
          tileset.tilecount - 1,
          tile.id,
        );
        continue;
      }
      if (seenTileIds.has(tile.id)) {
        issue(
          issues,
          'MAP-TILE-BOUNDS',
          tileLocation,
          `Tile id ${tile.id} is defined more than once.`,
        );
        continue;
      }
      seenTileIds.add(tile.id);
      const tileType = tile.type ?? tile.class;
      if (tileType === undefined) {
        issue(
          issues,
          'MAP-TILE-DEFINITION',
          `${tileLocation}.type`,
          'A tileset tile needs a Tiled type/class (its terrain type).',
        );
        continue;
      }
      const tileBag = propertyBag(tile.properties, tileLocation, issues);
      const walkable = booleanProperty(tileBag, 'walkable', tileLocation, issues, true);
      const parsed = runtimeMapTileSchema.safeParse({
        id: tile.id,
        type: tileType,
        walkable: walkable ?? false,
      });
      if (!parsed.success) {
        for (const entry of parsed.error.issues) {
          issue(
            issues,
            'MAP-TILE-DEFINITION',
            appendPath(tileLocation, entry.path),
            entry.message,
          );
        }
        continue;
      }
      tiles.push(parsed.data);
    }
    if (seenTileIds.size !== tileset.tilecount) {
      issue(
        issues,
        'MAP-TILE-DEFINITION',
        location,
        'Every tileset tile needs an id, terrain type, and walkable property.',
        tileset.tilecount,
        seenTileIds.size,
      );
    }
    const parsedTileset = runtimeMapTilesetSchema.safeParse({
      firstGid: tileset.firstgid,
      name: tileset.name,
      assetId: assetId ?? 'placeholder:art',
      tileCount: tileset.tilecount,
      columns: tileset.columns,
      tileWidth: tileset.tilewidth,
      tileHeight: tileset.tileheight,
      tiles: tiles.sort((left, right) => left.id - right.id),
    });
    if (!parsedTileset.success) {
      for (const entry of parsedTileset.error.issues) {
        issue(
          issues,
          'MAP-TILESET-DEFINITION',
          appendPath(location, entry.path),
          entry.message,
        );
      }
      continue;
    }
    compiled.push(parsedTileset.data);
  }
  return compiled.sort((left, right) => left.firstGid - right.firstGid);
}

function integerCoordinate(
  value: number | undefined,
  location: string,
  name: string,
  minimum: number,
  issues: ValidationIssue[],
): number | undefined {
  if (value === undefined || !Number.isInteger(value) || value < minimum) {
    issue(
      issues,
      'MAP-OBJECT-BOUNDS',
      location,
      `Object ${name} must be an integer >= ${minimum}.`,
      minimum,
      value,
    );
    return undefined;
  }
  return value;
}

function compileObject(
  object: MapSourceObject,
  context: {
    readonly mapLocation: string;
    readonly mapWidthPx: number;
    readonly mapHeightPx: number;
    readonly tileWidth: number;
    readonly tileHeight: number;
    readonly assets: ReadonlySet<string>;
  },
  issues: ValidationIssue[],
): { readonly object: RuntimeMapObject } | { readonly spawn: RuntimeMapSpawn } | null {
  const base = `${context.mapLocation}.objects.${object.name}`;
  if (!KEBAB_PATTERN.test(object.name)) {
    issue(
      issues,
      'MAP-OBJECT-ID',
      base,
      'An object name is its stable id; it must be kebab-case.',
      'kebab-case id',
      object.name,
    );
    return null;
  }
  const kind = object.type ?? object.class;
  if (kind === undefined || !(MAP_OBJECT_KINDS as readonly string[]).includes(kind)) {
    issue(
      issues,
      'MAP-OBJECT-TYPE',
      `${base}.type`,
      `Unknown map object type "${kind ?? ''}".`,
      [...MAP_OBJECT_KINDS],
      kind,
    );
    return null;
  }
  const x = integerCoordinate(object.x, `${base}.x`, 'x', 0, issues);
  const y = integerCoordinate(object.y, `${base}.y`, 'y', 0, issues);
  if (x === undefined || y === undefined) return null;
  const bag = propertyBag(object.properties, base, issues);
  if (kind === 'light') {
    const radius = numberProperty(bag, 'radius', base, issues, true);
    const color = stringProperty(bag, 'color', base, issues, true);
    const intensity = numberProperty(bag, 'intensity', base, issues, true);
    if (x >= context.mapWidthPx || y >= context.mapHeightPx) {
      issue(
        issues,
        'MAP-OBJECT-BOUNDS',
        base,
        'A light must sit inside the map.',
      );
      return null;
    }
    const parsed = lightObjectSchema.safeParse({
      kind: 'light',
      id: object.name,
      x,
      y,
      radius: radius ?? 1,
      color: color ?? '#ffffff',
      intensity: intensity ?? 0.5,
    });
    if (!parsed.success) {
      for (const entry of parsed.error.issues) {
        issue(issues, 'MAP-OBJECT-PROPERTY', appendPath(base, entry.path), entry.message);
      }
      return null;
    }
    return { object: parsed.data };
  }

  const width = integerCoordinate(object.width ?? 0, `${base}.width`, 'width', 1, issues);
  const height = integerCoordinate(object.height ?? 0, `${base}.height`, 'height', 1, issues);
  if (width === undefined || height === undefined) return null;
  if (x + width > context.mapWidthPx || y + height > context.mapHeightPx) {
    issue(
      issues,
      'MAP-OBJECT-BOUNDS',
      base,
      'An object extends outside the map bounds.',
      `${context.mapWidthPx}x${context.mapHeightPx}`,
      `${x + width}x${y + height}`,
    );
    return null;
  }
  const facing = stringProperty(bag, 'facing', base, issues, false);
  if (facing !== undefined && !DIRECTIONS.has(facing)) {
    issue(issues, 'MAP-OBJECT-PROPERTY', `${base}.properties.facing`, 'Unknown facing.', 'up|down|left|right', facing);
    return null;
  }
  const interactionId = stringProperty(bag, 'interactionId', base, issues, false);

  if (kind === 'prop' || kind === 'npc') {
    const assetId = assetIdProperty(bag, 'assetId', base, issues, context.assets);
    if (assetId === undefined) return null;
    if (kind === 'prop') {
      const blocks = booleanProperty(bag, 'blocks', base, issues, true);
      if (blocks === undefined) return null;
      const label = stringProperty(bag, 'label', base, issues, false);
      const artFrame = stringProperty(bag, 'artFrame', base, issues, false);
      const visibleWhenFlag = stringProperty(
        bag,
        'visibleWhenFlag',
        base,
        issues,
        false,
      );
      const hiddenWhenFlag = stringProperty(
        bag,
        'hiddenWhenFlag',
        base,
        issues,
        false,
      );
      const parsed = propObjectSchema.safeParse({
        kind: 'prop',
        id: object.name,
        x,
        y,
        width,
        height,
        assetId,
        blocks,
        ...(artFrame === undefined ? {} : { artFrame }),
        ...(label === undefined ? {} : { label }),
        ...(interactionId === undefined ? {} : { interactionId }),
        ...(visibleWhenFlag === undefined ? {} : { visibleWhenFlag }),
        ...(hiddenWhenFlag === undefined ? {} : { hiddenWhenFlag }),
      });
      if (!parsed.success) {
        for (const entry of parsed.error.issues) {
          issue(issues, 'MAP-OBJECT-PROPERTY', appendPath(base, entry.path), entry.message);
        }
        return null;
      }
      return { object: parsed.data };
    }
    const label = stringProperty(bag, 'label', base, issues, true);
    if (label === undefined) return null;
    const visibleWhenFlag = stringProperty(
      bag,
      'visibleWhenFlag',
      base,
      issues,
      false,
    );
    const hiddenWhenFlag = stringProperty(
      bag,
      'hiddenWhenFlag',
      base,
      issues,
      false,
    );
    const parsed = npcObjectSchema.safeParse({
      kind: 'npc',
      id: object.name,
      x,
      y,
      width,
      height,
      name: label,
      label,
      facing: facing ?? 'down',
      assetId,
      ...(interactionId === undefined ? {} : { interactionId }),
      ...(visibleWhenFlag === undefined ? {} : { visibleWhenFlag }),
      ...(hiddenWhenFlag === undefined ? {} : { hiddenWhenFlag }),
    });
    if (!parsed.success) {
      for (const entry of parsed.error.issues) {
        issue(issues, 'MAP-OBJECT-PROPERTY', appendPath(base, entry.path), entry.message);
      }
      return null;
    }
    return { object: parsed.data };
  }

  if (kind === 'site') {
    const siteKind = stringProperty(bag, 'siteKind', base, issues, true);
    const label = stringProperty(bag, 'label', base, issues, true);
    if (siteKind === undefined || label === undefined) return null;
    const parsed = siteObjectSchema.safeParse({
      kind: 'site',
      id: object.name,
      x,
      y,
      width,
      height,
      siteKind,
      label,
      ...(interactionId === undefined ? {} : { interactionId }),
    });
    if (!parsed.success) {
      for (const entry of parsed.error.issues) {
        issue(issues, 'MAP-OBJECT-PROPERTY', appendPath(base, entry.path), entry.message);
      }
      return null;
    }
    return { object: parsed.data };
  }

  if (kind === 'transition') {
    const trigger = stringProperty(bag, 'trigger', base, issues, true);
    const targetZone = stringProperty(bag, 'targetZone', base, issues, true);
    const targetSubArea = stringProperty(bag, 'targetSubArea', base, issues, true);
    const targetAnchor = stringProperty(bag, 'targetAnchor', base, issues, true);
    const visibleWhenFlag = stringProperty(
      bag,
      'visibleWhenFlag',
      base,
      issues,
      false,
    );
    const hiddenWhenFlag = stringProperty(
      bag,
      'hiddenWhenFlag',
      base,
      issues,
      false,
    );
    if (trigger !== undefined && !TRANSITION_TRIGGERS.has(trigger)) {
      issue(issues, 'MAP-OBJECT-PROPERTY', `${base}.properties.trigger`, 'Unknown transition trigger.', 'enter|interact', trigger);
      return null;
    }
    if (
      trigger === undefined ||
      targetZone === undefined ||
      targetSubArea === undefined ||
      targetAnchor === undefined
    ) {
      return null;
    }
    const label = stringProperty(bag, 'label', base, issues, false);
    const parsed = transitionObjectSchema.safeParse({
      kind: 'transition',
      id: object.name,
      x,
      y,
      width,
      height,
      trigger,
      target: {
        zoneId: targetZone,
        subAreaId: targetSubArea,
        anchorId: targetAnchor,
      },
      ...(label === undefined ? {} : { label }),
      ...(visibleWhenFlag === undefined ? {} : { visibleWhenFlag }),
      ...(hiddenWhenFlag === undefined ? {} : { hiddenWhenFlag }),
    });
    if (!parsed.success) {
      for (const entry of parsed.error.issues) {
        issue(issues, 'MAP-OBJECT-PROPERTY', appendPath(base, entry.path), entry.message);
      }
      return null;
    }
    return { object: parsed.data };
  }

  // Spawn.
  const role = stringProperty(bag, 'role', base, issues, true);
  const anchorId = stringProperty(bag, 'anchorId', base, issues, true);
  if (role === undefined || anchorId === undefined) return null;
  if (!SPAWN_ROLES.has(role)) {
    issue(issues, 'MAP-OBJECT-PROPERTY', `${base}.properties.role`, 'Unknown spawn role.', [...SPAWN_ROLES], role);
    return null;
  }
  const referenceId = stringProperty(bag, 'referenceId', base, issues, false);
  const tileX = Math.floor(x / context.tileWidth);
  const tileY = Math.floor(y / context.tileHeight);
  const parsed = runtimeMapSpawnSchema.safeParse({
    id: object.name,
    role,
    anchorId,
    tileX,
    tileY,
    facing: facing ?? 'down',
    ...(referenceId === undefined ? {} : { referenceId }),
  });
  if (!parsed.success) {
    for (const entry of parsed.error.issues) {
      issue(issues, 'MAP-OBJECT-PROPERTY', appendPath(base, entry.path), entry.message);
    }
    return null;
  }
  return { spawn: parsed.data };
}

interface CompiledMap {
  readonly record: RuntimeMapRecord;
  readonly index: {
    readonly id: string;
    readonly zoneId: string;
    readonly subAreaId: string;
    readonly name: string;
    readonly environment: MapEnvironment;
    readonly width: number;
    readonly height: number;
    readonly startMap: boolean;
    readonly startAnchorId: string;
  };
  readonly fastTravel: 'allowed' | 'disabled';
  readonly fastTravelReason?: string;
}

function compileMap(
  file: MapSourceFile,
  source: ReturnType<typeof mapSourceSchema.parse>,
  context: {
    readonly assets: ReadonlySet<string>;
    readonly zones: ReadonlySet<string>;
  },
  issues: ValidationIssue[],
): CompiledMap | null {
  const location = file.location;
  const issueCountBefore = issues.length;
  if (source.infinite === true) {
    issue(issues, 'MAP-SOURCE-SCHEMA', `${location}.infinite`, 'Infinite maps are not supported.');
  }
  if (source.width > MAP_MAX_TILES || source.height > MAP_MAX_TILES) {
    issue(
      issues,
      'MAP-SIZE',
      location,
      `A map is at most ${MAP_MAX_TILES}x${MAP_MAX_TILES} tiles.`,
      MAP_MAX_TILES,
      Math.max(source.width, source.height),
    );
  }
  const mapBag = propertyBag(source.properties, location, issues);
  const id = stringProperty(mapBag, 'id', location, issues, true);
  if (id !== undefined && id !== file.id) {
    issue(
      issues,
      'MAP-ID',
      `${location}.properties.id`,
      'The map id property must equal the source file name.',
      file.id,
      id,
    );
  }
  const name = stringProperty(mapBag, 'name', location, issues, true);
  const zoneId = stringProperty(mapBag, 'zoneId', location, issues, true);
  if (zoneId !== undefined && !context.zones.has(zoneId)) {
    issue(
      issues,
      'MAP-ZONE-UNKNOWN',
      `${location}.properties.zoneId`,
      `Map zone "${zoneId}" is not an admitted zone.`,
      'an admitted zone id',
      zoneId,
    );
  }
  const subAreaId = stringProperty(mapBag, 'subAreaId', location, issues, true);
  if (subAreaId !== undefined && !KEBAB_PATTERN.test(subAreaId)) {
    issue(issues, 'MAP-PROPERTY', `${location}.properties.subAreaId`, 'subAreaId must be kebab-case.');
  }
  const environmentValue = stringProperty(mapBag, 'environment', location, issues, true);
  const environment = MAP_ENVIRONMENT_VALUES.find((value) => value === environmentValue);
  if (environmentValue !== undefined && environment === undefined) {
    issue(
      issues,
      'MAP-PROPERTY',
      `${location}.properties.environment`,
      'Unknown map environment.',
      [...MAP_ENVIRONMENT_VALUES],
      environmentValue,
    );
  }
  const startMap = booleanProperty(mapBag, 'startMap', location, issues, false) ?? false;
  const allowNoTransitions =
    booleanProperty(mapBag, 'allowNoTransitions', location, issues, false) ?? false;
  const fastTravelValue = stringProperty(mapBag, 'fastTravel', location, issues, false);
  if (
    fastTravelValue !== undefined &&
    fastTravelValue !== 'allowed' &&
    fastTravelValue !== 'disabled'
  ) {
    issue(
      issues,
      'MAP-PROPERTY',
      `${location}.properties.fastTravel`,
      'Unknown fast-travel policy.',
      ['allowed', 'disabled'],
      fastTravelValue,
    );
  }
  const fastTravel: 'allowed' | 'disabled' =
    fastTravelValue === 'disabled' ? 'disabled' : 'allowed';
  const fastTravelReason = stringProperty(
    mapBag,
    'fastTravelReason',
    location,
    issues,
    false,
  );
  if (fastTravel === 'disabled' && fastTravelReason === undefined) {
    issue(
      issues,
      'MAP-PROPERTY',
      `${location}.properties.fastTravelReason`,
      'A map that disables fast travel must state the visible reason.',
    );
  }

  const tilesets = compileTilesets(
    source.tilesets,
    { tilewidth: source.tilewidth, tileheight: source.tileheight },
    location,
    context.assets,
    issues,
  );
  const cells = source.width * source.height;
  const layerByName = new Map<string, MapSourceLayer>();
  for (const layer of source.layers) {
    if (layerByName.has(layer.name)) {
      issue(issues, 'MAP-LAYER-DUPLICATE', `${location}.layers.${layer.name}`, `Layer "${layer.name}" is defined more than once.`);
      continue;
    }
    layerByName.set(layer.name, layer);
  }
  const tileLayerName = (name: string): MapSourceTileLayer | null => {
    const layer = layerByName.get(name);
    if (layer === undefined) {
      issue(issues, 'MAP-LAYER-MISSING', `${location}.layers.${name}`, `Map layer "${name}" is required.`);
      return null;
    }
    if (layer.type !== 'tilelayer') {
      issue(issues, 'MAP-LAYER-KIND', `${location}.layers.${name}`, `Layer "${name}" must be a tile layer.`, 'tilelayer', layer.type);
      return null;
    }
    return layer;
  };
  const layerData: Record<'ground' | 'detail' | 'overhead', number[]> = {
    ground: [],
    detail: [],
    overhead: [],
  };
  for (const name of REQUIRED_LAYERS) {
    const layer = tileLayerName(name);
    if (layer === null) continue;
    if (layer.width !== source.width || layer.height !== source.height) {
      issue(
        issues,
        'MAP-LAYER-SIZE',
        `${location}.layers.${name}`,
        'Layer dimensions must equal the map dimensions.',
        `${source.width}x${source.height}`,
        `${layer.width}x${layer.height}`,
      );
      continue;
    }
    const data = decodeLayerData(layer, cells, `${location}.layers.${name}`, issues);
    if (data === null) continue;
    layerData[name] = data;
  }
  for (const layer of source.layers) {
    if (layer.type === 'tilelayer') {
      if (!(REQUIRED_LAYERS as readonly string[]).includes(layer.name)) {
        issue(
          issues,
          'MAP-LAYER-KIND',
          `${location}.layers.${layer.name}`,
          `Tile layer "${layer.name}" is not one of the accepted ground/detail/overhead layers.`,
          [...REQUIRED_LAYERS],
          layer.name,
        );
      }
    } else if (layer.name !== OBJECT_LAYER_NAME) {
      issue(
        issues,
        'MAP-LAYER-KIND',
        `${location}.layers.${layer.name}`,
        `Object layer "${layer.name}" is not the accepted objects layer.`,
        OBJECT_LAYER_NAME,
        layer.name,
      );
    }
  }

  const objectLayer = layerByName.get(OBJECT_LAYER_NAME);
  if (objectLayer === undefined) {
    issue(issues, 'MAP-LAYER-MISSING', `${location}.layers.${OBJECT_LAYER_NAME}`, 'The objects layer is required.');
  } else if (objectLayer.type !== 'objectgroup') {
    issue(issues, 'MAP-LAYER-KIND', `${location}.layers.${OBJECT_LAYER_NAME}`, 'The objects layer must be an object layer.', 'objectgroup', objectLayer.type);
  }

  const gidLookup = (gid: number, cellLocation: string): RuntimeMapTile | null => {
    if ((gid & FLIP_FLAGS) !== 0) {
      issue(issues, 'MAP-TILE-FLAG', cellLocation, 'Flipped or rotated tiles are not supported.');
      return null;
    }
    const tile = tileAtGid(tilesets, gid);
    if (tile === null) {
      issue(
        issues,
        'MAP-TILE-BOUNDS',
        cellLocation,
        `Tile gid ${gid} is outside the embedded tilesets.`,
        tilesets.reduce((total, tileset) => Math.max(total, tileset.firstGid + tileset.tileCount - 1), 0),
        gid,
      );
    }
    return tile;
  };
  for (const layer of REQUIRED_LAYERS) {
    const data = layerData[layer];
    if (data.length !== cells) continue;
    for (let index = 0; index < data.length; index += 1) {
      const gid = data[index] ?? 0;
      if (gid === 0) continue;
      gidLookup(gid, `${location}.layers.${layer}.data[${index}]`);
    }
  }

  const collision = layerData.ground.map((gid) => {
    if (gid === 0) return false;
    const tile = tileAtGid(tilesets, gid);
    return tile === null || !tile.walkable;
  });

  const objects: RuntimeMapObject[] = [];
  let spawns: RuntimeMapSpawn[] = [];
  const names = new Set<string>();
  if (objectLayer !== undefined && objectLayer.type === 'objectgroup') {
    for (const object of objectLayer.objects) {
      if (names.has(object.name)) {
        issue(issues, 'MAP-OBJECT-ID', `${location}.objects.${object.name}`, `Object id "${object.name}" is defined more than once.`);
        continue;
      }
      names.add(object.name);
      const compiled = compileObject(
        object,
        {
          mapLocation: location,
          mapWidthPx: source.width * source.tilewidth,
          mapHeightPx: source.height * source.tileheight,
          tileWidth: source.tilewidth,
          tileHeight: source.tileheight,
          assets: context.assets,
        },
        issues,
      );
      if (compiled === null) continue;
      if ('object' in compiled) objects.push(compiled.object);
      else spawns.push(compiled.spawn);
    }
  }
  objects.sort((left, right) => (left.id < right.id ? -1 : left.id > right.id ? 1 : 0));
  spawns = spawns.sort((left, right) => (left.id < right.id ? -1 : left.id > right.id ? 1 : 0));
  for (const spawn of spawns) {
    if (spawn.tileX >= source.width || spawn.tileY >= source.height) {
      issue(issues, 'MAP-OBJECT-BOUNDS', `${location}.objects.${spawn.id}`, 'A spawn must sit inside the map.');
    }
  }
  const playerStarts = spawns.filter((spawn) => spawn.role === 'player-start');
  if (playerStarts.length !== 1) {
    issue(
      issues,
      'MAP-PLAYER-START',
      `${location}.objects`,
      'A map needs exactly one player-start spawn.',
      1,
      playerStarts.length,
    );
  }
  const anchors = new Set<string>();
  for (const spawn of spawns) {
    if (anchors.has(spawn.anchorId)) {
      issue(issues, 'MAP-SPAWN-ANCHOR', `${location}.objects.${spawn.id}`, `Anchor "${spawn.anchorId}" is defined more than once.`);
    }
    anchors.add(spawn.anchorId);
  }
  for (const object of objects) {
    // Props block only when authored as blocking; every NPC footprint blocks
    // so the player faces an NPC from the adjacent tile instead of walking
    // through them.
    const blocks =
      (object.kind === 'prop' && object.blocks) || object.kind === 'npc';
    if (!blocks) continue;
    const minX = Math.floor(object.x / source.tilewidth);
    const minY = Math.floor(object.y / source.tileheight);
    const maxX = Math.ceil((object.x + object.width) / source.tilewidth) - 1;
    const maxY = Math.ceil((object.y + object.height) / source.tileheight) - 1;
    for (let tileY = minY; tileY <= maxY; tileY += 1) {
      for (let tileX = minX; tileX <= maxX; tileX += 1) {
        if (tileX < 0 || tileY < 0 || tileX >= source.width || tileY >= source.height) continue;
        collision[tileY * source.width + tileX] = true;
      }
    }
  }
  for (const spawn of spawns) {
    if (collision[spawn.tileY * source.width + spawn.tileX] === true) {
      issue(
        issues,
        'MAP-SPAWN-BLOCKED',
        `${location}.objects.${spawn.id}`,
        'A spawn anchor must sit on a walkable tile.',
      );
    }
  }
  const transitions = objects.filter((object) => object.kind === 'transition');
  if (transitions.length === 0 && !allowNoTransitions) {
    issue(
      issues,
      'MAP-TRANSITION-MISSING',
      `${location}.objects`,
      'A map needs at least one transition unless allowNoTransitions is set.',
    );
  }
  for (const entry of transitions) {
    if (entry.kind !== 'transition' || entry.trigger !== 'enter') continue;
    for (let tileY = Math.floor(entry.y / source.tileheight); tileY <= Math.ceil((entry.y + entry.height) / source.tileheight) - 1; tileY += 1) {
      for (let tileX = Math.floor(entry.x / source.tilewidth); tileX <= Math.ceil((entry.x + entry.width) / source.tilewidth) - 1; tileX += 1) {
        if (collision[tileY * source.width + tileX] === true) {
          issue(
            issues,
            'MAP-TRANSITION-BLOCKED',
            `${location}.objects.${entry.id}`,
            'An enter transition must cover only walkable tiles.',
          );
        }
      }
    }
  }
  const requiredSites = (stringProperty(mapBag, 'requiredSites', location, issues, false) ?? '')
    .split(',')
    .map((value) => value.trim())
    .filter((value) => value.length > 0);
  const siteKinds = new Set(
    objects.flatMap((object) => (object.kind === 'site' ? [object.siteKind] : [])),
  );
  for (const siteKind of requiredSites) {
    if (!siteKinds.has(siteKind)) {
      issue(
        issues,
        'MAP-SITE-REQUIRED',
        `${location}.objects`,
        `Required site "${siteKind}" is missing from the map.`,
        siteKind,
        null,
      );
    }
  }

  if (issues.length > issueCountBefore) return null;
  if (
    id === undefined ||
    name === undefined ||
    zoneId === undefined ||
    subAreaId === undefined ||
    environment === undefined ||
    playerStarts.length !== 1
  ) {
    return null;
  }
  const startAnchorId = playerStarts[0]!.anchorId;
  const recordResult = runtimeMapSchema.safeParse({
    schemaVersion: MAP_SCHEMA_VERSION,
    id: file.id,
    name,
    zoneId,
    subAreaId,
    environment,
    width: source.width,
    height: source.height,
    tileWidth: source.tilewidth,
    tileHeight: source.tileheight,
    tilesets,
    layers: layerData,
    collision,
    objects,
    spawns,
  });
  if (!recordResult.success) {
    for (const entry of recordResult.error.issues) {
      issue(
        issues,
        'MAP-SOURCE-SCHEMA',
        appendPath(location, entry.path),
        entry.message,
      );
    }
    return null;
  }
  const record = recordResult.data;
  const indexResult = mapIndexRecordSchema.safeParse({
    schemaVersion: MAP_INDEX_SCHEMA_VERSION,
    id: file.id,
    zoneId,
    subAreaId,
    name,
    environment,
    width: source.width,
    height: source.height,
    startMap,
    startAnchorId,
  });
  if (!indexResult.success) {
    for (const entry of indexResult.error.issues) {
      issue(
        issues,
        'MAP-SOURCE-SCHEMA',
        appendPath(`${location}.index`, entry.path),
        entry.message,
      );
    }
    return null;
  }
  const serialized = canonicalJson(record);
  const gzipBytes = gzipSync(Buffer.from(serialized, 'utf8'), { level: 9 }).length;
  if (gzipBytes > MAP_MAX_GZIP_BYTES) {
    issue(
      issues,
      'MAP-BUDGET',
      location,
      `Compiled map "${file.id}" is ${gzipBytes} gzip bytes, over the ${MAP_MAX_GZIP_BYTES}-byte budget.`,
      MAP_MAX_GZIP_BYTES,
      gzipBytes,
    );
    return null;
  }
  return {
    record,
    index: indexResult.data,
    fastTravel,
    ...(fastTravelReason === undefined ? {} : { fastTravelReason }),
  };
}

/**
 * Load every authored `.tmj` under the maps directory, compile runtime scene
 * data, validate source shape/layers/tile bounds/objects/sites/transitions
 * and budgets, and validate transition targets across the whole map set.
 */
export function loadMapContent(
  mapsDir: string,
  families: ReadonlyMap<string, FamilyRecords>,
  issues: ValidationIssue[],
): MapContentResult {
  if (!existsSync(mapsDir)) {
    return { families: new Map(), count: 0 };
  }
  const files = readdirSync(mapsDir)
    .filter((name) => name.endsWith(MAP_SOURCE_EXTENSION))
    .sort();
  if (files.length === 0) return { families: new Map(), count: 0 };
  const assets = new Set(Object.keys(families.get(ASSETS_FAMILY_ID)?.records ?? {}));
  const zones = new Set(Object.keys(families.get(ZONE_FAMILY_ID)?.records ?? {}));
  const compiled: CompiledMap[] = [];
  for (const fileName of files) {
    const id = fileName.slice(0, -MAP_SOURCE_EXTENSION.length);
    const location = `${MAPS_SOURCE_DIRECTORY}.${id}`;
    if (!MAP_ID_PATTERN.test(id)) {
      issue(
        issues,
        'MAP-FILE-NAME',
        location,
        'A map source file name must be a kebab-case map id.',
      );
      continue;
    }
    const filePath = path.join(mapsDir, fileName);
    let raw: unknown;
    try {
      raw = JSON.parse(readFileSync(filePath, 'utf8'));
    } catch {
      issue(issues, 'MAP-SOURCE-SCHEMA', location, 'The map source is not valid JSON.');
      continue;
    }
    const parsed = mapSourceSchema.safeParse(raw);
    if (!parsed.success) {
      for (const entry of parsed.error.issues) {
        issue(
          issues,
          'MAP-SOURCE-SCHEMA',
          appendPath(location, entry.path),
          entry.message,
        );
      }
      continue;
    }
    const result = compileMap(
      { id, location, filePath },
      parsed.data,
      { assets, zones },
      issues,
    );
    if (result !== null) compiled.push(result);
  }
  const byLocation = new Map<string, CompiledMap>();
  for (const map of compiled) {
    const key = `${map.index.zoneId}/${map.index.subAreaId}`;
    if (byLocation.has(key)) {
      issue(
        issues,
        'MAP-SUBAREA-DUPLICATE',
        `${MAPS_SOURCE_DIRECTORY}.${map.index.id}`,
        `Another map already fills ${key}.`,
        byLocation.get(key)!.index.id,
        map.index.id,
      );
      continue;
    }
    byLocation.set(key, map);
  }
  const startMaps = compiled.filter((map) => map.index.startMap);
  if (startMaps.length !== 1) {
    issue(
      issues,
      'MAP-START-MAP',
      MAPS_SOURCE_DIRECTORY,
      'Exactly one authored map must be the start map.',
      1,
      startMaps.length,
    );
  }
  for (const map of compiled) {
    for (const object of map.record.objects) {
      if (object.kind !== 'transition') continue;
      const target = byLocation.get(`${object.target.zoneId}/${object.target.subAreaId}`);
      const location = `${MAPS_SOURCE_DIRECTORY}.${map.index.id}.objects.${object.id}`;
      if (target === undefined) {
        issue(
          issues,
          'MAP-TRANSITION-TARGET',
          location,
          `Transition target ${object.target.zoneId}/${object.target.subAreaId} is not an authored map.`,
          'an authored map',
          `${object.target.zoneId}/${object.target.subAreaId}`,
        );
        continue;
      }
      if (!target.record.spawns.some((spawn) => spawn.anchorId === object.target.anchorId)) {
        issue(
          issues,
          'MAP-TRANSITION-ANCHOR',
          location,
          `Transition target anchor "${object.target.anchorId}" does not exist in map "${target.index.id}".`,
          'an existing spawn anchor',
          object.target.anchorId,
        );
      }
    }
  }
  // Wild spawn nodes: every node references a zone appearance in its own
  // zone, and every primary appearance of a mapped zone has at least one
  // visible node. This fixes the slice's 35/35 requirement as content, not a
  // hand-maintained code list.
  const appearances = (families.get(ZONE_APPEARANCE_FAMILY_ID)?.records ??
    {}) as Record<string, ZoneAppearanceRecord>;
  const entries = (families.get(WILD_ENTRY_FAMILY_ID)?.records ?? {}) as Record<
    string,
    WildEntryRecord
  >;
  const mappedZones = new Set(compiled.map((map) => map.index.zoneId));
  const covered = new Map<string, Set<string>>();
  for (const map of compiled) {
    for (const spawn of map.record.spawns) {
      if (spawn.role !== 'wild') continue;
      const location = `${MAPS_SOURCE_DIRECTORY}.${map.index.id}.objects.${spawn.id}`;
      if (spawn.referenceId === undefined) {
        issue(
          issues,
          'MAP-SPAWN-REFERENCE',
          location,
          'A wild spawn node must name the zone appearance it realises.',
        );
        continue;
      }
      const appearance = appearances[spawn.referenceId];
      if (appearance === undefined) {
        issue(
          issues,
          'MAP-SPAWN-REFERENCE',
          location,
          `Wild spawn node "${spawn.id}" references unknown appearance "${spawn.referenceId}".`,
          'an authored zone appearance id',
          spawn.referenceId,
        );
        continue;
      }
      if (appearance.zoneId !== map.index.zoneId) {
        issue(
          issues,
          'MAP-SPAWN-REFERENCE',
          location,
          `Wild spawn node "${spawn.id}" places appearance "${spawn.referenceId}" outside its zone.`,
          map.index.zoneId,
          appearance.zoneId,
        );
        continue;
      }
      if (entries[appearance.entryId] === undefined) {
        issue(
          issues,
          'MAP-SPAWN-REFERENCE',
          location,
          `Wild spawn node "${spawn.id}" resolves appearance "${spawn.referenceId}" to unknown wild entry "${appearance.entryId}".`,
          'an authored wild entry id',
          appearance.entryId,
        );
        continue;
      }
      const zoneCovered = covered.get(appearance.zoneId) ?? new Set<string>();
      zoneCovered.add(appearance.id);
      covered.set(appearance.zoneId, zoneCovered);
    }
  }
  for (const appearance of Object.values(appearances).sort((left, right) =>
    left.id < right.id ? -1 : left.id > right.id ? 1 : 0,
  )) {
    if (appearance.placement !== 'primary') continue;
    if (!mappedZones.has(appearance.zoneId)) continue;
    if (covered.get(appearance.zoneId)?.has(appearance.id) === true) continue;
    issue(
      issues,
      'MAP-SPAWN-COVERAGE',
      `${MAPS_SOURCE_DIRECTORY}.${appearance.zoneId}`,
      `Primary appearance "${appearance.id}" has no visible spawn node in any authored map.`,
      'at least one visible wild spawn node',
      appearance.id,
    );
  }

  // Unique confrontation nodes are not wild entries. Their reference names an
  // admitted species; the application derives visibility from the mythical
  // quest's confrontation beat and the unique slot (#84).
  const species = new Set(
    Object.keys(families.get(SPECIES_FAMILY_ID)?.records ?? {}),
  );
  for (const map of compiled) {
    for (const spawn of map.record.spawns) {
      if (spawn.role !== 'unique') continue;
      const location = `${MAPS_SOURCE_DIRECTORY}.${map.index.id}.objects.${spawn.id}`;
      if (spawn.referenceId === undefined) {
        issue(
          issues,
          'MAP-SPAWN-REFERENCE',
          location,
          'A unique spawn node must name the species it confronts.',
        );
        continue;
      }
      if (!species.has(spawn.referenceId)) {
        issue(
          issues,
          'MAP-SPAWN-REFERENCE',
          location,
          `Unique spawn node "${spawn.id}" references unknown species "${spawn.referenceId}".`,
          'an admitted species id',
          spawn.referenceId,
        );
      }
    }
  }

  const worldIndex = buildWorldIndex(
    compiled.map((map) => ({
      record: map.record,
      fastTravel: map.fastTravel,
      ...(map.fastTravelReason === undefined
        ? {}
        : { fastTravelReason: map.fastTravelReason }),
    })),
    issues,
  );
  const mapRecords: Record<string, Record<string, unknown>> = {};
  const indexRecords: Record<string, Record<string, unknown>> = {};
  for (const map of compiled) {
    mapRecords[map.index.id] = map.record as unknown as Record<string, unknown>;
    indexRecords[map.index.id] = map.index as unknown as Record<string, unknown>;
  }
  const familiesOut = new Map<string, FamilyRecords>();
  familiesOut.set(MAPS_FAMILY_ID, {
    schemaVersion: MAP_SCHEMA_VERSION,
    records: mapRecords,
  });
  familiesOut.set(MAP_INDEX_FAMILY_ID, {
    schemaVersion: MAP_INDEX_SCHEMA_VERSION,
    records: indexRecords,
  });
  familiesOut.set(WORLD_INDEX_FAMILY_ID, worldIndex.family);
  return { families: familiesOut, count: compiled.length };
}

/** Re-exported for tests and future map-object tickets. */
export { runtimeMapObjectSchema };
