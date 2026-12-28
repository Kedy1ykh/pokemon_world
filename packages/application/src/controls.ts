import type { MapDirection } from '@pokeworld/core';

/**
 * The remappable gameplay actions from #26. Each action keeps one primary
 * binding and an optional alternate binding, stored device-level beside the
 * other settings. Fixed browser aliases (Tab focus, Enter/Space activation,
 * Esc closure, arrow navigation inside a focused menu/grid) are handled by
 * the DOM surfaces and are never part of this table.
 */
export const INPUT_ACTIONS = [
  'move-up',
  'move-down',
  'move-left',
  'move-right',
  'run',
  'interact',
  'confirm',
  'cancel',
  'menu',
] as const;
export type InputAction = (typeof INPUT_ACTIONS)[number];

export type ControlSlot = 'primary' | 'alternate';

export interface ControlBinding {
  readonly primary: string | null;
  readonly alternate: string | null;
}

export type ControlBindings = Readonly<Record<InputAction, ControlBinding>>;

/** The accepted #26 defaults, with every assigned key code used once. */
export const DEFAULT_CONTROL_BINDINGS: ControlBindings = {
  'move-up': { primary: 'KeyW', alternate: 'ArrowUp' },
  'move-down': { primary: 'KeyS', alternate: 'ArrowDown' },
  'move-left': { primary: 'KeyA', alternate: 'ArrowLeft' },
  'move-right': { primary: 'KeyD', alternate: 'ArrowRight' },
  run: { primary: 'ShiftLeft', alternate: 'ShiftRight' },
  interact: { primary: 'KeyE', alternate: null },
  confirm: { primary: 'Enter', alternate: 'Space' },
  cancel: { primary: 'Escape', alternate: 'Backspace' },
  // The fixed Esc alias still opens the overworld menu (#26); Menu's own
  // remappable default is M with no alternate.
  menu: { primary: 'KeyM', alternate: null },
};

/** The fixed overworld menu alias from #26, kept outside the remappable table. */
export const FIXED_MENU_ALIAS = 'Escape';

/**
 * Fixed browser/system aliases from #26. They always stay active even when a
 * key is also bound to a gameplay action; capture never transfers them to an
 * unrelated action. Tab is navigation-only; Enter/Space belong to Confirm,
 * Esc to Cancel, and the arrow keys to the movement actions.
 */
const FIXED_ALIAS_OWNERS: readonly {
  readonly codes: readonly string[];
  readonly actions: readonly InputAction[];
}[] = [
  { codes: ['Tab'], actions: [] },
  { codes: ['Enter', 'NumpadEnter', 'Space'], actions: ['confirm'] },
  { codes: ['Escape'], actions: ['cancel'] },
  {
    codes: ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'],
    actions: ['move-up', 'move-down', 'move-left', 'move-right'],
  },
];

function fixedAliasActions(code: string): readonly InputAction[] | null {
  const group = FIXED_ALIAS_OWNERS.find((owner) =>
    owner.codes.includes(code),
  );
  return group === undefined ? null : group.actions;
}

export function isFixedAliasCode(code: string): boolean {
  return fixedAliasActions(code) !== null;
}

/** True when `action` may use this fixed-alias key as a binding. */
export function fixedAliasAllowsAction(
  code: string,
  action: InputAction,
): boolean {
  const allowed = fixedAliasActions(code);
  return allowed === null || allowed.includes(action);
}

/** Enter/Space/Spacebar always activate the focused DOM control or Confirm. */
export function isFixedActivateCode(code: string): boolean {
  return code === 'Enter' || code === 'NumpadEnter' || code === 'Space';
}

/**
 * Legacy flat binding view kept for existing public callers and tests: each
 * action lists its configured codes in primary then alternate order. The
 * fixed Esc menu alias is included on Menu to preserve the accepted #26
 * keyboard table.
 */
export interface KeyBinding {
  readonly action: InputAction;
  /** `KeyboardEvent.code` values (layout-independent). */
  readonly codes: readonly string[];
}

