import { describe, expect, it } from 'vitest';
import {
  BROWSER_ACCEPTANCE_BUDGET_MS,
  BROWSER_PROJECT_REQUIRED_TEST_IDS,
  BROWSER_REPORT_SCHEMA_VERSION,
  formatBrowserReportSummary,
  validateBrowserEvidenceReport,
  type BrowserEvidenceReport,
} from '../tools/acceptance/browser-report';
import { selectProjects } from '../tools/acceptance-browser';

const HASH_A = `sha256-${'a'.repeat(64)}`;
const HASH_B = `sha256-${'b'.repeat(64)}`;
const HASH_C = `sha256-${'c'.repeat(64)}`;
const FIXTURE_TEST_IDS = [
  ...BROWSER_PROJECT_REQUIRED_TEST_IDS.chromium,
  'browser.s11.cross-browser',
  'browser.plan.step:test',
  'lane.test',
] as const;
const FIXTURE_TESTS = FIXTURE_TEST_IDS.map((id) => ({
  id,
  status: 'passed' as const,
  durationMs: 1,
}));

function validReport(
  overrides: Partial<BrowserEvidenceReport> = {},
): BrowserEvidenceReport {
  const emptyMatrix = {
    contentVersion: HASH_A,
    pendingRowIds: [] as string[],
    pendingSubcaseIds: [] as string[],
    pendingContentIds: [] as string[],
    rows: [],
  };
  return {
    schemaVersion: BROWSER_REPORT_SCHEMA_VERSION,
    lane: 'browser',
    runType: 'acceptance',
    host: 'browser',
    project: 'chromium',
    informational: false,
    engine: 'chromium',
    engineVersion: '143.0.0',
    browserVersion: '143.0.0',
    os: { platform: 'linux', release: 'test', arch: 'x64' },
    timestamp: '2026-01-01T00:00:00.000Z',
    runId: 'run-1',
    status: 'passed',
    budgetMs: BROWSER_ACCEPTANCE_BUDGET_MS,
    durationMs: 100,
    contentVersion: HASH_A,
    contentFormatVersion: 1,
    saveSchemaVersion: 2,
    manifestVersion: 1,
    planHash: HASH_B,
    seeds: { bootstrap: 1, completion: 2, uniqueness: 3, 'save-integrity': 4 },
    content: {
      validationOk: true,
      validationIssueCount: 0,
      buildOk: true,
      counts: { species: 1 },
    },
    matrices: { unique: emptyMatrix, saveIntegrity: emptyMatrix },
    bootstrap: {
      starterSpeciesId: 'gligar',
      starterInstanceId: 'pokemon-1',
      caughtSpeciesIds: ['gligar'],
      variantFlags: [],
      uniqueSlotsAcquired: 0,
      completedQuests: [],
      fieldAbilityIds: [],
      discoveredWaypoints: [],
      checkpointValid: true,
      snapshotId: 'snapshot-1',
      checksum: HASH_C,
    },
    completion: {
      planStepCount: 1,
      executedStepCount: 1,
      wildSteps: 1,
      evolutionSteps: 0,
      questSteps: 0,
      throws: 1,
      steps: [
        {
          id: 'test',
          kind: 'wild',
          targetSpeciesId: 'gligar',
          scenarioSeed: 2,
          instanceId: 'pokemon-1',
          durationMs: 1,
          writesBefore: 0,
          writesAfter: 1,
          throws: 1,
        },
      ],
    },
    final: {
      caughtSpecies: 1,
      targetSpeciesCaught: 1,
      targetSpeciesTotal: 1,
      variantFlags: 0,
      targetVariantFlags: 0,
      uniqueSlotsAcquired: 0,
      uniqueSlotsTotal: 1,
      uniqueSlotOwners: [],
      uniqueLedger: [
        {
          speciesId: 'gligar',
          state: 'unacquired',
          ownerInstanceId: null,
          lineageState: 'unacquired',
        },
      ],
      variantFlagFormKeys: [],
      variantFlagTotal: 0,
      completedQuests: [],
      questSummary: [],
      completionMarks: [],
      fullPokedexComplete: false,
      saveFields: [],
      valid: true,
      activeSnapshotId: 'snapshot-2',
      checksum: HASH_C,
    },
    save: {
      writeCount: 1,
      successfulWrites: 1,
      failedWrites: 0,
      writes: [],
      autosaveTriggerCounts: {},
      validationIssueCount: 0,
    },
    boundaries: [
      {
        id: 'after-step:test',
        label: 'after the test step',
        afterStepId: 'test',
        reloaded: true,
        outcome: 'loaded',
        activeSnapshotId: 'snapshot-2',
        checksum: HASH_C,
        valid: true,
        caughtSpecies: 1,
        uniqueSlotsAcquired: 0,
        questsComplete: 0,
      },
    ],
    reloadRestart: { count: 2, pageReloads: 1, contextRestarts: 1 },
    faultInjection: {
      quota: {
        failedAsReported: true,
        activeSnapshotUnchanged: true,
        retrySucceeded: true,
      },
      barrier: { heldBeforeCommit: true, releasedAndCommitted: true },
    },
    offline: {
      downloadComplete: true,
      networkDisabledAt: '2026-01-01T00:00:01.000Z',
      serviceWorkerControlled: true,
    },
    network: { offline: true, requests: 0, externalRequests: 0, enforced: true },
    crossBrowser: {
      role: 'export',
      counterpart: 'firefox',
      slotId: 'slot-1',
      artifact: 'final-save.json',
      checked: false,
      identicalState: false,
      checksum: HASH_C,
    },
    pending: [],
    requiredTestIds: [...FIXTURE_TEST_IDS],
    tests: FIXTURE_TESTS,
    artifacts: {
      contentDir: null,
      bootstrapSave: null,
      finalSave: null,
      report: null,
      trace: null,
      screenshot: null,
      storageDump: null,
      profile: null,
    },
    errors: [],
    ...overrides,
  };
}

