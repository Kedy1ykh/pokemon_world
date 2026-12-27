import { useRef, useState, type FormEvent, type ReactElement } from 'react';
import { selectTutorialSettings } from '@pokeworld/application';
import { DEFAULT_PLAYER_NAME } from '@pokeworld/core';
import { useFocusTrap } from './focus';
import { slotNumber } from './format';
import { UI_STRINGS } from './strings';
import type { ScreenProps } from './types';

export function NameEntryScreen({
  state,
  dispatch,
}: ScreenProps): ReactElement {
  const dialogRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const retryRef = useRef<HTMLButtonElement>(null);
  const [name, setName] = useState(() => {
    const pending = state.pendingWrite;
    return pending !== null && pending.purpose === 'create'
      ? pending.snapshot.player.name
      : DEFAULT_PLAYER_NAME;
  });
  const pendingCreate =
    state.pendingWrite !== null && state.pendingWrite.purpose === 'create';
  const slotId = state.pendingSlotId;
  const replacing =
    slotId !== null &&
    (state.slots.find((slot) => slot.slotId === slotId)?.state ?? 'empty') !==
      'empty';
  useFocusTrap(dialogRef, {
    onEscape: () => dispatch({ type: 'newGame.cancel' }),
    initialFocus: () =>
      pendingCreate && retryRef.current !== null
        ? retryRef.current
        : inputRef.current,
  });
  const disabled = state.busy || state.pendingWrite !== null;
  const tutorialsEnabled = selectTutorialSettings(state).enabled;

  const onSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (disabled) return;
    dispatch({ type: 'newGame.submitName', name });
  };

  return (
    <div className="pw-overlay" data-overlay="name-entry">
      <div
        ref={dialogRef}
        className="pw-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="pw-name-heading"
      >
        <h1 id="pw-name-heading" ref={headingRef} tabIndex={-1}>
          {UI_STRINGS.nameEntry.heading}
        </h1>
        {slotId !== null && (
          <p className="pw-hint">
            {UI_STRINGS.nameEntry.slotTarget(slotNumber(slotId))}
          </p>
        )}
        {replacing && (
          <p className="pw-warning">{UI_STRINGS.nameEntry.replacing}</p>
        )}
        <form className="pw-form" onSubmit={onSubmit} noValidate>
          <label htmlFor="pw-player-name">
            {UI_STRINGS.nameEntry.nameLabel}
          </label>
          <input
            ref={inputRef}
            id="pw-player-name"
            name="player-name"
            type="text"
            value={name}
            maxLength={12}
            autoComplete="off"
            spellCheck={false}
            aria-describedby="pw-player-name-hint"
            disabled={disabled}
            onChange={(event) => setName(event.currentTarget.value)}
          />
          <p id="pw-player-name-hint" className="pw-hint">
            {UI_STRINGS.nameEntry.nameHint}
          </p>
          <div className="pw-setting-row">
            <input
              id="pw-new-game-tutorials"
              type="checkbox"
              checked={tutorialsEnabled}
              disabled={disabled}
              aria-describedby="pw-new-game-tutorials-hint"
              onChange={(event) =>
                dispatch({
                  type: 'settings.setTutorials',
                  patch: { enabled: event.currentTarget.checked },
                })
              }
            />
            <label htmlFor="pw-new-game-tutorials">
              {UI_STRINGS.nameEntry.tutorialPrompts}
            </label>
          </div>
          <p id="pw-new-game-tutorials-hint" className="pw-hint">
            {UI_STRINGS.nameEntry.tutorialPromptsHint}
          </p>
          {pendingCreate && (
            <p className="pw-warning">{UI_STRINGS.nameEntry.notSaved}</p>
          )}
          <div className="pw-dialog-actions">
            {pendingCreate ? (
              <button
                ref={retryRef}
                type="button"
                className="pw-primary"
                disabled={state.busy}
                onClick={() => dispatch({ type: 'save.retryPending' })}
              >
                {UI_STRINGS.retry}
              </button>
            ) : (
              <button
                type="submit"
                className="pw-primary"
                disabled={disabled}
              >
                {UI_STRINGS.nameEntry.submit}
              </button>
            )}
            <button
              type="button"
              disabled={state.busy}
              onClick={() => dispatch({ type: 'newGame.cancel' })}
            >
              {UI_STRINGS.cancel}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
