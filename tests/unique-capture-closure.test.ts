import { describe, expect, it } from 'vitest';
import {
  PRODUCTION_QUEST_HANDLER_IMPLEMENTATIONS,
  PRODUCTION_QUEST_HANDLER_REGISTRY,
  replaceSaveBody,
  validateSaveSnapshot,
  type Effect,
  type GameContent,
  type Quest,
  type QuestHandlerDeclaration,
  type QuestHandlerImplementation,
  type SaveSnapshot,
} from '@pokeworld/core';
import {
  createAppController,
  type QuestCatalog,
} from '@pokeworld/application';
import {
  buildGameBattleContent,
  gameInstance,
  gameSnapshot,
  testGameContent,
} from './support/game-content';
import { REAL_NATURES } from './support/battle-fixtures';
import {
  testStarterCatalog,
  zeroRandom,
} from './support/save-facts';
import { createMemorySaveService } from './support/memory-save-service';
import { testLabMap, testTownMap, testWorld } from './support/world-fixtures';

const QUEST_ID = 'mythical.capture-closure';
const SPECIES_ID = 'unique-a';
const FIXED_NOW = '2026-01-02T03:04:05.000Z';
const BEAT_HANDLER_ID = `${QUEST_ID}.beat-choice`;
const QUEST_HANDLER_ID = `${QUEST_ID}.shared-item`;
const PICK_GALAR_FLAG = 'world.capture-closure.pick-galar';
const BEAT_FLAG = 'world.capture-closure.beat';

async function until(predicate: () => boolean): Promise<void> {
  for (let attempt = 0; attempt < 2000; attempt += 1) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  throw new Error('The expected capture state was not reached.');
}

interface CaptureHandlerFixture {
  readonly calls: { beat: number; quest: number };
  readonly beatHandlerId: string;
  readonly questHandlerId: string;
  readonly restore: () => void;
}

/**
 * Register two content-shaped handlers through the production declaration
 * registry for the duration of one test. The beat handler delivers the item
 * selected by an earlier choice flag; the quest handler delivers the shared
 * item only while the bag has none. Both ids, scopes, effect kinds, and flag
 * writes follow the real handler contract.
 */
function installCaptureHandlers(): CaptureHandlerFixture {
  const declarations = PRODUCTION_QUEST_HANDLER_REGISTRY as QuestHandlerDeclaration[];
  const implementations =
    PRODUCTION_QUEST_HANDLER_IMPLEMENTATIONS as Record<
      string,
      QuestHandlerImplementation
    >;
  const calls = { beat: 0, quest: 0 };
  const added: QuestHandlerDeclaration[] = [
    {
      id: BEAT_HANDLER_ID,
      scope: QUEST_ID,
      milestone: 'M3',
      allowedFlagWrites: [],
      allowedEffectKinds: ['grantItem'],
    },
    {
      id: QUEST_HANDLER_ID,
      scope: QUEST_ID,
      milestone: 'M3',
      allowedFlagWrites: [],
      allowedEffectKinds: ['grantItem'],
    },
  ];
  declarations.push(...added);
  implementations[BEAT_HANDLER_ID] = (invocation) => {
    calls.beat += 1;
    const chosen: Effect = invocation.snapshot.flags.includes(PICK_GALAR_FLAG)
      ? { grantItem: { itemId: 'leftovers', quantity: 1 } }
      : { grantItem: { itemId: 'potion', quantity: 1 } };
    return [chosen];
  };
  implementations[QUEST_HANDLER_ID] = (invocation) => {
    calls.quest += 1;
    const hasShared = invocation.snapshot.bag.items.some(
      (stack) => stack.itemId === 'master-ball' && stack.quantity > 0,
    );
    return hasShared
      ? []
      : [{ grantItem: { itemId: 'master-ball', quantity: 1 } }];
  };
  return {
    calls,
    beatHandlerId: BEAT_HANDLER_ID,
    questHandlerId: QUEST_HANDLER_ID,
    restore: () => {
      delete implementations[BEAT_HANDLER_ID];
      delete implementations[QUEST_HANDLER_ID];
      for (const declaration of added) {
        const index = declarations.indexOf(declaration);
        if (index >= 0) declarations.splice(index, 1);
      }
    },
  };
}

