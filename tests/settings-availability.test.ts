import { describe, expect, it } from 'vitest';
import {
  createInitialAppState,
  handleAppCommand,
  type AppCommand,
  type AppState,
} from '@pokeworld/application';
import { startDialogueCursor } from '@pokeworld/core';
import { gameSnapshot } from './support/game-content';
import { testTownMap, TOWN_START } from './support/world-fixtures';

function titleState(): AppState {
  return { ...createInitialAppState(), slotsLoaded: true };
}

function overworldState(): AppState {
  return {
    ...createInitialAppState(),
    slotsLoaded: true,
    phase: 'overworld',
    screen: 'overworld',
    activeSlotId: 'slot-1',
    save: gameSnapshot(),
    world: {
      mapId: 'test-town',
      map: testTownMap(),
      zoneId: 'hearthplain',
      subAreaId: 'starter-town',
      anchorId: 'town-start',
      player: TOWN_START,
      transitioning: false,
      spawns: {
        mapId: 'test-town',
        timePhase: 'day',
        weather: 'clear',
        spawns: [],
        defeatedSpawnIds: [],
      },
      fastTravelDisabledReason: null,
    },
  };
}

function pausedState(): AppState {
  return { ...overworldState(), screen: 'pause', menuStack: ['pause'] };
}

function openSettings(state: AppState) {
  return handleAppCommand(
    state,
    { type: 'menu.openScreen', screen: 'settings' } satisfies AppCommand,
    {},
  );
}

describe('Settings availability', () => {
  it('opens from the title and returns to the title', () => {
    const opened = openSettings(titleState());
    expect(opened.state.screen).toBe('settings');
    expect(opened.state.menuStack).toEqual(['settings']);
    expect(opened.state.error).toBeNull();
    const closed = handleAppCommand(opened.state, { type: 'menu.back' }, {});
    expect(closed.state.screen).toBe('title');
    expect(closed.state.menuStack).toEqual([]);
  });

  it('opens from the pause hub and unwinds back to it', () => {
    const opened = openSettings(pausedState());
    expect(opened.state.screen).toBe('settings');
    expect(opened.state.menuStack).toEqual(['pause', 'settings']);
    const closed = handleAppCommand(opened.state, { type: 'menu.back' }, {});
    expect(closed.state.screen).toBe('pause');
    expect(closed.state.menuStack).toEqual(['pause']);
  });

  it('refuses in battle and cutscene dialogue', () => {
    const battle = openSettings({
      ...pausedState(),
      blockers: ['battle'],
    });
    expect(battle.state.screen).toBe('pause');
    expect(battle.state.error?.code).toBe('error.menu-unavailable');

    const cursor = startDialogueCursor(0, [
      { kind: 'line', text: 'Hold on.' },
    ]).cursor;
    const cutscene = openSettings({
      ...pausedState(),
      dialogue: {
        scriptId: 'script-1',
        variantIndex: 0,
        variantId: null,
        cursor,
        castNames: {},
        handoffLocation: null,
      },
    });
    expect(cutscene.state.screen).toBe('pause');
    expect(cutscene.state.error?.code).toBe('error.menu-unavailable');
  });
});
