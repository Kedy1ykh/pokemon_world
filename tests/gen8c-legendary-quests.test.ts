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
import { buildSaveFixture } from './support/save-fixture';
import { zeroRandom } from './support/save-facts';
import {
  loadProductionSaveContent,
  type ProductionSaveContent,
} from './support/save-content';
import {
  createMemorySaveService,
  type MemorySaveServiceHandle,
} from './support/memory-save-service';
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
  waitUntil(predicate, 'The expected Gen VIII-C state was not reached.');

interface OrderedTrial {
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
  readonly socialLeadInteractionId: string;
  readonly environmentalLeadInteractionId: string;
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
  readonly ordered: readonly OrderedTrial[];
  readonly handlerDecls: readonly {
    readonly id: string;
    readonly effectKinds: readonly string[];
    readonly flags: readonly string[];
  }[];
  readonly trialObjects: readonly {
    readonly mapId: string;
    readonly objectIds: readonly string[];
  }[];
  readonly entranceApproach: {
    readonly tileX: number;
    readonly tileY: number;
    readonly direction: 'up' | 'down' | 'left' | 'right';
  };
  readonly fieldEntranceId: string;
  readonly fieldReturnAnchor: string;
  readonly revealGlass: boolean;
}

const GLASTRIER_GATE_HELD = [
  'legendary.glastrier.frost-gate-first-held',
  'legendary.glastrier.frost-gate-second-held',
  'legendary.glastrier.frost-gate-third-held',
];
const GLASTRIER_BED_HELD = [
  'legendary.glastrier.ice-root-bed-first-held',
  'legendary.glastrier.ice-root-bed-second-held',
  'legendary.glastrier.ice-root-bed-third-held',
];
const GLASTRIER_HARVEST_HELD = [
  'legendary.glastrier.harvest-held',
  'legendary.glastrier.plant-held',
];
const SPECTRIER_BELL_HELD = [
  'legendary.spectrier.night-bell-first-held',
  'legendary.spectrier.night-bell-second-held',
  'legendary.spectrier.night-bell-third-held',
];
const SPECTRIER_SHADE_HELD = [
  'legendary.spectrier.shade-bed-first-held',
  'legendary.spectrier.shade-bed-second-held',
  'legendary.spectrier.shade-bed-third-held',
];
const SPECTRIER_ROAD_HELD = [
  'legendary.spectrier.road-stone-first-held',
  'legendary.spectrier.road-stone-second-held',
  'legendary.spectrier.road-stone-third-held',
];
const CALYREX_TOKEN_HELD = [
  'legendary.calyrex.token-crown-held',
  'legendary.calyrex.token-seed-held',
  'legendary.calyrex.token-season-held',
];
const CALYREX_VESSEL_HELD = [
  'legendary.calyrex.vessel-consent-held',
  'legendary.calyrex.word-crown-held',
  'legendary.calyrex.word-seed-held',
  'legendary.calyrex.word-season-held',
];
const ENAMORUS_THAW_HELD = [
  'legendary.enamorus.thaw-water-held',
  'legendary.enamorus.thaw-wind-held',
  'legendary.enamorus.thaw-bloom-held',
];
const ENAMORUS_OFFERING_HELD = [
  'legendary.enamorus.offering-water-held',
  'legendary.enamorus.offering-wind-held',
  'legendary.enamorus.offering-bloom-held',
];
const ENAMORUS_RITE_HELD = [
  'legendary.enamorus.rite-pour-held',
  'legendary.enamorus.rite-bloom-held',
  'legendary.enamorus.rite-hearth-held',
];

