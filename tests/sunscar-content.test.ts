import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  buildClassTrainerBattleInit,
  loadBattleContent,
  loadGameplayContent,
  loadServiceCatalog,
  loadTrainerCatalog,
  selectOrdinaryTrainerRoster,
  type ContentSession,
  type ServiceCatalog,
  type TrainerCatalog,
} from '@pokeworld/application';
import {
  QUEST_FAMILY_IDS,
  TRAINER_PLACEMENTS_FAMILY_ID,
  castEntrySchema,
  dialogueScriptSchema,
  flagDeclarationSchema,
  interactionSchema,
  isTileBlocked,
  ordinaryTrainerFlags,
  questSchema,
  replaceSaveBody,
  resolveVisibleSpawns,
  restAtHealingPoint,
  trainerClassSpriteId,
  trainerPlacementRecordSchema,
  trainerRosterKey,
  type BattleContent,
  type GameContent,
  type RuntimeMapRecord,
  type TrainerPlacementRecord,
  type WildEntryRecord,
  type ZoneAppearanceRecord,
} from '@pokeworld/core';
import {
  cleanupTempDirs,
  copyProductionContent,
  editJson,
  expectIssue,
  runCli,
} from './support/content-fixtures';
import { buildSaveFixture } from './support/save-fixture';
import {
  loadProductionSaveContent,
  type ProductionSaveContent,
} from './support/save-content';

const SUNSCAR_MAPS = [
  'oasis-town',
  'starfall-sinkhole',
  'sun-tombs',
  'bone-quarry',
  'oasis-town-shop',
  'oasis-town-healing',
  'bram-gym',
] as const;

const FIELD_MAPS = [
  'oasis-town',
  'starfall-sinkhole',
  'sun-tombs',
  'bone-quarry',
];

const LAIRS = [
  'starfall-sinkhole-lair',
  'sun-tombs-lair',
  'bone-quarry-lair',
];

const WAYPOINTS = [
  'oasis-town-waypoint',
  'starfall-sinkhole-waypoint',
  'sun-tombs-waypoint',
  'bone-quarry-waypoint',
];

const TRAINER_PLACEMENTS = [
  { id: 'sunscar-oasis-campsite-keeper-1', subAreaId: 'oasis-town', trainerClassId: 'campsite-keeper' },
  { id: 'sunscar-oasis-relic-collector-1', subAreaId: 'oasis-town', trainerClassId: 'relic-collector' },
  { id: 'sunscar-sinkhole-ridgewalker-1', subAreaId: 'starfall-sinkhole', trainerClassId: 'ridgewalker' },
  { id: 'sunscar-sinkhole-field-naturalist-1', subAreaId: 'starfall-sinkhole', trainerClassId: 'field-naturalist' },
  { id: 'sunscar-tombs-shrine-pilgrim-1', subAreaId: 'sun-tombs', trainerClassId: 'shrine-pilgrim' },
  { id: 'sunscar-tombs-storyteller-1', subAreaId: 'sun-tombs', trainerClassId: 'storyteller' },
  { id: 'sunscar-quarry-tinker-1', subAreaId: 'bone-quarry', trainerClassId: 'tinker' },
  { id: 'sunscar-quarry-concord-surveyor-1', subAreaId: 'bone-quarry', trainerClassId: 'concord-surveyor' },
] as const;

const SUNSCAR_BAND_HIGH = 26;

let content: ProductionSaveContent;
let session: ContentSession;
let services: ServiceCatalog;
let trainers: TrainerCatalog;
let game: GameContent;
let battleContent: BattleContent;

beforeAll(async () => {
  content = await loadProductionSaveContent();
  session = content.session;
  [services, trainers, game, battleContent] = await Promise.all([
    loadServiceCatalog(session),
    loadTrainerCatalog(session),
    loadGameplayContent(session),
    loadBattleContent(session),
  ]);
}, 180000);

afterAll(cleanupTempDirs);

async function map(id: string): Promise<RuntimeMapRecord> {
  return session.getMap(id);
}

function siteKinds(record: RuntimeMapRecord): string[] {
  return record.objects.flatMap((object) =>
    object.kind === 'site' ? [object.siteKind] : [],
  );
}

function siteObjects(record: RuntimeMapRecord) {
  return record.objects.flatMap((object) =>
    object.kind === 'site' ? [object] : [],
  );
}

async function interaction(id: string) {
  return session.getRecord(
    QUEST_FAMILY_IDS.interactions,
    id,
    interactionSchema,
  );
}

async function flag(id: string) {
  return session.getRecord(QUEST_FAMILY_IDS.flags, id, flagDeclarationSchema);
}

async function placementRecords(): Promise<TrainerPlacementRecord[]> {
  const ids = [...session.listRecordIds(TRAINER_PLACEMENTS_FAMILY_ID)].sort();
  const records = await Promise.all(
    ids.map((id) =>
      session.getRecord(
        TRAINER_PLACEMENTS_FAMILY_ID,
        id,
        trainerPlacementRecordSchema,
      ),
    ),
  );
  return records.filter((record) => record.zoneId === 'sunscar');
}

