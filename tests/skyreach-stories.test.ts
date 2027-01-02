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
  selectJournalView,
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
  type RuntimeMapObject,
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
import {
  faceAndInteractDismissingTriggers as faceAndInteractAt,
  startAtMap,
  waitUntil,
} from './support/world-navigation';

const FIXED_NOW = '2026-01-02T03:04:05.000Z';
const REQUEST = 'side.the-standing-stars';
const MYSTERY = 'side.the-answering-shell';
const DISCOVERY = 'skyreach-answering-shell';

const OBSERVATORY: LocationState = {
  zoneId: 'skyreach',
  subAreaId: 'cloudspire-observatory',
  anchorId: 'cloudspire-observatory-entry',
};
const CLOUDSPIRE: LocationState = {
  zoneId: 'skyreach',
  subAreaId: 'cloudspire',
  anchorId: 'cloudspire-from-cloudspire-observatory',
};
const METEOR_FIELD: LocationState = {
  zoneId: 'skyreach',
  subAreaId: 'meteor-field',
  anchorId: 'meteor-field-from-cloudspire-observatory',
};
const SKY_RUINS: LocationState = {
  zoneId: 'skyreach',
  subAreaId: 'sky-ruins',
  anchorId: 'sky-ruins-from-cloudspire-observatory',
};

const DRIFT_FLAGS = [
  'world.skyreach.drift-plate.star-court',
  'world.skyreach.drift-plate.cloudspire-shelf',
  'world.skyreach.drift-plate.meteor-fall',
] as const;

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

const until = (predicate: () => boolean): Promise<void> =>
  waitUntil(predicate, 'The expected Skyreach state was not reached.');

const faceAndInteract = (
  controller: AppController,
  objectId: string,
): Promise<void> => faceAndInteractAt(controller, objectId, until);
const startAt = (
  controller: AppController,
  mapId: string,
): Promise<void> => startAtMap(controller, mapId, until);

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

function relocated(
  snapshot: SaveSnapshot,
  location: LocationState,
): SaveSnapshot {
  return replaceSaveBody(snapshot, {
    location,
    lastHealingPoint: location,
  });
}

async function advanceDialogue(controller: AppController): Promise<void> {
  for (let guard = 0; guard < 20; guard += 1) {
    if (controller.store.getState().dialogue === null) return;
    controller.dispatch({ type: 'dialogue.advance' });
  }
  throw new Error('The dialogue did not finish.');
}

function itemCount(snapshot: SaveSnapshot, itemId: string): number {
  return (
    snapshot.bag.items.find((stack) => stack.itemId === itemId)?.quantity ?? 0
  );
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
  const encounterTiles = new Set(
    map.spawns
      .filter(
        (spawn) => spawn.role === 'wild' && spawn.referenceId !== undefined,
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
  await until(() => {
    const next = controller.store.getState();
    return next.dialogue !== null || next.error !== null;
  });
}

function reachableFrom(
  mapRecord: RuntimeMapRecord,
  anchorId: string,
): Set<string> {
  const entry = mapRecord.spawns.find((spawn) => spawn.anchorId === anchorId);
  if (entry === undefined) throw new Error(`Missing anchor ${anchorId}.`);
  const seen = new Set([`${entry.tileX},${entry.tileY}`]);
  const queue: Array<[number, number]> = [[entry.tileX, entry.tileY]];
  while (queue.length > 0) {
    const [x, y] = queue.shift()!;
    for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]] as const) {
      const nextX = x + dx;
      const nextY = y + dy;
      const key = `${nextX},${nextY}`;
      if (seen.has(key) || isTileBlocked(mapRecord, nextX, nextY)) continue;
      seen.add(key);
      queue.push([nextX, nextY]);
    }
  }
  return seen;
}

function reaches(
  mapRecord: RuntimeMapRecord,
  anchorId: string,
  objectId: string,
): boolean {
  const object = mapRecord.objects.find(
    (candidate) => candidate.id === objectId,
  );
  if (object === undefined) throw new Error(`Missing object ${objectId}.`);
  return reachableFrom(mapRecord, anchorId).has(
    `${Math.floor(object.x / 16)},${Math.floor(object.y / 16)}`,
  );
}

