import { describe, expect, it } from 'vitest';
import {
  SAVE_EXPORT_FORMAT,
  SAVE_RAW_EXPORT_FORMAT,
  commitStarterChoice,
  createSaveExportEnvelope,
  createSaveRawExport,
  createStarterPendingSnapshot,
  migrateSaveSnapshot,
  parseSaveExport,
  rollRivalStarter,
  rollStarterCandidates,
  runSaveMigrationChain,
  saveRawExportSchema,
  serializeSaveFile,
  type SaveSnapshot,
} from '@pokeworld/core';
import {
  TEST_NATURE_IDS,
  starterFacts,
  testSaveFacts,
  testStarterPool,
  zeroRandom,
} from './support/save-facts';

const CONTENT_VERSION = `sha256-${'a'.repeat(64)}`;
const SAVED_AT = '2026-01-01T00:00:00.000Z';
const EXPORTED_AT = '2026-01-02T00:00:00.000Z';

function buildSnapshot(): SaveSnapshot {
  const facts = testSaveFacts();
  const pending = createStarterPendingSnapshot({
    facts,
    contentVersion: CONTENT_VERSION,
    playerName: 'Player',
    starterRoll: rollStarterCandidates(
      testStarterPool(),
      TEST_NATURE_IDS,
      zeroRandom(),
    ),
    savedAt: SAVED_AT,
  });
  const candidate = pending.starterRoll.candidates[0]!;
  return commitStarterChoice(pending, {
    candidate,
    speciesFacts: starterFacts(candidate.speciesId),
    nickname: null,
    rivalStarter: rollRivalStarter(
      testStarterPool(),
      candidate.speciesId,
      TEST_NATURE_IDS,
      zeroRandom(),
    ),
    instanceId: 'instance-1',
    savedAt: SAVED_AT,
    battleRules: { ivs: 31, evs: 0, startingFriendship: 70 },
  });
}

describe('save schema version and migrations', () => {
  it('accepts the current schema version with no migration', () => {
    const result = migrateSaveSnapshot(buildSnapshot());
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.migratedFrom).toBeNull();
  });

  it('refuses a save from a newer schema version', () => {
    const snapshot = { ...buildSnapshot(), schemaVersion: 3 };
    expect(migrateSaveSnapshot(snapshot)).toMatchObject({
      ok: false,
      code: 'SAVE-SCHEMA-NEWER',
    });
  });

  it('refuses a save with no integer schema version', () => {
    expect(migrateSaveSnapshot({})).toMatchObject({
      ok: false,
      code: 'SAVE-SCHEMA-MISSING',
    });
    expect(migrateSaveSnapshot(null)).toMatchObject({
      ok: false,
      code: 'SAVE-SCHEMA-MISSING',
    });
  });

  it('refuses a save whose checksum does not match its body', () => {
    const snapshot = { ...buildSnapshot(), playtimeSeconds: 42 };
    expect(migrateSaveSnapshot(snapshot)).toMatchObject({
      ok: false,
      code: 'SAVE-CHECKSUM-INVALID',
    });
  });

  it('runs pure migration steps in chain order without mutating the input', () => {
    const input = { value: 'start', history: [] as string[] };
    const steps = [
      {
        from: 0,
        to: 1,
        migrate: (snapshot: unknown) => {
          const value = snapshot as typeof input;
          return {
            ...value,
            value: `${value.value}-one`,
            history: [...value.history, 'one'],
          };
        },
      },
      {
        from: 1,
        to: 2,
        migrate: (snapshot: unknown) => ({
          ...(snapshot as typeof input),
          value: `${(snapshot as typeof input).value}-two`,
        }),
      },
      {
        from: 2,
        to: 3,
        migrate: (snapshot: unknown) => ({
          ...(snapshot as typeof input),
          value: `${(snapshot as typeof input).value}-three`,
        }),
      },
    ];
    const result = runSaveMigrationChain(input, 0, 3, steps);
    expect(result).toMatchObject({ ok: true, finalVersion: 3 });
    if (result.ok) {
      expect((result.value as typeof input).value).toBe(
        'start-one-two-three',
      );
    }
    expect(input.history).toEqual([]);
  });

  it('reports a missing or failed migration', () => {
    expect(
      runSaveMigrationChain({}, 0, 2, [
        { from: 0, to: 1, migrate: (value) => value },
      ]),
    ).toMatchObject({ ok: false, code: 'SAVE-MIGRATION-MISSING' });
    expect(
      runSaveMigrationChain({}, 0, 1, [
        {
          from: 0,
          to: 1,
          migrate: () => {
            throw new Error('boom');
          },
        },
      ]),
    ).toMatchObject({ ok: false, code: 'SAVE-MIGRATION-FAILED' });
  });
});

