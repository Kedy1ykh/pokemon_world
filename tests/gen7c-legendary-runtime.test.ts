import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  acquire,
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
  type NewPokemonInstance,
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

const SOLGALEO = 'legendary.solgaleo';
const LUNALA = 'legendary.lunala';
const NECROZMA = 'legendary.necrozma';
const MAGEARNA = 'mythical.magearna';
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
    species: 'solgaleo',
    questId: SOLGALEO,
    lairMapId: 'boiling-crown',
    lairSubAreaId: 'boiling-crown',
    zoneId: 'cinder-caldera',
    roomId: 'boiling-crown-sun-heart',
    roomName: 'The Sun-Heart',
    entranceId: 'boiling-crown-sun-heart-entrance',
    roomFlag: 'legendary.solgaleo.sun-heart-open',
    entryAnchor: 'sun-heart-entry',
    exitSpawnId: 'boiling-crown-sun-heart-exit',
    exitTransitionId: 'sun-heart-exit',
    uniqueSpawnId: 'sun-heart-solgaleo',
    quietPropId: 'sun-heart-day-returns',
    finalFlag: 'legendary.solgaleo.caldera-warm',
    finalFlags: ['legendary.solgaleo.caldera-warm'],
    seedFlags: [
      'legendary.solgaleo.sun-reed-restored',
      'legendary.solgaleo.eclipse-lifted',
      'legendary.solgaleo.sun-heart-open',
    ],
    finalBeat: 'sun-heart',
    beatIds: [
      'long-eclipse',
      'three-sun-segments',
      'dawn-stones',
      'sun-reed-dawn',
      'sun-heart',
    ],
    level: 28,
    entranceApproach: {
      tileX: 36,
      tileY: 8,
      facing: 'up',
      direction: 'up',
    },
    lairReachAnchor: 'boiling-crown-from-glide',
  },
  {
    species: 'lunala',
    questId: LUNALA,
    lairMapId: 'lunar-solar-observatory',
    lairSubAreaId: 'lunar-solar-observatory',
    zoneId: 'wayfarer',
    roomId: 'lunar-solar-observatory-moon-stair',
    roomName: 'The Moon-Stair',
    entranceId: 'lunar-solar-observatory-moon-stair-entrance',
    roomFlag: 'legendary.lunala.moon-stair-open',
    entryAnchor: 'moon-stair-entry',
    exitSpawnId: 'lunar-solar-observatory-moon-stair-exit',
    exitTransitionId: 'moon-stair-exit',
    uniqueSpawnId: 'moon-stair-lunala',
    quietPropId: 'moon-stair-moon-rises',
    finalFlag: 'legendary.lunala.moon-rises',
    finalFlags: ['legendary.lunala.moon-rises'],
    seedFlags: [
      'legendary.lunala.lunar-clock-running',
      'legendary.lunala.moonlight-restored',
      'legendary.lunala.moon-stair-open',
    ],
    finalBeat: 'moon-stair',
    beatIds: [
      'stopped-lunar-clock',
      'three-moon-lenses',
      'lunar-clock',
      'moon-phase-vigil',
      'moon-stair',
    ],
    level: 44,
    entranceApproach: {
      tileX: 27,
      tileY: 22,
      facing: 'right',
      direction: 'right',
    },
    lairReachAnchor: 'lunar-solar-observatory-start',
  },
  {
    species: 'necrozma',
    questId: NECROZMA,
    lairMapId: 'seam-warp',
    lairSubAreaId: 'warp',
    zoneId: 'seam',
    roomId: 'seam-warp-prism-core',
    roomName: 'The Prism Core',
    entranceId: 'seam-warp-prism-core-entrance',
    roomFlag: 'legendary.necrozma.prism-core-open',
    entryAnchor: 'prism-core-entry',
    exitSpawnId: 'seam-warp-prism-core-exit',
    exitTransitionId: 'prism-core-exit',
    uniqueSpawnId: 'prism-core-necrozma',
    quietPropId: 'prism-core-light-steadied',
    finalFlag: 'legendary.necrozma.light-steadied',
    finalFlags: ['legendary.necrozma.light-steadied'],
    seedFlags: [
      'legendary.necrozma.prism-core-open',
      'legendary.necrozma.lights-returned',
      'legendary.necrozma.hunger-calmed',
    ],
    finalBeat: 'prism-core',
    beatIds: [
      'dimming-ledger',
      'three-light-shards',
      'warps-light-gate',
      'prism-wound',
      'prism-core',
    ],
    level: 70,
    entranceApproach: {
      tileX: 27,
      tileY: 4,
      facing: 'right',
      direction: 'right',
    },
    lairReachAnchor: 'seam-warp-start',
  },
  {
    species: 'magearna',
    questId: MAGEARNA,
    lairMapId: 'sunken-lock',
    lairSubAreaId: 'sunken-lock',
    zoneId: 'mirewood',
    roomId: 'sunken-lock-lock-works',
    roomName: 'The Lock-Works',
    entranceId: 'sunken-lock-lock-works-entrance',
    roomFlag: 'mythical.magearna.lock-works-open',
    entryAnchor: 'lock-works-entry',
    exitSpawnId: 'sunken-lock-lock-works-exit',
    exitTransitionId: 'lock-works-exit',
    uniqueSpawnId: 'lock-works-magearna',
    quietPropId: 'lock-works-clocks-running',
    finalFlag: 'mythical.magearna.clocks-running',
    finalFlags: ['mythical.magearna.clocks-running'],
    seedFlags: [
      'mythical.magearna.lock-works-open',
      'mythical.magearna.soul-heart-restored',
      'mythical.magearna.lock-gate-open',
    ],
    finalBeat: 'lock-works',
    beatIds: [
      'locks-sleeping-keeper',
      'three-clockwork-hearts',
      'soul-heart-winding',
      'lock-works',
    ],
    level: 14,
    entranceApproach: {
      tileX: 29,
      tileY: 15,
      facing: 'left',
      direction: 'left',
    },
    lairReachAnchor: 'sunken-lock-start',
  },
];

