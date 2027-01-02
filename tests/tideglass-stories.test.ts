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
  questSchema,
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
  faceAndInteractDismissingTriggers as faceAndInteractAt,
  startAtMap,
  waitUntil,
} from './support/world-navigation';

const FIXED_NOW = '2026-01-02T03:04:05.000Z';
const REQUEST = 'side.ebb-tide-offerings';
const MYSTERY = 'side.storm-watch-lantern';
const FISHING_HAMLET: LocationState = {
  zoneId: 'tideglass',
  subAreaId: 'fishing-hamlet',
  anchorId: 'fishing-hamlet-entry',
};
const ISLAND_SHRINES: LocationState = {
  zoneId: 'tideglass',
  subAreaId: 'island-shrines',
  anchorId: 'island-shrines-start',
};
const STORM_WRECK: LocationState = {
  zoneId: 'tideglass',
  subAreaId: 'storm-wreck',
  anchorId: 'storm-wreck-start',
};
const TIDEGLASS_DEEP: LocationState = {
  zoneId: 'tideglass',
  subAreaId: 'tideglass-deep',
  anchorId: 'tideglass-deep-start',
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
  waitUntil(predicate, 'The expected Tideglass state was not reached.');

const faceAndInteract = (
  controller: AppController,
  objectId: string,
): Promise<void> => faceAndInteractAt(controller, objectId, until);
const startAt = (
  controller: AppController,
  mapId: string,
): Promise<void> => startAtMap(controller, mapId, until);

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

/** Travel between maps through a saved snapshot, keeping all progress. */
function relocate(
  memory: MemorySaveServiceHandle,
  snapshot: SaveSnapshot,
  location: LocationState,
): void {
  memory.stored.set('slot-1', [
    {
      id: 'seed',
      snapshot: replaceSaveBody(snapshot, {
        location,
        lastHealingPoint: location,
      }),
    },
  ]);
}

async function advanceDialogue(controller: AppController): Promise<void> {
  for (let guard = 0; guard < 20; guard += 1) {
    if (controller.store.getState().dialogue === null) return;
    controller.dispatch({ type: 'dialogue.advance' });
  }
  throw new Error('The dialogue did not finish.');
}

function itemCount(snapshot: SaveSnapshot, itemId: string): number {
  return (
    snapshot.bag.items.find((stack) => stack.itemId === itemId)?.quantity ?? 0
  );
}

describe('The Ebb-Tide Offerings (Tideglass Request)', () => {
  it('is led by Isla, gathers three offerings, restores the shrine bowl, journals, pays once, and survives save/load', async () => {
    const memory = seededMemory(storySnapshot(FISHING_HAMLET));
    const controller = createController(memory);
    await startAt(controller, 'fishing-hamlet');
    let state = controller.store.getState();
    expect(selectJournalView(state, quests).entries).toEqual([]);
    const moneyBefore = state.save!.player.money;
    const toothBefore = itemCount(state.save!, 'deep-sea-tooth');

    await faceAndInteract(controller, 'isla');
    state = controller.store.getState();
    expect(state.dialogue?.scriptId).toBe('isla-talk-script');
    expect(state.dialogue?.variantId).toBe('request');
    await advanceDialogue(controller);
    await until(
      () =>
        controller.store.getState().save?.quests[REQUEST]?.status === 'active',
    );
    state = controller.store.getState();
    expect(state.save?.quests).toEqual({
      [REQUEST]: { status: 'active', beatId: 'gather-offerings' },
      'legendary.tapu-fini': { status: 'active', beatId: 'shrouded-shrine' },
      'mythical.manaphy': { status: 'active', beatId: 'singing-egg' },
      'mythical.phione': { status: 'active', beatId: 'cold-shallows' },
    });
    expect(state.save?.quests[MYSTERY]).toBeUndefined();
    expect(state.save?.flags).not.toContain(
      'world.tideglass.offerings-restored',
    );
    expect(selectJournalView(state, quests).entries).toEqual([
      expect.objectContaining({
        kind: 'quest',
        id: REQUEST,
        category: 'side',
        title: 'The Ebb-Tide Offerings',
        status: 'active',
        beatId: 'gather-offerings',
        objectives: [
          expect.objectContaining({
            id: 'gather-offerings',
            done: false,
            current: 0,
            target: 3,
          }),
        ],
      }),
      expect.objectContaining({
        kind: 'quest',
        id: 'legendary.tapu-fini',
        category: 'legendary-mythical',
        title: 'The Shrouded Shrine',
        status: 'active',
        beatId: 'shrouded-shrine',
        objectives: [
          expect.objectContaining({ id: 'hear-shrine-keeper', done: true }),
          expect.objectContaining({ id: 'read-mist-and-lantern', done: false }),
        ],
      }),
      expect.objectContaining({
        kind: 'quest',
        id: 'mythical.manaphy',
        category: 'legendary-mythical',
        title: 'The Sea Crown',
        status: 'active',
        beatId: 'singing-egg',
        objectives: [
          expect.objectContaining({ id: 'hear-tide-priest', done: true }),
          expect.objectContaining({
            id: 'examine-the-outer-shrine',
            done: false,
            current: 0,
            target: 5,
          }),
        ],
      }),
      expect.objectContaining({
        kind: 'quest',
        id: 'mythical.phione',
        category: 'legendary-mythical',
        title: "The Sea's Legend",
        status: 'active',
        beatId: 'cold-shallows',
        objectives: [
          expect.objectContaining({ id: 'hear-tide-priest', done: true }),
          expect.objectContaining({
            id: 'examine-the-islets',
            done: false,
            current: 0,
            target: 4,
          }),
        ],
      }),
    ]);

    const offerings = [
      ['island-shrines-ebb-offering', 'world.tideglass.offering.island-shrines'],
      ['storm-wreck-ebb-offering', 'world.tideglass.offering.storm-wreck'],
      ['tideglass-deep-ebb-offering', 'world.tideglass.offering.tideglass-deep'],
    ] as const;
    const starts: Array<[LocationState, string]> = [
      [ISLAND_SHRINES, 'island-shrines'],
      [STORM_WRECK, 'storm-wreck'],
      [TIDEGLASS_DEEP, 'tideglass-deep'],
    ];
    controller.dispose();
    let currentSnapshot = state.save!;
    for (let index = 0; index < offerings.length; index += 1) {
      const [objectId, flag] = offerings[index]!;
      const [location, mapId] = starts[index]!;
      relocate(memory, currentSnapshot, location);
      const activeController = createController(memory);
      await startAt(activeController, mapId);
      await faceAndInteract(activeController, objectId);
      expect(activeController.store.getState().dialogue?.scriptId).toBe(
        'tideglass-ebb-offering-script',
      );
      await advanceDialogue(activeController);
      await until(
        () =>
          activeController.store.getState().save?.flags.includes(flag) ===
          true,
      );
      currentSnapshot = activeController.store.getState().save!;
      activeController.dispose();
    }
    const halfway = currentSnapshot;
    expect(halfway.flags).toEqual(
      expect.arrayContaining([
        'world.tideglass.offering.island-shrines',
        'world.tideglass.offering.storm-wreck',
        'world.tideglass.offering.tideglass-deep',
        'side.ebb-tide-offerings.offerings-gathered',
      ]),
    );
    expect(halfway.quests[REQUEST]).toEqual({
      status: 'active',
      beatId: 'restore-offerings',
    });
    expect(halfway.flags).not.toContain('world.tideglass.offerings-restored');
    expect(halfway.flags).not.toContain(
      'side.ebb-tide-offerings.offerings-restored',
    );
    expect(halfway.player.money).toBe(moneyBefore);
    expect(itemCount(halfway, 'deep-sea-tooth')).toBe(toothBefore);
    expect(halfway.quests[MYSTERY]).toBeUndefined();
    expect(validateSaveSnapshot(halfway, content.facts)).toEqual([]);

    relocate(memory, halfway, ISLAND_SHRINES);
    const relit = createController(memory);
    await startAt(relit, 'island-shrines');
    state = relit.store.getState();
    expect(state.save?.quests[REQUEST]).toEqual({
      status: 'active',
      beatId: 'restore-offerings',
    });
    expect(
      selectJournalView(state, quests).entries.find(
        (entry) => entry.id === REQUEST,
      ),
    ).toMatchObject({
      kind: 'quest',
      status: 'active',
      beatId: 'restore-offerings',
      objectives: [
        expect.objectContaining({ id: 'restore-offerings', done: false }),
      ],
    });

    await faceAndInteract(relit, 'island-shrines-offering-bowl');
    expect(relit.store.getState().dialogue?.scriptId).toBe(
      'island-shrines-offering-bowl-script',
    );
    await advanceDialogue(relit);
    await until(
      () =>
        relit.store.getState().save?.quests[REQUEST]?.status === 'complete',
    );
    state = relit.store.getState();
    expect(state.save?.quests).toEqual({
      [REQUEST]: { status: 'complete', beatId: 'restore-offerings' },
      'legendary.tapu-fini': { status: 'active', beatId: 'shrouded-shrine' },
      'mythical.manaphy': { status: 'active', beatId: 'singing-egg' },
      'mythical.phione': { status: 'active', beatId: 'cold-shallows' },
    });
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'world.tideglass.offerings-restored',
        'side.ebb-tide-offerings.offerings-restored',
      ]),
    );
    expect(state.save?.player.money).toBe(moneyBefore + 1000);
    expect(itemCount(state.save!, 'deep-sea-tooth')).toBe(toothBefore + 1);
    expect(state.save?.progress.badges).toEqual([]);
    expect(validateSaveSnapshot(state.save!, content.facts)).toEqual([]);
    expect(
      selectJournalView(state, quests).entries.find(
        (entry) => entry.id === REQUEST,
      ),
    ).toMatchObject({
      kind: 'quest',
      status: 'complete',
      beatId: 'restore-offerings',
      objectives: [
        expect.objectContaining({ id: 'restore-offerings', done: true }),
      ],
    });
    await until(
      () =>
        newestStored(memory).quests[REQUEST]?.status === 'complete',
    );
    expect(newestStored(memory).player.money).toBe(moneyBefore + 1000);
    expect(itemCount(newestStored(memory), 'deep-sea-tooth')).toBe(
      toothBefore + 1,
    );
    relit.dispose();

    const reloaded = createController(memory);
    await startAt(reloaded, 'island-shrines');
    state = reloaded.store.getState();
    expect(state.save?.quests[REQUEST]).toEqual({
      status: 'complete',
      beatId: 'restore-offerings',
    });
    expect(itemCount(state.save!, 'deep-sea-tooth')).toBe(toothBefore + 1);
    reloaded.dispose();

    const shrines = await world.loadMap('island-shrines');
    const bowl = shrines.objects.find(
      (object) => object.id === 'island-shrines-offering-bowl',
    );
    const fullBowl = shrines.objects.find(
      (object) => object.id === 'island-shrines-offering-bowl-full',
    );
    expect(bowl).toBeDefined();
    expect(fullBowl).toBeDefined();
    expect(objectVisibleWithFlags(bowl!, new Set())).toBe(true);
    expect(
      objectVisibleWithFlags(
        bowl!,
        new Set(['world.tideglass.offerings-restored']),
      ),
    ).toBe(false);
    expect(objectVisibleWithFlags(fullBowl!, new Set())).toBe(false);
    expect(
      objectVisibleWithFlags(
        fullBowl!,
        new Set(['world.tideglass.offerings-restored']),
      ),
    ).toBe(true);
    const offering = shrines.objects.find(
      (object) => object.id === 'island-shrines-ebb-offering',
    );
    expect(offering).toBeDefined();
    expect(objectVisibleWithFlags(offering!, new Set())).toBe(true);
    expect(
      objectVisibleWithFlags(
        offering!,
        new Set(['world.tideglass.offering.island-shrines']),
      ),
    ).toBe(false);
  });
});

