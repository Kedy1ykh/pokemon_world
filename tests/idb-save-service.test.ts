import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { openDB } from 'idb';
import {
  createIdbSaveService,
  classifySaveError,
} from '@pokeworld/adapters/browser';
import { DEFAULT_CONTROL_BINDINGS } from '@pokeworld/application';
import {
  commitStarterChoice,
  computeSaveChecksum,
  createSaveExportEnvelope,
  createStarterPendingSnapshot,
  placeSavePin,
  replaceSaveBody,
  rollRivalStarter,
  rollStarterCandidates,
  validateSaveSnapshot,
  validationIssue,
  type SaveSnapshot,
} from '@pokeworld/core';
import {
  TEST_CONTENT_VERSION,
  TEST_NATURE_IDS,
  starterFacts,
  testSaveFacts,
  testStarterPool,
  zeroRandom,
} from './support/save-facts';

const SAVED_AT = '2026-01-01T00:00:00.000Z';
const EXPORTED_AT = '2026-01-02T00:00:00.000Z';

let dbCounter = 0;
function uniqueDbName(): string {
  dbCounter += 1;
  return `pokeworld-idb-test-${Date.now()}-${dbCounter}`;
}

function makePending(name: string): SaveSnapshot {
  return createStarterPendingSnapshot({
    facts: testSaveFacts(),
    contentVersion: TEST_CONTENT_VERSION,
    playerName: name,
    starterRoll: rollStarterCandidates(
      testStarterPool(),
      TEST_NATURE_IDS,
      zeroRandom(),
    ),
    savedAt: SAVED_AT,
  });
}

function makeCommitted(name: string): SaveSnapshot {
  const pending = makePending(name);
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
    instanceId: 'pokemon-1',
    savedAt: SAVED_AT,
    battleRules: { ivs: 31, evs: 0, startingFriendship: 70 },
  });
}

interface ServiceFixture {
  readonly service: ReturnType<typeof createIdbSaveService>;
  readonly dbName: string;
  readonly rejected: Set<string>;
  readonly openWith: (
    rejected?: Set<string>,
  ) => ReturnType<typeof createIdbSaveService>;
}

function createFixture(): ServiceFixture {
  const dbName = uniqueDbName();
  const rejected = new Set<string>();
  const openWith = (override?: Set<string>) => {
    const active = override ?? rejected;
    return createIdbSaveService({
      dbName,
      now: () => EXPORTED_AT,
      validate: (snapshot) =>
        active.has(snapshot.player.name)
          ? [
              validationIssue(
                'SAVE-TEST-REJECTED',
                'save',
                'Rejected by the test validator.',
              ),
            ]
          : [],
    });
  };
  return {
    service: openWith(),
    dbName,
    rejected,
    openWith,
  };
}

/**
 * Put raw snapshot rows straight into IndexedDB, as a previous app version
 * would have left them. Reads never rewrite these rows.
 */
async function seedRawSlot(
  dbName: string,
  snapshots: readonly unknown[],
): Promise<void> {
  const initializer = createIdbSaveService({
    dbName,
    now: () => EXPORTED_AT,
    validate: () => [],
  });
  await initializer.listSlots();
  const db = await openDB(dbName);
  for (const [index, snapshot] of snapshots.entries()) {
    const revision = index + 1;
    await db.put('snapshots', {
      id: `slot-1:${revision}`,
      slotId: 'slot-1',
      revision,
      writtenAt: EXPORTED_AT,
      snapshot,
    });
  }
  const activeRevision = snapshots.length;
  await db.put('slots', {
    slotId: 'slot-1',
    activeSnapshotId: `slot-1:${activeRevision}`,
    recoverySnapshotIds: snapshots
      .slice(0, -1)
      .map((_, index) => `slot-1:${activeRevision - 1 - index}`),
    nextRevision: activeRevision + 1,
  });
  db.close();
}

function asV1Snapshot(snapshot: SaveSnapshot): Record<string, unknown> {
  const { checksum: _checksum, pins: _pins, ...body } = snapshot;
  const v1Body = { ...body, schemaVersion: 1 };
  return { ...v1Body, checksum: computeSaveChecksum(v1Body) };
}

