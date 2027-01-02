import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createAppController,
  loadBattleContent,
  loadDialogueCatalog,
  loadGameplayContent,
  loadGymCatalog,
  loadQuestCatalog,
  loadRivalCatalog,
  loadServiceCatalog,
  loadTrainerCatalog,
  loadWorldCatalog,
  type AppController,
  type DialogueCatalog,
  type GymCatalog,
  type QuestCatalog,
  type RivalCatalog,
  type ServiceCatalog,
  type TrainerCatalog,
  type WorldCatalog,
} from '@pokeworld/application';
import {
  QUEST_FAMILY_IDS,
  castEntrySchema,
  dialogueScriptSchema,
  flagDeclarationSchema,
  interactionSchema,
  journalDiscoverySchema,
  objectVisibleWithFlags,
  replaceSaveBody,
  validateSaveSnapshot,
  type BattleContent,
  type GameContent,
  type LocationState,
  type SaveSnapshot,
} from '@pokeworld/core';
import { cleanupTempDirs } from './support/content-fixtures';
import {
  createMemorySaveService,
  type MemorySaveServiceHandle,
} from './support/memory-save-service';
import { buildSaveFixture } from './support/save-fixture';
import { zeroRandom } from './support/save-facts';
import {
  loadProductionSaveContent,
  type ProductionSaveContent,
} from './support/save-content';
import {
  pathToAdjacent,
  startAtMap,
  tileBounds,
  waitUntil,
} from './support/world-navigation';

const FIXED_NOW = '2026-01-02T03:04:05.000Z';
const REQUEST = 'side.star-roof-chart';
const MYSTERY = 'side.star-socket';
const GYM = 'gym-sunscar';
const BADGE = 'sunscar-badge';

const OASIS_TOWN: LocationState = {
  zoneId: 'sunscar',
  subAreaId: 'oasis-town',
  anchorId: 'oasis-town-start',
};
const STARFALL: LocationState = {
  zoneId: 'sunscar',
  subAreaId: 'starfall-sinkhole',
  anchorId: 'starfall-sinkhole-start',
};
const SUN_TOMBS: LocationState = {
  zoneId: 'sunscar',
  subAreaId: 'sun-tombs',
  anchorId: 'sun-tombs-start',
};
const BONE_QUARRY: LocationState = {
  zoneId: 'sunscar',
  subAreaId: 'bone-quarry',
  anchorId: 'bone-quarry-start',
};

const SHARDS = [
  ['oasis-town-star-glass-1', 'world.sunscar.star-glass.1'],
  ['bone-quarry-star-glass-2', 'world.sunscar.star-glass.2'],
  ['starfall-sinkhole-star-glass-3', 'world.sunscar.star-glass.3'],
] as const;

const STORY_FLAGS = [
  'world.sunscar.star-glass.1',
  'world.sunscar.star-glass.2',
  'world.sunscar.star-glass.3',
  'world.sunscar.star-chart-refitted',
  'world.sunscar.star-socket-examined',
  'world.sunscar.star-plinth-set',
  'side.star-roof-chart.shards-recovered',
  'side.star-roof-chart.chart-refitted',
  'side.star-socket.clue-found',
  'side.star-socket.star-iron-set',
] as const;

let content: ProductionSaveContent;
let world: WorldCatalog;
let dialogue: DialogueCatalog;
let services: ServiceCatalog;
let quests: QuestCatalog;
let gyms: GymCatalog;
let rivals: RivalCatalog;
let trainers: TrainerCatalog;
let game: GameContent;
let battleContent: BattleContent;

beforeAll(async () => {
  content = await loadProductionSaveContent();
  const session = content.session;
  [
    world,
    dialogue,
    services,
    quests,
    gyms,
    rivals,
    trainers,
    game,
    battleContent,
  ] = await Promise.all([
    loadWorldCatalog(session),
    loadDialogueCatalog(session),
    loadServiceCatalog(session),
    loadQuestCatalog(session),
    loadGymCatalog(session),
    loadRivalCatalog(session),
    loadTrainerCatalog(session),
    loadGameplayContent(session),
    loadBattleContent(session),
  ]);
}, 180000);

afterAll(cleanupTempDirs);

const until = (predicate: () => boolean): Promise<void> =>
  waitUntil(predicate, 'The expected Sunscar state was not reached.');

/**
 * Walk to an object and interact, closing any enter-triggered scene (the
 * Starfall Sinkhole rim) that opens on the way before continuing the path.
 */
