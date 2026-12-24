import { readFile } from 'node:fs/promises';
import path from 'node:path';
import {
  learnsetRecordSchema,
  validationIssue,
  type LearnsetEntry,
  type LearnsetRecord,
  type ValidationIssue,
} from '@pokeworld/core';
import { compareRecordIds, deepEqual, loadJsonFile } from './json';
import { parseCsv, parseShowdownTable } from './parsers';
import { movesDesignFileSchema } from './schemas';
import type { UpstreamLock } from './upstream';

export const LEARNSET_REQUIRED_FILES: Readonly<Record<string, readonly string[]>> = {
  pokeapi: ['data/v2/csv/moves.csv'],
  showdown: ['data/learnsets.ts', 'data/moves.ts'],
};

export function validateLearnsetRequiredFiles(lock: UpstreamLock): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  for (const sourceId of Object.keys(LEARNSET_REQUIRED_FILES).sort(compareRecordIds)) {
    const source = lock.sources.find((candidate) => candidate.id === sourceId);
    if (!source) {
      issues.push(
        validationIssue(
          'PROVENANCE-SOURCE-MISSING',
          `upstream.lock.json.sources.${sourceId}`,
          `The upstream lock does not pin the required learnset source "${sourceId}".`,
          sourceId,
          undefined,
        ),
      );
      continue;
    }
    for (const relativePath of LEARNSET_REQUIRED_FILES[sourceId] ?? []) {
      if (source.files[relativePath] === undefined) {
        issues.push(
          validationIssue(
            'PROVENANCE-SOURCE-MISSING',
            `upstream.lock.json.sources.${sourceId}.files.${relativePath}`,
            `The upstream lock does not pin required learnset source file "${sourceId}/${relativePath}".`,
            relativePath,
            undefined,
          ),
        );
      }
    }
  }
  return issues;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const METHOD_BY_CODE: Readonly<Record<string, string>> = {
  E: 'egg',
  M: 'machine',
  R: 'reminder',
  T: 'tutor',
  V: 'virtual-console',
};

interface ResolvedSourceLearnset {
  generation: number;
  entries: LearnsetEntry[];
}

export interface ResolvedLearnset {
  record: LearnsetRecord;
  sourceKey: string;
}

export interface ResolvedFormLearnset {
  learnset: ResolvedLearnset;
  female?: ResolvedLearnset;
}

export interface LearnsetResolver {
  resolveForm(input: {
    formKey: string;
    speciesId: string;
    showdownKey: string;
    defaultShowdownKey: string;
  }): ResolvedFormLearnset | null;
}