describe('Tideglass Request content', () => {
  it('authors the Request lead and beats on its own world facts', async () => {
    const quest = await content.session.getRecord(
      QUEST_FAMILY_IDS.quests,
      REQUEST,
      questSchema,
    );
    expect(quest).toMatchObject({
      id: REQUEST,
      kind: 'side',
      shape: 'request',
      zoneId: 'tideglass',
      title: 'The Ebb-Tide Offerings',
      leads: [
        {
          id: 'isla-offerings',
          kind: 'social',
          source: { interactionId: 'isla-talk' },
        },
      ],
      rewards: [
        { grantMoney: 1000 },
        { grantItem: { itemId: 'deep-sea-tooth', quantity: 1 } },
      ],
    });
    if (quest.kind !== 'side') throw new Error('Expected a side quest.');
    expect(quest.beats.map((beat) => beat.id)).toEqual([
      'gather-offerings',
      'restore-offerings',
    ]);
    expect(quest.journal.lead.length).toBeGreaterThan(20);
    expect(quest.beats[0]!.objectives[0]!.progress).toEqual({
      flags: [
        'world.tideglass.offering.island-shrines',
        'world.tideglass.offering.storm-wreck',
        'world.tideglass.offering.tideglass-deep',
      ],
      target: 3,
    });
    expect(JSON.stringify(quest.beats)).not.toContain('questStatus');
    expect(JSON.stringify(quest.beats)).not.toContain('badgeAtLeast');
    expect(JSON.stringify(quest.beats)).not.toContain('completionMark');
    expect(JSON.stringify(quest.beats)).not.toContain('uniqueSlot');

    const islaTalk = await content.session.getRecord(
      QUEST_FAMILY_IDS.interactions,
      'isla-talk',
      interactionSchema,
    );
    expect(islaTalk.condition).toBeUndefined();
    expect(islaTalk.effects).toEqual(
      expect.arrayContaining([{ discoverQuest: REQUEST }]),
    );
    const bowl = await content.session.getRecord(
      QUEST_FAMILY_IDS.interactions,
      'island-shrines-offering-bowl',
      interactionSchema,
    );
    expect(bowl).toMatchObject({
      event: 'interact',
      condition: {
        all: [
          {
            questStatus: REQUEST,
            status: 'active',
            beatId: 'restore-offerings',
          },
          { flag: 'side.ebb-tide-offerings.offerings-gathered' },
          { not: { flag: 'world.tideglass.offerings-restored' } },
        ],
      },
      scriptId: 'island-shrines-offering-bowl-script',
      effects: [{ setFlag: 'world.tideglass.offerings-restored' }],
    });
  });
});

