import {
  activeLeadInstance,
  interactionLabel,
  interactionTarget,
  type MapPlayerPosition,
  type TimePhase,
} from '@pokeworld/core';
import type { AppState } from '../state/app-state';
import type { WorldCatalog } from '../world/catalog';

/**
 * True while the player has unblocked free control of the overworld. Shared
 * by the input/surface gate and the contextual tutorial runtime so both agree
 * on when a prompt or key press may act.
 */
export function selectOverworldFreeControl(state: AppState): boolean {
  return (
    !state.busy &&
    state.phase === 'overworld' &&
    state.screen === 'overworld' &&
    state.world !== null &&
    !state.world.transitioning &&
    state.dialogue === null &&
    state.battle === null &&
    state.evolution === null &&
    state.progressBox === null &&
    state.blockers.length === 0 &&
    !state.messageLog.open
  );
}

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
  /** The follower shown in free walk (derived from the saved party), or null. */
  readonly follower: FollowerActor | null;
}

/** Why the presentational follower is hidden during an overworld state. */
export type FollowerHideReason =
  | 'battle'
  | 'menu'
  | 'cutscene'
  | 'scripted'
  | 'traversal'
  | 'transition'
  | 'not-in-world';

/**
 * The follower projection: the saved active lead plus whether free-walk
 * control currently shows it. Nothing here is stored; it is recomputed from
 * the party and the transient app state.
 */
export interface FollowerView {
  readonly instanceId: string;
  readonly speciesId: string;
  readonly formKey: string;
  readonly visible: boolean;
  readonly hiddenReason: FollowerHideReason | null;
}

/** The follower actor the scene draws while free walk is active. */
export interface FollowerActor {
  readonly instanceId: string;
  readonly speciesId: string;
  readonly formKey: string;
}

function followerHideReason(state: AppState): FollowerHideReason | null {
  const world = state.world;
  if (state.phase !== 'overworld' || world === null) return 'not-in-world';
  if (state.battle !== null || state.blockers.includes('battle')) {
    return 'battle';
  }
  if (state.blockers.includes('cutscene')) return 'cutscene';
  if (
    state.blockers.includes('scripted') ||
    state.evolution !== null ||
    state.progressBox !== null
  ) {
    return 'scripted';
  }
  // Full-screen menus and the message log cover the overworld. An ordinary
  // dialogue box does not: the follower stays standing while it is open.
  if (
    state.screen !== 'overworld' ||
    state.menuStack.length > 0 ||
    state.messageLog.open
  ) {
    return 'menu';
  }
  if (world.transitioning) return 'transition';
  if (
    world.traversal !== undefined &&
    world.traversal !== null &&
    world.traversal !== 'bike-dash'
  ) {
    return 'traversal';
  }
  return null;
}

/**
 * The follower's full derivation: the saved active lead plus whether the
 * current overworld state shows it. Null when there is no save or no healthy
 * party member (including a starter-pending save).
 */
export function selectFollowerView(state: AppState): FollowerView | null {
  const instances = state.save?.party.instances ?? [];
  const lead = activeLeadInstance(instances);
  if (lead === null) return null;
  const hiddenReason = followerHideReason(state);
  return {
    instanceId: lead.id,
    speciesId: lead.speciesId,
    formKey: lead.formKey,
    visible: hiddenReason === null,
    hiddenReason,
  };
}

/**
 * The follower shown during free walk: the active lead of the saved party, or
 * null when there is no healthy member or the follower is hidden by battle,
 * full-screen menus, authored cutscenes/scripted beats, a transition, or
 * field-ability traversal. Nothing is stored separately.
 */
export function selectFollower(state: AppState): FollowerActor | null {
  const view = selectFollowerView(state);
  if (view === null || !view.visible) return null;
  return {
    instanceId: view.instanceId,
    speciesId: view.speciesId,
    formKey: view.formKey,
  };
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
    follower: selectFollower(state),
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
