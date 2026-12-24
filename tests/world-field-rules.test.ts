import { describe, expect, it } from 'vitest';
import {
  advanceTimePhase,
  buyShopItem,
  calculateInstanceStats,
  defeatVisibleSpawn,
  discoverRevealedSites,
  encounterNodesFromMap,
  exploreAroundTile,
  fogCellKey,
  healPartyAtPoint,
  isMapVisited,
  nextTimePhase,
  ownedItemCount,
  replaceSaveBody,
  resolveVisibleSpawns,
  restAtHealingPoint,
  revealFog,
  runtimeMapSchema,
  sellShopItem,
  shopRecordSchema,
  spawnStateMatches,
  visibleSpawnAtTile,
  whiteoutAtLastHealingPoint,
  wildEntryRecordSchema,
  zoneAppearanceRecordSchema,
  zoneWeatherForPhase,
  type RuntimeMapRecord,
  type WildEntryRecord,
  type ZoneAppearanceRecord,
} from '@pokeworld/core';
import { gameInstance, gameSnapshot, testGameContent } from './support/game-content';
import { testTownMap } from './support/world-fixtures';

function appearance(
  id: string,
  entryId: string,
  overrides: Partial<ZoneAppearanceRecord> = {},
): ZoneAppearanceRecord {
  return zoneAppearanceRecordSchema.parse({
    id,
    entryId,
    zoneId: 'hearthplain',
    habitatId: 'forest',
    rarity: 'common',
    level: 5,
    tierWeight: 50,
    spawnWeight: 2.7778,
    activeSpawnRange: { min: 4, max: 8 },
    placement: 'primary',
    respawnRule: 'sub-area-leave-or-rest',
    ...overrides,
  });
}

function entry(id: string, speciesId: string): WildEntryRecord {
  return wildEntryRecordSchema.parse({
    id,
    kind: 'species',
    speciesId,
    formKey: speciesId,
  });
}

function nodes(appearanceId: string, count: number, tileOffset = 0) {
  return Array.from({ length: count }, (_, index) => ({
    id: `${appearanceId}-node-${index + 1}`,
    appearanceId,
    tileX: 1 + (index % 6),
    tileY: 1 + Math.floor(index / 6) + tileOffset,
    facing: 'down' as const,
  }));
}

describe('time phase and deterministic zone weather', () => {
  it('advances exactly one phase at a time and resets progress', () => {
    expect(nextTimePhase('dawn')).toBe('day');
    expect(nextTimePhase('day')).toBe('dusk');
    expect(nextTimePhase('dusk')).toBe('night');
    expect(nextTimePhase('night')).toBe('dawn');
    expect(advanceTimePhase({ phase: 'dusk', progress: 0.7 })).toEqual({
      phase: 'night',
      progress: 0,
    });
  });

  it('derives weather from the zone cycle and the saved phase only', () => {
    const zone = {
      weatherCycle: { dawn: 'clear', day: 'clear', dusk: 'rain', night: 'mist' },
    };
    expect(zoneWeatherForPhase(zone, 'dusk')).toBe('rain');
    expect(zoneWeatherForPhase(zone, 'night')).toBe('mist');
    expect(zoneWeatherForPhase(zone, 'day')).toBe('clear');
  });
});

