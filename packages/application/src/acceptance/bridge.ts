import {
  touchSaveSnapshot,
  validateSaveSnapshot,
  type GameContent,
  type SaveSlotId,
  type SaveSnapshot,
  type ValidationIssue,
} from '@pokeworld/core';
import type { AppCommand } from '../commands/commands';
import type { AppController } from '../orchestration/controller';
import type {
  SaveReadResult,
  SaveWriteFailureReason,
  SaveWriteResult,
  Clock,
} from '../ports';
import type { AutosaveTrigger } from '../autosave';
import type { AppState } from '../state/app-state';
import {
  applyBootstrapLoadout,
  type BootstrapAccess,
  type BootstrapLoadoutFailureCode,
  type BootstrapLoadoutRequest,
} from './bootstrap';
import type { AcceptanceManifest } from './manifest';
import {
  exportSaveFile as exportSaveFileThroughService,
  importSaveFile as importSaveFileThroughService,
  type AcceptanceSaveExportFile,
  type AcceptanceSaveImportResult,
} from './save-transfer';
import type { AcceptanceSaveFaultController } from './save-port';
import type {
  DeterministicIdGenerator,
  SeededRandomSource,
} from './seeds';
import { assertUint32Seed } from './seeds';

export type AcceptancePhase = 'bootstrap' | 'completion';

/** The global name the browser acceptance pilot uses to reach the bridge. */
export const ACCEPTANCE_BRIDGE_GLOBAL = '__POKEWORLD_ACCEPTANCE_BRIDGE__';

export interface AcceptanceBootstrapFailure {
  readonly ok: false;
  readonly code:
    | BootstrapLoadoutFailureCode
    | 'no-active-save'
    | 'write-failed';
  readonly message: string;
  readonly issues?: readonly ValidationIssue[];
  readonly write?: SaveWriteResult;
}

export type AcceptanceBootstrapResult =
  | {
      readonly ok: true;
      readonly snapshot: SaveSnapshot;
      readonly write: SaveWriteResult;
    }
  | AcceptanceBootstrapFailure;

export interface AcceptanceBridge {
  readonly manifest: AcceptanceManifest;
  readonly phase: AcceptancePhase;
  readonly sessionSeed: number;
  /**
   * Reset the deterministic session streams. The seed is never written to a
   * save; only the rolled values are persisted.
   */
  seedSession(seed: number): void;
  /**
   * Enter the completion phase. The bootstrap loadout is refused from here
   * on. Without an explicit seed, the completion lane seed is installed.
   */
  beginCompletion(seed?: number): void;
  /**
   * Dispatch one production semantic command. Internal orchestration
   * commands (`internal.*`) are refused: the bridge exposes no state setters.
   */
  dispatch(command: AppCommand): void;
  /** A read-only deep copy of the current application state. */
  getState(): AppState;
  currentSnapshot(): SaveSnapshot | null;
  /** Apply the bootstrap loadout and commit it through the save service. */
  bootstrapLoadout(
    request?: BootstrapLoadoutRequest,
  ): Promise<AcceptanceBootstrapResult>;
  armSaveBarrier(label?: string): void;
  waitForSaveBarrier(): Promise<string>;
  releaseSaveBarrier(): void;
  setSaveWriteFailure(reason: SaveWriteFailureReason | null): void;
  /**
   * The browser pilot's read-only view of the real save service. It never
   * mutates storage and delegates every call to the production service.
   */
  readSlot(slotId: SaveSlotId): Promise<SaveReadResult>;
  /** Wait for the controller's pending debounced autosave to settle. */
  flushAutosave(): Promise<void>;
  /**
   * Commit one accepted autosave trigger through the production controller's
   * autosave path (used by the browser S13 checks).
   */
  commitAutosave(trigger: AutosaveTrigger): Promise<SaveWriteResult>;
  /**
   * S11/S16 hook: serialize a slot's production export (or raw recovery data)
   * so the browser pilot can carry one save file between gating browsers.
   */
  exportSaveFile(
    slotId: SaveSlotId,
    options?: { readonly raw?: boolean },
  ): Promise<AcceptanceSaveExportFile | null>;
  /**
   * S11 hook: validate, migrate, and import a save file into a target slot
   * through the production save service.
   */
  importSaveFile(
    slotId: SaveSlotId,
    text: string,
  ): Promise<AcceptanceSaveImportResult>;
}

