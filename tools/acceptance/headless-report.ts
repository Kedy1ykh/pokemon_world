/**
 * The headless acceptance evidence report (#133 / #43 §11).
 *
 * This module holds the report contract and its validator. The pilot in
 * `headless-pilot.ts` writes one report per run; the CLI exits non-zero when
 * the report is invalid or the lane failed.
 */

export const HEADLESS_REPORT_SCHEMA_VERSION = 1 as const;

/** The hard lane budget from #43: twenty minutes. */
export const HEADLESS_ACCEPTANCE_BUDGET_MS = 20 * 60 * 1000;

export type HeadlessTestStatus = 'passed' | 'failed';

export interface HeadlessTestRecord {
  readonly id: string;
  readonly status: HeadlessTestStatus;
  readonly durationMs: number;
  readonly detail?: string;
}

export interface HeadlessPendingRecord {
  readonly id: string;
  readonly pendingContentIds: readonly string[];
}

export interface HeadlessWriteRecord {
  readonly sequence: number;
  readonly slotId: string;
  readonly snapshotId: string | null;
  readonly checksum: string | null;
  readonly ok: boolean;
  readonly reason: string | null;
  readonly startedAt: string;
  readonly durationMs: number;
}

export interface HeadlessBoundaryRecord {
  readonly id: string;
  readonly label: string;
  readonly afterStepId: string | null;
  readonly reloaded: boolean;
  readonly outcome: string | null;
  readonly activeSnapshotId: string | null;
  readonly checksum: string | null;
  readonly valid: boolean;
  readonly caughtSpecies: number;
  readonly uniqueSlotsAcquired: number;
  readonly questsComplete: number;
  readonly detail?: string;
}

export interface HeadlessMatrixSubcaseSummary {
  readonly id: string;
  readonly status: string;
  readonly subjectIds: readonly string[];
  readonly pendingContentIds: readonly string[];
}

export interface HeadlessMatrixRowSummary {
  readonly id: string;
  readonly status: string;
  readonly layers: readonly string[];
  readonly subjectIds: readonly string[];
  readonly pendingContentIds: readonly string[];
  readonly subcases: readonly HeadlessMatrixSubcaseSummary[];
}

export interface HeadlessMatrixSummary {
  readonly contentVersion: string | null;
  readonly pendingRowIds: readonly string[];
  readonly pendingSubcaseIds: readonly string[];
  readonly pendingContentIds: readonly string[];
  readonly rows: readonly HeadlessMatrixRowSummary[];
}

export interface HeadlessStepEvidence {
  readonly id: string;
  readonly kind: string;
  readonly targetSpeciesId: string | null;
  readonly scenarioSeed: number;
  readonly instanceId: string | null;
  readonly durationMs: number;
  readonly writesBefore: number;
  readonly writesAfter: number;
  readonly throws: number;
  readonly handlers?: readonly string[];
  readonly beats?: readonly string[];
  readonly detail?: string;
}

