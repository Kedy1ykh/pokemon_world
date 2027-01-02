import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  calculateInstanceStats,
  experienceForLevel,
  isTileBlocked,
  releaseInstance,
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
  selectJournalView,
  type AppController,
  type AudioService,
  type DialogueCatalog,
  type QuestCatalog,
  type WorldCatalog,
} from '@pokeworld/application';
import { cleanupTempDirs } from './support/content-fixtures';
import {
  faceAndInteract,
  faceAndInteractDismissingTriggers,
  pathToAdjacent,
  tileBounds,
} from './support/world-navigation';
import {
  loadProductionSaveContent,
  type ProductionSaveContent,
} from './support/save-content';
import { SAVE_FIXTURE_PATH } from './support/save-fixture';
import {
  createMemorySaveService,
  type MemorySaveServiceHandle,
} from './support/memory-save-service';

const LANDORUS = 'legendary.landorus';
const KYUREM = 'legendary.kyurem';
const KELDEO = 'mythical.keldeo';
const FIXED_NOW = '2026-01-02T03:04:05.000Z';

interface MapScenario {
  readonly species: string;
  readonly lairMapId: string;
  readonly zoneId: string;
  readonly roomId: string;
  readonly roomName: string;
  readonly entranceId: string;
  readonly roomFlag: string;
  readonly entryAnchor: string;
  readonly exitSpawnId: string;
  readonly exitTransitionId: string;
  readonly uniqueSpawnId: string;
  readonly quietPropId: string;
  readonly finalFlag: string;
  readonly propIdsInLair: readonly string[];
  readonly reachGroups: readonly {
    readonly tile: { readonly tileX: number; readonly tileY: number };
    readonly propIds: readonly string[];
  }[];
}

const MAP_SCENARIOS: readonly MapScenario[] = [
  {
    species: 'landorus',
    lairMapId: 'old-barrow',
    zoneId: 'hearthplain',
    roomId: 'old-barrow-under-barrow',
    roomName: 'The Under-Barrow',
    entranceId: 'old-barrow-under-barrow-entrance',
    roomFlag: 'legendary.landorus.under-barrow-open',
    entryAnchor: 'under-barrow-entry',
    exitSpawnId: 'old-barrow-under-barrow-exit',
    exitTransitionId: 'under-barrow-exit',
    uniqueSpawnId: 'under-barrow-landorus',
    quietPropId: 'under-barrow-fields-flowered',
    finalFlag: 'legendary.landorus.fields-flowered',
    propIdsInLair: [
      'landorus-furrows',
      'landorus-cracked-stones',
      'landorus-almanac',
      'landorus-claimants',
      'landorus-boundary-orchard-old',
      'landorus-boundary-orchard-shifted',
      'landorus-boundary-terrace-old',
      'landorus-boundary-terrace-shifted',
      'landorus-boundary-barrow-old',
      'landorus-boundary-barrow-shifted',
      'landorus-furrow-wind',
      'landorus-furrow-bolt',
      'landorus-furrow-seed',
      'landorus-seed-bowl',
      'landorus-seed-bowl-filled',
      'landorus-fields-flowered',
    ],
    reachGroups: [
      {
        tile: { tileX: 34, tileY: 1 },
        propIds: [
          'landorus-furrows',
          'landorus-cracked-stones',
          'landorus-almanac',
          'landorus-claimants',
          'landorus-boundary-orchard-old',
          'landorus-boundary-orchard-shifted',
          'landorus-boundary-terrace-old',
          'landorus-boundary-terrace-shifted',
          'landorus-boundary-barrow-old',
          'landorus-boundary-barrow-shifted',
          'landorus-furrow-wind',
          'landorus-furrow-bolt',
          'landorus-furrow-seed',
          'landorus-seed-bowl',
          'landorus-seed-bowl-filled',
          'landorus-fields-flowered',
        ],
      },
    ],
  },
  {
    species: 'kyurem',
    lairMapId: 'meteor-field',
    zoneId: 'skyreach',
    roomId: 'meteor-field-unfilled-seat',
    roomName: 'The Unfilled Seat',
    entranceId: 'meteor-field-unfilled-seat-entrance',
    roomFlag: 'legendary.kyurem.inner-door-open',
    entryAnchor: 'unfilled-seat-entry',
    exitSpawnId: 'meteor-field-unfilled-seat-exit',
    exitTransitionId: 'unfilled-seat-exit',
    uniqueSpawnId: 'unfilled-seat-kyurem',
    quietPropId: 'unfilled-seat-quiet',
    finalFlag: 'legendary.kyurem.crater-settled',
    propIdsInLair: [
      'kyurem-star-iron-inscription',
      'kyurem-shed-shell-inscription',
      'kyurem-old-line',
      'kyurem-rim-star-iron',
      'kyurem-rim-living-crystal',
      'kyurem-wall-shed-scale',
      'kyurem-wall-false-shard',
      'kyurem-scale-star-iron',
      'kyurem-scale-shed-scale',
      'kyurem-scale-third-empty',
      'kyurem-scale-third-fill',
      'kyurem-crater-settled',
      'kyurem-watch-lamp-1',
      'kyurem-watch-lamp-2',
      'kyurem-watch-lamp-3',
    ],
    reachGroups: [
      {
        tile: { tileX: 2, tileY: 35 },
        propIds: [
          'kyurem-star-iron-inscription',
          'kyurem-shed-shell-inscription',
          'kyurem-old-line',
          'kyurem-rim-star-iron',
          'kyurem-rim-living-crystal',
          'kyurem-wall-shed-scale',
          'kyurem-wall-false-shard',
          'kyurem-scale-star-iron',
          'kyurem-scale-shed-scale',
          'kyurem-scale-third-empty',
          'kyurem-scale-third-fill',
          'kyurem-crater-settled',
        ],
      },
      {
        tile: { tileX: 43, tileY: 8 },
        propIds: [
          'kyurem-watch-lamp-1',
          'kyurem-watch-lamp-2',
          'kyurem-watch-lamp-3',
        ],
      },
    ],
  },
  {
    species: 'keldeo',
    lairMapId: 'tanglefall',
    zoneId: 'canopy',
    roomId: 'tanglefall-fourth-cut',
    roomName: 'The Fourth Cut',
    entranceId: 'tanglefall-fourth-cut-entrance',
    roomFlag: 'mythical.keldeo.fourth-cut-open',
    entryAnchor: 'fourth-cut-entry',
    exitSpawnId: 'tanglefall-fourth-cut-exit',
    exitTransitionId: 'fourth-cut-exit',
    uniqueSpawnId: 'fourth-cut-keldeo',
    quietPropId: 'fourth-cut-waters-clear',
    finalFlag: 'mythical.keldeo.falls-clear',
    propIdsInLair: [
      'keldeo-pledge-basin',
      'keldeo-four-cut-stone',
      'keldeo-pool-cobalion',
      'keldeo-pool-terrakion',
      'keldeo-pool-virizion',
      'keldeo-cup-cobalion',
      'keldeo-cup-terrakion',
      'keldeo-cup-virizion',
      'keldeo-fourth-cut',
      'keldeo-falls-clear',
    ],
    reachGroups: [
      {
        tile: { tileX: 50, tileY: 24 },
        propIds: [
          'keldeo-pledge-basin',
          'keldeo-four-cut-stone',
          'keldeo-pool-cobalion',
          'keldeo-pool-terrakion',
          'keldeo-pool-virizion',
          'keldeo-cup-cobalion',
          'keldeo-cup-terrakion',
          'keldeo-cup-virizion',
          'keldeo-fourth-cut',
          'keldeo-falls-clear',
        ],
      },
    ],
  },
];

