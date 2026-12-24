import { useRef, useState, type ReactElement } from 'react';
import {
  selectStarterCandidates,
  type StarterCandidateView,
  type StarterEvolutionNode,
} from '@pokeworld/application';
import { useFocusTrap } from './focus';
import { genderLabel, typeLabel } from './format';
import { UI_STRINGS } from './strings';
import type { CatalogScreenProps } from './types';

const STAT_ORDER = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'] as const;

function EvolutionBranch({
  node,
}: {
  readonly node: StarterEvolutionNode;
}): ReactElement {
  return (
    <li>
      <span className="pw-evolution-name">{node.name}</span>
      {node.via !== null && (
        <span className="pw-evolution-via"> — {node.via}</span>
      )}
      {node.evolutions.length > 0 && (
        <ul>
          {node.evolutions.map((child) => (
            <EvolutionBranch key={child.formKey} node={child} />
          ))}
        </ul>
      )}
    </li>
  );
}

function StarterCard({
  view,
  selected,
  disabled,
  onSelect,
}: {
  readonly view: StarterCandidateView;
  readonly selected: boolean;
  readonly disabled: boolean;
  readonly onSelect: () => void;
}): ReactElement {
  const radioId = `pw-starter-${view.speciesId}`;
  const detailsId = `${radioId}-details`;
  const evolutionHeadingId = `${radioId}-evolution`;
  return (
    <li className="pw-starter-card" data-species={view.speciesId}>
      <div className="pw-starter-head">
        {view.spriteUrl !== null ? (
          <img
            className="pw-starter-sprite"
            src={view.spriteUrl}
            alt={UI_STRINGS.starterSelect.spriteAlt(view.name)}
            width={96}
            height={96}
          />
        ) : (
          <span className="pw-starter-sprite-missing">
            {UI_STRINGS.starterSelect.noSprite}
          </span>
        )}
        <div className="pw-starter-identity">
          <h2>{view.name}</h2>
          <div className="pw-starter-roll">
            <input
              id={radioId}
              type="radio"
              name="starter"
              value={view.speciesId}
              checked={selected}
              disabled={disabled}
              aria-describedby={detailsId}
              onChange={onSelect}
            />
            <label htmlFor={radioId}>
              {UI_STRINGS.starterSelect.chooseCandidate(view.name)}
            </label>
          </div>
          <p className="pw-starter-meta">
            {UI_STRINGS.starterSelect.types}:{' '}
            {view.types.map(typeLabel).join(' / ')}
          </p>
          <p className="pw-starter-meta">
            {UI_STRINGS.starterSelect.ability}: {view.abilityName} ·{' '}
            {UI_STRINGS.starterSelect.nature}: {view.natureName} ·{' '}
            {UI_STRINGS.starterSelect.gender}:{' '}
            {genderLabel(view.candidate.gender)}
          </p>
        </div>
      </div>
      <div id={detailsId} className="pw-starter-details">
        <h3>{UI_STRINGS.starterSelect.baseStats}</h3>
        <dl className="pw-stats">
          {STAT_ORDER.map((stat) => (
            <div key={stat}>
              <dt>{UI_STRINGS.starterSelect.statLabels[stat]}</dt>
              <dd>{view.baseStats[stat]}</dd>
            </div>
          ))}
        </dl>
        <section aria-labelledby={evolutionHeadingId}>
          <h3 id={evolutionHeadingId}>
            {UI_STRINGS.starterSelect.evolution}
          </h3>
          {view.evolution.evolutions.length === 0 ? (
            <p className="pw-hint">{UI_STRINGS.starterSelect.noEvolution}</p>
          ) : (
            <ul className="pw-evolution-tree">
              {view.evolution.evolutions.map((branch) => (
                <EvolutionBranch key={branch.formKey} node={branch} />
              ))}
            </ul>
          )}
        </section>
        <details className="pw-moves">
          <summary>{UI_STRINGS.starterSelect.startingMoves}</summary>
          {view.startingMoves.length === 0 ? (
            <p className="pw-hint">
              {UI_STRINGS.starterSelect.noStartingMoves}
            </p>
          ) : (
            <ul>
              {view.startingMoves.map((move) => (
                <li key={move.moveId}>
                  {UI_STRINGS.starterSelect.moveLine(
                    move.name,
                    typeLabel(move.type),
                    move.pp,
                  )}
                </li>
              ))}
            </ul>
          )}
        </details>
      </div>
    </li>
  );
}