describe('visible wild spawns', () => {
  it('keeps fixed levels, rarities, weights and the active range in the visible state', () => {
    const common = appearance('a-common', 'sp-0001');
    const state = resolveVisibleSpawns({
      mapId: 'map-a',
      nodes: nodes('a-common', 8),
      appearances: { 'a-common': common },
      entries: { 'sp-0001': entry('sp-0001', 'pidgey') },
      timePhase: 'day',
      weather: 'clear',
    });
    // One common appearance: midpoint of 4..8 is six visible nodes.
    expect(state.spawns).toHaveLength(6);
    for (const spawn of state.spawns) {
      expect(spawn).toMatchObject({
        entryId: 'sp-0001',
        speciesId: 'pidgey',
        formKey: 'pidgey',
        level: 5,
        rarity: 'common',
        tierWeight: 50,
        spawnWeight: 2.7778,
        activeSpawnRange: { min: 4, max: 8 },
        respawnRule: 'sub-area-leave-or-rest',
      });
      expect(spawn.spawnId).toContain('a-common');
    }
    // Same inputs resolve identically (no hidden RNG).
    expect(
      resolveVisibleSpawns({
        mapId: 'map-a',
        nodes: nodes('a-common', 8),
        appearances: { 'a-common': common },
        entries: { 'sp-0001': entry('sp-0001', 'pidgey') },
        timePhase: 'day',
        weather: 'clear',
      }),
    ).toEqual(state);
  });

  it('apportions tier spawn weights across the active ranges', () => {
    const appearanceA = appearance('a', 'sp-0001', { spawnWeight: 2 });
    const appearanceB = appearance('b', 'sp-0002', {
      spawnWeight: 1,
      activeSpawnRange: { min: 2, max: 4 },
    });
    const entries = {
      'sp-0001': entry('sp-0001', 'pidgey'),
      'sp-0002': entry('sp-0002', 'rattata'),
    };
    const nodesAll = [...nodes('a', 8), ...nodes('b', 4, 1)];
    const weighted = resolveVisibleSpawns({
      mapId: 'map-a',
      nodes: nodesAll,
      appearances: { a: appearanceA, b: appearanceB },
      entries,
      timePhase: 'day',
      weather: 'clear',
    });
    const countOf = (id: string) =>
      weighted.spawns.filter((spawn) => spawn.appearanceId === id).length;
    expect(countOf('a')).toBe(6);
    expect(countOf('b')).toBe(3);

    const equal = resolveVisibleSpawns({
      mapId: 'map-a',
      nodes: nodesAll,
      appearances: { a: appearanceA, b: { ...appearanceB, spawnWeight: 2 } },
      entries,
      timePhase: 'day',
      weather: 'clear',
    });
    expect(equal.spawns.filter((spawn) => spawn.appearanceId === 'a')).toHaveLength(5);
    expect(equal.spawns.filter((spawn) => spawn.appearanceId === 'b')).toHaveLength(4);
  });

  it('applies time and weather gates and never invents species or entries', () => {
    const nightAppearance = appearance('a-night', 'sp-0001', { timeGate: 'night' });
    const rainAppearance = appearance('a-rain', 'sp-0002', { weatherGate: 'rain' });
    const appearances = { 'a-night': nightAppearance, 'a-rain': rainAppearance };
    const entries = {
      'sp-0001': entry('sp-0001', 'drowzee'),
      'sp-0002': entry('sp-0002', 'bidoof'),
    };
    const nodesAll = [...nodes('a-night', 4), ...nodes('a-rain', 4, 1)];
    const day = resolveVisibleSpawns({
      mapId: 'map-a',
      nodes: nodesAll,
      appearances,
      entries,
      timePhase: 'day',
      weather: 'clear',
    });
    expect(day.spawns).toEqual([]);
    const nightState = resolveVisibleSpawns({
      mapId: 'map-a',
      nodes: nodesAll,
      appearances,
      entries,
      timePhase: 'night',
      weather: 'mist',
    });
    expect(new Set(nightState.spawns.map((spawn) => spawn.speciesId))).toEqual(
      new Set(['drowzee']),
    );
    const rainy = resolveVisibleSpawns({
      mapId: 'map-a',
      nodes: [...nodes('a-rain', 4, 1)],
      appearances,
      entries,
      timePhase: 'dusk',
      weather: 'rain',
    });
    expect(new Set(rainy.spawns.map((spawn) => spawn.speciesId))).toEqual(
      new Set(['bidoof']),
    );
    // An unlisted appearance or wild entry contributes nothing.
    const unknown = resolveVisibleSpawns({
      mapId: 'map-a',
      nodes: [...nodes('missing', 4)],
      appearances,
      entries,
      timePhase: 'night',
      weather: 'rain',
    });
    expect(unknown.spawns).toEqual([]);
  });

  it('respawns after leaving or resting, not on a timer', () => {
    const a = appearance('a', 'sp-0001');
    const input = {
      mapId: 'map-a',
      nodes: nodes('a', 8),
      appearances: { a },
      entries: { 'sp-0001': entry('sp-0001', 'pidgey') },
      timePhase: 'day' as const,
      weather: 'clear',
    };
    const state = resolveVisibleSpawns(input);
    const first = state.spawns[0]!;
    const defeated = defeatVisibleSpawn(state, first.spawnId);
    expect(defeated.spawns).toHaveLength(state.spawns.length - 1);
    expect(defeated.defeatedSpawnIds).toEqual([first.spawnId]);
    expect(defeatVisibleSpawn(defeated, first.spawnId)).toBe(defeated);
    expect(visibleSpawnAtTile(defeated, first.tileX, first.tileY)).toBeNull();
    expect(spawnStateMatches(state, input)).toBe(true);
    expect(spawnStateMatches(state, { ...input, timePhase: 'night' })).toBe(false);
    // Leaving the sub-area or resting resolves the spawns fresh.
    const left = resolveVisibleSpawns(input);
    expect(left.defeatedSpawnIds).toEqual([]);
    expect(left.spawns).toHaveLength(state.spawns.length);
    expect(visibleSpawnAtTile(left, first.tileX, first.tileY)).not.toBeNull();
  });

  it('only reads authored wild spawn nodes from a map', () => {
    const map = testTownMap();
    expect(encounterNodesFromMap(map)).toEqual([]);
  });
});

