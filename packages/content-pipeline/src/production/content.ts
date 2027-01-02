import { existsSync, readdirSync } from 'node:fs';
import { copyFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { z } from 'zod';
import {
  ABILITY_FAMILY_ID,
  ASSETS_FAMILY_ID,
  BASE_TABLE_FAMILY_IDS,
  BATTLE_RULES_ID,
  CONTENT_FORMAT_VERSION,
  CONTENT_INDEX_SCHEMA_VERSION,
  EVOLUTION_FAMILY_ID,
  EVOLUTION_GRAPH_FAMILY_ID,
  FORM_INDEX_FAMILY_ID,
  FORM_FAMILY_ID,
  GLASSHOUSE_EXHIBIT_FAMILY_ID,
  HABITAT_FAMILY_ID,
  HANDLER_IMPLEMENTATION_REGISTRY,
  HANDLER_REGISTRY,
  ITEM_ECONOMY_FAMILY_ID,
  ITEM_FAMILY_ID,
  LEARNSET_FAMILY_ID,
  LEARNSET_METHOD_IDS,
  LIMITS_FAMILY_ID,
  MAPS_FAMILY_ID,
  MAP_INDEX_FAMILY_ID,
  MAP_MAX_GZIP_BYTES,
  MOVE_FAMILY_ID,
  PRODUCTION_QUEST_HANDLER_REGISTRY,
  QUEST_FAMILY_IDS,
  SPECIES_INDEX_FAMILY_ID,
  SPECIES_FAMILY_ID,
  STARTERS_FAMILY_ID,
  STARTER_SELECTION_FAMILY_ID,
  STARTER_SELECTION_RECORD_ID,
  TYPE_IDS,
  UNIQUE_SPECIES_FAMILY_ID,
  VARIANT_FORMS_FAMILY_ID,
  WILD_ENTRY_FAMILY_ID,
  WORLD_INDEX_FAMILY_ID,
  ZONE_APPEARANCE_FAMILY_ID,
  ZONE_FAMILY_ID,
  abilityRecordSchema,
  assetEntrySchema,
  assetPartitionOf,
  battleRulesSchema,
  buildValidationReport,
  canonicalEvolutionGraphRecordSchema,
  canonicalJson,
  computeContentVersion,
  contentHashDigest,
  formRecordSchema,
  formIndexRecordSchema,
  formRuntimeRecordSchema,
  itemRecordSchema,
  learnsetRecordSchema,
  moveRecordSchema,
  natureSchema,
  saveLimitRecordSchema,
  sha256Hex,
  speciesIndexRecordSchema,
  speciesRecordSchema,
  starterPoolEntrySchema,
  starterSelectionRecordSchema,
  typeChartRowSchema,
  typeRecordSchema,
  uniqueSpeciesFactSchema,
  utf8ByteLength,
  validateContentManifest,
  variantFormFactSchema,
  validationIssue,
  type ContentChunk,
  type ContentFamily,
  type ContentManifest,
  type ContentManifestBody,
  type AcquisitionPlanResult,
  type FormDesignRule,
  type FormRecord,
  type HandlerImplementationRegistry,
  type ItemEconomyRecord,
  type ItemRecord,
  type LearnsetRecord,
  type MoveRecord,
  type QuestHandlerDeclaration,
  type SliceCoverage,
  type SpeciesRecord,
  type StarterSelectionConfig,
  type ValidationIssue,
} from '@pokeworld/core';
import { validateUpstreamLock } from './baseSources';
import { validateAbilitiesRequiredFiles } from './importAbilities';
import { validateItemsRequiredFiles } from './importItems';
import { validateLearnsetRequiredFiles } from './importLearnsets';
import { validateMovesRequiredFiles } from './importMoves';
import { validateSpeciesRequiredFiles } from './importSpecies';
import { appendPath, compareRecordIds, deepEqual, loadJsonFile } from './json';
import {
  loadEncounterDesign,
  validateEncounterFacts,
} from './encounters';
import { validateEvolutionFacts } from './evolutions';
import { compareRejections, rejectionCounts } from './rejections';
import {
  productionReport,
  type AcquisitionPlanReport,
  type HandlerCoverageReport,
  type ProductionCounts,
  type ProductionReport,
  type SliceCoverageReport,
} from './report';
import { validateScopeAllowlist } from './scope';
import {
  abilitiesDesignFileSchema,
  battleRulesDesignFileSchema,
  canonicalAbilitiesFileSchema,
  canonicalEvolutionFactsFileSchema,
  canonicalEvolutionGraphFileSchema,
  canonicalFormsFileSchema,
  canonicalItemsFileSchema,
  canonicalLearnsetsFileSchema,
  canonicalMovesFileSchema,
  canonicalNaturesFileSchema,
  canonicalSpeciesFileSchema,
  canonicalTypeChartFileSchema,
  canonicalTypesFileSchema,
  crosswalkItemsFileSchema,
  crosswalkLearnsetsFileSchema,
  crosswalkMovesFileSchema,
  crosswalkAbilitiesFileSchema,
  crosswalkFormsFileSchema,
  crosswalkNaturesFileSchema,
  crosswalkSpeciesFileSchema,
  crosswalkTypesFileSchema,
  evolutionsDesignFileSchema,
  formsDesignFileSchema,
  itemEconomyDesignFileSchema,
  itemsDesignFileSchema,
  limitsDesignFileSchema,
  m1GateConfigFileSchema,
  m2GateConfigFileSchema,
  m3GateConfigFileSchema,
  movesDesignFileSchema,
  overridesFileSchema,
  rejectionReportSchema,
  rosterDesignFileSchema,
  sliceDesignFileSchema,
  startersDesignFileSchema,
  typesDesignFileSchema,
  type AbilitiesDesignFile,
  type CanonicalEvolutionFactsFile,
  type EvolutionsDesignFile,
  type FormsDesignFile,
  type ItemEconomyDesignFile,
  type ItemsDesignFile,
  type LimitsDesignFile,
  type M1GateConfigFile,
  type M2GateConfigFile,
  type M3GateConfigFile,
  type MovesDesignFile,
  type Override,
  type RejectionReport,
  type RosterDesignFile,
  type SliceDesignFile,
  type StartersDesignFile,
  type TypesDesignFile,
} from './schemas';
import { UPSTREAM_LOCK_FILE, upstreamLockSchema } from './upstream';
import type { FamilyRecords } from './familyRecords';
import {
  loadQuestContent,
  referenceCatalogFromFamilies,
  validateQuestManifestPlacement,
  type QuestCorpusExpectations,
  type QuestReferenceCatalog,
} from './quests';
import { validateLimitFacts } from './limits';
import {
  emptyAssetCoverageReport,
  loadAssetContent,
  renderAssetCredits,
  renderOflNotices,
  type AssetCoverageReport,
  type AssetRequiredScopeOverride,
} from './assets';
import { loadMapContent } from './maps';
import {
  loadServicesContent,
  validateServiceBindings,
} from './services';
import { loadGymsContent, validateGymBindings } from './gyms';
import {
  loadTrainersContent,
  validateTrainerPlacements,
} from './trainers';
import { loadRivalsContent, validateRivalBindings } from './rivals';
import { loadLeagueContent, validateLeagueBindings } from './league';
import { validateM1GatePin, validateM2GatePin, validateStarterFacts } from './starters';
import { deriveSliceCoverage } from './sliceCoverage';
import { deriveHandlerCoverage, type HandlerCoverage } from './handlerCoverage';
import {
  deriveM3CorpusReport,
  emptyM3CorpusReport,
  type M3CorpusReport,
} from './m3Gate';
import {
  deriveBootstrapStarterChoice,
  deriveProductionAcquisitionPlan,
  readAcceptanceBootstrapSeed,
  validateRecordedAcquisitionPlan,
  validateRecordedAcquisitionPlanValue,
  type ProductionAcquisitionPlanTarget,
} from './acquisitionPlan';
import {
  buildUniquenessFamilies,
  validateUniquenessFacts,
} from './uniqueness';

const EXPECTED_TYPE_IDS = [...TYPE_IDS].sort(compareRecordIds);
const EXPECTED_NATURE_IDS = [
  'adamant',
  'bashful',
  'bold',
  'brave',
  'calm',
  'careful',
  'docile',
  'gentle',
  'hardy',
  'hasty',
  'impish',
  'jolly',
  'lax',
  'lonely',
  'mild',
  'modest',
  'naive',
  'naughty',
  'quiet',
  'quirky',
  'rash',
  'relaxed',
  'sassy',
  'serious',
  'timid',
];
const EXPECTED_MOVE_COUNT = 778;
const EXPECTED_LEARNSET_MOVE_COUNT = 778;
const EXPECTED_LEARNSET_TM_COUNT = 277;
const EXPECTED_LEARNSET_REMINDER_COUNT = 766;
const EXPECTED_LEARNSET_MACHINE_ONLY_COUNT = 12;
const EXPECTED_LEARNSET_FORM_GENERATION_COUNTS: Readonly<Record<number, number>> = {
  7: 55,
  8: 269,
  9: 819,
};
const EXPECTED_ABILITY_COUNT = 295;
const EXPECTED_SPECIES_COUNT = 1025;
const EXPECTED_FORM_COUNT = 1143;
const EXPECTED_FORM_KIND_COUNTS = {
  default: 1025,
  regional: 58,
  persistent: 41,
  battle: 19,
} as const;
const EXPECTED_VARIANT_FLAG_COUNT = 99;
const EXPECTED_PER_SAVE_ALTERNATIVE_COUNT = 4;
const EXPECTED_CLASSIFICATION_COUNTS = {
  legendary: 71,
  mythical: 23,
  ultraBeast: 11,
  nonLegendaryParadox: 20,
  legendaryAndParadox: 2,
  ordinary: 900,
  baby: 19,
} as const;
const EXPECTED_ITEM_COUNT = 600;
const EXPECTED_ITEM_COUNT_CONTRACT = {
  held: 204,
  obtainableHeld: 198,
  balls: 23,
  tms: 277,
  evolution: 46,
  formChange: 13,
  mints: 21,
} as const;
const EXCLUDED_MOVE_IDS = [
  'aromatic-mist',
  'celebrate',
  'coaching',
  'dragon-cheer',
  'frustration',
  'hail',
  'happy-hour',
  'helping-hand',
  'hidden-power',
  'return',
  'tera-blast',
] as const;

interface CanonicalFamilyDefinition {
  family: string;
  files: readonly string[];
  envelopeSchema: z.ZodTypeAny;
  recordSchema: z.ZodTypeAny;
  crosswalk?: {
    file: string;
    schema: z.ZodTypeAny;
    requiredSources: readonly string[];
  };
}

function canonicalGenerationFiles(family: string): readonly string[] {
  return Array.from(
    { length: 9 },
    (_, index) => `canonical/${family}/gen-${String(index + 1).padStart(2, '0')}.json`,
  );
}

const CANONICAL_FAMILIES: readonly CanonicalFamilyDefinition[] = [
  {
    family: BASE_TABLE_FAMILY_IDS.types,
    files: ['canonical/types.json'],
    envelopeSchema: canonicalTypesFileSchema,
    recordSchema: typeRecordSchema,
    crosswalk: {
      file: 'crosswalk/types.json',
      schema: crosswalkTypesFileSchema,
      requiredSources: ['pokeapi', 'showdown'],
    },
  },
  {
    family: BASE_TABLE_FAMILY_IDS.typeChart,
    files: ['canonical/type-chart.json'],
    envelopeSchema: canonicalTypeChartFileSchema,
    recordSchema: typeChartRowSchema,
  },
  {
    family: BASE_TABLE_FAMILY_IDS.natures,
    files: ['canonical/natures.json'],
    envelopeSchema: canonicalNaturesFileSchema,
    recordSchema: natureSchema,
    crosswalk: {
      file: 'crosswalk/natures.json',
      schema: crosswalkNaturesFileSchema,
      requiredSources: ['showdown'],
    },
  },
  {
    family: MOVE_FAMILY_ID,
    files: ['canonical/moves.json'],
    envelopeSchema: canonicalMovesFileSchema,
    recordSchema: moveRecordSchema,
    crosswalk: {
      file: 'crosswalk/moves.json',
      schema: crosswalkMovesFileSchema,
      requiredSources: ['pokeapi', 'showdown'],
    },
  },
  {
    family: ABILITY_FAMILY_ID,
    files: ['canonical/abilities.json'],
    envelopeSchema: canonicalAbilitiesFileSchema,
    recordSchema: abilityRecordSchema,
    crosswalk: {
      file: 'crosswalk/abilities.json',
      schema: crosswalkAbilitiesFileSchema,
      requiredSources: ['pokeapi', 'showdown'],
    },
  },
  {
    family: SPECIES_FAMILY_ID,
    files: canonicalGenerationFiles('species'),
    envelopeSchema: canonicalSpeciesFileSchema,
    recordSchema: speciesRecordSchema,
    crosswalk: {
      file: 'crosswalk/species.json',
      schema: crosswalkSpeciesFileSchema,
      requiredSources: ['pokeapi', 'showdown'],
    },
  },
  {
    family: FORM_FAMILY_ID,
    files: canonicalGenerationFiles('forms'),
    envelopeSchema: canonicalFormsFileSchema,
    recordSchema: formRecordSchema,
    crosswalk: {
      file: 'crosswalk/forms.json',
      schema: crosswalkFormsFileSchema,
      requiredSources: ['showdown'],
    },
  },
  {
    family: EVOLUTION_GRAPH_FAMILY_ID,
    files: ['canonical/evolution-graph.json'],
    envelopeSchema: canonicalEvolutionGraphFileSchema,
    recordSchema: canonicalEvolutionGraphRecordSchema,
  },
  {
    family: LEARNSET_FAMILY_ID,
    files: canonicalGenerationFiles('learnsets'),
    envelopeSchema: canonicalLearnsetsFileSchema,
    recordSchema: learnsetRecordSchema,
    crosswalk: {
      file: 'crosswalk/learnsets.json',
      schema: crosswalkLearnsetsFileSchema,
      requiredSources: ['showdown'],
    },
  },
  {
    family: ITEM_FAMILY_ID,
    files: ['canonical/items.json'],
    envelopeSchema: canonicalItemsFileSchema,
    recordSchema: itemRecordSchema,
    crosswalk: {
      file: 'crosswalk/items.json',
      schema: crosswalkItemsFileSchema,
      requiredSources: [],
    },
  },
];

interface LoadedProductionContent {
  issues: ValidationIssue[];
  counts: ProductionCounts;
  families: Map<string, FamilyRecords>;
  designTypes: TypesDesignFile | null;
  designMoves: MovesDesignFile | null;
  designAbilities: AbilitiesDesignFile | null;
  designRoster: RosterDesignFile | null;
  designForms: FormsDesignFile | null;
  designItems: ItemsDesignFile | null;
  designItemEconomy: ItemEconomyDesignFile | null;
  designEvolutions: EvolutionsDesignFile | null;
  designStarters: StartersDesignFile | null;
  designM1Gate: M1GateConfigFile | null;
  designM2Gate: M2GateConfigFile | null;
  designM3Gate: M3GateConfigFile | null;
  designLimits: LimitsDesignFile | null;
  designSlice: SliceDesignFile | null;
  sliceCoverage: SliceCoverage | null;
  handlerCoverage: HandlerCoverage | null;
  assetCoverage: AssetCoverageReport | null;
  assetFixedRequiredSlots: { art: string[]; audio: string[] } | null;
  m3Corpus: M3CorpusReport | null;
}

interface BundlePlan {
  manifest: ContentManifest;
  files: Map<string, string>;
  contentVersion: string;
}

function isWholeRecordPath(fieldPath: string): boolean {
  return fieldPath === '' || fieldPath === '$' || fieldPath === '*' || fieldPath === '.';
}

function isDesignPath(fieldPath: string): boolean {
  return fieldPath === 'design' || fieldPath.startsWith('design.');
}

function overridePathSegments(fieldPath: string): string[] | null {
  const segments = fieldPath.split('.');
  for (const segment of segments) {
    if (
      segment.length === 0 ||
      segment === '__proto__' ||
      segment === 'prototype' ||
      segment === 'constructor'
    ) {
      return null;
    }
  }
  return segments;
}

function applyOverrides(
  contentDir: string,
  canonical: Map<string, FamilyRecords>,
  issues: ValidationIssue[],
): void {
  const overridesDir = path.join(contentDir, 'overrides');
  let names: string[] = [];
  try {
    names = readdirSync(overridesDir)
      .filter((name) => name.endsWith('.json'))
      .sort(compareRecordIds);
  } catch {
    names = [];
  }
  for (const name of names) {
    const location = `overrides/${name}`;
    const parsed = loadJsonFile({
      filePath: path.join(overridesDir, name),
      location,
      schema: overridesFileSchema,
      schemaCode: 'CONTENT-OVERRIDE-SCHEMA',
      issues,
    });
    if (!parsed) continue;
    const expectedFamily = name.slice(0, -'.json'.length);
    if (parsed.family !== expectedFamily) {
      issues.push(
        validationIssue(
          'CONTENT-OVERRIDE-FAMILY',
          `${location}.family`,
          `Override file family "${parsed.family}" must match its file name.`,
          expectedFamily,
          parsed.family,
        ),
      );
      continue;
    }
    const definition = CANONICAL_FAMILIES.find(
      (candidate) => candidate.family === parsed.family,
    );
    const target = canonical.get(parsed.family);
    if (!definition || !target) {
      issues.push(
        validationIssue(
          'CONTENT-OVERRIDE-FAMILY',
          `${location}.family`,
          `Override family "${parsed.family}" is not a canonical family.`,
          CANONICAL_FAMILIES.map((candidate) => candidate.family),
          parsed.family,
        ),
      );
      continue;
    }
    const seen = new Set<string>();
    parsed.overrides.forEach((override: Override, index: number) => {
      const overrideLocation = `${location}.overrides[${index}]`;
      if (isWholeRecordPath(override.path)) {
        issues.push(
          validationIssue(
            'CONTENT-OVERRIDE-WHOLE-RECORD',
            overrideLocation,
            'Whole-record replacement is not supported; an override must name one field path.',
            'one field path',
            override.path,
          ),
        );
        return;
      }
      if (isDesignPath(override.path)) {
        issues.push(
          validationIssue(
            'CONTENT-OVERRIDE-DESIGN-FIELD',
            overrideLocation,
            'Design fields cannot be overridden.',
            'a canonical field path',
            override.path,
          ),
        );
        return;
      }
      const key = `${override.entity}\u0000${override.path}`;
      if (seen.has(key)) {
        issues.push(
          validationIssue(
            'CONTENT-OVERRIDE-DUPLICATE',
            overrideLocation,
            `Duplicate override for entity "${override.entity}" and path "${override.path}".`,
            'one override per entity and field path',
            `${override.entity}.${override.path}`,
          ),
        );
        return;
      }
      seen.add(key);

      const record = target.records[override.entity];
      if (!record) {
        issues.push(
          validationIssue(
            'CONTENT-OVERRIDE-TARGET',
            overrideLocation,
            `Override targets unknown entity "${override.entity}" in family "${parsed.family}".`,
            'an existing canonical record',
            override.entity,
          ),
        );
        return;
      }
      const segments = overridePathSegments(override.path);
      if (!segments) {
        issues.push(
          validationIssue(
            'CONTENT-OVERRIDE-PATH',
            overrideLocation,
            `Override path "${override.path}" is not a valid field path.`,
            'a dot-separated field path without empty or reserved segments',
            override.path,
          ),
        );
        return;
      }
      let container: Record<string, unknown> = record;
      for (const segment of segments.slice(0, -1)) {
        const next = container[segment];
        if (typeof next !== 'object' || next === null || Array.isArray(next)) {
          issues.push(
            validationIssue(
              'CONTENT-OVERRIDE-PATH',
              overrideLocation,
              `Override path "${override.path}" does not resolve through an object field.`,
              'an existing object field',
              segment,
            ),
          );
          return;
        }
        container = next as Record<string, unknown>;
      }
      const leaf = segments[segments.length - 1]!;
      const hasLeaf = Object.prototype.hasOwnProperty.call(container, leaf);
      if (override.operation === 'set') {
        if (hasLeaf && deepEqual(container[leaf], override.value)) {
          issues.push(
            validationIssue(
              'CONTENT-OVERRIDE-STALE',
              overrideLocation,
              `Override for "${override.entity}.${override.path}" no longer changes the imported value.`,
              'a value different from the canonical value',
              override.value,
            ),
          );
          return;
        }
        container[leaf] = override.value;
      } else {
        if (!hasLeaf) {
          issues.push(
            validationIssue(
              'CONTENT-OVERRIDE-STALE',
              overrideLocation,
              `Override for "${override.entity}.${override.path}" removes a field that is already absent.`,
              'an existing canonical field',
              undefined,
            ),
          );
          return;
        }
        delete container[leaf];
      }
      const revalidated = definition.recordSchema.safeParse(record);
      if (!revalidated.success) {
        for (const issue of revalidated.error.issues) {
          issues.push(
            validationIssue(
              'CONTENT-OVERRIDE-VALUE',
              appendPath(overrideLocation, issue.path),
              `Override produced an invalid value: ${issue.message}`,
            ),
          );
        }
      }
    });
  }
}

function loadCanonicalFamilies(
  contentDir: string,
  issues: ValidationIssue[],
): {
  families: Map<string, FamilyRecords>;
  recordSources: Map<string, string>;
  recordGenerations: Map<string, number>;
} {
  const canonical = new Map<string, FamilyRecords>();
  const recordSources = new Map<string, string>();
  const recordGenerations = new Map<string, number>();
  for (const definition of CANONICAL_FAMILIES) {
    let familyRecords: Record<string, Record<string, unknown>> | null = null;
    let schemaVersion: number | null = null;
    for (const relativeFile of definition.files) {
      const parsed = loadJsonFile({
        filePath: path.join(contentDir, relativeFile),
        location: relativeFile,
        schema: definition.envelopeSchema,
        schemaCode: 'CONTENT-SCHEMA',
        issues,
      });
      if (!parsed) continue;
      const familyFile = parsed as {
        schemaVersion: number;
        generation?: number;
        records: Record<string, Record<string, unknown>>;
      };
      if (schemaVersion === null) schemaVersion = familyFile.schemaVersion;
      if (familyRecords === null) {
        familyRecords = {};
      } else if (familyFile.schemaVersion !== schemaVersion) {
        issues.push(
          validationIssue(
            'CONTENT-SCHEMA',
            `${relativeFile}.schemaVersion`,
            `Canonical family "${definition.family}" files must share a schema version.`,
            schemaVersion,
            familyFile.schemaVersion,
          ),
        );
      }
      for (const [id, record] of Object.entries(familyFile.records)) {
        const identityField = definition.family === FORM_FAMILY_ID ? 'key' : 'id';
        if (record[identityField] !== id) {
          issues.push(
            validationIssue(
              'CONTENT-SCHEMA',
              `${relativeFile}.records.${id}.${identityField}`,
              `Record key "${id}" does not match its stored id.`,
              id,
              record[identityField],
            ),
          );
        }
        const sourceKey = `${definition.family}\u0000${id}`;
        if (familyRecords[id] !== undefined) {
          issues.push(
            validationIssue(
              'CONTENT-DUPLICATE-RECORD',
              `${relativeFile}.records.${id}`,
              `Duplicate ${definition.family} record "${id}".`,
              'one record per id across canonical files',
              id,
            ),
          );
          if (definition.family === FORM_FAMILY_ID) {
            issues.push(
              validationIssue(
                'LEARNSET-FORM-DUPLICATE',
                `${relativeFile}.records.${id}`,
                `Form "${id}" appears more than once across canonical form files.`,
                'one form record per key',
                id,
              ),
            );
          }
          continue;
        }
        familyRecords[id] = record;
        recordSources.set(sourceKey, relativeFile);
        if (typeof familyFile.generation === 'number') {
          recordGenerations.set(sourceKey, familyFile.generation);
          if (
            definition.family === SPECIES_FAMILY_ID &&
            record.generation !== familyFile.generation
          ) {
            issues.push(
              validationIssue(
                'CANONICAL-GENERATION-MISMATCH',
                `${relativeFile}.records.${id}.generation`,
                `Species "${id}" is stored under generation ${familyFile.generation} but declares generation ${String(record.generation)}.`,
                familyFile.generation,
                record.generation,
              ),
            );
          }
        }
      }
    }
    if (familyRecords !== null && schemaVersion !== null) {
      canonical.set(definition.family, {
        schemaVersion,
        records: familyRecords,
      });
    }
  }

  const speciesRecords = canonical.get(SPECIES_FAMILY_ID)?.records ?? {};
  const formRecords = canonical.get(FORM_FAMILY_ID)?.records ?? {};
  for (const [id, form] of Object.entries(formRecords)) {
    const generation = recordGenerations.get(`${FORM_FAMILY_ID}\u0000${id}`);
    if (generation === undefined) continue;
    const species = speciesRecords[String(form.speciesId)];
    if (species === undefined) continue;
    if (species.generation !== generation) {
      const source = recordSources.get(`${FORM_FAMILY_ID}\u0000${id}`) ?? 'canonical/forms';
      issues.push(
        validationIssue(
          'CANONICAL-GENERATION-MISMATCH',
          `${source}.records.${id}.speciesId`,
          `Form "${id}" is stored under generation ${generation} but its species declares generation ${String(species.generation)}.`,
          species.generation,
          generation,
        ),
      );
    }
  }

  return { families: canonical, recordSources, recordGenerations };
}

function loadCanonicalEvolutionFacts(
  contentDir: string,
  issues: ValidationIssue[],
): CanonicalEvolutionFactsFile | null {
  const filePath = path.join(contentDir, 'canonical/evolutions.json');
  if (!existsSync(filePath)) {
    issues.push(
      validationIssue(
        'EVOLUTION-CANONICAL-MISSING',
        'canonical/evolutions.json',
        'The retained canonical evolution facts are required for provenance and cross-checking.',
      ),
    );
    return null;
  }
  return loadJsonFile({
    filePath,
    location: 'canonical/evolutions.json',
    schema: canonicalEvolutionFactsFileSchema,
    schemaCode: 'CONTENT-SCHEMA',
    issues,
  });
}

function loadDesign(
  contentDir: string,
  issues: ValidationIssue[],
): {
  designTypes: TypesDesignFile | null;
  designMoves: MovesDesignFile | null;
  designAbilities: AbilitiesDesignFile | null;
  designRoster: RosterDesignFile | null;
  designForms: FormsDesignFile | null;
  designItems: ItemsDesignFile | null;
  designItemEconomy: ItemEconomyDesignFile | null;
  designEvolutions: EvolutionsDesignFile | null;
  designStarters: StartersDesignFile | null;
  designM1Gate: M1GateConfigFile | null;
  designM2Gate: M2GateConfigFile | null;
  designM3Gate: M3GateConfigFile | null;
  designLimits: LimitsDesignFile | null;
  designSlice: SliceDesignFile | null;
  battleRulesFamily: FamilyRecords | null;
  itemEconomyFamily: FamilyRecords | null;
  startersFamily: FamilyRecords | null;
  starterSelectionFamily: FamilyRecords | null;
  limitsFamily: FamilyRecords | null;
} {
  const designTypes = loadJsonFile({
    filePath: path.join(contentDir, 'design/types.json'),
    location: 'design/types.json',
    schema: typesDesignFileSchema,
    schemaCode: 'CONTENT-SCHEMA',
    issues,
  });
  const designMoves = loadJsonFile({
    filePath: path.join(contentDir, 'design/moves.json'),
    location: 'design/moves.json',
    schema: movesDesignFileSchema,
    schemaCode: 'CONTENT-SCHEMA',
    issues,
  });
  const designAbilities = loadJsonFile({
    filePath: path.join(contentDir, 'design/abilities.json'),
    location: 'design/abilities.json',
    schema: abilitiesDesignFileSchema,
    schemaCode: 'CONTENT-SCHEMA',
    issues,
  });
  const designRoster = loadJsonFile({
    filePath: path.join(contentDir, 'design/roster.json'),
    location: 'design/roster.json',
    schema: rosterDesignFileSchema,
    schemaCode: 'CONTENT-SCHEMA',
    issues,
  });
  let designForms: FormsDesignFile | null = null;
  const designFormsPath = path.join(contentDir, 'design/forms.json');
  if (existsSync(designFormsPath)) {
    designForms = loadJsonFile({
      filePath: designFormsPath,
      location: 'design/forms.json',
      schema: formsDesignFileSchema,
      schemaCode: 'CONTENT-SCHEMA',
      issues,
    });
  } else {
    issues.push(
      validationIssue(
        'FORM-DESIGN-MISSING',
        'design/forms.json',
        'The design form rules file is required; it carries one rule for every admitted form.',
      ),
    );
  }
  const designItems = loadJsonFile({
    filePath: path.join(contentDir, 'design/items.json'),
    location: 'design/items.json',
    schema: itemsDesignFileSchema,
    schemaCode: 'CONTENT-SCHEMA',
    issues,
  });
  const designItemEconomy = loadJsonFile({
    filePath: path.join(contentDir, 'design/item-economy.json'),
    location: 'design/item-economy.json',
    schema: itemEconomyDesignFileSchema,
    schemaCode: 'CONTENT-SCHEMA',
    issues,
  });
  let designEvolutions: EvolutionsDesignFile | null = null;
  const designEvolutionsPath = path.join(contentDir, 'design/evolutions.json');
  if (existsSync(designEvolutionsPath)) {
    designEvolutions = loadJsonFile({
      filePath: designEvolutionsPath,
      location: 'design/evolutions.json',
      schema: evolutionsDesignFileSchema,
      schemaCode: 'CONTENT-SCHEMA',
      issues,
    });
  } else {
    issues.push(
      validationIssue(
        'EVOLUTION-DESIGN-MISSING',
        'design/evolutions.json',
        'The design evolution outcomes file is required; it carries the offline evolution table.',
      ),
    );
  }
  let designStarters: StartersDesignFile | null = null;
  const designStartersPath = path.join(contentDir, 'design/starters.json');
  if (existsSync(designStartersPath)) {
    designStarters = loadJsonFile({
      filePath: designStartersPath,
      location: 'design/starters.json',
      schema: startersDesignFileSchema,
      schemaCode: 'CONTENT-SCHEMA',
      issues,
    });
  } else {
    issues.push(
      validationIssue(
        'STARTER-DESIGN-MISSING',
        'design/starters.json',
        'The design starter pool file is required; it carries the 312-species pool and selection configuration.',
      ),
    );
  }
  let designLimits: LimitsDesignFile | null = null;
  const designLimitsPath = path.join(contentDir, 'design/limits.json');
  if (existsSync(designLimitsPath)) {
    designLimits = loadJsonFile({
      filePath: designLimitsPath,
      location: 'design/limits.json',
      schema: limitsDesignFileSchema,
      schemaCode: 'CONTENT-SCHEMA',
      issues,
    });
  } else {
    issues.push(
      validationIssue(
        'LIMIT-DESIGN-MISSING',
        'design/limits.json',
        'The design per-save limits file is required; it carries the named item limits and four form alternatives.',
      ),
    );
  }
  let designSlice: SliceDesignFile | null = null;
  const designSlicePath = path.join(contentDir, 'design/slice.json');
  if (existsSync(designSlicePath)) {
    designSlice = loadJsonFile({
      filePath: designSlicePath,
      location: 'design/slice.json',
      schema: sliceDesignFileSchema,
      schemaCode: 'CONTENT-SCHEMA',
      issues,
    });
  } else {
    issues.push(
      validationIssue(
        'SLICE-DESIGN-MISSING',
        'design/slice.json',
        'The design slice configuration is required; it names the zone, gym, quest, field-task, shop, starter-kit, and reward roots.',
      ),
    );
  }
  let designM1Gate: M1GateConfigFile | null = null;
  const m1GatePinPath = path.join(contentDir, 'design/m1-gate.json');
  if (existsSync(m1GatePinPath)) {
    designM1Gate = loadJsonFile({
      filePath: m1GatePinPath,
      location: 'design/m1-gate.json',
      schema: m1GateConfigFileSchema,
      schemaCode: 'CONTENT-SCHEMA',
      issues,
    });
  }
  let designM2Gate: M2GateConfigFile | null = null;
  const m2GatePinPath = path.join(contentDir, 'design/m2-gate.json');
  if (existsSync(m2GatePinPath)) {
    designM2Gate = loadJsonFile({
      filePath: m2GatePinPath,
      location: 'design/m2-gate.json',
      schema: m2GateConfigFileSchema,
      schemaCode: 'CONTENT-SCHEMA',
      issues,
    });
  }
  let designM3Gate: M3GateConfigFile | null = null;
  const m3GateConfigPath = path.join(contentDir, 'design/m3-gate.json');
  if (existsSync(m3GateConfigPath)) {
    designM3Gate = loadJsonFile({
      filePath: m3GateConfigPath,
      location: 'design/m3-gate.json',
      schema: m3GateConfigFileSchema,
      schemaCode: 'CONTENT-SCHEMA',
      issues,
    });
  }
  const battleRulesFile = loadJsonFile({
    filePath: path.join(contentDir, 'design/battle-rules.json'),
    location: 'design/battle-rules.json',
    schema: battleRulesDesignFileSchema,
    schemaCode: 'CONTENT-SCHEMA',
    issues,
  });
  let battleRulesFamily: FamilyRecords | null = null;
  if (battleRulesFile) {
    const records: Record<string, Record<string, unknown>> = {};
    battleRulesFile.records.forEach((record, index) => {
      if (records[record.id] !== undefined) {
        issues.push(
          validationIssue(
            'CONTENT-DUPLICATE-RECORD',
            `design/battle-rules.json.records[${index}].id`,
            `Duplicate battle-rules record "${record.id}".`,
            'unique record id',
            record.id,
          ),
        );
        return;
      }
      records[record.id] = record as unknown as Record<string, unknown>;
    });
    battleRulesFamily = {
      schemaVersion: battleRulesFile.schemaVersion,
      records,
    };
  }
  let itemEconomyFamily: FamilyRecords | null = null;
  if (designItemEconomy) {
    const records: Record<string, Record<string, unknown>> = {};
    designItemEconomy.records.forEach((record, index) => {
      if (records[record.itemId] !== undefined) {
        issues.push(
          validationIssue(
            'CONTENT-DUPLICATE-RECORD',
            `design/item-economy.json.records[${index}].itemId`,
            `Duplicate item-economy record "${record.itemId}".`,
            'unique item id',
            record.itemId,
          ),
        );
        return;
      }
      records[record.itemId] = record as unknown as Record<string, unknown>;
    });
    itemEconomyFamily = {
      schemaVersion: designItemEconomy.schemaVersion,
      records,
    };
  }
  let startersFamily: FamilyRecords | null = null;
  let starterSelectionFamily: FamilyRecords | null = null;
  if (designStarters) {
    const records: Record<string, Record<string, unknown>> = {};
    designStarters.records.forEach((record, index) => {
      if (records[record.id] !== undefined) {
        issues.push(
          validationIssue(
            'CONTENT-DUPLICATE-RECORD',
            `design/starters.json.records[${index}].id`,
            `Duplicate starter record "${record.id}".`,
            'unique species id',
            record.id,
          ),
        );
        return;
      }
      records[record.id] = record as unknown as Record<string, unknown>;
    });
    startersFamily = {
      schemaVersion: designStarters.schemaVersion,
      records,
    };
    starterSelectionFamily = {
      schemaVersion: designStarters.schemaVersion,
      records: {
        [STARTER_SELECTION_RECORD_ID]: {
          id: STARTER_SELECTION_RECORD_ID,
          selection: designStarters.selection,
        },
      },
    };
  }
  let limitsFamily: FamilyRecords | null = null;
  if (designLimits) {
    const records: Record<string, Record<string, unknown>> = {};
    designLimits.records.forEach((record, index) => {
      if (records[record.id] !== undefined) {
        issues.push(
          validationIssue(
            'CONTENT-DUPLICATE-RECORD',
            `design/limits.json.records[${index}].id`,
            `Duplicate per-save limit record "${record.id}".`,
            'unique limit id',
            record.id,
          ),
        );
        return;
      }
      records[record.id] = record as unknown as Record<string, unknown>;
    });
    limitsFamily = {
      schemaVersion: designLimits.schemaVersion,
      records,
    };
  }
  return {
    designTypes,
    designMoves,
    designAbilities,
    designRoster,
    designForms,
    designItems,
    designItemEconomy,
    designEvolutions,
    designStarters,
    designM1Gate,
    designM2Gate,
    designM3Gate,
    designLimits,
    designSlice,
    battleRulesFamily,
    itemEconomyFamily,
    startersFamily,
    starterSelectionFamily,
    limitsFamily,
  };
}

function validateCanonicalCrosswalk(
  definition: CanonicalFamilyDefinition,
  canonicalRecords: Record<string, Record<string, unknown>>,
  contentDir: string,
  issues: ValidationIssue[],
): Record<string, Record<string, unknown>> | null {
  const crosswalk = definition.crosswalk;
  if (!crosswalk) return null;
  const parsed = loadJsonFile({
    filePath: path.join(contentDir, crosswalk.file),
    location: crosswalk.file,
    schema: crosswalk.schema,
    schemaCode: 'CROSSWALK-SCHEMA',
    issues,
  });
  if (!parsed) return null;
  const records = (parsed as { records: Record<string, Record<string, unknown>> }).records;
  for (const id of Object.keys(canonicalRecords).sort(compareRecordIds)) {
    const entry = records[id];
    if (!entry) {
      issues.push(
        validationIssue(
          'CROSSWALK-RECORD-MISSING',
          `${crosswalk.file}.records.${id}`,
          `Canonical record "${id}" has no upstream crosswalk row.`,
          'a crosswalk row',
          undefined,
        ),
      );
      continue;
    }
    for (const source of crosswalk.requiredSources) {
      if (entry[source] === undefined) {
        issues.push(
          validationIssue(
            'CROSSWALK-SOURCE-MISSING',
            `${crosswalk.file}.records.${id}.${source}`,
            `Crosswalk row "${id}" is missing its ${source} source id.`,
            source,
            undefined,
          ),
        );
      }
    }
  }
  for (const id of Object.keys(records).sort(compareRecordIds)) {
    if (canonicalRecords[id] === undefined) {
      issues.push(
        validationIssue(
          'CROSSWALK-EXTRA',
          `${crosswalk.file}.records.${id}`,
          `Crosswalk row "${id}" does not map a canonical record.`,
          'a canonical record id',
          id,
        ),
      );
    }
  }
  if (definition.family === SPECIES_FAMILY_ID) {
    for (const id of Object.keys(canonicalRecords).sort(compareRecordIds)) {
      const entry = records[id] as
        | { pokeapi?: { id?: unknown; identifier?: unknown } }
        | undefined;
      if (!entry?.pokeapi) continue;
      const record = canonicalRecords[id]!;
      if (
        entry.pokeapi.id !== record.dexNumber ||
        entry.pokeapi.identifier !== id
      ) {
        issues.push(
          validationIssue(
            'CROSSWALK-SPECIES-MISMATCH',
            `${crosswalk.file}.records.${id}.pokeapi`,
            `Species crosswalk row "${id}" must map to PokeAPI species id ${String(record.dexNumber)} and identifier "${id}".`,
            { id: record.dexNumber, identifier: id },
            entry.pokeapi,
          ),
        );
      }
    }
  }
  return records as Record<string, Record<string, unknown>>;
}

function validateRejectionReport(
  contentDir: string,
  canonicalTypes: Record<string, Record<string, unknown>>,
  designTypes: TypesDesignFile | null,
  canonicalMoves: Record<string, Record<string, unknown>>,
  designMoves: MovesDesignFile | null,
  canonicalAbilities: Record<string, Record<string, unknown>>,
  designAbilities: AbilitiesDesignFile | null,
  canonicalSpecies: Record<string, Record<string, unknown>>,
  designRoster: RosterDesignFile | null,
  canonicalItems: Record<string, Record<string, unknown>>,
  designItems: ItemsDesignFile | null,
  canonicalForms: Record<string, Record<string, unknown>>,
  designForms: FormsDesignFile | null,
  issues: ValidationIssue[],
): RejectionReport | null {
  const report = loadJsonFile({
    filePath: path.join(contentDir, 'rejection-report.json'),
    location: 'rejection-report.json',
    schema: rejectionReportSchema,
    schemaCode: 'REJECTION-SCHEMA',
    issues,
  });
  if (!report) return null;
  const computed = rejectionCounts(report.records);
  if (!deepEqual(computed, report.counts)) {
    issues.push(
      validationIssue(
        'REJECTION-COUNTS',
        'rejection-report.json.counts',
        'Rejection report counts do not match its records.',
        computed,
        report.counts,
      ),
    );
  }
  const sorted = [...report.records].sort(compareRejections);
  if (
    sorted.some((record, index) => !deepEqual(record, report.records[index])) ||
    report.records.length !== sorted.length
  ) {
    issues.push(
      validationIssue(
        'REJECTION-ORDER',
        'rejection-report.json.records',
        'Rejection report records are not in deterministic order.',
        sorted.map((record) => `${record.id}${record.source}`),
        report.records.map((record) => `${record.id}${record.source}`),
      ),
    );
  }
  const validateFamily = (
    family: string,
    label: string,
    canonicalRecords: Record<string, Record<string, unknown>>,
    allowlist: Set<string>,
    outOfScope: readonly { id: string }[] | undefined,
    designFile: string,
    canonicalFile: string,
    admittedCode: string,
  ): void => {
    const capitalised = `${label[0]!.toUpperCase()}${label.slice(1)}`;
    outOfScope?.forEach((entry, index) => {
      if (
        !report.records.some(
          (record) => record.family === family && record.id === entry.id,
        )
      ) {
        issues.push(
          validationIssue(
            'REJECTION-MISSING',
            `rejection-report.json.records`,
            `Out-of-scope ${label} "${entry.id}" has no rejection record.`,
            entry.id,
            undefined,
          ),
        );
      }
      if (allowlist.has(entry.id)) {
        issues.push(
          validationIssue(
            'SCOPE-ALLOWLIST-OVERLAP',
            `${designFile}.outOfScope[${index}].id`,
            `${capitalised} "${entry.id}" is both in scope and out of scope.`,
            `out-of-scope ${label}`,
            entry.id,
          ),
        );
      }
    });
    const reportIds = new Set(
      report.records
        .filter((record) => record.family === family)
        .map((record) => record.id),
    );
    for (const id of reportIds) {
      if (allowlist.has(id)) {
        issues.push(
          validationIssue(
            'REJECTION-CONFLICT',
            `rejection-report.json.records`,
            `Rejected ${label} "${id}" is in the in-scope allowlist.`,
            `an out-of-scope ${label} id`,
            id,
          ),
        );
      }
      if (canonicalRecords[id] !== undefined) {
        issues.push(
          validationIssue(
            admittedCode,
            `${canonicalFile}.records.${id}`,
            `Out-of-scope ${label} "${id}" is present in canonical data.`,
            'no canonical record',
            id,
          ),
        );
      }
    }
  };

  validateFamily(
    'types',
    'type',
    canonicalTypes,
    new Set(designTypes?.records.map((entry) => entry.id) ?? []),
    designTypes?.outOfScope,
    'design/types.json',
    'canonical/types.json',
    'SCOPE-REJECTED-TYPE-ADMITTED',
  );
  validateFamily(
    'moves',
    'move',
    canonicalMoves,
    new Set(designMoves?.records.map((entry) => entry.id) ?? []),
    designMoves?.outOfScope,
    'design/moves.json',
    'canonical/moves.json',
    'SCOPE-REJECTED-MOVE-ADMITTED',
  );
  validateFamily(
    'abilities',
    'ability',
    canonicalAbilities,
    new Set(designAbilities?.records.map((entry) => entry.id) ?? []),
    designAbilities?.outOfScope,
    'design/abilities.json',
    'canonical/abilities.json',
    'SCOPE-REJECTED-ABILITY-ADMITTED',
  );
  validateFamily(
    'species',
    'species',
    canonicalSpecies,
    new Set(designRoster?.records.map((entry) => entry.id) ?? []),
    undefined,
    'design/roster.json',
    'canonical/species',
    'SCOPE-REJECTED-SPECIES-ADMITTED',
  );
  validateFamily(
    'items',
    'item',
    canonicalItems,
    new Set(designItems?.records.map((entry) => entry.id) ?? []),
    designItems?.outOfScope,
    'design/items.json',
    'canonical/items.json',
    'ITEM-EXCLUDED-PRESENT',
  );
  validateFamily(
    'forms',
    'form',
    canonicalForms,
    new Set(designForms?.records.map((entry) => entry.id) ?? []),
    designForms?.outOfScope,
    'design/forms.json',
    'canonical/forms',
    'SCOPE-REJECTED-FORM-ADMITTED',
  );
  return report;
}

function validateMoveFacts(
  families: ReadonlyMap<string, FamilyRecords>,
  designMoves: MovesDesignFile | null,
  issues: ValidationIssue[],
): void {
  const moveRecords = families.get(MOVE_FAMILY_ID)?.records ?? {};
  const moveIds = Object.keys(moveRecords).sort(compareRecordIds);
  if (moveIds.length !== EXPECTED_MOVE_COUNT) {
    issues.push(
      validationIssue(
        'CONTENT-COUNT-MOVES',
        'canonical/moves.json.records',
        `Expected ${EXPECTED_MOVE_COUNT} in-scope moves, found ${moveIds.length}.`,
        EXPECTED_MOVE_COUNT,
        moveIds.length,
      ),
    );
  }

  if (designMoves) {
    if (designMoves.records.length !== EXPECTED_MOVE_COUNT) {
      issues.push(
        validationIssue(
          'CONTENT-COUNT-MOVE-ALLOWLIST',
          'design/moves.json.records',
          `Expected ${EXPECTED_MOVE_COUNT} in-scope moves in the design allowlist, found ${designMoves.records.length}.`,
          EXPECTED_MOVE_COUNT,
          designMoves.records.length,
        ),
      );
    }
    validateScopeAllowlist(
      {
        label: 'move',
        designFile: 'design/moves.json',
        designDescription: 'design allowlist',
        canonicalFile: 'canonical/moves.json',
        canonicalRecords: moveRecords,
        canonicalIds: moveIds,
        allowedIds: designMoves.records.map((entry) => entry.id),
      },
      issues,
    );
  }

  for (const id of EXCLUDED_MOVE_IDS) {
    if (moveRecords[id] !== undefined) {
      issues.push(
        validationIssue(
          'MOVE-EXCLUDED-PRESENT',
          `canonical/moves.json.records.${id}`,
          `Excluded move "${id}" must not be present in canonical data.`,
          'no canonical record',
          id,
        ),
      );
    }
  }

  const typeRecords = families.get(BASE_TABLE_FAMILY_IDS.types)?.records ?? {};
  for (const id of moveIds) {
    const move = moveRecords[id] as unknown as MoveRecord;
    if (typeRecords[move.type] === undefined) {
      issues.push(
        validationIssue(
          'MOVE-TYPE-UNKNOWN',
          `canonical/moves.json.records.${id}.type`,
          `Move "${id}" references type "${move.type}" which is absent from the canonical type table.`,
          'an existing type id',
          move.type,
        ),
      );
    }
    if (move.effect.kind === 'bespoke') {
      if (!HANDLER_REGISTRY.has('move', move.effect.handlerId)) {
        issues.push(
          validationIssue(
            'MOVE-HANDLER-UNREGISTERED',
            `canonical/moves.json.records.${id}.effect.handlerId`,
            `Move "${id}" handler "${move.effect.handlerId}" is not declared in the code-owned handler registry.`,
            'a registered move handler',
            move.effect.handlerId,
          ),
        );
      }
    }
    if (move.category === 'status' && move.basePower !== null) {
      issues.push(
        validationIssue(
          'MOVE-STATUS-BASE-POWER',
          `canonical/moves.json.records.${id}.basePower`,
          `Status move "${id}" must have a null base power.`,
          null,
          move.basePower,
        ),
      );
    }
  }
}

function validateAbilityFacts(
  families: ReadonlyMap<string, FamilyRecords>,
  designAbilities: AbilitiesDesignFile | null,
  issues: ValidationIssue[],
): void {
  const abilityRecords = families.get(ABILITY_FAMILY_ID)?.records ?? {};
  const abilityIds = Object.keys(abilityRecords).sort(compareRecordIds);
  if (abilityIds.length !== EXPECTED_ABILITY_COUNT) {
    issues.push(
      validationIssue(
        'CONTENT-COUNT-ABILITIES',
        'canonical/abilities.json.records',
        `Expected ${EXPECTED_ABILITY_COUNT} in-scope abilities, found ${abilityIds.length}.`,
        EXPECTED_ABILITY_COUNT,
        abilityIds.length,
      ),
    );
  }

  if (designAbilities) {
    if (designAbilities.records.length !== EXPECTED_ABILITY_COUNT) {
      issues.push(
        validationIssue(
          'CONTENT-COUNT-ABILITY-ALLOWLIST',
          'design/abilities.json.records',
          `Expected ${EXPECTED_ABILITY_COUNT} in-scope abilities in the design allowlist, found ${designAbilities.records.length}.`,
          EXPECTED_ABILITY_COUNT,
          designAbilities.records.length,
        ),
      );
    }
    validateScopeAllowlist(
      {
        label: 'ability',
        designFile: 'design/abilities.json',
        designDescription: 'design allowlist',
        canonicalFile: 'canonical/abilities.json',
        canonicalRecords: abilityRecords,
        canonicalIds: abilityIds,
        allowedIds: designAbilities.records.map((entry) => entry.id),
      },
      issues,
    );
    for (const entry of designAbilities.records) {
      const record = abilityRecords[entry.id];
      if (record === undefined) continue;
      const expectedInert = entry.inertInSingles === true;
      const actualInert = record.inertInSingles === true;
      if (expectedInert !== actualInert) {
        issues.push(
          validationIssue(
            'ABILITY-INERT-MISMATCH',
            `canonical/abilities.json.records.${entry.id}`,
            `Ability "${entry.id}" must ${
              expectedInert ? 'carry an inert-in-singles declaration' : 'carry a handler id'
            } to match the design allowlist.`,
            expectedInert ? 'inertInSingles' : 'handlerId',
            actualInert ? 'inertInSingles' : 'handlerId',
          ),
        );
      }
    }
  }

  for (const entry of designAbilities?.outOfScope ?? []) {
    if (abilityRecords[entry.id] !== undefined) {
      issues.push(
        validationIssue(
          'ABILITY-EXCLUDED-PRESENT',
          `canonical/abilities.json.records.${entry.id}`,
          `Excluded ability "${entry.id}" must not be present in canonical data.`,
          'no canonical record',
          entry.id,
        ),
      );
    }
  }

  for (const id of abilityIds) {
    const record = abilityRecords[id]!;
    const hasHandler = typeof record.handlerId === 'string';
    const hasInertField = Object.prototype.hasOwnProperty.call(
      record,
      'inertInSingles',
    );
    if (hasInertField && record.inertInSingles !== true) {
      issues.push(
        validationIssue(
          'ABILITY-INERT-INVALID',
          `canonical/abilities.json.records.${id}.inertInSingles`,
          `Ability "${id}" has an invalid inert-in-singles marker.`,
          true,
          record.inertInSingles,
        ),
      );
    }
    if (hasHandler === hasInertField) {
      issues.push(
        validationIssue(
          'ABILITY-DECLARATION',
          `canonical/abilities.json.records.${id}`,
          `Ability "${id}" must declare exactly one of handlerId or inertInSingles.`,
          'exactly one declaration',
          {
            handlerId: hasHandler,
            inertInSingles: hasInertField,
          },
        ),
      );
    }
    if (hasHandler) {
      const handlerId = record.handlerId as string;
      if (!HANDLER_REGISTRY.has('ability', handlerId)) {
        issues.push(
          validationIssue(
            'ABILITY-HANDLER-UNREGISTERED',
            `canonical/abilities.json.records.${id}.handlerId`,
            `Ability "${id}" handler "${handlerId}" is not declared in the code-owned handler registry.`,
            'a registered ability handler',
            handlerId,
          ),
        );
      }
    }
  }
}

function validateFormDesignFacts(
  families: ReadonlyMap<string, FamilyRecords>,
  designForms: FormsDesignFile | null,
  designItems: ItemsDesignFile | null,
  issues: ValidationIssue[],
): void {
  if (!designForms) return;
  const formRecords = families.get(FORM_FAMILY_ID)?.records ?? {};
  const speciesRecords = families.get(SPECIES_FAMILY_ID)?.records ?? {};
  const abilityRecords = families.get(ABILITY_FAMILY_ID)?.records ?? {};
  const moveRecords = families.get(MOVE_FAMILY_ID)?.records ?? {};
  const itemRecords = families.get(ITEM_FAMILY_ID)?.records ?? {};
  const formChangeItems = new Set(
    (designItems?.records ?? [])
      .filter((entry) => entry.roles.includes('form_change'))
      .map((entry) => entry.id),
  );

  const rulesByKey = new Map<string, FormDesignRule>();
  designForms.records.forEach((rule, index) => {
    if (rulesByKey.has(rule.id)) {
      issues.push(
        validationIssue(
          'FORM-DESIGN-DUPLICATE',
          `design/forms.json.records[${index}].id`,
          `Duplicate design rule for form "${rule.id}".`,
          'one rule per form',
          rule.id,
        ),
      );
      return;
    }
    rulesByKey.set(rule.id, rule);
  });

  for (const id of Object.keys(formRecords).sort(compareRecordIds)) {
    if (!rulesByKey.has(id)) {
      issues.push(
        validationIssue(
          'FORM-DESIGN-MISSING',
          'design/forms.json.records',
          `Admitted form "${id}" has no design rule.`,
          'one rule per form',
          id,
        ),
      );
    }
  }
  for (const id of [...rulesByKey.keys()].sort(compareRecordIds)) {
    if (formRecords[id] === undefined) {
      issues.push(
        validationIssue(
          'FORM-DESIGN-EXTRA',
          `design/forms.json.records.${id}`,
          `Design rule "${id}" does not map an admitted form.`,
          'an admitted form key',
          id,
        ),
      );
    }
  }

  const kindCounts: Record<keyof typeof EXPECTED_FORM_KIND_COUNTS, number> = {
    default: 0,
    regional: 0,
    persistent: 0,
    battle: 0,
  };
  let variantCount = 0;
  let alternativeCount = 0;
  const alternatives: FormDesignRule[] = [];
  const alternativeTargets = new Map<string, string[]>();

  const validateItemIds = (
    itemIds: readonly string[],
    location: string,
    subject: string,
  ): void => {
    for (const itemId of itemIds) {
      if (itemRecords[itemId] === undefined) {
        issues.push(
          validationIssue(
            'FORM-CHANGE-ITEM-UNKNOWN',
            location,
            `Form "${subject}" references form-change item "${itemId}" which is absent from the canonical item table.`,
            'an existing item id',
            itemId,
          ),
        );
        continue;
      }
      if (designItems && !formChangeItems.has(itemId)) {
        issues.push(
          validationIssue(
            'FORM-CHANGE-ITEM-ROLE',
            location,
            `Form "${subject}" uses item "${itemId}" as a form-change item, but its design role is not form_change.`,
            'an item with the form_change role',
            itemId,
          ),
        );
      }
    }
  };

  for (const rule of rulesByKey.values()) {
    const ruleLocation = `design/forms.json.records.${rule.id}`;
    kindCounts[rule.kind] += 1;
    if (rule.variantFlag) variantCount += 1;
    const expectedVariant =
      rule.kind === 'regional' || rule.kind === 'persistent';
    if (rule.variantFlag !== expectedVariant) {
      issues.push(
        validationIssue(
          'FORM-VARIANT-FLAG',
          `${ruleLocation}.variantFlag`,
          `Form "${rule.id}" has variantFlag ${String(rule.variantFlag)} but kind "${rule.kind}" requires ${String(expectedVariant)}.`,
          expectedVariant,
          rule.variantFlag,
        ),
      );
    }

    const form = formRecords[rule.id] as Partial<FormRecord> | undefined;
    if (form !== undefined) {
      if (form.speciesId !== rule.speciesId) {
        issues.push(
          validationIssue(
            'FORM-DESIGN-SPECIES',
            `${ruleLocation}.speciesId`,
            `Form rule "${rule.id}" names species "${rule.speciesId}" but the canonical form belongs to "${String(form.speciesId)}".`,
            form.speciesId,
            rule.speciesId,
          ),
        );
      }
      const species = speciesRecords[String(form.speciesId)] as
        | Partial<SpeciesRecord>
        | undefined;
      const isDefaultForm = species?.defaultFormKey === rule.id;
      if (rule.kind === 'default' && !isDefaultForm) {
        issues.push(
          validationIssue(
            'FORM-DESIGN-KIND',
            `${ruleLocation}.kind`,
            `Form "${rule.id}" is not a species default form, so its rule cannot have kind "default".`,
            'regional, persistent, or battle',
            rule.kind,
          ),
        );
      }
      if (rule.kind !== 'default' && isDefaultForm) {
        issues.push(
          validationIssue(
            'FORM-DESIGN-KIND',
            `${ruleLocation}.kind`,
            `Default form "${rule.id}" must have kind "default".`,
            'default',
            rule.kind,
          ),
        );
      }
    }

    if (rule.kind === 'default') {
      if (
        rule.acquisition.kind === 'form-change' ||
        rule.acquisition.kind === 'derived'
      ) {
        issues.push(
          validationIssue(
            'FORM-ACQUISITION-RULE',
            `${ruleLocation}.acquisition`,
            `Default form "${rule.id}" must be acquired through its species route, not "${rule.acquisition.kind}".`,
            ['wild', 'evolution', 'quest'],
            rule.acquisition.kind,
          ),
        );
      }
      if (rule.switchRule.kind === 'none') {
        issues.push(
          validationIssue(
            'FORM-SWITCH-RULE',
            `${ruleLocation}.switchRule`,
            `Default form "${rule.id}" cannot have switch rule "none"; only derived battle forms do.`,
            ['fixed', 'item'],
            rule.switchRule.kind,
          ),
        );
      }
      if (rule.perSaveAlternative) {
        issues.push(
          validationIssue(
            'FORM-ALTERNATIVE-BOTH-BRANCHES',
            `${ruleLocation}.perSaveAlternative`,
            `Default form "${rule.id}" is a per-save alternative base and cannot also be an alternative branch.`,
          ),
        );
      }
    } else if (rule.kind === 'regional') {
      if (
        rule.acquisition.kind === 'form-change' ||
        rule.acquisition.kind === 'derived'
      ) {
        issues.push(
          validationIssue(
            'FORM-ACQUISITION-RULE',
            `${ruleLocation}.acquisition`,
            `Regional form "${rule.id}" is fixed on its instance and cannot use acquisition "${rule.acquisition.kind}".`,
            ['wild', 'evolution', 'quest'],
            rule.acquisition.kind,
          ),
        );
      }
      if (rule.switchRule.kind !== 'fixed') {
        issues.push(
          validationIssue(
            'FORM-SWITCH-RULE',
            `${ruleLocation}.switchRule`,
            `Regional form "${rule.id}" is never switchable and must have switch rule "fixed".`,
            'fixed',
            rule.switchRule.kind,
          ),
        );
      }
    } else if (rule.kind === 'persistent') {
      if (rule.acquisition.kind === 'derived') {
        issues.push(
          validationIssue(
            'FORM-ACQUISITION-RULE',
            `${ruleLocation}.acquisition`,
            `Persistent form "${rule.id}" cannot be a derived battle state.`,
            ['wild', 'evolution', 'quest', 'form-change'],
            rule.acquisition.kind,
          ),
        );
      }
      if (
        rule.acquisition.kind === 'form-change' &&
        rule.switchRule.kind !== 'item'
      ) {
        issues.push(
          validationIssue(
            'FORM-SWITCH-RULE',
            `${ruleLocation}.switchRule`,
            `Persistent form "${rule.id}" is acquired by form change and must name its switch item.`,
            'item',
            rule.switchRule.kind,
          ),
        );
      }
      if (
        rule.switchRule.kind === 'item' &&
        rule.acquisition.kind !== 'form-change'
      ) {
        issues.push(
          validationIssue(
            'FORM-SWITCH-RULE',
            `${ruleLocation}.switchRule`,
            `Persistent form "${rule.id}" is switchable and must use acquisition "form-change".`,
            'form-change',
            rule.acquisition.kind,
          ),
        );
      }
    } else {
      if (rule.acquisition.kind !== 'derived') {
        issues.push(
          validationIssue(
            'FORM-ACQUISITION-RULE',
            `${ruleLocation}.acquisition`,
            `Battle form "${rule.id}" is a derived state and must use acquisition "derived".`,
            'derived',
            rule.acquisition.kind,
          ),
        );
      }
      if (rule.switchRule.kind !== 'none') {
        issues.push(
          validationIssue(
            'FORM-SWITCH-RULE',
            `${ruleLocation}.switchRule`,
            `Battle form "${rule.id}" is never switched through and must use switch rule "none".`,
            'none',
            rule.switchRule.kind,
          ),
        );
      }
      if (!rule.battleForm) {
        issues.push(
          validationIssue(
            'FORM-BATTLE-FORM-MISSING',
            `${ruleLocation}.battleForm`,
            `Battle form "${rule.id}" needs its base form and trigger.`,
            'a battleForm rule',
            undefined,
          ),
        );
      }
      if (rule.perSaveAlternative) {
        issues.push(
          validationIssue(
            'FORM-ALTERNATIVE-BOTH-BRANCHES',
            `${ruleLocation}.perSaveAlternative`,
            `Battle form "${rule.id}" is a derived state and cannot be a per-save alternative branch.`,
          ),
        );
      }
    }

    if (rule.battleForm && rule.kind !== 'battle') {
      issues.push(
        validationIssue(
          'FORM-BATTLE-FORM-UNEXPECTED',
          `${ruleLocation}.battleForm`,
          `Non-battle form "${rule.id}" cannot carry a battleForm rule.`,
          undefined,
          rule.battleForm.baseFormKey,
        ),
      );
    }
    if (rule.battleForm && rule.kind === 'battle') {
      const baseForm = formRecords[rule.battleForm.baseFormKey] as
        | Partial<FormRecord>
        | undefined;
      if (baseForm === undefined) {
        issues.push(
          validationIssue(
            'FORM-BATTLE-BASE-UNKNOWN',
            `${ruleLocation}.battleForm.baseFormKey`,
            `Battle form "${rule.id}" names unknown base form "${rule.battleForm.baseFormKey}".`,
            'an admitted form key',
            rule.battleForm.baseFormKey,
          ),
        );
      } else if (form && baseForm.speciesId !== form.speciesId) {
        issues.push(
          validationIssue(
            'FORM-BATTLE-BASE-SPECIES',
            `${ruleLocation}.battleForm.baseFormKey`,
            `Battle form "${rule.id}" must share its base form's species.`,
            form.speciesId,
            baseForm.speciesId,
          ),
        );
      }
      if (rulesByKey.get(rule.battleForm.baseFormKey)?.kind === 'battle') {
        issues.push(
          validationIssue(
            'FORM-BATTLE-BASE-BATTLE',
            `${ruleLocation}.battleForm.baseFormKey`,
            `Battle form "${rule.id}" cannot use another battle form as its base.`,
            'a persistent or default form',
            rule.battleForm.baseFormKey,
          ),
        );
      }
      const trigger = rule.battleForm.trigger;
      const triggerExists =
        trigger.kind === 'ability'
          ? abilityRecords[trigger.id] !== undefined
          : trigger.kind === 'move'
            ? moveRecords[trigger.id] !== undefined
            : itemRecords[trigger.id] !== undefined;
      if (!triggerExists) {
        issues.push(
          validationIssue(
            'FORM-BATTLE-TRIGGER-UNKNOWN',
            `${ruleLocation}.battleForm.trigger`,
            `Battle form "${rule.id}" trigger ${trigger.kind} "${trigger.id}" is not admitted.`,
            `an existing ${trigger.kind} id`,
            trigger.id,
          ),
        );
      }
    }

    if (rule.switchRule.kind === 'item') {
      validateItemIds(
        rule.switchRule.itemIds,
        `${ruleLocation}.switchRule.itemIds`,
        rule.id,
      );
    }
    if (rule.acquisition.kind === 'form-change') {
      validateItemIds(
        rule.acquisition.itemIds,
        `${ruleLocation}.acquisition.itemIds`,
        rule.id,
      );
    }

    if (rule.perSaveAlternative) {
      alternativeCount += 1;
      alternatives.push(rule);
      if (rule.kind !== 'default' && rule.kind !== 'battle') {
        const bucket =
          alternativeTargets.get(rule.perSaveAlternative.alternativeTo) ?? [];
        bucket.push(rule.id);
        alternativeTargets.set(rule.perSaveAlternative.alternativeTo, bucket);
      }
    }
  }

  for (const kind of Object.keys(EXPECTED_FORM_KIND_COUNTS) as (
    | 'default'
    | 'regional'
    | 'persistent'
    | 'battle'
  )[]) {
    const expected = EXPECTED_FORM_KIND_COUNTS[kind];
    if (kindCounts[kind] !== expected) {
      issues.push(
        validationIssue(
          `FORM-COUNT-${kind.toUpperCase()}`,
          'design/forms.json.records',
          `Expected ${expected} ${kind} form rules, found ${kindCounts[kind]}.`,
          expected,
          kindCounts[kind],
        ),
      );
    }
  }
  if (variantCount !== EXPECTED_VARIANT_FLAG_COUNT) {
    issues.push(
      validationIssue(
        'FORM-COUNT-VARIANT-FLAG',
        'design/forms.json.records',
        `Expected ${EXPECTED_VARIANT_FLAG_COUNT} variant-flag forms, found ${variantCount}.`,
        EXPECTED_VARIANT_FLAG_COUNT,
        variantCount,
      ),
    );
  }
  if (alternativeCount !== EXPECTED_PER_SAVE_ALTERNATIVE_COUNT) {
    issues.push(
      validationIssue(
        'FORM-COUNT-PER-SAVE-ALTERNATIVE',
        'design/forms.json.records',
        `Expected ${EXPECTED_PER_SAVE_ALTERNATIVE_COUNT} per-save form alternatives, found ${alternativeCount}.`,
        EXPECTED_PER_SAVE_ALTERNATIVE_COUNT,
        alternativeCount,
      ),
    );
  }

  for (const [target, branches] of alternativeTargets) {
    if (branches.length > 1) {
      issues.push(
        validationIssue(
          'FORM-ALTERNATIVE-BOTH-BRANCHES',
          `design/forms.json.records.${target}`,
          `Per-save alternative base "${target}" has more than one alternative branch.`,
          'one alternative branch',
          branches.sort(compareRecordIds),
        ),
      );
    }
  }
  for (const rule of alternatives) {
    const ruleLocation = `design/forms.json.records.${rule.id}`;
    const alternativeTo = rule.perSaveAlternative!.alternativeTo;
    const baseRule = rulesByKey.get(alternativeTo);
    const baseForm = formRecords[alternativeTo] as
      | Partial<FormRecord>
      | undefined;
    const form = formRecords[rule.id] as Partial<FormRecord> | undefined;
    if (baseRule === undefined || baseForm === undefined) {
      issues.push(
        validationIssue(
          'FORM-ALTERNATIVE-BASE',
          `${ruleLocation}.perSaveAlternative.alternativeTo`,
          `Per-save alternative "${rule.id}" names unknown or non-default base form "${alternativeTo}".`,
          'a species default form key',
          alternativeTo,
        ),
      );
      continue;
    }
    if (baseRule.kind !== 'default') {
      issues.push(
        validationIssue(
          'FORM-ALTERNATIVE-BASE',
          `${ruleLocation}.perSaveAlternative.alternativeTo`,
          `Per-save alternative "${rule.id}" must be a choice against its species default form.`,
          'a species default form key',
          alternativeTo,
        ),
      );
    }
    if (baseRule.perSaveAlternative !== undefined) {
      issues.push(
        validationIssue(
          'FORM-ALTERNATIVE-BOTH-BRANCHES',
          `${ruleLocation}.perSaveAlternative`,
          `Form "${rule.id}" is an alternative branch whose base form is itself an alternative branch.`,
        ),
      );
    }
    if (
      form !== undefined &&
      baseForm !== undefined &&
      form.speciesId !== baseForm.speciesId
    ) {
      issues.push(
        validationIssue(
          'FORM-ALTERNATIVE-SPECIES',
          `${ruleLocation}.perSaveAlternative.alternativeTo`,
          `Per-save alternative "${rule.id}" must share its base form's species.`,
          baseForm.speciesId,
          form.speciesId,
        ),
      );
    }
    if (alternativeTo === rule.id) {
      issues.push(
        validationIssue(
          'FORM-ALTERNATIVE-BOTH-BRANCHES',
          `${ruleLocation}.perSaveAlternative.alternativeTo`,
          `Form "${rule.id}" cannot be both branches of its own per-save alternative.`,
        ),
      );
    }
    if ((alternativeTargets.get(rule.id) ?? []).length > 0) {
      issues.push(
        validationIssue(
          'FORM-ALTERNATIVE-BOTH-BRANCHES',
          `${ruleLocation}.perSaveAlternative`,
          `Form "${rule.id}" is both a per-save alternative branch and another alternative's base.`,
        ),
      );
    }
  }

  for (const speciesId of Object.keys(speciesRecords).sort(compareRecordIds)) {
    const species = speciesRecords[speciesId] as Partial<SpeciesRecord>;
    if (!Array.isArray(species.formKeys)) continue;
    const defaultFormKey = species.defaultFormKey ?? speciesId;
    const expectedFormKeys = [
      defaultFormKey,
      ...designForms.records
        .filter(
          (rule) => rule.speciesId === speciesId && rule.kind !== 'default',
        )
        .map((rule) => rule.id),
    ];
    if (
      species.formKeys.length !== expectedFormKeys.length ||
      species.formKeys.some((key, index) => key !== expectedFormKeys[index])
    ) {
      issues.push(
        validationIssue(
          'SPECIES-FORM-ORDER',
          `canonical/species.records.${speciesId}.formKeys`,
          `Species "${speciesId}" must list its default form first, then admitted alternates in design-form order.`,
          expectedFormKeys,
          species.formKeys,
        ),
      );
    }
  }
}

function validateSpeciesFacts(
  families: ReadonlyMap<string, FamilyRecords>,
  designRoster: RosterDesignFile | null,
  recordSources: ReadonlyMap<string, string>,
  issues: ValidationIssue[],
): Record<keyof typeof EXPECTED_CLASSIFICATION_COUNTS, number> {
  const speciesRecords = families.get(SPECIES_FAMILY_ID)?.records ?? {};
  const formRecords = families.get(FORM_FAMILY_ID)?.records ?? {};
  const speciesIds = Object.keys(speciesRecords).sort(compareRecordIds);
  const formIds = Object.keys(formRecords).sort(compareRecordIds);

  const speciesSource = (id: string): string =>
    recordSources.get(`${SPECIES_FAMILY_ID}\u0000${id}`) ?? 'canonical/species';
  const formSource = (id: string): string =>
    recordSources.get(`${FORM_FAMILY_ID}\u0000${id}`) ?? 'canonical/forms';

  if (speciesIds.length !== EXPECTED_SPECIES_COUNT) {
    issues.push(
      validationIssue(
        'CONTENT-COUNT-SPECIES',
        'canonical/species.records',
        `Expected ${EXPECTED_SPECIES_COUNT} in-scope species, found ${speciesIds.length}.`,
        EXPECTED_SPECIES_COUNT,
        speciesIds.length,
      ),
    );
  }
  if (formIds.length !== EXPECTED_FORM_COUNT) {
    issues.push(
      validationIssue(
        'CONTENT-COUNT-FORMS',
        'canonical/forms.records',
        `Expected ${EXPECTED_FORM_COUNT} in-scope forms, found ${formIds.length}.`,
        EXPECTED_FORM_COUNT,
        formIds.length,
      ),
    );
  }

  if (designRoster) {
    if (designRoster.records.length !== EXPECTED_SPECIES_COUNT) {
      issues.push(
        validationIssue(
          'CONTENT-COUNT-SPECIES-ALLOWLIST',
          'design/roster.json.records',
          `Expected ${EXPECTED_SPECIES_COUNT} in-scope species in the design roster, found ${designRoster.records.length}.`,
          EXPECTED_SPECIES_COUNT,
          designRoster.records.length,
        ),
      );
    }
    validateScopeAllowlist(
      {
        label: 'species',
        designFile: 'design/roster.json',
        designDescription: 'design roster',
        canonicalFile: 'canonical/species',
        canonicalRecords: speciesRecords,
        canonicalIds: speciesIds,
        allowedIds: designRoster.records.map((entry) => entry.id),
        canonicalLocation: (id) => `${speciesSource(id)}.records.${id}`,
        missingLocation: () => 'canonical/species.records',
        allowlistVerb: 'Rostered',
        missingActual: (id) => id,
        outsideExpected: 'a rostered species id',
      },
      issues,
    );
  }

  const classification = {
    legendary: 0,
    mythical: 0,
    ultraBeast: 0,
    nonLegendaryParadox: 0,
    legendaryAndParadox: 0,
    ordinary: 0,
    baby: 0,
  };
  for (const id of speciesIds) {
    const species = speciesRecords[id] as Partial<SpeciesRecord>;
    const legendary = species.isLegendary === true;
    const mythical = species.isMythical === true;
    const ultraBeast = species.isUltraBeast === true;
    const paradox = species.isParadox === true;
    const baby = species.isBaby === true;
    if (legendary) classification.legendary += 1;
    if (mythical) classification.mythical += 1;
    if (ultraBeast) classification.ultraBeast += 1;
    if (paradox && legendary) classification.legendaryAndParadox += 1;
    if (paradox && !legendary) classification.nonLegendaryParadox += 1;
    if (!legendary && !mythical && !ultraBeast && !paradox) {
      classification.ordinary += 1;
    }
    if (baby) classification.baby += 1;
  }
  const classificationChecks: readonly [
    keyof typeof EXPECTED_CLASSIFICATION_COUNTS,
    string,
    string,
  ][] = [
    ['legendary', 'SPECIES-COUNT-LEGENDARY', 'Legendary'],
    ['mythical', 'SPECIES-COUNT-MYTHICAL', 'Mythical'],
    ['ultraBeast', 'SPECIES-COUNT-ULTRA-BEAST', 'Ultra Beast'],
    ['nonLegendaryParadox', 'SPECIES-COUNT-PARADOX', 'non-Legendary Paradox'],
    [
      'legendaryAndParadox',
      'SPECIES-COUNT-LEGENDARY-PARADOX',
      'Legendary and Paradox',
    ],
    ['ordinary', 'SPECIES-COUNT-ORDINARY', 'ordinary'],
    ['baby', 'SPECIES-COUNT-BABY', 'Baby'],
  ];
  for (const [key, code, label] of classificationChecks) {
    const expected = EXPECTED_CLASSIFICATION_COUNTS[key];
    if (classification[key] !== expected) {
      issues.push(
        validationIssue(
          code,
          'canonical/species.records',
          `Expected ${expected} ${label} species, found ${classification[key]}.`,
          expected,
          classification[key],
        ),
      );
    }
  }

  const typeRecords = families.get(BASE_TABLE_FAMILY_IDS.types)?.records ?? {};
  const chartRecords = families.get(BASE_TABLE_FAMILY_IDS.typeChart)?.records ?? {};
  const abilityRecords = families.get(ABILITY_FAMILY_ID)?.records ?? {};
  const assetKeys = new Set<string>();
  const formIdSet = new Set(formIds);

  for (const id of formIds) {
    const form = formRecords[id] as Partial<FormRecord>;
    const location = `${formSource(id)}.records.${id}`;
    if (typeof form.speciesId === 'string') {
      const species = speciesRecords[form.speciesId] as Partial<SpeciesRecord> | undefined;
      if (species === undefined) {
        issues.push(
          validationIssue(
            'FORM-SPECIES-UNKNOWN',
            `${location}.speciesId`,
            `Form "${id}" references unknown species "${form.speciesId}".`,
            'an existing species id',
            form.speciesId,
          ),
        );
      } else if (
        !Array.isArray(species.formKeys) ||
        !species.formKeys.includes(id)
      ) {
        issues.push(
          validationIssue(
            'FORM-NOT-LISTED',
            `${location}.speciesId`,
            `Form "${id}" is not listed in the ordered formKeys of species "${form.speciesId}".`,
            'a form key listed on the species',
            id,
          ),
        );
      }
    }
    if (Array.isArray(form.types)) {
      form.types.forEach((type, index) => {
        if (typeRecords[type] === undefined) {
          issues.push(
            validationIssue(
              'FORM-TYPE-UNKNOWN',
              `${location}.types[${index}]`,
              `Form "${id}" references type "${type}" which is absent from the canonical type table.`,
              'an existing type id',
              type,
            ),
          );
        }
        if (chartRecords[type] === undefined) {
          issues.push(
            validationIssue(
              'FORM-TYPE-CHART-MISSING',
              `${location}.types[${index}]`,
              `Form "${id}" references type "${type}" which has no canonical type-chart row.`,
              'an existing type-chart row',
              type,
            ),
          );
        }
      });
    }
    if (Array.isArray(form.abilitySlots)) {
      form.abilitySlots.forEach((slot, index) => {
        if (slot === undefined) return;
        if (abilityRecords[slot.abilityId] === undefined) {
          issues.push(
            validationIssue(
              'FORM-ABILITY-UNKNOWN',
              `${location}.abilitySlots[${index}].abilityId`,
              `Form "${id}" references ability "${slot.abilityId}" which is absent from the canonical ability table.`,
              'an existing ability id',
              slot.abilityId,
            ),
          );
        }
      });
    }
    if (form.assetKeys) {
      for (const kind of ['battle', 'dex', 'overworld'] as const) {
        const key = (form.assetKeys as Partial<Record<typeof kind, string>>)[kind];
        if (typeof key !== 'string') continue;
        if (assetKeys.has(key)) {
          issues.push(
            validationIssue(
              'FORM-ASSET-KEY-DUPLICATE',
              `${location}.assetKeys.${kind}`,
              `Asset key "${key}" is used by more than one form.`,
              'a unique logical asset key',
              key,
            ),
          );
        }
        const suffix = key.includes(':') ? key.slice(key.indexOf(':') + 1) : '';
        if (!formIdSet.has(suffix)) {
          issues.push(
            validationIssue(
              'FORM-ASSET-KEY-DANGLING',
              `${location}.assetKeys.${kind}`,
              `Asset key "${key}" does not reference an admitted form.`,
              'an admitted form key',
              suffix,
            ),
          );
        } else if (suffix !== id) {
          issues.push(
            validationIssue(
              'FORM-ASSET-KEY-PARTITION',
              `${location}.assetKeys.${kind}`,
              `Asset key "${key}" belongs to form "${suffix}", not to form "${id}".`,
              id,
              suffix,
            ),
          );
        }
        assetKeys.add(key);
      }
    }
    if (form.genderOverrides) {
      if (id !== form.speciesId) {
        issues.push(
          validationIssue(
            'FORM-GENDER-NON-DEFAULT',
            `${location}.genderOverrides`,
            `Form "${id}" carries gender overrides; only the species default form does.`,
            'no gender overrides on an alternate form',
            id,
          ),
        );
      }
      for (const gender of ['male', 'female'] as const) {
        const override = form.genderOverrides[gender];
        if (override === undefined) continue;
        override.types?.forEach((type, index) => {
          if (typeRecords[type] === undefined) {
            issues.push(
              validationIssue(
                'FORM-TYPE-UNKNOWN',
                `${location}.genderOverrides.${gender}.types[${index}]`,
                `Form "${id}" gender override references type "${type}" which is absent from the canonical type table.`,
                'an existing type id',
                type,
              ),
            );
          }
          if (chartRecords[type] === undefined) {
            issues.push(
              validationIssue(
                'FORM-TYPE-CHART-MISSING',
                `${location}.genderOverrides.${gender}.types[${index}]`,
                `Form "${id}" gender override references type "${type}" which has no canonical type-chart row.`,
                'an existing type-chart row',
                type,
              ),
            );
          }
        });
        override.abilitySlots?.forEach((slot, index) => {
          if (abilityRecords[slot.abilityId] === undefined) {
            issues.push(
              validationIssue(
                'FORM-ABILITY-UNKNOWN',
                `${location}.genderOverrides.${gender}.abilitySlots[${index}].abilityId`,
                `Form "${id}" gender override references ability "${slot.abilityId}" which is absent from the canonical ability table.`,
                'an existing ability id',
                slot.abilityId,
              ),
            );
          }
        });
      }
    }
  }

  for (const id of speciesIds) {
    const species = speciesRecords[id] as Partial<SpeciesRecord>;
    const location = `${speciesSource(id)}.records.${id}`;
    if (species.defaultFormKey !== id) {
      issues.push(
        validationIssue(
          'SPECIES-DEFAULT-FORM-KEY',
          `${location}.defaultFormKey`,
          `Species "${id}" must use its slug as the default form key.`,
          id,
          species.defaultFormKey,
        ),
      );
    }
    if (Array.isArray(species.formKeys)) {
      for (const formKey of species.formKeys) {
        if (formRecords[formKey] === undefined) {
          issues.push(
            validationIssue(
              'SPECIES-FORM-KEY-UNKNOWN',
              `${location}.formKeys`,
              `Species "${id}" lists form key "${formKey}" with no form record.`,
              'an existing form key',
              formKey,
            ),
          );
        }
      }
    }
  }
  return classification;
}

function validateBaseTableFacts(
  families: ReadonlyMap<string, FamilyRecords>,
  designTypes: TypesDesignFile | null,
  issues: ValidationIssue[],
): void {
  const typeRecords = families.get(BASE_TABLE_FAMILY_IDS.types)?.records ?? {};
  const typeIds = Object.keys(typeRecords).sort(compareRecordIds);
  if (typeIds.length !== TYPE_IDS.length) {
    issues.push(
      validationIssue(
        'CONTENT-COUNT-TYPES',
        'canonical/types.json.records',
        `Expected ${TYPE_IDS.length} in-scope types, found ${typeIds.length}.`,
        TYPE_IDS.length,
        typeIds.length,
      ),
    );
  }
  if (!deepEqual(typeIds, EXPECTED_TYPE_IDS)) {
    issues.push(
      validationIssue(
        'TYPE-IDS',
        'canonical/types.json.records',
        'Canonical types must be exactly the accepted 18-type set.',
        EXPECTED_TYPE_IDS,
        typeIds,
      ),
    );
  }

  const chartRecords = families.get(BASE_TABLE_FAMILY_IDS.typeChart)?.records ?? {};
  const chartIds = Object.keys(chartRecords).sort(compareRecordIds);
  if (chartIds.length !== TYPE_IDS.length) {
    issues.push(
      validationIssue(
        'CONTENT-COUNT-TYPE-CHART',
        'canonical/type-chart.json.records',
        `Expected ${TYPE_IDS.length} type-chart rows, found ${chartIds.length}.`,
        TYPE_IDS.length,
        chartIds.length,
      ),
    );
  }
  for (const attackType of chartIds) {
    const multipliers = chartRecords[attackType]?.multipliers as
      | Record<string, unknown>
      | undefined;
    const keys = Object.keys(multipliers ?? {}).sort(compareRecordIds);
    if (!deepEqual(keys, EXPECTED_TYPE_IDS)) {
      issues.push(
        validationIssue(
          'TYPE-CHART-COMPLETE',
          `canonical/type-chart.json.records.${attackType}.multipliers`,
          `Type-chart row "${attackType}" must cover every in-scope type exactly once.`,
          EXPECTED_TYPE_IDS,
          keys,
        ),
      );
    }
  }

  const natureRecords = families.get(BASE_TABLE_FAMILY_IDS.natures)?.records ?? {};
  const natureIds = Object.keys(natureRecords).sort(compareRecordIds);
  if (natureIds.length !== EXPECTED_NATURE_IDS.length) {
    issues.push(
      validationIssue(
        'CONTENT-COUNT-NATURES',
        'canonical/natures.json.records',
        `Expected ${EXPECTED_NATURE_IDS.length} natures, found ${natureIds.length}.`,
        EXPECTED_NATURE_IDS.length,
        natureIds.length,
      ),
    );
  }
  if (!deepEqual(natureIds, EXPECTED_NATURE_IDS)) {
    issues.push(
      validationIssue(
        'NATURE-IDS',
        'canonical/natures.json.records',
        'Canonical natures must be exactly the 25 accepted natures.',
        EXPECTED_NATURE_IDS,
        natureIds,
      ),
    );
  }
  for (const id of natureIds) {
    const nature = natureRecords[id] as {
      increasedStat?: string | null;
      decreasedStat?: string | null;
    };
    const increased = nature.increasedStat ?? null;
    const decreased = nature.decreasedStat ?? null;
    const valid =
      (increased === null && decreased === null) ||
      (increased !== null && decreased !== null && increased !== decreased);
    if (!valid) {
      issues.push(
        validationIssue(
          'NATURE-MODIFIERS',
          `canonical/natures.json.records.${id}`,
          `Nature "${id}" must be neutral or raise one stat and lower a different one.`,
          'both stats present and different, or both absent',
          { increasedStat: increased, decreasedStat: decreased },
        ),
      );
    }
  }

  const battleRules = families.get(BASE_TABLE_FAMILY_IDS.battleRules)?.records ?? {};
  const battleRuleIds = Object.keys(battleRules).sort(compareRecordIds);
  if (battleRuleIds.length !== 1) {
    issues.push(
      validationIssue(
        'CONTENT-COUNT-BATTLE-RULES',
        'design/battle-rules.json.records',
        `Expected exactly one battle-rules record, found ${battleRuleIds.length}.`,
        1,
        battleRuleIds.length,
      ),
    );
  }
  const parsedRules = battleRulesSchema.safeParse(battleRules[BATTLE_RULES_ID]);
  if (parsedRules.success) {
    const rules = parsedRules.data;
    const location = `design/battle-rules.json.records.${BATTLE_RULES_ID}`;
    if (rules.levelCap !== 100) {
      issues.push(
        validationIssue(
          'RULES-LEVEL-CAP',
          `${location}.levelCap`,
          'The level cap is 100.',
          100,
          rules.levelCap,
        ),
      );
    }
    if (rules.stats.ivs !== 31) {
      issues.push(
        validationIssue(
          'RULES-STATS-IVS',
          `${location}.stats.ivs`,
          'Every Pokémon has flat 31 IVs.',
          31,
          rules.stats.ivs,
        ),
      );
    }
    if (rules.stats.evs !== 0) {
      issues.push(
        validationIssue(
          'RULES-STATS-EVS',
          `${location}.stats.evs`,
          'Every Pokémon has 0 EVs.',
          0,
          rules.stats.evs,
        ),
      );
    }
    const expectedExpShare = { alwaysOn: true };
    if (!deepEqual(rules.expShare, expectedExpShare)) {
      issues.push(
        validationIssue(
          'RULES-EXP-SHARE',
          `${location}.expShare`,
          'Exp. Share is always on.',
          expectedExpShare,
          rules.expShare,
        ),
      );
    }
    const expectedFriendship = { starting: 70 };
    if (!deepEqual(rules.friendship, expectedFriendship)) {
      issues.push(
        validationIssue(
          'RULES-FRIENDSHIP',
          `${location}.friendship`,
          'Friendship starts at 70.',
          expectedFriendship,
          rules.friendship,
        ),
      );
    }
    if (rules.obedienceCap !== null) {
      issues.push(
        validationIssue(
          'RULES-OBEDIENCE-CAP',
          `${location}.obedienceCap`,
          'There is no obedience cap.',
          null,
          rules.obedienceCap,
        ),
      );
    }
  }

  if (designTypes) {
    const allowlistSet = new Set(designTypes.records.map((entry) => entry.id));
    designTypes.records.forEach((entry, index) => {
      if (!(TYPE_IDS as readonly string[]).includes(entry.id)) {
        issues.push(
          validationIssue(
            'SCOPE-ALLOWLIST-INVALID',
            `design/types.json.records[${index}].id`,
            `Type "${entry.id}" is not one of the accepted in-scope types.`,
            EXPECTED_TYPE_IDS,
            entry.id,
          ),
        );
      }
    });
    for (const expectedId of EXPECTED_TYPE_IDS) {
      if (!allowlistSet.has(expectedId)) {
        issues.push(
          validationIssue(
            'SCOPE-ALLOWLIST-MISSING',
            'design/types.json.records',
            `The in-scope type allowlist is missing "${expectedId}".`,
            expectedId,
            undefined,
          ),
        );
      }
    }
    validateScopeAllowlist(
      {
        label: 'type',
        designFile: 'design/types.json',
        designDescription: 'design allowlist',
        canonicalFile: 'canonical/types.json',
        canonicalRecords: typeRecords,
        canonicalIds: typeIds,
        allowedIds: designTypes.records.map((entry) => entry.id),
      },
      issues,
    );
  }
}


function validateItemFacts(
  families: ReadonlyMap<string, FamilyRecords>,
  designItems: ItemsDesignFile | null,
  designItemEconomy: ItemEconomyDesignFile | null,
  itemCrosswalk: Record<string, Record<string, unknown>> | null,
  issues: ValidationIssue[],
): void {
  const itemRecords = families.get(ITEM_FAMILY_ID)?.records ?? {};
  const itemIds = Object.keys(itemRecords).sort(compareRecordIds);
  const economyRecords = families.get(ITEM_ECONOMY_FAMILY_ID)?.records ?? {};
  const economy = economyRecords as Record<string, ItemEconomyRecord>;
  const moveRecords = families.get(MOVE_FAMILY_ID)?.records ?? {};
  const designById = new Map(
    (designItems?.records ?? []).map((entry) => [entry.id, entry] as const),
  );

  if (itemIds.length !== EXPECTED_ITEM_COUNT) {
    issues.push(
      validationIssue(
        'CONTENT-COUNT-ITEMS',
        'canonical/items.json.records',
        `Expected ${EXPECTED_ITEM_COUNT} in-scope items, found ${itemIds.length}.`,
        EXPECTED_ITEM_COUNT,
        itemIds.length,
      ),
    );
  }
  if (designItems) {
    if (designItems.records.length !== EXPECTED_ITEM_COUNT) {
      issues.push(
        validationIssue(
          'CONTENT-COUNT-ITEM-ALLOWLIST',
          'design/items.json.records',
          `Expected ${EXPECTED_ITEM_COUNT} in-scope items in the design allowlist, found ${designItems.records.length}.`,
          EXPECTED_ITEM_COUNT,
          designItems.records.length,
        ),
      );
    }
    validateScopeAllowlist(
      {
        label: 'item',
        designFile: 'design/items.json',
        designDescription: 'design allowlist',
        canonicalFile: 'canonical/items.json',
        canonicalRecords: itemRecords,
        canonicalIds: itemIds,
        allowedIds: designItems.records.map((entry) => entry.id),
      },
      issues,
    );
    const roleCount = (role: string): number =>
      designItems.records.filter((entry) => entry.roles.includes(role as never)).length;
    const contractChecks: readonly [string, string, number, string][] = [
      ['held', 'ITEM-COUNT-HELD', EXPECTED_ITEM_COUNT_CONTRACT.held, 'held role'],
      ['ball', 'ITEM-COUNT-BALLS', EXPECTED_ITEM_COUNT_CONTRACT.balls, 'ball role'],
      ['tm', 'ITEM-COUNT-TMS', EXPECTED_ITEM_COUNT_CONTRACT.tms, 'TM role'],
      [
        'evolution',
        'ITEM-COUNT-EVOLUTION',
        EXPECTED_ITEM_COUNT_CONTRACT.evolution,
        'evolution role',
      ],
      [
        'form_change',
        'ITEM-COUNT-FORM-CHANGE',
        EXPECTED_ITEM_COUNT_CONTRACT.formChange,
        'form-change role',
      ],
      ['nature', 'ITEM-COUNT-MINTS', EXPECTED_ITEM_COUNT_CONTRACT.mints, 'mint role'],
    ];
    for (const [role, code, expected, label] of contractChecks) {
      const actual = roleCount(role);
      if (actual !== expected) {
        issues.push(
          validationIssue(
            code,
            `design/items.json.records`,
            `Expected ${expected} in-scope items with the ${label}, found ${actual}.`,
            expected,
            actual,
          ),
        );
      }
    }
  }

  if (Object.keys(economyRecords).length !== EXPECTED_ITEM_COUNT) {
    issues.push(
      validationIssue(
        'CONTENT-COUNT-ITEM-ECONOMY',
        'design/item-economy.json.records',
        `Expected ${EXPECTED_ITEM_COUNT} item-economy rows, found ${Object.keys(economyRecords).length}.`,
        EXPECTED_ITEM_COUNT,
        Object.keys(economyRecords).length,
      ),
    );
  }
  if (designItemEconomy && designItemEconomy.records.length !== EXPECTED_ITEM_COUNT) {
    issues.push(
      validationIssue(
        'CONTENT-COUNT-ITEM-ECONOMY-ALLOWLIST',
        'design/item-economy.json.records',
        `Expected ${EXPECTED_ITEM_COUNT} item-economy design rows, found ${designItemEconomy.records.length}.`,
        EXPECTED_ITEM_COUNT,
        designItemEconomy.records.length,
      ),
    );
  }

  const heldItems = itemIds.filter(
    (id) => (itemRecords[id] as unknown as ItemRecord).holdable,
  ).length;
  if (heldItems !== EXPECTED_ITEM_COUNT_CONTRACT.held) {
    issues.push(
      validationIssue(
        'ITEM-COUNT-HELD',
        'canonical/items.json.records',
        `Expected ${EXPECTED_ITEM_COUNT_CONTRACT.held} held items, found ${heldItems}.`,
        EXPECTED_ITEM_COUNT_CONTRACT.held,
        heldItems,
      ),
    );
  }
  const ballItems = itemIds.filter(
    (id) => (itemRecords[id] as unknown as ItemRecord).ball !== undefined,
  );
  if (ballItems.length !== EXPECTED_ITEM_COUNT_CONTRACT.balls) {
    issues.push(
      validationIssue(
        'ITEM-COUNT-BALLS',
        'canonical/items.json.records',
        `Expected ${EXPECTED_ITEM_COUNT_CONTRACT.balls} balls, found ${ballItems.length}.`,
        EXPECTED_ITEM_COUNT_CONTRACT.balls,
        ballItems.length,
      ),
    );
  }
  const tmItems = itemIds.filter(
    (id) => (itemRecords[id] as unknown as ItemRecord).tm !== undefined,
  );
  if (tmItems.length !== EXPECTED_ITEM_COUNT_CONTRACT.tms) {
    issues.push(
      validationIssue(
        'ITEM-COUNT-TMS',
        'canonical/items.json.records',
        `Expected ${EXPECTED_ITEM_COUNT_CONTRACT.tms} TMs, found ${tmItems.length}.`,
        EXPECTED_ITEM_COUNT_CONTRACT.tms,
        tmItems.length,
      ),
    );
  }

  for (const [id, raw] of Object.entries(economyRecords)) {
    const row = raw as unknown as ItemEconomyRecord;
    if (itemRecords[id] === undefined) {
      issues.push(
        validationIssue(
          'ITEM-ECONOMY-UNKNOWN-ITEM',
          `design/item-economy.json.records.${id}.itemId`,
          `Item-economy row "${id}" references an item absent from canonical data.`,
          'a canonical item id',
          row.itemId,
        ),
      );
      continue;
    }
    if (row.sold) {
      if (row.buyPrice === null || row.sellPrice === null) {
        issues.push(
          validationIssue(
            'ITEM-ECONOMY-PRICE',
            `design/item-economy.json.records.${id}`,
            `Sold item "${id}" needs positive buy and sell prices.`,
            'positive buy and sell prices',
            [row.buyPrice, row.sellPrice],
          ),
        );
      } else if (row.sellPrice !== Math.floor(row.buyPrice / 2)) {
        issues.push(
          validationIssue(
            'ITEM-ECONOMY-SELL-PRICE',
            `design/item-economy.json.records.${id}.sellPrice`,
            `Sold item "${id}" must sell for half its buy price.`,
            Math.floor(row.buyPrice / 2),
            row.sellPrice,
          ),
        );
      }
      if (row.shopTier === null) {
        issues.push(
          validationIssue(
            'ITEM-ECONOMY-SHOP-TIER',
            `design/item-economy.json.records.${id}.shopTier`,
            `Sold item "${id}" needs a shop tier.`,
            'a shop tier',
            null,
          ),
        );
      }
      if (row.vendor === null) {
        issues.push(
          validationIssue(
            'ITEM-ECONOMY-VENDOR',
            `design/item-economy.json.records.${id}.vendor`,
            `Sold item "${id}" needs a vendor.`,
            'a vendor',
            null,
          ),
        );
      }
    } else {
      if (row.buyPrice !== null || row.sellPrice !== null) {
        issues.push(
          validationIssue(
            'ITEM-ECONOMY-PRICE',
            `design/item-economy.json.records.${id}`,
            `Item "${id}" is not sold and must not carry prices.`,
            [null, null],
            [row.buyPrice, row.sellPrice],
          ),
        );
      }
      if (row.shopTier !== null) {
        issues.push(
          validationIssue(
            'ITEM-ECONOMY-SHOP-TIER',
            `design/item-economy.json.records.${id}.shopTier`,
            `Item "${id}" is not sold and must not carry a shop tier.`,
            null,
            row.shopTier,
          ),
        );
      }
      if (row.vendor !== null) {
        issues.push(
          validationIssue(
            'ITEM-ECONOMY-VENDOR',
            `design/item-economy.json.records.${id}.vendor`,
            `Item "${id}" is not sold and must not carry a vendor.`,
            null,
            row.vendor,
          ),
        );
      }
    }
  }
  for (const id of itemIds) {
    if (economyRecords[id] === undefined) {
      issues.push(
        validationIssue(
          'ITEM-ECONOMY-MISSING',
          `design/item-economy.json.records.${id}`,
          `Canonical item "${id}" has no item-economy row.`,
          'one item-economy row per item',
          undefined,
        ),
      );
    }
  }
  const obtainableHeld = itemIds.filter(
    (id) =>
      (itemRecords[id] as unknown as ItemRecord).holdable &&
      economy[id]?.obtainable === true,
  ).length;
  if (obtainableHeld !== EXPECTED_ITEM_COUNT_CONTRACT.obtainableHeld) {
    issues.push(
      validationIssue(
        'ITEM-COUNT-HELD-OBTAINABLE',
        'design/item-economy.json.records',
        `Expected ${EXPECTED_ITEM_COUNT_CONTRACT.obtainableHeld} obtainable held items, found ${obtainableHeld}.`,
        EXPECTED_ITEM_COUNT_CONTRACT.obtainableHeld,
        obtainableHeld,
      ),
    );
  }

  if (itemCrosswalk) {
    const pokeapiCount = Object.values(itemCrosswalk).filter(
      (entry) => entry.pokeapi !== undefined,
    ).length;
    if (pokeapiCount !== 321) {
      issues.push(
        validationIssue(
          'ITEM-CROSSWALK-POKEAPI-COUNT',
          'crosswalk/items.json.records',
          `Expected 321 items with a PokeAPI source row, found ${pokeapiCount}.`,
          321,
          pokeapiCount,
        ),
      );
    }
    const showdownCount = Object.values(itemCrosswalk).filter(
      (entry) => entry.showdown !== undefined,
    ).length;
    if (showdownCount !== 261) {
      issues.push(
        validationIssue(
          'ITEM-CROSSWALK-SHOWDOWN-COUNT',
          'crosswalk/items.json.records',
          `Expected 261 items with a Showdown source row, found ${showdownCount}.`,
          261,
          showdownCount,
        ),
      );
    }
  }

  for (const id of itemIds) {
    const item = itemRecords[id] as unknown as ItemRecord;
    const design = designById.get(id);
    const crosswalkEntry = itemCrosswalk?.[id];
    const isHeldRole = design?.roles.includes('held') ?? item.holdable;
    if (isHeldRole) {
      if (item.behavior.kind !== 'handler') {
        issues.push(
          validationIssue(
            'ITEM-HANDLER-MISSING',
            `canonical/items.json.records.${id}.behavior`,
            `Held item "${id}" needs a handler id.`,
            'a registered item handler',
            item.behavior.kind,
          ),
        );
      } else if (!HANDLER_REGISTRY.has('item', item.behavior.handlerId)) {
        issues.push(
          validationIssue(
            'ITEM-HANDLER-UNREGISTERED',
            `canonical/items.json.records.${id}.behavior.handlerId`,
            `Held item "${id}" handler "${item.behavior.handlerId}" is not declared in the code-owned handler registry.`,
            'a registered item handler',
            item.behavior.handlerId,
          ),
        );
      }
      if (crosswalkEntry?.showdown === undefined) {
        issues.push(
          validationIssue(
            'ITEM-CROSSWALK-SHOWDOWN-MISSING',
            `crosswalk/items.json.records.${id}.showdown`,
            `Held item "${id}" needs a Showdown crosswalk key.`,
            'a Showdown item key',
            undefined,
          ),
        );
      }
    } else if (
      item.behavior.kind === 'handler' &&
      !HANDLER_REGISTRY.has('item', item.behavior.handlerId)
    ) {
      issues.push(
        validationIssue(
          'ITEM-HANDLER-UNREGISTERED',
          `canonical/items.json.records.${id}.behavior.handlerId`,
          `Item "${id}" handler "${item.behavior.handlerId}" is not declared in the code-owned handler registry.`,
          'a registered item handler',
          item.behavior.handlerId,
        ),
      );
    }

    if (design !== undefined) {
      if (design.roles.includes('ball') && item.ball === undefined) {
        issues.push(
          validationIssue(
            'ITEM-BALL-OVERLAY-MISSING',
            `canonical/items.json.records.${id}.ball`,
            `Ball item "${id}" is missing its catch modifiers.`,
            'a ball overlay',
            undefined,
          ),
        );
      }
      if (!design.roles.includes('ball') && item.ball !== undefined) {
        issues.push(
          validationIssue(
            'ITEM-BALL-OVERLAY-UNEXPECTED',
            `canonical/items.json.records.${id}.ball`,
            `Item "${id}" carries ball modifiers without the ball role.`,
            'no ball overlay',
            id,
          ),
        );
      }
      if (design.roles.includes('tm') && item.tm === undefined) {
        issues.push(
          validationIssue(
            'ITEM-TM-OVERLAY-MISSING',
            `canonical/items.json.records.${id}.tm`,
            `TM item "${id}" is missing its one-move overlay.`,
            'a move overlay',
            undefined,
          ),
        );
      }
      if (!design.roles.includes('tm') && item.tm !== undefined) {
        issues.push(
          validationIssue(
            'ITEM-TM-OVERLAY-UNEXPECTED',
            `canonical/items.json.records.${id}.tm`,
            `Item "${id}" carries a TM overlay without the tm role.`,
            'no TM overlay',
            id,
          ),
        );
      }
    }

    if (item.tm) {
      const move = moveRecords[item.tm.moveId];
      if (move === undefined) {
        issues.push(
          validationIssue(
            'ITEM-TM-MOVE-UNKNOWN',
            `canonical/items.json.records.${id}.tm.moveId`,
            `TM "${id}" overlays move "${item.tm.moveId}" which is absent from the canonical move table.`,
            'an in-scope move id',
            item.tm.moveId,
          ),
        );
      } else if (item.name !== `TM: ${String(move.name)}`) {
        issues.push(
          validationIssue(
            'ITEM-TM-NAME',
            `canonical/items.json.records.${id}.name`,
            `TM "${id}" name must match its overlaid move name.`,
            `TM: ${String(move.name)}`,
            item.name,
          ),
        );
      }
    }

    if (item.ball) {
      if (!HANDLER_REGISTRY.has('item', item.ball.handlerId)) {
        issues.push(
          validationIssue(
            'ITEM-HANDLER-UNREGISTERED',
            `canonical/items.json.records.${id}.ball.handlerId`,
            `Ball "${id}" handler "${item.ball.handlerId}" is not declared in the code-owned handler registry.`,
            'a registered item handler',
            item.ball.handlerId,
          ),
        );
      }
      if (crosswalkEntry?.showdown === undefined) {
        issues.push(
          validationIssue(
            'ITEM-CROSSWALK-SHOWDOWN-MISSING',
            `crosswalk/items.json.records.${id}.showdown`,
            `Ball "${id}" needs a Showdown crosswalk key.`,
            'a Showdown item key',
            undefined,
          ),
        );
      }
    }
  }

  const beast = itemRecords['beast-ball'] as unknown as ItemRecord | undefined;
  if (
    !beast?.ball ||
    beast.ball.baseMultiplier.kind !== 'fixed' ||
    beast.ball.baseMultiplier.value !== 5
  ) {
    issues.push(
      validationIssue(
        'ITEM-BALL-BEAST-MODIFIER',
        'canonical/items.json.records.beast-ball.ball.baseMultiplier',
        'Beast Ball must carry its 5× Ultra Beast base multiplier.',
        5,
        beast?.ball?.baseMultiplier,
      ),
    );
  }
  if (!beast?.ball || beast.ball.ultraBeastModifier.kind !== 'none') {
    issues.push(
      validationIssue(
        'ITEM-BALL-BEAST-MODIFIER',
        'canonical/items.json.records.beast-ball.ball.ultraBeastModifier',
        'Beast Ball has no Ultra Beast 0.1× penalty.',
        'none',
        beast?.ball?.ultraBeastModifier,
      ),
    );
  }
  const master = itemRecords['master-ball'] as unknown as ItemRecord | undefined;
  if (
    !master?.ball ||
    master.ball.baseMultiplier.kind !== 'guaranteed' ||
    master.ball.ultraBeastModifier.kind !== 'guaranteed'
  ) {
    issues.push(
      validationIssue(
        'ITEM-BALL-MASTER-MODIFIER',
        'canonical/items.json.records.master-ball.ball',
        'Master Ball must carry a guaranteed catch modifier.',
        'guaranteed',
        master?.ball,
      ),
    );
  }
  for (const id of ballItems) {
    if (id === 'master-ball' || id === 'beast-ball') continue;
    const ball = (itemRecords[id] as unknown as ItemRecord).ball!;
    if (
      ball.ultraBeastModifier.kind !== 'fixed' ||
      ball.ultraBeastModifier.value !== 0.1
    ) {
      issues.push(
        validationIssue(
          'ITEM-BALL-ULTRA-BEAST-MODIFIER',
          `canonical/items.json.records.${id}.ball.ultraBeastModifier`,
          `Ball "${id}" must apply the 0.1× Ultra Beast penalty.`,
          0.1,
          ball.ultraBeastModifier,
        ),
      );
    }
  }

  const masterEconomy = economy['master-ball'];
  if (!masterEconomy || masterEconomy.sold) {
    issues.push(
      validationIssue(
        'ITEM-BALL-MASTER-NOT-SOLD',
        'design/item-economy.json.records.master-ball.sold',
        'The Master Ball is never sold.',
        false,
        masterEconomy?.sold,
      ),
    );
  }
  const ballPrices: Readonly<Record<string, number>> = {
    'fast-ball': 1000,
    'friend-ball': 1000,
    'heavy-ball': 1000,
    'level-ball': 1000,
    'love-ball': 1000,
    'lure-ball': 1000,
    'moon-ball': 1000,
    'dream-ball': 3000,
    'beast-ball': 5000,
  };
  for (const [id, expected] of Object.entries(ballPrices)) {
    const row = economy[id];
    if (!row || row.buyPrice !== expected) {
      issues.push(
        validationIssue(
          'ITEM-BALL-PRICE',
          `design/item-economy.json.records.${id}.buyPrice`,
          `Ball "${id}" must have its accepted Poké Dollar price.`,
          expected,
          row?.buyPrice,
        ),
      );
    }
  }
}

const LEARNSET_METHOD_BY_DESIGN_CODE: Readonly<Record<string, string>> = {
  E: 'egg',
  L: 'level-up',
  M: 'machine',
  R: 'reminder',
  T: 'tutor',
  V: 'virtual-console',
};

interface LearnsetCoverageCounts {
  moves: number;
  tms: number;
  reminderCovered: number;
  machineOnly: number;
}

function validateLearnsetFacts(
  families: ReadonlyMap<string, FamilyRecords>,
  designMoves: MovesDesignFile | null,
  recordSources: ReadonlyMap<string, string>,
  recordGenerations: ReadonlyMap<string, number>,
  issues: ValidationIssue[],
): LearnsetCoverageCounts {
  const formRecords = families.get(FORM_FAMILY_ID)?.records ?? {};
  const learnsetRecords = families.get(LEARNSET_FAMILY_ID)?.records ?? {};
  const moveRecords = families.get(MOVE_FAMILY_ID)?.records ?? {};
  const allowedMoveIds = new Set(
    designMoves
      ? designMoves.records.map((entry) => entry.id)
      : Object.keys(moveRecords),
  );
  const excludedMoveIds = new Set<string>([
    ...EXCLUDED_MOVE_IDS,
    ...(designMoves?.outOfScope ?? []).map((entry) => entry.id),
  ]);
  const acceptedMethods = new Set<string>(LEARNSET_METHOD_IDS);
  const coverage = new Map<string, Set<string>>();
  const learnsetIds = Object.keys(learnsetRecords).sort(compareRecordIds);

  const sourceOf = (family: string, id: string, fallback: string): string =>
    recordSources.get(`${family}\u0000${id}`) ?? fallback;

  for (const id of learnsetIds) {
    const record = learnsetRecords[id]! as unknown as LearnsetRecord;
    const sourceFile = sourceOf(LEARNSET_FAMILY_ID, id, 'canonical/learnsets');
    const seenMoves = new Set<string>();
    record.entries.forEach((entry, entryIndex) => {
      const entryLocation = `${sourceFile}.records.${id}.entries[${entryIndex}]`;
      if (seenMoves.has(entry.moveId)) {
        issues.push(
          validationIssue(
            'LEARNSET-DUPLICATE-MOVE',
            `${entryLocation}.moveId`,
            `Learnset "${id}" lists move "${entry.moveId}" more than once.`,
            'one entry per move',
            entry.moveId,
          ),
        );
      }
      seenMoves.add(entry.moveId);
      const allowed = allowedMoveIds.has(entry.moveId);
      if (!allowed) {
        const excluded = excludedMoveIds.has(entry.moveId);
        issues.push(
          validationIssue(
            excluded ? 'LEARNSET-EXCLUDED-MOVE' : 'LEARNSET-MOVE-UNKNOWN',
            `${entryLocation}.moveId`,
            excluded
              ? `Learnset "${id}" references excluded move "${entry.moveId}".`
              : `Learnset "${id}" references move "${entry.moveId}" outside the in-scope allowlist.`,
            'an in-scope move id',
            entry.moveId,
          ),
        );
      }
      const validMethods = new Set<string>();
      for (const [method, rawValue] of Object.entries(entry.methods)) {
        const methodLocation = `${entryLocation}.methods.${method}`;
        if (method === 'S' || method === 'event') {
          issues.push(
            validationIssue(
              'LEARNSET-EVENT-ROW',
              methodLocation,
              `Learnset "${id}" for move "${entry.moveId}" carries an event row.`,
              'event rows stripped',
              method,
            ),
          );
          continue;
        }
        if (!acceptedMethods.has(method)) {
          issues.push(
            validationIssue(
              'LEARNSET-METHOD-UNKNOWN',
              methodLocation,
              `Learnset "${id}" for move "${entry.moveId}" uses unknown method "${method}".`,
              [...LEARNSET_METHOD_IDS],
              method,
            ),
          );
          continue;
        }
        if (method === 'level-up') {
          if (
            typeof rawValue !== 'number' ||
            !Number.isInteger(rawValue) ||
            rawValue < 1 ||
            rawValue > 100
          ) {
            issues.push(
              validationIssue(
                'LEARNSET-LEVEL-RANGE',
                methodLocation,
                `Learnset "${id}" for move "${entry.moveId}" has an illegal level-up level.`,
                '1..100',
                rawValue,
              ),
            );
            continue;
          }
        } else if (rawValue !== true) {
          issues.push(
            validationIssue(
              'LEARNSET-METHOD-VALUE',
              methodLocation,
              `Learnset "${id}" for move "${entry.moveId}" must mark method "${method}" as true.`,
              true,
              rawValue,
            ),
          );
          continue;
        }
        validMethods.add(method);
      }
      if (allowed && validMethods.size > 0) {
        const bucket = coverage.get(entry.moveId) ?? new Set<string>();
        for (const method of validMethods) bucket.add(method);
        coverage.set(entry.moveId, bucket);
      }
    });
  }

  const reminderMethods = new Set([
    'level-up',
    'egg',
    'tutor',
    'reminder',
    'virtual-console',
  ]);
  const unionMoveIds = [...coverage.keys()];
  const tmCount = unionMoveIds.filter((id) => coverage.get(id)!.has('machine')).length;
  const reminderCount = unionMoveIds.filter((id) =>
    [...coverage.get(id)!].some((method) => reminderMethods.has(method)),
  ).length;
  const machineOnlyCount = unionMoveIds.filter((id) => {
    const methods = coverage.get(id)!;
    return methods.size === 1 && methods.has('machine');
  }).length;
  const coverageChecks: readonly [string, number, number][] = [
    ['LEARNSET-COVERAGE-MOVES', EXPECTED_LEARNSET_MOVE_COUNT, unionMoveIds.length],
    ['LEARNSET-COVERAGE-TMS', EXPECTED_LEARNSET_TM_COUNT, tmCount],
    [
      'LEARNSET-COVERAGE-REMINDER',
      EXPECTED_LEARNSET_REMINDER_COUNT,
      reminderCount,
    ],
    [
      'LEARNSET-COVERAGE-MACHINE-ONLY',
      EXPECTED_LEARNSET_MACHINE_ONLY_COUNT,
      machineOnlyCount,
    ],
  ];
  for (const [code, expected, actual] of coverageChecks) {
    if (expected !== actual) {
      issues.push(
        validationIssue(
          code,
          'canonical/learnsets.records',
          `Learnset coverage check ${code} expects ${expected} and found ${actual}.`,
          expected,
          actual,
        ),
      );
    }
  }

  if (designMoves) {
    for (const entry of designMoves.records) {
      const expectedMethods = new Set<string>();
      for (const methodCode of entry.methods) {
        if (methodCode === 'S') continue;
        const method = LEARNSET_METHOD_BY_DESIGN_CODE[methodCode];
        if (method !== undefined) expectedMethods.add(method);
      }
      const derived = coverage.get(entry.id);
      if (derived === undefined) {
        issues.push(
          validationIssue(
            'LEARNSET-MOVE-UNCOVERED',
            `canonical/learnsets.records.${entry.id}`,
            `Allowed move "${entry.id}" is not covered by any learnset.`,
            [...expectedMethods].sort(compareRecordIds),
            [],
          ),
        );
        continue;
      }
      const expectedSorted = [...expectedMethods].sort(compareRecordIds);
      const derivedSorted = [...derived].sort(compareRecordIds);
      if (
        expectedSorted.length !== derivedSorted.length ||
        expectedSorted.some((method, index) => method !== derivedSorted[index])
      ) {
        issues.push(
          validationIssue(
            'LEARNSET-MOVE-METHODS',
            `canonical/learnsets.records.${entry.id}`,
            `Move "${entry.id}" learnset methods do not match the design move table.`,
            expectedSorted,
            derivedSorted,
          ),
        );
      }
    }
  }

  const referencedLearnsetIds = new Set<string>();
  const formGenerationCounts = new Map<number, number>();
  const checkedPlacement = new Set<string>();
  const checkPlacement = (
    learnsetId: string,
    formKey: string,
  ): void => {
    const formGeneration = recordGenerations.get(`${FORM_FAMILY_ID}\u0000${formKey}`);
    const learnsetGeneration = recordGenerations.get(
      `${LEARNSET_FAMILY_ID}\u0000${learnsetId}`,
    );
    if (
      formGeneration === undefined ||
      learnsetGeneration === undefined ||
      formGeneration === learnsetGeneration ||
      checkedPlacement.has(learnsetId)
    ) {
      return;
    }
    checkedPlacement.add(learnsetId);
    const learnsetSource = sourceOf(
      LEARNSET_FAMILY_ID,
      learnsetId,
      'canonical/learnsets',
    );
    issues.push(
      validationIssue(
        'LEARNSET-GENERATION-MISMATCH',
        `${learnsetSource}.records.${learnsetId}`,
        `Learnset "${learnsetId}" is stored under generation ${learnsetGeneration} but form "${formKey}" is stored under generation ${formGeneration}.`,
        formGeneration,
        learnsetGeneration,
      ),
    );
  };

  for (const key of Object.keys(formRecords).sort(compareRecordIds)) {
    const form = formRecords[key]! as unknown as FormRecord;
    const formSource = sourceOf(FORM_FAMILY_ID, key, 'canonical/forms');
    const learnsetId = form.learnsetId;
    if (learnsetId === undefined) {
      issues.push(
        validationIssue(
          'LEARNSET-FORM-MISSING',
          `${formSource}.records.${key}.learnsetId`,
          `Form "${key}" has no resolved learnset reference.`,
          'one learnset id',
          undefined,
        ),
      );
    } else {
      referencedLearnsetIds.add(learnsetId);
      const learnset = learnsetRecords[learnsetId];
      if (learnset === undefined) {
        issues.push(
          validationIssue(
            'LEARNSET-REFERENCE-UNKNOWN',
            `${formSource}.records.${key}.learnsetId`,
            `Form "${key}" references unknown learnset "${learnsetId}".`,
            'an existing learnset id',
            learnsetId,
          ),
        );
      } else {
        const record = learnset as unknown as LearnsetRecord;
        formGenerationCounts.set(
          record.generation,
          (formGenerationCounts.get(record.generation) ?? 0) + 1,
        );
        checkPlacement(learnsetId, key);
      }
    }
    for (const gender of ['male', 'female'] as const) {
      const overrideLearnsetId = form.genderOverrides?.[gender]?.learnsetId;
      if (overrideLearnsetId === undefined) continue;
      referencedLearnsetIds.add(overrideLearnsetId);
      if (learnsetRecords[overrideLearnsetId] === undefined) {
        issues.push(
          validationIssue(
            'LEARNSET-REFERENCE-UNKNOWN',
            `${formSource}.records.${key}.genderOverrides.${gender}.learnsetId`,
            `Form "${key}" gender override references unknown learnset "${overrideLearnsetId}".`,
            'an existing learnset id',
            overrideLearnsetId,
          ),
        );
      } else {
        checkPlacement(overrideLearnsetId, key);
      }
    }
  }

  for (const [generationKey, expected] of Object.entries(
    EXPECTED_LEARNSET_FORM_GENERATION_COUNTS,
  )) {
    const generation = Number(generationKey);
    const actual = formGenerationCounts.get(generation) ?? 0;
    if (actual !== expected) {
      issues.push(
        validationIssue(
          'LEARNSET-GENERATION-COUNTS',
          'canonical/learnsets.records',
          `Expected ${expected} forms resolved to a Generation ${generation} learnset, found ${actual}.`,
          expected,
          actual,
        ),
      );
    }
  }

  for (const id of learnsetIds) {
    if (referencedLearnsetIds.has(id)) continue;
    const sourceFile = sourceOf(LEARNSET_FAMILY_ID, id, 'canonical/learnsets');
    issues.push(
      validationIssue(
        'LEARNSET-UNREFERENCED',
        `${sourceFile}.records.${id}`,
        `Learnset "${id}" is not referenced by any form.`,
        'a form or gender-override reference',
        undefined,
      ),
    );
  }
  return {
    moves: unionMoveIds.length,
    tms: tmCount,
    reminderCovered: reminderCount,
    machineOnly: machineOnlyCount,
  };
}

function validateMergedRecordShapes(
  families: ReadonlyMap<string, FamilyRecords>,
  recordSources: ReadonlyMap<string, string>,
  issues: ValidationIssue[],
): void {
  const designFamilySchemas: ReadonlyMap<string, z.ZodTypeAny> = new Map<
    string,
    z.ZodTypeAny
  >([
    [STARTERS_FAMILY_ID, starterPoolEntrySchema],
    [STARTER_SELECTION_FAMILY_ID, starterSelectionRecordSchema],
    [LIMITS_FAMILY_ID, saveLimitRecordSchema],
    [UNIQUE_SPECIES_FAMILY_ID, uniqueSpeciesFactSchema],
    [VARIANT_FORMS_FAMILY_ID, variantFormFactSchema],
  ]);
  const designFamilySourceFiles: ReadonlyMap<string, string> = new Map([
    [STARTERS_FAMILY_ID, 'design/starters.json'],
    [STARTER_SELECTION_FAMILY_ID, 'design/starters.json'],
    [LIMITS_FAMILY_ID, 'design/limits.json'],
    [UNIQUE_SPECIES_FAMILY_ID, 'design/forms.json'],
    [VARIANT_FORMS_FAMILY_ID, 'design/forms.json'],
  ]);
  for (const [familyId, family] of families) {
    const definition = CANONICAL_FAMILIES.find(
      (candidate) => candidate.family === familyId,
    );
    const recordSchema =
      definition?.recordSchema ??
      (familyId === BASE_TABLE_FAMILY_IDS.battleRules
        ? battleRulesSchema
        : (designFamilySchemas.get(familyId) ?? null));
    const sourceFile =
      familyId === BASE_TABLE_FAMILY_IDS.battleRules
        ? 'design/battle-rules.json'
        : (definition?.files[0] ??
          designFamilySourceFiles.get(familyId) ??
          familyId);
    if (!recordSchema) continue;
    for (const [id, record] of Object.entries(family.records)) {
      const recordSourceFile =
        familyId === BASE_TABLE_FAMILY_IDS.battleRules
          ? 'design/battle-rules.json'
          : (recordSources.get(`${familyId}\u0000${id}`) ??
            designFamilySourceFiles.get(familyId) ??
            sourceFile);
      const parsed = recordSchema.safeParse(record);
      if (!parsed.success) {
        for (const issue of parsed.error.issues) {
          issues.push(
            validationIssue(
              'CONTENT-SCHEMA',
              appendPath(`${recordSourceFile}.records.${id}`, issue.path),
              issue.message,
            ),
          );
        }
      }
      const identityField = familyId === FORM_FAMILY_ID ? 'key' : 'id';
      if (record[identityField] !== id) {
        issues.push(
          validationIssue(
            'CONTENT-SCHEMA',
            `${recordSourceFile}.records.${id}.${identityField}`,
            `Record key "${id}" does not match its stored id.`,
            id,
            record[identityField],
          ),
        );
      }
    }
  }
}

export interface ProductionContentOptions {
  questsDir?: string;
  assetsDir?: string;
  mapsDir?: string;
  handlerRegistry?: readonly QuestHandlerDeclaration[];
  references?: QuestReferenceCatalog;
  expectations?: QuestCorpusExpectations;
  m1Gate?: boolean;
  m2Gate?: boolean;
  m3Gate?: boolean;
  /** Derive the M3 corpus report without turning its gaps into blocking issues. */
  m3Report?: boolean;
  /**
   * Starter selection source for the asset required-slot derivation. M1/slice
   * runs default to the checked-in M1 pin so the slice contract stays
   * independent of the mutable design selection; the cumulative M2 gate and
   * the whole-corpus asset report use the live design selection.
   */
  assetStarterSelection?: 'pinned' | 'live';
  handlerImplementationRegistry?: HandlerImplementationRegistry;
  /** Checked-in acceptance manifest carrying the recorded acquisition plan. */
  acceptanceManifestPath?: string;
}

/**
 * Zone field music is authored on the zone record and must resolve to a
 * declared music asset. Every zone the slice config owns names one; a zone
 * without a cue would leave the battle-end music effect with nothing to play.
 */
function validateZoneFieldMusic(
  families: ReadonlyMap<string, FamilyRecords>,
  designSlice: SliceDesignFile | null,
  issues: ValidationIssue[],
): void {
  const zones = families.get(ZONE_FAMILY_ID)?.records ?? {};
  const assets = families.get(ASSETS_FAMILY_ID)?.records ?? {};
  const location = (zoneId: string): string =>
    `design/encounters/${zoneId}.json.records[0].fieldMusicId`;
  for (const [zoneId, record] of Object.entries(zones)) {
    const fieldMusicId = (record as { fieldMusicId?: unknown }).fieldMusicId;
    if (fieldMusicId === undefined) continue;
    if (
      typeof fieldMusicId !== 'string' ||
      assetPartitionOf(fieldMusicId) !== 'music' ||
      assets[fieldMusicId] === undefined
    ) {
      issues.push(
        validationIssue(
          'ZONE-FIELD-MUSIC',
          location(zoneId),
          `Zone "${zoneId}" field music must reference a declared music asset.`,
          'a music asset id',
          fieldMusicId,
        ),
      );
    }
  }
  if (designSlice === null) return;
  for (const zoneId of designSlice.zoneIds) {
    const record = zones[zoneId] as { fieldMusicId?: unknown } | undefined;
    if (record === undefined) continue;
    if (typeof record.fieldMusicId !== 'string') {
      issues.push(
        validationIssue(
          'ZONE-FIELD-MUSIC',
          location(zoneId),
          `Slice zone "${zoneId}" must author its field music cue.`,
          'a music asset id',
          undefined,
        ),
      );
    }
  }
}

function loadProductionContent(
  contentDirInput: string,
  options: ProductionContentOptions = {},
): LoadedProductionContent {
  const contentDir = path.resolve(contentDirInput);
  const issues: ValidationIssue[] = [];
  const counts: ProductionCounts = {};
  const families = new Map<string, FamilyRecords>();
  const m1GateRequested = options.m1Gate === true;
  const m2GateRequested = options.m2Gate === true;
  const m3GateRequested = options.m3Gate === true;
  const requestedModes = [
    m1GateRequested ? 'm1' : null,
    m2GateRequested ? 'm2' : null,
    m3GateRequested ? 'm3' : null,
  ].filter((mode): mode is string => mode !== null);
  if (requestedModes.length > 1) {
    issues.push(
      validationIssue(
        'GATE-MODE-CONFLICT',
        'cli.gate',
        'The M1, M2, and M3 gate modes cannot run in the same invocation.',
        'one gate mode',
        requestedModes,
      ),
    );
  }
  const m1Gate = requestedModes.length === 1 && m1GateRequested;
  const m2Gate = requestedModes.length === 1 && m2GateRequested;
  const m3Gate = requestedModes.length === 1 && m3GateRequested;
  const m2ContractGate = m2Gate || m3Gate;

  const lock = loadJsonFile({
    filePath: path.join(contentDir, UPSTREAM_LOCK_FILE),
    location: UPSTREAM_LOCK_FILE,
    schema: upstreamLockSchema,
    schemaCode: 'PROVENANCE-LOCK-SCHEMA',
    issues,
  });
  if (lock) {
    issues.push(...validateUpstreamLock(lock));
    issues.push(...validateMovesRequiredFiles(lock));
    issues.push(...validateAbilitiesRequiredFiles(lock));
    if (existsSync(path.join(contentDir, 'design/roster.json'))) {
      issues.push(...validateSpeciesRequiredFiles(lock));
    }
    if (
      existsSync(path.join(contentDir, 'design/roster.json')) &&
      existsSync(path.join(contentDir, 'design/moves.json'))
    ) {
      issues.push(...validateLearnsetRequiredFiles(lock));
    }
    issues.push(...validateItemsRequiredFiles(lock));
  }

  const canonicalLoad = loadCanonicalFamilies(contentDir, issues);
  const canonical = canonicalLoad.families;
  applyOverrides(contentDir, canonical, issues);
  const {
    designTypes,
    designMoves,
    designAbilities,
    designRoster,
    designForms,
    designItems,
    designItemEconomy,
    designEvolutions,
    designStarters,
    designM1Gate,
    designM2Gate,
    designM3Gate,
    designLimits,
    designSlice,
    battleRulesFamily,
    itemEconomyFamily,
    startersFamily,
    starterSelectionFamily,
    limitsFamily,
  } = loadDesign(contentDir, issues);
  const gateSliceDesign =
    m2ContractGate && designM2Gate !== null
      ? designM2Gate.contentScope
      : designSlice;
  const canonicalEvolutionFacts = loadCanonicalEvolutionFacts(contentDir, issues);
  const encounterDesign = loadEncounterDesign(contentDir, issues);

  const merged = new Map(canonical);
  if (battleRulesFamily) {
    merged.set(BASE_TABLE_FAMILY_IDS.battleRules, battleRulesFamily);
  }
  if (itemEconomyFamily) {
    merged.set(ITEM_ECONOMY_FAMILY_ID, itemEconomyFamily);
  }
  if (startersFamily) {
    merged.set(STARTERS_FAMILY_ID, startersFamily);
  }
  if (starterSelectionFamily) {
    merged.set(STARTER_SELECTION_FAMILY_ID, starterSelectionFamily);
  }
  if (limitsFamily) {
    merged.set(LIMITS_FAMILY_ID, limitsFamily);
  }
  if (designEvolutions) {
    const evolutionRecords: Record<string, Record<string, unknown>> = {};
    designEvolutions.records.forEach((record, index) => {
      if (evolutionRecords[record.id] !== undefined) {
        issues.push(
          validationIssue(
            'EVOLUTION-DUPLICATE-ID',
            `design/evolutions.json.records[${index}].id`,
            `Duplicate evolution outcome id "${record.id}".`,
            'unique outcome id',
            record.id,
          ),
        );
        return;
      }
      evolutionRecords[record.id] = record as unknown as Record<string, unknown>;
    });
    merged.set(EVOLUTION_FAMILY_ID, {
      schemaVersion: designEvolutions.schemaVersion,
      records: evolutionRecords,
    });
  }
  for (const [familyId, family] of encounterDesign.families) {
    merged.set(familyId, family);
  }
  const uniquenessFamilies = buildUniquenessFamilies(
    merged,
    designForms,
    designEvolutions,
  );
  if (uniquenessFamilies) {
    for (const [familyId, family] of uniquenessFamilies) {
      merged.set(familyId, family);
    }
  }
  for (const [familyId, family] of merged) families.set(familyId, family);

  validateMergedRecordShapes(families, canonicalLoad.recordSources, issues);

  let itemCrosswalk: Record<string, Record<string, unknown>> | null = null;
  for (const definition of CANONICAL_FAMILIES) {
    const records = merged.get(definition.family)?.records ?? {};
    const crosswalk = validateCanonicalCrosswalk(
      definition,
      records,
      contentDir,
      issues,
    );
    if (definition.family === ITEM_FAMILY_ID) itemCrosswalk = crosswalk;
  }
  const rejectionReport = validateRejectionReport(
    contentDir,
    merged.get(BASE_TABLE_FAMILY_IDS.types)?.records ?? {},
    designTypes,
    merged.get(MOVE_FAMILY_ID)?.records ?? {},
    designMoves,
    merged.get(ABILITY_FAMILY_ID)?.records ?? {},
    designAbilities,
    merged.get(SPECIES_FAMILY_ID)?.records ?? {},
    designRoster,
    merged.get(ITEM_FAMILY_ID)?.records ?? {},
    designItems,
    merged.get(FORM_FAMILY_ID)?.records ?? {},
    designForms,
    issues,
  );
  validateBaseTableFacts(families, designTypes, issues);
  validateMoveFacts(families, designMoves, issues);
  validateAbilityFacts(families, designAbilities, issues);
  const speciesClassification = validateSpeciesFacts(
    families,
    designRoster,
    canonicalLoad.recordSources,
    issues,
  );
  validateFormDesignFacts(
    families,
    designForms,
    designItems,
    issues,
  );
  const learnsetCoverage = validateLearnsetFacts(
    families,
    designMoves,
    canonicalLoad.recordSources,
    canonicalLoad.recordGenerations,
    issues,
  );
  validateItemFacts(families, designItems, designItemEconomy, itemCrosswalk, issues);
  validateEncounterFacts(families, encounterDesign, designForms, issues);
  validateEvolutionFacts(
    families,
    designEvolutions,
    canonicalEvolutionFacts,
    designForms,
    designItems,
    issues,
  );
  validateStarterFacts(
    families,
    designStarters,
    designForms,
    designEvolutions,
    issues,
  );
  validateM1GatePin(designM1Gate, designStarters, issues);
  validateM2GatePin(designM2Gate, designStarters, issues);
  if (
    (m1Gate || m2ContractGate) &&
    designM1Gate === null &&
    !existsSync(path.join(contentDir, 'design/m1-gate.json'))
  ) {
    issues.push(
      validationIssue(
        'M1-GATE-PIN-MISSING',
        'design/m1-gate.json',
        'The checked-in M1 content configuration pin is required for a gate run.',
        'a checked-in M1 gate pin',
        undefined,
      ),
    );
  }
  if (
    m2ContractGate &&
    designM2Gate === null &&
    !existsSync(path.join(contentDir, 'design/m2-gate.json'))
  ) {
    issues.push(
      validationIssue(
        'M2-GATE-PIN-MISSING',
        'design/m2-gate.json',
        'The checked-in M2 content configuration pin is required for an M2 or M3 gate run.',
        'a checked-in M2 gate pin',
        undefined,
      ),
    );
  }
  if (
    (m3Gate || options.m3Report === true) &&
    designM3Gate === null &&
    !existsSync(path.join(contentDir, 'design/m3-gate.json'))
  ) {
    issues.push(
      validationIssue(
        'M3-GATE-CONFIG-MISSING',
        'design/m3-gate.json',
        'The checked-in M3 corpus expectations are required for an M3 gate run.',
        'a checked-in M3 gate configuration',
        undefined,
      ),
    );
  }
  validateLimitFacts(families, designLimits, designForms, issues);
  validateUniquenessFacts(families, designForms, designEvolutions, issues);

  counts.types = Object.keys(merged.get(BASE_TABLE_FAMILY_IDS.types)?.records ?? {}).length;
  counts.typeChartRows = Object.keys(
    merged.get(BASE_TABLE_FAMILY_IDS.typeChart)?.records ?? {},
  ).length;
  counts.typeChartCells = Object.values(
    merged.get(BASE_TABLE_FAMILY_IDS.typeChart)?.records ?? {},
  ).reduce(
    (total, raw) =>
      total +
      Object.keys(
        (raw as { multipliers?: Record<string, number> }).multipliers ?? {},
      ).length,
    0,
  );
  counts.natures = Object.keys(merged.get(BASE_TABLE_FAMILY_IDS.natures)?.records ?? {}).length;
  counts.moves = Object.keys(merged.get(MOVE_FAMILY_ID)?.records ?? {}).length;
  counts.abilities = Object.keys(
    merged.get(ABILITY_FAMILY_ID)?.records ?? {},
  ).length;
  counts.species = Object.keys(
    merged.get(SPECIES_FAMILY_ID)?.records ?? {},
  ).length;
  counts.forms = Object.keys(merged.get(FORM_FAMILY_ID)?.records ?? {}).length;
  const formKinds = { default: 0, regional: 0, persistent: 0, battle: 0 };
  for (const rule of designForms?.records ?? []) {
    formKinds[rule.kind] += 1;
  }
  counts.defaultForms = formKinds.default;
  counts.regionalForms = formKinds.regional;
  counts.persistentForms = formKinds.persistent;
  counts.battleForms = formKinds.battle;
  counts.legendarySpecies = speciesClassification.legendary;
  counts.mythicalSpecies = speciesClassification.mythical;
  counts.ultraBeastSpecies = speciesClassification.ultraBeast;
  counts.nonLegendaryParadoxSpecies =
    speciesClassification.nonLegendaryParadox;
  counts.legendaryAndParadoxSpecies =
    speciesClassification.legendaryAndParadox;
  counts.ordinarySpecies = speciesClassification.ordinary;
  counts.babySpecies = speciesClassification.baby;
  counts.learnsets = Object.keys(
    merged.get(LEARNSET_FAMILY_ID)?.records ?? {},
  ).length;
  counts.learnsetMoves = learnsetCoverage.moves;
  counts.learnsetTms = learnsetCoverage.tms;
  counts.learnsetReminderCovered = learnsetCoverage.reminderCovered;
  counts.learnsetMachineOnly = learnsetCoverage.machineOnly;
  counts.evolutionOutcomes = designEvolutions?.records.length ?? 0;
  counts.evolutionGraphEdges = Object.keys(
    merged.get(EVOLUTION_GRAPH_FAMILY_ID)?.records ?? {},
  ).length;
  const itemRecords = merged.get(ITEM_FAMILY_ID)?.records ?? {};
  const economyRecords = merged.get(ITEM_ECONOMY_FAMILY_ID)?.records ?? {};
  const itemIds = Object.keys(itemRecords);
  counts.items = itemIds.length;
  counts.itemEconomyRows = Object.keys(economyRecords).length;
  counts.heldItems = itemIds.filter(
    (id) => (itemRecords[id] as unknown as ItemRecord).holdable,
  ).length;
  counts.obtainableHeldItems = itemIds.filter(
    (id) =>
      (itemRecords[id] as unknown as ItemRecord).holdable &&
      (economyRecords[id] as unknown as ItemEconomyRecord | undefined)?.obtainable === true,
  ).length;
  counts.balls = itemIds.filter(
    (id) => (itemRecords[id] as unknown as ItemRecord).ball !== undefined,
  ).length;
  counts.tms = itemIds.filter(
    (id) => (itemRecords[id] as unknown as ItemRecord).tm !== undefined,
  ).length;
  const designItemRecords = designItems?.records ?? [];
  counts.evolutionItems = designItemRecords.filter((entry) =>
    entry.roles.includes('evolution'),
  ).length;
  counts.formChangeItems = designItemRecords.filter((entry) =>
    entry.roles.includes('form_change'),
  ).length;
  counts.mints = designItemRecords.filter((entry) => entry.roles.includes('nature')).length;
  counts.battleRules = Object.keys(
    merged.get(BASE_TABLE_FAMILY_IDS.battleRules)?.records ?? {},
  ).length;
  counts.rejections = rejectionReport?.records.length ?? 0;
  counts.habitats = Object.keys(
    merged.get(HABITAT_FAMILY_ID)?.records ?? {},
  ).length;
  counts.naturalHabitats = Object.values(
    merged.get(HABITAT_FAMILY_ID)?.records ?? {},
  ).filter((raw) => (raw as { natural?: boolean }).natural === true).length;
  counts.zones = Object.keys(merged.get(ZONE_FAMILY_ID)?.records ?? {}).length;
  const wildEntryRecords = merged.get(WILD_ENTRY_FAMILY_ID)?.records ?? {};
  counts.wildEntries = Object.keys(wildEntryRecords).length;
  const wildFormCounts = { regional: 0, persistent: 0 };
  for (const raw of Object.values(wildEntryRecords)) {
    const kind = (raw as { kind?: string }).kind;
    if (kind === 'regional-form') wildFormCounts.regional += 1;
    if (kind === 'persistent-form') wildFormCounts.persistent += 1;
  }
  counts.regionalWildForms = wildFormCounts.regional;
  counts.persistentWildForms = wildFormCounts.persistent;
  counts.wildForms = wildFormCounts.regional + wildFormCounts.persistent;
  counts.zoneAppearances = Object.keys(
    merged.get(ZONE_APPEARANCE_FAMILY_ID)?.records ?? {},
  ).length;
  counts.glasshouseExhibits = Object.keys(
    merged.get(GLASSHOUSE_EXHIBIT_FAMILY_ID)?.records ?? {},
  ).length;
  counts.starterPool = Object.keys(
    merged.get(STARTERS_FAMILY_ID)?.records ?? {},
  ).length;
  counts.limits = Object.keys(
    merged.get(LIMITS_FAMILY_ID)?.records ?? {},
  ).length;
  const uniqueSpeciesRecords =
    merged.get(UNIQUE_SPECIES_FAMILY_ID)?.records ?? {};
  counts.uniqueSpecies = Object.keys(uniqueSpeciesRecords).length;
  counts.variantFlags = Object.keys(
    merged.get(VARIANT_FORMS_FAMILY_ID)?.records ?? {},
  ).length;
  counts.perSaveAlternatives =
    designForms?.records.filter(
      (rule) => rule.perSaveAlternative !== undefined,
    ).length ?? 0;
  counts.dualRouteUniqueSpecies = Object.values(uniqueSpeciesRecords).filter(
    (record) => (record as { hasEvolutionRoute?: boolean }).hasEvolutionRoute === true,
  ).length;

  // Assets and maps compile before quests so the quest reference catalog sees
  // the authored lairs, waypoints, POIs, and zone bands (#82/#84). Lairs live
  // in compiled map metadata, not in a standalone content family.
  const assetsDir =
    options.assetsDir ?? path.join(path.dirname(contentDir), 'assets');
  const assetStarterSelection =
    options.assetStarterSelection ?? (m2ContractGate ? 'live' : 'pinned');
  let assetFamilies = families;
  if (assetStarterSelection === 'pinned' && designM1Gate !== null) {
    assetFamilies = new Map(families);
    assetFamilies.set(STARTER_SELECTION_FAMILY_ID, {
      schemaVersion: designStarters?.schemaVersion ?? 1,
      records: {
        [STARTER_SELECTION_RECORD_ID]: {
          id: STARTER_SELECTION_RECORD_ID,
          selection: designM1Gate.starterSelection,
        },
      },
    });
  }
  const assetRequiredScope: AssetRequiredScopeOverride | undefined =
    m2ContractGate && designM2Gate !== null
      ? {
          coverage: designM2Gate.assetScope.coverage,
          requiredArtSlots: designM2Gate.assetScope.requiredArtSlots,
          requiredAudioSlots: designM2Gate.assetScope.requiredAudioSlots,
          starterSpeciesIds: designM2Gate.starterSpeciesIds,
        }
      : undefined;
  const assets = loadAssetContent(
    assetsDir,
    assetFamilies,
    issues,
    assetRequiredScope === undefined
      ? {}
      : { requiredScope: assetRequiredScope },
  );
  counts.assets = assets.count;
  const assetCoverage = assets.coverage;
  const assetFixedRequiredSlots = assets.liveRequiredSlots;
  if (assets.family !== null) {
    families.set(ASSETS_FAMILY_ID, assets.family);
  }
  validateZoneFieldMusic(families, gateSliceDesign, issues);

  const mapsDir =
    options.mapsDir ?? path.join(path.dirname(contentDir), 'maps');
  const maps = loadMapContent(mapsDir, families, issues);
  counts.maps = maps.count;
  for (const [familyId, family] of maps.families) {
    families.set(familyId, family);
  }
  counts.worldIndexMaps = Object.keys(
    families.get(WORLD_INDEX_FAMILY_ID)?.records ?? {},
  ).length;

  // Ordinary-trainer classes and rosters are ordinary content families:
  // quest mini-boss references resolve through the same reference catalog.
  const trainers = loadTrainersContent(contentDir, families, issues);
  counts.trainerClasses = trainers.counts.trainerClasses;
  counts.trainerRosters = trainers.counts.trainerRosters;
  counts.trainerPlacements = trainers.counts.trainerPlacements;
  for (const [familyId, family] of trainers.families) {
    families.set(familyId, family);
  }

  const questsDir =
    options.questsDir ?? path.join(path.dirname(contentDir), 'quests');
  const questReferences =
    options.references ?? referenceCatalogFromFamilies(families);
  const quests = loadQuestContent(questsDir, {
    handlerRegistry:
      options.handlerRegistry ?? PRODUCTION_QUEST_HANDLER_REGISTRY,
    references:
      m1Gate
        ? { ...questReferences, requireHandoff: true }
        : questReferences,
    expectations: options.expectations,
  });
  issues.push(...quests.issues);
  counts.quests = quests.counts.quests;
  counts.cast = quests.counts.cast;
  counts.flags = quests.counts.flags;
  counts.dialogue = quests.counts.dialogue;
  counts.discoveries = quests.counts.discoveries;
  counts.interactions = quests.counts.interactions;
  for (const [familyId, family] of quests.families) {
    families.set(familyId, family);
  }

  // The slice's service families (shop stock and field tasks) are ordinary
  // content: authored before slice coverage so their roots resolve, and
  // cross-checked against the compiled maps.
  const services = loadServicesContent(contentDir, families, issues);
  counts.shops = services.counts.shops;
  counts.fieldTasks = services.counts.fieldTasks;
  for (const [familyId, family] of services.families) {
    families.set(familyId, family);
  }
  validateTrainerPlacements(families, trainers.zoneTiers, issues);

  // Gyms are ordinary content families too: the roster, Boss plan, and badge
  // are authored records resolved through the generic slice-root lookup.
  const gyms = loadGymsContent(contentDir, families, issues);
  counts.gyms = gyms.counts.gyms;
  for (const [familyId, family] of gyms.families) {
    families.set(familyId, family);
  }

  // Rival battles are authored content records: cast, fixed partners, the
  // accepted milestone, and the persistent win flag resolve through the same
  // generic pipeline as every other content family.
  const rivals = loadRivalsContent(contentDir, families, issues);
  counts.rivalBattles = rivals.counts.rivalBattles;
  for (const [familyId, family] of rivals.families) {
    families.set(familyId, family);
  }

  // The League family holds the accepted Elite Four and Champion gauntlet (and
  // reserves the field-lead category for the main-quest battle). Its roster
  // legality, site bindings, and persistent win records are validated here.
  const league = loadLeagueContent(contentDir, families, issues);
  counts.league = league.counts.league;
  for (const [familyId, family] of league.families) {
    families.set(familyId, family);
  }

  const battleUseItemIds = new Set(
    (designItems?.records ?? [])
      .filter((entry) => entry.battleUse === true)
      .map((entry) => entry.id),
  );

  let sliceCoverage: SliceCoverage | null = null;
  if (gateSliceDesign !== null) {
    const result = deriveSliceCoverage({
      families,
      sliceDesign: gateSliceDesign,
      // The slice is the M1 contract: its starter reachability comes from the
      // checked-in M1 pin, never from the mutable design selection that M2
      // flips to the full pool.
      starterSelection:
        designM1Gate?.starterSelection ?? designStarters?.selection ?? null,
      starterSelectionLocation:
        designM1Gate?.starterSelection === undefined
          ? 'design/starters.json.selection'
          : 'design/m1-gate.json.starterSelection',
      formDesignRules: designForms?.records ?? null,
      handlerRegistry: HANDLER_REGISTRY,
      handlerImplementationRegistry:
        options.handlerImplementationRegistry ?? HANDLER_IMPLEMENTATION_REGISTRY,
      battleUseItemIds,
      // The cumulative M2 gate keeps the slice-root contract but replaces the
      // M1 staging rule with full in-scope handler coverage below.
      gate: m1Gate || m2ContractGate,
      handlerGate: m1Gate,
    });
    issues.push(...result.issues);
    sliceCoverage = result.coverage;
    const sliceCounts = result.coverage.counts;
    counts.sliceWildEntries = sliceCounts.wildEntries;
    counts.sliceStarterSpecies = sliceCounts.starterSpecies;
    counts.sliceSpecies = sliceCounts.species;
    counts.sliceForms = sliceCounts.forms;
    counts.sliceMoves = sliceCounts.moves;
    counts.sliceAbilities = sliceCounts.abilities;
    counts.sliceItems = sliceCounts.items;
    counts.sliceBalls = sliceCounts.balls;
    counts.sliceEvolutionOutcomes = sliceCounts.evolutionOutcomes;
    counts.sliceMoveHandlers = sliceCounts.moveHandlers;
    counts.sliceAbilityHandlers = sliceCounts.abilityHandlers;
    counts.sliceItemHandlers = sliceCounts.itemHandlers;
    counts.sliceHandlersDeclaredM2 = sliceCounts.handlersDeclaredM2;
    counts.sliceHandlersUndeclared = sliceCounts.handlersUndeclared;
    counts.sliceHandlersUnimplemented = sliceCounts.handlersUnimplemented;
    counts.slicePendingRoots = sliceCounts.pendingRoots;
  }

  if (m2ContractGate) {
    const selection = designStarters?.selection ?? null;
    if (selection === null || selection.kind !== 'all') {
      issues.push(
        validationIssue(
          'M2-STARTER-SELECTION',
          'design/starters.json.selection',
          'The cumulative M2 gate requires the full-pool starter selection.',
          { kind: 'all' },
          selection,
        ),
      );
    }
  }

  const handlerCoverageResult = deriveHandlerCoverage({
    families,
    battleUseItemIds,
    handlerRegistry: HANDLER_REGISTRY,
    handlerImplementationRegistry:
      options.handlerImplementationRegistry ?? HANDLER_IMPLEMENTATION_REGISTRY,
    gate: m2ContractGate,
  });
  if (m2ContractGate) issues.push(...handlerCoverageResult.issues);
  const handlerCoverage = handlerCoverageResult.coverage;
  const handlerCounts = handlerCoverage.counts;
  counts.moveHandlers = handlerCounts.moveHandlers;
  counts.declarativeMoves = handlerCounts.declarativeMoves;
  counts.abilityHandlers = handlerCounts.abilityHandlers;
  counts.inertAbilities = handlerCounts.inertAbilities;
  counts.heldItemHandlers = handlerCounts.heldItemHandlers;
  counts.ballHandlers = handlerCounts.ballHandlers;
  counts.battleUseItems = handlerCounts.battleUseItems;
  counts.handlersInScope = handlerCounts.handlersInScope;
  counts.handlersDeclared = handlerCounts.handlersDeclared;
  counts.handlersImplemented = handlerCounts.handlersImplemented;
  counts.handlersUndeclared = handlerCounts.handlersUndeclared;
  counts.handlersUnimplemented = handlerCounts.handlersUnimplemented;
  counts.declaredUnimplemented = handlerCounts.declaredUnimplemented;

  let m3Corpus: M3CorpusReport | null = null;
  if ((m3Gate || options.m3Report === true) && designM3Gate !== null) {
    m3Corpus = deriveM3CorpusReport({
      families,
      assetCoverage,
      fixedRequiredArtSlots: assetFixedRequiredSlots.art,
      fixedRequiredAudioSlots: assetFixedRequiredSlots.audio,
      expectations: designM3Gate,
    });
  }

  validateServiceBindings(families, issues);
  validateGymBindings(families, issues);
  validateRivalBindings(families, issues);
  validateLeagueBindings(families, issues);

  return {
    issues,
    counts,
    families,
    designTypes,
    designMoves,
    designAbilities,
    designRoster,
    designForms,
    designItems,
    designItemEconomy,
    designEvolutions,
    designStarters,
    designM1Gate,
    designM2Gate,
    designM3Gate,
    designLimits,
    designSlice: gateSliceDesign,
    sliceCoverage,
    handlerCoverage,
    assetCoverage,
    assetFixedRequiredSlots,
    m3Corpus,
  };
}

interface PlannedChunk {
  familyId: string;
  schemaVersion: number;
  records: Record<string, Record<string, unknown>>;
  boot: boolean;
}

/**
 * Generated boot indexes. They carry only identity facts; species/form detail
 * stays in the lazy generation chunks outside the first-hour belt.
 */
function addGeneratedIndexFamilies(
  families: Map<string, FamilyRecords>,
  issues: ValidationIssue[],
): void {
  const speciesFamily = families.get(SPECIES_FAMILY_ID);
  if (speciesFamily) {
    const records: Record<string, Record<string, unknown>> = {};
    for (const id of Object.keys(speciesFamily.records).sort(compareRecordIds)) {
      const parsed = speciesRecordSchema.safeParse(speciesFamily.records[id]);
      if (!parsed.success) {
        for (const issue of parsed.error.issues) {
          issues.push(
            validationIssue(
              'CONTENT-SCHEMA',
              appendPath(`species.${id}`, issue.path),
              issue.message,
            ),
          );
        }
        continue;
      }
      const species = parsed.data;
      records[id] = speciesIndexRecordSchema.parse({
        id: species.id,
        dexNumber: species.dexNumber,
        name: species.name,
        generation: species.generation,
        defaultFormKey: species.defaultFormKey,
        formKeys: species.formKeys,
      });
    }
    families.set(SPECIES_INDEX_FAMILY_ID, {
      schemaVersion: CONTENT_INDEX_SCHEMA_VERSION,
      records,
    });
  }

  const formsFamily = families.get(FORM_FAMILY_ID);
  if (formsFamily) {
    const records: Record<string, Record<string, unknown>> = {};
    for (const key of Object.keys(formsFamily.records).sort(compareRecordIds)) {
      const parsed = formRuntimeRecordSchema.safeParse(formsFamily.records[key]);
      if (!parsed.success) {
        for (const issue of parsed.error.issues) {
          issues.push(
            validationIssue(
              'CONTENT-SCHEMA',
              appendPath(`forms.${key}`, issue.path),
              issue.message,
            ),
          );
        }
        continue;
      }
      const form = parsed.data;
      const genderLearnsetIds: { male?: string; female?: string } = {};
      for (const gender of ['male', 'female'] as const) {
        const learnsetId = form.genderOverrides?.[gender]?.learnsetId;
        if (learnsetId !== undefined) genderLearnsetIds[gender] = learnsetId;
      }
      records[key] = formIndexRecordSchema.parse({
        key: form.key,
        speciesId: form.speciesId,
        label: form.label,
        ...(form.learnsetId === undefined ? {} : { learnsetId: form.learnsetId }),
        ...(Object.keys(genderLearnsetIds).length === 0
          ? {}
          : { genderLearnsetIds }),
      });
    }
    families.set(FORM_INDEX_FAMILY_ID, {
      schemaVersion: CONTENT_INDEX_SCHEMA_VERSION,
      records,
    });
  }
}

interface BeltSelection {
  zoneIds: Set<string>;
  wildEntryIds: Set<string>;
  habitatIds: Set<string>;
  speciesIds: Set<string>;
  formKeys: Set<string>;
  learnsetIds: Set<string>;
}

function resolveBeltSelection(families: ReadonlyMap<string, FamilyRecords>): BeltSelection {
  const zones = families.get(ZONE_FAMILY_ID)?.records ?? {};
  const appearances = families.get(ZONE_APPEARANCE_FAMILY_ID)?.records ?? {};
  const wildEntries = families.get(WILD_ENTRY_FAMILY_ID)?.records ?? {};
  const species = families.get(SPECIES_FAMILY_ID)?.records ?? {};
  const forms = families.get(FORM_FAMILY_ID)?.records ?? {};

  const zoneIds = new Set<string>();
  const wildEntryIds = new Set<string>();
  const habitatIds = new Set<string>();
  for (const zone of Object.values(zones)) {
    if (zone.firstHourBelt !== true) continue;
    zoneIds.add(String(zone.id));
    for (const habitatId of [
      ...((zone.habitats as readonly unknown[] | undefined) ?? []),
      ...((zone.signatureHabitats as readonly unknown[] | undefined) ?? []),
    ]) {
      if (typeof habitatId === 'string') habitatIds.add(habitatId);
    }
  }

  const formKeys = new Set<string>();
  const speciesIds = new Set<string>();
  for (const appearance of Object.values(appearances)) {
    if (!zoneIds.has(String(appearance.zoneId))) continue;
    wildEntryIds.add(String(appearance.entryId));
    if (typeof appearance.habitatId === 'string') {
      habitatIds.add(appearance.habitatId);
    }
    const entry = wildEntries[String(appearance.entryId)];
    if (entry === undefined) continue;
    formKeys.add(String(entry.formKey));
    speciesIds.add(String(entry.speciesId));
  }
  for (const speciesId of speciesIds) {
    const speciesRecord = species[speciesId];
    if (speciesRecord !== undefined) {
      formKeys.add(String(speciesRecord.defaultFormKey));
    }
  }

  const learnsetIds = new Set<string>();
  const addLearnset = (value: unknown): void => {
    if (typeof value === 'string') learnsetIds.add(value);
  };
  for (const formKey of formKeys) {
    const form = forms[formKey];
    if (form === undefined) continue;
    addLearnset(form.learnsetId);
    const genderOverrides = form.genderOverrides as
      | Record<string, { learnsetId?: unknown } | undefined>
      | undefined;
    for (const gender of ['male', 'female'] as const) {
      addLearnset(genderOverrides?.[gender]?.learnsetId);
    }
  }

  return { zoneIds, wildEntryIds, habitatIds, speciesIds, formKeys, learnsetIds };
}

function planContentBundle(
  families: ReadonlyMap<string, FamilyRecords>,
  designForms: FormsDesignFile | null,
): { plan?: BundlePlan; issues: ValidationIssue[] } {
  const issues: ValidationIssue[] = [];

  const runtimeFamilies: Map<string, FamilyRecords> = new Map(families);
  if (designForms) {
    const formsFamily = families.get(FORM_FAMILY_ID);
    if (formsFamily) {
      const rulesByKey = new Map(
        designForms.records.map((rule) => [rule.id, rule] as const),
      );
      const joinedRecords: Record<string, Record<string, unknown>> = {};
      for (const [key, record] of Object.entries(formsFamily.records)) {
        const rule = rulesByKey.get(key);
        if (rule === undefined) {
          joinedRecords[key] = record;
          continue;
        }
        const parsed = formRuntimeRecordSchema.safeParse({
          ...record,
          design: rule,
        });
        if (!parsed.success) {
          for (const issue of parsed.error.issues) {
            issues.push(
              validationIssue(
                'CONTENT-SCHEMA',
                appendPath(`forms.${key}`, issue.path),
                issue.message,
              ),
            );
          }
          continue;
        }
        joinedRecords[key] = parsed.data as unknown as Record<string, unknown>;
      }
      runtimeFamilies.set(FORM_FAMILY_ID, {
        schemaVersion: formsFamily.schemaVersion,
        records: joinedRecords,
      });
    }
  }
  if (issues.length > 0) return { issues };

  addGeneratedIndexFamilies(runtimeFamilies, issues);
  if (issues.length > 0) return { issues };

  const belt = resolveBeltSelection(runtimeFamilies);
  const questFamilyIds = new Set<string>(Object.values(QUEST_FAMILY_IDS));
  const chunkPlans = new Map<string, PlannedChunk>();
  const familyIndexes = new Map<string, Record<string, string>>();
  const familySchemaVersions = new Map<string, number>();

  const addChunk = (
    familyId: string,
    schemaVersion: number,
    chunkId: string,
    records: Record<string, Record<string, unknown>>,
    boot: boolean,
  ): void => {
    if (chunkPlans.has(chunkId)) {
      issues.push(
        validationIssue(
          'CONTENT-BUNDLE-CHUNK',
          `chunks.${chunkId}`,
          `Chunk id "${chunkId}" is produced more than once.`,
        ),
      );
      return;
    }
    chunkPlans.set(chunkId, { familyId, schemaVersion, records, boot });
    const index = familyIndexes.get(familyId) ?? {};
    familyIndexes.set(familyId, index);
    familySchemaVersions.set(familyId, schemaVersion);
    for (const recordId of Object.keys(records)) {
      if (index[recordId] !== undefined) {
        issues.push(
          validationIssue(
            'CONTENT-BUNDLE-RECORD',
            `${familyId}.${recordId}`,
            `Record "${recordId}" is assigned to more than one chunk.`,
          ),
        );
        continue;
      }
      index[recordId] = chunkId;
    }
  };

  const speciesFamily = runtimeFamilies.get(SPECIES_FAMILY_ID);
  const formsFamily = runtimeFamilies.get(FORM_FAMILY_ID);
  const learnsetsFamily = runtimeFamilies.get(LEARNSET_FAMILY_ID);
  const speciesGeneration = new Map<string, number>();
  const formGeneration = new Map<string, number>();

  if (speciesFamily) {
    const bootRecords: Record<string, Record<string, unknown>> = {};
    const lazyRecords = new Map<number, Record<string, Record<string, unknown>>>();
    for (const id of Object.keys(speciesFamily.records).sort(compareRecordIds)) {
      const record = speciesFamily.records[id]!;
      const generation = Number(record.generation);
      if (!Number.isInteger(generation) || generation < 1 || generation > 9) {
        issues.push(
          validationIssue(
            'CONTENT-BUNDLE-GENERATION',
            `species.${id}.generation`,
            `Species "${id}" has no generation chunk assignment.`,
          ),
        );
        continue;
      }
      speciesGeneration.set(id, generation);
      if (belt.speciesIds.has(id)) {
        bootRecords[id] = record;
      } else {
        const group = lazyRecords.get(generation) ?? {};
        group[id] = record;
        lazyRecords.set(generation, group);
      }
    }
    if (Object.keys(bootRecords).length > 0) {
      addChunk(SPECIES_FAMILY_ID, speciesFamily.schemaVersion, 'species-belt', bootRecords, true);
    }
    for (let generation = 1; generation <= 9; generation += 1) {
      const records = lazyRecords.get(generation);
      if (records === undefined || Object.keys(records).length === 0) continue;
      addChunk(
        SPECIES_FAMILY_ID,
        speciesFamily.schemaVersion,
        `species-gen-${String(generation).padStart(2, '0')}`,
        records,
        false,
      );
    }
  }

  if (formsFamily) {
    const bootRecords: Record<string, Record<string, unknown>> = {};
    const lazyRecords = new Map<number, Record<string, Record<string, unknown>>>();
    for (const key of Object.keys(formsFamily.records).sort(compareRecordIds)) {
      const record = formsFamily.records[key]!;
      const generation = speciesGeneration.get(String(record.speciesId));
      if (generation === undefined) {
        issues.push(
          validationIssue(
            'CONTENT-BUNDLE-GENERATION',
            `forms.${key}.speciesId`,
            `Form "${key}" has no species generation chunk assignment.`,
          ),
        );
        continue;
      }
      formGeneration.set(key, generation);
      if (belt.formKeys.has(key)) {
        bootRecords[key] = record;
      } else {
        const group = lazyRecords.get(generation) ?? {};
        group[key] = record;
        lazyRecords.set(generation, group);
      }
    }
    if (Object.keys(bootRecords).length > 0) {
      addChunk(FORM_FAMILY_ID, formsFamily.schemaVersion, 'forms-belt', bootRecords, true);
    }
    for (let generation = 1; generation <= 9; generation += 1) {
      const records = lazyRecords.get(generation);
      if (records === undefined || Object.keys(records).length === 0) continue;
      addChunk(
        FORM_FAMILY_ID,
        formsFamily.schemaVersion,
        `forms-gen-${String(generation).padStart(2, '0')}`,
        records,
        false,
      );
    }
  }

  if (learnsetsFamily) {
    const learnsetGeneration = new Map<string, number>();
    if (formsFamily) {
      for (const key of Object.keys(formsFamily.records).sort(compareRecordIds)) {
        const record = formsFamily.records[key]!;
        const generation = formGeneration.get(key);
        if (generation === undefined) continue;
        const add = (value: unknown): void => {
          if (typeof value !== 'string') return;
          const existing = learnsetGeneration.get(value);
          if (existing === undefined || generation < existing) {
            learnsetGeneration.set(value, generation);
          }
        };
        add(record.learnsetId);
        const genderOverrides = record.genderOverrides as
          | Record<string, { learnsetId?: unknown } | undefined>
          | undefined;
        for (const gender of ['male', 'female'] as const) {
          add(genderOverrides?.[gender]?.learnsetId);
        }
      }
    }
    const bootRecords: Record<string, Record<string, unknown>> = {};
    const lazyRecords = new Map<number, Record<string, Record<string, unknown>>>();
    for (const id of Object.keys(learnsetsFamily.records).sort(compareRecordIds)) {
      const record = learnsetsFamily.records[id]!;
      if (belt.learnsetIds.has(id)) {
        bootRecords[id] = record;
        continue;
      }
      let generation = learnsetGeneration.get(id);
      if (generation === undefined) {
        const fallback = Number(record.generation);
        if (Number.isInteger(fallback) && fallback >= 1 && fallback <= 9) {
          generation = fallback;
        }
      }
      if (generation === undefined) {
        issues.push(
          validationIssue(
            'CONTENT-BUNDLE-GENERATION',
            `learnsets.${id}.generation`,
            `Learnset "${id}" has no generation chunk assignment.`,
          ),
        );
        continue;
      }
      const group = lazyRecords.get(generation) ?? {};
      group[id] = record;
      lazyRecords.set(generation, group);
    }
    if (Object.keys(bootRecords).length > 0) {
      addChunk(
        LEARNSET_FAMILY_ID,
        learnsetsFamily.schemaVersion,
        'learnsets-belt',
        bootRecords,
        true,
      );
    }
    for (let generation = 1; generation <= 9; generation += 1) {
      const records = lazyRecords.get(generation);
      if (records === undefined || Object.keys(records).length === 0) continue;
      addChunk(
        LEARNSET_FAMILY_ID,
        learnsetsFamily.schemaVersion,
        `learnsets-gen-${String(generation).padStart(2, '0')}`,
        records,
        false,
      );
    }
  }

  for (const familyId of [...runtimeFamilies.keys()].sort(compareRecordIds)) {
    const family = runtimeFamilies.get(familyId)!;
    if (
      familyId === SPECIES_FAMILY_ID ||
      familyId === FORM_FAMILY_ID ||
      familyId === LEARNSET_FAMILY_ID
    ) {
      continue;
    }
    if (familyId === ZONE_APPEARANCE_FAMILY_ID) {
      const byZone = new Map<string, Record<string, Record<string, unknown>>>();
      for (const id of Object.keys(family.records).sort(compareRecordIds)) {
        const record = family.records[id]!;
        const zoneId = String(record.zoneId);
        const group = byZone.get(zoneId) ?? {};
        group[id] = record;
        byZone.set(zoneId, group);
      }
      for (const zoneId of [...byZone.keys()].sort(compareRecordIds)) {
        addChunk(
          familyId,
          family.schemaVersion,
          `encounters-${zoneId}`,
          byZone.get(zoneId)!,
          belt.zoneIds.has(zoneId),
        );
      }
      continue;
    }
    if (familyId === GLASSHOUSE_EXHIBIT_FAMILY_ID) {
      if (Object.keys(family.records).length > 0) {
        addChunk(
          familyId,
          family.schemaVersion,
          'encounters-glasshouse',
          family.records,
          false,
        );
      }
      continue;
    }
    if (
      familyId === ZONE_FAMILY_ID ||
      familyId === HABITAT_FAMILY_ID ||
      familyId === WILD_ENTRY_FAMILY_ID
    ) {
      const selected =
        familyId === ZONE_FAMILY_ID
          ? belt.zoneIds
          : familyId === HABITAT_FAMILY_ID
            ? belt.habitatIds
            : belt.wildEntryIds;
      const bootRecords: Record<string, Record<string, unknown>> = {};
      const lazyRecords: Record<string, Record<string, unknown>> = {};
      for (const id of Object.keys(family.records).sort(compareRecordIds)) {
        const record = family.records[id]!;
        if (selected.has(id)) bootRecords[id] = record;
        else lazyRecords[id] = record;
      }
      if (Object.keys(bootRecords).length > 0) {
        addChunk(
          familyId,
          family.schemaVersion,
          `${familyId}-boot`,
          bootRecords,
          true,
        );
      }
      if (Object.keys(lazyRecords).length > 0) {
        addChunk(
          familyId,
          family.schemaVersion,
          `${familyId}-lazy`,
          lazyRecords,
          false,
        );
      }
      continue;
    }
    if (familyId === MAPS_FAMILY_ID) {
      // One lazy chunk per map so entering a map loads exactly its scene data.
      for (const id of Object.keys(family.records).sort(compareRecordIds)) {
        addChunk(
          familyId,
          family.schemaVersion,
          `map-${id}`,
          { [id]: family.records[id]! },
          false,
        );
      }
      continue;
    }
    if (familyId === MAP_INDEX_FAMILY_ID) {
      addChunk(
        familyId,
        family.schemaVersion,
        'map-index-boot',
        family.records,
        true,
      );
      continue;
    }
    const lazy = questFamilyIds.has(familyId);
    if (lazy && Object.keys(family.records).length === 0) {
      // An empty quest family is manifest-registered without a chunk, so no
      // quest-family chunk ever enters boot or the lazy chunk list.
      familyIndexes.set(familyId, {});
      familySchemaVersions.set(familyId, family.schemaVersion);
      continue;
    }
    addChunk(
      familyId,
      family.schemaVersion,
      `${familyId}-${lazy ? 'lazy' : 'boot'}`,
      family.records,
      !lazy,
    );
  }

  if (issues.length > 0) return { issues };

  const chunkFiles = new Map<string, string>();
  const manifestChunks: ContentChunk[] = [];
  const bootChunkIds: string[] = [];
  for (const chunkId of [...chunkPlans.keys()].sort(compareRecordIds)) {
    const planned = chunkPlans.get(chunkId)!;
    const payload = {
      chunkId,
      familyId: planned.familyId,
      schemaVersion: planned.schemaVersion,
      records: planned.records,
    };
    const text = canonicalJson(payload);
    const contentHash = `sha256-${sha256Hex(text)}`;
    if (planned.familyId === MAPS_FAMILY_ID) {
      const gzipBytes = gzipSync(Buffer.from(text, 'utf8'), { level: 9 }).length;
      if (gzipBytes > MAP_MAX_GZIP_BYTES) {
        const firstRecordId = Object.keys(planned.records)[0] ?? chunkId;
        issues.push(
          validationIssue(
            'MAP-BUDGET',
            `maps.${firstRecordId}`,
            `Runtime map chunk "${chunkId}" is ${gzipBytes} gzip bytes, over the ${MAP_MAX_GZIP_BYTES}-byte budget.`,
            MAP_MAX_GZIP_BYTES,
            gzipBytes,
          ),
        );
      }
    }
    chunkFiles.set(`chunks/${contentHashDigest(contentHash)}.json`, text);
    manifestChunks.push({
      id: chunkId,
      contentHash,
      byteSize: utf8ByteLength(text),
      dependencies: [],
    });
    if (planned.boot) bootChunkIds.push(chunkId);
  }

  const manifestFamilies: ContentFamily[] = [];
  for (const familyId of [...familyIndexes.keys()].sort(compareRecordIds)) {
    const records = familyIndexes.get(familyId)!;
    manifestFamilies.push({
      id: familyId,
      schemaVersion: familySchemaVersions.get(familyId)!,
      records: Object.fromEntries(
        Object.entries(records).sort(([left], [right]) =>
          compareRecordIds(left, right),
        ),
      ),
    });
  }

  const body: ContentManifestBody = {
    formatVersion: CONTENT_FORMAT_VERSION,
    bootChunks: bootChunkIds.sort(compareRecordIds),
    chunks: manifestChunks,
    families: manifestFamilies,
  };
  const contentVersion = computeContentVersion(body);
  const manifest: ContentManifest = { ...body, contentVersion };
  const manifestValidation = validateContentManifest(manifest);
  if (manifestValidation.issues.length > 0) {
    issues.push(...manifestValidation.issues);
    return { issues };
  }
  if (manifest.families.some((family) => questFamilyIds.has(family.id))) {
    validateQuestManifestPlacement(manifest, issues);
    if (issues.length > 0) return { issues };
  }
  const files = new Map<string, string>();
  files.set('manifest.json', canonicalJson(manifest));
  for (const [name, content] of chunkFiles) files.set(name, content);
  const assetsFamily = runtimeFamilies.get(ASSETS_FAMILY_ID);
  if (assetsFamily !== undefined) {
    const entries = Object.values(assetsFamily.records).map((record) =>
      assetEntrySchema.parse(record),
    );
    files.set('ASSETS.md', renderAssetCredits(entries));
    files.set('OFL-NOTICES.md', renderOflNotices(entries));
  }
  return { plan: { manifest, files, contentVersion }, issues };
}

function applyAcquisitionPlanCounts(
  counts: ProductionCounts,
  planResult: AcquisitionPlanResult | null,
): ProductionCounts {
  if (planResult?.plan === null || planResult?.plan === undefined) return counts;
  return {
    ...counts,
    acquisitionPlanSteps: planResult.plan.counts.steps,
    acquisitionPlanSpecies: planResult.plan.counts.species,
    acquisitionPlanVariantFlags: planResult.plan.counts.variantFlags,
    acquisitionPlanQuests: planResult.plan.counts.quests,
  };
}

function acquisitionPlanReport(
  issues: readonly ValidationIssue[],
  counts: ProductionCounts,
  planResult: AcquisitionPlanResult | null = null,
  contentVersion?: string,
): AcquisitionPlanReport {
  const base = buildValidationReport(issues);
  return {
    ok: base.ok,
    scope: 'acquisition-plan',
    issues: base.issues,
    plan: planResult?.plan ?? null,
    planHash: planResult?.planHash ?? null,
    ...(contentVersion === undefined ? {} : { contentVersion }),
    counts: applyAcquisitionPlanCounts(counts, planResult),
  };
}

function deriveLoadedAcquisitionPlan(
  loaded: Awaited<ReturnType<typeof loadProductionContent>>,
  contentVersion: string,
  options: ProductionContentOptions = {},
  overrides: {
    bootstrapSeed?: number;
    starterSelection?: StarterSelectionConfig | null;
    target?: ProductionAcquisitionPlanTarget;
  } = {},
): AcquisitionPlanResult {
  const target =
    overrides.target ??
    (options.m3Gate === true ||
    (options.m2Gate === true && options.acceptanceManifestPath !== undefined)
      ? 'full'
      : 'slice');
  const starterSelection =
    overrides.starterSelection !== undefined
      ? overrides.starterSelection
      : target === 'full'
        ? (loaded.designStarters?.selection ??
          loaded.designM1Gate?.starterSelection ??
          null)
      : options.m1Gate === true
        ? (loaded.designM1Gate?.starterSelection ??
          loaded.designStarters?.selection ??
          null)
        : (options.m2Gate === true || options.m3Gate === true) &&
            loaded.designM2Gate !== null
          ? loaded.designM2Gate.starterSelection
        : (loaded.designStarters?.selection ??
          loaded.designM1Gate?.starterSelection ??
          null);
  const manifestPath = path.resolve(
    options.acceptanceManifestPath ?? 'acceptance/manifest.json',
  );
  const bootstrapSeed =
    overrides.bootstrapSeed ?? readAcceptanceBootstrapSeed(manifestPath);
  const starterChoice = deriveBootstrapStarterChoice({
    families: loaded.families,
    starterSelection,
    seed: bootstrapSeed,
  });
  const questHandlerIds: Record<string, string[]> = {};
  for (const declaration of options.handlerRegistry ??
    PRODUCTION_QUEST_HANDLER_REGISTRY) {
    if (declaration.scope === 'world') continue;
    const bucket = questHandlerIds[declaration.scope] ?? [];
    bucket.push(declaration.id);
    questHandlerIds[declaration.scope] = bucket;
  }
  for (const bucket of Object.values(questHandlerIds)) bucket.sort();
  let coverage = loaded.sliceCoverage;
  if (
    target === 'slice' &&
    starterChoice !== null &&
    loaded.designSlice !== null
  ) {
    const battleUseItemIds = new Set(
      (loaded.designItems?.records ?? [])
        .filter((entry) => entry.battleUse === true)
        .map((entry) => entry.id),
    );
    const expanded = deriveSliceCoverage({
      families: loaded.families,
      sliceDesign: loaded.designSlice,
      starterSelection: {
        kind: 'subset',
        speciesIds: [starterChoice.chosenId],
      },
      formDesignRules: loaded.designForms?.records ?? null,
      handlerRegistry: HANDLER_REGISTRY,
      handlerImplementationRegistry:
        options.handlerImplementationRegistry ??
        HANDLER_IMPLEMENTATION_REGISTRY,
      battleUseItemIds,
      gate: false,
      handlerGate: false,
    });
    coverage = expanded.coverage;
  }
  return deriveProductionAcquisitionPlan({
    families: loaded.families,
    designForms: loaded.designForms,
    designEvolutions: loaded.designEvolutions,
    sliceDesign: loaded.designSlice,
    sliceCoverage: target === 'full' ? null : coverage,
    starterSelection,
    contentVersion,
    target,
    questHandlerIds,
    ...(starterChoice === null
      ? {}
      : {
          chosenStarterId: starterChoice.chosenId,
          starterCandidateIds: starterChoice.candidateIds,
        }),
  });
}

export async function runProductionValidation(
  contentDirInput: string,
  options: ProductionContentOptions = {},
): Promise<ProductionReport> {
  const loaded = loadProductionContent(contentDirInput, options);
  const handlerCoverage =
    options.m2Gate === true || options.m3Gate === true
      ? (loaded.handlerCoverage ?? undefined)
      : undefined;
  const m3Corpus =
    options.m3Gate === true || options.m3Report === true
      ? (loaded.m3Corpus ?? undefined)
      : undefined;
  const m3Issues =
    options.m3Gate === true ? (loaded.m3Corpus?.issues ?? []) : [];
  if (loaded.issues.length > 0) {
    if (options.m2Gate === true || options.m3Gate === true) {
      let planResult: AcquisitionPlanResult | null = null;
      try {
        const pin = loaded.designM2Gate;
        const pinnedM2 =
          options.m2Gate === true &&
          options.acceptanceManifestPath === undefined &&
          pin !== null;
        const pinOverrides =
          pinnedM2
            ? {
                bootstrapSeed: pin.acceptance.seeds.bootstrap,
                starterSelection: pin.starterSelection,
                target: 'slice' as const,
              }
            : options.m3Gate === true
              ? { target: 'full' as const }
            : {};
        planResult = deriveLoadedAcquisitionPlan(
          loaded,
          'sha256-diagnostic',
          options,
          pinOverrides,
        );
      } catch {
        planResult = null;
      }
      if (planResult !== null) {
        const planIssues = planResult.issues.filter(
          (issue) => issue.code !== 'ACQUISITION-PLAN-MISSING',
        );
        return productionReport(
          [...loaded.issues, ...planIssues, ...m3Issues],
          applyAcquisitionPlanCounts(loaded.counts, planResult),
          undefined,
          handlerCoverage,
          m3Corpus,
        );
      }
    }
    return productionReport(
      [...loaded.issues, ...m3Issues],
      loaded.counts,
      undefined,
      handlerCoverage,
      m3Corpus,
    );
  }
  const planned = planContentBundle(loaded.families, loaded.designForms);
  let issues = [...planned.issues];
  let planResult: AcquisitionPlanResult | null = null;
  if (
    (options.m1Gate === true ||
      options.m2Gate === true ||
      options.m3Gate === true) &&
    planned.plan !== undefined
  ) {
    const pin = loaded.designM2Gate;
    const pinnedPlanMode =
      options.m2Gate === true &&
      options.acceptanceManifestPath === undefined &&
      pin !== null;
    if (pinnedPlanMode) {
      planResult = deriveLoadedAcquisitionPlan(
        loaded,
        pin.acceptance.contentVersion,
        options,
        {
          bootstrapSeed: pin.acceptance.seeds.bootstrap,
          starterSelection: pin.starterSelection,
          target: 'slice',
        },
      );
      issues = [
        ...issues,
        ...planResult.issues,
        ...validateRecordedAcquisitionPlanValue(
          planResult,
          pin.acceptance.contentVersion,
          pin.acceptance,
          'design/m2-gate.json.acceptance',
        ),
      ];
    } else {
      const target =
        options.m3Gate === true ||
        (options.m2Gate === true &&
          options.acceptanceManifestPath !== undefined)
          ? 'full'
          : 'slice';
      planResult = deriveLoadedAcquisitionPlan(
        loaded,
        planned.plan.contentVersion,
        options,
        { target },
      );
      issues = [...issues, ...planResult.issues];
      if (options.m2Gate === true || options.m3Gate === true) {
        if (
          options.m3Gate === true &&
          options.acceptanceManifestPath === undefined &&
          pin !== null
        ) {
          const pinResult = deriveLoadedAcquisitionPlan(
            loaded,
            pin.acceptance.contentVersion,
            options,
            {
              bootstrapSeed: pin.acceptance.seeds.bootstrap,
              starterSelection: pin.starterSelection,
              target: 'slice',
            },
          );
          issues = [
            ...issues,
            ...pinResult.issues,
            ...validateRecordedAcquisitionPlanValue(
              pinResult,
              pin.acceptance.contentVersion,
              pin.acceptance,
              'design/m2-gate.json.acceptance',
            ),
          ];
        }
        issues = [
          ...issues,
          ...validateRecordedAcquisitionPlan(
            planResult,
            planned.plan.contentVersion,
            path.resolve(
              options.acceptanceManifestPath ?? 'acceptance/manifest.json',
            ),
          ),
        ];
      }
    }
  }
  return productionReport(
    [...issues, ...m3Issues],
    applyAcquisitionPlanCounts(loaded.counts, planResult),
    planned.plan?.contentVersion,
    handlerCoverage,
    m3Corpus,
  );
}

/**
 * Report-only full-corpus M3 content coverage. Gaps live in `gaps` and
 * `issues`; the explicit M3 gate turns the same gaps into blocking issues.
 */
export async function runProductionM3Report(
  contentDirInput: string,
  options: ProductionContentOptions = {},
): Promise<M3CorpusReport> {
  const loaded = loadProductionContent(contentDirInput, {
    ...options,
    m1Gate: false,
    m2Gate: false,
    m3Gate: false,
    m3Report: true,
  });
  if (loaded.m3Corpus !== null) return loaded.m3Corpus;
  return emptyM3CorpusReport(loaded.issues);
}

/**
 * Report the content-derived full-corpus acquisition plan and its canonical
 * hash. This is the report-only seam the checked-in acceptance manifest
 * records and the pilots consume; the M3 validation gate makes the same plan
 * blocking.
 */
export async function runProductionAcquisitionPlan(
  contentDirInput: string,
  options: ProductionContentOptions = {},
): Promise<AcquisitionPlanReport> {
  const loaded = loadProductionContent(contentDirInput, {
    ...options,
    m1Gate: false,
    m2Gate: false,
    m3Gate: false,
    m3Report: false,
  });
  if (loaded.issues.length > 0) {
    return acquisitionPlanReport(loaded.issues, loaded.counts);
  }
  const planned = planContentBundle(loaded.families, loaded.designForms);
  if (planned.issues.length > 0 || planned.plan === undefined) {
    return acquisitionPlanReport(planned.issues, loaded.counts);
  }
  const planResult = deriveLoadedAcquisitionPlan(
    loaded,
    planned.plan.contentVersion,
    { ...options, m1Gate: false, m2Gate: false, m3Gate: false, m3Report: false },
    { target: 'full' },
  );
  return acquisitionPlanReport(
    planResult.issues,
    loaded.counts,
    planResult,
    planned.plan.contentVersion,
  );
}

/**
 * Deterministic whole-corpus asset coverage report derived from content. The
 * report accounts for every form, starter and audio slot, classifies the
 * M2-required set against the M3-pending corpus, and only fails when an
 * M2-required slot or a manifest provenance/fallback rule fails.
 */
export async function runProductionAssetCoverage(
  contentDirInput: string,
  options: ProductionContentOptions = {},
): Promise<AssetCoverageReport> {
  const loaded = loadProductionContent(contentDirInput, {
    ...options,
    // The report describes the live whole-corpus scope unless it is explicitly
    // run as the pinned M1 gate.
    assetStarterSelection: options.m1Gate === true ? 'pinned' : 'live',
  });
  if (loaded.assetCoverage !== null) return loaded.assetCoverage;
  return emptyAssetCoverageReport(
    loaded.issues.filter((issue) => issue.code.startsWith('ASSET-')),
  );
}

export async function runProductionCoverage(
  contentDirInput: string,
  options: ProductionContentOptions = {},
): Promise<SliceCoverageReport> {
  const loaded = loadProductionContent(contentDirInput, options);
  const base = buildValidationReport(loaded.issues);
  return {
    ok: base.ok,
    scope: 'slice-coverage',
    issues: base.issues,
    coverage: loaded.sliceCoverage,
    counts: loaded.counts,
  };
}

/**
 * Report-only full in-scope handler coverage. Gaps live in `coverage`, and
 * `validate --m2-gate` is the blocking gate that turns the same gaps into
 * issues.
 */
export async function runProductionHandlerCoverage(
  contentDirInput: string,
  options: ProductionContentOptions = {},
): Promise<HandlerCoverageReport> {
  const loaded = loadProductionContent(contentDirInput, {
    ...options,
    m1Gate: false,
    m2Gate: false,
    m3Gate: false,
    m3Report: false,
  });
  const base = buildValidationReport(loaded.issues);
  return {
    ok: base.ok,
    scope: 'handler-coverage',
    issues: base.issues,
    coverage: loaded.handlerCoverage,
    counts: loaded.counts,
  };
}

export async function runProductionContentBuild(
  contentDirInput: string,
  outDirInput: string,
  options: ProductionContentOptions = {},
): Promise<ProductionReport> {
  const loaded = loadProductionContent(contentDirInput, options);
  const handlerCoverage =
    options.m2Gate === true ? (loaded.handlerCoverage ?? undefined) : undefined;
  if (loaded.issues.length > 0) {
    return productionReport(
      loaded.issues,
      loaded.counts,
      undefined,
      handlerCoverage,
    );
  }
  const planned = planContentBundle(loaded.families, loaded.designForms);
  if (planned.issues.length > 0 || !planned.plan) {
    return productionReport(
      planned.issues,
      loaded.counts,
      undefined,
      handlerCoverage,
    );
  }
  const outDir = path.resolve(outDirInput);
  for (const [relativePath, content] of planned.plan.files) {
    const absolutePath = path.join(outDir, relativePath);
    await mkdir(path.dirname(absolutePath), { recursive: true });
    await writeFile(absolutePath, content, 'utf8');
  }
  const assetFamily = loaded.families.get(ASSETS_FAMILY_ID);
  if (assetFamily !== undefined) {
    const assetsDir = path.resolve(
      options.assetsDir ?? path.join(path.dirname(contentDirInput), 'assets'),
    );
    const assetFiles = new Set<string>();
    for (const record of Object.values(assetFamily.records)) {
      assetFiles.add(assetEntrySchema.parse(record).file);
    }
    for (const assetFile of [...assetFiles].sort(compareRecordIds)) {
      const destination = path.join(outDir, 'assets', assetFile);
      await mkdir(path.dirname(destination), { recursive: true });
      await copyFile(path.join(assetsDir, 'files', assetFile), destination);
    }
  }
  return productionReport(
    [],
    loaded.counts,
    planned.plan.contentVersion,
    handlerCoverage,
  );
}
