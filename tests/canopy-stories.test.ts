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
  dialogueScriptSchema,
  flagDeclarationSchema,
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
  pathToAdjacent,
  startAtMap,
  tileBounds,
  waitUntil,
} from './support/world-navigation';

const FIXED_NOW = '2026-01-02T03:04:05.000Z';
const REQUEST = 'side.mist-trail';
const MYSTERY = 'side.planters-promise';
const DISCOVERY = 'canopy-planters-promise';
const TRAIL_FLAG = 'world.canopy.tanglefall-trail-read';
const ROUTE_FLAG = 'world.canopy.overgrown-temple-route-read';
const CAIRN_FLAG = 'world.canopy.tanglefall-upper-cairn-set';
const CARVING_FLAG = 'world.canopy.planters-carving-read';
const PROMISE_KEPT_FLAG = 'world.canopy.planters-promise-kept';
const TERRACED_CAMP: LocationState = {
  zoneId: 'canopy',
  subAreaId: 'terraced-camp',
  anchorId: 'terraced-camp-entry',
};
const TANGLEFALL: LocationState = {
  zoneId: 'canopy',
  subAreaId: 'tanglefall',
  anchorId: 'tanglefall-from-terraced-camp',
};
const OVERGROWN_TEMPLE: LocationState = {
  zoneId: 'canopy',
  subAreaId: 'overgrown-temple',
  anchorId: 'overgrown-temple-from-terraced-camp',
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
  waitUntil(predicate, 'The expected Canopy Reach state was not reached.');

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

async function advanceDialogue(controller: AppController): Promise<void> {
  for (let guard = 0; guard < 20; guard += 1) {
    if (controller.store.getState().dialogue === null) return;
    controller.dispatch({ type: 'dialogue.advance' });
  }
  throw new Error('The dialogue did not finish.');
}

async function dismissAnyDialogue(controller: AppController): Promise<void> {
  for (let guard = 0; guard < 20; guard += 1) {
    const state = controller.store.getState();
    if (state.dialogue === null) return;
    if (state.battle !== null) {
      throw new Error('A battle opened while walking to the target.');
    }
    controller.dispatch({ type: 'dialogue.advance' });
    await until(() => !controller.store.getState().busy);
  }
  throw new Error('An enter-triggered dialogue did not finish.');
}

/**
 * Walk onto an object whose interaction is an `enter` trigger (the Overgrown
 * Temple waystone). The path helper stops adjacent and sets the facing; one
 * more step puts the player on the trigger tile and opens its dialogue.
 */
async function enterObject(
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
  const spawnTiles = new Set(
    state.world.spawns.spawns.map((spawn) => `${spawn.tileX},${spawn.tileY}`),
  );
  for (const spawn of state.world.spawns.uniqueSpawns ?? []) {
    spawnTiles.add(`${spawn.tileX},${spawn.tileY}`);
  }
  const path = pathToAdjacent(
    map,
    state.world.player,
    tileBounds(map, target),
    spawnTiles,
  );
  for (const direction of path) {
    await dismissAnyDialogue(controller);
    controller.dispatch({ type: 'world.step', direction });
    await until(() => !controller.store.getState().busy);
    await dismissAnyDialogue(controller);
  }
  await dismissAnyDialogue(controller);
  const facing = controller.store.getState().world!.player.facing;
  controller.dispatch({ type: 'world.step', direction: facing });
  await until(() => !controller.store.getState().busy);
  await until(() => controller.store.getState().dialogue !== null);
}

function itemCount(snapshot: SaveSnapshot, itemId: string): number {
  return (
    snapshot.bag.items.find((stack) => stack.itemId === itemId)?.quantity ?? 0
  );
}

function conditionFlags(condition: unknown): string[] {
  const json = JSON.stringify(condition);
  return [...json.matchAll(/"flag":"([^"]+)"/g)].map((match) => match[1]!);
}

describe('The Mist Trail (Request)', () => {
  it('is led by Merrin, walked along Thistle’s trail, set at the upper cairn, journals, pays once, and survives save/load', async () => {
    const memory = seededMemory(storySnapshot(TERRACED_CAMP));
    const controller = createController(memory);
    await startAt(controller, 'terraced-camp');
    let state = controller.store.getState();
    expect(selectJournalView(state, quests).entries).toEqual([]);
    const moneyBefore = state.save!.player.money;
    const leafStoneBefore = itemCount(state.save!, 'leaf-stone');

    await faceAndInteract(controller, 'merrin');
    state = controller.store.getState();
    expect(state.dialogue?.scriptId).toBe('merrin-talk-script');
    expect(state.dialogue?.variantId).toBe('request');
    await advanceDialogue(controller);
    await until(
      () =>
        controller.store.getState().save?.quests[REQUEST]?.status === 'active',
    );
    state = controller.store.getState();
    expect(state.save?.quests).toEqual({
      [REQUEST]: { status: 'active', beatId: 'walk-mist-trail' },
      'legendary.cobalion': {
        status: 'active',
        beatId: 'herd-that-will-not-rest',
      },
      'legendary.tapu-bulu': { status: 'active', beatId: 'barren-terraces' },
      'legendary.wo-chien': { status: 'active', beatId: 'withering-rings' },
      'legendary.xerneas': { status: 'active', beatId: 'browning-terraces' },
      'mythical.zarude': { status: 'active', beatId: 'withering-grove' },
    });
    expect(state.save?.quests[MYSTERY]).toBeUndefined();
    expect(state.save?.flags).not.toContain(TRAIL_FLAG);
    expect(state.save?.flags).not.toContain(CAIRN_FLAG);
    expect(selectJournalView(state, quests).entries).toEqual([
      expect.objectContaining({
        kind: 'quest',
        id: REQUEST,
        category: 'side',
        title: 'The Mist Trail',
        status: 'active',
        beatId: 'walk-mist-trail',
        objectives: [
          expect.objectContaining({ id: 'walk-mist-trail', done: false }),
        ],
      }),
      expect.objectContaining({
        kind: 'quest',
        id: 'legendary.cobalion',
        category: 'legendary-mythical',
        title: 'The Herd That Will Not Rest',
        status: 'active',
        beatId: 'herd-that-will-not-rest',
        objectives: [
          expect.objectContaining({ id: 'hear-grove-keeper', done: true }),
          expect.objectContaining({ id: 'read-the-outer-court', done: false }),
        ],
      }),
      expect.objectContaining({
        kind: 'quest',
        id: 'legendary.tapu-bulu',
        category: 'legendary-mythical',
        title: 'The Barren Terraces',
        status: 'active',
        beatId: 'barren-terraces',
        objectives: [
          expect.objectContaining({ id: 'hear-orchard-keeper', done: true }),
          expect.objectContaining({ id: 'read-cold-courts', done: false }),
        ],
      }),
      expect.objectContaining({
        kind: 'quest',
        id: 'legendary.wo-chien',
        category: 'legendary-mythical',
        title: "The Scribe's Last Line",
        status: 'active',
        beatId: 'withering-rings',
        objectives: [
          expect.objectContaining({ id: 'hear-orchard-keeper', done: true }),
          expect.objectContaining({ id: 'read-dead-leaf-rings', done: false }),
          expect.objectContaining({ id: 'recover-wither-tablet', done: false }),
          expect.objectContaining({
            id: 'read-deeds-with-epigrapher',
            done: false,
          }),
        ],
      }),
      expect.objectContaining({
        kind: 'quest',
        id: 'legendary.xerneas',
        category: 'legendary-mythical',
        title: 'The Browning Terraces',
        status: 'active',
        beatId: 'browning-terraces',
        objectives: [
          expect.objectContaining({ id: 'hear-grove-keeper', done: true }),
          expect.objectContaining({ id: 'read-the-terrace-edge', done: false }),
        ],
      }),
      expect.objectContaining({
        kind: 'quest',
        id: 'mythical.zarude',
        category: 'legendary-mythical',
        title: 'The Withering Grove',
        status: 'active',
        beatId: 'withering-grove',
        objectives: [
          expect.objectContaining({ id: 'hear-orchard-keeper', done: true }),
          expect.objectContaining({
            id: 'read-the-grove-and-shrine',
            done: false,
          }),
        ],
      }),
    ]);
    await until(
      () =>
        newestStored(memory).quests[REQUEST]?.beatId === 'walk-mist-trail',
    );
    controller.dispose();

    // Carry the active Request to the Tanglefall, where the trail begins.
    const tanglefallMemory = seededMemory(
      atLocation(newestStored(memory), TANGLEFALL),
    );
    const walker = createController(tanglefallMemory);
    await startAt(walker, 'tanglefall');
    state = walker.store.getState();
    expect(state.save?.quests[REQUEST]).toEqual({
      status: 'active',
      beatId: 'walk-mist-trail',
    });

    await faceAndInteract(walker, 'tanglefall-trail-marker');
    expect(walker.store.getState().dialogue?.scriptId).toBe(
      'tanglefall-trail-read-script',
    );
    await advanceDialogue(walker);
    await until(
      () =>
        walker.store.getState().save?.quests[REQUEST]?.beatId ===
        'set-upper-cairn',
    );
    state = walker.store.getState();
    expect(state.save?.quests[REQUEST]).toEqual({
      status: 'active',
      beatId: 'set-upper-cairn',
    });
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([TRAIL_FLAG, 'side.mist-trail.trail-walked']),
    );
    expect(state.save?.flags).not.toContain(CAIRN_FLAG);
    expect(selectJournalView(state, quests).entries[0]).toMatchObject({
      id: REQUEST,
      status: 'active',
      beatId: 'set-upper-cairn',
      objectives: [
        expect.objectContaining({ id: 'set-upper-cairn', done: false }),
      ],
    });
    await until(
      () =>
        newestStored(tanglefallMemory).quests[REQUEST]?.beatId ===
        'set-upper-cairn',
    );
    walker.dispose();

    const cairnMemory = seededMemory(newestStored(tanglefallMemory));
    const cairn = createController(cairnMemory);
    await startAt(cairn, 'tanglefall');
    await faceAndInteract(cairn, 'tanglefall-upper-cairn');
    expect(cairn.store.getState().dialogue?.scriptId).toBe(
      'tanglefall-upper-cairn-script',
    );
    await advanceDialogue(cairn);
    await until(
      () =>
        cairn.store.getState().save?.quests[REQUEST]?.status === 'complete',
    );
    state = cairn.store.getState();
    expect(state.save?.quests).toEqual({
      [REQUEST]: { status: 'complete', beatId: 'set-upper-cairn' },
      'legendary.cobalion': {
        status: 'active',
        beatId: 'herd-that-will-not-rest',
      },
      'legendary.tapu-bulu': { status: 'active', beatId: 'barren-terraces' },
      'legendary.wo-chien': { status: 'active', beatId: 'withering-rings' },
      'legendary.xerneas': { status: 'active', beatId: 'browning-terraces' },
      'mythical.zarude': { status: 'active', beatId: 'withering-grove' },
    });
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        CAIRN_FLAG,
        'side.mist-trail.trail-walked',
        'side.mist-trail.cairn-set',
      ]),
    );
    expect(state.save?.player.money).toBe(moneyBefore + 1500);
    expect(itemCount(state.save!, 'leaf-stone')).toBe(leafStoneBefore + 1);
    expect(validateSaveSnapshot(state.save!, content.facts)).toEqual([]);
    expect(selectJournalView(state, quests).entries[0]).toMatchObject({
      id: REQUEST,
      status: 'complete',
      beatId: 'set-upper-cairn',
      objectives: [
        expect.objectContaining({ id: 'set-upper-cairn', done: true }),
      ],
    });
    await until(
      () => newestStored(cairnMemory).quests[REQUEST]?.status === 'complete',
    );
    expect(newestStored(cairnMemory).player.money).toBe(moneyBefore + 1500);
    expect(itemCount(newestStored(cairnMemory), 'leaf-stone')).toBe(
      leafStoneBefore + 1,
    );
    cairn.dispose();

    const reloaded = createController(seededMemory(newestStored(cairnMemory)));
    await startAt(reloaded, 'tanglefall');
    state = reloaded.store.getState();
    expect(state.save?.quests).toEqual({
      [REQUEST]: { status: 'complete', beatId: 'set-upper-cairn' },
      'legendary.cobalion': {
        status: 'active',
        beatId: 'herd-that-will-not-rest',
      },
      'legendary.tapu-bulu': { status: 'active', beatId: 'barren-terraces' },
      'legendary.wo-chien': { status: 'active', beatId: 'withering-rings' },
      'legendary.xerneas': { status: 'active', beatId: 'browning-terraces' },
      'mythical.zarude': { status: 'active', beatId: 'withering-grove' },
    });
    expect(state.save?.flags).not.toContain('side.planters-promise.promise-read');
    expect(state.save?.player.money).toBe(moneyBefore + 1500);
    expect(itemCount(state.save!, 'leaf-stone')).toBe(leafStoneBefore + 1);
    expect(selectJournalView(state, quests).entries[0]).toMatchObject({
      id: REQUEST,
      status: 'complete',
    });
    reloaded.dispose();

    const tanglefall = await world.loadMap('tanglefall');
    const cairnObject = tanglefall.objects.find(
      (object) => object.id === 'tanglefall-upper-cairn',
    );
    const markedCairn = tanglefall.objects.find(
      (object) => object.id === 'tanglefall-upper-cairn-marked',
    );
    expect(cairnObject).toBeDefined();
    expect(markedCairn).toBeDefined();
    expect(objectVisibleWithFlags(cairnObject!, new Set())).toBe(true);
    expect(
      objectVisibleWithFlags(cairnObject!, new Set([CAIRN_FLAG])),
    ).toBe(false);
    expect(objectVisibleWithFlags(markedCairn!, new Set())).toBe(false);
    expect(
      objectVisibleWithFlags(markedCairn!, new Set([CAIRN_FLAG])),
    ).toBe(true);
  });
});