describe('one JSON file per slot', () => {
  it('wraps the snapshot in a checksummed export envelope', () => {
    const snapshot = buildSnapshot();
    const envelope = createSaveExportEnvelope(snapshot, EXPORTED_AT);
    expect(envelope).toMatchObject({
      format: SAVE_EXPORT_FORMAT,
      formatVersion: 1,
      schemaVersion: 2,
      contentVersion: CONTENT_VERSION,
      exportedAt: EXPORTED_AT,
    });
    expect(envelope.checksum).toMatch(/^sha256-[0-9a-f]{64}$/);
    expect(envelope.snapshot).toEqual(snapshot);
  });

  it('validates, migrates, and round-trips an export', () => {
    const snapshot = buildSnapshot();
    const envelope = createSaveExportEnvelope(snapshot, EXPORTED_AT);
    const text = serializeSaveFile(envelope);
    expect(text.endsWith('\n')).toBe(true);
    const result = parseSaveExport(JSON.parse(text));
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.snapshot).toEqual(snapshot);
      expect(result.migratedFrom).toBeNull();
      expect(result.originalSchemaVersion).toBe(2);
    }
  });

  it('rejects an export whose payload checksum does not match', () => {
    const envelope = createSaveExportEnvelope(buildSnapshot(), EXPORTED_AT);
    const tampered = {
      ...envelope,
      snapshot: {
        ...(envelope.snapshot as Record<string, unknown>),
        playtimeSeconds: 77,
      },
    };
    expect(parseSaveExport(tampered)).toMatchObject({
      ok: false,
      code: 'SAVE-EXPORT-CHECKSUM',
    });
  });

  it('rejects an export whose envelope disagrees with its payload', () => {
    const envelope = createSaveExportEnvelope(buildSnapshot(), EXPORTED_AT);
    expect(
      parseSaveExport({ ...envelope, schemaVersion: 3 }),
    ).toMatchObject({ ok: false, code: 'SAVE-EXPORT-MISMATCH' });
  });

  it('rejects a file that is not a save export', () => {
    expect(parseSaveExport({ hello: 'world' })).toMatchObject({
      ok: false,
      code: 'SAVE-EXPORT-SCHEMA',
    });
    expect(parseSaveExport(undefined)).toMatchObject({
      ok: false,
      code: 'SAVE-EXPORT-SCHEMA',
    });
  });

  it('keeps raw recovery data exactly as stored, even when invalid', () => {
    const active = { broken: true };
    const raw = createSaveRawExport({
      slotId: 'slot-2',
      exportedAt: EXPORTED_AT,
      activeSnapshotId: 'slot-2:3',
      snapshots: {
        'slot-2:3': active,
        'slot-2:2': { older: true },
      },
    });
    expect(raw).toMatchObject({
      format: SAVE_RAW_EXPORT_FORMAT,
      formatVersion: 1,
      slotId: 'slot-2',
      activeSnapshotId: 'slot-2:3',
    });
    expect(saveRawExportSchema.parse(raw).snapshots).toEqual({
      'slot-2:3': active,
      'slot-2:2': { older: true },
    });
  });
});
