// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import {
  replaceSaveBody,
  setSaveLocation,
  validateSaveSnapshot,
  type SaveContentFacts,
  type SaveSnapshot,
} from '@pokeworld/core';
import { renderUiApp, type UiHarness } from './support/ui-harness';
import {
  testGameContent,
  testGameSaveFacts,
} from './support/game-content';
import { testMenuCatalog } from './support/menu-catalog';
import { testPokedexCatalog } from './support/pokedex-catalog';
import { testCommittedSnapshot } from './support/snapshots';
import { testWorld } from './support/world-fixtures';

afterEach(cleanup);

const POKEDEX_MENU = {
  ...testMenuCatalog(),
  sprites: {
    'species-a': '/sprites/species-a.png',
    'species-a-alt': '/sprites/species-a-alt.png',
    'species-b': '/sprites/species-b.png',
    'species-d': '/sprites/species-d.png',
  },
};

function pokedexFacts(): SaveContentFacts {
  const base: SaveContentFacts = {
    ...testGameSaveFacts(),
  };
  return {
    ...base,
    species: base.species.map((species) =>
      species.id === 'species-a'
        ? { ...species, formKeys: ['species-a', 'species-a-alt'] }
        : species,
    ),
    forms: [
      ...base.forms,
      { key: 'species-a-alt', speciesId: 'species-a', kind: 'regional' },
    ],
    variantFlagFormKeys: ['species-a-alt'],
  };
}

function pokedexSnapshot(): SaveSnapshot {
  const base = setSaveLocation(testCommittedSnapshot(), {
    zoneId: 'hearthplain',
    subAreaId: 'starter-town',
    anchorId: 'town-start',
  });
  return replaceSaveBody(base, {
    dexRecords: base.dexRecords.map((record) => {
      if (record.speciesId === 'species-a') {
        return {
          ...record,
          seen: true,
          caught: true,
          obtainedVariantFlags: ['species-a-alt'],
        };
      }
      if (record.speciesId === 'species-b') {
        return { ...record, seen: true, caught: false };
      }
      if (record.speciesId === 'species-d') {
        return { ...record, seen: true, caught: true };
      }
      return {
        ...record,
        seen: false,
        caught: false,
        obtainedVariantFlags: [],
      };
    }),
  });
}

