import { describe, expect, it } from 'vitest';
import {
  selectMapScreenView,
  createAppController,
  type AppController,
} from '@pokeworld/application';
import {
  SAVE_AUTOSAVE_TRIGGERS,
  SAVE_PIN_LIMIT,
  replaceSaveBody,
  setSaveLocation,
  validateSaveSnapshot,
  type SaveContentFacts,
} from '@pokeworld/core';
import { testSaveFacts, testStarterCatalog, zeroRandom } from './support/save-facts';
import {
  createMemorySaveService,
  type MemorySaveServiceHandle,
} from './support/memory-save-service';
import { testCommittedSnapshot } from './support/snapshots';
import { testWorld, type TestWorld } from './support/world-fixtures';

const FIXED_NOW = '2026-01-02T03:04:05.000Z';
const DISCOVERED_PIN = 'hearthmark';
const OTHER_DISCOVERED = 'archive';
const HIDDEN_PIN = 'hidden-site';

async function until(predicate: () => boolean): Promise<void> {
  for (let attempt = 0; attempt < 400; attempt += 1) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  throw new Error('The expected pin state was not reached.');
}

interface PinHarness {
  readonly controller: AppController;
  readonly memory: MemorySaveServiceHandle;
  readonly world: TestWorld;
  readonly facts: SaveContentFacts;
}

async function createPinHarness(): Promise<PinHarness> {
  const world = testWorld();
  const facts = testSaveFacts({
    mapSiteIds: [DISCOVERED_PIN, OTHER_DISCOVERED, HIDDEN_PIN],
  });
  const catalog = testStarterCatalog();
  const memory = createMemorySaveService({
    validate: (snapshot) => validateSaveSnapshot(snapshot, facts),
  });
  const located = setSaveLocation(testCommittedSnapshot(), {
    zoneId: 'hearthplain',
    subAreaId: 'starter-town',
    anchorId: 'town-start',
  });
  const snapshot = replaceSaveBody(located, {
    world: {
      ...located.world,
      discoveredPois: [DISCOVERED_PIN, OTHER_DISCOVERED],
    },
  });
  await memory.service.writeSnapshot('slot-1', snapshot);
  let counter = 0;
  const controller = createAppController({
    save: memory.service,
    catalog,
    facts,
    clock: { now: () => new Date(FIXED_NOW) },
    random: zeroRandom(),
    ids: { next: (prefix) => `${prefix}-${++counter}` },
    world: world.catalog,
  });
  await controller.ready;
  controller.dispatch({ type: 'slot.continue', slotId: 'slot-1' });
  await until(() => {
    const state = controller.store.getState();
    return (
      state.phase === 'overworld' &&
      state.world !== null &&
      !state.busy
    );
  });
  controller.dispatch({ type: 'menu.open' });
  controller.dispatch({ type: 'menu.openScreen', screen: 'map' });
  return { controller, memory, world, facts };
}

function storedPins(memory: MemorySaveServiceHandle): readonly string[] {
  return memory.stored.get('slot-1')?.[0]?.snapshot.pins ?? [];
}

