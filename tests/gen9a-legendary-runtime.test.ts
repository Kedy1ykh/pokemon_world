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
  loadGymCatalog,
  loadQuestCatalog,
  loadWorldCatalog,
  resolveActiveUniqueSpawns,
  selectJournalView,
  type AppController,
  type AudioService,
  type DialogueCatalog,
  type GymCatalog,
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

const WO_CHIEN = 'legendary.wo-chien';
const CHIEN_PAO = 'legendary.chien-pao';
const TING_LU = 'legendary.ting-lu';
const CHI_YU = 'legendary.chi-yu';
const FIXED_NOW = '2026-01-02T03:04:05.000Z';

interface MapScenario {
  readonly species: string;
  readonly questId: string;
  readonly lairMapId: string;
  readonly lairSubAreaId: string;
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
  readonly finalFlags: readonly string[];
  readonly seedFlags: readonly string[];
  readonly finalBeat: string;
  readonly beatIds: readonly string[];
  readonly level: number;
  readonly entranceApproach: {
    readonly tileX: number;
    readonly tileY: number;
    readonly facing: 'up' | 'down' | 'left' | 'right';
    readonly direction: 'up' | 'down' | 'left' | 'right';
  };
  readonly lairReachAnchor: string;
}

const MAP_SCENARIOS: readonly MapScenario[] = [
  {
    species: 'wo-chien',
    questId: WO_CHIEN,
    lairMapId: 'overgrown-temple',
    lairSubAreaId: 'overgrown-temple',
    zoneId: 'canopy',
    roomId: 'overgrown-temple-grasswither-shrine',
    roomName: 'The Grasswither Shrine',
    entranceId: 'overgrown-temple-grasswither-shrine-entrance',
    roomFlag: 'legendary.wo-chien.grasswither-shrine-open',
    entryAnchor: 'grasswither-shrine-entry',
    exitSpawnId: 'overgrown-temple-grasswither-shrine-exit',
    exitTransitionId: 'grasswither-shrine-exit',
    uniqueSpawnId: 'grasswither-shrine-wo-chien',
    quietPropId: 'grasswither-shrine-world-change',
    finalFlag: 'legendary.wo-chien.canopy-regrows',
    finalFlags: ['legendary.wo-chien.canopy-regrows'],
    seedFlags: [
      'legendary.wo-chien.outer-court-revealed',
      'legendary.wo-chien.outer-seal-open',
      'legendary.wo-chien.scribes-last-line',
      'legendary.wo-chien.grasswither-shrine-open',
    ],
    finalBeat: 'grasswither-shrine',
    beatIds: [
      'withering-rings',
      'scribes-deeds',
      'four-shrine-stakes',
      'scribes-last-line',
      'grasswither-shrine',
    ],
    level: 32,
    entranceApproach: {
      tileX: 15,
      tileY: 11,
      facing: 'up',
      direction: 'up',
    },
    lairReachAnchor: 'overgrown-temple-start',
  },
  {
    species: 'chien-pao',
    questId: CHIEN_PAO,
    lairMapId: 'ice-caves',
    lairSubAreaId: 'ice-caves',
    zoneId: 'frostveil',
    roomId: 'ice-caves-icerend-shrine',
    roomName: 'The Icerend Shrine',
    entranceId: 'ice-caves-icerend-shrine-entrance',
    roomFlag: 'legendary.chien-pao.icerend-shrine-open',
    entryAnchor: 'icerend-shrine-entry',
    exitSpawnId: 'ice-caves-icerend-shrine-exit',
    exitTransitionId: 'icerend-shrine-exit',
    uniqueSpawnId: 'icerend-shrine-chien-pao',
    quietPropId: 'icerend-shrine-world-change',
    finalFlag: 'legendary.chien-pao.slides-still',
    finalFlags: ['legendary.chien-pao.slides-still'],
    seedFlags: [
      'legendary.chien-pao.stake-sites-shown',
      'legendary.chien-pao.outer-seal-open',
      'legendary.chien-pao.hundred-ton-snow-play',
      'legendary.chien-pao.icerend-shrine-open',
    ],
    finalBeat: 'icerend-shrine',
    beatIds: [
      'playful-avalanche',
      'other-half',
      'four-shrine-stakes',
      'hundred-ton-snow-play',
      'icerend-shrine',
    ],
    level: 36,
    entranceApproach: {
      tileX: 33,
      tileY: 6,
      facing: 'right',
      direction: 'right',
    },
    lairReachAnchor: 'ice-caves-start',
  },
  {
    species: 'ting-lu',
    questId: TING_LU,
    lairMapId: 'spoil-mines',
    lairSubAreaId: 'spoil-mines',
    zoneId: 'cinderworks',
    roomId: 'spoil-mines-groundblight-shrine',
    roomName: 'The Groundblight Shrine',
    entranceId: 'spoil-mines-groundblight-shrine-entrance',
    roomFlag: 'legendary.ting-lu.groundblight-shrine-open',
    entryAnchor: 'groundblight-shrine-entry',
    exitSpawnId: 'spoil-mines-groundblight-shrine-exit',
    exitTransitionId: 'groundblight-shrine-exit',
    uniqueSpawnId: 'groundblight-shrine-ting-lu',
    quietPropId: 'groundblight-shrine-world-change',
    finalFlag: 'legendary.ting-lu.fault-knits',
    finalFlags: ['legendary.ting-lu.fault-knits'],
    seedFlags: [
      'legendary.ting-lu.stake-order-learned',
      'legendary.ting-lu.outer-seal-open',
      'legendary.ting-lu.fissure-walk',
      'legendary.ting-lu.groundblight-shrine-open',
    ],
    finalBeat: 'groundblight-shrine',
    beatIds: [
      'splitting-ground',
      'vessels-note',
      'four-shrine-stakes',
      'fissure-walk',
      'groundblight-shrine',
    ],
    level: 22,
    entranceApproach: {
      tileX: 10,
      tileY: 9,
      facing: 'up',
      direction: 'up',
    },
    lairReachAnchor: 'spoil-mines-start',
  },
  {
    species: 'chi-yu',
    questId: CHI_YU,
    lairMapId: 'lava-tubes',
    lairSubAreaId: 'lava-tubes',
    zoneId: 'cinder-caldera',
    roomId: 'lava-tubes-firescourge-shrine',
    roomName: 'The Firescourge Shrine',
    entranceId: 'lava-tubes-firescourge-shrine-entrance',
    roomFlag: 'legendary.chi-yu.firescourge-shrine-open',
    entryAnchor: 'firescourge-shrine-entry',
    exitSpawnId: 'lava-tubes-firescourge-shrine-exit',
    exitTransitionId: 'firescourge-shrine-exit',
    uniqueSpawnId: 'firescourge-shrine-chi-yu',
    quietPropId: 'firescourge-shrine-world-change',
    finalFlag: 'legendary.chi-yu.springs-return',
    finalFlags: ['legendary.chi-yu.springs-return'],
    seedFlags: [
      'legendary.chi-yu.beads-recovered',
      'legendary.chi-yu.outer-seal-open',
      'legendary.chi-yu.jade-swim',
      'legendary.chi-yu.firescourge-shrine-open',
    ],
    finalBeat: 'firescourge-shrine',
    beatIds: [
      'jade-bidding',
      'cooled-auction',
      'four-shrine-stakes',
      'jade-swim',
      'firescourge-shrine',
    ],
    level: 28,
    entranceApproach: {
      tileX: 32,
      tileY: 20,
      facing: 'down',
      direction: 'down',
    },
    lairReachAnchor: 'lava-tubes-start',
  },
];

