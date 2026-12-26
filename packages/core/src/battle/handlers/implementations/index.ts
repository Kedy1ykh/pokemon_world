import type { BattleHandlerRegistry } from '../registry';
import { createBattleHandlerRegistry } from '../registry';
import { BATTLE_ABILITY_HANDLERS } from './ability';
import { BATTLE_MOVE_HANDLERS_M2_A1 } from './move-m2-a1';
import { BATTLE_MOVE_HANDLERS_M2_A2 } from './move-m2-a2';
import { BATTLE_MOVE_HANDLERS_M2_A3 } from './move-m2-a3';
import { BATTLE_MOVE_HANDLERS_M2_B1 } from './move-m2-b1';
import { BATTLE_MOVE_HANDLERS_M2_B2 } from './move-m2-b2';
import { BATTLE_MOVE_HANDLERS_M2_B3 } from './move-m2-b3';
import { BATTLE_MOVE_HANDLERS_M2_C1 } from './move-m2-c1';
import { BATTLE_MOVE_HANDLERS_M2_C2 } from './move-m2-c2';
import { BATTLE_MOVE_HANDLERS_M2_C3 } from './move-m2-c3';
import { BATTLE_MOVE_HANDLERS_M2_D1 } from './move-m2-d1';
import { BATTLE_MOVE_HANDLERS_M2_D2 } from './move-m2-d2';
import { BATTLE_MOVE_HANDLERS_M2_D3 } from './move-m2-d3';
import { BATTLE_ABILITY_HANDLERS_M2_A1 } from './ability-m2-a1';
import { BATTLE_ABILITY_HANDLERS_M2_A2 } from './ability-m2-a2';
import { BATTLE_ABILITY_HANDLERS_M2_B1 } from './ability-m2-b1';
import { BATTLE_ABILITY_HANDLERS_M2_B2 } from './ability-m2-b2';
import { BATTLE_ABILITY_HANDLERS_M2_C1 } from './ability-m2-c1';
import { BATTLE_ABILITY_HANDLERS_M2_C2 } from './ability-m2-c2';
import { BATTLE_ITEM_HANDLERS_M2_A1 } from './item-m2-a1';
import { BATTLE_ITEM_HANDLERS_M2_A2 } from './item-m2-a2';
import { BATTLE_ITEM_HANDLERS_M2_B1 } from './item-m2-b1';
import { BATTLE_ITEM_HANDLERS_M2_B2 } from './item-m2-b2';
import { BATTLE_ITEM_HANDLERS_M2_C1 } from './item-m2-c1';
import { BATTLE_ITEM_HANDLERS_M2_C2 } from './item-m2-c2';
import { BATTLE_ITEM_HANDLERS_M2_BATTLE_USE } from './item-m2-battle-use';
import { BATTLE_FORM_TRIGGER_HANDLERS } from './form-triggers-m2';
import { BATTLE_ITEM_HANDLERS } from './item';
import { BATTLE_MOVE_HANDLERS } from './move';

export {
  BATTLE_ABILITY_HANDLERS,
  BATTLE_ITEM_HANDLERS,
  BATTLE_MOVE_HANDLERS,
};

export const BATTLE_HANDLER_IMPLEMENTATIONS = [
  ...BATTLE_MOVE_HANDLERS,
  ...BATTLE_MOVE_HANDLERS_M2_A1,
  ...BATTLE_MOVE_HANDLERS_M2_A2,
  ...BATTLE_MOVE_HANDLERS_M2_A3,
  ...BATTLE_MOVE_HANDLERS_M2_B1,
  ...BATTLE_MOVE_HANDLERS_M2_B2,
  ...BATTLE_MOVE_HANDLERS_M2_B3,
  ...BATTLE_MOVE_HANDLERS_M2_C1,
  ...BATTLE_MOVE_HANDLERS_M2_C2,
  ...BATTLE_MOVE_HANDLERS_M2_C3,
  ...BATTLE_MOVE_HANDLERS_M2_D1,
  ...BATTLE_MOVE_HANDLERS_M2_D2,
  ...BATTLE_MOVE_HANDLERS_M2_D3,
  ...BATTLE_ABILITY_HANDLERS,
  ...BATTLE_ABILITY_HANDLERS_M2_A1,
  ...BATTLE_ABILITY_HANDLERS_M2_A2,
  ...BATTLE_ABILITY_HANDLERS_M2_B1,
  ...BATTLE_ABILITY_HANDLERS_M2_B2,
  ...BATTLE_ABILITY_HANDLERS_M2_C1,
  ...BATTLE_ABILITY_HANDLERS_M2_C2,
  ...BATTLE_FORM_TRIGGER_HANDLERS,
  ...BATTLE_ITEM_HANDLERS,
  ...BATTLE_ITEM_HANDLERS_M2_A1,
  ...BATTLE_ITEM_HANDLERS_M2_A2,
  ...BATTLE_ITEM_HANDLERS_M2_B1,
  ...BATTLE_ITEM_HANDLERS_M2_B2,
  ...BATTLE_ITEM_HANDLERS_M2_C1,
  ...BATTLE_ITEM_HANDLERS_M2_C2,
  ...BATTLE_ITEM_HANDLERS_M2_BATTLE_USE,
] as const;

export const BATTLE_HANDLER_REGISTRY: BattleHandlerRegistry =
  createBattleHandlerRegistry(BATTLE_HANDLER_IMPLEMENTATIONS);
