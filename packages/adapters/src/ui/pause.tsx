import { useRef, type ReactElement } from 'react';
import {
  selectPauseEntries,
  type MenuScreen,
  type PauseEntryId,
} from '@pokeworld/application';
import { MenuFrame } from './menu-frame';
import { UI_STRINGS, menuReasonText } from './strings';
import { TutorialCallout } from './tutorial';
import type { MenuScreenProps } from './types';

const ENTRY_TARGETS: Readonly<
  Record<PauseEntryId | 'message-log' | 'credits', MenuScreen>
> = {
  party: 'party',
  pokedex: 'pokedex',
  bag: 'bag',
  storage: 'storage',
  map: 'map',
  journal: 'journal',
  save: 'save-menu',
  settings: 'settings',
  exit: 'exit-to-title',
  'message-log': 'message-log',
  credits: 'credits',
};

export function PauseScreen({
  state,
  dispatch,
  tutorial,
}: MenuScreenProps): ReactElement {
  const entries = selectPauseEntries(state);
  const labels = UI_STRINGS.menus.pause.entries;
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});
  const opener = entries.find(
    (entry) => ENTRY_TARGETS[entry.id] === state.menuReturnFocus,
  );
  return (
    <MenuFrame
      screen="pause"
      heading={UI_STRINGS.menus.pause.heading}
      dispatch={dispatch}
      initialFocus={() => refs.current[opener?.id ?? ''] ?? null}
    >
      {state.blockers.length > 0 && (
        <p className="pw-warning">{UI_STRINGS.menus.pause.blockerNote}</p>
      )}
      <TutorialCallout
        state={state}
        dispatch={dispatch}
        catalog={tutorial}
        surface="pause"
      />
      <ul className="pw-menu-list">
        {entries.map((entry) => (
          <li key={entry.id}>
            <button
              ref={(element) => {
                refs.current[entry.id] = element;
              }}
              type="button"
              disabled={!entry.available}
              aria-describedby={
                entry.available ? undefined : `pw-pause-${entry.id}-reason`
              }
              onClick={() =>
                dispatch({
                  type: 'menu.openScreen',
                  screen: ENTRY_TARGETS[entry.id],
                })
              }
            >
              {labels[entry.id]}
            </button>
            {!entry.available && entry.reason !== null && (
              <p id={`pw-pause-${entry.id}-reason`} className="pw-hint">
                {menuReasonText(entry.reason)}
              </p>
            )}
          </li>
        ))}
      </ul>
    </MenuFrame>
  );
}
