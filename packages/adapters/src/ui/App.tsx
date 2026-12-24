import { useSyncExternalStore, type ReactElement } from 'react';
import type {
  AppCommand,
  AppState,
  StarterCatalog,
  Store,
  WorldCatalog,
} from '@pokeworld/application';
import { HandoffScreen } from './handoff';
import { DialogueBox } from './dialogue';
import { MessageLogOverlay } from './message-log';
import { NameEntryScreen } from './name-entry';
import {
  ConfirmDeleteScreen,
  ConfirmOverwriteScreen,
  ImportScreen,
  RecoveryScreen,
} from './overlays';
import { StatusMessages } from './parts';
import { SaveListScreen } from './save-list';
import { StarterSelectScreen } from './starter-select';
import { TitleScreen } from './title';
import { OverworldView } from './world-view';

export interface AppProps {
  /** The application store; overlays subscribe and dispatch semantic commands. */
  readonly store: Store<AppState>;
  readonly dispatch: (command: AppCommand) => void;
  readonly catalog: StarterCatalog;
  readonly world?: WorldCatalog;
}

type BaseScreen = 'title' | 'save-list' | 'starter-select' | 'handoff' | 'overworld';
type OverlayScreen =
  | 'name-entry'
  | 'confirm-overwrite'
  | 'confirm-delete'
  | 'import'
  | 'recovery';

function overlayFor(screen: AppState['screen']): OverlayScreen | null {
  switch (screen) {
    case 'name-entry':
    case 'confirm-overwrite':
    case 'confirm-delete':
    case 'import':
    case 'recovery':
      return screen;
    default:
      return null;
  }
}

function baseFor(screen: AppState['screen']): BaseScreen {
  switch (screen) {
    case 'title':
      return 'title';
    case 'starter-select':
      return 'starter-select';
    case 'handoff':
      return 'handoff';
    case 'overworld':
      return 'overworld';
    default:
      return 'save-list';
  }
}

/**
 * Root DOM overlay tree for the title, save list, and new-game flow. The
 * underlying save list stays mounted under a dialog so closing it can restore
 * focus to the button that opened it; the base is hidden from assistive tech
 * while the dialog is active. The Phaser canvas (later tickets) sits behind
 * this tree.
 */
export function App({
  store,
  dispatch,
  catalog,
  world,
}: AppProps): ReactElement {
  const state = useSyncExternalStore(
    store.subscribe,
    store.getState,
    store.getState,
  );
  const overlay = overlayFor(state.screen);
  const base = baseFor(state.screen);
  const modalSurface =
    overlay !== null || state.dialogue !== null || state.messageLog.open;
  return (
    <main
      className={`pw-app pw-app--${base}`}
      data-screen={state.screen}
      data-phase={state.phase}
    >
      <div
        className="pw-base"
        aria-hidden={modalSurface ? true : undefined}
      >
        {base === 'title' && (
          <TitleScreen
            state={state}
            dispatch={dispatch}
            active={overlay === null}
          />
        )}
        {base === 'save-list' && (
          <SaveListScreen
            state={state}
            dispatch={dispatch}
            catalog={catalog}
            active={overlay === null}
          />
        )}
        {base === 'starter-select' && (
          <StarterSelectScreen
            state={state}
            dispatch={dispatch}
            catalog={catalog}
          />
        )}
        {base === 'handoff' && (
          <HandoffScreen
            state={state}
            dispatch={dispatch}
            catalog={catalog}
          />
        )}
        {base === 'overworld' && world !== undefined && (
          <OverworldView state={state} dispatch={dispatch} world={world} />
        )}
      </div>
      <DialogueBox state={state} dispatch={dispatch} />
      {overlay === 'name-entry' && (
        <NameEntryScreen state={state} dispatch={dispatch} />
      )}
      {overlay === 'confirm-overwrite' && (
        <ConfirmOverwriteScreen
          state={state}
          dispatch={dispatch}
          catalog={catalog}
        />
      )}
      {overlay === 'confirm-delete' && (
        <ConfirmDeleteScreen
          state={state}
          dispatch={dispatch}
          catalog={catalog}
        />
      )}
      {overlay === 'import' && (
        <ImportScreen
          state={state}
          dispatch={dispatch}
          catalog={catalog}
        />
      )}
      {overlay === 'recovery' && (
        <RecoveryScreen state={state} dispatch={dispatch} />
      )}
      <MessageLogOverlay state={state} dispatch={dispatch} />
      <StatusMessages state={state} />
    </main>
  );
}
