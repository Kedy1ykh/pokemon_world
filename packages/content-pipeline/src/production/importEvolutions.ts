import { readFile } from 'node:fs/promises';
import path from 'node:path';
import {
  canonicalEvolutionGraphRecordSchema,
  validationIssue,
  type ValidationIssue,
} from '@pokeworld/core';
import { compareRecordIds, contentJson } from './json';
import { parseCsv, type CsvRow } from './parsers';
import {
  crosswalkFormsFileSchema,
  crosswalkSpeciesFileSchema,
} from './schemas';
import type { UpstreamLock } from './upstream';

export const EVOLUTION_REQUIRED_FILES: Readonly<Record<string, readonly string[]>> = {
  pokeapi: [
    'data/v2/csv/pokemon_evolution.csv',
    'data/v2/csv/evolution_triggers.csv',
    'data/v2/csv/pokemon_forms.csv',
    'data/v2/csv/pokemon_species.csv',
  ],
};

export function validateEvolutionRequiredFiles(lock: UpstreamLock): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  for (const sourceId of Object.keys(EVOLUTION_REQUIRED_FILES).sort(compareRecordIds)) {
    const source = lock.sources.find((candidate) => candidate.id === sourceId);
    if (!source) {
      issues.push(
        validationIssue(
          'PROVENANCE-SOURCE-MISSING',
          `upstream.lock.json.sources.${sourceId}`,
          `The upstream lock does not pin the required evolution source "${sourceId}".`,
          sourceId,
          undefined,
        ),
      );
      continue;
    }
    for (const relativePath of EVOLUTION_REQUIRED_FILES[sourceId] ?? []) {
      if (source.files[relativePath] === undefined) {
        issues.push(
          validationIssue(
            'PROVENANCE-SOURCE-MISSING',
            `upstream.lock.json.sources.${sourceId}.files.${relativePath}`,
            `The upstream lock does not pin required evolution source file "${sourceId}/${relativePath}".`,
            relativePath,
            undefined,
          ),
        );
      }
    }
  }
  return issues;
}

