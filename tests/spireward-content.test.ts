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
  isTileBlocked,
  interactionSchema,
  objectVisibleWithFlags,
  ordinaryTrainerFlags,
  questSchema,
  replaceSaveBody,
  restAtHealingPoint,
  resolveVisibleSpawns,
  trainerClassSpriteId,
  trainerPlacementRecordSchema,
  trainerRosterKey,
  type RuntimeMapRecord,
  type BattleContent,
  type GameContent,
  type TrainerPlacementRecord,
  type WildEntryRecord,
  type ZoneAppearanceRecord,
} from '@pokeworld/core';
import {
  cleanupTempDirs,
  expectIssue,
  copyProductionContent,
  editJson,
  runCli,
} from './support/content-fixtures';
import { buildSaveFixture } from './support/save-fixture';
import {
  loadProductionSaveContent,
  type ProductionSaveContent,
} from './support/save-content';
import path from 'node:path';

const SPIREWARD_MAPS = [
  'south-foot',
  'pass',
  'upper-range',
  'crown',
  'crown-league-hall',
  'crown-champion-room',
  'crown-shop',
  'crown-healing',
] as const;

const LAIRS = ['first-marker-lair', 'pass-caves-lair', 'crown-shrine-lair'];
const WAYPOINTS = [
  'first-marker-waypoint',
  'pass-caves-waypoint',
  'crown-shrine-waypoint',
  'crown-waypoint',
];
const TRAINER_PLACEMENT_IDS = [
  'spireward-archive-student-1',
  'spireward-campsite-keeper-1',
  'spireward-concord-surveyor-1',
  'spireward-duelist-1',
  'spireward-field-naturalist-1',
  'spireward-relic-collector-1',
  'spireward-ridgewalker-1',
  'spireward-shrine-pilgrim-1',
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
}, 600000);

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

