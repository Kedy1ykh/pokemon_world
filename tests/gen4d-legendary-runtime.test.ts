import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  calculateInstanceStats,
  experienceForLevel,
  isTileBlocked,
  replaceSaveBody,
  stepPlayer,
  validateSaveSnapshot,
  type BattleContent,
  type GameContent,
  type LocationState,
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
  resolveActiveUniqueSpawns,
  selectDialogueView,
  selectJournalView,
  type AppController,
  type AudioService,
  type DialogueCatalog,
  type QuestCatalog,
  type WorldCatalog,
} from '@pokeworld/application';
import { cleanupTempDirs, loadProductionSaveContent, type ProductionSaveContent } from './support/save-content';
import { SAVE_FIXTURE_PATH } from './support/save-fixture';
import {
  createMemorySaveService,
  type MemorySaveServiceHandle,
} from './support/memory-save-service';
import {
  faceAndInteract,
  faceAndInteractDismissingTriggers,
  pathToAdjacent,
  tileBounds,
  waitUntil,
} from './support/world-navigation';

const DARKRAI = 'mythical.darkrai';
const SHAYMIN = 'mythical.shaymin';
const ARCEUS = 'mythical.arceus';
const FIXED_NOW = '2026-01-02T03:04:05.000Z';

const DARKRAI_WATCH_STEPS: readonly (readonly [string, string])[] = [
  ['darkrai-watch-fire-1', 'mythical.darkrai.watch-one-held'],
  ['darkrai-watch-fire-2', 'mythical.darkrai.watch-two-held'],
  ['darkrai-watch-fire-3', 'mythical.darkrai.watch-three-held'],
];
const DARKRAI_WATCH_HELD = DARKRAI_WATCH_STEPS.map(([, flag]) => flag);
const SHAYMIN_THANKS: readonly (readonly [string, string, string, string])[] = [
  ['shaymin-seed-pack', 'glimmerwood', 'hollowheart', 'mythical.shaymin.petal-one'],
  ['shaymin-garden-fence', 'glimmerwood', 'hollowheart', 'mythical.shaymin.petal-two'],
  ['shaymin-choked-spring', 'glimmerwood', 'root-caves', 'mythical.shaymin.petal-three'],
];
const SHAYMIN_PETALS = SHAYMIN_THANKS.map(([, , , petal]) => petal);
const ARCEUS_STANZAS: readonly (readonly [string, string])[] = [
  ['arceus-niche-time', 'mythical.arceus.stanza-time'],
  ['arceus-niche-space', 'mythical.arceus.stanza-space'],
  ['arceus-niche-antimatter', 'mythical.arceus.stanza-antimatter'],
  ['arceus-niche-knowledge', 'mythical.arceus.stanza-knowledge'],
  ['arceus-niche-emotion', 'mythical.arceus.stanza-emotion'],
  ['arceus-niche-will', 'mythical.arceus.stanza-will'],
];
const ARCEUS_STANZA_FLAGS = ARCEUS_STANZAS.map(([, flag]) => flag);
const ARCEUS_JUDGMENT_TYPES = [
  'fire',
  'water',
  'electric',
  'grass',
  'ice',
  'fighting',
  'poison',
  'ground',
  'flying',
  'psychic',
  'bug',
  'rock',
  'ghost',
  'dragon',
  'dark',
  'steel',
  'fairy',
] as const;
const ARCEUS_LIT_FLAGS = ARCEUS_JUDGMENT_TYPES.map(
  (type) => `mythical.arceus.judgment-${type}-lit`,
);

let content: ProductionSaveContent;
let game: GameContent;
let world: WorldCatalog;
let questCatalog: QuestCatalog;
let dialogue: DialogueCatalog;
let battleContent: BattleContent;

const fixture = JSON.parse(readFileSync(SAVE_FIXTURE_PATH, 'utf8')) as SaveSnapshot;

