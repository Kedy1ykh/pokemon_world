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
  createSaveExportEnvelope,
  serializeSaveFile,
  validationIssue,
  type SaveSnapshotV1,
} from '@pokeworld/core';
import { renderUiApp, type UiHarness } from './support/ui-harness';
import {
  testCommittedSnapshot,
  testPendingSnapshot,
} from './support/snapshots';

afterEach(cleanup);

const EXPORTED_AT = '2026-01-03T00:00:00.000Z';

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

function exportText(name: string): string {
  return serializeSaveFile(
    createSaveExportEnvelope(testPendingSnapshot(name), EXPORTED_AT),
  );
}

function importFile(harness: UiHarness, text: string): void {
  const input = harness.container.querySelector('input[type="file"]');
  if (input === null) throw new Error('The import file input is missing.');
  const inputElement = input as HTMLInputElement;
  Object.defineProperty(inputElement, 'files', {
    configurable: true,
    value: [{ text: async () => text }],
  });
  fireEvent.change(inputElement);
}

describe('import save flow', () => {
  it('reads a chosen file, shows the file summary, and writes it as a new slot', async () => {
    const harness = await renderUiApp();
    await openSaveList();
    importFile(harness, exportText('Imported'));
    const dialog = await screen.findByRole('dialog', { name: 'Import Save' });
    expect(within(dialog).getByText('File summary')).toBeTruthy();
    expect(within(dialog).getByText('Imported')).toBeTruthy();
    expect(
      within(dialog).getByText('Import as a new save in Slot 1.'),
    ).toBeTruthy();
    expect(
      within(dialog).getByRole('button', { name: 'Import save' }),
    ).toBeTruthy();
    expect(document.activeElement).toBe(
      within(dialog).getByRole('heading', { name: 'Import Save' }),
    );
    expect(harness.memory.stored.size).toBe(0);

    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Import save' }),
    );
    await waitFor(() => expect(mainScreen(harness)).toBe('save-list'));
    await waitFor(() =>
      expect(
        within(slotCard(harness, 'slot-1')).getByText('Imported'),
      ).toBeTruthy(),
    );
    expect(harness.memory.stored.get('slot-1')).toHaveLength(1);
    expect(
      harness.memory.stored.get('slot-1')![0]!.snapshot.player.name,
    ).toBe('Imported');
    expect(harness.controller.store.getState().notice?.code).toBe(
      'notice.imported',
    );
    expect(document.activeElement).toBe(
      screen.getByRole('heading', { name: 'Saves' }),
    );
  });

  it('requires an explicit replacement choice when all three slots are full', async () => {
    const harness = await renderUiApp({
      beforeStart: async (memory) => {
        await memory.service.writeSnapshot(
          'slot-1',
          testCommittedSnapshot('Alpha'),
        );
        await memory.service.writeSnapshot(
          'slot-2',
          testCommittedSnapshot('Bravo'),
        );
        await memory.service.writeSnapshot(
          'slot-3',
          testCommittedSnapshot('Charlie'),
        );
      },
    });
    await openSaveList();
    importFile(harness, exportText('Imported'));
    const dialog = await screen.findByRole('dialog', { name: 'Import Save' });
    expect(
      within(dialog).getByText(
        'All three slots are full. Choose the save to replace:',
      ),
    ).toBeTruthy();
    const confirm = within(dialog).getByRole('button', {
      name: 'Import save',
    }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    const replaceSlotTwo = within(dialog).getByRole('radio', {
      name: /Replace Slot 2 — Bravo/,
    });
    fireEvent.click(replaceSlotTwo);
    expect(
      (
        screen.getByRole('button', {
          name: 'Import save',
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(false);
    fireEvent.click(
      screen.getByRole('button', { name: 'Import save' }),
    );
    await waitFor(() => expect(mainScreen(harness)).toBe('save-list'));
    await waitFor(() =>
      expect(
        within(slotCard(harness, 'slot-2')).getByText('Imported'),
      ).toBeTruthy(),
    );
    expect(
      harness.memory.stored.get('slot-2')![0]!.snapshot.player.name,
    ).toBe('Imported');
    expect(
      harness.memory.stored.get('slot-1')![0]!.snapshot.player.name,
    ).toBe('Alpha');
    expect(
      harness.memory.stored.get('slot-3')![0]!.snapshot.player.name,
    ).toBe('Charlie');
  });
});

describe('recovery flows', () => {
  it('falls back to the newest valid recovery snapshot and tells the player', async () => {
    let rejectCommitted = false;
    const harness = await renderUiApp({
      validate: (snapshot: SaveSnapshotV1) =>
        rejectCommitted && snapshot.chosenStarter !== null
          ? [
              validationIssue(
                'SAVE-TEST-REJECTED',
                'save',
                'Rejected committed snapshot.',
              ),
            ]
          : [],
      beforeStart: async (memory) => {
        await memory.service.writeSnapshot(
          'slot-1',
          testPendingSnapshot('Player'),
        );
        await memory.service.writeSnapshot(
          'slot-1',
          testCommittedSnapshot('Player'),
        );
        rejectCommitted = true;
      },
    });
    await openSaveList();
    const card = slotCard(harness, 'slot-1');
    expect(within(card).getByText('Recovery available')).toBeTruthy();
    expect(
      within(card).getByText(
        'The newest save is damaged. Continue loads the newest valid recovery copy.',
      ),
    ).toBeTruthy();
    expect(harness.memory.stored.get('slot-1')).toHaveLength(2);
    fireEvent.click(within(card).getByRole('button', { name: 'Continue' }));
    await screen.findByRole('heading', { name: 'Choose your starter' });
    expect(mainScreen(harness)).toBe('starter-select');
    expect(
      screen.getByText(
        'The latest save was damaged; the newest valid recovery copy was loaded.',
      ),
    ).toBeTruthy();
    expect(harness.controller.store.getState().save!.chosenStarter).toBeNull();
    expect(harness.memory.stored.get('slot-1')).toHaveLength(2);
  });

  it('offers raw export and a confirmed new game while preserving the bad data', async () => {
    let rejectAll = false;
    const harness = await renderUiApp({
      validate: () =>
        rejectAll
          ? [
              validationIssue(
                'SAVE-TEST-REJECTED',
                'save',
                'Rejected by the test validator.',
              ),
            ]
          : [],
      beforeStart: async (memory) => {
        await memory.service.writeSnapshot(
          'slot-1',
          testPendingSnapshot('Player'),
        );
        rejectAll = true;
      },
    });
    await openSaveList();
    const card = slotCard(harness, 'slot-1');
    expect(within(card).getByText('Recovery needed')).toBeTruthy();
    expect(
      within(card).getByText(
        'No saved copy could be validated. Open recovery to export the raw data.',
      ),
    ).toBeTruthy();
    fireEvent.click(within(card).getByRole('button', { name: 'Continue' }));
    const dialog = await screen.findByRole('alertdialog', {
      name: 'Recovery needed',
    });
    expect(document.activeElement).toBe(
      within(dialog).getByRole('heading', { name: 'Recovery needed' }),
    );
    expect(
      within(dialog).getByText(
        /No saved copy in this slot could be validated/,
      ),
    ).toBeTruthy();
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Export raw data' }),
    );
    await waitFor(() => expect(harness.downloads).toHaveLength(1));
    expect(harness.downloads[0]!.filename).toBe(
      'pokeworld-save-slot-1-raw.json',
    );
    const raw = JSON.parse(harness.downloads[0]!.text) as {
      format: string;
      snapshots: Record<string, unknown>;
    };
    expect(raw.format).toBe('pokeworld-save-raw');
    expect(Object.keys(raw.snapshots)).toHaveLength(1);
    expect(harness.memory.stored.get('slot-1')).toHaveLength(1);

    fireEvent.click(
      screen.getByRole('button', { name: 'Start a new game here' }),
    );
    const overwrite = await screen.findByRole('alertdialog', {
      name: 'Replace this save?',
    });
    expect(
      within(overwrite).getByText(
        /The damaged data in Slot 1 is removed when the new starter-pending save is written/,
      ),
    ).toBeTruthy();
    fireEvent.click(
      within(overwrite).getByRole('button', { name: 'Cancel' }),
    );
    await waitFor(() => expect(mainScreen(harness)).toBe('save-list'));
    expect(harness.memory.stored.get('slot-1')).toHaveLength(1);
    expect(harness.memory.stored.get('slot-1')![0]!.snapshot).toEqual(
      testPendingSnapshot('Player'),
    );
  });
});
