import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DirectoryChunkSource } from '@pokeworld/adapters';
import {
  createAppController,
  loadDialogueCatalog,
  loadGameplayContent,
  loadMenuCatalog,
  loadQuestCatalog,
  loadSaveContentFacts,
  loadServiceCatalog,
  loadStarterCatalog,
  loadWorldCatalog,
  openContent,
  selectMapScreenView,
  type AppController,
  type ContentSession,
  type DialogueCatalog,
  type MenuCatalog,
  type QuestCatalog,
  type ServiceCatalog,
  type StarterCatalog,
  type WorldCatalog,
} from '@pokeworld/application';
import {
  MAP_DIRECTION_OFFSETS,
  QUEST_FAMILY_IDS,
  calculateInstanceStats,
  interactionSchema,
  isTileBlocked,
  objectTileBounds,
  ownedItemCount,
  positionAnchorId,
  replaceSaveBody,
  resolveVisibleSpawns,
  validateSaveSnapshot,
  type ContentManifest,
  type GameContent,
  type MapDirection,
  type RuntimeMapObject,
  type RuntimeMapRecord,
  type SaveContentFacts,
  type SaveSnapshot,
  type ZoneAppearanceRecord,
  type WildEntryRecord,
} from '@pokeworld/core';
import {
  cleanupTempDirs,
  makeTempDir,
  productionContentPath,
  readJson,
  runCli,
} from './support/content-fixtures';
import {
  createMemorySaveService,
  type MemorySaveServiceHandle,
} from './support/memory-save-service';
import { zeroRandom } from './support/save-facts';

const FIXED_NOW = '2026-01-02T03:04:05.000Z';

let session: ContentSession;
let facts: SaveContentFacts;
let catalog: StarterCatalog;
let world: WorldCatalog;
let dialogue: DialogueCatalog;
let services: ServiceCatalog;
let game: GameContent;
let menu: MenuCatalog;
let quests: QuestCatalog;

beforeAll(async () => {
  const outDir = makeTempDir('world-field-content');
  const built = runCli('build-content', [
    '--content-dir',
    productionContentPath,
    '--out',
    outDir,
  ]);
  expect(built.status, built.stderr).toBe(0);
  const manifest = readJson<ContentManifest>(path.join(outDir, 'manifest.json'));
  session = await openContent(
    manifest,
    new DirectoryChunkSource(path.join(outDir, 'chunks')),
  );
  const resolveAssetUrl = (file: string): string => file;
  [facts, catalog, world, dialogue, services, game, menu, quests] = await Promise.all([
    loadSaveContentFacts(session),
    loadStarterCatalog(session, { resolveAssetUrl }),
    loadWorldCatalog(session),
    loadDialogueCatalog(session),
    loadServiceCatalog(session),
    loadGameplayContent(session),
    loadMenuCatalog(session, { resolveAssetUrl }),
    loadQuestCatalog(session),
  ]);
}, 180000);

afterAll(cleanupTempDirs);

async function until(predicate: () => boolean): Promise<void> {
  for (let attempt = 0; attempt < 800; attempt += 1) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  throw new Error('The expected world state was not reached.');
}

function createHarness(
  existing?: MemorySaveServiceHandle,
): { readonly controller: AppController; readonly memory: MemorySaveServiceHandle } {
  const memory =
    existing ??
    createMemorySaveService({
      validate: (snapshot) => validateSaveSnapshot(snapshot, facts),
    });
  let counter = 0;
  const controller = createAppController({
    save: memory.service,
    catalog,
    facts,
    clock: { now: () => new Date(FIXED_NOW) },
    random: zeroRandom(),
    ids: { next: (prefix) => `${prefix}-${++counter}` },
    world,
    dialogue,
    services,
    quests,
    game,
  });
  return { controller, memory };
}

async function commitStarter(controller: AppController): Promise<void> {
  const chosen = controller.store.getState().save?.starterRoll.candidates[0];
  if (chosen === undefined) throw new Error('No starter candidate.');
  controller.dispatch({
    type: 'starter.confirm',
    speciesId: chosen.speciesId,
    nickname: 'Mochi',
  });
  await until(() => {
    const state = controller.store.getState();
    return state.phase === 'handoff' && state.saveStatus === 'saved';
  });
}

async function startNewGame(controller: AppController): Promise<void> {
  controller.dispatch({ type: 'title.openSaveList' });
  controller.dispatch({ type: 'newGame.request', slotId: 'slot-1' });
  controller.dispatch({ type: 'newGame.submitName', name: 'Ash' });
  await until(() => controller.store.getState().phase === 'starter-pending');
  await until(() => controller.store.getState().slots[0]?.state === 'available');
}

async function startIn(
  controller: AppController,
  location: SaveSnapshot['location'],
): Promise<void> {
  await startNewGame(controller);
  await commitStarter(controller);
  const snapshot = controller.currentSnapshot();
  if (snapshot === null || location === null) throw new Error('No save.');
  controller.applySnapshot(replaceSaveBody(snapshot, { location }));
  controller.dispatch({ type: 'intro.begin' });
  controller.dispatch({ type: 'world.enter' });
  await until(() => {
    const state = controller.store.getState();
    return state.phase === 'overworld' && state.world !== null && !state.busy;
  });
}

function objectTiles(map: RuntimeMapRecord, object: RuntimeMapObject): string[] {
  if (object.kind === 'light') return [];
  const bounds = objectTileBounds(map, object);
  const tiles: string[] = [];
  for (let y = bounds.minY; y <= bounds.maxY; y += 1) {
    for (let x = bounds.minX; x <= bounds.maxX; x += 1) {
      tiles.push(`${x},${y}`);
    }
  }
  return tiles;
}

