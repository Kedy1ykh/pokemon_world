// Shared, content-driven helpers for the production slice smoke journey.
// They only read the compiled content bundle to plan legal movement; they
// never read or modify the running game's save.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type {
  ActiveSpawn,
  ContentManifest,
  RuntimeMapObject,
  RuntimeMapRecord,
} from '@pokeworld/core';

export type DirectionName = 'up' | 'down' | 'left' | 'right';

export interface Direction {
  readonly dx: number;
  readonly dy: number;
  readonly key: string;
}

export const DIRECTIONS: Readonly<Record<DirectionName, Direction>> = {
  up: { dx: 0, dy: -1, key: 'ArrowUp' },
  down: { dx: 0, dy: 1, key: 'ArrowDown' },
  left: { dx: -1, dy: 0, key: 'ArrowLeft' },
  right: { dx: 1, dy: 0, key: 'ArrowRight' },
};

export const DIRECTION_NAMES: readonly DirectionName[] = [
  'up',
  'down',
  'left',
  'right',
];

export const DIRECTION_KEYS: Readonly<Record<DirectionName, string>> = {
  up: DIRECTIONS.up.key,
  down: DIRECTIONS.down.key,
  left: DIRECTIONS.left.key,
  right: DIRECTIONS.right.key,
};

export type RuntimeMapTransition = Extract<
  RuntimeMapObject,
  { kind: 'transition' }
>;

export type RuntimeMapSpawn = RuntimeMapRecord['spawns'][number];

/** Map objects that carry a tile footprint (everything except lights). */
export type TileObject = Exclude<RuntimeMapObject, { kind: 'light' }>;

export interface LoadedContent {
  readonly manifest: ContentManifest;
  family<T>(familyId: string): Record<string, T>;
  families(familyId: string): Readonly<Record<string, string>>;
  recordsByChunk(chunkId: string): Record<string, unknown>;
}

export function loadContent(contentDir: string): LoadedContent {
  const manifest = JSON.parse(
    readFileSync(path.join(contentDir, 'manifest.json'), 'utf8'),
  ) as ContentManifest;
  const chunkById = new Map(
    manifest.chunks.map((chunk) => [chunk.id, chunk] as const),
  );
  const familyById = new Map(
    manifest.families.map((family) => [family.id, family] as const),
  );
  const chunkCache = new Map<string, Record<string, unknown>>();
  const recordsByChunk = (chunkId: string): Record<string, unknown> => {
    const cached = chunkCache.get(chunkId);
    if (cached !== undefined) return cached;
    const chunk = chunkById.get(chunkId);
    if (chunk === undefined) throw new Error(`Unknown content chunk ${chunkId}`);
    const file = path.join(
      contentDir,
      'chunks',
      `${chunk.contentHash.replace(/^sha256-/, '')}.json`,
    );
    const parsed = JSON.parse(readFileSync(file, 'utf8')) as {
      records: Record<string, unknown>;
    };
    chunkCache.set(chunkId, parsed.records);
    return parsed.records;
  };
  const familyRecords = (familyId: string): Record<string, unknown> => {
    const entry = familyById.get(familyId);
    if (entry === undefined) {
      throw new Error(`Unknown content family ${familyId}`);
    }
    const records: Record<string, unknown> = {};
    for (const [id, chunkId] of Object.entries(entry.records)) {
      records[id] = recordsByChunk(chunkId)[id];
    }
    return records;
  };
  return {
    manifest,
    recordsByChunk,
    family: <T>(familyId: string) =>
      familyRecords(familyId) as Record<string, T>,
    families: (familyId) => familyById.get(familyId)?.records ?? {},
  };
}

function tileIndexOf(map: RuntimeMapRecord, x: number, y: number): number {
  return y * map.width + x;
}

/** True when a tile is not walkable for the player according to the compiled map. */
export function isBlockedTile(
  map: RuntimeMapRecord,
  x: number,
  y: number,
): boolean {
  if (x < 0 || y < 0 || x >= map.width || y >= map.height) return true;
  return map.collision[tileIndexOf(map, x, y)] === true;
}

/**
 * Tiles that fire something when the player steps onto them: enter
 * transitions, enter-bound interaction objects, and visible wild spawns.
 * Path planning treats these as blocked unless called out as the goal.
 */
