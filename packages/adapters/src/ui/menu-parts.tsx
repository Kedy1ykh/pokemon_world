import { useId, useRef, useState, type ReactElement, type ReactNode } from 'react';
import type {
  AppCommand,
  MenuCatalog,
  MenuMonView,
} from '@pokeworld/application';
import { UI_STRINGS } from './strings';
import { useFocusTrap } from './focus';

/**
 * One nested action tray inside a menu screen. It is its own focus and Escape
 * layer: Tab stays inside the tray, Escape backs out one level to the opener,
 * and focus returns there when the tray closes. `alertdialog` is used for
 * confirmations; ordinary choosers are labelled groups.
 */
export function TrayPanel({
  label,
  role = 'group',
  onClose,
  initialFocus,
  className,
  children,
}: {
  readonly label: string;
  readonly role?: 'group' | 'alertdialog';
  readonly onClose: () => void;
  readonly initialFocus?: () => HTMLElement | null;
  readonly className?: string;
  readonly children: ReactNode;
}): ReactElement {
  const containerRef = useRef<HTMLDivElement>(null);
  useFocusTrap(containerRef, {
    onEscape: onClose,
    initialFocus: () => initialFocus?.() ?? null,
  });
  return (
    <div
      ref={containerRef}
      className={className === undefined ? 'pw-tray' : `pw-tray ${className}`}
      role={role}
      aria-label={label}
      tabIndex={-1}
    >
      {children}
    </div>
  );
}

function statusLabel(view: MenuMonView): string {
  return UI_STRINGS.menus.party.statusLabels[view.status] ?? view.status;
}

/**
 * Decorative item icon. The 600-item corpus resolves one `ui:item-icon-*`
 * entry per item; the shared 8x4 T0 sheet remains only as compatibility
 * fallback when the pack has no per-item entry.
 */
