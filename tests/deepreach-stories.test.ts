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
  selectJournalView,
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
  faceAndInteract as faceAndInteractAt,
  pathToAdjacent,
  startAtMap,
  tileBounds,
  waitUntil,
} from './support/world-navigation';

const FIXED_NOW = '2026-01-02T03:04:05.000Z';
const REQUEST = 'side.tremor-log';
const MYSTERY = 'side.lost-hour';
const ENTRANCE_POST: LocationState = {
  zoneId: 'deepreach',
  subAreaId: 'entrance-post',
  anchorId: 'entrance-post-start',
};
const UNDERTHROAT: LocationState = {
  zoneId: 'deepreach',
  subAreaId: 'underthroat',
  anchorId: 'underthroat-start',
};
const CRYSTAL_GALLERY: LocationState = {
  zoneId: 'deepreach',
  subAreaId: 'crystal-gallery',
  anchorId: 'crystal-gallery-start',
};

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
  waitUntil(predicate, 'The expected Deepreach state was not reached.');

const faceAndInteract = (
  controller: AppController,
  objectId: string,
): Promise<void> => faceAndInteractAt(controller, objectId, until);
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

function atLocation(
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

async function travelTo(
  controller: AppController,
  location: LocationState,
  mapId: string,
): Promise<{
  controller: AppController;
  memory: MemorySaveServiceHandle;
}> {
  const snapshot = controller.currentSnapshot();
  if (snapshot === null) throw new Error('No live save to travel from.');
  controller.dispose();
  const memory = seededMemory(atLocation(snapshot, location));
  const next = createController(memory);
  await startAt(next, mapId);
  return { controller: next, memory };
}

async function walkInto(
  controller: AppController,
  objectId: string,
): Promise<void> {
  const state = controller.store.getState();
  if (state.world === null) throw new Error('The world is not active.');
  const map = state.world.map;
  const target = map.objects.find((object) => object.id === objectId);
  if (target === undefined || target.kind === 'light') {
    throw new Error(`Unknown enter target ${objectId}.`);
  }
  const bounds = tileBounds(map, target);
  const spawnTiles = new Set(
    state.world.spawns.spawns.map(
      (spawn) => `${spawn.tileX},${spawn.tileY}`,
    ),
  );
  for (const spawn of state.world.spawns.uniqueSpawns ?? []) {
    spawnTiles.add(`${spawn.tileX},${spawn.tileY}`);
  }
  const path = pathToAdjacent(map, state.world.player, bounds, spawnTiles);
  for (const direction of path) {
    controller.dispatch({ type: 'world.step', direction });
    await until(() => !controller.store.getState().busy);
  }
  const facing = controller.store.getState().world?.player.facing;
  if (facing === undefined) throw new Error('The player has no facing.');
  controller.dispatch({ type: 'world.step', direction: facing });
  await until(() => controller.store.getState().dialogue !== null);
}

describe('The Tremor Log (Deepreach Request)', () => {
  it('authors the Request under the #42 side-quest contract', async () => {
    const quest = quests.quests[REQUEST]!;
    if (quest.kind !== 'side') {
      throw new Error('Expected a Deepreach side quest.');
    }
    expect(quest).toMatchObject({
      shape: 'request',
      zoneId: 'deepreach',
      leads: [
        {
          id: 'emrys-tremor-log',
          kind: 'social',
          source: { interactionId: 'emrys-talk' },
        },
      ],
      rewards: [
        { grantMoney: 1000 },
        { grantItem: { itemId: 'iron-ball', quantity: 1 } },
      ],
    });
    expect(quest.beats.map((beat) => beat.id)).toEqual([
      'knock-sounders',
      'file-log',
    ]);
    expect(quest.journal.lead).toContain('sounders');
    expect(quest.beats[0]!.objectives[0]!.progress).toEqual({
      flags: [
        'world.deepreach.tremor-sounder.1',
        'world.deepreach.tremor-sounder.2',
        'world.deepreach.tremor-sounder.3',
      ],
      target: 3,
    });
    expect(quest.beats[1]!.objectives[0]!.doneWhen).toEqual({
      flag: 'world.deepreach.tremor-log-filed',
    });

    const emrysTalk = await content.session.getRecord(
      QUEST_FAMILY_IDS.interactions,
      'emrys-talk',
      interactionSchema,
    );
    expect(emrysTalk.condition).toBeUndefined();
    expect(emrysTalk.effects).toEqual(
      expect.arrayContaining([
        { discoverQuest: REQUEST },
      ]),
    );
    expect(quest.miniBoss).toBeUndefined();
    const fileLog = await content.session.getRecord(
      QUEST_FAMILY_IDS.interactions,
      'emrys-file-log',
      interactionSchema,
    );
    expect(fileLog).toMatchObject({
      target: { kind: 'npc', castId: 'emrys' },
      event: 'interact',
      condition: {
        all: [
          { flag: 'side.tremor-log.readings-taken' },
          { not: { flag: 'world.deepreach.tremor-log-filed' } },
        ],
      },
      effects: [{ setFlag: 'world.deepreach.tremor-log-filed' }],
    });
    for (const [interactionId, flag] of [
      ['entrance-post-tremor-sounder', 'world.deepreach.tremor-sounder.1'],
      ['underthroat-tremor-sounder', 'world.deepreach.tremor-sounder.2'],
      ['crystal-gallery-tremor-sounder', 'world.deepreach.tremor-sounder.3'],
    ] as const) {
      expect(
        await content.session.getRecord(
          QUEST_FAMILY_IDS.interactions,
          interactionId,
          interactionSchema,
        ),
      ).toMatchObject({
        event: 'interact',
        effects: [{ setFlag: flag }],
      });
    }
    // No story reads another quest, a badge, a completion mark, or a unique
    // slot for progression; every beat stands on its own world facts.
    const serialized = JSON.stringify(quest.beats);
    expect(serialized).not.toContain('questStatus');
    expect(serialized).not.toContain('badgeAtLeast');
    expect(serialized).not.toContain('completionMark');
    expect(serialized).not.toContain('uniqueSlot');
  });

  it('knocks the three sounders across the zone, files the log, and pays once', async () => {
    let memory = seededMemory(storySnapshot(ENTRANCE_POST));
    let controller = createController(memory);
    await startAt(controller, 'entrance-post');
    const moneyBefore = controller.store.getState().save!.player.money;

    // Discovery from Emrys opens the Request and nothing else.
    await faceAndInteract(controller, 'emrys');
    expect(controller.store.getState().dialogue?.scriptId).toBe(
      'emrys-talk-script',
    );
    expect(controller.store.getState().dialogue?.variantId).toBe('request');
    await advanceDialogue(controller);
    await until(
      () =>
        controller.store.getState().save?.quests[REQUEST]?.beatId ===
        'knock-sounders',
    );
    let state = controller.store.getState();
    expect(state.save?.quests).toEqual({
      [REQUEST]: { status: 'active', beatId: 'knock-sounders' },
      'legendary.silvally': {
        status: 'active',
        beatId: 'beast-killer-station',
      },
      'legendary.zygarde': {
        status: 'active',
        beatId: 'quiet-cells',
      },
      'legendary.koraidon': { status: 'active', beatId: 'rifts-roost' },
      'legendary.miraidon': { status: 'active', beatId: 'iron-serpent' },
      'legendary.terapagos': { status: 'active', beatId: 'crystal-choir' },
    });
    expect(state.save?.flags).not.toContain(
      'world.deepreach.tremor-log-filed',
    );

    await faceAndInteract(controller, 'entrance-post-tremor-sounder');
    expect(controller.store.getState().dialogue?.scriptId).toBe(
      'tremor-sounder-script',
    );
    await advanceDialogue(controller);
    await until(
      () =>
        controller.store
          .getState()
          .save?.flags.includes('world.deepreach.tremor-sounder.1') === true,
    );

    // The journal shows the counted (1/3) objective and its hint.
    let journal = selectJournalView(controller.store.getState(), quests);
    let entry = journal.entries.find((candidate) => candidate.id === REQUEST);
    expect(entry).toMatchObject({
      kind: 'quest',
      category: 'side',
      title: 'The Tremor Log',
      status: 'active',
      beatId: 'knock-sounders',
      objectives: [
        expect.objectContaining({
          id: 'knock-sounders',
          done: false,
          current: 1,
          target: 3,
        }),
      ],
    });
    expect(entry?.prose).toContain('sounders');

    ({ controller, memory } = await travelTo(
      controller,
      UNDERTHROAT,
      'underthroat',
    ));
    await faceAndInteract(controller, 'underthroat-tremor-sounder');
    await advanceDialogue(controller);
    await until(
      () =>
        controller.store
          .getState()
          .save?.flags.includes('world.deepreach.tremor-sounder.2') === true,
    );

    ({ controller, memory } = await travelTo(
      controller,
      CRYSTAL_GALLERY,
      'crystal-gallery',
    ));
    await faceAndInteract(controller, 'crystal-gallery-tremor-sounder');
    await advanceDialogue(controller);
    await until(
      () =>
        controller.store.getState().save?.quests[REQUEST]?.beatId ===
        'file-log',
    );
    state = controller.store.getState();
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'world.deepreach.tremor-sounder.1',
        'world.deepreach.tremor-sounder.2',
        'world.deepreach.tremor-sounder.3',
        'side.tremor-log.readings-taken',
      ]),
    );
    expect(state.save?.flags).not.toContain(
      'world.deepreach.tremor-log-filed',
    );
    journal = selectJournalView(state, quests);
    entry = journal.entries.find((candidate) => candidate.id === REQUEST);
    expect(entry).toMatchObject({
      status: 'active',
      beatId: 'file-log',
      objectives: [expect.objectContaining({ done: false })],
    });

    // Return to Emrys at the entrance post and file the counts.
    ({ controller, memory } = await travelTo(
      controller,
      ENTRANCE_POST,
      'entrance-post',
    ));
    await faceAndInteract(controller, 'emrys');
    expect(controller.store.getState().dialogue?.scriptId).toBe(
      'emrys-file-log-script',
    );
    await advanceDialogue(controller);
    await until(
      () =>
        controller.store.getState().save?.quests[REQUEST]?.status ===
        'complete',
    );
    state = controller.store.getState();
    expect(state.save?.quests[REQUEST]).toEqual({
      status: 'complete',
      beatId: 'file-log',
    });
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'world.deepreach.tremor-log-filed',
        'side.tremor-log.log-filed',
      ]),
    );
    expect(state.save?.player.money).toBe(moneyBefore + 1000);
    expect(itemCount(state.save!, 'iron-ball')).toBe(1);
    expect(validateSaveSnapshot(state.save!, content.facts)).toEqual([]);
    // The Request never touched or discovered the zone's Mystery.
    expect(state.save?.quests['side.lost-hour']).toBeUndefined();

    // The completed journal entry is derived, not stored.
    journal = selectJournalView(state, quests);
    entry = journal.entries.find((candidate) => candidate.id === REQUEST);
    expect(entry).toMatchObject({
      status: 'complete',
      beatId: 'file-log',
      objectives: [expect.objectContaining({ done: true })],
    });

    // The world change: the blank post log gives way to the filed log.
    const entrance = await world.loadMap('entrance-post');
    const blankLog = entrance.objects.find(
      (object) => object.id === 'entrance-post-tremor-log',
    );
    const filedLog = entrance.objects.find(
      (object) => object.id === 'entrance-post-tremor-log-filed',
    );
    expect(blankLog).toBeDefined();
    expect(filedLog).toBeDefined();
    const filedFlags = new Set(['side.tremor-log.log-filed']);
    expect(objectVisibleWithFlags(blankLog!, new Set())).toBe(true);
    expect(objectVisibleWithFlags(blankLog!, filedFlags)).toBe(false);
    expect(objectVisibleWithFlags(filedLog!, new Set())).toBe(false);
    expect(objectVisibleWithFlags(filedLog!, filedFlags)).toBe(true);
    for (const [mapId, objectId] of [
      ['entrance-post', 'entrance-post-tremor-sounder'],
      ['underthroat', 'underthroat-tremor-sounder'],
      ['crystal-gallery', 'crystal-gallery-tremor-sounder'],
    ] as const) {
      const map = await world.loadMap(mapId);
      expect(
        map.objects.some((object) => object.id === objectId),
        objectId,
      ).toBe(true);
    }

    // The autosaved save round-trips with the quest, flags, journal, and
    // reward, and no repeat talk pays a second time.
    await until(
      () => newestStored(memory).quests[REQUEST]?.status === 'complete',
    );
    const stored = newestStored(memory);
    expect(stored.flags).toEqual(
      expect.arrayContaining([
        'world.deepreach.tremor-log-filed',
        'side.tremor-log.log-filed',
      ]),
    );
    expect(itemCount(stored, 'iron-ball')).toBe(1);
    controller.dispose();

    const reloaded = createController(seededMemory(stored));
    await startAt(reloaded, 'entrance-post');
    expect(
      reloaded.store.getState().save?.quests[REQUEST]?.status,
    ).toBe('complete');
    expect(reloaded.store.getState().save?.player.money).toBe(
      moneyBefore + 1000,
    );
    expect(itemCount(reloaded.store.getState().save!, 'iron-ball')).toBe(1);
    await faceAndInteract(reloaded, 'emrys');
    expect(reloaded.store.getState().dialogue?.scriptId).toBe(
      'emrys-talk-script',
    );
    expect(reloaded.store.getState().dialogue?.variantId).toBe('world');
    await advanceDialogue(reloaded);
    expect(
      itemCount(reloaded.store.getState().save!, 'iron-ball'),
    ).toBe(1);
    reloaded.dispose();
  });
});

