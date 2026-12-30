/**
 * The browser acceptance evidence report (#134 / #43 §11).
 *
 * One report is written per browser lane under
 * `.generated/acceptance/browser/<project>/report.json`. The lane CLI exits
 * non-zero when a gating lane report is invalid, failed, missing, or over its
 * 30-minute budget. WebKit is informational and never gates.
 */
import type { SaveSlotId } from '@pokeworld/core';
import type {
  HeadlessBoundaryRecord,
  HeadlessEvidenceReport,
  HeadlessMatrixSummary,
  HeadlessPendingRecord,
  HeadlessStepEvidence,
  HeadlessTestRecord,
  HeadlessWriteRecord,
} from './headless-report';

export const BROWSER_REPORT_SCHEMA_VERSION = 1 as const;

/** Each gating browser lane has a 30-minute target (#43 §10.3). */
export const BROWSER_ACCEPTANCE_BUDGET_MS = 30 * 60 * 1000;

export const GATING_BROWSER_PROJECTS = ['chromium', 'firefox'] as const;
export type GatingBrowserProject = (typeof GATING_BROWSER_PROJECTS)[number];
export const BROWSER_PROJECTS = [...GATING_BROWSER_PROJECTS, 'webkit'] as const;
export type BrowserProject = (typeof BROWSER_PROJECTS)[number];

/**
 * Checks every passing browser lane must carry independently of its own
 * self-registered required-test list, so an omitted check cannot pass.
 */
export const BROWSER_COMMON_REQUIRED_TEST_IDS = [
  'browser.launch',
  'browser.offline-download',
  'browser.offline-boot',
  'browser.acceptance-build',
  'browser.bootstrap.new-game',
  'browser.bootstrap.checkpoint',
  'browser.bootstrap.boundary',
  'browser.bootstrap.restart',
  'browser.unique.initial-ledger',
  'browser.matrices',
  'browser.matrix.S1-complete-snapshot',
  'browser.matrix.S2-precommit-barrier',
  'browser.matrix.S3-quota-failure',
  'browser.matrix.S4-retention-window',
  'browser.matrix.S5-active-corruption-recovery',
  'browser.matrix.S6-all-corrupt-preserved',
  'browser.matrix.S7-import-migrates',
  'browser.matrix.S10-invalid-import',
  'browser.matrix.S12-slots-independent',
  'browser.matrix.S14-no-false-saved',
  'browser.boundary.last-target-before',
  'browser.boundary.zone-batch',
  'browser.boundary.unique',
  'browser.boundary.last-target-after',
  'browser.boundary.complete-restart',
  'browser.save.fault-injection',
  'browser.s13.triggers',
  'browser.final.artifact',
  'browser.final.save-valid',
  'browser.completion.final',
  'browser.final.no-new-fields',
  'browser.unique.final-ledger',
  'browser.s15.no-transient-fields',
  'browser.boundary.export',
  'browser.offline',
] as const;

export const BROWSER_PROJECT_REQUIRED_TEST_IDS: Readonly<
  Record<BrowserProject, readonly string[]>
> = {
  chromium: [...BROWSER_COMMON_REQUIRED_TEST_IDS],
  firefox: [...BROWSER_COMMON_REQUIRED_TEST_IDS, 'browser.s11.cross-browser'],
  webkit: [...BROWSER_COMMON_REQUIRED_TEST_IDS],
};

export interface BrowserCrossBrowserEvidence {
  /** `export` is recorded by the Chromium lane, `import` by the importing lane. */
  readonly role: 'export' | 'import';
  readonly counterpart: GatingBrowserProject;
  readonly slotId: SaveSlotId | null;
  readonly artifact: string | null;
  readonly checked: boolean;
  readonly identicalState: boolean;
  readonly checksum: string | null;
}

