import { useState, type KeyboardEvent, type ReactElement } from 'react';
import { TYPE_IDS } from '@pokeworld/core';
import {
  DEFAULT_POKEDEX_FILTERS,
  POKEDEX_CATEGORIES,
  POKEDEX_STATUS_FILTERS,
  pokedexNumberLabel,
  selectPokedexDetailView,
  selectPokedexIndexView,
  selectPokedexVariantChecklist,
  type PokedexCatalog,
  type PokedexCategory,
  type PokedexFilters,
  type PokedexStatusFilter,
} from '@pokeworld/application';
import type { TypeId } from '@pokeworld/core';
import { MenuFrame } from './menu-frame';
import { UI_STRINGS } from './strings';
import type { MenuScreenProps } from './types';

function typeName(type: string): string {
  return (
    UI_STRINGS.battle.types[type as keyof typeof UI_STRINGS.battle.types] ??
    type
  );
}

function categoryName(category: PokedexCategory): string {
  return UI_STRINGS.menus.pokedex.categories[category] ?? category;
}

function formKindName(kind: string): string {
  return UI_STRINGS.menus.pokedex.formKinds[kind] ?? kind;
}

function entryStatusKey(entry: {
  readonly seen: boolean;
  readonly caught: boolean;
}): 'caught' | 'seen' | 'unseen' {
  return entry.caught ? 'caught' : entry.seen ? 'seen' : 'unseen';
}

function moveEntryFocus(event: KeyboardEvent<HTMLElement>): void {
  const offsets: Readonly<Record<string, number>> = {
    ArrowDown: 1,
    ArrowRight: 1,
    ArrowUp: -1,
    ArrowLeft: -1,
  };
  const offset = offsets[event.key];
  if (offset === undefined) return;
  const buttons = Array.from(
    event.currentTarget.querySelectorAll<HTMLButtonElement>(
      '[data-pokedex-entry]',
    ),
  );
  const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
  const target = buttons[index + offset];
  if (target === undefined) return;
  event.preventDefault();
  target.focus();
}

function PokedexSprite({
  url,
  name,
  className,
}: {
  readonly url: string | null;
  readonly name: string;
  readonly className: string;
}): ReactElement {
  const copy = UI_STRINGS.menus.pokedex;
  if (url !== null) {
    return (
      <img
        className={className}
        src={url}
        alt={copy.spriteAlt(name)}
      />
    );
  }
  return (
    <span
      className={`${className} pw-pokedex-sprite-fallback`}
      role="img"
      aria-label={copy.spriteAlt(name)}
    >
      {UI_STRINGS.starterSelect.noSprite}
    </span>
  );
}

