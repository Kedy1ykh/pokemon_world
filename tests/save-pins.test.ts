import { describe, expect, it } from 'vitest';
import {
  SAVE_PIN_LIMIT,
  SAVE_SCHEMA_VERSION,
  createSaveExportEnvelope,
  computeSaveChecksum,
  migrateSaveSnapshot,
  parseSaveExport,
  placeSavePin,
  removeSavePin,
  replaceSaveBody,
  serializeSaveFile,
  validateSaveSnapshot,
  verifySaveChecksum,
  type SaveContentFacts,
  type SaveSnapshot,
} from '@pokeworld/core';
import { testSaveFacts } from './support/save-facts';
import { testCommittedSnapshot } from './support/snapshots';

function toV1Snapshot(snapshot: SaveSnapshot): Record<string, unknown> {
  const {
    checksum: _checksum,
    pins: _pins,
    ...body
  } = snapshot;
  const v1Body = { ...body, schemaVersion: 1 };
  return { ...v1Body, checksum: computeSaveChecksum(v1Body) };
}

const SITE_A = 'site-a';
const SITE_B = 'site-b';
const SITE_C = 'site-c';
const HIDDEN_SITE = 'site-hidden';

function siteFacts(extra: readonly string[] = []): SaveContentFacts {
  return testSaveFacts({
    mapSiteIds: [SITE_A, SITE_B, SITE_C, HIDDEN_SITE, ...extra],
  });
}

function discoveredSnapshot(
  discoveredWaypoints: readonly string[] = [SITE_A],
  discoveredPois: readonly string[] = [SITE_B, SITE_C],
): SaveSnapshot {
  const base = testCommittedSnapshot();
  return replaceSaveBody(base, {
    world: {
      ...base.world,
      discoveredWaypoints: [...discoveredWaypoints],
      discoveredPois: [...discoveredPois],
    },
  });
}

function withoutChecksum(snapshot: SaveSnapshot): Record<string, unknown> {
  const { checksum: _checksum, ...body } = snapshot;
  return body;
}

function withChecksum(body: Record<string, unknown>): unknown {
  return { ...body, checksum: computeSaveChecksum(body) };
}

describe('save schema v2 pins', () => {
  it('writes the current schema version with an empty pins section', () => {
    const snapshot = testCommittedSnapshot();
    expect(SAVE_SCHEMA_VERSION).toBe(2);
    expect(snapshot.schemaVersion).toBe(2);
    expect(snapshot.pins).toEqual([]);
    // Pins are the only save field added by schema version 2.
    expect(Object.keys(snapshot).sort()).toEqual(
      [
        'schemaVersion',
        'contentVersion',
        'player',
        'bag',
        'party',
        'boxes',
        'dexRecords',
        'uniqueSlots',
        'quests',
        'flags',
        'world',
        'location',
        'lastHealingPoint',
        'time',
        'starterRoll',
        'chosenStarter',
        'rivalStarter',
        'progress',
        'completion',
        'playtimeSeconds',
        'lastSavedAt',
        'pins',
        'checksum',
      ].sort(),
    );
    expect(validateSaveSnapshot(snapshot, testSaveFacts())).toEqual([]);
  });
});

