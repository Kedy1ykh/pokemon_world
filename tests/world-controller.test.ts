import { describe, expect, it } from 'vitest';
import {
  createAppController,
  selectBikeDashUnlocked,
  selectFieldMusicId,
  selectWorldPresentation,
  type AppController,
  type AppState,
  type WorldCatalog,
} from '@pokeworld/application';
import { validateSaveSnapshot } from '@pokeworld/core';
import {
  testSaveFacts,
  testStarterCatalog,
  zeroRandom,
} from './support/save-facts';
import {
  createMemorySaveService,
  type MemorySaveServiceHandle,
} from './support/memory-save-service';
import { testWorld } from './support/world-fixtures';

const FIXED_NOW = '2026-01-02T03:04:05.000Z';

async function until(predicate: () => boolean): Promise<void> {
  for (let attempt = 0; attempt < 400; attempt += 1) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  throw new Error('The expected world state was not reached.');
}

interface Harness {
  readonly controller: AppController;
  readonly memory: MemorySaveServiceHandle;
  readonly world: ReturnType<typeof testWorld>;
  readonly makeController: () => AppController;
}

function createHarness(
  existing?: MemorySaveServiceHandle,
  world?: WorldCatalog,
): Harness {
  const facts = testSaveFacts();
  const catalog = testStarterCatalog();
  const memory =
    existing ??
    createMemorySaveService({
      validate: (snapshot) => validateSaveSnapshot(snapshot, facts),
    });
  const worldHandle = testWorld();
  let counter = 0;
  const makeController = (): AppController =>
    createAppController({
      save: memory.service,
      catalog,
      facts,
      clock: { now: () => new Date(FIXED_NOW) },
      random: zeroRandom(),
      ids: { next: (prefix) => `${prefix}-${++counter}` },
      world: world ?? worldHandle.catalog,
    });
  return {
    controller: makeController(),
    memory,
    world: worldHandle,
    makeController,
  };
}

async function startNewGame(controller: AppController): Promise<void> {
  controller.dispatch({ type: 'title.openSaveList' });
  controller.dispatch({ type: 'newGame.request', slotId: 'slot-1' });
  controller.dispatch({ type: 'newGame.submitName', name: 'Player' });
  await until(
    () =>
      controller.store.getState().phase === 'starter-pending' &&
      controller.store.getState().screen === 'starter-select',
  );
  await until(() => controller.store.getState().slots[0]?.state === 'available');
}

async function commitStarter(controller: AppController): Promise<void> {
  const candidates =
    controller.store.getState().save?.starterRoll.candidates ?? [];
  const chosen = candidates[0];
  if (chosen === undefined) throw new Error('No starter candidate.');
  controller.dispatch({
    type: 'starter.confirm',
    speciesId: chosen.speciesId,
    nickname: '',
  });
  await until(
    () =>
      controller.store.getState().phase === 'handoff' &&
      controller.store.getState().saveStatus === 'saved',
  );
}

async function enterWorld(controller: AppController): Promise<void> {
  controller.dispatch({ type: 'intro.begin' });
  controller.dispatch({ type: 'world.enter' });
  await until(
    () =>
      controller.store.getState().phase === 'overworld' &&
      controller.store.getState().world !== null &&
      controller.store.getState().saveStatus === 'saved' &&
      !controller.store.getState().busy,
  );
}

async function step(
  controller: AppController,
  direction: 'up' | 'down' | 'left' | 'right',
): Promise<void> {
  controller.dispatch({ type: 'world.step', direction });
  await until(() => !controller.store.getState().busy);
}

