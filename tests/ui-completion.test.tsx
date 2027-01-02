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
  COMPLETION_MARK_IDS,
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

async function renderSaveApp(
  snapshot: SaveSnapshot = completionSnapshot(),
): Promise<UiHarness> {
  const facts = testGameSaveFacts();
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

function renderCertificate(snapshot: SaveSnapshot): AppCommand[] {
  const dispatched: AppCommand[] = [];
  render(
    <CertificateScreen
      state={{
        ...createInitialAppState(),
        phase: 'overworld',
        screen: 'certificate',
        menuStack: ['certificate'],
        save: snapshot,
      }}
      dispatch={(command) => {
        dispatched.push(command);
      }}
      catalog={testStarterCatalog()}
      pokedex={testPokedexCatalog()}
    />,
  );
  return dispatched;
}

function trackNote(
  certificate: HTMLElement,
  mark: CompletionMarkId,
): string {
  const track = certificate.querySelector<HTMLElement>(
    `[data-completion-track="${mark}"]`,
  );
  return track?.querySelector('p')?.textContent ?? '';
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

  it('authors a distinct acknowledgement for each completion track', () => {
    const acknowledgements = UI_STRINGS.completion.acknowledgements;
    expect(Object.keys(acknowledgements).sort()).toEqual(
      [...COMPLETION_MARK_IDS].sort(),
    );
    const texts = COMPLETION_MARK_IDS.map((mark) => acknowledgements[mark]);
    for (const text of texts) {
      expect(text.trim().length).toBeGreaterThan(20);
    }
    expect(new Set(texts).size).toBe(3);
    expect(texts).not.toContain(UI_STRINGS.completion.lockedNote);
  });

  it('shows only the achieved track acknowledgement and never leaks across tracks', () => {
    const expectations = [
      {
        mark: 'renewed-bargain',
        keyword: /Hearthmark/,
        forbidden: /Champion|League|Pokédex|1,025|badge/i,
      },
      {
        mark: 'champion',
        keyword: /Champion/,
        forbidden: /Hearthmark|Pokédex|1,025|Archivist/i,
      },
      {
        mark: 'pokedex-complete',
        keyword: /1,025|Pokédex/,
        forbidden: /Hearthmark|Champion|League|badge/i,
      },
    ] as const;
    for (const expectation of expectations) {
      cleanup();
      renderCertificate(withMark(completionSnapshot(), expectation.mark));
      const certificate = screen.getByRole('dialog', {
        name: 'Completion certificate',
      });
      for (const mark of COMPLETION_MARK_IDS) {
        const note = trackNote(certificate, mark);
        if (mark === expectation.mark) {
          expect(note).toMatch(expectation.keyword);
          expect(note).not.toMatch(expectation.forbidden);
        } else {
          expect(note).toBe(UI_STRINGS.completion.lockedNote);
        }
      }
    }
    cleanup();
    renderCertificate(
      replaceSaveBody(completionSnapshot(), {
        completion: { marks: [...COMPLETION_MARK_IDS], creditsSeen: false },
      }),
    );
    const all = screen.getByRole('dialog', {
      name: 'Completion certificate',
    });
    for (const expectation of expectations) {
      expect(trackNote(all, expectation.mark)).toMatch(expectation.keyword);
    }
  });

  it('shows the shared credits roll content with journey facts and track names', async () => {
    const harness = await renderSaveApp();
    harness.controller.dispatch({ type: 'menu.open' });
    const paused = await screen.findByRole('dialog', { name: 'Paused' });
    fireEvent.click(within(paused).getByRole('button', { name: 'Credits' }));
    const credits = await screen.findByRole('dialog', { name: 'Credits' });
    const copy = UI_STRINGS.menus.credits;
    expect(
      within(credits).getByText(copy.acknowledgementsHeading),
    ).toBeTruthy();
    for (const line of copy.acknowledgements) {
      expect(within(credits).getByText(line)).toBeTruthy();
    }
    expect(within(credits).getByText(copy.closing)).toBeTruthy();
    expect(within(credits).getByText('Journey')).toBeTruthy();
    for (const mark of COMPLETION_MARK_IDS) {
      const track = credits.querySelector<HTMLElement>(
        `[data-completion-track="${mark}"]`,
      );
      expect(track?.textContent).toContain(UI_STRINGS.completionMarks[mark]);
    }
  });

  it('acknowledges new marks, re-offers the shared credits, and keeps the save open', async () => {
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
      within(second).getByRole('button', { name: 'Skip credits' }),
    ).toBeTruthy();
    expect(
      within(second).getByRole('button', { name: 'Replay credits' }),
    ).toBeTruthy();
    expect(
      within(second).getByText(UI_STRINGS.menus.certificate.creditsOffer),
    ).toBeTruthy();
    fireEvent.click(
      within(second).getByRole('button', { name: 'Skip credits' }),
    );
    await waitFor(() =>
      expect(harness.controller.store.getState().screen).toBe('overworld'),
    );
    const afterSecond = harness.controller.store.getState();
    expect(afterSecond.save?.completion).toEqual({
      marks: ['champion', 'pokedex-complete'],
      creditsSeen: true,
    });
    expect(afterSecond.completionOffer).toBe(false);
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

  it('keeps marks and credits-seen across a reload without re-acknowledging', async () => {
    const first = await renderSaveApp();
    const before = first.controller.store.getState().save!;
    first.controller.dispatch({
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
      expect(
        first.memory.stored.get('slot-1')?.[0]?.snapshot.completion,
      ).toEqual({ marks: ['renewed-bargain'], creditsSeen: true }),
    );
    const stored = first.memory.stored.get('slot-1')![0]!.snapshot;
    cleanup();
    const second = await renderSaveApp(stored);
    await waitFor(() =>
      expect(second.controller.store.getState().screen).toBe('overworld'),
    );
    expect(screen.queryByRole('dialog')).toBeNull();
    const reloaded = second.controller.store.getState();
    expect(reloaded.save?.completion).toEqual({
      marks: ['renewed-bargain'],
      creditsSeen: true,
    });
    expect(reloaded.completionAck).toBeNull();
    expect(reloaded.completionOffer).toBe(false);
  });
});
