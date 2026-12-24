import type { BattleHandlerImplementation } from '../registry';

/**
 * Slice held-item, ball, and bag-item handler implementations are appended
 * here by the ability/item-handler ticket. Also append the handler id to
 * `content/handlers/item-implementations.ts` for the coverage gate.
 */
export const BATTLE_ITEM_HANDLERS: readonly BattleHandlerImplementation[] = [];
