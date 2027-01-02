import { createHash } from 'node:crypto';
import {
  cpSync,
  existsSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { DirectoryChunkSource } from '@pokeworld/adapters';
import { openContent } from '@pokeworld/application';
import type { ContentManifest } from '@pokeworld/core';
import {
  cleanupTempDirs,
  copyProductionContent,
  editJson,
  makeTempDir,
  productionContentPath as productionContent,
  readJson,
  repoRoot,
  runCli,
  snapshotTree,
} from './support/content-fixtures';

const baseFixture = path.join(
  repoRoot,
  'packages/content-pipeline/fixtures/upstream-base-tables',
);
const abilitiesFixture = path.join(
  repoRoot,
  'packages/content-pipeline/fixtures/upstream-abilities',
);
afterEach(cleanupTempDirs);

/** Content dir for import tests: only the design allowlist and the fixture lock. */
function importContentDir(): string {
  const dir = makeTempDir();
  cpSync(
    path.join(repoRoot, 'content/pokemon/design/types.json'),
    path.join(dir, 'design/types.json'),
  );
  cpSync(
    path.join(baseFixture, 'upstream.lock.json'),
    path.join(dir, 'upstream.lock.json'),
  );
  return dir;
}

/** Content dir for combined base-table and moves import tests. */
function importContentDirWithMoves(): string {
  const dir = makeTempDir();
  cpSync(
    path.join(productionContent, 'design/types.json'),
    path.join(dir, 'design/types.json'),
  );
  cpSync(
    path.join(productionContent, 'design/moves.json'),
    path.join(dir, 'design/moves.json'),
  );
  cpSync(
    path.join(productionContent, 'design/abilities.json'),
    path.join(dir, 'design/abilities.json'),
  );
  cpSync(
    path.join(abilitiesFixture, 'upstream.lock.json'),
    path.join(dir, 'upstream.lock.json'),
  );
  return dir;
}

function copyBaseFixtureCache(): string {
  const dir = makeTempDir();
  cpSync(path.join(baseFixture, 'cache'), dir, { recursive: true });
  return dir;
}

const overrideSource = {
  name: 'Bulbapedia',
  url: 'https://bulbapedia.bulbagarden.net/',
  retrievedAt: '2026-12-18',
};

function addOverride(dir: string, family: string, override: unknown): void {
  editJson(path.join(dir, 'overrides', `${family}.json`), (value) => {
    value.overrides.push(override);
  });
}

describe('production base-table import', () => {
  it('imports the pinned base tables offline, filters types by the design allowlist, and is byte-identical on repeat', () => {
    const firstContent = importContentDir();
    const secondContent = importContentDir();
    const cacheDir = path.join(baseFixture, 'cache');

    const first = runCli('import', [
      '--content-dir',
      firstContent,
      '--cache-dir',
      cacheDir,
    ]);
    expect(first.status).toBe(0);
    expect(first.stderr).not.toContain('Error');
    const firstReport = JSON.parse(first.stdout);
    expect(firstReport).toMatchObject({
      ok: true,
      scope: 'production',
      issues: [],
      counts: { types: 18, typeChartRows: 18, natures: 25, rejections: 4 },
    });

    const rejectionReport = readJson(path.join(firstContent, 'rejection-report.json'));
    expect(rejectionReport).toMatchObject({
      schemaVersion: 1,
      family: 'rejection-report',
      counts: {
        total: 4,
        byFamily: { types: 4 },
        bySource: { pokeapi: 3, showdown: 1 },
        byReason: { 'TYPE-OUT-OF-SCOPE': 4 },
      },
    });
    expect(rejectionReport.records).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          family: 'types',
          source: 'pokeapi',
          id: 'stellar',
          reason: 'TYPE-OUT-OF-SCOPE',
        }),
        expect.objectContaining({
          family: 'types',
          source: 'pokeapi',
          id: 'unknown',
          reason: 'TYPE-OUT-OF-SCOPE',
        }),
        expect.objectContaining({
          family: 'types',
          source: 'pokeapi',
          id: 'shadow',
          reason: 'TYPE-OUT-OF-SCOPE',
        }),
        expect.objectContaining({
          family: 'types',
          source: 'showdown',
          id: 'stellar',
          reason: 'TYPE-OUT-OF-SCOPE',
        }),
      ]),
    );
    for (const record of rejectionReport.records) {
      expect(typeof record.detail).toBe('string');
      expect(record.detail.length).toBeGreaterThan(0);
    }

    const canonicalTypes = readJson(path.join(firstContent, 'canonical/types.json'));
    expect(Object.keys(canonicalTypes.records)).toHaveLength(18);
    expect(canonicalTypes.records.fairy).toEqual({ id: 'fairy', name: 'Fairy' });
    expect(canonicalTypes.records.stellar).toBeUndefined();
    expect(canonicalTypes.records.unknown).toBeUndefined();
    expect(canonicalTypes.records.shadow).toBeUndefined();

    const typeChart = readJson(path.join(firstContent, 'canonical/type-chart.json'));
    expect(Object.keys(typeChart.records)).toHaveLength(18);
    for (const row of Object.values<any>(typeChart.records)) {
      expect(Object.keys(row.multipliers)).toHaveLength(18);
    }
    expect(typeChart.records.fire.multipliers.grass).toBe(2);
    expect(typeChart.records.normal.multipliers.ghost).toBe(0);
    expect(typeChart.records.fairy.multipliers.dragon).toBe(2);

    const natures = readJson(path.join(firstContent, 'canonical/natures.json'));
    expect(Object.keys(natures.records)).toHaveLength(25);
    expect(natures.records.adamant).toEqual({
      id: 'adamant',
      name: 'Adamant',
      increasedStat: 'atk',
      decreasedStat: 'spa',
    });
    expect(natures.records.hardy).toEqual({
      id: 'hardy',
      name: 'Hardy',
      increasedStat: null,
      decreasedStat: null,
    });

    const crosswalk = readJson(path.join(firstContent, 'crosswalk/types.json'));
    expect(Object.keys(crosswalk.records)).toHaveLength(18);
    expect(crosswalk.records.fairy).toEqual({ pokeapi: 18, showdown: 'fairy' });

    const second = runCli('import', [
      '--content-dir',
      secondContent,
      '--cache-dir',
      cacheDir,
    ]);
    expect(second.status).toBe(0);
    expect(snapshotTree(secondContent)).toEqual(snapshotTree(firstContent));
  });

  it('reproduces the committed canonical, crosswalk, and rejection files byte-for-byte', () => {
    const contentDir = importContentDirWithMoves();
    const result = runCli('import', [
      '--content-dir',
      contentDir,
      '--cache-dir',
      path.join(abilitiesFixture, 'cache'),
    ]);
    expect(result.status).toBe(0);
    for (const relativePath of [
      'canonical/types.json',
      'canonical/type-chart.json',
      'canonical/natures.json',
      'canonical/moves.json',
      'canonical/abilities.json',
      'crosswalk/types.json',
      'crosswalk/natures.json',
      'crosswalk/moves.json',
      'crosswalk/abilities.json',
    ]) {
      expect(readFileSync(path.join(contentDir, relativePath), 'utf8')).toBe(
        readFileSync(path.join(productionContent, relativePath), 'utf8'),
      );
    }
    const importedRejection = readJson(path.join(contentDir, 'rejection-report.json'));
    const committedRejection = readJson(
      path.join(productionContent, 'rejection-report.json'),
    );
    const baseFamilies = new Set(['types', 'moves']);
    expect(
      importedRejection.records.filter((record: any) =>
        baseFamilies.has(record.family),
      ),
    ).toEqual(
      committedRejection.records.filter((record: any) =>
        baseFamilies.has(record.family),
      ),
    );
  });

  it('derives the rejection counts from the design allowlist instead of hardcoding them', () => {
    const contentDir = importContentDir();
    const designPath = path.join(contentDir, 'design/types.json');
    editJson(designPath, (value) => {
      value.records = value.records.filter((record: any) => record.id !== 'fairy');
      value.outOfScope.push({
        id: 'fairy',
        reason: 'TYPE-OUT-OF-SCOPE',
        detail: 'Excluded by this test allowlist.',
      });
    });

    const result = runCli('import', [
      '--content-dir',
      contentDir,
      '--cache-dir',
      path.join(baseFixture, 'cache'),
    ]);
    expect(result.status).toBe(0);
    const report = JSON.parse(result.stdout);
    expect(report).toMatchObject({
      ok: true,
      counts: { types: 17, typeChartRows: 17, natures: 25, rejections: 6 },
    });
    const rejectionReport = readJson(path.join(contentDir, 'rejection-report.json'));
    expect(rejectionReport.counts.bySource).toEqual({ pokeapi: 4, showdown: 2 });
    expect(rejectionReport.records).toContainEqual(
      expect.objectContaining({
        source: 'pokeapi',
        id: 'fairy',
        reason: 'TYPE-OUT-OF-SCOPE',
        detail: 'Excluded by this test allowlist.',
      }),
    );
    const canonicalTypes = readJson(path.join(contentDir, 'canonical/types.json'));
    expect(Object.keys(canonicalTypes.records)).toHaveLength(17);
    expect(canonicalTypes.records.fairy).toBeUndefined();
  });
});

