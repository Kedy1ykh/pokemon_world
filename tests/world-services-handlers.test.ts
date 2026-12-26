import { describe, expect, it } from 'vitest';
import {
  createInitialAppState,
  handleAppCommand,
  type AppCommand,
  type AppEffect,
  type AppState,
  type MenuScreen,
} from '@pokeworld/application';
import {
  runtimeMapSchema,
  touchSaveSnapshot,
  type RuntimeMapObject,
  type RuntimeMapRecord,
} from '@pokeworld/core';
import { gameSnapshot } from './support/game-content';
import { testTownMap, TOWN_START } from './support/world-fixtures';

function enterSite(id: string, tileX: number, tileY: number): RuntimeMapObject {
  return {
    kind: 'site',
    id,
    x: tileX * 16,
    y: tileY * 16,
    width: 16,
    height: 16,
    siteKind: 'poi',
    label: 'Trigger site',
    interactionId: id,
  };
}

function mapWithSite(): RuntimeMapRecord {
  const base = testTownMap();
  return runtimeMapSchema.parse({
    ...base,
    objects: [...base.objects, enterSite('enter-site', 2, 3)],
  });
}

function overworldState(overrides: Partial<AppState> = {}): AppState {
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
    ...overrides,
  };
}

function run(state: AppState, command: AppCommand) {
  return handleAppCommand(state, command, {});
}

function effectTypes(effects: readonly AppEffect[]): string[] {
  return effects.map((effect) => effect.type);
}

