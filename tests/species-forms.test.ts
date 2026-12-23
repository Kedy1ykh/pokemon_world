import { spawnSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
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
  FORM_FAMILY_ID,
  SPECIES_FAMILY_ID,
  type ContentManifest,
} from '@pokeworld/core';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cliPath = path.join(repoRoot, 'packages/content-pipeline/src/cli.ts');
const productionContent = path.join(repoRoot, 'content/pokemon');
const speciesFixture = path.join(
  repoRoot,
  'packages/content-pipeline/fixtures/upstream-species',
);
const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

function makeTempDir(): string {
  const parent = path.join(repoRoot, '.generated', 'tests');
  mkdirSync(parent, { recursive: true });
  const dir = mkdtempSync(path.join(parent, 'species-'));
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

function copyProductionContent(): string {
  const dir = makeTempDir();
  cpSync(productionContent, dir, { recursive: true });
  return dir;
}

function importSpeciesContentDir(): string {
  const dir = makeTempDir();
  writeJson(path.join(dir, 'design/roster.json'), {
    schemaVersion: 1,
    family: 'roster',
    records: [{ id: 'bulbasaur' }, { id: 'darmanitan' }, { id: 'koraidon' }],
  });
  cpSync(
    path.join(productionContent, 'design/types.json'),
    path.join(dir, 'design/types.json'),
  );
  cpSync(
    path.join(speciesFixture, 'upstream.lock.json'),
    path.join(dir, 'upstream.lock.json'),
  );
  return dir;
}

function validateContent(contentDir: string) {
  const result = runCli('validate', ['--content-dir', contentDir]);
  return { status: result.status, report: JSON.parse(result.stdout) };
}

function buildContent(): {
  outDir: string;
  manifest: ContentManifest;
  report: any;
} {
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
  return { outDir, manifest, report };
}

function expectIssue(report: any, code: string, location?: string): void {
  expect(report.issues).toContainEqual(
    expect.objectContaining({ code, severity: 'error', ...(location ? { location } : {}) }),
  );
}

describe('species and default forms content', () => {
  it('validates 1,025 species and 1,143 forms with the accepted classification counts', () => {
    const result = runCli('validate', ['--content-dir', productionContent]);
    expect(result.status).toBe(0);
    const report = JSON.parse(result.stdout);
    expect(report).toMatchObject({
      ok: true,
      scope: 'production',
      issues: [],
      counts: {
        species: 1025,
        forms: 1143,
        abilities: 295,
      },
    });
  });
});

describe('species and default form loader lookups', () => {
  it('loads species by slug and dex number and forms by game-owned key', async () => {
    const { outDir, manifest } = buildContent();
    const session = await openContent(
      manifest,
      new DirectoryChunkSource(path.join(outDir, 'chunks')),
    );

    const species = await session.listSpecies();
    expect(species).toHaveLength(1025);
    expect(species[0]).toMatchObject({ id: 'bulbasaur', dexNumber: 1 });
    expect(species[1024]).toMatchObject({ id: 'pecharunt', dexNumber: 1025 });
    expect(species.map((entry) => entry.dexNumber)).toEqual(
      Array.from({ length: 1025 }, (_, index) => index + 1),
    );
    expect(species.filter((entry) => entry.isLegendary)).toHaveLength(71);
    expect(species.filter((entry) => entry.isMythical)).toHaveLength(23);
    expect(species.filter((entry) => entry.isUltraBeast)).toHaveLength(11);
    expect(
      species.filter((entry) => entry.isParadox && !entry.isLegendary),
    ).toHaveLength(20);
    expect(
      species.filter((entry) => entry.isParadox && entry.isLegendary),
    ).toHaveLength(2);
    expect(
      species.filter(
        (entry) =>
          !entry.isLegendary &&
          !entry.isMythical &&
          !entry.isUltraBeast &&
          !entry.isParadox,
      ),
    ).toHaveLength(900);
    expect(species.filter((entry) => entry.isBaby)).toHaveLength(19);

    await expect(session.getSpecies('darmanitan')).resolves.toMatchObject({
      id: 'darmanitan',
      dexNumber: 555,
      name: 'Darmanitan',
      generation: 5,
      defaultFormKey: 'darmanitan',
      formKeys: [
        'darmanitan',
        'darmanitan-galar',
        'darmanitan-zen',
        'darmanitan-galar-zen',
      ],
    });
    await expect(session.getSpeciesByDexNumber(151)).resolves.toMatchObject({
      id: 'mew',
      isMythical: true,
    });
    await expect(session.getSpeciesByDexNumber(1025)).resolves.toMatchObject({
      id: 'pecharunt',
    });
    await expect(session.getSpecies('koraidon')).resolves.toMatchObject({
      isLegendary: true,
      isParadox: true,
    });
    await expect(session.getSpecies('nihilego')).resolves.toMatchObject({
      isLegendary: false,
      isUltraBeast: true,
      isParadox: false,
    });
    await expect(session.getSpecies('great-tusk')).resolves.toMatchObject({
      isLegendary: false,
      isUltraBeast: false,
      isParadox: true,
    });
    await expect(session.getSpecies('togepi')).resolves.toMatchObject({
      isBaby: true,
    });

    const forms = await session.listForms();
    expect(forms).toHaveLength(1143);
    await expect(session.getForm('darmanitan')).resolves.toMatchObject({
      key: 'darmanitan',
      speciesId: 'darmanitan',
      label: 'Darmanitan',
      types: ['fire'],
      baseStats: { hp: 105, atk: 140, def: 55, spa: 30, spd: 55, spe: 95 },
      abilitySlots: [
        { slot: 1, abilityId: 'sheer-force', hidden: false },
        { slot: 3, abilityId: 'zen-mode', hidden: true },
      ],
      weightKg: 92.9,
      assetKeys: {
        battle: 'battle:darmanitan',
        dex: 'dex:darmanitan',
        overworld: 'overworld:darmanitan',
      },
      design: {
        id: 'darmanitan',
        kind: 'default',
        variantFlag: false,
      },
    });
    await expect(session.getForm('bulbasaur')).resolves.toMatchObject({
      key: 'bulbasaur',
      types: ['grass', 'poison'],
      baseStats: { hp: 45, atk: 49, def: 49, spa: 65, spd: 65, spe: 45 },
      weightKg: 6.9,
    });

    await expect(session.getSpecies('missing')).rejects.toMatchObject({
      code: 'CONTENT-UNKNOWN-RECORD',
    });
    await expect(session.getSpeciesByDexNumber(0)).rejects.toMatchObject({
      code: 'CONTENT-UNKNOWN-RECORD',
    });
    await expect(session.getForm('darmanitan-standard')).rejects.toMatchObject({
      code: 'CONTENT-UNKNOWN-RECORD',
    });
  });

  it('resolves every form type and ability reference against the imported tables', async () => {
    const { outDir, manifest } = buildContent();
    const session = await openContent(
      manifest,
      new DirectoryChunkSource(path.join(outDir, 'chunks')),
    );

    const species = await session.listSpecies();
    const speciesIds = new Set(species.map((entry) => entry.id));
    const forms = await session.listForms();
    const types = new Set((await session.listTypes()).map((entry) => entry.id));
    const chart = await session.getTypeChart();
    const abilities = new Set((await session.listAbilities()).map((entry) => entry.id));
    expect(abilities.size).toBe(295);

    const assetKeys = new Set<string>();
    for (const form of forms) {
      expect(speciesIds.has(form.speciesId)).toBe(true);
      expect(form.types.length).toBeGreaterThan(0);
      for (const type of form.types) {
        expect(types.has(type)).toBe(true);
        expect(chart[type]).toBeDefined();
      }
      expect(form.abilitySlots.length).toBeGreaterThan(0);
      for (const slot of form.abilitySlots) {
        expect(abilities.has(slot.abilityId)).toBe(true);
      }
      for (const key of Object.values(form.assetKeys)) {
        expect(key).toMatch(/^(battle|dex|overworld):[a-z][a-z0-9-]*$/);
        expect(key).not.toContain('://');
        expect(key.startsWith('/')).toBe(false);
        expect(assetKeys.has(key)).toBe(false);
        assetKeys.add(key);
      }
    }
  });
});

describe('species and default form crosswalk', () => {
  it('maps every species and form to PokeAPI ids/identifiers and Showdown keys/names', async () => {
    const { outDir, manifest } = buildContent();
    const session = await openContent(
      manifest,
      new DirectoryChunkSource(path.join(outDir, 'chunks')),
    );
    const species = await session.listSpecies();
    const forms = await session.listForms();

    const speciesCrosswalk = readJson(path.join(productionContent, 'crosswalk/species.json'));
    const formsCrosswalk = readJson(path.join(productionContent, 'crosswalk/forms.json'));
    expect(Object.keys(speciesCrosswalk.records).sort()).toEqual(
      species.map((entry) => entry.id).sort(),
    );
    expect(Object.keys(formsCrosswalk.records).sort()).toEqual(
      forms.map((entry) => entry.key).sort(),
    );

    for (const record of species) {
      const entry = speciesCrosswalk.records[record.id];
      expect(entry.pokeapi).toEqual({
        id: record.dexNumber,
        identifier: record.id,
      });
      expect(typeof entry.showdown.key).toBe('string');
      expect(entry.showdown.key.length).toBeGreaterThan(0);
      expect(typeof entry.showdown.name).toBe('string');
      expect(entry.showdown.name.length).toBeGreaterThan(0);
    }
    for (const form of forms) {
      const entry = formsCrosswalk.records[form.key];
      if (entry.pokeapi !== undefined) {
        expect(Number.isInteger(entry.pokeapi.id)).toBe(true);
        expect(typeof entry.pokeapi.identifier).toBe('string');
      } else {
        expect(form.key).toBe('cherrim-sunshine');
      }
      expect(typeof entry.showdown.key).toBe('string');
      expect(typeof entry.showdown.name).toBe('string');
      if (form.key === form.speciesId) {
        expect(entry.showdown).toEqual(
          speciesCrosswalk.records[form.speciesId].showdown,
        );
      }
    }

    expect(speciesCrosswalk.records['bulbasaur']).toEqual({
      pokeapi: { id: 1, identifier: 'bulbasaur' },
      showdown: { key: 'bulbasaur', name: 'Bulbasaur' },
    });
    expect(speciesCrosswalk.records['nidoran-f']).toEqual({
      pokeapi: { id: 29, identifier: 'nidoran-f' },
      showdown: { key: 'nidoranf', name: 'Nidoran-F' },
    });
    expect(formsCrosswalk.records['darmanitan']).toEqual({
      pokeapi: { id: 555, identifier: 'darmanitan-standard' },
      showdown: { key: 'darmanitan', name: 'Darmanitan' },
    });
    expect(formsCrosswalk.records['minior']).toEqual({
      pokeapi: { id: 774, identifier: 'minior-red-meteor' },
      showdown: { key: 'minior', name: 'Minior' },
    });
    expect(formsCrosswalk.records['meowstic']).toEqual({
      pokeapi: { id: 678, identifier: 'meowstic-male' },
      showdown: { key: 'meowstic', name: 'Meowstic' },
    });
    expect(formsCrosswalk.records['basculin']).toEqual({
      pokeapi: { id: 550, identifier: 'basculin-red-striped' },
      showdown: { key: 'basculin', name: 'Basculin' },
    });
  });
});

describe('species and default form isolation', () => {
  it('links forms to learnsets without leaking upstream ids into runtime records', async () => {
    const { outDir, manifest } = buildContent();
    const session = await openContent(
      manifest,
      new DirectoryChunkSource(path.join(outDir, 'chunks')),
    );

    expect(manifest.families.map((family) => family.id)).toContain('learnsets');
    expect(manifest.families.map((family) => family.id)).toContain(SPECIES_FAMILY_ID);
    expect(manifest.families.map((family) => family.id)).toContain(FORM_FAMILY_ID);

    const species = await session.listSpecies();
    for (const entry of species) {
      expect(entry.formKeys[0]).toBe(entry.id);
      expect(entry).not.toHaveProperty('types');
      expect(entry).not.toHaveProperty('baseStats');
      expect(entry).not.toHaveProperty('learnsetId');
    }

    const forms = await session.listForms();
    expect(forms).toHaveLength(1143);
    for (const form of forms) {
      expect(form.learnsetId).toMatch(/^[a-z][a-z0-9-]*$/);
      expect(form).not.toHaveProperty('learnset');
      expect(form).not.toHaveProperty('alternateForms');
      expect(form.design.id).toBe(form.key);
    }
    expect(forms.filter((form) => 'genderOverrides' in form)).toHaveLength(4);

    const bundleText = Object.values(snapshotTree(outDir)).join('\n');
    expect(bundleText).toContain('learnsetId');
    expect(bundleText).not.toContain('alternateForms');
    expect(bundleText).not.toContain('"pokeapi"');
    expect(bundleText).not.toContain('"showdown"');
  });

  it('builds species and forms deterministically', () => {
    const first = buildContent();
    const second = buildContent();
    expect(second.report.contentVersion).toBe(first.report.contentVersion);
    expect(snapshotTree(second.outDir)).toEqual(snapshotTree(first.outDir));
    expect(snapshotTree(first.outDir)['manifest.json']).not.toMatch(
      /\d{4}-\d{2}-\d{2}T\d{2}:/,
    );
  });
});

describe('species and default form negatives', () => {
  it('fails when a species is missing from the roster and canonical data', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'canonical/species/gen-01.json'), (value) => {
      delete value.records.bulbasaur;
    });
    const { status, report } = validateContent(contentDir);
    expect(status).toBe(1);
    const countIssue = report.issues.find((issue: any) => issue.code === 'CONTENT-COUNT-SPECIES');
    expect(countIssue).toMatchObject({
      code: 'CONTENT-COUNT-SPECIES',
      location: 'canonical/species.records',
      expected: 1025,
      actual: 1024,
    });
    expectIssue(report, 'SCOPE-CANONICAL-MISSING', 'canonical/species.records');
  });

  it('fails when a default form is missing', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'canonical/forms/gen-01.json'), (value) => {
      delete value.records.bulbasaur;
    });
    const { status, report } = validateContent(contentDir);
    expect(status).toBe(1);
    expectIssue(report, 'CONTENT-COUNT-FORMS', 'canonical/forms.records');
    expect(report.issues.find((issue: any) => issue.code === 'CONTENT-COUNT-FORMS')).toMatchObject({
      expected: 1143,
      actual: 1142,
    });
  });

  it('fails on a duplicate key across canonical generation files', () => {
    const contentDir = copyProductionContent();
    const source = readJson(path.join(contentDir, 'canonical/species/gen-01.json'));
    editJson(path.join(contentDir, 'canonical/species/gen-02.json'), (value) => {
      value.records.bulbasaur = source.records.bulbasaur;
    });
    const { status, report } = validateContent(contentDir);
    expect(status).toBe(1);
    expectIssue(
      report,
      'CONTENT-DUPLICATE-RECORD',
      'canonical/species/gen-02.json.records.bulbasaur',
    );
  });

  it('fails on a missing crosswalk row', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'crosswalk/species.json'), (value) => {
      delete value.records.bulbasaur;
    });
    editJson(path.join(contentDir, 'crosswalk/forms.json'), (value) => {
      delete value.records.bulbasaur;
    });
    const { status, report } = validateContent(contentDir);
    expect(status).toBe(1);
    expectIssue(
      report,
      'CROSSWALK-RECORD-MISSING',
      'crosswalk/species.json.records.bulbasaur',
    );
    expectIssue(
      report,
      'CROSSWALK-RECORD-MISSING',
      'crosswalk/forms.json.records.bulbasaur',
    );
  });

  it('fails on an invalid classification', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'canonical/species/gen-01.json'), (value) => {
      value.records.bulbasaur.isUltraBeast = true;
    });
    const { status, report } = validateContent(contentDir);
    expect(status).toBe(1);
    expect(report.issues.find((issue: any) => issue.code === 'SPECIES-COUNT-ULTRA-BEAST')).toMatchObject({
      expected: 11,
      actual: 12,
    });
    expect(report.issues.find((issue: any) => issue.code === 'SPECIES-COUNT-ORDINARY')).toMatchObject({
      expected: 900,
      actual: 899,
    });
  });

  it('fails on a dangling type reference', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'canonical/types.json'), (value) => {
      delete value.records.fairy;
    });
    const { status, report } = validateContent(contentDir);
    expect(status).toBe(1);
    expectIssue(
      report,
      'FORM-TYPE-UNKNOWN',
      'canonical/forms/gen-01.json.records.clefairy.types[0]',
    );
  });

  it('fails on a dangling ability reference', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'canonical/abilities.json'), (value) => {
      delete value.records.overgrow;
    });
    const { status, report } = validateContent(contentDir);
    expect(status).toBe(1);
    expectIssue(
      report,
      'FORM-ABILITY-UNKNOWN',
      'canonical/forms/gen-01.json.records.bulbasaur.abilitySlots[0].abilityId',
    );
  });

  it('fails on upstream-ID leakage into a runtime record', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'canonical/forms/gen-01.json'), (value) => {
      value.records.bulbasaur.pokeapiId = 1;
    });
    const { status, report } = validateContent(contentDir);
    expect(status).toBe(1);
    expect(report.issues).toContainEqual(
      expect.objectContaining({
        code: 'CONTENT-SCHEMA',
        severity: 'error',
        location: 'canonical/forms/gen-01.json.records.bulbasaur',
        message: expect.stringContaining('pokeapiId'),
      }),
    );
  });

  it('fails when the design roster drops an admitted species', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'design/roster.json'), (value) => {
      value.records = value.records.filter((entry: any) => entry.id !== 'bulbasaur');
    });
    const { status, report } = validateContent(contentDir);
    expect(status).toBe(1);
    expectIssue(report, 'CONTENT-COUNT-SPECIES-ALLOWLIST', 'design/roster.json.records');
    expectIssue(
      report,
      'SCOPE-CANONICAL-OUTSIDE-ALLOWLIST',
      'canonical/species/gen-01.json.records.bulbasaur',
    );
  });
});

