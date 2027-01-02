import { rmSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { computeAcquisitionPlanHash } from '@pokeworld/core';
import {
  deriveM3CorpusReport,
  type FamilyRecords,
  type M3CorpusInput,
} from '@pokeworld/content-pipeline';
import {
  assetsDirForContent,
  cleanupTempDirs,
  copyProductionContent,
  csvRecords,
  editJson,
  expectIssue,
  productionContentPath,
  readJson,
  repoRoot,
  runCli,
} from './support/content-fixtures';

afterEach(cleanupTempDirs);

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

  it('validates the complete wave 3-4 content corpus without failing the retained contracts', () => {
    const result = runCli('validate', [
      '--content-dir',
      productionContentPath,
      '--m3-gate',
    ]);
    expect(result.status).toBe(0);
    const report = JSON.parse(result.stdout);
    expect(report).toMatchObject({
      scope: 'production',
      ok: true,
    });
    expect(
      report.issues.filter((issue: any) => issue.code === 'M3-GAP'),
    ).toEqual([]);
    const categoryIds = Object.keys(report.m3Corpus.categories);
    for (const id of [
      'zones',
      'maps.subAreas',
      'maps.confrontationRooms',
      'lairs',
      'seamLayers',
      'waypoints',
      'quests.legendaryMythical',
      'quests.side',
      'quests.main',
      'quests.mainBeats',
      'quests.miniBosses',
      'cast.supporting',
      'cast.supportingStates',
      'cast.battle',
      'trainers.classes',
      'trainers.rosters',
      'trainers.rosterRows',
      'gyms',
      'league.opponents',
      'rivals.battles',
      'glasshouseExhibits',
      'assets.forms',
      'assets.starters',
      'assets.artSlots',
      'assets.audioSlots',
      'assets.fallbacks',
    ]) {
      expect(categoryIds).toContain(id);
    }
    for (const category of Object.values(report.m3Corpus.categories)) {
      expect((category as { ok: boolean }).ok).toBe(true);
    }

    expect(report.m3Corpus).toMatchObject({
      schemaVersion: 1,
      scope: 'm3-corpus',
      ok: true,
      issues: [],
      gaps: [],
      counts: {
        families: {
          'field-tasks': 4,
          'glasshouse-exhibits': 8,
          gyms: 8,
          league: 6,
          'rival-battles': 5,
          'trainer-classes': 12,
          'trainer-rosters': 96,
          'wild-entries': 487,
          'zone-appearances': 833,
          zones: 15,
        },
        zones: 15,
        wildEntries: 487,
        zoneAppearances: 833,
        glasshouseExhibits: 8,
        fieldTasks: 4,
        gyms: 8,
        trainerClasses: 12,
        trainerRosters: 96,
        trainerPlacements: 88,
        rivalBattles: 5,
        leagueOpponents: 5,
        maps: { subAreas: 57, confrontationRooms: 94 },
        lairs: 42,
        seamLayers: 3,
        waypoints: 60,
        quests: { legendaryMythical: 94, side: 31, main: 1, mainBeats: 6, miniBosses: 3 },
        cast: { supporting: 30, supportingStates: 94, battle: 13 },
        trainers: { rosterRows: 288 },
        assets: {
          forms: 1143,
          starters: 312,
          artSlots: 8822,
          audioSlots: 2355,
        },
      },
      categories: {
        zones: { expected: 15, actual: 15, ok: true },
        wildEntries: { expected: 487, actual: 487, ok: true },
        zoneAppearances: { expected: 833, actual: 833, ok: true },
        glasshouseExhibits: { expected: 8, actual: 8, ok: true },
        fieldTasks: { expected: 4, actual: 4, ok: true },
        gyms: { expected: 8, actual: 8, ok: true },
        'maps.subAreas': { expected: 57, actual: 57, ok: true },
        'maps.confrontationRooms': { expected: 94, actual: 94, ok: true },
        lairs: { expected: 42, actual: 42, ok: true },
        seamLayers: { expected: 3, actual: 3, ok: true },
        waypoints: { expected: 60, actual: 60, ok: true },
        'quests.legendaryMythical': { expected: 94, actual: 94, ok: true },
        'quests.side': { expected: 31, max: 34, actual: 31, ok: true },
        'quests.main': { expected: 1, actual: 1, ok: true },
        'quests.mainBeats': { expected: 6, actual: 6, ok: true },
        'quests.miniBosses': { expected: 3, actual: 3, ok: true },
        'cast.supporting': { expected: 30, actual: 30, ok: true },
        'cast.supportingStates': { expected: 94, actual: 94, ok: true },
        'cast.battle': { expected: 13, actual: 13, ok: true },
        'trainers.classes': { expected: 12, actual: 12, ok: true },
        'trainers.rosters': { expected: 96, actual: 96, ok: true },
        'trainers.rosterRows': { expected: 288, actual: 288, ok: true },
        'league.opponents': { expected: 5, actual: 5, ok: true },
        'rivals.battles': { expected: 5, actual: 5, ok: true },
        'assets.forms': { expected: 1143, actual: 1143, ok: true },
        'assets.starters': { expected: 312, actual: 312, ok: true },
        'assets.artSlots': { expected: 8822, actual: 8822, ok: true },
        'assets.audioSlots': { expected: 2355, actual: 2355, ok: true },
        'assets.fallbacks': { expected: 0, actual: 0, ok: true },
      },
    });
  });

  it('reports the completed M3 corpus through the report-only command deterministically', () => {
    const first = runCli('coverage-m3', ['--content-dir', productionContentPath]);
    const second = runCli('coverage-m3', ['--content-dir', productionContentPath]);
    expect(first.status).toBe(0);
    expect(first.stdout).toBe(second.stdout);
    const report = JSON.parse(first.stdout);
    expect(report).toMatchObject({
      schemaVersion: 1,
      scope: 'm3-corpus',
      ok: true,
      issues: [],
      gaps: [],
    });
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
  }, 120_000);
});