/** Walkable tiles reachable from a map's player-start, ignoring triggers. */
function reachableTiles(record: RuntimeMapRecord): Set<string> {
  const start = record.spawns.find((spawn) => spawn.role === 'player-start');
  if (start === undefined) throw new Error(`${record.id} has no player-start.`);
  const seen = new Set<string>([`${start.tileX},${start.tileY}`]);
  const queue: Array<[number, number]> = [[start.tileX, start.tileY]];
  while (queue.length > 0) {
    const [x, y] = queue.shift()!;
    for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]] as const) {
      const nextX = x + dx;
      const nextY = y + dy;
      const key = `${nextX},${nextY}`;
      if (seen.has(key) || isTileBlocked(record, nextX, nextY)) continue;
      seen.add(key);
      queue.push([nextX, nextY]);
    }
  }
  return seen;
}

describe('Sunscar maps, sites, and internal links', () => {
  it('authors the four sub-areas, two service interiors, and the gym venue with their accepted sites', async () => {
    const expected: Record<
      string,
      { subAreaId: string; environment: string; sites: string[] }
    > = {
      'oasis-town': {
        subAreaId: 'oasis-town',
        environment: 'town',
        sites: ['waypoint', 'shop', 'healing-service', 'fossil-lab', 'poi', 'gym'],
      },
      'starfall-sinkhole': {
        subAreaId: 'starfall-sinkhole',
        environment: 'field',
        sites: ['waypoint', 'lair', 'poi', 'landmark', 'field-healing-point'],
      },
      'sun-tombs': {
        subAreaId: 'sun-tombs',
        environment: 'field',
        sites: ['waypoint', 'lair', 'route-stone', 'poi'],
      },
      'bone-quarry': {
        subAreaId: 'bone-quarry',
        environment: 'field',
        sites: ['waypoint', 'lair', 'poi'],
      },
      'oasis-town-shop': {
        subAreaId: 'oasis-town-shop',
        environment: 'interior',
        sites: ['shop'],
      },
      'oasis-town-healing': {
        subAreaId: 'oasis-town-healing',
        environment: 'interior',
        sites: ['healing-service'],
      },
      'bram-gym': {
        subAreaId: 'bram-gym',
        environment: 'interior',
        sites: ['gym'],
      },
    };
    for (const id of SUNSCAR_MAPS) {
      const record = await map(id);
      const { sites, ...facts } = expected[id]!;
      expect(record, id).toMatchObject({
        id,
        zoneId: 'sunscar',
        ...facts,
      });
      expect(siteKinds(record), id).toEqual(
        expect.arrayContaining(sites),
      );
    }
    // The story ticket (#186) adds exactly one gym venue to the zone; the
    // other Sunscar maps carry no gym site.
    const gymMaps = (
      await Promise.all(SUNSCAR_MAPS.map((id) => map(id)))
    ).filter((record) =>
      record.objects.some(
        (object) => object.kind === 'site' && object.siteKind === 'gym',
      ),
    );
    expect(gymMaps.map((record) => record.id)).toEqual(['oasis-town', 'bram-gym']);
  });

  it('places the three lairs, four waypoints, route stone, field heal, landmark, and fossil lab', async () => {
    const records = await Promise.all(SUNSCAR_MAPS.map((id) => map(id)));
    const sites = records.flatMap((record) =>
      record.objects.flatMap((object) =>
        object.kind === 'site' ? [object] : [],
      ),
    );
    expect(
      sites.filter((site) => site.siteKind === 'lair').map((site) => site.id).sort(),
    ).toEqual([...LAIRS].sort());
    expect(
      sites
        .filter((site) => site.siteKind === 'waypoint')
        .map((site) => site.id)
        .sort(),
    ).toEqual([...WAYPOINTS].sort());
    expect(sites.find((site) => site.id === 'sun-tombs-route-stone')).toMatchObject({
      siteKind: 'route-stone',
      interactionId: 'sun-tombs-route-stone',
    });
    expect(
      sites.find((site) => site.id === 'starfall-sinkhole-field-heal'),
    ).toMatchObject({
      siteKind: 'field-healing-point',
      interactionId: 'starfall-sinkhole-field-heal',
    });
    expect(sites.find((site) => site.id === 'starfall-sinkhole-landmark')).toMatchObject({
      siteKind: 'landmark',
    });
    expect(sites.find((site) => site.id === 'sunscar-fossil-lab')).toMatchObject({
      siteKind: 'fossil-lab',
      interactionId: 'sunscar-fossil-lab',
    });
  });

  it('links the sub-areas internally and links the authored Canopy Reach and Spireward Pass routes', async () => {
    const records = await Promise.all(SUNSCAR_MAPS.map((id) => map(id)));
    const byId = new Map(records.map((record) => [record.id, record]));
    for (const [from, to, targetAnchor] of [
      [
        'oasis-town',
        'starfall-sinkhole',
        'starfall-sinkhole-from-oasis-town',
      ],
      [
        'starfall-sinkhole',
        'oasis-town',
        'oasis-town-from-starfall-sinkhole',
      ],
      ['oasis-town', 'sun-tombs', 'sun-tombs-from-oasis-town'],
      ['sun-tombs', 'oasis-town', 'oasis-town-from-sun-tombs'],
      ['oasis-town', 'bone-quarry', 'bone-quarry-from-oasis-town'],
      ['bone-quarry', 'oasis-town', 'oasis-town-from-bone-quarry'],
    ] as const) {
      expect(
        byId.get(from)!.objects.some(
          (object) =>
            object.kind === 'transition' &&
            object.target.zoneId === 'sunscar' &&
            object.target.subAreaId === to &&
            object.target.anchorId === targetAnchor,
        ),
        `${from} -> ${to}`,
      ).toBe(true);
      expect(
        byId.get(to)!.spawns.some((spawn) => spawn.anchorId === targetAnchor),
        `${to} ${targetAnchor}`,
      ).toBe(true);
    }
    // R11 links Bone Quarry to Cinderworks' Dead Line, R12 links Oasis Town
    // to Cinder Caldera's Hot-Springs Town, R15 links Bone Quarry to
    // Spireward's Pass, and R16 links Oasis Town to Canopy Reach's Terraced
    // Camp. Those are Sunscar's only cross-zone links.
    const camp = await map('terraced-camp');
    expect(
      byId.get('oasis-town')!.objects.find(
        (object) => object.id === 'oasis-town-to-terraced-camp',
      ),
    ).toMatchObject({
      kind: 'transition',
      target: {
        zoneId: 'canopy',
        subAreaId: 'terraced-camp',
        anchorId: 'terraced-camp-from-oasis-town',
      },
    });
    expect(
      camp.objects.find(
        (object) => object.id === 'terraced-camp-to-oasis-town',
      ),
    ).toMatchObject({
      kind: 'transition',
      target: {
        zoneId: 'sunscar',
        subAreaId: 'oasis-town',
        anchorId: 'oasis-town-from-terraced-camp',
      },
    });
    expect(
      byId.get('oasis-town')!.spawns.map((spawn) => spawn.anchorId),
    ).toContain('oasis-town-from-terraced-camp');
    expect(camp.spawns.map((spawn) => spawn.anchorId)).toContain(
      'terraced-camp-from-oasis-town',
    );
    const boneQuarry = byId.get('bone-quarry')!;
    const passMap = await map('pass');
    expect(
      boneQuarry.objects.find((object) => object.id === 'bone-quarry-to-pass'),
    ).toMatchObject({
      kind: 'transition',
      target: {
        zoneId: 'spireward',
        subAreaId: 'pass',
        anchorId: 'pass-from-bone-quarry',
      },
    });
    expect(
      passMap.objects.find((object) => object.id === 'pass-to-bone-quarry'),
    ).toMatchObject({
      kind: 'transition',
      target: {
        zoneId: 'sunscar',
        subAreaId: 'bone-quarry',
        anchorId: 'bone-quarry-from-pass',
      },
    });
    expect(boneQuarry.spawns.map((spawn) => spawn.anchorId)).toContain(
      'bone-quarry-from-pass',
    );
    expect(passMap.spawns.map((spawn) => spawn.anchorId)).toContain(
      'pass-from-bone-quarry',
    );
    const hotSprings = await map('hot-springs-town');
    expect(
      byId.get('oasis-town')!.objects.find(
        (object) => object.id === 'oasis-town-to-hot-springs-town',
      ),
    ).toMatchObject({
      kind: 'transition',
      target: {
        zoneId: 'cinder-caldera',
        subAreaId: 'hot-springs-town',
        anchorId: 'hot-springs-town-from-oasis-town',
      },
    });
    expect(
      hotSprings.objects.find(
        (object) => object.id === 'hot-springs-town-to-oasis-town',
      ),
    ).toMatchObject({
      kind: 'transition',
      target: {
        zoneId: 'sunscar',
        subAreaId: 'oasis-town',
        anchorId: 'oasis-town-from-hot-springs-town',
      },
    });
    expect(
      byId.get('oasis-town')!.spawns.map((spawn) => spawn.anchorId),
    ).toContain('oasis-town-from-hot-springs-town');
    expect(hotSprings.spawns.map((spawn) => spawn.anchorId)).toContain(
      'hot-springs-town-from-oasis-town',
    );
    const deadLine = await map('dead-line');
    expect(
      boneQuarry.objects.find(
        (object) => object.id === 'bone-quarry-to-dead-line',
      ),
    ).toMatchObject({
      kind: 'transition',
      target: {
        zoneId: 'cinderworks',
        subAreaId: 'dead-line',
        anchorId: 'dead-line-from-bone-quarry',
      },
    });
    expect(
      deadLine.objects.find(
        (object) => object.id === 'dead-line-to-bone-quarry',
      ),
    ).toMatchObject({
      kind: 'transition',
      target: {
        zoneId: 'sunscar',
        subAreaId: 'bone-quarry',
        anchorId: 'bone-quarry-from-dead-line',
      },
    });
    expect(boneQuarry.spawns.map((spawn) => spawn.anchorId)).toContain(
      'bone-quarry-from-dead-line',
    );
    expect(deadLine.spawns.map((spawn) => spawn.anchorId)).toContain(
      'dead-line-from-bone-quarry',
    );
    const externalTransitions: unknown[] = [];
    // A Legendary/Mythical confrontation room entrance is gated by its quest's
    // open flag. The rest of the zone's transitions stay ungated.
    const gatedConfrontationEntrances: Record<string, string> = {
      'starfall-sinkhole-sleeping-star-entrance':
        'mythical.jirachi.sleeping-star-open',
      'bone-quarry-deep-cradle-entrance': 'mythical.genesect.lift-open',
    };
    for (const record of records) {
      for (const object of record.objects) {
        if (object.kind !== 'transition') continue;
        const gatedFlag = gatedConfrontationEntrances[object.id];
        if (gatedFlag !== undefined) {
          expect(object.visibleWhenFlag, `${record.id}.${object.id}`).toBe(
            gatedFlag,
          );
          expect(object.hiddenWhenFlag, `${record.id}.${object.id}`).toBeUndefined();
          continue;
        }
        expect(object.visibleWhenFlag, `${record.id}.${object.id}`).toBeUndefined();
        expect(object.hiddenWhenFlag, `${record.id}.${object.id}`).toBeUndefined();
        if (object.target.zoneId === 'sunscar') continue;
        externalTransitions.push({
          map: record.id,
          id: object.id,
          target: object.target,
        });
      }
      for (const site of siteObjects(record)) {
        if (site.siteKind === 'lair') {
          expect(site.interactionId, `${record.id}.${site.id}`).toBeUndefined();
        }
      }
    }
    expect(externalTransitions).toEqual([
      {
        map: 'oasis-town',
        id: 'oasis-town-to-hot-springs-town',
        target: {
          zoneId: 'cinder-caldera',
          subAreaId: 'hot-springs-town',
          anchorId: 'hot-springs-town-from-oasis-town',
        },
      },
      {
        map: 'oasis-town',
        id: 'oasis-town-to-terraced-camp',
        target: {
          zoneId: 'canopy',
          subAreaId: 'terraced-camp',
          anchorId: 'terraced-camp-from-oasis-town',
        },
      },
      {
        map: 'bone-quarry',
        id: 'bone-quarry-to-dead-line',
        target: {
          zoneId: 'cinderworks',
          subAreaId: 'dead-line',
          anchorId: 'dead-line-from-bone-quarry',
        },
      },
      {
        map: 'bone-quarry',
        id: 'bone-quarry-to-pass',
        target: {
          zoneId: 'spireward',
          subAreaId: 'pass',
          anchorId: 'pass-from-bone-quarry',
        },
      },
    ]);
  });

  it('keeps every site, transition, and spawn anchor reachable from the map start', async () => {
    for (const id of SUNSCAR_MAPS) {
      const record = await map(id);
      const reachable = reachableTiles(record);
      for (const object of record.objects) {
        if (object.kind !== 'site' && object.kind !== 'transition') continue;
        const tile = `${Math.floor(object.x / record.tileWidth)},${Math.floor(
          object.y / record.tileHeight,
        )}`;
        expect(reachable.has(tile), `${id}.${object.id}`).toBe(true);
      }
      for (const spawn of record.spawns) {
        if (spawn.role === 'wild') continue;
        expect(
          reachable.has(`${spawn.tileX},${spawn.tileY}`),
          `${id}.${spawn.anchorId}`,
        ).toBe(true);
      }
    }
  });
});

