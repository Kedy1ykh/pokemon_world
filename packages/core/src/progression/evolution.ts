import type { BattleOutcome } from '../battle/types';
import type {
  EvolutionCondition,
  EvolutionOutcome,
} from '../content/records/evolutions';
import {
  PARTY_LIMIT,
} from '../save/sections/party';
import type { PokemonInstance } from '../save/records';
import type { SaveSnapshot } from '../save/snapshot';
import { instanceDisplayName } from './moves';
import { applyMaxHpChange, calculateInstanceStats } from './stats';
import type {
  EvolutionContext,
  EvolutionDisabledReason,
  EvolutionInstanceResult,
  EvolutionOffer,
  EvolutionOption,
  GameContent,
  ProgressionContent,
} from './types';

const AUTOMATIC_METHODS = new Set([
  'level-up',
  'friendship',
  'level-up-move',
  'choice',
  'special',
]);

export interface EvolutionOfferInput {
  readonly snapshot: SaveSnapshot;
  readonly outcome: BattleOutcome;
  readonly content: GameContent;
  readonly context?: EvolutionContext;
}

export interface EvolutionCheckInput {
  readonly snapshot: SaveSnapshot;
  readonly content: GameContent;
  readonly context?: EvolutionContext;
}

export interface EvolutionItemOfferInput extends EvolutionCheckInput {
  readonly itemId: string;
  readonly instanceId: string;
}

function allInstances(snapshot: SaveSnapshot): readonly PokemonInstance[] {
  return [
    ...snapshot.party.instances,
    ...snapshot.boxes.boxes.flatMap((box) => box.instances),
  ];
}

function bagCount(snapshot: SaveSnapshot, itemId: string): number {
  return [...snapshot.bag.items, ...snapshot.bag.keyItems, ...snapshot.bag.tms]
    .filter((stack) => stack.itemId === itemId)
    .reduce((sum, stack) => sum + stack.quantity, 0);
}

function everstoneSuppresses(
  instance: PokemonInstance,
  snapshot: SaveSnapshot,
): boolean {
  return (
    instance.heldItemId === 'everstone' || bagCount(snapshot, 'everstone') > 0
  );
}

function timePhaseSatisfies(
  phases: readonly SaveSnapshot['time']['phase'][],
  phase: SaveSnapshot['time']['phase'],
): boolean {
  if (phases.includes(phase)) return true;
  const expanded = new Set<string>(phases);
  if (phases.includes('day')) {
    expanded.add('dawn');
    expanded.add('day');
  }
  if (phases.includes('night')) {
    expanded.add('dusk');
    expanded.add('night');
  }
  return expanded.has(phase);
}

function compareStat(
  left: number,
  right: number,
  relation: 'greater' | 'less' | 'equal',
): boolean {
  if (relation === 'greater') return left > right;
  if (relation === 'less') return left < right;
  return left === right;
}

function conditionMet(
  condition: EvolutionCondition,
  instance: PokemonInstance,
  snapshot: SaveSnapshot,
  content: GameContent,
  context: EvolutionContext,
  resolvedZone: string | null,
  resolvedTime: SaveSnapshot['time']['phase'],
): boolean {
  const party = snapshot.party.instances;
  const progression = content.progression;
  switch (condition.kind) {
    case 'level':
      return instance.level >= condition.level;
    case 'friendship':
      return instance.friendship >= condition.minimum;
    case 'known-move':
      return instance.moves.some((slot) => slot.moveId === condition.moveId);
    case 'known-move-type':
      return instance.moves.some(
        (slot) => progression.moves[slot.moveId]?.type === condition.typeId,
      );
    case 'time':
      return timePhaseSatisfies(condition.phases, resolvedTime);
    case 'zone':
      return resolvedZone === condition.zoneId;
    case 'weather':
      return (
        context.weatherState !== undefined &&
        condition.states.includes(context.weatherState)
      );
    case 'gender':
      return instance.gender === condition.gender;
    case 'stat-compare': {
      const stats = calculateInstanceStats(instance, progression).stats;
      return compareStat(
        stats[condition.left],
        stats[condition.right],
        condition.relation,
      );
    }
    case 'party': {
      const requirement = condition.requirement;
      switch (requirement.kind) {
        case 'species':
          return party.some(
            (member) => member.speciesId === requirement.speciesId,
          );
        case 'type':
          return party.some((member) =>
            (progression.forms[member.formKey]?.types ?? []).includes(
              requirement.typeId,
            ),
          );
        case 'leader':
          return party[0]?.speciesId === requirement.speciesId;
        case 'free-slot':
          return party.length < PARTY_LIMIT;
      }
    }
    case 'nature':
      return condition.natures.includes(instance.nature);
    case 'recoil-damage':
      return (
        instance.evolutionCounters.recoilDamage >= condition.minimum
      );
    case 'coins':
      return (
        bagCount(snapshot, condition.itemId) >= condition.minimum
      );
    case 'steps':
      return (
        condition.inParty === true &&
        party.some((member) => member.id === instance.id) &&
        instance.evolutionCounters.partySteps >= condition.minimum
      );
    case 'damage-taken': {
      const battle = context.battle?.damageTaken;
      return (
        battle !== undefined &&
        battle.zoneId === condition.zoneId &&
        battle.site === condition.site &&
        battle.amount >= condition.minimum
      );
    }
    case 'critical-hits':
      return (
        condition.inOneBattle === true &&
        (context.battle?.criticalHitsInOneBattle ?? 0) >= condition.count
      );
    case 'defeated-species':
      return (
        (context.battle?.defeatedSpeciesCounts?.[condition.speciesId] ?? 0) >=
        condition.count
      );
    case 'ability':
      return condition.present
        ? instance.abilityId === condition.abilityId
        : instance.abilityId !== condition.abilityId;
  }
}

