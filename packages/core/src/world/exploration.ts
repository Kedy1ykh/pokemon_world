import type { RuntimeMapRecord } from '../content/records/maps';
import type { FogState, WorldState } from '../save/sections/world';
import { addUniqueValue } from '../save/mutate';

/** How many tiles around the player a step reveals (Chebyshev radius). */
export const FOG_REVEAL_RADIUS = 3 as const;

export function fogCellKey(tileX: number, tileY: number): string {
  return `${tileX},${tileY}`;
}

function compareStrings(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

export interface FogRevealInput {
  readonly fog: FogState;
  readonly map: Pick<RuntimeMapRecord, 'id' | 'width' | 'height'>;
  readonly tileX: number;
  readonly tileY: number;
  readonly radius?: number;
}

/**
 * Reveal the fog cells around a walked tile. The cell key format is
 * `<tileX>,<tileY>`; the map's own dimensions bound the square.
 */
export function revealFog(input: FogRevealInput): FogState {
  const radius = input.radius ?? FOG_REVEAL_RADIUS;
  const cells = new Set(input.fog[input.map.id] ?? []);
  for (
    let tileY = Math.max(0, input.tileY - radius);
    tileY <= Math.min(input.map.height - 1, input.tileY + radius);
    tileY += 1
  ) {
    for (
      let tileX = Math.max(0, input.tileX - radius);
      tileX <= Math.min(input.map.width - 1, input.tileX + radius);
      tileX += 1
    ) {
      cells.add(fogCellKey(tileX, tileY));
    }
  }
  return {
    ...input.fog,
    [input.map.id]: [...cells].sort(compareStrings),
  };
}

/**
 * Sites revealed by fog become discovered POIs. Waypoint sites are excluded:
 * they are discovered by their own `discoverWaypoint` interaction effect.
 */
export function discoverRevealedSites(
  world: WorldState,
  map: Pick<RuntimeMapRecord, 'objects' | 'tileWidth' | 'tileHeight'>,
  tileX: number,
  tileY: number,
  radius: number = FOG_REVEAL_RADIUS,
): WorldState {
  let discoveredPois = [...world.discoveredPois];
  for (const object of map.objects) {
    if (object.kind !== 'site' || object.siteKind === 'waypoint') continue;
    const siteX = Math.floor(object.x / map.tileWidth);
    const siteY = Math.floor(object.y / map.tileHeight);
    if (
      Math.abs(siteX - tileX) <= radius &&
      Math.abs(siteY - tileY) <= radius
    ) {
      discoveredPois = addUniqueValue(discoveredPois, object.id);
    }
  }
  discoveredPois.sort(compareStrings);
  return { ...world, discoveredPois };
}

/** Reveal fog and discover the sites it uncovers in one pure step. */
export function exploreAroundTile(
  world: WorldState,
  map: Pick<RuntimeMapRecord, 'id' | 'width' | 'height' | 'objects' | 'tileWidth' | 'tileHeight'>,
  tileX: number,
  tileY: number,
  radius: number = FOG_REVEAL_RADIUS,
): WorldState {
  return discoverRevealedSites(
    { ...world, fog: revealFog({ fog: world.fog, map, tileX, tileY, radius }) },
    map,
    tileX,
    tileY,
    radius,
  );
}

/** A map has been visited once at least one of its cells is revealed. */
export function isMapVisited(fog: FogState, mapId: string): boolean {
  return (fog[mapId]?.length ?? 0) > 0;
}
