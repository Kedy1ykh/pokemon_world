import { describe, expect, it, vi } from 'vitest';
import {
  createInitialAppState,
  createStore,
  installWorldAudioDirector,
  selectAmbienceId,
  selectWorldMusicId,
  type AppState,
} from '@pokeworld/application';
import type { RuntimeMapRecord } from '@pokeworld/core';
import {
  testTownMap,
  testWorld,
  testWorldRuntime,
} from './support/world-fixtures';

function stateWithMap(map: RuntimeMapRecord): AppState {
  return {
    ...createInitialAppState(),
    phase: 'overworld',
    world: testWorldRuntime({ mapId: map.id, map }),
  };
}

function audioDouble() {
  return {
    playMusic: vi.fn(async () => undefined),
    playAmbience: vi.fn(async () => undefined),
    stopAmbience: vi.fn(async () => undefined),
  };
}

describe('world audio', () => {
  it('selects music and ambience from the authored map environment', () => {
    const townMap = testTownMap();
    const fieldMap: RuntimeMapRecord = {
      ...townMap,
      id: 'test-field',
      name: 'Test Field',
      environment: 'field',
    };
    const interiorMap: RuntimeMapRecord = {
      ...townMap,
      id: 'test-interior',
      name: 'Test Interior',
      environment: 'interior',
    };
    const catalog = testWorld().catalog;
    const town = stateWithMap(townMap);
    expect(selectWorldMusicId(town, catalog)).toBe('music:town');
    expect(selectAmbienceId(town)).toBe('ambience:town');

    const field = stateWithMap(fieldMap);
    expect(selectWorldMusicId(field, catalog)).toBe('music:field-hearthplain');
    expect(selectAmbienceId(field)).toBe('ambience:field-outdoor');

    const interior = stateWithMap(interiorMap);
    expect(selectWorldMusicId(interior, catalog)).toBe('music:town');
    expect(selectAmbienceId(interior)).toBeNull();

    const title = createInitialAppState();
    expect(selectWorldMusicId(title, catalog)).toBeNull();
    expect(selectAmbienceId(title)).toBeNull();
  });

  it('drives music and ambience across town, field and interior map changes', () => {
    const townMap = testTownMap();
    const fieldMap: RuntimeMapRecord = {
      ...townMap,
      id: 'test-field',
      name: 'Test Field',
      environment: 'field',
    };
    const interiorMap: RuntimeMapRecord = {
      ...townMap,
      id: 'test-interior',
      name: 'Test Interior',
      environment: 'interior',
    };
    const audio = audioDouble();
    const store = createStore(stateWithMap(townMap));
    const dispose = installWorldAudioDirector({
      store,
      audio,
      catalog: testWorld().catalog,
    });

    expect(audio.playMusic).toHaveBeenCalledWith('music:town');
    expect(audio.playAmbience).toHaveBeenCalledWith('ambience:town');

    audio.playMusic.mockClear();
    audio.playAmbience.mockClear();
    audio.stopAmbience.mockClear();
    store.setState(stateWithMap(fieldMap));
    expect(audio.playMusic).toHaveBeenCalledWith('music:field-hearthplain');
    expect(audio.playAmbience).toHaveBeenCalledWith('ambience:field-outdoor');

    audio.playMusic.mockClear();
    audio.playAmbience.mockClear();
    audio.stopAmbience.mockClear();
    store.setState(stateWithMap(interiorMap));
    expect(audio.playMusic).toHaveBeenCalledWith('music:town');
    expect(audio.playAmbience).not.toHaveBeenCalled();
    expect(audio.stopAmbience).toHaveBeenCalled();

    audio.stopAmbience.mockClear();
    store.setState({ ...stateWithMap(interiorMap), phase: 'title', world: null });
    expect(audio.stopAmbience).toHaveBeenCalled();

    dispose();
  });
});
