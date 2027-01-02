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
  FIELD_TASKS_FAMILY_ID,
  QUEST_FAMILY_IDS,
  TRAINER_PLACEMENTS_FAMILY_ID,
  castEntrySchema,
  dialogueScriptSchema,
  fieldTaskRecordSchema,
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

const CINDERWORKS_MAPS = [
  'industrial-town',
  'industrial-town-shop',
  'industrial-town-healing',
  'steamheart',
  'spoil-mines',
  'dead-line',
  'kett-gym',
] as const;

const LAIRS = ['works-tunnels-lair', 'spoil-mines-lair', 'dead-line-lair'];
const WAYPOINTS = [
  'industrial-town-waypoint',
  'steamheart-waypoint',
  'works-tunnels-waypoint',
  'spoil-mines-waypoint',
  'dead-line-waypoint',
];
const TRAINER_PLACEMENT_IDS = [
  'cinderworks-tinker-1',
  'cinderworks-road-carrier-1',
  'cinderworks-shrine-pilgrim-1',
  'cinderworks-duelist-1',
  'cinderworks-ridgewalker-1',
  'cinderworks-relic-collector-1',
  'cinderworks-concord-surveyor-1',
  'cinderworks-campsite-keeper-1',
];
const ZONE_FLAGS = [
  'world.cinderworks.works-tunnels-route-read',
  'world.cinderworks.steamheart-inspected',
];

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

async function map(id: string) {
  return session.getMap(id);
}

function siteKinds(mapRecord: RuntimeMapRecord): string[] {
  return mapRecord.objects.flatMap((object) =>
    object.kind === 'site' ? [object.siteKind] : [],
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

function reachableTiles(mapRecord: RuntimeMapRecord): Set<string> {
  const start = mapRecord.spawns.find((spawn) => spawn.role === 'player-start');
  if (start === undefined) return new Set();
  const seen = new Set([`${start.tileX},${start.tileY}`]);
  const queue: Array<[number, number]> = [[start.tileX, start.tileY]];
  while (queue.length > 0) {
    const [x, y] = queue.shift()!;
    for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]] as const) {
      const nextX = x + dx;
      const nextY = y + dy;
      const key = `${nextX},${nextY}`;
      if (seen.has(key) || isTileBlocked(mapRecord, nextX, nextY)) continue;
      seen.add(key);
      queue.push([nextX, nextY]);
    }
  }
  return seen;
}

async function placementRecords(): Promise<TrainerPlacementRecord[]> {
  const ids = [...session.listRecordIds(TRAINER_PLACEMENTS_FAMILY_ID)].sort();
  return Promise.all(
    ids.map((id) =>
      session.getRecord(
        TRAINER_PLACEMENTS_FAMILY_ID,
        id,
        trainerPlacementRecordSchema,
      ),
    ),
  );
}