function withRawPins(
  snapshot: SaveSnapshot,
  pins: readonly string[],
): Record<string, unknown> {
  const { checksum: _checksum, ...body } = snapshot;
  const nextBody = { ...body, pins };
  return { ...nextBody, checksum: computeSaveChecksum(nextBody) };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('IDB SaveService slots and atomic writes', () => {
  it('writes a complete checksummed snapshot and lists automatic labels', async () => {
    const { service } = createFixture();
    const snapshot = makePending('Player');
    const result = await service.writeSnapshot('slot-1', snapshot);
    expect(result).toMatchObject({
      ok: true,
      slotId: 'slot-1',
      snapshotId: 'slot-1:1',
    });
    if (!result.ok) throw new Error('unexpected failure');
    expect(result.summary).toMatchObject({
      playerName: 'Player',
      caughtCount: 0,
      starterPending: true,
      playtimeSeconds: 0,
    });
    const statuses = await service.listSlots();
    expect(statuses).toHaveLength(3);
    expect(statuses[0]).toMatchObject({
      slotId: 'slot-1',
      state: 'available',
      starterPending: true,
      recoveryCount: 0,
    });
    expect(statuses[0]!.summary?.playerName).toBe('Player');
    expect(statuses[1]).toMatchObject({ state: 'empty', summary: null });
    expect(statuses[2]).toMatchObject({ state: 'empty', summary: null });
    const read = await service.readSlot('slot-1');
    expect(read.outcome).toBe('loaded');
    expect(read.snapshot).toEqual(snapshot);
    expect(read.recoveryCount).toBe(0);
    expect(read.activeSnapshotId).toBe('slot-1:1');
    expect((await service.readSlot('slot-2')).outcome).toBe('empty');
  });

  it('persists across service instances and keeps three slots independent', async () => {
    const fixture = createFixture();
    await fixture.service.writeSnapshot('slot-1', makePending('First'));
    await fixture.service.writeSnapshot('slot-2', makeCommitted('Second'));
    const restarted = fixture.openWith();
    const first = await restarted.readSlot('slot-1');
    expect(first.outcome).toBe('loaded');
    expect(first.snapshot?.player.name).toBe('First');
    expect(first.snapshot?.chosenStarter).toBeNull();
    const second = await restarted.readSlot('slot-2');
    expect(second.outcome).toBe('loaded');
    expect(second.snapshot?.player.name).toBe('Second');
    expect(second.summary).toMatchObject({
      starterPending: false,
      caughtCount: 1,
    });
    expect((await restarted.readSlot('slot-3')).outcome).toBe('empty');
    const statuses = await restarted.listSlots();
    expect(statuses.map((status) => status.state)).toEqual([
      'available',
      'available',
      'empty',
    ]);
  });

  it('atomically keeps the active snapshot plus three prior recovery snapshots', async () => {
    const { service } = createFixture();
    for (const name of ['P1', 'P2', 'P3', 'P4', 'P5']) {
      const result = await service.writeSnapshot('slot-1', makePending(name));
      expect(result.ok).toBe(true);
    }
    const read = await service.readSlot('slot-1');
    expect(read.outcome).toBe('loaded');
    expect(read.snapshot?.player.name).toBe('P5');
    expect(read.recoveryCount).toBe(3);
    expect(read.activeSnapshotId).toBe('slot-1:5');
    const raw = await service.exportRawSlot('slot-1');
    expect(raw).not.toBeNull();
    const names = Object.values(raw!.snapshots)
      .map((snapshot) => (snapshot as SaveSnapshot).player.name)
      .sort();
    expect(names).toEqual(['P2', 'P3', 'P4', 'P5']);
    expect(raw!.activeSnapshotId).toBe('slot-1:5');
  });

  it('starts a fresh history on replace (new game, overwrite, import)', async () => {
    const { service } = createFixture();
    for (const name of ['P1', 'P2', 'P3']) {
      await service.writeSnapshot('slot-1', makePending(name));
    }
    const replaced = await service.writeSnapshot(
      'slot-1',
      makePending('Fresh'),
      { replace: true },
    );
    expect(replaced.ok).toBe(true);
    const read = await service.readSlot('slot-1');
    expect(read.outcome).toBe('loaded');
    expect(read.snapshot?.player.name).toBe('Fresh');
    expect(read.recoveryCount).toBe(0);
    expect(read.activeSnapshotId).toBe('slot-1:4');
    const raw = await service.exportRawSlot('slot-1');
    expect(Object.keys(raw!.snapshots)).toHaveLength(1);
  });

  it('serializes concurrent writes without losing the pointer', async () => {
    const { service } = createFixture();
    const results = await Promise.all(
      ['A1', 'B2', 'C3', 'D4', 'E5'].map((name) =>
        service.writeSnapshot('slot-1', makePending(name)),
      ),
    );
    expect(results.every((result) => result.ok)).toBe(true);
    const read = await service.readSlot('slot-1');
    expect(read.outcome).toBe('loaded');
    expect(read.recoveryCount).toBe(3);
    const raw = await service.exportRawSlot('slot-1');
    expect(Object.keys(raw!.snapshots)).toHaveLength(4);
    expect(
      Object.values(raw!.snapshots).some(
        (snapshot) =>
          (snapshot as SaveSnapshot).player.name === read.snapshot?.player.name,
      ),
    ).toBe(true);
  });

  it('delete removes the slot and its whole recovery history', async () => {
    const { service } = createFixture();
    await service.writeSnapshot('slot-1', makePending('P1'));
    await service.writeSnapshot('slot-1', makePending('P2'));
    await service.deleteSlot('slot-1');
    expect((await service.listSlots())[0]!.state).toBe('empty');
    expect((await service.readSlot('slot-1')).outcome).toBe('empty');
    expect(await service.exportRawSlot('slot-1')).toBeNull();
    // Deleting an already-empty slot is harmless.
    await expect(service.deleteSlot('slot-1')).resolves.toBeUndefined();
  });

  it('rejects an invalid or checksum-mismatched snapshot without consuming history', async () => {
    const { service, rejected } = createFixture();
    await service.writeSnapshot('slot-1', makePending('P1'));
    const badChecksum = {
      ...makePending('P2'),
      checksum: `sha256-${'f'.repeat(64)}`,
    };
    const invalid = await service.writeSnapshot('slot-1', badChecksum);
    expect(invalid).toMatchObject({ ok: false, reason: 'invalid' });
    rejected.add('Rejected');
    const rejectedWrite = await service.writeSnapshot(
      'slot-1',
      makePending('Rejected'),
    );
    expect(rejectedWrite).toMatchObject({ ok: false, reason: 'invalid' });
    rejected.clear();
    const read = await service.readSlot('slot-1');
    expect(read.snapshot?.player.name).toBe('P1');
    expect(read.recoveryCount).toBe(0);
    expect(read.activeSnapshotId).toBe('slot-1:1');
  });
});

describe('IDB SaveService recovery', () => {
  it('falls back to the newest valid recovery snapshot and preserves storage', async () => {
    const { service, rejected } = createFixture();
    for (const name of ['P1', 'P2', 'P3']) {
      await service.writeSnapshot('slot-1', makePending(name));
    }
    rejected.add('P3');
    const read = await service.readSlot('slot-1');
    expect(read.outcome).toBe('recovered');
    expect(read.snapshot?.player.name).toBe('P2');
    expect(read.recoveredSnapshotId).toBe('slot-1:2');
    expect(read.activeSnapshotId).toBe('slot-1:3');
    expect(read.recoveryCount).toBe(2);
    expect(read.issues?.length).toBeGreaterThan(0);
    const statuses = await service.listSlots();
    expect(statuses[0]).toMatchObject({
      state: 'recovery',
      recoveryCount: 2,
    });
    expect(statuses[0]!.summary?.playerName).toBe('P2');
    // Reading never silently deletes the bad active or its history.
    const raw = await service.exportRawSlot('slot-1');
    expect(Object.keys(raw!.snapshots)).toHaveLength(3);
    expect(raw!.activeSnapshotId).toBe('slot-1:3');
  });

  it('falls back when the stored active snapshot fails its checksum', async () => {
    const fixture = createFixture();
    await fixture.service.writeSnapshot('slot-1', makePending('P1'));
    await fixture.service.writeSnapshot('slot-1', makePending('P2'));
    const db = await openDB(fixture.dbName);
    const slot = (await db.get('slots', 'slot-1')) as {
      activeSnapshotId: string;
    };
    const row = (await db.get('snapshots', slot.activeSnapshotId)) as {
      snapshot: Record<string, unknown>;
    };
    await db.put('snapshots', {
      ...(await db.get('snapshots', slot.activeSnapshotId)),
      snapshot: { ...row.snapshot, playtimeSeconds: 9999 },
    });
    db.close();
    const read = await fixture.service.readSlot('slot-1');
    expect(read.outcome).toBe('recovered');
    expect(read.snapshot?.player.name).toBe('P1');
    expect(read.recoveredSnapshotId).toBe('slot-1:1');
  });

  it('reports unrecoverable when no snapshot in the window is valid and keeps raw export', async () => {
    const { service, rejected } = createFixture();
    for (const name of ['P1', 'P2', 'P3']) {
      await service.writeSnapshot('slot-1', makePending(name));
    }
    rejected.add('P1');
    rejected.add('P2');
    rejected.add('P3');
    const read = await service.readSlot('slot-1');
    expect(read.outcome).toBe('unrecoverable');
    expect(read.snapshot).toBeUndefined();
    expect(read.issues?.length).toBeGreaterThan(0);
    expect(read.recoveryCount).toBe(2);
    const statuses = await service.listSlots();
    expect(statuses[0]).toMatchObject({
      state: 'unrecoverable',
      summary: null,
      recoveryCount: 2,
    });
    expect(await service.exportSlot('slot-1')).toBeNull();
    const raw = await service.exportRawSlot('slot-1');
    expect(Object.keys(raw!.snapshots)).toHaveLength(3);
  });

  it('exports the newest valid snapshot from a damaged slot', async () => {
    const { service, rejected } = createFixture();
    await service.writeSnapshot('slot-1', makePending('P1'));
    await service.writeSnapshot('slot-1', makePending('P2'));
    rejected.add('P2');
    const envelope = await service.exportSlot('slot-1');
    expect(envelope).not.toBeNull();
    expect(
      (envelope!.snapshot as SaveSnapshot).player.name,
    ).toBe('P1');
  });
});

describe('IDB SaveService save schema v2 migration and pins', () => {
  it('loads a stored v1 snapshot and keeps it as the recovery copy after the next write', async () => {
    const { service, dbName } = createFixture();
    const current = makePending('Legacy');
    const v1 = asV1Snapshot(current);
    await seedRawSlot(dbName, [v1]);

    const migrated = await service.readSlot('slot-1');
    expect(migrated.outcome).toBe('loaded');
    expect(migrated.snapshot).toEqual(current);
    expect(migrated.snapshot?.schemaVersion).toBe(2);
    expect(migrated.snapshot?.pins).toEqual([]);

    // Reading migrates in memory only; the stored v1 row is untouched.
    const rawAfterRead = await service.exportRawSlot('slot-1');
    expect(rawAfterRead?.snapshots['slot-1:1']).toEqual(v1);
    expect(Object.keys(rawAfterRead?.snapshots ?? {})).toEqual(['slot-1:1']);

    // The next successful write rotates the unchanged v1 snapshot into the
    // recovery window as the pre-migration copy.
    const write = await service.writeSnapshot(
      'slot-1',
      makeCommitted('After'),
    );
    expect(write).toMatchObject({ ok: true, snapshotId: 'slot-1:2' });
    const rawAfterWrite = await service.exportRawSlot('slot-1');
    expect(rawAfterWrite?.activeSnapshotId).toBe('slot-1:2');
    expect(rawAfterWrite?.snapshots['slot-1:1']).toEqual(v1);
    expect(
      (rawAfterWrite?.snapshots['slot-1:2'] as SaveSnapshot).schemaVersion,
    ).toBe(2);
  });

  it('routes unknown, undiscovered, duplicate, and over-limit pins into recovery', async () => {
    const cases: readonly {
      readonly label: string;
      readonly pins: readonly string[];
      readonly code: string;
    }[] = [
      { label: 'unknown', pins: ['site-missing'], code: 'SAVE-PIN-UNKNOWN' },
      {
        label: 'undiscovered',
        pins: ['site-c'],
        code: 'SAVE-PIN-UNDISCOVERED',
      },
      {
        label: 'duplicate',
        pins: ['site-a', 'site-a'],
        code: 'SAVE-SNAPSHOT-SCHEMA',
      },
      {
        label: 'over-limit',
        pins: Array.from({ length: 11 }, (_, index) => `site-${index}`),
        code: 'SAVE-SNAPSHOT-SCHEMA',
      },
    ];
    const facts = testSaveFacts({
      mapSiteIds: ['site-a', 'site-b', 'site-c'],
    });
    const base = makePending('Good');
    const valid = replaceSaveBody(base, {
      world: {
        ...base.world,
        discoveredWaypoints: ['site-a'],
        discoveredPois: ['site-b'],
      },
    });
    for (const testCase of cases) {
      const dbName = uniqueDbName();
      const invalid = withRawPins(valid, testCase.pins);
      await seedRawSlot(dbName, [valid, invalid]);
      const service = createIdbSaveService({
        dbName,
        now: () => EXPORTED_AT,
        validate: (snapshot) => validateSaveSnapshot(snapshot, facts),
      });
      const read = await service.readSlot('slot-1');
      expect(read.outcome, testCase.label).toBe('recovered');
      expect(read.snapshot, testCase.label).toEqual(valid);
      expect(
        read.issues?.map((issue) => issue.code),
        testCase.label,
      ).toContain(testCase.code);
      const raw = await service.exportRawSlot('slot-1');
      expect(raw?.snapshots['slot-1:2'], testCase.label).toEqual(invalid);
    }
  });

  it('round-trips pins through export, import inspection, and import', async () => {
    const dbName = uniqueDbName();
    const facts = testSaveFacts({ mapSiteIds: ['site-a'] });
    const base = makePending('Pinner');
    const discovered = replaceSaveBody(base, {
      world: { ...base.world, discoveredWaypoints: ['site-a'] },
    });
    const placed = placeSavePin(discovered, 'site-a', facts);
    expect(placed.ok).toBe(true);
    if (!placed.ok) return;
    const service = createIdbSaveService({
      dbName,
      now: () => EXPORTED_AT,
      validate: (snapshot) => validateSaveSnapshot(snapshot, facts),
    });
    await service.writeSnapshot('slot-1', placed.snapshot);
    const envelope = await service.exportSlot('slot-1');
    expect((envelope?.snapshot as SaveSnapshot).pins).toEqual(['site-a']);
    const inspection = await service.inspectImport(
      JSON.parse(JSON.stringify(envelope)),
    );
    expect(inspection.ok).toBe(true);
    if (!inspection.ok) return;
    expect(inspection.snapshot.pins).toEqual(['site-a']);
    const imported = await service.importSnapshot(
      'slot-2',
      inspection.snapshot,
    );
    expect(imported.ok).toBe(true);
    expect((await service.readSlot('slot-2')).snapshot?.pins).toEqual([
      'site-a',
    ]);
  });
});

describe('IDB SaveService failures', () => {
  it('reports quota, aborted, and unavailable writes without replacing the last good snapshot', async () => {
    const { service } = createFixture();
    await service.writeSnapshot('slot-1', makePending('Good'));

    const putSpy = vi
      .spyOn(IDBObjectStore.prototype, 'put')
      .mockImplementation(() => {
        throw new DOMException('quota exceeded', 'QuotaExceededError');
      });
    const quota = await service.writeSnapshot('slot-1', makePending('Over'));
    expect(quota).toMatchObject({ ok: false, reason: 'quota' });
    putSpy.mockRestore();

    const abortSpy = vi
      .spyOn(IDBObjectStore.prototype, 'put')
      .mockImplementation(() => {
        throw new DOMException('aborted', 'AbortError');
      });
    const aborted = await service.writeSnapshot('slot-1', makePending('Abort'));
    expect(aborted).toMatchObject({ ok: false, reason: 'aborted' });
    abortSpy.mockRestore();

    const read = await service.readSlot('slot-1');
    expect(read.outcome).toBe('loaded');
    expect(read.snapshot?.player.name).toBe('Good');
    expect(read.recoveryCount).toBe(0);
    expect(read.activeSnapshotId).toBe('slot-1:1');

    vi.stubGlobal('indexedDB', undefined);
    const offlineService = createIdbSaveService({
      dbName: uniqueDbName(),
      validate: () => [],
      now: () => EXPORTED_AT,
    });
    const unavailable = await offlineService.writeSnapshot(
      'slot-1',
      makePending('Offline'),
    );
    expect(unavailable).toMatchObject({ ok: false, reason: 'unavailable' });
  });

  it('maps browser storage errors to the truthful failure reasons', () => {
    expect(
      classifySaveError(new DOMException('quota', 'QuotaExceededError')),
    ).toBe('quota');
    expect(classifySaveError(new DOMException('abort', 'AbortError'))).toBe(
      'aborted',
    );
    expect(
      classifySaveError(new DOMException('closed', 'InvalidStateError')),
    ).toBe('unavailable');
    expect(classifySaveError(new Error('unknown'))).toBe('unknown');
  });
});

describe('IDB SaveService export, import, and device settings', () => {
  it('exports one JSON file per slot and imports as a new slot', async () => {
    const { service } = createFixture();
    const original = makeCommitted('Exported');
    await service.writeSnapshot('slot-1', original);
    for (const name of ['P2', 'P3']) {
      await service.writeSnapshot('slot-1', makePending(name));
    }
    const envelope = await service.exportSlot('slot-1');
    expect(envelope?.format).toBe('pokeworld-save');
    const inspection = await service.inspectImport(
      JSON.parse(JSON.stringify(envelope)),
    );
    expect(inspection.ok).toBe(true);
    if (!inspection.ok) throw new Error('expected a valid import');
    expect(inspection.snapshot).toEqual(makePending('P3'));
    const imported = await service.importSnapshot(
      'slot-2',
      makeCommitted('Imported'),
    );
    expect(imported.ok).toBe(true);
    const read = await service.readSlot('slot-2');
    expect(read.outcome).toBe('loaded');
    expect(read.snapshot?.player.name).toBe('Imported');
    expect(read.recoveryCount).toBe(0);
    // The source slot and its history are untouched by importing a new slot.
    expect((await service.readSlot('slot-1')).recoveryCount).toBe(2);
    const replaced = await service.importSnapshot('slot-1', original);
    expect(replaced.ok).toBe(true);
    expect((await service.readSlot('slot-1')).recoveryCount).toBe(0);
  });

  it('rejects malformed imports and content-invalid imports without writing', async () => {
    const { service, rejected } = createFixture();
    const malformed = await service.inspectImport({ nope: true });
    expect(malformed.ok).toBe(false);
    rejected.add('Bad');
    const realEnvelope = createSaveExportEnvelope(
      makePending('Bad'),
      EXPORTED_AT,
    );
    const invalid = await service.inspectImport(realEnvelope);
    expect(invalid).toMatchObject({ ok: false, code: 'SAVE-IMPORT-INVALID' });
    expect((await service.listSlots()).every((s) => s.state === 'empty')).toBe(
      true,
    );
  });

  it('stores device settings in IndexedDB, never in a save, and survives slot deletion', async () => {
    const { service } = createFixture();
    const defaults = await service.readDeviceSettings();
    expect(defaults).toEqual({
      schemaVersion: 3,
      audio: { music: 0.7, sfx: 0.8, cries: 0.7, muted: false },
      dialogue: { textSpeed: 'normal', autoAdvance: 'off' },
      accessibility: {
        textScale: 100,
        reducedMotion: false,
        strongerHints: false,
      },
      tutorials: { enabled: true, dismissed: [] },
      battle: { style: 'shift' },
      controls: DEFAULT_CONTROL_BINDINGS,
    });
    await service.writeDeviceSettings({
      schemaVersion: 3,
      audio: { music: 0.25, sfx: 0.5, cries: 0.75, muted: true },
      dialogue: { textSpeed: 'fast', autoAdvance: 'slow' },
      accessibility: {
        textScale: 150,
        reducedMotion: true,
        strongerHints: true,
      },
      tutorials: { enabled: false, dismissed: ['first-battle'] },
      battle: { style: 'set' },
      controls: DEFAULT_CONTROL_BINDINGS,
    });
    const stored = await service.readDeviceSettings();
    expect(stored.audio).toEqual({
      music: 0.25,
      sfx: 0.5,
      cries: 0.75,
      muted: true,
    });
    expect(stored.accessibility).toEqual({
      textScale: 150,
      reducedMotion: true,
      strongerHints: true,
    });
    expect(stored.tutorials).toEqual({
      enabled: false,
      dismissed: ['first-battle'],
    });
    expect(stored.battle).toEqual({ style: 'set' });
    await service.writeSnapshot('slot-1', makePending('Player'));
    await service.deleteSlot('slot-1');
    expect((await service.readDeviceSettings()).audio.muted).toBe(true);
    expect(JSON.stringify(makePending('Player'))).not.toContain('audio');
    expect(JSON.stringify(makePending('Player'))).not.toContain(
      'deviceSettings',
    );
    await expect(service.requestPersistentStorage()).resolves.toBe(false);
  });
});