function outcomeConditionsMet(
  outcome: GameContent['progression']['evolutionOutcomes'][number],
  instance: PokemonInstance,
  snapshot: SaveSnapshot,
  content: GameContent,
  context: EvolutionContext,
  resolvedZone: string | null,
  resolvedTime: SaveSnapshot['time']['phase'],
): boolean {
  return outcome.conditions.every((condition) =>
    conditionMet(
      condition,
      instance,
      snapshot,
      content,
      context,
      resolvedZone,
      resolvedTime,
    ),
  );
}

export interface EvolutionConditionCheckInput {
  readonly outcome: EvolutionOutcome;
  readonly instance: PokemonInstance;
  readonly snapshot: SaveSnapshot;
  readonly content: GameContent;
  readonly context?: EvolutionContext;
}

/** Whether every typed condition of one outcome holds for its instance. */
export function evolutionConditionsMet(
  input: EvolutionConditionCheckInput,
): boolean {
  const context = input.context ?? {};
  const resolvedZone =
    context.zoneId ?? input.snapshot.location?.zoneId ?? null;
  const resolvedTime = context.timePhase ?? input.snapshot.time.phase;
  return outcomeConditionsMet(
    input.outcome,
    input.instance,
    input.snapshot,
    input.content,
    context,
    resolvedZone,
    resolvedTime,
  );
}

function disabledReason(
  targetFormKey: string,
  targetSpeciesId: string,
  instance: PokemonInstance,
  snapshot: SaveSnapshot,
  content: GameContent,
  instances: readonly PokemonInstance[],
): EvolutionDisabledReason | null {
  if (content.progression.forms[targetFormKey] === undefined) {
    return 'unique-slot-missing';
  }
  if (content.save.uniqueSpeciesIds.includes(targetSpeciesId)) {
    if (targetSpeciesId !== instance.speciesId) {
      const slot = snapshot.uniqueSlots.find(
        (entry) => entry.speciesId === targetSpeciesId,
      );
      if (slot === undefined) return 'unique-slot-missing';
      if (slot.state === 'acquired') return 'unique-slot-filled';
    } else {
      const slot = snapshot.uniqueSlots.find(
        (entry) => entry.speciesId === targetSpeciesId,
      );
      if (
        slot === undefined ||
        slot.state !== 'acquired' ||
        slot.ownerInstanceId !== instance.id
      ) {
        return 'unique-slot-missing';
      }
    }
  }
  for (const alternative of content.save.perSaveAlternatives) {
    const otherForm =
      targetFormKey === alternative.alternativeFormKey
        ? alternative.baseFormKey
        : targetFormKey === alternative.baseFormKey
          ? alternative.alternativeFormKey
          : null;
    if (otherForm === null) continue;
    if (
      instances.some(
        (owned) => owned.id !== instance.id && owned.formKey === otherForm,
      )
    ) {
      return 'form-alternative-taken';
    }
  }
  return null;
}

function applyTrothPrecedence(
  eligible: readonly EvolutionOutcome[],
  content: GameContent,
): EvolutionOutcome[] {
  // Troth-zone regional precedence: while an eligible regional outcome holds
  // for a target species, its default form is not offered.
  const regionalSpecies = new Set(
    eligible.flatMap((entry) => {
      const form = content.progression.forms[entry.targetFormKey];
      return form !== undefined && form.kind === 'regional'
        ? [form.speciesId]
        : [];
    }),
  );
  return eligible.filter((entry) => {
    const form = content.progression.forms[entry.targetFormKey]!;
    if (!regionalSpecies.has(form.speciesId)) return true;
    const species = content.progression.species[form.speciesId];
    return form.key !== species?.defaultFormKey;
  });
}