describe('The Gallery\'s Lost Hour (Deepreach Mystery)', () => {
  it('authors the Mystery under the #42 side-quest contract', async () => {
    const quest = quests.quests[MYSTERY]!;
    if (quest.kind !== 'side') {
      throw new Error('Expected a Deepreach side quest.');
    }
    expect(quest).toMatchObject({
      shape: 'mystery',
      zoneId: 'deepreach',
      leads: [
        {
          id: 'crystal-gallery-hour-crystals-environmental',
          kind: 'environmental',
          source: { interactionId: 'crystal-gallery-hour-crystals' },
        },
      ],
      rewards: [
        { recordDiscovery: 'deepreach-lost-hour' },
        { grantItem: { itemId: 'timer-ball', quantity: 1 } },
      ],
    });
    expect(quest.beats.map((beat) => beat.id)).toEqual([
      'read-hour-crystals',
      'retime-slow-hour',
    ]);
    expect(quest.journal.lead).toContain('hour-crystals');
    expect(quest.beats[0]!.objectives[0]!.doneWhen).toEqual({
      flag: 'world.deepreach.crystal-gallery-seen',
    });
    expect(quest.beats[1]!.objectives[0]!.doneWhen).toEqual({
      flag: 'world.deepreach.slow-hour-found',
    });
    expect(quest.beats[1]!.effects).toEqual([
      { setFlag: 'side.lost-hour.gallery-retimed' },
    ]);

    const hourCrystals = await content.session.getRecord(
      QUEST_FAMILY_IDS.interactions,
      'crystal-gallery-hour-crystals',
      interactionSchema,
    );
    expect(hourCrystals.condition).toBeUndefined();
    expect(hourCrystals.effects).toEqual(
      expect.arrayContaining([
        { discoverQuest: MYSTERY },
        { setFlag: 'world.deepreach.crystal-gallery-seen' },
      ]),
    );
    expect(quest.miniBoss).toBeUndefined();
    const slowHour = await content.session.getRecord(
      QUEST_FAMILY_IDS.interactions,
      'crystal-gallery-slow-hour',
      interactionSchema,
    );
    expect(slowHour).toMatchObject({
      target: {
        kind: 'object',
        objectId: 'crystal-gallery-slow-hour',
        site: { zoneId: 'deepreach', subAreaId: 'crystal-gallery' },
      },
      event: 'interact',
      condition: {
        all: [
          { flag: 'side.lost-hour.clue-found' },
          { not: { flag: 'world.deepreach.slow-hour-found' } },
        ],
      },
      effects: [{ setFlag: 'world.deepreach.slow-hour-found' }],
    });
    // No story reads another quest, a badge, a completion mark, or a unique
    // slot for progression; every beat stands on its own world facts.
    const serialized = JSON.stringify(quest.beats);
    expect(serialized).not.toContain('questStatus');
    expect(serialized).not.toContain('badgeAtLeast');
    expect(serialized).not.toContain('completionMark');
    expect(serialized).not.toContain('uniqueSlot');
  });

  it('reads the hour-crystals without Emrys and retimes the slow hour', async () => {
    const memory = seededMemory(storySnapshot(CRYSTAL_GALLERY));
    const controller = createController(memory);
    await startAt(controller, 'crystal-gallery');
    const moneyBefore = controller.store.getState().save!.player.money;

    // The environmental lead discovers the Mystery and opens its first beat.
    await walkInto(controller, 'crystal-gallery-hour-crystals');
    expect(controller.store.getState().dialogue?.scriptId).toBe(
      'crystal-gallery-hour-crystals-script',
    );
    await advanceDialogue(controller);
    await until(
      () =>
        controller.store.getState().save?.quests[MYSTERY]?.beatId ===
        'retime-slow-hour',
    );
    let state = controller.store.getState();
    expect(state.save?.quests).toEqual({
      [MYSTERY]: { status: 'active', beatId: 'retime-slow-hour' },
    });
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'world.deepreach.crystal-gallery-seen',
        'side.lost-hour.clue-found',
      ]),
    );
    expect(state.save?.flags).not.toContain(
      'world.deepreach.slow-hour-found',
    );
    // The Mystery needs neither Emrys's hub nor the zone's Request.
    expect(state.save?.quests[REQUEST]).toBeUndefined();

    let journal = selectJournalView(state, quests);
    let entry = journal.entries.find((candidate) => candidate.id === MYSTERY);
    expect(entry).toMatchObject({
      kind: 'quest',
      category: 'side',
      title: 'The Gallery\'s Lost Hour',
      status: 'active',
      beatId: 'retime-slow-hour',
      objectives: [expect.objectContaining({ done: false })],
    });
    expect(entry?.prose).toContain('hour-crystals');

    await faceAndInteract(controller, 'crystal-gallery-slow-hour');
    expect(controller.store.getState().dialogue?.scriptId).toBe(
      'crystal-gallery-slow-hour-script',
    );
    await advanceDialogue(controller);
    await until(
      () => controller.store.getState().save?.quests[MYSTERY]?.status === 'complete',
    );
    state = controller.store.getState();
    expect(state.save?.quests[MYSTERY]).toEqual({
      status: 'complete',
      beatId: 'retime-slow-hour',
    });
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'world.deepreach.slow-hour-found',
        'side.lost-hour.gallery-retimed',
        'discovery.deepreach-lost-hour',
      ]),
    );
    expect(itemCount(state.save!, 'timer-ball')).toBe(1);
    expect(state.save?.player.money).toBe(moneyBefore);
    expect(validateSaveSnapshot(state.save!, content.facts)).toEqual([]);
    expect(state.save?.quests[REQUEST]).toBeUndefined();

    // Both the quest and its lore discovery project into the journal.
    journal = selectJournalView(state, quests);
    entry = journal.entries.find((candidate) => candidate.id === MYSTERY);
    expect(entry).toMatchObject({
      status: 'complete',
      beatId: 'retime-slow-hour',
      objectives: [expect.objectContaining({ done: true })],
    });
    const discovery = journal.entries.find(
      (candidate) =>
        candidate.kind === 'discovery' &&
        candidate.id === 'deepreach-lost-hour',
    );
    expect(discovery).toMatchObject({
      kind: 'discovery',
      category: 'discoveries',
      title: 'The Gallery\'s Lost Hour',
    });
    expect(discovery?.prose.length).toBeGreaterThan(80);

    // The world change: the slow crystal is re-timed into the gallery count.
    const gallery = await world.loadMap('crystal-gallery');
    const slow = gallery.objects.find(
      (object) => object.id === 'crystal-gallery-slow-hour',
    );
    const retimed = gallery.objects.find(
      (object) => object.id === 'crystal-gallery-retimed',
    );
    expect(slow).toBeDefined();
    expect(retimed).toBeDefined();
    const retimedFlags = new Set(['side.lost-hour.gallery-retimed']);
    expect(objectVisibleWithFlags(slow!, new Set())).toBe(true);
    expect(objectVisibleWithFlags(slow!, retimedFlags)).toBe(false);
    expect(objectVisibleWithFlags(retimed!, new Set())).toBe(false);
    expect(objectVisibleWithFlags(retimed!, retimedFlags)).toBe(true);

    await until(
      () => newestStored(memory).quests[MYSTERY]?.status === 'complete',
    );
    const stored = newestStored(memory);
    expect(stored.flags).toContain('discovery.deepreach-lost-hour');
    expect(itemCount(stored, 'timer-ball')).toBe(1);
    controller.dispose();

    const reloaded = createController(seededMemory(stored));
    await startAt(reloaded, 'crystal-gallery');
    expect(reloaded.store.getState().save?.quests[MYSTERY]?.status).toBe(
      'complete',
    );
    expect(itemCount(reloaded.store.getState().save!, 'timer-ball')).toBe(1);
    reloaded.dispose();
  });

  it('authors the lore discovery record', async () => {
    const discovery = await content.session.getRecord(
      QUEST_FAMILY_IDS.discoveries,
      'deepreach-lost-hour',
      journalDiscoverySchema,
    );
    expect(discovery).toMatchObject({
      id: 'deepreach-lost-hour',
      title: 'The Gallery\'s Lost Hour',
      site: { zoneId: 'deepreach', subAreaId: 'crystal-gallery' },
    });
    expect(discovery.prose.length).toBeGreaterThan(80);
  });
});