export interface CreateAcceptanceBridgeOptions {
  readonly manifest: AcceptanceManifest;
  readonly controller: AppController;
  readonly savePort: AcceptanceSaveFaultController;
  readonly game: GameContent;
  readonly access: BootstrapAccess;
  readonly random: SeededRandomSource;
  readonly ids: DeterministicIdGenerator;
  readonly clock: Clock;
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/**
 * The acceptance bridge: only semantic commands, deterministic session seeds,
 * the bootstrap loadout, and the fault-injecting save port controls. It uses
 * the production controller, save service, validation, and content facts; it
 * never writes IndexedDB directly.
 */
export function createAcceptanceBridge(
  options: CreateAcceptanceBridgeOptions,
): AcceptanceBridge {
  const {
    manifest,
    controller,
    savePort,
    game,
    access,
    random,
    ids,
    clock,
  } = options;
  let phase: AcceptancePhase = 'bootstrap';

  function seedSession(seed: number): void {
    assertUint32Seed(seed);
    random.setSeed(seed);
    ids.setSeed(seed);
  }

  // A fresh bridge starts from the manifest's bootstrap lane, so a run that
  // forgets to seed again is still deterministic and manifest-derived.
  seedSession(manifest.seeds.bootstrap);

  function dispatch(command: AppCommand): void {
    if (command.type.startsWith('internal.')) {
      throw new Error(
        `The acceptance bridge refuses the internal command "${command.type}".`,
      );
    }
    controller.dispatch(command);
  }

  async function bootstrapLoadout(
    request: BootstrapLoadoutRequest = {},
  ): Promise<AcceptanceBootstrapResult> {
    if (phase === 'completion') {
      return {
        ok: false,
        code: 'completion-phase',
        message:
          'The bootstrap loadout is unavailable during the completion phase.',
      };
    }
    const state = controller.store.getState();
    if (state.save === null || state.activeSlotId === null) {
      return {
        ok: false,
        code: 'no-active-save',
        message: 'There is no active journey to bootstrap.',
      };
    }
    const applied = applyBootstrapLoadout(
      state.save,
      request,
      game,
      access,
      { phase },
    );
    if (!applied.ok) return applied;
    const prepared = touchSaveSnapshot(
      applied.snapshot,
      clock.now().toISOString(),
    );
    const issues = validateSaveSnapshot(prepared, game.save);
    if (issues.length > 0) {
      return {
        ok: false,
        code: 'save-invalid',
        message: 'The bootstrap checkpoint is not a valid save.',
        issues,
      };
    }
    const write = await savePort.service.writeSnapshot(
      state.activeSlotId,
      prepared,
    );
    if (!write.ok) {
      return {
        ok: false,
        code: 'write-failed',
        message: write.message,
        ...(write.issues === undefined ? {} : { issues: write.issues }),
        write,
      };
    }
    controller.applySnapshot(prepared);
    return { ok: true, snapshot: prepared, write };
  }

  return {
    manifest,
    get phase() {
      return phase;
    },
    get sessionSeed() {
      return random.currentSeed();
    },
    seedSession,
    beginCompletion: (seed) => {
      if (phase === 'completion') {
        throw new Error('The acceptance bridge is already in completion.');
      }
      phase = 'completion';
      seedSession(seed ?? manifest.seeds.completion);
    },
    dispatch,
    getState: () => clone(controller.store.getState()),
    currentSnapshot: () => {
      const snapshot = controller.currentSnapshot();
      return snapshot === null ? null : clone(snapshot);
    },
    bootstrapLoadout,
    armSaveBarrier: (label) => savePort.armBarrier(label),
    waitForSaveBarrier: () => savePort.waitForBarrier(),
    releaseSaveBarrier: () => savePort.releaseBarrier(),
    setSaveWriteFailure: (reason) => savePort.setWriteFailure(reason),
    readSlot: (slotId) => savePort.service.readSlot(slotId),
    flushAutosave: () => controller.flushAutosave(),
    commitAutosave: (trigger) => controller.commitAutosave(trigger),
    exportSaveFile: (slotId, options) =>
      exportSaveFileThroughService(savePort.service, slotId, options),
    importSaveFile: (slotId, text) =>
      importSaveFileThroughService(savePort.service, slotId, text),
  };
}