describe('The Standing Stars (Request) content', () => {
  it('authors the Request lead and beats on its own world facts', async () => {
    const quest = await content.session.getRecord(
      QUEST_FAMILY_IDS.quests,
      REQUEST,
      questSchema,
    );
    expect(quest).toMatchObject({
      id: REQUEST,
      kind: 'side',
      shape: 'request',
      zoneId: 'skyreach',
      title: 'The Standing Stars',
      leads: [
        {
          id: 'nim-observatory-tallies',
          kind: 'social',
          source: { interactionId: 'nim-talk' },
        },
      ],
      rewards: [
        { grantMoney: 2000 },
        { grantItem: { itemId: 'twisted-spoon', quantity: 1 } },
      ],
    });
    if (quest.kind !== 'side') throw new Error('Expected a side quest.');
    expect(quest.beats.map((beat) => beat.id)).toEqual([
      'read-the-drift',
      'set-the-tally',
    ]);
    expect(quest.journal.lead.length).toBeGreaterThan(20);
    expect(quest.beats[0]!.objectives[0]!.progress).toEqual({
      flags: [...DRIFT_FLAGS],
      target: 3,
    });
    expect(quest.beats[0]!.objectives[0]!.doneWhen).toEqual({
      countAtLeast: { flags: [...DRIFT_FLAGS], n: 3 },
    });
    expect(JSON.stringify(quest.beats)).not.toContain('questStatus');
    expect(JSON.stringify(quest.beats)).not.toContain('badge');
    expect(JSON.stringify(quest.beats)).not.toContain('completionMark');
    expect(JSON.stringify(quest.beats)).not.toContain('uniqueSlot');

    const nimTalk = await content.session.getRecord(
      QUEST_FAMILY_IDS.interactions,
      'nim-talk',
      interactionSchema,
    );
    expect(nimTalk.condition).toBeUndefined();
    expect(nimTalk.effects).toEqual(
      expect.arrayContaining([{ discoverQuest: REQUEST }]),
    );

    for (const [objectId, flag] of [
      ['cloudspire-observatory-drift-plate', DRIFT_FLAGS[0]],
      ['cloudspire-drift-plate', DRIFT_FLAGS[1]],
      ['meteor-field-drift-plate', DRIFT_FLAGS[2]],
    ] as const) {
      const plate = await content.session.getRecord(
        QUEST_FAMILY_IDS.interactions,
        objectId,
        interactionSchema,
      );
      expect(plate, objectId).toMatchObject({
        target: {
          kind: 'object',
          objectId,
        },
        event: 'interact',
        scriptId: 'skyreach-drift-plate-script',
        effects: [{ setFlag: flag }],
      });
      expect(plate.condition, objectId).toEqual({
        all: [
          {
            questStatus: REQUEST,
            status: 'active',
            beatId: 'read-the-drift',
          },
          { not: { flag } },
        ],
      });
    }

    const tally = await content.session.getRecord(
      QUEST_FAMILY_IDS.interactions,
      'cloudspire-observatory-great-tally',
      interactionSchema,
    );
    expect(tally).toMatchObject({
      target: {
        kind: 'object',
        objectId: 'cloudspire-observatory-great-tally',
      },
      event: 'interact',
      scriptId: 'cloudspire-observatory-great-tally-script',
      effects: [{ setFlag: 'world.skyreach.tally-reset' }],
    });
    expect(tally.condition).toEqual({
      all: [
        {
          questStatus: REQUEST,
          status: 'active',
          beatId: 'set-the-tally',
        },
        { flag: 'side.the-standing-stars.drift-read' },
        { not: { flag: 'world.skyreach.tally-reset' } },
      ],
    });
  });
});

describe('The Answering Shell (Mystery) content', () => {
  it('authors the Mystery lead, beats, and lore discovery on its own world facts', async () => {
    const quest = await content.session.getRecord(
      QUEST_FAMILY_IDS.quests,
      MYSTERY,
      questSchema,
    );
    expect(quest).toMatchObject({
      id: MYSTERY,
      kind: 'side',
      shape: 'mystery',
      zoneId: 'skyreach',
      title: 'The Answering Shell',
      leads: [
        {
          id: 'wind-shell-rack',
          kind: 'environmental',
          source: { interactionId: 'cloudspire-observatory-wind-shell-rack' },
        },
      ],
      rewards: [
        { recordDiscovery: DISCOVERY },
        { grantItem: { itemId: 'shell-bell', quantity: 1 } },
      ],
    });
    if (quest.kind !== 'side') throw new Error('Expected a side quest.');
    expect(quest.beats.map((beat) => beat.id)).toEqual([
      'carry-the-shell',
      'hang-the-shell',
    ]);
    expect(quest.journal.lead.length).toBeGreaterThan(20);
    expect(quest.journal.lead).toContain('wind-shell');
    expect(JSON.stringify(quest.beats)).not.toContain('questStatus');
    expect(JSON.stringify(quest.beats)).not.toContain('badge');
    expect(JSON.stringify(quest.beats)).not.toContain('completionMark');
    expect(JSON.stringify(quest.beats)).not.toContain('uniqueSlot');

    const lead = await content.session.getRecord(
      QUEST_FAMILY_IDS.interactions,
      'cloudspire-observatory-wind-shell-rack',
      interactionSchema,
    );
    expect(lead.condition).toBeUndefined();
    expect(lead.effects).toEqual(
      expect.arrayContaining([
        { discoverQuest: MYSTERY },
        { setFlag: 'world.skyreach.wind-shell-taken' },
      ]),
    );

    const echoPost = await content.session.getRecord(
      QUEST_FAMILY_IDS.interactions,
      'cloudspire-observatory-echo-post',
      interactionSchema,
    );
    expect(echoPost).toMatchObject({
      target: {
        kind: 'object',
        objectId: 'cloudspire-observatory-echo-post',
      },
      event: 'interact',
      scriptId: 'cloudspire-observatory-echo-post-script',
      effects: [{ setFlag: 'world.skyreach.echo-shell-hung' }],
    });
    expect(echoPost.condition).toEqual({
      all: [
        { questStatus: MYSTERY, status: 'active', beatId: 'hang-the-shell' },
        { flag: 'world.skyreach.wind-shell-taken' },
        { flag: 'world.skyreach.sky-ruins-route-read' },
        { not: { flag: 'world.skyreach.echo-shell-hung' } },
      ],
    });

    const discovery = await content.session.getRecord(
      QUEST_FAMILY_IDS.discoveries,
      DISCOVERY,
      journalDiscoverySchema,
    );
    expect(discovery).toMatchObject({
      id: DISCOVERY,
      title: "Skyreach's Answering Shell",
      site: { zoneId: 'skyreach', subAreaId: 'cloudspire-observatory' },
    });
    expect(discovery.prose.length).toBeGreaterThan(80);

    const micaChanged = (
      await content.session.getRecord(
        QUEST_FAMILY_IDS.dialogue,
        'mica-talk-script',
        dialogueScriptSchema,
      )
    ).variants.find((variant) => variant.id === 'changed');
    expect(micaChanged?.condition).toEqual({
      any: [
        {
          all: [
            { questStatus: MYSTERY, status: 'active' },
            { flag: 'world.skyreach.sky-ruins-route-read' },
          ],
        },
        { questStatus: MYSTERY, status: 'complete' },
      ],
    });
    const micaBinding = await content.session.getRecord(
      QUEST_FAMILY_IDS.interactions,
      'mica-talk',
      interactionSchema,
    );
    expect(micaBinding).toMatchObject({
      target: { kind: 'npc', castId: 'mica' },
      event: 'interact',
      scriptId: 'mica-talk-script',
    });
  });
});

