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
  canEvolutionFillUniqueSlot,
  type ContentManifest,
  type EvolutionOutcome,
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
  const dir = mkdtempSync(path.join(parent, 'evolutions-'));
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

function validateContent(contentDir: string) {
  const result = runCli('validate', ['--content-dir', contentDir]);
  return { status: result.status, report: JSON.parse(result.stdout) };
}

function expectIssue(report: any, code: string, location?: string): void {
  expect(report.issues).toContainEqual(
    expect.objectContaining({ code, severity: 'error', ...(location ? { location } : {}) }),
  );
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

function readAllSpecies(): Record<string, any> {
  const species: Record<string, any> = {};
  for (let generation = 1; generation <= 9; generation += 1) {
    const file = path.join(
      productionContent,
      `canonical/species/gen-${String(generation).padStart(2, '0')}.json`,
    );
    if (existsSync(file)) Object.assign(species, readJson(file).records);
  }
  return species;
}

function designForms(): any[] {
  return readJson(path.join(productionContent, 'design/forms.json')).records;
}

function designEvolutions(): any[] {
  return readJson(path.join(productionContent, 'design/evolutions.json')).records;
}

function importEvolutionFixture(): string {
  const dir = makeTempDir();
  cpSync(
    path.join(productionContent, 'design/types.json'),
    path.join(dir, 'design/types.json'),
  );
  cpSync(
    path.join(speciesFixture, 'upstream.lock.json'),
    path.join(dir, 'upstream.lock.json'),
  );
  writeJson(path.join(dir, 'design/roster.json'), {
    schemaVersion: 1,
    family: 'roster',
    records: [{ id: 'bulbasaur' }, { id: 'ivysaur' }],
  });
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
        id: 'ivysaur',
        speciesId: 'ivysaur',
        kind: 'default',
        variantFlag: false,
        acquisition: { kind: 'evolution' },
        switchRule: { kind: 'fixed' },
      },
    ],
  });
  writeJson(path.join(dir, 'design/evolutions.json'), {
    schemaVersion: 1,
    family: 'evolutions',
    records: [
      {
        id: 'evo-ivysaur',
        sourceFormKey: 'bulbasaur',
        targetFormKey: 'ivysaur',
        method: 'level-up',
        conditions: [{ kind: 'level', level: 16 }],
        cancellable: true,
        designText: 'level up at level 16',
      },
    ],
  });
  return dir;
}

