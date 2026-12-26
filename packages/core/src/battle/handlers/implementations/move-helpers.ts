import type { MoveRecord } from '../../../content';
import type { BattleHandlerContext } from '../context';
import type { BattleSideId } from '../../types';

export const FAIL_MESSAGE = 'But it failed!';

/**
 * Whether the active move makes contact with its target. `modifiers.contact`
 * carries the move-start changes (Long Reach, Punching Glove); callers pass
 * the current move's modifiers, and undefined falls back to the move flags.
 */
export function moveMakesContact(
  source: { readonly heldItemId: string | null },
  move: MoveRecord | undefined,
  modifiers: { readonly contact: boolean } | undefined,
): boolean {
  if (move === undefined) return false;
  if (modifiers === undefined) {
    if (!move.flags.includes('contact')) return false;
  } else if (!modifiers.contact) {
    return false;
  }
  if (source.heldItemId === 'protective-pads') return false;
  if (
    source.heldItemId === 'punching-glove' &&
    move.flags.includes('punch')
  ) {
    return false;
  }
  return true;
}

/** Emits the canonical failed-move event for the current move. */
export function failMove(
  ctx: BattleHandlerContext,
  message: string = FAIL_MESSAGE,
): void {
  if (ctx.flags !== null) ctx.flags.failed = true;
  const moveId = ctx.currentMove?.move.id;
  ctx.emit({
    kind: 'move-failed',
    side: ctx.side,
    ...(moveId === undefined ? {} : { moveId }),
    message,
  });
}

export interface ConfuseTargetOptions {
  /**
   * The side that caused the confusion. It defaults to the move's user for
   * move-inflicted confusion; self-inflicted confusion (Thrash's end, a
   * flavor-disliked Berry) passes the target's own side.
   */
  readonly sourceSide?: BattleSideId;
  /** Stable move or item id recorded on the volatile. */
  readonly sourceMoveId?: string;
}

/**
 * Confuses the target under the accepted Gen IX/Showdown semantics: a fainted
 * target or one already confused is skipped, Safeguard/misty protection is
 * decided by the volatile hook, and the 2-5 turn duration is rolled only
 * after the volatile was accepted. The message is emitted only when the
 * confusion actually applies.
 */
export function confuseTarget(
  ctx: BattleHandlerContext,
  targetSide: BattleSideId,
  options: ConfuseTargetOptions = {},
): boolean {
  const target = ctx.active(targetSide);
  if (target.fainted || target.hp <= 0) return false;
  if (ctx.getVolatile(targetSide, 'confusion') !== undefined) return false;
  const applied = ctx.setVolatile(targetSide, {
    id: 'confusion',
    sourceSide: options.sourceSide ?? ctx.side,
    ...(options.sourceMoveId === undefined
      ? {}
      : { sourceMoveId: options.sourceMoveId }),
  });
  if (!applied) return false;
  const volatile = ctx.getVolatile(targetSide, 'confusion');
  if (volatile !== undefined) {
    volatile.turnsRemaining = 2 + ctx.rng.nextInt(4);
  }
  ctx.message(`${ctx.name(target)} became confused!`);
  return true;
}