interface PropCheck {
  readonly mapId: string;
  readonly anchorId: string;
  readonly propIds: readonly string[];
}

const WO_CHIEN_PROPS = [
  'wo-chien-dead-leaf-rings',
  'wo-chien-wither-tablet',
  'wo-chien-deed-greed',
  'wo-chien-deed-warning',
  'wo-chien-deed-fall',
  'wo-chien-stake-one',
  'wo-chien-stake-two',
  'wo-chien-stake-three',
  'wo-chien-stake-four',
  'wo-chien-pen-greed',
  'wo-chien-pen-warning',
  'wo-chien-pen-fall',
];
const CHIEN_PAO_PROPS = [
  'chien-pao-seal-stone',
  'chien-pao-slide-scars',
  'chien-pao-second-half',
  'chien-pao-blade-memory',
  'chien-pao-stake-one',
  'chien-pao-stake-two',
  'chien-pao-stake-three',
  'chien-pao-stake-four',
  'chien-pao-slide-path-one',
  'chien-pao-slide-path-two',
  'chien-pao-slide-path-three',
];
const TING_LU_PROPS = [
  'ting-lu-fresh-fissure',
  'ting-lu-fissure-vessel',
  'ting-lu-vessel-hunger',
  'ting-lu-vessel-darkness',
  'ting-lu-vessel-greed',
  'ting-lu-stake-one',
  'ting-lu-stake-two',
  'ting-lu-stake-three',
  'ting-lu-stake-four',
  'ting-lu-fissure-bend-one',
  'ting-lu-fissure-bend-two',
  'ting-lu-fissure-bend-three',
];
const CHI_YU_PROPS = [
  'chi-yu-lava-lake',
  'chi-yu-jade-glint',
  'chi-yu-stake-one',
  'chi-yu-stake-two',
  'chi-yu-stake-three',
  'chi-yu-stake-four',
  'chi-yu-bridge-mark-one',
  'chi-yu-bridge-mark-two',
  'chi-yu-bridge-mark-three',
];
const BIDDING_PROPS = [
  'chi-yu-bidding-post-one',
  'chi-yu-bidding-post-two',
  'chi-yu-bidding-post-three',
];

