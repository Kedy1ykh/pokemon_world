import type {
  RuntimeMapRecord,
} from '../content/records/maps';
import type {
  RuntimeMapObject,
  RuntimeMapSpawn,
  RuntimeMapTransition,
  MapDirection,
} from './objects';

/** A player position on the tile grid plus the last direction faced. */
export interface MapPlayerPosition {
  readonly tileX: number;
  readonly tileY: number;
  readonly facing: MapDirection;
}

export const MAP_DIRECTION_OFFSETS: Readonly<
  Record<MapDirection, { readonly dx: number; readonly dy: number }>
> = {
  up: { dx: 0, dy: -1 },
  down: { dx: 0, dy: 1 },
  left: { dx: -1, dy: 0 },
  right: { dx: 1, dy: 0 },
};

export function tileIndex(
  map: Pick<RuntimeMapRecord, 'width' | 'height'>,
  tileX: number,
  tileY: number,
): number | null {
  if (tileX < 0 || tileY < 0 || tileX >= map.width || tileY >= map.height) {
    return null;
  }
  return tileY * map.width + tileX;
}

export type RuntimeMapLayerName = 'ground' | 'detail' | 'overhead';

/** The gid at a cell, or null when outside the map. Zero means "no tile". */
export function tileAt(
  map: RuntimeMapRecord,
  layer: RuntimeMapLayerName,
  tileX: number,
  tileY: number,
): number | null {
  const index = tileIndex(map, tileX, tileY);
  return index === null ? null : map.layers[layer][index] ?? null;
}

/** A tile is blocked when it is off-map or its compiled collision cell is set. */
export function isTileBlocked(
  map: RuntimeMapRecord,
  tileX: number,
  tileY: number,
): boolean {
  const index = tileIndex(map, tileX, tileY);
  return index === null ? true : map.collision[index] === true;
}

export interface MapObjectTileBounds {
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
}

/** Inclusive tile footprint of a pixel-positioned object. */
export function objectTileBounds(
  map: Pick<RuntimeMapRecord, 'tileWidth' | 'tileHeight'>,
  object: { readonly x: number; readonly y: number; readonly width: number; readonly height: number },
): MapObjectTileBounds {
  return {
    minX: Math.floor(object.x / map.tileWidth),
    minY: Math.floor(object.y / map.tileHeight),
    maxX: Math.ceil((object.x + object.width) / map.tileWidth) - 1,
    maxY: Math.ceil((object.y + object.height) / map.tileHeight) - 1,
  };
}

export function objectCoversTile(
  map: Pick<RuntimeMapRecord, 'tileWidth' | 'tileHeight'>,
  object: { readonly x: number; readonly y: number; readonly width: number; readonly height: number },
  tileX: number,
  tileY: number,
): boolean {
  const bounds = objectTileBounds(map, object);
  return (
    tileX >= bounds.minX &&
    tileX <= bounds.maxX &&
    tileY >= bounds.minY &&
    tileY <= bounds.maxY
  );
}

const NO_FLAGS: ReadonlySet<string> = new Set();

/**
 * Authored world changes (#82): a prop may be drawn only after a flag is set
 * or only until it is set. Everything else is always visible.
 */
export function objectVisibleWithFlags(
  object: RuntimeMapObject,
  flags: ReadonlySet<string> = NO_FLAGS,
): boolean {
  if (
    object.kind !== 'prop' &&
    object.kind !== 'npc' &&
    object.kind !== 'transition'
  ) {
    return true;
  }
  if (object.visibleWhenFlag !== undefined && !flags.has(object.visibleWhenFlag)) {
    return false;
  }
  if (object.hiddenWhenFlag !== undefined && flags.has(object.hiddenWhenFlag)) {
    return false;
  }
  return true;
}

export function spawnAtAnchor(
  map: RuntimeMapRecord,
  anchorId: string,
): RuntimeMapSpawn | null {
  return map.spawns.find((spawn) => spawn.anchorId === anchorId) ?? null;
}

export function playerStartSpawn(map: RuntimeMapRecord): RuntimeMapSpawn | null {
  return map.spawns.find((spawn) => spawn.role === 'player-start') ?? null;
}

export const POSITION_ANCHOR_PREFIX = 'at' as const;
const POSITION_ANCHOR_PATTERN = /^at-(\d+)-(\d+)$/;

/**
 * A walked tile is saved as a position anchor. LocationState stays the #71
 * `{ zoneId, subAreaId, anchorId }` shape; an `at-<x>-<y>` anchor is the one
 * form the map itself resolves to a tile, so a save made mid-walk reloads on
 * exactly that tile.
 */
export function positionAnchorId(tileX: number, tileY: number): string {
  return `${POSITION_ANCHOR_PREFIX}-${tileX}-${tileY}`;
}

export function parsePositionAnchorId(
  anchorId: string,
): { readonly tileX: number; readonly tileY: number } | null {
  const match = POSITION_ANCHOR_PATTERN.exec(anchorId);
  if (match === null) return null;
  return { tileX: Number(match[1]), tileY: Number(match[2]) };
}

/**
 * Resolve a saved anchor to a position: an authored spawn/entry anchor first,
 * else a walked position anchor whose tile is still walkable, else null (the
 * caller falls back to the player-start spawn).
 */
export function resolveAnchor(
  map: RuntimeMapRecord,
  anchorId: string,
): MapPlayerPosition | null {
  const spawn = spawnAtAnchor(map, anchorId);
  if (spawn !== null) {
    return { tileX: spawn.tileX, tileY: spawn.tileY, facing: spawn.facing };
  }
  const position = parsePositionAnchorId(anchorId);
  if (position === null) return null;
  if (isTileBlocked(map, position.tileX, position.tileY)) return null;
  return { tileX: position.tileX, tileY: position.tileY, facing: 'down' };
}

