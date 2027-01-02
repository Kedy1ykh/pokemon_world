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
import { cleanupTempDirs } from './support/content-fixtures';
import { buildSaveFixture } from './support/save-fixture';
import {
  loadProductionSaveContent,
  type ProductionSaveContent,
} from './support/save-content';

const FROSTVEIL_MAPS = [
  'ice-fishing-town',
  'aurora-spire',
  'ice-caves',
  'snowbound-ruins',
  'ice-fishing-town-shop',
  'ice-fishing-town-healing',
] as const;

const LAIRS = ['aurora-spire-lair', 'ice-caves-lair', 'snowbound-ruins-lair'];
const WAYPOINTS = [
  'ice-fishing-town-waypoint',
  'aurora-spire-waypoint',
  'ice-caves-waypoint',
  'snowbound-ruins-waypoint',
];
const TRAINER_PLACEMENT_IDS = [
  'frostveil-angler-1',
  'frostveil-tinker-1',
  'frostveil-ridgewalker-1',
  'frostveil-shrine-pilgrim-1',
  'frostveil-field-naturalist-1',
  'frostveil-relic-collector-1',
  'frostveil-duelist-1',
  'frostveil-storyteller-1',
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
  return records.filter((record) => record.zoneId === 'frostveil');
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

describe('Frostveil maps and sites', () => {
  it('authors the four sub-areas and two service interiors with their accepted sites', async () => {
    const expected: Record<
      string,
      { subAreaId: string; environment: string; sites: string[] }
    > = {
      'ice-fishing-town': {
        subAreaId: 'ice-fishing-town',
        environment: 'town',
        sites: ['waypoint', 'shop', 'healing-service', 'poi'],
      },
      'aurora-spire': {
        subAreaId: 'aurora-spire',
        environment: 'field',
        sites: ['waypoint', 'lair', 'poi', 'landmark', 'field-healing-point'],
      },
      'ice-caves': {
        subAreaId: 'ice-caves',
        environment: 'field',
        sites: ['waypoint', 'lair', 'poi'],
      },
      'snowbound-ruins': {
        subAreaId: 'snowbound-ruins',
        environment: 'field',
        sites: ['waypoint', 'lair', 'poi', 'route-stone'],
      },
      'ice-fishing-town-shop': {
        subAreaId: 'ice-fishing-town-shop',
        environment: 'interior',
        sites: ['shop'],
      },
      'ice-fishing-town-healing': {
        subAreaId: 'ice-fishing-town-healing',
        environment: 'interior',
        sites: ['healing-service'],
      },
    };
    for (const id of FROSTVEIL_MAPS) {
      const record = await map(id);
      const { sites, ...facts } = expected[id]!;
      expect(record, id).toMatchObject({
        id,
        zoneId: 'frostveil',
        ...facts,
      });
      expect(siteKinds(record), id).toEqual(expect.arrayContaining(sites));
    }
    for (const id of FROSTVEIL_MAPS) {
      const hasGym = (await map(id)).objects.some(
        (object) => object.kind === 'site' && object.siteKind === 'gym',
      );
      expect(hasGym, id).toBe(id === 'ice-fishing-town');
    }
  });

  it('places the three lairs, four waypoints, route stone, landmark, and field heal', async () => {
    const maps = await Promise.all(FROSTVEIL_MAPS.map((id) => map(id)));
    const sites = maps.flatMap((record) =>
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
    expect(sites.find((site) => site.id === 'snowbound-ruins-route-stone')).toMatchObject({
      id: 'snowbound-ruins-route-stone',
      siteKind: 'route-stone',
      interactionId: 'snowbound-ruins-route-stone',
    });
    expect(sites.find((site) => site.id === 'aurora-spire-landmark')).toMatchObject({
      id: 'aurora-spire-landmark',
      siteKind: 'landmark',
      interactionId: 'aurora-spire-landmark',
    });
    expect(sites.find((site) => site.id === 'aurora-spire-field-heal')).toMatchObject({
      id: 'aurora-spire-field-heal',
      siteKind: 'field-healing-point',
      interactionId: 'aurora-spire-field-heal',
    });
  });

  it('gates the Aurora Spire lair behind Climb while the foot stays open', async () => {
    const aurora = await map('aurora-spire');
    const gate = aurora.objects.find(
      (object) => object.id === 'aurora-spire-glacier-gate',
    );
    expect(gate).toMatchObject({
      kind: 'prop',
      blocks: false,
      hiddenWhenFlag: 'world.climb.complete',
      interactionId: 'aurora-spire-glacier-gate',
    });
    expect(
      aurora.objects.some(
        (object) => object.kind === 'site' && object.id === 'aurora-spire-lair',
      ),
    ).toBe(true);
    const gateInteraction = await interaction('aurora-spire-glacier-gate');
    expect(gateInteraction.handlerId).toBeUndefined();
    expect(gateInteraction).toMatchObject({
      condition: { not: { fieldAbility: 'climb' } },
      target: {
        kind: 'object',
        objectId: 'aurora-spire-glacier-gate',
        site: { zoneId: 'frostveil', subAreaId: 'aurora-spire' },
      },
    });
    expect(await interaction('aurora-spire-lair-gate')).toMatchObject({
      event: 'enter',
      condition: { fieldAbility: 'climb' },
      scriptId: 'aurora-spire-lair-script',
      target: {
        kind: 'object',
        objectId: 'aurora-spire-lair',
        site: { zoneId: 'frostveil', subAreaId: 'aurora-spire' },
      },
    });
    for (const [transitionName, anchor] of [
      ['aurora-spire-to-upper-shelves', 'aurora-spire-upper-landing'],
      ['aurora-spire-from-upper-shelves', 'aurora-spire-lower-landing'],
    ] as const) {
      const transition = aurora.objects.find(
        (object) =>
          object.kind === 'transition' && object.id === transitionName,
      );
      expect(transition, transitionName).toMatchObject({
        visibleWhenFlag: 'world.climb.complete',
        target: {
          zoneId: 'frostveil',
          subAreaId: 'aurora-spire',
          anchorId: anchor,
        },
      });
      expect(
        aurora.spawns.some((spawn) => spawn.anchorId === anchor),
        anchor,
      ).toBe(true);
    }

    // Without Climb the upper shelf has no walkable link from the entry:
    // the moat surrounds it and the two shelf transitions stay hidden.
    const withoutClimb = reachableTiles(aurora, 'aurora-spire-entry');
    const lair = aurora.objects.find(
      (object) => object.kind === 'site' && object.id === 'aurora-spire-lair',
    )!;
    expect(withoutClimb.has(`${lair.x / 16},${lair.y / 16}`)).toBe(false);
    for (const id of ['aurora-spire-field-heal', 'aurora-spire-landmark']) {
      const site = aurora.objects.find(
        (object) => object.kind === 'site' && object.id === id,
      )!;
      expect(withoutClimb.has(`${site.x / 16},${site.y / 16}`), id).toBe(true);
    }
  });

  it('links the town to its three wild sub-areas and Snowbound Ruins to Glimmerwood as R4', async () => {
    const town = await map('ice-fishing-town');
    for (const [subArea, targetAnchor, returnAnchor] of [
      ['aurora-spire', 'aurora-spire-entry', 'ice-fishing-town-from-aurora-spire'],
      ['ice-caves', 'ice-caves-entry', 'ice-fishing-town-from-ice-caves'],
      ['snowbound-ruins', 'snowbound-ruins-entry', 'ice-fishing-town-from-snowbound-ruins'],
    ] as const) {
      const outbound = town.objects.find(
        (object) =>
          object.kind === 'transition' &&
          object.target.zoneId === 'frostveil' &&
          object.target.subAreaId === subArea,
      );
      expect(outbound, subArea).toMatchObject({
        target: { anchorId: targetAnchor },
      });
      const targetMap = await map(subArea);
      expect(
        targetMap.spawns.some((spawn) => spawn.anchorId === targetAnchor),
        targetAnchor,
      ).toBe(true);
      expect(
        targetMap.objects.some(
          (object) =>
            object.kind === 'transition' &&
            object.target.zoneId === 'frostveil' &&
            object.target.subAreaId === 'ice-fishing-town' &&
            object.target.anchorId === returnAnchor,
        ),
        `${subArea} return`,
      ).toBe(true);
      expect(
        town.spawns.some((spawn) => spawn.anchorId === returnAnchor),
        returnAnchor,
      ).toBe(true);
    }
    for (const [subArea, interior] of [
      ['shop', 'ice-fishing-town-shop'],
      ['healing', 'ice-fishing-town-healing'],
    ] as const) {
      expect(
        town.objects.some(
          (object) =>
            object.kind === 'transition' &&
            object.target.zoneId === 'frostveil' &&
            object.target.subAreaId === interior,
        ),
        subArea,
      ).toBe(true);
      const interiorMap = await map(interior);
      expect(
        interiorMap.objects.some(
          (object) =>
            object.kind === 'transition' &&
            object.target.zoneId === 'frostveil' &&
            object.target.subAreaId === 'ice-fishing-town',
        ),
        interior,
      ).toBe(true);
    }

    const snowbound = await map('snowbound-ruins');
    const mossShrines = await map('moss-shrines');
    expect(
      snowbound.objects.find(
        (object) =>
          object.kind === 'transition' &&
          object.id === 'snowbound-ruins-to-moss-shrines',
      ),
    ).toMatchObject({
      target: {
        zoneId: 'glimmerwood',
        subAreaId: 'moss-shrines',
        anchorId: 'moss-shrines-from-snowbound-ruins',
      },
    });
    expect(
      mossShrines.objects.find(
        (object) =>
          object.kind === 'transition' &&
          object.id === 'moss-shrines-to-snowbound-ruins',
      ),
    ).toMatchObject({
      target: {
        zoneId: 'frostveil',
        subAreaId: 'snowbound-ruins',
        anchorId: 'snowbound-ruins-from-moss-shrines',
      },
    });
    expect(
      mossShrines.spawns.some(
        (spawn) => spawn.anchorId === 'moss-shrines-from-snowbound-ruins',
      ),
    ).toBe(true);
    expect(
      snowbound.spawns.some(
        (spawn) => spawn.anchorId === 'snowbound-ruins-from-moss-shrines',
      ),
    ).toBe(true);
  });
});

describe('Frostveil wild appearances', () => {
  it('authors every appearance at its accepted spawn-node count and resolves all gates', async () => {
    const appearances = (await session.listZoneAppearances()).filter(
      (appearance) => appearance.zoneId === 'frostveil',
    );
    const primary = appearances.filter(
      (appearance) => appearance.placement === 'primary',
    );
    const secondary = appearances.filter(
      (appearance) => appearance.placement === 'secondary',
    );
    expect(appearances).toHaveLength(50);
    expect(primary).toHaveLength(30);
    expect(secondary).toHaveLength(20);
    expect(
      primary.reduce(
        (total, appearance) => total + appearance.activeSpawnRange.max,
        0,
      ),
    ).toBe(159);
    expect(
      secondary.reduce(
        (total, appearance) => total + appearance.activeSpawnRange.max,
        0,
      ),
    ).toBe(107);

    const maps = (
      await Promise.all(
        [...session.listMapIds()].sort().map((id) => session.getMap(id)),
      )
    ).filter((record) => record.zoneId === 'frostveil');
    const wildNodes = maps.flatMap((record) =>
      record.spawns
        .filter((spawn) => spawn.role === 'wild')
        .map((spawn) => ({ map: record, spawn })),
    );
    expect(wildNodes).toHaveLength(266);
    const appearanceIds = new Set(appearances.map((appearance) => appearance.id));
    const appearanceById: Record<string, ZoneAppearanceRecord> = {};
    for (const appearance of appearances) appearanceById[appearance.id] = appearance;
    for (const { map: record, spawn } of wildNodes) {
      expect(record.zoneId).toBe('frostveil');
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
    const zone = await session.getZone('frostveil');
    const seen = new Set<string>();
    const species = new Set<string>();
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
          species.add(spawn.speciesId);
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
    expect([...species].sort()).toEqual(
      [...new Set(entries.map((entry) => entry.speciesId))].sort(),
    );
  });
});

describe('Frostveil services and waypoints', () => {
  it('binds the T3 Frostveil shop, healing service, and Aurora Spire field heal', async () => {
    const shop = services.shops['shop-ice-fishing-town'];
    expect(shop).toMatchObject({
      id: 'shop-ice-fishing-town',
      tier: 'T3',
      restock: 'unlimited',
      site: {
        zoneId: 'frostveil',
        subAreaId: 'ice-fishing-town-shop',
        objectId: 'ice-fishing-town-shopkeeper',
      },
    });
    expect(shop?.stock).toHaveLength(535);
    const stockItems = new Set(shop?.stock.map((entry) => entry.itemId));
    expect(stockItems.has('poke-ball')).toBe(true);
    expect(stockItems.has('ultra-ball')).toBe(true);
    expect(stockItems.has('dream-ball')).toBe(true);
    expect(stockItems.has('fast-ball')).toBe(false);
    expect(stockItems.has('friend-ball')).toBe(false);
    expect(
      shop?.stock.every((entry) => entry.buyPrice > 0 && entry.sellPrice > 0),
    ).toBe(true);

    expect(await interaction('ice-fishing-town-shop')).toMatchObject({
      target: { kind: 'npc', castId: 'ice-fishing-town-shopkeeper' },
      event: 'interact',
      handlerId: 'world.shop',
    });
    expect(await interaction('ice-fishing-town-healing')).toMatchObject({
      target: { kind: 'npc', castId: 'ice-fishing-town-healer' },
      event: 'interact',
      handlerId: 'world.heal',
    });
    expect(await interaction('aurora-spire-field-heal')).toMatchObject({
      target: {
        kind: 'object',
        objectId: 'aurora-spire-field-heal',
        site: { zoneId: 'frostveil', subAreaId: 'aurora-spire' },
      },
      event: 'enter',
      handlerId: 'world.field-heal',
    });

    const shopHome = await map('ice-fishing-town-shop');
    expect(
      shopHome.objects.some(
        (object) =>
          object.kind === 'npc' && object.id === 'ice-fishing-town-shopkeeper',
      ),
    ).toBe(true);
    const healingHome = await map('ice-fishing-town-healing');
    expect(
      healingHome.objects.some(
        (object) => object.kind === 'npc' && object.id === 'ice-fishing-town-healer',
      ),
    ).toBe(true);
    const town = await map('ice-fishing-town');
    expect(
      town.objects.some(
        (object) =>
          object.kind === 'site' &&
          object.id === 'ice-fishing-town-shop' &&
          object.siteKind === 'shop',
      ),
    ).toBe(true);
    expect(
      town.objects.some(
        (object) =>
          object.kind === 'site' &&
          object.id === 'ice-fishing-town-healing-service' &&
          object.siteKind === 'healing-service',
      ),
    ).toBe(true);
  });

  it('discovers all four Frostveil waypoints with no ability or quest condition', async () => {
    for (const id of WAYPOINTS) {
      const record = await interaction(id);
      expect(record.condition, id).toBeUndefined();
      expect(record.effects, id).toEqual([{ discoverWaypoint: id }]);
      expect(record.scriptId, id).toBe(`${id}-script`);
    }
  });

  it('keys the Snowbound route stone and Aurora Spire landmark to declared flags', async () => {
    expect(await interaction('snowbound-ruins-route-stone')).toMatchObject({
      target: {
        kind: 'object',
        objectId: 'snowbound-ruins-route-stone',
        site: { zoneId: 'frostveil', subAreaId: 'snowbound-ruins' },
      },
      event: 'enter',
      scriptId: 'snowbound-ruins-route-stone-script',
      effects: [{ setFlag: 'world.frostveil.snowbound-ruins-route-read' }],
    });
    expect(await interaction('aurora-spire-landmark')).toMatchObject({
      target: {
        kind: 'object',
        objectId: 'aurora-spire-landmark',
        site: { zoneId: 'frostveil', subAreaId: 'aurora-spire' },
      },
      event: 'enter',
      scriptId: 'aurora-spire-landmark-script',
      effects: [{ setFlag: 'world.frostveil.aurora-spire-seen' }],
    });
    for (const id of [
      'world.frostveil.snowbound-ruins-route-read',
      'world.frostveil.aurora-spire-seen',
    ]) {
      expect(await flag(id)).toMatchObject({ id, owner: 'world', initial: false });
    }
  });
});

describe('Frostveil supporting cast', () => {
  it('authors Hedda and Pell at exactly the accepted supporting-state cap', async () => {
    const hedda = await session.getRecord(
      QUEST_FAMILY_IDS.cast,
      'hedda',
      castEntrySchema,
    );
    const pell = await session.getRecord(
      QUEST_FAMILY_IDS.cast,
      'pell',
      castEntrySchema,
    );
    expect(hedda).toMatchObject({
      kind: 'supporting',
      supportingRole: 'zone-local',
      scriptId: 'hedda-talk-script',
    });
    expect(pell).toMatchObject({
      kind: 'supporting',
      supportingRole: 'site-resident',
      scriptId: 'pell-talk-script',
    });

    const heddaScript = await session.getRecord(
      QUEST_FAMILY_IDS.dialogue,
      'hedda-talk-script',
      dialogueScriptSchema,
    );
    const pellScript = await session.getRecord(
      QUEST_FAMILY_IDS.dialogue,
      'pell-talk-script',
      dialogueScriptSchema,
    );
    expect(heddaScript.variants.map((variant) => variant.id).sort()).toEqual([
      'base',
      'mystery',
      'request',
      'world',
    ]);
    expect(pellScript.variants.map((variant) => variant.id).sort()).toEqual([
      'base',
      'changed',
    ]);
    for (const script of [heddaScript, pellScript]) {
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
    const heddaConditions = Object.fromEntries(
      heddaScript.variants
        .filter((variant) => variant.id !== 'base')
        .map((variant) => [variant.id, variant.condition]),
    );
    expect(heddaConditions).toEqual({
      request: { questStatus: 'side.naming-the-winter', status: 'active' },
      mystery: { questStatus: 'side.the-first-lantern', status: 'active' },
      world: {
        any: [
          { questStatus: 'side.naming-the-winter', status: 'complete' },
          { questStatus: 'side.the-first-lantern', status: 'complete' },
        ],
      },
    });
    expect(
      pellScript.variants.find((variant) => variant.id === 'changed')?.condition,
    ).toEqual({
      any: [
        { questStatus: 'side.the-first-lantern', status: 'active' },
        { questStatus: 'side.the-first-lantern', status: 'complete' },
      ],
    });

    for (const id of ['hedda', 'pell']) {
      expect(await interaction(`${id}-talk`)).toMatchObject({
        target: { kind: 'npc', castId: id },
        event: 'interact',
        scriptId: `${id}-talk-script`,
      });
    }
  });
});

describe('Frostveil ordinary trainers', () => {
  it('places eight T3 ordinary trainers with class sprites, bindings, and rematch flags', async () => {
    const placements = await placementRecords();
    expect(placements.map((placement) => placement.id).sort()).toEqual(
      [...TRAINER_PLACEMENT_IDS].sort(),
    );
    const maps = await Promise.all(FROSTVEIL_MAPS.map((id) => map(id)));
    const objectsByMap = new Map(
      maps.map((record) => [
        `${record.zoneId}/${record.subAreaId}`,
        record.objects,
      ]),
    );
    for (const placement of placements) {
      expect(placement).toMatchObject({
        zoneId: 'frostveil',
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
      const objects = objectsByMap.get(
        `frostveil/${placement.subAreaId}`,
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
          site: { zoneId: 'frostveil', subAreaId: placement.subAreaId },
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
        zoneBandHigh: 36,
      });
      expect(base, placement.id).toMatchObject({
        variant: 'base',
        level: 34,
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
          zoneBandHigh: 36,
        }),
      ).toBeNull();
      const rested = restAtHealingPoint(
        defeated,
        game.progression,
        {
          zoneId: 'frostveil',
          subAreaId: 'ice-fishing-town',
          anchorId: 'ice-fishing-town-healing-door',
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
          zoneBandHigh: 36,
        }),
        placement.id,
      ).toMatchObject({
        variant: 'rematch',
        level: 36,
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
      zoneBandHigh: 36,
    });
    expect(base).not.toBeNull();
    const baseInit = buildClassTrainerBattleInit({
      battleId: 'frostveil-base',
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
    expect(baseInit?.opponent.party.every((member) => member.level === 34)).toBe(true);
    expect(baseInit?.opponent.party.every((member) => member.heldItemId === null)).toBe(true);

    const flags = ordinaryTrainerFlags(record.id);
    const defeated = replaceSaveBody(snapshot, {
      flags: [...snapshot.flags, flags.defeated, flags.rematch],
    });
    const rested = restAtHealingPoint(
      defeated,
      game.progression,
      {
        zoneId: 'frostveil',
        subAreaId: 'ice-fishing-town',
        anchorId: 'ice-fishing-town-healing-door',
      },
      { refreshFlags: [flags.rematch] },
    );
    const rematch = selectOrdinaryTrainerRoster({
      catalog: trainers,
      snapshot: rested.snapshot,
      placementId: record.id,
      classId: record.trainerClassId,
      tier: record.tier,
      zoneBandHigh: 36,
    });
    expect(rematch).not.toBeNull();
    const rematchInit = buildClassTrainerBattleInit({
      battleId: 'frostveil-rematch',
      save: rested.snapshot,
      trainerName: trainers.classes[record.trainerClassId]!.name,
      roster: rematch!.roster,
      level: rematch!.level,
      aiTier: 'trainer',
      game,
      content: battleContent,
    });
    expect(rematchInit?.opponent.party.every((member) => member.level === 36)).toBe(true);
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

describe('Frostveil ticket boundaries', () => {
  it('carries only the accepted Frostveil stories, gym, field task, rival battle, and trainer class', async () => {
    const questIds = session.listRecordIds(QUEST_FAMILY_IDS.quests);
    const quests = await Promise.all(
      questIds.map((id) =>
        session.getRecord(QUEST_FAMILY_IDS.quests, id, questSchema),
      ),
    );
    expect(
      quests
        .filter(
          (quest) => 'zoneId' in quest && quest.zoneId === 'frostveil',
        )
        .map((quest) => quest.id)
        .sort(),
    ).toEqual(['side.naming-the-winter', 'side.the-first-lantern']);
    expect(
      (await session.listGyms())
        .filter((gym) => gym.zoneId === 'frostveil')
        .map((gym) => gym.id),
    ).toEqual(['gym-frostveil']);
    expect(
      Object.values(services.fieldTasks).filter(
        (task) => task.zoneId === 'frostveil',
      ),
    ).toEqual([]);
    expect(await session.listRecordIds('trainer-classes')).toHaveLength(12);
    expect(await session.listRivalBattles()).toHaveLength(5);
    expect(
      (await session.listRivalBattles()).filter(
        (battle) => battle.zoneId === 'frostveil',
      ),
    ).toEqual([]);
  });

  it('carries only the accepted Frostveil cast, services, and ordinary trainers as NPCs', async () => {
    const allowedNpcIds = new Set([
      'hedda',
      'pell',
      'winter-guide',
      'ice-fishing-town-shopkeeper',
      'ice-fishing-town-healer',
      'frostveil-night-watch',
      ...TRAINER_PLACEMENT_IDS,
    ]);
    for (const id of FROSTVEIL_MAPS) {
      const record = await map(id);
      const npcIds = record.objects
        .filter((object) => object.kind === 'npc')
        .map((object) => object.id);
      for (const npcId of npcIds) {
        expect(allowedNpcIds.has(npcId), `${id}.${npcId}`).toBe(true);
      }
    }
  });
});
