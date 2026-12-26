import type { AssetEntryRecord } from '@pokeworld/core';
import {
  DEFAULT_AUDIO_MIX,
  clampAudioFadeSeconds,
  type AudioChannel,
  type AudioMix,
  type AudioMixPatch,
  type AudioMusicOptions,
  type AudioService,
} from '@pokeworld/application';
import type { AudioBackend, AudioHandle } from './backend';

export interface AudioAssetLookup {
  getAsset(assetId: string): Promise<AssetEntryRecord>;
}

export interface CreateAudioServiceOptions {
  /** The content session or an in-memory manifest used by tests. */
  assets: AudioAssetLookup;
  /** Maps a manifest-local `file` to the local URL the backend loads. */
  resolveAssetUrl: (file: string) => string;
  backend: AudioBackend;
  /** Optional persisted mix loaded before the first gesture. */
  mix?: AudioMixPatch;
}

interface ActiveMusic {
  requestedId: string;
  handle: AudioHandle;
}

interface PendingMusic {
  id: string;
  options: AudioMusicOptions | undefined;
}

function validateMixValue(value: number, name: string): number {
  if (!Number.isFinite(value) || value < 0 || value > 1) {
    throw new RangeError(`Audio ${name} volume must be between 0 and 1.`);
  }
  return value;
}

function applyMixPatch(base: AudioMix, patch: AudioMixPatch): AudioMix {
  const next: AudioMix = { ...base };
  if (patch.music !== undefined) next.music = validateMixValue(patch.music, 'music');
  if (patch.sfx !== undefined) next.sfx = validateMixValue(patch.sfx, 'sfx');
  if (patch.cries !== undefined) next.cries = validateMixValue(patch.cries, 'cries');
  if (patch.muted !== undefined) {
    if (typeof patch.muted !== 'boolean') {
      throw new RangeError('Audio mute must be a boolean.');
    }
    next.muted = patch.muted;
  }
  return next;
}

/**
 * Portable implementation of the application's AudioService port. All
 * behavior required by #21 lives here; the backend supplies the environment.
 */
