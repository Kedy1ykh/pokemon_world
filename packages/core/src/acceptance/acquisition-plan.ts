import { z } from 'zod';
import { canonicalJson } from '../canonical-json';
import type {
  EvolutionCondition,
  EvolutionItemUse,
  EvolutionMethod,
} from '../content/records/evolutions';
import type { FormDesignRule } from '../content/records/forms';
import type {
  AcquisitionMethod,
  QuestKind,
} from '../content/records/quests';
import type { SaveLimitRecord } from '../content/records/limits';
import type { StarterSelectionConfig } from '../content/records/starters';
import {
  sortIssues,
  validationIssue,
  type ValidationIssue,
} from '../content/report';
import { sha256Hex } from '../hash';

/**
 * The deterministic single-save acquisition planner.
 *
 * The planner is acceptance tooling, not a second rules engine. It consumes
 * the content facts the validator already derived (the slice scope, form
 * design rules, evolutions, wild entries, quests, limits, and starter
 * selection) and emits one ordered plan whose steps name production command
 * paths. Every target is derived from those facts; the planner contains no
 * species, form, route, item, or zone id of its own.
 */
export const ACQUISITION_PLAN_SCHEMA_VERSION = 1 as const;

export const ACQUISITION_PLAN_STEP_KINDS = [
  'starter',
  'wild',
  'quest',
  'evolution',
  'form-change',
  'quest-resolve',
] as const;
export type AcquisitionPlanStepKind =
  (typeof ACQUISITION_PLAN_STEP_KINDS)[number];

export const ACQUISITION_PLAN_TARGET_KINDS = [
  'species',
  'variant-form',
] as const;
export type AcquisitionPlanTargetKind =
  (typeof ACQUISITION_PLAN_TARGET_KINDS)[number];

const acquisitionPlanItemUseSchema = z.strictObject({
  itemId: z.string(),
  quantity: z.number().int().positive(),
});
export type AcquisitionPlanItemUse = z.infer<typeof acquisitionPlanItemUseSchema>;

const acquisitionPlanTargetRefSchema = z.strictObject({
  kind: z.enum(ACQUISITION_PLAN_TARGET_KINDS),
  id: z.string(),
});
export type AcquisitionPlanTargetRef = z.infer<typeof acquisitionPlanTargetRefSchema>;

const acquisitionPlanStepTargetSchema = z.strictObject({
  speciesId: z.string(),
  formKey: z.string(),
  variantFlag: z.boolean(),
});
export type AcquisitionPlanStepTarget = z.infer<typeof acquisitionPlanStepTargetSchema>;

const acquisitionPlanStepSchema = z.strictObject({
  id: z.string(),
  kind: z.enum(ACQUISITION_PLAN_STEP_KINDS),
  target: acquisitionPlanStepTargetSchema,
  routeId: z.string(),
  questId: z.string().nullable(),
  acquisition: z.enum(['capture', 'gift', 'choice', 'evolution']).nullable(),
  commandPath: z.array(z.string()).min(1),
  handlerIds: z.array(z.string()),
  dependsOn: z.array(z.string()),
  consumes: z.array(acquisitionPlanItemUseSchema),
  requires: z.array(acquisitionPlanItemUseSchema),
  covers: z.array(acquisitionPlanTargetRefSchema),
});
export type AcquisitionPlanStep = z.infer<typeof acquisitionPlanStepSchema>;

const acquisitionPlanSchema = z.strictObject({
  schemaVersion: z.literal(ACQUISITION_PLAN_SCHEMA_VERSION),
  contentVersion: z.string(),
  scope: z.strictObject({
    zoneIds: z.array(z.string()),
    questIds: z.array(z.string()),
  }),
  starter: z.strictObject({
    speciesId: z.string(),
    formKey: z.string(),
    stepId: z.string(),
  }),
  targets: z.strictObject({
    speciesIds: z.array(z.string()),
    variantFormKeys: z.array(z.string()),
  }),
  steps: z.array(acquisitionPlanStepSchema),
  counts: z.strictObject({
    species: z.number().int().nonnegative(),
    variantFlags: z.number().int().nonnegative(),
    quests: z.number().int().nonnegative(),
    steps: z.number().int().nonnegative(),
  }),
});
export type AcquisitionPlan = z.infer<typeof acquisitionPlanSchema>;
export { acquisitionPlanSchema };

/** The content facts the planner reads. All records are already admitted. */
export interface AcquisitionPlanScope {
  readonly zoneIds: readonly string[];
  readonly questIds: readonly string[];
  readonly wildEntryIds: readonly string[];
  readonly itemIds: readonly string[];
  readonly ballIds: readonly string[];
  readonly evolutionOutcomeIds: readonly string[];
  /** Ordinary capture balls the slice hands out; preferred over other balls. */
  readonly starterKitItemIds?: readonly string[];
}

export interface AcquisitionPlanSpecies {
  readonly id: string;
  readonly defaultFormKey: string;
  readonly isLegendary: boolean;
  readonly isMythical: boolean;
}

export interface AcquisitionPlanForm {
  readonly id: string;
  readonly speciesId: string;
  readonly kind: FormDesignRule['kind'];
  readonly variantFlag: boolean;
  readonly acquisition: FormDesignRule['acquisition'];
  readonly perSaveAlternative?: FormDesignRule['perSaveAlternative'];
}

export interface AcquisitionPlanEvolution {
  readonly id: string;
  readonly sourceFormKey: string;
  readonly targetFormKey: string;
  readonly method: EvolutionMethod;
  readonly conditions: readonly EvolutionCondition[];
  readonly itemUse?: EvolutionItemUse;
}

export interface AcquisitionPlanWildEntry {
  readonly id: string;
  readonly speciesId: string;
  readonly formKey?: string;
}

export interface AcquisitionPlanAppearance {
  readonly entryId: string;
  readonly zoneId: string;
  readonly placement: string;
}

export interface AcquisitionPlanQuest {
  readonly id: string;
  readonly kind: QuestKind;
  readonly speciesId?: string;
  readonly handlerIds?: readonly string[];
  readonly uniqueEncounter?: {
    readonly speciesId: string;
    readonly acquisition: AcquisitionMethod;
    readonly formChoice?: {
      readonly options: readonly { readonly formKey: string }[];
    };
  };
}

export interface AcquisitionPlannerInput {
  readonly contentVersion: string;
  readonly scope: AcquisitionPlanScope;
  /**
   * The full-corpus plan's target set. These are content-derived target ids
   * that every plan must cover; a missing route fails the plan instead of
   * silently shrinking the target list. The slice plan leaves them absent and
   * derives its targets from the slice reachability.
   */
  readonly requiredSpeciesIds?: readonly string[];
  readonly requiredVariantFormKeys?: readonly string[];
  readonly species: readonly AcquisitionPlanSpecies[];
  readonly forms: readonly AcquisitionPlanForm[];
  readonly evolutions: readonly AcquisitionPlanEvolution[];
  readonly wildEntries: readonly AcquisitionPlanWildEntry[];
  readonly zoneAppearances: readonly AcquisitionPlanAppearance[];
  readonly quests: readonly AcquisitionPlanQuest[];
  readonly itemLimits: readonly SaveLimitRecord[];
  readonly starterPoolIds: readonly string[];
  readonly starterSelection: StarterSelectionConfig;
  /** The first rolled starter candidate, when a seeded roll supplies one. */
  readonly chosenStarterId?: string;
  /** The six rolled candidates the chosen starter is drawn from. */
  readonly starterCandidateIds?: readonly string[];
}

