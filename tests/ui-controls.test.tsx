// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { DEFAULT_CONTROL_BINDINGS } from '@pokeworld/application';
import { renderUiApp, type UiHarness } from './support/ui-harness';

afterEach(cleanup);

async function openSettings(): Promise<{
  readonly harness: UiHarness;
  readonly dialog: HTMLElement;
}> {
  const harness = await renderUiApp();
  fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
  const dialog = await screen.findByRole('dialog', { name: 'Settings' });
  return { harness, dialog };
}

describe('Settings Controls editor', () => {
  it('lists every remappable action with its primary and optional alternate defaults', async () => {
    const { dialog } = await openSettings();
    const rows: readonly (readonly [string, string, string])[] = [
      ['move-up', 'Move up', 'W'],
      ['move-down', 'Move down', 'S'],
      ['move-left', 'Move left', 'A'],
      ['move-right', 'Move right', 'D'],
      ['run', 'Run', 'Left Shift'],
      ['interact', 'Interact', 'E'],
      ['confirm', 'Confirm', 'Enter'],
      ['cancel', 'Cancel', 'Esc'],
      ['menu', 'Menu', 'M'],
    ];
    for (const [action, label, primary] of rows) {
      const row = dialog.querySelector(`[data-control-row="${action}"]`);
      expect(row).not.toBeNull();
      expect(
        within(row as HTMLElement).getByRole('button', {
          name: `${label} primary binding: ${primary}`,
        }),
      ).toBeTruthy();
      expect(
        within(row as HTMLElement).getByRole('button', {
          name: new RegExp(`^${label} alternate binding:`),
        }),
      ).toBeTruthy();
    }
    expect(
      within(dialog).getByRole('button', {
        name: 'Interact alternate binding: Unbound',
      }),
    ).toBeTruthy();
    expect(
      within(dialog).getByRole('button', {
        name: 'Reset controls to defaults',
      }),
    ).toBeTruthy();
  });

  it('captures a key, updates the binding button and persisted device settings, and stays open', async () => {
    const { harness, dialog } = await openSettings();
    fireEvent.click(
      within(dialog).getByRole('button', {
        name: 'Interact primary binding: E',
      }),
    );
    expect(
      within(dialog).getByText(
        'Press a key for Interact primary binding, or Esc to cancel.',
      ),
    ).toBeTruthy();
    fireEvent.keyDown(document, { key: 'f', code: 'KeyF' });
    await waitFor(() =>
      expect(
        harness.controller.store.getState().deviceSettings.controls.interact
          .primary,
      ).toBe('KeyF'),
    );
    await waitFor(() =>
      expect(
        within(dialog).getByRole('button', {
          name: 'Interact primary binding: F',
        }),
      ).toBeTruthy(),
    );
    expect(screen.getByRole('dialog', { name: 'Settings' })).toBeTruthy();
    await waitFor(async () => {
      const stored = await harness.memory.service.readDeviceSettings();
      expect(stored.controls.interact.primary).toBe('KeyF');
    });
  });

  it('reports a conflict against another assigned binding and leaves the old binding intact', async () => {
    const { harness, dialog } = await openSettings();
    fireEvent.click(
      within(dialog).getByRole('button', {
        name: 'Move up primary binding: W',
      }),
    );
    fireEvent.keyDown(document, { key: 's', code: 'KeyS' });
    const alert = await within(dialog).findByRole('alert');
    expect(alert.textContent).toContain('S is already assigned to Move down');
    expect(harness.controller.store.getState().deviceSettings.controls['move-up']).toEqual(
      DEFAULT_CONTROL_BINDINGS['move-up'],
    );
    expect(
      within(dialog).getByRole('button', {
        name: 'Move up primary binding: W',
      }),
    ).toBeTruthy();
    expect(screen.getByRole('dialog', { name: 'Settings' })).toBeTruthy();
  });

  it('reports fixed browser aliases as reserved and leaves the old binding intact', async () => {
    const { harness, dialog } = await openSettings();
    fireEvent.click(
      within(dialog).getByRole('button', {
        name: 'Interact primary binding: E',
      }),
    );
    fireEvent.keyDown(document, { key: 'Tab', code: 'Tab' });
    const alert = await within(dialog).findByRole('alert');
    expect(alert.textContent).toContain('Tab is reserved');
    expect(harness.controller.store.getState().deviceSettings.controls.interact).toEqual(
      DEFAULT_CONTROL_BINDINGS.interact,
    );
    expect(
      within(dialog).getByRole('button', {
        name: 'Interact primary binding: E',
      }),
    ).toBeTruthy();
  });

  it('clears an optional alternate binding without resetting the rest', async () => {
    const { harness, dialog } = await openSettings();
    fireEvent.click(
      within(dialog).getByRole('button', {
        name: 'Move up alternate binding: Arrow Up',
      }),
    );
    fireEvent.keyDown(document, { key: 'r', code: 'KeyR' });
    await waitFor(() =>
      expect(
        harness.controller.store.getState().deviceSettings.controls['move-up']
          .alternate,
      ).toBe('KeyR'),
    );
    fireEvent.click(
      within(dialog).getByRole('button', {
        name: 'Clear Move up alternate binding',
      }),
    );
    await waitFor(() =>
      expect(
        harness.controller.store.getState().deviceSettings.controls['move-up']
          .alternate,
      ).toBeNull(),
    );
    await waitFor(() =>
      expect(
        within(dialog).getByRole('button', {
          name: 'Move up alternate binding: Unbound',
        }),
      ).toBeTruthy(),
    );
    expect(
      harness.controller.store.getState().deviceSettings.controls.interact,
    ).toEqual(DEFAULT_CONTROL_BINDINGS.interact);
  });

  it('cancels capture with Esc without closing Settings', async () => {
    const { harness, dialog } = await openSettings();
    fireEvent.click(
      within(dialog).getByRole('button', {
        name: 'Move up primary binding: W',
      }),
    );
    fireEvent.keyDown(document, { key: 'Escape', code: 'Escape' });
    await waitFor(() =>
      expect(
        within(dialog).getByRole('button', {
          name: 'Move up primary binding: W',
        }),
      ).toBeTruthy(),
    );
    expect(screen.getByRole('dialog', { name: 'Settings' })).toBeTruthy();
    expect(harness.controller.store.getState().deviceSettings.controls).toEqual(
      DEFAULT_CONTROL_BINDINGS,
    );
  });

  it('resets every binding to the accepted defaults', async () => {
    const { harness, dialog } = await openSettings();
    fireEvent.click(
      within(dialog).getByRole('button', {
        name: 'Interact primary binding: E',
      }),
    );
    fireEvent.keyDown(document, { key: 'f', code: 'KeyF' });
    await waitFor(() =>
      expect(
        harness.controller.store.getState().deviceSettings.controls.interact
          .primary,
      ).toBe('KeyF'),
    );
    fireEvent.click(
      within(dialog).getByRole('button', {
        name: 'Reset controls to defaults',
      }),
    );
    await waitFor(() =>
      expect(
        harness.controller.store.getState().deviceSettings.controls,
      ).toEqual(DEFAULT_CONTROL_BINDINGS),
    );
    await waitFor(() =>
      expect(
        within(dialog).getByRole('button', {
          name: 'Interact primary binding: E',
        }),
      ).toBeTruthy(),
    );
  });
});
