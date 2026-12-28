/**
 * Cache Storage identities shared by the offline-pack writer and the service
 * worker. They are browser persistence facts, not headless gameplay rules, so
 * they live with the browser adapter and are mirrored in `apps/web/sw.js`.
 */
export const OFFLINE_CONTENT_CACHE_PREFIX = 'pokeworld-content-';
export const OFFLINE_CONTENT_STAGING_CACHE_PREFIX =
  'pokeworld-content-staging-';
export const OFFLINE_CONTENT_META_CACHE_NAME = 'pokeworld-offline-meta';
export const OFFLINE_SHELL_CACHE_PREFIX = 'pokeworld-shell-';

/** One complete Offline pack per content version; the meta record picks one. */
export function offlineContentCacheName(contentVersion: string): string {
  return `${OFFLINE_CONTENT_CACHE_PREFIX}${contentVersion}`;
}
