import { describe, expect, it } from 'vitest';
import {
  createInitialAppState,
  selectBagView,
  selectPauseAvailability,
  selectPauseEntries,
  selectPartyView,
  selectSaveAvailability,
  selectSaveScreen,
  selectStorageView,
  type AppState,
  type MenuCatalog,
} from '@pokeworld/application';
import type { SaveSnapshot } from '@pokeworld/core';
import {
  extendGameContent,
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

function snapshot(overrides: Parameters<typeof gameSnapshot>[0] = {}): SaveSnapshot {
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
  save: SaveSnapshot = snapshot(),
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

  it('enables Map, Journal, and Message Log in the pause hub', () => {
    const state = overworldState();
    const entries = selectPauseEntries(state);
    for (const id of ['map', 'journal', 'message-log'] as const) {
      expect(entries.find((entry) => entry.id === id)).toEqual({
        id,
        available: true,
        reason: null,
      });
    }
    expect(entries.find((entry) => entry.id === 'party')?.available).toBe(true);
    expect(entries.find((entry) => entry.id === 'save')?.available).toBe(true);

    const disabled = selectPauseEntries(
      overworldState({
        menuFeatures: { map: true, journal: false, messageLog: true },
      }),
    );
    expect(disabled.find((candidate) => candidate.id === 'journal')).toEqual({
      id: 'journal',
      available: false,
      reason: 'feature-unavailable',
    });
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
  it('splits the Bag into content-driven medicine, balls, items, TMs, berries, and key items', () => {
    const view = selectBagView(overworldState(), menu)!;
    expect(view.categories.map((category) => category.id)).toEqual([
      'medicine',
      'balls',
      'items',
      'tms',
      'berries',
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
    expect(categoryOf('tm-test')).toBe('tms');

    const withBerry = selectBagView(
      overworldState(
        {},
        snapshot({
          bag: {
            items: [{ itemId: 'sitrus-berry', quantity: 2 }],
            keyItems: [],
            tms: [],
          },
        }),
      ),
      menu,
    )!;
    const berries = withBerry.categories.find(
      (category) => category.id === 'berries',
    )!;
    expect(berries.items.map((berry) => berry.itemId)).toEqual([
      'sitrus-berry',
    ]);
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

  it('routes evolution items to the items pocket as usable and keeps Everstone inert', () => {
    const view = selectBagView(
      overworldState(
        {},
        snapshot({
          bag: {
            items: [
              { itemId: 'fire-stone', quantity: 1 },
              { itemId: 'everstone', quantity: 1 },
            ],
            keyItems: [],
            tms: [],
          },
        }),
      ),
      menu,
    )!;
    const items = view.categories.find((category) => category.id === 'items')!;
    const fire = items.items.find((item) => item.itemId === 'fire-stone')!;
    expect(fire.canUse).toBe(true);
    expect(fire.useReason).toBeNull();
    expect(fire.canGive).toBe(false);
    const everstone = items.items.find((item) => item.itemId === 'everstone')!;
    expect(everstone.canUse).toBe(false);
    expect(everstone.useReason).toBe('no-field-use');
  });
});

describe('Party view model', () => {
  it('shows the recoil-damage counter only for species with a recoil evolution condition', () => {
    const recoilGame = extendGameContent(game, {
      evolutionOutcomes: [
        ...game.progression.evolutionOutcomes,
        {
          id: 'test-recoil-evolution',
          sourceFormKey: 'species-b',
          targetFormKey: 'species-d',
          method: 'level-up',
          conditions: [{ kind: 'recoil-damage', minimum: 49 }],
          cancellable: true,
          designText: 'take 49 recoil damage',
        },
      ],
    });
    const recoil = gameInstance(game, {
      id: 'recoil',
      speciesId: 'species-b',
      evolutionCounters: { recoilDamage: 49, partySteps: 0 },
    });
    const plain = gameInstance(game, { id: 'plain', speciesId: 'species-a' });
    const view = selectPartyView(
      overworldState({}, snapshot({ party: [recoil, plain], boxes: [] })),
      recoilGame,
      menu,
    )!;
    expect(view.slots[0]).toMatchObject({
      showsRecoilCounter: true,
      recoilDamage: 49,
    });
    expect(view.slots[1]).toMatchObject({
      showsRecoilCounter: false,
      recoilDamage: 0,
    });
  });

  it('exposes the summary Evolve action only for a level-100 eligible member', () => {
    const ready = gameInstance(game, {
      id: 'ready',
      speciesId: 'species-a',
      level: 100,
    });
    const below = gameInstance(game, {
      id: 'below',
      speciesId: 'species-a',
      level: 99,
    });
    const view = selectPartyView(
      overworldState(
        {},
        snapshot({ party: [ready, below], boxes: [] }),
      ),
      game,
      menu,
    )!;
    expect(view.slots[0]!.canEvolve).toBe(true);
    expect(view.slots[1]!.canEvolve).toBe(false);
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

  it('exposes nickname and original box indexes for rename and move actions', () => {
    const state = overworldState(
      {},
      snapshot({
        party: [gameInstance(game, { id: 'mon-1', nickname: 'Mochi' })],
        boxes: [
          [
            gameInstance(game, { id: 'boxed-1', speciesId: 'species-a' }),
            gameInstance(game, {
              id: 'boxed-2',
              speciesId: 'species-b',
              nickname: 'Nibbles',
            }),
          ],
        ],
      }),
    );
    const view = selectStorageView(state, game, menu)!;
    expect(view.party[0]!.nickname).toBe('Mochi');
    expect(view.party[0]!.name).toBe('Mochi');
    expect(view.boxes[0]!.instances.map((mon) => mon.index)).toEqual([0, 1]);
    expect(view.boxes[0]!.instances[1]!.nickname).toBe('Nibbles');
    expect(view.totalInstances).toBe(2);
    expect(view.visibleInstances).toBe(2);
    expect(view.query).toBe('');
    expect(view.boxes[0]!.instances[0]!.canRelease).toBe(true);
    expect(view.boxes[0]!.instances[0]!.releaseBlockedReason).toBeNull();
  });

  it('filters Storage by name or species while keeping original indexes and counts', () => {
    const state = overworldState(
      {},
      snapshot({
        party: [gameInstance(game, { id: 'mon-1', nickname: 'Mochi' })],
        boxes: [
          [
            gameInstance(game, { id: 'boxed-1', speciesId: 'species-a' }),
            gameInstance(game, {
              id: 'boxed-2',
              speciesId: 'species-b',
              nickname: 'Nibbles',
            }),
          ],
          [gameInstance(game, { id: 'boxed-3', speciesId: 'species-c' })],
        ],
      }),
    );
    const byNickname = selectStorageView(state, game, menu, '  nib ')!;
    expect(byNickname.query).toBe('nib');
    expect(byNickname.visibleInstances).toBe(1);
    expect(byNickname.totalInstances).toBe(3);
    expect(byNickname.boxes.map((box) => box.id)).toEqual(['box-1']);
    expect(byNickname.moveTargets.map((box) => box.id)).toEqual([
      'box-1',
      'box-2',
    ]);
    expect(byNickname.boxes[0]!.instances[0]).toMatchObject({
      instanceId: 'boxed-2',
      index: 1,
    });

    const bySpecies = selectStorageView(state, game, menu, 'species c')!;
    expect(bySpecies.boxes.map((box) => box.id)).toEqual(['box-2']);
    expect(bySpecies.boxes[0]!.instances[0]!.instanceId).toBe('boxed-3');

    const none = selectStorageView(state, game, menu, 'zzz')!;
    expect(none.boxes).toEqual([]);
    expect(none.visibleInstances).toBe(0);
    expect(none.totalInstances).toBe(3);
  });

  it('marks Legendary and Mythical instances as not releasable in Party and Storage', () => {
    const state = overworldState(
      {},
      snapshot({
        party: [gameInstance(game, { id: 'unique-party', speciesId: 'unique-a' })],
        boxes: [
          [
            gameInstance(game, { id: 'unique-boxed', speciesId: 'unique-b' }),
            gameInstance(game, { id: 'normal-boxed', speciesId: 'species-a' }),
          ],
        ],
      }),
    );
    const party = selectPartyView(state, game, menu)!;
    expect(party.slots[0]!.canRelease).toBe(false);
    expect(party.slots[0]!.releaseBlockedReason).toBe('unique');
    const storage = selectStorageView(state, game, menu)!;
    expect(storage.boxes[0]!.instances[0]!.canRelease).toBe(false);
    expect(storage.boxes[0]!.instances[0]!.releaseBlockedReason).toBe('unique');
    expect(storage.boxes[0]!.instances[1]!.canRelease).toBe(true);
  });
});
