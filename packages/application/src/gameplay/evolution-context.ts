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
 * Battle facts that the accepted evolution conditions read. Party-wide maxima
 * are used because the condition context is shared by every offer from one
 * settled battle; the evolving member's conditions decide which facts matter.
 */
export function evolutionBattleFacts(
  battleState: Pick<BattleState, 'player'>,
  outcome: Pick<BattleOutcome, 'defeatedOpponents'>,
  zoneId: string | null,
  siteId: string | null,
): EvolutionBattleFacts | undefined {
  const maxHitTaken = Math.max(
    0,
    ...battleState.player.party.map((member) => member.maxHitTaken ?? 0),
  );
  const criticalHitsInOneBattle = Math.max(
    0,
    ...battleState.player.party.map(
      (member) => member.criticalHitsLanded ?? 0,
    ),
  );
  const defeatedSpeciesCounts: Record<string, number> = {};
  for (const opponent of outcome.defeatedOpponents) {
    defeatedSpeciesCounts[opponent.speciesId] =
      (defeatedSpeciesCounts[opponent.speciesId] ?? 0) + 1;
  }
  const facts: EvolutionBattleFacts = {
    ...(maxHitTaken > 0 && zoneId !== null && siteId !== null
      ? {
          damageTaken: {
            zoneId,
            site: siteId,
            amount: maxHitTaken,
          },
        }
      : {}),
    ...(criticalHitsInOneBattle > 0 ? { criticalHitsInOneBattle } : {}),
    ...(Object.keys(defeatedSpeciesCounts).length > 0
      ? { defeatedSpeciesCounts }
      : {}),
  };
  return Object.keys(facts).length === 0 ? undefined : facts;
}
