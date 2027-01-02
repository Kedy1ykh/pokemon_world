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

const SKYREACH_MAPS = [
  'cloudspire-observatory',
  'cloudspire-observatory-shop',
  'cloudspire-observatory-healing',
  'cloudspire',
  'meteor-field',
  'sky-ruins',
] as const;
const WILD_MAPS = ['cloudspire', 'meteor-field', 'sky-ruins'] as const;

const LAIRS = ['cloudspire-lair', 'meteor-field-lair', 'sky-ruins-lair'];
const WAYPOINTS = [
  'cloudspire-observatory-waypoint',
  'cloudspire-waypoint',
  'meteor-field-waypoint',
  'sky-ruins-waypoint',
];
const TRAINER_PLACEMENT_IDS = [
  'skyreach-archive-student-1',
  'skyreach-concord-surveyor-1',
  'skyreach-ridgewalker-1',
  'skyreach-field-naturalist-1',
  'skyreach-relic-collector-1',
  'skyreach-campsite-keeper-1',
  'skyreach-shrine-pilgrim-1',
  'skyreach-storyteller-1',
];
const ROUTE_READ_FLAG = 'world.skyreach.sky-ruins-route-read';
const CLOUDSPIRE_LAIR_FLAG = 'world.skyreach.cloudspire-lair-reached';
const METEOR_FIELD_LAIR_FLAG = 'world.skyreach.meteor-field-lair-reached';
const SKY_RUINS_LAIR_FLAG = 'world.skyreach.sky-ruins-lair-reached';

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

function tileOf(mapRecord: RuntimeMapRecord, objectId: string): [number, number] {
  const object = mapRecord.objects.find((candidate) => candidate.id === objectId);
  if (object === undefined) throw new Error(`Missing object ${objectId}.`);
  return [Math.floor(object.x / 16), Math.floor(object.y / 16)];
}