describe('fog of war and POI discovery', () => {
  const map: RuntimeMapRecord = testTownMap();

  it('reveals cells deterministically in a square around the walked tile', () => {
    const fog = revealFog({
      fog: {},
      map,
      tileX: 2,
      tileY: 2,
      radius: 1,
    });
    expect(fog[map.id]).toEqual(
      [
        fogCellKey(1, 1),
        fogCellKey(1, 2),
        fogCellKey(1, 3),
        fogCellKey(2, 1),
        fogCellKey(2, 2),
        fogCellKey(2, 3),
        fogCellKey(3, 1),
        fogCellKey(3, 2),
        fogCellKey(3, 3),
      ].sort(),
    );
    // Revealing again adds no duplicate and keeps the earlier cells.
    const again = revealFog({
      fog,
      map,
      tileX: 2,
      tileY: 2,
      radius: 1,
    });
    expect(again).toEqual(fog);
    // Edges clamp to the map dimensions.
    const corner = revealFog({ fog: {}, map, tileX: 0, tileY: 0, radius: 2 });
    expect(corner[map.id]).toContain(fogCellKey(0, 0));
    expect(corner[map.id]).not.toContain(fogCellKey(-1, 0));
  });

  it('discovers revealed named sites except waypoint sites', () => {
    const withWaypoint = runtimeMapSchema.parse({
      ...map,
      objects: [
        ...map.objects,
        {
          kind: 'site',
          id: 'waypoint',
          x: 5 * 16,
          y: 1 * 16,
          width: 16,
          height: 16,
          siteKind: 'waypoint',
          label: 'Waypoint',
        },
      ],
    });
    const world = exploreAroundTile(
      {
        discoveredWaypoints: [],
        discoveredPois: [],
        fieldAbilities: [],
        fog: {},
      },
      withWaypoint,
      4,
      2,
    );
    expect(world.discoveredPois).toContain('hearthmark');
    expect(world.discoveredPois).not.toContain('waypoint');
    expect(isMapVisited(world.fog, map.id)).toBe(true);
    // A site outside the reveal radius stays undiscovered.
    const far = discoverRevealedSites(
      {
        discoveredWaypoints: [],
        discoveredPois: [],
        fieldAbilities: [],
        fog: {},
      },
      map,
      0,
      0,
      0,
    );
    expect(far.discoveredPois).toEqual([]);
  });
});

