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
  type SaveSnapshotV1,
} from '@pokeworld/core';
import {
  cleanupTempDirs,
  loadProductionSaveContent,
  type ProductionSaveContent,
} from './support/save-content';
import { SAVE_FIXTURE_PATH } from './support/save-fixture';

let content: ProductionSaveContent;
let fixture: SaveSnapshotV1;

beforeAll(async () => {
  content = await loadProductionSaveContent();
  fixture = JSON.parse(readFileSync(SAVE_FIXTURE_PATH, 'utf8')) as SaveSnapshotV1;
}, 180000);
afterAll(cleanupTempDirs);

describe('checked-in save schema v1 fixture', () => {
  it('is a complete canonical save with a valid checksum', () => {
    expect(fixture.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(fixture.schemaVersion).toBe(1);
    expect(fixture.checksum).toMatch(/^sha256-[0-9a-f]{64}$/);
    expect(verifySaveChecksum(fixture)).toBe(true);
    expect(fixture.dexRecords).toHaveLength(1025);
    expect(fixture.uniqueSlots).toHaveLength(94);
    expect(fixture.player).toEqual({ name: 'Player', money: 3000 });
    expect(fixture.party.instances).toHaveLength(1);
    expect(fixture.party.instances[0]).toMatchObject({
      id: 'pokemon-1',
      nickname: 'Mochi',
      speciesId: 'eevee',
      level: 5,
    });
    expect(fixture.chosenStarter).toEqual({
      instanceId: 'pokemon-1',
      speciesId: 'eevee',
    });
    expect(fixture.rivalStarter).toMatchObject({
      speciesId: 'pidgey',
      level: 5,
    });
    expect(fixture.starterRoll.candidates).toHaveLength(6);
    // The full #25 sections are present even where M1 has no content yet.
    expect(fixture.bag).toEqual({ items: [], keyItems: [], tms: [] });
    expect(fixture.boxes).toEqual({ boxes: [] });
    expect(fixture.quests).toEqual({});
    expect(fixture.flags).toEqual([]);
    expect(fixture.world.discoveredWaypoints).toEqual([]);
    expect(fixture.world.fog).toEqual({});
    expect(fixture.location).toBeNull();
    expect(fixture.lastHealingPoint).toBeNull();
    expect(fixture.time).toEqual({ phase: 'day', progress: 0 });
    expect(fixture.progress).toEqual({
      badges: [],
      league: { championDefeated: false },
    });
    expect(fixture.completion).toEqual({ marks: [], creditsSeen: false });
    expect(fixture.playtimeSeconds).toBe(0);
    expect(typeof fixture.lastSavedAt).toBe('string');
  });

  it('validates against the current production content and invariants', () => {
    expect(validateSaveSnapshot(fixture, content.facts)).toEqual([]);
    expect(migrateSaveSnapshot(fixture)).toMatchObject({
      ok: true,
      migratedFrom: null,
    });
  });

  it('round-trips through the one-file export/import format', () => {
    const envelope = createSaveExportEnvelope(
      fixture,
      '2026-01-02T00:00:00.000Z',
    );
    const text = serializeSaveFile(envelope);
    const parsed = parseSaveExport(JSON.parse(text));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.snapshot).toEqual(fixture);
    }
    expect(summarizeSaveSnapshot(fixture)).toMatchObject({
      playerName: 'Player',
      caughtCount: 1,
      starterPending: false,
      playtimeSeconds: 0,
      completionMarks: [],
    });
  });
});
