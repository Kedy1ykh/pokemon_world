import { readFile } from 'node:fs/promises';
import path from 'node:path';
import {
  abilityRecordSchema,
  validationIssue,
  type AbilityRecord,
  type ValidationIssue,
} from '@pokeworld/core';
import { appendPath, compareRecordIds, contentJson, loadJsonFile } from './json';
import { parseCsv, parseShowdownTable, type CsvRow } from './parsers';
import {
  abilitiesDesignFileSchema,
  type AbilitiesDesignFile,
  type RejectionRecord,
} from './schemas';
import type { UpstreamLock } from './upstream';

export const ABILITY_REQUIRED_FILES: Readonly<Record<string, readonly string[]>> = {
  pokeapi: ['data/v2/csv/abilities.csv', 'data/v2/csv/ability_names.csv'],
  showdown: ['data/abilities.ts'],
};

export function validateAbilitiesRequiredFiles(lock: UpstreamLock): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  for (const sourceId of Object.keys(ABILITY_REQUIRED_FILES).sort(compareRecordIds)) {
    const source = lock.sources.find((candidate) => candidate.id === sourceId);
    if (!source) {
      issues.push(
        validationIssue(
          'PROVENANCE-SOURCE-MISSING',
          `upstream.lock.json.sources.${sourceId}`,
          `The upstream lock does not pin the required abilities source "${sourceId}".`,
          sourceId,
          undefined,
        ),
      );
      continue;
    }
    for (const relativePath of ABILITY_REQUIRED_FILES[sourceId] ?? []) {
      if (source.files[relativePath] === undefined) {
        issues.push(
          validationIssue(
            'PROVENANCE-SOURCE-MISSING',
            `upstream.lock.json.sources.${sourceId}.files.${relativePath}`,
            `The upstream lock does not pin required abilities source file "${sourceId}/${relativePath}".`,
            relativePath,
            undefined,
          ),
        );
      }
    }
  }
  return issues;
}

export interface AbilitiesImportResult {
  issues: ValidationIssue[];
  files: Map<string, string>;
  rejections: RejectionRecord[];
  abilityCount: number;
}

