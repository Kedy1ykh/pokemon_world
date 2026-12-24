import type { AudioService } from '@pokeworld/application';

/** Structural subset of `document` so the helper is testable headlessly. */
export interface AudioVisibilitySource {
  readonly visibilityState: string;
  addEventListener(type: 'visibilitychange', listener: () => void): void;
  removeEventListener(type: 'visibilitychange', listener: () => void): void;
}

/**
 * Bind tab visibility to the accepted suspend/resume lifecycle. Returns an
 * unsubscribe function. The application may still call suspend/resume itself
 * for a paused game.
 */
export function bindAudioVisibility(
  audio: AudioService,
  source: AudioVisibilitySource,
): () => void {
  const update = (): void => {
    if (source.visibilityState === 'hidden') {
      void audio.suspend();
    } else {
      void audio.resume();
    }
  };
  source.addEventListener('visibilitychange', update);
  return () => source.removeEventListener('visibilitychange', update);
}
