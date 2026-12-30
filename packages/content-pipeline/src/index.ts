export {
  FIXTURE_FAMILY_ID,
  FIXTURE_FAMILY_SCHEMA_VERSION,
  canonicalFixtureRecordSchema,
  fixtureBundlePlanSchema,
  fixtureDesignFileSchema,
  fixtureDesignSchema,
  fixtureLockSchema,
  fixtureOverrideSchema,
  fixtureOverridesFileSchema,
  fixtureRecordSchema,
  fixtureSnapshotSchema,
  type CanonicalFixtureRecord,
  type FixtureBundlePlan,
  type FixtureDesignFile,
  type FixtureLock,
  type FixtureOverride,
  type FixtureOverridesFile,
  type FixtureRecord,
  type FixtureSnapshot,
} from './fixtureFamily';
export {
  runFixturePipeline,
  type FixtureCounts,
  type FixturePipelineResult,
  type FixtureReport,
} from './pipeline';
export {
  runProductionValidation,
  runProductionM3Report,
  runProductionAcquisitionPlan,
  runProductionCoverage,
  runProductionHandlerCoverage,
  runProductionContentBuild,
  runProductionAssetCoverage,
  type ProductionContentOptions,
} from './production/content';
export {
  M3_CORPUS_SCHEMA_VERSION,
  deriveM3CorpusReport,
  emptyM3CorpusReport,
  type M3CorpusCategory,
  type M3CorpusCounts,
  type M3CorpusGap,
  type M3CorpusInput,
  type M3CorpusReport,
} from './production/m3Gate';
export {
  buildAcquisitionPlannerInput,
  deriveBootstrapStarterChoice,
  deriveProductionAcquisitionPlan,
  readAcceptanceBootstrapSeed,
  validateRecordedAcquisitionPlan,
  validateRecordedAcquisitionPlanValue,
  type BootstrapStarterChoice,
  type ProductionAcquisitionPlanInput,
} from './production/acquisitionPlan';
export {
  ASSET_COVERAGE_SCHEMA_VERSION,
  type AssetContentResult,
  type AssetCoverageClassification,
  type AssetCoverageCounts,
  type AssetCoverageForm,
  type AssetCoverageGaps,
  type AssetCoverageReport,
  type AssetCoverageScope,
  type AssetCoverageSlot,
  type AssetCoverageSlotRecord,
  type AssetCoverageSlotSummary,
  type AssetCoverageStarter,
  type AssetCoverageState,
  type AssetCoverageSummary,
  type AssetRequiredScopeOverride,
} from './production/assets';
export { runProductionFetch } from './production/fetch';
export {
  loadQuestContent,
  referenceCatalogFromFamilies,
  validateQuestManifestPlacement,
  type QuestContentResult,
  type QuestCorpusExpectations,
  type QuestCounts,
  type QuestReferenceCatalog,
  type QuestValidationOptions,
} from './production/quests';
export { runProductionImport, type ProductionImportResult } from './production/importBaseTables';
export {
  productionReport,
  type AcquisitionPlanReport,
  type FetchReport,
  type HandlerCoverageReport,
  type ProductionCounts,
  type ProductionReport,
  type SliceCoverageReport,
} from './production/report';
export {
  deriveSliceCoverage,
  type SliceCoverageInput,
  type SliceCoverageResult,
} from './production/sliceCoverage';
export {
  deriveHandlerCoverage,
  HANDLER_COVERAGE_SCHEMA_VERSION,
  HANDLER_COVERAGE_SCOPES,
  type DeclarativeMoveBehavior,
  type HandlerCoverage,
  type HandlerCoverageCounts,
  type HandlerCoverageEntry,
  type HandlerCoverageInput,
  type HandlerCoverageResult,
  type HandlerCoverageScope,
  type HandlerScopeCoverage,
} from './production/handlerCoverage';
export type { FamilyRecords } from './production/familyRecords';
