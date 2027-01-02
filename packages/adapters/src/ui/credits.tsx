import type { ReactElement } from 'react';
import {
  selectCompletionView,
  type QuestCatalog,
} from '@pokeworld/application';
import {
  CompletionTrackList,
  JourneyStats,
} from './completion-parts';
import { MenuFrame } from './menu-frame';
import { UI_STRINGS } from './strings';
import type { MenuScreenProps } from './types';

/**
 * The shared optional credits roll (#119). It is reachable from the title and
 * the pause hub, is skippable, and closing it never closes the save. The roll
 * shows the journey facts accepted for #11; the full credits prose is authored
 * later without changing this screen's flow.
 */
export function CreditsScreen({
  state,
  dispatch,
  pokedex,
  quests,
}: MenuScreenProps & { readonly quests?: QuestCatalog }): ReactElement {
  const copy = UI_STRINGS.menus.credits;
  const view = selectCompletionView(state, {
    ...(pokedex === undefined ? {} : { pokedex }),
    ...(quests === undefined ? {} : { quests }),
  });
  return (
    <MenuFrame
      screen="credits"
      heading={copy.heading}
      dispatch={dispatch}
      onBack={() => dispatch({ type: 'completion.leave' })}
    >
      <p className="pw-intro">{copy.intro}</p>
      <section aria-labelledby="pw-credits-acknowledgements">
        <h2 id="pw-credits-acknowledgements">
          {copy.acknowledgementsHeading}
        </h2>
        {copy.acknowledgements.map((line) => (
          <p key={line} className="pw-credits-line">
            {line}
          </p>
        ))}
      </section>
      {view.stats === null ? (
        <p className="pw-hint">{copy.noSave}</p>
      ) : (
        <>
          <section aria-labelledby="pw-credits-journey">
            <h2 id="pw-credits-journey">{UI_STRINGS.journey.heading}</h2>
            <JourneyStats stats={view.stats} />
          </section>
          <section aria-labelledby="pw-credits-tracks">
            <h2 id="pw-credits-tracks">
              {UI_STRINGS.completion.tracksHeading}
            </h2>
            <CompletionTrackList tracks={view.tracks} />
          </section>
        </>
      )}
      <p className="pw-credits-closing">{copy.closing}</p>
      <div className="pw-completion-actions">
        <button
          type="button"
          onClick={() => dispatch({ type: 'completion.leave' })}
        >
          {copy.skip}
        </button>
      </div>
    </MenuFrame>
  );
}
