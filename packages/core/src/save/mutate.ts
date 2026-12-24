import { computeSaveChecksum } from './checksum';
import {
  saveSnapshotBodyV1Schema,
  type SaveSnapshotV1,
} from './snapshot';

/**
 * Apply a partial change to a save snapshot through the canonical schema so
 * every section stays validated and the checksum always matches the body.
 * Domain modules (effects, healing, shops, fog) share this one helper.
 */
export function replaceSaveBody(
  snapshot: SaveSnapshotV1,
  changes: Partial<Omit<SaveSnapshotV1, 'checksum'>>,
): SaveSnapshotV1 {
  const { checksum: _checksum, ...body } = snapshot;
  const parsed = saveSnapshotBodyV1Schema.parse({ ...body, ...changes });
  return { ...parsed, checksum: computeSaveChecksum(parsed) };
}

/** Add a value to an ordered list only when it is not already present. */
export function addUniqueValue<T>(values: readonly T[], value: T): T[] {
  return values.includes(value) ? [...values] : [...values, value];
}