/** BFS over walkable tiles, never stepping on transitions or other triggers. */
function pathToTile(
  map: RuntimeMapRecord,
  start: { tileX: number; tileY: number },
  target: string,
  forbidden: ReadonlySet<string>,
): MapDirection[] | null {
  const key = (x: number, y: number): string => `${x},${y}`;
  // Visible wild spawns are now encounter tiles: a route to a field service
  // must walk around them rather than starting a battle on the way.
  const encounterTiles = new Set(
    map.spawns
      .filter(
        (spawn) =>
          spawn.role === 'wild' && spawn.referenceId !== undefined,
      )
      .map((spawn) => key(spawn.tileX, spawn.tileY)),
  );
  const queue: Array<{ x: number; y: number; path: MapDirection[] }> = [
    { x: start.tileX, y: start.tileY, path: [] },
  ];
  const seen = new Set<string>([key(start.tileX, start.tileY)]);
  while (queue.length > 0) {
    const node = queue.shift()!;
    if (key(node.x, node.y) === target) return node.path;
    for (const direction of ['up', 'down', 'left', 'right'] as const) {
      const offset = MAP_DIRECTION_OFFSETS[direction];
      const x = node.x + offset.dx;
      const y = node.y + offset.dy;
      const id = key(x, y);
      if (seen.has(id)) continue;
      if (id !== target && (forbidden.has(id) || encounterTiles.has(id))) continue;
      if (isTileBlocked(map, x, y)) continue;
      seen.add(id);
      queue.push({ x, y, path: [...node.path, direction] });
    }
  }
  return null;
}

function triggerTilesExcept(
  map: RuntimeMapRecord,
  targetId: string,
): Set<string> {
  const tiles = new Set<string>();
  for (const object of map.objects) {
    if (object.kind === 'light' || object.id === targetId) continue;
    if (object.kind === 'transition') {
      for (const tile of objectTiles(map, object)) tiles.add(tile);
      continue;
    }
    if (object.kind === 'npc' || object.kind === 'prop' || object.kind === 'site') {
      if (object.interactionId !== undefined) {
        for (const tile of objectTiles(map, object)) tiles.add(tile);
      }
    }
  }
  return tiles;
}

async function walk(
  controller: AppController,
  path: readonly MapDirection[],
): Promise<void> {
  for (const direction of path) {
    controller.dispatch({ type: 'world.step', direction });
    await until(() => !controller.store.getState().busy);
  }
}

async function waitForInteraction(controller: AppController): Promise<void> {
  await until(() => {
    const state = controller.store.getState();
    return (
      state.dialogue !== null ||
      state.screen === 'shop' ||
      state.screen === 'healing' ||
      state.error !== null
    );
  });
}

async function advanceDialogue(controller: AppController): Promise<void> {
  for (let guard = 0; guard < 20; guard += 1) {
    const state = controller.store.getState();
    if (state.dialogue === null) return;
    controller.dispatch({ type: 'dialogue.advance' });
  }
  throw new Error('The dialogue did not finish.');
}

/** Step onto a site/object whose interaction is an `enter` trigger. */
async function triggerEnter(
  controller: AppController,
  objectId: string,
): Promise<void> {
  const state = controller.store.getState();
  if (state.world === null) throw new Error('The world is not active.');
  const map = state.world.map;
  const object = map.objects.find((candidate) => candidate.id === objectId);
  if (object === undefined || object.kind === 'light') {
    throw new Error(`Unknown map object ${objectId}.`);
  }
  const target = objectTiles(map, object)[0]!;
  const path = pathToTile(
    map,
    state.world.player,
    target,
    triggerTilesExcept(map, objectId),
  );
  if (path === null) throw new Error(`No walkable path to ${objectId}.`);
  await walk(controller, path);
  await waitForInteraction(controller);
}

/** Face and interact with a blocking NPC or prop. */
async function triggerInteract(
  controller: AppController,
  objectId: string,
): Promise<void> {
  const state = controller.store.getState();
  if (state.world === null) throw new Error('The world is not active.');
  const map = state.world.map;
  const object = map.objects.find((candidate) => candidate.id === objectId);
  if (object === undefined || object.kind === 'light') {
    throw new Error(`Unknown map object ${objectId}.`);
  }
  const bounds = objectTileBounds(map, object);
  const forbidden = triggerTilesExcept(map, objectId);
  for (let y = bounds.minY; y <= bounds.maxY; y += 1) {
    for (let x = bounds.minX; x <= bounds.maxX; x += 1) {
      forbidden.add(`${x},${y}`);
    }
  }
  let path: MapDirection[] | null = null;
  let facing: MapDirection | null = null;
  for (const direction of ['up', 'down', 'left', 'right'] as const) {
    const offset = MAP_DIRECTION_OFFSETS[direction];
    const candidateX = bounds.minX - offset.dx;
    const candidateY = bounds.minY - offset.dy;
    const key = `${candidateX},${candidateY}`;
    if (isTileBlocked(map, candidateX, candidateY)) continue;
    const candidatePath = pathToTile(
      map,
      state.world.player,
      key,
      forbidden,
    );
    if (candidatePath !== null) {
      path = candidatePath;
      facing = direction;
      break;
    }
  }
  if (path === null || facing === null) {
    throw new Error(`No walkable path adjacent to ${objectId}.`);
  }
  await walk(controller, path);
  controller.dispatch({ type: 'world.step', direction: facing });
  controller.dispatch({ type: 'world.interact' });
  await waitForInteraction(controller);
}

function newestStored(memory: MemorySaveServiceHandle): SaveSnapshot {
  const stored = memory.stored.get('slot-1')?.[0]?.snapshot;
  if (stored === undefined) throw new Error('No stored snapshot.');
  return stored;
}

