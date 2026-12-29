import {
  computeSaveChecksum,
  experienceForLevel,
  maxHpAtLevel,
  saveSnapshotBodyV2Schema,
  startingMoveSlots,
  type AbilityRecord,
  type BagState,
  type BattleCombatantInit,
  type BattleContent,
  type BattleRules,
  type BattleSideInit,
  type CompletionMarkId,
  type EvolutionOutcome,
  type FormAbilitySlot,
  type FormBaseStats,
  type FormRuntimeRecord,
  type GameContent,
  type LearnsetEntry,
  type MoveRecord,
  type Nature,
  type PokemonInstance,
  type PokemonMoveSlot,
  type PokemonStatus,
  type ProgressionContent,
  type ProgressionFormFacts,
  type ProgressionMoveFacts,
  type ProgressionSpeciesFacts,
  type QuestStateMap,
  type SaveContentFacts,
  type SaveSnapshot,
  type SpeciesRecord,
  type UniqueSlot,
} from '@pokeworld/core';
import {
  REAL_ITEMS,
  REAL_NATURES,
  REAL_TYPE_CHART,
  TEST_RULES,
  buildBattleContent,
  makeAbility,
  makeForm,
  makeMove,
  makeSpecies,
  type TestContentOptions,
} from './battle-fixtures';
import {
  TEST_ABILITY_IDS,
  TEST_MOVE_IDS,
  starterFacts,
  testSaveFacts,
} from './save-facts';
import { testCommittedSnapshot } from './snapshots';

export const GAME_SPECIES_IDS = [
  'species-a',
  'species-b',
  'species-c',
  'species-d',
  'species-e',
  'species-f',
  'species-g',
  'unique-a',
  'unique-b',
] as const;

export const GAME_MOVE_PP: Readonly<Record<string, number>> = {
  'move-a': 35,
  'move-b': 40,
  'move-c': 15,
  'move-d': 30,
  'move-e': 25,
  'move-f': 20,
  'move-g': 10,
};

const MOVES: readonly ProgressionMoveFacts[] = TEST_MOVE_IDS.map((id) => ({
  id,
  name: id
    .split('-')
    .map((part) => `${part[0]!.toUpperCase()}${part.slice(1)}`)
    .join(' '),
  type: 'normal',
  category: 'physical',
  basePower: 40,
  accuracy: 100,
  pp: GAME_MOVE_PP[id]!,
}));

const MOVE_BY_ID: Readonly<Record<string, ProgressionMoveFacts>> =
  Object.fromEntries(MOVES.map((move) => [move.id, move] as const));

const BASE_STATS: Readonly<Record<string, FormBaseStats>> = {
  'species-a': { hp: 45, atk: 49, def: 49, spa: 65, spd: 65, spe: 45 },
  'species-b': { hp: 60, atk: 62, def: 63, spa: 80, spd: 80, spe: 60 },
  'species-c': { hp: 50, atk: 52, def: 48, spa: 60, spd: 58, spe: 70 },
  'species-d': { hp: 75, atk: 70, def: 72, spa: 85, spd: 82, spe: 68 },
  'species-e': { hp: 45, atk: 49, def: 49, spa: 65, spd: 65, spe: 45 },
  'species-f': { hp: 45, atk: 49, def: 49, spa: 65, spd: 65, spe: 45 },
  'species-g': { hp: 45, atk: 49, def: 49, spa: 65, spd: 65, spe: 45 },
  'unique-a': { hp: 100, atk: 100, def: 100, spa: 100, spd: 100, spe: 100 },
  'unique-b': { hp: 110, atk: 110, def: 110, spa: 110, spd: 110, spe: 110 },
};

const CATCH_RATES: Readonly<Record<string, number>> = {
  'species-a': 255,
  'species-b': 3,
  'species-c': 45,
  'species-d': 45,
  'species-e': 45,
  'species-f': 45,
  'species-g': 45,
  'unique-a': 3,
  'unique-b': 3,
};

function titleCase(id: string): string {
  return id
    .split('-')
    .map((part) => `${part[0]!.toUpperCase()}${part.slice(1)}`)
    .join(' ');
}

export const GAME_LEARNSET: readonly LearnsetEntry[] = [
  ...starterFacts('species-a').learnsetEntries,
];

