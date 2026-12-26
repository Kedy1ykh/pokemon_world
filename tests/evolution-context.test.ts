import { describe, expect, it } from 'vitest';
import {
  createBattle,
  syncBattlePartyToSnapshot,
  type BattleOutcome,
} from '@pokeworld/core';
import { evolutionBattleFacts } from '@pokeworld/application';
import {
  battleSideFromInstances,
  buildGameBattleContent,
  gameInstance,
  gameSnapshot,
  testGameContent,
} from './support/game-content';
import {
  constantRng,
  makeBattleInit,
  makeCombatant,
  makeSide,
} from './support/battle-fixtures';

function battleFor() {
  const content = testGameContent();
  const battleContent = buildGameBattleContent(undefined, content);
  const member = gameInstance(content, {
    id: 'member',
    speciesId: 'species-a',
    level: 6,
    evolutionCounters: { recoilDamage: 10, partySteps: 0 },
  });
  const bench = gameInstance(content, {
    id: 'bench',
    speciesId: 'species-c',
    level: 6,
  });
  const created = createBattle(
    makeBattleInit({
      kind: 'wild',
      player: battleSideFromInstances([member, bench], battleContent),
      opponent: makeSide([
        makeCombatant({
          instanceId: 'opponent-1',
          speciesId: 'species-b',
          level: 5,
          abilityId: 'ability-a',
          natureId: 'adamant',
          moves: [{ moveId: 'move-a' }],
        }),
      ]),
    }),
    battleContent,
    constantRng(1),
  );
  return { content, member, bench, state: created.state };
}

function outcome(defeated: number): BattleOutcome {
  return {
    kind: 'victory',
    winner: 'player',
    uniqueRetreat: false,
    turns: 1,
    trainerName: null,
    prizeMoney: 0,
    highestOpponentLevel: 5,
    defeatedOpponents: Array.from({ length: defeated }, (_, index) => ({
      instanceId: `defeated-${index}`,
      speciesId: 'species-g',
      formKey: 'species-g',
      level: 5,
      baseExperience: 100,
    })),
    playerParticipants: ['member'],
    capture: null,
  };
}

describe('production evolution battle facts', () => {
  it('derives single-hit, critical, and defeated-species facts from the settled battle', () => {
    const { state } = battleFor();
    state.player.party[0]!.maxHitTaken = 60;
    state.player.party[0]!.criticalHitsLanded = 3;
    state.player.party[1]!.maxHitTaken = 49;
    state.player.party[1]!.criticalHitsLanded = 1;
    expect(
      evolutionBattleFacts(
        state,
        outcome(2),
        'wayfarer',
        'written-stair',
      ),
    ).toEqual({
      damageTakenByInstance: {
        member: {
          zoneId: 'wayfarer',
          site: 'written-stair',
          amount: 60,
        },
        bench: {
          zoneId: 'wayfarer',
          site: 'written-stair',
          amount: 49,
        },
      },
      criticalHitsByInstance: { member: 3, bench: 1 },
      defeatedSpeciesCounts: { 'species-g': 2 },
    });
    expect(evolutionBattleFacts(state, outcome(0), null, null)).toEqual({
      criticalHitsByInstance: { member: 3, bench: 1 },
    });
  });

  it('persists battle recoil into the instance evolution counters on sync', () => {
    const { member, state } = battleFor();
    state.player.party[0]!.recoilDamageTaken = 42;
    const synced = syncBattlePartyToSnapshot(
      gameSnapshot({ party: [member] }),
      state,
    );
    expect(synced.party.instances[0]!.evolutionCounters.recoilDamage).toBe(52);
  });
});
