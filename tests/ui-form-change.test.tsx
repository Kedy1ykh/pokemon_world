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
  setSaveLocation,
  validateSaveSnapshot,
} from '@pokeworld/core';
import { gameInstance, gameSnapshot } from './support/game-content';
import {
  FORM_CHANGE_ITEM_ID,
  FORM_CHANGE_TARGET_KEY,
  testFormChangeGame,
} from './support/form-change';
import { testMenuCatalog } from './support/menu-catalog';
import { renderUiApp } from './support/ui-harness';
import { testWorld } from './support/world-fixtures';

afterEach(cleanup);

async function renderParty(
  itemIds: readonly string[],
  pocket: 'items' | 'keyItems' = 'items',
) {
  const game = testFormChangeGame();
  const menu = testMenuCatalog();
  const mon = gameInstance(game, {
    id: 'mon-1',
    speciesId: 'species-a',
    formKey: 'species-a',
    nickname: 'Mochi',
  });
  const stacks = itemIds.map((itemId) => ({ itemId, quantity: 1 }));
  const snapshot = setSaveLocation(
    gameSnapshot({
      party: [mon],
      bag: {
        items: pocket === 'items' ? stacks : [],
        keyItems: pocket === 'keyItems' ? stacks : [],
        tms: [],
      },
    }),
    {
      zoneId: 'hearthplain',
      subAreaId: 'starter-town',
      anchorId: 'town-start',
    },
  );
  const harness = await renderUiApp({
    facts: game.save,
    game,
    menu,
    world: testWorld().catalog,
    validate: (candidate) => validateSaveSnapshot(candidate, game.save),
    beforeStart: (memory) => {
      memory.stored.set('slot-1', [{ id: 'seed', snapshot }]);
    },
  });
  harness.controller.dispatch({ type: 'slot.continue', slotId: 'slot-1' });
  await waitFor(() =>
    expect(harness.controller.store.getState().phase).toBe('overworld'),
  );
  harness.controller.dispatch({ type: 'menu.open' });
  await screen.findByRole('dialog', { name: 'Paused' });
  fireEvent.click(
    within(screen.getByRole('dialog', { name: 'Paused' })).getByRole(
      'button',
      { name: 'Party' },
    ),
  );
  const party = await screen.findByRole('dialog', { name: 'Party' });
  return { harness, party, game };
}

function monCard(party: HTMLElement): HTMLElement {
  return party.querySelector('[data-instance-id="mon-1"]') as HTMLElement;
}

describe('Party form-change UI', () => {
  it('changes the form from the Party summary with a reusable item and keeps the sent message truthful', async () => {
    const { harness, party } = await renderParty([FORM_CHANGE_ITEM_ID]);
    const mon = monCard(party);
    fireEvent.click(within(mon).getByRole('button', { name: 'Change form' }));
    const tray = within(mon).getByLabelText("Change Mochi's form");
    fireEvent.click(
      within(tray).getByRole('button', { name: 'Change to Origin Forme' }),
    );

    await waitFor(() =>
      expect(
        harness.controller.store.getState().save!.party.instances[0]!.formKey,
      ).toBe(FORM_CHANGE_TARGET_KEY),
    );
    const save = harness.controller.store.getState().save!;
    expect(save.party.instances[0]!.abilityId).toBe('ability-b');
    expect(
      save.party.instances[0]!.moves.length,
    ).toBeGreaterThan(0);
    expect(
      save.bag.items.find((stack) => stack.itemId === FORM_CHANGE_ITEM_ID)
        ?.quantity,
    ).toBe(1);
    expect(
      save.dexRecords.find((record) => record.speciesId === 'species-a')
        ?.obtainedVariantFlags,
    ).toEqual([FORM_CHANGE_TARGET_KEY]);
    expect(screen.getByText('Form changed.')).toBeTruthy();

    const switched = monCard(party);
    fireEvent.click(within(switched).getByRole('button', { name: 'Change form' }));
    const backTray = within(switched).getByLabelText("Change Mochi's form");
    fireEvent.click(
      within(backTray).getByRole('button', { name: 'Change to Species A' }),
    );
    await waitFor(() =>
      expect(
        harness.controller.store.getState().save!.party.instances[0]!.formKey,
      ).toBe('species-a'),
    );
    expect(
      harness.controller.store
        .getState()
        .save!.bag.items.find((stack) => stack.itemId === FORM_CHANGE_ITEM_ID)
        ?.quantity,
    ).toBe(1);
  });

  it('treats a form-change item in the key-items pocket as owned and hides the action without one', async () => {
    const withKeyItem = await renderParty([FORM_CHANGE_ITEM_ID], 'keyItems');
    const mon = monCard(withKeyItem.party);
    expect(
      within(mon).getByRole('button', { name: 'Change form' }),
    ).toBeTruthy();
    fireEvent.click(within(mon).getByRole('button', { name: 'Change form' }));
    expect(
      within(mon)
        .getByLabelText("Change Mochi's form")
        .querySelector('button'),
    ).not.toBeNull();

    cleanup();
    const withoutItem = await renderParty([]);
    expect(
      within(monCard(withoutItem.party)).queryByRole('button', {
        name: 'Change form',
      }),
    ).toBeNull();
  });
});
