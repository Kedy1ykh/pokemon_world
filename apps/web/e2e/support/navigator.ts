// Movement and encounter planning for the production slice smoke. It reads the
// compiled content bundle to choose legal routes and then walks them with the
// same keyboard input a player uses. It never touches the game's save.
import {
  encounterNodesFromMap,
  resolveVisibleSpawns,
  type ActiveSpawn,
  type MapIndexRecord,
  type MoveRecord,
  type RuntimeMapRecord,
  type TimePhase,
  type WildEntryRecord,
  type ZoneAppearanceRecord,
} from '@pokeworld/core';
import {
  DIRECTION_KEYS,
  findAnchor,
  findPath,
  objectTiles,
  specialTiles,
  tileOfObject,
  type DirectionName,
  type LoadedContent,
  type RuntimeMapTransition,
  type TileObject,
} from '../content';

type Page = import('playwright').Page;
type Tile = { x: number; y: number };

export interface PlannedSpawn extends ActiveSpawn {
  readonly path: readonly DirectionName[];
  readonly from: Tile;
  readonly direction: DirectionName;
}

export class Navigator {
  readonly page: Page;
  readonly content: LoadedContent;
  readonly maps: Record<string, RuntimeMapRecord>;
  readonly appearances: Record<string, ZoneAppearanceRecord>;
  readonly entries: Record<string, WildEntryRecord>;
  readonly mapIndex: Record<string, MapIndexRecord>;
  readonly moves: Record<string, MoveRecord>;
  currentMapId: string | null = null;
  tile: Tile | null = null;
  active: ActiveSpawn[] = [];
  timePhase: TimePhase = 'day';
  weather = 'clear';

  constructor(page: Page, content: LoadedContent) {
    this.page = page;
    this.content = content;
    this.maps = content.family<RuntimeMapRecord>('maps');
    this.appearances = content.family<ZoneAppearanceRecord>('zone-appearances');
    this.entries = content.family<WildEntryRecord>('wild-entries');
    this.mapIndex = content.family<MapIndexRecord>('map-index');
    this.moves = content.family<MoveRecord>('moves');
  }

  map(): RuntimeMapRecord {
    if (this.currentMapId === null) throw new Error('No current map');
    const map = this.maps[this.currentMapId];
    if (map === undefined) throw new Error(`Unknown map ${this.currentMapId}`);
    return map;
  }

  refreshSpawns(): ActiveSpawn[] {
    const map = this.map();
    const state = resolveVisibleSpawns({
      mapId: map.id,
      nodes: encounterNodesFromMap(map),
      appearances: this.appearances,
      entries: this.entries,
      timePhase: this.timePhase,
      weather: this.weather,
    });
    this.active = [...state.spawns];
    return this.active;
  }

  setMap(mapId: string, tile: Tile): void {
    this.currentMapId = mapId;
    this.tile = { x: tile.x, y: tile.y };
    this.refreshSpawns();
  }

  mapIdForSubArea(subAreaId: string): string {
    const match = Object.values(this.mapIndex).find(
      (record) => record.subAreaId === subAreaId,
    );
    if (match === undefined) throw new Error(`No map for sub-area ${subAreaId}`);
    return match.id;
  }

  blocked(): Set<number> {
    const map = this.map();
    const blocked = specialTiles(map, this.active);
    // A unique confrontation spawn is an encounter too: never route through it
    // unless the caller is deliberately stepping toward it.
    for (const spawn of map.spawns) {
      if (spawn.role === 'unique') {
        blocked.add(spawn.tileY * map.width + spawn.tileX);
      }
    }
    return blocked;
  }

  pathTo(goal: Tile, blocked: Set<number>): DirectionName[] {
    const map = this.map();
    const from = this.tile!;
    const path = findPath(map, from, goal, blocked);
    if (path === null) {
      throw new Error(
        `No path on ${map.id} from ${from.x},${from.y} to ${goal.x},${goal.y}`,
      );
    }
    return path;
  }

  async press(direction: DirectionName): Promise<void> {
    await this.page.keyboard.press(DIRECTION_KEYS[direction]);
  }

  async walk(steps: readonly DirectionName[]): Promise<void> {
    for (const step of steps) await this.press(step);
  }

  async waitForMapName(name: string): Promise<void> {
    await this.page.waitForFunction(
      (expected) =>
        document.querySelector('.pw-world-zone span')?.textContent === expected,
      name,
      { timeout: 30_000 },
    );
  }

  /** Walk to a safe tile (no transition or enter-interaction on it). */
  async walkTo(tile: Tile): Promise<void> {
    if (this.tile!.x === tile.x && this.tile!.y === tile.y) return;
    const blocked = this.blocked();
    const map = this.map();
    const goalIndex = tile.y * map.width + tile.x;
    // The goal must be a safe tile; the caller is responsible for that.
    blocked.delete(goalIndex);
    await this.walk(this.pathTo(tile, blocked));
    this.tile = { x: tile.x, y: tile.y };
  }

