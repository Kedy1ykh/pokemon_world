import type { BattleHandlerRegistry } from '../registry';
import { createBattleHandlerRegistry } from '../registry';
import { ABILITY_HANDLER_IMPLEMENTATIONS } from './ability';
import { ITEM_HANDLER_IMPLEMENTATIONS } from './item';
import { MOVE_HANDLER_IMPLEMENTATIONS } from './move';

export {
  ABILITY_HANDLER_IMPLEMENTATIONS,
  ITEM_HANDLER_IMPLEMENTATIONS,
  MOVE_HANDLER_IMPLEMENTATIONS,
};

export const BATTLE_HANDLER_IMPLEMENTATIONS = [
  ...MOVE_HANDLER_IMPLEMENTATIONS,
  ...ABILITY_HANDLER_IMPLEMENTATIONS,
  ...ITEM_HANDLER_IMPLEMENTATIONS,
] as const;

export const BATTLE_HANDLER_REGISTRY: BattleHandlerRegistry =
  createBattleHandlerRegistry(BATTLE_HANDLER_IMPLEMENTATIONS);
