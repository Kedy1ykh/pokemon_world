import { describe, expect, it } from 'vitest';
import {
  HEADLESS_REPORT_SCHEMA_VERSION,
  validateHeadlessEvidenceReport,
  type HeadlessEvidenceReport,
} from '../tools/acceptance/headless-report';
import {
  beatObjectiveFlags,
  collectSnapshotKeys,
  distinguishingToken,
  expectedUniquePendingRows,
  fixtureSchemaVersions,
  pathToTile,
  withoutChecksum,
} from '../tools/acceptance/headless-pilot';
import {
  type SaveContentFacts,
} from '@pokeworld/core';
import { TOWN_START, testTownMap } from './support/world-fixtures';

const HASH_A = `sha256-${'a'.repeat(64)}`;
const HASH_B = `sha256-${'b'.repeat(64)}`;
const HASH_C = `sha256-${'c'.repeat(64)}`;

function validReport(): HeadlessEvidenceReport {
  const emptyMatrix = {
    contentVersion: HASH_A,
    pendingRowIds: [] as string[],
    pendingSubcaseIds: [] as string[],
    pendingContentIds: [] as string[],
    rows: [],
  };
  return {
    schemaVersion: HEADLESS_REPORT_SCHEMA_VERSION,
    lane: 'headless',
    runType: 'acceptance',
    host: 'headless-node',
    engine: 'node',
    engineVersion: 'v22.0.0',
    os: { platform: 'linux', release: 'test', arch: 'x64' },
    timestamp: '2026-01-01T00:00:00.000Z',
    runId: 'run-1',
    status: 'passed',
    budgetMs: 1000,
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
      steps: [],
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
      completedQuests: [],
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
    reloadRestart: { count: 1 },
    faultInjection: {
      quota: {
        failedAsReported: true,
        activeSnapshotUnchanged: true,
        retrySucceeded: true,
      },
      barrier: { heldBeforeCommit: true, releasedAndCommitted: true },
    },
    network: { offline: true, requests: 0, enforced: true },
    pending: [],
    requiredTestIds: ['lane.test'],
    tests: [{ id: 'lane.test', status: 'passed', durationMs: 1 }],
    artifacts: {
      contentDir: null,
      bootstrapSave: null,
      finalSave: null,
      report: null,
    },
    errors: [],
  };
}

describe('headless acceptance evidence report', () => {
  it('accepts a complete passing report', () => {
    expect(validateHeadlessEvidenceReport(validReport())).toEqual({
      ok: true,
      issues: [],
    });
  });

  it('fails a passing report with a missing required test', () => {
    const report = validReport();
    const validation = validateHeadlessEvidenceReport({
      ...report,
      tests: [],
    });
    expect(validation.ok).toBe(false);
    expect(validation.issues.join('\n')).toMatch(/required test id "lane.test"/);
  });

  it('fails a passing report with a failed required test or a failed test', () => {
    const report = validReport();
    const validation = validateHeadlessEvidenceReport({
      ...report,
      tests: [{ id: 'lane.test', status: 'failed', durationMs: 1 }],
    });
    expect(validation.ok).toBe(false);
    expect(validation.issues.join('\n')).toMatch(/did not pass/);
    expect(validation.issues.join('\n')).toMatch(/still carries failed tests/);
  });

  it('fails an over-budget passing report', () => {
    const report = validReport();
    const validation = validateHeadlessEvidenceReport({
      ...report,
      durationMs: report.budgetMs + 1,
    });
    expect(validation.ok).toBe(false);
    expect(validation.issues.join('\n')).toMatch(/exceeded its time budget/);
  });

  it('fails a pending entry with no missing-content ids', () => {
    const report = validReport();
    const validation = validateHeadlessEvidenceReport({
      ...report,
      pending: [{ id: 'S13.completion-autosave', pendingContentIds: [] }],
    });
    expect(validation.ok).toBe(false);
    expect(validation.issues.join('\n')).toMatch(/no missing-content ids/);
  });

  it('fails a report whose save carries transient fields', () => {
    const report = validReport();
    const validation = validateHeadlessEvidenceReport({
      ...report,
      final: { ...report.final!, saveFields: ['rngState'] },
    });
    expect(validation.ok).toBe(false);
    expect(validation.issues.join('\n')).toMatch(/transient field "rngState"/);
  });

  it('fails a passing report with missing versions or a network request', () => {
    const report = validReport();
    const validation = validateHeadlessEvidenceReport({
      ...report,
      contentVersion: null,
      planHash: null,
      content: { ...report.content, counts: null },
      network: { offline: true, requests: 1, enforced: true },
    });
    expect(validation.ok).toBe(false);
    expect(validation.issues.join('\n')).toMatch(/contentVersion/);
    expect(validation.issues.join('\n')).toMatch(/planHash/);
    expect(validation.issues.join('\n')).toMatch(/zero network requests/);
  });

  it('fails a failed report with no recorded error', () => {
    const report = validReport();
    const validation = validateHeadlessEvidenceReport({
      ...report,
      status: 'failed',
      errors: [],
      tests: [{ id: 'lane.test', status: 'failed', durationMs: 1 }],
    });
    expect(validation.ok).toBe(false);
    expect(validation.issues.join('\n')).toMatch(/must carry at least one error/);
  });
});

