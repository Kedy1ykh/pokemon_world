import {
  useEffect,
  useRef,
  useState,
  type ReactElement,
} from 'react';
import type { EvolutionOffer } from '@pokeworld/core';
import {
  actionsForEvent,
  controlKeyLabel,
  isFixedActivateEvent,
  selectControlBindings,
  selectDialogueSettings,
} from '@pokeworld/application';
import type {
  AppCommand,
  AppState,
  BattleCatalog,
  DialogueAutoAdvance,
  DialogueTextSpeed,
  EvolutionRefusalState,
  EvolutionSceneState,
  TutorialPromptCatalog,
} from '@pokeworld/application';
import { useFocusTrap } from './focus';
import { UI_STRINGS } from './strings';
import { SystemBox } from './system-box';
import { TutorialCallout } from './tutorial';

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

export interface EvolutionViewProps {
  readonly state: AppState;
  readonly dispatch: (command: AppCommand) => void;
  readonly battleAssets?: BattleCatalog;
  readonly tutorial?: TutorialPromptCatalog;
}

/**
 * The #44 evolution flow: centered confirmation, full-screen scene with its
 * three beats, and GBA refusal lines. It is transient presentation only; the
 * handlers own queue order, captions, commit effects, and the Message Log.
 */
export function EvolutionView({
  state,
  dispatch,
  battleAssets,
  tutorial,
}: EvolutionViewProps): ReactElement | null {
  const evolution = state.evolution;
  if (evolution === null) return null;
  if (evolution.refusal !== null) {
    return (
      <EvolutionRefusal
        state={state}
        dispatch={dispatch}
        refusal={evolution.refusal}
      />
    );
  }
  if (evolution.scene !== null) {
    return (
      <EvolutionScene
        state={state}
        dispatch={dispatch}
        scene={evolution.scene}
        battleAssets={battleAssets}
        tutorial={tutorial}
      />
    );
  }
  const offer = evolution.offers[evolution.index];
  if (offer === undefined) return null;
  return (
    <EvolutionConfirm
      state={state}
      dispatch={dispatch}
      offer={offer}
      selectedOutcomeId={evolution.selectedOutcomeId}
      battleAssets={battleAssets}
      tutorial={tutorial}
    />
  );
}

function EvolutionConfirm({
  state,
  dispatch,
  offer,
  selectedOutcomeId,
  battleAssets,
  tutorial,
}: EvolutionViewProps & {
  readonly offer: EvolutionOffer;
  readonly selectedOutcomeId: string | null;
}): ReactElement {
  const dialogRef = useRef<HTMLDivElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  useFocusTrap(dialogRef, {
    onEscape: () => dispatch({ type: 'evolution.cancel' }),
    initialFocus: () => cancelRef.current,
  });
  const selected =
    offer.options.find(
      (option) => option.outcomeId === selectedOutcomeId && !option.disabled,
    ) ?? null;
  const targetName = selected?.targetName ?? '';
  const currentSprite = battleAssets?.sprites[offer.sourceFormKey];
  const targetSprite =
    selected === null ? undefined : battleAssets?.sprites[selected.targetFormKey];
  const sprite = (
    url: string | undefined,
    name: string,
  ): ReactElement =>
    url === undefined ? (
      <span className="pw-evolution-sprite-fallback" role="img" aria-label={UI_STRINGS.evolution.spriteAlt(name)}>
        {name}
      </span>
    ) : (
      <img
        className="pw-evolution-sprite"
        src={url}
        alt={UI_STRINGS.evolution.spriteAlt(name)}
      />
    );
  return (
    <div className="pw-overlay pw-evolution-confirm" data-evolution-confirm="true">
      <div
        ref={dialogRef}
        className="pw-dialog pw-evolution-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="pw-evolution-heading"
      >
        <h1 id="pw-evolution-heading">
          {UI_STRINGS.evolution.ready(offer.instanceName)}
        </h1>
        <TutorialCallout
          state={state}
          dispatch={dispatch}
          catalog={tutorial}
          surface="evolution"
        />
        <div className="pw-evolution-sprites">
          {sprite(currentSprite, offer.instanceName)}
          <span aria-hidden="true">→</span>
          {selected === null
            ? null
            : sprite(targetSprite, targetName)}
        </div>
        {offer.options.length > 1 && (
          <>
            <h2>{UI_STRINGS.evolution.choose}</h2>
            <div
              className="pw-evolution-branches"
              role="group"
              aria-label={UI_STRINGS.evolution.choose}
            >
              {offer.options.map((option) => (
                <button
                  key={option.outcomeId}
                  type="button"
                  data-evolution-option={option.outcomeId}
                  data-selected={
                    option.outcomeId === selected?.outcomeId ? 'true' : 'false'
                  }
                  aria-pressed={option.outcomeId === selected?.outcomeId}
                  disabled={option.disabled}
                  onClick={() =>
                    dispatch({
                      type: 'evolution.select',
                      outcomeId: option.outcomeId,
                    })
                  }
                >
                  {option.targetName}
                  {option.disabled && (
                    <span className="pw-evolution-reason">
                      {UI_STRINGS.evolution.disabledReasons[
                        option.disabledReason ?? ''
                      ] ?? ''}
                    </span>
                  )}
                </button>
              ))}
            </div>
          </>
        )}
        {selected !== null && (
          <p className="pw-evolution-target">
            {UI_STRINGS.evolution.confirmTarget(targetName)}
          </p>
        )}
        <div className="pw-dialog-actions">
          <button
            type="button"
            className="pw-primary"
            data-evolution-evolve="true"
            disabled={selected === null}
            onClick={() => dispatch({ type: 'evolution.confirm' })}
          >
            {UI_STRINGS.evolution.evolve}
          </button>
          <button
            type="button"
            ref={cancelRef}
            data-evolution-cancel="true"
            onClick={() => dispatch({ type: 'evolution.cancel' })}
          >
            {UI_STRINGS.evolution.cancel}
          </button>
        </div>
      </div>
    </div>
  );
}

