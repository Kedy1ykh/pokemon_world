import { useEffect, useRef, useState, type ReactElement } from 'react';
import { BATTLE_STYLES } from '@pokeworld/core';
import {
  DIALOGUE_AUTO_ADVANCE,
  DIALOGUE_TEXT_SPEEDS,
  INPUT_ACTIONS,
  TEXT_SCALES,
  controlKeyLabel,
  keyboardCodeFromEvent,
  selectControlBindings,
  selectAccessibilitySettings,
  selectBattleSettings,
  selectTutorialSettings,
  setControlBinding,
  type AudioChannel,
  type ControlSlot,
  type DialogueAutoAdvance,
  type DialogueTextSpeed,
  type InputAction,
  type TextScale,
} from '@pokeworld/application';
import { MenuFrame } from './menu-frame';
import { OfflineContentPanel } from './offline-content';
import { UI_STRINGS } from './strings';
import type { MenuScreenProps } from './types';

const CHANNELS: readonly { readonly channel: AudioChannel; readonly label: string }[] = [
  { channel: 'music', label: UI_STRINGS.menus.settings.music },
  { channel: 'sfx', label: UI_STRINGS.menus.settings.sfx },
  { channel: 'cries', label: UI_STRINGS.menus.settings.cries },
];

interface CaptureTarget {
  readonly action: InputAction;
  readonly slot: ControlSlot;
}

/**
 * The #26 Controls editor: one row per remappable gameplay action, each with
 * a primary and optional alternate capture button. Capture is keyboard-only
 * and modal over the Settings screen: a key assigns the binding, Esc cancels
 * without closing Settings, and any conflict is reported before dispatch.
 */