describe('production content validation', () => {
  it('validates the committed base tables with the accepted counts', () => {
    const result = runCli('validate', ['--content-dir', productionContent]);
    expect(result.status).toBe(0);
    const report = JSON.parse(result.stdout);
    expect(report).toMatchObject({
      ok: true,
      scope: 'production',
      issues: [],
      counts: {
        types: 18,
        typeChartRows: 18,
        natures: 25,
        moves: 778,
        battleRules: 1,
        rejections: 3163,
      },
    });
    expect(report.contentVersion).toMatch(/^sha256-[0-9a-f]{64}$/);
  });

  it('fails validation when the design scope allowlist drops an accepted type', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'design/types.json'), (value) => {
      value.records = value.records.filter((record: any) => record.id !== 'fairy');
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    const report = JSON.parse(result.stdout);
    expect(report.issues).toContainEqual(
      expect.objectContaining({
        code: 'SCOPE-ALLOWLIST-MISSING',
        location: 'design/types.json.records',
      }),
    );
    expect(report.issues).toContainEqual(
      expect.objectContaining({
        code: 'SCOPE-CANONICAL-OUTSIDE-ALLOWLIST',
        location: 'canonical/types.json.records.fairy',
      }),
    );
  });
  it('fails validation when the rejection report omits an out-of-scope type', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'rejection-report.json'), (value) => {
      const records = value.records.filter((record: any) => record.id !== 'stellar');
      const countBy = (key: string) => {
        const counts: Record<string, number> = {};
        for (const record of records) {
          counts[record[key]] = (counts[record[key]] ?? 0) + 1;
        }
        return counts;
      };
      value.records = records;
      value.counts = {
        total: records.length,
        byFamily: countBy('family'),
        bySource: countBy('source'),
        byReason: countBy('reason'),
      };
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    const report = JSON.parse(result.stdout);
    expect(report.issues).toContainEqual(
      expect.objectContaining({
        code: 'REJECTION-MISSING',
        location: 'rejection-report.json.records',
      }),
    );
  });
});

