import { existsSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import {
  ASSET_SCHEMA_VERSION,
  BASE_TABLE_FAMILY_IDS,
  EVOLUTION_FAMILY_ID,
  FORM_FAMILY_ID,
  ITEM_FAMILY_ID,
  MOVE_STATUS_CONDITIONS,
  PLACEHOLDER_ASSET_PARTITION,
  SPECIES_FAMILY_ID,
  STARTER_SELECTION_FAMILY_ID,
  STARTER_SELECTION_RECORD_ID,
  WILD_ENTRY_FAMILY_ID,
  ZONE_APPEARANCE_FAMILY_ID,
  ZONE_FAMILY_ID,
  assetCategoryForPartition,
  assetEntrySchema,
  assetIdSchema,
  assetPartitionOf,
  isAudioAssetPartition,
  validationIssue,
  type AssetEntryRecord,
  type EvolutionOutcome,
  type FormRecord,
  type ItemRecord,
  type SpeciesRecord,
  type StarterSelectionRecord,
  type ValidationIssue,
  type WildEntryRecord,
  type ZoneAppearanceRecord,
} from '@pokeworld/core';
import type { FamilyRecords } from './familyRecords';
import { appendPath, compareRecordIds, loadJsonFile } from './json';

export const ASSET_MANIFEST_DIRECTORY = 'assets/manifest';
const ASSET_SCOPE_FILE = 'scope.json';
const ASSET_SOURCE_SCHEMA_VERSION = 1;
const BATTLE_VARIANT_PARTITIONS = [
  'battle-animated',
  'battle-back',
  'battle-shiny',
  'battle-back-shiny',
] as const;

const assetCategoryFileSchema = z.strictObject({
  schemaVersion: z.literal(ASSET_SOURCE_SCHEMA_VERSION),
  category: z.enum(['art', 'audio']),
  requiredSlots: z.array(z.string()),
  entries: z.array(z.unknown()),
});
type AssetCategoryFile = z.infer<typeof assetCategoryFileSchema>;

const assetScopeFileSchema = z.strictObject({
  schemaVersion: z.literal(ASSET_SOURCE_SCHEMA_VERSION),
  coverage: z.strictObject({
    zoneIds: z.array(z.string().min(1)),
    formKeys: z.array(z.string().min(1)),
    followEvolutions: z.boolean(),
  }),
});
type AssetScopeFile = z.infer<typeof assetScopeFileSchema>;

export interface AssetContentResult {
  family: FamilyRecords | null;
  count: number;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function markdownCell(value: string): string {
  return value.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
}

function sortedEntries(
  entries: ReadonlyMap<string, AssetEntryRecord> | readonly AssetEntryRecord[],
): AssetEntryRecord[] {
  const values = Array.isArray(entries) ? [...entries] : [...entries.values()];
  return values.sort((left, right) => compareRecordIds(left.id, right.id));
}

function fallbackCell(entry: AssetEntryRecord): string {
  return entry.fallback.length === 0
    ? '-'
    : entry.fallback.map((id) => `\`${id}\``).join(' -> ');
}

function modificationsCell(entry: AssetEntryRecord): string {
  return entry.modifications.length === 0
    ? '-'
    : entry.modifications.join('; ');
}

const ART_CREDIT_HEADER = [
  '| Logical ID | Tier | Status | Authorship | Author | Source | License | Source URL | Modifications | Format | File | Fallback |',
  '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |',
];

const AUDIO_CREDIT_HEADER = [
  '| Logical ID | Tier | Status | Authorship | Author | Source | License | Source URL | Modifications | Format | File | Duration (s) | Loop | Loop start (s) | Loop end (s) | Fallback |',
  '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |',
];

function artCreditRow(entry: AssetEntryRecord): string {
  return [
    `\`${entry.id}\``,
    entry.tier,
    entry.placeholder ? 'placeholder' : 'final',
    entry.authorship,
    markdownCell(entry.author),
    markdownCell(entry.source),
    markdownCell(entry.license),
    markdownCell(entry.url),
    markdownCell(modificationsCell(entry)),
    markdownCell(entry.format),
    `\`${entry.file}\``,
    fallbackCell(entry),
  ].join(' | ');
}

function audioCreditRow(entry: AssetEntryRecord): string {
  const audio = entry.audio;
  return [
    `\`${entry.id}\``,
    entry.tier,
    entry.placeholder ? 'placeholder' : 'final',
    entry.authorship,
    markdownCell(entry.author),
    markdownCell(entry.source),
    markdownCell(entry.license),
    markdownCell(entry.url),
    markdownCell(modificationsCell(entry)),
    markdownCell(entry.format),
    `\`${entry.file}\``,
    audio === undefined ? '-' : String(audio.durationSeconds),
    audio === undefined ? '-' : String(audio.loop),
    audio === undefined ? '-' : String(audio.loopStartSeconds),
    audio === undefined ? '-' : String(audio.loopEndSeconds),
    fallbackCell(entry),
  ].join(' | ');
}

/**
 * Deterministic credits for every manifest entry. Grouping and ordering depend
 * only on manifest data; no timestamps, paths or environment facts are read.
 */
export function renderAssetCredits(
  entries: ReadonlyMap<string, AssetEntryRecord> | readonly AssetEntryRecord[],
): string {
  const sorted = sortedEntries(entries);
  const audioEntries = sorted.filter(
    (entry) => entry.audio !== undefined,
  );
  const artEntries = sorted.filter((entry) => entry.audio === undefined);
  const placeholderCount = sorted.filter((entry) => entry.placeholder).length;
  const lines = [
    '# Asset credits',
    '',
    'Generated from the authored asset manifest by the content pipeline. Do not edit by hand.',
    '',
    'Entries marked `placeholder` are documented stand-ins for the final art and audio packs.',
    'They are not final shipped assets. Final entries record their authorship in the Authorship column and in the manifest; AI-generated work is identified there.',
    'The `file` path is local to the asset files root; the source URL is provenance metadata and is never fetched at runtime.',
    '',
    `- Total assets: ${sorted.length}`,
    `- Final assets: ${sorted.length - placeholderCount}`,
    `- Placeholder assets: ${placeholderCount}`,
    `- Art and interface assets: ${artEntries.length}`,
    `- Audio assets: ${audioEntries.length}`,
    '',
    '## Art and interface',
    '',
    ...ART_CREDIT_HEADER,
    ...artEntries.map((entry) => `| ${artCreditRow(entry)} |`),
    '',
    '## Audio',
    '',
    ...AUDIO_CREDIT_HEADER,
    ...audioEntries.map((entry) => `| ${audioCreditRow(entry)} |`),
    '',
    'OFL font notices are generated separately in [OFL-NOTICES.md](OFL-NOTICES.md).',
    '',
  ];
  return lines.join('\n');
}

/** Deterministic OFL notices derived from manifest entries whose license is OFL. */
export function renderOflNotices(
  entries: ReadonlyMap<string, AssetEntryRecord> | readonly AssetEntryRecord[],
): string {
  const oflEntries = sortedEntries(entries).filter((entry) =>
    entry.license.startsWith('OFL-'),
  );
  const lines = [
    '# OFL notices',
    '',
    'Generated from the authored asset manifest by the content pipeline. Do not edit by hand.',
    '',
  ];
  if (oflEntries.length === 0) {
    lines.push('No OFL-licensed font is present in the current manifest.', '');
    return lines.join('\n');
  }
  for (const entry of oflEntries) {
    lines.push(
      `## ${entry.id}`,
      '',
      `- Copyright: ${entry.copyright ?? 'see the license text'}`,
      `- Author: ${entry.author}`,
      `- License: ${entry.license}${entry.licenseUrl === undefined ? '' : ` (${entry.licenseUrl})`}`,
      `- Source: ${entry.source}`,
      `- Source URL: ${entry.url}`,
      `- File: \`${entry.file}\``,
      '',
    );
  }
  lines.push(
    'The full license text for each notice above is available at its license URL.',
    '',
  );
  return lines.join('\n');
}

function deriveSliceFormKeys(
  coverage: AssetScopeFile['coverage'],
  families: ReadonlyMap<string, FamilyRecords>,
  issues: ValidationIssue[],
): string[] {
  const forms = families.get(FORM_FAMILY_ID)?.records ?? {};
  const zoneRecords = families.get(ZONE_FAMILY_ID)?.records ?? {};
  const appearances = families.get(ZONE_APPEARANCE_FAMILY_ID)?.records ?? {};
  const wildEntries = families.get(WILD_ENTRY_FAMILY_ID)?.records ?? {};
  const species = families.get(SPECIES_FAMILY_ID)?.records ?? {};
  const formKeys = new Set<string>();

  const addForm = (formKey: unknown): void => {
    if (typeof formKey === 'string' && forms[formKey] !== undefined) {
      formKeys.add(formKey);
    }
  };
  const addSpeciesDefaultForm = (speciesId: unknown): void => {
    if (typeof speciesId !== 'string') return;
    const record = species[speciesId] as SpeciesRecord | undefined;
    if (record !== undefined) addForm(record.defaultFormKey);
  };

  coverage.zoneIds.forEach((zoneId, index) => {
    if (zoneRecords[zoneId] === undefined) {
      issues.push(
        validationIssue(
          'ASSET-DANGLING',
          `${ASSET_MANIFEST_DIRECTORY}/${ASSET_SCOPE_FILE}.coverage.zoneIds[${index}]`,
          `Asset coverage zone "${zoneId}" does not exist in the zone family.`,
          'an existing zone id',
          zoneId,
        ),
      );
      return;
    }
    for (const raw of Object.values(appearances)) {
      const appearance = raw as ZoneAppearanceRecord;
      if (appearance.zoneId !== zoneId) continue;
      const entry = wildEntries[appearance.entryId] as WildEntryRecord | undefined;
      if (entry === undefined) continue;
      addForm(entry.formKey);
      addSpeciesDefaultForm(entry.speciesId);
    }
  });

  coverage.formKeys.forEach((formKey, index) => {
    if (forms[formKey] === undefined) {
      issues.push(
        validationIssue(
          'ASSET-DANGLING',
          `${ASSET_MANIFEST_DIRECTORY}/${ASSET_SCOPE_FILE}.coverage.formKeys[${index}]`,
          `Asset coverage form "${formKey}" does not exist in the form family.`,
          'an existing form key',
          formKey,
        ),
      );
      return;
    }
    formKeys.add(formKey);
  });

  const starterSelection = families.get(STARTER_SELECTION_FAMILY_ID)?.records[
    STARTER_SELECTION_RECORD_ID
  ] as StarterSelectionRecord | undefined;
  if (starterSelection?.selection.kind === 'subset') {
    for (const speciesId of starterSelection.selection.speciesIds) {
      addSpeciesDefaultForm(speciesId);
    }
  }

  if (coverage.followEvolutions) {
    const evolutions = families.get(EVOLUTION_FAMILY_ID)?.records ?? {};
    const targets = new Map<string, string[]>();
    for (const raw of Object.values(evolutions)) {
      const outcome = raw as unknown as EvolutionOutcome;
      const list = targets.get(outcome.sourceFormKey) ?? [];
      list.push(outcome.targetFormKey);
      targets.set(outcome.sourceFormKey, list);
    }
    const queue = [...formKeys];
    for (let index = 0; index < queue.length; index += 1) {
      const formKey = queue[index]!;
      for (const target of targets.get(formKey) ?? []) {
        if (forms[target] === undefined || formKeys.has(target)) continue;
        formKeys.add(target);
        queue.push(target);
      }
    }
  }

  return [...formKeys].sort(compareRecordIds);
}

function validateFallbackGraph(
  entries: ReadonlyMap<string, AssetEntryRecord>,
  issues: ValidationIssue[],
): void {
  const sortedIds = [...entries.keys()].sort(compareRecordIds);
  for (const id of sortedIds) {
    const entry = entries.get(id)!;
    entry.fallback.forEach((fallbackId, index) => {
      if (entries.has(fallbackId)) return;
      issues.push(
        validationIssue(
          'ASSET-DANGLING',
          `assets.${entry.id}.fallback[${index}]`,
          `Asset "${entry.id}" falls back to unknown asset "${fallbackId}".`,
          'an existing asset id',
          fallbackId,
        ),
      );
    });
  }
  const visiting = new Set<string>();
  const done = new Set<string>();
  const reported = new Set<string>();
  const visit = (id: string): void => {
    if (done.has(id)) return;
    if (visiting.has(id)) {
      if (!reported.has(id)) {
        reported.add(id);
        issues.push(
          validationIssue(
            'ASSET-FALLBACK-CYCLE',
            `assets.${id}.fallback`,
            `The fallback chain for asset "${id}" contains a cycle.`,
          ),
        );
      }
      return;
    }
    visiting.add(id);
    const entry = entries.get(id);
    for (const fallbackId of entry?.fallback ?? []) {
      if (entries.has(fallbackId)) visit(fallbackId);
    }
    visiting.delete(id);
    done.add(id);
  };
  for (const id of sortedIds) visit(id);
}

function validateEntrySemantics(
  entry: AssetEntryRecord,
  families: ReadonlyMap<string, FamilyRecords>,
  filesRoot: string,
  issues: ValidationIssue[],
): void {
  const partition = assetPartitionOf(entry.id);
  if (partition === null) return;
  const location = `assets.${entry.id}`;
  const forms = families.get(FORM_FAMILY_ID)?.records ?? {};

  if (entry.placeholder !== (entry.authorship === 'placeholder')) {
    issues.push(
      validationIssue(
        'ASSET-PLACEHOLDER',
        `${location}.authorship`,
        `Asset "${entry.id}" must pair placeholder=true with the placeholder authorship and final assets with human or AI-generated authorship.`,
        entry.placeholder ? 'placeholder' : 'human or AI-generated',
        entry.authorship,
      ),
    );
  }

  if (partition === PLACEHOLDER_ASSET_PARTITION && !entry.placeholder) {
    issues.push(
      validationIssue(
        'ASSET-PLACEHOLDER',
        `${location}.placeholder`,
        `Assets in the placeholder partition must be marked placeholder=true.`,
        true,
        entry.placeholder,
      ),
    );
  }

  if (entry.fallback.length === 0 && partition !== PLACEHOLDER_ASSET_PARTITION) {
    issues.push(
      validationIssue(
        'ASSET-FALLBACK-MISSING',
        `${location}.fallback`,
        `Asset "${entry.id}" must declare a fallback chain.`,
        'at least one fallback asset id',
        0,
      ),
    );
  }

  if (!/^https:\/\//.test(entry.url) && !(entry.placeholder && entry.url.startsWith('local:'))) {
    issues.push(
      validationIssue(
        'ASSET-PROVENANCE',
        `${location}.url`,
        `Asset "${entry.id}" must carry an https source URL${
          entry.placeholder ? ' or a local placeholder reference' : ''
        }.`,
        entry.placeholder ? 'an https URL or a local: reference' : 'an https URL',
        entry.url,
      ),
    );
  }

  const filePath = path.join(filesRoot, entry.file);
  if (!existsSync(filePath) || !statSync(filePath).isFile()) {
    issues.push(
      validationIssue(
        'ASSET-FILE-MISSING',
        `${location}.file`,
        `Asset "${entry.id}" names missing local file "${entry.file}".`,
        'a file under assets/files',
        entry.file,
      ),
    );
  }

  if (partition === 'battle' || partition === 'dex' || partition === 'overworld') {
    const formKey = entry.id.slice(partition.length + 1);
    const form = forms[formKey] as FormRecord | undefined;
    if (form === undefined) {
      issues.push(
        validationIssue(
          'ASSET-DANGLING',
          location,
          `Asset "${entry.id}" references unknown form "${formKey}".`,
          'a form assetKey',
          entry.id,
        ),
      );
    } else {
      const expectedId = form.assetKeys[partition];
      if (expectedId !== entry.id) {
        issues.push(
          validationIssue(
            'ASSET-DANGLING',
            location,
            `Asset "${entry.id}" does not match form "${formKey}"'s ${partition} assetKey.`,
            expectedId,
            entry.id,
          ),
        );
      }
    }
  } else if (
    (BATTLE_VARIANT_PARTITIONS as readonly string[]).includes(partition)
  ) {
    const formKey = entry.id.slice(partition.length + 1);
    if (forms[formKey] === undefined) {
      issues.push(
        validationIssue(
          'ASSET-DANGLING',
          location,
          `Asset "${entry.id}" references unknown form "${formKey}".`,
          'an existing form key',
          entry.id,
        ),
      );
    }
  }

  if (partition === 'cry' || partition === 'cry-fallback') {
    const formKey = entry.id.slice(partition.length + 1);
    if (forms[formKey] === undefined) {
      issues.push(
        validationIssue(
          'ASSET-DANGLING',
          location,
          `Cry asset "${entry.id}" references unknown form "${formKey}".`,
          'an existing form key',
          formKey,
        ),
      );
    }
  }

  if (partition === 'ui') {
    if (entry.id.startsWith('ui:type-badge-')) {
      const typeId = entry.id.slice('ui:type-badge-'.length);
      if (families.get(BASE_TABLE_FAMILY_IDS.types)?.records[typeId] === undefined) {
        issues.push(
          validationIssue(
            'ASSET-DANGLING',
            location,
            `Type badge "${entry.id}" references unknown type "${typeId}".`,
            'an existing type id',
            typeId,
          ),
        );
      }
    } else if (entry.id.startsWith('ui:status-badge-')) {
      const status = entry.id.slice('ui:status-badge-'.length);
      if (!(MOVE_STATUS_CONDITIONS as readonly string[]).includes(status)) {
        issues.push(
          validationIssue(
            'ASSET-DANGLING',
            location,
            `Status badge "${entry.id}" references unknown status "${status}".`,
            MOVE_STATUS_CONDITIONS.join(', '),
            status,
          ),
        );
      }
    } else if (entry.id.startsWith('ui:ball-')) {
      const itemId = entry.id.slice('ui:ball-'.length);
      const item = families.get(ITEM_FAMILY_ID)?.records[itemId] as
        | ItemRecord
        | undefined;
      if (item?.ball === undefined) {
        issues.push(
          validationIssue(
            'ASSET-DANGLING',
            location,
            `Ball asset "${entry.id}" references item "${itemId}", which is not a ball.`,
            'an item with a ball modifier',
            itemId,
          ),
        );
      }
    }
  }

  const audioPartition = isAudioAssetPartition(partition);
  if (audioPartition) {
    if (entry.audio === undefined) {
      issues.push(
        validationIssue(
          'ASSET-AUDIO-METADATA',
          `${location}.audio`,
          `Audio asset "${entry.id}" must carry duration and loop points.`,
          'audio duration and loop metadata',
          undefined,
        ),
      );
    } else {
      const expectedLoop = partition === 'music' || partition === 'ambience';
      if (entry.audio.loop !== expectedLoop) {
        issues.push(
          validationIssue(
            'ASSET-AUDIO-LOOP',
            `${location}.audio.loop`,
            `Audio asset "${entry.id}" must set loop=${String(expectedLoop)} for its partition.`,
            expectedLoop,
            entry.audio.loop,
          ),
        );
      }
    }
  } else if (partition !== PLACEHOLDER_ASSET_PARTITION && entry.audio !== undefined) {
    issues.push(
      validationIssue(
        'ASSET-AUDIO-METADATA',
        `${location}.audio`,
        `Art asset "${entry.id}" must not carry audio duration or loop metadata.`,
        undefined,
        'audio metadata',
      ),
    );
  }

  if (audioPartition && entry.fallbackColor !== undefined) {
    issues.push(
      validationIssue(
        'ASSET-ENV-COLOR',
        `${location}.fallbackColor`,
        `Audio asset "${entry.id}" must not carry a fallback colour.`,
        undefined,
        entry.fallbackColor,
      ),
    );
  }
  if (partition === 'env' && entry.fallbackColor === undefined) {
    issues.push(
      validationIssue(
        'ASSET-ENV-COLOR',
        `${location}.fallbackColor`,
        `Environment asset "${entry.id}" must author its fallbackColor.`,
        'a lowercase #rrggbb colour',
        undefined,
      ),
    );
  }

  if (
    partition === 'font' &&
    !entry.placeholder &&
    (!entry.license.startsWith('OFL-') || entry.copyright === undefined)
  ) {
    issues.push(
      validationIssue(
        'ASSET-FONT-LICENSE',
        `${location}.license`,
        `Final font asset "${entry.id}" must carry an OFL license and a copyright notice.`,
        'an OFL license and a copyright notice',
        entry.license,
      ),
    );
  }
}

/**
 * Load and validate every authored asset manifest source under
 * `content/assets/manifest`, derive the slice asset coverage from content and
 * return the runtime `assets` family. Files are read from a fixed directory;
 * nothing is scanned at runtime.
 */
export function loadAssetContent(
  assetsDirInput: string,
  families: ReadonlyMap<string, FamilyRecords>,
  issues: ValidationIssue[],
): AssetContentResult {
  const assetsDir = path.resolve(assetsDirInput);
  if (!existsSync(assetsDir) || !statSync(assetsDir).isDirectory()) {
    issues.push(
      validationIssue(
        'ASSET-DIR-MISSING',
        'assets',
        'The asset directory that carries the slice manifest and files is missing.',
        'a content/assets directory',
        assetsDirInput,
      ),
    );
    return { family: null, count: 0 };
  }
  const manifestDir = path.join(assetsDir, 'manifest');
  if (!existsSync(manifestDir) || !statSync(manifestDir).isDirectory()) {
    issues.push(
      validationIssue(
        'ASSET-MANIFEST-MISSING',
        ASSET_MANIFEST_DIRECTORY,
        'The asset manifest source directory is missing.',
        `a ${ASSET_MANIFEST_DIRECTORY} directory`,
        ASSET_MANIFEST_DIRECTORY,
      ),
    );
    return { family: null, count: 0 };
  }

  const sourceNames = readdirSync(manifestDir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.json'))
    .map((entry) => entry.name)
    .sort(compareRecordIds);
  const categoryFiles = sourceNames.filter((name) => name !== ASSET_SCOPE_FILE);
  if (categoryFiles.length === 0) {
    issues.push(
      validationIssue(
        'ASSET-MANIFEST-MISSING',
        ASSET_MANIFEST_DIRECTORY,
        'No asset manifest category source files are present.',
        'at least one art or audio manifest source',
        undefined,
      ),
    );
  }

  let scope: AssetScopeFile | null = null;
  if (!sourceNames.includes(ASSET_SCOPE_FILE)) {
    issues.push(
      validationIssue(
        'ASSET-SCOPE-MISSING',
        `${ASSET_MANIFEST_DIRECTORY}/${ASSET_SCOPE_FILE}`,
        'The asset coverage scope file is required; it names the slice roots the manifest must cover.',
      ),
    );
  } else {
    scope = loadJsonFile({
      filePath: path.join(manifestDir, ASSET_SCOPE_FILE),
      location: `${ASSET_MANIFEST_DIRECTORY}/${ASSET_SCOPE_FILE}`,
      schema: assetScopeFileSchema,
      schemaCode: 'ASSET-SCHEMA',
      issues,
    });
  }

  const entries = new Map<string, AssetEntryRecord>();
  const requiredArt = new Set<string>();
  const requiredAudio = new Set<string>();

  for (const name of categoryFiles) {
    const location = `${ASSET_MANIFEST_DIRECTORY}/${name}`;
    const file = loadJsonFile({
      filePath: path.join(manifestDir, name),
      location,
      schema: assetCategoryFileSchema,
      schemaCode: 'ASSET-SCHEMA',
      issues,
    });
    if (file === null) continue;

    file.requiredSlots.forEach((slot, index) => {
      const slotLocation = `${location}.requiredSlots[${index}]`;
      if (!assetIdSchema.safeParse(slot).success) {
        issues.push(
          validationIssue(
            'ASSET-SCHEMA',
            slotLocation,
            `Required slot "${slot}" is not a stable logical asset id.`,
          ),
        );
        return;
      }
      const partition = assetPartitionOf(slot)!;
      const slotCategory = assetCategoryForPartition(partition);
      if (
        partition !== PLACEHOLDER_ASSET_PARTITION &&
        slotCategory !== file.category
      ) {
        issues.push(
          validationIssue(
            'ASSET-PARTITION',
            slotLocation,
            `Required slot "${slot}" does not belong to the ${file.category} partition.`,
            file.category,
            slotCategory ?? partition,
          ),
        );
        return;
      }
      if (file.category === 'art') requiredArt.add(slot);
      else requiredAudio.add(slot);
    });

    file.entries.forEach((raw, index) => {
      const entryLocation = `${location}.entries[${index}]`;
      if (isPlainObject(raw)) {
        if (raw.tier === 'T3') {
          issues.push(
            validationIssue(
              'ASSET-TIER-T3',
              `${entryLocation}.tier`,
              'T3 assets never ship.',
              'T0, T1 or T2',
              raw.tier,
            ),
          );
          return;
        }
      }
      const parsed = assetEntrySchema.safeParse(raw);
      if (!parsed.success) {
        for (const issue of parsed.error.issues) {
          issues.push(
            validationIssue(
              'ASSET-SCHEMA',
              appendPath(entryLocation, issue.path),
              issue.message,
            ),
          );
        }
        return;
      }
      const entry = parsed.data;
      const partition = assetPartitionOf(entry.id);
      if (
        partition !== null &&
        partition !== PLACEHOLDER_ASSET_PARTITION &&
        assetCategoryForPartition(partition) !== file.category
      ) {
        issues.push(
          validationIssue(
            'ASSET-PARTITION',
            `assets.${entry.id}`,
            `Asset "${entry.id}" is declared in the ${file.category} source file but belongs to the ${assetCategoryForPartition(partition) ?? 'unknown'} partition.`,
            file.category,
            assetCategoryForPartition(partition) ?? partition,
          ),
        );
      }
      if (entries.has(entry.id)) {
        issues.push(
          validationIssue(
            'ASSET-DUPLICATE',
            `assets.${entry.id}`,
            `Asset "${entry.id}" is declared more than once.`,
            'one entry per logical asset id',
            entry.id,
          ),
        );
        return;
      }
      entries.set(entry.id, entry);
    });

    // Keep the authored file shape honest even when no entries are present.
    validateCategoryFileShape(file, location, issues);
  }

  const filesRoot = path.join(assetsDir, 'files');
  for (const entry of sortedEntries(entries)) {
    validateEntrySemantics(entry, families, filesRoot, issues);
  }
  validateFallbackGraph(entries, issues);

  const typeRecords = families.get(BASE_TABLE_FAMILY_IDS.types)?.records ?? {};
  for (const typeId of Object.keys(typeRecords)) {
    requiredArt.add(`ui:type-badge-${typeId}`);
  }
  for (const status of MOVE_STATUS_CONDITIONS) {
    requiredArt.add(`ui:status-badge-${status}`);
  }
  const itemRecords = families.get(ITEM_FAMILY_ID)?.records ?? {};
  for (const [itemId, record] of Object.entries(itemRecords)) {
    if ((record as ItemRecord).ball !== undefined) {
      requiredArt.add(`ui:ball-${itemId}`);
    }
  }

  if (scope !== null) {
    const formRecords = families.get(FORM_FAMILY_ID)?.records ?? {};
    for (const formKey of deriveSliceFormKeys(scope.coverage, families, issues)) {
      const form = formRecords[formKey] as FormRecord | undefined;
      if (form === undefined) continue;
      requiredArt.add(form.assetKeys.battle);
      requiredArt.add(form.assetKeys.dex);
      requiredArt.add(form.assetKeys.overworld);
      for (const variant of BATTLE_VARIANT_PARTITIONS) {
        requiredArt.add(`${variant}:${form.key}`);
      }
      requiredAudio.add(`cry:${form.key}`);
      requiredAudio.add(`cry-fallback:${form.key}`);
    }
  }

  for (const id of [...requiredArt].sort(compareRecordIds)) {
    if (entries.has(id)) continue;
    issues.push(
      validationIssue(
        'ASSET-MISSING',
        `assets.${id}`,
        `Required art or interface slot "${id}" has no manifest entry.`,
        'a manifest entry',
        undefined,
      ),
    );
  }
  for (const id of [...requiredAudio].sort(compareRecordIds)) {
    if (entries.has(id)) continue;
    issues.push(
      validationIssue(
        'ASSET-MISSING',
        `assets.${id}`,
        `Required audio slot "${id}" has no manifest entry.`,
        'a manifest entry',
        undefined,
      ),
    );
  }

  const records: Record<string, Record<string, unknown>> = {};
  for (const entry of sortedEntries(entries)) {
    records[entry.id] = entry as unknown as Record<string, unknown>;
  }
  return {
    family: { schemaVersion: ASSET_SCHEMA_VERSION, records },
    count: Object.keys(records).length,
  };
}

function validateCategoryFileShape(
  file: AssetCategoryFile,
  location: string,
  issues: ValidationIssue[],
): void {
  if (file.requiredSlots.length !== new Set(file.requiredSlots).size) {
    issues.push(
      validationIssue(
        'ASSET-SCHEMA',
        `${location}.requiredSlots`,
        'Required slots must be unique within one manifest source file.',
      ),
    );
  }
}
