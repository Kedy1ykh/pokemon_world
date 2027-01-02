import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  calculateInstanceStats,
  createSaveExportEnvelope,
  experienceForLevel,
  isTileBlocked,
  parseSaveExport,
  releaseInstance,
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
  selectJournalView,
  type AppController,
  type AudioService,
  type DialogueCatalog,
  type QuestCatalog,
  type WorldCatalog,
} from '@pokeworld/application';
import {
  faceAndInteractDismissingTriggers,
  pathToAdjacent,
  tileBounds,
} from './support/world-navigation';
import { cleanupTempDirs } from './support/content-fixtures';
import {
  loadProductionSaveContent,
  type ProductionSaveContent,
} from './support/save-content';
import { SAVE_FIXTURE_PATH } from './support/save-fixture';
import {
  createMemorySaveService,
  type MemorySaveServiceHandle,
} from './support/memory-save-service';

const TORNADUS = 'legendary.tornadus';
const THUNDURUS = 'legendary.thundurus';
const RESHIRAM = 'legendary.reshiram';
const ZEKROM = 'legendary.zekrom';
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
  readonly entranceDirection: 'left' | 'right' | 'up' | 'down';
  readonly propIdsInLair: readonly string[];
  readonly extraMaps: readonly {
    readonly mapId: string;
    readonly propIds: readonly string[];
    readonly visibleProp?: string;
    readonly visibleFlag?: string;
  }[];
}

