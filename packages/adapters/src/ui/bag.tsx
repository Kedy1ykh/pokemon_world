import { useState, type ReactElement } from 'react';
import {
  selectBagView,
  selectPartyView,
  type BagItemView,
  type BagCategoryId,
} from '@pokeworld/application';
import { MenuFrame } from './menu-frame';
import { ItemIcon } from './menu-parts';
import { UI_STRINGS, menuReasonText } from './strings';
import type { MenuScreenProps } from './types';

type Tray =
  | { readonly kind: 'use'; readonly itemId: string }
  | { readonly kind: 'give'; readonly itemId: string }
  | { readonly kind: 'toss'; readonly itemId: string; readonly quantity: number }
  | null;

function reasonId(itemId: string, action: string): string {
  return `pw-bag-${action}-${itemId}-reason`;
}

function BagRow({
  item,
  tray,
  setTray,
  dispatch,
  state,
  menu,
  game,
}: {
  readonly item: BagItemView;
  readonly tray: Tray;
  readonly setTray: (tray: Tray) => void;
  readonly dispatch: MenuScreenProps['dispatch'];
  readonly state: MenuScreenProps['state'];
  readonly menu: MenuScreenProps['menu'];
  readonly game: MenuScreenProps['game'];
}): ReactElement {
  const strings = UI_STRINGS.menus.bag;
  const party = selectPartyView(state, game, menu);
  const mine = tray !== null && tray.itemId === item.itemId ? tray : null;
  return (
    <li className="pw-bag-item" data-item-id={item.itemId}>
      <div className="pw-bag-item-head">
        <ItemIcon itemId={item.itemId} menu={menu} />
        <strong>{item.name}</strong>{' '}
        <span>{strings.quantity(item.quantity)}</span>
      </div>
      <div className="pw-bag-actions">
        <button
          type="button"
          disabled={!item.canUse}
          aria-describedby={
            item.canUse ? undefined : reasonId(item.itemId, 'use')
          }
          onClick={() => setTray({ kind: 'use', itemId: item.itemId })}
        >
          {strings.use}
        </button>
        {!item.canUse && item.useReason !== null && (
          <p id={reasonId(item.itemId, 'use')} className="pw-hint">
            {menuReasonText(item.useReason)}
          </p>
        )}
        <button
          type="button"
          disabled={!item.canGive}
          aria-describedby={
            item.canGive ? undefined : reasonId(item.itemId, 'give')
          }
          onClick={() => setTray({ kind: 'give', itemId: item.itemId })}
        >
          {strings.give}
        </button>
        {!item.canGive && item.giveReason !== null && (
          <p id={reasonId(item.itemId, 'give')} className="pw-hint">
            {menuReasonText(item.giveReason)}
          </p>
        )}
        <button
          type="button"
          disabled={!item.canToss}
          aria-describedby={
            item.canToss ? undefined : reasonId(item.itemId, 'toss')
          }
          onClick={() =>
            setTray({ kind: 'toss', itemId: item.itemId, quantity: 1 })
          }
        >
          {strings.toss}
        </button>
        {!item.canToss && item.tossReason !== null && (
          <p id={reasonId(item.itemId, 'toss')} className="pw-hint">
            {menuReasonText(item.tossReason)}
          </p>
        )}
      </div>
      {mine !== null && mine.kind === 'use' && (
        <div className="pw-tray" aria-label={strings.useTargetHeading(item.name)}>
          <h3>{strings.useTargetHeading(item.name)}</h3>
          {party === null || party.slots.length === 0 ? (
            <p className="pw-hint">{strings.noTargets}</p>
          ) : (
            <ul>
              {party.slots.map((mon) => (
                <li key={mon.instanceId}>
                  <button
                    type="button"
                    onClick={() => {
                      dispatch({
                        type: 'item.use',
                        itemId: item.itemId,
                        instanceId: mon.instanceId,
                      });
                      setTray(null);
                    }}
                  >
                    {mon.name}
                  </button>
                </li>
              ))}
            </ul>
          )}
          <button type="button" onClick={() => setTray(null)}>
            {strings.cancel}
          </button>
        </div>
      )}
      {mine !== null && mine.kind === 'give' && (
        <div className="pw-tray" aria-label={strings.giveTargetHeading(item.name)}>
          <h3>{strings.giveTargetHeading(item.name)}</h3>
          {party === null || party.slots.length === 0 ? (
            <p className="pw-hint">{strings.noTargets}</p>
          ) : (
            <ul>
              {party.slots.map((mon) => (
                <li key={mon.instanceId}>
                  <button
                    type="button"
                    disabled={mon.heldItemId !== null}
                    aria-describedby={
                      mon.heldItemId === null
                        ? undefined
                        : `pw-give-${mon.instanceId}-reason`
                    }
                    onClick={() => {
                      dispatch({
                        type: 'item.give',
                        itemId: item.itemId,
                        instanceId: mon.instanceId,
                      });
                      setTray(null);
                    }}
                  >
                    {mon.name}
                  </button>
                  {mon.heldItemId !== null && (
                    <p
                      id={`pw-give-${mon.instanceId}-reason`}
                      className="pw-hint"
                    >
                      {strings.alreadyHolds}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
          <button type="button" onClick={() => setTray(null)}>
            {strings.cancel}
          </button>
        </div>
      )}
      {mine !== null && mine.kind === 'toss' && (
        <div className="pw-tray" role="alertdialog" aria-label={strings.tossHeading(item.name)}>
          <h3>{strings.tossHeading(item.name)}</h3>
          <label>
            {strings.tossQuantityFor(item.name)}
            <input
              type="number"
              min={1}
              max={item.quantity}
              value={mine.quantity}
              onChange={(event) => {
                const parsed = Number(event.currentTarget.value);
                setTray({
                  kind: 'toss',
                  itemId: item.itemId,
                  quantity: Number.isFinite(parsed) ? parsed : 1,
                });
              }}
            />
          </label>
          <button
            type="button"
            className="pw-danger"
            disabled={mine.quantity < 1 || mine.quantity > item.quantity}
            onClick={() => {
              dispatch({
                type: 'item.toss',
                itemId: item.itemId,
                quantity: mine.quantity,
              });
              setTray(null);
            }}
          >
            {strings.tossConfirm}
          </button>
          <button type="button" onClick={() => setTray(null)}>
            {strings.cancel}
          </button>
        </div>
      )}
    </li>
  );
}

export function BagScreen({
  state,
  dispatch,
  game,
  menu,
}: MenuScreenProps): ReactElement {
  const [tray, setTray] = useState<Tray>(null);
  const view = selectBagView(state, menu);
  const categories: readonly BagCategoryId[] = [
    'medicine',
    'balls',
    'items',
    'key-items',
  ];
  return (
    <MenuFrame
      screen="bag"
      heading={UI_STRINGS.menus.bag.heading}
      dispatch={dispatch}
    >
      {view === null ? (
        <p className="pw-hint">{UI_STRINGS.menus.future.body}</p>
      ) : (
        <>
          {view.tmsHidden && (
            <p className="pw-hint">{UI_STRINGS.menus.bag.tmsHiddenNote}</p>
          )}
          {categories.map((category) => {
            const group = view.categories.find((entry) => entry.id === category);
            if (group === undefined) return null;
            return (
              <section key={category} className="pw-bag-pocket">
                <h2>{UI_STRINGS.menus.bag.categories[category]}</h2>
                {group.items.length === 0 ? (
                  <p className="pw-hint">{UI_STRINGS.menus.bag.empty}</p>
                ) : (
                  <ul>
                    {group.items.map((item) => (
                      <BagRow
                        key={item.itemId}
                        item={item}
                        tray={tray}
                        setTray={setTray}
                        dispatch={dispatch}
                        state={state}
                        menu={menu}
                        game={game}
                      />
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
        </>
      )}
    </MenuFrame>
  );
}
