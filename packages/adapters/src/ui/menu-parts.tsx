import type { ReactElement } from 'react';
import type { MenuCatalog, MenuMonView } from '@pokeworld/application';
import { UI_STRINGS } from './strings';

function statusLabel(view: MenuMonView): string {
  return UI_STRINGS.menus.party.statusLabels[view.status] ?? view.status;
}

/** Decorative T0 item icon from the shared 8x4 sheet. */
export function ItemIcon({
  itemId,
  menu,
}: {
  readonly itemId: string;
  readonly menu?: MenuCatalog;
}): ReactElement | null {
  const url = menu?.itemIconUrl ?? null;
  const cell = menu?.itemIconCells[itemId];
  if (url === null || cell === undefined) return null;
  const column = cell % 8;
  const row = Math.floor(cell / 8);
  return (
    <span
      className="pw-item-icon"
      aria-hidden="true"
      style={{
        backgroundImage: `url("${url}")`,
        backgroundPosition: `${-column * 32}px ${-row * 32}px`,
      }}
    />
  );
}

/** The shared Party/Storage Pokémon summary: stats, types, item, status, EXP. */
export function MonSummary({ view }: { view: MenuMonView }): ReactElement {
  const stats = view.stats;
  return (
    <>
      {view.spriteUrl !== null && (
        <img
          className="pw-mon-sprite"
          src={view.spriteUrl}
          alt={UI_STRINGS.menus.party.spriteAlt(view.name)}
        />
      )}
      <dl className="pw-mon-summary">
      <div>
        <dt>{UI_STRINGS.menus.party.level(view.level)}</dt>
        <dd>
          {UI_STRINGS.menus.party.hp} {view.currentHp}
          {view.maxHp === null ? '' : `/${view.maxHp}`}
        </dd>
      </div>
      <div>
        <dt>{UI_STRINGS.menus.party.types}</dt>
        <dd>{view.types.join(' / ') || UI_STRINGS.menus.party.none}</dd>
      </div>
      <div>
        <dt>{UI_STRINGS.menus.party.ability}</dt>
        <dd>{view.abilityName}</dd>
      </div>
      <div>
        <dt>{UI_STRINGS.menus.party.nature}</dt>
        <dd>{view.natureName}</dd>
      </div>
      <div>
        <dt>{UI_STRINGS.menus.party.heldItem}</dt>
        <dd>{view.heldItemName ?? UI_STRINGS.menus.party.none}</dd>
      </div>
      <div>
        <dt>{UI_STRINGS.menus.party.status}</dt>
        <dd>{statusLabel(view)}</dd>
      </div>
      <div>
        <dt>{UI_STRINGS.menus.party.friendship}</dt>
        <dd>{view.friendship}</dd>
      </div>
      <div>
        <dt>{UI_STRINGS.menus.party.experience}</dt>
        <dd>{view.experience}</dd>
      </div>
      {stats !== null && (
        <div>
          <dt>{UI_STRINGS.menus.party.stats}</dt>
          <dd>
            {UI_STRINGS.menus.party.statLabels.atk} {stats.atk} ·{' '}
            {UI_STRINGS.menus.party.statLabels.def} {stats.def} ·{' '}
            {UI_STRINGS.menus.party.statLabels.spa} {stats.spa} ·{' '}
            {UI_STRINGS.menus.party.statLabels.spd} {stats.spd} ·{' '}
            {UI_STRINGS.menus.party.statLabels.spe} {stats.spe}
          </dd>
        </div>
      )}
      </dl>
    </>
  );
}