function ControlsSection({
  state,
  dispatch,
}: Pick<MenuScreenProps, 'state' | 'dispatch'>): ReactElement {
  const strings = UI_STRINGS.menus.settings.controls;
  const bindings = selectControlBindings(state);
  const [capture, setCapture] = useState<CaptureTarget | null>(null);
  const [conflict, setConflict] = useState<string | null>(null);

  useEffect(() => {
    if (capture === null) return undefined;
    const onKeyDown = (event: KeyboardEvent): void => {
      event.preventDefault();
      event.stopPropagation();
      const code = keyboardCodeFromEvent(event);
      if (code === 'Escape') {
        setCapture(null);
        setConflict(null);
        return;
      }
      const result = setControlBinding(
        bindings,
        capture.action,
        capture.slot,
        code,
      );
      if (!result.ok) {
        if (result.reason === 'conflict') {
          setConflict(
            strings.conflict(
              controlKeyLabel(code) ?? code,
              strings.actionLabels[result.conflict.action],
            ),
          );
        } else if (result.reason === 'reserved') {
          setConflict(strings.reserved(controlKeyLabel(code) ?? code));
        }
        setCapture(null);
        return;
      }
      if (result.bindings !== bindings) {
        dispatch({
          type: 'settings.setControlBinding',
          action: capture.action,
          slot: capture.slot,
          code,
        });
      }
      setCapture(null);
      setConflict(null);
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => document.removeEventListener('keydown', onKeyDown, true);
  }, [capture, bindings, dispatch, strings]);

  const capturePrompt =
    capture === null
      ? null
      : strings.capturePrompt(
          strings.actionLabels[capture.action],
          capture.slot === 'primary' ? strings.primary : strings.alternate,
        );

  return (
    <section
      className="pw-settings-section"
      data-settings-section="controls"
      aria-labelledby="pw-settings-controls"
    >
      <h2 id="pw-settings-controls">
        {UI_STRINGS.menus.settings.controlsHeading}
      </h2>
      <p className="pw-hint">{UI_STRINGS.menus.settings.controlsNote}</p>
      <div className="pw-controls-editor">
        {INPUT_ACTIONS.map((action) => {
          const label = strings.actionLabels[action];
          return (
            <div
              key={action}
              className="pw-setting-row pw-control-row"
              role="group"
              aria-label={`${label} bindings`}
              data-control-row={action}
            >
              <span className="pw-control-action">{label}</span>
              {(['primary', 'alternate'] as const).map((slot) => {
                const capturing =
                  capture?.action === action && capture.slot === slot;
                const keyText = capturing
                  ? strings.pressKey
                  : (controlKeyLabel(bindings[action][slot]) ??
                    UI_STRINGS.unboundKey);
                const slotLabel =
                  slot === 'primary' ? strings.primary : strings.alternate;
                return (
                  <button
                    key={slot}
                    type="button"
                    className="pw-control-binding"
                    data-control-action={action}
                    data-control-slot={slot}
                    data-capturing={capturing ? 'true' : undefined}
                    aria-label={strings.buttonLabel(label, slotLabel, keyText)}
                    onClick={() => {
                      setConflict(null);
                      setCapture({ action, slot });
                    }}
                  >
                    <span className="pw-hint">{slotLabel}: </span>
                    {keyText}
                  </button>
                );
              })}
              {bindings[action].alternate !== null && (
                <button
                  type="button"
                  className="pw-control-binding"
                  data-control-clear={action}
                  aria-label={strings.clearAlternate(label)}
                  onClick={() => {
                    setConflict(null);
                    setCapture(null);
                    dispatch({
                      type: 'settings.setControlBinding',
                      action,
                      slot: 'alternate',
                      code: null,
                    });
                  }}
                >
                  {strings.clearAlternateLabel}
                </button>
              )}
            </div>
          );
        })}
      </div>
      <p className="pw-hint" role="status" aria-live="polite">
        {capturePrompt ?? ''}
      </p>
      {conflict !== null && (
        <p className="pw-hint pw-control-conflict" role="alert">
          {conflict}
        </p>
      )}
      <div className="pw-setting-row">
        <button
          type="button"
          onClick={() => {
            setCapture(null);
            setConflict(null);
            dispatch({ type: 'settings.resetControls' });
          }}
        >
          {strings.reset}
        </button>
      </div>
    </section>
  );
}

export function SettingsScreen({
  state,
  dispatch,
  offline,
}: MenuScreenProps): ReactElement {
  const strings = UI_STRINGS.menus.settings;
  const downloadRef = useRef<HTMLButtonElement>(null);
  const { audio, dialogue } = state.deviceSettings;
  const accessibility = selectAccessibilitySettings(state);
  const tutorials = selectTutorialSettings(state);
  const battle = selectBattleSettings(state);
  return (
    <MenuFrame
      screen="settings"
      heading={strings.heading}
      dispatch={dispatch}
      initialFocus={() =>
        state.menuReturnFocus === 'download-all-content'
          ? downloadRef.current
          : null
      }
    >
      <ControlsSection state={state} dispatch={dispatch} />
      <section
        className="pw-settings-section"
        data-settings-section="audio"
        aria-labelledby="pw-settings-audio"
      >
        <h2 id="pw-settings-audio">{strings.audioHeading}</h2>
        {CHANNELS.map(({ channel, label }) => {
          const percent = Math.round(audio[channel] * 100);
          return (
            <div key={channel} className="pw-setting-row">
              <label htmlFor={`pw-audio-${channel}`}>{label}</label>
              <input
                id={`pw-audio-${channel}`}
                type="range"
                min={0}
                max={100}
                step={1}
                value={percent}
                onChange={(event) => {
                  const value = Number(event.currentTarget.value);
                  dispatch({
                    type: 'settings.setAudio',
                    patch: { [channel]: value / 100 },
                  });
                }}
              />
              <output htmlFor={`pw-audio-${channel}`}>
                {strings.value(percent)}
              </output>
            </div>
          );
        })}
        <div className="pw-setting-row">
          <label htmlFor="pw-audio-mute">{strings.mute}</label>
          <input
            id="pw-audio-mute"
            type="checkbox"
            checked={audio.muted}
            onChange={(event) =>
              dispatch({
                type: 'settings.setAudio',
                patch: { muted: event.currentTarget.checked },
              })
            }
          />
        </div>
      </section>
      <section
        className="pw-settings-section"
        data-settings-section="accessibility"
        aria-labelledby="pw-settings-accessibility"
      >
        <h2 id="pw-settings-accessibility">{strings.accessibilityHeading}</h2>
        <div className="pw-setting-row">
          <label htmlFor="pw-setting-text-scale">{strings.textScale}</label>
          <select
            id="pw-setting-text-scale"
            value={accessibility.textScale}
            onChange={(event) =>
              dispatch({
                type: 'settings.setAccessibility',
                patch: {
                  textScale: Number(event.currentTarget.value) as TextScale,
                },
              })
            }
          >
            {TEXT_SCALES.map((scale) => (
              <option key={scale} value={scale}>
                {strings.value(scale)}
              </option>
            ))}
          </select>
        </div>
        <p className="pw-hint">{strings.textScaleNote}</p>
        <div className="pw-setting-row">
          <label htmlFor="pw-setting-text-speed">{strings.textSpeed}</label>
          <select
            id="pw-setting-text-speed"
            value={dialogue.textSpeed}
            onChange={(event) =>
              dispatch({
                type: 'settings.setDialogue',
                patch: {
                  textSpeed: event.currentTarget
                    .value as DialogueTextSpeed,
                },
              })
            }
          >
            {DIALOGUE_TEXT_SPEEDS.map((speed) => (
              <option key={speed} value={speed}>
                {strings.textSpeeds[speed]}
              </option>
            ))}
          </select>
        </div>
        <div className="pw-setting-row">
          <label htmlFor="pw-setting-auto-advance">
            {strings.autoAdvance}
          </label>
          <select
            id="pw-setting-auto-advance"
            value={dialogue.autoAdvance}
            onChange={(event) =>
              dispatch({
                type: 'settings.setDialogue',
                patch: {
                  autoAdvance: event.currentTarget
                    .value as DialogueAutoAdvance,
                },
              })
            }
          >
            {DIALOGUE_AUTO_ADVANCE.map((cadence) => (
              <option key={cadence} value={cadence}>
                {strings.autoAdvances[cadence]}
              </option>
            ))}
          </select>
        </div>
        <div className="pw-setting-row">
          <label htmlFor="pw-setting-reduced-motion">
            {strings.reducedMotion}
          </label>
          <input
            id="pw-setting-reduced-motion"
            type="checkbox"
            checked={accessibility.reducedMotion}
            onChange={(event) =>
              dispatch({
                type: 'settings.setAccessibility',
                patch: { reducedMotion: event.currentTarget.checked },
              })
            }
          />
        </div>
        <div className="pw-setting-row">
          <label htmlFor="pw-setting-stronger-hints">
            {strings.strongerHints}
          </label>
          <input
            id="pw-setting-stronger-hints"
            type="checkbox"
            checked={accessibility.strongerHints}
            onChange={(event) =>
              dispatch({
                type: 'settings.setAccessibility',
                patch: { strongerHints: event.currentTarget.checked },
              })
            }
          />
        </div>
        <div className="pw-setting-row">
          <label htmlFor="pw-setting-tutorials">{strings.tutorialPrompts}</label>
          <input
            id="pw-setting-tutorials"
            type="checkbox"
            checked={tutorials.enabled}
            onChange={(event) =>
              dispatch({
                type: 'settings.setTutorials',
                patch: { enabled: event.currentTarget.checked },
              })
            }
          />
        </div>
        <div className="pw-setting-row">
          <button
            type="button"
            onClick={() => dispatch({ type: 'settings.resetTutorials' })}
          >
            {strings.resetTutorials}
          </button>
        </div>
      </section>
      <section
        className="pw-settings-section"
        data-settings-section="battle"
        aria-labelledby="pw-settings-battle"
      >
        <h2 id="pw-settings-battle">{strings.battleHeading}</h2>
        <div className="pw-setting-row">
          <label htmlFor="pw-setting-battle-style">{strings.battleStyle}</label>
          <select
            id="pw-setting-battle-style"
            value={battle.style}
            aria-describedby="pw-setting-battle-style-note"
            onChange={(event) =>
              dispatch({
                type: 'settings.setBattle',
                patch: {
                  style: event.currentTarget.value as (typeof BATTLE_STYLES)[number],
                },
              })
            }
          >
            {BATTLE_STYLES.map((style) => (
              <option key={style} value={style}>
                {strings.battleStyles[style]}
              </option>
            ))}
          </select>
        </div>
        <p id="pw-setting-battle-style-note" className="pw-hint">
          {strings.battleStyleNote}
        </p>
      </section>
      <section
        className="pw-settings-section"
        data-settings-section="offline"
        aria-labelledby="pw-settings-offline"
      >
        <h2 id="pw-settings-offline">{strings.offlineHeading}</h2>
        <p className="pw-hint">{strings.offlineNote}</p>
        <div data-settings-slot="offline">
          <OfflineContentPanel offline={offline} />
        </div>
        <div className="pw-setting-row">
          <button
            ref={downloadRef}
            type="button"
            onClick={() =>
              dispatch({
                type: 'menu.openScreen',
                screen: 'download-all-content',
              })
            }
          >
            {strings.offline.openScreen}
          </button>
        </div>
      </section>
      <p className="pw-hint">{strings.note}</p>
    </MenuFrame>
  );
}