const PROP_CHECKS: readonly PropCheck[] = [
  {
    mapId: 'overgrown-temple',
    anchorId: 'overgrown-temple-start',
    propIds: WO_CHIEN_PROPS,
  },
  {
    mapId: 'ice-caves',
    anchorId: 'ice-caves-start',
    propIds: CHIEN_PAO_PROPS,
  },
  {
    mapId: 'spoil-mines',
    anchorId: 'spoil-mines-start',
    propIds: TING_LU_PROPS,
  },
  {
    mapId: 'lava-tubes',
    anchorId: 'lava-tubes-start',
    propIds: CHI_YU_PROPS,
  },
  {
    mapId: 'hot-springs-town',
    anchorId: 'hot-springs-town-start',
    propIds: BIDDING_PROPS,
  },
  {
    mapId: 'overgrown-temple-grasswither-shrine',
    anchorId: 'grasswither-shrine-entry',
    propIds: [
      'grasswither-shrine-west',
      'grasswither-shrine-east',
      'grasswither-shrine-north',
      'grasswither-shrine-world-change',
      'grasswither-shrine-world-change-mark',
    ],
  },
  {
    mapId: 'ice-caves-icerend-shrine',
    anchorId: 'icerend-shrine-entry',
    propIds: [
      'icerend-shrine-west',
      'icerend-shrine-east',
      'icerend-shrine-north',
      'icerend-shrine-world-change',
      'icerend-shrine-world-change-mark',
    ],
  },
  {
    mapId: 'spoil-mines-groundblight-shrine',
    anchorId: 'groundblight-shrine-entry',
    propIds: [
      'groundblight-shrine-west',
      'groundblight-shrine-east',
      'groundblight-shrine-north',
      'groundblight-shrine-world-change',
      'groundblight-shrine-world-change-mark',
    ],
  },
  {
    mapId: 'lava-tubes-firescourge-shrine',
    anchorId: 'firescourge-shrine-entry',
    propIds: [
      'firescourge-shrine-west',
      'firescourge-shrine-east',
      'firescourge-shrine-north',
      'firescourge-shrine-world-change',
      'firescourge-shrine-world-change-mark',
    ],
  },
];

interface SocialLead {
  readonly questId: string;
  readonly leadBeat: string;
  readonly location: LocationState;
  readonly objectId: string;
  readonly scriptId: string;
  readonly worldFlag: string;
}

const SOCIAL_LEADS: readonly SocialLead[] = [
  {
    questId: WO_CHIEN,
    leadBeat: 'withering-rings',
    location: {
      zoneId: 'canopy',
      subAreaId: 'terraced-camp',
      anchorId: 'at-29-23',
    },
    objectId: 'merrin',
    scriptId: 'merrin-talk-script',
    worldFlag: 'world.wo-chien.orchard-keeper-heard',
  },
  {
    questId: WO_CHIEN,
    leadBeat: 'withering-rings',
    location: {
      zoneId: 'wayfarer',
      subAreaId: 'dig-camp',
      anchorId: 'dig-camp-entry',
    },
    objectId: 'quill',
    scriptId: 'quill-talk-script',
    worldFlag: 'world.wo-chien.deeds-read',
  },
  {
    questId: CHIEN_PAO,
    leadBeat: 'playful-avalanche',
    location: {
      zoneId: 'frostveil',
      subAreaId: 'ice-fishing-town',
      anchorId: 'ice-fishing-town-entry',
    },
    objectId: 'pell',
    scriptId: 'pell-talk-script',
    worldFlag: 'world.chien-pao.avalanche-watch-heard',
  },
  {
    questId: TING_LU,
    leadBeat: 'splitting-ground',
    location: {
      zoneId: 'cinderworks',
      subAreaId: 'industrial-town',
      anchorId: 'at-17-20',
    },
    objectId: 'hollis',
    scriptId: 'hollis-talk-script',
    worldFlag: 'world.ting-lu.works-engineer-heard',
  },
  {
    questId: CHI_YU,
    leadBeat: 'jade-bidding',
    location: {
      zoneId: 'cinder-caldera',
      subAreaId: 'rhea-gym',
      anchorId: 'at-7-5',
    },
    objectId: 'rhea',
    scriptId: 'rhea-talk-script',
    worldFlag: 'world.chi-yu.spring-keeper-heard',
  },
  {
    questId: CHI_YU,
    leadBeat: 'jade-bidding',
    location: {
      zoneId: 'cinder-caldera',
      subAreaId: 'hot-springs-town',
      anchorId: 'at-25-10',
    },
    objectId: 'nell',
    scriptId: 'nell-talk-script',
    worldFlag: 'world.chi-yu.collector-heard',
  },
];

interface LeadProp {
  readonly interactionId: string;
  readonly flag: string;
}

interface EnvironmentalLead {
  readonly questId: string;
  readonly leadBeat: string;
  readonly secondBeat: string;
  readonly location: LocationState;
  readonly sourceInteractionId: string;
  readonly sourceObjectId: string;
  readonly sourceFlags: readonly string[];
  readonly otherProps: readonly LeadProp[];
  readonly socialFlags: readonly string[];
}

