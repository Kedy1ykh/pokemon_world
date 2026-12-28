import type {
  AssetEntryRecord,
  ContentManifest,
  OfflineContentState,
} from '@pokeworld/core';
import type { ContentSession } from './index';

/** One file moving from the manifest plan into the offline pack. */
export interface OfflineDownloadProgress {
  readonly completed: number;
  readonly total: number;
  /** The content-relative path that just finished. */
  readonly path: string;
}

/** Structural cancellation fact; the headless layer does not name DOM types. */
export interface OfflineAbortSignal {
  readonly aborted: boolean;
}

export interface OfflineDownloadOptions {
  readonly onProgress?: (progress: OfflineDownloadProgress) => void;
  readonly signal?: OfflineAbortSignal;
}

export interface OfflineContentStatus {
  /** False when this browser cannot store the offline pack (no Cache API). */
  readonly supported: boolean;
  readonly currentVersion: string;
  /** The version of the last complete offline pack, if any. */
  readonly cachedVersion: string | null;
  readonly complete: boolean;
  readonly state: OfflineContentState;
  readonly totalEntries: number;
  readonly cachedEntries: number;
  readonly chunkBytes: number;
}

/**
 * The offline-pack port. Download All Content fills the cache the service
 * worker reads; neither operation reaches IndexedDB, so updating or clearing
 * the offline pack can never touch a save slot.
 */
export interface OfflineContentService {
  status(): Promise<OfflineContentStatus>;
  downloadAll(options?: OfflineDownloadOptions): Promise<OfflineContentStatus>;
  clear(): Promise<OfflineContentStatus>;
}

/** The content facts the offline pack plan is derived from. */
export interface OfflineContentSource {
  readonly contentVersion: string;
  readonly manifest: ContentManifest;
  listAssets(): Promise<readonly AssetEntryRecord[]>;
}

export type OfflineContentErrorCode =
  | 'unavailable'
  | 'content-changed'
  | 'fetch-failed'
  | 'integrity'
  | 'aborted';

export class OfflineContentError extends Error {
  readonly code: OfflineContentErrorCode;
  readonly path: string | null;

  constructor(
    code: OfflineContentErrorCode,
    message: string,
    path: string | null = null,
  ) {
    super(message);
    this.name = 'OfflineContentError';
    this.code = code;
    this.path = path;
  }
}

/** A ContentSession is the natural offline-pack source in the browser shell. */
export type OfflineContentSession = ContentSession & OfflineContentSource;
