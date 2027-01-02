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

const CANOPY_MAPS = [
  'terraced-camp',
  'terraced-camp-shop',
  'terraced-camp-healing',
  'tanglefall',
  'canopy-cave',
  'overgrown-temple',
] as const;

const LAIRS = ['tanglefall-lair', 'canopy-cave-lair', 'overgrown-temple-lair'];
const WAYPOINTS = [
  'terraced-camp-waypoint',
  'tanglefall-waypoint',
  'canopy-cave-waypoint',
  'overgrown-temple-waypoint',
];
const TRAINER_PLACEMENT_IDS = [
  'canopy-campsite-keeper-1',
  'canopy-ridgewalker-1',
  'canopy-angler-1',
  'canopy-field-naturalist-1',
  'canopy-relic-collector-1',
  'canopy-tinker-1',
  'canopy-shrine-pilgrim-1',
  'canopy-storyteller-1',
];
const ROUTE_FLAG = 'world.canopy.overgrown-temple-route-read';
const TRAIL_FLAG = 'world.canopy.tanglefall-trail-read';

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

function siteKinds(mapRecord: Awaited<ReturnType<typeof map>>): string[] {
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
  return records.filter((record) => record.zoneId === 'canopy');
}

describe('Canopy Reach maps and sites', () => {
  it('authors the four sub-areas and two service interiors with their accepted sites', async () => {
    const expected: Record<string, { subAreaId: string; environment: string; sites: string[] }> = {
      'terraced-camp': {
        subAreaId: 'terraced-camp',
        environment: 'town',
        sites: ['waypoint', 'shop', 'healing-service', 'poi'],
      },
      tanglefall: {
        subAreaId: 'tanglefall',
        environment: 'field',
        sites: ['lair', 'waypoint', 'poi', 'field-healing-point'],
      },
      'canopy-cave': {
        subAreaId: 'canopy-cave',
        environment: 'field',
        sites: ['lair', 'waypoint', 'poi'],
      },
      'overgrown-temple': {
        subAreaId: 'overgrown-temple',
        environment: 'field',
        sites: ['lair', 'waypoint', 'poi', 'route-stone'],
      },
      'terraced-camp-shop': {
        subAreaId: 'terraced-camp-shop',
        environment: 'interior',
        sites: ['shop'],
      },
      'terraced-camp-healing': {
        subAreaId: 'terraced-camp-healing',
        environment: 'interior',
        sites: ['healing-service'],
      },
    };
    for (const id of CANOPY_MAPS) {
      const record = await map(id);
      const { sites, ...facts } = expected[id]!;
      expect(record, id).toMatchObject({
        id,
        zoneId: 'canopy',
        ...facts,
      });
      expect(siteKinds(record), id).toEqual(
        expect.arrayContaining(sites),
      );
    }
    for (const id of CANOPY_MAPS) {
      expect(
        (await map(id)).objects.some(
          (object) => object.kind === 'site' && object.siteKind === 'gym',
        ),
        id,
      ).toBe(false);
    }
  });

  it('places the three lairs, four waypoints, route stone, and Tanglefall field heal', async () => {
    const maps = await Promise.all(CANOPY_MAPS.map((id) => map(id)));
    const sites = maps.flatMap((record) =>
      record.objects.flatMap((object) =>
        object.kind === 'site' ? [object] : [],
      ),
    );
    expect(
      sites.filter((site) => site.siteKind === 'lair').map((site) => site.id).sort(),
    ).toEqual([...LAIRS].sort());
    expect(
      sites.filter((site) => site.siteKind === 'waypoint').map((site) => site.id).sort(),
    ).toEqual([...WAYPOINTS].sort());
    expect(
      sites.find((site) => site.id === 'overgrown-temple-route-stone'),
    ).toMatchObject({
      id: 'overgrown-temple-route-stone',
      siteKind: 'route-stone',
      interactionId: 'overgrown-temple-route-stone',
    });
    expect(sites.find((site) => site.id === 'tanglefall-field-heal')).toMatchObject({
      id: 'tanglefall-field-heal',
      siteKind: 'field-healing-point',
      interactionId: 'tanglefall-field-heal',
    });
    expect(await interaction('tanglefall-field-heal')).toMatchObject({
      target: {
        kind: 'object',
        objectId: 'tanglefall-field-heal',
        site: { zoneId: 'canopy', subAreaId: 'tanglefall' },
      },
      event: 'enter',
      handlerId: 'world.field-heal',
    });
  });

  it('links the three wild sub-areas to Terraced Camp and back', async () => {
    const camp = await map('terraced-camp');
    const links = [
      ['tanglefall', 'tanglefall-from-terraced-camp', 'terraced-camp-from-tanglefall'],
      ['canopy-cave', 'canopy-cave-from-terraced-camp', 'terraced-camp-from-canopy-cave'],
      ['overgrown-temple', 'overgrown-temple-from-terraced-camp', 'terraced-camp-from-overgrown-temple'],
    ] as const;
    for (const [subArea, forwardAnchor, backAnchor] of links) {
      expect(
        camp.objects.find(
          (object) =>
            object.kind === 'transition' &&
            object.target.zoneId === 'canopy' &&
            object.target.subAreaId === subArea,
        ),
        subArea,
      ).toMatchObject({
        target: { anchorId: forwardAnchor },
      });
      expect(
        camp.spawns.some((spawn) => spawn.anchorId === backAnchor),
        subArea,
      ).toBe(true);
      const field = await map(subArea);
      expect(
        field.objects.some(
          (object) =>
            object.kind === 'transition' &&
            object.target.zoneId === 'canopy' &&
            object.target.subAreaId === 'terraced-camp' &&
            object.target.anchorId === backAnchor,
        ),
        subArea,
      ).toBe(true);
      expect(
        field.spawns.some((spawn) => spawn.anchorId === forwardAnchor),
        subArea,
      ).toBe(true);
    }
  });

  it('connects Terraced Camp to Harborline Market/Port in both directions as R9', async () => {
    const camp = await map('terraced-camp');
    const market = await map('market-port');
    expect(
      camp.objects.find(
        (object) =>
          object.kind === 'transition' &&
          object.target.zoneId === 'harborline' &&
          object.target.subAreaId === 'market-port',
      ),
    ).toMatchObject({
      target: { anchorId: 'market-port-from-terraced-camp' },
    });
    expect(
      market.objects.find(
        (object) =>
          object.kind === 'transition' &&
          object.target.zoneId === 'canopy' &&
          object.target.subAreaId === 'terraced-camp',
      ),
    ).toMatchObject({
      target: { anchorId: 'terraced-camp-from-market-port' },
    });
    expect(
      camp.spawns.some(
        (spawn) => spawn.anchorId === 'terraced-camp-from-market-port',
      ),
    ).toBe(true);
    expect(
      market.spawns.some(
        (spawn) => spawn.anchorId === 'market-port-from-terraced-camp',
      ),
    ).toBe(true);
  });

  it('keeps every lair, waypoint, shop, healing point, and route stone reachable from its entry', async () => {
    const requiredSites = new Set([
      'lair',
      'waypoint',
      'shop',
      'healing-service',
      'field-healing-point',
      'route-stone',
    ]);
    for (const id of CANOPY_MAPS) {
      const record = await map(id);
      const start = record.spawns.find(
        (spawn) => spawn.role === 'player-start',
      )!;
      const seen = new Set([`${start.tileX},${start.tileY}`]);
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
      for (const site of record.objects) {
        if (site.kind !== 'site' || !requiredSites.has(site.siteKind)) continue;
        expect(
          seen.has(`${site.x / 16},${site.y / 16}`),
          `${id}:${site.id}`,
        ).toBe(true);
      }
    }
  });
});

