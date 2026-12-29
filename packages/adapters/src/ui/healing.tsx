import { useState, type ReactElement } from 'react';
import {
  selectHealingScreenView,
  selectMoveReminderMoves,
  selectPartyView,
} from '@pokeworld/application';
import { MenuFrame } from './menu-frame';
import { MoveLearnPrompt, TrayPanel } from './menu-parts';
import { UI_STRINGS } from './strings';
import { TutorialCallout } from './tutorial';
import type { MenuScreenProps } from './types';

type ReminderFlow =
  | { readonly stage: 'targets' }
  | { readonly stage: 'moves'; readonly instanceId: string }
  | {
      readonly stage: 'confirm';
      readonly instanceId: string;
      readonly moveId: string;
    }
  | null;

/**
 * The healing-point overlay. Heal Party and Rest are separate commands: Heal
 * Party restores the party for free and keeps the time phase; Rest heals,
 * advances exactly one phase, refreshes wild respawns, and autosaves. The
 * Move Reminder is the free, unlimited teach service at the same point.
 */
export function HealingScreen({
  state,
  dispatch,
  game,
  menu,
  tutorial,
}: MenuScreenProps): ReactElement {
  const [reminder, setReminder] = useState<ReminderFlow>(null);
  const view = selectHealingScreenView(state, game);
  const party = selectPartyView(state, game, menu);
  const copy = UI_STRINGS.menus.healing;
  const heading = view?.field === true ? copy.fieldHeading : copy.heading;
  if (view === null) {
    return (
      <MenuFrame screen="healing" heading={heading} dispatch={dispatch}>
        <TutorialCallout
          state={state}
          dispatch={dispatch}
          catalog={tutorial}
          surface="healing"
        />
        <p className="pw-intro">{copy.unavailable}</p>
      </MenuFrame>
    );
  }
  const phases = UI_STRINGS.world.timePhases as Readonly<Record<string, string>>;
  const reminderMoves =
    reminder !== null && reminder.stage !== 'targets'
      ? selectMoveReminderMoves(state, game, reminder.instanceId)
      : [];
  const reminderTarget =
    reminder !== null && reminder.stage !== 'targets'
      ? party?.slots.find((mon) => mon.instanceId === reminder.instanceId)
      : undefined;
  const reminderMove =
    reminder !== null && reminder.stage === 'confirm'
      ? reminderMoves.find((move) => move.moveId === reminder.moveId)
      : undefined;
  const reminderMoveName =
    reminder !== null && reminder.stage === 'confirm'
      ? game?.progression.moves[reminder.moveId]?.name ?? reminder.moveId
      : '';
  return (
    <MenuFrame screen="healing" heading={heading} dispatch={dispatch}>
      <TutorialCallout
        state={state}
        dispatch={dispatch}
        catalog={tutorial}
        surface="healing"
      />
      <p className="pw-intro">{copy.body}</p>
      <p className="pw-hint">
        {view.label} · {copy.phase(phases[view.timePhase] ?? view.timePhase)}
      </p>
      {view.field && <p className="pw-hint">{copy.fieldNote}</p>}
      <h2>{copy.partyHeading}</h2>
      {view.party.length === 0 ? (
        <p className="pw-hint">{copy.noParty}</p>
      ) : (
        <ul className="pw-healing-party">
          {view.party.map((member, index) => (
            <li key={index}>
              {member.name} — {copy.hp} {member.currentHp}
              {member.maxHp === null ? '' : `/${member.maxHp}`}
              {member.status === 'none'
                ? ''
                : ` · ${
                    UI_STRINGS.menus.party.statusLabels[member.status] ??
                    member.status
                  }`}
            </li>
          ))}
        </ul>
      )}
      <div className="pw-dialog-actions">
        <button
          type="button"
          className="pw-primary"
          onClick={() => dispatch({ type: 'heal.healParty' })}
        >
          {copy.healParty}
        </button>
        <button type="button" onClick={() => dispatch({ type: 'heal.rest' })}>
          {copy.rest}
        </button>
        <button
          type="button"
          onClick={() => setReminder({ stage: 'targets' })}
        >
          {copy.moveReminder}
        </button>
        <button type="button" onClick={() => dispatch({ type: 'menu.back' })}>
          {copy.cancel}
        </button>
      </div>
      {reminder !== null && (
        <TrayPanel
          label={copy.reminderHeading}
          onClose={() => {
            if (reminder.stage === 'targets') setReminder(null);
            else if (reminder.stage === 'moves') {
              setReminder({ stage: 'targets' });
            } else {
              setReminder({
                stage: 'moves',
                instanceId: reminder.instanceId,
              });
            }
          }}
        >
          <h3>{copy.reminderHeading}</h3>
          <p className="pw-hint">{copy.moveReminderBody}</p>
          {reminder.stage === 'targets' && (
            <>
              <h4>{copy.reminderTargets}</h4>
              {party === null || party.slots.length === 0 ? (
                <p className="pw-hint">{copy.reminderNoParty}</p>
              ) : (
                <ul>
                  {party.slots.map((mon) => (
                    <li key={mon.instanceId}>
                      <button
                        type="button"
                        onClick={() =>
                          setReminder({
                            stage: 'moves',
                            instanceId: mon.instanceId,
                          })
                        }
                      >
                        {mon.name}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
          {reminder.stage === 'moves' && (
            <>
              <h4>
                {copy.reminderMoves(reminderTarget?.name ?? '')}
              </h4>
              {reminderMoves.length === 0 ? (
                <p className="pw-hint">{copy.reminderEmpty}</p>
              ) : (
                <ul>
                  {reminderMoves.map((move) => (
                    <li key={move.moveId}>
                      <button
                        type="button"
                        disabled={move.known}
                        aria-describedby={
                          move.known
                            ? `pw-reminder-known-${move.moveId}`
                            : undefined
                        }
                        onClick={() =>
                          setReminder({
                            stage: 'confirm',
                            instanceId: reminder.instanceId,
                            moveId: move.moveId,
                          })
                        }
                      >
                        {move.name}
                      </button>
                      <p className="pw-hint">
                        {copy.reminderMoveMeta(
                          UI_STRINGS.battle.types[
                            move.type as keyof typeof UI_STRINGS.battle.types
                          ] ?? move.type,
                          move.category === null
                            ? copy.noValue
                            : copy.moveCategories[move.category],
                          move.basePower === null
                            ? copy.noValue
                            : String(move.basePower),
                          move.accuracy === null
                            ? copy.noValue
                            : String(move.accuracy),
                          move.pp,
                        )}
                      </p>
                      {move.known && (
                        <p
                          id={`pw-reminder-known-${move.moveId}`}
                          className="pw-hint"
                        >
                          {copy.reminderKnown}
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              <button
                type="button"
                onClick={() => setReminder({ stage: 'targets' })}
              >
                {copy.reminderBack}
              </button>
            </>
          )}
          {reminder.stage === 'confirm' && reminderMove !== undefined && (
            <MoveLearnPrompt
              moveName={reminderMoveName}
              knownMoves={reminderTarget?.moves ?? []}
              onLearn={(forgetMoveId) => {
                dispatch({
                  type: 'move.reminder',
                  instanceId: reminder.instanceId,
                  moveId: reminder.moveId,
                  ...(forgetMoveId === undefined ? {} : { forgetMoveId }),
                });
                setReminder(null);
              }}
              onDecline={() =>
                setReminder({
                  stage: 'moves',
                  instanceId: reminder.instanceId,
                })
              }
            />
          )}
          {reminder.stage !== 'confirm' && (
            <button type="button" onClick={() => setReminder(null)}>
              {copy.reminderClose}
            </button>
          )}
        </TrayPanel>
      )}
    </MenuFrame>
  );
}
