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
  interactionSchema,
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
  startAtMap,
  waitUntil,
} from './support/world-navigation';


const FIXED_NOW = '2026-01-02T03:04:05.000Z';
const OLD_BARROW: LocationState = {
  zoneId: 'hearthplain',
  subAreaId: 'old-barrow',
  anchorId: 'old-barrow-start',
};
const STARTER_TOWN: LocationState = {
  zoneId: 'hearthplain',
  subAreaId: 'starter-town',
  anchorId: 'starter-town-start',
};
const MILLRACE: LocationState = {
  zoneId: 'hearthplain',
  subAreaId: 'millrace-run',
  anchorId: 'millrace-run-start',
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
  waitUntil(predicate, 'The expected Hearthplain state was not reached.');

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


async function advanceDialogue(controller: AppController): Promise<void> {
  for (let guard = 0; guard < 20; guard += 1) {
    if (controller.store.getState().dialogue === null) return;
    controller.dispatch({ type: 'dialogue.advance' });
  }
  throw new Error('The dialogue did not finish.');
}


describe("The Press-Stone's Hollow (H2 Mystery)", () => {
  it('is discovered and completed from the press without Orris, granting the lore and Hard Stone once', async () => {
    const memory = seededMemory(storySnapshot(OLD_BARROW));
    const controller = createController(memory);
    await startAt(controller, 'old-barrow');

    await faceAndInteract(controller, 'old-press');
    let state = controller.store.getState();
    expect(state.dialogue?.scriptId).toBe('old-barrow-press-script');
    await advanceDialogue(controller);
    await until(
      () =>
        controller.store.getState().save?.quests['side.press-stones-hollow']
          ?.beatId === 'refit-wedge',
    );
    state = controller.store.getState();
    expect(state.save?.quests).toEqual({
      'side.press-stones-hollow': {
        status: 'active',
        beatId: 'refit-wedge',
      },
    });
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'world.old-barrow-press-examined',
        'side.press-stones-hollow.clue-found',
      ]),
    );

    await faceAndInteract(controller, 'old-press-wedge-niche');
    expect(controller.store.getState().dialogue?.scriptId).toBe(
      'old-press-wedge-script',
    );
    await advanceDialogue(controller);
    await until(
      () =>
        controller.store.getState().save?.quests['side.press-stones-hollow']
          ?.status === 'complete',
    );
    state = controller.store.getState();
    expect(state.save?.quests['side.press-stones-hollow']).toEqual({
      status: 'complete',
      beatId: 'refit-wedge',
    });
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'world.old-barrow-press-wedge-found',
        'side.press-stones-hollow.press-refitted',
        'side.press-stones-hollow.press-turns',
        'discovery.old-barrow-press-hollow',
      ]),
    );
    expect(
      state.save?.bag.items.find((stack) => stack.itemId === 'hard-stone')
        ?.quantity,
    ).toBe(1);
    expect(validateSaveSnapshot(state.save!, content.facts)).toEqual([]);
    // The mystery never required the Orris hub or either other side quest.
    expect(state.save?.quests['side.siding-signal']).toBeUndefined();
    expect(state.save?.quests['side.orchard-second-harvest']).toBeUndefined();

    await until(
      () =>
        newestStored(memory).quests['side.press-stones-hollow']?.status ===
        'complete',
    );
    expect(
      newestStored(memory).flags,
    ).toEqual(
      expect.arrayContaining([
        'side.press-stones-hollow.press-refitted',
        'side.press-stones-hollow.press-turns',
        'discovery.old-barrow-press-hollow',
      ]),
    );
    controller.dispose();

    // The old press turns: the base prop hides and the refitted prop appears.
    const oldBarrow = await world.loadMap('old-barrow');
    const oldPress = oldBarrow.objects.find((object) => object.id === 'old-press');
    const refitted = oldBarrow.objects.find(
      (object) => object.id === 'old-press-refitted',
    );
    expect(oldPress).toBeDefined();
    expect(refitted).toBeDefined();
    const flags = new Set([
      'side.press-stones-hollow.press-refitted',
      'side.press-stones-hollow.press-turns',
    ]);
    expect(objectVisibleWithFlags(oldPress!, new Set())).toBe(true);
    expect(objectVisibleWithFlags(oldPress!, flags)).toBe(false);
    expect(objectVisibleWithFlags(refitted!, new Set())).toBe(false);
    expect(objectVisibleWithFlags(refitted!, flags)).toBe(true);
  });
});

