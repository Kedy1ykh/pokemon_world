import {
  OFFLINE_CONTENT_CACHE_NAME,
  OFFLINE_CONTENT_META_CACHE_NAME,
  OFFLINE_CONTENT_STAGING_CACHE_PREFIX,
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

function isOfflinePackMeta(value: unknown): value is OfflinePackMeta {
  return (
    typeof value === 'object' &&
    value !== null &&
    'contentVersion' in value &&
    typeof (value as { contentVersion?: unknown }).contentVersion === 'string'
  );
}

/**
 * Cache Storage-backed offline-pack service. Download All Content fetches the
 * manifest, every content-addressed chunk, and every local asset into a
 * staging cache first; only after every file succeeds does it replace the
 * pack the service worker reads. Nothing here opens IndexedDB, so updating or
 * clearing the pack can never modify a save slot.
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
    if (storage === null || fetcher === null) {
      return {
        supported: false,
        currentVersion: plan.contentVersion,
        cachedVersion: null,
        complete: false,
        state: 'not-downloaded',
        totalEntries: plan.entries.length,
        cachedEntries: 0,
        chunkBytes: plan.chunkBytes,
      };
    }
    const meta = await readMeta();
    const cachedVersion = meta?.contentVersion ?? null;
    let cachedEntries = 0;
    const names = await storage.keys();
    if (names.includes(OFFLINE_CONTENT_CACHE_NAME)) {
      const cache = await storage.open(OFFLINE_CONTENT_CACHE_NAME);
      const planUrls = new Set(
        plan.entries.map((entry) => contentUrl(entry.path)),
      );
      for (const request of await cache.keys()) {
        if (planUrls.has(request.url)) cachedEntries += 1;
      }
    }
    const complete =
      cachedVersion === plan.contentVersion &&
      cachedEntries === plan.entries.length;
    return {
      supported: true,
      currentVersion: plan.contentVersion,
      cachedVersion,
      complete,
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

  async function download(options: OfflineDownloadOptions): Promise<OfflineContentStatus> {
    if (storage === null || fetcher === null) {
      throw new OfflineContentError(
        'unavailable',
        'This browser cannot store the offline pack.',
      );
    }
    const plan = await loadPlan();
    const stagingName = `${OFFLINE_CONTENT_STAGING_CACHE_PREFIX}${plan.contentVersion}`;
    const removeStaging = async (): Promise<void> => {
      try {
        await storage.delete(stagingName);
      } catch {
        // A failed cleanup must not hide the original download result.
      }
    };
    await removeStaging();
    try {
      const staging = await storage.open(stagingName);
      for (const [index, entry] of plan.entries.entries()) {
        if (options.signal?.aborted === true) {
          throw new OfflineContentError(
            'aborted',
            'The offline download was cancelled.',
            entry.path,
          );
        }
        const url = contentUrl(entry.path);
        let response: Response;
        try {
          response = await fetcher(url);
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
        options.onProgress?.({
          completed: index + 1,
          total: plan.entries.length,
          path: entry.path,
        });
      }

      // Every file is staged and verified; now and only now replace the pack.
      const main = await storage.open(OFFLINE_CONTENT_CACHE_NAME);
      const planUrls = new Set(
        plan.entries.map((entry) => contentUrl(entry.path)),
      );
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
        await main.put(url, response);
      }
      for (const request of await main.keys()) {
        if (!planUrls.has(request.url)) await main.delete(request);
      }
      await removeStaging();
      const metaCache = await storage.open(OFFLINE_CONTENT_META_CACHE_NAME);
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
      return status();
    } catch (error) {
      await removeStaging();
      if (error instanceof OfflineContentError) throw error;
      throw new OfflineContentError(
        'fetch-failed',
        error instanceof Error ? error.message : 'The offline download failed.',
      );
    }
  }

  async function clear(): Promise<OfflineContentStatus> {
    if (storage !== null) {
      const names = await storage.keys();
      for (const name of names) {
        if (
          name === OFFLINE_CONTENT_CACHE_NAME ||
          name === OFFLINE_CONTENT_META_CACHE_NAME ||
          name.startsWith(OFFLINE_CONTENT_STAGING_CACHE_PREFIX)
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