describe('M3 corpus gap detection', () => {
  const expectations: M3CorpusInput['expectations'] = {
    schemaVersion: 1,
    family: 'm3-gate',
    familyCounts: {
      zones: 1,
      'wild-entries': 1,
      'zone-appearances': 1,
      'glasshouse-exhibits': 1,
      'field-tasks': 1,
      gyms: 1,
      'trainer-classes': 1,
      'trainer-rosters': 1,
      'rival-battles': 1,
      league: 1,
    },
    world: {
      subAreas: 1,
      lairs: 1,
      seamZoneId: 'seam',
      seamLayers: 1,
      waypoints: 1,
    },
    quests: {
      legendaryMythical: 1,
      side: 1,
      maxSide: 1,
      standardPerZone: 0,
      main: 1,
      mainBeats: 1,
      miniBosses: 0,
    },
    cast: { supporting: 1, supportingStates: 1, battle: 1 },
    trainers: { rosterRows: 1 },
    assets: { documentedFallbackIds: [] },
  };

  const family = (...records: Record<string, unknown>[]): FamilyRecords => ({
    schemaVersion: 1,
    records: Object.fromEntries(
      records.map((record) => [String(record.id), record]),
    ),
  });

  const completeFamilies = (): Map<string, FamilyRecords> =>
    new Map<string, FamilyRecords>([
      ['zones', family({ id: 'hearthplain' })],
      ['wild-entries', family({ id: 'wild-1' })],
      ['zone-appearances', family({ id: 'appearance-1' })],
      ['glasshouse-exhibits', family({ id: 'exhibit-1' })],
      ['field-tasks', family({ id: 'task-1' })],
      ['gyms', family({ id: 'gym-1' })],
      ['trainer-classes', family({ id: 'class-1' })],
      ['trainer-rosters', family({ id: 'roster-1', rows: [{}] })],
      ['league', family({ id: 'hale', category: 'elite-four' })],
      ['rival-battles', family({ id: 'rival-1' })],
      [
        'maps',
        family(
          {
            id: 'map-hearthplain',
            zoneId: 'hearthplain',
            subAreaId: 'fields',
            environment: 'overworld',
          },
          {
            id: 'seam-warp',
            zoneId: 'seam',
            subAreaId: 'warp',
            environment: 'interior',
          },
        ),
      ],
      ['unique-species', family()],
      [
        'world-index',
        family({
          id: 'world',
          sites: [
            { id: 'lair-1', category: 'lair' },
            { id: 'waypoint-1', category: 'waypoint' },
          ],
        }),
      ],
      [
        'quests',
        family(
          { id: 'legendary.deity', kind: 'legendary-mythical' },
          { id: 'side.example', kind: 'side' },
          { id: 'main.story', kind: 'main', beats: [{}] },
        ),
      ],
      [
        'cast',
        family(
          { id: 'support-1', kind: 'supporting', scriptId: 'support-script' },
          { id: 'battle-1', kind: 'battle' },
        ),
      ],
      ['dialogue', family({ id: 'support-script', variants: [{}] })],
    ]);

  const reportFor = (families: ReadonlyMap<string, FamilyRecords>) =>
    deriveM3CorpusReport({
      families,
      assetCoverage: null,
      fixedRequiredArtSlots: [],
      fixedRequiredAudioSlots: [],
      expectations,
    });

  it('accepts a complete synthetic corpus', () => {
    const report = reportFor(completeFamilies());
    expect(report.ok).toBe(true);
    expect(report.gaps).toEqual([]);
    expect(report.issues).toEqual([]);
  });

  it('reports missing wave 3-4 content as M3 gaps', () => {
    const families = completeFamilies();
    families.delete('league');
    families.delete('rival-battles');
    families.set(
      'quests',
      family(
        { id: 'side.example', kind: 'side' },
        { id: 'main.story', kind: 'main', beats: [{}] },
      ),
    );

    const report = reportFor(families);
    expect(report.ok).toBe(false);
    expect(report.gaps.map((gap) => gap.category).sort()).toEqual([
      'league.opponents',
      'quests.legendaryMythical',
      'rivals.battles',
    ]);
    expect(report.issues).toHaveLength(3);
    expect(
      report.issues.every((issue) => issue.code === 'M3-GAP'),
    ).toBe(true);
    expect(report.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'M3-GAP',
          location: 'm3.quests.legendaryMythical',
          expected: 1,
          actual: 0,
        }),
        expect.objectContaining({
          code: 'M3-GAP',
          location: 'm3.league.opponents',
          expected: 1,
          actual: 0,
        }),
        expect.objectContaining({
          code: 'M3-GAP',
          location: 'm3.rivals.battles',
          expected: 1,
          actual: 0,
        }),
      ]),
    );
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