const MAP_SCENARIOS: readonly MapScenario[] = [
  {
    species: 'tornadus',
    lairMapId: 'aurora-spire',
    zoneId: 'frostveil',
    roomId: 'aurora-spire-eye-of-the-gale',
    roomName: 'The Eye of the Gale',
    entranceId: 'aurora-spire-eye-of-the-gale-entrance',
    roomFlag: 'legendary.tornadus.eye-open',
    entryAnchor: 'eye-of-the-gale-entry',
    exitSpawnId: 'aurora-spire-eye-of-the-gale-exit',
    exitTransitionId: 'eye-of-the-gale-exit',
    uniqueSpawnId: 'eye-of-the-gale-tornadus',
    quietPropId: 'eye-of-the-gale-quiet',
    finalFlag: 'legendary.tornadus.false-winter-lifted',
    entranceDirection: 'left',
    propIdsInLair: [
      'tornadus-wheel-thaw',
      'tornadus-wheel-sun',
      'tornadus-wheel-frost',
      'tornadus-gale-thaw',
      'tornadus-gale-sun',
      'tornadus-gale-frost',
      'tornadus-lock-thaw',
      'tornadus-lock-sun',
      'tornadus-lock-frost',
    ],
    extraMaps: [
      {
        mapId: 'old-barrow',
        propIds: ['tornadus-season-wheels', 'tornadus-shrine-mark'],
        visibleProp: 'tornadus-wind-vane-restored',
        visibleFlag: 'legendary.tornadus.wind-vane-restored',
      },
    ],
  },
  {
    species: 'thundurus',
    lairMapId: 'haunted-grove',
    zoneId: 'glimmerwood',
    roomId: 'haunted-grove-charred-heart',
    roomName: 'The Charred Heart',
    entranceId: 'haunted-grove-charred-heart-entrance',
    roomFlag: 'legendary.thundurus.charred-heart-open',
    entryAnchor: 'charred-heart-entry',
    exitSpawnId: 'haunted-grove-charred-heart-exit',
    exitTransitionId: 'charred-heart-exit',
    uniqueSpawnId: 'charred-heart-thundurus',
    quietPropId: 'charred-heart-quiet',
    finalFlag: 'legendary.thundurus.storm-cleared',
    entranceDirection: 'up',
    propIdsInLair: [
      'thundurus-scorch-rings',
      'thundurus-green-burn',
      'thundurus-mark-1',
      'thundurus-mark-2',
      'thundurus-mark-3',
      'thundurus-bolt-1',
      'thundurus-bolt-2',
      'thundurus-bolt-3',
    ],
    extraMaps: [
      {
        mapId: 'old-barrow',
        propIds: ['thundurus-ash-bowl'],
        visibleProp: 'thundurus-ash-bowl-filled',
        visibleFlag: 'legendary.thundurus.ash-bowl-filled',
      },
    ],
  },
  {
    species: 'reshiram',
    lairMapId: 'tombs',
    zoneId: 'wayfarer',
    roomId: 'tombs-hall-of-true-testimony',
    roomName: 'The Hall of True Testimony',
    entranceId: 'tombs-hall-of-true-testimony-entrance',
    roomFlag: 'legendary.reshiram.hall-open',
    entryAnchor: 'hall-of-true-testimony-entry',
    exitSpawnId: 'tombs-hall-of-true-testimony-exit',
    exitTransitionId: 'hall-of-true-testimony-exit',
    uniqueSpawnId: 'hall-of-true-testimony-reshiram',
    quietPropId: 'hall-of-true-testimony-quiet',
    finalFlag: 'legendary.reshiram.chronicle-whole',
    entranceDirection: 'left',
    propIdsInLair: [
      'reshiram-light-shard-niche',
      'reshiram-witness-stones',
      'reshiram-clue-banner',
      'reshiram-clue-seal',
      'reshiram-clue-tally',
      'reshiram-witness-stone-1',
      'reshiram-witness-stone-2',
      'reshiram-witness-stone-3',
      'reshiram-ring-1',
      'reshiram-ring-2',
      'reshiram-ring-3',
      'reshiram-niche-truth',
      'reshiram-niche-ideals',
    ],
    extraMaps: [],
  },
  {
    species: 'zekrom',
    lairMapId: 'steamheart',
    zoneId: 'cinderworks',
    roomId: 'steamheart-dark-dynamo',
    roomName: 'The Dark Dynamo',
    entranceId: 'steamheart-dark-dynamo-entrance',
    roomFlag: 'legendary.zekrom.dynamo-open',
    entryAnchor: 'dark-dynamo-entry',
    exitSpawnId: 'steamheart-dark-dynamo-exit',
    exitTransitionId: 'dark-dynamo-exit',
    uniqueSpawnId: 'dark-dynamo-zekrom',
    quietPropId: 'dark-dynamo-quiet',
    finalFlag: 'legendary.zekrom.district-lit',
    entranceDirection: 'right',
    propIdsInLair: [
      'zekrom-dark-shard-niche',
      'zekrom-substation-city-balanced',
      'zekrom-substation-city-greedy',
      'zekrom-substation-works-balanced',
      'zekrom-substation-works-greedy',
      'zekrom-substation-field-balanced',
      'zekrom-substation-field-greedy',
      'zekrom-route-1',
      'zekrom-route-2',
      'zekrom-route-3',
      'zekrom-dynamo-niche',
    ],
    extraMaps: [
      {
        mapId: 'industrial-town',
        propIds: [
          'zekrom-street-lamp-1',
          'zekrom-street-lamp-2',
          'zekrom-street-lamp-3',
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
    species: 'tornadus',
    questId: TORNADUS,
    level: 36,
    finalBeat: 'eye-of-the-gale',
    previousBeat: 'eyes-threshold',
    roomFlag: 'legendary.tornadus.eye-open',
    roomMapId: 'aurora-spire-eye-of-the-gale',
    uniqueSpawnId: 'eye-of-the-gale-tornadus',
    finalFlags: [
      'legendary.tornadus.false-winter-lifted',
      'legendary.tornadus.wind-vane-restored',
    ],
    grantsGlass: true,
    location: {
      zoneId: 'frostveil',
      subAreaId: 'aurora-spire-eye-of-the-gale',
      anchorId: 'eye-of-the-gale-entry',
    },
  },
  {
    species: 'thundurus',
    questId: THUNDURUS,
    level: 14,
    finalBeat: 'charred-heart',
    previousBeat: 'field-shrines-ash',
    roomFlag: 'legendary.thundurus.charred-heart-open',
    roomMapId: 'haunted-grove-charred-heart',
    uniqueSpawnId: 'charred-heart-thundurus',
    finalFlags: ['legendary.thundurus.storm-cleared'],
    grantsGlass: true,
    location: {
      zoneId: 'glimmerwood',
      subAreaId: 'haunted-grove-charred-heart',
      anchorId: 'charred-heart-entry',
    },
  },
  {
    species: 'reshiram',
    questId: RESHIRAM,
    level: 44,
    finalBeat: 'hall-of-true-testimony',
    previousBeat: 'light-shards-niche',
    roomFlag: 'legendary.reshiram.hall-open',
    roomMapId: 'tombs-hall-of-true-testimony',
    uniqueSpawnId: 'hall-of-true-testimony-reshiram',
    finalFlags: ['legendary.reshiram.chronicle-whole'],
    grantsGlass: false,
    location: {
      zoneId: 'wayfarer',
      subAreaId: 'tombs-hall-of-true-testimony',
      anchorId: 'hall-of-true-testimony-entry',
    },
  },
  {
    species: 'zekrom',
    questId: ZEKROM,
    level: 22,
    finalBeat: 'dark-dynamo',
    previousBeat: 'dark-shard',
    roomFlag: 'legendary.zekrom.dynamo-open',
    roomMapId: 'steamheart-dark-dynamo',
    uniqueSpawnId: 'dark-dynamo-zekrom',
    finalFlags: ['legendary.zekrom.district-lit'],
    grantsGlass: false,
    location: {
      zoneId: 'cinderworks',
      subAreaId: 'steamheart-dark-dynamo',
      anchorId: 'dark-dynamo-entry',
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

async function interact(
  controller: AppController,
  objectId: string,
): Promise<void> {
  await faceAndInteractDismissingTriggers(controller, objectId);
  expect(controller.store.getState().error).toBeNull();
  await closeDialogue(controller);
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

function spawnTilesOf(map: RuntimeMapRecord): Set<string> {
  return new Set(map.spawns.map((spawn) => `${spawn.tileX},${spawn.tileY}`));
}

function assertPropReachable(
  map: RuntimeMapRecord,
  starts: readonly { readonly tileX: number; readonly tileY: number }[],
  objectId: string,
): void {
  const target = map.objects.find((object) => object.id === objectId);
  if (target === undefined || target.kind === 'light') {
    throw new Error(`Unknown interactable map object ${objectId}.`);
  }
  const spawnTiles = spawnTilesOf(map);
  const bounds = tileBounds(map, target);
  let reachable = false;
  for (const start of starts) {
    try {
      const path = pathToAdjacent(
        map,
        { tileX: start.tileX, tileY: start.tileY, facing: 'down' },
        bounds,
        spawnTiles,
      );
      if (path.length > 0) {
        reachable = true;
        break;
      }
    } catch {
      // Try the next authored entrance into this map.
    }
  }
  expect(reachable).toBe(true);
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

describe('Gen V-B map wiring and reachability', () => {
  for (const scenario of MAP_SCENARIOS) {
    it(`gates ${scenario.roomName} and authors its confrontation room, lair props, and access`, async () => {
      const lair = await world.loadMap(scenario.lairMapId);
      expect(
        lair.objects.find(
          (object) =>
            object.kind === 'transition' && object.id === scenario.entranceId,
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
        expect.objectContaining({
          id: scenario.exitSpawnId,
          role: 'entry',
        }),
      );
      const exitSpawn = lair.spawns.find(
        (spawn) => spawn.id === scenario.exitSpawnId,
      );
      if (exitSpawn === undefined) {
        throw new Error(`Missing exit spawn ${scenario.exitSpawnId}.`);
      }
      const approach = {
        tileX: exitSpawn.tileX,
        tileY: exitSpawn.tileY,
        facing: exitSpawn.facing,
      };
      expect(
        stepPlayer(lair, approach, scenario.entranceDirection, new Set())
          .transition,
      ).toBeNull();
      expect(
        stepPlayer(
          lair,
          approach,
          scenario.entranceDirection,
          new Set([scenario.roomFlag]),
        ).transition?.id,
      ).toBe(scenario.entranceId);

      const index = world.worldIndexByMapId[scenario.roomId];
      expect(index).toMatchObject({ fastTravel: 'disabled' });
      expect(index?.fastTravelReason).toMatch(/fast travel is disabled/i);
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

      const lairStarts = lair.spawns.filter(
        (spawn) => spawn.role === 'player-start' || spawn.role === 'entry',
      );
      if (lairStarts.length === 0) {
        throw new Error(`${scenario.lairMapId} needs an authored start.`);
      }
      for (const objectId of scenario.propIdsInLair) {
        assertPropReachable(lair, lairStarts, objectId);
      }
      for (const extra of scenario.extraMaps) {
        const map = await world.loadMap(extra.mapId);
        const starts = map.spawns.filter(
          (spawn) => spawn.role === 'player-start' || spawn.role === 'entry',
        );
        if (starts.length === 0) {
          throw new Error(`${extra.mapId} needs an authored start.`);
        }
        for (const objectId of extra.propIds) {
          assertPropReachable(map, starts, objectId);
        }
        if (extra.visibleProp !== undefined) {
          expect(map.objects).toContainEqual(
            expect.objectContaining({
              kind: 'prop',
              id: extra.visibleProp,
              visibleWhenFlag: extra.visibleFlag,
            }),
          );
        }
      }
    }, 180000);
  }
});

const SOCIAL_LEADS = [
  {
    species: 'tornadus',
    questId: TORNADUS,
    leadBeat: 'wind-out-of-season',
    npcId: 'orris',
    flag: 'world.tornadus.warden-heard',
    location: {
      zoneId: 'hearthplain',
      subAreaId: 'starter-town',
      anchorId: 'at-9-13',
    },
  },
  {
    species: 'thundurus',
    questId: THUNDURUS,
    leadBeat: 'storm-that-stays',
    npcId: 'bracken',
    flag: 'world.thundurus.keeper-heard',
    location: {
      zoneId: 'glimmerwood',
      subAreaId: 'hollowheart',
      anchorId: 'at-11-12',
    },
  },
  {
    species: 'reshiram',
    questId: RESHIRAM,
    leadBeat: 'court-forgot-verdict',
    npcId: 'quill',
    flag: 'world.reshiram.epigrapher-heard',
    location: {
      zoneId: 'wayfarer',
      subAreaId: 'dig-camp',
      anchorId: 'at-12-13',
    },
  },
  {
    species: 'zekrom',
    questId: ZEKROM,
    leadBeat: 'dark-district',
    npcId: 'hollis',
    flag: 'world.zekrom.engineer-heard',
    location: {
      zoneId: 'cinderworks',
      subAreaId: 'industrial-town',
      anchorId: 'at-18-19',
    },
  },
] as const;

describe('Gen V-B runtime quest flow', () => {
  for (const lead of SOCIAL_LEADS) {
    it(`discovers ${lead.species} from ${lead.npcId} and keeps the accepted talk script`, async () => {
      const { controller } = await openJourney(atLocation(lead.location));
      await faceAndInteractDismissingTriggers(controller, lead.npcId);
      let state = controller.store.getState();
      expect(state.error).toBeNull();
      expect(state.dialogue).not.toBeNull();
      expect(state.save?.quests[lead.questId]).toEqual({
        status: 'active',
        beatId: lead.leadBeat,
      });
      expect(state.save?.flags).toContain(lead.flag);
      await closeDialogue(controller);
      await faceAndInteractDismissingTriggers(controller, lead.npcId);
      state = controller.store.getState();
      expect(state.error).toBeNull();
      expect(state.dialogue).not.toBeNull();
      expect(state.save?.quests[lead.questId]).toEqual({
        status: 'active',
        beatId: lead.leadBeat,
      });
      controller.dispose();
    }, 180000);
  }

  it('reads the Old Barrow field-shrine for the Tornadus lead', async () => {
    const { controller } = await openJourney(
      atLocation({
        zoneId: 'hearthplain',
        subAreaId: 'old-barrow',
        anchorId: 'at-15-9',
      }),
    );
    await interact(controller, 'tornadus-season-wheels');
    await interact(controller, 'tornadus-shrine-mark');
    const state = controller.store.getState();
    expect(state.save?.quests[TORNADUS]).toEqual({
      status: 'active',
      beatId: 'wind-out-of-season',
    });
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'world.tornadus.wheels-read',
        'world.tornadus.shrine-mark-read',
      ]),
    );
    controller.dispose();
  }, 180000);

  it('reads the three unlit street-lamps above the Zekrom district', async () => {
    const { controller } = await openJourney(
      atLocation({
        zoneId: 'cinderworks',
        subAreaId: 'industrial-town',
        anchorId: 'at-18-19',
      }),
    );
    await interact(controller, 'zekrom-street-lamp-1');
    await interact(controller, 'zekrom-street-lamp-2');
    await interact(controller, 'zekrom-street-lamp-3');
    const state = controller.store.getState();
    expect(state.save?.quests[ZEKROM]).toEqual({
      status: 'active',
      beatId: 'dark-district',
    });
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'world.zekrom.lamp-1-read',
        'world.zekrom.lamp-2-read',
        'world.zekrom.lamp-3-read',
      ]),
    );
    controller.dispose();
  }, 180000);

  it('runs the Tornadus season-wheels and the upper-spire Turning Gale and Eye locks through the handler', async () => {
    const lower = await openJourney(
      seededSave({
        questId: TORNADUS,
        beatId: 'three-season-wheels',
        flags: [],
        location: {
          zoneId: 'frostveil',
          subAreaId: 'aurora-spire',
          anchorId: 'aurora-spire-start',
        },
      }),
    );
    for (const interactionId of [
      'tornadus-wheel-thaw',
      'tornadus-wheel-sun',
      'tornadus-wheel-frost',
    ]) {
      await interact(lower.controller, interactionId);
    }
    let state = lower.controller.store.getState();
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'legendary.tornadus.wheel-thaw-turned',
        'legendary.tornadus.wheel-sun-turned',
        'legendary.tornadus.wheel-frost-turned',
      ]),
    );
    expect(state.save?.quests[TORNADUS]).toEqual({
      status: 'active',
      beatId: 'turning-gale',
    });
    lower.controller.dispose();

    const upper = await openJourney(
      seededSave({
        questId: TORNADUS,
        beatId: 'turning-gale',
        flags: [
          'legendary.tornadus.wheel-thaw-turned',
          'legendary.tornadus.wheel-sun-turned',
          'legendary.tornadus.wheel-frost-turned',
        ],
        location: {
          zoneId: 'frostveil',
          subAreaId: 'aurora-spire',
          anchorId: 'aurora-spire-upper-landing',
        },
      }),
    );
    const controller = upper.controller;
    await interact(controller, 'tornadus-gale-sun');
    state = controller.store.getState();
    expect(state.save?.flags).toContain('legendary.tornadus.gale-sun-unheld');
    expect(state.save?.flags).not.toContain('legendary.tornadus.gale-sun-held');
    expect(state.save?.quests[TORNADUS]).toEqual({
      status: 'active',
      beatId: 'turning-gale',
    });
    for (const interactionId of [
      'tornadus-gale-thaw',
      'tornadus-gale-sun',
      'tornadus-gale-frost',
    ]) {
      await interact(controller, interactionId);
    }
    state = controller.store.getState();
    expect(state.save?.quests[TORNADUS]).toEqual({
      status: 'active',
      beatId: 'eyes-threshold',
    });
    expect(state.save?.flags).toContain('legendary.tornadus.gale-turned');

    for (const interactionId of [
      'tornadus-lock-thaw',
      'tornadus-lock-sun',
      'tornadus-lock-frost',
    ]) {
      await interact(controller, interactionId);
    }
    state = controller.store.getState();
    expect(state.save?.quests[TORNADUS]).toEqual({
      status: 'active',
      beatId: 'eye-of-the-gale',
    });
    expect(state.save?.flags).toContain('legendary.tornadus.eye-open');
    controller.dispose();
  }, 180000);

  it('runs the Thundurus scorch-rings and Enriching Bolt through the handler', async () => {
    const { controller } = await openJourney(
      seededSave({
        questId: THUNDURUS,
        beatId: 'storm-that-stays',
        flags: ['world.thundurus.keeper-heard'],
        location: {
          zoneId: 'glimmerwood',
          subAreaId: 'haunted-grove',
          anchorId: 'haunted-grove-start',
        },
      }),
    );
    await interact(controller, 'thundurus-scorch-rings');
    await interact(controller, 'thundurus-green-burn');
    let state = controller.store.getState();
    expect(state.save?.quests[THUNDURUS]).toEqual({
      status: 'active',
      beatId: 'scorch-rings',
    });
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'world.thundurus.scorch-rings-read',
        'world.thundurus.green-burn-read',
      ]),
    );

    for (const interactionId of [
      'thundurus-mark-1',
      'thundurus-mark-2',
      'thundurus-mark-3',
    ]) {
      await interact(controller, interactionId);
    }
    state = controller.store.getState();
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'legendary.thundurus.dead-target-1',
        'legendary.thundurus.dead-target-2',
        'legendary.thundurus.dead-target-3',
      ]),
    );
    expect(state.save?.quests[THUNDURUS]).toEqual({
      status: 'active',
      beatId: 'enriching-bolt',
    });

    for (const interactionId of [
      'thundurus-bolt-1',
      'thundurus-bolt-2',
      'thundurus-bolt-3',
    ]) {
      await interact(controller, interactionId);
    }
    state = controller.store.getState();
    expect(state.save?.quests[THUNDURUS]).toEqual({
      status: 'active',
      beatId: 'field-shrines-ash',
    });
    expect(state.save?.flags).toContain(
      'legendary.thundurus.outer-seal-released',
    );
    controller.dispose();
  }, 180000);

  it('runs the Thundurus ash bowl at the Old Barrow field-shrine', async () => {
    const { controller } = await openJourney(
      seededSave({
        questId: THUNDURUS,
        beatId: 'field-shrines-ash',
        flags: [
          'legendary.thundurus.outer-seal-released',
          'world.thundurus.keeper-heard',
          'world.thundurus.scorch-rings-read',
          'world.thundurus.green-burn-read',
        ],
        location: {
          zoneId: 'hearthplain',
          subAreaId: 'old-barrow',
          anchorId: 'old-barrow-start',
        },
      }),
    );
    await interact(controller, 'thundurus-ash-bowl');
    const state = controller.store.getState();
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'legendary.thundurus.ash-bowl-filled',
        'legendary.thundurus.inner-seal-released',
        'legendary.thundurus.charred-heart-open',
      ]),
    );
    expect(state.save?.quests[THUNDURUS]).toEqual({
      status: 'active',
      beatId: 'charred-heart',
    });
    controller.dispose();
  }, 180000);

  it('runs the Reshiram testimonies, Ringing Testimony, and niche through the handlers', async () => {
    const { controller } = await openJourney(
      seededSave({
        questId: RESHIRAM,
        beatId: 'court-forgot-verdict',
        flags: ['world.reshiram.epigrapher-heard'],
        location: {
          zoneId: 'wayfarer',
          subAreaId: 'tombs',
          anchorId: 'tombs-start',
        },
      }),
    );
    await interact(controller, 'reshiram-light-shard-niche');
    await interact(controller, 'reshiram-witness-stones');
    let state = controller.store.getState();
    expect(state.save?.quests[RESHIRAM]).toEqual({
      status: 'active',
      beatId: 'three-testimonies',
    });
    for (const interactionId of [
      'reshiram-clue-banner',
      'reshiram-clue-seal',
      'reshiram-clue-tally',
    ]) {
      await interact(controller, interactionId);
    }
    for (const interactionId of [
      'reshiram-witness-stone-1',
      'reshiram-witness-stone-2',
      'reshiram-witness-stone-3',
    ]) {
      await interact(controller, interactionId);
    }
    state = controller.store.getState();
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'legendary.reshiram.testimony-1-held',
        'legendary.reshiram.testimony-2-held',
        'legendary.reshiram.testimony-3-held',
      ]),
    );
    expect(state.save?.quests[RESHIRAM]).toEqual({
      status: 'active',
      beatId: 'ringing-testimony',
    });

    await interact(controller, 'reshiram-ring-2');
    state = controller.store.getState();
    expect(state.save?.flags).toContain('legendary.reshiram.ring-2-unheld');
    expect(state.save?.flags).not.toContain('legendary.reshiram.ring-2-held');
    for (const interactionId of [
      'reshiram-ring-1',
      'reshiram-ring-2',
      'reshiram-ring-3',
    ]) {
      await interact(controller, interactionId);
    }
    state = controller.store.getState();
    expect(state.save?.quests[RESHIRAM]).toEqual({
      status: 'active',
      beatId: 'light-shards-niche',
    });
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'legendary.reshiram.light-shard-relit',
        'discovery.wayfarer-split-dragon-truth',
      ]),
    );

    await interact(controller, 'reshiram-niche-ideals');
    state = controller.store.getState();
    expect(state.save?.flags).toContain('legendary.reshiram.niche-reset');
    expect(state.save?.flags).not.toContain('legendary.reshiram.niche-set');
    await interact(controller, 'reshiram-niche-truth');
    state = controller.store.getState();
    expect(state.save?.quests[RESHIRAM]).toEqual({
      status: 'active',
      beatId: 'hall-of-true-testimony',
    });
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'legendary.reshiram.niche-set',
        'legendary.reshiram.hall-open',
      ]),
    );
    controller.dispose();
  }, 180000);

  it('runs the Zekrom substations, Unlit District, and dynamo niche through the handlers', async () => {
    const { controller } = await openJourney(
      seededSave({
        questId: ZEKROM,
        beatId: 'dark-district',
        flags: [
          'world.zekrom.engineer-heard',
          'world.zekrom.lamp-1-read',
          'world.zekrom.lamp-2-read',
          'world.zekrom.lamp-3-read',
        ],
        location: {
          zoneId: 'cinderworks',
          subAreaId: 'steamheart',
          anchorId: 'steamheart-start',
        },
      }),
    );
    await interact(controller, 'zekrom-dark-shard-niche');
    let state = controller.store.getState();
    expect(state.save?.quests[ZEKROM]).toEqual({
      status: 'active',
      beatId: 'three-substations',
    });

    await interact(controller, 'zekrom-substation-city-greedy');
    state = controller.store.getState();
    expect(state.save?.flags).toContain(
      'legendary.zekrom.substation-city-unbalanced',
    );
    await interact(controller, 'zekrom-substation-city-balanced');
    await interact(controller, 'zekrom-substation-works-balanced');
    await interact(controller, 'zekrom-substation-field-balanced');
    state = controller.store.getState();
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'legendary.zekrom.substation-city-balanced',
        'legendary.zekrom.substation-works-balanced',
        'legendary.zekrom.substation-field-balanced',
      ]),
    );
    expect(state.save?.quests[ZEKROM]).toEqual({
      status: 'active',
      beatId: 'unlit-district',
    });

    await interact(controller, 'zekrom-route-2');
    state = controller.store.getState();
    expect(state.save?.flags).toContain('legendary.zekrom.route-2-unheld');
    expect(state.save?.flags).not.toContain('legendary.zekrom.route-2-held');
    for (const interactionId of [
      'zekrom-route-1',
      'zekrom-route-2',
      'zekrom-route-3',
    ]) {
      await interact(controller, interactionId);
    }
    state = controller.store.getState();
    expect(state.save?.quests[ZEKROM]).toEqual({
      status: 'active',
      beatId: 'dark-shard',
    });
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'legendary.zekrom.streets-lit',
        'legendary.zekrom.field-lamp-steady',
      ]),
    );

    await interact(controller, 'zekrom-dynamo-niche');
    state = controller.store.getState();
    expect(state.save?.quests[ZEKROM]).toEqual({
      status: 'active',
      beatId: 'dark-dynamo',
    });
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'legendary.zekrom.niche-set',
        'legendary.zekrom.dynamo-open',
        'discovery.cinderworks-split-dragon-ideals',
      ]),
    );
    controller.dispose();
  }, 180000);

  it('keeps each unique hidden until its confrontation beat', async () => {
    for (const scenario of RUNTIME_SCENARIOS) {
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
    }
  }, 180000);

  for (const scenario of RUNTIME_SCENARIOS) {
    it(`captures the level-${scenario.level} ${scenario.species} and commits the slot, dex, quest, flags${scenario.grantsGlass ? ', Reveal Glass' : ''}, and stinger`, async () => {
      const { controller, memory, audio } = await openJourney(
        seededSave({
          questId: scenario.questId,
          beatId: scenario.finalBeat,
          flags: [scenario.roomFlag],
          location: scenario.location,
        }),
      );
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
        expect.arrayContaining([...scenario.finalFlags]),
      );
      expect(
        state.save?.bag.items.some(
          (stack) => stack.itemId === 'master-ball',
        ),
      ).toBe(false);
      const glass = state.save?.bag.items.find(
        (stack) => stack.itemId === 'reveal-glass',
      );
      expect(glass?.quantity ?? 0).toBe(scenario.grantsGlass ? 1 : 0);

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
      expect(stored?.flags).toEqual(
        expect.arrayContaining([...scenario.finalFlags]),
      );
      expect(
        stored?.bag.items.find((stack) => stack.itemId === 'reveal-glass')
          ?.quantity ?? 0,
      ).toBe(scenario.grantsGlass ? 1 : 0);
      expect(
        stored?.uniqueSlots.find(
          (slot) => slot.speciesId === scenario.species,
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
        expect(validateSaveSnapshot(parsed.snapshot, content.facts)).toEqual(
          [],
        );
      }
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
      const { controller, memory, audio } = await openJourney(
        seededSave({
          questId: scenario.questId,
          beatId: scenario.finalBeat,
          flags: [scenario.roomFlag],
          location: scenario.location,
        }),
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
      expect(
        state.save?.bag.items.some(
          (stack) => stack.itemId === 'reveal-glass',
        ),
      ).toBe(false);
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
        reloadedState.world?.spawns.uniqueSpawns?.map(
          (spawn) => spawn.spawnId,
        ),
      ).toContain(scenario.uniqueSpawnId);
      reloaded.controller.dispose();
    }, 180000);
  }

  it('keeps the shared Reveal Glass at one when a second Forces quest completes', async () => {
    const scenario = RUNTIME_SCENARIOS.find(
      (candidate) => candidate.species === 'thundurus',
    )!;
    const { controller } = await openJourney(
      seededSave({
        questId: THUNDURUS,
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
    expect(
      state.save?.bag.items.find((stack) => stack.itemId === 'reveal-glass')
        ?.quantity,
    ).toBe(1);
    expect(state.save?.quests[THUNDURUS]).toEqual({
      status: 'complete',
      beatId: scenario.finalBeat,
    });
    controller.dispose();
  }, 180000);
});