const ENVIRONMENTAL_LEADS: readonly EnvironmentalLead[] = [
  {
    questId: WO_CHIEN,
    leadBeat: 'withering-rings',
    secondBeat: 'scribes-deeds',
    location: {
      zoneId: 'canopy',
      subAreaId: 'overgrown-temple',
      anchorId: 'overgrown-temple-start',
    },
    sourceInteractionId: 'wo-chien-dead-leaf-rings',
    sourceObjectId: 'wo-chien-dead-leaf-rings',
    sourceFlags: ['world.wo-chien.dead-leaf-rings-read'],
    otherProps: [
      {
        interactionId: 'wo-chien-wither-tablet',
        flag: 'world.wo-chien.wither-tablet-recovered',
      },
    ],
    socialFlags: [
      'world.wo-chien.orchard-keeper-heard',
      'world.wo-chien.deeds-read',
    ],
  },
  {
    questId: CHIEN_PAO,
    leadBeat: 'playful-avalanche',
    secondBeat: 'other-half',
    location: {
      zoneId: 'frostveil',
      subAreaId: 'ice-caves',
      anchorId: 'ice-caves-start',
    },
    sourceInteractionId: 'chien-pao-seal-stone',
    sourceObjectId: 'chien-pao-seal-stone',
    sourceFlags: [
      'world.chien-pao.cracked-seal-seen',
      'world.chien-pao.first-sword-half',
    ],
    otherProps: [
      {
        interactionId: 'chien-pao-slide-scars',
        flag: 'world.chien-pao.slide-scars-read',
      },
    ],
    socialFlags: ['world.chien-pao.avalanche-watch-heard'],
  },
  {
    questId: TING_LU,
    leadBeat: 'splitting-ground',
    secondBeat: 'vessels-note',
    location: {
      zoneId: 'cinderworks',
      subAreaId: 'spoil-mines',
      anchorId: 'spoil-mines-start',
    },
    sourceInteractionId: 'ting-lu-fresh-fissure',
    sourceObjectId: 'ting-lu-fresh-fissure',
    sourceFlags: ['world.ting-lu.fault-found'],
    otherProps: [
      {
        interactionId: 'ting-lu-fissure-vessel',
        flag: 'world.ting-lu.vessel-seen',
      },
    ],
    socialFlags: ['world.ting-lu.works-engineer-heard'],
  },
  {
    questId: CHI_YU,
    leadBeat: 'jade-bidding',
    secondBeat: 'cooled-auction',
    location: {
      zoneId: 'cinder-caldera',
      subAreaId: 'lava-tubes',
      anchorId: 'lava-tubes-start',
    },
    sourceInteractionId: 'chi-yu-lava-lake',
    sourceObjectId: 'chi-yu-lava-lake',
    sourceFlags: ['world.chi-yu.lava-lake-seen'],
    otherProps: [
      {
        interactionId: 'chi-yu-jade-glint',
        flag: 'world.chi-yu.jade-glint-seen',
      },
    ],
    socialFlags: [
      'world.chi-yu.spring-keeper-heard',
      'world.chi-yu.collector-heard',
    ],
  },
];

interface RuntimeStep {
  readonly interactionId: string;
  readonly heldFlag: string;
  readonly resetFlag: string;
}

interface TrialRuntime {
  readonly label: string;
  readonly questId: string;
  readonly beatId: string;
  readonly nextBeat: string;
  readonly location: LocationState;
  readonly steps: readonly RuntimeStep[];
  readonly expectedFlags: readonly string[];
}

const WO_CHIEN_TEMPLE: LocationState = {
  zoneId: 'canopy',
  subAreaId: 'overgrown-temple',
  anchorId: 'overgrown-temple-start',
};
const ICE_CAVES: LocationState = {
  zoneId: 'frostveil',
  subAreaId: 'ice-caves',
  anchorId: 'ice-caves-start',
};
const SPOIL_MINES: LocationState = {
  zoneId: 'cinderworks',
  subAreaId: 'spoil-mines',
  anchorId: 'spoil-mines-start',
};
const HOT_SPRINGS_TOWN: LocationState = {
  zoneId: 'cinder-caldera',
  subAreaId: 'hot-springs-town',
  anchorId: 'hot-springs-town-start',
};
const LAVA_TUBES: LocationState = {
  zoneId: 'cinder-caldera',
  subAreaId: 'lava-tubes',
  anchorId: 'lava-tubes-start',
};

function trialStep(interactionId: string, prefix: string): RuntimeStep {
  return {
    interactionId,
    heldFlag: `${prefix}-held`,
    resetFlag: `${prefix}-unheld`,
  };
}

