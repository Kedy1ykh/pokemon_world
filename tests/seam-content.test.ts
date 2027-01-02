import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  QUEST_FAMILY_IDS,
  TRAINER_PLACEMENTS_FAMILY_ID,
  WORLD_INDEX_FAMILY_ID,
  dialogueScriptSchema,
  interactionSchema,
  isTileBlocked,
  resolveVisibleSpawns,
  trainerPlacementRecordSchema,
  worldIndexRecordSchema,
  type RuntimeMapRecord,
  type WildEntryRecord,
  type ZoneAppearanceRecord,
} from '@pokeworld/core';
import { cleanupTempDirs } from './support/content-fixtures';
import {
  loadProductionSaveContent,
  type ProductionSaveContent,
} from './support/save-content';

const LAYERS = [
  {
    id: 'seam-warp',
    name: 'The Warp',
    subAreaId: 'warp',
    entranceId: 'sealed-ruin-to-seam-warp',
    returnAnchor: 'sealed-ruin-from-seam-warp',
  },
  {
    id: 'seam-rift',
    name: 'The Rift',
    subAreaId: 'rift',
    entranceId: 'sealed-ruin-to-seam-rift',
    returnAnchor: 'sealed-ruin-from-seam-rift',
  },
  {
    id: 'seam-inverse',
    name: 'The Inverse',
    subAreaId: 'inverse',
    entranceId: 'sealed-ruin-to-seam-inverse',
    returnAnchor: 'sealed-ruin-from-seam-inverse',
  },
] as const;

const WARP_HABITAT = 'ultra_space_wormhole_alien_world';
const RIFT_HABITAT = 'time_space_anomalies';
const POD_INTERACTION_ID = 'seam-warp-deep-sea-pod-gate';
/**
 * Wave-3 Legendary/Mythical quests author their trials on the Seam layers.
 * These interactions belong to `legendary.palkia`, `legendary.giratina`,
 * `mythical.deoxys`, `mythical.hoopa`, `legendary.dialga`, and
 * `legendary.necrozma`; the Seam's own field content still adds no other
 * interaction.
 */
const SEAM_QUEST_INTERACTION_IDS = [
  'deoxys-face-attack',
  'deoxys-face-defense',
  'deoxys-face-speed',
  'deoxys-face-wit',
  'deoxys-signal-array-seat',
  'dialga-hand-bell',
  'dialga-hand-shadow',
  'dialga-hand-water',
  'dialga-loop-bell',
  'dialga-loop-shadow',
  'dialga-loop-water',
  'dialga-mark-bell',
  'dialga-mark-shadow',
  'dialga-mark-water',
  'giratina-anti-altar',
  'giratina-crack-1',
  'giratina-crack-2',
  'giratina-crack-3',
  'hoopa-ring-gate-oasis',
  'hoopa-ring-gate-port',
  'hoopa-ring-gate-works',
  'hoopa-ring-return-oasis',
  'hoopa-ring-return-port',
  'hoopa-ring-return-works',
  'koraidon-claw-marks',
  'koraidon-era-stone-first',
  'koraidon-era-stone-second',
  'koraidon-era-stone-third',
  'koraidon-past-echo-first',
  'koraidon-past-echo-second',
  'koraidon-past-echo-third',
  'koraidon-roost-nest',
  'miraidon-charge-scars',
  'miraidon-charge-stone-first',
  'miraidon-charge-stone-second',
  'miraidon-charge-stone-third',
  'miraidon-junction-first',
  'miraidon-junction-second',
  'miraidon-junction-third',
  'miraidon-light-trails',
  'necrozma-gate-crystal',
  'necrozma-gate-moon',
  'necrozma-gate-sun',
  'necrozma-wound-crystal',
  'necrozma-wound-moon',
  'necrozma-wound-sun',
  'palkia-fold-rail',
  'palkia-fold-stair',
  'palkia-fold-street',
  'palkia-folded-threshold',
  'palkia-fragment-rail',
  'palkia-fragment-stair',
  'palkia-fragment-street',
  'palkia-hinge-rail',
  'palkia-hinge-stair',
  'palkia-hinge-street',
  'palkia-seam-1',
  'palkia-seam-2',
  'palkia-seam-3',
] as const;

let content: ProductionSaveContent;

