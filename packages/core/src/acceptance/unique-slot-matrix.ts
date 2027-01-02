import type { AcquisitionMethod } from '../content/records/quests';
import type {
  SaveFormAlternativeFact,
  SaveFormFact,
  SaveSpeciesFact,
  SaveUniqueEvolutionRouteFact,
} from '../save/records';

/**
 * The accepted U1–U21 unique-slot matrix from #43/research/21.
 *
 * The matrix is acceptance tooling, not a second rules engine. Every row's
 * subjects and its `pending-content` set are derived from the content facts
 * and the acceptance scope (the same target set the acquisition planner
 * consumes), so a content change moves rows between green and pending without
 * editing a hand-maintained list of species, forms, quests, or routes.
 */
export const UNIQUE_SLOT_MATRIX_ROW_IDS = [
  'U1',
  'U2',
  'U3',
  'U4',
  'U5',
  'U6',
  'U7',
  'U8',
  'U9',
  'U10',
  'U11',
  'U12',
  'U13',
  'U14',
  'U15',
  'U16',
  'U17',
  'U18',
  'U19',
  'U20',
  'U21',
] as const;
export type UniqueSlotMatrixRowId =
  (typeof UNIQUE_SLOT_MATRIX_ROW_IDS)[number];

export type UniqueSlotMatrixRowStatus = 'green' | 'pending-content';

/** The acceptance scope the U matrix runs inside (M3: the full corpus). */
export interface UniqueSlotMatrixScope {
  readonly speciesIds: readonly string[];
  readonly formKeys: readonly string[];
  readonly questIds: readonly string[];
}

export type UniqueSlotMatrixForm = SaveFormFact;
export type UniqueSlotMatrixSpecies = SaveSpeciesFact;
export type UniqueSlotMatrixEvolutionRoute = SaveUniqueEvolutionRouteFact;
export type UniqueSlotMatrixAlternative = SaveFormAlternativeFact;

export interface UniqueSlotMatrixQuest {
  readonly questId: string;
  readonly speciesId: string;
  readonly acquisition: AcquisitionMethod;
}

export interface UniqueSlotMatrixContent {
  readonly contentVersion?: string;
  readonly species: readonly UniqueSlotMatrixSpecies[];
  readonly uniqueSpeciesIds: readonly string[];
  readonly forms: readonly UniqueSlotMatrixForm[];
  readonly uniqueEvolutionRoutes: readonly UniqueSlotMatrixEvolutionRoute[];
  readonly perSaveAlternatives: readonly UniqueSlotMatrixAlternative[];
  readonly uniqueQuests: readonly UniqueSlotMatrixQuest[];
}

export interface UniqueSlotMatrixRow {
  readonly id: UniqueSlotMatrixRowId;
  readonly status: UniqueSlotMatrixRowStatus;
  /**
   * Content ids of this row's applicable subjects inside the scope: species,
   * forms, quests, or `source->target` route ids depending on the row.
   */
  readonly subjectIds: readonly string[];
  /**
   * The content ids this row still needs before it can go green, or the
   * missing content-family id when a required family has no records yet.
   */
  readonly pendingContentIds: readonly string[];
}

export interface UniqueSlotMatrixReport {
  readonly contentVersion: string | null;
  readonly scope: UniqueSlotMatrixScope;
  readonly rows: readonly UniqueSlotMatrixRow[];
  readonly pendingRowIds: readonly UniqueSlotMatrixRowId[];
  /** Union of every row's pending content ids, sorted and de-duplicated. */
  readonly pendingContentIds: readonly string[];
}

