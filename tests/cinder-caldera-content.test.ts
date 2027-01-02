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
  ordinaryTrainerLevel,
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

const CALDERA_MAPS = [
  'hot-springs-town',
  'hot-springs-town-shop',
  'hot-springs-town-healing',
  'boiling-crown',
  'lava-tubes',
  'ash-shrine',
] as const;

const LAIRS = ['boiling-crown-lair', 'lava-tubes-lair', 'ash-shrine-lair'];
const WAYPOINTS = [
  'hot-springs-town-waypoint',
  'boiling-crown-waypoint',
  'lava-tubes-waypoint',
  'ash-shrine-waypoint',
];
const TRAINER_PLACEMENT_IDS = [
  'cinder-caldera-duelist-1',
  'cinder-caldera-storyteller-1',
  'cinder-caldera-ridgewalker-1',
  'cinder-caldera-relic-collector-1',
  'cinder-caldera-tinker-1',
  'cinder-caldera-campsite-keeper-1',
  'cinder-caldera-shrine-pilgrim-1',
  'cinder-caldera-road-carrier-1',
];
const ROUTE_READ_FLAG = 'world.cinder-caldera.ash-shrine-route-read';
const LAIR_REACHED_FLAG = 'world.cinder-caldera.boiling-crown-lair-reached';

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
      session.getRecord(TRAINER_PLACEMENTS_FAMILY_ID, id, trainerPlacementRecordSchema),
    ),
  );
}

