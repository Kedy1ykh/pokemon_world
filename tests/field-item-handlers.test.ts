import { describe, expect, it } from 'vitest';
import {
  createInitialAppState,
  handleAppCommand,
  type AppCommand,
  type AppState,
} from '@pokeworld/application';
import type { BagState, GameContent, LearnsetEntry } from '@pokeworld/core';
import {
  gameInstance,
  gameSnapshot,
  testGameContent,
} from './support/game-content';

const MACHINE_LEARNSET: readonly LearnsetEntry[] = [
  { moveId: 'move-a', methods: { 'level-up': 1 } },
  { moveId: 'move-b', methods: { machine: true } },
  { moveId: 'move-c', methods: { 'level-up': 5, machine: true } },
  { moveId: 'move-d', methods: { machine: true, egg: true } },
  { moveId: 'move-e', methods: { 'level-up': 1 } },
  { moveId: 'move-f', methods: { 'level-up': 1 } },
  { moveId: 'move-g', methods: { 'level-up': 3 } },
];

function machineGame(): GameContent {
  const base = testGameContent();
  const form = base.progression.forms['species-a']!;
  return {
    ...base,
    progression: {
      ...base.progression,
      forms: {
        ...base.progression.forms,
        'species-a': {
          ...form,
          learnsetEntries: MACHINE_LEARNSET,
          abilitySlots: [
            { slot: 1, abilityId: 'ability-a', hidden: false },
            { slot: 2, abilityId: 'ability-b', hidden: false },
            { slot: 3, abilityId: 'ability-hidden', hidden: true },
          ],
        },
      },
    },
  };
}

function bag(overrides: Partial<BagState> = {}): BagState {
  return { items: [], keyItems: [], tms: [], ...overrides };
}

function stateWith(
  bagState: BagState,
  options: {
    readonly healing?: boolean;
    readonly party?: readonly ReturnType<typeof gameInstance>[];
  } = {},
): AppState {
  const game = machineGame();
  const party =
    options.party ??
    [
      gameInstance(game, {
        id: 'mon-1',
        moves: [{ moveId: 'move-a', currentPp: 10 }],
      }),
    ];
  return {
    ...createInitialAppState(),
    slotsLoaded: true,
    phase: 'overworld',
    screen: options.healing === true ? 'healing' : 'bag',
    menuStack: [options.healing === true ? 'healing' : 'bag'],
    activeSlotId: 'slot-1',
    save: gameSnapshot({ party, bag: bagState }),
    service:
      options.healing === true
        ? {
            kind: 'healing',
            point: {
              zoneId: 'hearthplain',
              subAreaId: 'starter-town',
              anchorId: 'town-start',
              label: 'Healer',
              objectId: 'healer',
              siteKind: '',
              field: false,
            },
          }
        : null,
  };
}

function run(state: AppState, command: AppCommand, game = machineGame()) {
  return handleAppCommand(state, command, { game });
}

