import {
  saveExportFilename,
  serializeSaveFile,
  type SaveSlotId,
  type SaveSnapshot,
} from '@pokeworld/core';
import type {
  SaveImportInspectionFailure,
  SaveService,
  SaveWriteResult,
} from '../ports';

/**
 * One serialized save file produced by the S11 cross-browser hook. The
 * browser acceptance pilot writes this text to an artifact and hands it to
 * the other gating browser, exactly like the user-facing export/import flow.
 */
export interface AcceptanceSaveExportFile {
  readonly filename: string;
  readonly text: string;
  readonly raw: boolean;
}

export interface AcceptanceSaveImportFailure
  extends SaveImportInspectionFailure {
  readonly write?: SaveWriteResult;
}

export type AcceptanceSaveImportResult =
  | {
      readonly ok: true;
      readonly slotId: SaveSlotId;
      readonly snapshot: SaveSnapshot;
      readonly migratedFrom: number | null;
      readonly originalSchemaVersion: number;
      readonly write: SaveWriteResult;
    }
  | AcceptanceSaveImportFailure;

/**
 * Serialize one slot's production export through the save service. A slot
 * with no valid active snapshot falls back to its raw recovery data, matching
 * the controller's user-facing export path. `raw` forces the recovery form
 * the S16 recovery UI offers.
 */
export async function exportSaveFile(
  save: SaveService,
  slotId: SaveSlotId,
  options: { readonly raw?: boolean } = {},
): Promise<AcceptanceSaveExportFile | null> {
  if (options.raw === true) {
    const rawExport = await save.exportRawSlot(slotId);
    if (rawExport === null) return null;
    return {
      filename: saveExportFilename(slotId, true),
      text: serializeSaveFile(rawExport),
      raw: true,
    };
  }
  const envelope = await save.exportSlot(slotId);
  if (envelope !== null) {
    return {
      filename: saveExportFilename(slotId, false),
      text: serializeSaveFile(envelope),
      raw: false,
    };
  }
  const rawExport = await save.exportRawSlot(slotId);
  if (rawExport === null) return null;
  return {
    filename: saveExportFilename(slotId, true),
    text: serializeSaveFile(rawExport),
    raw: true,
  };
}

/**
 * The S11/S10 import half: parse the file text, validate and migrate it
 * through the save service, and write it as the chosen slot. It never merges
 * into an existing save and never touches device settings.
 */
export async function importSaveFile(
  save: SaveService,
  slotId: SaveSlotId,
  text: string,
): Promise<AcceptanceSaveImportResult> {
  let input: unknown;
  try {
    input = JSON.parse(text);
  } catch {
    return {
      ok: false,
      code: 'SAVE-IMPORT-JSON',
      message: 'The save file is not valid JSON.',
    };
  }
  const inspection = await save.inspectImport(input);
  if (!inspection.ok) return inspection;
  const write = await save.importSnapshot(slotId, inspection.snapshot);
  if (!write.ok) {
    return {
      ok: false,
      code: 'SAVE-IMPORT-WRITE-FAILED',
      message: write.message,
      ...(write.issues === undefined ? {} : { issues: write.issues }),
      write,
    };
  }
  return {
    ok: true,
    slotId,
    snapshot: inspection.snapshot,
    migratedFrom: inspection.migratedFrom,
    originalSchemaVersion: inspection.originalSchemaVersion,
    write,
  };
}
