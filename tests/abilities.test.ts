import { spawnSync } from 'node:child_process';
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { DirectoryChunkSource } from '@pokeworld/adapters';
import { openContent } from '@pokeworld/application';
import {
  ABILITY_FAMILY_ID,
  HANDLER_REGISTRY,
  type ContentManifest,
} from '@pokeworld/core';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cliPath = path.join(repoRoot, 'packages/content-pipeline/src/cli.ts');
const productionContent = path.join(repoRoot, 'content/pokemon');
const abilitiesFixture = path.join(
  repoRoot,
  'packages/content-pipeline/fixtures/upstream-abilities',
);

/** Ally-only abilities the ruleset declares inert in a single battle. */
const INERT_IN_SINGLES = [
  'battery',
  'commander',
  'costar',
  'curious-medicine',
  'friend-guard',
  'healer',
  'hospitality',
  'minus',
  'plus',
  'power-of-alchemy',
  'power-spot',
  'receiver',
  'symbiosis',
  'telepathy',
];

const EXCLUDED_ABILITIES = [
  'aerilate',
  'as-one-glastrier',
  'battle-bond',
  'mountaineer',
  'noability',
  'piercing-drill',
  'rebound',
  'tera-shell',
];

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

function makeTempDir(): string {
  const parent = path.join(repoRoot, '.generated', 'tests');
  mkdirSync(parent, { recursive: true });
  const dir = mkdtempSync(path.join(parent, 'abilities-'));
  tempDirs.push(dir);
  return dir;
}

function runCli(command: string, extra: string[] = []) {
  return spawnSync(process.execPath, ['--import', 'tsx', cliPath, command, ...extra], {
    cwd: repoRoot,
    encoding: 'utf8',
  });
}

function readJson<T = any>(filePath: string): T {
  return JSON.parse(readFileSync(filePath, 'utf8')) as T;
}

