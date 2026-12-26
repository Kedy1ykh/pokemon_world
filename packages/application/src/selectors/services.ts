import {
  SAVE_PIN_LIMIT,
  calculateInstanceStats,
  ownedItemCount,
  type GameContent,
  type WorldSiteCategory,
} from '@pokeworld/core';
import type { MenuCatalog } from '../menu/catalog';
import type { AppState } from '../state/app-state';
import type { WorldCatalog } from '../world/catalog';
import type { HealingPointState } from '../state/app-state';

/** A named site as the Map screen presents it. */
export interface MapSiteView {
  readonly id: string;
  readonly label: string;
  readonly category: 'waypoint' | 'poi' | 'healing' | 'lair';
  readonly subAreaId: string;
  readonly subAreaName: string;
  /** True when this discovered location carries one of the save's pins. */
  readonly pinned: boolean;
}

export type FastTravelBlockCode = 'not-discovered' | 'map-disabled' | 'current-location';

export interface MapWaypointView extends MapSiteView {
  readonly discovered: boolean;
  readonly current: boolean;
  readonly available: boolean;
  readonly reason: FastTravelBlockCode | null;
}

/** One discovered map location as the accessible pin list presents it. */
export interface MapPinView {
  readonly id: string;
  readonly label: string;
  readonly category: WorldSiteCategory;
  readonly zoneId: string;
  readonly zoneName: string;
  readonly subAreaId: string;
  readonly subAreaName: string;
  readonly pinned: boolean;
}

/** A coarse fog-of-war grid (one cell per 4x4 tiles) for one visited map. */
export interface MapFogView {
  readonly mapId: string;
  readonly name: string;
  readonly subAreaId: string;
  readonly columns: number;
  readonly rows: number;
  /** Row-major; true when any tile in that 4x4 block is revealed. */
  readonly cells: readonly boolean[];
}

export interface MapScreenView {
  readonly zoneId: string;
  readonly zoneName: string;
  readonly levelBand: { readonly min: number; readonly max: number } | null;
  readonly currentSubAreaId: string;
  readonly waypoints: readonly MapWaypointView[];
  readonly pois: readonly MapSiteView[];
  readonly healingPoints: readonly MapSiteView[];
  readonly fog: readonly MapFogView[];
  /** The save's placed pins in save order, resolved to authored locations. */
  readonly pins: readonly MapPinView[];
  /** Every discovered location the save may pin, sorted by map and site id. */
  readonly pinLocations: readonly MapPinView[];
  readonly pinLimit: number;
  /** Content-stated reason fast travel is disabled here, or null. */
  readonly fastTravelBlockedReason: string | null;
}

const FOG_BLOCK = 4;

function parseFogCell(cell: string): { x: number; y: number } | null {
  const [x, y] = cell.split(',');
  if (x === undefined || y === undefined) return null;
  const tileX = Number(x);
  const tileY = Number(y);
  if (!Number.isInteger(tileX) || !Number.isInteger(tileY)) return null;
  return { x: tileX, y: tileY };
}

function fogView(
  record: WorldCatalog['worldIndexByMapId'][string],
  cells: readonly string[],
): MapFogView {
  const columns = Math.ceil(record.width / FOG_BLOCK);
  const rows = Math.ceil(record.height / FOG_BLOCK);
  const grid = new Array<boolean>(columns * rows).fill(false);
  for (const cell of cells) {
    const parsed = parseFogCell(cell);
    if (parsed === null) continue;
    const column = Math.floor(parsed.x / FOG_BLOCK);
    const row = Math.floor(parsed.y / FOG_BLOCK);
    if (column < 0 || row < 0 || column >= columns || row >= rows) continue;
    grid[row * columns + column] = true;
  }
  return {
    mapId: record.id,
    name: record.name,
    subAreaId: record.subAreaId,
    columns,
    rows,
    cells: grid,
  };
}

/**
 * The Map overlay's view model. Discovered waypoints/POIs come from the
 * canonical save fields; names, positions and the fast-travel policy come
 * from the map-compiled world index. Nothing is fabricated for content that
 * is not authored.
 */
