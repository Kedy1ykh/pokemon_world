import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  cleanupTempDirs,
  copyProductionContent,
  editJson,
  expectIssue,
  expectStructuredIssues,
  productionContentPath,
  runCli,
} from './support/content-fixtures';

afterEach(cleanupTempDirs);

function validate(contentDir: string) {
  const result = runCli('validate', ['--content-dir', contentDir]);
  return { result, report: JSON.parse(result.stdout) };
}

describe('M0 validation gate report', () => {
  it('reports the full accepted count contract', () => {
    const { result, report } = validate(productionContentPath);
    expect(result.status).toBe(0);
    expect(result.stderr).not.toContain('Error');
    expect(report).toMatchObject({
      ok: true,
      scope: 'production',
      issues: [],
      counts: {
        species: 1025,
        forms: 1143,
        defaultForms: 1025,
        regionalForms: 58,
        persistentForms: 41,
        battleForms: 19,
        variantFlags: 99,
        uniqueSpecies: 94,
        perSaveAlternatives: 4,
        dualRouteUniqueSpecies: 6,
        moves: 778,
        abilities: 295,
        items: 600,
        itemEconomyRows: 600,
        heldItems: 204,
        obtainableHeldItems: 198,
        balls: 23,
        tms: 277,
        evolutionItems: 46,
        formChangeItems: 13,
        mints: 21,
        evolutionOutcomes: 522,
        evolutionGraphEdges: 522,
        natures: 25,
        types: 18,
        typeChartRows: 18,
        typeChartCells: 324,
        wildEntries: 487,
        zoneAppearances: 833,
        glasshouseExhibits: 8,
        zones: 15,
        naturalHabitats: 25,
        starterPool: 312,
        legendarySpecies: 71,
        mythicalSpecies: 23,
        ultraBeastSpecies: 11,
        nonLegendaryParadoxSpecies: 20,
        legendaryAndParadoxSpecies: 2,
        ordinarySpecies: 900,
        babySpecies: 19,
        learnsetMoves: 778,
        learnsetTms: 277,
        learnsetReminderCovered: 766,
        learnsetMachineOnly: 12,
        wildForms: 34,
        regionalWildForms: 26,
        persistentWildForms: 8,
      },
    });
    expect(report.contentVersion).toMatch(/^sha256-[0-9a-f]{64}$/);
  });

  it('fails structurally when an item-economy row is missing', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'design/item-economy.json'), (value) => {
      const index = value.records.findIndex(
        (record: any) => record.itemId === 'leftovers',
      );
      expect(index).toBeGreaterThanOrEqual(0);
      value.records.splice(index, 1);
    });
    const { result, report } = validate(contentDir);
    expect(result.status).toBe(1);
    expectIssue(report, 'ITEM-ECONOMY-MISSING', 'design/item-economy.json.records.leftovers');
    expectIssue(report, 'CONTENT-COUNT-ITEM-ECONOMY', 'design/item-economy.json.records');
    expectStructuredIssues(report);
  });

  it('fails structurally when an accepted per-save limit row is missing', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'design/limits.json'), (value) => {
      const index = value.records.findIndex(
        (record: any) => record.id === 'master-ball',
      );
      expect(index).toBeGreaterThanOrEqual(0);
      value.records.splice(index, 1);
    });
    const { result, report } = validate(contentDir);
    expect(result.status).toBe(1);
    expectIssue(report, 'LIMIT-ITEM-MISSING', 'design/limits.json.records');
    expectIssue(report, 'LIMIT-COUNT', 'design/limits.json.records');
    expectStructuredIssues(report);
  });

  it('fails structurally when a species classification count drifts', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'canonical/species/gen-01.json'), (value) => {
      expect(value.records.mewtwo).toBeDefined();
      value.records.mewtwo.isLegendary = false;
    });
    const { result, report } = validate(contentDir);
    expect(result.status).toBe(1);
    expectIssue(report, 'SPECIES-COUNT-LEGENDARY', 'canonical/species.records');
    expectIssue(report, 'SPECIES-COUNT-ORDINARY', 'canonical/species.records');
    expectStructuredIssues(report);
  });

  it('fails structurally when the unique-species fact count drifts', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'canonical/species/gen-01.json'), (value) => {
      expect(value.records.mew).toBeDefined();
      value.records.mew.isMythical = false;
    });
    const { result, report } = validate(contentDir);
    expect(result.status).toBe(1);
    expectIssue(report, 'UNIQUE-COUNT-SPECIES', 'design/forms.json.records');
    expectIssue(report, 'SPECIES-COUNT-MYTHICAL', 'canonical/species.records');
    expectStructuredIssues(report);
  });

  it('fails structurally when an item role group drifts', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'design/items.json'), (value) => {
      const leftovers = value.records.find(
        (record: any) => record.id === 'leftovers',
      );
      expect(leftovers).toBeDefined();
      leftovers.roles = ['evolution'];
    });
    const { result, report } = validate(contentDir);
    expect(result.status).toBe(1);
    expectIssue(report, 'ITEM-COUNT-HELD', 'design/items.json.records');
    expectIssue(report, 'ITEM-COUNT-EVOLUTION', 'design/items.json.records');
    expectStructuredIssues(report);
  });
});
