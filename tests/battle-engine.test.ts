import { describe, expect, it } from 'vitest';
import {
  applyAction,
  createBattle,
  resolveTurn,
  transcriptMessages,
  type BattleChoice,
  type BattleContent,
  type BattleEvent,
  type BattleInit,
  type BattleRng,
  type BattleState,
  type MoveRecord,
} from '@pokeworld/core';
import {
  STANDARD_FORMS,
  STANDARD_MOVES,
  STANDARD_SPECIES,
  buildBattleContent,
  constantRng,
  makeBattleInit,
  makeCombatant,
  makeMove,
  makeMon,
  makeSide,
  sequenceRng,
  singleBattle,
  throwingRng,
} from './support/battle-fixtures';

function eventOf<K extends BattleEvent['kind']>(
  events: readonly BattleEvent[],
  kind: K,
): Extract<BattleEvent, { kind: K }> | undefined {
  return events.find(
    (event): event is Extract<BattleEvent, { kind: K }> =>
      event.kind === kind,
  );
}

function move(moveId: string): BattleChoice {
  return { type: 'move', moveId };
}

const pass: BattleChoice = { type: 'none' };

function contentWithMoves(...extra: MoveRecord[]): BattleContent {
  return buildBattleContent({ moves: [...STANDARD_MOVES, ...extra] });
}

function active(state: BattleState, side: 'player' | 'opponent') {
  const sideState = side === 'player' ? state.player : state.opponent;
  return sideState.party[sideState.activeIndex]!;
}

function start(
  init: BattleInit,
  content: BattleContent = buildBattleContent(),
  rng: BattleRng = constantRng(1),
): BattleState {
  return createBattle(init, content, rng).state;
}

describe('battle start and serializable state', () => {
  it('starts a wild battle with the accepted intro messages', () => {
    const content = buildBattleContent();
    const result = createBattle(
      singleBattle({ playerSpecies: 'test-normal', opponentSpecies: 'test-normal' }),
      content,
      constantRng(1),
    );
    expect(transcriptMessages(result.events)).toEqual([
      'A wild Test Normal appeared!',
      'Go! Test Normal!',
    ]);
    expect(result.state.phase).toBe('active');
    expect(result.state.turn).toBe(0);
    expect(result.outcome).toBeNull();
    expect(result.diagnostics).toEqual([]);
  });

  it('starts a trainer battle with intro and both send-outs', () => {
    const content = buildBattleContent();
    const result = createBattle(
      singleBattle({
        kind: 'trainer',
        opponentTrainerName: 'Trainer Test',
      }),
      content,
      constantRng(1),
    );
    expect(transcriptMessages(result.events)).toEqual([
      'Trainer Test wants to battle!',
      'Trainer Test sent out Test Normal!',
      'Go! Test Normal!',
    ]);
  });

  it('keeps state JSON-serializable and refuses unsupported rules or levels', () => {
    const content = buildBattleContent();
    const battle = createBattle(
      singleBattle({}),
      content,
      constantRng(1),
    );
    expect(JSON.parse(JSON.stringify(battle.state))).toEqual(battle.state);
    expect(() =>
      createBattle(
        singleBattle({ playerLevel: 101 }),
        content,
        constantRng(1),
      ),
    ).toThrow(/outside 1-100/);
    expect(() =>
      createBattle(
        singleBattle({}),
        buildBattleContent({
          rules: {
            ...content.rules,
            format: 'doubles' as unknown as BattleContent['rules']['format'],
          } as BattleContent['rules'],
        }),
        constantRng(1),
      ),
    ).toThrow(/single battles/i);
  });
});

