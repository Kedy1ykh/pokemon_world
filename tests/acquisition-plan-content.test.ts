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
  runCli,
  writeJson,
} from './support/content-fixtures';

afterEach(cleanupTempDirs);

function planReport() {
  const result = runCli('acquisition-plan', [
    '--content-dir',
    productionContentPath,
  ]);
  return { result, report: JSON.parse(result.stdout) };
}

describe('slice acquisition plan from production content', () => {
  it('derives one slice-scoped plan from content', () => {
    const { result, report } = planReport();
    expect(result.status).toBe(0);
    expect(report).toMatchObject({
      ok: true,
      scope: 'acquisition-plan',
      issues: [],
      plan: {
        schemaVersion: 1,
        counts: { species: 72, variantFlags: 0, quests: 1 },
      },
    });
    const plan = report.plan;
    expect(plan.contentVersion).toMatch(/^sha256-[0-9a-f]{64}$/);
    expect(report.planHash).toMatch(/^sha256-[0-9a-f]{64}$/);
    const manifest = readJson(
      fileURLToPath(new URL('../acceptance/manifest.json', import.meta.url)),
    );
    expect(report.planHash).toBe(manifest.planHash);
    expect(report.plan).toEqual(manifest.plan);
    expect(plan.targets.speciesIds).toHaveLength(72);
    expect(plan.targets.speciesIds).toContain('diancie');
    expect(plan.targets.speciesIds).not.toContain('bulbasaur');
    expect(plan.targets.variantFormKeys).toEqual([]);
    const coverage = JSON.parse(
      runCli('coverage-slice', ['--content-dir', productionContentPath]).stdout,
    ).coverage;
    expect(plan.targets.speciesIds).toEqual(
      [...coverage.speciesIds, plan.starter.speciesId].sort(),
    );
    expect(plan.starter.speciesId).toBe('gligar');
    const diancie = plan.steps.find(
      (step: any) => step.questId === 'mythical.diancie' && step.kind === 'quest',
    );
    expect(diancie.handlerIds).toEqual([
      'mythical.diancie.carbink-dance',
      'mythical.diancie.diamond-storm',
    ]);
    expect(diancie.commandPath).toEqual([
      'world.interact',
      'dialogue.advance',
      'battle.start',
      'battle.throwBall',
    ]);
    expect(plan.steps.every((step: any) => step.commandPath.length > 0)).toBe(
      true,
    );

    const covered = new Set(
      plan.steps.flatMap((step: any) =>
        step.covers
          .filter((cover: any) => cover.kind === 'species')
          .map((cover: any) => cover.id),
      ),
    );
    expect([...covered].sort()).toEqual(plan.targets.speciesIds);

    for (const step of plan.steps) {
      expect(step.kind).not.toBe('form-change');
    }
    // Eevee branches into three evolutions, so the plan must supply three
    // Eevee instances rather than evolving one instance three times.
    const eeveeSupplies = plan.steps.filter(
      (step: any) => step.target.formKey === 'eevee',
    );
    const eeveeEvolutions = plan.steps.filter(
      (step: any) =>
        step.kind === 'evolution' && step.routeId.startsWith('evo-'),
    );
    expect(plan.steps.filter((step: any) => step.target.formKey === 'eevee').length).toBeGreaterThanOrEqual(1);
    expect(eeveeSupplies.length).toBe(3);
    const eeveeEvoSteps = plan.steps.filter((step: any) =>
      ['espeon', 'umbreon', 'sylveon'].includes(step.target.speciesId),
    );
    expect(eeveeEvoSteps).toHaveLength(3);
    const supplyIds = new Set(eeveeSupplies.map((step: any) => step.id));
    for (const step of eeveeEvoSteps) {
      expect(step.dependsOn.some((dependency: string) => supplyIds.has(dependency))).toBe(true);
    }
    expect(new Set(eeveeEvoSteps.map((step: any) => step.dependsOn[0])).size).toBe(3);
    expect(eeveeEvolutions.length).toBeGreaterThan(0);
  });

  it('is deterministic for the same content version', () => {
    const first = planReport().report;
    const second = planReport().report;
    expect(second.plan).toEqual(first.plan);
    expect(second.planHash).toBe(first.planHash);
  });
});

describe('M2 gate recorded plan invariant', () => {
  function manifestWith(
    change: (manifest: any) => void,
  ): string {
    const manifest = readJson(
      fileURLToPath(new URL('../acceptance/manifest.json', import.meta.url)),
    );
    change(manifest);
    const manifestPath = path.join(makeTempDir('plan-manifest'), 'manifest.json');
    writeJson(manifestPath, manifest);
    return manifestPath;
  }

  function gate(manifestPath: string) {
    const result = runCli('validate', [
      '--content-dir',
      productionContentPath,
      '--m2-gate',
      '--acceptance-manifest',
      manifestPath,
    ]);
    return { result, report: JSON.parse(result.stdout) };
  }

  it('fails when the acceptance manifest records no plan', () => {
    const manifestPath = manifestWith((manifest) => {
      manifest.planHash = null;
      manifest.plan = null;
    });
    const { result, report } = gate(manifestPath);
    expect(result.status).toBe(1);
    expectIssue(report, 'ACQUISITION-PLAN-MISSING', 'acceptance.manifest.planHash');
  });

  it('fails when the recorded plan hash is stale', () => {
    const manifestPath = manifestWith((manifest) => {
      manifest.planHash = `sha256-${'0'.repeat(64)}`;
    });
    const { result, report } = gate(manifestPath);
    expect(result.status).toBe(1);
    expectIssue(report, 'ACQUISITION-PLAN-HASH', 'acceptance.manifest.planHash');
  });

  it('fails when the plan object is absent even if its hash is present', () => {
    const manifestPath = manifestWith((manifest) => {
      delete manifest.plan;
    });
    const { result, report } = gate(manifestPath);
    expect(result.status).toBe(1);
    expectIssue(report, 'ACQUISITION-PLAN-MISSING', 'acceptance.manifest.plan');
  });

  it('fails the M2 gate when an in-scope target has no retained route', () => {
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
    const report = JSON.parse(result.stdout);
    expectIssue(
      report,
      'ACQUISITION-PLAN-UNOBTAINABLE',
      'acquisition-plan.species.pidgey',
    );
  });
});