export interface HeadlessEvidenceReport {
  readonly schemaVersion: typeof HEADLESS_REPORT_SCHEMA_VERSION;
  readonly lane: 'headless';
  readonly runType: 'acceptance';
  readonly host: 'headless-node';
  readonly engine: string;
  readonly engineVersion: string;
  readonly os: {
    readonly platform: string;
    readonly release: string;
    readonly arch: string;
  };
  readonly timestamp: string;
  readonly runId: string;
  readonly status: 'passed' | 'failed';
  readonly budgetMs: number;
  readonly durationMs: number;
  readonly contentVersion: string | null;
  readonly contentFormatVersion: number | null;
  readonly saveSchemaVersion: number | null;
  readonly manifestVersion: number | null;
  readonly planHash: string | null;
  readonly seeds: {
    readonly bootstrap: number;
    readonly completion: number;
    readonly uniqueness: number;
    readonly 'save-integrity': number;
  } | null;
  readonly content: {
    readonly validationOk: boolean;
    readonly validationIssueCount: number;
    readonly buildOk: boolean;
    readonly counts: Readonly<Record<string, number>> | null;
  };
  readonly matrices: {
    readonly unique: HeadlessMatrixSummary | null;
    readonly saveIntegrity: HeadlessMatrixSummary | null;
  };
  readonly bootstrap: {
    readonly starterSpeciesId: string | null;
    readonly starterInstanceId: string | null;
    readonly caughtSpeciesIds: readonly string[];
    readonly variantFlags: readonly string[];
    readonly uniqueSlotsAcquired: number;
    readonly completedQuests: readonly string[];
    readonly fieldAbilityIds: readonly string[];
    readonly discoveredWaypoints: readonly string[];
    readonly checkpointValid: boolean;
    readonly snapshotId: string | null;
    readonly checksum: string | null;
  } | null;
  readonly completion: {
    readonly planStepCount: number;
    readonly executedStepCount: number;
    readonly wildSteps: number;
    readonly evolutionSteps: number;
    readonly questSteps: number;
    readonly throws: number;
    readonly steps: readonly HeadlessStepEvidence[];
  } | null;
  readonly final: {
    readonly caughtSpecies: number;
    readonly targetSpeciesCaught: number;
    readonly targetSpeciesTotal: number;
    readonly variantFlags: number;
    readonly targetVariantFlags: number;
    readonly uniqueSlotsAcquired: number;
    readonly uniqueSlotsTotal: number;
    readonly uniqueSlotOwners: readonly {
      readonly speciesId: string;
      readonly ownerInstanceId: string;
    }[];
    readonly uniqueLedger: readonly {
      readonly speciesId: string;
      readonly state: 'unacquired' | 'acquired';
      readonly ownerInstanceId: string | null;
      readonly lineageState:
        | 'unacquired'
        | 'owned-instance'
        | 'evolved-lineage'
        | 'invalid';
    }[];
    readonly variantFlagFormKeys: readonly string[];
    readonly variantFlagTotal: number;
    readonly completedQuests: readonly string[];
    readonly questSummary: readonly {
      readonly questId: string;
      readonly status: 'not-started' | 'active' | 'complete';
      readonly beatId: string | null;
    }[];
    readonly completionMarks: readonly string[];
    readonly fullPokedexComplete: boolean;
    readonly saveFields: readonly string[];
    readonly valid: boolean;
    readonly activeSnapshotId: string | null;
    readonly checksum: string | null;
  } | null;
  readonly save: {
    readonly writeCount: number;
    readonly successfulWrites: number;
    readonly failedWrites: number;
    readonly writes: readonly HeadlessWriteRecord[];
    readonly autosaveTriggerCounts: Readonly<Record<string, number>>;
    readonly validationIssueCount: number;
  } | null;
  readonly boundaries: readonly HeadlessBoundaryRecord[];
  readonly reloadRestart: {
    readonly count: number;
  };
  readonly faultInjection: {
    readonly quota: {
      readonly failedAsReported: boolean;
      readonly activeSnapshotUnchanged: boolean;
      readonly retrySucceeded: boolean;
    };
    readonly barrier: {
      readonly heldBeforeCommit: boolean;
      readonly releasedAndCommitted: boolean;
    };
  } | null;
  readonly network: {
    readonly offline: true;
    readonly requests: number;
    readonly enforced: true;
  };
  readonly pending: readonly HeadlessPendingRecord[];
  readonly requiredTestIds: readonly string[];
  readonly tests: readonly HeadlessTestRecord[];
  readonly artifacts: {
    readonly contentDir: string | null;
    readonly bootstrapSave: string | null;
    readonly finalSave: string | null;
    readonly report: string | null;
  };
  readonly errors: readonly string[];
}

export interface HeadlessReportValidation {
  readonly ok: boolean;
  readonly issues: readonly string[];
}