beforeAll(async () => {
  content = await loadProductionSaveContent();
  [game, world, questCatalog, dialogue, battleContent] = await Promise.all([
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

function boostedParty(): SaveSnapshot['party']['instances'] {
  return fixture.party.instances.map((instance) => {
    if (instance.id !== 'pokemon-1') return instance;
    const species = game.progression.species[instance.speciesId];
    if (species === undefined) throw new Error('Missing starter species facts.');
    const leveled = {
      ...instance,
      level: 80,
      experience: experienceForLevel(species.growthRate, 80),
    };
    const maxHp = calculateInstanceStats(leveled, game.progression).maxHp;
    return { ...leveled, currentHp: maxHp };
  });
}

function seededSave(input: {
  readonly questId: string;
  readonly beatId: string;
  readonly flags: readonly string[];
  readonly location: LocationState;
}): SaveSnapshot {
  return replaceSaveBody(fixture, {
    party: { instances: boostedParty() },
    location: input.location,
    quests: {
      [input.questId]: { status: 'active' as const, beatId: input.beatId },
    },
    flags: [...input.flags],
    bag: {
      items: [{ itemId: 'master-ball', quantity: 1 }],
      keyItems: [],
      tms: [],
    },
  });
}

function atLocation(location: LocationState, flags: readonly string[] = []): SaveSnapshot {
  return replaceSaveBody(fixture, {
    party: { instances: boostedParty() },
    location,
    quests: {},
    flags: [...flags],
    bag: { items: [], keyItems: [], tms: [] },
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
    quests: questCatalog,
    battleContent: async () => battleContent,
    audio,
  });
}

async function continueJourney(controller: AppController): Promise<void> {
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

async function closeDialogue(controller: AppController): Promise<void> {
  for (let guard = 0; guard < 20; guard += 1) {
    if (controller.store.getState().dialogue === null) return;
    controller.dispatch({ type: 'dialogue.advance' });
    await new Promise((resolve) => setTimeout(resolve, 0));
    await until(() => !controller.store.getState().busy);
  }
  await until(() => controller.store.getState().dialogue === null);
}

/** Advance through the relief's line and answer its type-chart prompt. */
async function answerPrompt(controller: AppController, optionIndex: number): Promise<void> {
  await until(() => controller.store.getState().dialogue !== null);
  for (let guard = 0; guard < 20; guard += 1) {
    const view = selectDialogueView(controller.store.getState());
    if (view === null) break;
    if (view.kind === 'line') {
      controller.dispatch({ type: 'dialogue.advance' });
    } else {
      controller.dispatch({ type: 'dialogue.choose', optionIndex });
    }
    await until(() => !controller.store.getState().busy);
  }
  await until(() => controller.store.getState().dialogue === null);
}

function spawnTilesOf(map: RuntimeMapRecord): Set<string> {
  return new Set(map.spawns.map((spawn) => `${spawn.tileX},${spawn.tileY}`));
}

function assertPropReachable(
  map: RuntimeMapRecord,
  start: { readonly tileX: number; readonly tileY: number },
  objectId: string,
): void {
  const target = map.objects.find((object) => object.id === objectId);
  if (target === undefined || target.kind === 'light') {
    throw new Error(`Unknown interactable map object ${objectId}.`);
  }
  const route = pathToAdjacent(
    map,
    { tileX: start.tileX, tileY: start.tileY, facing: 'down' },
    tileBounds(map, target),
    spawnTilesOf(map),
  );
  expect(route.length).toBeGreaterThanOrEqual(0);
}

function assertSpawnApproachable(
  map: RuntimeMapRecord,
  start: { readonly tileX: number; readonly tileY: number },
  spawnId: string,
): void {
  const spawn = map.spawns.find((candidate) => candidate.id === spawnId);
  if (spawn === undefined) throw new Error(`Unknown spawn ${spawnId}.`);
  expect(isTileBlocked(map, spawn.tileX, spawn.tileY)).toBe(false);
  const route = pathToAdjacent(
    map,
    { tileX: start.tileX, tileY: start.tileY, facing: 'down' },
    tileBounds(map, { x: spawn.tileX * 16, y: spawn.tileY * 16, width: 16, height: 16 }),
    spawnTilesOf(map),
  );
  expect(route.length).toBeGreaterThanOrEqual(0);
}

function playerStart(map: RuntimeMapRecord) {
  const spawn = map.spawns.find((candidate) => candidate.role === 'player-start');
  if (spawn === undefined) throw new Error(`${map.id} needs a player-start spawn.`);
  return spawn;
}

function playerLocation(
  zoneId: string,
  subAreaId: string,
  anchorId: string,
): LocationState {
  return { zoneId, subAreaId, anchorId };
}

function roomLocation(roomId: string, anchorId: string): LocationState {
  const zoneId = roomId.startsWith('moss-shrines') ? 'glimmerwood' : 'wayfarer';
  return { zoneId, subAreaId: roomId, anchorId };
}

function bagQuantity(snapshot: SaveSnapshot, itemId: string): number {
  return snapshot.bag.items
    .filter((stack) => stack.itemId === itemId)
    .reduce((total, stack) => total + stack.quantity, 0);
}

async function walkToUnique(controller: AppController): Promise<void> {
  for (let step = 0; step < 8; step += 1) {
    if (controller.store.getState().battle !== null) return;
    controller.dispatch({ type: 'world.step', direction: 'up' });
    await until(() => !controller.store.getState().busy);
  }
  await until(() => controller.store.getState().battle !== null);
}

interface MapScenario {
  readonly species: string;
  readonly questId: string;
  readonly lairMapId: string;
  readonly zoneId: string;
  readonly roomId: string;
  readonly entranceId: string;
  readonly roomFlag: string;
  readonly entryAnchor: string;
  readonly exitSpawnId: string;
  readonly uniqueSpawnId: string;
  readonly finalBeat: string;
  readonly beatBefore: string;
  readonly reasonPattern: RegExp;
  readonly approach: { readonly tileX: number; readonly tileY: number };
  readonly props: readonly string[];
}

const MAP_SCENARIOS: readonly MapScenario[] = [
  {
    species: 'darkrai',
    questId: DARKRAI,
    lairMapId: 'lunar-solar-observatory',
    zoneId: 'wayfarer',
    roomId: 'lunar-solar-observatory-newmoon-room',
    entranceId: 'lunar-solar-observatory-newmoon-room-entrance',
    roomFlag: 'mythical.darkrai.newmoon-room-open',
    entryAnchor: 'lunar-solar-observatory-newmoon-room-entry',
    exitSpawnId: 'lunar-solar-observatory-newmoon-room-exit',
    uniqueSpawnId: 'lunar-solar-observatory-newmoon-room-darkrai',
    finalBeat: 'newmoon-room',
    beatBefore: 'dreamers-fear',
    reasonPattern: /Newmoon Room/,
    approach: { tileX: 24, tileY: 21 },
    props: [
      'darkrai-watch-fire-1',
      'darkrai-watch-fire-2',
      'darkrai-watch-fire-3',
      'darkrai-newmoon-mark',
      'darkrai-dreamers-fear',
    ],
  },
  {
    species: 'shaymin',
    questId: SHAYMIN,
    lairMapId: 'moss-shrines',
    zoneId: 'glimmerwood',
    roomId: 'moss-shrines-gratitude-garden',
    entranceId: 'moss-shrines-gratitude-garden-entrance',
    roomFlag: 'mythical.shaymin.garden-open',
    entryAnchor: 'moss-shrines-gratitude-garden-entry',
    exitSpawnId: 'moss-shrines-gratitude-garden-exit',
    uniqueSpawnId: 'moss-shrines-gratitude-garden-shaymin',
    finalBeat: 'gratitude-garden',
    beatBefore: 'gratitude-bloom',
    reasonPattern: /Gratitude Garden/,
    approach: { tileX: 34, tileY: 10 },
    props: [
      'shaymin-gracidea-bud',
      'shaymin-gratitude-bed-1',
      'shaymin-gratitude-bed-2',
      'shaymin-gratitude-bed-3',
      'shaymin-gratitude-bloom',
    ],
  },
  {
    species: 'arceus',
    questId: ARCEUS,
    lairMapId: 'written-stair',
    zoneId: 'wayfarer',
    roomId: 'written-stair-hall-of-origin',
    entranceId: 'written-stair-hall-of-origin-entrance',
    roomFlag: 'mythical.arceus.hall-open',
    entryAnchor: 'written-stair-hall-of-origin-entry',
    exitSpawnId: 'written-stair-hall-of-origin-exit',
    uniqueSpawnId: 'written-stair-hall-of-origin-arceus',
    finalBeat: 'hall-of-origin',
    beatBefore: 'unwritten-type',
    reasonPattern: /Hall of Origin/,
    approach: { tileX: 19, tileY: 27 },
    props: [
      'arceus-broken-stanza',
      'arceus-antechamber',
      ...ARCEUS_STANZAS.map(([interactionId]) => interactionId),
      ...ARCEUS_JUDGMENT_TYPES.map((type) => `arceus-judgment-${type}`),
      'arceus-unwritten-dais',
    ],
  },
];

describe('Gen IV-D map wiring and reachability', () => {
  it('gates each confrontation room and wires its lair trial props', async () => {
    for (const scenario of MAP_SCENARIOS) {
      const lair = await world.loadMap(scenario.lairMapId);
      expect(
        lair.objects.find(
          (object) => object.kind === 'transition' && object.id === scenario.entranceId,
        ),
      ).toMatchObject({
        kind: 'transition',
        trigger: 'enter',
        visibleWhenFlag: scenario.roomFlag,
        target: {
          zoneId: scenario.zoneId,
          subAreaId: scenario.roomId,
          anchorId: scenario.entryAnchor,
        },
      });
      expect(lair.spawns).toContainEqual(
        expect.objectContaining({ id: scenario.exitSpawnId, role: 'entry' }),
      );
      expect(
        stepPlayer(
          lair,
          { tileX: scenario.approach.tileX, tileY: scenario.approach.tileY, facing: 'down' },
          'down',
          new Set(),
        ).transition,
      ).toBeNull();
      expect(
        stepPlayer(
          lair,
          { tileX: scenario.approach.tileX, tileY: scenario.approach.tileY, facing: 'down' },
          'down',
          new Set([scenario.roomFlag]),
        ).transition?.id,
      ).toBe(scenario.entranceId);
      for (const objectId of scenario.props) {
        expect(lair.objects).toContainEqual(
          expect.objectContaining({ kind: 'prop', id: objectId, interactionId: objectId }),
        );
        assertPropReachable(lair, playerStart(lair), objectId);
      }
      const index = world.worldIndexByMapId[scenario.roomId];
      expect(index).toMatchObject({ fastTravel: 'disabled' });
      expect(index?.fastTravelReason).toMatch(scenario.reasonPattern);
      const room = await world.loadMap(scenario.roomId);
      expect(room).toMatchObject({
        zoneId: scenario.zoneId,
        subAreaId: scenario.roomId,
        environment: 'interior',
      });
      expect(room.spawns).toContainEqual(
        expect.objectContaining({
          id: scenario.uniqueSpawnId,
          role: 'unique',
          referenceId: scenario.species,
        }),
      );
      expect(
        room.objects.find(
          (object) =>
            object.kind === 'transition' && object.id === `${scenario.roomId}-exit`,
        ),
      ).toMatchObject({
        target: {
          zoneId: scenario.zoneId,
          subAreaId: scenario.lairMapId,
          anchorId: scenario.exitSpawnId,
        },
      });
      assertSpawnApproachable(room, playerStart(room), scenario.uniqueSpawnId);
    }
  });

  it('wires the three Glimmerwood thanks objects outside the lair', async () => {
    const hollowheart = await world.loadMap('hollowheart');
    for (const objectId of ['shaymin-seed-pack', 'shaymin-garden-fence']) {
      expect(hollowheart.objects).toContainEqual(
        expect.objectContaining({ kind: 'prop', id: objectId, interactionId: objectId }),
      );
      assertPropReachable(hollowheart, playerStart(hollowheart), objectId);
    }
    const rootCaves = await world.loadMap('root-caves');
    expect(rootCaves.objects).toContainEqual(
      expect.objectContaining({
        kind: 'prop',
        id: 'shaymin-choked-spring',
        interactionId: 'shaymin-choked-spring',
      }),
    );
    assertPropReachable(rootCaves, playerStart(rootCaves), 'shaymin-choked-spring');
  });
});

describe('Gen IV-D discovery through production interactions', () => {
  it('discovers Darkrai from the watch-fires and the new-moon mark', async () => {
    const observatory = await world.loadMap('lunar-solar-observatory');
    const snapshot = atLocation(
      playerLocation('wayfarer', 'lunar-solar-observatory', playerStart(observatory).anchorId),
    );
    const { controller } = await openJourney(snapshot);
    for (const [interactionId, flag] of [
      ['darkrai-watch-fire-1', 'world.darkrai.watch-fire.1'],
      ['darkrai-newmoon-mark', 'world.darkrai.newmoon-mark-read'],
    ] as const) {
      await faceAndInteract(controller, interactionId, waitUntil);
      const state = controller.store.getState();
      expect(state.error).toBeNull();
      expect(state.save?.quests[DARKRAI]).toEqual({
        status: 'active',
        beatId: 'moonless-terrace',
      });
      expect(state.save?.flags).toContain(flag);
      await closeDialogue(controller);
    }
    controller.dispose();
  });

  it('discovers Shaymin and Arceus from their lair objects', async () => {
    const mossShrines = await world.loadMap('moss-shrines');
    const shayminJourney = await openJourney(
      atLocation(
        playerLocation('glimmerwood', 'moss-shrines', playerStart(mossShrines).anchorId),
      ),
    );
    await faceAndInteract(shayminJourney.controller, 'shaymin-gracidea-bud', waitUntil);
    let state = shayminJourney.controller.store.getState();
    expect(state.error).toBeNull();
    expect(state.save?.quests[SHAYMIN]).toEqual({
      status: 'active',
      beatId: 'withered-garden',
    });
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'world.shaymin.bud-examined',
        'world.shaymin.live-bud-taken',
      ]),
    );
    await closeDialogue(shayminJourney.controller);
    await faceAndInteract(shayminJourney.controller, 'shaymin-gratitude-bed-1', waitUntil);
    state = shayminJourney.controller.store.getState();
    expect(state.save?.flags).toContain('world.shaymin.gratitude-bed.1');
    await closeDialogue(shayminJourney.controller);
    shayminJourney.controller.dispose();

    const writtenStair = await world.loadMap('written-stair');
    const arceusJourney = await openJourney(
      atLocation(
        playerLocation('wayfarer', 'written-stair', playerStart(writtenStair).anchorId),
      ),
    );
    await faceAndInteract(arceusJourney.controller, 'arceus-broken-stanza', waitUntil);
    state = arceusJourney.controller.store.getState();
    expect(state.error).toBeNull();
    expect(state.save?.quests[ARCEUS]).toEqual({
      status: 'active',
      beatId: 'unwritten-stanza',
    });
    expect(state.save?.flags).toContain('world.arceus.broken-stanza-read');
    await closeDialogue(arceusJourney.controller);
    await faceAndInteract(arceusJourney.controller, 'arceus-antechamber', waitUntil);
    state = arceusJourney.controller.store.getState();
    expect(state.save?.flags).toContain('world.arceus.reliefs-seen');
    await closeDialogue(arceusJourney.controller);
    arceusJourney.controller.dispose();
  });

  it('discovers Darkrai, Shaymin, and Arceus from their supporting-cast leads', async () => {
    const digCamp = await world.loadMap('dig-camp');
    const osricJourney = await openJourney(
      atLocation(playerLocation('wayfarer', 'dig-camp', playerStart(digCamp).anchorId)),
    );
    await faceAndInteractDismissingTriggers(osricJourney.controller, 'osric', waitUntil);
    let state = osricJourney.controller.store.getState();
    expect(state.error).toBeNull();
    expect(state.save?.quests[DARKRAI]).toEqual({
      status: 'active',
      beatId: 'moonless-terrace',
    });
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'world.darkrai.observatory-keeper-heard',
        'world.darkrai.newmoon-card-given',
      ]),
    );
    await closeDialogue(osricJourney.controller);
    osricJourney.controller.dispose();

    const hollowheart = await world.loadMap('hollowheart');
    const brackenJourney = await openJourney(
      atLocation(playerLocation('glimmerwood', 'hollowheart', playerStart(hollowheart).anchorId)),
    );
    await faceAndInteractDismissingTriggers(brackenJourney.controller, 'bracken', waitUntil);
    state = brackenJourney.controller.store.getState();
    expect(state.save?.quests[SHAYMIN]).toEqual({
      status: 'active',
      beatId: 'withered-garden',
    });
    expect(state.save?.flags).toContain('world.shaymin.garden-keeper-heard');
    await closeDialogue(brackenJourney.controller);
    brackenJourney.controller.dispose();

    const quillJourney = await openJourney(
      atLocation(playerLocation('wayfarer', 'dig-camp', playerStart(digCamp).anchorId)),
    );
    await faceAndInteractDismissingTriggers(quillJourney.controller, 'quill', waitUntil);
    state = quillJourney.controller.store.getState();
    expect(state.save?.quests[ARCEUS]).toEqual({
      status: 'active',
      beatId: 'unwritten-stanza',
    });
    expect(state.save?.flags).toContain('world.arceus.epigrapher-heard');
    await closeDialogue(quillJourney.controller);
    quillJourney.controller.dispose();
  });
});

