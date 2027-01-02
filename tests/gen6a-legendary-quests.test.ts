import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  advanceQuests,
  calculateInstanceStats,
  conditionFactsFromSave,
  experienceForLevel,
  isTileBlocked,
  objectTileBounds,
  PRODUCTION_QUEST_HANDLER_IMPLEMENTATIONS,
  PRODUCTION_QUEST_HANDLER_REGISTRY,
  questSchema,
  replaceSaveBody,
  runQuestHandler,
  stepPlayer,
  useItemOnParty,
  validateSaveSnapshot,
  type BattleContent,
  type GameContent,
  type LegendaryMythicalQuest,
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
import {
  cleanupTempDirs,
  copyProductionContent,
  editJson,
  expectIssue,
  repoRoot,
  runCli,
} from './support/content-fixtures';
import { gameSnapshot } from './support/game-content';
import { buildSaveFixture } from './support/save-fixture';
import {
  loadProductionSaveContent,
  type ProductionSaveContent,
} from './support/save-content';
import {
  createMemorySaveService,
  type MemorySaveServiceHandle,
} from './support/memory-save-service';
import { zeroRandom } from './support/save-facts';
import {
  faceAndInteractDismissingTriggers,
  waitUntil,
} from './support/world-navigation';

const FIXED_NOW = '2026-01-02T03:04:05.000Z';

let content: ProductionSaveContent;
let game: GameContent;
let world: WorldCatalog;
let quests: QuestCatalog;
let dialogue: DialogueCatalog;
let battleContent: BattleContent;
let fixture: SaveSnapshot;

beforeAll(async () => {
  content = await loadProductionSaveContent();
  [game, world, quests, dialogue, battleContent] = await Promise.all([
    loadGameplayContent(content.session),
    loadWorldCatalog(content.session),
    loadQuestCatalog(content.session),
    loadDialogueCatalog(content.session),
    loadBattleContent(content.session),
  ]);
  fixture = buildSaveFixture(content);
}, 180000);

afterAll(cleanupTempDirs);

const until = (predicate: () => boolean): Promise<void> =>
  waitUntil(predicate, 'The expected Gen VI-A state was not reached.');

interface PromptCase {
  readonly interactionId: string;
  readonly heldFlag: string;
  readonly unheldFlag: string;
}

interface SpeciesCase {
  readonly questId: string;
  readonly speciesId: string;
  readonly title: string;
  readonly lairId: string;
  readonly level: number;
  readonly roomId: string;
  readonly roomPrefix: string;
  readonly zoneId: string;
  readonly fieldMap: string;
  readonly openFlag: string;
  readonly worldChangeFlag: string;
  readonly finalItem?: string;
  readonly beatIds: readonly string[];
  readonly beatRoles: readonly string[];
  readonly signatureBeatId: string;
  readonly signatureId: string;
  readonly leadWorldFlags: readonly string[];
  readonly progression: readonly {
    readonly addFlags: readonly string[];
    readonly expectBeat: string;
    readonly expectFlags: readonly string[];
  }[];
  readonly finalBeatId: string;
  readonly finalTrialFlags: readonly string[];
  readonly ordered: readonly {
    readonly handlerId: string;
    readonly interactionIds: readonly string[];
    readonly heldFlags: readonly string[];
    readonly resetFlags: readonly string[];
    readonly resetAll: boolean;
  }[];
  readonly flagSteps: readonly {
    readonly handlerId: string;
    readonly steps: readonly { readonly interactionId: string; readonly flag: string }[];
  }[];
  readonly promptFlags: readonly PromptCase[];
  readonly handlerDecls: readonly {
    readonly id: string;
    readonly effectKinds: readonly string[];
    readonly flags: readonly string[];
  }[];
  readonly trialObjects: readonly {
    readonly mapId: string;
    readonly objectIds: readonly string[];
    readonly startAnchors?: readonly string[];
  }[];
  readonly fieldStartAnchors: readonly string[];
  readonly entranceApproach: {
    readonly tileX: number;
    readonly tileY: number;
    readonly direction: 'up' | 'down' | 'left' | 'right';
  };
  readonly fieldEntranceId: string;
  readonly fieldReturnAnchor: string;
  readonly orderedFirstRuntime: {
    readonly beatId: string;
    readonly zoneId: string;
    readonly subAreaId: string;
    readonly anchorId: string;
    readonly objectId: string;
    readonly heldFlag: string;
  };
  readonly promptFirstRuntime?: {
    readonly beatId: string;
    readonly zoneId: string;
    readonly subAreaId: string;
    readonly anchorId: string;
    readonly objectId: string;
    readonly heldFlag: string;
    readonly unheldFlag: string;
  };
}

