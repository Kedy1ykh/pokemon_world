import type { BattleHandlerRegistry } from '../registry';
import { createBattleHandlerRegistry } from '../registry';
import { BATTLE_ABILITY_HANDLERS } from './ability';
import { BATTLE_ITEM_HANDLERS } from './item';
import { BATTLE_MOVE_HANDLERS } from './move';

export {
  BATTLE_ABILITY_HANDLERS,
  BATTLE_ITEM_HANDLERS,
  BATTLE_MOVE_HANDLERS,
};

export const BATTLE_HANDLER_IMPLEMENTATIONS = [
  ...BATTLE_MOVE_HANDLERS,
  ...BATTLE_ABILITY_HANDLERS,
  ...BATTLE_ITEM_HANDLERS,
] as const;

export const BATTLE_HANDLER_REGISTRY: BattleHandlerRegistry =
  createBattleHandlerRegistry(BATTLE_HANDLER_IMPLEMENTATIONS);