function compareIds(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function sortedUnique(values: Iterable<string>): string[] {
  return [...new Set(values)].sort(compareIds);
}

function routeKey(route: UniqueSlotMatrixEvolutionRoute): string {
  return `${route.sourceSpeciesId}->${route.targetSpeciesId}`;
}

function uniqueRoutes(
  routes: readonly UniqueSlotMatrixEvolutionRoute[],
): UniqueSlotMatrixEvolutionRoute[] {
  const byKey = new Map<string, UniqueSlotMatrixEvolutionRoute>();
  for (const route of routes) {
    byKey.set(routeKey(route), route);
  }
  return [...byKey.entries()]
    .sort(([left], [right]) => compareIds(left, right))
    .map(([, route]) => route);
}

function routeComponents(
  routes: readonly UniqueSlotMatrixEvolutionRoute[],
): string[][] {
  const adjacency = new Map<string, Set<string>>();
  const link = (left: string, right: string): void => {
    const from = adjacency.get(left) ?? new Set<string>();
    from.add(right);
    adjacency.set(left, from);
    const to = adjacency.get(right) ?? new Set<string>();
    to.add(left);
    adjacency.set(right, to);
  };
  for (const route of routes) {
    link(route.sourceSpeciesId, route.targetSpeciesId);
  }
  const visited = new Set<string>();
  const components: string[][] = [];
  for (const start of [...adjacency.keys()].sort(compareIds)) {
    if (visited.has(start)) continue;
    const component: string[] = [];
    const queue = [start];
    visited.add(start);
    while (queue.length > 0) {
      const current = queue.shift()!;
      component.push(current);
      for (const next of adjacency.get(current) ?? []) {
        if (visited.has(next)) continue;
        visited.add(next);
        queue.push(next);
      }
    }
    components.push(component.sort(compareIds));
  }
  return components;
}

/**
 * Derive every row's status and the exact `pending-content` report for one
 * content version and acceptance scope. A row is green when at least one of
 * its subjects is in scope and no content the row still requires is missing;
 * otherwise it is `pending-content` naming the missing content ids.
 */
export function deriveUniqueSlotMatrix(
  content: UniqueSlotMatrixContent,
  scope: UniqueSlotMatrixScope,
): UniqueSlotMatrixReport {
  const uniqueSpeciesIds = sortedUnique(content.uniqueSpeciesIds);
  const uniqueSpecies = new Set(uniqueSpeciesIds);
  const speciesIds = new Set(scope.speciesIds);
  const formKeys = new Set(scope.formKeys);
  const questIds = new Set(scope.questIds);

  const defaultFormBySpecies = new Map(
    content.species.map((species) => [species.id, species.defaultFormKey] as const),
  );
  const formsBySpecies = new Map<string, string[]>();
  for (const form of content.forms) {
    const bucket = formsBySpecies.get(form.speciesId) ?? [];
    bucket.push(form.key);
    formsBySpecies.set(form.speciesId, bucket);
  }
  const uniqueForms = content.forms.filter((form) =>
    uniqueSpecies.has(form.speciesId),
  );
  const nonDefaultUniqueForms = uniqueForms.filter(
    (form) =>
      form.key !== (defaultFormBySpecies.get(form.speciesId) ?? form.speciesId),
  );
  const multiFormUniqueSpecies = uniqueSpeciesIds.filter(
    (speciesId) => (formsBySpecies.get(speciesId)?.length ?? 0) > 1,
  );

  const routes = uniqueRoutes(content.uniqueEvolutionRoutes);
  const routeTargets = sortedUnique(
    routes.map((route) => route.targetSpeciesId),
  );
  const questBySpeciesId = new Map(
    content.uniqueQuests.map((quest) => [quest.speciesId, quest] as const),
  );

  const scopeUniqueSpecies = uniqueSpeciesIds.filter((speciesId) =>
    speciesIds.has(speciesId),
  );
  const scopeQuests = content.uniqueQuests.filter(
    (quest) =>
      questIds.has(quest.questId) && speciesIds.has(quest.speciesId),
  );
  const captureQuests = content.uniqueQuests.filter(
    (quest) => quest.acquisition === 'capture',
  );
  const scopeCaptureQuests = scopeQuests.filter(
    (quest) => quest.acquisition === 'capture',
  );
  const giftChoiceQuests = content.uniqueQuests.filter(
    (quest) =>
      quest.acquisition === 'gift' || quest.acquisition === 'choice',
  );
  const scopeGiftChoiceQuests = scopeQuests.filter(
    (quest) =>
      quest.acquisition === 'gift' || quest.acquisition === 'choice',
  );

  const routeMissingEndpoints = sortedUnique(
    routes.flatMap((route) =>
      [route.sourceSpeciesId, route.targetSpeciesId].filter(
        (speciesId) => !speciesIds.has(speciesId),
      ),
    ),
  );
  const inScopeRoutes = routes.filter(
    (route) =>
      speciesIds.has(route.sourceSpeciesId) &&
      speciesIds.has(route.targetSpeciesId),
  );

  const rows: UniqueSlotMatrixRow[] = [];
  const addRow = (
    id: UniqueSlotMatrixRowId,
    subjectIds: Iterable<string>,
    pendingContentIds: Iterable<string>,
  ): void => {
    const subjects = sortedUnique(subjectIds);
    const pending = sortedUnique(pendingContentIds);
    rows.push({
      id,
      status: pending.length > 0 ? 'pending-content' : 'green',
      subjectIds: subjects,
      pendingContentIds: pending,
    });
  };

  // U1: the permanent ledger always has one row per admitted unique species.
  addRow(
    'U1',
    uniqueSpeciesIds,
    uniqueSpeciesIds.length > 0 ? [] : ['unique-species'],
  );

  // U2: capture acquisition is exercised by each in-scope capture quest.
  addRow(
    'U2',
    scopeCaptureQuests.map((quest) => quest.speciesId),
    scopeCaptureQuests.length > 0
      ? []
      : captureQuests.length > 0
        ? captureQuests
            .filter((quest) => !questIds.has(quest.questId))
            .map((quest) => quest.questId)
        : uniqueSpeciesIds,
  );

  // U3: quest gift/choice acquisition.
  addRow(
    'U3',
    scopeGiftChoiceQuests.map((quest) => quest.questId),
    scopeGiftChoiceQuests.length > 0
      ? []
      : giftChoiceQuests.length > 0
        ? giftChoiceQuests
            .filter(
              (quest) =>
                !questIds.has(quest.questId) ||
                !speciesIds.has(quest.speciesId),
            )
            .map((quest) => quest.questId)
        : uniqueSpeciesIds,
  );

  // U4/U5: evolution into a free / filled unique target.
  const routeSubjects = inScopeRoutes.map(routeKey);
  const routePending = routes.length > 0 ? routeMissingEndpoints : uniqueSpeciesIds;
  addRow('U4', routeSubjects, inScopeRoutes.length > 0 ? [] : routePending);
  addRow('U5', routeSubjects, inScopeRoutes.length > 0 ? [] : routePending);

  // U6/U7/U9: confrontation, failure, retry, and fast travel/re-entry apply
  // to the capture quests that author a battle node. Gift, choice, and
  // evolution routes complete through their own interactions without a
  // confrontation spawn, so they are U3/U4/U16 subjects instead.
  const encounterPending =
    captureQuests.length > 0
      ? captureQuests
          .filter(
            (quest) =>
              !questIds.has(quest.questId) || !speciesIds.has(quest.speciesId),
          )
          .map((quest) => quest.questId)
      : uniqueSpeciesIds;
  for (const id of ['U6', 'U7', 'U9'] as const) {
    addRow(
      id,
      scopeCaptureQuests.map((quest) => quest.questId),
      scopeCaptureQuests.length > 0 ? [] : encounterPending,
    );
  }

  // U8/U11/U12/U13/U14/U15/U20: save-level operations need at least one
  // in-scope unique species to exercise the acquired roster.
  const saveRowPending = scopeUniqueSpecies.length > 0 ? [] : uniqueSpeciesIds;
  for (const id of [
    'U8',
    'U11',
    'U12',
    'U13',
    'U14',
    'U15',
    'U20',
  ] as const) {
    addRow(id, scopeUniqueSpecies, saveRowPending);
  }

  // U10: persistent/battle form changes need every form of a multi-form
  // unique species in scope.
  const requiredUniqueForms = sortedUnique(
    multiFormUniqueSpecies.flatMap(
      (speciesId) => formsBySpecies.get(speciesId) ?? [],
    ),
  );
  const missingUniqueForms = requiredUniqueForms.filter(
    (formKey) => !formKeys.has(formKey),
  );
  addRow(
    'U10',
    nonDefaultUniqueForms
      .filter((form) => formKeys.has(form.key))
      .map((form) => form.key),
    requiredUniqueForms.length > 0 ? missingUniqueForms : uniqueSpeciesIds,
  );

  // U16: quest resolution after evolution needs the evolution route and its
  // target's unique quest in scope.
  const scopeEvolutionQuestTargets = routeTargets.filter((speciesId) => {
    const quest = questBySpeciesId.get(speciesId);
    return (
      quest !== undefined &&
      questIds.has(quest.questId) &&
      speciesIds.has(speciesId) &&
      inScopeRoutes.some((route) => route.targetSpeciesId === speciesId)
    );
  });
  const u16Pending = sortedUnique([
    ...routeMissingEndpoints,
    ...routeTargets.filter(
      (speciesId) =>
        !content.uniqueQuests.some((quest) => quest.speciesId === speciesId),
    ),
    ...routeTargets.flatMap((speciesId) => {
      const quest = questBySpeciesId.get(speciesId);
      return quest !== undefined && !questIds.has(quest.questId)
        ? [quest.questId]
        : [];
    }),
  ]);
  addRow(
    'U16',
    scopeEvolutionQuestTargets,
    routes.length > 0
      ? scopeEvolutionQuestTargets.length > 0 && u16Pending.length === 0
        ? []
        : u16Pending
      : uniqueSpeciesIds,
  );

  // U17: every unique species needs its authored unique quest in scope.
  const u17Pending = uniqueSpeciesIds.flatMap((speciesId) => {
    const quest = questBySpeciesId.get(speciesId);
    if (quest === undefined) return [speciesId];
    return questIds.has(quest.questId) ? [] : [quest.questId];
  });
  addRow(
    'U17',
    scopeQuests.map((quest) => quest.questId),
    u17Pending,
  );

  // U18: each per-save alternative needs both branches in scope.
  const requiredAlternativeForms = sortedUnique(
    content.perSaveAlternatives.flatMap((alternative) => [
      alternative.baseFormKey,
      alternative.alternativeFormKey,
    ]),
  );
  const missingAlternativeForms = requiredAlternativeForms.filter(
    (formKey) => !formKeys.has(formKey),
  );
  const inScopeAlternatives = content.perSaveAlternatives.filter(
    (alternative) =>
      formKeys.has(alternative.baseFormKey) &&
      formKeys.has(alternative.alternativeFormKey),
  );
  addRow(
    'U18',
    inScopeAlternatives.map((alternative) => alternative.alternativeFormKey),
    content.perSaveAlternatives.length > 0
      ? missingAlternativeForms
      : uniqueSpeciesIds,
  );

  // U19: every unique-to-unique / non-unique-to-unique chain in scope.
  const components = routeComponents(routes);
  const requiredComponentNodes = sortedUnique(
    components.flatMap((component) => component),
  );
  const componentsInScope = components.filter((component) =>
    component.every((speciesId) => speciesIds.has(speciesId)),
  );
  const missingComponentNodes = requiredComponentNodes.filter(
    (speciesId) => !speciesIds.has(speciesId),
  );
  addRow(
    'U19',
    componentsInScope.flatMap((component) => component),
    requiredComponentNodes.length > 0
      ? componentsInScope.length === components.length
        ? []
        : missingComponentNodes
      : uniqueSpeciesIds,
  );

  // U21: no unique species may appear as an ordinary wild entry or spawn.
  addRow('U21', uniqueSpeciesIds, []);

  const rowOrder = new Map(
    UNIQUE_SLOT_MATRIX_ROW_IDS.map((id, index) => [id, index] as const),
  );
  rows.sort(
    (left, right) => (rowOrder.get(left.id) ?? 0) - (rowOrder.get(right.id) ?? 0),
  );
  const pendingRowIds = rows
    .filter((row) => row.status === 'pending-content')
    .map((row) => row.id);
  return {
    contentVersion: content.contentVersion ?? null,
    scope: {
      speciesIds: sortedUnique(scope.speciesIds),
      formKeys: sortedUnique(scope.formKeys),
      questIds: sortedUnique(scope.questIds),
    },
    rows,
    pendingRowIds,
    pendingContentIds: sortedUnique(
      rows.flatMap((row) => row.pendingContentIds),
    ),
  };
}
