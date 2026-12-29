import { describe, expect, it } from 'vitest';
import {
  createInitialAppState,
  selectBagView,
  selectMoveLearnTargets,
  selectMoveReminderMoves,
  type AppState,
} from '@pokeworld/application';
import type { LearnsetEntry, SaveSnapshot } from '@pokeworld/core';
import {
  gameInstance,
  gameSnapshot,
  testGameContent,
  testGameSaveFacts,
} from './support/game-content';
import { menuTestItemIds, testMenuCatalog } from './support/menu-catalog';
import { TOWN_START, testTownMap } from './support/world-fixtures';

const MACHINE_LEARNSET: readonly LearnsetEntry[] = [
  { moveId: 'move-a', methods: { 'level-up': 1 } },
  { moveId: 'move-b', methods: { machine: true } },
  { moveId: 'move-c', methods: { 'level-up': 5, machine: true } },
  { moveId: 'move-d', methods: { machine: true, egg: true } },
  { moveId: 'move-e', methods: { 'level-up': 1 } },
  { moveId: 'move-f', methods: { 'level-up': 1 } },
  { moveId: 'move-g', methods: { 'level-up': 3 } },
];

const facts = testGameSaveFacts({ itemIds: menuTestItemIds() });
const menu = testMenuCatalog();

function machineGame() {
  const base = testGameContent({}, { itemIds: facts.itemIds });
  const form = base.progression.forms['species-a']!;
  return {
    ...base,
    progression: {
      ...base.progression,
      forms: {
        ...base.progression.forms,
        'species-a': { ...form, learnsetEntries: MACHINE_LEARNSET },
      },
    },
  };
}

function stateWith(
  snapshot: SaveSnapshot,
): AppState {
  return {
    ...createInitialAppState(),
    slotsLoaded: true,
    phase: 'overworld',
    screen: 'overworld',
    activeSlotId: 'slot-1',
    save: snapshot,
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
  };
}

describe('field item Bag view', () => {
  it('shows the TM pocket with TMs usable and reusable rows', () => {
    const state = stateWith(
      gameSnapshot({
        bag: {
          items: [{ itemId: 'potion', quantity: 2 }],
          keyItems: [{ itemId: 'pokedex', quantity: 1 }],
          tms: [
            { itemId: 'tm-test', quantity: 1 },
            { itemId: 'tm-move-b', quantity: 1 },
          ],
        },
      }),
    );
    const view = selectBagView(state, menu)!;
    expect(view.categories.map((category) => category.id)).toEqual([
      'medicine',
      'balls',
      'items',
      'tms',
      'berries',
      'key-items',
    ]);
    const tms = view.categories.find((category) => category.id === 'tms')!;
    expect(tms.items.map((item) => item.itemId)).toEqual([
      'tm-test',
      'tm-move-b',
    ]);
    const tm = tms.items[0]!;
    expect(tm.canUse).toBe(true);
    expect(tm.useReason).toBeNull();
    expect(tm.canGive).toBe(false);
    expect(tm.canToss).toBe(true);
    expect(tm.requiresMoveTarget).toBe(false);
    expect(tm.tmMoveId).toBe('test');
    expect(tm.pocket).toBe('tms');
    expect(tm.confirmUse).toBe(true);
  });

  it('classifies a TM held in the items pocket into the TM category with its move', () => {
    const state = stateWith(
      gameSnapshot({
        bag: {
          items: [{ itemId: 'tm-test', quantity: 1 }],
          keyItems: [],
          tms: [],
        },
      }),
    );
    const view = selectBagView(state, menu)!;
    const tms = view.categories.find((category) => category.id === 'tms')!;
    expect(tms.items).toHaveLength(1);
    expect(tms.items[0]).toMatchObject({
      itemId: 'tm-test',
      pocket: 'items',
      canUse: true,
      tmMoveId: 'test',
    });
  });

  it('marks mints, Ability Capsule/Patch, and Rare Candy as field-use items needing confirmation', () => {
    const state = stateWith(
      gameSnapshot({
        bag: {
          items: [
            { itemId: 'bold-mint', quantity: 1 },
            { itemId: 'ability-capsule', quantity: 1 },
            { itemId: 'ability-patch', quantity: 1 },
            { itemId: 'rare-candy', quantity: 1 },
            { itemId: 'potion', quantity: 1 },
          ],
          keyItems: [],
          tms: [],
        },
      }),
    );
    const view = selectBagView(state, menu)!;
    const byId = new Map(
      view.categories
        .flatMap((category) => category.items)
        .map((item) => [item.itemId, item] as const),
    );
    for (const itemId of [
      'bold-mint',
      'ability-capsule',
      'ability-patch',
      'rare-candy',
    ]) {
      expect(byId.get(itemId)?.canUse, itemId).toBe(true);
      expect(byId.get(itemId)?.confirmUse, itemId).toBe(true);
    }
    // The M1 slice medicine path keeps its immediate-use behavior.
    expect(byId.get('potion')?.canUse).toBe(true);
    expect(byId.get('potion')?.confirmUse).toBe(false);
  });
});

