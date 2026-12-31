// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import {
  selectPauseAvailability,
  selectPauseEntries,
  selectSaveAvailability,
  type AudioMix,
  type AudioService,
} from '@pokeworld/application';
import {
  setSaveLocation,
  validateSaveSnapshot,
  type GameContent,
  type SaveContentFacts,
  type SaveSnapshot,
} from '@pokeworld/core';
import type { MenuCatalog } from '@pokeworld/application';
import { renderUiApp, type UiHarness } from './support/ui-harness';
import {
  gameInstance,
  gameSnapshot,
  testGameContent,
  testGameSaveFacts,
} from './support/game-content';
import { testMenuCatalog, menuTestItemIds } from './support/menu-catalog';
import { testWorld } from './support/world-fixtures';

afterEach(cleanup);

interface FakeAudio extends AudioService {
  mix: AudioMix;
}

function createFakeAudio(): FakeAudio {
  const audio: FakeAudio = {
    mix: { music: 0.7, sfx: 0.8, cries: 0.7, muted: false },
    unlocked: false,
    isSuspended: () => false,
    getMix: () => ({ ...audio.mix }),
    setMix: (patch) => {
      audio.mix = { ...audio.mix, ...patch };
    },
    unlock: async () => undefined,
    suspend: async () => undefined,
    resume: async () => undefined,
    playMusic: async () => undefined,
    stopMusic: async () => undefined,
    currentMusicId: () => null,
    playStinger: async () => undefined,
    playSfx: async () => undefined,
    playCry: async () => undefined,
    playAmbience: async () => undefined,
    stopAmbience: async () => undefined,
    preloadSfx: async () => undefined,
    dispose: () => undefined,
  };
  return audio;
}

interface MenuHarness extends UiHarness {
  readonly game: GameContent;
  readonly menu: MenuCatalog;
  readonly facts: SaveContentFacts;
  readonly audio: FakeAudio;
}

function menuFacts(): SaveContentFacts {
  return testGameSaveFacts({ itemIds: menuTestItemIds() });
}

function menuGame(facts: SaveContentFacts): GameContent {
  return testGameContent({}, { itemIds: facts.itemIds });
}

function baseSnapshot(
  party: readonly ReturnType<typeof gameInstance>[],
  boxed: readonly (readonly ReturnType<typeof gameInstance>[])[],
): SaveSnapshot {
  const bag = {
    items: [
      { itemId: 'potion', quantity: 3 },
      { itemId: 'poke-ball', quantity: 2 },
      { itemId: 'x-attack', quantity: 1 },
      { itemId: 'leftovers', quantity: 1 },
      { itemId: 'super-potion', quantity: 1 },
    ],
    keyItems: [{ itemId: 'pokedex', quantity: 1 }],
    tms: [],
  };
  return setSaveLocation(gameSnapshot({ party, boxes: boxed, bag }), {
    zoneId: 'hearthplain',
    subAreaId: 'starter-town',
    anchorId: 'town-start',
  });
}

async function renderMenuApp(options: {
  readonly party?: readonly ReturnType<typeof gameInstance>[];
  readonly boxed?: readonly (readonly ReturnType<typeof gameInstance>[])[];
  readonly openPause?: boolean;
  readonly seed?: boolean;
  readonly menu?: MenuCatalog;
} = {}): Promise<MenuHarness> {
  const facts = menuFacts();
  const game = menuGame(facts);
  const menu = options.menu ?? testMenuCatalog();
  const audio = createFakeAudio();
  const party = options.party ?? [
    gameInstance(game, { id: 'mon-1', speciesId: 'species-a', currentHp: 5 }),
    gameInstance(game, {
      id: 'mon-2',
      speciesId: 'species-b',
      heldItemId: 'miracle-seed',
      status: 'psn',
    }),
  ];
  const boxed =
    options.boxed ??
    [[gameInstance(game, { id: 'boxed-1', speciesId: 'species-c' })]];
  const snapshot = baseSnapshot(party, boxed);
  const harness = await renderUiApp({
    facts,
    game,
    menu,
    audio,
    world: testWorld().catalog,
    validate: (candidate) => validateSaveSnapshot(candidate, facts),
    beforeStart: (memory) => {
      if (options.seed !== false) {
        memory.stored.set('slot-1', [{ id: 'seed', snapshot }]);
      }
    },
  });
  if (options.seed !== false) {
    harness.controller.dispatch({ type: 'slot.continue', slotId: 'slot-1' });
    await waitFor(() =>
      expect(harness.controller.store.getState().phase).toBe('overworld'),
    );
  }
  if (options.openPause !== false && options.seed !== false) {
    harness.controller.dispatch({ type: 'menu.open' });
    await screen.findByRole('dialog', { name: 'Paused' });
  }
  return { ...harness, game, menu, facts, audio };
}

async function openScreen(
  label: string,
  heading: string,
): Promise<HTMLElement> {
  const dialog = screen.getByRole('dialog', { name: 'Paused' });
  fireEvent.click(within(dialog).getByRole('button', { name: label }));
  const screenDialog = await screen.findByRole('dialog', { name: heading });
  return screenDialog;
}

