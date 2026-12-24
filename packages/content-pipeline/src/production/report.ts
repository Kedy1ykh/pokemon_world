import {
  buildValidationReport,
  type ValidationIssue,
  type ValidationReport,
} from '@pokeworld/core';

export interface ProductionCounts {
  types?: number;
  typeChartRows?: number;
  typeChartCells?: number;
  natures?: number;
  moves?: number;
  abilities?: number;
  species?: number;
  forms?: number;
  defaultForms?: number;
  regionalForms?: number;
  persistentForms?: number;
  battleForms?: number;
  legendarySpecies?: number;
  mythicalSpecies?: number;
  ultraBeastSpecies?: number;
  nonLegendaryParadoxSpecies?: number;
  legendaryAndParadoxSpecies?: number;
  ordinarySpecies?: number;
  babySpecies?: number;
  learnsets?: number;
  learnsetMoves?: number;
  learnsetTms?: number;
  learnsetReminderCovered?: number;
  learnsetMachineOnly?: number;
  evolutionOutcomes?: number;
  evolutionGraphEdges?: number;
  items?: number;
  itemEconomyRows?: number;
  heldItems?: number;
  obtainableHeldItems?: number;
  balls?: number;
  tms?: number;
  evolutionItems?: number;
  formChangeItems?: number;
  mints?: number;
  battleRules?: number;
  habitats?: number;
  naturalHabitats?: number;
  zones?: number;
  wildEntries?: number;
  wildForms?: number;
  regionalWildForms?: number;
  persistentWildForms?: number;
  zoneAppearances?: number;
  glasshouseExhibits?: number;
  starterPool?: number;
  limits?: number;
  uniqueSpecies?: number;
  variantFlags?: number;
  perSaveAlternatives?: number;
  dualRouteUniqueSpecies?: number;
  rejections?: number;
  quests?: number;
  cast?: number;
  flags?: number;
  dialogue?: number;
  discoveries?: number;
  interactions?: number;
  assets?: number;
}

export interface ProductionReport extends ValidationReport {
  scope: 'production';
  counts: ProductionCounts;
  contentVersion?: string;
}

export function productionReport(
  issues: readonly ValidationIssue[],
  counts: ProductionCounts,
  contentVersion?: string,
): ProductionReport {
  const base = buildValidationReport(issues);
  const report: ProductionReport = {
    ok: base.ok,
    scope: 'production',
    issues: base.issues,
    counts,
  };
  if (contentVersion !== undefined) report.contentVersion = contentVersion;
  return report;
}

export interface FetchReport {
  ok: boolean;
  scope: 'upstream-fetch';
  files: number;
  issues: ValidationIssue[];
}
