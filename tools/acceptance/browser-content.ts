/**
 * Node-side content, matrix, and final-save evidence helpers for the browser
 * acceptance lane (#134). The lane itself runs against the acceptance build in
 * a real browser; these helpers derive the content-scoped matrices and assert
 * the exported browser save against the same production validation the
 * headless lane uses.
 */
import {
  SAVE_AUTOSAVE_TRIGGERS,
  SAVE_INTEGRITY_MATRIX_ROW_IDS,
  SAVE_MIGRATIONS,
  SAVE_SCHEMA_VERSION,
  UNIQUE_SLOT_MATRIX_ROW_IDS,
  deriveSaveIntegrityMatrix,
  deriveUniqueSlotMatrix,
  ownedItemCount,
  releaseInstance,
  saveSnapshotV2Schema,
  validateSaveSnapshot,
  type AcquisitionPlan,
  type SaveContentFacts,
  type SaveSnapshot,
} from '@pokeworld/core';
import type { QuestCatalog } from '@pokeworld/application';
import type {
  HeadlessEvidenceReport,
  HeadlessMatrixSummary,
  HeadlessPendingRecord,
} from './headless-report';
import {
  allInstances,
  caughtSpeciesIds,
  compareIds,
  completedQuestIds,
  fixtureSchemaVersions,
  matrixSummary,
  obtainedVariantFlags,
  sortedUnique,
  uniqueLineageState,
  uniqueSlotOwnerSummary,
} from './headless-pilot';

export interface BrowserMatrixDerivation {
  readonly unique: HeadlessMatrixSummary;
  readonly saveIntegrity: HeadlessMatrixSummary;
  readonly pending: readonly HeadlessPendingRecord[];
  readonly expectedPendingSubcases: readonly string[];
  readonly missingSpecies: readonly string[];
  readonly missingBattleForms: readonly string[];
}

/**
 * Derive the slice-scoped U1–U21 and S1–S16 matrices for the browser lane and
 * assert the exact content-derived pending set, matching the headless lane.
 */