async function settle(controller: AppController): Promise<void> {
  for (let quiet = 0; quiet < 20; quiet += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
    const state = controller.store.getState();
    if (state.dialogue !== null) {
      await advanceDialogue(controller);
      await until(() => controller.store.getState().dialogue === null);
      quiet = 0;
      continue;
    }
    if (state.busy) quiet = 0;
  }
  await until(() => !controller.store.getState().busy);
}

async function faceAndInteract(
  controller: AppController,
  objectId: string,
): Promise<void> {
  const state = controller.store.getState();
  if (state.world === null) throw new Error('The world is not active.');
  const map = state.world.map;
  const target = map.objects.find((object) => object.id === objectId);
  if (target === undefined) throw new Error(`Unknown map object ${objectId}.`);
  if (target.kind === 'light') {
    throw new Error(`Map object ${objectId} has no interactable footprint.`);
  }
  const bounds = tileBounds(map, target);
  const spawnTiles = new Set(
    state.world.spawns.spawns.map((spawn) => `${spawn.tileX},${spawn.tileY}`),
  );
  for (const spawn of state.world.spawns.uniqueSpawns ?? []) {
    spawnTiles.add(`${spawn.tileX},${spawn.tileY}`);
  }
  const path = pathToAdjacent(
    map,
    state.world.player,
    bounds,
    spawnTiles,
  );
  for (const direction of path) {
    controller.dispatch({ type: 'world.step', direction });
    await until(() => !controller.store.getState().busy);
    await settle(controller);
  }
  await settle(controller);
  controller.dispatch({ type: 'world.interact' });
  await until(() => controller.store.getState().dialogue !== null);
}

/**
 * Walk to an object and interact. An enter-triggered waypoint or observatory
 * rim may open on the way; close that scene and try again so the story
 * object's own interaction wins.
 */
async function interact(
  controller: AppController,
  objectId: string,
  expectedScriptId: string,
): Promise<void> {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    await faceAndInteract(controller, objectId);
    const shown = controller.store.getState().dialogue;
    if (shown?.scriptId === expectedScriptId) return;
    await advanceDialogue(controller);
    await until(() => controller.store.getState().dialogue === null);
  }
  throw new Error(`The ${objectId} interaction did not win the scene.`);
}

const startAt = (controller: AppController, mapId: string): Promise<void> =>
  startAtMap(controller, mapId, until);

function createController(memory: MemorySaveServiceHandle): AppController {
  let counter = 0;
  return createAppController({
    save: memory.service,
    catalog: content.catalog,
    facts: content.facts,
    clock: { now: () => new Date(FIXED_NOW) },
    random: zeroRandom(),
    ids: { next: (prefix) => `${prefix}-${++counter}` },
    world,
    dialogue,
    services,
    quests,
    gyms,
    rivals,
    trainers,
    game,
    battleContent: async () => battleContent,
  });
}

function storySnapshot(location: LocationState): SaveSnapshot {
  const base = buildSaveFixture(content);
  const handedOff = replaceSaveBody(base, {
    flags: [...base.flags, 'world.handoff-complete'],
  });
  return replaceSaveBody(handedOff, {
    location,
    lastHealingPoint: location,
  });
}

function relocate(
  snapshot: SaveSnapshot,
  location: LocationState,
): SaveSnapshot {
  return replaceSaveBody(snapshot, {
    location,
    lastHealingPoint: location,
  });
}

function seededMemory(snapshot: SaveSnapshot): MemorySaveServiceHandle {
  const memory = createMemorySaveService({
    validate: (candidate) => validateSaveSnapshot(candidate, content.facts),
  });
  memory.stored.set('slot-1', [{ id: 'seed', snapshot }]);
  return memory;
}

function newestStored(memory: MemorySaveServiceHandle): SaveSnapshot {
  const stored = memory.stored.get('slot-1')?.[0]?.snapshot;
  if (stored === undefined) throw new Error('No stored snapshot.');
  return stored;
}

function itemCount(snapshot: SaveSnapshot, itemId: string): number {
  return (
    snapshot.bag.items.find((stack) => stack.itemId === itemId)?.quantity ?? 0
  );
}

