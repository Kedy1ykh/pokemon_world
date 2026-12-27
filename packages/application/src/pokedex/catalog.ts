import type {
  EvolutionMethod,
  FormBaseStats,
  FormKind,
  SpeciesRecord,
  TypeId,
  VariantFormFact,
} from '@pokeworld/core';
import type { ContentSession } from '../index';

/** The Pokedex's category filters, derived from the canonical species flags. */
export const POKEDEX_CATEGORIES = [
  'legendary',
  'mythical',
  'ultra-beast',
  'paradox',
  'baby',
  'ordinary',
] as const;
export type PokedexCategory = (typeof POKEDEX_CATEGORIES)[number];

export interface PokedexAbilityFact {
  readonly id: string;
  readonly name: string;
  readonly hidden: boolean;
}

/** One admitted form as the species entry's forms panel shows it. */
export interface PokedexFormFact {
  readonly key: string;
  readonly speciesId: string;
  readonly label: string;
  readonly types: readonly TypeId[];
  readonly baseStats: FormBaseStats;
  readonly abilities: readonly PokedexAbilityFact[];
  readonly kind: FormKind;
  readonly variantFlag: boolean;
}

/** One canonical evolution route touching a species, for its detail view. */
export interface PokedexEvolutionFact {
  readonly id: string;
  readonly sourceFormKey: string;
  readonly sourceSpeciesId: string;
  readonly sourceLabel: string;
  readonly targetFormKey: string;
  readonly targetSpeciesId: string;
  readonly targetLabel: string;
  readonly method: EvolutionMethod;
  readonly designText: string;
}

/** One species entry; forms and evolution routes are carried for the detail. */
export interface PokedexSpeciesFact {
  readonly id: string;
  readonly dexNumber: number;
  readonly name: string;
  readonly generation: number;
  readonly category: PokedexCategory;
  readonly categories: readonly PokedexCategory[];
  readonly defaultFormKey: string;
  readonly formKeys: readonly string[];
  readonly types: readonly TypeId[];
  readonly baseStats: FormBaseStats;
  readonly abilities: readonly PokedexAbilityFact[];
  readonly variantFlagFormKeys: readonly string[];
  readonly evolutions: readonly PokedexEvolutionFact[];
  readonly preEvolutions: readonly PokedexEvolutionFact[];
}

/**
 * The Pokédex's content facts. The species list is the completion roster; the
 * forms are display facts only and never become separate completion entries.
 */
export interface PokedexCatalog {
  readonly contentVersion: string;
  readonly species: readonly PokedexSpeciesFact[];
  readonly speciesById: Readonly<Record<string, PokedexSpeciesFact>>;
  readonly forms: Readonly<Record<string, PokedexFormFact>>;
  /** Every admitted variant-flag form key, ordered by species dex number. */
  readonly variantFlagFormKeys: readonly string[];
  readonly totalSpecies: number;
  readonly totalVariantFlags: number;
}

/** Every category flag the species carries; `ordinary` when it carries none. */
export function pokedexCategoriesOf(
  species: Pick<
    SpeciesRecord,
    'isLegendary' | 'isMythical' | 'isUltraBeast' | 'isParadox' | 'isBaby'
  >,
): readonly PokedexCategory[] {
  const categories: PokedexCategory[] = [];
  if (species.isLegendary) categories.push('legendary');
  if (species.isMythical) categories.push('mythical');
  if (species.isUltraBeast) categories.push('ultra-beast');
  if (species.isParadox) categories.push('paradox');
  if (species.isBaby) categories.push('baby');
  return categories.length === 0 ? ['ordinary'] : categories;
}

/** The primary category a species displays under. */
export function pokedexCategoryOf(
  species: Pick<
    SpeciesRecord,
    'isLegendary' | 'isMythical' | 'isUltraBeast' | 'isParadox' | 'isBaby'
  >,
): PokedexCategory {
  return pokedexCategoriesOf(species)[0]!;
}

function labelFor(
  forms: Readonly<Record<string, PokedexFormFact>>,
  speciesNames: ReadonlyMap<string, string>,
  formKey: string,
  fallbackSpeciesId: string | undefined,
): string {
  const form = forms[formKey];
  if (form !== undefined) return form.label;
  if (fallbackSpeciesId !== undefined) {
    const name = speciesNames.get(fallbackSpeciesId);
    if (name !== undefined) return name;
  }
  return formKey;
}

/**
 * Build the Pokédex catalog from content. It loads only content facts; the
 * screen's sprite fallbacks come from the shared menu catalog's dex → battle →
 * placeholder resolution, so the Pokedex never invents per-species art paths.
 */
