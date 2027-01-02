import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import {
  PRODUCTION_QUEST_HANDLER_REGISTRY,
  FORM_FAMILY_ID,
  QUEST_FAMILY_IDS,
  QUEST_SCHEMA_VERSION,
  ROSTER_TIERS,
  ROSTER_VARIANTS,
  TRAINER_ROSTERS_FAMILY_ID,
  UNIQUE_SPECIES_FAMILY_ID,
  VARIANT_FORMS_FAMILY_ID,
  WILD_ENTRY_FAMILY_ID,
  WORLD_INDEX_FAMILY_ID,
  ZONE_FAMILY_ID,
  castFileSchema,
  collectConditionLeaves,
  dialogueScriptSchema,
  flagRegistryFileSchema,
  interactionSchema,
  isOrdinaryTrainerDefeatedFlag,
  isOrdinaryTrainerRematchFlag,
  isFieldLeadWinFlag,
  isLeagueStateFlag,
  isLeagueWinFlag,
  isMiniBossWinFlag,
  isRivalWinFlag,
  journalDiscoverySchema,
  miniBossWinFlag,
  questSchema,
  questsVersionFileSchema,
  trainerRosterKey,
  type BudgetFor,
  type CastEntry,
  type Condition,
  type DialogueScript,
  type Effect,
  type FlagDeclaration,
  type Interaction,
  type JournalDiscovery,
  type Quest,
  type QuestHandlerDeclaration,
  type RosterTier,
  type RosterVariant,
  validationIssue,
  type ValidationIssue,
} from '@pokeworld/core';
import { appendPath, compareRecordIds } from './json';
import type { FamilyRecords } from './familyRecords';

export interface QuestCounts {
  quests: number;
  cast: number;
  flags: number;
  dialogue: number;
  discoveries: number;
  interactions: number;
}

export interface QuestReferenceCatalog {
  species?: ReadonlySet<string>;
  formsBySpecies?: ReadonlyMap<string, ReadonlySet<string>>;
  items?: ReadonlySet<string>;
  moves?: ReadonlySet<string>;
  abilities?: ReadonlySet<string>;
  zones?: ReadonlySet<string>;
  subAreasByZone?: ReadonlyMap<string, ReadonlySet<string>>;
  lairs?: ReadonlySet<string>;
  lairBandTop?: ReadonlyMap<string, number>;
  waypoints?: ReadonlySet<string>;
  pois?: ReadonlySet<string>;
  trainerClasses?: ReadonlySet<string>;
  rosters?: ReadonlySet<string>;
  rosterSpecies?: ReadonlyMap<string, readonly string[]>;
  wildSpecies?: ReadonlySet<string>;
  zoneBandTop?: ReadonlyMap<string, number>;
  weatherStates?: ReadonlySet<string>;
  /** Admitted variant-flag form key -> its owning species id. */
  variantFlagForms?: ReadonlyMap<string, string>;
  legendaryMythicalSpecies?: ReadonlySet<string>;
  supportingCastStateKeys?: ReadonlyMap<string, readonly string[]>;
  supportingCastCount?: number;
  /** The M1 gate requires one cast entry to own the new-game handoff. */
  requireHandoff?: boolean;
}

export interface QuestCorpusExpectations {
  legendaryMythicalSpecies?: readonly string[];
  sideQuestCount?: { min: number; max: number };
  zones?: readonly string[];
  standardSideQuestsPerZone?: number;
  firstHourSiteTrialZones?: readonly string[];
  maxSideQuestsPerZone?: number;
  maxSiteTrialsPerZone?: number;
  maxSiteTrials?: number;
  maxMiniBosses?: number;
  requireMainQuest?: boolean;
}

export interface QuestValidationOptions {
  handlerRegistry?: readonly QuestHandlerDeclaration[];
  references?: QuestReferenceCatalog;
  expectations?: QuestCorpusExpectations;
}

export interface QuestContentResult {
  issues: ValidationIssue[];
  counts: QuestCounts;
  families: Map<string, FamilyRecords>;
}

interface QuestCorpus {
  quests: Map<string, Quest>;
  cast: Map<string, CastEntry>;
  flags: Map<string, FlagDeclaration>;
  dialogue: Map<string, DialogueScript>;
  discoveries: Map<string, JournalDiscovery>;
  interactions: Map<string, Interaction>;
  castOrder: CastEntry[];
  flagOrder: FlagDeclaration[];
}

const EMPTY_COUNTS: QuestCounts = {
  quests: 0,
  cast: 0,
  flags: 0,
  dialogue: 0,
  discoveries: 0,
  interactions: 0,
};

function listJsonNames(directory: string): string[] {
  if (!existsSync(directory)) return [];
  return readdirSync(directory)
    .filter((name) => name.endsWith('.json'))
    .sort(compareRecordIds);
}

function parseQuestJsonFile<T>(
  filePath: string,
  location: string,
  schema: z.ZodType<T>,
  issues: ValidationIssue[],
): T | null {
  let text: string;
  try {
    text = readFileSync(filePath, 'utf8');
  } catch {
    issues.push(
      validationIssue('QST-SCHEMA', location, `Cannot read quest content file "${location}".`),
    );
    return null;
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    issues.push(
      validationIssue('QST-SCHEMA', location, `Quest content file "${location}" is not valid JSON.`),
    );
    return null;
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      issues.push(
        validationIssue(
          'QST-SCHEMA',
          appendPath(location, issue.path),
          issue.message,
        ),
      );
    }
    return null;
  }
  return parsed.data;
}

function collectionFamily(
  records: ReadonlyMap<string, unknown>,
): FamilyRecords {
  const sorted: Record<string, Record<string, unknown>> = {};
  for (const id of [...records.keys()].sort(compareRecordIds)) {
    sorted[id] = records.get(id) as Record<string, unknown>;
  }
  return { schemaVersion: QUEST_SCHEMA_VERSION, records: sorted };
}

function buildFamiliesFromCorpus(corpus: QuestCorpus): Map<string, FamilyRecords> {
  const families = new Map<string, FamilyRecords>();
  const add = (familyId: string, records: ReadonlyMap<string, unknown>): void => {
    families.set(familyId, collectionFamily(records));
  };
  add(QUEST_FAMILY_IDS.quests, corpus.quests);
  add(QUEST_FAMILY_IDS.cast, corpus.cast);
  add(QUEST_FAMILY_IDS.flags, corpus.flags);
  add(QUEST_FAMILY_IDS.dialogue, corpus.dialogue);
  add(QUEST_FAMILY_IDS.discoveries, corpus.discoveries);
  add(QUEST_FAMILY_IDS.interactions, corpus.interactions);
  return families;
}

/** Every quest family is always registered, even when the corpus is empty. */
function emptyQuestFamilies(): Map<string, FamilyRecords> {
  const families = new Map<string, FamilyRecords>();
  for (const familyId of Object.values(QUEST_FAMILY_IDS)) {
    families.set(familyId, {
      schemaVersion: QUEST_SCHEMA_VERSION,
      records: {},
    });
  }
  return families;
}

function emptyCorpus(): QuestCorpus {
  return {
    quests: new Map(),
    cast: new Map(),
    flags: new Map(),
    dialogue: new Map(),
    discoveries: new Map(),
    interactions: new Map(),
    castOrder: [],
    flagOrder: [],
  };
}

/**
 * Load the versioned quest and dialogue corpus. A missing directory is a valid
 * empty corpus (M0 has no quest corpus); a present directory must carry a valid
 * version file. Schema errors stop before semantic validation.
 */
export function loadQuestContent(
  questsDirInput: string,
  options: QuestValidationOptions = {},
): QuestContentResult {
  const questsDir = path.resolve(questsDirInput);
  const issues: ValidationIssue[] = [];
  const corpus = emptyCorpus();

  if (!existsSync(questsDir)) {
    return { issues, counts: { ...EMPTY_COUNTS }, families: emptyQuestFamilies() };
  }

  const versionPath = path.join(questsDir, 'version.json');
  if (!existsSync(versionPath)) {
    issues.push(
      validationIssue(
        'QST-SCHEMA',
        'version.json',
        'The quest content family must declare version.json with schemaVersion.',
      ),
    );
    return { issues, counts: { ...EMPTY_COUNTS }, families: emptyQuestFamilies() };
  }
  const version = parseQuestJsonFile(
    versionPath,
    'version.json',
    questsVersionFileSchema,
    issues,
  );
  if (!version) {
    return { issues, counts: { ...EMPTY_COUNTS }, families: emptyQuestFamilies() };
  }

  const castPath = path.join(questsDir, 'cast.json');
  if (existsSync(castPath)) {
    const castFile = parseQuestJsonFile(castPath, 'cast.json', castFileSchema, issues);
    if (castFile) {
      const seen = new Set<string>();
      castFile.cast.forEach((entry, index) => {
        if (seen.has(entry.id)) {
          issues.push(
            validationIssue(
              'QST-ID',
              `cast.json.cast[${index}].id`,
              `Duplicate cast id "${entry.id}".`,
              'unique cast id',
              entry.id,
            ),
          );
          return;
        }
        seen.add(entry.id);
        corpus.cast.set(entry.id, entry);
        corpus.castOrder.push(entry);
      });
    }
  }

  const flagsPath = path.join(questsDir, 'flags.json');
  if (existsSync(flagsPath)) {
    const flagFile = parseQuestJsonFile(flagsPath, 'flags.json', flagRegistryFileSchema, issues);
    if (flagFile) {
      const seen = new Set<string>();
      flagFile.flags.forEach((entry, index) => {
        if (seen.has(entry.id)) {
          issues.push(
            validationIssue(
              'QST-ID',
              `flags.json.flags[${index}].id`,
              `Duplicate flag id "${entry.id}".`,
              'unique flag id',
              entry.id,
            ),
          );
          return;
        }
        seen.add(entry.id);
        corpus.flags.set(entry.id, entry);
        corpus.flagOrder.push(entry);
      });
    }
  }

  const loadCollection = <T extends { id: string }>(
    directory: string,
    familyId: string,
    schema: z.ZodType<T>,
    target: Map<string, T>,
  ): void => {
    const absoluteDirectory = path.join(questsDir, directory);
    for (const name of listJsonNames(absoluteDirectory)) {
      const location = `${directory}/${name}`;
      const record = parseQuestJsonFile(
        path.join(absoluteDirectory, name),
        location,
        schema,
        issues,
      );
      if (!record) continue;
      if (`${record.id}.json` !== name) {
        issues.push(
          validationIssue(
            'QST-SCHEMA',
            location,
            `File "${location}" must be named after its record id "${record.id}".`,
            `${record.id}.json`,
            name,
          ),
        );
        continue;
      }
      if (target.has(record.id)) {
        issues.push(
          validationIssue(
            'QST-ID',
            location,
            `Duplicate ${familyId} id "${record.id}".`,
            `unique ${familyId} id`,
            record.id,
          ),
        );
        continue;
      }
      target.set(record.id, record);
    }
  };

  loadCollection('quests', 'quest', questSchema, corpus.quests);
  loadCollection('dialogue', 'dialogue script', dialogueScriptSchema, corpus.dialogue);
  loadCollection('discoveries', 'discovery', journalDiscoverySchema, corpus.discoveries);
  loadCollection('interactions', 'interaction', interactionSchema, corpus.interactions);

  const counts: QuestCounts = {
    quests: corpus.quests.size,
    cast: corpus.cast.size,
    flags: corpus.flags.size,
    dialogue: corpus.dialogue.size,
    discoveries: corpus.discoveries.size,
    interactions: corpus.interactions.size,
  };

  if (issues.length > 0) {
    return { issues, counts, families: emptyQuestFamilies() };
  }

  validateQuestCorpusSemantics(corpus, options, issues);
  if (issues.length > 0) {
    return { issues, counts, families: emptyQuestFamilies() };
  }

  return { issues, counts, families: buildFamiliesFromCorpus(corpus) };
}