const SPECIES: readonly SpeciesCase[] = [
  {
    questId: 'legendary.xerneas',
    speciesId: 'xerneas',
    title: 'The Browning Terraces',
    lairId: 'canopy-cave-lair',
    level: 32,
    roomId: 'canopy-cave-rootheart',
    roomPrefix: 'rootheart',
    zoneId: 'canopy',
    fieldMap: 'canopy-cave',
    openFlag: 'legendary.xerneas.rootheart-open',
    worldChangeFlag: 'legendary.xerneas.turning-steadied',
    beatIds: [
      'browning-terraces',
      'three-grove-tokens',
      'rootheart-planting',
      'turning-read',
      'rootheart',
    ],
    beatRoles: ['lead', 'trial', 'trial', 'trial', 'confrontation'],
    signatureBeatId: 'rootheart-planting',
    signatureId: 'legendary.xerneas.rootheart-planting',
    leadWorldFlags: [
      'world.xerneas.grove-keeper-heard',
      'world.xerneas.saplings-read',
      'world.xerneas.turning-stone-read',
    ],
    progression: [
      {
        addFlags: [
          'world.xerneas.grove-keeper-heard',
          'world.xerneas.saplings-read',
          'world.xerneas.turning-stone-read',
        ],
        expectBeat: 'three-grove-tokens',
        expectFlags: [],
      },
      {
        addFlags: [
          'legendary.xerneas.token-orchard-held',
          'legendary.xerneas.token-mist-held',
          'legendary.xerneas.token-root-held',
        ],
        expectBeat: 'rootheart-planting',
        expectFlags: ['legendary.xerneas.rootheart-open'],
      },
      {
        addFlags: [
          'legendary.xerneas.plant-orchard-held',
          'legendary.xerneas.plant-mist-held',
          'legendary.xerneas.plant-root-held',
        ],
        expectBeat: 'turning-read',
        expectFlags: [
          'legendary.xerneas.rootheart-planted',
          'legendary.xerneas.orchard-bloomed',
          'legendary.xerneas.mist-bloomed',
          'legendary.xerneas.root-bloomed',
          'legendary.xerneas.turning-dial-open',
        ],
      },
      {
        addFlags: [
          'legendary.xerneas.dial-life-held',
          'legendary.xerneas.dial-loss-held',
          'legendary.xerneas.dial-order-held',
        ],
        expectBeat: 'rootheart',
        expectFlags: [
          'legendary.xerneas.turning-dial-balanced',
          'legendary.xerneas.tree-awake',
        ],
      },
    ],
    finalBeatId: 'rootheart',
    finalTrialFlags: [
      'legendary.xerneas.token-orchard-held',
      'legendary.xerneas.token-mist-held',
      'legendary.xerneas.token-root-held',
      'legendary.xerneas.rootheart-open',
      'legendary.xerneas.plant-orchard-held',
      'legendary.xerneas.plant-mist-held',
      'legendary.xerneas.plant-root-held',
      'legendary.xerneas.rootheart-planted',
      'legendary.xerneas.orchard-bloomed',
      'legendary.xerneas.mist-bloomed',
      'legendary.xerneas.root-bloomed',
      'legendary.xerneas.turning-dial-open',
      'legendary.xerneas.dial-life-held',
      'legendary.xerneas.dial-loss-held',
      'legendary.xerneas.dial-order-held',
      'legendary.xerneas.turning-dial-balanced',
      'legendary.xerneas.tree-awake',
    ],
    ordered: [
      {
        handlerId: 'legendary.xerneas.rootheart-planting',
        interactionIds: [
          'xerneas-plant-orchard',
          'xerneas-plant-mist',
          'xerneas-plant-root',
        ],
        heldFlags: [
          'legendary.xerneas.plant-orchard-held',
          'legendary.xerneas.plant-mist-held',
          'legendary.xerneas.plant-root-held',
        ],
        resetFlags: [
          'legendary.xerneas.plant-orchard-unheld',
          'legendary.xerneas.plant-mist-unheld',
          'legendary.xerneas.plant-root-unheld',
        ],
        resetAll: false,
      },
      {
        handlerId: 'legendary.xerneas.turning-read',
        interactionIds: [
          'xerneas-dial-life',
          'xerneas-dial-loss',
          'xerneas-dial-order',
        ],
        heldFlags: [
          'legendary.xerneas.dial-life-held',
          'legendary.xerneas.dial-loss-held',
          'legendary.xerneas.dial-order-held',
        ],
        resetFlags: [
          'legendary.xerneas.dial-life-unheld',
          'legendary.xerneas.dial-loss-unheld',
          'legendary.xerneas.dial-order-unheld',
        ],
        resetAll: true,
      },
    ],
    flagSteps: [],
    promptFlags: [
      {
        interactionId: 'xerneas-orchard-token',
        heldFlag: 'legendary.xerneas.token-orchard-held',
        unheldFlag: 'legendary.xerneas.token-orchard-unheld',
      },
      {
        interactionId: 'xerneas-mist-token',
        heldFlag: 'legendary.xerneas.token-mist-held',
        unheldFlag: 'legendary.xerneas.token-mist-unheld',
      },
      {
        interactionId: 'xerneas-root-token',
        heldFlag: 'legendary.xerneas.token-root-held',
        unheldFlag: 'legendary.xerneas.token-root-unheld',
      },
    ],
    handlerDecls: [
      {
        id: 'legendary.xerneas.rootheart-planting',
        effectKinds: ['choose'],
        flags: [
          'legendary.xerneas.plant-orchard-held',
          'legendary.xerneas.plant-orchard-unheld',
          'legendary.xerneas.plant-mist-held',
          'legendary.xerneas.plant-mist-unheld',
          'legendary.xerneas.plant-root-held',
          'legendary.xerneas.plant-root-unheld',
        ],
      },
      {
        id: 'legendary.xerneas.turning-read',
        effectKinds: ['choose'],
        flags: [
          'legendary.xerneas.dial-life-held',
          'legendary.xerneas.dial-life-unheld',
          'legendary.xerneas.dial-loss-held',
          'legendary.xerneas.dial-loss-unheld',
          'legendary.xerneas.dial-order-held',
          'legendary.xerneas.dial-order-unheld',
        ],
      },
    ],
    trialObjects: [
      {
        mapId: 'terraced-camp',
        objectIds: [
          'terraced-camp-withered-saplings',
          'terraced-camp-turning-stone',
          'terraced-camp-orchard-root-bowl',
        ],
      },
      {
        mapId: 'tanglefall',
        objectIds: ['tanglefall-mist-tree-root-bowl'],
      },
      {
        mapId: 'canopy-cave',
        objectIds: ['canopy-cave-root-garden-bowl'],
      },
      {
        mapId: 'canopy-cave-rootheart',
        objectIds: [
          'rootheart-garden-orchard',
          'rootheart-garden-mist',
          'rootheart-garden-root',
          'rootheart-dial-life',
          'rootheart-dial-loss',
          'rootheart-dial-order',
        ],
        startAnchors: ['rootheart-entry'],
      },
    ],
    fieldStartAnchors: ['canopy-cave-start'],
    entranceApproach: { tileX: 13, tileY: 10, direction: 'left' },
    fieldEntranceId: 'canopy-cave-rootheart-entrance',
    fieldReturnAnchor: 'canopy-cave-rootheart-exit',
    orderedFirstRuntime: {
      beatId: 'rootheart-planting',
      zoneId: 'canopy',
      subAreaId: 'canopy-cave-rootheart',
      anchorId: 'rootheart-start',
      objectId: 'rootheart-garden-orchard',
      heldFlag: 'legendary.xerneas.plant-orchard-held',
    },
    promptFirstRuntime: {
      beatId: 'three-grove-tokens',
      zoneId: 'canopy',
      subAreaId: 'terraced-camp',
      anchorId: 'terraced-camp-start',
      objectId: 'terraced-camp-orchard-root-bowl',
      heldFlag: 'legendary.xerneas.token-orchard-held',
      unheldFlag: 'legendary.xerneas.token-orchard-unheld',
    },
  },
  {
    questId: 'legendary.yveltal',
    speciesId: 'yveltal',
    title: 'The Unearthed Cocoon',
    lairId: 'old-cemetery-lair',
    level: 18,
    roomId: 'academy-library-cocoon',
    roomPrefix: 'cocoon',
    zoneId: 'harborline',
    fieldMap: 'academy-library',
    openFlag: 'legendary.yveltal.harbor-safe',
    worldChangeFlag: 'legendary.yveltal.yews-recovered',
    beatIds: [
      'unearthed-cocoon',
      'three-borrowed-years',
      'last-lantern-wake',
      'sea-wall-drains',
      'cocoon',
    ],
    beatRoles: ['lead', 'trial', 'trial', 'trial', 'confrontation'],
    signatureBeatId: 'last-lantern-wake',
    signatureId: 'legendary.yveltal.last-lantern-wake',
    leadWorldFlags: [
      'world.yveltal.sexton-heard',
      'world.yveltal.cocoon-read',
      'world.yveltal.grief-lamps-read',
      'world.yveltal.tide-marks-read',
    ],
    progression: [
      {
        addFlags: [
          'world.yveltal.sexton-heard',
          'world.yveltal.cocoon-read',
          'world.yveltal.grief-lamps-read',
          'world.yveltal.tide-marks-read',
        ],
        expectBeat: 'three-borrowed-years',
        expectFlags: [],
      },
      {
        addFlags: [
          'legendary.yveltal.year-reed-fisher',
          'legendary.yveltal.year-reed-scholar',
          'legendary.yveltal.year-reed-child',
        ],
        expectBeat: 'last-lantern-wake',
        expectFlags: [],
      },
      {
        addFlags: [
          'legendary.yveltal.wake-ebb-held',
          'legendary.yveltal.wake-slack-held',
          'legendary.yveltal.wake-flood-held',
        ],
        expectBeat: 'sea-wall-drains',
        expectFlags: [
          'legendary.yveltal.cocoon-open',
          'legendary.yveltal.decay-stopped',
        ],
      },
      {
        addFlags: [
          'legendary.yveltal.drain-ebb-held',
          'legendary.yveltal.drain-slack-held',
          'legendary.yveltal.drain-flood-held',
        ],
        expectBeat: 'cocoon',
        expectFlags: [
          'legendary.yveltal.drains-sealed',
          'legendary.yveltal.harbor-safe',
        ],
      },
    ],
    finalBeatId: 'cocoon',
    finalTrialFlags: [
      'legendary.yveltal.year-reed-fisher',
      'legendary.yveltal.year-reed-scholar',
      'legendary.yveltal.year-reed-child',
      'legendary.yveltal.wake-ebb-held',
      'legendary.yveltal.wake-slack-held',
      'legendary.yveltal.wake-flood-held',
      'legendary.yveltal.cocoon-open',
      'legendary.yveltal.decay-stopped',
      'legendary.yveltal.drain-ebb-held',
      'legendary.yveltal.drain-slack-held',
      'legendary.yveltal.drain-flood-held',
      'legendary.yveltal.drains-sealed',
      'legendary.yveltal.harbor-safe',
    ],
    ordered: [
      {
        handlerId: 'legendary.yveltal.last-lantern-wake',
        interactionIds: [
          'yveltal-wake-ebb',
          'yveltal-wake-slack',
          'yveltal-wake-flood',
        ],
        heldFlags: [
          'legendary.yveltal.wake-ebb-held',
          'legendary.yveltal.wake-slack-held',
          'legendary.yveltal.wake-flood-held',
        ],
        resetFlags: [
          'legendary.yveltal.wake-ebb-unheld',
          'legendary.yveltal.wake-slack-unheld',
          'legendary.yveltal.wake-flood-unheld',
        ],
        resetAll: true,
      },
      {
        handlerId: 'legendary.yveltal.sea-wall-drains',
        interactionIds: [
          'yveltal-drain-ebb',
          'yveltal-drain-slack',
          'yveltal-drain-flood',
        ],
        heldFlags: [
          'legendary.yveltal.drain-ebb-held',
          'legendary.yveltal.drain-slack-held',
          'legendary.yveltal.drain-flood-held',
        ],
        resetFlags: [
          'legendary.yveltal.drain-ebb-unheld',
          'legendary.yveltal.drain-slack-unheld',
          'legendary.yveltal.drain-flood-unheld',
        ],
        resetAll: false,
      },
    ],
    flagSteps: [
      {
        handlerId: 'legendary.yveltal.three-borrowed-years',
        steps: [
          {
            interactionId: 'yveltal-fisher-grave',
            flag: 'legendary.yveltal.year-reed-fisher',
          },
          {
            interactionId: 'yveltal-scholar-grave',
            flag: 'legendary.yveltal.year-reed-scholar',
          },
          {
            interactionId: 'yveltal-child-grave',
            flag: 'legendary.yveltal.year-reed-child',
          },
        ],
      },
    ],
    promptFlags: [],
    handlerDecls: [
      {
        id: 'legendary.yveltal.three-borrowed-years',
        effectKinds: ['setFlag'],
        flags: [
          'legendary.yveltal.year-reed-fisher',
          'legendary.yveltal.year-reed-scholar',
          'legendary.yveltal.year-reed-child',
        ],
      },
      {
        id: 'legendary.yveltal.last-lantern-wake',
        effectKinds: ['choose'],
        flags: [
          'legendary.yveltal.wake-ebb-held',
          'legendary.yveltal.wake-ebb-unheld',
          'legendary.yveltal.wake-slack-held',
          'legendary.yveltal.wake-slack-unheld',
          'legendary.yveltal.wake-flood-held',
          'legendary.yveltal.wake-flood-unheld',
        ],
      },
      {
        id: 'legendary.yveltal.sea-wall-drains',
        effectKinds: ['choose'],
        flags: [
          'legendary.yveltal.drain-ebb-held',
          'legendary.yveltal.drain-ebb-unheld',
          'legendary.yveltal.drain-slack-held',
          'legendary.yveltal.drain-slack-unheld',
          'legendary.yveltal.drain-flood-held',
          'legendary.yveltal.drain-flood-unheld',
        ],
      },
    ],
    trialObjects: [
      {
        mapId: 'academy-library',
        objectIds: [
          'old-cemetery-sexton',
          'old-cemetery-black-cocoon',
          'old-cemetery-sea-wall-tide-marks',
          'old-cemetery-grave-fisher',
          'old-cemetery-grave-scholar',
          'old-cemetery-grave-child',
          'old-cemetery-grief-lamp-ebb',
          'old-cemetery-grief-lamp-slack',
          'old-cemetery-grief-lamp-flood',
          'old-cemetery-drain-ebb',
          'old-cemetery-drain-slack',
          'old-cemetery-drain-flood',
        ],
      },
    ],
    fieldStartAnchors: ['academy-library-start'],
    entranceApproach: { tileX: 35, tileY: 21, direction: 'left' },
    fieldEntranceId: 'academy-library-cocoon-entrance',
    fieldReturnAnchor: 'academy-library-cocoon-exit',
    orderedFirstRuntime: {
      beatId: 'last-lantern-wake',
      zoneId: 'harborline',
      subAreaId: 'academy-library',
      anchorId: 'academy-library-start',
      objectId: 'old-cemetery-grief-lamp-ebb',
      heldFlag: 'legendary.yveltal.wake-ebb-held',
    },
  },
  {
    questId: 'legendary.zygarde',
    speciesId: 'zygarde',
    title: 'The Quiet Cells',
    lairId: 'underground-lake-lair',
    level: 64,
    roomId: 'underground-lake-ordering-deep',
    roomPrefix: 'ordering-deep',
    zoneId: 'deepreach',
    fieldMap: 'underground-lake',
    openFlag: 'legendary.zygarde.lake-settled',
    worldChangeFlag: 'legendary.zygarde.deep-life-returned',
    finalItem: 'zygarde-cube',
    beatIds: [
      'quiet-cells',
      'three-cell-caches',
      'ordering-count',
      'flooded-verdict',
      'ordering-deep',
    ],
    beatRoles: ['lead', 'trial', 'trial', 'trial', 'confrontation'],
    signatureBeatId: 'ordering-count',
    signatureId: 'legendary.zygarde.ordering-count',
    leadWorldFlags: [
      'world.zygarde.cell-watcher-heard',
      'world.zygarde.dim-caches-read',
      'world.zygarde.balance-script-read',
    ],
    progression: [
      {
        addFlags: [
          'world.zygarde.cell-watcher-heard',
          'world.zygarde.dim-caches-read',
          'world.zygarde.balance-script-read',
        ],
        expectBeat: 'three-cell-caches',
        expectFlags: [],
      },
      {
        addFlags: [
          'legendary.zygarde.cell-underthroat',
          'legendary.zygarde.cell-crystal',
          'legendary.zygarde.cell-sealed-ruin',
        ],
        expectBeat: 'ordering-count',
        expectFlags: ['legendary.zygarde.ordering-lamp-full'],
      },
      {
        addFlags: [
          'legendary.zygarde.stone-life-held',
          'legendary.zygarde.stone-loss-held',
          'legendary.zygarde.stone-order-held',
        ],
        expectBeat: 'flooded-verdict',
        expectFlags: [
          'legendary.zygarde.lake-drained',
          'legendary.zygarde.plinth-raised',
        ],
      },
      {
        addFlags: [
          'legendary.zygarde.vent-life-held',
          'legendary.zygarde.vent-loss-held',
          'legendary.zygarde.vent-order-held',
        ],
        expectBeat: 'ordering-deep',
        expectFlags: [
          'legendary.zygarde.lake-settled',
          'legendary.zygarde.plinth-clear',
        ],
      },
    ],
    finalBeatId: 'ordering-deep',
    finalTrialFlags: [
      'legendary.zygarde.cell-underthroat',
      'legendary.zygarde.cell-crystal',
      'legendary.zygarde.cell-sealed-ruin',
      'legendary.zygarde.ordering-lamp-full',
      'legendary.zygarde.stone-life-held',
      'legendary.zygarde.stone-loss-held',
      'legendary.zygarde.stone-order-held',
      'legendary.zygarde.lake-drained',
      'legendary.zygarde.plinth-raised',
      'legendary.zygarde.vent-life-held',
      'legendary.zygarde.vent-loss-held',
      'legendary.zygarde.vent-order-held',
      'legendary.zygarde.lake-settled',
      'legendary.zygarde.plinth-clear',
    ],
    ordered: [
      {
        handlerId: 'legendary.zygarde.ordering-count',
        interactionIds: [
          'zygarde-balance-life',
          'zygarde-balance-loss',
          'zygarde-balance-order',
        ],
        heldFlags: [
          'legendary.zygarde.stone-life-held',
          'legendary.zygarde.stone-loss-held',
          'legendary.zygarde.stone-order-held',
        ],
        resetFlags: [
          'legendary.zygarde.stone-life-unheld',
          'legendary.zygarde.stone-loss-unheld',
          'legendary.zygarde.stone-order-unheld',
        ],
        resetAll: false,
      },
      {
        handlerId: 'legendary.zygarde.flooded-verdict',
        interactionIds: [
          'zygarde-vent-life',
          'zygarde-vent-loss',
          'zygarde-vent-order',
        ],
        heldFlags: [
          'legendary.zygarde.vent-life-held',
          'legendary.zygarde.vent-loss-held',
          'legendary.zygarde.vent-order-held',
        ],
        resetFlags: [
          'legendary.zygarde.vent-life-unheld',
          'legendary.zygarde.vent-loss-unheld',
          'legendary.zygarde.vent-order-unheld',
        ],
        resetAll: false,
      },
    ],
    flagSteps: [
      {
        handlerId: 'legendary.zygarde.three-cell-caches',
        steps: [
          {
            interactionId: 'zygarde-underthroat-cache',
            flag: 'legendary.zygarde.cell-underthroat',
          },
          {
            interactionId: 'zygarde-crystal-gallery-cache',
            flag: 'legendary.zygarde.cell-crystal',
          },
          {
            interactionId: 'zygarde-sealed-ruin-cache',
            flag: 'legendary.zygarde.cell-sealed-ruin',
          },
        ],
      },
    ],
    promptFlags: [],
    handlerDecls: [
      {
        id: 'legendary.zygarde.three-cell-caches',
        effectKinds: ['setFlag'],
        flags: [
          'legendary.zygarde.cell-underthroat',
          'legendary.zygarde.cell-crystal',
          'legendary.zygarde.cell-sealed-ruin',
        ],
      },
      {
        id: 'legendary.zygarde.ordering-count',
        effectKinds: ['choose'],
        flags: [
          'legendary.zygarde.stone-life-held',
          'legendary.zygarde.stone-life-unheld',
          'legendary.zygarde.stone-loss-held',
          'legendary.zygarde.stone-loss-unheld',
          'legendary.zygarde.stone-order-held',
          'legendary.zygarde.stone-order-unheld',
        ],
      },
      {
        id: 'legendary.zygarde.flooded-verdict',
        effectKinds: ['choose'],
        flags: [
          'legendary.zygarde.vent-life-held',
          'legendary.zygarde.vent-life-unheld',
          'legendary.zygarde.vent-loss-held',
          'legendary.zygarde.vent-loss-unheld',
          'legendary.zygarde.vent-order-held',
          'legendary.zygarde.vent-order-unheld',
        ],
      },
    ],
    trialObjects: [
      {
        mapId: 'underthroat',
        objectIds: [
          'underthroat-dim-cell-caches',
          'underthroat-balance-script',
          'underthroat-cell-cache',
        ],
      },
      {
        mapId: 'crystal-gallery',
        objectIds: ['crystal-gallery-cell-cache'],
      },
      {
        mapId: 'sealed-ruin',
        objectIds: ['sealed-ruin-cell-cache'],
      },
      {
        mapId: 'underground-lake',
        objectIds: [
          'underground-lake-balance-life',
          'underground-lake-balance-loss',
          'underground-lake-balance-order',
          'underground-lake-vent-life',
          'underground-lake-vent-loss',
          'underground-lake-vent-order',
        ],
        startAnchors: ['underground-lake-flooded-landing'],
      },
    ],
    fieldStartAnchors: ['underground-lake-flooded-landing'],
    entranceApproach: { tileX: 42, tileY: 12, direction: 'left' },
    fieldEntranceId: 'underground-lake-ordering-deep-entrance',
    fieldReturnAnchor: 'underground-lake-ordering-deep-exit',
    orderedFirstRuntime: {
      beatId: 'ordering-count',
      zoneId: 'deepreach',
      subAreaId: 'underground-lake',
      anchorId: 'underground-lake-flooded-landing',
      objectId: 'underground-lake-balance-life',
      heldFlag: 'legendary.zygarde.stone-life-held',
    },
  },
];

