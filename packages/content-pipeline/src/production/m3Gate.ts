import {
  FORM_FAMILY_ID,
  FIELD_TASKS_FAMILY_ID,
  GLASSHOUSE_EXHIBIT_FAMILY_ID,
  GYMS_FAMILY_ID,
  isLeagueOpponentCategory,
  MAPS_FAMILY_ID,
  QUEST_FAMILY_IDS,
  SEAM_LAYERS,
  SPECIES_FAMILY_ID,
  STARTERS_FAMILY_ID,
  UNIQUE_SPECIES_FAMILY_ID,
  WILD_ENTRY_FAMILY_ID,
  WORLD_INDEX_FAMILY_ID,
  ZONE_APPEARANCE_FAMILY_ID,
  ZONE_FAMILY_ID,
  buildValidationReport,
  validationIssue,
  type FormRecord,
  type SpeciesRecord,
  type ValidationIssue,
  type ValidationReport,
} from '@pokeworld/core';
import {
  formArtSlotIds,
  formAudioSlotIds,
  type AssetCoverageReport,
  type AssetCoverageState,
} from './assets';
import type { FamilyRecords } from './familyRecords';
import type { M3GateConfigFile } from './schemas';

export const M3_CORPUS_SCHEMA_VERSION = 1 as const;

export interface M3CorpusCounts {
  families: Record<string, number>;
  zones: number;
  wildEntries: number;
  zoneAppearances: number;
  glasshouseExhibits: number;
  fieldTasks: number;
  gyms: number;
  trainerClasses: number;
  trainerRosters: number;
  trainerPlacements: number;
  rivalBattles: number;
  leagueOpponents: number;
  maps: { subAreas: number; confrontationRooms: number };
  lairs: number;
  seamLayers: number;
  waypoints: number;
  quests: {
    legendaryMythical: number;
    side: number;
    main: number;
    mainBeats: number;
    miniBosses: number;
  };
  cast: { supporting: number; supportingStates: number; battle: number };
  trainers: { rosterRows: number };
  assets: {
    forms: number;
    starters: number;
    artSlots: number;
    audioSlots: number;
  };
}

export interface M3CorpusCategory {
  expected: number;
  max?: number;
  actual: number;
  ok: boolean;
}

export interface M3CorpusGap {
  category: string;
  location: string;
  message: string;
  expected: unknown;
  actual: unknown;
}

export interface M3CorpusReport extends ValidationReport {
  schemaVersion: typeof M3_CORPUS_SCHEMA_VERSION;
  scope: 'm3-corpus';
  counts: M3CorpusCounts;
  categories: Record<string, M3CorpusCategory>;
  gaps: M3CorpusGap[];
}

export interface M3CorpusInput {
  families: ReadonlyMap<string, FamilyRecords>;
  assetCoverage: AssetCoverageReport | null;
  /** Live full-corpus fixed required slots (manifest requiredSlots + derived UI slots). */
  fixedRequiredArtSlots: readonly string[];
  fixedRequiredAudioSlots: readonly string[];
  expectations: M3GateConfigFile;
}

export function emptyM3CorpusReport(
  issues: readonly ValidationIssue[],
): M3CorpusReport {
  const base = buildValidationReport(issues);
  return {
    schemaVersion: M3_CORPUS_SCHEMA_VERSION,
    scope: 'm3-corpus',
    ok: base.ok,
    issues: base.issues,
    counts: {
      families: {},
      zones: 0,
      wildEntries: 0,
      zoneAppearances: 0,
      glasshouseExhibits: 0,
      fieldTasks: 0,
      gyms: 0,
      trainerClasses: 0,
      trainerRosters: 0,
      trainerPlacements: 0,
      rivalBattles: 0,
      leagueOpponents: 0,
      maps: { subAreas: 0, confrontationRooms: 0 },
      lairs: 0,
      seamLayers: 0,
      waypoints: 0,
      quests: {
        legendaryMythical: 0,
        side: 0,
        main: 0,
        mainBeats: 0,
        miniBosses: 0,
      },
      cast: { supporting: 0, supportingStates: 0, battle: 0 },
      trainers: { rosterRows: 0 },
      assets: { forms: 0, starters: 0, artSlots: 0, audioSlots: 0 },
    },
    categories: {},
    gaps: [],
  };
}

const FAMILY_CATEGORIES: Readonly<
  Record<string, { id: string; label: string }>
