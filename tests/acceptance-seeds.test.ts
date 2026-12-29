import { describe, expect, it } from 'vitest';
import {
  createDeterministicIdGenerator,
  createSeededRandomSource,
} from '@pokeworld/application/acceptance';

const SEED = 123456789;

describe('acceptance deterministic session streams', () => {
  it('reproduces the same uint32 stream for the same seed and resets on setSeed', () => {
    const first = createSeededRandomSource(SEED);
    const second = createSeededRandomSource(SEED);
    const firstDraws = Array.from({ length: 12 }, () => first.nextUint32());
    const secondDraws = Array.from({ length: 12 }, () => second.nextUint32());
    expect(firstDraws).toEqual(secondDraws);
    for (const draw of firstDraws) {
      expect(Number.isInteger(draw)).toBe(true);
      expect(draw).toBeGreaterThanOrEqual(0);
      expect(draw).toBeLessThanOrEqual(0xffff_ffff);
    }
    expect(first.currentSeed()).toBe(SEED);

    first.setSeed(SEED);
    expect(Array.from({ length: 12 }, () => first.nextUint32())).toEqual(
      firstDraws,
    );
  });

  it('gives a different stream for a different seed', () => {
    const left = createSeededRandomSource(1);
    const right = createSeededRandomSource(2);
    const leftDraws = Array.from({ length: 6 }, () => left.nextUint32());
    const rightDraws = Array.from({ length: 6 }, () => right.nextUint32());
    expect(leftDraws).not.toEqual(rightDraws);
  });

  it('rejects a seed outside the uint32 range', () => {
    expect(() => createSeededRandomSource(-1)).toThrow(RangeError);
    expect(() => createSeededRandomSource(0x1_0000_0000)).toThrow(RangeError);
    expect(() => createSeededRandomSource(1.5)).toThrow(RangeError);
    const source = createSeededRandomSource(3);
    expect(() => source.setSeed(Number.NaN)).toThrow(RangeError);
  });

  it('generates stable, distinct ids per seed and resets the sequence', () => {
    const ids = createDeterministicIdGenerator(SEED);
    const first = [ids.next('battle'), ids.next('box'), ids.next('battle')];
    expect(new Set(first).size).toBe(3);
    expect(first[0]).not.toBe(first[2]);
    ids.setSeed(SEED);
    expect([ids.next('battle'), ids.next('box'), ids.next('battle')]).toEqual(
      first,
    );
    ids.setSeed(SEED + 1);
    expect(ids.next('battle')).not.toBe(first[0]);
  });
});
