import {
  useEffect,
  useRef,
  useState,
  type ReactElement,
} from 'react';
import type {
  AppCommand,
  AppState,
  DialogueAutoAdvance,
  DialogueTextSpeed,
} from '@pokeworld/application';
import {
  actionsForEvent,
  isFixedActivateEvent,
  selectControlBindings,
  selectDialogueSettings,
  selectDialogueView,
} from '@pokeworld/application';
import { useFocusTrap } from './focus';
import { UI_STRINGS } from './strings';

const TEXT_SPEED_MS: Readonly<Record<DialogueTextSpeed, number>> = {
  slow: 45,
  normal: 25,
  fast: 10,
  instant: 0,
};

const AUTO_ADVANCE_MS: Readonly<Record<DialogueAutoAdvance, number>> = {
  off: 0,
  slow: 1600,
  normal: 1000,
  fast: 500,
};

export interface DialogueBoxProps {
  readonly state: AppState;
  readonly dispatch: (command: AppCommand) => void;
}

/**
 * GBA-style bottom dialogue box. The typewriter, auto-advance, and reduced
 * motion values come from device settings; the message log pauses the
 * current line and resumes it without losing the revealed characters.
 */
export function DialogueBox({
  state,
  dispatch,
}: DialogueBoxProps): ReactElement | null {
  const view = selectDialogueView(state);
  const settings = selectDialogueSettings(state);
  const controls = selectControlBindings(state);
  const paused = state.messageLog.open;
  const kind = view?.kind ?? null;
  const statementKey =
    view === null
      ? ''
      : `${view.scriptId}:${view.variantIndex}:${view.statementIndex}`;
  const fullText = view?.text ?? '';
  const instant = settings.reducedMotion || settings.textSpeed === 'instant';
  const containerRef = useRef<HTMLElement>(null);
  const [revealed, setRevealed] = useState(0);
  const previousFocus = useRef<HTMLElement | null>(null);
  const activeDialogue = kind !== null;

  // Restore focus to the opener when the box closes; capture before the
  // focus trap moves focus into the box.
  useEffect(() => {
    if (!activeDialogue) return undefined;
    previousFocus.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    return () => {
      const previous = previousFocus.current;
      if (previous !== null && previous.isConnected) {
        previous.focus({ preventScroll: true });
      }
    };
  }, [activeDialogue]);

  useFocusTrap(containerRef, {
    active: kind !== null && !paused,
    initialFocus: () => containerRef.current,
  });

  // A new line starts its reveal; the prompt text is shown at once.
  useEffect(() => {
    setRevealed(instant ? fullText.length : 0);
  }, [statementKey, instant, fullText.length]);

  useEffect(() => {
    if (kind !== 'line' || paused || instant) return undefined;
    if (revealed >= fullText.length) return undefined;
    const timer = setTimeout(() => {
      setRevealed((count) => Math.min(count + 1, fullText.length));
    }, TEXT_SPEED_MS[settings.textSpeed]);
    return () => clearTimeout(timer);
  }, [
    kind,
    paused,
    instant,
    revealed,
    fullText.length,
    settings.textSpeed,
    statementKey,
  ]);

  useEffect(() => {
    if (kind !== 'line' || paused || settings.autoAdvance === 'off') return undefined;
    if (revealed < fullText.length) return undefined;
    const timer = setTimeout(
      () => dispatch({ type: 'dialogue.advance' }),
      AUTO_ADVANCE_MS[settings.autoAdvance],
    );
    return () => clearTimeout(timer);
  }, [
    kind,
    paused,
    settings.autoAdvance,
    revealed,
    fullText.length,
    dispatch,
    statementKey,
  ]);

  useEffect(() => {
    if (kind === null || paused) return;
    const container = containerRef.current;
    if (container === null) return;
    if (kind === 'prompt') {
      const first = container.querySelector<HTMLButtonElement>(
        '[data-prompt-option="0"]',
      );
      first?.focus({ preventScroll: true });
      return;
    }
    const active = document.activeElement;
    if (
      active === null ||
      active === document.body ||
      !container.contains(active)
    ) {
      container.focus({ preventScroll: true });
    }
  }, [kind, statementKey, paused]);

  useEffect(() => {
    if (kind === null) return undefined;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (paused) return;
      const actions = actionsForEvent(event, controls);
      if (event.key === 'Escape' || actions.includes('cancel')) {
        // Esc/Back never skips a scripted beat or closes the box.
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      if (kind !== 'line') return;
      if (
        !actions.includes('confirm') &&
        !actions.includes('interact') &&
        !isFixedActivateEvent(event)
      ) {
        return;
      }
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        ['BUTTON', 'INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)
      ) {
        return;
      }
      event.preventDefault();
      if (!instant && revealed < fullText.length) {
        setRevealed(fullText.length);
        return;
      }
      dispatch({ type: 'dialogue.advance' });
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [kind, paused, instant, revealed, fullText.length, dispatch, controls]);

  if (view === null) return null;

  const visibleText = kind === 'line' ? fullText.slice(0, revealed) : fullText;
  const confirm = (): void => {
    if (paused || kind !== 'line') return;
    if (!instant && revealed < fullText.length) {
      setRevealed(fullText.length);
      return;
    }
    dispatch({ type: 'dialogue.advance' });
  };

  return (
    <section
      ref={containerRef}
      className="pw-dialogue"
      role="dialog"
      aria-modal="true"
      aria-label="Dialogue"
      tabIndex={-1}
      hidden={paused}
      data-dialogue-kind={kind}
      data-dialogue-script={view.scriptId}
      data-dialogue-variant={view.variantId ?? ''}
      data-dialogue-line-count={view.lines.length}
      data-text-speed={settings.textSpeed}
      data-auto-advance={settings.autoAdvance}
      data-reduced-motion={settings.reducedMotion ? 'true' : 'false'}
      data-paused={paused ? 'true' : 'false'}
      onClick={(event) => {
        if (kind !== 'line') return;
        const target = event.target;
        if (target instanceof HTMLElement && target.closest('button') !== null) {
          return;
        }
        confirm();
      }}
    >
      {view.speakerLabel !== null && (
        <span
          className="pw-dialogue-speaker"
          data-speaker-id={view.speakerId ?? ''}
        >
          {view.speakerLabel}
        </span>
      )}
      <p className="pw-visually-hidden" aria-live="polite">
        {view.speakerLabel === null
          ? fullText
          : `${view.speakerLabel}: ${fullText}`}
      </p>
      <div
        className="pw-dialogue-body"
        data-dialogue-body="true"
        role="presentation"
      >
        <p className="pw-dialogue-text" data-dialogue-text="true">
          {visibleText}
        </p>
        {view.prompt !== null && (
          <div
            className="pw-dialogue-options"
            role="group"
            aria-label={UI_STRINGS.dialogue.promptLabel}
          >
            {view.prompt.options.map((option, index) => (
              <button
                key={`${index}-${option.label}`}
                type="button"
                data-prompt-option={index}
                onClick={() =>
                  dispatch({ type: 'dialogue.choose', optionIndex: index })
                }
              >
                {option.label}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="pw-dialogue-footer">
        <button
          type="button"
          data-action="message-log"
          onClick={() => dispatch({ type: 'messageLog.open' })}
        >
          {UI_STRINGS.dialogue.log}
        </button>
      </div>
    </section>
  );
}
