import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import {
  FORM_STAT_IDS,
  formRecordSchema,
  speciesRecordSchema,
  validationIssue,
  type FormDesignRule,
  type FormGenderOverrides,
  type FormRecord,
  type LearnsetRecord,
  type SpeciesRecord,
  type ValidationIssue,
} from '@pokeworld/core';
import {
  appendPath,
  compareRecordIds,
  contentJson,
  deepEqual,
  loadJsonFile,
} from './json';
import {
  createLearnsetResolver,
  type LearnsetResolver,
  type ResolvedLearnset,
} from './importLearnsets';
import { parseCsv, parseShowdownTable, type CsvRow } from './parsers';
import { compareRejections } from './rejections';
import {
  abilitiesDesignFileSchema,
  formsDesignFileSchema,
  rosterDesignFileSchema,
  typesDesignFileSchema,
  type FormsDesignFile,
  type RejectionRecord,
} from './schemas';
import { collectAllowlistIds } from './scope';
import type { UpstreamLock } from './upstream';

export const SPECIES_REQUIRED_FILES: Readonly<Record<string, readonly string[]>> = {
  pokeapi: [
    'data/v2/csv/pokemon_species.csv',
    'data/v2/csv/pokemon_species_names.csv',
    'data/v2/csv/pokemon.csv',
    'data/v2/csv/pokemon_forms.csv',
    'data/v2/csv/pokemon_form_names.csv',
    'data/v2/csv/pokemon_stats.csv',
    'data/v2/csv/pokemon_types.csv',
    'data/v2/csv/pokemon_abilities.csv',
    'data/v2/csv/abilities.csv',
    'data/v2/csv/types.csv',
  ],
  showdown: ['data/pokedex.ts'],
};

export function validateSpeciesRequiredFiles(lock: UpstreamLock): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  for (const sourceId of Object.keys(SPECIES_REQUIRED_FILES).sort(compareRecordIds)) {
    const source = lock.sources.find((candidate) => candidate.id === sourceId);
    if (!source) {
      issues.push(
        validationIssue(
          'PROVENANCE-SOURCE-MISSING',
          `upstream.lock.json.sources.${sourceId}`,
          `The upstream lock does not pin the required species source "${sourceId}".`,
          sourceId,
          undefined,
        ),
      );
      continue;
    }
    for (const relativePath of SPECIES_REQUIRED_FILES[sourceId] ?? []) {
      if (source.files[relativePath] === undefined) {
        issues.push(
          validationIssue(
            'PROVENANCE-SOURCE-MISSING',
            `upstream.lock.json.sources.${sourceId}.files.${relativePath}`,
            `The upstream lock does not pin required species source file "${sourceId}/${relativePath}".`,
            relativePath,
            undefined,
          ),
        );
      }
    }
  }
  return issues;
}

export interface SpeciesImportResult {
  issues: ValidationIssue[];
  files: Map<string, string>;
  rejections: RejectionRecord[];
  speciesCount: number;
  formCount: number;
  learnsetCount: number;
}

const GROWTH_RATE_BY_SOURCE_ID: Readonly<Record<string, string>> = {
  '1': 'slow',
  '2': 'medium-fast',
  '3': 'fast',
  '4': 'medium-slow',
  '5': 'erratic',
  '6': 'fluctuating',
};

const STAT_ID_BY_SOURCE_ID: Readonly<Record<string, keyof FormRecord['baseStats']>> = {
  '1': 'hp',
  '2': 'atk',
  '3': 'def',
  '4': 'spa',
  '5': 'spd',
  '6': 'spe',
};

/**
 * The admitted form keys are game-owned slugs. A few do not equal the PokeAPI
 * pokemon identifier or the Showdown pokedex key; those mappings are fixed
 * key aliases, not scope counts, and all other forms derive their keys by
 * stripping hyphens. The design form allowlist decides which forms exist.
 */
const POKEAPI_FORM_IDENTIFIER_BY_GAME_KEY: Readonly<Record<string, string>> = {
  'darmanitan-galar': 'darmanitan-galar-standard',
  'minior-core': 'minior-red',
};

const SHOWDOWN_FORM_KEY_BY_GAME_KEY: Readonly<Record<string, string>> = {
  'minior-core': 'minior',
  'ogerpon-wellspring-mask': 'ogerponwellspring',
  'ogerpon-hearthflame-mask': 'ogerponhearthflame',
  'ogerpon-cornerstone-mask': 'ogerponcornerstone',
  'tauros-paldea-aqua-breed': 'taurospaldeaaqua',
  'tauros-paldea-blaze-breed': 'taurospaldeablaze',
  'tauros-paldea-combat-breed': 'taurospaldeacombat',
};

