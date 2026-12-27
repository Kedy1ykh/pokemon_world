import { useRef, type ReactElement } from 'react';
import { selectChosenStarterName } from '@pokeworld/application';
import { useFocusTrap } from './focus';
import { SaveStatusLine } from './parts';
import { UI_STRINGS } from './strings';
import type { CatalogScreenProps } from './types';

/**
 * The new-game intro that follows the starter handoff and precedes free
 * movement. It is the last onboarding screen: the handoff dialogue has
 * already presented the Archivist, the starter, and the starter kit.
 */
export function IntroScreen({
  state,
  dispatch,
  catalog,
}: CatalogScreenProps): ReactElement {
  const containerRef = useRef<HTMLElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  useFocusTrap(containerRef, {
    active: !state.messageLog.open,
    onEscape: () => dispatch({ type: 'title.open' }),
    initialFocus: () => headingRef.current,
  });
  const starterName = selectChosenStarterName(state, catalog);
  const canBegin =
    !state.busy &&
    state.pendingWrite === null &&
    state.save !== null &&
    state.save.chosenStarter !== null;
  return (
    <section
      ref={containerRef}
      className="pw-screen pw-intro-screen"
      aria-labelledby="pw-intro-heading"
      data-base-screen="intro"
    >
      <h1 id="pw-intro-heading" ref={headingRef} tabIndex={-1}>
        {UI_STRINGS.intro.heading}
      </h1>
      <p className="pw-intro">{UI_STRINGS.intro.body}</p>
      {starterName !== null && (
        <p className="pw-chosen-starter">
          {UI_STRINGS.handoff.chosenStarter}: <strong>{starterName}</strong>
        </p>
      )}
      <p className="pw-hint">{UI_STRINGS.intro.tutorialNote}</p>
      <SaveStatusLine state={state} />
      <div className="pw-dialog-actions">
        <button
          type="button"
          className="pw-primary"
          disabled={!canBegin}
          onClick={() => dispatch({ type: 'world.enter' })}
        >
          {UI_STRINGS.intro.begin}
        </button>
        <button
          type="button"
          disabled={state.busy}
          onClick={() => dispatch({ type: 'title.open' })}
        >
          {UI_STRINGS.handoff.backToTitle}
        </button>
      </div>
    </section>
  );
}