describe('move-learning target selectors', () => {
  it('evaluates TM legality against the current form learnset', () => {
    const game = machineGame();
    const state = stateWith(
      gameSnapshot({
        party: [
          gameInstance(game, {
            id: 'mon-1',
            moves: [{ moveId: 'move-a', currentPp: 10 }],
          }),
        ],
      }),
    );
    const legal = selectMoveLearnTargets(state, game, menu, 'move-b', 'tm');
    expect(legal).toEqual([
      {
        instanceId: 'mon-1',
        name: 'Species A',
        canLearn: true,
        reason: null,
        knownMoves: [
          {
            moveId: 'move-a',
            name: 'Move A',
            type: 'normal',
            pp: 35,
            currentPp: 10,
          },
        ],
      },
    ]);
    const illegal = selectMoveLearnTargets(state, game, menu, 'move-e', 'tm');
    expect(illegal[0]).toMatchObject({
      canLearn: false,
      reason: 'cannot-learn',
    });
    const known = selectMoveLearnTargets(state, game, menu, 'move-a', 'tm');
    expect(known[0]).toMatchObject({
      canLearn: false,
      reason: 'already-known',
    });
  });

  it('evaluates Move Reminder targets for non-machine moves only', () => {
    const game = machineGame();
    const state = stateWith(
      gameSnapshot({
        party: [
          gameInstance(game, {
            id: 'mon-1',
            moves: [{ moveId: 'move-a', currentPp: 10 }],
          }),
        ],
      }),
    );
    expect(
      selectMoveLearnTargets(state, game, menu, 'move-b', 'reminder')[0],
    ).toMatchObject({ canLearn: false, reason: 'cannot-learn' });
    expect(
      selectMoveLearnTargets(state, game, menu, 'move-c', 'reminder')[0],
    ).toMatchObject({ canLearn: true, reason: null });
  });

  it('lists the Move Reminder moves in learnset order with known flags', () => {
    const game = machineGame();
    const state = stateWith(
      gameSnapshot({
        party: [
          gameInstance(game, {
            id: 'mon-1',
            moves: [{ moveId: 'move-a', currentPp: 10 }],
          }),
        ],
      }),
    );
    const moves = selectMoveReminderMoves(state, game, 'mon-1');
    expect(moves.map((move) => move.moveId)).toEqual([
      'move-a',
      'move-c',
      'move-d',
      'move-e',
      'move-f',
      'move-g',
    ]);
    expect(moves[0]).toMatchObject({
      moveId: 'move-a',
      name: 'Move A',
      type: 'normal',
      known: true,
    });
    expect(moves[1]).toMatchObject({ moveId: 'move-c', known: false });
    expect(selectMoveReminderMoves(state, game, 'missing')).toEqual([]);
  });
});