describe('evolution outcomes content', () => {
  it('validates the committed 522 offline evolution outcomes and canonical graph', () => {
    const result = runCli('validate', ['--content-dir', productionContent]);
    expect(result.status).toBe(0);
    const report = JSON.parse(result.stdout);
    expect(report).toMatchObject({
      ok: true,
      scope: 'production',
      issues: [],
      counts: { evolutionOutcomes: 522, evolutionGraphEdges: 522 },
    });

    const outcomes = designEvolutions();
    expect(outcomes).toHaveLength(522);
    expect(new Set(outcomes.map((outcome) => outcome.targetFormKey)).size).toBe(522);
    for (const outcome of outcomes) {
      expect(outcome.cancellable).toBe(true);
      expect(outcome.conditions.length > 0 || outcome.itemUse !== undefined).toBe(true);
      if (outcome.method === 'use-item') {
        expect(outcome.itemUse).toMatchObject({ consumed: true });
      }
      if (outcome.itemUse !== undefined) {
        expect(outcome.itemUse.consumed).toBe(true);
      }
    }
    expect(outcomes.filter((outcome) => outcome.method === 'use-item')).toHaveLength(107);
    expect(outcomes.filter((outcome) => outcome.itemUse !== undefined)).toHaveLength(108);

    const uniqueOutcomes = outcomes.filter((outcome) => outcome.uniqueSlotRule !== undefined);
    expect(uniqueOutcomes.map((outcome) => outcome.targetFormKey).sort()).toEqual([
      'cosmoem',
      'lunala',
      'melmetal',
      'silvally',
      'solgaleo',
      'urshifu',
      'urshifu-rapid-strike',
    ]);
    const species = readAllSpecies();
    const forms = designForms();
    const formSpecies = new Map(forms.map((rule) => [rule.id, rule.speciesId] as const));
    const uniqueSpecies = [
      ...new Set(
        uniqueOutcomes.map((outcome) => formSpecies.get(outcome.targetFormKey)!),
      ),
    ].sort();
    expect(uniqueSpecies).toEqual([
      'cosmoem',
      'lunala',
      'melmetal',
      'silvally',
      'solgaleo',
      'urshifu',
    ]);
    for (const speciesId of uniqueSpecies) {
      expect(species[speciesId].isLegendary || species[speciesId].isMythical).toBe(true);
    }
  });

  it('stores the accepted typed conditions for the special offline replacements', () => {
    const outcomes = new Map(
      designEvolutions().map((outcome) => [outcome.targetFormKey, outcome] as const),
    );
    expect(outcomes.get('shedinja')).toMatchObject({
      sourceFormKey: 'nincada',
      method: 'special',
      itemUse: { itemId: 'poke-ball', consumed: true },
      conditions: expect.arrayContaining([
        { kind: 'level', level: 20 },
        { kind: 'party', requirement: { kind: 'free-slot' } },
      ]),
    });
    expect(outcomes.get('gholdengo')).toMatchObject({
      itemUse: { itemId: 'gimmighoul-coin', consumed: true },
      conditions: expect.arrayContaining([
        { kind: 'coins', itemId: 'gimmighoul-coin', minimum: 999 },
      ]),
    });
    expect(outcomes.get('ursaluna')).toMatchObject({
      itemUse: { itemId: 'peat-block', consumed: true },
      conditions: expect.arrayContaining([
        { kind: 'time', phases: ['dusk', 'night'] },
        { kind: 'zone', zoneId: 'wayfarer' },
        { kind: 'weather', states: ['lunar'] },
      ]),
    });
    expect(outcomes.get('runerigus')!.conditions).toContainEqual({
      kind: 'damage-taken',
      minimum: 49,
      zoneId: 'wayfarer',
      site: 'written-stair',
    });
    expect(outcomes.get('sirfetchd')!.conditions).toContainEqual({
      kind: 'critical-hits',
      count: 3,
      inOneBattle: true,
    });
    expect(outcomes.get('sylveon')!.conditions).toContainEqual({
      kind: 'friendship',
      minimum: 160,
    });
    expect(outcomes.get('sylveon')!.conditions).toContainEqual({
      kind: 'known-move-type',
      typeId: 'fairy',
    });
    expect(outcomes.get('hydrapple')!.conditions).toContainEqual({
      kind: 'known-move',
      moveId: 'dragon-pulse',
    });
    expect(outcomes.get('lycanroc-dusk')!.conditions).toContainEqual({
      kind: 'ability',
      abilityId: 'own-tempo',
      present: true,
    });
    expect(outcomes.get('lycanroc-midnight')!.conditions).toContainEqual({
      kind: 'ability',
      abilityId: 'own-tempo',
      present: false,
    });
    expect(outcomes.get('lycanroc')!.conditions).toContainEqual({
      kind: 'ability',
      abilityId: 'own-tempo',
      present: false,
    });
    expect(outcomes.get('toxtricity')!.conditions).toContainEqual(
      expect.objectContaining({ kind: 'nature' }),
    );
    expect(outcomes.get('toxtricity-low-key')!.conditions).toContainEqual(
      expect.objectContaining({ kind: 'nature' }),
    );
    expect(outcomes.get('wormadam')!.choiceGroup).toEqual({
      id: 'burmy-level-20-cloak',
      options: ['wormadam', 'wormadam-sandy', 'wormadam-trash'],
    });
    expect(outcomes.get('solgaleo')!.choiceGroup).toEqual({
      id: 'cosmoem-level-53',
      options: ['solgaleo', 'lunala'],
    });
    expect(outcomes.get('raichu-alola')!.conditions).toContainEqual({
      kind: 'zone',
      zoneId: 'tideglass',
    });
    expect(outcomes.get('gourgeist-small')!.sourceFormKey).toBe('pumpkaboo-small');
    expect(outcomes.get('gourgeist')!.sourceFormKey).toBe('pumpkaboo');
    expect(outcomes.get('silvally')).toMatchObject({
      sourceFormKey: 'type-null',
      uniqueSlotRule: 'fills-if-free',
      conditions: [{ kind: 'friendship', minimum: 160 }],
    });
    expect(outcomes.get('cosmoem')!.conditions).toContainEqual({ kind: 'level', level: 43 });
    expect(outcomes.get('urshifu')!.itemUse).toEqual({
      itemId: 'scroll-of-darkness',
      consumed: true,
    });
    expect(outcomes.get('urshifu-rapid-strike')!.itemUse).toEqual({
      itemId: 'scroll-of-waters',
      consumed: true,
    });
    expect(outcomes.get('melmetal')!.itemUse).toEqual({
      itemId: 'meltan-candy',
      consumed: true,
    });
  });

  it('retains the generated PokeAPI graph and cross-checks every expected outcome', () => {
    const graph = readJson(path.join(productionContent, 'canonical/evolution-graph.json'));
    const facts = readJson(path.join(productionContent, 'canonical/evolutions.json'));
    expect(graph).toMatchObject({ schemaVersion: 1, family: 'evolution-graph' });
    expect(Object.keys(graph.records)).toHaveLength(522);
    expect(Object.keys(facts.records).length).toBeGreaterThan(522);
    expect(
      [...new Set(Object.values(facts.records).map((fact: any) => fact.targetFormKey))].sort(),
    ).toEqual(Object.keys(graph.records).sort());
    expect(graph.records.ivysaur).toEqual({
      id: 'ivysaur',
      sourceFormKey: 'bulbasaur',
      targetFormKey: 'ivysaur',
      canonicalTriggers: ['level-up'],
    });

    const species = readAllSpecies();
    const forms = designForms();
    const formRules = new Map(forms.map((rule) => [rule.id, rule] as const));
    const expectedTargets = new Set(
      forms
        .filter((rule) => rule.acquisition.kind === 'evolution')
        .map((rule) => rule.id),
    );
    for (const target of Object.keys(graph.records)) {
      const rule = formRules.get(target);
      const speciesRecord = species[rule.speciesId];
      if (
        rule.kind === 'default' &&
        (speciesRecord.isLegendary || speciesRecord.isMythical)
      ) {
        expectedTargets.add(target);
      }
    }
    expect(expectedTargets.size).toBe(522);
    expect(
      [...new Set(designEvolutions().map((outcome) => outcome.targetFormKey))].sort(),
    ).toEqual([...expectedTargets].sort());
  });

  it('proves the offline route split for every species and admitted persistent form', () => {
    const species = readAllSpecies();
    const forms = designForms();
    const formsByKey = new Map(forms.map((rule) => [rule.id, rule] as const));
    const wildForms = new Set(
      readJson(path.join(productionContent, 'design/encounters/wild-entries.json')).records.map(
        (entry: any) => entry.formKey,
      ),
    );
    const evolutionTargets = new Set(
      designEvolutions().map((outcome) => outcome.targetFormKey),
    );
    const questForms = forms.filter((rule) => rule.acquisition.kind === 'quest');
    const questOnly = questForms.filter((rule) => !evolutionTargets.has(rule.id));
    const formChange = forms.filter((rule) => rule.acquisition.kind === 'form-change');
    const battle = forms.filter((rule) => rule.kind === 'battle');

    expect(wildForms.size).toBe(487);
    expect(evolutionTargets.size).toBe(522);
    expect(questOnly).toHaveLength(91);
    expect(questOnly.filter((rule) => rule.kind === 'default')).toHaveLength(88);
    expect(questOnly.filter((rule) => rule.kind === 'regional')).toHaveLength(3);
    expect(
      questOnly
        .filter((rule) => rule.kind === 'regional')
        .every((rule) => rule.perSaveAlternative !== undefined),
    ).toBe(true);
    expect(questOnly.filter((rule) => rule.kind === 'default').every((rule) => {
      const speciesRecord = species[rule.speciesId];
      return speciesRecord.isLegendary || speciesRecord.isMythical;
    })).toBe(true);
    expect(formChange).toHaveLength(24);
    expect(battle).toHaveLength(19);

    expect(wildForms.size + evolutionTargets.size).toBe(1009);
    expect(
      wildForms.size +
        evolutionTargets.size +
        questOnly.length +
        formChange.length +
        battle.length,
    ).toBe(1143);

    const routed = new Set([
      ...wildForms,
      ...evolutionTargets,
      ...questForms.map((rule) => rule.id),
      ...formChange.map((rule) => rule.id),
    ]);
    for (const [speciesId, record] of Object.entries(species) as [string, any][]) {
      expect(routed.has(record.defaultFormKey), `species ${speciesId}`).toBe(true);
    }
    const persistent = forms.filter((rule) => rule.kind === 'persistent');
    expect(persistent).toHaveLength(41);
    for (const rule of persistent) {
      expect(routed.has(rule.id), `persistent ${rule.id}`).toBe(true);
      expect(formsByKey.get(rule.id)).toBe(rule);
    }
    for (const rule of forms.filter((entry) => entry.kind !== 'battle')) {
      expect(routed.has(rule.id), `form ${rule.id}`).toBe(true);
    }
  });
});

