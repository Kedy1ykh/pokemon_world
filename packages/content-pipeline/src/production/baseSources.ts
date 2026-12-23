import { validationIssue, type ValidationIssue } from '@pokeworld/core';
import { compareRecordIds } from './json';
import { isSafeUpstreamPath, sourceById, type UpstreamLock } from './upstream';

/** Files the M0-02 base-table import needs pinned in the lock. */
export const BASE_TABLE_REQUIRED_FILES: Readonly<Record<string, readonly string[]>> = {
  pokeapi: ['data/v2/csv/types.csv', 'data/v2/csv/type_efficacy.csv'],
  showdown: ['data/typechart.ts', 'data/natures.ts'],
};

export function validateUpstreamLock(lock: UpstreamLock): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const seenSources = new Set<string>();
  lock.sources.forEach((source, index) => {
    if (seenSources.has(source.id)) {
      issues.push(
        validationIssue(
          'PROVENANCE-LOCK-DUPLICATE',
          `upstream.lock.json.sources[${index}].id`,
          `Duplicate upstream source id "${source.id}".`,
          'one source entry per id',
          source.id,
        ),
      );
    }
    seenSources.add(source.id);
    for (const relativePath of Object.keys(source.files).sort(compareRecordIds)) {
      if (!isSafeUpstreamPath(relativePath)) {
        issues.push(
          validationIssue(
            'PROVENANCE-LOCK-PATH',
            `upstream.lock.json.sources.${source.id}.files.${relativePath}`,
            `Pinned source path "${relativePath}" is not a safe relative path.`,
            'a relative path without ".." segments',
            relativePath,
          ),
        );
      }
    }
  });
  for (const sourceId of Object.keys(BASE_TABLE_REQUIRED_FILES).sort(compareRecordIds)) {
    const source = sourceById(lock, sourceId);
    if (!source) {
      issues.push(
        validationIssue(
          'PROVENANCE-SOURCE-MISSING',
          `upstream.lock.json.sources.${sourceId}`,
          `The upstream lock does not pin the required source "${sourceId}".`,
          sourceId,
          undefined,
        ),
      );
      continue;
    }
    for (const relativePath of BASE_TABLE_REQUIRED_FILES[sourceId] ?? []) {
      if (source.files[relativePath] === undefined) {
        issues.push(
          validationIssue(
            'PROVENANCE-SOURCE-MISSING',
            `upstream.lock.json.sources.${sourceId}.files.${relativePath}`,
            `The upstream lock does not pin required source file "${sourceId}/${relativePath}".`,
            relativePath,
            undefined,
          ),
        );
      }
    }
  }
  return issues;
}