describe('Cinder Caldera maps and sites', () => {
  it('authors the four sub-areas and two service interiors with their accepted sites', async () => {
    const expected: Record<
      string,
      { subAreaId: string; environment: string; sites: string[] }
    > = {
      'hot-springs-town': {
        subAreaId: 'hot-springs-town',
        environment: 'town',
        sites: ['waypoint', 'shop', 'healing-service', 'poi', 'gym'],
      },
      'boiling-crown': {
        subAreaId: 'boiling-crown',
        environment: 'field',
        sites: ['waypoint', 'lair', 'poi', 'landmark', 'field-healing-point'],
      },
      'lava-tubes': {
        subAreaId: 'lava-tubes',
        environment: 'field',
        sites: ['waypoint', 'lair', 'poi'],
      },
      'ash-shrine': {
        subAreaId: 'ash-shrine',
        environment: 'field',
        sites: ['waypoint', 'lair', 'poi', 'route-stone'],
      },
      'hot-springs-town-shop': {
        subAreaId: 'hot-springs-town-shop',
        environment: 'interior',
        sites: ['shop'],
      },
      'hot-springs-town-healing': {
        subAreaId: 'hot-springs-town-healing',
        environment: 'interior',
        sites: ['healing-service'],
      },
    };
    for (const id of CALDERA_MAPS) {
      const record = await map(id);
      const { sites, ...facts } = expected[id]!;
      expect(record, id).toMatchObject({
        id,
        zoneId: 'cinder-caldera',
        ...facts,
      });
      expect(siteKinds(record), id).toEqual(expect.arrayContaining(sites));
    }
    for (const id of CALDERA_MAPS) {
      expect(
        (await map(id)).objects.some(
          (object) => object.kind === 'site' && object.siteKind === 'gym',
        ),
        id,
      ).toBe(id === 'hot-springs-town');
    }
  });

  it('places the three lairs, four waypoints, route stone, and field heal', async () => {
    const maps = await Promise.all(CALDERA_MAPS.map((id) => map(id)));
    const sites = maps.flatMap((record) =>
      record.objects.flatMap((object) => (object.kind === 'site' ? [object] : [])),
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
    expect(sites.find((site) => site.id === 'ash-shrine-route-stone')).toMatchObject({
      id: 'ash-shrine-route-stone',
      siteKind: 'route-stone',
      interactionId: 'ash-shrine-route-stone',
    });
    expect(sites.find((site) => site.id === 'boiling-crown-field-heal')).toMatchObject({
      id: 'boiling-crown-field-heal',
      siteKind: 'field-healing-point',
      interactionId: 'boiling-crown-field-heal',
    });
    expect(sites.find((site) => site.id === 'boiling-crown-landmark')).toMatchObject({
      id: 'boiling-crown-landmark',
      siteKind: 'landmark',
    });
  });

  it('connects the Hot-Springs Town hub to all three wild sub-areas and its service interiors', async () => {
    const town = await map('hot-springs-town');
    for (const [subArea, targetAnchor] of [
      ['boiling-crown', 'boiling-crown-from-hot-springs-town'],
      ['lava-tubes', 'lava-tubes-from-hot-springs-town'],
      ['ash-shrine', 'ash-shrine-from-hot-springs-town'],
    ] as const) {
      expect(
        town.objects.some(
          (object) =>
            object.kind === 'transition' &&
            object.id === `hot-springs-town-to-${subArea}` &&
            object.target.zoneId === 'cinder-caldera' &&
            object.target.subAreaId === subArea &&
            object.target.anchorId === targetAnchor,
        ),
        subArea,
      ).toBe(true);
      const wild = await map(subArea);
      expect(
        wild.objects.some(
          (object) =>
            object.kind === 'transition' &&
            object.id === `${subArea}-to-hot-springs-town` &&
            object.target.zoneId === 'cinder-caldera' &&
            object.target.subAreaId === 'hot-springs-town' &&
            object.target.anchorId === 'hot-springs-town-from-' + subArea,
        ),
        subArea,
      ).toBe(true);
      expect(
        (await map('hot-springs-town')).spawns.some(
          (spawn) => spawn.anchorId === `hot-springs-town-from-${subArea}`,
        ),
      ).toBe(true);
      expect(
        wild.spawns.some((spawn) => spawn.anchorId === targetAnchor),
      ).toBe(true);
    }
    for (const [subArea, anchor] of [
      ['hot-springs-town-shop', 'hot-springs-town-shop-entry'],
      ['hot-springs-town-healing', 'hot-springs-town-healing-entry'],
    ] as const) {
      expect(
        town.objects.some(
          (object) =>
            object.kind === 'transition' &&
            object.target.zoneId === 'cinder-caldera' &&
            object.target.subAreaId === subArea &&
            object.target.anchorId === anchor,
        ),
        subArea,
      ).toBe(true);
      const service = await map(subArea);
      expect(
        service.objects.some(
          (object) =>
            object.kind === 'transition' &&
            object.target.zoneId === 'cinder-caldera' &&
            object.target.subAreaId === 'hot-springs-town',
        ),
        subArea,
      ).toBe(true);
    }
  });

  it('links Hot-Springs Town to Cinderworks Steamheart (R10) and Sunscar Oasis Town (R12) in both directions', async () => {
    const town = await map('hot-springs-town');
    const cases = [
      {
        from: town,
        id: 'hot-springs-town-to-steamheart',
        target: {
          zoneId: 'cinderworks',
          subAreaId: 'steamheart',
          anchorId: 'steamheart-from-hot-springs-town',
        },
        reverseMapId: 'steamheart',
        reverseId: 'steamheart-to-hot-springs-town',
        reverseTarget: {
          zoneId: 'cinder-caldera',
          subAreaId: 'hot-springs-town',
          anchorId: 'hot-springs-town-from-steamheart',
        },
      },
      {
        from: town,
        id: 'hot-springs-town-to-oasis-town',
        target: {
          zoneId: 'sunscar',
          subAreaId: 'oasis-town',
          anchorId: 'oasis-town-from-hot-springs-town',
        },
        reverseMapId: 'oasis-town',
        reverseId: 'oasis-town-to-hot-springs-town',
        reverseTarget: {
          zoneId: 'cinder-caldera',
          subAreaId: 'hot-springs-town',
          anchorId: 'hot-springs-town-from-oasis-town',
        },
      },
    ] as const;
    for (const entry of cases) {
      expect(
        entry.from.objects.find(
          (object) => object.kind === 'transition' && object.id === entry.id,
        ),
        entry.id,
      ).toMatchObject({ kind: 'transition', target: entry.target });
      expect(
        entry.from.spawns.some(
          (spawn) => spawn.anchorId === entry.reverseTarget.anchorId,
        ),
        entry.reverseTarget.anchorId,
      ).toBe(true);
      const reverseMap = await map(entry.reverseMapId);
      expect(
        reverseMap.objects.find(
          (object) =>
            object.kind === 'transition' && object.id === entry.reverseId,
        ),
        entry.reverseId,
      ).toMatchObject({
        kind: 'transition',
        target: entry.reverseTarget,
      });
      expect(
        reverseMap.spawns.some(
          (spawn) => spawn.anchorId === entry.target.anchorId,
        ),
        entry.target.anchorId,
      ).toBe(true);
    }
  });

  it('keeps Lava Tubes and Ash Shrine free of ability-gated lairs', async () => {
    for (const [mapId, lairId] of [
      ['lava-tubes', 'lava-tubes-lair'],
      ['ash-shrine', 'ash-shrine-lair'],
    ] as const) {
      const wild = await map(mapId);
      const lair = wild.objects.find(
        (object) => object.kind === 'site' && object.id === lairId,
      );
      expect(lair, lairId).toMatchObject({ kind: 'site', siteKind: 'lair' });
      const ids = session.listRecordIds(QUEST_FAMILY_IDS.interactions);
      const interactions = await Promise.all(ids.map(interaction));
      expect(
        interactions.filter(
          (record) =>
            record.target.kind === 'object' &&
            record.target.objectId === lairId &&
            record.condition !== undefined &&
            JSON.stringify(record.condition).includes('fieldAbility'),
        ),
        lairId,
      ).toEqual([]);
      for (const object of wild.objects) {
        if (object.kind !== 'transition') continue;
        if (object.visibleWhenFlag === undefined) continue;
        // A legendary/mythical confrontation room may be sealed by its own
        // quest; the zone's lairs are not gated by a field ability.
        expect(object.visibleWhenFlag, object.id).toMatch(
          /^(?:legendary|mythical)\./,
        );
      }
    }
  });

  it('gates the Boiling Crown lair behind Climb and Glide', async () => {
    const crown = await map('boiling-crown');
    expect(
      crown.objects.find((object) => object.id === 'boiling-crown-climb-gate'),
    ).toMatchObject({
      kind: 'prop',
      blocks: false,
      hiddenWhenFlag: 'world.climb.complete',
      interactionId: 'boiling-crown-climb-gate',
    });
    expect(
      crown.objects.find((object) => object.id === 'boiling-crown-glide-gate'),
    ).toMatchObject({
      kind: 'prop',
      blocks: false,
      hiddenWhenFlag: 'world.glide.complete',
      interactionId: 'boiling-crown-glide-gate',
    });
    expect(await interaction('boiling-crown-climb-gate')).toMatchObject({
      event: 'interact',
      condition: { not: { fieldAbility: 'climb' } },
      scriptId: 'boiling-crown-climb-gate-script',
      target: {
        kind: 'object',
        objectId: 'boiling-crown-climb-gate',
        site: { zoneId: 'cinder-caldera', subAreaId: 'boiling-crown' },
      },
    });
    expect(await interaction('boiling-crown-glide-gate')).toMatchObject({
      event: 'interact',
      condition: { not: { fieldAbility: 'glide' } },
      scriptId: 'boiling-crown-glide-gate-script',
      target: {
        kind: 'object',
        objectId: 'boiling-crown-glide-gate',
        site: { zoneId: 'cinder-caldera', subAreaId: 'boiling-crown' },
      },
    });
    const lairGate = await interaction('boiling-crown-lair-gate');
    expect(lairGate).toMatchObject({
      event: 'enter',
      condition: {
        all: [{ fieldAbility: 'climb' }, { fieldAbility: 'glide' }],
      },
      scriptId: 'boiling-crown-lair-script',
      effects: [{ setFlag: LAIR_REACHED_FLAG }],
      target: {
        kind: 'object',
        objectId: 'boiling-crown-lair',
        site: { zoneId: 'cinder-caldera', subAreaId: 'boiling-crown' },
      },
    });
    for (const [id, anchor, flagId] of [
      ['boiling-crown-climb-up', 'boiling-crown-from-climb', 'world.climb.complete'],
      ['boiling-crown-climb-down', 'boiling-crown-foot', 'world.climb.complete'],
      ['boiling-crown-glide-down', 'boiling-crown-from-glide', 'world.glide.complete'],
      ['boiling-crown-glide-up', 'boiling-crown-rim', 'world.glide.complete'],
    ] as const) {
      expect(
        crown.objects.find((object) => object.id === id),
        id,
      ).toMatchObject({
        kind: 'transition',
        visibleWhenFlag: flagId,
        target: {
          zoneId: 'cinder-caldera',
          subAreaId: 'boiling-crown',
          anchorId: anchor,
        },
      });
      expect(crown.spawns.some((spawn) => spawn.anchorId === anchor), anchor).toBe(true);
    }

    // Without Climb or Glide the crater island has no walkable link from the
    // rim or the foot; the gated transitions are the only crossing.
    const entry = crown.spawns.find(
      (spawn) => spawn.anchorId === 'boiling-crown-from-hot-springs-town',
    )!;
    const seen = new Set([`${entry.tileX},${entry.tileY}`]);
    const queue: Array<[number, number]> = [[entry.tileX, entry.tileY]];
    while (queue.length > 0) {
      const [x, y] = queue.shift()!;
      for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]] as const) {
        const nextX = x + dx;
        const nextY = y + dy;
        const key = `${nextX},${nextY}`;
        if (seen.has(key) || isTileBlocked(crown, nextX, nextY)) continue;
        seen.add(key);
        queue.push([nextX, nextY]);
      }
    }
    const lair = crown.objects.find(
      (object) => object.kind === 'site' && object.id === 'boiling-crown-lair',
    )!;
    expect(seen.has(`${lair.x / 16},${lair.y / 16}`)).toBe(false);
    const rimEntry = crown.spawns.find(
      (spawn) => spawn.anchorId === 'boiling-crown-from-climb',
    )!;
    const rimSeen = new Set([`${rimEntry.tileX},${rimEntry.tileY}`]);
    const rimQueue: Array<[number, number]> = [[rimEntry.tileX, rimEntry.tileY]];
    while (rimQueue.length > 0) {
      const [x, y] = rimQueue.shift()!;
      for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]] as const) {
        const nextX = x + dx;
        const nextY = y + dy;
        const key = `${nextX},${nextY}`;
        if (rimSeen.has(key) || isTileBlocked(crown, nextX, nextY)) continue;
        rimSeen.add(key);
        rimQueue.push([nextX, nextY]);
      }
    }
    expect(rimSeen.has(`${lair.x / 16},${lair.y / 16}`)).toBe(false);
  });
});

