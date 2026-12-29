// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import {
  HealingScreen,
  MapScreen,
  ShopScreen,
  UI_STRINGS,
} from '@pokeworld/adapters/browser';
import {
  createInitialAppState,
  type AppState,
  type MenuCatalog,
} from '@pokeworld/application';
import {
  fogCellKey,
  replaceSaveBody,
  runtimeMapSchema,
  type RuntimeMapObject,
  type RuntimeMapRecord,
} from '@pokeworld/core';
import { gameSnapshot, testGameContent } from './support/game-content';
import { testMenuCatalog } from './support/menu-catalog';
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

function fieldMap(
  id: string,
  name: string,
  subAreaId: string,
  objects: readonly RuntimeMapObject[],
): RuntimeMapRecord {
  const base = testTownMap();
  return runtimeMapSchema.parse({
    ...base,
    id,
    name,
    subAreaId,
    environment: 'field',
    objects: [...base.objects, ...objects],
  });
}

function mapFixture() {
  const town = fieldMap('test-town', 'Starter Town', 'starter-town', []);
  const quarry = fieldMap('test-quarry', 'Quarry Stair', 'quarry-stair', [
    site('quarry-waypoint', 'waypoint', 'Quarry Stair', 4, 3),
    site('quarry-heal', 'field-healing-point', 'Quarry field healing', 5, 3),
    site('quarry-lair', 'lair', 'Heart-Cut gallery', 6, 3),
    site('quarry-poi', 'poi', 'Quarry floor', 3, 3),
  ]);
  const handle = testWorld({
    maps: [town, quarry],
    startMapId: 'test-town',
  });
  const save = replaceSaveBody(gameSnapshot(), {
    world: {
      discoveredWaypoints: ['quarry-waypoint'],
      discoveredPois: ['quarry-heal', 'quarry-lair', 'quarry-poi'],
      fieldAbilities: [],
      fog: {
        'test-town': [fogCellKey(2, 2), fogCellKey(3, 2)],
        'test-quarry': [fogCellKey(4, 3), fogCellKey(5, 3)],
      },
    },
  });
  const state: AppState = {
    ...createInitialAppState(),
    phase: 'overworld',
    screen: 'map',
    slotsLoaded: true,
    activeSlotId: 'slot-1',
    save,
    menuStack: ['map'],
    world: {
      mapId: 'test-town',
      map: town,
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
  return { handle, state, quarry };
}

describe('Map overlay', () => {
  it('keeps the fog overview keyboard zoomable and pannable', () => {
    const { handle, state } = mapFixture();
    render(
      <MapScreen
        state={state}
        dispatch={vi.fn()}
        catalog={testStarterCatalog()}
        world={handle.catalog}
      />,
    );
    const dialog = screen.getByRole('dialog', { name: 'Map' });
    expect(within(dialog).getByText('Zoom 100%')).toBeTruthy();
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Zoom in' }),
    );
    expect(within(dialog).getByText('Zoom 125%')).toBeTruthy();
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Pan right' }),
    );
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Pan down' }),
    );
    const overview = dialog.querySelector('[data-map-view]') as HTMLElement;
    expect(overview.style.transform).toContain('translate(1rem, 1rem)');
    expect(overview.style.transform).toContain('scale(1.25)');
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Reset map view' }),
    );
    expect(within(dialog).getByText('Zoom 100%')).toBeTruthy();
  });

  it('selects a discovered point of interest from the keyboard list', () => {
    const { handle, state } = mapFixture();
    render(
      <MapScreen
        state={state}
        dispatch={vi.fn()}
        catalog={testStarterCatalog()}
        world={handle.catalog}
      />,
    );
    const dialog = screen.getByRole('dialog', { name: 'Map' });
    const poi = within(dialog).getByRole('button', { name: 'Quarry floor' });
    fireEvent.click(poi);
    expect(poi.getAttribute('aria-pressed')).toBe('true');
    expect(
      within(dialog).getByText('Selected Quarry floor — Quarry Stair.'),
    ).toBeTruthy();
  });

  it('shows the known zone band, discovered waypoints/POIs/healing points and fog', () => {
    const { handle, state } = mapFixture();
    const dispatch = vi.fn();
    render(
      <MapScreen
        state={state}
        dispatch={dispatch}
        catalog={testStarterCatalog()}
        world={handle.catalog}
      />,
    );
    const dialog = screen.getByRole('dialog', { name: 'Map' });
    expect(within(dialog).getByText('Hearthplain')).toBeTruthy();
    expect(within(dialog).getByText(/Lv 5–10/)).toBeTruthy();
    expect(
      within(dialog).getByRole('button', {
        name: 'Fast travel to Quarry Stair',
      }),
    ).toBeTruthy();
    expect(
      within(dialog).getAllByText(/Quarry field healing/).length,
    ).toBeGreaterThan(0);
    expect(
      within(dialog).getAllByText(/Heart-Cut gallery/).length,
    ).toBeGreaterThan(0);
    expect(
      within(dialog).getAllByText(/Quarry floor/).length,
    ).toBeGreaterThan(0);
    const fogFigures = within(dialog).getAllByRole('img');
    expect(fogFigures.map((figure) => figure.getAttribute('aria-label'))).toEqual(
      expect.arrayContaining([
        'Starter Town fog of war',
        'Quarry Stair fog of war',
      ]),
    );
    const fogCells = dialog.querySelectorAll('.pw-fog-cell--seen');
    expect(fogCells.length).toBeGreaterThanOrEqual(2);
  });

  it('dispatches fast travel only for an available discovered waypoint', () => {
    const { handle, state } = mapFixture();
    const dispatch = vi.fn();
    render(
      <MapScreen
        state={state}
        dispatch={dispatch}
        catalog={testStarterCatalog()}
        world={handle.catalog}
      />,
    );
    const dialog = screen.getByRole('dialog', { name: 'Map' });
    fireEvent.click(
      within(dialog).getByRole('button', {
        name: 'Fast travel to Quarry Stair',
      }),
    );
    expect(dispatch).toHaveBeenCalledWith({
      type: 'world.fastTravel',
      waypointId: 'quarry-waypoint',
    });
  });

  it('lists only discovered waypoints and explains a map-disabled fast travel', () => {
    const { handle, state } = mapFixture();
    const disabled = {
      ...state,
      world: {
        ...state.world!,
        fastTravelDisabledReason: 'The Heart-Cut is an instanced interior.',
      },
    };
    const dispatch = vi.fn();
    const { rerender } = render(
      <MapScreen
        state={disabled}
        dispatch={dispatch}
        catalog={testStarterCatalog()}
        world={handle.catalog}
      />,
    );
    const dialog = screen.getByRole('dialog', { name: 'Map' });
    expect(
      within(dialog).getByText('The Heart-Cut is an instanced interior.'),
    ).toBeTruthy();
    const button = within(dialog).getByRole('button', {
      name: 'Fast travel to Quarry Stair',
    }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(button.getAttribute('aria-describedby')).not.toBeNull();
    fireEvent.click(button);
    expect(dispatch).not.toHaveBeenCalled();

    // A waypoint that has not been discovered is not listed at all.
    const hidden = replaceSaveBody(state.save!, {
      world: { ...state.save!.world, discoveredWaypoints: [] },
    });
    rerender(
      <MapScreen
        state={{ ...state, save: hidden }}
        dispatch={dispatch}
        catalog={testStarterCatalog()}
        world={handle.catalog}
      />,
    );
    expect(
      within(screen.getByRole('dialog', { name: 'Map' })).queryByRole('button', {
        name: /Quarry Stair/,
      }),
    ).toBeNull();
  });
});

