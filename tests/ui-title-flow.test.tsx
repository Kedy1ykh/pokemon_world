// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { parseSaveExport } from '@pokeworld/core';
import { renderUiApp, type UiHarness } from './support/ui-harness';
import {
  testCommittedSnapshot,
  testPendingSnapshot,
} from './support/snapshots';
import { testStarterCatalog } from './support/save-facts';

afterEach(cleanup);

function mainScreen(harness: UiHarness): string | null {
  return (
    harness.container.querySelector('main')?.getAttribute('data-screen') ?? null
  );
}

function slotCard(harness: UiHarness, slotId: string): HTMLElement {
  const card = harness.container.querySelector(`[data-slot-id="${slotId}"]`);
  if (card === null) throw new Error(`Slot card ${slotId} is not rendered.`);
  return card as HTMLElement;
}

async function openSaveList(): Promise<void> {
  fireEvent.click(screen.getByRole('button', { name: 'Play' }));
  await screen.findByRole('heading', { name: 'Saves' });
}

async function openNewGame(
  harness: UiHarness,
  slotId = 'slot-1',
): Promise<void> {
  const button = within(slotCard(harness, slotId)).getByRole('button', {
    name: 'New Game',
  });
  button.focus();
  fireEvent.click(button);
  await waitFor(() =>
    expect(
      harness.container
        .querySelector('main')
        ?.getAttribute('data-screen'),
    ).toBe('name-entry'),
  );
}

async function render(): Promise<UiHarness> {
  return await renderUiApp();
}

async function createPendingSave(name = 'Ash'): Promise<void> {
  const input = screen.getByLabelText('Player name');
  fireEvent.change(input, { target: { value: name } });
  fireEvent.click(screen.getByRole('button', { name: 'Create save' }));
  await screen.findByRole('heading', { name: 'Choose your starter' });
}

async function openStarterSelect(harness: UiHarness): Promise<void> {
  await openSaveList();
  await openNewGame(harness);
  await createPendingSave();
}