const questsById = new Map<string, LegendaryMythicalQuest>(
  SPECIES.map((species) => [
    species.questId,
    (() => {
      const parsed = questSchema.parse(
        JSON.parse(
          readFileSync(
            path.join(repoRoot, 'content/quests/quests', `${species.questId}.json`),
            'utf8',
          ),
        ),
      );
      if (parsed.kind !== 'legendary-mythical') {
        throw new Error(`${species.questId} must be a Legendary/Mythical quest.`);
      }
      return parsed;
    })(),
  ]),
);

interface FlagDeclaration {
  readonly id: string;
  readonly owner: string;
  readonly initial: boolean;
  readonly group?: string;
}

const flagDeclarations: readonly FlagDeclaration[] = JSON.parse(
  readFileSync(path.join(repoRoot, 'content/quests/flags.json'), 'utf8'),
).flags;
const flagById = new Map(flagDeclarations.map((flag) => [flag.id, flag]));

function speciesSlot(
  snapshot: SaveSnapshot,
  speciesId: string,
  state: 'acquired' | 'unacquired',
): SaveSnapshot {
  const others = snapshot.uniqueSlots.filter(
    (slot) => slot.speciesId !== speciesId,
  );
  return replaceSaveBody(snapshot, {
    uniqueSlots: [
      ...others,
      state === 'acquired'
        ? {
            speciesId,
            state: 'acquired' as const,
            ownerInstanceId: `${speciesId}-owner`,
          }
        : { speciesId, state: 'unacquired' as const },
    ],
  });
}