export async function loadPokedexCatalog(
  session: ContentSession,
): Promise<PokedexCatalog> {
  const [speciesRecords, formRecords, abilities, outcomes, variantForms] =
    await Promise.all([
      session.listSpecies(),
      session.listForms(),
      session.listAbilities(),
      session.listEvolutionOutcomes(),
      session.listVariantForms(),
    ]);

  const abilityNames = new Map(
    abilities.map((ability) => [ability.id, ability.name] as const),
  );
  const variantKeys = new Set(variantForms.map((variant) => variant.id));
  const speciesNames = new Map(
    speciesRecords.map((species) => [species.id, species.name] as const),
  );

  const forms: Record<string, PokedexFormFact> = {};
  for (const form of formRecords) {
    forms[form.key] = {
      key: form.key,
      speciesId: form.speciesId,
      label: form.label,
      types: [...form.types],
      baseStats: { ...form.baseStats },
      abilities: [...form.abilitySlots]
        .sort((left, right) => left.slot - right.slot)
        .map((slot) => ({
          id: slot.abilityId,
          name: abilityNames.get(slot.abilityId) ?? slot.abilityId,
          hidden: slot.hidden,
        })),
      kind: form.design.kind,
      variantFlag: variantKeys.has(form.key),
    };
  }

  const variantsBySpecies = new Map<string, VariantFormFact[]>();
  for (const variant of variantForms) {
    const list = variantsBySpecies.get(variant.speciesId) ?? [];
    list.push(variant);
    variantsBySpecies.set(variant.speciesId, list);
  }

  const evolution = (outcome: (typeof outcomes)[number]): PokedexEvolutionFact => {
    const sourceForm = forms[outcome.sourceFormKey];
    const targetForm = forms[outcome.targetFormKey];
    return {
      id: outcome.id,
      sourceFormKey: outcome.sourceFormKey,
      sourceSpeciesId: sourceForm?.speciesId ?? outcome.sourceFormKey,
      sourceLabel: labelFor(
        forms,
        speciesNames,
        outcome.sourceFormKey,
        sourceForm?.speciesId,
      ),
      targetFormKey: outcome.targetFormKey,
      targetSpeciesId: targetForm?.speciesId ?? outcome.targetFormKey,
      targetLabel: labelFor(
        forms,
        speciesNames,
        outcome.targetFormKey,
        targetForm?.speciesId,
      ),
      method: outcome.method,
      designText: outcome.designText,
    };
  };

  const species: PokedexSpeciesFact[] = [];
  const speciesById: Record<string, PokedexSpeciesFact> = {};
  const sortedSpecies = [...speciesRecords].sort(
    (left, right) => left.dexNumber - right.dexNumber,
  );
  for (const record of sortedSpecies) {
    const defaultForm = forms[record.defaultFormKey];
    if (defaultForm === undefined) continue;
    const formKeys = record.formKeys.filter(
      (formKey) => forms[formKey] !== undefined,
    );
    const formKeySet = new Set(formKeys);
    const order = new Map(formKeys.map((formKey, index) => [formKey, index]));
    const variants = [...(variantsBySpecies.get(record.id) ?? [])].sort(
      (left, right) =>
        (order.get(left.id) ?? Number.MAX_SAFE_INTEGER) -
        (order.get(right.id) ?? Number.MAX_SAFE_INTEGER),
    );
    const evolutions = outcomes
      .filter((outcome) => formKeySet.has(outcome.sourceFormKey))
      .map(evolution)
      .sort((left, right) => left.id.localeCompare(right.id));
    const preEvolutions = outcomes
      .filter((outcome) => formKeySet.has(outcome.targetFormKey))
      .map(evolution)
      .sort((left, right) => left.id.localeCompare(right.id));
    const fact: PokedexSpeciesFact = {
      id: record.id,
      dexNumber: record.dexNumber,
      name: record.name,
      generation: record.generation,
      category: pokedexCategoryOf(record),
      categories: pokedexCategoriesOf(record),
      defaultFormKey: record.defaultFormKey,
      formKeys,
      types: [...defaultForm.types],
      baseStats: { ...defaultForm.baseStats },
      abilities: defaultForm.abilities,
      variantFlagFormKeys: variants.map((variant) => variant.id),
      evolutions,
      preEvolutions,
    };
    species.push(fact);
    speciesById[record.id] = fact;
  }

  return {
    contentVersion: session.contentVersion,
    species,
    speciesById,
    forms,
    variantFlagFormKeys: species.flatMap(
      (entry) => entry.variantFlagFormKeys,
    ),
    totalSpecies: species.length,
    totalVariantFlags: variantForms.length,
  };
}
