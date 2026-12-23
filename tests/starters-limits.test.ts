import { spawnSync } from 'node:child_process';
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { DirectoryChunkSource } from '@pokeworld/adapters';
import { openContent } from '@pokeworld/application';
import {
  ContentLoader,
  selectStarterPool,
  type ContentManifest,
  type SaveLimitRecord,
} from '@pokeworld/core';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cliPath = path.join(repoRoot, 'packages/content-pipeline/src/cli.ts');
const productionContent = path.join(repoRoot, 'content/pokemon');
const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

function makeTempDir(): string {
  const parent = path.join(repoRoot, '.generated', 'tests');
  mkdirSync(parent, { recursive: true });
  const dir = mkdtempSync(path.join(parent, 'starters-'));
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

function copyProductionContent(): string {
  const dir = makeTempDir();
  cpSync(productionContent, dir, { recursive: true });
  return dir;
}

function validatedReport(contentDir: string): any {
  const result = runCli('validate', ['--content-dir', contentDir]);
  return JSON.parse(result.stdout);
}

function expectIssue(
  report: any,
  code: string,
  location?: string | ReturnType<typeof expect.stringContaining>,
): void {
  expect(report.issues).toContainEqual(
    expect.objectContaining({
      code,
      ...(location === undefined ? {} : { location }),
    }),
  );
}

describe('starter pool and per-save limits validation', () => {
  it('validates the 312-species pool, named limits, and uniqueness facts', () => {
    const result = runCli('validate', ['--content-dir', productionContent]);
    expect(result.status).toBe(0);
    const report = JSON.parse(result.stdout);
    expect(report).toMatchObject({
      ok: true,
      scope: 'production',
      issues: [],
      counts: {
        starterPool: 312,
        limits: 7,
        uniqueSpecies: 94,
        variantFlags: 99,
        perSaveAlternatives: 4,
        dualRouteUniqueSpecies: 6,
      },
    });
    expect(report.contentVersion).toMatch(/^sha256-[0-9a-f]{64}$/);
  });

  it('stores the starter pool and limits as independent design data', () => {
    const starters = readJson(path.join(productionContent, 'design/starters.json'));
    expect(starters).toMatchObject({
      schemaVersion: 1,
      family: 'starters',
      selection: { kind: 'all' },
    });
    expect(starters.records).toHaveLength(312);
    expect(starters.records.map((record: any) => record.id)).toContain('nidoran-f');
    expect(starters.records.map((record: any) => record.id)).toContain('nidoran-m');
    expect(starters.records.map((record: any) => record.id)).not.toContain('basculin');

    const limits = readJson(path.join(productionContent, 'design/limits.json'));
    expect(limits).toMatchObject({
      schemaVersion: 1,
      family: 'limits',
    });
    const byId = new Map(
      limits.records.map((record: any) => [record.id, record] as const),
    );
    expect(byId.get('master-ball')).toEqual({
      id: 'master-ball',
      kind: 'item',
      itemIds: ['master-ball'],
      limit: 1,
    });
    expect(byId.get('kubfu-scroll')).toEqual({
      id: 'kubfu-scroll',
      kind: 'item',
      itemIds: ['scroll-of-darkness', 'scroll-of-waters'],
      limit: 1,
    });
    expect(byId.get('gimmighoul-coin')).toEqual({
      id: 'gimmighoul-coin',
      kind: 'item',
      itemIds: ['gimmighoul-coin'],
      limit: 999,
    });
    expect(limits.records.filter((record: any) => record.kind === 'form-alternative')).toHaveLength(4);
  });

  it('rejects a wrong starter pool count', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'design/starters.json'), (value) => {
      value.records.pop();
    });
    const report = validatedReport(contentDir);
    expect(report.issues).toContainEqual(
      expect.objectContaining({
        code: 'STARTER-POOL-COUNT',
        expected: 312,
        actual: 311,
      }),
    );
  });

  it('rejects a starter that is excluded by eligibility rulings', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'design/starters.json'), (value) => {
      value.records[0].id = 'pichu';
    });
    const report = validatedReport(contentDir);
    expectIssue(report, 'STARTER-POOL-INELIGIBLE');
    expect(report.issues).not.toHaveLength(0);
  });

  it('rejects a starter that does not resolve to an admitted species', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'design/starters.json'), (value) => {
      value.records[0].id = 'missingno';
    });
    const report = validatedReport(contentDir);
    expectIssue(report, 'STARTER-POOL-UNKNOWN-SPECIES');
  });

  it('rejects a starter selection that names a species outside the pool', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'design/starters.json'), (value) => {
      value.selection = { kind: 'subset', speciesIds: ['missingno'] };
    });
    const report = validatedReport(contentDir);
    expectIssue(report, 'STARTER-SELECTION-UNKNOWN');
  });

  it('rejects a limit that double-spends an item', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'design/limits.json'), (value) => {
      value.records.push({
        id: 'master-ball-again',
        kind: 'item',
        itemIds: ['master-ball'],
        limit: 1,
      });
    });
    const report = validatedReport(contentDir);
    expectIssue(report, 'LIMIT-DOUBLE-SPEND');
  });

  it('rejects splitting the shared Kubfu Scroll limit into two independent counters', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'design/limits.json'), (value) => {
      const kubfu = value.records.find(
        (record: any) => record.id === 'kubfu-scroll',
      );
      kubfu.itemIds = ['scroll-of-darkness'];
      value.records.push({
        id: 'kubfu-scroll-waters',
        kind: 'item',
        itemIds: ['scroll-of-waters'],
        limit: 1,
      });
    });
    const report = validatedReport(contentDir);
    expectIssue(report, 'LIMIT-KUBFU-SCROLL-GROUP');
  });

  it('rejects an item limit that conflicts with the item economy', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'design/item-economy.json'), (value) => {
      const master = value.records.find(
        (record: any) => record.itemId === 'master-ball',
      );
      master.perSaveLimit = 2;
    });
    const report = validatedReport(contentDir);
    expectIssue(report, 'LIMIT-ECONOMY-MISMATCH');
  });

  it('rejects a limit that references an unknown item', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'design/limits.json'), (value) => {
      const kubfu = value.records.find(
        (record: any) => record.id === 'kubfu-scroll',
      );
      kubfu.itemIds[0] = 'not-an-item';
    });
    const report = validatedReport(contentDir);
    expectIssue(report, 'LIMIT-UNKNOWN-ITEM');
  });

  it('rejects a form alternative that references an unknown form', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'design/limits.json'), (value) => {
      const record = value.records.find(
        (record: any) => record.id === 'articuno-galar',
      );
      record.alternativeFormKey = 'missing-form';
    });
    const report = validatedReport(contentDir);
    expectIssue(report, 'LIMIT-UNKNOWN-FORM');
  });

  it('rejects both branches of a per-save form alternative', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'design/limits.json'), (value) => {
      value.records.push({
        id: 'articuno-base',
        kind: 'form-alternative',
        baseFormKey: 'articuno-galar',
        alternativeFormKey: 'articuno',
        limit: 1,
      });
    });
    const report = validatedReport(contentDir);
    expectIssue(report, 'LIMIT-FORM-ALTERNATIVE-BOTH-BRANCHES');
  });

  it('rejects a variant flag counted through the form facts', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'design/forms.json'), (value) => {
      const rule = value.records.find(
        (record: any) => record.id === 'articuno-galar',
      );
      rule.variantFlag = false;
    });
    const report = validatedReport(contentDir);
    expectIssue(report, 'UNIQUE-COUNT-VARIANT-FORMS');
  });
});

