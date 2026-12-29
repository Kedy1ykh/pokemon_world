// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import {
  HealingScreen,
  UI_STRINGS,
} from '@pokeworld/adapters/browser';
import {
  createInitialAppState,
  type AppState,
  type MenuCatalog,
  type MenuItemInfo,
} from '@pokeworld/application';
import {
  setSaveLocation,
  validateSaveSnapshot,
  type BagState,
  type GameContent,
  type LearnsetEntry,
  type SaveContentFacts,
  type SaveSnapshot,
} from '@pokeworld/core';
import { renderUiApp } from './support/ui-harness';
import {
  gameInstance,
  gameSnapshot,
  testGameContent,
  testGameSaveFacts,
} from './support/game-content';
import { menuTestItemIds, testMenuCatalog } from './support/menu-catalog';
import { testStarterCatalog } from './support/save-facts';
import { testWorld } from './support/world-fixtures';

afterEach(cleanup);

const MACHINE_LEARNSET: readonly LearnsetEntry[] = [
  { moveId: 'move-a', methods: { 'level-up': 1 } },
  { moveId: 'move-b', methods: { machine: true } },
  { moveId: 'move-c', methods: { 'level-up': 5, machine: true } },
  { moveId: 'move-d', methods: { machine: true, egg: true } },
  { moveId: 'move-e', methods: { 'level-up': 1 } },
  { moveId: 'move-f', methods: { 'level-up': 1 } },
  { moveId: 'move-g', methods: { 'level-up': 3 } },
];

const FIELD_ITEM_IDS = [
  'tm-move-b',
  'bold-mint',
  'ability-capsule',
  'ability-patch',
  'rare-candy',
] as const;

function fieldFacts(): SaveContentFacts {
  return testGameSaveFacts({
    itemIds: [...new Set([...menuTestItemIds(), ...FIELD_ITEM_IDS])],
  });
}

