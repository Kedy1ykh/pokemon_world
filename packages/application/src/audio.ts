/**
 * Application-facing audio contract. The adapter implements this port; the
 * store, scenes and overlays depend only on this interface. Audio is driven by
 * the generated asset manifest and never by a runtime network fetch.
 */

export const AUDIO_CHANNELS = ['music', 'sfx', 'cries'] as const;
export type AudioChannel = (typeof AUDIO_CHANNELS)[number];

export interface AudioMix {
  /** 0..1 music and ambience channel volume. */
  music: number;
  /** 0..1 sound-effect and stinger channel volume. */
  sfx: number;
  /** 0..1 Pokémon cry channel volume. */
  cries: number;
  /** Master mute; remembers its value across saves. */
  muted: boolean;
}

/** Accepted #21 defaults: Music 70%, SFX 80%, Cries 70%, unmuted. */
export const DEFAULT_AUDIO_MIX: Readonly<AudioMix> = Object.freeze({
  music: 0.7,
  sfx: 0.8,
  cries: 0.7,
  muted: false,
});

/** Accepted #21 crossfade window for music cues. */
export const AUDIO_CROSSFADE_SECONDS = Object.freeze({
  min: 0.3,
  default: 0.4,
  max: 0.5,
} as const);

export type AudioMixPatch = Partial<AudioMix>;

export interface AudioMusicOptions {
  /** Requested crossfade; clamped to the accepted 0.3-0.5 second window. */
  fadeSeconds?: number;
}

export function clampAudioFadeSeconds(seconds: number | undefined): number {
  if (seconds === undefined || !Number.isFinite(seconds)) {
    return AUDIO_CROSSFADE_SECONDS.default;
  }
  if (seconds < AUDIO_CROSSFADE_SECONDS.min) return AUDIO_CROSSFADE_SECONDS.min;
  if (seconds > AUDIO_CROSSFADE_SECONDS.max) return AUDIO_CROSSFADE_SECONDS.max;
  return seconds;
}

/**
 * The accepted #21 first-build playback contract:
 * - no audio before a user gesture; `unlock` is called from the first gesture;
 * - three channels plus master mute, with the accepted defaults;
 * - lazy per-cue music loading with 0.3-0.5 s crossfades;
 * - one-shot stingers, preloaded SFX, on-demand cries and ambience;
 * - suspend/resume for hidden tabs or a paused game;
 * - local manifest files, following each entry's fallback chain when a file
 *   cannot be loaded (the documented placeholder path).
 */
export interface AudioService {
  /** True after a user gesture has unlocked audio output. */
  readonly unlocked: boolean;

  isSuspended(): boolean;

  getMix(): AudioMix;
  setMix(patch: AudioMixPatch): void;

  /** Must be called from a user gesture. Preloads queued before it run after. */
  unlock(): Promise<void>;

  /** Suspend all playback without losing position (hidden tab / paused game). */
  suspend(): Promise<void>;
  /** Resume from the same position. */
  resume(): Promise<void>;

  /**
   * Crossfade the current music cue to `assetId`. A cue that was interrupted
   * by another cue resumes at its interrupted position. Calling it with the
   * currently active cue is a no-op.
   */
  playMusic(assetId: string, options?: AudioMusicOptions): Promise<void>;
  /** Fade out and stop the current music cue, discarding its saved position. */
  stopMusic(options?: AudioMusicOptions): Promise<void>;
  currentMusicId(): string | null;

  /** One-shot music stinger; it does not replace current music. */
  playStinger(assetId: string): Promise<void>;
  /** One-shot SFX on the SFX channel. */
  playSfx(assetId: string): Promise<void>;
  /** Play `cry:<formKey>` on the cries channel, loading it on demand. */
  playCry(formKey: string): Promise<void>;

  /** Loop an ambience bed on the music channel. */
  playAmbience(assetId: string, options?: AudioMusicOptions): Promise<void>;
  stopAmbience(options?: AudioMusicOptions): Promise<void>;

  /** Preload SFX ids (and their fallback chains). Safe before unlock. */
  preloadSfx(assetIds: readonly string[]): Promise<void>;

  dispose(): void;
}