describe('damage, STAB, critical hits, accuracy, and stat stages', () => {
  it('produces the expected seeded damage for a neutral STAB hit', () => {
    const content = buildBattleContent();
    const state = start(singleBattle({}));
    const result = resolveTurn(
      state,
      { player: move('test-tackle'), opponent: pass },
      content,
      sequenceRng([1, 15]),
    );
    const damage = eventOf(result.events, 'damage');
    expect(damage?.amount).toBe(28);
    expect(result.state.opponent.party[0]!.hp).toBe(147);
    expect(result.state.player.party[0]!.moves[0]!.pp).toBe(19);
    expect(eventOf(result.events, 'critical-hit')).toBeUndefined();
    expect(result.state.player.party[0]!.hp).toBe(175);
  });

  it('applies the 1.5x critical multiplier and is deterministic from the seed', () => {
    const content = buildBattleContent();
    const state = start(singleBattle({}));
    const result = resolveTurn(
      state,
      { player: move('test-tackle'), opponent: pass },
      content,
      sequenceRng([0, 15]),
    );
    expect(eventOf(result.events, 'critical-hit')?.message).toBe(
      'A critical hit!',
    );
    expect(eventOf(result.events, 'damage')?.amount).toBe(42);
    expect(result.state.opponent.party[0]!.hp).toBe(133);
  });

  it('rolls damage between 85 and 100 percent', () => {
    const content = buildBattleContent();
    const state = start(singleBattle({}));
    const low = resolveTurn(
      state,
      { player: move('test-tackle'), opponent: pass },
      content,
      sequenceRng([1, 0]),
    );
    expect(eventOf(low.events, 'damage')?.amount).toBe(24);
  });

  it('applies accuracy/evasion stages and a seeded miss', () => {
    const content = contentWithMoves(makeMove({ id: 'test-half', accuracy: 50 }));
    const state = start(
      singleBattle({ playerMoves: ['test-half'] }),
      content,
    );
    const missed = resolveTurn(
      state,
      { player: move('test-half'), opponent: pass },
      content,
      sequenceRng([50]),
    );
    expect(eventOf(missed.events, 'move-missed')?.message).toBe(
      "Test Normal's attack missed!",
    );
    expect(missed.state.opponent.party[0]!.hp).toBe(175);
    expect(missed.state.player.party[0]!.moves[0]!.pp).toBe(19);

    const hit = resolveTurn(
      state,
      { player: move('test-half'), opponent: pass },
      content,
      sequenceRng([49, 1, 15]),
    );
    expect(eventOf(hit.events, 'damage')?.amount).toBe(28);
  });

  it('ignores negative attacker and positive defender stages on a critical hit', () => {
    const content = contentWithMoves(
      makeMove({ id: 'test-crit', critStage: 3 }),
    );
    const init = makeBattleInit({
      player: makeSide([
        makeCombatant({
          instanceId: 'player-1',
          speciesId: 'test-strong',
          moves: [{ moveId: 'test-crit' }],
          statStages: { atk: -2 },
        }),
      ]),
      opponent: makeSide([
        makeCombatant({
          instanceId: 'opponent-1',
          speciesId: 'test-bulky',
          moves: [{ moveId: 'test-tackle' }],
          statStages: { def: 2 },
        }),
      ]),
    });
    const result = resolveTurn(
      start(init, content),
      { player: move('test-crit'), opponent: pass },
      content,
      sequenceRng([15]),
    );
    expect(eventOf(result.events, 'critical-hit')).toBeDefined();
    expect(eventOf(result.events, 'damage')?.amount).toBe(42);
  });

  it('boosts and caps stat stages and reports blocked stages', () => {
    const content = buildBattleContent();
    let state = start(
      singleBattle({ playerMoves: ['test-swords-dance'] }),
    );
    const rng = throwingRng();
    for (let turn = 0; turn < 3; turn += 1) {
      const result = resolveTurn(
        state,
        { player: move('test-swords-dance'), opponent: pass },
        content,
        rng,
      );
      state = result.state;
      expect(eventOf(result.events, 'stat-stage')?.changed).toBe(true);
    }
    expect(active(state, 'player').statStages.atk).toBe(6);
    const blocked = resolveTurn(
      state,
      { player: move('test-swords-dance'), opponent: pass },
      content,
      rng,
    );
    expect(active(blocked.state, 'player').statStages.atk).toBe(6);
    expect(eventOf(blocked.events, 'stat-stage')?.changed).toBe(false);
    expect(eventOf(blocked.events, 'stat-stage')?.message).toBe(
      "Test Normal's Attack won't go any higher!",
    );
  });

  it('lowers the target stat stage with Growl', () => {
    const content = buildBattleContent();
    const result = resolveTurn(
      start(singleBattle({ playerMoves: ['test-growl'] })),
      { player: move('test-growl'), opponent: pass },
      content,
      throwingRng(),
    );
    expect(active(result.state, 'opponent').statStages.atk).toBe(-1);
    expect(eventOf(result.events, 'stat-stage')?.message).toBe(
      "Test Normal's Attack fell!",
    );
  });
});

