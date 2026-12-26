import { afterEach, describe, expect, it } from 'vitest';
import {
  assetsDirForContent,
  cleanupTempDirs,
  copyProductionContent,
  editJson,
  expectIssue,
  productionContentPath,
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
        forms: { total: 1143, m2Required: 86, m3Pending: 1057 },
        starters: { total: 312, m2Required: 27, m3Pending: 285 },
        artSlots: { total: 8063, m2Required: 664, m3Pending: 7399 },
        audioSlots: { total: 2311, m2Required: 197, m3Pending: 2114 },
        entries: { total: 864, final: 860, placeholder: 4 },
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
      classification: 'm3-pending',
    });

    expect(report.starters.pidgey).toMatchObject({
      formKey: 'pidgey',
      classification: 'm2-required',
    });
    expect(report.starters.bulbasaur).toMatchObject({
      formKey: 'bulbasaur',
      classification: 'm3-pending',
    });

    expect(report.audioSlots['music:title']).toEqual(['m2-required', 'present']);
    expect(report.audioSlots['cry:pidgey']).toEqual(['m2-required', 'present']);
    expect(report.audioSlots['cry:bulbasaur']).toEqual([
      'm3-pending',
      'missing',
    ]);
    expect(report.audioSlots['cry-fallback:bulbasaur']).toEqual([
      'm3-pending',
      'missing',
    ]);
    expect(report.artSlots['overworld:trumbeak']).toEqual([
      'm2-required',
      'placeholder',
    ]);
    expect(report.artSlots['battle:bulbasaur']).toEqual([
      'm3-pending',
      'missing',
    ]);

    expect(report.gaps).toMatchObject({
      missingM2Required: [],
      fallbackProblems: [],
      placeholders: [
        'overworld:trumbeak',
        'placeholder:art',
        'placeholder:audio-loop',
        'placeholder:audio-one-shot',
      ],
    });
    expect(report.gaps.missingM3Pending).toContain('battle:bulbasaur');
    expect(report.gaps.missingM3Pending).toContain('cry-fallback:bulbasaur');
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
    const validation = validate(productionContentPath);
    expect(validation.result.status).toBe(0);
    const coverage = runCoverage();
    expect(coverage.result.status).toBe(0);
    expect(coverage.report.gaps.missingM3Pending.length).toBeGreaterThan(0);
    expect(coverage.report.gaps.missingM3Pending).toContain('battle:bulbasaur');
  });

  it('classifies starter slots from the starter selection configuration', () => {
    const contentDir = copyProductionContent();
    editJson(`${contentDir}/design/starters.json`, (value: any) => {
      value.selection = { kind: 'all' };
    });
    const coverage = runCoverage(contentDir);
    expect(coverage.result.status).toBe(1);
    expect(coverage.report.counts.starters).toEqual({
      total: 312,
      m2Required: 312,
      m3Pending: 0,
    });
    expect(coverage.report.gaps.missingM2Required).toContain('battle:bulbasaur');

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
    expectIssue(
      JSON.parse(cumulative.stdout),
      'ASSET-MISSING',
      'assets.battle:bulbasaur',
    );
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
