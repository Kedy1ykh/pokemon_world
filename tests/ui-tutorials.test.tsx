// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { renderUiApp, type UiHarness } from './support/ui-harness';
import {
  FIRST_HOUR_TUTORIAL_CATALOG,
  selectDialogueView,
} from '@pokeworld/application';
import {
  TEST_HANDOFF_CONFIG,
  testDialogueCatalog,
} from './support/dialogue-fixtures';
import { testTutorialCatalog } from './support/tutorial-fixtures';
import { testWorld } from './support/world-fixtures';

afterEach(cleanup);

function mainScreen(harness: UiHarness): string | null {
  return (
    harness.container.querySelector('main')?.getAttribute('data-screen') ?? null
  );
}

async function openNaming(harness: UiHarness): Promise<void> {
  fireEvent.click(screen.getByRole('button', { name: 'Play' }));
  await screen.findByRole('heading', { name: 'Saves' });
  const slot = harness.container.querySelector(
    '[data-slot-id="slot-1"]',
  ) as HTMLElement;
  fireEvent.click(
    within(slot).getByRole('button', { name: 'New Game' }),
  );
  await waitFor(() => expect(mainScreen(harness)).toBe('name-entry'));
}

async function finishOnboarding(
  harness: UiHarness,
  options: { readonly showTutorials: boolean },
): Promise<void> {
  await openNaming(harness);
  const toggle = screen.getByLabelText(
    'Show tutorial prompts',
  ) as HTMLInputElement;
  if (toggle.checked !== options.showTutorials) fireEvent.click(toggle);
  fireEvent.change(screen.getByLabelText('Player name'), {
    target: { value: 'Ash' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Create save' }));
  await screen.findByRole('heading', { name: 'Choose your starter' });
  const card = harness.container.querySelector(
    '[data-species="species-a"]',
  ) as HTMLElement;
  fireEvent.click(
    within(card).getByRole('radio', { name: 'Choose Species A' }),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Confirm starter' }));
  await screen.findByRole('heading', { name: 'Starter chosen' });
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
  await screen.findByRole('heading', { name: 'The Hearthplain awaits' });
  expect(mainScreen(harness)).toBe('intro');
  await waitFor(() =>
    expect(document.activeElement).toBe(
      screen.getByRole('heading', { name: 'The Hearthplain awaits' }),
    ),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Begin' }));
  await waitFor(() =>
    expect(harness.controller.store.getState().phase).toBe('overworld'),
  );
}

async function openPause(harness: UiHarness): Promise<HTMLElement> {
  harness.controller.dispatch({ type: 'menu.open' });
  return await screen.findByRole('dialog', { name: 'Paused' });
}

function tutorialHarness(): Promise<UiHarness> {
  return renderUiApp({
    world: testWorld().catalog,
    tutorial: testTutorialCatalog(),
  });
}

function productionTutorialHarness(): Promise<UiHarness> {
  return renderUiApp({
    world: testWorld().catalog,
    tutorial: FIRST_HOUR_TUTORIAL_CATALOG,
  });
}

describe('tutorial callouts in the onboarding flow', () => {
  it('completes the intro handoff dialogue into the world with tutorials enabled', async () => {
    const harness = await renderUiApp({
      world: testWorld().catalog,
      dialogue: testDialogueCatalog(),
      handoff: TEST_HANDOFF_CONFIG,
      tutorial: testTutorialCatalog(),
    });
    await openNaming(harness);
    expect(
      (screen.getByLabelText('Show tutorial prompts') as HTMLInputElement)
        .checked,
    ).toBe(true);
    fireEvent.change(screen.getByLabelText('Player name'), {
      target: { value: 'Ash' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Create save' }));
    await screen.findByRole('heading', { name: 'Choose your starter' });
    const card = harness.container.querySelector(
      '[data-species="species-a"]',
    ) as HTMLElement;
    fireEvent.click(
      within(card).getByRole('radio', { name: 'Choose Species A' }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Confirm starter' }));
    await screen.findByRole('heading', { name: 'Starter chosen' });
    await waitFor(() =>
      expect(harness.controller.store.getState().dialogue).not.toBeNull(),
    );
    for (let guard = 0; guard < 20; guard += 1) {
      const view = selectDialogueView(harness.controller.store.getState());
      if (view === null) break;
      if (view.kind === 'line') {
        harness.controller.dispatch({ type: 'dialogue.advance' });
      } else {
        harness.controller.dispatch({
          type: 'dialogue.choose',
          optionIndex: 0,
        });
      }
    }
    await waitFor(() => {
      const state = harness.controller.store.getState();
      expect(state.dialogue).toBeNull();
      expect(state.handoffStage).toBe('ready');
      expect(state.busy).toBe(false);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await screen.findByRole('heading', { name: 'The Hearthplain awaits' });
    expect(mainScreen(harness)).toBe('intro');
    fireEvent.click(screen.getByRole('button', { name: 'Begin' }));
    await waitFor(() =>
      expect(harness.controller.store.getState().phase).toBe('overworld'),
    );
    const paused = await openPause(harness);
    const callout = await screen.findByRole('note', { name: 'Tutorial' });
    expect(paused.contains(callout)).toBe(true);
    expect(callout.getAttribute('data-tutorial-id')).toBe(
      'fixture-pause-hub',
    );
    harness.unmount();
  });

  it('shows a contextual callout, dismisses it individually, persists the dismissal, and resets', async () => {
    const harness = await tutorialHarness();
    await finishOnboarding(harness, { showTutorials: true });
    expect(screen.queryByRole('note', { name: 'Tutorial' })).toBeNull();

    const paused = await openPause(harness);
    const callout = await screen.findByRole('note', { name: 'Tutorial' });
    expect(within(callout).getByText('The pause hub')).toBeTruthy();
    expect(
      within(callout).getByText(/Open the pause hub for Party/),
    ).toBeTruthy();
    expect(callout.getAttribute('data-tutorial-id')).toBe(
      'fixture-pause-hub',
    );
    expect(callout.getAttribute('data-tutorial-moment')).toBe('pause-hub');
    expect(callout.getAttribute('data-tutorial-anchor')).toBe('pause');
    expect(paused.contains(callout)).toBe(true);

    const dismiss = within(callout).getByRole('button', {
      name: 'Dismiss tutorial: The pause hub',
    });
    dismiss.focus();
    expect(document.activeElement).toBe(dismiss);
    fireEvent.click(dismiss);
    await waitFor(() =>
      expect(screen.queryByRole('note', { name: 'Tutorial' })).toBeNull(),
    );
    expect(
      harness.controller.store.getState().deviceSettings.tutorials.dismissed,
    ).toEqual(['fixture-pause-hub']);
    await waitFor(async () => {
      const stored = await harness.memory.service.readDeviceSettings();
      expect(stored.tutorials.dismissed).toEqual(['fixture-pause-hub']);
    });

    // Closing and reopening the pause hub keeps the individual dismissal.
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Paused' })).toBeNull(),
    );
    await openPause(harness);
    expect(screen.queryByRole('note', { name: 'Tutorial' })).toBeNull();

    harness.controller.dispatch({ type: 'settings.resetTutorials' });
    const restored = await screen.findByRole('note', { name: 'Tutorial' });
    expect(restored.getAttribute('data-tutorial-id')).toBe('fixture-pause-hub');
    harness.unmount();
  });

  it('globally skips callouts from the New Game toggle', async () => {
    const harness = await tutorialHarness();
    await finishOnboarding(harness, { showTutorials: false });
    await openPause(harness);
    expect(screen.queryByRole('note', { name: 'Tutorial' })).toBeNull();
    expect(
      harness.controller.store.getState().deviceSettings.tutorials.enabled,
    ).toBe(false);
    harness.unmount();
  });

  it('hides callouts when Settings skips tutorials and restores them on reset', async () => {
    const harness = await tutorialHarness();
    await finishOnboarding(harness, { showTutorials: true });
    const paused = await openPause(harness);
    await screen.findByRole('note', { name: 'Tutorial' });

    fireEvent.click(
      within(paused).getByRole('button', { name: 'Settings' }),
    );
    const settings = await screen.findByRole('dialog', { name: 'Settings' });
    const toggle = within(settings).getByLabelText(
      'Show tutorial prompts',
    ) as HTMLInputElement;
    expect(toggle.checked).toBe(true);
    fireEvent.click(toggle);
    expect(toggle.checked).toBe(false);
    fireEvent.keyDown(document, { key: 'Escape' });
    await screen.findByRole('dialog', { name: 'Paused' });
    await waitFor(() =>
      expect(screen.queryByRole('note', { name: 'Tutorial' })).toBeNull(),
    );

    fireEvent.click(
      within(screen.getByRole('dialog', { name: 'Paused' })).getByRole(
        'button',
        { name: 'Settings' },
      ),
    );
    const reopened = await screen.findByRole('dialog', { name: 'Settings' });
    fireEvent.click(
      within(reopened).getByRole('button', { name: 'Reset tutorials' }),
    );
    expect(
      (
        within(reopened).getByLabelText(
          'Show tutorial prompts',
        ) as HTMLInputElement
      ).checked,
    ).toBe(true);
    fireEvent.keyDown(document, { key: 'Escape' });
    await screen.findByRole('dialog', { name: 'Paused' });
    await screen.findByRole('note', { name: 'Tutorial' });
    harness.unmount();
  });
});

describe('production first-hour callouts in the onboarding flow', () => {
  it('dismisses the pause-hub callout, persists the dismissal device-level, and resets it', async () => {
    const harness = await productionTutorialHarness();
    await finishOnboarding(harness, { showTutorials: true });

    await openPause(harness);
    const callout = await screen.findByRole('note', { name: 'Tutorial' });
    expect(callout.getAttribute('data-tutorial-id')).toBe(
      'first-hour-pause-save',
    );
    expect(within(callout).getByText('Pause hub and saving')).toBeTruthy();
    expect(
      within(callout).getByText(/Open the pause hub with M/),
    ).toBeTruthy();

    fireEvent.click(
      within(callout).getByRole('button', {
        name: 'Dismiss tutorial: Pause hub and saving',
      }),
    );
    await waitFor(() =>
      expect(screen.queryByRole('note', { name: 'Tutorial' })).toBeNull(),
    );
    expect(
      harness.controller.store.getState().deviceSettings.tutorials.dismissed,
    ).toEqual(['first-hour-pause-save']);
    await waitFor(async () => {
      const stored = await harness.memory.service.readDeviceSettings();
      expect(stored.tutorials.dismissed).toEqual(['first-hour-pause-save']);
    });

    // The dismissal lives on the device, never in the save snapshot.
    expect(
      JSON.stringify(harness.controller.store.getState().save),
    ).not.toContain('first-hour-pause-save');

    harness.controller.dispatch({ type: 'settings.resetTutorials' });
    const restored = await screen.findByRole('note', { name: 'Tutorial' });
    expect(restored.getAttribute('data-tutorial-id')).toBe(
      'first-hour-pause-save',
    );
    harness.unmount();
  });

  it('globally skips the production catalog from the New Game toggle', async () => {
    const harness = await productionTutorialHarness();
    await finishOnboarding(harness, { showTutorials: false });
    await openPause(harness);
    expect(screen.queryByRole('note', { name: 'Tutorial' })).toBeNull();
    expect(
      harness.controller.store.getState().deviceSettings.tutorials.enabled,
    ).toBe(false);
    harness.unmount();
  });
});
