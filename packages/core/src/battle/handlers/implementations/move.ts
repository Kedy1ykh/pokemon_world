import type { BattleHandlerImplementation } from '../registry';
import { BATTLE_MOVE_HANDLERS_A } from './move-a';
import { BATTLE_MOVE_HANDLERS_B } from './move-b';

/**
 * Slice move handler implementations. Each definition registers the hooks its
 * move needs; the engine dispatches it by (kind, handlerId) and reports a
 * missing implementation deterministically.
 *
 * Also append the handler id to
 * `content/handlers/move-implementations.ts` so the slice-coverage gate sees
 * the implementation. The content list is the validation existence registry;
 * this list is the runtime hook registry.
 *
 * The slice handler tickets are split into segments: part A lives in
 * `move-a.ts` and part B in `move-b.ts`. Keep every segment's spread here.
 */
export const BATTLE_MOVE_HANDLERS: readonly BattleHandlerImplementation[] = [
  ...BATTLE_MOVE_HANDLERS_A,
  ...BATTLE_MOVE_HANDLERS_B,
];
