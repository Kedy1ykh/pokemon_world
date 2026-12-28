/*
 * PokéWorld service worker.
 *
 * The app shell is precached from the workbox manifest injected at build time.
 * The offline pack is written only by the app's Download All Content action:
 * this worker serves the active versioned pack on an offline fallback and
 * never writes runtime responses into it. That keeps an in-progress or online
 * refresh from partially overwriting a complete pack.
 */
const precacheManifest = self.__WB_MANIFEST;

const SHELL_CACHE_PREFIX = 'pokeworld-shell-';
const CONTENT_CACHE_PREFIX = 'pokeworld-content-';
const CONTENT_META_CACHE = 'pokeworld-offline-meta';
const CONTENT_BASE_PATH = new URL('content/', self.registration.scope).pathname;

function hashString(input) {
  let hash = 0x811c9dc5;
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function precacheUrls() {
  return precacheManifest.map(
    (entry) => new URL(entry.url, self.registration.scope).href,
  );
}

const shellCacheName = `${SHELL_CACHE_PREFIX}${hashString(
  precacheUrls().sort().join('|'),
)}`;
const shellUrlSet = new Set(precacheUrls());
const shellIndexUrl = new URL('index.html', self.registration.scope).href;
const contentMetaUrl = new URL(
  'content/__offline-meta__',
  self.registration.scope,
).href;

async function cacheFirstShell(request, cacheUrl) {
  const cache = await caches.open(shellCacheName);
  const cached = await cache.match(cacheUrl);
  if (cached !== undefined) return cached;
  return fetch(request);
}

async function activePackResponse(url) {
  const metaCache = await caches.open(CONTENT_META_CACHE);
  const metaResponse = await metaCache.match(contentMetaUrl);
  if (metaResponse === undefined) return undefined;
  let meta = null;
  try {
    meta = await metaResponse.json();
  } catch {
    return undefined;
  }
  if (
    meta === null ||
    typeof meta !== 'object' ||
    typeof meta.contentVersion !== 'string'
  ) {
    return undefined;
  }
  const packCache = await caches.open(
    `${CONTENT_CACHE_PREFIX}${meta.contentVersion}`,
  );
  return packCache.match(url);
}

async function serveContent(request, url) {
  let response = null;
  try {
    response = await fetch(request);
    if (response.ok) return response;
  } catch {
    response = null;
  }
  const fallback = await activePackResponse(url.href);
  if (fallback !== undefined) return fallback;
  if (response !== null) return response;
  throw new Error('Offline content is not available.');
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(shellCacheName);
      await cache.addAll(precacheUrls());
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (name.startsWith(SHELL_CACHE_PREFIX) && name !== shellCacheName) {
          await caches.delete(name);
        }
      }
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    event.respondWith(cacheFirstShell(request, shellIndexUrl));
    return;
  }
  if (url.pathname.startsWith(CONTENT_BASE_PATH)) {
    event.respondWith(serveContent(request, url));
    return;
  }
  if (shellUrlSet.has(url.href)) {
    event.respondWith(cacheFirstShell(request, url.href));
  }
});
