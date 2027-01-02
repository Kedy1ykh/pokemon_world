import type { SaveContentFacts } from '../save/records';
import { STARTER_ROLL_SIZE } from '../save/sections/starter';
import { SAVE_SLOT_IDS } from '../save/slots';

/**
 * The accepted S1–S16 save-integrity matrix from #43/research/21.
 *
 * Like the U matrix, this module only derives the report: the tests and
 * acceptance pilots execute the pass criteria. Every row carries its layers,
 * pass criteria, and subcases. A subcase whose required content is outside
 * the current acceptance scope is `pending-content` with the missing content
 * ids; a row is only `pending-content` when none of its subcases can run.
 */
export const SAVE_INTEGRITY_MATRIX_ROW_IDS = [
  'S1',
  'S2',
  'S3',
  'S4',
  'S5',
  'S6',
  'S7',
  'S8',
  'S9',
  'S10',
  'S11',
  'S12',
  'S13',
  'S14',
  'S15',
  'S16',
] as const;
export type SaveIntegrityMatrixRowId =
  (typeof SAVE_INTEGRITY_MATRIX_ROW_IDS)[number];

export type SaveIntegrityMatrixLayer =
  | 'fake-idb'
  | 'fault-injection'
  | 'headless'
  | 'browser'
  | 'cross-browser';
export type SaveIntegrityMatrixRowStatus = 'green' | 'pending-content';

/** The browser hooks the acceptance pilot uses for S11/S16. */
export const SAVE_INTEGRITY_BROWSER_HOOKS = [
  'acceptance.exportSaveFile',
  'acceptance.importSaveFile',
] as const;
export type SaveIntegrityBrowserHook =
  (typeof SAVE_INTEGRITY_BROWSER_HOOKS)[number];
const SAVE_EXPORT_HOOK = SAVE_INTEGRITY_BROWSER_HOOKS[0];
const SAVE_IMPORT_HOOK = SAVE_INTEGRITY_BROWSER_HOOKS[1];

/** The acceptance scope the S matrix runs inside (M3: the full corpus). */
export interface SaveIntegrityMatrixScope {
  readonly speciesIds: readonly string[];
  readonly formKeys: readonly string[];
}

export interface SaveIntegrityMatrixMigration {
  readonly from: number;
  readonly to: number;
}

export interface SaveIntegrityMatrixContent {
  readonly contentVersion?: string;
  readonly facts: SaveContentFacts;
  readonly saveSchemaVersion: number;
  /** Schema versions that have an immutable checked-in fixture. */
  readonly fixtureSchemaVersions: readonly number[];
  readonly migrations: readonly SaveIntegrityMatrixMigration[];
  readonly autosaveTriggers: readonly string[];
}

export interface SaveIntegrityMatrixSubcase {
  readonly id: string;
  readonly status: SaveIntegrityMatrixRowStatus;
  /** Applicable subjects (save slots, triggers, versions, content ids). */
  readonly subjectIds: readonly string[];
  /** The content ids this subcase still needs before it can run. */
  readonly pendingContentIds: readonly string[];
}

export interface SaveIntegrityMatrixRow {
  readonly id: SaveIntegrityMatrixRowId;
  readonly status: SaveIntegrityMatrixRowStatus;
  readonly layers: readonly SaveIntegrityMatrixLayer[];
  readonly passCriteria: string;
  readonly subjectIds: readonly string[];
  readonly pendingContentIds: readonly string[];
  readonly subcases: readonly SaveIntegrityMatrixSubcase[];
  readonly browserHooks: readonly SaveIntegrityBrowserHook[];
}

export interface SaveIntegrityMatrixReport {
  readonly contentVersion: string | null;
  readonly saveSchemaVersion: number;
  readonly scope: SaveIntegrityMatrixScope;
  readonly rows: readonly SaveIntegrityMatrixRow[];
  /** Rows with no runnable subcase at all. */
  readonly pendingRowIds: readonly SaveIntegrityMatrixRowId[];
  /** Every `pending-content` subcase, in row order. */
  readonly pendingSubcaseIds: readonly string[];
  /** Union of every pending subcase's missing content ids, sorted. */
  readonly pendingContentIds: readonly string[];
}