function writeJson(filePath: string, value: unknown): void {
  mkdirSync(path.dirname(filePath), { recursive: true });
  writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function editJson(filePath: string, edit: (value: any) => void): void {
  const value = readJson(filePath);
  edit(value);
  writeJson(filePath, value);
}

function snapshotTree(root: string, relative = ''): Record<string, string> {
  const files: Record<string, string> = {};
  for (const name of readdirSync(path.join(root, relative)).sort()) {
    const childRelative = relative ? path.join(relative, name) : name;
    const absolute = path.join(root, childRelative);
    if (statSync(absolute).isDirectory()) {
      Object.assign(files, snapshotTree(root, childRelative));
    } else {
      files[childRelative] = readFileSync(absolute, 'utf8');
    }
  }
  return files;
}

/** Content dir for combined base-table, moves, and abilities import tests. */
function importContentDir(): string {
  const dir = makeTempDir();
  for (const family of ['types', 'moves', 'abilities']) {
    cpSync(
      path.join(productionContent, `design/${family}.json`),
      path.join(dir, `design/${family}.json`),
    );
  }
  cpSync(
    path.join(abilitiesFixture, 'upstream.lock.json'),
    path.join(dir, 'upstream.lock.json'),
  );
  return dir;
}

function copyProductionContent(): string {
  const dir = makeTempDir();
  cpSync(productionContent, dir, { recursive: true });
  return dir;
}

describe('production abilities import', () => {
  it('imports 295 abilities with identity, declarations, crosswalk, and combined rejection reasons', () => {
    const contentDir = importContentDir();
    const result = runCli('import', [
      '--content-dir',
      contentDir,
      '--cache-dir',
      path.join(abilitiesFixture, 'cache'),
    ]);
    expect(result.status).toBe(0);
    expect(result.stderr).not.toContain('Error');
    const report = JSON.parse(result.stdout);
    expect(report).toMatchObject({
      ok: true,
      scope: 'production',
      issues: [],
      counts: { abilities: 295 },
    });

    const canonical = readJson(path.join(contentDir, 'canonical/abilities.json'));
    expect(canonical).toMatchObject({ schemaVersion: 1, family: 'abilities' });
    expect(Object.keys(canonical.records)).toHaveLength(295);
    expect(canonical.records.levitate).toEqual({
      id: 'levitate',
      name: 'Levitate',
      handlerId: 'levitate',
    });
    expect(canonical.records.battery).toEqual({
      id: 'battery',
      name: 'Battery',
      inertInSingles: true,
    });
    expect(canonical.records['dragons-maw']).toEqual({
      id: 'dragons-maw',
      name: 'Dragon’s Maw',
      handlerId: 'dragons-maw',
    });
    expect(canonical.records['minds-eye']).toEqual({
      id: 'minds-eye',
      name: 'Mind’s Eye',
      handlerId: 'minds-eye',
    });

    let handled = 0;
    for (const [id, record] of Object.entries<any>(canonical.records)) {
      expect(record.id).toBe(id);
      expect(typeof record.name).toBe('string');
      expect(record.name.length).toBeGreaterThan(0);
      const hasHandler = typeof record.handlerId === 'string';
      const inert = record.inertInSingles === true;
      expect(hasHandler !== inert).toBe(true);
      expect(Object.keys(record).sort()).toEqual(
        hasHandler ? ['handlerId', 'id', 'name'] : ['id', 'inertInSingles', 'name'],
      );
      if (hasHandler) handled += 1;
    }
    expect(handled).toBe(295 - INERT_IN_SINGLES.length);
    for (const id of INERT_IN_SINGLES) {
      expect(canonical.records[id]).toMatchObject({ inertInSingles: true });
      expect(canonical.records[id].handlerId).toBeUndefined();
    }
    for (const id of EXCLUDED_ABILITIES) {
      expect(canonical.records[id]).toBeUndefined();
    }
    const canonicalText = JSON.stringify(canonical);
    expect(canonicalText).not.toMatch(/onStart|onAlly|isNonstandard/);
    expect(canonicalText).not.toMatch(/pokeapi|showdown|"num"/);

    const crosswalk = readJson(path.join(contentDir, 'crosswalk/abilities.json'));
    expect(crosswalk).toMatchObject({ schemaVersion: 1, family: 'abilities' });
    expect(Object.keys(crosswalk.records)).toHaveLength(295);
    expect(crosswalk.records['dragons-maw']).toEqual({
      pokeapi: { id: 263, identifier: 'dragons-maw' },
      showdown: { key: 'dragonsmaw', num: 263 },
    });
    expect(crosswalk.records['minds-eye']).toEqual({
      pokeapi: { id: 299, identifier: 'minds-eye' },
      showdown: { key: 'mindseye', num: 300 },
    });

    const rejectionReport = readJson(path.join(contentDir, 'rejection-report.json'));
    expect(rejectionReport.counts).toMatchObject({
      total: 447,
      byFamily: { abilities: 107, moves: 336, types: 4 },
      bySource: { pokeapi: 243, showdown: 204 },
    });
    expect(rejectionReport.records).toContainEqual(
      expect.objectContaining({
        family: 'abilities',
        source: 'pokeapi',
        id: 'aerilate',
        reason: 'ABILITY-MEGA-PRIMAL-ONLY',
      }),
    );
    expect(rejectionReport.records).toContainEqual(
      expect.objectContaining({
        family: 'abilities',
        source: 'pokeapi',
        id: 'battle-bond',
        reason: 'ABILITY-GIMMICK-FORM',
      }),
    );
    expect(rejectionReport.records).toContainEqual(
      expect.objectContaining({
        family: 'abilities',
        source: 'pokeapi',
        id: 'piercing-drill',
        reason: 'ABILITY-FUTURE',
      }),
    );
    expect(rejectionReport.records).toContainEqual(
      expect.objectContaining({
        family: 'abilities',
        source: 'showdown',
        id: 'auraguard',
        reason: 'ABILITY-FUTURE',
      }),
    );
    expect(rejectionReport.records).toContainEqual(
      expect.objectContaining({
        family: 'abilities',
        source: 'showdown',
        id: 'mountaineer',
        reason: 'ABILITY-CAP',
      }),
    );
    expect(rejectionReport.records).toContainEqual(
      expect.objectContaining({
        family: 'abilities',
        source: 'showdown',
        id: 'noability',
        reason: 'ABILITY-NO-ABILITY',
      }),
    );
    expect(rejectionReport.records).toContainEqual(
      expect.objectContaining({
        family: 'abilities',
        source: 'showdown',
        id: 'embodyaspectteal',
        reason: 'ABILITY-GIMMICK-FORM',
      }),
    );
    for (const record of rejectionReport.records) {
      expect(typeof record.detail).toBe('string');
      expect(record.detail.length).toBeGreaterThan(0);
    }
  });

  it('is byte-identical on repeat and reproduces the committed ability files', () => {
    const cacheDir = path.join(abilitiesFixture, 'cache');
    const firstContent = importContentDir();
    const secondContent = importContentDir();
    const first = runCli('import', [
      '--content-dir',
      firstContent,
      '--cache-dir',
      cacheDir,
    ]);
    expect(first.status).toBe(0);
    const second = runCli('import', [
      '--content-dir',
      secondContent,
      '--cache-dir',
      cacheDir,
    ]);
    expect(second.status).toBe(0);
    expect(snapshotTree(secondContent)).toEqual(snapshotTree(firstContent));

    for (const relativePath of [
      'canonical/abilities.json',
      'crosswalk/abilities.json',
    ]) {
      expect(readFileSync(path.join(firstContent, relativePath), 'utf8')).toBe(
        readFileSync(path.join(productionContent, relativePath), 'utf8'),
      );
    }
    const importedRejection = readJson(path.join(firstContent, 'rejection-report.json'));
    const committedRejection = readJson(
      path.join(productionContent, 'rejection-report.json'),
    );
    const importedFamilies = new Set(['types', 'moves', 'abilities']);
    expect(
      importedRejection.records.filter((record: any) =>
        importedFamilies.has(record.family),
      ),
    ).toEqual(
      committedRejection.records.filter((record: any) =>
        importedFamilies.has(record.family),
      ),
    );
  });
});

describe('production abilities validation', () => {
  it('validates the committed 295 abilities and resolves every declaration', () => {
    const result = runCli('validate', ['--content-dir', productionContent]);
    expect(result.status).toBe(0);
    const report = JSON.parse(result.stdout);
    expect(report).toMatchObject({
      ok: true,
      scope: 'production',
      issues: [],
      counts: { abilities: 295, rejections: 2674 },
    });
    expect(report.contentVersion).toMatch(/^sha256-[0-9a-f]{64}$/);

    const canonical = readJson(path.join(productionContent, 'canonical/abilities.json'));
    const handlers = HANDLER_REGISTRY.list('ability');
    expect(handlers).toHaveLength(295 - INERT_IN_SINGLES.length);
    for (const [id, record] of Object.entries<any>(canonical.records)) {
      if (record.inertInSingles === true) {
        expect(record.handlerId).toBeUndefined();
        expect(HANDLER_REGISTRY.has('ability', id)).toBe(false);
      } else {
        expect(typeof record.handlerId).toBe('string');
        expect(HANDLER_REGISTRY.has('ability', record.handlerId)).toBe(true);
      }
    }
  });

  it('fails when the ability count is wrong', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'canonical/abilities.json'), (value) => {
      delete value.records.levitate;
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    const report = JSON.parse(result.stdout);
    expect(report.issues).toContainEqual(
      expect.objectContaining({
        code: 'CONTENT-COUNT-ABILITIES',
        location: 'canonical/abilities.json.records',
        expected: 295,
        actual: 294,
      }),
    );
    expect(report.issues).toContainEqual(
      expect.objectContaining({
        code: 'SCOPE-CANONICAL-MISSING',
        location: 'canonical/abilities.json.records.levitate',
      }),
    );
  });

  it('fails when an ability handler id is not registered', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'canonical/abilities.json'), (value) => {
      value.records.levitate.handlerId = 'not-a-registered-handler';
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    const report = JSON.parse(result.stdout);
    expect(report.issues).toContainEqual(
      expect.objectContaining({
        code: 'ABILITY-HANDLER-UNREGISTERED',
        location: 'canonical/abilities.json.records.levitate.handlerId',
      }),
    );
  });

  it('rejects an invalid inert-in-singles marker value', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'canonical/abilities.json'), (value) => {
      value.records.battery.inertInSingles = false;
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    const report = JSON.parse(result.stdout);
    expect(report.issues).toContainEqual(
      expect.objectContaining({
        code: 'CONTENT-SCHEMA',
        location: 'canonical/abilities.json.records.battery.inertInSingles',
      }),
    );
  });

  it('requires exactly one of a handler id or an inert marker', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'canonical/abilities.json'), (value) => {
      value.records.levitate.inertInSingles = true;
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    const report = JSON.parse(result.stdout);
    expect(report.issues).toContainEqual(
      expect.objectContaining({
        code: 'CONTENT-SCHEMA',
        location: 'canonical/abilities.json.records.levitate.inertInSingles',
        message: expect.stringContaining('exactly one'),
      }),
    );
  });

  it('rejects a canonical inert ruling that contradicts the design allowlist', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'canonical/abilities.json'), (value) => {
      value.records.battery = {
        id: 'battery',
        name: 'Battery',
        handlerId: 'damp',
      };
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    const report = JSON.parse(result.stdout);
    expect(report.issues).toContainEqual(
      expect.objectContaining({
        code: 'ABILITY-INERT-MISMATCH',
        location: 'canonical/abilities.json.records.battery',
      }),
    );
  });

  it('fails when an excluded ability is present in canonical data', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'canonical/abilities.json'), (value) => {
      value.records.aerilate = {
        id: 'aerilate',
        name: 'Aerilate',
        handlerId: 'aerilate',
      };
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    const report = JSON.parse(result.stdout);
    expect(report.issues).toContainEqual(
      expect.objectContaining({
        code: 'ABILITY-EXCLUDED-PRESENT',
        location: 'canonical/abilities.json.records.aerilate',
      }),
    );
    expect(report.issues).toContainEqual(
      expect.objectContaining({
        code: 'CONTENT-COUNT-ABILITIES',
        expected: 295,
        actual: 296,
      }),
    );
  });
});

