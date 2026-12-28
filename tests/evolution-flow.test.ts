import { describe, expect, it } from 'vitest';
import {
  createBattle,
  type EvolutionOffer,
  type GameContent,
} from '@pokeworld/core';
import {
  createInitialAppState,
  handleAppCommand,
  type AppCommand,
  type AppState,
  type BattleRuntimeState,
  type CommandOutcome,
} from '@pokeworld/application';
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
import { testWorld, testWorldRuntime } from './support/world-fixtures';

const content: GameContent = testGameContent();
const world = testWorld();

function offer(
  overrides: Partial<EvolutionOffer> = {},
): EvolutionOffer {
  return {
    instanceId: 'member',
    sourceFormKey: 'species-a',
    instanceName: 'Mochi',
    available: true,
    options: [
      {
        outcomeId: 'evo-a-b',
        targetFormKey: 'species-b',
        targetSpeciesId: 'species-b',
        targetName: 'Species B',
        disabled: false,
        disabledReason: null,
      },
    ],
    ...overrides,
  };
}

function overworld(overrides: Partial<AppState> = {}): AppState {
  return {
    ...createInitialAppState(),
    slotsLoaded: true,
    phase: 'overworld',
    screen: 'overworld',
    activeSlotId: 'slot-1',
    save: gameSnapshot({ party: [gameInstance(content, { id: 'member', level: 6 })] }),
    world: testWorldRuntime(),
    ...overrides,
  };
}

function evolving(offers: readonly EvolutionOffer[] = [offer()]): AppState {
  return overworld({
    evolution: {
      offers,
      index: 0,
      selectedOutcomeId: offers[0]?.options.find((option) => !option.disabled)
        ?.outcomeId ?? null,
      scene: null,
      refusal: null,
    },
    blockers: ['scripted'],
  });
}

function run(state: AppState, command: AppCommand): CommandOutcome {
  return handleAppCommand(state, command, {
    game: content,
    world: world.catalog,
  });
}

function runWith(
  state: AppState,
  command: AppCommand,
  game: GameContent,
): CommandOutcome {
  return handleAppCommand(state, command, {
    game,
    world: world.catalog,
  });
}