function captureQuest(
  fixture: CaptureHandlerFixture,
): Extract<Quest, { kind: 'legendary-mythical' }> {
  return {
    id: QUEST_ID,
    kind: 'legendary-mythical',
    speciesId: SPECIES_ID,
    title: 'The Capture Closure',
    journal: { lead: 'A unique species waits at the test site.' },
    leads: [
      {
        id: 'social-lead',
        kind: 'social',
        source: { interactionId: 'social-lead' },
      },
      {
        id: 'environmental-lead',
        kind: 'environmental',
        source: { interactionId: 'environmental-lead' },
      },
    ],
    handlerId: fixture.questHandlerId,
    beats: [
      {
        id: 'confrontation',
        title: 'The Capture Closure',
        goal: 'Acquire the unique species.',
        handlerId: fixture.beatHandlerId,
        objectives: [
          {
            id: 'unique-acquired',
            text: 'Acquire the unique species',
            doneWhen: {
              uniqueSlot: { speciesId: SPECIES_ID, state: 'acquired' },
            },
          },
        ],
        effects: [
          { acquireUnique: { speciesId: SPECIES_ID } },
          { grantItem: { itemId: 'potion', quantity: 2 } },
          { grantMoney: 100 },
          { recordDiscovery: 'capture-beat-note' },
          { grantFieldAbility: 'climb' },
          { discoverWaypoint: 'test-waypoint' },
          { setFlag: BEAT_FLAG },
        ],
      },
    ],
    rewards: [
      { grantItem: { itemId: 'potion', quantity: 1 } },
      { recordDiscovery: 'capture-reward-note' },
      { setCompletionMark: 'champion' },
    ],
    uniqueEncounter: {
      speciesId: SPECIES_ID,
      site: { lairId: 'test-lair' },
      level: 20,
      acquisition: 'capture',
    },
  };
}

function catalogFor(quest: Quest): QuestCatalog {
  return {
    contentVersion: 'sha256-test',
    quests: { [quest.id]: quest },
    discoveries: {},
    flags: [],
    flagGroups: {},
  };
}

function seedSnapshot(game: GameContent, quest: Quest): SaveSnapshot {
  const base = gameSnapshot({
    party: [
      gameInstance(game, {
        id: 'pokemon-1',
        speciesId: 'species-a',
        level: 50,
      }),
    ],
    bag: {
      items: [{ itemId: 'master-ball', quantity: 1 }],
      keyItems: [],
      tms: [],
    },
    quests: {
      [quest.id]: {
        status: 'active',
        beatId: quest.beats[quest.beats.length - 1]!.id,
      },
    },
    flags: [PICK_GALAR_FLAG],
  });
  return replaceSaveBody(base, {
    location: {
      zoneId: 'hearthplain',
      subAreaId: 'starter-town',
      anchorId: 'town-start',
    },
  });
}

function bagQuantity(snapshot: SaveSnapshot, itemId: string): number {
  return snapshot.bag.items
    .filter((stack) => stack.itemId === itemId)
    .reduce((total, stack) => total + stack.quantity, 0);
}

async function openCaptureJourney(
  game: GameContent,
  quest: Quest,
  seed: SaveSnapshot,
) {
  const memory = createMemorySaveService({
    validate: (candidate) => validateSaveSnapshot(candidate, game.save),
  });
  memory.stored.set('slot-1', [{ id: 'seed', snapshot: seed }]);
  const baseMap = testTownMap();
  const map = {
    ...baseMap,
    spawns: [
      ...baseMap.spawns,
      {
        id: 'closure-unique-node',
        role: 'unique' as const,
        anchorId: 'closure-unique-node',
        referenceId: SPECIES_ID,
        tileX: 2,
        tileY: 3,
        facing: 'down' as const,
      },
    ],
  };
  const world = testWorld({ maps: [map, testLabMap()] });
  const battleContent = buildGameBattleContent(undefined, game);
  let counter = 0;
  const controller = createAppController({
    save: memory.service,
    catalog: testStarterCatalog(),
    facts: game.save,
    clock: { now: () => new Date(FIXED_NOW) },
    random: zeroRandom(),
    ids: { next: (prefix) => `${prefix}-${++counter}` },
    world: world.catalog,
    quests: catalogFor(quest),
    game,
    battleContent: async () => battleContent,
  });
  await controller.ready;
  controller.dispatch({ type: 'title.openSaveList' });
  controller.dispatch({ type: 'slot.continue', slotId: 'slot-1' });
  await until(() => {
    const state = controller.store.getState();
    return state.phase === 'overworld' && state.world !== null && !state.busy;
  });
  return { controller, memory };
}

async function enterUniqueBattle(controller: Awaited<
  ReturnType<typeof openCaptureJourney>
>['controller']): Promise<void> {
  controller.dispatch({ type: 'world.step', direction: 'down' });
  await until(() => {
    const state = controller.store.getState();
    return state.battle !== null && !state.busy;
  });
}

async function retreatUnique(controller: Awaited<
  ReturnType<typeof openCaptureJourney>
>['controller']): Promise<void> {
  for (let attempt = 0; attempt < 12; attempt += 1) {
    await until(() => !controller.store.getState().busy);
    const battle = controller.store.getState().battle;
    if (battle === null || battle.finished) break;
    if (battle.state.phase !== 'active') break;
    controller.dispatch({ type: 'battle.run' });
    await until(() => !controller.store.getState().busy);
  }
  await until(() => {
    const state = controller.store.getState();
    return state.battle?.finished === true && !state.busy;
  });
}

