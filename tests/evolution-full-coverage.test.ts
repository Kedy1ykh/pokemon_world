import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  acquire,
  calculateInstanceStats,
  computeItemEvolutionOffers,
  computePostBattleEvolutionOffers,
  experienceForLevel,
  replaceSaveBody,
  validateSaveSnapshot,
  type BattleOutcome,
  type BagState,
  type EvolutionContext,
  type EvolutionOutcome,
  type GameContent,
  type PokemonInstance,
  type SaveSnapshot,
} from '@pokeworld/core';
import { loadGameplayContent } from '@pokeworld/application';
import { buildSaveFixture } from './support/save-fixture';
import {
  cleanupTempDirs,
  loadProductionSaveContent,
} from './support/save-content';

let content: GameContent;
let base: SaveSnapshot;
let outcomes: readonly EvolutionOutcome[];

beforeAll(async () => {
  const production = await loadProductionSaveContent();
  content = await loadGameplayContent(production.session);
  base = buildSaveFixture(production);
  outcomes = content.progression.evolutionOutcomes;
});

afterAll(cleanupTempDirs);

function settled(participants: readonly string[]): BattleOutcome {
  return {
    kind: 'victory',
    winner: 'player',
    uniqueRetreat: false,
    turns: 1,
    trainerName: null,
    prizeMoney: 0,
    highestOpponentLevel: 5,
    defeatedOpponents: [],
    playerParticipants: participants,
    capture: null,
  };
}