export interface AcquisitionPlanResult {
  readonly plan: AcquisitionPlan | null;
  readonly planHash: string | null;
  readonly issues: readonly ValidationIssue[];
}

export type AcquisitionRouteKind =
  | 'starter'
  | 'wild'
  | 'quest'
  | 'evolution'
  | 'form-change';

interface Route {
  readonly kind: AcquisitionRouteKind;
  readonly formKey: string;
  readonly speciesId: string;
  readonly routeId: string;
  readonly questId: string | null;
  readonly acquisition: AcquisitionMethod | null;
  readonly commandPath: readonly string[];
  readonly requiresBall: boolean;
  readonly handlerIds: readonly string[];
  readonly sourceFormKey: string | null;
  readonly baseFormKey: string | null;
  readonly consumes: readonly AcquisitionPlanItemUse[];
  readonly requires: readonly AcquisitionPlanItemUse[];
}

interface DraftStep {
  readonly id: string;
  readonly kind: AcquisitionPlanStepKind;
  readonly target: AcquisitionPlanStepTarget;
  readonly routeId: string;
  readonly questId: string | null;
  readonly acquisition: AcquisitionMethod | null;
  readonly commandPath: readonly string[];
  readonly handlerIds: readonly string[];
  readonly dependsOn: string[];
  readonly consumes: AcquisitionPlanItemUse[];
  readonly requires: AcquisitionPlanItemUse[];
  readonly covers: AcquisitionPlanTargetRef[];
  readonly requiresBall: boolean;
  readonly sourceFormKey: string | null;
  readonly baseFormKey: string | null;
}

const ROUTE_PRIORITY: Readonly<Record<AcquisitionRouteKind, number>> = {
  starter: 0,
  quest: 1,
  wild: 2,
  evolution: 3,
  'form-change': 4,
};

const STEP_PRIORITY: Readonly<Record<AcquisitionPlanStepKind, number>> = {
  starter: 0,
  wild: 1,
  quest: 2,
  evolution: 3,
  'form-change': 4,
  'quest-resolve': 5,
};

function compare(left: string, right: string): number {
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
}

function sortedUnique(values: readonly string[]): string[] {
  return [...new Set(values)].sort(compare);
}

function compareItemUses(
  left: AcquisitionPlanItemUse,
  right: AcquisitionPlanItemUse,
): number {
  return compare(left.itemId, right.itemId) || left.quantity - right.quantity;
}

function normalizeItemUses(
  uses: readonly AcquisitionPlanItemUse[],
): AcquisitionPlanItemUse[] {
  const quantities = new Map<string, number>();
  for (const use of uses) {
    quantities.set(use.itemId, (quantities.get(use.itemId) ?? 0) + use.quantity);
  }
  return [...quantities.entries()]
    .map(([itemId, quantity]) => ({ itemId, quantity }))
    .sort(compareItemUses);
}

function questCommandPath(
  acquisition: AcquisitionMethod,
): string[] {
  const path = ['world.interact', 'dialogue.advance'];
  if (acquisition === 'capture') {
    path.push('battle.start', 'battle.throwBall');
  } else if (acquisition === 'evolution') {
    path.push('evolution.request', 'evolution.select', 'evolution.confirm');
  } else if (acquisition === 'choice') {
    path.push('dialogue.choose');
  }
  return path;
}

/**
 * Derive the canonical single-save plan for the supplied content scope.
 * Any error makes the plan absent: a plan that cannot satisfy every target,
 * limit, branch, or ordering rule is not a plan the pilots may run.
 */
