import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import {
  cleanupTempDirs,
  copyProductionContent,
  editJson,
  expectIssue,
  makeTempDir,
  productionContentPath,
  readJson,
  repoRoot,
  runCli,
  writeJson,
} from './support/content-fixtures';

afterEach(cleanupTempDirs);

const manifestPath = fileURLToPath(
  new URL('../acceptance/manifest.json', import.meta.url),
);

function planReport() {
  const result = runCli('acquisition-plan', [
    '--content-dir',
    productionContentPath,
  ]);
  if (result.status !== 0) {
    throw new Error(
      `acquisition-plan failed:\n${result.stdout.slice(0, 2000)}\n${result.stderr}`,
    );
  }
  return { result, report: JSON.parse(result.stdout) };
}

function readAllSpecies(): Record<string, any> {
  const species: Record<string, any> = {};
  for (let generation = 1; generation <= 9; generation += 1) {
    const file = path.join(
      productionContentPath,
      `canonical/species/gen-${String(generation).padStart(2, '0')}.json`,
    );
    if (existsSync(file)) Object.assign(species, readJson(file).records);
  }
  return species;
}

function designForms(): any[] {
  return readJson(path.join(productionContentPath, 'design/forms.json'))
    .records;
}

function legendaryMythicalQuests(): Record<string, any> {
  const quests: Record<string, any> = {};
  const dir = path.join(repoRoot, 'content/quests/quests');
  for (const file of readdirSync(dir)
    .filter((name) => name.endsWith('.json'))
    .sort()) {
    const quest = readJson(path.join(dir, file));
    if (quest.kind === 'legendary-mythical') quests[quest.id] = quest;
  }
  return quests;
}

