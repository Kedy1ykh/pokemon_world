import type {
  PokedexAbilityFact,
  PokedexCatalog,
  PokedexCategory,
  PokedexEvolutionFact,
  PokedexFormFact,
  PokedexSpeciesFact,
} from '@pokeworld/application';
import {
  TEST_SPECIES_IDS,
  TEST_UNIQUE_SPECIES_IDS,
  TEST_CONTENT_VERSION,
} from './save-facts';

const BASE_STATS = { hp: 45, atk: 49, def: 49, spa: 65, spd: 65, spe: 45 };

const ABILITIES: readonly PokedexAbilityFact[] = [
  { id: 'ability-a', name: 'Ability A', hidden: false },
  { id: 'ability-b', name: 'Ability B', hidden: true },
];

interface SpeciesSeed {
  readonly id: string;
  readonly dexNumber: number;
  readonly generation: number;
  readonly category: PokedexCategory;
  readonly types: readonly PokedexSpeciesFact['types'][number][];
  readonly forms: readonly {
    readonly key: string;
    readonly label: string;
    readonly types: readonly PokedexSpeciesFact['types'][number][];
    readonly kind: PokedexFormFact['kind'];
    readonly variantFlag: boolean;
  }[];
}

const SEEDS: readonly SpeciesSeed[] = [
  {
    id: 'species-a',
    dexNumber: 1,
    generation: 1,
    category: 'ordinary',
    types: ['normal'],
    forms: [
      {
        key: 'species-a',
        label: 'Species A',
        types: ['normal'],
        kind: 'default',
        variantFlag: false,
      },
      {
        key: 'species-a-alt',
        label: 'Species A Alt',
        types: ['fire'],
        kind: 'regional',
        variantFlag: true,
      },
    ],
  },
  {
    id: 'species-b',
    dexNumber: 2,
    generation: 1,
    category: 'ordinary',
    types: ['water'],
    forms: [
      {
        key: 'species-b',
        label: 'Species B',
        types: ['water'],
        kind: 'default',
        variantFlag: false,
      },
      {
        key: 'species-b-alt',
        label: 'Species B Alt',
        types: ['ice'],
        kind: 'persistent',
        variantFlag: true,
      },
    ],
  },
  {
    id: 'species-c',
    dexNumber: 3,
    generation: 1,
    category: 'baby',
    types: ['grass'],
    forms: [
      {
        key: 'species-c',
        label: 'Species C',
        types: ['grass'],
        kind: 'default',
        variantFlag: false,
      },
    ],
  },
  {
    id: 'species-d',
    dexNumber: 4,
    generation: 2,
    category: 'ordinary',
    types: ['electric'],
    forms: [
      {
        key: 'species-d',
        label: 'Species D',
        types: ['electric'],
        kind: 'default',
        variantFlag: false,
      },
    ],
  },
  {
    id: 'species-e',
    dexNumber: 5,
    generation: 2,
    category: 'ordinary',
    types: ['fire'],
    forms: [
      {
        key: 'species-e',
        label: 'Species E',
        types: ['fire'],
        kind: 'default',
        variantFlag: false,
      },
    ],
  },
  {
    id: 'species-f',
    dexNumber: 6,
    generation: 3,
    category: 'ordinary',
    types: ['ice'],
    forms: [
      {
        key: 'species-f',
        label: 'Species F',
        types: ['ice'],
        kind: 'default',
        variantFlag: false,
      },
    ],
  },
  {
    id: 'species-g',
    dexNumber: 7,
    generation: 3,
    category: 'ordinary',
    types: ['dark'],
    forms: [
      {
        key: 'species-g',
        label: 'Species G',
        types: ['dark'],
        kind: 'default',
        variantFlag: false,
      },
    ],
  },
  {
    id: 'unique-a',
    dexNumber: 8,
    generation: 1,
    category: 'legendary',
    types: ['psychic'],
    forms: [
      {
        key: 'unique-a',
        label: 'Unique A',
        types: ['psychic'],
        kind: 'default',
        variantFlag: false,
      },
    ],
  },
  {
    id: 'unique-b',
    dexNumber: 9,
    generation: 2,
    category: 'mythical',
    types: ['dragon'],
    forms: [
      {
        key: 'unique-b',
        label: 'Unique B',
        types: ['dragon'],
        kind: 'default',
        variantFlag: false,
      },
    ],
  },
];

function nameOf(id: string): string {
  return id
    .split('-')
    .map((part) => `${part[0]!.toUpperCase()}${part.slice(1)}`)
    .join(' ');
}

function evolution(
  id: string,
  source: string,
  target: string,
  designText: string,
): PokedexEvolutionFact {
  return {
    id,
    sourceFormKey: source,
    sourceSpeciesId: source,
    sourceLabel: nameOf(source),
    targetFormKey: target,
    targetSpeciesId: target,
    targetLabel: nameOf(target),
    method: 'level-up',
    designText,
  };
}

/** A two-flag synthetic catalog aligned with the test species ids. */
export function testPokedexCatalog(): PokedexCatalog {
  const forms: Record<string, PokedexFormFact> = {};
  const species: PokedexSpeciesFact[] = [];
  for (const seed of SEEDS) {
    for (const form of seed.forms) {
      forms[form.key] = {
        key: form.key,
        speciesId: seed.id,
        label: form.label,
        types: [...form.types],
        baseStats: { ...BASE_STATS },
        abilities: ABILITIES,
        kind: form.kind,
        variantFlag: form.variantFlag,
      };
    }
    const defaultForm = forms[seed.forms[0]!.key]!;
    const evolutions =
      seed.id === 'species-a'
        ? [evolution('evo-a-b', 'species-a', 'species-b', 'level up at level 6')]
        : seed.id === 'species-b'
          ? [evolution('evo-b-d', 'species-b', 'species-d', 'level up at level 12')]
          : [];
    const preEvolutions =
      seed.id === 'species-b'
        ? [evolution('evo-a-b', 'species-a', 'species-b', 'level up at level 6')]
        : seed.id === 'species-d'
          ? [evolution('evo-b-d', 'species-b', 'species-d', 'level up at level 12')]
          : [];
    species.push({
      id: seed.id,
      dexNumber: seed.dexNumber,
      name: nameOf(seed.id),
      generation: seed.generation,
      category: seed.category,
      categories: [seed.category],
      defaultFormKey: defaultForm.key,
      formKeys: seed.forms.map((form) => form.key),
      types: [...defaultForm.types],
      baseStats: { ...defaultForm.baseStats },
      abilities: defaultForm.abilities,
      variantFlagFormKeys: seed.forms
        .filter((form) => form.variantFlag)
        .map((form) => form.key),
      evolutions,
      preEvolutions,
    });
  }
  return {
    contentVersion: TEST_CONTENT_VERSION,
    species,
    speciesById: Object.fromEntries(
      species.map((entry) => [entry.id, entry] as const),
    ),
    forms,
    variantFlagFormKeys: species.flatMap(
      (entry) => entry.variantFlagFormKeys,
    ),
    totalSpecies: species.length,
    totalVariantFlags: species.reduce(
      (count, entry) => count + entry.variantFlagFormKeys.length,
      0,
    ),
  };
}

export const TEST_POKEDEX_SPECIES_IDS = [
  ...TEST_SPECIES_IDS,
  ...TEST_UNIQUE_SPECIES_IDS,
] as const;