function seedQuest(
  species: SpeciesCase,
  beatId: string,
  flags: readonly string[],
): SaveSnapshot {
  const base = speciesSlot(gameSnapshot(), species.speciesId, 'unacquired');
  return replaceSaveBody(base, {
    flags: [...base.flags, ...flags],
    quests: { [species.questId]: { status: 'active', beatId } },
  });
}

function trialResult(
  handlerId: string,
  ownerQuestId: string,
  flags: readonly string[],
  interactionId: string,
) {
  const snapshot = gameSnapshot({ flags });
  return runQuestHandler(
    {
      handlerId,
      ownerQuestId,
      snapshot,
      facts: conditionFactsFromSave(snapshot),
      interactionId,
    },
    PRODUCTION_QUEST_HANDLER_IMPLEMENTATIONS,
    PRODUCTION_QUEST_HANDLER_REGISTRY,
  );
}

function readInteraction(id: string): {
  id: string;
  target: { kind: string; castId?: string; objectId?: string };
  condition?: unknown;
  handlerId?: string;
  scriptId?: string;
  effects?: { discoverQuest?: string; setFlag?: string }[];
} {
  return JSON.parse(
    readFileSync(
      path.join(repoRoot, 'content/quests/interactions', `${id}.json`),
      'utf8',
    ),
  );
}

function readScript(id: string): {
  id: string;
  variants: {
    id?: string;
    condition?: unknown;
    budgetFor?: { questId: string }[];
    statements: { kind: string; text?: string; options?: { label: string; effects: unknown[] }[] }[];
  }[];
} {
  return JSON.parse(
    readFileSync(path.join(repoRoot, 'content/quests/dialogue', `${id}.json`), 'utf8'),
  );
}

/* ------------------------------------------------------------------ */
/* Authored content                                                   */
/* ------------------------------------------------------------------ */

describe('Gen VI-A authored quest records', () => {
  for (const species of SPECIES) {
    it(`${species.speciesId} transcribes the accepted beats, leads, signature, and lair`, () => {
      const quest = questsById.get(species.questId)!;
      expect(quest).toMatchObject({
        id: species.questId,
        kind: 'legendary-mythical',
        speciesId: species.speciesId,
        title: species.title,
        uniqueEncounter: {
          speciesId: species.speciesId,
          site: { lairId: species.lairId },
          level: species.level,
          acquisition: 'capture',
        },
      });
      expect(quest.leads.map((lead) => lead.kind).sort()).toEqual([
        'environmental',
        'social',
      ]);
      expect(quest.leads.map((lead) => lead.source)).toHaveLength(2);
      expect(quest.beats.map((beat) => beat.id)).toEqual(species.beatIds);
      expect(quest.beats.map((beat) => beat.role)).toEqual(species.beatRoles);
      const signatureBeats = quest.beats.filter(
        (beat) => beat.signatureId !== undefined,
      );
      expect(signatureBeats).toHaveLength(1);
      expect(signatureBeats[0]!.id).toBe(species.signatureBeatId);
      expect(signatureBeats[0]!.signatureId).toBe(species.signatureId);
      const finalBeat = quest.beats[quest.beats.length - 1]!;
      expect(finalBeat.role).toBe('confrontation');
      expect(finalBeat.objectives[0]!.doneWhen).toEqual({
        uniqueSlot: { speciesId: species.speciesId, state: 'acquired' },
      });
      expect(finalBeat.effects).toEqual(
        expect.arrayContaining([
          { acquireUnique: { speciesId: species.speciesId } },
          { setFlag: species.worldChangeFlag },
          ...(species.finalItem === undefined
            ? []
            : [{ grantItem: { itemId: species.finalItem, quantity: 1 } }]),
        ]),
      );
      expect(quest.rewards ?? []).toEqual([]);
      expect(quest.uniqueEncounter.formChoice).toBeUndefined();
      const serialized = JSON.stringify(quest);
      expect(serialized).not.toContain('grantMoney');
      expect(serialized).not.toContain('grantFieldAbility');
      expect(serialized).not.toContain('discoverWaypoint');
      expect(serialized).not.toContain('setCompletionMark');
      if (species.finalItem === undefined) {
        expect(serialized).not.toContain('grantItem');
      } else {
        expect(serialized).toContain('grantItem');
      }
    });

    it(`${species.speciesId} keeps its progression independent of badges, other quests, and other slots`, () => {
      const quest = questsById.get(species.questId)!;
      const progression = JSON.stringify({
        leads: quest.leads.map((lead) => lead.condition),
        beats: quest.beats.map((beat) => ({
          completeWhen: beat.completeWhen,
          objectives: beat.objectives.map((objective) => objective.doneWhen),
        })),
      });
      expect(progression).not.toContain('badgeAtLeast');
      expect(progression).not.toContain('"badge"');
      expect(progression).not.toContain('completionMark');
      expect(progression).not.toContain('questStatus');
      expect(progression).not.toContain('discovery.');
      expect(progression).not.toContain('owned');

      const readFlags = new Set<string>();
      const readSlots = new Set<string>();
      const walk = (value: unknown): void => {
        if (value === null || typeof value !== 'object') return;
        if (Array.isArray(value)) {
          value.forEach(walk);
          return;
        }
        const record = value as Record<string, unknown>;
        if (typeof record.flag === 'string') readFlags.add(record.flag);
        const count = record.countAtLeast as
          | { flags?: readonly string[] }
          | undefined;
        count?.flags?.forEach((flag) => readFlags.add(flag));
        if (record.uniqueSlot !== undefined) {
          readSlots.add((record.uniqueSlot as { speciesId: string }).speciesId);
        }
        Object.values(record).forEach(walk);
      };
      for (const beat of quest.beats) {
        for (const objective of beat.objectives) walk(objective.doneWhen);
        beat.objectives.forEach((objective) =>
          objective.progress?.flags.forEach((flag) => readFlags.add(flag)),
        );
        walk(beat.completeWhen);
      }
      quest.leads.forEach((lead) => walk(lead.condition));
      expect([...readSlots]).toEqual([species.speciesId]);
      for (const flagId of readFlags) {
        const declaration = flagById.get(flagId);
        expect(declaration, `undeclared flag ${flagId}`).toBeDefined();
        expect(['world', species.questId]).toContain(declaration!.owner);
      }
      for (const beat of quest.beats) {
        for (const effect of beat.effects ?? []) {
          if ('setFlag' in effect) {
            const declaration = flagById.get(effect.setFlag);
            expect(declaration?.owner).toBe(species.questId);
            expect(declaration?.group).toBeUndefined();
          }
        }
      }
    });

    it(`${species.speciesId} attaches each content handler to an authored trial interaction`, () => {
      for (const ordered of species.ordered) {
        for (const interactionId of ordered.interactionIds) {
          const interaction = readInteraction(interactionId);
          expect(interaction.handlerId).toBe(ordered.handlerId);
          expect(interaction.condition).toMatchObject({
            questStatus: species.questId,
            status: 'active',
          });
        }
      }
      for (const group of species.flagSteps) {
        for (const step of group.steps) {
          const interaction = readInteraction(step.interactionId);
          expect(interaction.handlerId).toBe(group.handlerId);
        }
      }
    });
  }

  it('uses globally unique signature ids and the accepted Aura Turning lairs', () => {
    const signatures = SPECIES.map((species) => species.signatureId);
    expect(new Set(signatures).size).toBe(signatures.length);
    expect(new Set(SPECIES.map((species) => species.roomId)).size).toBe(
      SPECIES.length,
    );
    expect(SPECIES.map((species) => species.lairId)).toEqual([
      'canopy-cave-lair',
      'old-cemetery-lair',
      'underground-lake-lair',
    ]);
  });

  it('reuses the existing supporting-cast talk interactions without adding a shadowing interact', () => {
    const interactionsDir = path.join(repoRoot, 'content/quests/interactions');
    const interactions = readdirSync(interactionsDir)
      .filter((name) => name.endsWith('.json'))
      .map(
        (name) =>
          JSON.parse(
            readFileSync(path.join(interactionsDir, name), 'utf8'),
          ) as {
            id: string;
            target: { kind: string; castId?: string };
            effects?: { discoverQuest?: string; setFlag?: string }[];
          },
      );
    const targeting = (castId: string): string[] =>
      interactions
        .filter(
          (interaction) =>
            interaction.target.kind === 'npc' &&
            interaction.target.castId === castId,
        )
        .map((interaction) => interaction.id)
        .sort();
    // Merrin (Terraced Camp's grove-keeper) and Emrys (Deepreach's
    // cell-watcher) keep their original interactions; the lead discovery and
    // heard-flag effects were added to the existing talk interactions.
    expect(targeting('merrin')).toEqual(['merrin-talk']);
    expect(targeting('emrys')).toEqual(['emrys-file-log', 'emrys-talk']);
    const merrinTalk = interactions.find(
      (interaction) => interaction.id === 'merrin-talk',
    )!;
    expect(merrinTalk.effects).toEqual(
      expect.arrayContaining([
        { discoverQuest: 'legendary.xerneas' },
        { setFlag: 'world.xerneas.grove-keeper-heard' },
      ]),
    );
    const emrysTalk = interactions.find(
      (interaction) => interaction.id === 'emrys-talk',
    )!;
    expect(emrysTalk.effects).toEqual(
      expect.arrayContaining([
        { discoverQuest: 'legendary.zygarde' },
        { setFlag: 'world.zygarde.cell-watcher-heard' },
      ]),
    );
    // The Old Cemetery sexton is a new role-labelled one-off, not a rename or
    // second interaction on a named supporting NPC.
    expect(targeting('old-cemetery-sexton')).toEqual([
      'old-cemetery-sexton-talk',
    ]);
  });

  it('wires Xerneas\'s three-grove-token prompts and every social lead source to discover the quest', () => {
    const xerneas = SPECIES.find((species) => species.speciesId === 'xerneas')!;
    for (const prompt of xerneas.promptFlags) {
      const interaction = readInteraction(prompt.interactionId);
      expect(interaction.handlerId).toBeUndefined();
      expect(interaction.condition).toEqual({
        questStatus: 'legendary.xerneas',
        status: 'active',
        beatId: 'three-grove-tokens',
      });
      const script = readScript(interaction.scriptId!);
      expect(script.variants).toHaveLength(1);
      const variant = script.variants[0]!;
      expect(variant.condition).toBeUndefined();
      expect(variant.budgetFor).toEqual([{ questId: 'legendary.xerneas' }]);
      const promptStatement = variant.statements.find(
        (statement) => statement.kind === 'prompt',
      );
      expect(promptStatement).toBeDefined();
      const chosen = (promptStatement?.options ?? []).flatMap(
        (option) =>
          option.effects.flatMap((effect) =>
            typeof effect === 'object' && effect !== null && 'choose' in effect
              ? [(effect as { choose: string }).choose]
              : [],
          ),
      );
      expect(chosen).toContain(prompt.heldFlag);
      expect(chosen).toContain(prompt.unheldFlag);
      const held = flagById.get(prompt.heldFlag);
      const unheld = flagById.get(prompt.unheldFlag);
      expect(held?.owner).toBe('legendary.xerneas');
      expect(held?.initial).toBe(false);
      expect(held?.group).toBeDefined();
      expect(held?.group).toBe(unheld?.group);
    }
  });
});