describe('Map pin commands', () => {
  it('places and removes pins only on discovered locations while the map is open', async () => {
    const { controller, memory } = await createPinHarness();
    const beforeWrites = memory.stored.get('slot-1')?.length ?? 0;

    controller.dispatch({ type: 'map.placePin', locationId: DISCOVERED_PIN });
    let state = controller.store.getState();
    expect(state.save?.pins).toEqual([DISCOVERED_PIN]);
    expect(state.error).toBeNull();
    // A pin edit is in-memory only; no new autosave trigger or write happens.
    expect(memory.stored.get('slot-1')).toHaveLength(beforeWrites);
    expect(SAVE_AUTOSAVE_TRIGGERS).toEqual([
      'zone-transition',
      'battle-end',
      'healing-rest',
      'unique-acquisition',
      'evolution',
      'key-item-pickup',
      'quest-beat',
      'gym-league-milestone',
      'tab-hidden',
    ]);

    controller.dispatch({ type: 'map.placePin', locationId: DISCOVERED_PIN });
    expect(controller.store.getState().save?.pins).toEqual([DISCOVERED_PIN]);
    controller.dispatch({
      type: 'map.placePin',
      locationId: HIDDEN_PIN,
    });
    state = controller.store.getState();
    expect(state.save?.pins).toEqual([DISCOVERED_PIN]);
    expect(state.error).toEqual({ code: 'error.pin-unavailable' });

    controller.dispatch({
      type: 'map.placePin',
      locationId: 'not-a-location',
    });
    expect(controller.store.getState().save?.pins).toEqual([DISCOVERED_PIN]);

    controller.dispatch({ type: 'map.removePin', locationId: DISCOVERED_PIN });
    expect(controller.store.getState().save?.pins).toEqual([]);
    expect(controller.store.getState().error).toBeNull();
  });

  it('refuses pin edits outside the map and while a safe-state blocker is set', async () => {
    const { controller } = await createPinHarness();
    controller.dispatch({ type: 'menu.back' });
    expect(controller.store.getState().screen).toBe('pause');

    controller.dispatch({ type: 'map.placePin', locationId: DISCOVERED_PIN });
    expect(controller.store.getState().save?.pins).toEqual([]);

    controller.dispatch({ type: 'menu.openScreen', screen: 'map' });
    controller.dispatch({
      type: 'internal.menuBlockers',
      blockers: ['battle'],
    });
    controller.dispatch({ type: 'map.placePin', locationId: DISCOVERED_PIN });
    expect(controller.store.getState().save?.pins).toEqual([]);
    controller.dispatch({ type: 'internal.menuBlockers', blockers: [] });

    controller.dispatch({ type: 'map.placePin', locationId: DISCOVERED_PIN });
    expect(controller.store.getState().save?.pins).toEqual([DISCOVERED_PIN]);
  });

  it('exposes resolved pin targets and placed pins to the Map view', async () => {
    const { controller, world, facts } = await createPinHarness();
    controller.dispatch({ type: 'map.placePin', locationId: DISCOVERED_PIN });
    const state = controller.store.getState();
    const view = selectMapScreenView(state, world.catalog);
    expect(view).not.toBeNull();
    if (view === null) return;
    expect(view.pinLimit).toBe(SAVE_PIN_LIMIT);
    expect(view.pins.map((pin) => pin.id)).toEqual([DISCOVERED_PIN]);
    expect(
      view.pinLocations.find((location) => location.id === DISCOVERED_PIN),
    ).toMatchObject({
      id: DISCOVERED_PIN,
      label: 'The Hearthmark',
      zoneId: 'hearthplain',
      zoneName: 'Hearthplain',
      subAreaId: 'starter-town',
      subAreaName: 'Test Town',
      category: 'poi',
      pinned: true,
    });
    expect(
      view.pinLocations.find((location) => location.id === OTHER_DISCOVERED),
    ).toMatchObject({ pinned: false });
    expect(
      view.pinLocations.some((location) => location.id === HIDDEN_PIN),
    ).toBe(false);
    expect(
      view.healingPoints.length + view.pois.length,
    ).toBeGreaterThan(0);
    expect(validateSaveSnapshot(state.save, facts)).toEqual([]);
  });
});

describe('pin persistence through accepted save paths', () => {
  it('persists through manual save, every accepted autosave trigger, and tab-hidden', async () => {
    const { controller, memory } = await createPinHarness();
    controller.dispatch({ type: 'map.placePin', locationId: DISCOVERED_PIN });
    const writesAfterPin = memory.stored.get('slot-1')?.length ?? 0;
    expect(writesAfterPin).toBe(1);

    controller.dispatch({ type: 'save.now' });
    await until(
      () =>
        !controller.store.getState().busy &&
        controller.store.getState().saveStatus === 'saved',
    );
    expect(storedPins(memory)).toEqual([DISCOVERED_PIN]);
    expect(controller.store.getState().save?.pins).toEqual([
      DISCOVERED_PIN,
    ]);

    for (const trigger of SAVE_AUTOSAVE_TRIGGERS) {
      const result = await controller.commitAutosave(trigger);
      expect(result.ok, trigger).toBe(true);
      expect(storedPins(memory), trigger).toEqual([DISCOVERED_PIN]);
    }

    const activeBeforeHidden = memory.stored.get('slot-1')?.[0]?.id;
    controller.triggerAutosave('tab-hidden');
    await controller.flushAutosave();
    expect(memory.stored.get('slot-1')?.[0]?.id).not.toBe(activeBeforeHidden);
    expect(storedPins(memory)).toEqual([DISCOVERED_PIN]);
  });
});
