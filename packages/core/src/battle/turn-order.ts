import type { BattleChoice, BattleSideId } from './types';
import type { BattleRng } from './rng';

/**
 * Sorting group: switches first, then items/balls/runs, then moves. Within
 * moves, move priority and effective Speed decide order; Trick Room reverses
 * Speed within a priority bracket.
 */
export interface TurnOrderEntry {
  side: BattleSideId;
  choice: BattleChoice;
  actorInstanceId: string | null;
  group: number;
  priority: number;
  speed: number;
  randomTie: boolean;
}

export function turnActionGroup(choice: BattleChoice): number {
  if (choice.type === 'switch') return 2;
  if (choice.type === 'item' || choice.type === 'catch' || choice.type === 'run') {
    return 1;
  }
  if (choice.type === 'move') return 0;
  return -1;
}

function compareEntries(
  left: TurnOrderEntry,
  right: TurnOrderEntry,
  trickRoom: boolean,
): number {
  if (left.group !== right.group) return right.group - left.group;
  if (left.priority !== right.priority) return right.priority - left.priority;
  if (left.speed !== right.speed) {
    return trickRoom ? left.speed - right.speed : right.speed - left.speed;
  }
  return 0;
}

export function orderTurnEntries(
  entries: readonly TurnOrderEntry[],
  rng: BattleRng,
  trickRoom: boolean,
): TurnOrderEntry[] {
  const ordered = [...entries].sort((left, right) =>
    compareEntries(left, right, trickRoom),
  );
  // Only Speed ties between moves are random; switches and items keep their
  // deterministic player-first order.
  let index = 0;
  while (index < ordered.length) {
    const first = ordered[index]!;
    let end = index + 1;
    while (
      end < ordered.length &&
      compareEntries(first, ordered[end]!, trickRoom) === 0
    ) {
      end += 1;
    }
    const groupLength = end - index;
    if (groupLength > 1 && first.randomTie) {
      for (let cursor = end - 1; cursor > index; cursor -= 1) {
        const swapWith = index + rng.nextInt(cursor - index + 1);
        const current = ordered[cursor]!;
        ordered[cursor] = ordered[swapWith]!;
        ordered[swapWith] = current;
      }
    }
    index = end;
  }
  return ordered;
}
