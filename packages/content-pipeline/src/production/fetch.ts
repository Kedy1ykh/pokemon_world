import path from 'node:path';
import type { ValidationIssue } from '@pokeworld/core';
import { validateUpstreamLock } from './baseSources';
import { loadJsonFile } from './json';
import type { FetchReport } from './report';
import { UPSTREAM_LOCK_FILE, fetchUpstream, upstreamLockSchema } from './upstream';

export async function runProductionFetch(
  contentDirInput: string,
  cacheDirInput: string,
): Promise<FetchReport> {
  const contentDir = path.resolve(contentDirInput);
  const issues: ValidationIssue[] = [];
  const lock = loadJsonFile({
    filePath: path.join(contentDir, UPSTREAM_LOCK_FILE),
    location: UPSTREAM_LOCK_FILE,
    schema: upstreamLockSchema,
    schemaCode: 'PROVENANCE-LOCK-SCHEMA',
    issues,
  });
  if (!lock) return { ok: false, scope: 'upstream-fetch', files: 0, issues };
  issues.push(...validateUpstreamLock(lock));
  if (issues.length > 0) {
    return { ok: false, scope: 'upstream-fetch', files: 0, issues };
  }
  const fetched = await fetchUpstream(lock, cacheDirInput);
  return {
    ok: fetched.issues.length === 0,
    scope: 'upstream-fetch',
    files: fetched.files,
    issues: fetched.issues,
  };
}
