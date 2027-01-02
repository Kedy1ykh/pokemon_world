import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  acquire,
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
  validateSaveSnapshot,
  type BattleContent,
  type GameContent,
  type LegendaryMythicalQuest,
  type LocationState,
  type NewPokemonInstance,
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
  waitUntil(predicate, 'The expected Gen VII-B state was not reached.');

interface OrderedTrial {
  readonly handlerId: string;
  readonly interactionIds: readonly string[];
  readonly heldFlags: readonly string[];
  readonly resetFlags: readonly string[];
}

interface FlagStep {
  readonly interactionId: string;
  readonly flags: readonly string[];
}

interface RuntimeTrialCase {
  readonly mapId: string;
  readonly subAreaId: string;
  readonly anchorId: string;
  readonly objectId: string;
  readonly beatId: string;
  readonly seedFlags: readonly string[];
  readonly expectedFlags: readonly string[];
  readonly variantId: string;
}

/** One authored species row for the batch, mirroring the accepted design. */
interface SpeciesCase {
  readonly questId: string;
  readonly speciesId: string;
  readonly title: string;
  readonly level: number;
  readonly site: { readonly lairId: string };
  readonly lairId: string;
  readonly roomId: string;
  readonly roomPrefix: string;
  readonly zoneId: string;
  readonly fieldMap: string;
  readonly fieldSubAreaId: string;
  readonly openFlag: string;
  readonly worldChangeFlag: string;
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
  readonly orderedTrials: readonly OrderedTrial[];
  readonly flagSteps: readonly {
    readonly handlerId: string;
    readonly steps: readonly FlagStep[];
  }[];
  readonly handlerDecls: readonly {
    readonly id: string;
    readonly effectKinds: readonly string[];
    readonly flags: readonly string[];
  }[];
  readonly trialObjects: readonly {
    readonly mapId: string;
    readonly objectIds: readonly string[];
    readonly startAnchor?: string;
  }[];
  readonly runtimeTrials: readonly RuntimeTrialCase[];
  readonly entranceApproach: {
    readonly tileX: number;
    readonly tileY: number;
    readonly direction: 'up' | 'down' | 'left' | 'right';
  };
  readonly fieldEntranceId: string;
  readonly fieldReturnAnchor: string;
  readonly socialLead: {
    readonly interactionId: string;
    readonly castId: string;
    readonly flag: string;
    readonly folded: boolean;
  };
  readonly environmentalLead: {
    readonly interactionId: string;
    readonly flag: string;
  };
}

const BULU_LEAD = [
  'world.tapu-bulu.orchard-keeper-heard',
  'world.tapu-bulu.fire-bowls-read',
  'world.tapu-bulu.blessing-stone-read',
] as const;
const FINI_LEAD = [
  'world.tapu-fini.shrine-keeper-heard',
  'world.tapu-fini.mist-read',
  'world.tapu-fini.hope-lantern-read',
] as const;
const COSMOG_LEAD = [
  'world.cosmog.star-reader-heard',
  'world.cosmog.fallen-star-read',
  'world.cosmog.wormhole-read',
] as const;
const COSMOEM_LEAD = [
  'world.cosmoem.star-counter-heard',
  'world.cosmoem.star-mirrors-read',
  'world.cosmoem.cocoon-read',
] as const;

const BULU_SEEDS = [
  'legendary.tapu-bulu.seed-first-fruit-held',
  'legendary.tapu-bulu.seed-blossom-held',
  'legendary.tapu-bulu.seed-grain-held',
] as const;
const BULU_SEEDS_RESET = [
  'legendary.tapu-bulu.seed-first-fruit-unheld',
  'legendary.tapu-bulu.seed-blossom-unheld',
  'legendary.tapu-bulu.seed-grain-unheld',
] as const;
const BULU_OFFERINGS = [
  'legendary.tapu-bulu.offering-first-fruit-held',
  'legendary.tapu-bulu.offering-blossom-held',
  'legendary.tapu-bulu.offering-grain-held',
] as const;
const BULU_OFFERINGS_RESET = [
  'legendary.tapu-bulu.offering-first-fruit-unheld',
  'legendary.tapu-bulu.offering-blossom-unheld',
  'legendary.tapu-bulu.offering-grain-unheld',
] as const;
const BULU_FIRES = [
  'legendary.tapu-bulu.fire-first-fruit-held',
  'legendary.tapu-bulu.fire-blossom-held',
  'legendary.tapu-bulu.fire-grain-held',
] as const;
const BULU_FIRES_RESET = [
  'legendary.tapu-bulu.fire-first-fruit-unheld',
  'legendary.tapu-bulu.fire-blossom-unheld',
  'legendary.tapu-bulu.fire-grain-unheld',
] as const;

const FINI_TIDES = [
  'legendary.tapu-fini.tide-ebb',
  'legendary.tapu-fini.tide-slack',
  'legendary.tapu-fini.tide-flood',
] as const;
const FINI_VEILS = [
  'legendary.tapu-fini.veil-ebb-held',
  'legendary.tapu-fini.veil-slack-held',
  'legendary.tapu-fini.veil-flood-held',
] as const;
const FINI_VEILS_RESET = [
  'legendary.tapu-fini.veil-ebb-unheld',
  'legendary.tapu-fini.veil-slack-unheld',
  'legendary.tapu-fini.veil-flood-unheld',
] as const;
const FINI_STONES = [
  'legendary.tapu-fini.tide-stone-ebb-held',
  'legendary.tapu-fini.tide-stone-slack-held',
  'legendary.tapu-fini.tide-stone-flood-held',
] as const;
const FINI_STONES_RESET = [
  'legendary.tapu-fini.tide-stone-ebb-unheld',
  'legendary.tapu-fini.tide-stone-slack-unheld',
  'legendary.tapu-fini.tide-stone-flood-unheld',
] as const;

const COSMOG_SIGNS = [
  'legendary.cosmog.star-sign-light',
  'legendary.cosmog.star-sign-warmth',
  'legendary.cosmog.star-sign-stillness',
] as const;
const COSMOG_OFFERINGS = [
  'legendary.cosmog.offering-light-held',
  'legendary.cosmog.offering-warmth-held',
  'legendary.cosmog.offering-stillness-held',
] as const;
const COSMOG_OFFERINGS_RESET = [
  'legendary.cosmog.offering-light-unheld',
  'legendary.cosmog.offering-warmth-unheld',
  'legendary.cosmog.offering-stillness-unheld',
] as const;
const COSMOG_LAMPS = [
  'legendary.cosmog.lamp-light-held',
  'legendary.cosmog.lamp-warmth-held',
  'legendary.cosmog.lamp-stillness-held',
] as const;
const COSMOG_LAMPS_RESET = [
  'legendary.cosmog.lamp-light-unheld',
  'legendary.cosmog.lamp-warmth-unheld',
  'legendary.cosmog.lamp-stillness-unheld',
] as const;