describe('The Siding Signal (H3 Site trial)', () => {
  it('is led by Orris, does not require H1 progress, and progresses through the signal-box', async () => {
    const memory = seededMemory(storySnapshot(STARTER_TOWN));
    const controller = createController(memory);
    await startAt(controller, 'starter-town');
    await faceAndInteract(controller, 'orris');
    expect(controller.store.getState().dialogue?.scriptId).toBe(
      'orris-talk-script',
    );
    expect(controller.store.getState().dialogue?.variantId).toBe('request');
    await advanceDialogue(controller);
    await until(
      () =>
        controller.store.getState().save?.quests['side.siding-signal']
          ?.beatId === 'free-signal-box',
    );
    let state = controller.store.getState();
    expect(state.save?.quests['side.siding-signal']).toEqual({
      status: 'active',
      beatId: 'free-signal-box',
    });
    expect(state.save?.flags).not.toContain('world.miniboss.dabney.won');
    const discovered = state.save!;
    controller.dispose();

    // H1 stays incomplete at its first beat while H3 progresses independently.
    expect(discovered.quests['side.orchard-second-harvest']).toEqual({
      status: 'active',
      beatId: 'recover-crates',
    });
    const millraceSnapshot = replaceSaveBody(discovered, {
      location: MILLRACE,
      lastHealingPoint: MILLRACE,
    });
    const second = createController(seededMemory(millraceSnapshot));
    await startAt(second, 'millrace-run');

    await faceAndInteract(second, 'rail-siding-semaphore-lever');
    expect(second.store.getState().dialogue?.scriptId).toBe(
      'siding-semaphore-lever-script',
    );
    await advanceDialogue(second);
    expect(second.store.getState().save?.flags).toContain(
      'world.siding.lever-reset',
    );
    expect(
      second.store.getState().save?.quests['side.siding-signal']?.beatId,
    ).toBe('free-signal-box');

    await faceAndInteract(second, 'rail-siding-signal-crank');
    expect(second.store.getState().dialogue?.scriptId).toBe(
      'siding-signal-crank-script',
    );
    await advanceDialogue(second);
    await until(
      () =>
        second.store.getState().save?.quests['side.siding-signal']?.beatId ===
        'settle-siding',
    );
    state = second.store.getState();
    expect(state.save?.quests['side.siding-signal']).toEqual({
      status: 'active',
      beatId: 'settle-siding',
    });
    expect(state.save?.flags).toContain('side.siding-signal.signal-box-freed');
    expect(state.save?.quests['side.orchard-second-harvest']).toEqual({
      status: 'active',
      beatId: 'recover-crates',
    });
    second.dispose();
  });

  it('keys the accepted world changes to the signal lamp and lineside walk props', async () => {
    const millrace = await world.loadMap('millrace-run');
    const lamp = millrace.objects.find(
      (object) => object.id === 'rail-siding-signal-lamp',
    );
    const walk = millrace.objects.find(
      (object) => object.id === 'rail-siding-lineside-walk',
    );
    expect(lamp).toBeDefined();
    expect(walk).toBeDefined();
    expect(objectVisibleWithFlags(lamp!, new Set())).toBe(false);
    expect(objectVisibleWithFlags(walk!, new Set())).toBe(false);
    const restored = new Set([
      'side.siding-signal.signal-lamp-lit',
      'side.siding-signal.lineside-walk-open',
    ]);
    expect(objectVisibleWithFlags(lamp!, restored)).toBe(true);
    expect(objectVisibleWithFlags(walk!, restored)).toBe(true);
  });
});