describe('Sunscar wild appearances', () => {
  it('authors every one of the 52 appearances at its accepted node count and band', async () => {
    const appearances = (await session.listZoneAppearances()).filter(
      (appearance) => appearance.zoneId === 'sunscar',
    );
    expect(appearances).toHaveLength(52);
    const primary = appearances.filter(
      (appearance) => appearance.placement === 'primary',
    );
    const secondary = appearances.filter(
      (appearance) => appearance.placement === 'secondary',
    );
    expect(primary).toHaveLength(35);
    expect(secondary).toHaveLength(17);
    expect(
      primary.reduce(
        (total, appearance) => total + appearance.activeSpawnRange.max,
        0,
      ),
    ).toBe(192);
    expect(
      secondary.reduce(
        (total, appearance) => total + appearance.activeSpawnRange.max,
        0,
      ),
    ).toBe(90);
    for (const appearance of appearances) {
      expect(appearance.level, appearance.id).toBeGreaterThanOrEqual(18);
      expect(appearance.level, appearance.id).toBeLessThanOrEqual(26);
    }

    const maps = await Promise.all(FIELD_MAPS.map((id) => map(id)));
    const wildNodes = maps.flatMap((record) =>
      record.spawns
        .filter((spawn) => spawn.role === 'wild')
        .map((spawn) => ({ map: record, spawn })),
    );
    expect(wildNodes).toHaveLength(282);
    const appearanceIds = new Set(appearances.map((appearance) => appearance.id));
    const appearanceById: Record<string, ZoneAppearanceRecord> = {};
    for (const appearance of appearances) appearanceById[appearance.id] = appearance;
    for (const { map: record, spawn } of wildNodes) {
      expect(record.zoneId).toBe('sunscar');
      expect(appearanceIds.has(spawn.referenceId!)).toBe(true);
    }
    for (const appearance of appearances) {
      const count = wildNodes.filter(
        ({ spawn }) => spawn.referenceId === appearance.id,
      ).length;
      expect(count, appearance.id).toBe(appearance.activeSpawnRange.max);
    }

    const entries = await Promise.all(
      [...new Set(appearances.map((appearance) => appearance.entryId))].map((id) =>
        session.getWildEntry(id),
      ),
    );
    const entryById: Record<string, WildEntryRecord> = {};
    for (const entry of entries) entryById[entry.id] = entry;
    const zone = await session.getZone('sunscar');
    const seen = new Set<string>();
    for (const phase of ['dawn', 'day', 'dusk', 'night'] as const) {
      const weather = zone.weatherCycle[phase];
      for (const record of maps) {
        const nodes = record.spawns
          .filter(
            (spawn): spawn is typeof spawn & { referenceId: string } =>
              spawn.role === 'wild' && spawn.referenceId !== undefined,
          )
          .map((spawn) => ({
            id: spawn.id,
            appearanceId: spawn.referenceId,
            tileX: spawn.tileX,
            tileY: spawn.tileY,
            facing: spawn.facing,
          }));
        if (nodes.length === 0) continue;
        const state = resolveVisibleSpawns({
          mapId: record.id,
          nodes,
          appearances: appearanceById,
          entries: entryById,
          timePhase: phase,
          weather,
        });
        for (const spawn of state.spawns) {
          seen.add(spawn.appearanceId);
          const appearance = appearanceById[spawn.appearanceId]!;
          expect(spawn.level).toBe(appearance.level);
          expect(spawn.rarity).toBe(appearance.rarity);
          expect(spawn.spawnWeight).toBe(appearance.spawnWeight);
          expect(spawn.tierWeight).toBe(appearance.tierWeight);
          expect(spawn.activeSpawnRange).toEqual(appearance.activeSpawnRange);
          expect(spawn.respawnRule).toBe('sub-area-leave-or-rest');
          if (appearance.timeGate !== undefined) {
            expect(spawn.timeGate).toBe(appearance.timeGate);
            expect(phase).toBe(appearance.timeGate);
          }
          if (appearance.weatherGate !== undefined) {
            expect(spawn.weatherGate).toBe(appearance.weatherGate);
            expect(weather).toBe(appearance.weatherGate);
          }
        }
      }
    }
    expect([...seen].sort()).toEqual([...appearanceIds].sort());
  });
});