  async walkToAny(tiles: Tile[], blocked: Set<number>): Promise<Tile> {
    const map = this.map();
    let best: { tile: Tile; path: DirectionName[] } | null = null;
    for (const goal of tiles) {
      const goalBlocked = new Set(blocked);
      goalBlocked.delete(goal.y * map.width + goal.x);
      const path = findPath(map, this.tile!, goal, goalBlocked);
      if (path === null) continue;
      if (best === null || path.length < best.path.length) {
        best = { tile: goal, path };
      }
    }
    if (best === null) throw new Error('No reachable interaction tile');
    await this.walk(best.path);
    this.tile = { x: best.tile.x, y: best.tile.y };
    return best.tile;
  }

  /**
   * Step onto an enter-transition and wait for the destination map. Used for
   * doors and zone edges.
   */
  async crossTransition(targetSubArea: string): Promise<void> {
    const map = this.map();
    const transition = map.objects.find(
      (object): object is RuntimeMapTransition =>
        object.kind === 'transition' &&
        object.trigger === 'enter' &&
        object.target.subAreaId === targetSubArea,
    );
    if (transition === undefined) {
      throw new Error(`No enter transition to ${targetSubArea} on ${map.id}`);
    }
    const blocked = this.blocked();
    // Do not treat this transition's own tiles as blocked: they are the goal.
    for (const tile of objectTiles(map, transition)) {
      blocked.delete(tile.y * map.width + tile.x);
    }
    const steps = this.pathTo(tileOfObject(map, transition), blocked);
    if (steps.length === 0) {
      await this.walkToAny(objectTiles(map, transition), this.blocked());
    } else {
      await this.walk(steps);
    }
    const targetMapId = this.mapIdForSubArea(transition.target.subAreaId);
    const targetMap = this.maps[targetMapId]!;
    await this.waitForMapName(targetMap.name);
    const anchor = findAnchor(targetMap, transition.target.anchorId);
    if (anchor === null) throw new Error(`No anchor ${transition.target.anchorId}`);
    this.setMap(targetMapId, { x: anchor.tileX, y: anchor.tileY });
    // The map label can update while the transition/fade is still blocking
    // input. The Menu button is enabled only once world.transitioning is
    // false, so waiting for it keeps the next movement keys from being lost.
    await this.page.waitForFunction(
      () => {
        const button = document.querySelector<HTMLButtonElement>('.pw-world-actions button');
        return button !== null && !button.disabled;
      },
      null,
      { timeout: 30_000 },
    );
    // The state can report the transition finished a moment before the
    // overworld scene is ready for the next key, so let the scene settle
    // before routing the first steps through it.
    await this.page.waitForTimeout(650);
  }

  /** Step into the tile of an enter-bound object (crank-pin, bike, crossing). */
  async stepOntoObject(objectId: string): Promise<void> {
    const map = this.map();
    const object = map.objects.find(
      (candidate): candidate is TileObject =>
        candidate.kind !== 'light' && candidate.id === objectId,
    );
    if (object === undefined) throw new Error(`No object ${objectId} on ${map.id}`);
    const blocked = this.blocked();
    const tiles = objectTiles(map, object);
    for (const tile of tiles) blocked.delete(tile.y * map.width + tile.x);
    await this.walkToAny(tiles, blocked);
  }

  /** Face an interactable from an adjacent tile and press Interact (E). */
  async faceAndInteract(objectId: string): Promise<void> {
    const map = this.map();
    const object = map.objects.find(
      (candidate): candidate is TileObject =>
        candidate.kind !== 'light' && candidate.id === objectId,
    );
    if (object === undefined) throw new Error(`No object ${objectId} on ${map.id}`);
    const blocked = this.blocked();
    const mapWidth = map.width;
    interface Approach {
      readonly path: DirectionName[];
      readonly stand: Tile;
      readonly face: DirectionName;
      readonly faceAfterWalk: boolean;
    }
    let best: Approach | null = null;
    for (const target of objectTiles(map, object)) {
      for (const [name, delta] of [
        ['up', { dx: 0, dy: -1 }],
        ['down', { dx: 0, dy: 1 }],
        ['left', { dx: -1, dy: 0 }],
        ['right', { dx: 1, dy: 0 }],
      ] as const) {
        // Stand at S = target - delta so pressing `name` faces the target.
        const stand = { x: target.x - delta.dx, y: target.y - delta.dy };
        if (stand.x < 0 || stand.y < 0 || stand.x >= map.width || stand.y >= map.height) continue;
        if (map.collision[stand.y * mapWidth + stand.x] === true) continue;
        if (blocked.has(stand.y * mapWidth + stand.x)) continue;
        const targetBlocks = map.collision[target.y * mapWidth + target.x] === true;
        let path: DirectionName[] | null;
        let faceAfterWalk = false;
        if (targetBlocks) {
          path = findPath(map, this.tile!, stand, blocked);
          faceAfterWalk = true;
        } else {
          // A walkable target cannot be faced by stepping into it: approach S
          // from the tile behind it so the last step faces the target.
          const behind = { x: stand.x - delta.dx, y: stand.y - delta.dy };
          if (
            behind.x < 0 ||
            behind.y < 0 ||
            behind.x >= map.width ||
            behind.y >= map.height
          ) {
            continue;
          }
          if (map.collision[behind.y * mapWidth + behind.x] === true) continue;
          if (blocked.has(behind.y * mapWidth + behind.x)) continue;
          const toBehind = findPath(map, this.tile!, behind, blocked);
          if (toBehind === null) continue;
          path = [...toBehind, name];
        }
        if (path === null) continue;
        if (best === null || path.length < best.path.length) {
          best = { path, stand, face: name, faceAfterWalk };
        }
      }
    }
    if (best === null) throw new Error(`Cannot reach ${objectId} on ${map.id}`);
    await this.walk(best.path);
    this.tile = { x: best.stand.x, y: best.stand.y };
    if (best.faceAfterWalk) await this.press(best.face);
    await this.page.keyboard.press('KeyE');
  }

