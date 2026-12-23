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
  loadQuestContent,
  validateQuestManifestPlacement,
} from '@pokeworld/content-pipeline';
import {
  PRODUCTION_QUEST_HANDLER_REGISTRY,
  questSchema,
  type ContentManifest,
} from '@pokeworld/core';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cliPath = path.join(repoRoot, 'packages/content-pipeline/src/cli.ts');
const productionContent = path.join(repoRoot, 'content/pokemon');
const questCorpus = path.join(repoRoot, 'packages/content-pipeline/fixtures/quests/corpus');
const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

function makeTempDir(): string {
  const parent = path.join(repoRoot, '.generated', 'tests');
  mkdirSync(parent, { recursive: true });
  const dir = mkdtempSync(path.join(parent, 'quests-'));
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

function copyQuestCorpus(): string {
  const dir = makeTempDir();
  cpSync(questCorpus, dir, { recursive: true });
  return dir;
}

function editJson(filePath: string, edit: (value: any) => void): void {
  const value = readJson(filePath);
  edit(value);
  writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function validateCorpus(dir: string) {
  return runCli('validate', [
    '--content-dir',
    productionContent,
    '--quests-dir',
    dir,
  ]);
}

function expectIssue(report: any, code: string, location: string): void {
  expect(report.ok).toBe(false);
  expect(report.issues).toContainEqual(
    expect.objectContaining({ code, severity: 'error', location }),
  );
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

describe('quest content family registration', () => {
  it('validates M0 production with no quest corpus and adds no quest boot chunk', () => {
    const validated = runCli('validate', ['--content-dir', productionContent]);
    expect(validated.status).toBe(0);
    const report = JSON.parse(validated.stdout);
    expect(report).toMatchObject({ ok: true, scope: 'production', issues: [] });
    expect(report.counts).toMatchObject({
      quests: 0,
      cast: 0,
      flags: 0,
      dialogue: 0,
      discoveries: 0,
      interactions: 0,
    });

    const outDir = makeTempDir();
    const built = runCli('build-content', [
      '--content-dir',
      productionContent,
      '--out',
      outDir,
    ]);
    expect(built.status).toBe(0);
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
  });

  it('validates the small quest fixture corpus against the merged content', () => {
    const result = runCli('validate', [
      '--content-dir',
      productionContent,
      '--quests-dir',
      questCorpus,
    ]);
    const report = JSON.parse(result.stdout);
    expect(report.issues).toEqual([]);
    expect(result.status).toBe(0);
    expect(report).toMatchObject({
      ok: true,
      scope: 'production',
      counts: {
        quests: 4,
        cast: 4,
        flags: 17,
        dialogue: 2,
        discoveries: 1,
        interactions: 9,
      },
    });
  });

  it('indexes every quest record into lazy chunks, keeps boot quest-free, and loads by ID', async () => {
    const outDir = makeTempDir();
    const built = runCli('build-content', [
      '--content-dir',
      productionContent,
      '--quests-dir',
      questCorpus,
      '--out',
      outDir,
    ]);
    expect(built.status).toBe(0);
    const report = JSON.parse(built.stdout);
    expect(report.ok).toBe(true);

    const manifest = readJson<ContentManifest>(path.join(outDir, 'manifest.json'));
    expect(manifest.contentVersion).toBe(report.contentVersion);
    expect(manifest.families.map((family) => family.id)).toEqual([
      'abilities',
      'battle-rules',
      'cast',
      'dialogue',
      'discoveries',
      'evolution-graph',
      'evolutions',
      'flags',
      'form-index',
      'forms',
      'glasshouse-exhibits',
      'habitats',
      'interactions',
      'item-economy',
      'items',
      'learnsets',
      'limits',
      'moves',
      'natures',
      'quests',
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
    const questFamilies = ['cast', 'dialogue', 'discoveries', 'flags', 'interactions', 'quests'];
    for (const familyId of questFamilies) {
      const family = manifest.families.find((candidate) => candidate.id === familyId);
      expect(family).toBeDefined();
      const chunkId = `${familyId}-lazy`;
      expect(family!.records).toMatchObject(
        Object.fromEntries(Object.keys(family!.records).map((id) => [id, chunkId])),
      );
      expect(manifest.chunks.map((chunk) => chunk.id)).toContain(chunkId);
      expect(manifest.bootChunks).not.toContain(chunkId);
    }
    const questFamily = manifest.families.find((family) => family.id === 'quests')!;
    expect(Object.keys(questFamily.records)).toEqual([
      'legendary.articuno',
      'main.fixture-bargain',
      'side.fixture-lost-lamp',
      'side.fixture-site-trial',
    ]);
    expect(manifest.bootChunks).toEqual([
      'abilities-boot',
      'battle-rules-boot',
      'encounters-glimmerwood',
      'encounters-hearthplain',
      'encounters-mirewood',
      'evolution-graph-boot',
      'evolutions-boot',
      'form-index-boot',
      'forms-belt',
      'habitats-boot',
      'item-economy-boot',
      'items-boot',
      'learnsets-belt',
      'limits-boot',
      'moves-boot',
      'natures-boot',
      'species-belt',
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

    const source = new DirectoryChunkSource(path.join(outDir, 'chunks'));
    const session = await openContent(manifest, source);
    await expect(
      session.getRecord('quests', 'side.fixture-lost-lamp', questSchema),
    ).resolves.toMatchObject({ id: 'side.fixture-lost-lamp', kind: 'side' });
    await expect(
      session.getRecord('quests', 'missing.quest', questSchema),
    ).rejects.toMatchObject({ code: 'CONTENT-UNKNOWN-RECORD' });
  });

  it('builds quest content deterministically', () => {
    const firstOut = makeTempDir();
    const secondOut = makeTempDir();
    const args = [
      '--content-dir',
      productionContent,
      '--quests-dir',
      questCorpus,
    ];
    const first = runCli('build-content', [...args, '--out', firstOut]);
    const second = runCli('build-content', [...args, '--out', secondOut]);
    expect(first.status).toBe(0);
    expect(second.status).toBe(0);
    expect(JSON.parse(second.stdout).contentVersion).toBe(
      JSON.parse(first.stdout).contentVersion,
    );
    expect(snapshotTree(secondOut)).toEqual(snapshotTree(firstOut));
  });
});

describe('quest blocking codes', () => {
  it('emits QST-SCHEMA for a record that fails its schema, with a content location', () => {
    const dir = copyQuestCorpus();
    editJson(path.join(dir, 'quests/side.fixture-lost-lamp.json'), (value) => {
      delete value.title;
    });
    const result = validateCorpus(dir);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-SCHEMA',
      'quests/side.fixture-lost-lamp.json.title',
    );
  });

  it('emits QST-ID for an unresolved typed reference', () => {
    const dir = copyQuestCorpus();
    editJson(path.join(dir, 'quests/side.fixture-lost-lamp.json'), (value) => {
      value.leads[0].source.interactionId = 'fixture-missing-lead';
    });
    const result = validateCorpus(dir);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-ID',
      'quests/side.fixture-lost-lamp.json.leads[0].source.interactionId',
    );
  });

  it('emits QST-BEAT for a side beat with more than one objective', () => {
    const dir = copyQuestCorpus();
    editJson(path.join(dir, 'quests/side.fixture-lost-lamp.json'), (value) => {
      value.beats[0].objectives.push({
        id: 'extra-objective',
        text: 'Extra objective.',
        doneWhen: { flag: 'world.fixture.note-read' },
      });
    });
    const result = validateCorpus(dir);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-BEAT',
      'quests/side.fixture-lost-lamp.json.beats[0].objectives',
    );
  });

  it('emits QST-SIGNATURE when a Legendary/Mythical quest lacks a signature beat', () => {
    const dir = copyQuestCorpus();
    editJson(path.join(dir, 'quests/legendary.articuno.json'), (value) => {
      delete value.beats[1].signatureId;
    });
    const result = validateCorpus(dir);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-SIGNATURE',
      'quests/legendary.articuno.json.beats',
    );
  });

  it('emits QST-LEAD when a Legendary/Mythical quest lacks an environmental lead', () => {
    const dir = copyQuestCorpus();
    editJson(path.join(dir, 'quests/legendary.articuno.json'), (value) => {
      value.leads = value.leads.filter((lead: any) => lead.kind === 'social');
    });
    const result = validateCorpus(dir);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-LEAD',
      'quests/legendary.articuno.json.leads',
    );
  });

  it('emits QST-UNIQUE when the quest species and unique encounter disagree', () => {
    const dir = copyQuestCorpus();
    editJson(path.join(dir, 'quests/legendary.articuno.json'), (value) => {
      value.uniqueEncounter.speciesId = 'fixture-other-species';
    });
    const result = validateCorpus(dir);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-UNIQUE',
      'quests/legendary.articuno.json.uniqueEncounter.speciesId',
    );
  });

  it('emits QST-SIDE when a non-Site-trial side quest declares a mini-boss', () => {
    const dir = copyQuestCorpus();
    editJson(path.join(dir, 'quests/side.fixture-site-trial.json'), (value) => {
      value.shape = 'request';
    });
    const result = validateCorpus(dir);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-SIDE',
      'quests/side.fixture-site-trial.json.miniBoss',
    );
  });

  it('emits QST-MAIN when the main quest does not close with Renewed Bargain', () => {
    const dir = copyQuestCorpus();
    editJson(path.join(dir, 'quests/main.fixture-bargain.json'), (value) => {
      value.beats[5].effects = [];
    });
    const result = validateCorpus(dir);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-MAIN',
      'quests/main.fixture-bargain.json.beats[5].effects',
    );
  });

  it('emits QST-DIALOGUE for two unconditional dialogue variants', () => {
    const dir = copyQuestCorpus();
    editJson(path.join(dir, 'dialogue/fixture-giver-script.json'), (value) => {
      delete value.variants[0].condition;
    });
    const result = validateCorpus(dir);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-DIALOGUE',
      'dialogue/fixture-giver-script.json.variants',
    );
  });

  it('emits QST-JOURNAL when a main chapter beat lacks its journal lead', () => {
    const dir = copyQuestCorpus();
    editJson(path.join(dir, 'quests/main.fixture-bargain.json'), (value) => {
      delete value.beats[0].journalLead;
    });
    const result = validateCorpus(dir);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-JOURNAL',
      'quests/main.fixture-bargain.json.beats[0].journalLead',
    );
  });

  it('emits QST-FLAG for a condition reading an undeclared flag', () => {
    const dir = copyQuestCorpus();
    editJson(path.join(dir, 'quests/side.fixture-lost-lamp.json'), (value) => {
      value.beats[0].objectives[0].doneWhen = { flag: 'world.fixture.undeclared' };
    });
    const result = validateCorpus(dir);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-FLAG',
      'quests/side.fixture-lost-lamp.json.beats[0].objectives[0].doneWhen.flag',
    );
  });

  it('emits QST-EFFECT when a quest beat uses discoverQuest', () => {
    const dir = copyQuestCorpus();
    editJson(path.join(dir, 'quests/side.fixture-lost-lamp.json'), (value) => {
      value.beats[0].effects.push({ discoverQuest: 'side.fixture-lost-lamp' });
    });
    const result = validateCorpus(dir);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-EFFECT',
      'quests/side.fixture-lost-lamp.json.beats[0].effects[1]',
    );
  });

  it('emits QST-HANDLER when a handler id has no code-owned registration', () => {
    const dir = copyQuestCorpus();
    editJson(path.join(dir, 'quests/side.fixture-lost-lamp.json'), (value) => {
      value.beats[0].handlerId = 'fixture.missing-handler';
    });
    const result = validateCorpus(dir);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-HANDLER',
      'quests/side.fixture-lost-lamp.json.beats[0].handlerId',
    );
  });

  it('emits QST-GATE when quest progression reads another quest state', () => {
    const dir = copyQuestCorpus();
    editJson(path.join(dir, 'quests/side.fixture-lost-lamp.json'), (value) => {
      value.beats[0].objectives[0].doneWhen = {
        all: [
          { flag: 'world.fixture.note-read' },
          { questStatus: 'side.fixture-site-trial' },
        ],
      };
    });
    const result = validateCorpus(dir);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-GATE',
      'quests/side.fixture-lost-lamp.json.beats[0].objectives[0].doneWhen.all[1].questStatus',
    );
  });

  it('emits QST-REACH for an objective that can only complete from a later beat', () => {
    const dir = copyQuestCorpus();
    editJson(path.join(dir, 'quests/side.fixture-lost-lamp.json'), (value) => {
      value.beats[0].objectives[0].doneWhen = {
        flag: 'side.fixture-lost-lamp.lamp-returned',
      };
    });
    const result = validateCorpus(dir);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-REACH',
      'quests/side.fixture-lost-lamp.json.beats[0]',
    );
  });

  it('emits QST-MANIFEST for an orphan dialogue script', () => {
    const dir = copyQuestCorpus();
    writeFileSync(
      path.join(dir, 'dialogue/orphan-script.json'),
      `${JSON.stringify(
        {
          id: 'orphan-script',
          variants: [
            {
              statements: [
                { kind: 'line', speakerId: 'fixture-giver', text: 'Orphan line.' },
              ],
            },
          ],
        },
        null,
        2,
      )}\n`,
      'utf8',
    );
    const result = validateCorpus(dir);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-MANIFEST',
      'dialogue/orphan-script.json',
    );
  });
});