/* ------------------------------------------------------------------ */
/* Handlers and flags                                                 */
/* ------------------------------------------------------------------ */

describe('Gen VI-A trial handlers', () => {
  for (const species of SPECIES) {
    it(`${species.speciesId} declares, implements, and scopes its content handlers`, () => {
      expect(species.handlerDecls.length).toBeGreaterThan(0);
      for (const expected of species.handlerDecls) {
        const declaration = PRODUCTION_QUEST_HANDLER_REGISTRY.find(
          (candidate) => candidate.id === expected.id,
        );
        expect(declaration).toMatchObject({
          scope: species.questId,
          milestone: 'M3',
          allowedEffectKinds: expected.effectKinds,
        });
        expect([...(declaration?.allowedFlagWrites ?? [])].sort()).toEqual(
          [...expected.flags].sort(),
        );
        expect(
          typeof PRODUCTION_QUEST_HANDLER_IMPLEMENTATIONS[expected.id],
        ).toBe('function');
        for (const flagId of declaration?.allowedFlagWrites ?? []) {
          const flag = flagById.get(flagId);
          expect(flag, `undeclared handler flag ${flagId}`).toBeDefined();
          expect(flag?.owner).toBe(species.questId);
        }
      }
    });

    it(`${species.speciesId} holds each ordered trial only in the authored order`, () => {
      for (const ordered of species.ordered) {
        let flags: string[] = [];
        for (let index = 0; index < ordered.interactionIds.length; index += 1) {
          const result = trialResult(
            ordered.handlerId,
            species.questId,
            flags,
            ordered.interactionIds[index]!,
          );
          expect(result).toMatchObject({
            ok: true,
            effects: [{ choose: ordered.heldFlags[index]! }],
          });
          flags = [...flags, ordered.heldFlags[index]!];
        }
        const lastIndex = ordered.interactionIds.length - 1;
        expect(
          trialResult(
            ordered.handlerId,
            species.questId,
            [],
            ordered.interactionIds[lastIndex]!,
          ),
        ).toMatchObject({
          ok: true,
          effects: [{ choose: ordered.resetFlags[lastIndex]! }],
        });
        const wrongEarlier = trialResult(
          ordered.handlerId,
          species.questId,
          [ordered.heldFlags[0]!, ordered.heldFlags[1]!],
          ordered.interactionIds[0]!,
        );
        if (ordered.resetAll) {
          expect(wrongEarlier).toMatchObject({
            ok: true,
            effects: expect.arrayContaining([
              { choose: ordered.resetFlags[0]! },
              { choose: ordered.resetFlags[1]! },
            ]),
          });
        } else {
          expect(wrongEarlier).toMatchObject({
            ok: true,
            effects: [{ choose: ordered.resetFlags[0]! }],
          });
        }
      }
    });

    it(`${species.speciesId} sets its order-free trial flags through the handler`, () => {
      for (const group of species.flagSteps) {
        for (const step of group.steps) {
          expect(
            trialResult(group.handlerId, species.questId, [], step.interactionId),
          ).toMatchObject({
            ok: true,
            effects: [{ setFlag: step.flag }],
          });
        }
      }
    });

    it(`${species.speciesId} rejects a handler invocation from another quest scope`, () => {
      const handlerId =
        species.ordered[0]?.handlerId ?? species.flagSteps[0]?.handlerId;
      const interactionId =
        species.ordered[0]?.interactionIds[0] ??
        species.flagSteps[0]?.steps[0]?.interactionId;
      expect(
        trialResult(
          handlerId!,
          'side.orchard-second-harvest',
          [],
          interactionId!,
        ),
      ).toMatchObject({ ok: false, reason: 'scope-mismatch' });
    });

    it(`${species.speciesId} declares an exclusive group for every ordered step`, () => {
      for (const ordered of species.ordered) {
        for (let index = 0; index < ordered.heldFlags.length; index += 1) {
          const held = flagById.get(ordered.heldFlags[index]!);
          const reset = flagById.get(ordered.resetFlags[index]!);
          expect(held?.initial).toBe(false);
          expect(reset?.initial).toBe(false);
          expect(held?.group).toBeDefined();
          expect(held?.group).toBe(reset?.group);
        }
      }
    });
  }

  it('fails an unregistered handler id and a missing implementation at runtime', () => {
    const snapshot = gameSnapshot();
    const facts = conditionFactsFromSave(snapshot);
    expect(
      runQuestHandler(
        {
          handlerId: 'legendary.xerneas.unknown',
          ownerQuestId: 'legendary.xerneas',
          snapshot,
          facts,
        },
        PRODUCTION_QUEST_HANDLER_IMPLEMENTATIONS,
        PRODUCTION_QUEST_HANDLER_REGISTRY,
      ),
    ).toMatchObject({ ok: false, reason: 'handler-unregistered' });
    expect(
      runQuestHandler(
        {
          handlerId: 'legendary.xerneas.rootheart-planting',
          ownerQuestId: 'legendary.xerneas',
          snapshot,
          facts,
          interactionId: 'xerneas-plant-orchard',
        },
        {},
        PRODUCTION_QUEST_HANDLER_REGISTRY,
      ),
    ).toMatchObject({ ok: false, reason: 'handler-unimplemented' });
  });

  it('rejects a handler flag write that its declaration does not authorize', () => {
    const snapshot = gameSnapshot({ flags: [] });
    const declaration = PRODUCTION_QUEST_HANDLER_REGISTRY.find(
      (candidate) => candidate.id === 'legendary.xerneas.rootheart-planting',
    )!;
    const registry = PRODUCTION_QUEST_HANDLER_REGISTRY.map((candidate) =>
      candidate.id === declaration.id
        ? {
            ...candidate,
            allowedFlagWrites: candidate.allowedFlagWrites.filter(
              (flagId) => flagId !== 'legendary.xerneas.plant-orchard-held',
            ),
          }
        : candidate,
    );
    expect(
      runQuestHandler(
        {
          handlerId: declaration.id,
          ownerQuestId: 'legendary.xerneas',
          snapshot,
          facts: conditionFactsFromSave(snapshot),
          interactionId: 'xerneas-plant-orchard',
        },
        PRODUCTION_QUEST_HANDLER_IMPLEMENTATIONS,
        registry,
      ),
    ).toMatchObject({ ok: false, reason: 'undeclared-flag-write' });
  });
});