const COSMOEM_MIRRORS = [
  'legendary.cosmoem.mirror-first-held',
  'legendary.cosmoem.mirror-second-held',
  'legendary.cosmoem.mirror-third-held',
] as const;
const COSMOEM_MIRRORS_RESET = [
  'legendary.cosmoem.mirror-first-unheld',
  'legendary.cosmoem.mirror-second-unheld',
  'legendary.cosmoem.mirror-third-unheld',
] as const;
const COSMOEM_TITHE = [
  'legendary.cosmoem.tithe-first-held',
  'legendary.cosmoem.tithe-second-held',
  'legendary.cosmoem.tithe-third-held',
] as const;
const COSMOEM_TITHE_RESET = [
  'legendary.cosmoem.tithe-first-unheld',
  'legendary.cosmoem.tithe-second-unheld',
  'legendary.cosmoem.tithe-third-unheld',
] as const;
const COSMOEM_WARDS = [
  'legendary.cosmoem.ward-first-held',
  'legendary.cosmoem.ward-second-held',
  'legendary.cosmoem.ward-third-held',
] as const;
const COSMOEM_WARDS_RESET = [
  'legendary.cosmoem.ward-first-unheld',
  'legendary.cosmoem.ward-second-unheld',
  'legendary.cosmoem.ward-third-unheld',
] as const;