describe('evolution outcome loader lookups', () => {
  it('returns typed evolution outcomes and canonical graph edges by logical id', async () => {
    const { outDir, manifest } = buildContent();
    expect(manifest.families.map((family) => family.id)).toContain('evolutions');
    expect(manifest.families.map((family) => family.id)).toContain('evolution-graph');
    const session = await openContent(
      manifest,
      new DirectoryChunkSource(path.join(outDir, 'chunks')),
    );

    const outcomes = await session.listEvolutionOutcomes();
    expect(outcomes).toHaveLength(522);
    const shedinja = await session.getEvolutionOutcome('evo-shedinja');
    expect(shedinja).toMatchObject<Partial<EvolutionOutcome>>({
      id: 'evo-shedinja',
      sourceFormKey: 'nincada',
      targetFormKey: 'shedinja',
      method: 'special',
      cancellable: true,
      itemUse: { itemId: 'poke-ball', consumed: true },
    });
    expect(shedinja.conditions).toContainEqual({
      kind: 'party',
      requirement: { kind: 'free-slot' },
    });
    await expect(session.getEvolutionOutcome('evo-solgaleo')).resolves.toMatchObject({
      choiceGroup: {
        id: 'cosmoem-level-53',
        options: ['solgaleo', 'lunala'],
      },
      uniqueSlotRule: 'fills-if-free',
    });
    await expect(session.getEvolutionOutcome('missing-outcome')).rejects.toMatchObject({
      code: 'CONTENT-UNKNOWN-RECORD',
    });

    const graph = await session.listEvolutionGraphRecords();
    expect(graph).toHaveLength(522);
    await expect(session.getEvolutionGraphRecord('ivysaur')).resolves.toEqual({
      id: 'ivysaur',
      sourceFormKey: 'bulbasaur',
      targetFormKey: 'ivysaur',
      canonicalTriggers: ['level-up'],
    });
    await expect(session.getEvolutionGraphRecord('missing-graph')).rejects.toMatchObject({
      code: 'CONTENT-UNKNOWN-RECORD',
    });
  });

  it('builds the same evolution content deterministically', async () => {
    const first = buildContent();
    const second = buildContent();
    expect(second.manifest.contentVersion).toBe(first.manifest.contentVersion);
    expect(second.manifest.chunks).toEqual(first.manifest.chunks);
    expect(second.manifest.families).toEqual(first.manifest.families);
  });
});

