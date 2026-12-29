import {
  assertUint32Seed,
  createSeededRandomSource,
  isUint32Seed,
  type SeededRandomSource,
} from '@pokeworld/core';
import type { IdGenerator } from '../ports';

export {
  assertUint32Seed,
  createSeededRandomSource,
  isUint32Seed,
  type SeededRandomSource,
};

export interface DeterministicIdGenerator extends IdGenerator {
  setSeed(seed: number): void;
}

/**
 * Generated instance/box ids are stable for a seed and never derived from
 * gameplay state. The id stream is separate from the gameplay RNG stream.
 */
export function createDeterministicIdGenerator(
  seed: number,
): DeterministicIdGenerator {
  let base = assertUint32Seed(seed);
  let counter = 0;
  return {
    next: (prefix) => {
      counter += 1;
      return `${prefix}-${base.toString(16).padStart(8, '0')}-${counter.toString(36)}`;
    },
    setSeed: (nextSeed) => {
      base = assertUint32Seed(nextSeed);
      counter = 0;
    },
  };
}