export const DEFAULT_KEY_BINDINGS: readonly KeyBinding[] = INPUT_ACTIONS.map(
  (action): KeyBinding => {
    const binding = DEFAULT_CONTROL_BINDINGS[action];
    const codes = [binding.primary, binding.alternate].filter(
      (code): code is string => code !== null,
    );
    if (action === 'menu' && !codes.includes(FIXED_MENU_ALIAS)) {
      codes.push(FIXED_MENU_ALIAS);
    }
    return { action, codes };
  },
);

export type ControlBindingSource =
  | ControlBindings
  | readonly KeyBinding[]
  | undefined;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** KeyboardEvent.code values are short identifiers such as KeyA/ArrowUp. */
export function isKeyboardCode(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= 32 &&
    value !== 'Unidentified' &&
    /^[A-Za-z][A-Za-z0-9]*$/.test(value)
  );
}

function legacyBindings(source: readonly KeyBinding[]): ControlBindings {
  const result = {} as Record<InputAction, ControlBinding>;
  for (const action of INPUT_ACTIONS) {
    const entry = source.find((binding) => binding.action === action);
    if (entry === undefined) {
      result[action] = DEFAULT_CONTROL_BINDINGS[action];
      continue;
    }
    result[action] = {
      primary: entry.codes[0] ?? null,
      alternate: entry.codes[1] ?? null,
    };
  }
  return result;
}

function asBindings(source: ControlBindingSource): ControlBindings {
  if (source === undefined) return DEFAULT_CONTROL_BINDINGS;
  if (Array.isArray(source)) return legacyBindings(source);
  return source as ControlBindings;
}

function codesFor(binding: ControlBinding): readonly string[] {
  return [binding.primary, binding.alternate].filter(
    (code): code is string => code !== null,
  );
}

/** Every action whose primary or alternate binding is `code`. */
export function actionsForCode(
  code: string,
  bindings: ControlBindingSource = DEFAULT_CONTROL_BINDINGS,
): readonly InputAction[] {
  const resolved = asBindings(bindings);
  const actions: InputAction[] = INPUT_ACTIONS.filter((action) =>
    codesFor(resolved[action]).includes(code),
  );
  // Fixed browser/DOM alias: Esc always closes the top overlay and also
  // opens the pause hub from the overworld. Remapping does not remove it.
  if (code === FIXED_MENU_ALIAS && !actions.includes('menu')) {
    actions.push('menu');
  }
  return actions;
}

export function actionForCode(
  code: string,
  bindings: ControlBindingSource = DEFAULT_CONTROL_BINDINGS,
): InputAction | null {
  return actionsForCode(code, bindings)[0] ?? null;
}

const DIRECTION_BY_ACTION: Readonly<
  Partial<Record<InputAction, MapDirection>>
> = {
  'move-up': 'up',
  'move-down': 'down',
  'move-left': 'left',
  'move-right': 'right',
};

/** The direction a physical key steps, or null when it is not a movement key. */
export function directionForCode(
  code: string,
  bindings: ControlBindingSource = DEFAULT_CONTROL_BINDINGS,
): MapDirection | null {
  for (const action of actionsForCode(code, bindings)) {
    const direction = DIRECTION_BY_ACTION[action];
    if (direction !== undefined) return direction;
  }
  return null;
}

export function isRunCode(
  code: string,
  bindings: ControlBindingSource = DEFAULT_CONTROL_BINDINGS,
): boolean {
  return actionsForCode(code, bindings).includes('run');
}

export function isInteractCode(
  code: string,
  bindings: ControlBindingSource = DEFAULT_CONTROL_BINDINGS,
): boolean {
  return actionsForCode(code, bindings).includes('interact');
}

/** The DOM key event shape the pure code resolver needs (no DOM dependency). */
export interface KeyboardLikeEvent {
  readonly code?: string;
  readonly key?: string;
}

/**
 * Resolve one KeyboardEvent to its layout-independent code. Real browsers
 * always fill `code`; the key fallback keeps synthetic/older events working.
 */