function machineGame(facts: SaveContentFacts): GameContent {
  const base = testGameContent({}, { itemIds: facts.itemIds });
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

function fieldMenu(): MenuCatalog {
  const base = testMenuCatalog();
  const extras: Record<string, MenuItemInfo> = {
    'tm-move-b': {
      id: 'tm-move-b',
      name: 'TM: Move B',
      holdable: false,
      consumable: false,
      ball: false,
      tm: true,
    },
    'bold-mint': {
      id: 'bold-mint',
      name: 'Bold Mint',
      holdable: false,
      consumable: true,
      ball: false,
      tm: false,
    },
    'ability-capsule': {
      id: 'ability-capsule',
      name: 'Ability Capsule',
      holdable: false,
      consumable: true,
      ball: false,
      tm: false,
    },
    'ability-patch': {
      id: 'ability-patch',
      name: 'Ability Patch',
      holdable: false,
      consumable: true,
      ball: false,
      tm: false,
    },
    'rare-candy': {
      id: 'rare-candy',
      name: 'Rare Candy',
      holdable: false,
      consumable: true,
      ball: false,
      tm: false,
    },
  };
  return { ...base, items: { ...base.items, ...extras } };
}

function bag(overrides: Partial<BagState> = {}): BagState {
  return { items: [], keyItems: [], tms: [], ...overrides };
}

interface FieldHarness {
  readonly game: GameContent;
  readonly controller: Awaited<ReturnType<typeof renderUiApp>>['controller'];
}

async function openFieldScreen(
  options: {
    readonly party?: readonly ReturnType<typeof gameInstance>[];
    readonly bag: BagState;
    readonly screen: 'bag' | 'party';
  },
): Promise<FieldHarness> {
  const facts = fieldFacts();
  const game = machineGame(facts);
  const menu = fieldMenu();
  const party =
    options.party ??
    [
      gameInstance(game, {
        id: 'mon-1',
        moves: [{ moveId: 'move-a', currentPp: 10 }],
      }),
    ];
  const snapshot = setSaveLocation(
    gameSnapshot({ party, bag: options.bag }),
    {
      zoneId: 'hearthplain',
      subAreaId: 'starter-town',
      anchorId: 'town-start',
    },
  );
  const harness = await renderUiApp({
    facts,
    game,
    menu,
    world: testWorld().catalog,
    validate: (candidate: SaveSnapshot) =>
      validateSaveSnapshot(candidate, facts),
    beforeStart: (memory) => {
      memory.stored.set('slot-1', [{ id: 'seed', snapshot }]);
    },
  });
  harness.controller.dispatch({ type: 'slot.continue', slotId: 'slot-1' });
  await waitFor(() =>
    expect(harness.controller.store.getState().phase).toBe('overworld'),
  );
  harness.controller.dispatch({ type: 'menu.open' });
  const paused = await screen.findByRole('dialog', { name: 'Paused' });
  fireEvent.click(
    within(paused).getByRole('button', {
      name: options.screen === 'bag' ? 'Bag' : 'Party',
    }),
  );
  await screen.findByRole('dialog', {
    name: options.screen === 'bag' ? 'Bag' : 'Party',
  });
  return { game, controller: harness.controller };
}

function healingState(
  party: readonly ReturnType<typeof gameInstance>[],
): AppState {
  return {
    ...createInitialAppState(),
    slotsLoaded: true,
    phase: 'overworld',
    screen: 'healing',
    menuStack: ['healing'],
    activeSlotId: 'slot-1',
    save: gameSnapshot({ party, bag: bag() }),
    service: {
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
    },
  };
}

describe('Bag TM and field item flows', () => {
  it('shows the TM pocket, confirms a teach, and keeps the reusable TM', async () => {
    const { controller } = await openFieldScreen({
      bag: bag({ tms: [{ itemId: 'tm-move-b', quantity: 1 }] }),
      screen: 'bag',
    });
    const dialog = screen.getByRole('dialog', { name: 'Bag' });
    expect(within(dialog).getByRole('heading', { name: 'TMs' })).toBeTruthy();
    const row = dialog.querySelector(
      '[data-item-id="tm-move-b"]',
    ) as HTMLElement;
    fireEvent.click(within(row).getByRole('button', { name: 'Use' }));
    const targetTray = within(row).getByLabelText('Use TM: Move B on');
    fireEvent.click(within(targetTray).getByRole('button', { name: 'Species A' }));
    const prompt = within(row).getByRole('group', { name: 'Teach Move B?' });
    fireEvent.click(within(prompt).getByRole('button', { name: 'Teach Move B' }));
    await waitFor(() => {
      const state = controller.store.getState();
      expect(
        state.save!.party.instances[0]!.moves.map((move) => move.moveId),
      ).toEqual(['move-a', 'move-b']);
      expect(state.save!.bag.tms).toEqual([
        { itemId: 'tm-move-b', quantity: 1 },
      ]);
    });
    expect(screen.getByText('Move learned.')).toBeTruthy();
  });

  it('offers the known-move replacement prompt when the target already has four moves', async () => {
    const facts = fieldFacts();
    const game = machineGame(facts);
    const full = gameInstance(game, {
      id: 'mon-1',
      moves: [
        { moveId: 'move-a', currentPp: 10 },
        { moveId: 'move-c', currentPp: 9 },
        { moveId: 'move-e', currentPp: 8 },
        { moveId: 'move-f', currentPp: 7 },
      ],
    });
    const { controller } = await openFieldScreen({
      party: [full],
      bag: bag({ tms: [{ itemId: 'tm-move-b', quantity: 1 }] }),
      screen: 'bag',
    });
    const dialog = screen.getByRole('dialog', { name: 'Bag' });
    const row = dialog.querySelector(
      '[data-item-id="tm-move-b"]',
    ) as HTMLElement;
    fireEvent.click(within(row).getByRole('button', { name: 'Use' }));
    fireEvent.click(
      within(within(row).getByLabelText('Use TM: Move B on')).getByRole(
        'button',
        { name: 'Species A' },
      ),
    );
    const prompt = within(row).getByRole('group', { name: 'Learn Move B?' });
    fireEvent.click(
      within(prompt).getByRole('button', { name: 'Forget Move A' }),
    );
    await waitFor(() =>
      expect(
        controller.store
          .getState()
          .save!.party.instances[0]!.moves.map((move) => move.moveId),
      ).toEqual(['move-b', 'move-c', 'move-e', 'move-f']),
    );
  });

  it('confirms mints, Ability Capsule, and Rare Candy before changing the target', async () => {
    const { controller } = await openFieldScreen({
      bag: bag({
        items: [
          { itemId: 'bold-mint', quantity: 1 },
          { itemId: 'ability-capsule', quantity: 1 },
          { itemId: 'rare-candy', quantity: 1 },
        ],
      }),
      screen: 'bag',
    });
    const dialog = screen.getByRole('dialog', { name: 'Bag' });

    const confirmRowUse = (itemId: string, itemName: string): void => {
      const row = dialog.querySelector(
        `[data-item-id="${itemId}"]`,
      ) as HTMLElement;
      fireEvent.click(within(row).getByRole('button', { name: 'Use' }));
      fireEvent.click(
        within(within(row).getByLabelText(`Use ${itemName} on`)).getByRole(
          'button',
          { name: 'Species A' },
        ),
      );
      const confirm = within(row).getByRole('alertdialog', {
        name: `Use ${itemName} on Species A?`,
      });
      fireEvent.click(within(confirm).getByRole('button', { name: 'Use item' }));
    };

    confirmRowUse('bold-mint', 'Bold Mint');
    await waitFor(() =>
      expect(
        controller.store.getState().save!.party.instances[0]!.nature,
      ).toBe('bold'),
    );
    confirmRowUse('ability-capsule', 'Ability Capsule');
    await waitFor(() =>
      expect(
        controller.store.getState().save!.party.instances[0]!.abilityId,
      ).toBe('ability-b'),
    );
    confirmRowUse('rare-candy', 'Rare Candy');
    await waitFor(() =>
      expect(
        controller.store.getState().save!.party.instances[0]!.level,
      ).toBe(6),
    );
    expect(
      controller.store
        .getState()
        .save!.bag.items.some((stack) =>
          ['bold-mint', 'ability-capsule', 'rare-candy'].includes(stack.itemId),
        ),
    ).toBe(false);
  });

  it('disables a TM target that already knows the move or cannot learn it', async () => {
    const facts = fieldFacts();
    const game = machineGame(facts);
    const mon = gameInstance(game, {
      id: 'mon-1',
      moves: [
        { moveId: 'move-a', currentPp: 10 },
        { moveId: 'move-b', currentPp: 9 },
      ],
    });
    await openFieldScreen({
      party: [mon],
      bag: bag({ tms: [{ itemId: 'tm-move-b', quantity: 1 }] }),
      screen: 'bag',
    });
    const dialog = screen.getByRole('dialog', { name: 'Bag' });
    const row = dialog.querySelector(
      '[data-item-id="tm-move-b"]',
    ) as HTMLElement;
    fireEvent.click(within(row).getByRole('button', { name: 'Use' }));
    const target = within(
      within(row).getByLabelText('Use TM: Move B on'),
    ).getByRole('button', { name: 'Species A' });
    expect(target.hasAttribute('disabled')).toBe(true);
    expect(
      within(row).getByText('This Pokémon already knows this move.'),
    ).toBeTruthy();
  });
});

describe('Party TM and field item flows', () => {
  it('uses a TM from the Party screen through the shared teach prompt', async () => {
    const { controller } = await openFieldScreen({
      bag: bag({
        items: [{ itemId: 'bold-mint', quantity: 1 }],
        tms: [{ itemId: 'tm-move-b', quantity: 1 }],
      }),
      screen: 'party',
    });
    const dialog = screen.getByRole('dialog', { name: 'Party' });
    const mon = dialog.querySelector(
      '[data-instance-id="mon-1"]',
    ) as HTMLElement;
    fireEvent.click(within(mon).getByRole('button', { name: 'Use item' }));
    fireEvent.click(within(mon).getByRole('button', { name: 'Use TM: Move B' }));
    const prompt = within(mon).getByRole('group', { name: 'Teach Move B?' });
    fireEvent.click(within(prompt).getByRole('button', { name: 'Teach Move B' }));
    await waitFor(() =>
      expect(
        controller.store
          .getState()
          .save!.party.instances[0]!.moves.map((move) => move.moveId),
      ).toEqual(['move-a', 'move-b']),
    );

    fireEvent.click(within(mon).getByRole('button', { name: 'Use item' }));
    fireEvent.click(within(mon).getByRole('button', { name: 'Use Bold Mint' }));
    const confirm = within(mon).getByRole('alertdialog', {
      name: 'Use Bold Mint on Species A?',
    });
    fireEvent.click(within(confirm).getByRole('button', { name: 'Use item' }));
    await waitFor(() =>
      expect(
        controller.store.getState().save!.party.instances[0]!.nature,
      ).toBe('bold'),
    );
  });
});

describe('Healing Move Reminder', () => {
  it('selects a target, lists non-machine moves, and dispatches the teach', () => {
    const game = machineGame(fieldFacts());
    const mon = gameInstance(game, {
      id: 'mon-1',
      moves: [{ moveId: 'move-a', currentPp: 10 }],
    });
    const dispatch = vi.fn();
    render(
      <HealingScreen
        state={healingState([mon])}
        dispatch={dispatch}
        catalog={testStarterCatalog()}
        game={game}
        menu={fieldMenu()}
      />,
    );
    const dialog = screen.getByRole('dialog', { name: 'Healing service' });
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Move Reminder' }),
    );
    const tray = within(dialog).getByLabelText('Move Reminder');
    fireEvent.click(within(tray).getByRole('button', { name: 'Species A' }));
    // Machine-only move-b is never offered; the known move-a is disabled.
    expect(
      within(tray).queryByRole('button', { name: 'Move B' }),
    ).toBeNull();
    expect(
      within(tray).getByRole('button', { name: 'Move A' }).hasAttribute(
        'disabled',
      ),
    ).toBe(true);
    expect(within(tray).getByText('Known')).toBeTruthy();
    const moveC = within(tray).getByRole('button', { name: 'Move C' });
    expect(moveC.closest('li')?.textContent).toContain(
      'Normal · Physical · Power 40 · Accuracy 100 · PP 15',
    );
    fireEvent.click(moveC);
    const prompt = within(tray).getByRole('group', { name: 'Teach Move C?' });
    fireEvent.click(
      within(prompt).getByRole('button', { name: 'Teach Move C' }),
    );
    expect(dispatch).toHaveBeenCalledWith({
      type: 'move.reminder',
      instanceId: 'mon-1',
      moveId: 'move-c',
    });
    expect(UI_STRINGS.menus.healing.moveReminderBody).toContain('free and unlimited');
  });

  it('uses the forget-move prompt when the target already has four moves', () => {
    const game = machineGame(fieldFacts());
    const full = gameInstance(game, {
      id: 'mon-1',
      moves: [
        { moveId: 'move-a', currentPp: 10 },
        { moveId: 'move-c', currentPp: 9 },
        { moveId: 'move-e', currentPp: 8 },
        { moveId: 'move-f', currentPp: 7 },
      ],
    });
    const dispatch = vi.fn();
    render(
      <HealingScreen
        state={healingState([full])}
        dispatch={dispatch}
        catalog={testStarterCatalog()}
        game={game}
        menu={fieldMenu()}
      />,
    );
    const dialog = screen.getByRole('dialog', { name: 'Healing service' });
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Move Reminder' }),
    );
    const tray = within(dialog).getByLabelText('Move Reminder');
    fireEvent.click(within(tray).getByRole('button', { name: 'Species A' }));
    fireEvent.click(within(tray).getByRole('button', { name: 'Move G' }));
    const prompt = within(tray).getByRole('group', { name: 'Learn Move G?' });
    fireEvent.click(
      within(prompt).getByRole('button', { name: 'Forget Move A' }),
    );
    expect(dispatch).toHaveBeenCalledWith({
      type: 'move.reminder',
      instanceId: 'mon-1',
      moveId: 'move-g',
      forgetMoveId: 'move-a',
    });
  });
});