interface RuntimeScenario {
  readonly species: string;
  readonly questId: string;
  readonly level: number;
  readonly finalBeat: string;
  readonly previousBeat: string;
  readonly roomFlag: string;
  readonly roomMapId: string;
  readonly uniqueSpawnId: string;
  readonly finalFlags: readonly string[];
  readonly grantsGlass: boolean;
  readonly location: LocationState;
}

const RUNTIME_SCENARIOS: readonly RuntimeScenario[] = [
  {
    species: 'landorus',
    questId: LANDORUS,
    level: 10,
    finalBeat: 'under-barrow',
    previousBeat: 'seed-bowl',
    roomFlag: 'legendary.landorus.under-barrow-open',
    roomMapId: 'old-barrow-under-barrow',
    uniqueSpawnId: 'under-barrow-landorus',
    finalFlags: ['legendary.landorus.fields-flowered'],
    grantsGlass: true,
    location: {
      zoneId: 'hearthplain',
      subAreaId: 'old-barrow-under-barrow',
      anchorId: 'under-barrow-entry',
    },
  },
  {
    species: 'kyurem',
    questId: KYUREM,
    level: 58,
    finalBeat: 'unfilled-seat-confrontation',
    previousBeat: 'cold-watch',
    roomFlag: 'legendary.kyurem.inner-door-open',
    roomMapId: 'meteor-field-unfilled-seat',
    uniqueSpawnId: 'unfilled-seat-kyurem',
    finalFlags: ['legendary.kyurem.crater-settled'],
    grantsGlass: false,
    location: {
      zoneId: 'skyreach',
      subAreaId: 'meteor-field-unfilled-seat',
      anchorId: 'unfilled-seat-entry',
    },
  },
  {
    species: 'keldeo',
    questId: KELDEO,
    level: 32,
    finalBeat: 'fourth-cut',
    previousBeat: 'fourth-lesson',
    roomFlag: 'mythical.keldeo.fourth-cut-open',
    roomMapId: 'tanglefall-fourth-cut',
    uniqueSpawnId: 'fourth-cut-keldeo',
    finalFlags: ['mythical.keldeo.falls-clear'],
    grantsGlass: false,
    location: {
      zoneId: 'canopy',
      subAreaId: 'tanglefall-fourth-cut',
      anchorId: 'fourth-cut-entry',
    },
  },
];

const FIXTURE = JSON.parse(
  readFileSync(SAVE_FIXTURE_PATH, 'utf8'),
) as SaveSnapshot;

let content: ProductionSaveContent;
let game: GameContent;
let world: WorldCatalog;
let quests: QuestCatalog;
let dialogue: DialogueCatalog;
let battleContent: BattleContent;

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