export function createAudioService(
  options: CreateAudioServiceOptions,
): AudioService {
  const { assets, resolveAssetUrl, backend } = options;
  let mix = applyMixPatch(DEFAULT_AUDIO_MIX, options.mix ?? {});
  let unlocked = false;
  let disposed = false;
  let suspended = false;
  let unlockPromise: Promise<void> | null = null;
  let activeMusic: ActiveMusic | null = null;
  let activeAmbience: ActiveMusic | null = null;
  let pendingMusic: PendingMusic | null = null;
  let musicToken = 0;
  let ambienceToken = 0;

  const activeHandles = new Map<AudioHandle, AudioChannel>();
  const savedPositions = new Map<string, number>();
  const resolved = new Map<string, AssetEntryRecord>();
  const pendingPreloads = new Set<string>();

  const gainFor = (channel: AudioChannel): number =>
    mix.muted ? 0 : mix[channel];

  const applyMixToActive = (): void => {
    for (const [handle, channel] of activeHandles) {
      backend.setGain(handle, gainFor(channel));
    }
  };

  const collectChain = async (startId: string): Promise<AssetEntryRecord[]> => {
    const chain: AssetEntryRecord[] = [];
    const visited = new Set<string>();
    const visit = async (id: string): Promise<void> => {
      if (visited.has(id)) return;
      visited.add(id);
      let entry: AssetEntryRecord;
      try {
        entry = await assets.getAsset(id);
      } catch {
        return;
      }
      chain.push(entry);
      for (const fallbackId of entry.fallback) await visit(fallbackId);
    };
    await visit(startId);
    return chain;
  };

  /**
   * Resolve and load one logical id lazily, following its declared fallback
   * chain on a load failure until an entry (ultimately a placeholder) plays.
   */
  const loadEntry = async (
    requestedId: string,
  ): Promise<AssetEntryRecord | null> => {
    const cached = resolved.get(requestedId);
    if (cached !== undefined && backend.isLoaded(cached.id)) return cached;
    const chain = await collectChain(requestedId);
    for (const entry of chain) {
      if (entry.audio === undefined) continue;
      if (backend.isLoaded(entry.id)) {
        resolved.set(requestedId, entry);
        return entry;
      }
      try {
        await backend.load(entry, resolveAssetUrl(entry.file));
        resolved.set(requestedId, entry);
        return entry;
      } catch {
        // Try the next entry in the fallback chain.
      }
    }
    return null;
  };

  const playOneShot = async (
    requestedId: string,
    channel: AudioChannel,
  ): Promise<void> => {
    if (!unlocked || disposed) return;
    const entry = await loadEntry(requestedId);
    if (entry === null || !unlocked || disposed) return;
    let handleRef: AudioHandle | undefined;
    const handle = backend.play(entry, {
      channel,
      gain: gainFor(channel),
      onEnded: () => {
        if (handleRef !== undefined) activeHandles.delete(handleRef);
      },
    });
    handleRef = handle;
    activeHandles.set(handle, channel);
  };

  const playMusic = async (
    assetId: string,
    musicOptions?: AudioMusicOptions,
  ): Promise<void> => {
    if (disposed) return;
    if (!unlocked) {
      pendingMusic = { id: assetId, options: musicOptions };
      return;
    }
    if (activeMusic?.requestedId === assetId) return;
    const fade = clampAudioFadeSeconds(musicOptions?.fadeSeconds);
    const token = (musicToken += 1);
    const entry = await loadEntry(assetId);
    if (entry === null || token !== musicToken || disposed || !unlocked) return;
    if (activeMusic?.requestedId === assetId) return;

    if (activeMusic !== null) {
      savedPositions.set(
        activeMusic.requestedId,
        backend.getPositionSeconds(activeMusic.handle),
      );
      backend.stop(activeMusic.handle, fade);
      activeHandles.delete(activeMusic.handle);
      activeMusic = null;
    }
    const position = savedPositions.get(assetId);
    savedPositions.delete(assetId);
    const handle = backend.play(entry, {
      channel: 'music',
      gain: 0,
      ...(position === undefined ? {} : { positionSeconds: position }),
    });
    activeHandles.set(handle, 'music');
    backend.fade(handle, gainFor('music'), fade);
    activeMusic = { requestedId: assetId, handle };
  };

  const stopMusic = async (musicOptions?: AudioMusicOptions): Promise<void> => {
    pendingMusic = null;
    if (disposed || !unlocked) return;
    musicToken += 1;
    if (activeMusic === null) return;
    const fade = clampAudioFadeSeconds(musicOptions?.fadeSeconds);
    savedPositions.delete(activeMusic.requestedId);
    backend.stop(activeMusic.handle, fade);
    activeHandles.delete(activeMusic.handle);
    activeMusic = null;
  };

  const playAmbience = async (
    assetId: string,
    musicOptions?: AudioMusicOptions,
  ): Promise<void> => {
    if (disposed || !unlocked) return;
    if (activeAmbience?.requestedId === assetId) return;
    const fade = clampAudioFadeSeconds(musicOptions?.fadeSeconds);
    const token = (ambienceToken += 1);
    const entry = await loadEntry(assetId);
    if (entry === null || token !== ambienceToken || disposed || !unlocked) return;
    if (activeAmbience?.requestedId === assetId) return;
    if (activeAmbience !== null) {
      backend.stop(activeAmbience.handle, fade);
      activeHandles.delete(activeAmbience.handle);
      activeAmbience = null;
    }
    const handle = backend.play(entry, { channel: 'music', gain: 0 });
    activeHandles.set(handle, 'music');
    backend.fade(handle, gainFor('music'), fade);
    activeAmbience = { requestedId: assetId, handle };
  };

  const stopAmbience = async (
    musicOptions?: AudioMusicOptions,
  ): Promise<void> => {
    if (disposed || !unlocked || activeAmbience === null) return;
    const fade = clampAudioFadeSeconds(musicOptions?.fadeSeconds);
    ambienceToken += 1;
    backend.stop(activeAmbience.handle, fade);
    activeHandles.delete(activeAmbience.handle);
    activeAmbience = null;
  };

  const unlock = (): Promise<void> => {
    if (unlocked || disposed) return Promise.resolve();
    if (unlockPromise !== null) return unlockPromise;
    unlockPromise = (async () => {
      await backend.unlock();
      unlocked = true;
      const preloads = [...pendingPreloads];
      pendingPreloads.clear();
      const pending = pendingMusic;
      pendingMusic = null;
      if (pending !== null) await playMusic(pending.id, pending.options);
      if (preloads.length > 0) await preloadSfx(preloads);
    })().finally(() => {
      unlockPromise = null;
    });
    return unlockPromise;
  };

  const suspend = async (): Promise<void> => {
    if (disposed || !unlocked || suspended) return;
    await backend.suspend();
    suspended = true;
  };

  const resume = async (): Promise<void> => {
    if (disposed || !unlocked || !suspended) return;
    await backend.resume();
    suspended = false;
  };

  const preloadSfx = async (assetIds: readonly string[]): Promise<void> => {
    if (disposed) return;
    if (!unlocked) {
      for (const assetId of assetIds) pendingPreloads.add(assetId);
      return;
    }
    await Promise.all(assetIds.map((assetId) => loadEntry(assetId)));
  };

  const dispose = (): void => {
    if (disposed) return;
    disposed = true;
    backend.dispose();
    activeHandles.clear();
    activeMusic = null;
    activeAmbience = null;
    pendingMusic = null;
    pendingPreloads.clear();
    savedPositions.clear();
    resolved.clear();
    unlocked = false;
  };

  return {
    get unlocked() {
      return unlocked;
    },
    isSuspended: () => suspended,
    getMix: () => ({ ...mix }),
    setMix: (patch) => {
      if (disposed) return;
      mix = applyMixPatch(mix, patch);
      applyMixToActive();
    },
    unlock,
    suspend,
    resume,
    playMusic,
    stopMusic,
    currentMusicId: () => activeMusic?.requestedId ?? null,
    playStinger: (assetId) => playOneShot(assetId, 'music'),
    playSfx: (assetId) => playOneShot(assetId, 'sfx'),
    playCry: (formKey) =>
      playOneShot(
        formKey.startsWith('cry:') ? formKey : `cry:${formKey}`,
        'cries',
      ),
    playAmbience,
    stopAmbience,
    preloadSfx,
    dispose,
  };
}