export interface BrowserEvidenceReport {
  readonly schemaVersion: typeof BROWSER_REPORT_SCHEMA_VERSION;
  readonly lane: 'browser';
  readonly runType: 'acceptance';
  readonly host: 'browser';
  readonly project: BrowserProject;
  /** WebKit is informational; the two gating lanes must not be. */
  readonly informational: boolean;
  readonly engine: string;
  readonly engineVersion: string;
  readonly browserVersion: string;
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
  readonly bootstrap: HeadlessEvidenceReport['bootstrap'];
  readonly completion: HeadlessEvidenceReport['completion'];
  readonly final: HeadlessEvidenceReport['final'];
  readonly save: HeadlessEvidenceReport['save'];
  readonly boundaries: readonly HeadlessBoundaryRecord[];
  readonly reloadRestart: {
    readonly count: number;
    readonly pageReloads: number;
    readonly contextRestarts: number;
  };
  readonly faultInjection: HeadlessEvidenceReport['faultInjection'];
  readonly offline: {
    readonly downloadComplete: boolean;
    readonly networkDisabledAt: string | null;
    readonly serviceWorkerControlled: boolean;
  };
  readonly network: {
    readonly offline: boolean;
    /** Requests observed during the offline phases; must be zero. */
    readonly requests: number;
    /** External requests attempted during the offline phases; must be zero. */
    readonly externalRequests: number;
    readonly enforced: boolean;
    /** Diagnostics for any non-service-worker responses seen while offline. */
    readonly nonServiceWorkerRequests?: readonly string[];
    /** Diagnostics for any external requests attempted while offline. */
    readonly externalRequestUrls?: readonly string[];
    /** Same-origin requests cancelled by a navigation/reload, not network use. */
    readonly cancelledRequests?: number;
  };
  readonly crossBrowser: BrowserCrossBrowserEvidence | null;
  readonly pending: readonly HeadlessPendingRecord[];
  readonly requiredTestIds: readonly string[];
  readonly tests: readonly HeadlessTestRecord[];
  readonly artifacts: {
    readonly contentDir: string | null;
    readonly bootstrapSave: string | null;
    readonly finalSave: string | null;
    readonly report: string | null;
    readonly trace: string | null;
    readonly screenshot: string | null;
    readonly storageDump: string | null;
    readonly profile: string | null;
  };
  readonly errors: readonly string[];
}

