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
}, 300000);

afterAll(cleanupTempDirs);

const until = (predicate: () => boolean): Promise<void> =>
  waitUntil(predicate, 'The expected Gen III-B state was not reached.');

/** One ordered trial for the batch, with its first runtime step. */
interface OrderedTrialCase {
  readonly handlerId: string;
  readonly interactionIds: readonly string[];
  readonly heldFlags: readonly string[];
  readonly resetFlags: readonly string[];
  readonly firstRuntime: {
    readonly zoneId: string;
    readonly subAreaId: string;
    readonly anchorId: string;
    readonly objectId: string;
    readonly beatId: string;
    readonly heldFlag: string;
  };
}

/** One authored species row for the batch, mirroring the accepted design. */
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
  readonly discoveryId: string;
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
  readonly orderedTrials: readonly OrderedTrialCase[];
  readonly flagSteps: readonly {
    readonly handlerId: string;
    readonly steps: readonly {
      readonly interactionId: string;
      readonly flag: string;
    }[];
  }[];
  readonly handlerDecls: readonly {
    readonly id: string;
    readonly effectKinds: readonly string[];
    readonly flags: readonly string[];
  }[];
  readonly trialObjects: readonly {
    readonly mapId: string;
    readonly startAnchorId?: string;
    readonly objectIds: readonly string[];
  }[];
  readonly entranceApproach: {
    readonly tileX: number;
    readonly tileY: number;
    readonly direction: 'up' | 'down' | 'left' | 'right';
  };
  readonly fieldEntranceId: string;
  readonly fieldReturnAnchor: string;
}

