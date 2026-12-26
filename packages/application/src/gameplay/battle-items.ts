import { consumeBagItem, type SaveSnapshotV1 } from '@pokeworld/core';
import type { GameplaySaveHost } from './host';

export type BattleItemConsumeFailure =
  | 'no-active-save'
  | 'insufficient-items'
  | 'invalid-quantity';

export type BattleItemConsumeResult =
  | { readonly ok: true; readonly snapshot: SaveSnapshotV1 }
  | { readonly ok: false; readonly reason: BattleItemConsumeFailure };

/**
 * Apply one successful engine `bag-item-used` event to the working save. The
 * engine never mutates the Bag; a no-effect item use is rejected before a
 * turn starts, so only a consumed use reaches this mutation. This does not
 * write a save; the battle-end commit includes the consumed item.
 */
export function consumeUsedBagItem(
  host: GameplaySaveHost,
  itemId: string,
): BattleItemConsumeResult {
  const snapshot = host.currentSnapshot();
  if (snapshot === null) return { ok: false, reason: 'no-active-save' };
  const result = consumeBagItem(snapshot, itemId);
  if (!result.ok) return { ok: false, reason: result.reason };
  host.applySnapshot(result.snapshot);
  return { ok: true, snapshot: result.snapshot };
}