const SPECIES: readonly SpeciesCase[] = [
  {
    questId: 'legendary.glastrier',
    speciesId: 'glastrier',
    title: 'The Out-of-Season Freeze',
    lairId: 'ice-caves-lair',
    level: 36,
    roomId: 'ice-caves-frost-steeds-cave',
    roomPrefix: 'frost-steeds-cave',
    zoneId: 'frostveil',
    fieldMap: 'ice-caves',
    openFlag: 'legendary.glastrier.frost-cave-open',
    worldChangeFlag: 'legendary.glastrier.freeze-lifted',
    socialLeadInteractionId: 'pell-talk',
    environmentalLeadInteractionId: 'glastrier-locked-lake',
    beatIds: [
      'out-of-season-freeze',
      'frozen-lake',
      'ice-root-beds',
      'iceroot-harvest',
      'frost-steeds-cave',
    ],
    beatRoles: ['lead', 'trial', 'trial', 'trial', 'confrontation'],
    signatureBeatId: 'iceroot-harvest',
    signatureId: 'legendary.glastrier.iceroot-harvest',
    leadWorldFlags: [
      'world.glastrier.ice-festival-keeper-heard',
      'world.glastrier.locked-lake-read',
      'world.glastrier.frost-scars-read',
      'world.glastrier.ice-root-beds-read',
    ],
    progression: [
      {
        addFlags: [
          'world.glastrier.ice-festival-keeper-heard',
          'world.glastrier.locked-lake-read',
          'world.glastrier.frost-scars-read',
          'world.glastrier.ice-root-beds-read',
        ],
        expectBeat: 'frozen-lake',
        expectFlags: [],
      },
      {
        addFlags: GLASTRIER_GATE_HELD,
        expectBeat: 'ice-root-beds',
        expectFlags: [],
      },
      {
        addFlags: GLASTRIER_BED_HELD,
        expectBeat: 'iceroot-harvest',
        expectFlags: [],
      },
      {
        addFlags: GLASTRIER_HARVEST_HELD,
        expectBeat: 'frost-steeds-cave',
        expectFlags: [
          'legendary.glastrier.iceroot-harvest',
          'legendary.glastrier.steed-track-open',
          'legendary.glastrier.frost-cave-open',
        ],
      },
    ],
    finalBeatId: 'frost-steeds-cave',
    finalTrialFlags: [
      ...GLASTRIER_GATE_HELD,
      ...GLASTRIER_BED_HELD,
      ...GLASTRIER_HARVEST_HELD,
      'legendary.glastrier.iceroot-harvest',
      'legendary.glastrier.steed-track-open',
      'legendary.glastrier.frost-cave-open',
    ],
    ordered: [
      {
        handlerId: 'legendary.glastrier.frozen-lake',
        interactionIds: [
          'glastrier-frost-gate-first',
          'glastrier-frost-gate-second',
          'glastrier-frost-gate-third',
        ],
        heldFlags: GLASTRIER_GATE_HELD,
        resetFlags: [
          'legendary.glastrier.frost-gate-first-unheld',
          'legendary.glastrier.frost-gate-second-unheld',
          'legendary.glastrier.frost-gate-third-unheld',
        ],
        firstRuntime: {
          zoneId: 'frostveil',
          subAreaId: 'ice-caves',
          anchorId: 'ice-caves-start',
          objectId: 'glastrier-frost-gate-first',
          beatId: 'frozen-lake',
          heldFlag: 'legendary.glastrier.frost-gate-first-held',
        },
      },
      {
        handlerId: 'legendary.glastrier.ice-root-beds',
        interactionIds: [
          'glastrier-bed-first',
          'glastrier-bed-second',
          'glastrier-bed-third',
        ],
        heldFlags: GLASTRIER_BED_HELD,
        resetFlags: [
          'legendary.glastrier.ice-root-bed-first-unheld',
          'legendary.glastrier.ice-root-bed-second-unheld',
          'legendary.glastrier.ice-root-bed-third-unheld',
        ],
        firstRuntime: {
          zoneId: 'frostveil',
          subAreaId: 'ice-caves',
          anchorId: 'ice-caves-start',
          objectId: 'glastrier-bed-first',
          beatId: 'ice-root-beds',
          heldFlag: 'legendary.glastrier.ice-root-bed-first-held',
        },
      },
      {
        handlerId: 'legendary.glastrier.iceroot-harvest',
        interactionIds: ['glastrier-iceroot-harvest', 'glastrier-root-niche'],
        heldFlags: GLASTRIER_HARVEST_HELD,
        resetFlags: [
          'legendary.glastrier.harvest-unheld',
          'legendary.glastrier.plant-unheld',
        ],
        firstRuntime: {
          zoneId: 'frostveil',
          subAreaId: 'ice-caves',
          anchorId: 'ice-caves-start',
          objectId: 'glastrier-iceroot-harvest',
          beatId: 'iceroot-harvest',
          heldFlag: 'legendary.glastrier.harvest-held',
        },
      },
    ],
    handlerDecls: [
      {
        id: 'legendary.glastrier.frozen-lake',
        effectKinds: ['choose'],
        flags: [
          'legendary.glastrier.frost-gate-first-held',
          'legendary.glastrier.frost-gate-first-unheld',
          'legendary.glastrier.frost-gate-second-held',
          'legendary.glastrier.frost-gate-second-unheld',
          'legendary.glastrier.frost-gate-third-held',
          'legendary.glastrier.frost-gate-third-unheld',
        ],
      },
      {
        id: 'legendary.glastrier.ice-root-beds',
        effectKinds: ['choose'],
        flags: [
          'legendary.glastrier.ice-root-bed-first-held',
          'legendary.glastrier.ice-root-bed-first-unheld',
          'legendary.glastrier.ice-root-bed-second-held',
          'legendary.glastrier.ice-root-bed-second-unheld',
          'legendary.glastrier.ice-root-bed-third-held',
          'legendary.glastrier.ice-root-bed-third-unheld',
        ],
      },
      {
        id: 'legendary.glastrier.iceroot-harvest',
        effectKinds: ['choose'],
        flags: [
          'legendary.glastrier.harvest-held',
          'legendary.glastrier.harvest-unheld',
          'legendary.glastrier.plant-held',
          'legendary.glastrier.plant-unheld',
        ],
      },
    ],
    trialObjects: [
      {
        mapId: 'ice-caves',
        objectIds: [
          'glastrier-locked-lake',
          'glastrier-frost-scars',
          'glastrier-frozen-beds',
          'glastrier-frost-gate-first',
          'glastrier-frost-gate-second',
          'glastrier-frost-gate-third',
          'glastrier-bed-first',
          'glastrier-bed-second',
          'glastrier-bed-third',
          'glastrier-iceroot-harvest',
          'glastrier-root-niche',
        ],
      },
    ],
    entranceApproach: { tileX: 34, tileY: 7, direction: 'up' },
    fieldEntranceId: 'ice-caves-frost-steeds-cave-entrance',
    fieldReturnAnchor: 'ice-caves-frost-steeds-cave-exit',
    revealGlass: false,
  },
  {
    questId: 'legendary.spectrier',
    speciesId: 'spectrier',
    title: 'The Stolen Sleep',
    lairId: 'snowbound-ruins-lair',
    level: 36,
    roomId: 'snowbound-ruins-night-steeds-ruin',
    roomPrefix: 'night-steeds-ruin',
    zoneId: 'frostveil',
    fieldMap: 'snowbound-ruins',
    openFlag: 'legendary.spectrier.night-ruin-open',
    worldChangeFlag: 'legendary.spectrier.night-quiet',
    socialLeadInteractionId: 'frostveil-night-watch-talk',
    environmentalLeadInteractionId: 'spectrier-hoof-marks',
    beatIds: [
      'stolen-sleep',
      'three-night-bells',
      'shade-root-bed',
      'midnight-ride',
      'night-steeds-ruin',
    ],
    beatRoles: ['lead', 'trial', 'trial', 'trial', 'confrontation'],
    signatureBeatId: 'midnight-ride',
    signatureId: 'legendary.spectrier.midnight-ride',
    leadWorldFlags: [
      'world.spectrier.night-watch-heard',
      'world.spectrier.dark-windows-read',
      'world.spectrier.hoof-marks-read',
      'world.spectrier.shade-root-bed-read',
    ],
    progression: [
      {
        addFlags: [
          'world.spectrier.night-watch-heard',
          'world.spectrier.dark-windows-read',
          'world.spectrier.hoof-marks-read',
          'world.spectrier.shade-root-bed-read',
        ],
        expectBeat: 'three-night-bells',
        expectFlags: [],
      },
      {
        addFlags: SPECTRIER_BELL_HELD,
        expectBeat: 'shade-root-bed',
        expectFlags: [],
      },
      {
        addFlags: SPECTRIER_SHADE_HELD,
        expectBeat: 'midnight-ride',
        expectFlags: [],
      },
      {
        addFlags: SPECTRIER_ROAD_HELD,
        expectBeat: 'night-steeds-ruin',
        expectFlags: [
          'legendary.spectrier.midnight-ride',
          'legendary.spectrier.dreams-safe',
          'legendary.spectrier.night-ruin-open',
        ],
      },
    ],
    finalBeatId: 'night-steeds-ruin',
    finalTrialFlags: [
      ...SPECTRIER_BELL_HELD,
      ...SPECTRIER_SHADE_HELD,
      ...SPECTRIER_ROAD_HELD,
      'legendary.spectrier.midnight-ride',
      'legendary.spectrier.dreams-safe',
      'legendary.spectrier.night-ruin-open',
    ],
    ordered: [
      {
        handlerId: 'legendary.spectrier.three-night-bells',
        interactionIds: [
          'spectrier-night-bell-first',
          'spectrier-night-bell-second',
          'spectrier-night-bell-third',
        ],
        heldFlags: SPECTRIER_BELL_HELD,
        resetFlags: [
          'legendary.spectrier.night-bell-first-unheld',
          'legendary.spectrier.night-bell-second-unheld',
          'legendary.spectrier.night-bell-third-unheld',
        ],
        firstRuntime: {
          zoneId: 'frostveil',
          subAreaId: 'ice-fishing-town',
          anchorId: 'ice-fishing-town-start',
          objectId: 'spectrier-night-bell-first',
          beatId: 'three-night-bells',
          heldFlag: 'legendary.spectrier.night-bell-first-held',
        },
      },
      {
        handlerId: 'legendary.spectrier.shade-root-bed',
        interactionIds: [
          'spectrier-shade-bed-first',
          'spectrier-shade-bed-second',
          'spectrier-shade-bed-third',
        ],
        heldFlags: SPECTRIER_SHADE_HELD,
        resetFlags: [
          'legendary.spectrier.shade-bed-first-unheld',
          'legendary.spectrier.shade-bed-second-unheld',
          'legendary.spectrier.shade-bed-third-unheld',
        ],
        firstRuntime: {
          zoneId: 'frostveil',
          subAreaId: 'snowbound-ruins',
          anchorId: 'snowbound-ruins-start',
          objectId: 'spectrier-shade-bed-first',
          beatId: 'shade-root-bed',
          heldFlag: 'legendary.spectrier.shade-bed-first-held',
        },
      },
      {
        handlerId: 'legendary.spectrier.midnight-ride',
        interactionIds: [
          'spectrier-road-stone-first',
          'spectrier-road-stone-second',
          'spectrier-road-stone-third',
        ],
        heldFlags: SPECTRIER_ROAD_HELD,
        resetFlags: [
          'legendary.spectrier.road-stone-first-unheld',
          'legendary.spectrier.road-stone-second-unheld',
          'legendary.spectrier.road-stone-third-unheld',
        ],
        firstRuntime: {
          zoneId: 'frostveil',
          subAreaId: 'snowbound-ruins',
          anchorId: 'snowbound-ruins-start',
          objectId: 'spectrier-road-stone-first',
          beatId: 'midnight-ride',
          heldFlag: 'legendary.spectrier.road-stone-first-held',
        },
      },
    ],
    handlerDecls: [
      {
        id: 'legendary.spectrier.three-night-bells',
        effectKinds: ['choose'],
        flags: [
          'legendary.spectrier.night-bell-first-held',
          'legendary.spectrier.night-bell-first-unheld',
          'legendary.spectrier.night-bell-second-held',
          'legendary.spectrier.night-bell-second-unheld',
          'legendary.spectrier.night-bell-third-held',
          'legendary.spectrier.night-bell-third-unheld',
        ],
      },
      {
        id: 'legendary.spectrier.shade-root-bed',
        effectKinds: ['choose'],
        flags: [
          'legendary.spectrier.shade-bed-first-held',
          'legendary.spectrier.shade-bed-first-unheld',
          'legendary.spectrier.shade-bed-second-held',
          'legendary.spectrier.shade-bed-second-unheld',
          'legendary.spectrier.shade-bed-third-held',
          'legendary.spectrier.shade-bed-third-unheld',
        ],
      },
      {
        id: 'legendary.spectrier.midnight-ride',
        effectKinds: ['choose'],
        flags: [
          'legendary.spectrier.road-stone-first-held',
          'legendary.spectrier.road-stone-first-unheld',
          'legendary.spectrier.road-stone-second-held',
          'legendary.spectrier.road-stone-second-unheld',
          'legendary.spectrier.road-stone-third-held',
          'legendary.spectrier.road-stone-third-unheld',
        ],
      },
    ],
    trialObjects: [
      {
        mapId: 'ice-fishing-town',
        objectIds: [
          'spectrier-dark-windows',
          'spectrier-night-bell-first',
          'spectrier-night-bell-second',
          'spectrier-night-bell-third',
        ],
      },
      {
        mapId: 'snowbound-ruins',
        objectIds: [
          'spectrier-hoof-marks',
          'spectrier-shade-root-bed',
          'spectrier-shade-bed-first',
          'spectrier-shade-bed-second',
          'spectrier-shade-bed-third',
          'spectrier-road-stone-first',
          'spectrier-road-stone-second',
          'spectrier-road-stone-third',
        ],
      },
    ],
    entranceApproach: { tileX: 12, tileY: 10, direction: 'up' },
    fieldEntranceId: 'snowbound-ruins-night-steeds-ruin-entrance',
    fieldReturnAnchor: 'snowbound-ruins-night-steeds-ruin-exit',
    revealGlass: false,
  },
  {
    questId: 'legendary.calyrex',
    speciesId: 'calyrex',
    title: 'The Empty Harvest Seat',
    lairId: 'crown-shrine-lair',
    level: 50,
    roomId: 'crown-shrine-harvest-seat',
    roomPrefix: 'harvest-seat',
    zoneId: 'spireward',
    fieldMap: 'upper-range',
    openFlag: 'legendary.calyrex.harvest-seat-open',
    worldChangeFlag: 'legendary.calyrex.harvest-returned',
    socialLeadInteractionId: 'spireward-harvest-keeper-talk',
    environmentalLeadInteractionId: 'calyrex-empty-seat',
    beatIds: [
      'empty-harvest-seat',
      'three-harvest-tokens',
      'borrowed-vessel',
      'steed-tellings',
      'harvest-seat',
    ],
    beatRoles: ['lead', 'trial', 'trial', 'trial', 'confrontation'],
    signatureBeatId: 'borrowed-vessel',
    signatureId: 'legendary.calyrex.borrowed-vessel',
    leadWorldFlags: [
      'world.calyrex.harvest-keeper-heard',
      'world.calyrex.harvest-seat-read',
      'world.calyrex.cold-hearth-read',
      'world.calyrex.harvest-marks-read',
    ],
    progression: [
      {
        addFlags: [
          'world.calyrex.harvest-keeper-heard',
          'world.calyrex.harvest-seat-read',
          'world.calyrex.cold-hearth-read',
          'world.calyrex.harvest-marks-read',
        ],
        expectBeat: 'three-harvest-tokens',
        expectFlags: [],
      },
      {
        addFlags: CALYREX_TOKEN_HELD,
        expectBeat: 'borrowed-vessel',
        expectFlags: [],
      },
      {
        addFlags: CALYREX_VESSEL_HELD,
        expectBeat: 'steed-tellings',
        expectFlags: [
          'legendary.calyrex.borrowed-vessel',
          'legendary.calyrex.king-strength-returned',
          'legendary.calyrex.festival-revived',
        ],
      },
      {
        addFlags: [
          'legendary.calyrex.winter-telling-read',
          'legendary.calyrex.night-telling-read',
        ],
        expectBeat: 'harvest-seat',
        expectFlags: [
          'legendary.calyrex.steed-tellings-read',
          'legendary.calyrex.harvest-seat-open',
        ],
      },
    ],
    finalBeatId: 'harvest-seat',
    finalTrialFlags: [
      ...CALYREX_TOKEN_HELD,
      ...CALYREX_VESSEL_HELD,
      'legendary.calyrex.winter-telling-read',
      'legendary.calyrex.night-telling-read',
      'legendary.calyrex.borrowed-vessel',
      'legendary.calyrex.king-strength-returned',
      'legendary.calyrex.festival-revived',
      'legendary.calyrex.steed-tellings-read',
      'legendary.calyrex.harvest-seat-open',
    ],
    ordered: [
      {
        handlerId: 'legendary.calyrex.three-harvest-tokens',
        interactionIds: [
          'calyrex-token-crown',
          'calyrex-token-seed',
          'calyrex-token-season',
        ],
        heldFlags: CALYREX_TOKEN_HELD,
        resetFlags: [
          'legendary.calyrex.token-crown-unheld',
          'legendary.calyrex.token-seed-unheld',
          'legendary.calyrex.token-season-unheld',
        ],
        firstRuntime: {
          zoneId: 'spireward',
          subAreaId: 'upper-range',
          anchorId: 'upper-range-start',
          objectId: 'calyrex-token-crown',
          beatId: 'three-harvest-tokens',
          heldFlag: 'legendary.calyrex.token-crown-held',
        },
      },
      {
        handlerId: 'legendary.calyrex.borrowed-vessel',
        interactionIds: [
          'calyrex-vessel-consent',
          'calyrex-vessel-word-crown',
          'calyrex-vessel-word-seed',
          'calyrex-vessel-word-season',
        ],
        heldFlags: CALYREX_VESSEL_HELD,
        resetFlags: [
          'legendary.calyrex.vessel-consent-unheld',
          'legendary.calyrex.word-crown-unheld',
          'legendary.calyrex.word-seed-unheld',
          'legendary.calyrex.word-season-unheld',
        ],
        firstRuntime: {
          zoneId: 'spireward',
          subAreaId: 'upper-range',
          anchorId: 'upper-range-start',
          objectId: 'calyrex-vessel-consent',
          beatId: 'borrowed-vessel',
          heldFlag: 'legendary.calyrex.vessel-consent-held',
        },
      },
    ],
    handlerDecls: [
      {
        id: 'legendary.calyrex.three-harvest-tokens',
        effectKinds: ['choose'],
        flags: [
          'legendary.calyrex.token-crown-held',
          'legendary.calyrex.token-crown-unheld',
          'legendary.calyrex.token-seed-held',
          'legendary.calyrex.token-seed-unheld',
          'legendary.calyrex.token-season-held',
          'legendary.calyrex.token-season-unheld',
        ],
      },
      {
        id: 'legendary.calyrex.borrowed-vessel',
        effectKinds: ['choose'],
        flags: [
          'legendary.calyrex.vessel-consent-held',
          'legendary.calyrex.vessel-consent-unheld',
          'legendary.calyrex.word-crown-held',
          'legendary.calyrex.word-crown-unheld',
          'legendary.calyrex.word-seed-held',
          'legendary.calyrex.word-seed-unheld',
          'legendary.calyrex.word-season-held',
          'legendary.calyrex.word-season-unheld',
        ],
      },
      {
        id: 'legendary.calyrex.steed-tellings',
        effectKinds: ['setFlag'],
        flags: [
          'legendary.calyrex.winter-telling-read',
          'legendary.calyrex.night-telling-read',
        ],
      },
    ],
    trialObjects: [
      {
        mapId: 'upper-range',
        objectIds: [
          'calyrex-empty-seat',
          'calyrex-cold-hearth',
          'calyrex-harvest-marks',
          'calyrex-token-crown',
          'calyrex-token-seed',
          'calyrex-token-season',
          'calyrex-vessel-consent',
          'calyrex-vessel-word-crown',
          'calyrex-vessel-word-seed',
          'calyrex-vessel-word-season',
          'calyrex-relief-winter',
          'calyrex-relief-night',
        ],
      },
    ],
    entranceApproach: { tileX: 30, tileY: 9, direction: 'down' },
    fieldEntranceId: 'upper-range-harvest-seat-entrance',
    fieldReturnAnchor: 'upper-range-harvest-seat-exit',
    revealGlass: false,
  },
  {
    questId: 'legendary.enamorus',
    speciesId: 'enamorus',
    title: 'The Blank Fourth Line',
    lairId: 'old-barrow-lair',
    level: 10,
    roomId: 'old-barrow-spring-court',
    roomPrefix: 'spring-court',
    zoneId: 'hearthplain',
    fieldMap: 'old-barrow',
    openFlag: 'legendary.enamorus.spring-court-open',
    worldChangeFlag: 'legendary.enamorus.hearthplain-spring',
    socialLeadInteractionId: 'orris-talk',
    environmentalLeadInteractionId: 'enamorus-almanac',
    beatIds: [
      'blank-fourth-line',
      'three-thaws',
      'fourth-offering',
      'thaw-rite',
      'spring-court',
    ],
    beatRoles: ['lead', 'trial', 'trial', 'trial', 'confrontation'],
    signatureBeatId: 'thaw-rite',
    signatureId: 'legendary.enamorus.thaw-rite',
    leadWorldFlags: [
      'world.enamorus.orchard-warden-heard',
      'world.enamorus.almanac-line-read',
      'world.enamorus.spring-niche-read',
      'world.enamorus.spring-marks-read',
    ],
    progression: [
      {
        addFlags: [
          'world.enamorus.orchard-warden-heard',
          'world.enamorus.almanac-line-read',
          'world.enamorus.spring-niche-read',
          'world.enamorus.spring-marks-read',
        ],
        expectBeat: 'three-thaws',
        expectFlags: [],
      },
      {
        addFlags: ENAMORUS_THAW_HELD,
        expectBeat: 'fourth-offering',
        expectFlags: [],
      },
      {
        addFlags: ENAMORUS_OFFERING_HELD,
        expectBeat: 'thaw-rite',
        expectFlags: [
          'legendary.enamorus.fourth-line-filled',
          'legendary.enamorus.field-spring-wakes',
        ],
      },
      {
        addFlags: ENAMORUS_RITE_HELD,
        expectBeat: 'spring-court',
        expectFlags: [
          'legendary.enamorus.thaw-rite',
          'legendary.enamorus.spring-returned',
          'legendary.enamorus.spring-court-open',
        ],
      },
    ],
    finalBeatId: 'spring-court',
    finalTrialFlags: [
      ...ENAMORUS_THAW_HELD,
      ...ENAMORUS_OFFERING_HELD,
      ...ENAMORUS_RITE_HELD,
      'legendary.enamorus.fourth-line-filled',
      'legendary.enamorus.field-spring-wakes',
      'legendary.enamorus.thaw-rite',
      'legendary.enamorus.spring-returned',
      'legendary.enamorus.spring-court-open',
    ],
    ordered: [
      {
        handlerId: 'legendary.enamorus.three-thaws',
        interactionIds: [
          'enamorus-thaw-water',
          'enamorus-thaw-wind',
          'enamorus-thaw-bloom',
        ],
        heldFlags: ENAMORUS_THAW_HELD,
        resetFlags: [
          'legendary.enamorus.thaw-water-unheld',
          'legendary.enamorus.thaw-wind-unheld',
          'legendary.enamorus.thaw-bloom-unheld',
        ],
        firstRuntime: {
          zoneId: 'mirewood',
          subAreaId: 'drowned-bell',
          anchorId: 'drowned-bell-start',
          objectId: 'enamorus-thaw-water',
          beatId: 'three-thaws',
          heldFlag: 'legendary.enamorus.thaw-water-held',
        },
      },
      {
        handlerId: 'legendary.enamorus.fourth-offering',
        interactionIds: [
          'enamorus-offering-water',
          'enamorus-offering-wind',
          'enamorus-offering-bloom',
        ],
        heldFlags: ENAMORUS_OFFERING_HELD,
        resetFlags: [
          'legendary.enamorus.offering-water-unheld',
          'legendary.enamorus.offering-wind-unheld',
          'legendary.enamorus.offering-bloom-unheld',
        ],
        firstRuntime: {
          zoneId: 'hearthplain',
          subAreaId: 'old-barrow',
          anchorId: 'old-barrow-start',
          objectId: 'enamorus-offering-water',
          beatId: 'fourth-offering',
          heldFlag: 'legendary.enamorus.offering-water-held',
        },
      },
      {
        handlerId: 'legendary.enamorus.thaw-rite',
        interactionIds: [
          'enamorus-rite-pour',
          'enamorus-rite-bloom',
          'enamorus-rite-hearth',
        ],
        heldFlags: ENAMORUS_RITE_HELD,
        resetFlags: [
          'legendary.enamorus.rite-pour-unheld',
          'legendary.enamorus.rite-bloom-unheld',
          'legendary.enamorus.rite-hearth-unheld',
        ],
        firstRuntime: {
          zoneId: 'hearthplain',
          subAreaId: 'old-barrow',
          anchorId: 'old-barrow-start',
          objectId: 'enamorus-rite-pour',
          beatId: 'thaw-rite',
          heldFlag: 'legendary.enamorus.rite-pour-held',
        },
      },
    ],
    handlerDecls: [
      {
        id: 'legendary.enamorus.three-thaws',
        effectKinds: ['choose'],
        flags: [
          'legendary.enamorus.thaw-water-held',
          'legendary.enamorus.thaw-water-unheld',
          'legendary.enamorus.thaw-wind-held',
          'legendary.enamorus.thaw-wind-unheld',
          'legendary.enamorus.thaw-bloom-held',
          'legendary.enamorus.thaw-bloom-unheld',
        ],
      },
      {
        id: 'legendary.enamorus.fourth-offering',
        effectKinds: ['choose'],
        flags: [
          'legendary.enamorus.offering-water-held',
          'legendary.enamorus.offering-water-unheld',
          'legendary.enamorus.offering-wind-held',
          'legendary.enamorus.offering-wind-unheld',
          'legendary.enamorus.offering-bloom-held',
          'legendary.enamorus.offering-bloom-unheld',
        ],
      },
      {
        id: 'legendary.enamorus.thaw-rite',
        effectKinds: ['choose'],
        flags: [
          'legendary.enamorus.rite-pour-held',
          'legendary.enamorus.rite-pour-unheld',
          'legendary.enamorus.rite-bloom-held',
          'legendary.enamorus.rite-bloom-unheld',
          'legendary.enamorus.rite-hearth-held',
          'legendary.enamorus.rite-hearth-unheld',
        ],
      },
      {
        id: 'legendary.enamorus.reveal-glass',
        effectKinds: ['grantItem'],
        flags: [],
      },
    ],
    trialObjects: [
      {
        mapId: 'old-barrow',
        objectIds: [
          'enamorus-almanac',
          'enamorus-spring-niche',
          'enamorus-spring-marks',
          'enamorus-offering-water',
          'enamorus-offering-wind',
          'enamorus-offering-bloom',
          'enamorus-rite-pour',
          'enamorus-rite-bloom',
          'enamorus-rite-hearth',
        ],
      },
      { mapId: 'drowned-bell', objectIds: ['enamorus-thaw-water'] },
      { mapId: 'hot-springs-town', objectIds: ['enamorus-thaw-wind'] },
      { mapId: 'hollowheart', objectIds: ['enamorus-thaw-bloom'] },
    ],
    entranceApproach: { tileX: 39, tileY: 28, direction: 'down' },
    fieldEntranceId: 'old-barrow-spring-court-entrance',
    fieldReturnAnchor: 'old-barrow-spring-court-exit',
    revealGlass: true,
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

interface InteractionRecord {
  readonly id: string;
  readonly target:
    | { readonly kind: 'npc'; readonly castId: string }
    | { readonly kind: 'object'; readonly objectId: string; readonly site: unknown }
    | { readonly kind: 'site'; readonly site: unknown };
  readonly event: 'interact' | 'enter';
  readonly condition?: unknown;
  readonly scriptId?: string;
  readonly handlerId?: string;
  readonly effects?: readonly Record<string, unknown>[];
}

function readInteraction(interactionId: string): InteractionRecord {
  return JSON.parse(
    readFileSync(
      path.join(repoRoot, 'content/quests/interactions', `${interactionId}.json`),
      'utf8',
    ),
  );
}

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
  const base = speciesSlot(fixture, species.speciesId, 'unacquired');
  return replaceSaveBody(base, {
    flags: [...new Set([...base.flags, ...flags])],
    quests: { [species.questId]: { status: 'active', beatId } },
  });
}

function trialResult(
  handlerId: string,
  ownerQuestId: string,
  flags: readonly string[],
  interactionId: string,
) {
  const snapshot = replaceSaveBody(fixture, {
    flags: [...new Set([...fixture.flags, ...flags])],
  });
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

function bagQuantity(snapshot: SaveSnapshot, itemId: string): number {
  return snapshot.bag.items
    .filter((stack) => stack.itemId === itemId)
    .reduce((total, stack) => total + stack.quantity, 0);
}

/* ------------------------------------------------------------------ */
/* Authored content                                                   */
/* ------------------------------------------------------------------ */

describe('Gen VIII-C authored quest records', () => {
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
      if (species.revealGlass) {
        expect(quest.handlerId).toBe('legendary.enamorus.reveal-glass');
      } else {
        expect(quest.handlerId).toBeUndefined();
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
      for (const beat of quest.beats) {
        for (const objective of beat.objectives) {
          for (const leaf of JSON.stringify(objective.doneWhen).matchAll(
            /"uniqueSlot":\{"speciesId":"([a-z-]+)"/g,
          )) {
            expect(leaf[1]).toBe(species.speciesId);
          }
        }
      }
    });

    it(`${species.speciesId} keeps both leads independently discoverable from their sources`, () => {
      const quest = questsById.get(species.questId)!;
      const leads = quest.leads as readonly {
        readonly id: string;
        readonly kind: string;
        readonly source: { readonly interactionId: string };
      }[];
      const byKind = new Map(leads.map((lead) => [lead.kind, lead]));
      expect(byKind.get('social')!.source.interactionId).toBe(
        species.socialLeadInteractionId,
      );
      expect(byKind.get('environmental')!.source.interactionId).toBe(
        species.environmentalLeadInteractionId,
      );
      expect(byKind.get('social')!.source.interactionId).not.toBe(
        byKind.get('environmental')!.source.interactionId,
      );
      for (const lead of leads) {
        const interaction = readInteraction(lead.source.interactionId);
        expect(interaction.effects).toEqual(
          expect.arrayContaining([{ discoverQuest: species.questId }]),
        );
      }
    });

    it(`${species.speciesId} declares every condition flag and writes no grouped flag with setFlag`, () => {
      const quest = questsById.get(species.questId)!;
      const flagsRead = new Set<string>();
      for (const lead of quest.leads) {
        for (const match of JSON.stringify(lead.condition ?? {}).matchAll(
          /"flag":"([^"]+)"/g,
        )) {
          flagsRead.add(match[1]!);
        }
      }
      for (const beat of quest.beats) {
        for (const objective of beat.objectives) {
          for (const match of JSON.stringify(objective.doneWhen).matchAll(
            /"flag":"([^"]+)"/g,
          )) {
            flagsRead.add(match[1]!);
          }
          for (const match of JSON.stringify(objective.doneWhen).matchAll(
            /"flags":\[([^\]]+)\]/g,
          )) {
            for (const flag of match[1]!.matchAll(/"([^"]+)"/g)) {
              flagsRead.add(flag[1]!);
            }
          }
          for (const flag of objective.progress?.flags ?? []) {
            flagsRead.add(flag);
          }
        }
      }
      for (const flagId of flagsRead) {
        expect(flagById.get(flagId), `undeclared read flag ${flagId}`).toBeDefined();
      }
      for (const flagId of species.leadWorldFlags) {
        expect(flagById.get(flagId)).toMatchObject({
          owner: 'world',
          initial: false,
        });
      }
      expect(flagById.get(species.openFlag)).toMatchObject({
        owner: species.questId,
        initial: false,
      });
      expect(flagById.get(species.worldChangeFlag)).toMatchObject({
        owner: species.questId,
        initial: false,
      });
      for (const beat of quest.beats) {
        for (const effect of beat.effects ?? []) {
          if ('setFlag' in effect) {
            expect(
              flagById.get(effect.setFlag)?.group,
              `setFlag on grouped flag ${effect.setFlag}`,
            ).toBeUndefined();
          }
        }
      }
    });
  }

  it('uses two role-labelled one-off ambient speakers for the night-watch and harvest-keeper', async () => {
    for (const [castId, interactionId] of [
      ['frostveil-night-watch', 'frostveil-night-watch-talk'],
      ['spireward-harvest-keeper', 'spireward-harvest-keeper-talk'],
    ] as const) {
      const interaction = readInteraction(interactionId);
      expect(interaction.target).toEqual({ kind: 'npc', castId });
      expect(interaction.scriptId).toBe(`${interactionId}-script`);
      const script = JSON.parse(
        readFileSync(
          path.join(repoRoot, 'content/quests/dialogue', `${interactionId}-script.json`),
          'utf8',
        ),
      );
      expect(script.variants.at(-1)?.condition).toBeUndefined();
      expect(
        script.variants.some(
          (variant: { id?: string }) => variant.id === 'world',
        ),
      ).toBe(true);
    }
  });
});