function reachableFrom(
  mapRecord: RuntimeMapRecord,
  anchorId: string,
): Set<string> {
  const entry = mapRecord.spawns.find((spawn) => spawn.anchorId === anchorId);
  if (entry === undefined) throw new Error(`Missing anchor ${anchorId}.`);
  const seen = new Set([`${entry.tileX},${entry.tileY}`]);
  const queue: Array<[number, number]> = [[entry.tileX, entry.tileY]];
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

function reaches(mapRecord: RuntimeMapRecord, anchorId: string, objectId: string): boolean {
  const [x, y] = tileOf(mapRecord, objectId);
  return reachableFrom(mapRecord, anchorId).has(`${x},${y}`);
}

describe('Skyreach Spires maps and sites', () => {
  it('authors the four sub-areas and two service interiors with their accepted sites', async () => {
    const expected: Record<
      string,
      { subAreaId: string; environment: string; sites: string[] }
    > = {
      'cloudspire-observatory': {
        subAreaId: 'cloudspire-observatory',
        environment: 'town',
        sites: ['waypoint', 'shop', 'healing-service', 'poi'],
      },
      cloudspire: {
        subAreaId: 'cloudspire',
        environment: 'field',
        sites: ['waypoint', 'lair', 'poi', 'landmark', 'field-healing-point'],
      },
      'meteor-field': {
        subAreaId: 'meteor-field',
        environment: 'field',
        sites: ['waypoint', 'lair', 'poi'],
      },
      'sky-ruins': {
        subAreaId: 'sky-ruins',
        environment: 'field',
        sites: ['waypoint', 'lair', 'poi', 'route-stone'],
      },
      'cloudspire-observatory-shop': {
        subAreaId: 'cloudspire-observatory-shop',
        environment: 'interior',
        sites: ['shop'],
      },
      'cloudspire-observatory-healing': {
        subAreaId: 'cloudspire-observatory-healing',
        environment: 'interior',
        sites: ['healing-service'],
      },
    };
    for (const id of SKYREACH_MAPS) {
      const record = await map(id);
      const { sites, ...facts } = expected[id]!;
      expect(record, id).toMatchObject({
        id,
        zoneId: 'skyreach',
        ...facts,
      });
      expect(siteKinds(record), id).toEqual(expect.arrayContaining(sites));
    }
    for (const id of SKYREACH_MAPS) {
      const hasGym = (await map(id)).objects.some(
        (object) => object.kind === 'site' && object.siteKind === 'gym',
      );
      expect(hasGym, id).toBe(id === 'cloudspire-observatory');
    }
  });

  it('places the three lairs, four waypoints, route stone, field heal, and landmark', async () => {
    const maps = await Promise.all(SKYREACH_MAPS.map((id) => map(id)));
    const sites = maps.flatMap((record) =>
      record.objects.flatMap((object) => (object.kind === 'site' ? [object] : [])),
    );
    expect(
      sites.filter((site) => site.siteKind === 'lair').map((site) => site.id).sort(),
    ).toEqual([...LAIRS].sort());
    expect(
      sites.filter((site) => site.siteKind === 'waypoint').map((site) => site.id).sort(),
    ).toEqual([...WAYPOINTS].sort());
    expect(sites.find((site) => site.id === 'sky-ruins-route-stone')).toMatchObject({
      id: 'sky-ruins-route-stone',
      siteKind: 'route-stone',
      interactionId: 'sky-ruins-route-stone',
    });
    expect(sites.find((site) => site.id === 'cloudspire-field-heal')).toMatchObject({
      id: 'cloudspire-field-heal',
      siteKind: 'field-healing-point',
      interactionId: 'cloudspire-field-heal',
    });
    expect(sites.find((site) => site.id === 'cloudspire-landmark')).toMatchObject({
      id: 'cloudspire-landmark',
      siteKind: 'landmark',
    });
  });

  it('connects the Observatory hub to all three wild sub-areas and its service interiors', async () => {
    const hub = await map('cloudspire-observatory');
    for (const [subArea, targetAnchor] of [
      ['cloudspire', 'cloudspire-from-cloudspire-observatory'],
      ['meteor-field', 'meteor-field-from-cloudspire-observatory'],
      ['sky-ruins', 'sky-ruins-from-cloudspire-observatory'],
    ] as const) {
      expect(
        hub.objects.some(
          (object) =>
            object.kind === 'transition' &&
            object.id === `cloudspire-observatory-to-${subArea}` &&
            object.target.zoneId === 'skyreach' &&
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
            object.id === `${subArea}-to-cloudspire-observatory` &&
            object.target.zoneId === 'skyreach' &&
            object.target.subAreaId === 'cloudspire-observatory' &&
            object.target.anchorId === `cloudspire-observatory-from-${subArea}`,
        ),
        subArea,
      ).toBe(true);
      expect(
        hub.spawns.some(
          (spawn) => spawn.anchorId === `cloudspire-observatory-from-${subArea}`,
        ),
      ).toBe(true);
      expect(wild.spawns.some((spawn) => spawn.anchorId === targetAnchor)).toBe(true);
    }
    for (const [subArea, anchor] of [
      ['cloudspire-observatory-shop', 'cloudspire-observatory-shop-entry'],
      ['cloudspire-observatory-healing', 'cloudspire-observatory-healing-entry'],
    ] as const) {
      expect(
        hub.objects.some(
          (object) =>
            object.kind === 'transition' &&
            object.target.zoneId === 'skyreach' &&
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
            object.target.zoneId === 'skyreach' &&
            object.target.subAreaId === 'cloudspire-observatory',
        ),
        subArea,
      ).toBe(true);
    }
  });

  it('links the Observatory to Frostveil (R19) and Spireward (R21) in both directions', async () => {
    const routes = [
      {
        sourceMap: 'cloudspire-observatory',
        sourceId: 'cloudspire-observatory-to-snowbound-ruins',
        target: {
          zoneId: 'frostveil',
          subAreaId: 'snowbound-ruins',
          anchorId: 'snowbound-ruins-from-cloudspire-observatory',
        },
        reverseMap: 'snowbound-ruins',
        reverseId: 'snowbound-ruins-to-cloudspire-observatory',
        reverseTarget: {
          zoneId: 'skyreach',
          subAreaId: 'cloudspire-observatory',
          anchorId: 'cloudspire-observatory-from-snowbound-ruins',
        },
        arrivalOnSource: 'cloudspire-observatory-from-snowbound-ruins',
        arrivalOnReverse: 'snowbound-ruins-from-cloudspire-observatory',
      },
      {
        sourceMap: 'cloudspire-observatory',
        sourceId: 'cloudspire-observatory-to-pass',
        target: {
          zoneId: 'spireward',
          subAreaId: 'pass',
          anchorId: 'pass-from-cloudspire-observatory',
        },
        reverseMap: 'pass',
        reverseId: 'pass-to-cloudspire-observatory',
        reverseTarget: {
          zoneId: 'skyreach',
          subAreaId: 'cloudspire-observatory',
          anchorId: 'cloudspire-observatory-from-pass',
        },
        arrivalOnSource: 'cloudspire-observatory-from-pass',
        arrivalOnReverse: 'pass-from-cloudspire-observatory',
      },
    ] as const;
    for (const route of routes) {
      const source = await map(route.sourceMap);
      const reverse = await map(route.reverseMap);
      expect(
        source.objects.find(
          (object) => object.kind === 'transition' && object.id === route.sourceId,
        ),
        route.sourceId,
      ).toMatchObject({ kind: 'transition', target: route.target });
      expect(
        reverse.objects.find(
          (object) => object.kind === 'transition' && object.id === route.reverseId,
        ),
        route.reverseId,
      ).toMatchObject({ kind: 'transition', target: route.reverseTarget });
      expect(source.spawns.some((spawn) => spawn.anchorId === route.arrivalOnSource)).toBe(
        true,
      );
      expect(reverse.spawns.some((spawn) => spawn.anchorId === route.arrivalOnReverse)).toBe(
        true,
      );
      expect(reaches(source, `${route.sourceMap}-entry`, route.sourceId)).toBe(true);
    }
    expect(
      reaches(await map('snowbound-ruins'), 'snowbound-ruins-entry', 'snowbound-ruins-to-cloudspire-observatory'),
    ).toBe(true);
    expect(
      reaches(await map('pass'), 'pass-entry', 'pass-to-cloudspire-observatory'),
    ).toBe(true);

    const mapIds = new Set(session.listMapIds());
    for (const id of SKYREACH_MAPS) {
      for (const object of (await map(id)).objects) {
        if (object.kind !== 'transition') continue;
        expect(mapIds.has(object.target.subAreaId), object.id).toBe(true);
      }
    }
  });

  it('keeps every non-gated site reachable and gates the far lairs behind abilities', async () => {
    const hub = await map('cloudspire-observatory');
    for (const id of [
      'cloudspire-observatory-waypoint',
      'cloudspire-observatory-shop',
      'cloudspire-observatory-healing-service',
      'cloudspire-observatory-dome',
    ]) {
      expect(reaches(hub, 'cloudspire-observatory-entry', id), id).toBe(true);
    }

    const cloudspire = await map('cloudspire');
    for (const id of ['cloudspire-landmark', 'cloudspire-field-heal', 'cloudspire-foot-site', 'cloudspire-climb-gate']) {
      expect(reaches(cloudspire, 'cloudspire-from-cloudspire-observatory', id), id).toBe(true);
    }
    expect(reaches(cloudspire, 'cloudspire-from-cloudspire-observatory', 'cloudspire-lair')).toBe(false);
    expect(reaches(cloudspire, 'cloudspire-from-climb', 'cloudspire-lair')).toBe(true);
    expect(reaches(cloudspire, 'cloudspire-from-climb', 'cloudspire-waypoint')).toBe(true);

    const meteor = await map('meteor-field');
    for (const id of ['meteor-field-crater-site', 'meteor-field-scar-site', 'meteor-field-glide-gate']) {
      expect(reaches(meteor, 'meteor-field-from-cloudspire-observatory', id), id).toBe(true);
    }
    expect(reaches(meteor, 'meteor-field-from-cloudspire-observatory', 'meteor-field-lair')).toBe(false);
    expect(reaches(meteor, 'meteor-field-from-glide', 'meteor-field-lair')).toBe(true);
    expect(reaches(meteor, 'meteor-field-from-glide', 'meteor-field-waypoint')).toBe(true);

    const ruins = await map('sky-ruins');
    for (const id of ['sky-ruins-route-stone', 'sky-ruins-arch-site', 'sky-ruins-glide-gate']) {
      expect(reaches(ruins, 'sky-ruins-from-cloudspire-observatory', id), id).toBe(true);
    }
    expect(reaches(ruins, 'sky-ruins-from-cloudspire-observatory', 'sky-ruins-lair')).toBe(false);
    expect(reaches(ruins, 'sky-ruins-from-glide', 'sky-ruins-lair')).toBe(true);
    expect(reaches(ruins, 'sky-ruins-from-glide', 'sky-ruins-waypoint')).toBe(true);
  });

  it('gates the Cloudspire lair behind Climb and the far lairs behind Glide', async () => {
    for (const [mapId, gateId, ability, tripName] of [
      ['cloudspire', 'cloudspire-climb-gate', 'climb', 'climb'],
      ['meteor-field', 'meteor-field-glide-gate', 'glide', 'glide'],
      ['sky-ruins', 'sky-ruins-glide-gate', 'glide', 'glide'],
    ] as const) {
      const record = await map(mapId);
      expect(record.objects.find((object) => object.id === gateId), gateId).toMatchObject({
        kind: 'prop',
        blocks: false,
        hiddenWhenFlag: `world.${ability}.complete`,
        interactionId: gateId,
      });
      expect(await interaction(gateId), gateId).toMatchObject({
        event: 'interact',
        condition: { not: { fieldAbility: ability } },
        scriptId: `${gateId}-script`,
        target: {
          kind: 'object',
          objectId: gateId,
          site: { zoneId: 'skyreach', subAreaId: mapId },
        },
      });
      for (const [transitionId, anchor] of [
        [`${mapId}-${tripName}-up`, `${mapId}-from-${tripName}`],
        [`${mapId}-${tripName}-down`, `${mapId}-${tripName}-foot`],
      ] as const) {
        expect(record.objects.find((object) => object.id === transitionId), transitionId).toMatchObject({
          kind: 'transition',
          visibleWhenFlag: `world.${ability}.complete`,
          target: {
            zoneId: 'skyreach',
            subAreaId: mapId,
            anchorId: anchor,
          },
        });
        expect(record.spawns.some((spawn) => spawn.anchorId === anchor), anchor).toBe(true);
      }
    }

    for (const [id, objectId, subAreaId, ability, flagId] of [
      ['cloudspire-lair-gate', 'cloudspire-lair', 'cloudspire', 'climb', CLOUDSPIRE_LAIR_FLAG],
      ['meteor-field-lair-gate', 'meteor-field-lair', 'meteor-field', 'glide', METEOR_FIELD_LAIR_FLAG],
      ['sky-ruins-lair-gate', 'sky-ruins-lair', 'sky-ruins', 'glide', SKY_RUINS_LAIR_FLAG],
    ] as const) {
      expect(await interaction(id), id).toMatchObject({
        event: 'enter',
        condition: { fieldAbility: ability },
        scriptId: `${id.replace(/-gate$/, '')}-script`,
        effects: [{ setFlag: flagId }],
        target: {
          kind: 'object',
          objectId,
          site: { zoneId: 'skyreach', subAreaId },
        },
      });
    }
  });
});

describe('Skyreach Spires wild appearances', () => {
  it('authors every appearance at its accepted spawn-node count and resolves all gates', async () => {
    const appearances = (await session.listZoneAppearances()).filter(
      (appearance) => appearance.zoneId === 'skyreach',
    );
    expect(appearances).toHaveLength(82);
    expect(
      appearances.filter((appearance) => appearance.placement === 'primary'),
    ).toHaveLength(26);
    expect(
      appearances.filter((appearance) => appearance.placement === 'secondary'),
    ).toHaveLength(56);
    expect(
      appearances.reduce(
        (total, appearance) => total + appearance.activeSpawnRange.max,
        0,
      ),
    ).toBe(473);

    const maps = (
      await Promise.all(
        [...session.listMapIds()].sort().map((id) => session.getMap(id)),
      )
    ).filter((record) => record.zoneId === 'skyreach');
    const wildNodes = maps.flatMap((record) =>
      record.spawns
        .filter((spawn) => spawn.role === 'wild')
        .map((spawn) => ({ map: record, spawn })),
    );
    expect(wildNodes).toHaveLength(473);
    expect(
      Object.fromEntries(
        WILD_MAPS.map((id) => [
          id,
          wildNodes.filter(({ map: record }) => record.id === id).length,
        ]),
      ),
    ).toEqual({ cloudspire: 191, 'meteor-field': 110, 'sky-ruins': 172 });
    const appearanceIds = new Set(appearances.map((appearance) => appearance.id));
    const appearanceById: Record<string, ZoneAppearanceRecord> = {};
    for (const appearance of appearances) appearanceById[appearance.id] = appearance;
    for (const { map: record, spawn } of wildNodes) {
      expect(record.zoneId).toBe('skyreach');
      expect(appearanceIds.has(spawn.referenceId!)).toBe(true);
    }
    for (const appearance of appearances) {
      const count = wildNodes.filter(
        ({ spawn }) => spawn.referenceId === appearance.id,
      ).length;
      expect(count, appearance.id).toBe(appearance.activeSpawnRange.max);
    }

    // The high-country habitats sit on the Cloudspire, the open grass on the
    // Meteor Field, and the ruins and woods on the Sky Ruins; the sky-peak
    // appearance pool is shared across all three wild sub-areas.
    for (const [habitats, mapId] of [
      [
        [
          'mountain_highlands_canyon_badlands',
          'snowfield_glacier_frozen_lake',
          'cave_cavern_crystal_magnetic',
        ],
        'cloudspire',
      ],
      [['grassland_prairie_savanna'], 'meteor-field'],
      [['ruins_ancient_sites', 'forest'], 'sky-ruins'],
    ] as const) {
      for (const appearance of appearances.filter((candidate) =>
        (habitats as readonly string[]).includes(candidate.habitatId),
      )) {
        const mapsUsed = new Set(
          wildNodes
            .filter(({ spawn }) => spawn.referenceId === appearance.id)
            .map(({ map: record }) => record.id),
        );
        expect(mapsUsed, appearance.id).toEqual(new Set([mapId]));
      }
    }
    for (const mapId of WILD_MAPS) {
      const skyNodes = wildNodes.filter(
        ({ map: record, spawn }) =>
          record.id === mapId &&
          appearanceById[spawn.referenceId!]!.habitatId === 'sky_peak_cloud_space',
      );
      expect(skyNodes.length, mapId).toBeGreaterThan(0);
    }

    const entries = await Promise.all(
      [...new Set(appearances.map((appearance) => appearance.entryId))].map((id) =>
        session.getWildEntry(id),
      ),
    );
    const entryById: Record<string, WildEntryRecord> = {};
    for (const entry of entries) entryById[entry.id] = entry;
    const zone = await session.getZone('skyreach');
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

describe('Skyreach Spires services and waypoints', () => {
  it('binds the T4 Observatory research shop, healing service, and Cloudspire field heal', async () => {
    const shop = services.shops['shop-cloudspire-observatory'];
    expect(shop).toMatchObject({
      id: 'shop-cloudspire-observatory',
      tier: 'T4',
      restock: 'unlimited',
      site: {
        zoneId: 'skyreach',
        subAreaId: 'cloudspire-observatory-shop',
        objectId: 'cloudspire-observatory-shopkeeper',
      },
    });
    expect(shop?.stock.length).toBe(566);
    const stockItems = new Set(shop?.stock.map((entry) => entry.itemId));
    expect(stockItems.has('poke-ball')).toBe(true);
    expect(stockItems.has('ultra-ball')).toBe(true);
    expect(stockItems.has('beast-ball')).toBe(true);
    expect(stockItems.has('dream-ball')).toBe(true);
    expect(stockItems.has('tm-acid-spray')).toBe(true);
    expect(stockItems.has('ability-capsule')).toBe(true);
    expect(stockItems.has('ability-patch')).toBe(true);
    for (const mint of [
      'adamant-mint',
      'bold-mint',
      'brave-mint',
      'calm-mint',
      'careful-mint',
      'gentle-mint',
      'hasty-mint',
      'impish-mint',
      'jolly-mint',
      'lax-mint',
      'lonely-mint',
      'mild-mint',
      'modest-mint',
      'naive-mint',
      'naughty-mint',
      'quiet-mint',
      'rash-mint',
      'relaxed-mint',
      'sassy-mint',
      'serious-mint',
      'timid-mint',
    ]) {
      expect(stockItems.has(mint), mint).toBe(true);
    }
    expect(stockItems.has('fast-ball')).toBe(false);
    expect(
      shop?.stock.every((entry) => entry.buyPrice > 0 && entry.sellPrice > 0),
    ).toBe(true);

    expect(await interaction('cloudspire-observatory-shop')).toMatchObject({
      target: { kind: 'npc', castId: 'cloudspire-observatory-shopkeeper' },
      event: 'interact',
      handlerId: 'world.shop',
    });
    expect(await interaction('cloudspire-observatory-healing')).toMatchObject({
      target: { kind: 'npc', castId: 'cloudspire-observatory-healer' },
      event: 'interact',
      handlerId: 'world.heal',
    });
    expect(await interaction('cloudspire-field-heal')).toMatchObject({
      target: {
        kind: 'object',
        objectId: 'cloudspire-field-heal',
        site: { zoneId: 'skyreach', subAreaId: 'cloudspire' },
      },
      event: 'enter',
      handlerId: 'world.field-heal',
    });

    const hub = await map('cloudspire-observatory');
    expect(
      hub.objects.some(
        (object) =>
          object.kind === 'site' &&
          object.id === 'cloudspire-observatory-healing-service' &&
          object.siteKind === 'healing-service',
      ),
    ).toBe(true);
    expect(
      hub.objects.some(
        (object) =>
          object.kind === 'site' &&
          object.id === 'cloudspire-observatory-shop' &&
          object.siteKind === 'shop',
      ),
    ).toBe(true);
    const shopHome = await map('cloudspire-observatory-shop');
    expect(
      shopHome.objects.some(
        (object) =>
          object.kind === 'npc' && object.id === 'cloudspire-observatory-shopkeeper',
      ),
    ).toBe(true);
    const healingHome = await map('cloudspire-observatory-healing');
    expect(
      healingHome.objects.some(
        (object) =>
          object.kind === 'npc' && object.id === 'cloudspire-observatory-healer',
      ),
    ).toBe(true);
  });

  it('rejects a T4 Observatory shop price that drifts from the item economy', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'design/shops.json'), (shops) => {
      const shop = shops.records.find(
        (record: { id: string }) => record.id === 'shop-cloudspire-observatory',
      );
      const capsule = shop.stock.find(
        (entry: { itemId: string }) => entry.itemId === 'ability-capsule',
      );
      // Internally consistent (sell is half of buy) but off the item economy.
      capsule.buyPrice = 2;
      capsule.sellPrice = 1;
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'SERVICE-STOCK-PRICE',
      expect.stringContaining('design/shops.json.records.shop-cloudspire-observatory'),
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

  it('keys the Sky Ruins route stone and all three gated lairs to declared flags', async () => {
    expect(await interaction('sky-ruins-route-stone')).toMatchObject({
      target: {
        kind: 'object',
        objectId: 'sky-ruins-route-stone',
        site: { zoneId: 'skyreach', subAreaId: 'sky-ruins' },
      },
      event: 'enter',
      scriptId: 'sky-ruins-route-stone-script',
      effects: [{ setFlag: ROUTE_READ_FLAG }],
    });
    for (const id of [
      ROUTE_READ_FLAG,
      CLOUDSPIRE_LAIR_FLAG,
      METEOR_FIELD_LAIR_FLAG,
      SKY_RUINS_LAIR_FLAG,
    ]) {
      expect(await flag(id)).toMatchObject({ id, owner: 'world', initial: false });
    }
  });
});

describe('Skyreach Spires supporting cast', () => {
  it('authors Nim and Mica at exactly the accepted supporting-state cap', async () => {
    const nim = await session.getRecord(QUEST_FAMILY_IDS.cast, 'nim', castEntrySchema);
    const mica = await session.getRecord(QUEST_FAMILY_IDS.cast, 'mica', castEntrySchema);
    expect(nim).toMatchObject({
      kind: 'supporting',
      supportingRole: 'zone-local',
      scriptId: 'nim-talk-script',
    });
    expect(mica).toMatchObject({
      kind: 'supporting',
      supportingRole: 'site-resident',
      scriptId: 'mica-talk-script',
    });

    const nimScript = await session.getRecord(
      QUEST_FAMILY_IDS.dialogue,
      'nim-talk-script',
      dialogueScriptSchema,
    );
    const micaScript = await session.getRecord(
      QUEST_FAMILY_IDS.dialogue,
      'mica-talk-script',
      dialogueScriptSchema,
    );
    expect(nimScript.variants.map((variant) => variant.id).sort()).toEqual([
      'base',
      'mystery',
      'request',
      'world',
    ]);
    expect(micaScript.variants.map((variant) => variant.id).sort()).toEqual([
      'base',
      'changed',
    ]);
    for (const script of [nimScript, micaScript]) {
      expect(script.variants.at(-1)?.id).toBe('base');
      expect(script.variants.at(-1)?.condition).toBeUndefined();
      for (const variant of script.variants) {
        if (variant.id === 'base') continue;
        expect(variant.condition).toBeDefined();
        const text = JSON.stringify(variant.condition);
        expect(text).not.toContain('badgeAtLeast');
      }
    }
    const nimConditions = Object.fromEntries(
      nimScript.variants
        .filter((variant) => variant.id !== 'base')
        .map((variant) => [variant.id, variant.condition]),
    );
    expect(nimConditions).toEqual({
      request: {
        questStatus: 'side.the-standing-stars',
        status: 'active',
      },
      mystery: {
        questStatus: 'side.the-answering-shell',
        status: 'active',
      },
      world: {
        any: [
          { questStatus: 'side.the-standing-stars', status: 'complete' },
          { questStatus: 'side.the-answering-shell', status: 'complete' },
        ],
      },
    });
    expect(
      micaScript.variants.find((variant) => variant.id === 'changed')?.condition,
    ).toEqual({
      any: [
        {
          all: [
            { questStatus: 'side.the-answering-shell', status: 'active' },
            { flag: ROUTE_READ_FLAG },
          ],
        },
        { questStatus: 'side.the-answering-shell', status: 'complete' },
      ],
    });

    for (const id of ['nim', 'mica']) {
      expect(await interaction(`${id}-talk`)).toMatchObject({
        target: { kind: 'npc', castId: id },
        event: 'interact',
        scriptId: `${id}-talk-script`,
      });
    }
    for (const id of [
      'cloudspire-observatory-shopkeeper',
      'cloudspire-observatory-healer',
    ]) {
      expect(
        await session.getRecord(QUEST_FAMILY_IDS.cast, id, castEntrySchema),
      ).toMatchObject({
        kind: 'one-off',
        scriptId: `${id}-script`,
      });
    }
  });
});

describe('Skyreach Spires ordinary trainers', () => {
  it('places eight T4 ordinary trainers with class sprites, bindings, and rematch flags', async () => {
    const placements = (await placementRecords()).filter(
      (placement) => placement.zoneId === 'skyreach',
    );
    expect(placements.map((placement) => placement.id).sort()).toEqual(
      [...TRAINER_PLACEMENT_IDS].sort(),
    );
    const maps = await Promise.all(SKYREACH_MAPS.map((id) => map(id)));
    const objectsByMap = new Map(
      maps.map((record) => [`${record.zoneId}/${record.subAreaId}`, record.objects]),
    );
    for (const placement of placements) {
      expect(placement).toMatchObject({
        zoneId: 'skyreach',
        tier: 'T4',
        objectId: placement.id,
      });
      expect(trainers.classes[placement.trainerClassId]).toBeDefined();
      expect(
        trainers.rosters[trainerRosterKey(placement.trainerClassId, 'T4', 'base')],
      ).toBeDefined();
      expect(
        trainers.rosters[
          trainerRosterKey(placement.trainerClassId, 'T4', 'rematch')
        ],
      ).toBeDefined();
      const objects = objectsByMap.get(`skyreach/${placement.subAreaId}`);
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
          site: { zoneId: 'skyreach', subAreaId: placement.subAreaId },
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
      (placement) => placement.zoneId === 'skyreach',
    );
    const snapshot = buildSaveFixture(content);
    for (const placement of placements) {
      const base = selectOrdinaryTrainerRoster({
        catalog: trainers,
        snapshot,
        placementId: placement.id,
        classId: placement.trainerClassId,
        tier: placement.tier,
        zoneBandHigh: 58,
      });
      expect(base, placement.id).toMatchObject({
        variant: 'base',
        level: ordinaryTrainerLevel(58, 'base'),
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
          zoneBandHigh: 58,
        }),
      ).toBeNull();
      const rested = restAtHealingPoint(
        defeated,
        game.progression,
        {
          zoneId: 'skyreach',
          subAreaId: 'cloudspire-observatory',
          anchorId: 'cloudspire-observatory-healing-door',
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
          zoneBandHigh: 58,
        }),
        placement.id,
      ).toMatchObject({
        variant: 'rematch',
        level: 58,
        roster: { id: `${placement.trainerClassId}/T4/rematch` },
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
      zoneBandHigh: 58,
    });
    expect(base).not.toBeNull();
    const baseInit = buildClassTrainerBattleInit({
      battleId: 'skyreach-base',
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
    expect(baseInit?.opponent.party.every((member) => member.level === 56)).toBe(true);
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
        zoneId: 'skyreach',
        subAreaId: 'cloudspire-observatory',
        anchorId: 'cloudspire-observatory-healing-door',
      },
      { refreshFlags: [flags.rematch] },
    );
    const rematch = selectOrdinaryTrainerRoster({
      catalog: trainers,
      snapshot: rested.snapshot,
      placementId: record.id,
      classId: record.trainerClassId,
      tier: record.tier,
      zoneBandHigh: 58,
    });
    expect(rematch).not.toBeNull();
    const rematchInit = buildClassTrainerBattleInit({
      battleId: 'skyreach-rematch',
      save: rested.snapshot,
      trainerName: trainers.classes[record.trainerClassId]!.name,
      roster: rematch!.roster,
      level: rematch!.level,
      aiTier: 'trainer',
      game,
      content: battleContent,
    });
    expect(rematchInit?.opponent.party.every((member) => member.level === 58)).toBe(true);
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

describe('Skyreach Spires ticket boundaries', () => {
  it('carries only the accepted Skyreach stories, gym, field task, rival battle, and trainer class', async () => {
    const questIds = session.listRecordIds(QUEST_FAMILY_IDS.quests);
    const quests = await Promise.all(
      questIds.map((id) => session.getRecord(QUEST_FAMILY_IDS.quests, id, questSchema)),
    );
    expect(
      quests
        .filter((quest) => 'zoneId' in quest && quest.zoneId === 'skyreach')
        .map((quest) => quest.id)
        .sort(),
    ).toEqual(['side.the-answering-shell', 'side.the-standing-stars']);
    expect(
      (await session.listGyms())
        .filter((gym) => gym.zoneId === 'skyreach')
        .map((gym) => gym.id),
    ).toEqual(['gym-cloudspire']);
    expect(
      Object.values(services.fieldTasks).every(
        (task) => task.zoneId !== 'skyreach',
      ),
    ).toBe(true);
    expect(await session.listRecordIds('trainer-classes')).toHaveLength(12);
    expect(await session.listRivalBattles()).toHaveLength(5);
    expect(
      (await session.listRivalBattles()).filter(
        (battle) => battle.zoneId === 'skyreach',
      ),
    ).toEqual([]);
  });
});
