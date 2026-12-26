import { describe, expect, it } from 'vitest';
import {
  POKEDEX_SPECIES_COUNT,
  countCaughtSpecies,
  dexRecordSchema,
  isPokedexComplete,
  pokemonInstanceSchema,
  uniqueSlotSchema,
  validateDexRecord,
  validatePokemonInstance,
  validateSaveState,
  validateUniqueSlot,
  type DexRecord,
  type PokemonInstance,
  type SaveContentFacts,
  type UniqueSlot,
} from '@pokeworld/core';

const facts: SaveContentFacts = {
  mapSiteIds: [],
  species: [
    {
      id: 'bulbasaur',
      defaultFormKey: 'bulbasaur',
      formKeys: ['bulbasaur'],
    },
    {
      id: 'articuno',
      defaultFormKey: 'articuno',
      formKeys: ['articuno', 'articuno-galar'],
    },
    {
      id: 'zapdos',
      defaultFormKey: 'zapdos',
      formKeys: ['zapdos', 'zapdos-galar'],
    },
    {
      id: 'moltres',
      defaultFormKey: 'moltres',
      formKeys: ['moltres', 'moltres-galar'],
    },
    {
      id: 'urshifu',
      defaultFormKey: 'urshifu',
      formKeys: ['urshifu', 'urshifu-rapid-strike'],
    },
    {
      id: 'mewtwo',
      defaultFormKey: 'mewtwo',
      formKeys: ['mewtwo', 'mewtwo-battle'],
    },
  ],
  forms: [
    { key: 'bulbasaur', speciesId: 'bulbasaur', kind: 'default' },
    { key: 'articuno', speciesId: 'articuno', kind: 'default' },
    { key: 'articuno-galar', speciesId: 'articuno', kind: 'regional' },
    { key: 'zapdos', speciesId: 'zapdos', kind: 'default' },
    { key: 'zapdos-galar', speciesId: 'zapdos', kind: 'regional' },
    { key: 'moltres', speciesId: 'moltres', kind: 'default' },
    { key: 'moltres-galar', speciesId: 'moltres', kind: 'regional' },
    { key: 'urshifu', speciesId: 'urshifu', kind: 'default' },
    {
      key: 'urshifu-rapid-strike',
      speciesId: 'urshifu',
      kind: 'persistent',
    },
    { key: 'mewtwo', speciesId: 'mewtwo', kind: 'default' },
    { key: 'mewtwo-battle', speciesId: 'mewtwo', kind: 'battle' },
  ],
  abilityIds: ['overgrow', 'pressure'],
  natureIds: ['adamant'],
  moveIds: ['tackle', 'vine-whip'],
  itemIds: ['master-ball', 'leftovers'],
  uniqueSpeciesIds: ['articuno', 'zapdos', 'moltres', 'urshifu', 'mewtwo'],
  variantFlagFormKeys: [
    'articuno-galar',
    'zapdos-galar',
    'moltres-galar',
    'urshifu-rapid-strike',
  ],
  perSaveAlternatives: [
    { baseFormKey: 'articuno', alternativeFormKey: 'articuno-galar' },
    { baseFormKey: 'zapdos', alternativeFormKey: 'zapdos-galar' },
    { baseFormKey: 'moltres', alternativeFormKey: 'moltres-galar' },
    { baseFormKey: 'urshifu', alternativeFormKey: 'urshifu-rapid-strike' },
  ],
};

function makeInstance(
  overrides: Partial<PokemonInstance> = {},
): PokemonInstance {
  return {
    id: 'instance-1',
    nickname: null,
    speciesId: 'bulbasaur',
    formKey: 'bulbasaur',
    level: 5,
    experience: 0,
    abilityId: 'overgrow',
    nature: 'adamant',
    gender: 'male',
    friendship: 70,
    currentHp: 20,
    status: 'none',
    moves: [{ moveId: 'tackle', currentPp: 35 }],
    heldItemId: null,
    evolutionCounters: { recoilDamage: 0, partySteps: 0 },
    ...overrides,
  };
}

function makeDex(
  speciesId: string,
  overrides: Partial<DexRecord> = {},
): DexRecord {
  return {
    speciesId,
    seen: true,
    caught: true,
    obtainedVariantFlags: [],
    ...overrides,
  };
}

function makeUniqueSlots(
  acquired: Record<string, string> = {},
): UniqueSlot[] {
  return facts.uniqueSpeciesIds.map((speciesId) => {
    const ownerInstanceId = acquired[speciesId];
    return ownerInstanceId === undefined
      ? { speciesId, state: 'unacquired' as const }
      : { speciesId, state: 'acquired' as const, ownerInstanceId };
  });
}