describe('Spireward maps and sites', () => {
  it('authors the four sub-areas, the Crown service interiors, and the League venue with their accepted sites', async () => {
    const expected: Record<
      string,
      { subAreaId: string; environment: string; sites: string[] }
    > = {
      'south-foot': {
        subAreaId: 'south-foot',
        environment: 'field',
        sites: ['lair', 'waypoint', 'route-stone', 'poi'],
      },
      pass: {
        subAreaId: 'pass',
        environment: 'field',
        sites: ['lair', 'waypoint', 'field-healing-point', 'poi'],
      },
      'upper-range': {
        subAreaId: 'upper-range',
        environment: 'field',
        sites: ['lair', 'waypoint', 'poi'],
      },
      crown: {
        subAreaId: 'crown',
        environment: 'town',
        sites: [
          'waypoint',
          'landmark',
          'poi',
          'league-complex',
          'shop',
          'healing-service',
        ],
      },
      'crown-shop': {
        subAreaId: 'crown-shop',
        environment: 'interior',
        sites: ['shop'],
      },
      'crown-healing': {
        subAreaId: 'crown-healing',
        environment: 'interior',
        sites: ['healing-service'],
      },
      'crown-league-hall': {
        subAreaId: 'crown-league-hall',
        environment: 'interior',
        sites: [],
      },
      'crown-champion-room': {
        subAreaId: 'crown-champion-room',
        environment: 'interior',
        sites: ['poi'],
      },
    };
    for (const id of SPIREWARD_MAPS) {
      const record = await map(id);
      const { sites, ...facts } = expected[id]!;
      expect(record, id).toMatchObject({
        id,
        zoneId: 'spireward',
        ...facts,
      });
      expect(siteKinds(record), id).toEqual(expect.arrayContaining(sites));
    }
    for (const id of SPIREWARD_MAPS) {
      expect(
        (await map(id)).objects.some(
          (object) => object.kind === 'site' && object.siteKind === 'gym',
        ),
        id,
      ).toBe(false);
    }
  });

  it('places the three lairs, four waypoints, First Marker route stone, pass field heal, and Crown League-complex site', async () => {
    const maps = await Promise.all(SPIREWARD_MAPS.map((id) => map(id)));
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
    expect(sites.find((site) => site.id === 'first-marker-route-stone')).toMatchObject({
      id: 'first-marker-route-stone',
      siteKind: 'route-stone',
      interactionId: 'first-marker-route-stone',
    });
    expect(sites.find((site) => site.id === 'crown-league-complex')).toMatchObject({
      id: 'crown-league-complex',
      siteKind: 'league-complex',
      interactionId: 'crown-league-entrance',
    });
    expect(sites.find((site) => site.id === 'pass-field-heal')).toMatchObject({
      id: 'pass-field-heal',
      siteKind: 'field-healing-point',
      interactionId: 'pass-field-heal',
    });
  });

  it('gates the Upper Range and Crown approach behind Climb', async () => {
    const gates = [
      {
        mapId: 'pass',
        objectId: 'pass-climb-gate',
        interactionId: 'pass-climb-gate',
        subAreaId: 'pass',
        transitionId: 'pass-to-upper-range',
      },
      {
        mapId: 'upper-range',
        objectId: 'crown-climb-gate',
        interactionId: 'crown-climb-gate',
        subAreaId: 'upper-range',
        transitionId: 'upper-range-to-crown',
      },
    ] as const;
    for (const gate of gates) {
      const record = await map(gate.mapId);
      const object = record.objects.find(
        (candidate) => candidate.id === gate.objectId,
      );
      expect(object, gate.objectId).toMatchObject({
        kind: 'prop',
        blocks: false,
        hiddenWhenFlag: 'world.climb.complete',
        interactionId: gate.interactionId,
      });
      const gateInteraction = await interaction(gate.interactionId);
      expect(gateInteraction.handlerId).toBeUndefined();
      expect(gateInteraction).toMatchObject({
        condition: { not: { fieldAbility: 'climb' } },
        target: {
          kind: 'object',
          objectId: gate.objectId,
          site: { zoneId: 'spireward', subAreaId: gate.subAreaId },
        },
      });
      const transition = record.objects.find(
        (candidate) =>
          candidate.kind === 'transition' && candidate.id === gate.transitionId,
      );
      expect(transition, gate.transitionId).toMatchObject({
        visibleWhenFlag: 'world.climb.complete',
      });
      expect(objectVisibleWithFlags(transition!, new Set())).toBe(false);
      expect(
        objectVisibleWithFlags(
          transition!,
          new Set(['world.climb.complete']),
        ),
      ).toBe(true);
    }

    // Both the Upper Range and the Crown approach are only entered through
    // Climb-gated transitions: no ungated transition targets either map.
    for (const record of await Promise.all(SPIREWARD_MAPS.map((id) => map(id)))) {
      if (record.environment === 'interior') continue;
      for (const object of record.objects) {
        if (object.kind !== 'transition') continue;
        if (
          object.target.subAreaId !== 'upper-range' &&
          object.target.subAreaId !== 'crown'
        ) {
          continue;
        }
        expect(object.visibleWhenFlag, object.id).toBe('world.climb.complete');
      }
    }
    const upperRange = await map('upper-range');
    expect(
      upperRange.objects.some(
        (object) => object.kind === 'site' && object.id === 'crown-shrine-lair',
      ),
    ).toBe(true);
    const crown = await map('crown');
    expect(
      crown.objects.some(
        (object) =>
          object.kind === 'site' && object.id === 'crown-league-complex',
      ),
    ).toBe(true);
  });

  it('chains the four sub-areas internally and links the authored cross-zone Pass routes', async () => {
    const southFoot = await map('south-foot');
    const pass = await map('pass');
    const upperRange = await map('upper-range');
    const crown = await map('crown');

    const links = [
      {
        from: southFoot,
        id: 'south-foot-to-pass',
        target: { subAreaId: 'pass', anchorId: 'pass-from-south-foot' },
        reverse: { from: pass, id: 'pass-to-south-foot' },
        reverseTarget: {
          subAreaId: 'south-foot',
          anchorId: 'south-foot-from-pass',
        },
      },
      {
        from: pass,
        id: 'pass-to-upper-range',
        target: { subAreaId: 'upper-range', anchorId: 'upper-range-from-pass' },
        reverse: { from: upperRange, id: 'upper-range-to-pass' },
        reverseTarget: {
          subAreaId: 'pass',
          anchorId: 'pass-from-upper-range',
        },
      },
      {
        from: upperRange,
        id: 'upper-range-to-crown',
        target: { subAreaId: 'crown', anchorId: 'crown-from-upper-range' },
        reverse: { from: crown, id: 'crown-to-upper-range' },
        reverseTarget: {
          subAreaId: 'upper-range',
          anchorId: 'upper-range-from-crown',
        },
      },
    ] as const;
    for (const link of links) {
      const forward = link.from.objects.find(
        (object) => object.kind === 'transition' && object.id === link.id,
      );
      expect(forward, link.id).toMatchObject({
        kind: 'transition',
        target: { zoneId: 'spireward', ...link.target },
      });
      const reverse = link.reverse.from.objects.find(
        (object) =>
          object.kind === 'transition' && object.id === link.reverse.id,
      );
      expect(reverse, link.reverse.id).toMatchObject({
        kind: 'transition',
        target: { zoneId: 'spireward', ...link.reverseTarget },
      });
      expect(
        link.reverse.from.spawns.some(
          (spawn) => spawn.anchorId === link.target.anchorId,
        ),
        link.target.anchorId,
      ).toBe(true);
      expect(
        link.from.spawns.some(
          (spawn) => spawn.anchorId === link.reverseTarget.anchorId,
        ),
        link.reverseTarget.anchorId,
      ).toBe(true);
    }

    // R18 links the Pass to Frostveil's Snowbound Ruins and R21 links it to
    // Skyreach's Cloudspire Observatory. R13, R15, R20, and R23 now link the
    // range to their authored Cinder Caldera, Sunscar, Wayfarer, and Deepreach
    // maps.
    const snowbound = await map('snowbound-ruins');
    expect(
      snowbound.objects.find(
        (object) =>
          object.kind === 'transition' &&
          object.id === 'snowbound-ruins-to-pass',
      ),
    ).toMatchObject({
      kind: 'transition',
      target: {
        zoneId: 'spireward',
        subAreaId: 'pass',
        anchorId: 'pass-from-snowbound-ruins',
      },
    });
    expect(
      pass.objects.find(
        (object) =>
          object.kind === 'transition' &&
          object.id === 'pass-to-snowbound-ruins',
      ),
    ).toMatchObject({
      kind: 'transition',
      target: {
        zoneId: 'frostveil',
        subAreaId: 'snowbound-ruins',
        anchorId: 'snowbound-ruins-from-pass',
      },
    });
    expect(pass.spawns.map((spawn) => spawn.anchorId)).toContain(
      'pass-from-snowbound-ruins',
    );
    expect(snowbound.spawns.map((spawn) => spawn.anchorId)).toContain(
      'snowbound-ruins-from-pass',
    );

    const skyreachObservatory = await map('cloudspire-observatory');
    expect(
      pass.objects.find(
        (object) =>
          object.kind === 'transition' &&
          object.id === 'pass-to-cloudspire-observatory',
      ),
    ).toMatchObject({
      kind: 'transition',
      target: {
        zoneId: 'skyreach',
        subAreaId: 'cloudspire-observatory',
        anchorId: 'cloudspire-observatory-from-pass',
      },
    });
    expect(
      skyreachObservatory.objects.find(
        (object) =>
          object.kind === 'transition' &&
          object.id === 'cloudspire-observatory-to-pass',
      ),
    ).toMatchObject({
      kind: 'transition',
      target: {
        zoneId: 'spireward',
        subAreaId: 'pass',
        anchorId: 'pass-from-cloudspire-observatory',
      },
    });
    expect(pass.spawns.map((spawn) => spawn.anchorId)).toContain(
      'pass-from-cloudspire-observatory',
    );
    expect(skyreachObservatory.spawns.map((spawn) => spawn.anchorId)).toContain(
      'cloudspire-observatory-from-pass',
    );

    const crossLinks = [
      [
        'south-foot',
        'south-foot-to-hot-springs-town',
        'cinder-caldera',
        'hot-springs-town',
        'hot-springs-town-from-south-foot',
        'south-foot-from-hot-springs-town',
      ],
      [
        'pass',
        'pass-to-bone-quarry',
        'sunscar',
        'bone-quarry',
        'bone-quarry-from-pass',
        'pass-from-bone-quarry',
      ],
      [
        'south-foot',
        'south-foot-to-written-stair',
        'wayfarer',
        'written-stair',
        'written-stair-from-south-foot',
        'south-foot-from-written-stair',
      ],
      [
        'south-foot',
        'south-foot-to-entrance-post',
        'deepreach',
        'entrance-post',
        'entrance-post-from-south-foot',
        'south-foot-from-entrance-post',
      ],
    ] as const;
    for (const [
      fromId,
      outId,
      zoneId,
      subAreaId,
      targetAnchor,
      ownAnchor,
    ] of crossLinks) {
      const from = await map(fromId);
      const to = await map(subAreaId);
      expect(
        from.objects.find(
          (object) => object.kind === 'transition' && object.id === outId,
        ),
        outId,
      ).toMatchObject({
        target: { zoneId, subAreaId, anchorId: targetAnchor },
      });
      expect(
        to.spawns.some((spawn) => spawn.anchorId === targetAnchor),
        targetAnchor,
      ).toBe(true);
      expect(
        from.spawns.some((spawn) => spawn.anchorId === ownAnchor),
        ownAnchor,
      ).toBe(true);
      const reverseId = `${subAreaId}-to-${fromId}`;
      expect(
        to.objects.find(
          (object) => object.kind === 'transition' && object.id === reverseId,
        ),
        reverseId,
      ).toMatchObject({
        target: { zoneId: 'spireward', subAreaId: fromId, anchorId: ownAnchor },
      });
    }

    const externalTransitions: unknown[] = [];
    for (const record of await Promise.all(SPIREWARD_MAPS.map((id) => map(id)))) {
      for (const object of record.objects) {
        if (object.kind !== 'transition') continue;
        if (object.target.zoneId === 'spireward') continue;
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
        map: 'pass',
        id: 'pass-to-bone-quarry',
        target: {
          zoneId: 'sunscar',
          subAreaId: 'bone-quarry',
          anchorId: 'bone-quarry-from-pass',
        },
      },
      {
        map: 'pass',
        id: 'pass-to-cloudspire-observatory',
        target: {
          zoneId: 'skyreach',
          subAreaId: 'cloudspire-observatory',
          anchorId: 'cloudspire-observatory-from-pass',
        },
      },
      {
        map: 'pass',
        id: 'pass-to-snowbound-ruins',
        target: {
          zoneId: 'frostveil',
          subAreaId: 'snowbound-ruins',
          anchorId: 'snowbound-ruins-from-pass',
        },
      },
      {
        map: 'south-foot',
        id: 'south-foot-to-entrance-post',
        target: {
          zoneId: 'deepreach',
          subAreaId: 'entrance-post',
          anchorId: 'entrance-post-from-south-foot',
        },
      },
      {
        map: 'south-foot',
        id: 'south-foot-to-hot-springs-town',
        target: {
          zoneId: 'cinder-caldera',
          subAreaId: 'hot-springs-town',
          anchorId: 'hot-springs-town-from-south-foot',
        },
      },
      {
        map: 'south-foot',
        id: 'south-foot-to-written-stair',
        target: {
          zoneId: 'wayfarer',
          subAreaId: 'written-stair',
          anchorId: 'written-stair-from-south-foot',
        },
      },
    ]);
  });
});

