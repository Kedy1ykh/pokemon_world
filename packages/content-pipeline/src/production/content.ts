import { readdirSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import {
  ABILITY_FAMILY_ID,
  BASE_TABLE_FAMILY_IDS,
  BATTLE_RULES_ID,
  CONTENT_FORMAT_VERSION,
  HANDLER_REGISTRY,
  MOVE_FAMILY_ID,
  PRODUCTION_QUEST_HANDLER_REGISTRY,
  QUEST_FAMILY_IDS,
  TYPE_IDS,
  abilityRecordSchema,
  battleRulesSchema,
  canonicalJson,
  computeContentVersion,
  contentHashDigest,
  moveRecordSchema,
  natureSchema,
  sha256Hex,
  typeChartRowSchema,
  typeRecordSchema,
  utf8ByteLength,
  validateContentManifest,
  validationIssue,
  type ContentChunk,
  type ContentFamily,
  type ContentManifest,
  type ContentManifestBody,
  type MoveRecord,
  type QuestHandlerDeclaration,
  type ValidationIssue,
} from '@pokeworld/core';
import { validateUpstreamLock } from './baseSources';
import { validateAbilitiesRequiredFiles } from './importAbilities';
import { validateMovesRequiredFiles } from './importMoves';
import { appendPath, compareRecordIds, deepEqual, loadJsonFile } from './json';
import { productionReport, type ProductionCounts, type ProductionReport } from './report';
import {
  abilitiesDesignFileSchema,
  battleRulesDesignFileSchema,
  canonicalAbilitiesFileSchema,
  canonicalMovesFileSchema,
  canonicalNaturesFileSchema,
  canonicalTypeChartFileSchema,
  canonicalTypesFileSchema,
  crosswalkMovesFileSchema,
  crosswalkAbilitiesFileSchema,
  crosswalkNaturesFileSchema,
  crosswalkTypesFileSchema,
  movesDesignFileSchema,
  overridesFileSchema,
  rejectionReportSchema,
  typesDesignFileSchema,
  type AbilitiesDesignFile,
  type MovesDesignFile,
  type Override,
  type RejectionReport,
  type TypesDesignFile,
} from './schemas';
import { UPSTREAM_LOCK_FILE, upstreamLockSchema } from './upstream';
import type { FamilyRecords } from './familyRecords';
import {
  loadQuestContent,
  referenceCatalogFromFamilies,
  validateQuestManifestPlacement,
  type QuestCorpusExpectations,
  type QuestReferenceCatalog,
} from './quests';

const EXPECTED_TYPE_IDS = [...TYPE_IDS].sort(compareRecordIds);
const EXPECTED_NATURE_IDS = [
  'adamant',
  'bashful',
  'bold',
  'brave',
  'calm',
  'careful',
  'docile',
  'gentle',
  'hardy',
  'hasty',
  'impish',
  'jolly',
  'lax',
  'lonely',
  'mild',
  'modest',
  'naive',
  'naughty',
  'quiet',
  'quirky',
  'rash',
  'relaxed',
  'sassy',
  'serious',
  'timid',
];
const EXPECTED_MOVE_COUNT = 778;
const EXPECTED_ABILITY_COUNT = 295;
const EXCLUDED_MOVE_IDS = [
  'aromatic-mist',
  'celebrate',
  'coaching',
  'dragon-cheer',
  'frustration',
  'hail',
  'happy-hour',
  'helping-hand',
  'hidden-power',
  'return',
  'tera-blast',
] as const;

interface CanonicalFamilyDefinition {
  family: string;
  file: string;
  envelopeSchema: z.ZodTypeAny;
  recordSchema: z.ZodTypeAny;
  crosswalk?: {
    file: string;
    schema: z.ZodTypeAny;
    requiredSources: readonly string[];
  };
}

const CANONICAL_FAMILIES: readonly CanonicalFamilyDefinition[] = [
  {
    family: BASE_TABLE_FAMILY_IDS.types,
    file: 'canonical/types.json',
    envelopeSchema: canonicalTypesFileSchema,
    recordSchema: typeRecordSchema,
    crosswalk: {
      file: 'crosswalk/types.json',
      schema: crosswalkTypesFileSchema,
      requiredSources: ['pokeapi', 'showdown'],
    },
  },
  {
    family: BASE_TABLE_FAMILY_IDS.typeChart,
    file: 'canonical/type-chart.json',
    envelopeSchema: canonicalTypeChartFileSchema,
    recordSchema: typeChartRowSchema,
  },
  {
    family: BASE_TABLE_FAMILY_IDS.natures,
    file: 'canonical/natures.json',
    envelopeSchema: canonicalNaturesFileSchema,
    recordSchema: natureSchema,
    crosswalk: {
      file: 'crosswalk/natures.json',
      schema: crosswalkNaturesFileSchema,
      requiredSources: ['showdown'],
    },
  },
  {
    family: MOVE_FAMILY_ID,
    file: 'canonical/moves.json',
    envelopeSchema: canonicalMovesFileSchema,
    recordSchema: moveRecordSchema,
    crosswalk: {
      file: 'crosswalk/moves.json',
      schema: crosswalkMovesFileSchema,
      requiredSources: ['pokeapi', 'showdown'],
    },
  },
  {
    family: ABILITY_FAMILY_ID,
    file: 'canonical/abilities.json',
    envelopeSchema: canonicalAbilitiesFileSchema,
    recordSchema: abilityRecordSchema,
    crosswalk: {
      file: 'crosswalk/abilities.json',
      schema: crosswalkAbilitiesFileSchema,
      requiredSources: ['pokeapi', 'showdown'],
    },
  },
];

interface LoadedProductionContent {
  issues: ValidationIssue[];
  counts: ProductionCounts;
  families: Map<string, FamilyRecords>;
  designTypes: TypesDesignFile | null;
  designMoves: MovesDesignFile | null;
  designAbilities: AbilitiesDesignFile | null;
}

interface BundlePlan {
  manifest: ContentManifest;
  files: Map<string, string>;
  contentVersion: string;
}

function isWholeRecordPath(fieldPath: string): boolean {
  return fieldPath === '' || fieldPath === '$' || fieldPath === '*' || fieldPath === '.';
}

function isDesignPath(fieldPath: string): boolean {
  return fieldPath === 'design' || fieldPath.startsWith('design.');
}

function overridePathSegments(fieldPath: string): string[] | null {
  const segments = fieldPath.split('.');
  for (const segment of segments) {
    if (
      segment.length === 0 ||
      segment === '__proto__' ||
      segment === 'prototype' ||
      segment === 'constructor'
    ) {
      return null;
    }
  }
  return segments;
}

function rejectionCounts(records: readonly RejectionRecordShape[]) {
  const count = (key: string, target: Record<string, number>): void => {
    target[key] = (target[key] ?? 0) + 1;
  };
  const byFamily: Record<string, number> = {};
  const bySource: Record<string, number> = {};
  const byReason: Record<string, number> = {};
  for (const record of records) {
    count(record.family, byFamily);
    count(record.source, bySource);
    count(record.reason, byReason);
  }
  return { total: records.length, byFamily, bySource, byReason };
}

interface RejectionRecordShape {
  family: string;
  source: string;
  id: string;
  reason: string;
  detail: string;
}

function compareRejectionRecords(
  left: RejectionRecordShape,
  right: RejectionRecordShape,
): number {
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

function applyOverrides(
  contentDir: string,
  canonical: Map<string, FamilyRecords>,
  issues: ValidationIssue[],
): void {
  const overridesDir = path.join(contentDir, 'overrides');
  let names: string[] = [];
  try {
    names = readdirSync(overridesDir)
      .filter((name) => name.endsWith('.json'))
      .sort(compareRecordIds);
  } catch {
    names = [];
  }
  for (const name of names) {
    const location = `overrides/${name}`;
    const parsed = loadJsonFile({
      filePath: path.join(overridesDir, name),
      location,
      schema: overridesFileSchema,
      schemaCode: 'CONTENT-OVERRIDE-SCHEMA',
      issues,
    });
    if (!parsed) continue;
    const expectedFamily = name.slice(0, -'.json'.length);
    if (parsed.family !== expectedFamily) {
      issues.push(
        validationIssue(
          'CONTENT-OVERRIDE-FAMILY',
          `${location}.family`,
          `Override file family "${parsed.family}" must match its file name.`,
          expectedFamily,
          parsed.family,
        ),
      );
      continue;
    }
    const definition = CANONICAL_FAMILIES.find(
      (candidate) => candidate.family === parsed.family,
    );
    const target = canonical.get(parsed.family);
    if (!definition || !target) {
      issues.push(
        validationIssue(
          'CONTENT-OVERRIDE-FAMILY',
          `${location}.family`,
          `Override family "${parsed.family}" is not a canonical family.`,
          CANONICAL_FAMILIES.map((candidate) => candidate.family),
          parsed.family,
        ),
      );
      continue;
    }
    const seen = new Set<string>();
    parsed.overrides.forEach((override: Override, index: number) => {
      const overrideLocation = `${location}.overrides[${index}]`;
      if (isWholeRecordPath(override.path)) {
        issues.push(
          validationIssue(
            'CONTENT-OVERRIDE-WHOLE-RECORD',
            overrideLocation,
            'Whole-record replacement is not supported; an override must name one field path.',
            'one field path',
            override.path,
          ),
        );
        return;
      }
      if (isDesignPath(override.path)) {
        issues.push(
          validationIssue(
            'CONTENT-OVERRIDE-DESIGN-FIELD',
            overrideLocation,
            'Design fields cannot be overridden.',
            'a canonical field path',
            override.path,
          ),
        );
        return;
      }
      const key = `${override.entity}\u0000${override.path}`;
      if (seen.has(key)) {
        issues.push(
          validationIssue(
            'CONTENT-OVERRIDE-DUPLICATE',
            overrideLocation,
            `Duplicate override for entity "${override.entity}" and path "${override.path}".`,
            'one override per entity and field path',
            `${override.entity}.${override.path}`,
          ),
        );
        return;
      }
      seen.add(key);

      const record = target.records[override.entity];
      if (!record) {
        issues.push(
          validationIssue(
            'CONTENT-OVERRIDE-TARGET',
            overrideLocation,
            `Override targets unknown entity "${override.entity}" in family "${parsed.family}".`,
            'an existing canonical record',
            override.entity,
          ),
        );
        return;
      }
      const segments = overridePathSegments(override.path);
      if (!segments) {
        issues.push(
          validationIssue(
            'CONTENT-OVERRIDE-PATH',
            overrideLocation,
            `Override path "${override.path}" is not a valid field path.`,
            'a dot-separated field path without empty or reserved segments',
            override.path,
          ),
        );
        return;
      }
      let container: Record<string, unknown> = record;
      for (const segment of segments.slice(0, -1)) {
        const next = container[segment];
        if (typeof next !== 'object' || next === null || Array.isArray(next)) {
          issues.push(
            validationIssue(
              'CONTENT-OVERRIDE-PATH',
              overrideLocation,
              `Override path "${override.path}" does not resolve through an object field.`,
              'an existing object field',
              segment,
            ),
          );
          return;
        }
        container = next as Record<string, unknown>;
      }
      const leaf = segments[segments.length - 1]!;
      const hasLeaf = Object.prototype.hasOwnProperty.call(container, leaf);
      if (override.operation === 'set') {
        if (hasLeaf && deepEqual(container[leaf], override.value)) {
          issues.push(
            validationIssue(
              'CONTENT-OVERRIDE-STALE',
              overrideLocation,
              `Override for "${override.entity}.${override.path}" no longer changes the imported value.`,
              'a value different from the canonical value',
              override.value,
            ),
          );
          return;
        }
        container[leaf] = override.value;
      } else {
        if (!hasLeaf) {
          issues.push(
            validationIssue(
              'CONTENT-OVERRIDE-STALE',
              overrideLocation,
              `Override for "${override.entity}.${override.path}" removes a field that is already absent.`,
              'an existing canonical field',
              undefined,
            ),
          );
          return;
        }
        delete container[leaf];
      }
      const revalidated = definition.recordSchema.safeParse(record);
      if (!revalidated.success) {
        for (const issue of revalidated.error.issues) {
          issues.push(
            validationIssue(
              'CONTENT-OVERRIDE-VALUE',
              appendPath(overrideLocation, issue.path),
              `Override produced an invalid value: ${issue.message}`,
            ),
          );
        }
      }
    });
  }
}

function loadCanonicalFamilies(
  contentDir: string,
  issues: ValidationIssue[],
): Map<string, FamilyRecords> {
  const canonical = new Map<string, FamilyRecords>();
  for (const definition of CANONICAL_FAMILIES) {
    const parsed = loadJsonFile({
      filePath: path.join(contentDir, definition.file),
      location: definition.file,
      schema: definition.envelopeSchema,
      schemaCode: 'CONTENT-SCHEMA',
      issues,
    });
    if (!parsed) continue;
    const familyFile = parsed as {
      schemaVersion: number;
      records: Record<string, Record<string, unknown>>;
    };
    for (const [id, record] of Object.entries(familyFile.records)) {
      if (record.id !== id) {
        issues.push(
          validationIssue(
            'CONTENT-SCHEMA',
            `${definition.file}.records.${id}.id`,
            `Record key "${id}" does not match its stored id.`,
            id,
            record.id,
          ),
        );
      }
    }
    canonical.set(definition.family, {
      schemaVersion: familyFile.schemaVersion,
      records: familyFile.records,
    });
  }
  return canonical;
}

function loadDesign(
  contentDir: string,
  issues: ValidationIssue[],
): {
  designTypes: TypesDesignFile | null;
  designMoves: MovesDesignFile | null;
  designAbilities: AbilitiesDesignFile | null;
  battleRulesFamily: FamilyRecords | null;
} {
  const designTypes = loadJsonFile({
    filePath: path.join(contentDir, 'design/types.json'),
    location: 'design/types.json',
    schema: typesDesignFileSchema,
    schemaCode: 'CONTENT-SCHEMA',
    issues,
  });
  const designMoves = loadJsonFile({
    filePath: path.join(contentDir, 'design/moves.json'),
    location: 'design/moves.json',
    schema: movesDesignFileSchema,
    schemaCode: 'CONTENT-SCHEMA',
    issues,
  });
  const designAbilities = loadJsonFile({
    filePath: path.join(contentDir, 'design/abilities.json'),
    location: 'design/abilities.json',
    schema: abilitiesDesignFileSchema,
    schemaCode: 'CONTENT-SCHEMA',
    issues,
  });
  const battleRulesFile = loadJsonFile({
    filePath: path.join(contentDir, 'design/battle-rules.json'),
    location: 'design/battle-rules.json',
    schema: battleRulesDesignFileSchema,
    schemaCode: 'CONTENT-SCHEMA',
    issues,
  });
  let battleRulesFamily: FamilyRecords | null = null;
  if (battleRulesFile) {
    const records: Record<string, Record<string, unknown>> = {};
    battleRulesFile.records.forEach((record, index) => {
      if (records[record.id] !== undefined) {
        issues.push(
          validationIssue(
            'CONTENT-DUPLICATE-RECORD',
            `design/battle-rules.json.records[${index}].id`,
            `Duplicate battle-rules record "${record.id}".`,
            'unique record id',
            record.id,
          ),
        );
        return;
      }
      records[record.id] = record as unknown as Record<string, unknown>;
    });
    battleRulesFamily = {
      schemaVersion: battleRulesFile.schemaVersion,
      records,
    };
  }
  return { designTypes, designMoves, designAbilities, battleRulesFamily };
}

function validateCanonicalCrosswalk(
  definition: CanonicalFamilyDefinition,
  canonicalRecords: Record<string, Record<string, unknown>>,
  contentDir: string,
  issues: ValidationIssue[],
): void {
  const crosswalk = definition.crosswalk;
  if (!crosswalk) return;
  const parsed = loadJsonFile({
    filePath: path.join(contentDir, crosswalk.file),
    location: crosswalk.file,
    schema: crosswalk.schema,
    schemaCode: 'CROSSWALK-SCHEMA',
    issues,
  });
  if (!parsed) return;
  const records = (parsed as { records: Record<string, Record<string, unknown>> }).records;
  for (const id of Object.keys(canonicalRecords).sort(compareRecordIds)) {
    const entry = records[id];
    if (!entry) {
      issues.push(
        validationIssue(
          'CROSSWALK-RECORD-MISSING',
          `${crosswalk.file}.records.${id}`,
          `Canonical record "${id}" has no upstream crosswalk row.`,
          'a crosswalk row',
          undefined,
        ),
      );
      continue;
    }
    for (const source of crosswalk.requiredSources) {
      if (entry[source] === undefined) {
        issues.push(
          validationIssue(
            'CROSSWALK-SOURCE-MISSING',
            `${crosswalk.file}.records.${id}.${source}`,
            `Crosswalk row "${id}" is missing its ${source} source id.`,
            source,
            undefined,
          ),
        );
      }
    }
  }
  for (const id of Object.keys(records).sort(compareRecordIds)) {
    if (canonicalRecords[id] === undefined) {
      issues.push(
        validationIssue(
          'CROSSWALK-EXTRA',
          `${crosswalk.file}.records.${id}`,
          `Crosswalk row "${id}" does not map a canonical record.`,
          'a canonical record id',
          id,
        ),
      );
    }
  }
}

function validateRejectionReport(
  contentDir: string,
  canonicalTypes: Record<string, Record<string, unknown>>,
  designTypes: TypesDesignFile | null,
  canonicalMoves: Record<string, Record<string, unknown>>,
  designMoves: MovesDesignFile | null,
  canonicalAbilities: Record<string, Record<string, unknown>>,
  designAbilities: AbilitiesDesignFile | null,
  issues: ValidationIssue[],
): RejectionReport | null {
  const report = loadJsonFile({
    filePath: path.join(contentDir, 'rejection-report.json'),
    location: 'rejection-report.json',
    schema: rejectionReportSchema,
    schemaCode: 'REJECTION-SCHEMA',
    issues,
  });
  if (!report) return null;
  const computed = rejectionCounts(report.records);
  if (!deepEqual(computed, report.counts)) {
    issues.push(
      validationIssue(
        'REJECTION-COUNTS',
        'rejection-report.json.counts',
        'Rejection report counts do not match its records.',
        computed,
        report.counts,
      ),
    );
  }
  const sorted = [...report.records].sort(compareRejectionRecords);
  if (
    sorted.some((record, index) => !deepEqual(record, report.records[index])) ||
    report.records.length !== sorted.length
  ) {
    issues.push(
      validationIssue(
        'REJECTION-ORDER',
        'rejection-report.json.records',
        'Rejection report records are not in deterministic order.',
        sorted.map((record) => `${record.id}${record.source}`),
        report.records.map((record) => `${record.id}${record.source}`),
      ),
    );
  }
  const validateFamily = (
    family: string,
    label: string,
    canonicalRecords: Record<string, Record<string, unknown>>,
    allowlist: Set<string>,
    outOfScope: readonly { id: string }[] | undefined,
    designFile: string,
    canonicalFile: string,
    admittedCode: string,
  ): void => {
    const capitalised = `${label[0]!.toUpperCase()}${label.slice(1)}`;
    outOfScope?.forEach((entry, index) => {
      if (
        !report.records.some(
          (record) => record.family === family && record.id === entry.id,
        )
      ) {
        issues.push(
          validationIssue(
            'REJECTION-MISSING',
            `rejection-report.json.records`,
            `Out-of-scope ${label} "${entry.id}" has no rejection record.`,
            entry.id,
            undefined,
          ),
        );
      }
      if (allowlist.has(entry.id)) {
        issues.push(
          validationIssue(
            'SCOPE-ALLOWLIST-OVERLAP',
            `${designFile}.outOfScope[${index}].id`,
            `${capitalised} "${entry.id}" is both in scope and out of scope.`,
            `out-of-scope ${label}`,
            entry.id,
          ),
        );
      }
    });
    const reportIds = new Set(
      report.records
        .filter((record) => record.family === family)
        .map((record) => record.id),
    );
    for (const id of reportIds) {
      if (allowlist.has(id)) {
        issues.push(
          validationIssue(
            'REJECTION-CONFLICT',
            `rejection-report.json.records`,
            `Rejected ${label} "${id}" is in the in-scope allowlist.`,
            `an out-of-scope ${label} id`,
            id,
          ),
        );
      }
      if (canonicalRecords[id] !== undefined) {
        issues.push(
          validationIssue(
            admittedCode,
            `${canonicalFile}.records.${id}`,
            `Out-of-scope ${label} "${id}" is present in canonical data.`,
            'no canonical record',
            id,
          ),
        );
      }
    }
  };

  validateFamily(
    'types',
    'type',
    canonicalTypes,
    new Set(designTypes?.records.map((entry) => entry.id) ?? []),
    designTypes?.outOfScope,
    'design/types.json',
    'canonical/types.json',
    'SCOPE-REJECTED-TYPE-ADMITTED',
  );
  validateFamily(
    'moves',
    'move',
    canonicalMoves,
    new Set(designMoves?.records.map((entry) => entry.id) ?? []),
    designMoves?.outOfScope,
    'design/moves.json',
    'canonical/moves.json',
    'SCOPE-REJECTED-MOVE-ADMITTED',
  );
  validateFamily(
    'abilities',
    'ability',
    canonicalAbilities,
    new Set(designAbilities?.records.map((entry) => entry.id) ?? []),
    designAbilities?.outOfScope,
    'design/abilities.json',
    'canonical/abilities.json',
    'SCOPE-REJECTED-ABILITY-ADMITTED',
  );
  return report;
}

function validateMoveFacts(
  families: ReadonlyMap<string, FamilyRecords>,
  designMoves: MovesDesignFile | null,
  issues: ValidationIssue[],
): void {
  const moveRecords = families.get(MOVE_FAMILY_ID)?.records ?? {};
  const moveIds = Object.keys(moveRecords).sort(compareRecordIds);
  if (moveIds.length !== EXPECTED_MOVE_COUNT) {
    issues.push(
      validationIssue(
        'CONTENT-COUNT-MOVES',
        'canonical/moves.json.records',
        `Expected ${EXPECTED_MOVE_COUNT} in-scope moves, found ${moveIds.length}.`,
        EXPECTED_MOVE_COUNT,
        moveIds.length,
      ),
    );
  }

  if (designMoves) {
    if (designMoves.records.length !== EXPECTED_MOVE_COUNT) {
      issues.push(
        validationIssue(
          'CONTENT-COUNT-MOVE-ALLOWLIST',
          'design/moves.json.records',
          `Expected ${EXPECTED_MOVE_COUNT} in-scope moves in the design allowlist, found ${designMoves.records.length}.`,
          EXPECTED_MOVE_COUNT,
          designMoves.records.length,
        ),
      );
    }
    const allowlist = new Set<string>();
    designMoves.records.forEach((entry, index) => {
      if (allowlist.has(entry.id)) {
        issues.push(
          validationIssue(
            'SCOPE-ALLOWLIST-DUPLICATE',
            `design/moves.json.records[${index}].id`,
            `Duplicate move "${entry.id}" in the design allowlist.`,
            'unique move id',
            entry.id,
          ),
        );
      }
      allowlist.add(entry.id);
    });
    for (const entry of designMoves.records) {
      if (moveRecords[entry.id] === undefined) {
        issues.push(
          validationIssue(
            'SCOPE-CANONICAL-MISSING',
            `canonical/moves.json.records.${entry.id}`,
            `Allowed move "${entry.id}" is missing from canonical data.`,
            'a canonical move record',
            undefined,
          ),
        );
      }
    }
    for (const id of moveIds) {
      if (!allowlist.has(id)) {
        issues.push(
          validationIssue(
            'SCOPE-CANONICAL-OUTSIDE-ALLOWLIST',
            `canonical/moves.json.records.${id}`,
            `Canonical move "${id}" is outside the design allowlist.`,
            'an allowed move id',
            id,
          ),
        );
      }
    }
  }

  for (const id of EXCLUDED_MOVE_IDS) {
    if (moveRecords[id] !== undefined) {
      issues.push(
        validationIssue(
          'MOVE-EXCLUDED-PRESENT',
          `canonical/moves.json.records.${id}`,
          `Excluded move "${id}" must not be present in canonical data.`,
          'no canonical record',
          id,
        ),
      );
    }
  }

  const typeRecords = families.get(BASE_TABLE_FAMILY_IDS.types)?.records ?? {};
  for (const id of moveIds) {
    const move = moveRecords[id] as unknown as MoveRecord;
    if (typeRecords[move.type] === undefined) {
      issues.push(
        validationIssue(
          'MOVE-TYPE-UNKNOWN',
          `canonical/moves.json.records.${id}.type`,
          `Move "${id}" references type "${move.type}" which is absent from the canonical type table.`,
          'an existing type id',
          move.type,
        ),
      );
    }
    if (move.effect.kind === 'bespoke') {
      if (!HANDLER_REGISTRY.has('move', move.effect.handlerId)) {
        issues.push(
          validationIssue(
            'MOVE-HANDLER-UNREGISTERED',
            `canonical/moves.json.records.${id}.effect.handlerId`,
            `Move "${id}" handler "${move.effect.handlerId}" is not declared in the code-owned handler registry.`,
            'a registered move handler',
            move.effect.handlerId,
          ),
        );
      }
    }
    if (move.category === 'status' && move.basePower !== null) {
      issues.push(
        validationIssue(
          'MOVE-STATUS-BASE-POWER',
          `canonical/moves.json.records.${id}.basePower`,
          `Status move "${id}" must have a null base power.`,
          null,
          move.basePower,
        ),
      );
    }
  }
}

function validateAbilityFacts(
  families: ReadonlyMap<string, FamilyRecords>,
  designAbilities: AbilitiesDesignFile | null,
  issues: ValidationIssue[],
): void {
  const abilityRecords = families.get(ABILITY_FAMILY_ID)?.records ?? {};
  const abilityIds = Object.keys(abilityRecords).sort(compareRecordIds);
  if (abilityIds.length !== EXPECTED_ABILITY_COUNT) {
    issues.push(
      validationIssue(
        'CONTENT-COUNT-ABILITIES',
        'canonical/abilities.json.records',
        `Expected ${EXPECTED_ABILITY_COUNT} in-scope abilities, found ${abilityIds.length}.`,
        EXPECTED_ABILITY_COUNT,
        abilityIds.length,
      ),
    );
  }

  if (designAbilities) {
    if (designAbilities.records.length !== EXPECTED_ABILITY_COUNT) {
      issues.push(
        validationIssue(
          'CONTENT-COUNT-ABILITY-ALLOWLIST',
          'design/abilities.json.records',
          `Expected ${EXPECTED_ABILITY_COUNT} in-scope abilities in the design allowlist, found ${designAbilities.records.length}.`,
          EXPECTED_ABILITY_COUNT,
          designAbilities.records.length,
        ),
      );
    }
    const allowlist = new Map<string, boolean>();
    designAbilities.records.forEach((entry, index) => {
      if (allowlist.has(entry.id)) {
        issues.push(
          validationIssue(
            'SCOPE-ALLOWLIST-DUPLICATE',
            `design/abilities.json.records[${index}].id`,
            `Duplicate ability "${entry.id}" in the design allowlist.`,
            'unique ability id',
            entry.id,
          ),
        );
      }
      allowlist.set(entry.id, entry.inertInSingles === true);
    });
    for (const entry of designAbilities.records) {
      if (abilityRecords[entry.id] === undefined) {
        issues.push(
          validationIssue(
            'SCOPE-CANONICAL-MISSING',
            `canonical/abilities.json.records.${entry.id}`,
            `Allowed ability "${entry.id}" is missing from canonical data.`,
            'a canonical ability record',
            undefined,
          ),
        );
      }
    }
    for (const id of abilityIds) {
      if (!allowlist.has(id)) {
        issues.push(
          validationIssue(
            'SCOPE-CANONICAL-OUTSIDE-ALLOWLIST',
            `canonical/abilities.json.records.${id}`,
            `Canonical ability "${id}" is outside the design allowlist.`,
            'an allowed ability id',
            id,
          ),
        );
      }
    }
    for (const entry of designAbilities.records) {
      const record = abilityRecords[entry.id];
      if (record === undefined) continue;
      const expectedInert = entry.inertInSingles === true;
      const actualInert = record.inertInSingles === true;
      if (expectedInert !== actualInert) {
        issues.push(
          validationIssue(
            'ABILITY-INERT-MISMATCH',
            `canonical/abilities.json.records.${entry.id}`,
            `Ability "${entry.id}" must ${
              expectedInert ? 'carry an inert-in-singles declaration' : 'carry a handler id'
            } to match the design allowlist.`,
            expectedInert ? 'inertInSingles' : 'handlerId',
            actualInert ? 'inertInSingles' : 'handlerId',
          ),
        );
      }
    }
  }

  for (const entry of designAbilities?.outOfScope ?? []) {
    if (abilityRecords[entry.id] !== undefined) {
      issues.push(
        validationIssue(
          'ABILITY-EXCLUDED-PRESENT',
          `canonical/abilities.json.records.${entry.id}`,
          `Excluded ability "${entry.id}" must not be present in canonical data.`,
          'no canonical record',
          entry.id,
        ),
      );
    }
  }

  for (const id of abilityIds) {
    const record = abilityRecords[id]!;
    const hasHandler = typeof record.handlerId === 'string';
    const hasInertField = Object.prototype.hasOwnProperty.call(
      record,
      'inertInSingles',
    );
    if (hasInertField && record.inertInSingles !== true) {
      issues.push(
        validationIssue(
          'ABILITY-INERT-INVALID',
          `canonical/abilities.json.records.${id}.inertInSingles`,
          `Ability "${id}" has an invalid inert-in-singles marker.`,
          true,
          record.inertInSingles,
        ),
      );
    }
    if (hasHandler === hasInertField) {
      issues.push(
        validationIssue(
          'ABILITY-DECLARATION',
          `canonical/abilities.json.records.${id}`,
          `Ability "${id}" must declare exactly one of handlerId or inertInSingles.`,
          'exactly one declaration',
          {
            handlerId: hasHandler,
            inertInSingles: hasInertField,
          },
        ),
      );
    }
    if (hasHandler) {
      const handlerId = record.handlerId as string;
      if (!HANDLER_REGISTRY.has('ability', handlerId)) {
        issues.push(
          validationIssue(
            'ABILITY-HANDLER-UNREGISTERED',
            `canonical/abilities.json.records.${id}.handlerId`,
            `Ability "${id}" handler "${handlerId}" is not declared in the code-owned handler registry.`,
            'a registered ability handler',
            handlerId,
          ),
        );
      }
    }
  }
}

function validateBaseTableFacts(
  families: ReadonlyMap<string, FamilyRecords>,
  designTypes: TypesDesignFile | null,
  issues: ValidationIssue[],
): void {
  const typeRecords = families.get(BASE_TABLE_FAMILY_IDS.types)?.records ?? {};
  const typeIds = Object.keys(typeRecords).sort(compareRecordIds);
  if (typeIds.length !== TYPE_IDS.length) {
    issues.push(
      validationIssue(
        'CONTENT-COUNT-TYPES',
        'canonical/types.json.records',
        `Expected ${TYPE_IDS.length} in-scope types, found ${typeIds.length}.`,
        TYPE_IDS.length,
        typeIds.length,
      ),
    );
  }
  if (!deepEqual(typeIds, EXPECTED_TYPE_IDS)) {
    issues.push(
      validationIssue(
        'TYPE-IDS',
        'canonical/types.json.records',
        'Canonical types must be exactly the accepted 18-type set.',
        EXPECTED_TYPE_IDS,
        typeIds,
      ),
    );
  }

  const chartRecords = families.get(BASE_TABLE_FAMILY_IDS.typeChart)?.records ?? {};
  const chartIds = Object.keys(chartRecords).sort(compareRecordIds);
  if (chartIds.length !== TYPE_IDS.length) {
    issues.push(
      validationIssue(
        'CONTENT-COUNT-TYPE-CHART',
        'canonical/type-chart.json.records',
        `Expected ${TYPE_IDS.length} type-chart rows, found ${chartIds.length}.`,
        TYPE_IDS.length,
        chartIds.length,
      ),
    );
  }
  for (const attackType of chartIds) {
    const multipliers = chartRecords[attackType]?.multipliers as
      | Record<string, unknown>
      | undefined;
    const keys = Object.keys(multipliers ?? {}).sort(compareRecordIds);
    if (!deepEqual(keys, EXPECTED_TYPE_IDS)) {
      issues.push(
        validationIssue(
          'TYPE-CHART-COMPLETE',
          `canonical/type-chart.json.records.${attackType}.multipliers`,
          `Type-chart row "${attackType}" must cover every in-scope type exactly once.`,
          EXPECTED_TYPE_IDS,
          keys,
        ),
      );
    }
  }

  const natureRecords = families.get(BASE_TABLE_FAMILY_IDS.natures)?.records ?? {};
  const natureIds = Object.keys(natureRecords).sort(compareRecordIds);
  if (natureIds.length !== EXPECTED_NATURE_IDS.length) {
    issues.push(
      validationIssue(
        'CONTENT-COUNT-NATURES',
        'canonical/natures.json.records',
        `Expected ${EXPECTED_NATURE_IDS.length} natures, found ${natureIds.length}.`,
        EXPECTED_NATURE_IDS.length,
        natureIds.length,
      ),
    );
  }
  if (!deepEqual(natureIds, EXPECTED_NATURE_IDS)) {
    issues.push(
      validationIssue(
        'NATURE-IDS',
        'canonical/natures.json.records',
        'Canonical natures must be exactly the 25 accepted natures.',
        EXPECTED_NATURE_IDS,
        natureIds,
      ),
    );
  }
  for (const id of natureIds) {
    const nature = natureRecords[id] as {
      increasedStat?: string | null;
      decreasedStat?: string | null;
    };
    const increased = nature.increasedStat ?? null;
    const decreased = nature.decreasedStat ?? null;
    const valid =
      (increased === null && decreased === null) ||
      (increased !== null && decreased !== null && increased !== decreased);
    if (!valid) {
      issues.push(
        validationIssue(
          'NATURE-MODIFIERS',
          `canonical/natures.json.records.${id}`,
          `Nature "${id}" must be neutral or raise one stat and lower a different one.`,
          'both stats present and different, or both absent',
          { increasedStat: increased, decreasedStat: decreased },
        ),
      );
    }
  }

  const battleRules = families.get(BASE_TABLE_FAMILY_IDS.battleRules)?.records ?? {};
  const battleRuleIds = Object.keys(battleRules).sort(compareRecordIds);
  if (battleRuleIds.length !== 1) {
    issues.push(
      validationIssue(
        'CONTENT-COUNT-BATTLE-RULES',
        'design/battle-rules.json.records',
        `Expected exactly one battle-rules record, found ${battleRuleIds.length}.`,
        1,
        battleRuleIds.length,
      ),
    );
  }
  const parsedRules = battleRulesSchema.safeParse(battleRules[BATTLE_RULES_ID]);
  if (parsedRules.success) {
    const rules = parsedRules.data;
    const location = `design/battle-rules.json.records.${BATTLE_RULES_ID}`;
    if (rules.levelCap !== 100) {
      issues.push(
        validationIssue(
          'RULES-LEVEL-CAP',
          `${location}.levelCap`,
          'The level cap is 100.',
          100,
          rules.levelCap,
        ),
      );
    }
    if (rules.stats.ivs !== 31) {
      issues.push(
        validationIssue(
          'RULES-STATS-IVS',
          `${location}.stats.ivs`,
          'Every Pokémon has flat 31 IVs.',
          31,
          rules.stats.ivs,
        ),
      );
    }
    if (rules.stats.evs !== 0) {
      issues.push(
        validationIssue(
          'RULES-STATS-EVS',
          `${location}.stats.evs`,
          'Every Pokémon has 0 EVs.',
          0,
          rules.stats.evs,
        ),
      );
    }
    const expectedExpShare = {
      alwaysOn: true,
      shares: { participant: 1, other: 0.5, fainted: 0 },
    };
    if (!deepEqual(rules.expShare, expectedExpShare)) {
      issues.push(
        validationIssue(
          'RULES-EXP-SHARE',
          `${location}.expShare`,
          'Exp. Share is always on with participant/other/fainted shares 1/0.5/0.',
          expectedExpShare,
          rules.expShare,
        ),
      );
    }
    const expectedFriendship = { starting: 70, perLevel: 10, perBattle: 5 };
    if (!deepEqual(rules.friendship, expectedFriendship)) {
      issues.push(
        validationIssue(
          'RULES-FRIENDSHIP',
          `${location}.friendship`,
          'Friendship starts at 70 and gains +10 per level and +5 per battle.',
          expectedFriendship,
          rules.friendship,
        ),
      );
    }
    if (rules.obedienceCap !== null) {
      issues.push(
        validationIssue(
          'RULES-OBEDIENCE-CAP',
          `${location}.obedienceCap`,
          'There is no obedience cap.',
          null,
          rules.obedienceCap,
        ),
      );
    }
    if (rules.catch.formula !== 'gen-ix') {
      issues.push(
        validationIssue(
          'RULES-CATCH-FORMULA',
          `${location}.catch.formula`,
          'Catching uses the Gen IX formula.',
          'gen-ix',
          rules.catch.formula,
        ),
      );
    }
    const expectedCatchInputs = ['catchRate', 'hpFactor', 'ballModifier', 'statusModifier'];
    if (!deepEqual(rules.catch.inputs, expectedCatchInputs)) {
      issues.push(
        validationIssue(
          'RULES-CATCH-INPUTS',
          `${location}.catch.inputs`,
          'Catch formula inputs must be the accepted Gen IX inputs.',
          expectedCatchInputs,
          rules.catch.inputs,
        ),
      );
    }
    if (rules.catch.shakeChecks !== 3) {
      issues.push(
        validationIssue(
          'RULES-CATCH-SHAKE-CHECKS',
          `${location}.catch.shakeChecks`,
          'The Gen IX catch formula performs three shake checks.',
          3,
          rules.catch.shakeChecks,
        ),
      );
    }
    if (rules.catch.criticalCapture !== true) {
      issues.push(
        validationIssue(
          'RULES-CATCH-CRITICAL',
          `${location}.catch.criticalCapture`,
          'Critical capture is enabled.',
          true,
          rules.catch.criticalCapture,
        ),
      );
    }
    if (rules.catch.pity !== false) {
      issues.push(
        validationIssue(
          'RULES-CATCH-PITY',
          `${location}.catch.pity`,
          'There is no capture pity.',
          false,
          rules.catch.pity,
        ),
      );
    }
  }

  if (designTypes) {
    const allowlist = designTypes.records.map((entry) => entry.id);
    const allowlistSet = new Set<string>();
    designTypes.records.forEach((entry, index) => {
      if (allowlistSet.has(entry.id)) {
        issues.push(
          validationIssue(
            'SCOPE-ALLOWLIST-DUPLICATE',
            `design/types.json.records[${index}].id`,
            `Duplicate type "${entry.id}" in the design allowlist.`,
            'unique type id',
            entry.id,
          ),
        );
      }
      allowlistSet.add(entry.id);
      if (!(TYPE_IDS as readonly string[]).includes(entry.id)) {
        issues.push(
          validationIssue(
            'SCOPE-ALLOWLIST-INVALID',
            `design/types.json.records[${index}].id`,
            `Type "${entry.id}" is not one of the accepted in-scope types.`,
            EXPECTED_TYPE_IDS,
            entry.id,
          ),
        );
      }
    });
    for (const expectedId of EXPECTED_TYPE_IDS) {
      if (!allowlistSet.has(expectedId)) {
        issues.push(
          validationIssue(
            'SCOPE-ALLOWLIST-MISSING',
            'design/types.json.records',
            `The in-scope type allowlist is missing "${expectedId}".`,
            expectedId,
            undefined,
          ),
        );
      }
    }
    for (const id of allowlist) {
      if (typeRecords[id] === undefined) {
        issues.push(
          validationIssue(
            'SCOPE-CANONICAL-MISSING',
            `canonical/types.json.records.${id}`,
            `Allowed type "${id}" is missing from canonical data.`,
            'a canonical type record',
            undefined,
          ),
        );
      }
    }
    for (const id of typeIds) {
      if (!allowlistSet.has(id)) {
        issues.push(
          validationIssue(
            'SCOPE-CANONICAL-OUTSIDE-ALLOWLIST',
            `canonical/types.json.records.${id}`,
            `Canonical type "${id}" is outside the design allowlist.`,
            'an allowed type id',
            id,
          ),
        );
      }
    }
  }
}

function validateMergedRecordShapes(
  families: ReadonlyMap<string, FamilyRecords>,
  issues: ValidationIssue[],
): void {
  for (const [familyId, family] of families) {
    const definition = CANONICAL_FAMILIES.find(
      (candidate) => candidate.family === familyId,
    );
    const recordSchema =
      definition?.recordSchema ??
      (familyId === BASE_TABLE_FAMILY_IDS.battleRules ? battleRulesSchema : null);
    const sourceFile =
      definition?.file ??
      (familyId === BASE_TABLE_FAMILY_IDS.battleRules
        ? 'design/battle-rules.json'
        : familyId);
    if (!recordSchema) continue;
    for (const [id, record] of Object.entries(family.records)) {
      const parsed = recordSchema.safeParse(record);
      if (!parsed.success) {
        for (const issue of parsed.error.issues) {
          issues.push(
            validationIssue(
              'CONTENT-SCHEMA',
              appendPath(`${sourceFile}.records.${id}`, issue.path),
              issue.message,
            ),
          );
        }
      }
      if (record.id !== id) {
        issues.push(
          validationIssue(
            'CONTENT-SCHEMA',
            `${sourceFile}.records.${id}.id`,
            `Record key "${id}" does not match its stored id.`,
            id,
            record.id,
          ),
        );
      }
    }
  }
}

export interface ProductionContentOptions {
  questsDir?: string;
  handlerRegistry?: readonly QuestHandlerDeclaration[];
  references?: QuestReferenceCatalog;
  expectations?: QuestCorpusExpectations;
}

function loadProductionContent(
  contentDirInput: string,
  options: ProductionContentOptions = {},
): LoadedProductionContent {
  const contentDir = path.resolve(contentDirInput);
  const issues: ValidationIssue[] = [];
  const counts: ProductionCounts = {};
  const families = new Map<string, FamilyRecords>();

  const lock = loadJsonFile({
    filePath: path.join(contentDir, UPSTREAM_LOCK_FILE),
    location: UPSTREAM_LOCK_FILE,
    schema: upstreamLockSchema,
    schemaCode: 'PROVENANCE-LOCK-SCHEMA',
    issues,
  });
  if (lock) {
    issues.push(...validateUpstreamLock(lock));
    issues.push(...validateMovesRequiredFiles(lock));
    issues.push(...validateAbilitiesRequiredFiles(lock));
  }

  const canonical = loadCanonicalFamilies(contentDir, issues);
  applyOverrides(contentDir, canonical, issues);
  const { designTypes, designMoves, designAbilities, battleRulesFamily } = loadDesign(
    contentDir,
    issues,
  );

  const merged = new Map(canonical);
  if (battleRulesFamily) {
    merged.set(BASE_TABLE_FAMILY_IDS.battleRules, battleRulesFamily);
  }
  for (const [familyId, family] of merged) families.set(familyId, family);

  validateMergedRecordShapes(families, issues);

  for (const definition of CANONICAL_FAMILIES) {
    const records = merged.get(definition.family)?.records ?? {};
    validateCanonicalCrosswalk(definition, records, contentDir, issues);
  }
  const rejectionReport = validateRejectionReport(
    contentDir,
    merged.get(BASE_TABLE_FAMILY_IDS.types)?.records ?? {},
    designTypes,
    merged.get(MOVE_FAMILY_ID)?.records ?? {},
    designMoves,
    merged.get(ABILITY_FAMILY_ID)?.records ?? {},
    designAbilities,
    issues,
  );
  validateBaseTableFacts(families, designTypes, issues);
  validateMoveFacts(families, designMoves, issues);
  validateAbilityFacts(families, designAbilities, issues);

  counts.types = Object.keys(merged.get(BASE_TABLE_FAMILY_IDS.types)?.records ?? {}).length;
  counts.typeChartRows = Object.keys(
    merged.get(BASE_TABLE_FAMILY_IDS.typeChart)?.records ?? {},
  ).length;
  counts.natures = Object.keys(merged.get(BASE_TABLE_FAMILY_IDS.natures)?.records ?? {}).length;
  counts.moves = Object.keys(merged.get(MOVE_FAMILY_ID)?.records ?? {}).length;
  counts.abilities = Object.keys(
    merged.get(ABILITY_FAMILY_ID)?.records ?? {},
  ).length;
  counts.battleRules = Object.keys(
    merged.get(BASE_TABLE_FAMILY_IDS.battleRules)?.records ?? {},
  ).length;
  counts.rejections = rejectionReport?.records.length ?? 0;

  const questsDir =
    options.questsDir ?? path.join(path.dirname(contentDir), 'quests');
  const quests = loadQuestContent(questsDir, {
    handlerRegistry:
      options.handlerRegistry ?? PRODUCTION_QUEST_HANDLER_REGISTRY,
    references:
      options.references ?? referenceCatalogFromFamilies(families),
    expectations: options.expectations,
  });
  issues.push(...quests.issues);
  counts.quests = quests.counts.quests;
  counts.cast = quests.counts.cast;
  counts.flags = quests.counts.flags;
  counts.dialogue = quests.counts.dialogue;
  counts.discoveries = quests.counts.discoveries;
  counts.interactions = quests.counts.interactions;
  for (const [familyId, family] of quests.families) {
    families.set(familyId, family);
  }

  return {
    issues,
    counts,
    families,
    designTypes,
    designMoves,
    designAbilities,
  };
}

function planContentBundle(
  families: ReadonlyMap<string, FamilyRecords>,
): { plan?: BundlePlan; issues: ValidationIssue[] } {
  const issues: ValidationIssue[] = [];
  const chunkFiles = new Map<string, string>();
  const manifestChunks: ContentChunk[] = [];
  const manifestFamilies: ContentFamily[] = [];
  const familyIds = [...families.keys()].sort(compareRecordIds);

  const lazyFamilies = new Set<string>(Object.values(QUEST_FAMILY_IDS));
  const questFamilyIds = lazyFamilies;
  const bootChunkIds: string[] = [];
  for (const familyId of familyIds) {
    const family = families.get(familyId)!;
    const lazy = lazyFamilies.has(familyId);
    const chunkId = `${familyId}-${lazy ? 'lazy' : 'boot'}`;
    const recordIds = Object.keys(family.records).sort(compareRecordIds);
    const chunkRecords: Record<string, unknown> = {};
    const recordIndex: Record<string, string> = {};
    for (const recordId of recordIds) {
      chunkRecords[recordId] = family.records[recordId];
      recordIndex[recordId] = chunkId;
    }
    const payload = {
      chunkId,
      familyId,
      schemaVersion: family.schemaVersion,
      records: chunkRecords,
    };
    const text = canonicalJson(payload);
    const contentHash = `sha256-${sha256Hex(text)}`;
    chunkFiles.set(`chunks/${contentHashDigest(contentHash)}.json`, text);
    manifestChunks.push({
      id: chunkId,
      contentHash,
      byteSize: utf8ByteLength(text),
      dependencies: [],
    });
    if (!lazy) bootChunkIds.push(chunkId);
    manifestFamilies.push({
      id: familyId,
      schemaVersion: family.schemaVersion,
      records: recordIndex,
    });
  }

  const body: ContentManifestBody = {
    formatVersion: CONTENT_FORMAT_VERSION,
    bootChunks: bootChunkIds.sort(compareRecordIds),
    chunks: manifestChunks,
    families: manifestFamilies,
  };
  const contentVersion = computeContentVersion(body);
  const manifest: ContentManifest = { ...body, contentVersion };
  const manifestValidation = validateContentManifest(manifest);
  if (manifestValidation.issues.length > 0) {
    issues.push(...manifestValidation.issues);
    return { issues };
  }
  if (manifest.families.some((family) => questFamilyIds.has(family.id))) {
    validateQuestManifestPlacement(manifest, issues);
    if (issues.length > 0) return { issues };
  }
  const files = new Map<string, string>();
  files.set('manifest.json', canonicalJson(manifest));
  for (const [name, content] of chunkFiles) files.set(name, content);
  return { plan: { manifest, files, contentVersion }, issues };
}

export async function runProductionValidation(
  contentDirInput: string,
  options: ProductionContentOptions = {},
): Promise<ProductionReport> {
  const loaded = loadProductionContent(contentDirInput, options);
  if (loaded.issues.length > 0) {
    return productionReport(loaded.issues, loaded.counts);
  }
  const planned = planContentBundle(loaded.families);
  return productionReport(
    planned.issues,
    loaded.counts,
    planned.plan?.contentVersion,
  );
}

export async function runProductionContentBuild(
  contentDirInput: string,
  outDirInput: string,
  options: ProductionContentOptions = {},
): Promise<ProductionReport> {
  const loaded = loadProductionContent(contentDirInput, options);
  if (loaded.issues.length > 0) {
    return productionReport(loaded.issues, loaded.counts);
  }
  const planned = planContentBundle(loaded.families);
  if (planned.issues.length > 0 || !planned.plan) {
    return productionReport(planned.issues, loaded.counts);
  }
  const outDir = path.resolve(outDirInput);
  for (const [relativePath, content] of planned.plan.files) {
    const absolutePath = path.join(outDir, relativePath);
    await mkdir(path.dirname(absolutePath), { recursive: true });
    await writeFile(absolutePath, content, 'utf8');
  }
  return productionReport([], loaded.counts, planned.plan.contentVersion);
}
