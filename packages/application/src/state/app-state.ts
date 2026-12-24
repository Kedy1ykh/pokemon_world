import {
  SAVE_SLOT_IDS,
  type MapPlayerPosition,
  type RuntimeMapObject,
  type RuntimeMapRecord,
  type SaveSlotId,
  type SaveSlotStatus,
  type SaveSnapshotV1,
} from '@pokeworld/core';
import type { SaveImportInspectionSuccess } from '../ports';
import {
  createDefaultDeviceSettings,
  type DeviceSettings,
} from '../device-settings';
import {
  emptyMessageLogRuntime,
  type DialogueRuntimeState,
  type HandoffStage,
  type MessageLogRuntimeState,
} from './dialogue';
import type { AppMessage, AppMessageCode } from './messages';

export const APP_PHASES = [
  'title',
  'starter-pending',
  'handoff',
  'overworld',
] as const;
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
  'overworld',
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

/**
 * The active map and player as the scene renders them. The map is the
 * compiled runtime record; movement rules and the scene both read the same
 * snapshot. This is transient runtime state and is never written to the save.
 */
export interface WorldRuntimeState {
  readonly mapId: string;
  readonly map: RuntimeMapRecord;
  readonly zoneId: string;
  readonly subAreaId: string;
  readonly anchorId: string;
  readonly player: MapPlayerPosition;
  /** True while a map transition is loading; movement is ignored. */
  readonly transitioning: boolean;
}

/** The interactable the player currently faces, for the HUD prompt. */
export interface WorldInteractionState {
  readonly objectId: string;
  readonly kind: RuntimeMapObject['kind'];
  readonly label: string;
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
  readonly world: WorldRuntimeState | null;
  readonly interaction: WorldInteractionState | null;
  readonly dialogue: DialogueRuntimeState | null;
  readonly messageLog: MessageLogRuntimeState;
  readonly deviceSettings: DeviceSettings;
  readonly handoffStage: HandoffStage;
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
    world: null,
    interaction: null,
    dialogue: null,
    messageLog: emptyMessageLogRuntime(),
    deviceSettings: createDefaultDeviceSettings(),
    handoffStage: 'ready',
  };
}