function makeState(
  instances: PokemonInstance[] = [],
  dexRecords: DexRecord[] = [],
  uniqueSlots: UniqueSlot[] = makeUniqueSlots(),
) {
  return { instances, dexRecords, uniqueSlots };
}

describe('save-facing record shapes', () => {
  it('defines instance, dex, and unique-slot schemas', () => {
    expect(pokemonInstanceSchema.parse(makeInstance())).toEqual(makeInstance());
    expect(dexRecordSchema.parse(makeDex('articuno'))).toEqual(
      makeDex('articuno'),
    );
    expect(
      uniqueSlotSchema.parse({ speciesId: 'articuno', state: 'unacquired' }),
    ).toEqual({ speciesId: 'articuno', state: 'unacquired' });
    expect(
      uniqueSlotSchema.parse({
        speciesId: 'articuno',
        state: 'acquired',
        ownerInstanceId: 'instance-1',
      }),
    ).toEqual({
      speciesId: 'articuno',
      state: 'acquired',
      ownerInstanceId: 'instance-1',
    });

    expect(
      pokemonInstanceSchema.safeParse(
        makeInstance({
          moves: Array.from({ length: 5 }, () => ({
            moveId: 'tackle',
            currentPp: 1,
          })),
        }),
      ).success,
    ).toBe(false);
    expect(
      dexRecordSchema.safeParse(
        makeDex('articuno', {
          obtainedVariantFlags: ['articuno-galar', 'articuno-galar'],
        }),
      ).success,
    ).toBe(false);
    expect(
      uniqueSlotSchema.safeParse({
        speciesId: 'articuno',
        state: 'acquired',
      }).success,
    ).toBe(false);
  });

  it('rejects a battle form persisted on an instance', () => {
    const issues = validatePokemonInstance(
      makeInstance({ speciesId: 'mewtwo', formKey: 'mewtwo-battle' }),
      facts,
    );
    expect(issues).toContainEqual(
      expect.objectContaining({ code: 'SAVE-INSTANCE-BATTLE-FORM' }),
    );
  });

  it('resolves every instance reference against content facts', () => {
    const issues = validatePokemonInstance(
      makeInstance({
        speciesId: 'missingno',
        abilityId: 'missing-ability',
        nature: 'missing-nature',
        moves: [{ moveId: 'missing-move', currentPp: 1 }],
        heldItemId: 'missing-item',
      }),
      facts,
    );
    expect(issues.map((issue) => issue.code)).toEqual(
      expect.arrayContaining([
        'SAVE-INSTANCE-SPECIES-UNKNOWN',
        'SAVE-INSTANCE-ABILITY-UNKNOWN',
        'SAVE-INSTANCE-NATURE-UNKNOWN',
        'SAVE-INSTANCE-MOVE-UNKNOWN',
        'SAVE-INSTANCE-ITEM-UNKNOWN',
      ]),
    );
  });

  it('rejects a form that does not belong to the instance species', () => {
    const issues = validatePokemonInstance(
      makeInstance({ speciesId: 'articuno', formKey: 'zapdos-galar' }),
      facts,
    );
    expect(issues.map((issue) => issue.code)).toEqual(
      expect.arrayContaining(['SAVE-INSTANCE-FORM-SPECIES']),
    );
  });

  it('limits variant flags to admitted persistent forms and rejects other species forms', () => {
    expect(
      validateDexRecord(
        makeDex('articuno', { obtainedVariantFlags: ['articuno-galar'] }),
        facts,
      ),
    ).toEqual([]);
    expect(
      validateDexRecord(
        makeDex('articuno', { obtainedVariantFlags: ['articuno'] }),
        facts,
      ).map((issue) => issue.code),
    ).toContain('SAVE-DEX-VARIANT-NOT-ADMITTED');
    expect(
      validateDexRecord(
        makeDex('articuno', { obtainedVariantFlags: ['zapdos-galar'] }),
        facts,
      ).map((issue) => issue.code),
    ).toContain('SAVE-DEX-VARIANT-SPECIES');
    expect(
      validateDexRecord(makeDex('articuno'), facts),
    ).toEqual([]);
    expect(
      validateDexRecord(makeDex('missingno'), facts).map((issue) => issue.code),
    ).toContain('SAVE-DEX-SPECIES-UNKNOWN');
  });
});

