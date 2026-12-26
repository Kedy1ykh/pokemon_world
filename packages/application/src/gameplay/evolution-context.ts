import {
  zoneWeatherForPhase,
  type BattleOutcome,
  type BattleState,
  type EvolutionBattleFacts,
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

/**
 * Battle facts that the accepted evolution conditions read. Damage-taken and
 * critical-hit facts are keyed by member instance so one party member cannot
 * unlock another's evolution; defeated-species counts stay party-wide.
 */
export function evolutionBattleFacts(
  battleState: Pick<BattleState, 'player'>,
  outcome: Pick<BattleOutcome, 'defeatedOpponents'>,
  zoneId: string | null,
  siteId: string | null,
): EvolutionBattleFacts | undefined {
  const damageTakenByInstance: Record<
    string,
    { zoneId: string; site: string; amount: number }
  > = {};
  const criticalHitsByInstance: Record<string, number> = {};
  for (const member of battleState.player.party) {
    const maxHitTaken = member.maxHitTaken ?? 0;
    if (maxHitTaken > 0 && zoneId !== null && siteId !== null) {
      damageTakenByInstance[member.instanceId] = {
        zoneId,
        site: siteId,
        amount: maxHitTaken,
      };
    }
    const criticalHits = member.criticalHitsLanded ?? 0;
    if (criticalHits > 0) {
      criticalHitsByInstance[member.instanceId] = criticalHits;
    }
  }
  const defeatedSpeciesCounts: Record<string, number> = {};
  for (const opponent of outcome.defeatedOpponents) {
    defeatedSpeciesCounts[opponent.speciesId] =
      (defeatedSpeciesCounts[opponent.speciesId] ?? 0) + 1;
  }
  const facts: EvolutionBattleFacts = {
    ...(Object.keys(damageTakenByInstance).length > 0
      ? { damageTakenByInstance }
      : {}),
    ...(Object.keys(criticalHitsByInstance).length > 0
      ? { criticalHitsByInstance }
      : {}),
    ...(Object.keys(defeatedSpeciesCounts).length > 0
      ? { defeatedSpeciesCounts }
      : {}),
  };
  return Object.keys(facts).length === 0 ? undefined : facts;
}
