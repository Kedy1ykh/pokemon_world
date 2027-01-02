import { readFileSync } from 'node:fs';
import {
  BASE_TABLE_FAMILY_IDS,
  FORM_FAMILY_ID,
  ITEM_ECONOMY_FAMILY_ID,
  ITEM_FAMILY_ID,
  LEARNSET_FAMILY_ID,
  acquisitionPlanSchema,
  canonicalJson,
  computeAcquisitionPlanHash,
  createSeededRandomSource,
  isUint32Seed,
  LIMITS_FAMILY_ID,
  QUEST_FAMILY_IDS,
  rollStarterCandidates,
  selectStarterPool,
  SPECIES_FAMILY_ID,
  STARTERS_FAMILY_ID,
  WILD_ENTRY_FAMILY_ID,
  ZONE_APPEARANCE_FAMILY_ID,
  ZONE_FAMILY_ID,
  deriveAcquisitionPlan,
  sortIssues,
  validationIssue,
  type AcquisitionPlanResult,
  type AcquisitionPlanScope,
  type AcquisitionPlanQuest,
  type AcquisitionPlanWildEntry,
  type AcquisitionPlanAppearance,
  type AcquisitionPlanSpecies,
  type AcquisitionPlannerInput,
  type QuestKind,
  type SaveLimitRecord,
  type StarterPoolEntry,
  type StarterSelectionConfig,
  type StarterSpeciesFacts,
  type ValidationIssue,
} from '@pokeworld/core';
import type { FamilyRecords } from './familyRecords';
import type {
  EvolutionsDesignFile,
  FormsDesignFile,
  SliceDesignFile,
} from './schemas';
import type { SliceCoverage } from '@pokeworld/core';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function stringValue(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function readSpecies(
  records: Readonly<Record<string, Record<string, unknown>>>,
): AcquisitionPlanSpecies[] {
  const output: AcquisitionPlanSpecies[] = [];
  for (const [id, record] of Object.entries(records)) {
    const defaultFormKey = stringValue(record.defaultFormKey);
    if (defaultFormKey === null) continue;
    output.push({
      id: stringValue(record.id) ?? id,
      defaultFormKey,
      isLegendary: record.isLegendary === true,
      isMythical: record.isMythical === true,
    });
  }
  return output;
}

function readWildEntries(
  records: Readonly<Record<string, Record<string, unknown>>>,
): AcquisitionPlanWildEntry[] {
  const output: AcquisitionPlanWildEntry[] = [];
  for (const [id, record] of Object.entries(records)) {
    const speciesId = stringValue(record.speciesId);
    if (speciesId === null) continue;
    const formKey = stringValue(record.formKey);
    output.push({
      id: stringValue(record.id) ?? id,
      speciesId,
      ...(formKey === null ? {} : { formKey }),
    });
  }
  return output;
}

function readAppearances(
  records: Readonly<Record<string, Record<string, unknown>>>,
): AcquisitionPlanAppearance[] {
  const output: AcquisitionPlanAppearance[] = [];
  for (const record of Object.values(records)) {
    const entryId = stringValue(record.entryId);
    const zoneId = stringValue(record.zoneId);
    const placement = stringValue(record.placement);
    if (entryId === null || zoneId === null || placement === null) continue;
    output.push({ entryId, zoneId, placement });
  }
  return output;
}

const QUEST_KINDS = new Set<QuestKind>(['main', 'side', 'legendary-mythical']);

function readQuest(
  record: Record<string, unknown>,
  questHandlerIds: Readonly<Record<string, readonly string[]>> = {},
): AcquisitionPlanQuest | null {
  const id = stringValue(record.id);
  const kind = record.kind;
  if (id === null || typeof kind !== 'string' || !QUEST_KINDS.has(kind as QuestKind)) {
    return null;
  }
  const speciesId = stringValue(record.speciesId);
  const handlerIds = [...(questHandlerIds[id] ?? [])].sort();
  const encounter = isRecord(record.uniqueEncounter)
    ? record.uniqueEncounter
    : null;
  if (encounter === null) {
    return {
      id,
      kind: kind as QuestKind,
      ...(speciesId === null ? {} : { speciesId }),
      ...(handlerIds.length === 0 ? {} : { handlerIds }),
    };
  }
  const encounterSpeciesId = stringValue(encounter.speciesId);
  const acquisition = encounter.acquisition;
  if (
    encounterSpeciesId === null ||
    (acquisition !== 'capture' &&
      acquisition !== 'gift' &&
      acquisition !== 'choice' &&
      acquisition !== 'evolution')
  ) {
    return null;
  }
  const formChoice = isRecord(encounter.formChoice)
    ? {
        options: Array.isArray(encounter.formChoice.options)
          ? encounter.formChoice.options
              .filter(isRecord)
              .map((option) => ({
                formKey: stringValue(option.formKey),
              }))
              .filter(
                (option): option is { formKey: string } =>
                  option.formKey !== null,
              )
          : [],
      }
    : undefined;
  return {
    id,
    kind: kind as QuestKind,
    ...(speciesId === null ? {} : { speciesId }),
    ...(handlerIds.length === 0 ? {} : { handlerIds }),
    uniqueEncounter: {
      speciesId: encounterSpeciesId,
      acquisition: acquisition as
        | 'capture'
        | 'gift'
        | 'choice'
        | 'evolution',
      ...(formChoice === undefined || formChoice.options.length === 0
        ? {}
        : { formChoice }),
    },
  };
}

function readQuests(
  records: Readonly<Record<string, Record<string, unknown>>>,
  questHandlerIds: Readonly<Record<string, readonly string[]>> = {},
): AcquisitionPlanQuest[] {
  const output: AcquisitionPlanQuest[] = [];
  for (const record of Object.values(records)) {
    const quest = readQuest(record, questHandlerIds);
    if (quest !== null) output.push(quest);
  }
  return output;
}

function readLimits(
  records: Readonly<Record<string, Record<string, unknown>>>,
): SaveLimitRecord[] {
  const output: SaveLimitRecord[] = [];
  for (const record of Object.values(records)) {
    if (record.kind === 'item') {
      const id = stringValue(record.id);
      const itemIds = Array.isArray(record.itemIds)
        ? record.itemIds.filter(
            (itemId): itemId is string => typeof itemId === 'string',
          )
        : [];
      const limit = record.limit;
      if (
        id === null ||
        itemIds.length === 0 ||
        typeof limit !== 'number' ||
        !Number.isInteger(limit) ||
        limit <= 0
      ) {
        continue;
      }
      output.push({ kind: 'item', id, itemIds, limit });
    } else if (record.kind === 'form-alternative') {
      const id = stringValue(record.id);
      const baseFormKey = stringValue(record.baseFormKey);
      const alternativeFormKey = stringValue(record.alternativeFormKey);
      const limit = record.limit;
      if (
        id === null ||
        baseFormKey === null ||
        alternativeFormKey === null ||
        typeof limit !== 'number' ||
        !Number.isInteger(limit) ||
        limit <= 0
      ) {
        continue;
      }
      output.push({
        kind: 'form-alternative',
        id,
        baseFormKey,
        alternativeFormKey,
        limit,
      });
    }
  }
  return output;
}

export interface ProductionAcquisitionPlanInput {
  readonly families: ReadonlyMap<string, FamilyRecords>;
  readonly designForms: FormsDesignFile | null;
  readonly designEvolutions: EvolutionsDesignFile | null;
  readonly sliceDesign: SliceDesignFile | null;
  readonly sliceCoverage: SliceCoverage | null;
  readonly starterSelection: StarterSelectionConfig | null;
  /**
   * The acceptance target to plan for. The slice target preserves the M1/M2
   * slice scope; the full target covers the complete admitted corpus.
   */
  readonly target?: ProductionAcquisitionPlanTarget;
  readonly contentVersion: string;
  readonly chosenStarterId?: string;
  readonly starterCandidateIds?: readonly string[];
  readonly questHandlerIds?: Readonly<Record<string, readonly string[]>>;
}

export type ProductionAcquisitionPlanTarget = 'slice' | 'full';

export interface BootstrapStarterChoice {
  readonly candidateIds: readonly string[];
  readonly chosenId: string;
}

/**
 * Roll the six offered starters exactly as the acceptance bootstrap does,
 * using the same pool order, nature order, and seeded PRNG. The first rolled
 * candidate is the plan's chosen starter. The manifest fixes both the seed
 * and, through the recorded plan, which of the six is chosen.
 */
export function deriveBootstrapStarterChoice(input: {
  readonly families: ReadonlyMap<string, FamilyRecords>;
  readonly starterSelection: StarterSelectionConfig | null;
  readonly seed: number | null;
}): BootstrapStarterChoice | null {
  if (input.seed === null || input.starterSelection === null) return null;
  const speciesRecords = input.families.get(SPECIES_FAMILY_ID)?.records ?? {};
  const formRecords = input.families.get(FORM_FAMILY_ID)?.records ?? {};
  const learnsetRecords =
    input.families.get(LEARNSET_FAMILY_ID)?.records ?? {};
  const starterRecords = input.families.get(STARTERS_FAMILY_ID)?.records ?? {};
  const natureRecords =
    input.families.get(BASE_TABLE_FAMILY_IDS.natures)?.records ?? {};
  const poolEntries: StarterPoolEntry[] = Object.keys(starterRecords)
    .sort()
    .map((id) => ({ id }));
  let selected: StarterPoolEntry[];
  try {
    selected = selectStarterPool(poolEntries, input.starterSelection);
  } catch {
    return null;
  }
  const poolFacts: StarterSpeciesFacts[] = [];
  for (const entry of selected) {
    const species = speciesRecords[entry.id];
    if (species === undefined) return null;
    const formKey = stringValue(species.defaultFormKey);
    if (formKey === null) return null;
    const form = formRecords[formKey];
    if (form === undefined) return null;
    const abilitySlots = Array.isArray(form.abilitySlots)
      ? form.abilitySlots.filter(isRecord)
      : [];
    const standardAbilityIds = abilitySlots
      .filter((slot) => slot.hidden !== true)
      .sort((left, right) => Number(left.slot) - Number(right.slot))
      .map((slot) => stringValue(slot.abilityId))
      .filter((abilityId): abilityId is string => abilityId !== null);
    const learnsetId = stringValue(form.learnsetId) ?? formKey;
    const learnset = learnsetRecords[learnsetId];
    const learnsetEntries =
      learnset !== undefined && Array.isArray(learnset.entries)
        ? learnset.entries
        : [];
    poolFacts.push({
      speciesId: entry.id,
      formKey,
      standardAbilityIds,
      growthRate: species.growthRate as StarterSpeciesFacts['growthRate'],
      baseStats: form.baseStats as StarterSpeciesFacts['baseStats'],
      genderRatio:
        (species.genderRatio as StarterSpeciesFacts['genderRatio'] | undefined) ??
        null,
      learnsetEntries:
        learnsetEntries as StarterSpeciesFacts['learnsetEntries'],
      movePpById: {},
    });
  }
  const natureIds = Object.keys(natureRecords).sort();
  try {
    const roll = rollStarterCandidates(
      poolFacts,
      natureIds,
      createSeededRandomSource(input.seed),
    );
    const candidateIds = roll.candidates.map((candidate) => candidate.speciesId);
    const chosenId = candidateIds[0];
    if (chosenId === undefined) return null;
    return { candidateIds, chosenId };
  } catch {
    return null;
  }
}

/** Read the pinned bootstrap seed used to roll the six offered starters. */
export function readAcceptanceBootstrapSeed(manifestPath: string): number | null {
  try {
    const raw: unknown = JSON.parse(readFileSync(manifestPath, 'utf8'));
    if (!isRecord(raw) || !isRecord(raw.seeds)) return null;
    return isUint32Seed(raw.seeds.bootstrap) ? raw.seeds.bootstrap : null;
  } catch {
    return null;
  }
}

/**
 * Assemble the core planner input from the validated production families.
 * The slice coverage supplies the content-derived scope; no target or route
 * is listed here.
 */
export function buildAcquisitionPlannerInput(
  input: ProductionAcquisitionPlanInput,
): AcquisitionPlannerInput | null {
  const {
    families,
    designForms,
    designEvolutions,
    sliceDesign,
    sliceCoverage,
    target = 'slice',
  } = input;
  const fullTarget = target === 'full';
  if (
    designForms === null ||
    designEvolutions === null ||
    sliceDesign === null ||
    (!fullTarget && sliceCoverage === null) ||
    input.starterSelection === null
  ) {
    return null;
  }
  const speciesRecords =
    families.get(SPECIES_FAMILY_ID)?.records ?? {};
  const questRecords =
    families.get(QUEST_FAMILY_IDS.quests)?.records ?? {};
  const limitRecords = families.get(LIMITS_FAMILY_ID)?.records ?? {};
  const wildRecords = families.get(WILD_ENTRY_FAMILY_ID)?.records ?? {};
  const appearanceRecords =
    families.get(ZONE_APPEARANCE_FAMILY_ID)?.records ?? {};
  const starterRecords = families.get(STARTERS_FAMILY_ID)?.records ?? {};
  return {
    contentVersion: input.contentVersion,
    scope: fullTarget
      ? buildFullCorpusScope({
          families,
          designEvolutions,
          sliceDesign,
        })
      : {
          zoneIds: [...sliceCoverage!.zoneIds],
          questIds: [...sliceDesign.questIds],
          wildEntryIds: [...sliceCoverage!.wildEntryIds],
          itemIds: [...sliceCoverage!.itemIds],
          ballIds: [...sliceCoverage!.ballIds],
          evolutionOutcomeIds: [...sliceCoverage!.evolutionOutcomeIds],
          starterKitItemIds: [...sliceDesign.starterKitItemIds],
        },
    species: readSpecies(speciesRecords),
    forms: designForms.records,
    evolutions: designEvolutions.records,
    wildEntries: readWildEntries(wildRecords),
    zoneAppearances: readAppearances(appearanceRecords),
    quests: readQuests(questRecords, input.questHandlerIds),
    itemLimits: readLimits(limitRecords),
    starterPoolIds: Object.keys(starterRecords).sort(),
    starterSelection: input.starterSelection,
    ...(fullTarget
      ? {
          requiredSpeciesIds: Object.keys(speciesRecords).sort(),
          requiredVariantFormKeys: designForms.records
            .filter((rule) => rule.variantFlag === true)
            .map((rule) => rule.id)
            .sort(),
        }
      : {}),
    ...(input.chosenStarterId === undefined
      ? {}
      : { chosenStarterId: input.chosenStarterId }),
    ...(input.starterCandidateIds === undefined
      ? {}
      : { starterCandidateIds: input.starterCandidateIds }),
  };
}

/**
 * The complete admitted corpus target. Every fact is derived from the live
 * content families: all zones, every primary wild entry, every obtainable
 * item, all admitted evolution outcomes, all 23 balls, and every
 * Legendary/Mythical quest. Item admission follows the accepted
 * item-economy obtainable flag, the same admission the evolution and form
 * validators use for offline routes. Target membership is fixed separately
 * by the planner's required-species and required-variant-form sets, so a
 * lost route fails the plan rather than shrinking the target.
 */
function buildFullCorpusScope(input: {
  readonly families: ReadonlyMap<string, FamilyRecords>;
  readonly designEvolutions: EvolutionsDesignFile;
  readonly sliceDesign: SliceDesignFile;
}): AcquisitionPlanScope {
  const { families, designEvolutions, sliceDesign } = input;
  const zoneRecords = families.get(ZONE_FAMILY_ID)?.records ?? {};
  const appearanceRecords =
    families.get(ZONE_APPEARANCE_FAMILY_ID)?.records ?? {};
  const wildRecords = families.get(WILD_ENTRY_FAMILY_ID)?.records ?? {};
  const questRecords = families.get(QUEST_FAMILY_IDS.quests)?.records ?? {};
  const itemRecords = families.get(ITEM_FAMILY_ID)?.records ?? {};
  const economyRecords =
    families.get(ITEM_ECONOMY_FAMILY_ID)?.records ?? {};
  const zoneIds = Object.keys(zoneRecords).sort();
  const primaryEntries = new Set<string>();
  for (const appearance of Object.values(appearanceRecords)) {
    if (appearance['placement'] !== 'primary') continue;
    const zoneId = appearance['zoneId'];
    const entryId = appearance['entryId'];
    if (typeof zoneId !== 'string' || typeof entryId !== 'string') continue;
    if (!zoneIds.includes(zoneId)) continue;
    primaryEntries.add(entryId);
  }
  const wildEntryIds = Object.keys(wildRecords)
    .filter((entryId) => primaryEntries.has(entryId))
    .sort();
  const questIds = Object.values(questRecords)
    .filter((record) => record['kind'] === 'legendary-mythical')
    .map((record) => record['id'])
    .filter((id): id is string => typeof id === 'string')
    .sort();
  const itemIds = Object.keys(itemRecords)
    .filter(
      (itemId) =>
        (economyRecords[itemId] as { obtainable?: unknown } | undefined)
          ?.obtainable === true,
    )
    .sort();
  const ballIds = Object.keys(itemRecords)
    .filter((itemId) => isRecord(itemRecords[itemId]?.['ball']))
    .sort();
  return {
    zoneIds,
    questIds,
    wildEntryIds,
    itemIds,
    ballIds,
    evolutionOutcomeIds: designEvolutions.records
      .map((outcome) => outcome.id)
      .sort(),
    starterKitItemIds: [...sliceDesign.starterKitItemIds],
  };
}

/** Derive the production acquisition plan, or report why no valid plan exists. */
export function deriveProductionAcquisitionPlan(
  input: ProductionAcquisitionPlanInput,
): AcquisitionPlanResult {
  const plannerInput = buildAcquisitionPlannerInput(input);
  if (plannerInput === null) {
    const issues: ValidationIssue[] = [
      validationIssue(
        'ACQUISITION-PLAN-MISSING',
        'acquisition-plan',
        'The acquisition target scope, forms, evolutions, or starter selection required to derive the acquisition plan is absent.',
        'complete acquisition-target content and design inputs',
        null,
      ),
    ];
    return { plan: null, planHash: null, issues };
  }
  return deriveAcquisitionPlan(plannerInput);
}

/**
 * The M2 gate records the plan in the checked-in acceptance manifest so the
 * headless and browser pilots consume the same validated plan. A missing
 * plan, a stale hash, or a plan that differs from the content-derived plan
 * blocks validation.
 */
export function validateRecordedAcquisitionPlan(
  planResult: AcquisitionPlanResult,
  contentVersion: string,
  manifestPath: string,
): ValidationIssue[] {
  if (planResult.plan === null || planResult.planHash === null) return [];
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(manifestPath, 'utf8'));
  } catch {
    return [
      validationIssue(
        'ACQUISITION-PLAN-MISSING',
        'acceptance.manifest',
        'The acceptance manifest required to record the acquisition plan is missing or unreadable.',
        'a readable acceptance manifest',
        manifestPath,
      ),
    ];
  }
  if (!isRecord(raw)) {
    return [
      validationIssue(
        'ACQUISITION-PLAN-MISSING',
        'acceptance.manifest',
        'The acceptance manifest must be an object carrying the recorded plan.',
        'an acceptance manifest object',
        raw,
      ),
    ];
  }
  return validateRecordedAcquisitionPlanValue(
    planResult,
    contentVersion,
    raw,
    'acceptance.manifest',
  );
}