describe('enter interactions, fast-travel guards and post-dialogue autosave', () => {
  it('dispatches an enter interaction for the object stepped on and reveals fog', () => {
    const map = mapWithSite();
    const state = overworldState({
      world: {
        ...overworldState().world!,
        map,
        mapId: 'test-town',
      },
    });
    const outcome = run(state, { type: 'world.step', direction: 'down' });
    expect(outcome.state.world?.player).toEqual({
      tileX: 2,
      tileY: 3,
      facing: 'down',
    });
    const interaction = outcome.effects.find(
      (effect) => effect.type === 'world.interaction',
    );
    expect(interaction).toMatchObject({
      type: 'world.interaction',
      event: 'enter',
      object: { id: 'enter-site' },
    });
    // Fog and discovered POIs are persisted through the canonical world section.
    expect(outcome.state.save?.world.fog['test-town']).toContain('2,2');
    expect(outcome.state.save?.world.fog['test-town']).toContain('2,3');
    expect(outcome.state.save?.world.discoveredPois).toContain('enter-site');
  });

  it('emits an interact interaction with the interact event', () => {
    const map = testTownMap();
    const state = overworldState({
      world: {
        ...overworldState().world!,
        map,
        player: { tileX: 2, tileY: 2, facing: 'up' },
      },
    });
    const outcome = run(state, { type: 'world.interact' });
    expect(outcome.effects).toContainEqual(
      expect.objectContaining({
        type: 'world.interaction',
        event: 'interact',
        object: expect.objectContaining({ id: 'townsfolk' }),
      }),
    );
  });

  it('fast-travels only from the Map screen to a discovered waypoint and explains a disabled map', () => {
    const discovered = {
      ...gameSnapshot(),
    };
    const base = overworldState({
      screen: 'map',
      menuStack: ['map'],
      save: {
        ...discovered,
        world: {
          ...discovered.world,
          discoveredWaypoints: ['millrace-cave-waypoint'],
        },
      },
    });
    const allowed = run(base, {
      type: 'world.fastTravel',
      waypointId: 'millrace-cave-waypoint',
    });
    expect(effectTypes(allowed.effects)).toEqual(['world.fastTravel']);
    expect(allowed.state.world?.transitioning).toBe(true);

    const disabled = run(
      {
        ...base,
        world: {
          ...base.world!,
          fastTravelDisabledReason: 'The Heart-Cut is an instanced interior.',
        },
      },
      { type: 'world.fastTravel', waypointId: 'millrace-cave-waypoint' },
    );
    expect(disabled.effects).toEqual([]);
    expect(disabled.state.error?.code).toBe('error.fast-travel-unavailable');
    expect(disabled.state.world?.transitioning).toBe(false);

    const undiscovered = run(base, {
      type: 'world.fastTravel',
      waypointId: 'old-barrow-waypoint',
    });
    expect(undiscovered.effects).toEqual([]);
    expect(undiscovered.state.error?.code).toBe('error.fast-travel-unavailable');

    const notOnMap = run(
      { ...base, screen: 'overworld', menuStack: [] },
      { type: 'world.fastTravel', waypointId: 'millrace-cave-waypoint' },
    );
    expect(notOnMap.effects).toEqual([]);
    expect(notOnMap.state.error).toBeNull();
  });

  it('opens shop and healing overlays as service screens and unwinds them one level', () => {
    const openedShop = run(overworldState(), {
      type: 'internal.openShop',
      shopId: 'shop-starter-town',
    });
    expect(openedShop.state.screen).toBe('shop');
    expect(openedShop.state.menuStack).toEqual(['shop']);
    expect(openedShop.state.service).toEqual({
      kind: 'shop',
      shopId: 'shop-starter-town',
    });
    const closed = run(openedShop.state, { type: 'menu.back' });
    expect(closed.state.screen).toBe('overworld');
    expect(closed.state.service).toBeNull();

    const openedHeal = run(overworldState(), {
      type: 'internal.openHealing',
      point: {
        zoneId: 'hearthplain',
        subAreaId: 'starter-town',
        anchorId: 'town-start',
        label: 'Hearthmark field healing',
        objectId: 'hearthmark-field-heal',
        siteKind: 'field-healing-point',
        field: true,
      },
    });
    expect(openedHeal.state.screen).toBe('healing');
    expect(openedHeal.state.service).toMatchObject({
      kind: 'healing',
      point: { field: true },
    });
  });

  it('commits the field-task autosave trigger when the result dialogue finishes', () => {
    const started = run(overworldState(), {
      type: 'internal.dialogueStarted',
      scriptId: 'bike-dash-crank-pin-script',
      variantIndex: 0,
      variantId: null,
      statements: [{ kind: 'line', text: 'The crank-pin is yours.' }],
      castNames: {},
      handoffLocation: null,
      autosaveTrigger: 'key-item-pickup',
    });
    expect(started.state.dialogue).not.toBeNull();
    expect(started.effects).toEqual([]);
    const advanced = run(started.state, { type: 'dialogue.advance' });
    expect(advanced.state.dialogue).toBeNull();
    expect(advanced.effects).toEqual([
      { type: 'save.autosave', trigger: 'key-item-pickup' },
    ]);
  });

  it('keeps flags set while a save write was in flight', () => {
    const state = overworldState();
    // The snapshot the write captured before the next interaction landed.
    const written = touchSaveSnapshot(
      state.save!,
      '2099-01-01T00:00:00.000Z',
    );
    const live = run(state, {
      type: 'internal.interactionEffects',
      effects: [{ setFlag: 'world.test.flag-set-during-write' }],
    });
    expect(live.state.save?.flags).toContain('world.test.flag-set-during-write');
    const settled = run(live.state, {
      type: 'internal.writeSucceeded',
      slotId: 'slot-1',
      snapshot: written,
      purpose: 'save',
      snapshotId: 'slot-1:1',
    });
    // Completing the older write must not roll the live save back.
    expect(settled.state.save?.flags).toContain(
      'world.test.flag-set-during-write',
    );
    expect(settled.state.save?.lastSavedAt).toBe('2099-01-01T00:00:00.000Z');
    expect(settled.state.saveStatus).toBe('saved');
  });

  it('makes the Map and Journal features live in the pause hub by default', () => {
    const screen: MenuScreen = 'journal';
    expect(screen).toBe('journal');
    const state = createInitialAppState();
    expect(state.menuFeatures.map).toBe(true);
    expect(state.menuFeatures.journal).toBe(true);
  });
});