export function keyboardCodeFromEvent(event: KeyboardLikeEvent): string {
  if (typeof event.code === 'string' && event.code.length > 0) {
    return event.code;
  }
  const key = event.key ?? '';
  switch (key) {
    case ' ':
    case 'Spacebar':
      return 'Space';
    case 'Enter':
    case 'Escape':
    case 'Backspace':
    case 'Tab':
    case 'Delete':
    case 'Insert':
    case 'Home':
    case 'End':
    case 'PageUp':
    case 'PageDown':
    case 'ArrowUp':
    case 'ArrowDown':
    case 'ArrowLeft':
    case 'ArrowRight':
    case 'ShiftLeft':
    case 'ShiftRight':
    case 'ControlLeft':
    case 'ControlRight':
    case 'AltLeft':
    case 'AltRight':
    case 'MetaLeft':
    case 'MetaRight':
      return key;
    case 'Shift':
      return 'ShiftLeft';
    case 'Control':
      return 'ControlLeft';
    case 'Alt':
      return 'AltLeft';
    case 'Meta':
      return 'MetaLeft';
    default:
      break;
  }
  if (/^[a-zA-Z]$/.test(key)) return `Key${key.toUpperCase()}`;
  if (/^[0-9]$/.test(key)) return `Digit${key}`;
  return key;
}

/** True when a DOM event is the fixed Enter/Space activation alias. */
export function isFixedActivateEvent(event: KeyboardLikeEvent): boolean {
  return isFixedActivateCode(keyboardCodeFromEvent(event));
}

/** Fixed arrow navigation aliases for a focused menu or grid (#26). */
export const FIXED_ARROW_DIRECTIONS: Readonly<
  Record<string, MapDirection>
> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
};

export function fixedArrowDirectionForCode(
  code: string,
): MapDirection | null {
  return FIXED_ARROW_DIRECTIONS[code] ?? null;
}

/** Every action triggered by a DOM key event under the given bindings. */
export function actionsForEvent(
  event: KeyboardLikeEvent,
  bindings: ControlBindingSource = DEFAULT_CONTROL_BINDINGS,
): readonly InputAction[] {
  return actionsForCode(keyboardCodeFromEvent(event), bindings);
}

const KEY_LABELS: Readonly<Record<string, string>> = {
  ArrowUp: 'Arrow Up',
  ArrowDown: 'Arrow Down',
  ArrowLeft: 'Arrow Left',
  ArrowRight: 'Arrow Right',
  ShiftLeft: 'Left Shift',
  ShiftRight: 'Right Shift',
  ControlLeft: 'Left Ctrl',
  ControlRight: 'Right Ctrl',
  AltLeft: 'Left Alt',
  AltRight: 'Right Alt',
  MetaLeft: 'Left Meta',
  MetaRight: 'Right Meta',
  Space: 'Space',
  Enter: 'Enter',
  NumpadEnter: 'Numpad Enter',
  Escape: 'Esc',
  Backspace: 'Backspace',
  Tab: 'Tab',
  CapsLock: 'Caps Lock',
  Delete: 'Delete',
  Insert: 'Insert',
  Home: 'Home',
  End: 'End',
  PageUp: 'Page Up',
  PageDown: 'Page Down',
  Minus: '-',
  Equal: '=',
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Semicolon: ';',
  Quote: "'",
  Backquote: '`',
  Comma: ',',
  Period: '.',
  Slash: '/',
  NumpadAdd: 'Numpad +',
  NumpadSubtract: 'Numpad -',
  NumpadMultiply: 'Numpad *',
  NumpadDivide: 'Numpad /',
  NumpadDecimal: 'Numpad .',
};

/** A short text label for a key code, used by prompts and the Controls UI. */
export function controlKeyLabel(code: string | null): string | null {
  if (code === null) return null;
  const letter = /^Key([A-Z])$/.exec(code);
  if (letter !== null) return letter[1]!;
  const digit = /^Digit([0-9])$/.exec(code);
  if (digit !== null) return digit[1]!;
  const numpad = /^Numpad([0-9])$/.exec(code);
  if (numpad !== null) return `Numpad ${numpad[1]}`;
  return KEY_LABELS[code] ?? code;
}

