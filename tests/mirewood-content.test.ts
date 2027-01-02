import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DirectoryChunkSource } from '@pokeworld/adapters';
import { openContent, type ContentSession } from '@pokeworld/application';
import {
  FIELD_TASKS_FAMILY_ID,
  QUEST_FAMILY_IDS,
  SHOPS_FAMILY_ID,
  castEntrySchema,
  dialogueScriptSchema,
  fieldTaskRecordSchema,
  flagDeclarationSchema,
  interactionSchema,
  resolveVisibleSpawns,
  shopRecordSchema,
  type ContentManifest,
  type ZoneAppearanceRecord,
  type WildEntryRecord,
} from '@pokeworld/core';
import {
  cleanupTempDirs,
  makeTempDir,
  productionContentPath,
  readJson,
  runCli,
} from './support/content-fixtures';

let session: ContentSession;

const MIREWOOD_MAPS = [
  'bog-sinkhole',
  'drowned-bell',
  'stilt-hamlet',
  'stilt-hamlet-healing',
  'stilt-hamlet-shop',
  'sunken-lock',
];
const FIELD_MAPS = ['bog-sinkhole', 'drowned-bell', 'stilt-hamlet', 'sunken-lock'];

beforeAll(async () => {
  const outDir = makeTempDir('mirewood-content');
  const built = runCli('build-content', [
    '--content-dir',
    productionContentPath,
    '--out',
    outDir,
  ]);
  expect(built.status, built.stderr).toBe(0);
  const manifest = readJson<ContentManifest>(path.join(outDir, 'manifest.json'));
  session = await openContent(
    manifest,
    new DirectoryChunkSource(path.join(outDir, 'chunks')),
  );
}, 180000);

afterAll(cleanupTempDirs);

async function maps() {
  return Promise.all(MIREWOOD_MAPS.map((id) => session.getMap(id)));
}

