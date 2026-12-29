// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import {
  CertificateScreen,
  UI_STRINGS,
} from '@pokeworld/adapters/browser';
import {
  createInitialAppState,
  type AppCommand,
} from '@pokeworld/application';
import {
  replaceSaveBody,
  setSaveLocation,
  validateSaveSnapshot,
  type CompletionMarkId,
  type SaveSnapshot,
} from '@pokeworld/core';
import { renderUiApp, type UiHarness } from './support/ui-harness';
import { testGameContent, testGameSaveFacts } from './support/game-content';
import { testMenuCatalog } from './support/menu-catalog';
import { testPokedexCatalog } from './support/pokedex-catalog';
import { testCommittedSnapshot } from './support/snapshots';
import { testStarterCatalog } from './support/save-facts';
import { testWorld } from './support/world-fixtures';

afterEach(cleanup);

function completionSnapshot(): SaveSnapshot {
  return setSaveLocation(testCommittedSnapshot(), {
    zoneId: 'hearthplain',
    subAreaId: 'starter-town',
    anchorId: 'town-start',
  });
}

function withMark(
  snapshot: SaveSnapshot,
  mark: CompletionMarkId,
): SaveSnapshot {
  return replaceSaveBody(snapshot, {
    completion: {
      marks: [...snapshot.completion.marks, mark],
      creditsSeen: snapshot.completion.creditsSeen,
    },
  });
}

async function renderSaveApp(): Promise<UiHarness> {
  const facts = testGameSaveFacts();
  const snapshot = completionSnapshot();
  const harness = await renderUiApp({
    facts,
    game: testGameContent(),
    menu: testMenuCatalog(),
    pokedex: testPokedexCatalog(),
    world: testWorld().catalog,
    validate: (candidate) => validateSaveSnapshot(candidate, facts),
    beforeStart: (memory) => {
      memory.stored.set('slot-1', [{ id: 'seed', snapshot }]);
    },
  });
  harness.controller.dispatch({ type: 'slot.continue', slotId: 'slot-1' });
  await waitFor(() => {
    const state = harness.controller.store.getState();
    expect(state.phase).toBe('overworld');
    expect(state.busy).toBe(false);
    expect(state.world).not.toBeNull();
  });
  return harness;
}

