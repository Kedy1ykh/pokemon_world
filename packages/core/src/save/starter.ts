import type { FormBaseStats } from '../content/records/forms';
import type { LearnsetEntry } from '../content/records/learnsets';
import type { GenderRatio, GrowthRate } from '../content/records/species';
import {
  EMPTY_BAG,
  EMPTY_BOXES,
  EMPTY_PINS,
  EMPTY_PARTY,
  EMPTY_QUESTS,
  EMPTY_WORLD,
  NEW_GAME_COMPLETION,
  NEW_GAME_PROGRESS,
  NEW_GAME_STARTING_MONEY,
  NEW_GAME_TIME,
  STARTER_LEVEL,
  STARTER_ROLL_SIZE,
  type ChosenStarter,
  type LocationState,
  type RivalStarter,
  type StarterCandidate,
  type StarterRoll,
} from './sections';
import {
  type PokemonGender,
  type PokemonInstance,
  type PokemonMoveSlot,
  type SaveContentFacts,
} from './records';
import { validateNickname } from './naming';
import { computeSaveChecksum } from './checksum';
import { replaceSaveBody } from './mutate';
import {
  SAVE_SCHEMA_VERSION,
  saveSnapshotBodyV2Schema,
  type SaveSnapshot,
} from './snapshot';
import { experienceForLevel } from '../progression/exp';

/**
 * Uniform random source for the starter roll. The adapter supplies
 * `crypto.getRandomValues`; tests supply a deterministic sequence. The save
 * stores the rolled values, never this source or a seed.
 */
export interface StarterRandomSource {
  nextUint32(): number;
}

export const UINT32_RANGE = 0x1_0000_0000 as const;

/** Unbiased integer in [0, maxExclusive) using rejection sampling. */
export function randomInt(
  random: StarterRandomSource,
  maxExclusive: number,
): number {
  if (!Number.isInteger(maxExclusive) || maxExclusive <= 0) {
    throw new RangeError('randomInt needs a positive integer bound.');
  }
  const limit = UINT32_RANGE - (UINT32_RANGE % maxExclusive);
  for (;;) {
    const value = random.nextUint32();
    if (!Number.isInteger(value) || value < 0 || value >= UINT32_RANGE) {
      throw new RangeError('A random source must return a uint32.');
    }
    if (value < limit) return value % maxExclusive;
  }
}

/** Canonical content facts for one starter-eligible species. */
export interface StarterSpeciesFacts {
  readonly speciesId: string;
  /** The species' default form; regional/battle forms are never rolled. */
  readonly formKey: string;
  readonly standardAbilityIds: readonly string[];
  readonly growthRate: GrowthRate;
  readonly baseStats: FormBaseStats;
  readonly genderRatio: GenderRatio | null;
  readonly learnsetEntries: readonly LearnsetEntry[];
  readonly movePpById: Readonly<Record<string, number>>;
}

/**
 * Starting moves are the canonical latest learnset's moves learnable at level
 * <= 5, at most four. A move learned more than once keeps its latest level;
 * the last four learned (level, then learnset order) are kept, in that order.
 */
export function startingMoveIds(
  entries: readonly LearnsetEntry[],
  level: number = STARTER_LEVEL,
): string[] {
  const latest = new Map<
    string,
    { readonly level: number; readonly order: number }
  >();
  entries.forEach((entry, order) => {
    const method = entry.methods['level-up'];
    if (typeof method !== 'number' || method > level) return;
    const existing = latest.get(entry.moveId);
    if (
      existing === undefined ||
      method > existing.level ||
      (method === existing.level && order > existing.order)
    ) {
      latest.set(entry.moveId, { level: method, order });
    }
  });
  return [...latest.entries()]
    .sort((left, right) => {
      const levelOrder = left[1].level - right[1].level;
      return levelOrder !== 0 ? levelOrder : left[1].order - right[1].order;
    })
    .slice(-4)
    .map(([moveId]) => moveId);
}

export function startingMoveSlots(
  entries: readonly LearnsetEntry[],
  movePpById: Readonly<Record<string, number>>,
  level: number = STARTER_LEVEL,
): PokemonMoveSlot[] {
  return startingMoveIds(entries, level).map((moveId) => {
    const currentPp = movePpById[moveId];
    if (currentPp === undefined) {
      throw new Error(`Starting move "${moveId}" has no canonical PP.`);
    }
    return { moveId, currentPp };
  });
}

/**
 * Maximum HP from #15's pinned inputs (IV 31, EV 0) and a form's base HP.
 * Nature never modifies HP.
 */
export function maxHpAtLevel(
  baseHp: number,
  level: number,
  ivs: number,
  evs: number,
): number {
  return (
    Math.floor(
      ((2 * baseHp + ivs + Math.floor(evs / 4)) * level) / 100,
    ) +
    level +
    10
  );
}