describe('Hearthplain quest leads and cast dialogue states', () => {
  it('uses independent leads and preserved supporting-state keys', async () => {
    const session = content.session;
    const orrisScript = await session.getRecord(
      QUEST_FAMILY_IDS.dialogue,
      'orris-talk-script',
      dialogueScriptSchema,
    );
    const cobbScript = await session.getRecord(
      QUEST_FAMILY_IDS.dialogue,
      'cobb-talk-script',
      dialogueScriptSchema,
    );
    expect(orrisScript.variants.map((variant) => variant.id).sort()).toEqual([
      'base',
      'mystery',
      'request',
      'world',
    ]);
    expect(cobbScript.variants.map((variant) => variant.id).sort()).toEqual([
      'base',
      'changed',
    ]);
    expect(orrisScript.variants.at(-1)?.condition).toBeUndefined();
    expect(cobbScript.variants.at(-1)?.condition).toBeUndefined();
    const orris = await session.getRecord(
      QUEST_FAMILY_IDS.cast,
      'orris',
      castEntrySchema,
    );
    const cobb = await session.getRecord(
      QUEST_FAMILY_IDS.cast,
      'cobb',
      castEntrySchema,
    );
    expect(orris.scriptId).toBe('orris-talk-script');
    expect(cobb.scriptId).toBe('cobb-talk-script');

    const h2 = quests.quests['side.press-stones-hollow']!;
    const h3 = quests.quests['side.siding-signal']!;
    if (h2.kind !== 'side' || h3.kind !== 'side') {
      throw new Error('Expected both Hearthplain stories to be side quests.');
    }
    expect(h2.shape).toBe('mystery');
    expect(h2.leads).toEqual([
      {
        id: 'press-stone-environmental',
        kind: 'environmental',
        source: { interactionId: 'old-barrow-press-examine' },
      },
    ]);
    expect(h2.rewards).toEqual([
      { recordDiscovery: 'old-barrow-press-hollow' },
      { grantItem: { itemId: 'hard-stone', quantity: 1 } },
    ]);
    expect(h3.shape).toBe('site-trial');
    expect(h3.leads).toEqual([
      {
        id: 'orris-siding-site-trial',
        kind: 'social',
        source: { interactionId: 'orris-talk' },
      },
    ]);
    expect(h3.miniBoss).toEqual({
      castId: 'dabney',
      trainerClassId: 'tinker',
      roster: { tier: 'T1', variant: 'rematch' },
      level: 10,
      aiTier: 'boss',
    });
    expect(h3.rewards).toEqual([
      { grantItem: { itemId: 'magnet', quantity: 1 } },
    ]);
    expect(h3.beats.map((beat) => beat.id)).toEqual([
      'free-signal-box',
      'settle-siding',
    ]);
    expect(h3.beats[1]!.objectives[0]!.doneWhen).toEqual({
      flag: 'world.miniboss.dabney.won',
    });
    expect(h3.beats[1]!.handlerId).toBeUndefined();

    const orrisTalk = await session.getRecord(
      QUEST_FAMILY_IDS.interactions,
      'orris-talk',
      interactionSchema,
    );
    expect(orrisTalk.condition).toBeUndefined();
    expect(orrisTalk.effects).toEqual([
      { discoverQuest: 'side.orchard-second-harvest' },
      { discoverQuest: 'side.siding-signal' },
      { discoverQuest: 'legendary.enamorus' },
      { setFlag: 'world.enamorus.orchard-warden-heard' },
      { discoverQuest: 'legendary.landorus' },
      { setFlag: 'world.landorus.warden-heard' },
      { discoverQuest: 'legendary.tornadus' },
      { setFlag: 'world.tornadus.warden-heard' },
    ]);
    // Lead discovery and progression read no badges, completions, or other
    // quest states: the two stories stand on their own world facts.
    for (const quest of [h2, h3]) {
      const serialized = JSON.stringify(quest);
      expect(serialized).not.toContain('badgeAtLeast');
      expect(serialized).not.toContain('completionMark');
      expect(serialized).not.toContain('questStatus');
    }
  });
});