async function renderPokedex(): Promise<UiHarness> {
  const facts = pokedexFacts();
  const snapshot = pokedexSnapshot();
  const harness = await renderUiApp({
    facts,
    game: testGameContent(),
    menu: POKEDEX_MENU,
    pokedex: testPokedexCatalog(),
    world: testWorld().catalog,
    validate: (candidate) => validateSaveSnapshot(candidate, facts),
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
  fireEvent.click(within(paused).getByRole('button', { name: 'Pokédex' }));
  return harness;
}

async function openPokedexDialog(): Promise<HTMLElement> {
  await renderPokedex();
  return screen.findByRole('dialog', { name: 'Pokédex' });
}

function entries(dialog: HTMLElement): HTMLElement[] {
  return Array.from(dialog.querySelectorAll<HTMLElement>('[data-pokedex-entry]'));
}

describe('Pokedex screen', () => {
  it('opens from the pause hub, lists every entry, and keeps the completion count on species', async () => {
    const harness = await renderPokedex();
    const dialog = await screen.findByRole('dialog', { name: 'Pokédex' });

    expect(within(dialog).getByText('Caught 2 / 9 · Seen 3')).toBeTruthy();
    expect(within(dialog).getByText('Showing 9 of 9')).toBeTruthy();
    expect(entries(dialog).map((entry) => entry.dataset.pokedexEntry)).toEqual([
      'species-a',
      'species-b',
      'species-c',
      'species-d',
      'species-e',
      'species-f',
      'species-g',
      'unique-a',
      'unique-b',
    ]);
    const speciesA = dialog.querySelector<HTMLElement>(
      '[data-pokedex-entry="species-a"]',
    )!;
    expect(within(speciesA).getByText('Caught')).toBeTruthy();
    expect(within(speciesA).getByText('Species A')).toBeTruthy();
    expect(within(dialog).getByText('Variant flags (1 / 2)')).toBeTruthy();
    expect(
      within(dialog).getByRole('img', { name: 'Species C sprite' }),
    ).toBeTruthy();
    expect(harness.controller.store.getState().save).not.toBeNull();

    fireEvent.keyDown(document, { key: 'Escape' });
    const paused = await screen.findByRole('dialog', { name: 'Paused' });
    expect(document.activeElement).toBe(
      within(paused).getByRole('button', { name: 'Pokédex' }),
    );
    expect(
      document.querySelector('[data-pokedex-entry]'),
    ).toBeNull();
  });

  it('searches by name and number and filters by status, type, generation, and category', async () => {
    const dialog = await openPokedexDialog();
    const search = within(dialog).getByLabelText('Search Pokédex');
    fireEvent.change(search, { target: { value: 'Species B' } });
    expect(entries(dialog)).toHaveLength(1);
    expect(entries(dialog)[0]?.dataset.pokedexEntry).toBe('species-b');
    expect(within(dialog).getByText('Showing 1 of 9')).toBeTruthy();

    fireEvent.change(search, { target: { value: '#008' } });
    expect(entries(dialog).map((entry) => entry.dataset.pokedexEntry)).toEqual([
      'unique-a',
    ]);

    fireEvent.change(search, { target: { value: '' } });
    fireEvent.change(within(dialog).getByLabelText('Status'), {
      target: { value: 'caught' },
    });
    expect(entries(dialog).map((entry) => entry.dataset.pokedexEntry)).toEqual([
      'species-a',
      'species-d',
    ]);

    fireEvent.change(within(dialog).getByLabelText('Status'), {
      target: { value: 'all' },
    });
    fireEvent.change(within(dialog).getByLabelText('Type'), {
      target: { value: 'fire' },
    });
    expect(entries(dialog).map((entry) => entry.dataset.pokedexEntry)).toEqual([
      'species-e',
    ]);

    fireEvent.change(within(dialog).getByLabelText('Type'), {
      target: { value: 'all' },
    });
    fireEvent.change(within(dialog).getByLabelText('Generation'), {
      target: { value: '2' },
    });
    expect(entries(dialog).map((entry) => entry.dataset.pokedexEntry)).toEqual([
      'species-d',
      'species-e',
      'unique-b',
    ]);

    fireEvent.change(within(dialog).getByLabelText('Generation'), {
      target: { value: 'all' },
    });
    fireEvent.change(within(dialog).getByLabelText('Category'), {
      target: { value: 'legendary' },
    });
    expect(entries(dialog).map((entry) => entry.dataset.pokedexEntry)).toEqual([
      'unique-a',
    ]);
  });

  it('moves through the entry list with the arrow keys', async () => {
    const dialog = await openPokedexDialog();
    const first = dialog.querySelector<HTMLElement>(
      '[data-pokedex-entry="species-a"]',
    )!;
    const second = dialog.querySelector<HTMLElement>(
      '[data-pokedex-entry="species-b"]',
    )!;
    first.focus();
    fireEvent.keyDown(first, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(second);
    fireEvent.keyDown(second, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(first);
  });

  it('shows canonical detail, forms, and evolution for a selected entry', async () => {
    const dialog = await openPokedexDialog();
    expect(
      within(dialog).getByText('Select an entry to see its detail.'),
    ).toBeTruthy();

    fireEvent.click(
      dialog.querySelector<HTMLElement>('[data-pokedex-entry="species-a"]')!,
    );
    expect(
      within(dialog).getByRole('heading', { name: '#0001 Species A' }),
    ).toBeTruthy();
    expect(within(dialog).getByText('Ability A')).toBeTruthy();
    expect(within(dialog).getByText('Ability B')).toBeTruthy();
    expect(within(dialog).getByText('Hidden')).toBeTruthy();
    expect(within(dialog).getByText('Species B — level up at level 6')).toBeTruthy();
    const altForm = dialog.querySelector<HTMLElement>(
      '[data-pokedex-form="species-a-alt"]',
    )!;
    expect(within(altForm).getByText('Species A Alt')).toBeTruthy();
    expect(
      within(altForm).getByRole('img', { name: 'Species A Alt sprite' }),
    ).toBeTruthy();
    expect(
      within(
        dialog.querySelector<HTMLElement>(
          '[data-pokedex-species-variants] [data-variant-flag="species-a-alt"]',
        )!,
      ).getByText('Obtained'),
    ).toBeTruthy();

    fireEvent.click(
      dialog.querySelector<HTMLElement>('[data-pokedex-entry="species-b"]')!,
    );
    expect(
      within(dialog).getByRole('heading', { name: '#0002 Species B' }),
    ).toBeTruthy();
    expect(within(dialog).getByText('Species A — level up at level 6')).toBeTruthy();
    expect(within(dialog).getByText('Species D — level up at level 12')).toBeTruthy();
    const speciesBAltForm = dialog.querySelector<HTMLElement>(
      '[data-pokedex-form="species-b-alt"]',
    )!;
    expect(within(speciesBAltForm).getByText('Persistent')).toBeTruthy();
    expect(
      within(
        dialog.querySelector<HTMLElement>(
          '[data-pokedex-species-variants] [data-variant-flag="species-b-alt"]',
        )!,
      ).getByText('Not obtained'),
    ).toBeTruthy();
  });

  it('explains an empty result and keeps locked entries in the list', async () => {
    const dialog = await openPokedexDialog();
    fireEvent.change(within(dialog).getByLabelText('Search Pokédex'), {
      target: { value: 'no-such-species' },
    });
    expect(entries(dialog)).toHaveLength(0);
    expect(
      within(dialog).getByText('No Pokémon match these filters.'),
    ).toBeTruthy();
    expect(within(dialog).getByText('Showing 0 of 9')).toBeTruthy();

    fireEvent.change(within(dialog).getByLabelText('Search Pokédex'), {
      target: { value: '' },
    });
    const unseen = dialog.querySelector<HTMLElement>(
      '[data-pokedex-entry="species-c"]',
    )!;
    expect(within(unseen).getByText('Unseen')).toBeTruthy();
    fireEvent.click(unseen);
    expect(
      within(dialog).getByRole('heading', { name: '#0003 Species C' }),
    ).toBeTruthy();
    expect(
      within(dialog.querySelector<HTMLElement>('[data-pokedex-identity]')!).getByText(
        'Baby',
      ),
    ).toBeTruthy();
    expect(within(dialog).getByText('No admitted variant forms.')).toBeTruthy();
  });
});
