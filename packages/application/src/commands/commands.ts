import type {
  LocationState,
  MapDirection,
  MapPlayerPosition,
  MapTransitionTarget,
  RuntimeMapRecord,
  SaveSlotId,
  SaveSlotStatus,
  SaveSnapshotV1,
} from '@pokeworld/core';
import type { AutosaveTrigger } from '../autosave';
import type {
  SaveImportInspection,
  SaveReadResult,
  SaveWriteFailureReason,
} from '../ports';
import type { PendingWrite, WritePurpose } from '../state/app-state';

/**
 * Semantic commands. User commands come from overlays; internal result
 * commands are dispatched by the orchestration after a port operation
 * settles. Every state transition goes through a pure handler.
 */
export type AppCommand =
  | { readonly type: 'title.open' }
  | { readonly type: 'title.openSaveList' }
  | { readonly type: 'newGame.request'; readonly slotId: SaveSlotId }
  | { readonly type: 'newGame.confirmOverwrite' }
  | { readonly type: 'newGame.submitName'; readonly name: string }
  | { readonly type: 'newGame.cancel' }
  | { readonly type: 'save.retryPending' }
  | { readonly type: 'save.now' }
  | {
      readonly type: 'starter.confirm';
      readonly speciesId: string;
      readonly nickname: string;
    }
  | { readonly type: 'starter.back' }
  | { readonly type: 'slot.continue'; readonly slotId: SaveSlotId }
  | { readonly type: 'slot.deleteRequest'; readonly slotId: SaveSlotId }
  | { readonly type: 'slot.deleteConfirm' }
  | { readonly type: 'slot.cancelDialog' }
  | { readonly type: 'slot.exportRequest'; readonly slotId: SaveSlotId }
  | { readonly type: 'slot.exportRawRequest'; readonly slotId: SaveSlotId }
  | { readonly type: 'import.inspect'; readonly input: unknown }
  | { readonly type: 'import.chooseTarget'; readonly slotId: SaveSlotId }
  | { readonly type: 'import.confirm' }
  | { readonly type: 'import.cancel' }
  | { readonly type: 'recovery.back' }
  | { readonly type: 'ui.clearMessages' }
  | { readonly type: 'world.enter' }
  | { readonly type: 'world.step'; readonly direction: MapDirection }
  | { readonly type: 'world.interact' }
  | { readonly type: 'world.clearInteraction' }
  | {
      /**
       * Gameplay orchestration replaces the in-memory journey snapshot. It is
       * internal: no UI dispatches it and it never writes a save by itself.
       */
      readonly type: 'internal.gameplaySnapshot';
      readonly snapshot: SaveSnapshotV1;
    }
  | {
      readonly type: 'internal.slotsLoaded';
      readonly slots: readonly SaveSlotStatus[];
    }
  | { readonly type: 'internal.slotsLoadFailed' }
  | { readonly type: 'internal.saveStarted' }
  | {
      readonly type: 'internal.slotLoaded';
      readonly slotId: SaveSlotId;
      readonly result: SaveReadResult;
    }
  | { readonly type: 'internal.slotLoadFailed' }
  | {
      readonly type: 'internal.writeSucceeded';
      readonly slotId: SaveSlotId;
      readonly snapshot: SaveSnapshotV1;
      readonly purpose: WritePurpose;
      readonly snapshotId: string;
    }
  | {
      readonly type: 'internal.writeFailed';
      readonly slotId: SaveSlotId;
      readonly snapshot: SaveSnapshotV1 | null;
      readonly purpose: WritePurpose;
      readonly reason: SaveWriteFailureReason;
    }
  | {
      readonly type: 'internal.importInspected';
      readonly inspection: SaveImportInspection;
    }
  | { readonly type: 'internal.deleted'; readonly slotId: SaveSlotId }
  | { readonly type: 'internal.deleteFailed' }
  | { readonly type: 'internal.exportSucceeded'; readonly raw: boolean }
  | { readonly type: 'internal.exportFailed' }
  | { readonly type: 'internal.importFailed' }
  | {
      readonly type: 'internal.worldResolved';
      readonly mapId: string;
      readonly map: RuntimeMapRecord;
      readonly player: MapPlayerPosition;
      readonly location: LocationState;
      /** `save` commits the handoff entry write; `autosave` is a transition; `none` is a reload. */
      readonly persist: 'save' | 'autosave' | 'none';
    }
  | { readonly type: 'internal.worldResolveFailed' };

/** Data-only side effects; the orchestration interprets them against ports. */
export type AppEffect =
  | { readonly type: 'save.listSlots' }
  | { readonly type: 'save.readSlot'; readonly slotId: SaveSlotId }
  | {
      readonly type: 'save.createStarterPending';
      readonly slotId: SaveSlotId;
      readonly playerName: string;
    }
  | {
      readonly type: 'save.commitStarter';
      readonly slotId: SaveSlotId;
      readonly speciesId: string;
      readonly nickname: string | null;
    }
  | { readonly type: 'save.writePending'; readonly pending: PendingWrite }
  | { readonly type: 'save.writeCurrent' }
  | { readonly type: 'save.deleteSlot'; readonly slotId: SaveSlotId }
  | {
      readonly type: 'save.exportSlot';
      readonly slotId: SaveSlotId;
      readonly raw: boolean;
    }
  | { readonly type: 'save.inspectImport'; readonly input: unknown }
  | {
      readonly type: 'save.importSnapshot';
      readonly slotId: SaveSlotId;
      readonly snapshot: SaveSnapshotV1;
    }
  | { readonly type: 'world.resolveStart' }
  | { readonly type: 'world.loadLocation'; readonly location: LocationState }
  | { readonly type: 'world.transition'; readonly target: MapTransitionTarget }
  | { readonly type: 'save.autosave'; readonly trigger: AutosaveTrigger };
