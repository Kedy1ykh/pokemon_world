import { readFile } from 'node:fs/promises';
import path from 'node:path';
import {
  validationIssue,
  type ItemBall,
  type ItemRecord,
  type MoveRecord,
  type ValidationIssue,
} from '@pokeworld/core';
import { compareRecordIds, contentJson, loadJsonFile } from './json';
import { parseCsv, parseShowdownTable, type CsvRow } from './parsers';
import { itemsDesignFileSchema, type RejectionRecord } from './schemas';
import type { UpstreamLock } from './upstream';

export const ITEM_REQUIRED_FILES: Readonly<Record<string, readonly string[]>> = {
  pokeapi: ['data/v2/csv/items.csv', 'data/v2/csv/item_names.csv'],
  showdown: ['data/items.ts'],
};

export function validateItemsRequiredFiles(lock: UpstreamLock): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  for (const sourceId of Object.keys(ITEM_REQUIRED_FILES).sort(compareRecordIds)) {
    const source = lock.sources.find((candidate) => candidate.id === sourceId);
    if (!source) {
      issues.push(
        validationIssue(
          'PROVENANCE-SOURCE-MISSING',
          `upstream.lock.json.sources.${sourceId}`,
          `The upstream lock does not pin the required item source "${sourceId}".`,
          sourceId,
          undefined,
        ),
      );
      continue;
    }
    for (const relativePath of ITEM_REQUIRED_FILES[sourceId] ?? []) {
      if (source.files[relativePath] === undefined) {
        issues.push(
          validationIssue(
            'PROVENANCE-SOURCE-MISSING',
            `upstream.lock.json.sources.${sourceId}.files.${relativePath}`,
            `The upstream lock does not pin required item source file "${sourceId}/${relativePath}".`,
            relativePath,
            undefined,
          ),
        );
      }
    }
  }
  return issues;
}

export interface ItemsImportResult {
  issues: ValidationIssue[];
  files: Map<string, string>;
  rejections: RejectionRecord[];
  itemCount: number;
}

