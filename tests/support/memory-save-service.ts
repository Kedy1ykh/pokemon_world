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
import {
  SAVE_SLOT_IDS,
  createSaveExportEnvelope,
  createSaveRawExport,
  parseSaveExport,
  summarizeSaveSnapshot,
  type SaveSlotId,
  type SaveSlotStatus,
  type SaveSnapshotV1,
  type ValidationIssue,
} from '@pokeworld/core';

export interface MemorySaveFaults {
  writeFailure: SaveWriteFailureReason | null;
  listFailure: boolean;
  readFailure: boolean;
  deleteFailure: boolean;
  exportFailure: boolean;
  inspectFailure: boolean;
}

export interface StoredSnapshot {
  readonly id: string;
  readonly snapshot: SaveSnapshotV1;
}

export interface MemorySaveServiceOptions {
  readonly validate?: (snapshot: SaveSnapshotV1) => readonly ValidationIssue[];
  readonly now?: () => string;
}

export interface MemorySaveServiceHandle {
  readonly service: SaveService;
  readonly faults: MemorySaveFaults;
  readonly stored: Map<SaveSlotId, StoredSnapshot[]>;
}

/**
 * In-memory SaveService used by application and RTL tests. The IndexedDB
 * adapter has its own fake-indexeddb suite; this fake lets UI tests drive the
 * real controller and pure handlers with deterministic write failures.
 */
export function createMemorySaveService(
  options: MemorySaveServiceOptions = {},
): MemorySaveServiceHandle {
  const faults: MemorySaveFaults = {
    writeFailure: null,
    listFailure: false,
    readFailure: false,
    deleteFailure: false,
    exportFailure: false,
    inspectFailure: false,
  };
  const stored = new Map<SaveSlotId, StoredSnapshot[]>();
  let sequence = 0;
  let settings: DeviceSettings = createDefaultDeviceSettings();
  const now = options.now ?? (() => '2026-01-02T00:00:00.000Z');
  const check = (snapshot: SaveSnapshotV1): readonly ValidationIssue[] =>
    options.validate?.(snapshot) ?? [];

  const entries = (slotId: SaveSlotId): StoredSnapshot[] =>
    stored.get(slotId) ?? [];

  const newestValid = (
    slotId: SaveSlotId,
  ): { index: number; entry: StoredSnapshot } | null => {
    const list = entries(slotId);
    for (let index = 0; index < list.length; index += 1) {
      const entry = list[index]!;
      if (check(entry.snapshot).length === 0) return { index, entry };
    }
    return null;
  };

  const service: SaveService = {
    async listSlots(): Promise<readonly SaveSlotStatus[]> {
      if (faults.listFailure) throw new Error('listing failed');
      return SAVE_SLOT_IDS.map((slotId) => {
        const list = entries(slotId);
        const valid = newestValid(slotId);
        if (list.length === 0) {
          return {
            slotId,
            state: 'empty' as const,
            summary: null,
            starterPending: false,
            recoveryCount: 0,
          };
        }
        const state =
          valid === null
            ? ('unrecoverable' as const)
            : valid.index === 0
              ? ('available' as const)
              : ('recovery' as const);
        const summary =
          valid === null ? null : summarizeSaveSnapshot(valid.entry.snapshot);
        return {
          slotId,
          state,
          summary,
          starterPending: summary?.starterPending ?? false,
          recoveryCount: Math.max(0, list.length - 1),
        };
      });
    },

    async readSlot(slotId: SaveSlotId): Promise<SaveReadResult> {
      if (faults.readFailure) throw new Error('read failed');
      const list = entries(slotId);
      if (list.length === 0) {
        return { slotId, outcome: 'empty', recoveryCount: 0 };
      }
      const valid = newestValid(slotId);
      if (valid === null) {
        return {
          slotId,
          outcome: 'unrecoverable',
          recoveryCount: Math.max(0, list.length - 1),
          issues: check(list[0]!.snapshot),
        };
      }
      const summary = summarizeSaveSnapshot(valid.entry.snapshot);
      return {
        slotId,
        outcome: valid.index === 0 ? 'loaded' : 'recovered',
        snapshot: valid.entry.snapshot,
        summary,
        activeSnapshotId: list[0]!.id,
        ...(valid.index === 0
          ? {}
          : { recoveredSnapshotId: valid.entry.id }),
        recoveryCount: Math.max(0, list.length - 1),
      };
    },

    async writeSnapshot(slotId, snapshot, writeOptions): Promise<SaveWriteResult> {
      if (faults.writeFailure !== null) {
        return {
          ok: false,
          slotId,
          reason: faults.writeFailure,
          message: 'simulated write failure',
        };
      }
      const issues = check(snapshot);
      if (issues.length > 0) {
        return {
          ok: false,
          slotId,
          reason: 'invalid',
          message: 'simulated invalid snapshot',
          issues,
        };
      }
      sequence += 1;
      const entry: StoredSnapshot = {
        id: `${slotId}:${sequence}`,
        snapshot,
      };
      const existing = entries(slotId);
      const next =
        writeOptions?.replace === true || existing.length === 0
          ? [entry]
          : [entry, ...existing].slice(0, 4);
      stored.set(slotId, next);
      return {
        ok: true,
        slotId,
        snapshotId: entry.id,
        summary: summarizeSaveSnapshot(snapshot),
      };
    },

    async deleteSlot(slotId: SaveSlotId): Promise<void> {
      if (faults.deleteFailure) throw new Error('delete failed');
      stored.delete(slotId);
    },

    async exportSlot(slotId) {
      if (faults.exportFailure) throw new Error('export failed');
      const list = entries(slotId);
      const active = list[0];
      if (active === undefined || check(active.snapshot).length > 0) return null;
      return createSaveExportEnvelope(active.snapshot, now());
    },

    async exportRawSlot(slotId) {
      if (faults.exportFailure) throw new Error('export failed');
      const list = entries(slotId);
      if (list.length === 0) return null;
      const snapshots: Record<string, unknown> = {};
      for (const entry of list) snapshots[entry.id] = entry.snapshot;
      return createSaveRawExport({
        slotId,
        exportedAt: now(),
        activeSnapshotId: list[0]!.id,
        snapshots,
      });
    },

    async inspectImport(input): Promise<SaveImportInspection> {
      if (faults.inspectFailure) throw new Error('inspect failed');
      const parsed = parseSaveExport(input);
      if (!parsed.ok) {
        return {
          ok: false,
          code: parsed.code,
          message: parsed.message,
          ...(parsed.issues === undefined ? {} : { issues: parsed.issues }),
        };
      }
      const issues = check(parsed.snapshot);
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
      return this.writeSnapshot(slotId, snapshot, { replace: true });
    },

    async readDeviceSettings() {
      return { ...settings, audio: { ...settings.audio } };
    },

    async writeDeviceSettings(next) {
      settings = normalizeDeviceSettings(next);
    },

    async requestPersistentStorage() {
      return true;
    },
  };

  return { service, faults, stored };
}
