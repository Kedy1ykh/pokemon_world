import type { RejectionRecord } from './schemas';

/**
 * Shared rejection-report helpers. The importer and the validator compute the
 * same counts and deterministic ordering, so they live in one module.
 */
export function rejectionCounts(records: readonly RejectionRecord[]) {
  const count = (key: string, target: Record<string, number>): void => {
    target[key] = (target[key] ?? 0) + 1;
  };
  const byFamily: Record<string, number> = {};
  const bySource: Record<string, number> = {};
  const byReason: Record<string, number> = {};
  for (const record of records) {
    count(record.family, byFamily);
    count(record.source, bySource);
    count(record.reason, byReason);
  }
  return { total: records.length, byFamily, bySource, byReason };
}

export function compareRejections(
  left: RejectionRecord,
  right: RejectionRecord,
): number {
  for (const [leftValue, rightValue] of [
    [left.family, right.family],
    [left.id, right.id],
    [left.source, right.source],
    [left.reason, right.reason],
  ] as const) {
    if (leftValue < rightValue) return -1;
    if (leftValue > rightValue) return 1;
  }
  return 0;
}