describe('field item use handlers', () => {
  it('uses a reusable TM through the Bag and resolves a full move set with a forget choice', () => {
    const game = machineGame();
    const full = gameInstance(game, {
      id: 'mon-1',
      moves: [
        { moveId: 'move-a', currentPp: 10 },
        { moveId: 'move-c', currentPp: 9 },
        { moveId: 'move-e', currentPp: 8 },
        { moveId: 'move-f', currentPp: 7 },
      ],
    });
    const initial = stateWith(
      bag({ tms: [{ itemId: 'tm-move-b', quantity: 1 }] }),
      { party: [full] },
    );
    const missingChoice = run(initial, {
      type: 'item.use',
      itemId: 'tm-move-b',
      instanceId: 'mon-1',
    });
    expect(missingChoice.state.save).toEqual(initial.save);
    expect(missingChoice.state.error?.code).toBe('error.item-use-failed');

    const taught = run(initial, {
      type: 'item.use',
      itemId: 'tm-move-b',
      instanceId: 'mon-1',
      forgetMoveId: 'move-a',
    });
    expect(taught.state.error).toBeNull();
    expect(taught.state.notice?.code).toBe('notice.move-learned');
    expect(
      taught.state.save!.party.instances[0]!.moves.map((move) => move.moveId),
    ).toEqual(['move-b', 'move-c', 'move-e', 'move-f']);
    expect(taught.state.save!.bag.tms).toEqual([
      { itemId: 'tm-move-b', quantity: 1 },
    ]);
  });

  it('refuses a TM outside the current form machine learnset', () => {
    const initial = stateWith(
      bag({ tms: [{ itemId: 'tm-move-e', quantity: 1 }] }),
    );
    const outcome = run(initial, {
      type: 'item.use',
      itemId: 'tm-move-e',
      instanceId: 'mon-1',
    });
    expect(outcome.state.save).toEqual(initial.save);
    expect(outcome.state.error?.code).toBe('error.item-use-failed');
  });

  it('changes nature, ability, and level through the production Bag item commands', () => {
    const initial = stateWith(
      bag({
        items: [
          { itemId: 'bold-mint', quantity: 1 },
          { itemId: 'ability-capsule', quantity: 1 },
          { itemId: 'rare-candy', quantity: 1 },
        ],
      }),
    );
    const minted = run(initial, {
      type: 'item.use',
      itemId: 'bold-mint',
      instanceId: 'mon-1',
    });
    expect(minted.state.save!.party.instances[0]!.nature).toBe('bold');
    expect(minted.state.save!.bag.items.some((s) => s.itemId === 'bold-mint')).toBe(
      false,
    );
    const capsuleted = run(minted.state, {
      type: 'item.use',
      itemId: 'ability-capsule',
      instanceId: 'mon-1',
    });
    expect(capsuleted.state.save!.party.instances[0]!.abilityId).toBe(
      'ability-b',
    );
    expect(
      capsuleted.state.save!.bag.items.find((s) => s.itemId === 'ability-capsule'),
    ).toBeUndefined();
    const candied = run(capsuleted.state, {
      type: 'item.use',
      itemId: 'rare-candy',
      instanceId: 'mon-1',
    });
    expect(candied.state.save!.party.instances[0]!.level).toBe(6);
    expect(
      candied.state.save!.bag.items.find((s) => s.itemId === 'rare-candy'),
    ).toBeUndefined();
  });

  it('tosses TMs from the TM pocket when the pocket is given', () => {
    const initial = stateWith(
      bag({ tms: [{ itemId: 'tm-move-b', quantity: 2 }] }),
    );
    const tossed = run(initial, {
      type: 'item.toss',
      itemId: 'tm-move-b',
      quantity: 1,
      pocket: 'tms',
    });
    expect(tossed.state.error).toBeNull();
    expect(tossed.state.save!.bag.tms).toEqual([
      { itemId: 'tm-move-b', quantity: 1 },
    ]);
  });
});

describe('Move Reminder handler', () => {
  it('teaches a non-machine move at a healing point for free', () => {
    const initial = stateWith(bag(), { healing: true });
    const taught = run(initial, {
      type: 'move.reminder',
      instanceId: 'mon-1',
      moveId: 'move-c',
    });
    expect(taught.state.error).toBeNull();
    expect(taught.state.notice?.code).toBe('notice.move-learned');
    expect(
      taught.state.save!.party.instances[0]!.moves.map((move) => move.moveId),
    ).toEqual(['move-a', 'move-c']);
    expect(taught.state.save!.bag).toEqual(initial.save!.bag);
    expect(taught.state.save!.player).toEqual(initial.save!.player);
  });

  it('replaces a known move when the target already has four moves', () => {
    const game = machineGame();
    const full = gameInstance(game, {
      id: 'mon-1',
      moves: [
        { moveId: 'move-a', currentPp: 10 },
        { moveId: 'move-c', currentPp: 9 },
        { moveId: 'move-e', currentPp: 8 },
        { moveId: 'move-f', currentPp: 7 },
      ],
    });
    const initial = stateWith(bag(), { healing: true, party: [full] });
    const taught = run(initial, {
      type: 'move.reminder',
      instanceId: 'mon-1',
      moveId: 'move-g',
      forgetMoveId: 'move-a',
    });
    expect(taught.state.error).toBeNull();
    expect(
      taught.state.save!.party.instances[0]!.moves.map((move) => move.moveId),
    ).toEqual(['move-g', 'move-c', 'move-e', 'move-f']);
  });

  it('refuses machine-only moves and only works at the healing service', () => {
    const healing = stateWith(bag(), { healing: true });
    const refused = run(healing, {
      type: 'move.reminder',
      instanceId: 'mon-1',
      moveId: 'move-b',
    });
    expect(refused.state.error?.code).toBe('error.move-learn-failed');
    expect(refused.state.save).toEqual(healing.save);

    const notHealing = stateWith(bag());
    const idle = run(notHealing, {
      type: 'move.reminder',
      instanceId: 'mon-1',
      moveId: 'move-c',
    });
    expect(idle.state).toBe(notHealing);
  });
});