export function deriveBrowserMatrices(options: {
  readonly facts: SaveContentFacts;
  readonly quests: QuestCatalog;
  readonly contentVersion: string;
  readonly fixtureDir: string;
  readonly plan: AcquisitionPlan;
}): BrowserMatrixDerivation {
  const { facts, quests, contentVersion, fixtureDir, plan } = options;
  const scopeSpecies = new Set(plan.targets.speciesIds);
  const scopeFormKeys = facts.forms
    .filter((form) => scopeSpecies.has(form.speciesId))
    .map((form) => form.key);
  const uniqueQuests = Object.values(quests.quests)
    .filter(
      (quest): quest is Extract<typeof quest, { kind: 'legendary-mythical' }> =>
        quest.kind === 'legendary-mythical',
    )
    .map((quest) => ({
      questId: quest.id,
      speciesId: quest.speciesId,
      acquisition: quest.uniqueEncounter.acquisition,
    }));
  const uniqueMatrix = deriveUniqueSlotMatrix(
    {
      contentVersion,
      species: facts.species,
      uniqueSpeciesIds: facts.uniqueSpeciesIds,
      forms: facts.forms,
      uniqueEvolutionRoutes: facts.uniqueEvolutionRoutes ?? [],
      perSaveAlternatives: facts.perSaveAlternatives,
      uniqueQuests,
    },
    {
      speciesIds: plan.targets.speciesIds,
      formKeys: scopeFormKeys,
      questIds: plan.scope.questIds,
    },
  );
  if (
    uniqueMatrix.rows.map((row) => row.id).join(',') !==
    UNIQUE_SLOT_MATRIX_ROW_IDS.join(',')
  ) {
    throw new Error('The unique-slot matrix did not derive all 21 rows.');
  }
  const pendingRows = uniqueMatrix.rows
    .filter((row) => row.status === 'pending-content')
    .map((row) => row.id);
  if (uniqueMatrix.pendingRowIds.join(',') !== pendingRows.join(',')) {
    throw new Error(
      'The U-matrix pending rows differ from its pending row list.',
    );
  }
  for (const row of uniqueMatrix.rows) {
    if (
      row.status === 'pending-content' &&
      row.pendingContentIds.length === 0
    ) {
      throw new Error(
        `The pending U row "${row.id}" names no missing content.`,
      );
    }
    if (row.status === 'green' && row.pendingContentIds.length > 0) {
      throw new Error(
        `The green U row "${row.id}" still names pending content.`,
      );
    }
  }
  if (
    uniqueMatrix.pendingContentIds.join(',') !==
    sortedUnique(
      uniqueMatrix.rows.flatMap((row) => row.pendingContentIds),
    ).join(',')
  ) {
    throw new Error('The U-matrix pending-content union is inconsistent.');
  }

  const saveMatrix = deriveSaveIntegrityMatrix(
    {
      contentVersion,
      facts,
      saveSchemaVersion: SAVE_SCHEMA_VERSION,
      fixtureSchemaVersions: fixtureSchemaVersions(fixtureDir),
      migrations: SAVE_MIGRATIONS.map(({ from, to }) => ({ from, to })),
      autosaveTriggers: SAVE_AUTOSAVE_TRIGGERS,
    },
    {
      speciesIds: plan.targets.speciesIds,
      formKeys: scopeFormKeys,
    },
  );
  if (
    saveMatrix.rows.map((row) => row.id).join(',') !==
    SAVE_INTEGRITY_MATRIX_ROW_IDS.join(',')
  ) {
    throw new Error('The save-integrity matrix did not derive all 16 rows.');
  }
  const allSpecies = facts.species.map((species) => species.id).sort(compareIds);
  const missingSpecies = allSpecies.filter(
    (speciesId) => !scopeSpecies.has(speciesId),
  );
  const allBattleForms = facts.forms
    .filter((form) => form.kind === 'battle')
    .map((form) => form.key)
    .sort(compareIds);
  const scopeForms = new Set(scopeFormKeys);
  const missingBattleForms = allBattleForms.filter(
    (formKey) => !scopeForms.has(formKey),
  );
  const expectedPendingSubcases: string[] = [];
  if (missingSpecies.length > 0) {
    expectedPendingSubcases.push('S13.completion-autosave');
  }
  if (missingBattleForms.length > 0) {
    expectedPendingSubcases.push('S15.derived-battle-form-state');
  }
  if (
    saveMatrix.pendingSubcaseIds.join(',') !==
    expectedPendingSubcases.join(',')
  ) {
    throw new Error(
      'The S-matrix pending subcases differ from the content-derived pending subcases.',
    );
  }
  const expectedPendingContent = sortedUnique([
    ...missingSpecies,
    ...missingBattleForms,
  ]);
  if (
    saveMatrix.pendingContentIds.join(',') !== expectedPendingContent.join(',')
  ) {
    throw new Error(
      'The S-matrix pending-content set is not the exact content-derived missing set.',
    );
  }
  const pending: HeadlessPendingRecord[] = [];
  for (const row of uniqueMatrix.rows) {
    if (row.status === 'pending-content') {
      pending.push({
        id: row.id,
        pendingContentIds: [...row.pendingContentIds],
      });
    }
  }
  for (const subcase of saveMatrix.rows.flatMap((row) => row.subcases)) {
    if (subcase.status === 'pending-content') {
      pending.push({
        id: subcase.id,
        pendingContentIds: [...subcase.pendingContentIds],
      });
    }
  }
  return {
    unique: matrixSummary(uniqueMatrix),
    saveIntegrity: matrixSummary(saveMatrix),
    pending: pending.sort((left, right) => compareIds(left.id, right.id)),
    expectedPendingSubcases,
    missingSpecies,
    missingBattleForms,
  };
}

function expectedUniqueSpecies(
  plan: AcquisitionPlan,
  facts: SaveContentFacts,
): string[] {
  return sortedUnique(
    plan.steps
      .map((step) => step.target.speciesId)
      .filter((speciesId) =>
        facts.uniqueSpeciesIds.includes(speciesId),
      ),
  );
}

function expectedQuestIds(plan: AcquisitionPlan): string[] {
  return sortedUnique(
    plan.steps
      .map((step) => step.questId)
      .filter((questId): questId is string => questId !== null),
  );
}

/**
 * Assert the browser bootstrap checkpoint matches the accepted loadout: one
 * caught species, no flags/unique/quest progress, the content-derived access,
 * onboarding complete, and no per-save-limited stock.
 */
