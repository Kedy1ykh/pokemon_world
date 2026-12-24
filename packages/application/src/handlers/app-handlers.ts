import {
  validatePlayerName,
  validateStarterNickname,
  type DisplayNameIssue,
  type SaveSlotId,
  type SaveSlotStatus,
} from '@pokeworld/core';
import type { AppCommand, AppEffect } from '../commands/commands';
import type { SaveWriteFailureReason } from '../ports';
import {
  appMessage,
  type AppMessageCode,
} from '../state/messages';
import type {
  AppScreen,
  AppState,
  PendingWrite,
} from '../state/app-state';

export interface CommandOutcome {
  readonly state: AppState;
  readonly effects: readonly AppEffect[];
}

const IDLE = (state: AppState): CommandOutcome => ({ state, effects: [] });

function slotStatus(state: AppState, slotId: SaveSlotId): SaveSlotStatus {
  const found = state.slots.find((status) => status.slotId === slotId);
  if (found !== undefined) return found;
  return {
    slotId,
    state: 'empty',
    summary: null,
    starterPending: false,
    recoveryCount: 0,
  };
}

function firstEmptySlot(state: AppState): SaveSlotId | null {
  return (
    state.slots.find((status) => status.state === 'empty')?.slotId ?? null
  );
}

function nameMessage(reason: DisplayNameIssue): AppMessageCode {
  switch (reason) {
    case 'empty':
      return 'error.name-empty';
    case 'too-long':
      return 'error.name-too-long';
    case 'invalid-character':
      return 'error.name-invalid-character';
  }
}

function saveFailureMessage(reason: SaveWriteFailureReason): AppMessageCode {
  switch (reason) {
    case 'quota':
      return 'error.save-failed-quota';
    case 'unavailable':
      return 'error.save-failed-unavailable';
    case 'aborted':
      return 'error.save-failed-aborted';
    case 'invalid':
      return 'error.save-failed-invalid';
    case 'unknown':
      return 'error.save-failed-unknown';
  }
}

const STARTER_SCREEN: AppScreen = 'starter-select';

/**
 * Pure command handler for the title, save-list, and new-game flow. It never
 * touches storage, content, randomness, or the clock; anything with side
 * effects is returned as data in `effects`.
 */
