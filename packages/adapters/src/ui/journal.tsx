import { useState, type ReactElement } from 'react';
import { JOURNAL_CATEGORIES, type JournalCategory } from '@pokeworld/core';
import {
  selectAccessibilitySettings,
  selectJournalView,
  type QuestCatalog,
} from '@pokeworld/application';
import { MenuFrame } from './menu-frame';
import { UI_STRINGS } from './strings';
import type { MenuScreenProps } from './types';

/**
 * The discovered-entry Journal (#42/#82). It is a projection of saved quests
 * and flags: no available-quest list, accept/decline modal, marker, tracker or
 * waypoint. Category filters are ordinary pressed buttons so the screen stays
 * keyboard-complete inside the shared focus trap.
 */
export function JournalScreen({
  state,
  dispatch,
  quests,
}: MenuScreenProps & { readonly quests?: QuestCatalog }): ReactElement {
  const [filter, setFilter] = useState<JournalCategory | 'all'>('all');
  const copy = UI_STRINGS.menus.journal;
  const strongerHints = selectAccessibilitySettings(state).strongerHints;
  const view = quests === undefined ? null : selectJournalView(state, quests);
  const entries = view?.entries ?? [];
  const countFor = (category: JournalCategory): number =>
    entries.filter((entry) => entry.category === category).length;
  const shown =
    filter === 'all'
      ? entries
      : entries.filter((entry) => entry.category === filter);
  return (
    <MenuFrame screen="journal" heading={copy.heading} dispatch={dispatch}>
      <div
        className="pw-journal-filters"
        role="group"
        aria-label={copy.filtersLabel}
      >
        <button
          type="button"
          aria-pressed={filter === 'all'}
          onClick={() => setFilter('all')}
        >
          {copy.all} ({entries.length})
        </button>
        {JOURNAL_CATEGORIES.map((category) => (
          <button
            key={category}
            type="button"
            aria-pressed={filter === category}
            disabled={countFor(category) === 0}
            onClick={() => setFilter(category)}
          >
            {copy.categories[category]} ({countFor(category)})
          </button>
        ))}
      </div>
      {shown.length === 0 ? (
        <p className="pw-hint">
          {filter === 'all' ? copy.empty : copy.emptyCategory}
        </p>
      ) : (
        <ul className="pw-journal-list">
          {shown.map((entry) => (
            <li
              key={`${entry.kind}-${entry.id}`}
              className="pw-journal-entry"
              data-journal-id={entry.id}
            >
              {entry.kind === 'quest' ? (
                <>
                  <h2 className="pw-journal-title">
                    {entry.title}{' '}
                    <span className="pw-journal-status">
                      {copy.status[entry.status]}
                    </span>
                  </h2>
                  <p className="pw-journal-category">
                    {copy.categories[entry.category]}
                  </p>
                  <p>{entry.prose}</p>
                  <p className="pw-journal-beat">
                    <strong>{entry.beatTitle}</strong> — {entry.beatGoal}
                  </p>
                  {entry.beatJournalLead === undefined ? null : (
                    <p>{entry.beatJournalLead}</p>
                  )}
                  <h3>{copy.objectives}</h3>
                  <ul className="pw-journal-objectives">
                    {entry.objectives.map((objective) => {
                      const hint =
                        strongerHints &&
                        entry.status === 'active' &&
                        !objective.done
                          ? objective.assistHint
                          : undefined;
                      return (
                        <li
                          key={objective.id}
                          className={
                            objective.done
                              ? 'pw-journal-objective pw-journal-objective--done'
                              : 'pw-journal-objective'
                          }
                        >
                          {objective.done ? copy.done : copy.open} —{' '}
                          {objective.text}
                          {objective.target === undefined
                            ? null
                            : ` ${copy.progress(objective.current ?? 0, objective.target)}`}
                          {hint === undefined ? null : (
                            <p
                              className="pw-journal-assist-hint"
                              data-journal-assist-hint="true"
                            >
                              <strong>{copy.hintLabel}</strong> {hint}
                            </p>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </>
              ) : (
                <>
                  <h2 className="pw-journal-title">{entry.title}</h2>
                  <p>{entry.prose}</p>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </MenuFrame>
  );
}