describe('The Storm-Watch Lantern (Tideglass Mystery)', () => {
  it('is found from the moorings tally, recovers the lantern at Storm-Wreck, relights it with Heron, journals the lore, pays an item once, and survives save/load', async () => {
    const memory = seededMemory(storySnapshot(FISHING_HAMLET));
    const controller = createController(memory);
    await startAt(controller, 'fishing-hamlet');
    let state = controller.store.getState();
    expect(selectJournalView(state, quests).entries).toEqual([]);
    const moneyBefore = state.save!.player.money;
    const scaleBefore = itemCount(state.save!, 'deep-sea-scale');

    await faceAndInteract(controller, 'fishing-hamlet-storm-watch-tally');
    state = controller.store.getState();
    expect(state.dialogue?.scriptId).toBe(
      'fishing-hamlet-storm-watch-tally-script',
    );
    await advanceDialogue(controller);
    await until(
      () =>
        controller.store.getState().save?.quests[MYSTERY]?.beatId ===
        'find-lantern',
    );
    state = controller.store.getState();
    expect(state.save?.quests).toEqual({
      [MYSTERY]: { status: 'active', beatId: 'find-lantern' },
    });
    expect(state.save?.quests[REQUEST]).toBeUndefined();
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'world.tideglass.storm-watch-read',
        'side.storm-watch-lantern.tally-read',
      ]),
    );
    expect(state.save?.flags).not.toContain(
      'world.tideglass.storm-lantern-found',
    );
    expect(selectJournalView(state, quests).entries).toEqual([
      expect.objectContaining({
        kind: 'quest',
        id: MYSTERY,
        category: 'side',
        title: 'The Storm-Watch Lantern',
        status: 'active',
        beatId: 'find-lantern',
        objectives: [
          expect.objectContaining({ id: 'find-lantern', done: false }),
        ],
      }),
    ]);
    await until(
      () => newestStored(memory).quests[MYSTERY]?.beatId === 'find-lantern',
    );
    expect(newestStored(memory).flags).toContain(
      'world.tideglass.storm-watch-read',
    );
    controller.dispose();

    relocate(memory, newestStored(memory), STORM_WRECK);
    const wreck = createController(memory);
    await startAt(wreck, 'storm-wreck');
    await faceAndInteract(wreck, 'storm-wreck-storm-watch-lantern');
    expect(wreck.store.getState().dialogue?.scriptId).toBe(
      'storm-wreck-storm-watch-lantern-script',
    );
    await advanceDialogue(wreck);
    await until(
      () =>
        wreck.store.getState().save?.quests[MYSTERY]?.beatId ===
        'relight-lantern',
    );
    state = wreck.store.getState();
    expect(state.save?.quests).toEqual({
      [MYSTERY]: { status: 'active', beatId: 'relight-lantern' },
    });
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'world.tideglass.storm-lantern-found',
        'side.storm-watch-lantern.lantern-found',
      ]),
    );
    expect(state.save?.flags).not.toContain(
      'world.tideglass.storm-lantern-lit',
    );
    expect(state.save?.quests[REQUEST]).toBeUndefined();
    expect(selectJournalView(state, quests).entries[0]).toMatchObject({
      id: MYSTERY,
      status: 'active',
      beatId: 'relight-lantern',
      objectives: [
        expect.objectContaining({ id: 'relight-lantern', done: false }),
      ],
    });
    await until(
      () => newestStored(memory).quests[MYSTERY]?.beatId === 'relight-lantern',
    );
    expect(newestStored(memory).flags).toEqual(
      expect.arrayContaining([
        'world.tideglass.storm-watch-read',
        'world.tideglass.storm-lantern-found',
        'side.storm-watch-lantern.lantern-found',
      ]),
    );
    wreck.dispose();

    relocate(memory, newestStored(memory), FISHING_HAMLET);
    const relit = createController(memory);
    await startAt(relit, 'fishing-hamlet');
    state = relit.store.getState();
    expect(state.save?.quests[MYSTERY]).toEqual({
      status: 'active',
      beatId: 'relight-lantern',
    });
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'world.tideglass.storm-watch-read',
        'world.tideglass.storm-lantern-found',
        'side.storm-watch-lantern.lantern-found',
      ]),
    );

    await faceAndInteract(relit, 'heron');
    expect(relit.store.getState().dialogue?.scriptId).toBe(
      'heron-storm-watch-lantern-script',
    );
    await advanceDialogue(relit);
    await until(
      () =>
        relit.store.getState().save?.quests[MYSTERY]?.status === 'complete',
    );
    state = relit.store.getState();
    expect(state.save?.quests).toEqual({
      [MYSTERY]: { status: 'complete', beatId: 'relight-lantern' },
    });
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'world.tideglass.storm-lantern-lit',
        'side.storm-watch-lantern.lantern-lit',
        'discovery.tideglass-storm-watch-lantern',
      ]),
    );
    expect(state.save?.player.money).toBe(moneyBefore);
    expect(itemCount(state.save!, 'deep-sea-scale')).toBe(scaleBefore + 1);
    expect(state.save?.progress.badges).toEqual([]);
    expect(validateSaveSnapshot(state.save!, content.facts)).toEqual([]);
    const journal = selectJournalView(state, quests);
    expect(journal.entries.find((entry) => entry.id === MYSTERY)).toMatchObject(
      {
        kind: 'quest',
        status: 'complete',
        beatId: 'relight-lantern',
        objectives: [
          expect.objectContaining({ id: 'relight-lantern', done: true }),
        ],
      },
    );
    expect(
      journal.entries.find(
        (entry) => entry.id === 'tideglass-storm-watch-lantern',
      ),
    ).toMatchObject({
      kind: 'discovery',
      category: 'discoveries',
      title: 'The Storm-Watch Lantern',
    });
    await until(
      () => newestStored(memory).quests[MYSTERY]?.status === 'complete',
    );
    expect(newestStored(memory).flags).toContain(
      'discovery.tideglass-storm-watch-lantern',
    );
    expect(itemCount(newestStored(memory), 'deep-sea-scale')).toBe(
      scaleBefore + 1,
    );
    relit.dispose();

    const reloaded = createController(memory);
    await startAt(reloaded, 'fishing-hamlet');
    state = reloaded.store.getState();
    expect(state.save?.quests[MYSTERY]).toEqual({
      status: 'complete',
      beatId: 'relight-lantern',
    });
    expect(state.save?.flags).toContain(
      'discovery.tideglass-storm-watch-lantern',
    );
    expect(itemCount(state.save!, 'deep-sea-scale')).toBe(scaleBefore + 1);

    await faceAndInteract(reloaded, 'heron');
    state = reloaded.store.getState();
    expect(state.dialogue?.scriptId).toBe('heron-talk-script');
    expect(state.dialogue?.variantId).toBe('changed');
    await advanceDialogue(reloaded);
    reloaded.dispose();

    const hamlet = await world.loadMap('fishing-hamlet');
    const lantern = hamlet.objects.find(
      (object) => object.id === 'fishing-hamlet-storm-watch-lantern',
    );
    const lit = hamlet.objects.find(
      (object) => object.id === 'fishing-hamlet-storm-watch-lantern-lit',
    );
    const tally = hamlet.objects.find(
      (object) => object.id === 'fishing-hamlet-storm-watch-tally',
    );
    expect(lantern).toBeDefined();
    expect(lit).toBeDefined();
    expect(tally).toBeDefined();
    expect(objectVisibleWithFlags(lantern!, new Set())).toBe(true);
    expect(objectVisibleWithFlags(lit!, new Set())).toBe(false);
    expect(objectVisibleWithFlags(tally!, new Set())).toBe(true);
    const litFlags = new Set(['world.tideglass.storm-lantern-lit']);
    expect(objectVisibleWithFlags(lantern!, litFlags)).toBe(false);
    expect(objectVisibleWithFlags(lit!, litFlags)).toBe(true);
    const wreckMap = await world.loadMap('storm-wreck');
    const dropped = wreckMap.objects.find(
      (object) => object.id === 'storm-wreck-storm-watch-lantern',
    );
    expect(dropped).toBeDefined();
    expect(objectVisibleWithFlags(dropped!, new Set())).toBe(true);
    expect(
      objectVisibleWithFlags(
        dropped!,
        new Set(['world.tideglass.storm-lantern-found']),
      ),
    ).toBe(false);
  });
});

