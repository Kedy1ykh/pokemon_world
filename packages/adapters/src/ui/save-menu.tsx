import { useRef, type ReactElement } from 'react';
import {
  selectSaveAvailability,
  selectSaveScreen,
} from '@pokeworld/application';
import { MenuFrame } from './menu-frame';
import { formatSavedAt, slotNumber } from './format';
import { UI_STRINGS, menuReasonText } from './strings';
import type { MenuScreenProps } from './types';

export function SaveScreen({
  state,
  dispatch,
}: MenuScreenProps): ReactElement {
  const strings = UI_STRINGS.menus.save;
  const view = selectSaveScreen(state);
  const exitRef = useRef<HTMLButtonElement>(null);
  const pendingRetry =
    state.pendingWrite !== null && state.pendingWrite.purpose === 'save';
  return (
    <MenuFrame
      screen="save-menu"
      heading={strings.heading}
      dispatch={dispatch}
      initialFocus={() =>
        state.menuReturnFocus === 'exit-to-title' ? exitRef.current : null
      }
    >
      <p className="pw-hint">
        {state.activeSlotId === null
          ? strings.noSave
          : strings.slot(slotNumber(state.activeSlotId))}
      </p>
      {state.save !== null && (
        <p className="pw-hint">
          {UI_STRINGS.saveList.lastSaved}: {formatSavedAt(state.save.lastSavedAt)}
        </p>
      )}
      {(state.busy || state.saveStatus === 'saving') && (
        <p role="status">{strings.statusSaving}</p>
      )}
      {state.saveStatus === 'saved' && (
        <p role="status">{strings.statusSaved}</p>
      )}
      {state.saveStatus === 'failed' && (
        <p role="alert">{strings.statusFailed}</p>
      )}
      {pendingRetry && (
        <p className="pw-warning" role="status">
          {strings.notSaved}
        </p>
      )}
      <div className="pw-dialog-actions">
        <button
          type="button"
          className="pw-primary"
          disabled={!view.available}
          aria-describedby={view.available ? undefined : 'pw-save-now-reason'}
          onClick={() => dispatch({ type: 'save.now' })}
        >
          {strings.saveNow}
        </button>
        {!view.available && view.reason !== null && (
          <p id="pw-save-now-reason" className="pw-hint">
            {menuReasonText(view.reason)}
          </p>
        )}
        {view.canRetry && (
          <button
            type="button"
            onClick={() => dispatch({ type: 'save.retryPending' })}
          >
            {strings.retry}
          </button>
        )}
        <button
          type="button"
          disabled={!view.canExport}
          aria-describedby={view.canExport ? undefined : 'pw-export-reason'}
          onClick={() => {
            if (state.activeSlotId === null) return;
            dispatch({ type: 'slot.exportRequest', slotId: state.activeSlotId });
          }}
        >
          {strings.export}
        </button>
        {!view.canExport && (
          <p id="pw-export-reason" className="pw-hint">
            {menuReasonText(view.exportReason ?? 'busy')}
          </p>
        )}
        <button
          ref={exitRef}
          type="button"
          disabled={!view.canExit}
          aria-describedby={view.canExit ? undefined : 'pw-exit-reason'}
          onClick={() =>
            dispatch({ type: 'menu.openScreen', screen: 'exit-to-title' })
          }
        >
          {strings.exit}
        </button>
        {!view.canExit && (
          <p id="pw-exit-reason" className="pw-hint">
            {menuReasonText(view.exitReason ?? 'busy')}
          </p>
        )}
      </div>
    </MenuFrame>
  );
}

export function ExitToTitleScreen({
  state,
  dispatch,
}: MenuScreenProps): ReactElement {
  const strings = UI_STRINGS.menus.exit;
  const availability = selectSaveAvailability(state);
  return (
    <MenuFrame
      screen="exit-to-title"
      heading={strings.heading}
      dispatch={dispatch}
    >
      <p className="pw-intro">{strings.body}</p>
      <div className="pw-dialog-actions">
        <button
          type="button"
          className="pw-primary"
          disabled={!availability.available}
          aria-describedby={
            availability.available ? undefined : 'pw-exit-save-reason'
          }
          onClick={() => dispatch({ type: 'title.exit', save: true })}
        >
          {strings.saveAndExit}
        </button>
        {!availability.available && availability.reason !== null && (
          <p id="pw-exit-save-reason" className="pw-hint">
            {menuReasonText(availability.reason)}
          </p>
        )}
        <button
          type="button"
          className="pw-danger"
          disabled={state.busy}
          onClick={() => dispatch({ type: 'title.exit', save: false })}
        >
          {strings.exitWithoutSaving}
        </button>
        <button
          type="button"
          disabled={state.busy}
          onClick={() => dispatch({ type: 'menu.back' })}
        >
          {strings.cancel}
        </button>
      </div>
    </MenuFrame>
  );
}
