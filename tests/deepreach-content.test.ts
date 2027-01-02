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
import { cleanupTempDirs } from './support/content-fixtures';
import { buildSaveFixture } from './support/save-fixture';
import {
  loadProductionSaveContent,
  type ProductionSaveContent,
} from './support/save-content';

const DEEPREACH_MAPS = [
  'entrance-post',
  'underthroat',
  'crystal-gallery',
  'underground-lake',
  'sealed-ruin',
  'entrance-post-shop',
  'entrance-post-healing',
] as const;

const LAIRS = ['underthroat-lair', 'crystal-gallery-lair', 'underground-lake-lair'];
const WAYPOINTS = [
  'deepreach-entrance-post-waypoint',
  'underthroat-waypoint',
  'crystal-gallery-waypoint',
  'underground-lake-waypoint',
  'sealed-ruin-waypoint',
  'seam-entrance-waypoint',
];
const TRAINER_PLACEMENT_IDS = [
  'deepreach-ridgewalker-1',
  'deepreach-storyteller-1',
  'deepreach-tinker-1',
  'deepreach-field-naturalist-1',
  'deepreach-relic-collector-1',
  'deepreach-angler-1',
  'deepreach-duelist-1',
  'deepreach-shrine-pilgrim-1',
];
const SHOP_ID = 'shop-deepreach-entrance-post';
const HABITAT_MAPS = {
  town_city_port_market: 'entrance-post',
  underground_deep: 'underthroat',
  cave_cavern_crystal_magnetic: 'crystal-gallery',
  cave_water_underground_lake: 'underground-lake',
  ruins_ancient_sites: 'sealed-ruin',
} as const;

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
  return records.filter((record) => record.zoneId === 'deepreach');
}

