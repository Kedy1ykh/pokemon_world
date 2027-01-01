import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  calculateInstanceStats,
  createSaveExportEnvelope,
  experienceForLevel,
  isTileBlocked,
  MAP_DIRECTION_OFFSETS,
  objectTileBounds,
  parseSaveExport,
  releaseInstance,
  replaceSaveBody,
  serializeSaveFile,
  stepPlayer,
  validateSaveSnapshot,
  type BattleContent,
  type GameContent,
  type LocationState,
  type RuntimeMapObject,
  type RuntimeMapRecord,
  type SaveSnapshot,
} from '@pokeworld/core';
import {
  createAppController,
  loadBattleContent,
  loadDialogueCatalog,
  loadGameplayContent,
  loadQuestCatalog,
  loadWorldCatalog,
  selectJournalView,
  type AppController,
  type AudioService,
  type DialogueCatalog,
  type QuestCatalog,
  type WorldCatalog,
} from '@pokeworld/application';
import {
  cleanupTempDirs,
  loadProductionSaveContent,
  type ProductionSaveContent,
} from './support/save-content';
import { SAVE_FIXTURE_PATH } from './support/save-fixture';
import {
  createMemorySaveService,
  type MemorySaveServiceHandle,
} from './support/memory-save-service';

const FIXED_NOW = '2026-01-02T03:04:05.000Z';

let content: ProductionSaveContent;
let game: GameContent;
let world: WorldCatalog;
let quests: QuestCatalog;
let dialogue: DialogueCatalog;
let battleContent: BattleContent;

const fixture = JSON.parse(
  readFileSync(SAVE_FIXTURE_PATH, 'utf8'),
) as SaveSnapshot;

beforeAll(async () => {
  content = await loadProductionSaveContent();
  [game, world, quests, dialogue, battleContent] = await Promise.all([
    loadGameplayContent(content.session),
    loadWorldCatalog(content.session),
    loadQuestCatalog(content.session),
    loadDialogueCatalog(content.session),
    loadBattleContent(content.session),
  ]);
}, 180000);

afterAll(cleanupTempDirs);

async function until(predicate: () => boolean): Promise<void> {
  for (let attempt = 0; attempt < 4000; attempt += 1) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  throw new Error('The expected production-content state was not reached.');
}

class RecordingAudio implements AudioService {
  unlocked = true;
  readonly music: string[] = [];
  readonly stingers: string[] = [];
  readonly sfx: string[] = [];
  readonly cries: string[] = [];
  isSuspended(): boolean {
    return false;
  }
  getMix() {
    return { music: 0.7, sfx: 0.8, cries: 0.7, muted: false };
  }
  setMix(): void {}
  async unlock(): Promise<void> {}
  async suspend(): Promise<void> {}
  async resume(): Promise<void> {}
  async playMusic(assetId: string): Promise<void> {
    this.music.push(assetId);
  }
  async stopMusic(): Promise<void> {}
  currentMusicId(): string | null {
    return this.music[this.music.length - 1] ?? null;
  }
  async playStinger(assetId: string): Promise<void> {
    this.stingers.push(assetId);
  }
  async playSfx(assetId: string): Promise<void> {
    this.sfx.push(assetId);
  }
  async playCry(formKey: string): Promise<void> {
    this.cries.push(formKey);
  }
  async playAmbience(): Promise<void> {}
  async stopAmbience(): Promise<void> {}
  async preloadSfx(): Promise<void> {}
  dispose(): void {}
}

function boostedSave(
  questId: string,
  beatId: string,
  flags: readonly string[],
  location: LocationState,
): SaveSnapshot {
  const party = fixture.party.instances.map((instance) => {
    if (instance.id !== 'pokemon-1') return instance;
    const species = game.progression.species[instance.speciesId];
    if (species === undefined) throw new Error('Missing Eevee species facts.');
    const leveled = {
      ...instance,
      level: 50,
      experience: experienceForLevel(species.growthRate, 50),
    };
    const maxHp = calculateInstanceStats(leveled, game.progression).maxHp;
    return { ...leveled, currentHp: maxHp };
  });
  return replaceSaveBody(fixture, {
    party: { instances: party },
    location,
    quests: { [questId]: { status: 'active', beatId } },
    flags: [...flags],
    bag: {
      items: [{ itemId: 'master-ball', quantity: 1 }],
      keyItems: [],
      tms: [],
    },
  });
}