export function validateBootstrapCheckpoint(options: {
  readonly snapshot: SaveSnapshot;
  readonly facts: SaveContentFacts;
  readonly plan: AcquisitionPlan;
  readonly fieldAbilityIds: readonly string[];
  readonly waypointIds: readonly string[];
  readonly itemLimits: readonly {
    readonly itemIds: readonly string[];
  }[];
}): string {
  const { snapshot, facts, plan, fieldAbilityIds, waypointIds, itemLimits } =
    options;
  const issues = validateSaveSnapshot(snapshot, facts);
  if (issues.length > 0) {
    throw new Error(
      `The bootstrap checkpoint is invalid: ${issues
        .slice(0, 5)
        .map((issue) => `${issue.code} ${issue.location}`)
        .join('; ')}`,
    );
  }
  const caught = caughtSpeciesIds(snapshot);
  if (caught.length !== 1 || caught[0] !== plan.starter.speciesId) {
    throw new Error(
      `The bootstrap checkpoint caught ${caught.join(', ')} instead of the starter.`,
    );
  }
  if (obtainedVariantFlags(snapshot).length !== 0) {
    throw new Error('The bootstrap checkpoint obtained a variant flag.');
  }
  if (snapshot.uniqueSlots.some((slot) => slot.state === 'acquired')) {
    throw new Error('The bootstrap checkpoint acquired a unique slot.');
  }
  if (completedQuestIds(snapshot).length !== 0) {
    throw new Error('The bootstrap checkpoint completed a quest.');
  }
  const fieldAbilities = sortedUnique(snapshot.world.fieldAbilities);
  const waypoints = sortedUnique(snapshot.world.discoveredWaypoints);
  for (const ability of fieldAbilityIds) {
    if (!fieldAbilities.includes(ability)) {
      throw new Error(
        `The bootstrap checkpoint lacks the field ability ${ability}.`,
      );
    }
  }
  for (const waypoint of waypointIds) {
    if (!waypoints.includes(waypoint)) {
      throw new Error(
        `The bootstrap checkpoint lacks the waypoint ${waypoint}.`,
      );
    }
  }
  if (!snapshot.flags.includes('world.handoff-complete')) {
    throw new Error('The bootstrap checkpoint did not finish onboarding.');
  }
  for (const limit of itemLimits) {
    for (const itemId of limit.itemIds) {
      if (ownedItemCount(snapshot, itemId) !== 0) {
        throw new Error(
          `The bootstrap checkpoint carries the per-save-limited item ${itemId}.`,
        );
      }
    }
  }
  return `level 100, ${caught.length} caught species, ${waypoints.length} waypoints, ${fieldAbilities.length} field abilities`;
}

/** Assert the initial unique ledger is complete and entirely unacquired. */
export function validateInitialUniqueLedger(options: {
  readonly snapshot: SaveSnapshot;
  readonly facts: SaveContentFacts;
  readonly quests: QuestCatalog;
}): string {
  const { snapshot, facts, quests } = options;
  const uniqueIds = new Set(facts.uniqueSpeciesIds);
  if (snapshot.uniqueSlots.length !== uniqueIds.size) {
    throw new Error(
      `The initial unique ledger has ${snapshot.uniqueSlots.length} rows, expected ${uniqueIds.size}.`,
    );
  }
  if (snapshot.uniqueSlots.some((slot) => slot.state !== 'unacquired')) {
    throw new Error('The initial unique ledger has an acquired slot.');
  }
  if (allInstances(snapshot).some((instance) => uniqueIds.has(instance.speciesId))) {
    throw new Error('The initial save owns a unique instance.');
  }
  const uniqueQuestIds = new Set(
    Object.values(quests.quests)
      .filter((quest) => quest.kind === 'legendary-mythical')
      .map((quest) => quest.id),
  );
  if (
    completedQuestIds(snapshot).some((questId) => uniqueQuestIds.has(questId))
  ) {
    throw new Error('The initial save completed a unique quest.');
  }
  return `${snapshot.uniqueSlots.length} rows, all unacquired`;
}