export const STARTER_BATTLE_INPUTS = Object.freeze({
  ivs: 31,
  evs: 0,
  startingFriendship: 70,
});

export interface StarterBattleRules {
  readonly ivs: number;
  readonly evs: number;
  readonly startingFriendship: number;
}

function rollGender(
  ratio: GenderRatio | null,
  random: StarterRandomSource,
): PokemonGender {
  if (ratio === null) return 'genderless';
  if (ratio.male <= 0) return 'female';
  if (ratio.female <= 0) return 'male';
  return random.nextUint32() / UINT32_RANGE < ratio.male ? 'male' : 'female';
}

function requireStarterCandidate(
  fact: StarterSpeciesFacts,
): StarterSpeciesFacts {
  if (fact.standardAbilityIds.length === 0) {
    throw new Error(`Starter species "${fact.speciesId}" has no standard ability.`);
  }
  return fact;
}

function rollCandidate(
  fact: StarterSpeciesFacts,
  natureIds: readonly string[],
  random: StarterRandomSource,
): StarterCandidate {
  const abilityId =
    fact.standardAbilityIds[
      randomInt(random, fact.standardAbilityIds.length)
    ]!;
  const nature = natureIds[randomInt(random, natureIds.length)]!;
  return {
    speciesId: fact.speciesId,
    formKey: fact.formKey,
    abilityId,
    nature,
    gender: rollGender(fact.genderRatio, random),
  };
}

/**
 * Roll six distinct species uniformly without replacement from the configured
 * starter pool, then roll each candidate's standard ability, nature and
 * gender. Randomness is consumed in that order; values are returned, never a
 * seed or RNG state.
 */
export function rollStarterCandidates(
  pool: readonly StarterSpeciesFacts[],
  natureIds: readonly string[],
  random: StarterRandomSource,
): StarterRoll {
  if (pool.length < STARTER_ROLL_SIZE) {
    throw new Error('The starter pool cannot supply six distinct species.');
  }
  if (natureIds.length === 0) {
    throw new Error('The nature list cannot be empty.');
  }
  const remaining = [...pool];
  const candidates: StarterCandidate[] = [];
  for (let index = 0; index < STARTER_ROLL_SIZE; index += 1) {
    const chosenIndex = randomInt(random, remaining.length);
    const [fact] = remaining.splice(chosenIndex, 1);
    candidates.push(
      rollCandidate(requireStarterCandidate(fact!), natureIds, random),
    );
  }
  return { candidates };
}

/**
 * The rival's starter is rolled after the player's choice from the configured
 * pool excluding the chosen species. It has the same level-5 starting state.
 */
export function rollRivalStarter(
  pool: readonly StarterSpeciesFacts[],
  chosenSpeciesId: string,
  natureIds: readonly string[],
  random: StarterRandomSource,
): RivalStarter {
  if (natureIds.length === 0) {
    throw new Error('The nature list cannot be empty.');
  }
  const eligible = pool.filter((fact) => fact.speciesId !== chosenSpeciesId);
  if (eligible.length === 0) {
    throw new Error('No rival starter is eligible after the player choice.');
  }
  const fact = requireStarterCandidate(
    eligible[randomInt(random, eligible.length)]!,
  );
  return {
    ...rollCandidate(fact, natureIds, random),
    level: STARTER_LEVEL,
  };
}

export interface StarterInstanceInit {
  readonly instanceId: string;
  readonly candidate: StarterCandidate;
  readonly facts: StarterSpeciesFacts;
  readonly nickname: string | null;
  readonly battleRules: StarterBattleRules;
}

/** Build the chosen level-5 starter instance from the stored rolled values. */
export function createStarterInstance(
  init: StarterInstanceInit,
): PokemonInstance {
  const { candidate, facts } = init;
  if (
    candidate.speciesId !== facts.speciesId ||
    candidate.formKey !== facts.formKey
  ) {
    throw new Error('The chosen starter does not match its species facts.');
  }
  if (!facts.standardAbilityIds.includes(candidate.abilityId)) {
    throw new Error(
      `Ability "${candidate.abilityId}" is not a standard ability of "${facts.speciesId}".`,
    );
  }
  if (init.nickname !== null) {
    const validation = validateNickname(init.nickname);
    if (!validation.ok || validation.value === null) {
      throw new Error('The starter nickname is not valid.');
    }
  }
  return {
    id: init.instanceId,
    nickname: init.nickname,
    speciesId: candidate.speciesId,
    formKey: candidate.formKey,
    level: STARTER_LEVEL,
    experience: experienceForLevel(facts.growthRate, STARTER_LEVEL),
    abilityId: candidate.abilityId,
    nature: candidate.nature,
    gender: candidate.gender,
    friendship: init.battleRules.startingFriendship,
    currentHp: maxHpAtLevel(
      facts.baseStats.hp,
      STARTER_LEVEL,
      init.battleRules.ivs,
      init.battleRules.evs,
    ),
    status: 'none',
    moves: startingMoveSlots(facts.learnsetEntries, facts.movePpById),
    heldItemId: null,
    evolutionCounters: { recoilDamage: 0, partySteps: 0 },
  };
}

