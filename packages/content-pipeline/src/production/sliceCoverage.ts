import {
  ABILITY_FAMILY_ID,
  EVOLUTION_FAMILY_ID,
  FORM_FAMILY_ID,
  HANDLER_KINDS,
  ITEM_FAMILY_ID,
  LEARNSET_FAMILY_ID,
  MOVE_FAMILY_ID,
  SLICE_COVERAGE_SCHEMA_VERSION,
  SLICE_ROOT_KINDS,
  SPECIES_FAMILY_ID,
  STARTERS_FAMILY_ID,
  WILD_ENTRY_FAMILY_ID,
  ZONE_APPEARANCE_FAMILY_ID,
  ZONE_FAMILY_ID,
  validationIssue,
  type FormDesignRule,
  type HandlerImplementationRegistry,
  type HandlerKind,
  type HandlerRegistry,
  type SliceCoverage,
  type SliceCoverageCounts,
  type SliceDesign,
  type SliceHandlerCoverage,
  type SliceHandlerEntry,
  type SlicePendingRoot,
  type SliceRootKind,
  type StarterSelectionConfig,
  type ValidationIssue,
} from '@pokeworld/core';
import type { FamilyRecords } from './familyRecords';

/**
 * Slice coverage derivation.
 *
 * The slice's roots (zone, gym, quest, field-task, shop, starter-kit, and
 * reward ids) are resolved against authored content. Reachability then follows
 * only content facts: wild appearances, starter selection, learnsets,
 * abilities, evolution outcomes gated by obtainable items and conditions,
 * form-change/battle-form rules, item roots, the 23-ball catch family, and
 * items whose authored design marker declares Battle Bag use. A marked item
 * resolves a runtime `use-item` handler keyed by its item id even when its
 * held-item behavior is inert.
 *
 * Root records authored by later tickets are picked up automatically when a
 * family record carries one of the configured root ids. Facts are read from
 * conventional content keys (`speciesId`, `formKey`, `abilityId`, `moveId`/
 * `moveIds`/`moves`, `itemId`/`itemIds`/`heldItemId`/`rewardItemIds`) anywhere
 * in the record, so new slice root content needs no coverage code change.
 *
 * The report always names declared-M2, undeclared, and unimplemented slice
 * handlers. The M1 gate mode turns those reports into blocking validation
 * issues; default `pnpm validate` emits only the always-blocking rules so a
 * slice that is still being authored stays truthful and green.
 */
export interface SliceCoverageInput {
  families: ReadonlyMap<string, FamilyRecords>;
  sliceDesign: SliceDesign;
  starterSelection: StarterSelectionConfig | null;
  formDesignRules?: readonly FormDesignRule[] | null;
  handlerRegistry: HandlerRegistry;
  handlerImplementationRegistry: HandlerImplementationRegistry;
  /**
   * Item ids whose authored content declares Battle Bag use. These items
   * resolve a runtime `use-item` handler keyed by the item id, so they join
   * item handler coverage even though their held-item behavior stays inert.
   */
  battleUseItemIds?: ReadonlySet<string>;
  /**
   * Content location reported when the active selection does not match the
   * slice wild starter set. The M1 gate passes its pin location; other callers
   * pass the design selection location.
   */
  starterSelectionLocation?: string;
  gate: boolean;
  /**
   * Whether gate mode also enforces the M1 handler staging rules. The
   * cumulative M2 gate keeps the slice-root check (`gate`) but replaces handler
   * staging with full in-scope handler coverage, so it passes `false` here.
   * Defaults to `gate`.
   */
  handlerGate?: boolean;
}

export interface SliceCoverageResult {
  coverage: SliceCoverage;
  issues: ValidationIssue[];
}

type RawRecord = Record<string, unknown>;

interface KnownRecords {
  species: Record<string, RawRecord>;
  forms: Record<string, RawRecord>;
  learnsets: Record<string, RawRecord>;
  moves: Record<string, RawRecord>;
  abilities: Record<string, RawRecord>;
  items: Record<string, RawRecord>;
  evolutions: Record<string, RawRecord>;
}

interface ReferenceSets {
  species: Set<string>;
  forms: Set<string>;
  moves: Set<string>;
  abilities: Set<string>;
  items: Set<string>;
}

