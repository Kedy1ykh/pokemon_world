import { readFile } from 'node:fs/promises';
import path from 'node:path';
import {
  MOVE_FLAG_IDS,
  MOVE_STAT_KEYS,
  MOVE_STATUS_CONDITIONS,
  MOVE_TARGETS,
  TYPE_IDS,
  moveRecordSchema,
  validationIssue,
  typeIdSchema,
  type MoveEffect,
  type MoveRecord,
  type MoveSecondary,
  type MoveStageBoosts,
  type MoveStatusCondition,
  type MoveTarget,
  type ValidationIssue,
} from '@pokeworld/core';
import { compareRecordIds, contentJson, loadJsonFile } from './json';
import { parseCsv, parseShowdownTable, type CsvRow } from './parsers';
import { movesDesignFileSchema, type RejectionRecord } from './schemas';
import type { UpstreamLock } from './upstream';

export const MOVE_REQUIRED_FILES: Readonly<Record<string, readonly string[]>> = {
  pokeapi: ['data/v2/csv/moves.csv', 'data/v2/csv/move_names.csv'],
  showdown: ['data/moves.ts'],
};

export function validateMovesRequiredFiles(lock: UpstreamLock): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  for (const sourceId of Object.keys(MOVE_REQUIRED_FILES).sort(compareRecordIds)) {
    const source = lock.sources.find((candidate) => candidate.id === sourceId);
    if (!source) {
      issues.push(
        validationIssue(
          'PROVENANCE-SOURCE-MISSING',
          `upstream.lock.json.sources.${sourceId}`,
          `The upstream lock does not pin the required moves source "${sourceId}".`,
          sourceId,
          undefined,
        ),
      );
      continue;
    }
    for (const relativePath of MOVE_REQUIRED_FILES[sourceId] ?? []) {
      if (source.files[relativePath] === undefined) {
        issues.push(
          validationIssue(
            'PROVENANCE-SOURCE-MISSING',
            `upstream.lock.json.sources.${sourceId}.files.${relativePath}`,
            `The upstream lock does not pin required moves source file "${sourceId}/${relativePath}".`,
            relativePath,
            undefined,
          ),
        );
      }
    }
  }
  return issues;
}

export interface MovesImportResult {
  issues: ValidationIssue[];
  files: Map<string, string>;
  rejections: RejectionRecord[];
  moveCount: number;
  records: Record<string, MoveRecord>;
}

interface ShowdownMoveEntry {
  key: string;
  move: Record<string, unknown>;
}

const IGNORED_SHOWDOWN_FIELDS = new Set([
  'num',
  'accuracy',
  'basePower',
  'category',
  'name',
  'pp',
  'priority',
  'flags',
  'target',
  'type',
  'contestType',
  'critRatio',
  'isNonstandard',
  'zMove',
  'maxMove',
  'isZ',
  'isMax',
]);

const HAZARD_BY_SIDE_CONDITION: Readonly<Record<string, string>> = {
  spikes: 'spikes',
  toxicspikes: 'toxic-spikes',
  stealthrock: 'stealth-rock',
  stickyweb: 'sticky-web',
};

const SCREEN_BY_SIDE_CONDITION: Readonly<Record<string, string>> = {
  reflect: 'reflect',
  lightscreen: 'light-screen',
  auroraveil: 'aurora-veil',
};

const WEATHER_BY_SHOWDOWN_NAME: Readonly<Record<string, string>> = {
  sunnyday: 'sun',
  raindance: 'rain',
  sandstorm: 'sandstorm',
  snowscape: 'snow',
};

