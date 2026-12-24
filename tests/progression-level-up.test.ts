import { describe, expect, it } from 'vitest';
import {
  applyBattleRewards,
  forgetMove,
  moveReminderMoveIds,
  type BattleOutcome,
  type MoveLearnDecision,
} from '@pokeworld/core';
import {
  gameInstance,
  gameSnapshot,
  testGameContent,
  withFormLearnset,
} from './support/game-content';

function victory(
  defeated: readonly { baseExperience: number; level: number }[],
  participants: readonly string[],
  extra: Partial<BattleOutcome> = {},
): BattleOutcome {
  return {
    kind: 'victory',
    winner: 'player',
    uniqueRetreat: false,
    turns: 1,
    trainerName: null,
    prizeMoney: 0,
    highestOpponentLevel: defeated.reduce(
      (highest, opponent) => Math.max(highest, opponent.level),
      0,
    ),
    defeatedOpponents: defeated.map((opponent, index) => ({
      instanceId: `opponent-${index + 1}`,
      speciesId: 'species-a',
      formKey: 'species-a',
      level: opponent.level,
      baseExperience: opponent.baseExperience,
    })),
    playerParticipants: participants,
    capture: null,
    ...extra,
  };
}

function captureOutcome(
  targetLevel: number,
  participants: readonly string[],
): BattleOutcome {
  return {
    kind: 'captured',
    winner: 'player',
    uniqueRetreat: false,
    turns: 1,
    trainerName: null,
    prizeMoney: 0,
    highestOpponentLevel: targetLevel,
    defeatedOpponents: [],
    playerParticipants: participants,
    capture: {
      ballId: 'poke-ball',
      targetInstanceId: 'wild-1',
      targetSpeciesId: 'species-d',
      caught: true,
      critical: false,
      shakes: 3,
      checks: [true, true, true],
      catchRate: 255,
      shakeThreshold: 65536,
      criticalThreshold: 0,
      ballMultiplier: 1,
      ballGuaranteed: false,
      consumed: true,
    },
  };
}

describe('battle experience and Exp. Share', () => {
  it('gives participants 100%, other conscious party members 50%, and fainted none', () => {
    const content = testGameContent();
    const participant = gameInstance(content, {
      id: 'participant',
      speciesId: 'species-a',
      level: 20,
      moves: [{ moveId: 'move-a' }],
    });
    const bystander = gameInstance(content, {
      id: 'bystander',
      speciesId: 'species-b',
      level: 20,
      moves: [{ moveId: 'move-a' }],
    });
    const fainted = gameInstance(content, {
      id: 'fainted',
      speciesId: 'species-c',
      level: 20,
      currentHp: 0,
      moves: [{ moveId: 'move-a' }],
    });
    const snapshot = gameSnapshot({
      party: [participant, bystander, fainted],
    });
    const result = applyBattleRewards({
      snapshot,
      outcome: victory(
        [{ baseExperience: 10, level: 5 }],
        ['participant'],
      ),
      content: content.progression,
    });
    const byId = new Map(
      result.snapshot.party.instances.map((instance) => [instance.id, instance]),
    );
    expect(byId.get('participant')!.experience).toBe(
      participant.experience + 10,
    );
    expect(byId.get('bystander')!.experience).toBe(
      bystander.experience + 5,
    );
    expect(byId.get('fainted')!.experience).toBe(fainted.experience);
    expect(result.done).toBe(true);
  });

  it('applies the Gen IX trainer multiplier before the Exp. Share split', () => {
    const content = testGameContent();
    const participant = gameInstance(content, {
      id: 'participant',
      speciesId: 'species-a',
      level: 20,
      moves: [{ moveId: 'move-a' }],
    });
    const bystander = gameInstance(content, {
      id: 'bystander',
      speciesId: 'species-b',
      level: 20,
      moves: [{ moveId: 'move-a' }],
    });
    const result = applyBattleRewards({
      snapshot: gameSnapshot({ party: [participant, bystander] }),
      outcome: victory(
        [{ baseExperience: 10, level: 5 }],
        ['participant'],
        { trainerName: 'Trainer Test' },
      ),
      content: content.progression,
    });
    const byId = new Map(
      result.snapshot.party.instances.map((instance) => [instance.id, instance]),
    );
    expect(byId.get('participant')!.experience).toBe(
      participant.experience + 15,
    );
    expect(byId.get('bystander')!.experience).toBe(
      bystander.experience + 7,
    );
  });

  it('awards capture experience from the captured species', () => {
    const content = testGameContent();
    const participant = gameInstance(content, {
      id: 'participant',
      speciesId: 'species-a',
      level: 20,
      moves: [{ moveId: 'move-a' }],
    });
    const bystander = gameInstance(content, {
      id: 'bystander',
      speciesId: 'species-b',
      level: 20,
      moves: [{ moveId: 'move-a' }],
    });
    const result = applyBattleRewards({
      snapshot: gameSnapshot({ party: [participant, bystander] }),
      outcome: captureOutcome(10, ['participant']),
      content: content.progression,
    });
    const byId = new Map(
      result.snapshot.party.instances.map((instance) => [instance.id, instance]),
    );
    // species-d base experience is 100: floor(100 * 10 / 5) = 200.
    expect(byId.get('participant')!.experience).toBe(
      participant.experience + 200,
    );
    expect(byId.get('bystander')!.experience).toBe(
      bystander.experience + 100,
    );
  });
});