describe('Tideglass Mystery content', () => {
  it('authors the Mystery lead, beats, and lore discovery on its own world facts', async () => {
    const quest = await content.session.getRecord(
      QUEST_FAMILY_IDS.quests,
      MYSTERY,
      questSchema,
    );
    expect(quest).toMatchObject({
      id: MYSTERY,
      kind: 'side',
      shape: 'mystery',
      zoneId: 'tideglass',
      title: 'The Storm-Watch Lantern',
      leads: [
        {
          id: 'hamlet-storm-watch-tally',
          kind: 'environmental',
          source: { interactionId: 'fishing-hamlet-storm-watch-tally' },
        },
      ],
      rewards: [
        { recordDiscovery: 'tideglass-storm-watch-lantern' },
        { grantItem: { itemId: 'deep-sea-scale', quantity: 1 } },
      ],
    });
    if (quest.kind !== 'side') throw new Error('Expected a side quest.');
    expect(quest.beats.map((beat) => beat.id)).toEqual([
      'read-tally',
      'find-lantern',
      'relight-lantern',
    ]);
    expect(quest.journal.lead.length).toBeGreaterThan(20);
    expect(quest.journal.lead).toContain('lantern');
    expect(JSON.stringify(quest.beats)).not.toContain('questStatus');
    expect(JSON.stringify(quest.beats)).not.toContain('badgeAtLeast');
    expect(JSON.stringify(quest.beats)).not.toContain('completionMark');
    expect(JSON.stringify(quest.beats)).not.toContain('uniqueSlot');

    const lead = await content.session.getRecord(
      QUEST_FAMILY_IDS.interactions,
      'fishing-hamlet-storm-watch-tally',
      interactionSchema,
    );
    expect(lead.condition).toBeUndefined();
    expect(lead.effects).toEqual(
      expect.arrayContaining([
        { discoverQuest: MYSTERY },
        { setFlag: 'world.tideglass.storm-watch-read' },
      ]),
    );
    const heron = await content.session.getRecord(
      QUEST_FAMILY_IDS.interactions,
      'heron-storm-watch-lantern',
      interactionSchema,
    );
    expect(heron).toMatchObject({
      target: { kind: 'npc', castId: 'heron' },
      event: 'interact',
      condition: {
        all: [
          {
            questStatus: MYSTERY,
            status: 'active',
            beatId: 'relight-lantern',
          },
          { flag: 'side.storm-watch-lantern.lantern-found' },
          { not: { flag: 'world.tideglass.storm-lantern-lit' } },
        ],
      },
      scriptId: 'heron-storm-watch-lantern-script',
      effects: [{ setFlag: 'world.tideglass.storm-lantern-lit' }],
    });
    const discovery = await content.session.getRecord(
      QUEST_FAMILY_IDS.discoveries,
      'tideglass-storm-watch-lantern',
      journalDiscoverySchema,
    );
    expect(discovery).toMatchObject({
      id: 'tideglass-storm-watch-lantern',
      title: 'The Storm-Watch Lantern',
      site: { zoneId: 'tideglass', subAreaId: 'fishing-hamlet' },
    });
    expect(discovery.prose.length).toBeGreaterThan(80);
  });
});

