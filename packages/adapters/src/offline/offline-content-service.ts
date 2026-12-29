import {
  buildOfflineContentPlan,
  contentManifestSchema,
  offlineContentState,
  sha256Hex,
  type OfflineContentPlan,
  type OfflineContentPlanEntry,
} from '@pokeworld/core';
import {
  OfflineContentError,
  type OfflineContentService,
  type OfflineContentSource,
  type OfflineContentStatus,
  type OfflineDownloadOptions,
} from '@pokeworld/application';
import {
  OFFLINE_CONTENT_CACHE_PREFIX,
  OFFLINE_CONTENT_META_CACHE_NAME,
  OFFLINE_CONTENT_STAGING_CACHE_PREFIX,
  offlineContentCacheName,
} from './constants';

interface OfflineCacheLike {
  keys(): Promise<readonly Request[]>;
  match(request: Request | string): Promise<Response | undefined>;
  put(request: Request | string, response: Response): Promise<void>;
  delete(request: Request | string): Promise<boolean>;
}

interface OfflineCacheStorageLike {
  open(name: string): Promise<OfflineCacheLike>;
  keys(): Promise<readonly string[]>;
  delete(name: string): Promise<boolean>;
}

export interface CreateOfflineContentServiceOptions {
  /** The current content session (manifest plus asset family). */
  readonly source: OfflineContentSource;
  /** Where the generated content bundle is served, normally `/content/`. */
  readonly contentBaseUrl: string | URL;
  /** Injected for tests; `null` disables Cache Storage. */
  readonly cacheStorage?: OfflineCacheStorageLike | null;
  /** Injected for tests; `null` disables downloading. */
  readonly fetcher?: ((url: string) => Promise<Response>) | null;
  /**
   * Injected for tests; `null` means this browser has no service worker. The
   * default reads the active service worker registration.
   */
  readonly serviceWorkerReady?: (() => Promise<boolean>) | null;
}

interface OfflinePackMeta {
  readonly contentVersion: string;
}

function defaultCacheStorage(): OfflineCacheStorageLike | null {
  const storage = (globalThis as { caches?: unknown }).caches;
  return storage === undefined || storage === null
    ? null
    : (storage as OfflineCacheStorageLike);
}

function defaultFetcher(): ((url: string) => Promise<Response>) | null {
  const fetcher = (globalThis as { fetch?: unknown }).fetch;
  return typeof fetcher === 'function'
    ? (url: string) =>
        (
          fetcher as (
            input: string,
            init?: RequestInit,
          ) => Promise<Response>
        )(url, { cache: 'no-store' })
    : null;
}

function defaultServiceWorkerReady(): (() => Promise<boolean>) | null {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }
  return async () => {
    try {
      const registration = await navigator.serviceWorker.getRegistration();
      return registration !== undefined && registration.active !== null;
    } catch {
      return false;
    }
  };
}

function isOfflinePackMeta(value: unknown): value is OfflinePackMeta {
  return (
    typeof value === 'object' &&
    value !== null &&
    'contentVersion' in value &&
    typeof (value as { contentVersion?: unknown }).contentVersion === 'string'
  );
}

/**
 * Cache Storage-backed offline-pack service.
 *
 * Each content version owns its own cache. Download All Content fetches the
 * manifest, every content-addressed chunk, and every local asset into a
 * staging cache, verifies the manifest version and chunk hashes, then copies
 * the complete pack into the versioned cache and finally writes the small
 * meta pointer the service worker reads. Until that pointer changes the
 * previous complete pack stays active; a failed or cancelled update leaves it
 * intact. Nothing here opens IndexedDB, so updating or clearing the pack can
 * never modify a save slot.
 */