describe('level-up pipeline', () => {
  it('levels party members in party-slot order, one level at a time, with lines', () => {
    const content = testGameContent();
    const first = gameInstance(content, {
      id: 'first',
      speciesId: 'species-a',
      level: 5,
      moves: [{ moveId: 'move-a' }],
    });
    const second = gameInstance(content, {
      id: 'second',
      speciesId: 'species-b',
      level: 5,
      moves: [{ moveId: 'move-a' }],
    });
    const result = applyBattleRewards({
      snapshot: gameSnapshot({ party: [first, second] }),
      outcome: victory(
        [{ baseExperience: 250, level: 5 }],
        ['first'],
      ),
      content: content.progression,
    });
    expect(result.done).toBe(true);
    expect(result.snapshot.party.instances.map((instance) => instance.level)).toEqual([
      7, 6,
    ]);
    expect(result.lines.map((line) => line.message)).toEqual([
      'Species A grew to Lv. 6!',
      'Species A learned Move D!',
      'Species A grew to Lv. 7!',
      'Species B grew to Lv. 6!',
      'Species B learned Move D!',
    ]);
  });

  it('raises current HP by the max-HP growth and keeps damage taken constant', () => {
    const content = testGameContent();
    const damaged = gameInstance(content, {
      id: 'damaged',
      speciesId: 'species-a',
      level: 5,
      currentHp: 10,
      moves: [{ moveId: 'move-a' }],
    });
    expect(damaged.currentHp).toBe(10);
    const result = applyBattleRewards({
      snapshot: gameSnapshot({ party: [damaged] }),
      outcome: victory(
        [{ baseExperience: 250, level: 5 }],
        ['damaged'],
      ),
      content: content.progression,
    });
    const evolved = result.snapshot.party.instances[0]!;
    expect(evolved.level).toBe(7);
    // species-a max HP: level 5 = 21, level 7 = 25; the 11 damage is unchanged.
    expect(evolved.currentHp).toBe(14);
  });

  it('keeps a fainted Pokémon fainted and adds friendship per level and battle', () => {
    const content = testGameContent();
    const participant = gameInstance(content, {
      id: 'participant',
      speciesId: 'species-a',
      level: 5,
      moves: [{ moveId: 'move-a' }],
    });
    const bystander = gameInstance(content, {
      id: 'bystander',
      speciesId: 'species-b',
      level: 5,
      moves: [{ moveId: 'move-a' }],
    });
    const result = applyBattleRewards({
      snapshot: gameSnapshot({ party: [participant, bystander] }),
      outcome: victory(
        [{ baseExperience: 250, level: 5 }],
        ['participant'],
      ),
      content: content.progression,
    });
    const byId = new Map(
      result.snapshot.party.instances.map((instance) => [instance.id, instance]),
    );
    expect(byId.get('participant')!.friendship).toBe(70 + 5 + 20);
    expect(byId.get('bystander')!.friendship).toBe(70 + 10);
  });

  it('caps friendship, level, and experience at their maxima', () => {
    const content = testGameContent();
    const nearCap = gameInstance(content, {
      id: 'near-cap',
      speciesId: 'species-a',
      level: 99,
      friendship: 250,
      moves: [{ moveId: 'move-a' }],
    });
    const result = applyBattleRewards({
      snapshot: gameSnapshot({ party: [nearCap] }),
      outcome: victory(
        [{ baseExperience: 20_000, level: 100 }],
        ['near-cap'],
      ),
      content: content.progression,
    });
    const capped = result.snapshot.party.instances[0]!;
    expect(capped.level).toBe(100);
    expect(capped.experience).toBe(1_000_000);
    expect(capped.friendship).toBe(255);
  });

  it('does not evolve mid-battle even when the final state is eligible', () => {
    const content = testGameContent();
    const member = gameInstance(content, {
      id: 'member',
      speciesId: 'species-a',
      level: 5,
      moves: [{ moveId: 'move-a' }],
    });
    const result = applyBattleRewards({
      snapshot: gameSnapshot({ party: [member] }),
      outcome: victory(
        [{ baseExperience: 250, level: 5 }],
        ['member'],
      ),
      content: content.progression,
    });
    expect(result.snapshot.party.instances[0]!.speciesId).toBe('species-a');
    expect(result.snapshot.party.instances[0]!.formKey).toBe('species-a');
  });
});

