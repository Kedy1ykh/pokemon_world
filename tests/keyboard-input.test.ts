// @vitest-environment jsdom
// @vitest-environment-options {"pretendToBeVisual": true}
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CONTROL_BINDINGS,
  normalizeControlBindings,
  type AppCommand,
} from '@pokeworld/application';
import {
  BIKE_DASH_STEP_INTERVAL_MS,
  DEFAULT_KEY_BINDINGS,
  RUN_STEP_INTERVAL_MS,
  WALK_STEP_INTERVAL_MS,
  stepIntervalMs,
  actionForCode,
  actionsForCode,
  bindOverworldKeyboard,
  directionForCode,
  isInteractCode,
  isRunCode,
} from '@pokeworld/adapters/browser';

describe('accepted default keyboard bindings', () => {
  it('maps WASD and arrows to the four directions and Shift to run', () => {
    expect(directionForCode('KeyW')).toBe('up');
    expect(directionForCode('ArrowUp')).toBe('up');
    expect(directionForCode('KeyS')).toBe('down');
    expect(directionForCode('ArrowDown')).toBe('down');
    expect(directionForCode('KeyA')).toBe('left');
    expect(directionForCode('ArrowLeft')).toBe('left');
    expect(directionForCode('KeyD')).toBe('right');
    expect(directionForCode('ArrowRight')).toBe('right');
    expect(isRunCode('ShiftLeft')).toBe(true);
    expect(isRunCode('ShiftRight')).toBe(true);
    expect(actionForCode('KeyW')).toBe('move-up');
  });

  it('maps E to interact and the accepted confirm/cancel/menu keys', () => {
    expect(isInteractCode('KeyE')).toBe(true);
    expect(actionForCode('Enter')).toBe('confirm');
    expect(actionForCode('Space')).toBe('confirm');
    expect(actionsForCode('Escape')).toEqual(['cancel', 'menu']);
    expect(actionForCode('Backspace')).toBe('cancel');
    expect(actionForCode('KeyM')).toBe('menu');
    expect(DEFAULT_KEY_BINDINGS.find((binding) => binding.action === 'interact')?.codes).toEqual([
      'KeyE',
    ]);
  });

  it('reports no action for unbound keys', () => {
    expect(actionsForCode('KeyQ')).toEqual([]);
    expect(actionForCode('KeyQ')).toBeNull();
    expect(directionForCode('KeyQ')).toBeNull();
  });
});

