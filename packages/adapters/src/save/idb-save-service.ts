import {
  SAVE_SLOT_IDS,
  createSaveExportEnvelope,
  createSaveRawExport,
  migrateSaveSnapshot,
  parseSaveExport,
  saveSnapshotV1Schema,
  summarizeSaveSnapshot,
  validationIssue,
  verifySaveChecksum,
  type SaveSlotId,
  type SaveSlotStatus,
  type SaveSlotSummary,
  type SaveSnapshotV1,
  type ValidationIssue,
} from '@pokeworld/core';
import {
  createDefaultDeviceSettings,
  normalizeDeviceSettings,
  type DeviceSettings,
  type SaveImportInspection,
  type SaveReadResult,
  type SaveService,
  type SaveWriteFailureReason,
  type SaveWriteResult,
} from '@pokeworld/application';
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';

const DEFAULT_DATABASE_NAME = 'pokeworld-saves';
const DATABASE_VERSION = 1;
const DEVICE_SETTINGS_KEY = 'settings';

interface SlotRecord {
  readonly slotId: SaveSlotId;
  readonly activeSnapshotId: string | null;
  readonly recoverySnapshotIds: readonly string[];
  readonly nextRevision: number;
}

interface SnapshotRecord {
  readonly id: string;
  readonly slotId: SaveSlotId;
  readonly revision: number;
  readonly writtenAt: string;
  /** Stored exactly as written; a damaged row must be preserved for raw export. */
  readonly snapshot: unknown;
}

interface DeviceRecord {
  readonly key: string;
  readonly settings: unknown;
}

interface SaveDatabase extends DBSchema {
  slots: { key: string; value: SlotRecord };
  snapshots: {
    key: string;
    value: SnapshotRecord;
    indexes: { bySlot: string };
  };
  device: { key: string; value: DeviceRecord };
}

export interface IdbSaveServiceOptions {
  readonly dbName?: string;
  /**
   * Content-dependent load invariants. The storage layer also verifies the
   * checksum, schema version, and migration chain before calling this.
   */
  readonly validate: (snapshot: SaveSnapshotV1) => readonly ValidationIssue[];
  /** Injectable clock for exportedAt/raw export; defaults to wall time. */
  readonly now?: () => string;
}

interface ValidationOutcome {
  readonly snapshot: SaveSnapshotV1 | null;
  readonly issues: readonly ValidationIssue[];
  readonly migratedFrom: number | null;
}

interface CandidateRecord {
  readonly id: string | null;
  readonly raw: unknown;
}

interface SlotInspection {
  readonly slotId: SaveSlotId;
  readonly hasData: boolean;
  readonly outcome: 'empty' | 'loaded' | 'recovered' | 'unrecoverable';
  readonly activeSnapshotId: string | null;
  readonly recoveryCount: number;
  readonly snapshot?: SaveSnapshotV1;
  readonly summary?: SaveSlotSummary;
  readonly recoveredSnapshotId?: string;
  readonly issues: readonly ValidationIssue[];
}

function errorName(error: unknown): string {
  return typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    typeof (error as { name?: unknown }).name === 'string'
    ? (error as { name: string }).name
    : '';
}

/** Map IndexedDB/browser failures to the truthful save-failure reasons. */
export function classifySaveError(error: unknown): SaveWriteFailureReason {
  switch (errorName(error)) {
    case 'QuotaExceededError':
      return 'quota';
    case 'AbortError':
      return 'aborted';
    case 'InvalidStateError':
    case 'SecurityError':
    case 'NotFoundError':
    case 'VersionError':
      return 'unavailable';
    default:
      return 'unknown';
  }
}

function failure(
  slotId: SaveSlotId,
  reason: SaveWriteFailureReason,
  message: string,
  issues?: readonly ValidationIssue[],
): SaveWriteResult {
  return {
    ok: false,
    slotId,
    reason,
    message,
    ...(issues === undefined ? {} : { issues }),
  };
}

/**
 * IndexedDB SaveService backed by `idb`. Every committed write puts an
 * immutable snapshot row and the slot's active/recovery pointer row in one
 * transaction; a failed or aborted transaction leaves the previous active
 * snapshot and the recovery window untouched. Device settings live in their
 * own object store and never enter a save.
 */
