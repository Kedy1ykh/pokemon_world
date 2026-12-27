import { describe, expect, it } from 'vitest';
import {
  createInitialAppState,
  handleAppCommand,
  type AppCommand,
  type AppState,
} from '@pokeworld/application';
import { validateSaveSnapshot, type SaveSnapshot } from '@pokeworld/core';
import {
  gameInstance,
  gameSnapshot,
  testGameContent,
} from './support/game-content';

const game = testGameContent();

function menuState(
  snapshot: SaveSnapshot,
  overrides: Partial<AppState> = {},
): AppState {
  return {
    ...createInitialAppState(),
    slotsLoaded: true,
    phase: 'overworld',
    screen: 'overworld',
    activeSlotId: 'slot-1',
    save: snapshot,
    menuStack: ['party'],
    ...overrides,
  };
}

function run(state: AppState, command: AppCommand) {
  return handleAppCommand(state, command, { game });
}

function expectValidSave(snapshot: SaveSnapshot): void {
  expect(validateSaveSnapshot(snapshot, game.save)).toEqual([]);
}

function party(...ids: string[]): ReturnType<typeof gameInstance>[] {
  return ids.map((id) => gameInstance(game, { id, speciesId: 'species-a' }));
}

describe('Party reorder command', () => {
  it('reorders Party members by instance id without touching other sections', () => {
    const state = menuState(gameSnapshot({ party: party('mon-1', 'mon-2', 'mon-3') }));
    const outcome = run(state, {
      type: 'party.reorder',
      instanceId: 'mon-1',
      toIndex: 2,
    });
    expect(
      outcome.state.save!.party.instances.map((instance) => instance.id),
    ).toEqual(['mon-2', 'mon-3', 'mon-1']);
    expect(Object.keys(outcome.state.save!)).toEqual(
      Object.keys(state.save!),
    );
    expectValidSave(outcome.state.save!);
    expect(outcome.state.notice?.code).toBe('notice.party-reordered');
    expect(outcome.state.error).toBeNull();
  });

  it('refuses an out-of-range index, a missing instance, or a Storage instance', () => {
    const stored = gameInstance(game, { id: 'stored', speciesId: 'species-b' });
    const state = menuState(
      gameSnapshot({ party: party('mon-1', 'mon-2'), boxes: [[stored]] }),
    );
    for (const command of [
      { type: 'party.reorder', instanceId: 'mon-1', toIndex: 9 },
      { type: 'party.reorder', instanceId: 'missing', toIndex: 0 },
      { type: 'party.reorder', instanceId: 'stored', toIndex: 0 },
    ] as const) {
      const outcome = run(state, command);
      expect(outcome.state.save).toEqual(state.save);
      expect(outcome.state.error?.code).toBe('error.party-failed');
    }
  });

  it('is ignored while no menu is open', () => {
    const state = menuState(gameSnapshot({ party: party('mon-1', 'mon-2') }), {
      menuStack: [],
    });
    const outcome = run(state, {
      type: 'party.reorder',
      instanceId: 'mon-1',
      toIndex: 1,
    });
    expect(outcome.state.save).toEqual(state.save);
    expect(outcome.state.error).toBeNull();
    expect(outcome.state.notice).toBeNull();
  });
});

describe('Pokémon rename command', () => {
  it('renames Party and Storage instances and clears with blank input', () => {
    const state = menuState(
      gameSnapshot({
        party: party('mon-1'),
        boxes: [[gameInstance(game, { id: 'stored', speciesId: 'species-b' })]],
      }),
    );
    const partyRenamed = run(state, {
      type: 'pokemon.rename',
      instanceId: 'mon-1',
      name: '  Mochi  ',
    });
    expect(partyRenamed.state.save!.party.instances[0]!.nickname).toBe('Mochi');
    expectValidSave(partyRenamed.state.save!);
    expect(partyRenamed.state.notice?.code).toBe('notice.pokemon-renamed');

    const storageRenamed = run(state, {
      type: 'pokemon.rename',
      instanceId: 'stored',
      name: 'Boxy',
    });
    expect(
      storageRenamed.state.save!.boxes.boxes[0]!.instances[0]!.nickname,
    ).toBe('Boxy');

    const cleared = run(partyRenamed.state, {
      type: 'pokemon.rename',
      instanceId: 'mon-1',
      name: '   ',
    });
    expect(cleared.state.save!.party.instances[0]!.nickname).toBeNull();
  });

  it('refuses invalid names and unknown instances', () => {
    const state = menuState(gameSnapshot({ party: party('mon-1') }));
    const invalid = run(state, {
      type: 'pokemon.rename',
      instanceId: 'mon-1',
      name: 'This name is far too long',
    });
    expect(invalid.state.save).toEqual(state.save);
    expect(invalid.state.error?.code).toBe('error.nickname-invalid');

    const missing = run(state, {
      type: 'pokemon.rename',
      instanceId: 'missing',
      name: 'Mochi',
    });
    expect(missing.state.save).toEqual(state.save);
    expect(missing.state.error?.code).toBe('error.pokemon-failed');
  });
});