describe('Gen VI-A beat progression', () => {
  for (const species of SPECIES) {
    it(`${species.speciesId} walks every beat to the confrontation and completes only after acquisition`, () => {
      const definitions = { [species.questId]: questsById.get(species.questId)! };
      let current = seedQuest(species, species.beatIds[0]!, []);
      for (const step of species.progression) {
        current = replaceSaveBody(current, {
          flags: [...new Set([...current.flags, ...step.addFlags])],
        });
        const result = advanceQuests(current, { questDefinitions: definitions });
        if (!result.ok) throw new Error(result.reason);
        expect(result.snapshot.quests[species.questId]).toEqual({
          status: 'active',
          beatId: step.expectBeat,
        });
        expect(result.snapshot.flags).toEqual(
          expect.arrayContaining([...step.expectFlags]),
        );
        current = result.snapshot;
      }

      // The confrontation does not close before the unique slot is filled.
      const notYet = advanceQuests(current, {
        questDefinitions: definitions,
        acquireUnique: (snapshot) => snapshot,
      });
      if (!notYet.ok) throw new Error(notYet.reason);
      expect(notYet.events).toEqual([]);
      expect(notYet.snapshot.quests[species.questId]).toEqual({
        status: 'active',
        beatId: species.finalBeatId,
      });

      const acquired = speciesSlot(
        notYet.snapshot,
        species.speciesId,
        'acquired',
      );
      const completed = advanceQuests(acquired, {
        questDefinitions: definitions,
        acquireUnique: (snapshot) => snapshot,
      });
      if (!completed.ok) throw new Error(completed.reason);
      expect(completed.snapshot.quests[species.questId]).toEqual({
        status: 'complete',
        beatId: species.finalBeatId,
      });
      expect(completed.snapshot.flags).toContain(species.worldChangeFlag);
      if (species.finalItem !== undefined) {
        expect(
          completed.snapshot.bag.items.find(
            (stack) => stack.itemId === species.finalItem,
          ),
        ).toMatchObject({ itemId: species.finalItem, quantity: 1 });
      }
      expect(completed.events).toEqual([
        {
          type: 'beat-complete',
          questId: species.questId,
          beatId: species.finalBeatId,
        },
        { type: 'quest-complete', questId: species.questId },
      ]);
    });
  }
});

/* ------------------------------------------------------------------ */
/* Maps, rooms, and unique visibility                                 */
/* ------------------------------------------------------------------ */

function reachableTiles(
  map: RuntimeMapRecord,
  start: { readonly tileX: number; readonly tileY: number },
): Set<string> {
  const key = (x: number, y: number): string => `${x},${y}`;
  const seen = new Set<string>([key(start.tileX, start.tileY)]);
  const queue = [{ x: start.tileX, y: start.tileY }];
  while (queue.length > 0) {
    const node = queue.shift()!;
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const x = node.x + dx;
      const y = node.y + dy;
      const id = key(x, y);
      if (seen.has(id) || isTileBlocked(map, x, y)) continue;
      seen.add(id);
      queue.push({ x, y });
    }
  }
  return seen;
}

function adjacentReachable(
  bounds: { minX: number; minY: number; maxX: number; maxY: number },
  reachable: ReadonlySet<string>,
): boolean {
  for (let x = bounds.minX; x <= bounds.maxX; x += 1) {
    for (let y = bounds.minY; y <= bounds.maxY; y += 1) {
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        if (reachable.has(`${x + dx},${y + dy}`)) return true;
      }
    }
  }
  return false;
}

function startsFor(
  map: RuntimeMapRecord,
  anchors?: readonly string[],
): { tileX: number; tileY: number }[] {
  const wanted = new Set(anchors ?? []);
  const starts = map.spawns
    .filter(
      (spawn) =>
        (anchors === undefined && spawn.role === 'player-start') ||
        (anchors !== undefined && wanted.has(spawn.anchorId)),
    )
    .map((spawn) => ({ tileX: spawn.tileX, tileY: spawn.tileY }));
  if (starts.length === 0) {
    throw new Error(
      `No BFS start found for ${map.id} (${anchors === undefined ? 'player-start' : anchors.join(', ')}).`,
    );
  }
  return starts;
}

function reachableFrom(
  map: RuntimeMapRecord,
  anchors?: readonly string[],
): Set<string> {
  const union = new Set<string>();
  for (const start of startsFor(map, anchors)) {
    for (const tile of reachableTiles(map, start)) union.add(tile);
  }
  return union;
}

describe('Gen VI-A confrontation rooms and lair wiring', () => {
  for (const species of SPECIES) {
    it(`${species.speciesId} gates the lair entrance and authors one interior room with the unique node`, async () => {
      const field = await world.loadMap(species.fieldMap);
      expect(
        field.objects.find((object) => object.id === species.fieldEntranceId),
      ).toMatchObject({
        kind: 'transition',
        trigger: 'enter',
        visibleWhenFlag: species.openFlag,
        target: {
          zoneId: species.zoneId,
          subAreaId: species.roomId,
          anchorId: `${species.roomPrefix}-entry`,
        },
      });
      expect(field.objects).toContainEqual(
        expect.objectContaining({
          kind: 'site',
          id: species.lairId,
          siteKind: 'lair',
        }),
      );
      const approach = {
        tileX: species.entranceApproach.tileX,
        tileY: species.entranceApproach.tileY,
        facing: species.entranceApproach.direction,
      };
      expect(
        stepPlayer(field, approach, species.entranceApproach.direction, new Set())
          .transition,
      ).toBeNull();
      expect(
        stepPlayer(
          field,
          approach,
          species.entranceApproach.direction,
          new Set([species.openFlag]),
        ).transition?.id,
      ).toBe(species.fieldEntranceId);
      expect(field.spawns).toContainEqual(
        expect.objectContaining({
          role: 'entry',
          anchorId: species.fieldReturnAnchor,
        }),
      );

      const index = world.worldIndexByMapId[species.roomId];
      expect(index).toMatchObject({ fastTravel: 'disabled' });
      expect(index?.fastTravelReason).toBeTruthy();
      const room = await world.loadMap(species.roomId);
      expect(room.environment).toBe('interior');
      expect(room.spawns).toContainEqual(
        expect.objectContaining({
          id: `${species.roomPrefix}-${species.speciesId}`,
          role: 'unique',
          referenceId: species.speciesId,
        }),
      );
      expect(room.spawns).toContainEqual(
        expect.objectContaining({
          role: 'entry',
          anchorId: `${species.roomPrefix}-entry`,
        }),
      );
      expect(room.objects).toContainEqual(
        expect.objectContaining({
          kind: 'transition',
          id: `${species.roomPrefix}-exit`,
          target: {
            zoneId: species.zoneId,
            subAreaId: species.fieldMap,
            anchorId: species.fieldReturnAnchor,
          },
        }),
      );
      expect(room.objects).toContainEqual(
        expect.objectContaining({
          kind: 'prop',
          visibleWhenFlag: species.worldChangeFlag,
        }),
      );
      expect(
        room.objects.filter((object) => object.kind === 'light').length,
      ).toBeLessThanOrEqual(10);
      for (const object of room.objects) {
        if (
          object.kind === 'prop' &&
          object.interactionId !== undefined
        ) {
          expect(() => readInteraction(object.interactionId!)).not.toThrow();
        }
      }
    });

    it(`${species.speciesId} keeps the entry, unique tile, exit, lair site, and every trial object reachable`, async () => {
      const field = await world.loadMap(species.fieldMap);
      const fieldReachable = reachableFrom(field, species.fieldStartAnchors);
      const lair = field.objects.find(
        (object) => object.kind === 'site' && object.id === species.lairId,
      );
      if (lair === undefined || lair.kind === 'light') {
        throw new Error(`Missing ${species.lairId}.`);
      }
      expect(
        adjacentReachable(objectTileBounds(field, lair), fieldReachable),
      ).toBe(true);
      const entrance = field.objects.find(
        (object) => object.id === species.fieldEntranceId,
      );
      if (entrance === undefined || entrance.kind === 'light') {
        throw new Error(`Missing ${species.fieldEntranceId}.`);
      }
      expect(
        adjacentReachable(objectTileBounds(field, entrance), fieldReachable),
      ).toBe(true);

      const room = await world.loadMap(species.roomId);
      const roomEntry = room.spawns.find(
        (spawn) => spawn.anchorId === `${species.roomPrefix}-entry`,
      )!;
      const unique = room.spawns.find((spawn) => spawn.role === 'unique')!;
      const roomReachable = reachableTiles(room, roomEntry);
      expect(roomReachable.has(`${unique.tileX},${unique.tileY}`)).toBe(true);
      const exit = room.objects.find(
        (object) =>
          object.kind === 'transition' &&
          object.id === `${species.roomPrefix}-exit`,
      );
      if (exit === undefined || exit.kind !== 'transition') {
        throw new Error(`Missing ${species.roomPrefix}-exit transition.`);
      }
      expect(adjacentReachable(objectTileBounds(room, exit), roomReachable)).toBe(
        true,
      );

      for (const group of species.trialObjects) {
        const map = await world.loadMap(group.mapId);
        const reachable = reachableFrom(map, group.startAnchors);
        for (const objectId of group.objectIds) {
          const object = map.objects.find(
            (candidate) => candidate.id === objectId,
          );
          expect(object, `${group.mapId}.${objectId}`).toBeDefined();
          if (object === undefined || object.kind === 'light') {
            throw new Error(`Missing interactable ${group.mapId}.${objectId}.`);
          }
          expect(
            adjacentReachable(objectTileBounds(map, object), reachable),
            `${group.mapId}.${objectId} is not reachable from its authored start`,
          ).toBe(true);
        }
      }
    });

    it(`${species.speciesId} shows the unique only at the confrontation stage with an unacquired slot`, async () => {
      const room = await world.loadMap(species.roomId);
      const lead = replaceSaveBody(
        speciesSlot(fixture, species.speciesId, 'unacquired'),
        {
          quests: {
            [species.questId]: {
              status: 'active',
              beatId: species.beatIds[0]!,
            },
          },
        },
      );
      expect(
        resolveActiveUniqueSpawns({
          map: room,
          snapshot: lead,
          catalog: quests,
          game,
        }),
      ).toEqual([]);
      const trial = replaceSaveBody(lead, {
        quests: {
          [species.questId]: {
            status: 'active',
            beatId: species.beatIds[1]!,
          },
        },
      });
      expect(
        resolveActiveUniqueSpawns({
          map: room,
          snapshot: trial,
          catalog: quests,
          game,
        }),
      ).toEqual([]);
      const confrontation = replaceSaveBody(lead, {
        quests: {
          [species.questId]: {
            status: 'active',
            beatId: species.finalBeatId,
          },
        },
      });
      expect(
        resolveActiveUniqueSpawns({
          map: room,
          snapshot: confrontation,
          catalog: quests,
          game,
        }),
      ).toEqual([
        expect.objectContaining({
          spawnId: `${species.roomPrefix}-${species.speciesId}`,
          speciesId: species.speciesId,
          level: species.level,
        }),
      ]);
      const acquired = speciesSlot(
        confrontation,
        species.speciesId,
        'acquired',
      );
      expect(
        resolveActiveUniqueSpawns({
          map: room,
          snapshot: acquired,
          catalog: quests,
          game,
        }),
      ).toEqual([]);
    });
  }

  it('puts exactly one unique spawn node per species in the authored corpus', () => {
    const mapsDir = path.join(repoRoot, 'content/maps');
    const uniqueBySpecies = new Map<string, string[]>();
    for (const file of readdirSync(mapsDir).filter((name) =>
      name.endsWith('.tmj'),
    )) {
      const map = JSON.parse(readFileSync(path.join(mapsDir, file), 'utf8'));
      const id =
        map.properties.find((p: any) => p.name === 'id')?.value ??
        file.replace(/\.tmj$/, '');
      for (const layer of map.layers) {
        if (layer.type !== 'objectgroup') continue;
        for (const object of layer.objects) {
          const props: Record<string, unknown> = Object.fromEntries(
            (object.properties ?? []).map((p: any) => [p.name, p.value]),
          );
          if (props.role !== 'unique') continue;
          const speciesId = String(props.referenceId);
          const owners = uniqueBySpecies.get(speciesId) ?? [];
          owners.push(id);
          uniqueBySpecies.set(speciesId, owners);
        }
      }
    }
    for (const species of SPECIES) {
      expect(uniqueBySpecies.get(species.speciesId)).toEqual([species.roomId]);
    }
  });
});

