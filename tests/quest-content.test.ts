import { cpSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { DirectoryChunkSource } from '@pokeworld/adapters';
import { openContent } from '@pokeworld/application';
import {
  loadQuestContent,
  validateQuestManifestPlacement,
} from '@pokeworld/content-pipeline';
import {
  CONDITION_KINDS,
  EFFECT_KINDS,
  PRODUCTION_QUEST_HANDLER_REGISTRY,
  questSchema,
  type ContentManifest,
  type QuestHandlerDeclaration,
} from '@pokeworld/core';
import {
  cleanupTempDirs,
  copyProductionContentWithoutQuests,
  copyProductionContentWithoutServices,
  editJson,
  expectIssue,
  expectIssuePrefix,
  makeTempDir,
  productionContentPath as productionContent,
  readJson,
  repoRoot,
  runCli,
  snapshotTree,
} from './support/content-fixtures';

const questCorpus = path.join(repoRoot, 'packages/content-pipeline/fixtures/quests/corpus');
afterEach(cleanupTempDirs);

function copyQuestCorpus(): string {
  const dir = makeTempDir();
  cpSync(questCorpus, dir, { recursive: true });
  return dir;
}

function collectConditionKinds(value: unknown, kinds: Set<string>): void {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return;
  const record = value as Record<string, unknown>;
  for (const key of ['all', 'any'] as const) {
    const entries = record[key];
    if (!Array.isArray(entries)) continue;
    kinds.add(key);
    for (const entry of entries) collectConditionKinds(entry, kinds);
    return;
  }
  if (record.not !== undefined) {
    kinds.add('not');
    collectConditionKinds(record.not, kinds);
    return;
  }
  const key = Object.keys(record)[0];
  if (key !== undefined) kinds.add(key);
}

function collectEffectKinds(
  effects: readonly unknown[],
  kinds: Set<string>,
): void {
  for (const effect of effects) {
    if (typeof effect !== 'object' || effect === null || Array.isArray(effect)) {
      continue;
    }
    const key = Object.keys(effect)[0];
    if (key !== undefined) kinds.add(key);
  }
}

function collectCorpusVocabulary(): {
  conditions: Set<string>;
  effects: Set<string>;
} {
  const conditions = new Set<string>();
  const effects = new Set<string>();
  const directory = (name: string): string => path.join(questCorpus, name);
  for (const name of readdirSync(directory('quests'))) {
    const quest = readJson(path.join(directory('quests'), name));
    for (const lead of quest.leads ?? []) {
      if (lead.condition !== undefined) {
        collectConditionKinds(lead.condition, conditions);
      }
    }
    for (const beat of quest.beats ?? []) {
      for (const objective of beat.objectives ?? []) {
        collectConditionKinds(objective.doneWhen, conditions);
      }
      if (beat.completeWhen !== undefined) {
        collectConditionKinds(beat.completeWhen, conditions);
      }
      collectEffectKinds(beat.effects ?? [], effects);
    }
    collectEffectKinds(quest.rewards ?? [], effects);
  }
  for (const name of readdirSync(directory('interactions'))) {
    const interaction = readJson(path.join(directory('interactions'), name));
    if (interaction.condition !== undefined) {
      collectConditionKinds(interaction.condition, conditions);
    }
    collectEffectKinds(interaction.effects ?? [], effects);
  }
  for (const name of readdirSync(directory('dialogue'))) {
    const script = readJson(path.join(directory('dialogue'), name));
    for (const variant of script.variants ?? []) {
      if (variant.condition !== undefined) {
        collectConditionKinds(variant.condition, conditions);
      }
      for (const statement of variant.statements ?? []) {
        if (statement.kind !== 'prompt') continue;
        for (const option of statement.options ?? []) {
          collectEffectKinds(option.effects ?? [], effects);
        }
      }
    }
  }
  return { conditions, effects };
}

function validateCorpus(dir: string) {
  return runCli('validate', [
    '--content-dir',
    copyProductionContentWithoutServices(),
    '--quests-dir',
    dir,
  ]);
}

describe('quest content family registration', () => {
  it('validates an empty quest corpus and adds no quest boot chunk', () => {
    // A production copy without its sibling content/quests directory (and
    // without field services that bind to that corpus) is the valid
    // empty-corpus shape; M0's no-corpus contract still holds.
    const emptyCorpusContent = copyProductionContentWithoutQuests();
    const validated = runCli('validate', ['--content-dir', emptyCorpusContent]);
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
      emptyCorpusContent,
      '--out',
      outDir,
    ]);
    expect(built.status).toBe(0);
    const manifest = readJson<ContentManifest>(path.join(outDir, 'manifest.json'));
    expect(manifest.families.map((family) => family.id)).toEqual([
      'abilities',
      'assets',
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
      'map-index',
      'maps',
      'moves',
      'natures',
      'quests',
      'species',
      'species-index',
      'starter-selection',
      'starters',
      'trainer-classes',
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
    for (const familyId of [
      'quests',
      'cast',
      'flags',
      'dialogue',
      'discoveries',
      'interactions',
    ]) {
      expect(familyRecords(familyId), familyId).toEqual({});
    }
    const referenced = new Set(manifest.bootChunks);
    for (const family of manifest.families) {
      for (const chunkId of Object.values(family.records)) {
        referenced.add(chunkId);
      }
    }
    for (const chunk of manifest.chunks) {
      expect(referenced.has(chunk.id), chunk.id).toBe(true);
    }
  }, 600000);

  it('validates the production slice cast, flags, dialogue, and interactions', () => {
    const result = runCli('validate', ['--content-dir', productionContent]);
    expect(result.status).toBe(0);
    const report = JSON.parse(result.stdout);
    expect(report).toMatchObject({
      ok: true,
      scope: 'production',
      counts: {
        quests: 126,
        cast: 111,
        flags: 2595,
        dialogue: 1236,
        discoveries: 42,
        interactions: 1454,
      },
    });
  });

  it('blocks a badge gate in the real Orris quest with QST-GATE', () => {
    const target = path.join(makeTempDir('quests-orris'), 'quests');
    cpSync(path.join(repoRoot, 'content/quests'), target, { recursive: true });
    editJson(
      path.join(target, 'quests/side.orchard-second-harvest.json'),
      (value) => {
        value.beats[0].objectives[0].doneWhen = {
          all: [value.beats[0].objectives[0].doneWhen, { badgeAtLeast: 1 }],
        };
      },
    );
    const result = runCli('validate', [
      '--content-dir',
      productionContent,
      '--quests-dir',
      target,
    ]);
    expect(result.status).toBe(1);
    const report = JSON.parse(result.stdout);
    expectIssuePrefix(report, 'QST-GATE', 'quests/side.orchard-second-harvest.json');
  });

  it('applies the real dialogue rules to the production corpus', () => {
    const copyProductionQuests = (): string => {
      const target = path.join(makeTempDir('quests-copy'), 'quests');
      cpSync(path.join(repoRoot, 'content/quests'), target, { recursive: true });
      return target;
    };
    const validateQuests = (questsDir: string) => {
      const result = runCli('validate', [
        '--content-dir',
        productionContent,
        '--quests-dir',
        questsDir,
      ]);
      return { status: result.status, report: JSON.parse(result.stdout) };
    };

    const duplicateDefault = copyProductionQuests();
    editJson(
      path.join(duplicateDefault, 'dialogue/cobb-talk-script.json'),
      (value) => {
        delete value.variants[0].condition;
      },
    );
    const duplicateResult = validateQuests(duplicateDefault);
    expect(duplicateResult.status).toBe(1);
    expectIssue(
      duplicateResult.report,
      'QST-DIALOGUE',
      'dialogue/cobb-talk-script.json.variants',
    );

    const fourLineBox = copyProductionQuests();
    editJson(
      path.join(fourLineBox, 'dialogue/starter-handoff.json'),
      (value) => {
        value.variants[2].statements[0].text = 'one\ntwo\nthree\nfour';
      },
    );
    const fourLineResult = validateQuests(fourLineBox);
    expect(fourLineResult.status).toBe(1);
    expectIssue(
      fourLineResult.report,
      'QST-DIALOGUE',
      'dialogue/starter-handoff.json.variants[2].statements[0].text',
    );

    const unknownItem = copyProductionQuests();
    editJson(
      path.join(unknownItem, 'dialogue/starter-handoff.json'),
      (value) => {
        value.variants[2].statements[4].options[0].effects[0].grantItem.itemId =
          'not-an-item';
      },
    );
    const unknownItemResult = validateQuests(unknownItem);
    expect(unknownItemResult.status).toBe(1);
    expect(unknownItemResult.report.issues).toContainEqual(
      expect.objectContaining({
        code: 'QST-ID',
        location: expect.stringContaining(
          'dialogue/starter-handoff.json.variants[2].statements[4].options[0].effects[0].grantItem.itemId',
        ),
      }),
    );

    const missingProducer = copyProductionQuests();
    editJson(
      path.join(missingProducer, 'dialogue/starter-handoff.json'),
      (value) => {
        value.variants[2].statements[4].options[0].effects =
          value.variants[2].statements[4].options[0].effects.slice(0, 2);
      },
    );
    const missingProducerResult = validateQuests(missingProducer);
    expect(missingProducerResult.status).toBe(1);
    expect(missingProducerResult.report.issues).toContainEqual(
      expect.objectContaining({
        code: 'QST-FLAG',
        location: expect.stringContaining('flags.json'),
      }),
    );

    const validateGatedQuests = (questsDir: string) => {
      const result = runCli('validate', [
        '--content-dir',
        productionContent,
        '--quests-dir',
        questsDir,
        '--m1-gate',
      ]);
      return { status: result.status, report: JSON.parse(result.stdout) };
    };
    const noHandoff = copyProductionQuests();
    editJson(path.join(noHandoff, 'cast.json'), (value) => {
      const archivist = value.cast.find((entry: any) => entry.id === 'archivist');
      delete archivist.handoff;
    });
    const noHandoffResult = validateGatedQuests(noHandoff);
    expect(noHandoffResult.status).toBe(1);
    expectIssue(noHandoffResult.report, 'QST-ID', 'cast.json');

    const duplicateHandoff = copyProductionQuests();
    editJson(path.join(duplicateHandoff, 'cast.json'), (value) => {
      const wren = value.cast.find((entry: any) => entry.id === 'wren');
      wren.handoff = true;
    });
    const duplicateHandoffResult = validateQuests(duplicateHandoff);
    expect(duplicateHandoffResult.status).toBe(1);
    expectIssue(duplicateHandoffResult.report, 'QST-ID', 'cast.json');
  }, 180000);

  it('validates the small quest fixture corpus against the merged content', () => {
    const result = runCli('validate', [
      '--content-dir',
      copyProductionContentWithoutServices(),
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
        cast: 5,
        flags: 22,
        dialogue: 4,
        discoveries: 1,
        interactions: 12,
      },
    });
  });

  it('exercises every closed condition and effect kind in the validated fixture corpus', () => {
    const vocabulary = collectCorpusVocabulary();
    expect([...vocabulary.conditions].sort()).toEqual([...CONDITION_KINDS].sort());
    expect([...vocabulary.effects].sort()).toEqual([...EFFECT_KINDS].sort());
  });

  it('indexes every quest record into lazy chunks, keeps boot quest-free, and loads by ID', async () => {
    const outDir = makeTempDir();
    const built = runCli('build-content', [
      '--content-dir',
      copyProductionContentWithoutServices(),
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
      'assets',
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
      'map-index',
      'maps',
      'moves',
      'natures',
      'quests',
      'species',
      'species-index',
      'starter-selection',
      'starters',
      'trainer-classes',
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
    const questFamilies = ['cast', 'dialogue', 'discoveries', 'flags', 'interactions', 'quests'];
    const chunkIds = new Set(manifest.chunks.map((chunk) => chunk.id));
    const bootChunks = new Set(manifest.bootChunks);
    for (const familyId of questFamilies) {
      const family = manifest.families.find((candidate) => candidate.id === familyId);
      expect(family).toBeDefined();
      for (const [recordId, recordChunkId] of Object.entries(family!.records)) {
        expect(chunkIds.has(recordChunkId), recordId).toBe(true);
        expect(bootChunks.has(recordChunkId), recordId).toBe(false);
      }
    }
    const questFamily = manifest.families.find((family) => family.id === 'quests')!;
    expect(Object.keys(questFamily.records)).toEqual([
      'legendary.articuno',
      'main.fixture-bargain',
      'side.fixture-lost-lamp',
      'side.fixture-site-trial',
    ]);
    for (const chunkId of manifest.bootChunks) {
      expect(chunkIds.has(chunkId), chunkId).toBe(true);
    }
    for (const familyId of questFamilies) {
      const family = manifest.families.find((candidate) => candidate.id === familyId)!;
      for (const recordId of Object.keys(family.records)) {
        expect(
          bootChunks.has(family.records[recordId]!),
          `${familyId}.${recordId}`,
        ).toBe(false);
      }
    }

    const source = new DirectoryChunkSource(path.join(outDir, 'chunks'));
    const session = await openContent(manifest, source);
    await expect(
      session.getRecord('quests', 'side.fixture-lost-lamp', questSchema),
    ).resolves.toMatchObject({ id: 'side.fixture-lost-lamp', kind: 'side' });
    await expect(
      session.getRecord('quests', 'missing.quest', questSchema),
    ).rejects.toMatchObject({ code: 'CONTENT-UNKNOWN-RECORD' });
  }, 420000);

  it('builds quest content deterministically', () => {
    const firstOut = makeTempDir();
    const secondOut = makeTempDir();
    const args = [
      '--content-dir',
      copyProductionContentWithoutServices(),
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
  }, 600000);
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

  it('emits QST-ID for unknown weather, non-variant forms, and non-unique slots', () => {
    const weatherDir = copyQuestCorpus();
    editJson(
      path.join(weatherDir, 'interactions/fixture-vocabulary-enter.json'),
      (value) => {
        value.condition.all[16].weather = 'weather_missing';
      },
    );
    expectIssue(
      JSON.parse(validateCorpus(weatherDir).stdout),
      'QST-ID',
      expect.stringContaining('condition.all[16].weather'),
    );

    const missingFormDir = copyQuestCorpus();
    editJson(
      path.join(missingFormDir, 'interactions/fixture-vocabulary-enter.json'),
      (value) => {
        value.condition.all[7].variantFlag.formKey = 'articuno-missing';
      },
    );
    expectIssue(
      JSON.parse(validateCorpus(missingFormDir).stdout),
      'QST-ID',
      expect.stringContaining('condition.all[7].variantFlag.formKey'),
    );

    const baseFormDir = copyQuestCorpus();
    editJson(
      path.join(baseFormDir, 'interactions/fixture-vocabulary-enter.json'),
      (value) => {
        value.condition.all[7].variantFlag.formKey = 'articuno';
      },
    );
    expectIssue(
      JSON.parse(validateCorpus(baseFormDir).stdout),
      'QST-ID',
      expect.stringContaining('condition.all[7].variantFlag.formKey'),
    );

    const uniqueDir = copyQuestCorpus();
    editJson(
      path.join(uniqueDir, 'interactions/fixture-vocabulary-enter.json'),
      (value) => {
        value.condition.all[8].uniqueSlot.speciesId = 'pidgey';
      },
    );
    expectIssue(
      JSON.parse(validateCorpus(uniqueDir).stdout),
      'QST-ID',
      expect.stringContaining('condition.all[8].uniqueSlot.speciesId'),
    );
    // This case runs five full corpus validations; the merged wave-2 corpus
    // can exceed the default 120s budget on a loaded parallel host.
  }, 600_000);

  it('emits QST-ID when quest progression counts another quest objective', () => {
    const dir = copyQuestCorpus();
    editJson(path.join(dir, 'quests/side.fixture-lost-lamp.json'), (value) => {
      value.beats[0].objectives[0].doneWhen = {
        countAtLeast: { objectives: ['open-1'], n: 1 },
      };
    });
    expectIssue(
      JSON.parse(validateCorpus(dir).stdout),
      'QST-ID',
      'quests/side.fixture-lost-lamp.json.beats[0].objectives[0].doneWhen.countAtLeast.objectives[0]',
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

  it('emits QST-SIDE when a mini-boss has no world.mini-boss interaction binding', () => {
    const dir = copyQuestCorpus();
    editJson(path.join(dir, 'interactions/fixture-mini-boss.json'), (value) => {
      value.target.castId = 'fixture-giver';
    });
    const result = validateCorpus(dir);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-SIDE',
      'quests/side.fixture-site-trial.json.miniBoss',
    );
  });

  it('emits QST-SIDE when the derived mini-boss win flag is not declared', () => {
    const dir = copyQuestCorpus();
    editJson(path.join(dir, 'flags.json'), (value) => {
      value.flags = value.flags.filter(
        (flag: any) => flag.id !== 'world.miniboss.fixture-warden.won',
      );
    });
    const result = validateCorpus(dir);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-SIDE',
      'quests/side.fixture-site-trial.json.miniBoss.castId',
    );
  });

  it('emits QST-SIDE when the mini-boss win flag refreshes on rest', () => {
    const dir = copyQuestCorpus();
    editJson(path.join(dir, 'flags.json'), (value) => {
      const flag = value.flags.find(
        (candidate: any) =>
          candidate.id === 'world.miniboss.fixture-warden.won',
      );
      flag.refreshOnRest = true;
    });
    const result = validateCorpus(dir);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-SIDE',
      'quests/side.fixture-site-trial.json.miniBoss.castId',
    );
  });

  it('emits QST-SIDE when the trial beat does not read the derived win flag', () => {
    const dir = copyQuestCorpus();
    editJson(
      path.join(dir, 'quests/side.fixture-site-trial.json'),
      (value) => {
        value.beats[0].objectives[0].doneWhen = {
          flag: 'world.fixture.site-cleared',
        };
      },
    );
    const result = validateCorpus(dir);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-SIDE',
      'quests/side.fixture-site-trial.json.beats',
    );
  });

  it('emits QST-SIDE when the trial beat declares a handler', () => {
    const dir = copyQuestCorpus();
    editJson(
      path.join(dir, 'quests/side.fixture-site-trial.json'),
      (value) => {
        value.beats[0].handlerId = 'world.mini-boss';
      },
    );
    const result = validateCorpus(dir);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-SIDE',
      'quests/side.fixture-site-trial.json.beats[0].handlerId',
    );
  });

  it('emits QST-SIDE when a mini-boss does not use its T1 rematch roster', () => {
    const dir = copyQuestCorpus();
    editJson(
      path.join(dir, 'quests/side.fixture-site-trial.json'),
      (value) => {
        value.miniBoss.roster = { tier: 'T2', variant: 'rematch' };
      },
    );
    const result = validateCorpus(dir);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-SIDE',
      'quests/side.fixture-site-trial.json.miniBoss.roster',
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

  it('emits QST-FLAG for a grouped setFlag write and an ungrouped choose write', () => {
    const groupedDir = copyQuestCorpus();
    editJson(path.join(groupedDir, 'interactions/fixture-note.json'), (value) => {
      value.effects.push({ setFlag: 'legendary.articuno.form.base' });
    });
    expectIssue(
      JSON.parse(validateCorpus(groupedDir).stdout),
      'QST-FLAG',
      'interactions/fixture-note.json.effects[2].setFlag',
    );

    const ungroupedDir = copyQuestCorpus();
    editJson(
      path.join(ungroupedDir, 'dialogue/fixture-spirit-choice.json'),
      (value) => {
        value.variants[0].statements[0].options[0].effects[0].choose =
          'world.fixture.note-read';
      },
    );
    expectIssue(
      JSON.parse(validateCorpus(ungroupedDir).stdout),
      'QST-FLAG',
      'dialogue/fixture-spirit-choice.json.variants[0].statements[0].options[0].effects[0].choose',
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

  it('emits QST-EFFECT for reward kinds outside each quest kind allowlist', () => {
    const sideDir = copyQuestCorpus();
    editJson(
      path.join(sideDir, 'quests/side.fixture-lost-lamp.json'),
      (value) => {
        value.rewards[2] = { grantFieldAbility: 'climb' };
      },
    );
    expectIssue(
      JSON.parse(validateCorpus(sideDir).stdout),
      'QST-EFFECT',
      'quests/side.fixture-lost-lamp.json.rewards[2]',
    );

    const legendaryDir = copyQuestCorpus();
    editJson(
      path.join(legendaryDir, 'quests/legendary.articuno.json'),
      (value) => {
        value.rewards[3] = { grantMoney: 1 };
      },
    );
    expectIssue(
      JSON.parse(validateCorpus(legendaryDir).stdout),
      'QST-EFFECT',
      'quests/legendary.articuno.json.rewards[3]',
    );

    const mainDir = copyQuestCorpus();
    editJson(
      path.join(mainDir, 'quests/main.fixture-bargain.json'),
      (value) => {
        value.rewards[1] = { grantItem: { itemId: 'potion' } };
      },
    );
    expectIssue(
      JSON.parse(validateCorpus(mainDir).stdout),
      'QST-EFFECT',
      'quests/main.fixture-bargain.json.rewards[1]',
    );

    const mainWaypointDir = copyQuestCorpus();
    editJson(
      path.join(mainWaypointDir, 'quests/main.fixture-bargain.json'),
      (value) => {
        value.rewards.push({
          discoverWaypoint: 'starter-town-waypoint',
        });
      },
    );
    expectIssue(
      JSON.parse(validateCorpus(mainWaypointDir).stdout),
      'QST-EFFECT',
      'quests/main.fixture-bargain.json.rewards[2]',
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
  it('registers the world field-service handlers and resolves test-only handlers', () => {
    expect(
      PRODUCTION_QUEST_HANDLER_REGISTRY.map((declaration) => declaration.id),
    ).toEqual([
      'world.shop',
      'world.heal',
      'world.field-heal',
      'world.field-task',
      'world.gym',
      'world.rival',
      'world.mini-boss',
      'world.trainer',
      'world.league',
      'world.field-lead',
      'mythical.diancie.carbink-dance',
      'mythical.diancie.diamond-storm',
      'legendary.articuno.whiteout-passage',
      'legendary.zapdos.struck-spire',
      'legendary.moltres.borrowed-ember',
      'legendary.mewtwo.creators-echo',
      'legendary.mewtwo.quiet-descent',
      'mythical.mew.mirage-census',
      'legendary.landorus.tails-furrow',
      'legendary.landorus.reveal-glass',
      'legendary.kyurem.unfilled-seat',
      'mythical.keldeo.pledge-basin',
      'mythical.victini.given-victory',
      'legendary.cobalion.still-command',
      'legendary.cobalion.vigil-read',
      'legendary.terrakion.shielded-small',
      'legendary.terrakion.escape-gate',
      'legendary.virizion.quick-paths',
      'legendary.virizion.gale-run',
      'legendary.virizion.vigil-of-green',
      'legendary.tornadus.turning-gale',
      'legendary.tornadus.reveal-glass',
      'legendary.thundurus.enriching-bolt',
      'legendary.thundurus.reveal-glass',
      'legendary.reshiram.three-testimonies',
      'legendary.reshiram.ringing-testimony',
      'legendary.zekrom.three-substations',
      'legendary.zekrom.unlit-district',
      'legendary.raikou.earthing-circuit',
      'legendary.raikou.crown-unmade',
      'legendary.entei.mountains-throat',
      'legendary.entei.summer-beacon',
      'legendary.suicune.cleansed-walk',
      'mythical.meloetta.three-verses',
      'mythical.meloetta.three-part-round',
      'mythical.genesect.survey-notes',
      'mythical.genesect.four-hunter-molts',
      'legendary.lugia.partners-bell',
      'legendary.ho-oh.rite-of-seven-colors',
      'legendary.ho-oh.quill-returned',
      'mythical.celebi.threefold-grove',
      'legendary.regirock.three-borrowed-stones',
      'legendary.regirock.stonewrought-body',
      'legendary.regirock.testament-read',
      'legendary.regice.three-melt-veins',
      'legendary.regice.everlasting-ice',
      'legendary.regice.cold-socket',
      'legendary.regice.testament-read',
      'legendary.registeel.ringing-shaft',
      'legendary.registeel.ringing-hammers',
      'legendary.registeel.testament-read',
      'legendary.latias.collectors-net',
      'legendary.latias.freely-given-down',
      'legendary.latios.search-below-the-falls',
      'legendary.latios.sight-sharing-rite',
      'legendary.kyogre.three-tide-valves',
      'legendary.kyogre.pressure-gate',
      'legendary.kyogre.tide-knot',
      'legendary.groudon.three-land-nails',
      'legendary.groudon.fault-walk',
      'legendary.groudon.ash-knot',
      'legendary.rayquaza.three-wind-vanes',
      'legendary.rayquaza.sky-watch',
      'legendary.rayquaza.sky-knot',
      'mythical.jirachi.three-true-wishes',
      'mythical.jirachi.thousand-year-song',
      'mythical.deoxys.aurora-gate',
      'mythical.deoxys.four-faces',
      'legendary.palkia.folded-districts',
      'legendary.heatran.magma-tide',
      'legendary.regigigas.seven-eyed-pattern',
      'legendary.giratina.mirror-step',
      'legendary.uxie.forbidden-index',
      'legendary.mesprit.roaming-heart',
      'legendary.azelf.three-refusals',
      'legendary.dialga.repeating-noon',
      'legendary.glastrier.frozen-lake',
      'legendary.glastrier.ice-root-beds',
      'legendary.glastrier.iceroot-harvest',
      'legendary.spectrier.three-night-bells',
      'legendary.spectrier.shade-root-bed',
      'legendary.spectrier.midnight-ride',
      'legendary.calyrex.three-harvest-tokens',
      'legendary.calyrex.borrowed-vessel',
      'legendary.calyrex.steed-tellings',
      'legendary.enamorus.three-thaws',
      'legendary.enamorus.fourth-offering',
      'legendary.enamorus.thaw-rite',
      'legendary.enamorus.reveal-glass',
      'mythical.darkrai.newmoon-vigil',
      'mythical.darkrai.dreamers-fear',
      'mythical.shaymin.three-thanks',
      'mythical.shaymin.gratitude-bloom',
      'mythical.arceus.six-stanzas',
      'mythical.arceus.unwritten-type',
      'legendary.type-null.suppression-array',
      'legendary.silvally.memory-cradle',
      'legendary.tapu-koko.storm-duel',
      'legendary.tapu-lele.life-mending',
      'legendary.solgaleo.sun-reed-dawn',
      'legendary.lunala.moon-phase-vigil',
      'legendary.necrozma.prism-wound',
      'mythical.magearna.soul-heart-winding',
      'legendary.tapu-bulu.festival-seeds',
      'legendary.tapu-bulu.harvest-offerings',
      'legendary.tapu-bulu.festival-kindling',
      'legendary.tapu-fini.tide-marks',
      'legendary.tapu-fini.soul-lantern',
      'legendary.tapu-fini.mist-passage',
      'legendary.cosmog.star-signs',
      'legendary.cosmog.cradle-calm',
      'legendary.cosmog.oasis-lamps',
      'legendary.cosmoem.star-mirrors',
      'legendary.cosmoem.starlight-tithe',
      'legendary.cosmoem.meteor-wards',
      'mythical.hoopa.three-ring-marks',
      'mythical.hoopa.ringed-hoard',
      'mythical.hoopa.hoard-returned',
      'mythical.volcanion.three-survey-marks',
      'mythical.volcanion.level-ground-vent',
      'mythical.volcanion.springs-return',
      'legendary.cresselia.lunar-bower',
      'mythical.phione.seas-legend',
      'mythical.manaphy.sea-crown',
      'mythical.manaphy.prince-of-the-sea',
      'mythical.marshadow.shadow-trace',
      'mythical.zeraora.lightning-redirection',
      'mythical.meltan.sluice-box',
      'mythical.melmetal.living-forge',
      'legendary.urshifu.armors-purpose',
      'legendary.urshifu.champion-form',
      'legendary.urshifu.cliff-race',
      'mythical.zarude.packs-trust',
      'mythical.zarude.green-pact',
      'legendary.regieleki.three-pylons',
      'legendary.regieleki.ringed-current',
      'legendary.regieleki.later-stanza',
      'legendary.regidrago.three-crystal-seams',
      'legendary.regidrago.unfinished-head',
      'legendary.regidrago.later-stanza',
      'legendary.zacian.three-illusion-marks',
      'legendary.zacian.weald-of-illusions',
      'legendary.zamazenta.three-gate-locks',
      'legendary.zamazenta.held-gate',
      'legendary.eternatus.three-star-wells',
      'legendary.eternatus.star-wardens-seal',
      'legendary.eternatus.star-rain-descent',
      'legendary.kubfu.three-breaths',
      'legendary.kubfu.cubs-trail',
      'legendary.kubfu.deliver-scroll',
      'legendary.xerneas.rootheart-planting',
      'legendary.xerneas.turning-read',
      'legendary.yveltal.three-borrowed-years',
      'legendary.yveltal.last-lantern-wake',
      'legendary.yveltal.sea-wall-drains',
      'legendary.zygarde.three-cell-caches',
      'legendary.zygarde.ordering-count',
      'legendary.zygarde.flooded-verdict',
      'legendary.okidogi.small-dogs-paw',
      'legendary.munkidori.whispering-well',
      'legendary.fezandipiti.flattering-glass',
      'legendary.ogerpon.four-mask-ballad',
      'mythical.pecharunt.request-table',
      'mythical.pecharunt.mochi-trail',
      'mythical.pecharunt.rolling-peach',
      'legendary.koraidon.past-echo',
      'legendary.koraidon.two-kings-standoff',
      'legendary.miraidon.future-echo',
      'legendary.miraidon.currents-ground',
      'legendary.terapagos.crystal-steps',
      'legendary.terapagos.harness',
      'legendary.terapagos.long-sleeps-end',
      'legendary.wo-chien.scribes-last-line',
      'legendary.chien-pao.hundred-ton-snow-play',
      'legendary.ting-lu.fissure-walk',
      'legendary.chi-yu.jade-swim',
    ]);
    for (const declaration of PRODUCTION_QUEST_HANDLER_REGISTRY.slice(0, 5)) {
      expect(declaration.milestone).toBe('M1');
      expect(declaration.scope).toBe('world');
    }
    expect(
      PRODUCTION_QUEST_HANDLER_REGISTRY[5],
    ).toMatchObject({ id: 'world.rival', scope: 'world', milestone: 'M3' });
    expect(
      PRODUCTION_QUEST_HANDLER_REGISTRY[6],
    ).toMatchObject({
      id: 'world.mini-boss',
      scope: 'world',
      milestone: 'M3',
    });
    expect(
      PRODUCTION_QUEST_HANDLER_REGISTRY[7],
    ).toMatchObject({
      id: 'world.trainer',
      scope: 'world',
      milestone: 'M3',
    });
    expect(
      PRODUCTION_QUEST_HANDLER_REGISTRY[8],
    ).toMatchObject({
      id: 'world.league',
      scope: 'world',
      milestone: 'M3',
    });
    expect(
      PRODUCTION_QUEST_HANDLER_REGISTRY[9],
    ).toMatchObject({
      id: 'world.field-lead',
      scope: 'world',
      milestone: 'M3',
    });
    for (const declaration of PRODUCTION_QUEST_HANDLER_REGISTRY.slice(10, 12)) {
      expect(declaration.milestone).toBe('M1');
      expect(declaration.scope).toBe('mythical.diancie');
    }
    expect(
      PRODUCTION_QUEST_HANDLER_REGISTRY.slice(12).map((declaration) => [
        declaration.id,
        declaration.scope,
        declaration.milestone,
      ]),
    ).toEqual([
      ['legendary.articuno.whiteout-passage', 'legendary.articuno', 'M3'],
      ['legendary.zapdos.struck-spire', 'legendary.zapdos', 'M3'],
      ['legendary.moltres.borrowed-ember', 'legendary.moltres', 'M3'],
      ['legendary.mewtwo.creators-echo', 'legendary.mewtwo', 'M3'],
      ['legendary.mewtwo.quiet-descent', 'legendary.mewtwo', 'M3'],
      ['mythical.mew.mirage-census', 'mythical.mew', 'M3'],
      ['legendary.landorus.tails-furrow', 'legendary.landorus', 'M3'],
      ['legendary.landorus.reveal-glass', 'legendary.landorus', 'M3'],
      ['legendary.kyurem.unfilled-seat', 'legendary.kyurem', 'M3'],
      ['mythical.keldeo.pledge-basin', 'mythical.keldeo', 'M3'],
      ['mythical.victini.given-victory', 'mythical.victini', 'M3'],
      ['legendary.cobalion.still-command', 'legendary.cobalion', 'M3'],
      ['legendary.cobalion.vigil-read', 'legendary.cobalion', 'M3'],
      ['legendary.terrakion.shielded-small', 'legendary.terrakion', 'M3'],
      ['legendary.terrakion.escape-gate', 'legendary.terrakion', 'M3'],
      ['legendary.virizion.quick-paths', 'legendary.virizion', 'M3'],
      ['legendary.virizion.gale-run', 'legendary.virizion', 'M3'],
      ['legendary.virizion.vigil-of-green', 'legendary.virizion', 'M3'],
      ['legendary.tornadus.turning-gale', 'legendary.tornadus', 'M3'],
      ['legendary.tornadus.reveal-glass', 'legendary.tornadus', 'M3'],
      ['legendary.thundurus.enriching-bolt', 'legendary.thundurus', 'M3'],
      ['legendary.thundurus.reveal-glass', 'legendary.thundurus', 'M3'],
      ['legendary.reshiram.three-testimonies', 'legendary.reshiram', 'M3'],
      ['legendary.reshiram.ringing-testimony', 'legendary.reshiram', 'M3'],
      ['legendary.zekrom.three-substations', 'legendary.zekrom', 'M3'],
      ['legendary.zekrom.unlit-district', 'legendary.zekrom', 'M3'],
      ['legendary.raikou.earthing-circuit', 'legendary.raikou', 'M3'],
      ['legendary.raikou.crown-unmade', 'legendary.raikou', 'M3'],
      ['legendary.entei.mountains-throat', 'legendary.entei', 'M3'],
      ['legendary.entei.summer-beacon', 'legendary.entei', 'M3'],
      ['legendary.suicune.cleansed-walk', 'legendary.suicune', 'M3'],
      ['mythical.meloetta.three-verses', 'mythical.meloetta', 'M3'],
      ['mythical.meloetta.three-part-round', 'mythical.meloetta', 'M3'],
      ['mythical.genesect.survey-notes', 'mythical.genesect', 'M3'],
      ['mythical.genesect.four-hunter-molts', 'mythical.genesect', 'M3'],
      ['legendary.lugia.partners-bell', 'legendary.lugia', 'M3'],
      ['legendary.ho-oh.rite-of-seven-colors', 'legendary.ho-oh', 'M3'],
      ['legendary.ho-oh.quill-returned', 'legendary.ho-oh', 'M3'],
      ['mythical.celebi.threefold-grove', 'mythical.celebi', 'M3'],
      ['legendary.regirock.three-borrowed-stones', 'legendary.regirock', 'M3'],
      ['legendary.regirock.stonewrought-body', 'legendary.regirock', 'M3'],
      ['legendary.regirock.testament-read', 'legendary.regirock', 'M3'],
      ['legendary.regice.three-melt-veins', 'legendary.regice', 'M3'],
      ['legendary.regice.everlasting-ice', 'legendary.regice', 'M3'],
      ['legendary.regice.cold-socket', 'legendary.regice', 'M3'],
      ['legendary.regice.testament-read', 'legendary.regice', 'M3'],
      ['legendary.registeel.ringing-shaft', 'legendary.registeel', 'M3'],
      ['legendary.registeel.ringing-hammers', 'legendary.registeel', 'M3'],
      ['legendary.registeel.testament-read', 'legendary.registeel', 'M3'],
      ['legendary.latias.collectors-net', 'legendary.latias', 'M3'],
      ['legendary.latias.freely-given-down', 'legendary.latias', 'M3'],
      ['legendary.latios.search-below-the-falls', 'legendary.latios', 'M3'],
      ['legendary.latios.sight-sharing-rite', 'legendary.latios', 'M3'],
      ['legendary.kyogre.three-tide-valves', 'legendary.kyogre', 'M3'],
      ['legendary.kyogre.pressure-gate', 'legendary.kyogre', 'M3'],
      ['legendary.kyogre.tide-knot', 'legendary.kyogre', 'M3'],
      ['legendary.groudon.three-land-nails', 'legendary.groudon', 'M3'],
      ['legendary.groudon.fault-walk', 'legendary.groudon', 'M3'],
      ['legendary.groudon.ash-knot', 'legendary.groudon', 'M3'],
      ['legendary.rayquaza.three-wind-vanes', 'legendary.rayquaza', 'M3'],
      ['legendary.rayquaza.sky-watch', 'legendary.rayquaza', 'M3'],
      ['legendary.rayquaza.sky-knot', 'legendary.rayquaza', 'M3'],
      ['mythical.jirachi.three-true-wishes', 'mythical.jirachi', 'M3'],
      ['mythical.jirachi.thousand-year-song', 'mythical.jirachi', 'M3'],
      ['mythical.deoxys.aurora-gate', 'mythical.deoxys', 'M3'],
      ['mythical.deoxys.four-faces', 'mythical.deoxys', 'M3'],
      ['legendary.palkia.folded-districts', 'legendary.palkia', 'M3'],
      ['legendary.heatran.magma-tide', 'legendary.heatran', 'M3'],
      ['legendary.regigigas.seven-eyed-pattern', 'legendary.regigigas', 'M3'],
      ['legendary.giratina.mirror-step', 'legendary.giratina', 'M3'],
      ['legendary.uxie.forbidden-index', 'legendary.uxie', 'M3'],
      ['legendary.mesprit.roaming-heart', 'legendary.mesprit', 'M3'],
      ['legendary.azelf.three-refusals', 'legendary.azelf', 'M3'],
      ['legendary.dialga.repeating-noon', 'legendary.dialga', 'M3'],
      ['legendary.glastrier.frozen-lake', 'legendary.glastrier', 'M3'],
      ['legendary.glastrier.ice-root-beds', 'legendary.glastrier', 'M3'],
      ['legendary.glastrier.iceroot-harvest', 'legendary.glastrier', 'M3'],
      ['legendary.spectrier.three-night-bells', 'legendary.spectrier', 'M3'],
      ['legendary.spectrier.shade-root-bed', 'legendary.spectrier', 'M3'],
      ['legendary.spectrier.midnight-ride', 'legendary.spectrier', 'M3'],
      ['legendary.calyrex.three-harvest-tokens', 'legendary.calyrex', 'M3'],
      ['legendary.calyrex.borrowed-vessel', 'legendary.calyrex', 'M3'],
      ['legendary.calyrex.steed-tellings', 'legendary.calyrex', 'M3'],
      ['legendary.enamorus.three-thaws', 'legendary.enamorus', 'M3'],
      ['legendary.enamorus.fourth-offering', 'legendary.enamorus', 'M3'],
      ['legendary.enamorus.thaw-rite', 'legendary.enamorus', 'M3'],
      ['legendary.enamorus.reveal-glass', 'legendary.enamorus', 'M3'],
      ['mythical.darkrai.newmoon-vigil', 'mythical.darkrai', 'M3'],
      ['mythical.darkrai.dreamers-fear', 'mythical.darkrai', 'M3'],
      ['mythical.shaymin.three-thanks', 'mythical.shaymin', 'M3'],
      ['mythical.shaymin.gratitude-bloom', 'mythical.shaymin', 'M3'],
      ['mythical.arceus.six-stanzas', 'mythical.arceus', 'M3'],
      ['mythical.arceus.unwritten-type', 'mythical.arceus', 'M3'],
      ['legendary.type-null.suppression-array', 'legendary.type-null', 'M3'],
      ['legendary.silvally.memory-cradle', 'legendary.silvally', 'M3'],
      ['legendary.tapu-koko.storm-duel', 'legendary.tapu-koko', 'M3'],
      ['legendary.tapu-lele.life-mending', 'legendary.tapu-lele', 'M3'],
      ['legendary.solgaleo.sun-reed-dawn', 'legendary.solgaleo', 'M3'],
      ['legendary.lunala.moon-phase-vigil', 'legendary.lunala', 'M3'],
      ['legendary.necrozma.prism-wound', 'legendary.necrozma', 'M3'],
      ['mythical.magearna.soul-heart-winding', 'mythical.magearna', 'M3'],
      ['legendary.tapu-bulu.festival-seeds', 'legendary.tapu-bulu', 'M3'],
      ['legendary.tapu-bulu.harvest-offerings', 'legendary.tapu-bulu', 'M3'],
      ['legendary.tapu-bulu.festival-kindling', 'legendary.tapu-bulu', 'M3'],
      ['legendary.tapu-fini.tide-marks', 'legendary.tapu-fini', 'M3'],
      ['legendary.tapu-fini.soul-lantern', 'legendary.tapu-fini', 'M3'],
      ['legendary.tapu-fini.mist-passage', 'legendary.tapu-fini', 'M3'],
      ['legendary.cosmog.star-signs', 'legendary.cosmog', 'M3'],
      ['legendary.cosmog.cradle-calm', 'legendary.cosmog', 'M3'],
      ['legendary.cosmog.oasis-lamps', 'legendary.cosmog', 'M3'],
      ['legendary.cosmoem.star-mirrors', 'legendary.cosmoem', 'M3'],
      ['legendary.cosmoem.starlight-tithe', 'legendary.cosmoem', 'M3'],
      ['legendary.cosmoem.meteor-wards', 'legendary.cosmoem', 'M3'],
      ['mythical.hoopa.three-ring-marks', 'mythical.hoopa', 'M3'],
      ['mythical.hoopa.ringed-hoard', 'mythical.hoopa', 'M3'],
      ['mythical.hoopa.hoard-returned', 'mythical.hoopa', 'M3'],
      ['mythical.volcanion.three-survey-marks', 'mythical.volcanion', 'M3'],
      ['mythical.volcanion.level-ground-vent', 'mythical.volcanion', 'M3'],
      ['mythical.volcanion.springs-return', 'mythical.volcanion', 'M3'],
      ['legendary.cresselia.lunar-bower', 'legendary.cresselia', 'M3'],
      ['mythical.phione.seas-legend', 'mythical.phione', 'M3'],
      ['mythical.manaphy.sea-crown', 'mythical.manaphy', 'M3'],
      ['mythical.manaphy.prince-of-the-sea', 'mythical.manaphy', 'M3'],
      ['mythical.marshadow.shadow-trace', 'mythical.marshadow', 'M3'],
      ['mythical.zeraora.lightning-redirection', 'mythical.zeraora', 'M3'],
      ['mythical.meltan.sluice-box', 'mythical.meltan', 'M3'],
      ['mythical.melmetal.living-forge', 'mythical.melmetal', 'M3'],
      ['legendary.urshifu.armors-purpose', 'legendary.urshifu', 'M3'],
      ['legendary.urshifu.champion-form', 'legendary.urshifu', 'M3'],
      ['legendary.urshifu.cliff-race', 'legendary.urshifu', 'M3'],
      ['mythical.zarude.packs-trust', 'mythical.zarude', 'M3'],
      ['mythical.zarude.green-pact', 'mythical.zarude', 'M3'],
      ['legendary.regieleki.three-pylons', 'legendary.regieleki', 'M3'],
      ['legendary.regieleki.ringed-current', 'legendary.regieleki', 'M3'],
      ['legendary.regieleki.later-stanza', 'legendary.regieleki', 'M3'],
      ['legendary.regidrago.three-crystal-seams', 'legendary.regidrago', 'M3'],
      ['legendary.regidrago.unfinished-head', 'legendary.regidrago', 'M3'],
      ['legendary.regidrago.later-stanza', 'legendary.regidrago', 'M3'],
      ['legendary.zacian.three-illusion-marks', 'legendary.zacian', 'M3'],
      ['legendary.zacian.weald-of-illusions', 'legendary.zacian', 'M3'],
      ['legendary.zamazenta.three-gate-locks', 'legendary.zamazenta', 'M3'],
      ['legendary.zamazenta.held-gate', 'legendary.zamazenta', 'M3'],
      ['legendary.eternatus.three-star-wells', 'legendary.eternatus', 'M3'],
      ['legendary.eternatus.star-wardens-seal', 'legendary.eternatus', 'M3'],
      ['legendary.eternatus.star-rain-descent', 'legendary.eternatus', 'M3'],
      ['legendary.kubfu.three-breaths', 'legendary.kubfu', 'M3'],
      ['legendary.kubfu.cubs-trail', 'legendary.kubfu', 'M3'],
      ['legendary.kubfu.deliver-scroll', 'legendary.kubfu', 'M3'],
      ['legendary.xerneas.rootheart-planting', 'legendary.xerneas', 'M3'],
      ['legendary.xerneas.turning-read', 'legendary.xerneas', 'M3'],
      ['legendary.yveltal.three-borrowed-years', 'legendary.yveltal', 'M3'],
      ['legendary.yveltal.last-lantern-wake', 'legendary.yveltal', 'M3'],
      ['legendary.yveltal.sea-wall-drains', 'legendary.yveltal', 'M3'],
      ['legendary.zygarde.three-cell-caches', 'legendary.zygarde', 'M3'],
      ['legendary.zygarde.ordering-count', 'legendary.zygarde', 'M3'],
      ['legendary.zygarde.flooded-verdict', 'legendary.zygarde', 'M3'],
      ['legendary.okidogi.small-dogs-paw', 'legendary.okidogi', 'M3'],
      ['legendary.munkidori.whispering-well', 'legendary.munkidori', 'M3'],
      ['legendary.fezandipiti.flattering-glass', 'legendary.fezandipiti', 'M3'],
      ['legendary.ogerpon.four-mask-ballad', 'legendary.ogerpon', 'M3'],
      ['mythical.pecharunt.request-table', 'mythical.pecharunt', 'M3'],
      ['mythical.pecharunt.mochi-trail', 'mythical.pecharunt', 'M3'],
      ['mythical.pecharunt.rolling-peach', 'mythical.pecharunt', 'M3'],
      ['legendary.koraidon.past-echo', 'legendary.koraidon', 'M3'],
      ['legendary.koraidon.two-kings-standoff', 'legendary.koraidon', 'M3'],
      ['legendary.miraidon.future-echo', 'legendary.miraidon', 'M3'],
      ['legendary.miraidon.currents-ground', 'legendary.miraidon', 'M3'],
      ['legendary.terapagos.crystal-steps', 'legendary.terapagos', 'M3'],
      ['legendary.terapagos.harness', 'legendary.terapagos', 'M3'],
      ['legendary.terapagos.long-sleeps-end', 'legendary.terapagos', 'M3'],
      ['legendary.wo-chien.scribes-last-line', 'legendary.wo-chien', 'M3'],
      ['legendary.chien-pao.hundred-ton-snow-play', 'legendary.chien-pao', 'M3'],
      ['legendary.ting-lu.fissure-walk', 'legendary.ting-lu', 'M3'],
      ['legendary.chi-yu.jade-swim', 'legendary.chi-yu', 'M3'],
    ]);
    for (const declaration of PRODUCTION_QUEST_HANDLER_REGISTRY.slice(18, 22)) {
      expect(declaration.milestone).toBe('M3');
      expect([
        'legendary.landorus',
        'legendary.kyurem',
        'mythical.keldeo',
      ]).toContain(declaration.scope);
    }
    for (const declaration of PRODUCTION_QUEST_HANDLER_REGISTRY.slice(22, 30)) {
      expect(declaration.milestone).toBe('M3');
      expect([
        'mythical.victini',
        'legendary.cobalion',
        'legendary.terrakion',
        'legendary.virizion',
      ]).toContain(declaration.scope);
    }
    for (const declaration of PRODUCTION_QUEST_HANDLER_REGISTRY.slice(30, 38)) {
      expect(declaration.milestone).toBe('M3');
      expect([
        'legendary.tornadus',
        'legendary.thundurus',
        'legendary.reshiram',
        'legendary.zekrom',
      ]).toContain(declaration.scope);
    }
    for (const declaration of PRODUCTION_QUEST_HANDLER_REGISTRY.slice(38, 43)) {
      expect(declaration.milestone).toBe('M3');
      expect([
        'legendary.raikou',
        'legendary.entei',
        'legendary.suicune',
      ]).toContain(declaration.scope);
    }
    for (const declaration of PRODUCTION_QUEST_HANDLER_REGISTRY.slice(43, 47)) {
      expect(declaration.milestone).toBe('M3');
      expect(['mythical.meloetta', 'mythical.genesect']).toContain(
        declaration.scope,
      );
    }
    expect(PRODUCTION_QUEST_HANDLER_REGISTRY.slice(47, 51)).toMatchObject([
      {
        id: 'legendary.lugia.partners-bell',
        scope: 'legendary.lugia',
        milestone: 'M3',
      },
      {
        id: 'legendary.ho-oh.rite-of-seven-colors',
        scope: 'legendary.ho-oh',
        milestone: 'M3',
      },
      {
        id: 'legendary.ho-oh.quill-returned',
        scope: 'legendary.ho-oh',
        milestone: 'M3',
      },
      {
        id: 'mythical.celebi.threefold-grove',
        scope: 'mythical.celebi',
        milestone: 'M3',
      },
    ]);
    const dir = copyQuestCorpus();
    editJson(path.join(dir, 'quests/side.fixture-lost-lamp.json'), (value) => {
      value.beats[0].handlerId = 'fixture.lost-lamp-beat';
    });
    const registry: QuestHandlerDeclaration[] = [
      {
        id: 'fixture.lost-lamp-beat',
        scope: 'side.fixture-lost-lamp',
        milestone: 'M1',
        allowedFlagWrites: [] as string[],
        allowedEffectKinds: ['setFlag'],
      },
      {
        id: 'world.mini-boss',
        scope: 'world',
        milestone: 'M3',
        allowedFlagWrites: [] as string[],
        allowedEffectKinds: [],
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
        items: new Set(['fixture-seed', 'potion']),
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
          'quests/side.fixture-lost-lamp.json.rewards[5].grantItem.itemId',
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