describe('Sunscar services, waypoints, and world flags', () => {
  it('binds the T2 Sunscar shop, healing service, and Starfall Sinkhole field heal', async () => {
    const shop = services.shops['shop-sunscar'];
    expect(shop).toMatchObject({
      id: 'shop-sunscar',
      tier: 'T2',
      restock: 'unlimited',
      site: {
        zoneId: 'sunscar',
        subAreaId: 'oasis-town-shop',
        objectId: 'sunscar-shopkeeper',
      },
    });
    expect(shop?.stock.length).toBeGreaterThan(400);
    const stockItems = new Set(shop?.stock.map((entry) => entry.itemId));
    expect(stockItems.has('poke-ball')).toBe(true);
    expect(stockItems.has('ultra-ball')).toBe(true);
    expect(stockItems.has('tm-acid-spray')).toBe(true);
    expect(stockItems.has('fast-ball')).toBe(false);
    expect(stockItems.has('dream-ball')).toBe(false);
    expect(
      shop?.stock.every((entry) => entry.buyPrice > 0 && entry.sellPrice > 0),
    ).toBe(true);

    expect(await interaction('oasis-town-shop')).toMatchObject({
      target: { kind: 'npc', castId: 'sunscar-shopkeeper' },
      event: 'interact',
      handlerId: 'world.shop',
    });
    expect(await interaction('oasis-town-healing')).toMatchObject({
      target: { kind: 'npc', castId: 'sunscar-healer' },
      event: 'interact',
      handlerId: 'world.heal',
    });
    expect(await interaction('starfall-sinkhole-field-heal')).toMatchObject({
      target: {
        kind: 'object',
        objectId: 'starfall-sinkhole-field-heal',
        site: { zoneId: 'sunscar', subAreaId: 'starfall-sinkhole' },
      },
      event: 'enter',
      handlerId: 'world.field-heal',
    });

    const shopHome = await map('oasis-town-shop');
    expect(
      shopHome.objects.some(
        (object) => object.kind === 'npc' && object.id === 'sunscar-shopkeeper',
      ),
    ).toBe(true);
    const healingHome = await map('oasis-town-healing');
    expect(
      healingHome.objects.some(
        (object) => object.kind === 'npc' && object.id === 'sunscar-healer',
      ),
    ).toBe(true);
    expect(siteKinds(await map('oasis-town'))).toEqual(
      expect.arrayContaining(['shop', 'healing-service', 'fossil-lab']),
    );
  });

  it('discovers all four waypoints with no ability or quest condition', async () => {
    for (const id of WAYPOINTS) {
      const record = await interaction(id);
      expect(record.condition, id).toBeUndefined();
      expect(record.effects, id).toEqual([{ discoverWaypoint: id }]);
      expect(record.scriptId, id).toBe(`${id}-script`);
    }
  });

  it('keys the route stone, observatory rim, and fossil lab to declared world flags', async () => {
    const expected = [
      {
        id: 'sun-tombs-route-stone',
        subAreaId: 'sun-tombs',
        flag: 'world.sunscar.sun-tombs-route-read',
      },
      {
        id: 'starfall-sinkhole-rim',
        subAreaId: 'starfall-sinkhole',
        flag: 'world.sunscar.starfall-rim-seen',
      },
      {
        id: 'sunscar-fossil-lab',
        subAreaId: 'oasis-town',
        flag: 'world.sunscar.fossil-lab-labelled',
      },
    ];
    for (const entry of expected) {
      expect(await interaction(entry.id), entry.id).toMatchObject({
        target: {
          kind: 'object',
          objectId: entry.id,
          site: { zoneId: 'sunscar', subAreaId: entry.subAreaId },
        },
        event: 'enter',
        scriptId: `${entry.id}-script`,
        effects: [{ setFlag: entry.flag }],
      });
      expect(await flag(entry.flag), entry.flag).toMatchObject({
        id: entry.flag,
        owner: 'world',
        initial: false,
      });
    }
  });
});