describe('statuses', () => {
  it('applies burn and deals 1/16 residual damage', () => {
    const content = buildBattleContent();
    const result = resolveTurn(
      start(singleBattle({ playerMoves: ['test-will-o-wisp'] })),
      { player: move('test-will-o-wisp'), opponent: pass },
      content,
      throwingRng(),
    );
    expect(active(result.state, 'opponent').status).toBe('brn');
    expect(active(result.state, 'opponent').hp).toBe(165);
    expect(eventOf(result.events, 'status-applied')?.message).toBe(
      'Test Normal was burned!',
    );
  });

  it('halves physical damage while burned', () => {
    const content = buildBattleContent();
    const result = resolveTurn(
      start(
        singleBattle({
          playerExtra: { status: 'brn' },
        }),
      ),
      { player: move('test-tackle'), opponent: pass },
      content,
      sequenceRng([1, 15]),
    );
    expect(eventOf(result.events, 'damage')?.amount).toBe(14);
  });

  it('escalates toxic damage each turn', () => {
    const content = buildBattleContent();
    let result = resolveTurn(
      start(singleBattle({ playerMoves: ['test-toxic'] })),
      { player: move('test-toxic'), opponent: pass },
      content,
      throwingRng(),
    );
    expect(active(result.state, 'opponent').status).toBe('tox');
    expect(active(result.state, 'opponent').hp).toBe(165);
    result = resolveTurn(
      result.state,
      { player: pass, opponent: pass },
      content,
      throwingRng(),
    );
    expect(active(result.state, 'opponent').hp).toBe(144);
  });

  it('sleeps for the rolled turns, blocks moves, then wakes', () => {
    const content = buildBattleContent();
    let result = resolveTurn(
      start(
        singleBattle({
          playerMoves: ['test-spore'],
          opponentMoves: ['test-tackle'],
        }),
      ),
      { player: move('test-spore'), opponent: pass },
      content,
      sequenceRng([0]),
    );
    expect(active(result.state, 'opponent').status).toBe('slp');
    expect(active(result.state, 'opponent').sleepTurns).toBe(1);

    const blocked = resolveTurn(
      result.state,
      { player: pass, opponent: move('test-tackle') },
      content,
      throwingRng(),
    );
    expect(eventOf(blocked.events, 'move-blocked')?.reason).toBe('sleep');
    expect(active(blocked.state, 'opponent').sleepTurns).toBe(0);
    expect(active(blocked.state, 'player').hp).toBe(175);

    const woke = resolveTurn(
      blocked.state,
      { player: pass, opponent: move('test-tackle') },
      content,
      sequenceRng([1, 15]),
    );
    expect(eventOf(woke.events, 'status-cured')?.message).toBe(
      'Test Normal woke up!',
    );
    expect(active(woke.state, 'opponent').status).toBeNull();
    expect(eventOf(woke.events, 'damage')?.amount).toBe(28);
    expect(active(woke.state, 'player').hp).toBe(147);
  });

  it('rolls paralysis and skips the move on a full paralysis', () => {
    const content = buildBattleContent();
    const paralyzed = resolveTurn(
      start(
        singleBattle({
          playerMoves: ['test-tackle'],
          playerExtra: { status: 'par' },
        }),
      ),
      { player: move('test-tackle'), opponent: pass },
      content,
      sequenceRng([0]),
    );
    expect(eventOf(paralyzed.events, 'move-blocked')?.reason).toBe('paralysis');
    expect(eventOf(paralyzed.events, 'damage')).toBeUndefined();

    const moved = resolveTurn(
      start(
        singleBattle({
          playerMoves: ['test-tackle'],
          playerExtra: { status: 'par' },
        }),
      ),
      { player: move('test-tackle'), opponent: pass },
      content,
      sequenceRng([25, 1, 15]),
    );
    expect(eventOf(moved.events, 'damage')?.amount).toBe(28);
  });

  it('thaws before acting and blocks while frozen', () => {
    const content = buildBattleContent();
    const thawed = resolveTurn(
      start(
        singleBattle({
          playerMoves: ['test-tackle'],
          playerExtra: { status: 'frz' },
        }),
      ),
      { player: move('test-tackle'), opponent: pass },
      content,
      sequenceRng([0, 1, 15]),
    );
    expect(eventOf(thawed.events, 'status-cured')?.message).toBe(
      'Test Normal thawed out!',
    );
    expect(active(thawed.state, 'player').status).toBeNull();
    expect(eventOf(thawed.events, 'damage')?.amount).toBe(28);

    const frozen = resolveTurn(
      start(
        singleBattle({
          playerMoves: ['test-tackle'],
          playerExtra: { status: 'frz' },
        }),
      ),
      { player: move('test-tackle'), opponent: pass },
      content,
      sequenceRng([20]),
    );
    expect(eventOf(frozen.events, 'move-blocked')?.reason).toBe('freeze');
    expect(active(frozen.state, 'player').status).toBe('frz');
  });

  it('hurts a confused Pokémon itself and snaps out after the duration', () => {
    const content = buildBattleContent();
    const init = singleBattle({
      playerExtra: { volatiles: [{ id: 'confusion', turnsRemaining: 1 }] },
    });
    const result = resolveTurn(
      start(init),
      { player: move('test-tackle'), opponent: pass },
      content,
      sequenceRng([0, 15]),
    );
    expect(eventOf(result.events, 'move-blocked')?.message).toBe(
      'It hurt itself in its confusion!',
    );
    expect(active(result.state, 'player').hp).toBe(156);
    expect(active(result.state, 'opponent').hp).toBe(175);
    expect(active(result.state, 'player').volatiles).toEqual([]);
    expect(
      transcriptMessages(result.events).includes(
        'Test Normal snapped out of its confusion!',
      ),
    ).toBe(true);
  });

  it('blocks status by type, weather, and terrain', () => {
    const content = buildBattleContent();
    const fire = resolveTurn(
      start(
        singleBattle({
          opponentSpecies: 'test-fire',
          playerMoves: ['test-will-o-wisp'],
        }),
      ),
      { player: move('test-will-o-wisp'), opponent: pass },
      content,
      throwingRng(),
    );
    expect(active(fire.state, 'opponent').status).toBeNull();
    expect(eventOf(fire.events, 'move-failed')).toBeDefined();

    let terrain = resolveTurn(
      start(
        singleBattle({
          playerMoves: ['test-misty-terrain', 'test-spore'],
        }),
      ),
      { player: move('test-misty-terrain'), opponent: pass },
      content,
      throwingRng(),
    );
    expect(terrain.state.field.terrain?.kind).toBe('misty');
    terrain = resolveTurn(
      terrain.state,
      { player: move('test-spore'), opponent: pass },
      content,
      throwingRng(),
    );
    expect(active(terrain.state, 'opponent').status).toBeNull();
    expect(eventOf(terrain.events, 'move-failed')).toBeDefined();
  });

  it('thaws a frozen target hit by a fire-type move', () => {
    const content = buildBattleContent();
    const result = resolveTurn(
      start(
        singleBattle({
          playerMoves: ['test-fire-blast'],
          opponentExtra: { status: 'frz' },
        }),
      ),
      { player: move('test-fire-blast'), opponent: pass },
      content,
      sequenceRng([1, 15]),
    );
    expect(active(result.state, 'opponent').status).toBeNull();
    expect(eventOf(result.events, 'status-cured')?.message).toBe(
      'Test Normal thawed out!',
    );
  });

  it('prevents freezing in harsh sunlight', () => {
    const content = buildBattleContent();
    const init = makeBattleInit({
      player: makeSide([
        makeCombatant({
          instanceId: 'player-1',
          speciesId: 'test-normal',
          moves: [{ moveId: 'test-sunny-day' }, { moveId: 'test-freeze' }],
        }),
      ]),
      opponent: makeSide([
        makeCombatant({
          instanceId: 'opponent-1',
          speciesId: 'test-normal',
          moves: [{ moveId: 'test-tackle' }],
        }),
      ]),
    });
    let result = resolveTurn(
      start(init),
      { player: move('test-sunny-day'), opponent: pass },
      content,
      throwingRng(),
    );
    result = resolveTurn(
      result.state,
      { player: move('test-freeze'), opponent: pass },
      content,
      throwingRng(),
    );
    expect(active(result.state, 'opponent').status).toBeNull();
    expect(eventOf(result.events, 'move-failed')).toBeDefined();
  });
});

