import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createAppController,
  loadBattleContent,
  loadDialogueCatalog,
  loadGameplayContent,
  loadGymCatalog,
  loadQuestCatalog,
  loadRivalCatalog,
  loadServiceCatalog,
  loadTrainerCatalog,
  loadWorldCatalog,
  type AppController,
  type DialogueCatalog,
  type GymCatalog,
  type QuestCatalog,
  type RivalCatalog,
  type ServiceCatalog,
  type TrainerCatalog,
  type WorldCatalog,
} from '@pokeworld/application';
import {
  MAP_DIRECTION_OFFSETS,
  QUEST_FAMILY_IDS,
  castEntrySchema,
  dialogueScriptSchema,
  interactionSchema,
  isTileBlocked,
  journalDiscoverySchema,
  objectTileBounds,
  objectVisibleWithFlags,
  questSchema,
  replaceSaveBody,
  validateSaveSnapshot,
  type BattleContent,
  type GameContent,
  type LocationState,
  type MapDirection,
  type RuntimeMapRecord,
  type SaveSnapshot,
} from '@pokeworld/core';
import { cleanupTempDirs } from './support/content-fixtures';
import {
  createMemorySaveService,
  type MemorySaveServiceHandle,
} from './support/memory-save-service';
import { buildSaveFixture } from './support/save-fixture';
import { zeroRandom } from './support/save-facts';
import {
  loadProductionSaveContent,
  type ProductionSaveContent,
} from './support/save-content';

const FIXED_NOW = '2026-01-02T03:04:05.000Z';
const HOLLOWHEART: LocationState = {
  zoneId: 'glimmerwood',
  subAreaId: 'hollowheart',
  anchorId: 'hollowheart-start',
};

let content: ProductionSaveContent;
let world: WorldCatalog;
let dialogue: DialogueCatalog;
let services: ServiceCatalog;
let quests: QuestCatalog;
let gyms: GymCatalog;
let rivals: RivalCatalog;
let trainers: TrainerCatalog;
let game: GameContent;
let battleContent: BattleContent;

beforeAll(async () => {
  content = await loadProductionSaveContent();
  const session = content.session;
  [
    world,
    dialogue,
    services,
    quests,
    gyms,
    rivals,
    trainers,
    game,
    battleContent,
  ] = await Promise.all([
    loadWorldCatalog(session),
    loadDialogueCatalog(session),
    loadServiceCatalog(session),
    loadQuestCatalog(session),
    loadGymCatalog(session),
    loadRivalCatalog(session),
    loadTrainerCatalog(session),
    loadGameplayContent(session),
    loadBattleContent(session),
  ]);
}, 180000);

afterAll(cleanupTempDirs);

async function until(predicate: () => boolean): Promise<void> {
  for (let attempt = 0; attempt < 1000; attempt += 1) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  throw new Error('The expected Glimmerwood story state was not reached.');
}

function createController(memory: MemorySaveServiceHandle): AppController {
  let counter = 0;
  return createAppController({
    save: memory.service,
    catalog: content.catalog,
    facts: content.facts,
    clock: { now: () => new Date(FIXED_NOW) },
    random: zeroRandom(),
    ids: { next: (prefix) => `${prefix}-${++counter}` },
    world,
    dialogue,
    services,
    quests,
    gyms,
    rivals,
    trainers,
    game,
    battleContent: async () => battleContent,
  });
}

function storySnapshot(location: LocationState): SaveSnapshot {
  const base = buildSaveFixture(content);
  const handedOff = replaceSaveBody(base, {
    flags: [...base.flags, 'world.handoff-complete'],
  });
  return replaceSaveBody(handedOff, {
    location,
    lastHealingPoint: location,
  });
}

function seededMemory(snapshot: SaveSnapshot): MemorySaveServiceHandle {
  const memory = createMemorySaveService({
    validate: (candidate) => validateSaveSnapshot(candidate, content.facts),
  });
  memory.stored.set('slot-1', [{ id: 'seed', snapshot }]);
  return memory;
}