function makeController(
  memory: MemorySaveServiceHandle,
  audio: RecordingAudio,
): AppController {
  let counter = 0;
  return createAppController({
    save: memory.service,
    catalog: content.catalog,
    facts: content.facts,
    clock: { now: () => new Date(FIXED_NOW) },
    random: { nextUint32: () => 0 },
    ids: { next: (prefix) => `${prefix}-${++counter}` },
    world,
    dialogue,
    game,
    quests,
    battleContent: async () => battleContent,
    audio,
  });
}

async function continueJourney(
  controller: AppController,
): Promise<void> {
  await controller.ready;
  controller.dispatch({ type: 'title.openSaveList' });
  controller.dispatch({ type: 'slot.continue', slotId: 'slot-1' });
  await until(() => {
    const state = controller.store.getState();
    return state.phase === 'overworld' && state.world !== null && !state.busy;
  });
}

interface Journey {
  readonly controller: AppController;
  readonly memory: MemorySaveServiceHandle;
  readonly audio: RecordingAudio;
}

async function openJourney(snapshot: SaveSnapshot): Promise<Journey> {
  const memory = createMemorySaveService({
    validate: (candidate) => validateSaveSnapshot(candidate, content.facts),
  });
  memory.stored.set('slot-1', [{ id: 'seed', snapshot }]);
  const audio = new RecordingAudio();
  const controller = makeController(memory, audio);
  await continueJourney(controller);
  return { controller, memory, audio };
}

async function resumeJourney(
  memory: MemorySaveServiceHandle,
): Promise<Journey> {
  const audio = new RecordingAudio();
  const controller = makeController(memory, audio);
  await continueJourney(controller);
  return { controller, memory, audio };
}

function spawnTile(
  map: RuntimeMapRecord,
  anchorId: string,
): { tileX: number; tileY: number } {
  const spawn = map.spawns.find((candidate) => candidate.anchorId === anchorId);
  if (spawn === undefined) throw new Error(`Missing spawn anchor ${anchorId}.`);
  return { tileX: spawn.tileX, tileY: spawn.tileY };
}

function playerStartTile(
  map: RuntimeMapRecord,
): { tileX: number; tileY: number } {
  const spawn = map.spawns.find((candidate) => candidate.role === 'player-start');
  if (spawn === undefined) throw new Error('Missing player-start spawn.');
  return { tileX: spawn.tileX, tileY: spawn.tileY };
}

function reachableTiles(
  map: RuntimeMapRecord,
  start: { tileX: number; tileY: number },
): Set<string> {
  const seen = new Set<string>();
  const key = (x: number, y: number): string => `${x},${y}`;
  if (isTileBlocked(map, start.tileX, start.tileY)) return seen;
  const queue = [{ x: start.tileX, y: start.tileY }];
  seen.add(key(start.tileX, start.tileY));
  while (queue.length > 0) {
    const node = queue.shift()!;
    for (const direction of ['up', 'down', 'left', 'right'] as const) {
      const offset = MAP_DIRECTION_OFFSETS[direction];
      const x = node.x + offset.dx;
      const y = node.y + offset.dy;
      if (x < 0 || y < 0 || x >= map.width || y >= map.height) continue;
      if (seen.has(key(x, y))) continue;
      if (isTileBlocked(map, x, y)) continue;
      seen.add(key(x, y));
      queue.push({ x, y });
    }
  }
  return seen;
}

function objectNearReachable(
  map: RuntimeMapRecord,
  reachable: ReadonlySet<string>,
  object: Exclude<RuntimeMapObject, { kind: 'light' }>,
): boolean {
  const bounds = objectTileBounds(map, object);
  for (let x = bounds.minX - 1; x <= bounds.maxX + 1; x += 1) {
    for (let y = bounds.minY - 1; y <= bounds.maxY + 1; y += 1) {
      const insideX = x >= bounds.minX && x <= bounds.maxX;
      const insideY = y >= bounds.minY && y <= bounds.maxY;
      if (insideX && insideY) continue;
      if (reachable.has(`${x},${y}`)) return true;
    }
  }
  return false;
}

function expectObjectReachable(
  map: RuntimeMapRecord,
  reachable: ReadonlySet<string>,
  objectId: string,
): void {
  const object = map.objects.find((candidate) => candidate.id === objectId);
  if (object === undefined || object.kind === 'light') {
    throw new Error(`Missing map object ${objectId}.`);
  }
  expect(
    objectNearReachable(map, reachable, object),
    `expected ${objectId} in ${map.id} to be reachable`,
  ).toBe(true);
}

async function interact(controller: AppController): Promise<void> {
  controller.dispatch({ type: 'world.interact' });
  await until(() => {
    const state = controller.store.getState();
    return (
      state.dialogue !== null ||
      state.notice !== null ||
      state.error !== null
    );
  });
}