const TRIAL_RUNTIME: readonly TrialRuntime[] = [
  {
    label: 'wo-chien deeds',
    questId: WO_CHIEN,
    beatId: 'scribes-deeds',
    nextBeat: 'four-shrine-stakes',
    location: WO_CHIEN_TEMPLE,
    steps: [
      trialStep('wo-chien-deed-greed', 'legendary.wo-chien.deed-greed'),
      trialStep('wo-chien-deed-warning', 'legendary.wo-chien.deed-warning'),
      trialStep('wo-chien-deed-fall', 'legendary.wo-chien.deed-fall'),
    ],
    expectedFlags: ['legendary.wo-chien.outer-court-revealed'],
  },
  {
    label: 'wo-chien shrine-stakes',
    questId: WO_CHIEN,
    beatId: 'four-shrine-stakes',
    nextBeat: 'scribes-last-line',
    location: WO_CHIEN_TEMPLE,
    steps: [
      trialStep('wo-chien-stake-one', 'legendary.wo-chien.stake-one'),
      trialStep('wo-chien-stake-two', 'legendary.wo-chien.stake-two'),
      trialStep('wo-chien-stake-three', 'legendary.wo-chien.stake-three'),
      trialStep('wo-chien-stake-four', 'legendary.wo-chien.stake-four'),
    ],
    expectedFlags: ['legendary.wo-chien.outer-seal-open'],
  },
  {
    label: 'wo-chien last line',
    questId: WO_CHIEN,
    beatId: 'scribes-last-line',
    nextBeat: 'grasswither-shrine',
    location: WO_CHIEN_TEMPLE,
    steps: [
      trialStep('wo-chien-pen-greed', 'legendary.wo-chien.pen-greed'),
      trialStep('wo-chien-pen-warning', 'legendary.wo-chien.pen-warning'),
      trialStep('wo-chien-pen-fall', 'legendary.wo-chien.pen-fall'),
    ],
    expectedFlags: [
      'legendary.wo-chien.scribes-last-line',
      'legendary.wo-chien.grasswither-shrine-open',
    ],
  },
  {
    label: 'chien-pao other half',
    questId: CHIEN_PAO,
    beatId: 'other-half',
    nextBeat: 'four-shrine-stakes',
    location: ICE_CAVES,
    steps: [
      trialStep('chien-pao-second-half', 'legendary.chien-pao.second-half'),
      trialStep('chien-pao-blade-memory', 'legendary.chien-pao.blade-memory'),
    ],
    expectedFlags: ['legendary.chien-pao.stake-sites-shown'],
  },
  {
    label: 'chien-pao shrine-stakes',
    questId: CHIEN_PAO,
    beatId: 'four-shrine-stakes',
    nextBeat: 'hundred-ton-snow-play',
    location: ICE_CAVES,
    steps: [
      trialStep('chien-pao-stake-one', 'legendary.chien-pao.stake-one'),
      trialStep('chien-pao-stake-two', 'legendary.chien-pao.stake-two'),
      trialStep('chien-pao-stake-three', 'legendary.chien-pao.stake-three'),
      trialStep('chien-pao-stake-four', 'legendary.chien-pao.stake-four'),
    ],
    expectedFlags: ['legendary.chien-pao.outer-seal-open'],
  },
  {
    label: 'chien-pao snow play',
    questId: CHIEN_PAO,
    beatId: 'hundred-ton-snow-play',
    nextBeat: 'icerend-shrine',
    location: ICE_CAVES,
    steps: [
      trialStep('chien-pao-slide-path-one', 'legendary.chien-pao.slide-path-one'),
      trialStep('chien-pao-slide-path-two', 'legendary.chien-pao.slide-path-two'),
      trialStep(
        'chien-pao-slide-path-three',
        'legendary.chien-pao.slide-path-three',
      ),
    ],
    expectedFlags: [
      'legendary.chien-pao.hundred-ton-snow-play',
      'legendary.chien-pao.icerend-shrine-open',
    ],
  },
  {
    label: 'ting-lu shrine-stakes',
    questId: TING_LU,
    beatId: 'four-shrine-stakes',
    nextBeat: 'fissure-walk',
    location: SPOIL_MINES,
    steps: [
      trialStep('ting-lu-stake-one', 'legendary.ting-lu.stake-one'),
      trialStep('ting-lu-stake-two', 'legendary.ting-lu.stake-two'),
      trialStep('ting-lu-stake-three', 'legendary.ting-lu.stake-three'),
      trialStep('ting-lu-stake-four', 'legendary.ting-lu.stake-four'),
    ],
    expectedFlags: ['legendary.ting-lu.outer-seal-open'],
  },
  {
    label: 'ting-lu fissure walk',
    questId: TING_LU,
    beatId: 'fissure-walk',
    nextBeat: 'groundblight-shrine',
    location: SPOIL_MINES,
    steps: [
      trialStep(
        'ting-lu-fissure-bend-one',
        'legendary.ting-lu.fissure-bend-one',
      ),
      trialStep(
        'ting-lu-fissure-bend-two',
        'legendary.ting-lu.fissure-bend-two',
      ),
      trialStep(
        'ting-lu-fissure-bend-three',
        'legendary.ting-lu.fissure-bend-three',
      ),
    ],
    expectedFlags: [
      'legendary.ting-lu.fissure-walk',
      'legendary.ting-lu.groundblight-shrine-open',
    ],
  },
  {
    label: 'chi-yu cooled auction',
    questId: CHI_YU,
    beatId: 'cooled-auction',
    nextBeat: 'four-shrine-stakes',
    location: HOT_SPRINGS_TOWN,
    steps: [
      trialStep('chi-yu-bidding-post-one', 'legendary.chi-yu.bidding-post-one'),
      trialStep('chi-yu-bidding-post-two', 'legendary.chi-yu.bidding-post-two'),
      trialStep(
        'chi-yu-bidding-post-three',
        'legendary.chi-yu.bidding-post-three',
      ),
    ],
    expectedFlags: ['legendary.chi-yu.beads-recovered'],
  },
  {
    label: 'chi-yu shrine-stakes',
    questId: CHI_YU,
    beatId: 'four-shrine-stakes',
    nextBeat: 'jade-swim',
    location: LAVA_TUBES,
    steps: [
      trialStep('chi-yu-stake-one', 'legendary.chi-yu.stake-one'),
      trialStep('chi-yu-stake-two', 'legendary.chi-yu.stake-two'),
      trialStep('chi-yu-stake-three', 'legendary.chi-yu.stake-three'),
      trialStep('chi-yu-stake-four', 'legendary.chi-yu.stake-four'),
    ],
    expectedFlags: ['legendary.chi-yu.outer-seal-open'],
  },
  {
    label: 'chi-yu jade swim',
    questId: CHI_YU,
    beatId: 'jade-swim',
    nextBeat: 'firescourge-shrine',
    location: LAVA_TUBES,
    steps: [
      trialStep('chi-yu-bridge-mark-one', 'legendary.chi-yu.bridge-mark-one'),
      trialStep('chi-yu-bridge-mark-two', 'legendary.chi-yu.bridge-mark-two'),
      trialStep(
        'chi-yu-bridge-mark-three',
        'legendary.chi-yu.bridge-mark-three',
      ),
    ],
    expectedFlags: [
      'legendary.chi-yu.jade-swim',
      'legendary.chi-yu.firescourge-shrine-open',
    ],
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
let gyms: GymCatalog;

beforeAll(async () => {
  content = await loadProductionSaveContent();
  [game, world, quests, dialogue, battleContent, gyms] = await Promise.all([
    loadGameplayContent(content.session),
    loadWorldCatalog(content.session),
    loadQuestCatalog(content.session),
    loadDialogueCatalog(content.session),
    loadBattleContent(content.session),
    loadGymCatalog(content.session),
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

function boostedParty(snapshot: SaveSnapshot): SaveSnapshot['party']['instances'] {
  return snapshot.party.instances.map((instance) => {
    const species = game.progression.species[instance.speciesId];
    if (species === undefined) throw new Error('Missing party species facts.');
    const leveled = {
      ...instance,
      level: 50,
      experience: experienceForLevel(species.growthRate, 50),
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
  return replaceSaveBody(FIXTURE, {
    party: { instances: boostedParty(FIXTURE) },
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
    gyms,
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

function withUniqueSlot(
  snapshot: SaveSnapshot,
  speciesId: string,
  state: 'acquired' | 'unacquired',
): SaveSnapshot {
  const slots = snapshot.uniqueSlots.some(
    (slot) => slot.speciesId === speciesId,
  )
    ? snapshot.uniqueSlots
    : [...snapshot.uniqueSlots, { speciesId, state: 'unacquired' as const }];
  return replaceSaveBody(snapshot, {
    uniqueSlots: slots.map((slot) =>
      slot.speciesId === speciesId
        ? state === 'acquired'
          ? {
              speciesId,
              state: 'acquired' as const,
              ownerInstanceId: `${speciesId}-owner`,
            }
          : { speciesId, state: 'unacquired' as const }
        : slot,
    ),
  });
}

function instancesOf(snapshot: SaveSnapshot, speciesId: string) {
  return [
    ...snapshot.party.instances,
    ...snapshot.boxes.boxes.flatMap((box) => box.instances),
  ].filter((instance) => instance.speciesId === speciesId);
}

function slotFor(snapshot: SaveSnapshot, speciesId: string) {
  return snapshot.uniqueSlots.find((slot) => slot.speciesId === speciesId);
}

describe('Gen IX-A map wiring and reachability', () => {
  for (const scenario of MAP_SCENARIOS) {
    it(`gates ${scenario.roomName}, authors the confrontation room, and keeps the lair props reachable`, async () => {
      const lair = await world.loadMap(scenario.lairMapId);
      const entrance = lair.objects.find(
        (object) =>
          object.kind === 'transition' && object.id === scenario.entranceId,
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
      expect(
        stepPlayer(
          lair,
          {
            tileX: scenario.entranceApproach.tileX,
            tileY: scenario.entranceApproach.tileY,
            facing: scenario.entranceApproach.facing,
          },
          scenario.entranceApproach.direction,
          new Set(),
        ).transition,
      ).toBeNull();
      expect(
        stepPlayer(
          lair,
          {
            tileX: scenario.entranceApproach.tileX,
            tileY: scenario.entranceApproach.tileY,
            facing: scenario.entranceApproach.facing,
          },
          scenario.entranceApproach.direction,
          new Set([scenario.roomFlag]),
        ).transition?.id,
      ).toBe(scenario.entranceId);

      const lairAnchor = lair.spawns.find(
        (spawn) => spawn.anchorId === scenario.lairReachAnchor,
      );
      if (lairAnchor === undefined) {
        throw new Error(`Missing lair anchor ${scenario.lairReachAnchor}`);
      }
      const entranceTile = {
        tileX: Math.floor(entrance.x / 16),
        tileY: Math.floor(entrance.y / 16),
      };
      expect(
        pathToAdjacent(
          lair,
          {
            tileX: lairAnchor.tileX,
            tileY: lairAnchor.tileY,
            facing: 'down',
          },
          tileBounds(lair, {
            x: entranceTile.tileX * 16,
            y: entranceTile.tileY * 16,
            width: 16,
            height: 16,
          }),
          spawnTilesOf(lair),
        ).length,
      ).toBeGreaterThan(0);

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
          subAreaId: scenario.lairSubAreaId,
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
      expect(
        room.objects.filter((object) => object.kind === 'light').length,
      ).toBeLessThanOrEqual(10);
      expect(
        lair.objects.filter((object) => object.kind === 'light').length,
      ).toBeLessThanOrEqual(10);
    }, 180000);
  }

  it('keeps every authored lead, trial, and world-change prop reachable', async () => {
    const maps = new Map<string, RuntimeMapRecord>();
    for (const check of PROP_CHECKS) {
      let map = maps.get(check.mapId);
      if (map === undefined) {
        map = await world.loadMap(check.mapId);
        maps.set(check.mapId, map);
      }
      const anchor = map.spawns.find((spawn) => spawn.anchorId === check.anchorId);
      if (anchor === undefined) {
        throw new Error(`Missing anchor ${check.anchorId} on ${check.mapId}`);
      }
      for (const propId of check.propIds) {
        try {
          assertPropReachable(map, anchor, propId);
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          throw new Error(`${check.mapId}/${check.anchorId}/${propId}: ${message}`);
        }
      }
    }
  }, 180000);

  for (const scenario of MAP_SCENARIOS) {
    it(`shows the ${scenario.species} unique only at the confrontation stage with an unacquired slot`, async () => {
      const room = await world.loadMap(scenario.roomId);
      const base = withUniqueSlot(FIXTURE, scenario.species, 'unacquired');
      for (const beatId of scenario.beatIds.slice(0, -1)) {
        const snapshot = replaceSaveBody(base, {
          quests: {
            [scenario.questId]: { status: 'active', beatId },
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
          [scenario.questId]: {
            status: 'active',
            beatId: scenario.finalBeat,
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
          spawnId: scenario.uniqueSpawnId,
          speciesId: scenario.species,
          level: scenario.level,
        }),
      ]);
      const acquired = withUniqueSlot(confrontation, scenario.species, 'acquired');
      expect(
        resolveActiveUniqueSpawns({
          map: room,
          snapshot: acquired,
          catalog: quests,
          game,
        }),
      ).toEqual([]);
    }, 180000);
  }
});

describe('Gen IX-A leads through production interactions', () => {
  for (const lead of SOCIAL_LEADS) {
    it(`discovers ${lead.questId} from its existing cast talk interaction`, async () => {
      const { controller } = await openJourney(atLocation(lead.location));
      await faceAndInteract(controller, lead.objectId);
      let state = controller.store.getState();
      expect(state.error).toBeNull();
      expect(state.save?.quests[lead.questId]).toEqual({
        status: 'active',
        beatId: lead.leadBeat,
      });
      expect(state.save?.flags).toContain(lead.worldFlag);
      expect(state.dialogue?.scriptId).toBe(lead.scriptId);
      if (state.dialogue !== null) await closeDialogue(controller);
      controller.dispose();
    }, 180000);
  }

  for (const lead of ENVIRONMENTAL_LEADS) {
    it(`discovers ${lead.questId} from its environmental source and completes the lead beat`, async () => {
      const { controller } = await openJourney(
        replaceSaveBody(FIXTURE, {
          location: lead.location,
          quests: {},
          flags: [...lead.socialFlags],
        }),
      );
      await faceAndInteractDismissingTriggers(controller, lead.sourceObjectId);
      let state = controller.store.getState();
      expect(state.error).toBeNull();
      expect(state.save?.quests[lead.questId]).toEqual({
        status: 'active',
        beatId: lead.leadBeat,
      });
      for (const flag of lead.sourceFlags) {
        expect(state.save?.flags).toContain(flag);
      }
      await closeDialogue(controller);

      for (const prop of lead.otherProps) {
        await faceAndInteractDismissingTriggers(controller, prop.interactionId);
        state = controller.store.getState();
        expect(state.error).toBeNull();
        expect(state.save?.flags).toContain(prop.flag);
        await closeDialogue(controller);
      }
      state = controller.store.getState();
      expect(state.save?.quests[lead.questId]).toEqual({
        status: 'active',
        beatId: lead.secondBeat,
      });
      controller.dispose();
    }, 180000);
  }
});

describe('Gen IX-A ordered trials and signature beats through production interactions', () => {
  for (const trial of TRIAL_RUNTIME) {
    it(`runs ${trial.label} through the production interactions`, async () => {
      const { controller } = await openJourney(
        seededSave({
          questId: trial.questId,
          beatId: trial.beatId,
          flags: [],
          location: trial.location,
        }),
      );
      if (trial.steps.length > 1) {
        const second = trial.steps[1]!;
        await faceAndInteractDismissingTriggers(controller, second.interactionId);
        let state = controller.store.getState();
        expect(state.error).toBeNull();
        expect(state.save?.flags).toContain(second.resetFlag);
        expect(state.save?.flags).not.toContain(second.heldFlag);
        expect(state.save?.quests[trial.questId]).toEqual({
          status: 'active',
          beatId: trial.beatId,
        });
        expect(state.dialogue?.variantId).not.toBe('held');
        await closeDialogue(controller);
      }

      for (const step of trial.steps) {
        await faceAndInteractDismissingTriggers(controller, step.interactionId);
        const state = controller.store.getState();
        expect(state.error).toBeNull();
        expect(state.save?.flags).toContain(step.heldFlag);
        expect(state.dialogue?.variantId).toBe('held');
        await closeDialogue(controller);
      }
      const state = controller.store.getState();
      expect(state.save?.quests[trial.questId]).toEqual({
        status: 'active',
        beatId: trial.nextBeat,
      });
      for (const flag of trial.expectedFlags) {
        expect(state.save?.flags).toContain(flag);
      }
      controller.dispose();
    }, 180000);
  }

  it('sounds the Ting-Lu vessel notes: only the greed side holds and opens the stake order', async () => {
    const { controller } = await openJourney(
      seededSave({
        questId: TING_LU,
        beatId: 'vessels-note',
        flags: [],
        location: SPOIL_MINES,
      }),
    );
    for (const wrong of [
      'ting-lu-vessel-hunger',
      'ting-lu-vessel-darkness',
    ]) {
      await faceAndInteractDismissingTriggers(controller, wrong);
      let state = controller.store.getState();
      expect(state.error).toBeNull();
      expect(state.save?.flags).toContain(
        'legendary.ting-lu.vessel-note-unheld',
      );
      expect(state.save?.flags).not.toContain(
        'legendary.ting-lu.vessel-note-held',
      );
      expect(state.save?.quests[TING_LU]).toEqual({
        status: 'active',
        beatId: 'vessels-note',
      });
      expect(state.dialogue?.variantId).not.toBe('held');
      await closeDialogue(controller);
    }
    await faceAndInteractDismissingTriggers(controller, 'ting-lu-vessel-greed');
    const state = controller.store.getState();
    expect(state.error).toBeNull();
    expect(state.save?.flags).toContain('legendary.ting-lu.vessel-note-held');
    expect(state.dialogue?.variantId).toBe('held');
    expect(state.save?.quests[TING_LU]).toEqual({
      status: 'active',
      beatId: 'four-shrine-stakes',
    });
    expect(state.save?.flags).toContain('legendary.ting-lu.stake-order-learned');
    await closeDialogue(controller);
    controller.dispose();
  }, 180000);
});

describe('Gen IX-A capture and retry through production content', () => {
  for (const scenario of MAP_SCENARIOS) {
    it(`captures the level-${scenario.level} ${scenario.species} and commits slot, dex, quest, flags, and stinger`, async () => {
      const snapshot = seededSave({
        questId: scenario.questId,
        beatId: scenario.finalBeat,
        flags: [...scenario.seedFlags],
        location: {
          zoneId: scenario.zoneId,
          subAreaId: scenario.roomId,
          anchorId: scenario.entryAnchor,
        },
      });
      const { controller, memory, audio } = await openJourney(snapshot);
      let state = controller.store.getState();
      expect(state.world?.mapId).toBe(scenario.roomId);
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
      for (const flag of scenario.finalFlags) {
        expect(state.save?.flags).toContain(flag);
      }
      expect(
        state.save?.bag.items.some((stack) => stack.itemId === 'master-ball'),
      ).toBe(false);
      const caught = instancesOf(state.save!, scenario.species).find(
        (instance) => instance.level === scenario.level,
      );
      expect(caught).toBeDefined();
      expect(slotFor(state.save!, scenario.species)).toMatchObject({
        state: 'acquired',
        ownerInstanceId: caught?.id,
      });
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
      expect(slotFor(stored!, scenario.species)?.state).toBe('acquired');
      expect(stored && validateSaveSnapshot(stored, content.facts)).toEqual([]);
      expect(
        releaseInstance(stored!, caught!.id, content.facts),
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

    it(`retreats the level-${scenario.level} ${scenario.species} without acquiring and reloads before acquisition`, async () => {
      const snapshot = seededSave({
        questId: scenario.questId,
        beatId: scenario.finalBeat,
        flags: [...scenario.seedFlags],
        location: {
          zoneId: scenario.zoneId,
          subAreaId: scenario.roomId,
          anchorId: scenario.entryAnchor,
        },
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
      expect(slotFor(state.save!, scenario.species)?.state).toBe('unacquired');
      for (const flag of scenario.finalFlags) {
        expect(state.save?.flags ?? []).not.toContain(flag);
      }
      expect(
        state.world?.spawns.uniqueSpawns?.map((spawn) => spawn.spawnId),
      ).toContain(scenario.uniqueSpawnId);
      const failed = memory.stored.get('slot-1')?.[0]?.snapshot;
      expect(failed?.quests[scenario.questId]).toEqual({
        status: 'active',
        beatId: scenario.finalBeat,
      });
      expect(slotFor(failed!, scenario.species)?.state).toBe('unacquired');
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
      expect(reloadedState.world?.mapId).toBe(scenario.roomId);
      expect(reloadedState.save?.quests[scenario.questId]).toEqual({
        status: 'active',
        beatId: scenario.finalBeat,
      });
      expect(slotFor(reloadedState.save!, scenario.species)?.state).toBe(
        'unacquired',
      );
      expect(
        reloadedState.world?.spawns.uniqueSpawns?.map(
          (spawn) => spawn.spawnId,
        ),
      ).toContain(scenario.uniqueSpawnId);
      reloaded.controller.dispose();
    }, 180000);
  }
});
