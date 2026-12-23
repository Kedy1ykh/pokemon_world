import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import {
  GLASSHOUSE_EXHIBIT_FAMILY_ID,
  HABITAT_FAMILY_ID,
  RARITY_TIERS,
  SPECIES_FAMILY_ID,
  TIME_PHASES,
  WILD_ENTRY_FAMILY_ID,
  ZONE_APPEARANCE_FAMILY_ID,
  ZONE_FAMILY_ID,
  validationIssue,
  type FormDesignRule,
  type GlasshouseExhibitRecord,
  type HabitatRecord,
  type SpeciesRecord,
  type ValidationIssue,
  type WildEntryRecord,
  type ZoneAppearanceRecord,
  type ZoneRecord,
  type ZoneWeatherCycle,
} from '@pokeworld/core';
import { compareRecordIds, loadJsonFile } from './json';
import {
  DESIGN_SCHEMA_VERSION,
  glasshouseDesignFileSchema,
  habitatsDesignFileSchema,
  wildEntriesDesignFileSchema,
  zoneAppearanceCrosswalkFileSchema,
  zoneDesignFileSchema,
  type FormsDesignFile,
  type GlasshouseDesignFile,
  type HabitatsDesignFile,
  type WildEntriesDesignFile,
  type ZoneAppearanceCrosswalkFile,
  type ZoneDesignFile,
} from './schemas';
import type { FamilyRecords } from './familyRecords';
import { FORM_FAMILY_ID } from '@pokeworld/core';

const EXPECTED_ZONE_COUNT = 15;
const EXPECTED_WILD_ENTRY_COUNT = 487;
const EXPECTED_ZONE_APPEARANCE_COUNT = 833;
const EXPECTED_PRIMARY_APPEARANCE_COUNT = 487;
const EXPECTED_SECONDARY_APPEARANCE_COUNT = 346;
const EXPECTED_GLASSHOUSE_COUNT = 8;
const EXPECTED_CROSSWALK_COUNT = 833;
const EXPECTED_WILD_ENTRY_KIND_COUNTS = {
  species: 453,
  'regional-form': 26,
  'persistent-form': 8,
} as const;
const EXPECTED_RARITY_WEIGHTS = {
  common: 50,
  uncommon: 30,
  rare: 15,
  very_rare: 5,
} as const;
const EXPECTED_RARITY_SHARES = {
  common: [0.45, 0.55],
  uncommon: [0.24, 0.36],
  rare: [0.1, 0.2],
  very_rare: [0.02, 0.1],
} as const;
const EXPECTED_NATURAL_HABITATS = [
  'cave_cavern_crystal_magnetic',
  'cave_water_underground_lake',
  'cemetery_haunted_site',
  'coast_beach',
  'coral_reef_seafloor',
  'desert_dunes_oasis',
  'dream_psychic_otherworld',
  'flower_meadow_orchard_farmland',
  'forest',
  'grassland_prairie_savanna',
  'industrial_power_factory_sewer_rail',
  'jungle_rainforest_bamboo',
  'lake_pond',
  'marsh_swamp',
  'mountain_highlands_canyon_badlands',
  'ocean_open_sea',
  'river_waterfall',
  'ruins_ancient_sites',
  'sacred_grove_ancient_tree',
  'sky_peak_cloud_space',
  'snowfield_glacier_frozen_lake',
  'town_city_port_market',
  'underground_deep',
  'volcano_ash_hot_springs',
  'wasteland_mine_quarry',
] as const;
const EXPECTED_SPECIAL_HABITATS = [
  'time_space_anomalies',
  'ultra_space_wormhole_alien_world',
] as const;
const SEAM_ULTRABEAST_HABITAT = 'ultra_space_wormhole_alien_world';
const SEAM_PARADOX_HABITAT = 'time_space_anomalies';
const RESERVED_HABITAT = 'distortion_reverse_world';
const PSEUDO_LEGENDARY_SPECIES = new Set([
  'dratini',
  'larvitar',
  'bagon',
  'beldum',
  'gible',
  'deino',
  'goomy',
  'jangmo-o',
  'dreepy',
  'frigibax',
]);
const BLOODMOON_ENTRY_ID = 'pf-0901-bloodmoon';
const BLOODMOON_SPECIES_ID = 'ursaluna';
const BLOODMOON_FORM_KEY = 'ursaluna-bloodmoon';
const BLOODMOON_LEVEL = 40;
const ROCKRUFF_ENTRY_ID = 'sp-0744';
const ROCKRUFF_SPECIES_ID = 'rockruff';
const ROCKRUFF_ABILITY_ID = 'own-tempo';

interface ExpectedZoneFacts {
  name: string;
  band: { min: number; max: number };
  weather: ZoneWeatherCycle;
  habitats: readonly string[];
  signature: readonly string[];
  firstHourBelt: boolean;
}