describe('Mirewood Basin field content', () => {
  it('authors the four sub-areas and two service interiors with their accepted sites', async () => {
    const loaded = await maps();
    const byId = Object.fromEntries(loaded.map((map) => [map.id, map]));
    for (const map of loaded) {
      expect(map.zoneId).toBe('mirewood');
    }
    expect(byId['stilt-hamlet']).toMatchObject({
      subAreaId: 'stilt-hamlet',
      environment: 'town',
    });
    expect(byId['drowned-bell']).toMatchObject({
      subAreaId: 'drowned-bell',
      environment: 'field',
    });
    expect(byId['sunken-lock']).toMatchObject({
      subAreaId: 'sunken-lock',
      environment: 'field',
    });
    expect(byId['bog-sinkhole']).toMatchObject({
      subAreaId: 'bog-sinkhole',
      environment: 'field',
    });
    expect(byId['stilt-hamlet-shop']).toMatchObject({
      subAreaId: 'stilt-hamlet-shop',
      environment: 'interior',
    });
    expect(byId['stilt-hamlet-healing']).toMatchObject({
      subAreaId: 'stilt-hamlet-healing',
      environment: 'interior',
    });

    const sites = (map: (typeof loaded)[number]) =>
      Object.fromEntries(
        map.objects
          .filter((object) => object.kind === 'site')
          .map((object) => [object.id, object]),
      );
    const stilt = sites(byId['stilt-hamlet']!);
    expect(stilt['stilt-hamlet-waypoint']).toMatchObject({
      siteKind: 'waypoint',
      interactionId: 'stilt-hamlet-waypoint',
    });
    expect(stilt['stilt-hamlet-healing-service']).toMatchObject({
      siteKind: 'healing-service',
    });
    expect(stilt['stilt-hamlet-shop']).toMatchObject({ siteKind: 'shop' });
    expect(stilt['stilt-hamlet-net-house']).toMatchObject({ siteKind: 'poi' });

    for (const [mapId, lairId, waypointId] of [
      ['drowned-bell', 'drowned-bell-lair', 'drowned-bell-waypoint'],
      ['sunken-lock', 'sunken-lock-lair', 'sunken-lock-waypoint'],
      ['bog-sinkhole', 'bog-sinkhole-lair', 'bog-sinkhole-waypoint'],
    ] as const) {
      const mapSites = sites(byId[mapId]!);
      expect(mapSites[lairId]).toMatchObject({ siteKind: 'lair' });
      expect(mapSites[waypointId]).toMatchObject({
        siteKind: 'waypoint',
        interactionId: waypointId,
      });
    }
    expect(sites(byId['drowned-bell']!)['drowned-bell-field-heal']).toMatchObject({
      siteKind: 'field-healing-point',
      interactionId: 'drowned-bell-field-heal',
    });
    expect(sites(byId['drowned-bell']!)['drowned-bell-route-stone']).toMatchObject({
      siteKind: 'route-stone',
      interactionId: 'drowned-bell-route-stone',
    });
    expect(sites(byId['stilt-hamlet-shop']!)['stilt-hamlet-shop-counter']).toMatchObject({
      siteKind: 'shop',
    });
    expect(
      sites(byId['stilt-hamlet-healing']!)['stilt-hamlet-healing-desk'],
    ).toMatchObject({ siteKind: 'healing-service' });

    // These are the only Mirewood field-task and service objects; no gym or
    // ordinary-trainer map object is placed by this ticket.
    for (const map of loaded) {
      expect(
        map.objects.some(
          (object) => object.kind === 'site' && object.siteKind === 'gym',
        ),
      ).toBe(false);
    }
  });

  it('authors every Mirewood appearance at its accepted spawn-node count', async () => {
    const appearances = (await session.listZoneAppearances()).filter(
      (appearance) => appearance.zoneId === 'mirewood',
    );
    expect(appearances).toHaveLength(50);
    expect(appearances.filter((appearance) => appearance.placement === 'primary')).toHaveLength(34);
    expect(
      appearances.filter((appearance) => appearance.placement === 'secondary'),
    ).toHaveLength(16);
    const appearanceIds = new Set(appearances.map((appearance) => appearance.id));
    const fieldMaps = await Promise.all(FIELD_MAPS.map((id) => session.getMap(id)));
    const wildNodes = fieldMaps.flatMap((map) =>
      map.spawns
        .filter((spawn) => spawn.role === 'wild')
        .map((spawn) => ({ map, spawn })),
    );
    for (const { map, spawn } of wildNodes) {
      expect(map.zoneId).toBe('mirewood');
      expect(spawn.referenceId).toBeDefined();
      expect(appearanceIds.has(spawn.referenceId!)).toBe(true);
    }
    for (const appearance of appearances) {
      const count = wildNodes.filter(
        ({ spawn }) => spawn.referenceId === appearance.id,
      ).length;
      expect(count, appearance.id).toBe(appearance.activeSpawnRange.max);
    }
    const primaryNodes = wildNodes.filter(({ spawn }) =>
      appearances.some(
        (appearance) =>
          appearance.id === spawn.referenceId && appearance.placement === 'primary',
      ),
    ).length;
    const secondaryNodes = wildNodes.length - primaryNodes;
    expect(primaryNodes).toBe(184);
    expect(secondaryNodes).toBe(104);
    expect(wildNodes).toHaveLength(288);

    // Every authored node resolves through the visible-spawn runtime in at
    // least one phase, using the appearance's accepted facts.
    const entries = await Promise.all(
      [...new Set(appearances.map((appearance) => appearance.entryId))].map((id) =>
        session.getWildEntry(id),
      ),
    );
    const entryById: Record<string, WildEntryRecord> = {};
    for (const entry of entries) entryById[entry.id] = entry;
    const appearanceById: Record<string, ZoneAppearanceRecord> = {};
    for (const appearance of appearances) appearanceById[appearance.id] = appearance;
    const zone = await session.getZone('mirewood');
    const seen = new Set<string>();
    for (const phase of ['dawn', 'day', 'dusk', 'night'] as const) {
      const weather = zone.weatherCycle[phase];
      for (const map of fieldMaps) {
        const nodes = map.spawns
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
          mapId: map.id,
          nodes,
          appearances: appearanceById,
          entries: entryById,
          timePhase: phase,
          weather,
        });
        for (const spawn of state.spawns) seen.add(spawn.appearanceId);
      }
    }
    expect([...seen].sort()).toEqual([...appearanceIds].sort());
  });

  it('binds the Stilt Hamlet shop and healing service and the Drowned Bell field heal', async () => {
    const shop = await session.getRecord(
      SHOPS_FAMILY_ID,
      'shop-stilt-hamlet',
      shopRecordSchema,
    );
    expect(shop).toMatchObject({
      tier: 'T1',
      restock: 'unlimited',
      site: {
        zoneId: 'mirewood',
        subAreaId: 'stilt-hamlet-shop',
        objectId: 'stilt-shopkeeper',
      },
    });
    expect(shop.stock.length).toBeGreaterThan(0);
    expect(
      shop.stock.every((entry) => entry.buyPrice > 0 && entry.sellPrice > 0),
    ).toBe(true);

    const shopInteraction = await session.getRecord(
      QUEST_FAMILY_IDS.interactions,
      'stilt-hamlet-shop',
      interactionSchema,
    );
    expect(shopInteraction).toMatchObject({
      target: { kind: 'npc', castId: 'stilt-shopkeeper' },
      event: 'interact',
      handlerId: 'world.shop',
    });
    const healInteraction = await session.getRecord(
      QUEST_FAMILY_IDS.interactions,
      'stilt-hamlet-healing',
      interactionSchema,
    );
    expect(healInteraction).toMatchObject({
      target: { kind: 'npc', castId: 'stilt-healer' },
      event: 'interact',
      handlerId: 'world.heal',
    });
    const fieldHeal = await session.getRecord(
      QUEST_FAMILY_IDS.interactions,
      'drowned-bell-field-heal',
      interactionSchema,
    );
    expect(fieldHeal).toMatchObject({
      target: {
        kind: 'object',
        objectId: 'drowned-bell-field-heal',
        site: { zoneId: 'mirewood', subAreaId: 'drowned-bell' },
      },
      event: 'enter',
      handlerId: 'world.field-heal',
    });
  });

  it('authors Swim/Dive at Sunken Lock with a permanent grant and no item or quest gating', async () => {
    const task = await session.getRecord(
      FIELD_TASKS_FAMILY_ID,
      'swim-dive',
      fieldTaskRecordSchema,
    );
    expect(task).toMatchObject({
      id: 'swim-dive',
      zoneId: 'mirewood',
      fieldAbility: 'swim-dive',
    });
    expect(task.steps).toHaveLength(2);
    expect(task.steps.map((step) => step.subAreaId)).toEqual([
      'sunken-lock',
      'sunken-lock',
    ]);
    const finalStep = task.steps[task.steps.length - 1]!;
    expect(finalStep).toMatchObject({
      id: 'lock-crank',
      grantsFieldAbility: 'swim-dive',
      flag: 'world.swim-dive.complete',
    });
    expect(task.steps.map((step) => step.flag)).toEqual([
      'world.swim-dive.flood-wood',
      'world.swim-dive.complete',
    ]);
    for (const flagId of task.steps.map((step) => step.flag)) {
      const flag = await session.getRecord(
        QUEST_FAMILY_IDS.flags,
        flagId,
        flagDeclarationSchema,
      );
      expect(flag.owner).toBe('world');
    }

    const floodWood = await session.getRecord(
      QUEST_FAMILY_IDS.interactions,
      'swim-dive-flood-wood',
      interactionSchema,
    );
    const lockCrank = await session.getRecord(
      QUEST_FAMILY_IDS.interactions,
      'swim-dive-lock-crank',
      interactionSchema,
    );
    expect(floodWood).toMatchObject({
      handlerId: 'world.field-task',
      target: {
        kind: 'object',
        objectId: 'sluice-intake-flood-wood',
        site: { zoneId: 'mirewood', subAreaId: 'sunken-lock' },
      },
      effects: [{ setFlag: 'world.swim-dive.flood-wood' }],
    });
    expect(lockCrank).toMatchObject({
      handlerId: 'world.field-task',
      target: {
        kind: 'object',
        objectId: 'sluice-lock-crank',
        site: { zoneId: 'mirewood', subAreaId: 'sunken-lock' },
      },
      effects: [
        { setFlag: 'world.swim-dive.complete' },
        { grantFieldAbility: 'swim-dive' },
      ],
    });
    // The task consumes no item and grants no item: its effects are the step
    // flag and the permanent ability only.
    for (const interaction of [floodWood, lockCrank]) {
      for (const effect of interaction.effects ?? []) {
        expect(Object.keys(effect)).not.toContain('grantItem');
        expect(Object.keys(effect)).not.toContain('consumeItem');
        expect(Object.keys(effect)).not.toContain('consumeMoney');
      }
    }
    // The task's conditions read only its own world flags: no quest, badge,
    // unique-slot, or completion gate.
    const conditionText = JSON.stringify(lockCrank.condition);
    expect(conditionText).not.toContain('questStatus');
    expect(conditionText).not.toContain('badgeAtLeast');
    expect(conditionText).not.toContain('completionMark');
    expect(conditionText).not.toContain('uniqueSlot');
    expect(JSON.stringify(floodWood.condition)).not.toContain('questStatus');

    const script = await session.getRecord(
      QUEST_FAMILY_IDS.dialogue,
      'swim-dive-lock-crank-script',
      dialogueScriptSchema,
    );
    const speakerIds = script.variants.flatMap((variant) =>
      variant.statements.flatMap((statement) =>
        statement.kind === 'line' && statement.speakerId !== undefined
          ? [statement.speakerId]
          : [],
      ),
    );
    expect(speakerIds).toContain('fenwick');
  });

  it('keys Sedge and Fenwick to the accepted four and two supporting states', async () => {
    const sedge = await session.getRecord(
      QUEST_FAMILY_IDS.cast,
      'sedge',
      castEntrySchema,
    );
    const fenwick = await session.getRecord(
      QUEST_FAMILY_IDS.cast,
      'fenwick',
      castEntrySchema,
    );
    expect(sedge).toMatchObject({
      kind: 'supporting',
      supportingRole: 'zone-local',
      scriptId: 'sedge-talk-script',
    });
    expect(fenwick).toMatchObject({
      kind: 'supporting',
      supportingRole: 'site-resident',
      scriptId: 'fenwick-talk-script',
    });
    const sedgeScript = await session.getRecord(
      QUEST_FAMILY_IDS.dialogue,
      'sedge-talk-script',
      dialogueScriptSchema,
    );
    const fenwickScript = await session.getRecord(
      QUEST_FAMILY_IDS.dialogue,
      'fenwick-talk-script',
      dialogueScriptSchema,
    );
    expect(sedgeScript.variants.map((variant) => variant.id).sort()).toEqual([
      'base',
      'mystery',
      'request',
      'world',
    ]);
    expect(fenwickScript.variants.map((variant) => variant.id).sort()).toEqual([
      'base',
      'changed',
    ]);
    // The unconditional default is last and the state variants are keyed to
    // the accepted Mirewood world flags.
    for (const script of [sedgeScript, fenwickScript]) {
      expect(script.variants[script.variants.length - 1]?.condition).toBeUndefined();
      expect(script.variants[script.variants.length - 1]?.id).toBe('base');
      for (const variant of script.variants) {
        if (variant.id === 'base') continue;
        expect(variant.condition).toBeDefined();
        const text = JSON.stringify(variant.condition);
        expect(text).not.toContain('questStatus');
        expect(text).not.toContain('badgeAtLeast');
      }
    }
    const flags = await Promise.all(
      ['world.swim-dive.flood-wood', 'world.swim-dive.complete', 'world.mirewood.drowned-bell-route-read'].map(
        (flagId) =>
          session.getRecord(QUEST_FAMILY_IDS.flags, flagId, flagDeclarationSchema),
      ),
    );
    expect(flags.every((flag) => flag.owner === 'world')).toBe(true);
  });

  it('links R2 both ways between Millrace Run and Sunken Lock', async () => {
    const millrace = await session.getMap('millrace-run');
    const sunken = await session.getMap('sunken-lock');
    const millraceOut = millrace.objects.find(
      (object) =>
        object.kind === 'transition' && object.id === 'millrace-run-to-sunken-lock',
    );
    expect(millraceOut).toMatchObject({
      kind: 'transition',
      target: {
        zoneId: 'mirewood',
        subAreaId: 'sunken-lock',
        anchorId: 'sunken-lock-from-millrace',
      },
    });
    expect(
      millrace.spawns.some(
        (spawn) => spawn.anchorId === 'millrace-run-from-sunken-lock',
      ),
    ).toBe(true);
    const sunkenOut = sunken.objects.find(
      (object) =>
        object.kind === 'transition' && object.id === 'sunken-lock-to-millrace',
    );
    expect(sunkenOut).toMatchObject({
      kind: 'transition',
      target: {
        zoneId: 'hearthplain',
        subAreaId: 'millrace-run',
        anchorId: 'millrace-run-from-sunken-lock',
      },
    });
    expect(
      sunken.spawns.some((spawn) => spawn.anchorId === 'sunken-lock-from-millrace'),
    ).toBe(true);

    // Internal Mirewood links are reciprocal and target authored anchors.
    const stilt = await session.getMap('stilt-hamlet');
    const targets = stilt.objects
      .filter((object) => object.kind === 'transition')
      .map((object) => object.target);
    for (const [subArea, anchor] of [
      ['drowned-bell', 'drowned-bell-entry'],
      ['sunken-lock', 'sunken-lock-entry'],
      ['bog-sinkhole', 'bog-sinkhole-entry'],
    ] as const) {
      expect(targets).toContainEqual({
        zoneId: 'mirewood',
        subAreaId: subArea,
        anchorId: anchor,
      });
    }
    for (const [mapId, anchor] of [
      ['drowned-bell', 'stilt-hamlet-from-drowned-bell'],
      ['sunken-lock', 'stilt-hamlet-from-sunken-lock'],
      ['bog-sinkhole', 'stilt-hamlet-from-bog-sinkhole'],
    ] as const) {
      const map = await session.getMap(mapId);
      expect(
        map.objects.some(
          (object) =>
            object.kind === 'transition' &&
            object.target.zoneId === 'mirewood' &&
            object.target.subAreaId === 'stilt-hamlet' &&
            object.target.anchorId === anchor,
        ),
      ).toBe(true);
      expect(stilt.spawns.some((spawn) => spawn.anchorId === anchor)).toBe(true);
    }
  });

  it('adds no Mirewood gym, ordinary trainer class, or rival battle', async () => {
    expect((await session.listGyms()).every((gym) => gym.zoneId !== 'mirewood')).toBe(
      true,
    );
    expect(await session.listRecordIds('trainer-classes')).toHaveLength(12);
    expect(await session.listRivalBattles()).toHaveLength(5);
    expect(
      (await session.listRivalBattles()).filter(
        (battle) => battle.zoneId === 'mirewood',
      ),
    ).toEqual([]);
    // The field ticket authors no quest: every Mirewood interaction it adds
    // is a service, waypoint, route-stone, or field-task interaction. The
    // story ticket (#170) re-keys Sedge and Fenwick separately, so those two
    // dialogue interactions are asserted by the story tests.
    const interactions = await Promise.all(
      [
        'stilt-hamlet-waypoint',
        'drowned-bell-waypoint',
        'sunken-lock-waypoint',
        'bog-sinkhole-waypoint',
        'drowned-bell-route-stone',
        'drowned-bell-field-heal',
        'stilt-hamlet-healing',
        'stilt-hamlet-shop',
        'swim-dive-flood-wood',
        'swim-dive-lock-crank',
      ].map((id) =>
        session.getRecord(QUEST_FAMILY_IDS.interactions, id, interactionSchema),
      ),
    );
    for (const interaction of interactions) {
      expect(JSON.stringify(interaction.effects ?? [])).not.toContain(
        'discoverQuest',
      );
    }
  });
});
