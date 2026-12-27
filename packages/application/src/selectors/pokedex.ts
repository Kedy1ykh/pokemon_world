import type {
  FormBaseStats,
  FormKind,
  TypeId,
} from '@pokeworld/core';
import type { MenuCatalog } from '../menu/catalog';
import type {
  PokedexAbilityFact,
  PokedexCatalog,
  PokedexCategory,
  PokedexEvolutionFact,
  PokedexSpeciesFact,
} from '../pokedex/catalog';
import type { AppState } from '../state/app-state';

export const POKEDEX_STATUS_FILTERS = [
  'all',
  'seen',
  'caught',
  'unseen',
] as const;
export type PokedexStatusFilter = (typeof POKEDEX_STATUS_FILTERS)[number];

export interface PokedexFilters {
  readonly query: string;
  readonly status: PokedexStatusFilter;
  readonly type: TypeId | 'all';
  readonly generation: number | 'all';
  readonly category: PokedexCategory | 'all';
}

export const DEFAULT_POKEDEX_FILTERS: PokedexFilters = Object.freeze({
  query: '',
  status: 'all',
  type: 'all',
  generation: 'all',
  category: 'all',
});

export interface PokedexEntryView {
  readonly id: string;
  readonly dexNumber: number;
  readonly numberLabel: string;
  readonly name: string;
  readonly generation: number;
  readonly category: PokedexCategory;
  readonly categories: readonly PokedexCategory[];
  readonly types: readonly TypeId[];
  readonly seen: boolean;
  readonly caught: boolean;
  readonly variantFlagsObtained: number;
  readonly variantFlagsTotal: number;
  readonly spriteUrl: string | null;
}

export interface PokedexIndexView {
  readonly entries: readonly PokedexEntryView[];
  /** Every species entry in the catalog. */
  readonly total: number;
  /** Entries matching the current filters. */
  readonly shown: number;
  readonly seen: number;
  readonly caught: number;
  readonly variantFlagsObtained: number;
  readonly variantFlagsTotal: number;
}

export interface PokedexFormDetailView {
  readonly key: string;
  readonly label: string;
  readonly types: readonly TypeId[];
  readonly baseStats: FormBaseStats;
  readonly abilities: readonly PokedexAbilityFact[];
  readonly kind: FormKind;
  readonly variantFlag: boolean;
  readonly obtainedVariantFlag: boolean;
  readonly spriteUrl: string | null;
}

export interface PokedexVariantFlagView {
  readonly formKey: string;
  readonly label: string;
  readonly kind: FormKind;
  readonly obtained: boolean;
}

export interface PokedexDetailView {
  readonly id: string;
  readonly dexNumber: number;
  readonly numberLabel: string;
  readonly name: string;
  readonly generation: number;
  readonly category: PokedexCategory;
  readonly seen: boolean;
  readonly caught: boolean;
  readonly types: readonly TypeId[];
  readonly baseStats: FormBaseStats;
  readonly abilities: readonly PokedexAbilityFact[];
  readonly spriteUrl: string | null;
  readonly forms: readonly PokedexFormDetailView[];
  readonly variantFlags: readonly PokedexVariantFlagView[];
  readonly evolutions: readonly PokedexEvolutionFact[];
  readonly preEvolutions: readonly PokedexEvolutionFact[];
}

export interface PokedexVariantChecklistItem {
  readonly formKey: string;
  readonly formLabel: string;
  readonly speciesId: string;
  readonly speciesName: string;
  readonly dexNumber: number;
  readonly kind: FormKind;
  readonly obtained: boolean;
}

export interface PokedexVariantChecklistView {
  readonly items: readonly PokedexVariantChecklistItem[];
  readonly obtained: number;
  readonly total: number;
}

export function pokedexNumberLabel(dexNumber: number): string {
  return `#${String(dexNumber).padStart(4, '0')}`;
}

interface DexFacts {
  readonly seen: readonly string[];
  readonly caught: readonly string[];
  readonly variantFlags: ReadonlyMap<string, readonly string[]>;
}

function dexFacts(save: AppState['save']): DexFacts {
  if (save === null) {
    return { seen: [], caught: [], variantFlags: new Map() };
  }
  const seen: string[] = [];
  const caught: string[] = [];
  const variantFlags = new Map<string, readonly string[]>();
  for (const record of save.dexRecords) {
    if (record.seen) seen.push(record.speciesId);
    if (record.caught) caught.push(record.speciesId);
    variantFlags.set(record.speciesId, record.obtainedVariantFlags);
  }
  return { seen, caught, variantFlags };
}

function obtainedVariantCount(
  recordFlags: readonly string[],
  allowed: ReadonlySet<string>,
): number {
  let count = 0;
  for (const flag of recordFlags) {
    if (allowed.has(flag)) count += 1;
  }
  return count;
}

function matchesQuery(species: PokedexSpeciesFact, query: string): boolean {
  if (query.length === 0) return true;
  // Build the pattern from a string: the architecture tokenizer scans a
  // literal "#" inside a regex as a PrivateIdentifier.
  const numeric = new RegExp('^#?(\\d+)$').exec(query);
  if (numeric !== null) {
    return species.dexNumber === Number(numeric[1]);
  }
  return species.name.toLowerCase().includes(query);
}

/**
 * The Pokédex list projection. All catalog species are present; filters only
 * narrow the visible entries, so the completion count always reads the full
 * 1,025-species roster and never counts forms separately.
 */