describe('browser acceptance evidence report', () => {
  it('accepts a complete passing Chromium report', () => {
    expect(validateBrowserEvidenceReport(validReport())).toEqual({
      ok: true,
      issues: [],
    });
  });

  it('accepts a passing Firefox report with a checked S11 import', () => {
    const report = validReport({
      project: 'firefox',
      engine: 'firefox',
      engineVersion: '143.0',
      crossBrowser: {
        role: 'import',
        counterpart: 'chromium',
        slotId: 'slot-2',
        artifact: 'chromium/final-save.json',
        checked: true,
        identicalState: true,
        checksum: HASH_C,
      },
    });
    expect(validateBrowserEvidenceReport(report).ok).toBe(true);
  });

  it('requires a checked S11 import from Chromium in a passing Firefox lane', () => {
    const report = validReport({ project: 'firefox' });
    const validation = validateBrowserEvidenceReport(report);
    expect(validation.ok).toBe(false);
    expect(validation.issues.join('\n')).toMatch(/S11 import from Chromium/);
  });

  it('requires the Chromium export artifact for S11', () => {
    const report = validReport({
      crossBrowser: {
        role: 'export',
        counterpart: 'firefox',
        slotId: 'slot-1',
        artifact: null,
        checked: false,
        identicalState: false,
        checksum: HASH_C,
      },
    });
    const validation = validateBrowserEvidenceReport(report);
    expect(validation.ok).toBe(false);
    expect(validation.issues.join('\n')).toMatch(/S11 export handed to Firefox/);
  });

  it('treats WebKit as informational and rejects an informational gating lane', () => {
    expect(
      validateBrowserEvidenceReport(
        validReport({ project: 'webkit', informational: true }),
      ).ok,
    ).toBe(true);
    const reported = validateBrowserEvidenceReport(
      validReport({ informational: true }),
    );
    expect(reported.ok).toBe(false);
    expect(reported.issues.join('\n')).toMatch(/must not be informational/);
    const webkit = validateBrowserEvidenceReport(
      validReport({ project: 'webkit', informational: false }),
    );
    expect(webkit.ok).toBe(false);
    expect(webkit.issues.join('\n')).toMatch(/WebKit lane is informational/);
  });

  it('fails a passing report with a missing required test', () => {
    const validation = validateBrowserEvidenceReport(
      validReport({ tests: [] }),
    );
    expect(validation.ok).toBe(false);
    expect(validation.issues.join('\n')).toMatch(/required test id "lane.test"/);
  });

  it('fails a report with an offline request or an incomplete download', () => {
    const validation = validateBrowserEvidenceReport(
      validReport({
        network: { offline: true, requests: 1, externalRequests: 2, enforced: true },
        offline: {
          downloadComplete: false,
          networkDisabledAt: null,
          serviceWorkerControlled: false,
        },
      }),
    );
    expect(validation.ok).toBe(false);
    expect(validation.issues.join('\n')).toMatch(/zero offline network requests/);
    expect(validation.issues.join('\n')).toMatch(/zero external requests/);
    expect(validation.issues.join('\n')).toMatch(/full offline download/);
    expect(validation.issues.join('\n')).toMatch(/active service worker/);
  });

  it('fails a report without a browser-context restart boundary', () => {
    const validation = validateBrowserEvidenceReport(
      validReport({
        reloadRestart: { count: 1, pageReloads: 1, contextRestarts: 0 },
      }),
    );
    expect(validation.ok).toBe(false);
    expect(validation.issues.join('\n')).toMatch(/browser-context restart/);
  });

  it('fails an over-budget report', () => {
    const validation = validateBrowserEvidenceReport(
      validReport({ durationMs: BROWSER_ACCEPTANCE_BUDGET_MS + 1 }),
    );
    expect(validation.ok).toBe(false);
    expect(validation.issues.join('\n')).toMatch(/exceeded its time budget/);
  });

  it('fails a failed report with no error and a report with transient fields', () => {
    const failed = validateBrowserEvidenceReport(
      validReport({ status: 'failed', errors: [] }),
    );
    expect(failed.ok).toBe(false);
    expect(failed.issues.join('\n')).toMatch(/must carry at least one error/);
    const transient = validateBrowserEvidenceReport(
      validReport({ final: { ...validReport().final!, saveFields: ['rngState'] } }),
    );
    expect(transient.ok).toBe(false);
    expect(transient.issues.join('\n')).toMatch(/transient field "rngState"/);
  });

  it('formats the browser lane summary with engine, offline, and S11 evidence', () => {
    const summary = formatBrowserReportSummary(
      validReport({
        project: 'firefox',
        crossBrowser: {
          role: 'import',
          counterpart: 'chromium',
          slotId: 'slot-2',
          artifact: 'chromium/final-save.json',
          checked: true,
          identicalState: true,
          checksum: HASH_C,
        },
      }),
    );
    expect(summary).toContain('browser acceptance (firefox): passed');
    expect(summary).toContain('engine chromium 143.0.0');
    expect(summary).toContain('offline requests 0 (0 external)');
    expect(summary).toContain(
      'S11 import from chromium: checked=true identical=true',
    );
    expect(formatBrowserReportSummary(validReport())).toContain(
      'S11 export to firefox: final-save.json',
    );
  });
});

describe('browser acceptance lane selection', () => {
  it('defaults to the two gating browsers in Chromium-then-Firefox order', () => {
    expect(selectProjects(undefined)).toEqual({
      projects: ['chromium', 'firefox'],
      error: null,
    });
    expect(selectProjects([])).toEqual({
      projects: ['chromium', 'firefox'],
      error: null,
    });
  });

  it('accepts an explicit project selector and the all alias in a stable order', () => {
    expect(selectProjects(['firefox', 'chromium'])).toEqual({
      projects: ['chromium', 'firefox'],
      error: null,
    });
    expect(selectProjects(['all'])).toEqual({
      projects: ['chromium', 'firefox', 'webkit'],
      error: null,
    });
    expect(selectProjects(['webkit'])).toEqual({
      projects: ['webkit'],
      error: null,
    });
  });

  it('rejects an unknown browser project', () => {
    const selection = selectProjects(['safari']);
    expect(selection.projects).toEqual([]);
    expect(selection.error).toMatch(/Unknown browser project "safari"/);
  });
});