const SPECIES: readonly SpeciesCase[] = [
  {
    questId: 'legendary.latios',
    speciesId: 'latios',
    title: 'The Blue Jet at the Tanglefall',
    lairId: 'tanglefall-lair',
    level: 32,
    roomId: 'tanglefall-mist-bough',
    roomPrefix: 'mist-bough',
    zoneId: 'canopy',
    fieldMap: 'tanglefall',
    openFlag: 'legendary.latios.roost-open',
    worldChangeFlag: 'legendary.latios.child-returned',
    discoveryId: 'latios-mist-search',
    beatIds: [
      'blue-jet-at-the-tanglefall',
      'search-below-the-falls',
      'sight-sharing-rite',
      'mist-bough',
    ],
    beatRoles: ['lead', 'trial', 'trial', 'confrontation'],
    signatureBeatId: 'sight-sharing-rite',
    signatureId: 'legendary.latios.sight-sharing-rite',
    leadWorldFlags: [
      'world.latios.ranger-heard',
      'world.latios.slip-marks-read',
      'world.latios.search-ropes-read',
    ],
    progression: [
      {
        addFlags: [
          'world.latios.ranger-heard',
          'world.latios.slip-marks-read',
          'world.latios.search-ropes-read',
        ],
        expectBeat: 'search-below-the-falls',
        expectFlags: [],
      },
      {
        addFlags: [
          'legendary.latios.search-line-one',
          'legendary.latios.search-line-two',
          'legendary.latios.search-line-three',
        ],
        expectBeat: 'sight-sharing-rite',
        expectFlags: ['legendary.latios.search-lines-set'],
      },
      {
        addFlags: [
          'legendary.latios.sight-shared-held',
          'legendary.latios.child-rescued-held',
        ],
        expectBeat: 'mist-bough',
        expectFlags: ['legendary.latios.roost-open'],
      },
    ],
    finalBeatId: 'mist-bough',
    finalTrialFlags: [
      'legendary.latios.search-line-one',
      'legendary.latios.search-line-two',
      'legendary.latios.search-line-three',
      'legendary.latios.search-lines-set',
      'legendary.latios.sight-shared-held',
      'legendary.latios.child-rescued-held',
      'legendary.latios.roost-open',
    ],
    orderedTrials: [
      {
        handlerId: 'legendary.latios.sight-sharing-rite',
        interactionIds: ['latios-free-swift', 'latios-guide-rangers'],
        heldFlags: [
          'legendary.latios.sight-shared-held',
          'legendary.latios.child-rescued-held',
        ],
        resetFlags: [
          'legendary.latios.sight-shared-unheld',
          'legendary.latios.child-rescued-unheld',
        ],
        firstRuntime: {
          zoneId: 'canopy',
          subAreaId: 'tanglefall',
          anchorId: 'tanglefall-start',
          objectId: 'latios-free-swift',
          beatId: 'sight-sharing-rite',
          heldFlag: 'legendary.latios.sight-shared-held',
        },
      },
    ],
    flagSteps: [
      {
        handlerId: 'legendary.latios.search-below-the-falls',
        steps: [
          {
            interactionId: 'latios-search-line-one',
            flag: 'legendary.latios.search-line-one',
          },
          {
            interactionId: 'latios-search-line-two',
            flag: 'legendary.latios.search-line-two',
          },
          {
            interactionId: 'latios-search-line-three',
            flag: 'legendary.latios.search-line-three',
          },
        ],
      },
    ],
    handlerDecls: [
      {
        id: 'legendary.latios.search-below-the-falls',
        effectKinds: ['setFlag'],
        flags: [
          'legendary.latios.search-line-one',
          'legendary.latios.search-line-two',
          'legendary.latios.search-line-three',
        ],
      },
      {
        id: 'legendary.latios.sight-sharing-rite',
        effectKinds: ['choose'],
        flags: [
          'legendary.latios.sight-shared-held',
          'legendary.latios.sight-shared-unheld',
          'legendary.latios.child-rescued-held',
          'legendary.latios.child-rescued-unheld',
        ],
      },
    ],
    trialObjects: [
      { mapId: 'terraced-camp', objectIds: ['canopy-ranger'] },
      {
        mapId: 'tanglefall',
        objectIds: [
          'latios-slip-marks',
          'latios-search-ropes',
          'latios-search-line-one',
          'latios-search-line-two',
          'latios-search-line-three',
          'latios-free-swift',
          'latios-guide-rangers',
        ],
      },
    ],
    entranceApproach: { tileX: 10, tileY: 8, direction: 'up' },
    fieldEntranceId: 'tanglefall-mist-bough-entrance',
    fieldReturnAnchor: 'tanglefall-mist-bough-exit',
  },
  {
    questId: 'legendary.kyogre',
    speciesId: 'kyogre',
    title: 'The Sea That Will Not Fall',
    lairId: 'storm-wreck-lair',
    level: 46,
    roomId: 'storm-wreck-seafloor-vault',
    roomPrefix: 'seafloor-vault',
    zoneId: 'tideglass',
    fieldMap: 'storm-wreck',
    openFlag: 'legendary.kyogre.seafloor-vault-open',
    worldChangeFlag: 'legendary.kyogre.sea-settled',
    discoveryId: 'kyogre-raised-tide-mark',
    beatIds: [
      'sea-that-will-not-fall',
      'three-tide-valves',
      'pressure-gate',
      'tide-knot',
      'seafloor-vault',
    ],
    beatRoles: ['lead', 'trial', 'trial', 'trial', 'confrontation'],
    signatureBeatId: 'pressure-gate',
    signatureId: 'legendary.kyogre.pressure-gate',
    leadWorldFlags: [
      'world.kyogre.tide-priest-heard',
      'world.kyogre.tide-mark-read',
      'world.kyogre.unknotted-cord-read',
    ],
    progression: [
      {
        addFlags: [
          'world.kyogre.tide-priest-heard',
          'world.kyogre.tide-mark-read',
          'world.kyogre.unknotted-cord-read',
        ],
        expectBeat: 'three-tide-valves',
        expectFlags: [],
      },
      {
        addFlags: [
          'legendary.kyogre.valve-one-held',
          'legendary.kyogre.valve-two-held',
          'legendary.kyogre.valve-three-held',
        ],
        expectBeat: 'pressure-gate',
        expectFlags: ['legendary.kyogre.stair-revealed'],
      },
      {
        addFlags: [
          'legendary.kyogre.vent-one-held',
          'legendary.kyogre.vent-two-held',
          'legendary.kyogre.vent-three-held',
        ],
        expectBeat: 'tide-knot',
        expectFlags: [
          'legendary.kyogre.pressure-equalized',
          'legendary.kyogre.shrine-open',
        ],
      },
      {
        addFlags: [
          'legendary.kyogre.cord-one-held',
          'legendary.kyogre.cord-two-held',
          'legendary.kyogre.cord-three-held',
        ],
        expectBeat: 'seafloor-vault',
        expectFlags: [
          'legendary.kyogre.tide-knot',
          'legendary.kyogre.seafloor-vault-open',
        ],
      },
    ],
    finalBeatId: 'seafloor-vault',
    finalTrialFlags: [
      'legendary.kyogre.valve-one-held',
      'legendary.kyogre.valve-two-held',
      'legendary.kyogre.valve-three-held',
      'legendary.kyogre.stair-revealed',
      'legendary.kyogre.vent-one-held',
      'legendary.kyogre.vent-two-held',
      'legendary.kyogre.vent-three-held',
      'legendary.kyogre.pressure-equalized',
      'legendary.kyogre.shrine-open',
      'legendary.kyogre.cord-one-held',
      'legendary.kyogre.cord-two-held',
      'legendary.kyogre.cord-three-held',
      'legendary.kyogre.tide-knot',
      'legendary.kyogre.seafloor-vault-open',
    ],
    orderedTrials: [
      {
        handlerId: 'legendary.kyogre.three-tide-valves',
        interactionIds: [
          'kyogre-valve-one',
          'kyogre-valve-two',
          'kyogre-valve-three',
        ],
        heldFlags: [
          'legendary.kyogre.valve-one-held',
          'legendary.kyogre.valve-two-held',
          'legendary.kyogre.valve-three-held',
        ],
        resetFlags: [
          'legendary.kyogre.valve-one-unheld',
          'legendary.kyogre.valve-two-unheld',
          'legendary.kyogre.valve-three-unheld',
        ],
        firstRuntime: {
          zoneId: 'tideglass',
          subAreaId: 'storm-wreck',
          anchorId: 'storm-wreck-start',
          objectId: 'kyogre-valve-one',
          beatId: 'three-tide-valves',
          heldFlag: 'legendary.kyogre.valve-one-held',
        },
      },
      {
        handlerId: 'legendary.kyogre.pressure-gate',
        interactionIds: [
          'kyogre-vent-one',
          'kyogre-vent-two',
          'kyogre-vent-three',
        ],
        heldFlags: [
          'legendary.kyogre.vent-one-held',
          'legendary.kyogre.vent-two-held',
          'legendary.kyogre.vent-three-held',
        ],
        resetFlags: [
          'legendary.kyogre.vent-one-unheld',
          'legendary.kyogre.vent-two-unheld',
          'legendary.kyogre.vent-three-unheld',
        ],
        firstRuntime: {
          zoneId: 'tideglass',
          subAreaId: 'storm-wreck',
          anchorId: 'storm-wreck-start',
          objectId: 'kyogre-vent-one',
          beatId: 'pressure-gate',
          heldFlag: 'legendary.kyogre.vent-one-held',
        },
      },
      {
        handlerId: 'legendary.kyogre.tide-knot',
        interactionIds: [
          'kyogre-cord-one',
          'kyogre-cord-two',
          'kyogre-cord-three',
        ],
        heldFlags: [
          'legendary.kyogre.cord-one-held',
          'legendary.kyogre.cord-two-held',
          'legendary.kyogre.cord-three-held',
        ],
        resetFlags: [
          'legendary.kyogre.cord-one-unheld',
          'legendary.kyogre.cord-two-unheld',
          'legendary.kyogre.cord-three-unheld',
        ],
        firstRuntime: {
          zoneId: 'tideglass',
          subAreaId: 'storm-wreck',
          anchorId: 'storm-wreck-start',
          objectId: 'kyogre-cord-one',
          beatId: 'tide-knot',
          heldFlag: 'legendary.kyogre.cord-one-held',
        },
      },
    ],
    flagSteps: [],
    handlerDecls: [
      {
        id: 'legendary.kyogre.three-tide-valves',
        effectKinds: ['choose'],
        flags: [
          'legendary.kyogre.valve-one-held',
          'legendary.kyogre.valve-one-unheld',
          'legendary.kyogre.valve-two-held',
          'legendary.kyogre.valve-two-unheld',
          'legendary.kyogre.valve-three-held',
          'legendary.kyogre.valve-three-unheld',
        ],
      },
      {
        id: 'legendary.kyogre.pressure-gate',
        effectKinds: ['choose'],
        flags: [
          'legendary.kyogre.vent-one-held',
          'legendary.kyogre.vent-one-unheld',
          'legendary.kyogre.vent-two-held',
          'legendary.kyogre.vent-two-unheld',
          'legendary.kyogre.vent-three-held',
          'legendary.kyogre.vent-three-unheld',
        ],
      },
      {
        id: 'legendary.kyogre.tide-knot',
        effectKinds: ['choose'],
        flags: [
          'legendary.kyogre.cord-one-held',
          'legendary.kyogre.cord-one-unheld',
          'legendary.kyogre.cord-two-held',
          'legendary.kyogre.cord-two-unheld',
          'legendary.kyogre.cord-three-held',
          'legendary.kyogre.cord-three-unheld',
        ],
      },
    ],
    trialObjects: [
      { mapId: 'fishing-hamlet', objectIds: ['tideglass-tide-priest'] },
      {
        mapId: 'storm-wreck',
        objectIds: [
          'kyogre-tide-mark',
          'kyogre-unknotted-cord',
          'kyogre-valve-one',
          'kyogre-valve-two',
          'kyogre-valve-three',
          'kyogre-vent-one',
          'kyogre-vent-two',
          'kyogre-vent-three',
          'kyogre-cord-one',
          'kyogre-cord-two',
          'kyogre-cord-three',
        ],
      },
    ],
    entranceApproach: { tileX: 10, tileY: 14, direction: 'up' },
    fieldEntranceId: 'storm-wreck-seafloor-vault-entrance',
    fieldReturnAnchor: 'storm-wreck-seafloor-vault-exit',
  },
  {
    questId: 'legendary.groudon',
    speciesId: 'groudon',
    title: 'The Dry Wells',
    lairId: 'bone-quarry-lair',
    level: 26,
    roomId: 'bone-quarry-red-vault',
    roomPrefix: 'red-vault',
    zoneId: 'sunscar',
    fieldMap: 'bone-quarry',
    openFlag: 'legendary.groudon.red-vault-open',
    worldChangeFlag: 'legendary.groudon.wells-refilled',
    discoveryId: 'groudon-ash-knot-mark',
    beatIds: [
      'dry-wells',
      'three-land-nails',
      'fault-walk',
      'ash-knot',
      'red-vault',
    ],
    beatRoles: ['lead', 'trial', 'trial', 'trial', 'confrontation'],
    signatureBeatId: 'fault-walk',
    signatureId: 'legendary.groudon.fault-walk',
    leadWorldFlags: [
      'world.groudon.well-keeper-heard',
      'world.groudon.fault-crack-read',
      'world.groudon.boundary-stones-read',
    ],
    progression: [
      {
        addFlags: [
          'world.groudon.well-keeper-heard',
          'world.groudon.fault-crack-read',
          'world.groudon.boundary-stones-read',
        ],
        expectBeat: 'three-land-nails',
        expectFlags: [],
      },
      {
        addFlags: [
          'legendary.groudon.land-nail-one',
          'legendary.groudon.land-nail-two',
          'legendary.groudon.land-nail-three',
        ],
        expectBeat: 'fault-walk',
        expectFlags: ['legendary.groudon.land-nails-found'],
      },
      {
        addFlags: [
          'legendary.groudon.pulse-one-held',
          'legendary.groudon.pulse-two-held',
          'legendary.groudon.pulse-three-held',
        ],
        expectBeat: 'ash-knot',
        expectFlags: [
          'legendary.groudon.fault-walk',
          'legendary.groudon.ash-knot-revealed',
        ],
      },
      {
        addFlags: [
          'legendary.groudon.cord-one-held',
          'legendary.groudon.cord-two-held',
          'legendary.groudon.cord-three-held',
        ],
        expectBeat: 'red-vault',
        expectFlags: [
          'legendary.groudon.ash-knot',
          'legendary.groudon.red-vault-open',
        ],
      },
    ],
    finalBeatId: 'red-vault',
    finalTrialFlags: [
      'legendary.groudon.land-nail-one',
      'legendary.groudon.land-nail-two',
      'legendary.groudon.land-nail-three',
      'legendary.groudon.land-nails-found',
      'legendary.groudon.pulse-one-held',
      'legendary.groudon.pulse-two-held',
      'legendary.groudon.pulse-three-held',
      'legendary.groudon.fault-walk',
      'legendary.groudon.ash-knot-revealed',
      'legendary.groudon.cord-one-held',
      'legendary.groudon.cord-two-held',
      'legendary.groudon.cord-three-held',
      'legendary.groudon.ash-knot',
      'legendary.groudon.red-vault-open',
    ],
    orderedTrials: [
      {
        handlerId: 'legendary.groudon.fault-walk',
        interactionIds: [
          'groudon-pulse-one',
          'groudon-pulse-two',
          'groudon-pulse-three',
        ],
        heldFlags: [
          'legendary.groudon.pulse-one-held',
          'legendary.groudon.pulse-two-held',
          'legendary.groudon.pulse-three-held',
        ],
        resetFlags: [
          'legendary.groudon.pulse-one-unheld',
          'legendary.groudon.pulse-two-unheld',
          'legendary.groudon.pulse-three-unheld',
        ],
        firstRuntime: {
          zoneId: 'sunscar',
          subAreaId: 'bone-quarry',
          anchorId: 'bone-quarry-start',
          objectId: 'groudon-pulse-one',
          beatId: 'fault-walk',
          heldFlag: 'legendary.groudon.pulse-one-held',
        },
      },
      {
        handlerId: 'legendary.groudon.ash-knot',
        interactionIds: [
          'groudon-cord-one',
          'groudon-cord-two',
          'groudon-cord-three',
        ],
        heldFlags: [
          'legendary.groudon.cord-one-held',
          'legendary.groudon.cord-two-held',
          'legendary.groudon.cord-three-held',
        ],
        resetFlags: [
          'legendary.groudon.cord-one-unheld',
          'legendary.groudon.cord-two-unheld',
          'legendary.groudon.cord-three-unheld',
        ],
        firstRuntime: {
          zoneId: 'sunscar',
          subAreaId: 'bone-quarry',
          anchorId: 'bone-quarry-start',
          objectId: 'groudon-cord-one',
          beatId: 'ash-knot',
          heldFlag: 'legendary.groudon.cord-one-held',
        },
      },
    ],
    flagSteps: [
      {
        handlerId: 'legendary.groudon.three-land-nails',
        steps: [
          {
            interactionId: 'groudon-land-nail-one',
            flag: 'legendary.groudon.land-nail-one',
          },
          {
            interactionId: 'groudon-land-nail-two',
            flag: 'legendary.groudon.land-nail-two',
          },
          {
            interactionId: 'groudon-land-nail-three',
            flag: 'legendary.groudon.land-nail-three',
          },
        ],
      },
    ],
    handlerDecls: [
      {
        id: 'legendary.groudon.three-land-nails',
        effectKinds: ['setFlag'],
        flags: [
          'legendary.groudon.land-nail-one',
          'legendary.groudon.land-nail-two',
          'legendary.groudon.land-nail-three',
        ],
      },
      {
        id: 'legendary.groudon.fault-walk',
        effectKinds: ['choose'],
        flags: [
          'legendary.groudon.pulse-one-held',
          'legendary.groudon.pulse-one-unheld',
          'legendary.groudon.pulse-two-held',
          'legendary.groudon.pulse-two-unheld',
          'legendary.groudon.pulse-three-held',
          'legendary.groudon.pulse-three-unheld',
        ],
      },
      {
        id: 'legendary.groudon.ash-knot',
        effectKinds: ['choose'],
        flags: [
          'legendary.groudon.cord-one-held',
          'legendary.groudon.cord-one-unheld',
          'legendary.groudon.cord-two-held',
          'legendary.groudon.cord-two-unheld',
          'legendary.groudon.cord-three-held',
          'legendary.groudon.cord-three-unheld',
        ],
      },
    ],
    trialObjects: [
      { mapId: 'oasis-town', objectIds: ['sunscar-well-keeper'] },
      {
        mapId: 'bone-quarry',
        objectIds: [
          'groudon-fault-crack',
          'groudon-boundary-stones',
          'groudon-land-nail-one',
          'groudon-land-nail-two',
          'groudon-land-nail-three',
          'groudon-pulse-one',
          'groudon-pulse-two',
          'groudon-pulse-three',
          'groudon-cord-one',
          'groudon-cord-two',
          'groudon-cord-three',
        ],
      },
    ],
    entranceApproach: { tileX: 24, tileY: 16, direction: 'up' },
    fieldEntranceId: 'bone-quarry-red-vault-entrance',
    fieldReturnAnchor: 'bone-quarry-red-vault-exit',
  },
  {
    questId: 'legendary.rayquaza',
    speciesId: 'rayquaza',
    title: 'The Divided Sky',
    lairId: 'sky-ruins-lair',
    level: 58,
    roomId: 'sky-ruins-ozone-nave',
    roomPrefix: 'ozone-nave',
    zoneId: 'skyreach',
    fieldMap: 'sky-ruins',
    openFlag: 'legendary.rayquaza.ozone-nave-open',
    worldChangeFlag: 'legendary.rayquaza.sky-settled',
    discoveryId: 'rayquaza-third-sky',
    beatIds: [
      'divided-sky',
      'three-wind-vanes',
      'sky-watch',
      'sky-knot',
      'ozone-nave',
    ],
    beatRoles: ['lead', 'trial', 'trial', 'trial', 'confrontation'],
    signatureBeatId: 'sky-watch',
    signatureId: 'legendary.rayquaza.sky-watch',
    leadWorldFlags: [
      'world.rayquaza.sky-reader-heard',
      'world.rayquaza.fallen-vanes-read',
      'world.rayquaza.sky-mirror-read',
    ],
    progression: [
      {
        addFlags: [
          'world.rayquaza.sky-reader-heard',
          'world.rayquaza.fallen-vanes-read',
          'world.rayquaza.sky-mirror-read',
        ],
        expectBeat: 'three-wind-vanes',
        expectFlags: [],
      },
      {
        addFlags: [
          'legendary.rayquaza.vane-rain',
          'legendary.rayquaza.vane-sun',
          'legendary.rayquaza.vane-clean',
        ],
        expectBeat: 'sky-watch',
        expectFlags: ['legendary.rayquaza.vanes-raised'],
      },
      {
        addFlags: [
          'legendary.rayquaza.pattern-first-held',
          'legendary.rayquaza.pattern-second-held',
          'legendary.rayquaza.pattern-third-held',
        ],
        expectBeat: 'sky-knot',
        expectFlags: [
          'legendary.rayquaza.sky-watch',
          'legendary.rayquaza.still-eye-open',
        ],
      },
      {
        addFlags: [
          'legendary.rayquaza.cord-one-held',
          'legendary.rayquaza.cord-two-held',
          'legendary.rayquaza.cord-three-held',
        ],
        expectBeat: 'ozone-nave',
        expectFlags: [
          'legendary.rayquaza.sky-knot',
          'legendary.rayquaza.ozone-nave-open',
        ],
      },
    ],
    finalBeatId: 'ozone-nave',
    finalTrialFlags: [
      'legendary.rayquaza.vane-rain',
      'legendary.rayquaza.vane-sun',
      'legendary.rayquaza.vane-clean',
      'legendary.rayquaza.vanes-raised',
      'legendary.rayquaza.pattern-first-held',
      'legendary.rayquaza.pattern-second-held',
      'legendary.rayquaza.pattern-third-held',
      'legendary.rayquaza.sky-watch',
      'legendary.rayquaza.still-eye-open',
      'legendary.rayquaza.cord-one-held',
      'legendary.rayquaza.cord-two-held',
      'legendary.rayquaza.cord-three-held',
      'legendary.rayquaza.sky-knot',
      'legendary.rayquaza.ozone-nave-open',
    ],
    orderedTrials: [
      {
        handlerId: 'legendary.rayquaza.sky-watch',
        interactionIds: [
          'rayquaza-pattern-first',
          'rayquaza-pattern-second',
          'rayquaza-pattern-third',
        ],
        heldFlags: [
          'legendary.rayquaza.pattern-first-held',
          'legendary.rayquaza.pattern-second-held',
          'legendary.rayquaza.pattern-third-held',
        ],
        resetFlags: [
          'legendary.rayquaza.pattern-first-unheld',
          'legendary.rayquaza.pattern-second-unheld',
          'legendary.rayquaza.pattern-third-unheld',
        ],
        firstRuntime: {
          zoneId: 'skyreach',
          subAreaId: 'sky-ruins',
          anchorId: 'sky-ruins-from-glide',
          objectId: 'rayquaza-pattern-first',
          beatId: 'sky-watch',
          heldFlag: 'legendary.rayquaza.pattern-first-held',
        },
      },
      {
        handlerId: 'legendary.rayquaza.sky-knot',
        interactionIds: [
          'rayquaza-cord-one',
          'rayquaza-cord-two',
          'rayquaza-cord-three',
        ],
        heldFlags: [
          'legendary.rayquaza.cord-one-held',
          'legendary.rayquaza.cord-two-held',
          'legendary.rayquaza.cord-three-held',
        ],
        resetFlags: [
          'legendary.rayquaza.cord-one-unheld',
          'legendary.rayquaza.cord-two-unheld',
          'legendary.rayquaza.cord-three-unheld',
        ],
        firstRuntime: {
          zoneId: 'skyreach',
          subAreaId: 'sky-ruins',
          anchorId: 'sky-ruins-from-glide',
          objectId: 'rayquaza-cord-one',
          beatId: 'sky-knot',
          heldFlag: 'legendary.rayquaza.cord-one-held',
        },
      },
    ],
    flagSteps: [
      {
        handlerId: 'legendary.rayquaza.three-wind-vanes',
        steps: [
          {
            interactionId: 'rayquaza-vane-rain',
            flag: 'legendary.rayquaza.vane-rain',
          },
          {
            interactionId: 'rayquaza-vane-sun',
            flag: 'legendary.rayquaza.vane-sun',
          },
          {
            interactionId: 'rayquaza-vane-clean',
            flag: 'legendary.rayquaza.vane-clean',
          },
        ],
      },
    ],
    handlerDecls: [
      {
        id: 'legendary.rayquaza.three-wind-vanes',
        effectKinds: ['setFlag'],
        flags: [
          'legendary.rayquaza.vane-rain',
          'legendary.rayquaza.vane-sun',
          'legendary.rayquaza.vane-clean',
        ],
      },
      {
        id: 'legendary.rayquaza.sky-watch',
        effectKinds: ['choose'],
        flags: [
          'legendary.rayquaza.pattern-first-held',
          'legendary.rayquaza.pattern-first-unheld',
          'legendary.rayquaza.pattern-second-held',
          'legendary.rayquaza.pattern-second-unheld',
          'legendary.rayquaza.pattern-third-held',
          'legendary.rayquaza.pattern-third-unheld',
        ],
      },
      {
        id: 'legendary.rayquaza.sky-knot',
        effectKinds: ['choose'],
        flags: [
          'legendary.rayquaza.cord-one-held',
          'legendary.rayquaza.cord-one-unheld',
          'legendary.rayquaza.cord-two-held',
          'legendary.rayquaza.cord-two-unheld',
          'legendary.rayquaza.cord-three-held',
          'legendary.rayquaza.cord-three-unheld',
        ],
      },
    ],
    trialObjects: [
      {
        mapId: 'cloudspire-observatory',
        objectIds: ['cloudspire-sky-reader'],
      },
      {
        mapId: 'sky-ruins',
        startAnchorId: 'sky-ruins-from-glide',
        objectIds: [
          'rayquaza-fallen-vanes',
          'rayquaza-sky-mirror',
          'rayquaza-vane-rain',
          'rayquaza-vane-sun',
          'rayquaza-vane-clean',
          'rayquaza-pattern-first',
          'rayquaza-pattern-second',
          'rayquaza-pattern-third',
          'rayquaza-cord-one',
          'rayquaza-cord-two',
          'rayquaza-cord-three',
        ],
      },
    ],
    entranceApproach: { tileX: 48, tileY: 8, direction: 'up' },
    fieldEntranceId: 'sky-ruins-ozone-nave-entrance',
    fieldReturnAnchor: 'sky-ruins-ozone-nave-exit',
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

describe('Gen III-B authored quest records', () => {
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
        ]),
      );
      expect(quest.rewards ?? []).toEqual([]);
      expect(quest.uniqueEncounter.formChoice).toBeUndefined();
      const serialized = JSON.stringify(quest);
      expect(serialized).not.toContain('grantItem');
      expect(serialized).not.toContain('grantMoney');
      expect(serialized).not.toContain('grantFieldAbility');
      expect(serialized).not.toContain('discoverWaypoint');
      expect(serialized).not.toContain('setCompletionMark');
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

  it('uses globally unique signature ids and the accepted lairs', () => {
    const signatures = SPECIES.map((species) => species.signatureId);
    expect(new Set(signatures).size).toBe(signatures.length);
    expect(new Set(SPECIES.map((species) => species.roomId)).size).toBe(
      SPECIES.length,
    );
    expect(SPECIES.map((species) => species.lairId)).toEqual([
      'tanglefall-lair',
      'storm-wreck-lair',
      'bone-quarry-lair',
      'sky-ruins-lair',
    ]);
  });
});