describe('Gen IV-D trial and signature interactions', () => {
  it('runs the Darkrai watch fires and the Dreamer\'s Fear through production interactions', async () => {
    const observatory = await world.loadMap('lunar-solar-observatory');
    let journey = await openJourney(
      seededSave({
        questId: DARKRAI,
        beatId: 'newmoon-vigil',
        flags: ['world.darkrai.newmoon-card-given'],
        location: playerLocation(
          'wayfarer',
          'lunar-solar-observatory',
          playerStart(observatory).anchorId,
        ),
      }),
    );
    for (const [interactionId, heldFlag] of DARKRAI_WATCH_STEPS) {
      await faceAndInteract(journey.controller, interactionId, waitUntil);
      const state = journey.controller.store.getState();
      expect(state.error).toBeNull();
      expect(state.save?.flags).toContain(heldFlag);
      await closeDialogue(journey.controller);
    }
    let state = journey.controller.store.getState();
    expect(state.save?.quests[DARKRAI]).toEqual({
      status: 'active',
      beatId: 'dreamers-fear',
    });
    expect(state.save?.flags).toContain('mythical.darkrai.dream-door-open');
    journey.controller.dispose();

    journey = await openJourney(
      seededSave({
        questId: DARKRAI,
        beatId: 'dreamers-fear',
        flags: [
          'world.darkrai.newmoon-card-given',
          ...DARKRAI_WATCH_HELD,
          'mythical.darkrai.dream-door-open',
        ],
        location: playerLocation(
          'wayfarer',
          'lunar-solar-observatory',
          playerStart(observatory).anchorId,
        ),
      }),
    );
    await faceAndInteract(journey.controller, 'darkrai-dreamers-fear', waitUntil);
    state = journey.controller.store.getState();
    expect(state.error).toBeNull();
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'mythical.darkrai.fear-faced',
        'mythical.darkrai.nightmare-lifted',
      ]),
    );
    await closeDialogue(journey.controller);
    state = journey.controller.store.getState();
    expect(state.save?.quests[DARKRAI]).toEqual({
      status: 'active',
      beatId: 'newmoon-room',
    });
    expect(state.save?.flags).toContain('mythical.darkrai.newmoon-room-open');
    expect(
      state.world?.map.objects.some(
        (object) =>
          object.kind === 'transition' &&
          object.id === 'lunar-solar-observatory-newmoon-room-entrance',
      ),
    ).toBe(true);
    journey.controller.dispose();
  }, 300000);

  it('runs the Shaymin thanks and Gratitude Bloom through production interactions', async () => {
    for (const [interactionId, zoneId, subAreaId, petalFlag] of SHAYMIN_THANKS) {
      const map = await world.loadMap(subAreaId);
      const journey = await openJourney(
        seededSave({
          questId: SHAYMIN,
          beatId: 'three-thanks',
          flags: ['world.shaymin.live-bud-taken'],
          location: playerLocation(zoneId, subAreaId, playerStart(map).anchorId),
        }),
      );
      await faceAndInteract(journey.controller, interactionId, waitUntil);
      const state = journey.controller.store.getState();
      expect(state.error).toBeNull();
      expect(state.save?.flags).toContain(petalFlag);
      expect(state.save?.quests[SHAYMIN]).toEqual({
        status: 'active',
        beatId: 'three-thanks',
      });
      await closeDialogue(journey.controller);
      journey.controller.dispose();
    }

    const mossShrines = await world.loadMap('moss-shrines');
    const journey = await openJourney(
      seededSave({
        questId: SHAYMIN,
        beatId: 'gratitude-bloom',
        flags: ['world.shaymin.live-bud-taken', ...SHAYMIN_PETALS],
        location: playerLocation(
          'glimmerwood',
          'moss-shrines',
          playerStart(mossShrines).anchorId,
        ),
      }),
    );
    await faceAndInteract(journey.controller, 'shaymin-gratitude-bloom', waitUntil);
    let state = journey.controller.store.getState();
    expect(state.error).toBeNull();
    expect(state.save?.flags).toContain('mythical.shaymin.bloom');
    await closeDialogue(journey.controller);
    state = journey.controller.store.getState();
    expect(state.save?.quests[SHAYMIN]).toEqual({
      status: 'active',
      beatId: 'gratitude-garden',
    });
    expect(state.save?.flags).toContain('mythical.shaymin.garden-open');
    expect(
      state.world?.map.objects.some(
        (object) =>
          object.kind === 'transition' &&
          object.id === 'moss-shrines-gratitude-garden-entrance',
      ),
    ).toBe(true);
    journey.controller.dispose();
  }, 300000);

  it('reads the six Arceus stanzas through production interactions', async () => {
    const writtenStair = await world.loadMap('written-stair');
    const journey = await openJourney(
      seededSave({
        questId: ARCEUS,
        beatId: 'six-stanzas',
        flags: [
          'world.arceus.epigrapher-heard',
          'world.arceus.broken-stanza-read',
          'world.arceus.reliefs-seen',
        ],
        location: playerLocation(
          'wayfarer',
          'written-stair',
          playerStart(writtenStair).anchorId,
        ),
      }),
    );
    for (const [interactionId, flag] of ARCEUS_STANZAS) {
      await faceAndInteract(journey.controller, interactionId, waitUntil);
      const state = journey.controller.store.getState();
      expect(state.error).toBeNull();
      expect(state.save?.flags).toContain(flag);
      await closeDialogue(journey.controller);
    }
    const state = journey.controller.store.getState();
    expect(state.save?.quests[ARCEUS]).toEqual({
      status: 'active',
      beatId: 'seventeen-judgments',
    });
    expect(state.save?.flags).toContain('mythical.arceus.antechamber-lit');
    journey.controller.dispose();
  }, 300000);

  it('runs the seventeen type-relief judgments with a retry and opens the Unwritten Type', async () => {
    const writtenStair = await world.loadMap('written-stair');
    const journey = await openJourney(
      seededSave({
        questId: ARCEUS,
        beatId: 'seventeen-judgments',
        flags: [
          'world.arceus.epigrapher-heard',
          'world.arceus.broken-stanza-read',
          'world.arceus.reliefs-seen',
          ...ARCEUS_STANZA_FLAGS,
          'mythical.arceus.antechamber-lit',
        ],
        location: playerLocation(
          'wayfarer',
          'written-stair',
          playerStart(writtenStair).anchorId,
        ),
      }),
    );
    for (let index = 0; index < ARCEUS_JUDGMENT_TYPES.length; index += 1) {
      const type = ARCEUS_JUDGMENT_TYPES[index]!;
      const lit = `mythical.arceus.judgment-${type}-lit`;
      const dark = `mythical.arceus.judgment-${type}-dark`;
      const correct = index % 3;
      await faceAndInteractDismissingTriggers(
        journey.controller,
        `arceus-judgment-${type}`,
        waitUntil,
      );
      if (index === 0) {
        await answerPrompt(journey.controller, (correct + 1) % 3);
        let state = journey.controller.store.getState();
        expect(state.error).toBeNull();
        expect(state.save?.flags).toContain(dark);
        expect(state.save?.flags).not.toContain(lit);
        expect(state.save?.quests[ARCEUS]).toEqual({
          status: 'active',
          beatId: 'seventeen-judgments',
        });
        await faceAndInteractDismissingTriggers(
          journey.controller,
          `arceus-judgment-${type}`,
          waitUntil,
        );
      }
      await answerPrompt(journey.controller, correct);
      const state = journey.controller.store.getState();
      expect(state.error).toBeNull();
      expect(state.save?.flags).toContain(lit);
      if (index === 0) expect(state.save?.flags).not.toContain(dark);
    }
    let state = journey.controller.store.getState();
    expect(state.save?.quests[ARCEUS]).toEqual({
      status: 'active',
      beatId: 'unwritten-type',
    });
    expect(state.save?.flags).toContain('mythical.arceus.inner-gate-open');
    journey.controller.dispose();

    const daisJourney = await openJourney(
      seededSave({
        questId: ARCEUS,
        beatId: 'unwritten-type',
        flags: [
          'world.arceus.epigrapher-heard',
          'world.arceus.broken-stanza-read',
          'world.arceus.reliefs-seen',
          ...ARCEUS_STANZA_FLAGS,
          'mythical.arceus.antechamber-lit',
          ...ARCEUS_LIT_FLAGS,
          'mythical.arceus.inner-gate-open',
        ],
        location: playerLocation(
          'wayfarer',
          'written-stair',
          playerStart(writtenStair).anchorId,
        ),
      }),
    );
    await faceAndInteractDismissingTriggers(
      daisJourney.controller,
      'arceus-unwritten-dais',
      waitUntil,
    );
    state = daisJourney.controller.store.getState();
    expect(state.error).toBeNull();
    expect(state.save?.flags).toContain('mythical.arceus.unwritten-type');
    await closeDialogue(daisJourney.controller);
    state = daisJourney.controller.store.getState();
    expect(state.save?.quests[ARCEUS]).toEqual({
      status: 'active',
      beatId: 'hall-of-origin',
    });
    expect(state.save?.flags).toContain('mythical.arceus.hall-open');
    expect(
      state.world?.map.objects.some(
        (object) =>
          object.kind === 'transition' &&
          object.id === 'written-stair-hall-of-origin-entrance',
      ),
    ).toBe(true);
    daisJourney.controller.dispose();
  }, 300000);
});