function reachableTiles(record: RuntimeMapRecord, anchorId: string): Set<string> {
  const entry = record.spawns.find((spawn) => spawn.anchorId === anchorId);
  if (entry === undefined) throw new Error(`Missing spawn anchor ${anchorId}`);
  const seen = new Set([`${entry.tileX},${entry.tileY}`]);
  const queue: Array<[number, number]> = [[entry.tileX, entry.tileY]];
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

function siteTile(record: RuntimeMapRecord, siteId: string): string {
  const site = record.objects.find(
    (object) => object.kind === 'site' && object.id === siteId,
  );
  if (site === undefined) throw new Error(`Missing site ${siteId}`);
  return `${site.x / 16},${site.y / 16}`;
}

describe('Deepreach maps and sites', () => {
  it('authors the five sub-areas and two service interiors with their accepted sites', async () => {
    const expected: Record<
      string,
      { subAreaId: string; environment: string; sites: string[] }
    > = {
      'entrance-post': {
        subAreaId: 'entrance-post',
        environment: 'town',
        sites: ['waypoint', 'shop', 'healing-service', 'poi'],
      },
      underthroat: {
        subAreaId: 'underthroat',
        environment: 'field',
        sites: ['waypoint', 'lair', 'poi', 'landmark', 'field-healing-point'],
      },
      'crystal-gallery': {
        subAreaId: 'crystal-gallery',
        environment: 'field',
        sites: ['waypoint', 'lair', 'poi'],
      },
      'underground-lake': {
        subAreaId: 'underground-lake',
        environment: 'field',
        sites: ['waypoint', 'lair', 'poi'],
      },
      'sealed-ruin': {
        subAreaId: 'sealed-ruin',
        environment: 'field',
        sites: ['waypoint', 'poi', 'route-stone'],
      },
      'entrance-post-shop': {
        subAreaId: 'entrance-post-shop',
        environment: 'interior',
        sites: ['shop'],
      },
      'entrance-post-healing': {
        subAreaId: 'entrance-post-healing',
        environment: 'interior',
        sites: ['healing-service'],
      },
    };
    for (const id of DEEPREACH_MAPS) {
      const record = await map(id);
      const { sites, ...facts } = expected[id]!;
      expect(record, id).toMatchObject({
        id,
        zoneId: 'deepreach',
        ...facts,
      });
      expect(siteKinds(record), id).toEqual(expect.arrayContaining(sites));
    }
    for (const id of DEEPREACH_MAPS) {
      expect(
        (await map(id)).objects.some(
          (object) => object.kind === 'site' && object.siteKind === 'gym',
        ),
        id,
      ).toBe(false);
    }
  });

  it('places the three lairs, six waypoints, route stone, landmark, field heal, and seam approach', async () => {
    const maps = await Promise.all(DEEPREACH_MAPS.map((id) => map(id)));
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
    expect(sites.find((site) => site.id === 'sealed-ruin-route-stone')).toMatchObject({
      id: 'sealed-ruin-route-stone',
      siteKind: 'route-stone',
      interactionId: 'sealed-ruin-route-stone',
    });
    expect(sites.find((site) => site.id === 'underthroat-field-heal')).toMatchObject({
      id: 'underthroat-field-heal',
      siteKind: 'field-healing-point',
      interactionId: 'underthroat-field-heal',
    });
    expect(sites.find((site) => site.id === 'underthroat-landmark')).toMatchObject({
      id: 'underthroat-landmark',
      siteKind: 'landmark',
    });
    expect(sites.find((site) => site.id === 'crystal-gallery-hour-crystals')).toMatchObject({
      id: 'crystal-gallery-hour-crystals',
      siteKind: 'poi',
      interactionId: 'crystal-gallery-hour-crystals',
    });
  });

  it('gates the Underthroat descent and lair behind Climb', async () => {
    const underthroat = await map('underthroat');
    expect(
      underthroat.objects.find((object) => object.id === 'underthroat-climb-gate'),
    ).toMatchObject({
      kind: 'prop',
      blocks: false,
      hiddenWhenFlag: 'world.climb.complete',
      interactionId: 'underthroat-climb-gate',
    });
    expect(await interaction('underthroat-climb-gate')).toMatchObject({
      event: 'interact',
      condition: { not: { fieldAbility: 'climb' } },
      scriptId: 'underthroat-climb-gate-script',
      target: {
        kind: 'object',
        objectId: 'underthroat-climb-gate',
        site: { zoneId: 'deepreach', subAreaId: 'underthroat' },
      },
    });
    expect(await interaction('underthroat-lair-gate')).toMatchObject({
      event: 'enter',
      condition: { fieldAbility: 'climb' },
      scriptId: 'underthroat-lair-script',
      effects: [{ setFlag: 'world.deepreach.underthroat-climbed' }],
      target: {
        kind: 'object',
        objectId: 'underthroat-lair',
        site: { zoneId: 'deepreach', subAreaId: 'underthroat' },
      },
    });
    for (const [id, anchor] of [
      ['underthroat-climb-down', 'underthroat-lower-landing'],
      ['underthroat-climb-up', 'underthroat-upper-landing'],
    ] as const) {
      expect(
        underthroat.objects.find((object) => object.id === id),
        id,
      ).toMatchObject({
        kind: 'transition',
        visibleWhenFlag: 'world.climb.complete',
        target: {
          zoneId: 'deepreach',
          subAreaId: 'underthroat',
          anchorId: anchor,
        },
      });
      expect(
        underthroat.spawns.some((spawn) => spawn.anchorId === anchor),
        anchor,
      ).toBe(true);
    }

    // Without Climb the lower descent has no walkable link from the top
    // landing: the chasm separates them and the climb transitions stay hidden.
    const withoutClimb = reachableTiles(underthroat, 'underthroat-entry');
    for (const id of ['underthroat-lair', 'underthroat-waypoint']) {
      expect(withoutClimb.has(siteTile(underthroat, id)), id).toBe(false);
    }
    for (const id of ['underthroat-field-heal', 'underthroat-landmark']) {
      expect(withoutClimb.has(siteTile(underthroat, id)), id).toBe(true);
    }
    const below = reachableTiles(underthroat, 'underthroat-lower-landing');
    expect(below.has(siteTile(underthroat, 'underthroat-lair'))).toBe(true);
    expect(below.has(siteTile(underthroat, 'underthroat-waypoint'))).toBe(true);
  });

  it('gates the Underground Lake lair and waypoint behind Swim/Dive', async () => {
    const lake = await map('underground-lake');
    expect(
      lake.objects.find((object) => object.id === 'underground-lake-flooded-gate'),
    ).toMatchObject({
      kind: 'prop',
      blocks: false,
      hiddenWhenFlag: 'world.swim-dive.complete',
      interactionId: 'underground-lake-flooded-gate',
    });
    expect(await interaction('underground-lake-flooded-gate')).toMatchObject({
      event: 'interact',
      condition: { not: { fieldAbility: 'swim-dive' } },
      scriptId: 'underground-lake-flooded-gate-script',
      target: {
        kind: 'object',
        objectId: 'underground-lake-flooded-gate',
        site: { zoneId: 'deepreach', subAreaId: 'underground-lake' },
      },
    });
    expect(await interaction('underground-lake-lair-gate')).toMatchObject({
      event: 'enter',
      condition: { fieldAbility: 'swim-dive' },
      scriptId: 'underground-lake-lair-script',
      target: {
        kind: 'object',
        objectId: 'underground-lake-lair',
        site: { zoneId: 'deepreach', subAreaId: 'underground-lake' },
      },
    });
    for (const [id, anchor] of [
      ['underground-lake-flooded-down', 'underground-lake-flooded-landing'],
      ['underground-lake-flooded-up', 'underground-lake-shore-landing'],
    ] as const) {
      expect(lake.objects.find((object) => object.id === id), id).toMatchObject({
        kind: 'transition',
        visibleWhenFlag: 'world.swim-dive.complete',
        target: {
          zoneId: 'deepreach',
          subAreaId: 'underground-lake',
          anchorId: anchor,
        },
      });
      expect(lake.spawns.some((spawn) => spawn.anchorId === anchor), anchor).toBe(
        true,
      );
    }
    const dry = reachableTiles(lake, 'underground-lake-entry');
    for (const id of ['underground-lake-lair', 'underground-lake-waypoint']) {
      expect(dry.has(siteTile(lake, id)), id).toBe(false);
    }
    expect(dry.has(siteTile(lake, 'underground-lake-shore'))).toBe(true);
    const flooded = reachableTiles(lake, 'underground-lake-flooded-landing');
    expect(flooded.has(siteTile(lake, 'underground-lake-lair'))).toBe(true);
    expect(flooded.has(siteTile(lake, 'underground-lake-waypoint'))).toBe(true);
  });

  it('gates the Seam entrance across the chasm behind Glide', async () => {
    const ruin = await map('sealed-ruin');
    expect(
      ruin.objects.find((object) => object.id === 'sealed-ruin-chasm-gate'),
    ).toMatchObject({
      kind: 'prop',
      blocks: false,
      hiddenWhenFlag: 'world.glide.complete',
      interactionId: 'sealed-ruin-chasm-gate',
    });
    expect(await interaction('sealed-ruin-chasm-gate')).toMatchObject({
      event: 'interact',
      condition: { not: { fieldAbility: 'glide' } },
      scriptId: 'sealed-ruin-chasm-gate-script',
      target: {
        kind: 'object',
        objectId: 'sealed-ruin-chasm-gate',
        site: { zoneId: 'deepreach', subAreaId: 'sealed-ruin' },
      },
    });
    for (const [id, anchor] of [
      ['sealed-ruin-chasm-down', 'sealed-ruin-chasm-landing'],
      ['sealed-ruin-chasm-up', 'sealed-ruin-main-landing'],
    ] as const) {
      expect(ruin.objects.find((object) => object.id === id), id).toMatchObject({
        kind: 'transition',
        visibleWhenFlag: 'world.glide.complete',
        target: {
          zoneId: 'deepreach',
          subAreaId: 'sealed-ruin',
          anchorId: anchor,
        },
      });
      expect(ruin.spawns.some((spawn) => spawn.anchorId === anchor), anchor).toBe(
        true,
      );
    }
    const main = reachableTiles(ruin, 'sealed-ruin-entry');
    expect(main.has(siteTile(ruin, 'seam-entrance-waypoint'))).toBe(false);
    expect(main.has(siteTile(ruin, 'sealed-ruin-route-stone'))).toBe(true);
    expect(main.has(siteTile(ruin, 'sealed-ruin-waypoint'))).toBe(true);
    const far = reachableTiles(ruin, 'sealed-ruin-chasm-landing');
    expect(far.has(siteTile(ruin, 'seam-entrance-waypoint'))).toBe(true);
  });

  it('links the Entrance Post, Underthroat, Crystal Gallery, Underground Lake, and Sealed Ruin in both directions', async () => {
    for (const [from, to] of [
      ['entrance-post', 'underthroat'],
      ['underthroat', 'crystal-gallery'],
      ['crystal-gallery', 'underground-lake'],
      ['crystal-gallery', 'sealed-ruin'],
    ] as const) {
      const fromMap = await map(from);
      const toMap = await map(to);
      const outbound = fromMap.objects.find(
        (object) =>
          object.kind === 'transition' &&
          object.target.zoneId === 'deepreach' &&
          object.target.subAreaId === to &&
          object.target.anchorId === `${to}-entry`,
      );
      expect(outbound, `${from}->${to}`).toMatchObject({
        target: { anchorId: `${to}-entry` },
      });
      expect(
        toMap.spawns.some((spawn) => spawn.anchorId === `${to}-entry`),
        `${to}-entry`,
      ).toBe(true);
      const returnAnchor = `${from}-from-${to}`;
      expect(
        toMap.objects.some(
          (object) =>
            object.kind === 'transition' &&
            object.target.zoneId === 'deepreach' &&
            object.target.subAreaId === from &&
            object.target.anchorId === returnAnchor,
        ),
        `${to}->${from}`,
      ).toBe(true);
      expect(
        fromMap.spawns.some((spawn) => spawn.anchorId === returnAnchor),
        returnAnchor,
      ).toBe(true);
    }

    for (const [interior, door] of [
      ['entrance-post-shop', 'entrance-post-shop-door'],
      ['entrance-post-healing', 'entrance-post-healing-door'],
    ] as const) {
      const town = await map('entrance-post');
      const indoor = await map(interior);
      expect(
        town.objects.some(
          (object) =>
            object.kind === 'transition' &&
            object.target.zoneId === 'deepreach' &&
            object.target.subAreaId === interior &&
            object.target.anchorId === `${interior}-entry`,
        ),
        interior,
      ).toBe(true);
      expect(
        indoor.spawns.some((spawn) => spawn.anchorId === `${interior}-entry`),
        interior,
      ).toBe(true);
      expect(
        indoor.objects.some(
          (object) =>
            object.kind === 'transition' &&
            object.target.zoneId === 'deepreach' &&
            object.target.subAreaId === 'entrance-post' &&
            object.target.anchorId === door,
        ),
        `${interior} exit`,
      ).toBe(true);
      expect(town.spawns.some((spawn) => spawn.anchorId === door), door).toBe(true);
    }
  });
});

describe('Deepreach wild appearances', () => {
  it('authors every appearance at its accepted spawn-node count and resolves all gates', async () => {
    const appearances = (await session.listZoneAppearances()).filter(
      (appearance) => appearance.zoneId === 'deepreach',
    );
    expect(appearances).toHaveLength(60);
    expect(
      appearances.filter((appearance) => appearance.placement === 'primary'),
    ).toHaveLength(27);
    expect(
      appearances.filter((appearance) => appearance.placement === 'secondary'),
    ).toHaveLength(33);
    expect(
      appearances.reduce(
        (total, appearance) => total + appearance.activeSpawnRange.max,
        0,
      ),
    ).toBe(332);

    const maps = (
      await Promise.all(
        [...session.listMapIds()].sort().map((id) => session.getMap(id)),
      )
    ).filter((record) => record.zoneId === 'deepreach');
    const wildNodes = maps.flatMap((record) =>
      record.spawns
        .filter((spawn) => spawn.role === 'wild')
        .map((spawn) => ({ map: record, spawn })),
    );
    expect(wildNodes).toHaveLength(332);
    const appearanceIds = new Set(appearances.map((appearance) => appearance.id));
    const appearanceById: Record<string, ZoneAppearanceRecord> = {};
    for (const appearance of appearances) appearanceById[appearance.id] = appearance;
    for (const { map: record, spawn } of wildNodes) {
      expect(record.zoneId).toBe('deepreach');
      expect(appearanceIds.has(spawn.referenceId!)).toBe(true);
      const appearance = appearanceById[spawn.referenceId!]!;
      expect(record.id, appearance.id).toBe(
        HABITAT_MAPS[appearance.habitatId as keyof typeof HABITAT_MAPS],
      );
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
    const zone = await session.getZone('deepreach');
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

describe('Deepreach services and waypoints', () => {
  it('binds the T4 Deepreach shop, healing service, and Underthroat field heal', async () => {
    const shop = services.shops[SHOP_ID];
    expect(shop).toMatchObject({
      id: SHOP_ID,
      tier: 'T4',
      restock: 'unlimited',
      site: {
        zoneId: 'deepreach',
        subAreaId: 'entrance-post-shop',
        objectId: 'entrance-post-shopkeeper',
      },
    });
    expect(shop?.stock).toHaveLength(543);
    const stockItems = new Set(shop?.stock.map((entry) => entry.itemId));
    for (const itemId of [
      'poke-ball',
      'ultra-ball',
      'beast-ball',
      'dream-ball',
      'tm-acid-spray',
      'ability-shield',
    ]) {
      expect(stockItems.has(itemId), itemId).toBe(true);
    }
    expect(
      shop?.stock.every((entry) => entry.buyPrice > 0 && entry.sellPrice > 0),
    ).toBe(true);

    expect(await interaction('entrance-post-shop')).toMatchObject({
      target: { kind: 'npc', castId: 'entrance-post-shopkeeper' },
      event: 'interact',
      handlerId: 'world.shop',
    });
    expect(await interaction('entrance-post-healing')).toMatchObject({
      target: { kind: 'npc', castId: 'entrance-post-healer' },
      event: 'interact',
      handlerId: 'world.heal',
    });
    expect(await interaction('underthroat-field-heal')).toMatchObject({
      target: {
        kind: 'object',
        objectId: 'underthroat-field-heal',
        site: { zoneId: 'deepreach', subAreaId: 'underthroat' },
      },
      event: 'enter',
      handlerId: 'world.field-heal',
    });

    const shopHome = await map('entrance-post-shop');
    expect(
      shopHome.objects.some(
        (object) =>
          object.kind === 'npc' && object.id === 'entrance-post-shopkeeper',
      ),
    ).toBe(true);
    const healingHome = await map('entrance-post-healing');
    expect(
      healingHome.objects.some(
        (object) => object.kind === 'npc' && object.id === 'entrance-post-healer',
      ),
    ).toBe(true);
    const entrance = await map('entrance-post');
    expect(
      entrance.objects.find(
        (object) => object.kind === 'site' && object.id === 'entrance-post-shop',
      ),
    ).toMatchObject({ siteKind: 'shop' });
    expect(
      entrance.objects.find(
        (object) =>
          object.kind === 'site' &&
          object.id === 'deepreach-entrance-post-healing-service',
      ),
    ).toMatchObject({ siteKind: 'healing-service' });
  });

  it('discovers all six waypoints with no ability or quest condition', async () => {
    for (const id of WAYPOINTS) {
      const record = await interaction(id);
      expect(record.condition, id).toBeUndefined();
      expect(record.effects, id).toEqual([{ discoverWaypoint: id }]);
      expect(record.scriptId, id).toBe(`${id}-script`);
    }
  });

  it('keys the Sealed Ruin route stone and Crystal Gallery hour-crystals to declared flags', async () => {
    expect(await interaction('sealed-ruin-route-stone')).toMatchObject({
      target: {
        kind: 'object',
        objectId: 'sealed-ruin-route-stone',
        site: { zoneId: 'deepreach', subAreaId: 'sealed-ruin' },
      },
      event: 'enter',
      scriptId: 'sealed-ruin-route-stone-script',
      effects: [{ setFlag: 'world.deepreach.sealed-ruin-route-read' }],
    });
    expect(await interaction('crystal-gallery-hour-crystals')).toMatchObject({
      target: {
        kind: 'object',
        objectId: 'crystal-gallery-hour-crystals',
        site: { zoneId: 'deepreach', subAreaId: 'crystal-gallery' },
      },
      event: 'enter',
      scriptId: 'crystal-gallery-hour-crystals-script',
      effects: expect.arrayContaining([
        { discoverQuest: 'side.lost-hour' },
        { setFlag: 'world.deepreach.crystal-gallery-seen' },
      ]),
    });
    for (const id of [
      'world.deepreach.underthroat-climbed',
      'world.deepreach.sealed-ruin-route-read',
      'world.deepreach.crystal-gallery-seen',
    ]) {
      expect(await flag(id)).toMatchObject({ id, owner: 'world', initial: false });
    }
  });
});

describe('Deepreach supporting cast', () => {
  it('authors Emrys and Garnet at exactly the accepted supporting-state cap', async () => {
    const emrys = await session.getRecord(
      QUEST_FAMILY_IDS.cast,
      'emrys',
      castEntrySchema,
    );
    const garnet = await session.getRecord(
      QUEST_FAMILY_IDS.cast,
      'garnet',
      castEntrySchema,
    );
    expect(emrys).toMatchObject({
      kind: 'supporting',
      supportingRole: 'zone-local',
      scriptId: 'emrys-talk-script',
    });
    expect(garnet).toMatchObject({
      kind: 'supporting',
      supportingRole: 'site-resident',
      scriptId: 'garnet-talk-script',
    });

    const emrysScript = await session.getRecord(
      QUEST_FAMILY_IDS.dialogue,
      'emrys-talk-script',
      dialogueScriptSchema,
    );
    const garnetScript = await session.getRecord(
      QUEST_FAMILY_IDS.dialogue,
      'garnet-talk-script',
      dialogueScriptSchema,
    );
    expect(emrysScript.variants.map((variant) => variant.id).sort()).toEqual([
      'base',
      'mystery',
      'request',
      'world',
    ]);
    expect(garnetScript.variants.map((variant) => variant.id).sort()).toEqual([
      'base',
      'changed',
    ]);
    for (const script of [emrysScript, garnetScript]) {
      expect(script.variants.at(-1)?.id).toBe('base');
      expect(script.variants.at(-1)?.condition).toBeUndefined();
      for (const variant of script.variants) {
        if (variant.id === 'base') continue;
        expect(variant.condition).toBeDefined();
        const text = JSON.stringify(variant.condition);
        expect(text).not.toContain('badgeAtLeast');
      }
    }
    const emrysConditions = Object.fromEntries(
      emrysScript.variants
        .filter((variant) => variant.id !== 'base')
        .map((variant) => [variant.id, variant.condition]),
    );
    expect(emrysConditions).toEqual({
      request: { questStatus: 'side.tremor-log', status: 'active' },
      mystery: { questStatus: 'side.lost-hour', status: 'active' },
      world: {
        any: [
          { questStatus: 'side.tremor-log', status: 'complete' },
          { questStatus: 'side.lost-hour', status: 'complete' },
        ],
      },
    });
    expect(
      garnetScript.variants.find((variant) => variant.id === 'changed')?.condition,
    ).toEqual({ questStatus: 'side.lost-hour', status: 'complete' });

    for (const id of ['emrys', 'garnet']) {
      expect(await interaction(`${id}-talk`)).toMatchObject({
        target: { kind: 'npc', castId: id },
        event: 'interact',
        scriptId: `${id}-talk-script`,
      });
    }
  });
});

describe('Deepreach ordinary trainers', () => {
  it('places eight T4 ordinary trainers with class sprites, bindings, and rematch flags', async () => {
    const placements = await placementRecords();
    expect(placements.map((placement) => placement.id).sort()).toEqual(
      [...TRAINER_PLACEMENT_IDS].sort(),
    );
    const maps = await Promise.all(DEEPREACH_MAPS.map((id) => map(id)));
    const objectsByMap = new Map(
      maps.map((record) => [
        `${record.zoneId}/${record.subAreaId}`,
        record.objects,
      ]),
    );
    for (const placement of placements) {
      expect(placement).toMatchObject({
        zoneId: 'deepreach',
        tier: 'T4',
        objectId: placement.id,
      });
      expect(trainers.classes[placement.trainerClassId]).toBeDefined();
      expect(
        trainers.rosters[
          trainerRosterKey(placement.trainerClassId, 'T4', 'base')
        ],
      ).toBeDefined();
      expect(
        trainers.rosters[
          trainerRosterKey(placement.trainerClassId, 'T4', 'rematch')
        ],
      ).toBeDefined();
      const objects = objectsByMap.get(`deepreach/${placement.subAreaId}`);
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
          site: { zoneId: 'deepreach', subAreaId: placement.subAreaId },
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
        zoneBandHigh: 64,
      });
      expect(base, placement.id).toMatchObject({
        variant: 'base',
        level: 62,
        roster: { id: `${placement.trainerClassId}/T4/base` },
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
          zoneBandHigh: 64,
        }),
      ).toBeNull();
      const rested = restAtHealingPoint(
        defeated,
        game.progression,
        {
          zoneId: 'deepreach',
          subAreaId: 'entrance-post',
          anchorId: 'entrance-post-healing-door',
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
          zoneBandHigh: 64,
        }),
        placement.id,
      ).toMatchObject({
        variant: 'rematch',
        level: 64,
        roster: { id: `${placement.trainerClassId}/T4/rematch` },
      });
    }
  });

  it('starts an ordinary Trainer-AI T4 class battle with the accepted levels and item rules', () => {
    const record = trainers.placements[TRAINER_PLACEMENT_IDS[0]!]!;
    expect(record).toBeDefined();
    const snapshot = buildSaveFixture(content);
    const base = selectOrdinaryTrainerRoster({
      catalog: trainers,
      snapshot,
      placementId: record.id,
      classId: record.trainerClassId,
      tier: record.tier,
      zoneBandHigh: 64,
    });
    expect(base).not.toBeNull();
    const baseInit = buildClassTrainerBattleInit({
      battleId: 'deepreach-base',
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
    expect(baseInit?.opponent.party.every((member) => member.level === 62)).toBe(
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
        zoneId: 'deepreach',
        subAreaId: 'entrance-post',
        anchorId: 'entrance-post-healing-door',
      },
      { refreshFlags: [flags.rematch] },
    );
    const rematch = selectOrdinaryTrainerRoster({
      catalog: trainers,
      snapshot: rested.snapshot,
      placementId: record.id,
      classId: record.trainerClassId,
      tier: record.tier,
      zoneBandHigh: 64,
    });
    expect(rematch).not.toBeNull();
    const rematchInit = buildClassTrainerBattleInit({
      battleId: 'deepreach-rematch',
      save: rested.snapshot,
      trainerName: trainers.classes[record.trainerClassId]!.name,
      roster: rematch!.roster,
      level: rematch!.level,
      aiTier: 'trainer',
      game,
      content: battleContent,
    });
    expect(
      rematchInit?.opponent.party.every((member) => member.level === 64),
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

describe('Deepreach ticket boundaries', () => {
  it('carries only the accepted Deepreach stories and no gym, field task, or zone-local rival battle', async () => {
    const questIds = session.listRecordIds(QUEST_FAMILY_IDS.quests);
    const quests = await Promise.all(
      questIds.map((id) =>
        session.getRecord(QUEST_FAMILY_IDS.quests, id, questSchema),
      ),
    );
    expect(
      quests
        .filter(
          (quest) => 'zoneId' in quest && quest.zoneId === 'deepreach',
        )
        .map((quest) => quest.id)
        .sort(),
    ).toEqual(['side.lost-hour', 'side.tremor-log']);
    const taskIds = session.listRecordIds(FIELD_TASKS_FAMILY_ID);
    const tasks = await Promise.all(
      taskIds.map((id) =>
        session.getRecord(FIELD_TASKS_FAMILY_ID, id, fieldTaskRecordSchema),
      ),
    );
    expect(tasks.filter((task) => task.zoneId === 'deepreach')).toEqual([]);
    expect(
      (await session.listGyms()).every((gym) => gym.zoneId !== 'deepreach'),
    ).toBe(true);
    expect(await session.listRecordIds('trainer-classes')).toHaveLength(12);
    expect(await session.listRivalBattles()).toHaveLength(5);
    expect(
      (await session.listRivalBattles()).filter(
        (battle) => battle.zoneId === 'deepreach',
      ),
    ).toEqual([]);
  });
});
