import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DirectoryChunkSource } from '@pokeworld/adapters';
import {
  loadServiceCatalog,
  openContent,
  type ContentSession,
  type ServiceCatalog,
} from '@pokeworld/application';
import {
  FIELD_ABILITY_IDS,
  GYMS_FAMILY_ID,
  QUEST_FAMILY_IDS,
  castEntrySchema,
  dialogueScriptSchema,
  flagDeclarationSchema,
  gymRecordSchema,
  interactionSchema,
  questSchema,
  resolveVisibleSpawns,
  type RuntimeMapRecord,
  type WildEntryRecord,
  type ZoneAppearanceRecord,
} from '@pokeworld/core';
import {
  cleanupTempDirs,
  makeTempDir,
  productionContentPath,
  readJson,
  runCli,
} from './support/content-fixtures';

let session: ContentSession;
let services: ServiceCatalog;

const GLIMMERWOOD_MAPS = [
  'hollowheart',
  'hollowheart-healing',
  'hollowheart-shop',
  'root-caves',
  'moss-shrines',
  'haunted-grove',
] as const;

beforeAll(async () => {
  const outDir = makeTempDir('m3-glimmerwood-content');
  const built = runCli('build-content', [
    '--content-dir',
    productionContentPath,
    '--out',
    outDir,
  ]);
  expect(built.status, built.stderr).toBe(0);
  const manifest = readJson(path.join(outDir, 'manifest.json'));
  session = await openContent(
    manifest,
    new DirectoryChunkSource(path.join(outDir, 'chunks')),
  );
  services = await loadServiceCatalog(session);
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

describe('Glimmerwood authored maps, sites, and spawn nodes', () => {
  it('authors the four sub-areas and two service interiors as Glimmerwood maps', async () => {
    const mapIds = new Set(session.listMapIds());
    for (const id of GLIMMERWOOD_MAPS) {
      expect(mapIds.has(id), id).toBe(true);
    }
    const expected: Record<string, { subAreaId: string; environment: string }> = {
      hollowheart: { subAreaId: 'hollowheart', environment: 'town' },
      'root-caves': { subAreaId: 'root-caves', environment: 'field' },
      'moss-shrines': { subAreaId: 'moss-shrines', environment: 'field' },
      'haunted-grove': { subAreaId: 'haunted-grove', environment: 'field' },
      'hollowheart-shop': {
        subAreaId: 'hollowheart-shop',
        environment: 'interior',
      },
      'hollowheart-healing': {
        subAreaId: 'hollowheart-healing',
        environment: 'interior',
      },
    };
    for (const [id, fact] of Object.entries(expected)) {
      const record = await map(id);
      expect(record).toMatchObject({
        id,
        zoneId: 'glimmerwood',
        ...fact,
      });
    }
    expect(siteKinds(await map('hollowheart'))).toEqual(
      expect.arrayContaining([
        'waypoint',
        'poi',
        'landmark',
        'shop',
        'healing-service',
        'field-healing-point',
      ]),
    );
    for (const id of ['root-caves', 'moss-shrines', 'haunted-grove']) {
      expect(siteKinds(await map(id)), id).toEqual(
        expect.arrayContaining(['waypoint', 'lair', 'poi']),
      );
    }
    expect(siteKinds(await map('moss-shrines'))).toContain('route-stone');
    expect(siteKinds(await map('hollowheart-shop'))).toContain('shop');
    expect(siteKinds(await map('hollowheart-healing'))).toContain(
      'healing-service',
    );
  });

  it('places the three Glimmerwood lairs and four waypoints as accepted sites', async () => {
    const maps = await Promise.all(GLIMMERWOOD_MAPS.map((id) => map(id)));
    const siteKindsById = new Map<string, string>();
    for (const record of maps) {
      for (const object of record.objects) {
        if (object.kind === 'site') {
          siteKindsById.set(object.id, object.siteKind);
        }
      }
    }
    expect([...siteKindsById.entries()].filter(([, kind]) => kind === 'lair').map(([id]) => id).sort()).toEqual([
      'haunted-grove-lair',
      'moss-shrines-lair',
      'root-caves-lair',
    ]);
    expect([...siteKindsById.entries()].filter(([, kind]) => kind === 'waypoint').map(([id]) => id).sort()).toEqual([
      'haunted-grove-waypoint',
      'hollowheart-waypoint',
      'moss-shrines-waypoint',
      'root-caves-waypoint',
    ]);
  });

  it('authors every Glimmerwood primary and secondary appearance as its accepted node count', async () => {
    const appearances = (await session.listZoneAppearances()).filter(
      (appearance) => appearance.zoneId === 'glimmerwood',
    );
    const primary = appearances.filter(
      (appearance) => appearance.placement === 'primary',
    );
    const secondary = appearances.filter(
      (appearance) => appearance.placement === 'secondary',
    );
    expect(primary).toHaveLength(33);
    expect(
      primary.reduce(
        (total, appearance) => total + appearance.activeSpawnRange.max,
        0,
      ),
    ).toBe(179);
    expect(secondary).toHaveLength(18);
    expect(
      secondary.reduce(
        (total, appearance) => total + appearance.activeSpawnRange.max,
        0,
      ),
    ).toBe(94);

    const maps = (
      await Promise.all(
        [...session.listMapIds()].sort().map((id) => session.getMap(id)),
      )
    ).filter((record) => record.zoneId === 'glimmerwood');
    const wildNodes = maps.flatMap((record) =>
      record.spawns
        .filter((spawn) => spawn.role === 'wild')
        .map((spawn) => ({ map: record, spawn })),
    );
    expect(wildNodes).toHaveLength(273);
    const appearanceIds = new Set(appearances.map((appearance) => appearance.id));
    const appearanceById: Record<string, ZoneAppearanceRecord> = {};
    for (const appearance of appearances) appearanceById[appearance.id] = appearance;
    for (const { spawn } of wildNodes) {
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
    const zone = await session.getZone('glimmerwood');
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

describe('Glimmerwood services and the Glide field task', () => {
  it('binds the Hollowheart shop, healing service, and field-healing point', async () => {
    const shop = services.shops['shop-hollowheart'];
    expect(shop).toMatchObject({
      id: 'shop-hollowheart',
      tier: 'T1',
      site: {
        zoneId: 'glimmerwood',
        subAreaId: 'hollowheart-shop',
        objectId: 'hollowheart-shopkeeper',
      },
    });
    expect(shop?.stock).toHaveLength(17);
    expect(shop?.stock).toEqual(services.shops['shop-starter-town']?.stock);

    expect(await interaction('hollowheart-shop')).toMatchObject({
      target: { kind: 'npc', castId: 'hollowheart-shopkeeper' },
      event: 'interact',
      handlerId: 'world.shop',
    });
    expect(await interaction('hollowheart-healing')).toMatchObject({
      target: { kind: 'npc', castId: 'hollowheart-healer' },
      event: 'interact',
      handlerId: 'world.heal',
    });
    expect(await interaction('hollowheart-field-heal')).toMatchObject({
      target: {
        kind: 'object',
        objectId: 'hollowheart-field-heal',
        site: { zoneId: 'glimmerwood', subAreaId: 'hollowheart' },
      },
      event: 'enter',
      handlerId: 'world.field-heal',
    });

    const home = await map('hollowheart-shop');
    expect(
      home.objects.some(
        (object) =>
          object.kind === 'npc' && object.id === 'hollowheart-shopkeeper',
      ),
    ).toBe(true);
    const healing = await map('hollowheart-healing');
    expect(
      healing.objects.some(
        (object) =>
          object.kind === 'npc' && object.id === 'hollowheart-healer',
      ),
    ).toBe(true);
    const town = await map('hollowheart');
    expect(
      town.objects.some(
        (object) =>
          object.kind === 'site' &&
          object.id === 'hollowheart-field-heal' &&
          object.siteKind === 'field-healing-point',
      ),
    ).toBe(true);
    expect(
      town.objects.some(
        (object) =>
          object.kind === 'site' &&
          object.id === 'hollowheart-healing-service' &&
          object.siteKind === 'healing-service',
      ),
    ).toBe(true);
  });

  it('discovers all four Glimmerwood waypoints with no ability or quest condition', async () => {
    for (const id of [
      'hollowheart-waypoint',
      'root-caves-waypoint',
      'moss-shrines-waypoint',
      'haunted-grove-waypoint',
    ]) {
      const record = await interaction(id);
      expect(record.condition, id).toBeUndefined();
      expect(record.effects, id).toEqual([{ discoverWaypoint: id }]);
      expect(record.scriptId, id).toBe(`${id}-script`);
    }
  });

  it('authors the Glide task at the Canopy Sail with its flags, final ability, and no item consumption', async () => {
    const task = services.fieldTasks.glide;
    expect(task).toMatchObject({
      id: 'glide',
      zoneId: 'glimmerwood',
      fieldAbility: 'glide',
    });
    expect(task?.steps.map((step) => step.id)).toEqual([
      'sail-lines',
      'haul-sail',
      'first-updraft',
    ]);
    expect(task?.steps.map((step) => step.flag)).toEqual([
      'world.glide.sail-lines',
      'world.glide.haul',
      'world.glide.complete',
    ]);
    expect(task?.steps.map((step) => step.objectId)).toEqual([
      'canopy-sail-lines',
      'canopy-sail',
      'canopy-sail-updraft',
    ]);
    expect(task?.steps.at(-1)?.grantsFieldAbility).toBe('glide');
    expect(
      task?.steps.filter((step) => step.grantsFieldAbility !== undefined),
    ).toHaveLength(1);
    expect(FIELD_ABILITY_IDS).toContain('glide');

    const first = await interaction('glide-sail-lines');
    const second = await interaction('glide-haul-sail');
    const third = await interaction('glide-first-updraft');
    expect(first.effects).toEqual([
      { setFlag: 'world.glide.sail-lines' },
    ]);
    expect(second.effects).toEqual([{ setFlag: 'world.glide.haul' }]);
    expect(third.effects).toEqual([
      { setFlag: 'world.glide.complete' },
      { grantFieldAbility: 'glide' },
    ]);
    for (const record of [first, second, third]) {
      expect(record.handlerId).toBe('world.field-task');
      expect(record.condition).not.toBeUndefined();
      expect(JSON.stringify(record.condition)).not.toContain('fieldAbility');
      expect(JSON.stringify(record.effects)).not.toMatch(
        /grantItem|consumeItem|removeItem|useItem/,
      );
    }
    for (const id of [
      'world.glide.sail-lines',
      'world.glide.haul',
      'world.glide.complete',
    ]) {
      const flag = await session.getRecord(
        QUEST_FAMILY_IDS.flags,
        id,
        flagDeclarationSchema,
      );
      expect(flag).toMatchObject({ id, owner: 'world', initial: false });
    }
    const town = await map('hollowheart');
    for (const objectId of [
      'canopy-sail-lines',
      'canopy-sail',
      'canopy-sail-updraft',
    ]) {
      expect(
        town.objects.some(
          (object) => object.id === objectId && object.kind === 'prop',
        ),
        objectId,
      ).toBe(true);
    }
  });
});

describe('Glimmerwood supporting cast and R1 transitions', () => {
  it('keys Bracken and Nettle to exactly the accepted state slots and declared flags', async () => {
    const bracken = await session.getRecord(
      QUEST_FAMILY_IDS.cast,
      'bracken',
      castEntrySchema,
    );
    expect(bracken).toMatchObject({
      id: 'bracken',
      kind: 'supporting',
      supportingRole: 'zone-local',
      scriptId: 'bracken-talk-script',
    });
    const nettle = await session.getRecord(
      QUEST_FAMILY_IDS.cast,
      'nettle',
      castEntrySchema,
    );
    expect(nettle).toMatchObject({
      id: 'nettle',
      kind: 'supporting',
      supportingRole: 'site-resident',
      scriptId: 'nettle-talk-script',
    });

    const brackenScript = await session.getRecord(
      QUEST_FAMILY_IDS.dialogue,
      'bracken-talk-script',
      dialogueScriptSchema,
    );
    expect(brackenScript.variants.map((variant) => variant.id).sort()).toEqual([
      'base',
      'mystery',
      'request',
      'world',
    ]);
    expect(brackenScript.variants.at(-1)?.id).toBe('base');
    expect(brackenScript.variants.at(-1)?.condition).toBeUndefined();
    const brackenConditions = Object.fromEntries(
      brackenScript.variants
        .filter((variant) => variant.id !== 'base')
        .map((variant) => [variant.id, variant.condition]),
    );
    expect(brackenConditions).toEqual({
      request: {
        any: [
          { questStatus: 'side.moss-clock', status: 'active' },
          { questStatus: 'side.high-walk', status: 'active' },
        ],
      },
      mystery: {
        questStatus: 'side.lantern-in-the-flower-glade',
        status: 'active',
      },
      world: {
        any: [
          { questStatus: 'side.moss-clock', status: 'complete' },
          {
            questStatus: 'side.lantern-in-the-flower-glade',
            status: 'complete',
          },
          { questStatus: 'side.high-walk', status: 'complete' },
        ],
      },
    });

    const nettleScript = await session.getRecord(
      QUEST_FAMILY_IDS.dialogue,
      'nettle-talk-script',
      dialogueScriptSchema,
    );
    expect(nettleScript.variants.map((variant) => variant.id).sort()).toEqual([
      'base',
      'changed',
    ]);
    expect(nettleScript.variants.at(-1)?.id).toBe('base');
    expect(nettleScript.variants.at(-1)?.condition).toBeUndefined();
    expect(
      nettleScript.variants.find((variant) => variant.id === 'changed')
        ?.condition,
    ).toEqual({
      any: [
        { questStatus: 'side.high-walk', status: 'active' },
        { questStatus: 'side.high-walk', status: 'complete' },
      ],
    });

    for (const id of ['bracken', 'nettle']) {
      expect(
        await interaction(`${id}-talk`),
        id,
      ).toMatchObject({
        target: { kind: 'npc', castId: id },
        event: 'interact',
        scriptId: `${id}-talk-script`,
      });
    }
  });

  it('connects Old Barrow and Hollowheart in both directions as R1', async () => {
    const oldBarrow = await map('old-barrow');
    const hollowheart = await map('hollowheart');
    const toHollowheart = oldBarrow.objects.find(
      (object) =>
        object.kind === 'transition' &&
        object.id === 'old-barrow-to-hollowheart',
    );
    expect(toHollowheart).toMatchObject({
      kind: 'transition',
      target: {
        zoneId: 'glimmerwood',
        subAreaId: 'hollowheart',
        anchorId: 'hollowheart-from-old-barrow',
      },
    });
    const toOldBarrow = hollowheart.objects.find(
      (object) =>
        object.kind === 'transition' &&
        object.id === 'hollowheart-to-old-barrow',
    );
    expect(toOldBarrow).toMatchObject({
      kind: 'transition',
      target: {
        zoneId: 'hearthplain',
        subAreaId: 'old-barrow',
        anchorId: 'old-barrow-from-hollowheart',
      },
    });
    expect(
      hollowheart.spawns.some(
        (spawn) => spawn.anchorId === 'hollowheart-from-old-barrow',
      ),
    ).toBe(true);
    expect(
      oldBarrow.spawns.some(
        (spawn) => spawn.anchorId === 'old-barrow-from-hollowheart',
      ),
    ).toBe(true);
    expect(
      oldBarrow.objects.some(
        (object) =>
          object.kind === 'transition' &&
          object.id === 'old-barrow-to-millrace',
      ),
    ).toBe(true);
  });
});

describe('Glimmerwood no-gating and ticket boundaries', () => {
  it('leaves Glimmerwood maps free of ability-gated transitions and lair gates', async () => {
    for (const id of GLIMMERWOOD_MAPS) {
      const record = await map(id);
      for (const object of record.objects) {
        if (object.kind === 'transition') {
          expect(object.hiddenWhenFlag, `${id}.${object.id}`).toBeUndefined();
          // M3-48 and later quest batches gate confrontation-room entrances on
          // their quest's open flag; the zone's own transitions stay ungated.
          const questGated =
            object.visibleWhenFlag?.startsWith('legendary.') === true ||
            object.visibleWhenFlag?.startsWith('mythical.') === true;
          if (!questGated) {
            expect(object.visibleWhenFlag, `${id}.${object.id}`).toBeUndefined();
          }
        }
        if (object.kind === 'site' && object.siteKind === 'lair') {
          expect(object.interactionId, `${id}.${object.id}`).toBeUndefined();
        }
      }
    }
    const oldBarrow = await map('old-barrow');
    const r1 = oldBarrow.objects.find(
      (object) => object.id === 'old-barrow-to-hollowheart',
    );
    expect(r1).toBeDefined();
  });

  it('carries only the accepted Glimmerwood stories, gym, and cast', async () => {
    const questIds = session.listRecordIds(QUEST_FAMILY_IDS.quests);
    const quests = await Promise.all(
      questIds.map((id) =>
        session.getRecord(QUEST_FAMILY_IDS.quests, id, questSchema),
      ),
    );
    expect(
      quests
        .filter(
          (quest) => 'zoneId' in quest && quest.zoneId === 'glimmerwood',
        )
        .map((quest) => quest.id)
        .sort(),
    ).toEqual([
      'side.high-walk',
      'side.lantern-in-the-flower-glade',
      'side.moss-clock',
    ]);

    const gymIds = session.listRecordIds(GYMS_FAMILY_ID);
    const gyms = await Promise.all(
      gymIds.map((id) =>
        session.getRecord(GYMS_FAMILY_ID, id, gymRecordSchema),
      ),
    );
    expect(
      gyms.filter((gym) => gym.zoneId === 'glimmerwood').map((gym) => gym.id),
    ).toEqual(['gym-glimmerwood']);

    const allowedNpcIds = new Set([
      'bracken',
      'nettle',
      'lark',
      'tansy',
      'hollowheart-shopkeeper',
      'hollowheart-healer',
      // M3-55 Thundurus lead role merged after this batch was authored.
      'hollowheart-forest-keeper',
    ]);
    for (const id of GLIMMERWOOD_MAPS) {
      const record = await map(id);
      const npcIds = record.objects
        .filter((object) => object.kind === 'npc')
        .map((object) => object.id);
      for (const npcId of npcIds) {
        expect(allowedNpcIds.has(npcId), `${id}.${npcId}`).toBe(true);
      }
      if (id === 'hollowheart') {
        expect(siteKinds(record), id).toContain('gym');
      } else {
        expect(siteKinds(record), id).not.toContain('gym');
      }
    }
  });
});