async function advanceDialogue(controller: AppController): Promise<void> {
  for (let guard = 0; guard < 20; guard += 1) {
    if (controller.store.getState().dialogue === null) return;
    controller.dispatch({ type: 'dialogue.advance' });
  }
  throw new Error('The dialogue did not finish.');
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

describe('Sunscar stories content', () => {
  it('authors the Request and Mystery under the #42 side-quest contract', async () => {
    const request = quests.quests[REQUEST]!;
    const mystery = quests.quests[MYSTERY]!;
    if (request.kind !== 'side' || mystery.kind !== 'side') {
      throw new Error('Expected two Sunscar side quests.');
    }

    expect(request).toMatchObject({
      shape: 'request',
      zoneId: 'sunscar',
      title: "The Star-Roof's Broken Chart",
      leads: [
        {
          id: 'vesper-star-roof-chart',
          kind: 'social',
          source: { interactionId: 'vesper-talk' },
        },
      ],
      rewards: [
        { grantMoney: 2000 },
        { grantItem: { itemId: 'soft-sand', quantity: 1 } },
      ],
    });
    expect(request.beats.map((beat) => beat.id)).toEqual([
      'recover-star-glass',
      'refit-star-chart',
    ]);
    expect(request.journal.lead).toContain('Star-Roof Observatory');
    expect(request.beats[0]!.objectives[0]!.progress).toEqual({
      flags: [
        'world.sunscar.star-glass.1',
        'world.sunscar.star-glass.2',
        'world.sunscar.star-glass.3',
      ],
      target: 3,
    });
    expect(request.beats[1]!.objectives[0]!.doneWhen).toEqual({
      flag: 'world.sunscar.star-chart-refitted',
    });

    expect(mystery).toMatchObject({
      shape: 'mystery',
      zoneId: 'sunscar',
      title: 'The Star-Socket at the Sun-Tombs',
      leads: [
        {
          id: 'sun-tombs-star-socket-clue',
          kind: 'environmental',
          source: { interactionId: 'sun-tombs-star-socket' },
        },
      ],
      rewards: [
        { recordDiscovery: 'sunscar-star-socket' },
        { grantItem: { itemId: 'dusk-ball', quantity: 1 } },
      ],
    });
    expect(mystery.beats.map((beat) => beat.id)).toEqual([
      'read-star-socket',
      'set-star-iron',
    ]);
    expect(mystery.journal.lead).toContain('star-socket');
    expect(mystery.beats[0]!.objectives[0]!.doneWhen).toEqual({
      flag: 'world.sunscar.star-socket-examined',
    });
    expect(mystery.beats[1]!.objectives[0]!.doneWhen).toEqual({
      flag: 'world.sunscar.star-plinth-set',
    });

    // Sunscar authors exactly these two standard stories: no Site trial and
    // no mini-boss in this zone.
    const zoneQuests = Object.values(quests.quests)
      .filter((quest) => 'zoneId' in quest && quest.zoneId === 'sunscar')
      .map((quest) => quest.id)
      .sort();
    expect(zoneQuests).toEqual([REQUEST, MYSTERY].sort());
    for (const quest of [request, mystery]) {
      expect(quest.miniBoss).toBeUndefined();
    }

    // No story reads another quest, a badge, a completion mark, or a unique
    // slot for progression; every story stands on its own world facts.
    for (const quest of [request, mystery]) {
      const serialized = JSON.stringify(quest.beats);
      expect(serialized).not.toContain('questStatus');
      expect(serialized).not.toContain('badgeAtLeast');
      expect(serialized).not.toContain('completionMark');
      expect(serialized).not.toContain('uniqueSlot');
    }

    const discovery = await content.session.getRecord(
      QUEST_FAMILY_IDS.discoveries,
      'sunscar-star-socket',
      journalDiscoverySchema,
    );
    expect(discovery).toMatchObject({
      id: 'sunscar-star-socket',
      title: 'The Star-Socket at the Sun-Tombs',
      site: { zoneId: 'sunscar', subAreaId: 'sun-tombs' },
    });
    expect(discovery.prose.length).toBeGreaterThan(80);

    // The Request is led by Vesper's social talk and the Mystery by the
    // Sun-Tombs star-socket's environmental clue; neither needs the other.
    expect(await interaction('vesper-talk')).toMatchObject({
      target: { kind: 'npc', castId: 'vesper' },
      event: 'interact',
      scriptId: 'vesper-talk-script',
      effects: expect.arrayContaining([{ discoverQuest: REQUEST }]),
    });
    expect(await interaction('sun-tombs-star-socket')).toMatchObject({
      target: {
        kind: 'object',
        objectId: 'sun-tombs-star-socket',
        site: { zoneId: 'sunscar', subAreaId: 'sun-tombs' },
      },
      event: 'interact',
      scriptId: 'sun-tombs-star-socket-script',
      effects: expect.arrayContaining([
        { discoverQuest: MYSTERY },
        { setFlag: 'world.sunscar.star-socket-examined' },
      ]),
    });
    expect(await interaction('tobin-star-chart')).toMatchObject({
      target: { kind: 'npc', castId: 'tobin' },
      event: 'interact',
      condition: {
        all: [
          { flag: 'side.star-roof-chart.shards-recovered' },
          { not: { flag: 'world.sunscar.star-chart-refitted' } },
        ],
      },
      scriptId: 'tobin-star-chart-script',
      effects: [{ setFlag: 'world.sunscar.star-chart-refitted' }],
    });
    expect(await interaction('starfall-sinkhole-star-plinth')).toMatchObject({
      target: {
        kind: 'object',
        objectId: 'starfall-sinkhole-star-plinth',
        site: { zoneId: 'sunscar', subAreaId: 'starfall-sinkhole' },
      },
      event: 'interact',
      condition: {
        all: [
          { flag: 'world.sunscar.star-socket-examined' },
          { not: { flag: 'world.sunscar.star-plinth-set' } },
        ],
      },
      scriptId: 'starfall-sinkhole-star-plinth-script',
      effects: [{ setFlag: 'world.sunscar.star-plinth-set' }],
    });
    for (const [objectId] of SHARDS) {
      expect(await interaction(objectId)).toMatchObject({
        target: {
          kind: 'object',
          objectId,
          site: { zoneId: 'sunscar', subAreaId: objectId.startsWith('oasis-town') ? 'oasis-town' : objectId.startsWith('bone-quarry') ? 'bone-quarry' : 'starfall-sinkhole' },
        },
        event: 'interact',
        scriptId: 'sunscar-star-glass-shard-script',
      });
    }
    for (const id of STORY_FLAGS) {
      expect(await flag(id), id).toMatchObject({
        id,
        owner: id.startsWith('world.') ? 'world' : expect.any(String),
        initial: false,
      });
    }
    for (const id of STORY_FLAGS.filter((id) => !id.startsWith('world.'))) {
      expect(await flag(id), id).toMatchObject({
        id,
        owner: id.replace(/\.[^.]+$/, ''),
        initial: false,
      });
    }
  });

  it('keys Vesper and Tobin to the accepted four and two story-flag states', async () => {
    const vesper = await content.session.getRecord(
      QUEST_FAMILY_IDS.cast,
      'vesper',
      castEntrySchema,
    );
    const tobin = await content.session.getRecord(
      QUEST_FAMILY_IDS.cast,
      'tobin',
      castEntrySchema,
    );
    expect(vesper).toMatchObject({
      kind: 'supporting',
      supportingRole: 'zone-local',
      scriptId: 'vesper-talk-script',
    });
    expect(tobin).toMatchObject({
      kind: 'supporting',
      supportingRole: 'site-resident',
      scriptId: 'tobin-talk-script',
    });
    const vesperScript = await content.session.getRecord(
      QUEST_FAMILY_IDS.dialogue,
      'vesper-talk-script',
      dialogueScriptSchema,
    );
    const tobinScript = await content.session.getRecord(
      QUEST_FAMILY_IDS.dialogue,
      'tobin-talk-script',
      dialogueScriptSchema,
    );
    expect(vesperScript.variants.map((variant) => variant.id).sort()).toEqual([
      'base',
      'mystery',
      'request',
      'world',
    ]);
    expect(tobinScript.variants.map((variant) => variant.id).sort()).toEqual([
      'base',
      'changed',
    ]);
    for (const script of [vesperScript, tobinScript]) {
      expect(script.variants.at(-1)?.id).toBe('base');
      expect(script.variants.at(-1)?.condition).toBeUndefined();
      for (const variant of script.variants) {
        if (variant.id === 'base') continue;
        const text = JSON.stringify(variant.condition);
        expect(text).not.toContain('badgeAtLeast');
      }
    }
    const vesperConditions = Object.fromEntries(
      vesperScript.variants
        .filter((variant) => variant.id !== 'base')
        .map((variant) => [variant.id, variant.condition]),
    );
    expect(vesperConditions).toEqual({
      request: { questStatus: REQUEST, status: 'active' },
      mystery: { questStatus: MYSTERY, status: 'active' },
      world: {
        any: [
          { questStatus: REQUEST, status: 'complete' },
          { questStatus: MYSTERY, status: 'complete' },
        ],
      },
    });
    expect(
      tobinScript.variants.find((variant) => variant.id === 'changed')
        ?.condition,
    ).toEqual({ flag: 'side.star-roof-chart.chart-refitted' });
    expect(
      vesperScript.variants.find((variant) => variant.id === 'request')
        ?.budgetFor,
    ).toEqual([{ questId: REQUEST }]);
    expect(
      vesperScript.variants.find((variant) => variant.id === 'mystery')
        ?.budgetFor,
    ).toEqual([{ questId: MYSTERY }]);
    expect(
      tobinScript.variants.find((variant) => variant.id === 'changed')
        ?.budgetFor,
    ).toEqual([{ questId: REQUEST }]);

    expect(await interaction('vesper-talk')).toMatchObject({
      target: { kind: 'npc', castId: 'vesper' },
      event: 'interact',
      scriptId: 'vesper-talk-script',
    });
    expect(await interaction('tobin-talk')).toMatchObject({
      target: { kind: 'npc', castId: 'tobin' },
      event: 'interact',
      scriptId: 'tobin-talk-script',
    });
    const town = await world.loadMap('oasis-town');
    for (const id of ['vesper', 'tobin']) {
      expect(
        town.objects.some((object) => object.kind === 'npc' && object.id === id),
        id,
      ).toBe(true);
    }
    // Tobin binds by cast id so his conditional refit interaction can win
    // before his ambient talk once the shards are recovered.
    const tobinNpc = town.objects.find((object) => object.id === 'tobin');
    const vesperNpc = town.objects.find((object) => object.id === 'vesper');
    expect(tobinNpc?.kind).toBe('npc');
    expect(vesperNpc?.kind).toBe('npc');
    if (tobinNpc?.kind !== 'npc' || vesperNpc?.kind !== 'npc') {
      throw new Error('Expected Vesper and Tobin as NPCs.');
    }
    expect(tobinNpc.interactionId).toBeUndefined();
    expect(vesperNpc.interactionId).toBe('vesper-talk');
  });

  it('authors no Site trial, Legendary/Mythical, main quest, or badge-gated quest in Sunscar', async () => {
    for (const quest of Object.values(quests.quests)) {
      if (!('zoneId' in quest) || quest.zoneId !== 'sunscar') continue;
      expect(quest.kind).toBe('side');
      if (quest.kind === 'side') {
        expect(quest.shape).not.toBe('site-trial');
        expect(quest.miniBoss).toBeUndefined();
      }
    }
    for (const quest of Object.values(quests.quests)) {
      expect(JSON.stringify(quest)).not.toContain('sunscar-badge');
    }
  });
});

describe("The Star-Roof's Broken Chart (Request)", () => {
  it('is led by Vesper, recovers three shards, is refitted by Tobin, pays once, and survives save/load', async () => {
    const memory = seededMemory(storySnapshot(OASIS_TOWN));
    let controller = createController(memory);
    await startAt(controller, 'oasis-town');
    const moneyBefore = controller.store.getState().save!.player.money;

    await interact(controller, 'vesper', 'vesper-talk-script');
    expect(controller.store.getState().dialogue?.variantId).toBe('request');
    await advanceDialogue(controller);
    await until(
      () =>
        controller.store.getState().save?.quests[REQUEST]?.beatId ===
        'recover-star-glass',
    );
    let state = controller.store.getState();
    expect(state.save?.quests).toEqual({
      'mythical.jirachi': { status: 'active', beatId: 'star-that-returns' },
      'legendary.cosmog': { status: 'active', beatId: 'fallen-stars-cry' },
      [REQUEST]: { status: 'active', beatId: 'recover-star-glass' },
    });
    expect(state.save?.quests[MYSTERY]).toBeUndefined();
    expect(state.save?.progress.badges).toEqual([]);

    // Shard one lies by the oasis pool in the oasis town.
    await interact(controller, 'oasis-town-star-glass-1', 'sunscar-star-glass-shard-script');
    await advanceDialogue(controller);
    await until(
      () => controller.store.getState().save?.flags.includes(SHARDS[0][1]) === true,
    );
    state = controller.store.getState();
    expect(state.save?.quests[REQUEST]).toEqual({
      status: 'active',
      beatId: 'recover-star-glass',
    });

    // Shard two lies at the Bone Quarry dig.
    const afterFirst = state.save!;
    controller.dispose();
    const quarryMemory = seededMemory(relocate(afterFirst, BONE_QUARRY));
    controller = createController(quarryMemory);
    await startAt(controller, 'bone-quarry');
    await interact(controller, 'bone-quarry-star-glass-2', 'sunscar-star-glass-shard-script');
    await advanceDialogue(controller);
    await until(
      () => controller.store.getState().save?.flags.includes(SHARDS[1][1]) === true,
    );

    // Shard three lies near the Starfall Sinkhole rim.
    const afterSecond = controller.store.getState().save!;
    controller.dispose();
    const sinkholeMemory = seededMemory(relocate(afterSecond, STARFALL));
    controller = createController(sinkholeMemory);
    await startAt(controller, 'starfall-sinkhole');
    await interact(
      controller,
      'starfall-sinkhole-star-glass-3',
      'sunscar-star-glass-shard-script',
    );
    await advanceDialogue(controller);
    await until(
      () =>
        controller.store.getState().save?.quests[REQUEST]?.beatId ===
        'refit-star-chart',
    );
    state = controller.store.getState();
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        ...SHARDS.map(([, flagId]) => flagId),
        'side.star-roof-chart.shards-recovered',
      ]),
    );
    expect(state.save?.flags).not.toContain(
      'world.sunscar.star-chart-refitted',
    );

    // Return the shards to Tobin at the Sunscar Fossil Lab.
    const afterShards = state.save!;
    controller.dispose();
    const labMemory = seededMemory(relocate(afterShards, OASIS_TOWN));
    controller = createController(labMemory);
    await startAt(controller, 'oasis-town');
    await interact(controller, 'tobin', 'tobin-star-chart-script');
    await advanceDialogue(controller);
    await until(
      () => controller.store.getState().save?.quests[REQUEST]?.status === 'complete',
    );
    state = controller.store.getState();
    expect(state.save?.quests[REQUEST]).toEqual({
      status: 'complete',
      beatId: 'refit-star-chart',
    });
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'world.sunscar.star-chart-refitted',
        'side.star-roof-chart.chart-refitted',
      ]),
    );
    expect(state.save?.player.money).toBe(moneyBefore + 2000);
    expect(itemCount(state.save!, 'soft-sand')).toBe(1);
    expect(state.save?.quests[MYSTERY]).toBeUndefined();
    expect(validateSaveSnapshot(state.save!, content.facts)).toEqual([]);

    await until(
      () => newestStored(labMemory).quests[REQUEST]?.status === 'complete',
    );
    const stored = newestStored(labMemory);
    expect(stored.flags).toEqual(
      expect.arrayContaining([
        'world.sunscar.star-chart-refitted',
        'side.star-roof-chart.chart-refitted',
      ]),
    );
    expect(itemCount(stored, 'soft-sand')).toBe(1);
    controller.dispose();

    const reloaded = createController(seededMemory(stored));
    await startAt(reloaded, 'oasis-town');
    expect(reloaded.store.getState().save?.quests[REQUEST]?.status).toBe(
      'complete',
    );
    expect(reloaded.store.getState().save?.player.money).toBe(
      moneyBefore + 2000,
    );
    expect(itemCount(reloaded.store.getState().save!, 'soft-sand')).toBe(1);
    // Tobin's post-story line is only available after the refit.
    await interact(reloaded, 'tobin', 'tobin-talk-script');
    expect(reloaded.store.getState().dialogue?.variantId).toBe('changed');
    reloaded.dispose();
  });
});