describe('Shop overlay', () => {
  function shopFixture() {
    const stock = [
      { itemId: 'potion', buyPrice: 200, sellPrice: 100 },
      { itemId: 'poke-ball', buyPrice: 200, sellPrice: 100 },
    ];
    const menu: MenuCatalog = {
      ...testMenuCatalog(),
      shops: {
        'shop-test': {
          id: 'shop-test',
          name: 'Starter Town Supply',
          tier: 'T1',
          stock,
        },
      },
      sellPrices: { potion: 100, 'poke-ball': 100 },
    };
    const save = replaceSaveBody(gameSnapshot(), {
      bag: {
        items: [{ itemId: 'potion', quantity: 3 }],
        keyItems: [],
        tms: [],
      },
    });
    const state: AppState = {
      ...createInitialAppState(),
      phase: 'overworld',
      screen: 'shop',
      slotsLoaded: true,
      activeSlotId: 'slot-1',
      save,
      menuStack: ['shop'],
      service: { kind: 'shop', shopId: 'shop-test' },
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
    return { menu, state };
  }

  it('shows stock, owned counts and money, and confirms a quantity purchase', () => {
    const { menu, state } = shopFixture();
    const dispatch = vi.fn();
    render(
      <ShopScreen
        state={state}
        dispatch={dispatch}
        catalog={testStarterCatalog()}
        menu={menu}
        game={testGameContent()}
      />,
    );
    const dialog = screen.getByRole('dialog', { name: 'Starter Town Supply' });
    expect(within(dialog).getByText(/₽3000/)).toBeTruthy();
    expect(within(dialog).getByText(/Owned 3/)).toBeTruthy();
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Buy Potion — ₽200' }),
    );
    expect(within(dialog).getByText('Confirm order')).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Increase quantity' }));
    expect(within(dialog).getByText(/Total ₽400/)).toBeTruthy();
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Confirm purchase' }),
    );
    expect(dispatch).toHaveBeenCalledWith({
      type: 'shop.buy',
      shopId: 'shop-test',
      itemId: 'potion',
      quantity: 2,
    });
    // The confirmation closes and the quantity controls are no longer shown.
    expect(within(dialog).queryByText('Confirm order')).toBeNull();
  });

  it('sells from the items pocket at 50% and exposes a keyboard Sell tab', () => {
    const { menu, state } = shopFixture();
    const dispatch = vi.fn();
    render(
      <ShopScreen
        state={state}
        dispatch={dispatch}
        catalog={testStarterCatalog()}
        menu={menu}
        game={testGameContent()}
      />,
    );
    const dialog = screen.getByRole('dialog', { name: 'Starter Town Supply' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Sell' }));
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Sell Potion — ₽100' }),
    );
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Confirm sale' }),
    );
    expect(dispatch).toHaveBeenCalledWith({
      type: 'shop.sell',
      itemId: 'potion',
      quantity: 1,
    });
    // The Back control unwinds the overlay by one level.
    fireEvent.click(within(dialog).getByRole('button', { name: 'Back' }));
    expect(dispatch).toHaveBeenCalledWith({ type: 'menu.back' });
  });
});