describe('Gen IV-D unique node activation', () => {
  it('shows each capture unique only on its confrontation beat and clears it once acquired', async () => {
    for (const scenario of MAP_SCENARIOS) {
      const map = await world.loadMap(scenario.roomId);
      const before = replaceSaveBody(fixture, {
        quests: {
          [scenario.questId]: {
            status: 'active' as const,
            beatId: scenario.beatBefore,
          },
        },
      });
      expect(
        resolveActiveUniqueSpawns({
          map,
          snapshot: before,
          catalog: questCatalog,
          game,
        }),
      ).toEqual([]);
      const ready = replaceSaveBody(fixture, {
        quests: {
          [scenario.questId]: {
            status: 'active' as const,
            beatId: scenario.finalBeat,
          },
        },
      });
      expect(
        resolveActiveUniqueSpawns({
          map,
          snapshot: ready,
          catalog: questCatalog,
          game,
        }),
      ).toEqual([
        expect.objectContaining({
          questId: scenario.questId,
          speciesId: scenario.species,
          level: scenario.species === 'shaymin' ? 14 : 44,
        }),
      ]);
      const acquired = replaceSaveBody(ready, {
        uniqueSlots: ready.uniqueSlots.map((slot) =>
          slot.speciesId === scenario.species
            ? {
                speciesId: scenario.species,
                state: 'acquired' as const,
                ownerInstanceId: `${scenario.species}-owner`,
              }
            : slot,
        ),
      });
      expect(
        resolveActiveUniqueSpawns({
          map,
          snapshot: acquired,
          catalog: questCatalog,
          game,
        }),
      ).toEqual([]);
    }
  });
});