describe('The Star-Socket at the Sun-Tombs (Mystery)', () => {
  it('is discovered from the star-socket without Vesper and sets the star-plinth once', async () => {
    const memory = seededMemory(storySnapshot(SUN_TOMBS));
    let controller = createController(memory);
    await startAt(controller, 'sun-tombs');
    const moneyBefore = controller.store.getState().save!.player.money;

    await interact(
      controller,
      'sun-tombs-star-socket',
      'sun-tombs-star-socket-script',
    );
    await advanceDialogue(controller);
    await until(
      () => controller.store.getState().save?.quests[MYSTERY]?.status === 'active',
    );
    let state = controller.store.getState();
    expect(state.save?.quests).toEqual({
      [MYSTERY]: { status: 'active', beatId: 'set-star-iron' },
    });
    expect(state.save?.quests[REQUEST]).toBeUndefined();
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'world.sunscar.star-socket-examined',
        'side.star-socket.clue-found',
      ]),
    );
    expect(state.save?.flags).not.toContain('world.sunscar.star-plinth-set');

    const afterClue = state.save!;
    controller.dispose();
    const sinkholeMemory = seededMemory(relocate(afterClue, STARFALL));
    controller = createController(sinkholeMemory);
    await startAt(controller, 'starfall-sinkhole');
    await interact(
      controller,
      'starfall-sinkhole-star-plinth',
      'starfall-sinkhole-star-plinth-script',
    );
    await advanceDialogue(controller);
    await until(
      () => controller.store.getState().save?.quests[MYSTERY]?.status === 'complete',
    );
    state = controller.store.getState();
    expect(state.save?.quests[MYSTERY]).toEqual({
      status: 'complete',
      beatId: 'set-star-iron',
    });
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'world.sunscar.star-plinth-set',
        'side.star-socket.star-iron-set',
        'discovery.sunscar-star-socket',
      ]),
    );
    expect(itemCount(state.save!, 'dusk-ball')).toBe(1);
    expect(state.save?.player.money).toBe(moneyBefore);
    expect(state.save?.quests[REQUEST]).toBeUndefined();
    expect(validateSaveSnapshot(state.save!, content.facts)).toEqual([]);

    await until(
      () => newestStored(sinkholeMemory).quests[MYSTERY]?.status === 'complete',
    );
    const stored = newestStored(sinkholeMemory);
    expect(stored.flags).toContain('discovery.sunscar-star-socket');
    expect(itemCount(stored, 'dusk-ball')).toBe(1);
    controller.dispose();

    const reloaded = createController(seededMemory(stored));
    await startAt(reloaded, 'starfall-sinkhole');
    expect(reloaded.store.getState().save?.quests[MYSTERY]?.status).toBe(
      'complete',
    );
    expect(itemCount(reloaded.store.getState().save!, 'dusk-ball')).toBe(1);
    reloaded.dispose();
  });
});