describe('pause hub overlay', () => {
  it('applies the content-resolved T0 chrome skin to the app shell', async () => {
    const harness = await renderMenuApp();
    const root = harness.container.querySelector<HTMLElement>('.pw-app');
    expect(root?.dataset.skin).toBe('t0');
    expect(root?.style.getPropertyValue('--pw-panel-url')).toContain(
      'test-panel.png',
    );
    expect(root?.style.getPropertyValue('--pw-button-url')).toContain(
      'test-button.png',
    );
    expect(root?.style.getPropertyValue('--pw-button-primary-url')).toContain(
      'test-button-primary.png',
    );
    expect(root?.style.getPropertyValue('--pw-button-danger-url')).toContain(
      'test-button-danger.png',
    );
  });

  it('opens with the slice entries, disables pending tickets with reasons, and unwinds one level', async () => {
    const harness = await renderMenuApp();
    const dialog = screen.getByRole('dialog', { name: 'Paused' });
    expect(document.activeElement).toBe(
      within(dialog).getByRole('heading', { name: 'Paused' }),
    );
    for (const label of ['Party', 'Bag', 'Storage', 'Save', 'Settings', 'Exit to Title']) {
      expect(within(dialog).getByRole('button', { name: label }).hasAttribute('disabled')).toBe(false);
    }
    expect(within(dialog).getByRole('button', { name: 'Map' }).hasAttribute('disabled')).toBe(false);
    expect(within(dialog).getByRole('button', { name: 'Journal' }).hasAttribute('disabled')).toBe(false);
    expect(within(dialog).getByRole('button', { name: 'Message Log' }).hasAttribute('disabled')).toBe(false);

    fireEvent.click(within(dialog).getByRole('button', { name: 'Party' }));
    const party = await screen.findByRole('dialog', { name: 'Party' });
    expect(document.activeElement).toBe(
      within(party).getByRole('heading', { name: 'Party' }),
    );
    fireEvent.keyDown(document, { key: 'Escape' });
    const paused = await screen.findByRole('dialog', { name: 'Paused' });
    // Back restores focus to the pause entry that opened the screen.
    expect(document.activeElement).toBe(
      within(paused).getByRole('button', { name: 'Party' }),
    );
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() =>
      expect(harness.controller.store.getState().screen).toBe('overworld'),
    );
    expect(screen.queryByRole('dialog', { name: 'Paused' })).toBeNull();
  });

  it('traps Tab focus inside the active menu', async () => {
    await renderMenuApp();
    const dialog = screen.getByRole('dialog', { name: 'Paused' });
    const buttons = within(dialog)
      .getAllByRole('button')
      .filter((button) => !button.hasAttribute('disabled'));
    const first = buttons[0]!;
    const last = buttons[buttons.length - 1]!;
    last.focus();
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(document.activeElement).toBe(first);
    first.focus();
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(last);
  });

  it('refuses pause and save during a blocked beat and reports the reason', async () => {
    const harness = await renderMenuApp({
      openPause: false,
      seed: false,
    });
    const state = harness.controller.store.getState();
    harness.controller.dispatch({
      type: 'internal.menuBlockers',
      blockers: ['battle'],
    });
    const blocked = harness.controller.store.getState();
    expect(selectPauseAvailability(blocked)).toEqual({
      available: false,
      reason: 'battle',
    });
    expect(selectSaveAvailability(blocked)).toEqual({
      available: false,
      reason: 'battle',
    });
    harness.controller.dispatch({ type: 'menu.open' });
    expect(harness.controller.store.getState().screen).toBe(
      screenName(state),
    );
    harness.controller.dispatch({
      type: 'internal.menuBlockers',
      blockers: [],
    });
    harness.controller.dispatch({
      type: 'internal.menuFeatures',
      features: { map: true, journal: true, messageLog: true },
    });
    const featureState = harness.controller.store.getState();
    expect(selectPauseEntries(featureState).find((e) => e.id === 'map')?.available).toBe(false);
    expect(selectPauseEntries(featureState).find((e) => e.id === 'journal')?.available).toBe(false);
  });
});

function screenName(state: { screen: string }): string {
  return state.screen;
}

