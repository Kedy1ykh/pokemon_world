// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import {
  questSchema,
  setSaveLocation,
  type Quest,
  type SaveSnapshot,
} from '@pokeworld/core';
import type { QuestCatalog } from '@pokeworld/application';
import { repoRoot } from './support/content-fixtures';
import { gameSnapshot, testGameSaveFacts } from './support/game-content';
import { renderUiApp, type UiHarness } from './support/ui-harness';
import { testWorld } from './support/world-fixtures';

afterEach(cleanup);

const QUEST_ID = 'side.orchard-second-harvest';

function loadOrrisQuest(): Quest {
  const raw = JSON.parse(
    readFileSync(
      path.join(repoRoot, 'content/quests/quests', `${QUEST_ID}.json`),
      'utf8',
    ),
  ) as {
    beats: Array<{ objectives: Array<{ assistHint?: string }> }>;
  };
  // The slice corpus carries no assist hints yet (M3 content); this fixture
  // adds them so the Stronger hints presentation can be tested in M2.
  raw.beats[0]!.objectives[0]!.assistHint =
    'Look along the Millrace riverside.';
  raw.beats[1]!.objectives[0]!.assistHint =
    'Bring the crates to Orris in Starter Town.';
  return questSchema.parse(raw);
}

function questCatalog(): QuestCatalog {
  const quest = loadOrrisQuest();
  return {
    contentVersion: 'sha256-test',
    quests: { [quest.id]: quest },
    discoveries: {
      'orchard-notes': {
        id: 'orchard-notes',
        title: 'Orchard Notes',
        prose: 'The orchard keeper keeps a ledger of the rows.',
        site: { zoneId: 'hearthplain', subAreaId: 'starter-town' },
      },
    },
    flags: [],
    flagGroups: {},
  };
}

function snapshot(
  options: {
    readonly status?: 'active' | 'complete';
    readonly flags?: readonly string[];
    readonly includeQuest?: boolean;
  } = {},
): SaveSnapshot {
  const quests: Record<
    string,
    { status: 'active' | 'complete'; beatId: string }
  > =
    options.includeQuest === false
      ? {}
      : {
          [QUEST_ID]: {
            status: options.status ?? 'active',
            beatId:
              options.status === 'complete' ? 'return-crates' : 'recover-crates',
          },
        };
  return setSaveLocation(
    gameSnapshot({
      quests,
      flags: options.flags ?? ['world.orchard.crate.1', 'world.orchard.crate.2'],
    }),
    {
      zoneId: 'hearthplain',
      subAreaId: 'starter-town',
      anchorId: 'town-start',
    },
  );
}

async function openJournal(seeded: SaveSnapshot): Promise<UiHarness> {
  const harness = await renderUiApp({
    facts: testGameSaveFacts(),
    world: testWorld().catalog,
    quests: questCatalog(),
    beforeStart: (memory) => {
      memory.stored.set('slot-1', [{ id: 'seed', snapshot: seeded }]);
    },
  });
  harness.controller.dispatch({ type: 'slot.continue', slotId: 'slot-1' });
  await waitFor(() =>
    expect(harness.controller.store.getState().phase).toBe('overworld'),
  );
  harness.controller.dispatch({ type: 'menu.open' });
  await screen.findByRole('dialog', { name: 'Paused' });
  fireEvent.click(
    within(screen.getByRole('dialog', { name: 'Paused' })).getByRole('button', {
      name: 'Journal',
    }),
  );
  return harness;
}

