import {
  mapIndexRecordSchema,
  runtimeMapSchema,
  worldIndexRecordSchema,
  type MapIndexRecord,
  type MapPlayerPosition,
  type HabitatRecord,
  type RuntimeMapObject,
  type RuntimeMapRecord,
  type RuntimeMapSpawn,
  type WildEntryRecord,
  type WorldIndexRecord,
  type ZoneAppearanceRecord,
  type ZoneRecord,
} from '@pokeworld/core';
import {
  locationKey,
  type WorldRuntimeState,
  type WorldCatalog,
} from '@pokeworld/application';

export const TEST_ZONE: ZoneRecord = {
  id: 'hearthplain',
  name: 'Hearthplain',
  levelBand: { min: 5, max: 10 },
  weatherCycle: { dawn: 'clear', day: 'clear', dusk: 'rain', night: 'mist' },
  habitats: ['town_city_port_market'],
  signatureHabitats: ['town_city_port_market'],
  firstHourBelt: true,
  fieldMusicId: 'music:field-hearthplain',
  battleBackdrop: 'grassland',
};

export const TOWN_START: MapPlayerPosition = {
  tileX: 2,
  tileY: 2,
  facing: 'down',
};
export const LAB_ENTRY: MapPlayerPosition = {
  tileX: 2,
  tileY: 2,
  facing: 'up',
};

/** A minimal overworld runtime snapshot for handlers that read the zone. */
export function testWorldRuntime(
  overrides: Partial<WorldRuntimeState> = {},
): WorldRuntimeState {
  return {
    mapId: 'test-town',
    map: testTownMap(),
    zoneId: TEST_ZONE.id,
    subAreaId: 'starter-town',
    anchorId: 'town-start',
    player: TOWN_START,
    transitioning: false,
    spawns: {
      mapId: 'test-town',
      timePhase: 'day',
      weather: 'clear',
      spawns: [],
      defeatedSpawnIds: [],
    },
    fastTravelDisabledReason: null,
    ...overrides,
  };
}

function prop(
  id: string,
  tileX: number,
  tileY: number,
  blocks: boolean,
  artFrame?: string,
): RuntimeMapObject {
  return {
    kind: 'prop',
    id,
    x: tileX * 16,
    y: tileY * 16,
    width: 16,
    height: 16,
    assetId: 'env:hearthplain-props',
    blocks,
    ...(artFrame === undefined ? {} : { artFrame }),
  };
}

export function testTownMap(): RuntimeMapRecord {
  const width = 7;
  const height = 5;
  const ground = new Array<number>(width * height).fill(1);
  ground[2 * width + 3] = 2; // water at (3, 2)
  const collision = ground.map((gid) => gid === 2);
  collision[0 * width + 0] = true; // the blocking prop at (0, 0)
  collision[1 * width + 2] = true; // the NPC at (2, 1)
  const objects: RuntimeMapObject[] = [
    prop('sign', 0, 0, true, 'signpost'),
    {
      kind: 'npc',
      id: 'townsfolk',
      x: 2 * 16,
      y: 1 * 16,
      width: 16,
      height: 16,
      name: 'Townsfolk',
      label: 'Townsfolk',
      facing: 'down',
      assetId: 'sprite:npc-set',
    },
    {
      kind: 'site',
      id: 'hearthmark',
      x: 4 * 16,
      y: 1 * 16,
      width: 16,
      height: 16,
      siteKind: 'hearthmark',
      label: 'The Hearthmark',
    },
    {
      kind: 'transition',
      id: 'to-lab',
      x: 6 * 16,
      y: 2 * 16,
      width: 16,
      height: 16,
      trigger: 'enter',
      target: {
        zoneId: 'hearthplain',
        subAreaId: 'starter-archive',
        anchorId: 'lab-entry',
      },
      label: 'Archive',
    },
    {
      kind: 'light',
      id: 'lamp',
      x: 3 * 16 + 8,
      y: 1 * 16 + 8,
      radius: 64,
      color: '#ffd27f',
      intensity: 0.5,
    },
  ];
  const spawns: RuntimeMapSpawn[] = [
    {
      id: 'town-start',
      role: 'player-start',
      anchorId: 'town-start',
      tileX: 2,
      tileY: 2,
      facing: 'down',
    },
    {
      id: 'town-from-lab',
      role: 'entry',
      anchorId: 'town-from-lab',
      tileX: 5,
      tileY: 2,
      facing: 'down',
    },
  ];
  return runtimeMapSchema.parse({
    schemaVersion: 1,
    id: 'test-town',
    name: 'Test Town',
    zoneId: 'hearthplain',
    subAreaId: 'starter-town',
    environment: 'town',
    width,
    height,
    tileWidth: 16,
    tileHeight: 16,
    tilesets: [
      {
        firstGid: 1,
        name: 'test-tiles',
        assetId: 'env:hearthplain-tileset',
        tileCount: 2,
        columns: 2,
        tileWidth: 16,
        tileHeight: 16,
        tiles: [
          { id: 0, type: 'grass', walkable: true },
          { id: 1, type: 'water', walkable: false },
        ],
      },
    ],
    layers: {
      ground,
      detail: new Array<number>(width * height).fill(0),
      overhead: new Array<number>(width * height).fill(0),
    },
    collision,
    objects,
    spawns,
  });
}