async function closeDialogue(controller: AppController): Promise<void> {
  for (let guard = 0; guard < 20; guard += 1) {
    if (controller.store.getState().dialogue === null) return;
    controller.dispatch({ type: 'dialogue.advance' });
    await until(() => true);
  }
  throw new Error('The dialogue did not finish.');
}

interface CaptureCase {
  readonly label: string;
  readonly questId: string;
  readonly speciesId: string;
  readonly finalBeat: string;
  readonly zoneId: string;
  readonly roomMapId: string;
  readonly entryAnchor: string;
  readonly uniqueSpawnId: string;
  readonly level: number;
  readonly finalFlag: string;
  readonly lairMapId: string;
  readonly entranceId: string;
  readonly approach: { readonly tileX: number; readonly tileY: number };
  readonly roomReason: RegExp;
}

const CAPTURE_CASES: readonly CaptureCase[] = [
  {
    label: 'Meloetta',
    questId: 'mythical.meloetta',
    speciesId: 'meloetta',
    finalBeat: 'sunken-choir',
    zoneId: 'tideglass',
    roomMapId: 'island-shrines-sunken-choir',
    entryAnchor: 'sunken-choir-entry',
    uniqueSpawnId: 'sunken-choir-meloetta',
    level: 46,
    finalFlag: 'mythical.meloetta.harbor-song-returns',
    lairMapId: 'island-shrines',
    entranceId: 'island-shrines-sunken-choir-entrance',
    approach: { tileX: 12, tileY: 11 },
    roomReason: /Sunken Choir/,
  },
  {
    label: 'Genesect',
    questId: 'mythical.genesect',
    speciesId: 'genesect',
    finalBeat: 'deep-cradle',
    zoneId: 'sunscar',
    roomMapId: 'bone-quarry-deep-cradle',
    entryAnchor: 'deep-cradle-entry',
    uniqueSpawnId: 'deep-cradle-genesect',
    level: 26,
    finalFlag: 'mythical.genesect.seam-sealed',
    lairMapId: 'bone-quarry',
    entranceId: 'bone-quarry-deep-cradle-entrance',
    approach: { tileX: 24, tileY: 14 },
    roomReason: /Deep Cradle/,
  },
];

