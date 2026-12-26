import { rmSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  cleanupTempDirs,
  copyProductionContent,
  editJson,
  expectIssue,
  productionContentPath,
  readJson,
  runCli,
} from './support/content-fixtures';

afterEach(cleanupTempDirs);

function gate(contentDir: string) {
  const result = runCli('validate', ['--content-dir', contentDir, '--m1-gate']);
  return { result, report: JSON.parse(result.stdout) };
}

describe('pinned M1 content configuration', () => {
  it('checks in the M1 27-species starter selection independently of design/starters.json', () => {
    const pin = readJson(path.join(productionContentPath, 'design/m1-gate.json'));
    expect(pin).toMatchObject({
      schemaVersion: 1,
      family: 'm1-gate',
      starterSelection: { kind: 'subset' },
    });
    expect(pin.starterSelection.speciesIds).toHaveLength(27);

    const selection = readJson(
      path.join(productionContentPath, 'design/starters.json'),
    ).selection;
    expect(pin.starterSelection.speciesIds).toEqual(selection.speciesIds);
  });

  it('keeps the M1 gate green when the mutable design selection flips to all', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'design/starters.json'), (value) => {
      value.selection = { kind: 'all' };
    });

    const { result, report } = gate(contentDir);
    expect(result.status).toBe(0);
    expect(report).toMatchObject({
      ok: true,
      counts: {
        sliceStarterSpecies: 27,
        sliceMoveHandlers: 122,
        sliceAbilityHandlers: 68,
        sliceItemHandlers: 41,
      },
    });
  });

  it('derives slice coverage from the pin rather than the mutable selection', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'design/starters.json'), (value) => {
      value.selection = { kind: 'all' };
    });

    const result = runCli('coverage-slice', ['--content-dir', contentDir]);
    expect(result.status).toBe(0);
    const report = JSON.parse(result.stdout);
    expect(report.coverage.counts.starterSpecies).toBe(27);
    expect(report.coverage.starterSpeciesIds).toHaveLength(27);
  });

  it('fails the M1 gate when the pin drifts from the slice wild starter set', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'design/m1-gate.json'), (value) => {
      value.starterSelection.speciesIds =
        value.starterSelection.speciesIds.filter(
          (speciesId: string) => speciesId !== 'pidgey',
        );
    });

    const { result, report } = gate(contentDir);
    expect(result.status).toBe(1);
    expectIssue(
      report,
      'SLICE-STARTER-SELECTION',
      'design/m1-gate.json.starterSelection',
    );
  });

  it('fails the M1 gate when the checked-in pin is missing', () => {
    const contentDir = copyProductionContent();
    rmSync(path.join(contentDir, 'design/m1-gate.json'));

    const { result, report } = gate(contentDir);
    expect(result.status).toBe(1);
    expectIssue(report, 'M1-GATE-PIN-MISSING', 'design/m1-gate.json');
  });

  it('rejects a pin that names a species outside the starter pool', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'design/m1-gate.json'), (value) => {
      value.starterSelection.speciesIds[0] = 'missingno';
    });

    const { result, report } = gate(contentDir);
    expect(result.status).toBe(1);
    expectIssue(
      report,
      'M1-GATE-PIN-UNKNOWN-SPECIES',
      'design/m1-gate.json.starterSelection.speciesIds[0]',
    );
  });
});
