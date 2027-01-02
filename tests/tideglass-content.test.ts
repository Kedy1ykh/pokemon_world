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

const TIDEGLASS_MAPS = [
  'fishing-hamlet',
  'fishing-hamlet-healing',
  'fishing-hamlet-shop',
  'island-shrines',
  'storm-wreck',
  'tideglass-deep',
] as const;

const LAIRS = [
  'island-shrines-lair',
  'storm-wreck-lair',
  'tideglass-deep-lair',
];
const WAYPOINTS = [
  'fishing-hamlet-waypoint',
  'island-shrines-waypoint',
  'storm-wreck-waypoint',
  'tideglass-deep-waypoint',
];
const ROUTE_FLAGS = [
  'world.tideglass.route-read',
  'world.tideglass.deep-charted',
  'world.tideglass.storm-wreck-charted',
];
const TRAINER_PLACEMENT_IDS = [
  'tideglass-angler-1',
  'tideglass-campsite-keeper-1',
  'tideglass-duelist-1',
  'tideglass-field-naturalist-1',
  'tideglass-relic-collector-1',
  'tideglass-ridgewalker-1',
  'tideglass-shrine-pilgrim-1',
  'tideglass-storyteller-1',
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

async function map(id: string): Promise<RuntimeMapRecord> {
  return session.getMap(id);
}

function siteKinds(mapRecord: RuntimeMapRecord): string[] {
  return mapRecord.objects.flatMap((object) =>
    object.kind === 'site' ? [object.siteKind] : [],
  );
}

function reachableTiles(
  mapRecord: RuntimeMapRecord,
  anchorId: string,
): Set<string> {
  const start = mapRecord.spawns.find((spawn) => spawn.anchorId === anchorId);
  if (start === undefined) throw new Error(`Missing anchor ${anchorId}.`);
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

function tileOf(object: { x: number; y: number }): string {
  return `${object.x / 16},${object.y / 16}`;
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

describe('Tideglass maps and sites', () => {
  it('authors the four sub-areas and two service interiors with their accepted sites', async () => {
    const expected: Record<
      string,
      { subAreaId: string; environment: string; sites: string[] }
    > = {
      'fishing-hamlet': {
        subAreaId: 'fishing-hamlet',
        environment: 'town',
        sites: ['waypoint', 'shop', 'healing-service', 'poi'],
      },
      'tideglass-deep': {
        subAreaId: 'tideglass-deep',
        environment: 'field',
        sites: ['lair', 'waypoint', 'landmark', 'field-healing-point', 'poi'],
      },
      'island-shrines': {
        subAreaId: 'island-shrines',
        environment: 'field',
        sites: ['lair', 'waypoint', 'route-stone', 'poi'],
      },
      'storm-wreck': {
        subAreaId: 'storm-wreck',
        environment: 'field',
        sites: ['lair', 'waypoint', 'poi'],
      },
      'fishing-hamlet-shop': {
        subAreaId: 'fishing-hamlet-shop',
        environment: 'interior',
        sites: ['shop'],
      },
      'fishing-hamlet-healing': {
        subAreaId: 'fishing-hamlet-healing',
        environment: 'interior',
        sites: ['healing-service'],
      },
    };
    for (const id of TIDEGLASS_MAPS) {
      const record = await map(id);
      const { sites, ...facts } = expected[id]!;
      expect(record, id).toMatchObject({
        id,
        zoneId: 'tideglass',
        ...facts,
      });
      expect(siteKinds(record), id).toEqual(expect.arrayContaining(sites));
      expect(
        record.objects.some(
          (object) => object.kind === 'site' && object.siteKind === 'gym',
        ),
        id,
      ).toBe(false);
    }
  });

  it('places the three lairs, four waypoints, route stone, field heal, and signature landmark', async () => {
    const maps = await Promise.all(TIDEGLASS_MAPS.map((id) => map(id)));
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
    expect(
      sites.find((site) => site.id === 'island-shrines-route-stone'),
    ).toMatchObject({
      id: 'island-shrines-route-stone',
      siteKind: 'route-stone',
      interactionId: 'island-shrines-route-stone',
    });
    expect(
      sites.find((site) => site.id === 'tideglass-deep-landmark'),
    ).toMatchObject({
      id: 'tideglass-deep-landmark',
      siteKind: 'landmark',
      interactionId: 'tideglass-deep-landmark',
    });
    expect(sites.find((site) => site.id === 'reef-island-shelter')).toMatchObject(
      { id: 'reef-island-shelter', siteKind: 'poi' },
    );
    expect(
      sites.find((site) => site.id === 'tideglass-deep-field-heal'),
    ).toMatchObject({
      id: 'tideglass-deep-field-heal',
      siteKind: 'field-healing-point',
      interactionId: 'tideglass-deep-field-heal',
    });
    expect(sites.find((site) => site.id === 'storm-island-overlook')).toMatchObject(
      {
        id: 'storm-island-overlook',
        siteKind: 'poi',
        interactionId: 'storm-island-overlook',
      },
    );
  });

  it('connects the fishing hamlet to the three wild sub-areas, the service interiors, and Harborline', async () => {
    const [fishing, deep, shrines, wreck, market, shop, healing] =
      await Promise.all([
        map('fishing-hamlet'),
        map('tideglass-deep'),
        map('island-shrines'),
        map('storm-wreck'),
        map('market-port'),
        map('fishing-hamlet-shop'),
        map('fishing-hamlet-healing'),
      ]);
    const links = [
      {
        transition: 'fishing-hamlet-to-tideglass-deep',
        subAreaId: 'tideglass-deep',
        anchorId: 'tideglass-deep-from-fishing-hamlet',
        reverse: 'tideglass-deep-to-fishing-hamlet',
        reverseAnchor: 'fishing-hamlet-from-tideglass-deep',
        target: deep,
      },
      {
        transition: 'fishing-hamlet-to-island-shrines',
        subAreaId: 'island-shrines',
        anchorId: 'island-shrines-from-fishing-hamlet',
        reverse: 'island-shrines-to-fishing-hamlet',
        reverseAnchor: 'fishing-hamlet-from-island-shrines',
        target: shrines,
      },
      {
        transition: 'fishing-hamlet-to-storm-wreck',
        subAreaId: 'storm-wreck',
        anchorId: 'storm-wreck-from-fishing-hamlet',
        reverse: 'storm-wreck-to-fishing-hamlet',
        reverseAnchor: 'fishing-hamlet-from-storm-wreck',
        target: wreck,
      },
    ];
    for (const link of links) {
      expect(
        fishing.objects.find(
          (object) =>
            object.kind === 'transition' && object.id === link.transition,
        ),
        link.transition,
      ).toMatchObject({
        target: {
          zoneId: 'tideglass',
          subAreaId: link.subAreaId,
          anchorId: link.anchorId,
        },
      });
      expect(
        link.target.objects.find(
          (object) =>
            object.kind === 'transition' && object.id === link.reverse,
        ),
        link.reverse,
      ).toMatchObject({
        target: {
          zoneId: 'tideglass',
          subAreaId: 'fishing-hamlet',
          anchorId: link.reverseAnchor,
        },
      });
      expect(
        fishing.spawns.some((spawn) => spawn.anchorId === link.reverseAnchor),
        link.reverseAnchor,
      ).toBe(true);
      expect(
        link.target.spawns.some((spawn) => spawn.anchorId === link.anchorId),
        link.anchorId,
      ).toBe(true);
    }

    expect(
      fishing.objects.find(
        (object) =>
          object.kind === 'transition' &&
          object.id === 'fishing-hamlet-to-shop',
      ),
    ).toMatchObject({
      target: {
        zoneId: 'tideglass',
        subAreaId: 'fishing-hamlet-shop',
        anchorId: 'shop-entry',
      },
    });
    expect(
      fishing.objects.find(
        (object) =>
          object.kind === 'transition' &&
          object.id === 'fishing-hamlet-to-healing',
      ),
    ).toMatchObject({
      target: {
        zoneId: 'tideglass',
        subAreaId: 'fishing-hamlet-healing',
        anchorId: 'healing-entry',
      },
    });
    expect(
      shop.objects.find(
        (object) =>
          object.kind === 'transition' &&
          object.id === 'fishing-hamlet-shop-exit',
      ),
    ).toMatchObject({
      target: {
        zoneId: 'tideglass',
        subAreaId: 'fishing-hamlet',
        anchorId: 'fishing-hamlet-shop-door',
      },
    });
    expect(
      healing.objects.find(
        (object) =>
          object.kind === 'transition' &&
          object.id === 'fishing-hamlet-healing-exit',
      ),
    ).toMatchObject({
      target: {
        zoneId: 'tideglass',
        subAreaId: 'fishing-hamlet',
        anchorId: 'fishing-hamlet-healing-door',
      },
    });

    // R22 crosses the open sea between Harborline Market/Port's harbor and
    // the Tideglass fishing hamlet, gated by the zone-wide Swim/Dive ability.
    expect(
      market.objects.find(
        (object) =>
          object.kind === 'transition' &&
          object.id === 'market-port-to-tideglass',
      ),
    ).toMatchObject({
      visibleWhenFlag: 'world.swim-dive.complete',
      target: {
        zoneId: 'tideglass',
        subAreaId: 'fishing-hamlet',
        anchorId: 'fishing-hamlet-from-market-port',
      },
    });
    expect(
      fishing.objects.find(
        (object) =>
          object.kind === 'transition' &&
          object.id === 'fishing-hamlet-to-market-port',
      ),
    ).toMatchObject({
      visibleWhenFlag: 'world.swim-dive.complete',
      target: {
        zoneId: 'harborline',
        subAreaId: 'market-port',
        anchorId: 'market-port-from-fishing-hamlet',
      },
    });
    expect(
      market.spawns.some(
        (spawn) => spawn.anchorId === 'market-port-from-fishing-hamlet',
      ),
    ).toBe(true);
    expect(
      fishing.spawns.some(
        (spawn) => spawn.anchorId === 'fishing-hamlet-from-market-port',
      ),
    ).toBe(true);
    expect(
      market.objects.find(
        (object) => object.id === 'market-port-tideglass-gate',
      ),
    ).toMatchObject({
      kind: 'prop',
      blocks: false,
      hiddenWhenFlag: 'world.swim-dive.complete',
      interactionId: 'market-port-tideglass-gate',
    });
    expect(await interaction('market-port-tideglass-gate')).toMatchObject({
      event: 'interact',
      condition: { not: { fieldAbility: 'swim-dive' } },
      target: {
        kind: 'object',
        objectId: 'market-port-tideglass-gate',
        site: { zoneId: 'harborline', subAreaId: 'market-port' },
      },
    });
  });

  it('gates the Tideglass Deep lair behind the Swim/Dive deep-water Dive gate', async () => {
    const deep = await map('tideglass-deep');
    const gate = deep.objects.find(
      (object) => object.id === 'tideglass-deep-dive-gate',
    );
    expect(gate).toMatchObject({
      kind: 'prop',
      blocks: false,
      hiddenWhenFlag: 'world.swim-dive.complete',
      interactionId: 'tideglass-deep-dive-gate',
    });
    const gateInteraction = await interaction('tideglass-deep-dive-gate');
    expect(gateInteraction.handlerId).toBeUndefined();
    expect(gateInteraction).toMatchObject({
      condition: { not: { fieldAbility: 'swim-dive' } },
      target: {
        kind: 'object',
        objectId: 'tideglass-deep-dive-gate',
        site: { zoneId: 'tideglass', subAreaId: 'tideglass-deep' },
      },
    });
    expect(await interaction('tideglass-deep-lair-gate')).toMatchObject({
      event: 'enter',
      condition: { fieldAbility: 'swim-dive' },
      scriptId: 'tideglass-deep-lair-script',
      target: {
        kind: 'object',
        objectId: 'tideglass-deep-lair',
        site: { zoneId: 'tideglass', subAreaId: 'tideglass-deep' },
      },
    });
    const access = deep.objects.find(
      (object) =>
        object.kind === 'transition' &&
        object.id === 'tideglass-deep-to-blue-hole',
    );
    expect(access).toMatchObject({
      visibleWhenFlag: 'world.swim-dive.complete',
      target: {
        zoneId: 'tideglass',
        subAreaId: 'tideglass-deep',
        anchorId: 'tideglass-deep-blue-hole-landing',
      },
    });
    const back = deep.objects.find(
      (object) =>
        object.kind === 'transition' &&
        object.id === 'tideglass-deep-from-blue-hole',
    );
    expect(back).toMatchObject({
      visibleWhenFlag: 'world.swim-dive.complete',
      target: {
        zoneId: 'tideglass',
        subAreaId: 'tideglass-deep',
        anchorId: 'tideglass-deep-reef-landing',
      },
    });
    expect(
      deep.spawns.some(
        (spawn) => spawn.anchorId === 'tideglass-deep-blue-hole-landing',
      ),
    ).toBe(true);
    expect(
      deep.spawns.some(
        (spawn) => spawn.anchorId === 'tideglass-deep-reef-landing',
      ),
    ).toBe(true);

    // Without the flag the deep-water blue hole has no walkable link from
    // the reef-island approach: the channel separates the two shelves and
    // both Dive transitions stay hidden.
    const seen = reachableTiles(deep, 'tideglass-deep-from-fishing-hamlet');
    const lair = deep.objects.find(
      (object) => object.kind === 'site' && object.id === 'tideglass-deep-lair',
    )!;
    expect(seen.has(tileOf(lair))).toBe(false);
    const landmark = deep.objects.find(
      (object) =>
        object.kind === 'site' && object.id === 'tideglass-deep-landmark',
    )!;
    expect(seen.has(tileOf(landmark))).toBe(false);

    // The accepted field-healing point stays before the Dive gate, at the
    // reef-island shelter.
    const shelter = deep.objects.find(
      (object) => object.kind === 'site' && object.id === 'reef-island-shelter',
    )!;
    expect(seen.has(tileOf(shelter))).toBe(true);
    const heal = deep.objects.find(
      (object) =>
        object.kind === 'site' && object.id === 'tideglass-deep-field-heal',
    )!;
    expect(seen.has(tileOf(heal))).toBe(true);
  });

  it('gates the storm-island overlook behind Glide', async () => {
    const wreck = await map('storm-wreck');
    const gate = wreck.objects.find(
      (object) => object.id === 'storm-island-glide-gate',
    );
    expect(gate).toMatchObject({
      kind: 'prop',
      blocks: false,
      hiddenWhenFlag: 'world.glide.complete',
      interactionId: 'storm-island-glide-gate',
    });
    expect(await interaction('storm-island-glide-gate')).toMatchObject({
      event: 'interact',
      condition: { not: { fieldAbility: 'glide' } },
      target: {
        kind: 'object',
        objectId: 'storm-island-glide-gate',
        site: { zoneId: 'tideglass', subAreaId: 'storm-wreck' },
      },
    });
    expect(
      wreck.objects.find(
        (object) =>
          object.kind === 'transition' &&
          object.id === 'storm-wreck-to-overlook',
      ),
    ).toMatchObject({
      visibleWhenFlag: 'world.glide.complete',
      target: {
        zoneId: 'tideglass',
        subAreaId: 'storm-wreck',
        anchorId: 'storm-wreck-overlook-landing',
      },
    });
    expect(
      wreck.objects.find(
        (object) =>
          object.kind === 'transition' &&
          object.id === 'storm-wreck-from-overlook',
      ),
    ).toMatchObject({
      visibleWhenFlag: 'world.glide.complete',
      target: {
        zoneId: 'tideglass',
        subAreaId: 'storm-wreck',
        anchorId: 'storm-wreck-shore-landing',
      },
    });
    expect(
      wreck.spawns.some(
        (spawn) => spawn.anchorId === 'storm-wreck-overlook-landing',
      ),
    ).toBe(true);
    expect(
      wreck.spawns.some((spawn) => spawn.anchorId === 'storm-wreck-shore-landing'),
    ).toBe(true);
    const seen = reachableTiles(wreck, 'storm-wreck-from-fishing-hamlet');
    const overlook = wreck.objects.find(
      (object) =>
        object.kind === 'site' && object.id === 'storm-island-overlook',
    )!;
    expect(seen.has(tileOf(overlook))).toBe(false);
    const wreckSite = wreck.objects.find(
      (object) => object.kind === 'site' && object.id === 'storm-wreck-lair',
    )!;
    expect(seen.has(tileOf(wreckSite))).toBe(true);
  });
});

describe('Tideglass wild appearances', () => {
  it('authors every appearance at its accepted spawn-node count and resolves all gates', async () => {
    const appearances = (await session.listZoneAppearances()).filter(
      (appearance) => appearance.zoneId === 'tideglass',
    );
    expect(appearances).toHaveLength(72);
    expect(
      appearances.filter((appearance) => appearance.placement === 'primary'),
    ).toHaveLength(37);
    expect(
      appearances.filter((appearance) => appearance.placement === 'secondary'),
    ).toHaveLength(35);
    expect(
      appearances.reduce(
        (total, appearance) => total + appearance.activeSpawnRange.max,
        0,
      ),
    ).toBe(370);

    const maps = (
      await Promise.all(
        [...session.listMapIds()].sort().map((id) => session.getMap(id)),
      )
    ).filter((record) => record.zoneId === 'tideglass');
    const wildNodes = maps.flatMap((record) =>
      record.spawns
        .filter((spawn) => spawn.role === 'wild')
        .map((spawn) => ({ map: record, spawn })),
    );
    expect(wildNodes).toHaveLength(370);
    const appearanceIds = new Set(
      appearances.map((appearance) => appearance.id),
    );
    const appearanceById: Record<string, ZoneAppearanceRecord> = {};
    for (const appearance of appearances) {
      appearanceById[appearance.id] = appearance;
    }
    for (const { map: record, spawn } of wildNodes) {
      expect(record.zoneId).toBe('tideglass');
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
    const zone = await session.getZone('tideglass');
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

describe('Tideglass services and waypoints', () => {
  it('binds the T3 Tideglass shop, healing service, and Deep field heal', async () => {
    const shop = services.shops['shop-fishing-hamlet'];
    expect(shop).toMatchObject({
      id: 'shop-fishing-hamlet',
      tier: 'T3',
      restock: 'unlimited',
      site: {
        zoneId: 'tideglass',
        subAreaId: 'fishing-hamlet-shop',
        objectId: 'fishing-hamlet-shopkeeper',
      },
    });
    expect(shop?.stock.length).toBeGreaterThan(500);
    const stockItems = new Set(shop?.stock.map((entry) => entry.itemId));
    expect(stockItems.has('poke-ball')).toBe(true);
    expect(stockItems.has('ultra-ball')).toBe(true);
    expect(stockItems.has('dream-ball')).toBe(true);
    expect(stockItems.has('linking-cord')).toBe(true);
    expect(stockItems.has('tm-acid-spray')).toBe(true);
    expect(stockItems.has('fast-ball')).toBe(false);
    expect(stockItems.has('beast-ball')).toBe(false);
    expect(stockItems.has('ability-shield')).toBe(false);
    expect(
      shop?.stock.every((entry) => entry.buyPrice > 0 && entry.sellPrice > 0),
    ).toBe(true);

    expect(await interaction('fishing-hamlet-shop')).toMatchObject({
      target: { kind: 'npc', castId: 'fishing-hamlet-shopkeeper' },
      event: 'interact',
      handlerId: 'world.shop',
    });
    expect(await interaction('fishing-hamlet-healing')).toMatchObject({
      target: { kind: 'npc', castId: 'fishing-hamlet-healer' },
      event: 'interact',
      handlerId: 'world.heal',
    });
    expect(await interaction('tideglass-deep-field-heal')).toMatchObject({
      target: {
        kind: 'object',
        objectId: 'tideglass-deep-field-heal',
        site: { zoneId: 'tideglass', subAreaId: 'tideglass-deep' },
      },
      event: 'enter',
      handlerId: 'world.field-heal',
    });

    const shopHome = await map('fishing-hamlet-shop');
    expect(
      shopHome.objects.some(
        (object) =>
          object.kind === 'npc' && object.id === 'fishing-hamlet-shopkeeper',
      ),
    ).toBe(true);
    const healingHome = await map('fishing-hamlet-healing');
    expect(
      healingHome.objects.some(
        (object) =>
          object.kind === 'npc' && object.id === 'fishing-hamlet-healer',
      ),
    ).toBe(true);
  });

  it('rejects an above-tier item in the T3 Tideglass shop', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'design/shops.json'), (shops) => {
      const shop = shops.records.find(
        (record: { id: string }) => record.id === 'shop-fishing-hamlet',
      );
      shop.stock.push({
        itemId: 'beast-ball',
        buyPrice: 5000,
        sellPrice: 2500,
      });
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'SERVICE-STOCK-TIER',
      expect.stringContaining('design/shops.json.records.shop-fishing-hamlet'),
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

  it('keys the Island Shrines route stone, Deep landmark, and storm-island overlook to declared flags', async () => {
    expect(await interaction('island-shrines-route-stone')).toMatchObject({
      target: {
        kind: 'object',
        objectId: 'island-shrines-route-stone',
        site: { zoneId: 'tideglass', subAreaId: 'island-shrines' },
      },
      event: 'enter',
      scriptId: 'island-shrines-route-stone-script',
      effects: [{ setFlag: 'world.tideglass.route-read' }],
    });
    expect(await interaction('tideglass-deep-landmark')).toMatchObject({
      target: {
        kind: 'object',
        objectId: 'tideglass-deep-landmark',
        site: { zoneId: 'tideglass', subAreaId: 'tideglass-deep' },
      },
      event: 'enter',
      scriptId: 'tideglass-deep-landmark-script',
      effects: [{ setFlag: 'world.tideglass.deep-charted' }],
    });
    expect(await interaction('storm-island-overlook')).toMatchObject({
      target: {
        kind: 'object',
        objectId: 'storm-island-overlook',
        site: { zoneId: 'tideglass', subAreaId: 'storm-wreck' },
      },
      event: 'enter',
      scriptId: 'storm-island-overlook-script',
      effects: [{ setFlag: 'world.tideglass.storm-wreck-charted' }],
    });
    for (const id of ROUTE_FLAGS) {
      expect(await flag(id)).toMatchObject({
        id,
        owner: 'world',
        initial: false,
      });
    }
  });
});

describe('Tideglass supporting cast', () => {
  it('authors Isla and Heron at exactly the accepted supporting-state cap', async () => {
    const isla = await session.getRecord(
      QUEST_FAMILY_IDS.cast,
      'isla',
      castEntrySchema,
    );
    const heron = await session.getRecord(
      QUEST_FAMILY_IDS.cast,
      'heron',
      castEntrySchema,
    );
    expect(isla).toMatchObject({
      id: 'isla',
      name: 'Isla',
      kind: 'supporting',
      supportingRole: 'zone-local',
      scriptId: 'isla-talk-script',
    });
    expect(heron).toMatchObject({
      id: 'heron',
      name: 'Heron',
      kind: 'supporting',
      supportingRole: 'site-resident',
      scriptId: 'heron-talk-script',
    });

    const islaScript = await session.getRecord(
      QUEST_FAMILY_IDS.dialogue,
      'isla-talk-script',
      dialogueScriptSchema,
    );
    const heronScript = await session.getRecord(
      QUEST_FAMILY_IDS.dialogue,
      'heron-talk-script',
      dialogueScriptSchema,
    );
    expect(islaScript.variants.map((variant) => variant.id).sort()).toEqual([
      'base',
      'mystery',
      'request',
      'world',
    ]);
    expect(heronScript.variants.map((variant) => variant.id).sort()).toEqual([
      'base',
      'changed',
    ]);
    for (const script of [islaScript, heronScript]) {
      expect(script.variants.at(-1)?.id).toBe('base');
      expect(script.variants.at(-1)?.condition).toBeUndefined();
      for (const variant of script.variants) {
        if (variant.id === 'base') continue;
        expect(variant.condition).toBeDefined();
      }
    }
    const islaConditions = Object.fromEntries(
      islaScript.variants
        .filter((variant) => variant.id !== 'base')
        .map((variant) => [variant.id, variant.condition]),
    );
    expect(islaConditions).toEqual({
      request: {
        questStatus: 'side.ebb-tide-offerings',
        status: 'active',
      },
      mystery: {
        questStatus: 'side.storm-watch-lantern',
        status: 'active',
      },
      world: {
        any: [
          {
            questStatus: 'side.ebb-tide-offerings',
            status: 'complete',
          },
          {
            questStatus: 'side.storm-watch-lantern',
            status: 'complete',
          },
        ],
      },
    });
    expect(
      heronScript.variants.find((variant) => variant.id === 'changed')
        ?.condition,
    ).toEqual({
      any: [
        {
          questStatus: 'side.storm-watch-lantern',
          status: 'active',
        },
        {
          questStatus: 'side.storm-watch-lantern',
          status: 'complete',
        },
      ],
    });

    for (const id of ['isla', 'heron']) {
      expect(await interaction(`${id}-talk`)).toMatchObject({
        target: { kind: 'npc', castId: id },
        event: 'interact',
        scriptId: `${id}-talk-script`,
      });
    }
    const fishing = await map('fishing-hamlet');
    for (const id of ['isla', 'heron']) {
      expect(
        fishing.objects.some(
          (object) => object.kind === 'npc' && object.id === id,
        ),
        id,
      ).toBe(true);
    }
  });
});

describe('Tideglass ordinary trainers', () => {
  it('places eight T3 ordinary trainers with class sprites, bindings, and rematch flags', async () => {
    const placements = (await placementRecords()).filter(
      (placement) => placement.zoneId === 'tideglass',
    );
    expect(placements).toHaveLength(TRAINER_PLACEMENT_IDS.length);
    expect(placements.map((placement) => placement.id).sort()).toEqual([
      ...TRAINER_PLACEMENT_IDS,
    ]);
    const maps = await Promise.all(TIDEGLASS_MAPS.map((id) => map(id)));
    const objectsByMap = new Map(
      maps.map((record) => [
        `${record.zoneId}/${record.subAreaId}`,
        record.objects,
      ]),
    );
    for (const placement of placements) {
      expect(placement).toMatchObject({
        zoneId: 'tideglass',
        tier: 'T3',
        objectId: placement.id,
      });
      expect(placement.subAreaId).not.toBe('fishing-hamlet-shop');
      expect(placement.subAreaId).not.toBe('fishing-hamlet-healing');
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
      const objects = objectsByMap.get(
        `tideglass/${placement.subAreaId}`,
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
          site: { zoneId: 'tideglass', subAreaId: placement.subAreaId },
        },
      });
      expect(
        (await interaction(`${placement.id}-battle`)).condition,
      ).toBeUndefined();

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
      (placement) => placement.zoneId === 'tideglass',
    );
    const snapshot = buildSaveFixture(content);
    for (const placement of placements) {
      const base = selectOrdinaryTrainerRoster({
        catalog: trainers,
        snapshot,
        placementId: placement.id,
        classId: placement.trainerClassId,
        tier: placement.tier,
        zoneBandHigh: 46,
      });
      expect(base, placement.id).toMatchObject({
        variant: 'base',
        level: 44,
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
          zoneBandHigh: 46,
        }),
      ).toBeNull();
      const rested = restAtHealingPoint(
        defeated,
        game.progression,
        {
          zoneId: 'tideglass',
          subAreaId: 'fishing-hamlet',
          anchorId: 'fishing-hamlet-healing-door',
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
          zoneBandHigh: 46,
        }),
        placement.id,
      ).toMatchObject({
        variant: 'rematch',
        level: 46,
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
      zoneBandHigh: 46,
    });
    expect(base).not.toBeNull();
    const baseInit = buildClassTrainerBattleInit({
      battleId: 'tideglass-base',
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
    expect(baseInit?.opponent.party.every((member) => member.level === 44)).toBe(
      true,
    );
    expect(
      baseInit?.opponent.party.every((member) => member.heldItemId === null),
    ).toBe(true);

    const flags = ordinaryTrainerFlags(record.id);
    const defeated = replaceSaveBody(snapshot, {
      flags: [...snapshot.flags, flags.defeated, flags.rematch],
    });
    const rested = restAtHealingPoint(
      defeated,
      game.progression,
      {
        zoneId: 'tideglass',
        subAreaId: 'fishing-hamlet',
        anchorId: 'fishing-hamlet-healing-door',
      },
      { refreshFlags: [flags.rematch] },
    );
    const rematch = selectOrdinaryTrainerRoster({
      catalog: trainers,
      snapshot: rested.snapshot,
      placementId: record.id,
      classId: record.trainerClassId,
      tier: record.tier,
      zoneBandHigh: 46,
    });
    expect(rematch).not.toBeNull();
    const rematchInit = buildClassTrainerBattleInit({
      battleId: 'tideglass-rematch',
      save: rested.snapshot,
      trainerName: trainers.classes[record.trainerClassId]!.name,
      roster: rematch!.roster,
      level: rematch!.level,
      aiTier: 'trainer',
      game,
      content: battleContent,
    });
    expect(
      rematchInit?.opponent.party.every((member) => member.level === 46),
    ).toBe(true);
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

describe('Tideglass ticket boundaries', () => {
  it('authors only the zone Request and Mystery, with no gym, field task, zone-local rival battle, or extra trainer class', async () => {
    const questIds = session.listRecordIds(QUEST_FAMILY_IDS.quests);
    const quests = await Promise.all(
      questIds.map((id) =>
        session.getRecord(QUEST_FAMILY_IDS.quests, id, questSchema),
      ),
    );
    expect(
      quests
        .filter(
          (quest) => 'zoneId' in quest && quest.zoneId === 'tideglass',
        )
        .map((quest) => quest.id)
        .sort(),
    ).toEqual(['side.ebb-tide-offerings', 'side.storm-watch-lantern']);
    expect(
      (await session.listGyms()).every((gym) => gym.zoneId !== 'tideglass'),
    ).toBe(true);
    const fieldTaskIds = session.listRecordIds('field-tasks');
    const fieldTasks = await Promise.all(
      fieldTaskIds.map((id) =>
        session.getRecord('field-tasks', id, fieldTaskRecordSchema),
      ),
    );
    expect(
      fieldTasks.filter((task) => task.zoneId === 'tideglass'),
    ).toEqual([]);
    expect(await session.listRecordIds('trainer-classes')).toHaveLength(12);
    expect(await session.listRivalBattles()).toHaveLength(5);
    expect(
      (await session.listRivalBattles()).filter(
        (battle) => battle.zoneId === 'tideglass',
      ),
    ).toEqual([]);
  });
});