describe('visible Hearthplain spawn content', () => {
  it('authors all 35 primary appearances as visible spawn nodes with their accepted facts and gates', async () => {
    const appearances = (await session.listZoneAppearances()).filter(
      (appearance) =>
        appearance.zoneId === 'hearthplain' &&
        appearance.placement === 'primary',
    );
    expect(appearances).toHaveLength(35);
    expect(appearances.some((appearance) => appearance.timeGate !== undefined)).toBe(true);
    const appearanceIds = new Set(appearances.map((appearance) => appearance.id));
    const entries = await Promise.all(
      [...new Set(appearances.map((appearance) => appearance.entryId))].map(
        (id) => session.getWildEntry(id),
      ),
    );
    const entryById: Record<string, WildEntryRecord> = {};
    for (const entry of entries) entryById[entry.id] = entry;
    const appearanceById: Record<string, ZoneAppearanceRecord> = {};
    for (const appearance of appearances) appearanceById[appearance.id] = appearance;
    const maps = (
      await Promise.all(
        [...session.listMapIds()].sort().map((id) => session.getMap(id)),
      )
    ).filter((map) => map.zoneId === 'hearthplain');
    const wildNodes = maps.flatMap((map) =>
      map.spawns
        .filter((spawn) => spawn.role === 'wild')
        .map((spawn) => ({ map, spawn })),
    );
    for (const { map, spawn } of wildNodes) {
      expect(map.zoneId).toBe('hearthplain');
      expect(spawn.referenceId).toBeDefined();
      expect(appearanceIds.has(spawn.referenceId!)).toBe(true);
    }
    for (const appearance of appearances) {
      const count = wildNodes.filter(
        ({ spawn }) => spawn.referenceId === appearance.id,
      ).length;
      // Authored node count is the appearance's active range maximum.
      expect(count, appearance.id).toBe(appearance.activeSpawnRange.max);
    }
    const zone = await session.getZone('hearthplain');
    const seen = new Set<string>();
    const species = new Set<string>();
    for (const phase of ['dawn', 'day', 'dusk', 'night'] as const) {
      const weather = zone.weatherCycle[phase];
      for (const map of maps) {
        const nodes = map.spawns
          .filter(
            (spawn): spawn is typeof spawn & { referenceId: string } =>
              spawn.role === 'wild' && spawn.referenceId !== undefined,
          )
          .map((spawn) => ({
            id: spawn.id,
            appearanceId: spawn.referenceId,
            tileX: spawn.tileX,
            tileY: spawn.tileY,
            facing: spawn.facing,
          }));
        if (nodes.length === 0) continue;
        const state = resolveVisibleSpawns({
          mapId: map.id,
          nodes,
          appearances: appearanceById,
          entries: entryById,
          timePhase: phase,
          weather,
        });
        for (const spawn of state.spawns) {
          seen.add(spawn.appearanceId);
          species.add(spawn.speciesId);
          const appearance = appearanceById[spawn.appearanceId]!;
          expect(spawn.level).toBe(appearance.level);
          expect(spawn.rarity).toBe(appearance.rarity);
          expect(spawn.spawnWeight).toBe(appearance.spawnWeight);
          expect(spawn.tierWeight).toBe(appearance.tierWeight);
          expect(spawn.activeSpawnRange).toEqual(appearance.activeSpawnRange);
          expect(spawn.respawnRule).toBe('sub-area-leave-or-rest');
          if (appearance.timeGate !== undefined) {
            expect(spawn.timeGate).toBe(appearance.timeGate);
            expect(phase).toBe(appearance.timeGate);
          }
          if (appearance.weatherGate !== undefined) {
            expect(spawn.weatherGate).toBe(appearance.weatherGate);
            expect(weather).toBe(appearance.weatherGate);
          }
        }
      }
    }
    // Every admitted appearance is visible in at least one phase; no other
    // species or wild entries appear.
    expect([...seen].sort()).toEqual([...appearanceIds].sort());
    expect([...species].sort()).toEqual(
      [...new Set(entries.map((entry) => entry.speciesId))].sort(),
    );
  });
});