describe('evolution outcome import', () => {
  it('generates the canonical evolution graph and facts from pinned PokeAPI tables', () => {
    const firstContent = importEvolutionFixture();
    const secondContent = importEvolutionFixture();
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
      counts: { species: 2, forms: 2, evolutionGraphEdges: 1 },
    });
    const graph = readJson(path.join(firstContent, 'canonical/evolution-graph.json'));
    expect(graph.records.ivysaur).toEqual({
      id: 'ivysaur',
      sourceFormKey: 'bulbasaur',
      targetFormKey: 'ivysaur',
      canonicalTriggers: ['level-up'],
    });
    const facts = readJson(path.join(firstContent, 'canonical/evolutions.json'));
    expect(facts.records['pe-1']).toMatchObject({
      id: 'pe-1',
      sourceFormKey: 'bulbasaur',
      targetFormKey: 'ivysaur',
      trigger: 'level-up',
    });
    expect(facts.records['pe-1'].raw).toMatchObject({
      evolved_species_id: '2',
      minimum_level: '16',
    });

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

describe('evolution outcome negatives', () => {
  it('fails on an external-only route', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'design/evolutions.json'), (value) => {
      const outcome = value.records.find((entry: any) => entry.id === 'evo-ivysaur');
      outcome.designText = 'level up by trade at level 16';
    });
    const { status, report } = validateContent(contentDir);
    expect(status).toBe(1);
    expectIssue(report, 'EVOLUTION-CONDITION-EXTERNAL');
  });

  it('fails on a duplicate target outcome', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'design/evolutions.json'), (value) => {
      const outcome = value.records.find((entry: any) => entry.id === 'evo-ivysaur');
      value.records.push({ ...outcome, id: 'evo-ivysaur-copy' });
    });
    const { status, report } = validateContent(contentDir);
    expect(status).toBe(1);
    expectIssue(report, 'EVOLUTION-DUPLICATE-TARGET');
  });

  it('fails on a cycle in the design evolution graph', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'design/evolutions.json'), (value) => {
      const outcome = value.records.find((entry: any) => entry.id === 'evo-ivysaur');
      outcome.sourceFormKey = 'venusaur';
    });
    const { status, report } = validateContent(contentDir);
    expect(status).toBe(1);
    expectIssue(report, 'EVOLUTION-CYCLE');
  });

  it('fails when an expected outcome is missing', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'design/evolutions.json'), (value) => {
      value.records = value.records.filter((entry: any) => entry.id !== 'evo-ivysaur');
    });
    const { status, report } = validateContent(contentDir);
    expect(status).toBe(1);
    expectIssue(report, 'EVOLUTION-OUTCOME-MISSING');
    expectIssue(report, 'EVOLUTION-ROUTE-MISSING');
  });

  it('fails on an unknown condition reference', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'design/evolutions.json'), (value) => {
      const outcome = value.records.find((entry: any) => entry.id === 'evo-hydrapple');
      outcome.conditions[0].moveId = 'missing-move';
    });
    const { status, report } = validateContent(contentDir);
    expect(status).toBe(1);
    expectIssue(report, 'EVOLUTION-MOVE-UNKNOWN');
  });

  it('fails on an unknown item reference', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'design/evolutions.json'), (value) => {
      const outcome = value.records.find((entry: any) => entry.id === 'evo-milotic');
      outcome.itemUse.itemId = 'missing-item';
    });
    const { status, report } = validateContent(contentDir);
    expect(status).toBe(1);
    expectIssue(report, 'EVOLUTION-ITEM-UNKNOWN');
  });

  it('fails when a unique-species evolution drops its unique-slot rule', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'design/evolutions.json'), (value) => {
      const outcome = value.records.find((entry: any) => entry.id === 'evo-silvally');
      delete outcome.uniqueSlotRule;
    });
    const { status, report } = validateContent(contentDir);
    expect(status).toBe(1);
    expectIssue(report, 'EVOLUTION-UNIQUE-SLOT-RULE');
  });

  it('refuses to fill a unique slot that is already acquired', () => {
    expect(canEvolutionFillUniqueSlot({ state: 'unacquired' })).toBe(true);
    expect(canEvolutionFillUniqueSlot({ state: 'acquired' })).toBe(false);
  });

  it('fails when a regional evolution loses its Troth zone', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'design/evolutions.json'), (value) => {
      const outcome = value.records.find((entry: any) => entry.id === 'evo-raichu-alola');
      outcome.conditions = outcome.conditions.filter(
        (condition: any) => condition.kind !== 'zone',
      );
    });
    const { status, report } = validateContent(contentDir);
    expect(status).toBe(1);
    expectIssue(report, 'EVOLUTION-REGIONAL-ZONE');
  });
});
