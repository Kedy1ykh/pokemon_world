import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import {
  createStarterPendingSnapshot,
  rollStarterCandidates,
  sha256Hex,
  utf8ByteLength,
  validateSaveSnapshot,
  type AssetEntryRecord,
  type ContentManifest,
} from '@pokeworld/core';
import {
  OfflineContentError,
  type OfflineContentService,
  type OfflineContentSource,
} from '@pokeworld/application';
import {
  OFFLINE_CONTENT_META_CACHE_NAME,
  OFFLINE_CONTENT_STAGING_CACHE_PREFIX,
  createIdbSaveService,
  createOfflineContentService,
  offlineContentCacheName,
} from '@pokeworld/adapters/browser';
import {
  TEST_NATURE_IDS,
  testSaveFacts,
  testStarterPool,
  zeroRandom,
} from './support/save-facts';

const BASE = 'https://local.test/content/';

function asset(file: string): AssetEntryRecord {
  return {
    id: 'ui:panel',
    tier: 'T0',
    placeholder: false,
    authorship: 'human',
    source: 'test',
    author: 'test',
    license: 'CC0-1.0',
    url: 'https://example.test/panel',
    modifications: [],
    format: 'png',
    file,
    fallback: [],
  };
}

interface Bundle {
  readonly manifest: ContentManifest;
  readonly source: OfflineContentSource;
  readonly files: Map<string, string>;
  readonly chunkUrl: string | null;
  readonly assetUrl: string;
  readonly fetcher: (url: string) => Promise<Response>;
}

function makeBundle(options: {
  readonly versionChar: string;
  readonly chunkBody: string;
  readonly assetFile?: string;
  readonly assetBody?: string;
  readonly manifestOverride?: string;
}): Bundle {
  const chunkBody = options.chunkBody;
  const chunkHash = `sha256-${sha256Hex(chunkBody)}`;
  const assetFile = options.assetFile ?? 'art/alpha.png';
  const assetBody = options.assetBody ?? 'asset-body';
  const body = {
    formatVersion: 1 as const,
    bootChunks: ['boot'],
    chunks: [
      {
        id: 'boot',
        contentHash: chunkHash,
        byteSize: utf8ByteLength(chunkBody),
        dependencies: [],
      },
    ],
    families: [
      {
        id: 'assets' as const,
        schemaVersion: 1,
        records: { 'ui:panel': 'boot' },
      },
    ],
  };
  const contentVersion = `sha256-${options.versionChar.repeat(64)}`;
  const manifest: ContentManifest = { ...body, contentVersion };
  const manifestText =
    options.manifestOverride ??
    JSON.stringify({ ...body, contentVersion });
  const assets = [asset(assetFile)];
  const files = new Map<string, string>([
    [`${BASE}manifest.json`, manifestText],
    [`${BASE}chunks/${chunkHash.slice('sha256-'.length)}.json`, chunkBody],
    [`${BASE}assets/${assetFile}`, assetBody],
  ]);
  const source: OfflineContentSource = {
    manifest,
    listAssets: async () => assets,
  };
  return {
    manifest,
    source,
    files,
    chunkUrl: `${BASE}chunks/${chunkHash.slice('sha256-'.length)}.json`,
    assetUrl: `${BASE}assets/${assetFile}`,
    fetcher: async (url) => {
      const body = files.get(url);
      return body === undefined
        ? new Response('missing', { status: 404 })
        : new Response(body, { status: 200 });
    },
  };
}

function cacheKey(input: Request | string): string {
  return typeof input === 'string' ? input : input.url;
}

class FakeCache {
  constructor(
    private readonly cacheName: string,
    private readonly storage: FakeCacheStorage,
  ) {}

  readonly entries = new Map<string, Response>();

  async keys(): Promise<readonly Request[]> {
    return [...this.entries.keys()].map((url) => new Request(url));
  }

  async match(input: Request | string): Promise<Response | undefined> {
    const response = this.entries.get(cacheKey(input));
    return response === undefined ? undefined : response.clone();
  }

  async put(input: Request | string, response: Response): Promise<void> {
    const key = cacheKey(input);
    if (this.storage.failPut?.(this.cacheName, key) === true) {
      throw new Error('Cache Storage write failed.');
    }
    this.entries.set(key, response.clone());
  }

  async delete(input: Request | string): Promise<boolean> {
    return this.entries.delete(cacheKey(input));
  }
}

class FakeCacheStorage {
  readonly caches = new Map<string, FakeCache>();
  failPut: ((cacheName: string, url: string) => boolean) | null = null;

