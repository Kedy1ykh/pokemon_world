import { computeSaveChecksum } from './checksum';
import type { ItemStack } from './sections/bag';
import {
  saveSnapshotBodyV1Schema,
  type SaveSnapshotV1,
} from './snapshot';

export type BagConsumeFailure = 'insufficient-items' | 'invalid-quantity';

export type BagConsumeResult =
  | { readonly ok: true; readonly snapshot: SaveSnapshotV1 }
  | { readonly ok: false; readonly reason: BagConsumeFailure };

/**
 * Remove items from the Bag. Battle events consume thrown balls and used
 * items through this primitive; the engine never mutates the Bag itself.
 * A failed consume changes nothing.
 */
export function consumeBagItem(
  snapshot: SaveSnapshotV1,
  itemId: string,
  quantity = 1,
): BagConsumeResult {
  if (!Number.isInteger(quantity) || quantity <= 0) {
    return { ok: false, reason: 'invalid-quantity' };
  }
  const total = [
    ...snapshot.bag.items,
    ...snapshot.bag.keyItems,
    ...snapshot.bag.tms,
  ]
    .filter((stack) => stack.itemId === itemId)
    .reduce((sum, stack) => sum + stack.quantity, 0);
  if (total < quantity) {
    return { ok: false, reason: 'insufficient-items' };
  }
  let remaining = quantity;
  const consumePocket = (stacks: readonly ItemStack[]): ItemStack[] =>
    stacks.flatMap((stack) => {
      if (stack.itemId !== itemId || remaining <= 0) return [{ ...stack }];
      const taken = Math.min(stack.quantity, remaining);
      remaining -= taken;
      const quantityLeft = stack.quantity - taken;
      return quantityLeft > 0 ? [{ ...stack, quantity: quantityLeft }] : [];
    });
  const bag = {
    items: consumePocket(snapshot.bag.items),
    keyItems: consumePocket(snapshot.bag.keyItems),
    tms: consumePocket(snapshot.bag.tms),
  };
  const { checksum: _checksum, ...rest } = snapshot;
  const body = saveSnapshotBodyV1Schema.parse({ ...rest, bag });
  return {
    ok: true,
    snapshot: { ...body, checksum: computeSaveChecksum(body) },
  };
}

/** One thrown ball is consumed even when the catch fails. */
export function consumeBall(
  snapshot: SaveSnapshotV1,
  ballId: string,
): BagConsumeResult {
  return consumeBagItem(snapshot, ballId, 1);
}