function buildOffer(
  instance: PokemonInstance,
  eligible: readonly EvolutionOutcome[],
  snapshot: SaveSnapshot,
  content: GameContent,
  instances: readonly PokemonInstance[],
): EvolutionOffer | null {
  if (eligible.length === 0) return null;
  const precedence = applyTrothPrecedence(eligible, content);
  if (precedence.length === 0) return null;
  const options: EvolutionOption[] = precedence
    .map((entry) => {
      const targetForm = content.progression.forms[entry.targetFormKey]!;
      const reason = disabledReason(
        targetForm.key,
        targetForm.speciesId,
        instance,
        snapshot,
        content,
        instances,
      );
      return {
        outcomeId: entry.id,
        targetFormKey: targetForm.key,
        targetSpeciesId: targetForm.speciesId,
        targetName: targetForm.label,
        disabled: reason !== null,
        disabledReason: reason,
      } satisfies EvolutionOption;
    })
    .sort(
      (left, right) =>
        left.targetFormKey.localeCompare(right.targetFormKey) ||
        left.outcomeId.localeCompare(right.outcomeId),
    );
  if (!options.some((option) => !option.disabled)) return null;
  return {
    instanceId: instance.id,
    sourceFormKey: instance.formKey,
    instanceName: instanceDisplayName(instance, content.progression),
    options,
    available: true,
  };
}

interface EligibleFilter {
  readonly include: (
    entry: GameContent['progression']['evolutionOutcomes'][number],
  ) => boolean;
  readonly leveled?: ReadonlySet<string>;
  readonly level?: number;
}

function offersForParty(
  snapshot: SaveSnapshot,
  content: GameContent,
  context: EvolutionContext,
  filter: EligibleFilter,
): EvolutionOffer[] {
  const resolvedZone = context.zoneId ?? snapshot.location?.zoneId ?? null;
  const resolvedTime = context.timePhase ?? snapshot.time.phase;
  const instances = allInstances(snapshot);
  const offers: EvolutionOffer[] = [];
  for (const instance of snapshot.party.instances) {
    if (filter.level !== undefined && instance.level !== filter.level) continue;
    if (everstoneSuppresses(instance, snapshot)) continue;
    const eligible = content.progression.evolutionOutcomes.filter((entry) => {
      if (entry.sourceFormKey !== instance.formKey) return false;
      if (!filter.include(entry)) return false;
      if (entry.method === 'level-up-move') {
        if (filter.leveled !== undefined && !filter.leveled.has(instance.id)) {
          return false;
        }
      }
      if (content.progression.forms[entry.targetFormKey] === undefined) {
        return false;
      }
      return outcomeConditionsMet(
        entry,
        instance,
        snapshot,
        content,
        context,
        resolvedZone,
        resolvedTime,
      );
    });
    const offer = buildOffer(
      instance,
      eligible,
      snapshot,
      content,
      instances,
    );
    if (offer !== null) offers.push(offer);
  }
  return offers;
}

function isAutomaticOutcome(
  entry: GameContent['progression']['evolutionOutcomes'][number],
): boolean {
  return entry.itemUse === undefined && AUTOMATIC_METHODS.has(entry.method);
}

/**
 * Evolution offers for one settled battle, computed from the final
 * post-battle snapshot. At most one offer per party member; options are the
 * eligible outcomes for that member's current form, so an evolution never
 * chains into a second evolution in the same check. Fleeing yields no offers;
 * a defeat is deferred until the caller confirms the whiteout restore has
 * finished (`context.afterWhiteout`). Filled unique targets are disabled and
 * an all-disabled check stays silent.
 */
export function computePostBattleEvolutionOffers(
  input: EvolutionOfferInput,
): EvolutionOffer[] {
  const { snapshot, outcome, content } = input;
  const context = input.context ?? {};
  if (outcome.kind === 'fled') return [];
  if (outcome.kind === 'defeat' && context.afterWhiteout !== true) return [];
  return offersForParty(snapshot, content, context, {
    include: isAutomaticOutcome,
    leveled: new Set(context.leveledInstanceIds ?? []),
  });
}

/**
 * The Party/summary Evolve action for a level-100 Pokémon. It uses the same
 * accepted automatic methods and conditions as a level-up check, but the cap
 * means no level can be gained, so `level-up-move` no longer needs one.
 */
export function computeSummaryEvolutionOffers(
  input: EvolutionCheckInput,
): EvolutionOffer[] {
  return offersForParty(
    input.snapshot,
    input.content,
    input.context ?? {},
    {
      include: isAutomaticOutcome,
      level: 100,
    },
  );
}

