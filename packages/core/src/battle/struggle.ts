import type { MoveRecord } from '../content';
import { STRUGGLE_MOVE_ID } from './move-utils';

/**
 * Struggle is an engine move, not authored content. It is typeless (no STAB,
 * neutral type effectiveness), 50 power, physical, never misses, and recoils
 * 1/4 of damage dealt. The engine special-cases its typeless and recoil rules.
 */
export const STRUGGLE_MOVE: MoveRecord = {
  id: STRUGGLE_MOVE_ID,
  name: 'Struggle',
  type: 'normal',
  category: 'physical',
  target: 'normal',
  basePower: 50,
  accuracy: null,
  pp: 1,
  priority: 0,
  critStage: 0,
  flags: [],
  effect: { kind: 'damage' },
};
