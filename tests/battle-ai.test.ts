import { describe, expect, it } from 'vitest';
import {
  chooseOpponentChoice,
  createBattle,
  type BattleContent,
  type BattleInit,
  type BattleState,
} from '@pokeworld/core';
import {
  REAL_BALLS,
  STANDARD_MOVES,
  buildBattleContent,
  constantRng,
  makeBattleInit,
  makeCombatant,
  makeItem,
  makeMove,
  makeSide,
  sequenceRng,
  singleBattle,
  throwingRng,
} from './support/battle-fixtures';

function stateOf(
  init: BattleInit,
  content: BattleContent = buildBattleContent(),
): BattleState {
  return createBattle(init, content, constantRng(1)).state;
}

describe('AI tier defaults', () => {
  it('defaults wild, trainer, gym, and unique encounters to the accepted tiers', () => {
    const content = buildBattleContent();
    expect(stateOf(singleBattle({}), content).ai.tier).toBe('wild');
    expect(
      stateOf(singleBattle({ kind: 'trainer' }), content).ai.tier,
    ).toBe('trainer');
    expect(
      stateOf(
        singleBattle({
          kind: 'trainer',
          opponentTrainerKind: 'gym',
        }),
        content,
      ).ai.tier,
    ).toBe('boss');
    expect(
      stateOf(singleBattle({ kind: 'unique' }), content).ai.tier,
    ).toBe('boss');
  });
});

describe('wild AI', () => {
  it('chooses uniformly among usable moves from the injected RNG', () => {
    const content = buildBattleContent();
    const state = stateOf(
      singleBattle({ opponentMoves: ['test-tackle', 'test-quick'] }),
      content,
    );
    expect(
      chooseOpponentChoice(state, content, constantRng(0)),
    ).toEqual({ type: 'move', moveId: 'test-tackle' });
    expect(
      chooseOpponentChoice(state, content, constantRng(1)),
    ).toEqual({ type: 'move', moveId: 'test-quick' });
  });

  it('avoids a self-KO move while another usable move exists', () => {
    const content = buildBattleContent({
      moves: [
        ...STANDARD_MOVES,
        makeMove({ id: 'self-destruct', basePower: 250 }),
      ],
    });
    const state = stateOf(
      singleBattle({
        opponentMoves: ['self-destruct', 'test-tackle'],
      }),
      content,
    );
    expect(
      chooseOpponentChoice(state, content, sequenceRng([0])),
    ).toEqual({ type: 'move', moveId: 'test-tackle' });
    const onlySelfKo = stateOf(
      singleBattle({ opponentMoves: ['self-destruct'] }),
      content,
    );
    expect(
      chooseOpponentChoice(onlySelfKo, content, sequenceRng([0])),
    ).toEqual({ type: 'move', moveId: 'self-destruct' });
  });
});

describe('trainer AI', () => {
  it('greedily chooses the highest expected-damage move with type awareness', () => {
    const content = buildBattleContent();
    const state = stateOf(
      singleBattle({
        kind: 'trainer',
        playerSpecies: 'test-grass',
        opponentMoves: ['test-tackle', 'test-water-gun', 'test-fire-blast'],
      }),
      content,
    );
    expect(
      chooseOpponentChoice(state, content, throwingRng()),
    ).toEqual({ type: 'move', moveId: 'test-fire-blast' });
  });

  it('avoids an immune move when a useful move exists', () => {
    const content = buildBattleContent();
    const state = stateOf(
      singleBattle({
        kind: 'trainer',
        playerSpecies: 'test-ghost',
        opponentMoves: ['test-tackle', 'test-fire-blast'],
      }),
      content,
    );
    expect(
      chooseOpponentChoice(state, content, throwingRng()),
    ).toEqual({ type: 'move', moveId: 'test-fire-blast' });
  });

  it('switches when the active matchup is clearly bad and a bench member is clearly better', () => {
    const strongFire = makeMove({
      id: 'test-fire-blast-strong',
      type: 'fire',
      category: 'special',
      basePower: 120,
    });
    const content = buildBattleContent({
      moves: [...STANDARD_MOVES, strongFire],
    });
    const init = makeBattleInit({
      kind: 'trainer',
      player: makeSide([
        makeCombatant({ instanceId: 'player-1', speciesId: 'test-ghost' }),
      ]),
      opponent: makeSide(
        [
          makeCombatant({
            instanceId: 'opponent-1',
            speciesId: 'test-normal',
            moves: [{ moveId: 'test-tackle' }],
          }),
          makeCombatant({
            instanceId: 'opponent-2',
            speciesId: 'test-strong',
            moves: [{ moveId: 'test-fire-blast-strong' }],
          }),
        ],
        { trainerName: 'Trainer Test' },
      ),
    });
    expect(
      chooseOpponentChoice(stateOf(init, content), content, throwingRng()),
    ).toEqual({ type: 'switch', partyIndex: 1 });
  });

  it('uses a status move when it is sensible and not when the target is already statused', () => {
    const content = buildBattleContent();
    const healthy = stateOf(
      singleBattle({
        kind: 'trainer',
        playerSpecies: 'test-normal',
        opponentMoves: ['test-spore', 'test-tackle'],
      }),
      content,
    );
    expect(
      chooseOpponentChoice(healthy, content, throwingRng()),
    ).toEqual({ type: 'move', moveId: 'test-spore' });

    const statused = stateOf(
      singleBattle({
        kind: 'trainer',
        playerSpecies: 'test-normal',
        playerExtra: { status: 'brn' },
        opponentMoves: ['test-spore', 'test-tackle'],
      }),
      content,
    );
    expect(
      chooseOpponentChoice(statused, content, throwingRng()),
    ).toEqual({ type: 'move', moveId: 'test-tackle' });
  });
});