describe('overworld keyboard to semantic commands', () => {
  it('dispatches steps, throttles repeats, and lets Shift run tighten the cadence', () => {
    const commands: AppCommand[] = [];
    let now = 0;
    const unbind = bindOverworldKeyboard({
      dispatch: (command) => commands.push(command),
      target: window,
      now: () => now,
    });
    const press = (code: string) =>
      window.dispatchEvent(
        new KeyboardEvent('keydown', { code, bubbles: true, cancelable: true }),
      );
    const release = (code: string) =>
      window.dispatchEvent(
        new KeyboardEvent('keyup', { code, bubbles: true, cancelable: true }),
      );

    press('KeyD');
    expect(commands).toEqual([{ type: 'world.step', direction: 'right' }]);
    now = WALK_STEP_INTERVAL_MS - 1;
    press('KeyD');
    expect(commands).toHaveLength(1);
    now = WALK_STEP_INTERVAL_MS;
    press('KeyD');
    expect(commands).toHaveLength(2);
    release('KeyD');
    now += 1;

    press('ShiftLeft');
    now += 1;
    press('ArrowUp');
    now += RUN_STEP_INTERVAL_MS;
    press('ArrowUp');
    expect(commands.slice(-2)).toEqual([
      { type: 'world.step', direction: 'up' },
      { type: 'world.step', direction: 'up' },
    ]);
    unbind();
  });

  it('raises the same hold-Run cadence when bike/dash is unlocked, with no new input', () => {
    expect(stepIntervalMs(false, false)).toBe(WALK_STEP_INTERVAL_MS);
    expect(stepIntervalMs(true, false)).toBe(RUN_STEP_INTERVAL_MS);
    expect(stepIntervalMs(true, true)).toBe(BIKE_DASH_STEP_INTERVAL_MS);
    expect(stepIntervalMs(false, true)).toBe(WALK_STEP_INTERVAL_MS);
    expect(BIKE_DASH_STEP_INTERVAL_MS).toBeLessThan(RUN_STEP_INTERVAL_MS);

    const commands: AppCommand[] = [];
    let now = 0;
    let bikeDash = true;
    const unbind = bindOverworldKeyboard({
      dispatch: (command) => commands.push(command),
      target: window,
      now: () => now,
      hasBikeDash: () => bikeDash,
    });
    const press = (code: string) =>
      window.dispatchEvent(
        new KeyboardEvent('keydown', { code, bubbles: true, cancelable: true }),
      );
    press('ShiftLeft');
    press('ArrowDown');
    expect(commands).toHaveLength(1);
    now = BIKE_DASH_STEP_INTERVAL_MS - 1;
    press('ArrowDown');
    expect(commands).toHaveLength(1);
    now = BIKE_DASH_STEP_INTERVAL_MS;
    press('ArrowDown');
    expect(commands).toHaveLength(2);
    // Without the field ability the same held Run key keeps the old cadence.
    bikeDash = false;
    now += BIKE_DASH_STEP_INTERVAL_MS;
    press('ArrowDown');
    expect(commands).toHaveLength(2);
    now += RUN_STEP_INTERVAL_MS - BIKE_DASH_STEP_INTERVAL_MS;
    press('ArrowDown');
    expect(commands).toHaveLength(3);
    unbind();
  });

  it('dispatches interact on E keydown, not on auto-repeat', () => {
    const commands: AppCommand[] = [];
    const unbind = bindOverworldKeyboard({
      dispatch: (command) => commands.push(command),
      target: window,
    });
    window.dispatchEvent(
      new KeyboardEvent('keydown', { code: 'KeyE', bubbles: true, cancelable: true }),
    );
    window.dispatchEvent(
      new KeyboardEvent('keydown', {
        code: 'KeyE',
        repeat: true,
        bubbles: true,
        cancelable: true,
      }),
    );
    expect(commands).toEqual([{ type: 'world.interact' }]);
    unbind();
  });

  it('opens the pause hub from M and Escape, without auto-repeat', () => {
    const commands: AppCommand[] = [];
    const unbind = bindOverworldKeyboard({
      dispatch: (command) => commands.push(command),
      target: window,
    });
    window.dispatchEvent(
      new KeyboardEvent('keydown', { code: 'KeyM', bubbles: true, cancelable: true }),
    );
    window.dispatchEvent(
      new KeyboardEvent('keydown', { code: 'Escape', bubbles: true, cancelable: true }),
    );
    window.dispatchEvent(
      new KeyboardEvent('keydown', {
        code: 'KeyM',
        repeat: true,
        bubbles: true,
        cancelable: true,
      }),
    );
    expect(commands).toEqual([{ type: 'menu.open' }, { type: 'menu.open' }]);
    unbind();
  });

  it('ignores input while disabled', () => {
    const commands: AppCommand[] = [];
    let enabled = false;
    const unbind = bindOverworldKeyboard({
      dispatch: (command) => commands.push(command),
      isEnabled: () => enabled,
      target: window,
    });
    window.dispatchEvent(
      new KeyboardEvent('keydown', { code: 'KeyD', bubbles: true, cancelable: true }),
    );
    window.dispatchEvent(
      new KeyboardEvent('keydown', { code: 'KeyE', bubbles: true, cancelable: true }),
    );
    expect(commands).toEqual([]);
    enabled = true;
    window.dispatchEvent(
      new KeyboardEvent('keydown', { code: 'KeyE', bubbles: true, cancelable: true }),
    );
    expect(commands).toEqual([{ type: 'world.interact' }]);
    unbind();
  });

  it('uses remapped primary and alternate bindings and keeps the fixed Esc menu alias', () => {
    const bindings = normalizeControlBindings({
      'move-up': { primary: 'KeyI', alternate: 'KeyJ' },
      interact: { primary: 'KeyF', alternate: 'KeyR' },
      menu: { primary: 'KeyP', alternate: null },
    });
    const commands: AppCommand[] = [];
    let now = 0;
    const unbind = bindOverworldKeyboard({
      dispatch: (command) => commands.push(command),
      target: window,
      now: () => now,
      bindings,
    });
    const press = (code: string) =>
      window.dispatchEvent(
        new KeyboardEvent('keydown', { code, bubbles: true, cancelable: true }),
      );
    const release = (code: string) =>
      window.dispatchEvent(
        new KeyboardEvent('keyup', { code, bubbles: true, cancelable: true }),
      );

    // The old interact key is no longer bound.
    press('KeyE');
    expect(commands).toEqual([]);
    press('KeyF');
    press('KeyR');
    expect(commands).toEqual([
      { type: 'world.interact' },
      { type: 'world.interact' },
    ]);

    press('KeyW');
    expect(commands).toHaveLength(2);
    press('KeyI');
    expect(commands.at(-1)).toEqual({ type: 'world.step', direction: 'up' });
    release('KeyI');
    now += WALK_STEP_INTERVAL_MS;
    press('KeyJ');
    expect(commands.at(-1)).toEqual({ type: 'world.step', direction: 'up' });
    release('KeyJ');

    press('KeyM');
    expect(commands.filter((command) => command.type === 'menu.open')).toEqual(
      [],
    );
    press('KeyP');
    press('Escape');
    expect(commands.filter((command) => command.type === 'menu.open')).toEqual(
      [{ type: 'menu.open' }, { type: 'menu.open' }],
    );
    unbind();
  });

  it('follows a changing binding source without rebinding the listener', () => {
    const commands: AppCommand[] = [];
    let bindings = DEFAULT_CONTROL_BINDINGS;
    const unbind = bindOverworldKeyboard({
      dispatch: (command) => commands.push(command),
      target: window,
      bindings: () => bindings,
    });
    const press = (code: string) =>
      window.dispatchEvent(
        new KeyboardEvent('keydown', { code, bubbles: true, cancelable: true }),
      );
    press('KeyE');
    bindings = normalizeControlBindings({
      interact: { primary: 'KeyF', alternate: null },
    });
    press('KeyE');
    expect(commands).toEqual([{ type: 'world.interact' }]);
    press('KeyF');
    expect(commands).toEqual([
      { type: 'world.interact' },
      { type: 'world.interact' },
    ]);
    unbind();
  });
});