describe('Meloetta and Genesect map wiring', () => {
  it('gates the Sunken Choir behind the third round and makes the lair trial reachable', async () => {
    const lair = await world.loadMap('island-shrines');
    expect(
      lair.objects.find(
        (object) =>
          object.kind === 'transition' &&
          object.id === 'island-shrines-sunken-choir-entrance',
      ),
    ).toMatchObject({
      kind: 'transition',
      trigger: 'enter',
      visibleWhenFlag: 'mythical.meloetta.sunken-choir-open',
      target: {
        zoneId: 'tideglass',
        subAreaId: 'island-shrines-sunken-choir',
        anchorId: 'sunken-choir-entry',
      },
    });
    expect(lair.spawns).toContainEqual(
      expect.objectContaining({
        anchorId: 'island-shrines-sunken-choir-exit',
        role: 'entry',
      }),
    );
    const approach = { tileX: 11, tileY: 11, facing: 'up' as const };
    expect(stepPlayer(lair, approach, 'up', new Set()).transition).toBeNull();
    expect(
      stepPlayer(
        lair,
        approach,
        'up',
        new Set(['mythical.meloetta.sunken-choir-open']),
      ).transition?.id,
    ).toBe('island-shrines-sunken-choir-entrance');

    const reachable = reachableTiles(lair, playerStartTile(lair));
    for (const objectId of [
      'meloetta-bell-stand',
      'meloetta-tide-mark-1',
      'meloetta-tide-mark-2',
      'meloetta-tide-mark-3',
    ]) {
      expectObjectReachable(lair, reachable, objectId);
    }
    expect(reachable.has('11,10')).toBe(true);

    const index = world.worldIndexByMapId['island-shrines-sunken-choir'];
    expect(index).toMatchObject({ fastTravel: 'disabled' });
    expect(index?.fastTravelReason).toMatch(/Sunken Choir/);
    const room = await world.loadMap('island-shrines-sunken-choir');
    expect(room).toMatchObject({
      zoneId: 'tideglass',
      subAreaId: 'island-shrines-sunken-choir',
      environment: 'interior',
    });
    expect(room.spawns).toContainEqual(
      expect.objectContaining({
        id: 'sunken-choir-meloetta',
        role: 'unique',
        referenceId: 'meloetta',
      }),
    );
    expect(room.objects).toContainEqual(
      expect.objectContaining({
        kind: 'transition',
        id: 'sunken-choir-exit',
        target: {
          zoneId: 'tideglass',
          subAreaId: 'island-shrines',
          anchorId: 'island-shrines-sunken-choir-exit',
        },
      }),
    );
    for (const [id, flag] of [
      ['sunken-choir-niche-one', 'mythical.meloetta.niche-one-lit'],
      ['sunken-choir-niche-two', 'mythical.meloetta.niche-two-lit'],
      ['sunken-choir-niche-three', 'mythical.meloetta.niche-three-lit'],
      ['sunken-choir-bells-ring', 'mythical.meloetta.harbor-song-returns'],
    ] as const) {
      expect(room.objects).toContainEqual(
        expect.objectContaining({
          kind: 'prop',
          id,
          visibleWhenFlag: flag,
        }),
      );
    }
    const roomReachable = reachableTiles(room, spawnTile(room, 'sunken-choir-entry'));
    const unique = room.spawns.find((spawn) => spawn.id === 'sunken-choir-meloetta');
    if (unique === undefined) throw new Error('Missing Meloetta unique spawn.');
    expect(roomReachable.has(`${unique.tileX},${unique.tileY}`)).toBe(true);
  });

  it('gates the Deep Cradle behind the fourth molt and makes the quarry trial reachable', async () => {
    const lair = await world.loadMap('bone-quarry');
    expect(
      lair.objects.find(
        (object) =>
          object.kind === 'transition' &&
          object.id === 'bone-quarry-deep-cradle-entrance',
      ),
    ).toMatchObject({
      kind: 'transition',
      trigger: 'enter',
      visibleWhenFlag: 'mythical.genesect.lift-open',
      target: {
        zoneId: 'sunscar',
        subAreaId: 'bone-quarry-deep-cradle',
        anchorId: 'deep-cradle-entry',
      },
    });
    expect(lair.spawns).toContainEqual(
      expect.objectContaining({
        anchorId: 'bone-quarry-deep-cradle-exit',
        role: 'entry',
      }),
    );
    const approach = { tileX: 24, tileY: 14, facing: 'up' as const };
    expect(stepPlayer(lair, approach, 'up', new Set()).transition).toBeNull();
    expect(
      stepPlayer(
        lair,
        approach,
        'up',
        new Set(['mythical.genesect.lift-open']),
      ).transition?.id,
    ).toBe('bone-quarry-deep-cradle-entrance');

    const reachable = reachableTiles(lair, playerStartTile(lair));
    for (const objectId of [
      'genesect-amber-seam',
      'genesect-sealed-lift',
      'genesect-survey-note-1',
      'genesect-survey-note-2',
      'genesect-survey-note-3',
      'genesect-molt-douse',
      'genesect-molt-burn',
      'genesect-molt-shock',
      'genesect-molt-chill',
    ]) {
      expectObjectReachable(lair, reachable, objectId);
    }
    expect(reachable.has('24,13')).toBe(true);

    const index = world.worldIndexByMapId['bone-quarry-deep-cradle'];
    expect(index).toMatchObject({ fastTravel: 'disabled' });
    expect(index?.fastTravelReason).toMatch(/Deep Cradle/);
    const room = await world.loadMap('bone-quarry-deep-cradle');
    expect(room).toMatchObject({
      zoneId: 'sunscar',
      subAreaId: 'bone-quarry-deep-cradle',
      environment: 'interior',
    });
    expect(room.spawns).toContainEqual(
      expect.objectContaining({
        id: 'deep-cradle-genesect',
        role: 'unique',
        referenceId: 'genesect',
      }),
    );
    expect(room.objects).toContainEqual(
      expect.objectContaining({
        kind: 'transition',
        id: 'deep-cradle-exit',
        target: {
          zoneId: 'sunscar',
          subAreaId: 'bone-quarry',
          anchorId: 'bone-quarry-deep-cradle-exit',
        },
      }),
    );
    expect(room.objects).toContainEqual(
      expect.objectContaining({
        kind: 'prop',
        id: 'deep-cradle-lift-cold',
        visibleWhenFlag: 'mythical.genesect.seam-sealed',
      }),
    );
    const roomReachable = reachableTiles(room, spawnTile(room, 'deep-cradle-entry'));
    const unique = room.spawns.find((spawn) => spawn.id === 'deep-cradle-genesect');
    if (unique === undefined) throw new Error('Missing Genesect unique spawn.');
    expect(roomReachable.has(`${unique.tileX},${unique.tileY}`)).toBe(true);
  });

  it('places the harbor song-steles, tide-chimes, and harbor folk within reach of Market/Port', async () => {
    const market = await world.loadMap('market-port');
    const reachable = reachableTiles(market, playerStartTile(market));
    for (const objectId of [
      'meloetta-song-stele-1',
      'meloetta-song-stele-2',
      'meloetta-song-stele-3',
      'meloetta-tide-chime-1',
      'meloetta-tide-chime-2',
      'meloetta-tide-chime-3',
      'meloetta-boat-song-singer',
      'meloetta-tune-keeper',
    ]) {
      expectObjectReachable(market, reachable, objectId);
    }
    expect(market.objects).toContainEqual(
      expect.objectContaining({
        kind: 'prop',
        id: 'meloetta-harbor-song',
        visibleWhenFlag: 'mythical.meloetta.harbor-song-returns',
      }),
    );
  });

  it('keeps every confrontation room under the light and map-size budgets', async () => {
    for (const capture of CAPTURE_CASES) {
      const map = await world.loadMap(capture.roomMapId);
      expect(map.objects.filter((object) => object.kind === 'light').length)
        .toBeLessThanOrEqual(10);
      expect(map.width).toBeLessThanOrEqual(128);
      expect(map.height).toBeLessThanOrEqual(128);
    }
  });
});