function EvolutionScene({
  state,
  dispatch,
  scene,
  battleAssets,
  tutorial,
}: EvolutionViewProps & { readonly scene: EvolutionSceneState }): ReactElement {
  const rootRef = useRef<HTMLElement>(null);
  const dispatchRef = useRef(dispatch);
  dispatchRef.current = dispatch;
  const settings = selectDialogueSettings(state);
  const controls = selectControlBindings(state);
  const cancelKey =
    controlKeyLabel(controls.cancel.primary) ?? UI_STRINGS.unboundKey;
  const reduced = settings.reducedMotion;
  const instant = reduced || settings.textSpeed === 'instant';
  const caption =
    scene.beat === 1
      ? scene.startCaption
      : scene.beat === 3
        ? scene.endCaption
        : null;
  const durationMs = reduced
    ? 0
    : scene.beat === 1
      ? 800
      : scene.beat === 2
        ? 1400
        : 600;
  const beatKey = `${scene.outcomeId}:${scene.beat}`;
  const [revealed, setRevealed] = useState(
    instant ? (caption?.length ?? 0) : 0,
  );
  const [animationDone, setAnimationDone] = useState(durationMs <= 0);
  const sentRef = useRef<string | null>(null);
  const confirmRef = useRef<() => void>(() => undefined);
  const escapeRef = useRef<() => void>(() => undefined);

  useFocusTrap(rootRef, {
    initialFocus: () => rootRef.current,
  });

  const advanceOnce = (): void => {
    if (sentRef.current === beatKey) return;
    sentRef.current = beatKey;
    dispatchRef.current({ type: 'evolution.advance' });
  };

  const confirm = (): void => {
    if (scene.beat === 2) {
      if (!animationDone) setAnimationDone(true);
      return;
    }
    if (
      caption !== null &&
      !instant &&
      revealed < caption.length
    ) {
      setRevealed(caption.length);
      return;
    }
    if (!animationDone) {
      setAnimationDone(true);
      return;
    }
    advanceOnce();
  };
  confirmRef.current = confirm;
  escapeRef.current = () => dispatchRef.current({ type: 'evolution.skip' });

  useEffect(() => {
    setRevealed(instant ? (caption?.length ?? 0) : 0);
    setAnimationDone(durationMs <= 0);
  }, [beatKey, instant, caption?.length, durationMs]);

  useEffect(() => {
    if (caption === null || instant || revealed >= caption.length) {
      return undefined;
    }
    const timer = setTimeout(() => {
      setRevealed((count) =>
        Math.min(count + 1, caption.length),
      );
    }, TEXT_SPEED_MS[settings.textSpeed]);
    return () => clearTimeout(timer);
  }, [caption, instant, revealed, settings.textSpeed, beatKey]);

  useEffect(() => {
    if (animationDone) return undefined;
    const timer = setTimeout(() => setAnimationDone(true), durationMs);
    return () => clearTimeout(timer);
  }, [beatKey, animationDone, durationMs]);

  useEffect(() => {
    if (scene.beat !== 2 || !animationDone) return undefined;
    const timer = setTimeout(() => advanceOnce(), 0);
    return () => clearTimeout(timer);
  }, [scene.beat, animationDone, beatKey]);

  useEffect(() => {
    if (
      caption === null ||
      settings.autoAdvance === 'off' ||
      !animationDone ||
      revealed < caption.length
    ) {
      return undefined;
    }
    const timer = setTimeout(
      () => advanceOnce(),
      AUTO_ADVANCE_MS[settings.autoAdvance],
    );
    return () => clearTimeout(timer);
  }, [
    caption,
    settings.autoAdvance,
    animationDone,
    revealed,
    beatKey,
  ]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        ['BUTTON', 'INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)
      ) {
        return;
      }
      const actions = actionsForEvent(event, controls);
      if (event.key === 'Escape' || actions.includes('cancel')) {
        event.preventDefault();
        event.stopPropagation();
        escapeRef.current();
        return;
      }
      if (!actions.includes('confirm') && !isFixedActivateEvent(event)) return;
      event.preventDefault();
      confirmRef.current();
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => document.removeEventListener('keydown', onKeyDown, true);
  }, [controls]);

  const formKey = scene.beat === 3 ? scene.targetFormKey : scene.sourceFormKey;
  const sprite = battleAssets?.sprites[formKey];
  const spriteName = scene.beat === 3 ? scene.targetName : scene.instanceName;
  return (
    <section
      ref={rootRef}
      className="pw-evolution-stage"
      role="dialog"
      aria-modal="true"
      aria-label={UI_STRINGS.evolution.stageLabel}
      tabIndex={-1}
      data-evolution-scene="true"
      data-beat={scene.beat}
      data-outcome={scene.outcomeId}
      data-reduced-motion={reduced ? 'true' : 'false'}
      data-skip-requested={scene.skipRequested ? 'true' : 'false'}
      onClick={confirm}
    >
      <TutorialCallout
        state={state}
        dispatch={dispatch}
        catalog={tutorial}
        surface="evolution"
      />
      <div className="pw-evolution-stage-art">
        {sprite === undefined ? (
          <span
            className="pw-evolution-sprite-fallback"
            role="img"
            aria-label={UI_STRINGS.evolution.spriteAlt(spriteName)}
            data-evolution-sprite={formKey}
          >
            {spriteName}
          </span>
        ) : (
          <img
            className="pw-evolution-sprite"
            src={sprite}
            alt={UI_STRINGS.evolution.spriteAlt(spriteName)}
            data-evolution-sprite={formKey}
          />
        )}
      </div>
      {caption !== null && (
        <p className="pw-evolution-caption" data-evolution-caption="true">
          {instant ? caption : caption.slice(0, revealed)}
        </p>
      )}
      <p className="pw-visually-hidden" aria-live="polite">
        {caption ?? ''}
      </p>
      <p className="pw-evolution-hint">
        {UI_STRINGS.evolution.skipHint(cancelKey)}
      </p>
    </section>
  );
}

function EvolutionRefusal({
  state,
  dispatch,
  refusal,
}: EvolutionViewProps & {
  readonly refusal: EvolutionRefusalState;
}): ReactElement {
  return (
    <SystemBox
      state={state}
      lines={[refusal.text]}
      index={0}
      label={UI_STRINGS.evolution.refusalLabel}
      kind="refusal"
      className="pw-evolution-refusal"
      onAdvance={() => dispatch({ type: 'evolution.advance' })}
      onEscape={() => dispatch({ type: 'evolution.advance' })}
    />
  );
}