/**
 * Evolution offers for a use-item evolution on one party Pokémon. The item is
 * consumed by the acquisition that commits the chosen outcome, never by the
 * offer check itself, so a cancelled prompt changes nothing.
 */
export function computeItemEvolutionOffers(
  input: EvolutionItemOfferInput,
): EvolutionOffer[] {
  const { snapshot, itemId, instanceId, content } = input;
  const context = input.context ?? {};
  if (bagCount(snapshot, itemId) < 1) return [];
  const instance = snapshot.party.instances.find(
    (member) => member.id === instanceId,
  );
  if (instance === undefined) return [];
  if (everstoneSuppresses(instance, snapshot)) return [];
  const resolvedZone = context.zoneId ?? snapshot.location?.zoneId ?? null;
  const resolvedTime = context.timePhase ?? snapshot.time.phase;
  const instances = allInstances(snapshot);
  const eligible = content.progression.evolutionOutcomes.filter((entry) => {
    if (entry.sourceFormKey !== instance.formKey) return false;
    if (entry.method !== 'use-item') return false;
    if (entry.itemUse?.itemId !== itemId) return false;
    if (content.progression.forms[entry.targetFormKey] === undefined) {
      return false;
    }
    return outcomeConditionsMet(
      entry,
      instance,
      snapshot,
      content,
      context,
      resolvedZone,
      resolvedTime,
    );
  });
  const offer = buildOffer(
    instance,
    eligible,
    snapshot,
    content,
    instances,
  );
  return offer === null ? [] : [offer];
}

export function selectFormAbility(
  instance: PokemonInstance,
  source: ProgressionContent['forms'][string],
  target: ProgressionContent['forms'][string],
): string {
  const sourceSlot = source.abilitySlots.find(
    (slot) => slot.abilityId === instance.abilityId,
  );
  const fallback = target.abilitySlots.find((slot) => !slot.hidden) ??
    target.abilitySlots[0];
  if (fallback === undefined) {
    throw new Error(`Target form "${target.key}" has no ability slots.`);
  }
  if (sourceSlot === undefined) return fallback.abilityId;
  const sameSlot = target.abilitySlots.find(
    (slot) =>
      slot.slot === sourceSlot.slot && slot.hidden === sourceSlot.hidden,
  );
  if (sameSlot !== undefined) return sameSlot.abilityId;
  const sameVisibility = target.abilitySlots.find(
    (slot) => slot.hidden === sourceSlot.hidden,
  );
  if (sameVisibility !== undefined) return sameVisibility.abilityId;
  return fallback.abilityId;
}

/**
 * Apply one evolution to the same owned instance. Identity, nickname,
 * nature, gender, friendship, held item, level/XP, moves and PP, current
 * HP/status, and evolution counters carry over; species, form, ability,
 * stats, and max HP are recomputed. The new form does not offer moves.
 */
export function evolveInstance(
  instance: PokemonInstance,
  outcome: GameContent['progression']['evolutionOutcomes'][number],
  content: ProgressionContent,
): EvolutionInstanceResult {
  const targetForm = content.forms[outcome.targetFormKey];
  if (targetForm === undefined) {
    throw new Error(`Unknown evolution target form "${outcome.targetFormKey}".`);
  }
  if (targetForm.kind === 'battle') {
    throw new Error('A battle form cannot be a persisted evolution target.');
  }
  if (instance.formKey !== outcome.sourceFormKey) {
    throw new Error(
      `Instance "${instance.id}" is form "${instance.formKey}", not "${outcome.sourceFormKey}".`,
    );
  }
  const sourceForm = content.forms[instance.formKey];
  if (sourceForm === undefined) {
    throw new Error(`Unknown form "${instance.formKey}".`);
  }
  const oldMaxHp = calculateInstanceStats(instance, content).maxHp;
  const evolved: PokemonInstance = {
    ...instance,
    speciesId: targetForm.speciesId,
    formKey: targetForm.key,
    abilityId: selectFormAbility(instance, sourceForm, targetForm),
    moves: instance.moves.map((move) => ({ ...move })),
    evolutionCounters: { ...instance.evolutionCounters },
  };
  const newMaxHp = calculateInstanceStats(evolved, content).maxHp;
  evolved.currentHp = applyMaxHpChange(
    instance.currentHp,
    oldMaxHp,
    newMaxHp,
  );
  return {
    instance: evolved,
    previousSpeciesId: instance.speciesId,
    previousFormKey: instance.formKey,
    targetSpeciesId: targetForm.speciesId,
    targetFormKey: targetForm.key,
  };
}
