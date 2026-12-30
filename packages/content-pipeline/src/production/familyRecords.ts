export interface FamilyRecords {
  schemaVersion: number;
  records: Record<string, Record<string, unknown>>;
}

export type RawRecord = Record<string, unknown>;

/** The records of one family, or an empty map when the family is absent. */
export function recordsOf(
  families: ReadonlyMap<string, FamilyRecords>,
  familyId: string,
): Record<string, RawRecord> {
  return families.get(familyId)?.records ?? {};
}

/** Narrow an unknown JSON value to a plain object. */
export function asRecord(value: unknown): RawRecord | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as RawRecord)
    : null;
}
