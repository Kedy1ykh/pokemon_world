import {
  interactionLabel,
  interactionTarget,
  type MapPlayerPosition,
  type TimePhase,
} from '@pokeworld/core';
import type { AppState } from '../state/app-state';
import type { WorldCatalog } from '../world/catalog';

/**
 * What the overworld HUD and scene need: the active map, the player, and the
 * presentation facts derived from content and the saved time phase. Weather
 * is derived from the zone's deterministic cycle; it is never stored.
 */
export interface WorldPresentation {
  readonly mapId: string;
  readonly mapName: string;
  readonly zoneId: string;
  readonly zoneName: string;
  readonly levelBand: { readonly min: number; readonly max: number } | null;
  readonly timePhase: TimePhase;
  readonly weather: string;
  readonly player: MapPlayerPosition;
  /** The label of the object the player faces, when one is interactable. */
  readonly prompt: string | null;
}

export function selectWorldPresentation(
  state: AppState,
  catalog: WorldCatalog,
): WorldPresentation | null {
  const world = state.world;
  if (world === null || state.save === null) return null;
  const zone = catalog.zonesById[world.zoneId];
  const timePhase = state.save.time.phase;
  const faced = interactionTarget(
    world.map,
    world.player,
    new Set(state.save.flags),
  );
  return {
    mapId: world.mapId,
    mapName: world.map.name,
    zoneId: world.zoneId,
    zoneName: zone?.name ?? world.zoneId,
    levelBand: zone?.levelBand ?? null,
    timePhase,
    weather: zone?.weatherCycle[timePhase] ?? 'clear',
    player: world.player,
    // The prompt follows the faced tile; pressing Interact only commits the
    // chosen target for later dialogue/service tickets.
    prompt:
      state.interaction?.label ??
      (faced === null ? null : interactionLabel(faced)),
  };
}

/** Zone name and level band HUD text, e.g. `Hearthplain  Lv 5–10`. */
export function selectZoneLabel(
  presentation: WorldPresentation,
): string {
  if (presentation.levelBand === null) return presentation.zoneName;
  return `${presentation.zoneName}  Lv ${presentation.levelBand.min}–${presentation.levelBand.max}`;
}

/** Authored field-music cue for the current zone, or null when none is known. */
export function selectFieldMusicId(
  state: AppState,
  catalog: Pick<WorldCatalog, 'zonesById'>,
): string | null {
  const zoneId = state.world?.zoneId ?? state.save?.location?.zoneId ?? null;
  if (zoneId === null) return null;
  return catalog.zonesById[zoneId]?.fieldMusicId ?? null;
}

/**
 * World music for the current map: settlements and their interiors use the
 * shared town cue, while field maps use the zone's authored field cue.
 */
export function selectWorldMusicId(
  state: AppState,
  catalog: Pick<WorldCatalog, 'zonesById'>,
): string | null {
  const environment = state.world?.map.environment ?? null;
  if (environment === 'town' || environment === 'interior') {
    return 'music:town';
  }
  return selectFieldMusicId(state, catalog);
}

/** The outdoor ambience bed for the current map, or null for interiors. */
export function selectAmbienceId(state: AppState): string | null {
  const environment = state.world?.map.environment ?? null;
  if (environment === 'town') return 'ambience:town';
  if (environment === 'field') return 'ambience:field-outdoor';
  return null;
}

/**
 * The bike/dash capability is one of the fixed core `FIELD_ABILITY_IDS`
 * vocabulary, not slice content. Keeping the check here leaves the scene/UI
 * free of the id while the save still owns the unlocked ability.
 */
export function selectBikeDashUnlocked(state: AppState): boolean {
  return state.save?.world.fieldAbilities.includes('bike-dash') === true;
}
