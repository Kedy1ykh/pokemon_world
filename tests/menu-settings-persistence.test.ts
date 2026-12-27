import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import {
  createAppController,
  DEFAULT_CONTROL_BINDINGS,
  type AudioMix,
  type AudioService,
} from '@pokeworld/application';
import { createIdbSaveService } from '@pokeworld/adapters/browser';
import { validateSaveSnapshot } from '@pokeworld/core';
import {
  testSaveFacts,
  testStarterCatalog,
  zeroRandom,
} from './support/save-facts';

let dbCounter = 0;
function uniqueDbName(): string {
  dbCounter += 1;
  return `pokeworld-menu-settings-${Date.now()}-${dbCounter}`;
}

function fakeAudio(): AudioService & { mix: AudioMix } {
  const audio: AudioService & { mix: AudioMix } = {
    mix: { music: 0.7, sfx: 0.8, cries: 0.7, muted: false },
    unlocked: false,
    isSuspended: () => false,
    getMix: () => ({ ...audio.mix }),
    setMix: (patch) => {
      audio.mix = { ...audio.mix, ...patch };
    },
    unlock: async () => undefined,
    suspend: async () => undefined,
    resume: async () => undefined,
    playMusic: async () => undefined,
    stopMusic: async () => undefined,
    currentMusicId: () => null,
    playStinger: async () => undefined,
    playSfx: async () => undefined,
    playCry: async () => undefined,
    playAmbience: async () => undefined,
    stopAmbience: async () => undefined,
    preloadSfx: async () => undefined,
    dispose: () => undefined,
  };
  return audio;
}