async function captureUnique(controller: Awaited<
  ReturnType<typeof openCaptureJourney>
>['controller']): Promise<void> {
  controller.dispatch({ type: 'battle.throwBall', ballId: 'master-ball' });
  await until(() => {
    const state = controller.store.getState();
    return state.battle?.finished === true && !state.busy;
  });
}

function expectCaptureEffects(
  snapshot: SaveSnapshot,
  seed: SaveSnapshot,
): void {
  expect(snapshot.quests[QUEST_ID]).toEqual({
    status: 'complete',
    beatId: 'confrontation',
  });
  expect(
    snapshot.uniqueSlots.find((slot) => slot.speciesId === SPECIES_ID),
  ).toMatchObject({ state: 'acquired' });
  expect(snapshot.player.money).toBe(seed.player.money + 100);
  expect(bagQuantity(snapshot, 'potion')).toBe(3);
  expect(bagQuantity(snapshot, 'leftovers')).toBe(1);
  expect(bagQuantity(snapshot, 'master-ball')).toBe(1);
  expect(snapshot.flags).toEqual(
    expect.arrayContaining([
      BEAT_FLAG,
      'discovery.capture-beat-note',
      'discovery.capture-reward-note',
    ]),
  );
  expect(snapshot.world.fieldAbilities).toContain('climb');
  expect(snapshot.world.discoveredWaypoints).toContain('test-waypoint');
  expect(snapshot.completion.marks).toContain('champion');
}

describe('unique capture closure', () => {
  it('applies final-beat effects, rewards, and both handlers atomically on capture', async () => {
    const game = testGameContent({}, { natureIds: Object.keys(REAL_NATURES) });
    const handlers = installCaptureHandlers();
    try {
      const quest = captureQuest(handlers);
      const seed = seedSnapshot(game, quest);
      const { controller, memory } = await openCaptureJourney(
        game,
        quest,
        seed,
      );
      const stateBefore = controller.store.getState();
      expect(
        stateBefore.world?.spawns.uniqueSpawns?.map((spawn) => spawn.spawnId),
      ).toContain('closure-unique-node');

      await enterUniqueBattle(controller);
      await captureUnique(controller);

      const state = controller.store.getState();
      expect(state.battle?.state.outcome).toMatchObject({ kind: 'captured' });
      expect(state.world?.spawns.uniqueSpawns ?? []).toEqual([]);
      expect(state.save).not.toBeNull();
      expectCaptureEffects(state.save!, seed);
      expect(handlers.calls).toEqual({ beat: 1, quest: 1 });

      // The unique slot, quest close, flags, completion mark, items, money,
      // discoveries, and handler effects are all in one battle-end write.
      const stored = memory.stored.get('slot-1')?.[0]?.snapshot;
      expect(memory.stored.get('slot-1')).toHaveLength(2);
      expect(stored).toEqual(state.save);
      expect(stored && validateSaveSnapshot(stored, game.save)).toEqual([]);
      controller.dispose();
    } finally {
      handlers.restore();
    }
  });

  it('applies nothing on retreat and exactly once on the retried capture', async () => {
    const game = testGameContent({}, { natureIds: Object.keys(REAL_NATURES) });
    const handlers = installCaptureHandlers();
    try {
      const quest = captureQuest(handlers);
      const seed = seedSnapshot(game, quest);
      const { controller } = await openCaptureJourney(game, quest, seed);

      await enterUniqueBattle(controller);
      await retreatUnique(controller);
      let state = controller.store.getState();
      expect(state.battle?.state.outcome).toMatchObject({
        kind: 'fled',
        uniqueRetreat: true,
      });
      expect(handlers.calls).toEqual({ beat: 0, quest: 0 });
      expect(state.save?.quests[QUEST_ID]).toEqual({
        status: 'active',
        beatId: 'confrontation',
      });
      expect(
        state.save?.uniqueSlots.find((slot) => slot.speciesId === SPECIES_ID)
          ?.state,
      ).toBe('unacquired');
      expect(state.save?.player.money).toBe(seed.player.money);
      expect(bagQuantity(state.save!, 'potion')).toBe(0);
      expect(bagQuantity(state.save!, 'leftovers')).toBe(0);
      expect(bagQuantity(state.save!, 'master-ball')).toBe(1);
      expect(state.save?.flags ?? []).not.toContain(BEAT_FLAG);
      expect(state.save?.completion.marks).not.toContain('champion');
      expect(
        state.world?.spawns.uniqueSpawns?.map((spawn) => spawn.spawnId),
      ).toContain('closure-unique-node');

      controller.dispatch({ type: 'battle.end' });
      await until(() => controller.store.getState().battle === null);
      await enterUniqueBattle(controller);
      await captureUnique(controller);
      state = controller.store.getState();
      expect(state.battle?.state.outcome).toMatchObject({ kind: 'captured' });
      expectCaptureEffects(state.save!, seed);
      expect(handlers.calls).toEqual({ beat: 1, quest: 1 });
      controller.dispose();
    } finally {
      handlers.restore();
    }
  });
});