export function selectPokedexIndexView(
  state: Pick<AppState, 'save'>,
  catalog: PokedexCatalog,
  menu: MenuCatalog | undefined,
  filters: Partial<PokedexFilters> = {},
): PokedexIndexView {
  const active: PokedexFilters = { ...DEFAULT_POKEDEX_FILTERS, ...filters };
  const query = active.query.trim().toLowerCase();
  const facts = dexFacts(state.save);
  const seen = new Set(facts.seen);
  const caught = new Set(facts.caught);
  const allowedVariantFlags = new Set(catalog.variantFlagFormKeys);

  let variantFlagsObtained = 0;
  for (const flags of facts.variantFlags.values()) {
    variantFlagsObtained += obtainedVariantCount(flags, allowedVariantFlags);
  }

  const entries: PokedexEntryView[] = [];
  for (const species of catalog.species) {
    const recordFlags = facts.variantFlags.get(species.id) ?? [];
    const entry: PokedexEntryView = {
      id: species.id,
      dexNumber: species.dexNumber,
      numberLabel: pokedexNumberLabel(species.dexNumber),
      name: species.name,
      generation: species.generation,
      category: species.category,
      categories: species.categories,
      types: species.types,
      seen: seen.has(species.id),
      caught: caught.has(species.id),
      variantFlagsObtained: obtainedVariantCount(
        recordFlags,
        new Set(species.variantFlagFormKeys),
      ),
      variantFlagsTotal: species.variantFlagFormKeys.length,
      spriteUrl: menu?.sprites[species.defaultFormKey] ?? null,
    };
    if (!matchesQuery(species, query)) continue;
    if (active.status === 'seen' && !entry.seen) continue;
    if (active.status === 'caught' && !entry.caught) continue;
    if (active.status === 'unseen' && entry.seen) continue;
    if (active.type !== 'all' && !entry.types.includes(active.type)) continue;
    if (
      active.generation !== 'all' &&
      entry.generation !== active.generation
    ) {
      continue;
    }
    if (
      active.category !== 'all' &&
      !entry.categories.includes(active.category)
    ) {
      continue;
    }
    entries.push(entry);
  }

  return {
    entries,
    total: catalog.species.length,
    shown: entries.length,
    seen: seen.size,
    caught: caught.size,
    variantFlagsObtained,
    variantFlagsTotal: catalog.variantFlagFormKeys.length,
  };
}

/**
 * One species' detail projection: canonical identity, default-form stats and
 * abilities, the forms panel, and that species' variant-flag checklist. Seen
 * and caught are read from the save's Dex records.
 */
export function selectPokedexDetailView(
  state: Pick<AppState, 'save'>,
  catalog: PokedexCatalog,
  menu: MenuCatalog | undefined,
  speciesId: string,
): PokedexDetailView | null {
  const species = catalog.speciesById[speciesId];
  if (species === undefined) return null;
  const facts = dexFacts(state.save);
  const recordFlags = facts.variantFlags.get(species.id) ?? [];
  const obtained = new Set(recordFlags);
  const forms = species.formKeys.flatMap((formKey) => {
    const form = catalog.forms[formKey];
    if (form === undefined) return [];
    return [
      {
        key: form.key,
        label: form.label,
        types: form.types,
        baseStats: form.baseStats,
        abilities: form.abilities,
        kind: form.kind,
        variantFlag: form.variantFlag,
        obtainedVariantFlag: form.variantFlag && obtained.has(form.key),
        spriteUrl: menu?.sprites[form.key] ?? null,
      },
    ];
  });
  const variantFlags = species.variantFlagFormKeys.map((formKey) => {
    const form = catalog.forms[formKey];
    return {
      formKey,
      label: form?.label ?? formKey,
      kind: form?.kind ?? ('persistent' as const),
      obtained: obtained.has(formKey),
    };
  });
  return {
    id: species.id,
    dexNumber: species.dexNumber,
    numberLabel: pokedexNumberLabel(species.dexNumber),
    name: species.name,
    generation: species.generation,
    category: species.category,
    seen: facts.seen.includes(species.id),
    caught: facts.caught.includes(species.id),
    types: species.types,
    baseStats: species.baseStats,
    abilities: species.abilities,
    spriteUrl: menu?.sprites[species.defaultFormKey] ?? null,
    forms,
    variantFlags,
    evolutions: species.evolutions,
    preEvolutions: species.preEvolutions,
  };
}

/** The full 99-flag checklist, ordered by species dex number then form order. */
export function selectPokedexVariantChecklist(
  state: Pick<AppState, 'save'>,
  catalog: PokedexCatalog,
): PokedexVariantChecklistView {
  const facts = dexFacts(state.save);
  const items: PokedexVariantChecklistItem[] = [];
  let obtained = 0;
  for (const species of catalog.species) {
    const recordFlags = new Set(facts.variantFlags.get(species.id) ?? []);
    for (const formKey of species.variantFlagFormKeys) {
      const form = catalog.forms[formKey];
      const flagObtained = recordFlags.has(formKey);
      if (flagObtained) obtained += 1;
      items.push({
        formKey,
        formLabel: form?.label ?? formKey,
        speciesId: species.id,
        speciesName: species.name,
        dexNumber: species.dexNumber,
        kind: form?.kind ?? 'persistent',
        obtained: flagObtained,
      });
    }
  }
  return { items, obtained, total: items.length };
}