describe('field services through the real content', () => {
  it('discovers a waypoint by entering it and fast-travels only to discovered waypoints', async () => {
    const { controller, memory } = createHarness();
    await controller.ready;
    await startIn(controller, {
      zoneId: 'hearthplain',
      subAreaId: 'starter-town',
      anchorId: 'starter-town-start',
    });
    await triggerEnter(controller, 'starter-town-waypoint');
    await advanceDialogue(controller);
    let state = controller.store.getState();
    expect(state.save?.world.discoveredWaypoints).toContain(
      'starter-town-waypoint',
    );
    expect(state.save?.world.discoveredPois).not.toContain('starter-town-waypoint');

    // Expose a second discovered waypoint, then use the Map overlay to travel.
    const before = controller.currentSnapshot()!;
    controller.applySnapshot(
      replaceSaveBody(before, {
        world: {
          ...before.world,
          discoveredWaypoints: ['starter-town-waypoint', 'quarry-stair-waypoint'],
        },
      }),
    );
    controller.dispatch({ type: 'menu.open' });
    controller.dispatch({ type: 'menu.openScreen', screen: 'map' });
    expect(controller.store.getState().screen).toBe('map');
    const mapView = selectMapScreenView(controller.store.getState(), world);
    expect(
      mapView?.waypoints.find((waypoint) => waypoint.id === 'quarry-stair-waypoint'),
    ).toMatchObject({ discovered: true, available: true });
    const travelFrom = controller.currentSnapshot()!;
    controller.dispatch({
      type: 'world.fastTravel',
      waypointId: 'quarry-stair-waypoint',
    });
    await until(() => {
      const current = controller.store.getState();
      return (
        current.world?.mapId === 'quarry-stair' &&
        current.world.transitioning === false
      );
    });
    state = controller.store.getState();
    expect(state.world?.player).toMatchObject({ tileX: 25, tileY: 10 });
    expect(state.screen).toBe('overworld');
    const after = controller.currentSnapshot()!;
    // Fast travel changes only location/world exploration: no encounter, no
    // quest advance, no duplicate unique instance, no item or party change.
    expect(after.quests).toEqual(travelFrom.quests);
    expect(after.flags).toEqual(travelFrom.flags);
    expect(after.uniqueSlots).toEqual(travelFrom.uniqueSlots);
    expect(after.party).toEqual(travelFrom.party);
    expect(after.boxes).toEqual(travelFrom.boxes);
    expect(after.bag).toEqual(travelFrom.bag);
    expect(after.player).toEqual(travelFrom.player);
    await controller.flushAutosave();
    const stored = newestStored(memory);
    expect(stored.location).toMatchObject({
      zoneId: 'hearthplain',
      subAreaId: 'quarry-stair',
    });
    expect(validateSaveSnapshot(stored, facts)).toEqual([]);

    // An undiscovered waypoint is refused with a visible error.
    controller.dispatch({ type: 'menu.open' });
    controller.dispatch({ type: 'menu.openScreen', screen: 'map' });
    controller.dispatch({
      type: 'world.fastTravel',
      waypointId: 'old-barrow-waypoint',
    });
    state = controller.store.getState();
    expect(state.error?.code).toBe('error.fast-travel-unavailable');
    expect(state.world?.mapId).toBe('quarry-stair');
    controller.dispose();
  });

  it('runs the Starter Town shop through the world.shop handler with buy and 50% sell', async () => {
    const { controller } = createHarness();
    await controller.ready;
    await startIn(controller, {
      zoneId: 'hearthplain',
      subAreaId: 'starter-town-shop',
      anchorId: 'shop-entry',
    });
    await triggerInteract(controller, 'shopkeeper');
    let state = controller.store.getState();
    expect(state.screen).toBe('shop');
    expect(state.service).toEqual({
      kind: 'shop',
      shopId: 'shop-starter-town',
    });
    expect(menu.shops['shop-starter-town']?.stock).toHaveLength(17);
    expect(services.shops['shop-starter-town']?.stock).toHaveLength(17);
    expect(
      services.shops['shop-starter-town']?.stock.map((line) => line.itemId),
    ).toEqual(
      expect.arrayContaining([
        'poke-ball',
        'great-ball',
        'potion',
        'super-potion',
        'antidote',
        'x-attack',
      ]),
    );
    const startMoney = state.save!.player.money;
    expect(startMoney).toBe(3000);
    controller.dispatch({
      type: 'shop.buy',
      shopId: 'shop-starter-town',
      itemId: 'potion',
      quantity: 2,
    });
    state = controller.store.getState();
    expect(state.save!.player.money).toBe(3000 - 400);
    expect(ownedItemCount(state.save!, 'potion')).toBe(2);
    // Unlimited restock: buying the same line again succeeds.
    controller.dispatch({
      type: 'shop.buy',
      shopId: 'shop-starter-town',
      itemId: 'potion',
      quantity: 1,
    });
    state = controller.store.getState();
    expect(ownedItemCount(state.save!, 'potion')).toBe(3);
    expect(state.save!.player.money).toBe(3000 - 600);
    // Sell at 50% of the authored buy price.
    controller.dispatch({ type: 'shop.sell', itemId: 'potion', quantity: 1 });
    state = controller.store.getState();
    expect(ownedItemCount(state.save!, 'potion')).toBe(2);
    expect(state.save!.player.money).toBe(3000 - 500);
    // An unaffordable purchase leaves money and Bag unchanged.
    const beforeFailed = state.save!;
    controller.dispatch({
      type: 'shop.buy',
      shopId: 'shop-starter-town',
      itemId: 'x-defense',
      quantity: 99,
    });
    expect(controller.store.getState().save).toEqual(beforeFailed);
    expect(controller.store.getState().error?.code).toBe('error.shop-failed');
    controller.dispatch({ type: 'menu.back' });
    expect(controller.store.getState().screen).toBe('overworld');
    expect(controller.store.getState().service).toBeNull();
    controller.dispose();
  });

  it('heals and rests at the Starter Town healing service with truthful autosaves', async () => {
    const { controller, memory } = createHarness();
    await controller.ready;
    await startIn(controller, {
      zoneId: 'hearthplain',
      subAreaId: 'starter-town-healing',
      anchorId: 'healing-entry',
    });
    await triggerInteract(controller, 'healer');
    let state = controller.store.getState();
    expect(state.screen).toBe('healing');
    expect(state.service?.kind).toBe('healing');
    const point = state.service?.kind === 'healing' ? state.service.point : null;
    expect(point).not.toBeNull();
    expect(point).toMatchObject({ field: false, zoneId: 'hearthplain' });

    const base = controller.currentSnapshot()!;
    const damagedParty = {
      instances: base.party.instances.map((instance) => ({
        ...instance,
        currentHp: 1,
        status: 'psn' as const,
        moves: instance.moves.map((move) => ({ ...move, currentPp: 0 })),
      })),
    };
    controller.applySnapshot(
      replaceSaveBody(base, {
        party: damagedParty,
        time: { phase: 'day', progress: 0.4 },
        lastHealingPoint: null,
      }),
    );
    controller.dispatch({ type: 'heal.healParty' });
    state = controller.store.getState();
    const healedInstance = state.save!.party.instances[0]!;
    const maxHp = calculateInstanceStats(
      healedInstance,
      game.progression,
    ).maxHp;
    expect(healedInstance.currentHp).toBe(maxHp);
    expect(healedInstance.status).toBe('none');
    expect(healedInstance.moves[0]?.currentPp).toBe(
      game.progression.moves[healedInstance.moves[0]!.moveId]?.pp,
    );
    expect(state.save!.time).toEqual({ phase: 'day', progress: 0.4 });
    expect(state.save!.lastHealingPoint).toMatchObject({
      zoneId: 'hearthplain',
      subAreaId: 'starter-town-healing',
    });
    expect(state.save!.lastHealingPoint?.anchorId).toBe(
      positionAnchorId(
        state.world!.player.tileX,
        state.world!.player.tileY,
      ),
    );
    await controller.flushAutosave();
    let stored = newestStored(memory);
    expect(stored.lastHealingPoint).toEqual(state.save!.lastHealingPoint);
    expect(stored.time).toEqual({ phase: 'day', progress: 0.4 });
    // Heal Party did not autosave a different time phase: the point is saved,
    // the time stays exactly where it was.
    controller.dispatch({ type: 'heal.rest' });
    state = controller.store.getState();
    expect(state.save!.time).toEqual({ phase: 'dusk', progress: 0 });
    expect(state.save!.lastHealingPoint).toEqual(stored.lastHealingPoint);
    await controller.flushAutosave();
    stored = newestStored(memory);
    expect(stored.time).toEqual({ phase: 'dusk', progress: 0 });
    expect(validateSaveSnapshot(stored, facts)).toEqual([]);

    // A whiteout returns to the last healing point and restores the party for
    // free, but it is not a save point: no write is triggered.
    const storedCount = memory.stored.get('slot-1')?.length ?? 0;
    const timeBeforeWhiteout = state.save!.time;
    const movedLocation = {
      zoneId: 'hearthplain',
      subAreaId: 'millrace-run',
      anchorId: 'millrace-run-entry',
    };
    controller.applySnapshot(
      replaceSaveBody(controller.currentSnapshot()!, {
        party: {
          instances: state.save!.party.instances.map((instance) => ({
            ...instance,
            currentHp: 1,
          })),
        },
        location: movedLocation,
      }),
    );
    controller.dispatch({ type: 'world.whiteout' });
    await until(() => {
      const current = controller.store.getState();
      return (
        current.phase === 'overworld' &&
        current.world !== null &&
        !current.busy
      );
    });
    state = controller.store.getState();
    expect(state.save!.party.instances[0]!.currentHp).toBe(maxHp);
    expect(state.save!.location).toEqual(stored.lastHealingPoint);
    expect(state.save!.location).not.toEqual(movedLocation);
    expect(state.save!.time).toEqual(timeBeforeWhiteout);
    expect(state.world?.mapId).toBe('starter-town-healing');
    expect(state.notice?.code).toBe('notice.whiteout');
    expect(state.save!.player.money).toBe(stored.player.money);
    expect(state.save!.bag).toEqual(stored.bag);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(memory.stored.get('slot-1')?.length ?? 0).toBe(storedCount);
    controller.dispose();
  });

  it('completes the bike/dash task through enter interactions and persists the field ability', async () => {
    const { controller, memory } = createHarness();
    await controller.ready;
    await startIn(controller, {
      zoneId: 'hearthplain',
      subAreaId: 'millrace-run',
      anchorId: 'millrace-run-entry',
    });
    const flags = (): readonly string[] =>
      controller.store.getState().save?.flags ?? [];
    await triggerEnter(controller, 'bike-crank-pin');
    // The task site announces its field-ability tutorial trigger even though
    // no first-hour prompt content is authored in M2.
    expect(controller.store.getState().tutorialTriggers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          moment: 'field-ability',
          fieldTaskStage: 'site',
          fieldTaskId: 'bike-dash',
          fieldTaskStepId: 'crank-pin',
        }),
      ]),
    );
    await advanceDialogue(controller);
    expect(flags()).toContain('world.bike-dash.crank-pin');
    await controller.flushAutosave();
    expect(newestStored(memory).flags).toContain('world.bike-dash.crank-pin');

    await triggerEnter(controller, 'delivery-bike');
    await advanceDialogue(controller);
    expect(flags()).toContain('world.bike-dash.refit');
    await triggerEnter(controller, 'millrace-crossing');
    await advanceDialogue(controller);
    expect(flags()).toContain('world.bike-dash.complete');
    expect(
      controller.store.getState().save?.world.fieldAbilities,
    ).toContain('bike-dash');
    // The task did not discover the cave waypoint or touch the millrace cave.
    expect(
      controller.store.getState().save?.world.discoveredWaypoints,
    ).not.toContain('millrace-cave-waypoint');
    await controller.flushAutosave();
    const stored = newestStored(memory);
    expect(stored.world.fieldAbilities).toContain('bike-dash');
    expect(stored.flags).toEqual(
      expect.arrayContaining([
        'world.bike-dash.crank-pin',
        'world.bike-dash.refit',
        'world.bike-dash.complete',
      ]),
    );
    const ids = { party: stored.party, unique: stored.uniqueSlots };
    controller.dispose();

    const reloaded = createHarness(memory);
    await reloaded.controller.ready;
    reloaded.controller.dispatch({ type: 'slot.continue', slotId: 'slot-1' });
    await until(() => {
      const state = reloaded.controller.store.getState();
      return state.phase === 'overworld' && state.world !== null && !state.busy;
    });
    const state = reloaded.controller.store.getState();
    expect(state.save?.world.fieldAbilities).toContain('bike-dash');
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'world.bike-dash.crank-pin',
        'world.bike-dash.refit',
        'world.bike-dash.complete',
      ]),
    );
    expect(state.save?.party).toEqual(ids.party);
    expect(state.save?.uniqueSlots).toEqual(ids.unique);
    expect(state.world?.mapId).toBe('millrace-run');
    expect(validateSaveSnapshot(state.save!, facts)).toEqual([]);
    reloaded.controller.dispose();
  });

  it('completes the Glide task at the Canopy Sail and persists the permanent field ability', async () => {
    const { controller, memory } = createHarness();
    await controller.ready;
    await startIn(controller, {
      zoneId: 'glimmerwood',
      subAreaId: 'hollowheart',
      anchorId: 'hollowheart-start',
    });
    const flags = (): readonly string[] =>
      controller.store.getState().save?.flags ?? [];
    const bagBefore = controller.currentSnapshot()!.bag;
    const controlsBefore = controller.store.getState().deviceSettings.controls;

    await triggerEnter(controller, 'canopy-sail-lines');
    expect(controller.store.getState().tutorialTriggers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          moment: 'field-ability',
          fieldTaskStage: 'site',
          fieldTaskId: 'glide',
          fieldTaskStepId: 'sail-lines',
        }),
      ]),
    );
    await advanceDialogue(controller);
    expect(flags()).toContain('world.glide.sail-lines');
    expect(flags()).not.toContain('world.glide.haul');

    await triggerEnter(controller, 'canopy-sail');
    await advanceDialogue(controller);
    expect(flags()).toContain('world.glide.haul');
    expect(flags()).not.toContain('world.glide.complete');

    await triggerEnter(controller, 'canopy-sail-updraft');
    await advanceDialogue(controller);
    expect(flags()).toContain('world.glide.complete');
    const done = controller.store.getState();
    expect(done.save?.world.fieldAbilities).toContain('glide');
    // Glide consumes no item and adds no new input binding.
    expect(controller.currentSnapshot()!.bag).toEqual(bagBefore);
    expect(done.deviceSettings.controls).toEqual(controlsBefore);
    // The Glide task does not discover any Glimmerwood waypoint or lair.
    expect(done.save?.world.discoveredWaypoints).not.toContain(
      'root-caves-waypoint',
    );
    expect(done.save?.world.discoveredWaypoints).not.toContain(
      'haunted-grove-waypoint',
    );
    await controller.flushAutosave();
    const stored = newestStored(memory);
    expect(stored.world.fieldAbilities).toContain('glide');
    expect(stored.flags).toEqual(
      expect.arrayContaining([
        'world.glide.sail-lines',
        'world.glide.haul',
        'world.glide.complete',
      ]),
    );
    expect(validateSaveSnapshot(stored, facts)).toEqual([]);
    controller.dispose();

    const reloaded = createHarness(memory);
    await reloaded.controller.ready;
    reloaded.controller.dispatch({ type: 'slot.continue', slotId: 'slot-1' });
    await until(() => {
      const state = reloaded.controller.store.getState();
      return state.phase === 'overworld' && state.world !== null && !state.busy;
    });
    const state = reloaded.controller.store.getState();
    expect(state.save?.world.fieldAbilities).toContain('glide');
    expect(state.world?.mapId).toBe('hollowheart');
    expect(validateSaveSnapshot(state.save!, facts)).toEqual([]);
    reloaded.controller.dispose();
  });
  it('completes the climb task through enter interactions and persists the permanent field ability', async () => {
    const { controller, memory } = createHarness();
    await controller.ready;
    await startIn(controller, {
      zoneId: 'hearthplain',
      subAreaId: 'quarry-stair',
      anchorId: 'quarry-stair-start',
    });
    const flags = (): readonly string[] =>
      controller.store.getState().save?.flags ?? [];
    const bagBefore = controller.currentSnapshot()!.bag;
    const partyBefore = controller.currentSnapshot()!.party;
    await triggerEnter(controller, 'peg-tool-crib');
    expect(controller.store.getState().tutorialTriggers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          moment: 'field-ability',
          fieldTaskStage: 'site',
          fieldTaskId: 'climb',
          fieldTaskStepId: 'peg-tool-crib',
        }),
      ]),
    );
    await advanceDialogue(controller);
    expect(flags()).toContain('world.climb.peg-tool-crib');
    expect(controller.store.getState().save?.world.fieldAbilities).not.toContain(
      'climb',
    );
    await controller.flushAutosave();
    expect(newestStored(memory).flags).toContain('world.climb.peg-tool-crib');

    await triggerEnter(controller, 'handhold-refit');
    await advanceDialogue(controller);
    expect(flags()).toContain('world.climb.refit');
    expect(controller.store.getState().save?.world.fieldAbilities).not.toContain(
      'climb',
    );
    await triggerEnter(controller, 'switchback-climb');
    await advanceDialogue(controller);
    expect(flags()).toContain('world.climb.complete');
    expect(controller.store.getState().save?.world.fieldAbilities).toContain(
      'climb',
    );
    expect(controller.store.getState().tutorialTriggers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          moment: 'field-ability',
          fieldTaskStage: 'earned',
          fieldTaskId: 'climb',
          fieldTaskStepId: 'switchback-climb',
        }),
      ]),
    );
    // The task grants the permanent ability without spending an item or
    // changing the party; only the climb task grants climb.
    const after = controller.currentSnapshot()!;
    expect(after.bag).toEqual(bagBefore);
    expect(after.party).toEqual(partyBefore);
    const climb = services.fieldTasks['climb'];
    expect(climb?.steps.map((step) => step.id)).toEqual([
      'peg-tool-crib',
      'handhold-refit',
      'switchback-climb',
    ]);
    expect(
      Object.values(services.fieldTasks)
        .filter((task) =>
          task.steps.some((step) => step.grantsFieldAbility === 'climb'),
        )
        .map((task) => task.id),
    ).toEqual(['climb']);

    await controller.flushAutosave();
    const stored = newestStored(memory);
    expect(stored.world.fieldAbilities).toContain('climb');
    expect(stored.flags).toEqual(
      expect.arrayContaining([
        'world.climb.peg-tool-crib',
        'world.climb.refit',
        'world.climb.complete',
      ]),
    );
    controller.dispose();

    const reloaded = createHarness(memory);
    await reloaded.controller.ready;
    reloaded.controller.dispatch({ type: 'slot.continue', slotId: 'slot-1' });
    await until(() => {
      const state = reloaded.controller.store.getState();
      return state.phase === 'overworld' && state.world !== null && !state.busy;
    });
    const state = reloaded.controller.store.getState();
    expect(state.save?.world.fieldAbilities).toContain('climb');
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'world.climb.peg-tool-crib',
        'world.climb.refit',
        'world.climb.complete',
      ]),
    );
    expect(state.world?.mapId).toBe('quarry-stair');
    expect(validateSaveSnapshot(state.save!, facts)).toEqual([]);
    reloaded.controller.dispose();
  });

  it('preserves the Old Barrow and Millrace Cave lair sites, waypoints, and ungated field access', async () => {
    const expectations = [
      {
        mapId: 'old-barrow',
        lairId: 'old-barrow-lair',
        waypointId: 'old-barrow-waypoint',
      },
      {
        mapId: 'millrace-run',
        lairId: 'millrace-cave-lair',
        waypointId: 'millrace-cave-waypoint',
      },
    ] as const;
    for (const { mapId, lairId, waypointId } of expectations) {
      const map = await world.loadMap(mapId);
      expect(map.objects).toContainEqual(
        expect.objectContaining({ kind: 'site', id: lairId, siteKind: 'lair' }),
      );
      expect(map.objects).toContainEqual(
        expect.objectContaining({
          kind: 'site',
          id: waypointId,
          siteKind: 'waypoint',
          interactionId: waypointId,
        }),
      );
      expect(world.worldIndexByMapId[mapId]?.sites).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            id: lairId,
            siteKind: 'lair',
            category: 'lair',
          }),
          expect.objectContaining({
            id: waypointId,
            siteKind: 'waypoint',
            category: 'waypoint',
          }),
        ]),
      );
    }
    const interactionIds = session.listRecordIds(QUEST_FAMILY_IDS.interactions);
    const interactions = await Promise.all(
      interactionIds.map((id) =>
        session.getRecord(QUEST_FAMILY_IDS.interactions, id, interactionSchema),
      ),
    );
    for (const { lairId, waypointId } of expectations) {
      const waypoint = interactions.find(
        (interaction) => interaction.id === waypointId,
      );
      expect(waypoint?.condition).toBeUndefined();
      expect(waypoint?.effects).toEqual([{ discoverWaypoint: waypointId }]);
      // No interaction gates a Hearthplain secondary lair behind a field
      // ability; the wave-3 confrontation interiors remain the only gates.
      expect(
        interactions.filter(
          (interaction) =>
            interaction.target.kind === 'object' &&
            interaction.target.objectId === lairId &&
            interaction.condition !== undefined &&
            JSON.stringify(interaction.condition).includes('fieldAbility'),
        ),
      ).toEqual([]);
    }
  });
});