describe('Pokédex completion', () => {
  it('counts caught species, not variant flags', () => {
    const records: DexRecord[] = Array.from(
      { length: POKEDEX_SPECIES_COUNT - 1 },
      (_, index) => makeDex(`species-${index}`),
    );
    records.push(
      makeDex('articuno', {
        seen: true,
        caught: false,
        obtainedVariantFlags: ['articuno-galar'],
      }),
    );
    expect(countCaughtSpecies(records)).toBe(POKEDEX_SPECIES_COUNT - 1);
    expect(isPokedexComplete(records)).toBe(false);

    records.push(
      makeDex('articuno', {
        seen: true,
        caught: true,
        obtainedVariantFlags: ['articuno-galar'],
      }),
    );
    expect(countCaughtSpecies(records)).toBe(POKEDEX_SPECIES_COUNT);
    expect(isPokedexComplete(records)).toBe(true);
  });
});

describe('unique-slot invariants', () => {
  it('accepts one species-level slot shared by every form of a unique species', () => {
    const owner = makeInstance({
      id: 'instance-articuno',
      speciesId: 'articuno',
      formKey: 'articuno-galar',
      abilityId: 'pressure',
    });
    const state = makeState(
      [owner],
      [makeDex('articuno', { obtainedVariantFlags: ['articuno-galar'] })],
      makeUniqueSlots({ articuno: 'instance-articuno' }),
    );
    expect(validatePokemonInstance(owner, facts)).toEqual([]);
    expect(validateSaveState(state, facts)).toEqual([]);
  });

  it('rejects an acquired slot whose owning instance is missing or has the wrong species', () => {
    const missingOwner = makeState([], [], makeUniqueSlots({
      articuno: 'instance-missing',
    }));
    expect(
      validateSaveState(missingOwner, facts).map((issue) => issue.code),
    ).toContain('SAVE-UNIQUE-SLOT-OWNER-MISSING');

    const wrongOwner = makeInstance({ id: 'instance-bulbasaur' });
    const wrongSpecies = makeState(
      [wrongOwner],
      [],
      makeUniqueSlots({ articuno: 'instance-bulbasaur' }),
    );
    expect(
      validateSaveState(wrongSpecies, facts).map((issue) => issue.code),
    ).toContain('SAVE-UNIQUE-SLOT-OWNER-SPECIES');
  });

  it('requires exactly one slot for every unique species and no slot for others', () => {
    const missing = makeState(
      [],
      [],
      makeUniqueSlots().filter((slot) => slot.speciesId !== 'mewtwo'),
    );
    expect(validateSaveState(missing, facts).map((issue) => issue.code)).toContain(
      'SAVE-UNIQUE-SLOT-MISSING',
    );

    const duplicate = makeState(
      [],
      [],
      [
        ...makeUniqueSlots(),
        { speciesId: 'zapdos', state: 'unacquired' },
      ],
    );
    expect(
      validateSaveState(duplicate, facts).map((issue) => issue.code),
    ).toContain('SAVE-UNIQUE-SLOT-DUPLICATE');

    const extra = makeState(
      [],
      [],
      [
        ...makeUniqueSlots(),
        { speciesId: 'bulbasaur', state: 'unacquired' },
      ],
    );
    expect(validateSaveState(extra, facts).map((issue) => issue.code)).toContain(
      'SAVE-UNIQUE-SLOT-SPECIES-NOT-UNIQUE',
    );
  });

  it('rejects an unacquired unique slot that still has an owned instance', () => {
    const state = makeState(
      [makeInstance({ id: 'stray', speciesId: 'zapdos', formKey: 'zapdos' })],
    );
    expect(validateSaveState(state, facts).map((issue) => issue.code)).toContain(
      'SAVE-UNIQUE-SLOT-UNACQUIRED-OWNED',
    );
  });

  it('rejects a save that owns both branches of a per-save form alternative', () => {
    const base = makeInstance({
      id: 'instance-articuno',
      speciesId: 'articuno',
      formKey: 'articuno',
      abilityId: 'pressure',
    });
    const variant = makeInstance({
      id: 'instance-articuno-2',
      speciesId: 'articuno',
      formKey: 'articuno-galar',
      abilityId: 'pressure',
    });
    const state = makeState(
      [base, variant],
      [],
      makeUniqueSlots({ articuno: 'instance-articuno' }),
    );
    expect(
      validateSaveState(state, facts).map((issue) => issue.code),
    ).toContain('SAVE-ALTERNATIVE-BOTH-BRANCHES');
  });

  it('validates a single unique slot against unique-species facts', () => {
    expect(
      validateUniqueSlot(
        { speciesId: 'bulbasaur', state: 'unacquired' },
        facts,
      ).map((issue) => issue.code),
    ).toContain('SAVE-UNIQUE-SLOT-SPECIES-NOT-UNIQUE');
    expect(
      validateUniqueSlot(
        { speciesId: 'articuno', state: 'acquired', ownerInstanceId: 'owner' },
        facts,
      ),
    ).toEqual([]);
  });
});
