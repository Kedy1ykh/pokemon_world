import { assetEntrySchema, type AssetEntryRecord } from '../assets/manifest';
import { compareStrings } from '../content/report';
import {
  contentHashDigest,
  contentManifestSchema,
  type ContentManifest,
} from '../content/manifest';

/** The Cache Storage bucket shared by the service worker and Download All. */
export const OFFLINE_CONTENT_CACHE_NAME = 'pokeworld-content';
/** Small metadata record that names the cached Offline pack's content version. */
export const OFFLINE_CONTENT_META_CACHE_NAME = 'pokeworld-offline-meta';
/** A Download All attempt stages here until every file is fetched. */
export const OFFLINE_CONTENT_STAGING_CACHE_PREFIX = 'pokeworld-content-staging-';

export type OfflineContentEntryKind = 'manifest' | 'chunk' | 'asset';

export interface OfflineContentPlanEntry {
  /** Path relative to the content base URL. */
  readonly path: string;
  readonly kind: OfflineContentEntryKind;
  /** Chunks carry the manifest's content hash for integrity verification. */
  readonly contentHash: string | null;
  readonly byteSize: number | null;
}

export interface OfflineContentPlan {
  readonly contentVersion: string;
  readonly entries: readonly OfflineContentPlanEntry[];
  /** Sum of the unique chunk payload sizes; assets have no declared size. */
  readonly chunkBytes: number;
}

export type OfflineContentState =
  | 'not-downloaded'
  | 'incomplete'
  | 'current'
  | 'update-available';

export interface OfflineContentVersionInput {
  readonly currentVersion: string;
  readonly cachedVersion: string | null;
  readonly complete: boolean;
}

/**
 * The complete Offline pack for the current content scope: the manifest,
 * every content-addressed chunk, and every local asset file. The same index
 * serves Download All Content and the service worker's caching; nothing is
 * discovered by scanning a directory.
 */
export function buildOfflineContentPlan(
  manifestInput: ContentManifest,
  assetInput: readonly AssetEntryRecord[],
): OfflineContentPlan {
  const manifest = contentManifestSchema.parse(manifestInput);
  const assets = assetInput.map((asset) => assetEntrySchema.parse(asset));

  const chunks = new Map<string, OfflineContentPlanEntry>();
  for (const chunk of manifest.chunks) {
    const path = `chunks/${contentHashDigest(chunk.contentHash)}.json`;
    if (!chunks.has(path)) {
      chunks.set(path, {
        path,
        kind: 'chunk',
        contentHash: chunk.contentHash,
        byteSize: chunk.byteSize,
      });
    }
  }
  const assetFiles = new Map<string, OfflineContentPlanEntry>();
  for (const asset of assets) {
    const path = `assets/${asset.file}`;
    if (!assetFiles.has(path)) {
      assetFiles.set(path, {
        path,
        kind: 'asset',
        contentHash: null,
        byteSize: null,
      });
    }
  }

  const entries: OfflineContentPlanEntry[] = [
    {
      path: 'manifest.json',
      kind: 'manifest',
      contentHash: null,
      byteSize: null,
    },
    ...[...chunks.values()].sort((left, right) =>
      compareStrings(left.path, right.path),
    ),
    ...[...assetFiles.values()].sort((left, right) =>
      compareStrings(left.path, right.path),
    ),
  ];
  const chunkBytes = [...chunks.values()].reduce(
    (total, entry) => total + (entry.byteSize ?? 0),
    0,
  );
  return { contentVersion: manifest.contentVersion, entries, chunkBytes };
}

/**
 * Classify the cached Offline pack against the content the running app
 * expects. A newer build's content is an available update, never an excuse to
 * discard saves; the offline cache is replaced only after a complete download.
 */
export function offlineContentState(
  input: OfflineContentVersionInput,
): OfflineContentState {
  if (input.cachedVersion === null) return 'not-downloaded';
  if (input.cachedVersion !== input.currentVersion) return 'update-available';
  return input.complete ? 'current' : 'incomplete';
}