function isAddOnOutcome(outcome: EvolutionOutcome): boolean {
  return outcome.method !== 'use-item' && outcome.itemUse !== undefined;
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

function firstAbilityFor(formKey: string): string {
  const form = content.progression.forms[formKey];
  const slot =
    form?.abilitySlots.find((entry) => !entry.hidden) ??
    form?.abilitySlots[0];
  if (slot === undefined) throw new Error(`No ability for form "${formKey}".`);
  return slot.abilityId;
}

function simpleInstance(
  id: string,
  formKey: string,
  overrides: Partial<PokemonInstance> = {},
): PokemonInstance {
  const form = content.progression.forms[formKey];
  if (form === undefined) {
    throw new Error(`Missing form "${formKey}".`);
  }
  const species = content.progression.species[form.speciesId];
  if (species === undefined) {
    throw new Error(`Missing form or species for "${formKey}".`);
  }
  const baseInstance: PokemonInstance = {
    id,
    nickname: null,
    speciesId: form.speciesId,
    formKey,
    level: 100,
    experience: experienceForLevel(species.growthRate, 100),
    abilityId: firstAbilityFor(formKey),
    nature: 'hardy',
    gender: 'male',
    friendship: 70,
    currentHp: 1,
    status: 'none',
    moves: [],
    heldItemId: null,
    evolutionCounters: { recoilDamage: 0, partySteps: 0 },
    ...overrides,
  };
  return {
    ...baseInstance,
    currentHp: calculateInstanceStats(baseInstance, content.progression).maxHp,
  };
}

function moveForType(typeId: string): string {
  const moveId = [...content.save.moveIds]
    .sort()
    .find((id) => content.progression.moves[id]?.type === typeId);
  if (moveId === undefined) throw new Error(`No move of type "${typeId}".`);
  return moveId;
}

function sourceInstance(outcome: EvolutionOutcome): PokemonInstance {
  const form = content.progression.forms[outcome.sourceFormKey];
  if (form === undefined) {
    throw new Error(`Unknown source form "${outcome.sourceFormKey}".`);
  }
  const species = content.progression.species[form.speciesId];
  if (species === undefined) {
    throw new Error(`Unknown source form "${outcome.sourceFormKey}".`);
  }
  const requiredMoves = new Set<string>();
  let friendship = 70;
  let gender: PokemonInstance['gender'] = 'male';
  let nature = 'hardy';
  let recoilDamage = 0;
  let partySteps = 0;
  let abilityId = firstAbilityFor(outcome.sourceFormKey);

  for (const condition of outcome.conditions) {
    switch (condition.kind) {
      case 'known-move':
        requiredMoves.add(condition.moveId);
        break;
      case 'known-move-type':
        requiredMoves.add(moveForType(condition.typeId));
        break;
      case 'friendship':
        friendship = Math.max(friendship, condition.minimum);
        break;
      case 'gender':
        gender = condition.gender;
        break;
      case 'nature':
        nature = condition.natures[0]!;
        break;
      case 'recoil-damage':
        recoilDamage = Math.max(recoilDamage, condition.minimum);
        break;
      case 'steps':
        partySteps = Math.max(partySteps, condition.minimum);
        break;
      case 'ability': {
        if (condition.present) {
          abilityId = condition.abilityId;
        } else {
          const other =
            form.abilitySlots.find(
              (slot) => slot.abilityId !== condition.abilityId,
            )?.abilityId ?? abilityId;
          abilityId = other;
        }
        break;
      }
      default:
        break;
    }
  }

  const moves = [...requiredMoves]
    .sort()
    .map((moveId) => ({
      moveId,
      currentPp: content.progression.moves[moveId]?.pp ?? 1,
    }));
  let instance: PokemonInstance = {
    id: 'evolving',
    nickname: null,
    speciesId: form.speciesId,
    formKey: form.key,
    level: 100,
    experience: experienceForLevel(species.growthRate, 100),
    abilityId,
    nature,
    gender,
    friendship,
    currentHp: 1,
    status: 'none',
    moves,
    heldItemId: null,
    evolutionCounters: { recoilDamage, partySteps },
  };
  const statConditions = outcome.conditions.filter(
    (condition) => condition.kind === 'stat-compare',
  );
  if (statConditions.length > 0) {
    const selected = [...Object.keys(content.progression.natures)]
      .sort()
      .find((candidate) => {
        const stats = calculateInstanceStats(
          { ...instance, nature: candidate },
          content.progression,
        ).stats;
        return statConditions.every((condition) =>
          compareStat(
            stats[condition.left],
            stats[condition.right],
            condition.relation,
          ),
        );
      });
    if (selected === undefined) {
      throw new Error(`No nature satisfies "${outcome.id}".`);
    }
    instance = { ...instance, nature: selected };
  }
  return {
    ...instance,
    currentHp: calculateInstanceStats(instance, content.progression).maxHp,
  };
}

function extraPartyMembers(outcome: EvolutionOutcome): PokemonInstance[] {
  const extras: PokemonInstance[] = [];
  for (const condition of outcome.conditions) {
    if (condition.kind !== 'party') continue;
    if (condition.requirement.kind === 'species') {
      const target = content.progression.species[condition.requirement.speciesId];
      if (target === undefined) continue;
      extras.push(
        simpleInstance(
          `extra-species-${extras.length + 1}`,
          target.defaultFormKey,
        ),
      );
    } else if (condition.requirement.kind === 'type') {
      const typeId = condition.requirement.typeId;
      const form = Object.values(content.progression.forms)
        .filter(
          (candidate) =>
            candidate.kind === 'default' &&
            candidate.types.includes(typeId) &&
            !content.save.uniqueSpeciesIds.includes(candidate.speciesId) &&
            content.progression.species[candidate.speciesId]?.defaultFormKey ===
              candidate.key,
        )
        .sort((left, right) => left.key.localeCompare(right.key))[0];
      if (form !== undefined) {
        extras.push(
          simpleInstance(`extra-type-${extras.length + 1}`, form.key),
        );
      }
    }
  }
  return extras;
}

function bagFor(outcome: EvolutionOutcome): BagState {
  const quantities = new Map<string, number>();
  const add = (itemId: string, quantity: number): void => {
    quantities.set(itemId, Math.max(quantities.get(itemId) ?? 0, quantity));
  };
  for (const condition of outcome.conditions) {
    if (condition.kind === 'coins') add(condition.itemId, condition.minimum);
  }
  if (outcome.itemUse !== undefined) add(outcome.itemUse.itemId, 1);
  return {
    items: [...quantities.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([itemId, quantity]) => ({ itemId, quantity })),
    keyItems: [],
    tms: [],
  };
}

function contextFor(
  outcome: EvolutionOutcome,
  instanceId: string,
): EvolutionContext {
  const context: {
    timePhase?: EvolutionContext['timePhase'];
    zoneId?: string;
    weatherState?: string;
    battle?: NonNullable<EvolutionContext['battle']>;
  } = {};
  const time = outcome.conditions.find((condition) => condition.kind === 'time');
  if (time !== undefined && time.kind === 'time') {
    context.timePhase =
      (['day', 'dawn', 'dusk', 'night'] as const).find((phase) =>
        time.phases.includes(phase),
      ) ?? time.phases[0]!;
  }
  const zone = outcome.conditions.find((condition) => condition.kind === 'zone');
  if (zone !== undefined && zone.kind === 'zone') context.zoneId = zone.zoneId;
  const weather = outcome.conditions.find(
    (condition) => condition.kind === 'weather',
  );
  if (weather !== undefined && weather.kind === 'weather') {
    context.weatherState = weather.states[0]!;
  }
  const damage = outcome.conditions.find(
    (condition) => condition.kind === 'damage-taken',
  );
  const critical = outcome.conditions.find(
    (condition) => condition.kind === 'critical-hits',
  );
  const defeated = outcome.conditions.find(
    (condition) => condition.kind === 'defeated-species',
  );
  if (damage !== undefined || critical !== undefined || defeated !== undefined) {
    const battle: {
      damageTakenByInstance?: Record<
        string,
        { zoneId: string; site: string; amount: number }
      >;
      criticalHitsByInstance?: Record<string, number>;
      defeatedSpeciesCounts?: Record<string, number>;
    } = {};
    if (damage !== undefined && damage.kind === 'damage-taken') {
      battle.damageTakenByInstance = {
        [instanceId]: {
          zoneId: damage.zoneId,
          site: damage.site,
          amount: damage.minimum,
        },
      };
    }
    if (critical !== undefined && critical.kind === 'critical-hits') {
      battle.criticalHitsByInstance = { [instanceId]: critical.count };
    }
    if (defeated !== undefined && defeated.kind === 'defeated-species') {
      battle.defeatedSpeciesCounts = { [defeated.speciesId]: defeated.count };
    }
    context.battle = battle;
  }
  return context;
}

function snapshotFor(
  party: readonly PokemonInstance[],
  bag: BagState,
): SaveSnapshot {
  const withParty = replaceSaveBody(base, {
    party: { instances: [...party] },
    boxes: { boxes: [] },
    bag,
  });
  const uniqueOwners = new Map(
    party
      .filter((instance) =>
        content.save.uniqueSpeciesIds.includes(instance.speciesId),
      )
      .map((instance) => [instance.speciesId, instance.id] as const),
  );
  const uniqueSlots = withParty.uniqueSlots.map((slot) => {
    const owner = uniqueOwners.get(slot.speciesId);
    if (owner !== undefined) {
      return {
        speciesId: slot.speciesId,
        state: 'acquired' as const,
        ownerInstanceId: owner,
      };
    }
    return { speciesId: slot.speciesId, state: 'unacquired' as const };
  });
  const caught = new Set(party.map((instance) => instance.speciesId));
  const dexRecords = withParty.dexRecords.map((record) =>
    caught.has(record.speciesId)
      ? { ...record, seen: true, caught: true }
      : record,
  );
  return replaceSaveBody(withParty, { uniqueSlots, dexRecords });
}

function fixtureFor(outcome: EvolutionOutcome): {
  readonly snapshot: SaveSnapshot;
  readonly instanceId: string;
  readonly context: EvolutionContext;
} {
  const source = sourceInstance(outcome);
  const party = [source, ...extraPartyMembers(outcome)];
  return {
    snapshot: snapshotFor(party, bagFor(outcome)),
    instanceId: source.id,
    context: contextFor(outcome, source.id),
  };
}

describe('all 522 evolution outcomes', () => {
  it('offers every automatic outcome and every use-item outcome under its accepted conditions', () => {
    expect(outcomes).toHaveLength(522);
    let automatic = 0;
    let useItem = 0;
    let addOn = 0;
    for (const outcome of outcomes) {
      const fixture = fixtureFor(outcome);
      if (isAddOnOutcome(outcome)) {
        addOn += 1;
        continue;
      }
      if (outcome.method === 'use-item') {
        useItem += 1;
        const itemId = outcome.itemUse?.itemId;
        expect(itemId, outcome.id).toBeDefined();
        const offers = computeItemEvolutionOffers({
          snapshot: fixture.snapshot,
          itemId: itemId!,
          instanceId: fixture.instanceId,
          content,
          context: fixture.context,
        });
        const optionIds = offers.flatMap((offer) =>
          offer.options.map((option) => option.outcomeId),
        );
        expect(optionIds, outcome.id).toContain(outcome.id);
        continue;
      }
      automatic += 1;
      const offers = computePostBattleEvolutionOffers({
        snapshot: fixture.snapshot,
        outcome: settled([fixture.instanceId]),
        content,
        context: {
          ...fixture.context,
          leveledInstanceIds: [fixture.instanceId],
        },
      });
      const optionIds = offers.flatMap((offer) =>
        offer.options.map((option) => option.outcomeId),
      );
      expect(optionIds, outcome.id).toContain(outcome.id);
    }
    expect({ automatic, useItem, addOn }).toEqual({
      automatic: 414,
      useItem: 107,
      addOn: 1,
    });
  }, 120_000);

  it('commits every outcome through the shared acquisition operation with valid saves', () => {
    let committed = 0;
    for (const outcome of outcomes) {
      const fixture = fixtureFor(outcome);
      const result = acquire(
        fixture.snapshot,
        {
          kind: 'evolution',
          instanceId: fixture.instanceId,
          outcomeId: outcome.id,
        },
        content,
      );
      expect(
        result.ok,
        `${outcome.id}: ${result.ok ? '' : `${result.reason}${result.detail === undefined ? '' : ` — ${result.detail}`}`}`,
      ).toBe(true);
      if (!result.ok) continue;
      expect(result.acquired.speciesId, outcome.id).toBe(
        content.progression.forms[outcome.targetFormKey]!.speciesId,
      );
      expect(result.acquired.formKey, outcome.id).toBe(outcome.targetFormKey);
      if (isAddOnOutcome(outcome)) {
        expect(result.acquired.instanceId, outcome.id).not.toBe(
          fixture.instanceId,
        );
      } else {
        expect(result.acquired.instanceId, outcome.id).toBe(
          fixture.instanceId,
        );
      }
      expect(validateSaveSnapshot(result.snapshot, content.save), outcome.id).toEqual(
        [],
      );
      committed += 1;
    }
    expect(committed).toBe(522);
  }, 180_000);

  it('adds Shedinja beside a production Nincada -> Ninjask evolution', () => {
    const outcome = outcomes.find((entry) => entry.id === 'evo-ninjask');
    if (outcome === undefined) throw new Error('Missing evo-ninjask.');
    const source = simpleInstance('nincada-1', 'nincada', { level: 20 });
    source.currentHp = calculateInstanceStats(
      source,
      content.progression,
    ).maxHp;
    const snapshot = snapshotFor(
      [source],
      {
        items: [{ itemId: 'poke-ball', quantity: 1 }],
        keyItems: [],
        tms: [],
      },
    );
    const result = acquire(
      snapshot,
      { kind: 'evolution', instanceId: 'nincada-1', outcomeId: outcome.id },
      content,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(
      result.snapshot.party.instances.map((instance) => instance.formKey),
    ).toEqual(['ninjask', 'shedinja']);
    expect(result.snapshot.bag.items).toEqual([]);
    expect(validateSaveSnapshot(result.snapshot, content.save)).toEqual([]);
  });
});