describe('Meloetta handlers through production interactions', () => {
  it('sets the first verse at a real harbor tide-chime and persists it across reload', async () => {
    const snapshot = boostedSave(
      'mythical.meloetta',
      'three-verses',
      [
        'world.meloetta.festival-master-heard',
        'world.meloetta.boat-song-singer-heard',
        'world.meloetta.tune-keeper-heard',
      ],
      {
        zoneId: 'harborline',
        subAreaId: 'market-port',
        anchorId: 'at-31-21',
      },
    );
    const { controller, memory, audio } = await openJourney(snapshot);
    await interact(controller);
    const state = controller.store.getState();
    expect(state.error).toBeNull();
    expect(state.save?.flags).toContain('mythical.meloetta.verse-one-held');
    expect(state.save?.quests['mythical.meloetta']).toEqual({
      status: 'active',
      beatId: 'three-verses',
    });
    expect(state.dialogue?.variantId).toBe('held');
    const journal = selectJournalView(state, quests);
    const entry = journal.entries.find(
      (candidate) => candidate.id === 'mythical.meloetta',
    );
    if (entry?.kind === 'quest') {
      expect(entry.objectives[0]).toMatchObject({
        current: 1,
        target: 3,
        done: false,
      });
    }
    await closeDialogue(controller);
    expect(await controller.commitAutosave('quest-beat')).toMatchObject({
      ok: true,
    });
    expect(memory.stored.get('slot-1')?.[0]?.snapshot.flags).toContain(
      'mythical.meloetta.verse-one-held',
    );
    controller.dispose();

    const reloaded = await resumeJourney(memory);
    expect(reloaded.controller.store.getState().save?.flags).toContain(
      'mythical.meloetta.verse-one-held',
    );
    reloaded.controller.dispose();
    expect(audio.stingers).toEqual([]);
  });

  it('rings the first round at a tide-mark and lights its niche', async () => {
    const snapshot = boostedSave(
      'mythical.meloetta',
      'three-part-round',
      [
        'mythical.meloetta.verse-one-held',
        'mythical.meloetta.verse-two-held',
        'mythical.meloetta.verse-three-held',
      ],
      {
        zoneId: 'tideglass',
        subAreaId: 'island-shrines',
        anchorId: 'at-10-8',
      },
    );
    const { controller } = await openJourney(snapshot);
    await interact(controller);
    const state = controller.store.getState();
    expect(state.error).toBeNull();
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'mythical.meloetta.round-one-held',
        'mythical.meloetta.niche-one-lit',
      ]),
    );
    expect(state.save?.quests['mythical.meloetta']).toEqual({
      status: 'active',
      beatId: 'three-part-round',
    });
    expect(state.dialogue?.variantId).toBe('held');
    controller.dispose();
  });

  it('opens the Sunken Choir when the third round completes the signature', async () => {
    const snapshot = boostedSave(
      'mythical.meloetta',
      'three-part-round',
      [
        'mythical.meloetta.verse-one-held',
        'mythical.meloetta.verse-two-held',
        'mythical.meloetta.verse-three-held',
        'mythical.meloetta.round-one-held',
        'mythical.meloetta.round-two-held',
        'mythical.meloetta.niche-one-lit',
        'mythical.meloetta.niche-two-lit',
      ],
      {
        zoneId: 'tideglass',
        subAreaId: 'island-shrines',
        anchorId: 'at-12-8',
      },
    );
    const { controller } = await openJourney(snapshot);
    await interact(controller);
    const state = controller.store.getState();
    expect(state.error).toBeNull();
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'mythical.meloetta.round-three-held',
        'mythical.meloetta.niche-three-lit',
        'mythical.meloetta.sunken-choir-open',
      ]),
    );
    expect(state.save?.quests['mythical.meloetta']).toEqual({
      status: 'active',
      beatId: 'sunken-choir',
    });
    expect(state.dialogue?.variantId).toBe('sunken-choir-open');
    controller.dispose();
  });
});

