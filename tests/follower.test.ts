import { describe, expect, it } from 'vitest';
import {
  createInitialAppState,
  selectFollower,
  selectFollowerView,
  selectWorldPresentation,
  type AppState,
} from '@pokeworld/application';
import { validateSaveSnapshot } from '@pokeworld/core';
import {
  gameInstance,
  gameSnapshot,
  testGameContent,
} from './support/game-content';
import { testPendingSnapshot } from './support/snapshots';
import { testWorld, testWorldRuntime } from './support/world-fixtures';

const game = testGameContent();

function followerState(
  party: ReturnType<typeof gameInstance>[],
  overrides: Partial<AppState> = {},
): AppState {
  return {
    ...createInitialAppState(),
    slotsLoaded: true,
    phase: 'overworld',
    screen: 'overworld',
    activeSlotId: 'slot-1',
    save: gameSnapshot({ party }),
    world: testWorldRuntime(),
    ...overrides,
  };
}

describe('follower selection', () => {
  it('derives the active lead as the first non-fainted party member in party order', () => {
    const fainted = gameInstance(game, {
      id: 'mon-1',
      speciesId: 'species-a',
      currentHp: 0,
    });
    const second = gameInstance(game, { id: 'mon-2', speciesId: 'species-b' });
    const third = gameInstance(game, { id: 'mon-3', speciesId: 'species-c' });
    const state = followerState([fainted, second, third]);

    expect(selectFollower(state)).toEqual({
      instanceId: 'mon-2',
      speciesId: 'species-b',
      formKey: 'species-b',
    });
    expect(
      selectWorldPresentation(state, testWorld().catalog)?.follower,
    ).toMatchObject({ instanceId: 'mon-2', speciesId: 'species-b' });
  });

  it('re-derives after party reorder, evolution, form change, and fainting', () => {
    const first = gameInstance(game, { id: 'mon-1', speciesId: 'species-a' });
    const second = gameInstance(game, { id: 'mon-2', speciesId: 'species-b' });
    const base = followerState([first, second]);
    if (base.save === null) throw new Error('Expected a save.');
    const withParty = (
      instances: typeof base.save.party.instances,
    ): AppState => ({
      ...base,
      save: { ...base.save!, party: { instances } },
    });

    // Reorder: the new lead is the follower.
    expect(selectFollower(withParty([second, first]))).toMatchObject({
      instanceId: 'mon-2',
      speciesId: 'species-b',
    });

    // Fainting the lead yields the next healthy member.
    expect(
      selectFollower(
        withParty([{ ...first, currentHp: 0 }, second]),
      ),
    ).toMatchObject({ instanceId: 'mon-2', speciesId: 'species-b' });

    // Evolution changes the species and form the follower presents.
    const evolved = {
      ...first,
      speciesId: 'species-b',
      formKey: 'species-b',
    };
    expect(selectFollower(withParty([evolved, second]))).toMatchObject({
      instanceId: 'mon-1',
      speciesId: 'species-b',
      formKey: 'species-b',
    });

    // A persistent form change is reflected immediately while free-walking.
    const changedForm = { ...first, formKey: 'species-a-alternate' };
    expect(selectFollower(withParty([changedForm, second]))).toMatchObject({
      instanceId: 'mon-1',
      speciesId: 'species-a',
      formKey: 'species-a-alternate',
    });
  });

  it('is absent before a starter is chosen and when no party member is healthy', () => {
    const pending: AppState = {
      ...createInitialAppState(),
      phase: 'starter-pending',
      screen: 'starter-select',
      save: testPendingSnapshot(),
    };
    expect(selectFollower(pending)).toBeNull();

    const fainted = gameInstance(game, {
      id: 'mon-1',
      speciesId: 'species-a',
      currentHp: 0,
    });
    expect(selectFollower(followerState([fainted]))).toBeNull();
    expect(selectFollower(followerState([]))).toBeNull();
    expect(selectFollower(createInitialAppState())).toBeNull();
  });

  it('never adds a save field or changes the saved party', () => {
    const first = gameInstance(game, { id: 'mon-1', speciesId: 'species-a' });
    const state = followerState([first]);
    if (state.save === null) throw new Error('Expected a save.');
    const before = structuredClone(state.save);
    const keys = Object.keys(state.save);

    selectFollower(state);
    selectWorldPresentation(state, testWorld().catalog);

    expect(state.save).toEqual(before);
    expect(Object.keys(state.save)).toEqual(keys);
    expect(validateSaveSnapshot(state.save, game.save)).toEqual([]);
  });
});