describe('overworld application flow', () => {
  it('leaves the handoff for the start anchor and persists the first location', async () => {
    const h = createHarness();
    await h.controller.ready;
    await startNewGame(h.controller);
    await commitStarter(h.controller);
    const before = h.controller.store.getState();
    expect(before.save?.location).toBeNull();
    expect(before.save?.chosenStarter).not.toBeNull();

    await enterWorld(h.controller);
    const state = h.controller.store.getState();
    expect(state.phase).toBe('overworld');
    expect(state.screen).toBe('overworld');
    expect(state.world?.mapId).toBe('test-town');
    expect(state.world?.player).toEqual({ tileX: 2, tileY: 2, facing: 'down' });
    expect(state.save?.location).toEqual({
      zoneId: 'hearthplain',
      subAreaId: 'starter-town',
      anchorId: 'town-start',
    });
    // The start map chunk is loaded exactly once through the catalog.
    expect(h.world.loadedMapIds).toEqual(['test-town']);

    const stored = h.memory.stored.get('slot-1')?.[0]?.snapshot;
    expect(stored?.location).toEqual(state.save?.location);
    expect(validateSaveSnapshot(stored, testSaveFacts())).toEqual([]);
    // Starter-pending write, starter commit, and the handoff-entry location write.
    expect(h.memory.stored.get('slot-1')).toHaveLength(3);
  });

  it('walks tile by tile, collides, faces, and interacts through pure handlers', async () => {
    const h = createHarness();
    await h.controller.ready;
    await startNewGame(h.controller);
    await commitStarter(h.controller);
    await enterWorld(h.controller);

    await step(h.controller, 'right');
    let state = h.controller.store.getState();
    expect(state.world?.player).toEqual({
      tileX: 2,
      tileY: 2,
      facing: 'right',
    });
    expect(state.save?.location?.anchorId).toBe('town-start');

    await step(h.controller, 'up');
    state = h.controller.store.getState();
    expect(state.world?.player).toMatchObject({ tileX: 2, tileY: 2, facing: 'up' });
    expect(state.save?.location?.anchorId).toBe('town-start');

    h.controller.dispatch({ type: 'world.interact' });
    state = h.controller.store.getState();
    expect(state.interaction).toEqual({
      objectId: 'townsfolk',
      kind: 'npc',
      label: 'Townsfolk',
    });

    await step(h.controller, 'down');
    state = h.controller.store.getState();
    expect(state.world?.player).toEqual({
      tileX: 2,
      tileY: 3,
      facing: 'down',
    });
    expect(state.interaction).toBeNull();
    expect(state.save?.location).toEqual({
      zoneId: 'hearthplain',
      subAreaId: 'starter-town',
      anchorId: 'at-2-3',
    });
    expect(validateSaveSnapshot(state.save, testSaveFacts())).toEqual([]);
  });

  it('saves the walked position and reloads on the same tile', async () => {
    const h = createHarness();
    await h.controller.ready;
    await startNewGame(h.controller);
    await commitStarter(h.controller);
    await enterWorld(h.controller);
    await step(h.controller, 'down');

    h.controller.dispatch({ type: 'save.now' });
    await until(
      () =>
        h.controller.store.getState().saveStatus === 'saved' &&
        !h.controller.store.getState().busy,
    );
    const saved = h.memory.stored.get('slot-1')?.[0]?.snapshot;
    expect(saved?.location?.anchorId).toBe('at-2-3');
    h.controller.dispose();

    const reloaded = createHarness(h.memory);
    await reloaded.controller.ready;
    reloaded.controller.dispatch({ type: 'slot.continue', slotId: 'slot-1' });
    await until(
      () =>
        reloaded.controller.store.getState().phase === 'overworld' &&
        reloaded.controller.store.getState().world !== null &&
        !reloaded.controller.store.getState().busy,
    );
    const state = reloaded.controller.store.getState();
    expect(state.world?.mapId).toBe('test-town');
    expect(state.world?.player).toEqual({
      tileX: 2,
      tileY: 3,
      facing: 'down',
    });
    expect(state.save?.location?.anchorId).toBe('at-2-3');
  });

  it('commits map transitions, autosaves zone-transition, and returns', async () => {
    const h = createHarness();
    await h.controller.ready;
    await startNewGame(h.controller);
    await commitStarter(h.controller);
    await enterWorld(h.controller);
    await step(h.controller, 'down'); // (2,3)
    await step(h.controller, 'right'); // (3,3)
    await step(h.controller, 'right'); // (4,3)
    await step(h.controller, 'right'); // (5,3)
    await step(h.controller, 'right'); // (6,3)
    await step(h.controller, 'up'); // (6,2) enter transition

    await until(
      () =>
        h.controller.store.getState().world?.mapId === 'test-lab' &&
        !h.controller.store.getState().world?.transitioning &&
        !h.controller.store.getState().busy,
    );
    let state = h.controller.store.getState();
    expect(state.save?.location).toEqual({
      zoneId: 'hearthplain',
      subAreaId: 'starter-archive',
      anchorId: 'lab-entry',
    });
    expect(state.world?.player).toEqual({
      tileX: 2,
      tileY: 2,
      facing: 'up',
    });
    expect(state.world?.mapId).toBe('test-lab');
    expect(h.world.loadedMapIds).toEqual(['test-town', 'test-lab']);

    await h.controller.flushAutosave();
    await until(
      () => h.controller.store.getState().saveStatus === 'saved',
    );
    const autosaved = h.memory.stored.get('slot-1')?.[0]?.snapshot;
    expect(autosaved?.location).toEqual(state.save?.location);
    expect(validateSaveSnapshot(autosaved, testSaveFacts())).toEqual([]);

    // The lab exit returns to the town's authored return anchor.
    await step(h.controller, 'down');
    await until(
      () =>
        h.controller.store.getState().world?.mapId === 'test-town' &&
        !h.controller.store.getState().world?.transitioning &&
        !h.controller.store.getState().busy,
    );
    state = h.controller.store.getState();
    expect(state.save?.location).toEqual({
      zoneId: 'hearthplain',
      subAreaId: 'starter-town',
      anchorId: 'town-from-lab',
    });
    expect(state.world?.player).toEqual({
      tileX: 5,
      tileY: 2,
      facing: 'down',
    });
  });

  it('derives zone presentation, weather, and the interact prompt', async () => {
    const h = createHarness();
    await h.controller.ready;
    await startNewGame(h.controller);
    await commitStarter(h.controller);
    await enterWorld(h.controller);
    let presentation = selectWorldPresentation(
      h.controller.store.getState(),
      h.world.catalog,
    );
    expect(presentation).toMatchObject({
      mapName: 'Test Town',
      zoneName: 'Hearthplain',
      timePhase: 'day',
      weather: 'clear',
      prompt: null,
    });
    h.controller.dispatch({ type: 'world.step', direction: 'up' });
    presentation = selectWorldPresentation(
      h.controller.store.getState(),
      h.world.catalog,
    );
    expect(presentation?.prompt).toBe('Townsfolk');
    h.controller.dispatch({ type: 'world.interact' });
    expect(
      selectWorldPresentation(h.controller.store.getState(), h.world.catalog)
        ?.prompt,
    ).toBe('Townsfolk');
  });

  it('reads field music from the zone and keeps the bike/dash check in rules', async () => {
    const h = createHarness();
    await h.controller.ready;
    await startNewGame(h.controller);
    await commitStarter(h.controller);
    await enterWorld(h.controller);
    const state = h.controller.store.getState();
    if (state.save === null) throw new Error('The world save is missing.');
    expect(selectFieldMusicId(state, h.world.catalog)).toBe(
      'music:field-hearthplain',
    );
    expect(selectBikeDashUnlocked(state)).toBe(false);
    const unlocked: AppState = {
      ...state,
      save: {
        ...state.save,
        world: { ...state.save.world, fieldAbilities: ['bike-dash'] },
      },
    };
    expect(selectBikeDashUnlocked(unlocked)).toBe(true);
  });
});