export function specialTiles(
  map: RuntimeMapRecord,
  activeSpawns: readonly ActiveSpawn[] = [],
): Set<number> {
  const special = new Set<number>();
  for (const object of map.objects) {
    if (object.kind === 'transition' && object.trigger === 'enter') {
      for (
        let y = Math.floor(object.y / map.tileHeight);
        y <= Math.ceil((object.y + object.height) / map.tileHeight) - 1;
        y += 1
      ) {
        for (
          let x = Math.floor(object.x / map.tileWidth);
          x <= Math.ceil((object.x + object.width) / map.tileWidth) - 1;
          x += 1
        ) {
          special.add(tileIndexOf(map, x, y));
        }
      }
    }
    if (
      object.kind !== 'light' &&
      object.kind !== 'transition' &&
      object.interactionId !== undefined
    ) {
      for (
        let y = Math.floor(object.y / map.tileHeight);
        y <= Math.ceil((object.y + object.height) / map.tileHeight) - 1;
        y += 1
      ) {
        for (
          let x = Math.floor(object.x / map.tileWidth);
          x <= Math.ceil((object.x + object.width) / map.tileWidth) - 1;
          x += 1
        ) {
          special.add(tileIndexOf(map, x, y));
        }
      }
    }
  }
  for (const spawn of activeSpawns) {
    special.add(tileIndexOf(map, spawn.tileX, spawn.tileY));
  }
  return special;
}

export interface TilePoint {
  readonly x: number;
  readonly y: number;
}

interface PathNode {
  readonly x: number;
  readonly y: number;
  readonly previous: PathNode | null;
  readonly direction: DirectionName | null;
}

/** Breadth-first tile path. Returns the directions from `from` to `to`. */
export function findPath(
  map: RuntimeMapRecord,
  from: TilePoint,
  to: TilePoint,
  blockedTiles: ReadonlySet<number> = new Set(),
): DirectionName[] | null {
  const start: PathNode = {
    x: from.x,
    y: from.y,
    previous: null,
    direction: null,
  };
  const queue: PathNode[] = [start];
  const seen = new Set([tileIndexOf(map, start.x, start.y)]);
  while (queue.length > 0) {
    const current = queue.shift();
    if (current === undefined) break;
    if (current.x === to.x && current.y === to.y) {
      const steps: DirectionName[] = [];
      let node: PathNode = current;
      while (node.previous !== null) {
        if (node.direction !== null) steps.push(node.direction);
        node = node.previous;
      }
      return steps.reverse();
    }
    for (const name of DIRECTION_NAMES) {
      const delta = DIRECTIONS[name];
      const x = current.x + delta.dx;
      const y = current.y + delta.dy;
      const index = tileIndexOf(map, x, y);
      if (seen.has(index)) continue;
      if (isBlockedTile(map, x, y)) continue;
      const isGoal = x === to.x && y === to.y;
      if (!isGoal && blockedTiles.has(index)) continue;
      seen.add(index);
      queue.push({ x, y, previous: current, direction: name });
    }
  }
  return null;
}

/** All walkable neighbors of a tile with the direction to step toward it. */
export function neighborsToward(
  map: RuntimeMapRecord,
  tile: TilePoint,
  blockedTiles: ReadonlySet<number> = new Set(),
): Array<{ readonly x: number; readonly y: number; readonly directionFrom: DirectionName }> {
  const result: Array<{
    readonly x: number;
    readonly y: number;
    readonly directionFrom: DirectionName;
  }> = [];
  for (const name of DIRECTION_NAMES) {
    const delta = DIRECTIONS[name];
    const x = tile.x + delta.dx;
    const y = tile.y + delta.dy;
    if (isBlockedTile(map, x, y)) continue;
    if (blockedTiles.has(tileIndexOf(map, x, y))) continue;
    result.push({ x, y, directionFrom: name });
  }
  return result;
}

export function findSpawn(
  map: RuntimeMapRecord,
  spawnId: string,
): RuntimeMapSpawn | null {
  return map.spawns.find((spawn) => spawn.id === spawnId) ?? null;
}

export function findAnchor(
  map: RuntimeMapRecord,
  anchorId: string,
): RuntimeMapSpawn | null {
  return map.spawns.find((spawn) => spawn.anchorId === anchorId) ?? null;
}

export function findTransition(
  map: RuntimeMapRecord,
  targetSubArea: string,
): RuntimeMapTransition | null {
  return (
    map.objects.find(
      (object): object is RuntimeMapTransition =>
        object.kind === 'transition' &&
        object.target.subAreaId === targetSubArea,
    ) ?? null
  );
}

export function objectTiles(
  map: RuntimeMapRecord,
  object: TileObject,
): TilePoint[] {
  const tiles: TilePoint[] = [];
  const minX = Math.floor(object.x / map.tileWidth);
  const minY = Math.floor(object.y / map.tileHeight);
  const maxX = Math.ceil((object.x + object.width) / map.tileWidth) - 1;
  const maxY = Math.ceil((object.y + object.height) / map.tileHeight) - 1;
  for (let y = minY; y <= maxY; y += 1) {
    for (let x = minX; x <= maxX; x += 1) tiles.push({ x, y });
  }
  return tiles;
}

export function tileOfObject(
  map: RuntimeMapRecord,
  object: TileObject,
): TilePoint {
  return {
    x: Math.floor(object.x / map.tileWidth),
    y: Math.floor(object.y / map.tileHeight),
  };
}