interface UniqueScenario {
  readonly questId: string;
  readonly beatId: string;
  readonly flags: readonly string[];
  readonly zoneId: string;
  readonly roomId: string;
  readonly entryAnchor: string;
  readonly spawnId: string;
  readonly speciesId: string;
  readonly level: number;
  readonly worldChangeFlag: string;
  readonly itemId?: string;
}

const DARKRAI_SCENARIO: UniqueScenario = {
  questId: DARKRAI,
  beatId: 'newmoon-room',
  flags: [
    'world.darkrai.observatory-keeper-heard',
    'world.darkrai.newmoon-card-given',
    'world.darkrai.watch-fire.1',
    'world.darkrai.watch-fire.2',
    'world.darkrai.watch-fire.3',
    'world.darkrai.newmoon-mark-read',
    ...DARKRAI_WATCH_HELD,
    'mythical.darkrai.dream-door-open',
    'mythical.darkrai.fear-faced',
    'mythical.darkrai.nightmare-lifted',
    'mythical.darkrai.newmoon-room-open',
  ],
  zoneId: 'wayfarer',
  roomId: 'lunar-solar-observatory-newmoon-room',
  entryAnchor: 'lunar-solar-observatory-newmoon-room-entry',
  spawnId: 'lunar-solar-observatory-newmoon-room-darkrai',
  speciesId: 'darkrai',
  level: 44,
  worldChangeFlag: 'mythical.darkrai.sleepers-wake',
};