function newestStored(memory: MemorySaveServiceHandle): SaveSnapshot {
  const stored = memory.stored.get('slot-1')?.[0]?.snapshot;
  if (stored === undefined) throw new Error('No stored snapshot.');
  return stored;
}

async function startAt(
  controller: AppController,
  mapId: string,
): Promise<void> {
  await controller.ready;
  controller.dispatch({ type: 'title.openSaveList' });
  controller.dispatch({ type: 'slot.continue', slotId: 'slot-1' });
  await until(() => {
    const state = controller.store.getState();
    return (
      state.phase === 'overworld' &&
      state.world?.mapId === mapId &&
      !state.busy
    );
  });
}

async function advanceDialogue(controller: AppController): Promise<void> {
  for (let guard = 0; guard < 20; guard += 1) {
    if (controller.store.getState().dialogue === null) return;
    controller.dispatch({ type: 'dialogue.advance' });
  }
  throw new Error('The dialogue did not finish.');
}

function tileBounds(
  map: RuntimeMapRecord,
  object: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  },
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
  start: { tileX: number; tileY: number; facing: MapDirection },
  bounds: { minX: number; minY: number; maxX: number; maxY: number },
  spawnTiles: ReadonlySet<string>,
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
  const targetTiles = new Set<string>();
  for (let x = bounds.minX; x <= bounds.maxX; x += 1) {
    for (let y = bounds.minY; y <= bounds.maxY; y += 1) {
      targetTiles.add(key(x, y));
    }
  }
  const walkable = (x: number, y: number): boolean =>
    !isTileBlocked(map, x, y) &&
    !spawnTiles.has(key(x, y)) &&
    !transitionTiles.has(key(x, y)) &&
    !targetTiles.has(key(x, y));
  const bfs = (goalX: number, goalY: number): MapDirection[] | null => {
    const queue: Array<{ x: number; y: number; path: MapDirection[] }> = [
      { x: start.tileX, y: start.tileY, path: [] },
    ];
    const seen = new Set<string>([key(start.tileX, start.tileY)]);
    while (queue.length > 0) {
      const node = queue.shift()!;
      if (node.x === goalX && node.y === goalY) return node.path;
      for (const direction of ['up', 'down', 'left', 'right'] as const) {
        const offset = MAP_DIRECTION_OFFSETS[direction];
        const x = node.x + offset.dx;
        const y = node.y + offset.dy;
        const id = key(x, y);
        if (seen.has(id) || !walkable(x, y)) continue;
        seen.add(id);
        queue.push({ x, y, path: [...node.path, direction] });
      }
    }
    return null;
  };
  // The final step into the tile in front of the target sets the facing, so a
  // non-blocking prop is never stepped on. Start from the tile two steps away
  // on the chosen side.
  for (let x = bounds.minX; x <= bounds.maxX; x += 1) {
    for (let y = bounds.minY; y <= bounds.maxY; y += 1) {
      for (const direction of ['up', 'down', 'left', 'right'] as const) {
        const offset = MAP_DIRECTION_OFFSETS[direction];
        const tileX = x + offset.dx;
        const tileY = y + offset.dy;
        if (!isAdjacent(bounds, tileX, tileY)) continue;
        if (!walkable(tileX, tileY)) continue;
        const toward = directionToward(bounds, tileX, tileY);
        const towardOffset = MAP_DIRECTION_OFFSETS[toward];
        const fromX = tileX - towardOffset.dx;
        const fromY = tileY - towardOffset.dy;
        if (!walkable(fromX, fromY)) continue;
        const prefix = bfs(fromX, fromY);
        if (prefix !== null) return [...prefix, toward];
      }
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
  const spawnTiles = new Set(
    state.world.spawns.spawns.map((spawn) => `${spawn.tileX},${spawn.tileY}`),
  );
  for (const spawn of state.world.spawns.uniqueSpawns ?? []) {
    spawnTiles.add(`${spawn.tileX},${spawn.tileY}`);
  }
  const path = pathToAdjacent(
    map,
    state.world.player,
    bounds,
    spawnTiles,
  );
  for (const direction of path) {
    controller.dispatch({ type: 'world.step', direction });
    await until(() => !controller.store.getState().busy);
  }
  controller.dispatch({ type: 'world.interact' });
  await until(() => controller.store.getState().dialogue !== null);
}

function itemCount(snapshot: SaveSnapshot, itemId: string): number {
  return (
    snapshot.bag.items.find((stack) => stack.itemId === itemId)?.quantity ?? 0
  );
}

describe('The Moss-Clock (G1 Request)', () => {
  it('is discovered from Bracken and completed from the channel and clock without another quest', async () => {
    const memory = seededMemory(storySnapshot(HOLLOWHEART));
    const controller = createController(memory);
    await startAt(controller, 'hollowheart');

    await faceAndInteract(controller, 'bracken');
    let state = controller.store.getState();
    expect(state.dialogue?.scriptId).toBe('bracken-talk-script');
    expect(state.dialogue?.variantId).toBe('request');
    await advanceDialogue(controller);
    await until(
      () =>
        controller.store.getState().save?.quests['side.moss-clock']
          ?.status === 'active',
    );
    state = controller.store.getState();
    expect(state.save?.quests).toEqual({
      'side.moss-clock': { status: 'active', beatId: 'clear-channel' },
      'side.high-walk': { status: 'active', beatId: 'free-hatch' },
    });
    expect(state.save?.quests['side.lantern-in-the-flower-glade']).toBeUndefined();
    const moneyBefore = state.save!.player.money;

    await faceAndInteract(controller, 'hollowheart-moss-channel-intake');
    expect(controller.store.getState().dialogue?.scriptId).toBe(
      'hollowheart-moss-channel-intake-script',
    );
    await advanceDialogue(controller);
    await until(
      () =>
        controller.store.getState().save?.quests['side.moss-clock']?.beatId ===
        'reset-clock',
    );
    state = controller.store.getState();
    expect(state.save?.quests['side.moss-clock']).toEqual({
      status: 'active',
      beatId: 'reset-clock',
    });
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'world.moss-clock.channel-cleared',
        'side.moss-clock.channel-cleared',
      ]),
    );

    await faceAndInteract(controller, 'hollowheart-moss-clock');
    expect(controller.store.getState().dialogue?.scriptId).toBe(
      'hollowheart-moss-clock-reset-script',
    );
    await advanceDialogue(controller);
    await until(
      () =>
        controller.store.getState().save?.quests['side.moss-clock']
          ?.status === 'complete',
    );
    state = controller.store.getState();
    expect(state.save?.quests['side.moss-clock']).toEqual({
      status: 'complete',
      beatId: 'reset-clock',
    });
    expect(state.save?.quests['side.lantern-in-the-flower-glade']).toBeUndefined();
    expect(state.save?.quests['side.high-walk']).toEqual({
      status: 'active',
      beatId: 'free-hatch',
    });
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'world.moss-clock.channel-cleared',
        'world.moss-clock.clock-reset',
        'world.moss-clock.misting',
        'side.moss-clock.channel-cleared',
        'side.moss-clock.clock-reset',
      ]),
    );
    expect(state.save!.player.money).toBe(moneyBefore + 1000);
    expect(itemCount(state.save!, 'big-root')).toBe(1);
    expect(validateSaveSnapshot(state.save!, content.facts)).toEqual([]);

    await until(
      () =>
        newestStored(memory).quests['side.moss-clock']?.status === 'complete',
    );
    expect(newestStored(memory).player.money).toBe(moneyBefore + 1000);
    expect(itemCount(newestStored(memory), 'big-root')).toBe(1);
    controller.dispose();

    const reloaded = createController(memory);
    await startAt(reloaded, 'hollowheart');
    state = reloaded.store.getState();
    expect(state.save?.quests['side.moss-clock']).toEqual({
      status: 'complete',
      beatId: 'reset-clock',
    });
    expect(itemCount(state.save!, 'big-root')).toBe(1);
    reloaded.dispose();

    const hollowheart = await world.loadMap('hollowheart');
    const dryChannel = hollowheart.objects.find(
      (object) => object.id === 'hollowheart-moss-channel-dry',
    );
    const misting = hollowheart.objects.find(
      (object) => object.id === 'hollowheart-garden-misting',
    );
    expect(dryChannel).toBeDefined();
    expect(misting).toBeDefined();
    expect(objectVisibleWithFlags(dryChannel!, new Set())).toBe(true);
    expect(
      objectVisibleWithFlags(
        dryChannel!,
        new Set(['world.moss-clock.channel-cleared']),
      ),
    ).toBe(false);
    expect(objectVisibleWithFlags(misting!, new Set())).toBe(false);
    expect(
      objectVisibleWithFlags(
        misting!,
        new Set(['world.moss-clock.misting']),
      ),
    ).toBe(true);
  });
});