beforeAll(async () => {
  content = await loadProductionSaveContent();
}, 180000);

afterAll(cleanupTempDirs);

async function mapRecord(id: string): Promise<RuntimeMapRecord> {
  return content.session.getMap(id);
}

function tileOf(
  object: { x: number; y: number },
  record: RuntimeMapRecord,
): { x: number; y: number } {
  return {
    x: Math.floor(object.x / record.tileWidth),
    y: Math.floor(object.y / record.tileHeight),
  };
}

function tileKey(tile: { x: number; y: number }): string {
  return `${tile.x},${tile.y}`;
}

/** Walkable tiles reachable from one start tile under the authored collision. */
function reachableTiles(
  record: RuntimeMapRecord,
  start: { x: number; y: number },
): Set<string> {
  const seen = new Set([tileKey(start)]);
  const queue: Array<[number, number]> = [[start.x, start.y]];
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

function reachableFromSpawn(
  record: RuntimeMapRecord,
  anchorId: string,
): Set<string> {
  const spawn = record.spawns.find((candidate) => candidate.anchorId === anchorId);
  if (spawn === undefined) throw new Error(`Missing spawn anchor ${anchorId}`);
  return reachableTiles(record, { x: spawn.tileX, y: spawn.tileY });
}

function siteTile(record: RuntimeMapRecord, siteId: string): string {
  const site = record.objects.find(
    (object) => object.kind === 'site' && object.id === siteId,
  );
  if (site === undefined) throw new Error(`Missing site ${siteId}`);
  return tileKey(tileOf(site, record));
}

async function interaction(id: string) {
  return content.session.getRecord(
    QUEST_FAMILY_IDS.interactions,
    id,
    interactionSchema,
  );
}

describe('Seam layers and the Deepreach entrance', () => {
  it('authors the three Seam layers as instanced interiors linked to Deepreach', async () => {
    const maps = await Promise.all(
      [...content.session.listMapIds()].sort().map((id) => mapRecord(id)),
    );
    const seamMaps = maps.filter((record) => record.zoneId === 'seam');
    const seamLayers = seamMaps.filter((record) =>
      LAYERS.some((layer) => layer.id === record.id),
    );
    expect(seamLayers.map((record) => record.id).sort()).toEqual(
      LAYERS.map((layer) => layer.id).sort(),
    );
    // R24 is the sealed-ruin Seam portal entrance, not an overworld map:
    // the Seam's three instanced layers above are the accepted entrance and
    // no seam/entrance sub-area is authored.
    expect(seamMaps.some((record) => record.subAreaId === 'entrance')).toBe(false);
    // Wave-3 Legendary/Mythical quests add distinct confrontation-room
    // interiors inside the Seam; they are interior maps with their own
    // room-specific sub-area and a unique spawn, never additional layers.
    for (const room of seamMaps.filter(
      (record) => !LAYERS.some((layer) => layer.id === record.id),
    )) {
      expect(room, room.id).toMatchObject({
        environment: 'interior',
        subAreaId: room.id,
      });
      expect(room.spawns.some((spawn) => spawn.role === 'unique'), room.id).toBe(
        true,
      );
    }

    const ruin = await mapRecord('sealed-ruin');
    const ruinPortals = ruin.objects.filter(
      (object) => object.kind === 'transition' && object.target.zoneId === 'seam',
    );
    expect(ruinPortals.map((object) => object.id).sort()).toEqual(
      LAYERS.map((layer) => layer.entranceId).sort(),
    );

    for (const layer of LAYERS) {
      const record = await mapRecord(layer.id);
      expect(record, layer.id).toMatchObject({
        id: layer.id,
        name: layer.name,
        zoneId: 'seam',
        subAreaId: layer.subAreaId,
        environment: 'interior',
      });
      const worldIndex = await content.session.getRecord(
        WORLD_INDEX_FAMILY_ID,
        layer.id,
        worldIndexRecordSchema,
      );
      expect(worldIndex.fastTravel, layer.id).toBe('disabled');
      expect(worldIndex.fastTravelReason, layer.id).toMatch(/Seam/);
      expect(worldIndex.sites, layer.id).toEqual([]);

      expect(
        record.spawns.filter((spawn) => spawn.role === 'player-start'),
        layer.id,
      ).toHaveLength(1);
      const entry = record.spawns.find(
        (spawn) => spawn.anchorId === `${layer.id}-entry`,
      );
      expect(entry, layer.id).toMatchObject({ role: 'entry' });
      const exit = record.objects.find(
        (object) => object.kind === 'transition' && object.id === `${layer.id}-exit`,
      );
      expect(exit, layer.id).toMatchObject({
        kind: 'transition',
        trigger: 'enter',
        target: {
          zoneId: 'deepreach',
          subAreaId: 'sealed-ruin',
          anchorId: layer.returnAnchor,
        },
      });
      expect(
        reachableTiles(record, { x: entry!.tileX, y: entry!.tileY }).has(
          tileKey(tileOf(exit as { x: number; y: number }, record)),
        ),
        `${layer.id} entry reaches its exit`,
      ).toBe(true);

      const portal = ruin.objects.find(
        (object) => object.kind === 'transition' && object.id === layer.entranceId,
      );
      expect(portal, layer.entranceId).toMatchObject({
        kind: 'transition',
        trigger: 'enter',
        target: {
          zoneId: 'seam',
          subAreaId: layer.subAreaId,
          anchorId: `${layer.id}-entry`,
        },
      });
      const returnAnchor = ruin.spawns.find(
        (spawn) => spawn.anchorId === layer.returnAnchor,
      );
      expect(returnAnchor, layer.returnAnchor).toMatchObject({ role: 'entry' });

      // From the chasm landing the waypoint and all three layer portals are
      // reachable; each return anchor lands within reach of the waypoint and
      // every portal. The Deepreach main side stays separated by the chasm.
      const far = reachableFromSpawn(ruin, 'sealed-ruin-chasm-landing');
      expect(far.has(siteTile(ruin, 'seam-entrance-waypoint')), layer.id).toBe(true);
      expect(
        far.has(tileKey(tileOf(portal as { x: number; y: number }, ruin))),
        layer.entranceId,
      ).toBe(true);
      const back = reachableTiles(ruin, {
        x: returnAnchor!.tileX,
        y: returnAnchor!.tileY,
      });
      expect(back.has(siteTile(ruin, 'seam-entrance-waypoint')), layer.id).toBe(
        true,
      );
      for (const other of LAYERS) {
        const otherPortal = ruin.objects.find(
          (object) =>
            object.kind === 'transition' && object.id === other.entranceId,
        );
        expect(
          back.has(
            tileKey(tileOf(otherPortal as { x: number; y: number }, ruin)),
          ),
          `${layer.returnAnchor} reaches ${other.entranceId}`,
        ).toBe(true);
      }
    }

    const mainSide = reachableFromSpawn(ruin, 'sealed-ruin-entry');
    for (const layer of LAYERS) {
      const portal = ruin.objects.find(
        (object) => object.kind === 'transition' && object.id === layer.entranceId,
      );
      expect(
        mainSide.has(tileKey(tileOf(portal as { x: number; y: number }, ruin))),
        `Deepreach side before Glide cannot reach ${layer.entranceId}`,
      ).toBe(false);
    }
    expect(mainSide.has(siteTile(ruin, 'seam-entrance-waypoint'))).toBe(false);
  });
});

describe('Seam wild appearances', () => {
  it('places all 30 accepted appearances on the Warp and Rift at their node counts', async () => {
    const appearances = (await content.session.listZoneAppearances()).filter(
      (appearance) => appearance.zoneId === 'seam',
    );
    expect(appearances).toHaveLength(30);
    expect(
      appearances.filter((appearance) => appearance.placement === 'primary'),
    ).toHaveLength(30);
    expect(
      appearances.filter((appearance) => appearance.placement === 'secondary'),
    ).toHaveLength(0);
    expect(
      appearances.reduce(
        (total, appearance) => total + appearance.activeSpawnRange.max,
        0,
      ),
    ).toBe(167);
    for (const appearance of appearances) {
      expect(appearance.timeGate, appearance.id).toBeUndefined();
      expect(appearance.weatherGate, appearance.id).toBeUndefined();
      expect(appearance.respawnRule, appearance.id).toBe(
        'sub-area-leave-or-rest',
      );
    }

    const warpAppearances = appearances.filter(
      (appearance) => appearance.habitatId === WARP_HABITAT,
    );
    const riftAppearances = appearances.filter(
      (appearance) => appearance.habitatId === RIFT_HABITAT,
    );
    expect(warpAppearances).toHaveLength(10);
    expect(riftAppearances).toHaveLength(20);

    const layerMaps = await Promise.all(LAYERS.map((layer) => mapRecord(layer.id)));
    const wildNodesByMap: Record<string, RuntimeMapRecord['spawns']> = {};
    for (const record of layerMaps) {
      const nodes = record.spawns.filter((spawn) => spawn.role === 'wild');
      wildNodesByMap[record.id] = nodes;
      const reachable = reachableFromSpawn(record, `${record.id}-entry`);
      for (const node of nodes) {
        expect(
          reachable.has(`${node.tileX},${node.tileY}`),
          `${record.id} ${node.id} is reachable from the entry`,
        ).toBe(true);
      }
    }
    expect(wildNodesByMap['seam-warp']).toHaveLength(80);
    expect(wildNodesByMap['seam-rift']).toHaveLength(87);
    expect(wildNodesByMap['seam-inverse']).toHaveLength(0);

    const warpAppearanceIds = new Set(
      warpAppearances.map((appearance) => appearance.id),
    );
    const riftAppearanceIds = new Set(
      riftAppearances.map((appearance) => appearance.id),
    );
    for (const node of wildNodesByMap['seam-warp']!) {
      expect(warpAppearanceIds.has(node.referenceId!), node.id).toBe(true);
    }
    for (const node of wildNodesByMap['seam-rift']!) {
      expect(riftAppearanceIds.has(node.referenceId!), node.id).toBe(true);
    }
    for (const appearance of appearances) {
      const count = [
        ...wildNodesByMap['seam-warp']!,
        ...wildNodesByMap['seam-rift']!,
      ].filter((node) => node.referenceId === appearance.id).length;
      expect(count, appearance.id).toBe(appearance.activeSpawnRange.max);
    }

    const entries = await Promise.all(
      [...new Set(appearances.map((appearance) => appearance.entryId))].map(
        (id) => content.session.getWildEntry(id),
      ),
    );
    const entryById: Record<string, WildEntryRecord> = {};
    for (const entry of entries) entryById[entry.id] = entry;
    const appearanceById: Record<string, ZoneAppearanceRecord> = {};
    for (const appearance of appearances) {
      appearanceById[appearance.id] = appearance;
    }
    const zone = await content.session.getZone('seam');
    expect(zone.weatherCycle).toEqual({
      dawn: 'anomaly',
      day: 'anomaly',
      dusk: 'anomaly',
      night: 'anomaly',
    });

    const seen = new Set<string>();
    for (const phase of ['dawn', 'day', 'dusk', 'night'] as const) {
      const weather = zone.weatherCycle[phase];
      for (const record of layerMaps) {
        const nodes = wildNodesByMap[record.id]!
          .filter(
            (spawn): spawn is typeof spawn & { referenceId: string } =>
              spawn.referenceId !== undefined,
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
          expect(spawn.timeGate).toBeUndefined();
          expect(spawn.weatherGate).toBeUndefined();
        }
      }
    }
    expect([...seen].sort()).toEqual(
      appearances.map((appearance) => appearance.id).sort(),
    );
  });
});

describe('Seam gates and services', () => {
  it('gates the Warp deep-sea pod behind Swim/Dive in the same map', async () => {
    const warp = await mapRecord('seam-warp');
    const gate = warp.objects.find(
      (object) =>
        object.kind === 'prop' && object.id === 'seam-warp-deep-sea-pod-gate',
    );
    expect(gate).toMatchObject({
      kind: 'prop',
      blocks: false,
      assetId: 'env:deepreach-props',
      artFrame: 'gate',
      hiddenWhenFlag: 'world.swim-dive.complete',
      interactionId: POD_INTERACTION_ID,
    });
    expect(await interaction(POD_INTERACTION_ID)).toMatchObject({
      event: 'interact',
      condition: { not: { fieldAbility: 'swim-dive' } },
      scriptId: 'seam-warp-deep-sea-pod-gate-script',
      target: {
        kind: 'object',
        objectId: 'seam-warp-deep-sea-pod-gate',
        site: { zoneId: 'seam', subAreaId: 'warp' },
      },
    });
    const script = await content.session.getRecord(
      QUEST_FAMILY_IDS.dialogue,
      'seam-warp-deep-sea-pod-gate-script',
      dialogueScriptSchema,
    );
    expect(JSON.stringify(script.variants)).toContain('Swim/Dive');

    for (const [id, anchor] of [
      ['seam-warp-pod-dive', 'seam-warp-pod-landing'],
      ['seam-warp-pod-return', 'seam-warp-pod-shore'],
    ] as const) {
      expect(warp.objects.find((object) => object.id === id), id).toMatchObject({
        kind: 'transition',
        visibleWhenFlag: 'world.swim-dive.complete',
        target: { zoneId: 'seam', subAreaId: 'warp', anchorId: anchor },
      });
      expect(
        warp.spawns.some(
          (spawn) => spawn.role === 'entry' && spawn.anchorId === anchor,
        ),
        anchor,
      ).toBe(true);
    }

    // The pod is physically separate from the main Warp floor: only the
    // Swim/Dive transitions cross into it.
    const main = reachableFromSpawn(warp, 'seam-warp-entry');
    const pod = reachableFromSpawn(warp, 'seam-warp-pod-landing');
    const podLanding = warp.spawns.find(
      (spawn) => spawn.anchorId === 'seam-warp-pod-landing',
    );
    expect(
      main.has(`${podLanding!.tileX},${podLanding!.tileY}`),
      'main Warp entry cannot walk into the pod',
    ).toBe(false);
    const podReturn = warp.objects.find(
      (object) => object.id === 'seam-warp-pod-return',
    );
    expect(
      pod.has(tileKey(tileOf(podReturn as { x: number; y: number }, warp))),
      'pod landing reaches the pod return',
    ).toBe(true);

    const gateTile = tileOf(gate as { x: number; y: number }, warp);
    expect(
      ([[0, -1], [0, 1], [-1, 0], [1, 0]] as const).some(([dx, dy]) =>
        main.has(`${gateTile.x + dx},${gateTile.y + dy}`),
      ),
      'the gate is faceable from the main Warp floor',
    ).toBe(true);

    for (const id of ['seam-rift', 'seam-inverse']) {
      const record = await mapRecord(id);
      expect(
        record.objects.some(
          (object) =>
            (object.kind === 'prop' &&
              object.hiddenWhenFlag === 'world.swim-dive.complete') ||
            (object.kind === 'transition' &&
              object.visibleWhenFlag === 'world.swim-dive.complete'),
        ),
        id,
      ).toBe(false);
    }
  });

  it('keeps the three Seam layers free of services, trainers, and unique spawns', async () => {
    for (const layer of LAYERS) {
      const record = await mapRecord(layer.id);
      expect(record.objects.some((object) => object.kind === 'site'), layer.id).toBe(
        false,
      );
      expect(record.objects.some((object) => object.kind === 'npc'), layer.id).toBe(
        false,
      );
      expect(
        record.spawns.some((spawn) => spawn.role === 'unique'),
        layer.id,
      ).toBe(false);
    }

    const placementIds = [
      ...content.session.listRecordIds(TRAINER_PLACEMENTS_FAMILY_ID),
    ].sort();
    const placements = await Promise.all(
      placementIds.map((id) =>
        content.session.getRecord(
          TRAINER_PLACEMENTS_FAMILY_ID,
          id,
          trainerPlacementRecordSchema,
        ),
      ),
    );
    expect(
      placements.filter((placement) => placement.zoneId === 'seam'),
      'no ordinary trainers in the Seam',
    ).toEqual([]);

    const interactionIds = [
      ...content.session.listRecordIds(QUEST_FAMILY_IDS.interactions),
    ].sort();
    const interactions = await Promise.all(
      interactionIds.map((id) =>
        content.session.getRecord(
          QUEST_FAMILY_IDS.interactions,
          id,
          interactionSchema,
        ),
      ),
    );
    const seamInteractions = interactions.filter(
      (record) =>
        record.target.kind !== 'npc' && record.target.site.zoneId === 'seam',
    );
    expect(
      seamInteractions.map((record) => record.id).sort(),
    ).toEqual([POD_INTERACTION_ID, ...SEAM_QUEST_INTERACTION_IDS].sort());
  });
});
