import type { StarterRandomSource } from '../save/starter';

/**
 * Acceptance randomness is an injectable deterministic PRNG shared by the
 * content-side planner and the acceptance pilots. The save stores rolled
 * values, never the seed or this stream.
 */
export interface SeededRandomSource extends StarterRandomSource {
  setSeed(seed: number): void;
  currentSeed(): number;
}

export function isUint32Seed(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 0 &&
    value <= 0xffff_ffff
  );
}

export function assertUint32Seed(seed: number): number {
  if (!isUint32Seed(seed)) {
    throw new RangeError('An acceptance seed is an unsigned 32-bit integer.');
  }
  return seed >>> 0;
}

/**
 * Mulberry32 returning a full uint32 stream. The battle engine consumes one
 * draw as a battle seed, so the same session seed yields the same transcripts.
 */
export function createSeededRandomSource(seed: number): SeededRandomSource {
  let current = assertUint32Seed(seed);
  let state = current;
  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return (value ^ (value >>> 14)) >>> 0;
  };
  return {
    nextUint32: next,
    setSeed: (nextSeed) => {
      current = assertUint32Seed(nextSeed);
      state = current;
    },
    currentSeed: () => current,
  };
}