describe('Tideglass ticket boundaries', () => {
  it('adds only the zone Request and Mystery, with no Site trial, gym, badge, zone-local rival, or extra trainer class', async () => {
    const tideglassQuests = Object.values(quests.quests).filter(
      (quest) => 'zoneId' in quest && quest.zoneId === 'tideglass',
    );
    expect(tideglassQuests.map((quest) => quest.id).sort()).toEqual([
      REQUEST,
      MYSTERY,
    ]);
    for (const quest of tideglassQuests) {
      expect(quest.kind).toBe('side');
      if (quest.kind !== 'side') continue;
      expect(quest.shape).not.toBe('site-trial');
      expect(quest.miniBoss).toBeUndefined();
      const progression = JSON.stringify({
        beats: quest.beats,
        leads: quest.leads,
      });
      expect(progression).not.toContain('questStatus');
      expect(progression).not.toContain('badgeAtLeast');
      expect(progression).not.toContain('completionMark');
      expect(progression).not.toContain('uniqueSlot');
    }
    expect(
      Object.values(quests.quests)
        .filter((quest) => quest.kind === 'legendary-mythical')
        .map((quest) => quest.id),
    ).toEqual([
      'legendary.articuno',
      'legendary.azelf',
      'legendary.calyrex',
      'legendary.chi-yu',
      'legendary.chien-pao',
      'legendary.cobalion',
      'legendary.cosmoem',
      'legendary.cosmog',
      'legendary.cresselia',
      'legendary.dialga',
      'legendary.enamorus',
      'legendary.entei',
      'legendary.eternatus',
      'legendary.fezandipiti',
      'legendary.giratina',
      'legendary.glastrier',
      'legendary.groudon',
      'legendary.heatran',
      'legendary.ho-oh',
      'legendary.koraidon',
      'legendary.kubfu',
      'legendary.kyogre',
      'legendary.kyurem',
      'legendary.landorus',
      'legendary.latias',
      'legendary.latios',
      'legendary.lugia',
      'legendary.lunala',
      'legendary.mesprit',
      'legendary.mewtwo',
      'legendary.miraidon',
      'legendary.moltres',
      'legendary.munkidori',
      'legendary.necrozma',
      'legendary.ogerpon',
      'legendary.okidogi',
      'legendary.palkia',
      'legendary.raikou',
      'legendary.rayquaza',
      'legendary.regice',
      'legendary.regidrago',
      'legendary.regieleki',
      'legendary.regigigas',
      'legendary.regirock',
      'legendary.registeel',
      'legendary.reshiram',
      'legendary.silvally',
      'legendary.solgaleo',
      'legendary.spectrier',
      'legendary.suicune',
      'legendary.tapu-bulu',
      'legendary.tapu-fini',
      'legendary.tapu-koko',
      'legendary.tapu-lele',
      'legendary.terapagos',
      'legendary.terrakion',
      'legendary.thundurus',
      'legendary.ting-lu',
      'legendary.tornadus',
      'legendary.type-null',
      'legendary.urshifu',
      'legendary.uxie',
      'legendary.virizion',
      'legendary.wo-chien',
      'legendary.xerneas',
      'legendary.yveltal',
      'legendary.zacian',
      'legendary.zamazenta',
      'legendary.zapdos',
      'legendary.zekrom',
      'legendary.zygarde',
      'mythical.arceus',
      'mythical.celebi',
      'mythical.darkrai',
      'mythical.deoxys',
      'mythical.diancie',
      'mythical.genesect',
      'mythical.hoopa',
      'mythical.jirachi',
      'mythical.keldeo',
      'mythical.magearna',
      'mythical.manaphy',
      'mythical.marshadow',
      'mythical.melmetal',
      'mythical.meloetta',
      'mythical.meltan',
      'mythical.mew',
      'mythical.pecharunt',
      'mythical.phione',
      'mythical.shaymin',
      'mythical.victini',
      'mythical.volcanion',
      'mythical.zarude',
      'mythical.zeraora',
]);
    expect(
      Object.values(quests.quests)
        .filter((quest) => quest.kind === 'main')
        .map((quest) => quest.id),
    ).toEqual(['main.unfinished-bargain']);
    expect(
      (await content.session.listGyms()).filter(
        (gym) => gym.zoneId === 'tideglass',
      ),
    ).toEqual([]);
    expect(await content.session.listRivalBattles()).toHaveLength(5);
    expect(
      (await content.session.listRivalBattles()).filter(
        (battle) => battle.zoneId === 'tideglass',
      ),
    ).toEqual([]);
    expect(
      await content.session.listRecordIds('trainer-classes'),
    ).toHaveLength(12);
  });
});