describe('Storage box rename command', () => {
  it('renames a box and refuses invalid names or unknown boxes', () => {
    const state = menuState(
      gameSnapshot({
        boxes: [[gameInstance(game, { id: 'stored', speciesId: 'species-a' })]],
      }),
    );
    const renamed = run(state, {
      type: 'storage.renameBox',
      boxId: 'box-1',
      name: '  Friends  ',
    });
    expect(renamed.state.save!.boxes.boxes[0]!.name).toBe('Friends');
    expectValidSave(renamed.state.save!);
    expect(renamed.state.notice?.code).toBe('notice.box-renamed');

    const invalid = run(state, {
      type: 'storage.renameBox',
      boxId: 'box-1',
      name: '',
    });
    expect(invalid.state.save).toEqual(state.save);
    expect(invalid.state.error?.code).toBe('error.box-name-invalid');

    const missing = run(state, {
      type: 'storage.renameBox',
      boxId: 'box-9',
      name: 'Friends',
    });
    expect(missing.state.save).toEqual(state.save);
    expect(missing.state.error?.code).toBe('error.storage-failed');
  });
});

describe('Pokémon release command', () => {
  it('releases an ordinary Party or Storage instance and keeps save sections', () => {
    const state = menuState(
      gameSnapshot({
        party: party('mon-1', 'mon-2'),
        boxes: [[gameInstance(game, { id: 'stored', speciesId: 'species-b' })]],
      }),
    );
    const partyReleased = run(state, {
      type: 'pokemon.release',
      instanceId: 'mon-1',
    });
    expect(
      partyReleased.state.save!.party.instances.map((instance) => instance.id),
    ).toEqual(['mon-2']);
    expect(Object.keys(partyReleased.state.save!)).toEqual(
      Object.keys(state.save!),
    );
    expectValidSave(partyReleased.state.save!);
    expect(partyReleased.state.notice?.code).toBe('notice.pokemon-released');

    const storageReleased = run(state, {
      type: 'pokemon.release',
      instanceId: 'stored',
    });
    expect(storageReleased.state.save!.boxes.boxes[0]!.instances).toEqual([]);
    expect(
      storageReleased.state.save!.party.instances.map((instance) => instance.id),
    ).toEqual(['mon-1', 'mon-2']);
    expectValidSave(storageReleased.state.save!);
  });

  it('exercises the domain refusal for a Legendary or Mythical instance', () => {
    const unique = gameInstance(game, {
      id: 'unique',
      speciesId: 'unique-a',
      level: 20,
    });
    const state = menuState(
      gameSnapshot({
        party: [unique],
        boxes: [[gameInstance(game, { id: 'stored', speciesId: 'species-b' })]],
      }),
    );
    const partyRefused = run(state, {
      type: 'pokemon.release',
      instanceId: 'unique',
    });
    expect(partyRefused.state.save).toEqual(state.save);
    expect(partyRefused.state.error?.code).toBe('error.unique-release-refused');

    const storedUnique = gameInstance(game, {
      id: 'stored-unique',
      speciesId: 'unique-b',
    });
    const storedState = menuState(
      gameSnapshot({ boxes: [[storedUnique]] }),
    );
    const storageRefused = run(storedState, {
      type: 'pokemon.release',
      instanceId: 'stored-unique',
    });
    expect(storageRefused.state.save).toEqual(storedState.save);
    expect(storageRefused.state.error?.code).toBe(
      'error.unique-release-refused',
    );
  });

  it('refuses an unknown instance and is ignored without an open menu', () => {
    const state = menuState(gameSnapshot({ party: party('mon-1') }));
    const missing = run(state, {
      type: 'pokemon.release',
      instanceId: 'missing',
    });
    expect(missing.state.save).toEqual(state.save);
    expect(missing.state.error?.code).toBe('error.pokemon-failed');

    const closed = menuState(gameSnapshot({ party: party('mon-1') }), {
      menuStack: [],
    });
    const ignored = run(closed, {
      type: 'pokemon.release',
      instanceId: 'mon-1',
    });
    expect(ignored.state.save).toEqual(closed.save);
    expect(ignored.state.error).toBeNull();
  });
});
