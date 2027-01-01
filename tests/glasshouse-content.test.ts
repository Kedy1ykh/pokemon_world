import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadDialogueCatalog } from '@pokeworld/application';
import {
  QUEST_FAMILY_IDS,
  WORLD_INDEX_FAMILY_ID,
  applyQuestEffects,
  dialogueScriptSchema,
  flagDeclarationSchema,
  interactionSchema,
  interactionTarget,
  isTileBlocked,
  validateSaveSnapshot,
  worldIndexRecordSchema,
  type RuntimeMapRecord,
} from '@pokeworld/core';
import {
  cleanupTempDirs,
} from './support/content-fixtures';
import { createMemorySaveService } from './support/memory-save-service';
import { buildSaveFixture } from './support/save-fixture';
import {
  loadProductionSaveContent,
  type ProductionSaveContent,
} from './support/save-content';

let content: ProductionSaveContent;

beforeAll(async () => {
  content = await loadProductionSaveContent();
}, 180000);

afterAll(cleanupTempDirs);

function tileOf(object: { x: number; y: number }): { x: number; y: number } {
  return { x: Math.floor(object.x / 16), y: Math.floor(object.y / 16) };
}

/** Walkable tiles reachable from one start tile under the authored collision. */
function reachableTiles(
  map: RuntimeMapRecord,
  start: { x: number; y: number },
): Set<string> {
  const seen = new Set([`${start.x},${start.y}`]);
  const queue: Array<[number, number]> = [[start.x, start.y]];
  while (queue.length > 0) {
    const [x, y] = queue.shift()!;
    for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]] as const) {
      const nextX = x + dx;
      const nextY = y + dy;
      const key = `${nextX},${nextY}`;
      if (seen.has(key) || isTileBlocked(map, nextX, nextY)) continue;
      seen.add(key);
      queue.push([nextX, nextY]);
    }
  }
  return seen;
}

async function mapRecord(id: string): Promise<RuntimeMapRecord> {
  return content.session.getMap(id);
}

async function interaction(id: string) {
  return content.session.getRecord(
    QUEST_FAMILY_IDS.interactions,
    id,
    interactionSchema,
  );
}

async function flag(id: string) {
  return content.session.getRecord(
    QUEST_FAMILY_IDS.flags,
    id,
    flagDeclarationSchema,
  );
}

const EXHIBITS = [
  { id: 'rhyhorn', name: 'Rhyhorn', biome: 'savanna', level: 22 },
  { id: 'tauros', name: 'Tauros', biome: 'savanna', level: 22 },
  { id: 'lapras', name: 'Lapras', biome: 'coastal', level: 32 },
  { id: 'dondozo', name: 'Dondozo', biome: 'coastal', level: 16 },
  { id: 'aerodactyl', name: 'Aerodactyl', biome: 'canyon', level: 53 },
  { id: 'klawf', name: 'Klawf', biome: 'canyon', level: 45 },
  { id: 'eiscue', name: 'Eiscue', biome: 'polar', level: 32 },
  { id: 'cryogonal', name: 'Cryogonal', biome: 'polar', level: 32 },
] as const;

const BIOMES = ['savanna', 'coastal', 'canyon', 'polar'] as const;

function viewedFlag(exhibitId: string): string {
  return `world.harborline.glasshouse-exhibit-${exhibitId}-viewed`;
}

