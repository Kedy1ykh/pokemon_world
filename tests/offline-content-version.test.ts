import { describe, expect, it } from 'vitest';
import {
  computeSaveChecksum,
  createStarterPendingSnapshot,
  migrateSaveSnapshot,
  rollStarterCandidates,
  stripSaveChecksum,
  validateSaveSnapshot,
} from '@pokeworld/core';
import {
  TEST_NATURE_IDS,
  testSaveFacts,
  testStarterPool,
  zeroRandom,
} from './support/save-facts';

const CONTENT_VERSION_A = `sha256-${'a'.repeat(64)}`;
const CONTENT_VERSION_B = `sha256-${'b'.repeat(64)}`;
const SAVED_AT = '2026-01-01T00:00:00.000Z';

function pending(contentVersion: string) {
  return createStarterPendingSnapshot({
    facts: testSaveFacts(),
    contentVersion,
    playerName: 'Player',
    starterRoll: rollStarterCandidates(
      testStarterPool(),
      TEST_NATURE_IDS,
      zeroRandom(),
    ),
    savedAt: SAVED_AT,
  });
}

describe('content version and save schema interaction', () => {
  it('keeps an older contentVersion save valid after an offline content update', () => {
    const facts = testSaveFacts();
    const snapshot = pending(CONTENT_VERSION_A);
    expect(validateSaveSnapshot(snapshot, facts)).toEqual([]);
    // A content update publishes a new contentVersion; the save keeps the
    // version it was written with and load invariants still accept it.
    expect(snapshot.contentVersion).toBe(CONTENT_VERSION_A);
    expect(validateSaveSnapshot(snapshot, facts)).toEqual([]);
    expect(validateSaveSnapshot(pending(CONTENT_VERSION_B), facts)).toEqual([]);
  });

  it('migrates an older save schema without rewriting its contentVersion', () => {
    const current = pending(CONTENT_VERSION_A);
    const v2Body = stripSaveChecksum(
      current as unknown as Record<string, unknown>,
    );
    const v1Body: Record<string, unknown> = {
      ...v2Body,
      schemaVersion: 1,
    };
    delete v1Body['pins'];
    const v1Save = {
      ...v1Body,
      checksum: computeSaveChecksum(v1Body),
    };
    const migrated = migrateSaveSnapshot(v1Save);
    expect(migrated).toMatchObject({ ok: true, migratedFrom: 1 });
    if (!migrated.ok) throw new Error('expected a successful migration');
    expect(migrated.snapshot.contentVersion).toBe(CONTENT_VERSION_A);
    expect(migrated.snapshot.pins).toEqual([]);
    expect(validateSaveSnapshot(migrated.snapshot, testSaveFacts())).toEqual(
      [],
    );
  });
});