/** Reference catalog used for corpus-scale semantic validation. */
export function referenceCatalogFromFamilies(
  families: ReadonlyMap<string, FamilyRecords>,
): QuestReferenceCatalog {
  const ids = (familyId: string): ReadonlySet<string> | undefined =>
    families.has(familyId)
      ? new Set(Object.keys(families.get(familyId)!.records))
      : undefined;
  const catalog: {
    -readonly [Key in keyof QuestReferenceCatalog]: QuestReferenceCatalog[Key];
  } = {};
  const species = ids('species');
  if (species) catalog.species = species;
  const items = ids('items');
  if (items) catalog.items = items;
  const moves = ids('moves');
  if (moves) catalog.moves = moves;
  const abilities = ids('abilities');
  if (abilities) catalog.abilities = abilities;
  const zones = ids('zones');
  if (zones) catalog.zones = zones;
  const trainerClasses = ids('trainer-classes');
  if (trainerClasses) catalog.trainerClasses = trainerClasses;
  const trainerRosterRecords = families.get(TRAINER_ROSTERS_FAMILY_ID)?.records;
  if (trainerRosterRecords !== undefined) {
    const rosters = new Set<string>();
    const rosterSpecies = new Map<string, readonly string[]>();
    for (const raw of Object.values(trainerRosterRecords)) {
      const record = raw as {
        classId?: unknown;
        tier?: unknown;
        variant?: unknown;
        rows?: unknown;
      };
      if (
        typeof record.classId !== 'string' ||
        typeof record.tier !== 'string' ||
        typeof record.variant !== 'string' ||
        !Array.isArray(record.rows)
      ) {
        continue;
      }
      if (
        !(ROSTER_TIERS as readonly string[]).includes(record.tier) ||
        !(ROSTER_VARIANTS as readonly string[]).includes(record.variant)
      ) {
        continue;
      }
      const tier = record.tier as RosterTier;
      const variant = record.variant as RosterVariant;
      rosters.add(`${tier}/${variant}`);
      const species = record.rows
        .map((row) => (row as { speciesId?: unknown }).speciesId)
        .filter((speciesId): speciesId is string => typeof speciesId === 'string');
      rosterSpecies.set(
        trainerRosterKey(record.classId, tier, variant),
        species,
      );
    }
    if (rosters.size > 0) catalog.rosters = rosters;
    if (rosterSpecies.size > 0) catalog.rosterSpecies = rosterSpecies;
  }
  // Lairs, waypoints, POIs, and their zone bands are compiled map metadata
  // (#74). The unique encounter references a lair and the validator checks
  // its level against the lair's zone-band top, so the quest corpus must see
  // the same compiled world index instead of an empty lair catalog (#82).
  const worldIndex = families.get(WORLD_INDEX_FAMILY_ID)?.records;
  const zoneRecords = families.get(ZONE_FAMILY_ID)?.records;
  const zoneBandTop = new Map<string, number>();
  const weatherStates = new Set<string>();
  if (zoneRecords !== undefined) {
    for (const [zoneId, zone] of Object.entries(zoneRecords)) {
      const record = zone as {
        levelBand?: { max?: unknown };
        weatherCycle?: Record<string, unknown>;
      };
      if (typeof record.levelBand?.max === 'number') {
        zoneBandTop.set(zoneId, record.levelBand.max);
      }
      for (const state of Object.values(record.weatherCycle ?? {})) {
        if (typeof state === 'string') weatherStates.add(state);
      }
    }
    if (zoneBandTop.size > 0) catalog.zoneBandTop = zoneBandTop;
    if (weatherStates.size > 0) catalog.weatherStates = weatherStates;
  }
  if (worldIndex !== undefined) {
    const lairs = new Set<string>();
    const waypoints = new Set<string>();
    const pois = new Set<string>();
    const lairBandTop = new Map<string, number>();
    const subAreasByZone = new Map<string, Set<string>>();
    for (const record of Object.values(worldIndex)) {
      const map = record as { zoneId?: unknown; subAreaId?: unknown };
      if (typeof map.zoneId !== 'string' || typeof map.subAreaId !== 'string') {
        continue;
      }
      const subAreas = subAreasByZone.get(map.zoneId) ?? new Set<string>();
      subAreas.add(map.subAreaId);
      subAreasByZone.set(map.zoneId, subAreas);
    }
    for (const zoneId of Object.keys(zoneRecords ?? {})) {
      const max = zoneBandTop.get(zoneId);
      if (max === undefined) continue;
      for (const record of Object.values(worldIndex)) {
        const map = record as {
          zoneId?: unknown;
          sites?: readonly {
            id?: unknown;
            category?: unknown;
          }[];
        };
        if (map.zoneId !== zoneId) continue;
        for (const site of map.sites ?? []) {
          if (typeof site.id !== 'string') continue;
          if (site.category === 'lair') {
            lairs.add(site.id);
            lairBandTop.set(site.id, max);
          } else if (site.category === 'waypoint') {
            waypoints.add(site.id);
          } else if (site.category === 'poi') {
            pois.add(site.id);
          }
        }
      }
    }
    if (lairs.size > 0) catalog.lairs = lairs;
    if (lairBandTop.size > 0) catalog.lairBandTop = lairBandTop;
    if (waypoints.size > 0) catalog.waypoints = waypoints;
    if (pois.size > 0) catalog.pois = pois;
    if (subAreasByZone.size > 0) catalog.subAreasByZone = subAreasByZone;
  }
  const formRecords = families.get(FORM_FAMILY_ID)?.records;
  if (formRecords !== undefined) {
    const formsBySpecies = new Map<string, Set<string>>();
    for (const [key, rawForm] of Object.entries(formRecords)) {
      const form = rawForm as { key?: unknown; speciesId?: unknown };
      if (
        typeof form.speciesId !== 'string' ||
        typeof form.key !== 'string' ||
        form.key !== key
      ) {
        continue;
      }
      const forms = formsBySpecies.get(form.speciesId) ?? new Set<string>();
      forms.add(form.key);
      formsBySpecies.set(form.speciesId, forms);
    }
    if (formsBySpecies.size > 0) catalog.formsBySpecies = formsBySpecies;
  }
  const wildEntryRecords = families.get(WILD_ENTRY_FAMILY_ID)?.records;
  if (wildEntryRecords !== undefined) {
    const wildSpecies = new Set<string>();
    for (const rawEntry of Object.values(wildEntryRecords)) {
      const speciesId = (rawEntry as { speciesId?: unknown }).speciesId;
      if (typeof speciesId === 'string') wildSpecies.add(speciesId);
    }
    if (wildSpecies.size > 0) catalog.wildSpecies = wildSpecies;
  }
  const variantFormRecords = families.get(VARIANT_FORMS_FAMILY_ID)?.records;
  if (variantFormRecords !== undefined) {
    const variantFlagForms = new Map<string, string>();
    for (const [formKey, rawFact] of Object.entries(variantFormRecords)) {
      const speciesId = (rawFact as { speciesId?: unknown }).speciesId;
      if (typeof speciesId === 'string') {
        variantFlagForms.set(formKey, speciesId);
      }
    }
    if (variantFlagForms.size > 0) {
      catalog.variantFlagForms = variantFlagForms;
    }
  }
  const uniqueSpecies = ids(UNIQUE_SPECIES_FAMILY_ID);
  if (uniqueSpecies) catalog.legendaryMythicalSpecies = uniqueSpecies;
  return catalog;
}

const questFile = (id: string): string => `quests/${id}.json`;
const dialogueFile = (id: string): string => `dialogue/${id}.json`;
const interactionFile = (id: string): string => `interactions/${id}.json`;
const discoveryFile = (id: string): string => `discoveries/${id}.json`;

type EffectContext =
  | { kind: 'quest'; questId: string; segment: 'beat' | 'reward'; beatIndex?: number }
  | { kind: 'interaction'; interactionId: string }
  | {
      kind: 'dialogue';
      scriptId: string;
      variantIndex: number;
      budgetFor: readonly BudgetFor[];
    };

interface EffectSite {
  effect: Effect;
  location: string;
  context: EffectContext;
}

interface ConditionSite {
  condition: Condition;
  location: string;
  ownerQuestId?: string;
  progression: boolean;
  beatIndex?: number;
  kind: 'lead' | 'objective' | 'beat' | 'interaction' | 'dialogue';
}

function collectEffectSites(corpus: QuestCorpus): EffectSite[] {
  const sites: EffectSite[] = [];
  for (const quest of corpus.quests.values()) {
    const base = questFile(quest.id);
    quest.rewards?.forEach((effect, index) => {
      sites.push({
        effect,
        location: `${base}.rewards[${index}]`,
        context: { kind: 'quest', questId: quest.id, segment: 'reward' },
      });
    });
    quest.beats.forEach((beat, beatIndex) => {
      beat.effects?.forEach((effect, index) => {
        sites.push({
          effect,
          location: `${base}.beats[${beatIndex}].effects[${index}]`,
          context: {
            kind: 'quest',
            questId: quest.id,
            segment: 'beat',
            beatIndex,
          },
        });
      });
    });
  }
  for (const interaction of corpus.interactions.values()) {
    interaction.effects?.forEach((effect, index) => {
      sites.push({
        effect,
        location: `${interactionFile(interaction.id)}.effects[${index}]`,
        context: { kind: 'interaction', interactionId: interaction.id },
      });
    });
  }
  for (const script of corpus.dialogue.values()) {
    const base = dialogueFile(script.id);
    script.variants.forEach((variant, variantIndex) => {
      variant.statements.forEach((statement, statementIndex) => {
        if (statement.kind !== 'prompt') return;
        statement.options.forEach((option, optionIndex) => {
          option.effects.forEach((effect, effectIndex) => {
            sites.push({
              effect,
              location: `${base}.variants[${variantIndex}].statements[${statementIndex}].options[${optionIndex}].effects[${effectIndex}]`,
              context: {
                kind: 'dialogue',
                scriptId: script.id,
                variantIndex,
                budgetFor: variant.budgetFor ?? [],
              },
            });
          });
        });
      });
    });
  }
  return sites;
}

function collectConditionSites(corpus: QuestCorpus): ConditionSite[] {
  const sites: ConditionSite[] = [];
  for (const quest of corpus.quests.values()) {
    const base = questFile(quest.id);
    quest.leads.forEach((lead, index) => {
      if (!lead.condition) return;
      sites.push({
        condition: lead.condition,
        location: `${base}.leads[${index}].condition`,
        ownerQuestId: quest.id,
        progression: true,
        kind: 'lead',
      });
    });
    quest.beats.forEach((beat, beatIndex) => {
      beat.objectives.forEach((objective, objectiveIndex) => {
        sites.push({
          condition: objective.doneWhen,
          location: `${base}.beats[${beatIndex}].objectives[${objectiveIndex}].doneWhen`,
          ownerQuestId: quest.id,
          progression: true,
          beatIndex,
          kind: 'objective',
        });
      });
      if (beat.completeWhen) {
        sites.push({
          condition: beat.completeWhen,
          location: `${base}.beats[${beatIndex}].completeWhen`,
          ownerQuestId: quest.id,
          progression: true,
          beatIndex,
          kind: 'beat',
        });
      }
    });
  }
  for (const interaction of corpus.interactions.values()) {
    if (!interaction.condition) continue;
    sites.push({
      condition: interaction.condition,
      location: `${interactionFile(interaction.id)}.condition`,
      progression: false,
      kind: 'interaction',
    });
  }
  for (const script of corpus.dialogue.values()) {
    script.variants.forEach((variant, index) => {
      if (!variant.condition) return;
      sites.push({
        condition: variant.condition,
        location: `${dialogueFile(script.id)}.variants[${index}].condition`,
        progression: false,
        kind: 'dialogue',
      });
    });
  }
  return sites;
}

function effectKind(effect: Effect): string {
  if ('setFlag' in effect) return 'setFlag';
  if ('choose' in effect) return 'choose';
  if ('grantItem' in effect) return 'grantItem';
  if ('grantMoney' in effect) return 'grantMoney';
  if ('discoverWaypoint' in effect) return 'discoverWaypoint';
  if ('grantFieldAbility' in effect) return 'grantFieldAbility';
  if ('recordDiscovery' in effect) return 'recordDiscovery';
  if ('acquireUnique' in effect) return 'acquireUnique';
  if ('setCompletionMark' in effect) return 'setCompletionMark';
  return 'discoverQuest';
}

/**
 * Semantic checks for the 16 #42 blocking codes. Rules that need the full M1
 * corpus (exact Legendary/Mythical count, density minimums) are driven by
 * `options.expectations`; M0 has no corpus, so they never block.
 */