describe('title and save list', () => {
  it('shows the title, empty slots, name entry, the six candidates, and the handoff route', async () => {
    const harness = await render();
    expect(mainScreen(harness)).toBe('title');
    const play = screen.getByRole('button', {
      name: 'Play',
    }) as HTMLButtonElement;
    expect(play.disabled).toBe(false);
    expect(document.activeElement).toBe(play);

    await openSaveList();
    expect(mainScreen(harness)).toBe('save-list');
    expect(document.activeElement).toBe(
      screen.getByRole('heading', { name: 'Saves' }),
    );
    for (const slotId of ['slot-1', 'slot-2', 'slot-3']) {
      const card = slotCard(harness, slotId);
      expect(within(card).getByText('Empty')).toBeTruthy();
      expect(
        within(card).getByRole('button', { name: 'New Game' }),
      ).toBeTruthy();
    }

    const newGame = within(slotCard(harness, 'slot-1')).getByRole('button', {
      name: 'New Game',
    });
    newGame.focus();
    fireEvent.click(newGame);
    await waitFor(() => expect(mainScreen(harness)).toBe('name-entry'));
    const dialog = screen.getByRole('dialog', { name: 'New Game' });
    const input = within(dialog).getByLabelText(
      'Player name',
    ) as HTMLInputElement;
    expect(input.value).toBe('Player');
    expect(document.activeElement).toBe(input);
    fireEvent.change(input, { target: { value: 'Ash' } });
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Create save' }),
    );

    await screen.findByRole('heading', { name: 'Choose your starter' });
    expect(mainScreen(harness)).toBe('starter-select');
    expect(document.activeElement).toBe(
      screen.getByRole('heading', { name: 'Choose your starter' }),
    );
    expect(screen.getAllByRole('radio')).toHaveLength(6);
    for (const name of [
      'Species A',
      'Species B',
      'Species C',
      'Species D',
      'Species E',
      'Species F',
    ]) {
      expect(screen.getAllByRole('heading', { name }).length).toBeGreaterThan(
        0,
      );
    }
    const firstCard = harness.container.querySelector(
      '[data-species="species-a"]',
    ) as HTMLElement;
    expect(
      within(firstCard).getByRole('img', { name: 'Species A sprite' }),
    ).toBeTruthy();
    expect(within(firstCard).getByText('Types: Normal')).toBeTruthy();
    expect(within(firstCard).getByText('HP')).toBeTruthy();
    expect(
      within(firstCard).getByText(
        /Ability: Ability A · Nature: Adamant · Gender: Male/,
      ),
    ).toBeTruthy();
    expect(
      within(firstCard).getByText('Evolution preview'),
    ).toBeTruthy();
    expect(within(firstCard).getByText(/Species A Branch/)).toBeTruthy();
    expect(within(firstCard).getByText('Starting moves')).toBeTruthy();
    expect(
      within(firstCard).getByText('Move E — Normal, 25 PP'),
    ).toBeTruthy();
    const confirmButton = (): HTMLButtonElement =>
      screen.getByRole('button', {
        name: 'Confirm starter',
      }) as HTMLButtonElement;
    expect(confirmButton().disabled).toBe(true);
    const radio = within(firstCard).getByRole('radio', {
      name: 'Choose Species A',
    }) as HTMLInputElement;
    radio.focus();
    fireEvent.click(radio);
    expect(radio.checked).toBe(true);
    expect(confirmButton().disabled).toBe(false);
    fireEvent.change(screen.getByLabelText('Starter nickname (optional)'), {
      target: { value: ' Mochi ' },
    });
    fireEvent.click(confirmButton());

    await screen.findByRole('heading', { name: 'Starter chosen' });
    expect(mainScreen(harness)).toBe('handoff');
    expect(document.activeElement).toBe(
      screen.getByRole('heading', { name: 'Starter chosen' }),
    );
    expect(screen.getByText('Mochi')).toBeTruthy();
    expect(screen.getByText('Saved.')).toBeTruthy();
    const state = harness.controller.store.getState();
    expect(state.save?.chosenStarter?.speciesId).toBe('species-a');
    expect(state.save?.party.instances[0]?.nickname).toBe('Mochi');
    expect(state.save?.rivalStarter).not.toBeNull();
    expect(harness.memory.stored.get('slot-1')).toHaveLength(2);
  });

  it('returns to the save list with the starter-pending label and resumes the same six', async () => {
    const harness = await render();
    await openStarterSelect(harness);
    const firstSix = harness.controller.store
      .getState()
      .save!.starterRoll.candidates.map((candidate) => candidate.speciesId);
    fireEvent.click(screen.getByRole('button', { name: 'Back to saves' }));
    await screen.findByRole('heading', { name: 'Saves' });
    const card = slotCard(harness, 'slot-1');
    await within(card).findByText('Starter not chosen');
    expect(
      within(card).queryByRole('button', { name: 'New Game' }),
    ).toBeNull();
    fireEvent.click(within(card).getByRole('button', { name: 'Continue' }));
    await screen.findByRole('heading', { name: 'Choose your starter' });
    expect(
      screen.getAllByRole('radio').map((radio) => radio.getAttribute('value')),
    ).toEqual(firstSix);
  });
});

describe('new-game tutorial toggle', () => {
  it('defaults Show tutorial prompts on and changes device-level tutorials from naming', async () => {
    const harness = await render();
    await openSaveList();
    await openNewGame(harness);
    const toggle = screen.getByLabelText(
      'Show tutorial prompts',
    ) as HTMLInputElement;
    expect(toggle.checked).toBe(true);
    expect(
      harness.controller.store.getState().deviceSettings.tutorials.enabled,
    ).toBe(true);

    fireEvent.click(toggle);
    expect(toggle.checked).toBe(false);
    expect(
      harness.controller.store.getState().deviceSettings.tutorials.enabled,
    ).toBe(false);
    await waitFor(async () => {
      const stored = await harness.memory.service.readDeviceSettings();
      expect(stored.tutorials).toEqual({ enabled: false, dismissed: [] });
    });

    fireEvent.click(toggle);
    expect(toggle.checked).toBe(true);
    await waitFor(async () => {
      const stored = await harness.memory.service.readDeviceSettings();
      expect(stored.tutorials.enabled).toBe(true);
    });
  });
});

