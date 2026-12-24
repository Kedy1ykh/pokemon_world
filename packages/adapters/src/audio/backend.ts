import type { AssetEntryRecord } from '@pokeworld/core';
import type { AudioChannel } from '@pokeworld/application';

/**
 * Opaque playback handle. The audio service passes it back to the backend
 * that created it; tests and future engine backends can return any shape.
 */
export interface AudioHandle {
  readonly entryId: string;
  readonly channel: AudioChannel;
}

export interface AudioPlayOptions {
  channel: AudioChannel;
  /** Final per-channel gain after the mix and master mute are applied. */
  gain: number;
  /** Resume position for a music cue that was interrupted by another cue. */
  positionSeconds?: number;
  /** Called once when a one-shot source finishes. */
  onEnded?: () => void;
}

/**
 * Engine-facing playback backend. The audio service owns the accepted #21
 * contract (unlock, mix, crossfades, fallbacks, lifecycle); a backend only
 * decodes local files and plays/pauses/fades sources. This is the seam the
 * portable audio service is tested at.
 */
export interface AudioBackend {
  readonly unlocked: boolean;

  /** Must be called from a user gesture before any load or play. */
  unlock(): Promise<void>;

  /** Decode and cache one local asset entry's file. */
  load(entry: AssetEntryRecord, url: string): Promise<void>;
  isLoaded(entryId: string): boolean;

  play(entry: AssetEntryRecord, options: AudioPlayOptions): AudioHandle;
  /** Ramp a handle's gain over `seconds`. */
  fade(handle: AudioHandle, gain: number, seconds: number): void;
  /** Set a handle's gain immediately (mix changes). */
  setGain(handle: AudioHandle, gain: number): void;
  /** Fade to silence over `fadeSeconds` and stop the source. */
  stop(handle: AudioHandle, fadeSeconds: number): void;
  getPositionSeconds(handle: AudioHandle): number;

  suspend(): Promise<void>;
  resume(): Promise<void>;
  dispose(): void;
}