describe('Healing overlay', () => {
  function healingState(field: boolean): AppState {
    const save = replaceSaveBody(gameSnapshot(), {
      player: { ...gameSnapshot().player, money: 1234 },
    });
    return {
      ...createInitialAppState(),
      phase: 'overworld',
      screen: 'healing',
      slotsLoaded: true,
      activeSlotId: 'slot-1',
      save,
      menuStack: ['healing'],
      service: {
        kind: 'healing',
        point: {
          zoneId: 'hearthplain',
          subAreaId: 'starter-town',
          anchorId: 'town-start',
          label: field ? 'Hearthmark field healing' : 'Healer',
          objectId: field ? 'hearthmark-field-heal' : 'healer',
          siteKind: field ? 'field-healing-point' : '',
          field,
        },
      },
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

  it('offers Heal Party, Rest and Cancel and dispatches the chosen command', () => {
    const dispatch = vi.fn();
    render(
      <HealingScreen
        state={healingState(false)}
        dispatch={dispatch}
        catalog={testStarterCatalog()}
        game={testGameContent()}
      />,
    );
    const dialog = screen.getByRole('dialog', { name: 'Healing service' });
    expect(within(dialog).getByText(/Heal Party restores the full party/)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Heal Party' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Rest' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(dispatch).toHaveBeenNthCalledWith(1, { type: 'heal.healParty' });
    expect(dispatch).toHaveBeenNthCalledWith(2, { type: 'heal.rest' });
    expect(dispatch).toHaveBeenNthCalledWith(3, { type: 'menu.back' });
  });

  it('presents the field-healing point with the same free actions', () => {
    const dispatch = vi.fn();
    render(
      <HealingScreen
        state={healingState(true)}
        dispatch={dispatch}
        catalog={testStarterCatalog()}
        game={testGameContent()}
      />,
    );
    const dialog = screen.getByRole('dialog', {
      name: 'Hearthmark field healing',
    });
    expect(within(dialog).getByText(/This field-healing point is free/)).toBeTruthy();
    expect(within(dialog).getByRole('button', { name: 'Heal Party' })).toBeTruthy();
    expect(within(dialog).getByRole('button', { name: 'Rest' })).toBeTruthy();
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toBeTruthy();
    expect(UI_STRINGS.menus.healing.fieldHeading).toBe('Hearthmark field healing');
  });
});
