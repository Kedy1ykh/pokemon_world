import { useRef, type ReactElement } from 'react';
import { selectChosenStarterName } from '@pokeworld/application';
import { useFocusTrap } from './focus';
import { SaveStatusLine } from './parts';
import { UI_STRINGS } from './strings';
import type { CatalogScreenProps } from './types';

/**
 * The clean saved route after the starter is committed. Ticket #73 replaces
 * this surface with the Archivist handoff, intro, kit, and Pokédex; #71 only
 * guarantees the committed save and this continuation point.
 */
export function HandoffScreen({
  state,
  dispatch,
  catalog,
}: CatalogScreenProps): ReactElement {
  const containerRef = useRef<HTMLElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  useFocusTrap(containerRef, {
    onEscape: () => dispatch({ type: 'title.open' }),
    initialFocus: () => headingRef.current,
  });
  const starterName = selectChosenStarterName(state, catalog);
  const failed =
    state.saveStatus === 'failed' && state.pendingWrite !== null;
  return (
    <section
      ref={containerRef}
      className="pw-screen pw-handoff"
      aria-labelledby="pw-handoff-heading"
    >
      <h1 id="pw-handoff-heading" ref={headingRef} tabIndex={-1}>
        {UI_STRINGS.handoff.heading}
      </h1>
      {starterName !== null && (
        <p className="pw-chosen-starter">
          {UI_STRINGS.handoff.chosenStarter}: <strong>{starterName}</strong>
        </p>
      )}
      <p className="pw-intro">{UI_STRINGS.handoff.body}</p>
      {failed ? (
        <>
          <p className="pw-warning">{UI_STRINGS.handoff.notSaved}</p>
          <button
            type="button"
            className="pw-primary"
            disabled={state.busy}
            onClick={() => dispatch({ type: 'save.retryPending' })}
          >
            {UI_STRINGS.retry}
          </button>
        </>
      ) : (
        <SaveStatusLine state={state} />
      )}
      <div className="pw-dialog-actions">
        <button
          type="button"
          className="pw-primary"
          disabled={state.busy || state.pendingWrite !== null}
          onClick={() => dispatch({ type: 'world.enter' })}
        >
          {UI_STRINGS.handoff.enterWorld}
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
