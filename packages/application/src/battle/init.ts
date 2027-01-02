import {
  PARTY_LIMIT,
  activeLeadIndex,
  defaultMoveSlotsForLevel,
  spawnSeed,
  type ActiveSpawn,
  type BattleActionOptions,
  type BattleCombatantInit,
  type BattleContent,
  type BattleInit,
  type BattleKind,
  type BattleStyle,
  type GameContent,
  type GymRecord,
  type LeagueRecord,
  type PokemonGender,
  type RivalBattleRecord,
  type SaveSnapshot,
  type TrainerKind,
  type TrainerRosterRecord,
  resolveRivalBattleRoster,
  resolveOrdinaryTrainerRoster,
} from '@pokeworld/core';

/** Facts the application knows about the wild target that the engine cannot read. */
export interface WildEncounterFacts {
  readonly spawn: Pick<
    ActiveSpawn,
    'spawnId' | 'speciesId' | 'formKey' | 'level'
  >;
  /** The authored ability guarantee, when the appearance declares one. */
  readonly abilityGuarantee?: string | null;
}

export interface BuildWildBattleInitOptions {
  readonly battleId: string;
  readonly save: SaveSnapshot;
  readonly encounter: WildEncounterFacts;
  readonly game: GameContent;
  readonly content: BattleContent;
  /** `unique` battles keep Run available; trainer battles are not built here. */
  readonly kind?: BattleKind;
  /** Device battle style; Shift is the accepted default. */
  readonly style?: BattleStyle;
}

function pickAbility(
  content: BattleContent,
  game: GameContent,
  formKey: string,
  guarantee: string | null | undefined,
): string {
  if (guarantee !== null && guarantee !== undefined) {
    if (content.abilities[guarantee] !== undefined) return guarantee;
  }
  const form = game.progression.forms[formKey];
  const slots = form?.abilitySlots;
  const normal = slots
    ?.filter((slot) => !slot.hidden)
    .sort((left, right) => left.slot - right.slot)[0];
  const fallback = normal ?? slots?.[0];
  if (fallback !== undefined) return fallback.abilityId;
  throw new Error(`No ability for form "${formKey}".`);
}

function pickNature(content: BattleContent, seed: number): string {
  const ids = Object.keys(content.natures).sort();
  if (ids.length === 0) throw new Error('Battle content has no natures.');
  return ids[seed % ids.length]!;
}

function pickGender(
  content: BattleContent,
  speciesId: string,
  seed: number,
): PokemonGender {
  const ratio = content.species[speciesId]?.genderRatio;
  if (ratio === null || ratio === undefined) return 'genderless';
  const roll = seed % 100;
  return roll < Math.round(ratio.male * 100) ? 'male' : 'female';
}

function playerCombatants(
  save: SaveSnapshot,
): readonly BattleCombatantInit[] {
  return save.party.instances.map((instance) => ({
    instanceId: instance.id,
    speciesId: instance.speciesId,
    formKey: instance.formKey,
    ...(instance.nickname === null ? {} : { nickname: instance.nickname }),
    level: instance.level,
    abilityId: instance.abilityId,
    natureId: instance.nature,
    gender: instance.gender,
    currentHp: instance.currentHp,
    status: instance.status === 'none' ? null : instance.status,
    moves: instance.moves.map((move) => ({
      moveId: move.moveId,
      pp: move.currentPp,
    })),
    heldItemId: instance.heldItemId,
  }));
}

/**
 * Start one wild (or unique) battle from a visible spawn. Returns null when
 * the party has no usable Pokémon, so the overworld never enters a battle it
 * cannot fight. The save is not mutated; the caller owns every commit.
 */
export function buildWildBattleInit(
  options: BuildWildBattleInitOptions,
): BattleInit | null {
  const { battleId, save, encounter, game, content } = options;
  const player = playerCombatants(save);
  const activeIndex = activeLeadIndex(save.party.instances);
  if (activeIndex < 0) return null;

  const { spawn } = encounter;
  const seed = spawnSeed(`${battleId}|${spawn.spawnId}`);
  const form = game.progression.forms[spawn.formKey];
  if (form === undefined) {
    throw new Error(`Unknown wild form "${spawn.formKey}".`);
  }
  const gender = pickGender(content, spawn.speciesId, seed);
  const moves = defaultMoveSlotsForLevel(
    game.progression,
    form,
    gender,
    spawn.level,
  );
  const opponent: BattleCombatantInit = {
    instanceId: `wild-${battleId}`,
    speciesId: spawn.speciesId,
    formKey: spawn.formKey,
    level: spawn.level,
    abilityId: pickAbility(
      content,
      game,
      spawn.formKey,
      encounter.abilityGuarantee,
    ),
    natureId: pickNature(content, spawnSeed(`${seed}|nature`)),
    gender,
    moves: moves.map((move) => ({
      moveId: move.moveId,
      pp: move.currentPp,
    })),
    heldItemId: null,
  };
  return {
    battleId,
    kind: options.kind ?? 'wild',
    style: options.style ?? 'shift',
    player: { party: player, activeIndex },
    opponent: { party: [opponent], activeIndex: 0 },
    ai: { tier: 'wild' },
  };
}