describe('production content overrides', () => {
  it('applies a field-level set override before bundling and loading', async () => {
    const contentDir = copyProductionContent();
    addOverride(contentDir, 'natures', {
      entity: 'adamant',
      path: 'name',
      operation: 'set',
      value: 'Adamant Prime',
      source: overrideSource,
      reason: 'Test correction for the override layer.',
    });

    const validated = runCli('validate', ['--content-dir', contentDir]);
    expect(validated.status).toBe(0);
    expect(JSON.parse(validated.stdout).issues).toEqual([]);

    const outDir = makeTempDir();
    const built = runCli('build-content', [
      '--content-dir',
      contentDir,
      '--out',
      outDir,
    ]);
    expect(built.status).toBe(0);
    const manifest = readJson<ContentManifest>(path.join(outDir, 'manifest.json'));
    const session = await openContent(
      manifest,
      new DirectoryChunkSource(path.join(outDir, 'chunks')),
    );
    await expect(session.getNature('adamant')).resolves.toEqual({
      id: 'adamant',
      name: 'Adamant Prime',
      increasedStat: 'atk',
      decreasedStat: 'spa',
    });
  }, 420_000);

  it('rejects duplicate entity-and-path overrides', () => {
    const contentDir = copyProductionContent();
    const override = {
      entity: 'adamant',
      path: 'name',
      operation: 'set',
      value: 'Adamant Prime',
      source: overrideSource,
      reason: 'Test correction for duplicate handling.',
    };
    addOverride(contentDir, 'natures', override);
    addOverride(contentDir, 'natures', override);
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    const report = JSON.parse(result.stdout);
    expect(report.issues).toContainEqual(
      expect.objectContaining({
        code: 'CONTENT-OVERRIDE-DUPLICATE',
        location: 'overrides/natures.json.overrides[1]',
      }),
    );
  });

  it('rejects a stale override that no longer changes the imported value', () => {
    const contentDir = copyProductionContent();
    addOverride(contentDir, 'natures', {
      entity: 'adamant',
      path: 'name',
      operation: 'set',
      value: 'Adamant',
      source: overrideSource,
      reason: 'This value already matches canonical data.',
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    const report = JSON.parse(result.stdout);
    expect(report.issues).toContainEqual(
      expect.objectContaining({
        code: 'CONTENT-OVERRIDE-STALE',
        location: 'overrides/natures.json.overrides[0]',
      }),
    );
  });

  it('rejects whole-record replacement', () => {
    const contentDir = copyProductionContent();
    addOverride(contentDir, 'natures', {
      entity: 'adamant',
      path: '',
      operation: 'remove',
      source: overrideSource,
      reason: 'Attempt to replace a whole record.',
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    const report = JSON.parse(result.stdout);
    expect(report.issues).toContainEqual(
      expect.objectContaining({
        code: 'CONTENT-OVERRIDE-WHOLE-RECORD',
        location: 'overrides/natures.json.overrides[0]',
      }),
    );
  });

  it('rejects overrides that target design fields', () => {
    const contentDir = copyProductionContent();
    addOverride(contentDir, 'natures', {
      entity: 'adamant',
      path: 'design.role',
      operation: 'set',
      value: 'starter',
      source: overrideSource,
      reason: 'Attempt to edit a design field.',
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    const report = JSON.parse(result.stdout);
    expect(report.issues).toContainEqual(
      expect.objectContaining({
        code: 'CONTENT-OVERRIDE-DESIGN-FIELD',
        location: 'overrides/natures.json.overrides[0]',
      }),
    );
  });

  it('rejects an override without a source retrieval date', () => {
    const contentDir = copyProductionContent();
    addOverride(contentDir, 'natures', {
      entity: 'adamant',
      path: 'name',
      operation: 'set',
      value: 'Adamant Prime',
      source: { name: 'Bulbapedia' },
      reason: 'Missing retrieval date.',
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    const report = JSON.parse(result.stdout);
    expect(report.issues).toContainEqual(
      expect.objectContaining({
        code: 'CONTENT-OVERRIDE-SCHEMA',
        location: 'overrides/natures.json.overrides[0].source.retrievedAt',
      }),
    );
  });

  it('applies a remove override and revalidates the merged record', () => {
    const contentDir = copyProductionContent();
    addOverride(contentDir, 'types', {
      entity: 'normal',
      path: 'name',
      operation: 'remove',
      source: overrideSource,
      reason: 'Test removal that revalidation should reject.',
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    const report = JSON.parse(result.stdout);
    expect(report.issues).toContainEqual(
      expect.objectContaining({
        code: 'CONTENT-OVERRIDE-VALUE',
        location: 'overrides/types.json.overrides[0].name',
      }),
    );
  });
});

describe('production provenance', () => {
  it('pins the accepted commits, snapshot date, and a hash for every fetched file', () => {
    const lock = readJson(path.join(productionContent, 'upstream.lock.json'));
    expect(lock.schemaVersion).toBe(1);
    expect(lock.snapshotDate).toBe('2026-12-18');
    const pokeapi = lock.sources.find((source: any) => source.id === 'pokeapi');
    const showdown = lock.sources.find((source: any) => source.id === 'showdown');
    expect(pokeapi).toMatchObject({
      repository: 'PokeAPI/pokeapi',
      commit: 'b5b860c21d16c158c53cf5a26bc576fac17ea1e9',
    });
    expect(showdown).toMatchObject({
      repository: 'smogon/pokemon-showdown',
      commit: '71f3f3178ae50583272f9686a29c6c3a877f3e6f',
    });
    expect(Object.keys(pokeapi.files)).toHaveLength(22);
    expect(Object.keys(showdown.files)).toHaveLength(7);
    for (const files of [pokeapi.files, showdown.files]) {
      for (const hash of Object.values<string>(files)) {
        expect(hash).toMatch(/^sha256-[0-9a-f]{64}$/);
      }
    }
  });

  it('fails import when the snapshot cache drifts from the lock', () => {
    const contentDir = importContentDir();
    const cacheDir = copyBaseFixtureCache();
    const target = path.join(cacheDir, 'pokeapi/data/v2/csv/types.csv');
    writeFileSync(target, `${readFileSync(target, 'utf8')}\n`, 'utf8');
    const result = runCli('import', [
      '--content-dir',
      contentDir,
      '--cache-dir',
      cacheDir,
    ]);
    expect(result.status).toBe(1);
    const report = JSON.parse(result.stdout);
    expect(report.issues).toContainEqual(
      expect.objectContaining({
        code: 'PROVENANCE-HASH-MISMATCH',
        location: 'cache.pokeapi.data/v2/csv/types.csv',
      }),
    );
    expect(existsSync(path.join(contentDir, 'canonical/types.json'))).toBe(false);
  });

  it('fails import when a pinned cache file is missing', () => {
    const contentDir = importContentDir();
    const cacheDir = copyBaseFixtureCache();
    rmSync(path.join(cacheDir, 'showdown/data/natures.ts'));
    const result = runCli('import', [
      '--content-dir',
      contentDir,
      '--cache-dir',
      cacheDir,
    ]);
    expect(result.status).toBe(1);
    const report = JSON.parse(result.stdout);
    expect(report.issues).toContainEqual(
      expect.objectContaining({
        code: 'PROVENANCE-CACHE-MISSING',
        location: 'cache.showdown.data/natures.ts',
      }),
    );
  });

  it('fails validation when the lock stops pinning a required source file', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'upstream.lock.json'), (value) => {
      const showdown = value.sources.find((source: any) => source.id === 'showdown');
      delete showdown.files['data/natures.ts'];
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    const report = JSON.parse(result.stdout);
    expect(report.issues).toContainEqual(
      expect.objectContaining({
        code: 'PROVENANCE-SOURCE-MISSING',
        location: 'upstream.lock.json.sources.showdown.files.data/natures.ts',
      }),
    );
  });
});

describe('production base-table negatives', () => {
  it('fails when a nature is missing from canonical data', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'canonical/natures.json'), (value) => {
      delete value.records.hardy;
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    const report = JSON.parse(result.stdout);
    expect(report.issues).toContainEqual(
      expect.objectContaining({
        code: 'CONTENT-COUNT-NATURES',
        location: 'canonical/natures.json.records',
        expected: 25,
        actual: 24,
      }),
    );
    expect(report.issues).toContainEqual(
      expect.objectContaining({
        code: 'NATURE-IDS',
        location: 'canonical/natures.json.records',
      }),
    );
  });

  it('fails when a nature modifier is not neutral or a plus/minus pair', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'canonical/natures.json'), (value) => {
      value.records.adamant.decreasedStat = 'atk';
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    const report = JSON.parse(result.stdout);
    expect(report.issues).toContainEqual(
      expect.objectContaining({
        code: 'NATURE-MODIFIERS',
        location: 'canonical/natures.json.records.adamant',
      }),
    );
  });

  it('fails when a type-chart cell is missing', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'canonical/type-chart.json'), (value) => {
      delete value.records.fire.multipliers.grass;
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    const report = JSON.parse(result.stdout);
    expect(report.issues).toContainEqual(
      expect.objectContaining({
        code: 'TYPE-CHART-COMPLETE',
        location: 'canonical/type-chart.json.records.fire.multipliers',
      }),
    );
  });

  it('fails when battle rules drift from the accepted facts', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'design/battle-rules.json'), (value) => {
      value.records[0].levelCap = 99;
      value.records[0].expShare.alwaysOn = false;
      value.records[0].obedienceCap = 50;
      value.records[0].friendship.starting = 1;
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    const report = JSON.parse(result.stdout);
    for (const code of [
      'RULES-LEVEL-CAP',
      'RULES-EXP-SHARE',
      'RULES-OBEDIENCE-CAP',
      'RULES-FRIENDSHIP',
    ]) {
      expect(report.issues).toContainEqual(expect.objectContaining({ code }));
    }
    expect(report.issues).toContainEqual(
      expect.objectContaining({
        code: 'RULES-LEVEL-CAP',
        location: 'design/battle-rules.json.records.gen-ix.levelCap',
        expected: 100,
        actual: 99,
      }),
    );
  });

  it('rejects battle-rules fields beyond the agreed input facts', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'design/battle-rules.json'), (value) => {
      value.records[0].catch = { formula: 'gen-ix' };
      value.records[0].expShare.shares = { participant: 1 };
      value.records[0].friendship.perLevel = 10;
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    const report = JSON.parse(result.stdout);
    expect(report.issues).toContainEqual(
      expect.objectContaining({
        code: 'CONTENT-SCHEMA',
        location: expect.stringContaining('design/battle-rules.json'),
      }),
    );
  });
});

describe('production bundle and loader', () => {
  it('emits the accepted boot and lazy partition and exposes typed base-table lookups', async () => {
    const outDir = makeTempDir();
    const built = runCli('build-content', [
      '--content-dir',
      productionContent,
      '--out',
      outDir,
    ]);
    expect(built.status).toBe(0);
    const report = JSON.parse(built.stdout);
    expect(report).toMatchObject({
      ok: true,
      counts: {
        types: 18,
        typeChartRows: 18,
        natures: 25,
        moves: 778,
        battleRules: 1,
      },
    });

    const manifest = readJson<ContentManifest>(path.join(outDir, 'manifest.json'));
    expect(manifest.contentVersion).toBe(report.contentVersion);
    expect(manifest.families.map((family) => family.id)).toEqual([
      'abilities',
      'assets',
      'battle-rules',
      'cast',
      'dialogue',
      'discoveries',
      'evolution-graph',
      'evolutions',
      'field-tasks',
      'flags',
      'form-index',
      'forms',
      'glasshouse-exhibits',
      'gyms',
      'habitats',
      'interactions',
      'item-economy',
      'items',
      'league',
      'learnsets',
      'limits',
      'map-index',
      'maps',
      'moves',
      'natures',
      'quests',
      'rival-battles',
      'shops',
      'species',
      'species-index',
      'starter-selection',
      'starters',
      'trainer-classes',
      'trainer-placements',
      'trainer-rosters',
      'type-chart',
      'types',
      'unique-species',
      'variant-forms',
      'wild-entries',
      'world-index',
      'zone-appearances',
      'zones',
    ]);
    const familyRecords = (familyId: string): Record<string, string> => {
      const family = manifest.families.find(
        (candidate) => candidate.id === familyId,
      );
      expect(family, familyId).toBeDefined();
      return family!.records;
    };
    const bootChunks = new Set(manifest.bootChunks);
    const expectBoot = (
      familyId: string,
      recordId: string,
      expected: boolean,
    ): void => {
      const chunkId = familyRecords(familyId)[recordId];
      expect(chunkId, `${familyId}.${recordId}`).toBeDefined();
      expect(
        bootChunks.has(chunkId!),
        `${familyId}.${recordId} -> ${chunkId}`,
      ).toBe(expected);
    };

    for (const familyId of [
      'types',
      'type-chart',
      'natures',
      'battle-rules',
      'moves',
      'abilities',
      'items',
      'item-economy',
      'evolutions',
      'evolution-graph',
      'starters',
      'starter-selection',
      'limits',
      'unique-species',
      'variant-forms',
      'species-index',
      'form-index',
    ]) {
      const records = familyRecords(familyId);
      expect(Object.keys(records).length, familyId).toBeGreaterThan(0);
      for (const [recordId, chunkId] of Object.entries(records)) {
        expect(bootChunks.has(chunkId), `${familyId}.${recordId}`).toBe(true);
      }
    }

    expectBoot('species', 'caterpie', true);
    expectBoot('species', 'mew', false);
    expectBoot('forms', 'ponyta-galar', true);
    expectBoot('forms', 'rotom-heat', false);
    expectBoot('learnsets', 'ponyta-galar', true);
    expectBoot('learnsets', 'rotom-heat', false);
    expectBoot('zones', 'hearthplain', true);
    expectBoot('zones', 'canopy', false);
    expectBoot('wild-entries', 'sp-0016', true);
    expectBoot('wild-entries', 'sp-0001', false);
    expectBoot('habitats', 'forest', true);
    expectBoot('habitats', 'ultra_space_wormhole_alien_world', false);
    expectBoot('zone-appearances', 'sp-0016-hearthplain-primary', true);
    expectBoot(
      'zone-appearances',
      'rf-0100-hisuian-canopy-reach-primary',
      false,
    );
    expectBoot('glasshouse-exhibits', 'rhyhorn', false);

    expect(Object.keys(familyRecords('discoveries'))).toEqual([
      'canopy-planters-promise',
      'cinder-caldera-bathhouse-token',
      'cinderworks-second-gauge',
      'cinderworks-split-dragon-ideals',
      'deepreach-lost-hour',
      'deoxys-star-script',
      'entei-vent-line',
      'first-egg-antimatter-stanza',
      'first-egg-emotion',
      'first-egg-knowledge',
      'first-egg-space-stanza',
      'first-egg-time',
      'first-egg-will',
      'frostveil-first-lantern',
      'groudon-ash-knot-mark',
      'harborline-low-water-table',
      'jirachi-wish-song',
      'kyogre-raised-tide-mark',
      'lamplighter-lantern',
      'latias-freely-given-down',
      'latios-mist-search',
      'mirewood-drowned-logbook',
      'old-barrow-press-hollow',
      'overgrown-temple-moorfire-vigil',
      'raikou-earthing-road',
      'rayquaza-third-sky',
      'regice-ice-stanza',
      'regidrago-later-stanza',
      'regieleki-later-stanza',
      'regigigas-maker-stanza',
      'regirock-stone-stanza',
      'registeel-iron-stanza',
      'renewed-bargain',
      'root-caves-moorfire-vigil',
      'skyreach-answering-shell',
      'spireward-warden-bell',
      'spoil-mines-moorfire-vigil',
      'suicune-ford-stones',
      'sunscar-star-socket',
      'tideglass-storm-watch-lantern',
      'wayfarer-guest-star',
      'wayfarer-split-dragon-truth',
    ]);
    expect(Object.keys(familyRecords('quests'))).toEqual([
      'legendary.articuno',
      'legendary.azelf',
      'legendary.calyrex',
      'legendary.chi-yu',
      'legendary.chien-pao',
      'legendary.cobalion',
      'legendary.cosmoem',
      'legendary.cosmog',
      'legendary.cresselia',
      'legendary.dialga',
      'legendary.enamorus',
      'legendary.entei',
      'legendary.eternatus',
      'legendary.fezandipiti',
      'legendary.giratina',
      'legendary.glastrier',
      'legendary.groudon',
      'legendary.heatran',
      'legendary.ho-oh',
      'legendary.koraidon',
      'legendary.kubfu',
      'legendary.kyogre',
      'legendary.kyurem',
      'legendary.landorus',
      'legendary.latias',
      'legendary.latios',
      'legendary.lugia',
      'legendary.lunala',
      'legendary.mesprit',
      'legendary.mewtwo',
      'legendary.miraidon',
      'legendary.moltres',
      'legendary.munkidori',
      'legendary.necrozma',
      'legendary.ogerpon',
      'legendary.okidogi',
      'legendary.palkia',
      'legendary.raikou',
      'legendary.rayquaza',
      'legendary.regice',
      'legendary.regidrago',
      'legendary.regieleki',
      'legendary.regigigas',
      'legendary.regirock',
      'legendary.registeel',
      'legendary.reshiram',
      'legendary.silvally',
      'legendary.solgaleo',
      'legendary.spectrier',
      'legendary.suicune',
      'legendary.tapu-bulu',
      'legendary.tapu-fini',
      'legendary.tapu-koko',
      'legendary.tapu-lele',
      'legendary.terapagos',
      'legendary.terrakion',
      'legendary.thundurus',
      'legendary.ting-lu',
      'legendary.tornadus',
      'legendary.type-null',
      'legendary.urshifu',
      'legendary.uxie',
      'legendary.virizion',
      'legendary.wo-chien',
      'legendary.xerneas',
      'legendary.yveltal',
      'legendary.zacian',
      'legendary.zamazenta',
      'legendary.zapdos',
      'legendary.zekrom',
      'legendary.zygarde',
      'main.unfinished-bargain',
      'mythical.arceus',
      'mythical.celebi',
      'mythical.darkrai',
      'mythical.deoxys',
      'mythical.diancie',
      'mythical.genesect',
      'mythical.hoopa',
      'mythical.jirachi',
      'mythical.keldeo',
      'mythical.magearna',
      'mythical.manaphy',
      'mythical.marshadow',
      'mythical.melmetal',
      'mythical.meloetta',
      'mythical.meltan',
      'mythical.mew',
      'mythical.pecharunt',
      'mythical.phione',
      'mythical.shaymin',
      'mythical.victini',
      'mythical.volcanion',
      'mythical.zarude',
      'mythical.zeraora',
      'side.bathhouse-spring',
      'side.cold-joint',
      'side.counting-posts',
      'side.ebb-tide-offerings',
      'side.harborline-low-water-ledger',
      'side.harborline-vow-post',
      'side.high-walk',
      'side.lantern-in-the-flower-glade',
      'side.lock-keepers-float',
      'side.lost-hour',
      'side.mist-trail',
      'side.moss-clock',
      'side.naming-the-winter',
      'side.net-house',
      'side.orchard-second-harvest',
      'side.pass-way-cairn',
      'side.planters-promise',
      'side.press-stones-hollow',
      'side.siding-signal',
      'side.star-roof-chart',
      'side.star-socket',
      'side.steamheart-second-gauge',
      'side.storm-watch-lantern',
      'side.the-answering-shell',
      'side.the-first-lantern',
      'side.the-standing-stars',
      'side.tremor-log',
      'side.unclaimed-token',
      'side.warden-bell',
      'side.wayfarer-crooked-star',
      'side.wayfarer-fair-copy',
    ]);
    for (const chunkId of Object.values(familyRecords('quests'))) {
      expect(bootChunks.has(chunkId), chunkId).toBe(false);
    }
    for (const familyId of ['cast', 'flags', 'dialogue', 'interactions']) {
      const records = familyRecords(familyId);
      expect(Object.keys(records).length, familyId).toBeGreaterThan(0);
      for (const [recordId, chunkId] of Object.entries(records)) {
        expect(bootChunks.has(chunkId), `${familyId}.${recordId}`).toBe(false);
      }
    }
    const referencedChunks = new Set(manifest.bootChunks);
    for (const family of manifest.families) {
      for (const chunkId of Object.values(family.records)) {
        referencedChunks.add(chunkId);
      }
    }
    for (const chunk of manifest.chunks) {
      expect(referencedChunks.has(chunk.id), chunk.id).toBe(true);
    }
    for (const chunk of manifest.chunks) {
      const bytes = readFileSync(
        path.join(
          outDir,
          'chunks',
          `${chunk.contentHash.slice('sha256-'.length)}.json`,
        ),
        'utf8',
      );
      const hash = `sha256-${createHash('sha256').update(bytes, 'utf8').digest('hex')}`;
      expect(hash).toBe(chunk.contentHash);
      expect(Buffer.byteLength(bytes, 'utf8')).toBe(chunk.byteSize);
      expect(chunk.dependencies).toEqual([]);
    }

    const session = await openContent(
      manifest,
      new DirectoryChunkSource(path.join(outDir, 'chunks')),
    );
    expect(session.contentVersion).toBe(report.contentVersion);
    expect(session.listRecordIds('natures')).toHaveLength(25);
    expect(session.listRecordIds('type-chart')).toHaveLength(18);

    await expect(session.getType('fairy')).resolves.toEqual({
      id: 'fairy',
      name: 'Fairy',
    });
    const natures = await session.listNatures();
    expect(natures).toHaveLength(25);
    expect(natures.map((nature) => nature.id)).toEqual(
      expect.arrayContaining(['adamant', 'hardy', 'timid']),
    );
    await expect(session.getNature('modest')).resolves.toEqual({
      id: 'modest',
      name: 'Modest',
      increasedStat: 'spa',
      decreasedStat: 'atk',
    });
    await expect(session.getNature('hardy')).resolves.toEqual({
      id: 'hardy',
      name: 'Hardy',
      increasedStat: null,
      decreasedStat: null,
    });

    const chart = await session.getTypeChart();
    expect(Object.keys(chart)).toHaveLength(18);
    for (const row of Object.values(chart)) {
      expect(Object.keys(row.multipliers)).toHaveLength(18);
    }
    expect(chart.fire.multipliers.grass).toBe(2);
    expect(chart.normal.multipliers.ghost).toBe(0);
    expect(chart.water.multipliers.fire).toBe(2);
    expect(chart.electric.multipliers.ground).toBe(0);
    expect(chart.fairy.multipliers.dragon).toBe(2);
    expect(chart.dragon.multipliers.fairy).toBe(0);
    expect(chart.ghost.multipliers.normal).toBe(0);
    expect(chart.fighting.multipliers.ghost).toBe(0);

    await expect(session.getBattleRules()).resolves.toEqual({
      id: 'gen-ix',
      generation: 9,
      format: 'singles',
      levelCap: 100,
      stats: { ivs: 31, evs: 0 },
      expShare: { alwaysOn: true },
      friendship: { starting: 70 },
      obedienceCap: null,
    });

    await expect(session.getNature('missing')).rejects.toMatchObject({
      code: 'CONTENT-UNKNOWN-RECORD',
    });
    let thrown: unknown;
    try {
      session.listRecordIds('missing-family');
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toMatchObject({ code: 'CONTENT-UNKNOWN-FAMILY' });
  }, 420_000);

  it('builds byte-identical output with the same content version on repeat', () => {
    const firstOut = makeTempDir();
    const secondOut = makeTempDir();
    const first = runCli('build-content', [
      '--content-dir',
      productionContent,
      '--out',
      firstOut,
    ]);
    const second = runCli('build-content', [
      '--content-dir',
      productionContent,
      '--out',
      secondOut,
    ]);
    expect(first.status).toBe(0);
    expect(second.status).toBe(0);
    const firstReport = JSON.parse(first.stdout);
    const secondReport = JSON.parse(second.stdout);
    expect(secondReport.contentVersion).toBe(firstReport.contentVersion);
    expect(snapshotTree(secondOut)).toEqual(snapshotTree(firstOut));
    const generated = Object.values(snapshotTree(firstOut)).join('\n');
    expect(generated).not.toMatch(/\d{4}-\d{2}-\d{2}T\d{2}:/);
  }, 600_000);
});
