// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MapScreen, UI_STRINGS } from '@pokeworld/adapters/browser';
import {
  createInitialAppState,
  type AppState,
  type WorldCatalog,
} from '@pokeworld/application';
import {
  SAVE_PIN_LIMIT,
  replaceSaveBody,
  runtimeMapSchema,
  type RuntimeMapObject,
  type RuntimeMapRecord,
  type SaveSnapshot,
} from '@pokeworld/core';
import { gameSnapshot } from './support/game-content';
import { testStarterCatalog } from './support/save-facts';
import { testTownMap, testWorld, TOWN_START } from './support/world-fixtures';

afterEach(cleanup);

function site(
  id: string,
  siteKind: string,
  label: string,
  tileX: number,
  tileY: number,
): RuntimeMapObject {
  return {
    kind: 'site',
    id,
    x: tileX * 16,
    y: tileY * 16,
    width: 16,
    height: 16,
    siteKind,
    label,
  };
}

function mapWith(
  id: string,
  name: string,
  subAreaId: string,
  objects: readonly RuntimeMapObject[],
): RuntimeMapRecord {
  return runtimeMapSchema.parse({
    ...testTownMap(),
    id,
    name,
    subAreaId,
    environment: 'field',
    objects: [...objects],
  });
}

const PIN_SITES = {
  waypoint: 'quarry-waypoint',
  healing: 'quarry-heal',
  lair: 'quarry-lair',
  poi: 'quarry-poi',
  hidden: 'quarry-hidden',
} as const;

function pinWorld(): {
  readonly catalog: WorldCatalog;
  readonly map: RuntimeMapRecord;
  readonly quarry: RuntimeMapRecord;
} {
  const town = mapWith('pin-town', 'Starter Town', 'starter-town', []);
  const quarry = mapWith('pin-quarry', 'Quarry Stair', 'quarry-stair', [
    site(PIN_SITES.waypoint, 'waypoint', 'Quarry Stair', 4, 3),
    site(PIN_SITES.healing, 'field-healing-point', 'Quarry field healing', 5, 3),
    site(PIN_SITES.lair, 'lair', 'Heart-Cut gallery', 6, 3),
    site(PIN_SITES.poi, 'poi', 'Quarry floor', 3, 3),
    site(PIN_SITES.hidden, 'poi', 'Hidden hollow', 2, 3),
  ]);
  const handle = testWorld({ maps: [town, quarry], startMapId: town.id });
  return { catalog: handle.catalog, map: town, quarry };
}

function pinState(
  world: ReturnType<typeof pinWorld>,
  pins: readonly string[] = [],
  discovered: {
    readonly waypoints?: readonly string[];
    readonly pois?: readonly string[];
  } = {},
): AppState {
  const base = replaceSaveBody(gameSnapshot(), {
    pins: [...pins],
    world: {
      discoveredWaypoints: [
        ...(discovered.waypoints ?? [PIN_SITES.waypoint]),
      ],
      discoveredPois: [
        ...(discovered.pois ?? [
          PIN_SITES.healing,
          PIN_SITES.lair,
          PIN_SITES.poi,
        ]),
      ],
      fieldAbilities: [],
      fog: {},
    },
  });
  return {
    ...createInitialAppState(),
    phase: 'overworld',
    screen: 'map',
    slotsLoaded: true,
    activeSlotId: 'slot-1',
    save: base satisfies SaveSnapshot,
    menuStack: ['map'],
    world: {
      mapId: world.map.id,
      map: world.map,
      zoneId: 'hearthplain',
      subAreaId: 'starter-town',
      anchorId: 'town-start',
      player: TOWN_START,
      transitioning: false,
      spawns: {
        mapId: world.map.id,
        timePhase: 'day',
        weather: 'clear',
        spawns: [],
        defeatedSpawnIds: [],
      },
      fastTravelDisabledReason: null,
    },
  };
}

function renderMap(state: AppState, dispatch = vi.fn()) {
  const world = pinWorld();
  const view = render(
    <MapScreen
      state={state}
      dispatch={dispatch}
      catalog={testStarterCatalog()}
      world={world.catalog}
    />,
  );
  return { ...view, dispatch, world };
}

function pinList(): HTMLElement {
  return screen.getByRole('list', { name: UI_STRINGS.menus.map.pinListLabel });
}

