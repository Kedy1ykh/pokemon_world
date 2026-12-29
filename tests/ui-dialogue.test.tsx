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
  createDefaultDeviceSettings,
  type DialoguePresentationSettings,
} from '@pokeworld/application';
import { setSaveLocation, type DialogueScript } from '@pokeworld/core';
import { renderUiApp, type UiHarness } from './support/ui-harness';
import {
  TEST_HANDOFF_CONFIG,
  TEST_HANDOFF_KIT_EFFECTS,
  testDialogueCatalog,
} from './support/dialogue-fixtures';
import { testCommittedSnapshot } from './support/snapshots';
import { testWorld } from './support/world-fixtures';

afterEach(cleanup);

function mainScreen(harness: UiHarness): string | null {
  return (
    harness.container.querySelector('main')?.getAttribute('data-screen') ?? null
  );
}

function dialogueSettings(
  overrides: Partial<DialoguePresentationSettings>,
): DialoguePresentationSettings {
  const defaults = createDefaultDeviceSettings();
  return {
    textSpeed: defaults.dialogue.textSpeed,
    autoAdvance: defaults.dialogue.autoAdvance,
    reducedMotion: defaults.accessibility.reducedMotion,
    ...overrides,
  };
}

function deviceSettingsFor(
  settings: DialoguePresentationSettings,
): ReturnType<typeof createDefaultDeviceSettings> {
  const defaults = createDefaultDeviceSettings();
  return {
    ...defaults,
    dialogue: {
      textSpeed: settings.textSpeed,
      autoAdvance: settings.autoAdvance,
    },
    accessibility: {
      ...defaults.accessibility,
      reducedMotion: settings.reducedMotion,
    },
  };
}

async function renderSeeded(
  settings: DialoguePresentationSettings,
  dialogue = testDialogueCatalog(),
): Promise<UiHarness> {
  return renderUiApp({
    dialogue,
    handoff: TEST_HANDOFF_CONFIG,
    world: testWorld().catalog,
    beforeStart: async (memory) => {
      memory.stored.set('slot-1', [
        { id: 'seed', snapshot: testCommittedSnapshot('Ash') },
      ]);
      await memory.service.writeDeviceSettings(deviceSettingsFor(settings));
    },
  });
}

async function continueToHandoff(harness: UiHarness): Promise<void> {
  fireEvent.click(screen.getByRole('button', { name: 'Play' }));
  await screen.findByRole('heading', { name: 'Saves' });
  const card = harness.container.querySelector(
    '[data-slot-id="slot-1"]',
  ) as HTMLElement;
  fireEvent.click(within(card).getByRole('button', { name: 'Continue' }));
  await screen.findByRole('dialog', { name: 'Dialogue' });
}

async function reachHandoffFromNewGame(harness: UiHarness): Promise<void> {
  fireEvent.click(screen.getByRole('button', { name: 'Play' }));
  await screen.findByRole('heading', { name: 'Saves' });
  const card = harness.container.querySelector(
    '[data-slot-id="slot-1"]',
  ) as HTMLElement;
  fireEvent.click(within(card).getByRole('button', { name: 'New Game' }));
  await waitFor(() => expect(mainScreen(harness)).toBe('name-entry'));
  fireEvent.click(screen.getByRole('button', { name: 'Create save' }));
  await screen.findByRole('heading', { name: 'Choose your starter' });
  const radio = screen.getAllByRole('radio')[0] as HTMLInputElement;
  fireEvent.click(radio);
  fireEvent.click(screen.getByRole('button', { name: 'Confirm starter' }));
  await screen.findByRole('dialog', { name: 'Dialogue' });
}