describe('shop economy', () => {
  const shop = shopRecordSchema.parse({
    id: 'shop-test',
    name: 'Test Shop',
    restock: 'unlimited',
    tier: 'T1',
    site: { zoneId: 'hearthplain', subAreaId: 'starter-town', objectId: 'keeper' },
    stock: [
      { itemId: 'potion', buyPrice: 200, sellPrice: 100 },
      { itemId: 'poke-ball', buyPrice: 200, sellPrice: 100 },
    ],
  });

  it('buys at the authored price and never runs out of stock', () => {
    const base = replaceSaveBody(gameSnapshot(), {
      player: { ...gameSnapshot().player, money: 1000 },
    });
    const first = buyShopItem(base, shop, 'potion', 2);
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.snapshot.player.money).toBe(600);
    expect(ownedItemCount(first.snapshot, 'potion')).toBe(2);
    const second = buyShopItem(first.snapshot, shop, 'potion', 3);
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.snapshot.player.money).toBe(0);
    expect(ownedItemCount(second.snapshot, 'potion')).toBe(5);
    // Restock is unlimited: the same item can be bought again once affordable.
    const rich = buyShopItem(
      replaceSaveBody(second.snapshot, {
        player: { ...second.snapshot.player, money: 400 },
      }),
      shop,
      'potion',
      2,
    );
    expect(rich.ok).toBe(true);
    if (rich.ok) expect(ownedItemCount(rich.snapshot, 'potion')).toBe(7);
  });

  it('refuses purchases without money, unknown items and bad quantities unchanged', () => {
    const base = replaceSaveBody(gameSnapshot(), {
      player: { ...gameSnapshot().player, money: 100 },
    });
    for (const result of [
      buyShopItem(base, shop, 'potion', 1),
      buyShopItem(base, shop, 'great-ball', 1),
      buyShopItem(base, shop, 'potion', 0),
      buyShopItem(base, shop, 'potion', 1.5),
    ]) {
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(['insufficient-money', 'unknown-item', 'invalid-quantity']).toContain(
          result.reason,
        );
      }
    }
  });

  it('sells at 50% from the items pocket and keeps key items and TMs safe', () => {
    const base = gameSnapshot({
      bag: {
        items: [{ itemId: 'potion', quantity: 3 }],
        keyItems: [{ itemId: 'pokedex', quantity: 1 }],
        tms: [{ itemId: 'tm-test', quantity: 1 }],
      },
    });
    const sold = sellShopItem(base, 'potion', 2, 100);
    expect(sold.ok).toBe(true);
    if (!sold.ok) return;
    expect(sold.snapshot.player.money).toBe(base.player.money + 200);
    expect(ownedItemCount(sold.snapshot, 'potion')).toBe(1);
    expect(ownedItemCount(sold.snapshot, 'pokedex')).toBe(1);
    expect(ownedItemCount(sold.snapshot, 'tm-test')).toBe(1);
    expect(sellShopItem(base, 'pokedex', 1, 100).ok).toBe(false);
    expect(sellShopItem(base, 'tm-test', 1, 100).ok).toBe(false);
    expect(sellShopItem(base, 'potion', 4, 100).ok).toBe(false);
    const oneSold = sellShopItem(base, 'potion', 1, 100);
    expect(oneSold.ok).toBe(true);
    if (oneSold.ok) {
      expect(oneSold.snapshot.player.money).toBe(base.player.money + 100);
    }
  });
});