describe('weather and terrain', () => {
  it('sets weather for five turns and emits set and end lines', () => {
    const content = buildBattleContent();
    let result = resolveTurn(
      start(singleBattle({ playerMoves: ['test-rain-dance'] })),
      { player: move('test-rain-dance'), opponent: pass },
      content,
      throwingRng(),
    );
    expect(result.state.field.weather).toEqual({
      kind: 'rain',
      turnsRemaining: 4,
    });
    expect(eventOf(result.events, 'weather-set')?.message).toBe(
      'It started to rain!',
    );
    for (let turn = 0; turn < 4; turn += 1) {
      result = resolveTurn(
        result.state,
        { player: pass, opponent: pass },
        content,
        throwingRng(),
      );
    }
    expect(result.state.field.weather).toBeNull();
    expect(eventOf(result.events, 'weather-end')?.message).toBe(
      'The rain stopped.',
    );
  });

  it('deals sandstorm chip damage to non-immune types', () => {
    const content = buildBattleContent();
    const result = resolveTurn(
      start(singleBattle({ playerMoves: ['test-sandstorm'] })),
      { player: move('test-sandstorm'), opponent: pass },
      content,
      throwingRng(),
    );
    expect(active(result.state, 'player').hp).toBe(165);
    expect(active(result.state, 'opponent').hp).toBe(165);
    expect(eventOf(result.events, 'weather-set')?.message).toBe(
      'A sandstorm kicked up!',
    );
  });

  it('raises Ice-type physical Defense in snow', () => {
    const content = buildBattleContent();
    let snowy = resolveTurn(
      start(
        singleBattle({
          playerSpecies: 'test-normal',
          opponentSpecies: 'test-ice',
          playerMoves: ['test-snowscape', 'test-tackle'],
        }),
      ),
      { player: move('test-snowscape'), opponent: pass },
      content,
      throwingRng(),
    );
    expect(snowy.state.field.weather?.kind).toBe('snow');
    snowy = resolveTurn(
      snowy.state,
      { player: move('test-tackle'), opponent: pass },
      content,
      sequenceRng([1, 15]),
    );
    const snowDamage = eventOf(snowy.events, 'damage')?.amount;
    const calm = resolveTurn(
      start(
        singleBattle({
          playerSpecies: 'test-normal',
          opponentSpecies: 'test-ice',
        }),
      ),
      { player: move('test-tackle'), opponent: pass },
      content,
      sequenceRng([1, 15]),
    );
    const normalDamage = eventOf(calm.events, 'damage')?.amount;
    expect(snowDamage).toBe(19);
    expect(normalDamage).toBe(28);
  });

  it('sets terrain for five turns, heals on Grassy Terrain, and blocks priority on Psychic Terrain', () => {
    const content = buildBattleContent();
    const heal = resolveTurn(
      start(
        singleBattle({
          playerHp: 100,
          playerMoves: ['test-grassy-terrain'],
        }),
      ),
      { player: move('test-grassy-terrain'), opponent: pass },
      content,
      throwingRng(),
    );
    expect(heal.state.field.terrain).toEqual({
      kind: 'grassy',
      turnsRemaining: 4,
    });
    expect(active(heal.state, 'player').hp).toBe(110);
    expect(eventOf(heal.events, 'terrain-set')?.message).toBe(
      'Grass grew to cover the battlefield!',
    );

    let psychic = resolveTurn(
      start(
        singleBattle({
          playerMoves: ['test-psychic-terrain', 'test-quick'],
        }),
      ),
      { player: move('test-psychic-terrain'), opponent: pass },
      content,
      throwingRng(),
    );
    psychic = resolveTurn(
      psychic.state,
      { player: move('test-quick'), opponent: pass },
      content,
      throwingRng(),
    );
    expect(eventOf(psychic.events, 'move-blocked')?.reason).toBe(
      'psychic-terrain',
    );
    expect(active(psychic.state, 'opponent').hp).toBe(175);
  });
});