const TERRAIN_BY_SHOWDOWN_NAME: Readonly<Record<string, string>> = {
  electricterrain: 'electric',
  grassyterrain: 'grassy',
  mistyterrain: 'misty',
  psychicterrain: 'psychic',
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function integer(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isInteger(value) ? value : undefined;
}

function statusConditionFrom(value: unknown): MoveStatusCondition | undefined {
  return typeof value === 'string' &&
    (MOVE_STATUS_CONDITIONS as readonly string[]).includes(value)
    ? (value as MoveStatusCondition)
    : undefined;
}

function kebabTarget(target: string): string {
  return target.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
}

function boostsFrom(value: unknown): MoveStageBoosts | undefined {
  if (!isRecord(value)) return undefined;
  const keys = Object.keys(value);
  if (keys.length === 0) return undefined;
  const stageKeys = new Set<string>(MOVE_STAT_KEYS);
  for (const key of keys) {
    if (!stageKeys.has(key)) return undefined;
    const stage = integer(value[key]);
    if (stage === undefined || stage === 0 || stage < -6 || stage > 6) return undefined;
  }
  return value as MoveStageBoosts;
}

function fractionFrom(value: unknown): [number, number] | undefined {
  if (!Array.isArray(value) || value.length !== 2) return undefined;
  const numerator = integer(value[0]);
  const denominator = integer(value[1]);
  if (
    numerator === undefined ||
    denominator === undefined ||
    numerator <= 0 ||
    denominator <= 0 ||
    numerator > denominator
  ) {
    return undefined;
  }
  return [numerator, denominator];
}

function secondaryFrom(value: unknown): MoveSecondary | undefined {
  if (!isRecord(value)) return undefined;
  const keys = Object.keys(value).sort();
  if (keys.length !== 2 || !keys.includes('chance')) return undefined;
  const chance = integer(value.chance);
  if (chance === undefined || chance < 1 || chance > 100) return undefined;
  const effect = keys.find((key) => key !== 'chance');
  if (effect === 'status') {
    const status = statusConditionFrom(value.status);
    return status ? { chance, status } : undefined;
  }
  if (effect === 'boosts') {
    const boosts = boostsFrom(value.boosts);
    return boosts ? { chance, boosts } : undefined;
  }
  if (effect === 'self') {
    const self = value.self;
    if (!isRecord(self) || Object.keys(self).length !== 1) return undefined;
    const boosts = boostsFrom(self.boosts);
    return boosts ? { chance, selfBoosts: boosts } : undefined;
  }
  if (effect === 'volatileStatus') {
    return value.volatileStatus === 'flinch' ? { chance, flinch: true } : undefined;
  }
  return undefined;
}

function deriveMoveEffect(move: Record<string, unknown>, moveId: string): MoveEffect {
  const bespoke: MoveEffect = { kind: 'bespoke', handlerId: moveId };
  const special = Object.keys(move)
    .filter((key) => !IGNORED_SHOWDOWN_FIELDS.has(key))
    .sort();
  const isOnly = (...fields: string[]): boolean =>
    special.length === fields.length && fields.every((field) => special.includes(field));
  const category = typeof move.category === 'string' ? move.category.toLowerCase() : '';

  if (special.length === 0) {
    return category === 'status' ? bespoke : { kind: 'damage' };
  }
  if (
    isOnly('status') &&
    category === 'status' &&
    statusConditionFrom(move.status) !== undefined
  ) {
    return {
      kind: 'status',
      condition: statusConditionFrom(move.status)!,
    };
  }
  if (isOnly('boosts') && category === 'status') {
    const boosts = boostsFrom(move.boosts);
    if (boosts) return { kind: 'stat-stage', boosts };
  }
  if (isOnly('heal')) {
    const fraction = fractionFrom(move.heal);
    if (fraction) return { kind: 'heal', fraction };
  }
  if (isOnly('drain')) {
    const fraction = fractionFrom(move.drain);
    if (fraction) return { kind: 'drain', fraction };
  }
  if (isOnly('recoil')) {
    const fraction = fractionFrom(move.recoil);
    if (fraction) return { kind: 'recoil', fraction };
  }
  if (isOnly('multihit')) {
    const raw = move.multihit;
    const min = Array.isArray(raw) ? integer(raw[0]) : integer(raw);
    const max = Array.isArray(raw) ? integer(raw[1]) : integer(raw);
    if (
      min !== undefined &&
      max !== undefined &&
      min >= 1 &&
      max <= 10 &&
      min <= max
    ) {
      return { kind: 'multi-hit', min, max };
    }
  }
  if (isOnly('weather') && typeof move.weather === 'string') {
    const weather = WEATHER_BY_SHOWDOWN_NAME[move.weather.toLowerCase()];
    if (weather) {
      return { kind: 'weather', weather } as MoveEffect;
    }
  }
  if (isOnly('condition', 'terrain') && typeof move.terrain === 'string') {
    const terrain = TERRAIN_BY_SHOWDOWN_NAME[move.terrain.toLowerCase()];
    if (terrain) {
      return { kind: 'terrain', terrain } as MoveEffect;
    }
  }
  if (isOnly('condition', 'sideCondition') && typeof move.sideCondition === 'string') {
    const hazard = HAZARD_BY_SIDE_CONDITION[move.sideCondition];
    if (hazard) return { kind: 'hazard', hazard } as MoveEffect;
    const screen = SCREEN_BY_SIDE_CONDITION[move.sideCondition];
    if (screen) return { kind: 'screen', screen } as MoveEffect;
  }
  if (isOnly('forceSwitch') && move.forceSwitch === true) {
    return { kind: 'forced-switch', direction: 'target' };
  }
  if (isOnly('selfSwitch') && move.selfSwitch === true) {
    return { kind: 'self-switch' };
  }
  if (isOnly('secondary')) {
    const secondary = secondaryFrom(move.secondary);
    if (secondary) return { kind: 'secondary', secondary };
  }
  return bespoke;
}

function readMoveName(
  names: Map<string, string>,
  moveId: string,
  issues: ValidationIssue[],
): string | null {
  const name = names.get(moveId);
  if (name === undefined) {
    issues.push(
      validationIssue(
        'UPSTREAM-SCHEMA',
        'cache.pokeapi.data/v2/csv/move_names.csv',
        `PokeAPI has no English name for move id ${moveId}.`,
        'an English move name',
        undefined,
      ),
    );
    return null;
  }
  return name;
}

function toMoveRecord(
  row: CsvRow,
  name: string,
  showdown: ShowdownMoveEntry,
  issues: ValidationIssue[],
): MoveRecord | null {
  const id = row.identifier!;
  const location = `canonical/moves.json.records.${id}`;
  const move = showdown.move;
  const fail = (field: string, message: string, expected?: unknown, actual?: unknown): null => {
    issues.push(
      validationIssue('UPSTREAM-SCHEMA', `${location}.${field}`, message, expected, actual),
    );
    return null;
  };

  if (typeof move.type !== 'string' || !typeIdSchema.safeParse(move.type.toLowerCase()).success) {
    return fail('type', 'Showdown move type is not one of the accepted types.', [...TYPE_IDS], move.type);
  }
  if (typeof move.category !== 'string') {
    return fail('category', 'Showdown move category is missing.');
  }
  const category = move.category.toLowerCase();
  if (category !== 'physical' && category !== 'special' && category !== 'status') {
    return fail('category', 'Showdown move category is not accepted.', ['physical', 'special', 'status'], move.category);
  }
  if (typeof move.target !== 'string') {
    return fail('target', 'Showdown move target is missing.');
  }
  const target = kebabTarget(move.target);
  if (!(MOVE_TARGETS as readonly string[]).includes(target)) {
    return fail('target', 'Showdown move target is not accepted.', [...MOVE_TARGETS], target);
  }

  const accuracy =
    move.accuracy === true
      ? null
      : integer(move.accuracy);
  if (accuracy === undefined || (accuracy !== null && (accuracy < 1 || accuracy > 100))) {
    return fail('accuracy', 'Showdown move accuracy must be true (cannot miss) or 1-100.', 'true or 1-100', move.accuracy);
  }

  let basePower: number | null;
  if (category === 'status') {
    basePower = null;
  } else if (
    move.basePowerCallback !== undefined ||
    move.damage !== undefined ||
    move.damageCallback !== undefined ||
    move.ohko !== undefined
  ) {
    basePower = null;
  } else {
    const power = integer(move.basePower);
    if (power === undefined || power < 0) {
      return fail('basePower', 'Showdown move base power is not an integer.', 'a non-negative integer', move.basePower);
    }
    basePower = power === 0 ? null : power;
  }

  const pp = integer(move.pp);
  if (pp === undefined || pp <= 0) {
    return fail('pp', 'Showdown move PP must be a positive integer.', 'a positive integer', move.pp);
  }
  const priority = integer(move.priority);
  if (priority === undefined || priority < -7 || priority > 7) {
    return fail('priority', 'Showdown move priority must be an integer in -7..7.', '-7..7', move.priority);
  }
  const critRatio = move.critRatio === undefined ? 1 : integer(move.critRatio);
  if (critRatio === undefined || critRatio < 1 || critRatio > 7) {
    return fail('critStage', 'Showdown move critRatio must be an integer in 1..7.', '1..7', move.critRatio);
  }

  if (!isRecord(move.flags)) {
    return fail('flags', 'Showdown move flags are missing.');
  }
  const flagIds = new Set<string>(MOVE_FLAG_IDS);
  const flags: string[] = [];
  for (const [flag, value] of Object.entries(move.flags)) {
    if (!value) continue;
    if (!flagIds.has(flag)) {
      return fail('flags', `Showdown move flag "${flag}" is not accepted.`, [...MOVE_FLAG_IDS], flag);
    }
    flags.push(flag);
  }
  flags.sort(compareRecordIds);

  const record = {
    id,
    name,
    type: move.type.toLowerCase(),
    category,
    target: target as MoveTarget,
    basePower,
    accuracy,
    pp,
    priority,
    critStage: critRatio - 1,
    flags,
    effect: deriveMoveEffect(move, id),
  };
  const parsed = moveRecordSchema.safeParse(record);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      issues.push(
        validationIssue(
          'CONTENT-SCHEMA',
          `${location}.${issue.path.join('.')}`,
          issue.message,
        ),
      );
    }
    return null;
  }
  return parsed.data;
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