describe('move learning', () => {
  const fullMoves = [
    'move-e',
    'move-f',
    'move-g',
    'move-c',
  ] as const;

  function fullMember(content = testGameContent()) {
    return gameInstance(content, {
      id: 'member',
      speciesId: 'species-a',
      level: 5,
      nickname: 'Mochi',
      moves: fullMoves.map((moveId) => ({ moveId })),
    });
  }

  it('auto-learns a level move when there is room and emits a result line', () => {
    const content = testGameContent();
    const member = gameInstance(content, {
      id: 'member',
      speciesId: 'species-a',
      level: 5,
      moves: [{ moveId: 'move-a' }],
    });
    const result = applyBattleRewards({
      snapshot: gameSnapshot({ party: [member] }),
      outcome: victory(
        [{ baseExperience: 250, level: 5 }],
        ['member'],
      ),
      content: content.progression,
    });
    // The level-6 move auto-learns, then the level-7 move is already known.
    const instance = result.snapshot.party.instances[0]!;
    expect(instance.moves.map((move) => move.moveId)).toEqual([
      'move-a',
      'move-d',
    ]);
    expect(instance.moves[1]!.currentPp).toBe(30);
    expect(result.lines.map((line) => line.message)).toContain(
      'Species A learned Move D!',
    );
  });

  it('stops at a full move set and supports decline without a result line', () => {
    const content = testGameContent();
    const member = fullMember(content);
    const base = gameSnapshot({ party: [member] });
    const stopped = applyBattleRewards({
      snapshot: base,
      outcome: victory(
        [{ baseExperience: 250, level: 5 }],
        ['member'],
      ),
      content: content.progression,
    });
    expect(stopped.done).toBe(false);
    expect(stopped.pendingOffer).toMatchObject({
      instanceId: 'member',
      level: 6,
      moveId: 'move-d',
      knownMoves: member.moves,
    });
    expect(stopped.lines.map((line) => line.message)).toEqual([
      'Mochi grew to Lv. 6!',
    ]);
    expect(stopped.snapshot.party.instances[0]!.moves).toEqual(member.moves);

    const declined = applyBattleRewards({
      snapshot: base,
      outcome: victory(
        [{ baseExperience: 250, level: 5 }],
        ['member'],
      ),
      content: content.progression,
      moveDecisions: [
        {
          instanceId: 'member',
          level: 6,
          moveId: 'move-d',
          action: 'decline',
        },
      ],
    });
    expect(declined.done).toBe(true);
    expect(declined.snapshot.party.instances[0]!.moves).toEqual(member.moves);
    expect(declined.lines.map((line) => line.message)).toEqual([
      'Mochi grew to Lv. 6!',
      'Mochi grew to Lv. 7!',
    ]);
    expect(
      moveReminderMoveIds(content.progression, member),
    ).toContain('move-d');
  });

  it('learns a move by replacing a chosen known move, keeping its slot', () => {
    const content = testGameContent();
    const member = fullMember(content);
    const result = applyBattleRewards({
      snapshot: gameSnapshot({ party: [member] }),
      outcome: victory(
        [{ baseExperience: 250, level: 5 }],
        ['member'],
      ),
      content: content.progression,
      moveDecisions: [
        {
          instanceId: 'member',
          level: 6,
          moveId: 'move-d',
          action: 'learn',
          forgetMoveId: 'move-g',
        },
      ],
    });
    expect(result.done).toBe(true);
    expect(result.snapshot.party.instances[0]!.moves).toEqual([
      { moveId: 'move-e', currentPp: 25 },
      { moveId: 'move-f', currentPp: 20 },
      { moveId: 'move-d', currentPp: 30 },
      { moveId: 'move-c', currentPp: 15 },
    ]);
    expect(result.lines.map((line) => line.message)).toEqual([
      'Mochi grew to Lv. 6!',
      'Mochi forgot Move G and learned Move D!',
      'Mochi grew to Lv. 7!',
    ]);
  });

  it('offers multiple moves at one level in learnset order', () => {
    const content = withFormLearnset(testGameContent(), 'species-a', [
      { moveId: 'move-a', methods: { 'level-up': 6 } },
      { moveId: 'move-b', methods: { 'level-up': 6 } },
      { moveId: 'move-c', methods: { 'level-up': 5 } },
    ]);
    const member = fullMember(content);
    const base = gameSnapshot({ party: [member] });
    const outcome = victory(
      [{ baseExperience: 250, level: 5 }],
      ['member'],
    );
    const first = applyBattleRewards({
      snapshot: base,
      outcome,
      content: content.progression,
    });
    expect(first.pendingOffer?.moveId).toBe('move-a');

    const decisions: MoveLearnDecision[] = [
      {
        instanceId: 'member',
        level: 6,
        moveId: 'move-a',
        action: 'decline',
      },
    ];
    const second = applyBattleRewards({
      snapshot: base,
      outcome,
      content: content.progression,
      moveDecisions: decisions,
    });
    expect(second.pendingOffer?.moveId).toBe('move-b');
    decisions.push({
      instanceId: 'member',
      level: 6,
      moveId: 'move-b',
      action: 'decline',
    });
    const done = applyBattleRewards({
      snapshot: base,
      outcome,
      content: content.progression,
      moveDecisions: decisions,
    });
    expect(done.done).toBe(true);
  });

  it('directly forgets a known move silently', () => {
    const content = testGameContent();
    const member = fullMember(content);
    const forgotten = forgetMove(member, 'move-g');
    expect(forgotten.moves.map((move) => move.moveId)).toEqual([
      'move-e',
      'move-f',
      'move-c',
    ]);
    expect(forgotten.nickname).toBe('Mochi');
    expect(forgetMove(member, 'move-unknown')).toEqual(member);
  });

  it('does not automatically offer a declined move again at a later level', () => {
    const content = withFormLearnset(testGameContent(), 'species-a', [
      { moveId: 'move-a', methods: { 'level-up': 1 } },
      { moveId: 'move-d', methods: { 'level-up': 6 } },
      { moveId: 'move-d', methods: { 'level-up': 8 } },
    ]);
    const member = fullMember(content);
    const base = gameSnapshot({ party: [member] });
    const outcome = victory(
      [{ baseExperience: 500, level: 5 }],
      ['member'],
    );
    const stopped = applyBattleRewards({
      snapshot: base,
      outcome,
      content: content.progression,
    });
    expect(stopped.pendingOffer?.moveId).toBe('move-d');
    const done = applyBattleRewards({
      snapshot: base,
      outcome,
      content: content.progression,
      moveDecisions: [
        {
          instanceId: 'member',
          level: 6,
          moveId: 'move-d',
          action: 'decline',
        },
      ],
    });
    expect(done.done).toBe(true);
    expect(done.snapshot.party.instances[0]!.level).toBe(8);
    expect(done.snapshot.party.instances[0]!.moves).toEqual(member.moves);
    expect(done.lines.map((line) => line.message)).toEqual([
      'Mochi grew to Lv. 6!',
      'Mochi grew to Lv. 7!',
      'Mochi grew to Lv. 8!',
    ]);
  });
});