describe('The Mist Trail content', () => {
  it('authors the social lead, two beats, reward, and supporting dialogue on its own world facts', async () => {
    const quest = await content.session.getRecord(
      QUEST_FAMILY_IDS.quests,
      REQUEST,
      questSchema,
    );
    expect(quest).toMatchObject({
      id: REQUEST,
      kind: 'side',
      shape: 'request',
      zoneId: 'canopy',
      title: 'The Mist Trail',
      leads: [
        {
          id: 'merrin-mist-trail',
          kind: 'social',
          source: { interactionId: 'merrin-talk' },
        },
      ],
      rewards: [
        { grantMoney: 1500 },
        { grantItem: { itemId: 'leaf-stone', quantity: 1 } },
      ],
    });
    if (quest.kind !== 'side') throw new Error('Expected a side quest.');
    expect(quest.beats.map((beat) => beat.id)).toEqual([
      'walk-mist-trail',
      'set-upper-cairn',
    ]);
    expect(quest.journal.lead.length).toBeGreaterThan(20);
    expect(quest.journal.lead).toContain('marker');
    expect(quest.beats[0]!.objectives[0]!.doneWhen).toEqual({
      flag: TRAIL_FLAG,
    });
    expect(quest.beats[0]!.effects).toEqual([
      { setFlag: 'side.mist-trail.trail-walked' },
    ]);
    expect(quest.beats[1]!.objectives[0]!.doneWhen).toEqual({
      flag: CAIRN_FLAG,
    });
    expect(quest.beats[1]!.effects).toEqual([
      { setFlag: 'side.mist-trail.cairn-set' },
    ]);

    const lead = await content.session.getRecord(
      QUEST_FAMILY_IDS.interactions,
      'merrin-talk',
      interactionSchema,
    );
    expect(lead.condition).toBeUndefined();
    expect(lead.effects).toEqual(
      expect.arrayContaining([{ discoverQuest: REQUEST }]),
    );
    const cairn = await content.session.getRecord(
      QUEST_FAMILY_IDS.interactions,
      'tanglefall-upper-cairn',
      interactionSchema,
    );
    expect(cairn).toMatchObject({
      target: {
        kind: 'object',
        objectId: 'tanglefall-upper-cairn',
        site: { zoneId: 'canopy', subAreaId: 'tanglefall' },
      },
      event: 'interact',
      scriptId: 'tanglefall-upper-cairn-script',
      effects: [{ setFlag: CAIRN_FLAG }],
    });
    expect(cairn.condition).toMatchObject({
      all: expect.arrayContaining([
        {
          questStatus: REQUEST,
          status: 'active',
          beatId: 'set-upper-cairn',
        },
      ]),
    });

    for (const flagId of [
      CAIRN_FLAG,
      'side.mist-trail.trail-walked',
      'side.mist-trail.cairn-set',
    ]) {
      expect(await content.session.getRecord(
        QUEST_FAMILY_IDS.flags,
        flagId,
        flagDeclarationSchema,
      )).toMatchObject({
        id: flagId,
        owner: flagId.startsWith('world.') ? 'world' : REQUEST,
        initial: false,
      });
    }

    const merrin = await content.session.getRecord(
      QUEST_FAMILY_IDS.dialogue,
      'merrin-talk-script',
      dialogueScriptSchema,
    );
    const request = merrin.variants.find(
      (variant) => variant.id === 'request',
    );
    expect(request?.condition).toEqual({
      questStatus: REQUEST,
      status: 'active',
    });
    expect(request?.budgetFor).toEqual([{ questId: REQUEST }]);
    const thistle = await content.session.getRecord(
      QUEST_FAMILY_IDS.dialogue,
      'thistle-talk-script',
      dialogueScriptSchema,
    );
    const changed = thistle.variants.find(
      (variant) => variant.id === 'changed',
    );
    expect(changed?.condition).toEqual({
      any: [
        {
          all: [
            { questStatus: REQUEST, status: 'active' },
            { flag: TRAIL_FLAG },
          ],
        },
        { questStatus: REQUEST, status: 'complete' },
      ],
    });
    expect(changed?.budgetFor).toEqual([{ questId: REQUEST }]);
  });
});

