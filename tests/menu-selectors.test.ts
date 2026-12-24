import { describe, expect, it } from 'vitest';
import {
  createInitialAppState,
  selectBagView,
  selectPauseAvailability,
  selectPauseEntries,
  selectSaveAvailability,
  selectSaveScreen,
  selectStorageView,
  type AppState,
  type MenuCatalog,
} from '@pokeworld/application';
import type { SaveSnapshotV1 } from '@pokeworld/core';
import {
  gameInstance,
  gameSnapshot,
  testGameContent,
  testGameSaveFacts,
} from './support/game-content';
import { testMenuCatalog, menuTestItemIds } from './support/menu-catalog';
import { TOWN_START, testTownMap } from './support/world-fixtures';

const facts = testGameSaveFacts({ itemIds: menuTestItemIds() });
const game = testGameContent({}, { itemIds: facts.itemIds });
const menu: MenuCatalog = testMenuCatalog();

function snapshot(overrides: Parameters<typeof gameSnapshot>[0] = {}): SaveSnapshotV1 {
  return gameSnapshot({
    ...overrides,
    bag: overrides.bag ?? {
      items: [
        { itemId: 'potion', quantity: 2 },
        { itemId: 'x-attack', quantity: 1 },
        { itemId: 'poke-ball', quantity: 1 },
        { itemId: 'leftovers', quantity: 1 },
      ],
      keyItems: [{ itemId: 'pokedex', quantity: 1 }],
      tms: [{ itemId: 'tm-test', quantity: 1 }],
    },
  });
}

function overworldState(
  overrides: Partial<AppState> = {},
  save: SaveSnapshotV1 = snapshot(),
): AppState {
  const base = createInitialAppState();
  return {
    ...base,
    slotsLoaded: true,
    phase: 'overworld',
    screen: 'overworld',
    activeSlotId: 'slot-1',
    save,
    world: {
      mapId: 'test-town',
      map: testTownMap(),
      zoneId: 'hearthplain',
      subAreaId: 'starter-town',
      anchorId: 'town-start',
      player: TOWN_START,
      transitioning: false,
      spawns: {
        mapId: 'test-town',
        timePhase: 'day',
        weather: 'clear',
        spawns: [],
        defeatedSpawnIds: [],
      },
      fastTravelDisabledReason: null,
    },
    ...overrides,
  };
}

describe('pause and save availability', () => {
  it('allows the pause hub in the overworld and blocks battle/cutscene/scripted beats', () => {
    expect(selectPauseAvailability(overworldState())).toEqual({
      available: true,
      reason: null,
    });
    for (const blocker of ['battle', 'cutscene', 'scripted'] as const) {
      const state = overworldState({ blockers: [blocker] });
      expect(selectPauseAvailability(state)).toEqual({
        available: false,
        reason: blocker,
      });
      expect(selectSaveAvailability(state)).toEqual({
        available: false,
        reason: blocker,
      });
    }
  });

  it('enables Map and Message Log while Journal waits for its seam', () => {
    const state = overworldState();
    const entries = selectPauseEntries(state);
    expect(entries.find((entry) => entry.id === 'map')).toEqual({
      id: 'map',
      available: true,
      reason: null,
    });
    const journal = entries.find((candidate) => candidate.id === 'journal')!;
    expect(journal.available).toBe(false);
    expect(journal.reason).toBe('feature-unavailable');
    expect(entries.find((entry) => entry.id === 'message-log')).toEqual({
      id: 'message-log',
      available: true,
      reason: null,
    });
    expect(entries.find((entry) => entry.id === 'party')?.available).toBe(true);
    expect(entries.find((entry) => entry.id === 'save')?.available).toBe(true);

    const flipped = selectPauseEntries(
      overworldState({
        menuFeatures: { map: true, journal: true, messageLog: true },
      }),
    );
    for (const id of ['map', 'journal', 'message-log'] as const) {
      expect(flipped.find((candidate) => candidate.id === id)?.available).toBe(true);
    }
  });

  it('treats an active dialogue beat as a scripted blocker for pause and save', () => {
    const state = overworldState({
      dialogue: {
        scriptId: 'talk-script',
        variantIndex: 0,
        variantId: null,
        cursor: {
          variantIndex: 0,
          statements: [{ kind: 'line', speakerId: 'archivist', text: 'Hello.' }],
          index: 0,
        },
        castNames: { archivist: 'The Archivist' },
        handoffLocation: null,
      },
    });
    expect(selectPauseAvailability(state)).toEqual({
      available: false,
      reason: 'scripted',
    });
    expect(selectSaveAvailability(state)).toEqual({
      available: false,
      reason: 'scripted',
    });
  });

  it('refuses save while a pending non-save write exists and exposes retry state', () => {
    const pending = {
      slotId: 'slot-1' as const,
      snapshot: snapshot(),
      replace: false,
      purpose: 'save' as const,
    };
    const state = overworldState({ pendingWrite: pending });
    expect(selectSaveAvailability(state)).toEqual({
      available: true,
      reason: null,
    });
    expect(selectSaveScreen(state).canRetry).toBe(true);
    const createPending = { ...pending, purpose: 'create' as const };
    expect(selectSaveAvailability(overworldState({ pendingWrite: createPending }))).toEqual({
      available: false,
      reason: 'pending-write',
    });
  });
});

describe('Bag view model', () => {
  it('splits the items pocket into content-driven medicine, balls, and items and hides TMs', () => {
    const view = selectBagView(overworldState(), menu)!;
    expect(view.tmsHidden).toBe(true);
    expect(view.categories.map((category) => category.id)).toEqual([
      'medicine',
      'balls',
      'items',
      'key-items',
    ]);
    const categoryOf = (itemId: string) =>
      view.categories.find((category) =>
        category.items.some((item) => item.itemId === itemId),
      )!.id;
    expect(categoryOf('potion')).toBe('medicine');
    expect(categoryOf('poke-ball')).toBe('balls');
    expect(categoryOf('x-attack')).toBe('items');
    expect(categoryOf('leftovers')).toBe('items');
    expect(categoryOf('pokedex')).toBe('key-items');
    const key = view.categories
      .flatMap((category) => category.items)
      .find((item) => item.itemId === 'pokedex')!;
    expect(key.canUse).toBe(false);
    expect(key.canGive).toBe(false);
    expect(key.canToss).toBe(false);
    expect(key.tossReason).toBe('key-item');
    const attack = view.categories
      .flatMap((category) => category.items)
      .find((item) => item.itemId === 'x-attack')!;
    expect(attack.canUse).toBe(false);
    expect(attack.useReason).toBe('no-field-use');
    expect(attack.canToss).toBe(true);
  });
});

describe('Storage view model', () => {
  it('reports a full party so withdraw can be disabled with a reason', () => {
    const party = ['mon-1', 'mon-2', 'mon-3', 'mon-4', 'mon-5', 'mon-6'].map((id) =>
      gameInstance(game, { id }),
    );
    const full = overworldState(
      {},
      snapshot({
        party,
        boxes: [[gameInstance(game, { id: 'boxed-1' })]],
      }),
    );
    const view = selectStorageView(full, game, menu)!;
    expect(view.partyFull).toBe(true);
    expect(view.boxes).toHaveLength(1);
    expect(view.boxes[0]!.instances[0]!.instanceId).toBe('boxed-1');
    expect(view.boxes[0]!.instances[0]!.name).toBe('Species A');
  });
});
