import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  assetsDirForContent,
  cleanupTempDirs,
  copyProductionContent,
  editJson,
  expectIssue,
  productionContentPath,
  readJson,
  runCli,
} from './support/content-fixtures';

afterEach(cleanupTempDirs);

function runCoverage(contentDir: string = productionContentPath) {
  const result = runCli('coverage-assets', ['--content-dir', contentDir]);
  return { result, report: JSON.parse(result.stdout) };
}

function validate(contentDir: string) {
  const result = runCli('validate', ['--content-dir', contentDir, '--m1-gate']);
  return { result, report: JSON.parse(result.stdout) };
}

describe('asset coverage report', () => {
  it('enumerates every form, starter, and audio slot with M2 and M3 classification deterministically', () => {
    const first = runCoverage();
    const second = runCoverage();
    expect(first.result.status).toBe(0);
    expect(second.result.status).toBe(0);
    expect(second.result.stdout).toBe(first.result.stdout);
    expect(first.result.stdout).not.toMatch(/\d{4}-\d{2}-\d{2}T\d{2}:/);

    const report = first.report;
    expect(report).toMatchObject({
      ok: true,
      scope: 'asset-coverage',
      issues: [],
      counts: {
        forms: { total: 1143, m2Required: 371, m3Pending: 772 },
        starters: { total: 312, m2Required: 312, m3Pending: 0 },
        artSlots: {
          total: 8822,
          m2Required: 3418,
          m3Pending: 5404,
          present: 8774,
          placeholder: 48,
          missing: 0,
        },
        audioSlots: {
          total: 2355,
          m2Required: 811,
          m3Pending: 1544,
          present: 2355,
          placeholder: 0,
          missing: 0,
        },
        entries: { total: 11180, final: 11129, placeholder: 51 },
      },
    });
    expect(Object.keys(report.forms)).toHaveLength(1143);
    expect(Object.keys(report.starters)).toHaveLength(312);

    expect(report.forms.pidgey).toMatchObject({
      speciesId: 'pidgey',
      classification: 'm2-required',
    });
    expect(report.artSlots['battle:pidgey']).toEqual(['m2-required', 'present']);
    expect(report.artSlots['battle-animated:pidgey']).toEqual([
      'm2-required',
      'present',
    ]);
    expect(report.artSlots['dex:pidgey']).toEqual(['m2-required', 'present']);
    expect(report.artSlots['overworld:pidgey']).toEqual([
      'm2-required',
      'present',
    ]);
    expect(report.audioSlots['cry:pidgey']).toEqual(['m2-required', 'present']);
    expect(report.audioSlots['cry-fallback:pidgey']).toEqual([
      'm2-required',
      'present',
    ]);
    expect(report.forms.bulbasaur).toMatchObject({
      classification: 'm2-required',
    });

    expect(report.starters.pidgey).toMatchObject({
      formKey: 'pidgey',
      classification: 'm2-required',
    });
    expect(report.starters.bulbasaur).toMatchObject({
      formKey: 'bulbasaur',
      classification: 'm2-required',
    });

    expect(report.audioSlots['music:title']).toEqual(['m2-required', 'present']);
    expect(report.artSlots['env:backdrop-anomaly']).toEqual([
      'm2-required',
      'present',
    ]);
    expect(report.artSlots['env:backdrop-forest']).toEqual([
      'm2-required',
      'present',
    ]);
    expect(report.artSlots['ui:screen-party']).toEqual([
      'm2-required',
      'present',
    ]);
    expect(report.audioSlots['cry:pidgey']).toEqual(['m2-required', 'present']);
    expect(report.audioSlots['cry:bulbasaur']).toEqual([
      'm2-required',
      'present',
    ]);
    expect(report.audioSlots['cry-fallback:bulbasaur']).toEqual([
      'm2-required',
      'present',
    ]);
    expect(report.artSlots['overworld:trumbeak']).toEqual([
      'm2-required',
      'placeholder',
    ]);
    expect(report.artSlots['battle:bulbasaur']).toEqual([
      'm2-required',
      'present',
    ]);

    expect(report.gaps.missingM2Required).toEqual([]);
    expect(report.gaps.fallbackProblems).toEqual([]);
    expect(report.gaps.placeholders).toHaveLength(51);
    expect(report.gaps.placeholders).toEqual(
      expect.arrayContaining([
        'overworld:trumbeak',
        'placeholder:art',
        'placeholder:audio-loop',
        'placeholder:audio-one-shot',
      ]),
    );
    // Final slice slots are never replaced by derived placeholders.
    expect(report.gaps.placeholders).not.toContain('battle:pidgey');
    expect(report.gaps.placeholders).not.toContain('cry-fallback:pidgey');
    expect(report.gaps.placeholders).not.toContain('battle:bulbasaur');
    expect(report.gaps.placeholders).not.toContain('overworld:bulbasaur');
    expect(report.gaps.placeholders).not.toContain('cry:bulbasaur');
    expect(report.gaps.placeholders).not.toContain('cry-fallback:bulbasaur');
    expect(report.gaps.missingM3Pending).toHaveLength(0);
    expect(report.gaps.missingM3Pending).not.toContain('battle:bulbasaur');
    expect(report.gaps.missingM3Pending).not.toContain('cry-fallback:bulbasaur');
    expect(report.gaps.missingM3Pending).not.toContain('battle:venusaur');
    expect(report.gaps.missingM3Pending).not.toContain('overworld:venusaur');
    expect(report.gaps.missingM3Pending).not.toContain('cry:venusaur');
    expect(report.gaps.missingM3Pending).not.toContain('cry-fallback:venusaur');
  });
});