describe('world catalog presentation content', () => {
  it('reads zone field music and environment fallback colors from content', () => {
    expect(world.zonesById['hearthplain']?.fieldMusicId).toBe(
      'music:field-hearthplain',
    );
    expect(world.assetColors['env:hearthplain-props']).toBe('#6b8f4b');
    expect(world.assetColors['env:hearthplain-buildings']).toBe('#9a6a4f');
  });

  it('resolves T0 environment sheets only when the composition root supplies URLs', async () => {
    expect(world.art).toBeUndefined();
    const withArt = await loadWorldCatalog(session, {
      resolveAssetUrl: (file) => file,
    });
    expect(
      withArt.art?.environmentUrls['env:hearthplain-tileset'],
    ).toBe('art/t0/env/hearthplain-tileset.png');
    expect(
      withArt.art?.environmentUrls['env:hearthplain-buildings'],
    ).toBe('art/t0/env/hearthplain-buildings.png');
    expect(withArt.art?.actorUrls['sprite:player']).toBe(
      'art/t0/sprite/player.png',
    );
    expect(withArt.art?.actorUrls['sprite:npc-set']).toBe(
      'art/t0/sprite/npc-set.png',
    );
    expect(withArt.art?.npcSpriteRows).toMatchObject({
      archivist: 0,
      cobb: 1,
      wren: 2,
      orris: 3,
      marlow: 4,
      'quarry-master': 5,
      shopkeeper: 6,
      healer: 7,
    });
    expect(withArt.art?.overworldSprites['pidgey']).toMatchObject({
      frameWidth: 24,
      frameHeight: 40,
      columns: 5,
      rows: 8,
    });
    expect(withArt.art?.overworldSprites['audino']).toMatchObject({
      frameWidth: 32,
      frameHeight: 48,
      columns: 4,
      rows: 8,
    });
    expect(withArt.art?.environmentUrls['sprite:player']).toBeUndefined();
    expect(menu.itemIconUrl).toBe('art/t0/ui/item-icons.png');
    expect(menu.itemIconCells['potion']).toBe(0);
    expect(menu.itemIconUrls['potion']).toBe('art/pokeapi/items/potion.png');
    expect(menu.itemIconUrls['poke-ball']).toBe(
      'art/t0/ui/ball-poke-ball.png',
    );
    expect(menu.itemIconUrls['tm-acid-spray']).toBe(
      'art/t0/ui/item-icon-tm-acid-spray.png',
    );
    expect(menu.itemIconUrls['ability-capsule']).toBe(
      'art/pokeapi/items/ability-capsule.png',
    );
    expect(Object.keys(menu.itemIconUrls)).toHaveLength(600);
    expect(menu.fontUrl).toBe('fonts/silkscreen/silkscreen-regular.ttf');
    expect(menu.skin.panelUrl).toBe('art/t0/ui/panel.png');
    expect(menu.skin.buttonUrl).toBe('art/t0/ui/button.png');
    expect(menu.skin.buttonPrimaryUrl).toBe('art/t0/ui/button-primary.png');
    expect(menu.skin.buttonDangerUrl).toBe('art/t0/ui/button-danger.png');
    const town = await withArt.loadMap('starter-town');
    expect(
      town.objects.find((object) => object.id === 'archive-building'),
    ).toMatchObject({ kind: 'prop', artFrame: 'archive' });
  });
});

