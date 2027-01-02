import type { AppController } from '@pokeworld/application';
import {
  MAP_DIRECTION_OFFSETS,
  isTileBlocked,
  objectTileBounds,
  type MapDirection,
  type RuntimeMapRecord,
} from '@pokeworld/core';

export type TileBounds = {
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
};

/** Poll a synchronous predicate after queued controller work, with a bound. */
export async function waitUntil(
  predicate: () => boolean,
  message = 'The expected test state was not reached.',
): Promise<void> {
  for (let attempt = 0; attempt < 1000; attempt += 1) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  throw new Error(message);
}

export function tileBounds(
  map: RuntimeMapRecord,
  object: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  },
): TileBounds {
  return objectTileBounds(map, object);
}

export function containsTile(
  bounds: TileBounds,
  x: number,
  y: number,
): boolean {
  return x >= bounds.minX && x <= bounds.maxX && y >= bounds.minY && y <= bounds.maxY;
}

export function isAdjacent(
  bounds: TileBounds,
  x: number,
  y: number,
): boolean {
  const dx =
    x < bounds.minX
      ? bounds.minX - x
      : x > bounds.maxX
        ? x - bounds.maxX
        : 0;
  const dy =
    y < bounds.minY
      ? bounds.minY - y
      : y > bounds.maxY
        ? y - bounds.maxY
        : 0;
  return dx + dy === 1;
}

export function directionToward(
  bounds: TileBounds,
  x: number,
  y: number,
): MapDirection {
  for (const direction of ['up', 'down', 'left', 'right'] as const) {
    const offset = MAP_DIRECTION_OFFSETS[direction];
    if (containsTile(bounds, x + offset.dx, y + offset.dy)) return direction;
  }
  throw new Error('The target is not adjacent.');
}

export function pathToAdjacent(
  map: RuntimeMapRecord,
  start: { tileX: number; tileY: number; facing: MapDirection },
  bounds: TileBounds,
  spawnTiles: ReadonlySet<string>,
): MapDirection[] {
  const transitionTiles = new Set<string>();
  for (const object of map.objects) {
    if (object.kind !== 'transition') continue;
    const transitionBounds = tileBounds(map, object);
    for (let x = transitionBounds.minX; x <= transitionBounds.maxX; x += 1) {
      for (let y = transitionBounds.minY; y <= transitionBounds.maxY; y += 1) {
        transitionTiles.add(`${x},${y}`);
      }
    }
  }
  const key = (x: number, y: number): string => `${x},${y}`;
  const targetTiles = new Set<string>();
  for (let x = bounds.minX; x <= bounds.maxX; x += 1) {
    for (let y = bounds.minY; y <= bounds.maxY; y += 1) {
      targetTiles.add(key(x, y));
    }
  }
  const walkable = (x: number, y: number): boolean =>
    !isTileBlocked(map, x, y) &&
    !spawnTiles.has(key(x, y)) &&
    !transitionTiles.has(key(x, y)) &&
    !targetTiles.has(key(x, y));
  const bfs = (goalX: number, goalY: number): MapDirection[] | null => {
    const queue: Array<{ x: number; y: number; path: MapDirection[] }> = [
      { x: start.tileX, y: start.tileY, path: [] },
    ];
    const seen = new Set<string>([key(start.tileX, start.tileY)]);
    while (queue.length > 0) {
      const node = queue.shift()!;
      if (node.x === goalX && node.y === goalY) return node.path;
      for (const direction of ['up', 'down', 'left', 'right'] as const) {
        const offset = MAP_DIRECTION_OFFSETS[direction];
        const x = node.x + offset.dx;
        const y = node.y + offset.dy;
        const id = key(x, y);
        if (seen.has(id) || !walkable(x, y)) continue;
        seen.add(id);
        queue.push({ x, y, path: [...node.path, direction] });
      }
    }
    return null;
  };
  // The final step into the tile in front of the target sets the facing, so a
  // non-blocking prop is never stepped on. Start from the tile two steps away
  // on the chosen side.
  for (let x = bounds.minX; x <= bounds.maxX; x += 1) {
    for (let y = bounds.minY; y <= bounds.maxY; y += 1) {
      for (const direction of ['up', 'down', 'left', 'right'] as const) {
        const offset = MAP_DIRECTION_OFFSETS[direction];
        const tileX = x + offset.dx;
        const tileY = y + offset.dy;
        if (!isAdjacent(bounds, tileX, tileY)) continue;
        if (!walkable(tileX, tileY)) continue;
        const toward = directionToward(bounds, tileX, tileY);
        const towardOffset = MAP_DIRECTION_OFFSETS[toward];
        const fromX = tileX - towardOffset.dx;
        const fromY = tileY - towardOffset.dy;
        if (!walkable(fromX, fromY)) continue;
        const prefix = bfs(fromX, fromY);
        if (prefix !== null) return [...prefix, toward];
      }
    }
  }
  // A blocked target can still be faced: pressing toward it turns the player
  // in place without moving (stepPlayer turns even when the step is refused).
  // When the two-step approach above is unavailable, reach the adjacent tile
  // from any side and press toward the blocked target.
  for (let x = bounds.minX; x <= bounds.maxX; x += 1) {
    for (let y = bounds.minY; y <= bounds.maxY; y += 1) {
      if (!isTileBlocked(map, x, y)) continue;
      for (const direction of ['up', 'down', 'left', 'right'] as const) {
        const offset = MAP_DIRECTION_OFFSETS[direction];
        const tileX = x + offset.dx;
        const tileY = y + offset.dy;
        if (!isAdjacent(bounds, tileX, tileY)) continue;
        if (!walkable(tileX, tileY)) continue;
        const toward = directionToward(bounds, tileX, tileY);
        const prefix = bfs(tileX, tileY);
        if (prefix !== null) return [...prefix, toward];
      }
    }
  }
  throw new Error('No walkable path to the target.');
}