const SHA256_PATTERN = /^sha256-[0-9a-f]{64}$/;
const UINT32_MAX = 0xffffffff;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isUint32(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 0 &&
    value <= UINT32_MAX
  );
}

/**
 * Validate the report's required evidence and pass criteria. The lane must
 * never pass with a failed or missing required test, an over-budget run, or a
 * pending entry with no missing-content ids.
 */
export function validateHeadlessEvidenceReport(
  report: HeadlessEvidenceReport,
): HeadlessReportValidation {
  const issues: string[] = [];
  if (report.schemaVersion !== HEADLESS_REPORT_SCHEMA_VERSION) {
    issues.push('The headless report schema version is not the accepted one.');
  }
  if (report.lane !== 'headless') {
    issues.push('The headless report lane must be "headless".');
  }
  if (report.runType !== 'acceptance') {
    issues.push('The headless report run type must be "acceptance".');
  }
  if (report.host !== 'headless-node') {
    issues.push('The headless report host must be "headless-node".');
  }
  for (const [label, value] of [
    ['engine', report.engine],
    ['engineVersion', report.engineVersion],
    ['timestamp', report.timestamp],
    ['runId', report.runId],
  ] as const) {
    if (typeof value !== 'string' || value.length === 0) {
      issues.push(`The headless report is missing "${label}".`);
    }
  }
  if (report.contentVersion !== null && !SHA256_PATTERN.test(report.contentVersion)) {
    issues.push('The contentVersion must be a sha256 content version.');
  }
  if (report.planHash !== null && !SHA256_PATTERN.test(report.planHash)) {
    issues.push('The planHash must be a sha256 plan hash.');
  }
  if (report.seeds === null) {
    issues.push('The headless report is missing the lane seeds.');
  } else {
    for (const lane of [
      'bootstrap',
      'completion',
      'uniqueness',
      'save-integrity',
    ] as const) {
      if (!isUint32(report.seeds[lane])) {
        issues.push(`The "${lane}" lane seed must be a uint32.`);
      }
    }
  }
  if (!Number.isFinite(report.durationMs) || report.durationMs < 0) {
    issues.push('The headless run duration is missing.');
  }
  if (!Number.isFinite(report.budgetMs) || report.budgetMs <= 0) {
    issues.push('The headless run budget is missing.');
  } else if (report.budgetMs > HEADLESS_ACCEPTANCE_BUDGET_MS) {
    issues.push('The headless run budget must not exceed the accepted 20-minute lane budget.');
  }
  if (report.status === 'passed') {
    for (const [label, value] of [
      ['contentVersion', report.contentVersion],
      ['planHash', report.planHash],
      ['seeds', report.seeds],
      ['matrices.unique', report.matrices.unique],
      ['matrices.saveIntegrity', report.matrices.saveIntegrity],
      ['bootstrap', report.bootstrap],
      ['completion', report.completion],
      ['final', report.final],
      ['save', report.save],
      ['content.counts', report.content.counts],
    ] as const) {
      if (value === null) {
        issues.push(`A passing headless report must record "${label}".`);
      }
    }
    if (
      report.contentFormatVersion === null ||
      report.saveSchemaVersion === null ||
      report.manifestVersion === null
    ) {
      issues.push('A passing headless report must record its content, save, and manifest versions.');
    }
    if (report.content.validationOk !== true || report.content.buildOk !== true) {
      issues.push('A passing headless report must record passing content validation and build.');
    }
    if (report.final?.valid !== true) {
      issues.push('A passing headless report must record a valid final save.');
    }
    if (report.bootstrap?.checkpointValid !== true) {
      issues.push('A passing headless report must record a valid bootstrap checkpoint.');
    }
    if (report.save !== null && report.save.validationIssueCount > 0) {
      issues.push('A passing headless report must record a valid final save snapshot.');
    }
    if (report.save !== null && report.save.failedWrites > 0) {
      issues.push('A passing headless report must not contain failed save writes.');
    }
    if (report.boundaries.length === 0) {
      issues.push('A passing headless report must record its save/load boundaries.');
    }
    if (report.network.requests !== 0) {
      issues.push('A passing headless report must record zero network requests.');
    }
    if (report.durationMs > report.budgetMs) {
      issues.push('The headless run exceeded its time budget.');
    }
    if (report.errors.length > 0) {
      issues.push('A passing headless report must not carry errors.');
    }
  } else if (report.errors.length === 0) {
    issues.push('A failed headless report must carry at least one error.');
  }
  const testIds = new Set<string>();
  for (const test of report.tests) {
    if (testIds.has(test.id)) {
      issues.push(`The test id "${test.id}" appears more than once.`);
    }
    testIds.add(test.id);
    if (test.status !== 'passed' && test.status !== 'failed') {
      issues.push(`The test "${test.id}" has an unknown status.`);
    }
  }
  for (const id of report.requiredTestIds) {
    const test = report.tests.find((candidate) => candidate.id === id);
    if (test === undefined) {
      issues.push(`The required test id "${id}" is missing from the report.`);
    } else if (report.status === 'passed' && test.status !== 'passed') {
      issues.push(`The required test "${id}" did not pass.`);
    }
  }
  for (const pending of report.pending) {
    if (pending.pendingContentIds.length === 0) {
      issues.push(`The pending entry "${pending.id}" has no missing-content ids.`);
    }
  }
  if (report.status === 'passed') {
    const failed = report.tests.filter((test) => test.status !== 'passed');
    if (failed.length > 0) {
      issues.push(
        `The passing report still carries failed tests: ${failed
          .map((test) => test.id)
          .join(', ')}.`,
      );
    }
  }
  if (report.network.offline !== true || report.network.enforced !== true) {
    issues.push('The headless lane must record its enforced offline state.');
  }
  if (report.final !== null) {
    const fields = new Set(report.final.saveFields);
    for (const forbidden of [
      'rng',
      'rngState',
      'seed',
      'battle',
      'battleState',
      'dialogue',
      'deviceSettings',
      'settings',
      'weather',
      'pendingUniqueInstance',
    ]) {
      if (fields.has(forbidden)) {
        issues.push(`The save snapshot carries transient field "${forbidden}".`);
      }
    }
  }
  return { ok: issues.length === 0, issues };
}