describe('The Planters’ Promise (Mystery)', () => {
  it('is discovered from the temple waystone, read in the carvings, kept at the orchards, journals the lore, pays an item once, and survives save/load', async () => {
    const memory = seededMemory(storySnapshot(OVERGROWN_TEMPLE));
    const controller = createController(memory);
    await startAt(controller, 'overgrown-temple');
    let state = controller.store.getState();
    expect(selectJournalView(state, quests).entries).toEqual([]);
    const moneyBefore = state.save!.player.money;
    const bigRootBefore = itemCount(state.save!, 'big-root');

    await enterObject(controller, 'overgrown-temple-route-stone');
    state = controller.store.getState();
    expect(state.dialogue?.scriptId).toBe(
      'overgrown-temple-route-stone-script',
    );
    await advanceDialogue(controller);
    await until(
      () =>
        controller.store.getState().save?.quests[MYSTERY]?.status === 'active',
    );
    state = controller.store.getState();
    expect(state.save?.quests).toEqual({
      [MYSTERY]: { status: 'active', beatId: 'read-the-promise' },
    });
    expect(state.save?.quests[REQUEST]).toBeUndefined();
    expect(state.save?.flags).toContain(ROUTE_FLAG);
    expect(state.save?.flags).not.toContain(CARVING_FLAG);
    expect(state.save?.flags).not.toContain(PROMISE_KEPT_FLAG);
    expect(selectJournalView(state, quests).entries).toEqual([
      expect.objectContaining({
        kind: 'quest',
        id: MYSTERY,
        category: 'side',
        title: 'The Planters’ Promise',
        status: 'active',
        beatId: 'read-the-promise',
        objectives: [
          expect.objectContaining({ id: 'read-the-promise', done: false }),
        ],
      }),
    ]);
    await until(
      () =>
        newestStored(memory).quests[MYSTERY]?.beatId === 'read-the-promise',
    );
    controller.dispose();

    const carvingMemory = seededMemory(newestStored(memory));
    const carver = createController(carvingMemory);
    await startAt(carver, 'overgrown-temple');
    await faceAndInteract(carver, 'overgrown-temple-carvings');
    expect(carver.store.getState().dialogue?.scriptId).toBe(
      'overgrown-temple-planters-carving-script',
    );
    await advanceDialogue(carver);
    await until(
      () =>
        carver.store.getState().save?.quests[MYSTERY]?.beatId ===
        'keep-the-promise',
    );
    state = carver.store.getState();
    expect(state.save?.quests[MYSTERY]).toEqual({
      status: 'active',
      beatId: 'keep-the-promise',
    });
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        ROUTE_FLAG,
        CARVING_FLAG,
        'side.planters-promise.promise-read',
      ]),
    );
    expect(state.save?.flags).not.toContain(PROMISE_KEPT_FLAG);
    expect(selectJournalView(state, quests).entries[0]).toMatchObject({
      id: MYSTERY,
      status: 'active',
      beatId: 'keep-the-promise',
      objectives: [
        expect.objectContaining({ id: 'keep-the-promise', done: false }),
      ],
    });
    await until(
      () =>
        newestStored(carvingMemory).quests[MYSTERY]?.beatId ===
        'keep-the-promise',
    );
    carver.dispose();

    const campMemory = seededMemory(
      atLocation(newestStored(carvingMemory), TERRACED_CAMP),
    );
    const keeper = createController(campMemory);
    await startAt(keeper, 'terraced-camp');
    await faceAndInteract(keeper, 'terraced-camp-promise-bed');
    expect(keeper.store.getState().dialogue?.scriptId).toBe(
      'terraced-camp-promise-bed-script',
    );
    await advanceDialogue(keeper);
    await until(
      () =>
        keeper.store.getState().save?.quests[MYSTERY]?.status === 'complete',
    );
    state = keeper.store.getState();
    expect(state.save?.quests).toEqual({
      [MYSTERY]: { status: 'complete', beatId: 'keep-the-promise' },
    });
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        PROMISE_KEPT_FLAG,
        'side.planters-promise.promise-kept',
        `discovery.${DISCOVERY}`,
      ]),
    );
    expect(state.save?.player.money).toBe(moneyBefore);
    expect(itemCount(state.save!, 'big-root')).toBe(bigRootBefore + 1);
    expect(validateSaveSnapshot(state.save!, content.facts)).toEqual([]);
    const journal = selectJournalView(state, quests);
    expect(journal.entries.find((entry) => entry.id === MYSTERY)).toMatchObject(
      {
        kind: 'quest',
        status: 'complete',
        objectives: [
          expect.objectContaining({ id: 'keep-the-promise', done: true }),
        ],
      },
    );
    expect(
      journal.entries.find((entry) => entry.id === DISCOVERY),
    ).toMatchObject({
      kind: 'discovery',
      category: 'discoveries',
      title: 'The Planters’ Promise',
    });
    await until(
      () => newestStored(campMemory).quests[MYSTERY]?.status === 'complete',
    );
    expect(newestStored(campMemory).flags).toContain(
      `discovery.${DISCOVERY}`,
    );
    expect(itemCount(newestStored(campMemory), 'big-root')).toBe(
      bigRootBefore + 1,
    );
    keeper.dispose();

    const reloaded = createController(seededMemory(newestStored(campMemory)));
    await startAt(reloaded, 'terraced-camp');
    state = reloaded.store.getState();
    expect(state.save?.quests).toEqual({
      [MYSTERY]: { status: 'complete', beatId: 'keep-the-promise' },
    });
    expect(state.save?.flags).toContain(`discovery.${DISCOVERY}`);
    expect(state.save?.player.money).toBe(moneyBefore);
    expect(itemCount(state.save!, 'big-root')).toBe(bigRootBefore + 1);
    reloaded.dispose();

    const camp = await world.loadMap('terraced-camp');
    const bed = camp.objects.find(
      (object) => object.id === 'terraced-camp-promise-bed',
    );
    const sapling = camp.objects.find(
      (object) => object.id === 'terraced-camp-promise-sapling',
    );
    expect(bed).toBeDefined();
    expect(sapling).toBeDefined();
    expect(objectVisibleWithFlags(bed!, new Set())).toBe(true);
    expect(
      objectVisibleWithFlags(bed!, new Set([PROMISE_KEPT_FLAG])),
    ).toBe(false);
    expect(objectVisibleWithFlags(sapling!, new Set())).toBe(false);
    expect(
      objectVisibleWithFlags(sapling!, new Set([PROMISE_KEPT_FLAG])),
    ).toBe(true);
  });
});