describe('Skyreach supporting cast states', () => {
  it('keys Nim to the two quests and keeps the accepted four-state cap', async () => {
    const nim = await content.session.getRecord(
      QUEST_FAMILY_IDS.cast,
      'nim',
      castEntrySchema,
    );
    expect(nim).toMatchObject({
      id: 'nim',
      name: 'Nim',
      kind: 'supporting',
      supportingRole: 'zone-local',
      scriptId: 'nim-talk-script',
    });
    const script = await content.session.getRecord(
      QUEST_FAMILY_IDS.dialogue,
      'nim-talk-script',
      dialogueScriptSchema,
    );
    expect(script.variants.map((variant) => variant.id).sort()).toEqual([
      'base',
      'mystery',
      'request',
      'world',
    ]);
    expect(script.variants.at(-1)?.id).toBe('base');
    expect(script.variants.at(-1)?.condition).toBeUndefined();
    const conditions = Object.fromEntries(
      script.variants
        .filter((variant) => variant.id !== 'base')
        .map((variant) => [variant.id, variant.condition]),
    );
    expect(conditions).toEqual({
      request: { questStatus: REQUEST, status: 'active' },
      mystery: { questStatus: MYSTERY, status: 'active' },
      world: {
        any: [
          { questStatus: REQUEST, status: 'complete' },
          { questStatus: MYSTERY, status: 'complete' },
        ],
      },
    });
  });
});