export const GAME_EVOLUTION_OUTCOMES: readonly EvolutionOutcome[] = [
  {
    id: 'evo-species-a-species-b',
    sourceFormKey: 'species-a',
    targetFormKey: 'species-b',
    method: 'level-up',
    conditions: [{ kind: 'level', level: 6 }],
    cancellable: true,
    designText: 'level up at level 6',
  },
  {
    id: 'evo-species-a-species-c',
    sourceFormKey: 'species-a',
    targetFormKey: 'species-c',
    method: 'level-up',
    conditions: [{ kind: 'level', level: 10 }],
    cancellable: true,
    designText: 'level up at level 10',
  },
  {
    id: 'evo-species-b-species-d',
    sourceFormKey: 'species-b',
    targetFormKey: 'species-d',
    method: 'level-up',
    conditions: [{ kind: 'level', level: 12 }],
    cancellable: true,
    designText: 'level up at level 12',
  },
  {
    id: 'evo-unique-a-unique-b',
    sourceFormKey: 'unique-a',
    targetFormKey: 'unique-b',
    method: 'level-up',
    conditions: [{ kind: 'level', level: 20 }],
    cancellable: true,
    uniqueSlotRule: 'fills-if-free',
    designText: 'level up at level 20',
  },
];

const ABILITY_SLOTS: readonly FormAbilitySlot[] = [
  { slot: 1, abilityId: TEST_ABILITY_IDS[0], hidden: false },
  { slot: 2, abilityId: TEST_ABILITY_IDS[1], hidden: false },
];

export function testProgressionContent(): ProgressionContent {
  const species: Record<string, ProgressionSpeciesFacts> = {};
  const forms: Record<string, ProgressionFormFacts> = {};
  for (const id of GAME_SPECIES_IDS) {
    const name = titleCase(id);
    species[id] = {
      id,
      name,
      growthRate: 'medium-fast',
      baseExperience: 100,
      baseFriendship: 70,
      defaultFormKey: id,
      formKeys: [id],
    };
    forms[id] = {
      key: id,
      speciesId: id,
      label: name,
      types: ['normal'],
      baseStats: BASE_STATS[id]!,
      abilitySlots: ABILITY_SLOTS,
      learnsetEntries: GAME_LEARNSET,
      kind: 'default',
      variantFlag: false,
      battleBaseFormKey: null,
    };
  }
  return {
    species,
    forms,
    natures: { ...REAL_NATURES },
    moves: { ...MOVE_BY_ID },
    evolutionOutcomes: GAME_EVOLUTION_OUTCOMES,
    rules: TEST_RULES,
  };
}

export function testGameSaveFacts(
  overrides: Partial<SaveContentFacts> = {},
): SaveContentFacts {
  const base = testSaveFacts();
  return {
    ...base,
    itemIds: [
      ...new Set([
        ...base.itemIds,
        'poke-ball',
        'great-ball',
        'ultra-ball',
        'master-ball',
      ]),
    ].sort(),
    uniqueEvolutionRoutes: [
      { sourceSpeciesId: 'unique-a', targetSpeciesId: 'unique-b' },
    ],
    ...overrides,
  };
}

export function testGameContent(
  overrides: Partial<ProgressionContent> = {},
  saveOverrides: Partial<SaveContentFacts> = {},
): GameContent {
  return {
    save: testGameSaveFacts(saveOverrides),
    progression: { ...testProgressionContent(), ...overrides },
  };
}

export function withFormLearnset(
  content: GameContent,
  formKey: string,
  entries: readonly LearnsetEntry[],
): GameContent {
  const form = content.progression.forms[formKey];
  if (form === undefined) throw new Error(`Unknown form "${formKey}".`);
  return {
    ...content,
    progression: {
      ...content.progression,
      forms: {
        ...content.progression.forms,
        [formKey]: { ...form, learnsetEntries: entries },
      },
    },
  };
}

export interface GameContentAdditions {
  readonly forms?: readonly ProgressionFormFacts[];
  readonly evolutionOutcomes?: readonly EvolutionOutcome[];
  readonly formsBySpecies?: Readonly<Record<string, readonly string[]>>;
  readonly perSaveAlternatives?: readonly {
    readonly baseFormKey: string;
    readonly alternativeFormKey: string;
  }[];
  readonly variantFlagFormKeys?: readonly string[];
}