describe('Cinder Caldera wild appearances', () => {
  it('authors every appearance at its accepted spawn-node count and resolves all gates', async () => {
    const appearances = (await session.listZoneAppearances()).filter(
      (appearance) => appearance.zoneId === 'cinder-caldera',
    );
    expect(appearances).toHaveLength(41);
    expect(
      appearances.filter((appearance) => appearance.placement === 'primary'),
    ).toHaveLength(32);
    expect(
      appearances.filter((appearance) => appearance.placement === 'secondary'),
    ).toHaveLength(9);
    expect(
      appearances.reduce(
        (total, appearance) => total + appearance.activeSpawnRange.max,
        0,
      ),
    ).toBe(212);

    const maps = (
      await Promise.all(
        [...session.listMapIds()].sort().map((id) => session.getMap(id)),
      )
    ).filter((record) => record.zoneId === 'cinder-caldera');
    const wildNodes = maps.flatMap((record) =>
      record.spawns
        .filter((spawn) => spawn.role === 'wild')
        .map((spawn) => ({ map: record, spawn })),
    );
    expect(wildNodes).toHaveLength(212);
    const appearanceIds = new Set(appearances.map((appearance) => appearance.id));
    const appearanceById: Record<string, ZoneAppearanceRecord> = {};
    for (const appearance of appearances) appearanceById[appearance.id] = appearance;
    for (const { map: record, spawn } of wildNodes) {
      expect(record.zoneId).toBe('cinder-caldera');
      expect(appearanceIds.has(spawn.referenceId!)).toBe(true);
    }
    for (const appearance of appearances) {
      const count = wildNodes.filter(
        ({ spawn }) => spawn.referenceId === appearance.id,
      ).length;
      expect(count, appearance.id).toBe(appearance.activeSpawnRange.max);
    }

    // The crater lake is the only lake_pond appearance; its nodes sit on the
    // Climb/Glide-gated island, and the ash/hot-springs wilds sit on the
    // walkable foot.
    const lake = appearances.find(
      (appearance) => appearance.habitatId === 'lake_pond',
    );
    expect(lake, 'lake appearance').toBeDefined();
    for (const { map: record, spawn } of wildNodes.filter(
      ({ spawn }) => spawn.referenceId === lake!.id,
    )) {
      expect(record.id).toBe('boiling-crown');
      expect(spawn.tileX, spawn.id).toBeGreaterThanOrEqual(32);
      expect(spawn.tileX, spawn.id).toBeLessThanOrEqual(41);
      expect(spawn.tileY, spawn.id).toBeGreaterThanOrEqual(5);
      expect(spawn.tileY, spawn.id).toBeLessThanOrEqual(10);
    }
    for (const appearance of appearances.filter(
      (candidate) => candidate.habitatId === 'volcano_ash_hot_springs',
    )) {
      for (const { map: record, spawn } of wildNodes.filter(
        ({ spawn }) => spawn.referenceId === appearance.id,
      )) {
        expect(record.id).toBe('boiling-crown');
        expect(spawn.tileY, spawn.id).toBeGreaterThanOrEqual(17);
      }
    }

    const entries = await Promise.all(
      [...new Set(appearances.map((appearance) => appearance.entryId))].map((id) =>
        session.getWildEntry(id),
      ),
    );
    const entryById: Record<string, WildEntryRecord> = {};
    for (const entry of entries) entryById[entry.id] = entry;
    const zone = await session.getZone('cinder-caldera');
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

describe('Cinder Caldera services and waypoints', () => {
  it('binds the T2 Hot-Springs shop, healing service, and Boiling Crown field heal', async () => {
    const shop = services.shops['shop-hot-springs-town'];
    expect(shop).toMatchObject({
      id: 'shop-hot-springs-town',
      tier: 'T2',
      restock: 'unlimited',
      site: {
        zoneId: 'cinder-caldera',
        subAreaId: 'hot-springs-town-shop',
        objectId: 'hot-springs-town-shopkeeper',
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

    expect(await interaction('hot-springs-town-shop')).toMatchObject({
      target: { kind: 'npc', castId: 'hot-springs-town-shopkeeper' },
      event: 'interact',
      handlerId: 'world.shop',
    });
    expect(await interaction('hot-springs-town-healing')).toMatchObject({
      target: { kind: 'npc', castId: 'hot-springs-town-healer' },
      event: 'interact',
      handlerId: 'world.heal',
    });
    expect(await interaction('boiling-crown-field-heal')).toMatchObject({
      target: {
        kind: 'object',
        objectId: 'boiling-crown-field-heal',
        site: { zoneId: 'cinder-caldera', subAreaId: 'boiling-crown' },
      },
      event: 'enter',
      handlerId: 'world.field-heal',
    });

    const town = await map('hot-springs-town');
    expect(
      town.objects.some(
        (object) =>
          object.kind === 'site' &&
          object.id === 'hot-springs-town-healing-service' &&
          object.siteKind === 'healing-service',
      ),
    ).toBe(true);
    expect(
      town.objects.some(
        (object) =>
          object.kind === 'site' &&
          object.id === 'hot-springs-town-shop' &&
          object.siteKind === 'shop',
      ),
    ).toBe(true);
    const shopHome = await map('hot-springs-town-shop');
    expect(
      shopHome.objects.some(
        (object) =>
          object.kind === 'npc' && object.id === 'hot-springs-town-shopkeeper',
      ),
    ).toBe(true);
    const healingHome = await map('hot-springs-town-healing');
    expect(
      healingHome.objects.some(
        (object) =>
          object.kind === 'npc' && object.id === 'hot-springs-town-healer',
      ),
    ).toBe(true);
  });

  it('rejects an above-tier item in the T2 Hot-Springs shop', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'design/shops.json'), (shops) => {
      const shop = shops.records.find(
        (record: { id: string }) => record.id === 'shop-hot-springs-town',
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
      expect.stringContaining('design/shops.json.records.shop-hot-springs-town'),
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

  it('keys the Ash Shrine route stone and Boiling Crown lair to declared flags', async () => {
    expect(await interaction('ash-shrine-route-stone')).toMatchObject({
      target: {
        kind: 'object',
        objectId: 'ash-shrine-route-stone',
        site: { zoneId: 'cinder-caldera', subAreaId: 'ash-shrine' },
      },
      event: 'enter',
      scriptId: 'ash-shrine-route-stone-script',
      effects: [{ setFlag: ROUTE_READ_FLAG }],
    });
    for (const id of [ROUTE_READ_FLAG, LAIR_REACHED_FLAG]) {
      expect(await flag(id)).toMatchObject({ id, owner: 'world', initial: false });
    }
  });
});

describe('Cinder Caldera supporting cast', () => {
  it('authors Yarrow and Nell at exactly the accepted supporting-state cap', async () => {
    const yarrow = await session.getRecord(
      QUEST_FAMILY_IDS.cast,
      'yarrow',
      castEntrySchema,
    );
    const nell = await session.getRecord(
      QUEST_FAMILY_IDS.cast,
      'nell',
      castEntrySchema,
    );
    expect(yarrow).toMatchObject({
      kind: 'supporting',
      supportingRole: 'zone-local',
      scriptId: 'yarrow-talk-script',
    });
    expect(nell).toMatchObject({
      kind: 'supporting',
      supportingRole: 'site-resident',
      scriptId: 'nell-talk-script',
    });

    const yarrowScript = await session.getRecord(
      QUEST_FAMILY_IDS.dialogue,
      'yarrow-talk-script',
      dialogueScriptSchema,
    );
    const nellScript = await session.getRecord(
      QUEST_FAMILY_IDS.dialogue,
      'nell-talk-script',
      dialogueScriptSchema,
    );
    expect(yarrowScript.variants.map((variant) => variant.id).sort()).toEqual([
      'base',
      'mystery',
      'request',
      'world',
    ]);
    expect(nellScript.variants.map((variant) => variant.id).sort()).toEqual([
      'base',
      'changed',
    ]);
    for (const script of [yarrowScript, nellScript]) {
      expect(script.variants.at(-1)?.id).toBe('base');
      expect(script.variants.at(-1)?.condition).toBeUndefined();
      for (const variant of script.variants) {
        if (variant.id === 'base') continue;
        expect(variant.condition).toBeDefined();
        const text = JSON.stringify(variant.condition);
        expect(text).not.toContain('badgeAtLeast');
        expect(text).not.toContain('completionMark');
        expect(text).not.toContain('uniqueSlot');
      }
    }
    const yarrowConditions = Object.fromEntries(
      yarrowScript.variants
        .filter((variant) => variant.id !== 'base')
        .map((variant) => [variant.id, variant.condition]),
    );
    expect(yarrowConditions).toEqual({
      request: {
        questStatus: 'side.bathhouse-spring',
        status: 'active',
      },
      mystery: {
        questStatus: 'side.unclaimed-token',
        status: 'active',
      },
      world: {
        any: [
          { questStatus: 'side.bathhouse-spring', status: 'complete' },
          { questStatus: 'side.unclaimed-token', status: 'complete' },
        ],
      },
    });
    expect(
      nellScript.variants.find((variant) => variant.id === 'changed')?.condition,
    ).toEqual({
      any: [
        { questStatus: 'side.unclaimed-token', status: 'active' },
        { questStatus: 'side.unclaimed-token', status: 'complete' },
      ],
    });

    for (const id of ['yarrow', 'nell']) {
      expect(await interaction(`${id}-talk`)).toMatchObject({
        target: { kind: 'npc', castId: id },
        event: 'interact',
        scriptId: `${id}-talk-script`,
      });
    }
    expect(await interaction('yarrow-talk')).toMatchObject({
      effects: [
        { discoverQuest: 'side.bathhouse-spring' },
        { discoverQuest: 'legendary.azelf' },
        { setFlag: 'world.azelf.hot-springs-keeper-heard' },
      ],
    });
    for (const id of ['hot-springs-town-shopkeeper', 'hot-springs-town-healer']) {
      expect(await session.getRecord(QUEST_FAMILY_IDS.cast, id, castEntrySchema)).toMatchObject({
        kind: 'one-off',
        scriptId: `${id}-script`,
      });
    }
  });
});

describe('Cinder Caldera ordinary trainers', () => {
  it('places eight T2 ordinary trainers with class sprites, bindings, and rematch flags', async () => {
    const placements = (await placementRecords()).filter(
      (placement) => placement.zoneId === 'cinder-caldera',
    );
    expect(placements.map((placement) => placement.id).sort()).toEqual(
      [...TRAINER_PLACEMENT_IDS].sort(),
    );
    const maps = await Promise.all(CALDERA_MAPS.map((id) => map(id)));
    const objectsByMap = new Map(
      maps.map((record) => [
        `${record.zoneId}/${record.subAreaId}`,
        record.objects,
      ]),
    );
    for (const placement of placements) {
      expect(placement).toMatchObject({
        zoneId: 'cinder-caldera',
        tier: 'T2',
        objectId: placement.id,
      });
      expect(trainers.classes[placement.trainerClassId]).toBeDefined();
      expect(
        trainers.rosters[trainerRosterKey(placement.trainerClassId, 'T2', 'base')],
      ).toBeDefined();
      expect(
        trainers.rosters[
          trainerRosterKey(placement.trainerClassId, 'T2', 'rematch')
        ],
      ).toBeDefined();
      const objects = objectsByMap.get(`cinder-caldera/${placement.subAreaId}`);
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
          site: { zoneId: 'cinder-caldera', subAreaId: placement.subAreaId },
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
      (placement) => placement.zoneId === 'cinder-caldera',
    );
    const snapshot = buildSaveFixture(content);
    for (const placement of placements) {
      const base = selectOrdinaryTrainerRoster({
        catalog: trainers,
        snapshot,
        placementId: placement.id,
        classId: placement.trainerClassId,
        tier: placement.tier,
        zoneBandHigh: 28,
      });
      expect(base, placement.id).toMatchObject({
        variant: 'base',
        level: ordinaryTrainerLevel(28, 'base'),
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
          zoneBandHigh: 28,
        }),
      ).toBeNull();
      const rested = restAtHealingPoint(
        defeated,
        game.progression,
        {
          zoneId: 'cinder-caldera',
          subAreaId: 'hot-springs-town',
          anchorId: 'hot-springs-town-healing-door',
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
          zoneBandHigh: 28,
        }),
        placement.id,
      ).toMatchObject({
        variant: 'rematch',
        level: 28,
        roster: { id: `${placement.trainerClassId}/T2/rematch` },
      });
    }
  });

  it('starts an ordinary Trainer-AI class battle with the accepted levels and item rules', async () => {
    const placements = await placementRecords();
    const record = placements.find(
      (placement) => placement.id === TRAINER_PLACEMENT_IDS[0],
    )!;
    const snapshot = buildSaveFixture(content);
    const base = selectOrdinaryTrainerRoster({
      catalog: trainers,
      snapshot,
      placementId: record.id,
      classId: record.trainerClassId,
      tier: record.tier,
      zoneBandHigh: 28,
    });
    expect(base).not.toBeNull();
    const baseInit = buildClassTrainerBattleInit({
      battleId: 'cinder-caldera-base',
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
    expect(baseInit?.opponent.party.every((member) => member.level === 26)).toBe(true);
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
        zoneId: 'cinder-caldera',
        subAreaId: 'hot-springs-town',
        anchorId: 'hot-springs-town-healing-door',
      },
      { refreshFlags: [flags.rematch] },
    );
    const rematch = selectOrdinaryTrainerRoster({
      catalog: trainers,
      snapshot: rested.snapshot,
      placementId: record.id,
      classId: record.trainerClassId,
      tier: record.tier,
      zoneBandHigh: 28,
    });
    expect(rematch).not.toBeNull();
    const rematchInit = buildClassTrainerBattleInit({
      battleId: 'cinder-caldera-rematch',
      save: rested.snapshot,
      trainerName: trainers.classes[record.trainerClassId]!.name,
      roster: rematch!.roster,
      level: rematch!.level,
      aiTier: 'trainer',
      game,
      content: battleContent,
    });
    expect(rematchInit?.opponent.party.every((member) => member.level === 28)).toBe(true);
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

describe('Cinder Caldera ticket boundaries', () => {
  it("carries only the accepted Cinder Caldera stories, gym, field tasks, Wren's 6-badge rival, and trainer classes", async () => {
    const questIds = session.listRecordIds(QUEST_FAMILY_IDS.quests);
    const quests = await Promise.all(
      questIds.map((id) => session.getRecord(QUEST_FAMILY_IDS.quests, id, questSchema)),
    );
    expect(
      quests
        .filter(
          (quest) => 'zoneId' in quest && quest.zoneId === 'cinder-caldera',
        )
        .map((quest) => quest.id)
        .sort(),
    ).toEqual(['side.bathhouse-spring', 'side.unclaimed-token']);
    expect(
      (await session.listGyms())
        .filter((gym) => gym.zoneId === 'cinder-caldera')
        .map((gym) => gym.id),
    ).toEqual(['gym-cinder-caldera']);
    expect(
      Object.values(services.fieldTasks).every(
        (task) => task.zoneId !== 'cinder-caldera',
      ),
    ).toBe(true);
    expect(await session.listRecordIds('trainer-classes')).toHaveLength(12);
    expect(await session.listRivalBattles()).toHaveLength(5);
    expect(
      (await session.listRivalBattles())
        .filter((battle) => battle.zoneId === 'cinder-caldera')
        .map((battle) => battle.id),
    ).toEqual(['rival-wren-6']);
  });
});