export function createOfflineContentService(
  options: CreateOfflineContentServiceOptions,
): OfflineContentService {
  const href =
    typeof options.contentBaseUrl === 'string'
      ? options.contentBaseUrl
      : options.contentBaseUrl.href;
  const baseUrl = href.endsWith('/') ? href : `${href}/`;
  const contentUrl = (relativePath: string): string =>
    new URL(relativePath, baseUrl).href;
  const metaUrl = contentUrl('__offline-meta__');
  const storage =
    options.cacheStorage === undefined
      ? defaultCacheStorage()
      : options.cacheStorage;
  const fetcher =
    options.fetcher === undefined ? defaultFetcher() : options.fetcher;
  const serviceWorkerCheck =
    options.serviceWorkerReady === undefined
      ? defaultServiceWorkerReady()
      : options.serviceWorkerReady;
  let planPromise: Promise<OfflineContentPlan> | null = null;
  let running: Promise<OfflineContentStatus> | null = null;

  function loadPlan(): Promise<OfflineContentPlan> {
    if (planPromise === null) {
      planPromise = (async () => {
        const assets = await options.source.listAssets();
        return buildOfflineContentPlan(options.source.manifest, assets);
      })();
    }
    return planPromise;
  }

  async function readMeta(): Promise<OfflinePackMeta | null> {
    if (storage === null) return null;
    const names = await storage.keys();
    if (!names.includes(OFFLINE_CONTENT_META_CACHE_NAME)) return null;
    const cache = await storage.open(OFFLINE_CONTENT_META_CACHE_NAME);
    const response = await cache.match(metaUrl);
    if (response === undefined) return null;
    try {
      const parsed: unknown = await response.json();
      return isOfflinePackMeta(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }

  async function status(): Promise<OfflineContentStatus> {
    const plan = await loadPlan();
    const supported =
      storage !== null && fetcher !== null && serviceWorkerCheck !== null;
    if (!supported) {
      return {
        supported: false,
        currentVersion: plan.contentVersion,
        cachedVersion: null,
        complete: false,
        appShellReady: false,
        state: 'not-downloaded',
        totalEntries: plan.entries.length,
        cachedEntries: 0,
        chunkBytes: plan.chunkBytes,
      };
    }
    const meta = await readMeta();
    const cachedVersion = meta?.contentVersion ?? null;
    const names = await storage!.keys();
    let cachedEntries = 0;
    if (cachedVersion !== null) {
      const cacheName = offlineContentCacheName(cachedVersion);
      if (names.includes(cacheName)) {
        const cache = await storage!.open(cacheName);
        const planUrls = new Set(
          plan.entries.map((entry) => contentUrl(entry.path)),
        );
        for (const request of await cache.keys()) {
          if (planUrls.has(request.url)) cachedEntries += 1;
        }
      }
    }
    const complete =
      cachedVersion === plan.contentVersion &&
      cachedEntries === plan.entries.length;
    let appShellReady = false;
    try {
      appShellReady = await serviceWorkerCheck!();
    } catch {
      appShellReady = false;
    }
    return {
      supported: true,
      currentVersion: plan.contentVersion,
      cachedVersion,
      complete,
      appShellReady,
      state: offlineContentState({
        currentVersion: plan.contentVersion,
        cachedVersion,
        complete,
      }),
      totalEntries: plan.entries.length,
      cachedEntries,
      chunkBytes: plan.chunkBytes,
    };
  }

  async function verifyEntry(
    entry: OfflineContentPlanEntry,
    response: Response,
    expectedVersion: string,
  ): Promise<void> {
    if (entry.kind === 'asset') return;
    const text = await response.clone().text();
    if (entry.kind === 'manifest') {
      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        throw new OfflineContentError(
          'integrity',
          `The downloaded manifest "${entry.path}" is not valid JSON.`,
          entry.path,
        );
      }
      const manifest = contentManifestSchema.safeParse(parsed);
      if (!manifest.success) {
        throw new OfflineContentError(
          'integrity',
          `The downloaded manifest "${entry.path}" does not match the content schema.`,
          entry.path,
        );
      }
      if (manifest.data.contentVersion !== expectedVersion) {
        throw new OfflineContentError(
          'content-changed',
          'The server content changed during the download. Reload and try again.',
          entry.path,
        );
      }
      return;
    }
    const digest = `sha256-${sha256Hex(text)}`;
    if (entry.contentHash === null || digest !== entry.contentHash) {
      throw new OfflineContentError(
        'integrity',
        `Content chunk "${entry.path}" failed its integrity check.`,
        entry.path,
      );
    }
  }

  async function safeDeleteCache(name: string): Promise<void> {
    if (storage === null) return;
    try {
      await storage.delete(name);
    } catch {
      // Cleanup must not hide the original download result.
    }
  }

  async function download(
    options: OfflineDownloadOptions,
  ): Promise<OfflineContentStatus> {
    const current = await status();
    if (!current.supported) {
      throw new OfflineContentError(
        'unavailable',
        'This browser cannot store the offline pack.',
      );
    }
    if (current.complete) return current;
    const store = storage!;
    const plan = await loadPlan();
    const finalCacheName = offlineContentCacheName(plan.contentVersion);
    const stagingName = `${OFFLINE_CONTENT_STAGING_CACHE_PREFIX}${plan.contentVersion}`;
    let committed = false;
    // Keep a staging cache for this exact content version so an interrupted
    // download can resume; only stale staging caches from other versions go.
    for (const name of await store.keys()) {
      if (
        name.startsWith(OFFLINE_CONTENT_STAGING_CACHE_PREFIX) &&
        name !== stagingName
      ) {
        await safeDeleteCache(name);
      }
    }
    try {
      const staging = await store.open(stagingName);
      for (const [index, entry] of plan.entries.entries()) {
        if (options.signal?.aborted === true) {
          throw new OfflineContentError(
            'aborted',
            'The offline download was cancelled.',
            entry.path,
          );
        }
        const url = contentUrl(entry.path);
        let response = await staging.match(url);
        if (response !== undefined) {
          try {
            await verifyEntry(
              entry,
              response.clone(),
              plan.contentVersion,
            );
          } catch {
            await staging.delete(url);
            response = undefined;
          }
        }
        if (response === undefined) {
          try {
            response = await fetcher!(url);
          } catch {
            throw new OfflineContentError(
              'fetch-failed',
              `Could not download "${entry.path}".`,
              entry.path,
            );
          }
          if (!response.ok) {
            throw new OfflineContentError(
              'fetch-failed',
              `Could not download "${entry.path}" (${response.status}).`,
              entry.path,
            );
          }
          await verifyEntry(entry, response, plan.contentVersion);
          await staging.put(url, response);
        }
        options.onProgress?.({
          completed: index + 1,
          total: plan.entries.length,
          path: entry.path,
        });
      }

      // The complete verified pack is staged; build the versioned cache and
      // switch the meta pointer only after every entry is present.
      await safeDeleteCache(finalCacheName);
      const finalCache = await store.open(finalCacheName);
      for (const entry of plan.entries) {
        const url = contentUrl(entry.path);
        const response = await staging.match(url);
        if (response === undefined) {
          throw new OfflineContentError(
            'integrity',
            `Staged file "${entry.path}" is missing.`,
            entry.path,
          );
        }
        await finalCache.put(url, response);
      }
      const metaCache = await store.open(OFFLINE_CONTENT_META_CACHE_NAME);
      await metaCache.put(
        metaUrl,
        new Response(
          JSON.stringify({
            contentVersion: plan.contentVersion,
            entries: plan.entries.length,
            chunkBytes: plan.chunkBytes,
          }),
          {
            status: 200,
            headers: { 'content-type': 'application/json' },
          },
        ),
      );
      committed = true;
      await safeDeleteCache(stagingName);
      for (const name of await store.keys()) {
        if (
          name.startsWith(OFFLINE_CONTENT_CACHE_PREFIX) &&
          name !== finalCacheName
        ) {
          await safeDeleteCache(name);
        }
      }
      return status();
    } catch (error) {
      if (!committed) {
        await safeDeleteCache(finalCacheName);
      }
      if (error instanceof OfflineContentError) throw error;
      throw new OfflineContentError(
        'cache-failed',
        error instanceof Error ? error.message : 'The offline download failed.',
      );
    }
  }

  async function clear(): Promise<OfflineContentStatus> {
    if (storage !== null) {
      const names = await storage.keys();
      for (const name of names) {
        if (
          name.startsWith(OFFLINE_CONTENT_CACHE_PREFIX) ||
          name === OFFLINE_CONTENT_META_CACHE_NAME
        ) {
          await storage.delete(name);
        }
      }
    }
    return status();
  }

  return {
    status,
    downloadAll: (downloadOptions = {}) => {
      if (running !== null) return running;
      running = download(downloadOptions).finally(() => {
        running = null;
      });
      return running;
    },
    clear,
  };
}