export interface BuildTrainerBattleInitOptions {
  readonly battleId: string;
  readonly save: SaveSnapshot;
  readonly gym: GymRecord;
  readonly game: GameContent;
  readonly content: BattleContent;
  /** Device battle style; Shift is the accepted default. */
  readonly style?: BattleStyle;
}

/**
 * Start one authored trainer battle. The fixed roster, ability, nature, held
 * item, moves, and Boss plan all come from the gym record; the engine owns
 * every rule (prize money, capture/Run refusal, Shift prompt, Boss AI).
 */
export function buildTrainerBattleInit(
  options: BuildTrainerBattleInitOptions,
): BattleInit | null {
  const { battleId, save, gym, game, content } = options;
  const player = playerCombatants(save);
  const activeIndex = activeLeadIndex(save.party.instances);
  if (activeIndex < 0) return null;

  const seed = spawnSeed(`${battleId}|${gym.id}`);
  const party = gym.roster.map((member, index) => {
    if (game.progression.forms[member.formKey] === undefined) {
      throw new Error(`Unknown trainer form "${member.formKey}".`);
    }
    const moves = member.moves.map((moveId) => {
      const move = content.moves[moveId];
      if (move === undefined) {
        throw new Error(`Unknown trainer move "${moveId}".`);
      }
      return { moveId, pp: move.pp };
    });
    return {
      instanceId: `trainer-${battleId}-${index + 1}`,
      speciesId: member.speciesId,
      formKey: member.formKey,
      level: member.level,
      abilityId: member.abilityId,
      natureId: member.natureId,
      gender: pickGender(
        content,
        member.speciesId,
        spawnSeed(`${seed}|${index}`),
      ),
      moves,
      heldItemId: member.heldItemId ?? null,
    };
  });
  return {
    battleId,
    kind: 'trainer',
    style: options.style ?? 'shift',
    player: { party: player, activeIndex },
    opponent: {
      trainerName: gym.leader.trainerName,
      trainerKind: 'gym',
      party,
      activeIndex: 0,
    },
    ai: { tier: gym.ai.tier, plan: gym.ai.plan },
  };
}

export interface BuildRivalBattleInitOptions {
  readonly battleId: string;
  readonly save: SaveSnapshot;
  readonly rival: RivalBattleRecord;
  readonly game: GameContent;
  readonly content: BattleContent;
  /** Device battle style; Shift is the accepted default. */
  readonly style?: BattleStyle;
}

export interface BuildLeagueBattleInitOptions {
  readonly battleId: string;
  readonly save: SaveSnapshot;
  readonly opponent: LeagueRecord;
  readonly game: GameContent;
  readonly content: BattleContent;
  /** Device battle style; Shift is the accepted default. */
  readonly style?: BattleStyle;
}

export interface BuildFieldLeadBattleInitOptions {
  readonly battleId: string;
  readonly save: SaveSnapshot;
  readonly opponent: LeagueRecord;
  readonly game: GameContent;
  readonly content: BattleContent;
  /** Device battle style; Shift is the accepted default. */
  readonly style?: BattleStyle;
}

interface FixedTeamBattleInitOptions {
  readonly battleId: string;
  readonly save: SaveSnapshot;
  readonly opponent: LeagueRecord;
  readonly game: GameContent;
  readonly content: BattleContent;
  readonly style?: BattleStyle;
  readonly trainerKind: TrainerKind;
  readonly instancePrefix: 'league' | 'field-lead';
}

/**
 * Build a fixed-team authored trainer battle. The two callers differ only in
 * the category they accept, the TrainerKind the engine sees, and the
 * instance-id prefix; the roster, plan, and battle rules are shared.
 */