const SPECIES: readonly SpeciesCase[] = [
  {
    questId: 'legendary.tapu-bulu',
    speciesId: 'tapu-bulu',
    title: 'The Barren Terraces',
    level: 32,
    site: { lairId: 'overgrown-temple-lair' },
    lairId: 'overgrown-temple-lair',
    roomId: 'overgrown-temple-harvest-court',
    roomPrefix: 'harvest-court',
    zoneId: 'canopy',
    fieldMap: 'overgrown-temple',
    fieldSubAreaId: 'overgrown-temple',
    openFlag: 'legendary.tapu-bulu.harvest-court-open',
    worldChangeFlag: 'legendary.tapu-bulu.harvest-returns',
    beatIds: [
      'barren-terraces',
      'three-festival-seeds',
      'harvest-offerings',
      'festival-kindling',
      'harvest-court',
    ],
    beatRoles: ['lead', 'trial', 'trial', 'trial', 'confrontation'],
    signatureBeatId: 'festival-kindling',
    signatureId: 'legendary.tapu-bulu.festival-kindling',
    leadWorldFlags: [...BULU_LEAD],
    progression: [
      {
        addFlags: [...BULU_LEAD],
        expectBeat: 'three-festival-seeds',
        expectFlags: [],
      },
      {
        addFlags: [...BULU_SEEDS],
        expectBeat: 'harvest-offerings',
        expectFlags: ['legendary.tapu-bulu.kindling-order-learned'],
      },
      {
        addFlags: [...BULU_OFFERINGS],
        expectBeat: 'festival-kindling',
        expectFlags: [
          'legendary.tapu-bulu.offerings-set',
          'legendary.tapu-bulu.blessing-stone-awake',
        ],
      },
      {
        addFlags: [...BULU_FIRES],
        expectBeat: 'harvest-court',
        expectFlags: [
          'legendary.tapu-bulu.festival-kindling',
          'legendary.tapu-bulu.harvest-court-open',
        ],
      },
    ],
    finalBeatId: 'harvest-court',
    finalTrialFlags: [
      ...BULU_LEAD,
      ...BULU_SEEDS,
      'legendary.tapu-bulu.kindling-order-learned',
      ...BULU_OFFERINGS,
      'legendary.tapu-bulu.offerings-set',
      'legendary.tapu-bulu.blessing-stone-awake',
      ...BULU_FIRES,
      'legendary.tapu-bulu.festival-kindling',
      'legendary.tapu-bulu.harvest-court-open',
    ],
    orderedTrials: [
      {
        handlerId: 'legendary.tapu-bulu.festival-seeds',
        interactionIds: [
          'bulu-garden-first-fruit',
          'bulu-garden-blossom',
          'bulu-garden-grain',
        ],
        heldFlags: [...BULU_SEEDS],
        resetFlags: [...BULU_SEEDS_RESET],
      },
      {
        handlerId: 'legendary.tapu-bulu.harvest-offerings',
        interactionIds: [
          'bulu-offering-first-fruit',
          'bulu-offering-blossom',
          'bulu-offering-grain',
        ],
        heldFlags: [...BULU_OFFERINGS],
        resetFlags: [...BULU_OFFERINGS_RESET],
      },
      {
        handlerId: 'legendary.tapu-bulu.festival-kindling',
        interactionIds: [
          'bulu-fire-first-fruit',
          'bulu-fire-blossom',
          'bulu-fire-grain',
        ],
        heldFlags: [...BULU_FIRES],
        resetFlags: [...BULU_FIRES_RESET],
      },
    ],
    flagSteps: [],
    handlerDecls: [
      {
        id: 'legendary.tapu-bulu.festival-seeds',
        effectKinds: ['choose'],
        flags: [...BULU_SEEDS, ...BULU_SEEDS_RESET],
      },
      {
        id: 'legendary.tapu-bulu.harvest-offerings',
        effectKinds: ['choose'],
        flags: [...BULU_OFFERINGS, ...BULU_OFFERINGS_RESET],
      },
      {
        id: 'legendary.tapu-bulu.festival-kindling',
        effectKinds: ['choose'],
        flags: [...BULU_FIRES, ...BULU_FIRES_RESET],
      },
    ],
    trialObjects: [
      {
        mapId: 'overgrown-temple',
        objectIds: [
          'bulu-cold-fire-bowls',
          'bulu-idle-blessing-stone',
          'bulu-garden-first-fruit',
          'bulu-garden-blossom',
          'bulu-garden-grain',
          'bulu-offering-first-fruit',
          'bulu-offering-blossom',
          'bulu-offering-grain',
          'bulu-fire-first-fruit',
          'bulu-fire-blossom',
          'bulu-fire-grain',
        ],
      },
    ],
    runtimeTrials: [
      {
        mapId: 'overgrown-temple',
        subAreaId: 'overgrown-temple',
        anchorId: 'overgrown-temple-start',
        objectId: 'bulu-garden-first-fruit',
        beatId: 'three-festival-seeds',
        seedFlags: [...BULU_LEAD],
        expectedFlags: ['legendary.tapu-bulu.seed-first-fruit-held'],
        variantId: 'held',
      },
      {
        mapId: 'overgrown-temple',
        subAreaId: 'overgrown-temple',
        anchorId: 'overgrown-temple-start',
        objectId: 'bulu-offering-first-fruit',
        beatId: 'harvest-offerings',
        seedFlags: [...BULU_LEAD, ...BULU_SEEDS],
        expectedFlags: ['legendary.tapu-bulu.offering-first-fruit-held'],
        variantId: 'held',
      },
      {
        mapId: 'overgrown-temple',
        subAreaId: 'overgrown-temple',
        anchorId: 'overgrown-temple-start',
        objectId: 'bulu-fire-first-fruit',
        beatId: 'festival-kindling',
        seedFlags: [...BULU_LEAD, ...BULU_SEEDS, ...BULU_OFFERINGS],
        expectedFlags: ['legendary.tapu-bulu.fire-first-fruit-held'],
        variantId: 'held',
      },
    ],
    entranceApproach: { tileX: 15, tileY: 11, direction: 'up' },
    fieldEntranceId: 'overgrown-temple-harvest-court-entrance',
    fieldReturnAnchor: 'overgrown-temple-harvest-court-exit',
    socialLead: {
      interactionId: 'merrin-talk',
      castId: 'merrin',
      flag: 'world.tapu-bulu.orchard-keeper-heard',
      folded: true,
    },
    environmentalLead: {
      interactionId: 'bulu-cold-fire-bowls-read',
      flag: 'world.tapu-bulu.fire-bowls-read',
    },
  },
  {
    questId: 'legendary.tapu-fini',
    speciesId: 'tapu-fini',
    title: 'The Shrouded Shrine',
    level: 46,
    site: { lairId: 'island-shrines-lair' },
    lairId: 'island-shrines-lair',
    roomId: 'island-shrines-hope-spring',
    roomPrefix: 'hope-spring',
    zoneId: 'tideglass',
    fieldMap: 'island-shrines',
    fieldSubAreaId: 'island-shrines',
    openFlag: 'legendary.tapu-fini.hope-spring-open',
    worldChangeFlag: 'legendary.tapu-fini.shrine-road-clear',
    beatIds: [
      'shrouded-shrine',
      'three-tide-marks',
      'soul-lanterns-way',
      'mist-passage',
      'hope-spring',
    ],
    beatRoles: ['lead', 'trial', 'trial', 'trial', 'confrontation'],
    signatureBeatId: 'mist-passage',
    signatureId: 'legendary.tapu-fini.mist-passage',
    leadWorldFlags: [...FINI_LEAD],
    progression: [
      {
        addFlags: [...FINI_LEAD],
        expectBeat: 'three-tide-marks',
        expectFlags: [],
      },
      {
        addFlags: [...FINI_TIDES],
        expectBeat: 'soul-lanterns-way',
        expectFlags: ['legendary.tapu-fini.tide-order-learned'],
      },
      {
        addFlags: [
          'world.tapu-fini.soul-lantern-taken',
          ...FINI_VEILS,
        ],
        expectBeat: 'mist-passage',
        expectFlags: [
          'legendary.tapu-fini.veils-parted',
          'legendary.tapu-fini.mist-thinning',
        ],
      },
      {
        addFlags: [...FINI_STONES],
        expectBeat: 'hope-spring',
        expectFlags: [
          'legendary.tapu-fini.mist-parted',
          'legendary.tapu-fini.soul-crossed',
          'legendary.tapu-fini.hope-spring-open',
        ],
      },
    ],
    finalBeatId: 'hope-spring',
    finalTrialFlags: [
      ...FINI_LEAD,
      ...FINI_TIDES,
      'legendary.tapu-fini.tide-order-learned',
      'world.tapu-fini.soul-lantern-taken',
      ...FINI_VEILS,
      'legendary.tapu-fini.veils-parted',
      'legendary.tapu-fini.mist-thinning',
      ...FINI_STONES,
      'legendary.tapu-fini.mist-parted',
      'legendary.tapu-fini.soul-crossed',
      'legendary.tapu-fini.hope-spring-open',
    ],
    orderedTrials: [
      {
        handlerId: 'legendary.tapu-fini.soul-lantern',
        interactionIds: [
          'fini-veil-ebb',
          'fini-veil-slack',
          'fini-veil-flood',
        ],
        heldFlags: [...FINI_VEILS],
        resetFlags: [...FINI_VEILS_RESET],
      },
      {
        handlerId: 'legendary.tapu-fini.mist-passage',
        interactionIds: [
          'fini-tide-stone-ebb',
          'fini-tide-stone-slack',
          'fini-tide-stone-flood',
        ],
        heldFlags: [...FINI_STONES],
        resetFlags: [...FINI_STONES_RESET],
      },
    ],
    flagSteps: [
      {
        handlerId: 'legendary.tapu-fini.tide-marks',
        steps: [
          {
            interactionId: 'fini-tide-mark-ebb',
            flags: ['legendary.tapu-fini.tide-ebb'],
          },
          {
            interactionId: 'fini-tide-mark-slack',
            flags: ['legendary.tapu-fini.tide-slack'],
          },
          {
            interactionId: 'fini-tide-mark-flood',
            flags: ['legendary.tapu-fini.tide-flood'],
          },
        ],
      },
    ],
    handlerDecls: [
      {
        id: 'legendary.tapu-fini.tide-marks',
        effectKinds: ['setFlag'],
        flags: [...FINI_TIDES],
      },
      {
        id: 'legendary.tapu-fini.soul-lantern',
        effectKinds: ['choose'],
        flags: [...FINI_VEILS, ...FINI_VEILS_RESET],
      },
      {
        id: 'legendary.tapu-fini.mist-passage',
        effectKinds: ['choose'],
        flags: [...FINI_STONES, ...FINI_STONES_RESET],
      },
    ],
    trialObjects: [
      {
        mapId: 'island-shrines',
        objectIds: [
          'fini-sealed-mist',
          'fini-hope-lantern',
          'fini-soul-lantern',
          'fini-tide-mark-ebb',
          'fini-tide-mark-slack',
          'fini-tide-mark-flood',
          'fini-veil-ebb',
          'fini-veil-slack',
          'fini-veil-flood',
          'fini-tide-stone-ebb',
          'fini-tide-stone-slack',
          'fini-tide-stone-flood',
        ],
      },
    ],
    runtimeTrials: [
      {
        mapId: 'island-shrines',
        subAreaId: 'island-shrines',
        anchorId: 'island-shrines-start',
        objectId: 'fini-tide-mark-ebb',
        beatId: 'three-tide-marks',
        seedFlags: [...FINI_LEAD],
        expectedFlags: ['legendary.tapu-fini.tide-ebb'],
        variantId: 'read',
      },
      {
        mapId: 'island-shrines',
        subAreaId: 'island-shrines',
        anchorId: 'island-shrines-start',
        objectId: 'fini-soul-lantern',
        beatId: 'soul-lanterns-way',
        seedFlags: [...FINI_LEAD, ...FINI_TIDES],
        expectedFlags: ['world.tapu-fini.soul-lantern-taken'],
        variantId: 'taken',
      },
      {
        mapId: 'island-shrines',
        subAreaId: 'island-shrines',
        anchorId: 'island-shrines-start',
        objectId: 'fini-veil-ebb',
        beatId: 'soul-lanterns-way',
        seedFlags: [
          ...FINI_LEAD,
          ...FINI_TIDES,
          'world.tapu-fini.soul-lantern-taken',
        ],
        expectedFlags: ['legendary.tapu-fini.veil-ebb-held'],
        variantId: 'held',
      },
      {
        mapId: 'island-shrines',
        subAreaId: 'island-shrines',
        anchorId: 'island-shrines-start',
        objectId: 'fini-tide-stone-ebb',
        beatId: 'mist-passage',
        seedFlags: [
          ...FINI_LEAD,
          ...FINI_TIDES,
          'world.tapu-fini.soul-lantern-taken',
          ...FINI_VEILS,
        ],
        expectedFlags: ['legendary.tapu-fini.tide-stone-ebb-held'],
        variantId: 'held',
      },
    ],
    entranceApproach: { tileX: 12, tileY: 11, direction: 'up' },
    fieldEntranceId: 'island-shrines-hope-spring-entrance',
    fieldReturnAnchor: 'island-shrines-hope-spring-exit',
    socialLead: {
      interactionId: 'isla-talk',
      castId: 'isla',
      flag: 'world.tapu-fini.shrine-keeper-heard',
      folded: true,
    },
    environmentalLead: {
      interactionId: 'fini-sealed-mist-read',
      flag: 'world.tapu-fini.mist-read',
    },
  },
  {
    questId: 'legendary.cosmog',
    speciesId: 'cosmog',
    title: "The Fallen Star's Cry",
    level: 26,
    site: { lairId: 'starfall-sinkhole-lair' },
    lairId: 'starfall-sinkhole-lair',
    roomId: 'starfall-sinkhole-nebula-cradle',
    roomPrefix: 'nebula-cradle',
    zoneId: 'sunscar',
    fieldMap: 'starfall-sinkhole',
    fieldSubAreaId: 'starfall-sinkhole',
    openFlag: 'legendary.cosmog.nebula-cradle-open',
    worldChangeFlag: 'legendary.cosmog.oasis-stabilized',
    beatIds: [
      'fallen-stars-cry',
      'three-star-signs',
      'cradle-calm',
      'oasis-lamps',
      'nebula-cradle',
    ],
    beatRoles: ['lead', 'trial', 'trial', 'trial', 'confrontation'],
    signatureBeatId: 'cradle-calm',
    signatureId: 'legendary.cosmog.cradle-calm',
    leadWorldFlags: [...COSMOG_LEAD],
    progression: [
      {
        addFlags: [...COSMOG_LEAD],
        expectBeat: 'three-star-signs',
        expectFlags: [],
      },
      {
        addFlags: [...COSMOG_SIGNS],
        expectBeat: 'cradle-calm',
        expectFlags: ['legendary.cosmog.calming-order-learned'],
      },
      {
        addFlags: [...COSMOG_OFFERINGS],
        expectBeat: 'oasis-lamps',
        expectFlags: [
          'legendary.cosmog.cradle-calm',
          'legendary.cosmog.wormhole-closed',
          'legendary.cosmog.nebula-cradle-open',
        ],
      },
      {
        addFlags: [...COSMOG_LAMPS],
        expectBeat: 'nebula-cradle',
        expectFlags: [
          'legendary.cosmog.oasis-lamps-lit',
          'legendary.cosmog.oasis-steady',
        ],
      },
    ],
    finalBeatId: 'nebula-cradle',
    finalTrialFlags: [
      ...COSMOG_LEAD,
      ...COSMOG_SIGNS,
      'legendary.cosmog.calming-order-learned',
      ...COSMOG_OFFERINGS,
      'legendary.cosmog.cradle-calm',
      'legendary.cosmog.wormhole-closed',
      'legendary.cosmog.nebula-cradle-open',
      ...COSMOG_LAMPS,
      'legendary.cosmog.oasis-lamps-lit',
      'legendary.cosmog.oasis-steady',
    ],
    orderedTrials: [
      {
        handlerId: 'legendary.cosmog.cradle-calm',
        interactionIds: [
          'cosmog-offering-light',
          'cosmog-offering-warmth',
          'cosmog-offering-stillness',
        ],
        heldFlags: [...COSMOG_OFFERINGS],
        resetFlags: [...COSMOG_OFFERINGS_RESET],
      },
      {
        handlerId: 'legendary.cosmog.oasis-lamps',
        interactionIds: [
          'cosmog-lamp-light',
          'cosmog-lamp-warmth',
          'cosmog-lamp-stillness',
        ],
        heldFlags: [...COSMOG_LAMPS],
        resetFlags: [...COSMOG_LAMPS_RESET],
      },
    ],
    flagSteps: [
      {
        handlerId: 'legendary.cosmog.star-signs',
        steps: [
          {
            interactionId: 'cosmog-star-sign-light',
            flags: ['legendary.cosmog.star-sign-light'],
          },
          {
            interactionId: 'cosmog-star-sign-warmth',
            flags: ['legendary.cosmog.star-sign-warmth'],
          },
          {
            interactionId: 'cosmog-star-sign-stillness',
            flags: ['legendary.cosmog.star-sign-stillness'],
          },
        ],
      },
    ],
    handlerDecls: [
      {
        id: 'legendary.cosmog.star-signs',
        effectKinds: ['setFlag'],
        flags: [...COSMOG_SIGNS],
      },
      {
        id: 'legendary.cosmog.cradle-calm',
        effectKinds: ['choose'],
        flags: [...COSMOG_OFFERINGS, ...COSMOG_OFFERINGS_RESET],
      },
      {
        id: 'legendary.cosmog.oasis-lamps',
        effectKinds: ['choose'],
        flags: [...COSMOG_LAMPS, ...COSMOG_LAMPS_RESET],
      },
    ],
    trialObjects: [
      {
        mapId: 'starfall-sinkhole',
        objectIds: [
          'cosmog-fallen-star',
          'cosmog-wormhole',
          'cosmog-star-sign-light',
          'cosmog-star-sign-warmth',
          'cosmog-star-sign-stillness',
          'cosmog-offering-light',
          'cosmog-offering-warmth',
          'cosmog-offering-stillness',
          'cosmog-lamp-light',
          'cosmog-lamp-warmth',
          'cosmog-lamp-stillness',
        ],
      },
    ],
    runtimeTrials: [
      {
        mapId: 'starfall-sinkhole',
        subAreaId: 'starfall-sinkhole',
        anchorId: 'starfall-sinkhole-start',
        objectId: 'cosmog-star-sign-light',
        beatId: 'three-star-signs',
        seedFlags: [...COSMOG_LEAD],
        expectedFlags: ['legendary.cosmog.star-sign-light'],
        variantId: 'read',
      },
      {
        mapId: 'starfall-sinkhole',
        subAreaId: 'starfall-sinkhole',
        anchorId: 'starfall-sinkhole-start',
        objectId: 'cosmog-offering-light',
        beatId: 'cradle-calm',
        seedFlags: [...COSMOG_LEAD, ...COSMOG_SIGNS],
        expectedFlags: ['legendary.cosmog.offering-light-held'],
        variantId: 'held',
      },
      {
        mapId: 'starfall-sinkhole',
        subAreaId: 'starfall-sinkhole',
        anchorId: 'starfall-sinkhole-start',
        objectId: 'cosmog-lamp-light',
        beatId: 'oasis-lamps',
        seedFlags: [...COSMOG_LEAD, ...COSMOG_SIGNS, ...COSMOG_OFFERINGS],
        expectedFlags: ['legendary.cosmog.lamp-light-held'],
        variantId: 'held',
      },
    ],
    entranceApproach: { tileX: 27, tileY: 13, direction: 'right' },
    fieldEntranceId: 'starfall-sinkhole-nebula-cradle-entrance',
    fieldReturnAnchor: 'starfall-sinkhole-nebula-cradle-exit',
    socialLead: {
      interactionId: 'vesper-talk',
      castId: 'vesper',
      flag: 'world.cosmog.star-reader-heard',
      folded: true,
    },
    environmentalLead: {
      interactionId: 'cosmog-fallen-star-read',
      flag: 'world.cosmog.fallen-star-read',
    },
  },
  {
    questId: 'legendary.cosmoem',
    speciesId: 'cosmoem',
    title: 'The Heavy Star',
    level: 58,
    site: { lairId: 'meteor-field-lair' },
    lairId: 'meteor-field-lair',
    roomId: 'meteor-field-star-cocoon',
    roomPrefix: 'star-cocoon',
    zoneId: 'skyreach',
    fieldMap: 'meteor-field',
    fieldSubAreaId: 'meteor-field',
    openFlag: 'legendary.cosmoem.star-cocoon-open',
    worldChangeFlag: 'legendary.cosmoem.mirrors-shine',
    beatIds: [
      'heavy-star',
      'three-star-mirrors',
      'starlight-tithe',
      'meteor-wards',
      'star-cocoon',
    ],
    beatRoles: ['lead', 'trial', 'trial', 'trial', 'confrontation'],
    signatureBeatId: 'starlight-tithe',
    signatureId: 'legendary.cosmoem.starlight-tithe',
    leadWorldFlags: [...COSMOEM_LEAD],
    progression: [
      {
        addFlags: [...COSMOEM_LEAD],
        expectBeat: 'three-star-mirrors',
        expectFlags: [],
      },
      {
        addFlags: [...COSMOEM_MIRRORS],
        expectBeat: 'starlight-tithe',
        expectFlags: [
          'legendary.cosmoem.mirrors-aimed',
          'legendary.cosmoem.constellation-order-learned',
        ],
      },
      {
        addFlags: [...COSMOEM_TITHE],
        expectBeat: 'meteor-wards',
        expectFlags: [
          'legendary.cosmoem.starlight-tithe',
          'legendary.cosmoem.cocoon-fed',
          'legendary.cosmoem.star-cocoon-open',
        ],
      },
      {
        addFlags: [...COSMOEM_WARDS],
        expectBeat: 'star-cocoon',
        expectFlags: [
          'legendary.cosmoem.meteor-wards-set',
          'legendary.cosmoem.field-calm',
        ],
      },
    ],
    finalBeatId: 'star-cocoon',
    finalTrialFlags: [
      ...COSMOEM_LEAD,
      ...COSMOEM_MIRRORS,
      'legendary.cosmoem.mirrors-aimed',
      'legendary.cosmoem.constellation-order-learned',
      ...COSMOEM_TITHE,
      'legendary.cosmoem.starlight-tithe',
      'legendary.cosmoem.cocoon-fed',
      'legendary.cosmoem.star-cocoon-open',
      ...COSMOEM_WARDS,
      'legendary.cosmoem.meteor-wards-set',
      'legendary.cosmoem.field-calm',
    ],
    orderedTrials: [
      {
        handlerId: 'legendary.cosmoem.star-mirrors',
        interactionIds: [
          'cosmoem-mirror-first',
          'cosmoem-mirror-second',
          'cosmoem-mirror-third',
        ],
        heldFlags: [...COSMOEM_MIRRORS],
        resetFlags: [...COSMOEM_MIRRORS_RESET],
      },
      {
        handlerId: 'legendary.cosmoem.starlight-tithe',
        interactionIds: [
          'cosmoem-tithe-first',
          'cosmoem-tithe-second',
          'cosmoem-tithe-third',
        ],
        heldFlags: [...COSMOEM_TITHE],
        resetFlags: [...COSMOEM_TITHE_RESET],
      },
      {
        handlerId: 'legendary.cosmoem.meteor-wards',
        interactionIds: [
          'cosmoem-ward-first',
          'cosmoem-ward-second',
          'cosmoem-ward-third',
        ],
        heldFlags: [...COSMOEM_WARDS],
        resetFlags: [...COSMOEM_WARDS_RESET],
      },
    ],
    flagSteps: [],
    handlerDecls: [
      {
        id: 'legendary.cosmoem.star-mirrors',
        effectKinds: ['choose'],
        flags: [...COSMOEM_MIRRORS, ...COSMOEM_MIRRORS_RESET],
      },
      {
        id: 'legendary.cosmoem.starlight-tithe',
        effectKinds: ['choose'],
        flags: [...COSMOEM_TITHE, ...COSMOEM_TITHE_RESET],
      },
      {
        id: 'legendary.cosmoem.meteor-wards',
        effectKinds: ['choose'],
        flags: [...COSMOEM_WARDS, ...COSMOEM_WARDS_RESET],
      },
    ],
    trialObjects: [
      {
        mapId: 'meteor-field',
        objectIds: [
          'cosmoem-star-mirrors',
          'cosmoem-cocoon',
          'cosmoem-mirror-first',
          'cosmoem-mirror-second',
          'cosmoem-mirror-third',
          'cosmoem-tithe-first',
          'cosmoem-tithe-second',
          'cosmoem-tithe-third',
          'cosmoem-ward-first',
          'cosmoem-ward-second',
          'cosmoem-ward-third',
        ],
      },
    ],
    runtimeTrials: [
      {
        mapId: 'meteor-field',
        subAreaId: 'meteor-field',
        anchorId: 'meteor-field-start',
        objectId: 'cosmoem-mirror-first',
        beatId: 'three-star-mirrors',
        seedFlags: [...COSMOEM_LEAD],
        expectedFlags: ['legendary.cosmoem.mirror-first-held'],
        variantId: 'held',
      },
      {
        mapId: 'meteor-field',
        subAreaId: 'meteor-field',
        anchorId: 'meteor-field-start',
        objectId: 'cosmoem-tithe-first',
        beatId: 'starlight-tithe',
        seedFlags: [...COSMOEM_LEAD, ...COSMOEM_MIRRORS],
        expectedFlags: ['legendary.cosmoem.tithe-first-held'],
        variantId: 'held',
      },
      {
        mapId: 'meteor-field',
        subAreaId: 'meteor-field',
        anchorId: 'meteor-field-start',
        objectId: 'cosmoem-ward-first',
        beatId: 'meteor-wards',
        seedFlags: [...COSMOEM_LEAD, ...COSMOEM_MIRRORS, ...COSMOEM_TITHE],
        expectedFlags: ['legendary.cosmoem.ward-first-held'],
        variantId: 'held',
      },
    ],
    entranceApproach: { tileX: 43, tileY: 7, direction: 'up' },
    fieldEntranceId: 'meteor-field-star-cocoon-entrance',
    fieldReturnAnchor: 'meteor-field-star-cocoon-exit',
    socialLead: {
      interactionId: 'nim-talk',
      castId: 'nim',
      flag: 'world.cosmoem.star-counter-heard',
      folded: true,
    },
    environmentalLead: {
      interactionId: 'cosmoem-star-mirrors-read',
      flag: 'world.cosmoem.star-mirrors-read',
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
            path.join(
              repoRoot,
              'content/quests/quests',
              `${species.questId}.json`,
            ),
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

/* ------------------------------------------------------------------ */
/* Authored content                                                   */
/* ------------------------------------------------------------------ */

describe('Gen VII-B authored quest records', () => {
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
          site: species.site,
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
      expect(finalBeat.effects).toEqual([
        { acquireUnique: { speciesId: species.speciesId } },
        { setFlag: species.worldChangeFlag },
      ]);
      expect(quest.rewards ?? []).toEqual([]);
      expect(quest.uniqueEncounter.formChoice).toBeUndefined();
      const serialized = JSON.stringify(quest);
      expect(serialized).not.toContain('grantItem');
      expect(serialized).not.toContain('grantMoney');
      expect(serialized).not.toContain('grantFieldAbility');
      expect(serialized).not.toContain('discoverWaypoint');
      expect(serialized).not.toContain('setCompletionMark');
      expect(serialized).not.toContain('recordDiscovery');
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
          readSlots.add(
            (record.uniqueSlot as { speciesId: string }).speciesId,
          );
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
  }

  it('uses globally unique signature ids and the accepted Gen VII-B sites', () => {
    const signatures = SPECIES.map((species) => species.signatureId);
    expect(new Set(signatures).size).toBe(signatures.length);
    expect(new Set(SPECIES.map((species) => species.roomId)).size).toBe(
      SPECIES.length,
    );
    expect(SPECIES.map((species) => species.site)).toEqual([
      { lairId: 'overgrown-temple-lair' },
      { lairId: 'island-shrines-lair' },
      { lairId: 'starfall-sinkhole-lair' },
      { lairId: 'meteor-field-lair' },
    ]);
  });
});

/* ------------------------------------------------------------------ */
/* Handlers and flags                                                 */
/* ------------------------------------------------------------------ */

describe('Gen VII-B trial handlers', () => {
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

    for (const ordered of species.orderedTrials) {
      it(`${species.speciesId} holds ${ordered.handlerId} only in the authored order`, () => {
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
        expect(
          trialResult(
            ordered.handlerId,
            species.questId,
            [ordered.heldFlags[0]!, ordered.heldFlags[1]!],
            ordered.interactionIds[0]!,
          ),
        ).toMatchObject({
          ok: true,
          effects: [{ choose: ordered.resetFlags[0]! }],
        });
        for (let index = 0; index < ordered.heldFlags.length; index += 1) {
          const held = flagById.get(ordered.heldFlags[index]!);
          const reset = flagById.get(ordered.resetFlags[index]!);
          expect(held?.initial).toBe(false);
          expect(reset?.initial).toBe(false);
          expect(held?.group).toBeDefined();
          expect(held?.group).toBe(reset?.group);
        }
      });
    }

    if (species.flagSteps.length > 0) {
      it(`${species.speciesId} sets its order-free trial flags through the handler`, () => {
        for (const group of species.flagSteps) {
          for (const step of group.steps) {
            expect(
              trialResult(
                group.handlerId,
                species.questId,
                [],
                step.interactionId,
              ),
            ).toEqual({
              ok: true,
              handlerId: group.handlerId,
              effects: step.flags.map((flag) => ({ setFlag: flag })),
            });
          }
        }
      });
    }

    it(`${species.speciesId} rejects a handler invocation from another quest scope`, () => {
      for (const expected of species.handlerDecls) {
        const ordered = species.orderedTrials.find(
          (trial) => trial.handlerId === expected.id,
        );
        const flagStep = species.flagSteps
          .find((group) => group.handlerId === expected.id)
          ?.steps[0]?.interactionId;
        const interactionId =
          ordered?.interactionIds[0] ?? flagStep;
        expect(interactionId, expected.id).toBeDefined();
        expect(
          trialResult(
            expected.id,
            'side.orchard-second-harvest',
            [],
            interactionId!,
          ),
        ).toMatchObject({ ok: false, reason: 'scope-mismatch' });
      }
    });
  }

  it('rejects an undeclared flag write from the Bulu festival-seed handler', () => {
    const snapshot = gameSnapshot();
    const result = runQuestHandler(
      {
        handlerId: 'legendary.tapu-bulu.festival-seeds',
        ownerQuestId: 'legendary.tapu-bulu',
        snapshot,
        facts: conditionFactsFromSave(snapshot),
        interactionId: 'bulu-garden-first-fruit',
      },
      PRODUCTION_QUEST_HANDLER_IMPLEMENTATIONS,
      [
        {
          id: 'legendary.tapu-bulu.festival-seeds',
          scope: 'legendary.tapu-bulu',
          milestone: 'M3',
          allowedFlagWrites: [],
          allowedEffectKinds: ['choose'],
        },
      ],
    );
    expect(result).toMatchObject({
      ok: false,
      reason: 'undeclared-flag-write',
    });
  });
});

describe('Gen VII-B beat progression', () => {
  for (const species of SPECIES) {
    it(`${species.speciesId} walks every beat to the confrontation and completes only after acquisition`, () => {
      const definitions = { [species.questId]: questsById.get(species.questId)! };
      let current = seedQuest(species, species.beatIds[0]!, []);
      for (const step of species.progression) {
        current = replaceSaveBody(current, {
          flags: [...new Set([...current.flags, ...step.addFlags])],
        });
        const result = advanceQuests(current, {
          questDefinitions: definitions,
        });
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
      expect(completed.snapshot.bag).toEqual(acquired.bag);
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

describe('Gen VII-B confrontation rooms and lair wiring', () => {
  for (const species of SPECIES) {
    it(`${species.speciesId} gates the confrontation entrance and authors one interior room with the unique node`, async () => {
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
        stepPlayer(
          field,
          approach,
          species.entranceApproach.direction,
          new Set(),
        ).transition,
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
      expect(room).toMatchObject({
        id: species.roomId,
        zoneId: species.zoneId,
        subAreaId: species.roomId,
        environment: 'interior',
      });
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
            subAreaId: species.fieldSubAreaId,
            anchorId: species.fieldReturnAnchor,
          },
        }),
      );
      expect(room.objects).toContainEqual(
        expect.objectContaining({
          kind: 'prop',
          id: `${species.roomPrefix}-world-change`,
          visibleWhenFlag: species.worldChangeFlag,
        }),
      );
      expect(
        room.objects.filter((object) => object.kind === 'light').length,
      ).toBeLessThanOrEqual(10);
    });

    it(`${species.speciesId} keeps the entry, unique tile, exit, and every trial object reachable`, async () => {
      const room = await world.loadMap(species.roomId);
      const entry = room.spawns.find(
        (spawn) => spawn.anchorId === `${species.roomPrefix}-entry`,
      )!;
      const unique = room.spawns.find((spawn) => spawn.role === 'unique')!;
      const reachable = reachableTiles(room, entry);
      expect(reachable.has(`${unique.tileX},${unique.tileY}`)).toBe(true);
      const exit = room.objects.find(
        (object) =>
          object.kind === 'transition' &&
          object.id === `${species.roomPrefix}-exit`,
      );
      if (exit === undefined || exit.kind !== 'transition') {
        throw new Error(`Missing ${species.roomPrefix}-exit transition.`);
      }
      expect(
        adjacentReachable(objectTileBounds(room, exit), reachable),
      ).toBe(true);

      for (const group of species.trialObjects) {
        const map = await world.loadMap(group.mapId);
        const start = map.spawns.find(
          (spawn) =>
            group.startAnchor !== undefined
              ? spawn.anchorId === group.startAnchor
              : spawn.role === 'player-start',
        )!;
        const fieldReachable = reachableTiles(map, start);
        for (const objectId of group.objectIds) {
          const object = map.objects.find(
            (candidate) => candidate.id === objectId,
          );
          expect(object, `${group.mapId}.${objectId}`).toBeDefined();
          if (object === undefined || object.kind === 'light') {
            throw new Error(`Missing interactable ${group.mapId}.${objectId}.`);
          }
          expect(
            adjacentReachable(
              objectTileBounds(map, object),
              fieldReachable,
            ),
            `${group.mapId}.${objectId} is not reachable from the map start`,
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
      for (const beatId of species.beatIds.slice(0, -1)) {
        const intermediate = replaceSaveBody(lead, {
          quests: {
            [species.questId]: {
              status: 'active',
              beatId,
            },
          },
        });
        expect(
          resolveActiveUniqueSpawns({
            map: room,
            snapshot: intermediate,
            catalog: quests,
            game,
          }),
          beatId,
        ).toEqual([]);
      }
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
      const id = map.properties.find((p: any) => p.name === 'id')?.value ??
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
      expect(uniqueBySpecies.get(species.speciesId)).toEqual([
        species.roomId,
      ]);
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
        state.battle !== null ||
        state.world?.player.tileY === 10 - step
      );
    });
  }
  await until(() => controller.store.getState().battle !== null);
}

describe('Gen VII-B runtime trials and capture', () => {
  for (const species of SPECIES) {
    for (const runtime of species.runtimeTrials) {
      it(`${species.speciesId} runs the ${runtime.objectId} trial step through the production interaction and autosaves`, async () => {
        const snapshot = boostedSave(
          species,
          runtime.beatId,
          runtime.seedFlags,
          {
            zoneId: species.zoneId,
            subAreaId: runtime.subAreaId,
            anchorId: runtime.anchorId,
          },
        );
        const { controller, memory } = await openJourney(snapshot);
        await faceAndInteractDismissingTriggers(controller, runtime.objectId);
        const state = controller.store.getState();
        expect(state.error).toBeNull();
        for (const flagId of runtime.expectedFlags) {
          expect(state.save?.flags).toContain(flagId);
        }
        expect(state.save?.quests[species.questId]).toEqual({
          status: 'active',
          beatId: runtime.beatId,
        });
        expect(state.dialogue?.variantId).toBe(runtime.variantId);
        await advanceDialogue(controller);
        await until(() => controller.store.getState().dialogue === null);
        expect(await controller.commitAutosave('quest-beat')).toMatchObject({
          ok: true,
        });
        const stored = memory.stored.get('slot-1')?.[0]?.snapshot;
        for (const flagId of runtime.expectedFlags) {
          expect(stored?.flags).toContain(flagId);
        }
        controller.dispose();
      });
    }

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
      expect(state.save?.bag.items).toEqual([]);
      expect(state.save?.bag.keyItems).toEqual([]);
      const caught = [
        ...(state.save?.party.instances ?? []),
        ...(state.save?.boxes.boxes.flatMap((box) => box.instances) ?? []),
      ].find((instance) => instance.speciesId === species.speciesId);
      expect(caught).toMatchObject({ level: species.level });
      if (caught === undefined) {
        throw new Error('Expected the captured unique instance.');
      }
      expect(caught.formKey).toBe(species.speciesId);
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
      expect(stored?.bag.items).toEqual([]);
      expect(
        stored?.uniqueSlots.find(
          (slot) => slot.speciesId === species.speciesId,
        )?.state,
      ).toBe('acquired');
      expect(stored && validateSaveSnapshot(stored, content.facts)).toEqual([]);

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
      expect(state.save?.flags ?? []).not.toContain(species.worldChangeFlag);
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
});

describe('Gen VII-B leads and evolution routes', () => {
  for (const species of SPECIES) {
    it(`${species.speciesId} resolves its leads from independent, discovering sources`, () => {
      const readInteraction = (interactionId: string) =>
        JSON.parse(
          readFileSync(
            path.join(
              repoRoot,
              'content/quests/interactions',
              `${interactionId}.json`,
            ),
            'utf8',
          ),
        );
      for (const lead of [species.socialLead, species.environmentalLead]) {
        expect(
          readInteraction(lead.interactionId).effects,
          lead.interactionId,
        ).toEqual(
          expect.arrayContaining([{ discoverQuest: species.questId }]),
        );
      }
      const social = readInteraction(species.socialLead.interactionId);
      expect(social.effects).toEqual(
        expect.arrayContaining([{ setFlag: species.socialLead.flag }]),
      );
      expect(social.target).toEqual({
        kind: 'npc',
        castId: species.socialLead.castId,
      });
      expect(
        readInteraction(species.environmentalLead.interactionId).effects,
      ).toEqual(
        expect.arrayContaining([
          { setFlag: species.environmentalLead.flag },
        ]),
      );
    });

    it(`${species.speciesId} keeps one talk interaction on its social lead NPC`, () => {
      const interactions = readdirSync(
        path.join(repoRoot, 'content/quests/interactions'),
      )
        .filter((name) => name.endsWith('.json'))
        .map((name) =>
          JSON.parse(
            readFileSync(
              path.join(repoRoot, 'content/quests/interactions', name),
              'utf8',
            ),
          ),
        );
      const targeting = interactions.filter(
        (interaction) =>
          interaction.target.kind === 'npc' &&
          interaction.target.castId === species.socialLead.castId,
      );
      expect(targeting.map((interaction) => interaction.id)).toEqual([
        species.socialLead.interactionId,
      ]);
    });
  }

  function productionInstance(
    speciesId: string,
    id: string,
    overrides: Partial<NewPokemonInstance> = {},
  ): NewPokemonInstance {
    const species = game.progression.species[speciesId];
    if (species === undefined) throw new Error(`Unknown species "${speciesId}".`);
    const formKey = overrides.formKey ?? species.defaultFormKey;
    const form = game.progression.forms[formKey];
    if (form === undefined) throw new Error(`Unknown form "${formKey}".`);
    const abilitySlot =
      form.abilitySlots.find((slot) => !slot.hidden) ?? form.abilitySlots[0];
    if (abilitySlot === undefined) {
      throw new Error(`Form "${formKey}" has no ability slots.`);
    }
    const nature = Object.keys(game.progression.natures).sort()[0];
    if (nature === undefined) throw new Error('No natures are admitted.');
    return {
      id,
      speciesId,
      formKey,
      level: 10,
      abilityId: abilitySlot.abilityId,
      nature,
      gender: 'genderless',
      ...overrides,
    };
  }

  it('lets the settled Cosmog → Cosmoem evolution fill the slot and resolves the Cosmoem quest against the owned instance', async () => {
    const cosmogRequest = productionInstance('cosmog', 'cosmog-evo', {
      level: 60,
    });
    const cosmogOwned = acquire(
      fixture,
      { kind: 'gift', instance: cosmogRequest },
      game,
    );
    expect(cosmogOwned.ok).toBe(true);
    if (!cosmogOwned.ok) return;
    const outcome = game.progression.evolutionOutcomes.find(
      (candidate) =>
        candidate.sourceFormKey === 'cosmog' &&
        candidate.targetFormKey === 'cosmoem',
    );
    if (outcome === undefined) {
      throw new Error('Missing the Cosmog → Cosmoem evolution outcome.');
    }
    const evolved = acquire(
      cosmogOwned.snapshot,
      {
        kind: 'evolution',
        instanceId: 'cosmog-evo',
        outcomeId: outcome.id,
      },
      game,
    );
    expect(evolved.ok).toBe(true);
    if (!evolved.ok) return;
    const cosmogCase = SPECIES.find(
      (species) => species.speciesId === 'cosmog',
    )!;
    const cosmoemCase = SPECIES.find(
      (species) => species.speciesId === 'cosmoem',
    )!;
    expect(
      evolved.snapshot.uniqueSlots.find(
        (slot) => slot.speciesId === 'cosmog',
      ),
    ).toMatchObject({ state: 'acquired', ownerInstanceId: 'cosmog-evo' });
    expect(
      evolved.snapshot.uniqueSlots.find(
        (slot) => slot.speciesId === 'cosmoem',
      ),
    ).toMatchObject({ state: 'acquired', ownerInstanceId: 'cosmog-evo' });
    expect(
      evolved.snapshot.party.instances.some(
        (instance) =>
          instance.id === 'cosmog-evo' && instance.speciesId === 'cosmoem',
      ),
    ).toBe(true);
    expect(cosmogCase.speciesId).not.toBe(cosmoemCase.speciesId);
    expect(
      validateSaveSnapshot(evolved.snapshot, content.facts),
    ).toEqual([]);

    // The evolution fills the Cosmoem slot: its unique does not spawn and its
    // own quest resolves against the owned instance.
    const definitions = {
      [cosmoemCase.questId]: questsById.get(cosmoemCase.questId)!,
    };
    const cosmoemQuest = replaceSaveBody(evolved.snapshot, {
      quests: {
        [cosmoemCase.questId]: {
          status: 'active',
          beatId: cosmoemCase.finalBeatId,
        },
      },
      flags: [
        ...new Set([
          ...evolved.snapshot.flags,
          ...cosmoemCase.finalTrialFlags,
        ]),
      ],
    });
    const cosmoemRoom = await world.loadMap('meteor-field-star-cocoon');
    expect(
      resolveActiveUniqueSpawns({
        map: cosmoemRoom,
        snapshot: cosmoemQuest,
        catalog: quests,
        game,
      }),
    ).toEqual([]);
    const completed = advanceQuests(cosmoemQuest, {
      questDefinitions: definitions,
      acquireUnique: (snapshot) => snapshot,
    });
    expect(completed.ok).toBe(true);
    if (!completed.ok) return;
    expect(completed.snapshot.quests[cosmoemCase.questId]).toEqual({
      status: 'complete',
      beatId: cosmoemCase.finalBeatId,
    });
    expect(completed.snapshot.flags).toContain(cosmoemCase.worldChangeFlag);
  });

  it('refuses the Cosmog → Cosmoem evolution while Cosmoem is already owned', () => {
    const cosmoemOwned = acquire(
      fixture,
      {
        kind: 'gift',
        instance: productionInstance('cosmoem', 'cosmoem-owner', {
          level: 60,
        }),
      },
      game,
    );
    expect(cosmoemOwned.ok).toBe(true);
    if (!cosmoemOwned.ok) return;
    const cosmogOwned = acquire(
      cosmoemOwned.snapshot,
      {
        kind: 'gift',
        instance: productionInstance('cosmog', 'cosmog-source', {
          level: 60,
        }),
      },
      game,
    );
    expect(cosmogOwned.ok).toBe(true);
    if (!cosmogOwned.ok) return;
    const outcome = game.progression.evolutionOutcomes.find(
      (candidate) =>
        candidate.sourceFormKey === 'cosmog' &&
        candidate.targetFormKey === 'cosmoem',
    );
    if (outcome === undefined) {
      throw new Error('Missing the Cosmog → Cosmoem evolution outcome.');
    }
    expect(
      acquire(
        cosmogOwned.snapshot,
        {
          kind: 'evolution',
          instanceId: 'cosmog-source',
          outcomeId: outcome.id,
        },
        game,
      ),
    ).toMatchObject({ ok: false, reason: 'unique-slot-filled' });
  });
});

/* ------------------------------------------------------------------ */
/* Negative validator mutations                                       */
/* ------------------------------------------------------------------ */

function questPath(contentDir: string, questId: string): string {
  return path.join(
    path.dirname(contentDir),
    'quests/quests',
    `${questId}.json`,
  );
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

describe('Gen VII-B validator mutations', () => {
  it('emits QST-UNIQUE when Tapu Fini drops acquireUnique', () => {
    const contentDir = copyProductionContent();
    editJson(questPath(contentDir, 'legendary.tapu-fini'), (value) => {
      value.beats[4].effects = value.beats[4].effects.filter(
        (effect: any) => effect.acquireUnique === undefined,
      );
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-UNIQUE',
      'quests/legendary.tapu-fini.json.beats[4].effects',
    );
  });

  it('emits QST-UNIQUE when Cosmog drifts from the level rule', () => {
    const contentDir = copyProductionContent();
    editJson(questPath(contentDir, 'legendary.cosmog'), (value) => {
      value.uniqueEncounter.level = 27;
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-UNIQUE',
      'quests/legendary.cosmog.json.uniqueEncounter.level',
    );
  });

  it('emits QST-LEAD when Tapu Bulu loses its environmental lead source', () => {
    const contentDir = copyProductionContent();
    editJson(
      interactionPath(contentDir, 'bulu-cold-fire-bowls-read'),
      (value) => {
        value.effects = value.effects.filter(
          (effect: any) => effect.discoverQuest === undefined,
        );
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-LEAD',
      'quests/legendary.tapu-bulu.json.leads[1].source',
    );
  });

  it('emits QST-LEAD when Cosmog loses its folded star-reader discovery', () => {
    const contentDir = copyProductionContent();
    editJson(interactionPath(contentDir, 'vesper-talk'), (value) => {
      value.effects = value.effects.filter(
        (effect: any) => effect.discoverQuest !== 'legendary.cosmog',
      );
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-LEAD',
      'quests/legendary.cosmog.json.leads[0].source',
    );
  });

  it('emits QST-HANDLER for an unregistered Bulu trial handler', () => {
    const contentDir = copyProductionContent();
    editJson(
      interactionPath(contentDir, 'bulu-garden-first-fruit'),
      (value) => {
        value.handlerId = 'legendary.tapu-bulu.unknown';
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-HANDLER',
      'interactions/bulu-garden-first-fruit.json.handlerId',
    );
  });

  it('emits QST-FLAG when the Cosmog offering handler stops producing its flags', () => {
    const contentDir = copyProductionContent();
    for (const interactionId of [
      'cosmog-offering-light',
      'cosmog-offering-warmth',
      'cosmog-offering-stillness',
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

  it('emits QST-GATE when Cosmoem progression reads a badge', () => {
    const contentDir = copyProductionContent();
    editJson(questPath(contentDir, 'legendary.cosmoem'), (value) => {
      value.beats[0].objectives[0].doneWhen = {
        all: [
          { flag: 'world.cosmoem.star-counter-heard' },
          { badgeAtLeast: 1 },
        ],
      };
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-GATE',
      'quests/legendary.cosmoem.json.beats[0].objectives[0].doneWhen.all[1].badgeAtLeast',
    );
  });

  it('emits QST-HANDLER when a handler declares a write outside its flag owner scope', () => {
    const contentDir = copyProductionContent();
    editJson(flagsPath(contentDir), (value) => {
      const flag = value.flags.find(
        (entry: any) =>
          entry.id === 'legendary.tapu-bulu.seed-first-fruit-held',
      );
      flag.owner = 'world';
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-HANDLER',
      expect.stringContaining(
        'handlers.legendary.tapu-bulu.festival-seeds.allowedFlagWrites[0]',
      ),
    );
  });
});