/**
 * Validate a content-derived plan against a recorded plan object, either the
 * live acceptance manifest or the checked-in M2 gate pin. The location prefix
 * names the checked-in file that carries the recorded plan.
 */
export function validateRecordedAcquisitionPlanValue(
  planResult: AcquisitionPlanResult,
  contentVersion: string,
  raw: unknown,
  locationPrefix: string,
): ValidationIssue[] {
  if (planResult.plan === null || planResult.planHash === null) return [];
  if (!isRecord(raw)) {
    return [
      validationIssue(
        'ACQUISITION-PLAN-MISSING',
        locationPrefix,
        'The recorded acquisition plan source must be an object carrying the recorded plan.',
        'an acquisition plan object',
        raw,
      ),
    ];
  }
  const issues: ValidationIssue[] = [];
  const planHash = raw.planHash;
  if (planHash === null || planHash === undefined) {
    issues.push(
      validationIssue(
        'ACQUISITION-PLAN-MISSING',
        `${locationPrefix}.planHash`,
        'No acquisition-plan hash is recorded in the acceptance manifest.',
        planResult.planHash,
        planHash ?? null,
      ),
    );
  } else if (planHash !== planResult.planHash) {
    issues.push(
      validationIssue(
        'ACQUISITION-PLAN-HASH',
        `${locationPrefix}.planHash`,
        'The recorded acquisition-plan hash does not match the content-derived plan.',
        planResult.planHash,
        planHash,
      ),
    );
  }
  const recorded = raw.plan;
  if (recorded === null || recorded === undefined) {
    issues.push(
      validationIssue(
        'ACQUISITION-PLAN-MISSING',
        `${locationPrefix}.plan`,
        'The acceptance manifest does not share the acquisition plan with the pilots.',
        'a recorded acquisition plan',
        null,
      ),
    );
  } else {
    const parsed = acquisitionPlanSchema.safeParse(recorded);
    if (!parsed.success) {
      issues.push(
        validationIssue(
          'ACQUISITION-PLAN-MISMATCH',
          `${locationPrefix}.plan`,
          'The recorded acquisition plan does not match the acquisition-plan schema.',
          'a schema-valid acquisition plan',
          parsed.error.issues.map((entry) => entry.message),
        ),
      );
    } else if (canonicalJson(parsed.data) !== canonicalJson(planResult.plan)) {
      issues.push(
        validationIssue(
          'ACQUISITION-PLAN-MISMATCH',
          `${locationPrefix}.plan`,
          'The recorded acquisition plan differs from the content-derived plan.',
          computeAcquisitionPlanHash(planResult.plan),
          computeAcquisitionPlanHash(parsed.data),
        ),
      );
    } else if (parsed.data.contentVersion !== contentVersion) {
      issues.push(
        validationIssue(
          'ACQUISITION-PLAN-HASH',
          `${locationPrefix}.plan.contentVersion`,
          'The recorded acquisition plan names a different content version.',
          contentVersion,
          parsed.data.contentVersion,
        ),
      );
    }
  }
  return sortIssues(issues);
}
