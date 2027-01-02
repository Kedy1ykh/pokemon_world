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

const HARBORLINE_MAPS = [
  'market-port',
  'market-port-shop',
  'market-port-healing',
  'harborlight',
  'academy-library',
  'sewers-works',
] as const;

const LAIRS = ['sea-caves-lair', 'old-cemetery-lair', 'drowned-tier-lair'];
const WAYPOINTS = [
  'market-port-waypoint',
  'harborlight-waypoint',
  'sea-caves-waypoint',
  'old-cemetery-waypoint',
  'drowned-tier-waypoint',
];
const TRAINER_PLACEMENT_IDS = [
  'harborline-duelist-1',
  'harborline-road-carrier-1',
  'harborline-angler-1',
  'harborline-field-naturalist-1',
  'harborline-archive-student-1',
  'harborline-storyteller-1',
  'harborline-tinker-1',
  'harborline-concord-surveyor-1',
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
  return records.filter((record) => record.zoneId === 'harborline');
}

describe('Harborline maps and sites', () => {
  it('authors the four sub-areas and two service interiors with their accepted sites', async () => {
    const expected: Record<string, { subAreaId: string; environment: string; sites: string[] }> = {
      'market-port': {
        subAreaId: 'market-port',
        environment: 'town',
        sites: ['waypoint', 'shop', 'healing-service', 'poi', 'gym'],
      },
      harborlight: {
        subAreaId: 'harborlight',
        environment: 'field',
        sites: ['waypoint', 'lair', 'poi', 'landmark', 'field-healing-point'],
      },
      'academy-library': {
        subAreaId: 'academy-library',
        environment: 'town',
        sites: ['lair', 'waypoint', 'poi', 'route-stone', 'glasshouse-entrance'],
      },
      'sewers-works': {
        subAreaId: 'sewers-works',
        environment: 'town',
        sites: ['lair', 'waypoint', 'poi'],
      },
      'market-port-shop': {
        subAreaId: 'market-port-shop',
        environment: 'interior',
        sites: ['shop'],
      },
      'market-port-healing': {
        subAreaId: 'market-port-healing',
        environment: 'interior',
        sites: ['healing-service'],
      },
    };
    for (const id of HARBORLINE_MAPS) {
      const record = await map(id);
      const { sites, ...facts } = expected[id]!;
      expect(record, id).toMatchObject({
        id,
        zoneId: 'harborline',
        ...facts,
      });
      expect(siteKinds(record), id).toEqual(
        expect.arrayContaining(sites),
      );
    }
    for (const id of HARBORLINE_MAPS) {
      const gyms = (await map(id)).objects
        .filter(
          (object) => object.kind === 'site' && object.siteKind === 'gym',
        )
        .map((object) => object.id);
      expect(gyms, id).toEqual(id === 'market-port' ? ['market-gym'] : []);
    }
  });

  it('places the three lairs, five waypoints, route stone, field heal, and Glasshouse entrance', async () => {
    const maps = await Promise.all(HARBORLINE_MAPS.map((id) => map(id)));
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
      sites.find((site) => site.id === 'old-cemetery-route-stone'),
    ).toMatchObject({
      id: 'old-cemetery-route-stone',
      siteKind: 'route-stone',
      interactionId: 'old-cemetery-route-stone',
    });
    expect(sites.find((site) => site.id === 'glasshouse-entrance')).toMatchObject({
      id: 'glasshouse-entrance',
      siteKind: 'glasshouse-entrance',
      interactionId: 'glasshouse-entrance',
    });
    expect(sites.find((site) => site.id === 'harborlight-field-heal')).toMatchObject({
      id: 'harborlight-field-heal',
      siteKind: 'field-healing-point',
      interactionId: 'harborlight-field-heal',
    });
  });

  it('gates the Sea Caves lair behind Swim/Dive', async () => {
    const harborlight = await map('harborlight');
    const gate = harborlight.objects.find(
      (object) => object.id === 'sea-caves-tide-gate',
    );
    expect(gate).toMatchObject({
      kind: 'prop',
      blocks: false,
      hiddenWhenFlag: 'world.swim-dive.complete',
      interactionId: 'sea-caves-tide-gate',
    });
    expect(
      harborlight.objects.some(
        (object) => object.kind === 'site' && object.id === 'sea-caves-lair',
      ),
    ).toBe(true);
    const gateInteraction = await interaction('sea-caves-tide-gate');
    expect(gateInteraction.handlerId).toBeUndefined();
    expect(gateInteraction).toMatchObject({
      condition: { not: { fieldAbility: 'swim-dive' } },
      target: {
        kind: 'object',
        objectId: 'sea-caves-tide-gate',
        site: { zoneId: 'harborline', subAreaId: 'harborlight' },
      },
    });
    expect(await interaction('sea-caves-lair-gate')).toMatchObject({
      event: 'enter',
      condition: { fieldAbility: 'swim-dive' },
      scriptId: 'sea-caves-lair-script',
      target: {
        kind: 'object',
        objectId: 'sea-caves-lair',
        site: { zoneId: 'harborline', subAreaId: 'harborlight' },
      },
    });
    const access = harborlight.objects.find(
      (object) =>
        object.kind === 'transition' && object.id === 'harborlight-to-sea-caves',
    );
    expect(access).toMatchObject({
      visibleWhenFlag: 'world.swim-dive.complete',
      target: {
        zoneId: 'harborline',
        subAreaId: 'harborlight',
        anchorId: 'harborlight-sea-caves-landing',
      },
    });
    const back = harborlight.objects.find(
      (object) =>
        object.kind === 'transition' &&
        object.id === 'harborlight-from-sea-caves',
    );
    expect(back).toMatchObject({
      visibleWhenFlag: 'world.swim-dive.complete',
      target: {
        zoneId: 'harborline',
        subAreaId: 'harborlight',
        anchorId: 'harborlight-sea-caves-shore',
      },
    });
    expect(
      harborlight.spawns.some(
        (spawn) => spawn.anchorId === 'harborlight-sea-caves-landing',
      ),
    ).toBe(true);
    expect(
      harborlight.spawns.some(
        (spawn) => spawn.anchorId === 'harborlight-sea-caves-shore',
      ),
    ).toBe(true);

    // Without the flag the island has no walkable link from the mainland:
    // the cove water surrounds it and the two tide transitions stay hidden.
    const entry = harborlight.spawns.find(
      (spawn) => spawn.anchorId === 'harborlight-from-market-port',
    )!;
    const seen = new Set([`${entry.tileX},${entry.tileY}`]);
    const queue: Array<[number, number]> = [[entry.tileX, entry.tileY]];
    while (queue.length > 0) {
      const [x, y] = queue.shift()!;
      for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]] as const) {
        const nextX = x + dx;
        const nextY = y + dy;
        const key = `${nextX},${nextY}`;
        if (seen.has(key) || isTileBlocked(harborlight, nextX, nextY)) continue;
        seen.add(key);
        queue.push([nextX, nextY]);
      }
    }
    const lair = harborlight.objects.find(
      (object) => object.kind === 'site' && object.id === 'sea-caves-lair',
    )!;
    expect(seen.has(`${lair.x / 16},${lair.y / 16}`)).toBe(false);
  });

  it('connects Market/Port to Stilt Hamlet in both directions as R6', async () => {
    const market = await map('market-port');
    const stilt = await map('stilt-hamlet');
    const toStilt = market.objects.find(
      (object) =>
        object.kind === 'transition' && object.id === 'market-port-to-stilt-hamlet',
    );
    expect(toStilt).toMatchObject({
      target: {
        zoneId: 'mirewood',
        subAreaId: 'stilt-hamlet',
        anchorId: 'stilt-hamlet-from-market-port',
      },
    });
    const toMarket = stilt.objects.find(
      (object) =>
        object.kind === 'transition' && object.id === 'stilt-hamlet-to-market-port',
    );
    expect(toMarket).toMatchObject({
      target: {
        zoneId: 'harborline',
        subAreaId: 'market-port',
        anchorId: 'market-port-from-stilt-hamlet',
      },
    });
    expect(
      market.spawns.some(
        (spawn) => spawn.anchorId === 'market-port-from-stilt-hamlet',
      ),
    ).toBe(true);
    expect(
      stilt.spawns.some(
        (spawn) => spawn.anchorId === 'stilt-hamlet-from-market-port',
      ),
    ).toBe(true);
    for (const [subArea, anchor] of [
      ['harborlight', 'harborlight-from-market-port'],
      ['academy-library', 'academy-library-from-market-port'],
      ['sewers-works', 'sewers-works-from-market-port'],
    ] as const) {
      expect(
        market.objects.some(
          (object) =>
            object.kind === 'transition' &&
            object.target.zoneId === 'harborline' &&
            object.target.subAreaId === subArea &&
            object.target.anchorId === anchor,
        ),
      ).toBe(true);
      const targetMap = await map(subArea);
      expect(
        targetMap.objects.some(
          (object) =>
            object.kind === 'transition' &&
            object.target.zoneId === 'harborline' &&
            object.target.subAreaId === 'market-port',
        ),
      ).toBe(true);
    }
  });
});

