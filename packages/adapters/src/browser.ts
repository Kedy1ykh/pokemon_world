/**
 * Browser-safe adapter entry. It imports no Node built-in, so apps/web can
 * import content, audio and later browser services from here without pulling
 * `node:fs` into the Vite bundle.
 */
export { MemoryChunkSource } from './content/memory-chunk-source';
export {
  BrowserChunkSource,
  type BrowserChunkSourceOptions,
} from './content/browser-chunk-source';
export * from './audio';
export {
  createWebAudioBackend,
  type WebAudioBackendOptions,
} from './audio/web-audio-backend';
export {
  createIdbSaveService,
  classifySaveError,
  type IdbSaveServiceOptions,
} from './save/idb-save-service';
export {
  createOfflineContentService,
  type CreateOfflineContentServiceOptions,
} from './offline/offline-content-service';
export {
  OFFLINE_CONTENT_CACHE_PREFIX,
  OFFLINE_CONTENT_META_CACHE_NAME,
  OFFLINE_CONTENT_STAGING_CACHE_PREFIX,
  OFFLINE_SHELL_CACHE_PREFIX,
  offlineContentCacheName,
} from './offline/constants';
export {
  createBrowserClock,
  createBrowserIdGenerator,
  createBrowserRandomSource,
  downloadTextFile,
  type DownloadTextFile,
} from './platform/browser';
export * from './input/keyboard';
export * from './ui';
