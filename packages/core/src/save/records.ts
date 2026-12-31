import { z } from 'zod';
import type { FormKind } from '../content/records/forms';
import { moveStatusConditionSchema } from '../content/records/moves';
import { speciesIdSchema } from '../content/records/species';
import { displayNameSchema } from './naming';

/** The Pokédex completes at the 1,025th caught species, never at variant flags. */
export const POKEDEX_SPECIES_COUNT = 1025 as const;
export const UNIQUE_SPECIES_COUNT = 94 as const;
export const VARIANT_FLAG_FORM_COUNT = 99 as const;
export const PER_SAVE_ALTERNATIVE_COUNT = 4 as const;
export const DUAL_ROUTE_UNIQUE_SPECIES_COUNT = 6 as const;

const referenceIdSchema = speciesIdSchema;

export const POKEMON_GENDERS = ['male', 'female', 'genderless'] as const;
export type PokemonGender = (typeof POKEMON_GENDERS)[number];
export const pokemonGenderSchema = z.enum(POKEMON_GENDERS);

/** `none` means no status; the remaining ids are the battle status conditions. */
export const pokemonStatusSchema = z.union([
  z.literal('none'),
  moveStatusConditionSchema,
]);
export type PokemonStatus = z.infer<typeof pokemonStatusSchema>;

export const pokemonMoveSlotSchema = z.strictObject({
  moveId: referenceIdSchema,
  currentPp: z.number().int().nonnegative(),
});
export type PokemonMoveSlot = z.infer<typeof pokemonMoveSlotSchema>;

/**
 * The planned and boxed Pokémon record. A form is a state of the instance;
 * battle-only forms are derived and never appear here.
 */
export const pokemonInstanceSchema = z.strictObject({
  id: z.string().min(1),
  /** A player-chosen name; `null` means the species name is shown. */
  nickname: displayNameSchema.nullable(),
  speciesId: referenceIdSchema,
  formKey: referenceIdSchema,
  level: z.number().int().min(1).max(100),
  experience: z.number().int().nonnegative(),
  abilityId: referenceIdSchema,
  nature: referenceIdSchema,
  gender: pokemonGenderSchema,
  friendship: z.number().int().min(0).max(255),
  currentHp: z.number().int().nonnegative(),
  status: pokemonStatusSchema,
  moves: z
    .array(pokemonMoveSlotSchema)
    .max(4)
    .refine(
      (slots) => new Set(slots.map((slot) => slot.moveId)).size === slots.length,
      { message: 'A Pokémon instance cannot know the same move twice.' },
    ),
  heldItemId: referenceIdSchema.nullable(),
  evolutionCounters: z.strictObject({
    recoilDamage: z.number().int().nonnegative(),
    partySteps: z.number().int().nonnegative(),
  }),
});
export type PokemonInstance = z.infer<typeof pokemonInstanceSchema>;

export const dexRecordSchema = z.strictObject({
  speciesId: referenceIdSchema,
  seen: z.boolean(),
  caught: z.boolean(),
  obtainedVariantFlags: z
    .array(referenceIdSchema)
    .refine(
      (flags) => new Set(flags).size === flags.length,
      { message: 'Obtained variant flags must be unique.' },
    ),
});
export type DexRecord = z.infer<typeof dexRecordSchema>;

export const uniqueSlotSchema = z.discriminatedUnion('state', [
  z.strictObject({
    speciesId: referenceIdSchema,
    state: z.literal('unacquired'),
  }),
  z.strictObject({
    speciesId: referenceIdSchema,
    state: z.literal('acquired'),
    ownerInstanceId: z.string().min(1),
  }),
]);
export type UniqueSlot = z.infer<typeof uniqueSlotSchema>;

export interface SaveSpeciesFact {
  readonly id: string;
  readonly defaultFormKey: string;
  readonly formKeys: readonly string[];
}

export interface SaveFormFact {
  readonly key: string;
  readonly speciesId: string;
  readonly kind: FormKind;
}

export interface SaveFormAlternativeFact {
  readonly baseFormKey: string;
  readonly alternativeFormKey: string;
}

/** One unique species evolving into another unique species (#43 ledger chain). */
export interface SaveUniqueEvolutionRouteFact {
  readonly sourceSpeciesId: string;
  readonly targetSpeciesId: string;
}

/** One named per-save item limit (Master Ball, Kubfu Scroll, Gimmighoul Coins). */
export interface SaveItemLimitFact {
  readonly itemIds: readonly string[];
  readonly limit: number;
}

/**
 * Content facts the save-facing validators consume. Passing these explicitly
 * keeps the validators pure and free of loader, storage, or runtime state.
 */
export interface SaveContentFacts {
  readonly species: readonly SaveSpeciesFact[];
  readonly forms: readonly SaveFormFact[];
  readonly abilityIds: readonly string[];
  readonly natureIds: readonly string[];
  readonly moveIds: readonly string[];
  readonly itemIds: readonly string[];
  readonly uniqueSpeciesIds: readonly string[];
  readonly variantFlagFormKeys: readonly string[];
  readonly perSaveAlternatives: readonly SaveFormAlternativeFact[];
  /**
   * Unique-species evolution edges. When present, an acquired slot's owner may
   * be a descendant reached through an evolution chain whose unique species
   * all share the same owner instance (#43).
   */
  readonly uniqueEvolutionRoutes?: readonly SaveUniqueEvolutionRouteFact[];
  /** Named per-save item limits enforced over the Bag. */
  readonly itemLimits?: readonly SaveItemLimitFact[];
  /**
   * Every authored Map-site id (waypoints, POIs, healing points, lairs). A
   * player pin must name one of these and its site must be discovered in the
   * save's world state.
   */
  readonly mapSiteIds: readonly string[];
  /**
   * The configured starter selection (the full 312-species pool in M2; the M1
   * gate pins the 27-species subset). When present, starter rolls and the
   * rival must stay inside it.
   */
  readonly starterPoolSpeciesIds?: readonly string[];
  /**
   * Authored quest ids with their ordered beat ids. When present, saved quest
   * state must resolve (#42): unknown ids, unknown beats, and impossible
   * status/beat pairs refuse the load.
   */
  readonly quests?: readonly SaveQuestFact[];
  /**
   * Declared quest/world flags and their optional exclusive groups. When
   * present, saved flags must resolve and every exclusive group holds at
   * most one member.
   */
  readonly flags?: readonly SaveFlagFact[];
  /**
   * Authored journal discovery ids. Recording one writes its derived
   * `discovery.<id>` flag, which save validation accepts without a matching
   * declaration in flags.json.
   */
  readonly discoveryIds?: readonly string[];
}

export interface SaveQuestFact {
  readonly id: string;
  readonly beatIds: readonly string[];
}

export interface SaveFlagFact {
  readonly id: string;
  readonly owner: string;
  readonly initial: boolean;
  readonly group?: string;
}

export interface SaveValidationState {
  readonly instances: readonly PokemonInstance[];
  readonly dexRecords: readonly DexRecord[];
  readonly uniqueSlots: readonly UniqueSlot[];
}