describe('boss AI', () => {
  it('uses its authored preferred move and opening move', () => {
    const content = buildBattleContent();
    const state = stateOf(
      singleBattle({
        kind: 'trainer',
        playerSpecies: 'test-grass',
        opponentMoves: ['test-tackle', 'test-fire-blast'],
        ai: { tier: 'boss', plan: { preferredMoveIds: ['test-tackle'] } },
      }),
      content,
    );
    expect(
      chooseOpponentChoice(state, content, throwingRng()),
    ).toEqual({ type: 'move', moveId: 'test-tackle' });

    const opening = stateOf(
      singleBattle({
        kind: 'trainer',
        opponentMoves: ['test-tackle', 'test-fire-blast'],
        ai: { tier: 'boss', plan: { openingMoveId: 'test-tackle' } },
      }),
      content,
    );
    expect(
      chooseOpponentChoice(opening, content, throwingRng()),
    ).toEqual({ type: 'move', moveId: 'test-tackle' });
  });

  it('uses a healing item per its plan when the active HP is low', () => {
    const content = buildBattleContent({
      items: [
        ...REAL_BALLS,
        makeItem({ id: 'potion', name: 'Potion', consumable: true }),
      ],
    });
    const state = stateOf(
      singleBattle({
        kind: 'trainer',
        opponentHp: 20,
        ai: {
          tier: 'boss',
          plan: { healingItemIds: ['potion'], healBelowHpFraction: 0.5 },
        },
      }),
      content,
    );
    expect(
      chooseOpponentChoice(state, content, throwingRng()),
    ).toEqual({ type: 'item', itemId: 'potion', targetPartyIndex: 0 });
  });

  it('switches per its authored plan when the active HP is low', () => {
    const content = buildBattleContent();
    const init = makeBattleInit({
      kind: 'trainer',
      player: makeSide([
        makeCombatant({ instanceId: 'player-1', speciesId: 'test-normal' }),
      ]),
      opponent: makeSide(
        [
          makeCombatant({
            instanceId: 'opponent-1',
            speciesId: 'test-normal',
            currentHp: 50,
            moves: [{ moveId: 'test-tackle' }],
          }),
          makeCombatant({
            instanceId: 'opponent-2',
            speciesId: 'test-strong',
            moves: [{ moveId: 'test-tackle' }],
          }),
        ],
        { trainerName: 'Trainer Test' },
      ),
      ai: {
        tier: 'boss',
        plan: { switchWhenHpBelowFraction: 0.5, switchToPartyIndex: 1 },
      },
    });
    expect(
      chooseOpponentChoice(stateOf(init, content), content, throwingRng()),
    ).toEqual({ type: 'switch', partyIndex: 1 });
  });

  it('uses one-step lookahead to set up a next-turn KO', () => {
    const content = buildBattleContent();
    const state = stateOf(
      singleBattle({
        kind: 'trainer',
        playerSpecies: 'test-normal',
        playerHp: 50,
        opponentSpecies: 'test-strong',
        opponentMoves: ['test-swords-dance', 'test-tackle'],
        ai: { tier: 'boss', plan: { lookahead: true } },
      }),
      content,
    );
    expect(
      chooseOpponentChoice(state, content, throwingRng()),
    ).toEqual({ type: 'move', moveId: 'test-swords-dance' });
  });
});

describe('no hidden-information use', () => {
  it('makes the same trainer and boss choice when only hidden player facts differ', () => {
    const potion = makeItem({ id: 'potion', name: 'Potion', consumable: true });
    const content = buildBattleContent({
      items: [...REAL_BALLS, potion],
    });
    const base = singleBattle({
      kind: 'trainer',
      playerSpecies: 'test-normal',
      opponentMoves: ['test-tackle', 'test-quick'],
    });
    const hidden = makeBattleInit({
      kind: 'trainer',
      player: makeSide([
        makeCombatant({
          instanceId: 'player-1',
          speciesId: 'test-normal',
          moves: [{ moveId: 'test-fire-blast' }, { moveId: 'test-water-gun' }],
          heldItemId: 'potion',
        }),
        makeCombatant({
          instanceId: 'player-2',
          speciesId: 'test-fire',
          moves: [{ moveId: 'test-fire-blast' }],
        }),
      ]),
      opponent: base.opponent,
    });
    const trainerChoiceA = chooseOpponentChoice(
      stateOf(base, content),
      content,
      throwingRng(),
    );
    const trainerChoiceB = chooseOpponentChoice(
      stateOf(hidden, content),
      content,
      throwingRng(),
    );
    expect(trainerChoiceB).toEqual(trainerChoiceA);

    const bossA = chooseOpponentChoice(
      stateOf({ ...base, ai: { tier: 'boss', plan: {} } }, content),
      content,
      throwingRng(),
    );
    const bossB = chooseOpponentChoice(
      stateOf({ ...hidden, ai: { tier: 'boss', plan: {} } }, content),
      content,
      throwingRng(),
    );
    expect(bossB).toEqual(bossA);
  });
});
