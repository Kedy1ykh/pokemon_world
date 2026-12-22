import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { canonicalJson, sha256Hex, utf8ByteLength } from '@pokeworld/core';

const samples = ['', 'abc', 'pokeworld', 'é', '🚀', 'line1\nline2', 'x'.repeat(1000)];

describe('content addressing primitives', () => {
  it('hashes UTF-8 bytes like SHA-256', () => {
    for (const sample of samples) {
      const expected = createHash('sha256').update(sample, 'utf8').digest('hex');
      expect(sha256Hex(sample)).toBe(expected);
      expect(utf8ByteLength(sample)).toBe(Buffer.byteLength(sample, 'utf8'));
    }
  });

  it('serializes JSON canonically with sorted object keys and stable array order', () => {
    expect(canonicalJson({ b: 1, a: { d: [3, 1], c: 2 } })).toBe('{"a":{"c":2,"d":[3,1]},"b":1}');
    expect(canonicalJson({ z: undefined, a: true })).toBe('{"a":true}');
  });
});