describe('Sunscar supporting cast', () => {
  it('authors Vesper and Tobin at exactly the accepted supporting-state cap', async () => {
    const vesper = await session.getRecord(
      QUEST_FAMILY_IDS.cast,
      'vesper',
      castEntrySchema,
    );
    const tobin = await session.getRecord(
      QUEST_FAMILY_IDS.cast,
      'tobin',
      castEntrySchema,
    );
    expect(vesper).toMatchObject({
      id: 'vesper',
      name: 'Vesper',
      kind: 'supporting',
      supportingRole: 'zone-local',
      scriptId: 'vesper-talk-script',
    });
    expect(tobin).toMatchObject({
      id: 'tobin',
      name: 'Tobin',
      kind: 'supporting',
      supportingRole: 'site-resident',
      scriptId: 'tobin-talk-script',
    });

    const vesperScript = await session.getRecord(
      QUEST_FAMILY_IDS.dialogue,
      'vesper-talk-script',
      dialogueScriptSchema,
    );
    const tobinScript = await session.getRecord(
      QUEST_FAMILY_IDS.dialogue,
      'tobin-talk-script',
      dialogueScriptSchema,
    );
    expect(vesperScript.variants.map((variant) => variant.id).sort()).toEqual([
      'base',
      'mystery',
      'request',
      'world',
    ]);
    expect(tobinScript.variants.map((variant) => variant.id).sort()).toEqual([
      'base',
      'changed',
    ]);
    for (const script of [vesperScript, tobinScript]) {
      expect(script.variants.at(-1)?.id).toBe('base');
      expect(script.variants.at(-1)?.condition).toBeUndefined();
      for (const variant of script.variants) {
        if (variant.id === 'base') continue;
        expect(variant.condition).toBeDefined();
        const text = JSON.stringify(variant.condition);
        expect(text).not.toContain('badgeAtLeast');
      }
    }
    // The story ticket (#186) re-keys the two zone voices to their stories,
    // keeping the 4/2 state caps. The field flags remain declared world facts.
    const vesperConditions = Object.fromEntries(
      vesperScript.variants
        .filter((variant) => variant.id !== 'base')
        .map((variant) => [variant.id, variant.condition]),
    );
    expect(vesperConditions).toEqual({
      request: { questStatus: 'side.star-roof-chart', status: 'active' },
      mystery: { questStatus: 'side.star-socket', status: 'active' },
      world: {
        any: [
          { questStatus: 'side.star-roof-chart', status: 'complete' },
          { questStatus: 'side.star-socket', status: 'complete' },
        ],
      },
    });
    expect(
      tobinScript.variants.find((variant) => variant.id === 'changed')?.condition,
    ).toEqual({ flag: 'side.star-roof-chart.chart-refitted' });

    for (const id of ['vesper', 'tobin']) {
      expect(await interaction(`${id}-talk`)).toMatchObject({
        target: { kind: 'npc', castId: id },
        event: 'interact',
        scriptId: `${id}-talk-script`,
      });
    }
    const town = await map('oasis-town');
    for (const id of ['vesper', 'tobin']) {
      expect(
        town.objects.some((object) => object.kind === 'npc' && object.id === id),
        id,
      ).toBe(true);
    }
  });
});

