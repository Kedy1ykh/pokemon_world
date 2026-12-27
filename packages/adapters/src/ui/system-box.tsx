import {
  useEffect,
  useRef,
  useState,
  type ReactElement,
} from 'react';
import type {
  AppState,
  DialogueAutoAdvance,
  DialogueTextSpeed,
} from '@pokeworld/application';
import {
  actionsForEvent,
  controlKeyLabel,
  isFixedActivateEvent,
  selectControlBindings,
} from '@pokeworld/application';
import { useFocusTrap } from './focus';
import { selectDialogueSettings } from '@pokeworld/application';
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

export interface SystemBoxProps {
  readonly state: AppState;
  readonly lines: readonly string[];
  readonly index: number;
  readonly label: string;
  /** Marks the reason for the box in the DOM, e.g. `progress` or `refusal`. */
  readonly kind: string;
  readonly onAdvance: () => void;
  /** When present, Esc/Back dismisses; otherwise the box swallows them. */
  readonly onEscape?: () => void;
  readonly className?: string;
}

/**
 * GBA-style bottom system box without a speaker tab. Post-battle result and
 * refusal lines use it with the fixed Progress Message Log label (#44/#81).
 * Typewriter, auto-advance, reduced motion, and focus trapping mirror the
 * dialogue box, but a system line is never skipped with Esc.
 */
export function SystemBox({
  state,
  lines,
  index,
  label,
  kind,
  onAdvance,
  onEscape,
  className,
}: SystemBoxProps): ReactElement {
  const containerRef = useRef<HTMLElement>(null);
  const advanceRef = useRef(onAdvance);
  advanceRef.current = onAdvance;
  const escapeRef = useRef(onEscape);
  escapeRef.current = onEscape;
  const settings = selectDialogueSettings(state);
  const controls = selectControlBindings(state);
  const instant = settings.reducedMotion || settings.textSpeed === 'instant';
  const text = lines[index] ?? '';
  const lineKey = `${kind}:${index}:${text}`;
  const [revealed, setRevealed] = useState(instant ? text.length : 0);

  useFocusTrap(containerRef, {
    initialFocus: () => containerRef.current,
  });

  useEffect(() => {
    setRevealed(instant ? text.length : 0);
  }, [lineKey, instant, text.length]);

  useEffect(() => {
    if (instant || revealed >= text.length) return undefined;
    const timer = setTimeout(() => {
      setRevealed((count) => Math.min(count + 1, text.length));
    }, TEXT_SPEED_MS[settings.textSpeed]);
    return () => clearTimeout(timer);
  }, [instant, revealed, text.length, settings.textSpeed, lineKey]);

  useEffect(() => {
    if (settings.autoAdvance === 'off' || revealed < text.length) {
      return undefined;
    }
    const timer = setTimeout(
      () => advanceRef.current(),
      AUTO_ADVANCE_MS[settings.autoAdvance],
    );
    return () => clearTimeout(timer);
  }, [settings.autoAdvance, revealed, text.length, lineKey]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      const actions = actionsForEvent(event, controls);
      if (event.key === 'Escape' || actions.includes('cancel')) {
        event.preventDefault();
        event.stopPropagation();
        escapeRef.current?.();
        return;
      }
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
      if (!instant && revealed < text.length) {
        setRevealed(text.length);
        return;
      }
      advanceRef.current();
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => document.removeEventListener('keydown', onKeyDown, true);
  }, [instant, revealed, text.length, controls]);

  const advance = (): void => {
    if (!instant && revealed < text.length) {
      setRevealed(text.length);
      return;
    }
    onAdvance();
  };

  return (
    <section
      ref={containerRef}
      className={`pw-dialogue pw-system-box${
        className === undefined ? '' : ` ${className}`
      }`}
      role="dialog"
      aria-modal="true"
      aria-label={label}
      tabIndex={-1}
      data-system-box={kind}
      data-system-index={index}
      data-reduced-motion={settings.reducedMotion ? 'true' : 'false'}
      onClick={(event) => {
        const target = event.target;
        if (target instanceof HTMLElement && target.closest('button') !== null) {
          return;
        }
        advance();
      }}
    >
      <p className="pw-visually-hidden" aria-live="polite">
        {text}
      </p>
      <div className="pw-dialogue-body" role="presentation">
        <p className="pw-dialogue-text" data-system-text="true">
          {instant ? text : text.slice(0, revealed)}
        </p>
        <p className="pw-system-hint">
          {UI_STRINGS.systemBox.hint(
            controlKeyLabel(controls.confirm.primary) ??
              UI_STRINGS.unboundKey,
          )}
        </p>
      </div>
    </section>
  );
}