export async function createLearnsetResolver(
  contentDirInput: string,
  cacheDirInput: string,
  issues: ValidationIssue[],
): Promise<LearnsetResolver | null> {
  const contentDir = path.resolve(contentDirInput);
  const cacheDir = path.resolve(cacheDirInput);

  const design = loadJsonFile({
    filePath: path.join(contentDir, 'design/moves.json'),
    location: 'design/moves.json',
    schema: movesDesignFileSchema,
    schemaCode: 'CONTENT-SCHEMA',
    issues,
  });
  if (!design) return null;
  const allowedMoveIds = new Set(design.records.map((entry) => entry.id));
  // The game ships only the accepted TM catalogue, so legacy machine rows for
  // other moves must not expand machine coverage.
  const tmMoveIds = new Set(
    design.records.filter((entry) => entry.tm).map((entry) => entry.id),
  );

  const readPinned = async (
    sourceId: string,
    relativePath: string,
  ): Promise<string | null> => {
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
  };

  const learnsetsText = await readPinned('showdown', 'data/learnsets.ts');
  const movesText = await readPinned('showdown', 'data/moves.ts');
  const movesCsvText = await readPinned('pokeapi', 'data/v2/csv/moves.csv');
  if (learnsetsText === null || movesText === null || movesCsvText === null) {
    return null;
  }

  let learnsetsTable: unknown;
  let movesTable: unknown;
  try {
    learnsetsTable = parseShowdownTable(learnsetsText, 'Learnsets');
    movesTable = parseShowdownTable(movesText, 'Moves');
  } catch (error) {
    issues.push(
      validationIssue(
        'UPSTREAM-SCHEMA',
        'cache.showdown.data/learnsets.ts',
        `Pinned Showdown learnsets cannot be parsed: ${error instanceof Error ? error.message : String(error)}`,
      ),
    );
    return null;
  }
  if (!isRecord(learnsetsTable) || !isRecord(movesTable)) {
    issues.push(
      validationIssue(
        'UPSTREAM-SCHEMA',
        'cache.showdown.data/learnsets.ts',
        'Pinned Showdown learnset and move tables must be objects.',
      ),
    );
    return null;
  }

  const moveIdentifierById = new Map<number, string>();
  parseCsv(movesCsvText).forEach((row) => {
    if (!row.id || !row.identifier || !/^\d+$/.test(row.id)) return;
    moveIdentifierById.set(Number(row.id), row.identifier);
  });

  const moveIdByShowdownKey = new Map<string, string>();
  for (const [key, value] of Object.entries(movesTable)) {
    if (!isRecord(value) || typeof value.num !== 'number') continue;
    const moveId = moveIdentifierById.get(value.num);
    if (moveId !== undefined && allowedMoveIds.has(moveId)) {
      moveIdByShowdownKey.set(key, moveId);
    }
  }

  const rawLearnsetByKey = new Map<string, Record<string, unknown>>();
  for (const [key, value] of Object.entries(learnsetsTable)) {
    if (!isRecord(value) || !isRecord(value.learnset)) continue;
    rawLearnsetByKey.set(key, value.learnset);
  }

  const resolvedBySourceKey = new Map<string, ResolvedSourceLearnset | null>();

  const resolveSource = (sourceKey: string): ResolvedSourceLearnset | null => {
    const cached = resolvedBySourceKey.get(sourceKey);
    if (cached !== undefined) return cached;
    const raw = rawLearnsetByKey.get(sourceKey);
    if (raw === undefined) {
      resolvedBySourceKey.set(sourceKey, null);
      return null;
    }

    const generationSet = new Set<number>();
    const substantiveGenerationSet = new Set<number>();
    for (const [showdownMoveKey, codes] of Object.entries(raw)) {
      if (!Array.isArray(codes)) continue;
      for (const code of codes) {
        if (typeof code !== 'string' || !/^[1-9][A-Z]/.test(code)) continue;
        const codeGeneration = Number(code[0]);
        generationSet.add(codeGeneration);
        const moveId = moveIdByShowdownKey.get(showdownMoveKey);
        if (moveId === undefined) continue;
        const methodCode = code[1]!;
        if (
          methodCode === 'L' ||
          methodCode === 'E' ||
          methodCode === 'T' ||
          methodCode === 'R' ||
          (methodCode === 'M' && tmMoveIds.has(moveId))
        ) {
          substantiveGenerationSet.add(codeGeneration);
        }
      }
    }
    if (generationSet.size === 0) {
      issues.push(
        validationIssue(
          'UPSTREAM-SCHEMA',
          `cache.showdown.data/learnsets.ts[${sourceKey}]`,
          `Showdown learnset "${sourceKey}" has no generation-coded rows.`,
        ),
      );
      resolvedBySourceKey.set(sourceKey, null);
      return null;
    }
    // A generation that contributes only virtual-console rows (or only event/
    // Dream World rows, which are not admitted) does not shadow the latest
    // generation with actual substantive learnset rows.
    const generation =
      substantiveGenerationSet.size > 0
        ? Math.max(...substantiveGenerationSet)
        : Math.max(...generationSet);

    const methodsByMove = new Map<string, Record<string, boolean | number>>();
    const levelsByMove = new Map<string, Set<number>>();
    for (const [showdownMoveKey, codes] of Object.entries(raw)) {
      if (!Array.isArray(codes)) {
        issues.push(
          validationIssue(
            'UPSTREAM-SCHEMA',
            `cache.showdown.data/learnsets.ts[${sourceKey}].${showdownMoveKey}`,
            `Showdown learnset "${sourceKey}" has a non-array method list for "${showdownMoveKey}".`,
          ),
        );
        continue;
      }
      const moveId = moveIdByShowdownKey.get(showdownMoveKey);
      if (moveId === undefined) continue;
      for (const code of codes) {
        if (typeof code !== 'string' || !/^[1-9][A-Z]/.test(code)) {
          issues.push(
            validationIssue(
              'UPSTREAM-SCHEMA',
              `cache.showdown.data/learnsets.ts[${sourceKey}].${showdownMoveKey}`,
              `Showdown learnset "${sourceKey}" has an unusable method code.`,
              'a generation-coded method row',
              code,
            ),
          );
          continue;
        }
        const codeGeneration = Number(code[0]);
        const methodCode = code[1]!;
        if (
          codeGeneration !== generation &&
          !(codeGeneration > generation && methodCode === 'V')
        ) {
          continue;
        }
        if (methodCode === 'S' || methodCode === 'D') continue;
        if (methodCode === 'L') {
          const rawLevel = Number(code.slice(2) || '0');
          const level = rawLevel === 0 ? 1 : rawLevel;
          if (!Number.isInteger(level) || level < 1 || level > 100) {
            issues.push(
              validationIssue(
                'UPSTREAM-SCHEMA',
                `cache.showdown.data/learnsets.ts[${sourceKey}].${showdownMoveKey}`,
                `Showdown learnset "${sourceKey}" has an out-of-range level-up level.`,
                '1..100',
                code,
              ),
            );
            continue;
          }
          const levels = levelsByMove.get(moveId) ?? new Set<number>();
          levels.add(level);
          levelsByMove.set(moveId, levels);
          if (!methodsByMove.has(moveId)) methodsByMove.set(moveId, {});
          continue;
        }
        const method = METHOD_BY_CODE[methodCode];
        if (method === undefined) {
          issues.push(
            validationIssue(
              'UPSTREAM-SCHEMA',
              `cache.showdown.data/learnsets.ts[${sourceKey}].${showdownMoveKey}`,
              `Showdown learnset "${sourceKey}" uses an unaccepted method code.`,
              ['L', 'M', 'E', 'T', 'R', 'V'],
              methodCode,
            ),
          );
          continue;
        }
        if (method === 'machine' && !tmMoveIds.has(moveId)) continue;
        const methods = methodsByMove.get(moveId) ?? {};
        methods[method] = true;
        methodsByMove.set(moveId, methods);
      }
    }

    const entries: LearnsetEntry[] = [];
    for (const moveId of [...methodsByMove.keys()].sort(compareRecordIds)) {
      const methods = { ...methodsByMove.get(moveId) };
      const levels = levelsByMove.get(moveId);
      if (levels !== undefined && levels.size > 0) {
        methods['level-up'] = Math.min(...levels);
      }
      entries.push({ moveId, methods });
    }
    const result: ResolvedSourceLearnset = { generation, entries };
    resolvedBySourceKey.set(sourceKey, result);
    return result;
  };

  return {
    resolveForm(input) {
      const own = resolveSource(input.showdownKey);
      const base = own ?? resolveSource(input.defaultShowdownKey);
      if (base === null) {
        issues.push(
          validationIssue(
            'LEARNSET-SOURCE-MISSING',
            `cache.showdown.data/learnsets.ts[${input.showdownKey}]`,
            `No Showdown learnset resolves for form "${input.formKey}".`,
            'a distinct or default learnset',
            input.showdownKey,
          ),
        );
        return null;
      }
      const isDefault = input.formKey === input.speciesId;
      const learnsetId = own === null ? input.speciesId : input.formKey;
      const sourceKey = own === null ? input.defaultShowdownKey : input.showdownKey;
      const record: LearnsetRecord = {
        id: learnsetId,
        generation: base.generation,
        entries: base.entries,
      };
      const parsed = learnsetRecordSchema.safeParse(record);
      if (!parsed.success) {
        issues.push(
          validationIssue(
            'UPSTREAM-SCHEMA',
            `cache.showdown.data/learnsets.ts[${sourceKey}]`,
            `Resolved learnset "${learnsetId}" does not match the canonical learnset shape.`,
            'a canonical learnset record',
            parsed.error.issues.map((issue) => issue.message).join('; '),
          ),
        );
        return null;
      }
      const resolved: ResolvedFormLearnset = {
        learnset: { record: parsed.data, sourceKey },
      };
      if (isDefault) {
        const femaleSourceKey = `${input.showdownKey}f`;
        const femaleBase = resolveSource(femaleSourceKey);
        if (femaleBase !== null && !deepEqual(femaleBase.entries, base.entries)) {
          const femaleRecord: LearnsetRecord = {
            id: `${learnsetId}-female`,
            generation: femaleBase.generation,
            entries: femaleBase.entries,
          };
          const parsedFemale = learnsetRecordSchema.safeParse(femaleRecord);
          if (!parsedFemale.success) {
            issues.push(
              validationIssue(
                'UPSTREAM-SCHEMA',
                `cache.showdown.data/learnsets.ts[${femaleSourceKey}]`,
                `Resolved learnset "${femaleRecord.id}" does not match the canonical learnset shape.`,
                'a canonical learnset record',
                parsedFemale.error.issues.map((issue) => issue.message).join('; '),
              ),
            );
          } else {
            resolved.female = {
              record: parsedFemale.data,
              sourceKey: femaleSourceKey,
            };
          }
        }
      }
      return resolved;
    },
  };
}