describe('Genesect handlers through production interactions', () => {
  it('reads the first survey note and advances to the molts at the third', async () => {
    const first = boostedSave(
      'mythical.genesect',
      'survey-notes',
      [],
      {
        zoneId: 'sunscar',
        subAreaId: 'bone-quarry',
        anchorId: 'at-11-11',
      },
    );
    const firstJourney = await openJourney(first);
    await interact(firstJourney.controller);
    let state = firstJourney.controller.store.getState();
    expect(state.error).toBeNull();
    expect(state.save?.flags).toContain('mythical.genesect.note-one-held');
    expect(state.dialogue?.variantId).toBe('held');
    firstJourney.controller.dispose();

    const third = boostedSave(
      'mythical.genesect',
      'survey-notes',
      [
        'mythical.genesect.note-one-held',
        'mythical.genesect.note-two-held',
      ],
      {
        zoneId: 'sunscar',
        subAreaId: 'bone-quarry',
        anchorId: 'at-15-11',
      },
    );
    const thirdJourney = await openJourney(third);
    await interact(thirdJourney.controller);
    state = thirdJourney.controller.store.getState();
    expect(state.error).toBeNull();
    expect(state.save?.flags).toContain('mythical.genesect.note-three-held');
    expect(state.save?.quests['mythical.genesect']).toEqual({
      status: 'active',
      beatId: 'four-hunter-molts',
    });
    expect(state.dialogue?.variantId).toBe('held');
    thirdJourney.controller.dispose();
  });

  it('frees the first molt and opens the lift at the fourth', async () => {
    const first = boostedSave(
      'mythical.genesect',
      'four-hunter-molts',
      [],
      {
        zoneId: 'sunscar',
        subAreaId: 'bone-quarry',
        anchorId: 'at-9-10',
      },
    );
    const firstJourney = await openJourney(first);
    await interact(firstJourney.controller);
    let state = firstJourney.controller.store.getState();
    expect(state.error).toBeNull();
    expect(state.save?.flags).toContain('mythical.genesect.molt-douse-held');
    expect(state.dialogue?.variantId).toBe('held');
    firstJourney.controller.dispose();

    const fourth = boostedSave(
      'mythical.genesect',
      'four-hunter-molts',
      [
        'mythical.genesect.molt-douse-held',
        'mythical.genesect.molt-burn-held',
        'mythical.genesect.molt-shock-held',
      ],
      {
        zoneId: 'sunscar',
        subAreaId: 'bone-quarry',
        anchorId: 'at-15-10',
      },
    );
    const fourthJourney = await openJourney(fourth);
    await interact(fourthJourney.controller);
    state = fourthJourney.controller.store.getState();
    expect(state.error).toBeNull();
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'mythical.genesect.molt-chill-held',
        'mythical.genesect.lift-open',
      ]),
    );
    expect(state.save?.quests['mythical.genesect']).toEqual({
      status: 'active',
      beatId: 'deep-cradle',
    });
    expect(state.dialogue?.variantId).toBe('lift-open');
    fourthJourney.controller.dispose();
  });
});