describe('journal screen', () => {
  it('shows discovered entries with category filters, active state, objectives, and prose', async () => {
    const harness = await openJournal(
      snapshot({ flags: ['world.orchard.crate.1', 'world.orchard.crate.2'] }),
    );
    const journal = await screen.findByRole('dialog', { name: 'Journal' });
    expect(document.activeElement).toBe(
      within(journal).getByRole('heading', { name: 'Journal' }),
    );
    expect(
      within(journal).getByRole('heading', {
        name: /The Orchard's Second Harvest/,
      }),
    ).toBeTruthy();
    expect(
      within(journal).getByText(/The storm scattered the new orchard/),
    ).toBeTruthy();
    expect(within(journal).getByText('Active')).toBeTruthy();
    expect(
      within(journal).getAllByText(/Recover the seed crates/).length,
    ).toBeGreaterThan(0);
    expect(within(journal).getByText(/\(2\/3\)/)).toBeTruthy();
    expect(
      within(journal).getByText(/Recover the three seed crates/),
    ).toBeTruthy();
    expect(within(journal).getByText('Side')).toBeTruthy();

    // Category filters exist; empty categories are disabled rather than
    // removed, and no quest-available/accept/marker/tracker/waypoint UI is
    // rendered.
    const filters = within(journal).getByRole('group', {
      name: 'Journal categories',
    });
    expect(
      within(filters).getByRole('button', { name: /All \(1\)/ }),
    ).toBeTruthy();
    expect(
      within(filters).getByRole('button', { name: /Side \(1\)/ }),
    ).toBeTruthy();
    expect(
      within(filters).getByRole('button', { name: /Main \(0\)/ }).hasAttribute(
        'disabled',
      ),
    ).toBe(true);
    expect(
      within(journal).queryByRole('button', { name: /accept/i }),
    ).toBeNull();
    expect(
      within(journal).queryByRole('button', { name: /decline/i }),
    ).toBeNull();
    expect(within(journal).queryByText(/available quests/i)).toBeNull();
    expect(within(journal).queryByText(/tracker/i)).toBeNull();
    expect(within(journal).queryByText(/waypoint/i)).toBeNull();

    // Escape unwinds one level and returns focus to the Journal entry.
    fireEvent.keyDown(document, { key: 'Escape' });
    const paused = await screen.findByRole('dialog', { name: 'Paused' });
    expect(document.activeElement).toBe(
      within(paused).getByRole('button', { name: 'Journal' }),
    );
    harness.unmount();
  });

  it('filters by category and shows journal discoveries separately', async () => {
    await openJournal(
      snapshot({
        flags: [
          'world.orchard.crate.1',
          'world.orchard.crate.2',
          'discovery.orchard-notes',
        ],
      }),
    );
    const journal = await screen.findByRole('dialog', { name: 'Journal' });
    const filters = within(journal).getByRole('group', {
      name: 'Journal categories',
    });
    expect(
      within(filters).getByRole('button', { name: /Discoveries \(1\)/ }),
    ).toBeTruthy();
    expect(
      within(filters).getByRole('button', { name: /All \(2\)/ }),
    ).toBeTruthy();
    fireEvent.click(
      within(filters).getByRole('button', { name: /Discoveries \(1\)/ }),
    );
    expect(within(journal).getByText('Orchard Notes')).toBeTruthy();
    expect(
      within(journal).queryByRole('heading', {
        name: /The Orchard's Second Harvest/,
      }),
    ).toBeNull();
    expect(
      within(filters)
        .getByRole('button', { name: /Discoveries \(1\)/ })
        .getAttribute('aria-pressed'),
    ).toBe('true');
  });

  it('shows the done state for a completed quest', async () => {
    await openJournal(
      snapshot({
        status: 'complete',
        flags: ['world.orchard.crates-returned'],
      }),
    );
    const journal = await screen.findByRole('dialog', { name: 'Journal' });
    expect(within(journal).getByText('Done')).toBeTruthy();
    expect(
      within(journal).getByText(/Return the seed crates to Orris/),
    ).toBeTruthy();
  });

  it('hides undiscovered quests instead of listing them as available', async () => {
    await openJournal(snapshot({ includeQuest: false, flags: [] }));
    const journal = await screen.findByRole('dialog', { name: 'Journal' });
    expect(
      within(journal).queryByText(/The Orchard's Second Harvest/),
    ).toBeNull();
    expect(within(journal).getByText('No journal entries yet.')).toBeTruthy();
    expect(
      within(journal).queryByRole('button', { name: /accept/i }),
    ).toBeNull();
  });

  it('shows the optional assist hint line only when Stronger hints is enabled', async () => {
    const harness = await openJournal(
      snapshot({ flags: ['world.orchard.crate.1', 'world.orchard.crate.2'] }),
    );
    const journal = await screen.findByRole('dialog', { name: 'Journal' });
    const hint = /Look along the Millrace riverside\./;
    expect(within(journal).queryByText(hint)).toBeNull();

    harness.controller.dispatch({
      type: 'settings.setAccessibility',
      patch: { strongerHints: true },
    });
    await waitFor(() =>
      expect(within(journal).getByText(hint)).toBeTruthy(),
    );
    expect(
      journal.querySelector('[data-journal-assist-hint="true"]')?.textContent,
    ).toContain('Look along the Millrace riverside.');
    expect(within(journal).getByText(/^Hint:/)).toBeTruthy();
    expect(within(journal).queryByText(/tracker/i)).toBeNull();
    expect(within(journal).queryByText(/waypoint/i)).toBeNull();

    harness.controller.dispatch({
      type: 'settings.setAccessibility',
      patch: { strongerHints: false },
    });
    await waitFor(() => expect(within(journal).queryByText(hint)).toBeNull());
    harness.unmount();
  });

  it('does not show an assist hint line on a completed entry', async () => {
    const harness = await openJournal(
      snapshot({
        status: 'complete',
        flags: ['world.orchard.crates-returned'],
      }),
    );
    harness.controller.dispatch({
      type: 'settings.setAccessibility',
      patch: { strongerHints: true },
    });
    const journal = await screen.findByRole('dialog', { name: 'Journal' });
    await waitFor(() => expect(within(journal).getByText('Done')).toBeTruthy());
    expect(
      within(journal).queryByText(/Bring the crates to Orris in Starter Town\./),
    ).toBeNull();
    expect(
      journal.querySelector('[data-journal-assist-hint="true"]'),
    ).toBeNull();
    harness.unmount();
  });
});