describe('The Planters’ Promise content', () => {
  it('authors the environmental lead, two beats, lore discovery, reward, and supporting dialogue', async () => {
    const quest = await content.session.getRecord(
      QUEST_FAMILY_IDS.quests,
      MYSTERY,
      questSchema,
    );
    expect(quest).toMatchObject({
      id: MYSTERY,
      kind: 'side',
      shape: 'mystery',
      zoneId: 'canopy',
      title: 'The Planters’ Promise',
      leads: [
        {
          id: 'temple-waystone-environmental',
          kind: 'environmental',
          source: { interactionId: 'overgrown-temple-route-stone' },
        },
      ],
      rewards: [
        { recordDiscovery: DISCOVERY },
        { grantItem: { itemId: 'big-root', quantity: 1 } },
      ],
    });
    if (quest.kind !== 'side') throw new Error('Expected a side quest.');
    expect(quest.beats.map((beat) => beat.id)).toEqual([
      'read-the-promise',
      'keep-the-promise',
    ]);
    expect(quest.journal.lead.length).toBeGreaterThan(20);
    expect(quest.journal.lead).toContain('waystone');
    expect(quest.beats[0]!.objectives[0]!.doneWhen).toEqual({
      all: [{ flag: ROUTE_FLAG }, { flag: CARVING_FLAG }],
    });
    expect(quest.beats[0]!.effects).toEqual([
      { setFlag: 'side.planters-promise.promise-read' },
    ]);
    expect(quest.beats[1]!.objectives[0]!.doneWhen).toEqual({
      flag: PROMISE_KEPT_FLAG,
    });
    expect(quest.beats[1]!.effects).toEqual([
      { setFlag: 'side.planters-promise.promise-kept' },
    ]);

    const lead = await content.session.getRecord(
      QUEST_FAMILY_IDS.interactions,
      'overgrown-temple-route-stone',
      interactionSchema,
    );
    expect(lead.condition).toBeUndefined();
    expect(lead.effects).toEqual(
      expect.arrayContaining([
        { discoverQuest: MYSTERY },
        { setFlag: ROUTE_FLAG },
      ]),
    );
    const carving = await content.session.getRecord(
      QUEST_FAMILY_IDS.interactions,
      'overgrown-temple-planters-carving',
      interactionSchema,
    );
    expect(carving).toMatchObject({
      target: {
        kind: 'object',
        objectId: 'overgrown-temple-carvings',
        site: { zoneId: 'canopy', subAreaId: 'overgrown-temple' },
      },
      event: 'interact',
      scriptId: 'overgrown-temple-planters-carving-script',
      effects: [{ setFlag: CARVING_FLAG }],
    });
    expect(carving.condition).toMatchObject({
      all: expect.arrayContaining([
        {
          questStatus: MYSTERY,
          status: 'active',
          beatId: 'read-the-promise',
        },
      ]),
    });
    const bed = await content.session.getRecord(
      QUEST_FAMILY_IDS.interactions,
      'terraced-camp-promise-bed',
      interactionSchema,
    );
    expect(bed).toMatchObject({
      target: {
        kind: 'object',
        objectId: 'terraced-camp-promise-bed',
        site: { zoneId: 'canopy', subAreaId: 'terraced-camp' },
      },
      event: 'interact',
      scriptId: 'terraced-camp-promise-bed-script',
      effects: [{ setFlag: PROMISE_KEPT_FLAG }],
    });
    expect(bed.condition).toMatchObject({
      all: expect.arrayContaining([
        {
          questStatus: MYSTERY,
          status: 'active',
          beatId: 'keep-the-promise',
        },
      ]),
    });

    for (const flagId of [
      CARVING_FLAG,
      PROMISE_KEPT_FLAG,
      'side.planters-promise.promise-read',
      'side.planters-promise.promise-kept',
    ]) {
      expect(await content.session.getRecord(
        QUEST_FAMILY_IDS.flags,
        flagId,
        flagDeclarationSchema,
      )).toMatchObject({
        id: flagId,
        owner: flagId.startsWith('world.') ? 'world' : MYSTERY,
        initial: false,
      });
    }

    const discovery = await content.session.getRecord(
      QUEST_FAMILY_IDS.discoveries,
      DISCOVERY,
      journalDiscoverySchema,
    );
    expect(discovery).toMatchObject({
      id: DISCOVERY,
      title: 'The Planters’ Promise',
      site: { zoneId: 'canopy', subAreaId: 'overgrown-temple' },
    });
    expect(discovery.prose.length).toBeGreaterThan(80);

    const merrin = await content.session.getRecord(
      QUEST_FAMILY_IDS.dialogue,
      'merrin-talk-script',
      dialogueScriptSchema,
    );
    const mystery = merrin.variants.find(
      (variant) => variant.id === 'mystery',
    );
    expect(mystery?.condition).toEqual({
      questStatus: MYSTERY,
      status: 'active',
    });
    expect(mystery?.budgetFor).toEqual([{ questId: MYSTERY }]);
    const worldVariant = merrin.variants.find(
      (variant) => variant.id === 'world',
    );
    expect(worldVariant?.condition).toEqual({
      all: [
        { questStatus: REQUEST, status: 'complete' },
        { questStatus: MYSTERY, status: 'complete' },
      ],
    });
    expect(worldVariant?.budgetFor).toEqual([
      { questId: REQUEST },
      { questId: MYSTERY },
    ]);

    const carvings = await content.session.getMap('overgrown-temple');
    expect(
      carvings.objects.find((object) => object.id === 'overgrown-temple-carvings'),
    ).toMatchObject({
      kind: 'site',
      siteKind: 'poi',
      interactionId: 'overgrown-temple-planters-carving',
    });
  });
});

