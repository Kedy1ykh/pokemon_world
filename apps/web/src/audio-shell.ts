import { openContent, type AudioService, type ContentSession } from '@pokeworld/application';
import {
  BrowserChunkSource,
  bindAudioVisibility,
  createAudioService,
  createWebAudioBackend,
  type AudioBackend,
} from '@pokeworld/adapters/browser';

/**
 * Minimal shell wiring for #70. The title screen and new-game flow (#71) own
 * the real UI; this only proves the shell can unlock from a gesture and play a
 * manifest cue against the locally served content bundle.
 */

const CONTENT_BASE_URL = new URL('content/', document.baseURI);
const TITLE_CUE = 'music:title';
const FIRST_BUILD_SFX = [
  'sfx:menu-move',
  'sfx:confirm',
  'sfx:cancel',
  'sfx:error',
  'sfx:text-tick',
  'sfx:encounter-whoosh',
  'sfx:ball-throw',
  'sfx:ball-shake',
  'sfx:ball-catch',
  'sfx:ball-break',
  'sfx:hit',
  'sfx:faint',
  'sfx:level-up',
  'sfx:evolution',
  'sfx:heal',
  'sfx:item-get',
];

let contentPromise: Promise<ContentSession> | null = null;
let backend: AudioBackend | null = null;
let service: AudioService | null = null;
let installed = false;

/**
 * The one content session shared by the shell audio and the #71 title flow.
 * Opening the manifest/chunks twice would duplicate boot work.
 */
export function loadShellContent(): Promise<ContentSession> {
  if (contentPromise === null) {
    contentPromise = (async () => {
      const source = new BrowserChunkSource(CONTENT_BASE_URL);
      const manifest = await source.loadManifest();
      return openContent(manifest, source);
    })();
  }
  return contentPromise;
}

async function ensureService(
  granted: Promise<void> | undefined,
): Promise<AudioService> {
  if (service !== null) return service;
  if (backend === null) backend = createWebAudioBackend();
  const audioBackend = backend;
  if (granted !== undefined) await granted.catch(() => undefined);
      const session = await loadShellContent();
  const created = createAudioService({
    assets: session,
    resolveAssetUrl: (file) => new URL(`assets/${file}`, CONTENT_BASE_URL).href,
    backend: audioBackend,
  });
  service = created;
  bindAudioVisibility(created, document);
  return created;
}

/**
 * Attach the first-gesture unlock. Nothing is created or played before the
 * gesture; the Web Audio context is resumed inside the gesture stack so a
 * content fetch cannot lose the browser's user activation.
 */
export function installShellAudio(): void {
  if (installed) return;
  installed = true;
  let started = false;
  const start = (): void => {
    if (started) return;
    started = true;
    window.removeEventListener('pointerdown', start);
    window.removeEventListener('keydown', start);
    const audioBackend = backend ?? createWebAudioBackend();
    backend = audioBackend;
    const granted = audioBackend.unlock();
    void (async () => {
      const audio = await ensureService(granted);
      await audio.unlock();
      await audio.preloadSfx(FIRST_BUILD_SFX);
      await audio.playMusic(TITLE_CUE);
    })().catch(() => undefined);
  };
  window.addEventListener('pointerdown', start);
  window.addEventListener('keydown', start);
  // Warm the local content bundle without creating or playing any audio.
  void loadShellContent().catch(() => undefined);
}

/** The service once the first gesture has built it; #71 can consume this. */
export function shellAudioService(): AudioService | null {
  return service;
}