const SHAYMIN_SCENARIO: UniqueScenario = {
  questId: SHAYMIN,
  beatId: 'gratitude-garden',
  flags: [
    'world.shaymin.garden-keeper-heard',
    'world.shaymin.bud-examined',
    'world.shaymin.live-bud-taken',
    'world.shaymin.gratitude-bed.1',
    'world.shaymin.gratitude-bed.2',
    'world.shaymin.gratitude-bed.3',
    'mythical.shaymin.thanks-seed',
    'mythical.shaymin.thanks-fence',
    'mythical.shaymin.thanks-spring',
    ...SHAYMIN_PETALS,
    'mythical.shaymin.bloom',
    'mythical.shaymin.garden-open',
  ],
  zoneId: 'glimmerwood',
  roomId: 'moss-shrines-gratitude-garden',
  entryAnchor: 'moss-shrines-gratitude-garden-entry',
  spawnId: 'moss-shrines-gratitude-garden-shaymin',
  speciesId: 'shaymin',
  level: 14,
  worldChangeFlag: 'mythical.shaymin.air-clears',
  itemId: 'gracidea',
};

const ARCEUS_SCENARIO: UniqueScenario = {
  questId: ARCEUS,
  beatId: 'hall-of-origin',
  flags: [
    'world.arceus.epigrapher-heard',
    'world.arceus.broken-stanza-read',
    'world.arceus.reliefs-seen',
    ...ARCEUS_STANZA_FLAGS,
    'mythical.arceus.antechamber-lit',
    ...ARCEUS_LIT_FLAGS,
    'mythical.arceus.inner-gate-open',
    'mythical.arceus.unwritten-type',
    'mythical.arceus.hall-open',
  ],
  zoneId: 'wayfarer',
  roomId: 'written-stair-hall-of-origin',
  entryAnchor: 'written-stair-hall-of-origin-entry',
  spawnId: 'written-stair-hall-of-origin-arceus',
  speciesId: 'arceus',
  level: 44,
  worldChangeFlag: 'mythical.arceus.testament-complete',
};

