import { describe, expect, it } from 'vitest';
import {
  fieldItemEffect,
  giveHeldItem,
  takeHeldItem,
  tossBagItem,
  useItemOnParty,
  type BagState,
  type ProgressionContent,
  type SaveSnapshot,
} from '@pokeworld/core';
import {
  gameInstance,
  gameSnapshot,
  testGameContent,
} from './support/game-content';

const content: ProgressionContent = testGameContent().progression;

function bag(overrides: Partial<BagState> = {}): BagState {
  return { items: [], keyItems: [], tms: [], ...overrides };
}

function snapshotWith(
  instance: ReturnType<typeof gameInstance>,
  bagState: BagState,
): SaveSnapshot {
  return gameSnapshot({ party: [instance], bag: bagState });
}

describe('field item effects (slice medicine)', () => {
  it('exposes effects for slice medicine and none for battle/held items', () => {
    expect(fieldItemEffect('potion')).toEqual({ kind: 'heal-hp', amount: 20 });
    expect(fieldItemEffect('super-potion')).toEqual({ kind: 'heal-hp', amount: 60 });
    expect(fieldItemEffect('revive')).toEqual({ kind: 'revive', fraction: 0.5 });
    expect(fieldItemEffect('full-heal')).toEqual({
      kind: 'cure-status',
      statuses: 'all',
    });
    expect(fieldItemEffect('x-attack')).toBeNull();
    expect(fieldItemEffect('miracle-seed')).toBeNull();
    expect(fieldItemEffect('fire-stone')).toEqual({ kind: 'evolution' });
    expect(fieldItemEffect('everstone')).toBeNull();
  });

  it('uses a Potion, heals HP, and consumes exactly one item', () => {
    const hurt = gameInstance(testGameContent(), { id: 'mon-1', currentHp: 5 });
    const base = snapshotWith(
      hurt,
      bag({ items: [{ itemId: 'potion', quantity: 2 }] }),
    );
    const result = useItemOnParty(base, 'potion', { instanceId: 'mon-1' }, content);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.snapshot.party.instances[0]!.currentHp).toBe(21);
    expect(result.snapshot.bag.items).toEqual([
      { itemId: 'potion', quantity: 1 },
    ]);
  });

  it('caps healing at max HP and refuses a use with no effect', () => {
    const hurt = gameInstance(testGameContent(), { id: 'mon-1', currentHp: 5 });
    const base = snapshotWith(
      hurt,
      bag({ items: [{ itemId: 'potion', quantity: 1 }] }),
    );
    // Max HP for species-a at level 5 is 21; two Potions cannot over-heal.
    const first = useItemOnParty(base, 'potion', { instanceId: 'mon-1' }, content);
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.snapshot.party.instances[0]!.currentHp).toBe(21);
    // Add a second Potion and try again at full HP.
    const full = gameSnapshot({
      party: first.snapshot.party.instances,
      bag: bag({ items: [{ itemId: 'potion', quantity: 1 }] }),
    });
    const refused = useItemOnParty(full, 'potion', { instanceId: 'mon-1' }, content);
    expect(refused).toEqual({ ok: false, reason: 'no-effect' });
    expect(full.bag.items).toHaveLength(1);
  });

  it('refuses healing a fainted Pokémon but a Revive restores half max HP', () => {
    const fainted = gameInstance(testGameContent(), {
      id: 'mon-1',
      currentHp: 0,
    });
    const base = snapshotWith(
      fainted,
      bag({ items: [{ itemId: 'potion', quantity: 1 }, { itemId: 'revive', quantity: 1 }] }),
    );
    expect(
      useItemOnParty(base, 'potion', { instanceId: 'mon-1' }, content),
    ).toEqual({ ok: false, reason: 'target-fainted' });
    const revived = useItemOnParty(
      base,
      'revive',
      { instanceId: 'mon-1' },
      content,
    );
    expect(revived.ok).toBe(true);
    if (!revived.ok) return;
    expect(revived.snapshot.party.instances[0]!.currentHp).toBe(10);
  });

  it('cures only the status the item covers', () => {
    const poisoned = gameInstance(testGameContent(), {
      id: 'mon-1',
      status: 'psn',
    });
    const burned = gameInstance(testGameContent(), {
      id: 'mon-2',
      status: 'brn',
    });
    const base = gameSnapshot({
      party: [poisoned, burned],
      bag: bag({ items: [{ itemId: 'antidote', quantity: 1 }] }),
    });
    expect(
      useItemOnParty(base, 'antidote', { instanceId: 'mon-2' }, content),
    ).toEqual({ ok: false, reason: 'no-effect' });
    const cured = useItemOnParty(
      base,
      'antidote',
      { instanceId: 'mon-1' },
      content,
    );
    expect(cured.ok).toBe(true);
    if (!cured.ok) return;
    expect(cured.snapshot.party.instances[0]!.status).toBe('none');
    expect(cured.snapshot.bag.items).toEqual([]);
  });

  it('restores PP for one chosen move and requires the move target', () => {
    const mon = gameInstance(testGameContent(), {
      id: 'mon-1',
      moves: [
        { moveId: 'move-a', currentPp: 3 },
        { moveId: 'move-b', currentPp: 40 },
      ],
    });
    const base = gameSnapshot({
      party: [mon],
      bag: bag({ items: [{ itemId: 'ether', quantity: 1 }] }),
    });
    expect(
      useItemOnParty(base, 'ether', { instanceId: 'mon-1' }, content),
    ).toEqual({ ok: false, reason: 'move-required' });
    const restored = useItemOnParty(
      base,
      'ether',
      { instanceId: 'mon-1', moveId: 'move-a' },
      content,
    );
    expect(restored.ok).toBe(true);
    if (!restored.ok) return;
    expect(restored.snapshot.party.instances[0]!.moves[0]!.currentPp).toBe(13);
  });

  it('does not use items from Storage or a missing item id', () => {
    const mon = gameInstance(testGameContent(), { id: 'mon-1', currentHp: 1 });
    const base = gameSnapshot({
      party: [mon],
      boxes: [[gameInstance(testGameContent(), { id: 'boxed', currentHp: 1 })]],
      bag: bag({ items: [{ itemId: 'potion', quantity: 1 }, { itemId: 'x-attack', quantity: 1 }] }),
    });
    expect(
      useItemOnParty(base, 'potion', { instanceId: 'boxed' }, content),
    ).toEqual({ ok: false, reason: 'target-not-in-party' });
    expect(
      useItemOnParty(base, 'antidote', { instanceId: 'mon-1' }, content),
    ).toEqual({ ok: false, reason: 'item-not-found' });
    expect(
      useItemOnParty(base, 'x-attack', { instanceId: 'mon-1' }, content),
    ).toEqual({ ok: false, reason: 'item-not-usable' });
  });

  it('uses a consumable evolution item only when the target can evolve', () => {
    const baseContent = testGameContent();
    const gameContent = {
      save: {
        ...baseContent.save,
        itemIds: [...baseContent.save.itemIds, 'fire-stone'],
      },
      progression: {
        ...baseContent.progression,
        evolutionOutcomes: [
          {
            id: 'evo-item-a-b',
            sourceFormKey: 'species-a',
            targetFormKey: 'species-b',
            method: 'use-item' as const,
            conditions: [],
            itemUse: { itemId: 'fire-stone', consumed: true as const },
            cancellable: true as const,
            designText: 'use a Fire Stone',
          },
        ],
      },
    };
    const member = gameInstance(gameContent, {
      id: 'mon-1',
      speciesId: 'species-a',
      level: 6,
    });
    const base = snapshotWith(
      member,
      bag({ items: [{ itemId: 'fire-stone', quantity: 2 }] }),
    );
    const evolved = useItemOnParty(
      base,
      'fire-stone',
      { instanceId: 'mon-1' },
      gameContent,
    );
    expect(evolved.ok).toBe(true);
    if (!evolved.ok) return;
    expect(evolved.snapshot.party.instances[0]!.speciesId).toBe('species-b');
    expect(evolved.snapshot.bag.items).toEqual([
      { itemId: 'fire-stone', quantity: 1 },
    ]);

    const ineligible = gameInstance(gameContent, {
      id: 'mon-2',
      speciesId: 'species-c',
      level: 6,
    });
    const refused = useItemOnParty(
      snapshotWith(ineligible, bag({ items: [{ itemId: 'fire-stone', quantity: 1 }] })),
      'fire-stone',
      { instanceId: 'mon-2' },
      gameContent,
    );
    expect(refused).toEqual({ ok: false, reason: 'no-effect' });
  });
});