describe('Spireward services, waypoints, and field sites', () => {
  it('binds the T4 Crown shop, healing service, pass field heal, and shop/healer interiors', async () => {
    const shop = services.shops['shop-crown'];
    expect(shop).toMatchObject({
      id: 'shop-crown',
      name: 'The Crown Supply',
      tier: 'T4',
      restock: 'unlimited',
      site: {
        zoneId: 'spireward',
        subAreaId: 'crown-shop',
        objectId: 'crown-shopkeeper',
      },
    });
    expect(shop?.stock.length).toBeGreaterThan(500);
    const stockItems = new Set(shop?.stock.map((entry) => entry.itemId));
    for (const itemId of [
      'ultra-ball',
      'tm-acid-spray',
      'beast-ball',
      'ability-shield',
      'booster-energy',
      'clear-amulet',
    ]) {
      expect(stockItems.has(itemId), itemId).toBe(true);
    }
    expect(
      shop?.stock.every((entry) => entry.buyPrice > 0 && entry.sellPrice > 0),
    ).toBe(true);

    expect(await interaction('crown-shop')).toMatchObject({
      target: { kind: 'npc', castId: 'crown-shopkeeper' },
      event: 'interact',
      handlerId: 'world.shop',
    });
    expect(await interaction('crown-healing')).toMatchObject({
      target: { kind: 'npc', castId: 'crown-healer' },
      event: 'interact',
      handlerId: 'world.heal',
    });
    expect(await interaction('pass-field-heal')).toMatchObject({
      target: {
        kind: 'object',
        objectId: 'pass-field-heal',
        site: { zoneId: 'spireward', subAreaId: 'pass' },
      },
      event: 'enter',
      handlerId: 'world.field-heal',
    });

    const shopHome = await map('crown-shop');
    expect(
      shopHome.objects.some(
        (object) =>
          object.kind === 'npc' && object.id === 'crown-shopkeeper',
      ),
    ).toBe(true);
    const healingHome = await map('crown-healing');
    expect(
      healingHome.objects.some(
        (object) => object.kind === 'npc' && object.id === 'crown-healer',
      ),
    ).toBe(true);
    const crown = await map('crown');
    expect(
      crown.objects.some(
        (object) =>
          object.kind === 'site' &&
          object.id === 'crown-shop' &&
          object.siteKind === 'shop',
      ),
    ).toBe(true);
    expect(
      crown.objects.some(
        (object) =>
          object.kind === 'site' &&
          object.id === 'crown-healing-service' &&
          object.siteKind === 'healing-service',
      ),
    ).toBe(true);
  });

  it('rejects a mispriced Crown shop item', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'design/shops.json'), (shops) => {
      const shop = shops.records.find(
        (record: { id: string }) => record.id === 'shop-crown',
      );
      shop.stock[0].buyPrice = 2;
      shop.stock[0].sellPrice = 1;
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'SERVICE-STOCK-PRICE',
      expect.stringContaining('design/shops.json.records.shop-crown'),
    );
  });

  it('discovers all four Spireward waypoints with no ability or quest condition', async () => {
    for (const id of WAYPOINTS) {
      const record = await interaction(id);
      expect(record.condition, id).toBeUndefined();
      expect(record.effects, id).toEqual([{ discoverWaypoint: id }]);
      expect(record.scriptId, id).toBe(`${id}-script`);
    }
  });

  it('keys the First Marker route stone and Crown League entrance to declared flags', async () => {
    expect(await interaction('first-marker-route-stone')).toMatchObject({
      target: {
        kind: 'object',
        objectId: 'first-marker-route-stone',
        site: { zoneId: 'spireward', subAreaId: 'south-foot' },
      },
      event: 'enter',
      scriptId: 'first-marker-route-stone-script',
      effects: [{ setFlag: 'world.spireward.first-marker-read' }],
    });
    expect(await interaction('crown-league-entrance')).toMatchObject({
      target: {
        kind: 'object',
        objectId: 'crown-league-complex',
        site: { zoneId: 'spireward', subAreaId: 'crown' },
      },
      event: 'enter',
      scriptId: 'crown-league-entrance-script',
      effects: [{ setFlag: 'world.spireward.league-entrance-seen' }],
    });
    for (const id of [
      'world.spireward.first-marker-read',
      'world.spireward.league-entrance-seen',
    ]) {
      expect(await flag(id)).toMatchObject({ id, owner: 'world', initial: false });
    }
  });
});

