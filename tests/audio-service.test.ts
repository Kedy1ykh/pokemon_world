import { describe, expect, it } from 'vitest';
import type { AssetEntryRecord } from '@pokeworld/core';
import {
  DEFAULT_AUDIO_MIX,
  type AudioService,
} from '@pokeworld/application';
import {
  bindAudioVisibility,
  createAudioService,
  type AudioBackend,
  type AudioHandle,
  type AudioPlayOptions,
  type AudioVisibilitySource,
} from '@pokeworld/adapters/audio';

interface FakeHandle extends AudioHandle {
  readonly id: number;
}

interface FakePlay {
  entry: AssetEntryRecord;
  options: AudioPlayOptions;
  handle: FakeHandle;
}

class FakeBackend implements AudioBackend {
  unlocked = false;
  unlockCalls = 0;
  disposeCalls = 0;
  suspendCalls = 0;
  resumeCalls = 0;
  readonly loaded = new Map<string, string>();
  readonly failLoad = new Set<string>();
  readonly plays: FakePlay[] = [];
  readonly fades: Array<{ handle: FakeHandle; gain: number; seconds: number }> = [];
  readonly gains: Array<{ handle: FakeHandle; gain: number }> = [];
  readonly stops: Array<{ handle: FakeHandle; fadeSeconds: number }> = [];
  readonly positions = new Map<FakeHandle, number>();
  private nextHandle = 0;

  async unlock(): Promise<void> {
    this.unlockCalls += 1;
    this.unlocked = true;
  }

  async load(entry: AssetEntryRecord, url: string): Promise<void> {
    if (this.failLoad.has(entry.id)) {
      throw new Error(`simulated load failure for ${entry.id}`);
    }
    this.loaded.set(entry.id, url);
  }

  isLoaded(entryId: string): boolean {
    return this.loaded.has(entryId);
  }

  play(entry: AssetEntryRecord, options: AudioPlayOptions): AudioHandle {
    this.nextHandle += 1;
    const handle: FakeHandle = {
      entryId: entry.id,
      channel: options.channel,
      id: this.nextHandle,
    };
    this.plays.push({ entry, options, handle });
    return handle;
  }

  fade(handle: AudioHandle, gain: number, seconds: number): void {
    this.fades.push({ handle: handle as FakeHandle, gain, seconds });
  }

  setGain(handle: AudioHandle, gain: number): void {
    this.gains.push({ handle: handle as FakeHandle, gain });
  }

  stop(handle: AudioHandle, fadeSeconds: number): void {
    this.stops.push({ handle: handle as FakeHandle, fadeSeconds });
  }

  getPositionSeconds(handle: AudioHandle): number {
    return this.positions.get(handle as FakeHandle) ?? 0;
  }

  async suspend(): Promise<void> {
    this.suspendCalls += 1;
  }

  async resume(): Promise<void> {
    this.resumeCalls += 1;
  }

  dispose(): void {
    this.disposeCalls += 1;
  }
}

const AUDIO_BASE = {
  tier: 'T0' as const,
  placeholder: true,
  authorship: 'placeholder' as const,
  source: 'placeholder',
  author: 'test',
  license: 'CC0-1.0',
  url: 'local:content/assets/files/placeholders/placeholder-audio.wav',
  modifications: [],
  format: 'wav',
  file: 'placeholders/placeholder-audio.wav',
};

function audioEntry(
  id: string,
  loop: boolean,
  fallback: readonly string[],
): AssetEntryRecord {
  return {
    ...AUDIO_BASE,
    id,
    placeholder: id.startsWith('placeholder:'),
    fallback: [...fallback],
    audio: {
      durationSeconds: 0.25,
      loop,
      loopStartSeconds: 0,
      loopEndSeconds: 0.25,
    },
  };
}

function catalog(): Map<string, AssetEntryRecord> {
  const entries = [
    audioEntry('music:title', true, ['placeholder:audio-loop']),
    audioEntry('music:field-hearthplain', true, ['placeholder:audio-loop']),
    audioEntry('music:battle-wild', true, ['placeholder:audio-loop']),
    audioEntry('placeholder:audio-loop', true, []),
    audioEntry('placeholder:audio-one-shot', false, []),
    audioEntry('sfx:confirm', false, ['placeholder:audio-one-shot']),
    audioEntry('stinger:victory', false, ['placeholder:audio-one-shot']),
    audioEntry('cry:pidgey', false, ['placeholder:audio-one-shot']),
    audioEntry('ambience:field-outdoor', true, ['placeholder:audio-loop']),
  ];
  return new Map(entries.map((entry) => [entry.id, entry]));
}

