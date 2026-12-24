import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DirectoryChunkSource } from '@pokeworld/adapters';
import {
  createAppController,
  findNpcMapIndex,
  loadDialogueCatalog,
  loadWorldCatalog,
  openContent,
  selectDialogueView,
  selectMessageLog,
  type AppController,
  type ContentSession,
  type DialogueCatalog,
  type StarterHandoffConfig,
  type WorldCatalog,
} from '@pokeworld/application';
import {
  MAP_DIRECTION_OFFSETS,
  isTileBlocked,
  objectTileBounds,
  validateSaveSnapshot,
  type ContentManifest,
  type MapDirection,
  type RuntimeMapRecord,
} from '@pokeworld/core';
import {
  cleanupTempDirs,
  makeTempDir,
  productionContentPath,
  readJson,
  runCli,
} from './support/content-fixtures';
import {
  testSaveFacts,
  testStarterCatalog,
  zeroRandom,
} from './support/save-facts';
import {
  createMemorySaveService,
  type MemorySaveServiceHandle,
} from './support/memory-save-service';

const FIXED_NOW = '2026-01-02T03:04:05.000Z';

let session: ContentSession;
let dialogue: DialogueCatalog;
let world: WorldCatalog;
let handoff: StarterHandoffConfig;

async function until(predicate: () => boolean): Promise<void> {
  for (let attempt = 0; attempt < 600; attempt += 1) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  throw new Error('The expected real-content state was not reached.');
}

beforeAll(async () => {
  const outDir = makeTempDir('dialogue-content');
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
  dialogue = loadDialogueCatalog(session);
  world = await loadWorldCatalog(session);
  const archivist = await dialogue.getCastEntry('archivist');
  const handoffMap = await findNpcMapIndex(world, 'archivist');
  if (archivist?.scriptId === undefined || handoffMap === null) {
    throw new Error('The production handoff is not authored.');
  }
  handoff = {
    scriptId: archivist.scriptId,
    location: {
      zoneId: handoffMap.zoneId,
      subAreaId: handoffMap.subAreaId,
      anchorId: handoffMap.startAnchorId,
    },
  };
});

afterAll(cleanupTempDirs);

function createHarness(
  options: { readonly handoff?: StarterHandoffConfig } = {},
): {
  readonly controller: AppController;
  readonly memory: MemorySaveServiceHandle;
} {
  const facts = testSaveFacts();
  const memory = createMemorySaveService({
    validate: (snapshot) => validateSaveSnapshot(snapshot, facts),
  });
  let counter = 0;
  const controller = createAppController({
    save: memory.service,
    catalog: testStarterCatalog(),
    facts,
    clock: { now: () => new Date(FIXED_NOW) },
    random: zeroRandom(),
    ids: { next: (prefix) => `${prefix}-${++counter}` },
    world,
    dialogue,
    ...(options.handoff === undefined ? {} : { handoff: options.handoff }),
  });
  return { controller, memory };
}