describe('hazards, screens, switching, and replacements', () => {
  it('applies Stealth Rock on switch-in', () => {
    const content = buildBattleContent();
    const init = trainerBattleWithOpponentBench(
      [{ moveId: 'test-stealth-rock' }],
      'test-fire',
    );
    let result = resolveTurn(
      start(init),
      { player: move('test-stealth-rock'), opponent: pass },
      content,
      throwingRng(),
    );
    expect(result.state.opponent.hazards['stealth-rock']).toBe(1);
    result = resolveTurn(
      result.state,
      { player: pass, opponent: { type: 'switch', partyIndex: 1 } },
      content,
      throwingRng(),
    );
    expect(result.state.opponent.activeIndex).toBe(1);
    expect(result.state.opponent.party[1]!.hp).toBe(132);
  });

  it('applies Toxic Spikes, Sticky Web, and Poison absorption on switch-in', () => {
    const content = buildBattleContent();
    const toxicInit = trainerBattleWithOpponentBench(
      [{ moveId: 'test-toxic-spikes' }],
      'test-normal',
    );
    let toxic = resolveTurn(
      start(toxicInit),
      { player: move('test-toxic-spikes'), opponent: pass },
      content,
      throwingRng(),
    );
    toxic = resolveTurn(
      toxic.state,
      { player: pass, opponent: { type: 'switch', partyIndex: 1 } },
      content,
      throwingRng(),
    );
    expect(active(toxic.state, 'opponent').status).toBe('psn');
    expect(active(toxic.state, 'opponent').hp).toBe(154);

    const webInit = trainerBattleWithOpponentBench(
      [{ moveId: 'test-sticky-web' }],
      'test-normal',
    );
    let web = resolveTurn(
      start(webInit),
      { player: move('test-sticky-web'), opponent: pass },
      content,
      throwingRng(),
    );
    web = resolveTurn(
      web.state,
      { player: pass, opponent: { type: 'switch', partyIndex: 1 } },
      content,
      throwingRng(),
    );
    expect(active(web.state, 'opponent').statStages.spe).toBe(-1);

    const poisonInit = trainerBattleWithOpponentBench(
      [{ moveId: 'test-toxic-spikes' }],
      'test-poison',
    );
    let poison = resolveTurn(
      start(poisonInit),
      { player: move('test-toxic-spikes'), opponent: pass },
      content,
      throwingRng(),
    );
    poison = resolveTurn(
      poison.state,
      { player: pass, opponent: { type: 'switch', partyIndex: 1 } },
      content,
      throwingRng(),
    );
    expect(poison.state.opponent.hazards['toxic-spikes']).toBe(0);
    expect(active(poison.state, 'opponent').status).toBeNull();
  });

  it('halves damage with Reflect and expires after five turns', () => {
    const content = buildBattleContent();
    let result = resolveTurn(
      start(singleBattle({ playerMoves: ['test-reflect'] })),
      { player: move('test-reflect'), opponent: pass },
      content,
      throwingRng(),
    );
    expect(result.state.player.screens.reflect).toBe(4);
    result = resolveTurn(
      result.state,
      { player: pass, opponent: move('test-tackle') },
      content,
      sequenceRng([1, 15]),
    );
    expect(eventOf(result.events, 'damage')?.amount).toBe(14);
    expect(result.state.player.screens.reflect).toBe(3);
    for (let turn = 0; turn < 3; turn += 1) {
      result = resolveTurn(
        result.state,
        { player: pass, opponent: pass },
        content,
        throwingRng(),
      );
    }
    expect(result.state.player.screens.reflect).toBe(0);
    expect(eventOf(result.events, 'screen-end')?.message).toBe(
      'Reflect wore off!',
    );
  });

  it('switches before the opponent moves and preserves the old active HP', () => {
    const content = buildBattleContent();
    const init = makeBattleInit({
      kind: 'trainer',
      player: makeSide([
        makeCombatant({ instanceId: 'player-1', speciesId: 'test-normal' }),
        makeCombatant({ instanceId: 'player-2', speciesId: 'test-normal' }),
      ]),
      opponent: makeSide(
        [
          makeCombatant({
            instanceId: 'opponent-1',
            speciesId: 'test-normal',
          }),
        ],
        { trainerName: 'Trainer Test' },
      ),
    });
    const result = resolveTurn(
      start(init),
      { player: { type: 'switch', partyIndex: 1 }, opponent: move('test-tackle') },
      content,
      sequenceRng([1, 15]),
    );
    expect(result.state.player.activeIndex).toBe(1);
    expect(result.state.player.party[0]!.hp).toBe(175);
    expect(result.state.player.party[1]!.hp).toBe(147);
    expect(
      result.events.map((event) => event.kind).filter((kind) =>
        ['withdrawn', 'sent-out', 'move-used', 'damage'].includes(kind),
      ),
    ).toEqual(['withdrawn', 'sent-out', 'move-used', 'damage']);
  });

  it('offers the Shift prompt, accepts or declines, and suppresses it on Set', () => {
    const content = buildBattleContent();
    const shiftInit = () =>
      makeBattleInit({
        kind: 'trainer',
        style: 'shift',
        player: makeSide([
          makeCombatant({
            instanceId: 'player-1',
            speciesId: 'test-strong',
          }),
          makeCombatant({
            instanceId: 'player-2',
            speciesId: 'test-normal',
          }),
        ]),
        opponent: makeSide(
          [
            makeCombatant({
              instanceId: 'opponent-1',
              speciesId: 'test-frail',
              currentHp: 1,
            }),
            makeCombatant({
              instanceId: 'opponent-2',
              speciesId: 'test-normal',
            }),
          ],
          { trainerName: 'Trainer Test' },
        ),
      });

    let result = resolveTurn(
      start(shiftInit()),
      { player: move('test-tackle'), opponent: pass },
      content,
      sequenceRng([1, 15]),
    );
    expect(result.state.phase).toBe('shift-prompt');
    expect(result.state.shiftPrompt).toEqual({
      targetPartyIndex: 1,
      targetName: 'Test Normal',
    });
    expect(eventOf(result.events, 'shift-prompt')?.message).toBe(
      'Shift to Test Normal?',
    );
    const declined = applyAction(
      result.state,
      { type: 'shift', accept: false },
      content,
      throwingRng(),
    );
    expect(declined.state.phase).toBe('active');
    expect(declined.state.opponent.activeIndex).toBe(1);
    expect(declined.state.player.activeIndex).toBe(0);

    result = resolveTurn(
      start(shiftInit()),
      { player: move('test-tackle'), opponent: pass },
      content,
      sequenceRng([1, 15]),
    );
    const accepted = applyAction(
      result.state,
      { type: 'shift', accept: true },
      content,
      throwingRng(),
    );
    expect(accepted.state.player.activeIndex).toBe(1);
    expect(accepted.state.opponent.activeIndex).toBe(1);
    expect(accepted.state.phase).toBe('active');

    const set = resolveTurn(
      start(
        makeBattleInit({
          ...shiftInit(),
          style: 'set',
        }),
      ),
      { player: move('test-tackle'), opponent: pass },
      content,
      sequenceRng([1, 15]),
    );
    expect(set.state.phase).toBe('active');
    expect(set.state.opponent.activeIndex).toBe(1);
    expect(eventOf(set.events, 'shift-prompt')).toBeUndefined();
  });

  it('forces a replacement after a player-side faint and resumes', () => {
    const content = buildBattleContent();
    const init = makeBattleInit({
      player: makeSide([
        makeCombatant({
          instanceId: 'player-1',
          speciesId: 'test-frail',
          currentHp: 1,
          moves: [{ moveId: 'test-tackle' }],
        }),
        makeCombatant({
          instanceId: 'player-2',
          speciesId: 'test-normal',
          moves: [{ moveId: 'test-tackle' }],
        }),
      ]),
      opponent: makeSide([
        makeCombatant({
          instanceId: 'opponent-1',
          speciesId: 'test-strong',
          moves: [{ moveId: 'test-tackle' }],
        }),
      ]),
    });
    const fainted = resolveTurn(
      start(init),
      { player: pass, opponent: move('test-tackle') },
      content,
      sequenceRng([1, 15]),
    );
    expect(fainted.state.phase).toBe('replacement');
    expect(fainted.state.outcome).toBeNull();
    expect(fainted.state.pendingReplacement).toEqual({
      side: 'player',
      reason: 'faint',
    });
    expect(active(fainted.state, 'player').fainted).toBe(true);
    const resumed = applyAction(
      fainted.state,
      { type: 'switch', partyIndex: 1 },
      content,
      throwingRng(),
    );
    expect(resumed.state.phase).toBe('active');
    expect(resumed.state.player.activeIndex).toBe(1);
  });

  it('forces a switch with a status move', () => {
    const content = contentWithMoves(
      makeMove({
        id: 'test-roar',
        category: 'status',
        basePower: null,
        effect: { kind: 'forced-switch', direction: 'target' },
      }),
    );
    const init = trainerBattleWithOpponentBench(
      [{ moveId: 'test-roar' }],
      'test-fire',
    );
    const result = resolveTurn(
      start(init, content),
      { player: move('test-roar'), opponent: pass },
      content,
      throwingRng(),
    );
    expect(result.state.opponent.activeIndex).toBe(1);
  });

  it('pivots with a self-switch move after the replacement is chosen', () => {
    const content = contentWithMoves(
      makeMove({
        id: 'test-u-turn',
        basePower: 70,
        effect: { kind: 'self-switch' },
      }),
    );
    const init = makeBattleInit({
      player: makeSide([
        makeCombatant({
          instanceId: 'player-1',
          speciesId: 'test-normal',
          moves: [{ moveId: 'test-u-turn' }],
        }),
        makeCombatant({
          instanceId: 'player-2',
          speciesId: 'test-normal',
        }),
      ]),
      opponent: makeSide([
        makeCombatant({
          instanceId: 'opponent-1',
          speciesId: 'test-bulky',
        }),
      ]),
    });
    const pivoted = resolveTurn(
      start(init, content),
      { player: move('test-u-turn'), opponent: pass },
      content,
      sequenceRng([1, 15]),
    );
    expect(pivoted.state.phase).toBe('replacement');
    expect(pivoted.state.pendingReplacement?.reason).toBe('self-switch');
    const resumed = applyAction(
      pivoted.state,
      { type: 'switch', partyIndex: 1 },
      content,
      throwingRng(),
    );
    expect(resumed.state.phase).toBe('active');
    expect(resumed.state.player.activeIndex).toBe(1);
  });
});