describe('follower visibility', () => {
  function worldState(
    overrides: Partial<AppState> = {},
  ): { readonly state: AppState; readonly world: ReturnType<typeof testWorldRuntime> } {
    const lead = gameInstance(game, { id: 'mon-1', speciesId: 'species-a' });
    const world = testWorldRuntime();
    return {
      state: followerState([lead], { world, ...overrides }),
      world,
    };
  }

  it('hides in battle', () => {
    const { state } = worldState();
    const inBattle: AppState = {
      ...state,
      battle: {} as NonNullable<AppState['battle']>,
    };
    expect(selectFollower(inBattle)).toBeNull();
    expect(selectFollowerView(inBattle)).toMatchObject({
      instanceId: 'mon-1',
      visible: false,
      hiddenReason: 'battle',
    });
    expect(
      selectFollowerView({ ...state, blockers: ['battle'] }),
    ).toMatchObject({ visible: false, hiddenReason: 'battle' });
  });

  it('hides in full-screen menus and the message log', () => {
    const { state } = worldState();
    expect(
      selectFollowerView({
        ...state,
        screen: 'party',
        menuStack: ['party'],
      }),
    ).toMatchObject({ visible: false, hiddenReason: 'menu' });
    expect(
      selectFollowerView({ ...state, menuStack: ['pause'] }),
    ).toMatchObject({ visible: false, hiddenReason: 'menu' });
    expect(
      selectFollowerView({
        ...state,
        messageLog: { ...state.messageLog, open: true },
      }),
    ).toMatchObject({ visible: false, hiddenReason: 'menu' });
  });

  it('hides during authored cutscenes and scripted beats', () => {
    const { state } = worldState();
    expect(
      selectFollowerView({ ...state, blockers: ['cutscene'] }),
    ).toMatchObject({ visible: false, hiddenReason: 'cutscene' });
    expect(
      selectFollowerView({ ...state, blockers: ['scripted'] }),
    ).toMatchObject({ visible: false, hiddenReason: 'scripted' });
    expect(
      selectFollowerView({
        ...state,
        evolution: {
          offers: [],
          index: 0,
          selectedOutcomeId: null,
          scene: null,
          refusal: null,
        },
      }),
    ).toMatchObject({ visible: false, hiddenReason: 'scripted' });
  });

  it('stays standing during an ordinary dialogue box', () => {
    const { state } = worldState();
    const talking: AppState = {
      ...state,
      dialogue: {} as NonNullable<AppState['dialogue']>,
    };
    expect(selectFollowerView(talking)).toMatchObject({
      instanceId: 'mon-1',
      visible: true,
      hiddenReason: null,
    });
  });

  it('hides during a map transition and while using a field-ability traversal', () => {
    const { state, world } = worldState();
    expect(
      selectFollowerView({
        ...state,
        world: { ...world, transitioning: true },
      }),
    ).toMatchObject({ visible: false, hiddenReason: 'transition' });
    for (const traversal of ['swim-dive', 'climb', 'glide'] as const) {
      expect(
        selectFollowerView({
          ...state,
          world: { ...world, traversal },
        }),
      ).toMatchObject({ visible: false, hiddenReason: 'traversal' });
    }
    // The bike/dash upgrade is still ordinary free walk.
    expect(
      selectFollowerView({
        ...state,
        world: { ...world, traversal: 'bike-dash' },
      }),
    ).toMatchObject({ visible: true, hiddenReason: null });
  });

  it('is not shown outside free walk, but still derives from the party', () => {
    const { state } = worldState();
    const handoff: AppState = { ...state, phase: 'handoff', screen: 'handoff' };
    expect(selectFollowerView(handoff)).toMatchObject({
      instanceId: 'mon-1',
      visible: false,
      hiddenReason: 'not-in-world',
    });
  });
});
