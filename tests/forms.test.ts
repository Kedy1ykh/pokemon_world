import { cpSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { DirectoryChunkSource } from '@pokeworld/adapters';
import { openContent } from '@pokeworld/application';
import {
  type ContentManifest,
  type FormRuntimeRecord,
} from '@pokeworld/core';
import {
  cleanupTempDirs,
  copyProductionContent,
  editJson,
  expectIssue,
  makeTempDir,
  productionContentPath as productionContent,
  readJson,
  repoRoot,
  runCli,
  snapshotTree,
  writeJson,
} from './support/content-fixtures';

const speciesFixture = path.join(
  repoRoot,
  'packages/content-pipeline/fixtures/upstream-species',
);
const EXPECTED_FORM_KIND_COUNTS = {
  default: 1025,
  regional: 58,
  persistent: 41,
  battle: 19,
} as const;

const EXPECTED_BATTLE_TRIGGERS: Readonly<
  Record<string, { baseFormKey: string; kind: string; id: string }>
> = {
  'aegislash-blade': { baseFormKey: 'aegislash', kind: 'ability', id: 'stance-change' },
  'castform-sunny': { baseFormKey: 'castform', kind: 'ability', id: 'forecast' },
  'castform-rainy': { baseFormKey: 'castform', kind: 'ability', id: 'forecast' },
  'castform-snowy': { baseFormKey: 'castform', kind: 'ability', id: 'forecast' },
  'cherrim-sunshine': { baseFormKey: 'cherrim', kind: 'ability', id: 'flower-gift' },
  'cramorant-gulping': { baseFormKey: 'cramorant', kind: 'ability', id: 'gulp-missile' },
  'cramorant-gorging': { baseFormKey: 'cramorant', kind: 'ability', id: 'gulp-missile' },
  'darmanitan-zen': { baseFormKey: 'darmanitan', kind: 'ability', id: 'zen-mode' },
  'darmanitan-galar-zen': { baseFormKey: 'darmanitan-galar', kind: 'ability', id: 'zen-mode' },
  'eiscue-noice': { baseFormKey: 'eiscue', kind: 'ability', id: 'ice-face' },
  'meloetta-pirouette': { baseFormKey: 'meloetta', kind: 'move', id: 'relic-song' },
  'mimikyu-busted': { baseFormKey: 'mimikyu', kind: 'ability', id: 'disguise' },
  'minior-core': { baseFormKey: 'minior', kind: 'ability', id: 'shields-down' },
  'morpeko-hangry': { baseFormKey: 'morpeko', kind: 'ability', id: 'hunger-switch' },
  'palafin-hero': { baseFormKey: 'palafin', kind: 'ability', id: 'zero-to-hero' },
  'wishiwashi-school': { baseFormKey: 'wishiwashi', kind: 'ability', id: 'schooling' },
  'zacian-crowned': { baseFormKey: 'zacian', kind: 'item', id: 'rusted-sword' },
  'zamazenta-crowned': { baseFormKey: 'zamazenta', kind: 'item', id: 'rusted-shield' },
  'zygarde-complete': { baseFormKey: 'zygarde', kind: 'ability', id: 'power-construct' },
};

afterEach(cleanupTempDirs);

function validateContent(contentDir: string) {
  const result = runCli('validate', ['--content-dir', contentDir]);
  return { status: result.status, report: JSON.parse(result.stdout) };
}

function buildContent(): { outDir: string; manifest: ContentManifest } {
  const outDir = makeTempDir();
  const built = runCli('build-content', [
    '--content-dir',
    productionContent,
    '--out',
    outDir,
  ]);
  expect(built.status).toBe(0);
  const manifest = readJson<ContentManifest>(path.join(outDir, 'manifest.json'));
  return { outDir, manifest };
}

function formByKey(forms: readonly FormRuntimeRecord[], key: string): FormRuntimeRecord {
  const form = forms.find((candidate) => candidate.key === key);
  if (form === undefined) throw new Error(`Missing form ${key}`);
  return form;
}

function importFormsContentDir(): string {
  const dir = makeTempDir();
  writeJson(path.join(dir, 'design/roster.json'), {
    schemaVersion: 1,
    family: 'roster',
    records: [
      { id: 'bulbasaur' },
      { id: 'darmanitan' },
      { id: 'koraidon' },
      { id: 'meowstic' },
    ],
  });
  cpSync(
    path.join(productionContent, 'design/types.json'),
    path.join(dir, 'design/types.json'),
  );
  cpSync(
    path.join(speciesFixture, 'upstream.lock.json'),
    path.join(dir, 'upstream.lock.json'),
  );
  writeJson(path.join(dir, 'design/forms.json'), {
    schemaVersion: 1,
    family: 'forms',
    records: [
      {
        id: 'bulbasaur',
        speciesId: 'bulbasaur',
        kind: 'default',
        variantFlag: false,
        acquisition: { kind: 'wild' },
        switchRule: { kind: 'fixed' },
      },
      {
        id: 'darmanitan',
        speciesId: 'darmanitan',
        kind: 'default',
        variantFlag: false,
        acquisition: { kind: 'evolution' },
        switchRule: { kind: 'fixed' },
      },
      {
        id: 'koraidon',
        speciesId: 'koraidon',
        kind: 'default',
        variantFlag: false,
        acquisition: { kind: 'quest' },
        switchRule: { kind: 'fixed' },
      },
      {
        id: 'meowstic',
        speciesId: 'meowstic',
        kind: 'default',
        variantFlag: false,
        acquisition: { kind: 'wild' },
        switchRule: { kind: 'fixed' },
      },
      {
        id: 'darmanitan-galar',
        speciesId: 'darmanitan',
        kind: 'regional',
        variantFlag: true,
        acquisition: { kind: 'evolution' },
        switchRule: { kind: 'fixed' },
      },
      {
        id: 'darmanitan-zen',
        speciesId: 'darmanitan',
        kind: 'battle',
        variantFlag: false,
        acquisition: { kind: 'derived' },
        switchRule: { kind: 'none' },
        battleForm: {
          baseFormKey: 'darmanitan',
          trigger: { kind: 'ability', id: 'zen-mode' },
        },
      },
    ],
  });
  return dir;
}

describe('admitted alternate forms content', () => {
  it('validates 1,143 forms with the accepted 1,025 / 58 / 41 / 19 partition', () => {
    const result = runCli('validate', ['--content-dir', productionContent]);
    expect(result.status).toBe(0);
    const report = JSON.parse(result.stdout);
    expect(report).toMatchObject({
      ok: true,
      scope: 'production',
      issues: [],
      counts: { species: 1025, forms: 1143 },
    });

    const design = readJson(path.join(productionContent, 'design/forms.json'));
    expect(design.records).toHaveLength(1143);
    const kindCounts = { default: 0, regional: 0, persistent: 0, battle: 0 };
    for (const rule of design.records) {
      kindCounts[rule.kind as keyof typeof kindCounts] += 1;
    }
    expect(kindCounts).toEqual(EXPECTED_FORM_KIND_COUNTS);
    expect(design.records.filter((rule: any) => rule.kind !== 'default')).toHaveLength(118);
    expect(design.records.filter((rule: any) => rule.variantFlag)).toHaveLength(99);
    expect(design.records.filter((rule: any) => rule.battleForm)).toHaveLength(19);
    expect(
      design.records
        .filter((rule: any) => rule.perSaveAlternative)
        .map((rule: any) => rule.id)
        .sort(),
    ).toEqual([
      'articuno-galar',
      'moltres-galar',
      'urshifu-rapid-strike',
      'zapdos-galar',
    ]);
  });

  it('records out-of-scope PokeAPI and Showdown forms in the rejection report and never admits them', async () => {
    const report = readJson(
      path.join(productionContent, 'rejection-report.json'),
    );
    const formRejections = report.records.filter(
      (record: any) => record.family === 'forms',
    );
    expect(formRejections).toContainEqual(
      expect.objectContaining({
        family: 'forms',
        source: 'pokeapi',
        id: 'butterfree-gmax',
        reason: 'FORM-GMAX',
      }),
    );
    expect(formRejections).toContainEqual(
      expect.objectContaining({
        family: 'forms',
        source: 'pokeapi',
        id: 'glimmora-mega',
        reason: 'FORM-MEGA-PRIMAL',
      }),
    );
    expect(formRejections).toContainEqual(
      expect.objectContaining({
        family: 'forms',
        source: 'showdown',
        id: 'butterfreegmax',
      }),
    );
    const design = readJson(path.join(productionContent, 'design/forms.json'));
    expect(design.outOfScope).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: 'butterfree-gmax', reason: 'FORM-GMAX' }),
        expect.objectContaining({
          id: 'glimmora-mega',
          reason: 'FORM-MEGA-PRIMAL',
        }),
      ]),
    );
    for (const entry of design.outOfScope) {
      expect(
        formRejections.some(
          (record: any) =>
            record.id === entry.id && record.source === 'pokeapi',
        ),
        entry.id,
      ).toBe(true);
    }

    const { outDir, manifest } = buildContent();
    const session = await openContent(
      manifest,
      new DirectoryChunkSource(path.join(outDir, 'chunks')),
    );
    await expect(session.getForm('butterfree-gmax')).rejects.toMatchObject({
      code: 'CONTENT-UNKNOWN-RECORD',
    });
    await expect(session.getForm('glimmora-mega')).rejects.toMatchObject({
      code: 'CONTENT-UNKNOWN-RECORD',
    });
    await expect(session.getForm('butterfree')).resolves.toMatchObject({
      key: 'butterfree',
    });
  });
});