describe('Sunscar ordinary trainers', () => {
  it('places eight T2 ordinary trainers with class sprites, bindings, and rematch flags', async () => {
    const placements = await placementRecords();
    expect(placements.map((placement) => placement.id).sort()).toEqual(
      TRAINER_PLACEMENTS.map((placement) => placement.id).sort(),
    );
    const maps = await Promise.all(SUNSCAR_MAPS.map((id) => map(id)));
    const objectsByMap = new Map(
      maps.map((record) => [
        `${record.zoneId}/${record.subAreaId}`,
        record.objects,
      ]),
    );
    for (const expected of TRAINER_PLACEMENTS) {
      const placement = placements.find((record) => record.id === expected.id);
      expect(placement, expected.id).toMatchObject({
        id: expected.id,
        zoneId: 'sunscar',
        subAreaId: expected.subAreaId,
        objectId: expected.id,
        trainerClassId: expected.trainerClassId,
        tier: 'T2',
      });
      expect(trainers.classes[expected.trainerClassId]).toBeDefined();
      expect(
        trainers.rosters[
          trainerRosterKey(expected.trainerClassId, 'T2', 'base')
        ],
      ).toBeDefined();
      expect(
        trainers.rosters[
          trainerRosterKey(expected.trainerClassId, 'T2', 'rematch')
        ],
      ).toBeDefined();
      const objects = objectsByMap.get(`sunscar/${expected.subAreaId}`);
      const npc = objects?.find(
        (object) => object.kind === 'npc' && object.id === expected.id,
      );
      expect(npc, expected.id).toMatchObject({
        kind: 'npc',
        id: expected.id,
        assetId: trainerClassSpriteId(expected.trainerClassId),
        interactionId: `${expected.id}-battle`,
      });
      expect(await interaction(`${expected.id}-battle`)).toMatchObject({
        event: 'interact',
        handlerId: 'world.trainer',
        target: {
          kind: 'object',
          objectId: expected.id,
          site: { zoneId: 'sunscar', subAreaId: expected.subAreaId },
        },
      });
      expect((await interaction(`${expected.id}-battle`)).condition).toBeUndefined();

      const flags = ordinaryTrainerFlags(expected.id);
      expect(await flag(flags.defeated)).toMatchObject({
        id: flags.defeated,
        owner: 'world',
        initial: false,
      });
      expect(await flag(flags.rematch)).toMatchObject({
        id: flags.rematch,
        owner: 'world',
        initial: false,
        refreshOnRest: true,
      });
    }
  });

  it('resolves the base roster at band high minus two and the rest-refreshed rematch at band high', async () => {
    const placements = await placementRecords();
    const snapshot = buildSaveFixture(content);
    for (const placement of placements) {
      const base = selectOrdinaryTrainerRoster({
        catalog: trainers,
        snapshot,
        placementId: placement.id,
        classId: placement.trainerClassId,
        tier: placement.tier,
        zoneBandHigh: SUNSCAR_BAND_HIGH,
      });
      expect(base, placement.id).toMatchObject({
        variant: 'base',
        level: 24,
        roster: { id: `${placement.trainerClassId}/T2/base` },
      });
      const flags = ordinaryTrainerFlags(placement.id);
      const defeated = replaceSaveBody(snapshot, {
        flags: [...snapshot.flags, flags.defeated, flags.rematch],
      });
      expect(
        selectOrdinaryTrainerRoster({
          catalog: trainers,
          snapshot: defeated,
          placementId: placement.id,
          classId: placement.trainerClassId,
          tier: placement.tier,
          zoneBandHigh: SUNSCAR_BAND_HIGH,
        }),
      ).toBeNull();
      const rested = restAtHealingPoint(
        defeated,
        game.progression,
        {
          zoneId: 'sunscar',
          subAreaId: 'oasis-town',
          anchorId: 'oasis-town-healing-door',
        },
        { refreshFlags: [flags.rematch] },
      );
      expect(rested.snapshot.flags).not.toContain(flags.rematch);
      expect(rested.snapshot.flags).toContain(flags.defeated);
      expect(
        selectOrdinaryTrainerRoster({
          catalog: trainers,
          snapshot: rested.snapshot,
          placementId: placement.id,
          classId: placement.trainerClassId,
          tier: placement.tier,
          zoneBandHigh: SUNSCAR_BAND_HIGH,
        }),
        placement.id,
      ).toMatchObject({
        variant: 'rematch',
        level: 26,
        roster: { id: `${placement.trainerClassId}/T2/rematch` },
      });
    }
  });

  it('starts an ordinary Trainer-AI class battle with the accepted levels and item rules', () => {
    const record = trainers.placements[TRAINER_PLACEMENTS[0].id]!;
    expect(record).toBeDefined();
    const snapshot = buildSaveFixture(content);
    const base = selectOrdinaryTrainerRoster({
      catalog: trainers,
      snapshot,
      placementId: record.id,
      classId: record.trainerClassId,
      tier: record.tier,
      zoneBandHigh: SUNSCAR_BAND_HIGH,
    });
    expect(base).not.toBeNull();
    const baseInit = buildClassTrainerBattleInit({
      battleId: 'sunscar-base',
      save: snapshot,
      trainerName: trainers.classes[record.trainerClassId]!.name,
      roster: base!.roster,
      level: base!.level,
      aiTier: 'trainer',
      game,
      content: battleContent,
    });
    expect(baseInit).toMatchObject({
      kind: 'trainer',
      opponent: {
        trainerKind: 'regular',
        trainerName: trainers.classes[record.trainerClassId]!.name,
      },
      ai: { tier: 'trainer' },
    });
    expect(baseInit?.opponent.party.every((member) => member.level === 24)).toBe(true);
    expect(baseInit?.opponent.party.every((member) => member.heldItemId === null)).toBe(true);

    const flags = ordinaryTrainerFlags(record.id);
    const defeated = replaceSaveBody(snapshot, {
      flags: [...snapshot.flags, flags.defeated, flags.rematch],
    });
    const rested = restAtHealingPoint(
      defeated,
      game.progression,
      {
        zoneId: 'sunscar',
        subAreaId: 'oasis-town',
        anchorId: 'oasis-town-healing-door',
      },
      { refreshFlags: [flags.rematch] },
    );
    const rematch = selectOrdinaryTrainerRoster({
      catalog: trainers,
      snapshot: rested.snapshot,
      placementId: record.id,
      classId: record.trainerClassId,
      tier: record.tier,
      zoneBandHigh: SUNSCAR_BAND_HIGH,
    });
    expect(rematch).not.toBeNull();
    const rematchInit = buildClassTrainerBattleInit({
      battleId: 'sunscar-rematch',
      save: rested.snapshot,
      trainerName: trainers.classes[record.trainerClassId]!.name,
      roster: rematch!.roster,
      level: rematch!.level,
      aiTier: 'trainer',
      game,
      content: battleContent,
    });
    expect(rematchInit?.opponent.party.every((member) => member.level === 26)).toBe(true);
    const ace = rematchInit?.opponent.party.at(-1);
    expect(ace?.heldItemId).toBe(rematch!.roster.rows.at(-1)?.heldItemId);
    expect(ace?.heldItemId).not.toBeNull();
    expect(
      rematchInit?.opponent.party
        .slice(0, -1)
        .every((member) => member.heldItemId === null),
    ).toBe(true);
  });
});