describe('The Lantern in the Flower Glade (G2 Mystery)', () => {
  it('is discovered from the Hollowheart note and completes for lore and the encounter assist, not an item', async () => {
    const memory = seededMemory(storySnapshot(HOLLOWHEART));
    const controller = createController(memory);
    await startAt(controller, 'hollowheart');

    await faceAndInteract(controller, 'hollowheart-lamplighter-note');
    let state = controller.store.getState();
    expect(state.dialogue?.scriptId).toBe('hollowheart-lamplighter-note-script');
    await advanceDialogue(controller);
    await until(
      () =>
        controller.store.getState().save?.quests[
          'side.lantern-in-the-flower-glade'
        ]?.status === 'active',
    );
    state = controller.store.getState();
    expect(state.save?.quests).toEqual({
      'side.lantern-in-the-flower-glade': {
        status: 'active',
        beatId: 'follow-note',
      },
    });
    expect(state.save?.flags).toContain('world.lantern.note-read');
    const moneyBefore = state.save!.player.money;

    await faceAndInteract(controller, 'flower-glade-lantern');
    expect(controller.store.getState().dialogue?.scriptId).toBe(
      'flower-glade-lantern-examine-script',
    );
    await advanceDialogue(controller);
    await until(
      () =>
        controller.store.getState().save?.quests[
          'side.lantern-in-the-flower-glade'
        ]?.beatId === 'find-missing',
    );
    state = controller.store.getState();
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'world.lantern.lantern-examined',
        'side.lantern-in-the-flower-glade.lantern-found',
      ]),
    );

    await faceAndInteract(controller, 'flower-glade-hollow-stump');
    expect(controller.store.getState().dialogue?.scriptId).toBe(
      'flower-glade-wind-chime-script',
    );
    await advanceDialogue(controller);
    state = controller.store.getState();
    expect(state.save?.flags).toContain('world.lantern.wind-chime-recovered');
    expect(
      state.save?.quests['side.lantern-in-the-flower-glade']?.beatId,
    ).toBe('find-missing');
    const bagBeforeCompletion = JSON.stringify(state.save!.bag);

    await faceAndInteract(controller, 'flower-glade-lantern');
    expect(controller.store.getState().dialogue?.scriptId).toBe(
      'flower-glade-lantern-refit-script',
    );
    await advanceDialogue(controller);
    await until(
      () =>
        controller.store.getState().save?.quests[
          'side.lantern-in-the-flower-glade'
        ]?.status === 'complete',
    );
    state = controller.store.getState();
    expect(
      state.save?.quests['side.lantern-in-the-flower-glade'],
    ).toEqual({
      status: 'complete',
      beatId: 'find-missing',
    });
    expect(state.save?.quests['side.moss-clock']).toBeUndefined();
    expect(state.save?.quests['side.high-walk']).toBeUndefined();
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'world.lantern.note-read',
        'world.lantern.lantern-examined',
        'world.lantern.wind-chime-recovered',
        'world.lantern.wind-chime-refitted',
        'side.lantern-in-the-flower-glade.lantern-found',
        'side.lantern-in-the-flower-glade.lantern-lit',
        'side.lantern-in-the-flower-glade.encounter-assist',
        'discovery.lamplighter-lantern',
      ]),
    );
    expect(state.save!.player.money).toBe(moneyBefore);
    expect(JSON.stringify(state.save!.bag)).toBe(bagBeforeCompletion);
    expect(validateSaveSnapshot(state.save!, content.facts)).toEqual([]);

    await until(
      () =>
        newestStored(memory).quests['side.lantern-in-the-flower-glade']
          ?.status === 'complete',
    );
    expect(newestStored(memory).flags).toContain(
      'discovery.lamplighter-lantern',
    );
    controller.dispose();

    const hollowheart = await world.loadMap('hollowheart');
    const lantern = hollowheart.objects.find(
      (object) => object.id === 'flower-glade-lantern',
    );
    const lit = hollowheart.objects.find(
      (object) => object.id === 'flower-glade-lantern-lit',
    );
    expect(lantern).toBeDefined();
    expect(lit).toBeDefined();
    expect(objectVisibleWithFlags(lantern!, new Set())).toBe(true);
    expect(objectVisibleWithFlags(lit!, new Set())).toBe(false);
    const litFlags = new Set([
      'side.lantern-in-the-flower-glade.lantern-lit',
    ]);
    expect(objectVisibleWithFlags(lantern!, litFlags)).toBe(false);
    expect(objectVisibleWithFlags(lit!, litFlags)).toBe(true);
  });
});