describe('The Standing Stars (Request)', () => {
  it('is led by Nim, read from the three drift plates across Skyreach, set at the great tally, journals, pays once, and survives save/load', async () => {
    const memory = seededMemory(storySnapshot(OBSERVATORY));
    const controller = createController(memory);
    await startAt(controller, 'cloudspire-observatory');
    let state = controller.store.getState();
    expect(selectJournalView(state, quests).entries).toEqual([]);
    const moneyBefore = state.save!.player.money;
    const spoonBefore = itemCount(state.save!, 'twisted-spoon');

    await faceAndInteract(controller, 'nim');
    state = controller.store.getState();
    expect(state.dialogue?.scriptId).toBe('nim-talk-script');
    expect(state.dialogue?.variantId).toBe('request');
    await advanceDialogue(controller);
    await until(
      () =>
        controller.store.getState().save?.quests[REQUEST]?.status === 'active',
    );
    state = controller.store.getState();
    expect(state.save?.quests).toEqual({
      [REQUEST]: { status: 'active', beatId: 'read-the-drift' },
      'legendary.cosmoem': { status: 'active', beatId: 'heavy-star' },
      'legendary.eternatus': {
        status: 'active',
        beatId: 'second-star-rain',
      },
      'legendary.kyurem': {
        status: 'active',
        beatId: 'crater-that-should-not-be',
      },
    });
    expect(state.save?.quests[MYSTERY]).toBeUndefined();
    expect(state.save?.flags).not.toContain('world.skyreach.tally-reset');
    expect(selectJournalView(state, quests).entries).toEqual([
      expect.objectContaining({
        kind: 'quest',
        id: REQUEST,
        category: 'side',
        title: 'The Standing Stars',
        status: 'active',
        beatId: 'read-the-drift',
        objectives: [
          expect.objectContaining({
            id: 'read-the-drift',
            done: false,
            current: 0,
            target: 3,
          }),
        ],
      }),
      expect.objectContaining({
        kind: 'quest',
        id: 'legendary.cosmoem',
        category: 'legendary-mythical',
        title: 'The Heavy Star',
        status: 'active',
        beatId: 'heavy-star',
        objectives: [
          expect.objectContaining({ id: 'hear-star-counter', done: true }),
          expect.objectContaining({ id: 'read-mirrors-and-cocoon', done: false }),
        ],
      }),
      expect.objectContaining({
        kind: 'quest',
        id: 'legendary.eternatus',
        category: 'legendary-mythical',
        title: 'The Second Star-Rain',
        status: 'active',
        beatId: 'second-star-rain',
        objectives: [
          expect.objectContaining({ id: 'hear-the-star-counter', done: true }),
          expect.objectContaining({ id: 'read-the-star-signs', done: false }),
        ],
      }),
      expect.objectContaining({
        kind: 'quest',
        id: 'legendary.kyurem',
        category: 'legendary-mythical',
        title: 'The Unfilled Seat',
        status: 'active',
        beatId: 'crater-that-should-not-be',
        objectives: [
          expect.objectContaining({ id: 'hear-star-reader', done: true }),
          expect.objectContaining({ id: 'read-inscriptions', done: false }),
        ],
      }),
    ]);

    await faceAndInteract(controller, 'cloudspire-observatory-drift-plate');
    expect(controller.store.getState().dialogue?.scriptId).toBe(
      'skyreach-drift-plate-script',
    );
    await advanceDialogue(controller);
    await until(
      () =>
        controller.store.getState().save?.flags.includes(DRIFT_FLAGS[0]) ===
        true,
    );
    state = controller.store.getState();
    expect(state.save?.quests[REQUEST]).toEqual({
      status: 'active',
      beatId: 'read-the-drift',
    });
    expect(state.save?.player.money).toBe(moneyBefore);
    expect(itemCount(state.save!, 'twisted-spoon')).toBe(spoonBefore);
    expect(
      await controller.commitAutosave('zone-transition'),
    ).toMatchObject({ ok: true });
    expect(newestStored(memory).flags).toContain(DRIFT_FLAGS[0]);
    controller.dispose();

    const cloudspireMemory = seededMemory(
      relocated(newestStored(memory), CLOUDSPIRE),
    );
    const cloudspireController = createController(cloudspireMemory);
    await startAt(cloudspireController, 'cloudspire');
    await faceAndInteract(cloudspireController, 'cloudspire-drift-plate');
    expect(cloudspireController.store.getState().dialogue?.scriptId).toBe(
      'skyreach-drift-plate-script',
    );
    await advanceDialogue(cloudspireController);
    await until(
      () =>
        cloudspireController.store
          .getState()
          .save?.flags.includes(DRIFT_FLAGS[1]) === true,
    );
    await cloudspireController.commitAutosave('zone-transition');
    expect(newestStored(cloudspireMemory).flags).toContain(DRIFT_FLAGS[1]);
    cloudspireController.dispose();

    const meteorMemory = seededMemory(
      relocated(newestStored(cloudspireMemory), METEOR_FIELD),
    );
    const meteorController = createController(meteorMemory);
    await startAt(meteorController, 'meteor-field');
    await faceAndInteract(meteorController, 'meteor-field-drift-plate');
    await advanceDialogue(meteorController);
    await until(
      () =>
        meteorController.store.getState().save?.quests[REQUEST]?.beatId ===
        'set-the-tally',
    );
    state = meteorController.store.getState();
    expect(state.save?.quests[REQUEST]).toEqual({
      status: 'active',
      beatId: 'set-the-tally',
    });
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        ...DRIFT_FLAGS,
        'side.the-standing-stars.drift-read',
      ]),
    );
    expect(state.save?.flags).not.toContain('world.skyreach.tally-reset');
    expect(selectJournalView(state, quests).entries[0]).toMatchObject({
      id: REQUEST,
      status: 'active',
      beatId: 'set-the-tally',
      objectives: [
        expect.objectContaining({ id: 'set-the-tally', done: false }),
      ],
    });
    await until(
      () =>
        newestStored(meteorMemory).quests[REQUEST]?.beatId === 'set-the-tally',
    );
    expect(newestStored(meteorMemory).flags).toContain(DRIFT_FLAGS[2]);
    meteorController.dispose();

    const tallyMemory = seededMemory(
      relocated(newestStored(meteorMemory), OBSERVATORY),
    );
    const tallyController = createController(tallyMemory);
    await startAt(tallyController, 'cloudspire-observatory');
    await faceAndInteract(tallyController, 'cloudspire-observatory-great-tally');
    expect(tallyController.store.getState().dialogue?.scriptId).toBe(
      'cloudspire-observatory-great-tally-script',
    );
    await advanceDialogue(tallyController);
    await until(
      () =>
        tallyController.store.getState().save?.quests[REQUEST]?.status ===
        'complete',
    );
    state = tallyController.store.getState();
    expect(state.save?.quests).toEqual({
      [REQUEST]: { status: 'complete', beatId: 'set-the-tally' },
      'legendary.cosmoem': { status: 'active', beatId: 'heavy-star' },
      'legendary.eternatus': {
        status: 'active',
        beatId: 'second-star-rain',
      },
      'legendary.kyurem': {
        status: 'active',
        beatId: 'crater-that-should-not-be',
      },
    });
    expect(state.save?.quests[MYSTERY]).toBeUndefined();
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'world.skyreach.tally-reset',
        'side.the-standing-stars.tally-reset',
      ]),
    );
    expect(state.save?.player.money).toBe(moneyBefore + 2000);
    expect(itemCount(state.save!, 'twisted-spoon')).toBe(spoonBefore + 1);
    expect(validateSaveSnapshot(state.save!, content.facts)).toEqual([]);
    expect(selectJournalView(state, quests).entries[0]).toMatchObject({
      id: REQUEST,
      status: 'complete',
      beatId: 'set-the-tally',
      objectives: [
        expect.objectContaining({ id: 'set-the-tally', done: true }),
      ],
    });
    await until(
      () => newestStored(tallyMemory).quests[REQUEST]?.status === 'complete',
    );
    expect(newestStored(tallyMemory).player.money).toBe(moneyBefore + 2000);
    expect(itemCount(newestStored(tallyMemory), 'twisted-spoon')).toBe(
      spoonBefore + 1,
    );
    tallyController.dispose();

    const observatory = await world.loadMap('cloudspire-observatory');
    const tally = observatory.objects.find(
      (object) => object.id === 'cloudspire-observatory-great-tally',
    );
    const tallySet = observatory.objects.find(
      (object) => object.id === 'cloudspire-observatory-great-tally-set',
    );
    expect(tally).toBeDefined();
    expect(tallySet).toBeDefined();
    expect(objectVisibleWithFlags(tally!, new Set())).toBe(true);
    expect(
      objectVisibleWithFlags(tally!, new Set(['world.skyreach.tally-reset'])),
    ).toBe(false);
    expect(objectVisibleWithFlags(tallySet!, new Set())).toBe(false);
    expect(
      objectVisibleWithFlags(
        tallySet!,
        new Set(['world.skyreach.tally-reset']),
      ),
    ).toBe(true);
  });
});

