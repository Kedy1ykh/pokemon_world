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
  useItemOnParty,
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
  selectDialogueView,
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

const OKIDOGI = 'legendary.okidogi';
const MUNKIDORI = 'legendary.munkidori';
const FEZANDIPITI = 'legendary.fezandipiti';
const OGERPON = 'legendary.ogerpon';
const FIXED_NOW = '2026-01-02T03:04:05.000Z';

const OGERPON_MASKS = [
  'wellspring-mask',
  'hearthflame-mask',
  'cornerstone-mask',
] as const;
const OGERPON_FORM_SWITCHES = [
  ['wellspring-mask', 'ogerpon-wellspring-mask'],
  ['hearthflame-mask', 'ogerpon-hearthflame-mask'],
  ['cornerstone-mask', 'ogerpon-cornerstone-mask'],
] as const;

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
  readonly roomPropIds: readonly string[];
  readonly extraMaps: readonly {
    readonly mapId: string;
    readonly propIds: readonly string[];
    readonly visibleProp?: string;
    readonly visibleFlag?: string;
  }[];
}

const MAP_SCENARIOS: readonly MapScenario[] = [
  {
    species: 'okidogi',
    lairMapId: 'academy-library',
    zoneId: 'harborline',
    roomId: 'academy-library-champion-barrow',
    roomName: "The Champion's Barrow",
    entranceId: 'academy-library-champion-barrow-entrance',
    roomFlag: 'legendary.okidogi.barrow-open',
    entryAnchor: 'champion-barrow-entry',
    exitSpawnId: 'academy-library-champion-barrow-exit',
    exitTransitionId: 'champion-barrow-exit',
    uniqueSpawnId: 'champion-barrow-okidogi',
    quietPropId: 'champion-barrow-true-record',
    finalFlag: 'legendary.okidogi.true-record-set',
    entranceDirection: 'left',
    propIdsInLair: [
      'okidogi-small-dog-echo',
      'okidogi-dog-bowl',
      'okidogi-heroes-yard',
    ],
    roomPropIds: [
      'okidogi-hero-mark-1',
      'okidogi-hero-mark-2',
      'okidogi-paw-print',
      'champion-barrow-sealed-niche',
    ],
    extraMaps: [
      {
        mapId: 'market-port',
        propIds: [
          'okidogi-statue-plinth',
          'okidogi-kindness-vow-post',
          'okidogi-vow-bone',
          'okidogi-vow-ribbon',
          'okidogi-vow-fire',
          'okidogi-true-record',
        ],
        visibleProp: 'okidogi-true-record',
        visibleFlag: 'legendary.okidogi.true-record-set',
      },
    ],
  },
  {
    species: 'munkidori',
    lairMapId: 'sewers-works',
    zoneId: 'harborline',
    roomId: 'sewers-works-fortune-well',
    roomName: 'The Fortune-Well',
    entranceId: 'sewers-works-fortune-well-entrance',
    roomFlag: 'legendary.munkidori.stair-open',
    entryAnchor: 'fortune-well-entry',
    exitSpawnId: 'sewers-works-fortune-well-exit',
    exitTransitionId: 'fortune-well-exit',
    uniqueSpawnId: 'fortune-well-munkidori',
    quietPropId: 'fortune-well-well-cleared',
    finalFlag: 'legendary.munkidori.well-cleared',
    entranceDirection: 'down',
    propIdsInLair: [
      'munkidori-well-rattle',
      'munkidori-forecast-success',
      'munkidori-forecast-safety',
      'munkidori-forecast-rival',
    ],
    roomPropIds: [
      'munkidori-mouth-1',
      'munkidori-mouth-2',
      'munkidori-mouth-3',
      'munkidori-answer-success',
      'munkidori-answer-safety',
      'munkidori-answer-rival',
      'fortune-well-sealed-niche',
    ],
    extraMaps: [
      {
        mapId: 'market-port',
        propIds: [
          'munkidori-predictions',
          'munkidori-predictions-stop',
          'harborline-fortune-tellers',
        ],
        visibleProp: 'munkidori-predictions-stop',
        visibleFlag: 'legendary.munkidori.predictions-stop',
      },
    ],
  },
  {
    species: 'fezandipiti',
    lairMapId: 'harborlight',
    zoneId: 'harborline',
    roomId: 'harborlight-reflecting-grotto',
    roomName: 'The Reflecting Grotto',
    entranceId: 'harborlight-reflecting-grotto-entrance',
    roomFlag: 'legendary.fezandipiti.mirror-path-open',
    entryAnchor: 'reflecting-grotto-entry',
    exitSpawnId: 'harborlight-reflecting-grotto-exit',
    exitTransitionId: 'reflecting-grotto-exit',
    uniqueSpawnId: 'reflecting-grotto-fezandipiti',
    quietPropId: 'reflecting-grotto-song-quiet',
    finalFlag: 'legendary.fezandipiti.song-quieted',
    entranceDirection: 'down',
    propIdsInLair: [
      'fezandipiti-grotto-tidepools',
      'fezandipiti-grotto-song',
      'fezandipiti-tidepool-1',
      'fezandipiti-tidepool-2',
      'fezandipiti-tidepool-3',
      'fezandipiti-echo-hole-1',
      'fezandipiti-echo-hole-2',
      'fezandipiti-echo-hole-3',
    ],
    roomPropIds: [
      'fezandipiti-mirror-1',
      'fezandipiti-mirror-2',
      'fezandipiti-mirror-3',
      'reflecting-grotto-sealed-niche',
    ],
    extraMaps: [
      {
        mapId: 'market-port',
        propIds: [
          'fezandipiti-contestants-restored',
          'harborline-robbed-contestant',
        ],
        visibleProp: 'fezandipiti-contestants-restored',
        visibleFlag: 'legendary.fezandipiti.charm-broken',
      },
    ],
  },
  {
    species: 'ogerpon',
    lairMapId: 'root-caves',
    zoneId: 'glimmerwood',
    roomId: 'root-caves-dreaded-den',
    roomName: 'The Dreaded Den',
    entranceId: 'root-caves-dreaded-den-entrance',
    roomFlag: 'legendary.ogerpon.den-door-open',
    entryAnchor: 'dreaded-den-entry',
    exitSpawnId: 'root-caves-dreaded-den-exit',
    exitTransitionId: 'dreaded-den-exit',
    uniqueSpawnId: 'dreaded-den-ogerpon',
    quietPropId: 'dreaded-den-roots-green',
    finalFlag: 'legendary.ogerpon.roots-green',
    entranceDirection: 'down',
    propIdsInLair: [],
    roomPropIds: [
      'ogerpon-stand-wellspring',
      'ogerpon-stand-hearthflame',
      'ogerpon-stand-cornerstone',
      'ogerpon-stand-teal',
    ],
    extraMaps: [
      {
        mapId: 'market-port',
        propIds: [
          'ogerpon-ogre-ballad',
          'ogerpon-mask-stand',
          'ogerpon-key-wellspring',
          'ogerpon-key-hearthflame',
          'ogerpon-key-cornerstone',
          'ogerpon-ballad-rewritten',
        ],
        visibleProp: 'ogerpon-ballad-rewritten',
        visibleFlag: 'legendary.ogerpon.true-history-rewritten',
      },
      {
        mapId: 'academy-library',
        propIds: [
          'ogerpon-niche-carving-cemetery',
          'ogerpon-niche-lock-cemetery',
        ],
      },
      {
        mapId: 'sewers-works',
        propIds: [
          'ogerpon-niche-carving-drowned-tier',
          'ogerpon-niche-lock-drowned-tier',
        ],
      },
      {
        mapId: 'harborlight',
        propIds: [
          'ogerpon-niche-carving-sea-caves',
          'ogerpon-niche-lock-sea-caves',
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
  readonly grantsMasks: boolean;
  readonly location: LocationState;
}

const RUNTIME_SCENARIOS: readonly RuntimeScenario[] = [
  {
    species: 'okidogi',
    questId: OKIDOGI,
    level: 18,
    finalBeat: 'champions-barrow',
    previousBeat: 'small-dogs-paw',
    roomFlag: 'legendary.okidogi.barrow-open',
    roomMapId: 'academy-library-champion-barrow',
    uniqueSpawnId: 'champion-barrow-okidogi',
    finalFlags: [
      'legendary.okidogi.true-record-set',
      'legendary.okidogi.small-dogs-return',
    ],
    grantsMasks: false,
    location: {
      zoneId: 'harborline',
      subAreaId: 'academy-library-champion-barrow',
      anchorId: 'champion-barrow-entry',
    },
  },
  {
    species: 'munkidori',
    questId: MUNKIDORI,
    level: 18,
    finalBeat: 'fortune-well',
    previousBeat: 'whispering-well',
    roomFlag: 'legendary.munkidori.stair-open',
    roomMapId: 'sewers-works-fortune-well',
    uniqueSpawnId: 'fortune-well-munkidori',
    finalFlags: [
      'legendary.munkidori.predictions-stop',
      'legendary.munkidori.well-cleared',
    ],
    grantsMasks: false,
    location: {
      zoneId: 'harborline',
      subAreaId: 'sewers-works-fortune-well',
      anchorId: 'fortune-well-entry',
    },
  },
  {
    species: 'fezandipiti',
    questId: FEZANDIPITI,
    level: 18,
    finalBeat: 'reflecting-grotto',
    previousBeat: 'flattering-glass',
    roomFlag: 'legendary.fezandipiti.mirror-path-open',
    roomMapId: 'harborlight-reflecting-grotto',
    uniqueSpawnId: 'reflecting-grotto-fezandipiti',
    finalFlags: [
      'legendary.fezandipiti.charm-broken',
      'legendary.fezandipiti.song-quieted',
    ],
    grantsMasks: false,
    location: {
      zoneId: 'harborline',
      subAreaId: 'harborlight-reflecting-grotto',
      anchorId: 'reflecting-grotto-entry',
    },
  },
  {
    species: 'ogerpon',
    questId: OGERPON,
    level: 14,
    finalBeat: 'dreaded-den',
    previousBeat: 'four-mask-ballad',
    roomFlag: 'legendary.ogerpon.den-door-open',
    roomMapId: 'root-caves-dreaded-den',
    uniqueSpawnId: 'dreaded-den-ogerpon',
    finalFlags: [
      'legendary.ogerpon.roots-green',
      'legendary.ogerpon.true-history-rewritten',
    ],
    grantsMasks: true,
    location: {
      zoneId: 'glimmerwood',
      subAreaId: 'root-caves-dreaded-den',
      anchorId: 'dreaded-den-entry',
    },
  },
];

interface TrialFlow {
  readonly species: string;
  readonly questId: string;
  readonly roomMapId: string;
  readonly roomFlag: string;
  readonly startBeat: string;
  readonly location: LocationState;
  readonly interactions: readonly string[];
  readonly heldFlags: readonly string[];
  readonly finalBeat: string;
  readonly uniqueSpawnId: string;
}

const TRIAL_FLOWS: readonly TrialFlow[] = [
  {
    species: 'okidogi',
    questId: OKIDOGI,
    roomMapId: 'academy-library-champion-barrow',
    roomFlag: 'legendary.okidogi.barrow-open',
    startBeat: 'small-dogs-paw',
    location: {
      zoneId: 'harborline',
      subAreaId: 'academy-library-champion-barrow',
      anchorId: 'champion-barrow-entry',
    },
    interactions: ['okidogi-paw-print'],
    heldFlags: ['legendary.okidogi.paw-held'],
    finalBeat: 'champions-barrow',
    uniqueSpawnId: 'champion-barrow-okidogi',
  },
  {
    species: 'munkidori',
    questId: MUNKIDORI,
    roomMapId: 'sewers-works-fortune-well',
    roomFlag: 'legendary.munkidori.stair-open',
    startBeat: 'whisper-gallery',
    location: {
      zoneId: 'harborline',
      subAreaId: 'sewers-works-fortune-well',
      anchorId: 'fortune-well-entry',
    },
    interactions: [
      'munkidori-mouth-1',
      'munkidori-mouth-2',
      'munkidori-mouth-3',
      'munkidori-answer-success',
      'munkidori-answer-safety',
      'munkidori-answer-rival',
    ],
    heldFlags: [
      'legendary.munkidori.mouth-1-held',
      'legendary.munkidori.mouth-2-held',
      'legendary.munkidori.mouth-3-held',
      'legendary.munkidori.answer-success-held',
      'legendary.munkidori.answer-safety-held',
      'legendary.munkidori.answer-rival-held',
    ],
    finalBeat: 'fortune-well',
    uniqueSpawnId: 'fortune-well-munkidori',
  },
  {
    species: 'fezandipiti',
    questId: FEZANDIPITI,
    roomMapId: 'harborlight-reflecting-grotto',
    roomFlag: 'legendary.fezandipiti.mirror-path-open',
    startBeat: 'flattering-glass',
    location: {
      zoneId: 'harborline',
      subAreaId: 'harborlight-reflecting-grotto',
      anchorId: 'reflecting-grotto-entry',
    },
    interactions: [
      'fezandipiti-mirror-1',
      'fezandipiti-mirror-2',
      'fezandipiti-mirror-3',
    ],
    heldFlags: [
      'legendary.fezandipiti.mirror-1-held',
      'legendary.fezandipiti.mirror-2-held',
      'legendary.fezandipiti.mirror-3-held',
    ],
    finalBeat: 'reflecting-grotto',
    uniqueSpawnId: 'reflecting-grotto-fezandipiti',
  },
  {
    species: 'ogerpon',
    questId: OGERPON,
    roomMapId: 'root-caves-dreaded-den',
    roomFlag: 'legendary.ogerpon.den-door-open',
    startBeat: 'four-mask-ballad',
    location: {
      zoneId: 'glimmerwood',
      subAreaId: 'root-caves-dreaded-den',
      anchorId: 'dreaded-den-entry',
    },
    interactions: [
      'ogerpon-stand-wellspring',
      'ogerpon-stand-hearthflame',
      'ogerpon-stand-cornerstone',
      'ogerpon-stand-teal',
    ],
    heldFlags: [
      'legendary.ogerpon.stand-wellspring-held',
      'legendary.ogerpon.stand-hearthflame-held',
      'legendary.ogerpon.stand-cornerstone-held',
      'legendary.ogerpon.stand-teal-held',
    ],
    finalBeat: 'dreaded-den',
    uniqueSpawnId: 'dreaded-den-ogerpon',
  },
];

const SOCIAL_LEADS = [
  {
    npcId: 'corwin',
    location: {
      zoneId: 'harborline',
      subAreaId: 'market-port',
      anchorId: 'at-20-17',
    },
    quests: [OKIDOGI, MUNKIDORI, FEZANDIPITI, OGERPON],
    flags: [
      'world.okidogi.heir-heard',
      'world.munkidori.heir-heard',
      'world.fezandipiti.heir-heard',
      'world.ogerpon.heir-heard',
    ],
  },
  {
    npcId: 'tilda',
    location: {
      zoneId: 'harborline',
      subAreaId: 'market-port',
      anchorId: 'at-20-17',
    },
    quests: [OKIDOGI],
    flags: ['world.okidogi.vow-keeper-heard'],
  },
  {
    npcId: 'harborline-fortune-tellers',
    location: {
      zoneId: 'harborline',
      subAreaId: 'market-port',
      anchorId: 'at-29-17',
    },
    quests: [MUNKIDORI],
    flags: ['world.munkidori.fortune-tellers-heard'],
  },
  {
    npcId: 'harborline-robbed-contestant',
    location: {
      zoneId: 'harborline',
      subAreaId: 'market-port',
      anchorId: 'at-27-17',
    },
    quests: [FEZANDIPITI],
    flags: ['world.fezandipiti.contestant-heard'],
  },
] as const;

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
  readonly bagItems?: readonly {
    readonly itemId: string;
    readonly quantity: number;
  }[];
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
  for (let guard = 0; guard < 40; guard += 1) {
    const state = controller.store.getState();
    if (state.dialogue === null) return;
    const view = selectDialogueView(state);
    if (view?.kind === 'prompt') {
      controller.dispatch({ type: 'dialogue.choose', optionIndex: 0 });
    } else {
      controller.dispatch({ type: 'dialogue.advance' });
    }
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

async function walkToUnique(
  controller: AppController,
  uniqueSpawnId: string,
): Promise<void> {
  const state = controller.store.getState();
  if (state.world === null) throw new Error('The world is not active.');
  const unique = (state.world.spawns.uniqueSpawns ?? []).find(
    (spawn) => spawn.spawnId === uniqueSpawnId,
  );
  if (unique === undefined) throw new Error(`Missing unique spawn ${uniqueSpawnId}.`);
  const map = state.world.map;
  const spawnTiles = new Set(
    state.world.spawns.spawns.map(
      (spawn) => `${spawn.tileX},${spawn.tileY}`,
    ),
  );
  for (const spawn of state.world.spawns.uniqueSpawns ?? []) {
    spawnTiles.add(`${spawn.tileX},${spawn.tileY}`);
  }
  const bounds = tileBounds(map, {
    x: unique.tileX * 16,
    y: unique.tileY * 16,
    width: 16,
    height: 16,
  });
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
  const facing = controller.store.getState().world!.player.facing;
  controller.dispatch({ type: 'world.step', direction: facing });
  await until(() => controller.store.getState().battle !== null);
}

function spawnTilesOf(map: RuntimeMapRecord): Set<string> {
  return new Set(
    map.spawns.map((spawn) => `${spawn.tileX},${spawn.tileY}`),
  );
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
  let reachable = false;
  for (const start of starts) {
    try {
      const path = pathToAdjacent(
        map,
        { tileX: start.tileX, tileY: start.tileY, facing: 'down' },
        tileBounds(map, target),
        spawnTiles,
      );
      if (path.length >= 0) {
        reachable = true;
        break;
      }
    } catch {
      // Try the next authored entrance into this map.
    }
  }
  expect(reachable, objectId).toBe(true);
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

describe('Gen IX-B map wiring and reachability', () => {
  for (const scenario of MAP_SCENARIOS) {
    it(`gates ${scenario.roomName} and authors its confrontation room, trial props, and access`, async () => {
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
      for (const objectId of scenario.roomPropIds) {
        assertPropReachable(room, [entry], objectId);
      }

      const lairStarts = [
        ...lair.spawns.filter(
          (spawn) => spawn.role === 'player-start' || spawn.role === 'entry',
        ),
      ];
      if (lairStarts.length === 0) {
        throw new Error(`${scenario.lairMapId} needs an authored start.`);
      }
      for (const objectId of scenario.propIdsInLair) {
        assertPropReachable(lair, lairStarts, objectId);
      }
      for (const extra of scenario.extraMaps) {
        const map = await world.loadMap(extra.mapId);
        const starts = [
          ...map.spawns.filter(
            (spawn) =>
              spawn.role === 'player-start' || spawn.role === 'entry',
          ),
        ];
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
      expect(
        room.objects.filter((object) => object.kind === 'light').length,
      ).toBeLessThanOrEqual(10);
    }, 180000);
  }
});

describe('Gen IX-B runtime quest flow', () => {
  for (const lead of SOCIAL_LEADS) {
    it(`discovers the quest thread from ${lead.npcId} through the accepted talk interaction`, async () => {
      const { controller } = await openJourney(atLocation(lead.location));
      await faceAndInteractDismissingTriggers(controller, lead.npcId);
      expect(controller.store.getState().dialogue).not.toBeNull();
      const state = controller.store.getState();
      for (const questId of lead.quests) {
        expect(state.save?.quests[questId]).toMatchObject({
          status: 'active',
        });
      }
      expect(state.save?.flags).toEqual(
        expect.arrayContaining([...lead.flags]),
      );
      await closeDialogue(controller);
      controller.dispose();
    }, 180000);
  }

  for (const flow of TRIAL_FLOWS) {
    it(`completes ${flow.species}'s in-room trial and reveals its unique only at the confrontation beat`, async () => {
      const { controller, memory } = await openJourney(
        seededSave({
          questId: flow.questId,
          beatId: flow.startBeat,
          flags: [flow.roomFlag],
          location: flow.location,
        }),
      );
      let state = controller.store.getState();
      expect(state.world?.mapId).toBe(flow.roomMapId);
      expect(
        state.world?.spawns.uniqueSpawns ?? [],
      ).toEqual([]);
      for (const interactionId of flow.interactions) {
        await interact(controller, interactionId);
      }
      state = controller.store.getState();
      expect(state.save?.flags).toEqual(
        expect.arrayContaining([...flow.heldFlags]),
      );
      expect(state.save?.quests[flow.questId]).toEqual({
        status: 'active',
        beatId: flow.finalBeat,
      });
      // Map spawns resolve on load; the room now loads on the confrontation
      // beat, so its unique node is active for the retry loop.
      await controller.flushAutosave();
      controller.dispose();

      const reloaded = await resumeJourney(memory);
      const reloadedState = reloaded.controller.store.getState();
      expect(reloadedState.world?.mapId).toBe(flow.roomMapId);
      expect(reloadedState.save?.quests[flow.questId]).toEqual({
        status: 'active',
        beatId: flow.finalBeat,
      });
      expect(
        reloadedState.world?.spawns.uniqueSpawns?.map(
          (spawn) => spawn.spawnId,
        ),
      ).toContain(flow.uniqueSpawnId);
      reloaded.controller.dispose();
    }, 180000);
  }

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
  }

  for (const scenario of RUNTIME_SCENARIOS) {
    it(`captures the level-${scenario.level} ${scenario.species} and commits the slot, dex, quest, flags${scenario.grantsMasks ? ', masks, forms' : ''}, and stinger`, async () => {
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

      await walkToUnique(controller, scenario.uniqueSpawnId);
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
      for (const mask of OGERPON_MASKS) {
        expect(
          state.save?.bag.items.find((stack) => stack.itemId === mask)
            ?.quantity ?? 0,
        ).toBe(scenario.grantsMasks ? 1 : 0);
      }

      const owned = [
        ...(state.save?.party.instances ?? []),
        ...(state.save?.boxes.boxes.flatMap((box) => box.instances) ?? []),
      ].find((instance) => instance.speciesId === scenario.species);
      expect(owned).toMatchObject({ level: scenario.level });
      if (scenario.species === 'ogerpon') {
        expect(owned?.formKey).toBe('ogerpon');
      }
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
      for (const mask of OGERPON_MASKS) {
        expect(
          stored?.bag.items.find((stack) => stack.itemId === mask)?.quantity ??
            0,
        ).toBe(scenario.grantsMasks ? 1 : 0);
      }
      expect(
        stored?.uniqueSlots.find(
          (slot) => slot.speciesId === scenario.species,
        )?.state,
      ).toBe('acquired');
      expect(stored && validateSaveSnapshot(stored, content.facts)).toEqual([]);
      expect(
        releaseInstance(stored!, owned!.id, content.facts),
      ).toMatchObject({ ok: false, reason: 'unique-cannot-release' });
      if (scenario.species === 'ogerpon') {
        let switched = stored!;
        for (const [itemId, formKey] of OGERPON_FORM_SWITCHES) {
          const outcome = useItemOnParty(
            switched,
            itemId,
            { instanceId: owned!.id, formKey },
            game.progression,
          );
          expect(outcome.ok).toBe(true);
          if (!outcome.ok) break;
          switched = outcome.snapshot;
          const switchedInstance = [
            ...switched.party.instances,
            ...switched.boxes.boxes.flatMap((box) => box.instances),
          ].find((instance) => instance.id === owned!.id);
          expect(switchedInstance?.formKey).toBe(formKey);
          expect(
            switched.bag.items.filter((stack) => stack.itemId === itemId),
          ).toEqual([{ itemId, quantity: 1 }]);
          expect(
            switched.dexRecords.find(
              (record) => record.speciesId === 'ogerpon',
            )?.obtainedVariantFlags,
          ).toContain(formKey);
          expect(
            validateSaveSnapshot(switched, content.facts),
          ).toEqual([]);
        }
      }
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
      const { controller, memory } = await openJourney(
        seededSave({
          questId: scenario.questId,
          beatId: scenario.finalBeat,
          flags: [scenario.roomFlag],
          location: scenario.location,
        }),
      );
      await walkToUnique(controller, scenario.uniqueSpawnId);
      controller.dispatch({ type: 'battle.run' });
      await until(() => {
        const current = controller.store.getState();
        return current.battle?.finished === true && !current.busy;
      });
      const state = controller.store.getState();
      expect(state.battle?.state.outcome).toMatchObject({
        kind: 'fled',
        uniqueRetreat: true,
      });
      expect(state.save?.quests[scenario.questId]).toEqual({
        status: 'active',
        beatId: scenario.finalBeat,
      });
      expect(
        state.save?.uniqueSlots.find(
          (slot) => slot.speciesId === scenario.species,
        ),
      ).toMatchObject({ state: 'unacquired' });
      expect(
        state.save?.flags.some((flag) => scenario.finalFlags.includes(flag)),
      ).toBe(false);
      for (const mask of OGERPON_MASKS) {
        expect(
          state.save?.bag.items.find((stack) => stack.itemId === mask)
            ?.quantity ?? 0,
        ).toBe(0);
      }
      expect(
        validateSaveSnapshot(state.save!, content.facts),
      ).toEqual([]);
      const failed = memory.stored.get('slot-1')?.[0]?.snapshot;
      expect(
        failed?.uniqueSlots.find(
          (slot) => slot.speciesId === scenario.species,
        )?.state,
      ).toBe('unacquired');
      for (const mask of OGERPON_MASKS) {
        expect(
          failed?.bag.items.find((stack) => stack.itemId === mask)?.quantity ??
            0,
        ).toBe(0);
      }
      expect(failed && validateSaveSnapshot(failed, content.facts)).toEqual([]);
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
});