describe('species and default form import', () => {
  it('imports the pinned species fixture through the roster allowlist and is byte-identical on repeat', () => {
    const firstContent = importSpeciesContentDir();
    const cacheDir = path.join(speciesFixture, 'cache');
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
      counts: {
        types: 18,
        typeChartRows: 18,
        natures: 25,
        species: 3,
        forms: 3,
        rejections: 6,
      },
    });

    const speciesGen01 = readJson(
      path.join(firstContent, 'canonical/species/gen-01.json'),
    );
    expect(Object.keys(speciesGen01.records)).toEqual(['bulbasaur']);
    expect(speciesGen01.records.bulbasaur).toMatchObject({
      id: 'bulbasaur',
      dexNumber: 1,
      generation: 1,
      defaultFormKey: 'bulbasaur',
      formKeys: ['bulbasaur'],
    });
    expect(
      readJson(path.join(firstContent, 'canonical/species/gen-05.json')).records.darmanitan,
    ).toMatchObject({
      id: 'darmanitan',
      defaultFormKey: 'darmanitan',
      formKeys: ['darmanitan'],
    });
    expect(
      readJson(path.join(firstContent, 'canonical/forms/gen-05.json')).records.darmanitan,
    ).toMatchObject({
      key: 'darmanitan',
      speciesId: 'darmanitan',
      types: ['fire'],
      abilitySlots: [
        { slot: 1, abilityId: 'sheer-force', hidden: false },
        { slot: 3, abilityId: 'zen-mode', hidden: true },
      ],
      assetKeys: {
        battle: 'battle:darmanitan',
        dex: 'dex:darmanitan',
        overworld: 'overworld:darmanitan',
      },
    });
    expect(existsSync(path.join(firstContent, 'canonical/species/gen-02.json'))).toBe(false);

    const speciesCrosswalk = readJson(
      path.join(firstContent, 'crosswalk/species.json'),
    );
    const formsCrosswalk = readJson(
      path.join(firstContent, 'crosswalk/forms.json'),
    );
    expect(speciesCrosswalk.records.darmanitan).toEqual({
      pokeapi: { id: 555, identifier: 'darmanitan' },
      showdown: { key: 'darmanitan', name: 'Darmanitan' },
    });
    expect(formsCrosswalk.records.darmanitan).toEqual({
      pokeapi: { id: 555, identifier: 'darmanitan-standard' },
      showdown: { key: 'darmanitan', name: 'Darmanitan' },
    });

    const rejectionReport = readJson(
      path.join(firstContent, 'rejection-report.json'),
    );
    expect(rejectionReport.records).toContainEqual(
      expect.objectContaining({
        family: 'species',
        source: 'pokeapi',
        id: 'ivysaur',
        reason: 'ROSTER-OUT-OF-SCOPE',
      }),
    );

    const secondContent = importSpeciesContentDir();
    const second = runCli('import', [
      '--content-dir',
      secondContent,
      '--cache-dir',
      cacheDir,
    ]);
    expect(second.status).toBe(0);
    expect(snapshotTree(secondContent)).toEqual(snapshotTree(firstContent));
  });
});