describe('The Answering Shell (Mystery)', () => {
  it('is discovered from the wind-shell rack without Nim, carried to the Sky Ruins waystone, hung on the echo-post, journals the lore, pays an item once, and survives save/load', async () => {
    const memory = seededMemory(storySnapshot(OBSERVATORY));
    const controller = createController(memory);
    await startAt(controller, 'cloudspire-observatory');
    let state = controller.store.getState();
    expect(selectJournalView(state, quests).entries).toEqual([]);
    const moneyBefore = state.save!.player.money;
    const bellBefore = itemCount(state.save!, 'shell-bell');

    await faceAndInteract(controller, 'cloudspire-observatory-wind-shell-rack');
    state = controller.store.getState();
    expect(state.dialogue?.scriptId).toBe(
      'cloudspire-observatory-wind-shell-rack-script',
    );
    await advanceDialogue(controller);
    await until(
      () =>
        controller.store.getState().save?.quests[MYSTERY]?.status === 'active',
    );
    state = controller.store.getState();
    expect(state.save?.quests).toEqual({
      [MYSTERY]: { status: 'active', beatId: 'carry-the-shell' },
    });
    expect(state.save?.quests[REQUEST]).toBeUndefined();
    expect(state.save?.flags).toEqual(
      expect.arrayContaining(['world.skyreach.wind-shell-taken']),
    );
    expect(selectJournalView(state, quests).entries).toEqual([
      expect.objectContaining({
        kind: 'quest',
        id: MYSTERY,
        category: 'side',
        title: 'The Answering Shell',
        status: 'active',
        beatId: 'carry-the-shell',
        objectives: [
          expect.objectContaining({ id: 'carry-the-shell', done: false }),
        ],
      }),
    ]);
    await until(
      () =>
        newestStored(memory).flags.includes('world.skyreach.wind-shell-taken') ===
        true,
    );
    controller.dispose();

    const ruinsMemory = seededMemory(
      relocated(newestStored(memory), SKY_RUINS),
    );
    const ruinsController = createController(ruinsMemory);
    await startAt(ruinsController, 'sky-ruins');
    await triggerEnter(ruinsController, 'sky-ruins-route-stone');
    expect(ruinsController.store.getState().dialogue?.scriptId).toBe(
      'sky-ruins-route-stone-script',
    );
    await advanceDialogue(ruinsController);
    await until(
      () =>
        ruinsController.store.getState().save?.quests[MYSTERY]?.beatId ===
        'hang-the-shell',
    );
    state = ruinsController.store.getState();
    expect(state.save?.quests[MYSTERY]).toEqual({
      status: 'active',
      beatId: 'hang-the-shell',
    });
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'world.skyreach.sky-ruins-route-read',
        'side.the-answering-shell.echo-heard',
      ]),
    );
    expect(state.save?.flags).not.toContain('world.skyreach.echo-shell-hung');
    expect(selectJournalView(state, quests).entries[0]).toMatchObject({
      id: MYSTERY,
      status: 'active',
      beatId: 'hang-the-shell',
      objectives: [
        expect.objectContaining({ id: 'hang-the-shell', done: false }),
      ],
    });
    await until(
      () => newestStored(ruinsMemory).quests[MYSTERY]?.beatId === 'hang-the-shell',
    );
    ruinsController.dispose();

    const echoMemory = seededMemory(
      relocated(newestStored(ruinsMemory), OBSERVATORY),
    );
    const echoController = createController(echoMemory);
    await startAt(echoController, 'cloudspire-observatory');
    await faceAndInteract(echoController, 'cloudspire-observatory-echo-post');
    expect(echoController.store.getState().dialogue?.scriptId).toBe(
      'cloudspire-observatory-echo-post-script',
    );
    await advanceDialogue(echoController);
    await until(
      () =>
        echoController.store.getState().save?.quests[MYSTERY]?.status ===
        'complete',
    );
    state = echoController.store.getState();
    expect(state.save?.quests).toEqual({
      [MYSTERY]: { status: 'complete', beatId: 'hang-the-shell' },
    });
    expect(state.save?.quests[REQUEST]).toBeUndefined();
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'world.skyreach.echo-shell-hung',
        'side.the-answering-shell.echo-hung',
        'discovery.skyreach-answering-shell',
      ]),
    );
    expect(state.save?.player.money).toBe(moneyBefore);
    expect(itemCount(state.save!, 'shell-bell')).toBe(bellBefore + 1);
    expect(validateSaveSnapshot(state.save!, content.facts)).toEqual([]);
    const journal = selectJournalView(state, quests);
    expect(journal.entries.find((entry) => entry.id === MYSTERY)).toMatchObject(
      {
        kind: 'quest',
        status: 'complete',
        objectives: [
          expect.objectContaining({ id: 'hang-the-shell', done: true }),
        ],
      },
    );
    expect(
      journal.entries.find((entry) => entry.id === DISCOVERY),
    ).toMatchObject({
      kind: 'discovery',
      category: 'discoveries',
      title: "Skyreach's Answering Shell",
    });
    await until(
      () => newestStored(echoMemory).quests[MYSTERY]?.status === 'complete',
    );
    expect(newestStored(echoMemory).flags).toContain(
      'discovery.skyreach-answering-shell',
    );
    expect(itemCount(newestStored(echoMemory), 'shell-bell')).toBe(
      bellBefore + 1,
    );

    // Mica is an optional secondary speaker, never a required hub or giver.
    await faceAndInteract(echoController, 'mica');
    expect(echoController.store.getState().dialogue?.scriptId).toBe(
      'mica-talk-script',
    );
    expect(echoController.store.getState().dialogue?.variantId).toBe('changed');
    await advanceDialogue(echoController);
    echoController.dispose();
  });

  it('advances past the carry beat fail-safely when the waystone was read before the shell was found', async () => {
    const base = storySnapshot(OBSERVATORY);
    const preRead = replaceSaveBody(base, {
      flags: [...base.flags, 'world.skyreach.sky-ruins-route-read'],
    });
    const memory = seededMemory(preRead);
    const controller = createController(memory);
    await startAt(controller, 'cloudspire-observatory');
    await faceAndInteract(controller, 'cloudspire-observatory-wind-shell-rack');
    await advanceDialogue(controller);
    await until(
      () =>
        controller.store.getState().save?.quests[MYSTERY]?.beatId ===
        'hang-the-shell',
    );
    const state = controller.store.getState();
    expect(state.save?.quests[MYSTERY]).toEqual({
      status: 'active',
      beatId: 'hang-the-shell',
    });
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'side.the-answering-shell.echo-heard',
        'world.skyreach.wind-shell-taken',
      ]),
    );
    expect(state.save?.quests[REQUEST]).toBeUndefined();
    controller.dispose();
  });
});

