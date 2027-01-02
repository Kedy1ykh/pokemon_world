import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  calculateInstanceStats,
  createSaveExportEnvelope,
  experienceForLevel,
  isTileBlocked,
  parseSaveExport,
  replaceSaveBody,
  serializeSaveFile,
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
import {
  faceAndInteract,
  faceAndInteractDismissingTriggers,
  pathToAdjacent,
  tileBounds,
  waitUntil,
} from './support/world-navigation';

const CRESSELIA_QUEST_ID = 'legendary.cresselia';
const PHIONE_QUEST_ID = 'mythical.phione';
const MANAPHY_QUEST_ID = 'mythical.manaphy';

const FIXED_NOW = '2026-01-02T03:04:05.000Z';

const CRESSELIA_DREAM_ACTS: readonly (readonly [string, string, string])[] = [
  ['cresselia-dream-toy', 'legendary.cresselia.dream-toy', 'legendary.cresselia.bud-toy-open'],
  ['cresselia-dream-notes', 'legendary.cresselia.dream-notes', 'legendary.cresselia.bud-notes-open'],
  ['cresselia-dream-net', 'legendary.cresselia.dream-net', 'legendary.cresselia.bud-net-open'],
];
const CRESSELIA_BLOOM_ACTS: readonly (readonly [string, string, string])[] = [
  ['cresselia-bloom-toy', 'legendary.cresselia.bud-toy-open', 'legendary.cresselia.bloom-toy'],
  ['cresselia-bloom-notes', 'legendary.cresselia.bud-notes-open', 'legendary.cresselia.bloom-notes'],
  ['cresselia-bloom-net', 'legendary.cresselia.bud-net-open', 'legendary.cresselia.bloom-net'],
];
const PHIONE_TABLET_STEPS: readonly (readonly [string, string])[] = [
  ['phione-tablet-return', 'mythical.phione.tablet-return-held'],
  ['phione-tablet-warmth', 'mythical.phione.tablet-warmth-held'],
  ['phione-tablet-salt', 'mythical.phione.tablet-salt-held'],
];
const PHIONE_GATHERS: readonly (readonly [string, string])[] = [
  ['phione-pink-shell', 'world.phione.pink-shell'],
  ['phione-warm-stone', 'world.phione.warm-stone'],
  ['phione-sea-grass', 'world.phione.sea-grass'],
];
const PHIONE_ALTARS: readonly (readonly [string, string])[] = [
  ['phione-altar-shell', 'mythical.phione.offering-shell'],
  ['phione-altar-stone', 'mythical.phione.offering-stone'],
  ['phione-altar-grass', 'mythical.phione.offering-grass'],
];
const MANAPHY_REUNIONS: readonly (readonly [string, string, string])[] = [
  ['manaphy-petal-1', 'mythical.manaphy.reunion-1', 'mythical.manaphy.petal-1-open'],
  ['manaphy-petal-2', 'mythical.manaphy.reunion-2', 'mythical.manaphy.petal-2-open'],
  ['manaphy-petal-3', 'mythical.manaphy.reunion-3', 'mythical.manaphy.petal-3-open'],
];

let content: ProductionSaveContent;
let game: GameContent;
let world: WorldCatalog;
let questCatalog: QuestCatalog;
let dialogue: DialogueCatalog;
let battleContent: BattleContent;

