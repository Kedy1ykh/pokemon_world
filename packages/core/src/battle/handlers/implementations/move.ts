import type { BattleHandlerImplementation } from '../registry';

/**
 * Slice move handler implementations are appended here by the move-handler
 * ticket. Each row registers the hooks its move needs; the engine dispatches
 * them by (kind, handlerId) and reports a missing implementation
 * deterministically.
 */
export const MOVE_HANDLER_IMPLEMENTATIONS: readonly BattleHandlerImplementation[] = [];