describe('Ciel gym content', () => {
  it('authors the Skyreach gym with the accepted Psychic team, badge, prize, and Boss plan', async () => {
    const gym = await content.session.getGym('gym-cloudspire');
    expect(gym).toMatchObject({
      id: 'gym-cloudspire',
      name: "Ciel's Gym",
      zoneId: 'skyreach',
      subAreaId: 'ciel-gym',
      objectId: 'ciel',
      leader: { trainerName: 'Ciel', castId: 'ciel' },
      badgeId: 'skyreach-badge',
      ai: {
        tier: 'boss',
        plan: {
          lookahead: true,
          openingMoveId: 'calm-mind',
          preferredMoveIds: [
            'calm-mind',
            'psychic',
            'recover',
            'gyro-ball',
            'heavy-slam',
            'air-slash',
            'moonblast',
          ],
        },
      },
    });
    // Source conflict: research/17-gym-teams.csv lists machine moves
    // (Alakazam's Shadow Ball and Energy Ball, Reuniclus's Focus Blast and
    // Shadow Ball, Bronzong's Psychic and Stealth Rock, Sigilyph's Shadow Ball
    // and Calm Mind, Gardevoir's Thunderbolt) at top level 58. The production
    // gym validator requires every gym move to be a level-up move at or below
    // the member's level, so those entries are omitted rather than changing the
    // level or relaxing the rule; all five accepted species, forms, abilities,
    // natures, held items, and top level 58 are kept. See
    // docs/m3-ciel-team-deviation.md.
    expect(gym.roster).toEqual([
      {
        speciesId: 'alakazam',
        formKey: 'alakazam',
        level: 58,
        abilityId: 'magic-guard',
        natureId: 'timid',
        heldItemId: 'life-orb',
        moves: ['psychic', 'calm-mind'],
      },
      {
        speciesId: 'reuniclus',
        formKey: 'reuniclus',
        level: 58,
        abilityId: 'magic-guard',
        natureId: 'modest',
        heldItemId: 'leftovers',
        moves: ['psychic', 'recover'],
      },
      {
        speciesId: 'bronzong',
        formKey: 'bronzong',
        level: 58,
        abilityId: 'levitate',
        natureId: 'relaxed',
        heldItemId: 'leftovers',
        moves: ['gyro-ball', 'heavy-slam'],
      },
      {
        speciesId: 'sigilyph',
        formKey: 'sigilyph',
        level: 58,
        abilityId: 'magic-guard',
        natureId: 'timid',
        heldItemId: 'twisted-spoon',
        moves: ['air-slash', 'psychic'],
      },
      {
        speciesId: 'gardevoir',
        formKey: 'gardevoir',
        level: 58,
        abilityId: 'trace',
        natureId: 'timid',
        heldItemId: 'twisted-spoon',
        moves: ['psychic', 'moonblast', 'calm-mind'],
      },
    ]);
    const highestLevel = Math.max(...gym.roster.map((member) => member.level));
    expect(highestLevel).toBe(58);
    // 50 x highest level (58) x 2 for a gym.
    expect(50 * highestLevel * 2).toBe(5800);

    const town = await content.session.getMap('cloudspire-observatory');
    expect(town.objects).toContainEqual(
      expect.objectContaining({
        kind: 'prop',
        id: 'ciel-gym-building',
      }),
    );
    expect(town.objects).toContainEqual(
      expect.objectContaining({
        kind: 'site',
        id: 'cloudspire-observatory-gym',
        siteKind: 'gym',
      }),
    );
    expect(town.objects).toContainEqual(
      expect.objectContaining({
        kind: 'transition',
        id: 'cloudspire-observatory-gym-door',
        trigger: 'enter',
        target: {
          zoneId: 'skyreach',
          subAreaId: 'ciel-gym',
          anchorId: 'gym-entry',
        },
      }),
    );
    expect(town.spawns.map((spawn) => spawn.anchorId)).toContain(
      'cloudspire-observatory-gym-door',
    );
    const gymMap = await content.session.getMap('ciel-gym');
    expect(gymMap.environment).toBe('interior');
    expect(gymMap.objects).toContainEqual(
      expect.objectContaining({
        kind: 'npc',
        id: 'ciel',
        interactionId: 'ciel-talk',
      }),
    );
    expect(gymMap.objects).toContainEqual(
      expect.objectContaining({
        kind: 'transition',
        id: 'gym-exit',
        target: {
          zoneId: 'skyreach',
          subAreaId: 'cloudspire-observatory',
          anchorId: 'cloudspire-observatory-gym-door',
        },
      }),
    );
  });

  it('binds Ciel as the battle-cast gym leader with the accepted pre/post lines and no badge-count gate', async () => {
    const ciel = await content.session.getRecord(
      QUEST_FAMILY_IDS.cast,
      'ciel',
      castEntrySchema,
    );
    expect(ciel).toMatchObject({
      id: 'ciel',
      name: 'Ciel',
      kind: 'battle',
      scriptId: 'ciel-talk-script',
    });
    const binding = await content.session.getRecord(
      QUEST_FAMILY_IDS.interactions,
      'ciel-talk',
      interactionSchema,
    );
    expect(binding).toMatchObject({
      target: { kind: 'npc', castId: 'ciel' },
      event: 'interact',
      handlerId: 'world.gym',
      scriptId: 'ciel-talk-script',
    });
    const script = await content.session.getRecord(
      QUEST_FAMILY_IDS.dialogue,
      'ciel-talk-script',
      dialogueScriptSchema,
    );
    expect(script.variants.at(-1)?.id).toBeUndefined();
    expect(script.variants.at(-1)?.condition).toBeUndefined();
    expect(script.variants.at(-1)?.statements).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: 'line',
          speakerId: 'ciel',
          text: "I charted this battle hours ago. Let's see if the stars agree.",
        }),
      ]),
    );
    const after = script.variants.find(
      (variant) => variant.id === 'after-badge',
    );
    expect(after?.condition).toEqual({ badge: 'skyreach-badge' });
    expect(after?.statements).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: 'line',
          speakerId: 'ciel',
          text: "The constellation holds. Cloudspire's badge is yours.",
        }),
      ]),
    );
    expect(JSON.stringify(script.variants)).not.toContain('badgeAtLeast');
  });
});