describe('evolution confirmation and queue', () => {
  it('confirms the target, plays the three beats, and commits only at the reveal', () => {
    let state = evolving();
    const confirmed = run(state, { type: 'evolution.confirm' });
    state = confirmed.state;
    expect(state.evolution?.scene).toMatchObject({
      beat: 1,
      instanceName: 'Mochi',
      targetName: 'Species B',
      startCaption: 'What? Mochi is evolving!',
      endCaption: 'Mochi evolved into Species B!',
      revealRequested: false,
      committed: false,
    });
    expect(state.messageLog.entries.at(-1)).toMatchObject({
      kind: 'progress',
      text: 'What? Mochi is evolving!',
    });
    expect(confirmed.effects).toEqual([
      { type: 'audio.playSfx', assetId: 'sfx:evolution' },
    ]);

    const beatTwo = run(state, { type: 'evolution.advance' });
    state = beatTwo.state;
    expect(state.evolution?.scene?.beat).toBe(2);
    expect(beatTwo.effects).toEqual([]);
    expect(state.messageLog.entries.at(-1)?.text).toBe(
      'What? Mochi is evolving!',
    );

    const reveal = run(state, { type: 'evolution.advance' });
    state = reveal.state;
    expect(state.evolution?.scene).toMatchObject({
      beat: 3,
      revealRequested: true,
    });
    expect(state.messageLog.entries.at(-1)).toMatchObject({
      kind: 'progress',
      text: 'Mochi evolved into Species B!',
    });
    expect(reveal.effects).toEqual([
      { type: 'audio.playCry', formKey: 'species-b' },
      {
        type: 'evolution.commit',
        instanceId: 'member',
        outcomeId: 'evo-a-b',
      },
    ]);

    const committed = run(state, {
      type: 'internal.evolutionCommitted',
      ok: true,
      instanceId: 'member',
      outcomeId: 'evo-a-b',
      uniqueSlotFilled: false,
    });
    state = committed.state;
    expect(state.evolution?.scene?.committed).toBe(true);
    expect(state.evolution).not.toBeNull();
    expect(committed.effects).toEqual([]);

    const done = run(state, { type: 'evolution.advance' });
    expect(done.state.evolution).toBeNull();
    expect(done.state.blockers).toEqual([]);
    expect(done.state.pendingEvolution).toBeNull();
    expect(done.effects).toEqual([]);
  });

  it('cancels without any write, state change, or re-nag', () => {
    const before = evolving();
    const result = run(before, { type: 'evolution.cancel' });
    expect(result.state.evolution).toBeNull();
    expect(result.state.save).toBe(before.save);
    expect(result.state.messageLog).toEqual(before.messageLog);
    expect(result.state.progressBox).toBeNull();
    expect(result.state.blockers).toEqual([]);
    expect(result.effects).toEqual([]);
  });

  it('lists branches and refuses a disabled target; selection is explicit', () => {
    const branched = offer({
      options: [
        {
          outcomeId: 'evo-filled',
          targetFormKey: 'unique-b',
          targetSpeciesId: 'unique-b',
          targetName: 'Unique B',
          disabled: true,
          disabledReason: 'unique-slot-filled',
        },
        {
          outcomeId: 'evo-a-b',
          targetFormKey: 'species-b',
          targetSpeciesId: 'species-b',
          targetName: 'Species B',
          disabled: false,
          disabledReason: null,
        },
        {
          outcomeId: 'evo-a-c',
          targetFormKey: 'species-c',
          targetSpeciesId: 'species-c',
          targetName: 'Species C',
          disabled: false,
          disabledReason: null,
        },
      ],
    });
    let state = evolving([branched]);
    expect(state.evolution?.selectedOutcomeId).toBe('evo-a-b');
    const choseDisabled = run(state, {
      type: 'evolution.select',
      outcomeId: 'evo-filled',
    });
    expect(choseDisabled.state.evolution?.selectedOutcomeId).toBe('evo-a-b');
    const chose = run(state, { type: 'evolution.select', outcomeId: 'evo-a-c' });
    state = chose.state;
    expect(state.evolution?.selectedOutcomeId).toBe('evo-a-c');
    const confirmed = run(state, { type: 'evolution.confirm' });
    expect(confirmed.state.evolution?.scene?.targetName).toBe('Species C');
  });

  it('turns a refused reveal commit into a GBA refusal line and moves on', () => {
    const before = evolving();
    const beforeSave = before.save;
    let state = before;
    state = run(state, { type: 'evolution.confirm' }).state;
    state = run(state, { type: 'evolution.advance' }).state;
    state = run(state, { type: 'evolution.advance' }).state;
    const refused = run(state, {
      type: 'internal.evolutionCommitted',
      ok: false,
      instanceId: 'member',
      outcomeId: 'evo-a-b',
      uniqueSlotFilled: false,
      reason: 'unique-slot-filled',
    });
    state = refused.state;
    expect(state.evolution?.scene).toBeNull();
    expect(state.evolution?.refusal).toEqual({
      outcomeId: 'evo-a-b',
      text: "Mochi can't evolve because you already have Species B.",
    });
    expect(state.messageLog.entries.at(-1)).toMatchObject({
      kind: 'progress',
      text: "Mochi can't evolve because you already have Species B.",
    });
    const dismissed = run(state, { type: 'evolution.advance' });
    expect(dismissed.state.evolution).toBeNull();
    expect(dismissed.state.save).toBe(beforeSave);
  });

  it('Esc/Back skips the scene to the end but still reveals and commits', () => {
    let state = run(evolving(), { type: 'evolution.confirm' }).state;
    const skipped = run(state, { type: 'evolution.skip' });
    state = skipped.state;
    expect(state.evolution?.scene).toMatchObject({
      beat: 3,
      revealRequested: true,
      skipRequested: true,
    });
    expect(skipped.effects).toEqual([
      { type: 'audio.playCry', formKey: 'species-b' },
      {
        type: 'evolution.commit',
        instanceId: 'member',
        outcomeId: 'evo-a-b',
      },
    ]);
    const committed = run(state, {
      type: 'internal.evolutionCommitted',
      ok: true,
      instanceId: 'member',
      outcomeId: 'evo-a-b',
      uniqueSlotFilled: false,
    });
    expect(committed.state.evolution).toBeNull();
    expect(committed.state.blockers).toEqual([]);
  });

  it('plays the acquisition stinger after a unique-slot evolution completes', () => {
    let state = evolving();
    state = run(state, { type: 'evolution.confirm' }).state;
    state = run(state, { type: 'evolution.advance' }).state;
    state = run(state, { type: 'evolution.advance' }).state;
    state = run(state, {
      type: 'internal.evolutionCommitted',
      ok: true,
      instanceId: 'member',
      outcomeId: 'evo-a-b',
      uniqueSlotFilled: true,
    }).state;
    const done = run(state, { type: 'evolution.advance' });
    expect(done.state.evolution).toBeNull();
    expect(done.effects).toEqual([
      { type: 'audio.playStinger', assetId: 'stinger:acquisition' },
    ]);
  });

  it('processes offers in party order one at a time and stops after one per member', () => {
    const second = offer({ instanceId: 'second', instanceName: 'Second' });
    let state = evolving([offer(), second]);
    state = run(state, { type: 'evolution.cancel' }).state;
    expect(state.evolution?.index).toBe(1);
    expect(state.evolution?.offers[1]?.instanceId).toBe('second');
    expect(state.evolution?.scene).toBeNull();
    state = run(state, { type: 'evolution.cancel' }).state;
    expect(state.evolution).toBeNull();
  });
});

