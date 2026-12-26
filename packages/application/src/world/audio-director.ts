import type { AudioService } from '../audio';
import type { AppState } from '../state/app-state';
import type { Store } from '../store';
import { selectAmbienceId, selectWorldMusicId } from '../selectors/world';
import type { WorldCatalog } from './catalog';

export interface WorldAudioDirectorOptions {
  readonly store: Store<AppState>;
  readonly audio: Pick<
    AudioService,
    'playMusic' | 'playAmbience' | 'stopAmbience'
  >;
  readonly catalog: Pick<WorldCatalog, 'zonesById'>;
}

/**
 * Keep world music and ambience in step with map transitions. Battle and
 * title cues stay with the controller/audio shell; this director only reacts
 * when a playable map is entered or replaced. Interior maps stop the outdoor
 * ambience while retaining the shared town cue.
 */
export function installWorldAudioDirector(
  options: WorldAudioDirectorOptions,
): () => void {
  const { store, audio, catalog } = options;
  let activeMapId: string | null = null;
  let hadWorld = false;

  const sync = (): void => {
    const state = store.getState();
    const map =
      state.phase === 'overworld' ? (state.world?.map ?? null) : null;
    if (map === null) {
      if (hadWorld) {
        hadWorld = false;
        activeMapId = null;
        void audio.stopAmbience();
      }
      return;
    }
    hadWorld = true;
    if (map.id === activeMapId) return;
    activeMapId = map.id;

    if (state.battle === null) {
      const musicId = selectWorldMusicId(state, catalog);
      if (musicId !== null) void audio.playMusic(musicId);
    }

    const ambienceId = selectAmbienceId(state);
    if (ambienceId === null) {
      void audio.stopAmbience();
    } else {
      void audio.playAmbience(ambienceId);
    }
  };

  sync();
  return store.subscribe(sync);
}
