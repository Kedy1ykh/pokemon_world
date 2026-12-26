import {
  useRef,
  type ChangeEvent,
  type ReactElement,
} from 'react';
import {
  SAVE_SLOT_IDS,
  type SaveSlotId,
  type SaveSlotStatus,
} from '@pokeworld/core';
import { useFocusTrap } from './focus';
import { slotNumber } from './format';
import { SlotSummaryDetails } from './parts';
import { UI_STRINGS } from './strings';
import type { CatalogScreenProps } from './types';

function SlotCard({
  status,
  dispatch,
  catalog,
  busy,
}: {
  readonly status: SaveSlotStatus;
  readonly dispatch: CatalogScreenProps['dispatch'];
  readonly catalog: CatalogScreenProps['catalog'];
  readonly busy: boolean;
}): ReactElement {
  const slotId = status.slotId;
  const number = slotNumber(slotId);
  const label = UI_STRINGS.saveList.slotLabel(number);
  const headingId = `pw-slot-${slotId}-heading`;
  const hasSummary = status.summary !== null;
  const isPending = status.starterPending || status.summary?.starterPending === true;
  const isUnrecoverable = status.state === 'unrecoverable';
  const isRecovery = status.state === 'recovery';
  const showNewGame =
    status.state !== 'empty' && !(isPending && status.state === 'available');
  const badge =
    status.state === 'empty'
      ? UI_STRINGS.saveList.emptyBadge
      : isRecovery
        ? UI_STRINGS.saveList.recoveryBadge
        : isUnrecoverable
          ? UI_STRINGS.saveList.unrecoverableBadge
          : isPending
            ? UI_STRINGS.saveList.starterPendingBadge
            : null;
  const action = (
    command: Parameters<CatalogScreenProps['dispatch']>[0],
    text: string,
  ): ReactElement => (
    <button
      type="button"
      disabled={busy}
      aria-describedby={headingId}
      onClick={() => dispatch(command)}
    >
      {text}
    </button>
  );
  return (
    <li
      className="pw-slot-card"
      data-slot-id={slotId}
      data-slot-state={status.state}
      aria-labelledby={headingId}
    >
      <header className="pw-slot-header">
        <h2 id={headingId}>{label}</h2>
        {badge !== null && <span className="pw-badge">{badge}</span>}
      </header>
      {hasSummary ? (
        <SlotSummaryDetails summary={status.summary!} catalog={catalog} />
      ) : null}
      {status.state === 'empty' && (
        <p className="pw-hint">{UI_STRINGS.saveList.emptyHint}</p>
      )}
      {isRecovery && (
        <p className="pw-hint">{UI_STRINGS.saveList.recoveryHint}</p>
      )}
      {isUnrecoverable && (
        <p className="pw-hint">{UI_STRINGS.saveList.unrecoverableHint}</p>
      )}
      <div className="pw-slot-actions">
        {status.state === 'empty' && (
          <>
            {action({ type: 'newGame.request', slotId }, UI_STRINGS.saveList.newGame)}
          </>
        )}
        {status.state !== 'empty' && (
          <>
            {action(
              { type: 'slot.continue', slotId },
              UI_STRINGS.saveList.continue,
            )}
            {showNewGame &&
              action(
                { type: 'newGame.request', slotId },
                UI_STRINGS.saveList.newGame,
              )}
            {action(
              isUnrecoverable
                ? { type: 'slot.exportRawRequest', slotId }
                : { type: 'slot.exportRequest', slotId },
              isUnrecoverable
                ? UI_STRINGS.saveList.exportRaw
                : UI_STRINGS.saveList.export,
            )}
            {action(
              { type: 'slot.deleteRequest', slotId },
              UI_STRINGS.saveList.delete,
            )}
          </>
        )}
      </div>
    </li>
  );
}

export function SaveListScreen({
  state,
  dispatch,
  catalog,
  active,
}: CatalogScreenProps & { readonly active: boolean }): ReactElement {
  const containerRef = useRef<HTMLElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  useFocusTrap(containerRef, {
    active,
    onEscape: () => dispatch({ type: 'title.open' }),
    initialFocus: () => headingRef.current,
  });

  const onFileChange = async (
    event: ChangeEvent<HTMLInputElement>,
  ): Promise<void> => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = '';
    if (file === undefined) return;
    let payload: unknown = null;
    try {
      payload = JSON.parse(await file.text());
    } catch {
      payload = null;
    }
    dispatch({ type: 'import.inspect', input: payload });
  };

  const statusById = new Map<SaveSlotId, SaveSlotStatus>(
    state.slots.map((status) => [status.slotId, status] as const),
  );
  const emptyStatus = (slotId: SaveSlotId): SaveSlotStatus =>
    statusById.get(slotId) ?? {
      slotId,
      state: 'empty',
      summary: null,
      starterPending: false,
      recoveryCount: 0,
    };

  return (
    <section
      ref={containerRef}
      className="pw-screen pw-save-list"
      aria-labelledby="pw-save-list-heading"
      data-base-screen="save-list"
    >
      <header className="pw-screen-header">
        <h1 id="pw-save-list-heading" ref={headingRef} tabIndex={-1}>
          {UI_STRINGS.saveList.heading}
        </h1>
        <div className="pw-header-actions">
          <button
            type="button"
            onClick={() => dispatch({ type: 'title.open' })}
          >
            {UI_STRINGS.saveList.backToTitle}
          </button>
          <button
            type="button"
            disabled={state.busy}
            onClick={() => fileInputRef.current?.click()}
          >
            {UI_STRINGS.saveList.importSave}
          </button>
        </div>
      </header>
      {!state.slotsLoaded && (
        <p role="status" className="pw-hint">
          {UI_STRINGS.title.loadingSaves}
        </p>
      )}
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        aria-label={UI_STRINGS.saveList.importFileLabel}
        tabIndex={-1}
        className="pw-visually-hidden"
        onChange={(event) => void onFileChange(event)}
      />
      <ul className="pw-slot-list">
        {SAVE_SLOT_IDS.map((slotId) => (
          <SlotCard
            key={slotId}
            status={emptyStatus(slotId)}
            dispatch={dispatch}
            catalog={catalog}
            busy={state.busy}
          />
        ))}
      </ul>
    </section>
  );
}