/* ------------------------------------------------------------------ */
/* Runtime production content                                        */
/* ------------------------------------------------------------------ */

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
    random: zeroRandom(),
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

function boostedSave(
  species: SpeciesCase,
  beatId: string,
  flags: readonly string[],
  location: LocationState,
): SaveSnapshot {
  const party = fixture.party.instances.map((instance) => {
    if (instance.id !== 'pokemon-1') return instance;
    const speciesFacts = game.progression.species[instance.speciesId];
    if (speciesFacts === undefined) throw new Error('Missing Eevee species facts.');
    const leveled = {
      ...instance,
      level: 50,
      experience: experienceForLevel(speciesFacts.growthRate, 50),
    };
    const maxHp = calculateInstanceStats(leveled, game.progression).maxHp;
    return { ...leveled, currentHp: maxHp };
  });
  return replaceSaveBody(
    speciesSlot(fixture, species.speciesId, 'unacquired'),
    {
      party: { instances: party },
      location,
      lastHealingPoint: location,
      quests: { [species.questId]: { status: 'active', beatId } },
      flags: [...new Set([...fixture.flags, ...flags])],
      bag: {
        items: [{ itemId: 'master-ball', quantity: 1 }],
        keyItems: [],
        tms: [],
      },
    },
  );
}

async function advanceDialogue(controller: AppController): Promise<void> {
  for (let guard = 0; guard < 20; guard += 1) {
    if (controller.store.getState().dialogue === null) return;
    controller.dispatch({ type: 'dialogue.advance' });
  }
  throw new Error('The dialogue did not finish.');
}

async function walkToUnique(controller: AppController): Promise<void> {
  for (let step = 1; step <= 7; step += 1) {
    if (controller.store.getState().battle !== null) break;
    controller.dispatch({ type: 'world.step', direction: 'up' });
    await until(() => {
      const state = controller.store.getState();
      return (
        state.battle !== null || state.world?.player.tileY === 10 - step
      );
    });
  }
  await until(() => controller.store.getState().battle !== null);
}