describe('starter, limit, and uniqueness loader surface', () => {
  it('loads starter data, limits, and unique/variant facts through the bundle and loader', async () => {
    const outDir = makeTempDir();
    const built = runCli('build-content', [
      '--content-dir',
      productionContent,
      '--out',
      outDir,
    ]);
    expect(built.status).toBe(0);
    const report = JSON.parse(built.stdout);
    const manifest = readJson<ContentManifest>(path.join(outDir, 'manifest.json'));
    expect(manifest.contentVersion).toBe(report.contentVersion);
    expect(manifest.families.map((family) => family.id)).toEqual(
      expect.arrayContaining([
        'starters',
        'starter-selection',
        'limits',
        'unique-species',
        'variant-forms',
      ]),
    );

    const source = new DirectoryChunkSource(path.join(outDir, 'chunks'));
    const loader = ContentLoader.create(manifest, source);
    await loader.loadBoot();
    const directStarters = await loader.listStarters();
    expect(directStarters).toHaveLength(312);
    expect(await loader.getStarterSelection()).toEqual({ kind: 'all' });

    const session = await openContent(
      manifest,
      new DirectoryChunkSource(path.join(outDir, 'chunks')),
    );
    expect(session.listRecordIds('starters')).toHaveLength(312);
    expect(session.listRecordIds('limits')).toHaveLength(7);
    expect(session.listRecordIds('unique-species')).toHaveLength(94);
    expect(session.listRecordIds('variant-forms')).toHaveLength(99);

    const pool = await session.listStarters();
    expect(pool).toHaveLength(312);
    expect(pool.map((entry) => entry.id)).toEqual(
      expect.arrayContaining(['bulbasaur', 'nidoran-f', 'nidoran-m']),
    );
    expect(pool.map((entry) => entry.id)).not.toContain('basculin');
    expect(pool.map((entry) => entry.id)).not.toContain('poipole');
    const slice = selectStarterPool(pool, {
      kind: 'subset',
      speciesIds: ['bulbasaur', 'charmander'],
    });
    expect(slice.map((entry) => entry.id)).toEqual(['bulbasaur', 'charmander']);

    const limits = await session.listLimits();
    expect(limits).toHaveLength(7);
    expect(limits).toContainEqual<SaveLimitRecord>({
      id: 'master-ball',
      kind: 'item',
      itemIds: ['master-ball'],
      limit: 1,
    });
    expect(limits).toContainEqual<SaveLimitRecord>({
      id: 'kubfu-scroll',
      kind: 'item',
      itemIds: ['scroll-of-darkness', 'scroll-of-waters'],
      limit: 1,
    });
    expect(limits).toContainEqual<SaveLimitRecord>({
      id: 'articuno-galar',
      kind: 'form-alternative',
      baseFormKey: 'articuno',
      alternativeFormKey: 'articuno-galar',
      limit: 1,
    });
    await expect(session.getLimit('gimmighoul-coin')).resolves.toEqual({
      id: 'gimmighoul-coin',
      kind: 'item',
      itemIds: ['gimmighoul-coin'],
      limit: 999,
    });

    const uniqueSpecies = await session.listUniqueSpecies();
    expect(uniqueSpecies).toHaveLength(94);
    const articuno = uniqueSpecies.find((fact) => fact.id === 'articuno');
    expect(articuno).toMatchObject({
      legendary: true,
      mythical: false,
      forms: ['articuno', 'articuno-galar'],
      hasEvolutionRoute: false,
    });
    expect(
      uniqueSpecies.filter((fact) => fact.hasEvolutionRoute).map((fact) => fact.id),
    ).toEqual([
      'cosmoem',
      'lunala',
      'melmetal',
      'silvally',
      'solgaleo',
      'urshifu',
    ]);
    const urshifu = uniqueSpecies.find((fact) => fact.id === 'urshifu');
    expect(urshifu?.evolutionRoutes).toHaveLength(2);

    const variantForms = await session.listVariantForms();
    expect(variantForms).toHaveLength(99);
    expect(variantForms).toContainEqual({
      id: 'articuno-galar',
      speciesId: 'articuno',
      kind: 'regional',
      alternativeTo: 'articuno',
    });
    expect(
      variantForms.some((fact) => fact.id === 'urshifu-rapid-strike'),
    ).toBe(true);
    expect(variantForms.some((fact) => fact.id.endsWith('-blade'))).toBe(false);
  });
});