describe('Map pin controls', () => {
  it('lists every discovered location and places pins from both map and list', () => {
    const world = pinWorld();
    const state = pinState(world);
    const { dispatch } = renderMap(state);
    const dialog = screen.getByRole('dialog', { name: 'Map' });
    const list = pinList();

    expect(within(list).getByText('Quarry Stair')).toBeTruthy();
    expect(within(list).getByText('Quarry field healing')).toBeTruthy();
    expect(within(list).getByText('Heart-Cut gallery')).toBeTruthy();
    expect(within(list).getByText('Quarry floor')).toBeTruthy();
    expect(within(list).queryByText('Hidden hollow')).toBeNull();
    expect(
      within(list).getAllByRole('button', {
        name: new RegExp(`^${UI_STRINGS.menus.map.placePin}`),
      }),
    ).toHaveLength(4);
    expect(
      within(dialog).getByText(
        UI_STRINGS.menus.map.pinCount(0, SAVE_PIN_LIMIT),
      ),
    ).toBeTruthy();

    fireEvent.click(
      within(dialog).getByRole('button', {
        name: UI_STRINGS.menus.map.pinNamed('Quarry Stair'),
      }),
    );
    expect(dispatch).toHaveBeenCalledWith({
      type: 'map.placePin',
      locationId: PIN_SITES.waypoint,
    });

    fireEvent.click(
      within(list).getByRole('button', {
        name: UI_STRINGS.menus.map.placePinAt('Quarry floor'),
      }),
    );
    expect(dispatch).toHaveBeenCalledWith({
      type: 'map.placePin',
      locationId: PIN_SITES.poi,
    });
  });

  it('removes pins from both the map marker and the accessible pin list', () => {
    const world = pinWorld();
    const state = pinState(world, [PIN_SITES.waypoint, PIN_SITES.poi]);
    const { dispatch } = renderMap(state);
    const dialog = screen.getByRole('dialog', { name: 'Map' });
    const list = pinList();

    expect(
      within(dialog).getByText(
        UI_STRINGS.menus.map.pinCount(2, SAVE_PIN_LIMIT),
      ),
    ).toBeTruthy();
    fireEvent.click(
      within(dialog).getByRole('button', {
        name: UI_STRINGS.menus.map.unpinNamed('Quarry Stair'),
      }),
    );
    expect(dispatch).toHaveBeenCalledWith({
      type: 'map.removePin',
      locationId: PIN_SITES.waypoint,
    });
    fireEvent.click(
      within(list).getByRole('button', {
        name: UI_STRINGS.menus.map.removePinFrom('Quarry floor'),
      }),
    );
    expect(dispatch).toHaveBeenCalledWith({
      type: 'map.removePin',
      locationId: PIN_SITES.poi,
    });
  });

  it('disables new pins at the ten-pin limit with an explained reason', () => {
    const world = pinWorld();
    const tenSites = Array.from({ length: SAVE_PIN_LIMIT }, (_, index) =>
      site(
        `limit-${index}`,
        'poi',
        `Limit location ${index}`,
        index % 6,
        3,
      ),
    );
    const extra = site('limit-extra', 'poi', 'Extra location', 6, 3);
    const map = mapWith('pin-limit', 'Limit Field', 'limit-field', [
      ...tenSites,
      extra,
    ]);
    const handle = testWorld({ maps: [world.map, map], startMapId: world.map.id });
    const catalog = handle.catalog;
    const allIds = [...tenSites, extra].map((entry) => entry.id);
    const base = replaceSaveBody(gameSnapshot(), {
      pins: allIds.slice(0, SAVE_PIN_LIMIT),
      world: {
        discoveredWaypoints: [],
        discoveredPois: allIds,
        fieldAbilities: [],
        fog: {},
      },
    });
    const state: AppState = {
      ...pinState(world, allIds.slice(0, SAVE_PIN_LIMIT)),
      save: base,
      world: {
        ...pinState(world).world!,
        mapId: world.map.id,
        map: world.map,
      },
    };
    const { rerender } = render(
      <MapScreen
        state={state}
        dispatch={vi.fn()}
        catalog={testStarterCatalog()}
        world={catalog}
      />,
    );
    const list = pinList();
    const extraButton = within(list).getByRole('button', {
      name: UI_STRINGS.menus.map.placePinAt('Extra location'),
    }) as HTMLButtonElement;
    expect(extraButton.disabled).toBe(true);
    expect(extraButton.getAttribute('aria-describedby')).toBe(
      'pw-map-pin-limit',
    );
    expect(
      screen.getByText(UI_STRINGS.menus.map.pinLimitReached),
    ).toBeTruthy();
    expect(
      within(list).getByRole('button', {
        name: UI_STRINGS.menus.map.removePinFrom('Limit location 0'),
      }),
    ).toBeTruthy();

    const underLimit = replaceSaveBody(base, {
      pins: allIds.slice(0, SAVE_PIN_LIMIT - 1),
    });
    rerender(
      <MapScreen
        state={{ ...state, save: underLimit }}
        dispatch={vi.fn()}
        catalog={testStarterCatalog()}
        world={catalog}
      />,
    );
    const enabled = within(pinList()).getByRole('button', {
      name: UI_STRINGS.menus.map.placePinAt('Extra location'),
    }) as HTMLButtonElement;
    expect(enabled.disabled).toBe(false);
    expect(enabled.getAttribute('aria-describedby')).toBeNull();
  });
});