export function PokedexScreen({
  state,
  dispatch,
  menu,
  pokedex,
}: MenuScreenProps & { readonly pokedex?: PokedexCatalog }): ReactElement {
  const copy = UI_STRINGS.menus.pokedex;
  const [filters, setFilters] = useState<PokedexFilters>(
    DEFAULT_POKEDEX_FILTERS,
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);

  if (pokedex === undefined) {
    return (
      <MenuFrame screen="pokedex" heading={copy.heading} dispatch={dispatch}>
        <p className="pw-hint">{copy.unavailable}</p>
      </MenuFrame>
    );
  }

  const index = selectPokedexIndexView(state, pokedex, menu, filters);
  const detail =
    selectedId === null
      ? null
      : selectPokedexDetailView(state, pokedex, menu, selectedId);
  const checklist = selectPokedexVariantChecklist(state, pokedex);
  const generations = [
    ...new Set(pokedex.species.map((species) => species.generation)),
  ].sort((left, right) => left - right);

  return (
    <MenuFrame screen="pokedex" heading={copy.heading} dispatch={dispatch}>
      <div className="pw-pokedex-top">
        <p className="pw-pokedex-count" role="status">
          {copy.count(index.caught, index.total, index.seen)}
        </p>
        <label className="pw-pokedex-search">
          {copy.searchLabel}
          <input
            type="search"
            value={filters.query}
            placeholder={copy.searchPlaceholder}
            onChange={(event) =>
              setFilters({ ...filters, query: event.target.value })
            }
          />
        </label>
      </div>
      <div
        className="pw-pokedex-filters"
        role="group"
        aria-label={copy.filtersLabel}
      >
        <label>
          {copy.statusLabel}
          <select
            value={filters.status}
            onChange={(event) =>
              setFilters({
                ...filters,
                status: event.target.value as PokedexStatusFilter,
              })
            }
          >
            {POKEDEX_STATUS_FILTERS.map((status) => (
              <option key={status} value={status}>
                {copy.statuses[status]}
              </option>
            ))}
          </select>
        </label>
        <label>
          {copy.typeLabel}
          <select
            value={filters.type}
            onChange={(event) =>
              setFilters({
                ...filters,
                type: event.target.value as TypeId | 'all',
              })
            }
          >
            <option value="all">{copy.allTypes}</option>
            {TYPE_IDS.map((type) => (
              <option key={type} value={type}>
                {typeName(type)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {copy.generationLabel}
          <select
            value={filters.generation === 'all' ? 'all' : String(filters.generation)}
            onChange={(event) =>
              setFilters({
                ...filters,
                generation:
                  event.target.value === 'all'
                    ? 'all'
                    : Number(event.target.value),
              })
            }
          >
            <option value="all">{copy.allGenerations}</option>
            {generations.map((generation) => (
              <option key={generation} value={String(generation)}>
                {copy.generationName(generation)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {copy.categoryLabel}
          <select
            value={filters.category}
            onChange={(event) =>
              setFilters({
                ...filters,
                category: event.target.value as PokedexCategory | 'all',
              })
            }
          >
            <option value="all">{copy.allCategories}</option>
            {POKEDEX_CATEGORIES.map((category) => (
              <option key={category} value={category}>
                {copy.categories[category]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="pw-pokedex-results">{copy.results(index.shown, index.total)}</p>
      <div className="pw-pokedex-layout">
        <section
          className="pw-pokedex-entries"
          aria-labelledby="pw-pokedex-entries-heading"
        >
          <h2 id="pw-pokedex-entries-heading">{copy.entriesHeading}</h2>
          {index.entries.length === 0 ? (
            <p className="pw-hint">{copy.empty}</p>
          ) : (
            <ul
              className="pw-pokedex-list"
              aria-label={copy.entriesLabel}
              onKeyDown={moveEntryFocus}
            >
              {index.entries.map((entry, position) => {
                const statusKey = entryStatusKey(entry);
                return (
                  <li key={entry.id}>
                    <button
                      type="button"
                      className="pw-pokedex-entry"
                      data-pokedex-entry={entry.id}
                      data-dex-number={entry.dexNumber}
                      data-entry-status={statusKey}
                      aria-pressed={selectedId === entry.id}
                      tabIndex={position === 0 || selectedId === entry.id ? 0 : -1}
                      onClick={() => setSelectedId(entry.id)}
                    >
                      <PokedexSprite
                        url={entry.spriteUrl}
                        name={entry.name}
                        className="pw-pokedex-sprite"
                      />
                      <span className="pw-pokedex-number">
                        {entry.numberLabel}
                      </span>
                      <span className="pw-pokedex-name">{entry.name}</span>
                      <span className="pw-pokedex-status">
                        {copy.entryStatuses[statusKey]}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
        <section
          className="pw-pokedex-detail"
          aria-labelledby="pw-pokedex-detail-heading"
        >
          <h2 id="pw-pokedex-detail-heading">{copy.detailHeading}</h2>
          {detail === null ? (
            <p className="pw-hint">{copy.selectPrompt}</p>
          ) : (
            <>
              <div className="pw-pokedex-detail-head">
                <PokedexSprite
                  url={detail.spriteUrl}
                  name={detail.name}
                  className="pw-pokedex-sprite"
                />
                <h3>
                  {detail.numberLabel} {detail.name}
                </h3>
              </div>
              <h4>{copy.identityHeading}</h4>
              <dl className="pw-pokedex-identity" data-pokedex-identity>
                <div>
                  <dt>{copy.numberLabel}</dt>
                  <dd>{detail.numberLabel}</dd>
                </div>
                <div>
                  <dt>{copy.nameLabel}</dt>
                  <dd>{detail.name}</dd>
                </div>
                <div>
                  <dt>{copy.generationLabelShort}</dt>
                  <dd>{detail.generation}</dd>
                </div>
                <div>
                  <dt>{copy.categoryLabelShort}</dt>
                  <dd>{categoryName(detail.category)}</dd>
                </div>
                <div>
                  <dt>{copy.statusLabelShort}</dt>
                  <dd>{copy.entryStatuses[entryStatusKey(detail)]}</dd>
                </div>
                <div>
                  <dt>{copy.typesLabel}</dt>
                  <dd>{detail.types.map(typeName).join(' / ')}</dd>
                </div>
              </dl>
              <h4>{copy.statsHeading}</h4>
              <dl className="pw-pokedex-stats">
                {(
                  [
                    ['hp', detail.baseStats.hp],
                    ['atk', detail.baseStats.atk],
                    ['def', detail.baseStats.def],
                    ['spa', detail.baseStats.spa],
                    ['spd', detail.baseStats.spd],
                    ['spe', detail.baseStats.spe],
                  ] as const
                ).map(([stat, value]) => (
                  <div key={stat}>
                    <dt>{UI_STRINGS.menus.party.statLabels[stat]}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
              <h4>{copy.abilitiesHeading}</h4>
              <ul className="pw-pokedex-abilities">
                {detail.abilities.map((ability) => (
                  <li key={ability.id}>
                    <span>{ability.name}</span>
                    {ability.hidden && (
                      <span className="pw-pokedex-hidden">
                        {copy.hiddenAbility}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
              <h4>{copy.evolutionHeading}</h4>
              {detail.preEvolutions.length === 0 &&
              detail.evolutions.length === 0 ? (
                <p className="pw-hint">{copy.noEvolution}</p>
              ) : (
                <>
                  {detail.preEvolutions.length > 0 && (
                    <>
                      <h5>{copy.evolvesFrom}</h5>
                      <ul className="pw-pokedex-evolutions">
                        {detail.preEvolutions.map((evolution) => (
                          <li key={`from-${evolution.id}`}>
                            {evolution.sourceLabel} — {evolution.designText}
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                  {detail.evolutions.length > 0 && (
                    <>
                      <h5>{copy.evolvesInto}</h5>
                      <ul className="pw-pokedex-evolutions">
                        {detail.evolutions.map((evolution) => (
                          <li key={`into-${evolution.id}`}>
                            {evolution.targetLabel} — {evolution.designText}
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                </>
              )}
              <h4>{copy.formsHeading}</h4>
              <p className="pw-hint">{copy.formsNote(index.total)}</p>
              <ul className="pw-pokedex-forms">
                {detail.forms.map((form) => (
                  <li
                    key={form.key}
                    data-pokedex-form={form.key}
                    data-form-kind={form.kind}
                  >
                    <PokedexSprite
                      url={form.spriteUrl}
                      name={form.label}
                      className="pw-pokedex-sprite"
                    />
                    <strong>{form.label}</strong>
                    <span>{formKindName(form.kind)}</span>
                    {form.variantFlag && (
                      <span className="pw-pokedex-tag">{copy.variantFlagTag}</span>
                    )}
                    {form.kind === 'battle' && (
                      <span className="pw-pokedex-tag">{copy.battleFormTag}</span>
                    )}
                    <span>{form.types.map(typeName).join(' / ')}</span>
                    <span>
                      {form.abilities
                        .map((ability) => ability.name)
                        .join(' / ')}
                    </span>
                    {form.variantFlag && (
                      <span>
                        {form.obtainedVariantFlag
                          ? copy.variantObtained
                          : copy.variantMissing}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
              <h4>{copy.speciesVariantsHeading}</h4>
              {detail.variantFlags.length === 0 ? (
                <p className="pw-hint">{copy.noVariantForms}</p>
              ) : (
                <ul className="pw-pokedex-variants" data-pokedex-species-variants>
                  {detail.variantFlags.map((variant) => (
                    <li
                      key={variant.formKey}
                      data-variant-flag={variant.formKey}
                      data-obtained={variant.obtained ? 'true' : 'false'}
                    >
                      <span>{variant.label}</span>
                      <span>{formKindName(variant.kind)}</span>
                      <span>
                        {variant.obtained
                          ? copy.variantObtained
                          : copy.variantMissing}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </section>
      </div>
      <section
        className="pw-pokedex-checklist"
        aria-labelledby="pw-pokedex-checklist-heading"
      >
        <h2 id="pw-pokedex-checklist-heading">
          {copy.checklistHeading(checklist.obtained, checklist.total)}
        </h2>
        <p className="pw-hint">{copy.checklistNote(index.total)}</p>
        <ul className="pw-pokedex-variant-grid" data-pokedex-variant-checklist>
          {checklist.items.map((item) => (
            <li
              key={item.formKey}
              data-variant-flag={item.formKey}
              data-obtained={item.obtained ? 'true' : 'false'}
            >
              <span className="pw-pokedex-number">
                {pokedexNumberLabel(item.dexNumber)}
              </span>
              <span>
                {item.speciesName} — {item.formLabel}
              </span>
              <span>{formKindName(item.kind)}</span>
              <span>
                {item.obtained ? copy.variantObtained : copy.variantMissing}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </MenuFrame>
  );
}