export async function faceAndInteract(
  controller: AppController,
  objectId: string,
  wait: (predicate: () => boolean) => Promise<void> = waitUntil,
): Promise<void> {
  const state = controller.store.getState();
  if (state.world === null) throw new Error('The world is not active.');
  const map = state.world.map;
  const target = map.objects.find((object) => object.id === objectId);
  if (target === undefined) throw new Error(`Unknown map object ${objectId}.`);
  if (target.kind === 'light') {
    throw new Error(`Map object ${objectId} has no interactable footprint.`);
  }
  const bounds = tileBounds(map, target);
  const spawnTiles = new Set(
    state.world.spawns.spawns.map((spawn) => `${spawn.tileX},${spawn.tileY}`),
  );
  for (const spawn of state.world.spawns.uniqueSpawns ?? []) {
    spawnTiles.add(`${spawn.tileX},${spawn.tileY}`);
  }
  const path = pathToAdjacent(
    map,
    state.world.player,
    bounds,
    spawnTiles,
  );
  for (const direction of path) {
    controller.dispatch({ type: 'world.step', direction });
    await wait(() => !controller.store.getState().busy);
  }
  controller.dispatch({ type: 'world.interact' });
  await wait(() => controller.store.getState().dialogue !== null);
}

/**
 * Like faceAndInteract, but advances any dialogue opened by an `enter`
 * interaction the walk passes over (for example a town's waypoint site) so the
 * player can reach the target. The target interaction dialog is left open for
 * the caller to inspect.
 */
export async function faceAndInteractDismissingTriggers(
  controller: AppController,
  objectId: string,
  wait: (predicate: () => boolean) => Promise<void> = waitUntil,
): Promise<void> {
  const state = controller.store.getState();
  if (state.world === null) throw new Error('The world is not active.');
  const map = state.world.map;
  const target = map.objects.find((object) => object.id === objectId);
  if (target === undefined) throw new Error(`Unknown map object ${objectId}.`);
  if (target.kind === 'light') {
    throw new Error(`Map object ${objectId} has no interactable footprint.`);
  }
  const bounds = tileBounds(map, target);
  const spawnTiles = new Set(
    state.world.spawns.spawns.map((spawn) => `${spawn.tileX},${spawn.tileY}`),
  );
  for (const spawn of state.world.spawns.uniqueSpawns ?? []) {
    spawnTiles.add(`${spawn.tileX},${spawn.tileY}`);
  }
  const path = pathToAdjacent(map, state.world.player, bounds, spawnTiles);
  const advanceDialogues = async (): Promise<void> => {
    for (let guard = 0; guard < 20; guard += 1) {
      const next = controller.store.getState();
      if (next.dialogue === null) return;
      if (next.battle !== null) {
        throw new Error('A battle opened while walking to the target.');
      }
      controller.dispatch({ type: 'dialogue.advance' });
      await wait(() => !controller.store.getState().busy);
    }
    throw new Error('An enter-triggered dialogue did not finish.');
  };
  for (const direction of path) {
    let moved = false;
    for (let attempt = 0; attempt < 20 && !moved; attempt += 1) {
      // A dialogue opened by an enter trigger must be cleared before the
      // next step can be accepted.
      await advanceDialogues();
      const before = controller.store.getState().world!.player;
      controller.dispatch({ type: 'world.step', direction });
      await wait(() => !controller.store.getState().busy);
      await new Promise((resolve) => setTimeout(resolve, 0));
      const after = controller.store.getState().world!.player;
      moved = after.tileX !== before.tileX || after.tileY !== before.tileY;
      await advanceDialogues();
    }
    if (!moved) {
      throw new Error(`The player could not step ${direction} toward ${objectId}.`);
    }
  }
  await advanceDialogues();
  controller.dispatch({ type: 'world.interact' });
  await wait(() => controller.store.getState().dialogue !== null);
}

export async function startAtMap(
  controller: AppController,
  mapId: string,
  wait: (predicate: () => boolean) => Promise<void> = waitUntil,
): Promise<void> {
  await controller.ready;
  controller.dispatch({ type: 'title.openSaveList' });
  controller.dispatch({ type: 'slot.continue', slotId: 'slot-1' });
  await wait(() => {
    const state = controller.store.getState();
    return (
      state.phase === 'overworld' &&
      state.world?.mapId === mapId &&
      !state.busy
    );
  });
}