describe('Canopy Reach story boundaries', () => {
  it('adds no Site trial, gym, field task, Legendary/Mythical, League, or zone-local rival content', async () => {
    const canopyQuests = Object.values(quests.quests).filter(
      (quest) => 'zoneId' in quest && quest.zoneId === 'canopy',
    );
    expect(canopyQuests.map((quest) => quest.id).sort()).toEqual([
      REQUEST,
      MYSTERY,
    ]);
    for (const quest of canopyQuests) {
      expect(quest.kind).toBe('side');
      if (quest.kind !== 'side') continue;
      expect(quest.shape).not.toBe('site-trial');
      expect(quest.miniBoss).toBeUndefined();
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
      Object.values(services.fieldTasks).filter(
        (task) => task.zoneId === 'canopy',
      ),
    ).toEqual([]);
    expect(
      (await content.session.listGyms()).map((gym) => gym.id).sort(),
    ).toEqual([
      'gym-cinder-caldera',
      'gym-cinderworks',
      'gym-cloudspire',
      'gym-frostveil',
      'gym-glimmerwood',
      'gym-harborline',
      'gym-hearthplain',
      'gym-sunscar',
    ]);
    expect(await content.session.listRivalBattles()).toHaveLength(5);
    expect(
      (await content.session.listRivalBattles()).filter(
        (battle) => battle.zoneId === 'canopy',
      ),
    ).toEqual([]);
    expect(await content.session.listRecordIds('trainer-classes')).toHaveLength(
      12,
    );
  });

  it('keeps both stories independent of quests, badges, League, completion marks, and unique slots', async () => {
    for (const questId of [REQUEST, MYSTERY]) {
      const quest = await content.session.getRecord(
        QUEST_FAMILY_IDS.quests,
        questId,
        questSchema,
      );
      if (quest.kind !== 'side') throw new Error('Expected a side quest.');
      expect(quest.leads.every((lead) => lead.condition === undefined)).toBe(
        true,
      );
      const text = JSON.stringify(quest.beats);
      for (const forbidden of [
        'questStatus',
        'badgeAtLeast',
        'badge',
        'completionMark',
        'uniqueSlot',
        'owned',
      ]) {
        expect(text, questId).not.toContain(forbidden);
      }
      for (const beat of quest.beats) {
        for (const flagId of conditionFlags(beat.objectives[0]!.doneWhen)) {
          expect(
            flagId.startsWith('world.') || flagId.startsWith(`${questId}.`),
            `${questId}:${flagId}`,
          ).toBe(true);
        }
      }
    }
    for (const interactionId of ['merrin-talk', 'overgrown-temple-route-stone']) {
      const interaction = await content.session.getRecord(
        QUEST_FAMILY_IDS.interactions,
        interactionId,
        interactionSchema,
      );
      expect(interaction.condition, interactionId).toBeUndefined();
    }
  });

  it('links Terraced Camp to Sunscar Oasis Town as R16 in both directions', async () => {
    const camp = await content.session.getMap('terraced-camp');
    const oasis = await content.session.getMap('oasis-town');
    expect(
      camp.objects.find(
        (object) => object.id === 'terraced-camp-to-oasis-town',
      ),
    ).toMatchObject({
      kind: 'transition',
      trigger: 'enter',
      target: {
        zoneId: 'sunscar',
        subAreaId: 'oasis-town',
        anchorId: 'oasis-town-from-terraced-camp',
      },
    });
    expect(camp.spawns.map((spawn) => spawn.anchorId)).toContain(
      'terraced-camp-from-oasis-town',
    );
    expect(
      oasis.objects.find(
        (object) => object.id === 'oasis-town-to-terraced-camp',
      ),
    ).toMatchObject({
      kind: 'transition',
      trigger: 'enter',
      target: {
        zoneId: 'canopy',
        subAreaId: 'terraced-camp',
        anchorId: 'terraced-camp-from-oasis-town',
      },
    });
    expect(oasis.spawns.map((spawn) => spawn.anchorId)).toContain(
      'oasis-town-from-terraced-camp',
    );
  });
});