describe('Meloetta and Genesect lead discovery through production interactions', () => {
  it('discovers Meloetta from Harborline\'s festival-master', async () => {
    const memory = createMemorySaveService({
      validate: (candidate) => validateSaveSnapshot(candidate, content.facts),
    });
    const snapshot = replaceSaveBody(fixture, {
      location: {
        zoneId: 'harborline',
        subAreaId: 'market-port',
        anchorId: 'at-18-19',
      },
      quests: {},
      flags: [],
    });
    memory.stored.set('slot-1', [{ id: 'seed', snapshot }]);
    const audio = new RecordingAudio();
    const controller = makeController(memory, audio);
    await continueJourney(controller);
    await interact(controller);
    const state = controller.store.getState();
    expect(state.error).toBeNull();
    expect(state.save?.flags).toContain(
      'world.meloetta.festival-master-heard',
    );
    expect(state.save?.quests['mythical.meloetta']).toEqual({
      status: 'active',
      beatId: 'forgotten-verse',
    });
    controller.dispose();
  });

  it('discovers Genesect from the Sunscar Fossil Lab\'s apprentice', async () => {
    const memory = createMemorySaveService({
      validate: (candidate) => validateSaveSnapshot(candidate, content.facts),
    });
    const snapshot = replaceSaveBody(fixture, {
      location: {
        zoneId: 'sunscar',
        subAreaId: 'oasis-town',
        anchorId: 'at-22-9',
      },
      quests: {},
      flags: [],
    });
    memory.stored.set('slot-1', [{ id: 'seed', snapshot }]);
    const audio = new RecordingAudio();
    const controller = makeController(memory, audio);
    await continueJourney(controller);
    await interact(controller);
    const state = controller.store.getState();
    expect(state.error).toBeNull();
    expect(state.save?.flags).toContain(
      'world.genesect.fossil-apprentice-heard',
    );
    expect(state.save?.quests['mythical.genesect']).toEqual({
      status: 'active',
      beatId: 'amber-seam',
    });
    controller.dispose();
  });
});