export function testLabMap(): RuntimeMapRecord {
  const width = 5;
  const height = 4;
  const ground = new Array<number>(width * height).fill(1);
  const collision = ground.map(() => false);
  const objects: RuntimeMapObject[] = [
    {
      kind: 'site',
      id: 'archive',
      x: 2 * 16,
      y: 0,
      width: 16,
      height: 16,
      siteKind: 'archive-lab',
      label: 'Archive',
    },
    {
      kind: 'transition',
      id: 'to-town',
      x: 2 * 16,
      y: 3 * 16,
      width: 16,
      height: 16,
      trigger: 'enter',
      target: {
        zoneId: 'hearthplain',
        subAreaId: 'starter-town',
        anchorId: 'town-from-lab',
      },
      label: 'Town',
    },
  ];
  const spawns: RuntimeMapSpawn[] = [
    {
      id: 'lab-start',
      role: 'player-start',
      anchorId: 'lab-start',
      tileX: 2,
      tileY: 2,
      facing: 'up',
    },
    {
      id: 'lab-entry',
      role: 'entry',
      anchorId: 'lab-entry',
      tileX: 2,
      tileY: 2,
      facing: 'up',
    },
  ];
  return runtimeMapSchema.parse({
    schemaVersion: 1,
    id: 'test-lab',
    name: 'Test Archive',
    zoneId: 'hearthplain',
    subAreaId: 'starter-archive',
    environment: 'interior',
    width,
    height,
    tileWidth: 16,
    tileHeight: 16,
    tilesets: [
      {
        firstGid: 1,
        name: 'test-tiles',
        assetId: 'env:hearthplain-tileset',
        tileCount: 2,
        columns: 2,
        tileWidth: 16,
        tileHeight: 16,
        tiles: [
          { id: 0, type: 'grass', walkable: true },
          { id: 1, type: 'water', walkable: false },
        ],
      },
    ],
    layers: {
      ground,
      detail: new Array<number>(width * height).fill(0),
      overhead: new Array<number>(width * height).fill(0),
    },
    collision,
    objects,
    spawns,
  });
}

export interface TestWorld {
  readonly catalog: WorldCatalog;
  readonly maps: Readonly<Record<string, RuntimeMapRecord>>;
  readonly loadedMapIds: string[];
}