function showdownFormKey(formKey: string): string {
  return SHOWDOWN_FORM_KEY_BY_GAME_KEY[formKey] ?? formKey.replaceAll('-', '');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function normalizeShowdownAbilityName(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function generationFile(family: string, generation: number): string {
  return `canonical/${family}/gen-${String(generation).padStart(2, '0')}.json`;
}

async function readPinnedFile(
  cacheDir: string,
  sourceId: string,
  relativePath: string,
  issues: ValidationIssue[],
): Promise<string | null> {
  try {
    return await readFile(path.resolve(cacheDir, sourceId, relativePath), 'utf8');
  } catch {
    issues.push(
      validationIssue(
        'PROVENANCE-CACHE-MISSING',
        `cache.${sourceId}.${relativePath}`,
        `Pinned source file "${sourceId}/${relativePath}" is missing from the snapshot cache.`,
      ),
    );
    return null;
  }
}

export async function importSpecies(
  contentDirInput: string,
  cacheDirInput: string,
): Promise<SpeciesImportResult> {
  const contentDir = path.resolve(contentDirInput);
  const cacheDir = path.resolve(cacheDirInput);
  const issues: ValidationIssue[] = [];
  const empty = (): SpeciesImportResult => ({
    issues,
    files: new Map(),
    rejections: [],
    speciesCount: 0,
    formCount: 0,
    learnsetCount: 0,
  });

  const roster = loadJsonFile({
    filePath: path.join(contentDir, 'design/roster.json'),
    location: 'design/roster.json',
    schema: rosterDesignFileSchema,
    schemaCode: 'CONTENT-SCHEMA',
    issues,
  });
  if (!roster) return empty();

  const rosterIndexById = new Map<string, number>();
  const rosterIds = collectAllowlistIds({
    label: 'species',
    designFile: 'design/roster.json',
    designDescription: 'design roster',
    entries: roster.records,
    issues,
    onEntry: (entry, index) => {
      rosterIndexById.set(entry.id, index);
    },
  });
  if (issues.length > 0) return empty();
  rosterIds.sort(compareRecordIds);

  const typesDesign = loadJsonFile({
    filePath: path.join(contentDir, 'design/types.json'),
    location: 'design/types.json',
    schema: typesDesignFileSchema,
    schemaCode: 'CONTENT-SCHEMA',
    issues,
  });
  if (!typesDesign) return empty();
  const typeAllowlist = new Set(typesDesign.records.map((entry) => entry.id));

  let abilityAllowlist: Set<string> | null = null;
  if (existsSync(path.join(contentDir, 'design/abilities.json'))) {
    const abilitiesDesign = loadJsonFile({
      filePath: path.join(contentDir, 'design/abilities.json'),
      location: 'design/abilities.json',
      schema: abilitiesDesignFileSchema,
      schemaCode: 'CONTENT-SCHEMA',
      issues,
    });
    if (!abilitiesDesign) return empty();
    abilityAllowlist = new Set(abilitiesDesign.records.map((entry) => entry.id));
  }

  let formsDesign: FormsDesignFile | null = null;
  if (existsSync(path.join(contentDir, 'design/forms.json'))) {
    formsDesign = loadJsonFile({
      filePath: path.join(contentDir, 'design/forms.json'),
      location: 'design/forms.json',
      schema: formsDesignFileSchema,
      schemaCode: 'CONTENT-SCHEMA',
      issues,
    });
    if (!formsDesign) return empty();
  }
  const alternateRulesBySpecies = new Map<string, FormDesignRule[]>();
  const defaultRuleIds = new Set<string>();
  if (formsDesign) {
    collectAllowlistIds({
      label: 'form',
      designFile: 'design/forms.json',
      designDescription: 'design form allowlist',
      entries: formsDesign.records,
      issues,
      onEntry: (rule) => {
        if (rule.kind === 'default') {
          defaultRuleIds.add(rule.id);
          return false;
        }
        const bucket = alternateRulesBySpecies.get(rule.speciesId) ?? [];
        bucket.push(rule);
        alternateRulesBySpecies.set(rule.speciesId, bucket);
      },
    });
    for (const rule of formsDesign.records) {
      if (rule.kind === 'default') {
        if (!rosterIndexById.has(rule.id) || rule.id !== rule.speciesId) {
          issues.push(
            validationIssue(
              'SCOPE-ALLOWLIST-MISSING-UPSTREAM',
              'design/forms.json.records',
              `Default form rule "${rule.id}" must match a rostered species.`,
              'a rostered species id',
              rule.id,
            ),
          );
        }
        continue;
      }
      if (!rosterIndexById.has(rule.speciesId)) {
        issues.push(
          validationIssue(
            'FORM-SPECIES-UNKNOWN',
            'design/forms.json.records',
            `Form rule "${rule.id}" names species "${rule.speciesId}" outside the design roster.`,
            'a rostered species id',
            rule.speciesId,
          ),
        );
      }
    }
    for (const rosterId of rosterIds) {
      if (!defaultRuleIds.has(rosterId)) {
        issues.push(
          validationIssue(
            'FORM-DESIGN-MISSING',
            'design/forms.json.records',
            `Form design rules have no default rule for species "${rosterId}".`,
            'one default form rule',
            rosterId,
          ),
        );
      }
    }
  }
  if (issues.length > 0) return empty();

  let learnsetResolver: LearnsetResolver | null = null;
  if (existsSync(path.join(contentDir, 'design/moves.json'))) {
    learnsetResolver = await createLearnsetResolver(contentDir, cacheDir, issues);
    if (learnsetResolver === null || issues.length > 0) return empty();
  }

  const speciesText = await readPinnedFile(
    cacheDir,
    'pokeapi',
    'data/v2/csv/pokemon_species.csv',
    issues,
  );
  const namesText = await readPinnedFile(
    cacheDir,
    'pokeapi',
    'data/v2/csv/pokemon_species_names.csv',
    issues,
  );
  const pokemonText = await readPinnedFile(
    cacheDir,
    'pokeapi',
    'data/v2/csv/pokemon.csv',
    issues,
  );
  const pokemonFormsText = await readPinnedFile(
    cacheDir,
    'pokeapi',
    'data/v2/csv/pokemon_forms.csv',
    issues,
  );
  const pokemonFormNamesText = await readPinnedFile(
    cacheDir,
    'pokeapi',
    'data/v2/csv/pokemon_form_names.csv',
    issues,
  );
  const statsText = await readPinnedFile(
    cacheDir,
    'pokeapi',
    'data/v2/csv/pokemon_stats.csv',
    issues,
  );
  const pokemonTypesText = await readPinnedFile(
    cacheDir,
    'pokeapi',
    'data/v2/csv/pokemon_types.csv',
    issues,
  );
  const pokemonAbilitiesText = await readPinnedFile(
    cacheDir,
    'pokeapi',
    'data/v2/csv/pokemon_abilities.csv',
    issues,
  );
  const abilitiesTableText = await readPinnedFile(
    cacheDir,
    'pokeapi',
    'data/v2/csv/abilities.csv',
    issues,
  );
  const typesTableText = await readPinnedFile(
    cacheDir,
    'pokeapi',
    'data/v2/csv/types.csv',
    issues,
  );
  const pokedexText = await readPinnedFile(
    cacheDir,
    'showdown',
    'data/pokedex.ts',
    issues,
  );
  if (
    speciesText === null ||
    namesText === null ||
    pokemonText === null ||
    pokemonFormsText === null ||
    pokemonFormNamesText === null ||
    statsText === null ||
    pokemonTypesText === null ||
    pokemonAbilitiesText === null ||
    abilitiesTableText === null ||
    typesTableText === null ||
    pokedexText === null
  ) {
    return empty();
  }

  const typeIdentifierById = new Map<string, string>();
  parseCsv(typesTableText).forEach((row) => {
    if (row.id && row.identifier) typeIdentifierById.set(row.id, row.identifier);
  });
  const abilityIdentifierById = new Map<string, string>();
  parseCsv(abilitiesTableText).forEach((row) => {
    if (row.id && row.identifier) abilityIdentifierById.set(row.id, row.identifier);
  });

  const speciesRows: CsvRow[] = parseCsv(speciesText);
  const speciesByIdentifier = new Map<string, CsvRow>();
  const speciesById = new Map<string, CsvRow>();
  speciesRows.forEach((row, index) => {
    const identifier = row.identifier;
    const numericId = row.id;
    if (!identifier || !numericId || !/^\d+$/.test(numericId)) {
      issues.push(
        validationIssue(
          'UPSTREAM-SCHEMA',
          `cache.pokeapi.data/v2/csv/pokemon_species.csv[${index}]`,
          'PokeAPI species row needs a numeric id and an identifier.',
        ),
      );
      return;
    }
    if (speciesByIdentifier.has(identifier) || speciesById.has(numericId)) {
      issues.push(
        validationIssue(
          'UPSTREAM-SCHEMA',
          `cache.pokeapi.data/v2/csv/pokemon_species.csv[${index}]`,
          `Duplicate PokeAPI species "${identifier}".`,
        ),
      );
      return;
    }
    speciesByIdentifier.set(identifier, row);
    speciesById.set(numericId, row);
  });

  const nameBySpeciesId = new Map<string, string>();
  parseCsv(namesText).forEach((row, index) => {
    if (row.local_language_id !== '9') return;
    const speciesId = row.pokemon_species_id;
    const name = row.name;
    if (!speciesId || !name) {
      issues.push(
        validationIssue(
          'UPSTREAM-SCHEMA',
          `cache.pokeapi.data/v2/csv/pokemon_species_names.csv[${index}]`,
          'PokeAPI species name row needs a species id and a name.',
        ),
      );
      return;
    }
    if (nameBySpeciesId.has(speciesId)) {
      issues.push(
        validationIssue(
          'UPSTREAM-SCHEMA',
          `cache.pokeapi.data/v2/csv/pokemon_species_names.csv[${index}]`,
          `Duplicate English name for PokeAPI species id ${speciesId}.`,
        ),
      );
      return;
    }
    nameBySpeciesId.set(speciesId, name);
  });

  const defaultPokemonBySpeciesId = new Map<string, CsvRow>();
  const pokemonByIdentifier = new Map<string, CsvRow>();
  parseCsv(pokemonText).forEach((row, index) => {
    const speciesId = row.species_id;
    const numericId = row.id;
    const identifier = row.identifier;
    if (!speciesId || !numericId || !/^\d+$/.test(numericId) || !identifier) {
      issues.push(
        validationIssue(
          'UPSTREAM-SCHEMA',
          `cache.pokeapi.data/v2/csv/pokemon.csv[${index}]`,
          'PokeAPI pokemon row needs a numeric id, a species id, and an identifier.',
        ),
      );
      return;
    }
    if (pokemonByIdentifier.has(identifier)) {
      issues.push(
        validationIssue(
          'UPSTREAM-SCHEMA',
          `cache.pokeapi.data/v2/csv/pokemon.csv[${index}]`,
          `Duplicate PokeAPI pokemon "${identifier}".`,
        ),
      );
      return;
    }
    pokemonByIdentifier.set(identifier, row);
    if (row.is_default !== '1') return;
    if (defaultPokemonBySpeciesId.has(speciesId)) {
      issues.push(
        validationIssue(
          'UPSTREAM-SCHEMA',
          `cache.pokeapi.data/v2/csv/pokemon.csv[${index}]`,
          `PokeAPI species ${speciesId} has more than one default pokemon row.`,
        ),
      );
      return;
    }
    defaultPokemonBySpeciesId.set(speciesId, row);
  });

  const statsByPokemonId = new Map<string, Map<string, number>>();
  parseCsv(statsText).forEach((row, index) => {
    const pokemonId = row.pokemon_id;
    const statId = row.stat_id;
    const value = Number(row.base_stat);
    if (!pokemonId || !statId || !Number.isInteger(value)) {
      issues.push(
        validationIssue(
          'UPSTREAM-SCHEMA',
          `cache.pokeapi.data/v2/csv/pokemon_stats.csv[${index}]`,
          'PokeAPI stat row needs a pokemon id, a stat id, and an integer base stat.',
        ),
      );
      return;
    }
    const bucket = statsByPokemonId.get(pokemonId) ?? new Map<string, number>();
    bucket.set(statId, value);
    statsByPokemonId.set(pokemonId, bucket);
  });

  const typesByPokemonId = new Map<string, CsvRow[]>();
  parseCsv(pokemonTypesText).forEach((row) => {
    if (!row.pokemon_id) return;
    const bucket = typesByPokemonId.get(row.pokemon_id) ?? [];
    bucket.push(row);
    typesByPokemonId.set(row.pokemon_id, bucket);
  });

  const abilitiesByPokemonId = new Map<string, CsvRow[]>();
  parseCsv(pokemonAbilitiesText).forEach((row) => {
    if (!row.pokemon_id) return;
    const bucket = abilitiesByPokemonId.get(row.pokemon_id) ?? [];
    bucket.push(row);
    abilitiesByPokemonId.set(row.pokemon_id, bucket);
  });

  let pokedexTable: unknown;
  try {
    pokedexTable = parseShowdownTable(pokedexText, 'Pokedex');
  } catch (error) {
    issues.push(
      validationIssue(
        'UPSTREAM-SCHEMA',
        'cache.showdown.data/pokedex.ts',
        `Pinned Showdown pokedex cannot be parsed: ${error instanceof Error ? error.message : String(error)}`,
      ),
    );
    return empty();
  }
  if (!isRecord(pokedexTable)) {
    issues.push(
      validationIssue(
        'UPSTREAM-SCHEMA',
        'cache.showdown.data/pokedex.ts',
        'Pinned Showdown pokedex table is not an object.',
      ),
    );
    return empty();
  }

  const formNameByPokemonFormId = new Map<string, string>();
  parseCsv(pokemonFormNamesText).forEach((row, index) => {
    if (row.local_language_id !== '9') return;
    const formId = row.pokemon_form_id;
    const formName = row.form_name;
    if (!formId) {
      issues.push(
        validationIssue(
          'UPSTREAM-SCHEMA',
          `cache.pokeapi.data/v2/csv/pokemon_form_names.csv[${index}]`,
          'PokeAPI form name row needs a form id.',
        ),
      );
      return;
    }
    if (!formName) return;
    if (formNameByPokemonFormId.has(formId)) {
      issues.push(
        validationIssue(
          'UPSTREAM-SCHEMA',
          `cache.pokeapi.data/v2/csv/pokemon_form_names.csv[${index}]`,
          `Duplicate English name for PokeAPI form id ${formId}.`,
        ),
      );
      return;
    }
    formNameByPokemonFormId.set(formId, formName);
  });

  const formNameByPokemonId = new Map<string, string>();
  parseCsv(pokemonFormsText).forEach((row, index) => {
    const formId = row.id;
    const pokemonId = row.pokemon_id;
    if (!formId || !pokemonId) {
      issues.push(
        validationIssue(
          'UPSTREAM-SCHEMA',
          `cache.pokeapi.data/v2/csv/pokemon_forms.csv[${index}]`,
          'PokeAPI form row needs a form id and a pokemon id.',
        ),
      );
      return;
    }
    const formName = formNameByPokemonFormId.get(formId);
    if (formName !== undefined && !formNameByPokemonId.has(pokemonId)) {
      formNameByPokemonId.set(pokemonId, formName);
    }
  });

  const abilityIdByNormalizedName = new Map<string, string>();
  for (const id of abilityAllowlist ?? []) {
    abilityIdByNormalizedName.set(normalizeShowdownAbilityName(id), id);
  }

  const formLocation = (formKey: string, generation: number): string =>
    `canonical/forms/gen-${String(generation).padStart(2, '0')}.json.records.${formKey}`;

  const learnsetsByGeneration = new Map<number, Record<string, LearnsetRecord>>();
  const learnsetCrosswalk: Record<string, unknown> = {};
  const registerLearnset = (
    formGeneration: number,
    resolved: ResolvedLearnset,
  ): void => {
    const record = resolved.record;
    const bucket = learnsetsByGeneration.get(formGeneration) ?? {};
    const existing = bucket[record.id];
    if (existing !== undefined) {
      if (!deepEqual(existing, record)) {
        issues.push(
          validationIssue(
            'LEARNSET-ID-COLLISION',
            `canonical/learnsets/gen-${String(formGeneration).padStart(2, '0')}.json.records.${record.id}`,
            `Learnset id "${record.id}" resolves to conflicting content.`,
            'one resolved learnset per id',
            record.id,
          ),
        );
      }
      return;
    }
    bucket[record.id] = record;
    learnsetsByGeneration.set(formGeneration, bucket);
    learnsetCrosswalk[record.id] = { showdown: resolved.sourceKey };
  };

  const statsForPokemon = (pokemonId: string): Record<string, number> | null => {
    const statRows = statsByPokemonId.get(pokemonId);
    if (!statRows) return null;
    const baseStats: Record<string, number> = {};
    for (const [statId, statKey] of Object.entries(STAT_ID_BY_SOURCE_ID)) {
      const value = statRows.get(statId);
      if (value === undefined) return null;
      baseStats[statKey] = value;
    }
    return baseStats;
  };

  const typesForPokemon = (
    pokemonId: string,
    locationPrefix: string,
    subject: string,
  ): string[] | null => {
    const rawTypes = [...(typesByPokemonId.get(pokemonId) ?? [])].sort(
      (left, right) => Number(left.slot) - Number(right.slot),
    );
    const types: string[] = [];
    let valid = true;
    for (const typeRow of rawTypes) {
      const typeIdentifier = typeIdentifierById.get(typeRow.type_id ?? '');
      if (typeIdentifier === undefined) {
        issues.push(
          validationIssue(
            'UPSTREAM-SCHEMA',
            `cache.pokeapi.data/v2/csv/pokemon_types.csv.${subject}`,
            `PokeAPI pokemon "${subject}" references unknown type id "${typeRow.type_id}".`,
          ),
        );
        valid = false;
        continue;
      }
      if (!typeAllowlist.has(typeIdentifier)) {
        issues.push(
          validationIssue(
            'FORM-TYPE-UNKNOWN',
            `${locationPrefix}.types`,
            `Form "${subject}" uses type "${typeIdentifier}" which is not in the design type allowlist.`,
            'an allowed type id',
            typeIdentifier,
          ),
        );
        valid = false;
        continue;
      }
      types.push(typeIdentifier);
    }
    if (types.length === 0) {
      issues.push(
        validationIssue(
          'UPSTREAM-SCHEMA',
          `cache.pokeapi.data/v2/csv/pokemon_types.csv.${subject}`,
          `PokeAPI pokemon "${subject}" has no types.`,
        ),
      );
      return null;
    }
    return valid ? types : null;
  };

  const abilitySlotsForPokemon = (
    pokemonId: string,
    locationPrefix: string,
    subject: string,
  ): FormRecord['abilitySlots'] | null => {
    const rawAbilities = [...(abilitiesByPokemonId.get(pokemonId) ?? [])].sort(
      (left, right) => Number(left.slot) - Number(right.slot),
    );
    const abilitySlots: FormRecord['abilitySlots'] = [];
    let valid = true;
    for (const abilityRow of rawAbilities) {
      const abilityIdentifier = abilityIdentifierById.get(abilityRow.ability_id ?? '');
      if (abilityIdentifier === undefined) {
        issues.push(
          validationIssue(
            'UPSTREAM-SCHEMA',
            `cache.pokeapi.data/v2/csv/pokemon_abilities.csv.${subject}`,
            `PokeAPI pokemon "${subject}" references unknown ability id "${abilityRow.ability_id}".`,
          ),
        );
        valid = false;
        continue;
      }
      if (abilityAllowlist && !abilityAllowlist.has(abilityIdentifier)) {
        issues.push(
          validationIssue(
            'FORM-ABILITY-UNKNOWN',
            `${locationPrefix}.abilitySlots`,
            `Form "${subject}" uses ability "${abilityIdentifier}" which is not in the design ability allowlist.`,
            'an allowed ability id',
            abilityIdentifier,
          ),
        );
        valid = false;
        continue;
      }
      abilitySlots.push({
        slot: Number(abilityRow.slot),
        abilityId: abilityIdentifier,
        hidden: abilityRow.is_hidden === '1',
      });
    }
    if (abilitySlots.length === 0) {
      issues.push(
        validationIssue(
          'UPSTREAM-SCHEMA',
          `cache.pokeapi.data/v2/csv/pokemon_abilities.csv.${subject}`,
          `PokeAPI pokemon "${subject}" has no abilities.`,
        ),
      );
      return null;
    }
    return valid ? abilitySlots : null;
  };

  const showdownFormFacts = (
    entry: Record<string, unknown>,
    locationPrefix: string,
    formKey: string,
  ):
    | {
        types: string[];
        baseStats: Record<string, number>;
        abilitySlots: FormRecord['abilitySlots'];
        weightKg: number;
      }
    | null => {
    if (
      !Array.isArray(entry.types) ||
      entry.types.some((type) => typeof type !== 'string') ||
      entry.types.length === 0
    ) {
      issues.push(
        validationIssue(
          'UPSTREAM-SCHEMA',
          `cache.showdown.data/pokedex.ts[${showdownFormKey(formKey)}].types`,
          `Showdown form "${formKey}" needs a non-empty list of type names.`,
        ),
      );
      return null;
    }
    const types: string[] = [];
    for (const rawType of entry.types as string[]) {
      const typeIdentifier = rawType.toLowerCase();
      if (!typeAllowlist.has(typeIdentifier)) {
        issues.push(
          validationIssue(
            'FORM-TYPE-UNKNOWN',
            `${locationPrefix}.types`,
            `Form "${formKey}" uses Showdown type "${rawType}" which is not in the design type allowlist.`,
            'an allowed type id',
            rawType,
          ),
        );
        return null;
      }
      types.push(typeIdentifier);
    }

    if (!isRecord(entry.baseStats)) {
      issues.push(
        validationIssue(
          'UPSTREAM-SCHEMA',
          `cache.showdown.data/pokedex.ts[${showdownFormKey(formKey)}].baseStats`,
          `Showdown form "${formKey}" needs a baseStats object.`,
        ),
      );
      return null;
    }
    const baseStats: Record<string, number> = {};
    for (const statId of FORM_STAT_IDS) {
      const value = entry.baseStats[statId];
      if (typeof value !== 'number' || !Number.isInteger(value) || value <= 0) {
        issues.push(
          validationIssue(
            'UPSTREAM-SCHEMA',
            `cache.showdown.data/pokedex.ts[${showdownFormKey(formKey)}].baseStats.${statId}`,
            `Showdown form "${formKey}" needs a positive integer ${statId} base stat.`,
          ),
        );
        return null;
      }
      baseStats[statId] = value;
    }

    if (!isRecord(entry.abilities)) {
      issues.push(
        validationIssue(
          'UPSTREAM-SCHEMA',
          `cache.showdown.data/pokedex.ts[${showdownFormKey(formKey)}].abilities`,
          `Showdown form "${formKey}" needs an abilities object.`,
        ),
      );
      return null;
    }
    const rawAbilities = entry.abilities;
    const abilityEntries = Object.keys(rawAbilities)
      .sort(compareRecordIds)
      .map((key) => {
        const name = rawAbilities[key];
        if (typeof name !== 'string') return null;
        const abilityId = abilityIdByNormalizedName.get(
          normalizeShowdownAbilityName(name),
        );
        if (abilityId === undefined) {
          issues.push(
            validationIssue(
              'FORM-ABILITY-UNKNOWN',
              `${locationPrefix}.abilitySlots`,
              `Showdown form "${formKey}" uses ability "${name}" which is not in the design ability allowlist.`,
              'an allowed ability id',
              name,
            ),
          );
        }
        return { key, abilityId };
      });
    if (abilityEntries.some((entry) => entry === null || entry.abilityId === undefined)) {
      return null;
    }
    const resolved = abilityEntries.filter(
      (entry): entry is { key: string; abilityId: string } => entry !== null,
    );
    const normal = resolved.filter((entry) => entry.key !== 'H');
    const hidden = resolved.filter((entry) => entry.key === 'H');
    if (normal.length === 0 || hidden.length > 1) {
      issues.push(
        validationIssue(
          'UPSTREAM-SCHEMA',
          `cache.showdown.data/pokedex.ts[${showdownFormKey(formKey)}].abilities`,
          `Showdown form "${formKey}" needs at least one normal ability and at most one hidden ability.`,
        ),
      );
      return null;
    }
    const abilitySlots: FormRecord['abilitySlots'] = [
      ...normal.map((entry, index) => ({
        slot: index + 1,
        abilityId: entry.abilityId,
        hidden: false,
      })),
      ...hidden.map((entry) => ({
        slot: normal.length + 1,
        abilityId: entry.abilityId,
        hidden: true,
      })),
    ];

    const weightKg = entry.weightkg;
    if (typeof weightKg !== 'number' || !Number.isFinite(weightKg) || weightKg <= 0) {
      issues.push(
        validationIssue(
          'UPSTREAM-SCHEMA',
          `cache.showdown.data/pokedex.ts[${showdownFormKey(formKey)}].weightkg`,
          `Showdown form "${formKey}" needs a positive numeric weight.`,
          'a positive number',
          weightKg,
        ),
      );
      return null;
    }
    return { types, baseStats, abilitySlots, weightKg };
  };

  const genderOverridesFor = (
    defaultPokemon: CsvRow,
    defaultFacts: {
      types: readonly string[];
      baseStats: Record<string, number>;
      abilitySlots: FormRecord['abilitySlots'];
    },
    generation: number,
    speciesId: string,
  ): FormGenderOverrides | undefined => {
    const identifier = defaultPokemon.identifier ?? '';
    if (!identifier.endsWith('-male')) return undefined;
    const femaleIdentifier = `${identifier.slice(0, -'-male'.length)}-female`;
    const femalePokemon = pokemonByIdentifier.get(femaleIdentifier);
    if (!femalePokemon || femalePokemon.species_id !== defaultPokemon.species_id) {
      return undefined;
    }
    const locationPrefix = `${formLocation(speciesId, generation)}.genderOverrides.female`;
    const femaleStats = statsForPokemon(femalePokemon.id!);
    const femaleTypes = typesForPokemon(
      femalePokemon.id!,
      locationPrefix,
      femaleIdentifier,
    );
    const femaleAbilities = abilitySlotsForPokemon(
      femalePokemon.id!,
      locationPrefix,
      femaleIdentifier,
    );
    if (femaleStats === null || femaleTypes === null || femaleAbilities === null) {
      return undefined;
    }
    const override: {
      types?: FormRecord['types'];
      baseStats?: FormRecord['baseStats'];
      abilitySlots?: FormRecord['abilitySlots'];
    } = {};
    let changed = false;
    if (JSON.stringify(femaleTypes) !== JSON.stringify(defaultFacts.types)) {
      override.types = femaleTypes as FormRecord['types'];
      changed = true;
    }
    if (JSON.stringify(femaleStats) !== JSON.stringify(defaultFacts.baseStats)) {
      override.baseStats = femaleStats as FormRecord['baseStats'];
      changed = true;
    }
    if (
      JSON.stringify(femaleAbilities) !== JSON.stringify(defaultFacts.abilitySlots)
    ) {
      override.abilitySlots = femaleAbilities;
      changed = true;
    }
    if (!changed) return undefined;
    return { female: override };
  };

  const speciesByGeneration = new Map<number, Record<string, SpeciesRecord>>();
  const formsByGeneration = new Map<number, Record<string, FormRecord>>();
  const speciesCrosswalk: Record<string, unknown> = {};
  const formsCrosswalk: Record<string, unknown> = {};

  for (const id of rosterIds) {
    const rosterIndex = rosterIndexById.get(id)!;
    const rosterLocation = `design/roster.json.records[${rosterIndex}].id`;
    const alternateRules = alternateRulesBySpecies.get(id) ?? [];
    const row = speciesByIdentifier.get(id);
    if (!row) {
      issues.push(
        validationIssue(
          'SCOPE-ALLOWLIST-MISSING-UPSTREAM',
          rosterLocation,
          `Allowed species "${id}" is missing from the PokeAPI species table.`,
          'a pinned PokeAPI species',
          id,
        ),
      );
      continue;
    }
    const dexNumber = Number(row.id);
    const generation = Number(row.generation_id);
    const name = nameBySpeciesId.get(row.id!);
    if (name === undefined) {
      issues.push(
        validationIssue(
          'UPSTREAM-SCHEMA',
          'cache.pokeapi.data/v2/csv/pokemon_species_names.csv',
          `PokeAPI has no English name for species id ${row.id}.`,
          'an English species name',
          undefined,
        ),
      );
      continue;
    }
    if (!Number.isInteger(generation) || generation < 1 || generation > 9) {
      issues.push(
        validationIssue(
          'UPSTREAM-SCHEMA',
          `cache.pokeapi.data/v2/csv/pokemon_species.csv.${id}.generation_id`,
          `PokeAPI species "${id}" has an out-of-range generation.`,
          '1..9',
          row.generation_id,
        ),
      );
      continue;
    }
    const defaultPokemon = defaultPokemonBySpeciesId.get(row.id!);
    if (!defaultPokemon) {
      issues.push(
        validationIssue(
          'UPSTREAM-SCHEMA',
          'cache.pokeapi.data/v2/csv/pokemon.csv',
          `PokeAPI species "${id}" has no default pokemon row.`,
          'one default pokemon row',
          undefined,
        ),
      );
      continue;
    }
    const showdownKey = id.replaceAll('-', '');
    const showdownEntry = pokedexTable[showdownKey];
    if (!isRecord(showdownEntry) || typeof showdownEntry.name !== 'string') {
      issues.push(
        validationIssue(
          'UPSTREAM-SCHEMA',
          `cache.showdown.data/pokedex.ts[${showdownKey}]`,
          `Pinned Showdown pokedex has no named entry for species "${id}".`,
          'a named pokedex entry',
          showdownKey,
        ),
      );
      continue;
    }

    const growthRate = GROWTH_RATE_BY_SOURCE_ID[row.growth_rate_id ?? ''];
    if (growthRate === undefined) {
      issues.push(
        validationIssue(
          'UPSTREAM-SCHEMA',
          `cache.pokeapi.data/v2/csv/pokemon_species.csv.${id}.growth_rate_id`,
          `PokeAPI species "${id}" has an unknown growth rate id.`,
          Object.keys(GROWTH_RATE_BY_SOURCE_ID),
          row.growth_rate_id,
        ),
      );
      continue;
    }
    const genderRate = Number(row.gender_rate);
    if (!Number.isInteger(genderRate) || genderRate < -1 || genderRate > 8) {
      issues.push(
        validationIssue(
          'UPSTREAM-SCHEMA',
          `cache.pokeapi.data/v2/csv/pokemon_species.csv.${id}.gender_rate`,
          `PokeAPI species "${id}" has an out-of-range gender rate.`,
          '-1..8',
          row.gender_rate,
        ),
      );
      continue;
    }
    const genderRatio =
      genderRate === -1
        ? null
        : { male: (8 - genderRate) / 8, female: genderRate / 8 };

    const baseExperience = Number(defaultPokemon.base_experience);
    const weight = Number(defaultPokemon.weight);
    const catchRate = Number(row.capture_rate);
    const baseFriendship = Number(row.base_happiness);
    if (!Number.isInteger(baseExperience) || !Number.isInteger(catchRate) || !Number.isInteger(baseFriendship)) {
      issues.push(
        validationIssue(
          'UPSTREAM-SCHEMA',
          `cache.pokeapi.data/v2/csv/pokemon.csv.${id}`,
          `PokeAPI species "${id}" needs integer experience, catch rate, and friendship facts.`,
        ),
      );
      continue;
    }
    if (!Number.isFinite(weight)) {
      issues.push(
        validationIssue(
          'UPSTREAM-SCHEMA',
          `cache.pokeapi.data/v2/csv/pokemon.csv.${id}.weight`,
          `PokeAPI species "${id}" has a non-numeric weight.`,
          'a number',
          defaultPokemon.weight,
        ),
      );
      continue;
    }

    const statRows = statsByPokemonId.get(defaultPokemon.id!);
    const baseStats: Record<string, number> = {};
    let statsComplete = statRows !== undefined;
    if (statRows) {
      for (const [statId, statIdKey] of Object.entries(STAT_ID_BY_SOURCE_ID)) {
        const value = statRows.get(statId);
        if (value === undefined) {
          statsComplete = false;
          break;
        }
        baseStats[statIdKey] = value;
      }
    }
    if (!statsComplete || statRows === undefined) {
      issues.push(
        validationIssue(
          'UPSTREAM-SCHEMA',
          `cache.pokeapi.data/v2/csv/pokemon_stats.csv.${id}`,
          `PokeAPI default pokemon for species "${id}" is missing one of the six base stats.`,
        ),
      );
      continue;
    }

    const rawTypes = [...(typesByPokemonId.get(defaultPokemon.id!) ?? [])].sort(
      (left, right) => Number(left.slot) - Number(right.slot),
    );
    const types: string[] = [];
    let referencesValid = true;
    for (const typeRow of rawTypes) {
      const typeIdentifier = typeIdentifierById.get(typeRow.type_id ?? '');
      if (typeIdentifier === undefined) {
        issues.push(
          validationIssue(
            'UPSTREAM-SCHEMA',
            `cache.pokeapi.data/v2/csv/pokemon_types.csv.${id}`,
            `PokeAPI species "${id}" references unknown type id "${typeRow.type_id}".`,
          ),
        );
        referencesValid = false;
        continue;
      }
      if (!typeAllowlist.has(typeIdentifier)) {
        issues.push(
          validationIssue(
            'FORM-TYPE-UNKNOWN',
            `canonical/forms/gen-${String(generation).padStart(2, '0')}.json.records.${id}.types`,
            `Species "${id}" uses type "${typeIdentifier}" which is not in the design type allowlist.`,
            'an allowed type id',
            typeIdentifier,
          ),
        );
        referencesValid = false;
        continue;
      }
      types.push(typeIdentifier);
    }
    if (types.length === 0) {
      issues.push(
        validationIssue(
          'UPSTREAM-SCHEMA',
          `cache.pokeapi.data/v2/csv/pokemon_types.csv.${id}`,
          `PokeAPI default pokemon for species "${id}" has no types.`,
        ),
      );
      continue;
    }

    const rawAbilities = [...(abilitiesByPokemonId.get(defaultPokemon.id!) ?? [])].sort(
      (left, right) => Number(left.slot) - Number(right.slot),
    );
    const abilitySlots: FormRecord['abilitySlots'] = [];
    for (const abilityRow of rawAbilities) {
      const abilityIdentifier = abilityIdentifierById.get(abilityRow.ability_id ?? '');
      if (abilityIdentifier === undefined) {
        issues.push(
          validationIssue(
            'UPSTREAM-SCHEMA',
            `cache.pokeapi.data/v2/csv/pokemon_abilities.csv.${id}`,
            `PokeAPI species "${id}" references unknown ability id "${abilityRow.ability_id}".`,
          ),
        );
        referencesValid = false;
        continue;
      }
      if (abilityAllowlist && !abilityAllowlist.has(abilityIdentifier)) {
        issues.push(
          validationIssue(
            'FORM-ABILITY-UNKNOWN',
            `canonical/forms/gen-${String(generation).padStart(2, '0')}.json.records.${id}.abilitySlots`,
            `Species "${id}" uses ability "${abilityIdentifier}" which is not in the design ability allowlist.`,
            'an allowed ability id',
            abilityIdentifier,
          ),
        );
        referencesValid = false;
        continue;
      }
      abilitySlots.push({
        slot: Number(abilityRow.slot),
        abilityId: abilityIdentifier,
        hidden: abilityRow.is_hidden === '1',
      });
    }
    if (abilitySlots.length === 0) {
      issues.push(
        validationIssue(
          'UPSTREAM-SCHEMA',
          `cache.pokeapi.data/v2/csv/pokemon_abilities.csv.${id}`,
          `PokeAPI default pokemon for species "${id}" has no abilities.`,
        ),
      );
      continue;
    }
    if (!referencesValid) continue;

    const speciesLocation = generationFile('species', generation);
    const speciesRecord = {
      id,
      dexNumber,
      name,
      generation,
      isLegendary: row.is_legendary === '1',
      isMythical: row.is_mythical === '1',
      isUltraBeast: false,
      isParadox: false,
      isBaby: row.is_baby === '1',
      growthRate,
      baseExperience,
      catchRate,
      baseFriendship,
      genderRatio,
      defaultFormKey: id,
      formKeys: [id, ...alternateRules.map((rule) => rule.id)],
    };
    const parsedSpecies = speciesRecordSchema.safeParse(speciesRecord);
    if (!parsedSpecies.success) {
      for (const issue of parsedSpecies.error.issues) {
        issues.push(
          validationIssue(
            'CONTENT-SCHEMA',
            appendPath(`${speciesLocation}.records.${id}`, issue.path),
            issue.message,
          ),
        );
      }
      continue;
    }

    const formsLocation = generationFile('forms', generation);
    const genderOverrides = genderOverridesFor(
      defaultPokemon,
      { types, baseStats, abilitySlots },
      generation,
      id,
    );
    const resolvedFormLearnset =
      learnsetResolver === null
        ? null
        : learnsetResolver.resolveForm({
            formKey: id,
            speciesId: id,
            showdownKey,
            defaultShowdownKey: showdownKey,
          });
    if (learnsetResolver !== null && resolvedFormLearnset === null) continue;
    let mergedGenderOverrides: FormGenderOverrides | undefined = genderOverrides;
    if (resolvedFormLearnset?.female !== undefined) {
      mergedGenderOverrides = {
        ...(mergedGenderOverrides ?? {}),
        female: {
          ...(mergedGenderOverrides?.female ?? {}),
          learnsetId: resolvedFormLearnset.female.record.id,
        },
      };
    }
    const formRecord = {
      key: id,
      speciesId: id,
      label: name,
      types,
      baseStats,
      abilitySlots,
      weightKg: weight / 10,
      ...(mergedGenderOverrides === undefined
        ? {}
        : { genderOverrides: mergedGenderOverrides }),
      ...(resolvedFormLearnset === null
        ? {}
        : { learnsetId: resolvedFormLearnset.learnset.record.id }),
      assetKeys: {
        battle: `battle:${id}`,
        dex: `dex:${id}`,
        overworld: `overworld:${id}`,
      },
    };
    const parsedForm = formRecordSchema.safeParse(formRecord);
    if (!parsedForm.success) {
      for (const issue of parsedForm.error.issues) {
        issues.push(
          validationIssue(
            'CONTENT-SCHEMA',
            appendPath(`${formsLocation}.records.${id}`, issue.path),
            issue.message,
          ),
        );
      }
      continue;
    }
    if (resolvedFormLearnset !== null) {
      registerLearnset(generation, resolvedFormLearnset.learnset);
      if (resolvedFormLearnset.female !== undefined) {
        registerLearnset(generation, resolvedFormLearnset.female);
      }
    }

    const speciesBucket = speciesByGeneration.get(generation) ?? {};
    speciesBucket[id] = parsedSpecies.data;
    speciesByGeneration.set(generation, speciesBucket);
    const formBucket = formsByGeneration.get(generation) ?? {};
    formBucket[id] = parsedForm.data;
    formsByGeneration.set(generation, formBucket);

    speciesCrosswalk[id] = {
      pokeapi: { id: dexNumber, identifier: row.identifier },
      showdown: { key: showdownKey, name: showdownEntry.name },
    };
    formsCrosswalk[id] = {
      pokeapi: {
        id: Number(defaultPokemon.id),
        identifier: defaultPokemon.identifier,
      },
      showdown: { key: showdownKey, name: showdownEntry.name },
    };

    for (const rule of alternateRules) {
      const key = rule.id;
      const altShowdownKey = showdownFormKey(key);
      const altShowdownEntry = pokedexTable[altShowdownKey];
      if (
        !isRecord(altShowdownEntry) ||
        typeof altShowdownEntry.name !== 'string'
      ) {
        issues.push(
          validationIssue(
            'UPSTREAM-SCHEMA',
            `cache.showdown.data/pokedex.ts[${altShowdownKey}]`,
            `Pinned Showdown pokedex has no named entry for admitted form "${key}".`,
            'a named pokedex entry',
            altShowdownKey,
          ),
        );
        continue;
      }
      const pokeapiIdentifier =
        POKEAPI_FORM_IDENTIFIER_BY_GAME_KEY[key] ?? key;
      const altPokeapiRow = pokemonByIdentifier.get(pokeapiIdentifier);
      if (altPokeapiRow && Number(altPokeapiRow.species_id) !== dexNumber) {
        issues.push(
          validationIssue(
            'UPSTREAM-SCHEMA',
            `cache.pokeapi.data/v2/csv/pokemon.csv.${key}`,
            `PokeAPI row "${pokeapiIdentifier}" for form "${key}" belongs to another species.`,
            dexNumber,
            Number(altPokeapiRow.species_id),
          ),
        );
        continue;
      }
      const location = formLocation(key, generation);
      let altFacts:
        | {
            label: string;
            types: string[];
            baseStats: Record<string, number>;
            abilitySlots: FormRecord['abilitySlots'];
            weightKg: number;
          }
        | null = null;
      if (altPokeapiRow) {
        const altStats = statsForPokemon(altPokeapiRow.id!);
        const altTypes = typesForPokemon(altPokeapiRow.id!, location, key);
        const altAbilities = abilitySlotsForPokemon(
          altPokeapiRow.id!,
          location,
          key,
        );
        const altWeight = Number(altPokeapiRow.weight);
        if (altStats === null) {
          issues.push(
            validationIssue(
              'UPSTREAM-SCHEMA',
              `cache.pokeapi.data/v2/csv/pokemon_stats.csv.${key}`,
              `PokeAPI form "${key}" is missing one of the six base stats.`,
            ),
          );
        }
        if (
          altStats !== null &&
          altTypes !== null &&
          altAbilities !== null &&
          Number.isFinite(altWeight)
        ) {
          altFacts = {
            label: formNameByPokemonId.get(altPokeapiRow.id!) ?? altShowdownEntry.name,
            types: altTypes,
            baseStats: altStats,
            abilitySlots: altAbilities,
            weightKg: altWeight / 10,
          };
        } else if (!Number.isFinite(altWeight)) {
          issues.push(
            validationIssue(
              'UPSTREAM-SCHEMA',
              `cache.pokeapi.data/v2/csv/pokemon.csv.${key}.weight`,
              `PokeAPI form "${key}" has a non-numeric weight.`,
              'a number',
              altPokeapiRow.weight,
            ),
          );
        }
      } else {
        const showdownFacts = showdownFormFacts(
          altShowdownEntry,
          location,
          key,
        );
        if (showdownFacts !== null) {
          altFacts = { ...showdownFacts, label: altShowdownEntry.name };
        }
      }
      if (altFacts === null) continue;
      const resolvedAltLearnset =
        learnsetResolver === null
          ? null
          : learnsetResolver.resolveForm({
              formKey: key,
              speciesId: id,
              showdownKey: altShowdownKey,
              defaultShowdownKey: showdownKey,
            });
      if (learnsetResolver !== null && resolvedAltLearnset === null) continue;
      const altRecord = {
        key,
        speciesId: id,
        label: altFacts.label,
        types: altFacts.types,
        baseStats: altFacts.baseStats,
        abilitySlots: altFacts.abilitySlots,
        weightKg: altFacts.weightKg,
        ...(resolvedAltLearnset === null
          ? {}
          : { learnsetId: resolvedAltLearnset.learnset.record.id }),
        assetKeys: {
          battle: `battle:${key}`,
          dex: `dex:${key}`,
          overworld: `overworld:${key}`,
        },
      };
      const parsedAlt = formRecordSchema.safeParse(altRecord);
      if (!parsedAlt.success) {
        for (const issue of parsedAlt.error.issues) {
          issues.push(
            validationIssue(
              'CONTENT-SCHEMA',
              appendPath(`${location}`, issue.path),
              issue.message,
            ),
          );
        }
        continue;
      }
      if (resolvedAltLearnset !== null) {
        registerLearnset(generation, resolvedAltLearnset.learnset);
      }
      const altBucket = formsByGeneration.get(generation) ?? {};
      altBucket[key] = parsedAlt.data;
      formsByGeneration.set(generation, altBucket);
      formsCrosswalk[key] = altPokeapiRow
        ? {
            pokeapi: {
              id: Number(altPokeapiRow.id),
              identifier: altPokeapiRow.identifier,
            },
            showdown: {
              key: altShowdownKey,
              name: altShowdownEntry.name,
            },
          }
        : {
            showdown: {
              key: altShowdownKey,
              name: altShowdownEntry.name,
            },
          };
    }
  }

  if (issues.length > 0) return empty();

  const rejections: RejectionRecord[] = [];
  for (const identifier of [...speciesByIdentifier.keys()].sort(compareRecordIds)) {
    if (rosterIndexById.has(identifier)) continue;
    rejections.push({
      family: 'species',
      source: 'pokeapi',
      id: identifier,
      reason: 'ROSTER-OUT-OF-SCOPE',
      detail: 'Not in the in-scope species roster in design/roster.json.',
    });
  }

  const formOutOfScopeById = new Map(
    (formsDesign?.outOfScope ?? []).map((entry) => [entry.id, entry] as const),
  );
  const formRejection = (
    lookupId: string | undefined,
  ): { reason: string; detail: string } => {
    const configured =
      lookupId === undefined ? undefined : formOutOfScopeById.get(lookupId);
    if (configured !== undefined) {
      return {
        reason: configured.reason,
        detail:
          configured.detail ??
          'Excluded by the form allowlist in design/forms.json.',
      };
    }
    return {
      reason: 'FORM-OUT-OF-SCOPE',
      detail: 'Not one of the admitted form records in design/forms.json.',
    };
  };

  const admittedPokeapiFormIdentifiers = new Set<string>();
  const admittedShowdownFormKeys = new Set<string>();
  for (const value of Object.values(formsCrosswalk)) {
    const crosswalk = value as {
      pokeapi?: { identifier?: unknown };
      showdown?: { key?: unknown };
    };
    if (typeof crosswalk.pokeapi?.identifier === 'string') {
      admittedPokeapiFormIdentifiers.add(crosswalk.pokeapi.identifier);
    }
    if (typeof crosswalk.showdown?.key === 'string') {
      admittedShowdownFormKeys.add(crosswalk.showdown.key);
    }
  }
  const showdownKeyByPokeapiFormIdentifier = new Map<string, string>();
  const gameKeyByPokeapiFormIdentifier = new Map(
    Object.entries(POKEAPI_FORM_IDENTIFIER_BY_GAME_KEY).map(
      ([gameKey, pokeapiIdentifier]) => [pokeapiIdentifier, gameKey] as const,
    ),
  );
  for (const [identifier, row] of pokemonByIdentifier) {
    if (row.is_default === '1') continue;
    const gameKey = gameKeyByPokeapiFormIdentifier.get(identifier);
    const key =
      gameKey === undefined
        ? identifier.replaceAll('-', '')
        : showdownFormKey(gameKey).replaceAll('-', '');
    if (!showdownKeyByPokeapiFormIdentifier.has(key)) {
      showdownKeyByPokeapiFormIdentifier.set(key, identifier);
    }
  }

  for (const [identifier, row] of [...pokemonByIdentifier.entries()].sort(
    ([left], [right]) => compareRecordIds(left, right),
  )) {
    if (row.is_default === '1') continue;
    if (admittedPokeapiFormIdentifiers.has(identifier)) continue;
    rejections.push({
      family: 'forms',
      source: 'pokeapi',
      id: identifier,
      ...formRejection(identifier),
    });
  }
  for (const key of Object.keys(pokedexTable).sort(compareRecordIds)) {
    if (admittedShowdownFormKeys.has(key)) continue;
    const entry = pokedexTable[key];
    const mappedIdentifier = showdownKeyByPokeapiFormIdentifier.get(key);
    const isFormEntry =
      isRecord(entry) &&
      (typeof entry.baseSpecies === 'string' ||
        typeof entry.forme === 'string' ||
        typeof entry.changesFrom === 'string');
    if (!isFormEntry && mappedIdentifier === undefined) continue;
    rejections.push({
      family: 'forms',
      source: 'showdown',
      id: key,
      ...formRejection(mappedIdentifier),
    });
  }
  rejections.sort(compareRejections);

  const files = new Map<string, string>();
  const generations = [...speciesByGeneration.keys()].sort((left, right) => left - right);
  for (const generation of generations) {
    files.set(
      generationFile('species', generation),
      contentJson({
        schemaVersion: 1,
        family: 'species',
        generation,
        records: speciesByGeneration.get(generation) ?? {},
      }),
    );
    files.set(
      generationFile('forms', generation),
      contentJson({
        schemaVersion: 1,
        family: 'forms',
        generation,
        records: formsByGeneration.get(generation) ?? {},
      }),
    );
  }
  files.set(
    'crosswalk/species.json',
    contentJson({ schemaVersion: 1, family: 'species', records: speciesCrosswalk }),
  );
  files.set(
    'crosswalk/forms.json',
    contentJson({ schemaVersion: 1, family: 'forms', records: formsCrosswalk }),
  );
  if (learnsetResolver !== null) {
    for (const generation of generations) {
      files.set(
        generationFile('learnsets', generation),
        contentJson({
          schemaVersion: 1,
          family: 'learnsets',
          generation,
          records: learnsetsByGeneration.get(generation) ?? {},
        }),
      );
    }
    files.set(
      'crosswalk/learnsets.json',
      contentJson({ schemaVersion: 1, family: 'learnsets', records: learnsetCrosswalk }),
    );
  }

  return {
    issues,
    files,
    rejections,
    speciesCount: Object.keys(speciesCrosswalk).length,
    formCount: Object.keys(formsCrosswalk).length,
    learnsetCount: Object.keys(learnsetCrosswalk).length,
  };
}
