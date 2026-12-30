import { z } from 'zod';
import { canonicalJson } from '../canonical-json';
import { sha256Hex } from '../hash';
import { validationIssue, type ValidationIssue } from '../content/report';
import { saveChecksumSchema } from './checksum';
import { migrateSaveSnapshot, type SaveMigrationFailureCode } from './migrations';
import { SAVE_SLOT_IDS, saveSlotIdSchema, type SaveSlotId } from './slots';
import type { SaveSnapshot } from './snapshot';

export const SAVE_EXPORT_FORMAT = 'pokeworld-save' as const;
export const SAVE_EXPORT_FORMAT_VERSION = 1 as const;
export const SAVE_RAW_EXPORT_FORMAT = 'pokeworld-save-raw' as const;

function payloadChecksum(snapshot: unknown): string {
  return `sha256-${sha256Hex(canonicalJson(snapshot))}`;
}

/**
 * One JSON file per slot: a format marker, schema/content versions, the
 * export time, a checksum over the snapshot payload, and the snapshot itself.
 */
export const saveExportEnvelopeSchema = z.strictObject({
  format: z.literal(SAVE_EXPORT_FORMAT),
  formatVersion: z.literal(SAVE_EXPORT_FORMAT_VERSION),
  schemaVersion: z.number().int().positive(),
  contentVersion: z.string().min(1),
  exportedAt: z.iso.datetime(),
  checksum: saveChecksumSchema,
  snapshot: z.unknown(),
});
export type SaveExportEnvelope = z.infer<typeof saveExportEnvelopeSchema>;

export function createSaveExportEnvelope(
  snapshot: SaveSnapshot,
  exportedAt: string,
): SaveExportEnvelope {
  return {
    format: SAVE_EXPORT_FORMAT,
    formatVersion: SAVE_EXPORT_FORMAT_VERSION,
    schemaVersion: snapshot.schemaVersion,
    contentVersion: snapshot.contentVersion,
    exportedAt,
    checksum: payloadChecksum(snapshot),
    snapshot,
  };
}

export type SaveExportParseFailureCode =
  | 'SAVE-EXPORT-SCHEMA'
  | 'SAVE-EXPORT-CHECKSUM'
  | 'SAVE-EXPORT-MISMATCH'
  | SaveMigrationFailureCode;

export type SaveExportParseResult =
  | {
      readonly ok: true;
      readonly snapshot: SaveSnapshot;
      readonly migratedFrom: number | null;
      readonly originalSchemaVersion: number;
    }
  | {
      readonly ok: false;
      readonly code: SaveExportParseFailureCode;
      readonly message: string;
      readonly issues?: readonly ValidationIssue[];
    };

/**
 * Validate the envelope and checksum, then run the migration chain. Content
 * invariants are validated separately against the current content facts
 * before the snapshot may be written as a new slot.
 */
export function parseSaveExport(input: unknown): SaveExportParseResult {
  const parsed = saveExportEnvelopeSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      code: 'SAVE-EXPORT-SCHEMA',
      message: 'The file is not a PokéWorld save export.',
      issues: parsed.error.issues.map((issue) =>
        validationIssue(
          'SAVE-EXPORT-SCHEMA',
          ['export', ...issue.path.map(String)].join('.'),
          issue.message,
        ),
      ),
    };
  }
  const envelope = parsed.data;
  if (envelope.checksum !== payloadChecksum(envelope.snapshot)) {
    return {
      ok: false,
      code: 'SAVE-EXPORT-CHECKSUM',
      message: 'The export checksum does not match the snapshot payload.',
    };
  }
  if (
    envelope.snapshot === null ||
    typeof envelope.snapshot !== 'object' ||
    Array.isArray(envelope.snapshot)
  ) {
    return {
      ok: false,
      code: 'SAVE-EXPORT-MISMATCH',
      message: 'The export payload is not a save snapshot.',
    };
  }
  const payload = envelope.snapshot as Record<string, unknown>;
  const payloadVersion = payload['schemaVersion'];
  if (
    payloadVersion !== envelope.schemaVersion ||
    payload['contentVersion'] !== envelope.contentVersion
  ) {
    return {
      ok: false,
      code: 'SAVE-EXPORT-MISMATCH',
      message:
        'The export envelope does not agree with the snapshot schema or content version.',
    };
  }
  const migrated = migrateSaveSnapshot(payload);
  if (!migrated.ok) {
    return {
      ok: false,
      code: migrated.code,
      message: migrated.message,
      ...(migrated.issues === undefined ? {} : { issues: migrated.issues }),
    };
  }
  return {
    ok: true,
    snapshot: migrated.snapshot,
    migratedFrom: migrated.migratedFrom,
    originalSchemaVersion: envelope.schemaVersion,
  };
}

/**
 * Recovery escape hatch: the stored snapshots exactly as they are, including
 * invalid ones, so the player can preserve bad data before starting over.
 */
export const saveRawExportSchema = z.strictObject({
  format: z.literal(SAVE_RAW_EXPORT_FORMAT),
  formatVersion: z.literal(1),
  slotId: saveSlotIdSchema,
  exportedAt: z.iso.datetime(),
  activeSnapshotId: z.string().nullable(),
  snapshots: z.record(z.string(), z.unknown()),
});
export type SaveRawExport = z.infer<typeof saveRawExportSchema>;

export interface CreateSaveRawExport {
  readonly slotId: SaveSlotId;
  readonly exportedAt: string;
  readonly activeSnapshotId: string | null;
  readonly snapshots: Readonly<Record<string, unknown>>;
}

export function createSaveRawExport(input: CreateSaveRawExport): SaveRawExport {
  return {
    format: SAVE_RAW_EXPORT_FORMAT,
    formatVersion: 1,
    slotId: input.slotId,
    exportedAt: input.exportedAt,
    activeSnapshotId: input.activeSnapshotId,
    snapshots: { ...input.snapshots },
  };
}

export function isSaveSlotIdValue(value: unknown): value is SaveSlotId {
  return (
    typeof value === 'string' &&
    (SAVE_SLOT_IDS as readonly string[]).includes(value)
  );
}

/** A deterministic human-readable JSON file body. */
export function serializeSaveFile(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

/** The deterministic download filename for one slot's export file. */
export function saveExportFilename(slotId: SaveSlotId, raw: boolean): string {
  return raw
    ? `pokeworld-save-${slotId}-raw.json`
    : `pokeworld-save-${slotId}.json`;
}
