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

const WAYFARER_MAPS = [
  'dig-camp',
  'dig-camp-shop',
  'dig-camp-healing',
  'written-stair',
  'tombs',
  'lunar-solar-observatory',
] as const;

const LAIRS = ['written-stair-lair', 'tombs-lair', 'lunar-solar-observatory-lair'];
const WAYPOINTS = [
  'dig-camp-waypoint',
  'written-stair-waypoint',
  'tombs-waypoint',
  'lunar-solar-observatory-waypoint',
];
const TRAINER_PLACEMENT_IDS = [
  'wayfarer-concord-surveyor-1',
  'wayfarer-campsite-keeper-1',
  'wayfarer-shrine-pilgrim-1',
  'wayfarer-ridgewalker-1',
  'wayfarer-relic-collector-1',
  'wayfarer-storyteller-1',
  'wayfarer-field-naturalist-1',
  'wayfarer-archive-student-1',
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

function siteKinds(mapRecord: Awaited<ReturnType<typeof map>>): string[] {
  return mapRecord.objects.flatMap((object) =>
    object.kind === 'site' ? [object.siteKind] : [],
  );
}

async function interaction(id: string) {
  return session.getRecord(QUEST_FAMILY_IDS.interactions, id, interactionSchema);
}

async function flag(id: string) {
  return session.getRecord(QUEST_FAMILY_IDS.flags, id, flagDeclarationSchema);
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

describe('Wayfarer Ruins maps and sites', () => {
  it('authors the four sub-areas and two service interiors with their accepted sites', async () => {
    const expected: Record<
      string,
      { subAreaId: string; environment: string; sites: string[] }
    > = {
      'dig-camp': {
        subAreaId: 'dig-camp',
        environment: 'town',
        sites: ['waypoint', 'shop', 'healing-service', 'poi'],
      },
      'written-stair': {
        subAreaId: 'written-stair',
        environment: 'field',
        sites: [
          'waypoint',
          'lair',
          'poi',
          'route-stone',
          'field-healing-point',
          'landmark',
        ],
      },
      tombs: {
        subAreaId: 'tombs',
        environment: 'field',
        sites: ['waypoint', 'lair', 'poi'],
      },
      'lunar-solar-observatory': {
        subAreaId: 'lunar-solar-observatory',
        environment: 'field',
        sites: ['waypoint', 'lair', 'poi'],
      },
      'dig-camp-shop': {
        subAreaId: 'dig-camp-shop',
        environment: 'interior',
        sites: ['shop'],
      },
      'dig-camp-healing': {
        subAreaId: 'dig-camp-healing',
        environment: 'interior',
        sites: ['healing-service'],
      },
    };
    for (const id of WAYFARER_MAPS) {
      const record = await map(id);
      const { sites, ...facts } = expected[id]!;
      expect(record, id).toMatchObject({
        id,
        zoneId: 'wayfarer',
        ...facts,
      });
      expect(siteKinds(record), id).toEqual(expect.arrayContaining(sites));
    }
    for (const id of WAYFARER_MAPS) {
      expect(
        (await map(id)).objects.some(
          (object) => object.kind === 'site' && object.siteKind === 'gym',
        ),
        id,
      ).toBe(false);
    }
  });

  it('places the three lairs, four waypoints, route stone, field heal, and signature landmark', async () => {
    const maps = await Promise.all(WAYFARER_MAPS.map((id) => map(id)));
    const sites = maps.flatMap((record) =>
      record.objects.flatMap((object) =>
        object.kind === 'site' ? [object] : [],
      ),
    );
    expect(
      sites
        .filter((site) => site.siteKind === 'lair')
        .map((site) => site.id)
        .sort(),
    ).toEqual([...LAIRS].sort());
    expect(
      sites
        .filter((site) => site.siteKind === 'waypoint')
        .map((site) => site.id)
        .sort(),
    ).toEqual([...WAYPOINTS].sort());
    expect(sites.find((site) => site.id === 'written-stair-route-stone')).toMatchObject({
      id: 'written-stair-route-stone',
      siteKind: 'route-stone',
      interactionId: 'written-stair-route-stone',
    });
    expect(sites.find((site) => site.id === 'written-stair-field-heal')).toMatchObject({
      id: 'written-stair-field-heal',
      siteKind: 'field-healing-point',
      interactionId: 'written-stair-field-heal',
    });
    expect(sites.find((site) => site.id === 'written-stair-landmark')).toMatchObject({
      id: 'written-stair-landmark',
      siteKind: 'landmark',
    });
  });

  it('keeps every lair reachable with no ability gate', async () => {
    for (const id of LAIRS) {
      const membership = await Promise.all(
        WAYFARER_MAPS.map(async (mapId) => ({
          mapId,
          record: await map(mapId),
        })),
      );
      expect(
        membership.some(({ record }) =>
          record.objects.some(
            (object) => object.kind === 'site' && object.id === id,
          ),
        ),
        id,
      ).toBe(true);
    }
    for (const id of ['written-stair-lair-interact', 'tombs-lair-interact', 'lunar-solar-observatory-lair-interact']) {
      await expect(interaction(id)).rejects.toThrow();
    }
  });

  it('connects Dig Camp to each wild sub-area in both directions', async () => {
    for (const [subArea, anchor] of [
      ['written-stair', 'written-stair-from-dig-camp'],
      ['tombs', 'tombs-from-dig-camp'],
      ['lunar-solar-observatory', 'lunar-solar-observatory-from-dig-camp'],
    ] as const) {
      const targetMap = await map(subArea);
      expect(
        targetMap.objects.some(
          (object) =>
            object.kind === 'transition' &&
            object.target.zoneId === 'wayfarer' &&
            object.target.subAreaId === 'dig-camp',
        ),
        subArea,
      ).toBe(true);
      expect(
        targetMap.spawns.some((spawn) => spawn.anchorId === anchor),
        subArea,
      ).toBe(true);
    }
    const digCamp = await map('dig-camp');
    for (const [subArea, anchor] of [
      ['written-stair', 'written-stair-from-dig-camp'],
      ['tombs', 'tombs-from-dig-camp'],
      ['lunar-solar-observatory', 'lunar-solar-observatory-from-dig-camp'],
    ] as const) {
      expect(
        digCamp.objects.some(
          (object) =>
            object.kind === 'transition' &&
            object.target.zoneId === 'wayfarer' &&
            object.target.subAreaId === subArea &&
            object.target.anchorId === anchor,
        ),
        subArea,
      ).toBe(true);
    }
    const targetMap = await map('tombs');
    expect(
      targetMap.objects.some(
        (object) =>
          object.kind === 'transition' &&
          object.target.zoneId === 'wayfarer' &&
          object.target.subAreaId === 'dig-camp',
      ),
    ).toBe(true);
  });

  it('connects the Written Stair to Glimmerwood Moss Shrines as R5 in both directions', async () => {
    const writtenStair = await map('written-stair');
    const mossShrines = await map('moss-shrines');
    const toMoss = writtenStair.objects.find(
      (object) =>
        object.kind === 'transition' &&
        object.id === 'written-stair-to-moss-shrines',
    );
    expect(toMoss).toMatchObject({
      target: {
        zoneId: 'glimmerwood',
        subAreaId: 'moss-shrines',
        anchorId: 'moss-shrines-from-written-stair',
      },
    });
    const toWayfarer = mossShrines.objects.find(
      (object) =>
        object.kind === 'transition' &&
        object.id === 'moss-shrines-to-written-stair',
    );
    expect(toWayfarer).toMatchObject({
      target: {
        zoneId: 'wayfarer',
        subAreaId: 'written-stair',
        anchorId: 'written-stair-from-moss-shrines',
      },
    });
    expect(
      writtenStair.spawns.some(
        (spawn) => spawn.anchorId === 'written-stair-from-moss-shrines',
      ),
    ).toBe(true);
    expect(
      mossShrines.spawns.some(
        (spawn) => spawn.anchorId === 'moss-shrines-from-written-stair',
      ),
    ).toBe(true);
  });

  it('places every Wayfarer site on a tile reachable from the map player start', async () => {
    for (const id of WAYFARER_MAPS) {
      const record = await map(id);
      const start = record.spawns.find((spawn) => spawn.role === 'player-start');
      expect(start, id).toBeDefined();
      const seen = new Set([`${start!.tileX},${start!.tileY}`]);
      const queue: Array<[number, number]> = [[start!.tileX, start!.tileY]];
      while (queue.length > 0) {
        const [x, y] = queue.shift()!;
        for (const [dx, dy] of [
          [0, -1],
          [0, 1],
          [-1, 0],
          [1, 0],
        ] as const) {
          const nextX = x + dx;
          const nextY = y + dy;
          const key = `${nextX},${nextY}`;
          if (seen.has(key) || isTileBlocked(record, nextX, nextY)) continue;
          seen.add(key);
          queue.push([nextX, nextY]);
        }
      }
      for (const object of record.objects) {
        if (object.kind !== 'site') continue;
        expect(
          seen.has(`${object.x / 16},${object.y / 16}`),
          `${id} site ${object.id}`,
        ).toBe(true);
      }
    }
  });
});

describe('Wayfarer wild appearances', () => {
  it('authors every appearance at its accepted spawn-node count and resolves all gates', async () => {
    const appearances = (await session.listZoneAppearances()).filter(
      (appearance) => appearance.zoneId === 'wayfarer',
    );
    expect(appearances).toHaveLength(46);
    expect(
      appearances.filter((appearance) => appearance.placement === 'primary'),
    ).toHaveLength(35);
    expect(
      appearances.filter((appearance) => appearance.placement === 'secondary'),
    ).toHaveLength(11);
    expect(
      appearances.reduce(
        (total, appearance) => total + appearance.activeSpawnRange.max,
        0,
      ),
    ).toBe(246);

    const maps = (
      await Promise.all(
        [...session.listMapIds()].sort().map((id) => session.getMap(id)),
      )
    ).filter((record) => record.zoneId === 'wayfarer');
    const wildNodes = maps.flatMap((record) =>
      record.spawns
        .filter((spawn) => spawn.role === 'wild')
        .map((spawn) => ({ map: record, spawn })),
    );
    expect(wildNodes).toHaveLength(246);
    const appearanceIds = new Set(appearances.map((appearance) => appearance.id));
    const appearanceById: Record<string, ZoneAppearanceRecord> = {};
    for (const appearance of appearances) {
      appearanceById[appearance.id] = appearance;
      expect(appearance.level, appearance.id).toBeGreaterThanOrEqual(34);
      expect(appearance.level, appearance.id).toBeLessThanOrEqual(44);
      expect(appearance.respawnRule).toBe('sub-area-leave-or-rest');
    }
    for (const { map: record, spawn } of wildNodes) {
      expect(record.zoneId).toBe('wayfarer');
      expect(appearanceIds.has(spawn.referenceId!)).toBe(true);
    }
    for (const appearance of appearances) {
      const count = wildNodes.filter(
        ({ spawn }) => spawn.referenceId === appearance.id,
      ).length;
      expect(count, appearance.id).toBe(appearance.activeSpawnRange.max);
    }
    for (const id of ['dig-camp', 'written-stair', 'tombs', 'lunar-solar-observatory']) {
      expect(
        maps.some(
          (record) =>
            record.id === id &&
            record.spawns.some((spawn) => spawn.role === 'wild'),
        ),
        id,
      ).toBe(true);
    }

    const entries = await Promise.all(
      [...new Set(appearances.map((appearance) => appearance.entryId))].map((id) =>
        session.getWildEntry(id),
      ),
    );
    const entryById: Record<string, WildEntryRecord> = {};
    for (const entry of entries) entryById[entry.id] = entry;
    const zone = await session.getZone('wayfarer');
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

describe('Wayfarer services and waypoints', () => {
  it('binds the T3 dig-camp shop, healing service, and Written Stair field heal', async () => {
    const shop = services.shops['shop-dig-camp'];
    expect(shop).toMatchObject({
      id: 'shop-dig-camp',
      tier: 'T3',
      restock: 'unlimited',
      site: {
        zoneId: 'wayfarer',
        subAreaId: 'dig-camp-shop',
        objectId: 'dig-camp-shopkeeper',
      },
    });
    expect(shop?.stock.length).toBeGreaterThan(500);
    const stockItems = new Set(shop?.stock.map((entry) => entry.itemId));
    expect(stockItems.has('poke-ball')).toBe(true);
    expect(stockItems.has('ultra-ball')).toBe(true);
    expect(stockItems.has('tm-acid-spray')).toBe(true);
    expect(stockItems.has('fast-ball')).toBe(false);
    expect(stockItems.has('dream-ball')).toBe(true);
    expect(stockItems.has('beast-ball')).toBe(false);
    expect(
      shop?.stock.every((entry) => entry.buyPrice > 0 && entry.sellPrice > 0),
    ).toBe(true);

    expect(await interaction('dig-camp-shop')).toMatchObject({
      target: { kind: 'npc', castId: 'dig-camp-shopkeeper' },
      event: 'interact',
      handlerId: 'world.shop',
    });
    expect(await interaction('dig-camp-healing')).toMatchObject({
      target: { kind: 'npc', castId: 'dig-camp-healer' },
      event: 'interact',
      handlerId: 'world.heal',
    });
    expect(await interaction('written-stair-field-heal')).toMatchObject({
      target: {
        kind: 'object',
        objectId: 'written-stair-field-heal',
        site: { zoneId: 'wayfarer', subAreaId: 'written-stair' },
      },
      event: 'enter',
      handlerId: 'world.field-heal',
    });

    const shopHome = await map('dig-camp-shop');
    expect(
      shopHome.objects.some(
        (object) => object.kind === 'npc' && object.id === 'dig-camp-shopkeeper',
      ),
    ).toBe(true);
    const healingHome = await map('dig-camp-healing');
    expect(
      healingHome.objects.some(
        (object) => object.kind === 'npc' && object.id === 'dig-camp-healer',
      ),
    ).toBe(true);
  });

  it('rejects an above-tier item in the T3 Wayfarer shop', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'design/shops.json'), (shops) => {
      const shop = shops.records.find(
        (record: { id: string }) => record.id === 'shop-dig-camp',
      );
      shop.stock.push({
        itemId: 'beast-ball',
        buyPrice: 3000,
        sellPrice: 1500,
      });
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'SERVICE-STOCK-TIER',
      expect.stringContaining('design/shops.json.records.shop-dig-camp'),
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

  it('keys the Written Stair route stone and observatory terrace to declared flags', async () => {
    expect(await interaction('written-stair-route-stone')).toMatchObject({
      target: {
        kind: 'object',
        objectId: 'written-stair-route-stone',
        site: { zoneId: 'wayfarer', subAreaId: 'written-stair' },
      },
      event: 'enter',
      scriptId: 'written-stair-route-stone-script',
      effects: [{ setFlag: 'world.wayfarer.written-stair-script-read' }],
    });
    expect(await interaction('lunar-solar-observatory-dome')).toMatchObject({
      target: {
        kind: 'object',
        objectId: 'lunar-solar-observatory-dome',
        site: { zoneId: 'wayfarer', subAreaId: 'lunar-solar-observatory' },
      },
      event: 'enter',
      scriptId: 'lunar-solar-observatory-dome-script',
      effects: [{ setFlag: 'world.wayfarer.observatory-sky-read' }],
    });
    for (const id of [
      'world.wayfarer.written-stair-script-read',
      'world.wayfarer.observatory-sky-read',
    ]) {
      expect(await flag(id)).toMatchObject({ id, owner: 'world', initial: false });
    }
  });
});

describe('Wayfarer supporting cast', () => {
  it('authors Quill and Osric at exactly the accepted supporting-state cap', async () => {
    const quill = await session.getRecord(
      QUEST_FAMILY_IDS.cast,
      'quill',
      castEntrySchema,
    );
    const osric = await session.getRecord(
      QUEST_FAMILY_IDS.cast,
      'osric',
      castEntrySchema,
    );
    expect(quill).toMatchObject({
      kind: 'supporting',
      supportingRole: 'zone-local',
      scriptId: 'quill-talk-script',
    });
    expect(osric).toMatchObject({
      kind: 'supporting',
      supportingRole: 'site-resident',
      scriptId: 'osric-talk-script',
    });

    const quillScript = await session.getRecord(
      QUEST_FAMILY_IDS.dialogue,
      'quill-talk-script',
      dialogueScriptSchema,
    );
    const osricScript = await session.getRecord(
      QUEST_FAMILY_IDS.dialogue,
      'osric-talk-script',
      dialogueScriptSchema,
    );
    expect(quillScript.variants.map((variant) => variant.id).sort()).toEqual([
      'base',
      'mystery',
      'request',
      'world',
    ]);
    expect(osricScript.variants.map((variant) => variant.id).sort()).toEqual([
      'base',
      'changed',
    ]);
    for (const script of [quillScript, osricScript]) {
      expect(script.variants.at(-1)?.id).toBe('base');
      expect(script.variants.at(-1)?.condition).toBeUndefined();
      for (const variant of script.variants) {
        if (variant.id === 'base') continue;
        expect(variant.condition).toBeDefined();
        const text = JSON.stringify(variant.condition);
        expect(text).not.toContain('badgeAtLeast');
      }
    }
    const quillConditions = Object.fromEntries(
      quillScript.variants
        .filter((variant) => variant.id !== 'base')
        .map((variant) => [variant.id, variant.condition]),
    );
    expect(quillConditions).toEqual({
      request: {
        questStatus: 'side.wayfarer-fair-copy',
        status: 'active',
      },
      mystery: {
        questStatus: 'side.wayfarer-crooked-star',
        status: 'active',
      },
      world: {
        any: [
          {
            questStatus: 'side.wayfarer-fair-copy',
            status: 'complete',
          },
          {
            questStatus: 'side.wayfarer-crooked-star',
            status: 'complete',
          },
        ],
      },
    });
    expect(
      osricScript.variants.find((variant) => variant.id === 'changed')?.condition,
    ).toEqual({
      any: [
        {
          questStatus: 'side.wayfarer-crooked-star',
          status: 'active',
        },
        {
          questStatus: 'side.wayfarer-crooked-star',
          status: 'complete',
        },
      ],
    });

    for (const id of ['quill', 'osric']) {
      expect(await interaction(`${id}-talk`)).toMatchObject({
        target: { kind: 'npc', castId: id },
        event: 'interact',
        scriptId: `${id}-talk-script`,
      });
    }
  });
});

describe('Wayfarer ordinary trainers', () => {
  it('places eight T3 ordinary trainers with class sprites, bindings, and rematch flags', async () => {
    const placements = await placementRecords();
    const wayfarerPlacements = placements.filter(
      (placement) => placement.zoneId === 'wayfarer',
    );
    expect(wayfarerPlacements.map((placement) => placement.id).sort()).toEqual(
      [...TRAINER_PLACEMENT_IDS].sort(),
    );
    const maps = await Promise.all(WAYFARER_MAPS.map((id) => map(id)));
    const objectsByMap = new Map(
      maps.map((record) => [
        `${record.zoneId}/${record.subAreaId}`,
        record.objects,
      ]),
    );
    for (const placement of wayfarerPlacements) {
      expect(placement).toMatchObject({
        zoneId: 'wayfarer',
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
      const objects = objectsByMap.get(`wayfarer/${placement.subAreaId}`);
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
          site: { zoneId: 'wayfarer', subAreaId: placement.subAreaId },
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
      (placement) => placement.zoneId === 'wayfarer',
    );
    const snapshot = buildSaveFixture(content);
    for (const placement of placements) {
      const base = selectOrdinaryTrainerRoster({
        catalog: trainers,
        snapshot,
        placementId: placement.id,
        classId: placement.trainerClassId,
        tier: placement.tier,
        zoneBandHigh: 44,
      });
      expect(base, placement.id).toMatchObject({
        variant: 'base',
        level: 42,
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
          zoneBandHigh: 44,
        }),
      ).toBeNull();
      const rested = restAtHealingPoint(
        defeated,
        game.progression,
        {
          zoneId: 'wayfarer',
          subAreaId: 'dig-camp',
          anchorId: 'dig-camp-healing-door',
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
          zoneBandHigh: 44,
        }),
        placement.id,
      ).toMatchObject({
        variant: 'rematch',
        level: 44,
        roster: { id: `${placement.trainerClassId}/T3/rematch` },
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
      zoneBandHigh: 44,
    });
    expect(base).not.toBeNull();
    const baseInit = buildClassTrainerBattleInit({
      battleId: 'wayfarer-base',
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
    expect(baseInit?.opponent.party.every((member) => member.level === 42)).toBe(true);
    expect(baseInit?.opponent.party.every((member) => member.heldItemId === null)).toBe(true);

    const flags = ordinaryTrainerFlags(record.id);
    const defeated = replaceSaveBody(snapshot, {
      flags: [...snapshot.flags, flags.defeated, flags.rematch],
    });
    const rested = restAtHealingPoint(
      defeated,
      game.progression,
      {
        zoneId: 'wayfarer',
        subAreaId: 'dig-camp',
        anchorId: 'dig-camp-healing-door',
      },
      { refreshFlags: [flags.rematch] },
    );
    const rematch = selectOrdinaryTrainerRoster({
      catalog: trainers,
      snapshot: rested.snapshot,
      placementId: record.id,
      classId: record.trainerClassId,
      tier: record.tier,
      zoneBandHigh: 44,
    });
    expect(rematch).not.toBeNull();
    const rematchInit = buildClassTrainerBattleInit({
      battleId: 'wayfarer-rematch',
      save: rested.snapshot,
      trainerName: trainers.classes[record.trainerClassId]!.name,
      roster: rematch!.roster,
      level: rematch!.level,
      aiTier: 'trainer',
      game,
      content: battleContent,
    });
    expect(rematchInit?.opponent.party.every((member) => member.level === 44)).toBe(true);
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

describe('Wayfarer ticket boundaries', () => {
  it('carries only the accepted Wayfarer stories, no gym, field task, zone-local rival battle, or extra trainer class', async () => {
    const questIds = session.listRecordIds(QUEST_FAMILY_IDS.quests);
    const quests = await Promise.all(
      questIds.map((id) =>
        session.getRecord(QUEST_FAMILY_IDS.quests, id, questSchema),
      ),
    );
    expect(
      quests
        .filter(
          (quest) => 'zoneId' in quest && quest.zoneId === 'wayfarer',
        )
        .map((quest) => quest.id)
        .sort(),
    ).toEqual(['side.wayfarer-crooked-star', 'side.wayfarer-fair-copy']);
    expect(
      (await session.listGyms()).every((gym) => gym.zoneId !== 'wayfarer'),
    ).toBe(true);
    expect(await session.listRecordIds('trainer-classes')).toHaveLength(12);
    expect(await session.listRivalBattles()).toHaveLength(5);
    expect(
      (await session.listRivalBattles()).filter(
        (battle) => battle.zoneId === 'wayfarer',
      ),
    ).toEqual([]);
    expect(await session.listRecordIds('wild-entries')).toHaveLength(487);

    const fieldTaskIds = [...session.listRecordIds(FIELD_TASKS_FAMILY_ID)];
    expect(fieldTaskIds).toHaveLength(4);
    for (const id of fieldTaskIds) {
      const task = await session.getRecord(
        FIELD_TASKS_FAMILY_ID,
        id,
        fieldTaskRecordSchema,
      );
      expect(task.zoneId, id).not.toBe('wayfarer');
    }
  });
});