export function handleAppCommand(
  state: AppState,
  command: AppCommand,
): CommandOutcome {
  switch (command.type) {
    case 'title.open': {
      if (state.busy) return IDLE(state);
      return {
        state: {
          ...state,
          phase: 'title',
          screen: 'title',
          save: null,
          activeSlotId: null,
          pendingSlotId: null,
          pendingWrite: null,
          importState: null,
          busy: false,
          saveStatus: 'idle',
          error: null,
          notice: null,
        },
        effects: [{ type: 'save.listSlots' }],
      };
    }
    case 'title.openSaveList': {
      if (state.busy) return IDLE(state);
      return {
        state: { ...state, screen: 'save-list', error: null, notice: null },
        effects: [{ type: 'save.listSlots' }],
      };
    }
    case 'newGame.request': {
      if (state.busy || !state.slotsLoaded) return IDLE(state);
      const status = slotStatus(state, command.slotId);
      const needsConfirmation = status.state !== 'empty';
      return {
        state: {
          ...state,
          screen: needsConfirmation ? 'confirm-overwrite' : 'name-entry',
          pendingSlotId: command.slotId,
          pendingWrite: null,
          error: null,
          notice: null,
        },
        effects: [],
      };
    }
    case 'newGame.confirmOverwrite': {
      if (
        state.busy ||
        state.screen !== 'confirm-overwrite' ||
        state.pendingSlotId === null
      ) {
        return IDLE(state);
      }
      return {
        state: {
          ...state,
          screen: 'name-entry',
          error: null,
          notice: null,
        },
        effects: [],
      };
    }
    case 'newGame.submitName': {
      if (
        state.busy ||
        state.pendingWrite !== null ||
        state.screen !== 'name-entry' ||
        state.pendingSlotId === null
      ) {
        return IDLE(state);
      }
      const validation = validatePlayerName(command.name);
      if (!validation.ok) {
        return {
          state: {
            ...state,
            error: appMessage(nameMessage(validation.reason)),
            notice: null,
          },
          effects: [],
        };
      }
      return {
        state: {
          ...state,
          busy: true,
          saveStatus: 'saving',
          error: null,
          notice: null,
        },
        effects: [
          {
            type: 'save.createStarterPending',
            slotId: state.pendingSlotId,
            playerName: validation.value,
          },
        ],
      };
    }
    case 'newGame.cancel': {
      if (
        state.busy ||
        (state.screen !== 'name-entry' &&
          state.screen !== 'confirm-overwrite')
      ) {
        return IDLE(state);
      }
      return {
        state: {
          ...state,
          screen: 'save-list',
          pendingSlotId: null,
          pendingWrite: null,
          saveStatus: 'idle',
          error: null,
          notice: null,
        },
        effects: [],
      };
    }
    case 'save.retryPending': {
      if (state.busy || state.pendingWrite === null) return IDLE(state);
      return {
        state: {
          ...state,
          busy: true,
          saveStatus: 'saving',
          error: null,
          notice: null,
        },
        effects: [
          { type: 'save.writePending', pending: state.pendingWrite },
        ],
      };
    }
    case 'save.now': {
      if (
        state.busy ||
        (state.pendingWrite !== null &&
          state.pendingWrite.purpose !== 'save') ||
        state.phase !== 'handoff' ||
        state.save === null ||
        state.activeSlotId === null
      ) {
        return IDLE(state);
      }
      return {
        state: {
          ...state,
          busy: true,
          saveStatus: 'saving',
          error: null,
          notice: null,
        },
        effects: [{ type: 'save.writeCurrent' }],
      };
    }
    case 'starter.confirm': {
      if (
        state.busy ||
        state.pendingWrite !== null ||
        state.phase !== 'starter-pending' ||
        state.screen !== STARTER_SCREEN ||
        state.save === null ||
        state.save.chosenStarter !== null ||
        state.activeSlotId === null
      ) {
        return IDLE(state);
      }
      const candidate = state.save.starterRoll.candidates.find(
        (entry) => entry.speciesId === command.speciesId,
      );
      if (candidate === undefined) {
        return {
          state: {
            ...state,
            error: appMessage('error.unknown-starter'),
            notice: null,
          },
          effects: [],
        };
      }
      const nickname = validateStarterNickname(command.nickname);
      if (!nickname.ok) {
        return {
          state: {
            ...state,
            error: appMessage('error.nickname-invalid'),
            notice: null,
          },
          effects: [],
        };
      }
      return {
        state: {
          ...state,
          busy: true,
          saveStatus: 'saving',
          error: null,
          notice: null,
        },
        effects: [
          {
            type: 'save.commitStarter',
            slotId: state.activeSlotId,
            speciesId: command.speciesId,
            nickname: nickname.value,
          },
        ],
      };
    }
    case 'starter.back': {
      if (state.busy || state.screen !== STARTER_SCREEN) return IDLE(state);
      return {
        state: {
          ...state,
          phase: 'title',
          screen: 'save-list',
          save: null,
          activeSlotId: null,
          pendingSlotId: null,
          pendingWrite: null,
          saveStatus: 'idle',
          error: null,
          notice: null,
        },
        effects: [{ type: 'save.listSlots' }],
      };
    }
    case 'slot.continue': {
      if (state.busy) return IDLE(state);
      if (slotStatus(state, command.slotId).state === 'empty') {
        return IDLE(state);
      }
      return {
        state: {
          ...state,
          busy: true,
          pendingSlotId: command.slotId,
          error: null,
          notice: null,
        },
        effects: [{ type: 'save.readSlot', slotId: command.slotId }],
      };
    }
    case 'slot.deleteRequest': {
      if (state.busy) return IDLE(state);
      if (slotStatus(state, command.slotId).state === 'empty') {
        return IDLE(state);
      }
      return {
        state: {
          ...state,
          screen: 'confirm-delete',
          pendingSlotId: command.slotId,
          error: null,
          notice: null,
        },
        effects: [],
      };
    }
    case 'slot.deleteConfirm': {
      if (
        state.busy ||
        state.screen !== 'confirm-delete' ||
        state.pendingSlotId === null
      ) {
        return IDLE(state);
      }
      return {
        state: { ...state, busy: true, error: null, notice: null },
        effects: [
          { type: 'save.deleteSlot', slotId: state.pendingSlotId },
        ],
      };
    }
    case 'slot.cancelDialog': {
      if (
        state.busy ||
        (state.screen !== 'confirm-delete' &&
          state.screen !== 'confirm-overwrite')
      ) {
        return IDLE(state);
      }
      return {
        state: {
          ...state,
          screen: 'save-list',
          pendingSlotId: null,
          error: null,
          notice: null,
        },
        effects: [],
      };
    }
    case 'slot.exportRequest':
    case 'slot.exportRawRequest': {
      if (state.busy) return IDLE(state);
      if (slotStatus(state, command.slotId).state === 'empty') {
        return IDLE(state);
      }
      return {
        state: {
          ...state,
          busy: true,
          error: null,
          notice: null,
        },
        effects: [
          {
            type: 'save.exportSlot',
            slotId: command.slotId,
            raw: command.type === 'slot.exportRawRequest',
          },
        ],
      };
    }
    case 'import.inspect': {
      if (state.busy) return IDLE(state);
      return {
        state: { ...state, busy: true, error: null, notice: null },
        effects: [{ type: 'save.inspectImport', input: command.input }],
      };
    }
    case 'import.chooseTarget': {
      if (
        state.busy ||
        state.importState === null ||
        !state.importState.needsReplacement
      ) {
        return IDLE(state);
      }
      return {
        state: {
          ...state,
          importState: {
            ...state.importState,
            targetSlotId: command.slotId,
          },
          error: null,
        },
        effects: [],
      };
    }
    case 'import.confirm': {
      if (
        state.busy ||
        state.importState === null ||
        state.importState.targetSlotId === null
      ) {
        return IDLE(state);
      }
      return {
        state: { ...state, busy: true, error: null, notice: null },
        effects: [
          {
            type: 'save.importSnapshot',
            slotId: state.importState.targetSlotId,
            snapshot: state.importState.inspection.snapshot,
          },
        ],
      };
    }
    case 'import.cancel': {
      if (state.busy) return IDLE(state);
      return {
        state: {
          ...state,
          screen: 'save-list',
          importState: null,
          error: null,
          notice: null,
        },
        effects: [],
      };
    }
    case 'recovery.back': {
      if (state.busy || state.screen !== 'recovery') return IDLE(state);
      return {
        state: {
          ...state,
          screen: 'save-list',
          pendingSlotId: null,
          error: null,
          notice: null,
        },
        effects: [],
      };
    }
    case 'ui.clearMessages': {
      if (state.busy) return IDLE(state);
      return {
        state: { ...state, error: null, notice: null },
        effects: [],
      };
    }
    case 'internal.gameplaySnapshot': {
      if (state.save === null || state.activeSlotId === null) {
        return IDLE(state);
      }
      const pendingWrite =
        state.pendingWrite !== null && state.pendingWrite.purpose === 'save'
          ? { ...state.pendingWrite, snapshot: command.snapshot }
          : state.pendingWrite;
      return {
        state: {
          ...state,
          save: command.snapshot,
          pendingWrite,
        },
        effects: [],
      };
    }
    case 'internal.slotsLoaded': {
      return {
        state: {
          ...state,
          slots: command.slots,
          slotsLoaded: true,
        },
        effects: [],
      };
    }
    case 'internal.slotsLoadFailed': {
      return {
        state: {
          ...state,
          slotsLoaded: true,
          busy: false,
          error: appMessage('error.storage-unavailable'),
          notice: null,
        },
        effects: [],
      };
    }
    case 'internal.saveStarted': {
      if (state.save === null || state.activeSlotId === null) {
        return IDLE(state);
      }
      return {
        state: {
          ...state,
          saveStatus: 'saving',
          error: null,
          notice: null,
        },
        effects: [],
      };
    }
    case 'internal.slotLoaded': {
      const { result } = command;
      if (result.outcome === 'loaded' || result.outcome === 'recovered') {
        if (result.snapshot === undefined) {
          return {
            state: {
              ...state,
              busy: false,
              saveStatus: 'idle',
              error: appMessage('error.load-failed'),
              notice: null,
            },
            effects: [],
          };
        }
        const starterPending = result.snapshot.chosenStarter === null;
        return {
          state: {
            ...state,
            busy: false,
            save: result.snapshot,
            activeSlotId: command.slotId,
            phase: starterPending ? 'starter-pending' : 'handoff',
            screen: starterPending ? 'starter-select' : 'handoff',
            pendingSlotId: command.slotId,
            pendingWrite: null,
            importState: null,
            saveStatus: 'idle',
            error: null,
            notice:
              result.outcome === 'recovered'
                ? appMessage('notice.recovered')
                : null,
          },
          effects: [],
        };
      }
      if (result.outcome === 'unrecoverable') {
        return {
          state: {
            ...state,
            busy: false,
            save: null,
            activeSlotId: null,
            phase: 'title',
            screen: 'recovery',
            pendingSlotId: command.slotId,
            pendingWrite: null,
            importState: null,
            saveStatus: 'idle',
            error: null,
            notice: null,
          },
          effects: [],
        };
      }
      return {
        state: {
          ...state,
          busy: false,
          save: null,
          activeSlotId: null,
          phase: 'title',
          screen: 'save-list',
          pendingSlotId: null,
          error: null,
          notice: null,
        },
        effects: [{ type: 'save.listSlots' }],
      };
    }
    case 'internal.slotLoadFailed': {
      return {
        state: {
          ...state,
          busy: false,
          saveStatus: 'idle',
          error: appMessage('error.load-failed'),
          notice: null,
        },
        effects: [],
      };
    }
    case 'internal.writeSucceeded': {
      const base: AppState = {
        ...state,
        busy: false,
        saveStatus: 'saved',
        error: null,
        notice: null,
        pendingWrite: null,
      };
      switch (command.purpose) {
        case 'create':
          return {
            state: {
              ...base,
              save: command.snapshot,
              activeSlotId: command.slotId,
              phase: 'starter-pending',
              screen: 'starter-select',
              pendingSlotId: null,
              importState: null,
            },
            effects: [],
          };
        case 'commit':
          return {
            state: {
              ...base,
              save: command.snapshot,
              activeSlotId: command.slotId,
              phase: 'handoff',
              screen: 'handoff',
              pendingSlotId: null,
            },
            effects: [],
          };
        case 'import':
          return {
            state: {
              ...base,
              save: null,
              activeSlotId: null,
              phase: 'title',
              screen: 'save-list',
              importState: null,
              pendingSlotId: null,
              notice: appMessage('notice.imported'),
            },
            effects: [],
          };
        case 'save':
          return {
            state: {
              ...base,
              save: command.snapshot,
              activeSlotId: command.slotId,
              notice: appMessage('notice.saved'),
            },
            effects: [],
          };
      }
    }
    case 'internal.writeFailed': {
      const failure = appMessage(saveFailureMessage(command.reason));
      const pendingWrite: PendingWrite | null =
        command.snapshot === null
          ? null
          : {
              slotId: command.slotId,
              snapshot: command.snapshot,
              replace:
                command.purpose === 'create' ||
                command.purpose === 'import',
              purpose: command.purpose,
            };
      const base: AppState = {
        ...state,
        busy: false,
        saveStatus: 'failed',
        error: failure,
        notice: null,
        pendingWrite,
      };
      if (command.snapshot === null) {
        switch (command.purpose) {
          case 'create':
            return {
              state: {
                ...base,
                phase: 'title',
                screen: 'name-entry',
                pendingSlotId: command.slotId,
                save: null,
                activeSlotId: null,
              },
              effects: [],
            };
          case 'commit':
            return {
              state: {
                ...base,
                phase: 'starter-pending',
                screen: 'starter-select',
              },
              effects: [],
            };
          case 'import':
            return { state: { ...base, screen: 'import' }, effects: [] };
          case 'save':
            return IDLE(base);
        }
      }
      switch (command.purpose) {
        case 'create':
          return {
            state: {
              ...base,
              phase: 'title',
              screen: 'name-entry',
              pendingSlotId: command.slotId,
              save: null,
              activeSlotId: null,
            },
            effects: [],
          };
        case 'commit':
          return {
            state: {
              ...base,
              phase: 'handoff',
              screen: 'handoff',
              save: command.snapshot,
              activeSlotId: command.slotId,
              pendingSlotId: null,
            },
            effects: [],
          };
        case 'import':
          return {
            state: {
              ...base,
              phase: 'title',
              screen: 'import',
              save: null,
              activeSlotId: null,
            },
            effects: [],
          };
        case 'save':
          // Keep the in-memory journey as-is; the failed snapshot is only the
          // retry candidate. Nothing was confirmed as saved.
          return { state: base, effects: [] };
      }
    }
    case 'internal.importInspected': {
      if (!command.inspection.ok) {
        return {
          state: {
            ...state,
            busy: false,
            screen: 'save-list',
            importState: null,
            error: appMessage('error.import-invalid'),
            notice: null,
          },
          effects: [],
        };
      }
      const freeSlot = firstEmptySlot(state);
      return {
        state: {
          ...state,
          busy: false,
          screen: 'import',
          importState: {
            inspection: command.inspection,
            targetSlotId: freeSlot,
            needsReplacement: freeSlot === null,
          },
          error: null,
          notice: null,
        },
        effects: [],
      };
    }
    case 'internal.deleted': {
      const cleared =
        state.activeSlotId === command.slotId
          ? {
              save: null,
              activeSlotId: null,
              phase: 'title' as const,
              saveStatus: 'idle' as const,
            }
          : {};
      return {
        state: {
          ...state,
          ...cleared,
          busy: false,
          screen: 'save-list',
          pendingSlotId: null,
          pendingWrite: null,
          importState: null,
          error: null,
          notice: appMessage('notice.deleted'),
        },
        effects: [],
      };
    }
    case 'internal.deleteFailed': {
      return {
        state: {
          ...state,
          busy: false,
          error: appMessage('error.delete-failed'),
          notice: null,
        },
        effects: [],
      };
    }
    case 'internal.exportSucceeded': {
      return {
        state: {
          ...state,
          busy: false,
          error: null,
          notice: appMessage('notice.exported'),
        },
        effects: [],
      };
    }
    case 'internal.exportFailed': {
      return {
        state: {
          ...state,
          busy: false,
          error: appMessage('error.export-failed'),
          notice: null,
        },
        effects: [],
      };
    }
    case 'internal.importFailed': {
      return {
        state: {
          ...state,
          busy: false,
          error: appMessage('error.import-failed'),
          notice: null,
        },
        effects: [],
      };
    }
  }
}