/** A compact, human-readable summary line for the CLI. */
export function formatHeadlessReportSummary(
  report: HeadlessEvidenceReport,
): string {
  const failed = report.tests.filter((test) => test.status === 'failed');
  const lines = [
    `headless acceptance: ${report.status}`,
    `content ${report.contentVersion ?? 'unknown'} plan ${report.planHash ?? 'unknown'}`,
    `duration ${(report.durationMs / 1000).toFixed(1)}s / budget ${(
      report.budgetMs / 1000
    ).toFixed(0)}s`,
    `tests ${report.tests.length - failed.length}/${report.tests.length} passed`,
    `pending-content entries ${report.pending.length}`,
    `save writes ${report.save?.writeCount ?? 0}`,
  ];
  if (report.final !== null) {
    lines.push(
      `final caught ${report.final.caughtSpecies}/${report.final.targetSpeciesTotal}, unique ${report.final.uniqueSlotsAcquired}/${report.final.uniqueSlotsTotal}, quests ${report.final.completedQuests.length}`,
    );
  }
  if (failed.length > 0) {
    lines.push(
      `failed tests: ${failed.map((test) => test.id).join(', ')}`,
    );
  }
  for (const error of report.errors) {
    lines.push(`error: ${error}`);
  }
  return `${lines.join('\n')}\n`;
}

/** A defensive check used before the CLI prints or writes the report. */
export function asHeadlessEvidenceReport(
  value: unknown,
): HeadlessEvidenceReport {
  if (!isRecord(value)) {
    throw new Error('The headless evidence report must be an object.');
  }
  return value as unknown as HeadlessEvidenceReport;
}