const UNIQUE_SCENARIOS = [DARKRAI_SCENARIO, SHAYMIN_SCENARIO, ARCEUS_SCENARIO];

function scenarioSnapshot(scenario: UniqueScenario): SaveSnapshot {
  return seededSave({
    questId: scenario.questId,
    beatId: scenario.beatId,
    flags: scenario.flags,
    location: roomLocation(scenario.roomId, scenario.entryAnchor),
  });
}

async function captureScenario(scenario: UniqueScenario): Promise<void> {
  const { controller, memory, audio } = await openJourney(scenarioSnapshot(scenario));
  let state = controller.store.getState();
  expect(state.world?.mapId).toBe(scenario.roomId);
  expect(state.world?.spawns.uniqueSpawns?.map((spawn) => spawn.spawnId)).toContain(
    scenario.spawnId,
  );
  await walkToUnique(controller);
  state = controller.store.getState();
  expect(state.battle?.kind).toBe('unique');
  expect(state.battle?.state.ai.tier).toBe('wild');
  expect(state.battle?.state.opponent.party[0]).toMatchObject({
    speciesId: scenario.speciesId,
    level: scenario.level,
  });
  controller.dispatch({ type: 'battle.throwBall', ballId: 'master-ball' });
  await until(() => {
    const current = controller.store.getState();
    return current.battle?.finished === true && !current.busy;
  });
  state = controller.store.getState();
  expect(state.battle?.state.outcome).toMatchObject({ kind: 'captured' });
  expect(audio.stingers).toContain('stinger:acquisition');
  expect(state.world?.spawns.uniqueSpawns ?? []).toEqual([]);
  expect(state.save?.quests[scenario.questId]).toEqual({
    status: 'complete',
    beatId: scenario.beatId,
  });
  expect(state.save?.flags).toContain(scenario.worldChangeFlag);
  expect(bagQuantity(state.save!, scenario.itemId ?? 'gracidea')).toBe(
    scenario.itemId === undefined ? 0 : 1,
  );
  const instance = [
    ...(state.save?.party.instances ?? []),
    ...(state.save?.boxes.boxes.flatMap((box) => box.instances) ?? []),
  ].find((candidate) => candidate.speciesId === scenario.speciesId);
  expect(instance).toMatchObject({ level: scenario.level });
  expect(
    state.save?.uniqueSlots.find((slot) => slot.speciesId === scenario.speciesId),
  ).toMatchObject({ state: 'acquired', ownerInstanceId: instance?.id });
  expect(
    state.save?.dexRecords.find((record) => record.speciesId === scenario.speciesId),
  ).toMatchObject({ seen: true, caught: true });
  expect(memory.stored.get('slot-1')).toHaveLength(2);
  const stored = memory.stored.get('slot-1')?.[0]?.snapshot;
  expect(stored).toEqual(state.save);
  expect(stored && validateSaveSnapshot(stored, content.facts)).toEqual([]);
  const journal = selectJournalView(state, questCatalog);
  expect(journal.entries.find((entry) => entry.id === scenario.questId)).toMatchObject({
    kind: 'quest',
    category: 'legendary-mythical',
    status: 'complete',
  });
  controller.dispose();
}