function makeService(options: {
  backend?: FakeBackend;
  assets?: Map<string, AssetEntryRecord>;
  mix?: Parameters<typeof createAudioService>[0]['mix'];
} = {}): {
  backend: FakeBackend;
  assets: Map<string, AssetEntryRecord>;
  service: AudioService;
} {
  const backend = options.backend ?? new FakeBackend();
  const assets = options.assets ?? catalog();
  const service = createAudioService({
    assets: {
      getAsset: async (id) => {
        const entry = assets.get(id);
        if (entry === undefined) throw new Error(`unknown asset ${id}`);
        return entry;
      },
    },
    resolveAssetUrl: (file) => `https://local.test/content/assets/${file}`,
    backend,
    ...(options.mix === undefined ? {} : { mix: options.mix }),
  });
  return { backend, assets, service };
}

describe('audio service mix and gesture unlock', () => {
  it('starts at the accepted defaults, unlocked only after a gesture', () => {
    const { service } = makeService();
    expect(service.getMix()).toEqual(DEFAULT_AUDIO_MIX);
    expect(service.unlocked).toBe(false);
    expect(service.isSuspended()).toBe(false);
  });

  it('does not load or play before a gesture, then starts queued work on unlock', async () => {
    const { backend, service } = makeService();
    await service.playMusic('music:title');
    await service.preloadSfx(['sfx:confirm', 'stinger:victory']);
    expect(service.currentMusicId()).toBeNull();
    expect(backend.loaded.size).toBe(0);
    expect(backend.plays).toHaveLength(0);
    expect(backend.unlockCalls).toBe(0);

    await service.unlock();
    expect(service.unlocked).toBe(true);
    expect(backend.unlockCalls).toBe(1);
    expect([...backend.loaded.keys()].sort()).toEqual([
      'music:title',
      'sfx:confirm',
      'stinger:victory',
    ]);
    expect(backend.plays).toHaveLength(1);
    expect(backend.plays[0]!.entry.id).toBe('music:title');
    expect(backend.plays[0]!.options.channel).toBe('music');
    expect(service.currentMusicId()).toBe('music:title');
    await service.unlock();
    expect(backend.unlockCalls).toBe(1);
  });

  it('uses the injected initial mix and applies changing channel volumes to active handles', async () => {
    const { backend, service } = makeService({ mix: { music: 0.25 } });
    expect(service.getMix()).toEqual({
      music: 0.25,
      sfx: 0.8,
      cries: 0.7,
      muted: false,
    });
    await service.unlock();
    await service.playSfx('sfx:confirm');
    await service.playCry('pidgey');
    await service.playStinger('stinger:victory');
    const playedHandles = backend.plays.map((play) => play.handle);

    service.setMix({ sfx: 0.4, cries: 0.3, muted: true });
    expect(service.getMix()).toMatchObject({
      music: 0.25,
      sfx: 0.4,
      cries: 0.3,
      muted: true,
    });
    const muted = backend.gains.slice(-playedHandles.length);
    for (const gain of muted) expect(gain.gain).toBe(0);

    service.setMix({ muted: false });
    const unmuted = backend.gains.slice(-playedHandles.length);
    expect(unmuted.map((gain) => gain.gain).sort()).toEqual([0.25, 0.3, 0.4]);
    expect(() => service.setMix({ music: 2 })).toThrow(RangeError);
    expect(service.getMix().music).toBe(0.25);
  });
});