describe('Tideglass supporting cast story states', () => {
  it('keys Isla to the Request and Mystery and Heron to the Mystery at the accepted state keys', async () => {
    const islaScript = await content.session.getRecord(
      QUEST_FAMILY_IDS.dialogue,
      'isla-talk-script',
      dialogueScriptSchema,
    );
    const heronScript = await content.session.getRecord(
      QUEST_FAMILY_IDS.dialogue,
      'heron-talk-script',
      dialogueScriptSchema,
    );
    expect(islaScript.variants.map((variant) => variant.id)).toEqual([
      'request',
      'mystery',
      'world',
      'base',
    ]);
    expect(heronScript.variants.map((variant) => variant.id)).toEqual([
      'changed',
      'base',
    ]);
    expect(islaScript.variants.at(-1)?.condition).toBeUndefined();
    expect(heronScript.variants.at(-1)?.condition).toBeUndefined();
    expect(
      Object.fromEntries(
        islaScript.variants
          .filter((variant) => variant.id !== 'base')
          .map((variant) => [variant.id, variant.condition]),
      ),
    ).toEqual({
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
      heronScript.variants.find((variant) => variant.id === 'changed')
        ?.condition,
    ).toEqual({
      any: [
        { questStatus: MYSTERY, status: 'active' },
        { questStatus: MYSTERY, status: 'complete' },
      ],
    });
    for (const id of ['isla', 'heron']) {
      const entry = await content.session.getRecord(
        QUEST_FAMILY_IDS.cast,
        id,
        castEntrySchema,
      );
      expect(entry).toMatchObject({
        id,
        kind: 'supporting',
        scriptId: `${id}-talk-script`,
      });
      expect(
        await content.session.getRecord(
          QUEST_FAMILY_IDS.interactions,
          `${id}-talk`,
          interactionSchema,
        ),
      ).toMatchObject({
        target: { kind: 'npc', castId: id },
        event: 'interact',
        scriptId: `${id}-talk-script`,
      });
    }
  });
});