function buildFixedTeamBattleInit(
  options: FixedTeamBattleInitOptions,
): BattleInit | null {
  const {
    battleId,
    save,
    opponent,
    game,
    content,
    trainerKind,
    instancePrefix,
  } = options;
  const player = playerCombatants(save);
  const activeIndex = activeLeadIndex(save.party.instances);
  if (activeIndex < 0) return null;
  const label =
    instancePrefix === 'field-lead' ? 'Field-lead' : 'League opponent';
  if (instancePrefix === 'field-lead') {
    if (opponent.category !== 'field-lead') {
      throw new Error(
        `Field-lead "${opponent.id}" must be a field-lead record.`,
      );
    }
  } else if (
    opponent.category !== 'elite-four' &&
    opponent.category !== 'champion'
  ) {
    throw new Error(
      `League opponent "${opponent.id}" must be elite-four or champion.`,
    );
  }
  const seed = spawnSeed(`${battleId}|${opponent.id}`);
  const party = opponent.roster.map((member, index) => {
    if (game.progression.forms[member.formKey] === undefined) {
      throw new Error(`Unknown ${label.toLowerCase()} form "${member.formKey}".`);
    }
    const moves = member.moves.map((moveId) => {
      const move = content.moves[moveId];
      if (move === undefined) {
        throw new Error(`Unknown ${label.toLowerCase()} move "${moveId}".`);
      }
      return { moveId, pp: move.pp };
    });
    return {
      instanceId: `${instancePrefix}-${battleId}-${index + 1}`,
      speciesId: member.speciesId,
      formKey: member.formKey,
      level: member.level,
      abilityId: member.abilityId,
      natureId: member.natureId,
      gender: pickGender(
        content,
        member.speciesId,
        spawnSeed(`${seed}|${index}`),
      ),
      moves,
      heldItemId: member.heldItemId ?? null,
    };
  });
  return {
    battleId,
    kind: 'trainer',
    style: options.style ?? 'shift',
    player: { party: player, activeIndex },
    opponent: {
      trainerName: opponent.trainerName,
      trainerKind,
      party,
      activeIndex: 0,
    },
    ai: { tier: opponent.ai.tier, plan: opponent.ai.plan },
  };
}

/**
 * Start one authored League gauntlet battle. The fixed team, levels, items,
 * abilities, natures, moves, and Boss plan all come from the League record;
 * the engine owns the doubled elite-four/champion prize and every rule
 * (capture/Run refusal, Shift prompt, Boss AI). A field-lead record is
 * rejected here: it is built by the story battle seam, never as a League
 * opponent.
 */
export function buildLeagueBattleInit(
  options: BuildLeagueBattleInitOptions,
): BattleInit | null {
  if (
    options.opponent.category !== 'elite-four' &&
    options.opponent.category !== 'champion'
  ) {
    // Match the historical contract: a field-lead record is rejected by the
    // League builder even when the party is empty.
    if (activeLeadIndex(options.save.party.instances) >= 0) {
      throw new Error(
        `League opponent "${options.opponent.id}" must be elite-four or champion.`,
      );
    }
    return null;
  }
  return buildFixedTeamBattleInit({
    ...options,
    trainerKind: options.opponent.category,
    instancePrefix: 'league',
  });
}

/**
 * Start the main quest's one required field-lead story battle. The fixed six
 * at 46-48, the held items, abilities, natures, moves, and Boss plan all come
 * from the accepted #40 record; the engine owns the doubled prize and every
 * standard battle rule (capture/Run refusal, Shift prompt, Boss AI). No badge
 * or League state gates the build.
 */
export function buildFieldLeadBattleInit(
  options: BuildFieldLeadBattleInitOptions,
): BattleInit | null {
  if (
    options.opponent.category !== 'field-lead' &&
    activeLeadIndex(options.save.party.instances) >= 0
  ) {
    throw new Error(
      `Field-lead "${options.opponent.id}" must be a field-lead record.`,
    );
  }
  return buildFixedTeamBattleInit({
    ...options,
    trainerKind: 'field-lead',
    instancePrefix: 'field-lead',
  });
}

/**
 * Start one authored rival battle. The fixed partners come from the rival
 * record and the ace is the save's separately rolled starter resolved at the
 * battle level (#40); the engine owns every rule (doubled rival prize, capture
 * and Run refusal, Shift prompt, Trainer AI). A roster without a committed
 * rival starter returns null so the overworld never enters a battle it cannot
 * build.
 */
