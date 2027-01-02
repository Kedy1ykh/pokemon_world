import {
  applyQuestEffects,
  ownedItemCount,
  type GameContent,
  type SaveSnapshot,
} from '@pokeworld/core';

/**
 * The accepted Gimmighoul Chest loop (#19/#28): defeating or capturing the
 * base Chest form yields 100 Gimmighoul Coins. The chest is an ordinary wild
 * spawn, so the sub-area-leave-or-rest rule refreshes it without any saved
 * claim state. The per-save 999-coin limit is enforced when the coins land:
 * the tenth chest therefore brings the Bag to 999 rather than 1,000.
 */
export const GIMMIGHOUL_CHEST_SPECIES_ID = 'gimmighoul';
export const GIMMIGHOUL_CHEST_FORM_KEY = 'gimmighoul';
export const GIMMIGHOUL_COIN_ITEM_ID = 'gimmighoul-coin';
export const GIMMIGHOUL_CHEST_COIN_YIELD = 100;

export function isGimmighoulChest(
  speciesId: string,
  formKey: string,
): boolean {
  return (
    speciesId === GIMMIGHOUL_CHEST_SPECIES_ID &&
    formKey === GIMMIGHOUL_CHEST_FORM_KEY
  );
}

/** How many coins one chest can still add without crossing the per-save cap. */
export function gimmighoulChestCoinGrant(
  snapshot: SaveSnapshot,
  content: GameContent,
): number {
  const current = ownedItemCount(snapshot, GIMMIGHOUL_COIN_ITEM_ID);
  const cap = (content.save.itemLimits ?? [])
    .filter((limit) => limit.itemIds.includes(GIMMIGHOUL_COIN_ITEM_ID))
    .reduce<number | null>(
      (smallest, limit) =>
        smallest === null ? limit.limit : Math.min(smallest, limit.limit),
      null,
    );
  const target =
    cap === null
      ? current + GIMMIGHOUL_CHEST_COIN_YIELD
      : Math.min(cap, current + GIMMIGHOUL_CHEST_COIN_YIELD);
  return Math.max(0, target - current);
}

/**
 * Put one chest's coins into the Bag through the shared item-grant path.
 * At the cap the snapshot is returned unchanged; the chest itself is still
 * defeated/captured and the ordinary respawn rule still refreshes it.
 */
export function grantGimmighoulChestCoins(
  snapshot: SaveSnapshot,
  content: GameContent,
): SaveSnapshot {
  const quantity = gimmighoulChestCoinGrant(snapshot, content);
  if (quantity <= 0) return snapshot;
  const applied = applyQuestEffects(
    snapshot,
    [{ grantItem: { itemId: GIMMIGHOUL_COIN_ITEM_ID, quantity } }],
    { facts: content.save },
  );
  if (!applied.ok) {
    throw new Error(
      `The Gimmighoul Chest coin yield could not be granted: ${applied.reason}.`,
    );
  }
  return applied.snapshot;
}
