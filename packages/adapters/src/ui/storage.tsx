import { useState, type ReactElement } from 'react';
import { selectStorageView } from '@pokeworld/application';
import { MenuFrame } from './menu-frame';
import {
  MonReleaseTray,
  MonRenameTray,
  MonSummary,
  RenameForm,
} from './menu-parts';
import { UI_STRINGS, messageText } from './strings';
import type { MenuScreenProps } from './types';

type StorageTray =
  | { readonly kind: 'renameMon'; readonly instanceId: string }
  | { readonly kind: 'renameBox'; readonly boxId: string }
  | { readonly kind: 'release'; readonly instanceId: string }
  | null;

export function StorageScreen({
  state,
  dispatch,
  game,
  menu,
}: MenuScreenProps): ReactElement {
  const strings = UI_STRINGS.menus.storage;
  const monStrings = UI_STRINGS.menus.party;
  const [query, setQuery] = useState('');
  const [tray, setTray] = useState<StorageTray>(null);
  const view = selectStorageView(state, game, menu, query);
  const searching = view !== null && view.query.length > 0;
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
            <div className="pw-storage-search">
              <label htmlFor="pw-storage-search">{strings.searchLabel}</label>
              <input
                id="pw-storage-search"
                type="search"
                value={query}
                placeholder={strings.searchPlaceholder}
                onChange={(event) => {
                  setQuery(event.currentTarget.value);
                  setTray(null);
                }}
              />
              {query.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    setTray(null);
                  }}
                >
                  {strings.searchClear}
                </button>
              )}
            </div>
            {searching && (
              <p className="pw-hint" role="status">
                {strings.searchResults(
                  view.visibleInstances,
                  view.totalInstances,
                )}
              </p>
            )}
            <button
              type="button"
              onClick={() => dispatch({ type: 'storage.createBox' })}
            >
              {strings.newBox}
            </button>
            {view.boxes.length === 0 ? (
              <p className="pw-hint">
                {searching ? strings.noMatches(view.query) : strings.noBoxes}
              </p>
            ) : (
              view.boxes.map((box) => (
                <section
                  key={box.id}
                  className="pw-storage-box"
                  data-box-id={box.id}
                >
                  <h3>{box.name}</h3>
                  <button
                    type="button"
                    onClick={() =>
                      setTray({ kind: 'renameBox', boxId: box.id })
                    }
                  >
                    {strings.renameBox}
                  </button>
                  {tray !== null &&
                    tray.kind === 'renameBox' &&
                    tray.boxId === box.id && (
                      <RenameForm
                        heading={strings.boxRenameHeading(box.name)}
                        label={strings.boxNameLabel}
                        initialName={box.name}
                        hint={strings.boxNameHint}
                        saveLabel={strings.saveName}
                        onSave={(name) => {
                          dispatch({
                            type: 'storage.renameBox',
                            boxId: box.id,
                            name,
                          });
                          setTray(null);
                        }}
                        onCancel={() => setTray(null)}
                      />
                    )}
                  {box.instances.length === 0 ? (
                    <p className="pw-hint">{strings.emptyBox}</p>
                  ) : (
                    <ul>
                      {box.instances.map((mon) => (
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
                            {mon.index > 0 && (
                              <button
                                type="button"
                                onClick={() =>
                                  dispatch({
                                    type: 'storage.move',
                                    instanceId: mon.instanceId,
                                    toBoxId: box.id,
                                    toIndex: mon.index - 1,
                                  })
                                }
                              >
                                {strings.moveUp}
                              </button>
                            )}
                            {mon.index < box.size - 1 && (
                              <button
                                type="button"
                                onClick={() =>
                                  dispatch({
                                    type: 'storage.move',
                                    instanceId: mon.instanceId,
                                    toBoxId: box.id,
                                    toIndex: mon.index + 1,
                                  })
                                }
                              >
                                {strings.moveDown}
                              </button>
                            )}
                            {view.moveTargets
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
                            <button
                              type="button"
                              onClick={() =>
                                setTray({
                                  kind: 'renameMon',
                                  instanceId: mon.instanceId,
                                })
                              }
                            >
                              {monStrings.rename}
                            </button>
                            <button
                              type="button"
                              disabled={!mon.canRelease}
                              aria-describedby={
                                mon.canRelease
                                  ? undefined
                                  : `pw-release-${mon.instanceId}-reason`
                              }
                              onClick={() =>
                                setTray({
                                  kind: 'release',
                                  instanceId: mon.instanceId,
                                })
                              }
                            >
                              {monStrings.release}
                            </button>
                            {!mon.canRelease && (
                              <p
                                id={`pw-release-${mon.instanceId}-reason`}
                                className="pw-hint"
                              >
                                {messageText('error.unique-release-refused')}
                              </p>
                            )}
                          </div>
                          {tray !== null &&
                            tray.kind === 'renameMon' &&
                            tray.instanceId === mon.instanceId && (
                              <MonRenameTray
                                view={mon}
                                dispatch={dispatch}
                                onClose={() => setTray(null)}
                              />
                            )}
                          {tray !== null &&
                            tray.kind === 'release' &&
                            tray.instanceId === mon.instanceId && (
                              <MonReleaseTray
                                view={mon}
                                dispatch={dispatch}
                                onClose={() => setTray(null)}
                              />
                            )}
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