interface ShowdownAbilityEntry {
  key: string;
  name: string;
  num: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function integer(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isInteger(value) ? value : undefined;
}

/**
 * PokeAPI and Showdown spell the two apostrophe abilities differently
 * (Dragon’s Maw / Dragon's Maw, Mind’s Eye / Mind's Eye). Matching on the
 * normalized English name covers punctuation, case, and spacing differences.
 */
function normalizeAbilityName(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '');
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

function rejectionFor(
  design: AbilitiesDesignFile,
  lookupId: string,
): { reason: string; detail: string } {
  const configured = design.outOfScope?.find((entry) => entry.id === lookupId);
  if (configured) {
    return {
      reason: configured.reason,
      detail:
        configured.detail ??
        'Excluded by the out-of-scope ability list in design/abilities.json.',
    };
  }
  return {
    reason: 'ABILITY-OUT-OF-SCOPE',
    detail: 'Not in the in-scope ability allowlist in design/abilities.json.',
  };
}

export async function importAbilities(
  contentDirInput: string,
  cacheDirInput: string,
): Promise<AbilitiesImportResult> {
  const contentDir = path.resolve(contentDirInput);
  const cacheDir = path.resolve(cacheDirInput);
  const issues: ValidationIssue[] = [];
  const empty = (): AbilitiesImportResult => ({
    issues,
    files: new Map(),
    rejections: [],
    abilityCount: 0,
  });

  const design = loadJsonFile({
    filePath: path.join(contentDir, 'design/abilities.json'),
    location: 'design/abilities.json',
    schema: abilitiesDesignFileSchema,
    schemaCode: 'CONTENT-SCHEMA',
    issues,
  });
  if (!design) return empty();

  const allowlist: string[] = [];
  const seenAllowlist = new Set<string>();
  design.records.forEach((entry, index) => {
    if (seenAllowlist.has(entry.id)) {
      issues.push(
        validationIssue(
          'SCOPE-ALLOWLIST-DUPLICATE',
          `design/abilities.json.records[${index}].id`,
          `Duplicate ability "${entry.id}" in the design allowlist.`,
          'unique ability id',
          entry.id,
        ),
      );
      return;
    }
    seenAllowlist.add(entry.id);
    allowlist.push(entry.id);
  });
  design.outOfScope?.forEach((entry, index) => {
    if (seenAllowlist.has(entry.id)) {
      issues.push(
        validationIssue(
          'SCOPE-ALLOWLIST-OVERLAP',
          `design/abilities.json.outOfScope[${index}].id`,
          `Ability "${entry.id}" is both in scope and out of scope.`,
          'out-of-scope ability',
          entry.id,
        ),
      );
    }
  });
  if (issues.length > 0) return empty();
  allowlist.sort(compareRecordIds);

  const abilitiesText = await readPinnedFile(
    cacheDir,
    'pokeapi',
    'data/v2/csv/abilities.csv',
    issues,
  );
  const namesText = await readPinnedFile(
    cacheDir,
    'pokeapi',
    'data/v2/csv/ability_names.csv',
    issues,
  );
  const showdownText = await readPinnedFile(
    cacheDir,
    'showdown',
    'data/abilities.ts',
    issues,
  );
  if (abilitiesText === null || namesText === null || showdownText === null) {
    return empty();
  }

  const pokeapiRows = parseCsv(abilitiesText);
  const pokeapiByIdentifier = new Map<string, CsvRow>();
  const pokeapiById = new Map<string, CsvRow>();
  pokeapiRows.forEach((row, index) => {
    const identifier = row.identifier;
    const numericId = row.id;
    if (!identifier || !numericId || !/^\d+$/.test(numericId)) {
      issues.push(
        validationIssue(
          'UPSTREAM-SCHEMA',
          `cache.pokeapi.data/v2/csv/abilities.csv[${index}]`,
          'PokeAPI ability row needs a numeric id and an identifier.',
        ),
      );
      return;
    }
    if (pokeapiByIdentifier.has(identifier) || pokeapiById.has(numericId)) {
      issues.push(
        validationIssue(
          'UPSTREAM-SCHEMA',
          `cache.pokeapi.data/v2/csv/abilities.csv[${index}]`,
          `Duplicate PokeAPI ability "${identifier}".`,
        ),
      );
      return;
    }
    pokeapiByIdentifier.set(identifier, row);
    pokeapiById.set(numericId, row);
  });

  const namesByAbilityId = new Map<string, string>();
  parseCsv(namesText).forEach((row, index) => {
    if (row.local_language_id !== '9') return;
    const abilityId = row.ability_id;
    const name = row.name;
    if (!abilityId || !name) {
      issues.push(
        validationIssue(
          'UPSTREAM-SCHEMA',
          `cache.pokeapi.data/v2/csv/ability_names.csv[${index}]`,
          'PokeAPI ability name row needs an ability id and a name.',
        ),
      );
      return;
    }
    if (namesByAbilityId.has(abilityId)) {
      issues.push(
        validationIssue(
          'UPSTREAM-SCHEMA',
          `cache.pokeapi.data/v2/csv/ability_names.csv[${index}]`,
          `Duplicate English name for PokeAPI ability id ${abilityId}.`,
        ),
      );
      return;
    }
    namesByAbilityId.set(abilityId, name);
  });

  let showdownTable: unknown;
  try {
    showdownTable = parseShowdownTable(showdownText, 'Abilities');
  } catch (error) {
    issues.push(
      validationIssue(
        'UPSTREAM-SCHEMA',
        'cache.showdown.data/abilities.ts',
        `Pinned Showdown abilities cannot be parsed: ${error instanceof Error ? error.message : String(error)}`,
      ),
    );
    return empty();
  }
  if (!isRecord(showdownTable)) {
    issues.push(
      validationIssue(
        'UPSTREAM-SCHEMA',
        'cache.showdown.data/abilities.ts',
        'Pinned Showdown abilities table is not an object.',
      ),
    );
    return empty();
  }

  const showdownEntries: ShowdownAbilityEntry[] = [];
  for (const key of Object.keys(showdownTable).sort(compareRecordIds)) {
    const ability = showdownTable[key];
    if (!isRecord(ability) || typeof ability.name !== 'string') {
      issues.push(
        validationIssue(
          'UPSTREAM-SCHEMA',
          `cache.showdown.data/abilities.ts[${key}]`,
          'Pinned Showdown ability entry needs an object with a name.',
        ),
      );
      continue;
    }
    const num = integer(ability.num);
    if (num === undefined) {
      issues.push(
        validationIssue(
          'UPSTREAM-SCHEMA',
          `cache.showdown.data/abilities.ts[${key}]`,
          'Pinned Showdown ability entry needs an integer num.',
        ),
      );
      continue;
    }
    showdownEntries.push({ key, name: ability.name, num });
  }
  if (issues.length > 0) return empty();

  const showdownByName = new Map<string, ShowdownAbilityEntry[]>();
  for (const entry of showdownEntries) {
    const slug = normalizeAbilityName(entry.name);
    const bucket = showdownByName.get(slug);
    if (bucket) bucket.push(entry);
    else showdownByName.set(slug, [entry]);
  }
  const pokeapiByName = new Map<string, CsvRow>();
  for (const row of pokeapiRows) {
    const name = namesByAbilityId.get(row.id!);
    if (name === undefined) continue;
    const slug = normalizeAbilityName(name);
    if (!pokeapiByName.has(slug)) pokeapiByName.set(slug, row);
  }

  const allowlistSet = new Set(allowlist);
  const allowlistDesignEntries = new Map(
    design.records.map((entry) => [entry.id, entry]),
  );
  const canonicalAbilities: Record<string, AbilityRecord> = {};
  const crosswalkAbilities: Record<string, unknown> = {};
  const allowlistShowdownKeys = new Set<string>();

  for (const id of allowlist) {
    const entry = allowlistDesignEntries.get(id)!;
    const row = pokeapiByIdentifier.get(id);
    if (!row) {
      issues.push(
        validationIssue(
          'SCOPE-ALLOWLIST-MISSING-UPSTREAM',
          'design/abilities.json.records',
          `Allowed ability "${id}" is missing from the PokeAPI ability table.`,
          'a pinned PokeAPI ability',
          id,
        ),
      );
      continue;
    }
    const name = namesByAbilityId.get(row.id!);
    if (name === undefined) {
      issues.push(
        validationIssue(
          'UPSTREAM-SCHEMA',
          'cache.pokeapi.data/v2/csv/ability_names.csv',
          `PokeAPI has no English name for ability id ${id}.`,
          'an English ability name',
          undefined,
        ),
      );
      continue;
    }
    const candidates = showdownByName.get(normalizeAbilityName(name)) ?? [];
    if (candidates.length !== 1) {
      issues.push(
        validationIssue(
          'UPSTREAM-SCHEMA',
          'cache.showdown.data/abilities.ts',
          `Allowed ability "${id}" must map to exactly one Showdown ability by normalized name.`,
          1,
          candidates.length,
        ),
      );
      continue;
    }
    const showdown = candidates[0]!;
    allowlistShowdownKeys.add(showdown.key);
    const record = entry.inertInSingles
      ? { id, name, inertInSingles: true as const }
      : { id, name, handlerId: id };
    const parsed = abilityRecordSchema.safeParse(record);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        issues.push(
          validationIssue(
            'CONTENT-SCHEMA',
            appendPath(`canonical/abilities.json.records.${id}`, issue.path),
            issue.message,
          ),
        );
      }
      continue;
    }
    canonicalAbilities[id] = parsed.data;
    crosswalkAbilities[id] = {
      pokeapi: { id: Number(row.id), identifier: row.identifier },
      showdown: { key: showdown.key, num: showdown.num },
    };
  }
  if (issues.length > 0) return empty();

  const rejections: RejectionRecord[] = [];
  for (const row of pokeapiRows) {
    const identifier = row.identifier!;
    if (allowlistSet.has(identifier)) continue;
    const { reason, detail } = rejectionFor(design, identifier);
    rejections.push({
      family: 'abilities',
      source: 'pokeapi',
      id: identifier,
      reason,
      detail,
    });
  }
  for (const entry of showdownEntries) {
    if (allowlistShowdownKeys.has(entry.key)) continue;
    const mapped = pokeapiByName.get(normalizeAbilityName(entry.name));
    const mappedIdentifier = mapped?.identifier;
    if (mappedIdentifier !== undefined && allowlistSet.has(mappedIdentifier)) {
      continue;
    }
    const { reason, detail } = rejectionFor(design, mappedIdentifier ?? entry.key);
    rejections.push({
      family: 'abilities',
      source: 'showdown',
      id: entry.key,
      reason,
      detail,
    });
  }
  rejections.sort(compareRejections);

  const files = new Map<string, string>();
  files.set(
    'canonical/abilities.json',
    contentJson({ schemaVersion: 1, family: 'abilities', records: canonicalAbilities }),
  );
  files.set(
    'crosswalk/abilities.json',
    contentJson({ schemaVersion: 1, family: 'abilities', records: crosswalkAbilities }),
  );
  return {
    issues,
    files,
    rejections,
    abilityCount: Object.keys(canonicalAbilities).length,
  };
}