/** Assert the final browser save equals the slice plan's exact target set. */
export function validateFinalBrowserSave(options: {
  readonly snapshot: SaveSnapshot;
  readonly facts: SaveContentFacts;
  readonly plan: AcquisitionPlan;
}): string {
  const { snapshot, facts, plan } = options;
  const targets = new Set(plan.targets.speciesIds);
  const caught = caughtSpeciesIds(snapshot);
  if (caught.length !== targets.size) {
    throw new Error(
      `The final save caught ${caught.length} species, expected ${targets.size}.`,
    );
  }
  const missing = [...targets].filter(
    (speciesId) => !caught.includes(speciesId),
  );
  if (missing.length > 0) {
    throw new Error(`The final save is missing ${missing.join(', ')}.`);
  }
  const extra = caught.filter((speciesId) => !targets.has(speciesId));
  if (extra.length > 0) {
    throw new Error(
      `The final save caught out-of-scope species ${extra.join(', ')}.`,
    );
  }
  const flags = obtainedVariantFlags(snapshot);
  const expectedFlags = sortedUnique(plan.targets.variantFormKeys);
  if (flags.join(',') !== expectedFlags.join(',')) {
    throw new Error(
      `The final variant flags "${flags.join(',')}" differ from "${expectedFlags.join(',')}".`,
    );
  }
  const acquired = uniqueSlotOwnerSummary(snapshot).map((slot) => slot.speciesId);
  const expectedUnique = expectedUniqueSpecies(plan, facts);
  if (acquired.join(',') !== expectedUnique.join(',')) {
    throw new Error(
      `The final unique slots "${acquired.join(',')}" differ from "${expectedUnique.join(',')}".`,
    );
  }
  const expectedQuests = expectedQuestIds(plan);
  const completed = completedQuestIds(snapshot);
  for (const questId of expectedQuests) {
    if (!completed.includes(questId)) {
      throw new Error(`The final save did not complete ${questId}.`);
    }
  }
  const full = snapshot.completion.marks.includes('pokedex-complete');
  const allSpecies = facts.species.length;
  if (caught.length < allSpecies && full) {
    throw new Error('The slice save marked the full Pokédex complete.');
  }
  if (caught.length === allSpecies && !full) {
    throw new Error('The full Pokédex save lacks its completion mark.');
  }
  return `${caught.length}/${targets.size} target species, ${flags.length} variant flags, ${acquired.length} unique slots, ${completed.length} completed quests`;
}

/** Assert the final unique ledger rows, owner lineage, and release refusal. */
export function validateFinalUniqueLedger(options: {
  readonly snapshot: SaveSnapshot;
  readonly facts: SaveContentFacts;
  readonly quests: QuestCatalog;
  readonly plan: AcquisitionPlan;
}): string {
  const { snapshot, facts, quests, plan } = options;
  const expected = expectedUniqueSpecies(plan, facts);
  const acquired = uniqueSlotOwnerSummary(snapshot);
  if (acquired.length !== expected.length) {
    throw new Error(
      `The final unique ledger has ${acquired.length} acquired slots, expected ${expected.length}.`,
    );
  }
  for (const owner of acquired) {
    if (!expected.includes(owner.speciesId)) {
      throw new Error(`The unique slot ${owner.speciesId} was not in the plan.`);
    }
    const instances = allInstances(snapshot).filter(
      (instance) => instance.speciesId === owner.speciesId,
    );
    if (instances.length !== 1 || instances[0]!.id !== owner.ownerInstanceId) {
      throw new Error(
        `The unique ${owner.speciesId} does not have exactly its owner instance.`,
      );
    }
    const released = releaseInstance(snapshot, owner.ownerInstanceId, facts);
    if (released.ok || released.reason !== 'unique-cannot-release') {
      throw new Error(`The unique ${owner.speciesId} could be released.`);
    }
  }
  for (const slot of snapshot.uniqueSlots) {
    if (expected.includes(slot.speciesId)) continue;
    if (slot.state !== 'unacquired') {
      throw new Error(`The out-of-plan unique ${slot.speciesId} is acquired.`);
    }
    if (
      allInstances(snapshot).some(
        (instance) => instance.speciesId === slot.speciesId,
      )
    ) {
      throw new Error(
        `The out-of-plan unique ${slot.speciesId} has an instance.`,
      );
    }
  }
  const uniqueQuestIds = new Set(
    Object.values(quests.quests)
      .filter((quest) => quest.kind === 'legendary-mythical')
      .map((quest) => quest.id),
  );
  const completedUniqueQuests = completedQuestIds(snapshot).filter((questId) =>
    uniqueQuestIds.has(questId),
  );
  const expectedUniqueQuests = sortedUnique(
    plan.steps
      .map((step) => step.questId)
      .filter(
        (questId): questId is string =>
          questId !== null && uniqueQuestIds.has(questId),
      ),
  );
  if (completedUniqueQuests.join(',') !== expectedUniqueQuests.join(',')) {
    throw new Error(
      `The final unique quests "${completedUniqueQuests.join(',')}" differ from "${expectedUniqueQuests.join(',')}".`,
    );
  }
  return `${acquired.length} acquired unique slots, one owner each, release refused`;
}