  /** Find the nearest active spawn tile (restricted to optional species). */
  nearestSpawn(allowedSpecies?: Set<string>): PlannedSpawn | null {
    const map = this.map();
    const blocked = this.blocked();
    let best: {
      spawn: ActiveSpawn;
      path: DirectionName[];
      from: Tile;
      direction: DirectionName;
    } | null = null;
    for (const spawn of this.active) {
      if (allowedSpecies !== undefined && !allowedSpecies.has(spawn.speciesId)) continue;
      const spawnTile = { x: spawn.tileX, y: spawn.tileY };
      const neighbors: Array<{ tile: Tile; direction: DirectionName }> = [];
      for (const [name, delta] of [
        ['up', { dx: 0, dy: -1 }],
        ['down', { dx: 0, dy: 1 }],
        ['left', { dx: -1, dy: 0 }],
        ['right', { dx: 1, dy: 0 }],
      ] as const) {
        // Stand on the far side of the spawn: stepping in `name` faces it.
        const tile = { x: spawnTile.x - delta.dx, y: spawnTile.y - delta.dy };
        if (tile.x < 0 || tile.y < 0 || tile.x >= map.width || tile.y >= map.height) continue;
        if (map.collision[tile.y * map.width + tile.x] === true) continue;
        if (blocked.has(tile.y * map.width + tile.x)) continue;
        neighbors.push({ tile, direction: name });
      }
      for (const neighbor of neighbors) {
        const goalBlocked = new Set(blocked);
        goalBlocked.delete(neighbor.tile.y * map.width + neighbor.tile.x);
        const path = findPath(map, this.tile!, neighbor.tile, goalBlocked);
        if (path === null) continue;
        if (best === null || path.length < best.path.length) {
          best = { spawn, path, from: neighbor.tile, direction: neighbor.direction };
        }
      }
    }
    if (best === null) return null;
    return { ...best.spawn, path: best.path, from: best.from, direction: best.direction };
  }

  async triggerSpawn(allowedSpecies?: Set<string>): Promise<ActiveSpawn> {
    const planned = this.nearestSpawn(allowedSpecies);
    if (planned === null) {
      throw new Error(`No active spawn of the requested species on ${this.currentMapId}`);
    }
    await this.walk(planned.path);
    this.tile = { x: planned.from.x, y: planned.from.y };
    await this.press(planned.direction);
    await this.page.waitForSelector('[data-battle-kind]', { timeout: 30_000 });
    return planned;
  }

  /** Step toward the map's active unique spawn (the Heart-Cut Diancie). */
  async triggerUniqueSpawn(): Promise<void> {
    const map = this.map();
    const spawn = map.spawns.find((candidate) => candidate.role === 'unique');
    if (spawn === undefined) {
      throw new Error(`No unique spawn on ${map.id}`);
    }
    const blocked = this.blocked();
    let best: {
      tile: Tile;
      direction: DirectionName;
      path: DirectionName[];
    } | null = null;
    for (const [name, delta] of [
      ['up', { dx: 0, dy: -1 }],
      ['down', { dx: 0, dy: 1 }],
      ['left', { dx: -1, dy: 0 }],
      ['right', { dx: 1, dy: 0 }],
    ] as const) {
      const tile = { x: spawn.tileX - delta.dx, y: spawn.tileY - delta.dy };
      if (tile.x < 0 || tile.y < 0 || tile.x >= map.width || tile.y >= map.height) continue;
      if (map.collision[tile.y * map.width + tile.x] === true) continue;
      if (blocked.has(tile.y * map.width + tile.x)) continue;
      const path = findPath(map, this.tile!, tile, blocked);
      if (path === null) continue;
      if (best === null || path.length < best.path.length) {
        best = { tile, direction: name, path };
      }
    }
    if (best === null) throw new Error(`Cannot reach the unique spawn on ${map.id}`);
    await this.walk(best.path);
    this.tile = { x: best.tile.x, y: best.tile.y };
    await this.press(best.direction);
    await this.page.waitForSelector('[data-battle-kind]', { timeout: 30_000 });
  }

  removeSpawn(spawnId: string): void {
    this.active = this.active.filter((spawn) => spawn.spawnId !== spawnId);
  }

  describe(): string {
    const map = this.map();
    return `${map.id}@${this.tile!.x},${this.tile!.y}`;
  }
}