export function StarterSelectScreen({
  state,
  dispatch,
  catalog,
}: CatalogScreenProps): ReactElement {
  const containerRef = useRef<HTMLElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [selectedSpeciesId, setSelectedSpeciesId] = useState<string | null>(
    null,
  );
  const [nickname, setNickname] = useState('');
  useFocusTrap(containerRef, {
    onEscape: () => dispatch({ type: 'starter.back' }),
    initialFocus: () => headingRef.current,
  });
  const save = state.save;
  if (save === null) {
    return (
      <section
        ref={containerRef}
        className="pw-screen"
        aria-labelledby="pw-starter-heading"
      >
        <h1 id="pw-starter-heading" ref={headingRef} tabIndex={-1}>
          {UI_STRINGS.starterSelect.heading}
        </h1>
        <p role="status">{UI_STRINGS.loading}</p>
      </section>
    );
  }
  const views = selectStarterCandidates(state, catalog);
  const selectedView =
    selectedSpeciesId === null
      ? undefined
      : views.find((view) => view.speciesId === selectedSpeciesId);
  return (
    <section
      ref={containerRef}
      className="pw-screen pw-starter-select"
      aria-labelledby="pw-starter-heading"
    >
      <h1 id="pw-starter-heading" ref={headingRef} tabIndex={-1}>
        {UI_STRINGS.starterSelect.heading}
      </h1>
      <p className="pw-intro">{UI_STRINGS.starterSelect.intro}</p>
      <fieldset className="pw-starter-fieldset">
        <legend className="pw-visually-hidden">
          {UI_STRINGS.starterSelect.candidatesLegend}
        </legend>
        <ul className="pw-starter-list">
          {views.map((view) => (
            <StarterCard
              key={view.speciesId}
              view={view}
              selected={selectedSpeciesId === view.speciesId}
              disabled={state.busy}
              onSelect={() => setSelectedSpeciesId(view.speciesId)}
            />
          ))}
        </ul>
      </fieldset>
      <div className="pw-starter-confirm">
        <label htmlFor="pw-starter-nickname">
          {UI_STRINGS.starterSelect.nicknameLabel}
        </label>
        <input
          id="pw-starter-nickname"
          type="text"
          value={nickname}
          maxLength={12}
          autoComplete="off"
          spellCheck={false}
          aria-describedby="pw-starter-nickname-hint"
          disabled={state.busy}
          onChange={(event) => setNickname(event.currentTarget.value)}
        />
        <p id="pw-starter-nickname-hint" className="pw-hint">
          {UI_STRINGS.starterSelect.nicknameHint}
        </p>
        {selectedView !== undefined && (
          <p className="pw-selected" role="status">
            {UI_STRINGS.starterSelect.selected(selectedView.name)}
          </p>
        )}
        <p className="pw-hint">{UI_STRINGS.starterSelect.confirmNote}</p>
        {state.busy && (
          <p role="status" className="pw-save-status">
            {UI_STRINGS.saving}
          </p>
        )}
        <div className="pw-dialog-actions">
          <button
            type="button"
            className="pw-primary"
            disabled={state.busy || selectedSpeciesId === null}
            onClick={() => {
              if (selectedSpeciesId === null) return;
              dispatch({
                type: 'starter.confirm',
                speciesId: selectedSpeciesId,
                nickname,
              });
            }}
          >
            {UI_STRINGS.starterSelect.confirm}
          </button>
          <button
            type="button"
            disabled={state.busy}
            onClick={() => dispatch({ type: 'starter.back' })}
          >
            {UI_STRINGS.starterSelect.back}
          </button>
        </div>
      </div>
    </section>
  );
}