interface PropCheck {
  readonly mapId: string;
  readonly anchorId: string;
  readonly propIds: readonly string[];
}

const PROP_CHECKS: readonly PropCheck[] = [
  {
    mapId: 'boiling-crown',
    anchorId: 'boiling-crown-from-climb',
    propIds: [
      'solgaleo-dawn-stone-one',
      'solgaleo-dawn-stone-two',
      'solgaleo-dawn-stone-three',
      'solgaleo-sun-reed-niche',
      'solgaleo-sun-mirror-sunset',
      'solgaleo-sun-mirror-eclipse',
      'solgaleo-sun-mirror-sunrise',
      'solgaleo-dawn-stone-sunset',
      'solgaleo-dawn-stone-eclipse',
      'solgaleo-dawn-stone-sunrise',
    ],
  },
  {
    mapId: 'boiling-crown',
    anchorId: 'boiling-crown-from-glide',
    propIds: [
      'solgaleo-sun-altar',
      'solgaleo-eclipse-receding',
      'solgaleo-springs-warm',
    ],
  },
  {
    mapId: 'lunar-solar-observatory',
    anchorId: 'lunar-solar-observatory-start',
    propIds: [
      'lunala-stopped-lunar-clock',
      'lunala-darkened-moon-lens',
      'lunala-moon-lens-new',
      'lunala-moon-lens-half',
      'lunala-moon-lens-full',
      'lunala-clock-new',
      'lunala-clock-half',
      'lunala-clock-full',
      'lunala-vigil-new',
      'lunala-vigil-half',
      'lunala-vigil-full',
      'lunala-lunar-clock-running',
      'lunala-moonlight-restored',
      'lunala-moon-rises',
    ],
  },
  {
    mapId: 'written-stair',
    anchorId: 'written-stair-start',
    propIds: ['necrozma-dimming-lamps', 'necrozma-light-ledger'],
  },
  {
    mapId: 'crystal-gallery',
    anchorId: 'crystal-gallery-start',
    propIds: ['necrozma-prism-shelf', 'necrozma-crystal-light-returned'],
  },
  {
    mapId: 'sun-tombs',
    anchorId: 'sun-tombs-start',
    propIds: ['necrozma-sun-lamp', 'necrozma-sun-light-returned'],
  },
  {
    mapId: 'tideglass-deep',
    anchorId: 'tideglass-deep-blue-hole-landing',
    propIds: ['necrozma-moon-lantern', 'necrozma-moon-light-returned'],
  },
  {
    mapId: 'seam-warp',
    anchorId: 'seam-warp-start',
    propIds: [
      'necrozma-gate-crystal',
      'necrozma-gate-sun',
      'necrozma-gate-moon',
      'necrozma-warp-light-steadied',
    ],
  },
  {
    mapId: 'sunken-lock',
    anchorId: 'sunken-lock-start',
    propIds: [
      'magearna-sunken-lock-gate',
      'magearna-empty-mount-gear',
      'magearna-empty-mount-spring',
      'magearna-empty-mount-core',
      'magearna-lock-gate-open',
    ],
  },
  {
    mapId: 'boiling-crown-sun-heart',
    anchorId: 'sun-heart-entry',
    propIds: [
      'sun-heart-rock-west',
      'sun-heart-rock-east',
      'sun-heart-rock-north',
      'sun-heart-day-returns',
      'sun-heart-dawn',
    ],
  },
  {
    mapId: 'lunar-solar-observatory-moon-stair',
    anchorId: 'moon-stair-entry',
    propIds: [
      'moon-stair-rock-west',
      'moon-stair-rock-east',
      'moon-stair-rock-north',
      'moon-stair-moon-rises',
      'moon-stair-moonlight',
    ],
  },
  {
    mapId: 'seam-warp-prism-core',
    anchorId: 'prism-core-entry',
    propIds: [
      'prism-core-rock-west',
      'prism-core-rock-east',
      'prism-core-rock-north',
      'necrozma-wound-crystal',
      'necrozma-wound-sun',
      'necrozma-wound-moon',
      'prism-core-light-returned',
      'prism-core-light-steadied',
      'prism-core-hunger-calmed',
    ],
  },
  {
    mapId: 'sunken-lock-lock-works',
    anchorId: 'lock-works-entry',
    propIds: [
      'lock-works-rock-west',
      'lock-works-rock-east',
      'lock-works-rock-north',
      'magearna-chamber-gear',
      'magearna-chamber-spring',
      'magearna-chamber-core',
      'magearna-wind-gear',
      'magearna-wind-spring',
      'magearna-wind-core',
      'lock-works-soul-restored',
      'lock-works-clocks-running',
      'lock-works-gate-open',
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
    questId: SOLGALEO,
    leadBeat: 'long-eclipse',
    location: {
      zoneId: 'cinder-caldera',
      subAreaId: 'rhea-gym',
      anchorId: 'at-7-5',
    },
    objectId: 'rhea',
    scriptId: 'rhea-talk-script',
    worldFlag: 'world.solgaleo.hot-springs-keeper-heard',
  },
  {
    questId: LUNALA,
    leadBeat: 'stopped-lunar-clock',
    location: {
      zoneId: 'wayfarer',
      subAreaId: 'dig-camp',
      anchorId: 'at-12-13',
    },
    objectId: 'osric',
    scriptId: 'osric-talk-script',
    worldFlag: 'world.lunala.observatory-keeper-heard',
  },
  {
    questId: NECROZMA,
    leadBeat: 'dimming-ledger',
    location: {
      zoneId: 'wayfarer',
      subAreaId: 'dig-camp',
      anchorId: 'at-12-13',
    },
    objectId: 'quill',
    scriptId: 'quill-talk-script',
    worldFlag: 'world.necrozma.epigrapher-heard',
  },
  {
    questId: MAGEARNA,
    leadBeat: 'locks-sleeping-keeper',
    location: {
      zoneId: 'mirewood',
      subAreaId: 'stilt-hamlet',
      anchorId: 'at-11-19',
    },
    objectId: 'fenwick',
    scriptId: 'fenwick-talk-script',
    worldFlag: 'world.magearna.lock-keeper-heard',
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
  readonly socialFlag: string;
  readonly expectedFlags: readonly string[];
}

const ENVIRONMENTAL_LEADS: readonly EnvironmentalLead[] = [
  {
    questId: SOLGALEO,
    leadBeat: 'long-eclipse',
    secondBeat: 'three-sun-segments',
    location: {
      zoneId: 'cinder-caldera',
      subAreaId: 'boiling-crown',
      anchorId: 'boiling-crown-from-climb',
    },
    sourceInteractionId: 'solgaleo-sun-reed-niche',
    sourceObjectId: 'solgaleo-sun-reed-niche',
    sourceFlags: ['world.solgaleo.sun-reed-niche-read'],
    otherProps: [
      {
        interactionId: 'solgaleo-dawn-stone-one',
        flag: 'world.solgaleo.dawn-stone-one-read',
      },
      {
        interactionId: 'solgaleo-dawn-stone-two',
        flag: 'world.solgaleo.dawn-stone-two-read',
      },
      {
        interactionId: 'solgaleo-dawn-stone-three',
        flag: 'world.solgaleo.dawn-stone-three-read',
      },
    ],
    socialFlag: 'world.solgaleo.hot-springs-keeper-heard',
    expectedFlags: [],
  },
  {
    questId: LUNALA,
    leadBeat: 'stopped-lunar-clock',
    secondBeat: 'three-moon-lenses',
    location: {
      zoneId: 'wayfarer',
      subAreaId: 'lunar-solar-observatory',
      anchorId: 'lunar-solar-observatory-start',
    },
    sourceInteractionId: 'lunala-stopped-clock',
    sourceObjectId: 'lunala-stopped-lunar-clock',
    sourceFlags: ['world.lunala.lunar-clock-read'],
    otherProps: [
      {
        interactionId: 'lunala-darkened-moon-lens',
        flag: 'world.lunala.moon-lens-read',
      },
    ],
    socialFlag: 'world.lunala.observatory-keeper-heard',
    expectedFlags: [],
  },
  {
    questId: NECROZMA,
    leadBeat: 'dimming-ledger',
    secondBeat: 'three-light-shards',
    location: {
      zoneId: 'wayfarer',
      subAreaId: 'written-stair',
      anchorId: 'written-stair-start',
    },
    sourceInteractionId: 'necrozma-light-ledger',
    sourceObjectId: 'necrozma-light-ledger',
    sourceFlags: [
      'world.necrozma.light-ledger-read',
      'world.necrozma.light-debt-crystal',
      'world.necrozma.light-debt-sun',
      'world.necrozma.light-debt-moon',
    ],
    otherProps: [
      {
        interactionId: 'necrozma-dimming-lamps',
        flag: 'world.necrozma.dimming-lamps-read',
      },
    ],
    socialFlag: 'world.necrozma.epigrapher-heard',
    expectedFlags: [],
  },
  {
    questId: MAGEARNA,
    leadBeat: 'locks-sleeping-keeper',
    secondBeat: 'three-clockwork-hearts',
    location: {
      zoneId: 'mirewood',
      subAreaId: 'sunken-lock',
      anchorId: 'sunken-lock-start',
    },
    sourceInteractionId: 'magearna-sunken-lock-gate',
    sourceObjectId: 'magearna-sunken-lock-gate',
    sourceFlags: ['world.magearna.lock-gate-read'],
    otherProps: [
      {
        interactionId: 'magearna-empty-mount-gear',
        flag: 'world.magearna.mount-gear-read',
      },
      {
        interactionId: 'magearna-empty-mount-spring',
        flag: 'world.magearna.mount-spring-read',
      },
      {
        interactionId: 'magearna-empty-mount-core',
        flag: 'world.magearna.mount-core-read',
      },
    ],
    socialFlag: 'world.magearna.lock-keeper-heard',
    expectedFlags: ['mythical.magearna.lock-works-open'],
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
  readonly presetFlags: readonly string[];
  readonly expectedFlags: readonly string[];
  readonly expectedUniqueSpawn: string | null;
}

const TRIAL_RUNTIME: readonly TrialRuntime[] = [
  {
    label: 'solgaleo sun-segments',
    questId: SOLGALEO,
    beatId: 'three-sun-segments',
    nextBeat: 'dawn-stones',
    location: {
      zoneId: 'cinder-caldera',
      subAreaId: 'boiling-crown',
      anchorId: 'boiling-crown-from-climb',
    },
    steps: [
      {
        interactionId: 'solgaleo-sun-mirror-sunset',
        heldFlag: 'legendary.solgaleo.segment-sunset-held',
        resetFlag: 'legendary.solgaleo.segment-sunset-unheld',
      },
      {
        interactionId: 'solgaleo-sun-mirror-eclipse',
        heldFlag: 'legendary.solgaleo.segment-eclipse-held',
        resetFlag: 'legendary.solgaleo.segment-eclipse-unheld',
      },
      {
        interactionId: 'solgaleo-sun-mirror-sunrise',
        heldFlag: 'legendary.solgaleo.segment-sunrise-held',
        resetFlag: 'legendary.solgaleo.segment-sunrise-unheld',
      },
    ],
    presetFlags: [],
    expectedFlags: [],
    expectedUniqueSpawn: null,
  },
  {
    label: 'solgaleo dawn-stones',
    questId: SOLGALEO,
    beatId: 'dawn-stones',
    nextBeat: 'sun-reed-dawn',
    location: {
      zoneId: 'cinder-caldera',
      subAreaId: 'boiling-crown',
      anchorId: 'boiling-crown-from-climb',
    },
    steps: [
      {
        interactionId: 'solgaleo-dawn-stone-sunset',
        heldFlag: 'legendary.solgaleo.stone-sunset-held',
        resetFlag: 'legendary.solgaleo.stone-sunset-unheld',
      },
      {
        interactionId: 'solgaleo-dawn-stone-eclipse',
        heldFlag: 'legendary.solgaleo.stone-eclipse-held',
        resetFlag: 'legendary.solgaleo.stone-eclipse-unheld',
      },
      {
        interactionId: 'solgaleo-dawn-stone-sunrise',
        heldFlag: 'legendary.solgaleo.stone-sunrise-held',
        resetFlag: 'legendary.solgaleo.stone-sunrise-unheld',
      },
    ],
    presetFlags: [],
    expectedFlags: ['legendary.solgaleo.eclipse-receding'],
    expectedUniqueSpawn: null,
  },
  {
    label: 'lunala moon-lenses',
    questId: LUNALA,
    beatId: 'three-moon-lenses',
    nextBeat: 'lunar-clock',
    location: {
      zoneId: 'wayfarer',
      subAreaId: 'lunar-solar-observatory',
      anchorId: 'lunar-solar-observatory-start',
    },
    steps: [
      {
        interactionId: 'lunala-moon-lens-new',
        heldFlag: 'legendary.lunala.lens-new-held',
        resetFlag: 'legendary.lunala.lens-new-unheld',
      },
      {
        interactionId: 'lunala-moon-lens-half',
        heldFlag: 'legendary.lunala.lens-half-held',
        resetFlag: 'legendary.lunala.lens-half-unheld',
      },
      {
        interactionId: 'lunala-moon-lens-full',
        heldFlag: 'legendary.lunala.lens-full-held',
        resetFlag: 'legendary.lunala.lens-full-unheld',
      },
    ],
    presetFlags: [],
    expectedFlags: [],
    expectedUniqueSpawn: null,
  },
  {
    label: 'lunala lunar-clock',
    questId: LUNALA,
    beatId: 'lunar-clock',
    nextBeat: 'moon-phase-vigil',
    location: {
      zoneId: 'wayfarer',
      subAreaId: 'lunar-solar-observatory',
      anchorId: 'lunar-solar-observatory-start',
    },
    steps: [
      {
        interactionId: 'lunala-clock-new',
        heldFlag: 'legendary.lunala.clock-new-held',
        resetFlag: 'legendary.lunala.clock-new-unheld',
      },
      {
        interactionId: 'lunala-clock-half',
        heldFlag: 'legendary.lunala.clock-half-held',
        resetFlag: 'legendary.lunala.clock-half-unheld',
      },
      {
        interactionId: 'lunala-clock-full',
        heldFlag: 'legendary.lunala.clock-full-held',
        resetFlag: 'legendary.lunala.clock-full-unheld',
      },
    ],
    presetFlags: [],
    expectedFlags: [
      'legendary.lunala.lunar-clock-running',
      'legendary.lunala.moonlight-restored',
    ],
    expectedUniqueSpawn: null,
  },
  {
    label: 'lunala moon-phase-vigil',
    questId: LUNALA,
    beatId: 'moon-phase-vigil',
    nextBeat: 'moon-stair',
    location: {
      zoneId: 'wayfarer',
      subAreaId: 'lunar-solar-observatory',
      anchorId: 'lunar-solar-observatory-start',
    },
    steps: [
      {
        interactionId: 'lunala-vigil-new',
        heldFlag: 'legendary.lunala.vigil-new-held',
        resetFlag: 'legendary.lunala.vigil-new-unheld',
      },
      {
        interactionId: 'lunala-vigil-half',
        heldFlag: 'legendary.lunala.vigil-half-held',
        resetFlag: 'legendary.lunala.vigil-half-unheld',
      },
      {
        interactionId: 'lunala-vigil-full',
        heldFlag: 'legendary.lunala.vigil-full-held',
        resetFlag: 'legendary.lunala.vigil-full-unheld',
      },
    ],
    presetFlags: [],
    expectedFlags: ['legendary.lunala.moon-stair-open'],
    expectedUniqueSpawn: null,
  },
  {
    label: 'necrozma shard crystal',
    questId: NECROZMA,
    beatId: 'three-light-shards',
    nextBeat: 'three-light-shards',
    location: {
      zoneId: 'deepreach',
      subAreaId: 'crystal-gallery',
      anchorId: 'crystal-gallery-start',
    },
    steps: [
      {
        interactionId: 'necrozma-prism-shelf',
        heldFlag: 'legendary.necrozma.shard-crystal-held',
        resetFlag: 'legendary.necrozma.shard-crystal-unheld',
      },
    ],
    presetFlags: [],
    expectedFlags: [],
    expectedUniqueSpawn: null,
  },
  {
    label: 'necrozma shard sun',
    questId: NECROZMA,
    beatId: 'three-light-shards',
    nextBeat: 'three-light-shards',
    location: {
      zoneId: 'sunscar',
      subAreaId: 'sun-tombs',
      anchorId: 'sun-tombs-start',
    },
    steps: [
      {
        interactionId: 'necrozma-sun-lamp',
        heldFlag: 'legendary.necrozma.shard-sun-held',
        resetFlag: 'legendary.necrozma.shard-sun-unheld',
      },
    ],
    presetFlags: ['legendary.necrozma.shard-crystal-held'],
    expectedFlags: [],
    expectedUniqueSpawn: null,
  },
  {
    label: 'necrozma shard moon',
    questId: NECROZMA,
    beatId: 'three-light-shards',
    nextBeat: 'warps-light-gate',
    location: {
      zoneId: 'tideglass',
      subAreaId: 'tideglass-deep',
      anchorId: 'tideglass-deep-blue-hole-landing',
    },
    steps: [
      {
        interactionId: 'necrozma-moon-lantern',
        heldFlag: 'legendary.necrozma.shard-moon-held',
        resetFlag: 'legendary.necrozma.shard-moon-unheld',
      },
    ],
    presetFlags: [
      'legendary.necrozma.shard-crystal-held',
      'legendary.necrozma.shard-sun-held',
    ],
    expectedFlags: [],
    expectedUniqueSpawn: null,
  },
  {
    label: 'necrozma light-gate',
    questId: NECROZMA,
    beatId: 'warps-light-gate',
    nextBeat: 'prism-wound',
    location: {
      zoneId: 'seam',
      subAreaId: 'warp',
      anchorId: 'seam-warp-entry',
    },
    steps: [
      {
        interactionId: 'necrozma-gate-crystal',
        heldFlag: 'legendary.necrozma.gate-crystal-held',
        resetFlag: 'legendary.necrozma.gate-crystal-unheld',
      },
      {
        interactionId: 'necrozma-gate-sun',
        heldFlag: 'legendary.necrozma.gate-sun-held',
        resetFlag: 'legendary.necrozma.gate-sun-unheld',
      },
      {
        interactionId: 'necrozma-gate-moon',
        heldFlag: 'legendary.necrozma.gate-moon-held',
        resetFlag: 'legendary.necrozma.gate-moon-unheld',
      },
    ],
    presetFlags: [],
    expectedFlags: [
      'legendary.necrozma.light-gate-crossed',
      'legendary.necrozma.prism-core-open',
    ],
    expectedUniqueSpawn: null,
  },
  {
    label: 'necrozma prism-wound',
    questId: NECROZMA,
    beatId: 'prism-wound',
    nextBeat: 'prism-core',
    location: {
      zoneId: 'seam',
      subAreaId: 'seam-warp-prism-core',
      anchorId: 'prism-core-entry',
    },
    steps: [
      {
        interactionId: 'necrozma-wound-crystal',
        heldFlag: 'legendary.necrozma.wound-crystal-held',
        resetFlag: 'legendary.necrozma.wound-crystal-unheld',
      },
      {
        interactionId: 'necrozma-wound-sun',
        heldFlag: 'legendary.necrozma.wound-sun-held',
        resetFlag: 'legendary.necrozma.wound-sun-unheld',
      },
      {
        interactionId: 'necrozma-wound-moon',
        heldFlag: 'legendary.necrozma.wound-moon-held',
        resetFlag: 'legendary.necrozma.wound-moon-unheld',
      },
    ],
    presetFlags: ['legendary.necrozma.prism-core-open'],
    expectedFlags: [
      'legendary.necrozma.lights-returned',
      'legendary.necrozma.hunger-calmed',
    ],
    expectedUniqueSpawn: null,
  },
  {
    label: 'magearna clockwork-hearts',
    questId: MAGEARNA,
    beatId: 'three-clockwork-hearts',
    nextBeat: 'soul-heart-winding',
    location: {
      zoneId: 'mirewood',
      subAreaId: 'sunken-lock-lock-works',
      anchorId: 'lock-works-entry',
    },
    steps: [
      {
        interactionId: 'magearna-chamber-gear',
        heldFlag: 'mythical.magearna.heart-gear-held',
        resetFlag: 'mythical.magearna.heart-gear-unheld',
      },
      {
        interactionId: 'magearna-chamber-spring',
        heldFlag: 'mythical.magearna.heart-spring-held',
        resetFlag: 'mythical.magearna.heart-spring-unheld',
      },
      {
        interactionId: 'magearna-chamber-core',
        heldFlag: 'mythical.magearna.heart-core-held',
        resetFlag: 'mythical.magearna.heart-core-unheld',
      },
    ],
    presetFlags: ['mythical.magearna.lock-works-open'],
    expectedFlags: [],
    expectedUniqueSpawn: null,
  },
  {
    label: 'magearna soul-heart-winding',
    questId: MAGEARNA,
    beatId: 'soul-heart-winding',
    nextBeat: 'lock-works',
    location: {
      zoneId: 'mirewood',
      subAreaId: 'sunken-lock-lock-works',
      anchorId: 'lock-works-entry',
    },
    steps: [
      {
        interactionId: 'magearna-wind-gear',
        heldFlag: 'mythical.magearna.wind-gear-held',
        resetFlag: 'mythical.magearna.wind-gear-unheld',
      },
      {
        interactionId: 'magearna-wind-spring',
        heldFlag: 'mythical.magearna.wind-spring-held',
        resetFlag: 'mythical.magearna.wind-spring-unheld',
      },
      {
        interactionId: 'magearna-wind-core',
        heldFlag: 'mythical.magearna.wind-core-held',
        resetFlag: 'mythical.magearna.wind-core-unheld',
      },
    ],
    presetFlags: ['mythical.magearna.lock-works-open'],
    expectedFlags: [
      'mythical.magearna.soul-heart-restored',
      'mythical.magearna.lock-gate-open',
    ],
    expectedUniqueSpawn: null,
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
    level: 50,
    abilityId: abilitySlot.abilityId,
    nature,
    gender: 'genderless',
    ...overrides,
  };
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

describe('Gen VII-C map wiring and reachability', () => {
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

describe('Gen VII-C leads through production interactions', () => {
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
          flags: [lead.socialFlag],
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
      for (const flag of lead.expectedFlags) {
        expect(state.save?.flags).toContain(flag);
      }
      controller.dispose();
    }, 180000);
  }
});

describe('Gen VII-C ordered trials and signature beats through production interactions', () => {
  for (const trial of TRIAL_RUNTIME) {
    it(`runs ${trial.label} through the production interactions`, async () => {
      const { controller } = await openJourney(
        seededSave({
          questId: trial.questId,
          beatId: trial.beatId,
          flags: [...trial.presetFlags],
          location: trial.location,
        }),
      );
      if (
        trial.steps.length > 1 &&
        trial.steps.every((step) => !trial.presetFlags.includes(step.heldFlag))
      ) {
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
      let state = controller.store.getState();
      expect(state.save?.quests[trial.questId]).toEqual({
        status: 'active',
        beatId: trial.nextBeat,
      });
      for (const flag of trial.expectedFlags) {
        expect(state.save?.flags).toContain(flag);
      }
      if (trial.expectedUniqueSpawn !== null) {
        expect(
          state.world?.spawns.uniqueSpawns?.map((spawn) => spawn.spawnId),
        ).toContain(trial.expectedUniqueSpawn);
      } else {
        expect(state.world?.spawns.uniqueSpawns ?? []).toEqual([]);
      }
      controller.dispose();
    }, 180000);
  }

  it('sounds the Solgaleo Sun-Reed through the signature handler and opens the Sun-Heart', async () => {
    const { controller } = await openJourney(
      seededSave({
        questId: SOLGALEO,
        beatId: 'sun-reed-dawn',
        flags: [],
        location: {
          zoneId: 'cinder-caldera',
          subAreaId: 'boiling-crown',
          anchorId: 'boiling-crown-from-glide',
        },
      }),
    );
    await faceAndInteractDismissingTriggers(controller, 'solgaleo-sun-altar');
    const state = controller.store.getState();
    expect(state.error).toBeNull();
    expect(state.save?.quests[SOLGALEO]).toEqual({
      status: 'active',
      beatId: 'sun-heart',
    });
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'legendary.solgaleo.sun-reed-restored',
        'legendary.solgaleo.eclipse-lifted',
        'legendary.solgaleo.sun-heart-open',
      ]),
    );
    expect(state.dialogue?.variantId).toBe('held');
    await closeDialogue(controller);
    controller.dispose();
  }, 180000);
});

describe('Gen VII-C capture and retry through production content', () => {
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

describe('Gen VII-C Solgaleo and Lunala dual routes', () => {
  async function evolveCosmoem(outcomeId: string) {
    const start = replaceSaveBody(FIXTURE, {
      location: {
        zoneId: 'skyreach',
        subAreaId: 'meteor-field',
        anchorId: 'meteor-field-start',
      },
      quests: {},
      flags: [],
    });
    const cosmoem = acquire(
      start,
      {
        kind: 'capture',
        instance: productionInstance('cosmoem', 'cosmoem-owner', { level: 53 }),
      },
      game,
    );
    if (!cosmoem.ok) throw new Error(`Cosmoem acquisition failed: ${cosmoem.reason}`);
    const evolved = acquire(
      cosmoem.snapshot,
      {
        kind: 'evolution',
        instanceId: 'cosmoem-owner',
        outcomeId,
      },
      game,
    );
    if (!evolved.ok) throw new Error(`Cosmoem evolution failed: ${evolved.reason}`);
    return evolved.snapshot;
  }

  it('fills the Solgaleo slot by evolution and completes the quest against the owned Solgaleo', async () => {
    const evolvedSnapshot = await evolveCosmoem('evo-solgaleo');
    expect(slotFor(evolvedSnapshot, 'cosmoem')).toMatchObject({
      state: 'acquired',
      ownerInstanceId: 'cosmoem-owner',
    });
    expect(slotFor(evolvedSnapshot, 'solgaleo')).toMatchObject({
      state: 'acquired',
      ownerInstanceId: 'cosmoem-owner',
    });
    expect(instancesOf(evolvedSnapshot, 'solgaleo')).toHaveLength(1);
    expect(instancesOf(evolvedSnapshot, 'cosmoem')).toHaveLength(0);

    const room = await world.loadMap('boiling-crown-sun-heart');
    const atFinal = replaceSaveBody(evolvedSnapshot, {
      quests: {
        [SOLGALEO]: { status: 'active', beatId: 'sun-heart' },
      },
    });
    expect(
      resolveActiveUniqueSpawns({
        map: room,
        snapshot: atFinal,
        catalog: quests,
        game,
      }),
    ).toEqual([]);

    const seeded = replaceSaveBody(evolvedSnapshot, {
      location: {
        zoneId: 'cinder-caldera',
        subAreaId: 'boiling-crown',
        anchorId: 'boiling-crown-from-glide',
      },
      quests: {
        [SOLGALEO]: { status: 'active', beatId: 'sun-reed-dawn' },
      },
      flags: [...evolvedSnapshot.flags],
      bag: {
        items: [{ itemId: 'master-ball', quantity: 1 }],
        keyItems: [],
        tms: [],
      },
    });
    const { controller } = await openJourney(seeded);
    await faceAndInteractDismissingTriggers(controller, 'solgaleo-sun-altar');
    const state = controller.store.getState();
    expect(state.error).toBeNull();
    expect(state.battle).toBeNull();
    expect(state.save?.quests[SOLGALEO]).toEqual({
      status: 'complete',
      beatId: 'sun-heart',
    });
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'legendary.solgaleo.sun-reed-restored',
        'legendary.solgaleo.eclipse-lifted',
        'legendary.solgaleo.sun-heart-open',
        'legendary.solgaleo.caldera-warm',
      ]),
    );
    expect(state.dialogue?.variantId).toBe('owned');
    expect(instancesOf(state.save!, 'solgaleo')).toHaveLength(1);
    expect(instancesOf(state.save!, 'solgaleo')[0]?.id).toBe('cosmoem-owner');
    expect(instancesOf(state.save!, 'cosmoem')).toHaveLength(0);
    expect(slotFor(state.save!, 'solgaleo')).toMatchObject({
      state: 'acquired',
      ownerInstanceId: 'cosmoem-owner',
    });
    expect(validateSaveSnapshot(state.save!, content.facts)).toEqual([]);
    await closeDialogue(controller);
    controller.dispose();
  }, 180000);

  it('fills the Lunala slot by evolution and completes the quest against the owned Lunala', async () => {
    const evolvedSnapshot = await evolveCosmoem('evo-lunala');
    expect(slotFor(evolvedSnapshot, 'cosmoem')).toMatchObject({
      state: 'acquired',
      ownerInstanceId: 'cosmoem-owner',
    });
    expect(slotFor(evolvedSnapshot, 'lunala')).toMatchObject({
      state: 'acquired',
      ownerInstanceId: 'cosmoem-owner',
    });
    expect(instancesOf(evolvedSnapshot, 'lunala')).toHaveLength(1);
    expect(instancesOf(evolvedSnapshot, 'cosmoem')).toHaveLength(0);

    const room = await world.loadMap('lunar-solar-observatory-moon-stair');
    const atFinal = replaceSaveBody(evolvedSnapshot, {
      quests: {
        [LUNALA]: { status: 'active', beatId: 'moon-stair' },
      },
    });
    expect(
      resolveActiveUniqueSpawns({
        map: room,
        snapshot: atFinal,
        catalog: quests,
        game,
      }),
    ).toEqual([]);

    const seeded = replaceSaveBody(evolvedSnapshot, {
      location: {
        zoneId: 'wayfarer',
        subAreaId: 'lunar-solar-observatory',
        anchorId: 'lunar-solar-observatory-start',
      },
      quests: {
        [LUNALA]: { status: 'active', beatId: 'moon-phase-vigil' },
      },
      flags: [
        ...evolvedSnapshot.flags,
        'legendary.lunala.vigil-new-held',
        'legendary.lunala.vigil-half-held',
      ],
      bag: {
        items: [{ itemId: 'master-ball', quantity: 1 }],
        keyItems: [],
        tms: [],
      },
    });
    const { controller } = await openJourney(seeded);
    await faceAndInteractDismissingTriggers(controller, 'lunala-vigil-full');
    const state = controller.store.getState();
    expect(state.error).toBeNull();
    expect(state.battle).toBeNull();
    expect(state.save?.quests[LUNALA]).toEqual({
      status: 'complete',
      beatId: 'moon-stair',
    });
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'legendary.lunala.vigil-full-held',
        'legendary.lunala.moon-stair-open',
        'legendary.lunala.moon-rises',
      ]),
    );
    expect(state.dialogue?.variantId).toBe('owned');
    expect(instancesOf(state.save!, 'lunala')).toHaveLength(1);
    expect(instancesOf(state.save!, 'lunala')[0]?.id).toBe('cosmoem-owner');
    expect(instancesOf(state.save!, 'cosmoem')).toHaveLength(0);
    expect(slotFor(state.save!, 'lunala')).toMatchObject({
      state: 'acquired',
      ownerInstanceId: 'cosmoem-owner',
    });
    expect(validateSaveSnapshot(state.save!, content.facts)).toEqual([]);
    await closeDialogue(controller);
    controller.dispose();
  }, 180000);

  for (const [speciesId, outcomeId] of [
    ['solgaleo', 'evo-solgaleo'],
    ['lunala', 'evo-lunala'],
  ] as const) {
    it(`refuses the Cosmoem evolution into ${speciesId} once its quest has filled the slot`, async () => {
      const start = replaceSaveBody(FIXTURE, {
        location: {
          zoneId: 'skyreach',
          subAreaId: 'meteor-field',
          anchorId: 'meteor-field-start',
        },
        quests: {},
        flags: [],
      });
      const cosmoem = acquire(
        start,
        {
          kind: 'capture',
          instance: productionInstance('cosmoem', 'cosmoem-owner', { level: 53 }),
        },
        game,
      );
      if (!cosmoem.ok) throw new Error(`Cosmoem acquisition failed: ${cosmoem.reason}`);
      const target = acquire(
        cosmoem.snapshot,
        {
          kind: 'capture',
          instance: productionInstance(speciesId, `${speciesId}-owner`, {
            level: speciesId === 'solgaleo' ? 28 : 44,
          }),
        },
        game,
      );
      if (!target.ok) throw new Error(`${speciesId} acquisition failed: ${target.reason}`);
      expect(slotFor(target.snapshot, speciesId)).toMatchObject({
        state: 'acquired',
        ownerInstanceId: `${speciesId}-owner`,
      });
      const refused = acquire(
        target.snapshot,
        {
          kind: 'evolution',
          instanceId: 'cosmoem-owner',
          outcomeId,
        },
        game,
      );
      expect(refused).toMatchObject({ ok: false, reason: 'unique-slot-filled' });
      expect(instancesOf(target.snapshot, 'cosmoem')).toHaveLength(1);
      expect(instancesOf(target.snapshot, speciesId)).toHaveLength(1);
    });
  }
});