export function buildRivalBattleInit(
  options: BuildRivalBattleInitOptions,
): BattleInit | null {
  const { battleId, save, rival, game, content } = options;
  const player = playerCombatants(save);
  const activeIndex = activeLeadIndex(save.party.instances);
  if (activeIndex < 0) return null;
  const rivalStarter = save.rivalStarter;
  if (rivalStarter === null) return null;

  const seed = spawnSeed(`${battleId}|${rival.id}`);
  const roster = resolveRivalBattleRoster(
    rival,
    rivalStarter,
    game.progression,
  );
  const party = roster.map((member, index) => {
    if (game.progression.forms[member.formKey] === undefined) {
      throw new Error(`Unknown rival form "${member.formKey}".`);
    }
    const moves = member.moves.map((moveId) => {
      const move = content.moves[moveId];
      if (move === undefined) {
        throw new Error(`Unknown rival move "${moveId}".`);
      }
      return { moveId, pp: move.pp };
    });
    return {
      instanceId: `rival-${battleId}-${index + 1}`,
      speciesId: member.speciesId,
      formKey: member.formKey,
      level: member.level,
      abilityId: member.abilityId,
      natureId: member.natureId,
      gender:
        member.gender ??
        pickGender(
          content,
          member.speciesId,
          spawnSeed(`${seed}|${index}`),
        ),
      moves,
      heldItemId: member.heldItemId ?? null,
    };
  });
  return {
    battleId,
    kind: 'trainer',
    style: options.style ?? 'shift',
    player: { party: player, activeIndex },
    opponent: {
      trainerName: rival.trainerName,
      trainerKind: 'rival',
      party,
      activeIndex: 0,
    },
    ai: { tier: rival.ai.tier },
  };
}

export interface BuildClassTrainerBattleInitOptions {
  readonly battleId: string;
  readonly save: SaveSnapshot;
  readonly trainerName: string;
  readonly roster: TrainerRosterRecord;
  readonly level: number;
  readonly aiTier: 'trainer' | 'boss';
  readonly game: GameContent;
  readonly content: BattleContent;
  /** Device battle style; Shift is the accepted default. */
  readonly style?: BattleStyle;
}

/**
 * Start one ordinary class-roster trainer battle. The roster resolves through
 * the same ordinary-trainer rules as placed trainers (derived moves, ability,
 * nature, and authored held items), and the engine owns every standard trainer
 * rule. The first consumer is the itemless T1 rematch mini-boss.
 */
export function buildClassTrainerBattleInit(
  options: BuildClassTrainerBattleInitOptions,
): BattleInit | null {
  const { battleId, save, trainerName, roster, level, game, content } = options;
  if (trainerName.trim() === '') {
    throw new Error('A class trainer battle needs a non-empty trainer name.');
  }
  const player = playerCombatants(save);
  const activeIndex = activeLeadIndex(save.party.instances);
  if (activeIndex < 0) return null;

  const seed = spawnSeed(`${battleId}|${roster.id}`);
  const members = resolveOrdinaryTrainerRoster(roster, level, game.progression);
  const party = members.map((member, index) => {
    if (game.progression.forms[member.formKey] === undefined) {
      throw new Error(`Unknown trainer form "${member.formKey}".`);
    }
    const moves = member.moves.map((moveId) => {
      const move = content.moves[moveId];
      if (move === undefined) {
        throw new Error(`Unknown trainer move "${moveId}".`);
      }
      return { moveId, pp: move.pp };
    });
    return {
      instanceId: `class-${battleId}-${index + 1}`,
      speciesId: member.speciesId,
      formKey: member.formKey,
      level: member.level,
      abilityId: member.abilityId,
      natureId: member.natureId,
      gender: pickGender(
        content,
        member.speciesId,
        spawnSeed(`${seed}|${index}`),
      ),
      moves,
      heldItemId: member.heldItemId ?? null,
    };
  });
  return {
    battleId,
    kind: 'trainer',
    style: options.style ?? 'shift',
    player: { party: player, activeIndex },
    opponent: {
      trainerName,
      trainerKind: 'regular',
      party,
      activeIndex: 0,
    },
    ai: { tier: options.aiTier },
  };
}

/**
 * Dex and party facts the engine's catch action needs from the save, resolved
 * without letting the engine import the save layer.
 */
export function battleActionOptions(
  save: SaveSnapshot,
  targetSpeciesId: string,
): BattleActionOptions {
  const caught = new Set(
    save.dexRecords
      .filter((record) => record.caught)
      .map((record) => record.speciesId),
  );
  return {
    capture: {
      pokedexCaughtSpeciesIds: [...caught],
      isNewSpecies: !caught.has(targetSpeciesId),
      partyFull: save.party.instances.length >= PARTY_LIMIT,
    },
  };
}