describe('Deepreach story cast states', () => {
  it('keys Emrys and Garnet to the accepted four and two story states', async () => {
    const emrys = await content.session.getRecord(
      QUEST_FAMILY_IDS.cast,
      'emrys',
      castEntrySchema,
    );
    const garnet = await content.session.getRecord(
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
    const emrysScript = await content.session.getRecord(
      QUEST_FAMILY_IDS.dialogue,
      'emrys-talk-script',
      dialogueScriptSchema,
    );
    const garnetScript = await content.session.getRecord(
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
      expect(script.variants.at(-1)?.condition).toBeUndefined();
    }
    const emrysConditions = Object.fromEntries(
      emrysScript.variants
        .filter((variant) => variant.id !== 'base')
        .map((variant) => [variant.id, variant.condition]),
    );
    expect(emrysConditions).toEqual({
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
      garnetScript.variants.find((variant) => variant.id === 'changed')
        ?.condition,
    ).toEqual({ questStatus: MYSTERY, status: 'complete' });
  });

  it('switches Garnet to her changed state once the gallery is retimed', async () => {
    const baseController = createController(
      seededMemory(storySnapshot(ENTRANCE_POST)),
    );
    await startAt(baseController, 'entrance-post');
    await faceAndInteract(baseController, 'garnet');
    expect(baseController.store.getState().dialogue?.variantId).toBe('base');
    await advanceDialogue(baseController);
    baseController.dispose();

    const base = storySnapshot(ENTRANCE_POST);
    const retimed = replaceSaveBody(base, {
      flags: [
        ...base.flags,
        'world.deepreach.crystal-gallery-seen',
        'world.deepreach.slow-hour-found',
        'side.lost-hour.clue-found',
        'side.lost-hour.gallery-retimed',
        'discovery.deepreach-lost-hour',
      ],
      quests: {
        [MYSTERY]: { status: 'complete', beatId: 'retime-slow-hour' },
      },
    });
    const controller = createController(seededMemory(retimed));
    await startAt(controller, 'entrance-post');
    await faceAndInteract(controller, 'garnet');
    expect(controller.store.getState().dialogue?.variantId).toBe('changed');
    await advanceDialogue(controller);
    controller.dispose();
  });
});