describe('field evolution actions', () => {
  function itemGame(): GameContent {
    const base = testGameContent({
      evolutionOutcomes: [
        {
          id: 'evo-item-a-b',
          sourceFormKey: 'species-a',
          targetFormKey: 'species-b',
          method: 'use-item',
          conditions: [],
          itemUse: { itemId: 'fire-stone', consumed: true },
          cancellable: true,
          designText: 'use a Fire Stone',
        },
      ],
    });
    return {
      save: {
        ...base.save,
        itemIds: [...base.save.itemIds, 'fire-stone'],
      },
      progression: base.progression,
    };
  }

  function openParty(state: AppState): AppState {
    return {
      ...state,
      menuStack: ['party'],
      screen: 'party',
    };
  }

  it('starts a cancelable item evolution offer without consuming the item yet', () => {
    const game = itemGame();
    const member = gameInstance(game, {
      id: 'member',
      speciesId: 'species-a',
      level: 6,
    });
    const snapshot = gameSnapshot({
      party: [member],
      bag: {
        items: [{ itemId: 'fire-stone', quantity: 1 }],
        keyItems: [],
        tms: [],
      },
    });
    const before = openParty(overworld({ save: snapshot }));
    const started = runWith(
      before,
      { type: 'item.use', itemId: 'fire-stone', instanceId: 'member' },
      game,
    );
    expect(started.state.evolution?.offers[0]?.options[0]).toMatchObject({
      outcomeId: 'evo-item-a-b',
      targetFormKey: 'species-b',
    });
    expect(started.state.save).toBe(before.save);
    expect(started.state.save?.bag.items).toEqual([
      { itemId: 'fire-stone', quantity: 1 },
    ]);

    const cancelled = runWith(
      started.state,
      { type: 'evolution.cancel' },
      game,
    );
    expect(cancelled.state.evolution).toBeNull();
    expect(cancelled.state.save).toBe(before.save);
  });

  it('refuses an evolution item use when the target cannot evolve with it', () => {
    const game = itemGame();
    const member = gameInstance(game, {
      id: 'member',
      speciesId: 'species-c',
      level: 6,
    });
    const snapshot = gameSnapshot({
      party: [member],
      bag: {
        items: [{ itemId: 'fire-stone', quantity: 1 }],
        keyItems: [],
        tms: [],
      },
    });
    const before = openParty(overworld({ save: snapshot }));
    const refused = runWith(
      before,
      { type: 'item.use', itemId: 'fire-stone', instanceId: 'member' },
      game,
    );
    expect(refused.state.evolution).toBeNull();
    expect(refused.state.save).toBe(before.save);
  });

  it('offers the level-100 summary Evolve action and refuses it below the cap', () => {
    const ready = gameInstance(content, {
      id: 'member',
      speciesId: 'species-a',
      level: 100,
    });
    const readyState = openParty(
      overworld({ save: gameSnapshot({ party: [ready] }) }),
    );
    const offered = run(readyState, {
      type: 'evolution.request',
      instanceId: 'member',
    });
    expect(offered.state.evolution?.offers[0]?.instanceId).toBe('member');
    expect(offered.state.evolution?.offers[0]?.options.length).toBeGreaterThan(0);

    const below = gameInstance(content, {
      id: 'member',
      speciesId: 'species-a',
      level: 99,
    });
    const belowState = openParty(
      overworld({ save: gameSnapshot({ party: [below] }) }),
    );
    expect(
      run(belowState, { type: 'evolution.request', instanceId: 'member' }).state
        .evolution,
    ).toBeNull();
  });

  it('does not start field evolutions while a battle blocks the menus', () => {
    const member = gameInstance(content, {
      id: 'member',
      speciesId: 'species-a',
      level: 100,
    });
    const snapshot = gameSnapshot({
      party: [member],
      bag: {
        items: [{ itemId: 'fire-stone', quantity: 1 }],
        keyItems: [],
        tms: [],
      },
    });
    const blocked = openParty(
      overworld({ save: snapshot, blockers: ['battle'] }),
    );
    expect(
      run(blocked, { type: 'evolution.request', instanceId: 'member' }).state
        .evolution,
    ).toBeNull();
    expect(
      run(blocked, {
        type: 'item.use',
        itemId: 'fire-stone',
        instanceId: 'member',
      }).state.evolution,
    ).toBeNull();
  });

  it('counts overworld steps for a member with a steps-gated evolution', () => {
    const game = testGameContent({
      evolutionOutcomes: [
        {
          id: 'evo-steps-a-b',
          sourceFormKey: 'species-a',
          targetFormKey: 'species-b',
          method: 'level-up',
          conditions: [{ kind: 'steps', minimum: 2, inParty: true }],
          cancellable: true,
          designText: 'level up after two steps in the party',
        },
      ],
    });
    const member = gameInstance(game, {
      id: 'member',
      speciesId: 'species-a',
      level: 6,
    });
    const before = overworld({
      save: gameSnapshot({ party: [member] }),
    });
    const stepped = runWith(
      before,
      { type: 'world.step', direction: 'down' },
      game,
    );
    expect(
      stepped.state.save?.party.instances[0]?.evolutionCounters.partySteps,
    ).toBe(1);
  });
});