describe('admitted alternate form loader lookups', () => {
  it('returns every form joined with its design rule and validated asset keys', async () => {
    const { outDir, manifest } = buildContent();
    const session = await openContent(
      manifest,
      new DirectoryChunkSource(path.join(outDir, 'chunks')),
    );

    const forms = await session.listForms();
    expect(forms).toHaveLength(1143);
    const kindCounts = { default: 0, regional: 0, persistent: 0, battle: 0 };
    for (const form of forms) {
      expect(form.design).toMatchObject({
        id: form.key,
        speciesId: form.speciesId,
      });
      kindCounts[form.design.kind] += 1;
      expect(form.assetKeys).toEqual({
        battle: `battle:${form.key}`,
        dex: `dex:${form.key}`,
        overworld: `overworld:${form.key}`,
      });
      for (const key of Object.values(form.assetKeys)) {
        expect(key).toMatch(/^(battle|dex|overworld):[a-z][a-z0-9-]*$/);
        expect(key).not.toContain('://');
      }
    }
    expect(kindCounts).toEqual(EXPECTED_FORM_KIND_COUNTS);
    expect(forms.filter((form) => form.design.variantFlag)).toHaveLength(99);

    await expect(session.getForm('bulbasaur')).resolves.toMatchObject({
      design: {
        kind: 'default',
        variantFlag: false,
        acquisition: { kind: 'wild' },
        switchRule: { kind: 'fixed' },
      },
    });
    await expect(session.getForm('rotom-heat')).resolves.toMatchObject({
      design: {
        kind: 'persistent',
        variantFlag: true,
        acquisition: { kind: 'form-change', itemIds: ['rotom-catalog'] },
        switchRule: { kind: 'item', itemIds: ['rotom-catalog'] },
      },
    });
    await expect(session.getForm('rotom')).resolves.toMatchObject({
      design: {
        kind: 'default',
        variantFlag: false,
        switchRule: { kind: 'item', itemIds: ['rotom-catalog'] },
      },
    });
    const zygarde = await session.getForm('zygarde');
    expect(zygarde.abilitySlots).toEqual(
      expect.arrayContaining([
        { slot: 1, abilityId: 'aura-break', hidden: false },
        { slot: 3, abilityId: 'power-construct', hidden: true },
      ]),
    );
    await expect(session.getForm('arcanine-hisui')).resolves.toMatchObject({
      design: {
        kind: 'regional',
        variantFlag: true,
        acquisition: { kind: 'evolution' },
        switchRule: { kind: 'fixed' },
      },
    });
    await expect(session.getForm('ursaluna-bloodmoon')).resolves.toMatchObject({
      design: {
        kind: 'persistent',
        variantFlag: true,
        acquisition: { kind: 'wild' },
        switchRule: { kind: 'fixed' },
      },
    });

    const alternatives: [string, string][] = forms
      .filter((form) => form.design.perSaveAlternative !== undefined)
      .map((form): [string, string] => [
        form.key,
        form.design.perSaveAlternative!.alternativeTo,
      ])
      .sort();
    expect(alternatives).toEqual([
      ['articuno-galar', 'articuno'],
      ['moltres-galar', 'moltres'],
      ['urshifu-rapid-strike', 'urshifu'],
      ['zapdos-galar', 'zapdos'],
    ]);
    for (const [key, baseKey] of alternatives) {
      const alt = formByKey(forms, key);
      const base = formByKey(forms, baseKey as string);
      expect(alt.design.variantFlag).toBe(true);
      expect(base.design.kind).toBe('default');
      expect(base.design.variantFlag).toBe(false);
      expect(base.design.perSaveAlternative).toBeUndefined();
    }

    await expect(session.getSpecies('darmanitan')).resolves.toMatchObject({
      formKeys: [
        'darmanitan',
        'darmanitan-galar',
        'darmanitan-zen',
        'darmanitan-galar-zen',
      ],
    });
    await expect(session.getSpecies('rotom')).resolves.toMatchObject({
      formKeys: ['rotom', 'rotom-heat', 'rotom-wash', 'rotom-frost', 'rotom-fan', 'rotom-mow'],
    });
    await expect(session.getSpecies('ogerpon')).resolves.toMatchObject({
      formKeys: [
        'ogerpon',
        'ogerpon-wellspring-mask',
        'ogerpon-hearthflame-mask',
        'ogerpon-cornerstone-mask',
      ],
    });
  });

  it('derives gender-keyed overrides on default forms without adding female form records', async () => {
    const { outDir, manifest } = buildContent();
    const session = await openContent(
      manifest,
      new DirectoryChunkSource(path.join(outDir, 'chunks')),
    );

    const forms = await session.listForms();
    const withGender = forms.filter((form) => form.genderOverrides !== undefined);
    expect(withGender.map((form) => form.key).sort()).toEqual([
      'basculegion',
      'indeedee',
      'meowstic',
      'oinkologne',
    ]);
    for (const form of withGender) {
      expect(form.key).toBe(form.speciesId);
      expect(form.design.kind).toBe('default');
      expect(form.design.variantFlag).toBe(false);
    }
    expect(forms.filter((form) => form.key.endsWith('-female'))).toEqual([]);
    for (const speciesId of ['meowstic', 'indeedee', 'oinkologne', 'basculegion']) {
      expect((await session.getSpecies(speciesId)).formKeys).toEqual([speciesId]);
    }

    expect(formByKey(forms, 'meowstic').genderOverrides).toEqual({
      female: {
        abilitySlots: [
          { slot: 1, abilityId: 'keen-eye', hidden: false },
          { slot: 2, abilityId: 'infiltrator', hidden: false },
          { slot: 3, abilityId: 'competitive', hidden: true },
        ],
        learnsetId: 'meowstic-female',
      },
    });
    expect(formByKey(forms, 'indeedee').genderOverrides).toEqual({
      female: {
        abilitySlots: [
          { slot: 1, abilityId: 'own-tempo', hidden: false },
          { slot: 2, abilityId: 'synchronize', hidden: false },
          { slot: 3, abilityId: 'psychic-surge', hidden: true },
        ],
        baseStats: { hp: 70, atk: 55, def: 65, spa: 95, spd: 105, spe: 85 },
        learnsetId: 'indeedee-female',
      },
    });
    expect(formByKey(forms, 'oinkologne').genderOverrides?.female?.baseStats).toEqual({
      hp: 115,
      atk: 90,
      def: 70,
      spa: 59,
      spd: 90,
      spe: 65,
    });
    expect(formByKey(forms, 'oinkologne').genderOverrides?.female?.abilitySlots?.[0]).toEqual({
      slot: 1,
      abilityId: 'aroma-veil',
      hidden: false,
    });
    expect(formByKey(forms, 'oinkologne').genderOverrides?.female?.learnsetId).toBe(
      'oinkologne-female',
    );
    expect(formByKey(forms, 'basculegion').genderOverrides).toEqual({
      female: {
        baseStats: { hp: 120, atk: 92, def: 65, spa: 100, spd: 75, spe: 78 },
      },
    });

    const design = readJson(path.join(productionContent, 'design/forms.json'));
    expect(
      design.records.filter((rule: any) => rule.kind !== 'default' && rule.speciesId === 'meowstic'),
    ).toEqual([]);
  });

  it('keeps Own Tempo Rockruff as an ability attribute, not a form', async () => {
    const { outDir, manifest } = buildContent();
    const session = await openContent(
      manifest,
      new DirectoryChunkSource(path.join(outDir, 'chunks')),
    );
    const forms = await session.listForms();
    expect(forms.filter((form) => form.speciesId === 'rockruff').map((form) => form.key)).toEqual([
      'rockruff',
    ]);
    expect(forms.some((form) => form.key.includes('own-tempo'))).toBe(false);
    await expect(session.getSpecies('rockruff')).resolves.toMatchObject({
      formKeys: ['rockruff'],
    });
    await expect(session.getForm('rockruff')).resolves.toMatchObject({
      abilitySlots: [
        { slot: 1, abilityId: 'keen-eye', hidden: false },
        { slot: 2, abilityId: 'vital-spirit', hidden: false },
        { slot: 3, abilityId: 'steadfast', hidden: true },
        { slot: 4, abilityId: 'own-tempo', hidden: true },
      ],
      design: { kind: 'default', variantFlag: false },
    });
  });

  it('exposes all 19 battle forms as derived states with resolving triggers', async () => {
    const { outDir, manifest } = buildContent();
    const session = await openContent(
      manifest,
      new DirectoryChunkSource(path.join(outDir, 'chunks')),
    );
    const forms = await session.listForms();
    const abilities = new Set((await session.listAbilities()).map((entry) => entry.id));
    const moves = new Set((await session.listMoves()).map((entry) => entry.id));
    const items = new Set((await session.listItems()).map((entry) => entry.id));

    const battleForms = forms.filter((form) => form.design.kind === 'battle');
    expect(battleForms.map((form) => form.key).sort()).toEqual(
      Object.keys(EXPECTED_BATTLE_TRIGGERS).sort(),
    );
    for (const form of battleForms) {
      const expected = EXPECTED_BATTLE_TRIGGERS[form.key]!;
      expect(form.design.variantFlag).toBe(false);
      expect(form.design.acquisition).toEqual({ kind: 'derived' });
      expect(form.design.switchRule).toEqual({ kind: 'none' });
      expect(form.design.perSaveAlternative).toBeUndefined();
      expect(form.design.battleForm).toEqual({
        baseFormKey: expected.baseFormKey,
        trigger: { kind: expected.kind, id: expected.id },
      });
      const base = formByKey(forms, expected.baseFormKey);
      expect(base.speciesId).toBe(form.speciesId);
      expect(base.design.kind).not.toBe('battle');
      const triggerSet =
        expected.kind === 'ability' ? abilities : expected.kind === 'move' ? moves : items;
      expect(triggerSet.has(expected.id)).toBe(true);
    }
    expect(forms.filter((form) => form.design.variantFlag).length).toBe(99);
    expect(forms.some((form) => form.key === 'megacharizardx')).toBe(false);
    expect(forms.some((form) => form.key === 'pikachu-gmax')).toBe(false);
  });
});