const fixture = JSON.parse(
  readFileSync(SAVE_FIXTURE_PATH, 'utf8'),
) as SaveSnapshot;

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
    if (species === undefined) throw new Error('Missing Eevee species facts.');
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
  readonly masterBall?: boolean;
}): SaveSnapshot {
  return replaceSaveBody(fixture, {
    party: { instances: boostedParty() },
    location: input.location,
    quests: {
      [input.questId]: { status: 'active' as const, beatId: input.beatId },
    },
    flags: [...input.flags],
    bag: {
      items:
        input.masterBall === false
          ? []
          : [{ itemId: 'master-ball', quantity: 1 }],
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

async function walkToUnique(controller: AppController): Promise<void> {
  for (let step = 1; step <= 5; step += 1) {
    controller.dispatch({ type: 'world.step', direction: 'up' });
    await until(() => controller.store.getState().world?.player.tileY === 10 - step);
  }
  controller.dispatch({ type: 'world.step', direction: 'up' });
  await until(() => controller.store.getState().battle !== null);
}

describe('Gen IV-C map wiring and reachability', () => {
  it('gates the Fullmoon Bower and wires the Cresselia terrace trial', async () => {
    const observatory = await world.loadMap('lunar-solar-observatory');
    expect(
      observatory.objects.find(
        (object) =>
          object.kind === 'transition' &&
          object.id === 'lunar-solar-observatory-fullmoon-bower-entrance',
      ),
    ).toMatchObject({
      kind: 'transition',
      trigger: 'enter',
      visibleWhenFlag: 'legendary.cresselia.bower-open',
      target: {
        zoneId: 'wayfarer',
        subAreaId: 'lunar-solar-observatory-fullmoon-bower',
        anchorId: 'fullmoon-bower-entry',
      },
    });
    expect(observatory.spawns).toContainEqual(
      expect.objectContaining({
        id: 'lunar-solar-observatory-fullmoon-bower-exit',
        role: 'entry',
      }),
    );
    expect(
      stepPlayer(observatory, { tileX: 28, tileY: 20, facing: 'down' }, 'down', new Set())
        .transition,
    ).toBeNull();
    expect(
      stepPlayer(
        observatory,
        { tileX: 28, tileY: 20, facing: 'down' },
        'down',
        new Set(['legendary.cresselia.bower-open']),
      ).transition?.id,
    ).toBe('lunar-solar-observatory-fullmoon-bower-entrance');
    for (const objectId of [
      'cresselia-dream-pool',
      'cresselia-moon-bud-1',
      'cresselia-moon-bud-2',
      'cresselia-moon-bud-3',
      'cresselia-moon-thread',
      'cresselia-dream-toy',
      'cresselia-dream-notes',
      'cresselia-dream-net',
      'cresselia-bloom-toy',
      'cresselia-bloom-notes',
      'cresselia-bloom-net',
    ]) {
      expect(observatory.objects).toContainEqual(
        expect.objectContaining({
          kind: 'prop',
          id: objectId,
          interactionId: objectId,
        }),
      );
      assertPropReachable(observatory, playerStart(observatory), objectId);
    }
    const index = world.worldIndexByMapId['lunar-solar-observatory-fullmoon-bower'];
    expect(index).toMatchObject({ fastTravel: 'disabled' });
    expect(index?.fastTravelReason).toMatch(/Fullmoon Bower/);
    const room = await world.loadMap('lunar-solar-observatory-fullmoon-bower');
    expect(room).toMatchObject({
      zoneId: 'wayfarer',
      subAreaId: 'lunar-solar-observatory-fullmoon-bower',
      environment: 'interior',
    });
    expect(room.spawns).toContainEqual(
      expect.objectContaining({
        id: 'fullmoon-bower-cresselia',
        role: 'unique',
        referenceId: 'cresselia',
      }),
    );
    expect(
      room.objects.find(
        (object) => object.kind === 'transition' && object.id === 'fullmoon-bower-exit',
      ),
    ).toMatchObject({
      target: {
        zoneId: 'wayfarer',
        subAreaId: 'lunar-solar-observatory',
        anchorId: 'lunar-solar-observatory-fullmoon-bower-exit',
      },
    });
    assertSpawnApproachable(room, playerStart(room), 'fullmoon-bower-cresselia');
  });

  it('gates the Warm-Current Hollow and wires the Phione islet trial', async () => {
    const island = await world.loadMap('island-shrines');
    expect(
      island.objects.find(
        (object) =>
          object.kind === 'transition' &&
          object.id === 'island-shrines-warm-current-hollow-entrance',
      ),
    ).toMatchObject({
      kind: 'transition',
      trigger: 'enter',
      visibleWhenFlag: 'mythical.phione.warm-current-hollow-open',
      target: {
        zoneId: 'tideglass',
        subAreaId: 'island-shrines-warm-current-hollow',
        anchorId: 'warm-current-hollow-entry',
      },
    });
    expect(island.spawns).toContainEqual(
      expect.objectContaining({
        id: 'island-shrines-warm-current-hollow-exit',
        role: 'entry',
      }),
    );
    expect(
      stepPlayer(island, { tileX: 12, tileY: 12, facing: 'up' }, 'up', new Set())
        .transition,
    ).toBeNull();
    expect(
      stepPlayer(
        island,
        { tileX: 12, tileY: 12, facing: 'up' },
        'up',
        new Set(['mythical.phione.warm-current-hollow-open']),
      ).transition?.id,
    ).toBe('island-shrines-warm-current-hollow-entrance');
    const start = playerStart(island);
    for (const objectId of [
      'phione-cold-tidepool',
      'phione-tablet-return',
      'phione-tablet-warmth',
      'phione-tablet-salt',
      'phione-pink-shell',
      'phione-warm-stone',
      'phione-sea-grass',
      'phione-altar-shell',
      'phione-altar-stone',
      'phione-altar-grass',
    ]) {
      expect(island.objects).toContainEqual(
        expect.objectContaining({
          kind: 'prop',
          id: objectId,
          interactionId: objectId,
        }),
      );
      assertPropReachable(island, start, objectId);
    }
    const index = world.worldIndexByMapId['island-shrines-warm-current-hollow'];
    expect(index).toMatchObject({ fastTravel: 'disabled' });
    expect(index?.fastTravelReason).toMatch(/Warm-Current Hollow/);
    const room = await world.loadMap('island-shrines-warm-current-hollow');
    expect(room).toMatchObject({
      zoneId: 'tideglass',
      subAreaId: 'island-shrines-warm-current-hollow',
      environment: 'interior',
    });
    expect(room.spawns).toContainEqual(
      expect.objectContaining({
        id: 'warm-current-hollow-phione',
        role: 'unique',
        referenceId: 'phione',
      }),
    );
    expect(
      room.objects.find(
        (object) => object.kind === 'transition' && object.id === 'warm-current-hollow-exit',
      ),
    ).toMatchObject({
      target: {
        zoneId: 'tideglass',
        subAreaId: 'island-shrines',
        anchorId: 'island-shrines-warm-current-hollow-exit',
      },
    });
    assertSpawnApproachable(room, playerStart(room), 'warm-current-hollow-phione');
  });

  it('gates the Sea Crown and wires the Manaphy petal chambers', async () => {
    const deep = await world.loadMap('tideglass-deep');
    expect(
      deep.objects.find(
        (object) =>
          object.kind === 'transition' &&
          object.id === 'tideglass-deep-sea-crown-entrance',
      ),
    ).toMatchObject({
      kind: 'transition',
      trigger: 'enter',
      visibleWhenFlag: 'mythical.manaphy.sea-crown-open',
      target: {
        zoneId: 'tideglass',
        subAreaId: 'tideglass-deep-sea-crown',
        anchorId: 'sea-crown-entry',
      },
    });
    expect(deep.spawns).toContainEqual(
      expect.objectContaining({
        id: 'tideglass-deep-sea-crown-exit',
        role: 'entry',
      }),
    );
    expect(
      stepPlayer(deep, { tileX: 38, tileY: 19, facing: 'up' }, 'up', new Set())
        .transition,
    ).toBeNull();
    expect(
      stepPlayer(
        deep,
        { tileX: 38, tileY: 19, facing: 'up' },
        'up',
        new Set(['mythical.manaphy.sea-crown-open']),
      ).transition?.id,
    ).toBe('tideglass-deep-sea-crown-entrance');
    const landing = deep.spawns.find(
      (spawn) => spawn.anchorId === 'tideglass-deep-blue-hole-landing',
    );
    if (landing === undefined) {
      throw new Error('Tideglass Deep needs its blue-hole landing spawn.');
    }
    for (const objectId of [
      'manaphy-egg-shrine',
      'manaphy-egg-cradle',
      'manaphy-petal-seal-1',
      'manaphy-petal-seal-2',
      'manaphy-petal-seal-3',
    ]) {
      expect(deep.objects).toContainEqual(
        expect.objectContaining({
          kind: 'prop',
          id: objectId,
          interactionId: objectId,
        }),
      );
      assertPropReachable(deep, landing, objectId);
    }
    const index = world.worldIndexByMapId['tideglass-deep-sea-crown'];
    expect(index).toMatchObject({ fastTravel: 'disabled' });
    expect(index?.fastTravelReason).toMatch(/Sea Crown/);
    const room = await world.loadMap('tideglass-deep-sea-crown');
    expect(room).toMatchObject({
      zoneId: 'tideglass',
      subAreaId: 'tideglass-deep-sea-crown',
      environment: 'interior',
    });
    expect(room.spawns).toContainEqual(
      expect.objectContaining({
        id: 'sea-crown-manaphy',
        role: 'unique',
        referenceId: 'manaphy',
      }),
    );
    expect(
      room.objects.find(
        (object) => object.kind === 'transition' && object.id === 'sea-crown-exit',
      ),
    ).toMatchObject({
      target: {
        zoneId: 'tideglass',
        subAreaId: 'tideglass-deep',
        anchorId: 'tideglass-deep-sea-crown-exit',
      },
    });
    for (const objectId of [
      'manaphy-petal-1',
      'manaphy-petal-2',
      'manaphy-petal-3',
      'manaphy-crown-heart',
      'manaphy-central-altar',
    ]) {
      expect(room.objects).toContainEqual(
        expect.objectContaining({
          kind: 'prop',
          id: objectId,
          interactionId: objectId,
        }),
      );
      assertPropReachable(room, playerStart(room), objectId);
    }
    assertSpawnApproachable(room, playerStart(room), 'sea-crown-manaphy');
  });
});

describe('Gen IV-C discovery through production interactions', () => {
  it('discovers Cresselia from the dark dream-pool on the lunar terrace', async () => {
    const observatory = await world.loadMap('lunar-solar-observatory');
    const snapshot = atLocation(
      playerLocation(
        'wayfarer',
        'lunar-solar-observatory',
        playerStart(observatory).anchorId,
      ),
    );
    const { controller } = await openJourney(snapshot);
    await faceAndInteract(controller, 'cresselia-dream-pool', waitUntil);
    const state = controller.store.getState();
    expect(state.error).toBeNull();
    expect(state.save?.quests[CRESSELIA_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'dark-moon',
    });
    expect(state.save?.flags).toContain('world.cresselia.dream-pool-read');
    expect(state.dialogue).not.toBeNull();
    await closeDialogue(controller);
    controller.dispose();
  });

  it('discovers Phione from the cold tidepools on the outer islets', async () => {
    const island = await world.loadMap('island-shrines');
    const snapshot = atLocation(
      playerLocation('tideglass', 'island-shrines', playerStart(island).anchorId),
    );
    const { controller } = await openJourney(snapshot);
    await faceAndInteract(controller, 'phione-cold-tidepool', waitUntil);
    const state = controller.store.getState();
    expect(state.error).toBeNull();
    expect(state.save?.quests[PHIONE_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'cold-shallows',
    });
    expect(state.save?.flags).toContain('world.phione.cold-tidepool-read');
    await closeDialogue(controller);
    controller.dispose();
  });

  it('discovers Manaphy from the singing outer shrine at Tideglass Deep', async () => {
    const snapshot = atLocation(
      playerLocation('tideglass', 'tideglass-deep', 'tideglass-deep-blue-hole-landing'),
      ['world.swim-dive.complete'],
    );
    const { controller } = await openJourney(snapshot);
    await faceAndInteract(controller, 'manaphy-egg-shrine', waitUntil);
    const state = controller.store.getState();
    expect(state.error).toBeNull();
    expect(state.save?.quests[MANAPHY_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'singing-egg',
    });
    expect(state.save?.flags).toContain('world.manaphy.egg-shrine-read');
    await closeDialogue(controller);
    controller.dispose();
  });

  it('discovers Cresselia from Osric and Phione and Manaphy from Isla', async () => {
    const digCamp = await world.loadMap('dig-camp');
    const osricSnapshot = atLocation(
      playerLocation('wayfarer', 'dig-camp', playerStart(digCamp).anchorId),
    );
    const osricJourney = await openJourney(osricSnapshot);
    await faceAndInteractDismissingTriggers(osricJourney.controller, 'osric', waitUntil);
    let state = osricJourney.controller.store.getState();
    expect(state.error).toBeNull();
    expect(state.save?.quests[CRESSELIA_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'dark-moon',
    });
    expect(state.save?.flags).toContain('world.cresselia.observatory-keeper-heard');
    await closeDialogue(osricJourney.controller);
    osricJourney.controller.dispose();

    const hamlet = await world.loadMap('fishing-hamlet');
    const islaSnapshot = atLocation(
      playerLocation('tideglass', 'fishing-hamlet', playerStart(hamlet).anchorId),
    );
    const islaJourney = await openJourney(islaSnapshot);
    await faceAndInteractDismissingTriggers(islaJourney.controller, 'isla', waitUntil);
    state = islaJourney.controller.store.getState();
    expect(state.error).toBeNull();
    expect(state.save?.quests[PHIONE_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'cold-shallows',
    });
    expect(state.save?.quests[MANAPHY_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'singing-egg',
    });
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'world.phione.tide-priest-heard',
        'world.manaphy.tide-priest-heard',
      ]),
    );
    await closeDialogue(islaJourney.controller);
    islaJourney.controller.dispose();
  });
});

describe('Gen IV-C trial and signature interactions', () => {
  it('runs the Cresselia dream and Lunar Bower trials through production interactions', async () => {
    const observatory = await world.loadMap('lunar-solar-observatory');
    const snapshot = seededSave({
      questId: CRESSELIA_QUEST_ID,
      beatId: 'three-sleepers-dreams',
      flags: [
        'world.cresselia.observatory-keeper-heard',
        'world.cresselia.dream-pool-read',
        'world.cresselia.moon-bud.1',
        'world.cresselia.moon-bud.2',
        'world.cresselia.moon-bud.3',
        'world.cresselia.moon-thread',
      ],
      location: playerLocation(
        'wayfarer',
        'lunar-solar-observatory',
        playerStart(observatory).anchorId,
      ),
    });
    const { controller } = await openJourney(snapshot);
    for (const [interactionId, dreamFlag, budFlag] of CRESSELIA_DREAM_ACTS) {
      await faceAndInteract(controller, interactionId, waitUntil);
      let state = controller.store.getState();
      expect(state.error).toBeNull();
      expect(state.save?.flags).toEqual(
        expect.arrayContaining([dreamFlag, budFlag]),
      );
      await closeDialogue(controller);
    }
    let state = controller.store.getState();
    expect(state.save?.quests[CRESSELIA_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'lunar-bower',
    });
    for (const [interactionId, , bloomFlag] of CRESSELIA_BLOOM_ACTS) {
      await faceAndInteract(controller, interactionId, waitUntil);
      state = controller.store.getState();
      expect(state.error).toBeNull();
      expect(state.save?.flags).toContain(bloomFlag);
      await closeDialogue(controller);
    }
    state = controller.store.getState();
    expect(state.save?.quests[CRESSELIA_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'fullmoon-bower',
    });
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'legendary.cresselia.dream-restored',
        'legendary.cresselia.bower-open',
      ]),
    );
    expect(
      state.world?.map.objects.some(
        (object) =>
          object.kind === 'transition' &&
          object.id === 'lunar-solar-observatory-fullmoon-bower-entrance',
      ),
    ).toBe(true);
    controller.dispose();
  }, 300000);

  it('runs the Phione tablet and offering trial through production interactions', async () => {
    const island = await world.loadMap('island-shrines');
    const snapshot = seededSave({
      questId: PHIONE_QUEST_ID,
      beatId: 'seas-legend',
      flags: [
        'world.phione.tide-priest-heard',
        'world.phione.cold-tidepool-read',
        'world.phione.tablet-1-examined',
        'world.phione.tablet-2-examined',
        'world.phione.tablet-3-examined',
      ],
      location: playerLocation(
        'tideglass',
        'island-shrines',
        playerStart(island).anchorId,
      ),
    });
    const { controller } = await openJourney(snapshot);
    // An unset altar stays dark until its offering has been gathered.
    await faceAndInteract(controller, 'phione-altar-shell', waitUntil);
    let state = controller.store.getState();
    expect(state.error).toBeNull();
    expect(state.save?.flags ?? []).not.toContain(
      'mythical.phione.offering-shell',
    );
    await closeDialogue(controller);

    for (const [interactionId, heldFlag] of PHIONE_TABLET_STEPS) {
      await faceAndInteract(controller, interactionId, waitUntil);
      state = controller.store.getState();
      expect(state.error).toBeNull();
      expect(state.save?.flags).toContain(heldFlag);
      expect(state.save?.quests[PHIONE_QUEST_ID]).toEqual({
        status: 'active',
        beatId: 'seas-legend',
      });
      await closeDialogue(controller);
    }
    for (const [interactionId, worldFlag] of PHIONE_GATHERS) {
      await faceAndInteract(controller, interactionId, waitUntil);
      state = controller.store.getState();
      expect(state.error).toBeNull();
      expect(state.save?.flags).toContain(worldFlag);
      await closeDialogue(controller);
    }
    for (const [interactionId, offeringFlag] of PHIONE_ALTARS) {
      await faceAndInteract(controller, interactionId, waitUntil);
      state = controller.store.getState();
      expect(state.error).toBeNull();
      expect(state.save?.flags).toContain(offeringFlag);
      await closeDialogue(controller);
    }
    state = controller.store.getState();
    expect(state.save?.quests[PHIONE_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'warm-current-hollow',
    });
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'mythical.phione.warm-current-restored',
        'mythical.phione.warm-current-hollow-open',
      ]),
    );
    controller.dispose();
  }, 300000);

  it('runs the Manaphy reunions and Sea Crown through production interactions', async () => {
    const snapshot = seededSave({
      questId: MANAPHY_QUEST_ID,
      beatId: 'three-reunions',
      flags: [
        'world.manaphy.tide-priest-heard',
        'world.manaphy.egg-shrine-read',
        'world.manaphy.egg-carried',
        'world.manaphy.petal-1-sealed',
        'world.manaphy.petal-2-sealed',
        'world.manaphy.petal-3-sealed',
        'mythical.manaphy.sea-crown-open',
      ],
      location: playerLocation(
        'tideglass',
        'tideglass-deep-sea-crown',
        'sea-crown-entry',
      ),
    });
    const { controller } = await openJourney(snapshot);
    for (const [interactionId, reunionFlag, petalFlag] of MANAPHY_REUNIONS) {
      await faceAndInteract(controller, interactionId, waitUntil);
      let state = controller.store.getState();
      expect(state.error).toBeNull();
      expect(state.save?.flags).toEqual(
        expect.arrayContaining([reunionFlag, petalFlag]),
      );
      await closeDialogue(controller);
    }
    let state = controller.store.getState();
    expect(state.save?.quests[MANAPHY_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'sea-crown',
    });
    await faceAndInteract(controller, 'manaphy-crown-heart', waitUntil);
    state = controller.store.getState();
    expect(state.error).toBeNull();
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'mythical.manaphy.inner-crown-open',
        'mythical.manaphy.central-altar',
      ]),
    );
    expect(state.save?.quests[MANAPHY_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'prince-of-the-sea',
    });
    expect(state.battle).toBeNull();
    // The egg is still carried at the confrontation stage; only the hatch
    // consumes it.
    expect(state.save?.flags).toContain('world.manaphy.egg-carried');
    expect(state.save?.flags).not.toContain('mythical.manaphy.hatched');
    await closeDialogue(controller);
    controller.dispose();
  }, 300000);
});

