import { readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { computeAcquisitionPlanHash } from '@pokeworld/core';
import {
  assetsDirForContent,
  cleanupTempDirs,
  copyProductionContent,
  editJson,
  expectIssue,
  productionContentPath,
  readJson,
  repoRoot,
  runCli,
} from './support/content-fixtures';

afterEach(cleanupTempDirs);

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]!;
    if (quoted) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        field += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\n') {
      row.push(field);
      field = '';
      rows.push(row);
      row = [];
    } else if (char !== '\r') {
      field += char;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((entry) => entry.length > 0 && entry[0] !== '');
}

function csvRecords(fileName: string): Record<string, string>[] {
  const rows = parseCsv(readFileSync(path.join(repoRoot, 'research', fileName), 'utf8'));
  const [header, ...body] = rows;
  if (header === undefined) return [];
  return body.map((row) =>
    Object.fromEntries(header.map((column, index) => [column, row[index] ?? ''])),
  );
}

describe('M3 content-complete gate', () => {
  it('adds an explicit M3 gate while keeping the default M2 gate', () => {
    const scripts = readJson(path.join(repoRoot, 'package.json')).scripts;
    expect(scripts.validate).toBe(
      'tsx packages/content-pipeline/src/cli.ts validate --m2-gate',
    );
    expect(scripts['validate:m3-gate']).toBe(
      'tsx packages/content-pipeline/src/cli.ts validate --m3-gate',
    );
    expect(scripts['m3:coverage']).toBe(
      'tsx packages/content-pipeline/src/cli.ts coverage-m3',
    );
  });

  it('reports missing M3 content as M3 gaps without failing the retained contracts', () => {
    const result = runCli('validate', [
      '--content-dir',
      productionContentPath,
      '--m3-gate',
    ]);
    expect(result.status).toBe(1);
    const report = JSON.parse(result.stdout);
    expect(report).toMatchObject({
      scope: 'production',
      ok: false,
    });
    expect(report.issues.length).toBeGreaterThan(0);
    expect(
      report.issues.every((issue: any) => issue.code === 'M3-GAP'),
    ).toBe(true);
    expect(report.issues).toContainEqual(
      expect.objectContaining({
        code: 'M3-GAP',
        location: 'm3.maps.subAreas',
        expected: 57,
        actual: 4,
      }),
    );
    expect(report.issues).toContainEqual(
      expect.objectContaining({
        code: 'M3-GAP',
        location: 'm3.quests.legendaryMythical',
        expected: 94,
        actual: 1,
      }),
    );
    expect(report.issues).toContainEqual(
      expect.objectContaining({
        code: 'M3-GAP',
        location: 'm3.trainers.classes',
        expected: 12,
        actual: 0,
      }),
    );

    const categoryIds = Object.keys(report.m3Corpus.categories);
    for (const id of [
      'zones',
      'maps.subAreas',
      'lairs',
      'quests.legendaryMythical',
      'cast.supporting',
      'trainers.classes',
      'trainers.rosters',
      'gyms',
      'league.opponents',
      'rivals.battles',
      'glasshouseExhibits',
      'assets.forms',
      'assets.starters',
      'assets.artSlots',
      'assets.audioSlots',
    ]) {
      expect(categoryIds).toContain(id);
    }

    expect(report.m3Corpus).toMatchObject({
      schemaVersion: 1,
      scope: 'm3-corpus',
      ok: false,
      counts: {
        families: {
          'field-tasks': 1,
          'glasshouse-exhibits': 8,
          gyms: 1,
          league: 0,
          'rival-battles': 0,
          'trainer-classes': 0,
          'trainer-rosters': 0,
          'wild-entries': 487,
          'zone-appearances': 833,
          zones: 15,
        },
        maps: { subAreas: 4, confrontationRooms: 1 },
        lairs: 3,
        seamLayers: 0,
        waypoints: 4,
        quests: { legendaryMythical: 1, side: 1, main: 0, mainBeats: 0, miniBosses: 0 },
        cast: { supporting: 2, supportingStates: 2, battle: 1 },
        trainers: { rosterRows: 0 },
        assets: { forms: 86, starters: 27 },
      },
      categories: {
        'assets.forms': { expected: 1143, actual: 86, ok: false },
        'assets.starters': { expected: 312, actual: 27, ok: false },
        'assets.artSlots': { expected: 8097, actual: 698, ok: false },
        'assets.audioSlots': { expected: 2311, actual: 197, ok: false },
      },
    });
  });

  it('reports the same M3 corpus through the report-only command deterministically', () => {
    const first = runCli('coverage-m3', ['--content-dir', productionContentPath]);
    const second = runCli('coverage-m3', ['--content-dir', productionContentPath]);
    expect(first.status).toBe(1);
    expect(first.stdout).toBe(second.stdout);
    const report = JSON.parse(first.stdout);
    expect(report).toMatchObject({
      schemaVersion: 1,
      scope: 'm3-corpus',
      ok: false,
    });
    expect(report.gaps.length).toBe(41);
  });

  it('rejects every pair of gate modes', () => {
    for (const args of [
      ['--m1-gate', '--m2-gate'],
      ['--m1-gate', '--m3-gate'],
      ['--m2-gate', '--m3-gate'],
      ['--m1-gate', '--m2-gate', '--m3-gate'],
    ]) {
      const result = runCli('validate', [
        '--content-dir',
        productionContentPath,
        ...args,
      ]);
      expect(result.status).toBe(1);
      expectIssue(JSON.parse(result.stdout), 'GATE-MODE-CONFLICT', 'cli.gate');
    }
  });
});