describe('Sunscar ticket boundaries', () => {
  it('authors the two side stories and the gym only, with no field task or rival content', async () => {
    const questIds = session.listRecordIds(QUEST_FAMILY_IDS.quests);
    const quests = await Promise.all(
      questIds.map((id) =>
        session.getRecord(QUEST_FAMILY_IDS.quests, id, questSchema),
      ),
    );
    const zoneQuests = quests.filter(
      (quest) => 'zoneId' in quest && quest.zoneId === 'sunscar',
    );
    expect(zoneQuests.map((quest) => quest.id).sort()).toEqual([
      'side.star-roof-chart',
      'side.star-socket',
    ]);
    for (const quest of zoneQuests) {
      expect(quest.kind).toBe('side');
      if (quest.kind === 'side') {
        expect(quest.shape).not.toBe('site-trial');
        expect(quest.miniBoss).toBeUndefined();
      }
    }
    expect(
      (await session.listGyms())
        .filter((gym) => gym.zoneId === 'sunscar')
        .map((gym) => gym.id),
    ).toEqual(['gym-sunscar']);
    expect(
      Object.values(services.fieldTasks).filter(
        (task) => task.zoneId === 'sunscar',
      ),
    ).toEqual([]);
    expect(await session.listRecordIds('trainer-classes')).toHaveLength(12);
    expect(await session.listRivalBattles()).toHaveLength(1);
  });

  it('rejects an above-tier item in the T2 Sunscar shop', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'design/shops.json'), (shops) => {
      const shop = shops.records.find(
        (record: { id: string }) => record.id === 'shop-sunscar',
      );
      shop.stock.push({
        itemId: 'dream-ball',
        buyPrice: 3000,
        sellPrice: 1500,
      });
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'SERVICE-STOCK-TIER',
      expect.stringContaining('design/shops.json.records.shop-sunscar'),
    );
  });
});
