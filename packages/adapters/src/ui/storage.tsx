import type { ReactElement } from 'react';
import { selectStorageView } from '@pokeworld/application';
import { MenuFrame } from './menu-frame';
import { MonSummary } from './menu-parts';
import { UI_STRINGS } from './strings';
import type { MenuScreenProps } from './types';

export function StorageScreen({
  state,
  dispatch,
  game,
  menu,
}: MenuScreenProps): ReactElement {
  const strings = UI_STRINGS.menus.storage;
  const view = selectStorageView(state, game, menu);
  return (
    <MenuFrame
      screen="storage"
      heading={strings.heading}
      dispatch={dispatch}
    >
      {view === null ? (
        <p className="pw-hint">{UI_STRINGS.menus.future.body}</p>
      ) : (
        <>
          <section className="pw-storage-party">
            <h2>{strings.party}</h2>
            {view.party.length === 0 ? (
              <p className="pw-hint">{strings.emptyParty}</p>
            ) : (
              <ul>
                {view.party.map((mon) => (
                  <li key={mon.instanceId} data-instance-id={mon.instanceId}>
                    <strong>{mon.name}</strong>{' '}
                    <span>{UI_STRINGS.menus.party.level(mon.level)}</span>
                    <details>
                      <summary>{strings.summary}</summary>
                      <MonSummary view={mon} />
                    </details>
                    <button
                      type="button"
                      onClick={() =>
                        dispatch({
                          type: 'storage.deposit',
                          instanceId: mon.instanceId,
                        })
                      }
                    >
                      {strings.depositNamed(mon.name)}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className="pw-storage-boxes">
            <h2>{strings.boxes}</h2>
            <button
              type="button"
              onClick={() => dispatch({ type: 'storage.createBox' })}
            >
              {strings.newBox}
            </button>
            {view.boxes.length === 0 ? (
              <p className="pw-hint">{strings.noBoxes}</p>
            ) : (
              view.boxes.map((box) => (
                <section
                  key={box.id}
                  className="pw-storage-box"
                  data-box-id={box.id}
                >
                  <h3>{box.name}</h3>
                  {box.instances.length === 0 ? (
                    <p className="pw-hint">{strings.emptyBox}</p>
                  ) : (
                    <ul>
                      {box.instances.map((mon, index) => (
                        <li
                          key={mon.instanceId}
                          data-instance-id={mon.instanceId}
                        >
                          <strong>{mon.name}</strong>{' '}
                          <span>
                            {UI_STRINGS.menus.party.level(mon.level)} ·{' '}
                            {UI_STRINGS.menus.party.hp} {mon.currentHp}
                            {mon.maxHp === null ? '' : `/${mon.maxHp}`}
                          </span>
                          <details>
                            <summary>{strings.summary}</summary>
                            <MonSummary view={mon} />
                          </details>
                          <div className="pw-storage-actions">
                            <button
                              type="button"
                              disabled={view.partyFull}
                              aria-describedby={
                                view.partyFull
                                  ? `pw-withdraw-${mon.instanceId}-reason`
                                  : undefined
                              }
                              onClick={() =>
                                dispatch({
                                  type: 'storage.withdraw',
                                  instanceId: mon.instanceId,
                                })
                              }
                            >
                              {strings.withdrawNamed(mon.name)}
                            </button>
                            {view.partyFull && (
                              <p
                                id={`pw-withdraw-${mon.instanceId}-reason`}
                                className="pw-hint"
                              >
                                {strings.partyFull}
                              </p>
                            )}
                            {index > 0 && (
                              <button
                                type="button"
                                onClick={() =>
                                  dispatch({
                                    type: 'storage.move',
                                    instanceId: mon.instanceId,
                                    toBoxId: box.id,
                                    toIndex: index - 1,
                                  })
                                }
                              >
                                {strings.moveUp}
                              </button>
                            )}
                            {index < box.instances.length - 1 && (
                              <button
                                type="button"
                                onClick={() =>
                                  dispatch({
                                    type: 'storage.move',
                                    instanceId: mon.instanceId,
                                    toBoxId: box.id,
                                    toIndex: index + 1,
                                  })
                                }
                              >
                                {strings.moveDown}
                              </button>
                            )}
                            {view.boxes
                              .filter((candidate) => candidate.id !== box.id)
                              .map((candidate) => (
                                <button
                                  key={candidate.id}
                                  type="button"
                                  onClick={() =>
                                    dispatch({
                                      type: 'storage.move',
                                      instanceId: mon.instanceId,
                                      toBoxId: candidate.id,
                                    })
                                  }
                                >
                                  {strings.moveTo(candidate.name)}
                                </button>
                              ))}
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              ))
            )}
          </section>
        </>
      )}
    </MenuFrame>
  );
}
