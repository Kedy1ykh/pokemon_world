import type { ShopRecord } from '../content/records/shops';
import { replaceSaveBody } from '../save/mutate';
import type { SaveSnapshot } from '../save/snapshot';

export type ShopFailureReason =
  | 'unknown-item'
  | 'invalid-quantity'
  | 'insufficient-money'
  | 'insufficient-items';

export type ShopResult =
  | { readonly ok: true; readonly snapshot: SaveSnapshot }
  | { readonly ok: false; readonly reason: ShopFailureReason };

/** How many of an item the Bag holds across every pocket. */
export function ownedItemCount(snapshot: SaveSnapshot, itemId: string): number {
  return [
    ...snapshot.bag.items,
    ...snapshot.bag.keyItems,
    ...snapshot.bag.tms,
  ]
    .filter((stack) => stack.itemId === itemId)
    .reduce((total, stack) => total + stack.quantity, 0);
}

function addToItemsPocket(
  snapshot: SaveSnapshot,
  itemId: string,
  quantity: number,
): SaveSnapshot['bag'] {
  const existing = snapshot.bag.items.find((stack) => stack.itemId === itemId);
  return {
    ...snapshot.bag,
    items:
      existing === undefined
        ? [...snapshot.bag.items, { itemId, quantity }]
        : snapshot.bag.items.map((stack) =>
            stack.itemId === itemId
              ? { ...stack, quantity: stack.quantity + quantity }
              : stack,
          ),
  };
}

/**
 * Buy from an authored shop. The shop restocks without limit; a purchase
 * moves money into the Bag or fails without changing either. Prices come from
 * the authored stock (validated against the item economy).
 */
export function buyShopItem(
  snapshot: SaveSnapshot,
  shop: Pick<ShopRecord, 'stock'>,
  itemId: string,
  quantity: number,
): ShopResult {
  if (!Number.isInteger(quantity) || quantity <= 0) {
    return { ok: false, reason: 'invalid-quantity' };
  }
  const entry = shop.stock.find((line) => line.itemId === itemId);
  if (entry === undefined) return { ok: false, reason: 'unknown-item' };
  const cost = entry.buyPrice * quantity;
  if (snapshot.player.money < cost) {
    return { ok: false, reason: 'insufficient-money' };
  }
  return {
    ok: true,
    snapshot: replaceSaveBody(snapshot, {
      player: { ...snapshot.player, money: snapshot.player.money - cost },
      bag: addToItemsPocket(snapshot, itemId, quantity),
    }),
  };
}

/**
 * Sell from the items pocket at the authored 50% sell price. Key items, TMs,
 * and held items on Pokémon are never in the items pocket, so they cannot be
 * sold here.
 */
export function sellShopItem(
  snapshot: SaveSnapshot,
  itemId: string,
  quantity: number,
  sellPrice: number,
): ShopResult {
  if (!Number.isInteger(quantity) || quantity <= 0) {
    return { ok: false, reason: 'invalid-quantity' };
  }
  if (!Number.isInteger(sellPrice) || sellPrice < 0) {
    return { ok: false, reason: 'unknown-item' };
  }
  const stack = snapshot.bag.items.find((item) => item.itemId === itemId);
  if (stack === undefined || stack.quantity < quantity) {
    return { ok: false, reason: 'insufficient-items' };
  }
  const items = snapshot.bag.items.flatMap((item) => {
    if (item.itemId !== itemId) return [item];
    const left = item.quantity - quantity;
    return left > 0 ? [{ itemId: item.itemId, quantity: left }] : [];
  });
  return {
    ok: true,
    snapshot: replaceSaveBody(snapshot, {
      player: {
        ...snapshot.player,
        money: snapshot.player.money + sellPrice * quantity,
      },
      bag: { ...snapshot.bag, items },
    }),
  };
}

/** The items pocket's sellable lines; key items and TMs are never listed. */
export function sellableItems(snapshot: SaveSnapshot): readonly {
  readonly itemId: string;
  readonly quantity: number;
}[] {
  return snapshot.bag.items.map((stack) => ({
    itemId: stack.itemId,
    quantity: stack.quantity,
  }));
}