export function selectMapScreenView(
  state: AppState,
  catalog: WorldCatalog,
): MapScreenView | null {
  if (state.world === null || state.save === null) return null;
  const zoneId = state.world.zoneId;
  const zone = catalog.zonesById[zoneId];
  const allRecords = Object.values(catalog.worldIndexByMapId).sort(
    (left, right) =>
      left.id < right.id ? -1 : left.id > right.id ? 1 : 0,
  );
  const records = allRecords.filter((record) => record.zoneId === zoneId);
  const waypoints: MapWaypointView[] = [];
  const pois: MapSiteView[] = [];
  const healingPoints: MapSiteView[] = [];
  const fog: MapFogView[] = [];
  const pinLocations: MapPinView[] = [];
  const pinById = new Map<string, MapPinView>();
  const pinnedIds = new Set(state.save.pins);
  const discoveredWaypoints = new Set(state.save.world.discoveredWaypoints);
  const discoveredPois = new Set(state.save.world.discoveredPois);
  for (const record of allRecords) {
    const recordZone = catalog.zonesById[record.zoneId];
    for (const site of [...record.sites].sort((left, right) =>
      left.id < right.id ? -1 : left.id > right.id ? 1 : 0,
    )) {
      const discovered =
        site.category === 'waypoint'
          ? discoveredWaypoints.has(site.id)
          : discoveredPois.has(site.id);
      if (!discovered) continue;
      const pin: MapPinView = {
        id: site.id,
        label: site.label,
        category: site.category,
        zoneId: record.zoneId,
        zoneName: recordZone?.name ?? record.zoneId,
        subAreaId: record.subAreaId,
        subAreaName: record.name,
        pinned: pinnedIds.has(site.id),
      };
      pinLocations.push(pin);
      pinById.set(site.id, pin);
    }
  }
  const pins = state.save.pins.flatMap((pinId) => {
    const pin = pinById.get(pinId);
    return pin === undefined ? [] : [pin];
  });
  for (const record of records) {
    for (const site of [...record.sites].sort((left, right) =>
      left.id < right.id ? -1 : left.id > right.id ? 1 : 0,
    )) {
      const view: MapSiteView = {
        id: site.id,
        label: site.label,
        category: site.category,
        subAreaId: record.subAreaId,
        subAreaName: record.name,
        pinned: pinnedIds.has(site.id),
      };
      if (site.category === 'waypoint') {
        const discovered = discoveredWaypoints.has(site.id);
        const current = record.id === state.world.mapId;
        const reason: FastTravelBlockCode | null =
          state.world.fastTravelDisabledReason !== null
            ? 'map-disabled'
            : !discovered
              ? 'not-discovered'
              : current
                ? 'current-location'
                : null;
        waypoints.push({
          ...view,
          discovered,
          current,
          available: reason === null,
          reason,
        });
      } else if (discoveredPois.has(site.id)) {
        if (site.category === 'healing') healingPoints.push(view);
        else pois.push(view);
      }
    }
    const cells = state.save.world.fog[record.id];
    if (cells !== undefined && cells.length > 0) {
      fog.push(fogView(record, cells));
    }
  }
  return {
    zoneId,
    zoneName: zone?.name ?? zoneId,
    levelBand: zone?.levelBand ?? null,
    currentSubAreaId: state.world.subAreaId,
    waypoints,
    pois,
    healingPoints,
    fog,
    pins,
    pinLocations,
    pinLimit: SAVE_PIN_LIMIT,
    fastTravelBlockedReason: state.world.fastTravelDisabledReason,
  };
}

/** One Shop Buy row with its current owned count and affordability. */
export interface ShopBuyRowView {
  readonly itemId: string;
  readonly name: string;
  readonly buyPrice: number;
  readonly sellPrice: number;
  readonly owned: number;
  readonly affordable: boolean;
}

export interface ShopSellRowView {
  readonly itemId: string;
  readonly name: string;
  readonly sellPrice: number;
  readonly quantity: number;
}

export interface ShopScreenView {
  readonly shopId: string;
  readonly shopName: string;
  readonly tier: string;
  readonly money: number;
  readonly buy: readonly ShopBuyRowView[];
  readonly sell: readonly ShopSellRowView[];
}

export function selectShopScreenView(
  state: AppState,
  menu: MenuCatalog | undefined,
): ShopScreenView | null {
  if (
    state.service?.kind !== 'shop' ||
    state.save === null ||
    menu === undefined
  ) {
    return null;
  }
  const shop = menu.shops[state.service.shopId];
  if (shop === undefined) return null;
  const nameFor = (itemId: string): string =>
    menu.items[itemId]?.name ?? itemId;
  const money = state.save.player.money;
  return {
    shopId: shop.id,
    shopName: shop.name,
    tier: shop.tier,
    money,
    buy: shop.stock.map((entry) => ({
      itemId: entry.itemId,
      name: nameFor(entry.itemId),
      buyPrice: entry.buyPrice,
      sellPrice: entry.sellPrice,
      owned: ownedItemCount(state.save!, entry.itemId),
      affordable: money >= entry.buyPrice,
    })),
    sell: state.save.bag.items.flatMap((stack) => {
      const price = menu.sellPrices[stack.itemId];
      return price === undefined
        ? []
        : [
            {
              itemId: stack.itemId,
              name: nameFor(stack.itemId),
              sellPrice: price,
              quantity: stack.quantity,
            },
          ];
    }),
  };
}

export interface HealingPartyView {
  readonly name: string;
  readonly currentHp: number;
  readonly maxHp: number | null;
  readonly status: string;
}

export interface HealingScreenView {
  readonly label: string;
  readonly field: boolean;
  readonly timePhase: string;
  readonly party: readonly HealingPartyView[];
  readonly point: HealingPointState;
}

export function selectHealingScreenView(
  state: AppState,
  game: GameContent | undefined,
): HealingScreenView | null {
  if (state.service?.kind !== 'healing' || state.save === null) return null;
  const point = state.service.point;
  const party = state.save.party.instances.map((instance) => {
    const speciesName =
      game?.progression.species[instance.speciesId]?.name ??
      instance.speciesId;
    let maxHp: number | null = null;
    if (game !== undefined) {
      try {
        maxHp = calculateInstanceStats(instance, game.progression).maxHp;
      } catch {
        maxHp = null;
      }
    }
    return {
      name:
        instance.nickname !== null && instance.nickname.length > 0
          ? instance.nickname
          : speciesName,
      currentHp: instance.currentHp,
      maxHp,
      status: instance.status,
    };
  });
  return {
    label: point.label,
    field: point.field,
    timePhase: state.save.time.phase,
    party,
    point,
  };
}
