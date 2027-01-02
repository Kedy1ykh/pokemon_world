// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { openDB } from 'idb';
import {
  SAVE_AUTOSAVE_TRIGGERS,
  SAVE_EXPORT_FORMAT,
  SAVE_INTEGRITY_BROWSER_HOOKS,
  SAVE_INTEGRITY_MATRIX_ROW_IDS,
  SAVE_MIGRATIONS,
  SAVE_SCHEMA_VERSION,
  SAVE_SLOT_IDS,
  computeSaveChecksum,
  createSaveExportEnvelope,
  deriveSaveIntegrityMatrix,
  migrateSaveSnapshot,
  parseSaveExport,
  replaceSaveBody,
  runSaveMigrationChain,
  serializeSaveFile,
  setSaveLocation,
  summarizeSaveSnapshot,
  validateSaveSnapshot,
  validationIssue,
  type SaveContentFacts,
  type SaveSnapshot,
  type SaveSnapshotV1,
  type SaveSlotId,
  type SaveIntegrityMatrixReport,
  type SaveIntegrityMatrixRow,
  type SaveIntegrityMatrixSubcase,
  type ValidationIssue,
} from '@pokeworld/core';
import {
  PAUSE_ENTRY_IDS,
  PAUSE_FOOTER_ENTRY_IDS,
  createAppController,
  createAutosaveScheduler,
  createInitialAppState,
  handleAppCommand,
  type AppState,
  type AutosaveTrigger,
  type SaveWriteResult,
} from '@pokeworld/application';
import {
  createAcceptanceBridge,
  createAcceptanceSavePort,
  createDeterministicIdGenerator,
  createSeededRandomSource,
  exportSaveFile,
  importSaveFile,
  validateAcceptanceManifest,
  type AcceptanceBridge,
  type AcceptanceManifest,
} from '@pokeworld/application/acceptance';
import {
  classifySaveError,
  createIdbSaveService,
} from '@pokeworld/adapters/browser';
import { App } from '@pokeworld/adapters/browser';
import {
  cleanupTempDirs,
  loadProductionSaveContent,
  type ProductionSaveContent,
} from './support/save-content';
import {
  testSaveFacts,
  testStarterCatalog,
  zeroRandom,
} from './support/save-facts';
import {
  createMemorySaveService,
  type MemorySaveServiceHandle,
} from './support/memory-save-service';
import {
  testCommittedSnapshot,
  testPendingSnapshot,
} from './support/snapshots';
import { testGameContent } from './support/game-content';
import { testWorld, testWorldRuntime } from './support/world-fixtures';
import { renderUiApp, type UiHarness } from './support/ui-harness';

const FIXED_NOW = '2026-01-02T03:04:05.000Z';
const FIXED_EXPORTED_AT = '2026-01-03T00:00:00.000Z';

let content: ProductionSaveContent;
let fixtureV1: SaveSnapshotV1;
let fixtureV2: SaveSnapshot;
let fixtures: ReadonlyMap<number, unknown>;
let fixtureSchemaVersions: readonly number[];
let matrix: SaveIntegrityMatrixReport;

async function until(predicate: () => boolean): Promise<void> {
  for (let attempt = 0; attempt < 800; attempt += 1) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  throw new Error('The expected state was not reached.');
}

