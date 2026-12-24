import type { ReactElement } from 'react';
import type { AudioChannel } from '@pokeworld/application';
import { MenuFrame } from './menu-frame';
import { UI_STRINGS } from './strings';
import type { MenuScreenProps } from './types';

const CHANNELS: readonly { readonly channel: AudioChannel; readonly label: string }[] = [
  { channel: 'music', label: UI_STRINGS.menus.settings.music },
  { channel: 'sfx', label: UI_STRINGS.menus.settings.sfx },
  { channel: 'cries', label: UI_STRINGS.menus.settings.cries },
];

export function SettingsScreen({
  state,
  dispatch,
}: MenuScreenProps): ReactElement {
  const strings = UI_STRINGS.menus.settings;
  const audio = state.deviceSettings.audio;
  return (
    <MenuFrame
      screen="settings"
      heading={strings.heading}
      dispatch={dispatch}
    >
      <section>
        <h2>{strings.audioHeading}</h2>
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
        <p className="pw-hint">{strings.note}</p>
      </section>
    </MenuFrame>
  );
}
