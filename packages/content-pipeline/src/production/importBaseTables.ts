import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import {
  STAT_IDS,
  TYPE_IDS,
  natureSchema,
  typeChartRowSchema,
  typeIdSchema,
  typeRecordSchema,
  validationIssue,
  type MoveRecord,
  type ValidationIssue,
} from '@pokeworld/core';
import { validateUpstreamLock } from './baseSources';
import {
  importAbilities,
  validateAbilitiesRequiredFiles,
} from './importAbilities';
import { contentJson, loadJsonFile } from './json';
import { importEvolutions, validateEvolutionRequiredFiles } from './importEvolutions';
import { importItems, validateItemsRequiredFiles } from './importItems';
import { validateLearnsetRequiredFiles } from './importLearnsets';
import { importMoves, validateMovesRequiredFiles } from './importMoves';
import { importSpecies, validateSpeciesRequiredFiles } from './importSpecies';
import { parseCsv, parseShowdownTable, type CsvRow } from './parsers';
import {
  productionReport,
  type ProductionCounts,
  type ProductionReport,
} from './report';
import {
  REJECTION_REPORT_SCHEMA_VERSION,
  type RejectionRecord,
  typesDesignFileSchema,
} from './schemas';
import {
  UPSTREAM_LOCK_FILE,
  upstreamLockSchema,
  verifyCacheAgainstLock,
} from './upstream';

const showdownTypeChartSchema = z.record(
  z.string().min(1),
  z.object({
    damageTaken: z.record(z.string().min(1), z.number().int()),
  }),
);

const showdownNaturesSchema = z.record(
  z.string().min(1),
  z.object({
    name: z.string().min(1),
    plus: z.string().min(1).optional(),
    minus: z.string().min(1).optional(),
  }),
);

export interface ProductionImportResult {
  report: ProductionReport;
  files?: Map<string, string>;
}

function titleCase(identifier: string): string {
  return identifier
    .split('-')
    .map((part) => (part.length === 0 ? part : `${part[0]!.toUpperCase()}${part.slice(1)}`))
    .join(' ');
}

function advance(counts: Record<string, number>, key: string): void {
  counts[key] = (counts[key] ?? 0) + 1;
}