function seededSave(input: {
  readonly questId: string;
  readonly beatId: string;
  readonly flags: readonly string[];
  readonly location: LocationState;
  readonly bagItems?: readonly { readonly itemId: string; readonly quantity: number }[];
}): SaveSnapshot {
  const party = FIXTURE.party.instances.map((instance) => {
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
  return replaceSaveBody(FIXTURE, {
    party: { instances: party },
    location: input.location,
    quests: {
      [input.questId]: { status: 'active' as const, beatId: input.beatId },
    },
    flags: [...input.flags],
    bag: {
      items: [
        ...(input.bagItems ?? [{ itemId: 'master-ball', quantity: 1 }]),
      ],
      keyItems: [],
      tms: [],
    },
  });
}

function atLocation(location: LocationState): SaveSnapshot {
  return replaceSaveBody(FIXTURE, { location, quests: {}, flags: [] });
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

async function resumeJourney(
  memory: MemorySaveServiceHandle,
): Promise<Journey> {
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
  const path = pathToAdjacent(
    map,
    { tileX: start.tileX, tileY: start.tileY, facing: 'down' },
    tileBounds(map, target),
    spawnTilesOf(map),
  );
  expect(path.length).toBeGreaterThan(0);
}

function assertSpawnApproachable(
  map: RuntimeMapRecord,
  start: { readonly tileX: number; readonly tileY: number },
  spawnId: string,
): void {
  const spawn = map.spawns.find((candidate) => candidate.id === spawnId);
  if (spawn === undefined) throw new Error(`Unknown spawn ${spawnId}.`);
  expect(isTileBlocked(map, spawn.tileX, spawn.tileY)).toBe(false);
  const path = pathToAdjacent(
    map,
    { tileX: start.tileX, tileY: start.tileY, facing: 'down' },
    tileBounds(map, {
      x: spawn.tileX * 16,
      y: spawn.tileY * 16,
      width: 16,
      height: 16,
    }),
    spawnTilesOf(map),
  );
  expect(path.length).toBeGreaterThan(0);
}

async function walkToUnique(controller: AppController): Promise<void> {
  for (let step = 1; step <= 5; step += 1) {
    controller.dispatch({ type: 'world.step', direction: 'up' });
    await until(
      () => controller.store.getState().world?.player.tileY === 10 - step,
    );
  }
  controller.dispatch({ type: 'world.step', direction: 'up' });
  await until(() => controller.store.getState().battle !== null);
}

function revealGlassQuantity(snapshot: SaveSnapshot | null | undefined): number | undefined {
  return snapshot?.bag.items.find((stack) => stack.itemId === 'reveal-glass')
    ?.quantity;
}

describe('Gen V-C map wiring and reachability', () => {
  for (const scenario of MAP_SCENARIOS) {
    it(`gates ${scenario.roomName} and authors its confrontation room, lair props, and access`, async () => {
      const lair = await world.loadMap(scenario.lairMapId);
      const entrance = lair.objects.find(
        (object) => object.kind === 'transition' && object.id === scenario.entranceId,
      );
      expect(entrance).toMatchObject({
        kind: 'transition',
        trigger: 'enter',
        visibleWhenFlag: scenario.roomFlag,
        target: {
          zoneId: scenario.zoneId,
          subAreaId: scenario.roomId,
          anchorId: scenario.entryAnchor,
        },
      });
      if (entrance === undefined) throw new Error('The entrance must exist.');
      expect(lair.spawns).toContainEqual(
        expect.objectContaining({
          id: scenario.exitSpawnId,
          role: 'entry',
        }),
      );
      const entranceTile = {
        tileX: Math.floor(entrance.x / 16),
        tileY: Math.floor(entrance.y / 16),
      };
      const approach = {
        tileX: entranceTile.tileX,
        tileY: entranceTile.tileY + 1,
        facing: 'up' as const,
      };
      expect(stepPlayer(lair, approach, 'up', new Set()).transition).toBeNull();
      expect(
        stepPlayer(lair, approach, 'up', new Set([scenario.roomFlag])).transition
          ?.id,
      ).toBe(scenario.entranceId);

      const index = world.worldIndexByMapId[scenario.roomId];
      expect(index).toMatchObject({ fastTravel: 'disabled' });
      expect(index?.fastTravelReason).toContain(
        scenario.roomName.replace(/^The /, ''),
      );
      const room = await world.loadMap(scenario.roomId);
      expect(room).toMatchObject({
        id: scenario.roomId,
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
      expect(room.objects).toContainEqual(
        expect.objectContaining({
          kind: 'prop',
          id: scenario.quietPropId,
          visibleWhenFlag: scenario.finalFlag,
        }),
      );
      expect(
        room.objects.find(
          (object) =>
            object.kind === 'transition' &&
            object.id === scenario.exitTransitionId,
        ),
      ).toMatchObject({
        target: {
          zoneId: scenario.zoneId,
          subAreaId: scenario.lairMapId,
          anchorId: scenario.exitSpawnId,
        },
      });
      const entry = room.spawns.find((spawn) => spawn.role === 'entry');
      if (entry === undefined) throw new Error('The room needs an entry spawn.');
      expect(
        stepPlayer(
          room,
          { tileX: entry.tileX, tileY: entry.tileY, facing: 'up' },
          'down',
          new Set(),
        ).transition?.id,
      ).toBe(scenario.exitTransitionId);
      assertSpawnApproachable(room, entry, scenario.uniqueSpawnId);
      expect(room.objects.filter((object) => object.kind === 'light').length).toBeLessThanOrEqual(10);
      expect(lair.objects.filter((object) => object.kind === 'light').length).toBeLessThanOrEqual(10);

      for (const group of scenario.reachGroups) {
        for (const objectId of group.propIds) {
          assertPropReachable(lair, group.tile, objectId);
        }
      }
      expect(scenario.propIdsInLair.length).toBeGreaterThan(0);
    }, 180000);
  }
});

describe('Gen V-C runtime quest flow', () => {
  for (const lead of [
    {
      species: 'Landorus',
      questId: LANDORUS,
      worldFlag: 'world.landorus.warden-heard',
      leadBeat: 'hard-fields',
      npcObjectId: 'orris',
      scriptId: 'orris-talk-script',
      location: {
        zoneId: 'hearthplain',
        subAreaId: 'starter-town',
        anchorId: 'at-9-13',
      },
    },
    {
      species: 'Kyurem',
      questId: KYUREM,
      worldFlag: 'world.kyurem.star-reader-heard',
      leadBeat: 'crater-that-should-not-be',
      npcObjectId: 'nim',
      scriptId: 'nim-talk-script',
      location: {
        zoneId: 'skyreach',
        subAreaId: 'cloudspire-observatory',
        anchorId: 'at-24-15',
      },
    },
    {
      species: 'Keldeo',
      questId: KELDEO,
      worldFlag: 'world.keldeo.falls-warden-heard',
      leadBeat: 'dry-pledge',
      npcObjectId: 'thistle',
      scriptId: 'thistle-talk-script',
      location: {
        zoneId: 'canopy',
        subAreaId: 'terraced-camp',
        anchorId: 'at-20-17',
      },
    },
  ] as const) {
    it(`discovers ${lead.species} from its supporting-cast lead once and keeps the accepted talk script`, async () => {
      const { controller } = await openJourney(atLocation(lead.location));
      await faceAndInteract(controller, lead.npcObjectId);
      let state = controller.store.getState();
      expect(state.error).toBeNull();
      expect(state.save?.quests[lead.questId]).toEqual({
        status: 'active',
        beatId: lead.leadBeat,
      });
      expect(state.save?.flags).toContain(lead.worldFlag);
      expect(state.dialogue?.scriptId).toBe(lead.scriptId);
      await closeDialogue(controller);
      await faceAndInteract(controller, lead.npcObjectId);
      state = controller.store.getState();
      expect(state.save?.quests[lead.questId]).toEqual({
        status: 'active',
        beatId: lead.leadBeat,
      });
      await closeDialogue(controller);
      controller.dispose();
    }, 180000);
  }

  it('completes the Landorus lead from the field-shrine furrows, stones, and almanac', async () => {
    const { controller } = await openJourney(
      seededSave({
        questId: LANDORUS,
        beatId: 'hard-fields',
        flags: ['world.landorus.warden-heard'],
        location: {
          zoneId: 'hearthplain',
          subAreaId: 'old-barrow',
          anchorId: 'at-15-8',
        },
      }),
    );
    for (const [interactionId, flag] of [
      ['landorus-furrows', 'world.landorus.furrows-read'],
      ['landorus-cracked-stones', 'world.landorus.boundaries-read'],
      ['landorus-almanac', 'world.landorus.almanac-read'],
    ] as const) {
      await faceAndInteractDismissingTriggers(controller, interactionId);
      const state = controller.store.getState();
      expect(state.error).toBeNull();
      expect(state.save?.flags).toContain(flag);
      await closeDialogue(controller);
    }
    const state = controller.store.getState();
    expect(state.save?.quests[LANDORUS]).toEqual({
      status: 'active',
      beatId: 'cracked-boundaries',
    });
    controller.dispose();
  }, 180000);

  it('completes the Kyurem lead from the crater inscriptions', async () => {
    const { controller } = await openJourney(
      seededSave({
        questId: KYUREM,
        beatId: 'crater-that-should-not-be',
        flags: ['world.kyurem.star-reader-heard'],
        location: {
          zoneId: 'skyreach',
          subAreaId: 'meteor-field',
          anchorId: 'at-10-18',
        },
      }),
    );
    for (const [interactionId, flag] of [
      ['kyurem-star-iron-inscription', 'world.kyurem.star-iron-inscription-read'],
      ['kyurem-shed-shell-inscription', 'world.kyurem.shed-shell-inscription-read'],
      ['kyurem-old-line', 'world.kyurem.old-line-read'],
    ] as const) {
      await faceAndInteractDismissingTriggers(controller, interactionId);
      const state = controller.store.getState();
      expect(state.error).toBeNull();
      expect(state.save?.flags).toContain(flag);
      await closeDialogue(controller);
    }
    const state = controller.store.getState();
    expect(state.save?.quests[KYUREM]).toEqual({
      status: 'active',
      beatId: 'two-testaments',
    });
    controller.dispose();
  }, 180000);

  it('completes the Keldeo lead from the dry pledge basin and four-cut stone', async () => {
    const { controller } = await openJourney(
      seededSave({
        questId: KELDEO,
        beatId: 'dry-pledge',
        flags: ['world.keldeo.falls-warden-heard'],
        location: {
          zoneId: 'canopy',
          subAreaId: 'tanglefall',
          anchorId: 'at-18-18',
        },
      }),
    );
    for (const [interactionId, flag] of [
      ['keldeo-pledge-basin', 'world.keldeo.pledge-basin-dry'],
      ['keldeo-four-cut-stone', 'world.keldeo.four-cut-mark-read'],
    ] as const) {
      await faceAndInteractDismissingTriggers(controller, interactionId);
      const state = controller.store.getState();
      expect(state.error).toBeNull();
      expect(state.save?.flags).toContain(flag);
      await closeDialogue(controller);
    }
    const state = controller.store.getState();
    expect(state.save?.quests[KELDEO]).toEqual({
      status: 'active',
      beatId: 'three-teacher-pools',
    });
    controller.dispose();
  }, 180000);

  it('runs the Landorus boundaries, Tail\'s Furrow, and seed bowl through the shrine props', async () => {
    const { controller } = await openJourney(
      seededSave({
        questId: LANDORUS,
        beatId: 'cracked-boundaries',
        flags: [
          'world.landorus.warden-heard',
          'world.landorus.furrows-read',
          'world.landorus.boundaries-read',
          'world.landorus.almanac-read',
        ],
        location: {
          zoneId: 'hearthplain',
          subAreaId: 'old-barrow',
          anchorId: 'at-13-10',
        },
      }),
    );
    await faceAndInteractDismissingTriggers(controller, 'landorus-claimants');
    let state = controller.store.getState();
    expect(state.save?.flags).toContain('world.landorus.claimants-heard');
    await closeDialogue(controller);

    await faceAndInteractDismissingTriggers(controller, 'landorus-boundary-orchard-shifted');
    state = controller.store.getState();
    expect(state.save?.flags).toContain('legendary.landorus.boundary-orchard-unheld');
    expect(state.save?.flags).not.toContain('legendary.landorus.boundary-orchard-held');
    expect(state.dialogue?.variantId).not.toBe('held');
    await closeDialogue(controller);

    await faceAndInteractDismissingTriggers(controller, 'landorus-boundary-orchard-old');
    state = controller.store.getState();
    expect(state.save?.flags).toContain('legendary.landorus.boundary-orchard-held');
    expect(state.dialogue?.variantId).toBe('held');
    await closeDialogue(controller);

    await faceAndInteractDismissingTriggers(controller, 'landorus-boundary-terrace-old');
    await closeDialogue(controller);
    await faceAndInteractDismissingTriggers(controller, 'landorus-boundary-barrow-old');
    await closeDialogue(controller);
    state = controller.store.getState();
    expect(state.save?.quests[LANDORUS]).toEqual({
      status: 'active',
      beatId: 'tails-furrow',
    });

    await faceAndInteractDismissingTriggers(controller, 'landorus-furrow-bolt');
    state = controller.store.getState();
    expect(state.save?.flags).toContain('legendary.landorus.furrow-bolt-unheld');
    expect(state.save?.flags).not.toContain('legendary.landorus.furrow-bolt-held');
    expect(state.dialogue?.variantId).not.toBe('held');
    await closeDialogue(controller);

    for (const [interactionId, heldFlag] of [
      ['landorus-furrow-wind', 'legendary.landorus.furrow-wind-held'],
      ['landorus-furrow-bolt', 'legendary.landorus.furrow-bolt-held'],
      ['landorus-furrow-seed', 'legendary.landorus.furrow-seed-held'],
    ] as const) {
      await faceAndInteractDismissingTriggers(controller, interactionId);
      state = controller.store.getState();
      expect(state.save?.flags).toContain(heldFlag);
      expect(state.dialogue?.variantId).toBe('held');
      await closeDialogue(controller);
    }
    state = controller.store.getState();
    expect(state.save?.quests[LANDORUS]).toEqual({
      status: 'active',
      beatId: 'seed-bowl',
    });
    expect(state.save?.flags).toContain('legendary.landorus.field-shrine-awake');

    await faceAndInteractDismissingTriggers(controller, 'landorus-seed-bowl');
    state = controller.store.getState();
    expect(state.save?.flags).toContain('legendary.landorus.seed-bowl-filled');
    await closeDialogue(controller);
    state = controller.store.getState();
    expect(state.save?.quests[LANDORUS]).toEqual({
      status: 'active',
      beatId: 'under-barrow',
    });
    expect(state.save?.flags).toContain('legendary.landorus.under-barrow-open');
    expect(state.world?.spawns.uniqueSpawns ?? []).toEqual([]);
    controller.dispose();
  }, 180000);

  it('runs the Kyurem testaments and unfilled seat through the crater props', async () => {
    const { controller } = await openJourney(
      seededSave({
        questId: KYUREM,
        beatId: 'two-testaments',
        flags: [
          'world.kyurem.star-reader-heard',
          'world.kyurem.star-iron-inscription-read',
          'world.kyurem.shed-shell-inscription-read',
          'world.kyurem.old-line-read',
        ],
        location: {
          zoneId: 'skyreach',
          subAreaId: 'meteor-field',
          anchorId: 'at-10-19',
        },
      }),
    );
    await faceAndInteractDismissingTriggers(controller, 'kyurem-rim-living-crystal');
    let state = controller.store.getState();
    expect(state.save?.flags).toContain('legendary.kyurem.testament-star-iron-unheld');
    expect(state.save?.flags).not.toContain('legendary.kyurem.testament-star-iron-held');
    expect(state.dialogue?.variantId).not.toBe('held');
    await closeDialogue(controller);

    await faceAndInteractDismissingTriggers(controller, 'kyurem-rim-star-iron');
    state = controller.store.getState();
    expect(state.save?.flags).toContain('legendary.kyurem.testament-star-iron-held');
    expect(state.dialogue?.variantId).toBe('held');
    await closeDialogue(controller);

    await faceAndInteractDismissingTriggers(controller, 'kyurem-wall-false-shard');
    await closeDialogue(controller);
    await faceAndInteractDismissingTriggers(controller, 'kyurem-wall-shed-scale');
    await closeDialogue(controller);
    state = controller.store.getState();
    expect(state.save?.quests[KYUREM]).toEqual({
      status: 'active',
      beatId: 'unfilled-seat',
    });

    await faceAndInteractDismissingTriggers(controller, 'kyurem-scale-shed-scale');
    state = controller.store.getState();
    expect(state.save?.flags).toContain('legendary.kyurem.scale-shed-scale-unheld');
    expect(state.save?.flags).not.toContain('legendary.kyurem.scale-shed-scale-held');
    await closeDialogue(controller);

    await faceAndInteractDismissingTriggers(controller, 'kyurem-scale-star-iron');
    await closeDialogue(controller);
    await faceAndInteractDismissingTriggers(controller, 'kyurem-scale-shed-scale');
    await closeDialogue(controller);

    await faceAndInteractDismissingTriggers(controller, 'kyurem-scale-third-fill');
    state = controller.store.getState();
    expect(state.save?.flags).toContain('legendary.kyurem.scale-third-empty-unheld');
    expect(state.save?.flags).toContain('legendary.kyurem.scale-star-iron-unheld');
    expect(state.save?.flags).toContain('legendary.kyurem.scale-shed-scale-unheld');
    expect(state.save?.flags).not.toContain('legendary.kyurem.scale-star-iron-held');
    await closeDialogue(controller);

    for (const [interactionId, heldFlag] of [
      ['kyurem-scale-star-iron', 'legendary.kyurem.scale-star-iron-held'],
      ['kyurem-scale-shed-scale', 'legendary.kyurem.scale-shed-scale-held'],
      ['kyurem-scale-third-empty', 'legendary.kyurem.scale-third-empty-held'],
    ] as const) {
      await faceAndInteractDismissingTriggers(controller, interactionId);
      state = controller.store.getState();
      expect(state.save?.flags).toContain(heldFlag);
      await closeDialogue(controller);
    }
    state = controller.store.getState();
    expect(state.save?.quests[KYUREM]).toEqual({
      status: 'active',
      beatId: 'cold-watch',
    });
    controller.dispose();
  }, 180000);

  it('runs the Kyurem cold watch through the far-field watch-lamps', async () => {
    const { controller } = await openJourney(
      seededSave({
        questId: KYUREM,
        beatId: 'cold-watch',
        flags: [
          'legendary.kyurem.testament-star-iron-held',
          'legendary.kyurem.testament-shed-scale-held',
          'legendary.kyurem.scale-star-iron-held',
          'legendary.kyurem.scale-shed-scale-held',
          'legendary.kyurem.scale-third-empty-held',
        ],
        location: {
          zoneId: 'skyreach',
          subAreaId: 'meteor-field',
          anchorId: 'at-38-9',
        },
      }),
    );
    await faceAndInteractDismissingTriggers(controller, 'kyurem-watch-lamp-2');
    let state = controller.store.getState();
    expect(state.save?.flags).toContain('legendary.kyurem.watch-lamp-2-unheld');
    expect(state.save?.flags).not.toContain('legendary.kyurem.watch-lamp-2-held');
    await closeDialogue(controller);

    for (const [interactionId, heldFlag] of [
      ['kyurem-watch-lamp-1', 'legendary.kyurem.watch-lamp-1-held'],
      ['kyurem-watch-lamp-2', 'legendary.kyurem.watch-lamp-2-held'],
      ['kyurem-watch-lamp-3', 'legendary.kyurem.watch-lamp-3-held'],
    ] as const) {
      await faceAndInteractDismissingTriggers(controller, interactionId);
      state = controller.store.getState();
      expect(state.save?.flags).toContain(heldFlag);
      await closeDialogue(controller);
    }
    state = controller.store.getState();
    expect(state.save?.quests[KYUREM]).toEqual({
      status: 'active',
      beatId: 'unfilled-seat-confrontation',
    });
    expect(state.save?.flags).toContain('legendary.kyurem.inner-door-open');
    controller.dispose();
  }, 180000);

  it('runs the Keldeo teacher-pools and pledge basin through the falls props', async () => {
    const { controller } = await openJourney(
      seededSave({
        questId: KELDEO,
        beatId: 'three-teacher-pools',
        flags: [
          'world.keldeo.falls-warden-heard',
          'world.keldeo.pledge-basin-dry',
          'world.keldeo.four-cut-mark-read',
        ],
        location: {
          zoneId: 'canopy',
          subAreaId: 'tanglefall',
          anchorId: 'at-14-14',
        },
      }),
    );
    for (const [interactionId, poolFlag] of [
      ['keldeo-pool-cobalion', 'mythical.keldeo.pool-cobalion'],
      ['keldeo-pool-terrakion', 'mythical.keldeo.pool-terrakion'],
      ['keldeo-pool-virizion', 'mythical.keldeo.pool-virizion'],
    ] as const) {
      await faceAndInteractDismissingTriggers(controller, interactionId);
      let state = controller.store.getState();
      expect(state.save?.flags).toContain(poolFlag);
      await closeDialogue(controller);
    }
    let state = controller.store.getState();
    expect(state.save?.quests[KELDEO]).toEqual({
      status: 'active',
      beatId: 'pledge-basin',
    });

    await faceAndInteractDismissingTriggers(controller, 'keldeo-cup-terrakion');
    state = controller.store.getState();
    expect(state.save?.flags).toContain('mythical.keldeo.cup-terrakion-unheld');
    expect(state.save?.flags).not.toContain('mythical.keldeo.cup-terrakion-held');
    expect(state.dialogue?.variantId).not.toBe('held');
    await closeDialogue(controller);

    for (const [interactionId, heldFlag] of [
      ['keldeo-cup-cobalion', 'mythical.keldeo.cup-cobalion-held'],
      ['keldeo-cup-terrakion', 'mythical.keldeo.cup-terrakion-held'],
      ['keldeo-cup-virizion', 'mythical.keldeo.cup-virizion-held'],
    ] as const) {
      await faceAndInteractDismissingTriggers(controller, interactionId);
      state = controller.store.getState();
      expect(state.save?.flags).toContain(heldFlag);
      expect(state.dialogue?.variantId).toBe('held');
      await closeDialogue(controller);
    }
    state = controller.store.getState();
    expect(state.save?.quests[KELDEO]).toEqual({
      status: 'active',
      beatId: 'fourth-lesson',
    });
    controller.dispose();
  }, 180000);

  it('runs the Keldeo fourth lesson at the upper ledge and opens the Fourth Cut', async () => {
    const { controller } = await openJourney(
      seededSave({
        questId: KELDEO,
        beatId: 'fourth-lesson',
        flags: [
          'mythical.keldeo.pool-cobalion',
          'mythical.keldeo.pool-terrakion',
          'mythical.keldeo.pool-virizion',
          'mythical.keldeo.cup-cobalion-held',
          'mythical.keldeo.cup-terrakion-held',
          'mythical.keldeo.cup-virizion-held',
        ],
        location: {
          zoneId: 'canopy',
          subAreaId: 'tanglefall',
          anchorId: 'at-17-6',
        },
      }),
    );
    await faceAndInteractDismissingTriggers(controller, 'keldeo-fourth-cut');
    let state = controller.store.getState();
    expect(state.save?.flags).toContain('mythical.keldeo.fourth-lesson');
    await closeDialogue(controller);
    state = controller.store.getState();
    expect(state.save?.quests[KELDEO]).toEqual({
      status: 'active',
      beatId: 'fourth-cut',
    });
    expect(state.save?.flags).toContain('mythical.keldeo.fourth-cut-open');
    controller.dispose();
  }, 180000);

  for (const scenario of RUNTIME_SCENARIOS) {
    it(`keeps ${scenario.species} hidden until its confrontation beat`, async () => {
      const { controller } = await openJourney(
        seededSave({
          questId: scenario.questId,
          beatId: scenario.previousBeat,
          flags: [scenario.roomFlag],
          location: scenario.location,
        }),
      );
      expect(
        controller.store.getState().world?.spawns.uniqueSpawns ?? [],
      ).toEqual([]);
      controller.dispose();
    }, 180000);

    it(`captures the level-${scenario.level} ${scenario.species} and commits the slot, dex, quest, flags${scenario.grantsGlass ? ', Reveal Glass' : ''}, and stinger`, async () => {
      const snapshot = seededSave({
        questId: scenario.questId,
        beatId: scenario.finalBeat,
        flags: [scenario.roomFlag],
        location: scenario.location,
      });
      const { controller, memory, audio } = await openJourney(snapshot);
      let state = controller.store.getState();
      expect(state.world?.mapId).toBe(scenario.roomMapId);
      expect(state.world?.fastTravelDisabledReason).toBeTruthy();
      expect(
        state.world?.spawns.uniqueSpawns?.map((spawn) => spawn.spawnId),
      ).toContain(scenario.uniqueSpawnId);

      await walkToUnique(controller);
      state = controller.store.getState();
      expect(state.battle?.kind).toBe('unique');
      expect(state.battle?.state.ai.tier).toBe('wild');
      expect(state.battle?.state.opponent.party[0]).toMatchObject({
        speciesId: scenario.species,
        level: scenario.level,
      });
      expect(
        state.save?.dexRecords.find(
          (record) => record.speciesId === scenario.species,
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
      expect(state.save?.quests[scenario.questId]).toEqual({
        status: 'complete',
        beatId: scenario.finalBeat,
      });
      expect(state.save?.flags).toEqual(
        expect.arrayContaining([...scenario.finalFlags, scenario.roomFlag]),
      );
      expect(
        state.save?.bag.items.some((stack) => stack.itemId === 'master-ball'),
      ).toBe(false);
      if (scenario.grantsGlass) {
        expect(revealGlassQuantity(state.save)).toBe(1);
      } else {
        expect(revealGlassQuantity(state.save)).toBeUndefined();
      }
      const owned = [
        ...(state.save?.party.instances ?? []),
        ...(state.save?.boxes.boxes.flatMap((box) => box.instances) ?? []),
      ].find((instance) => instance.speciesId === scenario.species);
      expect(owned).toMatchObject({ level: scenario.level });
      expect(
        state.save?.uniqueSlots.find(
          (slot) => slot.speciesId === scenario.species,
        ),
      ).toMatchObject({ state: 'acquired', ownerInstanceId: owned?.id });
      expect(
        state.save?.dexRecords.find(
          (record) => record.speciesId === scenario.species,
        ),
      ).toMatchObject({ seen: true, caught: true });

      expect(memory.stored.get('slot-1')).toHaveLength(2);
      const stored = memory.stored.get('slot-1')?.[0]?.snapshot;
      expect(stored?.quests[scenario.questId]).toEqual({
        status: 'complete',
        beatId: scenario.finalBeat,
      });
      for (const flag of scenario.finalFlags) {
        expect(stored?.flags).toContain(flag);
      }
      expect(
        stored?.uniqueSlots.find(
          (slot) => slot.speciesId === scenario.species,
        )?.state,
      ).toBe('acquired');
      if (scenario.grantsGlass) {
        expect(revealGlassQuantity(stored)).toBe(1);
      }
      expect(stored && validateSaveSnapshot(stored, content.facts)).toEqual([]);
      expect(
        releaseInstance(stored!, owned!.id, content.facts),
      ).toMatchObject({ ok: false, reason: 'unique-cannot-release' });
      const journal = selectJournalView(state, quests);
      expect(
        journal.entries.find((entry) => entry.id === scenario.questId),
      ).toMatchObject({
        kind: 'quest',
        category: 'legendary-mythical',
        status: 'complete',
      });
      controller.dispose();
    }, 180000);

    it(`retreats the level-${scenario.level} ${scenario.species} without acquiring or granting, and reloads before acquisition`, async () => {
      const snapshot = seededSave({
        questId: scenario.questId,
        beatId: scenario.finalBeat,
        flags: [scenario.roomFlag],
        location: scenario.location,
      });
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
      expect(state.save?.quests[scenario.questId]).toEqual({
        status: 'active',
        beatId: scenario.finalBeat,
      });
      expect(
        state.save?.uniqueSlots.find(
          (slot) => slot.speciesId === scenario.species,
        )?.state,
      ).toBe('unacquired');
      for (const flag of scenario.finalFlags) {
        expect(state.save?.flags ?? []).not.toContain(flag);
      }
      if (scenario.grantsGlass) {
        expect(revealGlassQuantity(state.save)).toBeUndefined();
      }
      expect(
        state.world?.spawns.uniqueSpawns?.map((spawn) => spawn.spawnId),
      ).toContain(scenario.uniqueSpawnId);
      const failed = memory.stored.get('slot-1')?.[0]?.snapshot;
      expect(failed?.quests[scenario.questId]).toEqual({
        status: 'active',
        beatId: scenario.finalBeat,
      });
      expect(
        failed?.uniqueSlots.find(
          (slot) => slot.speciesId === scenario.species,
        )?.state,
      ).toBe('unacquired');
      if (scenario.grantsGlass) {
        expect(revealGlassQuantity(failed)).toBeUndefined();
      }
      expect(failed && validateSaveSnapshot(failed, content.facts)).toEqual([]);

      controller.dispatch({ type: 'battle.end' });
      await until(() => controller.store.getState().battle === null);
      state = controller.store.getState();
      expect(
        state.world?.spawns.uniqueSpawns?.map((spawn) => spawn.spawnId),
      ).toContain(scenario.uniqueSpawnId);
      controller.dispose();

      const reloaded = await resumeJourney(memory);
      const reloadedState = reloaded.controller.store.getState();
      expect(reloadedState.world?.mapId).toBe(scenario.roomMapId);
      expect(reloadedState.save?.quests[scenario.questId]).toEqual({
        status: 'active',
        beatId: scenario.finalBeat,
      });
      expect(
        reloadedState.save?.uniqueSlots.find(
          (slot) => slot.speciesId === scenario.species,
        )?.state,
      ).toBe('unacquired');
      expect(
        reloadedState.world?.spawns.uniqueSpawns?.map((spawn) => spawn.spawnId),
      ).toContain(scenario.uniqueSpawnId);
      reloaded.controller.dispose();
    }, 180000);
  }

  it('keeps the shared Reveal Glass at one when Landorus does not complete first', async () => {
    const scenario = RUNTIME_SCENARIOS.find(
      (candidate) => candidate.species === 'landorus',
    )!;
    const { controller, memory } = await openJourney(
      seededSave({
        questId: scenario.questId,
        beatId: scenario.finalBeat,
        flags: [scenario.roomFlag],
        location: scenario.location,
        bagItems: [
          { itemId: 'master-ball', quantity: 1 },
          { itemId: 'reveal-glass', quantity: 1 },
        ],
      }),
    );
    await walkToUnique(controller);
    controller.dispatch({ type: 'battle.throwBall', ballId: 'master-ball' });
    await until(() => {
      const current = controller.store.getState();
      return current.battle?.finished === true && !current.busy;
    });
    const state = controller.store.getState();
    expect(state.battle?.state.outcome).toMatchObject({ kind: 'captured' });
    expect(revealGlassQuantity(state.save)).toBe(1);
    expect(state.save?.quests[scenario.questId]).toEqual({
      status: 'complete',
      beatId: scenario.finalBeat,
    });
    expect(
      memory.stored.get('slot-1')?.[0]?.snapshot &&
        revealGlassQuantity(memory.stored.get('slot-1')?.[0]?.snapshot),
    ).toBe(1);
    controller.dispose();
  }, 180000);
});
