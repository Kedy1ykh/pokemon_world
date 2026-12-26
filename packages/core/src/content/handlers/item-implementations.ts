/**
 * Item, ball, and Battle Bag use-item handler ids with a working
 * implementation. Slice item and ball handler tickets append every
 * slice-reachable handler here after its behavior and tests land; non-slice
 * items stay M2.
 */
import { ITEM_M2_A1_IMPLEMENTATIONS } from './m2/item-m2-a1';
import { ITEM_M2_A2_IMPLEMENTATIONS } from './m2/item-m2-a2';
import { ITEM_M2_B1_IMPLEMENTATIONS } from './m2/item-m2-b1';
import { ITEM_M2_B2_IMPLEMENTATIONS } from './m2/item-m2-b2';
import { ITEM_M2_C1_IMPLEMENTATIONS } from './m2/item-m2-c1';
import { ITEM_M2_C2_IMPLEMENTATIONS } from './m2/item-m2-c2';
import { ITEM_M2_BATTLE_USE_IMPLEMENTATIONS } from './m2/item-m2-battle-use';
import {
  FORM_TRIGGER_ITEM_IMPLEMENTATIONS
} from './m2/form-triggers-m2';

const SLICE_ITEM_HANDLER_IMPLEMENTATIONS: readonly string[] = [
  'antidote',
  'awakening',
  'beast-ball',
  'burn-heal',
  'dire-hit',
  'dive-ball',
  'dream-ball',
  'dusk-ball',
  'fast-ball',
  'friend-ball',
  'great-ball',
  'guard-spec',
  'heal-ball',
  'heavy-ball',
  'ice-heal',
  'level-ball',
  'love-ball',
  'lure-ball',
  'luxury-ball',
  'master-ball',
  'miracle-seed',
  'moon-ball',
  'nest-ball',
  'net-ball',
  'oran-berry',
  'paralyze-heal',
  'poke-ball',
  'potion',
  'premier-ball',
  'quick-ball',
  'repeat-ball',
  'silk-scarf',
  'super-potion',
  'timer-ball',
  'ultra-ball',
  'x-accuracy',
  'x-attack',
  'x-defense',
  'x-sp-atk',
  'x-sp-def',
  'x-speed',
];

/** Every implemented id, sorted; the M2 batches append their ids above. */
export const ITEM_HANDLER_IMPLEMENTATIONS: readonly string[] = [
  ...SLICE_ITEM_HANDLER_IMPLEMENTATIONS,
  ...ITEM_M2_A1_IMPLEMENTATIONS,
  ...ITEM_M2_A2_IMPLEMENTATIONS,
  ...ITEM_M2_B1_IMPLEMENTATIONS,
  ...ITEM_M2_B2_IMPLEMENTATIONS,
  ...ITEM_M2_C1_IMPLEMENTATIONS,
  ...ITEM_M2_C2_IMPLEMENTATIONS,
  ...ITEM_M2_BATTLE_USE_IMPLEMENTATIONS,
  ...FORM_TRIGGER_ITEM_IMPLEMENTATIONS,
].sort();