describe('The High Walk (G3 Site trial)', () => {
  it('is led by Bracken and advances to the trial beat without G1 or G2 progress', async () => {
    const memory = seededMemory(storySnapshot(HOLLOWHEART));
    const controller = createController(memory);
    await startAt(controller, 'hollowheart');

    await faceAndInteract(controller, 'bracken');
    expect(controller.store.getState().dialogue?.variantId).toBe('request');
    await advanceDialogue(controller);
    await until(
      () =>
        controller.store.getState().save?.quests['side.high-walk']
          ?.status === 'active',
    );
    let state = controller.store.getState();
    expect(state.save?.quests['side.moss-clock']).toEqual({
      status: 'active',
      beatId: 'clear-channel',
    });

    await faceAndInteract(controller, 'hollowheart-high-walk-hatch');
    expect(controller.store.getState().dialogue?.scriptId).toBe(
      'high-walk-hatch-script',
    );
    await advanceDialogue(controller);
    await until(
      () =>
        controller.store.getState().save?.quests['side.high-walk']?.beatId ===
        'settle-high-walk',
    );
    state = controller.store.getState();
    expect(state.save?.quests['side.high-walk']).toEqual({
      status: 'active',
      beatId: 'settle-high-walk',
    });
    expect(state.save?.quests['side.moss-clock']).toEqual({
      status: 'active',
      beatId: 'clear-channel',
    });
    expect(
      state.save?.quests['side.lantern-in-the-flower-glade'],
    ).toBeUndefined();
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'world.high-walk.hatch-freed',
        'side.high-walk.hatch-freed',
      ]),
    );
    expect(state.save?.flags).not.toContain('world.miniboss.lark.won');
    expect(state.save?.flags).not.toContain('side.high-walk.opened');
    controller.dispose();

    const hollowheart = await world.loadMap('hollowheart');
    const opened = hollowheart.objects.find(
      (object) => object.id === 'hollowheart-high-walk-opened',
    );
    expect(opened).toBeDefined();
    expect(objectVisibleWithFlags(opened!, new Set())).toBe(false);
    expect(
      objectVisibleWithFlags(
        opened!,
        new Set(['side.high-walk.opened']),
      ),
    ).toBe(true);
  });
});