describe("Bram's Ground gym content", () => {
  it('authors the Sunscar Ground gym with the accepted team, items, abilities, natures, and level-26 legal moves', async () => {
    const gym = await content.session.getGym(GYM);
    expect(gym).toMatchObject({
      id: GYM,
      name: "Bram's Gym",
      zoneId: 'sunscar',
      subAreaId: 'bram-gym',
      objectId: 'bram',
      leader: { trainerName: 'Bram', castId: 'bram' },
      badgeId: BADGE,
      ai: {
        tier: 'boss',
        plan: {
          lookahead: true,
          openingMoveId: 'bulldoze',
          preferredMoveIds: [
            'sucker-punch',
            'sandstorm',
            'bulldoze',
            'knock-off',
            'assurance',
            'rollout',
            'iron-head',
            'mud-slap',
            'dig',
            'crunch',
            'sand-tomb',
            'stomp',
            'strength',
            'counter',
          ],
        },
      },
    });
    expect(gym.roster).toEqual([
      {
        speciesId: 'mudbray',
        formKey: 'mudbray',
        level: 26,
        abilityId: 'stamina',
        natureId: 'impish',
        heldItemId: 'eviolite',
        moves: ['bulldoze', 'stomp', 'strength', 'counter'],
      },
      {
        speciesId: 'donphan',
        formKey: 'donphan',
        level: 26,
        abilityId: 'sturdy',
        natureId: 'adamant',
        heldItemId: 'soft-sand',
        moves: ['bulldoze', 'knock-off', 'assurance', 'rollout'],
      },
      {
        speciesId: 'hippopotas',
        formKey: 'hippopotas',
        level: 26,
        abilityId: 'sand-stream',
        natureId: 'impish',
        heldItemId: 'eviolite',
        moves: ['dig', 'crunch', 'sand-tomb', 'sandstorm'],
      },
      {
        speciesId: 'dugtrio',
        formKey: 'dugtrio-alola',
        level: 26,
        abilityId: 'tangling-hair',
        natureId: 'jolly',
        heldItemId: 'soft-sand',
        moves: ['iron-head', 'bulldoze', 'sucker-punch', 'mud-slap'],
      },
    ]);
    const highestLevel = Math.max(...gym.roster.map((member) => member.level));
    expect(highestLevel).toBe(26);
    // 50 x highest level (26) x 2 for a gym.
    expect(50 * highestLevel * 2).toBe(2600);

    const bram = await content.session.getRecord(
      QUEST_FAMILY_IDS.cast,
      'bram',
      castEntrySchema,
    );
    expect(bram).toMatchObject({
      id: 'bram',
      name: 'Bram',
      kind: 'battle',
      scriptId: 'bram-talk-script',
    });
    expect(await interaction('bram-talk')).toMatchObject({
      target: { kind: 'npc', castId: 'bram' },
      event: 'interact',
      handlerId: 'world.gym',
      scriptId: 'bram-talk-script',
    });

    const oasis = await world.loadMap('oasis-town');
    expect(oasis.objects).toContainEqual(
      expect.objectContaining({
        kind: 'prop',
        id: 'oasis-town-gym-building',
      }),
    );
    expect(oasis.objects).toContainEqual(
      expect.objectContaining({
        kind: 'site',
        id: 'oasis-town-gym',
        siteKind: 'gym',
      }),
    );
    expect(oasis.objects).toContainEqual(
      expect.objectContaining({
        kind: 'transition',
        id: 'oasis-town-gym-door',
        trigger: 'enter',
        target: {
          zoneId: 'sunscar',
          subAreaId: 'bram-gym',
          anchorId: 'gym-entry',
        },
      }),
    );
    expect(oasis.spawns.map((spawn) => spawn.anchorId)).toContain(
      'oasis-town-gym-door',
    );

    const gymMap = await world.loadMap('bram-gym');
    expect(gymMap.environment).toBe('interior');
    expect(gymMap.objects).toContainEqual(
      expect.objectContaining({
        kind: 'npc',
        id: 'bram',
        interactionId: 'bram-talk',
      }),
    );
    expect(gymMap.objects).toContainEqual(
      expect.objectContaining({
        kind: 'site',
        id: 'bram-gym-arena',
        siteKind: 'gym',
      }),
    );
    expect(gymMap.objects).toContainEqual(
      expect.objectContaining({
        kind: 'transition',
        id: 'gym-exit',
        target: {
          zoneId: 'sunscar',
          subAreaId: 'oasis-town',
          anchorId: 'oasis-town-gym-door',
        },
      }),
    );
  });

  it('keys the gym pre/post lines to its own badge, not a badge count', async () => {
    const script = await content.session.getRecord(
      QUEST_FAMILY_IDS.dialogue,
      'bram-talk-script',
      dialogueScriptSchema,
    );
    expect(script.variants[0]?.id).toBe('after-badge');
    expect(script.variants.at(-1)?.id).toBeUndefined();
    expect(script.variants.at(-1)?.condition).toBeUndefined();
    const afterBadge = script.variants.find(
      (variant) => variant.id === 'after-badge',
    );
    expect(afterBadge?.condition).toEqual({ badge: BADGE });
    const text = JSON.stringify(script);
    expect(text).not.toContain('badgeAtLeast');
    expect(text).toContain('Solid footing. Sunscar\'s badge is yours.');
    expect(text).toContain(
      "The desert keeps its secrets under the sand. Let's see what you've dug up.",
    );
    // The gym stays optional: no quest or side story requires the badge.
    for (const quest of [quests.quests[REQUEST]!, quests.quests[MYSTERY]!]) {
      expect(JSON.stringify(quest)).not.toContain('badge');
    }
  });
});