/** Extend existing synthetic species with extra forms/outcomes for a test. */
export function extendGameContent(
  base: GameContent,
  additions: GameContentAdditions,
): GameContent {
  const formsBySpecies = additions.formsBySpecies ?? {};
  const extraForms = additions.forms ?? [];
  return {
    save: {
      ...base.save,
      species: base.save.species.map((species) =>
        formsBySpecies[species.id] === undefined
          ? species
          : { ...species, formKeys: [...formsBySpecies[species.id]!] },
      ),
      forms: [
        ...base.save.forms,
        ...extraForms.map((form) => ({
          key: form.key,
          speciesId: form.speciesId,
          kind: form.kind,
        })),
      ],
      perSaveAlternatives: [
        ...base.save.perSaveAlternatives,
        ...(additions.perSaveAlternatives ?? []),
      ],
      variantFlagFormKeys: [
        ...new Set([
          ...base.save.variantFlagFormKeys,
          ...(additions.variantFlagFormKeys ?? []),
        ]),
      ],
    },
    progression: {
      ...base.progression,
      forms: {
        ...base.progression.forms,
        ...Object.fromEntries(
          extraForms.map((form) => [form.key, form] as const),
        ),
      },
      species: Object.fromEntries(
        Object.entries(base.progression.species).map(([id, species]) =>
          formsBySpecies[id] === undefined
            ? [id, species]
            : [id, { ...species, formKeys: [...formsBySpecies[id]!] }],
        ),
      ),
      evolutionOutcomes:
        additions.evolutionOutcomes ?? base.progression.evolutionOutcomes,
    },
  };
}

export interface GameInstanceOptions {
  readonly id: string;
  readonly speciesId?: string;
  readonly formKey?: string;
  readonly level?: number;
  readonly moves?: readonly {
    readonly moveId: string;
    readonly currentPp?: number;
  }[];
  readonly abilityId?: string;
  readonly nature?: string;
  readonly gender?: PokemonInstance['gender'];
  readonly friendship?: number;
  readonly currentHp?: number;
  readonly status?: PokemonStatus;
  readonly heldItemId?: string | null;
  readonly nickname?: string | null;
  readonly experience?: number;
  readonly evolutionCounters?: PokemonInstance['evolutionCounters'];
}

export function gameInstance(
  content: GameContent,
  options: GameInstanceOptions,
): PokemonInstance {
  const speciesId = options.speciesId ?? 'species-a';
  const formKey = options.formKey ?? speciesId;
  const species = content.progression.species[speciesId];
  const form = content.progression.forms[formKey];
  if (species === undefined) throw new Error(`Unknown species "${speciesId}".`);
  if (form === undefined) throw new Error(`Unknown form "${formKey}".`);
  const level = options.level ?? 5;
  const maxHp = maxHpAtLevel(
    form.baseStats.hp,
    level,
    content.progression.rules.stats.ivs,
    content.progression.rules.stats.evs,
  );
  const moves: PokemonMoveSlot[] =
    options.moves !== undefined
      ? options.moves.map((move) => ({
          moveId: move.moveId,
          currentPp:
            move.currentPp ?? content.progression.moves[move.moveId]?.pp ?? 0,
        }))
      : startingMoveSlots(form.learnsetEntries, GAME_MOVE_PP, level);
  return {
    id: options.id,
    nickname: options.nickname ?? null,
    speciesId,
    formKey,
    level,
    experience:
      options.experience ?? experienceForLevel(species.growthRate, level),
    abilityId: options.abilityId ?? TEST_ABILITY_IDS[0]!,
    nature: options.nature ?? 'adamant',
    gender: options.gender ?? 'male',
    friendship: options.friendship ?? 70,
    currentHp: options.currentHp ?? maxHp,
    status: options.status ?? 'none',
    moves,
    heldItemId: options.heldItemId ?? null,
    evolutionCounters: options.evolutionCounters ?? {
      recoilDamage: 0,
      partySteps: 0,
    },
  };
}

export interface GameSnapshotOptions {
  readonly party?: readonly PokemonInstance[];
  readonly boxes?: readonly (readonly PokemonInstance[])[];
  readonly bag?: BagState;
  readonly quests?: QuestStateMap;
  readonly flags?: readonly string[];
  readonly completionMarks?: readonly CompletionMarkId[];
  readonly seenSpeciesIds?: readonly string[];
  readonly uniqueSlots?: readonly UniqueSlot[];
  readonly fillUniqueSlots?: boolean;
}

/**
 * A valid committed snapshot for the synthetic game content. The starter roll,
 * rival, all DexRecords and all UniqueSlots come from the shared save fixture;
 * tests replace the party, boxes, bag, and quest slices they need.
 */