describe('Party screen', () => {
  it('shows six slots, the summary, moves with PP, and item/held-item/forget actions', async () => {
    const harness = await renderMenuApp();
    const dialog = await openScreen('Party', 'Party');
    expect(dialog.querySelectorAll('.pw-mon')).toHaveLength(6);
    expect(within(dialog).getAllByText('Empty slot')).toHaveLength(4);
    const mon = dialog.querySelector('[data-instance-id="mon-1"]') as HTMLElement;
    expect(within(mon).getByText('Species A')).toBeTruthy();
    expect(within(mon).getByText('Ability A')).toBeTruthy();
    expect(within(mon).getByText('Adamant')).toBeTruthy();
    expect(within(mon).getAllByText(/PP$/).length).toBeGreaterThan(0);
    expect(within(mon).getByRole('button', { name: 'Release' })).toBeTruthy();
    expect(within(mon).getByRole('button', { name: 'Rename' })).toBeTruthy();

    fireEvent.click(within(mon).getByRole('button', { name: 'Use item' }));
    fireEvent.click(within(mon).getByRole('button', { name: 'Use Potion' }));
    await waitFor(() => {
      const state = harness.controller.store.getState();
      expect(state.save?.party.instances[0]?.currentHp).toBe(21);
      expect(state.save?.bag.items.find((s) => s.itemId === 'potion')?.quantity).toBe(2);
    });
    expect(screen.getByText('Item used.')).toBeTruthy();

    fireEvent.click(within(mon).getByRole('button', { name: 'Give item' }));
    fireEvent.click(within(mon).getByRole('button', { name: 'Give Leftovers' }));
    await waitFor(() => {
      const state = harness.controller.store.getState();
      expect(state.save?.party.instances[0]?.heldItemId).toBe('leftovers');
      expect(state.save?.bag.items.some((s) => s.itemId === 'leftovers')).toBe(false);
    });

    const second = dialog.querySelector('[data-instance-id="mon-2"]') as HTMLElement;
    fireEvent.click(within(second).getByRole('button', { name: 'Take item' }));
    await waitFor(() => {
      const state = harness.controller.store.getState();
      expect(state.save?.party.instances[1]?.heldItemId).toBeNull();
      expect(state.save?.bag.items.find((s) => s.itemId === 'miracle-seed')?.quantity).toBe(1);
    });

    const movesBefore = harness.controller.store.getState().save!.party.instances[0]!.moves.length;
    const forgetButtons = within(mon).getAllByRole('button', { name: /^Forget Move/ });
    fireEvent.click(forgetButtons[0]!);
    expect(within(mon).getByRole('alertdialog')).toBeTruthy();
    fireEvent.click(within(mon).getByRole('button', { name: 'Forget move' }));
    await waitFor(() =>
      expect(
        harness.controller.store.getState().save!.party.instances[0]!.moves.length,
      ).toBe(movesBefore - 1),
    );
  });

  it('shows the level-100 Evolve action and opens the evolution confirmation', async () => {
    const facts = menuFacts();
    const game = menuGame(facts);
    await renderMenuApp({
      party: [
        gameInstance(game, {
          id: 'mon-1',
          speciesId: 'species-a',
          level: 100,
        }),
      ],
    });
    const dialog = await openScreen('Party', 'Party');
    const mon = dialog.querySelector('[data-instance-id="mon-1"]') as HTMLElement;
    fireEvent.click(within(mon).getByRole('button', { name: 'Evolve' }));
    await screen.findByRole('dialog', { name: /is ready to evolve/ });
  });

  it('reorders the known moves of a Party member', async () => {
    const facts = menuFacts();
    const game = menuGame(facts);
    const harness = await renderMenuApp({
      party: [
        gameInstance(game, {
          id: 'mon-1',
          speciesId: 'species-a',
          moves: [{ moveId: 'move-a' }, { moveId: 'move-b' }],
        }),
      ],
    });
    const dialog = await openScreen('Party', 'Party');
    const mon = dialog.querySelector('[data-instance-id="mon-1"]') as HTMLElement;
    fireEvent.click(
      within(mon).getByRole('button', { name: 'Move A: move down' }),
    );
    await waitFor(() =>
      expect(
        harness.controller.store
          .getState()
          .save!.party.instances[0]!.moves.map((slot) => slot.moveId),
      ).toEqual(['move-b', 'move-a']),
    );
    const reordered = dialog.querySelector(
      '[data-instance-id="mon-1"]',
    ) as HTMLElement;
    fireEvent.click(
      within(reordered).getByRole('button', { name: 'Move A: move up' }),
    );
    await waitFor(() =>
      expect(
        harness.controller.store
          .getState()
          .save!.party.instances[0]!.moves.map((slot) => slot.moveId),
      ).toEqual(['move-a', 'move-b']),
    );
    expect(screen.getByText('Move order updated.')).toBeTruthy();
  });

  it('reorders Party members, renames with a form, and releases with confirmation', async () => {
    const facts = menuFacts();
    const game = menuGame(facts);
    const harness = await renderMenuApp({
      party: [
        gameInstance(game, { id: 'mon-1', speciesId: 'species-a' }),
        gameInstance(game, { id: 'mon-2', speciesId: 'species-b' }),
        gameInstance(game, { id: 'mon-3', speciesId: 'species-c' }),
      ],
    });
    const dialog = await openScreen('Party', 'Party');
    const first = dialog.querySelector('[data-instance-id="mon-1"]') as HTMLElement;
    const last = dialog.querySelector('[data-instance-id="mon-3"]') as HTMLElement;
    expect(within(first).queryByRole('button', { name: 'Move up' })).toBeNull();
    expect(within(first).getByRole('button', { name: 'Move down' })).toBeTruthy();
    expect(within(last).queryByRole('button', { name: 'Move down' })).toBeNull();
    fireEvent.click(within(first).getByRole('button', { name: 'Move down' }));
    await waitFor(() =>
      expect(
        harness.controller.store
          .getState()
          .save!.party.instances.map((instance) => instance.id),
      ).toEqual(['mon-2', 'mon-1', 'mon-3']),
    );
    expect(screen.getByText('Party order updated.')).toBeTruthy();

    const renamedMon = dialog.querySelector(
      '[data-instance-id="mon-1"]',
    ) as HTMLElement;
    fireEvent.click(within(renamedMon).getByRole('button', { name: 'Rename' }));
    const renameForm = within(renamedMon).getByRole('form', {
      name: 'Rename Species A',
    });
    const nickname = within(renameForm).getByLabelText(
      'Nickname for Species A',
    ) as HTMLInputElement;
    expect(nickname.value).toBe('');
    expect(document.activeElement).toBe(nickname);
    fireEvent.change(nickname, { target: { value: 'Mochi' } });
    fireEvent.submit(renameForm);
    await waitFor(() =>
      expect(
        harness.controller.store
          .getState()
          .save!.party.instances.find((instance) => instance.id === 'mon-1')!
          .nickname,
      ).toBe('Mochi'),
    );
    expect(screen.getByText('Pokémon renamed.')).toBeTruthy();

    const clearMon = dialog.querySelector(
      '[data-instance-id="mon-1"]',
    ) as HTMLElement;
    fireEvent.click(within(clearMon).getByRole('button', { name: 'Rename' }));
    const clearForm = within(clearMon).getByRole('form', {
      name: 'Rename Mochi',
    });
    const clearInput = within(clearForm).getByLabelText(
      'Nickname for Mochi',
    ) as HTMLInputElement;
    expect(clearInput.value).toBe('Mochi');
    fireEvent.change(clearInput, { target: { value: '   ' } });
    fireEvent.submit(clearForm);
    await waitFor(() =>
      expect(
        harness.controller.store
          .getState()
          .save!.party.instances.find((instance) => instance.id === 'mon-1')!
          .nickname,
      ).toBeNull(),
    );

    const releaseMon = dialog.querySelector(
      '[data-instance-id="mon-2"]',
    ) as HTMLElement;
    fireEvent.click(
      within(releaseMon).getByRole('button', { name: 'Release' }),
    );
    const confirm = within(releaseMon).getByRole('alertdialog');
    expect(
      within(confirm).getByRole('heading', { name: 'Release Species B?' }),
    ).toBeTruthy();
    expect(document.activeElement).toBe(
      within(confirm).getByRole('button', { name: 'Cancel' }),
    );
    fireEvent.click(within(confirm).getByRole('button', { name: 'Cancel' }));
    expect(
      harness.controller.store
        .getState()
        .save!.party.instances.some((instance) => instance.id === 'mon-2'),
    ).toBe(true);

    fireEvent.click(
      within(releaseMon).getByRole('button', { name: 'Release' }),
    );
    fireEvent.click(
      within(within(releaseMon).getByRole('alertdialog')).getByRole('button', {
        name: 'Release Pokémon',
      }),
    );
    await waitFor(() =>
      expect(
        harness.controller.store
          .getState()
          .save!.party.instances.map((instance) => instance.id),
      ).toEqual(['mon-1', 'mon-3']),
    );
    expect(screen.getByText('Pokémon released.')).toBeTruthy();
  });

  it('disables release for a Legendary or Mythical Party member with a reason', async () => {
    const facts = menuFacts();
    const game = menuGame(facts);
    const harness = await renderMenuApp({
      party: [
        gameInstance(game, { id: 'unique-1', speciesId: 'unique-a', level: 20 }),
        gameInstance(game, { id: 'mon-2', speciesId: 'species-b' }),
      ],
    });
    const dialog = await openScreen('Party', 'Party');
    const unique = dialog.querySelector(
      '[data-instance-id="unique-1"]',
    ) as HTMLElement;
    const release = within(unique).getByRole('button', { name: 'Release' });
    expect(release.hasAttribute('disabled')).toBe(true);
    const reasonId = release.getAttribute('aria-describedby');
    expect(reasonId).not.toBeNull();
    expect(document.getElementById(reasonId!)?.textContent).toBe(
      'Legendary and Mythical Pokémon cannot be released.',
    );
    expect(within(unique).queryByRole('alertdialog')).toBeNull();
    expect(
      harness.controller.store
        .getState()
        .save!.party.instances.some((instance) => instance.id === 'unique-1'),
    ).toBe(true);
    expect(harness.controller.store.getState().error).toBeNull();
  });
});

