import type {
  BattleBackdropArchetype,
  HabitatRecord,
  ZoneRecord,
} from '@pokeworld/core';

/**
 * Presentation wiring for the #29 battle-stage environment archetypes. The
 * archetype itself is authored on each habitat and zone record; this layer
 * only maps the archetype to the T0 backdrop asset slot and defaults an
 * un-authored record to the shared grassland stage.
 */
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

export function battleBackdropAssetId(
  archetype: BattleBackdropArchetype,
): string {
  return BATTLE_BACKDROP_ASSET_IDS[archetype];
}

function authoredBackdrop(
  backdrop: BattleBackdropArchetype | undefined,
): BattleBackdropArchetype {
  return backdrop ?? 'grassland';
}

export function backdropArchetypeForHabitat(
  habitat: Pick<HabitatRecord, 'battleBackdrop'> | undefined,
): BattleBackdropArchetype {
  return authoredBackdrop(habitat?.battleBackdrop);
}

export function backdropArchetypeForZone(
  zone: Pick<ZoneRecord, 'battleBackdrop'> | undefined,
): BattleBackdropArchetype {
  return authoredBackdrop(zone?.battleBackdrop);
}