/* ------------------------------------------------------------------ */
/* Handlers                                                           */
/* ------------------------------------------------------------------ */

describe('Gen VIII-C trial handlers', () => {
  for (const species of SPECIES) {
    it(`${species.speciesId} declares, implements, and scopes its content handlers`, () => {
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

    for (const ordered of species.ordered) {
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

    it(`${species.speciesId} rejects a handler invocation from another quest scope`, () => {
      const ordered = species.ordered[0]!;
      expect(
        trialResult(
          ordered.handlerId,
          'side.orchard-second-harvest',
          [],
          ordered.interactionIds[0]!,
        ),
      ).toMatchObject({ ok: false, reason: 'scope-mismatch' });
    });
  }

  it('records both Calyrex steed-tellings without ordering them', () => {
    expect(
      trialResult(
        'legendary.calyrex.steed-tellings',
        'legendary.calyrex',
        [],
        'calyrex-relief-winter',
      ),
    ).toMatchObject({
      ok: true,
      effects: [{ setFlag: 'legendary.calyrex.winter-telling-read' }],
    });
    expect(
      trialResult(
        'legendary.calyrex.steed-tellings',
        'legendary.calyrex',
        [],
        'calyrex-relief-night',
      ),
    ).toMatchObject({
      ok: true,
      effects: [{ setFlag: 'legendary.calyrex.night-telling-read' }],
    });
    expect(
      trialResult(
        'legendary.calyrex.steed-tellings',
        'legendary.calyrex',
        [],
        'some-other-object',
      ),
    ).toMatchObject({ ok: true, effects: [] });
  });

  it('declares and implements the Enamorus Reveal Glass capture handler', () => {
    expect(
      PRODUCTION_QUEST_HANDLER_REGISTRY.find(
        (candidate) => candidate.id === 'legendary.enamorus.reveal-glass',
      ),
    ).toMatchObject({
      scope: 'legendary.enamorus',
      milestone: 'M3',
      allowedFlagWrites: [],
      allowedEffectKinds: ['grantItem'],
    });
    expect(
      typeof PRODUCTION_QUEST_HANDLER_IMPLEMENTATIONS[
        'legendary.enamorus.reveal-glass'
      ],
    ).toBe('function');
  });

  it('grants the shared Reveal Glass only while the bag has none', () => {
    const empty = trialResult(
      'legendary.enamorus.reveal-glass',
      'legendary.enamorus',
      [],
      'enamorus-capture',
    );
    expect(empty).toMatchObject({
      ok: true,
      effects: [{ grantItem: { itemId: 'reveal-glass', quantity: 1 } }],
    });
    const owned = replaceSaveBody(fixture, {
      bag: {
        items: [...fixture.bag.items, { itemId: 'reveal-glass', quantity: 1 }],
        keyItems: fixture.bag.keyItems,
        tms: fixture.bag.tms,
      },
    });
    const inherited = runQuestHandler(
      {
        handlerId: 'legendary.enamorus.reveal-glass',
        ownerQuestId: 'legendary.enamorus',
        snapshot: owned,
        facts: conditionFactsFromSave(owned),
      },
      PRODUCTION_QUEST_HANDLER_IMPLEMENTATIONS,
      PRODUCTION_QUEST_HANDLER_REGISTRY,
    );
    expect(inherited).toMatchObject({ ok: true, effects: [] });
  });

  it('rejects the Reveal Glass handler for another scope and without an implementation', () => {
    expect(
      trialResult(
        'legendary.enamorus.reveal-glass',
        'legendary.tornadus',
        [],
        'enamorus-capture',
      ),
    ).toMatchObject({ ok: false, reason: 'scope-mismatch' });
    const snapshot = replaceSaveBody(fixture, {});
    expect(
      runQuestHandler(
        {
          handlerId: 'legendary.enamorus.reveal-glass',
          ownerQuestId: 'legendary.enamorus',
          snapshot,
          facts: conditionFactsFromSave(snapshot),
        },
        {},
        PRODUCTION_QUEST_HANDLER_REGISTRY,
      ),
    ).toMatchObject({ ok: false, reason: 'handler-unimplemented' });
  });
});

describe('Gen VIII-C beat progression', () => {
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

describe('Gen VIII-C confrontation rooms and lair wiring', () => {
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
      expect(adjacentReachable(objectTileBounds(room, exit), reachable)).toBe(
        true,
      );

      for (const group of species.trialObjects) {
        const map = await world.loadMap(group.mapId);
        const start = map.spawns.find(
          (spawn) => spawn.role === 'player-start',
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
            adjacentReachable(objectTileBounds(map, object), fieldReachable),
            `${group.mapId}.${objectId} is not reachable from the map start`,
          ).toBe(true);
        }
      }
    });

    it(`${species.speciesId} shows the unique only at the confrontation stage with an unacquired slot`, async () => {
      const room = await world.loadMap(species.roomId);
      const base = speciesSlot(fixture, species.speciesId, 'unacquired');
      for (const beatId of species.beatIds.slice(0, -1)) {
        const snapshot = replaceSaveBody(base, {
          quests: {
            [species.questId]: { status: 'active', beatId },
          },
        });
        expect(
          resolveActiveUniqueSpawns({
            map: room,
            snapshot,
            catalog: quests,
            game,
          }),
          beatId,
        ).toEqual([]);
      }
      const confrontation = replaceSaveBody(base, {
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
  extraBagItems: readonly { readonly itemId: string; readonly quantity: number }[] =
    [],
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
        items: [
          { itemId: 'master-ball', quantity: 1 },
          ...extraBagItems.map((item) => ({ ...item })),
        ],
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

async function retreatUnique(controller: AppController): Promise<void> {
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
}

async function captureUnique(controller: AppController): Promise<void> {
  controller.dispatch({ type: 'battle.throwBall', ballId: 'master-ball' });
  await until(() => {
    const state = controller.store.getState();
    return state.battle?.finished === true && !state.busy;
  });
}

describe('Gen VIII-C runtime trials and capture', () => {
  for (const species of SPECIES) {
    for (const ordered of species.ordered) {
      it(`${species.speciesId} runs ${ordered.firstRuntime.objectId} through the production interaction and autosaves`, async () => {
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

      await captureUnique(controller);
      state = controller.store.getState();
      expect(state.battle?.state.outcome).toMatchObject({ kind: 'captured' });
      expect(audio.stingers).toContain('stinger:acquisition');
      expect(state.world?.spawns.uniqueSpawns ?? []).toEqual([]);
      expect(state.save?.quests[species.questId]).toEqual({
        status: 'complete',
        beatId: species.finalBeatId,
      });
      expect(state.save?.flags).toContain(species.worldChangeFlag);
      expect(bagQuantity(state.save!, 'master-ball')).toBe(0);
      expect(bagQuantity(state.save!, 'reveal-glass')).toBe(
        species.revealGlass ? 1 : 0,
      );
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
      expect(bagQuantity(stored!, 'reveal-glass')).toBe(
        species.revealGlass ? 1 : 0,
      );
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
      await retreatUnique(controller);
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
      expect(bagQuantity(state.save!, 'reveal-glass')).toBe(0);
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

  it('grants the shared Reveal Glass only on the first Enamorus capture and never on a failed attempt', async () => {
    const species = SPECIES.find((candidate) => candidate.speciesId === 'enamorus')!;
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
    const { controller, memory } = await openJourney(snapshot);
    await walkToUnique(controller);
    await retreatUnique(controller);
    let state = controller.store.getState();
    expect(bagQuantity(state.save!, 'reveal-glass')).toBe(0);
    expect(state.save?.quests[species.questId]).toEqual({
      status: 'active',
      beatId: species.finalBeatId,
    });

    controller.dispatch({ type: 'battle.end' });
    await until(() => controller.store.getState().battle === null);
    await walkToUnique(controller);
    await captureUnique(controller);
    state = controller.store.getState();
    expect(state.battle?.state.outcome).toMatchObject({ kind: 'captured' });
    expect(bagQuantity(state.save!, 'reveal-glass')).toBe(1);
    expect(state.save?.quests[species.questId]).toEqual({
      status: 'complete',
      beatId: species.finalBeatId,
    });
    const stored = memory.stored.get('slot-1')?.[0]?.snapshot;
    expect(bagQuantity(stored!, 'reveal-glass')).toBe(1);
    expect(
      stored?.uniqueSlots.find((slot) => slot.speciesId === species.speciesId)
        ?.state,
    ).toBe('acquired');
    expect(stored && validateSaveSnapshot(stored, content.facts)).toEqual([]);
    controller.dispose();
  });

  it('does not duplicate an inherited Reveal Glass when another Forces quest came first', async () => {
    const species = SPECIES.find((candidate) => candidate.speciesId === 'enamorus')!;
    const snapshot = boostedSave(
      species,
      species.finalBeatId,
      species.finalTrialFlags,
      {
        zoneId: species.zoneId,
        subAreaId: species.roomId,
        anchorId: `${species.roomPrefix}-entry`,
      },
      [{ itemId: 'reveal-glass', quantity: 1 }],
    );
    const { controller } = await openJourney(snapshot);
    await walkToUnique(controller);
    await captureUnique(controller);
    const state = controller.store.getState();
    expect(state.battle?.state.outcome).toMatchObject({ kind: 'captured' });
    expect(bagQuantity(state.save!, 'reveal-glass')).toBe(1);
    expect(state.save?.quests[species.questId]).toEqual({
      status: 'complete',
      beatId: species.finalBeatId,
    });
    controller.dispose();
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

describe('Gen VIII-C validator mutations', () => {
  it('emits QST-UNIQUE when Glastrier drops acquireUnique', () => {
    const contentDir = copyProductionContent();
    editJson(questPath(contentDir, 'legendary.glastrier'), (value) => {
      value.beats[4].effects = value.beats[4].effects.filter(
        (effect: any) => effect.acquireUnique === undefined,
      );
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-UNIQUE',
      'quests/legendary.glastrier.json.beats[4].effects',
    );
  });

  it('emits QST-UNIQUE when Calyrex drifts from the Crown Shrine level band', () => {
    const contentDir = copyProductionContent();
    editJson(questPath(contentDir, 'legendary.calyrex'), (value) => {
      value.uniqueEncounter.level = 49;
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-UNIQUE',
      'quests/legendary.calyrex.json.uniqueEncounter.level',
    );
  });

  it('emits QST-LEAD when Enamorus loses its environmental lead source', () => {
    const contentDir = copyProductionContent();
    editJson(interactionPath(contentDir, 'enamorus-almanac'), (value) => {
      value.effects = value.effects.filter(
        (effect: any) => effect.discoverQuest === undefined,
      );
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-LEAD',
      'quests/legendary.enamorus.json.leads[1].source',
    );
  });

  it('emits QST-HANDLER for an unregistered Glastrier trial handler', () => {
    const contentDir = copyProductionContent();
    editJson(
      interactionPath(contentDir, 'glastrier-frost-gate-first'),
      (value) => {
        value.handlerId = 'legendary.glastrier.unknown';
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-HANDLER',
      'interactions/glastrier-frost-gate-first.json.handlerId',
    );
  });

  it('emits QST-HANDLER for an unregistered Enamorus quest-level Reveal Glass handler', () => {
    const contentDir = copyProductionContent();
    editJson(questPath(contentDir, 'legendary.enamorus'), (value) => {
      value.handlerId = 'legendary.enamorus.unknown';
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-HANDLER',
      'quests/legendary.enamorus.json.handlerId',
    );
  });

  it('emits QST-FLAG when the Spectrier night-bell handler stops producing its held flags', () => {
    const contentDir = copyProductionContent();
    for (const interactionId of [
      'spectrier-night-bell-first',
      'spectrier-night-bell-second',
      'spectrier-night-bell-third',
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

  it('emits QST-GATE when Calyrex progression reads a badge', () => {
    const contentDir = copyProductionContent();
    editJson(questPath(contentDir, 'legendary.calyrex'), (value) => {
      value.beats[0].objectives[0].doneWhen = {
        all: [
          { flag: 'world.calyrex.harvest-keeper-heard' },
          { badgeAtLeast: 1 },
        ],
      };
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-GATE',
      'quests/legendary.calyrex.json.beats[0].objectives[0].doneWhen.all[1].badgeAtLeast',
    );
  });

  it('emits QST-HANDLER when a handler declares a write outside its flag owner scope', () => {
    const contentDir = copyProductionContent();
    editJson(flagsPath(contentDir), (value) => {
      const flag = value.flags.find(
        (entry: any) => entry.id === 'legendary.glastrier.frost-gate-first-held',
      );
      flag.owner = 'world';
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-HANDLER',
      expect.stringContaining(
        'handlers.legendary.glastrier.frozen-lake.allowedFlagWrites',
      ),
    );
  });
});
