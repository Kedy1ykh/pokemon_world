import type { AppState } from '@pokeworld/application';
import type { SaveSlotSummary } from '@pokeworld/core';
import type { StarterCatalog } from '@pokeworld/application';
import { useEffect, useState, type ReactElement } from 'react';
import {
  completionMarkLabel,
  formatPlaytime,
  formatSavedAt,
  summaryLocationLabel,
} from './format';
import { UI_STRINGS, messageText } from './strings';

/** The current error/notice pair, rendered once above the active surface. */
export function StatusMessages({ state }: { state: AppState }): ReactElement {
  return (
    <div className="pw-messages" aria-live="polite">
      {state.error !== null && (
        <p role="alert" className="pw-error" data-message={state.error.code}>
          {messageText(state.error.code)}
        </p>
      )}
      {state.notice !== null && (
        <p
          role="status"
          className="pw-notice"
          data-message={state.notice.code}
        >
          {messageText(state.notice.code)}
        </p>
      )}
    </div>
  );
}

/**
 * The automatic slot labels (#25): player name, playtime, Pokédex count,
 * current location, last-saved time, and completion marks.
 */
export function SlotSummaryDetails({
  summary,
  catalog,
}: {
  summary: SaveSlotSummary;
  catalog: StarterCatalog;
}): ReactElement {
  const marks =
    summary.completionMarks.length === 0
      ? UI_STRINGS.saveList.noCompletionMarks
      : summary.completionMarks.map(completionMarkLabel).join(', ');
  return (
    <dl className="pw-slot-summary">
      <div>
        <dt>{UI_STRINGS.saveList.player}</dt>
        <dd>{summary.playerName}</dd>
      </div>
      <div>
        <dt>{UI_STRINGS.saveList.playtime}</dt>
        <dd>{formatPlaytime(summary.playtimeSeconds)}</dd>
      </div>
      <div>
        <dt>{UI_STRINGS.saveList.pokedex}</dt>
        <dd>{UI_STRINGS.saveList.caughtCount(summary.caughtCount)}</dd>
      </div>
      <div>
        <dt>{UI_STRINGS.saveList.location}</dt>
        <dd>{summaryLocationLabel(catalog, summary)}</dd>
      </div>
      <div>
        <dt>{UI_STRINGS.saveList.lastSaved}</dt>
        <dd>{formatSavedAt(summary.lastSavedAt)}</dd>
      </div>
      <div>
        <dt>{UI_STRINGS.saveList.completionMarks}</dt>
        <dd>{marks}</dd>
      </div>
    </dl>
  );
}

/** A small status line used where a write may still be saving or failed. */
export function SaveStatusLine({ state }: { state: AppState }): ReactElement | null {
  const [savedVisible, setSavedVisible] = useState(
    state.saveStatus === 'saved',
  );
  useEffect(() => {
    if (state.saveStatus !== 'saved') {
      setSavedVisible(false);
      return undefined;
    }
    setSavedVisible(true);
    const timer = setTimeout(() => setSavedVisible(false), 2000);
    return () => clearTimeout(timer);
  }, [state.saveStatus]);
  if (state.saveStatus === 'failed') {
    return (
      <p className="pw-save-status" role="status">
        {UI_STRINGS.world.saveFailed}
      </p>
    );
  }
  if (state.saveStatus === 'saving' || state.busy) {
    return (
      <p className="pw-save-status" role="status">
        {UI_STRINGS.saving}
      </p>
    );
  }
  if (state.saveStatus === 'saved' && savedVisible) {
    return (
      <p className="pw-save-status" role="status">
        {UI_STRINGS.saved}
      </p>
    );
  }
  return null;
}