export interface BrowserReportValidation {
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
 * Validate one browser lane's required evidence and pass criteria. A gating
 * lane must not pass with a failed or missing required test, an over-budget
 * run, an external request during the offline phases, a skipped browser
 * restart, or an unproven S11 cross-browser import.
 */
export function validateBrowserEvidenceReport(
  report: BrowserEvidenceReport,
): BrowserReportValidation {
  const issues: string[] = [];
  if (report.schemaVersion !== BROWSER_REPORT_SCHEMA_VERSION) {
    issues.push('The browser report schema version is not the accepted one.');
  }
  if (report.lane !== 'browser') {
    issues.push('The browser report lane must be "browser".');
  }
  if (report.runType !== 'acceptance') {
    issues.push('The browser report run type must be "acceptance".');
  }
  if (report.host !== 'browser') {
    issues.push('The browser report host must be "browser".');
  }
  if (!(BROWSER_PROJECTS as readonly string[]).includes(report.project)) {
    issues.push(`The browser report project "${String(report.project)}" is unknown.`);
  } else {
    const gating = (GATING_BROWSER_PROJECTS as readonly string[]).includes(
      report.project,
    );
    if (gating && report.informational) {
      issues.push(
        `The gating browser lane "${report.project}" must not be informational.`,
      );
    }
    if (!gating && !report.informational) {
      issues.push('The WebKit lane is informational and must record that.');
    }
  }
  for (const [label, value] of [
    ['engine', report.engine],
    ['engineVersion', report.engineVersion],
    ['browserVersion', report.browserVersion],
    ['timestamp', report.timestamp],
    ['runId', report.runId],
  ] as const) {
    if (typeof value !== 'string' || value.length === 0) {
      issues.push(`The browser report is missing "${label}".`);
    }
  }
  if (report.contentVersion !== null && !SHA256_PATTERN.test(report.contentVersion)) {
    issues.push('The contentVersion must be a sha256 content version.');
  }
  if (report.planHash !== null && !SHA256_PATTERN.test(report.planHash)) {
    issues.push('The planHash must be a sha256 plan hash.');
  }
  if (report.seeds === null) {
    issues.push('The browser report is missing the lane seeds.');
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
    issues.push('The browser run duration is missing.');
  }
  if (!Number.isFinite(report.budgetMs) || report.budgetMs <= 0) {
    issues.push('The browser run budget is missing.');
  } else if (report.budgetMs > BROWSER_ACCEPTANCE_BUDGET_MS) {
    issues.push(
      'The browser run budget must not exceed the accepted 30-minute lane budget.',
    );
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
        issues.push(`A passing browser report must record "${label}".`);
      }
    }
    if (
      report.contentFormatVersion === null ||
      report.saveSchemaVersion === null ||
      report.manifestVersion === null
    ) {
      issues.push(
        'A passing browser report must record its content, save, and manifest versions.',
      );
    }
    if (report.content.validationOk !== true || report.content.buildOk !== true) {
      issues.push(
        'A passing browser report must record passing content validation and build.',
      );
    }
    if (report.final?.valid !== true) {
      issues.push('A passing browser report must record a valid final save.');
    }
    if (report.bootstrap?.checkpointValid !== true) {
      issues.push(
        'A passing browser report must record a valid bootstrap checkpoint.',
      );
    }
    if (report.save !== null && report.save.validationIssueCount > 0) {
      issues.push(
        'A passing browser report must record a valid final save snapshot.',
      );
    }
    if (report.save !== null && report.save.failedWrites > 0) {
      issues.push('A passing browser report must not contain failed save writes.');
    }
    if (report.boundaries.length === 0) {
      issues.push('A passing browser report must record its save/load boundaries.');
    }
    if (report.network.offline !== true || report.network.enforced !== true) {
      issues.push(
        'The browser lane must record its enforced offline state.',
      );
    }
    if (!report.network.offline || report.network.requests !== 0) {
      issues.push('A passing browser report must record zero offline network requests.');
    }
    if (report.network.externalRequests !== 0) {
      issues.push(
        'A passing browser report must record zero external requests during offline phases.',
      );
    }
    if (!report.offline.downloadComplete) {
      issues.push('A passing browser report must record the full offline download.');
    }
    if (
      report.offline.networkDisabledAt === null ||
      report.offline.networkDisabledAt.length === 0
    ) {
      issues.push(
        'A passing browser report must record when the network was disabled.',
      );
    }
    if (!report.offline.serviceWorkerControlled) {
      issues.push(
        'A passing browser report must record an active service worker.',
      );
    }
    if (report.reloadRestart.pageReloads === 0) {
      issues.push('A passing browser report must record a page reload boundary.');
    }
    if (report.reloadRestart.contextRestarts === 0) {
      issues.push(
        'A passing browser report must record a browser-context restart boundary.',
      );
    }
    if (
      report.reloadRestart.count !==
      report.reloadRestart.pageReloads + report.reloadRestart.contextRestarts
    ) {
      issues.push(
        'The browser report reload/restart count must equal its page reloads plus context restarts.',
      );
    }
    if (report.durationMs > report.budgetMs) {
      issues.push('The browser run exceeded its time budget.');
    }
    if (report.errors.length > 0) {
      issues.push('A passing browser report must not carry errors.');
    }
    if (report.project === 'firefox') {
      const cross = report.crossBrowser;
      if (
        cross === null ||
        cross.role !== 'import' ||
        cross.counterpart !== 'chromium' ||
        !cross.checked ||
        !cross.identicalState ||
        cross.slotId === null ||
        cross.checksum === null
      ) {
        issues.push(
          'A passing Firefox lane must record a checked S11 import from Chromium.',
        );
      }
    }
    if (report.project === 'chromium') {
      const cross = report.crossBrowser;
      if (
        cross === null ||
        cross.role !== 'export' ||
        cross.counterpart !== 'firefox' ||
        cross.artifact === null ||
        cross.checksum === null
      ) {
        issues.push(
          'A passing Chromium lane must record the S11 export handed to Firefox.',
        );
      }
    }
  } else if (report.errors.length === 0) {
    issues.push('A failed browser report must carry at least one error.');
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
  if (report.status === 'passed') {
    const independentlyRequired =
      BROWSER_PROJECT_REQUIRED_TEST_IDS[report.project] ?? [];
    for (const id of independentlyRequired) {
      const test = report.tests.find((candidate) => candidate.id === id);
      if (test === undefined) {
        issues.push(
          `The passing browser lane is missing the independently required test "${id}".`,
        );
      } else if (test.status !== 'passed') {
        issues.push(
          `The independently required browser test "${id}" did not pass.`,
        );
      }
    }
    if (report.completion !== null) {
      if (
        report.completion.executedStepCount !==
          report.completion.planStepCount ||
        report.completion.steps.length !== report.completion.planStepCount
      ) {
        issues.push(
          'The passing browser lane did not execute every plan step.',
        );
      }
      for (const step of report.completion.steps) {
        const id = `browser.plan.step:${step.id}`;
        const test = report.tests.find((candidate) => candidate.id === id);
        if (test === undefined) {
          issues.push(
            `The passing browser lane is missing the plan step test "${id}".`,
          );
        } else if (test.status !== 'passed') {
          issues.push(
            `The browser plan step test "${id}" did not pass.`,
          );
        }
      }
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

/** A compact, human-readable summary line for the browser lane CLI. */
export function formatBrowserReportSummary(
  report: BrowserEvidenceReport,
): string {
  const failed = report.tests.filter((test) => test.status === 'failed');
  const lines = [
    `browser acceptance (${report.project}${report.informational ? ', informational' : ''}): ${report.status}`,
    `engine ${report.engine} ${report.engineVersion} (${report.browserVersion})`,
    `content ${report.contentVersion ?? 'unknown'} plan ${report.planHash ?? 'unknown'}`,
    `duration ${(report.durationMs / 1000).toFixed(1)}s / budget ${(
      report.budgetMs / 1000
    ).toFixed(0)}s`,
    `tests ${report.tests.length - failed.length}/${report.tests.length} passed`,
    `pending-content entries ${report.pending.length}`,
    `offline requests ${report.network.requests} (${report.network.externalRequests} external)`,
    `save writes ${report.save?.writeCount ?? 0}`,
  ];
  if (report.final !== null) {
    lines.push(
      `final caught ${report.final.caughtSpecies}/${report.final.targetSpeciesTotal}, unique ${report.final.uniqueSlotsAcquired}/${report.final.uniqueSlotsTotal}, quests ${report.final.completedQuests.length}`,
    );
  }
  if (report.crossBrowser !== null) {
    lines.push(
      report.crossBrowser.role === 'export'
        ? `S11 export to ${report.crossBrowser.counterpart}: ${report.crossBrowser.artifact ?? 'missing artifact'}`
        : `S11 import from ${report.crossBrowser.counterpart}: checked=${report.crossBrowser.checked} identical=${report.crossBrowser.identicalState}`,
    );
  }
  if (failed.length > 0) {
    lines.push(`failed tests: ${failed.map((test) => test.id).join(', ')}`);
  }
  for (const error of report.errors) {
    lines.push(`error: ${error}`);
  }
  return `${lines.join('\n')}\n`;
}

/** A defensive check used before the CLI prints or writes the report. */
export function asBrowserEvidenceReport(value: unknown): BrowserEvidenceReport {
  if (!isRecord(value)) {
    throw new Error('The browser evidence report must be an object.');
  }
  return value as unknown as BrowserEvidenceReport;
}

export type {
  HeadlessBoundaryRecord,
  HeadlessMatrixSummary,
  HeadlessPendingRecord,
  HeadlessStepEvidence,
  HeadlessTestRecord,
  HeadlessWriteRecord,
};
