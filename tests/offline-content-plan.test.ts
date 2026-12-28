import { describe, expect, it } from 'vitest';
import {
  buildOfflineContentPlan,
  offlineContentState,
  type AssetEntryRecord,
  type ContentManifest,
} from '@pokeworld/core';

const DIGEST_A = 'a'.repeat(64);
const DIGEST_B = 'b'.repeat(64);

function manifest(): ContentManifest {
  return {
    formatVersion: 1,
    contentVersion: `sha256-${DIGEST_B}`,
    bootChunks: ['boot'],
    chunks: [
      { id: 'boot', contentHash: `sha256-${DIGEST_A}`, byteSize: 10, dependencies: [] },
      { id: 'lazy', contentHash: `sha256-${DIGEST_A}`, byteSize: 10, dependencies: [] },
      { id: 'other', contentHash: `sha256-${DIGEST_B}`, byteSize: 20, dependencies: [] },
    ],
    families: [
      {
        id: 'assets',
        schemaVersion: 1,
        records: { 'ui:panel': 'other' },
      },
    ],
  };
}

function asset(file: string, id: string): AssetEntryRecord {
  return {
    id,
    tier: 'T0',
    placeholder: false,
    authorship: 'human',
    source: 'test',
    author: 'test',
    license: 'CC0-1.0',
    url: 'https://example.test/asset',
    modifications: [],
    format: 'png',
    file,
    fallback: [],
  };
}

describe('offline content pack plan', () => {
  it('lists the manifest, every unique chunk hash, and every unique asset file deterministically', () => {
    const plan = buildOfflineContentPlan(manifest(), [
      asset('art/zeta.png', 'battle:zeta'),
      asset('art/alpha.png', 'battle:alpha'),
      asset('art/alpha.png', 'dex:alpha'),
    ]);
    expect(plan.contentVersion).toBe(`sha256-${DIGEST_B}`);
    expect(plan.entries).toEqual([
      { path: 'manifest.json', kind: 'manifest', contentHash: null, byteSize: null },
      { path: `chunks/${DIGEST_A}.json`, kind: 'chunk', contentHash: `sha256-${DIGEST_A}`, byteSize: 10 },
      { path: `chunks/${DIGEST_B}.json`, kind: 'chunk', contentHash: `sha256-${DIGEST_B}`, byteSize: 20 },
      { path: 'assets/art/alpha.png', kind: 'asset', contentHash: null, byteSize: null },
      { path: 'assets/art/zeta.png', kind: 'asset', contentHash: null, byteSize: null },
    ]);
    expect(buildOfflineContentPlan(manifest(), [
      asset('art/alpha.png', 'battle:alpha'),
      asset('art/zeta.png', 'battle:zeta'),
    ]).entries.map((entry) => entry.path)).toEqual(
      plan.entries.map((entry) => entry.path),
    );
  });

  it('rejects malformed manifests and non-local asset paths', () => {
    expect(() =>
      buildOfflineContentPlan({ ...manifest(), contentVersion: 'not-a-hash' }, []),
    ).toThrow();
    expect(() =>
      buildOfflineContentPlan(manifest(), [asset('../escape.png', 'battle:alpha')]),
    ).toThrow();
  });

  it('classifies the offline pack as missing, incomplete, current, or an available update', () => {
    expect(
      offlineContentState({
        currentVersion: `sha256-${DIGEST_A}`,
        cachedVersion: null,
        complete: false,
      }),
    ).toBe('not-downloaded');
    expect(
      offlineContentState({
        currentVersion: `sha256-${DIGEST_A}`,
        cachedVersion: `sha256-${DIGEST_A}`,
        complete: false,
      }),
    ).toBe('incomplete');
    expect(
      offlineContentState({
        currentVersion: `sha256-${DIGEST_A}`,
        cachedVersion: `sha256-${DIGEST_A}`,
        complete: true,
      }),
    ).toBe('current');
    expect(
      offlineContentState({
        currentVersion: `sha256-${DIGEST_B}`,
        cachedVersion: `sha256-${DIGEST_A}`,
        complete: true,
      }),
    ).toBe('update-available');
  });
});
