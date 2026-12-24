import { useRef, type ReactElement } from 'react';
import {
  SAVE_SLOT_IDS,
  summarizeSaveSnapshot,
  type SaveSlotStatus,
} from '@pokeworld/core';
import { useFocusTrap } from './focus';
import { slotNumber } from './format';
import { SlotSummaryDetails } from './parts';
import { UI_STRINGS } from './strings';
import type { CatalogScreenProps, ScreenProps } from './types';

function findSlot(
  state: ScreenProps['state'],
  slotId: string | null,
): SaveSlotStatus | undefined {
  if (slotId === null) return undefined;
  return state.slots.find((slot) => slot.slotId === slotId);
}

export function RecoveryScreen({
  state,
  dispatch,
}: ScreenProps): ReactElement {
  const dialogRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  useFocusTrap(dialogRef, {
    onEscape: () => dispatch({ type: 'recovery.back' }),
    initialFocus: () => headingRef.current,
  });
  const slotId = state.pendingSlotId;
  return (
    <div className="pw-overlay" data-overlay="recovery">
      <div
        ref={dialogRef}
        className="pw-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="pw-recovery-heading"
        aria-describedby="pw-recovery-body"
      >
        <h1 id="pw-recovery-heading" ref={headingRef} tabIndex={-1}>
          {UI_STRINGS.recovery.heading}
        </h1>
        <p id="pw-recovery-body" className="pw-intro">
          {UI_STRINGS.recovery.body}
        </p>
        <div className="pw-dialog-actions">
          <button
            type="button"
            disabled={state.busy || slotId === null}
            onClick={() => {
              if (slotId === null) return;
              dispatch({ type: 'slot.exportRawRequest', slotId });
            }}
          >
            {UI_STRINGS.recovery.exportRaw}
          </button>
          <button
            type="button"
            className="pw-primary"
            disabled={state.busy || slotId === null}
            onClick={() => {
              if (slotId === null) return;
              dispatch({ type: 'newGame.request', slotId });
            }}
          >
            {UI_STRINGS.recovery.startNewGame}
          </button>
          <button
            type="button"
            disabled={state.busy}
            onClick={() => dispatch({ type: 'recovery.back' })}
          >
            {UI_STRINGS.recovery.back}
          </button>
        </div>
      </div>
    </div>
  );
}

export function ImportScreen({
  state,
  dispatch,
  catalog,
}: CatalogScreenProps): ReactElement {
  const dialogRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  useFocusTrap(dialogRef, {
    onEscape: () => dispatch({ type: 'import.cancel' }),
    initialFocus: () => headingRef.current,
  });
  const importState = state.importState;
  const pendingImport =
    state.pendingWrite !== null && state.pendingWrite.purpose === 'import';
  if (importState === null) {
    return (
      <div className="pw-overlay" data-overlay="import">
        <div
          ref={dialogRef}
          className="pw-dialog"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pw-import-heading"
        >
          <h1 id="pw-import-heading" ref={headingRef} tabIndex={-1}>
            {UI_STRINGS.importSave.heading}
          </h1>
          <div className="pw-dialog-actions">
            <button
              type="button"
              onClick={() => dispatch({ type: 'import.cancel' })}
            >
              {UI_STRINGS.importSave.cancel}
            </button>
          </div>
        </div>
      </div>
    );
  }
  const summary = summarizeSaveSnapshot(importState.inspection.snapshot);
  const target = importState.targetSlotId;
  const slotLabelFor = (slotId: string): string => {
    const number = slotNumber(slotId);
    const status = findSlot(state, slotId);
    const summary = status?.summary ?? null;
    return summary !== null
      ? UI_STRINGS.importSave.slotOption(number, summary.playerName)
      : UI_STRINGS.importSave.emptySlotOption(number);
  };
  return (
    <div className="pw-overlay" data-overlay="import">
      <div
        ref={dialogRef}
        className="pw-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="pw-import-heading"
      >
        <h1 id="pw-import-heading" ref={headingRef} tabIndex={-1}>
          {UI_STRINGS.importSave.heading}
        </h1>
        <p className="pw-intro">{UI_STRINGS.importSave.body}</p>
        <h2>{UI_STRINGS.importSave.summaryHeading}</h2>
        <SlotSummaryDetails summary={summary} catalog={catalog} />
        {importState.inspection.migratedFrom !== null && (
          <p className="pw-hint">
            {UI_STRINGS.importSave.upgraded(
              importState.inspection.migratedFrom,
            )}
          </p>
        )}
        {!importState.needsReplacement && target !== null ? (
          <p className="pw-hint">
            {UI_STRINGS.importSave.newSlot(slotNumber(target))}
          </p>
        ) : null}
        {importState.needsReplacement && (
          <>
            <p className="pw-warning">
              {UI_STRINGS.importSave.replaceHeading}
            </p>
            <p className="pw-hint">{UI_STRINGS.importSave.replaceNote}</p>
            <fieldset>
              <legend className="pw-visually-hidden">
                {UI_STRINGS.importSave.replaceLegend}
              </legend>
              {SAVE_SLOT_IDS.map((slotId) => (
                <div key={slotId} className="pw-import-target">
                  <input
                    id={`pw-import-target-${slotId}`}
                    type="radio"
                    name="import-target"
                    value={slotId}
                    checked={target === slotId}
                    disabled={state.busy}
                    onChange={() =>
                      dispatch({ type: 'import.chooseTarget', slotId })
                    }
                  />
                  <label htmlFor={`pw-import-target-${slotId}`}>
                    {slotLabelFor(slotId)}
                  </label>
                </div>
              ))}
            </fieldset>
          </>
        )}
        {pendingImport && (
          <p className="pw-warning">{UI_STRINGS.importSave.notSaved}</p>
        )}
        <div className="pw-dialog-actions">
          {pendingImport ? (
            <button
              type="button"
              className="pw-primary"
              disabled={state.busy}
              onClick={() => dispatch({ type: 'save.retryPending' })}
            >
              {UI_STRINGS.retry}
            </button>
          ) : (
            <button
              type="button"
              className="pw-primary"
              disabled={state.busy || target === null}
              onClick={() => dispatch({ type: 'import.confirm' })}
            >
              {UI_STRINGS.importSave.confirm}
            </button>
          )}
          <button
            type="button"
            disabled={state.busy}
            onClick={() => dispatch({ type: 'import.cancel' })}
          >
            {UI_STRINGS.importSave.cancel}
          </button>
        </div>
      </div>
    </div>
  );
}

