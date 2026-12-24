import type {
  SaveExportEnvelope,
  SaveRawExport,
  SaveSlotId,
  SaveSlotStatus,
  SaveSlotSummary,
  SaveSnapshotV1,
  ValidationIssue,
} from '@pokeworld/core';
import type { DeviceSettings } from './device-settings';

/**
 * The storage boundary. Adapters implement this with IndexedDB; the store and
 * React overlays only ever dispatch commands and receive results through the
 * application's orchestration. No UI component touches IndexedDB directly.
 */

export type SaveWriteFailureReason =
  | 'quota'
  | 'unavailable'
  | 'aborted'
  | 'invalid'
  | 'unknown';

export interface SaveWriteSuccess {
  readonly ok: true;
  readonly slotId: SaveSlotId;
  readonly snapshotId: string;
  readonly summary: SaveSlotSummary;
}

export interface SaveWriteFailure {
  readonly ok: false;
  readonly slotId: SaveSlotId;
  readonly reason: SaveWriteFailureReason;
  readonly message: string;
  readonly issues?: readonly ValidationIssue[];
}

export type SaveWriteResult = SaveWriteSuccess | SaveWriteFailure;

export type SaveReadOutcome =
  | 'empty'
  | 'loaded'
  | 'recovered'
  | 'unrecoverable';

export interface SaveReadResult {
  readonly slotId: SaveSlotId;
  readonly outcome: SaveReadOutcome;
  /** Present for `loaded` and `recovered`. */
  readonly snapshot?: SaveSnapshotV1;
  readonly summary?: SaveSlotSummary;
  readonly activeSnapshotId?: string;
  /** The newest valid recovery snapshot used after the active one failed. */
  readonly recoveredSnapshotId?: string;
  readonly recoveryCount: number;
  readonly issues?: readonly ValidationIssue[];
}

export interface SaveImportInspectionSuccess {
  readonly ok: true;
  readonly snapshot: SaveSnapshotV1;
  readonly migratedFrom: number | null;
  readonly originalSchemaVersion: number;
}

export interface SaveImportInspectionFailure {
  readonly ok: false;
  readonly code: string;
  readonly message: string;
  readonly issues?: readonly ValidationIssue[];
}

export type SaveImportInspection =
  | SaveImportInspectionSuccess
  | SaveImportInspectionFailure;

export interface SaveService {
  listSlots(): Promise<readonly SaveSlotStatus[]>;
  readSlot(slotId: SaveSlotId): Promise<SaveReadResult>;

  /**
   * Write a complete immutable snapshot. `replace` starts a fresh slot
   * (new game, overwrite, import) and clears its recovery history; otherwise
   * the previous active+recovery window is retained and the new snapshot
   * becomes active atomically. Failures are returned, never thrown.
   */
  writeSnapshot(
    slotId: SaveSlotId,
    snapshot: SaveSnapshotV1,
    options?: { readonly replace?: boolean },
  ): Promise<SaveWriteResult>;

  /** Delete the slot and its whole recovery history in one transaction. */
  deleteSlot(slotId: SaveSlotId): Promise<void>;

  /** One checksummed JSON envelope for the slot's valid active snapshot. */
  exportSlot(slotId: SaveSlotId): Promise<SaveExportEnvelope | null>;
  /** Raw stored snapshots (including invalid ones) for the recovery screen. */
  exportRawSlot(slotId: SaveSlotId): Promise<SaveRawExport | null>;

  /**
   * Parse, checksum, migrate, and content-validate an import file without
   * writing anything. Import writes as a new slot only after the user picks
   * a target slot.
   */
  inspectImport(input: unknown): Promise<SaveImportInspection>;
  /** Write a validated/migrated snapshot as a new slot (replaces that slot). */
  importSnapshot(
    slotId: SaveSlotId,
    snapshot: SaveSnapshotV1,
  ): Promise<SaveWriteResult>;

  /** Device settings live in IndexedDB and never inside a save. */
  readDeviceSettings(): Promise<DeviceSettings>;
  writeDeviceSettings(settings: DeviceSettings): Promise<void>;

  /** Best-effort origin storage persistence request (#25). */
  requestPersistentStorage(): Promise<boolean>;
}

export interface Clock {
  /** Wall-clock instant for user-facing timestamps (never for gameplay logic). */
  now(): Date;
}

export interface IdGenerator {
  next(prefix: string): string;
}