describe('post-battle result lines in the GBA system box', () => {
  function finishedBattleState(
    overrides: Partial<AppState> = {},
  ): AppState {
    const battleContent = buildGameBattleContent(undefined, content);
    const member = gameInstance(content, {
      id: 'member',
      speciesId: 'species-a',
      level: 6,
    });
    const created = createBattle(
      makeBattleInit({
        kind: 'wild',
        player: battleSideFromInstances([member], battleContent),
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
    const battle: BattleRuntimeState = {
      battleId: 'battle-1',
      kind: 'wild',
      spawnId: 'wild-1',
      backdrop: 'grassland',
      opponentSpeciesId: 'species-b',
      opponentFormKey: 'species-b',
      state: created.state,
      beats: [],
      eventId: 1,
      reward: {
        pendingMoveLearn: null,
        lines: [
          {
            kind: 'level-up',
            message: 'Mochi grew to Lv. 6!',
            instanceId: 'member',
            level: 6,
          },
          {
            kind: 'move-learned',
            message: 'Mochi learned Move D!',
            instanceId: 'member',
            moveId: 'move-d',
          },
        ],
        resultBeats: [],
        acquisition: null,
        deferredEvolutionCheck: false,
        leveledInstanceIds: ['member'],
      },
      finished: true,
    };
    return overworld({
      battle,
      blockers: ['battle'],
      pendingEvolution: { offers: [offer()], afterWhiteout: false },
      save: gameSnapshot({ party: [member] }),
      ...overrides,
    });
  }

  it('closes the battle, shows the result lines before the evolution confirm, and logs Progress', () => {
    const closed = run(finishedBattleState(), { type: 'battle.end' });
    expect(closed.state.battle).toBeNull();
    expect(closed.state.evolution).toBeNull();
    expect(closed.state.progressBox).toEqual({
      lines: ['Mochi grew to Lv. 6!', 'Mochi learned Move D!'],
      index: 0,
    });
    expect(closed.state.blockers).toEqual(['scripted']);
    expect(closed.effects).toEqual([
      { type: 'audio.playMusic', assetId: 'music:town' },
    ]);
    expect(closed.state.messageLog.entries.at(-1)).toMatchObject({
      kind: 'progress',
      text: 'Mochi grew to Lv. 6!',
    });

    const second = run(closed.state, { type: 'progress.advance' });
    expect(second.state.progressBox).toEqual({
      lines: ['Mochi grew to Lv. 6!', 'Mochi learned Move D!'],
      index: 1,
    });
    expect(second.state.evolution).toBeNull();
    expect(second.state.messageLog.entries.at(-1)).toMatchObject({
      kind: 'progress',
      text: 'Mochi learned Move D!',
    });

    const done = run(second.state, { type: 'progress.advance' });
    expect(done.state.progressBox).toBeNull();
    expect(done.state.evolution).toMatchObject({
      index: 0,
      selectedOutcomeId: 'evo-a-b',
      scene: null,
    });
    expect(done.state.pendingEvolution).toBeNull();
    expect(done.state.blockers).toEqual(['scripted']);
  });

  it('keeps a defeated check waiting through battle end until the whiteout restore reports', () => {
    const base = finishedBattleState();
    const waiting = finishedBattleState({
      battle: {
        ...base.battle!,
        reward: {
          ...base.battle!.reward!,
          lines: [],
          resultBeats: [],
        },
      },
      pendingEvolution: { offers: [], afterWhiteout: true },
    });
    const closed = run(waiting, { type: 'battle.end' });
    expect(closed.state.battle).toBeNull();
    expect(closed.state.progressBox).toBeNull();
    expect(closed.state.evolution).toBeNull();
    expect(closed.state.pendingEvolution).toEqual({
      offers: [],
      afterWhiteout: true,
    });
    expect(closed.state.blockers).toEqual([]);

    const checked = run(closed.state, {
      type: 'internal.evolutionChecked',
      offers: [offer()],
    });
    expect(checked.state.evolution?.offers[0]?.instanceId).toBe('member');
    expect(checked.state.pendingEvolution).toBeNull();
  });
});

describe('whiteout-deferred evolution checks', () => {
  it('starts the queue once the restore has finished and offers are ready', () => {
    const waiting = overworld({
      pendingEvolution: { offers: [], afterWhiteout: true },
    });
    const checked = run(waiting, {
      type: 'internal.evolutionChecked',
      offers: [offer()],
    });
    expect(checked.state.battle).toBeNull();
    expect(checked.state.evolution).toMatchObject({
      index: 0,
      selectedOutcomeId: 'evo-a-b',
    });
    expect(checked.state.pendingEvolution).toBeNull();
  });

  it('keeps waiting while the battle or the post-battle box still owns the screen', () => {
    const withBattle = overworld({
      battle: {} as BattleRuntimeState,
      pendingEvolution: { offers: [offer()], afterWhiteout: false },
    });
    const deferred = run(withBattle, {
      type: 'internal.evolutionChecked',
      offers: [offer()],
    });
    expect(deferred.state.evolution).toBeNull();
    expect(deferred.state.pendingEvolution).toEqual({
      offers: [offer()],
      afterWhiteout: false,
    });
  });
});
