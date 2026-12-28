import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CONTROL_BINDINGS,
  INPUT_ACTIONS,
  actionsForCode,
  actionsForEvent,
  createDefaultDeviceSettings,
  isFixedActivateEvent,
  normalizeControlBindings,
  normalizeDeviceSettings,
  resetDeviceControls,
  setControlBinding,
  updateDeviceControls,
  type ControlBindings,
} from '@pokeworld/application';

function assignedCodes(bindings: ControlBindings): readonly string[] {
  return INPUT_ACTIONS.flatMap((action) => {
    const binding = bindings[action];
    return [binding.primary, binding.alternate].filter(
      (code): code is string => code !== null,
    );
  });
}

describe('default control bindings', () => {
  it('preserves the accepted #26 defaults with a primary and optional alternate per action', () => {
    expect(DEFAULT_CONTROL_BINDINGS).toEqual({
      'move-up': { primary: 'KeyW', alternate: 'ArrowUp' },
      'move-down': { primary: 'KeyS', alternate: 'ArrowDown' },
      'move-left': { primary: 'KeyA', alternate: 'ArrowLeft' },
      'move-right': { primary: 'KeyD', alternate: 'ArrowRight' },
      run: { primary: 'ShiftLeft', alternate: 'ShiftRight' },
      interact: { primary: 'KeyE', alternate: null },
      confirm: { primary: 'Enter', alternate: 'Space' },
      cancel: { primary: 'Escape', alternate: 'Backspace' },
      menu: { primary: 'KeyM', alternate: null },
    });
    const codes = assignedCodes(DEFAULT_CONTROL_BINDINGS);
    expect(new Set(codes).size).toBe(codes.length);
    // The fixed Esc alias still opens the overworld menu by default.
    expect(actionsForCode('Escape')).toEqual(['cancel', 'menu']);
  });
});

describe('control binding edits', () => {
  it('assigns and clears slots without mutating the stored bindings', () => {
    const assigned = setControlBinding(
      DEFAULT_CONTROL_BINDINGS,
      'interact',
      'primary',
      'KeyF',
    );
    expect(assigned.ok).toBe(true);
    if (!assigned.ok) return;
    expect(assigned.bindings.interact).toEqual({
      primary: 'KeyF',
      alternate: null,
    });
    expect(assigned.bindings['move-up']).toBe(
      DEFAULT_CONTROL_BINDINGS['move-up'],
    );
    expect(DEFAULT_CONTROL_BINDINGS.interact.primary).toBe('KeyE');

    const alternate = setControlBinding(
      assigned.bindings,
      'interact',
      'alternate',
      'KeyR',
    );
    expect(alternate.ok).toBe(true);
    if (!alternate.ok) return;
    expect(alternate.bindings.interact).toEqual({
      primary: 'KeyF',
      alternate: 'KeyR',
    });

    const cleared = setControlBinding(
      alternate.bindings,
      'interact',
      'alternate',
      null,
    );
    expect(cleared.ok).toBe(true);
    if (!cleared.ok) return;
    expect(cleared.bindings.interact).toEqual({
      primary: 'KeyF',
      alternate: null,
    });
  });

  it('rejects a key already assigned to any other binding, and never leaves an action without a primary', () => {
    expect(
      setControlBinding(
        DEFAULT_CONTROL_BINDINGS,
        'interact',
        'primary',
        'ArrowUp',
      ),
    ).toEqual({ ok: false, reason: 'reserved', code: 'ArrowUp' });
    expect(
      setControlBinding(DEFAULT_CONTROL_BINDINGS, 'interact', 'primary', 'KeyS'),
    ).toEqual({
      ok: false,
      reason: 'conflict',
      conflict: { action: 'move-down', slot: 'primary' },
    });
    expect(
      setControlBinding(
        DEFAULT_CONTROL_BINDINGS,
        'interact',
        'alternate',
        'KeyE',
      ),
    ).toEqual({
      ok: false,
      reason: 'conflict',
      conflict: { action: 'interact', slot: 'primary' },
    });
    expect(
      setControlBinding(DEFAULT_CONTROL_BINDINGS, 'interact', 'primary', null),
    ).toEqual({ ok: false, reason: 'invalid' });
    expect(
      setControlBinding(
        DEFAULT_CONTROL_BINDINGS,
        'interact',
        'primary',
        'not a key code',
      ),
    ).toEqual({ ok: false, reason: 'invalid' });
  });

  it('keeps fixed browser aliases out of unrelated actions while allowing their owning actions to restore them', () => {
    expect(
      setControlBinding(DEFAULT_CONTROL_BINDINGS, 'interact', 'primary', 'Tab'),
    ).toEqual({ ok: false, reason: 'reserved', code: 'Tab' });
    expect(
      setControlBinding(
        DEFAULT_CONTROL_BINDINGS,
        'interact',
        'alternate',
        'Enter',
      ),
    ).toEqual({ ok: false, reason: 'reserved', code: 'Enter' });

    const moved = setControlBinding(
      DEFAULT_CONTROL_BINDINGS,
      'confirm',
      'primary',
      'KeyZ',
    );
    expect(moved.ok).toBe(true);
    if (!moved.ok) return;
    expect(
      setControlBinding(moved.bindings, 'confirm', 'primary', 'Enter'),
    ).toEqual({
      ok: true,
      bindings: {
        ...moved.bindings,
        confirm: { primary: 'Enter', alternate: 'Space' },
      },
    });
    // A freed movement arrow still belongs to the movement actions only.
    const cleared = setControlBinding(
      DEFAULT_CONTROL_BINDINGS,
      'move-up',
      'alternate',
      null,
    );
    expect(cleared.ok).toBe(true);
    if (!cleared.ok) return;
    expect(
      setControlBinding(cleared.bindings, 'interact', 'primary', 'ArrowUp'),
    ).toEqual({ ok: false, reason: 'reserved', code: 'ArrowUp' });
    expect(
      setControlBinding(cleared.bindings, 'move-down', 'alternate', 'ArrowUp')
        .ok,
    ).toBe(true);
  });

  it('keeps Enter and Space as fixed confirm aliases when Confirm is remapped', () => {
    const remapped = normalizeControlBindings({
      confirm: { primary: 'KeyZ', alternate: null },
    });
    expect(actionsForCode('Enter', remapped)).toEqual([]);
    expect(actionsForEvent({ key: 'Enter', code: 'Enter' }, remapped)).toEqual(
      [],
    );
    expect(isFixedActivateEvent({ key: 'Enter', code: 'Enter' })).toBe(true);
    expect(isFixedActivateEvent({ key: ' ', code: 'Space' })).toBe(true);
    expect(isFixedActivateEvent({ key: 'z', code: 'KeyZ' })).toBe(false);
  });
});

