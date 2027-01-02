import { afterAll, describe, expect, it } from 'vitest';
import { rollStarterCandidates } from '@pokeworld/core';
import { starterPoolFacts } from '@pokeworld/application';
import { createSeededRandomSource } from '@pokeworld/application/acceptance';
import { loadProductionSaveContent, cleanupTempDirs } from './support/save-content';
import {
  productionContentPath,
  readJson,
  runCli,
} from './support/content-fixtures';
import { fileURLToPath } from 'node:url';

afterAll(cleanupTempDirs);

describe('slice acquisition plan starter', () => {
  it('chooses one of the six starters rolled by the bootstrap seed', async () => {
    const { catalog } = await loadProductionSaveContent();
    const manifest = readJson(
      fileURLToPath(new URL('../acceptance/manifest.json', import.meta.url)),
    );
    const roll = rollStarterCandidates(
      starterPoolFacts(catalog),
      catalog.natureIds,
      createSeededRandomSource(manifest.seeds.bootstrap),
    );
    const result = runCli('acquisition-plan', [
      '--content-dir',
      productionContentPath,
    ]);
    expect(result.status).toBe(0);
    const plan = JSON.parse(result.stdout).plan;
    expect(roll.candidates.map((candidate) => candidate.speciesId)).toContain(
      plan.starter.speciesId,
    );
  }, 420_000);
});