export async function importMoves(
  contentDirInput: string,
  cacheDirInput: string,
): Promise<MovesImportResult> {
  const contentDir = path.resolve(contentDirInput);
  const cacheDir = path.resolve(cacheDirInput);
  const issues: ValidationIssue[] = [];
  const empty = (): MovesImportResult => ({
    issues,
    files: new Map(),
    rejections: [],
    moveCount: 0,
    records: {},
  });

  const design = loadJsonFile({
    filePath: path.join(contentDir, 'design/moves.json'),
    location: 'design/moves.json',
    schema: movesDesignFileSchema,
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
          `design/moves.json.records[${index}].id`,
          `Duplicate move "${entry.id}" in the design allowlist.`,
          'unique move id',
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
          `design/moves.json.outOfScope[${index}].id`,
          `Move "${entry.id}" is both in scope and out of scope.`,
          'out-of-scope move',
          entry.id,
        ),
      );
    }
  });
  if (issues.length > 0) return empty();
  allowlist.sort(compareRecordIds);

  const movesText = await readPinnedFile(
    cacheDir,
    'pokeapi',
    'data/v2/csv/moves.csv',
    issues,
  );
  const namesText = await readPinnedFile(
    cacheDir,
    'pokeapi',
    'data/v2/csv/move_names.csv',
    issues,
  );
  const showdownText = await readPinnedFile(
    cacheDir,
    'showdown',
    'data/moves.ts',
    issues,
  );
  if (movesText === null || namesText === null || showdownText === null) {
    return empty();
  }

  const pokeapiRows = parseCsv(movesText);
  const pokeapiByIdentifier = new Map<string, CsvRow>();
  const pokeapiById = new Map<string, CsvRow>();
  pokeapiRows.forEach((row, index) => {
    const identifier = row.identifier;
    const numericId = row.id;
    if (!identifier || !numericId || !/^\d+$/.test(numericId)) {
      issues.push(
        validationIssue(
          'UPSTREAM-SCHEMA',
          `cache.pokeapi.data/v2/csv/moves.csv[${index}]`,
          'PokeAPI move row needs a numeric id and an identifier.',
        ),
      );
      return;
    }
    if (pokeapiByIdentifier.has(identifier) || pokeapiById.has(numericId)) {
      issues.push(
        validationIssue(
          'UPSTREAM-SCHEMA',
          `cache.pokeapi.data/v2/csv/moves.csv[${index}]`,
          `Duplicate PokeAPI move "${identifier}".`,
        ),
      );
      return;
    }
    pokeapiByIdentifier.set(identifier, row);
    pokeapiById.set(numericId, row);
  });

  const namesByMoveId = new Map<string, string>();
  parseCsv(namesText).forEach((row, index) => {
    if (row.local_language_id !== '9') return;
    const moveId = row.move_id;
    const name = row.name;
    if (!moveId || !name) {
      issues.push(
        validationIssue(
          'UPSTREAM-SCHEMA',
          `cache.pokeapi.data/v2/csv/move_names.csv[${index}]`,
          'PokeAPI move name row needs a move id and a name.',
        ),
      );
      return;
    }
    if (namesByMoveId.has(moveId)) {
      issues.push(
        validationIssue(
          'UPSTREAM-SCHEMA',
          `cache.pokeapi.data/v2/csv/move_names.csv[${index}]`,
          `Duplicate English name for PokeAPI move id ${moveId}.`,
        ),
      );
      return;
    }
    namesByMoveId.set(moveId, name);
  });

  let showdownTable: unknown;
  try {
    showdownTable = parseShowdownTable(showdownText, 'Moves');
  } catch (error) {
    issues.push(
      validationIssue(
        'UPSTREAM-SCHEMA',
        'cache.showdown.data/moves.ts',
        `Pinned Showdown moves cannot be parsed: ${error instanceof Error ? error.message : String(error)}`,
      ),
    );
    return empty();
  }
  if (!isRecord(showdownTable)) {
    issues.push(
      validationIssue(
        'UPSTREAM-SCHEMA',
        'cache.showdown.data/moves.ts',
        'Pinned Showdown moves table is not an object.',
      ),
    );
    return empty();
  }

  const showdownEntries: ShowdownMoveEntry[] = [];
  for (const key of Object.keys(showdownTable).sort(compareRecordIds)) {
    const move = showdownTable[key];
    if (!isRecord(move) || integer(move.num) === undefined) {
      issues.push(
        validationIssue(
          'UPSTREAM-SCHEMA',
          `cache.showdown.data/moves.ts[${key}]`,
          'Pinned Showdown move entry needs an object with a numeric num.',
        ),
      );
      continue;
    }
    showdownEntries.push({ key, move });
  }
  if (issues.length > 0) return empty();

  const showdownByNum = new Map<number, ShowdownMoveEntry[]>();
  for (const entry of showdownEntries) {
    const num = integer(entry.move.num)!;
    const bucket = showdownByNum.get(num);
    if (bucket) bucket.push(entry);
    else showdownByNum.set(num, [entry]);
  }

  const allowlistSet = new Set(allowlist);
  const outOfScopeById = new Map(
    (design.outOfScope ?? []).map((entry) => [entry.id, entry]),
  );
  const rejections: RejectionRecord[] = [];
  const reject = (
    source: 'pokeapi' | 'showdown',
    id: string,
    lookupId: string | undefined,
  ): void => {
    const configured = lookupId === undefined ? undefined : outOfScopeById.get(lookupId);
    rejections.push({
      family: 'moves',
      source,
      id,
      reason: configured?.reason ?? 'MOVE-OUT-OF-SCOPE',
      detail:
        configured?.detail ??
        'Not in the in-scope move allowlist in design/moves.json.',
    });
  };

  for (const row of pokeapiRows) {
    const identifier = row.identifier!;
    if (!allowlistSet.has(identifier)) {
      reject('pokeapi', identifier, identifier);
    }
  }
  for (const entry of showdownEntries) {
    const num = integer(entry.move.num)!;
    const mappedIdentifier = pokeapiById.get(String(num))?.identifier;
    if (mappedIdentifier !== undefined && allowlistSet.has(mappedIdentifier)) continue;
    reject('showdown', entry.key, mappedIdentifier);
  }

  const canonicalMoves: Record<string, MoveRecord> = {};
  const crosswalkMoves: Record<string, unknown> = {};
  for (const id of allowlist) {
    const row = pokeapiByIdentifier.get(id);
    if (!row) {
      issues.push(
        validationIssue(
          'SCOPE-ALLOWLIST-MISSING-UPSTREAM',
          'design/moves.json.records',
          `Allowed move "${id}" is missing from the PokeAPI move table.`,
          'a pinned PokeAPI move',
          id,
        ),
      );
      continue;
    }
    const name = readMoveName(namesByMoveId, row.id!, issues);
    if (name === null) continue;
    const candidates = showdownByNum.get(Number(row.id)) ?? [];
    if (candidates.length !== 1) {
      issues.push(
        validationIssue(
          'UPSTREAM-SCHEMA',
          'cache.showdown.data/moves.ts',
          `Allowed move "${id}" must map to exactly one Showdown move by num ${row.id}.`,
          1,
          candidates.length,
        ),
      );
      continue;
    }
    const showdown = candidates[0]!;
    const record = toMoveRecord(row, name, showdown, issues);
    if (!record) continue;
    canonicalMoves[id] = record;
    crosswalkMoves[id] = {
      pokeapi: { id: Number(row.id), identifier: row.identifier },
      showdown: { key: showdown.key, num: Number(row.id) },
    };
  }
  if (issues.length > 0) return empty();

  rejections.sort(compareRejections);
  const files = new Map<string, string>();
  files.set(
    'canonical/moves.json',
    contentJson({ schemaVersion: 1, family: 'moves', records: canonicalMoves }),
  );
  files.set(
    'crosswalk/moves.json',
    contentJson({ schemaVersion: 1, family: 'moves', records: crosswalkMoves }),
  );
  return {
    issues,
    files,
    rejections,
    moveCount: Object.keys(canonicalMoves).length,
    records: canonicalMoves,
  };
}
