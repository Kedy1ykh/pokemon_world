import type { ReactElement } from 'react';
import { BATTLE_STYLES } from '@pokeworld/core';
import {
  DIALOGUE_AUTO_ADVANCE,
  DIALOGUE_TEXT_SPEEDS,
  TEXT_SCALES,
  selectAccessibilitySettings,
  selectBattleSettings,
  selectTutorialSettings,
  type AudioChannel,
  type DialogueAutoAdvance,
  type DialogueTextSpeed,
  type TextScale,
} from '@pokeworld/application';
import { MenuFrame } from './menu-frame';
import { UI_STRINGS } from './strings';
import type { MenuScreenProps } from './types';

const CHANNELS: readonly { readonly channel: AudioChannel; readonly label: string }[] = [
  { channel: 'music', label: UI_STRINGS.menus.settings.music },
  { channel: 'sfx', label: UI_STRINGS.menus.settings.sfx },
  { channel: 'cries', label: UI_STRINGS.menus.settings.cries },
];

/**
 * Shell for a Settings section owned by a later ticket: heading, note, and an
 * empty integration slot. M2-18 fills the Controls slot with the remapping
 * editor; M2-19 fills the Offline slot with download and cache actions.
 */
function SettingsPlaceholderSection({
  section,
  heading,
  note,
}: {
  readonly section: 'controls' | 'offline';
  readonly heading: string;
  readonly note: string;
}): ReactElement {
  return (
    <section
      className="pw-settings-section"
      data-settings-section={section}
      aria-labelledby={`pw-settings-${section}`}
    >
      <h2 id={`pw-settings-${section}`}>{heading}</h2>
      <p className="pw-hint">{note}</p>
      <div data-settings-slot={section} />
    </section>
  );
}

export function SettingsScreen({
  state,
  dispatch,
}: MenuScreenProps): ReactElement {
  const strings = UI_STRINGS.menus.settings;
  const { audio, dialogue } = state.deviceSettings;
  const accessibility = selectAccessibilitySettings(state);
  const tutorials = selectTutorialSettings(state);
  const battle = selectBattleSettings(state);
  return (
    <MenuFrame
      screen="settings"
      heading={strings.heading}
      dispatch={dispatch}
    >
      <SettingsPlaceholderSection
        section="controls"
        heading={strings.controlsHeading}
        note={strings.controlsNote}
      />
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
      <SettingsPlaceholderSection
        section="offline"
        heading={strings.offlineHeading}
        note={strings.offlineNote}
      />
      <p className="pw-hint">{strings.note}</p>
    </MenuFrame>
  );
}
