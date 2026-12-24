import { useEffect, useRef, type ReactElement } from 'react';
import type {
  AppCommand,
  AppState,
  MessageLogView,
} from '@pokeworld/application';
import { selectMessageLog } from '@pokeworld/application';
import { useFocusTrap } from './focus';
import { MenuFrame } from './menu-frame';
import { UI_STRINGS } from './strings';

export interface MessageLogOverlayProps {
  readonly state: AppState;
  readonly dispatch: (command: AppCommand) => void;
}

function MessageLogEntries({ view }: { view: MessageLogView }): ReactElement {
  const listRef = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const list = listRef.current;
    if (list !== null) list.scrollTop = list.scrollHeight;
  }, [view.entries.length]);
  if (view.entries.length === 0) {
    return <p className="pw-hint">{UI_STRINGS.messageLog.empty}</p>;
  }
  return (
    <ol className="pw-message-log-list" ref={listRef}>
      {view.entries.map((entry) => (
        <li
          key={entry.id}
          data-message-kind={entry.kind}
          data-message-id={entry.id}
        >
          <span className="pw-message-log-speaker">
            {entry.label ?? UI_STRINGS.messageLog.narration}
          </span>
          <span className="pw-message-log-text">{entry.text}</span>
        </li>
      ))}
    </ol>
  );
}

/**
 * The last-100 message log. Opening pauses dialogue timers through
 * `state.messageLog.open`; closing resumes the same beat. It is also the
 * seam the #80 pause footer uses to open the log outside dialogue.
 */
export function MessageLogOverlay({
  state,
  dispatch,
}: MessageLogOverlayProps): ReactElement | null {
  const view = selectMessageLog(state);
  const dialogRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  useFocusTrap(dialogRef, {
    active: view.open,
    onEscape: () => dispatch({ type: 'messageLog.close' }),
    initialFocus: () => headingRef.current,
  });

  if (!view.open) return null;

  return (
    <div className="pw-overlay pw-message-log" data-overlay="message-log">
      <div
        ref={dialogRef}
        className="pw-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="pw-message-log-heading"
        data-message-log-dialog="true"
      >
        <h1 id="pw-message-log-heading" ref={headingRef} tabIndex={-1}>
          {UI_STRINGS.messageLog.heading}
        </h1>
        <MessageLogEntries view={view} />
        <div className="pw-dialog-actions">
          <button
            type="button"
            className="pw-primary"
            onClick={() => dispatch({ type: 'messageLog.close' })}
          >
            {UI_STRINGS.messageLog.close}
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * The pause hub's Message Log screen. It is pushed onto the #80 menu stack so
 * Escape unwinds back to the pause hub and focus restoration is shared.
 */
export function MessageLogScreen({
  state,
  dispatch,
}: MessageLogOverlayProps): ReactElement {
  const view = selectMessageLog(state);
  return (
    <MenuFrame
      screen="message-log"
      heading={UI_STRINGS.messageLog.heading}
      dispatch={dispatch}
    >
      <MessageLogEntries view={view} />
    </MenuFrame>
  );
}