describe('control binding normalization', () => {
  it('fills missing or damaged records from the defaults', () => {
    expect(normalizeControlBindings(undefined)).toEqual(
      DEFAULT_CONTROL_BINDINGS,
    );
    expect(normalizeControlBindings('nope')).toEqual(DEFAULT_CONTROL_BINDINGS);
    const normalized = normalizeControlBindings({
      'move-up': { primary: 'KeyI', alternate: null },
      interact: { primary: 7, alternate: 'not a key code' },
      menu: { primary: 'KeyP' },
    });
    expect(normalized['move-up']).toEqual({ primary: 'KeyI', alternate: null });
    expect(normalized.interact).toEqual({
      primary: 'KeyE',
      alternate: null,
    });
    expect(normalized.menu).toEqual({ primary: 'KeyP', alternate: null });
    expect(normalized.confirm).toEqual(DEFAULT_CONTROL_BINDINGS.confirm);
  });

  it('resolves duplicate assigned codes so stored settings never carry a conflict', () => {
    const normalized = normalizeControlBindings({
      'move-up': { primary: 'ArrowUp', alternate: null },
      interact: { primary: 'KeyS', alternate: 'KeyF' },
      menu: { primary: 'KeyE', alternate: 'KeyQ' },
    });
    // KeyS conflicts with the default move-down primary; fall back to default.
    expect(normalized.interact.primary).toBe('KeyE');
    // KeyE then conflicts with the now-used interact primary; menu falls back.
    expect(normalized.menu.primary).toBe('KeyM');
    expect(normalized.interact.alternate).toBe('KeyF');
    expect(normalized.menu.alternate).toBe('KeyQ');
    const codes = assignedCodes(normalized);
    expect(new Set(codes).size).toBe(codes.length);
  });

  it('never leaves a primary binding unbound when a stored custom key steals another action default', () => {
    const normalized = normalizeControlBindings({
      'move-up': { primary: 'KeyE', alternate: 'ArrowUp' },
    });
    for (const action of INPUT_ACTIONS) {
      expect(normalized[action].primary).not.toBeNull();
    }
    expect(normalized.interact.primary).toBe('KeyE');
    expect(normalized['move-up'].primary).toBe('KeyW');
    const codes = assignedCodes(normalized);
    expect(new Set(codes).size).toBe(codes.length);
  });

  it('drops stored fixed browser aliases from actions that do not own them', () => {
    const normalized = normalizeControlBindings({
      interact: { primary: 'Tab', alternate: 'Enter' },
    });
    expect(normalized.interact).toEqual({
      primary: 'KeyE',
      alternate: null,
    });
    expect(normalized.confirm).toEqual(DEFAULT_CONTROL_BINDINGS.confirm);
  });
});

describe('device settings controls section', () => {
  it('ships default bindings, accepts a new section, and resets to defaults', () => {
    const base = createDefaultDeviceSettings();
    expect(base.controls).toEqual(DEFAULT_CONTROL_BINDINGS);
    const custom = updateDeviceControls(
      base,
      normalizeControlBindings({
        interact: { primary: 'KeyF', alternate: 'KeyR' },
      }),
    );
    expect(custom.controls.interact).toEqual({
      primary: 'KeyF',
      alternate: 'KeyR',
    });
    expect(custom.audio).toBe(base.audio);
    expect(resetDeviceControls(custom).controls).toEqual(
      DEFAULT_CONTROL_BINDINGS,
    );
  });

  it('migrates a v2 record by keeping its sections and defaulting the new controls', () => {
    const migrated = normalizeDeviceSettings({
      schemaVersion: 2,
      audio: { music: 0.25, sfx: 0.5, cries: 0.75, muted: true },
      dialogue: { textSpeed: 'fast', autoAdvance: 'slow' },
      accessibility: {
        textScale: 150,
        reducedMotion: true,
        strongerHints: true,
      },
      tutorials: { enabled: false, dismissed: ['intro'] },
      battle: { style: 'set' },
    });
    expect(migrated.controls).toEqual(DEFAULT_CONTROL_BINDINGS);
    expect(migrated).toMatchObject({
      schemaVersion: createDefaultDeviceSettings().schemaVersion,
      audio: { music: 0.25, sfx: 0.5, cries: 0.75, muted: true },
      dialogue: { textSpeed: 'fast', autoAdvance: 'slow' },
      accessibility: {
        textScale: 150,
        reducedMotion: true,
        strongerHints: true,
      },
      tutorials: { enabled: false, dismissed: ['intro'] },
      battle: { style: 'set' },
    });
  });
});