describe('Bag screen', () => {
  it('unwinds one level from a Bag tray and returns focus to the opener', async () => {
    const harness = await renderMenuApp();
    const dialog = await openScreen('Bag', 'Bag');
    const potionRow = dialog.querySelector(
      '[data-item-id="potion"]',
    ) as HTMLElement;
    const use = within(potionRow).getByRole('button', { name: 'Use' });
    use.focus();
    fireEvent.click(use);
    expect(within(potionRow).getByLabelText('Use Potion on')).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() =>
      expect(within(potionRow).queryByLabelText('Use Potion on')).toBeNull(),
    );
    expect(screen.getByRole('dialog', { name: 'Bag' })).toBeTruthy();
    expect(harness.controller.store.getState().screen).toBe('bag');
    expect(document.activeElement).toBe(use);
    fireEvent.keyDown(document, { key: 'Escape' });
    await screen.findByRole('dialog', { name: 'Paused' });
  });

  it('lists the slice pockets and supports use, give, and toss with disabled reasons', async () => {
    const harness = await renderMenuApp();
    const dialog = await openScreen('Bag', 'Bag');
    expect(dialog.querySelectorAll('.pw-item-icon').length).toBeGreaterThan(0);
    const potionIcon = dialog.querySelector(
      '[data-item-id="potion"] .pw-item-icon',
    ) as HTMLElement;
    expect(potionIcon.style.backgroundImage).toContain(
      '/test-item-icons/potion.png',
    );
    expect(potionIcon.style.backgroundPosition).toBe('center center');
    for (const heading of ['Medicine', 'Balls', 'Items', 'Key items']) {
      expect(within(dialog).getByRole('heading', { name: heading })).toBeTruthy();
    }
    const keyRow = dialog.querySelector('[data-item-id="pokedex"]') as HTMLElement;
    const keyUse = within(keyRow).getByRole('button', { name: 'Use' });
    expect(keyUse.hasAttribute('disabled')).toBe(true);
    expect(within(keyRow).getByRole('button', { name: 'Give' }).hasAttribute('disabled')).toBe(true);
    expect(within(keyRow).getByRole('button', { name: 'Toss' }).hasAttribute('disabled')).toBe(true);
    expect(within(keyRow).getAllByText('Key items cannot be used, given, or tossed here.')).toHaveLength(3);

    const attackRow = dialog.querySelector('[data-item-id="x-attack"]') as HTMLElement;
    expect(within(attackRow).getByRole('button', { name: 'Use' }).hasAttribute('disabled')).toBe(true);
    expect(within(attackRow).getByText('This item has no effect outside battle.')).toBeTruthy();
    const ballRow = dialog.querySelector('[data-item-id="poke-ball"]') as HTMLElement;
    expect(within(ballRow).getByRole('button', { name: 'Use' }).hasAttribute('disabled')).toBe(true);
    expect(within(ballRow).getByText('Use this ball in battle.')).toBeTruthy();

    const potionRow = dialog.querySelector('[data-item-id="potion"]') as HTMLElement;
    fireEvent.click(within(potionRow).getByRole('button', { name: 'Use' }));
    const useTray = within(potionRow).getByLabelText('Use Potion on');
    fireEvent.click(within(useTray).getByRole('button', { name: 'Species A' }));
    await waitFor(() =>
      expect(
        harness.controller.store.getState().save!.party.instances[0]!.currentHp,
      ).toBe(21),
    );

    fireEvent.click(within(potionRow).getByRole('button', { name: 'Toss' }));
    const tossTray = within(potionRow).getByRole('alertdialog');
    fireEvent.change(within(tossTray).getByLabelText('Toss quantity for Potion'), {
      target: { value: '2' },
    });
    fireEvent.click(within(tossTray).getByRole('button', { name: 'Confirm toss' }));
    await waitFor(() =>
      expect(
        harness.controller.store
          .getState()
          .save!.bag.items.find((s) => s.itemId === 'potion'),
      ).toBeUndefined(),
    );

    const leftoversRow = dialog.querySelector('[data-item-id="leftovers"]') as HTMLElement;
    fireEvent.click(within(leftoversRow).getByRole('button', { name: 'Give' }));
    const giveTray = within(leftoversRow).getByLabelText('Give Leftovers to');
    fireEvent.click(within(giveTray).getByRole('button', { name: 'Species A' }));
    await waitFor(() =>
      expect(
        harness.controller.store.getState().save!.party.instances[0]!.heldItemId,
      ).toBe('leftovers'),
    );
  });

  it('falls back to the shared item-icon sheet when an item has no per-item entry', async () => {
    const sheetOnly: MenuCatalog = {
      ...testMenuCatalog(),
      itemIconUrls: {},
    };
    const harness = await renderMenuApp({ menu: sheetOnly });
    void harness;
    const dialog = await openScreen('Bag', 'Bag');
    const potionIcon = dialog.querySelector(
      '[data-item-id="potion"] .pw-item-icon',
    ) as HTMLElement;
    expect(potionIcon.style.backgroundImage).toContain('/test-item-icons.png');
    expect(potionIcon.style.backgroundPosition).toBe('0px 0px');
  });
});