function validateQuestCorpusSemantics(
  corpus: QuestCorpus,
  options: QuestValidationOptions,
  issues: ValidationIssue[],
): void {
  const references = options.references ?? {};
  const expectations = options.expectations ?? {};
  const handlerDeclarations =
    options.handlerRegistry ?? PRODUCTION_QUEST_HANDLER_REGISTRY;
  const handlerById = new Map<string, QuestHandlerDeclaration>();
  const handlerIndices = new Map<string, number>();

  const report = (
    code: string,
    location: string,
    message: string,
    expected?: unknown,
    actual?: unknown,
  ): void => {
    issues.push(validationIssue(code, location, message, expected, actual));
  };

  const flagIndexById = new Map<string, number>();
  corpus.flagOrder.forEach((flag, index) => flagIndexById.set(flag.id, index));
  const castIndexById = new Map<string, number>();
  corpus.castOrder.forEach((entry, index) => castIndexById.set(entry.id, index));

  const effectSites = collectEffectSites(corpus);
  const conditionSites = collectConditionSites(corpus);

  const producedFlags = new Set<string>();
  const recordedDiscoveries = new Set<string>();
  const attachedHandlerIds = new Set<string>();
  for (const quest of corpus.quests.values()) {
    if (quest.handlerId !== undefined) attachedHandlerIds.add(quest.handlerId);
    for (const beat of quest.beats) {
      if (beat.handlerId !== undefined) attachedHandlerIds.add(beat.handlerId);
    }
  }
  for (const interaction of corpus.interactions.values()) {
    if (interaction.handlerId !== undefined) attachedHandlerIds.add(interaction.handlerId);
  }
  for (const flag of corpus.flagOrder) {
    if (flag.initial) producedFlags.add(flag.id);
    // A rival battle win flag is written by the battle-end domain source when
    // the rival is beaten; the rival content family validates the record-to-
    // flag binding and the flag's declaration.
    if (isRivalWinFlag(flag.id)) producedFlags.add(flag.id);
    // A mini-boss win flag is written by the battle-end domain source from a
    // real class-roster battle; the quest's trial beat reads it and the
    // mini-boss block validates the binding and declaration.
    if (isMiniBossWinFlag(flag.id)) producedFlags.add(flag.id);
    // League opponent and field-lead win flags are written by the battle-end
    // domain source; the League family validates the record-to-flag binding.
    if (isLeagueWinFlag(flag.id) || isFieldLeadWinFlag(flag.id)) {
      producedFlags.add(flag.id);
    }
    // An ordinary trainer's defeat and rest-refreshed rematch records are
    // written by the battle-end domain source from a real class-roster
    // battle; the placement record validates the map binding and declaration.
    if (
      isOrdinaryTrainerDefeatedFlag(flag.id) ||
      isOrdinaryTrainerRematchFlag(flag.id)
    ) {
      producedFlags.add(flag.id);
    }
  }
  for (const declaration of handlerDeclarations) {
    if (!attachedHandlerIds.has(declaration.id)) continue;
    for (const flagId of declaration.allowedFlagWrites) producedFlags.add(flagId);
  }
  for (const site of effectSites) {
    if ('setFlag' in site.effect) producedFlags.add(site.effect.setFlag);
    if ('choose' in site.effect) producedFlags.add(site.effect.choose);
    if ('recordDiscovery' in site.effect) {
      producedFlags.add(`discovery.${site.effect.recordDiscovery}`);
      recordedDiscoveries.add(site.effect.recordDiscovery);
    }
  }

  // ---------------------------------------------------------------------
  // QST-SCHEMA / QST-ID: external and internal typed references.
  // ---------------------------------------------------------------------
  const checkSet = (
    values: ReadonlySet<string> | undefined,
    id: string,
    location: string,
    label: string,
  ): void => {
    if (values !== undefined && !values.has(id)) {
      report('QST-ID', location, `Unknown ${label} "${id}".`, `${label} id`, id);
    }
  };
  const checkSpecies = (id: string, location: string): void => {
    checkSet(references.species, id, location, 'species');
  };
  const checkForm = (speciesId: string, formKey: string, location: string): void => {
    if (references.formsBySpecies === undefined) return;
    const forms = references.formsBySpecies.get(speciesId);
    if (forms === undefined || !forms.has(formKey)) {
      report(
        'QST-ID',
        location,
        `Form "${formKey}" is not an admitted form of species "${speciesId}".`,
        'admitted form key',
        formKey,
      );
    }
  };
  const checkSubAreaRef = (
    site: { zoneId: string; subAreaId: string },
    location: string,
  ): void => {
    checkSet(references.zones, site.zoneId, `${location}.zoneId`, 'zone');
    if (references.subAreasByZone !== undefined) {
      const subAreas = references.subAreasByZone.get(site.zoneId);
      if (subAreas === undefined || !subAreas.has(site.subAreaId)) {
        report(
          'QST-ID',
          `${location}.subAreaId`,
          `Unknown sub-area "${site.subAreaId}" in zone "${site.zoneId}".`,
          'sub-area id',
          site.subAreaId,
        );
      }
    }
  };

  for (const entry of corpus.castOrder) {
    if (entry.scriptId !== undefined && !corpus.dialogue.has(entry.scriptId)) {
      report(
        'QST-ID',
        `cast.json.cast[${castIndexById.get(entry.id)}].scriptId`,
        `Unknown dialogue script "${entry.scriptId}".`,
        'script id',
        entry.scriptId,
      );
    }
  }

  const handoffEntries = corpus.castOrder.filter((entry) => entry.handoff === true);
  if (references.requireHandoff === true && handoffEntries.length === 0) {
    report(
      'QST-ID',
      'cast.json',
      'The slice handoff needs one cast entry marked "handoff": true.',
      'one handoff cast entry',
      0,
    );
  }
  if (handoffEntries.length > 1) {
    report(
      'QST-ID',
      'cast.json',
      'At most one cast entry may be the handoff.',
      'at most one handoff cast entry',
      handoffEntries.length,
    );
  }
  for (const entry of handoffEntries) {
    const location = `cast.json.cast[${castIndexById.get(entry.id)}]`;
    if (entry.kind !== 'core') {
      report(
        'QST-ID',
        `${location}.handoff`,
        `Handoff cast "${entry.id}" must be a core cast entry.`,
        'core',
        entry.kind,
      );
    }
    if (entry.scriptId === undefined) {
      report(
        'QST-ID',
        `${location}.scriptId`,
        `Handoff cast "${entry.id}" must reference its handoff script.`,
        'script id',
        undefined,
      );
    }
  }

  for (const discovery of corpus.discoveries.values()) {
    if (discovery.site) {
      checkSubAreaRef(discovery.site, `${discoveryFile(discovery.id)}.site`);
    }
  }

  for (const interaction of corpus.interactions.values()) {
    const base = interactionFile(interaction.id);
    if (interaction.target.kind === 'npc') {
      if (!corpus.cast.has(interaction.target.castId)) {
        report(
          'QST-ID',
          `${base}.target.castId`,
          `Unknown cast id "${interaction.target.castId}".`,
          'cast id',
          interaction.target.castId,
        );
      }
    } else {
      checkSubAreaRef(interaction.target.site, `${base}.target.site`);
    }
    if (interaction.scriptId !== undefined && !corpus.dialogue.has(interaction.scriptId)) {
      report(
        'QST-ID',
        `${base}.scriptId`,
        `Unknown dialogue script "${interaction.scriptId}".`,
        'script id',
        interaction.scriptId,
      );
    }
  }

  for (const quest of corpus.quests.values()) {
    const base = questFile(quest.id);
    quest.leads.forEach((lead, index) => {
      if ('interactionId' in lead.source) {
        if (!corpus.interactions.has(lead.source.interactionId)) {
          report(
            'QST-ID',
            `${base}.leads[${index}].source.interactionId`,
            `Unknown interaction "${lead.source.interactionId}".`,
            'interaction id',
            lead.source.interactionId,
          );
        }
      } else if (!corpus.discoveries.has(lead.source.discoveryId)) {
        report(
          'QST-ID',
          `${base}.leads[${index}].source.discoveryId`,
          `Unknown discovery "${lead.source.discoveryId}".`,
          'discovery id',
          lead.source.discoveryId,
        );
      }
    });
    if (quest.kind === 'side') {
      checkSet(references.zones, quest.zoneId, `${base}.zoneId`, 'zone');
      if (quest.miniBoss) {
        if (!corpus.cast.has(quest.miniBoss.castId)) {
          report(
            'QST-ID',
            `${base}.miniBoss.castId`,
            `Unknown cast id "${quest.miniBoss.castId}".`,
            'cast id',
            quest.miniBoss.castId,
          );
        }
        checkSet(
          references.trainerClasses,
          quest.miniBoss.trainerClassId,
          `${base}.miniBoss.trainerClassId`,
          'trainer class',
        );
        checkSet(
          references.rosters,
          `${quest.miniBoss.roster.tier}/${quest.miniBoss.roster.variant}`,
          `${base}.miniBoss.roster`,
          'roster',
        );
      }
    }
    if (quest.kind === 'legendary-mythical') {
      checkSpecies(quest.speciesId, `${base}.speciesId`);
      checkSpecies(quest.uniqueEncounter.speciesId, `${base}.uniqueEncounter.speciesId`);
      if ('lairId' in quest.uniqueEncounter.site) {
        checkSet(
          references.lairs,
          quest.uniqueEncounter.site.lairId,
          `${base}.uniqueEncounter.site.lairId`,
          'lair',
        );
      }
      quest.uniqueEncounter.formChoice?.options.forEach((option, index) => {
        checkForm(
          quest.speciesId,
          option.formKey,
          `${base}.uniqueEncounter.formChoice.options[${index}].formKey`,
        );
      });
    }
    quest.beats.forEach((beat, beatIndex) => {
      beat.objectives.forEach((objective, objectiveIndex) => {
        objective.progress?.flags.forEach((flagId, flagIndex) => {
          if (!corpus.flags.has(flagId)) {
            report(
              'QST-FLAG',
              `${base}.beats[${beatIndex}].objectives[${objectiveIndex}].progress.flags[${flagIndex}]`,
              `Unknown flag "${flagId}" in objective progress.`,
              'declared flag id',
              flagId,
            );
          }
        });
      });
    });
  }

  for (const script of corpus.dialogue.values()) {
    const base = dialogueFile(script.id);
    script.variants.forEach((variant, variantIndex) => {
      variant.budgetFor?.forEach((budget, budgetIndex) => {
        const location = `${base}.variants[${variantIndex}].budgetFor[${budgetIndex}]`;
        const quest = corpus.quests.get(budget.questId);
        if (!quest) {
          report(
            'QST-ID',
            `${location}.questId`,
            `Unknown quest "${budget.questId}" in dialogue budget attribution.`,
            'quest id',
            budget.questId,
          );
        } else if (
          budget.beatId !== undefined &&
          !quest.beats.some((beat) => beat.id === budget.beatId)
        ) {
          report(
            'QST-ID',
            `${location}.beatId`,
            `Unknown beat "${budget.beatId}" in quest "${budget.questId}".`,
            'beat id',
            budget.beatId,
          );
        }
      });
    });
  }

  for (const site of effectSites) {
    const { effect, location } = site;
    if ('grantItem' in effect) {
      checkSet(references.items, effect.grantItem.itemId, `${location}.grantItem.itemId`, 'item');
    }
    if ('discoverWaypoint' in effect) {
      checkSet(references.waypoints, effect.discoverWaypoint, `${location}.discoverWaypoint`, 'waypoint');
    }
    if ('recordDiscovery' in effect && !corpus.discoveries.has(effect.recordDiscovery)) {
      report(
        'QST-ID',
        `${location}.recordDiscovery`,
        `Unknown discovery "${effect.recordDiscovery}".`,
        'discovery id',
        effect.recordDiscovery,
      );
    }
    if ('acquireUnique' in effect) {
      checkSpecies(effect.acquireUnique.speciesId, `${location}.acquireUnique.speciesId`);
    }
    if ('discoverQuest' in effect && !corpus.quests.has(effect.discoverQuest)) {
      report(
        'QST-ID',
        `${location}.discoverQuest`,
        `Unknown quest "${effect.discoverQuest}".`,
        'quest id',
        effect.discoverQuest,
      );
    }
  }

  const objectiveExists = (objectiveId: string, questId?: string): boolean => {
    const quests =
      questId === undefined
        ? [...corpus.quests.values()]
        : [corpus.quests.get(questId)].filter(
            (quest): quest is Quest => quest !== undefined,
          );
    for (const quest of quests) {
      for (const beat of quest.beats) {
        if (beat.objectives.some((objective) => objective.id === objectiveId)) return true;
      }
    }
    return false;
  };

  for (const site of conditionSites) {
    for (const leaf of collectConditionLeaves(site.condition, site.location)) {
      const condition = leaf.condition;
      if ('questStatus' in condition) {
        const quest = corpus.quests.get(condition.questStatus);
        if (!quest) {
          report(
            'QST-ID',
            leaf.location,
            `Unknown quest "${condition.questStatus}" in condition.`,
            'quest id',
            condition.questStatus,
          );
        } else if (
          condition.beatId !== undefined &&
          !quest.beats.some((beat) => beat.id === condition.beatId)
        ) {
          report(
            'QST-ID',
            `${leaf.location}.beatId`,
            `Unknown beat "${condition.beatId}" in quest "${condition.questStatus}".`,
            'beat id',
            condition.beatId,
          );
        }
      }
      if ('itemAtLeast' in condition) {
        checkSet(
          references.items,
          condition.itemAtLeast.itemId,
          `${leaf.location}.itemId`,
          'item',
        );
      }
      if ('dex' in condition) {
        checkSpecies(condition.dex.speciesId, `${leaf.location}.speciesId`);
      }
      if ('variantFlag' in condition) {
        checkSpecies(condition.variantFlag.speciesId, `${leaf.location}.speciesId`);
        checkForm(
          condition.variantFlag.speciesId,
          condition.variantFlag.formKey,
          `${leaf.location}.formKey`,
        );
        if (references.variantFlagForms !== undefined) {
          const owningSpeciesId = references.variantFlagForms.get(
            condition.variantFlag.formKey,
          );
          if (owningSpeciesId === undefined) {
            report(
              'QST-ID',
              `${leaf.location}.formKey`,
              `Form "${condition.variantFlag.formKey}" is not an admitted variant-flag form.`,
              'admitted variant-flag form key',
              condition.variantFlag.formKey,
            );
          } else if (owningSpeciesId !== condition.variantFlag.speciesId) {
            report(
              'QST-ID',
              `${leaf.location}.formKey`,
              `Variant-flag form "${condition.variantFlag.formKey}" belongs to species "${owningSpeciesId}", not "${condition.variantFlag.speciesId}".`,
              owningSpeciesId,
              condition.variantFlag.speciesId,
            );
          }
        }
      }
      if ('uniqueSlot' in condition) {
        checkSpecies(condition.uniqueSlot.speciesId, `${leaf.location}.speciesId`);
        if (
          references.legendaryMythicalSpecies !== undefined &&
          !references.legendaryMythicalSpecies.has(
            condition.uniqueSlot.speciesId,
          )
        ) {
          report(
            'QST-ID',
            `${leaf.location}.speciesId`,
            `Species "${condition.uniqueSlot.speciesId}" has no Legendary/Mythical unique slot.`,
            'Legendary/Mythical species',
            condition.uniqueSlot.speciesId,
          );
        }
      }
      if ('owned' in condition) {
        checkSpecies(condition.owned.speciesId, `${leaf.location}.speciesId`);
        if (condition.owned.formKey !== undefined) {
          checkForm(
            condition.owned.speciesId,
            condition.owned.formKey,
            `${leaf.location}.formKey`,
          );
        }
      }
      if ('zone' in condition) {
        checkSet(references.zones, condition.zone, leaf.location, 'zone');
      }
      if ('subArea' in condition) {
        checkSubAreaRef(condition.subArea, leaf.location);
      }
      if ('weather' in condition) {
        checkSet(
          references.weatherStates,
          condition.weather,
          leaf.location,
          'weather state',
        );
      }
      if ('countAtLeast' in condition) {
        condition.countAtLeast.objectives?.forEach((objectiveId, index) => {
          const ownerQuestId = site.progression ? site.ownerQuestId : undefined;
          if (objectiveExists(objectiveId, ownerQuestId)) return;
          if (ownerQuestId !== undefined && objectiveExists(objectiveId)) {
            report(
              'QST-ID',
              `${leaf.location}.objectives[${index}]`,
              `Objective "${objectiveId}" is not in quest "${ownerQuestId}".`,
              `an objective of quest "${ownerQuestId}"`,
              objectiveId,
            );
            return;
          }
          report(
            'QST-ID',
            `${leaf.location}.objectives[${index}]`,
            `Unknown objective "${objectiveId}" in countAtLeast condition.`,
            'objective id',
            objectiveId,
          );
        });
      }
    }
  }

  for (const flag of corpus.flagOrder) {
    if (flag.owner !== 'world' && !corpus.quests.has(flag.owner)) {
      report(
        'QST-ID',
        `flags.json.flags[${flagIndexById.get(flag.id)}].owner`,
        `Unknown owning quest "${flag.owner}" for flag "${flag.id}".`,
        'quest id or world',
        flag.owner,
      );
    }
  }

  // ---------------------------------------------------------------------
  // QST-HANDLER: code-owned handler registry and attachment resolution.
  // ---------------------------------------------------------------------
  handlerDeclarations.forEach((declaration, index) => {
    // A code-owned registry may cover quests outside a subset corpus (the
    // test-only fixtures, for example). Only declarations whose scope exists
    // in this corpus are validated and attachable; the production corpus
    // contains every authored quest, so production declarations are never
    // skipped. A subset corpus can also reuse a production quest id for a
    // synthetic record (the quest-path fixture corpus reuses
    // "legendary.articuno"), so a quest-scoped declaration belongs to this
    // corpus only when at least one of its declared flag writes is declared
    // here; otherwise its flags are foreign to the subset and the whole
    // declaration is treated as out-of-corpus. A declaration with no flag
    // writes still attaches by scope alone, and the production corpus keeps
    // the unknown-flag and write-scope checks for every authored declaration.
    const scopePresent =
      declaration.scope === 'world' || corpus.quests.has(declaration.scope);
    const declarationPresent =
      scopePresent &&
      (declaration.scope === 'world' ||
        declaration.allowedFlagWrites.length === 0 ||
        declaration.allowedFlagWrites.some((flagId) => corpus.flags.has(flagId)));
    if (handlerIndices.has(declaration.id)) {
      report(
        'QST-HANDLER',
        `handlers.${declaration.id}.id`,
        `Duplicate handler id "${declaration.id}".`,
        'unique handler id',
        declaration.id,
      );
    } else {
      handlerIndices.set(declaration.id, index);
      if (declarationPresent) handlerById.set(declaration.id, declaration);
    }
    if (!declarationPresent) return;
    declaration.allowedFlagWrites.forEach((flagId, flagIndex) => {
      const flag = corpus.flags.get(flagId);
      if (!flag) {
        report(
          'QST-FLAG',
          `handlers.${declaration.id}.allowedFlagWrites[${flagIndex}]`,
          `Unknown flag "${flagId}" declared as a handler write.`,
          'declared flag id',
          flagId,
        );
        return;
      }
      const ownsFlag =
        declaration.scope === 'world'
          ? flag.owner === 'world'
          : flag.owner === declaration.scope;
      if (!ownsFlag) {
        report(
          'QST-HANDLER',
          `handlers.${declaration.id}.allowedFlagWrites[${flagIndex}]`,
          `Handler "${declaration.id}" declares a write to flag "${flagId}" outside its scope.`,
          declaration.scope,
          flag.owner,
        );
      }
    });
  });

  const checkHandlerAttachment = (
    handlerId: string,
    location: string,
    expectedQuestId?: string,
  ): void => {
    const declaration = handlerById.get(handlerId);
    if (!declaration) {
      report(
        'QST-HANDLER',
        location,
        `Handler "${handlerId}" is not registered in the code-owned handler registry.`,
        'registered handler id',
        handlerId,
      );
      return;
    }
    if (expectedQuestId !== undefined && declaration.scope !== expectedQuestId) {
      report(
        'QST-HANDLER',
        location,
        `Handler "${handlerId}" is scoped to "${declaration.scope}", not the owning quest "${expectedQuestId}".`,
        expectedQuestId,
        declaration.scope,
      );
    }
  };

  for (const quest of corpus.quests.values()) {
    const base = questFile(quest.id);
    if (quest.handlerId !== undefined) {
      checkHandlerAttachment(quest.handlerId, `${base}.handlerId`, quest.id);
    }
    quest.beats.forEach((beat, beatIndex) => {
      if (beat.handlerId !== undefined) {
        checkHandlerAttachment(
          beat.handlerId,
          `${base}.beats[${beatIndex}].handlerId`,
          quest.id,
        );
      }
    });
  }
  for (const interaction of corpus.interactions.values()) {
    if (interaction.handlerId !== undefined) {
      checkHandlerAttachment(
        interaction.handlerId,
        `${interactionFile(interaction.id)}.handlerId`,
      );
    }
  }

  // ---------------------------------------------------------------------
  // QST-FLAG: declarations, exclusive groups, writes, reads, producers.
  // ---------------------------------------------------------------------
  const allowedOwnersByContext = (site: EffectSite): ReadonlySet<string> => {
    if (site.context.kind === 'quest') return new Set([site.context.questId]);
    if (site.context.kind === 'interaction') return new Set(['world']);
    return new Set(['world', ...site.context.budgetFor.map((budget) => budget.questId)]);
  };

  for (const flag of corpus.flagOrder) {
    const index = flagIndexById.get(flag.id)!;
    const location = `flags.json.flags[${index}]`;
    if (flag.owner === 'world') {
      if (!flag.id.startsWith('world.')) {
        report(
          'QST-FLAG',
          `${location}.id`,
          `World flag "${flag.id}" must live under the "world." namespace.`,
          'world.<slug>',
          flag.id,
        );
      }
    } else if (!flag.id.startsWith(`${flag.owner}.`)) {
      report(
        'QST-FLAG',
        `${location}.id`,
        `Flag "${flag.id}" must live under its owner namespace "${flag.owner}.".`,
        `${flag.owner}.<slug>`,
        flag.id,
      );
    }
    if (
      isOrdinaryTrainerRematchFlag(flag.id) &&
      flag.refreshOnRest !== true
    ) {
      report(
        'QST-FLAG',
        `${location}.refreshOnRest`,
        'An ordinary-trainer rematch flag must refresh on rest.',
        true,
        flag.refreshOnRest ?? false,
      );
    }
    if (
      isOrdinaryTrainerDefeatedFlag(flag.id) &&
      flag.refreshOnRest === true
    ) {
      report(
        'QST-FLAG',
        `${location}.refreshOnRest`,
        'An ordinary-trainer defeat record must persist across rests.',
        false,
        true,
      );
    }
    if (isRivalWinFlag(flag.id) && flag.refreshOnRest === true) {
      report(
        'QST-FLAG',
        `${location}.refreshOnRest`,
        'A rival win record must persist across rests so a win never rematches.',
        false,
        true,
      );
    }
    if (isMiniBossWinFlag(flag.id) && flag.refreshOnRest === true) {
      report(
        'QST-FLAG',
        `${location}.refreshOnRest`,
        'A mini-boss win record must persist across rests so a win never rematches.',
        false,
        true,
      );
    }
    if (
      (isLeagueWinFlag(flag.id) || isFieldLeadWinFlag(flag.id)) &&
      flag.refreshOnRest === true
    ) {
      report(
        'QST-FLAG',
        `${location}.refreshOnRest`,
        'A League or field-lead win record must persist across rests so a win never rematches.',
        false,
        true,
      );
    }
    if (!producedFlags.has(flag.id)) {
      report(
        'QST-FLAG',
        `${location}.id`,
        `Authored flag "${flag.id}" has no producer (initial value, effect, handler, or domain source).`,
        'a producer',
        undefined,
      );
    }
  }

  const groups = new Map<string, FlagDeclaration[]>();
  for (const flag of corpus.flagOrder) {
    if (flag.group === undefined) continue;
    const members = groups.get(flag.group) ?? [];
    members.push(flag);
    groups.set(flag.group, members);
  }
  for (const [groupId, members] of groups) {
    if (members.length < 2) {
      const first = members[0]!;
      report(
        'QST-FLAG',
        `flags.json.flags[${flagIndexById.get(first.id)}].group`,
        `Exclusive flag group "${groupId}" needs at least two members.`,
        'at least 2 members',
        members.length,
      );
    }
    const initialTrue = members.filter((member) => member.initial);
    if (initialTrue.length > 1) {
      const second = initialTrue[1]!;
      report(
        'QST-FLAG',
        `flags.json.flags[${flagIndexById.get(second.id)}].initial`,
        `Exclusive flag group "${groupId}" may have at most one initially true member.`,
        'at most one initial true',
        initialTrue.map((member) => member.id),
      );
    }
  }

  for (const site of effectSites) {
    const { effect, location } = site;
    const flagId = 'setFlag' in effect ? effect.setFlag : 'choose' in effect ? effect.choose : undefined;
    if (flagId === undefined) continue;
    const field = 'setFlag' in effect ? 'setFlag' : 'choose';
    const flag = corpus.flags.get(flagId);
    const flagLocation = `${location}.${field}`;
    if (!flag) {
      report(
        'QST-FLAG',
        flagLocation,
        `Unknown flag "${flagId}" in effect.`,
        'declared flag id',
        flagId,
      );
      continue;
    }
    if (field === 'setFlag' && flag.group !== undefined) {
      report(
        'QST-FLAG',
        flagLocation,
        `Grouped flag "${flagId}" must be written with choose, not setFlag.`,
        'choose',
        'setFlag',
      );
    }
    if (field === 'choose' && flag.group === undefined) {
      report(
        'QST-FLAG',
        flagLocation,
        `choose may only target a flag in an exclusive group; "${flagId}" has no group.`,
        'a grouped flag',
        flagId,
      );
    }
    const allowed = allowedOwnersByContext(site);
    if (!allowed.has(flag.owner)) {
      report(
        'QST-FLAG',
        flagLocation,
        `This context may not write flag "${flagId}" owned by "${flag.owner}".`,
        [...allowed].sort(),
        flag.owner,
      );
    }
  }

  const checkFlagRead = (flagId: string, location: string): void => {
    if (flagId.startsWith('discovery.')) {
      const discoveryId = flagId.slice('discovery.'.length);
      if (!corpus.discoveries.has(discoveryId)) {
        report(
          'QST-FLAG',
          location,
          `Derived discovery flag "${flagId}" has no discovery record.`,
          'existing discovery id',
          discoveryId,
        );
      } else if (!recordedDiscoveries.has(discoveryId)) {
        report(
          'QST-FLAG',
          location,
          `Derived discovery flag "${flagId}" has no recordDiscovery producer.`,
          'recordDiscovery effect',
          discoveryId,
        );
      }
      return;
    }
    const flag = corpus.flags.get(flagId);
    if (!flag) {
      report(
        'QST-FLAG',
        location,
        `Unknown flag "${flagId}" read by content.`,
        'declared flag id',
        flagId,
      );
      return;
    }
    if (!producedFlags.has(flagId)) {
      report(
        'QST-FLAG',
        location,
        `Flag "${flagId}" is read but has no producer.`,
        'a producer',
        undefined,
      );
    }
  };

  for (const site of conditionSites) {
    for (const leaf of collectConditionLeaves(site.condition, site.location)) {
      if ('flag' in leaf.condition) {
        checkFlagRead(leaf.condition.flag, leaf.location);
      }
      if ('countAtLeast' in leaf.condition) {
        leaf.condition.countAtLeast.flags?.forEach((flagId, index) => {
          checkFlagRead(flagId, `${leaf.location}.flags[${index}]`);
        });
      }
    }
  }
  for (const quest of corpus.quests.values()) {
    const base = questFile(quest.id);
    quest.beats.forEach((beat, beatIndex) => {
      beat.objectives.forEach((objective, objectiveIndex) => {
        objective.progress?.flags.forEach((flagId, flagIndex) => {
          checkFlagRead(
            flagId,
            `${base}.beats[${beatIndex}].objectives[${objectiveIndex}].progress.flags[${flagIndex}]`,
          );
        });
      });
    });
  }

  // ---------------------------------------------------------------------
  // QST-BEAT
  // ---------------------------------------------------------------------
  for (const quest of corpus.quests.values()) {
    const base = questFile(quest.id);
    if (quest.beats.length === 0) {
      report('QST-BEAT', `${base}.beats`, 'A quest must have at least one beat.');
      continue;
    }
    const beatIds = new Set<string>();
    quest.beats.forEach((beat, beatIndex) => {
      const beatLocation = `${base}.beats[${beatIndex}]`;
      if (beatIds.has(beat.id)) {
        report(
          'QST-ID',
          `${beatLocation}.id`,
          `Duplicate beat id "${beat.id}" within quest "${quest.id}".`,
          'unique beat id',
          beat.id,
        );
      }
      beatIds.add(beat.id);
      const count = beat.objectives.length;
      if (quest.kind === 'side' && count !== 1) {
        report(
          'QST-BEAT',
          `${beatLocation}.objectives`,
          `Side quest beats must have exactly one objective, found ${count}.`,
          1,
          count,
        );
      } else if (quest.kind === 'main' && (count < 1 || count > 3)) {
        report(
          'QST-BEAT',
          `${beatLocation}.objectives`,
          `Main quest beats must have 1–3 objectives, found ${count}.`,
          [1, 3],
          count,
        );
      } else if (quest.kind === 'legendary-mythical' && count < 1) {
        report(
          'QST-BEAT',
          `${beatLocation}.objectives`,
          'Legendary/Mythical quest beats must have at least one objective.',
          '1 or more',
          count,
        );
      }
      if (quest.kind === 'side' && beat.role !== undefined) {
        report(
          'QST-BEAT',
          `${beatLocation}.role`,
          'Side quest beats do not carry roles.',
          undefined,
          beat.role,
        );
      }
      const objectiveIds = new Set<string>();
      beat.objectives.forEach((objective, objectiveIndex) => {
        const objectiveLocation = `${beatLocation}.objectives[${objectiveIndex}]`;
        if (objectiveIds.has(objective.id)) {
          report(
            'QST-ID',
            `${objectiveLocation}.id`,
            `Duplicate objective id "${objective.id}" within beat "${beat.id}".`,
            'unique objective id',
            objective.id,
          );
        }
        objectiveIds.add(objective.id);
        if (objective.progress) {
          const matching = collectConditionLeaves(objective.doneWhen, '').some((leaf) => {
            if (!('countAtLeast' in leaf.condition)) return false;
            const count = leaf.condition.countAtLeast;
            const sameFlags =
              JSON.stringify([...(count.flags ?? [])].sort()) ===
              JSON.stringify([...objective.progress!.flags].sort());
            return sameFlags && count.n === objective.progress!.target;
          });
          if (!matching) {
            report(
              'QST-BEAT',
              `${objectiveLocation}.progress`,
              'Objective progress must match a countAtLeast condition over the same flags.',
              { flags: objective.progress.flags, n: objective.progress.target },
              objective.doneWhen,
            );
          }
        }
      });
    });
  }

  // ---------------------------------------------------------------------
  // QST-SIGNATURE
  // ---------------------------------------------------------------------
  const signatureOwners = new Map<string, string>();
  for (const quest of corpus.quests.values()) {
    const base = questFile(quest.id);
    if (quest.kind !== 'legendary-mythical') {
      quest.beats.forEach((beat, beatIndex) => {
        if (beat.signatureId !== undefined) {
          report(
            'QST-SIGNATURE',
            `${base}.beats[${beatIndex}].signatureId`,
            'Only Legendary/Mythical quests may carry signature beats.',
            undefined,
            beat.signatureId,
          );
        }
      });
      continue;
    }
    const signatureBeats = quest.beats.filter((beat) => beat.signatureId !== undefined);
    if (signatureBeats.length !== 1) {
      report(
        'QST-SIGNATURE',
        `${base}.beats`,
        `Legendary/Mythical quest "${quest.id}" must have exactly one signature beat, found ${signatureBeats.length}.`,
        1,
        signatureBeats.length,
      );
    }
    if (quest.beats[0]?.role !== 'lead') {
      report(
        'QST-SIGNATURE',
        `${base}.beats[0].role`,
        'A Legendary/Mythical quest must start with a lead beat.',
        'lead',
        quest.beats[0]?.role,
      );
    }
    const lastIndex = quest.beats.length - 1;
    if (quest.beats[lastIndex]?.role !== 'confrontation') {
      report(
        'QST-SIGNATURE',
        `${base}.beats[${lastIndex}].role`,
        'A Legendary/Mythical quest must end with a confrontation beat.',
        'confrontation',
        quest.beats[lastIndex]?.role,
      );
    }
    const hasMiddleTrial = quest.beats
      .slice(1, -1)
      .some((beat) => beat.role === 'trial');
    if (!hasMiddleTrial) {
      report(
        'QST-SIGNATURE',
        `${base}.beats`,
        'A Legendary/Mythical quest needs at least one middle trial beat.',
        'a trial beat',
        undefined,
      );
    }
    quest.beats.forEach((beat, beatIndex) => {
      if (beat.signatureId === undefined) return;
      const existing = signatureOwners.get(beat.signatureId);
      if (existing !== undefined) {
        report(
          'QST-SIGNATURE',
          `${base}.beats[${beatIndex}].signatureId`,
          `Signature id "${beat.signatureId}" is already used by "${existing}".`,
          'globally unique signature id',
          beat.signatureId,
        );
      } else {
        signatureOwners.set(beat.signatureId, quest.id);
      }
    });
  }

  // ---------------------------------------------------------------------
  // QST-LEAD
  // ---------------------------------------------------------------------
  for (const quest of corpus.quests.values()) {
    const base = questFile(quest.id);
    const social = quest.leads.filter((lead) => lead.kind === 'social');
    const environmental = quest.leads.filter((lead) => lead.kind === 'environmental');
    if (quest.kind === 'legendary-mythical') {
      if (social.length === 0 || environmental.length === 0) {
        report(
          'QST-LEAD',
          `${base}.leads`,
          'A Legendary/Mythical quest needs at least one social and one environmental lead.',
          { social: 1, environmental: 1 },
          { social: social.length, environmental: environmental.length },
        );
      } else {
        const socialSources = new Set(social.map((lead) => JSON.stringify(lead.source)));
        const environmentalSources = new Set(
          environmental.map((lead) => JSON.stringify(lead.source)),
        );
        const independent = [...socialSources].some(
          (source) => !environmentalSources.has(source),
        );
        if (!independent) {
          report(
            'QST-LEAD',
            `${base}.leads`,
            'Social and environmental leads must resolve from independent sources.',
            'distinct lead sources',
            undefined,
          );
        }
      }
    } else if (quest.leads.length === 0) {
      report(
        'QST-LEAD',
        `${base}.leads`,
        quest.kind === 'main'
          ? 'The main quest needs its opening lead.'
          : 'A side quest needs at least one lead.',
        'at least one lead',
        0,
      );
    }
    quest.leads.forEach((lead, leadIndex) => {
      const leadLocation = `${base}.leads[${leadIndex}]`;
      let triggerCondition: Condition | undefined;
      let triggerFound = false;
      if ('interactionId' in lead.source) {
        const interaction = corpus.interactions.get(lead.source.interactionId);
        if (!interaction) return;
        triggerCondition = interaction.condition;
        const discovers = (interaction.effects ?? []).some(
          (effect) => 'discoverQuest' in effect && effect.discoverQuest === quest.id,
        );
        triggerFound = discovers;
        if (!discovers) {
          report(
            'QST-LEAD',
            `${leadLocation}.source`,
            `Lead source interaction "${interaction.id}" does not discover quest "${quest.id}".`,
            `discoverQuest ${quest.id}`,
            undefined,
          );
        }
      } else {
        const discoveryId = lead.source.discoveryId;
        const recording = [...corpus.interactions.values()].filter((interaction) =>
          (interaction.effects ?? []).some(
            (effect) => 'recordDiscovery' in effect && effect.recordDiscovery === discoveryId,
          ),
        );
        const discovering = recording.find((interaction) =>
          (interaction.effects ?? []).some(
            (effect) => 'discoverQuest' in effect && effect.discoverQuest === quest.id,
          ),
        );
        triggerFound = discovering !== undefined;
        triggerCondition = discovering?.condition;
        if (!triggerFound) {
          report(
            'QST-LEAD',
            `${leadLocation}.source`,
            `Discovery lead "${discoveryId}" is not recorded by an interaction that also discovers quest "${quest.id}".`,
            'matching interaction',
            undefined,
          );
        }
      }
      if (triggerFound && lead.condition !== undefined) {
        if (JSON.stringify(lead.condition) !== JSON.stringify(triggerCondition)) {
          report(
            'QST-LEAD',
            `${leadLocation}.condition`,
            'A lead condition must match the referenced trigger condition.',
            triggerCondition,
            lead.condition,
          );
        }
      }
    });
  }

  // ---------------------------------------------------------------------
  // QST-UNIQUE
  // ---------------------------------------------------------------------
  const uniqueQuests = [...corpus.quests.values()].filter(
    (quest) => quest.kind === 'legendary-mythical',
  );
  const speciesOwners = new Map<string, string[]>();
  for (const quest of uniqueQuests) {
    const base = questFile(quest.id);
    const slug = quest.id.slice(quest.id.indexOf('.') + 1);
    if (quest.speciesId !== slug) {
      report(
        'QST-UNIQUE',
        `${base}.speciesId`,
        `Legendary/Mythical quest "${quest.id}" must target species "${slug}".`,
        slug,
        quest.speciesId,
      );
    }
    if (quest.uniqueEncounter.speciesId !== quest.speciesId) {
      report(
        'QST-UNIQUE',
        `${base}.uniqueEncounter.speciesId`,
        'The unique encounter species must equal the quest species.',
        quest.speciesId,
        quest.uniqueEncounter.speciesId,
      );
    }
    const owners = speciesOwners.get(quest.speciesId) ?? [];
    owners.push(quest.id);
    speciesOwners.set(quest.speciesId, owners);

    const lastIndex = quest.beats.length - 1;
    const finalBeat = quest.beats[lastIndex];
    const acquireEffects = (finalBeat?.effects ?? []).filter(
      (effect) => 'acquireUnique' in effect,
    );
    const acquireMatches = acquireEffects.some(
      (effect) =>
        'acquireUnique' in effect &&
        effect.acquireUnique.speciesId === quest.speciesId,
    );
    if (!acquireMatches) {
      report(
        'QST-UNIQUE',
        `${base}.beats[${lastIndex}].effects`,
        'The final beat must declare acquireUnique for the quest species.',
        quest.speciesId,
        acquireEffects,
      );
    }
    const hasSlotCompletion =
      (finalBeat?.completeWhen
        ? collectConditionLeaves(finalBeat.completeWhen, '').some(
            (leaf) =>
              'uniqueSlot' in leaf.condition &&
              leaf.condition.uniqueSlot.speciesId === quest.speciesId &&
              leaf.condition.uniqueSlot.state === 'acquired',
          )
        : false) ||
      (finalBeat?.objectives ?? []).some((objective) =>
        collectConditionLeaves(objective.doneWhen, '').some(
          (leaf) =>
            'uniqueSlot' in leaf.condition &&
            leaf.condition.uniqueSlot.speciesId === quest.speciesId &&
            leaf.condition.uniqueSlot.state === 'acquired',
        ),
      );
    if (!hasSlotCompletion) {
      report(
        'QST-UNIQUE',
        `${base}.beats[${lastIndex}].objectives`,
        'The final beat must complete on the quest species\' unique slot being acquired.',
        { uniqueSlot: { speciesId: quest.speciesId, state: 'acquired' } },
        undefined,
      );
    }
    if ('lairId' in quest.uniqueEncounter.site) {
      const expectedLevel = references.lairBandTop?.get(
        quest.uniqueEncounter.site.lairId,
      );
      if (expectedLevel !== undefined && quest.uniqueEncounter.level !== expectedLevel) {
        report(
          'QST-UNIQUE',
          `${base}.uniqueEncounter.level`,
          'The unique encounter level must be the top of its site\'s zone band.',
          expectedLevel,
          quest.uniqueEncounter.level,
        );
      }
    } else if (quest.uniqueEncounter.level !== 70) {
      report(
        'QST-UNIQUE',
        `${base}.uniqueEncounter.level`,
        'A Seam unique encounter is level 70.',
        70,
        quest.uniqueEncounter.level,
      );
    }
    const formChoice = quest.uniqueEncounter.formChoice;
    if (formChoice) {
      formChoice.options.forEach((option, index) => {
        const flag = corpus.flags.get(option.flagId);
        if (!flag) {
          report(
            'QST-FLAG',
            `${base}.uniqueEncounter.formChoice.options[${index}].flagId`,
            `Unknown flag "${option.flagId}" in form choice.`,
            'declared flag id',
            option.flagId,
          );
        } else if (flag.group !== formChoice.groupId) {
          report(
            'QST-UNIQUE',
            `${base}.uniqueEncounter.formChoice.options[${index}].flagId`,
            `Form option flag "${option.flagId}" must belong to group "${formChoice.groupId}".`,
            formChoice.groupId,
            flag.group,
          );
        }
      });
    }
    if (references.wildSpecies?.has(quest.speciesId)) {
      report(
        'QST-UNIQUE',
        `${base}.speciesId`,
        `Legendary/Mythical species "${quest.speciesId}" must not be a wild entry.`,
        'no wild entry',
        quest.speciesId,
      );
    }
    if (references.legendaryMythicalSpecies && !references.legendaryMythicalSpecies.has(quest.speciesId)) {
      report(
        'QST-UNIQUE',
        `${base}.speciesId`,
        `Species "${quest.speciesId}" is not in the accepted Legendary/Mythical set.`,
        'accepted Legendary/Mythical species',
        quest.speciesId,
      );
    }
  }
  for (const [speciesId, owners] of speciesOwners) {
    if (owners.length > 1) {
      for (const owner of owners.slice(1)) {
        report(
          'QST-UNIQUE',
          `${questFile(owner)}.speciesId`,
          `Species "${speciesId}" is covered by more than one Legendary/Mythical quest.`,
          'one quest per unique species',
          owners,
        );
      }
    }
  }
  if (expectations.legendaryMythicalSpecies) {
    const expected = [...expectations.legendaryMythicalSpecies].sort();
    const actual = [...speciesOwners.keys()].sort();
    for (const speciesId of expected) {
      if (!speciesOwners.has(speciesId)) {
        report(
          'QST-UNIQUE',
          'quests',
          `Legendary/Mythical species "${speciesId}" has no quest.`,
          expected,
          actual,
        );
      }
    }
    for (const speciesId of actual) {
      if (!expected.includes(speciesId)) {
        report(
          'QST-UNIQUE',
          `quests.${speciesId}`,
          `Legendary/Mythical quest targets unexpected species "${speciesId}".`,
          expected,
          speciesId,
        );
      }
    }
  }

  // ---------------------------------------------------------------------
  // QST-SIDE
  // ---------------------------------------------------------------------
  const sideQuests = [...corpus.quests.values()].filter(
    (quest) => quest.kind === 'side',
  );
  const sidePerZone = new Map<string, number>();
  const siteTrialsPerZone = new Map<string, number>();
  let siteTrials = 0;
  let miniBosses = 0;
  const maxPerZone = expectations.maxSideQuestsPerZone ?? 3;
  const maxTrialsPerZone = expectations.maxSiteTrialsPerZone ?? 1;
  const maxTrials = expectations.maxSiteTrials ?? 6;
  const maxMiniBosses = expectations.maxMiniBosses ?? 6;
  const allowedSideRewards = new Set([
    'setFlag',
    'grantItem',
    'grantMoney',
    'discoverWaypoint',
    'recordDiscovery',
  ]);
  for (const quest of sideQuests) {
    const base = questFile(quest.id);
    const zoneCount = (sidePerZone.get(quest.zoneId) ?? 0) + 1;
    sidePerZone.set(quest.zoneId, zoneCount);
    if (zoneCount > maxPerZone) {
      report(
        'QST-SIDE',
        `${base}.zoneId`,
        `Zone "${quest.zoneId}" has more than ${maxPerZone} side quests.`,
        maxPerZone,
        zoneCount,
      );
    }
    if (quest.shape === 'site-trial') {
      siteTrials += 1;
      const trialCount = (siteTrialsPerZone.get(quest.zoneId) ?? 0) + 1;
      siteTrialsPerZone.set(quest.zoneId, trialCount);
      if (trialCount > maxTrialsPerZone) {
        report(
          'QST-SIDE',
          `${base}.shape`,
          `Zone "${quest.zoneId}" has more than ${maxTrialsPerZone} Site trial.`,
          maxTrialsPerZone,
          trialCount,
        );
      }
    }
    if (quest.miniBoss) {
      miniBosses += 1;
      if (quest.shape !== 'site-trial') {
        report(
          'QST-SIDE',
          `${base}.miniBoss`,
          'Only a Site trial side quest may declare a mini-boss.',
          'site-trial',
          quest.shape,
        );
      }
      const expectedLevel = references.zoneBandTop?.get(quest.zoneId);
      if (expectedLevel !== undefined && quest.miniBoss.level !== expectedLevel) {
        report(
          'QST-SIDE',
          `${base}.miniBoss.level`,
          'A mini-boss level must equal the top of its zone band.',
          expectedLevel,
          quest.miniBoss.level,
        );
      }
      const rosterKey = trainerRosterKey(
        quest.miniBoss.trainerClassId,
        quest.miniBoss.roster.tier,
        quest.miniBoss.roster.variant,
      );
      // The accepted first-hour mini-bosses fight their class's T1 rematch
      // roster; the roster family already enforces itemless T1 members.
      if (
        quest.miniBoss.roster.tier !== 'T1' ||
        quest.miniBoss.roster.variant !== 'rematch'
      ) {
        report(
          'QST-SIDE',
          `${base}.miniBoss.roster`,
          'A first-hour mini-boss must use its class T1 rematch roster.',
          { tier: 'T1', variant: 'rematch' },
          quest.miniBoss.roster,
        );
      }
      // The controller intercepts `world.mini-boss` and starts the class
      // battle only at the quest's trial beat. The binding is the one
      // unconditioned interaction on the mini-boss cast; scripts may vary by
      // flag state.
      const bindings = [...corpus.interactions.values()].filter(
        (interaction) =>
          interaction.event === 'interact' &&
          interaction.handlerId === 'world.mini-boss' &&
          interaction.target.kind === 'npc' &&
          interaction.target.castId === quest.miniBoss!.castId,
      );
      if (bindings.length !== 1) {
        report(
          'QST-SIDE',
          `${base}.miniBoss`,
          `A mini-boss needs exactly one world.mini-boss interaction targeting its cast "${quest.miniBoss.castId}", found ${bindings.length}.`,
          1,
          bindings.length,
        );
      }
      const winFlag = miniBossWinFlag(quest.miniBoss.castId);
      const winDeclaration = corpus.flags.get(winFlag);
      if (winDeclaration === undefined) {
        report(
          'QST-SIDE',
          `${base}.miniBoss.castId`,
          `A mini-boss requires its derived win flag "${winFlag}" to be declared.`,
          winFlag,
          undefined,
        );
      } else {
        if (winDeclaration.owner !== 'world') {
          report(
            'QST-SIDE',
            `${base}.miniBoss.castId`,
            `The mini-boss win flag "${winFlag}" must be owned by the world.`,
            'world',
            winDeclaration.owner,
          );
        }
        if (winDeclaration.refreshOnRest === true) {
          report(
            'QST-SIDE',
            `${base}.miniBoss.castId`,
            `The mini-boss win flag "${winFlag}" must not refresh on rest.`,
            false,
            true,
          );
        }
      }
      const trialBeats = quest.beats.filter((beat) =>
        beat.objectives.some((objective) =>
          collectConditionLeaves(objective.doneWhen, '').some(
            (leaf) =>
              'flag' in leaf.condition && leaf.condition.flag === winFlag,
          ),
        ),
      );
      if (trialBeats.length !== 1) {
        report(
          'QST-SIDE',
          `${base}.beats`,
          `A mini-boss quest needs exactly one trial beat whose objective reads its derived win flag "${winFlag}", found ${trialBeats.length}.`,
          1,
          trialBeats.length,
        );
      } else if (trialBeats[0]!.handlerId !== undefined) {
        report(
          'QST-SIDE',
          `${base}.beats[${quest.beats.indexOf(trialBeats[0]!)}].handlerId`,
          'The mini-boss trial beat is settled by the derived win flag and must not declare a handler.',
          undefined,
          trialBeats[0]!.handlerId,
        );
      }
      const rosterSpecies = references.rosterSpecies?.get(rosterKey);
      if (rosterSpecies !== undefined) {
        if (rosterSpecies.length < 2 || rosterSpecies.length > 4) {
          report(
            'QST-SIDE',
            `${base}.miniBoss.roster`,
            'A mini-boss roster must contain 2–4 Pokémon.',
            [2, 4],
            rosterSpecies.length,
          );
        }
        if (
          references.legendaryMythicalSpecies &&
          rosterSpecies.some((speciesId) =>
            references.legendaryMythicalSpecies!.has(speciesId),
          )
        ) {
          report(
            'QST-SIDE',
            `${base}.miniBoss.roster`,
            'A mini-boss roster may not contain Legendary/Mythical Pokémon.',
            'ordinary species only',
            rosterSpecies,
          );
        }
      }
    }
    quest.rewards?.forEach((effect, index) => {
      if (!allowedSideRewards.has(effectKind(effect))) {
        report(
          'QST-SIDE',
          `${base}.rewards[${index}]`,
          `Reward kind "${effectKind(effect)}" is not on the side-quest reward allowlist.`,
          [...allowedSideRewards],
          effectKind(effect),
        );
      }
    });
    for (const siteEffect of effectSites) {
      if (
        siteEffect.context.kind === 'quest' &&
        siteEffect.context.questId === quest.id &&
        'acquireUnique' in siteEffect.effect
      ) {
        report(
          'QST-SIDE',
          siteEffect.location,
          'Side quests may not target a Legendary/Mythical acquisition.',
          'side-quest effects',
          'acquireUnique',
        );
      }
    }
  }
  if (siteTrials > maxTrials) {
    report(
      'QST-SIDE',
      'quests',
      `Expected at most ${maxTrials} Site trials, found ${siteTrials}.`,
      maxTrials,
      siteTrials,
    );
  }
  if (miniBosses > maxMiniBosses) {
    report(
      'QST-SIDE',
      'quests',
      `Expected at most ${maxMiniBosses} mini-bosses, found ${miniBosses}.`,
      maxMiniBosses,
      miniBosses,
    );
  }
  if (expectations.sideQuestCount) {
    const { min, max } = expectations.sideQuestCount;
    if (sideQuests.length < min || sideQuests.length > max) {
      report(
        'QST-SIDE',
        'quests',
        `Expected ${min}–${max} side quests, found ${sideQuests.length}.`,
        [min, max],
        sideQuests.length,
      );
    }
  }
  if (expectations.zones && expectations.standardSideQuestsPerZone !== undefined) {
    for (const zoneId of expectations.zones) {
      const standard = sideQuests.filter(
        (quest) =>
          quest.zoneId === zoneId && quest.shape !== 'site-trial',
      ).length;
      if (standard !== expectations.standardSideQuestsPerZone) {
        report(
          'QST-SIDE',
          `quests.${zoneId}`,
          `Zone "${zoneId}" must have ${expectations.standardSideQuestsPerZone} standard side quests, found ${standard}.`,
          expectations.standardSideQuestsPerZone,
          standard,
        );
      }
    }
  }
  if (expectations.firstHourSiteTrialZones) {
    for (const zoneId of expectations.firstHourSiteTrialZones) {
      const hasTrial = sideQuests.some(
        (quest) => quest.zoneId === zoneId && quest.shape === 'site-trial',
      );
      if (!hasTrial) {
        report(
          'QST-SIDE',
          `quests.${zoneId}`,
          `The first-hour zone "${zoneId}" must have a Site trial.`,
          'a Site trial',
          undefined,
        );
      }
    }
  }

  // ---------------------------------------------------------------------
  // QST-MAIN
  // ---------------------------------------------------------------------
  const mainQuests = [...corpus.quests.values()].filter(
    (quest) => quest.kind === 'main',
  );
  if (mainQuests.length > 1) {
    report(
      'QST-MAIN',
      'quests',
      `Expected exactly one main quest, found ${mainQuests.length}.`,
      1,
      mainQuests.length,
    );
  }
  if (mainQuests.length === 0 && expectations.requireMainQuest) {
    report(
      'QST-MAIN',
      'quests',
      'The main quest is required by the corpus contract.',
      'one main quest',
      0,
    );
  }
  for (const quest of mainQuests) {
    const base = questFile(quest.id);
    if (quest.beats.length !== 6) {
      report(
        'QST-MAIN',
        `${base}.beats`,
        'The main quest must have five chapter beats plus an epilogue.',
        6,
        quest.beats.length,
      );
    }
    quest.beats.forEach((beat, beatIndex) => {
      const expectedRole = beatIndex < 5 ? 'chapter' : 'epilogue';
      if (beatIndex < 6 && beat.role !== expectedRole) {
        report(
          'QST-MAIN',
          `${base}.beats[${beatIndex}].role`,
          `Main quest beat ${beatIndex + 1} must be a ${expectedRole} beat.`,
          expectedRole,
          beat.role,
        );
      }
      if (beat.role === 'chapter' && beat.journalLead === undefined) {
        report(
          'QST-JOURNAL',
          `${base}.beats[${beatIndex}].journalLead`,
          'Main quest chapter beats must carry a journalLead.',
          'journalLead',
          undefined,
        );
      }
    });
    const lastIndex = quest.beats.length - 1;
    const closes = lastIndex >= 0 &&
      (quest.beats[lastIndex]?.effects ?? []).some(
        (effect) =>
          'setCompletionMark' in effect &&
          effect.setCompletionMark === 'renewed-bargain',
      );
    if (!closes) {
      report(
        'QST-MAIN',
        `${base}.beats[${lastIndex}].effects`,
        'The main quest must close with the Renewed Bargain completion mark.',
        { setCompletionMark: 'renewed-bargain' },
        quest.beats[lastIndex]?.effects,
      );
    }
    for (const siteEffect of effectSites) {
      if (
        siteEffect.context.kind === 'quest' &&
        siteEffect.context.questId === quest.id &&
        'acquireUnique' in siteEffect.effect
      ) {
        report(
          'QST-MAIN',
          siteEffect.location,
          'The main quest may not stage a Legendary/Mythical acquisition.',
          'no acquireUnique',
          'acquireUnique',
        );
      }
    }
  }

  // ---------------------------------------------------------------------
  // QST-JOURNAL
  // ---------------------------------------------------------------------
  for (const site of conditionSites) {
    if (!site.progression) continue;
    for (const leaf of collectConditionLeaves(site.condition, site.location)) {
      if ('flag' in leaf.condition && leaf.condition.flag.startsWith('discovery.')) {
        report(
          'QST-JOURNAL',
          leaf.location,
          'A quest progression condition may not gate on a journal discovery.',
          'no discovery flag read',
          leaf.condition.flag,
        );
      }
      if ('countAtLeast' in leaf.condition) {
        leaf.condition.countAtLeast.flags?.forEach((flagId, index) => {
          if (flagId.startsWith('discovery.')) {
            report(
              'QST-JOURNAL',
              `${leaf.location}.flags[${index}]`,
              'A quest progression condition may not gate on a journal discovery.',
              'no discovery flag read',
              flagId,
            );
          }
        });
      }
    }
  }

  // ---------------------------------------------------------------------
  // QST-EFFECT
  // ---------------------------------------------------------------------
  const questEffectAllowlist: Record<string, Set<string>> = {
    side: new Set(['setFlag', 'grantItem', 'grantMoney', 'discoverWaypoint', 'recordDiscovery']),
    'legendary-mythical': new Set([
      'setFlag',
      'grantItem',
      'discoverWaypoint',
      'recordDiscovery',
    ]),
    main: new Set(['setFlag', 'recordDiscovery']),
  };
  for (const site of effectSites) {
    const { effect, location, context } = site;
    const kind = effectKind(effect);
    if ('discoverQuest' in effect && context.kind !== 'interaction') {
      report(
        'QST-EFFECT',
        location,
        'discoverQuest belongs only on interactions/trigger records.',
        'interaction trigger',
        context.kind,
      );
    }
    if ('acquireUnique' in effect) {
      const quest = context.kind === 'quest' ? corpus.quests.get(context.questId) : undefined;
      const allowed =
        quest?.kind === 'legendary-mythical' &&
        context.kind === 'quest' &&
        context.segment === 'beat' &&
        context.beatIndex === quest.beats.length - 1;
      if (!allowed) {
        report(
          'QST-EFFECT',
          location,
          'acquireUnique is only allowed on the final beat of a Legendary/Mythical quest.',
          'Legendary/Mythical final beat',
          context.kind,
        );
      }
    }
    if ('setCompletionMark' in effect) {
      if (effect.setCompletionMark !== 'renewed-bargain') {
        report(
          'QST-EFFECT',
          location,
          'Only the Renewed Bargain completion mark is authored in quest content.',
          'renewed-bargain',
          effect.setCompletionMark,
        );
      } else {
        const quest = context.kind === 'quest' ? corpus.quests.get(context.questId) : undefined;
        const allowed =
          quest?.kind === 'main' &&
          context.kind === 'quest' &&
          context.segment === 'beat' &&
          context.beatIndex === quest.beats.length - 1;
        if (!allowed) {
          report(
            'QST-EFFECT',
            location,
            'setCompletionMark renewed-bargain is only allowed from the main quest\'s closing beat.',
            'main quest closing beat',
            context.kind,
          );
        }
      }
    }
    if (context.kind === 'quest' && context.segment === 'reward') {
      const quest = corpus.quests.get(context.questId);
      if (quest) {
        const allowlist = questEffectAllowlist[quest.kind];
        if (allowlist && !allowlist.has(kind)) {
          report(
            'QST-EFFECT',
            location,
            `Reward kind "${kind}" is not allowed for ${quest.kind} quests.`,
            [...allowlist],
            kind,
          );
        }
      }
    }
  }

  // ---------------------------------------------------------------------
  // QST-DIALOGUE
  // ---------------------------------------------------------------------
  const expectedSupportingKeys: Record<string, readonly string[]> = {
    'zone-local': ['base', 'request', 'mystery', 'world'],
    'site-resident': ['base', 'changed'],
    'arc-role': ['base', 'arc-early', 'arc-late', 'arc-done'],
  };
  for (const entry of corpus.castOrder) {
    if (entry.kind !== 'supporting') continue;
    if (entry.supportingRole === undefined) {
      report(
        'QST-DIALOGUE',
        `cast.json.cast[${castIndexById.get(entry.id)}].supportingRole`,
        `Supporting cast entry "${entry.id}" must declare its supportingRole.`,
        Object.keys(expectedSupportingKeys),
        undefined,
      );
      continue;
    }
    const scriptId = entry.scriptId;
    if (scriptId === undefined) continue;
    const script = corpus.dialogue.get(scriptId);
    if (!script) continue;
    const expected =
      references.supportingCastStateKeys?.get(entry.id) ??
      expectedSupportingKeys[entry.supportingRole];
    if (expected) {
      const actual = script.variants
        .map((variant) => variant.id)
        .filter((id): id is string => id !== undefined);
      const expectedSet = [...expected].sort();
      const actualSet = [...actual].sort();
      if (
        expectedSet.length !== script.variants.length ||
        JSON.stringify(expectedSet) !== JSON.stringify(actualSet)
      ) {
        report(
          'QST-DIALOGUE',
          `${dialogueFile(script.id)}.variants`,
          `Supporting cast script "${script.id}" must carry exactly the state keys ${expectedSet.join(', ')}.`,
          expectedSet,
          script.variants.map((variant) => variant.id ?? null),
        );
      }
    }
  }
  if (references.supportingCastCount !== undefined) {
    const actual = corpus.castOrder.filter((entry) => entry.kind === 'supporting').length;
    if (actual !== references.supportingCastCount) {
      report(
        'QST-DIALOGUE',
        'cast.json',
        `Expected ${references.supportingCastCount} supporting cast entries, found ${actual}.`,
        references.supportingCastCount,
        actual,
      );
    }
  }

  const lineCounts = new Map<string, number>();
  const stageCounts = new Map<string, number>();
  const speakers = new Map<string, Set<string>>();
  for (const script of corpus.dialogue.values()) {
    const base = dialogueFile(script.id);
    const unconditional: number[] = [];
    script.variants.forEach((variant, index) => {
      if (variant.condition === undefined) unconditional.push(index);
    });
    if (unconditional.length !== 1) {
      report(
        'QST-DIALOGUE',
        `${base}.variants`,
        'A dialogue script must have exactly one unconditional default variant.',
        1,
        unconditional.length,
      );
    } else if (unconditional[0] !== script.variants.length - 1) {
      report(
        'QST-DIALOGUE',
        `${base}.variants[${unconditional[0]}]`,
        'The unconditional default dialogue variant must be last.',
        script.variants.length - 1,
        unconditional[0],
      );
    }
    const variantIds = new Set<string>();
    script.variants.forEach((variant, variantIndex) => {
      const variantLocation = `${base}.variants[${variantIndex}]`;
      if (variant.id !== undefined) {
        if (variantIds.has(variant.id)) {
          report(
            'QST-DIALOGUE',
            `${variantLocation}.id`,
            `Duplicate dialogue variant id "${variant.id}" in script "${script.id}".`,
            'unique variant id',
            variant.id,
          );
        }
        variantIds.add(variant.id);
      }
      variant.statements.forEach((statement, statementIndex) => {
        const statementLocation = `${variantLocation}.statements[${statementIndex}]`;
        if (statement.kind === 'line') {
          const lines = statement.text.split('\n');
          if (
            lines.length < 1 ||
            lines.length > 3 ||
            lines.some((line) => line.trim().length === 0)
          ) {
            report(
              'QST-DIALOGUE',
              `${statementLocation}.text`,
              'A dialogue line box must contain 1–3 non-empty lines.',
              '1–3 lines',
              lines.length,
            );
          }
          if (
            statement.speakerId !== undefined &&
            !corpus.cast.has(statement.speakerId)
          ) {
            report(
              'QST-DIALOGUE',
              `${statementLocation}.speakerId`,
              `Unknown speaker "${statement.speakerId}".`,
              'cast id',
              statement.speakerId,
            );
          }
          for (const budget of variant.budgetFor ?? []) {
            const quest = corpus.quests.get(budget.questId);
            if (!quest) continue;
            const totalLines = (lineCounts.get(quest.id) ?? 0) + lines.length;
            lineCounts.set(quest.id, totalLines);
            if (quest.kind === 'side' && totalLines > 40) {
              report(
                'QST-DIALOGUE',
                `${statementLocation}.text`,
                `Side quest "${quest.id}" exceeds its 40-line dialogue budget.`,
                40,
                totalLines,
              );
            }
            if (statement.speakerId !== undefined) {
              const names = speakers.get(quest.id) ?? new Set<string>();
              names.add(statement.speakerId);
              speakers.set(quest.id, names);
              if (quest.kind === 'side' && names.size > 3) {
                report(
                  'QST-DIALOGUE',
                  `${statementLocation}.speakerId`,
                  `Side quest "${quest.id}" exceeds its 3-named-speaker budget.`,
                  3,
                  names.size,
                );
              }
            }
          }
        } else if (statement.kind === 'stage') {
          for (const action of statement.actions) {
            if ('enter' in action && !corpus.cast.has(action.enter)) {
              report(
                'QST-DIALOGUE',
                `${statementLocation}.actions`,
                `Unknown staging actor "${action.enter}".`,
                'cast id',
                action.enter,
              );
            }
            if ('leave' in action && !corpus.cast.has(action.leave)) {
              report(
                'QST-DIALOGUE',
                `${statementLocation}.actions`,
                `Unknown staging actor "${action.leave}".`,
                'cast id',
                action.leave,
              );
            }
            if ('move' in action && !corpus.cast.has(action.move.actor)) {
              report(
                'QST-DIALOGUE',
                `${statementLocation}.actions`,
                `Unknown staging actor "${action.move.actor}".`,
                'cast id',
                action.move.actor,
              );
            }
          }
          for (const budget of variant.budgetFor ?? []) {
            const quest = corpus.quests.get(budget.questId);
            if (!quest) continue;
            const totalStages = (stageCounts.get(quest.id) ?? 0) + 1;
            stageCounts.set(quest.id, totalStages);
            if (quest.kind === 'side' && totalStages > 1) {
              report(
                'QST-DIALOGUE',
                statementLocation,
                `Side quest "${quest.id}" exceeds its 1-stage dialogue budget.`,
                1,
                totalStages,
              );
            }
            if (quest.kind === 'main' && budget.beatId !== undefined) {
              const key = `${quest.id}/${budget.beatId}`;
              const beatStages = (stageCounts.get(key) ?? 0) + 1;
              stageCounts.set(key, beatStages);
              if (beatStages > 2) {
                report(
                  'QST-DIALOGUE',
                  statementLocation,
                  `Main quest chapter "${budget.beatId}" exceeds its 2-stage budget.`,
                  2,
                  beatStages,
                );
              }
            }
          }
        }
      });
    });
  }

  // ---------------------------------------------------------------------
  // QST-MANIFEST orphan content
  // ---------------------------------------------------------------------
  const referencedScripts = new Set<string>();
  for (const entry of corpus.castOrder) {
    if (entry.scriptId !== undefined) referencedScripts.add(entry.scriptId);
  }
  for (const interaction of corpus.interactions.values()) {
    if (interaction.scriptId !== undefined) referencedScripts.add(interaction.scriptId);
  }
  for (const script of corpus.dialogue.values()) {
    if (!referencedScripts.has(script.id)) {
      report(
        'QST-MANIFEST',
        dialogueFile(script.id),
        `Dialogue script "${script.id}" is not referenced by any cast entry or interaction.`,
        'referenced dialogue script',
        script.id,
      );
    }
  }
  for (const discovery of corpus.discoveries.values()) {
    if (!recordedDiscoveries.has(discovery.id)) {
      report(
        'QST-MANIFEST',
        discoveryFile(discovery.id),
        `Journal discovery "${discovery.id}" is never recorded by a recordDiscovery effect.`,
        'recordDiscovery producer',
        discovery.id,
      );
    }
  }
  for (const interaction of corpus.interactions.values()) {
    if (
      (interaction.effects ?? []).length === 0 &&
      interaction.scriptId === undefined &&
      interaction.handlerId === undefined
    ) {
      report(
        'QST-MANIFEST',
        interactionFile(interaction.id),
        `Interaction "${interaction.id}" has no effect, script, or handler and can never do anything.`,
        'effects, script, or handler',
        undefined,
      );
    }
  }

  // ---------------------------------------------------------------------
  // QST-GATE and QST-MAIN prerequisites: direct and transitive gating.
  // ---------------------------------------------------------------------
  const producersByFlag = new Map<
    string,
    { ownerQuestId?: string; gates: Condition[] }[]
  >();
  const addProducer = (
    flagId: string,
    producer: { ownerQuestId?: string; gates: Condition[] },
  ): void => {
    const producers = producersByFlag.get(flagId) ?? [];
    producers.push(producer);
    producersByFlag.set(flagId, producers);
  };
  for (const flag of corpus.flagOrder) {
    if (flag.initial) addProducer(flag.id, { gates: [] });
  }
  for (const site of effectSites) {
    const flagId =
      'setFlag' in site.effect
        ? site.effect.setFlag
        : 'choose' in site.effect
          ? site.effect.choose
          : undefined;
    if (flagId === undefined) continue;
    if (site.context.kind === 'quest') {
      addProducer(flagId, { ownerQuestId: site.context.questId, gates: [] });
    } else if (site.context.kind === 'interaction') {
      const interaction = corpus.interactions.get(site.context.interactionId);
      addProducer(flagId, {
        gates: interaction?.condition ? [interaction.condition] : [],
      });
    } else {
      const script = corpus.dialogue.get(site.context.scriptId);
      const variant = script?.variants[site.context.variantIndex];
      addProducer(flagId, {
        gates: variant?.condition ? [variant.condition] : [],
      });
    }
  }
  const addHandlerProducers = (
    handlerId: string,
    scopeQuestId: string | undefined,
    gates: Condition[],
  ): void => {
    const declaration = handlerById.get(handlerId);
    if (!declaration) return;
    for (const flagId of declaration.allowedFlagWrites) {
      addProducer(flagId, { ownerQuestId: scopeQuestId, gates });
    }
  };
  for (const interaction of corpus.interactions.values()) {
    if (interaction.handlerId === undefined) continue;
    const declaration = handlerById.get(interaction.handlerId);
    addHandlerProducers(
      interaction.handlerId,
      declaration?.scope === 'world' ? undefined : declaration?.scope,
      interaction.condition ? [interaction.condition] : [],
    );
  }
  for (const quest of corpus.quests.values()) {
    if (quest.handlerId !== undefined) {
      addHandlerProducers(quest.handlerId, quest.id, []);
    }
    quest.beats.forEach((beat) => {
      if (beat.handlerId !== undefined) {
        addHandlerProducers(beat.handlerId, quest.id, []);
      }
    });
  }

  const computeGatedFlags = (ownerQuestId: string): Map<string, boolean> => {
    const relevant = corpus.flagOrder
      .filter((flag) => flag.owner === 'world' || flag.owner === ownerQuestId)
      .map((flag) => flag.id);
    const gated = new Map<string, boolean>();
    for (const flagId of relevant) gated.set(flagId, false);
    const conditionGated = (condition: Condition): boolean =>
      collectConditionLeaves(condition, '').some((leaf) => {
        const inner = leaf.condition;
        if ('questStatus' in inner) return inner.questStatus !== ownerQuestId;
        if ('badgeAtLeast' in inner || 'badge' in inner || 'completionMark' in inner) {
          return true;
        }
        if ('uniqueSlot' in inner) {
          const quest = corpus.quests.get(ownerQuestId);
          return !(
            quest?.kind === 'legendary-mythical' &&
            quest.speciesId === inner.uniqueSlot.speciesId
          );
        }
        if ('flag' in inner) {
          const flag = corpus.flags.get(inner.flag);
          if (!flag) return false;
          if (flag.owner !== 'world' && flag.owner !== ownerQuestId) return true;
          return gated.get(inner.flag) === true;
        }
        if ('countAtLeast' in inner) {
          return (inner.countAtLeast.flags ?? []).some((flagId) => {
            const flag = corpus.flags.get(flagId);
            if (!flag) return false;
            if (flag.owner !== 'world' && flag.owner !== ownerQuestId) return true;
            return gated.get(flagId) === true;
          });
        }
        return false;
      });
    let changed = true;
    let iterations = 0;
    while (changed && iterations <= relevant.length + 1) {
      changed = false;
      iterations += 1;
      for (const flagId of relevant) {
        if (gated.get(flagId)) continue;
        const producers = producersByFlag.get(flagId) ?? [];
        if (producers.length === 0) continue;
        const allGated = producers.every((producer) => {
          if (producer.ownerQuestId !== undefined) {
            return producer.ownerQuestId !== ownerQuestId;
          }
          return producer.gates.some((gate) => conditionGated(gate));
        });
        if (allGated) {
          gated.set(flagId, true);
          changed = true;
        }
      }
    }
    return gated;
  };

  const computeDiscoveryGatedFlags = (ownerQuestId: string): Map<string, boolean> => {
    const relevant = corpus.flagOrder
      .filter((flag) => flag.owner === 'world' || flag.owner === ownerQuestId)
      .map((flag) => flag.id);
    const gated = new Map<string, boolean>();
    for (const flagId of relevant) gated.set(flagId, false);
    const conditionDependsOnDiscovery = (condition: Condition): boolean =>
      collectConditionLeaves(condition, '').some((leaf) => {
        const inner = leaf.condition;
        if ('flag' in inner) {
          if (inner.flag.startsWith('discovery.')) return true;
          const flag = corpus.flags.get(inner.flag);
          if (!flag) return false;
          if (flag.owner !== 'world' && flag.owner !== ownerQuestId) return false;
          return gated.get(inner.flag) === true;
        }
        if ('countAtLeast' in inner) {
          return (inner.countAtLeast.flags ?? []).some((flagId) => {
            if (flagId.startsWith('discovery.')) return true;
            const flag = corpus.flags.get(flagId);
            if (!flag) return false;
            if (flag.owner !== 'world' && flag.owner !== ownerQuestId) return false;
            return gated.get(flagId) === true;
          });
        }
        return false;
      });
    let changed = true;
    let iterations = 0;
    while (changed && iterations <= relevant.length + 1) {
      changed = false;
      iterations += 1;
      for (const flagId of relevant) {
        if (gated.get(flagId)) continue;
        const producers = producersByFlag.get(flagId) ?? [];
        if (producers.length === 0) continue;
        const allGated = producers.every((producer) => {
          if (producer.ownerQuestId !== undefined) {
            return producer.ownerQuestId !== ownerQuestId;
          }
          return producer.gates.some((gate) => conditionDependsOnDiscovery(gate));
        });
        if (allGated) {
          gated.set(flagId, true);
          changed = true;
        }
      }
    }
    return gated;
  };

  const gateViolations = (
    condition: Condition,
    location: string,
    ownerQuestId: string,
    gated: ReadonlyMap<string, boolean>,
  ): { location: string; message: string }[] => {
    const violations: { location: string; message: string }[] = [];
    for (const leaf of collectConditionLeaves(condition, location)) {
      const inner = leaf.condition;
      if ('questStatus' in inner && inner.questStatus !== ownerQuestId) {
        violations.push({
          location: leaf.location,
          message: `Quest progression reads state of another quest "${inner.questStatus}".`,
        });
      }
      if ('badgeAtLeast' in inner) {
        violations.push({
          location: leaf.location,
          message: 'Quest progression reads badge/league progress.',
        });
      }
      if ('badge' in inner) {
        violations.push({
          location: leaf.location,
          message: 'Quest progression reads badge/league progress.',
        });
      }
      if ('completionMark' in inner) {
        violations.push({
          location: leaf.location,
          message: 'Quest progression reads a completion mark.',
        });
      }
      if ('uniqueSlot' in inner) {
        const quest = corpus.quests.get(ownerQuestId);
        const own =
          quest?.kind === 'legendary-mythical' &&
          quest.speciesId === inner.uniqueSlot.speciesId;
        if (!own) {
          violations.push({
            location: leaf.location,
            message: 'Quest progression reads another Legendary/Mythical unique slot.',
          });
        }
      }
      if ('flag' in inner) {
        if (isLeagueStateFlag(inner.flag)) {
          violations.push({
            location: leaf.location,
            message: 'Quest progression reads League state.',
          });
        }
        const flag = corpus.flags.get(inner.flag);
        if (flag && flag.owner !== 'world' && flag.owner !== ownerQuestId) {
          violations.push({
            location: leaf.location,
            message: `Quest progression reads flag "${inner.flag}" owned by another quest.`,
          });
        } else if (
          flag &&
          flag.owner === 'world' &&
          gated.get(inner.flag) === true
        ) {
          violations.push({
            location: leaf.location,
            message: `Quest progression reads flag "${inner.flag}" whose producers are gated.`,
          });
        }
      }
      if ('countAtLeast' in inner) {
        (inner.countAtLeast.flags ?? []).forEach((flagId, index) => {
          const flag = corpus.flags.get(flagId);
          const location = `${leaf.location}.flags[${index}]`;
          if (isLeagueStateFlag(flagId)) {
            violations.push({
              location,
              message: 'Quest progression reads League state.',
            });
          }
          if (flag && flag.owner !== 'world' && flag.owner !== ownerQuestId) {
            violations.push({
              location,
              message: `Quest progression reads flag "${flagId}" owned by another quest.`,
            });
          } else if (flag && flag.owner === 'world' && gated.get(flagId) === true) {
            violations.push({
              location,
              message: `Quest progression reads flag "${flagId}" whose producers are gated.`,
            });
          }
        });
      }
    }
    return violations;
  };

  for (const quest of corpus.quests.values()) {
    const gated = computeGatedFlags(quest.id);
    const discoveryGated = computeDiscoveryGatedFlags(quest.id);
    for (const site of conditionSites) {
      if (!site.progression || site.ownerQuestId !== quest.id) continue;
      for (const violation of gateViolations(
        site.condition,
        site.location,
        quest.id,
        gated,
      )) {
        report('QST-GATE', violation.location, violation.message);
        if (quest.kind === 'main') {
          report('QST-MAIN', violation.location, violation.message);
        }
      }
      for (const leaf of collectConditionLeaves(site.condition, site.location)) {
        if ('flag' in leaf.condition && !leaf.condition.flag.startsWith('discovery.')) {
          if (discoveryGated.get(leaf.condition.flag) === true) {
            report(
              'QST-JOURNAL',
              leaf.location,
              `Quest progression reads flag "${leaf.condition.flag}" whose producers depend on a journal discovery.`,
            );
          }
        }
        if ('countAtLeast' in leaf.condition) {
          leaf.condition.countAtLeast.flags?.forEach((flagId, index) => {
            if (
              !flagId.startsWith('discovery.') &&
              discoveryGated.get(flagId) === true
            ) {
              report(
                'QST-JOURNAL',
                `${leaf.location}.flags[${index}]`,
                `Quest progression reads flag "${flagId}" whose producers depend on a journal discovery.`,
              );
            }
          });
        }
      }
    }
    const seenLeadTriggers = new Set<string>();
    for (const lead of quest.leads) {
      if (!('interactionId' in lead.source)) continue;
      if (seenLeadTriggers.has(lead.source.interactionId)) continue;
      seenLeadTriggers.add(lead.source.interactionId);
      const interaction = corpus.interactions.get(lead.source.interactionId);
      if (!interaction?.condition) continue;
      for (const violation of gateViolations(
        interaction.condition,
        `${interactionFile(interaction.id)}.condition`,
        quest.id,
        gated,
      )) {
        report('QST-GATE', violation.location, violation.message);
        if (quest.kind === 'main') {
          report('QST-MAIN', violation.location, violation.message);
        }
      }
    }
  }

  // ---------------------------------------------------------------------
  // QST-REACH: monotone closure from a fresh save for each quest.
  // ---------------------------------------------------------------------
  const initialFlags = new Set(
    corpus.flagOrder.filter((flag) => flag.initial).map((flag) => flag.id),
  );
  const sortedInteractions = [...corpus.interactions.values()].sort((left, right) =>
    left.id < right.id ? -1 : left.id > right.id ? 1 : 0,
  );
  const sortedScripts = [...corpus.dialogue.values()].sort((left, right) =>
    left.id < right.id ? -1 : left.id > right.id ? 1 : 0,
  );
  const sortedQuests = [...corpus.quests.values()].sort((left, right) =>
    left.id < right.id ? -1 : left.id > right.id ? 1 : 0,
  );

  for (const quest of sortedQuests) {
    const base = questFile(quest.id);
    let discovered = false;
    let complete = false;
    let activeBeatIndex = -1;
    const flags = new Set(initialFlags);
    const acquiredUnique = new Set<string>();
    const readyObjectives = new Set<string>();
    const completedBeats = new Set<string>();

    interface ReachContext {
      flags: Set<string>;
      ready: Set<string>;
      activeBeatId?: string;
    }

    const evaluate = (condition: Condition, context: ReachContext): boolean => {
      if ('all' in condition) {
        return condition.all.every((entry) => evaluate(entry, context));
      }
      if ('any' in condition) {
        return condition.any.some((entry) => evaluate(entry, context));
      }
      if ('not' in condition) return !evaluate(condition.not, context);
      if ('flag' in condition) return context.flags.has(condition.flag);
      if ('questStatus' in condition) {
        if (condition.questStatus !== quest.id) return false;
        if (!discovered) return false;
        if (condition.status === 'active') {
          if (complete) return false;
          if (condition.beatId !== undefined) {
            return context.activeBeatId === condition.beatId;
          }
          return true;
        }
        if (condition.status === 'complete') return complete;
        if (condition.beatId !== undefined) {
          return (
            context.activeBeatId === condition.beatId ||
            completedBeats.has(condition.beatId)
          );
        }
        return true;
      }
      if ('uniqueSlot' in condition) {
        const own =
          quest.kind === 'legendary-mythical' &&
          quest.speciesId === condition.uniqueSlot.speciesId;
        if (!own) return false;
        const acquired = acquiredUnique.has(condition.uniqueSlot.speciesId);
        return condition.uniqueSlot.state === 'acquired' ? acquired : !acquired;
      }
      if (
        'badgeAtLeast' in condition ||
        'badge' in condition ||
        'completionMark' in condition
      ) {
        return false;
      }
      if ('countAtLeast' in condition) {
        const count = condition.countAtLeast;
        let total = 0;
        for (const flagId of count.flags ?? []) {
          if (context.flags.has(flagId)) total += 1;
        }
        for (const objectiveId of count.objectives ?? []) {
          if (context.ready.has(objectiveId)) total += 1;
        }
        return total >= count.n;
      }
      return true;
    };

    const applyEffect = (effect: Effect, allowDiscover: boolean): void => {
      if ('setFlag' in effect || 'choose' in effect) {
        const flagId = 'setFlag' in effect ? effect.setFlag : effect.choose;
        flags.add(flagId);
      } else if ('recordDiscovery' in effect) {
        flags.add(`discovery.${effect.recordDiscovery}`);
      } else if ('acquireUnique' in effect) {
        acquiredUnique.add(effect.acquireUnique.speciesId);
      } else if ('discoverQuest' in effect && allowDiscover && effect.discoverQuest === quest.id) {
        if (!discovered) {
          discovered = true;
          activeBeatIndex = 0;
        }
      }
    };

    const currentBeatId = (): string | undefined =>
      discovered && !complete ? quest.beats[activeBeatIndex]?.id : undefined;

    const context = (): ReachContext => ({
      flags,
      ready: readyObjectives,
      activeBeatId: currentBeatId(),
    });

    for (let iteration = 0; iteration < 500; iteration += 1) {
      let changed = false;
      const snapshot = JSON.stringify({
        discovered,
        complete,
        activeBeatIndex,
        flags: [...flags].sort(),
        ready: [...readyObjectives].sort(),
        acquired: [...acquiredUnique].sort(),
      });

      for (const interaction of sortedInteractions) {
        if (interaction.condition && !evaluate(interaction.condition, context())) {
          continue;
        }
        for (const effect of interaction.effects ?? []) {
          applyEffect(effect, true);
        }
        if (interaction.handlerId === 'world.mini-boss') {
          // Reaching the binding interaction lets the player fight the
          // class battle; its derived win flag is the battle-domain source.
          for (const candidate of corpus.quests.values()) {
            if (
              candidate.kind === 'side' &&
              candidate.miniBoss !== undefined &&
              interaction.target.kind === 'npc' &&
              interaction.target.castId === candidate.miniBoss.castId
            ) {
              flags.add(miniBossWinFlag(candidate.miniBoss.castId));
            }
          }
        }
        if (interaction.handlerId === 'world.field-lead') {
          // Reaching the field-lead binding lets the player fight the main
          // quest's story battle; its derived win flag is the battle-domain
          // source. The League family validates the record-to-flag binding.
          for (const flag of corpus.flagOrder) {
            if (isFieldLeadWinFlag(flag.id)) flags.add(flag.id);
          }
        }
        if (interaction.handlerId !== undefined) {
          const declaration = handlerById.get(interaction.handlerId);
          for (const flagId of declaration?.allowedFlagWrites ?? []) {
            flags.add(flagId);
          }
        }
      }
      for (const script of sortedScripts) {
        for (const variant of script.variants) {
          if (variant.condition && !evaluate(variant.condition, context())) continue;
          for (const statement of variant.statements) {
            if (statement.kind !== 'prompt') continue;
            for (const option of statement.options) {
              for (const effect of option.effects) applyEffect(effect, false);
            }
          }
        }
      }

      let progressed = true;
      while (progressed && discovered && !complete) {
        progressed = false;
        const beat = quest.beats[activeBeatIndex];
        if (!beat) {
          complete = true;
          changed = true;
          break;
        }
        if (
          quest.kind === 'legendary-mythical' &&
          activeBeatIndex === quest.beats.length - 1
        ) {
          const acquire = (beat.effects ?? []).find(
            (effect) => 'acquireUnique' in effect,
          );
          if (
            acquire &&
            'acquireUnique' in acquire &&
            acquire.acquireUnique.speciesId === quest.speciesId
          ) {
            acquiredUnique.add(acquire.acquireUnique.speciesId);
          }
        }
        const localReady = new Set<string>();
        let innerChanged = true;
        while (innerChanged) {
          innerChanged = false;
          const objectiveContext: ReachContext = {
            flags,
            ready: new Set([...readyObjectives, ...localReady]),
            activeBeatId: beat.id,
          };
          for (const objective of beat.objectives) {
            if (localReady.has(objective.id)) continue;
            if (evaluate(objective.doneWhen, objectiveContext)) {
              localReady.add(objective.id);
              innerChanged = true;
            }
          }
        }
        for (const objectiveId of localReady) {
          if (!readyObjectives.has(objectiveId)) {
            readyObjectives.add(objectiveId);
            changed = true;
          }
        }
        const completeContext: ReachContext = {
          flags,
          ready: new Set([...readyObjectives, ...localReady]),
          activeBeatId: beat.id,
        };
        const allReady = beat.objectives.every((objective) =>
          localReady.has(objective.id),
        );
        const completeWhenHolds = beat.completeWhen
          ? evaluate(beat.completeWhen, completeContext)
          : true;
        if (allReady && completeWhenHolds) {
          for (const effect of beat.effects ?? []) {
            applyEffect(effect, false);
          }
          if (beat.handlerId !== undefined) {
            const declaration = handlerById.get(beat.handlerId);
            for (const flagId of declaration?.allowedFlagWrites ?? []) {
              flags.add(flagId);
            }
          }
          completedBeats.add(beat.id);
          activeBeatIndex += 1;
          if (activeBeatIndex >= quest.beats.length) {
            complete = true;
          }
          changed = true;
          progressed = true;
        }
      }

      if (
        snapshot ===
        JSON.stringify({
          discovered,
          complete,
          activeBeatIndex,
          flags: [...flags].sort(),
          ready: [...readyObjectives].sort(),
          acquired: [...acquiredUnique].sort(),
        })
      ) {
        // Even when the state did not change, the loop must end.
        if (!changed) break;
      }
    }

    if (!discovered) {
      report(
        'QST-REACH',
        `${base}.leads`,
        `Quest "${quest.id}" is not discoverable from a fresh save.`,
        'a reachable lead',
        undefined,
      );
    } else if (!complete) {
      const stuckIndex = Math.max(0, Math.min(activeBeatIndex, quest.beats.length - 1));
      report(
        'QST-REACH',
        `${base}.beats[${stuckIndex}]`,
        `Quest "${quest.id}" cannot complete beat "${quest.beats[stuckIndex]?.id}"; an objective or beat dependency is unreachable.`,
        'reachable objective facts',
        undefined,
      );
    }
  }
}

