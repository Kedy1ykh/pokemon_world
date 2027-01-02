import { useRef, type ReactElement } from 'react';
import {
  creditsOfferPending,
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
 * The completion acknowledgement (#119). A newly completed track opens this
 * screen; it reads the save's completion marks and credits-seen flag, offers
 * the optional credits while they are unseen, and never closes the save.
 */
export function CertificateScreen({
  state,
  dispatch,
  pokedex,
  quests,
}: MenuScreenProps & { readonly quests?: QuestCatalog }): ReactElement {
  const copy = UI_STRINGS.menus.certificate;
  const creditsRef = useRef<HTMLButtonElement>(null);
  const view = selectCompletionView(state, {
    ...(pokedex === undefined ? {} : { pokedex }),
    ...(quests === undefined ? {} : { quests }),
  });
  const offerCredits =
    state.completionOffer || creditsOfferPending(state.save);

  return (
    <MenuFrame
      screen="certificate"
      heading={copy.heading}
      dispatch={dispatch}
      onBack={() => dispatch({ type: 'completion.leave' })}
      initialFocus={() =>
        state.menuReturnFocus === 'credits' ? creditsRef.current : null
      }
    >
      <p className="pw-intro">{copy.intro}</p>
      {state.save === null ? (
        <p className="pw-hint">{copy.noSave}</p>
      ) : (
        <>
          <section aria-labelledby="pw-certificate-tracks">
            <h2 id="pw-certificate-tracks">
              {UI_STRINGS.completion.tracksHeading}
            </h2>
            <CompletionTrackList tracks={view.tracks} />
            {!view.hasMarks && (
              <p className="pw-hint">{copy.noMarks}</p>
            )}
          </section>
          {view.stats !== null && (
            <section aria-labelledby="pw-certificate-journey">
              <h2 id="pw-certificate-journey">
                {UI_STRINGS.journey.heading}
              </h2>
              <JourneyStats stats={view.stats} />
            </section>
          )}
          <div className="pw-completion-actions">
            <button
              ref={creditsRef}
              type="button"
              onClick={() =>
                dispatch({ type: 'menu.openScreen', screen: 'credits' })
              }
            >
              {view.creditsSeen ? copy.replayCredits : copy.playCredits}
            </button>
            <button
              type="button"
              onClick={() => dispatch({ type: 'completion.leave' })}
            >
              {offerCredits ? copy.skipCredits : copy.continue}
            </button>
          </div>
          {offerCredits && (
            <p className="pw-hint">{copy.creditsOffer}</p>
          )}
        </>
      )}
    </MenuFrame>
  );
}