export function createIdbSaveService(
  options: IdbSaveServiceOptions,
): SaveService {
  const dbName = options.dbName ?? DEFAULT_DATABASE_NAME;
  const now = options.now ?? (() => new Date().toISOString());
  const validate = options.validate;
  let database: Promise<IDBPDatabase<SaveDatabase>> | null = null;
  let writeQueue: Promise<unknown> = Promise.resolve();

  function open(): Promise<IDBPDatabase<SaveDatabase>> {
    if (database !== null) return database;
    database = (async () => {
      if (typeof indexedDB === 'undefined') {
        const error = new Error('IndexedDB is unavailable in this browser.');
        error.name = 'InvalidStateError';
        throw error;
      }
      return openDB<SaveDatabase>(dbName, DATABASE_VERSION, {
        upgrade(db) {
          if (!db.objectStoreNames.contains('slots')) {
            db.createObjectStore('slots', { keyPath: 'slotId' });
          }
          if (!db.objectStoreNames.contains('snapshots')) {
            const snapshots = db.createObjectStore('snapshots', {
              keyPath: 'id',
            });
            snapshots.createIndex('bySlot', 'slotId');
          }
          if (!db.objectStoreNames.contains('device')) {
            db.createObjectStore('device', { keyPath: 'key' });
          }
        },
      });
    })();
    void database.catch(() => {
      database = null;
    });
    return database;
  }

  function validateStored(raw: unknown): ValidationOutcome {
    const migrated = migrateSaveSnapshot(raw);
    if (!migrated.ok) {
      return {
        snapshot: null,
        issues:
          migrated.issues !== undefined && migrated.issues.length > 0
            ? migrated.issues
            : [
                validationIssue(
                  migrated.code,
                  'save',
                  migrated.message,
                ),
              ],
        migratedFrom: null,
      };
    }
    const issues = validate(migrated.snapshot);
    if (issues.length > 0) {
      return { snapshot: null, issues, migratedFrom: null };
    }
    return {
      snapshot: migrated.snapshot,
      issues: [],
      migratedFrom: migrated.migratedFrom,
    };
  }

  function writeIssues(snapshot: SaveSnapshotV1): readonly ValidationIssue[] {
    const parsed = saveSnapshotV1Schema.safeParse(snapshot);
    if (!parsed.success) {
      return parsed.error.issues.map((issue) =>
        validationIssue(
          'SAVE-SNAPSHOT-SCHEMA',
          ['save', ...issue.path.map(String)].join('.'),
          issue.message,
        ),
      );
    }
    if (!verifySaveChecksum(parsed.data)) {
      return [
        validationIssue(
          'SAVE-CHECKSUM-INVALID',
          'checksum',
          'The snapshot checksum does not match its canonical body.',
        ),
      ];
    }
    return validate(parsed.data);
  }

  async function slotRow(
    db: IDBPDatabase<SaveDatabase>,
    slotId: SaveSlotId,
  ): Promise<SlotRecord | undefined> {
    return db.get('slots', slotId);
  }

  /**
   * Inspect the active pointer then the recovery window newest-to-oldest,
   * returning the newest snapshot that passes checksum, schema, migration,
   * and content invariants. The stored data is never modified by a read.
   */
  async function inspectSlot(slotId: SaveSlotId): Promise<SlotInspection> {
    const db = await open();
    const slot = await slotRow(db, slotId);
    let recoveryIds: readonly string[] = [];
    let activeSnapshotId: string | null = null;
    let candidates: CandidateRecord[] = [];

    if (slot === undefined) {
      const rows = await db.getAllFromIndex(
        'snapshots',
        'bySlot',
        slotId,
      );
      if (rows.length === 0) {
        return {
          slotId,
          hasData: false,
          outcome: 'empty',
          activeSnapshotId: null,
          recoveryCount: 0,
          issues: [],
        };
      }
      candidates = [...rows]
        .sort((left, right) => right.revision - left.revision)
        .map((row) => ({ id: row.id, raw: row.snapshot }));
    } else {
      recoveryIds = [...slot.recoverySnapshotIds];
      activeSnapshotId = slot.activeSnapshotId;
      const ids = [slot.activeSnapshotId, ...slot.recoverySnapshotIds];
      candidates = [];
      for (const id of ids) {
        if (id === null) {
          candidates.push({ id: null, raw: undefined });
          continue;
        }
        const row = await db.get('snapshots', id);
        candidates.push({ id, raw: row?.snapshot });
      }
    }

    if (candidates.length === 0) {
      return {
        slotId,
        hasData: false,
        outcome: 'empty',
        activeSnapshotId,
        recoveryCount: recoveryIds.length,
        issues: [],
      };
    }

    const issues: ValidationIssue[] = [];
    for (let index = 0; index < candidates.length; index += 1) {
      const candidate = candidates[index]!;
      if (candidate.id === null) {
        issues.push(
          validationIssue(
            'SAVE-ACTIVE-MISSING',
            'save',
            'The slot has no active snapshot pointer.',
          ),
        );
        continue;
      }
      if (candidate.raw === undefined) {
        issues.push(
          validationIssue(
            'SAVE-SNAPSHOT-MISSING',
            `save.snapshots.${candidate.id}`,
            'A snapshot referenced by the slot is missing from storage.',
          ),
        );
        continue;
      }
      const outcome = validateStored(candidate.raw);
      if (outcome.snapshot !== null) {
        const summary = summarizeSaveSnapshot(outcome.snapshot);
        if (slot === undefined) {
          // Orphan snapshots without an active pointer are not a playable save.
          return {
            slotId,
            hasData: true,
            outcome: 'unrecoverable',
            activeSnapshotId: null,
            recoveryCount: 0,
            issues: [
              validationIssue(
                'SAVE-SLOT-MISSING',
                'save',
                'The slot record is missing while snapshots remain.',
              ),
            ],
          };
        }
        return {
          slotId,
          hasData: true,
          outcome: index === 0 ? 'loaded' : 'recovered',
          activeSnapshotId,
          recoveryCount: recoveryIds.length,
          snapshot: outcome.snapshot,
          summary,
          ...(index === 0 || candidate.id === null
            ? {}
            : { recoveredSnapshotId: candidate.id }),
          issues: [...issues],
        };
      }
      issues.push(...outcome.issues);
    }

    return {
      slotId,
      hasData: true,
      outcome: 'unrecoverable',
      activeSnapshotId,
      recoveryCount: recoveryIds.length,
      issues,
    };
  }

  function statusFromInspection(inspection: SlotInspection): SaveSlotStatus {
    if (!inspection.hasData || inspection.outcome === 'empty') {
      return {
        slotId: inspection.slotId,
        state: 'empty',
        summary: null,
        starterPending: false,
        recoveryCount: 0,
      };
    }
    const state =
      inspection.outcome === 'loaded'
        ? ('available' as const)
        : inspection.outcome === 'recovered'
          ? ('recovery' as const)
          : ('unrecoverable' as const);
    return {
      slotId: inspection.slotId,
      state,
      summary: inspection.summary ?? null,
      starterPending: inspection.summary?.starterPending ?? false,
      recoveryCount: inspection.recoveryCount,
    };
  }

  /** Serialize writes so two commits never race the active pointer. */
  function enqueueWrite<T>(task: () => Promise<T>): Promise<T> {
    const run = writeQueue.then(task, task);
    writeQueue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  const service: SaveService = {
    async listSlots(): Promise<readonly SaveSlotStatus[]> {
      const statuses: SaveSlotStatus[] = [];
      for (const slotId of SAVE_SLOT_IDS) {
        statuses.push(statusFromInspection(await inspectSlot(slotId)));
      }
      return statuses;
    },

    async readSlot(slotId: SaveSlotId): Promise<SaveReadResult> {
      const inspection = await inspectSlot(slotId);
      if (!inspection.hasData || inspection.outcome === 'empty') {
        return {
          slotId,
          outcome: 'empty',
          recoveryCount: inspection.recoveryCount,
        };
      }
      if (inspection.outcome === 'unrecoverable' || inspection.snapshot === undefined) {
        return {
          slotId,
          outcome: 'unrecoverable',
          ...(inspection.activeSnapshotId === null
            ? {}
            : { activeSnapshotId: inspection.activeSnapshotId }),
          recoveryCount: inspection.recoveryCount,
          issues: inspection.issues,
        };
      }
      return {
        slotId,
        outcome: inspection.outcome,
        snapshot: inspection.snapshot,
        summary: inspection.summary,
        ...(inspection.activeSnapshotId === null
          ? {}
          : { activeSnapshotId: inspection.activeSnapshotId }),
        ...(inspection.recoveredSnapshotId === undefined
          ? {}
          : { recoveredSnapshotId: inspection.recoveredSnapshotId }),
        recoveryCount: inspection.recoveryCount,
        ...(inspection.issues.length === 0
          ? {}
          : { issues: inspection.issues }),
      };
    },

    async writeSnapshot(slotId, snapshot, writeOptions): Promise<SaveWriteResult> {
      const issues = writeIssues(snapshot);
      if (issues.length > 0) {
        return failure(
          slotId,
          'invalid',
          'The snapshot is not valid and was not written.',
          issues,
        );
      }
      const replace = writeOptions?.replace === true;
      return enqueueWrite(async () => {
        let db: IDBPDatabase<SaveDatabase>;
        try {
          db = await open();
        } catch (error) {
          return failure(
            slotId,
            classifySaveError(error),
            'The save database is unavailable.',
          );
        }
        const tx = db.transaction(['slots', 'snapshots'], 'readwrite');
        const txDone = tx.done;
        void txDone.catch(() => undefined);
        try {
          const slotStore = tx.objectStore('slots');
          const snapshotStore = tx.objectStore('snapshots');
          const existing = await slotStore.get(slotId);
          const revision = existing?.nextRevision ?? 1;
          const snapshotId = `${slotId}:${revision}`;
          const recoverySnapshotIds =
            replace ||
            existing === undefined ||
            existing.activeSnapshotId === null
              ? []
              : [
                  existing.activeSnapshotId,
                  ...existing.recoverySnapshotIds,
                ].slice(0, 3);
          const keep = new Set([snapshotId, ...recoverySnapshotIds]);
          const existingIds = await snapshotStore
            .index('bySlot')
            .getAllKeys(slotId);
          for (const id of existingIds) {
            if (typeof id === 'string' && !keep.has(id)) {
              await snapshotStore.delete(id);
            }
          }
          await snapshotStore.put({
            id: snapshotId,
            slotId,
            revision,
            writtenAt: now(),
            snapshot,
          });
          await slotStore.put({
            slotId,
            activeSnapshotId: snapshotId,
            recoverySnapshotIds,
            nextRevision: revision + 1,
          });
          await txDone;
          return {
            ok: true,
            slotId,
            snapshotId,
            summary: summarizeSaveSnapshot(snapshot),
          };
        } catch (error) {
          try {
            tx.abort();
          } catch {
            // The transaction may already be aborted.
          }
          return failure(
            slotId,
            classifySaveError(error),
            'The save could not be written.',
          );
        }
      });
    },

    async deleteSlot(slotId: SaveSlotId): Promise<void> {
      await enqueueWrite(async () => {
        const db = await open();
        const tx = db.transaction(['slots', 'snapshots'], 'readwrite');
        const txDone = tx.done;
        void txDone.catch(() => undefined);
        try {
          const snapshotStore = tx.objectStore('snapshots');
          const ids = await snapshotStore.index('bySlot').getAllKeys(slotId);
          for (const id of ids) {
            if (typeof id === 'string') await snapshotStore.delete(id);
          }
          await tx.objectStore('slots').delete(slotId);
          await txDone;
        } catch (error) {
          try {
            tx.abort();
          } catch {
            // Already aborted.
          }
          throw error;
        }
      });
    },

    async exportSlot(slotId: SaveSlotId) {
      const inspection = await inspectSlot(slotId);
      if (inspection.snapshot === undefined) return null;
      return createSaveExportEnvelope(inspection.snapshot, now());
    },

    async exportRawSlot(slotId: SaveSlotId) {
      const db = await open();
      const slot = await slotRow(db, slotId);
      const rows = await db.getAllFromIndex('snapshots', 'bySlot', slotId);
      if (slot === undefined && rows.length === 0) return null;
      const snapshots: Record<string, unknown> = {};
      for (const row of rows) snapshots[row.id] = row.snapshot;
      return createSaveRawExport({
        slotId,
        exportedAt: now(),
        activeSnapshotId: slot?.activeSnapshotId ?? null,
        snapshots,
      });
    },

    async inspectImport(input: unknown): Promise<SaveImportInspection> {
      const parsed = parseSaveExport(input);
      if (!parsed.ok) {
        return {
          ok: false,
          code: parsed.code,
          message: parsed.message,
          ...(parsed.issues === undefined ? {} : { issues: parsed.issues }),
        };
      }
      const issues = validate(parsed.snapshot);
      if (issues.length > 0) {
        return {
          ok: false,
          code: 'SAVE-IMPORT-INVALID',
          message: 'The imported save failed the load invariants.',
          issues,
        };
      }
      return {
        ok: true,
        snapshot: parsed.snapshot,
        migratedFrom: parsed.migratedFrom,
        originalSchemaVersion: parsed.originalSchemaVersion,
      };
    },

    async importSnapshot(slotId, snapshot) {
      return service.writeSnapshot(slotId, snapshot, { replace: true });
    },

    async readDeviceSettings(): Promise<DeviceSettings> {
      try {
        const db = await open();
        const row = await db.get('device', DEVICE_SETTINGS_KEY);
        return row === undefined
          ? createDefaultDeviceSettings()
          : normalizeDeviceSettings(row.settings);
      } catch {
        return createDefaultDeviceSettings();
      }
    },

    async writeDeviceSettings(settings: DeviceSettings): Promise<void> {
      const db = await open();
      await db.put('device', {
        key: DEVICE_SETTINGS_KEY,
        settings: normalizeDeviceSettings(settings),
      });
    },

    async requestPersistentStorage(): Promise<boolean> {
      const navigatorLike = (
        globalThis as unknown as {
          navigator?: { storage?: { persist?: () => Promise<boolean> } };
        }
      ).navigator;
      const persist = navigatorLike?.storage?.persist;
      if (persist === undefined) return false;
      try {
        return await persist.call(navigatorLike!.storage);
      } catch {
        return false;
      }
    },
  };

  return service;
}