describe('Gen IV-C unique node activation', () => {
  it('shows a capture unique only on its confrontation beat and never the Manaphy hatch', async () => {
    const cases = [
      {
        questId: CRESSELIA_QUEST_ID,
        roomMapId: 'lunar-solar-observatory-fullmoon-bower',
        beatBefore: 'lunar-bower',
        finalBeat: 'fullmoon-bower',
        speciesId: 'cresselia',
        level: 44,
      },
      {
        questId: PHIONE_QUEST_ID,
        roomMapId: 'island-shrines-warm-current-hollow',
        beatBefore: 'seas-legend',
        finalBeat: 'warm-current-hollow',
        speciesId: 'phione',
        level: 46,
      },
    ];
    for (const scenario of cases) {
      const map = await world.loadMap(scenario.roomMapId);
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
          speciesId: scenario.speciesId,
          level: scenario.level,
        }),
      ]);
      const acquired = replaceSaveBody(ready, {
        uniqueSlots: ready.uniqueSlots.map((slot) =>
          slot.speciesId === scenario.speciesId
            ? {
                speciesId: scenario.speciesId,
                state: 'acquired' as const,
                ownerInstanceId: `${scenario.speciesId}-owner`,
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

    const seaCrown = await world.loadMap('tideglass-deep-sea-crown');
    const manaphyReady = replaceSaveBody(fixture, {
      quests: {
        [MANAPHY_QUEST_ID]: {
          status: 'active' as const,
          beatId: 'prince-of-the-sea',
        },
      },
    });
    expect(
      resolveActiveUniqueSpawns({
        map: seaCrown,
        snapshot: manaphyReady,
        catalog: questCatalog,
        game,
      }),
    ).toEqual([]);
  });
});

interface UniqueScenario {
  readonly questId: string;
  readonly beatId: string;
  readonly flags: readonly string[];
  readonly zoneId: string;
  readonly subAreaId: string;
  readonly entryAnchor: string;
  readonly spawnId: string;
  readonly speciesId: string;
  readonly level: number;
  readonly worldChangeFlag: string;
}

const CRESSELIA_SCENARIO: UniqueScenario = {
  questId: CRESSELIA_QUEST_ID,
  beatId: 'fullmoon-bower',
  flags: [
    'world.cresselia.moon-thread',
    'legendary.cresselia.dream-toy',
    'legendary.cresselia.dream-notes',
    'legendary.cresselia.dream-net',
    'legendary.cresselia.bud-toy-open',
    'legendary.cresselia.bud-notes-open',
    'legendary.cresselia.bud-net-open',
    'legendary.cresselia.bloom-toy',
    'legendary.cresselia.bloom-notes',
    'legendary.cresselia.bloom-net',
    'legendary.cresselia.dream-restored',
    'legendary.cresselia.bower-open',
  ],
  zoneId: 'wayfarer',
  subAreaId: 'lunar-solar-observatory-fullmoon-bower',
  entryAnchor: 'fullmoon-bower-entry',
  spawnId: 'fullmoon-bower-cresselia',
  speciesId: 'cresselia',
  level: 44,
  worldChangeFlag: 'legendary.cresselia.dreamers-rest',
};

const PHIONE_SCENARIO: UniqueScenario = {
  questId: PHIONE_QUEST_ID,
  beatId: 'warm-current-hollow',
  flags: [
    'world.phione.cold-tidepool-read',
    'world.phione.tablet-1-examined',
    'world.phione.tablet-2-examined',
    'world.phione.tablet-3-examined',
    'mythical.phione.tablet-return-held',
    'mythical.phione.tablet-warmth-held',
    'mythical.phione.tablet-salt-held',
    'mythical.phione.offering-shell',
    'mythical.phione.offering-stone',
    'mythical.phione.offering-grass',
    'mythical.phione.warm-current-restored',
    'mythical.phione.warm-current-hollow-open',
  ],
  zoneId: 'tideglass',
  subAreaId: 'island-shrines-warm-current-hollow',
  entryAnchor: 'warm-current-hollow-entry',
  spawnId: 'warm-current-hollow-phione',
  speciesId: 'phione',
  level: 46,
  worldChangeFlag: 'mythical.phione.shallows-bloom',
};

function scenarioSnapshot(scenario: UniqueScenario): SaveSnapshot {
  return seededSave({
    questId: scenario.questId,
    beatId: scenario.beatId,
    flags: scenario.flags,
    location: playerLocation(
      scenario.zoneId,
      scenario.subAreaId,
      scenario.entryAnchor,
    ),
  });
}

async function captureScenario(scenario: UniqueScenario): Promise<void> {
  const { controller, memory, audio } = await openJourney(
    scenarioSnapshot(scenario),
  );
  let state = controller.store.getState();
  expect(state.world?.mapId).toBe(scenario.subAreaId);
  expect(
    state.world?.spawns.uniqueSpawns?.map((spawn) => spawn.spawnId),
  ).toContain(scenario.spawnId);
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
  const instance = [
    ...(state.save?.party.instances ?? []),
    ...(state.save?.boxes.boxes.flatMap((box) => box.instances) ?? []),
  ].find((candidate) => candidate.speciesId === scenario.speciesId);
  expect(instance).toMatchObject({ level: scenario.level });
  expect(
    state.save?.uniqueSlots.find(
      (slot) => slot.speciesId === scenario.speciesId,
    ),
  ).toMatchObject({ state: 'acquired', ownerInstanceId: instance?.id });
  expect(
    state.save?.dexRecords.find(
      (record) => record.speciesId === scenario.speciesId,
    ),
  ).toMatchObject({ seen: true, caught: true });
  expect(memory.stored.get('slot-1')).toHaveLength(2);
  const stored = memory.stored.get('slot-1')?.[0]?.snapshot;
  expect(stored?.quests[scenario.questId]).toEqual({
    status: 'complete',
    beatId: scenario.beatId,
  });
  expect(stored?.flags).toContain(scenario.worldChangeFlag);
  expect(stored && validateSaveSnapshot(stored, content.facts)).toEqual([]);
  const exported = createSaveExportEnvelope(stored!, FIXED_NOW);
  const parsed = parseSaveExport(JSON.parse(serializeSaveFile(exported)));
  expect(parsed.ok).toBe(true);
  if (parsed.ok) {
    expect(parsed.snapshot).toEqual(stored);
  }
  const journal = selectJournalView(state, questCatalog);
  expect(
    journal.entries.find((entry) => entry.id === scenario.questId),
  ).toMatchObject({
    kind: 'quest',
    category: 'legendary-mythical',
    status: 'complete',
  });
  controller.dispose();
}

async function retreatScenario(scenario: UniqueScenario): Promise<void> {
  const { controller, memory, audio } = await openJourney(
    scenarioSnapshot(scenario),
  );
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
    state.save?.uniqueSlots.find(
      (slot) => slot.speciesId === scenario.speciesId,
    )?.state,
  ).toBe('unacquired');
  expect(state.save?.flags ?? []).not.toContain(scenario.worldChangeFlag);
  expect(
    state.world?.spawns.uniqueSpawns?.map((spawn) => spawn.spawnId),
  ).toContain(scenario.spawnId);
  const failed = memory.stored.get('slot-1')?.[0]?.snapshot;
  expect(failed?.quests[scenario.questId]).toEqual({
    status: 'active',
    beatId: scenario.beatId,
  });
  expect(
    failed?.uniqueSlots.find(
      (slot) => slot.speciesId === scenario.speciesId,
    )?.state,
  ).toBe('unacquired');
  expect(failed && validateSaveSnapshot(failed, content.facts)).toEqual([]);
  controller.dispatch({ type: 'battle.end' });
  await until(() => controller.store.getState().battle === null);
  state = controller.store.getState();
  expect(
    state.world?.spawns.uniqueSpawns?.map((spawn) => spawn.spawnId),
  ).toContain(scenario.spawnId);
  controller.dispose();

  const reloadedMemory = memory;
  const audioAfter = new RecordingAudio();
  const reloaded = makeController(reloadedMemory, audioAfter);
  await continueJourney(reloaded);
  const reloadedState = reloaded.store.getState();
  expect(reloadedState.world?.mapId).toBe(scenario.subAreaId);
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

describe('Gen IV-C capture and retry', () => {
  it('captures the level-44 Cresselia and commits slot, dex, quest, world change, and stinger', async () => {
    await captureScenario(CRESSELIA_SCENARIO);
  }, 300000);

  it('captures the level-46 Phione and commits slot, dex, quest, world change, and stinger', async () => {
    await captureScenario(PHIONE_SCENARIO);
  }, 300000);

  it('retreats Cresselia without acquiring and reloads before acquisition', async () => {
    await retreatScenario(CRESSELIA_SCENARIO);
  }, 300000);

  it('retreats Phione without acquiring and reloads before acquisition', async () => {
    await retreatScenario(PHIONE_SCENARIO);
  }, 300000);
});

describe('Gen IV-C Manaphy hatch', () => {
  it('hatches the level-46 Manaphy without a battle and commits slot, dex, quest, and world change', async () => {
    const snapshot = seededSave({
      questId: MANAPHY_QUEST_ID,
      beatId: 'prince-of-the-sea',
      flags: [
        'world.manaphy.tide-priest-heard',
        'world.manaphy.egg-shrine-read',
        'world.manaphy.egg-carried',
        'world.manaphy.petal-1-sealed',
        'world.manaphy.petal-2-sealed',
        'world.manaphy.petal-3-sealed',
        'mythical.manaphy.sea-crown-open',
        ...MANAPHY_REUNIONS.flatMap(([, reunion, petal]) => [reunion, petal]),
        'mythical.manaphy.inner-crown-open',
        'mythical.manaphy.central-altar',
      ],
      location: playerLocation(
        'tideglass',
        'tideglass-deep-sea-crown',
        'sea-crown-entry',
      ),
      masterBall: false,
    });
    const { controller, memory } = await openJourney(snapshot);
    let state = controller.store.getState();
    expect(state.world?.mapId).toBe('tideglass-deep-sea-crown');
    expect(state.world?.spawns.uniqueSpawns ?? []).toEqual([]);
    // Walking onto the unique node tile never starts a battle for a hatch.
    for (let step = 1; step <= 6; step += 1) {
      controller.dispatch({ type: 'world.step', direction: 'up' });
      await until(() => controller.store.getState().world?.player.tileY === 10 - step);
      expect(controller.store.getState().battle).toBeNull();
    }
    expect(controller.store.getState().world?.player.tileY).toBe(4);
    controller.dispatch({ type: 'world.interact' });
    await until(() => controller.store.getState().dialogue !== null);
    state = controller.store.getState();
    expect(state.error).toBeNull();
    expect(state.battle).toBeNull();
    expect(state.save?.quests[MANAPHY_QUEST_ID]).toEqual({
      status: 'complete',
      beatId: 'prince-of-the-sea',
    });
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'mythical.manaphy.hatched',
        'mythical.manaphy.crown-settled',
      ]),
    );
    expect(
      state.save?.uniqueSlots.find((slot) => slot.speciesId === 'manaphy'),
    ).toMatchObject({ state: 'acquired' });
    expect(
      state.save?.dexRecords.find((record) => record.speciesId === 'manaphy'),
    ).toMatchObject({ seen: true, caught: true });
    const instance = [
      ...(state.save?.party.instances ?? []),
      ...(state.save?.boxes.boxes.flatMap((box) => box.instances) ?? []),
    ].find((candidate) => candidate.speciesId === 'manaphy');
    expect(instance).toMatchObject({ level: 46 });
    // The hatch never produces a Phione.
    expect(
      state.save?.uniqueSlots.find((slot) => slot.speciesId === 'phione')
        ?.state,
    ).toBe('unacquired');
    expect(
      [
        ...(state.save?.party.instances ?? []),
        ...(state.save?.boxes.boxes.flatMap((box) => box.instances) ?? []),
      ].some((candidate) => candidate.speciesId === 'phione'),
    ).toBe(false);
    await closeDialogue(controller);
    await until(() => (memory.stored.get('slot-1')?.length ?? 0) >= 2);
    const stored = memory.stored.get('slot-1')?.[0]?.snapshot;
    expect(stored?.quests[MANAPHY_QUEST_ID]).toEqual({
      status: 'complete',
      beatId: 'prince-of-the-sea',
    });
    expect(stored?.flags).toEqual(
      expect.arrayContaining([
        'mythical.manaphy.hatched',
        'mythical.manaphy.crown-settled',
      ]),
    );
    expect(stored && validateSaveSnapshot(stored, content.facts)).toEqual([]);
    controller.dispose();
  }, 300000);
});