describe('full-corpus acquisition plan from production content', () => {
  it('derives the complete 1,025-species / 99-flag / 94-quest plan from content', () => {
    const { result, report } = planReport();
    expect(result.status).toBe(0);
    expect(report).toMatchObject({
      ok: true,
      scope: 'acquisition-plan',
      issues: [],
      plan: {
        schemaVersion: 1,
        counts: { species: 1025, variantFlags: 99, quests: 94 },
      },
    });
    const plan = report.plan;
    expect(plan.contentVersion).toMatch(/^sha256-[0-9a-f]{64}$/);
    expect(report.planHash).toMatch(/^sha256-[0-9a-f]{64}$/);
    const manifest = readJson(manifestPath);
    expect(report.planHash).toBe(manifest.planHash);
    expect(report.plan).toEqual(manifest.plan);
    expect(plan.counts.steps).toBe(plan.steps.length);
    expect(plan.counts.steps).toBe(1166);
    expect(plan.starter).toEqual({
      speciesId: 'gligar',
      formKey: 'gligar',
      stepId: 'starter:gligar',
    });

    const allSpecies = readAllSpecies();
    expect(plan.targets.speciesIds).toHaveLength(1025);
    expect(plan.targets.speciesIds).toEqual(Object.keys(allSpecies).sort());
    const forms = designForms();
    const variantFormKeys = forms
      .filter((form) => form.variantFlag === true)
      .map((form) => form.id)
      .sort();
    expect(plan.targets.variantFormKeys).toHaveLength(99);
    expect(plan.targets.variantFormKeys).toEqual(variantFormKeys);
    const quests = legendaryMythicalQuests();
    expect(plan.scope.questIds).toHaveLength(94);
    expect(plan.scope.questIds).toEqual(Object.keys(quests).sort());
    expect(plan.scope.zoneIds).toHaveLength(15);

    const coveredSpecies = new Set(
      plan.steps.flatMap((step: any) =>
        step.covers
          .filter((cover: any) => cover.kind === 'species')
          .map((cover: any) => cover.id),
      ),
    );
    expect([...coveredSpecies].sort()).toEqual(plan.targets.speciesIds);
    const coveredVariantForms = new Set(
      plan.steps.flatMap((step: any) =>
        step.covers
          .filter((cover: any) => cover.kind === 'variant-form')
          .map((cover: any) => cover.id),
      ),
    );
    expect([...coveredVariantForms].sort()).toEqual(
      plan.targets.variantFormKeys,
    );
    const resolvedQuests = new Set(
      plan.steps
        .filter(
          (step: any) =>
            step.kind === 'quest' || step.kind === 'quest-resolve',
        )
        .map((step: any) => step.questId)
        .filter((questId: unknown): questId is string => questId !== null),
    );
    expect([...resolvedQuests].sort()).toEqual(plan.scope.questIds);
    expect(plan.steps.every((step: any) => step.commandPath.length > 0)).toBe(
      true,
    );
    expect(plan.steps.some((step: any) => step.kind === 'form-change')).toBe(
      true,
    );

    // Every per-save form alternative commits exactly one branch and never
    // acquires the excluded base form.
    const alternatives = forms.filter((form) => form.perSaveAlternative);
    expect(alternatives).toHaveLength(4);
    for (const alternative of alternatives) {
      const speciesId = alternative.speciesId;
      const baseFormKey = alternative.perSaveAlternative.alternativeTo;
      const speciesSteps = plan.steps.filter(
        (step: any) =>
          step.kind !== 'quest-resolve' &&
          step.covers.some(
            (cover: any) =>
              cover.kind === 'species' && cover.id === speciesId,
          ),
      );
      expect(speciesSteps, alternative.id).toHaveLength(1);
      expect(speciesSteps[0].target.formKey, alternative.id).toBe(
        alternative.id,
      );
      expect(
        plan.steps.filter(
          (step: any) =>
            step.kind !== 'quest-resolve' &&
            step.target.formKey === baseFormKey,
        ),
        baseFormKey,
      ).toEqual([]);
      expect(plan.targets.variantFormKeys).toContain(alternative.id);
    }

    // The six quest-routed species with Legendary/Mythical evolution routes
    // resolve their quest against the owned instance when the route is not
    // the quest itself.
    const dualRouteSpeciesIds = [
      'cosmoem',
      'lunala',
      'solgaleo',
      'melmetal',
      'silvally',
      'urshifu',
    ];
    const questBySpecies = new Map(
      Object.values(quests).map((quest) => [quest.speciesId, quest] as const),
    );
    for (const speciesId of dualRouteSpeciesIds) {
      const quest = questBySpecies.get(speciesId);
      expect(quest, speciesId).toBeDefined();
      const acquisition = plan.steps.filter(
        (step: any) =>
          step.kind !== 'quest-resolve' &&
          step.covers.some(
            (cover: any) =>
              cover.kind === 'species' && cover.id === speciesId,
          ),
      );
      expect(acquisition, speciesId).toHaveLength(1);
      const questStep = plan.steps.find(
        (step: any) =>
          step.questId === quest!.id &&
          (step.kind === 'quest' || step.kind === 'quest-resolve'),
      );
      expect(questStep, quest!.id).toBeDefined();
      if (acquisition[0]!.kind === 'quest') {
        expect(acquisition[0]!.questId).toBe(quest!.id);
      } else {
        expect(questStep!.kind).toBe('quest-resolve');
        expect(questStep!.dependsOn).toContain(acquisition[0]!.id);
      }
    }

    // The 999-coin evolution consumes the accepted per-save limit exactly
    // once, and the branching evolution chains materialize extra intermediate
    // instances through the evolution graph rather than a wild route.
    const gholdengo = plan.steps.find(
      (step: any) => step.id === 'species:gholdengo',
    );
    expect(gholdengo).toMatchObject({
      kind: 'evolution',
      routeId: 'evo-gholdengo',
      consumes: [{ itemId: 'gimmighoul-coin', quantity: 999 }],
      requires: [{ itemId: 'gimmighoul-coin', quantity: 999 }],
    });
    // Shedinja is an add-on companion of the main Ninjask evolution, not a
    // second Nincada evolution: the Ninjask step covers it and consumes the
    // Poké Ball, and neither the standalone step nor its extra source is
    // planned.
    expect(
      plan.steps.some((step: any) => step.id === 'species:shedinja'),
    ).toBe(false);
    expect(
      plan.steps.some((step: any) => step.id === 'materialize:nincada:2'),
    ).toBe(false);
    expect(
      plan.steps.find((step: any) => step.id === 'species:ninjask'),
    ).toMatchObject({
      kind: 'evolution',
      routeId: 'evo-ninjask',
      consumes: [{ itemId: 'poke-ball', quantity: 1 }],
      covers: [
        { kind: 'species', id: 'ninjask' },
        { kind: 'species', id: 'shedinja' },
      ],
    });
    for (const formKey of [
      'dartrix',
      'dewott',
      'gloom',
      'kirlia',
      'pikachu',
      'poliwhirl',
      'quilava',
    ]) {
      expect(
        plan.steps.some(
          (step: any) =>
            step.id === `materialize:${formKey}:2` &&
            step.kind === 'evolution',
        ),
        formKey,
      ).toBe(true);
    }

    // No step spends more than an accepted per-save item limit.
    const limits = readJson(
      path.join(productionContentPath, 'design/limits.json'),
    ).records.filter((limit: any) => limit.kind === 'item') as any[];
    const consumed = new Map<string, number>();
    const required = new Map<string, number>();
    for (const step of plan.steps) {
      for (const use of step.consumes) {
        consumed.set(use.itemId, (consumed.get(use.itemId) ?? 0) + use.quantity);
      }
      for (const use of step.requires) {
        required.set(
          use.itemId,
          Math.max(required.get(use.itemId) ?? 0, use.quantity),
        );
      }
    }
    for (const limit of limits) {
      const total = limit.itemIds.reduce(
        (sum: number, itemId: string) => sum + (consumed.get(itemId) ?? 0),
        0,
      );
      expect(total, limit.id).toBeLessThanOrEqual(limit.limit);
      for (const itemId of limit.itemIds) {
        expect(required.get(itemId) ?? 0, itemId).toBeLessThanOrEqual(
          limit.limit,
        );
      }
    }
  });

  it('is deterministic for the same content version', () => {
    const first = planReport().report;
    const second = planReport().report;
    expect(second.plan).toEqual(first.plan);
    expect(second.planHash).toBe(first.planHash);
    expect(second.contentVersion).toBe(first.contentVersion);
  });
});