export function ConfirmOverwriteScreen({
  state,
  dispatch,
  catalog,
}: CatalogScreenProps): ReactElement {
  const dialogRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  useFocusTrap(dialogRef, {
    onEscape: () => dispatch({ type: 'slot.cancelDialog' }),
    initialFocus: () => headingRef.current,
  });
  const slotId = state.pendingSlotId;
  const status = findSlot(state, slotId);
  const number = slotId === null ? 0 : slotNumber(slotId);
  const summary = status?.summary ?? null;
  return (
    <div className="pw-overlay" data-overlay="confirm-overwrite">
      <div
        ref={dialogRef}
        className="pw-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="pw-overwrite-heading"
        aria-describedby="pw-overwrite-body"
      >
        <h1 id="pw-overwrite-heading" ref={headingRef} tabIndex={-1}>
          {UI_STRINGS.confirmOverwrite.heading}
        </h1>
        <p id="pw-overwrite-body" className="pw-warning">
          {status?.state === 'unrecoverable'
            ? UI_STRINGS.confirmOverwrite.damagedBody(number)
            : UI_STRINGS.confirmOverwrite.body(number)}
        </p>
        {summary !== null && (
          <SlotSummaryDetails summary={summary} catalog={catalog} />
        )}
        <div className="pw-dialog-actions">
          <button
            type="button"
            disabled={state.busy || slotId === null}
            onClick={() => {
              if (slotId === null) return;
              dispatch({ type: 'slot.exportRequest', slotId });
            }}
          >
            {UI_STRINGS.confirmOverwrite.exportFirst}
          </button>
          <button
            type="button"
            className="pw-primary"
            disabled={state.busy}
            onClick={() => dispatch({ type: 'newGame.confirmOverwrite' })}
          >
            {UI_STRINGS.confirmOverwrite.replace}
          </button>
          <button
            type="button"
            disabled={state.busy}
            onClick={() => dispatch({ type: 'slot.cancelDialog' })}
          >
            {UI_STRINGS.confirmOverwrite.cancel}
          </button>
        </div>
      </div>
    </div>
  );
}

export function ConfirmDeleteScreen({
  state,
  dispatch,
  catalog,
}: CatalogScreenProps): ReactElement {
  const dialogRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  useFocusTrap(dialogRef, {
    onEscape: () => dispatch({ type: 'slot.cancelDialog' }),
    initialFocus: () => headingRef.current,
  });
  const slotId = state.pendingSlotId;
  const status = findSlot(state, slotId);
  const number = slotId === null ? 0 : slotNumber(slotId);
  const summary = status?.summary ?? null;
  return (
    <div className="pw-overlay" data-overlay="confirm-delete">
      <div
        ref={dialogRef}
        className="pw-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="pw-delete-heading"
        aria-describedby="pw-delete-body"
      >
        <h1 id="pw-delete-heading" ref={headingRef} tabIndex={-1}>
          {UI_STRINGS.confirmDelete.heading}
        </h1>
        <p id="pw-delete-body" className="pw-warning">
          {UI_STRINGS.confirmDelete.body(number)}
        </p>
        {summary !== null && (
          <SlotSummaryDetails summary={summary} catalog={catalog} />
        )}
        <div className="pw-dialog-actions">
          <button
            type="button"
            disabled={state.busy || slotId === null}
            onClick={() => {
              if (slotId === null) return;
              dispatch({ type: 'slot.exportRequest', slotId });
            }}
          >
            {UI_STRINGS.confirmDelete.exportFirst}
          </button>
          <button
            type="button"
            className="pw-danger"
            disabled={state.busy}
            onClick={() => dispatch({ type: 'slot.deleteConfirm' })}
          >
            {UI_STRINGS.confirmDelete.delete}
          </button>
          <button
            type="button"
            disabled={state.busy}
            onClick={() => dispatch({ type: 'slot.cancelDialog' })}
          >
            {UI_STRINGS.confirmDelete.cancel}
          </button>
        </div>
      </div>
    </div>
  );
}
