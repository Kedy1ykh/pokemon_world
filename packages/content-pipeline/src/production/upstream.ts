import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { sha256Hex, validationIssue, type ValidationIssue } from '@pokeworld/core';
import { compareRecordIds } from './json';

export const UPSTREAM_LOCK_FILE = 'upstream.lock.json';
export const UPSTREAM_CACHE_DIR = '.cache/upstream';

export const upstreamFileHashSchema = z.string().regex(/^sha256-[0-9a-f]{64}$/);
export const upstreamDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const upstreamSourceSchema = z.object({
  id: z.string().regex(/^[a-z][a-z0-9-]*$/),
  repository: z.string().regex(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/),
  commit: z.string().regex(/^[0-9a-f]{40}$/),
  files: z.record(z.string().min(1), upstreamFileHashSchema),
});

export const upstreamLockSchema = z.object({
  schemaVersion: z.literal(1),
  snapshotDate: upstreamDateSchema,
  sources: z.array(upstreamSourceSchema).min(1),
});

export type UpstreamSource = z.infer<typeof upstreamSourceSchema>;
export type UpstreamLock = z.infer<typeof upstreamLockSchema>;

export function isSafeUpstreamPath(relativePath: string): boolean {
  if (relativePath.length === 0 || path.isAbsolute(relativePath)) return false;
  const segments = relativePath.split(/[\\/]/);
  return segments.every((segment) => segment.length > 0 && segment !== '..' && segment !== '.');
}

export function sourceById(lock: UpstreamLock, sourceId: string): UpstreamSource | undefined {
  return lock.sources.find((source) => source.id === sourceId);
}

export interface CacheCheckResult {
  ok: boolean;
  issues: ValidationIssue[];
}

/** Verify the raw snapshot cache against the lock. Offline, no writes. */
export async function verifyCacheAgainstLock(
  lock: UpstreamLock,
  cacheDirInput: string,
): Promise<CacheCheckResult> {
  const cacheDir = path.resolve(cacheDirInput);
  const issues: ValidationIssue[] = [];
  for (const source of [...lock.sources].sort((left, right) =>
    compareRecordIds(left.id, right.id),
  )) {
    for (const [relativePath, expectedHash] of Object.entries(source.files).sort(
      ([left], [right]) => compareRecordIds(left, right),
    )) {
      if (!isSafeUpstreamPath(relativePath)) {
        issues.push(
          validationIssue(
            'PROVENANCE-LOCK-PATH',
            `lock.sources.${source.id}.files.${relativePath}`,
            `Pinned source path "${relativePath}" is not a safe relative path.`,
            'a relative path without ".." segments',
            relativePath,
          ),
        );
        continue;
      }
      const filePath = path.resolve(cacheDir, source.id, relativePath);
      const location = `cache.${source.id}.${relativePath}`;
      let text: string;
      try {
        text = await readFile(filePath, 'utf8');
      } catch {
        issues.push(
          validationIssue(
            'PROVENANCE-CACHE-MISSING',
            location,
            `Pinned source file "${source.id}/${relativePath}" is missing from the snapshot cache.`,
          ),
        );
        continue;
      }
      const actualHash = `sha256-${sha256Hex(text)}`;
      if (actualHash !== expectedHash) {
        issues.push(
          validationIssue(
            'PROVENANCE-HASH-MISMATCH',
            location,
            `Pinned source file "${source.id}/${relativePath}" does not match the lock hash.`,
            expectedHash,
            actualHash,
          ),
        );
      }
    }
  }
  return { ok: issues.length === 0, issues };
}

export function upstreamFetchUrl(source: UpstreamSource, relativePath: string): string {
  return `https://raw.githubusercontent.com/${source.repository}/${source.commit}/${relativePath}`;
}

export interface FetchResult {
  ok: boolean;
  files: number;
  issues: ValidationIssue[];
}

/** The only network operation in the repository. */
export async function fetchUpstream(
  lock: UpstreamLock,
  cacheDirInput: string,
): Promise<FetchResult> {
  const cacheDir = path.resolve(cacheDirInput);
  const issues: ValidationIssue[] = [];
  let files = 0;
  for (const source of [...lock.sources].sort((left, right) =>
    compareRecordIds(left.id, right.id),
  )) {
    for (const [relativePath, expectedHash] of Object.entries(source.files).sort(
      ([left], [right]) => compareRecordIds(left, right),
    )) {
      if (!isSafeUpstreamPath(relativePath)) {
        issues.push(
          validationIssue(
            'PROVENANCE-LOCK-PATH',
            `lock.sources.${source.id}.files.${relativePath}`,
            `Pinned source path "${relativePath}" is not a safe relative path.`,
            'a relative path without ".." segments',
            relativePath,
          ),
        );
        continue;
      }
      const url = upstreamFetchUrl(source, relativePath);
      const location = `cache.${source.id}.${relativePath}`;
      let text: string;
      try {
        const response = await fetch(url);
        if (!response.ok) {
          issues.push(
            validationIssue(
              'PROVENANCE-FETCH-STATUS',
              location,
              `Fetching ${url} returned HTTP ${response.status}.`,
            ),
          );
          continue;
        }
        text = await response.text();
      } catch (error) {
        issues.push(
          validationIssue(
            'PROVENANCE-FETCH-FAILED',
            location,
            `Fetching ${url} failed: ${error instanceof Error ? error.message : String(error)}`,
          ),
        );
        continue;
      }
      const actualHash = `sha256-${sha256Hex(text)}`;
      if (actualHash !== expectedHash) {
        issues.push(
          validationIssue(
            'PROVENANCE-FETCH-HASH-MISMATCH',
            location,
            `Fetched file "${source.id}/${relativePath}" does not match the lock hash.`,
            expectedHash,
            actualHash,
          ),
        );
        continue;
      }
      const filePath = path.resolve(cacheDir, source.id, relativePath);
      await mkdir(path.dirname(filePath), { recursive: true });
      await writeFile(filePath, text, 'utf8');
      files += 1;
    }
  }
  return { ok: issues.length === 0, files, issues };
}
