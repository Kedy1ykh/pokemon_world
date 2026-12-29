import { useState, type ReactElement } from 'react';
import { selectShopScreenView } from '@pokeworld/application';
import { MenuFrame } from './menu-frame';
import { ItemIcon, TrayPanel } from './menu-parts';
import { UI_STRINGS } from './strings';
import type { MenuScreenProps } from './types';

type ShopTab = 'buy' | 'sell';
interface PendingOrder {
  readonly mode: ShopTab;
  readonly itemId: string;
  readonly quantity: number;
}

/**
 * The T1 shop overlay. Buy and Sell share one confirmation panel: choosing an
 * item opens quantity steppers, a total, and an explicit Confirm; the pure
 * `shop.buy` / `shop.sell` command commits money and Bag atomically and the
 * shop restocks without limit. Tabs and controls are plain keyboard buttons.
 */
export function ShopScreen({
  state,
  dispatch,
  menu,
}: MenuScreenProps): ReactElement {
  const view = selectShopScreenView(state, menu);
  const [tab, setTab] = useState<ShopTab>('buy');
  const [pending, setPending] = useState<PendingOrder | null>(null);
  const copy = UI_STRINGS.menus.shop;
  if (view === null) {
    return (
      <MenuFrame screen="shop" heading={copy.heading} dispatch={dispatch}>
        <p className="pw-intro">{copy.unavailable}</p>
      </MenuFrame>
    );
  }
  const pendingBuy =
    pending?.mode === 'buy'
      ? view.buy.find((row) => row.itemId === pending.itemId) ?? null
      : null;
  const pendingSell =
    pending?.mode === 'sell'
      ? view.sell.find((row) => row.itemId === pending.itemId) ?? null
      : null;
  const unitPrice = pendingBuy?.buyPrice ?? pendingSell?.sellPrice ?? 0;
  const quantity = pending?.quantity ?? 0;
  const total = unitPrice * quantity;
  const maxQuantity =
    pendingBuy !== null ? Number.POSITIVE_INFINITY : (pendingSell?.quantity ?? 0);
  const confirmDisabled =
    pending === null ||
    quantity < 1 ||
    quantity > maxQuantity ||
    (pendingBuy !== null && total > view.money);

  const changeQuantity = (delta: number): void => {
    setPending((current) => {
      if (current === null) return current;
      const next = Math.min(
        Math.max(1, current.quantity + delta),
        current.mode === 'buy' ? Number.POSITIVE_INFINITY : 99,
        current.mode === 'buy' ? Number.POSITIVE_INFINITY : maxQuantity,
      );
      return { ...current, quantity: next };
    });
  };

  const confirm = (): void => {
    if (pending === null || confirmDisabled) return;
    if (pendingBuy !== null) {
      dispatch({
        type: 'shop.buy',
        shopId: view.shopId,
        itemId: pending.itemId,
        quantity: pending.quantity,
      });
    } else if (pendingSell !== null) {
      dispatch({
        type: 'shop.sell',
        itemId: pending.itemId,
        quantity: pending.quantity,
      });
    }
    setPending(null);
  };

  return (
    <MenuFrame screen="shop" heading={view.shopName} dispatch={dispatch}>
      <p className="pw-shop-money">
        {UI_STRINGS.menus.shop.money(view.money)}
        <span className="pw-hint"> · {view.tier} · {copy.restock}</span>
      </p>
      <div className="pw-shop-tabs" role="group" aria-label={copy.tabsLabel}>
        <button
          type="button"
          aria-pressed={tab === 'buy'}
          onClick={() => {
            setTab('buy');
            setPending(null);
          }}
        >
          {copy.buy}
        </button>
        <button
          type="button"
          aria-pressed={tab === 'sell'}
          onClick={() => {
            setTab('sell');
            setPending(null);
          }}
        >
          {copy.sell}
        </button>
      </div>
      {pending !== null && (
        <TrayPanel
          label={copy.confirmHeading}
          onClose={() => setPending(null)}
          className="pw-shop-confirm"
        >
          <h2>{copy.confirmHeading}</h2>
          <p>
            {pendingBuy?.name ?? pendingSell?.name ?? pending.itemId} ·{' '}
            {copy.total(total)}
          </p>
          <div className="pw-shop-quantity">
            <button
              type="button"
              aria-label={copy.decrease}
              disabled={quantity <= 1}
              aria-describedby={
                quantity <= 1 ? 'pw-shop-min-quantity' : undefined
              }
              onClick={() => changeQuantity(-1)}
            >
              −
            </button>
            <span aria-live="polite">
              {copy.quantity} {quantity}
            </span>
            <button
              type="button"
              aria-label={copy.increase}
              disabled={quantity >= maxQuantity}
              aria-describedby={
                quantity >= maxQuantity ? 'pw-shop-max-quantity' : undefined
              }
              onClick={() => changeQuantity(1)}
            >
              +
            </button>
          </div>
          {quantity <= 1 && (
            <p id="pw-shop-min-quantity" className="pw-hint">
              {copy.minQuantity}
            </p>
          )}
          {quantity >= maxQuantity && (
            <p id="pw-shop-max-quantity" className="pw-hint">
              {copy.maxQuantity}
            </p>
          )}
          {pendingBuy !== null && total > view.money && (
            <p id="pw-shop-cannot-afford" className="pw-warning">
              {copy.cannotAfford}
            </p>
          )}
          <div className="pw-dialog-actions">
            <button
              type="button"
              className="pw-primary"
              disabled={confirmDisabled}
              aria-describedby={
                pendingBuy !== null && total > view.money
                  ? 'pw-shop-cannot-afford'
                  : undefined
              }
              onClick={confirm}
            >
              {pendingBuy !== null ? copy.confirmBuy : copy.confirmSell}
            </button>
            <button type="button" onClick={() => setPending(null)}>
              {copy.cancel}
            </button>
          </div>
        </TrayPanel>
      )}
      {tab === 'buy' ? (
        <ul className="pw-shop-list">
          {view.buy.map((row) => (
            <li key={row.itemId}>
              <button
                type="button"
                aria-label={copy.buyNamed(row.name, row.buyPrice)}
                onClick={() =>
                  setPending({ mode: 'buy', itemId: row.itemId, quantity: 1 })
                }
              >
                <ItemIcon itemId={row.itemId} menu={menu} />
                {row.name} — {copy.money(row.buyPrice)}
              </button>
              <span className="pw-hint"> · {copy.owned(row.owned)}</span>
            </li>
          ))}
        </ul>
      ) : view.sell.length === 0 ? (
        <p className="pw-hint">{copy.nothingToSell}</p>
      ) : (
        <ul className="pw-shop-list">
          {view.sell.map((row) => (
            <li key={row.itemId}>
              <button
                type="button"
                aria-label={copy.sellNamed(row.name, row.sellPrice)}
                onClick={() =>
                  setPending({ mode: 'sell', itemId: row.itemId, quantity: 1 })
                }
              >
                <ItemIcon itemId={row.itemId} menu={menu} />
                {row.name} — {copy.money(row.sellPrice)}
              </button>
              <span className="pw-hint"> · {copy.owned(row.quantity)}</span>
            </li>
          ))}
        </ul>
      )}
    </MenuFrame>
  );
}