> = {
  zones: { id: 'zones', label: 'zones' },
  'wild-entries': { id: 'wildEntries', label: 'wild entries' },
  'zone-appearances': { id: 'zoneAppearances', label: 'zone appearances' },
  'glasshouse-exhibits': {
    id: 'glasshouseExhibits',
    label: 'Glasshouse exhibits',
  },
  'field-tasks': { id: 'fieldTasks', label: 'field tasks' },
  gyms: { id: 'gyms', label: 'gyms' },
  'trainer-classes': {
    id: 'trainers.classes',
    label: 'ordinary trainer classes',
  },
  'trainer-rosters': {
    id: 'trainers.rosters',
    label: 'ordinary trainer rosters',
  },
  'rival-battles': { id: 'rivals.battles', label: 'rival battles' },
  league: { id: 'league.opponents', label: 'League opponents' },
};

function familyRecords(
  families: ReadonlyMap<string, FamilyRecords>,
  familyId: string,
): Record<string, Record<string, unknown>> {
  return families.get(familyId)?.records ?? {};
}

function familyRecordCount(
  families: ReadonlyMap<string, FamilyRecords>,
  familyId: string,
): number {
  return Object.keys(familyRecords(families, familyId)).length;
}

/**
 * League opponents are the Elite Four and Champion only. A future field-lead
 * record shares the family but is never counted as a League opponent.
 */
function leagueOpponentCount(
  families: ReadonlyMap<string, FamilyRecords>,
): number {
  return Object.values(familyRecords(families, 'league')).filter((record) =>
    isLeagueOpponentCategory(String(record['category'] ?? '')),
  ).length;
}

function countRosterRows(families: ReadonlyMap<string, FamilyRecords>): number {
  let total = 0;
  for (const record of Object.values(
    familyRecords(families, 'trainer-rosters'),
  )) {
    const rows = record.rows;
    if (Array.isArray(rows)) total += rows.length;
  }
  return total;
}

function supportStates(
  families: ReadonlyMap<string, FamilyRecords>,
): number {
  const cast = familyRecords(families, QUEST_FAMILY_IDS.cast);
  const dialogue = familyRecords(families, QUEST_FAMILY_IDS.dialogue);
  let states = 0;
  for (const entry of Object.values(cast)) {
    if (entry.kind !== 'supporting') continue;
    const scriptId = entry.scriptId;
    if (typeof scriptId !== 'string') continue;
    const script = dialogue[scriptId];
    const variants = script?.variants;
    if (Array.isArray(variants)) states += variants.length;
  }
  return states;
}

function assetSlotState(
  coverage: AssetCoverageReport | null,
  category: 'art' | 'audio',
  slotId: string,
): AssetCoverageState {
  if (coverage === null) return 'missing';
  const slots = category === 'art' ? coverage.artSlots : coverage.audioSlots;
  return slots[slotId]?.[1] ?? 'missing';
}

function isFinalOrDocumentedFallback(
  coverage: AssetCoverageReport | null,
  category: 'art' | 'audio',
  slotId: string,
  documentedFallbacks: ReadonlySet<string>,
): boolean {
  const state = assetSlotState(coverage, category, slotId);
  if (state === 'present') return true;
  return state === 'placeholder' && documentedFallbacks.has(slotId);
}

interface CategoryInput {
  id: string;
  expected: number;
  max?: number;
  atLeast?: boolean;
  actual: number;
  label: string;
}

function recordCategory(
  categories: Record<string, M3CorpusCategory>,
  gaps: M3CorpusGap[],
  input: CategoryInput,
): void {
  const ok = input.atLeast
    ? input.actual >= input.expected
    : input.max === undefined
      ? input.actual === input.expected
      : input.actual >= input.expected && input.actual <= input.max;
  categories[input.id] = {
    expected: input.expected,
    ...(input.max === undefined ? {} : { max: input.max }),
    actual: input.actual,
    ok,
  };
  if (ok) return;
  const expectedValue =
    input.max === undefined
      ? input.expected
      : { min: input.expected, max: input.max };
  const expectationText =
    input.max === undefined
      ? input.atLeast
        ? `at least ${input.expected}`
        : `${input.expected}`
      : `${input.expected}–${input.max}`;
  gaps.push({
    category: input.id,
    location: `m3.${input.id}`,
    message: `Expected ${expectationText} ${input.label}, found ${input.actual}.`,
    expected: expectedValue,
    actual: input.actual,
  });
}