describe('admitted alternate form import', () => {
  it('admits forms from the design allowlist, maps special keys, and derives gender overrides', () => {
    const firstContent = importFormsContentDir();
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
      counts: { species: 4, forms: 6, rejections: 8 },
    });

    const formsGen05 = readJson(
      path.join(firstContent, 'canonical/forms/gen-05.json'),
    );
    expect(Object.keys(formsGen05.records).sort()).toEqual([
      'darmanitan',
      'darmanitan-galar',
      'darmanitan-zen',
    ]);
    expect(formsGen05.records['darmanitan-galar']).toMatchObject({
      key: 'darmanitan-galar',
      speciesId: 'darmanitan',
      label: 'Galarian Form',
      types: ['ice'],
      abilitySlots: [
        { slot: 1, abilityId: 'gorilla-tactics', hidden: false },
        { slot: 3, abilityId: 'zen-mode', hidden: true },
      ],
      assetKeys: {
        battle: 'battle:darmanitan-galar',
        dex: 'dex:darmanitan-galar',
        overworld: 'overworld:darmanitan-galar',
      },
    });
    expect(formsGen05.records['darmanitan-zen']).toMatchObject({
      key: 'darmanitan-zen',
      types: ['fire', 'psychic'],
      baseStats: { hp: 105, atk: 30, def: 105, spa: 140, spd: 105, spe: 55 },
    });
    expect(formsGen05.records['darmanitan']).not.toHaveProperty('design');

    const speciesGen05 = readJson(
      path.join(firstContent, 'canonical/species/gen-05.json'),
    );
    expect(speciesGen05.records.darmanitan.formKeys).toEqual([
      'darmanitan',
      'darmanitan-galar',
      'darmanitan-zen',
    ]);

    const formsCrosswalk = readJson(
      path.join(firstContent, 'crosswalk/forms.json'),
    );
    expect(formsCrosswalk.records['darmanitan-galar']).toEqual({
      pokeapi: { id: 10177, identifier: 'darmanitan-galar-standard' },
      showdown: { key: 'darmanitangalar', name: 'Darmanitan-Galar' },
    });
    expect(formsCrosswalk.records['darmanitan-zen']).toEqual({
      pokeapi: { id: 10017, identifier: 'darmanitan-zen' },
      showdown: { key: 'darmanitanzen', name: 'Darmanitan-Zen' },
    });

    const meowsticSpecies = readJson(
      path.join(firstContent, 'canonical/species/gen-06.json'),
    );
    expect(meowsticSpecies.records.meowstic.formKeys).toEqual(['meowstic']);
    const meowsticForm = readJson(
      path.join(firstContent, 'canonical/forms/gen-06.json'),
    ).records.meowstic;
    expect(meowsticForm.genderOverrides).toEqual({
      female: {
        abilitySlots: [
          { slot: 1, abilityId: 'keen-eye', hidden: false },
          { slot: 2, abilityId: 'infiltrator', hidden: false },
          { slot: 3, abilityId: 'competitive', hidden: true },
        ],
      },
    });
    expect(
      readJson(path.join(firstContent, 'crosswalk/forms.json')).records[
        'meowstic-female'
      ],
    ).toBeUndefined();
    expect(
      readJson(path.join(firstContent, 'crosswalk/forms.json')).records[
        'darmanitan-galar-zen'
      ],
    ).toBeUndefined();

    const secondContent = importFormsContentDir();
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

describe('admitted alternate form negatives', () => {
  it('fails on a duplicate form key across generation files', () => {
    const contentDir = copyProductionContent();
    const source = readJson(path.join(contentDir, 'canonical/forms/gen-04.json'));
    editJson(path.join(contentDir, 'canonical/forms/gen-01.json'), (value) => {
      value.records['rotom-heat'] = source.records['rotom-heat'];
    });
    const { status, report } = validateContent(contentDir);
    expect(status).toBe(1);
    expectIssue(report, 'CONTENT-DUPLICATE-RECORD');
  });

  it('fails on a duplicate design form rule', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'design/forms.json'), (value) => {
      const rule = value.records.find((entry: any) => entry.id === 'bulbasaur');
      value.records.push({ ...rule });
    });
    const { status, report } = validateContent(contentDir);
    expect(status).toBe(1);
    expectIssue(report, 'FORM-DESIGN-DUPLICATE');
  });

  it('fails on a duplicate asset key', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'canonical/forms/gen-05.json'), (value) => {
      value.records['darmanitan-galar'].assetKeys.dex = 'dex:darmanitan';
    });
    const { status, report } = validateContent(contentDir);
    expect(status).toBe(1);
    expectIssue(report, 'FORM-ASSET-KEY-DUPLICATE');
  });

  it('fails on a dangling asset key', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'canonical/forms/gen-05.json'), (value) => {
      value.records['darmanitan-galar'].assetKeys.battle = 'battle:missing-form';
    });
    const { status, report } = validateContent(contentDir);
    expect(status).toBe(1);
    expectIssue(report, 'FORM-ASSET-KEY-DANGLING');
  });

  it('fails when an asset key moves to the wrong form partition', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'canonical/forms/gen-05.json'), (value) => {
      value.records['darmanitan-galar'].assetKeys.battle = 'battle:darmanitan-zen';
    });
    const { status, report } = validateContent(contentDir);
    expect(status).toBe(1);
    expectIssue(report, 'FORM-ASSET-KEY-PARTITION');
  });

  it('fails when a design rule moves to the wrong form kind partition', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'design/forms.json'), (value) => {
      const rule = value.records.find((entry: any) => entry.id === 'darmanitan-galar');
      rule.kind = 'persistent';
    });
    const { status, report } = validateContent(contentDir);
    expect(status).toBe(1);
    expectIssue(report, 'FORM-COUNT-REGIONAL');
    expectIssue(report, 'FORM-COUNT-PERSISTENT');
  });

  it('fails when a form is both branches of a per-save alternative', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'design/forms.json'), (value) => {
      const base = value.records.find((entry: any) => entry.id === 'articuno');
      base.perSaveAlternative = { alternativeTo: 'articuno' };
    });
    const { status, report } = validateContent(contentDir);
    expect(status).toBe(1);
    expectIssue(report, 'FORM-ALTERNATIVE-BOTH-BRANCHES');
  });

  it('fails on a wrong variant flag', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'design/forms.json'), (value) => {
      const rule = value.records.find((entry: any) => entry.id === 'rotom-heat');
      rule.variantFlag = false;
    });
    const { status, report } = validateContent(contentDir);
    expect(status).toBe(1);
    expectIssue(report, 'FORM-VARIANT-FLAG');
    expectIssue(report, 'FORM-COUNT-VARIANT-FLAG');
  });

  it('fails on a dangling battle trigger reference', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'design/forms.json'), (value) => {
      const rule = value.records.find((entry: any) => entry.id === 'aegislash-blade');
      rule.battleForm.trigger.id = 'missing-ability';
    });
    const { status, report } = validateContent(contentDir);
    expect(status).toBe(1);
    expectIssue(report, 'FORM-BATTLE-TRIGGER-UNKNOWN');
  });

  it('fails on a dangling form-change item reference', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'design/forms.json'), (value) => {
      const rule = value.records.find((entry: any) => entry.id === 'rotom-heat');
      rule.switchRule.itemIds = ['missing-item'];
    });
    const { status, report } = validateContent(contentDir);
    expect(status).toBe(1);
    expectIssue(report, 'FORM-CHANGE-ITEM-UNKNOWN');
  });

  it('fails when a form is missing its design rule', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'design/forms.json'), (value) => {
      value.records = value.records.filter((entry: any) => entry.id !== 'rotom-heat');
    });
    const { status, report } = validateContent(contentDir);
    expect(status).toBe(1);
    expectIssue(report, 'FORM-DESIGN-MISSING');
  });

  it('fails when a design out-of-scope form has no rejection record', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'design/forms.json'), (value) => {
      value.outOfScope.push({
        id: 'missingno-mega',
        reason: 'FORM-MEGA-PRIMAL',
        detail: 'Test-only out-of-scope ruling.',
      });
    });
    const { status, report } = validateContent(contentDir);
    expect(status).toBe(1);
    expectIssue(report, 'REJECTION-MISSING', 'rejection-report.json.records');
  });

  it('fails when a rejected form is admitted to canonical data', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'rejection-report.json'), (value) => {
      value.records.push({
        family: 'forms',
        source: 'pokeapi',
        id: 'bulbasaur',
        reason: 'FORM-OUT-OF-SCOPE',
        detail: 'Test-only rejected form record for an admitted form.',
      });
      value.records.sort((left: any, right: any) => {
        for (const key of ['family', 'id', 'source', 'reason'] as const) {
          if (left[key] < right[key]) return -1;
          if (left[key] > right[key]) return 1;
        }
        return 0;
      });
      const byFamily: Record<string, number> = {};
      const bySource: Record<string, number> = {};
      const byReason: Record<string, number> = {};
      const count = (key: string, target: Record<string, number>) => {
        target[key] = (target[key] ?? 0) + 1;
      };
      for (const record of value.records) {
        count(record.family, byFamily);
        count(record.source, bySource);
        count(record.reason, byReason);
      }
      value.counts = {
        total: value.records.length,
        byFamily,
        bySource,
        byReason,
      };
    });
    const { status, report } = validateContent(contentDir);
    expect(status).toBe(1);
    expectIssue(
      report,
      'SCOPE-REJECTED-FORM-ADMITTED',
      'canonical/forms.records.bulbasaur',
    );
    expectIssue(report, 'REJECTION-CONFLICT', 'rejection-report.json.records');
  });
});