describe('M3 corpus expectations', () => {
  it('matches the accepted design artifacts', () => {
    const expectations = readJson(
      path.join(productionContentPath, 'design/m3-gate.json'),
    );
    const layout = readJson(
      path.join(repoRoot, 'research/10-continent-layout.json'),
    );
    expect(expectations.world).toMatchObject({
      subAreas: layout.zones.reduce(
        (total: number, zone: any) => total + zone.sub_areas.length,
        0,
      ),
      lairs: layout.zones.reduce(
        (total: number, zone: any) => total + zone.lairs.length,
        0,
      ),
      seamLayers: layout.seam.layers.length,
      waypoints: layout.waypoints.length,
    });
    expect(expectations.familyCounts.zones).toBe(layout.zones.length + 1);
    expect(expectations.familyCounts['field-tasks']).toBe(
      layout.field_abilities.length,
    );

    const classes = csvRecords('17-trainer-classes.csv');
    const rosters = csvRecords('17-trainer-rosters.csv');
    const gyms = csvRecords('17-gym-teams.csv');
    const league = csvRecords('17-league-teams.csv');
    const rivals = csvRecords('17-rival-teams.csv');
    const support = csvRecords('18-supporting-cast.csv');
    const battleCast = csvRecords('17-cast.csv');
    expect(expectations.familyCounts['trainer-classes']).toBe(classes.length);
    expect(
      expectations.familyCounts['trainer-rosters'],
    ).toBe(
      new Set(
        rosters.map(
          (row) => `${row.class_id}/${row.tier}/${row.variant}`,
        ),
      ).size,
    );
    expect(expectations.trainers.rosterRows).toBe(rosters.length);
    expect(expectations.familyCounts.gyms).toBe(
      new Set(gyms.map((row) => row.team_id)).size,
    );
    expect(expectations.familyCounts.league).toBe(
      new Set(league.map((row) => row.cast_id)).size,
    );
    expect(expectations.familyCounts['rival-battles']).toBe(
      new Set(rivals.map((row) => row.battle_id)).size,
    );
    expect(expectations.cast.supporting).toBe(support.length);
    expect(expectations.cast.supportingStates).toBe(
      support.reduce(
        (total, row) => total + Number(row.dialogue_states),
        0,
      ),
    );
    expect(expectations.cast.battle).toBe(
      new Set(
        battleCast
          .filter((row) => row.side !== 'rival' && row.side !== 'field_lead')
          .map((row) => row.cast_id),
      ).size,
    );
    expect(expectations.quests).toMatchObject({
      legendaryMythical: 94,
      side: 31,
      maxSide: 34,
      standardPerZone: 2,
      main: 1,
      mainBeats: 6,
      miniBosses: 3,
    });
  });
});

