import { describe, expect, it } from 'vitest';
import { reorderMove } from '@pokeworld/core';
import { gameInstance, testGameContent } from './support/game-content';

const game = testGameContent();
const instance = gameInstance(game, {
  id: 'mon-1',
  moves: [
    { moveId: 'move-a', currentPp: 3 },
    { moveId: 'move-b', currentPp: 4 },
    { moveId: 'move-c', currentPp: 5 },
  ],
});

describe('reorderMove', () => {
  it('moves a known move to another slot and keeps its current PP', () => {
    const reordered = reorderMove(instance, 'move-a', 2);
    expect(reordered.moves.map((slot) => slot.moveId)).toEqual([
      'move-b',
      'move-c',
      'move-a',
    ]);
    expect(reordered.moves[2]).toEqual({ moveId: 'move-a', currentPp: 3 });
  });

  it('leaves the instance untouched for unknown, out-of-range, and no-op targets', () => {
    expect(reorderMove(instance, 'missing', 1)).toBe(instance);
    expect(reorderMove(instance, 'move-a', -1)).toBe(instance);
    expect(reorderMove(instance, 'move-a', 3)).toBe(instance);
    expect(reorderMove(instance, 'move-a', 0)).toBe(instance);
  });
});