export function deriveAcquisitionPlan(
  input: AcquisitionPlannerInput,
): AcquisitionPlanResult {
  const issues: ValidationIssue[] = [];
  const addIssue = (
    code: string,
    location: string,
    message: string,
    expected?: unknown,
    actual?: unknown,
  ): void => {
    issues.push(validationIssue(code, location, message, expected, actual));
  };

  const scopeZoneIds = new Set(input.scope.zoneIds);
  const scopeItemIds = new Set(input.scope.itemIds);
  const scopeEvolutionIds = new Set(input.scope.evolutionOutcomeIds);
  const speciesById = new Map(input.species.map((entry) => [entry.id, entry] as const));
  const formsById = new Map(input.forms.map((entry) => [entry.id, entry] as const));
  const questById = new Map(input.quests.map((entry) => [entry.id, entry] as const));
  const appearancesByEntry = new Map<string, Set<string>>();
  for (const appearance of input.zoneAppearances) {
    if (appearance.placement !== 'primary') continue;
    if (!scopeZoneIds.has(appearance.zoneId)) continue;
    const zones = appearancesByEntry.get(appearance.entryId) ?? new Set<string>();
    zones.add(appearance.zoneId);
    appearancesByEntry.set(appearance.entryId, zones);
  }
  const entryAppearsInScope = (entryId: string): boolean =>
    (appearancesByEntry.get(entryId)?.size ?? 0) > 0;
  const isUniqueSpecies = (speciesId: string): boolean => {
    const species = speciesById.get(speciesId);
    return species !== undefined && (species.isLegendary || species.isMythical);
  };
  const formsForSpecies = (speciesId: string): AcquisitionPlanForm[] =>
    input.forms
      .filter((entry) => entry.speciesId === speciesId)
      .sort((left, right) => compare(left.id, right.id));

  for (const questId of sortedUnique(input.scope.questIds)) {
    if (questById.has(questId)) continue;
    addIssue(
      'ACQUISITION-PLAN-QUEST',
      `acquisition-plan.quest.${questId}`,
      `Slice quest "${questId}" has no authored acquisition record.`,
      'an authored quest record',
      null,
    );
  }

  const speciesTargets = new Set<string>();
  const authoredForms = new Set<string>();

  const chosenQuestForm = (
    quest: AcquisitionPlanQuest,
    species: AcquisitionPlanSpecies,
  ): string | null => {
    const encounter = quest.uniqueEncounter;
    if (encounter === undefined) return species.defaultFormKey;
    const options = encounter.formChoice?.options;
    if (options === undefined || options.length === 0) {
      return species.defaultFormKey;
    }
    const known = sortedUnique(
      options
        .map((option) => option.formKey)
        .filter((formKey) => formsById.has(formKey)),
    );
    if (known.length === 0) return null;
    const alternatives = known.filter(
      (formKey) => formsById.get(formKey)?.perSaveAlternative !== undefined,
    );
    const pool = alternatives.length > 0 ? alternatives : known;
    if (pool.includes(species.defaultFormKey)) return species.defaultFormKey;
    return pool[0] ?? null;
  };

  for (const quest of [...input.quests].sort((left, right) => compare(left.id, right.id))) {
    if (!input.scope.questIds.includes(quest.id)) continue;
    const encounter = quest.uniqueEncounter;
    const questSpeciesId = encounter?.speciesId ?? quest.speciesId;
    if (questSpeciesId === undefined) continue;
    const species = speciesById.get(questSpeciesId);
    if (species === undefined) {
      addIssue(
        'ACQUISITION-PLAN-UNOBTAINABLE',
        `acquisition-plan.quest.${quest.id}.species`,
        `Quest "${quest.id}" names unknown species "${questSpeciesId}".`,
        'an admitted species id',
        questSpeciesId,
      );
      continue;
    }
    speciesTargets.add(questSpeciesId);
    if (encounter === undefined) {
      if (quest.kind === 'legendary-mythical') {
        addIssue(
          'ACQUISITION-PLAN-QUEST',
          `acquisition-plan.quest.${quest.id}.uniqueEncounter`,
          `Legendary/Mythical quest "${quest.id}" has no acquisition record.`,
          'a unique encounter acquisition',
          null,
        );
      }
      authoredForms.add(species.defaultFormKey);
      continue;
    }
    const selectedForm = chosenQuestForm(quest, species);
    if (selectedForm === null) {
      addIssue(
        'ACQUISITION-PLAN-UNOBTAINABLE',
        `acquisition-plan.quest.${quest.id}.form`,
        `Quest "${quest.id}" has no admitted acquisition form option.`,
        'an admitted form option',
        null,
      );
      continue;
    }
    authoredForms.add(selectedForm);
  }

  const sliceWildEntries = input.wildEntries
    .filter((entry) => input.scope.wildEntryIds.includes(entry.id))
    .sort((left, right) => compare(left.id, right.id));
  for (const entry of sliceWildEntries) {
    const species = speciesById.get(entry.speciesId);
    if (species === undefined) {
      addIssue(
        'ACQUISITION-PLAN-UNOBTAINABLE',
        `acquisition-plan.wild.${entry.id}`,
        `Wild entry "${entry.id}" names unknown species "${entry.speciesId}".`,
        'an admitted species id',
        entry.speciesId,
      );
      continue;
    }
    speciesTargets.add(entry.speciesId);
    authoredForms.add(entry.formKey ?? species.defaultFormKey);
  }

  const selectionIds =
    input.starterSelection.kind === 'subset'
      ? new Set(input.starterSelection.speciesIds)
      : null;
  let starterSpeciesId: string;
  if (input.chosenStarterId !== undefined) {
    const chosen = input.chosenStarterId;
    const candidateSet = new Set(input.starterCandidateIds ?? [chosen]);
    const species = speciesById.get(chosen);
    const allowed =
      input.starterPoolIds.includes(chosen) &&
      (selectionIds === null || selectionIds.has(chosen)) &&
      candidateSet.has(chosen) &&
      species !== undefined &&
      formsById.has(species.defaultFormKey);
    if (!allowed) {
      addIssue(
        'ACQUISITION-PLAN-STARTER',
        'acquisition-plan.starter',
        `Chosen starter "${chosen}" is not an admitted candidate of the starter pool.`,
        'one of the rolled starter candidates in the active starter selection',
        chosen,
      );
      return { plan: null, planHash: null, issues: sortIssues(issues) };
    }
    starterSpeciesId = chosen;
  } else {
    const starterCandidates = sortedUnique(input.starterPoolIds).filter(
      (speciesId) =>
        (selectionIds === null || selectionIds.has(speciesId)) &&
        speciesTargets.has(speciesId) &&
        formsById.has(speciesById.get(speciesId)?.defaultFormKey ?? ''),
    );
    if (starterCandidates.length === 0) {
      addIssue(
        'ACQUISITION-PLAN-STARTER',
        'acquisition-plan.starter',
        'No starter-eligible slice target can be chosen as the plan starter.',
        'a starter pool species in the content scope',
        null,
      );
      return { plan: null, planHash: null, issues: sortIssues(issues) };
    }
    starterSpeciesId = starterCandidates[0]!;
  }
  const starterSpecies = speciesById.get(starterSpeciesId)!;
  speciesTargets.add(starterSpeciesId);
  authoredForms.add(starterSpecies.defaultFormKey);

  const reachableForms = new Set(authoredForms);
  let changed = true;
  while (changed) {
    changed = false;
    for (const outcome of [...input.evolutions].sort((left, right) =>
      compare(left.id, right.id),
    )) {
      if (!scopeEvolutionIds.has(outcome.id)) continue;
      if (!reachableForms.has(outcome.sourceFormKey)) continue;
      if (!formsById.has(outcome.targetFormKey)) continue;
      if (reachableForms.has(outcome.targetFormKey)) continue;
      reachableForms.add(outcome.targetFormKey);
      changed = true;
    }
    for (const rule of [...input.forms].sort((left, right) =>
      compare(left.id, right.id),
    )) {
      if (rule.acquisition.kind !== 'form-change') continue;
      if (reachableForms.has(rule.id)) continue;
      const species = speciesById.get(rule.speciesId);
      if (species === undefined) continue;
      if (!reachableForms.has(species.defaultFormKey)) continue;
      if (!rule.acquisition.itemIds.some((itemId) => scopeItemIds.has(itemId))) {
        continue;
      }
      reachableForms.add(rule.id);
      changed = true;
    }
  }

  for (const formKey of reachableForms) {
    const rule = formsById.get(formKey);
    if (rule !== undefined) speciesTargets.add(rule.speciesId);
  }

  for (const speciesId of sortedUnique(input.requiredSpeciesIds ?? [])) {
    if (!speciesById.has(speciesId)) {
      addIssue(
        'ACQUISITION-PLAN-UNOBTAINABLE',
        `acquisition-plan.species.${speciesId}`,
        `Required target species "${speciesId}" has no admitted content record.`,
        'an admitted species record',
        null,
      );
      continue;
    }
    speciesTargets.add(speciesId);
  }

  const variantFormTargets = new Set<string>();
  for (const formKey of reachableForms) {
    const rule = formsById.get(formKey);
    if (rule === undefined) continue;
    if (!rule.variantFlag) continue;
    if (rule.kind === 'battle' || rule.acquisition.kind === 'derived') continue;
    variantFormTargets.add(formKey);
  }

  for (const formKey of sortedUnique(input.requiredVariantFormKeys ?? [])) {
    const rule = formsById.get(formKey);
    if (rule === undefined || rule.variantFlag !== true) {
      addIssue(
        'ACQUISITION-PLAN-UNOBTAINABLE',
        `acquisition-plan.variant-form.${formKey}`,
        `Required variant form "${formKey}" is not an admitted persistent variant form.`,
        'an admitted persistent variant form',
        null,
      );
      continue;
    }
    variantFormTargets.add(formKey);
  }

  // An add-on outcome is an evolution that joins as an extra instance beside
  // a main evolution from the same source, never as a selected target of its
  // own. It is represented as a companion of the main step: the main step
  // covers the add-on's target and absorbs its item use, and no standalone
  // step or extra source instance is planned for the add-on.
  const isAddOnEvolution = (outcome: AcquisitionPlanEvolution): boolean =>
    outcome.method !== 'use-item' && outcome.itemUse !== undefined;
  const admittedEvolutionOutcome = (
    outcome: AcquisitionPlanEvolution,
  ): boolean =>
    scopeEvolutionIds.has(outcome.id) &&
    reachableForms.has(outcome.sourceFormKey) &&
    formsById.has(outcome.targetFormKey) &&
    (outcome.itemUse === undefined ||
      scopeItemIds.has(outcome.itemUse.itemId));
  const addOnOutcomes = input.evolutions
    .filter(
      (outcome) =>
        isAddOnEvolution(outcome) && admittedEvolutionOutcome(outcome),
    )
    .sort((left, right) => compare(left.id, right.id));
  const hostOutcomesFor = (
    addOn: AcquisitionPlanEvolution,
  ): AcquisitionPlanEvolution[] =>
    input.evolutions
      .filter(
        (outcome) =>
          !isAddOnEvolution(outcome) &&
          outcome.sourceFormKey === addOn.sourceFormKey &&
          admittedEvolutionOutcome(outcome),
      )
      .sort((left, right) => compare(left.id, right.id));
  const companionTargetSpecies = new Set<string>();
  const companionTargetVariantForms = new Set<string>();
  for (const addOn of addOnOutcomes) {
    const targetForm = formsById.get(addOn.targetFormKey);
    if (targetForm === undefined) continue;
    if (hostOutcomesFor(addOn).length === 0) continue;
    companionTargetSpecies.add(targetForm.speciesId);
    if (targetForm.variantFlag) companionTargetVariantForms.add(targetForm.id);
  }

  const alternativesBySpecies = new Map<string, AcquisitionPlanForm[]>();
  for (const rule of [...input.forms].sort((left, right) =>
    compare(left.id, right.id),
  )) {
    if (rule.perSaveAlternative === undefined) continue;
    const base = formsById.get(rule.perSaveAlternative.alternativeTo);
    const species = speciesById.get(rule.speciesId);
    if (
      base === undefined ||
      species === undefined ||
      base.speciesId !== rule.speciesId ||
      base.id !== species.defaultFormKey ||
      rule.kind === 'default' ||
      base.perSaveAlternative !== undefined
    ) {
      addIssue(
        'ACQUISITION-PLAN-ALTERNATIVE',
        `acquisition-plan.alternative.${rule.id}`,
        `Per-save alternative form "${rule.id}" must replace the species' default form and have exactly one branch.`,
        'one non-default alternative form per species',
        rule.id,
      );
      continue;
    }
    const bucket = alternativesBySpecies.get(rule.speciesId) ?? [];
    bucket.push(rule);
    alternativesBySpecies.set(rule.speciesId, bucket);
  }
  for (const [speciesId, alternatives] of alternativesBySpecies) {
    if (alternatives.length <= 1) continue;
    addIssue(
      'ACQUISITION-PLAN-ALTERNATIVE',
      `acquisition-plan.alternative.${speciesId}`,
      `Species "${speciesId}" declares both branches of a per-save alternative.`,
      'one alternative branch per species',
      alternatives.map((entry) => entry.id),
    );
  }
  for (const speciesId of speciesTargets) {
    const alternatives = alternativesBySpecies.get(speciesId);
    if (alternatives?.length !== 1) continue;
    variantFormTargets.add(alternatives[0]!.id);
  }

  for (const limit of input.itemLimits) {
    if (limit.kind !== 'form-alternative') continue;
    const alternative = formsById.get(limit.alternativeFormKey);
    const base = formsById.get(limit.baseFormKey);
    if (
      alternative?.perSaveAlternative?.alternativeTo !== limit.baseFormKey ||
      base === undefined ||
      base.speciesId !== alternative.speciesId ||
      base.perSaveAlternative !== undefined
    ) {
      addIssue(
        'ACQUISITION-PLAN-ALTERNATIVE',
        `acquisition-plan.limit.${limit.id}`,
        `Form-alternative limit "${limit.id}" does not name one admitted alternative branch.`,
        'one base form and one alternative branch',
        [limit.baseFormKey, limit.alternativeFormKey],
      );
    }
  }

  const routesForForm = (formKey: string): Route[] => {
    const rule = formsById.get(formKey);
    if (rule === undefined) return [];
    const species = speciesById.get(rule.speciesId);
    if (species === undefined) return [];
    const routes: Route[] = [];
    if (formKey === starterSpecies.defaultFormKey) {
      routes.push({
        kind: 'starter',
        formKey,
        speciesId: rule.speciesId,
        routeId: 'new-game',
        questId: null,
        acquisition: null,
        commandPath: ['starter.confirm'],
        requiresBall: false,
        handlerIds: [],
        sourceFormKey: null,
        baseFormKey: null,
        consumes: [],
        requires: [],
      });
    }
    switch (rule.acquisition.kind) {
      case 'wild': {
        for (const entry of sliceWildEntries) {
          if (entry.speciesId !== rule.speciesId) continue;
          const entryForm = entry.formKey ?? species.defaultFormKey;
          if (entryForm !== formKey) continue;
          if (!entryAppearsInScope(entry.id)) continue;
          routes.push({
            kind: 'wild',
            formKey,
            speciesId: rule.speciesId,
            routeId: entry.id,
            questId: null,
            acquisition: null,
            commandPath: ['battle.start', 'battle.throwBall'],
            requiresBall: true,
            handlerIds: [],
            sourceFormKey: null,
            baseFormKey: null,
            consumes: [],
            requires: [],
          });
        }
        break;
      }
      case 'evolution': {
        for (const outcome of [...input.evolutions].sort((left, right) =>
          compare(left.id, right.id),
        )) {
          if (outcome.targetFormKey !== formKey) continue;
          if (!scopeEvolutionIds.has(outcome.id)) continue;
          if (!reachableForms.has(outcome.sourceFormKey)) continue;
          if (isAddOnEvolution(outcome)) continue;
          if (
            outcome.itemUse !== undefined &&
            !scopeItemIds.has(outcome.itemUse.itemId)
          ) {
            continue;
          }
          const requires: AcquisitionPlanItemUse[] = [];
          const coinCondition = outcome.conditions.find(
            (
              condition,
            ): condition is Extract<EvolutionCondition, { kind: 'coins' }> =>
              condition.kind === 'coins' &&
              condition.itemId === outcome.itemUse?.itemId,
          );
          let itemsAdmitted = true;
          for (const condition of outcome.conditions) {
            if (condition.kind !== 'coins') continue;
            if (!scopeItemIds.has(condition.itemId)) {
              itemsAdmitted = false;
              break;
            }
            requires.push({ itemId: condition.itemId, quantity: condition.minimum });
          }
          if (!itemsAdmitted) continue;
          routes.push({
            kind: 'evolution',
            formKey,
            speciesId: rule.speciesId,
            routeId: outcome.id,
            questId: null,
            acquisition: null,
            commandPath: [
              'evolution.request',
              'evolution.select',
              'evolution.confirm',
            ],
            requiresBall: false,
            handlerIds: [],
            sourceFormKey: outcome.sourceFormKey,
            baseFormKey: null,
            consumes:
              outcome.itemUse === undefined
                ? []
                : [
                    {
                      itemId: outcome.itemUse.itemId,
                      quantity: coinCondition?.minimum ?? 1,
                    },
                  ],
            requires,
          });
        }
        break;
      }
      case 'quest': {
        for (const quest of [...input.quests].sort((left, right) =>
          compare(left.id, right.id),
        )) {
          if (!input.scope.questIds.includes(quest.id)) continue;
          const encounter = quest.uniqueEncounter;
          if (encounter === undefined) continue;
          if (encounter.speciesId !== rule.speciesId) continue;
          if (encounter.formChoice !== undefined) {
            if (
              !encounter.formChoice.options.some(
                (option) => option.formKey === formKey,
              )
            ) {
              continue;
            }
          } else if (formKey !== species.defaultFormKey) {
            continue;
          }
          routes.push({
            kind: 'quest',
            formKey,
            speciesId: rule.speciesId,
            routeId: quest.id,
            questId: quest.id,
            acquisition: encounter.acquisition,
            commandPath: questCommandPath(encounter.acquisition),
            requiresBall: encounter.acquisition === 'capture',
            handlerIds: [...(quest.handlerIds ?? [])],
            sourceFormKey: null,
            baseFormKey: null,
            consumes: [],
            requires: [],
          });
        }
        break;
      }
      case 'form-change': {
        if (!reachableForms.has(species.defaultFormKey)) break;
        const itemIds = rule.acquisition.itemIds
          .filter((itemId) => scopeItemIds.has(itemId))
          .sort(compare);
        if (itemIds.length === 0) break;
        routes.push({
          kind: 'form-change',
          formKey,
          speciesId: rule.speciesId,
          routeId: rule.id,
          questId: null,
          acquisition: null,
          commandPath: ['item.use'],
          requiresBall: false,
          handlerIds: [],
          sourceFormKey: null,
          baseFormKey: species.defaultFormKey,
          consumes: [],
          requires: [{ itemId: itemIds[0]!, quantity: 1 }],
        });
        break;
      }
      case 'derived':
        break;
    }
    return routes.sort(
      (left, right) =>
        ROUTE_PRIORITY[left.kind] - ROUTE_PRIORITY[right.kind] ||
        compare(left.routeId, right.routeId),
    );
  };

  const steps: DraftStep[] = [];
  const speciesStepIds = new Map<string, string>();
  const selectedSpeciesRoutes = new Map<
    string,
    { formKey: string; route: Route }
  >();
  for (const speciesId of [...speciesTargets].sort(compare)) {
    const species = speciesById.get(speciesId);
    if (species === undefined) {
      addIssue(
        'ACQUISITION-PLAN-UNOBTAINABLE',
        `acquisition-plan.species.${speciesId}`,
        `Species "${speciesId}" is in scope but has no admitted content record.`,
        'an admitted species record',
        null,
      );
      continue;
    }
    if (
      companionTargetSpecies.has(speciesId) &&
      speciesId !== starterSpeciesId
    ) {
      // Covered by the main evolution step the add-on joins; selecting a
      // second route here would materialize an unnecessary source instance.
      continue;
    }
    const alternatives = alternativesBySpecies.get(speciesId);
    if (alternatives !== undefined && alternatives.length > 1) continue;
    let candidateForms: string[];
    if (alternatives?.length === 1) {
      candidateForms = [alternatives[0]!.id];
    } else {
      const reachableSpeciesForms = formsForSpecies(speciesId)
        .map((entry) => entry.id)
        .filter(
          (formKey) =>
            reachableForms.has(formKey) || variantFormTargets.has(formKey),
        );
      candidateForms = [
        species.defaultFormKey,
        ...reachableSpeciesForms.filter(
          (formKey) => formKey !== species.defaultFormKey,
        ),
      ];
    }
    let selected: { formKey: string; route: Route } | null = null;
    for (const formKey of candidateForms) {
      const routes = routesForForm(formKey).filter(
        (route) => route.kind !== 'form-change',
      );
      if (routes.length === 0) continue;
      selected = { formKey, route: routes[0]! };
      break;
    }
    if (selected === null) {
      addIssue(
        'ACQUISITION-PLAN-UNOBTAINABLE',
        `acquisition-plan.species.${speciesId}`,
        `Species "${speciesId}" has no admitted acquisition route in the content scope.`,
        'an admitted route for the target',
        null,
      );
      continue;
    }
    selectedSpeciesRoutes.set(speciesId, selected);
    const formRule = formsById.get(selected.formKey);
    const variantFlag = formRule?.variantFlag === true;
    const stepId =
      selected.route.kind === 'starter'
        ? `starter:${speciesId}`
        : selected.route.kind === 'quest'
          ? `quest:${selected.route.questId}`
          : `species:${speciesId}`;
    speciesStepIds.set(speciesId, stepId);
    steps.push({
      id: stepId,
      kind: selected.route.kind,
      target: {
        speciesId,
        formKey: selected.formKey,
        variantFlag,
      },
      routeId: selected.route.routeId,
      questId: selected.route.questId,
      acquisition: selected.route.acquisition,
      commandPath: selected.route.commandPath,
      handlerIds: [...selected.route.handlerIds],
      dependsOn: [],
      consumes: normalizeItemUses(selected.route.consumes),
      requires: normalizeItemUses(selected.route.requires),
      covers: [
        { kind: 'species', id: speciesId },
        ...(variantFlag
          ? [{ kind: 'variant-form' as const, id: selected.formKey }]
          : []),
      ],
      requiresBall: selected.route.requiresBall,
      sourceFormKey: selected.route.sourceFormKey,
      baseFormKey: selected.route.baseFormKey,
    });
  }

  const coveredVariantForms = new Set(
    [...selectedSpeciesRoutes.entries()]
      .filter(([, selected]) => formsById.get(selected.formKey)?.variantFlag === true)
      .map(([, selected]) => selected.formKey),
  );
  for (const formKey of [...variantFormTargets].sort(compare)) {
    if (
      coveredVariantForms.has(formKey) ||
      companionTargetVariantForms.has(formKey)
    ) {
      continue;
    }
    const rule = formsById.get(formKey);
    const species = rule === undefined ? undefined : speciesById.get(rule.speciesId);
    if (rule === undefined || species === undefined) {
      addIssue(
        'ACQUISITION-PLAN-UNOBTAINABLE',
        `acquisition-plan.variant-form.${formKey}`,
        `Variant form "${formKey}" has no admitted acquisition route.`,
        'an admitted route for the variant form',
        null,
      );
      continue;
    }
    const routes = routesForForm(formKey).filter((route) => {
      if (route.kind === 'form-change') return true;
      return !isUniqueSpecies(rule.speciesId);
    });
    if (routes.length === 0) {
      addIssue(
        'ACQUISITION-PLAN-UNOBTAINABLE',
        `acquisition-plan.variant-form.${formKey}`,
        `Variant form "${formKey}" has no admitted offline route in the content scope.`,
        'an admitted offline route for the variant form',
        null,
      );
      continue;
    }
    const route = routes[0]!;
    steps.push({
      id: `form:${formKey}`,
      kind: route.kind,
      target: {
        speciesId: rule.speciesId,
        formKey,
        variantFlag: true,
      },
      routeId: route.routeId,
      questId: route.questId,
      acquisition: route.acquisition,
      commandPath: route.commandPath,
      handlerIds: [...route.handlerIds],
      dependsOn: [],
      consumes: normalizeItemUses(route.consumes),
      requires: normalizeItemUses(route.requires),
      covers: [{ kind: 'variant-form', id: formKey }],
      requiresBall: route.requiresBall,
      sourceFormKey: route.sourceFormKey,
      baseFormKey: route.baseFormKey,
    });
  }

  for (const addOn of addOnOutcomes) {
    const targetForm = formsById.get(addOn.targetFormKey);
    if (targetForm === undefined) continue;
    const hostOutcomes = hostOutcomesFor(addOn);
    const host = steps
      .filter(
        (step) =>
          step.kind === 'evolution' &&
          hostOutcomes.some((outcome) => outcome.id === step.routeId),
      )
      .sort((left, right) => compare(left.id, right.id))[0];
    if (host === undefined) {
      addIssue(
        'ACQUISITION-PLAN-UNOBTAINABLE',
        `acquisition-plan.species.${targetForm.speciesId}`,
        `Add-on evolution "${addOn.id}" has no selected main evolution step from "${addOn.sourceFormKey}" to join.`,
        'a selected main evolution step from the same source form',
        addOn.id,
      );
      continue;
    }
    if (
      !host.covers.some(
        (cover) =>
          cover.kind === 'species' && cover.id === targetForm.speciesId,
      )
    ) {
      host.covers.push({ kind: 'species', id: targetForm.speciesId });
    }
    if (
      targetForm.variantFlag &&
      !host.covers.some(
        (cover) =>
          cover.kind === 'variant-form' && cover.id === targetForm.id,
      )
    ) {
      host.covers.push({ kind: 'variant-form', id: targetForm.id });
    }
    const coinCondition = addOn.conditions.find(
      (
        condition,
      ): condition is Extract<EvolutionCondition, { kind: 'coins' }> =>
        condition.kind === 'coins' &&
        condition.itemId === addOn.itemUse?.itemId,
    );
    if (addOn.itemUse !== undefined) {
      host.consumes.splice(
        0,
        host.consumes.length,
        ...normalizeItemUses([
          ...host.consumes,
          {
            itemId: addOn.itemUse.itemId,
            quantity: coinCondition?.minimum ?? 1,
          },
        ]),
      );
    }
    const requires: AcquisitionPlanItemUse[] = [];
    for (const condition of addOn.conditions) {
      if (condition.kind !== 'coins') continue;
      if (!scopeItemIds.has(condition.itemId)) continue;
      requires.push({ itemId: condition.itemId, quantity: condition.minimum });
    }
    if (requires.length > 0) {
      host.requires.splice(
        0,
        host.requires.length,
        ...normalizeItemUses([...host.requires, ...requires]),
      );
    }
    speciesStepIds.set(targetForm.speciesId, host.id);
  }

  for (const quest of [...input.quests].sort((left, right) => compare(left.id, right.id))) {
    if (!input.scope.questIds.includes(quest.id)) continue;
    const encounter = quest.uniqueEncounter;
    const speciesId = encounter?.speciesId ?? quest.speciesId;
    if (speciesId === undefined) continue;
    const selected = selectedSpeciesRoutes.get(speciesId);
    if (selected === undefined) continue;
    if (selected.route.kind === 'quest' && selected.route.questId === quest.id) {
      continue;
    }
    const species = speciesById.get(speciesId);
    if (species === undefined) continue;
    const stepId = speciesStepIds.get(speciesId);
    if (stepId === undefined) continue;
    steps.push({
      id: `quest:${quest.id}:resolve`,
      kind: 'quest-resolve',
      target: {
        speciesId,
        formKey: species.defaultFormKey,
        variantFlag: false,
      },
      routeId: quest.id,
      questId: quest.id,
      acquisition: null,
      commandPath: ['world.interact', 'dialogue.advance'],
      handlerIds: [...(quest.handlerIds ?? [])],
      dependsOn: [stepId],
      consumes: [],
      requires: [],
      covers: [],
      requiresBall: false,
      sourceFormKey: null,
      baseFormKey: null,
    });
  }

  const supplyStepsByForm = new Map<string, string[]>();
  const addMaterializeStep = (
    formKey: string,
    index: number,
    route: Route,
  ): string => {
    const rule = formsById.get(formKey)!;
    const id = `materialize:${formKey}:${index}`;
    steps.push({
      id,
      kind: route.kind === 'wild' ? 'wild' : 'evolution',
      target: {
        speciesId: rule.speciesId,
        formKey,
        variantFlag: rule.variantFlag,
      },
      routeId: route.routeId,
      questId: null,
      acquisition: null,
      commandPath: route.commandPath,
      handlerIds: [],
      dependsOn: [],
      consumes: normalizeItemUses(route.consumes),
      requires: normalizeItemUses(route.requires),
      covers: [],
      requiresBall: route.requiresBall,
      sourceFormKey:
        route.kind === 'evolution' ? route.sourceFormKey : null,
      baseFormKey: null,
    });
    return id;
  };
  for (const step of steps) {
    if (step.kind === 'form-change' || step.kind === 'quest-resolve') continue;
    const bucket = supplyStepsByForm.get(step.target.formKey) ?? [];
    bucket.push(step.id);
    supplyStepsByForm.set(step.target.formKey, bucket);
  }
  for (const bucket of supplyStepsByForm.values()) bucket.sort(compare);
  // A branch whose source form is not wild-caught needs another instance of
  // that source. Walk the evolution graph backwards so the extra instance is
  // itself materialized through the chain (for example a second Dartrix is a
  // second Rowlet evolved into Dartrix). Every added step is a supply for its
  // target form and, when it is an evolution, a demand on its own source.
  const reportedSupplyForms = new Set<string>();
  const supplyRoundLimit = formsById.size * 4 + 16;
  let supplyRounds = 0;
  let suppliesChanged = true;
  while (suppliesChanged) {
    suppliesChanged = false;
    supplyRounds += 1;
    if (supplyRounds > supplyRoundLimit) {
      addIssue(
        'ACQUISITION-PLAN-ORDER',
        'acquisition-plan.instance',
        'The extra source instances cannot be materialized without a cycle.',
        'an acyclic source supply',
        null,
      );
      break;
    }
    const demandByForm = new Map<string, number>();
    for (const step of steps) {
      if (step.kind !== 'evolution' || step.sourceFormKey === null) continue;
      demandByForm.set(
        step.sourceFormKey,
        (demandByForm.get(step.sourceFormKey) ?? 0) + 1,
      );
    }
    for (const [formKey, demand] of [...demandByForm.entries()].sort(
      ([left], [right]) => compare(left, right),
    )) {
      const supplies = supplyStepsByForm.get(formKey) ?? [];
      if (supplies.length >= demand) continue;
      const rule = formsById.get(formKey);
      const species =
        rule === undefined ? undefined : speciesById.get(rule.speciesId);
      if (rule === undefined || species === undefined) continue;
      if (isUniqueSpecies(rule.speciesId)) {
        if (!reportedSupplyForms.has(formKey)) {
          reportedSupplyForms.add(formKey);
          addIssue(
            'ACQUISITION-PLAN-UNIQUE',
            `acquisition-plan.instance.${formKey}`,
            `Unique species form "${formKey}" cannot supply more than one evolution.`,
            'at most one owned instance',
            demand,
          );
        }
        continue;
      }
      const routes = routesForForm(formKey);
      const repeatable =
        routes.find((route) => route.kind === 'wild') ??
        routes.find((route) => route.kind === 'evolution');
      if (repeatable === undefined) {
        if (!reportedSupplyForms.has(formKey)) {
          reportedSupplyForms.add(formKey);
          addIssue(
            'ACQUISITION-PLAN-UNOBTAINABLE',
            `acquisition-plan.instance.${formKey}`,
            `Form "${formKey}" needs ${demand} instances but no repeatable route supplies them.`,
            'a repeatable route for extra source instances',
            null,
          );
        }
        continue;
      }
      const added: string[] = [];
      for (let index = supplies.length; index < demand; index += 1) {
        added.push(addMaterializeStep(formKey, index + 1, repeatable));
      }
      supplyStepsByForm.set(formKey, [...supplies, ...added]);
      suppliesChanged = true;
    }
  }

  const evolutionSteps = steps
    .filter((step) => step.kind === 'evolution')
    .sort((left, right) => compare(left.id, right.id));
  const supplyCursor = new Map<string, number>();
  for (const step of evolutionSteps) {
    const formKey = step.sourceFormKey;
    if (formKey === null) continue;
    const supplies = supplyStepsByForm.get(formKey) ?? [];
    const cursor = supplyCursor.get(formKey) ?? 0;
    const supplyId = supplies[cursor];
    if (supplyId === undefined) {
      addIssue(
        'ACQUISITION-PLAN-ORDER',
        `acquisition-plan.order.${step.id}`,
        `Evolution step "${step.id}" has no source instance of "${formKey}".`,
        'an available source instance',
        null,
      );
      continue;
    }
    supplyCursor.set(formKey, cursor + 1);
    step.dependsOn.push(supplyId);
  }

  for (const step of steps.filter((entry) => entry.kind === 'form-change')) {
    const baseFormKey = step.baseFormKey;
    if (baseFormKey === null) continue;
    const supplies = supplyStepsByForm.get(baseFormKey) ?? [];
    const consumed = supplyCursor.get(baseFormKey) ?? 0;
    let supplyId = supplies[consumed];
    if (supplyId === undefined) {
      const rule = formsById.get(baseFormKey);
      const species = rule === undefined ? undefined : speciesById.get(rule.speciesId);
      if (rule !== undefined && species !== undefined && !isUniqueSpecies(rule.speciesId)) {
        const repeatable = routesForForm(baseFormKey).find(
          (route) => route.kind === 'wild',
        );
        if (repeatable !== undefined) {
          const index = supplies.length + 1;
          supplyId = addMaterializeStep(baseFormKey, index, repeatable);
          supplyStepsByForm.set(baseFormKey, [...supplies, supplyId]);
        }
      }
    }
    if (supplyId === undefined) {
      addIssue(
        'ACQUISITION-PLAN-ORDER',
        `acquisition-plan.order.${step.id}`,
        `Form change "${step.id}" has no owned instance of "${baseFormKey}".`,
        'an owned base-form instance',
        null,
      );
      continue;
    }
    step.dependsOn.push(supplyId);
  }

  const stepById = new Map(steps.map((step) => [step.id, step] as const));
  for (const step of steps) {
    step.dependsOn.splice(
      0,
      step.dependsOn.length,
      ...sortedUnique(step.dependsOn),
    );
    for (const dependency of step.dependsOn) {
      if (stepById.has(dependency)) continue;
      addIssue(
        'ACQUISITION-PLAN-ORDER',
        `acquisition-plan.order.${step.id}`,
        `Step "${step.id}" depends on missing step "${dependency}".`,
        'an existing plan step',
        dependency,
      );
    }
  }

  const indegree = new Map<string, number>();
  const dependents = new Map<string, string[]>();
  for (const step of steps) {
    indegree.set(step.id, step.dependsOn.length);
    for (const dependency of step.dependsOn) {
      const bucket = dependents.get(dependency) ?? [];
      bucket.push(step.id);
      dependents.set(dependency, bucket);
    }
  }
  const available = steps
    .filter((step) => (indegree.get(step.id) ?? 0) === 0)
    .sort(
      (left, right) =>
        STEP_PRIORITY[left.kind] - STEP_PRIORITY[right.kind] ||
        compare(left.id, right.id),
    );
  const ordered: DraftStep[] = [];
  while (available.length > 0) {
    const step = available.shift()!;
    ordered.push(step);
    for (const dependent of dependents.get(step.id) ?? []) {
      const remaining = (indegree.get(dependent) ?? 0) - 1;
      indegree.set(dependent, remaining);
      if (remaining === 0) {
        const next = stepById.get(dependent)!;
        available.push(next);
        available.sort(
          (left, right) =>
            STEP_PRIORITY[left.kind] - STEP_PRIORITY[right.kind] ||
            compare(left.id, right.id),
        );
      }
    }
  }
  if (ordered.length !== steps.length) {
    addIssue(
      'ACQUISITION-PLAN-ORDER',
      'acquisition-plan.order',
      'The acquisition steps contain an ordering cycle.',
      'an acyclic acquisition order',
      steps.length - ordered.length,
    );
  }

  const itemLimitGroups = input.itemLimits.filter(
    (limit): limit is Extract<SaveLimitRecord, { kind: 'item' }> =>
      limit.kind === 'item',
  );
  const limitGroupByItem = new Map<
    string,
    Extract<SaveLimitRecord, { kind: 'item' }>
  >();
  for (const group of itemLimitGroups) {
    for (const itemId of group.itemIds) limitGroupByItem.set(itemId, group);
  }
  const ballIds = sortedUnique(input.scope.ballIds);
  const starterKitIds = new Set(input.scope.starterKitItemIds ?? []);
  const unlimitedBalls = ballIds.filter((ballId) => !limitGroupByItem.has(ballId));
  const kitUnlimitedBalls = unlimitedBalls.filter((ballId) =>
    starterKitIds.has(ballId),
  );
  const remainingByGroup = new Map<string, number>(
    itemLimitGroups.map((group) => [group.id, group.limit] as const),
  );
  const captureBalls = ballIds.filter(
    (ballId) => !unlimitedBalls.includes(ballId),
  );
  for (const step of ordered) {
    if (!step.requiresBall) continue;
    let selectedBall: string | undefined;
    if (unlimitedBalls.length > 0) {
      selectedBall = kitUnlimitedBalls[0] ?? unlimitedBalls[0];
    } else {
      for (const ballId of captureBalls) {
        const group = limitGroupByItem.get(ballId);
        if (group === undefined) continue;
        if ((remainingByGroup.get(group.id) ?? 0) <= 0) continue;
        selectedBall = ballId;
        remainingByGroup.set(group.id, (remainingByGroup.get(group.id) ?? 0) - 1);
        break;
      }
    }
    if (selectedBall === undefined) {
      addIssue(
        'ACQUISITION-PLAN-LIMIT',
        `acquisition-plan.step.${step.id}.ball`,
        `Capture step "${step.id}" has no admitted ball left within the per-save limits.`,
        'an available admitted ball',
        null,
      );
      continue;
    }
    step.consumes.splice(
      0,
      step.consumes.length,
      ...normalizeItemUses([
        ...step.consumes,
        { itemId: selectedBall, quantity: 1 },
      ]),
    );
  }

  const consumedByGroup = new Map<string, number>();
  for (const step of ordered) {
    for (const use of step.consumes) {
      const group = limitGroupByItem.get(use.itemId);
      if (group === undefined) continue;
      consumedByGroup.set(
        group.id,
        (consumedByGroup.get(group.id) ?? 0) + use.quantity,
      );
    }
    for (const use of step.requires) {
      const group = limitGroupByItem.get(use.itemId);
      if (group === undefined) continue;
      if (use.quantity <= group.limit) continue;
      addIssue(
        'ACQUISITION-PLAN-LIMIT',
        `acquisition-plan.limit.${group.id}`,
        `Step "${step.id}" needs ${use.quantity} of "${use.itemId}" but the per-save limit is ${group.limit}.`,
        `at most ${group.limit}`,
        use.quantity,
      );
    }
  }
  for (const group of itemLimitGroups) {
    const total = consumedByGroup.get(group.id) ?? 0;
    if (total <= group.limit || total === 0) continue;
    addIssue(
      'ACQUISITION-PLAN-LIMIT',
      `acquisition-plan.limit.${group.id}`,
      `The plan consumes ${total} copies from limited item group "${group.id}", but the per-save limit is ${group.limit}.`,
      group.limit,
      total,
    );
  }

  const coveredTargets = new Map<AcquisitionPlanTargetKind, Set<string>>([
    ['species', new Set()],
    ['variant-form', new Set()],
  ]);
  for (const step of steps) {
    for (const cover of step.covers) coveredTargets.get(cover.kind)!.add(cover.id);
  }
  for (const speciesId of sortedUnique([...speciesTargets])) {
    if (coveredTargets.get('species')!.has(speciesId)) continue;
    addIssue(
      'ACQUISITION-PLAN-UNOBTAINABLE',
      `acquisition-plan.species.${speciesId}`,
      `The plan does not cover in-scope species "${speciesId}".`,
      'a covering acquisition step',
      null,
    );
  }
  for (const formKey of sortedUnique([...variantFormTargets])) {
    if (coveredTargets.get('variant-form')!.has(formKey)) continue;
    addIssue(
      'ACQUISITION-PLAN-UNOBTAINABLE',
      `acquisition-plan.variant-form.${formKey}`,
      `The plan does not cover in-scope variant form "${formKey}".`,
      'a covering acquisition step',
      null,
    );
  }

  for (const [speciesId, alternatives] of alternativesBySpecies) {
    if (alternatives.length !== 1) continue;
    const baseFormKey = speciesById.get(speciesId)?.defaultFormKey;
    const alternativeFormKey = alternatives[0]!.id;
    const targets = new Set(
      steps
        .filter(
          (step) =>
            step.kind !== 'quest-resolve' &&
            step.target.speciesId === speciesId,
        )
        .map((step) => step.target.formKey),
    );
    if (baseFormKey !== undefined && targets.has(baseFormKey)) {
      addIssue(
        'ACQUISITION-PLAN-ALTERNATIVE',
        `acquisition-plan.alternative.${speciesId}`,
        `The plan chooses both branches "${baseFormKey}" and "${alternativeFormKey}" of the per-save alternative for "${speciesId}".`,
        `only "${alternativeFormKey}"`,
        [...targets].sort(compare),
      );
    }
  }

  if (issues.length > 0) {
    return { plan: null, planHash: null, issues: sortIssues(issues) };
  }

  const resolvedQuestIds = new Set(
    ordered
      .filter((step) => step.kind === 'quest' || step.kind === 'quest-resolve')
      .map((step) => step.questId)
      .filter((questId): questId is string => questId !== null),
  );
  const plan: AcquisitionPlan = {
    schemaVersion: ACQUISITION_PLAN_SCHEMA_VERSION,
    contentVersion: input.contentVersion,
    scope: {
      zoneIds: sortedUnique(input.scope.zoneIds),
      questIds: sortedUnique(input.scope.questIds),
    },
    starter: {
      speciesId: starterSpeciesId,
      formKey: starterSpecies.defaultFormKey,
      stepId: speciesStepIds.get(starterSpeciesId) ?? `starter:${starterSpeciesId}`,
    },
    targets: {
      speciesIds: sortedUnique([...speciesTargets]),
      variantFormKeys: sortedUnique([...variantFormTargets]),
    },
    steps: ordered.map((step) => ({
      id: step.id,
      kind: step.kind,
      target: step.target,
      routeId: step.routeId,
      questId: step.questId,
      acquisition: step.acquisition,
      commandPath: [...step.commandPath],
      handlerIds: [...step.handlerIds],
      dependsOn: [...step.dependsOn],
      consumes: normalizeItemUses(step.consumes),
      requires: normalizeItemUses(step.requires),
      covers: [...step.covers],
    })),
    counts: {
      species: speciesTargets.size,
      variantFlags: variantFormTargets.size,
      quests: resolvedQuestIds.size,
      steps: ordered.length,
    },
  };
  return {
    plan,
    planHash: computeAcquisitionPlanHash(plan),
    issues: [],
  };
}

/** Deterministic canonical hash of an acquisition plan. */
export function computeAcquisitionPlanHash(plan: unknown): string {
  return `sha256-${sha256Hex(canonicalJson(plan))}`;
}