describe('completion certificate and credits', () => {
  it('replays credits from the title and returns focus to the title action', async () => {
    await renderUiApp({
      facts: testGameSaveFacts(),
      game: testGameContent(),
      menu: testMenuCatalog(),
      pokedex: testPokedexCatalog(),
    });
    const credits = await screen.findByRole('button', { name: 'Credits' });
    credits.focus();
    fireEvent.click(credits);
    const dialog = await screen.findByRole('dialog', { name: 'Credits' });
    expect(
      within(dialog).getByText(UI_STRINGS.menus.credits.noSave),
    ).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Credits' })).toBeNull(),
    );
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Credits' }),
    );
  });

  it('replays credits from the pause hub with journey stats', async () => {
    const harness = await renderSaveApp();
    harness.controller.dispatch({ type: 'menu.open' });
    const paused = await screen.findByRole('dialog', { name: 'Paused' });
    expect(
      within(paused).queryByRole('button', { name: 'Certificate' }),
    ).toBeNull();
    fireEvent.click(
      within(paused).getByRole('button', { name: 'Credits' }),
    );
    const credits = await screen.findByRole('dialog', { name: 'Credits' });
    expect(within(credits).getByText('Journey')).toBeTruthy();
    expect(within(credits).getByText('Species caught')).toBeTruthy();
    expect(within(credits).getByText('1 / 9')).toBeTruthy();
    expect(within(credits).getByText('Badges')).toBeTruthy();
    expect(within(credits).getByText('Chapters')).toBeTruthy();
    expect(within(credits).getByText('0m 00s')).toBeTruthy();

    fireEvent.click(
      within(credits).getByRole('button', { name: 'Skip credits' }),
    );
    await waitFor(() =>
      expect(
        harness.controller.store.getState().save?.completion.creditsSeen,
      ).toBe(true),
    );
    await waitFor(() =>
      expect(
        harness.memory.stored.get('slot-1')?.[0]?.snapshot.completion
          .creditsSeen,
      ).toBe(true),
    );
  });

  it('renders a locked certificate when no completion track is complete', () => {
    const dispatched: AppCommand[] = [];
    render(
      <CertificateScreen
        state={{
          ...createInitialAppState(),
          phase: 'overworld',
          screen: 'certificate',
          menuStack: ['certificate'],
          save: completionSnapshot(),
        }}
        dispatch={(command) => {
          dispatched.push(command);
        }}
        catalog={testStarterCatalog()}
        pokedex={testPokedexCatalog()}
      />,
    );
    const certificate = screen.getByRole('dialog', {
      name: 'Completion certificate',
    });
    const tracks = Array.from(
      certificate.querySelectorAll<HTMLElement>('[data-completion-track]'),
    );
    expect(tracks).toHaveLength(3);
    for (const track of tracks) {
      expect(track.dataset.achieved).toBe('false');
    }
    expect(
      within(certificate).getByText('No completion tracks are complete yet.'),
    ).toBeTruthy();
    expect(
      within(certificate).queryByRole('button', { name: 'Skip credits' }),
    ).toBeNull();
    fireEvent.click(
      within(certificate).getByRole('button', { name: 'Continue' }),
    );
    expect(dispatched).toEqual([{ type: 'completion.leave' }]);
  });

  it('acknowledges a new mark, offers credits once, and keeps the save open', async () => {
    const harness = await renderSaveApp();
    const before = harness.controller.store.getState().save!;
    harness.controller.dispatch({
      type: 'internal.gameplaySnapshot',
      snapshot: withMark(before, 'champion'),
    });
    const certificate = await screen.findByRole('dialog', {
      name: 'Completion certificate',
    });
    expect(
      certificate.querySelector<HTMLElement>(
        '[data-completion-track="champion"]',
      )?.dataset.achieved,
    ).toBe('true');
    expect(
      certificate.querySelector<HTMLElement>(
        '[data-completion-track="renewed-bargain"]',
      )?.dataset.achieved,
    ).toBe('false');
    expect(
      within(certificate).getByRole('button', { name: 'Play credits' }),
    ).toBeTruthy();
    expect(
      within(certificate).getByRole('button', { name: 'Skip credits' }),
    ).toBeTruthy();

    const playCredits = within(certificate).getByRole('button', {
      name: 'Play credits',
    });
    playCredits.focus();
    fireEvent.click(playCredits);
    const credits = await screen.findByRole('dialog', { name: 'Credits' });
    expect(
      credits.querySelector<HTMLElement>(
        '[data-completion-track="champion"]',
      )?.dataset.achieved,
    ).toBe('true');
    fireEvent.click(
      within(credits).getByRole('button', { name: 'Skip credits' }),
    );

    await waitFor(() =>
      expect(
        harness.controller.store.getState().save?.completion.creditsSeen,
      ).toBe(true),
    );
    const certificateAgain = await screen.findByRole('dialog', {
      name: 'Completion certificate',
    });
    await waitFor(() =>
      expect(document.activeElement).toBe(
        within(certificateAgain).getByRole('button', {
          name: 'Replay credits',
        }),
      ),
    );
    expect(
      within(certificateAgain).getByRole('button', {
        name: 'Replay credits',
      }),
    ).toBeTruthy();
    fireEvent.click(
      within(certificateAgain).getByRole('button', { name: 'Continue' }),
    );
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).toBeNull(),
    );
    const reopened = harness.controller.store.getState();
    expect(reopened.screen).toBe('overworld');
    expect(reopened.save).not.toBeNull();
    expect(reopened.save?.completion.marks).toEqual(['champion']);
    expect(reopened.save?.completion.creditsSeen).toBe(true);
    await waitFor(() =>
      expect(
        harness.memory.stored.get('slot-1')?.[0]?.snapshot.completion
          .creditsSeen,
      ).toBe(true),
    );

    await waitFor(() =>
      expect(harness.controller.store.getState().busy).toBe(false),
    );
    harness.controller.dispatch({
      type: 'internal.gameplaySnapshot',
      snapshot: withMark(
        harness.controller.store.getState().save!,
        'pokedex-complete',
      ),
    });
    const second = await screen.findByRole('dialog', {
      name: 'Completion certificate',
    });
    expect(
      second.querySelector<HTMLElement>(
        '[data-completion-track="pokedex-complete"]',
      )?.dataset.achieved,
    ).toBe('true');
    expect(
      within(second).queryByRole('button', { name: 'Skip credits' }),
    ).toBeNull();
    expect(
      within(second).getByRole('button', { name: 'Replay credits' }),
    ).toBeTruthy();
    fireEvent.click(within(second).getByRole('button', { name: 'Continue' }));
    await waitFor(() =>
      expect(harness.controller.store.getState().screen).toBe('overworld'),
    );
  });

  it('skips the certificate offer and marks credits seen', async () => {
    const harness = await renderSaveApp();
    const before = harness.controller.store.getState().save!;
    harness.controller.dispatch({
      type: 'internal.gameplaySnapshot',
      snapshot: withMark(before, 'renewed-bargain'),
    });
    const certificate = await screen.findByRole('dialog', {
      name: 'Completion certificate',
    });
    fireEvent.click(
      within(certificate).getByRole('button', { name: 'Skip credits' }),
    );
    await waitFor(() =>
      expect(harness.controller.store.getState().screen).toBe('overworld'),
    );
    const state = harness.controller.store.getState();
    expect(state.save?.completion).toEqual({
      marks: ['renewed-bargain'],
      creditsSeen: true,
    });
    await waitFor(() =>
      expect(
        harness.memory.stored.get('slot-1')?.[0]?.snapshot.completion
          .creditsSeen,
      ).toBe(true),
    );
  });
});