/* ------------------------------------------------------------------ */
/* Handlers and flags                                                 */
/* ------------------------------------------------------------------ */

describe('Gen III-B trial handlers', () => {
  for (const species of SPECIES) {
    it(`${species.speciesId} declares, implements, and scopes its content handlers`, () => {
      expect(species.handlerDecls.length).toBeGreaterThanOrEqual(1);
      for (const expected of species.handlerDecls) {
        const declaration = PRODUCTION_QUEST_HANDLER_REGISTRY.find(
          (candidate) => candidate.id === expected.id,
        );
        expect(declaration, `missing handler declaration ${expected.id}`).toBeDefined();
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

    it(`${species.speciesId} rejects a handler invocation from another quest scope`, () => {
      expect(
        species.orderedTrials.length + species.flagSteps.length,
      ).toBeGreaterThanOrEqual(1);
      for (const ordered of species.orderedTrials) {
        expect(
          trialResult(
            ordered.handlerId,
            'side.orchard-second-harvest',
            [],
            ordered.interactionIds[0]!,
          ),
        ).toMatchObject({ ok: false, reason: 'scope-mismatch' });
      }
      for (const group of species.flagSteps) {
        expect(
          trialResult(
            group.handlerId,
            'side.orchard-second-harvest',
            [],
            group.steps[0]!.interactionId,
          ),
        ).toMatchObject({ ok: false, reason: 'scope-mismatch' });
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
        if (ordered.interactionIds.length >= 3) {
          expect(
            trialResult(
              ordered.handlerId,
              species.questId,
              [ordered.heldFlags[0]!],
              ordered.interactionIds[lastIndex]!,
            ),
          ).toMatchObject({
            ok: true,
            effects: [{ choose: ordered.resetFlags[lastIndex]! }],
          });
        }
      });

      it(`${species.speciesId} declares an exclusive group for every ${ordered.handlerId} step`, () => {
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
          ).toMatchObject({
            ok: true,
            effects: [{ setFlag: step.flag }],
          });
        }
      }
    });
  }
});

describe('Gen III-B beat progression', () => {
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

describe('Gen III-B confrontation rooms and lair wiring', () => {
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
        const start =
          group.startAnchorId === undefined
            ? map.spawns.find((spawn) => spawn.role === 'player-start')
            : map.spawns.find(
                (spawn) => spawn.anchorId === group.startAnchorId,
              );
        if (start === undefined) {
          throw new Error(`Missing start anchor for ${group.mapId}.`);
        }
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

describe('Gen III-B runtime trials and capture', () => {
  for (const species of SPECIES) {
    for (const ordered of species.orderedTrials) {
      it(`${species.speciesId} runs the first step of ${ordered.handlerId} through the production interaction and autosaves`, async () => {
        const runtime = ordered.firstRuntime;
        const snapshot = boostedSave(
          species,
          runtime.beatId,
          [],
          {
            zoneId: runtime.zoneId,
            subAreaId: runtime.subAreaId,
            anchorId: runtime.anchorId,
          },
        );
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

describe('Gen III-B validator mutations', () => {
  it('emits QST-UNIQUE when Latios drops acquireUnique', () => {
    const contentDir = copyProductionContent();
    editJson(questPath(contentDir, 'legendary.latios'), (value) => {
      value.beats[3].effects = value.beats[3].effects.filter(
        (effect: any) => effect.acquireUnique === undefined,
      );
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-UNIQUE',
      'quests/legendary.latios.json.beats[3].effects',
    );
  });

  it('emits QST-UNIQUE when Kyogre drifts from the Storm-Wreck level band', () => {
    const contentDir = copyProductionContent();
    editJson(questPath(contentDir, 'legendary.kyogre'), (value) => {
      value.uniqueEncounter.level = 47;
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-UNIQUE',
      'quests/legendary.kyogre.json.uniqueEncounter.level',
    );
  });

  it('emits QST-LEAD when Groudon loses its environmental lead source', () => {
    const contentDir = copyProductionContent();
    editJson(interactionPath(contentDir, 'groudon-fault-crack-read'), (value) => {
      value.effects = value.effects.filter(
        (effect: any) => effect.discoverQuest === undefined,
      );
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-LEAD',
      'quests/legendary.groudon.json.leads[1].source',
    );
  });

  it('emits QST-HANDLER for an unregistered Rayquaza trial handler', () => {
    const contentDir = copyProductionContent();
    editJson(interactionPath(contentDir, 'rayquaza-vane-rain'), (value) => {
      value.handlerId = 'legendary.rayquaza.unknown';
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-HANDLER',
      'interactions/rayquaza-vane-rain.json.handlerId',
    );
  });

  it('emits QST-FLAG when the Kyogre valve handler stops producing its held flags', () => {
    const contentDir = copyProductionContent();
    for (const interactionId of [
      'kyogre-valve-one',
      'kyogre-valve-two',
      'kyogre-valve-three',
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

  it('emits QST-GATE when Groudon progression reads a badge', () => {
    const contentDir = copyProductionContent();
    editJson(questPath(contentDir, 'legendary.groudon'), (value) => {
      value.beats[0].objectives[0].doneWhen = {
        all: [
          { flag: 'world.groudon.well-keeper-heard' },
          { badgeAtLeast: 1 },
        ],
      };
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-GATE',
      'quests/legendary.groudon.json.beats[0].objectives[0].doneWhen.all[1].badgeAtLeast',
    );
  });

  it('emits QST-HANDLER when a handler declares a write outside its flag owner scope', () => {
    const contentDir = copyProductionContent();
    editJson(flagsPath(contentDir), (value) => {
      const flag = value.flags.find(
        (entry: any) => entry.id === 'legendary.rayquaza.vane-rain',
      );
      flag.owner = 'world';
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-HANDLER',
      expect.stringContaining(
        'handlers.legendary.rayquaza.three-wind-vanes.allowedFlagWrites[0]',
      ),
    );
  });
});