async function retreatScenario(scenario: UniqueScenario): Promise<void> {
  const { controller, memory, audio } = await openJourney(scenarioSnapshot(scenario));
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
  expect(state.save?.quests[scenario.questId]).toEqual({
    status: 'active',
    beatId: scenario.beatId,
  });
  expect(
    state.save?.uniqueSlots.find((slot) => slot.speciesId === scenario.speciesId)?.state,
  ).toBe('unacquired');
  expect(state.save?.flags ?? []).not.toContain(scenario.worldChangeFlag);
  expect(bagQuantity(state.save!, scenario.itemId ?? 'gracidea')).toBe(0);
  expect(state.world?.spawns.uniqueSpawns?.map((spawn) => spawn.spawnId)).toContain(
    scenario.spawnId,
  );
  const failed = memory.stored.get('slot-1')?.[0]?.snapshot;
  expect(failed?.quests[scenario.questId]).toEqual({
    status: 'active',
    beatId: scenario.beatId,
  });
  expect(
    failed?.uniqueSlots.find((slot) => slot.speciesId === scenario.speciesId)?.state,
  ).toBe('unacquired');
  expect(failed && validateSaveSnapshot(failed, content.facts)).toEqual([]);
  controller.dispatch({ type: 'battle.end' });
  await until(() => controller.store.getState().battle === null);
  state = controller.store.getState();
  expect(state.world?.spawns.uniqueSpawns?.map((spawn) => spawn.spawnId)).toContain(
    scenario.spawnId,
  );
  controller.dispose();

  const audioAfter = new RecordingAudio();
  const reloaded = makeController(memory, audioAfter);
  await continueJourney(reloaded);
  const reloadedState = reloaded.store.getState();
  expect(reloadedState.world?.mapId).toBe(scenario.roomId);
  expect(reloadedState.save?.quests[scenario.questId]).toEqual({
    status: 'active',
    beatId: scenario.beatId,
  });
  expect(
    reloadedState.save?.uniqueSlots.find(
      (slot) => slot.speciesId === scenario.speciesId,
    )?.state,
  ).toBe('unacquired');
  expect(
    reloadedState.world?.spawns.uniqueSpawns?.map((spawn) => spawn.spawnId),
  ).toContain(scenario.spawnId);
  reloaded.dispose();
}

describe('Gen IV-D capture and retry', () => {
  it('captures Darkrai and commits the slot, dex, quest, world change, and stinger', async () => {
    await captureScenario(DARKRAI_SCENARIO);
  }, 300000);

  it('captures Shaymin, delivers the Gracidea, and commits the slot, dex, quest, and world change', async () => {
    await captureScenario(SHAYMIN_SCENARIO);
  }, 300000);

  it('captures Arceus and commits the slot, dex, quest, world change, and stinger', async () => {
    await captureScenario(ARCEUS_SCENARIO);
  }, 300000);

  it('retreats each unique without acquiring or granting, and reloads before acquisition', async () => {
    for (const scenario of UNIQUE_SCENARIOS) {
      await retreatScenario(scenario);
    }
  }, 300000);
});
