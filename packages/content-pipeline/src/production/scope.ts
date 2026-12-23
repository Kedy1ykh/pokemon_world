import { validationIssue, type ValidationIssue } from '@pokeworld/core';
import { compareRecordIds } from './json';

export interface ScopeAllowlistCheck {
  /** Singular family noun used in messages, for example "move". */
  label: string;
  /** Design file path, for example "design/moves.json". */
  designFile: string;
  /** Human name of the design collection, for example "design allowlist". */
  designDescription: string;
  /** Canonical file path, for example "canonical/moves.json". */
  canonicalFile: string;
  canonicalRecords: Readonly<Record<string, unknown>>;
  allowedIds: readonly string[];
  canonicalIds?: readonly string[];
  canonicalLocation?: (id: string) => string;
  missingLocation?: (id: string) => string;
  allowlistVerb?: string;
  missingExpected?: string;
  missingActual?: (id: string) => unknown;
  outsideExpected?: string;
}

/**
 * One family-agnostic scope check: duplicate allowlist ids, allowlisted records
 * missing from canonical data, and canonical records outside the allowlist.
 * Callers supply only the family nouns and record locations, so the stable
 * SCOPE-* codes and locations stay identical across families.
 */
export function validateScopeAllowlist(
  check: ScopeAllowlistCheck,
  issues: ValidationIssue[],
): void {
  const {
    label,
    designFile,
    designDescription,
    canonicalFile,
    canonicalRecords,
    allowedIds,
  } = check;
  const canonicalIds =
    check.canonicalIds ?? Object.keys(canonicalRecords).sort(compareRecordIds);
  const canonicalLocation =
    check.canonicalLocation ??
    ((id: string) => `${canonicalFile}.records.${id}`);
  const missingLocation =
    check.missingLocation ?? ((id: string) => `${canonicalFile}.records.${id}`);
  const allowlistVerb = check.allowlistVerb ?? 'Allowed';
  const missingExpected = check.missingExpected ?? `a canonical ${label} record`;
  const outsideExpected = check.outsideExpected ?? `an allowed ${label} id`;

  const allowlist = new Set<string>();
  allowedIds.forEach((id, index) => {
    if (allowlist.has(id)) {
      issues.push(
        validationIssue(
          'SCOPE-ALLOWLIST-DUPLICATE',
          `${designFile}.records[${index}].id`,
          `Duplicate ${label} "${id}" in the ${designDescription}.`,
          `unique ${label} id`,
          id,
        ),
      );
    }
    allowlist.add(id);
  });
  for (const id of allowedIds) {
    if (canonicalRecords[id] === undefined) {
      issues.push(
        validationIssue(
          'SCOPE-CANONICAL-MISSING',
          missingLocation(id),
          `${allowlistVerb} ${label} "${id}" is missing from canonical data.`,
          missingExpected,
          check.missingActual ? check.missingActual(id) : undefined,
        ),
      );
    }
  }
  for (const id of canonicalIds) {
    if (!allowlist.has(id)) {
      issues.push(
        validationIssue(
          'SCOPE-CANONICAL-OUTSIDE-ALLOWLIST',
          canonicalLocation(id),
          `Canonical ${label} "${id}" is outside the ${designDescription}.`,
          outsideExpected,
          id,
        ),
      );
    }
  }
}

export interface CollectAllowlistOptions<T extends { id: string }> {
  label: string;
  designFile: string;
  designDescription?: string;
  entries: readonly T[];
  outOfScope?: readonly { id: string }[];
  issues: ValidationIssue[];
  /**
   * Optional per-entry validation. Return false to leave an entry out of the
   * returned id list (for example when its id is structurally invalid).
   */
  onEntry?: (entry: T, index: number) => boolean | void;
}

/**
 * Importer-side allowlist collection: rejects duplicate ids, optionally checks
 * out-of-scope overlap, and returns the unique admitted ids in source order.
 */
export function collectAllowlistIds<T extends { id: string }>(
  options: CollectAllowlistOptions<T>,
): string[] {
  const {
    label,
    designFile,
    designDescription = 'design allowlist',
    entries,
    outOfScope,
    issues,
  } = options;
  const ids: string[] = [];
  const seen = new Set<string>();
  entries.forEach((entry, index) => {
    if (seen.has(entry.id)) {
      issues.push(
        validationIssue(
          'SCOPE-ALLOWLIST-DUPLICATE',
          `${designFile}.records[${index}].id`,
          `Duplicate ${label} "${entry.id}" in the ${designDescription}.`,
          `unique ${label} id`,
          entry.id,
        ),
      );
      return;
    }
    seen.add(entry.id);
    if (options.onEntry?.(entry, index) === false) return;
    ids.push(entry.id);
  });
  const capitalised = `${label[0]!.toUpperCase()}${label.slice(1)}`;
  outOfScope?.forEach((entry, index) => {
    if (seen.has(entry.id)) {
      issues.push(
        validationIssue(
          'SCOPE-ALLOWLIST-OVERLAP',
          `${designFile}.outOfScope[${index}].id`,
          `${capitalised} "${entry.id}" is both in scope and out of scope.`,
          `out-of-scope ${label}`,
          entry.id,
        ),
      );
    }
  });
  return ids;
}
