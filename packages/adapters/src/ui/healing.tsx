import type { ReactElement } from 'react';
import { selectHealingScreenView } from '@pokeworld/application';
import { MenuFrame } from './menu-frame';
import { UI_STRINGS } from './strings';
import type { MenuScreenProps } from './types';

/**
 * The healing-point overlay. Heal Party and Rest are separate commands: Heal
 * Party restores the party for free and keeps the time phase; Rest heals,
 * advances exactly one phase, refreshes wild respawns, and autosaves.
 */
export function HealingScreen({
  state,
  dispatch,
  game,
}: MenuScreenProps): ReactElement {
  const view = selectHealingScreenView(state, game);
  const copy = UI_STRINGS.menus.healing;
  const heading = view?.field === true ? copy.fieldHeading : copy.heading;
  if (view === null) {
    return (
      <MenuFrame screen="healing" heading={heading} dispatch={dispatch}>
        <p className="pw-intro">{copy.unavailable}</p>
      </MenuFrame>
    );
  }
  const phases = UI_STRINGS.world.timePhases as Readonly<Record<string, string>>;
  return (
    <MenuFrame screen="healing" heading={heading} dispatch={dispatch}>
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
              {member.status === 'none' ? '' : ` · ${member.status}`}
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
        <button type="button" onClick={() => dispatch({ type: 'menu.back' })}>
          {copy.cancel}
        </button>
      </div>
    </MenuFrame>
  );
}