describe('Sunscar story world changes', () => {
  it('shows the re-seated star-chart and star-lit socket only after their stories', async () => {
    const oasis = await world.loadMap('oasis-town');
    const chartFrame = oasis.objects.find(
      (object) => object.id === 'oasis-town-star-chart-frame',
    );
    const chartSet = oasis.objects.find(
      (object) => object.id === 'oasis-town-star-chart-set',
    );
    expect(chartFrame).toBeDefined();
    expect(chartSet).toBeDefined();
    expect(objectVisibleWithFlags(chartFrame!, new Set())).toBe(true);
    expect(
      objectVisibleWithFlags(
        chartFrame!,
        new Set(['side.star-roof-chart.chart-refitted']),
      ),
    ).toBe(false);
    expect(objectVisibleWithFlags(chartSet!, new Set())).toBe(false);
    expect(
      objectVisibleWithFlags(
        chartSet!,
        new Set(['side.star-roof-chart.chart-refitted']),
      ),
    ).toBe(true);
    const shard = oasis.objects.find(
      (object) => object.id === 'oasis-town-star-glass-1',
    );
    expect(shard).toBeDefined();
    expect(objectVisibleWithFlags(shard!, new Set())).toBe(true);
    expect(
      objectVisibleWithFlags(
        shard!,
        new Set(['world.sunscar.star-glass.1']),
      ),
    ).toBe(false);

    const tombs = await world.loadMap('sun-tombs');
    const socket = tombs.objects.find(
      (object) => object.id === 'sun-tombs-star-socket',
    );
    const lit = tombs.objects.find(
      (object) => object.id === 'sun-tombs-star-socket-lit',
    );
    expect(socket).toBeDefined();
    expect(lit).toBeDefined();
    expect(objectVisibleWithFlags(socket!, new Set())).toBe(true);
    expect(
      objectVisibleWithFlags(
        socket!,
        new Set(['side.star-socket.star-iron-set']),
      ),
    ).toBe(false);
    expect(objectVisibleWithFlags(lit!, new Set())).toBe(false);
    expect(
      objectVisibleWithFlags(
        lit!,
        new Set(['side.star-socket.star-iron-set']),
      ),
    ).toBe(true);

    const sinkhole = await world.loadMap('starfall-sinkhole');
    const plinth = sinkhole.objects.find(
      (object) => object.id === 'starfall-sinkhole-star-plinth',
    );
    const setPlinth = sinkhole.objects.find(
      (object) => object.id === 'starfall-sinkhole-star-plinth-set',
    );
    expect(plinth).toBeDefined();
    expect(setPlinth).toBeDefined();
    expect(objectVisibleWithFlags(plinth!, new Set())).toBe(true);
    expect(
      objectVisibleWithFlags(
        plinth!,
        new Set(['world.sunscar.star-plinth-set']),
      ),
    ).toBe(false);
    expect(objectVisibleWithFlags(setPlinth!, new Set())).toBe(false);
    expect(
      objectVisibleWithFlags(
        setPlinth!,
        new Set(['side.star-socket.star-iron-set']),
      ),
    ).toBe(true);
  });
});
