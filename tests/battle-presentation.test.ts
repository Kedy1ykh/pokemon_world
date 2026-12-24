import { describe, expect, it } from 'vitest';
import {
  BATTLE_ARCHETYPES,
  BATTLE_ARCHETYPE_SFX,
  BATTLE_TIMING,
  archetypeDurationMs,
  buildBattleBeats,
  buildProgressBeats,
  moveArchetype,
} from '@pokeworld/application';
import {
  BATTLE_EVENT_FEEDBACK,
  createBattle,
  eventFeedback,
  type BattleEvent,
} from '@pokeworld/core';
import { buildGameBattleContent } from './support/game-content';
import {
  constantRng,
  makeBattleInit,
  makeCombatant,
  makeSide,
} from './support/battle-fixtures';

const content = buildGameBattleContent();
const init = makeBattleInit({
  player: makeSide([
    makeCombatant({
      instanceId: 'player-1',
      speciesId: 'species-a',
      level: 5,
      abilityId: 'ability-a',
      natureId: 'adamant',
      moves: [{ moveId: 'move-a' }],
    }),
  ]),
  opponent: makeSide([
    makeCombatant({
      instanceId: 'opponent-1',
      speciesId: 'species-g',
      level: 5,
      abilityId: 'ability-a',
      natureId: 'adamant',
      moves: [{ moveId: 'move-a' }],
    }),
  ]),
});
const state = createBattle(init, content, constantRng(1)).state;

describe('battle archetype and timing tables', () => {
  it('defines all 16 shared archetypes with one shared SFX slot each', () => {
    expect(BATTLE_ARCHETYPES).toHaveLength(16);
    for (const archetype of BATTLE_ARCHETYPES) {
      expect(BATTLE_ARCHETYPE_SFX[archetype]).toBe(`sfx:battle-${archetype}`);
    }
  });

  it('uses the #29 default and reduced-motion timings', () => {
    expect(BATTLE_TIMING.strike.defaultMs).toBe(400);
    expect(BATTLE_TIMING.projectile.defaultMs).toBe(350);
    expect(BATTLE_TIMING.pivot.defaultMs).toBe(450);
    expect(BATTLE_TIMING.beam.defaultMs).toBe(600);
    expect(BATTLE_TIMING.burst.defaultMs).toBe(500);
    expect(BATTLE_TIMING.oneShot.defaultMs).toBe(700);
    expect(BATTLE_TIMING.revive.defaultMs).toBe(600);
    expect(BATTLE_TIMING.vanish.defaultMs).toBe(400);
    expect(BATTLE_TIMING.faint.defaultMs).toBe(500);
    expect(BATTLE_TIMING.catchThrow.defaultMs).toBe(500);
    expect(BATTLE_TIMING.catchShake.defaultMs).toBe(450);
    for (const archetype of BATTLE_ARCHETYPES) {
      expect(archetypeDurationMs(archetype, false)).toBeGreaterThan(0);
      expect(archetypeDurationMs(archetype, true)).toBe(0);
    }
    expect(archetypeDurationMs('flurry', false, 3)).toBe(3 * 120 + 150);
    expect(archetypeDurationMs('counter', false)).toBe(600);
  });

  it('maps every event kind to at least one feedback channel', () => {
    for (const feedback of Object.values(BATTLE_EVENT_FEEDBACK)) {
      expect(feedback.channels.length).toBeGreaterThan(0);
    }
    expect(eventFeedback({ kind: 'damage' } as BattleEvent).channels).toEqual([
      'readout',
    ]);
  });
});

describe('battle beat stream', () => {
  const context = { state, content, reducedMotion: false };

  it('narrates a move beat with its message, archetype, and sound cues', () => {
    const move = content.moves['move-a']!;
    const archetype = moveArchetype(move);
    const beats = buildBattleBeats(
      [
        {
          kind: 'move-used',
          side: 'player',
          moveId: 'move-a',
          moveName: move.name,
          message: 'Species A used Move A!',
        },
      ],
      context,
    );
    expect(beats).toHaveLength(1);
    expect(beats[0]).toMatchObject({
      kind: 'move-used',
      message: 'Species A used Move A!',
      speaker: 'battle',
    });
    expect(beats[0]!.animation).toMatchObject({
      kind: 'archetype',
      archetype,
      durationMs: archetypeDurationMs(archetype, false),
    });
    expect(beats[0]!.cues).toEqual(
      expect.arrayContaining([
        { kind: 'sfx', id: BATTLE_ARCHETYPE_SFX[archetype], atMs: 0 },
        {
          kind: 'sfx',
          id: 'sfx:hit',
          atMs: beats[0]!.animation!.durationMs,
        },
      ]),
    );
  });

  it('keeps messages and animations for every event kind from the feedback table', () => {
    const events: BattleEvent[] = [
      { kind: 'damage', side: 'opponent', amount: 5, remainingHp: 5, maxHp: 10, source: 'move' },
      { kind: 'pp-spent', side: 'player', moveId: 'move-a', pp: 1, maxPp: 10 },
      { kind: 'catch-shakes', shakes: 3, checks: [true, true, false] },
      { kind: 'faint', side: 'opponent', name: 'Species G', message: 'Species G fainted!' },
    ];
    const beats = buildBattleBeats(events, context);
    expect(beats).toHaveLength(4);
    expect(beats[0]).toMatchObject({ message: null, holdMs: 400 });
    expect(beats[1]).toMatchObject({ message: null, holdMs: 0 });
    expect(beats[2]!.animation).toMatchObject({
      kind: 'ball-shake',
      shakes: 3,
      durationMs: 3 * 450,
    });
    expect(beats[2]!.cues).toHaveLength(3);
    expect(beats[3]).toMatchObject({
      message: 'Species G fainted!',
      holdMs: 0,
    });
    expect(beats[3]!.animation).toMatchObject({ kind: 'faint', durationMs: 500 });
  });

  it('cuts animation durations and hidden motion under reduced motion', () => {
    const beats = buildBattleBeats(
      [
        {
          kind: 'wild-appeared',
          speciesId: 'species-g',
          speciesName: 'Species G',
          formKey: 'species-g',
          message: 'A wild Species G appeared!',
        },
        {
          kind: 'move-used',
          side: 'player',
          moveId: 'move-a',
          moveName: 'Move A',
          message: 'Species A used Move A!',
        },
        {
          kind: 'damage',
          side: 'opponent',
          amount: 5,
          remainingHp: 5,
          maxHp: 10,
          source: 'move',
        },
      ],
      { state, content, reducedMotion: true },
    );
    expect(beats[0]!.animation).toMatchObject({ kind: 'encounter', durationMs: 0 });
    expect(beats[1]!.animation).toMatchObject({ durationMs: 0 });
    expect(beats[2]!.holdMs).toBe(0);
  });

  it('narrates progression lines under the Progress label with the level-up cue', () => {
    const beats = buildProgressBeats([
      {
        kind: 'level-up',
        message: 'Species A grew to Lv. 6!',
        instanceId: 'player-1',
        level: 6,
      },
      {
        kind: 'move-learned',
        message: 'Species A learned Move B!',
        instanceId: 'player-1',
        moveId: 'move-b',
      },
    ]);
    expect(beats.map((beat) => beat.speaker)).toEqual(['progress', 'progress']);
    expect(beats[0]!.cues).toEqual([
      { kind: 'sfx', id: 'sfx:level-up', atMs: 0 },
    ]);
    expect(beats[1]!.message).toBe('Species A learned Move B!');
  });
});
