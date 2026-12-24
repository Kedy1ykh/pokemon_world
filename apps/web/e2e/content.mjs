// Shared, content-driven helpers for the production slice smoke journey.
// They only read the compiled content bundle to plan legal movement; they
// never read or modify the running game's save.
import { readFileSync } from 'node:fs';
import path from 'node:path';

const DIRECTIONS = {
  up: { dx: 0, dy: -1, key: 'ArrowUp' },
  down: { dx: 0, dy: 1, key: 'ArrowDown' },
  left: { dx: -1, dy: 0, key: 'ArrowLeft' },
  right: { dx: 1, dy: 0, key: 'ArrowRight' },
};
export const DIRECTION_KEYS = Object.fromEntries(
  Object.entries(DIRECTIONS).map(([name, d]) => [name, d.key]),
);

export function loadContent(contentDir) {
  const manifest = JSON.parse(readFileSync(path.join(contentDir, 'manifest.json'), 'utf8'));
  const chunkById = new Map(manifest.chunks.map((chunk) => [chunk.id, chunk]));
  const familyById = new Map(manifest.families.map((family) => [family.id, family]));
  const chunkCache = new Map();
  const recordsByChunk = (chunkId) => {
    if (!chunkCache.has(chunkId)) {
      const chunk = chunkById.get(chunkId);
      if (chunk === undefined) throw new Error(`Unknown content chunk ${chunkId}`);
      const file = path.join(contentDir, 'chunks', `${chunk.contentHash.replace(/^sha256-/, '')}.json`);
      chunkCache.set(chunkId, JSON.parse(readFileSync(file, 'utf8')).records);
    }
    return chunkCache.get(chunkId);
  };
  const family = (familyId) => {
    const entry = familyById.get(familyId);
    if (entry === undefined) throw new Error(`Unknown content family ${familyId}`);
    const records = {};
    for (const [id, chunkId] of Object.entries(entry.records)) {
      records[id] = recordsByChunk(chunkId)[id];
    }
    return records;
  };
  return {
    manifest,
    recordsByChunk,
    family,
    families: (familyId) => familyById.get(familyId)?.records ?? {},
  };
}

function tileIndexOf(map, x, y) {
  return y * map.width + x;
}

/** True when a tile is not walkable for the player according to the compiled map. */
export function isBlockedTile(map, x, y) {
  if (x < 0 || y < 0 || x >= map.width || y >= map.height) return true;
  return map.collision[tileIndexOf(map, x, y)] === true;
}

function objectCoversTile(tileWidth, tileHeight, object, x, y) {
  const minX = Math.floor(object.x / tileWidth);
  const minY = Math.floor(object.y / tileHeight);
  const maxX = Math.ceil((object.x + object.width) / tileWidth) - 1;
  const maxY = Math.ceil((object.y + object.height) / tileHeight) - 1;
  return x >= minX && x <= maxX && y >= minY && y <= maxY;
}

/**
 * Tiles that fire something when the player steps onto them: enter
 * transitions, enter-bound interaction objects, and visible wild spawns.
 * Path planning treats these as blocked unless called out as the goal.
 */
export function specialTiles(map, activeSpawns = []) {
  const special = new Set();
  for (const object of map.objects) {
    if (object.kind === 'transition' && object.trigger === 'enter') {
      for (let y = Math.floor(object.y / map.tileHeight); y <= Math.ceil((object.y + object.height) / map.tileHeight) - 1; y += 1) {
        for (let x = Math.floor(object.x / map.tileWidth); x <= Math.ceil((object.x + object.width) / map.tileWidth) - 1; x += 1) {
          special.add(tileIndexOf(map, x, y));
        }
      }
    }
    if (object.kind !== 'light' && object.kind !== 'transition' && object.interactionId !== undefined) {
      for (let y = Math.floor(object.y / map.tileHeight); y <= Math.ceil((object.y + object.height) / map.tileHeight) - 1; y += 1) {
        for (let x = Math.floor(object.x / map.tileWidth); x <= Math.ceil((object.x + object.width) / map.tileWidth) - 1; x += 1) {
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

/** Breadth-first tile path. Returns { x, y, directionFrom } steps keyed by tile. */
export function findPath(map, from, to, blockedTiles = new Set()) {
  const start = { x: from.x, y: from.y, previous: null, direction: null };
  const queue = [start];
  const seen = new Set([tileIndexOf(map, start.x, start.y)]);
  while (queue.length > 0) {
    const current = queue.shift();
    if (current.x === to.x && current.y === to.y) {
      const steps = [];
      let node = current;
      while (node.previous !== null) {
        steps.push(node.direction);
        node = node.previous;
      }
      return steps.reverse();
    }
    for (const [name, delta] of Object.entries(DIRECTIONS)) {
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
export function neighborsToward(map, tile, blockedTiles = new Set()) {
  const result = [];
  for (const [name, delta] of Object.entries(DIRECTIONS)) {
    const x = tile.x + delta.dx;
    const y = tile.y + delta.dy;
    if (isBlockedTile(map, x, y)) continue;
    if (blockedTiles.has(tileIndexOf(map, x, y))) continue;
    result.push({ x, y, directionFrom: name });
  }
  return result;
}

export function findSpawn(map, spawnId) {
  return map.spawns.find((spawn) => spawn.id === spawnId) ?? null;
}

export function findAnchor(map, anchorId) {
  return map.spawns.find((spawn) => spawn.anchorId === anchorId) ?? null;
}

export function findTransition(map, targetSubArea) {
  return map.objects.find((object) => object.kind === 'transition' && object.target.subAreaId === targetSubArea) ?? null;
}

export function objectTiles(map, object) {
  const tiles = [];
  const minX = Math.floor(object.x / map.tileWidth);
  const minY = Math.floor(object.y / map.tileHeight);
  const maxX = Math.ceil((object.x + object.width) / map.tileWidth) - 1;
  const maxY = Math.ceil((object.y + object.height) / map.tileHeight) - 1;
  for (let y = minY; y <= maxY; y += 1) {
    for (let x = minX; x <= maxX; x += 1) tiles.push({ x, y });
  }
  return tiles;
}

export function tileOfObject(map, object) {
  return { x: Math.floor(object.x / map.tileWidth), y: Math.floor(object.y / map.tileHeight) };
}

export { DIRECTIONS };
