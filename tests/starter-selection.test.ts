import { describe, expect, it } from 'vitest';
import {
  STARTER_POOL_COUNT,
  selectStarterPool,
  starterSelectionConfigSchema,
  type StarterPoolEntry,
} from '@pokeworld/core';

const pool: StarterPoolEntry[] = [
  { id: 'bulbasaur' },
  { id: 'charmander' },
  { id: 'squirtle' },
];

describe('starter selection configuration', () => {
  it('uses the full configured pool through an all-selection', () => {
    expect(STARTER_POOL_COUNT).toBe(312);
    expect(selectStarterPool(pool, { kind: 'all' })).toEqual(pool);
  });

  it('isolates a subset without rewriting the full pool', () => {
    const slice = selectStarterPool(pool, {
      kind: 'subset',
      speciesIds: ['squirtle', 'bulbasaur'],
    });
    expect(slice).toEqual([{ id: 'squirtle' }, { id: 'bulbasaur' }]);
    expect(pool).toHaveLength(3);
  });

  it('rejects a selection that names a species outside the pool', () => {
    expect(() =>
      selectStarterPool(pool, {
        kind: 'subset',
        speciesIds: ['missing'],
      }),
    ).toThrow(/missing/);
  });

  it('rejects duplicate species in a subset configuration', () => {
    expect(
      starterSelectionConfigSchema.safeParse({
        kind: 'subset',
        speciesIds: ['bulbasaur', 'bulbasaur'],
      }).success,
    ).toBe(false);
  });
});
