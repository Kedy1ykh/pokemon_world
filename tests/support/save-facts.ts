import { startingMoveIds } from '@pokeworld/core';
import type {
  SaveContentFacts,
  StarterSpeciesFacts,
} from '@pokeworld/core';
import type { StarterCatalog, StarterSpeciesView } from '@pokeworld/application';

export const TEST_SPECIES_IDS = [
  'species-a',
  'species-b',
  'species-c',
  'species-d',
  'species-e',
  'species-f',
  'species-g',
] as const;
export const TEST_UNIQUE_SPECIES_IDS = ['unique-a', 'unique-b'] as const;
export const TEST_NATURE_IDS = ['adamant', 'bold', 'calm'] as const;
export const TEST_ABILITY_IDS = ['ability-a', 'ability-b'] as const;
export const TEST_MOVE_IDS = [
  'move-a',
  'move-b',
  'move-c',
  'move-d',
  'move-e',
  'move-f',
  'move-g',
] as const;
export const TEST_CONTENT_VERSION = `sha256-${'a'.repeat(64)}`;

export function starterFacts(
  speciesId: string,
  overrides: Partial<StarterSpeciesFacts> = {},
): StarterSpeciesFacts {
  return {
    speciesId,
    formKey: speciesId,
    standardAbilityIds: ['ability-a', 'ability-b'],
    growthRate: 'medium-fast',
    baseStats: { hp: 45, atk: 49, def: 49, spa: 65, spd: 65, spe: 45 },
    genderRatio: { male: 0.5, female: 0.5 },
    learnsetEntries: [
      { moveId: 'move-a', methods: { 'level-up': 1 } },
      { moveId: 'move-b', methods: { 'level-up': 1 } },
      { moveId: 'move-c', methods: { 'level-up': 5 } },
      { moveId: 'move-d', methods: { 'level-up': 6 } },
      { moveId: 'move-e', methods: { 'level-up': 1 } },
      { moveId: 'move-f', methods: { 'level-up': 1 } },
      { moveId: 'move-g', methods: { 'level-up': 3 } },
    ],
    movePpById: {
      'move-a': 35,
      'move-b': 40,
      'move-c': 15,
      'move-d': 30,
      'move-e': 25,
      'move-f': 20,
      'move-g': 10,
    },
    ...overrides,
  };
}

export function testSaveFacts(
  overrides: Partial<SaveContentFacts> = {},
): SaveContentFacts {
  const allSpeciesIds = [...TEST_SPECIES_IDS, ...TEST_UNIQUE_SPECIES_IDS];
  return {
    species: allSpeciesIds.map((id) => ({
      id,
      defaultFormKey: id,
      formKeys: [id],
    })),
    forms: allSpeciesIds.map((id) => ({
      key: id,
      speciesId: id,
      kind: 'default' as const,
    })),
    abilityIds: [...TEST_ABILITY_IDS],
    natureIds: [...TEST_NATURE_IDS],
    moveIds: [...TEST_MOVE_IDS],
    itemIds: ['poke-ball', 'potion', 'master-ball', 'leftovers'],
    uniqueSpeciesIds: [...TEST_UNIQUE_SPECIES_IDS],
    variantFlagFormKeys: [],
    perSaveAlternatives: [],
    uniqueEvolutionRoutes: [],
    itemLimits: [{ itemIds: ['master-ball'], limit: 1 }],
    mapSiteIds: [],
    starterPoolSpeciesIds: [...TEST_SPECIES_IDS],
    ...overrides,
  };
}

export function testStarterPool(): StarterSpeciesFacts[] {
  return TEST_SPECIES_IDS.map((speciesId) => starterFacts(speciesId));
}

/** A complete synthetic catalog for controller and UI tests. */
export function testStarterCatalog(): StarterCatalog {
  const speciesById: Record<string, StarterSpeciesView> = {};
  const factsById: Record<string, StarterSpeciesFacts> = {};
  for (const speciesId of TEST_SPECIES_IDS) {
    const facts = starterFacts(speciesId);
    factsById[speciesId] = facts;
    const name = speciesId
      .split('-')
      .map((part) => `${part[0]!.toUpperCase()}${part.slice(1)}`)
      .join(' ');
    const moves = startingMoveIds(facts.learnsetEntries).map((moveId) => ({
      moveId,
      name: moveId
        .split('-')
        .map((part) => `${part[0]!.toUpperCase()}${part.slice(1)}`)
        .join(' '),
      type: 'normal',
      category: 'physical',
      pp: facts.movePpById[moveId] ?? 10,
    }));
    speciesById[speciesId] = {
      speciesId,
      formKey: speciesId,
      name,
      types: ['normal'],
      baseStats: facts.baseStats,
      spriteUrl: `/content/assets/placeholders/${speciesId}.svg`,
      abilityNames: {
        'ability-a': 'Ability A',
        'ability-b': 'Ability B',
      },
      startingMoves: moves,
      evolution: {
        formKey: speciesId,
        speciesId,
        name,
        via: null,
        evolutions:
          speciesId === 'species-a'
            ? [
                {
                  formKey: 'species-a-branch',
                  speciesId: 'species-a',
                  name: 'Species A Branch',
                  via: 'level 16',
                  evolutions: [],
                },
              ]
            : [],
      },
    };
  }
  return {
    contentVersion: TEST_CONTENT_VERSION,
    natureIds: [...TEST_NATURE_IDS],
    natureNames: {
      adamant: 'Adamant',
      bold: 'Bold',
      calm: 'Calm',
    },
    poolSpeciesIds: [...TEST_SPECIES_IDS],
    speciesById,
    factsById,
    battleRules: { ivs: 31, evs: 0, startingFriendship: 70 },
    locations: {
      'test-zone': { name: 'Test Zone', levelBand: { min: 1, max: 10 } },
    },
  };
}

export function zeroRandom(): { nextUint32(): number } {
  return { nextUint32: () => 0 };
}

/** A random source that walks a fixed list and then repeats the last value. */
export function sequenceRandom(values: readonly number[]): {
  nextUint32(): number;
} {
  let index = 0;
  return {
    nextUint32: () => values[Math.min(index++, values.length - 1)] ?? 0,
  };
}