async function startNewGame(controller: AppController): Promise<void> {
  controller.dispatch({ type: 'title.openSaveList' });
  controller.dispatch({ type: 'newGame.request', slotId: 'slot-1' });
  controller.dispatch({ type: 'newGame.submitName', name: 'Ash' });
  await until(
    () => controller.store.getState().phase === 'starter-pending',
  );
  await until(() => controller.store.getState().slots[0]?.state === 'available');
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

async function enterWorld(controller: AppController): Promise<void> {
  controller.dispatch({ type: 'world.enter' });
  await until(() => {
    const state = controller.store.getState();
    return state.phase === 'overworld' && state.world !== null && !state.busy;
  });
}

function tileBounds(
  map: RuntimeMapRecord,
  object: { readonly x: number; readonly y: number; readonly width: number; readonly height: number },
): { minX: number; minY: number; maxX: number; maxY: number } {
  return objectTileBounds(map, object);
}

function containsTile(
  bounds: { minX: number; minY: number; maxX: number; maxY: number },
  x: number,
  y: number,
): boolean {
  return x >= bounds.minX && x <= bounds.maxX && y >= bounds.minY && y <= bounds.maxY;
}

function isAdjacent(
  bounds: { minX: number; minY: number; maxX: number; maxY: number },
  x: number,
  y: number,
): boolean {
  const dx =
    x < bounds.minX
      ? bounds.minX - x
      : x > bounds.maxX
        ? x - bounds.maxX
        : 0;
  const dy =
    y < bounds.minY
      ? bounds.minY - y
      : y > bounds.maxY
        ? y - bounds.maxY
        : 0;
  return dx + dy === 1;
}

function directionToward(
  bounds: { minX: number; minY: number; maxX: number; maxY: number },
  x: number,
  y: number,
): MapDirection {
  for (const direction of ['up', 'down', 'left', 'right'] as const) {
    const offset = MAP_DIRECTION_OFFSETS[direction];
    if (containsTile(bounds, x + offset.dx, y + offset.dy)) return direction;
  }
  throw new Error('The target is not adjacent.');
}

function pathToAdjacent(
  map: RuntimeMapRecord,
  start: { tileX: number; tileY: number },
  bounds: { minX: number; minY: number; maxX: number; maxY: number },
): MapDirection[] {
  const transitionTiles = new Set<string>();
  for (const object of map.objects) {
    if (object.kind !== 'transition') continue;
    const transitionBounds = tileBounds(map, object);
    for (let x = transitionBounds.minX; x <= transitionBounds.maxX; x += 1) {
      for (let y = transitionBounds.minY; y <= transitionBounds.maxY; y += 1) {
        transitionTiles.add(`${x},${y}`);
      }
    }
  }
  const key = (x: number, y: number): string => `${x},${y}`;
  const queue: Array<{ x: number; y: number; path: MapDirection[] }> = [
    { x: start.tileX, y: start.tileY, path: [] },
  ];
  const seen = new Set<string>([key(start.tileX, start.tileY)]);
  while (queue.length > 0) {
    const node = queue.shift()!;
    if (isAdjacent(bounds, node.x, node.y)) return node.path;
    for (const direction of ['up', 'down', 'left', 'right'] as const) {
      const offset = MAP_DIRECTION_OFFSETS[direction];
      const x = node.x + offset.dx;
      const y = node.y + offset.dy;
      const id = key(x, y);
      if (seen.has(id)) continue;
      if (isTileBlocked(map, x, y)) continue;
      if (transitionTiles.has(id)) continue;
      seen.add(id);
      queue.push({ x, y, path: [...node.path, direction] });
    }
  }
  throw new Error('No walkable path to the target.');
}

async function faceAndInteract(
  controller: AppController,
  objectId: string,
): Promise<void> {
  const state = controller.store.getState();
  if (state.world === null) throw new Error('The world is not active.');
  const map = state.world.map;
  const target = map.objects.find((object) => object.id === objectId);
  if (target === undefined) throw new Error(`Unknown map object ${objectId}.`);
  if (target.kind === 'light') {
    throw new Error(`Map object ${objectId} has no interactable footprint.`);
  }
  const bounds = tileBounds(map, target);
  const path = pathToAdjacent(map, state.world.player, bounds);
  for (const direction of path) {
    controller.dispatch({ type: 'world.step', direction });
    await until(() => !controller.store.getState().busy);
  }
  const player = controller.store.getState().world!.player;
  controller.dispatch({
    type: 'world.step',
    direction: directionToward(bounds, player.tileX, player.tileY),
  });
  controller.dispatch({ type: 'world.interact' });
  await until(() => controller.store.getState().dialogue !== null);
}

describe('production dialogue and interaction content', () => {
  it('plays the real starter handoff inside the Archivist archive and enters the real map', async () => {
    const { controller, memory } = createHarness({ handoff });
    await controller.ready;
    await startNewGame(controller);
    await commitStarter(controller);
    await until(() => controller.store.getState().dialogue !== null);

    let state = controller.store.getState();
    expect(state.handoffStage).toBe('dialogue');
    let view = selectDialogueView(state);
    expect(view).toMatchObject({
      kind: 'line',
      speakerLabel: 'The Archivist',
      scriptId: 'starter-handoff',
    });
    expect(view?.text).toContain('Six companions answered the roll');

    for (let guard = 0; guard < 20; guard += 1) {
      const current = selectDialogueView(controller.store.getState());
      if (current === null) break;
      if (current.kind === 'line') {
        controller.dispatch({ type: 'dialogue.advance' });
      } else {
        controller.dispatch({ type: 'dialogue.choose', optionIndex: 0 });
      }
      if (current.kind === 'prompt') {
        state = controller.store.getState();
        expect(state.save?.bag.items).toEqual([
          { itemId: 'poke-ball', quantity: 10 },
          { itemId: 'potion', quantity: 5 },
        ]);
        expect(state.save?.flags).toEqual([
          'world.starter-kit-given',
          'world.handoff-complete',
        ]);
      }
    }
    await until(() => {
      const current = controller.store.getState();
      return current.dialogue === null && !current.busy;
    });
    state = controller.store.getState();
    expect(state.handoffStage).toBe('ready');
    expect(state.save?.location).toEqual(handoff.location);
    expect(handoff.location).toEqual({
      zoneId: 'hearthplain',
      subAreaId: 'starter-archive',
      anchorId: 'archives-start',
    });
    const stored = memory.stored.get('slot-1')?.[0]?.snapshot;
    expect(stored?.location).toEqual(handoff.location);
    expect(validateSaveSnapshot(stored, testSaveFacts())).toEqual([]);
    const log = selectMessageLog(state);
    expect(log.entries.map((entry) => entry.label)).toEqual(
      expect.arrayContaining(['The Archivist', 'Wren', 'Cobb']),
    );

    await enterWorld(controller);
    state = controller.store.getState();
    expect(state.world?.mapId).toBe('starter-archive');
    expect(state.world?.player).toEqual({
      tileX: 10,
      tileY: 12,
      facing: 'up',
    });
    expect(state.save?.location).toEqual(handoff.location);

    // Talking to the Archivist after the handoff selects the complete variant.
    await faceAndInteract(controller, 'archivist');
    view = selectDialogueView(controller.store.getState());
    expect(view).toMatchObject({
      kind: 'line',
      speakerLabel: 'The Archivist',
      variantId: 'complete',
    });
    expect(view?.text).toContain('The Hearthplain is yours to walk now.');
    controller.dispatch({ type: 'dialogue.advance' });
    expect(controller.store.getState().dialogue).toBeNull();

    // Examining the real archive counter dispatches its object binding.
    await faceAndInteract(controller, 'archive-counter');
    view = selectDialogueView(controller.store.getState());
    expect(view).toMatchObject({ kind: 'line', speakerLabel: null });
    expect(view?.text).toContain('A ledger lies open on the counter');
    controller.dispatch({ type: 'dialogue.advance' });
    expect(controller.store.getState().dialogue).toBeNull();
    controller.dispose();
  });

  it('dispatches the real Orris NPC interaction in Starter Town', async () => {
    const { controller } = createHarness();
    await controller.ready;
    await startNewGame(controller);
    await commitStarter(controller);
    await until(() => {
      const state = controller.store.getState();
      return (
        state.phase === 'handoff' &&
        state.handoffStage === 'ready' &&
        state.dialogue === null
      );
    });
    await enterWorld(controller);
    expect(controller.store.getState().world?.mapId).toBe('starter-town');

    await faceAndInteract(controller, 'orris');
    const view = selectDialogueView(controller.store.getState());
    expect(view).toMatchObject({ kind: 'line', speakerLabel: 'Orris' });
    expect(view?.text).toContain('The orchard rows are quiet today.');
    controller.dispatch({ type: 'dialogue.advance' });
    expect(controller.store.getState().dialogue).toBeNull();
    controller.dispose();
  });
});