describe('M3 Seam map accounting', () => {
  it('counts only the accepted Seam layer sub-areas while rooms still count as confrontation rooms', () => {
    const mapRecord = (
      id: string,
      zoneId: string,
      subAreaId: string,
      unique = false,
    ) => ({
      id,
      zoneId,
      subAreaId,
      environment: 'interior',
      spawns: unique
        ? [
            {
              id: `${id}-unique`,
              role: 'unique',
              anchorId: `${id}-unique`,
              tileX: 1,
              tileY: 1,
              facing: 'down',
              referenceId: 'deity',
            },
          ]
        : [],
    });
    // Three base Seam layers plus three separate confrontation rooms inside
    // the Seam and one outside it. The rooms share the seam zone but are not
    // one of the three accepted layer sub-areas.
    const families = new Map<string, FamilyRecords>([
      [
        'maps',
        {
          schemaVersion: 1,
          records: {
            'seam-warp': mapRecord('seam-warp', 'seam', 'warp'),
            'seam-rift': mapRecord('seam-rift', 'seam', 'rift'),
            'seam-inverse': mapRecord('seam-inverse', 'seam', 'inverse'),
            'seam-deity-room-a': mapRecord(
              'seam-deity-room-a',
              'seam',
              'seam-deity-room-a',
              true,
            ),
            'seam-deity-room-b': mapRecord(
              'seam-deity-room-b',
              'seam',
              'seam-deity-room-b',
              true,
            ),
            'hearth-deity-room': mapRecord(
              'hearth-deity-room',
              'hearthplain',
              'hearth-deity-room',
              true,
            ),
          },
        },
      ],
      [
        'unique-species',
        {
          schemaVersion: 1,
          records: {
            'deity-a': { id: 'deity-a' },
            'deity-b': { id: 'deity-b' },
            'deity-c': { id: 'deity-c' },
          },
        },
      ],
    ]);
    const expectations = readJson(
      path.join(productionContentPath, 'design/m3-gate.json'),
    ) as M3CorpusInput['expectations'];
    const report = deriveM3CorpusReport({
      families,
      assetCoverage: null,
      fixedRequiredArtSlots: [],
      fixedRequiredAudioSlots: [],
      expectations,
    });
    expect(report.counts.seamLayers).toBe(3);
    expect(report.counts.maps.confrontationRooms).toBe(3);
    expect(report.categories.seamLayers).toMatchObject({
      expected: 3,
      actual: 3,
      ok: true,
    });
    expect(report.categories['maps.confrontationRooms']).toMatchObject({
      expected: 3,
      actual: 3,
      ok: true,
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
    // The merged wave-2 story content makes three full content validations
    // exceed the old 180s budget under a loaded parallel host; the assertions
    // are unchanged.
  }, 600_000);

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
