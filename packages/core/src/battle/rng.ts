/**
 * Injected battle randomness. The engine never reaches for a global RNG and
 * the sandbox state is never stored in a save; a caller supplies a seeded
 * source and the same seed + state + actions produce the same transcript.
 */
export interface BattleRng {
  /** Returns an integer in [0, maxExclusive). */
  nextInt(maxExclusive: number): number;
}

/**
 * Mulberry32. Small, fast, deterministic, and independent of host time or
 * platform APIs.
 */
export function seededPrng(seed: number): BattleRng {
  if (!Number.isFinite(seed)) {
    throw new Error('A battle seed must be a finite number.');
  }
  let state = seed >>> 0;
  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
  return {
    nextInt: (maxExclusive: number): number => {
      if (!Number.isInteger(maxExclusive) || maxExclusive <= 0) {
        throw new Error(
          `Battle RNG bound must be a positive integer, received ${maxExclusive}.`,
        );
      }
      return Math.floor(next() * maxExclusive);
    },
  };
}