describe('M2 gate pin', () => {
  it('preserves the M2 content scope, starter selection, asset scope, and slice plan', () => {
    const pin = readJson(
      path.join(productionContentPath, 'design/m2-gate.json'),
    );
    expect(pin).toMatchObject({
      schemaVersion: 1,
      family: 'm2-gate',
      starterSelection: { kind: 'all' },
      contentScope: {
        family: 'slice',
        zoneIds: ['hearthplain'],
        questIds: ['mythical.diancie', 'side.orchard-second-harvest'],
        gymIds: ['gym-hearthplain'],
        fieldTaskIds: ['bike-dash'],
        shopIds: ['shop-starter-town'],
        starterKitItemIds: ['poke-ball', 'potion'],
        rewardItemIds: ['miracle-seed'],
      },
      assetScope: {
        coverage: {
          zoneIds: ['hearthplain'],
          formKeys: ['diancie', 'carbink'],
          followEvolutions: true,
        },
      },
    });
    expect(pin.starterSpeciesIds).toHaveLength(312);
    expect(pin.assetScope.requiredArtSlots).toContain('sprite:player');
    expect(pin.assetScope.requiredArtSlots).toContain('ui:type-badge-fire');
    expect(pin.assetScope.requiredArtSlots).toContain('ui:ball-poke-ball');
    expect(pin.assetScope.requiredAudioSlots).toContain('music:field-hearthplain');
    expect(pin.acceptance).toMatchObject({
      manifestVersion: 1,
      contentVersion:
        'sha256-6f45ea2eea674478634a93b07e4566e0872188fdfecebfb3c104c930c77ea672',
      plan: {
        counts: { quests: 1, species: 72, steps: 74, variantFlags: 0 },
        scope: {
          questIds: ['mythical.diancie', 'side.orchard-second-harvest'],
          zoneIds: ['hearthplain'],
        },
      },
    });
    expect(pin.acceptance.planHash).toBe(
      computeAcquisitionPlanHash(pin.acceptance.plan),
    );

    const m1Pin = readJson(
      path.join(productionContentPath, 'design/m1-gate.json'),
    );
    expect(m1Pin.starterSelection.kind).toBe('subset');
    expect(m1Pin.starterSelection.speciesIds).toHaveLength(27);
  });

  it('keeps the pinned M2 gate green when live M3 scope, asset requirements, and asset content grow', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'design/slice.json'), (value) => {
      value.zoneIds.push('glimmerwood');
      value.questIds.push('side.m3-not-authored');
    });
    const assetsDir = assetsDirForContent(contentDir);
    editJson(path.join(assetsDir, 'manifest/scope.json'), (value) => {
      value.coverage.zoneIds.push('glimmerwood');
    });
    editJson(path.join(assetsDir, 'manifest/ui.json'), (value) => {
      value.requiredSlots.push('ui:screen-m3-gate-test');
      value.entries.push({
        ...value.entries[0],
        id: 'ui:screen-m3-gate-test',
      });
    });

    const result = runCli('validate', [
      '--content-dir',
      contentDir,
      '--m2-gate',
    ]);
    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({
      ok: true,
      issues: [],
    });
  });

  it('fails the M2 gate when the checked-in pin is missing or drifts', () => {
    const missingPin = copyProductionContent();
    rmSync(path.join(missingPin, 'design/m2-gate.json'));
    const missingResult = runCli('validate', [
      '--content-dir',
      missingPin,
      '--m2-gate',
    ]);
    expect(missingResult.status).toBe(1);
    expectIssue(
      JSON.parse(missingResult.stdout),
      'M2-GATE-PIN-MISSING',
      'design/m2-gate.json',
    );

    const driftPin = copyProductionContent();
    editJson(path.join(driftPin, 'design/m2-gate.json'), (value) => {
      value.starterSpeciesIds = value.starterSpeciesIds.filter(
        (speciesId: string) => speciesId !== 'pidgey',
      );
    });
    const driftResult = runCli('validate', [
      '--content-dir',
      driftPin,
      '--m2-gate',
    ]);
    expect(driftResult.status).toBe(1);
    expectIssue(
      JSON.parse(driftResult.stdout),
      'M2-GATE-PIN-STARTERS',
      'design/m2-gate.json.starterSpeciesIds',
    );

    const planDrift = copyProductionContent();
    editJson(path.join(planDrift, 'design/m2-gate.json'), (value) => {
      value.acceptance.planHash = `sha256-${'0'.repeat(64)}`;
    });
    const planDriftResult = runCli('validate', [
      '--content-dir',
      planDrift,
      '--m2-gate',
    ]);
    expect(planDriftResult.status).toBe(1);
    expectIssue(
      JSON.parse(planDriftResult.stdout),
      'ACQUISITION-PLAN-HASH',
      'design/m2-gate.json.acceptance.planHash',
    );
  });

  it('retains the M1 pin and keeps the pinned M1 gate green', () => {
    const result = runCli('validate', [
      '--content-dir',
      productionContentPath,
      '--m1-gate',
    ]);
    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({
      ok: true,
      issues: [],
      counts: { sliceStarterSpecies: 27 },
    });
  });
});