describe('asset coverage validation', () => {
  it('fails for a missing required M2 slot and reports the gap', () => {
    const contentDir = copyProductionContent();
    editJson(
      `${assetsDirForContent(contentDir)}/manifest/audio.json`,
      (value: any) => {
        const index = value.entries.findIndex(
          (entry: any) => entry.id === 'music:title',
        );
        expect(index).toBeGreaterThanOrEqual(0);
        value.entries.splice(index, 1);
      },
    );
    const validation = validate(contentDir);
    expect(validation.result.status).toBe(1);
    expectIssue(validation.report, 'ASSET-MISSING', 'assets.music:title');

    const coverage = runCoverage(contentDir);
    expect(coverage.result.status).toBe(1);
    expect(coverage.report.ok).toBe(false);
    expect(coverage.report.gaps.missingM2Required).toContain('music:title');
  });

  it('reports M3-pending gaps without failing validation', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(assetsDirForContent(contentDir), 'manifest/forms.json'),
      (value: any) => {
        const index = value.entries.findIndex(
          (entry: any) => entry.id === 'overworld:abomasnow',
        );
        expect(index).toBeGreaterThanOrEqual(0);
        value.entries.splice(index, 1);
      },
    );
    const validation = validate(contentDir);
    expect(validation.result.status).toBe(0);
    const coverage = runCoverage(contentDir);
    expect(coverage.result.status).toBe(0);
    expect(coverage.report.gaps.missingM3Pending).toEqual(
      expect.arrayContaining(['overworld:abomasnow']),
    );
  });

  it('classifies starter slots from the live selection while the M1 pin stays at 27', () => {
    const live = runCoverage();
    expect(live.result.status).toBe(0);
    expect(live.report.counts.starters).toEqual({
      total: 312,
      m2Required: 312,
      m3Pending: 0,
    });
    expect(live.report.gaps.missingM2Required).toEqual([]);
    expect(live.report.artSlots['battle:bulbasaur']).toEqual([
      'm2-required',
      'present',
    ]);

    const pin = readJson(
      path.join(productionContentPath, 'design/m1-gate.json'),
    );
    const contentDir = copyProductionContent();
    editJson(`${contentDir}/design/starters.json`, (value: any) => {
      value.selection = { kind: 'subset', speciesIds: pin.starterSelection.speciesIds };
    });
    const coverage = runCoverage(contentDir);
    expect(coverage.result.status).toBe(0);
    expect(coverage.report.counts.starters).toEqual({
      total: 312,
      m2Required: 27,
      m3Pending: 285,
    });
    expect(coverage.report.counts.forms).toMatchObject({
      m2Required: 86,
      m3Pending: 1057,
    });
    expect(coverage.report.artSlots['battle:bulbasaur']).toEqual([
      'm3-pending',
      'present',
    ]);
    expect(coverage.report.gaps.missingM2Required).toEqual([]);

    const validation = validate(contentDir);
    expect(validation.result.status).toBe(0);
    expect(validation.report).toMatchObject({
      ok: true,
      counts: { sliceStarterSpecies: 27 },
    });
    expect(
      validation.report.issues.some(
        (issue: any) => issue.code === 'ASSET-MISSING',
      ),
    ).toBe(false);

    const cumulative = runCli('validate', [
      '--content-dir',
      contentDir,
      '--m2-gate',
    ]);
    expect(cumulative.status).toBe(1);
    const cumulativeReport = JSON.parse(cumulative.stdout);
    expectIssue(
      cumulativeReport,
      'M2-STARTER-SELECTION',
      'design/starters.json.selection',
    );
    expect(
      cumulativeReport.issues.some(
        (issue: any) => issue.code === 'ASSET-MISSING',
      ),
    ).toBe(false);
  });

  it('does not mask missing final slots on a slice form', () => {
    const contentDir = copyProductionContent();
    editJson(`${contentDir}/design/starters.json`, (value: any) => {
      value.selection = { kind: 'all' };
    });
    editJson(
      `${assetsDirForContent(contentDir)}/manifest/forms.json`,
      (value: any) => {
        const index = value.entries.findIndex(
          (entry: any) => entry.id === 'battle:pidgey',
        );
        expect(index).toBeGreaterThanOrEqual(0);
        value.entries.splice(index, 1);
      },
    );
    const coverage = runCoverage(contentDir);
    expect(coverage.result.status).toBe(1);
    expect(coverage.report.gaps.missingM2Required).toContain('battle:pidgey');
    expect(coverage.report.gaps.placeholders).not.toContain('battle:pidgey');
  });

  it('reports dangling and cyclic fallback chains', () => {
    const danglingDir = copyProductionContent();
    editJson(`${assetsDirForContent(danglingDir)}/manifest/audio.json`, (value: any) => {
      const entry = value.entries.find(
        (candidate: any) => candidate.id === 'music:title',
      );
      entry.fallback = ['placeholder:missing'];
    });
    const dangling = runCoverage(danglingDir);
    expect(dangling.result.status).toBe(1);
    expect(dangling.report.ok).toBe(false);
    expect(dangling.report.gaps.fallbackProblems).toContain('music:title');
    expect(dangling.report.issues).toContainEqual(
      expect.objectContaining({
        code: 'ASSET-DANGLING',
        location: 'assets.music:title.fallback[0]',
      }),
    );

    const cycleDir = copyProductionContent();
    editJson(`${assetsDirForContent(cycleDir)}/manifest/audio.json`, (value: any) => {
      const title = value.entries.find(
        (candidate: any) => candidate.id === 'music:title',
      );
      const loop = value.entries.find(
        (candidate: any) => candidate.id === 'placeholder:audio-loop',
      );
      title.fallback = ['placeholder:audio-loop'];
      loop.fallback = ['music:title'];
    });
    const cycle = runCoverage(cycleDir);
    expect(cycle.result.status).toBe(1);
    expect(cycle.report.ok).toBe(false);
    expect(cycle.report.gaps.fallbackProblems).toEqual(
      expect.arrayContaining(['music:title', 'placeholder:audio-loop']),
    );
    expect(cycle.report.issues).toContainEqual(
      expect.objectContaining({ code: 'ASSET-FALLBACK-CYCLE' }),
    );
  });

  it('fails for malformed provenance and reports the asset issue', () => {
    const contentDir = copyProductionContent();
    editJson(`${assetsDirForContent(contentDir)}/manifest/audio.json`, (value: any) => {
      const entry = value.entries.find(
        (candidate: any) => candidate.id === 'music:title',
      );
      entry.url = 'http://example.com/title.ogg';
    });
    const validation = validate(contentDir);
    expect(validation.result.status).toBe(1);
    expectIssue(validation.report, 'ASSET-PROVENANCE', 'assets.music:title.url');

    const coverage = runCoverage(contentDir);
    expect(coverage.result.status).toBe(1);
    expect(coverage.report.ok).toBe(false);
    expect(coverage.report.issues).toContainEqual(
      expect.objectContaining({
        code: 'ASSET-PROVENANCE',
        location: 'assets.music:title.url',
      }),
    );
  });
});
