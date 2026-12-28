import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CONTROL_BINDINGS,
  DEVICE_SETTINGS_SCHEMA_VERSION,
  TEXT_SCALES,
  createDefaultDeviceSettings,
  normalizeDeviceSettings,
  resetDeviceTutorials,
  updateDeviceAccessibility,
  updateDeviceBattle,
  updateDeviceDialogue,
  updateDeviceTutorials,
} from '@pokeworld/application';

describe('device settings defaults', () => {
  it('uses the accepted audio, dialogue, accessibility, tutorial, battle, and control defaults', () => {
    expect(TEXT_SCALES).toEqual([100, 125, 150, 200]);
    expect(createDefaultDeviceSettings()).toEqual({
      schemaVersion: DEVICE_SETTINGS_SCHEMA_VERSION,
      audio: { music: 0.7, sfx: 0.8, cries: 0.7, muted: false },
      dialogue: { textSpeed: 'normal', autoAdvance: 'off' },
      accessibility: {
        textScale: 100,
        reducedMotion: false,
        strongerHints: false,
      },
      tutorials: { enabled: true, dismissed: [] },
      battle: { style: 'shift' },
      controls: DEFAULT_CONTROL_BINDINGS,
    });
  });
});

describe('device settings normalization', () => {
  it('migrates a v1 record by preserving audio and dialogue and defaulting the new sections', () => {
    const migrated = normalizeDeviceSettings({
      schemaVersion: 1,
      audio: { music: 0.25, sfx: 0.5, cries: 0.75, muted: true },
      dialogue: {
        textSpeed: 'fast',
        autoAdvance: 'slow',
        reducedMotion: true,
      },
    });
    expect(migrated).toEqual({
      schemaVersion: DEVICE_SETTINGS_SCHEMA_VERSION,
      audio: { music: 0.25, sfx: 0.5, cries: 0.75, muted: true },
      dialogue: { textSpeed: 'fast', autoAdvance: 'slow' },
      accessibility: {
        textScale: 100,
        reducedMotion: true,
        strongerHints: false,
      },
      tutorials: { enabled: true, dismissed: [] },
      battle: { style: 'shift' },
      controls: DEFAULT_CONTROL_BINDINGS,
    });
  });

  it('keeps only accepted values and falls back for damaged fields', () => {
    const normalized = normalizeDeviceSettings({
      schemaVersion: DEVICE_SETTINGS_SCHEMA_VERSION,
      audio: { music: 2, sfx: -1, cries: 'loud', muted: 'yes' },
      dialogue: { textSpeed: 'ludicrous', autoAdvance: 'sometimes' },
      accessibility: {
        textScale: 133,
        reducedMotion: true,
        strongerHints: 'yes',
      },
      tutorials: { enabled: false, dismissed: ['intro', 7, 'intro', null] },
      battle: { style: 'double' },
    });
    expect(normalized.audio).toEqual({
      music: 0.7,
      sfx: 0.8,
      cries: 0.7,
      muted: false,
    });
    expect(normalized.dialogue).toEqual({
      textSpeed: 'normal',
      autoAdvance: 'off',
    });
    expect(normalized.accessibility).toEqual({
      textScale: 100,
      reducedMotion: true,
      strongerHints: false,
    });
    expect(normalized.tutorials).toEqual({
      enabled: false,
      dismissed: ['intro'],
    });
    expect(normalized.battle).toEqual({ style: 'shift' });
    expect(normalized.controls).toEqual(DEFAULT_CONTROL_BINDINGS);
  });

  it('refuses an unknown schema version and a non-record', () => {
    expect(
      normalizeDeviceSettings({
        schemaVersion: 99,
        audio: { music: 0.1, sfx: 0.1, cries: 0.1, muted: true },
      }),
    ).toEqual(createDefaultDeviceSettings());
    expect(normalizeDeviceSettings(null)).toEqual(
      createDefaultDeviceSettings(),
    );
    expect(normalizeDeviceSettings('nope')).toEqual(
      createDefaultDeviceSettings(),
    );
  });

  it('accepts every allowed text scale', () => {
    for (const scale of TEXT_SCALES) {
      const settings = updateDeviceAccessibility(
        createDefaultDeviceSettings(),
        { textScale: scale },
      );
      expect(settings.accessibility.textScale).toBe(scale);
      expect(normalizeDeviceSettings(settings).accessibility.textScale).toBe(
        scale,
      );
    }
  });
});

describe('device settings updates', () => {
  it('updates one section without touching the others', () => {
    const base = createDefaultDeviceSettings();
    const dialogue = updateDeviceDialogue(base, { textSpeed: 'instant' });
    expect(dialogue.dialogue).toEqual({
      textSpeed: 'instant',
      autoAdvance: 'off',
    });
    expect(dialogue.audio).toBe(base.audio);
    expect(dialogue.accessibility).toBe(base.accessibility);

    const access = updateDeviceAccessibility(base, {
      strongerHints: true,
      textScale: 150,
    });
    expect(access.accessibility).toEqual({
      textScale: 150,
      reducedMotion: false,
      strongerHints: true,
    });
    expect(access.audio).toBe(base.audio);

    const battle = updateDeviceBattle(base, { style: 'set' });
    expect(battle.battle).toEqual({ style: 'set' });
    expect(battle.dialogue).toBe(base.dialogue);
  });

  it('toggles tutorial prompts and resets dismissals to the default', () => {
    const base = createDefaultDeviceSettings();
    const dismissed = updateDeviceTutorials(base, {
      dismissed: ['intro', 'battle'],
    });
    expect(dismissed.tutorials).toEqual({
      enabled: true,
      dismissed: ['intro', 'battle'],
    });
    const skipped = updateDeviceTutorials(dismissed, { enabled: false });
    expect(skipped.tutorials).toEqual({
      enabled: false,
      dismissed: ['intro', 'battle'],
    });
    expect(resetDeviceTutorials(skipped).tutorials).toEqual({
      enabled: true,
      dismissed: [],
    });
  });
});
