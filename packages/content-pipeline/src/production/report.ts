import {
  buildValidationReport,
  type AcquisitionPlan,
  type SliceCoverage,
  type ValidationIssue,
  type ValidationReport,
} from '@pokeworld/core';
import type { HandlerCoverage } from './handlerCoverage';
import type { M3CorpusReport } from './m3Gate';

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
  sliceWildEntries?: number;
  sliceStarterSpecies?: number;
  sliceSpecies?: number;
  sliceForms?: number;
  sliceMoves?: number;
  sliceAbilities?: number;
  sliceItems?: number;
  sliceBalls?: number;
  sliceEvolutionOutcomes?: number;
  sliceMoveHandlers?: number;
  sliceAbilityHandlers?: number;
  sliceItemHandlers?: number;
  sliceHandlersDeclaredM2?: number;
  sliceHandlersUndeclared?: number;
  sliceHandlersUnimplemented?: number;
  slicePendingRoots?: number;
  acquisitionPlanSteps?: number;
  acquisitionPlanSpecies?: number;
  acquisitionPlanVariantFlags?: number;
  acquisitionPlanQuests?: number;
  moveHandlers?: number;
  declarativeMoves?: number;
  abilityHandlers?: number;
  inertAbilities?: number;
  heldItemHandlers?: number;
  ballHandlers?: number;
  battleUseItems?: number;
  handlersInScope?: number;
  handlersDeclared?: number;
  handlersImplemented?: number;
  handlersUndeclared?: number;
  handlersUnimplemented?: number;
  declaredUnimplemented?: number;
  assets?: number;
  maps?: number;
  shops?: number;
  fieldTasks?: number;
  gyms?: number;
  rivalBattles?: number;
  league?: number;
  trainerClasses?: number;
  trainerRosters?: number;
  trainerPlacements?: number;
  worldIndexMaps?: number;
}

export interface ProductionReport extends ValidationReport {
  scope: 'production';
  counts: ProductionCounts;
  contentVersion?: string;
  /** Present on a cumulative M2 gate report: the full derived handler scope. */
  handlerCoverage?: HandlerCoverage;
  /** Present on an M3 gate or M3 report: the full-corpus content gaps. */
  m3Corpus?: M3CorpusReport;
}

export interface SliceCoverageReport extends ValidationReport {
  scope: 'slice-coverage';
  coverage: SliceCoverage | null;
  counts: ProductionCounts;
}

export interface AcquisitionPlanReport extends ValidationReport {
  scope: 'acquisition-plan';
  plan: AcquisitionPlan | null;
  planHash: string | null;
  contentVersion?: string;
  counts: ProductionCounts;
}

export interface HandlerCoverageReport extends ValidationReport {
  scope: 'handler-coverage';
  coverage: HandlerCoverage | null;
  counts: ProductionCounts;
}

export function productionReport(
  issues: readonly ValidationIssue[],
  counts: ProductionCounts,
  contentVersion?: string,
  handlerCoverage?: HandlerCoverage,
  m3Corpus?: M3CorpusReport,
): ProductionReport {
  const base = buildValidationReport(issues);
  const report: ProductionReport = {
    ok: base.ok,
    scope: 'production',
    issues: base.issues,
    counts,
  };
  if (contentVersion !== undefined) report.contentVersion = contentVersion;
  if (handlerCoverage !== undefined) report.handlerCoverage = handlerCoverage;
  if (m3Corpus !== undefined) report.m3Corpus = m3Corpus;
  return report;
}

export interface FetchReport {
  ok: boolean;
  scope: 'upstream-fetch';
  files: number;
  issues: ValidationIssue[];
}