export function gameSnapshot(
  options: GameSnapshotOptions = {},
): SaveSnapshot {
  const base = testCommittedSnapshot('Player');
  const party = options.party ?? base.party.instances;
  const boxes = (options.boxes ?? []).map((instances, index) => ({
    id: `box-${index + 1}`,
    name: `Box ${index + 1}`,
    instances: [...instances],
  }));
  const instances = [
    ...party,
    ...boxes.flatMap((box) => box.instances),
  ];
  const caught = new Set(instances.map((instance) => instance.speciesId));
  for (const speciesId of options.seenSpeciesIds ?? []) caught.add(speciesId);
  const uniqueOwners = new Map<string, string>();
  for (const instance of instances) uniqueOwners.set(instance.speciesId, instance.id);

  let uniqueSlots = [...(options.uniqueSlots ?? base.uniqueSlots)];
  if (options.fillUniqueSlots !== false) {
    uniqueSlots = uniqueSlots.map((slot) => {
      const owner = uniqueOwners.get(slot.speciesId);
      if (owner === undefined || slot.state === 'acquired') return slot;
      return { speciesId: slot.speciesId, state: 'acquired' as const, ownerInstanceId: owner };
    });
  }

  const { checksum: _checksum, ...baseBody } = base;
  const body = saveSnapshotBodyV2Schema.parse({
    ...baseBody,
    bag: options.bag ?? baseBody.bag,
    party: { instances: [...party] },
    boxes: { boxes },
    dexRecords: baseBody.dexRecords.map((record) =>
      caught.has(record.speciesId)
        ? { ...record, seen: true, caught: true }
        : record,
    ),
    uniqueSlots,
    quests: options.quests ?? baseBody.quests,
    flags: options.flags ? [...options.flags] : baseBody.flags,
    completion: {
      ...baseBody.completion,
      marks: [
        ...new Set([
          ...baseBody.completion.marks,
          ...(options.completionMarks ?? []),
        ]),
      ],
    },
  });
  return { ...body, checksum: computeSaveChecksum(body) };
}

function battleSpecies(id: string): SpeciesRecord {
  const unique = id.startsWith('unique-');
  return makeSpecies({
    id,
    name: titleCase(id),
    catchRate: CATCH_RATES[id] ?? 45,
    baseExperience: 100,
    growthRate: 'medium-fast',
    isLegendary: unique,
    isMythical: false,
  });
}

function battleForm(id: string): FormRuntimeRecord {
  return makeForm({
    key: id,
    speciesId: id,
    types: ['normal'],
    baseStats: BASE_STATS[id]!,
    abilitySlots: ABILITY_SLOTS,
  });
}

function battleAbilities(): readonly AbilityRecord[] {
  return TEST_ABILITY_IDS.map((id) => makeAbility(id, titleCase(id)));
}

function battleMoves(): readonly MoveRecord[] {
  return MOVES.map((move) =>
    makeMove({
      id: move.id,
      name: move.name,
      pp: move.pp,
      basePower: 40,
    }),
  );
}

/**
 * Battle content for the same synthetic species/forms/moves the progression
 * fixture uses, so engine catch outcomes can be fed into the progression and
 * acquisition seams without a second content model.
 */
export function buildGameBattleContent(
  options: TestContentOptions = {},
  game: GameContent = testGameContent(),
): BattleContent {
  return buildBattleContent({
    rules: game.progression.rules,
    typeChart: REAL_TYPE_CHART,
    natures: game.progression.natures as Readonly<Record<string, Nature>>,
    moves: battleMoves(),
    abilities: battleAbilities(),
    items: REAL_ITEMS,
    species: GAME_SPECIES_IDS.map(battleSpecies),
    forms: GAME_SPECIES_IDS.map(battleForm),
    ...options,
  });
}

export function battleCombatantFromInstance(
  instance: PokemonInstance,
  content: BattleContent,
): BattleCombatantInit {
  const form = content.forms[instance.formKey];
  if (form === undefined) throw new Error(`Unknown form "${instance.formKey}".`);
  return {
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
  };
}

export function battleSideFromInstances(
  instances: readonly PokemonInstance[],
  content: BattleContent,
): BattleSideInit {
  return {
    party: instances.map((instance) =>
      battleCombatantFromInstance(instance, content),
    ),
  };
}

export const GAME_BATTLE_RULES: BattleRules = TEST_RULES;