describe('production abilities bundle and loader', () => {
  it('bundles the ability family with typed lookups and no other new families', async () => {
    const outDir = makeTempDir();
    const built = runCli('build-content', [
      '--content-dir',
      productionContent,
      '--out',
      outDir,
    ]);
    expect(built.status).toBe(0);
    const report = JSON.parse(built.stdout);
    expect(report).toMatchObject({ ok: true, counts: { abilities: 295 } });

    const manifest = readJson<ContentManifest>(path.join(outDir, 'manifest.json'));
    expect(manifest.families.map((family) => family.id)).toEqual([
      'abilities',
      'battle-rules',
      'evolution-graph',
      'evolutions',
      'form-index',
      'forms',
      'glasshouse-exhibits',
      'habitats',
      'item-economy',
      'items',
      'learnsets',
      'limits',
      'moves',
      'natures',
      'species',
      'species-index',
      'starter-selection',
      'starters',
      'type-chart',
      'types',
      'unique-species',
      'variant-forms',
      'wild-entries',
      'zone-appearances',
      'zones',
    ]);
    expect(manifest.chunks.map((chunk) => chunk.id)).toEqual([
      'abilities-boot',
      'battle-rules-boot',
      'encounters-canopy',
      'encounters-cinder-caldera',
      'encounters-cinderworks',
      'encounters-deepreach',
      'encounters-frostveil',
      'encounters-glasshouse',
      'encounters-glimmerwood',
      'encounters-harborline',
      'encounters-hearthplain',
      'encounters-mirewood',
      'encounters-seam',
      'encounters-skyreach',
      'encounters-spireward',
      'encounters-sunscar',
      'encounters-tideglass',
      'encounters-wayfarer',
      'evolution-graph-boot',
      'evolutions-boot',
      'form-index-boot',
      'forms-belt',
      'forms-gen-01',
      'forms-gen-02',
      'forms-gen-03',
      'forms-gen-04',
      'forms-gen-05',
      'forms-gen-06',
      'forms-gen-07',
      'forms-gen-08',
      'forms-gen-09',
      'habitats-boot',
      'item-economy-boot',
      'items-boot',
      'learnsets-belt',
      'learnsets-gen-01',
      'learnsets-gen-02',
      'learnsets-gen-03',
      'learnsets-gen-04',
      'learnsets-gen-05',
      'learnsets-gen-06',
      'learnsets-gen-07',
      'learnsets-gen-08',
      'learnsets-gen-09',
      'limits-boot',
      'moves-boot',
      'natures-boot',
      'species-belt',
      'species-gen-01',
      'species-gen-02',
      'species-gen-03',
      'species-gen-04',
      'species-gen-05',
      'species-gen-06',
      'species-gen-07',
      'species-gen-08',
      'species-gen-09',
      'species-index-boot',
      'starter-selection-boot',
      'starters-boot',
      'type-chart-boot',
      'types-boot',
      'unique-species-boot',
      'variant-forms-boot',
      'wild-entries-boot',
      'zones-boot',
    ]);

    const session = await openContent(
      manifest,
      new DirectoryChunkSource(path.join(outDir, 'chunks')),
    );
    expect(session.listRecordIds(ABILITY_FAMILY_ID)).toHaveLength(295);
    const abilities = await session.listAbilities();
    expect(abilities).toHaveLength(295);
    expect(abilities.map((ability) => ability.id)).toEqual(
      expect.arrayContaining(['battery', 'dragons-maw', 'levitate', 'minds-eye']),
    );
    await expect(session.getAbility('levitate')).resolves.toEqual({
      id: 'levitate',
      name: 'Levitate',
      handlerId: 'levitate',
    });
    await expect(session.getAbility('battery')).resolves.toEqual({
      id: 'battery',
      name: 'Battery',
      inertInSingles: true,
    });
    await expect(session.getAbility('aerilate')).rejects.toMatchObject({
      code: 'CONTENT-UNKNOWN-RECORD',
    });
    await expect(session.getAbility('missing')).rejects.toMatchObject({
      code: 'CONTENT-UNKNOWN-RECORD',
    });
    expect(session.listRecordIds('learnsets')).toContain('bulbasaur');
  });

  it('builds byte-identical ability bundles with the same content version on repeat', () => {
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
    expect(Object.values(snapshotTree(firstOut)).join('\n')).not.toMatch(
      /pokeapi|showdown|"num"/,
    );
  });
});
