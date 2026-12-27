import { useRef, type ReactElement } from 'react';
import { selectChosenStarterName } from '@pokeworld/application';
import { useFocusTrap } from './focus';
import { SaveStatusLine } from './parts';
import { UI_STRINGS } from './strings';
import type { CatalogScreenProps } from './types';

function speciesName(
  catalog: CatalogScreenProps['catalog'],
  speciesId: string,
): string {
  return catalog.speciesById[speciesId]?.name ?? speciesId;
}

/**
 * The real new-game handoff. The Archivist's script and Cobb's kit are
 * content; this screen only presents the stored roll, the chosen starter,
 * Wren's separately rolled partner, and the saved handoff state.
 */
export function HandoffScreen({
  state,
  dispatch,
  catalog,
}: CatalogScreenProps): ReactElement {
  const containerRef = useRef<HTMLElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const dialogueActive = state.dialogue !== null;
  useFocusTrap(containerRef, {
    active: !dialogueActive && !state.messageLog.open,
    onEscape: () => dispatch({ type: 'title.open' }),
    initialFocus: () => headingRef.current,
  });
  const starterName = selectChosenStarterName(state, catalog);
  const save = state.save;
  const chosenSpeciesId = save?.chosenStarter?.speciesId ?? null;
  const rival = save?.rivalStarter ?? null;
  const rivalName =
    rival === null ? null : speciesName(catalog, rival.speciesId);
  const failed =
    state.saveStatus === 'failed' && state.pendingWrite !== null;
  const dialogueFailed =
    state.error?.code === 'error.dialogue-failed' &&
    state.handoffStage === 'ready' &&
    !state.busy;
  const canContinue =
    state.handoffStage === 'ready' &&
    state.dialogue === null &&
    !state.busy &&
    state.pendingWrite === null &&
    !dialogueFailed;

  return (
    <section
      ref={containerRef}
      className="pw-screen pw-handoff"
      aria-labelledby="pw-handoff-heading"
      data-handoff-stage={state.handoffStage}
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
      {save !== null && (
        <section
          className="pw-handoff-summary"
          aria-label={UI_STRINGS.handoff.summaryLabel}
        >
          <h2>{UI_STRINGS.handoff.rolledCompanions}</h2>
          <ul className="pw-handoff-roll">
            {save.starterRoll.candidates.map((candidate) => (
              <li
                key={candidate.speciesId}
                data-candidate-species={candidate.speciesId}
                data-chosen={
                  candidate.speciesId === chosenSpeciesId ? 'true' : 'false'
                }
              >
                {speciesName(catalog, candidate.speciesId)}
                {candidate.speciesId === chosenSpeciesId && (
                  <span className="pw-handoff-chosen-badge">
                    {UI_STRINGS.handoff.chosenBadge}
                  </span>
                )}
              </li>
            ))}
          </ul>
          {rivalName !== null && (
            <p className="pw-handoff-rival" data-rival-species={rival?.speciesId}>
              <span>{UI_STRINGS.handoff.rivalStarter}:</span>{' '}
              <strong>{rivalName}</strong>
            </p>
          )}
        </section>
      )}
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
      {state.handoffStage === 'dialogue' && !dialogueActive && (
        <p className="pw-hint" role="status">
          {UI_STRINGS.handoff.dialogueLoading}
        </p>
      )}
      <div className="pw-dialog-actions">
        {dialogueFailed && (
          <button
            type="button"
            className="pw-primary"
            disabled={state.busy}
            onClick={() => dispatch({ type: 'handoff.begin' })}
          >
            {UI_STRINGS.retry}
          </button>
        )}
        <button
          type="button"
          className="pw-primary"
          disabled={!canContinue}
          onClick={() => dispatch({ type: 'intro.begin' })}
        >
          {UI_STRINGS.handoff.continue}
        </button>
        <button
          type="button"
          disabled={state.busy || dialogueActive}
          onClick={() => dispatch({ type: 'title.open' })}
        >
          {UI_STRINGS.handoff.backToTitle}
        </button>
      </div>
    </section>
  );
}
