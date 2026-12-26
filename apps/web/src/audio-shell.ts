import { openContent, type AudioService, type ContentSession } from '@pokeworld/application';
import {
  BrowserChunkSource,
  bindAudioVisibility,
  createAudioService,
  createWebAudioBackend,
  type AudioBackend,
} from '@pokeworld/adapters/browser';

/**
 * Shell audio wiring for #70/#80. The AudioService object is created before
 * the first gesture (no AudioContext exists yet), so the #80 Settings screen
 * can change the device mix immediately; the first gesture still unlocks
 * playback, preloads the first-build SFX, and starts title music.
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
const backend: AudioBackend = createWebAudioBackend();
let service: AudioService | null = null;
let servicePromise: Promise<AudioService> | null = null;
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

async function ensureService(): Promise<AudioService> {
  if (service !== null) return service;
  if (servicePromise === null) {
    servicePromise = (async () => {
      const session = await loadShellContent();
      const created = createAudioService({
        assets: session,
        resolveAssetUrl: (file) => new URL(`assets/${file}`, CONTENT_BASE_URL).href,
        backend,
      });
      bindAudioVisibility(created, document);
      service = created;
      return created;
    })();
  }
  return servicePromise;
}

/** The shared port for the app controller; safe before the first gesture. */
export async function shellAudio(): Promise<AudioService> {
  return ensureService();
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
    const granted = backend.unlock();
    void (async () => {
      await granted;
      const audio = await ensureService();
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