describe('Gen VI-A runtime trials and capture', () => {
  for (const species of SPECIES) {
    it(`${species.speciesId} runs its first ordered trial step through the production interaction and autosaves`, async () => {
      const runtime = species.orderedFirstRuntime;
      const snapshot = boostedSave(species, runtime.beatId, [], {
        zoneId: runtime.zoneId,
        subAreaId: runtime.subAreaId,
        anchorId: runtime.anchorId,
      });
      const { controller, memory } = await openJourney(snapshot);
      await faceAndInteractDismissingTriggers(controller, runtime.objectId);
      let state = controller.store.getState();
      expect(state.error).toBeNull();
      expect(state.save?.flags).toContain(runtime.heldFlag);
      expect(state.save?.quests[species.questId]).toEqual({
        status: 'active',
        beatId: runtime.beatId,
      });
      expect(state.dialogue?.variantId).toBe('held');
      await advanceDialogue(controller);
      await until(() => controller.store.getState().dialogue === null);
      expect(await controller.commitAutosave('quest-beat')).toMatchObject({
        ok: true,
      });
      expect(memory.stored.get('slot-1')?.[0]?.snapshot.flags).toContain(
        runtime.heldFlag,
      );
      controller.dispose();
    });

    it(`${species.speciesId} captures the level-${species.level} unique and commits slot, dex, quest, world change, and stinger`, async () => {
      const snapshot = boostedSave(
        species,
        species.finalBeatId,
        species.finalTrialFlags,
        {
          zoneId: species.zoneId,
          subAreaId: species.roomId,
          anchorId: `${species.roomPrefix}-entry`,
        },
      );
      const { controller, memory, audio } = await openJourney(snapshot);
      let state = controller.store.getState();
      expect(state.world?.mapId).toBe(species.roomId);
      expect(state.world?.fastTravelDisabledReason).toBeTruthy();
      expect(
        state.world?.spawns.uniqueSpawns?.map((spawn) => spawn.spawnId),
      ).toContain(`${species.roomPrefix}-${species.speciesId}`);

      await walkToUnique(controller);
      state = controller.store.getState();
      expect(state.battle?.kind).toBe('unique');
      expect(state.battle?.state.ai.tier).toBe('wild');
      expect(state.battle?.state.opponent.party[0]).toMatchObject({
        speciesId: species.speciesId,
        level: species.level,
      });
      expect(
        state.save?.dexRecords.find(
          (record) => record.speciesId === species.speciesId,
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
      expect(state.save?.quests[species.questId]).toEqual({
        status: 'complete',
        beatId: species.finalBeatId,
      });
      expect(state.save?.flags).toContain(species.worldChangeFlag);
      expect(
        state.save?.bag.items.some((stack) => stack.itemId === 'master-ball'),
      ).toBe(false);
      if (species.finalItem !== undefined) {
        expect(
          state.save?.bag.items.find(
            (stack) => stack.itemId === species.finalItem,
          ),
        ).toMatchObject({ itemId: species.finalItem, quantity: 1 });
      }
      const caught = [
        ...(state.save?.party.instances ?? []),
        ...(state.save?.boxes.boxes.flatMap((box) => box.instances) ?? []),
      ].find((instance) => instance.speciesId === species.speciesId);
      expect(caught).toMatchObject({ level: species.level });
      expect(
        state.save?.uniqueSlots.find(
          (slot) => slot.speciesId === species.speciesId,
        ),
      ).toMatchObject({ state: 'acquired', ownerInstanceId: caught?.id });
      expect(
        state.save?.dexRecords.find(
          (record) => record.speciesId === species.speciesId,
        ),
      ).toMatchObject({ seen: true, caught: true });

      expect(memory.stored.get('slot-1')).toHaveLength(2);
      const stored = memory.stored.get('slot-1')?.[0]?.snapshot;
      expect(stored?.quests[species.questId]).toEqual({
        status: 'complete',
        beatId: species.finalBeatId,
      });
      expect(stored?.flags).toContain(species.worldChangeFlag);
      expect(
        stored?.uniqueSlots.find(
          (slot) => slot.speciesId === species.speciesId,
        )?.state,
      ).toBe('acquired');
      expect(stored && validateSaveSnapshot(stored, content.facts)).toEqual([]);

      if (species.finalItem !== undefined) {
        // The delivered Zygarde Cube drives the accepted 10% form change and
        // registers the system-owned 10% variant flag on first obtain.
        expect(
          stored?.bag.items.find((stack) => stack.itemId === species.finalItem),
        ).toMatchObject({ itemId: species.finalItem, quantity: 1 });
        const changed = useItemOnParty(
          stored!,
          species.finalItem,
          {
            instanceId: caught!.id,
            formKey: 'zygarde-10',
          },
          game,
        );
        expect(changed.ok).toBe(true);
        if (changed.ok) {
          const switched = [
            ...changed.snapshot.party.instances,
            ...changed.snapshot.boxes.boxes.flatMap((box) => box.instances),
          ].find((instance) => instance.id === caught!.id);
          expect(switched).toMatchObject({ formKey: 'zygarde-10' });
          expect(
            changed.snapshot.dexRecords.find(
              (record) => record.speciesId === species.speciesId,
            )?.obtainedVariantFlags,
          ).toContain('zygarde-10');
          // The Cube is permanent and never consumed.
          expect(
            changed.snapshot.bag.items.find(
              (stack) => stack.itemId === species.finalItem,
            ),
          ).toMatchObject({ itemId: species.finalItem, quantity: 1 });
        }
      }

      const journal = selectJournalView(state, quests);
      expect(
        journal.entries.find((entry) => entry.id === species.questId),
      ).toMatchObject({
        kind: 'quest',
        category: 'legendary-mythical',
        status: 'complete',
      });
      controller.dispose();
    });

    it(`${species.speciesId} retreats without acquiring, keeps the same instance, and reloads before acquisition`, async () => {
      const snapshot = boostedSave(
        species,
        species.finalBeatId,
        species.finalTrialFlags,
        {
          zoneId: species.zoneId,
          subAreaId: species.roomId,
          anchorId: `${species.roomPrefix}-entry`,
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
      expect(state.save?.quests[species.questId]).toEqual({
        status: 'active',
        beatId: species.finalBeatId,
      });
      expect(
        state.save?.uniqueSlots.find(
          (slot) => slot.speciesId === species.speciesId,
        )?.state,
      ).toBe('unacquired');
      expect(
        state.world?.spawns.uniqueSpawns?.map((spawn) => spawn.spawnId),
      ).toContain(`${species.roomPrefix}-${species.speciesId}`);
      const failed = memory.stored.get('slot-1')?.[0]?.snapshot;
      expect(failed?.quests[species.questId]).toEqual({
        status: 'active',
        beatId: species.finalBeatId,
      });
      expect(
        failed?.uniqueSlots.find(
          (slot) => slot.speciesId === species.speciesId,
        )?.state,
      ).toBe('unacquired');
      expect(failed && validateSaveSnapshot(failed, content.facts)).toEqual([]);

      controller.dispatch({ type: 'battle.end' });
      await until(() => controller.store.getState().battle === null);
      state = controller.store.getState();
      expect(
        state.world?.spawns.uniqueSpawns?.map((spawn) => spawn.spawnId),
      ).toContain(`${species.roomPrefix}-${species.speciesId}`);
      controller.dispose();

      const reloaded = await resumeJourney(memory);
      const reloadedState = reloaded.controller.store.getState();
      expect(reloadedState.world?.mapId).toBe(species.roomId);
      expect(reloadedState.save?.quests[species.questId]).toEqual({
        status: 'active',
        beatId: species.finalBeatId,
      });
      expect(
        reloadedState.save?.uniqueSlots.find(
          (slot) => slot.speciesId === species.speciesId,
        )?.state,
      ).toBe('unacquired');
      expect(
        reloadedState.world?.spawns.uniqueSpawns?.map(
          (spawn) => spawn.spawnId,
        ),
      ).toContain(`${species.roomPrefix}-${species.speciesId}`);
      reloaded.controller.dispose();
    });
  }

  it('Xerneas\'s prompt trial takes option zero as the token and option one as the reset', async () => {
    const xerneas = SPECIES.find((species) => species.speciesId === 'xerneas')!;
    const runtime = xerneas.promptFirstRuntime!;
    for (const [optionIndex, expectedFlag, absentFlag] of [
      [0, runtime.heldFlag, runtime.unheldFlag],
      [1, runtime.unheldFlag, runtime.heldFlag],
    ] as const) {
      const snapshot = boostedSave(xerneas, runtime.beatId, [], {
        zoneId: runtime.zoneId,
        subAreaId: runtime.subAreaId,
        anchorId: runtime.anchorId,
      });
      const { controller } = await openJourney(snapshot);
      await faceAndInteractDismissingTriggers(controller, runtime.objectId);
      for (let guard = 0; guard < 10; guard += 1) {
        if (selectDialogueView(controller.store.getState())?.kind === 'prompt') {
          break;
        }
        controller.dispatch({ type: 'dialogue.advance' });
        await until(() => !controller.store.getState().busy);
      }
      expect(selectDialogueView(controller.store.getState())?.kind).toBe(
        'prompt',
      );
      controller.dispatch({ type: 'dialogue.choose', optionIndex });
      await until(() => !controller.store.getState().busy);
      const state = controller.store.getState();
      expect(state.save?.flags).toContain(expectedFlag);
      expect(state.save?.flags).not.toContain(absentFlag);
      expect(state.save?.quests[xerneas.questId]).toEqual({
        status: 'active',
        beatId: runtime.beatId,
      });
      controller.dispose();
    }
  });
});

/* ------------------------------------------------------------------ */
/* Negative validator mutations                                       */
/* ------------------------------------------------------------------ */

function questPath(contentDir: string, questId: string): string {
  return path.join(path.dirname(contentDir), 'quests/quests', `${questId}.json`);
}

function interactionPath(contentDir: string, interactionId: string): string {
  return path.join(
    path.dirname(contentDir),
    'quests/interactions',
    `${interactionId}.json`,
  );
}

function flagsPath(contentDir: string): string {
  return path.join(path.dirname(contentDir), 'quests/flags.json');
}

describe('Gen VI-A validator mutations', () => {
  it('emits QST-UNIQUE when Xerneas drops acquireUnique', () => {
    const contentDir = copyProductionContent();
    editJson(questPath(contentDir, 'legendary.xerneas'), (value) => {
      value.beats[4].effects = value.beats[4].effects.filter(
        (effect: any) => effect.acquireUnique === undefined,
      );
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-UNIQUE',
      'quests/legendary.xerneas.json.beats[4].effects',
    );
  });

  it('emits QST-UNIQUE when Yveltal drifts from the Old Cemetery level band', () => {
    const contentDir = copyProductionContent();
    editJson(questPath(contentDir, 'legendary.yveltal'), (value) => {
      value.uniqueEncounter.level = 17;
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-UNIQUE',
      'quests/legendary.yveltal.json.uniqueEncounter.level',
    );
  });

  it('emits QST-LEAD when Zygarde loses its environmental lead source', () => {
    const contentDir = copyProductionContent();
    editJson(interactionPath(contentDir, 'zygarde-dim-caches-read'), (value) => {
      value.effects = value.effects.filter(
        (effect: any) => effect.discoverQuest === undefined,
      );
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-LEAD',
      'quests/legendary.zygarde.json.leads[1].source',
    );
  });

  it('emits QST-HANDLER for an unregistered Xerneas trial handler', () => {
    const contentDir = copyProductionContent();
    editJson(interactionPath(contentDir, 'xerneas-plant-orchard'), (value) => {
      value.handlerId = 'legendary.xerneas.unknown';
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-HANDLER',
      'interactions/xerneas-plant-orchard.json.handlerId',
    );
  });

  it('emits QST-FLAG when the Yveltal year handler stops producing its flags', () => {
    const contentDir = copyProductionContent();
    for (const interactionId of [
      'yveltal-fisher-grave',
      'yveltal-scholar-grave',
      'yveltal-child-grave',
    ]) {
      editJson(interactionPath(contentDir, interactionId), (value) => {
        delete value.handlerId;
      });
    }
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-FLAG',
      expect.stringContaining('flags.json'),
    );
  });

  it('emits QST-GATE when Zygarde progression reads a badge', () => {
    const contentDir = copyProductionContent();
    editJson(questPath(contentDir, 'legendary.zygarde'), (value) => {
      value.beats[2].objectives[0].doneWhen = {
        all: [
          {
            countAtLeast: {
              flags: [
                'legendary.zygarde.stone-life-held',
                'legendary.zygarde.stone-loss-held',
                'legendary.zygarde.stone-order-held',
              ],
              n: 3,
            },
          },
          { badgeAtLeast: 1 },
        ],
      };
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-GATE',
      'quests/legendary.zygarde.json.beats[2].objectives[0].doneWhen.all[1].badgeAtLeast',
    );
  });

  it('emits QST-HANDLER when a handler declares a write outside its flag owner scope', () => {
    const contentDir = copyProductionContent();
    editJson(flagsPath(contentDir), (value) => {
      const flag = value.flags.find(
        (entry: any) => entry.id === 'legendary.xerneas.plant-orchard-held',
      );
      flag.owner = 'world';
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-HANDLER',
      expect.stringContaining(
        'handlers.legendary.xerneas.rootheart-planting.allowedFlagWrites[0]',
      ),
    );
  });
});
