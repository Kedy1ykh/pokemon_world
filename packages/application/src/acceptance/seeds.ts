import type { StarterRandomSource } from '@pokeworld/core';
import type { IdGenerator } from '../ports';

/**
 * Acceptance randomness is an injectable deterministic PRNG. The save stores
 * rolled values, never the seed or this stream. Resetting the seed starts the
 * stream again, so the same manifest lane + scenario reproduces the same
 * rolls on every host.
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