describe('Glasshouse instanced interior', () => {
  it('authors the Glasshouse as a Harborline instanced interior and links the Academy/Library entrance', async () => {
    const glasshouse = await mapRecord('glasshouse');
    expect(glasshouse).toMatchObject({
      id: 'glasshouse',
      name: 'The Glasshouse',
      zoneId: 'harborline',
      subAreaId: 'glasshouse',
      environment: 'interior',
    });
    expect(
      glasshouse.spawns.some(
        (spawn) =>
          spawn.role === 'player-start' && spawn.anchorId === 'glasshouse-start',
      ),
    ).toBe(true);
    expect(
      glasshouse.spawns.some(
        (spawn) => spawn.role === 'entry' && spawn.anchorId === 'glasshouse-entry',
      ),
    ).toBe(true);

    const worldIndex = await content.session.getRecord(
      WORLD_INDEX_FAMILY_ID,
      'glasshouse',
      worldIndexRecordSchema,
    );
    expect(worldIndex.fastTravel).toBe('disabled');
    expect(worldIndex.fastTravelReason).toMatch(/Glasshouse/);

    const academy = await mapRecord('academy-library');
    const entry = academy.objects.find(
      (object) =>
        object.kind === 'transition' &&
        object.id === 'academy-library-to-glasshouse',
    );
    expect(entry).toMatchObject({
      kind: 'transition',
      trigger: 'enter',
      target: {
        zoneId: 'harborline',
        subAreaId: 'glasshouse',
        anchorId: 'glasshouse-entry',
      },
    });
    const returnSpawn = academy.spawns.find(
      (spawn) => spawn.anchorId === 'academy-library-from-glasshouse',
    );
    expect(returnSpawn).toMatchObject({ role: 'entry' });

    const exit = glasshouse.objects.find(
      (object) => object.kind === 'transition' && object.id === 'glasshouse-exit',
    );
    expect(exit).toMatchObject({
      kind: 'transition',
      trigger: 'enter',
      target: {
        zoneId: 'harborline',
        subAreaId: 'academy-library',
        anchorId: 'academy-library-from-glasshouse',
      },
    });

    // The entrance is reachable from the Academy player start, and the
    // Glasshouse exits back to the authored Academy return anchor.
    const start = academy.spawns.find(
      (spawn) => spawn.role === 'player-start',
    );
    expect(start).toBeDefined();
    const entryTile = tileOf(entry as { x: number; y: number });
    expect(
      reachableTiles(academy, { x: start!.tileX, y: start!.tileY }).has(
        `${entryTile.x},${entryTile.y}`,
      ),
    ).toBe(true);
    expect(
      reachableTiles(academy, { x: start!.tileX, y: start!.tileY }).has(
        `${returnSpawn!.tileX},${returnSpawn!.tileY}`,
      ),
    ).toBe(true);
  });

  it('presents the eight accepted exhibits in four curated biomes as reachable interactions', async () => {
    const glasshouse = await mapRecord('glasshouse');
    const entry = glasshouse.spawns.find(
      (spawn) => spawn.role === 'entry' && spawn.anchorId === 'glasshouse-entry',
    );
    expect(entry).toBeDefined();
    const reachable = reachableTiles(glasshouse, {
      x: entry!.tileX,
      y: entry!.tileY,
    });

    const exhibitProps = glasshouse.objects.filter(
      (object) =>
        object.kind === 'prop' && object.id.startsWith('glasshouse-exhibit-'),
    );
    expect(exhibitProps.map((object) => object.id).sort()).toEqual(
      EXHIBITS.map((exhibit) => `glasshouse-exhibit-${exhibit.id}`).sort(),
    );

    for (const biome of BIOMES) {
      expect(
        EXHIBITS.filter((exhibit) => exhibit.biome === biome),
        biome,
      ).toHaveLength(2);
    }

    const dialogue = await loadDialogueCatalog(content.session);
    for (const exhibit of EXHIBITS) {
      const objectId = `glasshouse-exhibit-${exhibit.id}`;
      const viewed = viewedFlag(exhibit.id);
      const prop = exhibitProps.find((object) => object.id === objectId);
      expect(prop, exhibit.id).toMatchObject({
        kind: 'prop',
        blocks: true,
        label: `${exhibit.name} exhibit`,
      });
      // A labelled prop with no interactionId is faceable from the tile
      // below and resolves both the first-visit and revisit bindings.
      const propTile = tileOf(prop as { x: number; y: number });
      const target = interactionTarget(
        glasshouse,
        { tileX: propTile.x, tileY: propTile.y + 1, facing: 'up' },
        new Set<string>(),
      );
      expect(target?.id, exhibit.id).toBe(objectId);
      const bindings = await dialogue.findInteractions({
        object: target!,
        zoneId: 'harborline',
        subAreaId: 'glasshouse',
        event: 'interact',
      });
      expect(bindings.map((binding) => binding.id), exhibit.id).toEqual([
        objectId,
        `${objectId}-revisit`,
      ]);
      expect(
        await content.session.getGlasshouseExhibit(exhibit.id),
        exhibit.id,
      ).toMatchObject({
        id: exhibit.id,
        speciesId: exhibit.id,
        biome: exhibit.biome,
        level: exhibit.level,
      });

      const first = await interaction(objectId);
      expect(first, exhibit.id).toMatchObject({
        target: {
          kind: 'object',
          objectId,
          site: { zoneId: 'harborline', subAreaId: 'glasshouse' },
        },
        event: 'interact',
        condition: { not: { flag: viewed } },
        scriptId: `${objectId}-script`,
        effects: [{ setFlag: viewed }],
      });
      expect(first.handlerId, exhibit.id).toBeUndefined();

      const revisit = await interaction(`${objectId}-revisit`);
      expect(revisit, exhibit.id).toMatchObject({
        target: {
          kind: 'object',
          objectId,
          site: { zoneId: 'harborline', subAreaId: 'glasshouse' },
        },
        event: 'interact',
        condition: { flag: viewed },
        scriptId: `${objectId}-revisit-script`,
      });
      expect(revisit.effects, exhibit.id).toBeUndefined();
      expect(revisit.handlerId, exhibit.id).toBeUndefined();

      expect(await flag(viewed), exhibit.id).toMatchObject({
        id: viewed,
        owner: 'world',
        initial: false,
      });

      const firstScript = await content.session.getRecord(
        QUEST_FAMILY_IDS.dialogue,
        `${objectId}-script`,
        dialogueScriptSchema,
      );
      expect(firstScript.variants, exhibit.id).toHaveLength(1);
      const firstText = JSON.stringify(firstScript.variants[0]!.statements);
      expect(firstText, exhibit.id).toContain(exhibit.name);
      expect(firstText, exhibit.id).toContain(exhibit.biome);
      expect(firstText, exhibit.id).toContain(`Lv. ${exhibit.level}`);
      const revisitScript = await content.session.getRecord(
        QUEST_FAMILY_IDS.dialogue,
        `${objectId}-revisit-script`,
        dialogueScriptSchema,
      );
      expect(revisitScript.variants, exhibit.id).toHaveLength(1);
      expect(
        JSON.stringify(revisitScript.variants[0]!.statements),
        exhibit.id,
      ).toContain('just as you left it');

      // Each exhibit can be faced from a walkable tile reachable from the
      // Glasshouse entry, and the exit is reachable from that same entry.
      const tile = tileOf(prop as { x: number; y: number });
      expect(
        ([[0, -1], [0, 1], [-1, 0], [1, 0]] as const).some(([dx, dy]) =>
          reachable.has(`${tile.x + dx},${tile.y + dy}`),
        ),
        exhibit.id,
      ).toBe(true);
    }

    const exit = glasshouse.objects.find(
      (object) => object.kind === 'transition' && object.id === 'glasshouse-exit',
    );
    expect(exit).toBeDefined();
    const exitTile = tileOf(exit as { x: number; y: number });
    expect(reachable.has(`${exitTile.x},${exitTile.y}`)).toBe(true);
  });

  it('persists every exhibit view through the interaction effect and accepted save/load path', async () => {
    let snapshot = buildSaveFixture(content);
    const dialogue = await loadDialogueCatalog(content.session);
    const glasshouse = await mapRecord('glasshouse');

    for (const exhibit of EXHIBITS) {
      const objectId = `glasshouse-exhibit-${exhibit.id}`;
      const viewed = viewedFlag(exhibit.id);
      const first = await interaction(objectId);
      expect(first.effects, exhibit.id).toEqual([{ setFlag: viewed }]);
      const applied = applyQuestEffects(snapshot, first.effects ?? [], {
        facts: content.facts,
      });
      expect(applied.ok, exhibit.id).toBe(true);
      if (!applied.ok) return;
      snapshot = applied.snapshot;
      expect(snapshot.flags, exhibit.id).toContain(viewed);
    }

    const revisitAfterView = async (candidate: typeof snapshot): Promise<void> => {
      for (const exhibit of EXHIBITS) {
        const objectId = `glasshouse-exhibit-${exhibit.id}`;
        const prop = glasshouse.objects.find(
          (object) => object.kind === 'prop' && object.id === objectId,
        );
        expect(prop, exhibit.id).toBeDefined();
        const bindings = await dialogue.findInteractions({
          object: prop!,
          zoneId: 'harborline',
          subAreaId: 'glasshouse',
          event: 'interact',
        });
        const matched = bindings.find(
          (binding) =>
            binding.condition === undefined ||
            dialogue.conditionHolds(binding.condition, candidate),
        );
        expect(matched?.id, exhibit.id).toBe(`${objectId}-revisit`);
      }
    };
    await revisitAfterView(snapshot);

    const memory = createMemorySaveService({
      validate: (candidate) => validateSaveSnapshot(candidate, content.facts),
    });
    const wrote = await memory.service.writeSnapshot('slot-1', snapshot);
    expect(wrote.ok).toBe(true);
    const loaded = await memory.service.readSlot('slot-1');
    expect(loaded.outcome).toBe('loaded');
    if (loaded.outcome !== 'loaded' || loaded.snapshot === undefined) return;
    for (const exhibit of EXHIBITS) {
      expect(loaded.snapshot.flags, exhibit.id).toContain(
        viewedFlag(exhibit.id),
      );
    }
    await revisitAfterView(loaded.snapshot);
  });
});
