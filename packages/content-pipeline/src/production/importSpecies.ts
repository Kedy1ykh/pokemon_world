import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import {
  formRecordSchema,
  speciesRecordSchema,
  validationIssue,
  type FormRecord,
  type SpeciesRecord,
  type ValidationIssue,
} from '@pokeworld/core';
import { appendPath, compareRecordIds, contentJson, loadJsonFile } from './json';
import { parseCsv, parseShowdownTable, type CsvRow } from './parsers';
import {
  abilitiesDesignFileSchema,
  rosterDesignFileSchema,
  typesDesignFileSchema,
  type RejectionRecord,
} from './schemas';
import type { UpstreamLock } from './upstream';

export const SPECIES_REQUIRED_FILES: Readonly<Record<string, readonly string[]>> = {
  pokeapi: [
    'data/v2/csv/pokemon_species.csv',
    'data/v2/csv/pokemon_species_names.csv',
    'data/v2/csv/pokemon.csv',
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function generationFile(family: string, generation: number): string {
  return `canonical/${family}/gen-${String(generation).padStart(2, '0')}.json`;
}

function compareRejections(left: RejectionRecord, right: RejectionRecord): number {
  for (const [leftValue, rightValue] of [
    [left.family, right.family],
    [left.id, right.id],
    [left.source, right.source],
    [left.reason, right.reason],
  ] as const) {
    if (leftValue < rightValue) return -1;
    if (leftValue > rightValue) return 1;
  }
  return 0;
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
  roster.records.forEach((entry, index) => {
    if (rosterIndexById.has(entry.id)) {
      issues.push(
        validationIssue(
          'SCOPE-ALLOWLIST-DUPLICATE',
          `design/roster.json.records[${index}].id`,
          `Duplicate species "${entry.id}" in the design roster.`,
          'unique species id',
          entry.id,
        ),
      );
      return;
    }
    rosterIndexById.set(entry.id, index);
  });
  if (issues.length > 0) return empty();
  const rosterIds = [...rosterIndexById.keys()].sort(compareRecordIds);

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
  if (issues.length > 0) return empty();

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
  parseCsv(pokemonText).forEach((row, index) => {
    if (row.is_default !== '1') return;
    const speciesId = row.species_id;
    const numericId = row.id;
    if (!speciesId || !numericId || !/^\d+$/.test(numericId)) {
      issues.push(
        validationIssue(
          'UPSTREAM-SCHEMA',
          `cache.pokeapi.data/v2/csv/pokemon.csv[${index}]`,
          'PokeAPI default pokemon row needs a numeric id and a species id.',
        ),
      );
      return;
    }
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

  const speciesByGeneration = new Map<number, Record<string, SpeciesRecord>>();
  const formsByGeneration = new Map<number, Record<string, FormRecord>>();
  const speciesCrosswalk: Record<string, unknown> = {};
  const formsCrosswalk: Record<string, unknown> = {};

  for (const id of rosterIds) {
    const rosterIndex = rosterIndexById.get(id)!;
    const rosterLocation = `design/roster.json.records[${rosterIndex}].id`;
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
      formKeys: [id],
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
    const formRecord = {
      key: id,
      speciesId: id,
      label: name,
      types,
      baseStats,
      abilitySlots,
      weightKg: weight / 10,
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

  return {
    issues,
    files,
    rejections,
    speciesCount: Object.keys(speciesCrosswalk).length,
    formCount: Object.keys(formsCrosswalk).length,
  };
}
