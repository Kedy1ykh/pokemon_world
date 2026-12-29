import { useRef, useState, type ReactElement } from 'react';
import {
  selectBagView,
  selectMoveLearnTargets,
  selectPartyView,
  type MenuMonView,
} from '@pokeworld/application';
import { MenuFrame } from './menu-frame';
import {
  ConfirmItemUse,
  MonReleaseTray,
  MonRenameTray,
  MonSummary,
  MoveLearnPrompt,
  TrayPanel,
} from './menu-parts';
import { UI_STRINGS, messageText } from './strings';
import type { MenuScreenProps } from './types';

type Tray =
  | { readonly kind: 'use'; readonly instanceId: string }
  | {
      readonly kind: 'confirm';
      readonly instanceId: string;
      readonly itemId: string;
    }
  | {
      readonly kind: 'learn';
      readonly instanceId: string;
      readonly itemId: string;
      readonly moveId: string;
    }
  | { readonly kind: 'give'; readonly instanceId: string }
  | { readonly kind: 'form'; readonly instanceId: string }
  | {
      readonly kind: 'forget';
      readonly instanceId: string;
      readonly moveId: string;
    }
  | { readonly kind: 'rename'; readonly instanceId: string }
  | { readonly kind: 'release'; readonly instanceId: string }
  | null;

