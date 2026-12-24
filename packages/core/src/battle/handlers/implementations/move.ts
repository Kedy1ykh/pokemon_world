import type { BattleHandlerImplementation } from '../registry';
import { BATTLE_MOVE_HANDLERS_A } from './move-a';

/**
 * Slice move handler implementations are appended here by the move-handler
 * ticket. Each definition registers the hooks its move needs; the engine
 * dispatches it by (kind, handlerId) and reports a missing implementation
 * deterministically.
 *
 * Also append the handler id to
 * `content/handlers/move-implementations.ts` so the slice-coverage gate sees
 * the implementation. The content list is the validation existence registry;
 * this list is the runtime hook registry.
 */
export const BATTLE_MOVE_HANDLERS: readonly BattleHandlerImplementation[] = [
  ...BATTLE_MOVE_HANDLERS_A,
];