describe('dialogue box', () => {
  it('is keyboard-complete, opens the message log from dialogue, and hands off the starter kit', async () => {
    const harness = await renderUiApp({
      dialogue: testDialogueCatalog(),
      handoff: TEST_HANDOFF_CONFIG,
      world: testWorld().catalog,
      beforeStart: async (memory) => {
        await memory.service.writeDeviceSettings(
          deviceSettingsFor(dialogueSettings({ textSpeed: 'instant' })),
        );
      },
    });
    await reachHandoffFromNewGame(harness);

    const dialogue = screen.getByRole('dialog', { name: 'Dialogue' });
    expect(dialogue.getAttribute('data-text-speed')).toBe('instant');
    expect(dialogue.getAttribute('data-auto-advance')).toBe('off');
    expect(dialogue.getAttribute('data-reduced-motion')).toBe('false');
    await waitFor(() => expect(document.activeElement).toBe(dialogue));
    expect(within(dialogue).getByText('The Archivist')).toBeTruthy();
    const visibleText = dialogue.querySelector(
      '[data-dialogue-text]',
    ) as HTMLElement;
    expect(visibleText.textContent).toContain(
      'Six companions answered the roll.',
    );
    expect(
      dialogue.querySelector('[aria-live="polite"]')?.textContent,
    ).toContain('The Archivist');

    // The handoff summary keeps the six rolled candidates and Wren's rival.
    expect(
      harness.container.querySelectorAll('[data-candidate-species]'),
    ).toHaveLength(6);
    const rival = harness.container.querySelector(
      '[data-rival-species]',
    ) as HTMLElement;
    expect(rival).not.toBeNull();
    expect(rival.textContent).toContain("Wren's partner");

    // The log opens from the box and pauses the dialogue while it is open.
    const logButton = within(dialogue).getByRole('button', {
      name: 'Message Log',
    });
    logButton.focus();
    fireEvent.click(logButton);
    const log = await screen.findByRole('dialog', { name: 'Message Log' });
    expect(within(log).getByText('The Archivist')).toBeTruthy();
    expect(
      within(log).getByText(/Six companions answered the roll/),
    ).toBeTruthy();
    expect(dialogue.hidden).toBe(true);
    expect(harness.controller.store.getState().messageLog.open).toBe(true);
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() =>
      expect(
        screen.queryByRole('dialog', { name: 'Message Log' }),
      ).toBeNull(),
    );
    expect(dialogue.hidden).toBe(false);
    expect(document.activeElement).toBe(logButton);

    // Enter advances; Esc/Back never skips a scripted beat.
    fireEvent.keyDown(document, { key: 'Enter' });
    await waitFor(() =>
      expect(visibleText.textContent).toContain(
        'My partner and I will be right behind you.',
      ),
    );
    expect(within(dialogue).getByText('Wren')).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(visibleText.textContent).toContain(
      'My partner and I will be right behind you.',
    );
    fireEvent.keyDown(document, { key: 'Enter' });
    await waitFor(() =>
      expect(visibleText.textContent).toContain(
        'Take ten Poké Balls and five Potions.',
      ),
    );
    expect(within(dialogue).getByText('Cobb')).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Enter' });

    const option = await screen.findByRole('button', { name: 'Take the kit' });
    await waitFor(() => expect(document.activeElement).toBe(option));
    fireEvent.click(option);
    let state = harness.controller.store.getState();
    expect(state.save?.bag.items).toEqual([
      { itemId: 'poke-ball', quantity: 10 },
      { itemId: 'potion', quantity: 5 },
    ]);
    expect(state.save?.flags).toEqual([
      'world.starter-kit-given',
      'world.handoff-complete',
    ]);
    expect(visibleText.textContent).toBe(
      'The Hearthplain is yours to walk.',
    );

    fireEvent.keyDown(document, { key: 'Enter' });
    await waitFor(() => {
      state = harness.controller.store.getState();
      expect(state.dialogue).toBeNull();
      expect(state.handoffStage).toBe('ready');
      expect(state.save?.location).toEqual(TEST_HANDOFF_CONFIG.location);
    });
    const proceed = screen.getByRole('button', { name: 'Continue' }) as HTMLButtonElement;
    expect(proceed.disabled).toBe(false);
    expect(screen.getByText("Wren's partner:")).toBeTruthy();
    expect(harness.controller.store.getState().save?.chosenStarter).not.toBeNull();
    fireEvent.click(proceed);
    await screen.findByRole('heading', { name: 'The Hearthplain awaits' });
    expect(
      (screen.getByRole('button', { name: 'Begin' }) as HTMLButtonElement)
        .disabled,
    ).toBe(false);
  });

  it('reveals a slow line with the typewriter, then advances on the next confirm', async () => {
    const longLine =
      'The archive keeps a careful record of every keeper who has stood here. '.repeat(
        8,
      );
    const longScript: DialogueScript = {
      id: 'handoff-script',
      variants: [
        {
          id: 'complete',
          condition: { flag: 'world.handoff-complete' },
          statements: [
            { kind: 'line', speakerId: 'archivist', text: 'Already done.' },
          ],
        },
        {
          statements: [
            { kind: 'line', speakerId: 'archivist', text: longLine },
            {
              kind: 'prompt',
              prompt: 'Take the starter kit?',
              options: [
                {
                  label: 'Take the kit',
                  effects: TEST_HANDOFF_KIT_EFFECTS,
                },
              ],
            },
            {
              kind: 'line',
              speakerId: 'archivist',
              text: 'The Hearthplain is yours to walk.',
            },
          ],
        },
      ],
    };
    const harness = await renderSeeded(
      dialogueSettings({ textSpeed: 'slow' }),
      testDialogueCatalog({
        overrideScripts: { 'handoff-script': longScript },
      }),
    );
    await continueToHandoff(harness);
    const dialogue = screen.getByRole('dialog', { name: 'Dialogue' });
    const text = dialogue.querySelector(
      '[data-dialogue-text]',
    ) as HTMLElement;
    expect(dialogue.getAttribute('data-text-speed')).toBe('slow');
    expect(dialogue.getAttribute('data-reduced-motion')).toBe('false');
    expect((text.textContent ?? '').length).toBeLessThan(longLine.length);

    fireEvent.click(
      dialogue.querySelector('[data-dialogue-body]') as HTMLElement,
    );
    await waitFor(() => expect(text.textContent).toBe(longLine));
    expect(within(dialogue).getByText('The Archivist')).toBeTruthy();

    fireEvent.click(
      dialogue.querySelector('[data-dialogue-body]') as HTMLElement,
    );
    await screen.findByRole('button', { name: 'Take the kit' });
  });

  it('shows text immediately when reduced motion is on', async () => {
    const longLine = 'Reduced motion shows the whole line at once. '.repeat(4);
    const script: DialogueScript = {
      id: 'handoff-script',
      variants: [
        {
          statements: [
            { kind: 'line', speakerId: 'archivist', text: longLine },
            {
              kind: 'prompt',
              prompt: 'Take the starter kit?',
              options: [
                { label: 'Take the kit', effects: TEST_HANDOFF_KIT_EFFECTS },
              ],
            },
          ],
        },
      ],
    };
    const harness = await renderSeeded(
      dialogueSettings({
        textSpeed: 'slow',
        reducedMotion: true,
      }),
      testDialogueCatalog({
        overrideScripts: { 'handoff-script': script },
      }),
    );
    await continueToHandoff(harness);
    const dialogue = screen.getByRole('dialog', { name: 'Dialogue' });
    expect(dialogue.getAttribute('data-reduced-motion')).toBe('true');
    const text = dialogue.querySelector(
      '[data-dialogue-text]',
    ) as HTMLElement;
    await waitFor(() => expect(text.textContent).toBe(longLine));
  });

  it('opens the message log from the pause footer, shows system labels, and returns to the pause hub', async () => {
    const harness = await renderUiApp({
      world: testWorld().catalog,
      beforeStart: (memory) => {
        memory.stored.set('slot-1', [
          {
            id: 'seed',
            snapshot: setSaveLocation(testCommittedSnapshot('Ash'), {
              zoneId: 'hearthplain',
              subAreaId: 'starter-town',
              anchorId: 'town-start',
            }),
          },
        ]);
      },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Play' }));
    await screen.findByRole('heading', { name: 'Saves' });
    const card = harness.container.querySelector(
      '[data-slot-id="slot-1"]',
    ) as HTMLElement;
    fireEvent.click(within(card).getByRole('button', { name: 'Continue' }));
    await waitFor(() => {
      const state = harness.controller.store.getState();
      expect(state.phase).toBe('overworld');
      expect(state.world).not.toBeNull();
      expect(state.busy).toBe(false);
    });
    harness.controller.dispatch({
      type: 'messageLog.append',
      kind: 'system',
      text: 'Opened from the pause footer.',
    });
    harness.controller.dispatch({ type: 'menu.open' });
    const paused = await screen.findByRole('dialog', { name: 'Paused' });
    fireEvent.click(
      within(paused).getByRole('button', { name: 'Message Log' }),
    );
    const log = await screen.findByRole('dialog', { name: 'Message Log' });
    expect(within(log).getByText('Opened from the pause footer.')).toBeTruthy();
    expect(within(log).getByText('System')).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });
    await screen.findByRole('dialog', { name: 'Paused' });
    expect(
      screen.queryByRole('dialog', { name: 'Message Log' }),
    ).toBeNull();
    harness.controller.dispose();
  });
});
