import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  SAVE_SCHEMA_VERSION,
  createSaveExportEnvelope,
  migrateSaveSnapshot,
  parseSaveExport,
  serializeSaveFile,
  summarizeSaveSnapshot,
  validateSaveSnapshot,
  verifySaveChecksum,
  type SaveSnapshot,
  type SaveSnapshotV1,
} from '@pokeworld/core';
import {
  cleanupTempDirs,
  loadProductionSaveContent,
  type ProductionSaveContent,
} from './support/save-content';
import {
  SAVE_FIXTURE_V1_PATH,
  SAVE_FIXTURE_V2_PATH,
} from './support/save-fixture';

let content: ProductionSaveContent;
let fixtureV1: SaveSnapshotV1;
let fixtureV2: SaveSnapshot;

beforeAll(async () => {
  content = await loadProductionSaveContent();
  fixtureV1 = JSON.parse(
    readFileSync(SAVE_FIXTURE_V1_PATH, 'utf8'),
  ) as SaveSnapshotV1;
  fixtureV2 = JSON.parse(
    readFileSync(SAVE_FIXTURE_V2_PATH, 'utf8'),
  ) as SaveSnapshot;
}, 180000);
afterAll(cleanupTempDirs);

describe('checked-in immutable save fixtures', () => {
  it('keeps the schema-version-1 fixture byte-for-byte stable', () => {
    expect(fixtureV1.schemaVersion).toBe(1);
    expect(fixtureV1.checksum).toBe(
      'sha256-dee720d9ee04bd7a9a40be00d393103575aeff043efc9aed683070009e1514b6',
    );
    expect(fixtureV1).not.toHaveProperty('pins');
    expect(verifySaveChecksum(fixtureV1)).toBe(true);
  });

  it('keeps the schema-version-2 fixture stable and canonical', () => {
    expect(SAVE_SCHEMA_VERSION).toBe(2);
    expect(fixtureV2.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(fixtureV2.schemaVersion).toBe(2);
    expect(fixtureV2.checksum).toBe(
      'sha256-55c5673e41d0feaf8522a101cfeda3c51be9724094b0cbb93934519e3046893e',
    );
    expect(fixtureV2.pins).toEqual([]);
    expect(verifySaveChecksum(fixtureV2)).toBe(true);
    expect(fixtureV2.dexRecords).toHaveLength(1025);
    expect(fixtureV2.uniqueSlots).toHaveLength(94);
    expect(fixtureV2.player).toEqual({ name: 'Player', money: 3000 });
    expect(fixtureV2.party.instances).toHaveLength(1);
    expect(fixtureV2.party.instances[0]).toMatchObject({
      id: 'pokemon-1',
      nickname: 'Mochi',
      speciesId: 'eevee',
      level: 5,
    });
    expect(fixtureV2.chosenStarter).toEqual({
      instanceId: 'pokemon-1',
      speciesId: 'eevee',
    });
    expect(fixtureV2.rivalStarter).toMatchObject({
      speciesId: 'pidgey',
      level: 5,
    });
    expect(fixtureV2.starterRoll.candidates).toHaveLength(6);
    // The full #25 sections are present even where M1 has no content yet.
    expect(fixtureV2.bag).toEqual({ items: [], keyItems: [], tms: [] });
    expect(fixtureV2.boxes).toEqual({ boxes: [] });
    expect(fixtureV2.quests).toEqual({});
    expect(fixtureV2.flags).toEqual([]);
    expect(fixtureV2.world.discoveredWaypoints).toEqual([]);
    expect(fixtureV2.world.fog).toEqual({});
    expect(fixtureV2.location).toBeNull();
    expect(fixtureV2.lastHealingPoint).toBeNull();
    expect(fixtureV2.time).toEqual({ phase: 'day', progress: 0 });
    expect(fixtureV2.progress).toEqual({
      badges: [],
      league: { championDefeated: false },
    });
    expect(fixtureV2.completion).toEqual({ marks: [], creditsSeen: false });
    expect(fixtureV2.playtimeSeconds).toBe(0);
    expect(typeof fixtureV2.lastSavedAt).toBe('string');
  });

  it('loads the v1 fixture through the pure migration to the v2 fixture', () => {
    const migrated = migrateSaveSnapshot(fixtureV1);
    expect(migrated).toMatchObject({ ok: true, migratedFrom: 1 });
    if (!migrated.ok) return;
    expect(migrated.snapshot).toEqual(fixtureV2);
    expect(validateSaveSnapshot(migrated.snapshot, content.facts)).toEqual([]);
  });

  it('validates the v2 fixture against current production content', () => {
    expect(validateSaveSnapshot(fixtureV2, content.facts)).toEqual([]);
    expect(migrateSaveSnapshot(fixtureV2)).toMatchObject({
      ok: true,
      migratedFrom: null,
    });
  });

  it('imports a v1 export by migrating it to the v2 fixture', () => {
    const envelope = createSaveExportEnvelope(
      fixtureV1 as unknown as SaveSnapshot,
      '2026-01-02T00:00:00.000Z',
    );
    expect(envelope.schemaVersion).toBe(1);
    const parsed = parseSaveExport(JSON.parse(serializeSaveFile(envelope)));
    expect(parsed).toMatchObject({
      ok: true,
      migratedFrom: 1,
      originalSchemaVersion: 1,
    });
    if (!parsed.ok) return;
    expect(parsed.snapshot).toEqual(fixtureV2);
  });

  it('round-trips the v2 fixture through the one-file export/import format', () => {
    const envelope = createSaveExportEnvelope(
      fixtureV2,
      '2026-01-02T00:00:00.000Z',
    );
    expect(envelope.schemaVersion).toBe(2);
    const text = serializeSaveFile(envelope);
    const parsed = parseSaveExport(JSON.parse(text));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.snapshot).toEqual(fixtureV2);
    }
    expect(summarizeSaveSnapshot(fixtureV2)).toMatchObject({
      playerName: 'Player',
      caughtCount: 1,
      starterPending: false,
      playtimeSeconds: 0,
      completionMarks: [],
    });
  });
});