describe('Storage screen', () => {
  it('supports deposit, withdraw, move, new box, and summaries', async () => {
    const harness = await renderMenuApp();
    const dialog = await openScreen('Storage', 'Storage');
    const mon = dialog.querySelector('[data-instance-id="mon-1"]') as HTMLElement;
    fireEvent.click(within(mon).getByRole('button', { name: 'Deposit Species A' }));
    await waitFor(() => {
      const save = harness.controller.store.getState().save!;
      expect(save.party.instances).toHaveLength(1);
      expect(save.boxes.boxes[0]!.instances).toHaveLength(2);
    });

    fireEvent.click(within(dialog).getByRole('button', { name: 'New box' }));
    await waitFor(() =>
      expect(harness.controller.store.getState().save!.boxes.boxes).toHaveLength(2),
    );

    const boxed = dialog.querySelector('[data-instance-id="boxed-1"]') as HTMLElement;
    expect(within(boxed).getByText('Summary')).toBeTruthy();
    fireEvent.click(within(boxed).getByRole('button', { name: 'Move to Box 2' }));
    await waitFor(() => {
      const boxes = harness.controller.store.getState().save!.boxes.boxes;
      expect(boxes[1]!.instances.map((i) => i.id)).toEqual(['boxed-1']);
      expect(boxes[0]!.instances.some((i) => i.id === 'boxed-1')).toBe(false);
    });

    const withdraw = screen.getByRole('button', { name: 'Withdraw Species C' });
    fireEvent.click(withdraw);
    await waitFor(() => {
      const save = harness.controller.store.getState().save!;
      expect(save.party.instances.map((i) => i.id)).toContain('boxed-1');
    });
  });

  it('refuses withdraw with a full party and explains why', async () => {
    const facts = menuFacts();
    const game = menuGame(facts);
    const party = ['mon-1', 'mon-2', 'mon-3', 'mon-4', 'mon-5', 'mon-6'].map((id) =>
      gameInstance(game, { id, speciesId: 'species-a' }),
    );
    const harness = await renderMenuApp({ party, openPause: false });
    harness.controller.dispatch({ type: 'menu.open' });
    await screen.findByRole('dialog', { name: 'Paused' });
    const dialog = await openScreen('Storage', 'Storage');
    const withdraw = within(dialog).getByRole('button', { name: 'Withdraw Species C' });
    expect(withdraw.hasAttribute('disabled')).toBe(true);
    expect(within(dialog).getByText('The party is full. Deposit a party Pokémon first.')).toBeTruthy();
  });

  it('searches Storage by name and species while keeping saved indexes for moves', async () => {
    const facts = menuFacts();
    const game = menuGame(facts);
    const harness = await renderMenuApp({
      boxed: [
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
    });
    const dialog = await openScreen('Storage', 'Storage');
    const search = within(dialog).getByLabelText(
      'Search Storage',
    ) as HTMLInputElement;
    fireEvent.change(search, { target: { value: 'nib' } });
    expect(within(dialog).getByText('1 of 3 Pokémon in boxes')).toBeTruthy();
    expect(
      dialog.querySelector('[data-instance-id="boxed-2"]'),
    ).not.toBeNull();
    expect(dialog.querySelector('[data-instance-id="boxed-1"]')).toBeNull();
    expect(dialog.querySelector('[data-box-id="box-2"]')).toBeNull();

    const matched = dialog.querySelector(
      '[data-instance-id="boxed-2"]',
    ) as HTMLElement;
    fireEvent.click(within(matched).getByRole('button', { name: 'Move up' }));
    await waitFor(() =>
      expect(
        harness.controller.store
          .getState()
          .save!.boxes.boxes[0]!.instances.map((instance) => instance.id),
      ).toEqual(['boxed-2', 'boxed-1']),
    );

    fireEvent.change(search, { target: { value: 'zzz' } });
    expect(within(dialog).getByText('0 of 3 Pokémon in boxes')).toBeTruthy();
    expect(
      within(dialog).getByText('No Pokémon in Storage match “zzz”.'),
    ).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Clear search' }));
    expect(search.value).toBe('');
    expect(
      dialog.querySelector('[data-instance-id="boxed-1"]'),
    ).not.toBeNull();
    expect(
      dialog.querySelector('[data-instance-id="boxed-3"]'),
    ).not.toBeNull();
  });

  it('renames Storage boxes and Pokémon with confirmed forms', async () => {
    const facts = menuFacts();
    const game = menuGame(facts);
    const harness = await renderMenuApp({
      boxed: [[gameInstance(game, { id: 'boxed-1', speciesId: 'species-c' })]],
    });
    const dialog = await openScreen('Storage', 'Storage');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Rename box' }));
    expect(
      within(dialog).getByRole('heading', { name: 'Rename box Box 1' }),
    ).toBeTruthy();
    const boxName = within(dialog).getByLabelText(
      'Box name',
    ) as HTMLInputElement;
    expect(boxName.value).toBe('Box 1');
    fireEvent.change(boxName, { target: { value: 'Friends' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save name' }));
    await waitFor(() =>
      expect(
        harness.controller.store.getState().save!.boxes.boxes[0]!.name,
      ).toBe('Friends'),
    );
    expect(screen.getByText('Box renamed.')).toBeTruthy();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Rename box' }));
    const badBoxName = within(dialog).getByLabelText(
      'Box name',
    ) as HTMLInputElement;
    fireEvent.change(badBoxName, { target: { value: '   ' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save name' }));
    await waitFor(() =>
      expect(harness.controller.store.getState().error?.code).toBe(
        'error.box-name-invalid',
      ),
    );
    expect(
      screen.getByText(
        'That box name is not valid. Use 1–12 letters, digits, spaces, or basic punctuation.',
      ),
    ).toBeTruthy();
    expect(
      harness.controller.store.getState().save!.boxes.boxes[0]!.name,
    ).toBe('Friends');

    const mon = dialog.querySelector(
      '[data-instance-id="boxed-1"]',
    ) as HTMLElement;
    fireEvent.click(within(mon).getByRole('button', { name: 'Rename' }));
    const renameForm = within(mon).getByRole('form', {
      name: 'Rename Species C',
    });
    const nickname = within(renameForm).getByLabelText(
      'Nickname for Species C',
    ) as HTMLInputElement;
    expect(document.activeElement).toBe(nickname);
    fireEvent.change(nickname, { target: { value: 'Mochi' } });
    fireEvent.click(
      within(renameForm).getByRole('button', { name: 'Save name' }),
    );
    await waitFor(() =>
      expect(
        harness.controller.store.getState().save!.boxes.boxes[0]!
          .instances[0]!.nickname,
      ).toBe('Mochi'),
    );
    expect(screen.getByText('Pokémon renamed.')).toBeTruthy();
  });

  it('releases an ordinary Storage Pokémon and disables unique release with a reason', async () => {
    const facts = menuFacts();
    const game = menuGame(facts);
    const harness = await renderMenuApp({
      boxed: [
        [
          gameInstance(game, { id: 'boxed-1', speciesId: 'species-b' }),
          gameInstance(game, { id: 'unique-boxed', speciesId: 'unique-a' }),
        ],
      ],
    });
    const dialog = await openScreen('Storage', 'Storage');
    const normal = dialog.querySelector(
      '[data-instance-id="boxed-1"]',
    ) as HTMLElement;
    fireEvent.click(within(normal).getByRole('button', { name: 'Release' }));
    fireEvent.click(
      within(within(normal).getByRole('alertdialog')).getByRole('button', {
        name: 'Release Pokémon',
      }),
    );
    await waitFor(() =>
      expect(
        harness.controller.store
          .getState()
          .save!.boxes.boxes[0]!.instances.map((instance) => instance.id),
      ).toEqual(['unique-boxed']),
    );
    expect(screen.getByText('Pokémon released.')).toBeTruthy();

    const unique = dialog.querySelector(
      '[data-instance-id="unique-boxed"]',
    ) as HTMLElement;
    const release = within(unique).getByRole('button', { name: 'Release' });
    expect(release.hasAttribute('disabled')).toBe(true);
    const reasonId = release.getAttribute('aria-describedby');
    expect(reasonId).not.toBeNull();
    expect(document.getElementById(reasonId!)?.textContent).toBe(
      'Legendary and Mythical Pokémon cannot be released.',
    );
    expect(within(unique).queryByRole('alertdialog')).toBeNull();
    expect(
      harness.controller.store
        .getState()
        .save!.boxes.boxes[0]!.instances.some(
          (instance) => instance.id === 'unique-boxed',
        ),
    ).toBe(true);
    expect(harness.controller.store.getState().error).toBeNull();
  });
});

describe('Settings screen', () => {
  it('offers Controls, Audio, Accessibility, Battle, and Offline sections with the accepted defaults', async () => {
    await renderMenuApp({ seed: false });
    const settingsButton = screen.getByRole('button', { name: 'Settings' });
    expect(settingsButton).toBeTruthy();
    fireEvent.click(settingsButton);
    const dialog = await screen.findByRole('dialog', { name: 'Settings' });
    for (const heading of [
      'Controls',
      'Audio',
      'Accessibility',
      'Battle',
      'Offline',
    ]) {
      expect(within(dialog).getByRole('heading', { name: heading })).toBeTruthy();
    }
    expect(
      (within(dialog).getByLabelText('Text scale') as HTMLSelectElement).value,
    ).toBe('100');
    expect(
      (within(dialog).getByLabelText('Text speed') as HTMLSelectElement).value,
    ).toBe('normal');
    expect(
      (within(dialog).getByLabelText('Auto-advance') as HTMLSelectElement)
        .value,
    ).toBe('off');
    expect(
      (within(dialog).getByLabelText('Reduced motion') as HTMLInputElement)
        .checked,
    ).toBe(false);
    expect(
      (within(dialog).getByLabelText('Stronger hints') as HTMLInputElement)
        .checked,
    ).toBe(false);
    expect(
      (
        within(dialog).getByLabelText(
          'Show tutorial prompts',
        ) as HTMLInputElement
      ).checked,
    ).toBe(true);
    expect(
      (within(dialog).getByLabelText('Battle style') as HTMLSelectElement)
        .value,
    ).toBe('shift');
    expect(
      Array.from(
        (within(dialog).getByLabelText('Text scale') as HTMLSelectElement)
          .options,
      ).map((option) => option.textContent),
    ).toEqual(['100%', '125%', '150%', '200%']);
    expect(
      Array.from(
        (within(dialog).getByLabelText('Battle style') as HTMLSelectElement)
          .options,
      ).map((option) => option.textContent),
    ).toEqual(['Shift', 'Set']);
    expect(within(dialog).queryByText(/difficulty/i)).toBeNull();
    expect(within(dialog).queryByText(/language/i)).toBeNull();
    expect(
      dialog.querySelector('[data-settings-section="controls"]'),
    ).not.toBeNull();
    expect(
      dialog.querySelector('[data-settings-slot="offline"]'),
    ).not.toBeNull();
  });

  it('keeps every essential Settings control present and operable at 200% text scale', async () => {
    const harness = await renderMenuApp({ seed: false });
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    const dialog = await screen.findByRole('dialog', { name: 'Settings' });
    fireEvent.change(within(dialog).getByLabelText('Text scale'), {
      target: { value: '200' },
    });
    await waitFor(() =>
      expect(document.documentElement.style.fontSize).toBe('200%'),
    );
    expect(
      harness.container
        .querySelector('.pw-app')
        ?.getAttribute('data-text-scale'),
    ).toBe('200');
    for (const heading of [
      'Controls',
      'Audio',
      'Accessibility',
      'Battle',
      'Offline',
    ]) {
      expect(within(dialog).getByRole('heading', { name: heading })).toBeTruthy();
    }
    const battleStyle = within(dialog).getByLabelText(
      'Battle style',
    ) as HTMLSelectElement;
    fireEvent.change(battleStyle, { target: { value: 'set' } });
    await waitFor(() =>
      expect(
        harness.controller.store.getState().deviceSettings.battle.style,
      ).toBe('set'),
    );
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Reset tutorials' }),
    );
    expect(
      (within(dialog).getByLabelText('Text scale') as HTMLSelectElement).value,
    ).toBe('200');
  });

  it('applies text scaling across the UI and persists accessibility, tutorial, and battle changes from the pause hub', async () => {
    const harness = await renderMenuApp();
    const saveBefore = JSON.stringify(harness.controller.store.getState().save);
    const dialog = await openScreen('Settings', 'Settings');
    const textScale = within(dialog).getByLabelText(
      'Text scale',
    ) as HTMLSelectElement;
    fireEvent.change(textScale, { target: { value: '150' } });
    await waitFor(() =>
      expect(
        harness.controller.store.getState().deviceSettings.accessibility
          .textScale,
      ).toBe(150),
    );
    const app = harness.container.querySelector('.pw-app');
    expect(app?.getAttribute('data-text-scale')).toBe('150');
    expect(document.documentElement.style.fontSize).toBe('150%');

    fireEvent.change(within(dialog).getByLabelText('Text speed'), {
      target: { value: 'fast' },
    });
    fireEvent.change(within(dialog).getByLabelText('Auto-advance'), {
      target: { value: 'normal' },
    });
    fireEvent.click(within(dialog).getByLabelText('Reduced motion'));
    fireEvent.click(within(dialog).getByLabelText('Stronger hints'));
    fireEvent.change(within(dialog).getByLabelText('Battle style'), {
      target: { value: 'set' },
    });
    harness.controller.dispatch({
      type: 'settings.setTutorials',
      patch: { dismissed: ['first-catch'] },
    });
    const tutorials = within(dialog).getByLabelText(
      'Show tutorial prompts',
    ) as HTMLInputElement;
    fireEvent.click(tutorials);
    expect(tutorials.checked).toBe(false);
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Reset tutorials' }),
    );

    await waitFor(() => {
      const settings = harness.controller.store.getState().deviceSettings;
      expect(settings).toMatchObject({
        dialogue: { textSpeed: 'fast', autoAdvance: 'normal' },
        accessibility: {
          textScale: 150,
          reducedMotion: true,
          strongerHints: true,
        },
        tutorials: { enabled: true, dismissed: [] },
        battle: { style: 'set' },
      });
    });
    await waitFor(async () => {
      const stored = await harness.memory.service.readDeviceSettings();
      expect(stored).toMatchObject({
        dialogue: { textSpeed: 'fast', autoAdvance: 'normal' },
        accessibility: {
          textScale: 150,
          reducedMotion: true,
          strongerHints: true,
        },
        tutorials: { enabled: true, dismissed: [] },
        battle: { style: 'set' },
      });
    });
    expect(JSON.stringify(harness.controller.store.getState().save)).toBe(
      saveBefore,
    );
  });

  it('shows the accepted audio defaults, consumes the audio port, and persists device settings', async () => {
    const harness = await renderMenuApp({ seed: false });
    const settingsButton = screen.getByRole('button', { name: 'Settings' });
    settingsButton.focus();
    fireEvent.click(settingsButton);
    const dialog = await screen.findByRole('dialog', { name: 'Settings' });
    const music = within(dialog).getByLabelText('Music') as HTMLInputElement;
    const sfx = within(dialog).getByLabelText('SFX') as HTMLInputElement;
    const cries = within(dialog).getByLabelText('Pokémon Cries') as HTMLInputElement;
    expect(music.value).toBe('70');
    expect(sfx.value).toBe('80');
    expect(cries.value).toBe('70');
    expect((within(dialog).getByLabelText('Mute all audio') as HTMLInputElement).checked).toBe(false);

    fireEvent.change(music, { target: { value: '40' } });
    fireEvent.click(within(dialog).getByLabelText('Mute all audio'));
    await waitFor(() => {
      expect(harness.controller.store.getState().deviceSettings.audio).toEqual({
        music: 0.4,
        sfx: 0.8,
        cries: 0.7,
        muted: true,
      });
    });
    expect(harness.audio.mix).toEqual({
      music: 0.4,
      sfx: 0.8,
      cries: 0.7,
      muted: true,
    });
    await waitFor(async () => {
      const stored = await harness.memory.service.readDeviceSettings();
      expect(stored.audio).toEqual({
        music: 0.4,
        sfx: 0.8,
        cries: 0.7,
        muted: true,
      });
    });
    expect(JSON.stringify(harness.controller.store.getState().save)).not.toContain('audio');

    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Settings' })).toBeNull(),
    );
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Settings' }),
    );
  });

  it('is reachable from the pause hub and unwinds back to the pause hub', async () => {
    await renderMenuApp();
    const dialog = await openScreen('Settings', 'Settings');
    expect(within(dialog).getByRole('heading', { name: 'Settings' })).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });
    await screen.findByRole('dialog', { name: 'Paused' });
  });
});

describe('Save screen and exit', () => {
  it('shows the current slot label and the last-saved time', async () => {
    await renderMenuApp();
    const dialog = await openScreen('Save', 'Save');
    expect(within(dialog).getByText('Slot 1')).toBeTruthy();
    expect(within(dialog).getByText(/Last saved/)).toBeTruthy();
  });

  it('saves now, exports, reports status, and exits without saving', async () => {
    const harness = await renderMenuApp();
    const dialog = await openScreen('Save', 'Save');
    const writesBefore = harness.memory.stored.get('slot-1')!.length;
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save Now' }));
    await waitFor(() => {
      expect(harness.controller.store.getState().saveStatus).toBe('saved');
      expect(harness.memory.stored.get('slot-1')!.length).toBe(writesBefore + 1);
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Export' }));
    await waitFor(() => expect(harness.downloads).toHaveLength(1));
    expect(harness.downloads[0]!.filename).toBe('pokeworld-save-slot-1.json');

    fireEvent.click(within(dialog).getByRole('button', { name: 'Exit to Title' }));
    const exit = await screen.findByRole('dialog', { name: 'Exit to Title' });
    fireEvent.click(within(exit).getByRole('button', { name: 'Exit without saving' }));
    await screen.findByRole('heading', { name: 'PokéWorld' });
    expect(harness.controller.store.getState().phase).toBe('title');
  });

  it('reports a failed save truthfully and retries the pending write', async () => {
    const harness = await renderMenuApp();
    const dialog = await openScreen('Save', 'Save');
    harness.memory.faults.writeFailure = 'quota';
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save Now' }));
    await waitFor(() =>
      expect(harness.controller.store.getState().saveStatus).toBe('failed'),
    );
    expect(
      screen.getByText('Save failed: storage is full. Your progress was not saved.'),
    ).toBeTruthy();
    expect(within(dialog).getByRole('button', { name: 'Retry save' })).toBeTruthy();
    harness.memory.faults.writeFailure = null;
    fireEvent.click(within(dialog).getByRole('button', { name: 'Retry save' }));
    await waitFor(() =>
      expect(harness.controller.store.getState().saveStatus).toBe('saved'),
    );
  });

  it('Save & Exit writes the journey before returning to the title', async () => {
    const harness = await renderMenuApp();
    const dialog = await openScreen('Save', 'Save');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Exit to Title' }));
    const exit = await screen.findByRole('dialog', { name: 'Exit to Title' });
    const writesBefore = harness.memory.stored.get('slot-1')!.length;
    fireEvent.click(within(exit).getByRole('button', { name: 'Save & Exit' }));
    await screen.findByRole('heading', { name: 'PokéWorld' });
    expect(harness.memory.stored.get('slot-1')!.length).toBe(writesBefore + 1);
    expect(harness.controller.store.getState().phase).toBe('title');
  });

  it('does not silently save menu changes when exiting without saving', async () => {
    const harness = await renderMenuApp();
    const party = await openScreen('Party', 'Party');
    const mon = party.querySelector('[data-instance-id="mon-1"]') as HTMLElement;
    fireEvent.click(within(mon).getByRole('button', { name: 'Use item' }));
    fireEvent.click(within(mon).getByRole('button', { name: 'Use Potion' }));
    await waitFor(() =>
      expect(harness.controller.store.getState().save!.party.instances[0]!.currentHp).toBe(21),
    );
    // The use tray is its own layer: the first Escape closes it, the second
    // unwinds the Party screen to the pause hub.
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() =>
      expect(document.querySelector('.pw-tray')).toBeNull(),
    );
    fireEvent.keyDown(document, { key: 'Escape' });
    await screen.findByRole('dialog', { name: 'Paused' });
    fireEvent.click(screen.getByRole('button', { name: 'Exit to Title' }));
    const exit = await screen.findByRole('dialog', { name: 'Exit to Title' });
    fireEvent.click(within(exit).getByRole('button', { name: 'Exit without saving' }));
    await screen.findByRole('heading', { name: 'PokéWorld' });
    harness.controller.dispatch({ type: 'slot.continue', slotId: 'slot-1' });
    await waitFor(() =>
      expect(harness.controller.store.getState().phase).toBe('overworld'),
    );
    const save = harness.controller.store.getState().save!;
    expect(save.party.instances[0]!.currentHp).toBe(5);
    expect(save.bag.items.find((s) => s.itemId === 'potion')?.quantity).toBe(3);
  });
});