interface ShowdownItemEntry {
  key: string;
  name: string | undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Case, punctuation, and diacritic-insensitive key for upstream matching. */
function normalizeName(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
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

export async function importItems(
  contentDirInput: string,
  cacheDirInput: string,
  moveRecords: Readonly<Record<string, MoveRecord>> = {},
): Promise<ItemsImportResult> {
  const contentDir = path.resolve(contentDirInput);
  const cacheDir = path.resolve(cacheDirInput);
  const issues: ValidationIssue[] = [];
  const empty = (): ItemsImportResult => ({
    issues,
    files: new Map(),
    rejections: [],
    itemCount: 0,
  });

  const design = loadJsonFile({
    filePath: path.join(contentDir, 'design/items.json'),
    location: 'design/items.json',
    schema: itemsDesignFileSchema,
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
          `design/items.json.records[${index}].id`,
          `Duplicate item "${entry.id}" in the design allowlist.`,
          'unique item id',
          entry.id,
        ),
      );
      return;
    }
    seenAllowlist.add(entry.id);
    allowlist.push(entry.id);
    if (entry.holdable !== entry.roles.includes('held')) {
      issues.push(
        validationIssue(
          'ITEM-DESIGN-HOLDABLE',
          `design/items.json.records[${index}].holdable`,
          `Item "${entry.id}" holdable flag must agree with its held role.`,
          entry.roles.includes('held'),
          entry.holdable,
        ),
      );
    }
    if (entry.roles.includes('ball') !== (entry.ball !== undefined)) {
      issues.push(
        validationIssue(
          'ITEM-DESIGN-BALL-OVERLAY',
          `design/items.json.records[${index}].ball`,
          `Item "${entry.id}" must carry ball modifiers exactly when it has the ball role.`,
          entry.roles.includes('ball'),
          entry.ball !== undefined,
        ),
      );
    }
  });
  design.outOfScope?.forEach((entry, index) => {
    if (seenAllowlist.has(entry.id)) {
      issues.push(
        validationIssue(
          'SCOPE-ALLOWLIST-OVERLAP',
          `design/items.json.outOfScope[${index}].id`,
          `Item "${entry.id}" is both in scope and out of scope.`,
          'out-of-scope item',
          entry.id,
        ),
      );
    }
  });
  if (issues.length > 0) return empty();
  allowlist.sort(compareRecordIds);

  const itemsText = await readPinnedFile(
    cacheDir,
    'pokeapi',
    'data/v2/csv/items.csv',
    issues,
  );
  const namesText = await readPinnedFile(
    cacheDir,
    'pokeapi',
    'data/v2/csv/item_names.csv',
    issues,
  );
  const showdownText = await readPinnedFile(
    cacheDir,
    'showdown',
    'data/items.ts',
    issues,
  );
  if (itemsText === null || namesText === null || showdownText === null) {
    return empty();
  }

  // PokeAPI identifiers are unique except for roseli-berry, which appears
  // twice in the pinned snapshot. Keep the highest numeric id deterministically.
  const pokeapiByIdentifier = new Map<string, CsvRow>();
  parseCsv(itemsText).forEach((row, index) => {
    const identifier = row.identifier;
    const numericId = row.id;
    if (!identifier || !numericId || !/^\d+$/.test(numericId)) {
      issues.push(
        validationIssue(
          'UPSTREAM-SCHEMA',
          `cache.pokeapi.data/v2/csv/items.csv[${index}]`,
          'PokeAPI item row needs a numeric id and an identifier.',
        ),
      );
      return;
    }
    const existing = pokeapiByIdentifier.get(identifier);
    if (existing && Number(existing.id) > Number(numericId)) return;
    pokeapiByIdentifier.set(identifier, row);
  });

  const namesByItemId = new Map<string, string>();
  parseCsv(namesText).forEach((row, index) => {
    if (row.local_language_id !== '9') return;
    const itemId = row.item_id;
    const name = row.name;
    if (!itemId || !name) {
      issues.push(
        validationIssue(
          'UPSTREAM-SCHEMA',
          `cache.pokeapi.data/v2/csv/item_names.csv[${index}]`,
          'PokeAPI item name row needs an item id and a name.',
        ),
      );
      return;
    }
    if (namesByItemId.has(itemId)) {
      issues.push(
        validationIssue(
          'UPSTREAM-SCHEMA',
          `cache.pokeapi.data/v2/csv/item_names.csv[${index}]`,
          `Duplicate English name for PokeAPI item id ${itemId}.`,
        ),
      );
      return;
    }
    namesByItemId.set(itemId, name);
  });

  let showdownTable: unknown;
  try {
    showdownTable = parseShowdownTable(showdownText, 'Items');
  } catch (error) {
    issues.push(
      validationIssue(
        'UPSTREAM-SCHEMA',
        'cache.showdown.data/items.ts',
        `Pinned Showdown items cannot be parsed: ${error instanceof Error ? error.message : String(error)}`,
      ),
    );
    return empty();
  }
  if (!isRecord(showdownTable)) {
    issues.push(
      validationIssue(
        'UPSTREAM-SCHEMA',
        'cache.showdown.data/items.ts',
        'Pinned Showdown items table is not an object.',
      ),
    );
    return empty();
  }

  const showdownEntries: ShowdownItemEntry[] = [];
  for (const key of Object.keys(showdownTable).sort(compareRecordIds)) {
    const item = showdownTable[key];
    if (!isRecord(item)) {
      issues.push(
        validationIssue(
          'UPSTREAM-SCHEMA',
          `cache.showdown.data/items.ts[${key}]`,
          'Pinned Showdown item entry needs an object.',
        ),
      );
      continue;
    }
    if (item.name !== undefined && typeof item.name !== 'string') {
      issues.push(
        validationIssue(
          'UPSTREAM-SCHEMA',
          `cache.showdown.data/items.ts[${key}].name`,
          'Pinned Showdown item name must be a string when present.',
        ),
      );
      continue;
    }
    showdownEntries.push({ key, name: item.name as string | undefined });
  }
  if (issues.length > 0) return empty();

  const showdownByNormalizedName = new Map<string, ShowdownItemEntry[]>();
  const showdownByNormalizedKey = new Map<string, ShowdownItemEntry>();
  for (const entry of showdownEntries) {
    showdownByNormalizedKey.set(normalizeName(entry.key), entry);
    if (entry.name === undefined) continue;
    const normalized = normalizeName(entry.name);
    const bucket = showdownByNormalizedName.get(normalized);
    if (bucket) bucket.push(entry);
    else showdownByNormalizedName.set(normalized, [entry]);
  }

  const findShowdown = (
    itemId: string,
    nameHint: string | undefined,
  ): ShowdownItemEntry | undefined => {
    const byName = nameHint === undefined
      ? []
      : (showdownByNormalizedName.get(normalizeName(nameHint)) ?? []);
    if (byName.length === 1) return byName[0];
    if (byName.length > 1) return undefined;
    return showdownByNormalizedKey.get(normalizeName(itemId));
  };

  const allowlistSet = new Set(allowlist);
  const outOfScope = new Map(
    (design.outOfScope ?? []).map((entry) => [normalizeName(entry.id), entry]),
  );
  const reasonFor = (
    id: string,
    fallbackId?: string,
  ): { reason: string; detail: string } => {
    const configured =
      outOfScope.get(normalizeName(id)) ??
      (fallbackId === undefined ? undefined : outOfScope.get(normalizeName(fallbackId)));
    if (configured) {
      return {
        reason: configured.reason,
        detail:
          configured.detail ?? 'Excluded by the in-scope item allowlist in design/items.json.',
      };
    }
    return {
      reason: 'ITEM-OUT-OF-SCOPE',
      detail: 'Not in the in-scope item allowlist in design/items.json.',
    };
  };

  const rejections: RejectionRecord[] = [];
  const reject = (
    source: 'pokeapi' | 'showdown',
    id: string,
    lookupIds: readonly (string | undefined)[],
  ): void => {
    let resolved: { reason: string; detail: string } | undefined;
    for (const lookupId of lookupIds) {
      if (lookupId === undefined) continue;
      const candidate = reasonFor(lookupId);
      if (candidate.reason !== 'ITEM-OUT-OF-SCOPE') {
        resolved = candidate;
        break;
      }
      resolved ??= candidate;
    }
    rejections.push({
      family: 'items',
      source,
      id,
      ...(resolved ?? reasonFor(id)),
    });
  };

  const usedShowdownKeys = new Set<string>();
  const canonicalItems: Record<string, ItemRecord> = {};
  const crosswalkItems: Record<string, unknown> = {};
  for (const id of allowlist) {
    const entry = design.records.find((candidate) => candidate.id === id)!;
    const row = pokeapiByIdentifier.get(id);
    const pokeapiName =
      row === undefined ? undefined : namesByItemId.get(row.id!);
    let tmMoveId: string | undefined;
    let tmName: string | undefined;
    if (entry.roles.includes('tm')) {
      if (!id.startsWith('tm-')) {
        issues.push(
          validationIssue(
            'ITEM-TM-ID',
            `design/items.json.records.${id}.id`,
            `TM item "${id}" must use the tm-<moveSlug> game id form.`,
            'tm-<moveSlug>',
            id,
          ),
        );
      } else {
        tmMoveId = id.slice('tm-'.length);
        const move = moveRecords[tmMoveId];
        if (!move) {
          issues.push(
            validationIssue(
              'ITEM-TM-MOVE-UNKNOWN',
              `canonical/items.json.records.${id}.tm.moveId`,
              `TM "${id}" overlays move "${tmMoveId}" which is not an in-scope move.`,
              'an in-scope move id',
              tmMoveId,
            ),
          );
        } else {
          tmName = `TM: ${move.name}`;
        }
      }
    }

    const nameHint = pokeapiName ?? entry.name ?? tmName;
    const showdown = findShowdown(id, nameHint);
    if (showdown) usedShowdownKeys.add(showdown.key);

    const name = pokeapiName ?? showdown?.name ?? entry.name ?? tmName;
    if (name === undefined) {
      issues.push(
        validationIssue(
          'UPSTREAM-SCHEMA',
          `canonical/items.json.records.${id}.name`,
          `Item "${id}" has no upstream or authored English name.`,
          'an English item name',
          undefined,
        ),
      );
      continue;
    }

    const record: ItemRecord = {
      id,
      name,
      holdable: entry.holdable,
      consumable: entry.consumable,
      behavior: entry.holdable
        ? { kind: 'handler', handlerId: id }
        : { kind: 'inert' },
    };
    if (entry.ball !== undefined) {
      record.ball = { ...entry.ball, handlerId: id } as ItemBall;
    }
    if (tmMoveId !== undefined && moveRecords[tmMoveId] !== undefined) {
      record.tm = { moveId: tmMoveId };
    }
    canonicalItems[id] = record;
    const crosswalk: {
      pokeapi?: { id: number; identifier: string };
      showdown?: { key: string };
    } = {};
    if (row !== undefined) {
      crosswalk.pokeapi = { id: Number(row.id), identifier: row.identifier! };
    }
    if (showdown !== undefined) {
      crosswalk.showdown = { key: showdown.key };
    }
    crosswalkItems[id] = crosswalk;
  }
  if (issues.length > 0) return empty();

  for (const [identifier] of pokeapiByIdentifier) {
    if (!allowlistSet.has(identifier)) {
      reject('pokeapi', identifier, [identifier]);
    }
  }
  for (const entry of showdownEntries) {
    if (!usedShowdownKeys.has(entry.key)) {
      reject('showdown', entry.key, [entry.name, entry.key]);
    }
  }
  rejections.sort(compareRejections);

  const files = new Map<string, string>();
  files.set(
    'canonical/items.json',
    contentJson({ schemaVersion: 1, family: 'items', records: canonicalItems }),
  );
  files.set(
    'crosswalk/items.json',
    contentJson({ schemaVersion: 1, family: 'items', records: crosswalkItems }),
  );
  return {
    issues,
    files,
    rejections,
    itemCount: Object.keys(canonicalItems).length,
  };
}
