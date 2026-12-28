import {
  DEFAULT_CONTROL_BINDINGS,
  actionsForCode,
  directionForCode,
  type AppCommand,
  type ControlBindings,
} from '@pokeworld/application';

export {
  DEFAULT_CONTROL_BINDINGS,
  DEFAULT_KEY_BINDINGS,
  FIXED_ARROW_DIRECTIONS,
  FIXED_MENU_ALIAS,
  INPUT_ACTIONS,
  actionForCode,
  actionsForCode,
  actionsForEvent,
  ariaKeyShortcut,
  controlKeyLabel,
  directionForCode,
  findControlConflict,
  fixedAliasAllowsAction,
  fixedArrowDirectionForCode,
  isFixedActivateCode,
  isFixedActivateEvent,
  isFixedAliasCode,
  isInteractCode,
  isKeyboardCode,
  isRunCode,
  keyboardCodeFromEvent,
  normalizeControlBindings,
  setControlBinding,
  type ControlBinding,
  type ControlBindingSource,
  type ControlBindings,
  type ControlConflict,
  type ControlSlot,
  type InputAction,
  type KeyBinding,
  type KeyboardLikeEvent,
  type SetControlBindingResult,
} from '@pokeworld/application';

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

export interface OverworldKeyboardOptions {
  readonly dispatch: (command: AppCommand) => void;
  /** False while the scene is not the active screen (menus, battle, saving). */
  readonly isEnabled?: () => boolean;
  readonly target?: Window;
  readonly now?: () => number;
  /** True when the save has the bike/dash field ability unlocked. */
  readonly hasBikeDash?: () => boolean;
  /**
   * The remappable bindings. Pass a function to read the live device
   * settings without tearing down the listener when Settings changes.
   */
  readonly bindings?: ControlBindings | (() => ControlBindings);
}

/**
 * Bind the current gameplay keys to semantic commands. It only dispatches
 * `world.step`, `world.interact`, and `menu.open`; the pure application
 * handlers own collision, facing, and transitions, so the scene/input never
 * mutates game state.
 */
export function bindOverworldKeyboard(
  options: OverworldKeyboardOptions,
): () => void {
  const target = options.target ?? window;
  const now = options.now ?? (() => performance.now());
  const isEnabled = options.isEnabled ?? (() => true);
  const source = options.bindings;
  const readBindings = (): ControlBindings => {
    if (typeof source === 'function') return source();
    return source ?? DEFAULT_CONTROL_BINDINGS;
  };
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
    const bindings = readBindings();
    const actions = actionsForCode(event.code, bindings);
    if (actions.includes('run')) {
      running = true;
      return;
    }
    const direction = directionForCode(event.code, bindings);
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
    if (actions.includes('interact')) {
      event.preventDefault();
      if (!event.repeat) options.dispatch({ type: 'world.interact' });
      return;
    }
    if (actions.includes('menu')) {
      // Esc and M open the pause hub from the overworld (#26); Escape inside
      // a menu is owned by the overlay focus trap, one level at a time.
      event.preventDefault();
      if (!event.repeat) options.dispatch({ type: 'menu.open' });
    }
  };

  const onKeyUp = (event: KeyboardEvent): void => {
    if (actionsForCode(event.code, readBindings()).includes('run')) {
      running = false;
    }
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