async function untilAsync<T>(
  probe: () => Promise<T | null | undefined>,
): Promise<T> {
  for (let attempt = 0; attempt < 800; attempt += 1) {
    const result = await probe();
    if (result !== null && result !== undefined) return result;
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  throw new Error('The expected asynchronous state was not reached.');
}

let dbCounter = 0;
function uniqueDbName(): string {
  dbCounter += 1;
  return `pokeworld-save-matrix-${Date.now()}-${dbCounter}`;
}

interface IdbFixture {
  readonly dbName: string;
  readonly service: ReturnType<typeof createIdbSaveService>;
  readonly openWith: () => ReturnType<typeof createIdbSaveService>;
}

function createIdbFixture(
  validate: (snapshot: SaveSnapshot) => readonly ValidationIssue[] = (
    snapshot,
  ) => validateSaveSnapshot(snapshot, content.facts),
): IdbFixture {
  const dbName = uniqueDbName();
  const openWith = () =>
    createIdbSaveService({
      dbName,
      now: () => FIXED_EXPORTED_AT,
      validate,
    });
  return { dbName, service: openWith(), openWith };
}

async function seedRawSlot(
  dbName: string,
  snapshots: readonly unknown[],
  slotId: SaveSlotId = 'slot-1',
): Promise<void> {
  const initializer = createIdbSaveService({
    dbName,
    now: () => FIXED_EXPORTED_AT,
    validate: () => [],
  });
  await initializer.listSlots();
  const db = await openDB(dbName);
  for (const [index, snapshot] of snapshots.entries()) {
    const revision = index + 1;
    await db.put('snapshots', {
      id: `${slotId}:${revision}`,
      slotId,
      revision,
      writtenAt: FIXED_EXPORTED_AT,
      snapshot,
    });
  }
  await db.put('slots', {
    slotId,
    activeSnapshotId: `${slotId}:${snapshots.length}`,
    recoverySnapshotIds: snapshots
      .slice(0, -1)
      .map((_, index) => `${slotId}:${snapshots.length - 1 - index}`),
    nextRevision: snapshots.length + 1,
  });
  db.close();
}

async function slotPointer(
  dbName: string,
  slotId: SaveSlotId = 'slot-1',
): Promise<{
  readonly activeSnapshotId: string | null;
  readonly recoverySnapshotIds: readonly string[];
}> {
  const db = await openDB(dbName);
  const slot = (await db.get('slots', slotId)) as {
    activeSnapshotId: string | null;
    recoverySnapshotIds: readonly string[];
  };
  db.close();
  return slot;
}

function namedSnapshot(
  name: string,
  base: SaveSnapshot = fixtureV2,
): SaveSnapshot {
  return replaceSaveBody(base, {
    player: { ...base.player, name },
  });
}

function withoutChecksum(
  snapshot: SaveSnapshot | SaveSnapshotV1,
): Record<string, unknown> {
  const { checksum: _checksum, ...body } = snapshot as Record<string, unknown>;
  return body;
}

function withChecksum(body: Record<string, unknown>): Record<string, unknown> {
  return { ...body, checksum: computeSaveChecksum(body) };
}

function asV1Snapshot(snapshot: SaveSnapshot): Record<string, unknown> {
  const body = withoutChecksum(snapshot);
  const { pins: _pins, ...rest } = body;
  return withChecksum({ ...rest, schemaVersion: 1 });
}

function collectKeys(value: unknown, keys = new Set<string>()): Set<string> {
  if (Array.isArray(value)) {
    for (const entry of value) collectKeys(entry, keys);
    return keys;
  }
  if (value !== null && typeof value === 'object') {
    for (const [key, entry] of Object.entries(value)) {
      keys.add(key);
      collectKeys(entry, keys);
    }
  }
  return keys;
}

function acceptanceManifest(): AcceptanceManifest {
  const validation = validateAcceptanceManifest(
    JSON.parse(readFileSync(resolve(process.cwd(), 'acceptance/manifest.json'), 'utf8')),
  );
  if (validation.manifest === null) {
    throw new Error('The checked-in acceptance manifest is invalid.');
  }
  return validation.manifest;
}

function mainScreen(harness: UiHarness): string | null {
  return (
    harness.container.querySelector('main')?.getAttribute('data-screen') ?? null
  );
}

function slotCard(
  harness: Pick<UiHarness, 'container'>,
  slotId: string,
): HTMLElement {
  const card = harness.container.querySelector(`[data-slot-id="${slotId}"]`);
  if (card === null) throw new Error(`Slot card ${slotId} is not rendered.`);
  return card as HTMLElement;
}

async function openSaveList(): Promise<void> {
  fireEvent.click(screen.getByRole('button', { name: 'Play' }));
  await screen.findByRole('heading', { name: 'Saves' });
}

function importFile(harness: UiHarness, text: string): void {
  const input = harness.container.querySelector('input[type="file"]');
  if (input === null) throw new Error('The import file input is missing.');
  const inputElement = input as HTMLInputElement;
  Object.defineProperty(inputElement, 'files', {
    configurable: true,
    value: [{ text: async () => text }],
  });
  fireEvent.change(inputElement);
}

function exportText(snapshot: SaveSnapshot, exportedAt = FIXED_EXPORTED_AT): string {
  return serializeSaveFile(createSaveExportEnvelope(snapshot, exportedAt));
}

beforeAll(async () => {
  content = await loadProductionSaveContent();
  const fixtureDir = resolve(process.cwd(), 'tests/fixtures/save');
  const versions = readdirSync(fixtureDir)
    .map((file) => /^v(\d+)\.json$/.exec(file)?.[1])
    .filter((value): value is string => value !== undefined)
    .map(Number)
    .sort((left, right) => left - right);
  fixtureSchemaVersions = versions;
  fixtures = new Map(
    versions.map((version) => [
      version,
      JSON.parse(
        readFileSync(`${fixtureDir}/v${version}.json`, 'utf8'),
      ) as unknown,
    ]),
  );
  fixtureV1 = JSON.parse(
    readFileSync(resolve(fixtureDir, 'v1.json'), 'utf8'),
  ) as SaveSnapshotV1;
  fixtureV2 = JSON.parse(
    readFileSync(resolve(fixtureDir, 'v2.json'), 'utf8'),
  ) as SaveSnapshot;

  const manifest = acceptanceManifest();
  const plan = manifest.plan;
  if (plan === null) throw new Error('The acceptance plan is missing.');
  const scopeSpecies = new Set(plan.targets.speciesIds);
  matrix = deriveSaveIntegrityMatrix(
    {
      contentVersion: content.contentVersion,
      facts: content.facts,
      saveSchemaVersion: SAVE_SCHEMA_VERSION,
      fixtureSchemaVersions: fixtureSchemaVersions,
      migrations: SAVE_MIGRATIONS.map(({ from, to }) => ({ from, to })),
      autosaveTriggers: SAVE_AUTOSAVE_TRIGGERS,
    },
    {
      speciesIds: plan.targets.speciesIds,
      formKeys: content.facts.forms
        .filter((form) => scopeSpecies.has(form.speciesId))
        .map((form) => form.key),
    },
  );
}, 180_000);

afterAll(cleanupTempDirs);

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

type SubcaseHandler = (
  row: SaveIntegrityMatrixRow,
  subcase: SaveIntegrityMatrixSubcase,
) => Promise<void> | void;

async function expectRecovered(
  bad: Record<string, unknown>,
  expectedCode: string,
): Promise<void> {
  const fixture = createIdbFixture();
  const good = namedSnapshot('Good');
  await seedRawSlot(fixture.dbName, [good, bad]);
  const read = await fixture.service.readSlot('slot-1');
  expect(read.outcome).toBe('recovered');
  expect(read.snapshot).toEqual(good);
  expect(read.recoveredSnapshotId).toBe('slot-1:1');
  expect(read.issues?.map((issue) => issue.code)).toContain(expectedCode);
  const raw = await fixture.service.exportRawSlot('slot-1');
  expect(raw?.snapshots['slot-1:2']).toEqual(bad);
  expect(raw?.activeSnapshotId).toBe('slot-1:2');
  expect((await fixture.service.listSlots())[0]).toMatchObject({
    state: 'recovery',
    recoveryCount: 1,
  });
}

const SUBCASE_HANDLERS: Record<string, SubcaseHandler> = {
  async 'S1.complete-snapshot'() {
    const fixture = createIdbFixture();
    const result = await fixture.service.writeSnapshot('slot-1', fixtureV2);
    expect(result).toMatchObject({
      ok: true,
      slotId: 'slot-1',
      snapshotId: 'slot-1:1',
    });
    if (!result.ok) return;
    expect(result.summary.playerName).toBe(fixtureV2.player.name);
    expect(result.summary.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(result.summary.contentVersion).toBe(fixtureV2.contentVersion);
    expect(fixtureV2.checksum).toBe(
      computeSaveChecksum(withoutChecksum(fixtureV2)),
    );

    const read = await fixture.service.readSlot('slot-1');
    expect(read.outcome).toBe('loaded');
    expect(read.snapshot).toEqual(fixtureV2);
    expect(read.activeSnapshotId).toBe('slot-1:1');
    const raw = await fixture.service.exportRawSlot('slot-1');
    expect(raw?.activeSnapshotId).toBe('slot-1:1');
    expect(raw?.snapshots['slot-1:1']).toEqual(fixtureV2);
    expect(JSON.parse(serializeSaveFile(raw)).format).toBe('pokeworld-save-raw');

    const envelope = await fixture.service.exportSlot('slot-1');
    expect(envelope).not.toBeNull();
    if (envelope !== null) {
      expect(envelope).toMatchObject({
        format: SAVE_EXPORT_FORMAT,
        schemaVersion: SAVE_SCHEMA_VERSION,
        contentVersion: fixtureV2.contentVersion,
        snapshot: fixtureV2,
      });
      expect(parseSaveExport(JSON.parse(serializeSaveFile(envelope))).ok).toBe(
        true,
      );
    }
  },

  async 'S1.atomic-reader'() {
    const fixture = createIdbFixture();
    const old = namedSnapshot('P1');
    const next = namedSnapshot('P2');
    await fixture.service.writeSnapshot('slot-1', old);
    const port = createAcceptanceSavePort(fixture.service);
    port.armBarrier('S1-atomic');
    const pending = port.service.writeSnapshot('slot-1', next);
    await expect(port.waitForBarrier()).resolves.toBe('S1-atomic');
    const during = await fixture.service.readSlot('slot-1');
    expect(during.outcome).toBe('loaded');
    expect(during.snapshot).toEqual(old);
    port.releaseBarrier();
    await expect(pending).resolves.toMatchObject({ ok: true });
    const after = await fixture.service.readSlot('slot-1');
    expect(after.snapshot).toEqual(next);

    const writes = ['C1', 'C2', 'C3'].map((name) =>
      fixture.service.writeSnapshot('slot-1', namedSnapshot(name)),
    );
    const reads = ['R1', 'R2', 'R3', 'R4'].map(() =>
      fixture.service.readSlot('slot-1'),
    );
    const [writeResults, readResults] = await Promise.all([
      Promise.all(writes),
      Promise.all(reads),
    ]);
    expect(writeResults.every((result) => result.ok)).toBe(true);
    const allowed = new Set(['P1', 'P2', 'C1', 'C2', 'C3']);
    for (const read of readResults) {
      expect(read.outcome).toBe('loaded');
      const snapshot = read.snapshot!;
      expect(allowed.has(snapshot.player.name)).toBe(true);
      expect(snapshot.checksum).toBe(computeSaveChecksum(withoutChecksum(snapshot)));
      expect(validateSaveSnapshot(snapshot, content.facts)).toEqual([]);
    }
  },

  async 'S2.barrier-rollback'() {
    const fixture = createIdbFixture();
    const good = namedSnapshot('Good');
    await fixture.service.writeSnapshot('slot-1', good);
    const port = createAcceptanceSavePort(fixture.service);
    port.armBarrier('S2-pre-commit');
    const pending = port.service.writeSnapshot('slot-1', namedSnapshot('Next'));
    await expect(port.waitForBarrier()).resolves.toBe('S2-pre-commit');
    const during = await fixture.service.readSlot('slot-1');
    expect(during.outcome).toBe('loaded');
    expect(during.snapshot).toEqual(good);
    expect(during.recoveryCount).toBe(0);
    expect(during.activeSnapshotId).toBe('slot-1:1');
    port.releaseBarrier();
    const resolved = await pending;
    expect(resolved).toMatchObject({ ok: true });
    const after = await fixture.service.readSlot('slot-1');
    expect(after.snapshot?.player.name).toBe('Next');
    expect(after.recoveryCount).toBe(1);
  },

  async 'S2.aborted-transaction'() {
    const fixture = createIdbFixture();
    const good = namedSnapshot('Good');
    await fixture.service.writeSnapshot('slot-1', good);
    const putSpy = vi
      .spyOn(IDBObjectStore.prototype, 'put')
      .mockImplementation(() => {
        throw new DOMException('aborted', 'AbortError');
      });
    const aborted = await fixture.service.writeSnapshot(
      'slot-1',
      namedSnapshot('Abort'),
    );
    putSpy.mockRestore();
    expect(aborted).toMatchObject({ ok: false, reason: 'aborted' });
    const read = await fixture.service.readSlot('slot-1');
    expect(read.outcome).toBe('loaded');
    expect(read.snapshot).toEqual(good);
    expect(read.activeSnapshotId).toBe('slot-1:1');
    expect(read.recoveryCount).toBe(0);
    const raw = await fixture.service.exportRawSlot('slot-1');
    expect(Object.keys(raw?.snapshots ?? {})).toEqual(['slot-1:1']);
  },

  async 'S2.retry'() {
    const fixture = createIdbFixture();
    const good = namedSnapshot('Good');
    await fixture.service.writeSnapshot('slot-1', good);
    const port = createAcceptanceSavePort(fixture.service);
    port.setWriteFailure('aborted');
    await expect(
      port.service.writeSnapshot('slot-1', namedSnapshot('Pending')),
    ).resolves.toMatchObject({ ok: false, reason: 'aborted' });
    port.setWriteFailure(null);
    await expect(
      port.service.writeSnapshot('slot-1', namedSnapshot('Retried')),
    ).resolves.toMatchObject({ ok: true });
    const read = await fixture.service.readSlot('slot-1');
    expect(read.snapshot?.player.name).toBe('Retried');
    expect(read.recoveryCount).toBe(1);
    expect((await fixture.service.exportRawSlot('slot-1'))?.snapshots['slot-1:1']).toEqual(
      good,
    );
  },

  async 'S3.quota'() {
    const fixture = createIdbFixture();
    const good = namedSnapshot('Good');
    await fixture.service.writeSnapshot('slot-1', good);
    const port = createAcceptanceSavePort(fixture.service);
    port.setWriteFailure('quota');
    const result = await port.service.writeSnapshot(
      'slot-1',
      namedSnapshot('OverQuota'),
    );
    expect(result).toMatchObject({ ok: false, reason: 'quota' });
    const read = await fixture.service.readSlot('slot-1');
    expect(read.outcome).toBe('loaded');
    expect(read.snapshot).toEqual(good);
    expect(read.activeSnapshotId).toBe('slot-1:1');
    expect(read.recoveryCount).toBe(0);
    expect(
      Object.keys((await fixture.service.exportRawSlot('slot-1'))?.snapshots ?? {}),
    ).toEqual(['slot-1:1']);
  },

  async 'S3.unavailable'() {
    const fixture = createIdbFixture();
    const good = namedSnapshot('Good');
    await fixture.service.writeSnapshot('slot-1', good);
    const port = createAcceptanceSavePort(fixture.service);
    port.setWriteFailure('unavailable');
    await expect(
      port.service.writeSnapshot('slot-1', namedSnapshot('Offline')),
    ).resolves.toMatchObject({ ok: false, reason: 'unavailable' });
    expect((await fixture.service.readSlot('slot-1')).snapshot).toEqual(good);

    vi.stubGlobal('indexedDB', undefined);
    const offline = createIdbSaveService({
      dbName: uniqueDbName(),
      now: () => FIXED_EXPORTED_AT,
      validate: (snapshot) => validateSaveSnapshot(snapshot, content.facts),
    });
    await expect(
      offline.writeSnapshot('slot-1', namedSnapshot('NoIndexedDb')),
    ).resolves.toMatchObject({ ok: false, reason: 'unavailable' });
    expect(classifySaveError(new DOMException('full', 'QuotaExceededError'))).toBe(
      'quota',
    );
    vi.unstubAllGlobals();
  },

  async 'S3.retry'() {
    const fixture = createIdbFixture();
    const good = namedSnapshot('Good');
    await fixture.service.writeSnapshot('slot-1', good);
    const port = createAcceptanceSavePort(fixture.service);
    port.setWriteFailure('quota');
    await expect(
      port.service.writeSnapshot('slot-1', namedSnapshot('TooBig')),
    ).resolves.toMatchObject({ ok: false, reason: 'quota' });
    port.setWriteFailure(null);
    await expect(
      port.service.writeSnapshot('slot-1', namedSnapshot('AfterRetry')),
    ).resolves.toMatchObject({ ok: true });
    const read = await fixture.service.readSlot('slot-1');
    expect(read.outcome).toBe('loaded');
    expect(read.snapshot?.player.name).toBe('AfterRetry');
    expect(read.recoveryCount).toBe(1);
  },

  async 'S4.retention-window'() {
    const fixture = createIdbFixture();
    const port = createAcceptanceSavePort(fixture.service);
    for (const name of ['P1', 'P2', 'P3', 'P4', 'P5']) {
      await expect(
        port.service.writeSnapshot('slot-1', namedSnapshot(name)),
      ).resolves.toMatchObject({ ok: true });
    }
    const pointer = await slotPointer(fixture.dbName);
    expect(pointer.activeSnapshotId).toBe('slot-1:5');
    expect(pointer.recoverySnapshotIds).toEqual([
      'slot-1:4',
      'slot-1:3',
      'slot-1:2',
    ]);
    const read = await fixture.service.readSlot('slot-1');
    expect(read.outcome).toBe('loaded');
    expect(read.snapshot?.player.name).toBe('P5');
    expect(read.recoveryCount).toBe(3);
    const raw = await fixture.service.exportRawSlot('slot-1');
    expect(Object.keys(raw?.snapshots ?? {}).sort()).toEqual([
      'slot-1:2',
      'slot-1:3',
      'slot-1:4',
      'slot-1:5',
    ]);
  },

  async 'S4.failed-writes-consume-nothing'() {
    const fixture = createIdbFixture();
    const port = createAcceptanceSavePort(fixture.service);
    for (const name of ['P1', 'P2', 'P3']) {
      await port.service.writeSnapshot('slot-1', namedSnapshot(name));
    }
    const before = await slotPointer(fixture.dbName);
    expect(before.activeSnapshotId).toBe('slot-1:3');
    port.setWriteFailure('quota');
    await expect(
      port.service.writeSnapshot('slot-1', namedSnapshot('Quota')),
    ).resolves.toMatchObject({ ok: false, reason: 'quota' });
    port.setWriteFailure(null);
    expect(await slotPointer(fixture.dbName)).toEqual(before);

    port.armBarrier('S4-interrupted');
    const pending = port.service.writeSnapshot(
      'slot-1',
      namedSnapshot('Interrupted'),
    );
    await expect(port.waitForBarrier()).resolves.toBe('S4-interrupted');
    expect(await slotPointer(fixture.dbName)).toEqual(before);
    port.releaseBarrier();
    await expect(pending).resolves.toMatchObject({ ok: true });
    const after = await slotPointer(fixture.dbName);
    expect(after.activeSnapshotId).toBe('slot-1:4');
    expect(after.recoverySnapshotIds).toEqual([
      'slot-1:3',
      'slot-1:2',
      'slot-1:1',
    ]);
    const raw = await fixture.service.exportRawSlot('slot-1');
    expect(Object.keys(raw?.snapshots ?? {})).not.toContain('slot-1:5');
    expect(
      Object.values(raw?.snapshots ?? {}).some(
        (snapshot) => (snapshot as SaveSnapshot).player.name === 'Quota',
      ),
    ).toBe(false);
  },

  async 'S4.pre-migration-copy-included'() {
    const v1 = asV1Snapshot(fixtureV2);
    const fixture = createIdbFixture();
    await seedRawSlot(fixture.dbName, [v1]);
    const read = await fixture.service.readSlot('slot-1');
    expect(read.outcome).toBe('loaded');
    expect(read.snapshot).toEqual(fixtureV2);
    const rawAfterRead = await fixture.service.exportRawSlot('slot-1');
    expect(rawAfterRead?.snapshots['slot-1:1']).toEqual(v1);
    expect(Object.keys(rawAfterRead?.snapshots ?? {})).toEqual(['slot-1:1']);

    await expect(
      fixture.service.writeSnapshot('slot-1', namedSnapshot('After')),
    ).resolves.toMatchObject({ ok: true });
    const rawAfterWrite = await fixture.service.exportRawSlot('slot-1');
    expect(rawAfterWrite?.snapshots['slot-1:1']).toEqual(v1);
    expect(rawAfterWrite?.activeSnapshotId).toBe('slot-1:2');
    expect(rawAfterWrite?.snapshots['slot-1:2']).toEqual(
      namedSnapshot('After'),
    );
    expect((await slotPointer(fixture.dbName)).recoverySnapshotIds).toEqual([
      'slot-1:1',
    ]);
  },

  async 'S5.bad-checksum'() {
    await expectRecovered(
      { ...fixtureV2, checksum: `sha256-${'f'.repeat(64)}` },
      'SAVE-CHECKSUM-INVALID',
    );
  },

  async 'S5.truncation'() {
    const { bag: _bag, ...body } = withoutChecksum(fixtureV2);
    await expectRecovered(withChecksum(body), 'SAVE-SNAPSHOT-SCHEMA');
  },

  async 'S5.invalid-schema'() {
    await expectRecovered(
      withChecksum({ ...withoutChecksum(fixtureV2), schemaVersion: 0 }),
      'SAVE-SCHEMA-INVALID',
    );
  },

  async 'S5.missing-content-id'() {
    await expectRecovered(
      withChecksum({
        ...withoutChecksum(fixtureV2),
        dexRecords: [
          ...fixtureV2.dexRecords,
          {
            speciesId: 'missing-content-id',
            seen: false,
            caught: false,
            obtainedVariantFlags: [],
          },
        ],
      }),
      'SAVE-DEX-SPECIES-UNKNOWN',
    );
    const { contentVersion: _contentVersion, ...body } =
      withoutChecksum(fixtureV2);
    await expectRecovered(withChecksum(body), 'SAVE-SNAPSHOT-SCHEMA');
  },

  async 'S5.invalid-invariant'() {
    await expectRecovered(
      withChecksum({
        ...withoutChecksum(fixtureV2),
        dexRecords: fixtureV2.dexRecords.slice(1),
      }),
      'SAVE-DEX-MISSING',
    );
  },

  async 'S6.walk-window'() {
    const fixture = createIdbFixture();
    const good = namedSnapshot('Good');
    const badChecksum = {
      ...namedSnapshot('BadChecksum'),
      checksum: `sha256-${'e'.repeat(64)}`,
    };
    const badInvariant = withChecksum({
      ...withoutChecksum(namedSnapshot('BadInvariant')),
      dexRecords: namedSnapshot('BadInvariant').dexRecords.slice(1),
    });
    await seedRawSlot(fixture.dbName, [good, badChecksum, badInvariant]);
    const read = await fixture.service.readSlot('slot-1');
    expect(read.outcome).toBe('recovered');
    expect(read.snapshot).toEqual(good);
    expect(read.recoveredSnapshotId).toBe('slot-1:1');
    expect(read.activeSnapshotId).toBe('slot-1:3');
    const codes = read.issues?.map((issue) => issue.code) ?? [];
    expect(codes).toContain('SAVE-DEX-MISSING');
    expect(codes).toContain('SAVE-CHECKSUM-INVALID');
    const raw = await fixture.service.exportRawSlot('slot-1');
    expect(Object.keys(raw?.snapshots ?? {}).sort()).toEqual([
      'slot-1:1',
      'slot-1:2',
      'slot-1:3',
    ]);
    expect(raw?.snapshots['slot-1:2']).toEqual(badChecksum);
    expect(raw?.snapshots['slot-1:3']).toEqual(badInvariant);
  },

  async 'S6.all-corrupt-preserved'() {
    const fixture = createIdbFixture();
    const badChecksum = {
      ...namedSnapshot('BadChecksum'),
      checksum: `sha256-${'d'.repeat(64)}`,
    };
    const badNewer = withChecksum({
      ...withoutChecksum(namedSnapshot('BadNewer')),
      schemaVersion: 3,
    });
    const badInvariant = withChecksum({
      ...withoutChecksum(namedSnapshot('BadInvariant')),
      dexRecords: namedSnapshot('BadInvariant').dexRecords.slice(1),
    });
    await seedRawSlot(fixture.dbName, [
      badChecksum,
      badNewer,
      badInvariant,
    ]);
    const read = await fixture.service.readSlot('slot-1');
    expect(read.outcome).toBe('unrecoverable');
    expect(read.snapshot).toBeUndefined();
    expect(read.recoveryCount).toBe(2);
    const codes = read.issues?.map((issue) => issue.code) ?? [];
    expect(codes).toContain('SAVE-CHECKSUM-INVALID');
    expect(codes).toContain('SAVE-SCHEMA-NEWER');
    expect(codes).toContain('SAVE-DEX-MISSING');
    expect((await fixture.service.listSlots())[0]).toMatchObject({
      state: 'unrecoverable',
      summary: null,
      recoveryCount: 2,
    });
    expect(await fixture.service.exportSlot('slot-1')).toBeNull();
    const raw = await fixture.service.exportRawSlot('slot-1');
    expect(Object.keys(raw?.snapshots ?? {}).sort()).toEqual([
      'slot-1:1',
      'slot-1:2',
      'slot-1:3',
    ]);
    expect(raw?.activeSnapshotId).toBe('slot-1:3');
  },

  async 'S7.fixtures'() {
    for (let version = 1; version <= SAVE_SCHEMA_VERSION; version += 1) {
      expect(fixtureSchemaVersions, `fixture v${version}`).toContain(version);
      const fixture = fixtures.get(version);
      expect(fixture, `fixture v${version}`).toBeDefined();
      const migrated = migrateSaveSnapshot(fixture);
      expect(migrated, `v${version}`).toMatchObject({ ok: true });
      if (!migrated.ok) continue;
      expect(migrated.migratedFrom, `v${version}`).toBe(
        version < SAVE_SCHEMA_VERSION ? version : null,
      );
      expect(migrated.snapshot, `v${version}`).toEqual(fixtureV2);
      expect(validateSaveSnapshot(migrated.snapshot, content.facts)).toEqual(
        [],
      );
    }
  },

  async 'S7.chain'(_row, subcase) {
    expect(subcase.subjectIds).toEqual(
      SAVE_MIGRATIONS.map(
        ({ from, to }) => `save-migration-v${from}-to-v${to}`,
      ).sort(),
    );
    const chained = runSaveMigrationChain(
      fixtureV1,
      1,
      SAVE_SCHEMA_VERSION,
      SAVE_MIGRATIONS,
    );
    expect(chained).toMatchObject({
      ok: true,
      finalVersion: SAVE_SCHEMA_VERSION,
    });
    if (chained.ok) expect(chained.value).toEqual(fixtureV2);
  },

  async 'S7.migration-failure-preserves-original'() {
    const original = JSON.parse(JSON.stringify(fixtureV1)) as SaveSnapshotV1;
    const failed = migrateSaveSnapshot(fixtureV1, [
      {
        from: 1,
        to: 2,
        migrate: () => {
          throw new Error('forced migration failure');
        },
      },
    ]);
    expect(failed).toMatchObject({ ok: false, code: 'SAVE-MIGRATION-FAILED' });
    expect(fixtureV1).toEqual(original);

    const badV1 = {
      ...asV1Snapshot(fixtureV2),
      checksum: `sha256-${'c'.repeat(64)}`,
    };
    const fixture = createIdbFixture();
    await seedRawSlot(fixture.dbName, [badV1]);
    const read = await fixture.service.readSlot('slot-1');
    expect(read.outcome).toBe('unrecoverable');
    expect(read.issues?.map((issue) => issue.code)).toContain(
      'SAVE-CHECKSUM-INVALID',
    );
    const raw = await fixture.service.exportRawSlot('slot-1');
    expect(raw?.snapshots['slot-1:1']).toEqual(badV1);
  },

  async 'S7.newer-schema-refused'() {
    const newer = withChecksum({
      ...withoutChecksum(fixtureV2),
      schemaVersion: 3,
    });
    expect(migrateSaveSnapshot(newer)).toMatchObject({
      ok: false,
      code: 'SAVE-SCHEMA-NEWER',
    });
    const fixture = createIdbFixture();
    await seedRawSlot(fixture.dbName, [newer]);
    const read = await fixture.service.readSlot('slot-1');
    expect(read.outcome).toBe('unrecoverable');
    expect(read.issues?.map((issue) => issue.code)).toContain(
      'SAVE-SCHEMA-NEWER',
    );
  },

  async 'S7.import-migrates'() {
    const fixture = createIdbFixture();
    const envelope = createSaveExportEnvelope(
      fixtureV1 as unknown as SaveSnapshot,
      FIXED_EXPORTED_AT,
    );
    expect(envelope.schemaVersion).toBe(1);
    const text = serializeSaveFile(envelope);
    const parsed = parseSaveExport(JSON.parse(text));
    expect(parsed).toMatchObject({
      ok: true,
      migratedFrom: 1,
      originalSchemaVersion: 1,
    });
    const inspection = await fixture.service.inspectImport(JSON.parse(text));
    expect(inspection).toMatchObject({
      ok: true,
      migratedFrom: 1,
      originalSchemaVersion: 1,
    });
    if (!inspection.ok) return;
    expect(inspection.snapshot).toEqual(fixtureV2);
    await expect(
      fixture.service.importSnapshot('slot-2', inspection.snapshot),
    ).resolves.toMatchObject({ ok: true });
    const read = await fixture.service.readSlot('slot-2');
    expect(read.outcome).toBe('loaded');
    expect(read.snapshot).toEqual(fixtureV2);
    expect(read.snapshot?.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(read.recoveryCount).toBe(0);
  },

  async 'S8.additions'(_row, subcase) {
    const facts = content.facts;
    const additions: readonly (readonly [string, SaveContentFacts])[] = [
      [
        'content-family:items',
        { ...facts, itemIds: [...facts.itemIds, 'new-item'] },
      ],
      [
        'content-family:abilities',
        { ...facts, abilityIds: [...facts.abilityIds, 'new-ability'] },
      ],
      [
        'content-family:natures',
        { ...facts, natureIds: [...facts.natureIds, 'new-nature'] },
      ],
      [
        'content-family:moves',
        { ...facts, moveIds: [...facts.moveIds, 'new-move'] },
      ],
      [
        'content-family:quests',
        {
          ...facts,
          quests: [
            ...(facts.quests ?? []),
            { id: 'new-quest', beatIds: ['new-beat'] },
          ],
        },
      ],
      [
        'content-family:flags',
        {
          ...facts,
          flags: [
            ...(facts.flags ?? []),
            { id: 'new-flag', owner: 'new-quest', initial: false },
          ],
        },
      ],
      [
        'content-family:map-sites',
        { ...facts, mapSiteIds: [...facts.mapSiteIds, 'new-site'] },
      ],
    ];
    expect(additions.map(([label]) => label).sort()).toEqual(
      subcase.subjectIds,
    );
    for (const [label, nextFacts] of additions) {
      expect(validateSaveSnapshot(fixtureV2, nextFacts), label).toEqual([]);
      expect(migrateSaveSnapshot(fixtureV2), label).toMatchObject({
        ok: true,
        migratedFrom: null,
      });
    }
  },

  async 'S8.removals'(_row, subcase) {
    expect(subcase.subjectIds.length).toBeGreaterThan(0);
    for (const speciesId of subcase.subjectIds) {
      const nextFacts: SaveContentFacts = {
        ...content.facts,
        species: content.facts.species.filter(
          (species) => species.id !== speciesId,
        ),
      };
      const codes = validateSaveSnapshot(fixtureV2, nextFacts).map(
        (issue) => issue.code,
      );
      expect(codes, `removed ${speciesId}`).toContain(
        'SAVE-DEX-SPECIES-UNKNOWN',
      );
    }
  },

  async 'S8.renames'(_row, subcase) {
    expect(subcase.subjectIds.length).toBeGreaterThan(0);
    for (const speciesId of subcase.subjectIds) {
      const nextFacts: SaveContentFacts = {
        ...content.facts,
        species: content.facts.species.map((species) =>
          species.id === speciesId
            ? { ...species, id: `${speciesId}-renamed` }
            : species,
        ),
      };
      const codes = validateSaveSnapshot(fixtureV2, nextFacts).map(
        (issue) => issue.code,
      );
      expect(codes, `renamed ${speciesId}`).toContain(
        'SAVE-DEX-SPECIES-UNKNOWN',
      );
    }
  },

  async 'S8.idb-database-version-independent'() {
    const fixture = createIdbFixture();
    await fixture.service.writeSnapshot('slot-1', fixtureV2);
    const db = await openDB(fixture.dbName);
    expect(db.version).toBe(1);
    db.close();
    expect(SAVE_SCHEMA_VERSION).toBe(matrix.saveSchemaVersion);
    expect(db.version).not.toBe(SAVE_SCHEMA_VERSION);
  },

  async 'S9.envelope'() {
    const fixture = createIdbFixture();
    const snapshot = namedSnapshot('Exported');
    await fixture.service.writeSnapshot('slot-1', snapshot);
    const envelope = await fixture.service.exportSlot('slot-1');
    expect(envelope).not.toBeNull();
    if (envelope === null) return;
    expect(envelope).toMatchObject({
      format: SAVE_EXPORT_FORMAT,
      formatVersion: 1,
      schemaVersion: SAVE_SCHEMA_VERSION,
      contentVersion: snapshot.contentVersion,
      exportedAt: FIXED_EXPORTED_AT,
      snapshot,
    });
    expect(envelope.checksum).toMatch(/^sha256-[0-9a-f]{64}$/);
    const text = serializeSaveFile(envelope);
    expect(text.endsWith('\n')).toBe(true);
    const parsed = parseSaveExport(JSON.parse(text));
    expect(parsed).toMatchObject({
      ok: true,
      migratedFrom: null,
      originalSchemaVersion: SAVE_SCHEMA_VERSION,
    });
    if (parsed.ok) expect(parsed.snapshot).toEqual(snapshot);
  },

  async 'S9.recovery-export'() {
    let rejectName: string | null = null;
    const fixture = createIdbFixture((snapshot) =>
      rejectName !== null && snapshot.player.name === rejectName
        ? [
            validationIssue(
              'SAVE-TEST-REJECTED',
              'save',
              'Rejected by the matrix validator.',
            ),
          ]
        : validateSaveSnapshot(snapshot, content.facts),
    );
    const older = namedSnapshot('Older');
    await fixture.service.writeSnapshot('slot-1', older);
    await fixture.service.writeSnapshot('slot-1', namedSnapshot('Damaged'));
    rejectName = 'Damaged';
    const envelope = await fixture.service.exportSlot('slot-1');
    expect(envelope).not.toBeNull();
    if (envelope !== null) {
      expect(envelope.snapshot).toEqual(older);
      expect(parseSaveExport(envelope).ok).toBe(true);
    }
    const raw = await fixture.service.exportRawSlot('slot-1');
    expect(Object.keys(raw?.snapshots ?? {}).sort()).toEqual([
      'slot-1:1',
      'slot-1:2',
    ]);
    expect(raw?.activeSnapshotId).toBe('slot-1:2');
    expect((await fixture.service.listSlots())[0]).toMatchObject({
      state: 'recovery',
      recoveryCount: 1,
    });
  },

  async 'S10.valid-migrate-new-slot'() {
    const fixture = createIdbFixture();
    const envelope = createSaveExportEnvelope(
      fixtureV1 as unknown as SaveSnapshot,
      FIXED_EXPORTED_AT,
    );
    const text = serializeSaveFile(envelope);
    const inspection = await fixture.service.inspectImport(JSON.parse(text));
    expect(inspection).toMatchObject({
      ok: true,
      migratedFrom: 1,
      originalSchemaVersion: 1,
    });
    if (!inspection.ok) return;
    expect(inspection.snapshot).toEqual(fixtureV2);
    await expect(
      fixture.service.importSnapshot('slot-2', inspection.snapshot),
    ).resolves.toMatchObject({ ok: true });
    const read = await fixture.service.readSlot('slot-2');
    expect(read.outcome).toBe('loaded');
    expect(read.snapshot).toEqual(fixtureV2);
    expect(read.recoveryCount).toBe(0);
    expect((await fixture.service.readSlot('slot-1')).outcome).toBe('empty');
  },

  async 'S10.full-slots-replacement'() {
    const fixture = createIdbFixture();
    for (const slotId of SAVE_SLOT_IDS) {
      await fixture.service.writeSnapshot(slotId, namedSnapshot(`Old-${slotId}`));
    }
    await fixture.service.writeSnapshot(
      'slot-1',
      namedSnapshot('Older'),
    );
    const imported = namedSnapshot('Imported');
    await expect(
      fixture.service.importSnapshot('slot-1', imported),
    ).resolves.toMatchObject({ ok: true });
    const read = await fixture.service.readSlot('slot-1');
    expect(read.outcome).toBe('loaded');
    expect(read.snapshot).toEqual(imported);
    expect(read.recoveryCount).toBe(0);
    const raw = await fixture.service.exportRawSlot('slot-1');
    expect(Object.keys(raw?.snapshots ?? {})).toEqual(['slot-1:3']);
    expect((await fixture.service.readSlot('slot-2')).snapshot?.player.name).toBe(
      'Old-slot-2',
    );
    expect((await fixture.service.readSlot('slot-3')).snapshot?.player.name).toBe(
      'Old-slot-3',
    );
  },

  async 'S10.never-merges'() {
    const fixture = createIdbFixture();
    const existing = namedSnapshot('Existing');
    await fixture.service.writeSnapshot('slot-1', existing);
    await fixture.service.writeSnapshot('slot-1', namedSnapshot('Existing2'));
    const imported = namedSnapshot('OnlyImported');
    await fixture.service.importSnapshot('slot-1', imported);
    const read = await fixture.service.readSlot('slot-1');
    expect(read.snapshot).toEqual(imported);
    expect(read.snapshot?.player.name).toBe('OnlyImported');
    const raw = await fixture.service.exportRawSlot('slot-1');
    expect(Object.keys(raw?.snapshots ?? {})).toHaveLength(1);
    expect(
      Object.values(raw?.snapshots ?? {}).some(
        (snapshot) => (snapshot as SaveSnapshot).player.name === 'Existing',
      ),
    ).toBe(false);
  },

  async 'S10.device-settings-absent'() {
    const fixture = createIdbFixture();
    const defaults = await fixture.service.readDeviceSettings();
    await fixture.service.writeDeviceSettings({
      ...defaults,
      audio: { ...defaults.audio, muted: true },
    });
    await fixture.service.writeSnapshot('slot-1', fixtureV2);
    const text = serializeSaveFile(
      createSaveExportEnvelope(fixtureV2, FIXED_EXPORTED_AT),
    );
    expect(text).not.toContain('deviceSettings');
    expect(text).not.toContain('"settings"');
    await fixture.service.importSnapshot('slot-2', fixtureV2);
    expect((await fixture.service.readDeviceSettings()).audio.muted).toBe(true);
    const imported = (await fixture.service.readSlot('slot-2')).snapshot!;
    const keys = collectKeys(imported);
    expect(keys.has('deviceSettings')).toBe(false);
    expect(keys.has('settings')).toBe(false);
    expect(keys.has('audio')).toBe(false);
  },

  async 'S10.invalid-rejected'() {
    const fixture = createIdbFixture();
    const good = namedSnapshot('Good');
    await fixture.service.writeSnapshot('slot-1', good);
    expect(await fixture.service.inspectImport({ nope: true })).toMatchObject({
      ok: false,
      code: 'SAVE-EXPORT-SCHEMA',
    });
    const envelope = createSaveExportEnvelope(fixtureV2, FIXED_EXPORTED_AT);
    const tampered = {
      ...envelope,
      snapshot: { ...fixtureV2, playtimeSeconds: 99 },
    };
    expect(await fixture.service.inspectImport(tampered)).toMatchObject({
      ok: false,
      code: 'SAVE-EXPORT-CHECKSUM',
    });
    const badBody = withChecksum({
      ...withoutChecksum(fixtureV2),
      dexRecords: fixtureV2.dexRecords.slice(1),
    });
    const contentInvalid = createSaveExportEnvelope(
      badBody as unknown as SaveSnapshot,
      FIXED_EXPORTED_AT,
    );
    const inspection = await fixture.service.inspectImport(contentInvalid);
    expect(inspection).toMatchObject({
      ok: false,
      code: 'SAVE-IMPORT-INVALID',
    });
    await expect(
      fixture.service.importSnapshot(
        'slot-2',
        badBody as unknown as SaveSnapshot,
      ),
    ).resolves.toMatchObject({ ok: false, reason: 'invalid' });
    expect((await fixture.service.readSlot('slot-1')).snapshot).toEqual(good);
    expect((await fixture.service.readSlot('slot-2')).outcome).toBe('empty');
  },

  async 'S11.cross-browser-transfer'(_row, subcase) {
    expect(subcase.subjectIds).toEqual(['chromium', 'firefox']);
    const browserA = createIdbFixture();
    const browserB = createIdbFixture();
    const source = namedSnapshot('Traveler');
    await browserA.service.writeSnapshot('slot-1', source);
    const file = await exportSaveFile(browserA.service, 'slot-1');
    expect(file).not.toBeNull();
    if (file === null) return;
    expect(file).toMatchObject({
      filename: 'pokeworld-save-slot-1.json',
      raw: false,
    });
    expect(parseSaveExport(JSON.parse(file.text)).ok).toBe(true);
    const imported = await importSaveFile(
      browserB.service,
      'slot-2',
      file.text,
    );
    expect(imported).toMatchObject({ ok: true, slotId: 'slot-2' });
    if (!imported.ok) return;
    expect(imported.snapshot).toEqual(source);
    expect(imported.write).toMatchObject({ ok: true });
    const read = await browserB.service.readSlot('slot-2');
    expect(read.outcome).toBe('loaded');
    expect(read.snapshot).toEqual(source);
  },

  async 'S11.identical-playable-state'(_row, subcase) {
    expect(subcase.subjectIds).toEqual(['chromium', 'firefox']);
    const browserA = createIdbFixture();
    const browserB = createIdbFixture();
    const source = replaceSaveBody(namedSnapshot('Traveler'), {
      lastSavedAt: '2026-01-01T12:00:00.000Z',
    });
    await browserA.service.writeSnapshot('slot-1', source);
    const file = await exportSaveFile(browserA.service, 'slot-1');
    expect(file).not.toBeNull();
    if (file === null) return;
    const imported = await importSaveFile(
      browserB.service,
      'slot-3',
      file.text,
    );
    expect(imported.ok).toBe(true);
    const read = await browserB.service.readSlot('slot-3');
    expect(read.outcome).toBe('loaded');
    expect(read.snapshot).toEqual(source);
    expect(summarizeSaveSnapshot(read.snapshot!)).toEqual(
      summarizeSaveSnapshot(source),
    );
    expect(read.snapshot?.uniqueSlots).toEqual(source.uniqueSlots);
    expect(read.snapshot?.dexRecords).toEqual(source.dexRecords);
    expect(read.snapshot?.party).toEqual(source.party);
    expect(read.snapshot?.boxes).toEqual(source.boxes);
    expect(read.snapshot?.pins).toEqual(source.pins);
    expect(read.snapshot?.quests).toEqual(source.quests);
    expect(read.snapshot?.flags).toEqual(source.flags);
    expect(validateSaveSnapshot(read.snapshot!, content.facts)).toEqual([]);

    const bridge = await createBridgeHarness();
    await bridge.memory.service.writeSnapshot('slot-1', source);
    const bridgeFile = await bridge.bridge.exportSaveFile('slot-1');
    expect(bridgeFile).not.toBeNull();
    if (bridgeFile === null) return;
    const bridgeImport = await bridge.bridge.importSaveFile(
      'slot-2',
      bridgeFile.text,
    );
    expect(bridgeImport).toMatchObject({ ok: true, slotId: 'slot-2' });
    expect((await bridge.memory.service.readSlot('slot-2')).snapshot).toEqual(
      source,
    );
    const rawFile = await bridge.bridge.exportSaveFile('slot-1', { raw: true });
    expect(rawFile?.raw).toBe(true);
  },

  async 'S12.starter-pending'() {
    const fixture = createIdbFixture();
    let counter = 0;
    const controller = createAppController({
      save: fixture.service,
      catalog: content.catalog,
      facts: content.facts,
      clock: { now: () => new Date(FIXED_NOW) },
      random: zeroRandom(),
      ids: { next: (prefix) => `${prefix}-${++counter}` },
    });
    await controller.ready;
    controller.dispatch({ type: 'title.openSaveList' });
    controller.dispatch({ type: 'newGame.request', slotId: 'slot-1' });
    controller.dispatch({ type: 'newGame.submitName', name: 'Traveler' });
    const read = await untilAsync(async () => {
      const result = await fixture.service.readSlot('slot-1');
      return result.outcome === 'loaded' ? result : null;
    });
    const snapshot = read.snapshot!;
    expect(snapshot.chosenStarter).toBeNull();
    expect(snapshot.starterRoll.candidates).toHaveLength(6);
    expect(
      new Set(snapshot.starterRoll.candidates.map((candidate) => candidate.speciesId))
        .size,
    ).toBe(6);
    const pool = new Set(content.facts.starterPoolSpeciesIds ?? []);
    const speciesById = new Map(
      content.facts.species.map((species) => [species.id, species] as const),
    );
    for (const candidate of snapshot.starterRoll.candidates) {
      expect(pool.has(candidate.speciesId)).toBe(true);
      expect(candidate.formKey).toBe(
        speciesById.get(candidate.speciesId)?.defaultFormKey,
      );
    }
    expect(validateSaveSnapshot(snapshot, content.facts)).toEqual([]);
    const restarted = fixture.openWith();
    expect((await restarted.readSlot('slot-1')).snapshot).toEqual(snapshot);
  },

  async 'S12.delete-clears-history'() {
    const fixture = createIdbFixture();
    for (const name of ['P1', 'P2', 'P3']) {
      await fixture.service.writeSnapshot('slot-1', namedSnapshot(name));
    }
    await fixture.service.deleteSlot('slot-1');
    expect((await fixture.service.readSlot('slot-1')).outcome).toBe('empty');
    expect(await fixture.service.exportRawSlot('slot-1')).toBeNull();
    expect((await fixture.service.listSlots())[0]).toMatchObject({
      state: 'empty',
      recoveryCount: 0,
    });

    const harness = await renderUiApp({
      facts: content.facts,
      catalog: content.catalog,
      beforeStart: async (memory) => {
        await memory.service.writeSnapshot('slot-1', namedSnapshot('P1'));
        await memory.service.writeSnapshot('slot-1', namedSnapshot('P2'));
      },
    });
    await openSaveList();
    fireEvent.click(
      within(slotCard(harness, 'slot-1')).getByRole('button', {
        name: 'Delete',
      }),
    );
    const dialog = await screen.findByRole('alertdialog', {
      name: 'Delete this save?',
    });
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Export this save' }),
    );
    await waitFor(() => expect(harness.downloads).toHaveLength(1));
    expect(harness.downloads[0]?.filename).toBe('pokeworld-save-slot-1.json');
    expect(parseSaveExport(JSON.parse(harness.downloads[0]!.text)).ok).toBe(
      true,
    );
    expect(harness.memory.stored.get('slot-1')).toHaveLength(2);
    harness.unmount();
  },

  async 'S12.overwrite-clears-history'() {
    const fixture = createIdbFixture();
    await fixture.service.writeSnapshot('slot-1', namedSnapshot('P1'));
    await fixture.service.writeSnapshot('slot-1', namedSnapshot('P2'));
    await expect(
      fixture.service.writeSnapshot('slot-1', namedSnapshot('Fresh'), {
        replace: true,
      }),
    ).resolves.toMatchObject({ ok: true });
    const read = await fixture.service.readSlot('slot-1');
    expect(read.snapshot?.player.name).toBe('Fresh');
    expect(read.recoveryCount).toBe(0);
    expect(
      Object.keys((await fixture.service.exportRawSlot('slot-1'))?.snapshots ?? {}),
    ).toEqual(['slot-1:3']);

    const harness = await renderUiApp({
      facts: content.facts,
      catalog: content.catalog,
      beforeStart: async (memory) => {
        await memory.service.writeSnapshot('slot-1', namedSnapshot('P1'));
        await memory.service.writeSnapshot('slot-1', namedSnapshot('P2'));
      },
    });
    await openSaveList();
    fireEvent.click(
      within(slotCard(harness, 'slot-1')).getByRole('button', {
        name: 'New Game',
      }),
    );
    const dialog = await screen.findByRole('alertdialog', {
      name: 'Replace this save?',
    });
    expect(
      within(dialog).getByText(/and its recovery history are removed/),
    ).toBeTruthy();
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Export this save' }),
    );
    await waitFor(() => expect(harness.downloads).toHaveLength(1));
    expect(harness.memory.stored.get('slot-1')).toHaveLength(2);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(mainScreen(harness)).toBe('save-list'));
    harness.unmount();
  },

  async 'S12.no-in-play-reset'() {
    const pauseEntries = [...PAUSE_ENTRY_IDS, ...PAUSE_FOOTER_ENTRY_IDS];
    expect(pauseEntries).not.toContain('new-game');
    expect(pauseEntries).not.toContain('reset');
    expect(pauseEntries.some((entry) => /reset|new-game/i.test(entry))).toBe(
      false,
    );
  },

  async 'S12.slots-independent'() {
    const fixture = createIdbFixture();
    await fixture.service.writeSnapshot('slot-1', namedSnapshot('One'));
    await fixture.service.writeSnapshot('slot-2', namedSnapshot('Two'));
    await fixture.service.writeSnapshot('slot-3', namedSnapshot('Three'));
    await fixture.service.deleteSlot('slot-2');
    expect((await fixture.service.readSlot('slot-1')).snapshot?.player.name).toBe(
      'One',
    );
    expect((await fixture.service.readSlot('slot-2')).outcome).toBe('empty');
    expect((await fixture.service.readSlot('slot-3')).snapshot?.player.name).toBe(
      'Three',
    );
  },

  async 'S12.import-full-set'() {
    const harness = await renderUiApp({
      facts: content.facts,
      catalog: content.catalog,
      beforeStart: async (memory) => {
        await memory.service.writeSnapshot('slot-1', namedSnapshot('Alpha'));
        await memory.service.writeSnapshot('slot-2', namedSnapshot('Bravo'));
        await memory.service.writeSnapshot('slot-3', namedSnapshot('Charlie'));
      },
    });
    await openSaveList();
    importFile(
      harness,
      exportText(namedSnapshot('Imported')),
    );
    const dialog = await screen.findByRole('dialog', { name: 'Import Save' });
    expect(
      within(dialog).getByText(
        'All three slots are full. Choose the save to replace:',
      ),
    ).toBeTruthy();
    const confirm = within(dialog).getByRole('button', {
      name: 'Import save',
    }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    fireEvent.click(
      within(dialog).getByRole('radio', { name: /Replace Slot 2 — Bravo/ }),
    );
    expect(confirm.disabled).toBe(false);
    fireEvent.click(confirm);
    await waitFor(() => expect(mainScreen(harness)).toBe('save-list'));
    await waitFor(() =>
      expect(
        within(slotCard(harness, 'slot-2')).getByText('Imported'),
      ).toBeTruthy(),
    );
    expect(harness.memory.stored.get('slot-1')![0]!.snapshot.player.name).toBe(
      'Alpha',
    );
    expect(harness.memory.stored.get('slot-2')![0]!.snapshot.player.name).toBe(
      'Imported',
    );
    expect(harness.memory.stored.get('slot-3')![0]!.snapshot.player.name).toBe(
      'Charlie',
    );
    harness.unmount();
  },

  async 'S13.triggers'(_row, subcase) {
    const { controller, fixture } = await createWorldController();
    for (const trigger of subcase.subjectIds) {
      const before = (await fixture.service.readSlot('slot-1')).activeSnapshotId;
      await expect(
        controller.commitAutosave(trigger as AutosaveTrigger),
        trigger,
      ).resolves.toMatchObject({ ok: true });
      const after = await fixture.service.readSlot('slot-1');
      expect(after.activeSnapshotId, trigger).not.toBe(before);
      expect(after.outcome, trigger).toBe('loaded');
    }
  },

  async 'S13.debounce'() {
    vi.useFakeTimers();
    const calls: AutosaveTrigger[] = [];
    const scheduler = createAutosaveScheduler({
      write: async (trigger) => {
        calls.push(trigger);
        return okWrite();
      },
      debounceMs: 100,
    });
    scheduler.trigger('battle-end');
    scheduler.trigger('quest-beat');
    await vi.advanceTimersByTimeAsync(99);
    expect(calls).toEqual([]);
    expect(scheduler.isPending()).toBe(true);
    await vi.advanceTimersByTimeAsync(1);
    await scheduler.whenIdle();
    expect(calls).toEqual(['quest-beat']);
    expect(scheduler.isPending()).toBe(false);
    expect(scheduler.isWriting()).toBe(false);
    scheduler.dispose();
    vi.useRealTimers();
  },

  async 'S13.single-flight'() {
    vi.useFakeTimers();
    const calls: AutosaveTrigger[] = [];
    const pending: Array<(result: SaveWriteResult) => void> = [];
    const scheduler = createAutosaveScheduler({
      write: (trigger) => {
        calls.push(trigger);
        return new Promise<SaveWriteResult>((resolve) => {
          pending.push(resolve);
        });
      },
      debounceMs: 100,
    });
    scheduler.trigger('battle-end');
    await vi.advanceTimersByTimeAsync(100);
    expect(calls).toEqual(['battle-end']);
    expect(scheduler.isWriting()).toBe(true);
    scheduler.trigger('quest-beat');
    scheduler.trigger('evolution');
    await vi.advanceTimersByTimeAsync(1000);
    expect(calls).toEqual(['battle-end']);
    pending[0]!(okWrite());
    await Promise.resolve();
    await Promise.resolve();
    await vi.advanceTimersByTimeAsync(100);
    expect(calls).toEqual(['battle-end', 'evolution']);
    expect(pending).toHaveLength(2);
    pending[1]!(okWrite());
    await scheduler.whenIdle();
    expect(scheduler.isPending()).toBe(false);
    scheduler.dispose();
    vi.useRealTimers();
  },

  async 'S13.tab-hidden'() {
    const { controller, fixture } = await createWorldController();
    const before = (await fixture.service.readSlot('slot-1')).activeSnapshotId;
    controller.triggerAutosave('tab-hidden');
    await controller.flushAutosave();
    const after = await fixture.service.readSlot('slot-1');
    expect(after.activeSnapshotId).not.toBe(before);
    expect(after.outcome).toBe('loaded');
  },

  async 'S13.whiteout-not-save-point'() {
    const game = testGameContent();
    const location = {
      zoneId: 'hearthplain',
      subAreaId: 'starter-town',
      anchorId: 'town-start',
    } as const;
    const base = setSaveLocation(testCommittedSnapshot(), location);
    const save = replaceSaveBody(base, { lastHealingPoint: location });
    const state: AppState = {
      ...createInitialAppState(),
      phase: 'overworld',
      screen: 'overworld',
      save,
      activeSlotId: 'slot-1',
      world: testWorldRuntime(),
    };
    const result = handleAppCommand(
      state,
      { type: 'world.whiteout' },
      { game },
    );
    expect(result.effects.some((effect) => effect.type.startsWith('save.'))).toBe(
      false,
    );
    expect(result.state.save?.location).toEqual(location);
  },

  async 'S13.manual-save-safe-states'() {
    const location = {
      zoneId: 'hearthplain',
      subAreaId: 'starter-town',
      anchorId: 'town-start',
    } as const;
    const safeState: AppState = {
      ...createInitialAppState(),
      phase: 'overworld',
      screen: 'overworld',
      save: setSaveLocation(testCommittedSnapshot(), location),
      activeSlotId: 'slot-1',
    };
    expect(handleAppCommand(safeState, { type: 'save.now' }).effects).toEqual([
      { type: 'save.writeCurrent' },
    ]);
    expect(
      handleAppCommand({ ...safeState, busy: true }, { type: 'save.now' })
        .effects,
    ).toEqual([]);
    expect(
      handleAppCommand(
        {
          ...safeState,
          messageLog: { ...safeState.messageLog, open: true },
        },
        { type: 'save.now' },
      ).effects,
    ).toEqual([]);
    expect(
      handleAppCommand({ ...safeState, blockers: ['battle'] }, { type: 'save.now' })
        .effects,
    ).toEqual([]);
    expect(
      handleAppCommand(
        { ...safeState, phase: 'starter-pending' },
        { type: 'save.now' },
      ).effects,
    ).toEqual([]);
  },

  async 'S14.no-false-saved'() {
    const harness = await renderUiApp();
    await openSaveList();
    harness.memory.faults.writeFailure = 'quota';
    await openNewGame(harness);
    fireEvent.change(screen.getByLabelText('Player name'), {
      target: { value: 'Ash' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Create save' }));
    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toContain(
        'storage is full',
      ),
    );
    expect(mainScreen(harness)).toBe('name-entry');
    expect(harness.controller.store.getState().saveStatus).toBe('failed');
    expect(screen.getByText('Not saved. Retry to save this new game.')).toBeTruthy();
    expect(screen.queryByText('Saved')).toBeNull();
    expect(harness.memory.stored.has('slot-1')).toBe(false);
    const roll =
      harness.controller.store.getState().pendingWrite!.snapshot.starterRoll;
    harness.memory.faults.writeFailure = null;
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await screen.findByRole('heading', { name: 'Choose your starter' });
    expect(harness.memory.stored.get('slot-1')).toHaveLength(1);
    expect(harness.controller.store.getState().save!.starterRoll).toEqual(roll);
    harness.unmount();
  },

  async 'S14.recovery-announced'() {
    let rejectCommitted = false;
    const harness = await renderUiApp({
      validate: (snapshot) =>
        rejectCommitted && snapshot.chosenStarter !== null
          ? [
              validationIssue(
                'SAVE-TEST-REJECTED',
                'save',
                'Rejected committed snapshot.',
              ),
            ]
          : [],
      beforeStart: async (memory) => {
        await memory.service.writeSnapshot(
          'slot-1',
          testPendingSnapshot('Player'),
        );
        await memory.service.writeSnapshot(
          'slot-1',
          testCommittedSnapshot('Player'),
        );
        rejectCommitted = true;
      },
    });
    await openSaveList();
    const card = slotCard(harness, 'slot-1');
    expect(within(card).getByText('Recovery available')).toBeTruthy();
    fireEvent.click(within(card).getByRole('button', { name: 'Continue' }));
    await screen.findByRole('heading', { name: 'Choose your starter' });
    expect(
      screen.getByText(
        'The latest save was damaged; the newest valid recovery copy was loaded.',
      ),
    ).toBeTruthy();
    harness.unmount();
  },

  async 'S14.success-after-commit'() {
    const facts = testSaveFacts();
    const memory = createMemorySaveService({
      validate: (snapshot) => validateSaveSnapshot(snapshot, facts),
    });
    const port = createAcceptanceSavePort(memory.service);
    let counter = 0;
    const controller = createAppController({
      save: port.service,
      catalog: testStarterCatalog(),
      facts,
      clock: { now: () => new Date(FIXED_NOW) },
      random: zeroRandom(),
      ids: { next: (prefix) => `${prefix}-${++counter}` },
    });
    await controller.ready;
    controller.dispatch({ type: 'title.openSaveList' });
    controller.dispatch({ type: 'newGame.request', slotId: 'slot-1' });
    controller.dispatch({ type: 'newGame.submitName', name: 'Player' });
    await until(
      () => controller.store.getState().phase === 'starter-pending',
    );
    const candidate =
      controller.store.getState().save!.starterRoll.candidates[0]!;
    controller.dispatch({
      type: 'starter.confirm',
      speciesId: candidate.speciesId,
      nickname: '',
    });
    await until(() => controller.store.getState().phase === 'handoff');
    const storedBefore = memory.stored.get('slot-1')?.length ?? 0;
    port.armBarrier('S14-success');
    controller.dispatch({ type: 'save.now' });
    await expect(port.waitForBarrier()).resolves.toBe('S14-success');
    expect(controller.store.getState().saveStatus).toBe('saving');
    expect(controller.store.getState().saveStatus).not.toBe('saved');
    expect(memory.stored.get('slot-1')).toHaveLength(storedBefore);
    port.releaseBarrier();
    await until(() => controller.store.getState().saveStatus === 'saved');
    expect(memory.stored.get('slot-1')).toHaveLength(storedBefore + 1);
  },

  async 'S15.rng-stream'() {
    expectSchemaRejects('rngState');
    expectSchemaRejects('rng');
    const keys = [...collectKeys(fixtureV2)];
    expect(keys.filter((key) => /rng|random/i.test(key))).toEqual([]);
  },

  async 'S15.starter-regeneration-seed'() {
    expectSchemaRejects('starterSeed');
    expectSchemaRejects('regenerationSeed');
    expect(Object.keys(fixtureV2.starterRoll)).toEqual(['candidates']);
    const keys = [...collectKeys(fixtureV2.starterRoll)];
    expect(keys.some((key) => /seed/i.test(key))).toBe(false);
    expect(fixtureV2.chosenStarter?.speciesId).toBe(
      fixtureV2.starterRoll.candidates.find(
        (candidate) => candidate.speciesId === fixtureV2.chosenStarter?.speciesId,
      )?.speciesId,
    );
  },

  async 'S15.in-progress-battle'() {
    expectSchemaRejects('battle');
    expectSchemaRejects('battleState');
    const keys = [...collectKeys(fixtureV2)];
    expect(keys.filter((key) => /battle/i.test(key))).toEqual([]);
  },

  async 'S15.pending-unique-instance'() {
    expectSchemaRejects('pendingUniqueInstance');
    expectSchemaRejects('pendingUnique');
    const keys = [...collectKeys(fixtureV2)];
    expect(keys.filter((key) => /pendingUnique/i.test(key))).toEqual([]);
    for (const slot of fixtureV2.uniqueSlots) {
      expect(
        Object.keys(slot).every((key) =>
          ['speciesId', 'state', 'ownerInstanceId'].includes(key),
        ),
      ).toBe(true);
    }
  },

  async 'S15.transient-dialogue'() {
    expectSchemaRejects('dialogue');
    expectSchemaRejects('dialogueCursor');
    const keys = [...collectKeys(fixtureV2)];
    expect(keys.filter((key) => /dialogue/i.test(key))).toEqual([]);
  },

  async 'S15.device-settings'() {
    expectSchemaRejects('deviceSettings');
    expectSchemaRejects('settings');
    const keys = [...collectKeys(fixtureV2)];
    expect(keys).not.toContain('deviceSettings');
    expect(keys).not.toContain('settings');
    expect(keys).not.toContain('audio');
  },

  async 'S15.derived-weather'() {
    expectSchemaRejects('weather');
    expectSchemaRejects('derived');
    expect(Object.keys(fixtureV2.time).sort()).toEqual(['phase', 'progress']);
    const keys = [...collectKeys(fixtureV2)];
    expect(keys.filter((key) => /weather/i.test(key))).toEqual([]);
  },

  async 'S13.completion-autosave'(_row, subcase) {
    expect(subcase.pendingContentIds).toEqual([]);
    expect(subcase.subjectIds).toEqual(
      content.facts.species.map((species) => species.id).sort(),
    );
    const game = testGameContent();
    const state: AppState = {
      ...createInitialAppState(),
      phase: 'overworld',
      screen: 'overworld',
      save: testCommittedSnapshot(),
      activeSlotId: 'slot-1',
      world: testWorldRuntime(),
    };
    const result = handleAppCommand(
      state,
      {
        type: 'internal.interactionEffects',
        effects: [{ setCompletionMark: 'champion' }],
      },
      { game, facts: testSaveFacts() },
    );
    expect(result.state.save?.completion.marks).toContain('champion');
    expect(result.state.completionAck).toContain('champion');
    expect(result.effects).toEqual([
      { type: 'save.autosave', trigger: 'quest-beat' },
    ]);
  },

  async 'S15.derived-battle-form-state'(_row, subcase) {
    expect(subcase.pendingContentIds).toEqual([]);
    const battleForms = content.facts.forms.filter(
      (form) => form.kind === 'battle',
    );
    expect(battleForms.length).toBeGreaterThan(0);
    expect(subcase.subjectIds).toEqual(
      battleForms.map((form) => form.key).sort(),
    );
    const battleFormKeys = new Set(battleForms.map((form) => form.key));
    for (const instance of [
      ...fixtureV2.party.instances,
      ...fixtureV2.boxes.boxes.flatMap((box) => box.instances),
    ]) {
      expect(battleFormKeys.has(instance.formKey)).toBe(false);
    }
    const battle = battleForms[0]!;
    const instance = {
      ...fixtureV2.party.instances[0]!,
      speciesId: battle.speciesId,
      formKey: battle.key,
    };
    const snapshot = replaceSaveBody(fixtureV2, {
      party: { instances: [instance] },
    });
    const codes = validateSaveSnapshot(snapshot, content.facts).map(
      (issue) => issue.code,
    );
    expect(codes).toContain('SAVE-INSTANCE-BATTLE-FORM');
  },

  async 'S16.raw-export-and-new-game'() {
    let rejectAll = false;
    const harness = await renderUiApp({
      facts: content.facts,
      catalog: content.catalog,
      validate: (snapshot) =>
        rejectAll
          ? [
              validationIssue(
                'SAVE-TEST-REJECTED',
                'save',
                'Rejected by the matrix validator.',
              ),
            ]
          : validateSaveSnapshot(snapshot, content.facts),
      beforeStart: async (memory) => {
        await memory.service.writeSnapshot('slot-1', fixtureV2);
        rejectAll = true;
      },
    });
    await openSaveList();
    const card = slotCard(harness, 'slot-1');
    expect(within(card).getByText('Recovery needed')).toBeTruthy();
    fireEvent.click(within(card).getByRole('button', { name: 'Continue' }));
    const dialog = await screen.findByRole('alertdialog', {
      name: 'Recovery needed',
    });
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Export raw data' }),
    );
    await waitFor(() => expect(harness.downloads).toHaveLength(1));
    expect(harness.downloads[0]?.filename).toBe(
      'pokeworld-save-slot-1-raw.json',
    );
    const raw = JSON.parse(harness.downloads[0]!.text) as {
      format: string;
      snapshots: Record<string, unknown>;
    };
    expect(raw.format).toBe('pokeworld-save-raw');
    expect(Object.keys(raw.snapshots)).toHaveLength(1);
    expect(harness.memory.stored.get('slot-1')).toHaveLength(1);
    expect(harness.memory.stored.get('slot-1')![0]!.snapshot).toEqual(
      fixtureV2,
    );

    fireEvent.click(
      screen.getByRole('button', { name: 'Start a new game here' }),
    );
    const overwrite = await screen.findByRole('alertdialog', {
      name: 'Replace this save?',
    });
    expect(
      within(overwrite).getByText(
        /The damaged data in Slot 1 is removed when the new starter-pending save is written/,
      ),
    ).toBeTruthy();
    expect(harness.memory.stored.get('slot-1')).toHaveLength(1);
    fireEvent.click(
      within(overwrite).getByRole('button', { name: 'Cancel' }),
    );
    await waitFor(() => expect(mainScreen(harness)).toBe('save-list'));
    expect(harness.memory.stored.get('slot-1')![0]!.snapshot).toEqual(
      fixtureV2,
    );
    harness.unmount();
  },

  async 'S16.migration-failure-preserves-original'() {
    const fixture = createIdbFixture();
    const recovered = namedSnapshot('Recovered');
    const { checksum: _checksum, bag: _bag, ...truncatedV1 } =
      asV1Snapshot(fixtureV2);
    const badV1 = withChecksum(truncatedV1);
    await seedRawSlot(fixture.dbName, [recovered, badV1]);
    const read = await fixture.service.readSlot('slot-1');
    expect(read.outcome).toBe('recovered');
    expect(read.snapshot).toEqual(recovered);
    expect(read.issues?.map((issue) => issue.code)).toContain(
      'SAVE-SNAPSHOT-SCHEMA',
    );
    const raw = await fixture.service.exportRawSlot('slot-1');
    expect(raw?.snapshots['slot-1:2']).toEqual(badV1);
    expect(raw?.activeSnapshotId).toBe('slot-1:2');
    expect((await fixture.service.listSlots())[0]).toMatchObject({
      state: 'recovery',
      recoveryCount: 1,
    });

    const controller = createAppController({
      save: fixture.openWith(),
      catalog: content.catalog,
      facts: content.facts,
      clock: { now: () => new Date(FIXED_NOW) },
      random: zeroRandom(),
      ids: { next: (prefix) => prefix },
    });
    await controller.ready;
    const view = render(
      <App
        store={controller.store}
        dispatch={controller.dispatch}
        catalog={content.catalog}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Play' }));
    await screen.findByRole('heading', { name: 'Saves' });
    expect(
      within(slotCard({ container: view.container }, 'slot-1')).getByText(
        'Recovery available',
      ),
    ).toBeTruthy();
    view.unmount();
  },
};

const PENDING_SUBCASE_HANDLERS: Record<string, SubcaseHandler> = {};

function okWrite(): SaveWriteResult {
  return {
    ok: true,
    slotId: 'slot-1',
    snapshotId: 'slot-1:1',
    summary: {
      playerName: 'Player',
      playtimeSeconds: 0,
      caughtCount: 0,
      location: null,
      lastSavedAt: FIXED_NOW,
      completionMarks: [],
      starterPending: false,
      schemaVersion: SAVE_SCHEMA_VERSION,
      contentVersion: fixtureV2.contentVersion,
    },
  };
}

async function openNewGame(
  harness: UiHarness,
  slotId: SaveSlotId = 'slot-1',
): Promise<void> {
  const button = within(slotCard(harness, slotId)).getByRole('button', {
    name: 'New Game',
  });
  button.focus();
  fireEvent.click(button);
  await waitFor(() => expect(mainScreen(harness)).toBe('name-entry'));
}

function expectSchemaRejects(key: string): void {
  const issues = validateSaveSnapshot(
    withChecksum({ ...withoutChecksum(fixtureV2), [key]: { present: true } }),
    content.facts,
  );
  expect(issues.map((issue) => issue.code), key).toContain(
    'SAVE-SNAPSHOT-SCHEMA',
  );
}

async function createWorldController(): Promise<{
  readonly controller: ReturnType<typeof createAppController>;
  readonly fixture: IdbFixture;
  readonly facts: SaveContentFacts;
}> {
  const world = testWorld();
  const facts = testSaveFacts();
  const fixture = createIdbFixture((snapshot) =>
    validateSaveSnapshot(snapshot, facts),
  );
  const located = setSaveLocation(testCommittedSnapshot(), {
    zoneId: 'hearthplain',
    subAreaId: 'starter-town',
    anchorId: 'town-start',
  });
  await fixture.service.writeSnapshot('slot-1', located);
  let counter = 0;
  const controller = createAppController({
    save: fixture.service,
    catalog: testStarterCatalog(),
    facts,
    clock: { now: () => new Date(FIXED_NOW) },
    random: zeroRandom(),
    ids: { next: (prefix) => `${prefix}-${++counter}` },
    world: world.catalog,
  });
  await controller.ready;
  controller.dispatch({ type: 'slot.continue', slotId: 'slot-1' });
  await until(() => {
    const state = controller.store.getState();
    return state.phase === 'overworld' && state.world !== null && !state.busy;
  });
  return { controller, fixture, facts };
}

async function createBridgeHarness(): Promise<{
  readonly bridge: AcceptanceBridge;
  readonly memory: MemorySaveServiceHandle;
}> {
  const manifest = acceptanceManifest();
  const memory = createMemorySaveService({
    validate: (snapshot) => validateSaveSnapshot(snapshot, content.facts),
    now: () => FIXED_EXPORTED_AT,
  });
  const port = createAcceptanceSavePort(memory.service);
  const random = createSeededRandomSource(0);
  const ids = createDeterministicIdGenerator(0);
  const controller = createAppController({
    save: port.service,
    catalog: content.catalog,
    facts: content.facts,
    clock: { now: () => new Date(FIXED_NOW) },
    random,
    ids,
  });
  await controller.ready;
  const bridge = createAcceptanceBridge({
    manifest,
    controller,
    savePort: port,
    game: testGameContent(),
    access: { waypointIds: [], fieldAbilityIds: [] },
    random,
    ids,
    clock: { now: () => new Date(FIXED_NOW) },
  });
  return { bridge, memory };
}

describe('S1–S16 content-derived save-integrity matrix', () => {
  it('derives all 16 rows green at the full 1,025-species / 99-flag scope', () => {
    expect(matrix.rows.map((row) => row.id)).toEqual([
      ...SAVE_INTEGRITY_MATRIX_ROW_IDS,
    ]);
    expect(matrix.contentVersion).toBe(content.contentVersion);
    expect(matrix.saveSchemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(matrix.pendingRowIds).toEqual([]);
    expect(matrix.pendingSubcaseIds).toEqual([]);
    expect(matrix.scope.speciesIds).toEqual(
      content.facts.species.map((species) => species.id).sort(),
    );
    expect(matrix.scope.formKeys).toEqual(
      content.facts.forms.map((form) => form.key).sort(),
    );
    expect(matrix.scope.speciesIds).toHaveLength(1025);

    const scopeSpecies = new Set(matrix.scope.speciesIds);
    const missingSpecies = content.facts.species
      .map((species) => species.id)
      .filter((speciesId) => !scopeSpecies.has(speciesId))
      .sort();
    const scopeForms = new Set(matrix.scope.formKeys);
    const missingBattleForms = content.facts.forms
      .filter((form) => form.kind === 'battle' && !scopeForms.has(form.key))
      .map((form) => form.key)
      .sort();
    expect(missingSpecies).toEqual([]);
    expect(missingBattleForms).toEqual([]);
    expect(matrix.pendingContentIds).toEqual([]);

    for (const row of matrix.rows) {
      expect(row.passCriteria.length, row.id).toBeGreaterThan(0);
      expect(row.layers.length, row.id).toBeGreaterThan(0);
      expect(row.subcases.length, row.id).toBeGreaterThan(0);
      expect(row.status, row.id).toBe('green');
      expect(row.pendingContentIds, row.id).toEqual(
        [...new Set(row.subcases.flatMap((entry) => entry.pendingContentIds))]
          .sort(),
      );
      for (const subcase of row.subcases) {
        if (subcase.status === 'pending-content') {
          expect(subcase.pendingContentIds.length, subcase.id).toBeGreaterThan(
            0,
          );
        } else {
          expect(subcase.pendingContentIds, subcase.id).toEqual([]);
        }
      }
    }
    const s13 = matrix.rows.find((row) => row.id === 'S13')!;
    expect(s13.pendingContentIds).toEqual([]);
    const s15 = matrix.rows.find((row) => row.id === 'S15')!;
    expect(s15.pendingContentIds).toEqual([]);
    const s11 = matrix.rows.find((row) => row.id === 'S11')!;
    expect(s11.browserHooks).toEqual([...SAVE_INTEGRITY_BROWSER_HOOKS]);
  });

  it('maps exactly the green and pending subcases to handlers', () => {
    const subcases = matrix.rows.flatMap((row) => row.subcases);
    expect(Object.keys(SUBCASE_HANDLERS).sort()).toEqual(
      subcases
        .filter((subcase) => subcase.status === 'green')
        .map((subcase) => subcase.id)
        .sort(),
    );
    expect(Object.keys(PENDING_SUBCASE_HANDLERS).sort()).toEqual(
      subcases
        .filter((subcase) => subcase.status === 'pending-content')
        .map((subcase) => subcase.id)
        .sort(),
    );
  });

  for (const rowId of SAVE_INTEGRITY_MATRIX_ROW_IDS) {
    it(`${rowId} executes every applicable subcase and covers pending mechanics`, async () => {
      const row = matrix.rows.find((candidate) => candidate.id === rowId);
      if (row === undefined) throw new Error(`Missing matrix row "${rowId}".`);
      for (const subcase of row.subcases) {
        if (subcase.status === 'green') {
          const handler = SUBCASE_HANDLERS[subcase.id];
          if (handler === undefined) {
            throw new Error(`Missing green subcase handler "${subcase.id}".`);
          }
          await handler(row, subcase);
        } else {
          const handler = PENDING_SUBCASE_HANDLERS[subcase.id];
          if (handler === undefined) {
            throw new Error(
              `Missing pending subcase handler "${subcase.id}".`,
            );
          }
          await handler(row, subcase);
        }
      }
    });
  }
});