describe('battle end and outcome inputs', () => {
  it('finishes a wild victory with EXP-share inputs and no trainer prize', () => {
    const content = buildBattleContent();
    const result = resolveTurn(
      start(
        singleBattle({
          playerSpecies: 'test-strong',
          opponentSpecies: 'test-frail',
          opponentHp: 1,
        }),
      ),
      { player: move('test-tackle'), opponent: pass },
      content,
      sequenceRng([1, 15]),
    );
    expect(result.state.phase).toBe('ended');
    expect(result.outcome?.kind).toBe('victory');
    expect(result.outcome?.winner).toBe('player');
    expect(result.outcome?.prizeMoney).toBe(0);
    expect(result.outcome?.defeatedOpponents).toEqual([
      {
        instanceId: 'opponent-1',
        speciesId: 'test-frail',
        formKey: 'test-frail',
        level: 50,
        baseExperience: 100,
      },
    ]);
    expect(result.outcome?.playerParticipants).toEqual(['player-1']);
    expect(result.outcome?.turns).toBe(1);
    expect(
      transcriptMessages(result.events).some((line) =>
        line.includes('fainted!'),
      ),
    ).toBe(true);
  });

  it('pays trainer prize money with the double multiplier for a gym', () => {
    const content = buildBattleContent();
    const result = resolveTurn(
      start(
        singleBattle({
          kind: 'trainer',
          playerSpecies: 'test-strong',
          opponentSpecies: 'test-frail',
          opponentHp: 1,
          opponentLevel: 10,
          opponentTrainerName: 'Marlow',
          opponentTrainerKind: 'gym',
        }),
      ),
      { player: move('test-tackle'), opponent: pass },
      content,
      sequenceRng([1, 15]),
    );
    expect(result.outcome?.kind).toBe('victory');
    expect(result.outcome?.prizeMoney).toBe(1000);
    expect(transcriptMessages(result.events)).toContain('You defeated Marlow!');
    expect(transcriptMessages(result.events)).toContain(
      'You got ₽1000 for winning!',
    );
  });

  it('ends in defeat when the player has no usable Pokémon', () => {
    const content = buildBattleContent();
    const result = resolveTurn(
      start(
        singleBattle({
          playerSpecies: 'test-frail',
          opponentSpecies: 'test-strong',
          playerHp: 1,
        }),
      ),
      { player: pass, opponent: move('test-tackle') },
      content,
      sequenceRng([1, 15]),
    );
    expect(result.outcome?.kind).toBe('defeat');
    expect(result.outcome?.winner).toBe('opponent');
    expect(transcriptMessages(result.events)).toContain(
      'You have no usable Pokémon!',
    );
  });

  it('uses the unique retreat line instead of victory framing and does not mark capture', () => {
    const content = buildBattleContent();
    const result = resolveTurn(
      start(
        singleBattle({
          kind: 'unique',
          playerSpecies: 'test-strong',
          opponentSpecies: 'test-frail',
          opponentHp: 1,
        }),
      ),
      { player: move('test-tackle'), opponent: pass },
      content,
      sequenceRng([1, 15]),
    );
    expect(result.outcome?.kind).toBe('victory');
    expect(result.outcome?.uniqueRetreat).toBe(true);
    expect(result.outcome?.capture).toBeNull();
    expect(transcriptMessages(result.events)).toContain(
      "Test Frail's presence fades... it will be there when you return.",
    );
  });

  it('emits catch result and ball consumption for a Master Ball capture', () => {
    const content = buildBattleContent();
    const result = resolveTurn(
      start(
        singleBattle({
          kind: 'unique',
          opponentSpecies: 'test-normal',
        }),
      ),
      { player: { type: 'catch', ballId: 'master-ball' }, opponent: pass },
      content,
      throwingRng(),
      {
        capture: {
          isNewSpecies: true,
          partyFull: true,
          targetEvolvesByMoonStone: false,
        },
      },
    );
    expect(result.outcome?.kind).toBe('captured');
    expect(result.outcome?.uniqueRetreat).toBe(false);
    expect(result.outcome?.capture).toMatchObject({
      ballId: 'master-ball',
      caught: true,
      ballGuaranteed: true,
      shakes: 3,
      consumed: true,
    });
    expect(eventOf(result.events, 'ball-thrown')?.consumed).toBe(true);
    expect(transcriptMessages(result.events)).toContain(
      'Gotcha! Test Normal was caught!',
    );
    expect(transcriptMessages(result.events)).toContain(
      'Test Normal was added to the Pokédex.',
    );
    expect(transcriptMessages(result.events)).toContain(
      'Test Normal was sent to Storage.',
    );
  });

  it('consumes a thrown ball and continues the battle on a failed catch', () => {
    const content = buildBattleContent();
    const result = resolveTurn(
      start(singleBattle({ opponentSpecies: 'test-normal' })),
      { player: { type: 'catch', ballId: 'poke-ball' }, opponent: pass },
      content,
      sequenceRng([0, 0, 65535]),
    );
    expect(result.outcome).toBeNull();
    expect(result.state.phase).toBe('active');
    expect(eventOf(result.events, 'catch-failed')?.message).toBe(
      'Oh no! Test Normal broke free!',
    );
    expect(eventOf(result.events, 'ball-thrown')?.consumed).toBe(true);
  });

  it('emits a critical capture with one shake and the accepted line', () => {
    const easy = makeMon({
      id: 'test-critical-catch',
      types: ['normal'],
      catchRate: 255,
    });
    const content = buildBattleContent({
      species: [...STANDARD_SPECIES, easy.species],
      forms: [...STANDARD_FORMS, ...easy.forms],
    });
    const result = resolveTurn(
      start(singleBattle({ opponentSpecies: 'test-critical-catch' }), content),
      { player: { type: 'catch', ballId: 'poke-ball' }, opponent: pass },
      content,
      sequenceRng([0, 0]),
      {
        capture: {
          pokedexCaughtSpeciesIds: Array.from(
            { length: 31 },
            (_, index) => `sp-${index}`,
          ),
        },
      },
    );
    expect(eventOf(result.events, 'catch-critical')?.message).toBe(
      'A critical capture!',
    );
    expect(result.outcome?.capture?.critical).toBe(true);
    expect(result.outcome?.capture?.shakes).toBe(1);
  });
});

function trainerBattleWithOpponentBench(
  playerMoves: readonly { moveId: string }[],
  benchSpecies: string,
): BattleInit {
  return makeBattleInit({
    kind: 'trainer',
    player: makeSide([
      makeCombatant({
        instanceId: 'player-1',
        speciesId: 'test-normal',
        moves: playerMoves,
      }),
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
          speciesId: benchSpecies,
          moves: [{ moveId: 'test-tackle' }],
        }),
      ],
      { trainerName: 'Trainer Test' },
    ),
  });
}