describe('headless pilot quest-driving helpers', () => {
  it('collects the objective flags in declaration order', () => {
    expect(
      beatObjectiveFlags({
        id: 'singing-seam',
        objectives: [
          { doneWhen: { flag: 'world.diancie.quarry-master-heard' } },
          {
            progress: {
              flags: [
                'world.diancie.crack-line.1',
                'world.diancie.crack-line.2',
                'world.diancie.crack-line.3',
                'world.diancie.dance-marks-read',
              ],
            },
          },
          { doneWhen: { uniqueSlot: { speciesId: 'diancie', state: 'acquired' } } },
        ],
      }),
    ).toEqual([
      'world.diancie.quarry-master-heard',
      'world.diancie.crack-line.1',
      'world.diancie.crack-line.2',
      'world.diancie.crack-line.3',
      'world.diancie.dance-marks-read',
    ]);
  });

  it('finds the distinguishing token for the Diancie pegs and seams', () => {
    const pegs = [
      'mythical.diancie.peg-bow-held',
      'mythical.diancie.peg-brace-held',
      'mythical.diancie.peg-bloom-held',
    ];
    expect(pegs.map((flag) => distinguishingToken(pegs, flag))).toEqual([
      'bow',
      'brace',
      'bloom',
    ]);
    const seams = [
      'mythical.diancie.strut-bow-held',
      'mythical.diancie.strut-brace-held',
      'mythical.diancie.strut-bloom-held',
    ];
    expect(seams.map((flag) => distinguishingToken(seams, flag))).toEqual([
      'bow',
      'brace',
      'bloom',
    ]);
  });

  it('collects nested snapshot keys and strips the checksum', () => {
    const value = {
      checksum: HASH_C,
      nested: { rngState: 1, list: [{ battle: 2 }] },
    };
    expect(new Set(collectSnapshotKeys(value))).toEqual(
      new Set(['checksum', 'nested', 'rngState', 'list', 'battle']),
    );
    expect(Object.keys(withoutChecksum(value as never)).sort()).toEqual([
      'nested',
    ]);
  });

  it('derives pending rows from content facts and quests', () => {
    const facts: SaveContentFacts = {
      species: [],
      forms: [],
      abilityIds: [],
      natureIds: [],
      moveIds: [],
      itemIds: [],
      uniqueSpeciesIds: [],
      variantFlagFormKeys: [],
      perSaveAlternatives: [],
      uniqueEvolutionRoutes: [],
      itemLimits: [],
      mapSiteIds: [],
      starterPoolSpeciesIds: [],
    };
    const quests = {
      contentVersion: HASH_A,
      quests: {},
      discoveries: {},
      flags: [],
      flagGroups: {},
    };
    const pending = expectedUniquePendingRows(facts, quests, {
      speciesIds: [],
      formKeys: [],
      questIds: [],
    });
    expect(pending).toEqual([
      'U2',
      'U3',
      'U4',
      'U5',
      'U6',
      'U7',
      'U8',
      'U9',
      'U10',
      'U11',
      'U12',
      'U13',
      'U14',
      'U15',
      'U16',
      'U18',
      'U20',
    ]);
  });

  it('reads immutable save fixture schema versions from disk', () => {
    expect(fixtureSchemaVersions('tests/fixtures/save')).toEqual([1, 2]);
  });

  it('finds a walkable path around encounter tiles', () => {
    const path = pathToTile(testTownMap(), TOWN_START, '4,2', new Set());
    expect(path).not.toBeNull();
    expect(path?.length).toBeGreaterThan(0);
  });
});