/** `aria-keyshortcuts` text for one binding code. */
export function ariaKeyShortcut(code: string | null): string | null {
  if (code === null) return null;
  const letter = /^Key([A-Z])$/.exec(code);
  if (letter !== null) return letter[1]!;
  const digit = /^Digit([0-9])$/.exec(code);
  if (digit !== null) return digit[1]!;
  if (/^Arrow/.test(code)) return code;
  if (code === 'ShiftLeft' || code === 'ShiftRight') return 'Shift';
  if (code === 'ControlLeft' || code === 'ControlRight') return 'Control';
  if (code === 'AltLeft' || code === 'AltRight') return 'Alt';
  if (code === 'MetaLeft' || code === 'MetaRight') return 'Meta';
  if (code === 'Space') return 'Space';
  switch (code) {
    case 'Escape':
      return 'Escape';
    case 'Enter':
    case 'Backspace':
    case 'Tab':
    case 'Delete':
    case 'Insert':
    case 'Home':
    case 'End':
    case 'PageUp':
    case 'PageDown':
      return code;
    default:
      return controlKeyLabel(code) ?? code;
  }
}

export interface ControlConflict {
  readonly action: InputAction;
  readonly slot: ControlSlot;
}

/** Find another assigned slot (possibly the same action) already using `code`. */
export function findControlConflict(
  bindings: ControlBindings,
  action: InputAction,
  slot: ControlSlot,
  code: string,
): ControlConflict | null {
  for (const candidate of INPUT_ACTIONS) {
    for (const candidateSlot of ['primary', 'alternate'] as const) {
      if (candidate === action && candidateSlot === slot) continue;
      if (bindings[candidate][candidateSlot] === code) {
        return { action: candidate, slot: candidateSlot };
      }
    }
  }
  return null;
}

export type SetControlBindingResult =
  | { readonly ok: true; readonly bindings: ControlBindings }
  | { readonly ok: false; readonly reason: 'invalid' }
  | {
      readonly ok: false;
      readonly reason: 'reserved';
      readonly code: string;
    }
  | {
      readonly ok: false;
      readonly reason: 'conflict';
      readonly conflict: ControlConflict;
    };

/**
 * Assign (or clear an alternate) binding. Pure: the caller receives a new
 * table or a conflict to report, and stored settings never get a conflict.
 */
export function setControlBinding(
  bindings: ControlBindings,
  action: InputAction,
  slot: ControlSlot,
  code: string | null,
): SetControlBindingResult {
  if (!INPUT_ACTIONS.includes(action)) return { ok: false, reason: 'invalid' };
  if (slot !== 'primary' && slot !== 'alternate') {
    return { ok: false, reason: 'invalid' };
  }
  if (code === null) {
    // A primary binding is mandatory; only the optional alternate clears.
    if (slot === 'primary') return { ok: false, reason: 'invalid' };
    if (bindings[action].alternate === null) return { ok: true, bindings };
    return {
      ok: true,
      bindings: {
        ...bindings,
        [action]: { ...bindings[action], alternate: null },
      },
    };
  }
  if (!isKeyboardCode(code)) return { ok: false, reason: 'invalid' };
  if (bindings[action][slot] === code) return { ok: true, bindings };
  if (!fixedAliasAllowsAction(code, action)) {
    return { ok: false, reason: 'reserved', code };
  }
  const conflict = findControlConflict(bindings, action, slot, code);
  if (conflict !== null) {
    return { ok: false, reason: 'conflict', conflict };
  }
  return {
    ok: true,
    bindings: {
      ...bindings,
      [action]: { ...bindings[action], [slot]: code },
    },
  };
}

function readSlot(
  value: unknown,
  fallback: string | null,
  allowNull: boolean,
): string | null {
  if (value === undefined) return fallback;
  if (value === null) return allowNull ? null : fallback;
  if (isKeyboardCode(value)) return value;
  return fallback;
}