describe('Harborline wild appearances', () => {
  it('authors every appearance at its accepted spawn-node count and resolves all gates', async () => {
    const appearances = (await session.listZoneAppearances()).filter(
      (appearance) => appearance.zoneId === 'harborline',
    );
    expect(appearances).toHaveLength(38);
    expect(appearances.filter((appearance) => appearance.placement === 'primary')).toHaveLength(36);
    expect(appearances.filter((appearance) => appearance.placement === 'secondary')).toHaveLength(2);
    expect(
      appearances.reduce(
        (total, appearance) => total + appearance.activeSpawnRange.max,
        0,
      ),
    ).toBe(209);

    const maps = (
      await Promise.all(
        [...session.listMapIds()].sort().map((id) => session.getMap(id)),
      )
    ).filter((record) => record.zoneId === 'harborline');
    const wildNodes = maps.flatMap((record) =>
      record.spawns
        .filter((spawn) => spawn.role === 'wild')
        .map((spawn) => ({ map: record, spawn })),
    );
    expect(wildNodes).toHaveLength(209);
    const appearanceIds = new Set(appearances.map((appearance) => appearance.id));
    const appearanceById: Record<string, ZoneAppearanceRecord> = {};
    for (const appearance of appearances) appearanceById[appearance.id] = appearance;
    for (const { map: record, spawn } of wildNodes) {
      expect(record.zoneId).toBe('harborline');
      expect(appearanceIds.has(spawn.referenceId!)).toBe(true);
    }
    for (const appearance of appearances) {
      const count = wildNodes.filter(
        ({ spawn }) => spawn.referenceId === appearance.id,
      ).length;
      expect(count, appearance.id).toBe(appearance.activeSpawnRange.max);
    }
    const cave = appearances.find(
      (appearance) => appearance.habitatId === 'cave_water_underground_lake',
    );
    expect(cave, 'cave-water appearance').toBeDefined();
    for (const { map: record, spawn } of wildNodes.filter(
      ({ spawn }) => spawn.referenceId === cave!.id,
    )) {
      expect(record.id).toBe('harborlight');
      expect(spawn.tileX, spawn.id).toBeGreaterThanOrEqual(4);
      expect(spawn.tileX, spawn.id).toBeLessThanOrEqual(10);
      expect(spawn.tileY, spawn.id).toBeGreaterThanOrEqual(4);
      expect(spawn.tileY, spawn.id).toBeLessThanOrEqual(9);
    }

    const entries = await Promise.all(
      [...new Set(appearances.map((appearance) => appearance.entryId))].map((id) =>
        session.getWildEntry(id),
      ),
    );
    const entryById: Record<string, WildEntryRecord> = {};
    for (const entry of entries) entryById[entry.id] = entry;
    const zone = await session.getZone('harborline');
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

describe('Harborline services and waypoints', () => {
  it('binds the T2 Harborline shop, Ball Artisan, healing service, and Harborlight field heal', async () => {
    const shop = services.shops['shop-market-port'];
    expect(shop).toMatchObject({
      id: 'shop-market-port',
      tier: 'T2',
      restock: 'unlimited',
      site: {
        zoneId: 'harborline',
        subAreaId: 'market-port-shop',
        objectId: 'market-port-shopkeeper',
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

    const artisan = services.shops['shop-market-port-ball-artisan'];
    expect(artisan).toMatchObject({
      id: 'shop-market-port-ball-artisan',
      name: 'Harborline Ball Artisan',
      tier: 'T3',
      site: {
        zoneId: 'harborline',
        subAreaId: 'market-port',
        objectId: 'market-port-ball-artisan',
      },
    });
    expect(artisan?.stock.map((entry) => entry.itemId).sort()).toEqual(
      [
        'dream-ball',
        'fast-ball',
        'friend-ball',
        'heavy-ball',
        'level-ball',
        'love-ball',
        'lure-ball',
        'moon-ball',
      ].sort(),
    );
    expect(await interaction('market-port-ball-artisan-shop')).toMatchObject({
      target: {
        kind: 'object',
        objectId: 'market-port-ball-artisan',
        site: { zoneId: 'harborline', subAreaId: 'market-port' },
      },
      event: 'interact',
      handlerId: 'world.shop',
    });
    const market = await map('market-port');
    expect(
      market.objects.find(
        (object) =>
          object.kind === 'site' && object.id === 'market-port-ball-artisan',
      ),
    ).toMatchObject({
      siteKind: 'shop',
      interactionId: 'market-port-ball-artisan-shop',
    });

    expect(await interaction('market-port-shop')).toMatchObject({
      target: { kind: 'npc', castId: 'market-port-shopkeeper' },
      event: 'interact',
      handlerId: 'world.shop',
    });
    expect(await interaction('market-port-healing')).toMatchObject({
      target: { kind: 'npc', castId: 'market-port-healer' },
      event: 'interact',
      handlerId: 'world.heal',
    });
    expect(await interaction('harborlight-field-heal')).toMatchObject({
      target: {
        kind: 'object',
        objectId: 'harborlight-field-heal',
        site: { zoneId: 'harborline', subAreaId: 'harborlight' },
      },
      event: 'enter',
      handlerId: 'world.field-heal',
    });

    const shopHome = await map('market-port-shop');
    expect(
      shopHome.objects.some(
        (object) =>
          object.kind === 'npc' && object.id === 'market-port-shopkeeper',
      ),
    ).toBe(true);
    const healingHome = await map('market-port-healing');
    expect(
      healingHome.objects.some(
        (object) => object.kind === 'npc' && object.id === 'market-port-healer',
      ),
    ).toBe(true);
  });

  it('rejects an above-tier item in the T2 Harborline shop', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'design/shops.json'), (shops) => {
      const shop = shops.records.find(
        (record: { id: string }) => record.id === 'shop-market-port',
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
      expect.stringContaining('design/shops.json.records.shop-market-port'),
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

  it('keys the Old Cemetery route stone and Glasshouse entrance to declared flags', async () => {
    expect(await interaction('old-cemetery-route-stone')).toMatchObject({
      target: {
        kind: 'object',
        objectId: 'old-cemetery-route-stone',
        site: { zoneId: 'harborline', subAreaId: 'academy-library' },
      },
      event: 'enter',
      scriptId: 'old-cemetery-route-stone-script',
      effects: [{ setFlag: 'world.harborline.old-cemetery-route-read' }],
    });
    expect(await interaction('glasshouse-entrance')).toMatchObject({
      target: {
        kind: 'object',
        objectId: 'glasshouse-entrance',
        site: { zoneId: 'harborline', subAreaId: 'academy-library' },
      },
      event: 'enter',
      scriptId: 'glasshouse-entrance-script',
      effects: [{ setFlag: 'world.harborline.glasshouse-entrance-seen' }],
    });
    for (const id of [
      'world.harborline.old-cemetery-route-read',
      'world.harborline.glasshouse-entrance-seen',
    ]) {
      expect(await flag(id)).toMatchObject({ id, owner: 'world', initial: false });
    }
  });
});

describe('Harborline supporting cast', () => {
  it('authors Tilda and Cora at exactly the accepted supporting-state cap', async () => {
    const tilda = await session.getRecord(
      QUEST_FAMILY_IDS.cast,
      'tilda',
      castEntrySchema,
    );
    const cora = await session.getRecord(
      QUEST_FAMILY_IDS.cast,
      'cora',
      castEntrySchema,
    );
    expect(tilda).toMatchObject({
      kind: 'supporting',
      supportingRole: 'zone-local',
      scriptId: 'tilda-talk-script',
    });
    expect(cora).toMatchObject({
      kind: 'supporting',
      supportingRole: 'site-resident',
      scriptId: 'cora-talk-script',
    });

    const tildaScript = await session.getRecord(
      QUEST_FAMILY_IDS.dialogue,
      'tilda-talk-script',
      dialogueScriptSchema,
    );
    const coraScript = await session.getRecord(
      QUEST_FAMILY_IDS.dialogue,
      'cora-talk-script',
      dialogueScriptSchema,
    );
    expect(tildaScript.variants.map((variant) => variant.id).sort()).toEqual([
      'base',
      'mystery',
      'request',
      'world',
    ]);
    expect(coraScript.variants.map((variant) => variant.id).sort()).toEqual([
      'base',
      'changed',
    ]);
    for (const script of [tildaScript, coraScript]) {
      expect(script.variants.at(-1)?.id).toBe('base');
      expect(script.variants.at(-1)?.condition).toBeUndefined();
      for (const variant of script.variants) {
        if (variant.id === 'base') continue;
        expect(variant.condition).toBeDefined();
      }
    }
    const tildaConditions = Object.fromEntries(
      tildaScript.variants
        .filter((variant) => variant.id !== 'base')
        .map((variant) => [variant.id, variant.condition]),
    );
    expect(tildaConditions).toEqual({
      request: {
        questStatus: 'side.harborline-vow-post',
        status: 'active',
      },
      mystery: {
        questStatus: 'side.harborline-low-water-ledger',
        status: 'active',
      },
      world: {
        any: [
          { questStatus: 'side.harborline-vow-post', status: 'complete' },
          { questStatus: 'side.harborline-low-water-ledger', status: 'complete' },
        ],
      },
    });
    expect(
      coraScript.variants.find((variant) => variant.id === 'changed')?.condition,
    ).toEqual({ flag: 'world.harborline.tide-table-restored' });

    for (const id of ['tilda', 'cora']) {
      expect(await interaction(`${id}-talk`)).toMatchObject({
        target: { kind: 'npc', castId: id },
        event: 'interact',
        scriptId: `${id}-talk-script`,
      });
    }
  });
});

describe('Harborline ordinary trainers', () => {
  it('places eight T2 ordinary trainers with class sprites, bindings, and rematch flags', async () => {
    const placements = await placementRecords();
    expect(placements.map((placement) => placement.id).sort()).toEqual(
      [...TRAINER_PLACEMENT_IDS].sort(),
    );
    const maps = await Promise.all(HARBORLINE_MAPS.map((id) => map(id)));
    const objectsByMap = new Map(
      maps.map((record) => [
        `${record.zoneId}/${record.subAreaId}`,
        record.objects,
      ]),
    );
    for (const placement of placements) {
      expect(placement).toMatchObject({
        zoneId: 'harborline',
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
      const objects = objectsByMap.get(
        `harborline/${placement.subAreaId}`,
      );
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
          site: { zoneId: 'harborline', subAreaId: placement.subAreaId },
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
        zoneBandHigh: 18,
      });
      expect(base, placement.id).toMatchObject({
        variant: 'base',
        level: 16,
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
          zoneBandHigh: 18,
        }),
      ).toBeNull();
      const rested = restAtHealingPoint(
        defeated,
        game.progression,
        {
          zoneId: 'harborline',
          subAreaId: 'market-port',
          anchorId: 'market-port-healing-door',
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
          zoneBandHigh: 18,
        }),
        placement.id,
      ).toMatchObject({
        variant: 'rematch',
        level: 18,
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
      zoneBandHigh: 18,
    });
    expect(base).not.toBeNull();
    const baseInit = buildClassTrainerBattleInit({
      battleId: 'harborline-base',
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
    expect(baseInit?.opponent.party.every((member) => member.level === 16)).toBe(true);
    expect(baseInit?.opponent.party.every((member) => member.heldItemId === null)).toBe(true);

    const flags = ordinaryTrainerFlags(record.id);
    const defeated = replaceSaveBody(snapshot, {
      flags: [...snapshot.flags, flags.defeated, flags.rematch],
    });
    const rested = restAtHealingPoint(
      defeated,
      game.progression,
      {
        zoneId: 'harborline',
        subAreaId: 'market-port',
        anchorId: 'market-port-healing-door',
      },
      { refreshFlags: [flags.rematch] },
    );
    const rematch = selectOrdinaryTrainerRoster({
      catalog: trainers,
      snapshot: rested.snapshot,
      placementId: record.id,
      classId: record.trainerClassId,
      tier: record.tier,
      zoneBandHigh: 18,
    });
    expect(rematch).not.toBeNull();
    const rematchInit = buildClassTrainerBattleInit({
      battleId: 'harborline-rematch',
      save: rested.snapshot,
      trainerName: trainers.classes[record.trainerClassId]!.name,
      roster: rematch!.roster,
      level: rematch!.level,
      aiTier: 'trainer',
      game,
      content: battleContent,
    });
    expect(rematchInit?.opponent.party.every((member) => member.level === 18)).toBe(true);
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

describe('Harborline ticket boundaries', () => {
  it("authors only the zone Request, Mystery, Maren gym, and Wren's 2-badge rival at Market Port, with no Site trial or extra trainer class", async () => {
    const questIds = session.listRecordIds(QUEST_FAMILY_IDS.quests);
    const quests = await Promise.all(
      questIds.map((id) =>
        session.getRecord(QUEST_FAMILY_IDS.quests, id, questSchema),
      ),
    );
    const harborlineQuests = quests.filter(
      (quest) => 'zoneId' in quest && quest.zoneId === 'harborline',
    );
    expect(
      harborlineQuests.map((quest) => quest.id).sort(),
    ).toEqual([
      'side.harborline-low-water-ledger',
      'side.harborline-vow-post',
    ]);
    for (const quest of harborlineQuests) {
      if (quest.kind !== 'side') throw new Error('Expected a side quest.');
      expect(quest.shape).not.toBe('site-trial');
      expect(quest.miniBoss).toBeUndefined();
    }
    expect(
      (await session.listGyms())
        .filter((gym) => gym.zoneId === 'harborline')
        .map((gym) => gym.id),
    ).toEqual(['gym-harborline']);
    expect(await session.listRecordIds('trainer-classes')).toHaveLength(12);
    expect(await session.listRivalBattles()).toHaveLength(5);
    expect(
      (await session.listRivalBattles())
        .filter((battle) => battle.zoneId === 'harborline')
        .map((battle) => battle.id),
    ).toEqual(['rival-wren-2']);
  });
});
