import type { BattleOutcome } from '../battle/types';
import type { EvolutionCondition } from '../content/records/evolutions';
import {
  PARTY_LIMIT,
} from '../save/sections/party';
import type { PokemonInstance } from '../save/records';
import type { SaveSnapshotV1 } from '../save/snapshot';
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
  readonly snapshot: SaveSnapshotV1;
  readonly outcome: BattleOutcome;
  readonly content: GameContent;
  readonly context?: EvolutionContext;
}

function allInstances(snapshot: SaveSnapshotV1): readonly PokemonInstance[] {
  return [
    ...snapshot.party.instances,
    ...snapshot.boxes.boxes.flatMap((box) => box.instances),
  ];
}

function bagCount(snapshot: SaveSnapshotV1, itemId: string): number {
  return [...snapshot.bag.items, ...snapshot.bag.keyItems, ...snapshot.bag.tms]
    .filter((stack) => stack.itemId === itemId)
    .reduce((sum, stack) => sum + stack.quantity, 0);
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
  snapshot: SaveSnapshotV1,
  content: GameContent,
  context: EvolutionContext,
  resolvedZone: string | null,
  resolvedTime: SaveSnapshotV1['time']['phase'],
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
      return condition.phases.includes(resolvedTime);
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
  snapshot: SaveSnapshotV1,
  content: GameContent,
  context: EvolutionContext,
  resolvedZone: string | null,
  resolvedTime: SaveSnapshotV1['time']['phase'],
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

function disabledReason(
  targetFormKey: string,
  targetSpeciesId: string,
  instance: PokemonInstance,
  snapshot: SaveSnapshotV1,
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

  const resolvedZone = context.zoneId ?? snapshot.location?.zoneId ?? null;
  const resolvedTime = context.timePhase ?? snapshot.time.phase;
  const instances = allInstances(snapshot);
  const leveled = new Set(context.leveledInstanceIds ?? []);
  const offers: EvolutionOffer[] = [];

  for (const instance of snapshot.party.instances) {
    let eligible = content.progression.evolutionOutcomes.filter((entry) => {
      if (entry.sourceFormKey !== instance.formKey) return false;
      if (entry.itemUse !== undefined) return false;
      if (!AUTOMATIC_METHODS.has(entry.method)) return false;
      if (entry.method === 'level-up-move' && !leveled.has(instance.id)) {
        return false;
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
    if (eligible.length === 0) continue;

    // Troth-zone regional precedence: while an eligible regional outcome
    // holds for a target species, its default form is not offered.
    const regionalSpecies = new Set(
      eligible
        .flatMap((entry) => {
          const form = content.progression.forms[entry.targetFormKey];
          return form !== undefined && form.kind === 'regional'
            ? [form.speciesId]
            : [];
        }),
    );
    eligible = eligible.filter((entry) => {
      const form = content.progression.forms[entry.targetFormKey]!;
      if (!regionalSpecies.has(form.speciesId)) return true;
      const species = content.progression.species[form.speciesId];
      return form.key !== species?.defaultFormKey;
    });
    if (eligible.length === 0) continue;

    const options: EvolutionOption[] = eligible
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
    if (!options.some((option) => !option.disabled)) continue;
    offers.push({
      instanceId: instance.id,
      sourceFormKey: instance.formKey,
      instanceName: instanceDisplayName(instance, content.progression),
      options,
      available: true,
    });
  }
  return offers;
}

function selectEvolvedAbility(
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
    abilityId: selectEvolvedAbility(instance, sourceForm, targetForm),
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
