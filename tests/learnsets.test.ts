import {
  cpSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { DirectoryChunkSource } from '@pokeworld/adapters';
import { openContent } from '@pokeworld/application';
import {
  LEARNSET_FAMILY_ID,
  LEARNSET_METHOD_IDS,
  sha256Hex,
  type ContentManifest,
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
const movesFixture = path.join(
  repoRoot,
  'packages/content-pipeline/fixtures/upstream-moves',
);
const EXCLUDED_MOVES = [
  'aromatic-mist',
  'celebrate',
  'coaching',
  'dragon-cheer',
  'frustration',
  'hail',
  'happy-hour',
  'helping-hand',
  'hidden-power',
  'return',
  'tera-blast',
];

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

function canonicalRecords(
  contentDir: string,
  family: string,
): Record<string, any> {
  const directory = path.join(contentDir, 'canonical', family);
  const records: Record<string, any> = {};
  for (const name of readdirSync(directory).sort()) {
    if (!name.endsWith('.json')) continue;
    Object.assign(
      records,
      readJson<{ records: Record<string, any> }>(path.join(directory, name)).records,
    );
  }
  return records;
}

function learnsetFile(contentDir: string, generation: number): string {
  return path.join(
    contentDir,
    'canonical',
    'learnsets',
    `gen-${String(generation).padStart(2, '0')}.json`,
  );
}

describe('production learnset content', () => {
  it('validates every form reference and the accepted coverage and generation counts', () => {
    const result = runCli('validate', ['--content-dir', productionContent]);
    expect(result.status).toBe(0);
    const report = JSON.parse(result.stdout);
    expect(report).toMatchObject({
      ok: true,
      scope: 'production',
      issues: [],
      counts: { forms: 1143, learnsets: 1105 },
    });
  });

  it('keeps level-up moves when a later generation only carries virtual-console rows', () => {
    const learnsets = canonicalRecords(productionContent, 'learnsets');
    for (const [learnsetId, expectedLevels] of [
      ['pidgey', { tackle: 1, 'sand-attack': 5, gust: 9 }],
      ['rattata', { tackle: 1, 'tail-whip': 1, 'quick-attack': 4, 'focus-energy': 7 }],
    ] as const) {
      const learnset = learnsets[learnsetId];
      expect(learnset.generation).toBe(7);
      const methodsByMove = new Map<string, Record<string, unknown>>(
        learnset.entries.map((entry: any) => [entry.moveId, entry.methods]),
      );
      for (const [moveId, level] of Object.entries(expectedLevels)) {
        expect(methodsByMove.get(moveId)?.['level-up']).toBe(level);
      }
    }
  });

  it('preserves accepted virtual-console rows from the later virtual-console generation', () => {
    const learnsets = canonicalRecords(productionContent, 'learnsets');
    const pidgey = new Map<string, Record<string, unknown>>(
      learnsets.pidgey.entries.map((entry: any) => [entry.moveId, entry.methods]),
    );
    expect(pidgey.get('tackle')).toMatchObject({
      'level-up': 1,
      'virtual-console': true,
    });
    expect(pidgey.get('headbutt')).toEqual({ 'virtual-console': true });
  });

  it('resolves every starter in the full 312-species pool with a level <= 5 move', () => {
    const starters = readJson<{
      selection: { kind: string };
      records: { id: string }[];
    }>(
      path.join(productionContent, 'design/starters.json'),
    );
    expect(starters.selection).toEqual({ kind: 'all' });
    expect(starters.records).toHaveLength(312);
    const speciesIds = starters.records.map((record) => record.id);
    const species = canonicalRecords(productionContent, 'species');
    const forms = canonicalRecords(productionContent, 'forms');
    const learnsets = canonicalRecords(productionContent, 'learnsets');
    for (const speciesId of speciesIds) {
      const speciesRecord = species[speciesId];
      expect(speciesRecord, speciesId).toBeDefined();
      const form = forms[speciesRecord.defaultFormKey];
      expect(form, speciesId).toBeDefined();
      const learnset = learnsets[form.learnsetId];
      expect(learnset, speciesId).toBeDefined();
      const hasStartingMove = learnset.entries.some((entry: any) => {
        const level = entry.methods['level-up'];
        return typeof level === 'number' && level <= 5;
      });
      expect(hasStartingMove, speciesId).toBe(true);
    }
  });

  it('does not regress generation wins for substantive rows or event-only fallbacks', () => {
    const learnsets = canonicalRecords(productionContent, 'learnsets');
    expect(learnsets.bulbasaur.generation).toBe(9);
    expect(learnsets.wooloo.generation).toBe(8);
    expect(learnsets.meltan.generation).toBe(8);
    expect(
      learnsets.meltan.entries.some(
        (entry: any) => entry.methods['level-up'] !== undefined,
      ),
    ).toBe(true);
  });

  it('admits machine rows only for the accepted TM catalogue', () => {
    const learnsets = canonicalRecords(productionContent, 'learnsets');
    const items = readJson<{ records: Record<string, any> }>(
      path.join(productionContent, 'canonical/items.json'),
    ).records;
    const tmMoves = new Set(
      Object.values(items)
        .filter((item: any) => item.tm !== undefined)
        .map((item: any) => item.tm.moveId as string),
    );
    const machineMoves = new Set<string>();
    for (const learnset of Object.values(learnsets)) {
      for (const entry of learnset.entries) {
        if (entry.methods.machine !== undefined) machineMoves.add(entry.moveId);
      }
    }
    expect(machineMoves).toEqual(tmMoves);
    expect(machineMoves.has('quash')).toBe(false);
  });
});

describe('learnset loader', () => {
  it('resolves the current learnset by learnset ID and by form key', async () => {
    const { outDir, manifest } = buildContent();
    const session = await openContent(
      manifest,
      new DirectoryChunkSource(path.join(outDir, 'chunks')),
    );

    expect(manifest.families.map((family) => family.id)).toContain(LEARNSET_FAMILY_ID);
    const forms = await session.listForms();
    expect(forms).toHaveLength(1143);
    const learnsets = await session.listLearnsets();
    const learnsetIds = new Set(learnsets.map((learnset) => learnset.id));
    const generationCounts: Record<number, number> = {};
    for (const form of forms) {
      expect(form.learnsetId).toMatch(/^[a-z][a-z0-9-]*$/);
      const learnset = await session.getLearnset(form.learnsetId!);
      expect(learnset.id).toBe(form.learnsetId);
      expect(learnsetIds.has(learnset.id)).toBe(true);
      generationCounts[learnset.generation] =
        (generationCounts[learnset.generation] ?? 0) + 1;
      const byForm = await session.getFormLearnset(form.key);
      expect(byForm.id).toBe(learnset.id);
    }
    expect(generationCounts).toEqual({ 7: 55, 8: 269, 9: 819 });

    await expect(session.getLearnset('bulbasaur')).resolves.toMatchObject({
      id: 'bulbasaur',
      generation: 9,
    });
    await expect(session.getLearnset('missing')).rejects.toMatchObject({
      code: 'CONTENT-UNKNOWN-RECORD',
    });
    await expect(session.getForm('missing')).rejects.toMatchObject({
      code: 'CONTENT-UNKNOWN-RECORD',
    });
    await expect(session.getFormLearnset('missing')).rejects.toMatchObject({
      code: 'CONTENT-UNKNOWN-RECORD',
    });
    expect((await session.getForm('deoxys-attack')).learnsetId).toBe('deoxys');
    await expect(session.getLearnset('deoxys-attack')).rejects.toMatchObject({
      code: 'CONTENT-UNKNOWN-RECORD',
    });
  });

  it('derives 778 move coverage, 277 TMs, 766 reminder moves, and 12 machine-only moves', async () => {
    const { outDir, manifest } = buildContent();
    const session = await openContent(
      manifest,
      new DirectoryChunkSource(path.join(outDir, 'chunks')),
    );
    const union = new Map<string, Set<string>>();
    for (const learnset of await session.listLearnsets()) {
      for (const entry of learnset.entries) {
        const methods = union.get(entry.moveId) ?? new Set<string>();
        for (const [method, value] of Object.entries(entry.methods)) {
          expect(LEARNSET_METHOD_IDS).toContain(method);
          if (method === 'level-up') {
            expect(Number.isInteger(value)).toBe(true);
            expect(value as number).toBeGreaterThanOrEqual(1);
            expect(value as number).toBeLessThanOrEqual(100);
          } else {
            expect(value).toBe(true);
          }
          methods.add(method);
        }
        union.set(entry.moveId, methods);
      }
    }
    expect(union.size).toBe(778);
    expect([...union.values()].filter((methods) => methods.has('machine'))).toHaveLength(277);
    expect(
      [...union.values()].filter((methods) =>
        [...methods].some((method) => method !== 'machine'),
      ),
    ).toHaveLength(766);
    expect(
      [...union.values()].filter(
        (methods) => methods.size === 1 && methods.has('machine'),
      ),
    ).toHaveLength(12);
    for (const excluded of EXCLUDED_MOVES) {
      expect(union.has(excluded)).toBe(false);
    }
  });

  it('resolves the female learnset for Meowstic, Indeedee, and Oinkologne but not Basculegion', async () => {
    const { outDir, manifest } = buildContent();
    const session = await openContent(
      manifest,
      new DirectoryChunkSource(path.join(outDir, 'chunks')),
    );
    for (const [formKey, femaleId] of [
      ['meowstic', 'meowstic-female'],
      ['indeedee', 'indeedee-female'],
      ['oinkologne', 'oinkologne-female'],
    ] as const) {
      const form = await session.getForm(formKey);
      expect(form.genderOverrides?.female?.learnsetId).toBe(femaleId);
      const male = await session.getFormLearnset(formKey);
      const female = await session.getFormLearnset(formKey, 'female');
      expect(female.id).toBe(femaleId);
      expect(female.id).not.toBe(male.id);
      await expect(session.getLearnset(femaleId)).resolves.toEqual(female);
    }
    const basculegion = await session.getForm('basculegion');
    expect(basculegion.genderOverrides?.female?.learnsetId).toBeUndefined();
    const femaleBasculegion = await session.getFormLearnset('basculegion', 'female');
    expect(femaleBasculegion.id).toBe('basculegion');
  });
});

describe('learnset negatives', () => {
  it('fails on an illegal level-up level', () => {
    const contentDir = copyProductionContent();
    const filePath = learnsetFile(contentDir, 1);
    const index = readJson(filePath).records.bulbasaur.entries.findIndex(
      (entry: any) => entry.methods['level-up'] !== undefined,
    );
    editJson(filePath, (value) => {
      value.records.bulbasaur.entries[index].methods['level-up'] = 101;
    });
    const { status, report } = validateContent(contentDir);
    expect(status).toBe(1);
    expectIssue(
      report,
      'LEARNSET-LEVEL-RANGE',
      `canonical/learnsets/gen-01.json.records.bulbasaur.entries[${index}].methods.level-up`,
    );
  });

  it('fails on an unknown move reference', () => {
    const contentDir = copyProductionContent();
    const filePath = learnsetFile(contentDir, 1);
    const index = readJson(filePath).records.bulbasaur.entries.length;
    editJson(filePath, (value) => {
      value.records.bulbasaur.entries.push({
        moveId: 'not-a-move',
        methods: { machine: true },
      });
    });
    const { status, report } = validateContent(contentDir);
    expect(status).toBe(1);
    expectIssue(
      report,
      'LEARNSET-MOVE-UNKNOWN',
      `canonical/learnsets/gen-01.json.records.bulbasaur.entries[${index}].moveId`,
    );
  });

  it('fails on an unknown learnset method', () => {
    const contentDir = copyProductionContent();
    editJson(learnsetFile(contentDir, 1), (value) => {
      value.records.bulbasaur.entries[0].methods['bogus-method'] = true;
    });
    const { status, report } = validateContent(contentDir);
    expect(status).toBe(1);
    expectIssue(
      report,
      'LEARNSET-METHOD-UNKNOWN',
      'canonical/learnsets/gen-01.json.records.bulbasaur.entries[0].methods.bogus-method',
    );
  });

  it('fails when an event row is present', () => {
    const contentDir = copyProductionContent();
    editJson(learnsetFile(contentDir, 1), (value) => {
      value.records.bulbasaur.entries[0].methods.S = true;
    });
    const { status, report } = validateContent(contentDir);
    expect(status).toBe(1);
    expectIssue(
      report,
      'LEARNSET-EVENT-ROW',
      'canonical/learnsets/gen-01.json.records.bulbasaur.entries[0].methods.S',
    );
  });

  it('fails when the coverage counts drift from the design move table', () => {
    const contentDir = copyProductionContent();
    editJson(learnsetFile(contentDir, 2), (value) => {
      value.records.lugia.entries = value.records.lugia.entries.filter(
        (entry: any) => entry.moveId !== 'aeroblast',
      );
    });
    const { status, report } = validateContent(contentDir);
    expect(status).toBe(1);
    expect(report.issues).toContainEqual(
      expect.objectContaining({
        code: 'LEARNSET-COVERAGE-MOVES',
        location: 'canonical/learnsets.records',
        expected: 778,
        actual: 777,
      }),
    );
    expectIssue(report, 'LEARNSET-MOVE-UNCOVERED', 'canonical/learnsets.records.aeroblast');
  });

  it('fails when an excluded move is present in a learnset', () => {
    const contentDir = copyProductionContent();
    editJson(learnsetFile(contentDir, 1), (value) => {
      value.records.bulbasaur.entries.push({
        moveId: 'hidden-power',
        methods: { machine: true },
      });
    });
    const { status, report } = validateContent(contentDir);
    expect(status).toBe(1);
    expectIssue(report, 'LEARNSET-EXCLUDED-MOVE');
  });

  it('fails when a form has no learnset reference', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'canonical/forms/gen-01.json'), (value) => {
      delete value.records.bulbasaur.learnsetId;
    });
    const { status, report } = validateContent(contentDir);
    expect(status).toBe(1);
    expectIssue(
      report,
      'LEARNSET-FORM-MISSING',
      'canonical/forms/gen-01.json.records.bulbasaur.learnsetId',
    );
  });

  it('fails when a form reference is duplicated across canonical form files', () => {
    const contentDir = copyProductionContent();
    const source = readJson(path.join(contentDir, 'canonical/forms/gen-04.json'));
    editJson(path.join(contentDir, 'canonical/forms/gen-01.json'), (value) => {
      value.records['rotom-heat'] = source.records['rotom-heat'];
    });
    const { status, report } = validateContent(contentDir);
    expect(status).toBe(1);
    expectIssue(report, 'LEARNSET-FORM-DUPLICATE');
  });

  it('fails when a form references an unknown learnset', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'canonical/forms/gen-01.json'), (value) => {
      value.records.bulbasaur.learnsetId = 'missing-learnset';
    });
    const { status, report } = validateContent(contentDir);
    expect(status).toBe(1);
    expectIssue(
      report,
      'LEARNSET-REFERENCE-UNKNOWN',
      'canonical/forms/gen-01.json.records.bulbasaur.learnsetId',
    );
  });

  it('fails when a learnset repeats the same move entry', () => {
    const contentDir = copyProductionContent();
    editJson(learnsetFile(contentDir, 1), (value) => {
      value.records.bulbasaur.entries.push({
        ...value.records.bulbasaur.entries[0],
      });
    });
    const { status, report } = validateContent(contentDir);
    expect(status).toBe(1);
    expectIssue(report, 'LEARNSET-DUPLICATE-MOVE');
  });
});