export interface StarterPendingInit {
  readonly facts: SaveContentFacts;
  readonly contentVersion: string;
  readonly playerName: string;
  readonly starterRoll: StarterRoll;
  readonly savedAt: string;
  readonly location?: LocationState | null;
}

/**
 * Build the full canonical starter-pending save: all admitted DexRecords
 * unseen, all unique slots unacquired, the six rolled values, the accepted
 * starting wallet, and null location until the handoff places the player.
 */
export function createStarterPendingSnapshot(
  init: StarterPendingInit,
): SaveSnapshot {
  const speciesIds = [...init.facts.species]
    .map((species) => species.id)
    .sort();
  const uniqueSpeciesIds = [...init.facts.uniqueSpeciesIds].sort();
  const initialFlags = new Set<string>();
  for (const flag of init.facts.flags ?? []) {
    if (flag.initial) initialFlags.add(flag.id);
  }
  const body = saveSnapshotBodyV2Schema.parse({
    schemaVersion: SAVE_SCHEMA_VERSION,
    contentVersion: init.contentVersion,
    player: { name: init.playerName, money: NEW_GAME_STARTING_MONEY },
    bag: EMPTY_BAG,
    party: EMPTY_PARTY,
    boxes: EMPTY_BOXES,
    dexRecords: speciesIds.map((speciesId) => ({
      speciesId,
      seen: false,
      caught: false,
      obtainedVariantFlags: [],
    })),
    uniqueSlots: uniqueSpeciesIds.map((speciesId) => ({
      speciesId,
      state: 'unacquired' as const,
    })),
    quests: EMPTY_QUESTS,
    flags: [...initialFlags].sort(),
    world: EMPTY_WORLD,
    location: init.location ?? null,
    lastHealingPoint: null,
    time: NEW_GAME_TIME,
    starterRoll: init.starterRoll,
    chosenStarter: null,
    rivalStarter: null,
    progress: NEW_GAME_PROGRESS,
    completion: NEW_GAME_COMPLETION,
    playtimeSeconds: 0,
    lastSavedAt: init.savedAt,
    pins: EMPTY_PINS,
  });
  return { ...body, checksum: computeSaveChecksum(body) };
}

export interface CommitStarterInit {
  readonly candidate: StarterCandidate;
  readonly speciesFacts: StarterSpeciesFacts;
  readonly nickname: string | null;
  readonly rivalStarter: RivalStarter;
  readonly instanceId: string;
  readonly savedAt: string;
  readonly battleRules: StarterBattleRules;
}

/**
 * Commit the chosen starter atomically: add its level-5 instance, mark the
 * species seen and caught (the five unchosen stay unseen), persist the rival,
 * and refresh the timestamp/checksum. The starter roll itself is unchanged.
 */
export function commitStarterChoice(
  snapshot: SaveSnapshot,
  init: CommitStarterInit,
): SaveSnapshot {
  if (snapshot.chosenStarter !== null) {
    throw new Error('This save has already committed a starter.');
  }
  const rolled = snapshot.starterRoll.candidates.find(
    (entry) => entry.speciesId === init.candidate.speciesId,
  );
  if (
    rolled === undefined ||
    rolled.formKey !== init.candidate.formKey ||
    rolled.abilityId !== init.candidate.abilityId ||
    rolled.nature !== init.candidate.nature ||
    rolled.gender !== init.candidate.gender
  ) {
    throw new Error('The chosen starter is not one of the stored roll values.');
  }
  if (init.rivalStarter.speciesId === init.candidate.speciesId) {
    throw new Error('The rival starter cannot mirror the chosen species.');
  }
  const instance = createStarterInstance({
    instanceId: init.instanceId,
    candidate: rolled,
    facts: init.speciesFacts,
    nickname: init.nickname,
    battleRules: init.battleRules,
  });
  const chosen: ChosenStarter = {
    instanceId: instance.id,
    speciesId: instance.speciesId,
  };
  return replaceSaveBody(snapshot, {
    party: { instances: [instance] },
    dexRecords: snapshot.dexRecords.map((record) =>
      record.speciesId === instance.speciesId
        ? { ...record, seen: true, caught: true }
        : record,
    ),
    chosenStarter: chosen,
    rivalStarter: init.rivalStarter,
    lastSavedAt: init.savedAt,
  });
}