/**
 * Manifest placement invariant for the lazy quest family. The planner calls
 * this after building the manifest; it is exported so tests can exercise the
 * code surface directly.
 */
export function validateQuestManifestPlacement(
  manifest: {
    bootChunks: readonly string[];
    chunks: readonly { id: string }[];
    families: readonly { id: string; records: Record<string, string> }[];
  },
  issues: ValidationIssue[],
): void {
  const questFamilies = new Set<string>(Object.values(QUEST_FAMILY_IDS));
  const bootChunks = new Set(manifest.bootChunks);
  const chunkIds = new Set(manifest.chunks.map((chunk) => chunk.id));
  const referencedChunks = new Set<string>(manifest.bootChunks);
  for (const family of manifest.families) {
    const isQuestFamily = questFamilies.has(family.id);
    for (const [recordId, chunkId] of Object.entries(family.records)) {
      referencedChunks.add(chunkId);
      if (!chunkIds.has(chunkId)) {
        issues.push(
          validationIssue(
            'QST-MANIFEST',
            `manifest.families.${family.id}.records.${recordId}`,
            `Quest-family record "${recordId}" points at unknown chunk "${chunkId}".`,
            'existing chunk id',
            chunkId,
          ),
        );
      } else if (isQuestFamily && bootChunks.has(chunkId)) {
        issues.push(
          validationIssue(
            'QST-MANIFEST',
            `manifest.families.${family.id}.records.${recordId}`,
            `Quest content record "${recordId}" is placed in boot chunk "${chunkId}".`,
            'lazy chunk',
            chunkId,
          ),
        );
      }
    }
  }
  for (const chunk of manifest.chunks) {
    if (!referencedChunks.has(chunk.id)) {
      issues.push(
        validationIssue(
          'QST-MANIFEST',
          `manifest.chunks.${chunk.id}`,
          `Chunk "${chunk.id}" is not referenced by boot or any family record.`,
          'a referenced chunk',
          chunk.id,
        ),
      );
    }
  }
}

export { PRODUCTION_QUEST_HANDLER_REGISTRY };