describe('per-save player pins', () => {
  it('places and removes pins on discovered, known locations only', () => {
    const facts = siteFacts();
    const base = discoveredSnapshot();
    expect(validateSaveSnapshot(base, facts)).toEqual([]);

    const placed = placeSavePin(base, SITE_A, facts);
    expect(placed.ok).toBe(true);
    if (!placed.ok) return;
    expect(placed.snapshot.pins).toEqual([SITE_A]);
    expect(placed.snapshot.world).toEqual(base.world);
    expect(verifySaveChecksum(placed.snapshot)).toBe(true);
    expect(validateSaveSnapshot(placed.snapshot, facts)).toEqual([]);

    const second = placeSavePin(placed.snapshot, SITE_B, facts);
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.snapshot.pins).toEqual([SITE_A, SITE_B]);
    expect(placeSavePin(second.snapshot, SITE_B, facts)).toEqual({
      ok: false,
      code: 'duplicate',
    });
    expect(placeSavePin(base, HIDDEN_SITE, facts)).toEqual({
      ok: false,
      code: 'undiscovered-location',
    });
    expect(placeSavePin(base, 'site-missing', facts)).toEqual({
      ok: false,
      code: 'unknown-location',
    });

    const removed = removeSavePin(second.snapshot, SITE_A);
    expect(removed.pins).toEqual([SITE_B]);
    expect(validateSaveSnapshot(removed, facts)).toEqual([]);
    expect(removeSavePin(removed, SITE_A).pins).toEqual([SITE_B]);
  });

  it('enforces the ten-pin limit in placement', () => {
    const siteIds = Array.from({ length: SAVE_PIN_LIMIT + 1 }, (_, index) =>
      `site-${index}`,
    );
    const facts = testSaveFacts({ mapSiteIds: siteIds });
    let snapshot = discoveredSnapshot(siteIds, []);
    for (const siteId of siteIds.slice(0, SAVE_PIN_LIMIT)) {
      const placed = placeSavePin(snapshot, siteId, facts);
      expect(placed.ok).toBe(true);
      if (!placed.ok) return;
      snapshot = placed.snapshot;
    }
    expect(snapshot.pins).toHaveLength(SAVE_PIN_LIMIT);
    expect(placeSavePin(snapshot, siteIds[SAVE_PIN_LIMIT]!, facts)).toEqual({
      ok: false,
      code: 'limit',
    });
  });

  it('refuses duplicate and over-limit pins at the schema boundary', () => {
    const base = discoveredSnapshot();
    expect(() =>
      replaceSaveBody(base, { pins: [SITE_A, SITE_A] }),
    ).toThrow();
    expect(() =>
      replaceSaveBody(base, {
        pins: Array.from(
          { length: SAVE_PIN_LIMIT + 1 },
          (_, index) => `site-${index}`,
        ),
      }),
    ).toThrow();
  });

  it('rejects unknown and undiscovered pins during load validation', () => {
    const facts = siteFacts();
    const base = discoveredSnapshot();
    const unknown = replaceSaveBody(base, { pins: ['site-missing'] });
    const undiscovered = replaceSaveBody(base, { pins: [HIDDEN_SITE] });

    expect(
      validateSaveSnapshot(unknown, facts).map((issue) => issue.code),
    ).toContain('SAVE-PIN-UNKNOWN');
    expect(
      validateSaveSnapshot(undiscovered, facts).map((issue) => issue.code),
    ).toContain('SAVE-PIN-UNDISCOVERED');
  });

  it('stores pins as bare location ids with no custom labels', () => {
    const base = discoveredSnapshot();
    const labelled = withChecksum({
      ...withoutChecksum(base),
      pins: [{ id: SITE_A, label: 'My spot' }],
    });
    expect(
      validateSaveSnapshot(labelled, siteFacts()).map((issue) => issue.code),
    ).toContain('SAVE-SNAPSHOT-SCHEMA');
  });

  it('rejects duplicate and over-limit pins as invalid snapshots', () => {
    const facts = siteFacts();
    const base = discoveredSnapshot();
    const duplicate = withChecksum({
      ...withoutChecksum(base),
      pins: [SITE_A, SITE_A],
    });
    const overLimit = withChecksum({
      ...withoutChecksum(base),
      pins: Array.from(
        { length: SAVE_PIN_LIMIT + 1 },
        (_, index) => `site-${index}`,
      ),
    });

    expect(
      validateSaveSnapshot(duplicate, facts).map((issue) => issue.code),
    ).toContain('SAVE-SNAPSHOT-SCHEMA');
    expect(
      validateSaveSnapshot(overLimit, facts).map((issue) => issue.code),
    ).toContain('SAVE-SNAPSHOT-SCHEMA');
    expect(migrateSaveSnapshot(duplicate)).toMatchObject({
      ok: false,
      code: 'SAVE-SNAPSHOT-INVALID',
    });
    expect(migrateSaveSnapshot(overLimit)).toMatchObject({
      ok: false,
      code: 'SAVE-SNAPSHOT-INVALID',
    });
  });

  it('round-trips pins through the export/import envelope', () => {
    const facts = siteFacts();
    const placed = placeSavePin(discoveredSnapshot(), SITE_A, facts);
    expect(placed.ok).toBe(true);
    if (!placed.ok) return;
    const envelope = createSaveExportEnvelope(
      placed.snapshot,
      '2026-01-02T00:00:00.000Z',
    );
    expect(envelope.schemaVersion).toBe(2);
    const parsed = parseSaveExport(
      JSON.parse(serializeSaveFile(envelope)),
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.snapshot.pins).toEqual([SITE_A]);
    expect(parsed.snapshot).toEqual(placed.snapshot);
    expect(parsed.migratedFrom).toBeNull();
  });
});

describe('save schema version 1 to 2 migration', () => {
  it('adds an empty pins section, keeps the body, and never mutates the input', () => {
    const current = testCommittedSnapshot();
    const v1 = toV1Snapshot(current);
    const copy = structuredClone(v1);

    const result = migrateSaveSnapshot(v1);

    expect(result).toMatchObject({ ok: true, migratedFrom: 1 });
    if (!result.ok) return;
    expect(result.snapshot).toEqual(current);
    expect(result.snapshot.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(result.snapshot.pins).toEqual([]);
    expect(verifySaveChecksum(result.snapshot)).toBe(true);
    expect(v1).toEqual(copy);
  });

  it('accepts a current v2 snapshot without migrating', () => {
    const result = migrateSaveSnapshot(testCommittedSnapshot());
    expect(result).toMatchObject({ ok: true, migratedFrom: null });
  });

  it('refuses a newer schema, a bad v1 checksum, and a missing schema version', () => {
    const current = testCommittedSnapshot();
    expect(
      migrateSaveSnapshot({ ...current, schemaVersion: 3 }),
    ).toMatchObject({ ok: false, code: 'SAVE-SCHEMA-NEWER' });
    expect(
      migrateSaveSnapshot({ ...toV1Snapshot(current), playtimeSeconds: 42 }),
    ).toMatchObject({ ok: false, code: 'SAVE-CHECKSUM-INVALID' });
    expect(migrateSaveSnapshot({})).toMatchObject({
      ok: false,
      code: 'SAVE-SCHEMA-MISSING',
    });
  });
});