  async open(name: string): Promise<FakeCache> {
    let cache = this.caches.get(name);
    if (cache === undefined) {
      cache = new FakeCache(name, this);
      this.caches.set(name, cache);
    }
    return cache;
  }

  async keys(): Promise<readonly string[]> {
    return [...this.caches.keys()];
  }

  async delete(name: string): Promise<boolean> {
    return this.caches.delete(name);
  }

  names(): string[] {
    return [...this.caches.keys()].sort();
  }
}

function createService(
  bundle: Bundle,
  storage: FakeCacheStorage | null,
  fetcher: (url: string) => Promise<Response> = bundle.fetcher,
  serviceWorkerReady: (() => Promise<boolean>) | null = async () => true,
): OfflineContentService {
  return createOfflineContentService({
    source: bundle.source,
    contentBaseUrl: BASE,
    fetcher,
    cacheStorage: storage as unknown as CacheStorage,
    serviceWorkerReady,
  });
}

describe('offline content service', () => {
  it('downloads the complete offline pack and reports truthful progress and status', async () => {
    const bundle = makeBundle({ versionChar: 'a', chunkBody: '{"chunk":1}' });
    const storage = new FakeCacheStorage();
    const service = createService(bundle, storage);

    await expect(service.status()).resolves.toEqual({
      supported: true,
      currentVersion: bundle.manifest.contentVersion,
      cachedVersion: null,
      complete: false,
      appShellReady: true,
      state: 'not-downloaded',
      totalEntries: 3,
      cachedEntries: 0,
      chunkBytes: utf8ByteLength('{"chunk":1}'),
    });

    const progress: Array<{ completed: number; total: number; path: string }> =
      [];
    const done = await service.downloadAll({
      onProgress: (entry) => progress.push(entry),
    });
    expect(progress).toEqual([
      { completed: 1, total: 3, path: 'manifest.json' },
      {
        completed: 2,
        total: 3,
        path: `chunks/${bundle.manifest.chunks[0]!.contentHash.slice('sha256-'.length)}.json`,
      },
      { completed: 3, total: 3, path: 'assets/art/alpha.png' },
    ]);
    expect(done).toMatchObject({
      supported: true,
      currentVersion: bundle.manifest.contentVersion,
      cachedVersion: bundle.manifest.contentVersion,
      complete: true,
      appShellReady: true,
      state: 'current',
      totalEntries: 3,
      cachedEntries: 3,
    });
    expect(storage.names()).toEqual([
      offlineContentCacheName(bundle.manifest.contentVersion),
      OFFLINE_CONTENT_META_CACHE_NAME,
    ]);
    const cache = storage.caches.get(
      offlineContentCacheName(bundle.manifest.contentVersion),
    )!;
    expect([...cache.entries.keys()].sort()).toEqual([
      `${BASE}assets/art/alpha.png`,
      bundle.chunkUrl!,
      `${BASE}manifest.json`,
    ]);
    await expect(service.downloadAll()).resolves.toMatchObject({
      state: 'current',
      complete: true,
    });
  });

  it('shows an available update and keeps the old pack if an update download fails', async () => {
    const first = makeBundle({
      versionChar: 'a',
      chunkBody: '{"chunk":"one"}',
      assetFile: 'art/alpha.png',
    });
    const storage = new FakeCacheStorage();
    const service = createService(first, storage);
    await service.downloadAll();

    const second = makeBundle({
      versionChar: 'b',
      chunkBody: '{"chunk":"two"}',
      assetFile: 'art/alpha.png',
    });
    const failingFetch = async (url: string): Promise<Response> => {
      if (url === second.chunkUrl) {
        throw new Error('network down');
      }
      return second.fetcher(url);
    };
    const updater = createService(second, storage, failingFetch);
    await expect(updater.status()).resolves.toMatchObject({
      currentVersion: second.manifest.contentVersion,
      cachedVersion: first.manifest.contentVersion,
      complete: false,
      state: 'update-available',
    });
    await expect(updater.downloadAll()).rejects.toMatchObject({
      name: 'OfflineContentError',
      code: 'fetch-failed',
      path: expect.stringContaining('chunks/'),
    });
    await expect(updater.status()).resolves.toMatchObject({
      cachedVersion: first.manifest.contentVersion,
      state: 'update-available',
    });
    expect(storage.names()).toEqual([
      offlineContentCacheName(first.manifest.contentVersion),
      `${OFFLINE_CONTENT_STAGING_CACHE_PREFIX}${second.manifest.contentVersion}`,
      OFFLINE_CONTENT_META_CACHE_NAME,
    ]);
    const manifestInCache = await storage.caches
      .get(offlineContentCacheName(first.manifest.contentVersion))!
      .match(`${BASE}manifest.json`);
    await expect(manifestInCache!.json()).resolves.toMatchObject({
      contentVersion: first.manifest.contentVersion,
    });

    const refreshed = createService(second, storage);
    const updated = await refreshed.downloadAll();
    expect(updated).toMatchObject({
      currentVersion: second.manifest.contentVersion,
      cachedVersion: second.manifest.contentVersion,
      complete: true,
      state: 'current',
    });
    const cache = storage.caches.get(
      offlineContentCacheName(second.manifest.contentVersion),
    )!;
    expect(cache.entries.has(first.chunkUrl!)).toBe(false);
    expect(cache.entries.has(second.chunkUrl!)).toBe(true);
    expect(storage.names()).toEqual([
      offlineContentCacheName(second.manifest.contentVersion),
      OFFLINE_CONTENT_META_CACHE_NAME,
    ]);
  });

  it('resumes an interrupted download from its verified staged files', async () => {
    const bundle = makeBundle({
      versionChar: 'a',
      chunkBody: '{"chunk":"resume"}',
    });
    const storage = new FakeCacheStorage();
    let failAsset = true;
    const firstFetcher = async (url: string): Promise<Response> => {
      if (failAsset && url.endsWith('/assets/art/alpha.png')) {
        throw new Error('network dropped');
      }
      return bundle.fetcher(url);
    };
    await expect(
      createService(bundle, storage, firstFetcher).downloadAll(),
    ).rejects.toMatchObject({ code: 'fetch-failed' });
    expect(
      storage.names().some((name) =>
        name.startsWith(OFFLINE_CONTENT_STAGING_CACHE_PREFIX),
      ),
    ).toBe(true);

    failAsset = false;
    const fetched: string[] = [];
    const resumed = await createService(bundle, storage, async (url) => {
      fetched.push(url);
      return bundle.fetcher(url);
    }).downloadAll();
    expect(fetched).toEqual([`${BASE}assets/art/alpha.png`]);
    expect(resumed).toMatchObject({
      complete: true,
      cachedEntries: 3,
      state: 'current',
    });
    expect(
      storage.names().some((name) =>
        name.startsWith(OFFLINE_CONTENT_STAGING_CACHE_PREFIX),
      ),
    ).toBe(false);
  });

  it('refuses a changed manifest and a corrupted chunk before replacing the pack', async () => {
    const first = makeBundle({ versionChar: 'a', chunkBody: '{"chunk":"one"}' });
    const storage = new FakeCacheStorage();
    await createService(first, storage).downloadAll();

    const changed = makeBundle({
      versionChar: 'b',
      chunkBody: '{"chunk":"two"}',
    });
    const changedManifest = makeBundle({
      versionChar: 'b',
      chunkBody: '{"chunk":"two"}',
      manifestOverride: first.files.get(`${BASE}manifest.json`)!,
    });
    await expect(
      createService(changed, storage, changedManifest.fetcher).downloadAll(),
    ).rejects.toMatchObject({ code: 'content-changed' });

    const corrupted = makeBundle({
      versionChar: 'b',
      chunkBody: '{"chunk":"two"}',
    });
    const corruptFetch = async (url: string): Promise<Response> => {
      if (url === corrupted.chunkUrl) {
        return new Response('{"chunk":"tampered"}', { status: 200 });
      }
      return corrupted.fetcher(url);
    };
    await expect(
      createService(corrupted, storage, corruptFetch).downloadAll(),
    ).rejects.toMatchObject({ code: 'integrity' });
    await expect(
      createService(corrupted, storage).status(),
    ).resolves.toMatchObject({
      cachedVersion: first.manifest.contentVersion,
      state: 'update-available',
    });
    expect(
      storage.names().includes(
        offlineContentCacheName(corrupted.manifest.contentVersion),
      ),
    ).toBe(false);
    expect(
      storage.names().includes(
        offlineContentCacheName(first.manifest.contentVersion),
      ),
    ).toBe(true);
  });

  it('clears only offline caches and reports unavailable browsers truthfully', async () => {
    const bundle = makeBundle({ versionChar: 'a', chunkBody: '{"chunk":1}' });
    const storage = new FakeCacheStorage();
    const service = createService(bundle, storage);
    await service.downloadAll();
    await expect(service.clear()).resolves.toMatchObject({
      supported: true,
      cachedVersion: null,
      complete: false,
      state: 'not-downloaded',
      cachedEntries: 0,
    });
    expect(storage.names()).toEqual([]);

    const unavailable = createService(bundle, null);
    await expect(unavailable.status()).resolves.toMatchObject({
      supported: false,
      state: 'not-downloaded',
    });
    await expect(unavailable.downloadAll()).rejects.toBeInstanceOf(
      OfflineContentError,
    );
    await expect(unavailable.downloadAll()).rejects.toMatchObject({
      code: 'unavailable',
    });
    await expect(
      createService(bundle, storage, bundle.fetcher, null).status(),
    ).resolves.toMatchObject({
      supported: false,
      appShellReady: false,
      state: 'not-downloaded',
    });
  });

  it('reports whether the active service worker has the app shell ready', async () => {
    const bundle = makeBundle({ versionChar: 'a', chunkBody: '{"chunk":1}' });
    const storage = new FakeCacheStorage();
    await expect(
      createService(bundle, storage, bundle.fetcher, async () => false).status(),
    ).resolves.toMatchObject({
      supported: true,
      appShellReady: false,
      state: 'not-downloaded',
    });
    await createService(bundle, storage).downloadAll();
    await expect(
      createService(bundle, storage, bundle.fetcher, async () => true).status(),
    ).resolves.toMatchObject({
      supported: true,
      appShellReady: true,
      state: 'current',
    });
  });

  it('keeps the previous pack active when writing the versioned cache fails', async () => {
    const first = makeBundle({ versionChar: 'a', chunkBody: '{"chunk":"one"}' });
    const storage = new FakeCacheStorage();
    await createService(first, storage).downloadAll();

    const second = makeBundle({ versionChar: 'b', chunkBody: '{"chunk":"two"}' });
    storage.failPut = (cacheName, url) =>
      cacheName === offlineContentCacheName(second.manifest.contentVersion) &&
      url.endsWith('/assets/art/alpha.png');
    const updater = createService(second, storage);
    await expect(updater.downloadAll()).rejects.toMatchObject({
      code: 'cache-failed',
    });
    storage.failPut = null;
    await expect(updater.status()).resolves.toMatchObject({
      cachedVersion: first.manifest.contentVersion,
      complete: false,
      state: 'update-available',
    });
    expect(storage.names()).toEqual([
      offlineContentCacheName(first.manifest.contentVersion),
      `${OFFLINE_CONTENT_STAGING_CACHE_PREFIX}${second.manifest.contentVersion}`,
      OFFLINE_CONTENT_META_CACHE_NAME,
    ]);
    const oldCache = storage.caches.get(
      offlineContentCacheName(first.manifest.contentVersion),
    )!;
    expect(
      oldCache.entries.has(`${BASE}manifest.json`),
    ).toBe(true);
    const manifestInCache = await oldCache.match(`${BASE}manifest.json`);
    await expect(manifestInCache!.json()).resolves.toMatchObject({
      contentVersion: first.manifest.contentVersion,
    });
  });

  it('updates and clears the offline pack without touching IndexedDB saves', async () => {
    const facts = testSaveFacts();
    const saves = createIdbSaveService({
      dbName: `pokeworld-offline-save-${Date.now()}-${Math.random()}`,
      validate: (snapshot) => validateSaveSnapshot(snapshot, facts),
    });
    const first = makeBundle({ versionChar: 'a', chunkBody: '{"chunk":1}' });
    const saved = createStarterPendingSnapshot({
      facts,
      contentVersion: first.manifest.contentVersion,
      playerName: 'Player',
      starterRoll: rollStarterCandidates(
        testStarterPool(),
        TEST_NATURE_IDS,
        zeroRandom(),
      ),
      savedAt: '2026-01-01T00:00:00.000Z',
    });
    await expect(saves.writeSnapshot('slot-1', saved)).resolves.toMatchObject({
      ok: true,
    });

    const storage = new FakeCacheStorage();
    const offline = createService(first, storage);
    await offline.downloadAll();
    const second = makeBundle({ versionChar: 'b', chunkBody: '{"chunk":2}' });
    await createService(second, storage).downloadAll();
    await testSlotUnchanged(saves, saved);
    await offline.clear();
    await testSlotUnchanged(saves, saved);
  });
});

async function testSlotUnchanged(
  saves: ReturnType<typeof createIdbSaveService>,
  expected: Awaited<ReturnType<typeof createStarterPendingSnapshot>>,
): Promise<void> {
  const read = await saves.readSlot('slot-1');
  expect(read.outcome).toBe('loaded');
  expect(read.snapshot).toEqual(expected);
}