const EXPECTED_ZONE_FACTS: Readonly<Record<string, ExpectedZoneFacts>> = {
  hearthplain: {
    name: 'Hearthplain',
    band: { min: 5, max: 10 },
    weather: { dawn: 'clear', day: 'clear', dusk: 'rain', night: 'mist' },
    habitats: [
      'cave_cavern_crystal_magnetic',
      'flower_meadow_orchard_farmland',
      'forest',
      'grassland_prairie_savanna',
      'industrial_power_factory_sewer_rail',
      'lake_pond',
      'river_waterfall',
      'ruins_ancient_sites',
      'sacred_grove_ancient_tree',
      'town_city_port_market',
      'wasteland_mine_quarry',
    ],
    signature: [
      'flower_meadow_orchard_farmland',
      'forest',
      'grassland_prairie_savanna',
      'river_waterfall',
      'town_city_port_market',
    ],
    firstHourBelt: true,
  },
  glimmerwood: {
    name: 'Glimmerwood',
    band: { min: 8, max: 14 },
    weather: { dawn: 'fog', day: 'mist', dusk: 'fog', night: 'rain' },
    habitats: [
      'cave_cavern_crystal_magnetic',
      'cemetery_haunted_site',
      'flower_meadow_orchard_farmland',
      'forest',
      'jungle_rainforest_bamboo',
      'river_waterfall',
      'ruins_ancient_sites',
      'sacred_grove_ancient_tree',
      'town_city_port_market',
    ],
    signature: [
      'cave_cavern_crystal_magnetic',
      'cemetery_haunted_site',
      'flower_meadow_orchard_farmland',
      'forest',
      'jungle_rainforest_bamboo',
      'ruins_ancient_sites',
      'sacred_grove_ancient_tree',
    ],
    firstHourBelt: true,
  },
  mirewood: {
    name: 'Mirewood Basin',
    band: { min: 8, max: 14 },
    weather: { dawn: 'rain', day: 'rain', dusk: 'downpour', night: 'bog_mist' },
    habitats: [
      'cave_cavern_crystal_magnetic',
      'cave_water_underground_lake',
      'forest',
      'lake_pond',
      'marsh_swamp',
      'river_waterfall',
      'ruins_ancient_sites',
      'town_city_port_market',
    ],
    signature: [
      'cave_cavern_crystal_magnetic',
      'cave_water_underground_lake',
      'lake_pond',
      'marsh_swamp',
      'river_waterfall',
    ],
    firstHourBelt: true,
  },
  harborline: {
    name: 'Harborline',
    band: { min: 12, max: 18 },
    weather: { dawn: 'clear', day: 'clear', dusk: 'salt_fog', night: 'storm' },
    habitats: [
      'cave_cavern_crystal_magnetic',
      'cave_water_underground_lake',
      'cemetery_haunted_site',
      'coast_beach',
      'industrial_power_factory_sewer_rail',
      'ocean_open_sea',
      'ruins_ancient_sites',
      'town_city_port_market',
    ],
    signature: [
      'cave_water_underground_lake',
      'cemetery_haunted_site',
      'coast_beach',
      'industrial_power_factory_sewer_rail',
      'ocean_open_sea',
      'town_city_port_market',
    ],
    firstHourBelt: false,
  },
  cinderworks: {
    name: 'Cinderworks',
    band: { min: 15, max: 22 },
    weather: { dawn: 'steam', day: 'clear', dusk: 'steam', night: 'smog' },
    habitats: [
      'cave_cavern_crystal_magnetic',
      'industrial_power_factory_sewer_rail',
      'ruins_ancient_sites',
      'town_city_port_market',
      'wasteland_mine_quarry',
    ],
    signature: [
      'cave_cavern_crystal_magnetic',
      'industrial_power_factory_sewer_rail',
      'town_city_port_market',
      'wasteland_mine_quarry',
    ],
    firstHourBelt: false,
  },
  sunscar: {
    name: 'Sunscar Badlands',
    band: { min: 18, max: 26 },
    weather: { dawn: 'clear', day: 'heat_haze', dusk: 'sandstorm', night: 'clear' },
    habitats: [
      'cave_cavern_crystal_magnetic',
      'cave_water_underground_lake',
      'desert_dunes_oasis',
      'grassland_prairie_savanna',
      'mountain_highlands_canyon_badlands',
      'ruins_ancient_sites',
      'town_city_port_market',
      'wasteland_mine_quarry',
    ],
    signature: [
      'cave_cavern_crystal_magnetic',
      'desert_dunes_oasis',
      'grassland_prairie_savanna',
      'mountain_highlands_canyon_badlands',
      'ruins_ancient_sites',
      'wasteland_mine_quarry',
    ],
    firstHourBelt: false,
  },
  'cinder-caldera': {
    name: 'Cinder Caldera',
    band: { min: 20, max: 28 },
    weather: { dawn: 'ashfall', day: 'ashfall', dusk: 'steam', night: 'clear' },
    habitats: [
      'cave_cavern_crystal_magnetic',
      'lake_pond',
      'mountain_highlands_canyon_badlands',
      'ruins_ancient_sites',
      'town_city_port_market',
      'volcano_ash_hot_springs',
      'wasteland_mine_quarry',
    ],
    signature: [
      'cave_cavern_crystal_magnetic',
      'mountain_highlands_canyon_badlands',
      'ruins_ancient_sites',
      'volcano_ash_hot_springs',
      'wasteland_mine_quarry',
    ],
    firstHourBelt: false,
  },
  canopy: {
    name: 'Canopy Reach',
    band: { min: 24, max: 32 },
    weather: { dawn: 'mist', day: 'rain', dusk: 'rain', night: 'monsoon' },
    habitats: [
      'cave_cavern_crystal_magnetic',
      'flower_meadow_orchard_farmland',
      'forest',
      'jungle_rainforest_bamboo',
      'mountain_highlands_canyon_badlands',
      'river_waterfall',
      'ruins_ancient_sites',
      'town_city_port_market',
    ],
    signature: [
      'cave_cavern_crystal_magnetic',
      'flower_meadow_orchard_farmland',
      'forest',
      'jungle_rainforest_bamboo',
      'ruins_ancient_sites',
    ],
    firstHourBelt: false,
  },
  frostveil: {
    name: 'Frostveil Highlands',
    band: { min: 28, max: 36 },
    weather: { dawn: 'snow', day: 'snow', dusk: 'blizzard', night: 'aurora' },
    habitats: [
      'cave_cavern_crystal_magnetic',
      'cave_water_underground_lake',
      'coast_beach',
      'forest',
      'lake_pond',
      'mountain_highlands_canyon_badlands',
      'ruins_ancient_sites',
      'snowfield_glacier_frozen_lake',
      'town_city_port_market',
    ],
    signature: [
      'cave_cavern_crystal_magnetic',
      'coast_beach',
      'forest',
      'lake_pond',
      'ruins_ancient_sites',
      'snowfield_glacier_frozen_lake',
    ],
    firstHourBelt: false,
  },
  wayfarer: {
    name: 'Wayfarer Ruins',
    band: { min: 34, max: 44 },
    weather: { dawn: 'clear', day: 'dry_wind', dusk: 'clear', night: 'lunar' },
    habitats: [
      'cave_cavern_crystal_magnetic',
      'cemetery_haunted_site',
      'dream_psychic_otherworld',
      'grassland_prairie_savanna',
      'mountain_highlands_canyon_badlands',
      'ruins_ancient_sites',
      'sacred_grove_ancient_tree',
      'town_city_port_market',
    ],
    signature: [
      'cave_cavern_crystal_magnetic',
      'cemetery_haunted_site',
      'dream_psychic_otherworld',
      'mountain_highlands_canyon_badlands',
      'ruins_ancient_sites',
      'sacred_grove_ancient_tree',
      'town_city_port_market',
    ],
    firstHourBelt: false,
  },
  tideglass: {
    name: 'Tideglass Archipelago',
    band: { min: 36, max: 46 },
    weather: { dawn: 'clear', day: 'rain', dusk: 'storm', night: 'storm' },
    habitats: [
      'cave_cavern_crystal_magnetic',
      'cave_water_underground_lake',
      'coast_beach',
      'coral_reef_seafloor',
      'ocean_open_sea',
      'ruins_ancient_sites',
      'sky_peak_cloud_space',
      'town_city_port_market',
    ],
    signature: [
      'cave_water_underground_lake',
      'coast_beach',
      'coral_reef_seafloor',
      'ocean_open_sea',
      'ruins_ancient_sites',
    ],
    firstHourBelt: false,
  },
  spireward: {
    name: 'Spireward Range',
    band: { min: 40, max: 50 },
    weather: { dawn: 'cloud', day: 'cloud', dusk: 'snow', night: 'clear' },
    habitats: [
      'cave_cavern_crystal_magnetic',
      'forest',
      'grassland_prairie_savanna',
      'mountain_highlands_canyon_badlands',
      'ruins_ancient_sites',
      'sky_peak_cloud_space',
      'snowfield_glacier_frozen_lake',
    ],
    signature: [
      'cave_cavern_crystal_magnetic',
      'forest',
      'grassland_prairie_savanna',
      'mountain_highlands_canyon_badlands',
      'ruins_ancient_sites',
      'sky_peak_cloud_space',
    ],
    firstHourBelt: false,
  },
  skyreach: {
    name: 'Skyreach Spires',
    band: { min: 48, max: 58 },
    weather: { dawn: 'cloud_sea', day: 'wind', dusk: 'cloud_sea', night: 'clear' },
    habitats: [
      'cave_cavern_crystal_magnetic',
      'forest',
      'grassland_prairie_savanna',
      'lake_pond',
      'mountain_highlands_canyon_badlands',
      'ruins_ancient_sites',
      'sky_peak_cloud_space',
      'snowfield_glacier_frozen_lake',
    ],
    signature: [
      'forest',
      'mountain_highlands_canyon_badlands',
      'ruins_ancient_sites',
      'sky_peak_cloud_space',
      'snowfield_glacier_frozen_lake',
    ],
    firstHourBelt: false,
  },
  deepreach: {
    name: 'Deepreach',
    band: { min: 52, max: 64 },
    weather: { dawn: 'crystal', day: 'crystal', dusk: 'crystal', night: 'crystal' },
    habitats: [
      'cave_cavern_crystal_magnetic',
      'cave_water_underground_lake',
      'ruins_ancient_sites',
      'town_city_port_market',
      'underground_deep',
    ],
    signature: [
      'cave_cavern_crystal_magnetic',
      'cave_water_underground_lake',
      'ruins_ancient_sites',
      'underground_deep',
    ],
    firstHourBelt: false,
  },
  seam: {
    name: 'The Seam',
    band: { min: 60, max: 70 },
    weather: { dawn: 'anomaly', day: 'anomaly', dusk: 'anomaly', night: 'anomaly' },
    habitats: [
      'distortion_reverse_world',
      'time_space_anomalies',
      'ultra_space_wormhole_alien_world',
    ],
    signature: [],
    firstHourBelt: false,
  },
};

const EXPECTED_GLASSHOUSE_EXHIBITS: Readonly<
  Record<string, { biome: string; level: number }>
> = {
  aerodactyl: { biome: 'canyon', level: 53 },
  cryogonal: { biome: 'polar', level: 32 },
  dondozo: { biome: 'coastal', level: 16 },
  eiscue: { biome: 'polar', level: 32 },
  klawf: { biome: 'canyon', level: 45 },
  lapras: { biome: 'coastal', level: 32 },
  rhyhorn: { biome: 'savanna', level: 22 },
  tauros: { biome: 'savanna', level: 22 },
};

export interface EncounterZoneFile {
  file: string;
  location: string;
  data: ZoneDesignFile;
}

export interface EncounterDesign {
  habitats: HabitatsDesignFile | null;
  wildEntries: WildEntriesDesignFile | null;
  glasshouse: GlasshouseDesignFile | null;
  crosswalk: ZoneAppearanceCrosswalkFile | null;
  zoneFiles: EncounterZoneFile[];
  families: Map<string, FamilyRecords>;
}

function emptyEncounterDesign(): EncounterDesign {
  return {
    habitats: null,
    wildEntries: null,
    glasshouse: null,
    crosswalk: null,
    zoneFiles: [],
    families: new Map(),
  };
}

function collectRecords<T extends { id: string }>(
  records: readonly T[],
  familyId: string,
  location: (index: number, record: T) => string,
  map: Record<string, Record<string, unknown>>,
  issues: ValidationIssue[],
): void {
  records.forEach((record, index) => {
    const recordLocation = location(index, record);
    if (map[record.id] !== undefined) {
      issues.push(
        validationIssue(
          'ENCOUNTER-DUPLICATE',
          `${recordLocation}.id`,
          `Duplicate ${familyId} record "${record.id}".`,
          `unique ${familyId} id`,
          record.id,
        ),
      );
      return;
    }
    map[record.id] = record as unknown as Record<string, unknown>;
  });
}

