import { describe, expect, it } from 'vitest';
import {
  applyQuestEffects,
  verifySaveChecksum,
  type Effect,
} from '@pokeworld/core';
import { testPendingSnapshot } from './support/snapshots';
import { testSaveFacts } from './support/save-facts';

describe('reusable effect application', () => {
  it('grants the starter kit, sets flags, and keeps a valid checksum', () => {
    const before = testPendingSnapshot();
    const effects: Effect[] = [
      { grantItem: { itemId: 'poke-ball', quantity: 10 } },
      { grantItem: { itemId: 'potion', quantity: 5 } },
      { setFlag: 'world.starter-kit-given' },
      { setFlag: 'world.handoff-complete' },
    ];
    const result = applyQuestEffects(before, effects, {
      facts: testSaveFacts(),
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.snapshot.bag.items).toEqual([
      { itemId: 'poke-ball', quantity: 10 },
      { itemId: 'potion', quantity: 5 },
    ]);
    expect(result.snapshot.flags).toEqual([
      'world.starter-kit-given',
      'world.handoff-complete',
    ]);
    expect(verifySaveChecksum(result.snapshot)).toBe(true);

    // Re-applying setFlag is a no-op; granting again adds to the stack.
    const again = applyQuestEffects(result.snapshot, effects, {
      facts: testSaveFacts(),
    });
    expect(again.ok).toBe(true);
    if (!again.ok) return;
    expect(again.snapshot.flags).toEqual(result.snapshot.flags);
    expect(again.snapshot.bag.items[0]).toEqual({
      itemId: 'poke-ball',
      quantity: 20,
    });
  });

  it('chooses one flag in an exclusive group, clears others, and leaves unsupported effects untouched', () => {
    const before = testPendingSnapshot();
    const group = {
      'world.form-base': 'form-choice',
      'world.form-other': 'form-choice',
    };
    const first = applyQuestEffects(
      before,
      [{ choose: 'world.form-base' }],
      { flagGroups: group },
    );
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const second = applyQuestEffects(
      first.snapshot,
      [{ choose: 'world.form-other' }],
      { flagGroups: group },
    );
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.snapshot.flags).toEqual(['world.form-other']);

    const unsupported = applyQuestEffects(before, [
      { grantMoney: 1000 },
      { acquireUnique: { speciesId: 'unique-a' } },
    ]);
    expect(unsupported).toEqual({
      ok: false,
      reason: 'unsupported-effect',
      effectIndex: 1,
    });
    expect(before.bag.items).toEqual([]);
    expect(before.player.money).toBe(3000);

    const unknownItem = applyQuestEffects(
      before,
      [{ grantItem: { itemId: 'not-an-item' } }],
      { facts: testSaveFacts() },
    );
    expect(unknownItem).toMatchObject({
      ok: false,
      reason: 'unknown-item',
    });
  });

  it('routes quest discovery and unique acquisition through injected domain operations', () => {
    const before = testPendingSnapshot();
    const calls: string[] = [];
    const result = applyQuestEffects(
      before,
      [
        { discoverQuest: 'side.example' },
        { acquireUnique: { speciesId: 'unique-a' } },
      ],
      {
        discoverQuest: (snapshot, questId) => {
          calls.push(`discover:${questId}`);
          return snapshot;
        },
        acquireUnique: (snapshot, speciesId) => {
          calls.push(`acquire:${speciesId}`);
          return snapshot;
        },
      },
    );
    expect(result.ok).toBe(true);
    expect(calls).toEqual(['discover:side.example', 'acquire:unique-a']);
  });
});