describe('full plan recorded invariant and negative fixtures', () => {
  function manifestWith(change: (manifest: any) => void): string {
    const manifest = readJson(manifestPath);
    change(manifest);
    const tempManifest = path.join(
      makeTempDir('plan-manifest'),
      'manifest.json',
    );
    writeJson(tempManifest, manifest);
    return tempManifest;
  }

  function gate(contentDir: string, manifest?: string) {
    const result = runCli('validate', [
      '--content-dir',
      contentDir,
      '--m3-gate',
      ...(manifest === undefined ? [] : ['--acceptance-manifest', manifest]),
    ]);
    return { result, report: JSON.parse(result.stdout) };
  }

  it('fails the full plan when the manifest records no plan', () => {
    const manifestPath = manifestWith((manifest) => {
      manifest.planHash = null;
      manifest.plan = null;
    });
    const { result, report } = gate(productionContentPath, manifestPath);
    expect(result.status).toBe(1);
    expectIssue(report, 'ACQUISITION-PLAN-MISSING', 'acceptance.manifest.planHash');
  });

  it('fails the full plan when the recorded plan hash is stale', () => {
    const manifestPath = manifestWith((manifest) => {
      manifest.planHash = `sha256-${'0'.repeat(64)}`;
    });
    const { result, report } = gate(productionContentPath, manifestPath);
    expect(result.status).toBe(1);
    expectIssue(report, 'ACQUISITION-PLAN-HASH', 'acceptance.manifest.planHash');
  });

  it('fails the full plan when the plan object is absent even if its hash is present', () => {
    const manifestPath = manifestWith((manifest) => {
      delete manifest.plan;
    });
    const { result, report } = gate(productionContentPath, manifestPath);
    expect(result.status).toBe(1);
    expectIssue(report, 'ACQUISITION-PLAN-MISSING', 'acceptance.manifest.plan');
  });

  it('accepts the shared full manifest when a gate is given --acceptance-manifest', () => {
    const result = runCli('validate', [
      '--content-dir',
      productionContentPath,
      '--m2-gate',
      '--acceptance-manifest',
      manifestPath,
    ]);
    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({
      ok: true,
      issues: [],
    });
  });

  it('fails the full plan when a required species has no retained route', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'design/forms.json'), (value) => {
      const pidgey = value.records.find(
        (record: any) => record.id === 'pidgey',
      );
      expect(pidgey).toBeDefined();
      pidgey.acquisition = { kind: 'quest' };
    });
    const { result, report } = gate(contentDir);
    expect(result.status).toBe(1);
    expectIssue(
      report,
      'ACQUISITION-PLAN-UNOBTAINABLE',
      'acquisition-plan.species.pidgey',
    );
  });

  it('fails the full plan when a route double-spends a per-save limit', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'design/evolutions.json'), (value) => {
      const flareon = value.records.find(
        (record: any) => record.id === 'evo-flareon',
      );
      expect(flareon).toBeDefined();
      flareon.itemUse = { itemId: 'scroll-of-waters', consumed: true };
    });
    const { result, report } = gate(contentDir);
    expect(result.status).toBe(1);
    expectIssue(
      report,
      'ACQUISITION-PLAN-LIMIT',
      'acquisition-plan.limit.kubfu-scroll',
    );
  });

  it('fails the full plan when a species declares both branches of an alternative', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'design/forms.json'), (value) => {
      for (const id of ['lycanroc-midnight', 'lycanroc-dusk']) {
        const form = value.records.find((record: any) => record.id === id);
        expect(form).toBeDefined();
        form.perSaveAlternative = { alternativeTo: 'lycanroc' };
      }
    });
    const { result, report } = gate(contentDir);
    expect(result.status).toBe(1);
    expectIssue(
      report,
      'ACQUISITION-PLAN-ALTERNATIVE',
      'acquisition-plan.alternative.lycanroc',
    );
  });

  it('fails the full plan when a unique evolution target is filled by another route', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'design/forms.json'), (value) => {
      const rapidStrike = value.records.find(
        (record: any) => record.id === 'urshifu-rapid-strike',
      );
      expect(rapidStrike).toBeDefined();
      delete rapidStrike.perSaveAlternative;
    });
    const { result, report } = gate(contentDir);
    expect(result.status).toBe(1);
    expectIssue(
      report,
      'ACQUISITION-PLAN-UNOBTAINABLE',
      'acquisition-plan.variant-form.urshifu-rapid-strike',
    );
  });

  it('fails the full plan when a required variant form has no offline route', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'design/item-economy.json'), (value) => {
      const catalog = value.records.find(
        (record: any) => record.itemId === 'rotom-catalog',
      );
      expect(catalog).toBeDefined();
      catalog.obtainable = false;
    });
    const { result, report } = gate(contentDir);
    expect(result.status).toBe(1);
    expectIssue(
      report,
      'ACQUISITION-PLAN-UNOBTAINABLE',
      'acquisition-plan.variant-form.rotom-heat',
    );
  });

  it('keeps the pinned M2 gate blocking an in-scope slice target with no retained route', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'design/forms.json'), (value) => {
      const pidgey = value.records.find(
        (record: any) => record.id === 'pidgey',
      );
      expect(pidgey).toBeDefined();
      pidgey.acquisition = { kind: 'quest' };
    });
    const result = runCli('validate', [
      '--content-dir',
      contentDir,
      '--m2-gate',
    ]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'ACQUISITION-PLAN-UNOBTAINABLE',
      'acquisition-plan.species.pidgey',
    );
  });
});