export function loadEncounterDesign(
  contentDir: string,
  issues: ValidationIssue[],
): EncounterDesign {
  const design = emptyEncounterDesign();
  const encountersDir = path.join(contentDir, 'design/encounters');
  if (!existsSync(encountersDir)) {
    issues.push(
      validationIssue(
        'ENCOUNTER-DESIGN-MISSING',
        'design/encounters',
        'The encounter design directory is required; it carries the zones, wild entries, appearances, and Glasshouse exhibits.',
      ),
    );
    return design;
  }
  const names = readdirSync(encountersDir)
    .filter((name) => name.endsWith('.json'))
    .sort(compareRecordIds);
  const knownFiles = new Set([
    'glasshouse.json',
    'habitats.json',
    'wild-entries.json',
  ]);
  for (const required of knownFiles) {
    if (!names.includes(required)) {
      issues.push(
        validationIssue(
          'ENCOUNTER-FILE-MISSING',
          `design/encounters/${required}`,
          `Required encounter design file "design/encounters/${required}" is missing.`,
        ),
      );
    }
  }

  for (const name of names) {
    const location = `design/encounters/${name}`;
    const filePath = path.join(encountersDir, name);
    if (name === 'habitats.json') {
      design.habitats = loadJsonFile({
        filePath,
        location,
        schema: habitatsDesignFileSchema,
        schemaCode: 'ENCOUNTER-SCHEMA',
        issues,
      });
    } else if (name === 'wild-entries.json') {
      design.wildEntries = loadJsonFile({
        filePath,
        location,
        schema: wildEntriesDesignFileSchema,
        schemaCode: 'ENCOUNTER-SCHEMA',
        issues,
      });
    } else if (name === 'glasshouse.json') {
      design.glasshouse = loadJsonFile({
        filePath,
        location,
        schema: glasshouseDesignFileSchema,
        schemaCode: 'ENCOUNTER-SCHEMA',
        issues,
      });
    } else {
      const data = loadJsonFile({
        filePath,
        location,
        schema: zoneDesignFileSchema,
        schemaCode: 'ENCOUNTER-SCHEMA',
        issues,
      });
      if (data) {
        design.zoneFiles.push({ file: name, location, data });
        const zone = data.records[0]!;
        if (name !== `${zone.id}.json`) {
          issues.push(
            validationIssue(
              'ENCOUNTER-ZONE-FILE',
              `${location}.records[0].id`,
              `Zone file "${name}" must be named for its zone "${zone.id}".`,
              `${zone.id}.json`,
              name,
            ),
          );
        }
      }
    }
  }
  const crosswalkPath = path.join(contentDir, 'crosswalk/zone-appearances.json');
  if (existsSync(crosswalkPath)) {
    design.crosswalk = loadJsonFile({
      filePath: crosswalkPath,
      location: 'crosswalk/zone-appearances.json',
      schema: zoneAppearanceCrosswalkFileSchema,
      schemaCode: 'ENCOUNTER-SCHEMA',
      issues,
    });
  } else {
    issues.push(
      validationIssue(
        'ENCOUNTER-FILE-MISSING',
        'crosswalk/zone-appearances.json',
        'Required appearance crosswalk "crosswalk/zone-appearances.json" is missing.',
      ),
    );
  }

  if (design.habitats) {
    const records: Record<string, Record<string, unknown>> = {};
    collectRecords(
      design.habitats.records,
      HABITAT_FAMILY_ID,
      (index) => `design/encounters/habitats.json.records[${index}]`,
      records,
      issues,
    );
    design.families.set(HABITAT_FAMILY_ID, {
      schemaVersion: DESIGN_SCHEMA_VERSION,
      records,
    });
  }
  if (design.wildEntries) {
    const records: Record<string, Record<string, unknown>> = {};
    collectRecords(
      design.wildEntries.records,
      WILD_ENTRY_FAMILY_ID,
      (index) => `design/encounters/wild-entries.json.records[${index}]`,
      records,
      issues,
    );
    design.families.set(WILD_ENTRY_FAMILY_ID, {
      schemaVersion: DESIGN_SCHEMA_VERSION,
      records,
    });
  }
  if (design.glasshouse) {
    const records: Record<string, Record<string, unknown>> = {};
    collectRecords(
      design.glasshouse.records,
      GLASSHOUSE_EXHIBIT_FAMILY_ID,
      (index) => `design/encounters/glasshouse.json.records[${index}]`,
      records,
      issues,
    );
    design.families.set(GLASSHOUSE_EXHIBIT_FAMILY_ID, {
      schemaVersion: DESIGN_SCHEMA_VERSION,
      records,
    });
  }
  if (design.zoneFiles.length > 0) {
    const zones: Record<string, Record<string, unknown>> = {};
    const appearances: Record<string, Record<string, unknown>> = {};
    for (const zoneFile of design.zoneFiles) {
      collectRecords(
        zoneFile.data.records,
        ZONE_FAMILY_ID,
        () => `${zoneFile.location}.records[0]`,
        zones,
        issues,
      );
      collectRecords(
        zoneFile.data.appearances,
        ZONE_APPEARANCE_FAMILY_ID,
        (index) => `${zoneFile.location}.appearances[${index}]`,
        appearances,
        issues,
      );
    }
    design.families.set(ZONE_FAMILY_ID, {
      schemaVersion: DESIGN_SCHEMA_VERSION,
      records: zones,
    });
    design.families.set(ZONE_APPEARANCE_FAMILY_ID, {
      schemaVersion: DESIGN_SCHEMA_VERSION,
      records: appearances,
    });
  }
  return design;
}

function rounded4(value: number): number {
  return Math.round(value * 10000) / 10000;
}

