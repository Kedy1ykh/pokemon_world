import type { MoveRecord, MoveTarget } from '../content';

export const STRUGGLE_MOVE_ID = 'struggle';

/**
 * Moves the accepted wild AI must not select while another usable move exists.
 */
export const SELF_KO_MOVE_IDS: readonly string[] = [
  'explosion',
  'self-destruct',
  'misty-explosion',
  'memento',
  'final-gambit',
  'healing-wish',
  'lunar-dance',
];

const SELF_TARGETS: ReadonlySet<MoveTarget> = new Set<MoveTarget>([
  'self',
  'allies',
  'ally-side',
  'ally-team',
  'adjacent-ally-or-self',
]);

const OPPONENT_ACTIVE_TARGETS: ReadonlySet<MoveTarget> = new Set<MoveTarget>([
  'normal',
  'any',
  'adjacent-foe',
  'all-adjacent-foes',
  'all-adjacent',
  'random-normal',
  'scripted',
]);

export function moveTargetsSelf(move: MoveRecord): boolean {
  return SELF_TARGETS.has(move.target);
}

export function moveTargetsOpponentSide(move: MoveRecord): boolean {
  return move.target === 'foe-side';
}

/**
 * True for moves that directly target the opposing active Pokémon (and thus
 * can be type-immune). Field, side, hazard, and self moves are excluded.
 */
export function moveTargetsOpponentActive(move: MoveRecord): boolean {
  return OPPONENT_ACTIVE_TARGETS.has(move.target);
}

export function moveIsDamaging(move: MoveRecord): boolean {
  return move.category !== 'status' && move.basePower !== null;
}

export function isSelfKoMove(moveId: string): boolean {
  return SELF_KO_MOVE_IDS.includes(moveId);
}