export interface PlayerStepResult {
  readonly player: MapPlayerPosition;
  readonly moved: boolean;
  /** An `enter` transition the step landed on, if any. */
  readonly transition: RuntimeMapTransition | null;
}

/**
 * One tile-stepped move. Pressing a direction always turns the player to face
 * it; the move only commits when the target tile is on-map and walkable. An
 * `enter` transition on the destination tile is reported for the caller to
 * commit as a map transition.
 */
export function stepPlayer(
  map: RuntimeMapRecord,
  player: MapPlayerPosition,
  direction: MapDirection,
  flags: ReadonlySet<string> = NO_FLAGS,
): PlayerStepResult {
  const offset = MAP_DIRECTION_OFFSETS[direction];
  const tileX = player.tileX + offset.dx;
  const tileY = player.tileY + offset.dy;
  if (isTileBlocked(map, tileX, tileY)) {
    return { player: { ...player, facing: direction }, moved: false, transition: null };
  }
  const transition =
    map.objects.find(
      (object): object is RuntimeMapTransition =>
        object.kind === 'transition' &&
        object.trigger === 'enter' &&
        objectVisibleWithFlags(object, flags) &&
        objectCoversTile(map, object, tileX, tileY),
    ) ?? null;
  return {
    player: { tileX, tileY, facing: direction },
    moved: true,
    transition,
  };
}

const INTERACTION_KIND_PRIORITY: Readonly<Record<RuntimeMapObject['kind'], number>> = {
  npc: 0,
  site: 1,
  prop: 2,
  transition: 3,
  light: 4,
};

function interactable(object: RuntimeMapObject): boolean {
  switch (object.kind) {
    case 'npc':
    case 'site':
      return true;
    case 'prop':
      return object.interactionId !== undefined || object.label !== undefined;
    case 'transition':
      return object.trigger === 'interact';
    case 'light':
      return false;
  }
}

function compareInteractionCandidates(
  left: RuntimeMapObject,
  right: RuntimeMapObject,
): number {
  const leftExplicit =
    left.kind !== 'light' &&
    left.kind !== 'transition' &&
    left.interactionId !== undefined;
  const rightExplicit =
    right.kind !== 'light' &&
    right.kind !== 'transition' &&
    right.interactionId !== undefined;
  if (leftExplicit !== rightExplicit) return leftExplicit ? -1 : 1;
  const kind =
    INTERACTION_KIND_PRIORITY[left.kind] - INTERACTION_KIND_PRIORITY[right.kind];
  if (kind !== 0) return kind;
  return left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
}

/**
 * Every interactable object covering the tile the player faces, in the order
 * the prompt target prefers them: explicit `interactionId` targets win over
 * ambient labels, then kind priority (NPC, site, prop, transition), then
 * authored id. Accepted maps may place more than one object on a tile with
 * different interaction conditions, so condition-aware callers walk this list
 * until one binding holds.
 */
export function interactionCandidates(
  map: RuntimeMapRecord,
  player: MapPlayerPosition,
  flags: ReadonlySet<string> = NO_FLAGS,
): readonly RuntimeMapObject[] {
  const offset = MAP_DIRECTION_OFFSETS[player.facing];
  const tileX = player.tileX + offset.dx;
  const tileY = player.tileY + offset.dy;
  return map.objects
    .filter(
      (object) =>
        interactable(object) &&
        objectVisibleWithFlags(object, flags) &&
        (object.kind === 'light' ||
          objectCoversTile(map, object, tileX, tileY)),
    )
    .sort(compareInteractionCandidates);
}

/**
 * The object the player would use if they pressed Interact. It is the first
 * of `interactionCandidates`: the tile the player faces, preferring explicit
 * `interactionId` targets, then kind priority, then authored id.
 */
export function interactionTarget(
  map: RuntimeMapRecord,
  player: MapPlayerPosition,
  flags: ReadonlySet<string> = NO_FLAGS,
): RuntimeMapObject | null {
  return interactionCandidates(map, player, flags)[0] ?? null;
}

/** Display label for an interactable object (used by the HUD prompt). */
export function interactionLabel(object: RuntimeMapObject): string {
  switch (object.kind) {
    case 'npc':
      return object.label;
    case 'site':
      return object.label;
    case 'prop':
      return object.label ?? object.id;
    case 'transition':
      return object.label ?? object.target.subAreaId;
    case 'light':
      return object.id;
  }
}

/**
 * The object an `enter` interaction can fire for when the player steps onto a
 * tile: the highest-priority interactable object with an explicit
 * `interactionId` covering that tile. Enter bindings target such objects
 * (sites, props, or NPCs); transitions keep their own trigger path.
 */
export function enteredInteractionObject(
  map: RuntimeMapRecord,
  tileX: number,
  tileY: number,
  flags: ReadonlySet<string> = NO_FLAGS,
): RuntimeMapObject | null {
  const candidates = map.objects.filter(
    (object) =>
      object.kind !== 'light' &&
      object.kind !== 'transition' &&
      object.interactionId !== undefined &&
      objectVisibleWithFlags(object, flags) &&
      objectCoversTile(map, object, tileX, tileY),
  );
  candidates.sort((left, right) => {
    const kind =
      INTERACTION_KIND_PRIORITY[left.kind] - INTERACTION_KIND_PRIORITY[right.kind];
    if (kind !== 0) return kind;
    return left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
  });
  return candidates[0] ?? null;
}