function sameSet(left: readonly string[], right: readonly string[]): boolean {
  const a = [...left].sort(compareRecordIds);
  const b = [...right].sort(compareRecordIds);
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

export function validateEncounterFacts(
  families: ReadonlyMap<string, FamilyRecords>,
  design: EncounterDesign,
  designForms: FormsDesignFile | null,
  issues: ValidationIssue[],
): void {
  const speciesRecords = (families.get(SPECIES_FAMILY_ID)?.records ?? {}) as Readonly<
    Record<string, SpeciesRecord>
  >;
  const formRecords = families.get(FORM_FAMILY_ID)?.records ?? {};
  const abilityRecords = families.get('abilities')?.records ?? {};
  const zoneRecords = (families.get(ZONE_FAMILY_ID)?.records ?? {}) as Readonly<
    Record<string, ZoneRecord>
  >;
  const habitatRecords = (families.get(HABITAT_FAMILY_ID)?.records ?? {}) as Readonly<
    Record<string, HabitatRecord>
  >;
  const wildEntryRecords = (families.get(WILD_ENTRY_FAMILY_ID)?.records ?? {}) as Readonly<
    Record<string, WildEntryRecord>
  >;
  const appearanceRecords = (
    families.get(ZONE_APPEARANCE_FAMILY_ID)?.records ?? {}
  ) as Readonly<Record<string, ZoneAppearanceRecord>>;
  const exhibitRecords = (
    families.get(GLASSHOUSE_EXHIBIT_FAMILY_ID)?.records ?? {}
  ) as Readonly<Record<string, GlasshouseExhibitRecord>>;
  const formRules = new Map<string, FormDesignRule>(
    (designForms?.records ?? []).map((rule) => [rule.id, rule] as const),
  );

  const zoneLocations = new Map<string, string>();
  const appearanceLocations = new Map<string, string>();
  for (const zoneFile of design.zoneFiles) {
    const zone = zoneFile.data.records[0]!;
    zoneLocations.set(zone.id, `${zoneFile.location}.records[0]`);
    zoneFile.data.appearances.forEach((appearance, index) => {
      if (!appearanceLocations.has(appearance.id)) {
        appearanceLocations.set(
          appearance.id,
          `${zoneFile.location}.appearances[${index}]`,
        );
      }
    });
  }
  const wildEntryLocations = new Map<string, string>();
  design.wildEntries?.records.forEach((record, index) => {
    if (!wildEntryLocations.has(record.id)) {
      wildEntryLocations.set(
        record.id,
        `design/encounters/wild-entries.json.records[${index}]`,
      );
    }
  });
  const habitatLocations = new Map<string, string>();
  design.habitats?.records.forEach((record, index) => {
    if (!habitatLocations.has(record.id)) {
      habitatLocations.set(
        record.id,
        `design/encounters/habitats.json.records[${index}]`,
      );
    }
  });
  const exhibitLocations = new Map<string, string>();
  design.glasshouse?.records.forEach((record, index) => {
    if (!exhibitLocations.has(record.id)) {
      exhibitLocations.set(
        record.id,
        `design/encounters/glasshouse.json.records[${index}]`,
      );
    }
  });

  const zoneIds = Object.keys(zoneRecords).sort(compareRecordIds);
  if (zoneIds.length !== EXPECTED_ZONE_COUNT) {
    issues.push(
      validationIssue(
        'ENCOUNTER-COUNT-ZONES',
        'design/encounters',
        `Expected ${EXPECTED_ZONE_COUNT} encounter zones, found ${zoneIds.length}.`,
        EXPECTED_ZONE_COUNT,
        zoneIds.length,
      ),
    );
  }
  for (const zoneId of Object.keys(EXPECTED_ZONE_FACTS).sort(compareRecordIds)) {
    if (zoneRecords[zoneId] === undefined) {
      issues.push(
        validationIssue(
          'ENCOUNTER-ZONE-MISSING',
          `design/encounters/${zoneId}.json`,
          `Encounter zone "${zoneId}" is missing.`,
          'a zone record',
          zoneId,
        ),
      );
    }
  }
  for (const zoneId of zoneIds) {
    if (EXPECTED_ZONE_FACTS[zoneId] === undefined) {
      issues.push(
        validationIssue(
          'ENCOUNTER-ZONE-UNKNOWN',
          zoneLocations.get(zoneId) ?? 'design/encounters',
          `Encounter zone "${zoneId}" is not one of the 15 accepted zones.`,
          Object.keys(EXPECTED_ZONE_FACTS),
          zoneId,
        ),
      );
    }
  }

  for (const zoneId of zoneIds) {
    const zone = zoneRecords[zoneId]!;
    const expected = EXPECTED_ZONE_FACTS[zoneId];
    if (!expected) continue;
    const base = zoneLocations.get(zoneId) ?? `design/encounters/${zoneId}.json.records[0]`;
    if (zone.name !== expected.name) {
      issues.push(
        validationIssue(
          'ENCOUNTER-ZONE-NAME',
          `${base}.name`,
          `Zone "${zoneId}" must use the display name "${expected.name}".`,
          expected.name,
          zone.name,
        ),
      );
    }
    if (zone.levelBand.min !== expected.band.min || zone.levelBand.max !== expected.band.max) {
      issues.push(
        validationIssue(
          'ENCOUNTER-ZONE-BAND',
          `${base}.levelBand`,
          `Zone "${zoneId}" must use the level band ${expected.band.min}-${expected.band.max}.`,
          expected.band,
          zone.levelBand,
        ),
      );
    }
    if (
      TIME_PHASES.some((phase) => zone.weatherCycle[phase] !== expected.weather[phase])
    ) {
      issues.push(
        validationIssue(
          'ENCOUNTER-ZONE-WEATHER',
          `${base}.weatherCycle`,
          `Zone "${zoneId}" must use its authored four-phase weather cycle.`,
          expected.weather,
          zone.weatherCycle,
        ),
      );
    }
    if (!sameSet(zone.habitats, expected.habitats)) {
      issues.push(
        validationIssue(
          'ENCOUNTER-ZONE-HABITATS',
          `${base}.habitats`,
          `Zone "${zoneId}" must use its authored habitat set.`,
          expected.habitats,
          zone.habitats,
        ),
      );
    }
    if (!sameSet(zone.signatureHabitats, expected.signature)) {
      issues.push(
        validationIssue(
          'ENCOUNTER-ZONE-SIGNATURE',
          `${base}.signatureHabitats`,
          `Zone "${zoneId}" must use its authored signature habitat set.`,
          expected.signature,
          zone.signatureHabitats,
        ),
      );
    }
    if (zone.firstHourBelt !== expected.firstHourBelt) {
      issues.push(
        validationIssue(
          'ENCOUNTER-ZONE-FIRST-HOUR-BELT',
          `${base}.firstHourBelt`,
          `Zone "${zoneId}" must ${expected.firstHourBelt ? '' : 'not '}be marked as the first-hour belt.`,
          expected.firstHourBelt,
          zone.firstHourBelt,
        ),
      );
    }
  }

  const naturalHabitats = new Set<string>(EXPECTED_NATURAL_HABITATS);
  const specialHabitats = new Set<string>(EXPECTED_SPECIAL_HABITATS);
  for (const habitat of design.habitats?.records ?? []) {
    if (!naturalHabitats.has(habitat.id) && !specialHabitats.has(habitat.id)) {
      const location = habitatLocations.get(habitat.id) ?? 'design/encounters/habitats.json.records';
      if (habitat.id === RESERVED_HABITAT) {
        issues.push(
          validationIssue(
            'ENCOUNTER-HABITAT-RESERVED',
            `${location}.id`,
            `Habitat "${RESERVED_HABITAT}" is reserved for quest confrontations and is not a wild encounter habitat table row.`,
            'no table row',
            habitat.id,
          ),
        );
      } else {
        issues.push(
          validationIssue(
            'ENCOUNTER-HABITAT-UNKNOWN',
            `${location}.id`,
            `Habitat "${habitat.id}" is not an accepted natural or special habitat id.`,
            [...naturalHabitats, ...specialHabitats],
            habitat.id,
          ),
        );
      }
    }
    const expectedNatural = naturalHabitats.has(habitat.id);
    if (naturalHabitats.has(habitat.id) || specialHabitats.has(habitat.id)) {
      if (habitat.natural !== expectedNatural) {
        issues.push(
          validationIssue(
            'ENCOUNTER-HABITAT-KIND',
            `${habitatLocations.get(habitat.id) ?? 'design/encounters/habitats.json.records'}.natural`,
            `Habitat "${habitat.id}" must be marked natural=${String(expectedNatural)}.`,
            expectedNatural,
            habitat.natural,
          ),
        );
      }
    }
  }
  for (const habitatId of [...EXPECTED_NATURAL_HABITATS, ...EXPECTED_SPECIAL_HABITATS]) {
    if (habitatRecords[habitatId] === undefined) {
      issues.push(
        validationIssue(
          'ENCOUNTER-HABITAT-MISSING',
          'design/encounters/habitats.json.records',
          `Habitat "${habitatId}" is missing from the habitat table.`,
          'a habitat record',
          habitatId,
        ),
      );
    }
  }

  const wildEntryIds = Object.keys(wildEntryRecords).sort(compareRecordIds);
  if (wildEntryIds.length !== EXPECTED_WILD_ENTRY_COUNT) {
    issues.push(
      validationIssue(
        'ENCOUNTER-COUNT-WILD-ENTRIES',
        'design/encounters/wild-entries.json.records',
        `Expected ${EXPECTED_WILD_ENTRY_COUNT} wild entries, found ${wildEntryIds.length}.`,
        EXPECTED_WILD_ENTRY_COUNT,
        wildEntryIds.length,
      ),
    );
  }
  for (const kind of Object.keys(EXPECTED_WILD_ENTRY_KIND_COUNTS)) {
    const actual = wildEntryIds.filter(
      (id) => wildEntryRecords[id]!.kind === kind,
    ).length;
    const expected = EXPECTED_WILD_ENTRY_KIND_COUNTS[kind as keyof typeof EXPECTED_WILD_ENTRY_KIND_COUNTS];
    if (actual !== expected) {
      issues.push(
        validationIssue(
          'ENCOUNTER-COUNT-WILD-ENTRY-KINDS',
          'design/encounters/wild-entries.json.records',
          `Expected ${expected} "${kind}" wild entries, found ${actual}.`,
          expected,
          actual,
        ),
      );
    }
  }

  for (const entryId of wildEntryIds) {
    const entry = wildEntryRecords[entryId]!;
    const base = wildEntryLocations.get(entryId) ?? `design/encounters/wild-entries.json.records.${entryId}`;
    const expectedPrefix =
      entry.kind === 'species'
        ? 'sp-'
        : entry.kind === 'regional-form'
          ? 'rf-'
          : 'pf-';
    if (!entry.id.startsWith(expectedPrefix)) {
      issues.push(
        validationIssue(
          'ENCOUNTER-WILD-ENTRY-ID',
          `${base}.id`,
          `Wild entry "${entry.id}" of kind "${entry.kind}" must use the "${expectedPrefix}" research prefix.`,
          expectedPrefix,
          entry.id,
        ),
      );
    }
    const species = speciesRecords[entry.speciesId];
    if (species === undefined) {
      issues.push(
        validationIssue(
          'ENCOUNTER-WILD-ENTRY-SPECIES',
          `${base}.speciesId`,
          `Wild entry "${entry.id}" references unknown species "${entry.speciesId}".`,
          'an admitted species id',
          entry.speciesId,
        ),
      );
    } else if (species.isLegendary || species.isMythical) {
      issues.push(
        validationIssue(
          'ENCOUNTER-WILD-ENTRY-UNIQUE',
          `${base}.speciesId`,
          `Wild entry "${entry.id}" must not represent the unique Legendary/Mythical confrontation "${entry.speciesId}".`,
          'a non-unique species',
          entry.speciesId,
        ),
      );
    }
    const form = formRecords[entry.formKey];
    if (form === undefined) {
      issues.push(
        validationIssue(
          'ENCOUNTER-WILD-ENTRY-FORM',
          `${base}.formKey`,
          `Wild entry "${entry.id}" references unknown form "${entry.formKey}".`,
          'an admitted form key',
          entry.formKey,
        ),
      );
    } else if (species) {
      if (entry.kind === 'species') {
        if (entry.formKey !== species.defaultFormKey) {
          issues.push(
            validationIssue(
              'ENCOUNTER-WILD-ENTRY-FORM',
              `${base}.formKey`,
              `Species wild entry "${entry.id}" must use the default form "${species.defaultFormKey}".`,
              species.defaultFormKey,
              entry.formKey,
            ),
          );
        }
      } else {
        const expectedFormKind =
          entry.kind === 'regional-form' ? 'regional' : 'persistent';
        if (String(form.speciesId) !== entry.speciesId) {
          issues.push(
            validationIssue(
              'ENCOUNTER-WILD-ENTRY-FORM',
              `${base}.formKey`,
              `Wild form entry "${entry.id}" must reference a form of species "${entry.speciesId}".`,
              entry.speciesId,
              form.speciesId,
            ),
          );
        }
        const rule = formRules.get(entry.formKey);
        if (rule !== undefined && rule.kind !== expectedFormKind) {
          issues.push(
            validationIssue(
              'ENCOUNTER-WILD-ENTRY-FORM',
              `${base}.formKey`,
              `Wild form entry "${entry.id}" must reference a ${expectedFormKind} form.`,
              expectedFormKind,
              rule.kind,
            ),
          );
        }
      }
    }
  }

  const appearanceIds = Object.keys(appearanceRecords).sort(compareRecordIds);
  if (appearanceIds.length !== EXPECTED_ZONE_APPEARANCE_COUNT) {
    issues.push(
      validationIssue(
        'ENCOUNTER-COUNT-APPEARANCES',
        'design/encounters',
        `Expected ${EXPECTED_ZONE_APPEARANCE_COUNT} zone appearances, found ${appearanceIds.length}.`,
        EXPECTED_ZONE_APPEARANCE_COUNT,
        appearanceIds.length,
      ),
    );
  }
  const primaryCount = appearanceIds.filter(
    (id) => appearanceRecords[id]!.placement === 'primary',
  ).length;
  const secondaryCount = appearanceIds.filter(
    (id) => appearanceRecords[id]!.placement === 'secondary',
  ).length;
  if (primaryCount !== EXPECTED_PRIMARY_APPEARANCE_COUNT) {
    issues.push(
      validationIssue(
        'ENCOUNTER-COUNT-PRIMARY-APPEARANCES',
        'design/encounters',
        `Expected ${EXPECTED_PRIMARY_APPEARANCE_COUNT} primary appearances, found ${primaryCount}.`,
        EXPECTED_PRIMARY_APPEARANCE_COUNT,
        primaryCount,
      ),
    );
  }
  if (secondaryCount !== EXPECTED_SECONDARY_APPEARANCE_COUNT) {
    issues.push(
      validationIssue(
        'ENCOUNTER-COUNT-SECONDARY-APPEARANCES',
        'design/encounters',
        `Expected ${EXPECTED_SECONDARY_APPEARANCE_COUNT} secondary appearances, found ${secondaryCount}.`,
        EXPECTED_SECONDARY_APPEARANCE_COUNT,
        secondaryCount,
      ),
    );
  }

  const appearancesByEntry = new Map<string, ZoneAppearanceRecord[]>();
  const usedNaturalHabitats = new Set<string>();
  for (const appearanceId of appearanceIds) {
    const appearance = appearanceRecords[appearanceId]!;
    const base =
      appearanceLocations.get(appearanceId) ??
      `design/encounters/zone-appearances.${appearanceId}`;
    const entry = wildEntryRecords[appearance.entryId];
    if (entry === undefined) {
      issues.push(
        validationIssue(
          'ENCOUNTER-APPEARANCE-ENTRY',
          `${base}.entryId`,
          `Zone appearance "${appearanceId}" references unknown wild entry "${appearance.entryId}".`,
          'a wild entry id',
          appearance.entryId,
        ),
      );
    }
    const zone = zoneRecords[appearance.zoneId];
    if (zone === undefined) {
      issues.push(
        validationIssue(
          'ENCOUNTER-APPEARANCE-ZONE',
          `${base}.zoneId`,
          `Zone appearance "${appearanceId}" references unknown zone "${appearance.zoneId}".`,
          'a zone id',
          appearance.zoneId,
        ),
      );
    }
    if (habitatRecords[appearance.habitatId] === undefined) {
      issues.push(
        validationIssue(
          'ENCOUNTER-HABITAT-UNKNOWN',
          `${base}.habitatId`,
          `Zone appearance "${appearanceId}" references unknown habitat "${appearance.habitatId}".`,
          'a habitat id',
          appearance.habitatId,
        ),
      );
    }
    if (zone && !zone.habitats.includes(appearance.habitatId)) {
      issues.push(
        validationIssue(
          'ENCOUNTER-HABITAT',
          `${base}.habitatId`,
          `Habitat "${appearance.habitatId}" is not used by zone "${zone.id}".`,
          zone.habitats,
          appearance.habitatId,
        ),
      );
    }
    if (appearance.habitatId === RESERVED_HABITAT) {
      issues.push(
        validationIssue(
          'ENCOUNTER-HABITAT-RESERVED',
          `${base}.habitatId`,
          `Habitat "${RESERVED_HABITAT}" is reserved for quest confrontations and has no wild appearances.`,
          'no wild appearance',
          appearance.habitatId,
        ),
      );
    }

    const isBloodmoonPrimary =
      appearance.entryId === BLOODMOON_ENTRY_ID && appearance.placement === 'primary';
    if (isBloodmoonPrimary) {
      if (appearance.level !== BLOODMOON_LEVEL) {
        issues.push(
          validationIssue(
            'ENCOUNTER-LEVEL',
            `${base}.level`,
            `The Bloodmoon apex appearance must use its fixed level ${BLOODMOON_LEVEL}.`,
            BLOODMOON_LEVEL,
            appearance.level,
          ),
        );
      }
    } else if (
      zone &&
      (appearance.level < zone.levelBand.min || appearance.level > zone.levelBand.max)
    ) {
      issues.push(
        validationIssue(
          'ENCOUNTER-LEVEL',
          `${base}.level`,
          `Zone appearance "${appearanceId}" level ${appearance.level} is outside zone "${zone.id}" band ${zone.levelBand.min}-${zone.levelBand.max}.`,
          zone.levelBand,
          appearance.level,
        ),
      );
    }

    if (appearance.timeGate !== undefined || appearance.weatherGate !== undefined) {
      if (zone && (zone.id === 'deepreach' || zone.id === 'seam')) {
        issues.push(
          validationIssue(
            'ENCOUNTER-CONDITION',
            `${base}.timeGate`,
            `Zone "${zone.id}" uses a fixed condition and cannot gate appearance "${appearanceId}" by time or weather.`,
            'no time or weather gate',
            {
              timeGate: appearance.timeGate,
              weatherGate: appearance.weatherGate,
            },
          ),
        );
      } else if (zone) {
        if (
          appearance.weatherGate !== undefined &&
          !TIME_PHASES.some(
            (phase) => zone.weatherCycle[phase] === appearance.weatherGate,
          )
        ) {
          issues.push(
            validationIssue(
              'ENCOUNTER-CONDITION',
              `${base}.weatherGate`,
              `Weather state "${appearance.weatherGate}" is not authored for zone "${zone.id}".`,
              Object.values(zone.weatherCycle),
              appearance.weatherGate,
            ),
          );
        }
        if (
          appearance.timeGate !== undefined &&
          appearance.weatherGate !== undefined &&
          zone.weatherCycle[appearance.timeGate] !== appearance.weatherGate
        ) {
          issues.push(
            validationIssue(
              'ENCOUNTER-CONDITION',
              `${base}.timeGate`,
              `Time gate "${appearance.timeGate}" and weather gate "${appearance.weatherGate}" disagree with zone "${zone.id}"'s cycle.`,
              zone.weatherCycle[appearance.timeGate],
              appearance.weatherGate,
            ),
          );
        }
      }
    }

    const expectedTierWeight =
      EXPECTED_RARITY_WEIGHTS[appearance.rarity as keyof typeof EXPECTED_RARITY_WEIGHTS];
    if (appearance.tierWeight !== expectedTierWeight) {
      issues.push(
        validationIssue(
          'ENCOUNTER-WEIGHT',
          `${base}.tierWeight`,
          `Rarity "${appearance.rarity}" tier weight must be ${String(expectedTierWeight)}.`,
          expectedTierWeight,
          appearance.tierWeight,
        ),
      );
    }
    if (appearance.abilityGuarantee !== undefined) {
      if (abilityRecords[appearance.abilityGuarantee] === undefined) {
        issues.push(
          validationIssue(
            'ENCOUNTER-ABILITY-GUARANTEE',
            `${base}.abilityGuarantee`,
            `Appearance "${appearanceId}" guarantees unknown ability "${appearance.abilityGuarantee}".`,
            'an admitted ability id',
            appearance.abilityGuarantee,
          ),
        );
      }
    }

    const entryAppearances = appearancesByEntry.get(appearance.entryId) ?? [];
    entryAppearances.push(appearance);
    appearancesByEntry.set(appearance.entryId, entryAppearances);
    if (appearance.placement === 'primary') {
      usedNaturalHabitats.add(appearance.habitatId);
    }
  }

  for (const entryId of wildEntryIds) {
    const entry = wildEntryRecords[entryId]!;
    const entryAppearances = appearancesByEntry.get(entryId) ?? [];
    const primaries = entryAppearances.filter(
      (appearance) => appearance.placement === 'primary',
    );
    const secondaries = entryAppearances.filter(
      (appearance) => appearance.placement === 'secondary',
    );
    const entryLocation =
      wildEntryLocations.get(entryId) ??
      `design/encounters/wild-entries.json.records.${entryId}`;
    if (primaries.length !== 1) {
      issues.push(
        validationIssue(
          'ENCOUNTER-PLACEMENT',
          entryLocation,
          `Wild entry "${entryId}" must have exactly one primary appearance, found ${primaries.length}.`,
          1,
          primaries.length,
        ),
      );
    }
    if (secondaries.length > 2) {
      issues.push(
        validationIssue(
          'ENCOUNTER-PLACEMENT',
          entryLocation,
          `Wild entry "${entryId}" may have at most two secondary appearances, found ${secondaries.length}.`,
          2,
          secondaries.length,
        ),
      );
    }
    const primary = primaries[0];
    const primaryZone = primary ? zoneRecords[primary.zoneId] : undefined;
    for (const secondary of secondaries) {
      const base =
        appearanceLocations.get(secondary.id) ??
        `design/encounters/zone-appearances.${secondary.id}`;
      if (entry.kind !== 'species') {
        issues.push(
          validationIssue(
            'ENCOUNTER-PLACEMENT',
            `${base}.placement`,
            `Form wild entry "${entryId}" must not carry secondary appearances.`,
            'primary only',
            secondary.placement,
          ),
        );
      }
      if (primary === undefined || primaryZone === undefined) continue;
      if (secondary.zoneId === primary.zoneId) {
        issues.push(
          validationIssue(
            'ENCOUNTER-PLACEMENT',
            `${base}.zoneId`,
            `Secondary appearance "${secondary.id}" must use a different zone than its primary.`,
            `not "${primary.zoneId}"`,
            secondary.zoneId,
          ),
        );
      }
      if (secondary.zoneId === 'seam') {
        issues.push(
          validationIssue(
            'ENCOUNTER-PLACEMENT',
            `${base}.zoneId`,
            `Secondary appearance "${secondary.id}" must not use The Seam.`,
            'a mainland zone',
            secondary.zoneId,
          ),
        );
      }
      const secondaryZone = zoneRecords[secondary.zoneId];
      if (
        secondaryZone &&
        secondaryZone.levelBand.min < primaryZone.levelBand.min
      ) {
        issues.push(
          validationIssue(
            'ENCOUNTER-PLACEMENT',
            `${base}.zoneId`,
            `Secondary zone "${secondary.zoneId}" must never use a lower band than primary zone "${primary.zoneId}".`,
            `band low >= ${primaryZone.levelBand.min}`,
            secondaryZone.levelBand.min,
          ),
        );
      }
      if (secondary.habitatId !== primary.habitatId) {
        issues.push(
          validationIssue(
            'ENCOUNTER-PLACEMENT',
            `${base}.habitatId`,
            `Secondary appearance "${secondary.id}" must keep its primary habitat "${primary.habitatId}".`,
            primary.habitatId,
            secondary.habitatId,
          ),
        );
      }
      if (
        secondary.timeGate !== primary.timeGate ||
        secondary.weatherGate !== primary.weatherGate
      ) {
        issues.push(
          validationIssue(
            'ENCOUNTER-PLACEMENT',
            `${base}.timeGate`,
            `Secondary appearance "${secondary.id}" must keep its primary time and weather gates.`,
            {
              timeGate: primary.timeGate,
              weatherGate: primary.weatherGate,
            },
            {
              timeGate: secondary.timeGate,
              weatherGate: secondary.weatherGate,
            },
          ),
        );
      }
    }
  }

  for (const zoneId of zoneIds) {
    if (!EXPECTED_ZONE_FACTS[zoneId]) continue;
    const zoneAppearances = appearanceIds
      .map((id) => appearanceRecords[id]!)
      .filter((appearance) => appearance.zoneId === zoneId);
    const primarySpeciesAppearances = zoneAppearances.filter((appearance) => {
      const entry = wildEntryRecords[appearance.entryId];
      return appearance.placement === 'primary' && entry?.kind === 'species';
    });
    const rarityCounts = new Map<string, number>();
    for (const appearance of primarySpeciesAppearances) {
      rarityCounts.set(
        appearance.rarity,
        (rarityCounts.get(appearance.rarity) ?? 0) + 1,
      );
    }
    const totalPrimaryRoots = primarySpeciesAppearances.length;
    if (zoneId === 'seam') {
      if (totalPrimaryRoots !== 30) {
        issues.push(
          validationIssue(
            'ENCOUNTER-QUOTA',
            `${zoneLocations.get(zoneId) ?? `design/encounters/${zoneId}.json.records[0]`}`,
            `The Seam must have exactly 30 primary wild roots, found ${totalPrimaryRoots}.`,
            30,
            totalPrimaryRoots,
          ),
        );
      }
    } else if (totalPrimaryRoots < 25 || totalPrimaryRoots > 35) {
      issues.push(
        validationIssue(
          'ENCOUNTER-QUOTA',
          `${zoneLocations.get(zoneId) ?? `design/encounters/${zoneId}.json.records[0]`}`,
          `Zone "${zoneId}" must have 25-35 primary wild roots, found ${totalPrimaryRoots}.`,
          { min: 25, max: 35 },
          totalPrimaryRoots,
        ),
      );
    }
    for (const tier of RARITY_TIERS) {
      if ((rarityCounts.get(tier) ?? 0) === 0) {
        issues.push(
          validationIssue(
            'ENCOUNTER-RARITY',
            `${zoneLocations.get(zoneId) ?? `design/encounters/${zoneId}.json.records[0]`}`,
            `Zone "${zoneId}" is missing the "${tier}" rarity tier among its primary wild roots.`,
            'at least one appearance in every rarity tier',
            tier,
          ),
        );
      }
      const count = rarityCounts.get(tier) ?? 0;
      if (count > 0) {
        const share = count / totalPrimaryRoots;
        const [min, max] =
          EXPECTED_RARITY_SHARES[tier as keyof typeof EXPECTED_RARITY_SHARES];
        if (share < min || share > max) {
          issues.push(
            validationIssue(
              'ENCOUNTER-RARITY',
              `${zoneLocations.get(zoneId) ?? `design/encounters/${zoneId}.json.records[0]`}`,
              `Zone "${zoneId}" "${tier}" share ${share.toFixed(2)} is outside ${min.toFixed(2)}-${max.toFixed(2)}.`,
              [min, max],
              share,
            ),
          );
        }
      }
    }
    for (const appearance of primarySpeciesAppearances) {
      const entry = wildEntryRecords[appearance.entryId]!;
      if (
        PSEUDO_LEGENDARY_SPECIES.has(entry.speciesId) &&
        appearance.rarity !== 'rare' &&
        appearance.rarity !== 'very_rare'
      ) {
        issues.push(
          validationIssue(
            'ENCOUNTER-RARITY',
            `${appearanceLocations.get(appearance.id) ?? 'design/encounters'}.rarity`,
            `Pseudo-legendary root "${entry.speciesId}" must be rare or very rare.`,
            ['rare', 'very_rare'],
            appearance.rarity,
          ),
        );
      }
    }
    const expectedFacts = EXPECTED_ZONE_FACTS[zoneId]!;
    const usedSignatureHabitats = new Set(
      primarySpeciesAppearances.map((appearance) => appearance.habitatId),
    );
    for (const habitat of expectedFacts.signature) {
      if (!usedSignatureHabitats.has(habitat)) {
        issues.push(
          validationIssue(
            'ENCOUNTER-ZONE-SIGNATURE',
            `${zoneLocations.get(zoneId) ?? `design/encounters/${zoneId}.json.records[0]`}`,
            `Zone "${zoneId}" does not use its signature habitat "${habitat}".`,
            'a primary wild root in the signature habitat',
            habitat,
          ),
        );
      }
    }
  }

  for (const habitat of EXPECTED_NATURAL_HABITATS) {
    if (!usedNaturalHabitats.has(habitat)) {
      issues.push(
        validationIssue(
          'ENCOUNTER-HABITAT-UNUSED',
          habitatLocations.get(habitat) ?? `design/encounters/habitats.json.records.${habitat}`,
          `Natural habitat "${habitat}" is not used by any primary wild appearance.`,
          'at least one primary wild appearance',
          habitat,
        ),
      );
    }
  }

  // Every appearance weight is the tier share divided across that tier's
  // appearances in the zone, and the tier weights sum back to 50/30/15/5.
  for (const zoneId of zoneIds) {
    const zoneAppearances = appearanceIds
      .map((id) => appearanceRecords[id]!)
      .filter((appearance) => appearance.zoneId === zoneId);
    for (const tier of RARITY_TIERS) {
      const appearances = zoneAppearances.filter(
        (appearance) => appearance.rarity === tier,
      );
      if (appearances.length === 0) continue;
      const expectedShare =
        EXPECTED_RARITY_WEIGHTS[tier as keyof typeof EXPECTED_RARITY_WEIGHTS];
      const expectedSpawnWeight = rounded4(expectedShare / appearances.length);
      for (const appearance of appearances) {
        if (Math.abs(appearance.spawnWeight - expectedSpawnWeight) > 0.00005) {
          issues.push(
            validationIssue(
              'ENCOUNTER-WEIGHT',
              `${appearanceLocations.get(appearance.id) ?? 'design/encounters'}.spawnWeight`,
              `Appearance "${appearance.id}" spawn weight must be tier share ${expectedShare} divided by ${appearances.length} appearances (${expectedSpawnWeight}).`,
              expectedSpawnWeight,
              appearance.spawnWeight,
            ),
          );
        }
      }
      const weightSum = appearances.reduce(
        (sum, appearance) => sum + appearance.spawnWeight,
        0,
      );
      if (Math.abs(weightSum - expectedShare) > 0.01) {
        issues.push(
          validationIssue(
            'ENCOUNTER-WEIGHT',
            `${zoneLocations.get(zoneId) ?? `design/encounters/${zoneId}.json`}.appearances`,
            `Zone "${zoneId}" "${tier}" spawn weights must sum to ${expectedShare}, found ${weightSum.toFixed(4)}.`,
            expectedShare,
            rounded4(weightSum),
          ),
        );
      }
    }
  }

  // The Seam layers hold the Ultra Beast and Paradox roots; ordinary zones do not.
  let seamUltraBeastRoots = 0;
  let seamParadoxRoots = 0;
  let ordinaryRoots = 0;
  for (const entryId of wildEntryIds) {
    const entry = wildEntryRecords[entryId]!;
    if (entry.kind !== 'species') continue;
    const species = speciesRecords[entry.speciesId];
    if (species === undefined) continue;
    const primaries = (appearancesByEntry.get(entryId) ?? []).filter(
      (appearance) => appearance.placement === 'primary',
    );
    const primary = primaries[0];
    if (primary === undefined) continue;
    const inSeam = primary.zoneId === 'seam';
    if (inSeam) {
      if (species.isUltraBeast) {
        seamUltraBeastRoots += 1;
        if (primary.habitatId !== SEAM_ULTRABEAST_HABITAT) {
          issues.push(
            validationIssue(
              'ENCOUNTER-SEAM-CLASS',
              `${appearanceLocations.get(primary.id) ?? 'design/encounters'}.habitatId`,
              `Ultra Beast root "${entry.speciesId}" must use habitat "${SEAM_ULTRABEAST_HABITAT}".`,
              SEAM_ULTRABEAST_HABITAT,
              primary.habitatId,
            ),
          );
        }
      } else if (species.isParadox) {
        seamParadoxRoots += 1;
        if (primary.habitatId !== SEAM_PARADOX_HABITAT) {
          issues.push(
            validationIssue(
              'ENCOUNTER-SEAM-CLASS',
              `${appearanceLocations.get(primary.id) ?? 'design/encounters'}.habitatId`,
              `Paradox root "${entry.speciesId}" must use habitat "${SEAM_PARADOX_HABITAT}".`,
              SEAM_PARADOX_HABITAT,
              primary.habitatId,
            ),
          );
        }
      } else {
        issues.push(
          validationIssue(
            'ENCOUNTER-SEAM-CLASS',
            `${appearanceLocations.get(primary.id) ?? 'design/encounters'}.zoneId`,
            `Seam root "${entry.speciesId}" must be an Ultra Beast or Paradox species.`,
            'an Ultra Beast or Paradox species',
            entry.speciesId,
          ),
        );
      }
    } else {
      ordinaryRoots += 1;
      if (species.isUltraBeast || species.isParadox) {
        issues.push(
          validationIssue(
            'ENCOUNTER-SEAM-CLASS',
            `${appearanceLocations.get(primary.id) ?? 'design/encounters'}.zoneId`,
            `Ultra Beast/Paradox root "${entry.speciesId}" must live in The Seam.`,
            'seam',
            primary.zoneId,
          ),
        );
      }
    }
  }
  if (seamUltraBeastRoots !== 10 || seamParadoxRoots !== 20 || ordinaryRoots !== 423) {
    issues.push(
      validationIssue(
        'ENCOUNTER-SEAM-CLASS',
        'design/encounters/wild-entries.json.records',
        'The wild species partition must be 423 ordinary roots, 10 Seam Ultra Beast roots, and 20 Seam Paradox roots.',
        { ordinary: 423, ultraBeast: 10, paradox: 20 },
        {
          ordinary: ordinaryRoots,
          ultraBeast: seamUltraBeastRoots,
          paradox: seamParadoxRoots,
        },
      ),
    );
  }

  // Own Tempo Rockruff is a guaranteed ability on one fixed primary appearance.
  const rockruffEntry = wildEntryRecords[ROCKRUFF_ENTRY_ID];
  if (
    rockruffEntry === undefined ||
    rockruffEntry.kind !== 'species' ||
    rockruffEntry.speciesId !== ROCKRUFF_SPECIES_ID
  ) {
    issues.push(
      validationIssue(
        'ENCOUNTER-ABILITY-GUARANTEE',
        'design/encounters/wild-entries.json.records',
        `The Own Tempo Rockruff route requires the "${ROCKRUFF_ENTRY_ID}" species wild entry for "${ROCKRUFF_SPECIES_ID}".`,
        { id: ROCKRUFF_ENTRY_ID, speciesId: ROCKRUFF_SPECIES_ID },
        undefined,
      ),
    );
  } else {
    const primary = (appearancesByEntry.get(rockruffEntry.id) ?? []).find(
      (appearance) => appearance.placement === 'primary',
    );
    if (primary === undefined) {
      issues.push(
        validationIssue(
          'ENCOUNTER-ABILITY-GUARANTEE',
          wildEntryLocations.get(rockruffEntry.id) ??
            'design/encounters/wild-entries.json.records',
          `Rockruff wild entry "${rockruffEntry.id}" has no primary appearance.`,
          'one primary appearance',
          undefined,
        ),
      );
    } else {
      const base =
        appearanceLocations.get(primary.id) ?? 'design/encounters/zone-appearances';
      if (
        primary.zoneId !== 'spireward' ||
        primary.habitatId !== 'mountain_highlands_canyon_badlands' ||
        primary.timeGate !== 'dusk'
      ) {
        issues.push(
          validationIssue(
            'ENCOUNTER-ABILITY-GUARANTEE',
            base,
            'Own Tempo Rockruff must be a fixed primary Spireward Range mountain appearance at dusk.',
            {
              zoneId: 'spireward',
              habitatId: 'mountain_highlands_canyon_badlands',
              timeGate: 'dusk',
            },
            {
              zoneId: primary.zoneId,
              habitatId: primary.habitatId,
              timeGate: primary.timeGate,
            },
          ),
        );
      }
      if (primary.abilityGuarantee !== ROCKRUFF_ABILITY_ID) {
        issues.push(
          validationIssue(
            'ENCOUNTER-ABILITY-GUARANTEE',
            `${base}.abilityGuarantee`,
            `Own Tempo Rockruff must carry the "${ROCKRUFF_ABILITY_ID}" encounter ability guarantee.`,
            ROCKRUFF_ABILITY_ID,
            primary.abilityGuarantee,
          ),
        );
      }
    }
  }
  if (
    Object.values(formRecords).some(
      (form) => String(form.speciesId) === ROCKRUFF_SPECIES_ID && String(form.key).includes('own-tempo'),
    )
  ) {
    issues.push(
      validationIssue(
        'ENCOUNTER-ABILITY-GUARANTEE',
        'design/forms.json.records',
        'Own Tempo Rockruff must be an encounter ability guarantee, not a form.',
        'no Own Tempo Rockruff form',
        'an Own Tempo Rockruff form',
      ),
    );
  }

  // The documented Bloodmoon apex is the only wild level exception.
  const bloodmoonEntry = wildEntryRecords[BLOODMOON_ENTRY_ID];
  if (bloodmoonEntry === undefined) {
    issues.push(
      validationIssue(
        'ENCOUNTER-BLOODMOON',
        'design/encounters/wild-entries.json.records',
        `The documented Bloodmoon apex requires wild entry "${BLOODMOON_ENTRY_ID}".`,
        BLOODMOON_ENTRY_ID,
        undefined,
      ),
    );
  } else {
    const primary = (appearancesByEntry.get(BLOODMOON_ENTRY_ID) ?? []).find(
      (appearance) => appearance.placement === 'primary',
    );
    const base = primary ? appearanceLocations.get(primary.id) : undefined;
    if (primary === undefined) {
      issues.push(
        validationIssue(
          'ENCOUNTER-BLOODMOON',
          wildEntryLocations.get(BLOODMOON_ENTRY_ID) ??
            'design/encounters/wild-entries.json.records',
          'The Bloodmoon apex must have one primary appearance.',
          'one primary appearance',
          undefined,
        ),
      );
    } else {
      if (
        bloodmoonEntry.speciesId !== BLOODMOON_SPECIES_ID ||
        bloodmoonEntry.formKey !== BLOODMOON_FORM_KEY ||
        primary.zoneId !== 'mirewood' ||
        primary.habitatId !== 'marsh_swamp' ||
        primary.level !== BLOODMOON_LEVEL ||
        primary.timeGate !== 'night' ||
        primary.rarity !== 'very_rare'
      ) {
        issues.push(
          validationIssue(
            'ENCOUNTER-BLOODMOON',
            base ?? 'design/encounters/wild-entries.json.records',
            'The Bloodmoon apex must be the fixed Mirewood Basin marsh night very-rare level-40 appearance of Ursaluna Bloodmoon.',
            {
              speciesId: BLOODMOON_SPECIES_ID,
              formKey: BLOODMOON_FORM_KEY,
              zoneId: 'mirewood',
              habitatId: 'marsh_swamp',
              level: BLOODMOON_LEVEL,
              timeGate: 'night',
              rarity: 'very_rare',
            },
            {
              speciesId: bloodmoonEntry.speciesId,
              formKey: bloodmoonEntry.formKey,
              zoneId: primary.zoneId,
              habitatId: primary.habitatId,
              level: primary.level,
              timeGate: primary.timeGate,
              rarity: primary.rarity,
            },
          ),
        );
      }
    }
  }

  // Glasshouse exhibits are separate venue records, never wild appearances.
  const exhibitIds = Object.keys(exhibitRecords).sort(compareRecordIds);
  if (exhibitIds.length !== EXPECTED_GLASSHOUSE_COUNT) {
    issues.push(
      validationIssue(
        'ENCOUNTER-COUNT-GLASSHOUSE',
        'design/encounters/glasshouse.json.records',
        `Expected ${EXPECTED_GLASSHOUSE_COUNT} Glasshouse exhibits, found ${exhibitIds.length}.`,
        EXPECTED_GLASSHOUSE_COUNT,
        exhibitIds.length,
      ),
    );
  }
  for (const exhibitId of Object.keys(EXPECTED_GLASSHOUSE_EXHIBITS)) {
    if (exhibitRecords[exhibitId] === undefined) {
      issues.push(
        validationIssue(
          'ENCOUNTER-EXHIBIT',
          'design/encounters/glasshouse.json.records',
          `Required Glasshouse exhibit "${exhibitId}" is missing.`,
          'an eight-exhibit Glasshouse roster',
          exhibitId,
        ),
      );
    }
  }
  for (const exhibitId of exhibitIds) {
    const exhibit = exhibitRecords[exhibitId]!;
    const base =
      exhibitLocations.get(exhibitId) ??
      `design/encounters/glasshouse.json.records.${exhibitId}`;
    const expected = EXPECTED_GLASSHOUSE_EXHIBITS[exhibitId];
    if (expected === undefined) {
      issues.push(
        validationIssue(
          'ENCOUNTER-EXHIBIT',
          `${base}.id`,
          `Glasshouse exhibit "${exhibitId}" is not part of the accepted eight-exhibit roster.`,
          Object.keys(EXPECTED_GLASSHOUSE_EXHIBITS),
          exhibitId,
        ),
      );
    } else {
      if (exhibit.biome !== expected.biome) {
        issues.push(
          validationIssue(
            'ENCOUNTER-EXHIBIT',
            `${base}.biome`,
            `Glasshouse exhibit "${exhibitId}" must use biome "${expected.biome}".`,
            expected.biome,
            exhibit.biome,
          ),
        );
      }
      if (exhibit.level !== expected.level) {
        issues.push(
          validationIssue(
            'ENCOUNTER-EXHIBIT',
            `${base}.level`,
            `Glasshouse exhibit "${exhibitId}" must use fixed level ${expected.level}.`,
            expected.level,
            exhibit.level,
          ),
        );
      }
    }
    const species = speciesRecords[exhibit.speciesId];
    if (species === undefined) {
      issues.push(
        validationIssue(
          'ENCOUNTER-EXHIBIT',
          `${base}.speciesId`,
          `Glasshouse exhibit "${exhibitId}" references unknown species "${exhibit.speciesId}".`,
          'an admitted species id',
          exhibit.speciesId,
        ),
      );
    } else {
      if (species.isLegendary || species.isMythical) {
        issues.push(
          validationIssue(
            'ENCOUNTER-EXHIBIT',
            `${base}.speciesId`,
            `Glasshouse exhibit "${exhibitId}" must not be a unique Legendary/Mythical species.`,
            'a non-unique species',
            exhibit.speciesId,
          ),
        );
      }
      if (
        !wildEntryIds.some(
          (entryId) => wildEntryRecords[entryId]!.speciesId === exhibit.speciesId,
        )
      ) {
        issues.push(
          validationIssue(
            'ENCOUNTER-EXHIBIT',
            `${base}.speciesId`,
            `Glasshouse exhibit "${exhibitId}" must also have a standard wild route.`,
            'a species with a wild entry',
            exhibit.speciesId,
          ),
        );
      }
    }
  }
  if (zoneRecords['glasshouse'] !== undefined || zoneRecords['the-glasshouse'] !== undefined) {
    issues.push(
      validationIssue(
        'ENCOUNTER-EXHIBIT',
        'design/encounters',
        'The Glasshouse is a curated venue, not a wild encounter zone.',
        'no Glasshouse zone',
        'a Glasshouse zone',
      ),
    );
  }

  // Game-owned appearance ids map back to the research appearance ids.
  if (design.crosswalk) {
    const crosswalkRecords = design.crosswalk.records;
    if (crosswalkRecords.length !== EXPECTED_CROSSWALK_COUNT) {
      issues.push(
        validationIssue(
          'ENCOUNTER-COUNT-APPEARANCE-CROSSWALK',
          'crosswalk/zone-appearances.json.records',
          `Expected ${EXPECTED_CROSSWALK_COUNT} appearance crosswalk rows, found ${crosswalkRecords.length}.`,
          EXPECTED_CROSSWALK_COUNT,
          crosswalkRecords.length,
        ),
      );
    }
    const seenAppearances = new Set<string>();
    const seenResearchIds = new Set<string>();
    crosswalkRecords.forEach((record, index) => {
      const base = `crosswalk/zone-appearances.json.records[${index}]`;
      if (seenAppearances.has(record.appearanceId)) {
        issues.push(
          validationIssue(
            'ENCOUNTER-APPEARANCE-CROSSWALK',
            `${base}.appearanceId`,
            `Duplicate appearance crosswalk row for "${record.appearanceId}".`,
            'one row per appearance',
            record.appearanceId,
          ),
        );
      }
      seenAppearances.add(record.appearanceId);
      if (seenResearchIds.has(record.researchAppearanceId)) {
        issues.push(
          validationIssue(
            'ENCOUNTER-APPEARANCE-CROSSWALK',
            `${base}.researchAppearanceId`,
            `Duplicate research appearance id "${record.researchAppearanceId}".`,
            'one row per research appearance id',
            record.researchAppearanceId,
          ),
        );
      }
      seenResearchIds.add(record.researchAppearanceId);
      const appearance = appearanceRecords[record.appearanceId];
      if (appearance === undefined) {
        issues.push(
          validationIssue(
            'ENCOUNTER-APPEARANCE-CROSSWALK',
            `${base}.appearanceId`,
            `Crosswalk row references unknown appearance "${record.appearanceId}".`,
            'a zone appearance id',
            record.appearanceId,
          ),
        );
        return;
      }
      const zone = zoneRecords[appearance.zoneId];
      if (zone) {
        const expectedResearchId = `${appearance.entryId}@${zone.name}:${appearance.placement}`;
        if (record.researchAppearanceId !== expectedResearchId) {
          issues.push(
            validationIssue(
              'ENCOUNTER-APPEARANCE-CROSSWALK',
              `${base}.researchAppearanceId`,
              `Crosswalk row for "${record.appearanceId}" must keep research appearance id "${expectedResearchId}".`,
              expectedResearchId,
              record.researchAppearanceId,
            ),
          );
        }
      }
    });
    for (const appearanceId of appearanceIds) {
      if (!seenAppearances.has(appearanceId)) {
        issues.push(
          validationIssue(
            'ENCOUNTER-APPEARANCE-CROSSWALK',
            'crosswalk/zone-appearances.json.records',
            `Appearance "${appearanceId}" has no research appearance crosswalk row.`,
            'a crosswalk row',
            appearanceId,
          ),
        );
      }
    }
  }
}