describe('Skyreach story placement', () => {
  it('places every story object on a walkable tile reachable from its map entry', async () => {
    const cases: Array<[string, string, readonly string[]]> = [
      [
        'cloudspire-observatory',
        'cloudspire-observatory-entry',
        [
          'cloudspire-observatory-drift-plate',
          'cloudspire-observatory-great-tally',
          'cloudspire-observatory-wind-shell-rack',
          'cloudspire-observatory-echo-post',
          'cloudspire-observatory-gym',
          'cloudspire-observatory-gym-door',
        ],
      ],
      [
        'cloudspire',
        'cloudspire-from-cloudspire-observatory',
        ['cloudspire-drift-plate'],
      ],
      [
        'meteor-field',
        'meteor-field-from-cloudspire-observatory',
        ['meteor-field-drift-plate'],
      ],
      [
        'sky-ruins',
        'sky-ruins-from-cloudspire-observatory',
        ['sky-ruins-route-stone'],
      ],
    ];
    for (const [mapId, anchorId, objectIds] of cases) {
      const record = await world.loadMap(mapId);
      for (const objectId of objectIds) {
        expect(
          reaches(record, anchorId, objectId),
          `${mapId}.${objectId}`,
        ).toBe(true);
      }
    }
  });

  it('shows the wind-shell rack only while the shell is present and the echo-post shell only once it is hung', async () => {
    const observatory = await world.loadMap('cloudspire-observatory');
    const rack = observatory.objects.find(
      (object) => object.id === 'cloudspire-observatory-wind-shell-rack',
    )!;
    const rackEmpty = observatory.objects.find(
      (object) => object.id === 'cloudspire-observatory-wind-shell-rack-empty',
    )!;
    const echoPost = observatory.objects.find(
      (object) => object.id === 'cloudspire-observatory-echo-post',
    )!;
    const echoPostShell = observatory.objects.find(
      (object) => object.id === 'cloudspire-observatory-echo-post-shell',
    )!;
    expect(objectVisibleWithFlags(rack, new Set())).toBe(true);
    expect(
      objectVisibleWithFlags(rack, new Set(['world.skyreach.wind-shell-taken'])),
    ).toBe(false);
    expect(objectVisibleWithFlags(rackEmpty, new Set())).toBe(false);
    expect(
      objectVisibleWithFlags(
        rackEmpty,
        new Set(['world.skyreach.wind-shell-taken']),
      ),
    ).toBe(true);
    expect(objectVisibleWithFlags(echoPost, new Set())).toBe(true);
    expect(
      objectVisibleWithFlags(
        echoPost,
        new Set(['world.skyreach.echo-shell-hung']),
      ),
    ).toBe(false);
    expect(objectVisibleWithFlags(echoPostShell, new Set())).toBe(false);
    expect(
      objectVisibleWithFlags(
        echoPostShell,
        new Set(['world.skyreach.echo-shell-hung']),
      ),
    ).toBe(true);
  });
});