describe('giving and taking held items', () => {
  it('gives one Bag item and refuses a target that already holds one', () => {
    const mon = gameInstance(testGameContent(), { id: 'mon-1' });
    const base = snapshotWith(
      mon,
      bag({ items: [{ itemId: 'miracle-seed', quantity: 2 }] }),
    );
    const given = giveHeldItem(base, 'miracle-seed', 'mon-1');
    expect(given.ok).toBe(true);
    if (!given.ok) return;
    expect(given.snapshot.party.instances[0]!.heldItemId).toBe('miracle-seed');
    expect(given.snapshot.bag.items).toEqual([
      { itemId: 'miracle-seed', quantity: 1 },
    ]);
    expect(giveHeldItem(given.snapshot, 'miracle-seed', 'mon-1')).toEqual({
      ok: false,
      reason: 'already-holds-item',
    });
  });

  it('takes a held item back into the Bag and refuses when nothing is held', () => {
    const mon = gameInstance(testGameContent(), {
      id: 'mon-1',
      heldItemId: 'miracle-seed',
    });
    const base = snapshotWith(mon, bag());
    const taken = takeHeldItem(base, 'mon-1');
    expect(taken.ok).toBe(true);
    if (!taken.ok) return;
    expect(taken.snapshot.party.instances[0]!.heldItemId).toBeNull();
    expect(taken.snapshot.bag.items).toEqual([
      { itemId: 'miracle-seed', quantity: 1 },
    ]);
    expect(takeHeldItem(taken.snapshot, 'mon-1')).toEqual({
      ok: false,
      reason: 'no-held-item',
    });
  });
});

describe('tossing Bag items', () => {
  it('tosses from the items pocket and never from key items', () => {
    const mon = gameInstance(testGameContent(), { id: 'mon-1' });
    const base = snapshotWith(
      mon,
      bag({
        items: [{ itemId: 'potion', quantity: 3 }],
        keyItems: [{ itemId: 'pokedex', quantity: 1 }],
      }),
    );
    const tossed = tossBagItem(base, 'items', 'potion', 2);
    expect(tossed.ok).toBe(true);
    if (!tossed.ok) return;
    expect(tossed.snapshot.bag.items).toEqual([
      { itemId: 'potion', quantity: 1 },
    ]);
    expect(tossBagItem(base, 'keyItems', 'pokedex', 1)).toEqual({
      ok: false,
      reason: 'key-item-not-tossable',
    });
    expect(tossBagItem(base, 'items', 'potion', 4)).toEqual({
      ok: false,
      reason: 'item-not-found',
    });
    expect(base.bag.keyItems).toEqual([{ itemId: 'pokedex', quantity: 1 }]);
  });
});