describe('Canopy Reach wild appearances', () => {
  it('authors every appearance at its accepted spawn-node count and resolves all gates', async () => {
    const appearances = (await session.listZoneAppearances()).filter(
      (appearance) => appearance.zoneId === 'canopy',
    );
    expect(appearances).toHaveLength(99);
    expect(appearances.filter((appearance) => appearance.placement === 'primary')).toHaveLength(33);
    expect(appearances.filter((appearance) => appearance.placement === 'secondary')).toHaveLength(66);
    expect(
      appearances.reduce(
        (total, appearance) => total + appearance.activeSpawnRange.max,
        0,
      ),
    ).toBe(570);

    const maps = (
      await Promise.all(
        [...session.listMapIds()].sort().map((id) => session.getMap(id)),
      )
    ).filter((record) => record.zoneId === 'canopy');
    const wildNodes = maps.flatMap((record) =>
      record.spawns
        .filter((spawn) => spawn.role === 'wild')
        .map((spawn) => ({ map: record, spawn })),
    );
    expect(wildNodes).toHaveLength(570);
    const appearanceIds = new Set(appearances.map((appearance) => appearance.id));
    const appearanceById: Record<string, ZoneAppearanceRecord> = {};
    for (const appearance of appearances) appearanceById[appearance.id] = appearance;
    for (const { map: record, spawn } of wildNodes) {
      expect(record.zoneId).toBe('canopy');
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
    const zone = await session.getZone('canopy');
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

describe('Canopy Reach services and waypoints', () => {
  it('binds the T3 Terraced Camp shop, healing service, and Tanglefall field heal', async () => {
    const shop = services.shops['shop-terraced-camp'];
    expect(shop).toMatchObject({
      id: 'shop-terraced-camp',
      tier: 'T3',
      restock: 'unlimited',
      site: {
        zoneId: 'canopy',
        subAreaId: 'terraced-camp-shop',
        objectId: 'terraced-camp-shopkeeper',
      },
    });
    expect(shop?.stock.length).toBeGreaterThan(500);
    const stockItems = new Set(shop?.stock.map((entry) => entry.itemId));
    expect(stockItems.has('poke-ball')).toBe(true);
    expect(stockItems.has('ultra-ball')).toBe(true);
    expect(stockItems.has('tm-acid-spray')).toBe(true);
    expect(stockItems.has('dream-ball')).toBe(true);
    expect(stockItems.has('ability-capsule')).toBe(false);
    expect(
      shop?.stock.every((entry) => entry.buyPrice > 0 && entry.sellPrice > 0),
    ).toBe(true);

    expect(await interaction('terraced-camp-shop')).toMatchObject({
      target: { kind: 'npc', castId: 'terraced-camp-shopkeeper' },
      event: 'interact',
      handlerId: 'world.shop',
    });
    expect(await interaction('terraced-camp-healing')).toMatchObject({
      target: { kind: 'npc', castId: 'terraced-camp-healer' },
      event: 'interact',
      handlerId: 'world.heal',
    });
    expect(
      (await map('terraced-camp-shop')).objects.some(
        (object) =>
          object.kind === 'npc' && object.id === 'terraced-camp-shopkeeper',
      ),
    ).toBe(true);
    expect(
      (await map('terraced-camp-healing')).objects.some(
        (object) => object.kind === 'npc' && object.id === 'terraced-camp-healer',
      ),
    ).toBe(true);
  });

  it('rejects an above-tier item in the T3 Terraced Camp shop', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'design/shops.json'), (shops) => {
      const shop = shops.records.find(
        (record: { id: string }) => record.id === 'shop-terraced-camp',
      );
      shop.stock.push({
        itemId: 'ability-capsule',
        buyPrice: 10000,
        sellPrice: 5000,
      });
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'SERVICE-STOCK-TIER',
      expect.stringContaining('design/shops.json.records.shop-terraced-camp'),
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

  it('keys the Overgrown Temple route stone and Tanglefall trail marker to declared flags', async () => {
    expect(await interaction('overgrown-temple-route-stone')).toMatchObject({
      target: {
        kind: 'object',
        objectId: 'overgrown-temple-route-stone',
        site: { zoneId: 'canopy', subAreaId: 'overgrown-temple' },
      },
      event: 'enter',
      scriptId: 'overgrown-temple-route-stone-script',
      effects: expect.arrayContaining([
        { discoverQuest: 'side.planters-promise' },
        { setFlag: ROUTE_FLAG },
      ]),
    });
    expect(await interaction('tanglefall-trail-read')).toMatchObject({
      target: {
        kind: 'object',
        objectId: 'tanglefall-trail-marker',
        site: { zoneId: 'canopy', subAreaId: 'tanglefall' },
      },
      event: 'interact',
      scriptId: 'tanglefall-trail-read-script',
      effects: [{ setFlag: TRAIL_FLAG }],
    });
    for (const id of [ROUTE_FLAG, TRAIL_FLAG]) {
      expect(await flag(id)).toMatchObject({ id, owner: 'world', initial: false });
    }
  });
});

describe('Canopy Reach supporting cast', () => {
  it('authors Merrin and Thistle at exactly the accepted supporting-state cap', async () => {
    const merrin = await session.getRecord(
      QUEST_FAMILY_IDS.cast,
      'merrin',
      castEntrySchema,
    );
    const thistle = await session.getRecord(
      QUEST_FAMILY_IDS.cast,
      'thistle',
      castEntrySchema,
    );
    expect(merrin).toMatchObject({
      kind: 'supporting',
      supportingRole: 'zone-local',
      scriptId: 'merrin-talk-script',
    });
    expect(thistle).toMatchObject({
      kind: 'supporting',
      supportingRole: 'site-resident',
      scriptId: 'thistle-talk-script',
    });

    const merrinScript = await session.getRecord(
      QUEST_FAMILY_IDS.dialogue,
      'merrin-talk-script',
      dialogueScriptSchema,
    );
    const thistleScript = await session.getRecord(
      QUEST_FAMILY_IDS.dialogue,
      'thistle-talk-script',
      dialogueScriptSchema,
    );
    expect(merrinScript.variants.map((variant) => variant.id).sort()).toEqual([
      'base',
      'mystery',
      'request',
      'world',
    ]);
    expect(thistleScript.variants.map((variant) => variant.id).sort()).toEqual([
      'base',
      'changed',
    ]);
    for (const script of [merrinScript, thistleScript]) {
      expect(script.variants.at(-1)?.id).toBe('base');
      expect(script.variants.at(-1)?.condition).toBeUndefined();
      for (const variant of script.variants) {
        if (variant.id === 'base') continue;
        expect(variant.condition).toBeDefined();
        const text = JSON.stringify(variant.condition);
        expect(text).not.toContain('badgeAtLeast');
        expect(text).not.toContain('badge');
      }
    }
    const merrinConditions = Object.fromEntries(
      merrinScript.variants
        .filter((variant) => variant.id !== 'base')
        .map((variant) => [variant.id, variant.condition]),
    );
    expect(merrinConditions).toEqual({
      world: {
        all: [
          { questStatus: 'side.mist-trail', status: 'complete' },
          { questStatus: 'side.planters-promise', status: 'complete' },
        ],
      },
      mystery: { questStatus: 'side.planters-promise', status: 'active' },
      request: { questStatus: 'side.mist-trail', status: 'active' },
    });
    expect(
      thistleScript.variants.find((variant) => variant.id === 'changed')?.condition,
    ).toEqual({
      any: [
        {
          all: [
            { questStatus: 'side.mist-trail', status: 'active' },
            { flag: TRAIL_FLAG },
          ],
        },
        { questStatus: 'side.mist-trail', status: 'complete' },
      ],
    });

    for (const id of ['merrin', 'thistle']) {
      expect(await interaction(`${id}-talk`)).toMatchObject({
        target: { kind: 'npc', castId: id },
        event: 'interact',
        scriptId: `${id}-talk-script`,
      });
    }
    for (const id of ['merrin', 'thistle']) {
      expect(
        (await map('terraced-camp')).objects.some(
          (object) => object.kind === 'npc' && object.id === id,
        ),
        id,
      ).toBe(true);
    }
  });
});

describe('Canopy Reach ordinary trainers', () => {
  it('places eight T3 ordinary trainers with class sprites, bindings, and rematch flags', async () => {
    const placements = await placementRecords();
    expect(placements.map((placement) => placement.id).sort()).toEqual(
      [...TRAINER_PLACEMENT_IDS].sort(),
    );
    const maps = await Promise.all(CANOPY_MAPS.map((id) => map(id)));
    const objectsByMap = new Map(
      maps.map((record) => [
        `${record.zoneId}/${record.subAreaId}`,
        record.objects,
      ]),
    );
    for (const placement of placements) {
      expect(placement).toMatchObject({
        zoneId: 'canopy',
        tier: 'T3',
        objectId: placement.id,
      });
      expect(trainers.classes[placement.trainerClassId]).toBeDefined();
      expect(
        trainers.rosters[
          trainerRosterKey(placement.trainerClassId, 'T3', 'base')
        ],
      ).toBeDefined();
      expect(
        trainers.rosters[
          trainerRosterKey(placement.trainerClassId, 'T3', 'rematch')
        ],
      ).toBeDefined();
      const objects = objectsByMap.get(`canopy/${placement.subAreaId}`);
      const npc = objects?.find(
        (object) =>
          object.kind === 'npc' && object.id === placement.objectId,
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
          site: { zoneId: 'canopy', subAreaId: placement.subAreaId },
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
    const placements = await placementRecords();
    const snapshot = buildSaveFixture(content);
    for (const placement of placements) {
      const base = selectOrdinaryTrainerRoster({
        catalog: trainers,
        snapshot,
        placementId: placement.id,
        classId: placement.trainerClassId,
        tier: placement.tier,
        zoneBandHigh: 32,
      });
      expect(base, placement.id).toMatchObject({
        variant: 'base',
        level: 30,
        roster: { id: `${placement.trainerClassId}/T3/base` },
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
          zoneBandHigh: 32,
        }),
      ).toBeNull();
      const rested = restAtHealingPoint(
        defeated,
        game.progression,
        {
          zoneId: 'canopy',
          subAreaId: 'terraced-camp',
          anchorId: 'terraced-camp-healing-door',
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
          zoneBandHigh: 32,
        }),
        placement.id,
      ).toMatchObject({
        variant: 'rematch',
        level: 32,
        roster: { id: `${placement.trainerClassId}/T3/rematch` },
      });
    }
  });

  it('starts a Trainer-AI T3 class battle with the accepted levels and item rules', () => {
    const record = trainers.placements[TRAINER_PLACEMENT_IDS[0]!]!;
    expect(record).toBeDefined();
    const snapshot = buildSaveFixture(content);
    const base = selectOrdinaryTrainerRoster({
      catalog: trainers,
      snapshot,
      placementId: record.id,
      classId: record.trainerClassId,
      tier: record.tier,
      zoneBandHigh: 32,
    });
    expect(base).not.toBeNull();
    const baseInit = buildClassTrainerBattleInit({
      battleId: 'canopy-base',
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
    expect(baseInit?.opponent.party.every((member) => member.level === 30)).toBe(true);
    expect(baseInit?.opponent.party.every((member) => member.heldItemId === null)).toBe(true);

    const flags = ordinaryTrainerFlags(record.id);
    const defeated = replaceSaveBody(snapshot, {
      flags: [...snapshot.flags, flags.defeated, flags.rematch],
    });
    const rested = restAtHealingPoint(
      defeated,
      game.progression,
      {
        zoneId: 'canopy',
        subAreaId: 'terraced-camp',
        anchorId: 'terraced-camp-healing-door',
      },
      { refreshFlags: [flags.rematch] },
    );
    const rematch = selectOrdinaryTrainerRoster({
      catalog: trainers,
      snapshot: rested.snapshot,
      placementId: record.id,
      classId: record.trainerClassId,
      tier: record.tier,
      zoneBandHigh: 32,
    });
    expect(rematch).not.toBeNull();
    const rematchInit = buildClassTrainerBattleInit({
      battleId: 'canopy-rematch',
      save: rested.snapshot,
      trainerName: trainers.classes[record.trainerClassId]!.name,
      roster: rematch!.roster,
      level: rematch!.level,
      aiTier: 'trainer',
      game,
      content: battleContent,
    });
    expect(rematchInit?.opponent.party.every((member) => member.level === 32)).toBe(true);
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

describe('Canopy Reach ticket boundaries', () => {
  it('carries only the accepted Canopy stories, with no gym, field task, zone-local rival battle, or extra trainer class', async () => {
    const questIds = session.listRecordIds(QUEST_FAMILY_IDS.quests);
    const quests = await Promise.all(
      questIds.map((id) =>
        session.getRecord(QUEST_FAMILY_IDS.quests, id, questSchema),
      ),
    );
    expect(
      quests
        .filter((quest) => 'zoneId' in quest && quest.zoneId === 'canopy')
        .map((quest) => quest.id)
        .sort(),
    ).toEqual(['side.mist-trail', 'side.planters-promise']);
    const fieldTasks = await Promise.all(
      session.listRecordIds(FIELD_TASKS_FAMILY_ID).map((id) =>
        session.getRecord(FIELD_TASKS_FAMILY_ID, id, fieldTaskRecordSchema),
      ),
    );
    expect(fieldTasks.filter((task) => task.zoneId === 'canopy')).toEqual([]);
    expect((await session.listGyms()).every((gym) => gym.zoneId !== 'canopy')).toBe(true);
    expect(await session.listRecordIds('trainer-classes')).toHaveLength(12);
    expect(await session.listRivalBattles()).toHaveLength(5);
    expect(
      (await session.listRivalBattles()).filter(
        (battle) => battle.zoneId === 'canopy',
      ),
    ).toEqual([]);
  });
});