function PartyMon({
  view,
  tray,
  setTray,
  dispatch,
  state,
  menu,
  game,
  index,
  count,
}: {
  readonly view: MenuMonView;
  readonly tray: Tray;
  readonly setTray: (tray: Tray) => void;
  readonly dispatch: MenuScreenProps['dispatch'];
  readonly state: MenuScreenProps['state'];
  readonly menu: MenuScreenProps['menu'];
  readonly game: MenuScreenProps['game'];
  readonly index: number;
  readonly count: number;
}): ReactElement {
  const strings = UI_STRINGS.menus.party;
  const forgetCancelRef = useRef<HTMLButtonElement>(null);
  const mine = tray !== null && tray.instanceId === view.instanceId ? tray : null;
  const fieldStrings = UI_STRINGS.menus.fieldUse;
  const bagView = selectBagView(state, menu);
  const allBagItems =
    bagView === null
      ? []
      : bagView.categories.flatMap((category) => category.items);
  const trayItems =
    bagView === null
      ? []
      : bagView.categories
          .flatMap((category) => category.items)
          .filter((item) => item.canUse || item.requiresMoveTarget);
  const giveItems =
    bagView === null
      ? []
      : bagView.categories
          .flatMap((category) => category.items)
          .filter((item) => item.canGive);
  const forgetting =
    mine !== null && mine.kind === 'forget'
      ? view.moves.find((move) => move.moveId === mine.moveId) ?? null
      : null;
  const pendingItem =
    mine !== null && (mine.kind === 'confirm' || mine.kind === 'learn')
      ? allBagItems.find((item) => item.itemId === mine.itemId)
      : undefined;
  const learnTarget =
    mine !== null && mine.kind === 'learn'
      ? selectMoveLearnTargets(state, game, menu, mine.moveId, 'tm').find(
          (target) => target.instanceId === view.instanceId,
        )
      : undefined;
  const learnMoveName =
    mine !== null && mine.kind === 'learn'
      ? game?.progression.moves[mine.moveId]?.name ?? mine.moveId
      : '';
  const moveMove = (moveId: string, toIndex: number): void => {
    dispatch({
      type: 'move.reorder',
      instanceId: view.instanceId,
      moveId,
      toIndex,
    });
  };
  return (
    <li className="pw-mon" data-instance-id={view.instanceId}>
      <h2>
        {view.name}{' '}
        <span className="pw-mon-level">{strings.level(view.level)}</span>
      </h2>
      <MonSummary view={view} />
      <h3>{strings.movesHeading}</h3>
      {view.moves.length === 0 ? (
        <p className="pw-hint">{strings.noMoves}</p>
      ) : (
        <ul className="pw-moves">
          {view.moves.map((move, moveIndex) => (
            <li key={move.moveId}>
              <span>
                {move.name} — {strings.pp(move.currentPp, move.pp)}
              </span>{' '}
              {moveIndex > 0 && (
                <button
                  type="button"
                  aria-label={strings.moveOrderUp(move.name)}
                  onClick={() => moveMove(move.moveId, moveIndex - 1)}
                >
                  {strings.moveUp}
                </button>
              )}
              {moveIndex < view.moves.length - 1 && (
                <button
                  type="button"
                  aria-label={strings.moveOrderDown(move.name)}
                  onClick={() => moveMove(move.moveId, moveIndex + 1)}
                >
                  {strings.moveDown}
                </button>
              )}
              <button
                type="button"
                onClick={() =>
                  setTray({
                    kind: 'forget',
                    instanceId: view.instanceId,
                    moveId: move.moveId,
                  })
                }
              >
                {strings.forget(move.name)}
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="pw-mon-actions">
        {index > 0 && (
          <button
            type="button"
            onClick={() =>
              dispatch({
                type: 'party.reorder',
                instanceId: view.instanceId,
                toIndex: index - 1,
              })
            }
          >
            {strings.moveUp}
          </button>
        )}
        {index < count - 1 && (
          <button
            type="button"
            onClick={() =>
              dispatch({
                type: 'party.reorder',
                instanceId: view.instanceId,
                toIndex: index + 1,
              })
            }
          >
            {strings.moveDown}
          </button>
        )}
        <button
          type="button"
          onClick={() => setTray({ kind: 'use', instanceId: view.instanceId })}
        >
          {strings.useItem}
        </button>
        {view.canEvolve && (
          <button
            type="button"
            onClick={() =>
              dispatch({
                type: 'evolution.request',
                instanceId: view.instanceId,
              })
            }
          >
            {strings.evolve}
          </button>
        )}
        {view.formChanges.length > 0 && (
          <button
            type="button"
            onClick={() =>
              setTray({ kind: 'form', instanceId: view.instanceId })
            }
          >
            {strings.changeForm}
          </button>
        )}
        <button
          type="button"
          disabled={view.heldItemId !== null}
          aria-describedby={
            view.heldItemId === null
              ? undefined
              : `pw-held-${view.instanceId}-reason`
          }
          onClick={() => setTray({ kind: 'give', instanceId: view.instanceId })}
        >
          {strings.giveItem}
        </button>
        {view.heldItemId !== null && (
          <p id={`pw-held-${view.instanceId}-reason`} className="pw-hint">
            {strings.alreadyHolds}
          </p>
        )}
        <button
          type="button"
          disabled={view.heldItemId === null}
          aria-describedby={
            view.heldItemId === null
              ? `pw-take-${view.instanceId}-reason`
              : undefined
          }
          onClick={() =>
            dispatch({ type: 'item.take', instanceId: view.instanceId })
          }
        >
          {strings.takeItem}
        </button>
        {view.heldItemId === null && (
          <p id={`pw-take-${view.instanceId}-reason`} className="pw-hint">
            {strings.noHeldItem}
          </p>
        )}
        <button
          type="button"
          onClick={() => setTray({ kind: 'rename', instanceId: view.instanceId })}
        >
          {strings.rename}
        </button>
        <button
          type="button"
          disabled={!view.canRelease}
          aria-describedby={
            view.canRelease
              ? undefined
              : `pw-release-${view.instanceId}-reason`
          }
          onClick={() => setTray({ kind: 'release', instanceId: view.instanceId })}
        >
          {strings.release}
        </button>
        {!view.canRelease && (
          <p id={`pw-release-${view.instanceId}-reason`} className="pw-hint">
            {messageText('error.unique-release-refused')}
          </p>
        )}
      </div>
      {mine !== null && mine.kind === 'use' && (
        <TrayPanel
          label={strings.useTrayHeading(view.name)}
          onClose={() => setTray(null)}
        >
          <h3>{strings.useTrayHeading(view.name)}</h3>
          {trayItems.length === 0 ? (
            <p className="pw-hint">{strings.noUsableItems}</p>
          ) : (
            <ul>
              {trayItems.map((item) => (
                <li key={item.itemId}>
                  {item.requiresMoveTarget ? (
                    <>
                      <strong>{item.name}</strong>
                      <ul>
                        {view.moves.map((move) => (
                          <li key={move.moveId}>
                            <button
                              type="button"
                              disabled={move.currentPp >= move.pp}
                              aria-describedby={
                                move.currentPp >= move.pp
                                  ? `pw-party-use-${view.instanceId}-${item.itemId}-${move.moveId}-reason`
                                  : undefined
                              }
                              onClick={() =>
                                dispatch({
                                  type: 'item.use',
                                  itemId: item.itemId,
                                  instanceId: view.instanceId,
                                  moveId: move.moveId,
                                })
                              }
                            >
                              {strings.useOnMove(move.name)}
                            </button>
                            {move.currentPp >= move.pp && (
                              <p
                                id={`pw-party-use-${view.instanceId}-${item.itemId}-${move.moveId}-reason`}
                                className="pw-hint"
                              >
                                {strings.movePpFull}
                              </p>
                            )}
                          </li>
                        ))}
                      </ul>
                    </>
                  ) : item.confirmUse ? (
                    item.tmMoveId !== null ? (
                      (() => {
                        const target = selectMoveLearnTargets(
                          state,
                          game,
                          menu,
                          item.tmMoveId,
                          'tm',
                        ).find(
                          (candidate) =>
                            candidate.instanceId === view.instanceId,
                        );
                        const blocked = target?.canLearn === false;
                        const reasonId = `pw-party-tm-${view.instanceId}-${item.itemId}-reason`;
                        return (
                          <>
                            <button
                              type="button"
                              disabled={blocked}
                              aria-describedby={blocked ? reasonId : undefined}
                              onClick={() =>
                                setTray({
                                  kind: 'learn',
                                  instanceId: view.instanceId,
                                  itemId: item.itemId,
                                  moveId: item.tmMoveId!,
                                })
                              }
                            >
                              {strings.useItemNamed(item.name)}
                            </button>
                            {blocked && target?.reason != null && (
                              <p id={reasonId} className="pw-hint">
                                {target.reason === 'cannot-learn'
                                  ? fieldStrings.cannotLearn
                                  : fieldStrings.alreadyKnown}
                              </p>
                            )}
                          </>
                        );
                      })()
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          setTray({
                            kind: 'confirm',
                            instanceId: view.instanceId,
                            itemId: item.itemId,
                          })
                        }
                      >
                        {strings.useItemNamed(item.name)}
                      </button>
                    )
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        dispatch({
                          type: 'item.use',
                          itemId: item.itemId,
                          instanceId: view.instanceId,
                        })
                      }
                    >
                      {strings.useItemNamed(item.name)}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
          <button type="button" onClick={() => setTray(null)}>
            {strings.closeTray}
          </button>
        </TrayPanel>
      )}
      {mine !== null &&
        mine.kind === 'confirm' &&
        pendingItem !== undefined && (
          <ConfirmItemUse
            itemName={pendingItem.name}
            targetName={view.name}
            onConfirm={() => {
              dispatch({
                type: 'item.use',
                itemId: mine.itemId,
                instanceId: view.instanceId,
              });
              setTray(null);
            }}
            onCancel={() =>
              setTray({ kind: 'use', instanceId: view.instanceId })
            }
          />
        )}
      {mine !== null &&
        mine.kind === 'learn' &&
        pendingItem !== undefined && (
          <MoveLearnPrompt
            moveName={learnMoveName}
            knownMoves={learnTarget?.knownMoves ?? view.moves}
            onLearn={(forgetMoveId) => {
              dispatch({
                type: 'item.use',
                itemId: mine.itemId,
                instanceId: view.instanceId,
                ...(forgetMoveId === undefined ? {} : { forgetMoveId }),
              });
              setTray(null);
            }}
            onDecline={() =>
              setTray({ kind: 'use', instanceId: view.instanceId })
            }
          />
        )}
      {mine !== null && mine.kind === 'give' && (
        <TrayPanel
          label={strings.giveTrayHeading(view.name)}
          onClose={() => setTray(null)}
        >
          <h3>{strings.giveTrayHeading(view.name)}</h3>
          {giveItems.length === 0 ? (
            <p className="pw-hint">{strings.noHoldableItems}</p>
          ) : (
            <ul>
              {giveItems.map((item) => (
                <li key={item.itemId}>
                  <button
                    type="button"
                    onClick={() =>
                      dispatch({
                        type: 'item.give',
                        itemId: item.itemId,
                        instanceId: view.instanceId,
                      })
                    }
                  >
                    {strings.giveItemNamed(item.name)}
                  </button>
                </li>
              ))}
            </ul>
          )}
          <button type="button" onClick={() => setTray(null)}>
            {strings.closeTray}
          </button>
        </TrayPanel>
      )}
      {mine !== null && mine.kind === 'form' && (
        <TrayPanel
          label={strings.changeFormTrayHeading(view.name)}
          onClose={() => setTray(null)}
        >
          <h3>{strings.changeFormTrayHeading(view.name)}</h3>
          <ul>
            {view.formChanges.map((change) => (
              <li key={change.formKey}>
                <button
                  type="button"
                  onClick={() => {
                    dispatch({
                      type: 'item.use',
                      itemId: change.itemId,
                      instanceId: view.instanceId,
                      formKey: change.formKey,
                    });
                    setTray(null);
                  }}
                >
                  {strings.changeFormTo(change.label)}
                </button>
              </li>
            ))}
          </ul>
          <button type="button" onClick={() => setTray(null)}>
            {strings.closeTray}
          </button>
        </TrayPanel>
      )}
      {mine !== null && mine.kind === 'forget' && forgetting !== null && (
        <TrayPanel
          label={strings.forgetHeading(view.name, forgetting.name)}
          role="alertdialog"
          onClose={() => setTray(null)}
          initialFocus={() => forgetCancelRef.current}
        >
          <h3>{strings.forgetHeading(view.name, forgetting.name)}</h3>
          <button
            type="button"
            className="pw-danger"
            onClick={() => {
              dispatch({
                type: 'move.forget',
                instanceId: view.instanceId,
                moveId: forgetting.moveId,
              });
              setTray(null);
            }}
          >
            {strings.forgetConfirm}
          </button>
          <button
            ref={forgetCancelRef}
            type="button"
            onClick={() => setTray(null)}
          >
            {strings.cancel}
          </button>
        </TrayPanel>
      )}
      {mine !== null && mine.kind === 'rename' && (
        <MonRenameTray
          view={view}
          dispatch={dispatch}
          onClose={() => setTray(null)}
        />
      )}
      {mine !== null && mine.kind === 'release' && (
        <MonReleaseTray
          view={view}
          dispatch={dispatch}
          onClose={() => setTray(null)}
        />
      )}
    </li>
  );
}

export function PartyScreen({
  state,
  dispatch,
  game,
  menu,
  world,
}: MenuScreenProps): ReactElement {
  const [tray, setTray] = useState<Tray>(null);
  const view = selectPartyView(state, game, menu, world);
  return (
    <MenuFrame
      screen="party"
      heading={UI_STRINGS.menus.party.heading}
      dispatch={dispatch}
    >
      {view === null ? (
        <p className="pw-hint">{UI_STRINGS.menus.future.body}</p>
      ) : (
        <ul className="pw-party-list">
          {view.slots.map((slot, index) => (
            <PartyMon
              key={slot.instanceId}
              view={slot}
              tray={tray}
              setTray={setTray}
              dispatch={dispatch}
              state={state}
              menu={menu}
              game={game}
              index={index}
              count={view.slots.length}
            />
          ))}
          {Array.from({ length: view.emptySlots }, (_, index) => (
            <li key={`empty-${index}`} className="pw-mon pw-mon--empty">
              {UI_STRINGS.menus.party.emptySlot}
            </li>
          ))}
        </ul>
      )}
    </MenuFrame>
  );
}