describe('audio service channels, crossfades and fallbacks', () => {
  it('crossfades music within the accepted 0.3-0.5 second window', async () => {
    const { backend, service } = makeService();
    await service.unlock();
    await service.playMusic('music:title');
    const firstHandle = backend.plays[0]!.handle;
    backend.fades.length = 0;

    await service.playMusic('music:field-hearthplain', { fadeSeconds: 5 });
    const secondHandle = backend.plays[1]!.handle;
    expect(backend.stops).toContainEqual({
      handle: firstHandle,
      fadeSeconds: 0.5,
    });
    expect(backend.fades).toContainEqual({
      handle: secondHandle,
      gain: 0.7,
      seconds: 0.5,
    });
    expect(backend.plays[1]!.options.gain).toBe(0);

    backend.fades.length = 0;
    await service.playMusic('music:battle-wild', { fadeSeconds: 0.1 });
    expect(backend.fades).toContainEqual({
      handle: backend.plays[2]!.handle,
      gain: 0.7,
      seconds: 0.3,
    });
    await service.stopMusic();
    expect(service.currentMusicId()).toBeNull();
    expect(backend.stops[backend.stops.length - 1]!.fadeSeconds).toBe(0.4);
  });

  it('does not restart the active cue and resumes an interrupted cue at its saved position', async () => {
    const { backend, service } = makeService();
    await service.unlock();
    await service.playMusic('music:field-hearthplain');
    const fieldHandle = backend.plays[0]!.handle;
    backend.positions.set(fieldHandle, 12.5);
    const playsBefore = backend.plays.length;
    await service.playMusic('music:field-hearthplain');
    expect(backend.plays).toHaveLength(playsBefore);

    await service.playMusic('music:battle-wild');
    await service.playMusic('music:field-hearthplain');
    const resumed = backend.plays[backend.plays.length - 1]!;
    expect(resumed.entry.id).toBe('music:field-hearthplain');
    expect(resumed.options.positionSeconds).toBe(12.5);
    expect(service.currentMusicId()).toBe('music:field-hearthplain');
  });

  it('plays stingers, SFX, cries and ambience on the accepted channels', async () => {
    const { backend, service } = makeService();
    await service.unlock();
    await service.playStinger('stinger:victory');
    await service.playSfx('sfx:confirm');
    await service.playCry('pidgey');
    await service.playAmbience('ambience:field-outdoor');
    const byEntry = new Map(backend.plays.map((play) => [play.entry.id, play]));
    expect(byEntry.get('stinger:victory')!.options).toMatchObject({ channel: 'music' });
    expect(byEntry.get('stinger:victory')!.entry.audio!.loop).toBe(false);
    expect(byEntry.get('sfx:confirm')!.options).toMatchObject({ channel: 'sfx', gain: 0.8 });
    expect(byEntry.get('cry:pidgey')!.options).toMatchObject({ channel: 'cries', gain: 0.7 });
    expect(byEntry.get('ambience:field-outdoor')!.options).toMatchObject({ channel: 'music' });
    expect(byEntry.get('ambience:field-outdoor')!.entry.audio!.loop).toBe(true);

    await service.stopAmbience();
    expect(service.unlocked).toBe(true);
  });

  it('follows the manifest fallback chain when a load fails', async () => {
    const { backend, service } = makeService();
    backend.failLoad.add('music:title');
    backend.failLoad.add('sfx:confirm');
    await service.unlock();
    await service.playMusic('music:title');
    await service.playSfx('sfx:confirm');

    expect(backend.loaded.has('placeholder:audio-loop')).toBe(true);
    expect(backend.loaded.has('placeholder:audio-one-shot')).toBe(true);
    expect(backend.plays.find((play) => play.entry.id === 'music:title')).toBeUndefined();
    expect(
      backend.plays.some((play) => play.entry.id === 'placeholder:audio-loop'),
    ).toBe(true);
    expect(
      backend.plays.some((play) => play.entry.id === 'placeholder:audio-one-shot'),
    ).toBe(true);
    expect(service.currentMusicId()).toBe('music:title');

    backend.loaded.delete('placeholder:audio-one-shot');
    backend.failLoad.add('placeholder:audio-one-shot');
    const playsBefore = backend.plays.length;
    await service.playSfx('sfx:confirm');
    expect(backend.plays).toHaveLength(playsBefore);
  });

  it('preloads only the requested SFX after unlock and supports on-demand cries', async () => {
    const { backend, service } = makeService();
    await service.unlock();
    backend.loaded.clear();
    await service.preloadSfx(['sfx:confirm']);
    expect([...backend.loaded.keys()]).toEqual(['sfx:confirm']);
    expect(backend.plays).toHaveLength(0);
    await service.playCry('pidgey');
    expect(backend.loaded.has('cry:pidgey')).toBe(true);
  });
});

describe('audio service lifecycle', () => {
  it('suspends and resumes without losing the current cue', async () => {
    const { backend, service } = makeService();
    await service.unlock();
    await service.playMusic('music:title');
    await service.suspend();
    expect(backend.suspendCalls).toBe(1);
    expect(service.isSuspended()).toBe(true);
    await service.suspend();
    expect(backend.suspendCalls).toBe(1);
    await service.resume();
    expect(backend.resumeCalls).toBe(1);
    expect(service.isSuspended()).toBe(false);
    expect(service.currentMusicId()).toBe('music:title');
  });

  it('binds visibility changes to suspend and resume', async () => {
    const { backend, service } = makeService();
    await service.unlock();
    let state = 'visible';
    let listener: (() => void) | undefined;
    const source: AudioVisibilitySource = {
      get visibilityState() {
        return state;
      },
      addEventListener: (_type, callback) => {
        listener = callback;
      },
      removeEventListener: () => {
        listener = undefined;
      },
    };
    const unsubscribe = bindAudioVisibility(service, source);
    state = 'hidden';
    listener!();
    await Promise.resolve();
    expect(backend.suspendCalls).toBe(1);
    state = 'visible';
    listener!();
    await Promise.resolve();
    expect(backend.resumeCalls).toBe(1);
    unsubscribe();
    state = 'hidden';
    expect(listener).toBeUndefined();
  });

  it('disposes the backend and becomes inert', async () => {
    const { backend, service } = makeService();
    await service.unlock();
    const playsBefore = backend.plays.length;
    service.dispose();
    expect(backend.disposeCalls).toBe(1);
    expect(service.unlocked).toBe(false);
    await service.playSfx('sfx:confirm');
    await service.playMusic('music:title');
    expect(backend.plays).toHaveLength(playsBefore);
  });
});
