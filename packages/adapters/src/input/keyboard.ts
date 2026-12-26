import type { AppCommand } from '@pokeworld/application';
import type { MapDirection } from '@pokeworld/core';

/**
 * The accepted #26 default keyboard bindings. Remapping is M2; this table is
 * the single source both the pure resolver and later remapping UI read.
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

export interface KeyBinding {
  readonly action: InputAction;
  /** `KeyboardEvent.code` values (layout-independent). */
  readonly codes: readonly string[];
}

export const DEFAULT_KEY_BINDINGS: readonly KeyBinding[] = [
  { action: 'move-up', codes: ['KeyW', 'ArrowUp'] },
  { action: 'move-down', codes: ['KeyS', 'ArrowDown'] },
  { action: 'move-left', codes: ['KeyA', 'ArrowLeft'] },
  { action: 'move-right', codes: ['KeyD', 'ArrowRight'] },
  { action: 'run', codes: ['ShiftLeft', 'ShiftRight'] },
  { action: 'interact', codes: ['KeyE'] },
  { action: 'confirm', codes: ['Enter', 'Space'] },
  { action: 'cancel', codes: ['Escape', 'Backspace'] },
  { action: 'menu', codes: ['KeyM', 'Escape'] },
];

/** Walk/run repeat intervals while a direction key is held. */
export const WALK_STEP_INTERVAL_MS = 180;
export const RUN_STEP_INTERVAL_MS = 85;
/**
 * The bike/dash field upgrade raises the same hold-Run speed without adding
 * an input. The upgrade is a permanent field ability in the save, never a new
 * key binding.
 */
export const BIKE_DASH_STEP_INTERVAL_MS = 55;

export function stepIntervalMs(running: boolean, hasBikeDash: boolean): number {
  if (!running) return WALK_STEP_INTERVAL_MS;
  return hasBikeDash ? BIKE_DASH_STEP_INTERVAL_MS : RUN_STEP_INTERVAL_MS;
}

const DIRECTION_BY_ACTION: Readonly<
  Partial<Record<InputAction, MapDirection>>
> = {
  'move-up': 'up',
  'move-down': 'down',
  'move-left': 'left',
  'move-right': 'right',
};

export function actionsForCode(
  code: string,
  bindings: readonly KeyBinding[] = DEFAULT_KEY_BINDINGS,
): readonly InputAction[] {
  return bindings
    .filter((binding) => binding.codes.includes(code))
    .map((binding) => binding.action);
}

export function actionForCode(
  code: string,
  bindings: readonly KeyBinding[] = DEFAULT_KEY_BINDINGS,
): InputAction | null {
  return actionsForCode(code, bindings)[0] ?? null;
}

/** The direction a physical key steps, or null when it is not a movement key. */
export function directionForCode(
  code: string,
  bindings: readonly KeyBinding[] = DEFAULT_KEY_BINDINGS,
): MapDirection | null {
  for (const action of actionsForCode(code, bindings)) {
    const direction = DIRECTION_BY_ACTION[action];
    if (direction !== undefined) return direction;
  }
  return null;
}

export function isRunCode(code: string): boolean {
  return actionsForCode(code).includes('run');
}

export function isInteractCode(code: string): boolean {
  return actionsForCode(code).includes('interact');
}

export interface OverworldKeyboardOptions {
  readonly dispatch: (command: AppCommand) => void;
  /** False while the scene is not the active screen (menus, battle, saving). */
  readonly isEnabled?: () => boolean;
  readonly target?: Window;
  readonly now?: () => number;
  /** True when the save has the bike/dash field ability unlocked. */
  readonly hasBikeDash?: () => boolean;
}

/**
 * Bind the default keys to semantic commands. It only dispatches `world.step`
 * and `world.interact`; the pure application handlers own collision, facing,
 * and transitions, so the scene/input never mutates game state.
 */
export function bindOverworldKeyboard(
  options: OverworldKeyboardOptions,
): () => void {
  const target = options.target ?? window;
  const now = options.now ?? (() => performance.now());
  const isEnabled = options.isEnabled ?? (() => true);
  const heldMovement = new Set<string>();
  let running = false;
  let lastStepAt = Number.NEGATIVE_INFINITY;

  const reset = (): void => {
    heldMovement.clear();
    running = false;
    lastStepAt = Number.NEGATIVE_INFINITY;
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    if (!isEnabled()) return;
    if (isRunCode(event.code)) {
      running = true;
      return;
    }
    const direction = directionForCode(event.code);
    if (direction !== null) {
      event.preventDefault();
      heldMovement.add(event.code);
      const interval = stepIntervalMs(
        running,
        options.hasBikeDash?.() === true,
      );
      const at = now();
      if (at - lastStepAt < interval) return;
      lastStepAt = at;
      options.dispatch({ type: 'world.step', direction });
      return;
    }
    if (isInteractCode(event.code)) {
      event.preventDefault();
      if (!event.repeat) options.dispatch({ type: 'world.interact' });
      return;
    }
    if (actionsForCode(event.code).includes('menu')) {
      // Esc and M open the pause hub from the overworld (#26); Escape inside
      // a menu is owned by the overlay focus trap, one level at a time.
      event.preventDefault();
      if (!event.repeat) options.dispatch({ type: 'menu.open' });
    }
  };

  const onKeyUp = (event: KeyboardEvent): void => {
    if (isRunCode(event.code)) running = false;
    if (heldMovement.delete(event.code) && heldMovement.size === 0) {
      lastStepAt = Number.NEGATIVE_INFINITY;
    }
  };

  target.addEventListener('keydown', onKeyDown);
  target.addEventListener('keyup', onKeyUp);
  target.addEventListener('blur', reset);
  return () => {
    target.removeEventListener('keydown', onKeyDown);
    target.removeEventListener('keyup', onKeyUp);
    target.removeEventListener('blur', reset);
  };
}