/** Assert the final save has exactly the production v2 snapshot fields. */
export function validateFinalSaveFields(snapshot: SaveSnapshot): string {
  const expected = Object.keys(saveSnapshotV2Schema.shape).sort(compareIds);
  const actual = Object.keys(snapshot).sort(compareIds);
  if (actual.join(',') !== expected.join(',')) {
    throw new Error(
      `The final save fields "${actual.join(',')}" differ from the schema "${expected.join(',')}".`,
    );
  }
  return `${actual.length} schema fields, no additions`;
}

/** Build the report's final summary and validation-issue count. */
export function buildBrowserFinalSummary(options: {
  readonly snapshot: SaveSnapshot;
  readonly facts: SaveContentFacts;
  readonly quests: QuestCatalog;
  readonly plan: AcquisitionPlan;
  readonly activeSnapshotId: string | null;
}): {
  readonly final: NonNullable<HeadlessEvidenceReport['final']>;
  readonly validationIssueCount: number;
} {
  const { snapshot, facts, quests, plan, activeSnapshotId } = options;
  const targets = new Set(plan.targets.speciesIds);
  const caught = caughtSpeciesIds(snapshot);
  const variantFlags = obtainedVariantFlags(snapshot);
  const issues = validateSaveSnapshot(snapshot, facts);
  const questSummary = Object.values(quests.quests)
    .sort((left, right) => compareIds(left.id, right.id))
    .map((quest) => {
      const state = snapshot.quests[quest.id];
      return {
        questId: quest.id,
        status: (state?.status ?? 'not-started') as
          | 'not-started'
          | 'active'
          | 'complete',
        beatId: state?.beatId ?? null,
      };
    });
  return {
    validationIssueCount: issues.length,
    final: {
      caughtSpecies: caught.length,
      targetSpeciesCaught: caught.filter((speciesId) => targets.has(speciesId))
        .length,
      targetSpeciesTotal: targets.size,
      variantFlags: variantFlags.length,
      targetVariantFlags: plan.targets.variantFormKeys.length,
      uniqueSlotsAcquired: snapshot.uniqueSlots.filter(
        (slot) => slot.state === 'acquired',
      ).length,
      uniqueSlotsTotal: snapshot.uniqueSlots.length,
      uniqueSlotOwners: uniqueSlotOwnerSummary(snapshot),
      uniqueLedger: [...snapshot.uniqueSlots]
        .sort((left, right) => compareIds(left.speciesId, right.speciesId))
        .map((slot) => ({
          speciesId: slot.speciesId,
          state: slot.state,
          ownerInstanceId:
            slot.state === 'acquired' ? slot.ownerInstanceId : null,
          lineageState: uniqueLineageState(snapshot, slot, facts),
        })),
      variantFlagFormKeys: variantFlags,
      variantFlagTotal: facts.variantFlagFormKeys.length,
      completedQuests: completedQuestIds(snapshot),
      questSummary,
      completionMarks: [...snapshot.completion.marks].sort(compareIds),
      fullPokedexComplete: snapshot.completion.marks.includes('pokedex-complete'),
      saveFields: Object.keys(snapshot).sort(compareIds),
      valid: issues.length === 0,
      activeSnapshotId,
      checksum: snapshot.checksum,
    },
  };
}

export type { HeadlessMatrixSummary };