describe('learnset import', () => {
  it('imports resolved learnsets from the pinned Showdown and PokeAPI snapshot', () => {
    const root = makeTempDir();
    const contentDir = path.join(root, 'content');
    const cacheDir = path.join(root, 'cache');
    mkdirSync(contentDir, { recursive: true });
    mkdirSync(cacheDir, { recursive: true });
    cpSync(path.join(speciesFixture, 'cache'), cacheDir, { recursive: true });
    cpSync(path.join(movesFixture, 'cache'), cacheDir, { recursive: true });
    const learnsetsText = `export const Learnsets: import('../sim/dex-species').LearnsetDataTable = {
	bulbasaur: { learnset: { tackle: ["9L1"], growl: ["9L0", "9L1"], protect: ["9M", "9S1"], hiddenpower: ["9L1"], celebrate: ["9S1"] } },
	darmanitan: { learnset: { tackle: ["8V", "7L1"], protect: ["8V", "7M"], quash: ["7M"] } },
	koraidon: { learnset: { tackle: ["9L1"], protect: ["9M"] } },
	meowstic: { learnset: { tackle: ["9L1"], protect: ["9M"] } },
	meowsticf: { learnset: { tackle: ["9L1"], psychic: ["9M"] } },
};
`;
    writeFileSync(
      path.join(cacheDir, 'showdown/data/learnsets.ts'),
      learnsetsText,
      'utf8',
    );
    writeJson(path.join(contentDir, 'design/roster.json'), {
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
      path.join(contentDir, 'design/types.json'),
    );
    cpSync(
      path.join(productionContent, 'design/moves.json'),
      path.join(contentDir, 'design/moves.json'),
    );
    writeJson(path.join(contentDir, 'design/forms.json'), {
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

    const speciesLock = readJson(path.join(speciesFixture, 'upstream.lock.json'));
    const movesLock = readJson(path.join(movesFixture, 'upstream.lock.json'));
    const mergedSources = new Map<string, any>();
    for (const lock of [speciesLock, movesLock]) {
      for (const source of lock.sources) {
        const merged = mergedSources.get(source.id) ?? { ...source, files: {} };
        Object.assign(merged.files, source.files);
        mergedSources.set(source.id, merged);
      }
    }
    const showdownSource = mergedSources.get('showdown');
    showdownSource.files['data/learnsets.ts'] = `sha256-${sha256Hex(learnsetsText)}`;
    writeJson(path.join(contentDir, 'upstream.lock.json'), {
      schemaVersion: 1,
      snapshotDate: '2026-12-18',
      sources: ['pokeapi', 'showdown'].map((id) => mergedSources.get(id)),
    });

    const result = runCli('import', [
      '--content-dir',
      contentDir,
      '--cache-dir',
      cacheDir,
    ]);
    expect(result.status).toBe(0);
    expect(result.stderr).not.toContain('Error');
    expect(JSON.parse(result.stdout)).toMatchObject({
      ok: true,
      counts: { species: 4, forms: 5, learnsets: 5 },
    });

    const bulbasaur = readJson(path.join(contentDir, 'canonical/learnsets/gen-01.json'))
      .records.bulbasaur;
    expect(bulbasaur.generation).toBe(9);
    expect(bulbasaur.entries).toEqual([
      { moveId: 'growl', methods: { 'level-up': 1 } },
      { moveId: 'protect', methods: { machine: true } },
      { moveId: 'tackle', methods: { 'level-up': 1 } },
    ]);
    const allLearnsetText = readdirSync(path.join(contentDir, 'canonical/learnsets'))
      .map((name) =>
        readFileSync(path.join(contentDir, 'canonical/learnsets', name), 'utf8'),
      )
      .join('\n');
    expect(allLearnsetText).not.toContain('hidden-power');
    expect(allLearnsetText).not.toContain('celebrate');

    const formsGen05 = readJson(path.join(contentDir, 'canonical/forms/gen-05.json'));
    expect(formsGen05.records.darmanitan.learnsetId).toBe('darmanitan');
    expect(formsGen05.records['darmanitan-zen'].learnsetId).toBe('darmanitan');
    const learnsetsGen05 = readJson(
      path.join(contentDir, 'canonical/learnsets/gen-05.json'),
    );
    expect(Object.keys(learnsetsGen05.records).sort()).toEqual(['darmanitan']);
    expect(learnsetsGen05.records.darmanitan.generation).toBe(7);
    expect(learnsetsGen05.records.darmanitan.entries).toEqual([
      {
        moveId: 'protect',
        methods: { machine: true, 'virtual-console': true },
      },
      {
        moveId: 'tackle',
        methods: { 'level-up': 1, 'virtual-console': true },
      },
    ]);
    expect(allLearnsetText).not.toContain('quash');
    const formsGen06 = readJson(path.join(contentDir, 'canonical/forms/gen-06.json'));
    expect(formsGen06.records.meowstic.genderOverrides.female.learnsetId).toBe(
      'meowstic-female',
    );
    const learnsetsGen06 = readJson(
      path.join(contentDir, 'canonical/learnsets/gen-06.json'),
    );
    expect(Object.keys(learnsetsGen06.records).sort()).toEqual([
      'meowstic',
      'meowstic-female',
    ]);
    expect(learnsetsGen06.records['meowstic-female'].entries).not.toEqual(
      learnsetsGen06.records.meowstic.entries,
    );
    const crosswalk = readJson(path.join(contentDir, 'crosswalk/learnsets.json'));
    expect(crosswalk.records['meowstic-female']).toEqual({ showdown: 'meowsticf' });
    expect(crosswalk.records['darmanitan-zen']).toBeUndefined();

    // Re-import into a fresh content dir from the same pinned cache.
    const fresh = makeTempDir();
    const freshContent = path.join(fresh, 'content');
    cpSync(contentDir, freshContent, { recursive: true });
    for (const relativePath of [
      'canonical/species',
      'canonical/forms',
      'canonical/learnsets',
      'canonical/moves.json',
      'crosswalk',
    ]) {
      rmSync(path.join(freshContent, relativePath), { recursive: true, force: true });
    }
    const repeated = runCli('import', [
      '--content-dir',
      freshContent,
      '--cache-dir',
      cacheDir,
    ]);
    expect(repeated.status).toBe(0);
    expect(snapshotTree(freshContent)).toEqual(snapshotTree(contentDir));
  });
});