describe('Cinderworks maps and sites', () => {
  it('authors the four sub-areas, two service interiors, and the gym venue with their accepted sites', async () => {
    const expected: Record<
      string,
      { subAreaId: string; environment: string; sites: string[] }
    > = {
      'industrial-town': {
        subAreaId: 'industrial-town',
        environment: 'town',
        sites: ['waypoint', 'shop', 'healing-service', 'gym', 'poi'],
      },
      steamheart: {
        subAreaId: 'steamheart',
        environment: 'field',
        sites: ['lair', 'waypoint', 'poi', 'route-stone', 'landmark', 'field-healing-point'],
      },
      'spoil-mines': {
        subAreaId: 'spoil-mines',
        environment: 'field',
        sites: ['lair', 'waypoint', 'poi'],
      },
      'dead-line': {
        subAreaId: 'dead-line',
        environment: 'field',
        sites: ['lair', 'waypoint', 'poi'],
      },
      'industrial-town-shop': {
        subAreaId: 'industrial-town-shop',
        environment: 'interior',
        sites: ['shop'],
      },
      'industrial-town-healing': {
        subAreaId: 'industrial-town-healing',
        environment: 'interior',
        sites: ['healing-service'],
      },
      'kett-gym': {
        subAreaId: 'kett-gym',
        environment: 'interior',
        sites: ['gym'],
      },
    };
    for (const id of CINDERWORKS_MAPS) {
      const record = await map(id);
      const { sites, ...facts } = expected[id]!;
      expect(record, id).toMatchObject({
        id,
        zoneId: 'cinderworks',
        ...facts,
      });
      expect(siteKinds(record), id).toEqual(expect.arrayContaining(sites));
    }
    // The story ticket (#185) adds exactly one gym venue to the zone; the
    // other Cinderworks maps carry no gym site.
    const gymMaps = (
      await Promise.all(CINDERWORKS_MAPS.map((id) => map(id)))
    ).filter((record) =>
      record.objects.some(
        (object) => object.kind === 'site' && object.siteKind === 'gym',
      ),
    );
    expect(gymMaps.map((record) => record.id)).toEqual(['industrial-town', 'kett-gym']);
  });

  it('places the three lairs, five waypoints, route stone, landmark, and field heal reachably', async () => {
    const maps = await Promise.all(CINDERWORKS_MAPS.map((id) => map(id)));
    const sites = maps.flatMap((record) =>
      record.objects.flatMap((object) =>
        object.kind === 'site' ? [{ map: record, site: object }] : [],
      ),
    );
    expect(
      sites
        .filter(({ site }) => site.siteKind === 'lair')
        .map(({ site }) => site.id)
        .sort(),
    ).toEqual([...LAIRS].sort());
    expect(
      sites
        .filter(({ site }) => site.siteKind === 'waypoint')
        .map(({ site }) => site.id)
        .sort(),
    ).toEqual([...WAYPOINTS].sort());
    expect(
      sites.find(({ site }) => site.id === 'works-tunnels-route-stone'),
    ).toMatchObject({
      map: { id: 'steamheart' },
      site: {
        id: 'works-tunnels-route-stone',
        siteKind: 'route-stone',
        interactionId: 'works-tunnels-route-stone',
      },
    });
    expect(
      sites.find(({ site }) => site.id === 'steamheart-landmark'),
    ).toMatchObject({
      map: { id: 'steamheart' },
      site: {
        id: 'steamheart-landmark',
        siteKind: 'landmark',
        interactionId: 'steamheart-inspect',
      },
    });
    expect(
      sites.find(({ site }) => site.id === 'steamheart-field-heal'),
    ).toMatchObject({
      map: { id: 'steamheart' },
      site: {
        id: 'steamheart-field-heal',
        siteKind: 'field-healing-point',
        interactionId: 'steamheart-field-heal',
      },
    });

    // Every site in the zone, and every generic wild node, is walkable from
    // the map's player start, so no accepted point sits behind a closed tile.
    for (const record of maps) {
      const reachable = reachableTiles(record);
      for (const object of record.objects) {
        if (object.kind !== 'site') continue;
        const tile = `${Math.floor(object.x / record.tileWidth)},${Math.floor(
          object.y / record.tileHeight,
        )}`;
        expect(reachable.has(tile), `${record.id}/${object.id}`).toBe(true);
      }
      for (const spawn of record.spawns) {
        if (spawn.role !== 'wild') continue;
        expect(
          reachable.has(`${spawn.tileX},${spawn.tileY}`),
          `${record.id}/${spawn.id}`,
        ).toBe(true);
      }
    }
  });

  it('leaves every Cinderworks approach ungated, as accepted for the zone', async () => {
    // Research 10 §9: all three Cinderworks lairs have no field-ability gate.
    const interactionIds = session.listRecordIds(QUEST_FAMILY_IDS.interactions);
    const records = await Promise.all(
      interactionIds.map((id) => interaction(id)),
    );
    const zoneRecords = records.filter((record) => {
      const target = record.target as { site?: { zoneId?: string } };
      return target.site?.zoneId === 'cinderworks';
    });
    expect(zoneRecords.length).toBeGreaterThan(0);
    // The story ticket (#185) adds story-state conditions to the zone's story
    // objects; the accepted Rotom Catalog pickup reads only its one-time
    // pickup flag. Every approach, service, and waypoint interaction stays
    // open.
    const conditionedObjectIds = new Set([
      'dead-line-rail-clip-1',
      'dead-line-rail-clip-2',
      'dead-line-rail-clip-3',
      'dead-line-lab-car-ledger',
      'steamheart-old-gauge',
      'rotom-catalog-pickup',
    ]);
    // Legendary/Mythical trial objects read their own quest's beat when the
    // boss trials run; they are still not approaches, and no interaction in
    // the zone may carry a field-ability gate.
    const isLegendaryTrialCondition = (condition: unknown): boolean =>
      /"questStatus":"(?:legendary|mythical)\./.test(
        JSON.stringify(condition ?? {}),
      );
    for (const record of zoneRecords) {
      if (conditionedObjectIds.has(record.id)) continue;
      if (isLegendaryTrialCondition(record.condition)) {
        expect(
          JSON.stringify(record.condition ?? {}),
          record.id,
        ).not.toContain('fieldAbility');
        continue;
      }
      expect(record.condition, record.id).toBeUndefined();
    }
    for (const id of conditionedObjectIds) {
      // These objects may read their own state, never a field-ability gate.
      expect(JSON.stringify((await interaction(id)).condition ?? {})).not.toContain(
        'fieldAbility',
      );
    }
    for (const id of LAIRS) {
      const lair = (await Promise.all(CINDERWORKS_MAPS.map((mapId) => map(mapId))))
        .flatMap((record) => record.objects)
        .find((object) => object.kind === 'site' && object.id === id);
      expect(lair, id).toMatchObject({ siteKind: 'lair' });
    }
  });

  it('connects Cinderworks to Millrace Run (R3), Bog Sinkhole (R7), Sewers/Works (R8), Hot-Springs Town (R10), and Bone Quarry (R11) in both directions', async () => {
    const cases = [
      {
        fromMap: 'industrial-town',
        fromTransition: 'industrial-town-to-millrace',
        toZone: 'hearthplain',
        toSubArea: 'millrace-run',
        toAnchor: 'millrace-run-from-cinderworks',
        fromAnchor: 'industrial-town-from-millrace',
        reverseMap: 'millrace-run',
        reverseTransition: 'millrace-run-to-cinderworks',
        reverseAnchor: 'industrial-town-from-millrace',
        reverseEntry: 'millrace-run-from-cinderworks',
      },
      {
        fromMap: 'spoil-mines',
        fromTransition: 'spoil-mines-to-bog-sinkhole',
        toZone: 'mirewood',
        toSubArea: 'bog-sinkhole',
        toAnchor: 'bog-sinkhole-from-spoil-mines',
        fromAnchor: 'spoil-mines-from-bog-sinkhole',
        reverseMap: 'bog-sinkhole',
        reverseTransition: 'bog-sinkhole-to-spoil-mines',
        reverseAnchor: 'spoil-mines-from-bog-sinkhole',
        reverseEntry: 'bog-sinkhole-from-spoil-mines',
      },
      {
        fromMap: 'industrial-town',
        fromTransition: 'industrial-town-to-sewers-works',
        toZone: 'harborline',
        toSubArea: 'sewers-works',
        toAnchor: 'sewers-works-from-cinderworks',
        fromAnchor: 'industrial-town-from-sewers-works',
        reverseMap: 'sewers-works',
        reverseTransition: 'sewers-works-to-cinderworks',
        reverseAnchor: 'industrial-town-from-sewers-works',
        reverseEntry: 'sewers-works-from-cinderworks',
      },
      {
        fromMap: 'steamheart',
        fromTransition: 'steamheart-to-hot-springs-town',
        toZone: 'cinder-caldera',
        toSubArea: 'hot-springs-town',
        toAnchor: 'hot-springs-town-from-steamheart',
        fromAnchor: 'steamheart-from-hot-springs-town',
        reverseMap: 'hot-springs-town',
        reverseTransition: 'hot-springs-town-to-steamheart',
        reverseAnchor: 'steamheart-from-hot-springs-town',
        reverseEntry: 'hot-springs-town-from-steamheart',
      },
      {
        fromMap: 'dead-line',
        fromTransition: 'dead-line-to-bone-quarry',
        toZone: 'sunscar',
        toSubArea: 'bone-quarry',
        toAnchor: 'bone-quarry-from-dead-line',
        fromAnchor: 'dead-line-from-bone-quarry',
        reverseMap: 'bone-quarry',
        reverseTransition: 'bone-quarry-to-dead-line',
        reverseAnchor: 'dead-line-from-bone-quarry',
        reverseEntry: 'bone-quarry-from-dead-line',
      },
    ] as const;
    for (const entry of cases) {
      const outboundMap = await map(entry.fromMap);
      const outbound = outboundMap.objects.find(
        (object) =>
          object.kind === 'transition' && object.id === entry.fromTransition,
      );
      expect(outbound, entry.fromTransition).toMatchObject({
        target: {
          zoneId: entry.toZone,
          subAreaId: entry.toSubArea,
          anchorId: entry.toAnchor,
        },
      });
      expect(
        outboundMap.spawns.some(
          (spawn) => spawn.anchorId === entry.fromAnchor,
        ),
        entry.fromAnchor,
      ).toBe(true);

      const reverseMap = await map(entry.reverseMap);
      const reverse = reverseMap.objects.find(
        (object) =>
          object.kind === 'transition' &&
          object.id === entry.reverseTransition,
      );
      expect(reverse, entry.reverseTransition).toMatchObject({
        target: {
          zoneId: 'cinderworks',
          subAreaId: entry.fromMap,
          anchorId: entry.reverseAnchor,
        },
      });
      expect(
        reverseMap.spawns.some((spawn) => spawn.anchorId === entry.reverseEntry),
        entry.reverseEntry,
      ).toBe(true);
    }

    // The zone's only outbound cross-zone links are the accepted routes:
    // R3 Millrace Run, R7 Bog Sinkhole, R8 Sewers/Works, R10 Hot-Springs
    // Town, and R11 Bone Quarry.
    const externalTransitions: unknown[] = [];
    for (const id of CINDERWORKS_MAPS) {
      const record = await map(id);
      for (const object of record.objects) {
        if (object.kind !== 'transition') continue;
        if (object.target.zoneId === 'cinderworks') continue;
        externalTransitions.push({
          map: record.id,
          id: object.id,
          target: object.target,
        });
      }
    }
    externalTransitions.sort((left, right) => {
      const a = left as { map: string; id: string };
      const b = right as { map: string; id: string };
      if (a.map !== b.map) return a.map < b.map ? -1 : 1;
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    });
    expect(externalTransitions).toEqual([
      {
        map: 'dead-line',
        id: 'dead-line-to-bone-quarry',
        target: {
          zoneId: 'sunscar',
          subAreaId: 'bone-quarry',
          anchorId: 'bone-quarry-from-dead-line',
        },
      },
      {
        map: 'industrial-town',
        id: 'industrial-town-to-millrace',
        target: {
          zoneId: 'hearthplain',
          subAreaId: 'millrace-run',
          anchorId: 'millrace-run-from-cinderworks',
        },
      },
      {
        map: 'industrial-town',
        id: 'industrial-town-to-sewers-works',
        target: {
          zoneId: 'harborline',
          subAreaId: 'sewers-works',
          anchorId: 'sewers-works-from-cinderworks',
        },
      },
      {
        map: 'spoil-mines',
        id: 'spoil-mines-to-bog-sinkhole',
        target: {
          zoneId: 'mirewood',
          subAreaId: 'bog-sinkhole',
          anchorId: 'bog-sinkhole-from-spoil-mines',
        },
      },
      {
        map: 'steamheart',
        id: 'steamheart-to-hot-springs-town',
        target: {
          zoneId: 'cinder-caldera',
          subAreaId: 'hot-springs-town',
          anchorId: 'hot-springs-town-from-steamheart',
        },
      },
    ]);
  });

  it('links Industrial Town to its three wild sub-areas and its two service interiors', async () => {
    const town = await map('industrial-town');
    const targets = town.objects
      .filter((object) => object.kind === 'transition')
      .map((object) => object.target);
    for (const [subArea, anchor] of [
      ['steamheart', 'steamheart-from-industrial-town'],
      ['spoil-mines', 'spoil-mines-from-industrial-town'],
      ['dead-line', 'dead-line-from-industrial-town'],
    ] as const) {
      expect(targets).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            zoneId: 'cinderworks',
            subAreaId: subArea,
            anchorId: anchor,
          }),
        ]),
      );
      const target = await map(subArea);
      expect(
        target.objects.some(
          (object) =>
            object.kind === 'transition' &&
            object.target.zoneId === 'cinderworks' &&
            object.target.subAreaId === 'industrial-town',
        ),
        subArea,
      ).toBe(true);
      expect(
        target.spawns.some((spawn) => spawn.anchorId === anchor),
        anchor,
      ).toBe(true);
    }
    expect(targets).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          zoneId: 'cinderworks',
          subAreaId: 'industrial-town-shop',
          anchorId: 'shop-entry',
        }),
        expect.objectContaining({
          zoneId: 'cinderworks',
          subAreaId: 'industrial-town-healing',
          anchorId: 'healing-entry',
        }),
      ]),
    );
    for (const [interior, exit, anchor] of [
      ['industrial-town-shop', 'industrial-town-shop-exit', 'industrial-town-shop-door'],
      ['industrial-town-healing', 'industrial-town-healing-exit', 'industrial-town-healing-door'],
    ] as const) {
      const record = await map(interior);
      expect(
        record.objects.some(
          (object) => object.kind === 'transition' && object.id === exit,
        ),
        exit,
      ).toBe(true);
      expect(
        town.spawns.some((spawn) => spawn.anchorId === anchor),
        anchor,
      ).toBe(true);
    }
  });
});