describe('Glimmerwood story content and cast states', () => {
  it('authors the three side quests, independent leads, rewards, and the lore discovery', async () => {
    const session = content.session;
    const [g1, g2, g3] = await Promise.all(
      [
        'side.moss-clock',
        'side.lantern-in-the-flower-glade',
        'side.high-walk',
      ].map((id) =>
        session.getRecord(QUEST_FAMILY_IDS.quests, id, questSchema),
      ),
    );
    expect(g1).toMatchObject({
      id: 'side.moss-clock',
      kind: 'side',
      shape: 'request',
      zoneId: 'glimmerwood',
      title: 'The Moss-Clock',
      leads: [
        {
          id: 'bracken-moss-clock',
          kind: 'social',
          source: { interactionId: 'bracken-talk' },
        },
      ],
      rewards: [
        { grantMoney: 1000 },
        { grantItem: { itemId: 'big-root', quantity: 1 } },
      ],
    });
    expect(g2).toMatchObject({
      id: 'side.lantern-in-the-flower-glade',
      kind: 'side',
      shape: 'mystery',
      zoneId: 'glimmerwood',
      title: 'The Lantern in the Flower Glade',
      leads: [
        {
          id: 'hollowheart-note',
          kind: 'environmental',
          source: { interactionId: 'hollowheart-lamplighter-note' },
        },
      ],
      rewards: [
        { recordDiscovery: 'lamplighter-lantern' },
        { setFlag: 'side.lantern-in-the-flower-glade.encounter-assist' },
      ],
    });
    expect(g3).toMatchObject({
      id: 'side.high-walk',
      kind: 'side',
      shape: 'site-trial',
      zoneId: 'glimmerwood',
      title: 'The High Walk',
      miniBoss: {
        castId: 'lark',
        trainerClassId: 'duelist',
        roster: { tier: 'T1', variant: 'rematch' },
        level: 14,
        aiTier: 'boss',
      },
      rewards: [{ grantItem: { itemId: 'scope-lens', quantity: 1 } }],
    });
    for (const quest of [g1, g2, g3]) {
      if (quest === undefined) throw new Error('Missing Glimmerwood quest.');
      expect(quest.journal.lead.length).toBeGreaterThan(20);
      if (quest.kind !== 'side') throw new Error('Expected a side quest.');
      expect(quest.beats).toHaveLength(2);
    }

    const brackenTalk = await session.getRecord(
      QUEST_FAMILY_IDS.interactions,
      'bracken-talk',
      interactionSchema,
    );
    expect(brackenTalk.condition).toBeUndefined();
    expect(brackenTalk.effects).toEqual(
      expect.arrayContaining([
        { discoverQuest: 'side.moss-clock' },
        { discoverQuest: 'side.high-walk' },
      ]),
    );
    const note = await session.getRecord(
      QUEST_FAMILY_IDS.interactions,
      'hollowheart-lamplighter-note',
      interactionSchema,
    );
    expect(note.condition).toBeUndefined();
    expect(note.effects).toEqual(
      expect.arrayContaining([
        { discoverQuest: 'side.lantern-in-the-flower-glade' },
        { setFlag: 'world.lantern.note-read' },
      ]),
    );
    const discovery = await session.getRecord(
      QUEST_FAMILY_IDS.discoveries,
      'lamplighter-lantern',
      journalDiscoverySchema,
    );
    expect(discovery).toMatchObject({
      id: 'lamplighter-lantern',
      title: "The Lamplighter's Lantern",
      site: { zoneId: 'glimmerwood', subAreaId: 'hollowheart' },
    });
  });

  it('keeps the accepted Bracken and Nettle state keys keyed to the Glimmerwood quests', async () => {
    const session = content.session;
    const bracken = await session.getRecord(
      QUEST_FAMILY_IDS.cast,
      'bracken',
      castEntrySchema,
    );
    const nettle = await session.getRecord(
      QUEST_FAMILY_IDS.cast,
      'nettle',
      castEntrySchema,
    );
    expect(bracken).toMatchObject({ kind: 'supporting', supportingRole: 'zone-local' });
    expect(nettle).toMatchObject({ kind: 'supporting', supportingRole: 'site-resident' });
    const brackenScript = await session.getRecord(
      QUEST_FAMILY_IDS.dialogue,
      'bracken-talk-script',
      dialogueScriptSchema,
    );
    const nettleScript = await session.getRecord(
      QUEST_FAMILY_IDS.dialogue,
      'nettle-talk-script',
      dialogueScriptSchema,
    );
    expect(brackenScript.variants.map((variant) => variant.id).sort()).toEqual([
      'base',
      'mystery',
      'request',
      'world',
    ]);
    expect(nettleScript.variants.map((variant) => variant.id).sort()).toEqual([
      'base',
      'changed',
    ]);
    expect(brackenScript.variants.at(-1)?.id).toBe('base');
    expect(brackenScript.variants.at(-1)?.condition).toBeUndefined();
    expect(nettleScript.variants.at(-1)?.id).toBe('base');
    expect(nettleScript.variants.at(-1)?.condition).toBeUndefined();
    const brackenConditions = Object.fromEntries(
      brackenScript.variants
        .filter((variant) => variant.id !== 'base')
        .map((variant) => [variant.id, variant.condition]),
    );
    expect(brackenConditions).toEqual({
      request: {
        any: [
          { questStatus: 'side.moss-clock', status: 'active' },
          { questStatus: 'side.high-walk', status: 'active' },
        ],
      },
      mystery: {
        questStatus: 'side.lantern-in-the-flower-glade',
        status: 'active',
      },
      world: {
        any: [
          { questStatus: 'side.moss-clock', status: 'complete' },
          {
            questStatus: 'side.lantern-in-the-flower-glade',
            status: 'complete',
          },
          { questStatus: 'side.high-walk', status: 'complete' },
        ],
      },
    });
    expect(
      nettleScript.variants.find((variant) => variant.id === 'changed')
        ?.condition,
    ).toEqual({
      any: [
        { questStatus: 'side.high-walk', status: 'active' },
        { questStatus: 'side.high-walk', status: 'complete' },
      ],
    });
  });

  it('binds Lark as the one-off Duelist mini-boss and Tansy as the battle-cast gym leader', async () => {
    const session = content.session;
    const lark = await session.getRecord(
      QUEST_FAMILY_IDS.cast,
      'lark',
      castEntrySchema,
    );
    const tansy = await session.getRecord(
      QUEST_FAMILY_IDS.cast,
      'tansy',
      castEntrySchema,
    );
    expect(lark).toMatchObject({
      id: 'lark',
      name: 'Lark',
      kind: 'one-off',
      scriptId: 'lark-high-walk-script',
    });
    expect(tansy).toMatchObject({
      id: 'tansy',
      name: 'Tansy',
      kind: 'battle',
      scriptId: 'tansy-talk-script',
    });
    const larkBinding = await session.getRecord(
      QUEST_FAMILY_IDS.interactions,
      'lark-high-walk',
      interactionSchema,
    );
    expect(larkBinding).toMatchObject({
      target: { kind: 'npc', castId: 'lark' },
      event: 'interact',
      handlerId: 'world.mini-boss',
      scriptId: 'lark-high-walk-script',
    });
    expect(larkBinding.condition).toBeUndefined();
    const tansyBinding = await session.getRecord(
      QUEST_FAMILY_IDS.interactions,
      'tansy-talk',
      interactionSchema,
    );
    expect(tansyBinding).toMatchObject({
      target: { kind: 'npc', castId: 'tansy' },
      event: 'interact',
      handlerId: 'world.gym',
      scriptId: 'tansy-talk-script',
    });
  });
});