export interface EvolutionsImportResult {
  issues: ValidationIssue[];
  files: Map<string, string>;
  evolutionCount: number;
  evolutionGraphEdgeCount: number;
  evolutionFactCount: number;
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

function sortedRecord(record: CsvRow): Record<string, string> {
  const ordered: Record<string, string> = {};
  for (const key of Object.keys(record).sort(compareRecordIds)) {
    ordered[key] = record[key] ?? '';
  }
  return ordered;
}

/**
 * Generates the retained canonical evolution facts and the game-keyed
 * canonical evolution graph from the pinned PokeAPI evolution tables. The
 * design outcome table is authored separately and validated against this
 * provenance; this importer never reads or owns the design rulings.
 */
export async function importEvolutions(
  cacheDirInput: string,
  speciesFiles: ReadonlyMap<string, string>,
): Promise<EvolutionsImportResult> {
  const cacheDir = path.resolve(cacheDirInput);
  const issues: ValidationIssue[] = [];
  const empty = (): EvolutionsImportResult => ({
    issues,
    files: new Map(),
    evolutionCount: 0,
    evolutionGraphEdgeCount: 0,
    evolutionFactCount: 0,
  });

  const formsText = speciesFiles.get('crosswalk/forms.json');
  const speciesText = speciesFiles.get('crosswalk/species.json');
  if (formsText === undefined || speciesText === undefined) {
    issues.push(
      validationIssue(
        'EVOLUTION-CROSSWALK-MISSING',
        'crosswalk/forms.json',
        'Evolution import needs the generated form and species crosswalks.',
      ),
    );
    return empty();
  }
  let formsCrosswalk: ReturnType<typeof crosswalkFormsFileSchema.parse>;
  let speciesCrosswalk: ReturnType<typeof crosswalkSpeciesFileSchema.parse>;
  try {
    formsCrosswalk = crosswalkFormsFileSchema.parse(JSON.parse(formsText));
    speciesCrosswalk = crosswalkSpeciesFileSchema.parse(JSON.parse(speciesText));
  } catch (error) {
    issues.push(
      validationIssue(
        'EVOLUTION-CROSSWALK-MISSING',
        'crosswalk/forms.json',
        `Generated evolution crosswalks cannot be parsed: ${error instanceof Error ? error.message : String(error)}`,
      ),
    );
    return empty();
  }

  const gameKeyByPokeapiId = new Map<number, string>();
  for (const [gameKey, entry] of Object.entries(formsCrosswalk.records)) {
    const pokeapi = entry.pokeapi;
    if (pokeapi && !gameKeyByPokeapiId.has(pokeapi.id)) {
      gameKeyByPokeapiId.set(pokeapi.id, gameKey);
    }
  }
  const speciesKeyByPokeapiId = new Map<number, string>();
  for (const [gameKey, entry] of Object.entries(speciesCrosswalk.records)) {
    speciesKeyByPokeapiId.set(entry.pokeapi.id, gameKey);
  }

  const evolutionText = await readPinnedFile(
    cacheDir,
    'pokeapi',
    'data/v2/csv/pokemon_evolution.csv',
    issues,
  );
  const triggerText = await readPinnedFile(
    cacheDir,
    'pokeapi',
    'data/v2/csv/evolution_triggers.csv',
    issues,
  );
  const pokemonFormsText = await readPinnedFile(
    cacheDir,
    'pokeapi',
    'data/v2/csv/pokemon_forms.csv',
    issues,
  );
  const speciesTableText = await readPinnedFile(
    cacheDir,
    'pokeapi',
    'data/v2/csv/pokemon_species.csv',
    issues,
  );
  if (
    evolutionText === null ||
    triggerText === null ||
    pokemonFormsText === null ||
    speciesTableText === null
  ) {
    return empty();
  }

  const evolutionRows = parseCsv(evolutionText);
  const triggerRows = parseCsv(triggerText);
  const pokemonFormRows = parseCsv(pokemonFormsText);
  const speciesRows = parseCsv(speciesTableText);

  const triggerByIdentifier = new Map<string, string>();
  for (const row of triggerRows) {
    if (row.id && row.identifier) triggerByIdentifier.set(row.id, row.identifier);
  }
  const gameKeyByFormId = new Map<string, string>();
  for (const row of pokemonFormRows) {
    if (!row.id) continue;
    const pokemonId = row.pokemon_id;
    if (pokemonId && /^\d+$/.test(pokemonId)) {
      const key = gameKeyByPokeapiId.get(Number(pokemonId));
      if (key !== undefined) gameKeyByFormId.set(row.id, key);
    }
  }
  const speciesById = new Map<string, CsvRow>();
  for (const row of speciesRows) {
    if (row.id) speciesById.set(row.id, row);
  }

  const targetKey = (row: CsvRow): string | undefined => {
    if (row.evolved_pokemon_form_id) {
      return gameKeyByFormId.get(row.evolved_pokemon_form_id);
    }
    const speciesId = row.evolved_species_id;
    if (!speciesId || !/^\d+$/.test(speciesId)) return undefined;
    return speciesKeyByPokeapiId.get(Number(speciesId));
  };
  const sourceKey = (row: CsvRow): string | undefined => {
    const speciesId = row.evolved_species_id;
    if (!speciesId) return undefined;
    const species = speciesById.get(speciesId);
    const fromSpeciesId = species?.evolves_from_species_id;
    if (!fromSpeciesId) return undefined;
    if (row.required_pokemon_form_id) {
      const required = gameKeyByFormId.get(row.required_pokemon_form_id);
      if (required !== undefined) return required;
    }
    return speciesKeyByPokeapiId.get(Number(fromSpeciesId));
  };

  const facts: Record<string, Record<string, unknown>> = {};
  const edges = new Map<string, { sourceFormKey: string; triggers: Set<string> }>();
  for (const row of evolutionRows) {
    const target = targetKey(row);
    if (target === undefined) continue;
    const source = sourceKey(row);
    const trigger = row.evolution_trigger_id
      ? triggerByIdentifier.get(row.evolution_trigger_id)
      : undefined;
    const rowId = row.id;
    if (
      rowId === undefined ||
      !/^\d+$/.test(rowId) ||
      source === undefined ||
      trigger === undefined
    ) {
      issues.push(
        validationIssue(
          'UPSTREAM-SCHEMA',
          `cache.pokeapi.data/v2/csv/pokemon_evolution.csv[${row.id ?? '?'}]`,
          `PokeAPI evolution row for "${target}" cannot be resolved to an admitted source form and trigger.`,
        ),
      );
      continue;
    }
    const factId = `pe-${rowId}`;
    facts[factId] = {
      id: factId,
      sourceFormKey: source,
      targetFormKey: target,
      trigger,
      raw: sortedRecord(row),
    };
    const existing = edges.get(target);
    if (existing === undefined) {
      edges.set(target, { sourceFormKey: source, triggers: new Set([trigger]) });
    } else {
      if (existing.sourceFormKey !== source) {
        issues.push(
          validationIssue(
            'UPSTREAM-SCHEMA',
            `cache.pokeapi.data/v2/csv/pokemon_evolution.csv[${rowId}]`,
            `Canonical evolution target "${target}" resolves to more than one admitted source form.`,
            existing.sourceFormKey,
            source,
          ),
        );
      }
      existing.triggers.add(trigger);
    }
  }

  const graph: Record<string, Record<string, unknown>> = {};
  for (const [target, edge] of [...edges].sort(([left], [right]) =>
    compareRecordIds(left, right),
  )) {
    const record = {
      id: target,
      sourceFormKey: edge.sourceFormKey,
      targetFormKey: target,
      canonicalTriggers: [...edge.triggers].sort(compareRecordIds),
    };
    const parsed = canonicalEvolutionGraphRecordSchema.safeParse(record);
    if (!parsed.success) {
      issues.push(
        validationIssue(
          'EVOLUTION-GRAPH-SCHEMA',
          `canonical/evolution-graph.json.records.${target}`,
          parsed.error.issues.map((issue) => issue.message).join('; '),
        ),
      );
      continue;
    }
    graph[target] = parsed.data;
  }
  if (issues.length > 0) return empty();

  const files = new Map<string, string>();
  files.set(
    'canonical/evolutions.json',
    contentJson({ schemaVersion: 1, family: 'evolutions', records: facts }),
  );
  files.set(
    'canonical/evolution-graph.json',
    contentJson({ schemaVersion: 1, family: 'evolution-graph', records: graph }),
  );
  return {
    issues,
    files,
    evolutionCount: Object.keys(graph).length,
    evolutionGraphEdgeCount: Object.keys(graph).length,
    evolutionFactCount: Object.keys(facts).length,
  };
}