describe('Meloetta and Genesect unique confrontations through real content', () => {
  async function walkToUnique(controller: AppController): Promise<void> {
    for (let step = 1; step <= 5; step += 1) {
      controller.dispatch({ type: 'world.step', direction: 'up' });
      await until(
        () =>
          controller.store.getState().world?.player.tileY === 10 - step,
      );
    }
    controller.dispatch({ type: 'world.step', direction: 'up' });
    await until(() => controller.store.getState().battle !== null);
  }

  for (const capture of CAPTURE_CASES) {
    it(`captures the level-${capture.level} unique ${capture.label} and commits slot, dex, quest, world change, and stinger`, async () => {
      const snapshot = boostedSave(
        capture.questId,
        capture.finalBeat,
        [],
        {
          zoneId: capture.zoneId,
          subAreaId: capture.roomMapId,
          anchorId: capture.entryAnchor,
        },
      );
      const { controller, memory, audio } = await openJourney(snapshot);
      let state = controller.store.getState();
      expect(state.world?.mapId).toBe(capture.roomMapId);
      expect(state.world?.fastTravelDisabledReason).toMatch(capture.roomReason);
      expect(
        state.world?.spawns.uniqueSpawns?.map((spawn) => spawn.spawnId),
      ).toContain(capture.uniqueSpawnId);

      await walkToUnique(controller);
      state = controller.store.getState();
      expect(state.battle?.kind).toBe('unique');
      expect(state.battle?.state.ai.tier).toBe('wild');
      expect(state.battle?.state.opponent.party[0]).toMatchObject({
        speciesId: capture.speciesId,
        level: capture.level,
      });
      expect(
        state.save?.dexRecords.find(
          (record) => record.speciesId === capture.speciesId,
        )?.seen,
      ).toBe(true);

      controller.dispatch({ type: 'battle.throwBall', ballId: 'master-ball' });
      await until(() => {
        const current = controller.store.getState();
        return current.battle?.finished === true && !current.busy;
      });
      state = controller.store.getState();
      expect(state.battle?.state.outcome).toMatchObject({ kind: 'captured' });
      expect(audio.stingers).toContain('stinger:acquisition');
      expect(state.world?.spawns.uniqueSpawns ?? []).toEqual([]);
      expect(state.save?.quests[capture.questId]).toEqual({
        status: 'complete',
        beatId: capture.finalBeat,
      });
      expect(state.save?.flags).toContain(capture.finalFlag);
      expect(
        state.save?.bag.items.some((stack) => stack.itemId === 'master-ball'),
      ).toBe(false);
      // No inventory delivery: the quest grants only the unique, the world
      // change, and the journal/codex entry.
      expect(state.save?.bag.items).toEqual([]);
      expect(state.save?.bag.keyItems).toEqual([]);
      const owned = [
        ...(state.save?.party.instances ?? []),
        ...(state.save?.boxes.boxes.flatMap((box) => box.instances) ?? []),
      ].find((instance) => instance.speciesId === capture.speciesId);
      expect(owned).toMatchObject({ level: capture.level });
      expect(
        state.save?.uniqueSlots.find(
          (slot) => slot.speciesId === capture.speciesId,
        ),
      ).toMatchObject({ state: 'acquired', ownerInstanceId: owned?.id });
      expect(
        state.save?.dexRecords.find(
          (record) => record.speciesId === capture.speciesId,
        ),
      ).toMatchObject({ seen: true, caught: true });

      expect(memory.stored.get('slot-1')).toHaveLength(2);
      const stored = memory.stored.get('slot-1')?.[0]?.snapshot;
      expect(stored?.quests[capture.questId]).toEqual({
        status: 'complete',
        beatId: capture.finalBeat,
      });
      expect(stored?.flags).toContain(capture.finalFlag);
      expect(
        stored?.uniqueSlots.find(
          (slot) => slot.speciesId === capture.speciesId,
        )?.state,
      ).toBe('acquired');
      expect(stored && validateSaveSnapshot(stored, content.facts)).toEqual([]);
      expect(
        releaseInstance(stored!, owned!.id, content.facts),
      ).toMatchObject({ ok: false, reason: 'unique-cannot-release' });

      const exported = createSaveExportEnvelope(stored!, FIXED_NOW);
      const parsed = parseSaveExport(JSON.parse(serializeSaveFile(exported)));
      expect(parsed.ok).toBe(true);
      if (parsed.ok) {
        expect(parsed.snapshot).toEqual(stored);
        expect(validateSaveSnapshot(parsed.snapshot, content.facts)).toEqual([]);
      }

      const journal = selectJournalView(state, quests);
      expect(
        journal.entries.find((entry) => entry.id === capture.questId),
      ).toMatchObject({
        kind: 'quest',
        category: 'legendary-mythical',
        status: 'complete',
      });
      controller.dispose();
    });

    it(`retreats from ${capture.label} without acquiring, leaves the same instance, and reloads before acquisition`, async () => {
      const snapshot = boostedSave(
        capture.questId,
        capture.finalBeat,
        [],
        {
          zoneId: capture.zoneId,
          subAreaId: capture.roomMapId,
          anchorId: capture.entryAnchor,
        },
      );
      const { controller, memory, audio } = await openJourney(snapshot);
      await walkToUnique(controller);
      for (let attempt = 0; attempt < 12; attempt += 1) {
        await until(() => !controller.store.getState().busy);
        const battle = controller.store.getState().battle;
        if (battle === null || battle.finished) break;
        if (battle.state.phase !== 'active') break;
        controller.dispatch({ type: 'battle.run' });
        await until(() => !controller.store.getState().busy);
      }
      await until(() => {
        const state = controller.store.getState();
        return state.battle?.finished === true && !state.busy;
      });
      let state = controller.store.getState();
      expect(state.battle?.state.outcome).toMatchObject({
        kind: 'fled',
        uniqueRetreat: true,
      });
      expect(audio.stingers).not.toContain('stinger:acquisition');
      expect(state.save?.quests[capture.questId]).toEqual({
        status: 'active',
        beatId: capture.finalBeat,
      });
      expect(
        state.save?.uniqueSlots.find(
          (slot) => slot.speciesId === capture.speciesId,
        )?.state,
      ).toBe('unacquired');
      expect(state.save?.flags ?? []).not.toContain(capture.finalFlag);
      expect(
        state.world?.spawns.uniqueSpawns?.map((spawn) => spawn.spawnId),
      ).toContain(capture.uniqueSpawnId);
      const failed = memory.stored.get('slot-1')?.[0]?.snapshot;
      expect(failed?.quests[capture.questId]).toEqual({
        status: 'active',
        beatId: capture.finalBeat,
      });
      expect(
        failed?.uniqueSlots.find(
          (slot) => slot.speciesId === capture.speciesId,
        )?.state,
      ).toBe('unacquired');
      expect(failed && validateSaveSnapshot(failed, content.facts)).toEqual([]);

      controller.dispatch({ type: 'battle.end' });
      await until(() => controller.store.getState().battle === null);
      state = controller.store.getState();
      expect(
        state.world?.spawns.uniqueSpawns?.map((spawn) => spawn.spawnId),
      ).toContain(capture.uniqueSpawnId);
      controller.dispose();

      const reloaded = await resumeJourney(memory);
      const reloadedState = reloaded.controller.store.getState();
      expect(reloadedState.world?.mapId).toBe(capture.roomMapId);
      expect(reloadedState.save?.quests[capture.questId]).toEqual({
        status: 'active',
        beatId: capture.finalBeat,
      });
      expect(
        reloadedState.save?.uniqueSlots.find(
          (slot) => slot.speciesId === capture.speciesId,
        )?.state,
      ).toBe('unacquired');
      expect(
        reloadedState.world?.spawns.uniqueSpawns?.map((spawn) => spawn.spawnId),
      ).toContain(capture.uniqueSpawnId);
      reloaded.controller.dispose();
    });
  }
});
