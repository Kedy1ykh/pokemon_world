/**
 * The eight accepted #29 battle-stage environment archetypes and the T0
 * backdrop asset slot each one resolves through.  M1 shipped the shared
 * `env:backdrop-battle` (the grassland archetype); M2 delivers the seven
 * remaining archetypes and wires every habitat and zone to one of the eight.
 * The mapping is presentation data, never a rules input: an unknown habitat
 * or zone falls back to the shared grassland stage.
 */
export const BATTLE_BACKDROP_ARCHETYPES = [
  'grassland',
  'forest',
  'cave',
  'water',
  'snow',
  'volcanic',
  'ruins',
  'anomaly',
] as const;
export type BattleBackdropArchetype = (typeof BATTLE_BACKDROP_ARCHETYPES)[number];

/** Archetype to the manifest asset id owned by the asset pack. */
export const BATTLE_BACKDROP_ASSET_IDS: Readonly<
  Record<BattleBackdropArchetype, string>
> = {
  grassland: 'env:backdrop-battle',
  forest: 'env:backdrop-forest',
  cave: 'env:backdrop-cave',
  water: 'env:backdrop-water',
  snow: 'env:backdrop-snow',
  volcanic: 'env:backdrop-volcanic',
  ruins: 'env:backdrop-ruins',
  anomaly: 'env:backdrop-anomaly',
};

/** Every authored habitat id maps to one shared environment archetype. */
export const HABITAT_BACKDROP_ARCHETYPES: Readonly<
  Record<string, BattleBackdropArchetype>
> = {
  cave_cavern_crystal_magnetic: 'cave',
  cave_water_underground_lake: 'cave',
  cemetery_haunted_site: 'ruins',
  coast_beach: 'water',
  coral_reef_seafloor: 'water',
  desert_dunes_oasis: 'volcanic',
  dream_psychic_otherworld: 'anomaly',
  flower_meadow_orchard_farmland: 'grassland',
  forest: 'forest',
  grassland_prairie_savanna: 'grassland',
  industrial_power_factory_sewer_rail: 'ruins',
  jungle_rainforest_bamboo: 'forest',
  lake_pond: 'water',
  marsh_swamp: 'forest',
  mountain_highlands_canyon_badlands: 'cave',
  ocean_open_sea: 'water',
  river_waterfall: 'water',
  ruins_ancient_sites: 'ruins',
  sacred_grove_ancient_tree: 'forest',
  sky_peak_cloud_space: 'anomaly',
  snowfield_glacier_frozen_lake: 'snow',
  time_space_anomalies: 'anomaly',
  town_city_port_market: 'grassland',
  ultra_space_wormhole_alien_world: 'anomaly',
  underground_deep: 'cave',
  volcano_ash_hot_springs: 'volcanic',
  wasteland_mine_quarry: 'cave',
};

/**
 * Zone to the single archetype its trainer and unique battles use.  Wild
 * battles follow the spawn's authored habitat so one zone can still show
 * more than one environment.
 */
export const ZONE_BACKDROP_ARCHETYPES: Readonly<
  Record<string, BattleBackdropArchetype>
> = {
  canopy: 'forest',
  'cinder-caldera': 'volcanic',
  cinderworks: 'volcanic',
  deepreach: 'cave',
  frostveil: 'snow',
  glimmerwood: 'forest',
  harborline: 'water',
  hearthplain: 'grassland',
  mirewood: 'water',
  seam: 'anomaly',
  skyreach: 'anomaly',
  spireward: 'cave',
  sunscar: 'volcanic',
  tideglass: 'water',
  wayfarer: 'ruins',
};

/** The Glasshouse exhibits reuse the same archetypes by authored biome. */
export const GLASSHOUSE_BIOME_BACKDROP_ARCHETYPES: Readonly<
  Record<string, BattleBackdropArchetype>
> = {
  savanna: 'grassland',
  coastal: 'water',
  canyon: 'cave',
  polar: 'snow',
};

export function backdropArchetypeForHabitat(
  habitatId: string | null | undefined,
): BattleBackdropArchetype {
  if (habitatId === null || habitatId === undefined) return 'grassland';
  return HABITAT_BACKDROP_ARCHETYPES[habitatId] ?? 'grassland';
}

export function backdropArchetypeForZone(
  zoneId: string | null | undefined,
): BattleBackdropArchetype {
  if (zoneId === null || zoneId === undefined) return 'grassland';
  return ZONE_BACKDROP_ARCHETYPES[zoneId] ?? 'grassland';
}

export function backdropArchetypeForBiome(
  biome: string | null | undefined,
): BattleBackdropArchetype {
  if (biome === null || biome === undefined) return 'grassland';
  return GLASSHOUSE_BIOME_BACKDROP_ARCHETYPES[biome] ?? 'grassland';
}

export function battleBackdropAssetId(
  archetype: BattleBackdropArchetype,
): string {
  return BATTLE_BACKDROP_ASSET_IDS[archetype];
}