export function deriveM3CorpusReport(input: M3CorpusInput): M3CorpusReport {
  const { families, assetCoverage, expectations } = input;
  const categories: Record<string, M3CorpusCategory> = {};
  const gaps: M3CorpusGap[] = [];

  const familyCountsActual: Record<string, number> = {};
  for (const [familyId, expected] of Object.entries(
    expectations.familyCounts,
  )) {
    const rawCount = familyRecordCount(families, familyId);
    const actual =
      familyId === 'league' ? leagueOpponentCount(families) : rawCount;
    familyCountsActual[familyId] = rawCount;
    const category = FAMILY_CATEGORIES[familyId];
    const categoryId = category?.id ?? `family.${familyId}`;
    const label = category?.label ?? `records in family "${familyId}"`;
    recordCategory(categories, gaps, {
      id: categoryId,
      expected,
      actual,
      label,
    });
  }

  const maps = Object.values(familyRecords(families, MAPS_FAMILY_ID)).map(
    (record) => record as {
      id?: unknown;
      zoneId?: unknown;
      subAreaId?: unknown;
      environment?: unknown;
      spawns?: readonly { role?: unknown }[];
    },
  );
  const subAreas = new Set(
    maps
      .filter((map) => map.environment !== 'interior')
      .map((map) => `${String(map.zoneId)}/${String(map.subAreaId)}`),
  ).size;
  const confrontationRooms = new Set(
    maps
      .filter(
        (map) =>
          Array.isArray(map.spawns) &&
          map.spawns.some((spawn) => spawn.role === 'unique'),
      )
      .map((map) => String(map.id)),
  ).size;
  const seamLayers = new Set(
    maps
      .filter(
        (map) =>
          map.zoneId === expectations.world.seamZoneId &&
          typeof map.subAreaId === 'string' &&
          (SEAM_LAYERS as readonly string[]).includes(map.subAreaId),
      )
      .map((map) => `${String(map.zoneId)}/${String(map.subAreaId)}`),
  ).size;

  const worldIndex = Object.values(
    familyRecords(families, WORLD_INDEX_FAMILY_ID),
  ) as readonly {
    sites?: readonly { id?: unknown; category?: unknown }[];
  }[];
  const siteCount = (category: string): number => {
    const ids = new Set<string>();
    for (const map of worldIndex) {
      for (const site of map.sites ?? []) {
        if (typeof site.id === 'string' && site.category === category) {
          ids.add(site.id);
        }
      }
    }
    return ids.size;
  };
  const lairs = siteCount('lair');
  const waypoints = siteCount('waypoint');

  const quests = Object.values(
    familyRecords(families, QUEST_FAMILY_IDS.quests),
  ) as readonly {
    kind?: unknown;
    zoneId?: unknown;
    shape?: unknown;
    miniBoss?: unknown;
    beats?: readonly unknown[];
  }[];
  const legendaryMythical = quests.filter(
    (quest) => quest.kind === 'legendary-mythical',
  ).length;
  const sideQuests = quests.filter((quest) => quest.kind === 'side');
  const mainQuests = quests.filter((quest) => quest.kind === 'main');
  const mainQuestBeats = Array.isArray(mainQuests[0]?.beats)
    ? mainQuests[0]!.beats!.length
    : 0;
  const miniBosses = sideQuests.filter((quest) => quest.miniBoss !== undefined).length;

  const zones = familyRecords(families, ZONE_FAMILY_ID);
  const sideQuestZones = Object.keys(zones)
    .filter((zoneId) => zoneId !== expectations.world.seamZoneId)
    .sort();
  const firstHourZones = Object.entries(zones)
    .filter(
      ([, zone]) => (zone as { firstHourBelt?: unknown }).firstHourBelt === true,
    )
    .map(([zoneId]) => zoneId)
    .sort();

  const castRecords = Object.values(
    familyRecords(families, QUEST_FAMILY_IDS.cast),
  ) as readonly { kind?: unknown }[];
  const supportingCast = castRecords.filter(
    (entry) => entry.kind === 'supporting',
  ).length;
  const battleCast = castRecords.filter((entry) => entry.kind === 'battle').length;
  const supportingStates = supportStates(families);

  const formRecords = familyRecords(families, FORM_FAMILY_ID) as Record<
    string,
    FormRecord
  >;
  const documentedFallbacks = new Set(
    expectations.assets.documentedFallbackIds,
  );
  const requiredArtSlots = new Set(input.fixedRequiredArtSlots);
  const requiredAudioSlots = new Set(input.fixedRequiredAudioSlots);
  for (const form of Object.values(formRecords)) {
    for (const slot of formArtSlotIds(form)) requiredArtSlots.add(slot);
    for (const slot of formAudioSlotIds(form.key)) requiredAudioSlots.add(slot);
  }
  const completeFormKeys = new Set<string>();
  for (const form of Object.values(formRecords)) {
    const complete = [
      ...formArtSlotIds(form).map(
        (slot) =>
          ['art', slot] as const,
      ),
      ...formAudioSlotIds(form.key).map(
        (slot) =>
          ['audio', slot] as const,
      ),
    ].every(([category, slot]) =>
      isFinalOrDocumentedFallback(
        assetCoverage,
        category,
        slot,
        documentedFallbacks,
      ),
    );
    if (complete) completeFormKeys.add(form.key);
  }
  const speciesRecords = familyRecords(families, SPECIES_FAMILY_ID) as Record<
    string,
    SpeciesRecord
  >;
  const starterRecords = familyRecords(families, STARTERS_FAMILY_ID);
  let completeStarters = 0;
  for (const speciesId of Object.keys(starterRecords)) {
    const species = speciesRecords[speciesId];
    if (
      species !== undefined &&
      completeFormKeys.has(species.defaultFormKey)
    ) {
      completeStarters += 1;
    }
  }
  const artSlotsFinal = [...requiredArtSlots].filter((slot) =>
    isFinalOrDocumentedFallback(
      assetCoverage,
      'art',
      slot,
      documentedFallbacks,
    ),
  ).length;
  const audioSlotsFinal = [...requiredAudioSlots].filter((slot) =>
    isFinalOrDocumentedFallback(
      assetCoverage,
      'audio',
      slot,
      documentedFallbacks,
    ),
  ).length;

  recordCategory(categories, gaps, {
    id: 'maps.subAreas',
    expected: expectations.world.subAreas,
    actual: subAreas,
    label: 'overworld sub-area maps',
  });
  recordCategory(categories, gaps, {
    id: 'maps.confrontationRooms',
    expected: familyRecordCount(families, UNIQUE_SPECIES_FAMILY_ID),
    actual: confrontationRooms,
    label: 'Legendary/Mythical confrontation rooms',
  });
  recordCategory(categories, gaps, {
    id: 'lairs',
    expected: expectations.world.lairs,
    actual: lairs,
    label: 'overworld lairs',
  });
  recordCategory(categories, gaps, {
    id: 'seamLayers',
    expected: expectations.world.seamLayers,
    actual: seamLayers,
    label: 'Seam layer maps',
  });
  recordCategory(categories, gaps, {
    id: 'waypoints',
    expected: expectations.world.waypoints,
    actual: waypoints,
    label: 'waypoint sites',
  });

  recordCategory(categories, gaps, {
    id: 'quests.legendaryMythical',
    expected: expectations.quests.legendaryMythical,
    actual: legendaryMythical,
    label: 'Legendary/Mythical quests',
  });
  recordCategory(categories, gaps, {
    id: 'quests.side',
    expected: expectations.quests.side,
    max: expectations.quests.maxSide,
    actual: sideQuests.length,
    label: 'side quests',
  });
  recordCategory(categories, gaps, {
    id: 'quests.main',
    expected: expectations.quests.main,
    actual: mainQuests.length,
    label: 'main quests',
  });
  recordCategory(categories, gaps, {
    id: 'quests.mainBeats',
    expected: expectations.quests.mainBeats,
    actual: mainQuestBeats,
    label: 'main-quest beats',
  });
  recordCategory(categories, gaps, {
    id: 'quests.miniBosses',
    expected: expectations.quests.miniBosses,
    actual: miniBosses,
    label: 'Site-trial mini-bosses',
  });
  for (const zoneId of sideQuestZones) {
    const standard = sideQuests.filter(
      (quest) => quest.zoneId === zoneId && quest.shape !== 'site-trial',
    ).length;
    recordCategory(categories, gaps, {
      id: `quests.side.zone.${zoneId}.standard`,
      expected: expectations.quests.standardPerZone,
      actual: standard,
      label: `standard side quests in zone "${zoneId}"`,
    });
  }
  for (const zoneId of firstHourZones) {
    const trials = sideQuests.filter(
      (quest) => quest.zoneId === zoneId && quest.shape === 'site-trial',
    ).length;
    recordCategory(categories, gaps, {
      id: `quests.side.zone.${zoneId}.siteTrial`,
      expected: 1,
      atLeast: true,
      actual: trials,
      label: `Site-trial side quests in first-hour zone "${zoneId}"`,
    });
  }

  recordCategory(categories, gaps, {
    id: 'cast.supporting',
    expected: expectations.cast.supporting,
    actual: supportingCast,
    label: 'supporting cast entries',
  });
  recordCategory(categories, gaps, {
    id: 'cast.supportingStates',
    expected: expectations.cast.supportingStates,
    actual: supportingStates,
    label: 'supporting cast dialogue states',
  });
  recordCategory(categories, gaps, {
    id: 'cast.battle',
    expected: expectations.cast.battle,
    actual: battleCast,
    label: 'named battle cast entries',
  });
  recordCategory(categories, gaps, {
    id: 'trainers.rosterRows',
    expected: expectations.trainers.rosterRows,
    actual: countRosterRows(families),
    label: 'ordinary trainer roster rows',
  });

  recordCategory(categories, gaps, {
    id: 'assets.forms',
    expected: Object.keys(formRecords).length,
    actual: completeFormKeys.size,
    label: 'final-covered forms',
  });
  recordCategory(categories, gaps, {
    id: 'assets.starters',
    expected: Object.keys(starterRecords).length,
    actual: completeStarters,
    label: 'final-covered starters',
  });
  recordCategory(categories, gaps, {
    id: 'assets.artSlots',
    expected: requiredArtSlots.size,
    actual: artSlotsFinal,
    label: 'final art slots',
  });
  recordCategory(categories, gaps, {
    id: 'assets.audioSlots',
    expected: requiredAudioSlots.size,
    actual: audioSlotsFinal,
    label: 'final audio slots',
  });
  const fallbackProblems = assetCoverage?.gaps.fallbackProblems.length ?? 0;
  recordCategory(categories, gaps, {
    id: 'assets.fallbacks',
    expected: 0,
    actual: fallbackProblems,
    label: 'fallback-chain problems',
  });

  const issues: ValidationIssue[] = gaps.map((gap) =>
    validationIssue('M3-GAP', gap.location, gap.message, gap.expected, gap.actual),
  );
  const base = buildValidationReport(issues);
  const counts: M3CorpusCounts = {
    families: familyCountsActual,
    zones: familyRecordCount(families, ZONE_FAMILY_ID),
    wildEntries: familyRecordCount(families, WILD_ENTRY_FAMILY_ID),
    zoneAppearances: familyRecordCount(families, ZONE_APPEARANCE_FAMILY_ID),
    glasshouseExhibits: familyRecordCount(
      families,
      GLASSHOUSE_EXHIBIT_FAMILY_ID,
    ),
    fieldTasks: familyRecordCount(families, FIELD_TASKS_FAMILY_ID),
    gyms: familyRecordCount(families, GYMS_FAMILY_ID),
    trainerClasses: familyRecordCount(families, 'trainer-classes'),
    trainerRosters: familyRecordCount(families, 'trainer-rosters'),
    trainerPlacements: familyRecordCount(families, 'trainer-placements'),
    rivalBattles: familyRecordCount(families, 'rival-battles'),
    leagueOpponents: leagueOpponentCount(families),
    maps: { subAreas, confrontationRooms },
    lairs,
    seamLayers,
    waypoints,
    quests: {
      legendaryMythical,
      side: sideQuests.length,
      main: mainQuests.length,
      mainBeats: mainQuestBeats,
      miniBosses,
    },
    cast: {
      supporting: supportingCast,
      supportingStates,
      battle: battleCast,
    },
    trainers: { rosterRows: countRosterRows(families) },
    assets: {
      forms: completeFormKeys.size,
      starters: completeStarters,
      artSlots: artSlotsFinal,
      audioSlots: audioSlotsFinal,
    },
  };
  return {
    schemaVersion: M3_CORPUS_SCHEMA_VERSION,
    scope: 'm3-corpus',
    ok: base.ok,
    issues: base.issues,
    counts,
    categories,
    gaps,
  };
}