function compareIds(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function sortedIds(values: Iterable<string>): string[] {
  return [...values].sort(compareIds);
}

function isRecord(value: unknown): value is RawRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function stringValues(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (!Array.isArray(value)) return [];
  return value.filter((entry): entry is string => typeof entry === 'string');
}

function recordsOf(
  families: ReadonlyMap<string, FamilyRecords>,
  familyId: string,
): Record<string, RawRecord> {
  return families.get(familyId)?.records ?? {};
}

function addKnownId(
  target: Set<string>,
  known: Record<string, RawRecord>,
  value: unknown,
): void {
  for (const id of stringValues(value)) {
    if (known[id] !== undefined) target.add(id);
  }
}

function addDefaultForm(
  speciesId: string,
  known: KnownRecords,
  refs: ReferenceSets,
): void {
  const defaultFormKey = known.species[speciesId]?.['defaultFormKey'];
  if (typeof defaultFormKey === 'string' && known.forms[defaultFormKey] !== undefined) {
    refs.forms.add(defaultFormKey);
  }
}

function addSpeciesReference(
  value: unknown,
  formValue: unknown,
  known: KnownRecords,
  refs: ReferenceSets,
): void {
  const explicitForms = stringValues(formValue).filter(
    (formKey) => known.forms[formKey] !== undefined,
  );
  for (const speciesId of stringValues(value)) {
    if (known.species[speciesId] === undefined) continue;
    refs.species.add(speciesId);
    if (explicitForms.length === 0) addDefaultForm(speciesId, known, refs);
  }
  for (const formKey of explicitForms) refs.forms.add(formKey);
}

/**
 * Collects content references from a resolved slice root record. Only ids that
 * resolve in the content model are kept, so display prose or unrelated strings
 * cannot leak into coverage.
 */
function collectReferences(
  value: unknown,
  known: KnownRecords,
  refs: ReferenceSets,
): void {
  if (Array.isArray(value)) {
    for (const item of value) collectReferences(item, known, refs);
    return;
  }
  if (!isRecord(value)) return;

  const formValue = value['formKey'] ?? value['formKeys'] ?? value['form'];
  for (const key of ['speciesId', 'speciesIds', 'species']) {
    if (value[key] !== undefined) {
      addSpeciesReference(value[key], formValue, known, refs);
    }
  }
  addKnownId(refs.forms, known.forms, formValue);
  for (const key of ['abilityId', 'abilityIds', 'ability']) {
    if (value[key] !== undefined) addKnownId(refs.abilities, known.abilities, value[key]);
  }
  for (const key of [
    'moveId',
    'moveIds',
    'moves',
    'move',
    'openingMoveId',
    'preferredMoveIds',
  ]) {
    if (value[key] !== undefined) addKnownId(refs.moves, known.moves, value[key]);
  }
  for (const key of [
    'itemId',
    'itemIds',
    'heldItemId',
    'heldItemIds',
    'heldItem',
    'rewardItemId',
    'rewardItemIds',
    'healingItemIds',
    'item',
    'items',
  ]) {
    if (value[key] !== undefined) addKnownId(refs.items, known.items, value[key]);
  }
  for (const child of Object.values(value)) collectReferences(child, known, refs);
}

interface EvolutionContext {
  formMoves: ReadonlySet<string>;
  reachableSpecies: ReadonlySet<string>;
  reachableAbilities: ReadonlySet<string>;
  reachableItems: ReadonlySet<string>;
  zoneIds: ReadonlySet<string>;
  weatherStates: ReadonlySet<string>;
  moves: Record<string, RawRecord>;
}

function conditionSatisfiable(condition: unknown, context: EvolutionContext): boolean {
  if (!isRecord(condition)) return true;
  const kind = condition['kind'];
  switch (kind) {
    case 'known-move': {
      const moveId = condition['moveId'];
      return typeof moveId === 'string' && context.formMoves.has(moveId);
    }
    case 'known-move-type': {
      const typeId = condition['typeId'];
      if (typeof typeId !== 'string') return false;
      return [...context.formMoves].some(
        (moveId) => context.moves[moveId]?.['type'] === typeId,
      );
    }
    case 'zone': {
      const zoneId = condition['zoneId'];
      return typeof zoneId === 'string' && context.zoneIds.has(zoneId);
    }
    case 'weather': {
      const states = stringValues(condition['states']);
      return states.some((state) => context.weatherStates.has(state));
    }
    case 'ability': {
      if (condition['present'] === false) return true;
      const abilityId = condition['abilityId'];
      return typeof abilityId === 'string' && context.reachableAbilities.has(abilityId);
    }
    case 'coins': {
      const itemId = condition['itemId'];
      return typeof itemId === 'string' && context.reachableItems.has(itemId);
    }
    case 'party': {
      const requirement = condition['requirement'];
      if (!isRecord(requirement)) return false;
      if (requirement['kind'] === 'species' || requirement['kind'] === 'leader') {
        const speciesId = requirement['speciesId'];
        return (
          typeof speciesId === 'string' && context.reachableSpecies.has(speciesId)
        );
      }
      return true;
    }
    case 'defeated-species': {
      const speciesId = condition['speciesId'];
      return (
        typeof speciesId === 'string' && context.reachableSpecies.has(speciesId)
      );
    }
    default:
      return true;
  }
}

function evolutionSatisfiable(
  outcome: RawRecord,
  formMoves: ReadonlySet<string>,
  context: Omit<EvolutionContext, 'formMoves'>,
): boolean {
  if (outcome['itemUse'] !== undefined) {
    const itemUse = outcome['itemUse'];
    if (!isRecord(itemUse)) return false;
    const itemId = itemUse['itemId'];
    if (typeof itemId !== 'string' || !context.reachableItems.has(itemId)) {
      return false;
    }
  }
  const conditions = Array.isArray(outcome['conditions'])
    ? outcome['conditions']
    : [];
  return conditions.every((condition) =>
    conditionSatisfiable(condition, { ...context, formMoves }),
  );
}

function sortedPendingRoots(pending: ReadonlyMap<string, SlicePendingRoot>): SlicePendingRoot[] {
  const kindOrder = new Map<SliceRootKind, number>(
    SLICE_ROOT_KINDS.map((kind, index) => [kind, index] as const),
  );
  return [...pending.values()].sort(
    (left, right) =>
      (kindOrder.get(left.kind) ?? 0) - (kindOrder.get(right.kind) ?? 0) ||
      compareIds(left.id, right.id),
  );
}

function dedupeHandlerEntries(
  entries: readonly SliceHandlerEntry[],
): SliceHandlerEntry[] {
  const byKey = new Map<string, SliceHandlerEntry>();
  for (const entry of entries) {
    byKey.set(`${entry.entryId}\u0000${entry.handlerId}`, entry);
  }
  return [...byKey.values()].sort(
    (left, right) =>
      compareIds(left.entryId, right.entryId) || compareIds(left.handlerId, right.handlerId),
  );
}

function moveHandlerEntries(
  moveIds: readonly string[],
  moves: Record<string, RawRecord>,
): SliceHandlerEntry[] {
  const entries: SliceHandlerEntry[] = [];
  for (const moveId of moveIds) {
    const effect = moves[moveId]?.['effect'];
    if (!isRecord(effect) || effect['kind'] !== 'bespoke') continue;
    const handlerId = effect['handlerId'];
    if (typeof handlerId === 'string') entries.push({ entryId: moveId, handlerId });
  }
  return dedupeHandlerEntries(entries);
}

function abilityHandlerEntries(
  abilityIds: readonly string[],
  abilities: Record<string, RawRecord>,
): SliceHandlerEntry[] {
  const entries: SliceHandlerEntry[] = [];
  for (const abilityId of abilityIds) {
    const handlerId = abilities[abilityId]?.['handlerId'];
    if (typeof handlerId === 'string') entries.push({ entryId: abilityId, handlerId });
  }
  return dedupeHandlerEntries(entries);
}

function itemHandlerEntries(
  itemIds: readonly string[],
  items: Record<string, RawRecord>,
  battleUseItemIds: ReadonlySet<string>,
): SliceHandlerEntry[] {
  const entries: SliceHandlerEntry[] = [];
  for (const itemId of itemIds) {
    const record = items[itemId];
    if (record === undefined) continue;
    const behavior = record['behavior'];
    if (isRecord(behavior) && behavior['kind'] === 'handler') {
      const handlerId = behavior['handlerId'];
      if (typeof handlerId === 'string') entries.push({ entryId: itemId, handlerId });
    }
    const ball = record['ball'];
    if (isRecord(ball)) {
      const handlerId = ball['handlerId'];
      if (typeof handlerId === 'string') entries.push({ entryId: itemId, handlerId });
    }
    if (battleUseItemIds.has(itemId)) {
      entries.push({ entryId: itemId, handlerId: itemId });
    }
  }
  return dedupeHandlerEntries(entries);
}

function summarizeHandlerFamily(
  kind: HandlerKind,
  entries: readonly SliceHandlerEntry[],
  handlerRegistry: HandlerRegistry,
  handlerImplementationRegistry: HandlerImplementationRegistry,
): SliceHandlerCoverage {
  const handlerIds = sortedIds(new Set(entries.map((entry) => entry.handlerId)));
  const declaredM1: string[] = [];
  const declaredM2: string[] = [];
  const undeclared: string[] = [];
  const implemented: string[] = [];
  const unimplemented: string[] = [];
  for (const handlerId of handlerIds) {
    const declaration = handlerRegistry.get(kind, handlerId);
    if (declaration === undefined) undeclared.push(handlerId);
    else if (declaration.milestone === 'M1') declaredM1.push(handlerId);
    else declaredM2.push(handlerId);
    if (handlerImplementationRegistry.has(kind, handlerId)) implemented.push(handlerId);
    else unimplemented.push(handlerId);
  }
  const reachable = new Set(handlerIds);
  const nonSliceDeclaredM1 = sortedIds(
    handlerRegistry
      .list(kind)
      .filter(
        (declaration) =>
          declaration.milestone === 'M1' && !reachable.has(declaration.handlerId),
      )
      .map((declaration) => declaration.handlerId),
  );
  return {
    kind,
    entries: [...entries],
    declaredM1,
    declaredM2,
    undeclared,
    implemented,
    unimplemented,
    nonSliceDeclaredM1,
  };
}

export function deriveSliceCoverage(input: SliceCoverageInput): SliceCoverageResult {
  const {
    families,
    sliceDesign,
    starterSelection,
    formDesignRules,
    handlerRegistry,
    handlerImplementationRegistry,
    battleUseItemIds = new Set<string>(),
    starterSelectionLocation = 'design/starters.json.selection',
    gate,
    handlerGate = gate,
  } = input;

  const known: KnownRecords = {
    species: recordsOf(families, SPECIES_FAMILY_ID),
    forms: recordsOf(families, FORM_FAMILY_ID),
    learnsets: recordsOf(families, LEARNSET_FAMILY_ID),
    moves: recordsOf(families, MOVE_FAMILY_ID),
    abilities: recordsOf(families, ABILITY_FAMILY_ID),
    items: recordsOf(families, ITEM_FAMILY_ID),
    evolutions: recordsOf(families, EVOLUTION_FAMILY_ID),
  };
  const refs: ReferenceSets = {
    species: new Set(),
    forms: new Set(),
    moves: new Set(),
    abilities: new Set(),
    items: new Set(),
  };
  const issues: ValidationIssue[] = [];
  const pending = new Map<string, SlicePendingRoot>();

  const addPending = (kind: SliceRootKind, id: string): void => {
    pending.set(`${kind}\u0000${id}`, { kind, id });
  };

  const ballIds = new Set<string>();
  for (const [itemId, record] of Object.entries(known.items)) {
    if (isRecord(record['ball'])) {
      refs.items.add(itemId);
      ballIds.add(itemId);
    }
  }

  for (const itemId of sliceDesign.starterKitItemIds) {
    if (known.items[itemId] === undefined) addPending('starter-kit', itemId);
    else refs.items.add(itemId);
  }
  for (const itemId of sliceDesign.rewardItemIds) {
    if (known.items[itemId] === undefined) addPending('reward', itemId);
    else refs.items.add(itemId);
  }

  const starterPoolIds = new Set(Object.keys(recordsOf(families, STARTERS_FAMILY_ID)));
  const configuredStarterIds =
    starterSelection === null
      ? []
      : starterSelection.kind === 'subset'
        ? [...starterSelection.speciesIds]
        : [...starterPoolIds];
  for (const speciesId of configuredStarterIds) {
    if (known.species[speciesId] === undefined) continue;
    refs.species.add(speciesId);
    addDefaultForm(speciesId, known, refs);
  }
  const starterSpeciesIds = sortedIds(
    configuredStarterIds.filter((speciesId) => known.species[speciesId] !== undefined),
  );

  const zoneRecords = recordsOf(families, ZONE_FAMILY_ID);
  const appearanceRecords = recordsOf(families, ZONE_APPEARANCE_FAMILY_ID);
  const wildEntryRecords = recordsOf(families, WILD_ENTRY_FAMILY_ID);
  const wildEntryIds = new Set<string>();
  const wildSpecies = new Set<string>();
  for (const zoneId of sliceDesign.zoneIds) {
    if (zoneRecords[zoneId] === undefined) {
      addPending('zone', zoneId);
      continue;
    }
    for (const appearance of Object.values(appearanceRecords)) {
      if (appearance['zoneId'] !== zoneId) continue;
      if (appearance['placement'] !== 'primary') continue;
      const entryId = appearance['entryId'];
      if (typeof entryId !== 'string') continue;
      const entry = wildEntryRecords[entryId];
      if (entry === undefined) continue;
      wildEntryIds.add(entryId);
      const speciesId = entry['speciesId'];
      if (typeof speciesId === 'string' && known.species[speciesId] !== undefined) {
        refs.species.add(speciesId);
        wildSpecies.add(speciesId);
        const formKey = entry['formKey'];
        if (typeof formKey === 'string' && known.forms[formKey] !== undefined) {
          refs.forms.add(formKey);
        } else {
          addDefaultForm(speciesId, known, refs);
        }
      }
    }
  }

  const genericRoots: ReadonlyArray<{
    kind: SliceRootKind;
    ids: readonly string[];
  }> = [
    { kind: 'gym', ids: sliceDesign.gymIds },
    { kind: 'quest', ids: sliceDesign.questIds },
    { kind: 'field-task', ids: sliceDesign.fieldTaskIds },
    { kind: 'shop', ids: sliceDesign.shopIds },
  ];
  for (const { kind, ids } of genericRoots) {
    for (const id of ids) {
      let resolved = false;
      for (const family of families.values()) {
        const record = family.records[id];
        if (record === undefined) continue;
        resolved = true;
        collectReferences(record, known, refs);
      }
      if (!resolved) addPending(kind, id);
    }
  }

  const reachableForms = new Set(refs.forms);
  const reachableMoves = new Set(refs.moves);
  const reachableAbilities = new Set(refs.abilities);
  const reachableItems = refs.items;
  const reachableBaseSpecies = refs.species;
  const evolutionOutcomeIds = new Set<string>();
  const levelUpMovesByForm = new Map<string, Set<string>>();
  const sliceZoneIds = new Set(sliceDesign.zoneIds);
  const zoneWeatherStates = new Set<string>();
  for (const zoneId of sliceDesign.zoneIds) {
    const zone = zoneRecords[zoneId];
    const cycle = isRecord(zone?.['weatherCycle']) ? zone['weatherCycle'] : undefined;
    if (cycle === undefined) continue;
    for (const state of Object.values(cycle)) {
      if (typeof state === 'string') zoneWeatherStates.add(state);
    }
  }

  let changed = true;
  while (changed) {
    changed = false;
    for (const formKey of [...reachableForms]) {
      if (levelUpMovesByForm.has(formKey)) continue;
      const form = known.forms[formKey];
      const movesForForm = new Set<string>();
      if (form !== undefined) {
        const learnsetId =
          typeof form['learnsetId'] === 'string' ? form['learnsetId'] : formKey;
        const learnset = known.learnsets[learnsetId];
        const entries =
          isRecord(learnset) && Array.isArray(learnset['entries'])
            ? learnset['entries']
            : [];
        for (const entry of entries) {
          if (!isRecord(entry)) continue;
          const moveId = entry['moveId'];
          if (typeof moveId !== 'string' || known.moves[moveId] === undefined) continue;
          const methods = isRecord(entry['methods']) ? entry['methods'] : {};
          if (methods['level-up'] === undefined) continue;
          movesForForm.add(moveId);
          reachableMoves.add(moveId);
        }
        const slots = Array.isArray(form['abilitySlots']) ? form['abilitySlots'] : [];
        for (const slot of slots) {
          if (!isRecord(slot)) continue;
          const abilityId = slot['abilityId'];
          if (
            typeof abilityId === 'string' &&
            known.abilities[abilityId] !== undefined
          ) {
            reachableAbilities.add(abilityId);
          }
        }
      }
      levelUpMovesByForm.set(formKey, movesForForm);
    }

    const reachableSpecies = new Set(reachableBaseSpecies);
    for (const formKey of reachableForms) {
      const speciesId = known.forms[formKey]?.['speciesId'];
      if (typeof speciesId === 'string') reachableSpecies.add(speciesId);
    }

    for (const [outcomeId, outcome] of Object.entries(known.evolutions)) {
      if (evolutionOutcomeIds.has(outcomeId)) continue;
      const sourceFormKey = outcome['sourceFormKey'];
      if (typeof sourceFormKey !== 'string' || !reachableForms.has(sourceFormKey)) {
        continue;
      }
      const formMoves = levelUpMovesByForm.get(sourceFormKey) ?? new Set<string>();
      if (
        !evolutionSatisfiable(outcome, formMoves, {
          reachableSpecies,
          reachableAbilities,
          reachableItems,
          zoneIds: sliceZoneIds,
          weatherStates: zoneWeatherStates,
          moves: known.moves,
        })
      ) {
        continue;
      }
      evolutionOutcomeIds.add(outcomeId);
      const targetFormKey = outcome['targetFormKey'];
      if (
        typeof targetFormKey === 'string' &&
        known.forms[targetFormKey] !== undefined &&
        !reachableForms.has(targetFormKey)
      ) {
        reachableForms.add(targetFormKey);
        changed = true;
      }
    }

    for (const rule of formDesignRules ?? []) {
      if (reachableForms.has(rule.id)) continue;
      let reachable = false;
      if (rule.kind === 'battle' && rule.battleForm !== undefined) {
        if (reachableForms.has(rule.battleForm.baseFormKey)) {
          const trigger = rule.battleForm.trigger;
          if (trigger.kind === 'ability') reachable = reachableAbilities.has(trigger.id);
          else if (trigger.kind === 'move') reachable = reachableMoves.has(trigger.id);
          else reachable = reachableItems.has(trigger.id);
        }
      } else if (rule.acquisition.kind === 'form-change') {
        reachable = rule.acquisition.itemIds.some((itemId) =>
          reachableItems.has(itemId),
        );
      }
      if (reachable && known.forms[rule.id] !== undefined) {
        reachableForms.add(rule.id);
        changed = true;
      }
    }
  }

  const speciesIds = new Set(reachableBaseSpecies);
  for (const formKey of reachableForms) {
    const speciesId = known.forms[formKey]?.['speciesId'];
    if (typeof speciesId === 'string') speciesIds.add(speciesId);
  }

  const moveIds = sortedIds(reachableMoves);
  const abilityIds = sortedIds(reachableAbilities);
  const itemIds = sortedIds(reachableItems);
  const formKeys = sortedIds(reachableForms);
  const ballIdsSorted = sortedIds(ballIds);
  const evolutionOutcomeIdList = sortedIds(evolutionOutcomeIds);

  const handlers: Readonly<Record<HandlerKind, SliceHandlerCoverage>> = {
    move: summarizeHandlerFamily(
      'move',
      moveHandlerEntries(moveIds, known.moves),
      handlerRegistry,
      handlerImplementationRegistry,
    ),
    ability: summarizeHandlerFamily(
      'ability',
      abilityHandlerEntries(abilityIds, known.abilities),
      handlerRegistry,
      handlerImplementationRegistry,
    ),
    item: summarizeHandlerFamily(
      'item',
      itemHandlerEntries(itemIds, known.items, battleUseItemIds),
      handlerRegistry,
      handlerImplementationRegistry,
    ),
  };

  const pendingRoots = sortedPendingRoots(pending);
  const handlerList = HANDLER_KINDS.map((kind) => handlers[kind]);
  const coverageCounts: SliceCoverageCounts = {
    wildEntries: wildEntryIds.size,
    starterSpecies: starterSpeciesIds.length,
    species: speciesIds.size,
    forms: formKeys.length,
    moves: moveIds.length,
    abilities: abilityIds.length,
    items: itemIds.length,
    balls: ballIdsSorted.length,
    evolutionOutcomes: evolutionOutcomeIdList.length,
    moveHandlers: handlers.move.entries.length,
    abilityHandlers: handlers.ability.entries.length,
    itemHandlers: handlers.item.entries.length,
    handlersDeclaredM1: handlerList.reduce(
      (total, family) => total + family.declaredM1.length,
      0,
    ),
    handlersDeclaredM2: handlerList.reduce(
      (total, family) => total + family.declaredM2.length,
      0,
    ),
    handlersUndeclared: handlerList.reduce(
      (total, family) => total + family.undeclared.length,
      0,
    ),
    handlersImplemented: handlerList.reduce(
      (total, family) => total + family.implemented.length,
      0,
    ),
    handlersUnimplemented: handlerList.reduce(
      (total, family) => total + family.unimplemented.length,
      0,
    ),
    nonSliceDeclaredM1: handlerList.reduce(
      (total, family) => total + family.nonSliceDeclaredM1.length,
      0,
    ),
    pendingRoots: pendingRoots.length,
  };

  const coverage: SliceCoverage = {
    schemaVersion: SLICE_COVERAGE_SCHEMA_VERSION,
    zoneIds: sortedIds(sliceDesign.zoneIds),
    wildEntryIds: sortedIds(wildEntryIds),
    starterSpeciesIds,
    speciesIds: sortedIds(speciesIds),
    formKeys,
    moveIds,
    abilityIds,
    itemIds,
    ballIds: ballIdsSorted,
    evolutionOutcomeIds: evolutionOutcomeIdList,
    pendingRoots,
    handlers,
    counts: coverageCounts,
  };

  if (starterSelection !== null) {
    const expectedStarterIds = sortedIds(
      [...wildSpecies].filter((speciesId) => starterPoolIds.has(speciesId)),
    );
    const actualStarterIds =
      starterSelection.kind === 'subset'
        ? sortedIds(starterSelection.speciesIds)
        : null;
    if (
      actualStarterIds === null ||
      actualStarterIds.length !== expectedStarterIds.length ||
      actualStarterIds.some((speciesId, index) => speciesId !== expectedStarterIds[index])
    ) {
      issues.push(
        validationIssue(
          'SLICE-STARTER-SELECTION',
          starterSelectionLocation,
          'The slice starter selection must be the set of starter-eligible primary wild species of the slice zones.',
          expectedStarterIds,
          starterSelection,
        ),
      );
    }
  }

  if (handlerGate) {
    for (const kind of HANDLER_KINDS) {
      const family = handlers[kind];
      for (const handlerId of family.declaredM2) {
        issues.push(
          validationIssue(
            'SLICE-HANDLER-MILESTONE',
            `slice.handler.${kind}.${handlerId}`,
            `Slice-reachable ${kind} handler "${handlerId}" is declared M2; stage it as M1.`,
            'M1',
            'M2',
          ),
        );
      }
      for (const handlerId of family.undeclared) {
        issues.push(
          validationIssue(
            'SLICE-HANDLER-UNDECLARED',
            `slice.handler.${kind}.${handlerId}`,
            `Slice-reachable ${kind} handler "${handlerId}" has no handler declaration.`,
            'a declared handler id',
            undefined,
          ),
        );
      }
      for (const handlerId of family.unimplemented) {
        issues.push(
          validationIssue(
            'SLICE-HANDLER-UNIMPLEMENTED',
            `slice.handler.${kind}.${handlerId}`,
            `Slice-reachable ${kind} handler "${handlerId}" has no implementation.`,
            'a registered handler implementation',
            undefined,
          ),
        );
      }
      for (const handlerId of family.nonSliceDeclaredM1) {
        issues.push(
          validationIssue(
            'SLICE-HANDLER-NONSLICE-M1',
            `slice.handler.${kind}.${handlerId}`,
            `Handler "${handlerId}" is declared M1 but is not slice-reachable.`,
            'M2 for a non-slice handler',
            'M1',
          ),
        );
      }
    }
  }
  if (gate) {
    for (const root of pendingRoots) {
      issues.push(
        validationIssue(
          'SLICE-ROOT-PENDING',
          `slice.root.${root.kind}.${root.id}`,
          `Slice ${root.kind} root "${root.id}" has no authored content record yet.`,
          `an authored ${root.kind} record`,
          undefined,
        ),
      );
    }
  }

  return { coverage, issues };
}