const FREE_FALLBACK_CODES: readonly string[] = [
  'KeyQ',
  'KeyZ',
  'KeyX',
  'KeyC',
  'KeyV',
  'KeyB',
  'KeyN',
  'KeyH',
  'KeyJ',
  'KeyK',
  'KeyL',
  'KeyU',
  'KeyI',
  'KeyO',
  'KeyP',
  'KeyF',
  'KeyG',
  'KeyT',
  'KeyY',
  'KeyR',
  'Digit0',
  'Digit1',
  'Digit2',
  'Digit3',
  'Digit4',
  'Digit5',
  'Digit6',
  'Digit7',
  'Digit8',
  'Digit9',
];

function freeFallbackCode(
  used: ReadonlySet<string>,
  otherSlotCode: string | null,
): string {
  for (const code of FREE_FALLBACK_CODES) {
    if (!used.has(code) && code !== otherSlotCode) return code;
  }
  // The pool is larger than the action table; this is a defensive last resort.
  for (let offset = 0; offset < 26; offset += 1) {
    const code = `Key${String.fromCharCode(65 + offset)}`;
    if (!used.has(code) && code !== otherSlotCode) return code;
  }
  return 'KeyQ';
}

/**
 * Read stored/partial control bindings defensively. Missing actions and
 * damaged slots fall back to accepted defaults; explicit alternate nulls stay
 * unbound; fixed browser aliases stay with their owning actions; duplicate
 * assigned codes are resolved deterministically so stored settings can never
 * produce an ambiguous key or leave an action without a primary binding.
 */
export function normalizeControlBindings(input: unknown): ControlBindings {
  const defaults = DEFAULT_CONTROL_BINDINGS;
  if (!isRecord(input)) return defaults;
  const parsed = {} as Record<InputAction, ControlBinding>;
  for (const action of INPUT_ACTIONS) {
    const raw = input[action];
    const entry = isRecord(raw) ? raw : {};
    const primary = readSlot(entry['primary'], defaults[action].primary, false);
    const alternate = readSlot(
      entry['alternate'],
      defaults[action].alternate,
      true,
    );
    parsed[action] = {
      primary:
        primary !== null && fixedAliasAllowsAction(primary, action)
          ? primary
          : defaults[action].primary,
      alternate:
        alternate === null || fixedAliasAllowsAction(alternate, action)
          ? alternate
          : defaults[action].alternate,
    };
  }
  const used = new Set<string>();
  const result = {} as Record<InputAction, ControlBinding>;
  for (const action of INPUT_ACTIONS) {
    result[action] = { primary: null, alternate: null };
  }
  const entries: {
    readonly action: InputAction;
    readonly slot: ControlSlot;
    readonly code: string | null;
    readonly isDefault: boolean;
  }[] = [];
  for (const action of INPUT_ACTIONS) {
    for (const slot of ['primary', 'alternate'] as const) {
      entries.push({
        action,
        slot,
        code: parsed[action][slot],
        isDefault: parsed[action][slot] === defaults[action][slot],
      });
    }
  }
  const tryAssign = (
    action: InputAction,
    slot: ControlSlot,
    code: string | null,
  ): boolean => {
    if (code === null || used.has(code)) return false;
    const other = slot === 'primary' ? result[action].alternate : result[action].primary;
    if (other === code) return false;
    result[action] = { ...result[action], [slot]: code };
    used.add(code);
    return true;
  };
  // Defaults claim their keys first so a custom binding cannot steal another
  // action's accepted default and leave that action unbound.
  for (const entry of entries) {
    if (entry.isDefault) tryAssign(entry.action, entry.slot, entry.code);
  }
  for (const entry of entries) {
    if (entry.isDefault || result[entry.action][entry.slot] !== null) continue;
    if (entry.code === null) continue;
    if (tryAssign(entry.action, entry.slot, entry.code)) continue;
    const fallback = defaults[entry.action][entry.slot];
    if (tryAssign(entry.action, entry.slot, fallback)) continue;
    if (entry.slot === 'primary') {
      const other = result[entry.action].alternate;
      const code = freeFallbackCode(used, other);
      result[entry.action] = { ...result[entry.action], primary: code };
      used.add(code);
    } else {
      result[entry.action] = { ...result[entry.action], alternate: null };
    }
  }
  return result;
}
