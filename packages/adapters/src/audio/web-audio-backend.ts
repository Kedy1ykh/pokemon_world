import type { AssetEntryRecord } from '@pokeworld/core';
import type { AudioBackend, AudioHandle, AudioPlayOptions } from './backend';

interface WebAudioHandle extends AudioHandle {
  readonly source: AudioBufferSourceNode;
  readonly gain: GainNode;
  readonly buffer: AudioBuffer;
  readonly startedAt: number;
  readonly offsetSeconds: number;
  readonly duration: number;
  readonly loop: boolean;
  readonly loopStartSeconds: number;
  readonly loopEndSeconds: number;
}

export interface WebAudioBackendOptions {
  /** Injected in tests or non-standard browsers. */
  createContext?: () => AudioContext;
  /** Injected local file loader; defaults to the same-origin fetch API. */
  fetchImpl?: (url: string) => Promise<Response>;
}

/**
 * Browser playback backend built on the Web Audio API. It decodes local files
 * into buffers, loops cues between the manifest's loop points, and applies
 * gain ramps for crossfades. The service above it owns mix, fallback and
 * lifecycle policy.
 */
export function createWebAudioBackend(
  options: WebAudioBackendOptions = {},
): AudioBackend {
  let context: AudioContext | null = null;
  let unlocked = false;
  const buffers = new Map<string, AudioBuffer>();
  const handles = new Set<WebAudioHandle>();
  const fetchImpl: (url: string) => Promise<Response> =
    options.fetchImpl ?? ((url) => fetch(url));

  const requireContext = (): AudioContext => {
    if (context === null) {
      throw new Error('Audio is locked; unlock from a user gesture first.');
    }
    return context;
  };

  const asWebHandle = (handle: AudioHandle): WebAudioHandle =>
    handle as WebAudioHandle;

  const createContext = (): AudioContext =>
    options.createContext === undefined
      ? new AudioContext()
      : options.createContext();

  const unlock = async (): Promise<void> => {
    if (unlocked) return;
    if (context === null) context = createContext();
    if (context.state === 'suspended') await context.resume();
    unlocked = true;
  };

  const load = async (entry: AssetEntryRecord, url: string): Promise<void> => {
    if (buffers.has(entry.id)) return;
    const ctx = requireContext();
    const response = await fetchImpl(url);
    if (!response.ok) {
      throw new Error(
        `Unable to load audio asset "${entry.id}" (${response.status}).`,
      );
    }
    const data = await response.arrayBuffer();
    const buffer = await ctx.decodeAudioData(data);
    buffers.set(entry.id, buffer);
  };

  const play = (
    entry: AssetEntryRecord,
    playOptions: AudioPlayOptions,
  ): AudioHandle => {
    const ctx = requireContext();
    const buffer = buffers.get(entry.id);
    if (buffer === undefined) {
      throw new Error(`Audio asset "${entry.id}" is not loaded.`);
    }
    if (entry.audio === undefined) {
      throw new Error(`Asset "${entry.id}" has no audio metadata.`);
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = entry.audio.loop;
    let loopStart = 0;
    let loopEnd = buffer.duration;
    if (entry.audio.loop) {
      loopStart = Math.max(
        0,
        Math.min(entry.audio.loopStartSeconds, buffer.duration),
      );
      loopEnd = Math.max(
        loopStart,
        Math.min(entry.audio.loopEndSeconds, buffer.duration),
      );
      if (loopEnd <= loopStart) loopEnd = buffer.duration;
      source.loopStart = loopStart;
      source.loopEnd = loopEnd;
    }
    const gain = ctx.createGain();
    gain.gain.value = playOptions.gain;
    source.connect(gain);
    gain.connect(ctx.destination);

    const requested = playOptions.positionSeconds ?? 0;
    const offset =
      Number.isFinite(requested) && requested > 0 && buffer.duration > 0
        ? requested % buffer.duration
        : 0;
    const handle: WebAudioHandle = {
      entryId: entry.id,
      channel: playOptions.channel,
      source,
      gain,
      buffer,
      startedAt: ctx.currentTime,
      offsetSeconds: offset,
      duration: buffer.duration,
      loop: entry.audio.loop,
      loopStartSeconds: loopStart,
      loopEndSeconds: loopEnd,
    };
    source.onended = () => {
      handles.delete(handle);
      source.disconnect();
      gain.disconnect();
      playOptions.onEnded?.();
    };
    handles.add(handle);
    source.start(0, offset);
    return handle;
  };

  const fade = (handle: AudioHandle, gainValue: number, seconds: number): void => {
    const ctx = requireContext();
    const web = asWebHandle(handle);
    const now = ctx.currentTime;
    const param = web.gain.gain;
    param.cancelScheduledValues(now);
    param.setValueAtTime(param.value, now);
    if (seconds <= 0) param.setValueAtTime(gainValue, now);
    else param.linearRampToValueAtTime(gainValue, now + seconds);
  };

  const setGain = (handle: AudioHandle, gainValue: number): void => {
    const ctx = requireContext();
    const web = asWebHandle(handle);
    const now = ctx.currentTime;
    web.gain.gain.cancelScheduledValues(now);
    web.gain.gain.setValueAtTime(gainValue, now);
  };

  const stop = (handle: AudioHandle, fadeSeconds: number): void => {
    const ctx = requireContext();
    const web = asWebHandle(handle);
    const now = ctx.currentTime;
    const fade = Math.max(0, fadeSeconds);
    const param = web.gain.gain;
    param.cancelScheduledValues(now);
    param.setValueAtTime(param.value, now);
    if (fade > 0) param.linearRampToValueAtTime(0, now + fade);
    else param.setValueAtTime(0, now);
    try {
      web.source.stop(now + fade);
    } catch {
      // The source already finished; onended has cleaned it up.
    }
  };

  const getPositionSeconds = (handle: AudioHandle): number => {
    if (context === null) return 0;
    const web = asWebHandle(handle);
    if (web.duration <= 0) return 0;
    const elapsed = Math.max(0, context.currentTime - web.startedAt);
    const raw = web.offsetSeconds + elapsed;
    if (!web.loop) return Math.min(web.duration, raw);
    const loopLength = web.loopEndSeconds - web.loopStartSeconds;
    if (raw < web.loopStartSeconds || loopLength <= 0) return raw % web.duration;
    return web.loopStartSeconds + ((raw - web.loopStartSeconds) % loopLength);
  };

  const suspend = async (): Promise<void> => {
    if (context !== null && context.state === 'running') await context.suspend();
  };

  const resume = async (): Promise<void> => {
    if (context !== null && context.state === 'suspended') await context.resume();
  };

  const dispose = (): void => {
    for (const handle of handles) {
      try {
        handle.source.stop();
      } catch {
        // Already stopped.
      }
      handle.source.disconnect();
      handle.gain.disconnect();
    }
    handles.clear();
    buffers.clear();
    if (context !== null) {
      void context.close();
      context = null;
    }
    unlocked = false;
  };

  return {
    get unlocked() {
      return unlocked;
    },
    unlock,
    load,
    isLoaded: (entryId) => buffers.has(entryId),
    play,
    fade,
    setGain,
    stop,
    getPositionSeconds,
    suspend,
    resume,
    dispose,
  };
}