describe('Tansy gym content', () => {
  it('authors the Glimmerwood gym with accepted species, items, abilities, natures, and level-14-legal moves', async () => {
    const session = content.session;
    const gym = await session.getGym('gym-glimmerwood');
    expect(gym).toMatchObject({
      id: 'gym-glimmerwood',
      name: "Tansy's Gym",
      zoneId: 'glimmerwood',
      subAreaId: 'tansy-gym',
      objectId: 'tansy',
      leader: { trainerName: 'Tansy', castId: 'tansy' },
      badgeId: 'glimmerwood-badge',
      ai: {
        tier: 'boss',
        plan: {
          lookahead: true,
          openingMoveId: 'sleep-powder',
          preferredMoveIds: [
            'sleep-powder',
            'confusion',
            'gust',
            'absorb',
            'twineedle',
            'rage',
          ],
        },
      },
    });
    // Source conflict: research/17-gym-teams.csv lists Beautifly's Stun Spore
    // (level 15) and Morning Sun (level 17) and Beedrill's Focus Energy
    // (level 20) at top level 14. The accepted game validator requires every
    // gym move to be a level-up move at or below the member's level, so those
    // three entries are omitted rather than changing the level or relaxing the
    // rule; Butterfree keeps its four accepted moves. See
    // docs/m3-tansy-team-deviation.md.
    expect(gym.roster).toEqual([
      {
        speciesId: 'butterfree',
        formKey: 'butterfree',
        level: 14,
        abilityId: 'compound-eyes',
        natureId: 'timid',
        heldItemId: 'sitrus-berry',
        moves: ['confusion', 'gust', 'poison-powder', 'sleep-powder'],
      },
      {
        speciesId: 'beautifly',
        formKey: 'beautifly',
        level: 14,
        abilityId: 'swarm',
        natureId: 'modest',
        heldItemId: 'sitrus-berry',
        moves: ['absorb', 'gust'],
      },
      {
        speciesId: 'beedrill',
        formKey: 'beedrill',
        level: 14,
        abilityId: 'sniper',
        natureId: 'jolly',
        heldItemId: 'silver-powder',
        moves: ['rage', 'fury-attack', 'twineedle'],
      },
    ]);
    const highestLevel = Math.max(...gym.roster.map((member) => member.level));
    expect(highestLevel).toBe(14);
    // 50 x highest level (14) x 2 for a gym.
    expect(50 * highestLevel * 2).toBe(1400);

    const hollowheart = await session.getMap('hollowheart');
    expect(hollowheart.objects).toContainEqual(
      expect.objectContaining({
        kind: 'prop',
        id: 'tansy-gym-building',
      }),
    );
    expect(hollowheart.objects).toContainEqual(
      expect.objectContaining({
        kind: 'site',
        id: 'hollowheart-gym',
        siteKind: 'gym',
      }),
    );
    expect(hollowheart.objects).toContainEqual(
      expect.objectContaining({
        kind: 'transition',
        id: 'hollowheart-gym-door',
        trigger: 'enter',
        target: {
          zoneId: 'glimmerwood',
          subAreaId: 'tansy-gym',
          anchorId: 'gym-entry',
        },
      }),
    );
    expect(hollowheart.spawns.map((spawn) => spawn.anchorId)).toContain(
      'hollowheart-gym-door',
    );
    const gymMap = await session.getMap('tansy-gym');
    expect(gymMap.environment).toBe('interior');
    expect(gymMap.objects).toContainEqual(
      expect.objectContaining({
        kind: 'npc',
        id: 'tansy',
        interactionId: 'tansy-talk',
      }),
    );
    expect(gymMap.objects).toContainEqual(
      expect.objectContaining({
        kind: 'transition',
        id: 'gym-exit',
        target: {
          zoneId: 'glimmerwood',
          subAreaId: 'hollowheart',
          anchorId: 'hollowheart-gym-door',
        },
      }),
    );
  });
});