describe('device audio settings lifecycle', () => {
  it('loads defaults, persists a change in IndexedDB, and applies it on the next controller', async () => {
    const dbName = uniqueDbName();
    const facts = testSaveFacts();
    const catalog = testStarterCatalog();
    const validate = (snapshot: Parameters<typeof validateSaveSnapshot>[0]) =>
      validateSaveSnapshot(snapshot, facts);
    const audio = fakeAudio();
    const first = createAppController({
      save: createIdbSaveService({ dbName, validate }),
      catalog,
      facts,
      clock: { now: () => new Date('2026-01-02T03:04:05.000Z') },
      random: zeroRandom(),
      ids: { next: (prefix) => `${prefix}-1` },
      audio,
    });
    await first.ready;
    expect(first.store.getState().deviceSettings.audio).toEqual({
      music: 0.7,
      sfx: 0.8,
      cries: 0.7,
      muted: false,
    });
    expect(audio.mix).toEqual({
      music: 0.7,
      sfx: 0.8,
      cries: 0.7,
      muted: false,
    });

    first.dispatch({
      type: 'settings.setAudio',
      patch: { music: 0.25, sfx: 0.5, cries: 0.75, muted: true },
    });
    expect(audio.mix).toEqual({
      music: 0.25,
      sfx: 0.5,
      cries: 0.75,
      muted: true,
    });
    const reader = createIdbSaveService({ dbName, validate });
    let stored = await reader.readDeviceSettings();
    for (let attempt = 0; attempt < 400 && stored.audio.music !== 0.25; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      stored = await reader.readDeviceSettings();
    }
    expect(stored.audio).toEqual({
      music: 0.25,
      sfx: 0.5,
      cries: 0.75,
      muted: true,
    });
    first.dispose();

    const audio2 = fakeAudio();
    const second = createAppController({
      save: createIdbSaveService({ dbName, validate }),
      catalog,
      facts,
      clock: { now: () => new Date('2026-01-02T03:04:05.000Z') },
      random: zeroRandom(),
      ids: { next: (prefix) => `${prefix}-2` },
      audio: audio2,
    });
    await second.ready;
    expect(second.store.getState().deviceSettings.audio).toEqual({
      music: 0.25,
      sfx: 0.5,
      cries: 0.75,
      muted: true,
    });
    expect(audio2.mix).toEqual({
      music: 0.25,
      sfx: 0.5,
      cries: 0.75,
      muted: true,
    });
    second.dispose();
  });

  it('persists dialogue, accessibility, tutorial, and battle settings and applies them after reload', async () => {
    const dbName = uniqueDbName();
    const facts = testSaveFacts();
    const catalog = testStarterCatalog();
    const validate = (snapshot: Parameters<typeof validateSaveSnapshot>[0]) =>
      validateSaveSnapshot(snapshot, facts);
    const first = createAppController({
      save: createIdbSaveService({ dbName, validate }),
      catalog,
      facts,
      clock: { now: () => new Date('2026-01-02T03:04:05.000Z') },
      random: zeroRandom(),
      ids: { next: (prefix) => `${prefix}-1` },
      audio: fakeAudio(),
    });
    await first.ready;
    expect(first.store.getState().deviceSettings).toMatchObject({
      dialogue: { textSpeed: 'normal', autoAdvance: 'off' },
      accessibility: {
        textScale: 100,
        reducedMotion: false,
        strongerHints: false,
      },
      tutorials: { enabled: true, dismissed: [] },
      battle: { style: 'shift' },
    });

    first.dispatch({
      type: 'settings.setDialogue',
      patch: { textSpeed: 'fast', autoAdvance: 'normal' },
    });
    first.dispatch({
      type: 'settings.setAccessibility',
      patch: { textScale: 150, reducedMotion: true, strongerHints: true },
    });
    first.dispatch({
      type: 'settings.setTutorials',
      patch: { enabled: false, dismissed: ['first-battle'] },
    });
    first.dispatch({
      type: 'settings.setBattle',
      patch: { style: 'set' },
    });
    const reader = createIdbSaveService({ dbName, validate });
    let stored = await reader.readDeviceSettings();
    for (
      let attempt = 0;
      attempt < 400 &&
      (stored.accessibility.textScale !== 150 ||
        stored.battle.style !== 'set' ||
        stored.tutorials.enabled !== false);
      attempt += 1
    ) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      stored = await reader.readDeviceSettings();
    }
    expect(stored).toMatchObject({
      dialogue: { textSpeed: 'fast', autoAdvance: 'normal' },
      accessibility: {
        textScale: 150,
        reducedMotion: true,
        strongerHints: true,
      },
      tutorials: { enabled: false, dismissed: ['first-battle'] },
      battle: { style: 'set' },
    });
    expect(JSON.stringify(first.store.getState().save)).not.toContain(
      'textScale',
    );
    first.dispose();

    const second = createAppController({
      save: createIdbSaveService({ dbName, validate }),
      catalog,
      facts,
      clock: { now: () => new Date('2026-01-02T03:04:05.000Z') },
      random: zeroRandom(),
      ids: { next: (prefix) => `${prefix}-2` },
      audio: fakeAudio(),
    });
    await second.ready;
    expect(second.store.getState().deviceSettings).toMatchObject({
      dialogue: { textSpeed: 'fast', autoAdvance: 'normal' },
      accessibility: {
        textScale: 150,
        reducedMotion: true,
        strongerHints: true,
      },
      tutorials: { enabled: false, dismissed: ['first-battle'] },
      battle: { style: 'set' },
    });
    second.dispatch({ type: 'settings.resetTutorials' });
    expect(second.store.getState().deviceSettings.tutorials).toEqual({
      enabled: true,
      dismissed: [],
    });
    second.dispose();
  });

  it('persists remapped controls across controllers, rejects conflicts, resets defaults, and never writes them to a save', async () => {
    const dbName = uniqueDbName();
    const facts = testSaveFacts();
    const catalog = testStarterCatalog();
    const validate = (snapshot: Parameters<typeof validateSaveSnapshot>[0]) =>
      validateSaveSnapshot(snapshot, facts);
    const first = createAppController({
      save: createIdbSaveService({ dbName, validate }),
      catalog,
      facts,
      clock: { now: () => new Date('2026-01-02T03:04:05.000Z') },
      random: zeroRandom(),
      ids: { next: (prefix) => `${prefix}-1` },
      audio: fakeAudio(),
    });
    await first.ready;
    expect(first.store.getState().deviceSettings.controls).toEqual(
      DEFAULT_CONTROL_BINDINGS,
    );

    first.dispatch({
      type: 'settings.setControlBinding',
      action: 'interact',
      slot: 'primary',
      code: 'KeyF',
    });
    first.dispatch({
      type: 'settings.setControlBinding',
      action: 'interact',
      slot: 'alternate',
      code: 'KeyR',
    });
    expect(first.store.getState().deviceSettings.controls.interact).toEqual({
      primary: 'KeyF',
      alternate: 'KeyR',
    });
    // KeyS is Move down's primary; the conflicting assignment is refused.
    first.dispatch({
      type: 'settings.setControlBinding',
      action: 'interact',
      slot: 'alternate',
      code: 'KeyS',
    });
    expect(first.store.getState().deviceSettings.controls.interact).toEqual({
      primary: 'KeyF',
      alternate: 'KeyR',
    });

    const reader = createIdbSaveService({ dbName, validate });
    let stored = await reader.readDeviceSettings();
    for (
      let attempt = 0;
      attempt < 400 && stored.controls.interact.primary !== 'KeyF';
      attempt += 1
    ) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      stored = await reader.readDeviceSettings();
    }
    expect(stored.controls.interact).toEqual({
      primary: 'KeyF',
      alternate: 'KeyR',
    });
    expect(JSON.stringify(first.store.getState().save)).not.toContain('KeyF');
    first.dispose();

    const second = createAppController({
      save: createIdbSaveService({ dbName, validate }),
      catalog,
      facts,
      clock: { now: () => new Date('2026-01-02T03:04:05.000Z') },
      random: zeroRandom(),
      ids: { next: (prefix) => `${prefix}-2` },
      audio: fakeAudio(),
    });
    await second.ready;
    expect(second.store.getState().deviceSettings.controls.interact).toEqual({
      primary: 'KeyF',
      alternate: 'KeyR',
    });
    second.dispatch({ type: 'settings.resetControls' });
    expect(second.store.getState().deviceSettings.controls).toEqual(
      DEFAULT_CONTROL_BINDINGS,
    );
    second.dispose();
  });
});