/** Walk onto a transition and wait for the target map to settle. */
async function walkIntoTransition(
  controller: AppController,
  objectId: string,
): Promise<void> {
  const state = controller.store.getState();
  if (state.world === null) throw new Error('The world is not active.');
  const map = state.world.map;
  const object = map.objects.find((candidate) => candidate.id === objectId);
  if (object === undefined || object.kind !== 'transition') {
    throw new Error(`Unknown transition ${objectId}.`);
  }
  const target = objectTiles(map, object)[0]!;
  const path = pathToTile(
    map,
    state.world.player,
    target,
    triggerTilesExcept(map, objectId),
  );
  if (path === null) throw new Error(`No walkable path to ${objectId}.`);
  await walk(controller, path);
  await until(() => {
    const current = controller.store.getState();
    return (
      !current.busy &&
      !current.world?.transitioning &&
      current.world?.mapId !== map.id
    );
  });
}

describe('Mirewood Basin field runtime', () => {
  it('completes the Swim/Dive task with a permanent ability, no item spend, and no new input', async () => {
    const { controller, memory } = createHarness();
    await controller.ready;
    await startIn(controller, {
      zoneId: 'mirewood',
      subAreaId: 'sunken-lock',
      anchorId: 'sunken-lock-entry',
    });
    const flags = (): readonly string[] =>
      controller.store.getState().save?.flags ?? [];
    const before = controller.store.getState();
    const bagBefore = before.save!.bag;
    const moneyBefore = before.save!.player.money;
    const questsBefore = JSON.stringify(before.save!.quests);
    const controlsBefore = JSON.parse(
      JSON.stringify(before.deviceSettings.controls),
    );

    await triggerEnter(controller, 'sluice-intake-flood-wood');
    expect(controller.store.getState().tutorialTriggers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          moment: 'field-ability',
          fieldTaskStage: 'site',
          fieldTaskId: 'swim-dive',
          fieldTaskStepId: 'flood-wood',
        }),
      ]),
    );
    await advanceDialogue(controller);
    expect(flags()).toContain('world.swim-dive.flood-wood');
    expect(
      controller.store.getState().save?.world.fieldAbilities,
    ).not.toContain('swim-dive');

    await triggerEnter(controller, 'sluice-lock-crank');
    await advanceDialogue(controller);
    expect(flags()).toContain('world.swim-dive.complete');
    const state = controller.store.getState();
    expect(state.save?.world.fieldAbilities).toContain('swim-dive');
    // Permanent ability, no item or money spent, no new input mapping, and
    // no quest or badge gate was touched.
    expect(state.save?.bag).toEqual(bagBefore);
    expect(state.save?.player.money).toBe(moneyBefore);
    expect(JSON.stringify(state.save?.quests)).toBe(questsBefore);
    expect(state.deviceSettings.controls).toEqual(controlsBefore);
    expect(state.save?.world.discoveredWaypoints).not.toContain(
      'sunken-lock-waypoint',
    );

    await controller.flushAutosave();
    const stored = newestStored(memory);
    expect(stored.world.fieldAbilities).toContain('swim-dive');
    expect(stored.flags).toEqual(
      expect.arrayContaining([
        'world.swim-dive.flood-wood',
        'world.swim-dive.complete',
      ]),
    );
    expect(stored.bag).toEqual(bagBefore);
    controller.dispose();

    const reloaded = createHarness(memory);
    await reloaded.controller.ready;
    reloaded.controller.dispatch({ type: 'slot.continue', slotId: 'slot-1' });
    await until(() => {
      const current = reloaded.controller.store.getState();
      return (
        current.phase === 'overworld' &&
        current.world !== null &&
        !current.busy
      );
    });
    const reloadedState = reloaded.controller.store.getState();
    expect(reloadedState.save?.world.fieldAbilities).toContain('swim-dive');
    expect(reloadedState.world?.mapId).toBe('sunken-lock');
    expect(validateSaveSnapshot(reloadedState.save!, facts)).toEqual([]);
    reloaded.controller.dispose();
  });

  it('switches Sedge and Fenwick dialogue states on the accepted Mirewood story flags', async () => {
    const { controller } = createHarness();
    await controller.ready;
    await startIn(controller, {
      zoneId: 'mirewood',
      subAreaId: 'stilt-hamlet',
      anchorId: 'stilt-hamlet-start',
    });
    const setFlags = (flags: readonly string[]): void => {
      const base = controller.currentSnapshot()!;
      controller.applySnapshot(replaceSaveBody(base, { flags: [...flags] }));
    };

    await triggerInteract(controller, 'sedge');
    expect(controller.store.getState().dialogue?.variantId).toBe('request');
    await advanceDialogue(controller);

    setFlags([
      'side.lock-keepers-float.depth-gauge-reads',
      'side.net-house.boardwalk-shortcut-open',
      'world.mirewood.tide-tallies-read',
    ]);
    await triggerInteract(controller, 'sedge');
    expect(controller.store.getState().dialogue?.variantId).toBe('mystery');
    await advanceDialogue(controller);

    setFlags([
      'side.lock-keepers-float.depth-gauge-reads',
      'side.counting-posts.counting-post-restored',
      'side.net-house.boardwalk-shortcut-open',
    ]);
    await triggerInteract(controller, 'sedge');
    expect(controller.store.getState().dialogue?.variantId).toBe('world');
    await advanceDialogue(controller);

    setFlags([]);
    await triggerInteract(controller, 'fenwick');
    expect(controller.store.getState().dialogue?.variantId).toBe('base');
    await advanceDialogue(controller);

    setFlags(['side.lock-keepers-float.depth-gauge-reads']);
    await triggerInteract(controller, 'fenwick');
    expect(controller.store.getState().dialogue?.variantId).toBe('changed');
    await advanceDialogue(controller);
    controller.dispose();
  });

  it('opens the Stilt Hamlet shop and healing service', async () => {
    const shop = createHarness();
    await shop.controller.ready;
    await startIn(shop.controller, {
      zoneId: 'mirewood',
      subAreaId: 'stilt-hamlet-shop',
      anchorId: 'stilt-hamlet-shop-entry',
    });
    await triggerInteract(shop.controller, 'stilt-shopkeeper');
    expect(shop.controller.store.getState().screen).toBe('shop');
    expect(shop.controller.store.getState().service).toEqual({
      kind: 'shop',
      shopId: 'shop-stilt-hamlet',
    });
    shop.controller.dispatch({ type: 'menu.back' });
    expect(shop.controller.store.getState().screen).toBe('overworld');
    shop.controller.dispose();

    const healing = createHarness();
    await healing.controller.ready;
    await startIn(healing.controller, {
      zoneId: 'mirewood',
      subAreaId: 'stilt-hamlet-healing',
      anchorId: 'stilt-hamlet-healing-entry',
    });
    await triggerInteract(healing.controller, 'stilt-healer');
    expect(healing.controller.store.getState().screen).toBe('healing');
    expect(healing.controller.store.getState().service).toMatchObject({
      kind: 'healing',
      point: {
        zoneId: 'mirewood',
        subAreaId: 'stilt-hamlet-healing',
        field: false,
      },
    });
    healing.controller.dispose();
  });

  it('heals at the Drowned Bell field point and discovers Mirewood sites', async () => {
    const { controller } = createHarness();
    await controller.ready;
    await startIn(controller, {
      zoneId: 'mirewood',
      subAreaId: 'drowned-bell',
      anchorId: 'drowned-bell-entry',
    });
    const flags = (): readonly string[] =>
      controller.store.getState().save?.flags ?? [];

    await triggerEnter(controller, 'drowned-bell-field-heal');
    expect(controller.store.getState().screen).toBe('healing');
    expect(controller.store.getState().service).toMatchObject({
      kind: 'healing',
      point: {
        zoneId: 'mirewood',
        subAreaId: 'drowned-bell',
        field: true,
      },
    });
    controller.dispatch({ type: 'menu.back' });
    expect(controller.store.getState().screen).toBe('overworld');

    await triggerEnter(controller, 'drowned-bell-route-stone');
    await advanceDialogue(controller);
    expect(flags()).toContain('world.mirewood.drowned-bell-route-read');

    await triggerEnter(controller, 'drowned-bell-waypoint');
    await advanceDialogue(controller);
    expect(
      controller.store.getState().save?.world.discoveredWaypoints,
    ).toContain('drowned-bell-waypoint');
    controller.dispose();
  });

  it('crosses R2 between Millrace Run and Sunken Lock in both directions', async () => {
    const { controller } = createHarness();
    await controller.ready;
    await startIn(controller, {
      zoneId: 'hearthplain',
      subAreaId: 'millrace-run',
      anchorId: 'millrace-run-entry',
    });
    await walkIntoTransition(controller, 'millrace-run-to-sunken-lock');
    let state = controller.store.getState();
    expect(state.world?.mapId).toBe('sunken-lock');
    expect(state.save?.location).toEqual({
      zoneId: 'mirewood',
      subAreaId: 'sunken-lock',
      anchorId: 'sunken-lock-from-millrace',
    });

    await walkIntoTransition(controller, 'sunken-lock-to-millrace');
    state = controller.store.getState();
    expect(state.world?.mapId).toBe('millrace-run');
    expect(state.save?.location).toEqual({
      zoneId: 'hearthplain',
      subAreaId: 'millrace-run',
      anchorId: 'millrace-run-from-sunken-lock',
    });
    controller.dispose();
  });
});