describe('Skyreach story boundaries', () => {
  it('adds only the accepted Request, Mystery, and gym, with no Site trial, Legendary/Mythical, League, or zone-local rival content', async () => {
    const skyreachQuests = Object.values(quests.quests).filter(
      (quest) => 'zoneId' in quest && quest.zoneId === 'skyreach',
    );
    expect(skyreachQuests.map((quest) => quest.id).sort()).toEqual([
      MYSTERY,
      REQUEST,
    ]);
    for (const quest of skyreachQuests) {
      expect(quest.kind).toBe('side');
      if (quest.kind !== 'side') continue;
      expect(quest.shape).not.toBe('site-trial');
      expect(quest.miniBoss).toBeUndefined();
    }
    expect(
      Object.values(quests.quests)
        .filter((quest) => quest.kind === 'legendary-mythical')
        .map((quest) => quest.id),
    ).toEqual([
      'legendary.articuno',
      'legendary.azelf',
      'legendary.calyrex',
      'legendary.chi-yu',
      'legendary.chien-pao',
      'legendary.cobalion',
      'legendary.cosmoem',
      'legendary.cosmog',
      'legendary.cresselia',
      'legendary.dialga',
      'legendary.enamorus',
      'legendary.entei',
      'legendary.eternatus',
      'legendary.fezandipiti',
      'legendary.giratina',
      'legendary.glastrier',
      'legendary.groudon',
      'legendary.heatran',
      'legendary.ho-oh',
      'legendary.koraidon',
      'legendary.kubfu',
      'legendary.kyogre',
      'legendary.kyurem',
      'legendary.landorus',
      'legendary.latias',
      'legendary.latios',
      'legendary.lugia',
      'legendary.lunala',
      'legendary.mesprit',
      'legendary.mewtwo',
      'legendary.miraidon',
      'legendary.moltres',
      'legendary.munkidori',
      'legendary.necrozma',
      'legendary.ogerpon',
      'legendary.okidogi',
      'legendary.palkia',
      'legendary.raikou',
      'legendary.rayquaza',
      'legendary.regice',
      'legendary.regidrago',
      'legendary.regieleki',
      'legendary.regigigas',
      'legendary.regirock',
      'legendary.registeel',
      'legendary.reshiram',
      'legendary.silvally',
      'legendary.solgaleo',
      'legendary.spectrier',
      'legendary.suicune',
      'legendary.tapu-bulu',
      'legendary.tapu-fini',
      'legendary.tapu-koko',
      'legendary.tapu-lele',
      'legendary.terapagos',
      'legendary.terrakion',
      'legendary.thundurus',
      'legendary.ting-lu',
      'legendary.tornadus',
      'legendary.type-null',
      'legendary.urshifu',
      'legendary.uxie',
      'legendary.virizion',
      'legendary.wo-chien',
      'legendary.xerneas',
      'legendary.yveltal',
      'legendary.zacian',
      'legendary.zamazenta',
      'legendary.zapdos',
      'legendary.zekrom',
      'legendary.zygarde',
      'mythical.arceus',
      'mythical.celebi',
      'mythical.darkrai',
      'mythical.deoxys',
      'mythical.diancie',
      'mythical.genesect',
      'mythical.hoopa',
      'mythical.jirachi',
      'mythical.keldeo',
      'mythical.magearna',
      'mythical.manaphy',
      'mythical.marshadow',
      'mythical.melmetal',
      'mythical.meloetta',
      'mythical.meltan',
      'mythical.mew',
      'mythical.pecharunt',
      'mythical.phione',
      'mythical.shaymin',
      'mythical.victini',
      'mythical.volcanion',
      'mythical.zarude',
      'mythical.zeraora',
]);
    expect(
      Object.values(quests.quests)
        .filter((quest) => quest.kind === 'main')
        .map((quest) => quest.id),
    ).toEqual(['main.unfinished-bargain']);
    expect(
      (await content.session.listGyms())
        .filter((gym) => gym.zoneId === 'skyreach')
        .map((gym) => gym.id),
    ).toEqual(['gym-cloudspire']);
    expect(
      Object.values(services.fieldTasks).filter(
        (task) => task.zoneId === 'skyreach',
      ),
    ).toEqual([]);
    expect(await content.session.listRivalBattles()).toHaveLength(5);
    expect(
      (await content.session.listRivalBattles()).filter(
        (battle) => battle.zoneId === 'skyreach',
      ),
    ).toEqual([]);
    expect(
      await content.session.listRecordIds('trainer-classes'),
    ).toHaveLength(12);
  });
});