function rejectionCounts(records: readonly RejectionRecord[]) {
  const byFamily: Record<string, number> = {};
  const bySource: Record<string, number> = {};
  const byReason: Record<string, number> = {};
  for (const record of records) {
    advance(byFamily, record.family);
    advance(bySource, record.source);
    advance(byReason, record.reason);
  }
  return { total: records.length, byFamily, bySource, byReason };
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

function rejectionReason(
  design: z.infer<typeof typesDesignFileSchema>,
  id: string,
): { reason: string; detail: string } {
  const configured = design.outOfScope?.find((entry) => entry.id === id);
  if (configured) {
    return {
      reason: configured.reason,
      detail:
        configured.detail ?? 'Excluded by the in-scope type allowlist in design/types.json.',
    };
  }
  return {
    reason: 'TYPE-OUT-OF-SCOPE',
    detail: 'Not in the in-scope type allowlist in design/types.json.',
  };
}

async function readLockedFile(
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

export async function runProductionImport(
  contentDirInput: string,
  cacheDirInput: string,
): Promise<ProductionImportResult> {
  const contentDir = path.resolve(contentDirInput);
  const cacheDir = path.resolve(cacheDirInput);
  const issues: ValidationIssue[] = [];
  const counts: ProductionCounts = {};
  const release = (): ProductionImportResult => ({
    report: productionReport(issues, counts),
  });

  const lock = loadJsonFile({
    filePath: path.join(contentDir, UPSTREAM_LOCK_FILE),
    location: UPSTREAM_LOCK_FILE,
    schema: upstreamLockSchema,
    schemaCode: 'PROVENANCE-LOCK-SCHEMA',
    issues,
  });
  if (!lock) return release();
  issues.push(...validateUpstreamLock(lock));
  if (
    existsSync(path.join(contentDir, 'design/moves.json')) &&
    existsSync(path.join(contentDir, 'design/roster.json'))
  ) {
    issues.push(...validateLearnsetRequiredFiles(lock));
  }
  if (issues.length > 0) return release();

  const cacheCheck = await verifyCacheAgainstLock(lock, cacheDir);
  issues.push(...cacheCheck.issues);
  if (issues.length > 0) return release();

  const design = loadJsonFile({
    filePath: path.join(contentDir, 'design/types.json'),
    location: 'design/types.json',
    schema: typesDesignFileSchema,
    schemaCode: 'CONTENT-SCHEMA',
    issues,
  });
  if (!design) return release();

  const allowlist: string[] = [];
  const seenAllowlist = new Set<string>();
  design.records.forEach((entry, index) => {
    if (seenAllowlist.has(entry.id)) {
      issues.push(
        validationIssue(
          'SCOPE-ALLOWLIST-DUPLICATE',
          `design/types.json.records[${index}].id`,
          `Duplicate type "${entry.id}" in the design allowlist.`,
          'unique type id',
          entry.id,
        ),
      );
      return;
    }
    seenAllowlist.add(entry.id);
    const domain = typeIdSchema.safeParse(entry.id);
    if (!domain.success) {
      issues.push(
        validationIssue(
          'SCOPE-ALLOWLIST-INVALID',
          `design/types.json.records[${index}].id`,
          `Type "${entry.id}" is not one of the accepted in-scope types.`,
          [...TYPE_IDS],
          entry.id,
        ),
      );
      return;
    }
    allowlist.push(entry.id);
  });
  design.outOfScope?.forEach((entry, index) => {
    if (seenAllowlist.has(entry.id)) {
      issues.push(
        validationIssue(
          'SCOPE-ALLOWLIST-OVERLAP',
          `design/types.json.outOfScope[${index}].id`,
          `Type "${entry.id}" is both in scope and out of scope.`,
          'out-of-scope type',
          entry.id,
        ),
      );
    }
  });
  if (issues.length > 0) return release();
  allowlist.sort();

  const typesText = await readLockedFile(
    cacheDir,
    'pokeapi',
    'data/v2/csv/types.csv',
    issues,
  );
  const efficacyText = await readLockedFile(
    cacheDir,
    'pokeapi',
    'data/v2/csv/type_efficacy.csv',
    issues,
  );
  const typechartText = await readLockedFile(
    cacheDir,
    'showdown',
    'data/typechart.ts',
    issues,
  );
  const naturesText = await readLockedFile(cacheDir, 'showdown', 'data/natures.ts', issues);
  if (
    typesText === null ||
    efficacyText === null ||
    typechartText === null ||
    naturesText === null
  ) {
    return release();
  }

  const pokeapiTypes = parseCsv(typesText);
  const efficacyRows = parseCsv(efficacyText);
  let showdownTypeChart: z.infer<typeof showdownTypeChartSchema>;
  let showdownNatures: z.infer<typeof showdownNaturesSchema>;
  try {
    showdownTypeChart = showdownTypeChartSchema.parse(
      parseShowdownTable(typechartText, 'TypeChart'),
    );
  } catch (error) {
    issues.push(
      validationIssue(
        'UPSTREAM-SCHEMA',
        'cache.showdown.data/typechart.ts',
        `Pinned Showdown typechart cannot be parsed: ${error instanceof Error ? error.message : String(error)}`,
      ),
    );
    return release();
  }
  try {
    showdownNatures = showdownNaturesSchema.parse(
      parseShowdownTable(naturesText, 'Natures'),
    );
  } catch (error) {
    issues.push(
      validationIssue(
        'UPSTREAM-SCHEMA',
        'cache.showdown.data/natures.ts',
        `Pinned Showdown natures cannot be parsed: ${error instanceof Error ? error.message : String(error)}`,
      ),
    );
    return release();
  }

  const pokeapiTypeByIdentifier = new Map<string, CsvRow>();
  const pokeapiTypeById = new Map<string, CsvRow>();
  pokeapiTypes.forEach((row, index) => {
    const identifier = row.identifier;
    const numericId = row.id;
    if (!identifier || !numericId || !/^\d+$/.test(numericId)) {
      issues.push(
        validationIssue(
          'UPSTREAM-SCHEMA',
          `cache.pokeapi.data/v2/csv/types.csv[${index}]`,
          'PokeAPI type row needs a numeric id and an identifier.',
        ),
      );
      return;
    }
    if (pokeapiTypeByIdentifier.has(identifier) || pokeapiTypeById.has(numericId)) {
      issues.push(
        validationIssue(
          'UPSTREAM-SCHEMA',
          `cache.pokeapi.data/v2/csv/types.csv[${index}]`,
          `Duplicate PokeAPI type "${identifier}".`,
        ),
      );
      return;
    }
    pokeapiTypeByIdentifier.set(identifier, row);
    pokeapiTypeById.set(numericId, row);
  });

  const showdownTypesById = new Map<
    string,
    { key: string; damageTaken: Map<string, number> }
  >();
  for (const [key, value] of Object.entries(showdownTypeChart)) {
    const id = key.toLowerCase();
    showdownTypesById.set(id, {
      key,
      damageTaken: new Map(
        Object.entries(value.damageTaken).map(([attackType, code]) => [
          attackType.toLowerCase(),
          code,
        ]),
      ),
    });
  }

  const allowlistSet = new Set(allowlist);
  design.records.forEach((entry, index) => {
    if (!pokeapiTypeByIdentifier.has(entry.id)) {
      issues.push(
        validationIssue(
          'SCOPE-ALLOWLIST-MISSING-UPSTREAM',
          `design/types.json.records[${index}].id`,
          `Allowed type "${entry.id}" is missing from the PokeAPI type table.`,
          'a pinned PokeAPI type',
          entry.id,
        ),
      );
    }
    if (!showdownTypesById.has(entry.id)) {
      issues.push(
        validationIssue(
          'UPSTREAM-SCHEMA',
          'cache.showdown.data/typechart.ts',
          `Allowed type "${entry.id}" is missing from the Showdown type chart.`,
          entry.id,
          undefined,
        ),
      );
    }
  });
  if (issues.length > 0) return release();

  const rejections: RejectionRecord[] = [];
  for (const row of pokeapiTypes) {
    const identifier = row.identifier;
    if (!identifier || allowlistSet.has(identifier)) continue;
    const { reason, detail } = rejectionReason(design, identifier);
    rejections.push({
      family: 'types',
      source: 'pokeapi',
      id: identifier,
      reason,
      detail,
    });
  }
  for (const id of showdownTypesById.keys()) {
    if (allowlistSet.has(id)) continue;
    const { reason, detail } = rejectionReason(design, id);
    rejections.push({ family: 'types', source: 'showdown', id, reason, detail });
  }
  rejections.sort(compareRejections);

  const canonicalTypes: Record<string, unknown> = {};
  const crosswalkTypes: Record<string, unknown> = {};
  for (const id of allowlist) {
    const row = pokeapiTypeByIdentifier.get(id)!;
    const showdown = showdownTypesById.get(id)!;
    const record = { id, name: titleCase(row.identifier ?? id) };
    const parsed = typeRecordSchema.safeParse(record);
    if (!parsed.success) {
      issues.push(
        validationIssue(
          'CONTENT-SCHEMA',
          `canonical/types.json.records.${id}`,
          parsed.error.issues.map((issue) => issue.message).join('; '),
        ),
      );
      continue;
    }
    canonicalTypes[id] = parsed.data;
    crosswalkTypes[id] = {
      pokeapi: Number(row.id),
      showdown: showdown.key,
    };
  }
  crosswalkTypesSafeParse(crosswalkTypes, issues);

  const efficacy = new Map<string, number>();
  efficacyRows.forEach((row, index) => {
    const damageType = row.damage_type_id;
    const targetType = row.target_type_id;
    const factor = row.damage_factor;
    if (
      !damageType ||
      !targetType ||
      !/^\d+$/.test(damageType) ||
      !/^\d+$/.test(targetType) ||
      !factor ||
      !/^\d+$/.test(factor)
    ) {
      issues.push(
        validationIssue(
          'UPSTREAM-SCHEMA',
          `cache.pokeapi.data/v2/csv/type_efficacy.csv[${index}]`,
          'PokeAPI type efficacy row needs numeric type ids and damage factor.',
        ),
      );
      return;
    }
    efficacy.set(`${damageType}:${targetType}`, Number(factor));
  });

  const canonicalTypeChart: Record<string, unknown> = {};
  for (const attackType of allowlist) {
    const attackRow = pokeapiTypeByIdentifier.get(attackType)!;
    const multipliers: Record<string, number> = {};
    for (const defendType of allowlist) {
      const defendRow = pokeapiTypeByIdentifier.get(defendType)!;
      const location = `canonical/type-chart.json.records.${attackType}.multipliers.${defendType}`;
      const factor = efficacy.get(`${attackRow.id}:${defendRow.id}`);
      if (factor === undefined) {
        issues.push(
          validationIssue(
            'TYPE-CHART-INCOMPLETE',
            location,
            `PokeAPI type_efficacy has no row for ${attackType} against ${defendType}.`,
          ),
        );
        continue;
      }
      const multiplier = factor / 100;
      if (multiplier !== 0 && multiplier !== 0.5 && multiplier !== 1 && multiplier !== 2) {
        issues.push(
          validationIssue(
            'TYPE-CHART-VALUE',
            location,
            `PokeAPI type efficacy factor for ${attackType} against ${defendType} is not an accepted multiplier.`,
            [0, 0.5, 1, 2],
            multiplier,
          ),
        );
        continue;
      }
      const showdownAttack = showdownTypesById
        .get(defendType)!
        .damageTaken.get(attackType);
      if (showdownAttack === undefined) {
        issues.push(
          validationIssue(
            'TYPE-CHART-SHOWDOWN-MISSING',
            location,
            `Showdown type chart has no entry for ${attackType} against ${defendType}.`,
          ),
        );
        continue;
      }
      const showdownMultiplier =
        showdownAttack === 0
          ? 1
          : showdownAttack === 1
            ? 2
            : showdownAttack === 2
              ? 0.5
              : showdownAttack === 3
                ? 0
                : undefined;
      if (showdownMultiplier === undefined) {
        issues.push(
          validationIssue(
            'TYPE-CHART-VALUE',
            location,
            `Showdown type chart code ${showdownAttack} for ${attackType} against ${defendType} is not understood.`,
            [0, 1, 2, 3],
            showdownAttack,
          ),
        );
        continue;
      }
      if (showdownMultiplier !== multiplier) {
        issues.push(
          validationIssue(
            'TYPE-CHART-SOURCE-DISAGREEMENT',
            location,
            `PokeAPI and Showdown disagree on ${attackType} against ${defendType}.`,
            multiplier,
            showdownMultiplier,
          ),
        );
        continue;
      }
      multipliers[defendType] = multiplier;
    }
    canonicalTypeChart[attackType] = { id: attackType, multipliers };
  }
  for (const [id, record] of Object.entries(canonicalTypeChart)) {
    const parsed = typeChartRowSchema.safeParse(record);
    if (!parsed.success) {
      issues.push(
        validationIssue(
          'CONTENT-SCHEMA',
          `canonical/type-chart.json.records.${id}`,
          parsed.error.issues.map((issue) => issue.message).join('; '),
        ),
      );
    }
  }

  const statIds = new Set<string>(STAT_IDS);
  const canonicalNatures: Record<string, unknown> = {};
  const crosswalkNatures: Record<string, unknown> = {};
  for (const id of Object.keys(showdownNatures).sort()) {
    const entry = showdownNatures[id]!;
    const plus = entry.plus;
    const minus = entry.minus;
    if ((plus === undefined) !== (minus === undefined)) {
      issues.push(
        validationIssue(
          'UPSTREAM-SCHEMA',
          `cache.showdown.data/natures.ts[${id}]`,
          `Nature "${id}" must declare both a plus and a minus stat, or neither.`,
        ),
      );
      continue;
    }
    if (plus !== undefined && (!statIds.has(plus) || !statIds.has(minus!))) {
      issues.push(
        validationIssue(
          'UPSTREAM-SCHEMA',
          `cache.showdown.data/natures.ts[${id}]`,
          `Nature "${id}" names a stat outside the accepted stat set.`,
          [...STAT_IDS],
          [plus, minus],
        ),
      );
      continue;
    }
    const record = {
      id,
      name: entry.name,
      increasedStat: plus ?? null,
      decreasedStat: minus ?? null,
    };
    const parsed = natureSchema.safeParse(record);
    if (!parsed.success) {
      issues.push(
        validationIssue(
          'CONTENT-SCHEMA',
          `canonical/natures.json.records.${id}`,
          parsed.error.issues.map((issue) => issue.message).join('; '),
        ),
      );
      continue;
    }
    canonicalNatures[id] = parsed.data;
    crosswalkNatures[id] = { showdown: id };
  }
  crosswalkNaturesSafeParse(crosswalkNatures, issues);

  if (issues.length > 0) return release();

  let moveFiles: Map<string, string> | undefined;
  let moveCount: number | undefined;
  let moveRecords: Record<string, MoveRecord> = {};
  if (existsSync(path.join(contentDir, 'design/moves.json'))) {
    issues.push(...validateMovesRequiredFiles(lock));
    if (issues.length > 0) return release();
    const moves = await importMoves(contentDir, cacheDir);
    issues.push(...moves.issues);
    if (issues.length > 0) return release();
    rejections.push(...moves.rejections);
    rejections.sort(compareRejections);
    moveFiles = moves.files;
    moveCount = moves.moveCount;
    moveRecords = moves.records;
  }

  let itemFiles: Map<string, string> | undefined;
  let itemCount: number | undefined;
  if (existsSync(path.join(contentDir, 'design/items.json'))) {
    issues.push(...validateItemsRequiredFiles(lock));
    if (issues.length > 0) return release();
    const items = await importItems(contentDir, cacheDir, moveRecords);
    issues.push(...items.issues);
    if (issues.length > 0) return release();
    rejections.push(...items.rejections);
    rejections.sort(compareRejections);
    itemFiles = items.files;
    itemCount = items.itemCount;
  }

  let abilityFiles: Map<string, string> | undefined;
  let abilityCount: number | undefined;
  if (existsSync(path.join(contentDir, 'design/abilities.json'))) {
    issues.push(...validateAbilitiesRequiredFiles(lock));
    if (issues.length > 0) return release();
    const abilities = await importAbilities(contentDir, cacheDir);
    issues.push(...abilities.issues);
    if (issues.length > 0) return release();
    rejections.push(...abilities.rejections);
    rejections.sort(compareRejections);
    abilityFiles = abilities.files;
    abilityCount = abilities.abilityCount;
  }

  let speciesFiles: Map<string, string> | undefined;
  let speciesCount: number | undefined;
  let formCount: number | undefined;
  let learnsetCount: number | undefined;
  if (existsSync(path.join(contentDir, 'design/roster.json'))) {
    issues.push(...validateSpeciesRequiredFiles(lock));
    if (issues.length > 0) return release();
    const species = await importSpecies(contentDir, cacheDir);
    issues.push(...species.issues);
    if (issues.length > 0) return release();
    rejections.push(...species.rejections);
    rejections.sort(compareRejections);
    speciesFiles = species.files;
    speciesCount = species.speciesCount;
    formCount = species.formCount;
    learnsetCount = species.learnsetCount;
  }

  let evolutionFiles: Map<string, string> | undefined;
  let evolutionGraphEdgeCount: number | undefined;
  if (
    speciesFiles !== undefined &&
    existsSync(path.join(contentDir, 'design/evolutions.json'))
  ) {
    issues.push(...validateEvolutionRequiredFiles(lock));
    if (issues.length > 0) return release();
    const evolutions = await importEvolutions(cacheDir, speciesFiles);
    issues.push(...evolutions.issues);
    if (issues.length > 0) return release();
    evolutionFiles = evolutions.files;
    evolutionGraphEdgeCount = evolutions.evolutionGraphEdgeCount;
  }

  const rejectionReport = {
    schemaVersion: REJECTION_REPORT_SCHEMA_VERSION,
    family: 'rejection-report',
    counts: rejectionCounts(rejections),
    records: rejections,
  };

  const files = new Map<string, string>();
  files.set(
    'canonical/types.json',
    contentJson({ schemaVersion: 1, family: 'types', records: canonicalTypes }),
  );
  files.set(
    'canonical/type-chart.json',
    contentJson({
      schemaVersion: 1,
      family: 'type-chart',
      records: canonicalTypeChart,
    }),
  );
  files.set(
    'canonical/natures.json',
    contentJson({ schemaVersion: 1, family: 'natures', records: canonicalNatures }),
  );
  files.set(
    'crosswalk/types.json',
    contentJson({ schemaVersion: 1, family: 'types', records: crosswalkTypes }),
  );
  files.set(
    'crosswalk/natures.json',
    contentJson({ schemaVersion: 1, family: 'natures', records: crosswalkNatures }),
  );
  if (moveFiles) {
    for (const [relativePath, content] of moveFiles) {
      files.set(relativePath, content);
    }
  }
  if (abilityFiles) {
    for (const [relativePath, content] of abilityFiles) {
      files.set(relativePath, content);
    }
  }
  if (speciesFiles) {
    for (const [relativePath, content] of speciesFiles) {
      files.set(relativePath, content);
    }
  }
  if (itemFiles) {
    for (const [relativePath, content] of itemFiles) {
      files.set(relativePath, content);
    }
  }
  if (evolutionFiles) {
    for (const [relativePath, content] of evolutionFiles) {
      files.set(relativePath, content);
    }
  }
  files.set('rejection-report.json', contentJson(rejectionReport));

  counts.types = Object.keys(canonicalTypes).length;
  counts.typeChartRows = Object.keys(canonicalTypeChart).length;
  counts.natures = Object.keys(canonicalNatures).length;
  if (moveCount !== undefined) counts.moves = moveCount;
  if (abilityCount !== undefined) counts.abilities = abilityCount;
  if (speciesCount !== undefined) counts.species = speciesCount;
  if (formCount !== undefined) counts.forms = formCount;
  if (learnsetCount !== undefined) counts.learnsets = learnsetCount;
  if (itemCount !== undefined) counts.items = itemCount;
  if (evolutionGraphEdgeCount !== undefined) {
    counts.evolutionGraphEdges = evolutionGraphEdgeCount;
  }
  counts.rejections = rejections.length;

  return { report: productionReport(issues, counts), files };
}

function crosswalkTypesSafeParse(
  records: Record<string, unknown>,
  issues: ValidationIssue[],
): void {
  for (const [id, record] of Object.entries(records)) {
    if (
      typeof record !== 'object' ||
      record === null ||
      !('pokeapi' in record) ||
      !('showdown' in record)
    ) {
      issues.push(
        validationIssue(
          'CONTENT-SCHEMA',
          `crosswalk/types.json.records.${id}`,
          'Type crosswalk needs both PokeAPI and Showdown source ids.',
        ),
      );
    }
  }
}

function crosswalkNaturesSafeParse(
  records: Record<string, unknown>,
  issues: ValidationIssue[],
): void {
  for (const [id, record] of Object.entries(records)) {
    if (typeof record !== 'object' || record === null || !('showdown' in record)) {
      issues.push(
        validationIssue(
          'CONTENT-SCHEMA',
          `crosswalk/natures.json.records.${id}`,
          'Nature crosswalk needs a Showdown source id.',
        ),
      );
    }
  }
}