export function testWorld(
  options: {
    readonly startMapId?: string;
    readonly maps?: readonly RuntimeMapRecord[];
    readonly appearances?: readonly ZoneAppearanceRecord[];
    readonly entries?: readonly WildEntryRecord[];
    readonly habitats?: readonly HabitatRecord[];
  } = {},
): TestWorld {
  const defaultHabitats: readonly HabitatRecord[] = [
    {
      id: 'town_city_port_market',
      natural: true,
      battleBackdrop: 'grassland',
    },
    { id: 'forest', natural: true, battleBackdrop: 'forest' },
  ];
  const maps: Record<string, RuntimeMapRecord> = {};
  for (const map of options.maps ?? [testTownMap(), testLabMap()]) {
    maps[map.id] = map;
  }
  const indexByMapId: Record<string, MapIndexRecord> = {};
  const mapIdByLocation: Record<string, string> = {};
  const loadedMapIds: string[] = [];
  for (const map of Object.values(maps)) {
    const playerStart = map.spawns.find((spawn) => spawn.role === 'player-start');
    if (playerStart === undefined) throw new Error('Test map has no player start.');
    const index = mapIndexRecordSchema.parse({
      schemaVersion: 1,
      id: map.id,
      zoneId: map.zoneId,
      subAreaId: map.subAreaId,
      name: map.name,
      environment: map.environment,
      width: map.width,
      height: map.height,
      startMap: map.id === (options.startMapId ?? 'test-town'),
      startAnchorId: playerStart.anchorId,
    });
    indexByMapId[map.id] = index;
    mapIdByLocation[locationKey(map.zoneId, map.subAreaId)] = map.id;
  }
  const worldIndexByMapId: Record<string, WorldIndexRecord> = {};
  for (const map of Object.values(maps)) {
    worldIndexByMapId[map.id] = worldIndexRecordSchema.parse({
      schemaVersion: 1,
      id: map.id,
      zoneId: map.zoneId,
      subAreaId: map.subAreaId,
      name: map.name,
      environment: map.environment,
      width: map.width,
      height: map.height,
      tileWidth: map.tileWidth,
      tileHeight: map.tileHeight,
      fastTravel: 'allowed',
      sites: map.objects
        .filter((object) => object.kind === 'site')
        .map((object) => ({
          id: object.id,
          siteKind: object.siteKind,
          category:
            object.siteKind === 'waypoint'
              ? 'waypoint'
              : object.siteKind === 'lair'
                ? 'lair'
                : object.siteKind === 'healing-service' ||
                    object.siteKind === 'healing-point' ||
                    object.siteKind === 'field-healing-point'
                  ? 'healing'
                  : 'poi',
          label: object.label,
          tileX: Math.floor(object.x / map.tileWidth),
          tileY: Math.floor(object.y / map.tileHeight),
        })),
    });
  }
  const start = options.startMapId ?? 'test-town';
  const startIndex = indexByMapId[start];
  const habitatsById: Record<string, HabitatRecord> = {};
  for (const habitat of options.habitats ?? defaultHabitats) {
    habitatsById[habitat.id] = habitat;
  }
  const catalog: WorldCatalog = {
    contentVersion: `sha256-${'a'.repeat(64)}`,
    indexByMapId,
    mapIdByLocation,
    startMapId: startIndex === undefined ? null : start,
    startAnchorId: startIndex?.startAnchorId ?? null,
    zonesById: { [TEST_ZONE.id]: TEST_ZONE },
    habitatsById,
    assetColors: {},
    worldIndexByMapId,
    loadAppearance: async (appearanceId) => {
      const appearance = options.appearances?.find(
        (candidate) => candidate.id === appearanceId,
      );
      if (appearance === undefined) {
        throw new Error(`Unknown test appearance ${appearanceId}.`);
      }
      return appearance;
    },
    loadWildEntry: async (entryId) => {
      const entry = options.entries?.find(
        (candidate) => candidate.id === entryId,
      );
      if (entry === undefined) throw new Error(`Unknown test wild entry ${entryId}.`);
      return entry;
    },
    loadMap: async (mapId) => {
      const map = maps[mapId];
      if (map === undefined) throw new Error(`Unknown test map ${mapId}.`);
      loadedMapIds.push(mapId);
      return map;
    },
  };
  return { catalog, maps, loadedMapIds };
}
