import {
  SAVE_SLOT_IDS,
  type SaveSlotId,
  type SaveSlotStatus,
  type SaveSnapshotV1,
} from '@pokeworld/core';
import type { SaveImportInspectionSuccess } from '../ports';
import type { AppMessage, AppMessageCode } from './messages';

export const APP_PHASES = ['title', 'starter-pending', 'handoff'] as const;
export type AppPhase = (typeof APP_PHASES)[number];

export const APP_SCREENS = [
  'title',
  'save-list',
  'name-entry',
  'starter-select',
  'handoff',
  'recovery',
  'import',
  'confirm-overwrite',
  'confirm-delete',
] as const;
export type AppScreen = (typeof APP_SCREENS)[number];

export type SaveStatus = 'idle' | 'saving' | 'saved' | 'failed';

export type WritePurpose = 'create' | 'commit' | 'import' | 'save';

/**
 * A write the user has already committed to but the storage layer refused.
 * The exact snapshot is kept so a retry never rerolls the starter or re-rolls
 * the rival; the old good snapshot on disk stays untouched until it succeeds.
 */
export interface PendingWrite {
  readonly slotId: SaveSlotId;
  readonly snapshot: SaveSnapshotV1;
  readonly replace: boolean;
  readonly purpose: WritePurpose;
}

export interface ImportState {
  readonly inspection: SaveImportInspectionSuccess;
  /** Empty when no free slot exists and the player must pick a replacement. */
  readonly targetSlotId: SaveSlotId | null;
  readonly needsReplacement: boolean;
}

export type { AppMessage, AppMessageCode };

/**
 * The one serializable application state tree. It holds the loaded snapshot,
 * routing, transient progress, and message codes only; content, services and
 * the starter catalog stay outside it.
 */
export interface AppState {
  readonly slotsLoaded: boolean;
  readonly slots: readonly SaveSlotStatus[];
  readonly activeSlotId: SaveSlotId | null;
  readonly save: SaveSnapshotV1 | null;
  readonly phase: AppPhase;
  readonly screen: AppScreen;
  readonly pendingSlotId: SaveSlotId | null;
  readonly pendingWrite: PendingWrite | null;
  readonly importState: ImportState | null;
  readonly busy: boolean;
  readonly saveStatus: SaveStatus;
  readonly error: AppMessage | null;
  readonly notice: AppMessage | null;
}

export function emptySlotStatuses(): readonly SaveSlotStatus[] {
  return SAVE_SLOT_IDS.map((slotId) => ({
    slotId,
    state: 'empty' as const,
    summary: null,
    starterPending: false,
    recoveryCount: 0,
  }));
}

export function createInitialAppState(): AppState {
  return {
    slotsLoaded: false,
    slots: emptySlotStatuses(),
    activeSlotId: null,
    save: null,
    phase: 'title',
    screen: 'title',
    pendingSlotId: null,
    pendingWrite: null,
    importState: null,
    busy: false,
    saveStatus: 'idle',
    error: null,
    notice: null,
  };
}