describe('quest handler registration and corpus-scale scaffolding', () => {
  it('keeps the production handler registry empty and resolves test-only handlers', () => {
    expect(PRODUCTION_QUEST_HANDLER_REGISTRY).toEqual([]);

    const dir = copyQuestCorpus();
    editJson(path.join(dir, 'quests/side.fixture-lost-lamp.json'), (value) => {
      value.beats[0].handlerId = 'fixture.lost-lamp-beat';
    });
    const registry = [
      {
        id: 'fixture.lost-lamp-beat',
        scope: 'side.fixture-lost-lamp',
        milestone: 'M1' as const,
        allowedFlagWrites: [] as string[],
        allowedEffectKinds: ['setFlag' as const],
      },
    ];
    expect(loadQuestContent(dir, { handlerRegistry: registry }).issues).toEqual([]);

    const wrongScope = loadQuestContent(dir, {
      handlerRegistry: [{ ...registry[0]!, scope: 'side.fixture-site-trial' }],
    });
    expect(wrongScope.issues).toContainEqual(
      expect.objectContaining({
        code: 'QST-HANDLER',
        location: 'quests/side.fixture-lost-lamp.json.beats[0].handlerId',
      }),
    );

    const wrongWrite = loadQuestContent(dir, {
      handlerRegistry: [
        {
          ...registry[0]!,
          allowedFlagWrites: ['world.fixture.note-read'],
        },
      ],
    });
    expect(wrongWrite.issues).toContainEqual(
      expect.objectContaining({
        code: 'QST-HANDLER',
        location: 'handlers.fixture.lost-lamp-beat.allowedFlagWrites[0]',
      }),
    );
  });

  it('resolves external typed references against the merged content catalog', () => {
    const dir = copyQuestCorpus();
    editJson(path.join(dir, 'quests/side.fixture-lost-lamp.json'), (value) => {
      value.zoneId = 'missing-zone';
      value.rewards.push({ grantItem: { itemId: 'missing-item' } });
    });
    const { issues } = loadQuestContent(dir, {
      references: {
        zones: new Set(['hearthplain', 'glimmerwood', 'frostveil']),
        items: new Set(['fixture-seed']),
      },
    });
    expect(issues).toContainEqual(
      expect.objectContaining({
        code: 'QST-ID',
        location: 'quests/side.fixture-lost-lamp.json.zoneId',
      }),
    );
    expect(issues).toContainEqual(
      expect.objectContaining({
        code: 'QST-ID',
        location:
          'quests/side.fixture-lost-lamp.json.rewards[2].grantItem.itemId',
      }),
    );
  });

  it('exercises corpus-scale expectations locally without blocking the empty M0 production family', () => {
    const dir = copyQuestCorpus();
    const { issues } = loadQuestContent(dir, {
      expectations: {
        sideQuestCount: { min: 3, max: 3 },
        legendaryMythicalSpecies: ['articuno', 'fixture-missing'],
      },
    });
    expect(issues).toContainEqual(
      expect.objectContaining({ code: 'QST-SIDE', location: 'quests' }),
    );
    expect(issues).toContainEqual(
      expect.objectContaining({ code: 'QST-UNIQUE', location: 'quests' }),
    );
  });
});

describe('quest manifest placement', () => {
  it('rejects quest-family records placed in a boot chunk', () => {
    const issues: Parameters<typeof validateQuestManifestPlacement>[1] = [];
    validateQuestManifestPlacement(
      {
        bootChunks: ['quests-lazy'],
        chunks: [{ id: 'quests-lazy' }],
        families: [
          {
            id: 'quests',
            records: { 'side.fixture-lost-lamp': 'quests-lazy' },
          },
        ],
      },
      issues,
    );
    expect(issues).toContainEqual(
      expect.objectContaining({
        code: 'QST-MANIFEST',
        severity: 'error',
        location: 'manifest.families.quests.records.side.fixture-lost-lamp',
      }),
    );
  });
});