describe('keyboard and focus behavior', () => {
  it('traps Tab, unwinds one level with Escape, and restores focus to the opener', async () => {
    const harness = await render();
    await openSaveList();
    const backToTitle = screen.getByRole('button', { name: 'Back to title' });
    const lastSlotNewGame = within(slotCard(harness, 'slot-3')).getByRole(
      'button',
      { name: 'New Game' },
    );
    lastSlotNewGame.focus();
    fireEvent.keyDown(lastSlotNewGame, { key: 'Tab' });
    expect(document.activeElement).toBe(backToTitle);
    fireEvent.keyDown(backToTitle, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(lastSlotNewGame);

    const firstSlotNewGame = within(slotCard(harness, 'slot-1')).getByRole(
      'button',
      { name: 'New Game' },
    );
    firstSlotNewGame.focus();
    fireEvent.click(firstSlotNewGame);
    await waitFor(() => expect(mainScreen(harness)).toBe('name-entry'));
    expect(document.activeElement).toBe(screen.getByLabelText('Player name'));
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(mainScreen(harness)).toBe('save-list'));
    expect(document.activeElement).toBe(firstSlotNewGame);

    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(mainScreen(harness)).toBe('title'));
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Play' }),
    );
  });

  it('shows name validation errors and leaves the slot empty', async () => {
    const harness = await render();
    await openSaveList();
    await openNewGame(harness);
    const input = screen.getByLabelText('Player name');
    fireEvent.change(input, { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create save' }));
    expect(mainScreen(harness)).toBe('name-entry');
    expect(screen.getByRole('alert').textContent).toContain('Enter a name.');
    expect(harness.memory.stored.size).toBe(0);

    fireEvent.change(input, { target: { value: 'Ash@' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create save' }));
    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toContain(
        'Use Latin letters',
      ),
    );
    expect(harness.memory.stored.size).toBe(0);

    fireEvent.change(input, { target: { value: 'Ash' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create save' }));
    await screen.findByRole('heading', { name: 'Choose your starter' });
    expect(harness.memory.stored.get('slot-1')).toHaveLength(1);
  });
});

describe('truthful save failures and confirmations', () => {
  it('reports a failed write and retries the same six without rerolling', async () => {
    const harness = await render();
    await openSaveList();
    harness.memory.faults.writeFailure = 'quota';
    await openNewGame(harness);
    fireEvent.change(screen.getByLabelText('Player name'), {
      target: { value: 'Ash' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Create save' }));
    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toContain(
        'storage is full',
      ),
    );
    expect(mainScreen(harness)).toBe('name-entry');
    expect(harness.memory.stored.has('slot-1')).toBe(false);
    expect(
      screen.getByText('Not saved. Retry to save this new game.'),
    ).toBeTruthy();
    const roll =
      harness.controller.store.getState().pendingWrite!.snapshot.starterRoll;
    harness.memory.faults.writeFailure = null;
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await screen.findByRole('heading', { name: 'Choose your starter' });
    expect(harness.controller.store.getState().save!.starterRoll).toEqual(roll);
    expect(harness.memory.stored.get('slot-1')).toHaveLength(1);
  });

  it('requires explicit delete confirmation, offers export first, and restores focus', async () => {
    const harness = await renderUiApp({
      beforeStart: async (memory) => {
        await memory.service.writeSnapshot(
          'slot-1',
          testPendingSnapshot('Player'),
        );
      },
    });
    await openSaveList();
    const card = slotCard(harness, 'slot-1');
    expect(within(card).getByText('Starter not chosen')).toBeTruthy();
    expect(
      within(card).queryByRole('button', { name: 'New Game' }),
    ).toBeNull();
    const deleteButton = within(card).getByRole('button', { name: 'Delete' });
    deleteButton.focus();
    fireEvent.click(deleteButton);
    await waitFor(() => expect(mainScreen(harness)).toBe('confirm-delete'));
    const dialog = screen.getByRole('alertdialog', {
      name: 'Delete this save?',
    });
    expect(document.activeElement).toBe(
      screen.getByRole('heading', { name: 'Delete this save?' }),
    );
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Export this save' }),
    );
    await waitFor(() => expect(harness.downloads).toHaveLength(1));
    expect(harness.downloads[0]!.filename).toBe(
      'pokeworld-save-slot-1.json',
    );
    expect(
      parseSaveExport(JSON.parse(harness.downloads[0]!.text)).ok,
    ).toBe(true);
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(mainScreen(harness)).toBe('save-list'));
    expect(document.activeElement).toBe(deleteButton);
    expect(harness.memory.stored.get('slot-1')).toHaveLength(1);

    fireEvent.click(deleteButton);
    await waitFor(() => expect(mainScreen(harness)).toBe('confirm-delete'));
    fireEvent.click(screen.getByRole('button', { name: 'Delete save' }));
    await waitFor(() =>
      expect(harness.memory.stored.has('slot-1')).toBe(false),
    );
    await waitFor(() =>
      expect(
        within(slotCard(harness, 'slot-1')).getByRole('button', {
          name: 'New Game',
        }),
      ).toBeTruthy(),
    );
    expect(document.activeElement).toBe(
      screen.getByRole('heading', { name: 'Saves' }),
    );
  });

  it('requires explicit overwrite confirmation before naming the new game', async () => {
    const harness = await renderUiApp({
      beforeStart: async (memory) => {
        await memory.service.writeSnapshot(
          'slot-1',
          testCommittedSnapshot('Player'),
        );
      },
    });
    await openSaveList();
    const card = slotCard(harness, 'slot-1');
    expect(within(card).queryByText('Starter not chosen')).toBeNull();
    const newGame = within(card).getByRole('button', { name: 'New Game' });
    newGame.focus();
    fireEvent.click(newGame);
    await waitFor(() => expect(mainScreen(harness)).toBe('confirm-overwrite'));
    let dialog = screen.getByRole('alertdialog', {
      name: 'Replace this save?',
    });
    expect(
      within(dialog).getByText(
        /The save in Slot 1 and its recovery history are removed/,
      ),
    ).toBeTruthy();
    expect(
      within(dialog).getByRole('button', { name: 'Export this save' }),
    ).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(mainScreen(harness)).toBe('save-list'));
    expect(document.activeElement).toBe(newGame);
    expect(harness.memory.stored.get('slot-1')).toHaveLength(1);

    fireEvent.click(newGame);
    await waitFor(() => expect(mainScreen(harness)).toBe('confirm-overwrite'));
    dialog = screen.getByRole('alertdialog', { name: 'Replace this save?' });
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Replace and continue' }),
    );
    await waitFor(() => expect(mainScreen(harness)).toBe('name-entry'));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(mainScreen(harness)).toBe('save-list'));
    expect(harness.memory.stored.get('slot-1')).toHaveLength(1);
    expect(
      harness.memory.stored.get('slot-1')![0]!.snapshot.player.name,
    ).toBe('Player');
  });
});

describe('starter content and empty canonical moves', () => {
  it('keeps a candidate selectable when its canonical starting-move list is empty', async () => {
    const base = testStarterCatalog();
    const catalog = {
      ...base,
      speciesById: {
        ...base.speciesById,
        'species-a': {
          ...base.speciesById['species-a']!,
          startingMoves: [],
        },
      },
    };
    const harness = await renderUiApp({ catalog });
    await openStarterSelect(harness);
    const card = harness.container.querySelector(
      '[data-species="species-a"]',
    ) as HTMLElement;
    expect(
      within(card).getByText(
        'No level-up moves are learnable at level 5 in the latest canonical learnset.',
      ),
    ).toBeTruthy();
    const radio = within(card).getByRole('radio', {
      name: 'Choose Species A',
    }) as HTMLInputElement;
    fireEvent.click(radio);
    expect(radio.checked).toBe(true);
    expect(
      (
        screen.getByRole('button', {
          name: 'Confirm starter',
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(false);
  });
});