function compareIds(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function sortedUnique(values: Iterable<string>): string[] {
  return [...new Set(values)].sort(compareIds);
}

function subcase(
  id: string,
  subjectIds: Iterable<string>,
  pendingContentIds: Iterable<string> = [],
): SaveIntegrityMatrixSubcase {
  const pending = sortedUnique(pendingContentIds);
  return {
    id,
    status: pending.length > 0 ? 'pending-content' : 'green',
    subjectIds: sortedUnique(subjectIds),
    pendingContentIds: pending,
  };
}

function schemaVersionId(version: number): string {
  return `save-schema-v${version}`;
}

function migrationId(from: number, to: number): string {
  return `save-migration-v${from}-to-v${to}`;
}

function row(
  id: SaveIntegrityMatrixRowId,
  layers: readonly SaveIntegrityMatrixLayer[],
  passCriteria: string,
  subcases: readonly SaveIntegrityMatrixSubcase[],
  browserHooks: readonly SaveIntegrityBrowserHook[] = [],
): SaveIntegrityMatrixRow {
  const subjects = sortedUnique(
    subcases.flatMap((entry) =>
      entry.status === 'green' ? entry.subjectIds : [],
    ),
  );
  const pending = sortedUnique(
    subcases.flatMap((entry) => entry.pendingContentIds),
  );
  return {
    id,
    status: subcases.some((entry) => entry.status === 'green')
      ? 'green'
      : 'pending-content',
    layers: [...layers],
    passCriteria,
    subjectIds: subjects,
    pendingContentIds: pending,
    subcases: [...subcases],
    browserHooks: [...browserHooks],
  };
}

/**
 * Derive every S1–S16 row, its subcases, and the exact `pending-content`
 * report for one content version and acceptance scope. Save integrity is
 * content-versioned but mostly content-independent: the content-dependent
 * subcases are the ones that need a complete Pokédex (completion autosave) or
 * reachable battle forms (derived state never persisted), plus migration
 * fixtures and the starter pool size.
 */
export function deriveSaveIntegrityMatrix(
  content: SaveIntegrityMatrixContent,
  scope: SaveIntegrityMatrixScope,
): SaveIntegrityMatrixReport {
  const facts = content.facts;
  const slots = [...SAVE_SLOT_IDS];
  const speciesIds = new Set(scope.speciesIds);
  const formKeys = new Set(scope.formKeys);
  const allSpeciesIds = sortedUnique(facts.species.map((species) => species.id));
  const scopeSpeciesIds = allSpeciesIds.filter((speciesId) =>
    speciesIds.has(speciesId),
  );
  const scopeUniqueSpeciesIds = sortedUnique(facts.uniqueSpeciesIds).filter(
    (speciesId) => speciesIds.has(speciesId),
  );
  const allUniqueSpeciesIds = sortedUnique(facts.uniqueSpeciesIds);
  const battleForms = facts.forms
    .filter((form) => form.kind === 'battle')
    .map((form) => form.key)
    .sort(compareIds);
  const scopeBattleForms = battleForms.filter((formKey) =>
    formKeys.has(formKey),
  );
  const missingBattleForms = battleForms.filter(
    (formKey) => !formKeys.has(formKey),
  );
  const starterPool = sortedUnique(facts.starterPoolSpeciesIds ?? []);
  const additiveFamilies = [
    ['content-family:items', facts.itemIds],
    ['content-family:abilities', facts.abilityIds],
    ['content-family:natures', facts.natureIds],
    ['content-family:moves', facts.moveIds],
    ['content-family:quests', (facts.quests ?? []).map((quest) => quest.id)],
    ['content-family:flags', (facts.flags ?? []).map((flag) => flag.id)],
    ['content-family:map-sites', facts.mapSiteIds],
  ] as const;
  const presentAdditiveFamilies = additiveFamilies
    .filter(([, ids]) => ids.length > 0)
    .map(([label]) => label);

  const requiredSchemaVersions: number[] = [];
  for (
    let version = 1;
    version <= content.saveSchemaVersion;
    version += 1
  ) {
    requiredSchemaVersions.push(version);
  }
  const fixtureVersions = new Set(content.fixtureSchemaVersions);
  const missingFixtureVersions = requiredSchemaVersions.filter(
    (version) => !fixtureVersions.has(version),
  );
  const migrationSteps = content.migrations.filter(
    (step) => step.from >= 1 && step.to <= content.saveSchemaVersion,
  );
  const missingMigrationVersions = requiredSchemaVersions
    .filter((version) => version < content.saveSchemaVersion)
    .filter(
      (version) =>
        !migrationSteps.some(
          (step) => step.from === version && step.to > version,
        ),
    );
  const migrationSubjects = migrationSteps.map((step) =>
    migrationId(step.from, step.to),
  );
  const missingCompletionSpecies = allSpeciesIds.filter(
    (speciesId) => !speciesIds.has(speciesId),
  );
  const triggers = sortedUnique(content.autosaveTriggers);
  const currentSchemaId = schemaVersionId(content.saveSchemaVersion);

  const rows: SaveIntegrityMatrixRow[] = [
    row(
      'S1',
      ['fake-idb', 'browser'],
      'One complete snapshot, checksum, schema/content version, and active pointer exist; a reader sees the old or new complete state, never a partial one.',
      [
        subcase('S1.complete-snapshot', slots),
        subcase('S1.atomic-reader', slots),
      ],
    ),
    row(
      'S2',
      ['fake-idb', 'fault-injection', 'browser'],
      'Transaction rolls back; active pointer and recovery window are unchanged; no false saved confirmation; the next trigger retries successfully.',
      [
        subcase('S2.barrier-rollback', slots),
        subcase('S2.aborted-transaction', slots),
        subcase('S2.retry', slots),
      ],
    ),
    row(
      'S3',
      ['fake-idb', 'fault-injection', 'browser'],
      'The write is reported as not saved; the last active snapshot and history remain; no partial snapshot becomes active; retry behavior is correct.',
      [
        subcase('S3.quota', slots),
        subcase('S3.unavailable', slots),
        subcase('S3.retry', slots),
      ],
    ),
    row(
      'S4',
      ['fake-idb', 'browser'],
      'After successful saves, exactly active + the 3 newest prior successful snapshots are retained in newest-first order; older snapshots are pruned; failed/interrupted writes consume nothing; a pre-migration copy is included.',
      [
        subcase('S4.retention-window', slots),
        subcase('S4.failed-writes-consume-nothing', slots),
        subcase('S4.pre-migration-copy-included', slots),
      ],
    ),
    row(
      'S5',
      ['fake-idb', 'browser'],
      'Bad checksum, truncation, invalid schema, missing content ID, or invalid save invariant rejects the active; load falls to the newest valid recovery and tells the player; no silent mutation of the bad snapshot.',
      [
        subcase('S5.bad-checksum', slots),
        subcase('S5.truncation', slots),
        subcase('S5.invalid-schema', slots),
        subcase('S5.missing-content-id', slots),
        subcase(
          'S5.invalid-invariant',
          scopeSpeciesIds,
          allSpeciesIds.length > 0 && scopeSpeciesIds.length === 0
            ? allSpeciesIds
            : [],
        ),
      ],
    ),
    row(
      'S6',
      ['fake-idb', 'browser'],
      'Load walks newest-to-oldest through the recovery window; if none is valid, the recovery screen appears and the bad data is preserved.',
      [
        subcase('S6.walk-window', slots),
        subcase('S6.all-corrupt-preserved', slots),
      ],
    ),
    row(
      'S7',
      ['fake-idb', 'browser'],
      'Each immutable schema-version fixture migrates through the full chain to current; a successful migration leaves the pre-migration copy in the recovery window; failed migration leaves the original untouched; a newer schema is refused; imports migrate before admission.',
      [
        subcase(
          'S7.fixtures',
          requiredSchemaVersions
            .filter((version) => fixtureVersions.has(version))
            .map(schemaVersionId),
          missingFixtureVersions.map(schemaVersionId),
        ),
        subcase(
          'S7.chain',
          migrationSubjects,
          missingMigrationVersions.map((version) =>
            `save-migration-v${version}`,
          ),
        ),
        subcase('S7.migration-failure-preserves-original', [currentSchemaId]),
        subcase('S7.newer-schema-refused', [currentSchemaId]),
        subcase('S7.import-migrates', [currentSchemaId]),
      ],
    ),
    row(
      'S8',
      ['fake-idb'],
      'Additions need no save migration; removed or renamed IDs fail validation unless an alias migration exists; the IndexedDB database version is independent of save-schema versions.',
      [
        subcase(
          'S8.additions',
          presentAdditiveFamilies,
          presentAdditiveFamilies.length > 0 ? [] : ['content-family'],
        ),
        subcase(
          'S8.removals',
          scopeSpeciesIds,
          allSpeciesIds.length > 0 && scopeSpeciesIds.length === 0
            ? allSpeciesIds
            : [],
        ),
        subcase(
          'S8.renames',
          scopeSpeciesIds,
          allSpeciesIds.length > 0 && scopeSpeciesIds.length === 0
            ? allSpeciesIds
            : [],
        ),
        subcase('S8.idb-database-version-independent', [
          'indexeddb-database-version',
        ]),
      ],
    ),
    row(
      'S9',
      ['fake-idb', 'browser'],
      'The envelope contains format marker, schema version, content version, exportedAt, checksum, and snapshot; current snapshot and valid recovery snapshots export correctly.',
      [
        subcase('S9.envelope', slots),
        subcase('S9.recovery-export', slots),
      ],
    ),
    row(
      'S10',
      ['fake-idb', 'browser', 'cross-browser'],
      'Valid import validates, migrates, and writes as a new slot; full slots require an explicit replacement choice; import never merges; device settings are absent; a corrupt/invalid import is rejected without touching existing slots.',
      [
        subcase('S10.valid-migrate-new-slot', slots),
        subcase('S10.full-slots-replacement', slots),
        subcase('S10.never-merges', slots),
        subcase('S10.device-settings-absent', slots),
        subcase('S10.invalid-rejected', slots),
      ],
    ),
    row(
      'S11',
      ['browser'],
      'A save exported in one gating browser imports and loads in the other with identical playable state and counts.',
      [
        subcase('S11.cross-browser-transfer', ['chromium', 'firefox']),
        subcase('S11.identical-playable-state', ['chromium', 'firefox']),
      ],
      [SAVE_EXPORT_HOOK, SAVE_IMPORT_HOOK],
    ),
    row(
      'S12',
      ['fake-idb', 'browser'],
      "Starter-pending saves persist the six rolled candidates; deleting/overwriting clears that slot's recovery history and offers export first; there is no in-play reset; slots are independent; import into a full set offers replacement.",
      [
        subcase(
          'S12.starter-pending',
          starterPool.length >= STARTER_ROLL_SIZE ? starterPool : [],
          starterPool.length >= STARTER_ROLL_SIZE ? [] : ['starter-pool'],
        ),
        subcase('S12.delete-clears-history', slots),
        subcase('S12.overwrite-clears-history', slots),
        subcase('S12.no-in-play-reset', slots),
        subcase('S12.slots-independent', slots),
        subcase('S12.import-full-set', slots),
      ],
    ),
    row(
      'S13',
      ['fake-idb', 'headless'],
      'Every listed autosave trigger writes; debounce collapses bursts; one write is in flight at a time; a hidden/closing best-effort write is attempted; whiteout is not a save point; manual save is limited to safe states; completion triggers an autosave.',
      [
        subcase(
          'S13.triggers',
          triggers,
          triggers.length > 0 ? [] : ['autosave-triggers'],
        ),
        subcase('S13.debounce', ['autosave-scheduler']),
        subcase('S13.single-flight', ['autosave-scheduler']),
        subcase('S13.tab-hidden', ['app-controller']),
        subcase('S13.whiteout-not-save-point', ['app-state']),
        subcase('S13.manual-save-safe-states', ['app-state']),
        subcase(
          'S13.completion-autosave',
          allSpeciesIds.length > 0 && missingCompletionSpecies.length === 0
            ? allSpeciesIds
            : [],
          allSpeciesIds.length === 0
            ? ['species']
            : missingCompletionSpecies,
        ),
      ],
    ),
    row(
      'S14',
      ['browser'],
      'Failed writes never show a saved indicator; recovery is announced to the player; success is shown only after the commit resolves.',
      [
        subcase('S14.no-false-saved', slots),
        subcase('S14.recovery-announced', slots),
        subcase('S14.success-after-commit', slots),
      ],
    ),
    row(
      'S15',
      ['fake-idb', 'headless'],
      'Saves do not contain an RNG stream, starter regeneration seed, in-progress battle, pending unique instance, transient dialogue position, device settings, or derived weather/battle-form state.',
      [
        subcase('S15.rng-stream', ['save-snapshot']),
        subcase('S15.starter-regeneration-seed', ['save-snapshot']),
        subcase('S15.in-progress-battle', ['save-snapshot']),
        subcase(
          'S15.pending-unique-instance',
          scopeUniqueSpeciesIds,
          allUniqueSpeciesIds.length > 0 && scopeUniqueSpeciesIds.length === 0
            ? allUniqueSpeciesIds
            : allUniqueSpeciesIds.length === 0
              ? ['unique-species']
              : [],
        ),
        subcase('S15.transient-dialogue', ['save-snapshot']),
        subcase('S15.device-settings', ['save-snapshot']),
        subcase('S15.derived-weather', ['save-snapshot']),
        subcase(
          'S15.derived-battle-form-state',
          scopeBattleForms,
          missingBattleForms,
        ),
      ],
    ),
    row(
      'S16',
      ['browser'],
      'The recovery UI can export raw bad data and start a new game without deleting the bad slot; migration failure preserves the original and surfaces recovery.',
      [
        subcase('S16.raw-export-and-new-game', slots),
        subcase('S16.migration-failure-preserves-original', slots),
      ],
      [SAVE_EXPORT_HOOK],
    ),
  ];

  const rowOrder = new Map(
    SAVE_INTEGRITY_MATRIX_ROW_IDS.map((id, index) => [id, index] as const),
  );
  rows.sort(
    (left, right) => (rowOrder.get(left.id) ?? 0) - (rowOrder.get(right.id) ?? 0),
  );
  const sortedRows: readonly SaveIntegrityMatrixRow[] = rows;
  const pendingSubcaseIds = sortedRows.flatMap((entry) =>
    entry.subcases
      .filter((candidate) => candidate.status === 'pending-content')
      .map((candidate) => candidate.id),
  );
  return {
    contentVersion: content.contentVersion ?? null,
    saveSchemaVersion: content.saveSchemaVersion,
    scope: {
      speciesIds: sortedUnique(scope.speciesIds),
      formKeys: sortedUnique(scope.formKeys),
    },
    rows: sortedRows,
    pendingRowIds: sortedRows
      .filter((entry) => entry.status === 'pending-content')
      .map((entry) => entry.id),
    pendingSubcaseIds,
    pendingContentIds: sortedUnique(
      sortedRows.flatMap((entry) => entry.pendingContentIds),
    ),
  };
}
