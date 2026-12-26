import {
  zoneWeatherForPhase,
  type EvolutionContext,
} from '@pokeworld/core';
import type { AppState } from '../state/app-state';
import type { WorldCatalog } from '../world/catalog';

/**
 * The evolution facts a field action can derive from playable state: the
 * current zone, the saved time phase, and that zone's deterministic weather.
 * Battle-only facts are supplied by the battle-end pipeline instead.
 */
export function currentEvolutionContext(
  state: AppState,
  world?: Pick<WorldCatalog, 'zonesById'>,
): EvolutionContext {
  const zoneId = state.world?.zoneId ?? state.save?.location?.zoneId ?? null;
  const timePhase = state.save?.time.phase;
  const zone =
    zoneId === null || world === undefined
      ? undefined
      : world.zonesById[zoneId];
  return {
    ...(zoneId === null ? {} : { zoneId }),
    ...(timePhase === undefined ? {} : { timePhase }),
    ...(zone === undefined || timePhase === undefined
      ? {}
      : { weatherState: zoneWeatherForPhase(zone, timePhase) }),
  };
}