export function ItemIcon({
  itemId,
  menu,
}: {
  readonly itemId: string;
  readonly menu?: MenuCatalog;
}): ReactElement | null {
  const perItemUrl = menu?.itemIconUrls?.[itemId] ?? null;
  if (perItemUrl !== null) {
    return (
      <span
        className="pw-item-icon pw-item-icon-per-item"
        aria-hidden="true"
        style={{
          backgroundImage: `url("${perItemUrl}")`,
          backgroundPosition: 'center',
          backgroundSize: 'contain',
        }}
      />
    );
  }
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
      {view.showsRecoilCounter && (
        <div>
          <dt>{UI_STRINGS.menus.party.recoilDamage}</dt>
          <dd>{view.recoilDamage}</dd>
        </div>
      )}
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

/**
 * The shared move-learning confirmation used by TMs and the Move Reminder.
 * With room it confirms the teach; with four known moves it offers each known
 * move to replace, mirroring the battle move-learning prompt. Every action is
 * a plain button so keyboard and screen-reader use is complete.
 */
export function MoveLearnPrompt({
  moveName,
  knownMoves,
  onLearn,
  onDecline,
}: {
  readonly moveName: string;
  readonly knownMoves: readonly {
    readonly moveId: string;
    readonly name: string;
  }[];
  readonly onLearn: (forgetMoveId?: string) => void;
  readonly onDecline: () => void;
}): ReactElement {
  const strings = UI_STRINGS.menus.fieldUse;
  const full = knownMoves.length >= 4;
  const heading = full
    ? strings.forgetHeading(moveName)
    : strings.teachHeading(moveName);
  const hint = full ? strings.forgetHint : strings.teachHint;
  return (
    <TrayPanel
      label={heading}
      onClose={onDecline}
      className="pw-move-learn"
    >
      <h3>{heading}</h3>
      <p className="pw-hint">{hint}</p>
      {full ? (
        <ul>
          {knownMoves.map((move) => (
            <li key={move.moveId}>
              <button
                type="button"
                onClick={() => onLearn(move.moveId)}
              >
                {strings.forgetMove(move.name)}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <button type="button" className="pw-primary" onClick={() => onLearn()}>
          {strings.teach(moveName)}
        </button>
      )}
      <button type="button" onClick={onDecline}>
        {strings.dontTeach}
      </button>
    </TrayPanel>
  );
}

/** Confirmation for a field item that changes the target immediately. */
export function ConfirmItemUse({
  itemName,
  targetName,
  onConfirm,
  onCancel,
}: {
  readonly itemName: string;
  readonly targetName: string;
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
}): ReactElement {
  const strings = UI_STRINGS.menus.fieldUse;
  const heading = strings.confirmHeading(itemName, targetName);
  const cancelRef = useRef<HTMLButtonElement>(null);
  return (
    <TrayPanel
      label={heading}
      role="alertdialog"
      onClose={onCancel}
      initialFocus={() => cancelRef.current}
    >
      <h3>{heading}</h3>
      <button type="button" className="pw-primary" onClick={onConfirm}>
        {strings.confirm}
      </button>
      <button ref={cancelRef} type="button" onClick={onCancel}>
        {strings.cancel}
      </button>
    </TrayPanel>
  );
}

/**
 * Shared rename form for Pokémon nicknames and Storage box names. Submission
 * is a normal form so Enter and the Save button both work keyboard-only.
 */
export function RenameForm({
  heading,
  label,
  initialName,
  placeholder,
  hint,
  saveLabel,
  onSave,
  onCancel,
}: {
  readonly heading: string;
  readonly label: string;
  readonly initialName: string;
  readonly placeholder?: string;
  readonly hint: string;
  readonly saveLabel: string;
  readonly onSave: (name: string) => void;
  readonly onCancel: () => void;
}): ReactElement {
  const inputId = useId();
  const hintId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(initialName);
  return (
    <TrayPanel
      label={heading}
      onClose={onCancel}
      initialFocus={() => inputRef.current}
      className="pw-rename-tray"
    >
      <form
        className="pw-rename"
        aria-label={heading}
        onSubmit={(event) => {
          event.preventDefault();
          onSave(name);
        }}
      >
        <h3>{heading}</h3>
        <label htmlFor={inputId}>{label}</label>
        <input
          ref={inputRef}
          id={inputId}
          type="text"
          value={name}
          placeholder={placeholder}
          aria-describedby={hintId}
          onChange={(event) => setName(event.currentTarget.value)}
        />
        <p id={hintId} className="pw-hint">
          {hint}
        </p>
        <button type="submit" className="pw-primary">
          {saveLabel}
        </button>
        <button type="button" onClick={onCancel}>
          {UI_STRINGS.cancel}
        </button>
      </form>
    </TrayPanel>
  );
}

/** Shared release confirmation: a plain alertdialog with keyboard actions. */
export function ReleaseConfirm({
  heading,
  warning,
  confirmLabel,
  onConfirm,
  onCancel,
}: {
  readonly heading: string;
  readonly warning: string;
  readonly confirmLabel: string;
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
}): ReactElement {
  const cancelRef = useRef<HTMLButtonElement>(null);
  return (
    <TrayPanel
      label={heading}
      role="alertdialog"
      onClose={onCancel}
      initialFocus={() => cancelRef.current}
    >
      <h3>{heading}</h3>
      <p className="pw-hint">{warning}</p>
      <button type="button" className="pw-danger" onClick={onConfirm}>
        {confirmLabel}
      </button>
      <button ref={cancelRef} type="button" onClick={onCancel}>
        {UI_STRINGS.cancel}
      </button>
    </TrayPanel>
  );
}

/** The Party/Storage rename tray, wired to the shared rename command. */
export function MonRenameTray({
  view,
  dispatch,
  onClose,
}: {
  readonly view: Pick<
    MenuMonView,
    'instanceId' | 'name' | 'nickname' | 'speciesName'
  >;
  readonly dispatch: (command: AppCommand) => void;
  readonly onClose: () => void;
}): ReactElement {
  const strings = UI_STRINGS.menus.party;
  return (
    <RenameForm
      heading={strings.renameHeading(view.name)}
      label={strings.nicknameLabel(view.name)}
      initialName={view.nickname ?? ''}
      placeholder={view.speciesName}
      hint={strings.nicknameHint}
      saveLabel={strings.saveName}
      onSave={(name) => {
        dispatch({
          type: 'pokemon.rename',
          instanceId: view.instanceId,
          name,
        });
        onClose();
      }}
      onCancel={onClose}
    />
  );
}

/** The Party/Storage release confirmation, wired to the shared release command. */
export function MonReleaseTray({
  view,
  dispatch,
  onClose,
}: {
  readonly view: Pick<MenuMonView, 'instanceId' | 'name'>;
  readonly dispatch: (command: AppCommand) => void;
  readonly onClose: () => void;
}): ReactElement {
  const strings = UI_STRINGS.menus.party;
  return (
    <ReleaseConfirm
      heading={strings.releaseHeading(view.name)}
      warning={strings.releaseWarning}
      confirmLabel={strings.releaseConfirm}
      onConfirm={() => {
        dispatch({ type: 'pokemon.release', instanceId: view.instanceId });
        onClose();
      }}
      onCancel={onClose}
    />
  );
}