describe('healing, rest and whiteout', () => {
  function damagedSnapshot() {
    const content = testGameContent();
    const base = gameSnapshot();
    const first = content.progression.moves['move-a'];
    const instance = gameInstance(content, {
      id: 'mon-1',
      currentHp: 1,
      status: 'psn',
      moves: [{ moveId: 'move-a', currentPp: 0 }],
    });
    const maxHp = calculateInstanceStats(instance, content.progression).maxHp;
    const snapshot = replaceSaveBody(base, {
      party: { instances: [instance] },
      player: { ...base.player, money: 1234 },
      lastHealingPoint: {
        zoneId: 'hearthplain',
        subAreaId: 'starter-town',
        anchorId: 'starter-town-healing-door',
      },
      location: {
        zoneId: 'hearthplain',
        subAreaId: 'millrace-run',
        anchorId: 'millrace-run-entry',
      },
    });
    return { content, snapshot, maxHp, movePp: first?.pp ?? 0 };
  }

  const point = {
    zoneId: 'hearthplain',
    subAreaId: 'starter-town',
    anchorId: 'starter-town-healing-door',
  } as const;

  it('Heal Party fully restores HP, status and PP without advancing time', () => {
    const { content, snapshot, maxHp, movePp } = damagedSnapshot();
    const healed = healPartyAtPoint(snapshot, content.progression, point);
    const instance = healed.party.instances[0]!;
    expect(instance.currentHp).toBe(maxHp);
    expect(instance.status).toBe('none');
    expect(instance.moves[0]?.currentPp).toBe(movePp);
    expect(healed.time).toEqual(snapshot.time);
    expect(healed.lastHealingPoint).toEqual(point);
    expect(healed.player.money).toBe(1234);
    expect(healed.bag).toEqual(snapshot.bag);
  });

  it('Rest heals, advances exactly one phase and records the point', () => {
    const { content, snapshot } = damagedSnapshot();
    const rested = restAtHealingPoint(snapshot, content.progression, point);
    expect(rested.previousPhase).toBe(snapshot.time.phase);
    expect(rested.snapshot.time.phase).toBe(nextTimePhase(snapshot.time.phase));
    expect(rested.snapshot.time.progress).toBe(0);
    expect(rested.snapshot.lastHealingPoint).toEqual(point);
    expect(rested.snapshot.party.instances[0]?.status).toBe('none');
    const twice = restAtHealingPoint(
      rested.snapshot,
      content.progression,
      point,
    );
    expect(twice.snapshot.time.phase).toBe(
      nextTimePhase(nextTimePhase(snapshot.time.phase)),
    );
  });

  it('Rest clears only the content-declared rematch flags', () => {
    const { content, snapshot } = damagedSnapshot();
    const flagged = replaceSaveBody(snapshot, {
      flags: [...snapshot.flags, 'world.rematch.ordinary-a'],
    });
    const rested = restAtHealingPoint(
      flagged,
      content.progression,
      point,
      { refreshFlags: ['world.rematch.ordinary-a'] },
    );
    expect(rested.snapshot.flags).not.toContain('world.rematch.ordinary-a');
    expect(rested.snapshot.flags).toEqual(
      flagged.flags.filter((flag) => flag !== 'world.rematch.ordinary-a'),
    );
    // Flags outside the declared rest-refresh set stay set.
    const kept = restAtHealingPoint(flagged, content.progression, point);
    expect(kept.snapshot.flags).toContain('world.rematch.ordinary-a');
  });

  it('Whiteout returns to the last healing point for free and loses nothing', () => {
    const { content, snapshot, maxHp } = damagedSnapshot();
    const whiteout = whiteoutAtLastHealingPoint(snapshot, content.progression);
    expect(whiteout.ok).toBe(true);
    if (!whiteout.ok) return;
    expect(whiteout.snapshot.location).toEqual(snapshot.lastHealingPoint);
    expect(whiteout.snapshot.party.instances[0]?.currentHp).toBe(maxHp);
    expect(whiteout.snapshot.party.instances[0]?.status).toBe('none');
    expect(whiteout.snapshot.player.money).toBe(1234);
    expect(whiteout.snapshot.bag).toEqual(snapshot.bag);
    expect(whiteout.snapshot.lastHealingPoint).toEqual(point);
    const noPoint = replaceSaveBody(snapshot, { lastHealingPoint: null });
    expect(whiteoutAtLastHealingPoint(noPoint, content.progression)).toEqual({
      ok: false,
      reason: 'no-healing-point',
    });
  });
});
