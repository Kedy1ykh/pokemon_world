import type { ValidationIssue } from '../content/report';
import {
  SAVE_SCHEMA_VERSION,
  saveSnapshotV2Schema,
  type SaveSnapshot,
} from './snapshot';
import { computeSaveChecksum, verifySaveChecksum } from './checksum';

/**
 * One pure migration step. Steps form a chain from an older schema version to
 * the next; migrations run before any gameplay state is accepted on load or
 * import. A pre-migration copy stays in recovery history because the next
 * successful write rotates the stored snapshot unchanged.
 */
export interface SaveMigrationStep {
  readonly from: number;
  readonly to: number;
  migrate(snapshot: unknown): unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Version 1 → version 2: add the per-save pins section, defaulting it empty,
 * and recompute the checksum over the new canonical body. The step is pure
 * and never mutates its input; the original v1 snapshot stays in recovery
 * history unchanged until the next successful write rotates it.
 */
function migrateV1ToV2(snapshot: unknown): unknown {
  if (!isRecord(snapshot)) {
    throw new Error('The schema-version-1 save is not a JSON object.');
  }
  const { checksum: _checksum, ...body } = snapshot;
  const nextBody = {
    ...body,
    schemaVersion: SAVE_SCHEMA_VERSION,
    pins: [],
  };
  return { ...nextBody, checksum: computeSaveChecksum(nextBody) };
}

export const SAVE_MIGRATIONS: readonly SaveMigrationStep[] = [
  { from: 1, to: 2, migrate: migrateV1ToV2 },
];

export type SaveMigrationFailureCode =
  | 'SAVE-SCHEMA-MISSING'
  | 'SAVE-SCHEMA-INVALID'
  | 'SAVE-SCHEMA-NEWER'
  | 'SAVE-CHECKSUM-INVALID'
  | 'SAVE-MIGRATION-MISSING'
  | 'SAVE-MIGRATION-FAILED'
  | 'SAVE-SNAPSHOT-INVALID';

export type SaveMigrationResult =
  | {
      readonly ok: true;
      readonly snapshot: SaveSnapshot;
      /** The original version when a migration ran; null for current saves. */
      readonly migratedFrom: number | null;
    }
  | {
      readonly ok: false;
      readonly code: SaveMigrationFailureCode;
      readonly message: string;
      readonly issues?: readonly ValidationIssue[];
    };

function fail(
  code: SaveMigrationFailureCode,
  message: string,
  issues?: readonly ValidationIssue[],
): SaveMigrationResult {
  return issues === undefined
    ? { ok: false, code, message }
    : { ok: false, code, message, issues };
}

export type SaveMigrationChainResult =
  | { readonly ok: true; readonly value: unknown; readonly finalVersion: number }
  | {
      readonly ok: false;
      readonly code: 'SAVE-MIGRATION-MISSING' | 'SAVE-MIGRATION-FAILED';
      readonly message: string;
    };

/**
 * Apply the pure migration steps in order. Exposed separately from snapshot
 * validation so the chaining itself can be tested with fixtures for versions
 * that no longer exist in the current schema.
 */
export function runSaveMigrationChain(
  input: unknown,
  fromVersion: number,
  toVersion: number,
  migrations: readonly SaveMigrationStep[] = SAVE_MIGRATIONS,
): SaveMigrationChainResult {
  let value: unknown = input;
  let version = fromVersion;
  let steps = 0;
  while (version < toVersion) {
    const step = migrations.find((candidate) => candidate.from === version);
    if (step === undefined) {
      return {
        ok: false,
        code: 'SAVE-MIGRATION-MISSING',
        message: `No migration is registered from schema version ${version}.`,
      };
    }
    if (step.to <= version || step.to > toVersion) {
      return {
        ok: false,
        code: 'SAVE-MIGRATION-FAILED',
        message: `Migration ${step.from} -> ${step.to} does not advance toward schema version ${toVersion}.`,
      };
    }
    try {
      value = step.migrate(value);
    } catch (error) {
      return {
        ok: false,
        code: 'SAVE-MIGRATION-FAILED',
        message: error instanceof Error ? error.message : 'A migration threw.',
      };
    }
    version = step.to;
    steps += 1;
    if (steps > 100) {
      return {
        ok: false,
        code: 'SAVE-MIGRATION-FAILED',
        message: 'The migration chain did not terminate.',
      };
    }
  }
  return { ok: true, value, finalVersion: version };
}

/**
 * Refuse a save from a newer schema, verify the checksum, then run the pure
 * migration chain to the current version and validate the final snapshot.
 * The original object is never mutated.
 */
export function migrateSaveSnapshot(
  input: unknown,
  migrations: readonly SaveMigrationStep[] = SAVE_MIGRATIONS,
): SaveMigrationResult {
  if (!isRecord(input)) {
    return fail('SAVE-SCHEMA-MISSING', 'The save is not a JSON object.');
  }
  const rawVersion = input['schemaVersion'];
  if (typeof rawVersion !== 'number' || !Number.isInteger(rawVersion)) {
    return fail(
      'SAVE-SCHEMA-MISSING',
      'The save does not carry an integer schema version.',
    );
  }
  if (rawVersion > SAVE_SCHEMA_VERSION) {
    return fail(
      'SAVE-SCHEMA-NEWER',
      `This save uses schema version ${rawVersion}, newer than the supported version ${SAVE_SCHEMA_VERSION}.`,
    );
  }
  if (rawVersion < 1) {
    return fail('SAVE-SCHEMA-INVALID', 'Save schema versions start at 1.');
  }
  const rawChecksum = input['checksum'];
  if (typeof rawChecksum !== 'string') {
    return fail('SAVE-CHECKSUM-INVALID', 'The save carries no checksum.');
  }
  if (!verifySaveChecksum({ ...input, checksum: rawChecksum })) {
    return fail(
      'SAVE-CHECKSUM-INVALID',
      'The save checksum does not match its canonical body.',
    );
  }

  const chained = runSaveMigrationChain(
    input,
    rawVersion,
    SAVE_SCHEMA_VERSION,
    migrations,
  );
  if (!chained.ok) return fail(chained.code, chained.message);

  const parsed = saveSnapshotV2Schema.safeParse(chained.value);
  if (!parsed.success) {
    return fail(
      'SAVE-SNAPSHOT-INVALID',
      'The migrated save does not match the current snapshot schema.',
      parsed.error.issues.map((issue) => ({
        code: 'SAVE-SNAPSHOT-SCHEMA',
        severity: 'error' as const,
        location: ['save', ...issue.path.map(String)].join('.'),
        message: issue.message,
      })),
    );
  }
  if (!verifySaveChecksum(parsed.data)) {
    return fail(
      'SAVE-CHECKSUM-INVALID',
      'The migrated save checksum does not match its canonical body.',
    );
  }
  return {
    ok: true,
    snapshot: parsed.data,
    migratedFrom: rawVersion < SAVE_SCHEMA_VERSION ? rawVersion : null,
  };
}