describe('Cinderworks wild appearances', () => {
  it('authors every appearance at its accepted spawn-node count and resolves all gates', async () => {
    const appearances = (await session.listZoneAppearances()).filter(
      (appearance) => appearance.zoneId === 'cinderworks',
    );
    expect(appearances).toHaveLength(42);
    expect(
      appearances.filter((appearance) => appearance.placement === 'primary'),
    ).toHaveLength(32);
    expect(
      appearances.filter((appearance) => appearance.placement === 'secondary'),
    ).toHaveLength(10);
    expect(
      appearances
        .filter((appearance) => appearance.placement === 'primary')
        .reduce((total, appearance) => total + appearance.activeSpawnRange.max, 0),
    ).toBe(179);
    expect(
      appearances.reduce(
        (total, appearance) => total + appearance.activeSpawnRange.max,
        0,
      ),
    ).toBe(233);
    expect(
      appearances.some((appearance) => appearance.weatherGate === 'steam'),
    ).toBe(true);
    expect(
      appearances.some((appearance) => appearance.weatherGate === 'smog'),
    ).toBe(true);

    const maps = (
      await Promise.all(
        [...session.listMapIds()].sort().map((id) => session.getMap(id)),
      )
    ).filter((record) => record.zoneId === 'cinderworks');
    const wildNodes = maps.flatMap((record) =>
      record.spawns
        .filter((spawn) => spawn.role === 'wild')
        .map((spawn) => ({ map: record, spawn })),
    );
    expect(wildNodes).toHaveLength(233);
    const appearanceIds = new Set(appearances.map((appearance) => appearance.id));
    const appearanceById: Record<string, ZoneAppearanceRecord> = {};
    for (const appearance of appearances) appearanceById[appearance.id] = appearance;
    for (const { map: record, spawn } of wildNodes) {
      expect(record.zoneId).toBe('cinderworks');
      expect(appearanceIds.has(spawn.referenceId!)).toBe(true);
    }
    for (const appearance of appearances) {
      const count = wildNodes.filter(
        ({ spawn }) => spawn.referenceId === appearance.id,
      ).length;
      expect(count, appearance.id).toBe(appearance.activeSpawnRange.max);
    }

    const entries = await Promise.all(
      [...new Set(appearances.map((appearance) => appearance.entryId))].map(
        (id) => session.getWildEntry(id),
      ),
    );
    const entryById: Record<string, WildEntryRecord> = {};
    for (const entry of entries) entryById[entry.id] = entry;
    const zone = await session.getZone('cinderworks');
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

describe('Cinderworks services and waypoints', () => {
  it('binds the T2 Cinderworks shop, healing service, and Steamheart field heal', async () => {
    const shop = services.shops['shop-cinderworks'];
    expect(shop).toMatchObject({
      id: 'shop-cinderworks',
      name: 'Cinderworks Supply',
      tier: 'T2',
      restock: 'unlimited',
      site: {
        zoneId: 'cinderworks',
        subAreaId: 'industrial-town-shop',
        objectId: 'industrial-town-shopkeeper',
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

    expect(await interaction('industrial-town-shop')).toMatchObject({
      target: { kind: 'npc', castId: 'industrial-town-shopkeeper' },
      event: 'interact',
      handlerId: 'world.shop',
    });
    expect(await interaction('industrial-town-healing')).toMatchObject({
      target: { kind: 'npc', castId: 'industrial-town-healer' },
      event: 'interact',
      handlerId: 'world.heal',
    });
    expect(await interaction('steamheart-field-heal')).toMatchObject({
      target: {
        kind: 'object',
        objectId: 'steamheart-field-heal',
        site: { zoneId: 'cinderworks', subAreaId: 'steamheart' },
      },
      event: 'enter',
      handlerId: 'world.field-heal',
    });

    const shopHome = await map('industrial-town-shop');
    expect(
      shopHome.objects.some(
        (object) =>
          object.kind === 'npc' && object.id === 'industrial-town-shopkeeper',
      ),
    ).toBe(true);
    const healingHome = await map('industrial-town-healing');
    expect(
      healingHome.objects.some(
        (object) => object.kind === 'npc' && object.id === 'industrial-town-healer',
      ),
    ).toBe(true);
    expect(
      shopHome.objects.some(
        (object) => object.kind === 'site' && object.siteKind === 'shop',
      ),
    ).toBe(true);
    expect(
      healingHome.objects.some(
        (object) =>
          object.kind === 'site' && object.siteKind === 'healing-service',
      ),
    ).toBe(true);
  });

  it('rejects an above-tier item in the T2 Cinderworks shop', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'design/shops.json'), (shops) => {
      const shop = shops.records.find(
        (record: { id: string }) => record.id === 'shop-cinderworks',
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
      expect.stringContaining('design/shops.json.records.shop-cinderworks'),
    );
  });

  it('discovers all five waypoints with no ability or quest condition', async () => {
    for (const id of WAYPOINTS) {
      const record = await interaction(id);
      expect(record.condition, id).toBeUndefined();
      expect(record.effects, id).toEqual([{ discoverWaypoint: id }]);
      expect(record.scriptId, id).toBe(`${id}-script`);
    }
  });

  it('keys the Works Tunnels route stone and Steamheart inspection to declared flags', async () => {
    expect(await interaction('works-tunnels-route-stone')).toMatchObject({
      target: {
        kind: 'object',
        objectId: 'works-tunnels-route-stone',
        site: { zoneId: 'cinderworks', subAreaId: 'steamheart' },
      },
      event: 'enter',
      scriptId: 'works-tunnels-route-stone-script',
      effects: [{ setFlag: 'world.cinderworks.works-tunnels-route-read' }],
    });
    expect(await interaction('steamheart-inspect')).toMatchObject({
      target: {
        kind: 'object',
        objectId: 'steamheart-landmark',
        site: { zoneId: 'cinderworks', subAreaId: 'steamheart' },
      },
      event: 'enter',
      scriptId: 'steamheart-inspect-script',
      effects: [{ setFlag: 'world.cinderworks.steamheart-inspected' }],
    });
    for (const id of ZONE_FLAGS) {
      expect(await flag(id)).toMatchObject({ id, owner: 'world', initial: false });
    }
  });
});

describe('Cinderworks supporting cast', () => {
  it('authors Hollis and Gorse at exactly the accepted supporting-state cap', async () => {
    const hollis = await session.getRecord(
      QUEST_FAMILY_IDS.cast,
      'hollis',
      castEntrySchema,
    );
    const gorse = await session.getRecord(
      QUEST_FAMILY_IDS.cast,
      'gorse',
      castEntrySchema,
    );
    expect(hollis).toMatchObject({
      kind: 'supporting',
      supportingRole: 'zone-local',
      scriptId: 'hollis-talk-script',
    });
    expect(gorse).toMatchObject({
      kind: 'supporting',
      supportingRole: 'site-resident',
      scriptId: 'gorse-talk-script',
    });

    const hollisScript = await session.getRecord(
      QUEST_FAMILY_IDS.dialogue,
      'hollis-talk-script',
      dialogueScriptSchema,
    );
    const gorseScript = await session.getRecord(
      QUEST_FAMILY_IDS.dialogue,
      'gorse-talk-script',
      dialogueScriptSchema,
    );
    expect(hollisScript.variants.map((variant) => variant.id).sort()).toEqual([
      'base',
      'mystery',
      'request',
      'world',
    ]);
    expect(gorseScript.variants.map((variant) => variant.id).sort()).toEqual([
      'base',
      'changed',
    ]);
    for (const script of [hollisScript, gorseScript]) {
      expect(script.variants.at(-1)?.id).toBe('base');
      expect(script.variants.at(-1)?.condition).toBeUndefined();
      for (const variant of script.variants) {
        if (variant.id === 'base') continue;
        expect(variant.condition).toBeDefined();
        const text = JSON.stringify(variant.condition);
        expect(text).not.toContain('questStatus');
        expect(text).not.toContain('badgeAtLeast');
      }
    }
    const hollisConditions = Object.fromEntries(
      hollisScript.variants
        .filter((variant) => variant.id !== 'base')
        .map((variant) => [variant.id, variant.condition]),
    );
    // The story ticket (#185) re-keys the two zone voices to their stories,
    // keeping the 4/2 state caps. The field flags remain declared world facts.
    expect(hollisConditions).toEqual({
      request: {
        all: [
          { flag: 'world.cinderworks.cold-joint-heard' },
          { not: { flag: 'side.cold-joint.joint-forged' } },
        ],
      },
      mystery: {
        all: [
          { flag: 'world.cinderworks.lab-car-log-read' },
          { not: { flag: 'side.steamheart-second-gauge.gauge-trued' } },
        ],
      },
      world: {
        any: [
          { flag: 'side.cold-joint.joint-forged' },
          { flag: 'side.steamheart-second-gauge.gauge-trued' },
        ],
      },
    });
    expect(
      gorseScript.variants.find((variant) => variant.id === 'changed')?.condition,
    ).toEqual({ flag: 'side.cold-joint.joint-forged' });

    for (const id of ['hollis', 'gorse']) {
      expect(await interaction(`${id}-talk`)).toMatchObject({
        target: { kind: 'npc', castId: id },
        event: 'interact',
        scriptId: `${id}-talk-script`,
      });
    }
  });
});

describe('Cinderworks ordinary trainers', () => {
  it('places eight T2 ordinary trainers with class sprites, bindings, and rematch flags', async () => {
    const placements = (await placementRecords()).filter(
      (placement) => placement.zoneId === 'cinderworks',
    );
    expect(placements.map((placement) => placement.id).sort()).toEqual(
      [...TRAINER_PLACEMENT_IDS].sort(),
    );
    const maps = await Promise.all(CINDERWORKS_MAPS.map((id) => map(id)));
    const objectsByMap = new Map(
      maps.map((record) => [
        `${record.zoneId}/${record.subAreaId}`,
        record.objects,
      ]),
    );
    for (const placement of placements) {
      expect(placement).toMatchObject({
        zoneId: 'cinderworks',
        tier: 'T2',
        objectId: placement.id,
      });
      expect(trainers.classes[placement.trainerClassId]).toBeDefined();
      expect(
        trainers.rosters[
          trainerRosterKey(placement.trainerClassId, 'T2', 'base')
        ],
      ).toBeDefined();
      expect(
        trainers.rosters[
          trainerRosterKey(placement.trainerClassId, 'T2', 'rematch')
        ],
      ).toBeDefined();
      const objects = objectsByMap.get(`cinderworks/${placement.subAreaId}`);
      const npc = objects?.find(
        (object) => object.kind === 'npc' && object.id === placement.objectId,
      );
      expect(npc, placement.id).toMatchObject({
        kind: 'npc',
        id: placement.objectId,
        assetId: trainerClassSpriteId(placement.trainerClassId),
        interactionId: `${placement.id}-battle`,
      });
      expect(await interaction(`${placement.id}-battle`)).toMatchObject({
        event: 'interact',
        handlerId: 'world.trainer',
        target: {
          kind: 'object',
          objectId: placement.objectId,
          site: { zoneId: 'cinderworks', subAreaId: placement.subAreaId },
        },
      });
      expect((await interaction(`${placement.id}-battle`)).condition).toBeUndefined();

      const flags = ordinaryTrainerFlags(placement.id);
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
    const placements = (await placementRecords()).filter(
      (placement) => placement.zoneId === 'cinderworks',
    );
    const snapshot = buildSaveFixture(content);
    for (const placement of placements) {
      const base = selectOrdinaryTrainerRoster({
        catalog: trainers,
        snapshot,
        placementId: placement.id,
        classId: placement.trainerClassId,
        tier: placement.tier,
        zoneBandHigh: 22,
      });
      expect(base, placement.id).toMatchObject({
        variant: 'base',
        level: 20,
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
          zoneBandHigh: 22,
        }),
      ).toBeNull();
      const rested = restAtHealingPoint(
        defeated,
        game.progression,
        {
          zoneId: 'cinderworks',
          subAreaId: 'industrial-town',
          anchorId: 'industrial-town-healing-door',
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
          zoneBandHigh: 22,
        }),
        placement.id,
      ).toMatchObject({
        variant: 'rematch',
        level: 22,
        roster: { id: `${placement.trainerClassId}/T2/rematch` },
      });
    }
  });

  it('starts an ordinary Trainer-AI class battle with the accepted levels and item rules', () => {
    const record = trainers.placements[TRAINER_PLACEMENT_IDS[0]!]!;
    expect(record).toBeDefined();
    const snapshot = buildSaveFixture(content);
    const base = selectOrdinaryTrainerRoster({
      catalog: trainers,
      snapshot,
      placementId: record.id,
      classId: record.trainerClassId,
      tier: record.tier,
      zoneBandHigh: 22,
    });
    expect(base).not.toBeNull();
    const baseInit = buildClassTrainerBattleInit({
      battleId: 'cinderworks-base',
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
    expect(baseInit?.opponent.party.every((member) => member.level === 20)).toBe(true);
    expect(baseInit?.opponent.party.every((member) => member.heldItemId === null)).toBe(true);

    const flags = ordinaryTrainerFlags(record.id);
    const defeated = replaceSaveBody(snapshot, {
      flags: [...snapshot.flags, flags.defeated, flags.rematch],
    });
    const rested = restAtHealingPoint(
      defeated,
      game.progression,
      {
        zoneId: 'cinderworks',
        subAreaId: 'industrial-town',
        anchorId: 'industrial-town-healing-door',
      },
      { refreshFlags: [flags.rematch] },
    );
    const rematch = selectOrdinaryTrainerRoster({
      catalog: trainers,
      snapshot: rested.snapshot,
      placementId: record.id,
      classId: record.trainerClassId,
      tier: record.tier,
      zoneBandHigh: 22,
    });
    expect(rematch).not.toBeNull();
    const rematchInit = buildClassTrainerBattleInit({
      battleId: 'cinderworks-rematch',
      save: rested.snapshot,
      trainerName: trainers.classes[record.trainerClassId]!.name,
      roster: rematch!.roster,
      level: rematch!.level,
      aiTier: 'trainer',
      game,
      content: battleContent,
    });
    expect(rematchInit?.opponent.party.every((member) => member.level === 22)).toBe(true);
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

describe('Cinderworks ticket boundaries', () => {
  it("authors the two side stories and the gym, with no field task or extra trainer class and only Wren's 4-badge rival at Industrial Town", async () => {
    const questIds = session.listRecordIds(QUEST_FAMILY_IDS.quests);
    const quests = await Promise.all(
      questIds.map((id) =>
        session.getRecord(QUEST_FAMILY_IDS.quests, id, questSchema),
      ),
    );
    const zoneQuests = quests.filter(
      (quest) => 'zoneId' in quest && quest.zoneId === 'cinderworks',
    );
    expect(zoneQuests.map((quest) => quest.id).sort()).toEqual([
      'side.cold-joint',
      'side.steamheart-second-gauge',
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
        .filter((gym) => gym.zoneId === 'cinderworks')
        .map((gym) => gym.id),
    ).toEqual(['gym-cinderworks']);
    expect(await session.listRecordIds('trainer-classes')).toHaveLength(12);
    expect(await session.listRivalBattles()).toHaveLength(5);
    expect(
      (await session.listRivalBattles())
        .filter((battle) => battle.zoneId === 'cinderworks')
        .map((battle) => battle.id),
    ).toEqual(['rival-wren-4']);

    const fieldTaskIds = session.listRecordIds(FIELD_TASKS_FAMILY_ID);
    const fieldTasks = await Promise.all(
      fieldTaskIds.map((id) =>
        session.getRecord(FIELD_TASKS_FAMILY_ID, id, fieldTaskRecordSchema),
      ),
    );
    expect(
      fieldTasks.filter((task) => task.zoneId === 'cinderworks'),
    ).toEqual([]);
    expect(fieldTasks).toHaveLength(4);
  });
});
