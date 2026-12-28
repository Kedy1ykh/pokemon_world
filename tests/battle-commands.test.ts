import { describe, expect, it } from 'vitest';
import {
  createInitialAppState,
  handleAppCommand,
  type AppState,
  type BattleRuntimeState,
} from '@pokeworld/application';
import {
  createBattle,
  type BattleState,
  type SaveSnapshot,
} from '@pokeworld/core';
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
import {
  TEST_ZONE,
  testWorld,
  testWorldRuntime,
} from './support/world-fixtures';

const content = testGameContent();
const world = testWorld();
const battleContent = buildGameBattleContent(undefined, content);
const instance = gameInstance(content, {
  id: 'player-1',
  speciesId: 'species-a',
  level: 5,
  moves: [{ moveId: 'move-a' }],
});
const snapshot: SaveSnapshot = gameSnapshot({
  party: [instance],
  bag: {
    items: [{ itemId: 'poke-ball', quantity: 1 }],
    keyItems: [],
    tms: [],
  },
});

function stateWith(
  kind: 'wild' | 'unique' | 'trainer',
  phase: BattleState['phase'],
): { state: AppState; battle: BattleRuntimeState } {
  const created = createBattle(
    makeBattleInit({
      kind,
      player: battleSideFromInstances([instance], battleContent),
      opponent: makeSide(
        [
          makeCombatant({
            instanceId: 'opponent-1',
            speciesId: 'species-b',
            level: 5,
            abilityId: 'ability-a',
            natureId: 'adamant',
            moves: [{ moveId: 'move-a' }],
          }),
        ],
        kind === 'trainer'
          ? { trainerName: 'Trainer', trainerKind: 'regular' }
          : {},
      ),
    }),
    battleContent,
    constantRng(1),
  );
  const battle: BattleRuntimeState = {
    battleId: 'battle-1',
    kind,
    spawnId: 'wild-1',
    backdrop: 'grassland',
    opponentSpeciesId: 'species-b',
    opponentFormKey: 'species-b',
    state: {
      ...created.state,
      phase,
      ...(phase === 'shift-prompt'
        ? { shiftPrompt: { targetPartyIndex: 0, targetName: 'Species A' } }
        : {}),
    },
    beats: [],
    eventId: 1,
    reward: null,
    finished: false,
  };
  const state: AppState = {
    ...createInitialAppState(),
    phase: 'overworld',
    screen: 'overworld',
    activeSlotId: 'slot-1',
    save: snapshot,
    world: testWorldRuntime(),
    battle,
    busy: false,
    blockers: ['battle'],
  };
  return { state, battle };
}

describe('battle command handlers', () => {
  it('offers Run in wild and unique encounters only', () => {
    for (const kind of ['wild', 'unique'] as const) {
      const { state } = stateWith(kind, 'active');
      const outcome = handleAppCommand(
        state,
        { type: 'battle.run' },
        { game: content },
      );
      expect(outcome.effects).toEqual([
        { type: 'battle.act', action: { type: 'run' } },
      ]);
      expect(outcome.state.busy).toBe(true);
    }
    const trainer = stateWith('trainer', 'active');
    const refused = handleAppCommand(
      trainer.state,
      { type: 'battle.run' },
      { game: content },
    );
    expect(refused.effects).toEqual([]);
    expect(refused.state).toBe(trainer.state);
  });

  it('accepts Shift only while the engine waits for a shift decision', () => {
    const active = stateWith('wild', 'active');
    expect(
      handleAppCommand(active.state, { type: 'battle.shift', accept: true }, {
        game: content,
      }).effects,
    ).toEqual([]);
    const prompt = stateWith('wild', 'shift-prompt');
    const accepted = handleAppCommand(
      prompt.state,
      { type: 'battle.shift', accept: true },
      { game: content },
    );
    expect(accepted.effects).toEqual([
      { type: 'battle.act', action: { type: 'shift', accept: true } },
    ]);
    const declined = handleAppCommand(
      prompt.state,
      { type: 'battle.shift', accept: false },
      { game: content },
    );
    expect(declined.effects).toEqual([
      { type: 'battle.act', action: { type: 'shift', accept: false } },
    ]);
  });

  it('refuses ball and move actions with no owned ball or while the engine is not active', () => {
    const active = stateWith('wild', 'active');
    expect(
      handleAppCommand(active.state, { type: 'battle.throwBall', ballId: 'great-ball' }, {
        game: content,
      }).effects,
    ).toEqual([]);
    const priced = handleAppCommand(
      active.state,
      { type: 'battle.throwBall', ballId: 'poke-ball' },
      { game: content },
    );
    expect(priced.effects).toEqual([
      { type: 'battle.act', action: { type: 'catch', ballId: 'poke-ball' } },
    ]);
    const prompt = stateWith('wild', 'shift-prompt');
    expect(
      handleAppCommand(prompt.state, { type: 'battle.useMove', moveId: 'move-a' }, {
        game: content,
      }).effects,
    ).toEqual([]);
  });

  it('closes a battle only after its reward save settled', () => {
    const active = stateWith('wild', 'active');
    expect(
      handleAppCommand(active.state, { type: 'battle.end' }, { game: content })
        .effects,
    ).toEqual([]);
    const finished: AppState = {
      ...active.state,
      battle: {
        ...active.battle,
        finished: true,
        reward: {
          pendingMoveLearn: null,
          lines: [],
          resultBeats: [],
          acquisition: null,
          deferredEvolutionCheck: false,
          leveledInstanceIds: [],
        },
      },
    };
    const closed = handleAppCommand(
      finished,
      { type: 'battle.end' },
      { game: content, world: world.catalog },
    );
    expect(closed.state.battle).toBeNull();
    expect(closed.state.blockers).not.toContain('battle');
    expect(closed.effects).toEqual([
      { type: 'audio.playMusic', assetId: 'music:town' },
    ]);
  });

  it('derives post-battle field music from the zone record for a field map', () => {
    const active = stateWith('wild', 'active');
    const finished: AppState = {
      ...active.state,
      world: {
        ...active.state.world!,
        map: { ...active.state.world!.map, environment: 'field' },
      },
      battle: {
        ...active.battle,
        finished: true,
        reward: {
          pendingMoveLearn: null,
          lines: [],
          resultBeats: [],
          acquisition: null,
          deferredEvolutionCheck: false,
          leveledInstanceIds: [],
        },
      },
    };
    const customWorld = {
      ...world.catalog,
      zonesById: {
        ...world.catalog.zonesById,
        [TEST_ZONE.id]: { ...TEST_ZONE, fieldMusicId: 'music:town' },
      },
    };
    const closed = handleAppCommand(
      finished,
      { type: 'battle.end' },
      { game: content, world: customWorld },
    );
    expect(closed.effects).toEqual([
      { type: 'audio.playMusic', assetId: 'music:town' },
    ]);
  });
});