describe('Spireward wild appearances', () => {
  it('authors all 85 appearances at their accepted spawn-node counts and resolves every gate', async () => {
    const appearances = (await session.listZoneAppearances()).filter(
      (appearance) => appearance.zoneId === 'spireward',
    );
    expect(appearances).toHaveLength(85);
    expect(
      appearances.filter((appearance) => appearance.placement === 'primary'),
    ).toHaveLength(32);
    expect(
      appearances.filter((appearance) => appearance.placement === 'secondary'),
    ).toHaveLength(53);
    expect(
      appearances.reduce(
        (total, appearance) => total + appearance.activeSpawnRange.max,
        0,
      ),
    ).toBe(455);
    for (const appearance of appearances) {
      expect(appearance.level, appearance.id).toBeGreaterThanOrEqual(40);
      expect(appearance.level, appearance.id).toBeLessThanOrEqual(50);
    }

    const maps = (
      await Promise.all(
        [...session.listMapIds()].sort().map((id) => session.getMap(id)),
      )
    ).filter((record) => record.zoneId === 'spireward');
    const wildNodes = maps.flatMap((record) =>
      record.spawns
        .filter((spawn) => spawn.role === 'wild')
        .map((spawn) => ({ map: record, spawn })),
    );
    expect(wildNodes).toHaveLength(455);
    const appearanceIds = new Set(appearances.map((appearance) => appearance.id));
    const appearanceById: Record<string, ZoneAppearanceRecord> = {};
    for (const appearance of appearances) appearanceById[appearance.id] = appearance;
    for (const { map: record, spawn } of wildNodes) {
      expect(record.zoneId).toBe('spireward');
      expect(appearanceIds.has(spawn.referenceId!)).toBe(true);
      expect(isTileBlocked(record, spawn.tileX, spawn.tileY), spawn.id).toBe(
        false,
      );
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
    const zone = await session.getZone('spireward');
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

  it('keeps every site, service, and wild node reachable from its map player start', async () => {
    const maps = (
      await Promise.all(
        [...session.listMapIds()].sort().map((id) => session.getMap(id)),
      )
    ).filter((record) => record.zoneId === 'spireward');
    const reachableFrom = (record: RuntimeMapRecord): Set<string> => {
      const start = record.spawns.find(
        (spawn) => spawn.role === 'player-start',
      );
      if (start === undefined) {
        throw new Error(`${record.id} has no player start.`);
      }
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
    };
    for (const record of maps) {
      const reachable = reachableFrom(record);
      for (const object of record.objects) {
        if (object.kind === 'site') {
          expect(
            reachable.has(`${Math.floor(object.x / 16)},${Math.floor(object.y / 16)}`),
            `${record.id}/${object.id}`,
          ).toBe(true);
        }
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
});

describe('Spireward supporting cast', () => {
  it('authors Kestrel at exactly the accepted supporting-state cap', async () => {
    const kestrel = await session.getRecord(
      QUEST_FAMILY_IDS.cast,
      'kestrel',
      castEntrySchema,
    );
    expect(kestrel).toMatchObject({
      id: 'kestrel',
      kind: 'supporting',
      supportingRole: 'zone-local',
      scriptId: 'kestrel-talk-script',
    });

    const script = await session.getRecord(
      QUEST_FAMILY_IDS.dialogue,
      'kestrel-talk-script',
      dialogueScriptSchema,
    );
    expect(script.variants.map((variant) => variant.id).sort()).toEqual([
      'base',
      'mystery',
      'request',
      'world',
    ]);
    expect(script.variants.at(-1)?.id).toBe('base');
    expect(script.variants.at(-1)?.condition).toBeUndefined();
    for (const variant of script.variants) {
      if (variant.id === 'base') continue;
      expect(variant.condition).toBeDefined();
      const text = JSON.stringify(variant.condition);
      expect(text).toContain('questStatus');
      expect(text).not.toContain('badgeAtLeast');
    }
    const conditions = Object.fromEntries(
      script.variants
        .filter((variant) => variant.id !== 'base')
        .map((variant) => [variant.id, variant.condition]),
    );
    // The story ticket (#192) re-keys Kestrel's four states to the two zone
    // stories, matching the Glimmerwood zone-local pattern. The field flags
    // remain declared world facts.
    expect(conditions).toEqual({
      request: { questStatus: 'side.pass-way-cairn', status: 'active' },
      mystery: { questStatus: 'side.warden-bell', status: 'active' },
      world: {
        any: [
          { questStatus: 'side.pass-way-cairn', status: 'complete' },
          { questStatus: 'side.warden-bell', status: 'complete' },
        ],
      },
    });

    expect(await interaction('kestrel-talk')).toMatchObject({
      target: { kind: 'npc', castId: 'kestrel' },
      event: 'interact',
      scriptId: 'kestrel-talk-script',
    });
    const pass = await map('pass');
    expect(
      pass.objects.find(
        (object) => object.kind === 'npc' && object.id === 'kestrel',
      ),
    ).toMatchObject({
      kind: 'npc',
      id: 'kestrel',
      assetId: 'sprite:npc-set',
      interactionId: 'kestrel-talk',
    });
  });

  it('authors the Crown service staff as one-off cast and places the League battle cast in the venue', async () => {
    for (const id of ['crown-shopkeeper', 'crown-healer']) {
      expect(
        await session.getRecord(QUEST_FAMILY_IDS.cast, id, castEntrySchema),
        id,
      ).toMatchObject({ id, kind: 'one-off' });
    }
    const maps = await Promise.all(SPIREWARD_MAPS.map((id) => map(id)));
    const npcSetIds = maps
      .flatMap((record) => record.objects)
      .flatMap((object) =>
        object.kind === 'npc' && object.assetId === 'sprite:npc-set'
          ? [object.id]
          : [],
      )
      .sort();
    // The Crown service staff, the Upper Range shrine, harvest, and spring
    // keepers, the rival school master, the League battle cast, and Wren at
    // the League gate are the only sprite:npc-set NPCs across Spireward.
    expect(npcSetIds).toEqual([
      'crown-healer',
      'crown-shopkeeper',
      'crown-shrine-keeper',
      'hale',
      'kestrel',
      'linnet',
      'oriel',
      'rival-school-master',
      'rook',
      'spireward-harvest-keeper',
      'spireward-spring-keeper',
      'storm-warden',
      'tarn',
      'wren',
    ]);
  });
});

describe('Spireward ordinary trainers', () => {
  it('places eight T4 ordinary trainers with class sprites, bindings, and rematch flags', async () => {
    const placements = (await placementRecords()).filter(
      (placement) => placement.zoneId === 'spireward',
    );
    expect(placements.map((placement) => placement.id).sort()).toEqual([
      ...TRAINER_PLACEMENT_IDS,
    ]);
    const maps = await Promise.all(SPIREWARD_MAPS.map((id) => map(id)));
    const objectsByMap = new Map(
      maps.map((record) => [
        `${record.zoneId}/${record.subAreaId}`,
        record.objects,
      ]),
    );
    for (const placement of placements) {
      expect(placement).toMatchObject({
        zoneId: 'spireward',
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
      const objects = objectsByMap.get(`spireward/${placement.subAreaId}`);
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
          site: { zoneId: 'spireward', subAreaId: placement.subAreaId },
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
      (placement) => placement.zoneId === 'spireward',
    );
    const snapshot = buildSaveFixture(content);
    for (const placement of placements) {
      const base = selectOrdinaryTrainerRoster({
        catalog: trainers,
        snapshot,
        placementId: placement.id,
        classId: placement.trainerClassId,
        tier: placement.tier,
        zoneBandHigh: 50,
      });
      expect(base, placement.id).toMatchObject({
        variant: 'base',
        level: 48,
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
          zoneBandHigh: 50,
        }),
      ).toBeNull();
      const rested = restAtHealingPoint(
        defeated,
        game.progression,
        {
          zoneId: 'spireward',
          subAreaId: 'crown',
          anchorId: 'crown-healing-door',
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
          zoneBandHigh: 50,
        }),
        placement.id,
      ).toMatchObject({
        variant: 'rematch',
        level: 50,
        roster: { id: `${placement.trainerClassId}/T4/rematch` },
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
      zoneBandHigh: 50,
    });
    expect(base).not.toBeNull();
    const baseInit = buildClassTrainerBattleInit({
      battleId: 'spireward-base',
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
    expect(baseInit?.opponent.party.every((member) => member.level === 48)).toBe(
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
        zoneId: 'spireward',
        subAreaId: 'crown',
        anchorId: 'crown-healing-door',
      },
      { refreshFlags: [flags.rematch] },
    );
    const rematch = selectOrdinaryTrainerRoster({
      catalog: trainers,
      snapshot: rested.snapshot,
      placementId: record.id,
      classId: record.trainerClassId,
      tier: record.tier,
      zoneBandHigh: 50,
    });
    expect(rematch).not.toBeNull();
    const rematchInit = buildClassTrainerBattleInit({
      battleId: 'spireward-rematch',
      save: rested.snapshot,
      trainerName: trainers.classes[record.trainerClassId]!.name,
      roster: rematch!.roster,
      level: rematch!.level,
      aiTier: 'trainer',
      game,
      content: battleContent,
    });
    expect(
      rematchInit?.opponent.party.every((member) => member.level === 50),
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

describe('Spireward ticket boundaries', () => {
  it("authors only the two Spireward stories and Wren's 8-badge League-gate rival, with no gym, field task, or extra trainer class", async () => {
    const questIds = session.listRecordIds(QUEST_FAMILY_IDS.quests);
    const quests = await Promise.all(
      questIds.map((id) =>
        session.getRecord(QUEST_FAMILY_IDS.quests, id, questSchema),
      ),
    );
    const zoneQuests = quests.filter(
      (quest) => 'zoneId' in quest && quest.zoneId === 'spireward',
    );
    expect(zoneQuests.map((quest) => quest.id).sort()).toEqual([
      'side.pass-way-cairn',
      'side.warden-bell',
    ]);
    for (const quest of zoneQuests) {
      expect(quest.kind).toBe('side');
      if (quest.kind === 'side') {
        expect(quest.shape).not.toBe('site-trial');
        expect(quest.miniBoss).toBeUndefined();
      }
    }
    expect(
      (await session.listGyms()).every((gym) => gym.zoneId !== 'spireward'),
    ).toBe(true);
    expect(await session.listRivalBattles()).toHaveLength(5);
    expect(
      (await session.listRivalBattles())
        .filter((battle) => battle.zoneId === 'spireward')
        .map((battle) => battle.id),
    ).toEqual(['rival-wren-8']);
    expect(await session.listRecordIds('trainer-classes')).toHaveLength(12);
    expect(Object.values(services.fieldTasks).every((task) => task.zoneId !== 'spireward')).toBe(
      true,
    );
  });
});
