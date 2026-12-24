import { z } from 'zod';
import { canonicalJson } from '../canonical-json';
import { sha256Hex } from '../hash';

export const SAVE_CHECKSUM_PREFIX = 'sha256-' as const;
export const saveChecksumSchema = z
  .string()
  .regex(/^sha256-[0-9a-f]{64}$/, 'expected a sha256 checksum');

export type SaveChecksum = z.infer<typeof saveChecksumSchema>;

/**
 * The checksum covers the canonical JSON of the snapshot body excluding the
 * checksum field itself. Key order in the stored object never affects it.
 */
export function computeSaveChecksum(snapshotBody: unknown): SaveChecksum {
  return `${SAVE_CHECKSUM_PREFIX}${sha256Hex(canonicalJson(snapshotBody))}`;
}

export function stripSaveChecksum(
  snapshot: Readonly<Record<string, unknown>>,
): Record<string, unknown> {
  const { checksum: _checksum, ...body } = snapshot;
  return body;
}

export function verifySaveChecksum(
  snapshot: Readonly<Record<string, unknown>> & { readonly checksum: string },
): boolean {
  return snapshot.checksum === computeSaveChecksum(stripSaveChecksum(snapshot));
}
