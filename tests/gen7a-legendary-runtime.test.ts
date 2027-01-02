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

const TYPE_NULL = 'legendary.type-null';
const SILVALLY = 'legendary.silvally';
const KOKO = 'legendary.tapu-koko';
const LELE = 'legendary.tapu-lele';
const FIXED_NOW = '2026-01-02T03:04:05.000Z';

interface LeadProp {
  readonly interactionId: string;
  readonly worldFlag: string;
}

interface MapScenario {
  readonly species: string;
  readonly questId: string;
  readonly lairMapId: string;
  readonly zoneId: string;
  readonly roomId: string;
  readonly roomName: string;
  readonly roomPrefix: string;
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
  readonly previousBeat: string;
  readonly beatIds: readonly string[];
  readonly level: number;
  readonly leadBeat: string;
  readonly secondBeat: string;
  readonly leadWorldFlag: string;
  readonly npcObjectId: string;
  readonly talkScriptId: string;
  readonly npcLocation: LocationState;
  readonly leadAnchor: LocationState;
  readonly leadProps: readonly LeadProp[];
  readonly lairPropIds: readonly string[];
  readonly roomPropIds: readonly string[];
  /** Region start for the lair-prop reachability walk (the trial area may sit past a climb transition). */
  readonly lairReachStartAnchor?: string;
}

const MAP_SCENARIOS: readonly MapScenario[] = [
  {
    species: 'type-null',
    questId: TYPE_NULL,
    lairMapId: 'dead-line',
    zoneId: 'cinderworks',
    roomId: 'dead-line-suppression-lab',
    roomName: 'The Suppression Lab',
    roomPrefix: 'suppression-lab',
    entranceId: 'dead-line-suppression-lab-entrance',
    roomFlag: 'legendary.type-null.lab-car-open',
    entryAnchor: 'suppression-lab-entry',
    exitSpawnId: 'dead-line-suppression-lab-exit',
    exitTransitionId: 'suppression-lab-exit',
    uniqueSpawnId: 'suppression-lab-type-null',
    quietPropId: 'suppression-lab-lamps-quiet',
    finalFlag: 'legendary.type-null.lamps-quiet',
    finalFlags: ['legendary.type-null.lamps-quiet'],
    seedFlags: [
      'legendary.type-null.lab-car-open',
      'legendary.type-null.suppression-array',
      'legendary.type-null.helmet-released',
    ],
    finalBeat: 'beast-killer-car',
    previousBeat: 'suppression-array',
    beatIds: [
      'sealed-lab-car',
      'three-override-marks',
      'suppression-array',
      'beast-killer-car',
    ],
    level: 22,
    leadBeat: 'sealed-lab-car',
    secondBeat: 'three-override-marks',
    leadWorldFlag: 'world.type-null.rail-warden-heard',
    npcObjectId: 'hollis',
    talkScriptId: 'hollis-talk-script',
    npcLocation: {
      zoneId: 'cinderworks',
      subAreaId: 'industrial-town',
      anchorId: 'at-18-21',
    },
    leadAnchor: {
      zoneId: 'cinderworks',
      subAreaId: 'dead-line',
      anchorId: 'at-31-12',
    },
    leadProps: [
      { interactionId: 'type-null-lab-car', worldFlag: 'world.type-null.lab-car-read' },
      {
        interactionId: 'type-null-override-mark-one',
        worldFlag: 'world.type-null.override-mark-one-read',
      },
      {
        interactionId: 'type-null-override-mark-two',
        worldFlag: 'world.type-null.override-mark-two-read',
      },
      {
        interactionId: 'type-null-override-mark-three',
        worldFlag: 'world.type-null.override-mark-three-read',
      },
      {
        interactionId: 'type-null-stasis-lamp',
        worldFlag: 'world.type-null.stasis-lamp-read',
      },
    ],
    lairPropIds: [
      'type-null-lab-car',
      'type-null-override-mark-one',
      'type-null-override-mark-two',
      'type-null-override-mark-three',
      'type-null-stasis-lamp',
      'type-null-signal-post-first',
      'type-null-signal-post-second',
      'type-null-signal-post-third',
      'type-null-array-first',
      'type-null-array-second',
      'type-null-array-third',
      'type-null-lamps-quiet',
    ],
    roomPropIds: [
      'suppression-lab-array-down',
      'suppression-lab-lamps-quiet',
    ],
  },
  {
    species: 'silvally',
    questId: SILVALLY,
    lairMapId: 'underthroat',
    zoneId: 'deepreach',
    roomId: 'underthroat-beast-killer-station',
    roomName: 'The Beast-Killer Station',
    roomPrefix: 'beast-killer-station',
    entranceId: 'underthroat-beast-killer-station-entrance',
    roomFlag: 'legendary.silvally.station-open',
    entryAnchor: 'beast-killer-station-entry',
    exitSpawnId: 'underthroat-beast-killer-station-exit',
    exitTransitionId: 'beast-killer-station-exit',
    uniqueSpawnId: 'beast-killer-station-silvally',
    quietPropId: 'beast-killer-station-world-change',
    finalFlag: 'legendary.silvally.rks-light-wakes',
    finalFlags: [
      'legendary.silvally.rks-light-wakes',
      'legendary.silvally.deep-stair-open',
    ],
    seedFlags: [
      'legendary.silvally.station-open',
      'legendary.silvally.rks-awake',
    ],
    finalBeat: 'underthroat-station',
    previousBeat: 'memory-cradle',
    beatIds: [
      'beast-killer-station',
      'three-memory-shards',
      'memory-cradle',
      'underthroat-station',
    ],
    level: 64,
    leadBeat: 'beast-killer-station',
    secondBeat: 'three-memory-shards',
    leadWorldFlag: 'world.silvally.beast-watcher-heard',
    npcObjectId: 'emrys',
    talkScriptId: 'emrys-talk-script',
    npcLocation: {
      zoneId: 'deepreach',
      subAreaId: 'entrance-post',
      anchorId: 'at-17-8',
    },
    leadAnchor: {
      zoneId: 'deepreach',
      subAreaId: 'underthroat',
      anchorId: 'at-27-23',
    },
    leadProps: [
      {
        interactionId: 'silvally-beast-sign-plaque-one',
        worldFlag: 'world.silvally.plaque-one-read',
      },
      {
        interactionId: 'silvally-beast-sign-plaque-two',
        worldFlag: 'world.silvally.plaque-two-read',
      },
      {
        interactionId: 'silvally-beast-sign-plaque-three',
        worldFlag: 'world.silvally.plaque-three-read',
      },
      {
        interactionId: 'silvally-memory-cradle-dim',
        worldFlag: 'world.silvally.cradle-dim-read',
      },
    ],
    lairPropIds: [
      'silvally-beast-sign-plaque-one',
      'silvally-beast-sign-plaque-two',
      'silvally-beast-sign-plaque-three',
      'silvally-memory-cradle-dim',
      'silvally-cradle-first',
      'silvally-cradle-second',
      'silvally-cradle-third',
      'silvally-memory-cradle-first',
      'silvally-memory-cradle-second',
      'silvally-memory-cradle-third',
      'silvally-rks-light',
      'silvally-deep-stair',
    ],
    lairReachStartAnchor: 'underthroat-lower-landing',
    roomPropIds: [
      'beast-killer-station-world-change',
      'beast-killer-station-deep-stair',
      'beast-killer-station-rks-awake',
    ],
  },
  {
    species: 'tapu-koko',
    questId: KOKO,
    lairMapId: 'storm-wreck',
    zoneId: 'tideglass',
    roomId: 'storm-wreck-conflict-post',
    roomName: 'The Conflict Post',
    roomPrefix: 'conflict-post',
    entranceId: 'storm-wreck-conflict-post-entrance',
    roomFlag: 'legendary.tapu-koko.conflict-post-open',
    entryAnchor: 'conflict-post-entry',
    exitSpawnId: 'storm-wreck-conflict-post-exit',
    exitTransitionId: 'conflict-post-exit',
    uniqueSpawnId: 'conflict-post-tapu-koko',
    quietPropId: 'conflict-post-world-change',
    finalFlag: 'legendary.tapu-koko.trial-ring-shines',
    finalFlags: ['legendary.tapu-koko.trial-ring-shines'],
    seedFlags: [
      'legendary.tapu-koko.conflict-post-open',
      'legendary.tapu-koko.conflict-light-relit',
    ],
    finalBeat: 'conflict-post',
    previousBeat: 'storm-duel',
    beatIds: [
      'silent-storm-post',
      'three-tide-marks',
      'shell-statue-restored',
      'storm-duel',
      'conflict-post',
    ],
    level: 46,
    leadBeat: 'silent-storm-post',
    secondBeat: 'three-tide-marks',
    leadWorldFlag: 'world.tapu-koko.storm-watch-fisher-heard',
    npcObjectId: 'heron',
    talkScriptId: 'heron-talk-script',
    npcLocation: {
      zoneId: 'tideglass',
      subAreaId: 'fishing-hamlet',
      anchorId: 'at-16-13',
    },
    leadAnchor: {
      zoneId: 'tideglass',
      subAreaId: 'storm-wreck',
      anchorId: 'at-12-13',
    },
    leadProps: [
      {
        interactionId: 'tapu-koko-statue-plinth',
        worldFlag: 'world.tapu-koko.plinth-read',
      },
      {
        interactionId: 'tapu-koko-trial-post-one',
        worldFlag: 'world.tapu-koko.trial-post-one-read',
      },
      {
        interactionId: 'tapu-koko-trial-post-two',
        worldFlag: 'world.tapu-koko.trial-post-two-read',
      },
      {
        interactionId: 'tapu-koko-trial-post-three',
        worldFlag: 'world.tapu-koko.trial-post-three-read',
      },
    ],
    lairPropIds: [
      'tapu-koko-statue-plinth',
      'tapu-koko-trial-post-one',
      'tapu-koko-trial-post-two',
      'tapu-koko-trial-post-three',
      'tapu-koko-hold-first',
      'tapu-koko-hold-second',
      'tapu-koko-hold-third',
      'tapu-koko-seat-first',
      'tapu-koko-seat-second',
      'tapu-koko-seat-third',
      'tapu-koko-parry-first',
      'tapu-koko-parry-second',
      'tapu-koko-parry-third',
      'tapu-koko-trial-ring-shines',
      'tapu-koko-conflict-light',
    ],
    roomPropIds: [
      'conflict-post-world-change',
      'conflict-post-conflict-light',
    ],
  },
  {
    species: 'tapu-lele',
    questId: LELE,
    lairMapId: 'drowned-bell',
    zoneId: 'mirewood',
    roomId: 'drowned-bell-life-spring',
    roomName: 'The Life-Spring',
    roomPrefix: 'life-spring',
    entranceId: 'drowned-bell-life-spring-entrance',
    roomFlag: 'legendary.tapu-lele.spring-chamber-open',
    entryAnchor: 'life-spring-entry',
    exitSpawnId: 'drowned-bell-life-spring-exit',
    exitTransitionId: 'life-spring-exit',
    uniqueSpawnId: 'life-spring-tapu-lele',
    quietPropId: 'life-spring-world-change',
    finalFlag: 'legendary.tapu-lele.spring-healed',
    finalFlags: [
      'legendary.tapu-lele.spring-healed',
      'legendary.tapu-lele.life-light-returns',
    ],
    seedFlags: [
      'legendary.tapu-lele.spring-chamber-open',
      'legendary.tapu-lele.life-bell-rung',
      'legendary.tapu-lele.spring-steady',
    ],
    finalBeat: 'life-spring',
    previousBeat: 'soured-outlets',
    beatIds: [
      'soured-spring',
      'three-bell-stems',
      'life-mending',
      'soured-outlets',
      'life-spring',
    ],
    level: 14,
    leadBeat: 'soured-spring',
    secondBeat: 'three-bell-stems',
    leadWorldFlag: 'world.tapu-lele.spring-keeper-heard',
    npcObjectId: 'sedge',
    talkScriptId: 'sedge-talk-script',
    npcLocation: {
      zoneId: 'mirewood',
      subAreaId: 'stilt-hamlet',
      anchorId: 'at-11-19',
    },
    leadAnchor: {
      zoneId: 'mirewood',
      subAreaId: 'drowned-bell',
      anchorId: 'at-24-14',
    },
    leadProps: [
      {
        interactionId: 'tapu-lele-soured-spring',
        worldFlag: 'world.tapu-lele.spring-read',
      },
      {
        interactionId: 'tapu-lele-torn-stem-one',
        worldFlag: 'world.tapu-lele.torn-stem-one-read',
      },
      {
        interactionId: 'tapu-lele-torn-stem-two',
        worldFlag: 'world.tapu-lele.torn-stem-two-read',
      },
      {
        interactionId: 'tapu-lele-torn-stem-three',
        worldFlag: 'world.tapu-lele.torn-stem-three-read',
      },
    ],
    lairPropIds: [
      'tapu-lele-soured-spring',
      'tapu-lele-torn-stem-one',
      'tapu-lele-torn-stem-two',
      'tapu-lele-torn-stem-three',
      'tapu-lele-stem-ring-one',
      'tapu-lele-stem-ring-two',
      'tapu-lele-stem-ring-three',
      'tapu-lele-pool-first',
      'tapu-lele-pool-second',
      'tapu-lele-pool-third',
      'tapu-lele-graft-first',
      'tapu-lele-graft-second',
      'tapu-lele-graft-third',
      'tapu-lele-outlet-first',
      'tapu-lele-outlet-second',
      'tapu-lele-outlet-third',
      'tapu-lele-spring-healed',
      'tapu-lele-life-light',
    ],
    roomPropIds: [
      'life-spring-world-change',
      'life-spring-life-light',
      'life-spring-steady',
    ],
  },
];

interface TrialStep {
  readonly interactionId: string;
  readonly heldFlag: string;
  readonly resetFlag: string;
}

interface TrialRuntime {
  readonly species: string;
  readonly questId: string;
  readonly beatId: string;
  readonly nextBeat: string;
  readonly location: LocationState;
  readonly steps: readonly TrialStep[];
  readonly expectedFlags: readonly string[];
  readonly presetFlags: readonly string[];
  readonly expectedUniqueSpawn: string | null;
}

const TRIAL_RUNTIME: readonly TrialRuntime[] = [
  {
    species: 'type-null',
    questId: TYPE_NULL,
    beatId: 'three-override-marks',
    nextBeat: 'suppression-array',
    location: {
      zoneId: 'cinderworks',
      subAreaId: 'dead-line',
      anchorId: 'at-31-12',
    },
    steps: [
      {
        interactionId: 'type-null-signal-post-first',
        heldFlag: 'legendary.type-null.signal-first-held',
        resetFlag: 'legendary.type-null.signal-first-unheld',
      },
      {
        interactionId: 'type-null-signal-post-second',
        heldFlag: 'legendary.type-null.signal-second-held',
        resetFlag: 'legendary.type-null.signal-second-unheld',
      },
      {
        interactionId: 'type-null-signal-post-third',
        heldFlag: 'legendary.type-null.signal-third-held',
        resetFlag: 'legendary.type-null.signal-third-unheld',
      },
    ],
    expectedFlags: ['legendary.type-null.lab-car-open'],
    presetFlags: [],
    expectedUniqueSpawn: null,
  },
  {
    species: 'type-null',
    questId: TYPE_NULL,
    beatId: 'suppression-array',
    nextBeat: 'beast-killer-car',
    location: {
      zoneId: 'cinderworks',
      subAreaId: 'dead-line',
      anchorId: 'at-31-12',
    },
    steps: [
      {
        interactionId: 'type-null-array-first',
        heldFlag: 'legendary.type-null.key-first-held',
        resetFlag: 'legendary.type-null.key-first-unheld',
      },
      {
        interactionId: 'type-null-array-second',
        heldFlag: 'legendary.type-null.key-second-held',
        resetFlag: 'legendary.type-null.key-second-unheld',
      },
      {
        interactionId: 'type-null-array-third',
        heldFlag: 'legendary.type-null.key-third-held',
        resetFlag: 'legendary.type-null.key-third-unheld',
      },
    ],
    expectedFlags: [
      'legendary.type-null.lab-car-open',
      'legendary.type-null.suppression-array',
      'legendary.type-null.helmet-released',
    ],
    presetFlags: [],
    expectedUniqueSpawn: null,
  },
  {
    species: 'silvally',
    questId: SILVALLY,
    beatId: 'three-memory-shards',
    nextBeat: 'memory-cradle',
    location: {
      zoneId: 'deepreach',
      subAreaId: 'underthroat',
      anchorId: 'at-27-23',
    },
    steps: [
      {
        interactionId: 'silvally-cradle-first',
        heldFlag: 'legendary.silvally.sign-first-held',
        resetFlag: 'legendary.silvally.sign-first-unheld',
      },
      {
        interactionId: 'silvally-cradle-second',
        heldFlag: 'legendary.silvally.sign-second-held',
        resetFlag: 'legendary.silvally.sign-second-unheld',
      },
      {
        interactionId: 'silvally-cradle-third',
        heldFlag: 'legendary.silvally.sign-third-held',
        resetFlag: 'legendary.silvally.sign-third-unheld',
      },
    ],
    expectedFlags: [],
    presetFlags: [],
    expectedUniqueSpawn: null,
  },
  {
    species: 'silvally',
    questId: SILVALLY,
    beatId: 'memory-cradle',
    nextBeat: 'underthroat-station',
    location: {
      zoneId: 'deepreach',
      subAreaId: 'underthroat',
      anchorId: 'at-27-23',
    },
    steps: [
      {
        interactionId: 'silvally-memory-cradle-first',
        heldFlag: 'legendary.silvally.crest-first-held',
        resetFlag: 'legendary.silvally.crest-first-unheld',
      },
      {
        interactionId: 'silvally-memory-cradle-second',
        heldFlag: 'legendary.silvally.crest-second-held',
        resetFlag: 'legendary.silvally.crest-second-unheld',
      },
      {
        interactionId: 'silvally-memory-cradle-third',
        heldFlag: 'legendary.silvally.crest-third-held',
        resetFlag: 'legendary.silvally.crest-third-unheld',
      },
    ],
    expectedFlags: [
      'legendary.silvally.rks-awake',
      'legendary.silvally.station-open',
    ],
    presetFlags: [],
    expectedUniqueSpawn: null,
  },
  {
    species: 'tapu-koko',
    questId: KOKO,
    beatId: 'three-tide-marks',
    nextBeat: 'shell-statue-restored',
    location: {
      zoneId: 'tideglass',
      subAreaId: 'storm-wreck',
      anchorId: 'at-12-19',
    },
    steps: [
      {
        interactionId: 'tapu-koko-hold-first',
        heldFlag: 'legendary.tapu-koko.tide-mark-first-held',
        resetFlag: 'legendary.tapu-koko.tide-mark-first-unheld',
      },
      {
        interactionId: 'tapu-koko-hold-second',
        heldFlag: 'legendary.tapu-koko.tide-mark-second-held',
        resetFlag: 'legendary.tapu-koko.tide-mark-second-unheld',
      },
      {
        interactionId: 'tapu-koko-hold-third',
        heldFlag: 'legendary.tapu-koko.tide-mark-third-held',
        resetFlag: 'legendary.tapu-koko.tide-mark-third-unheld',
      },
    ],
    expectedFlags: [],
    presetFlags: [],
    expectedUniqueSpawn: null,
  },
  {
    species: 'tapu-koko',
    questId: KOKO,
    beatId: 'shell-statue-restored',
    nextBeat: 'storm-duel',
    location: {
      zoneId: 'tideglass',
      subAreaId: 'storm-wreck',
      anchorId: 'at-12-19',
    },
    steps: [
      {
        interactionId: 'tapu-koko-seat-first',
        heldFlag: 'legendary.tapu-koko.rod-first-held',
        resetFlag: 'legendary.tapu-koko.rod-first-unheld',
      },
      {
        interactionId: 'tapu-koko-seat-second',
        heldFlag: 'legendary.tapu-koko.rod-second-held',
        resetFlag: 'legendary.tapu-koko.rod-second-unheld',
      },
      {
        interactionId: 'tapu-koko-seat-third',
        heldFlag: 'legendary.tapu-koko.rod-third-held',
        resetFlag: 'legendary.tapu-koko.rod-third-unheld',
      },
    ],
    expectedFlags: [],
    presetFlags: [],
    expectedUniqueSpawn: null,
  },
  {
    species: 'tapu-koko',
    questId: KOKO,
    beatId: 'storm-duel',
    nextBeat: 'conflict-post',
    location: {
      zoneId: 'tideglass',
      subAreaId: 'storm-wreck',
      anchorId: 'at-12-19',
    },
    steps: [
      {
        interactionId: 'tapu-koko-parry-first',
        heldFlag: 'legendary.tapu-koko.parry-first-held',
        resetFlag: 'legendary.tapu-koko.parry-first-unheld',
      },
      {
        interactionId: 'tapu-koko-parry-second',
        heldFlag: 'legendary.tapu-koko.parry-second-held',
        resetFlag: 'legendary.tapu-koko.parry-second-unheld',
      },
      {
        interactionId: 'tapu-koko-parry-third',
        heldFlag: 'legendary.tapu-koko.parry-third-held',
        resetFlag: 'legendary.tapu-koko.parry-third-unheld',
      },
    ],
    expectedFlags: [
      'legendary.tapu-koko.conflict-light-relit',
      'legendary.tapu-koko.conflict-post-open',
    ],
    presetFlags: [],
    expectedUniqueSpawn: null,
  },
  {
    species: 'tapu-lele',
    questId: LELE,
    beatId: 'three-bell-stems',
    nextBeat: 'life-mending',
    location: {
      zoneId: 'mirewood',
      subAreaId: 'drowned-bell',
      anchorId: 'at-20-21',
    },
    steps: [
      {
        interactionId: 'tapu-lele-pool-first',
        heldFlag: 'legendary.tapu-lele.cutting-first-held',
        resetFlag: 'legendary.tapu-lele.cutting-first-unheld',
      },
      {
        interactionId: 'tapu-lele-pool-second',
        heldFlag: 'legendary.tapu-lele.cutting-second-held',
        resetFlag: 'legendary.tapu-lele.cutting-second-unheld',
      },
      {
        interactionId: 'tapu-lele-pool-third',
        heldFlag: 'legendary.tapu-lele.cutting-third-held',
        resetFlag: 'legendary.tapu-lele.cutting-third-unheld',
      },
    ],
    expectedFlags: [],
    presetFlags: [
      'world.tapu-lele.stem-ring-one-read',
      'world.tapu-lele.stem-ring-two-read',
      'world.tapu-lele.stem-ring-three-read',
    ],
    expectedUniqueSpawn: null,
  },
  {
    species: 'tapu-lele',
    questId: LELE,
    beatId: 'life-mending',
    nextBeat: 'soured-outlets',
    location: {
      zoneId: 'mirewood',
      subAreaId: 'drowned-bell',
      anchorId: 'at-28-16',
    },
    steps: [
      {
        interactionId: 'tapu-lele-graft-first',
        heldFlag: 'legendary.tapu-lele.graft-first-held',
        resetFlag: 'legendary.tapu-lele.graft-first-unheld',
      },
      {
        interactionId: 'tapu-lele-graft-second',
        heldFlag: 'legendary.tapu-lele.graft-second-held',
        resetFlag: 'legendary.tapu-lele.graft-second-unheld',
      },
      {
        interactionId: 'tapu-lele-graft-third',
        heldFlag: 'legendary.tapu-lele.graft-third-held',
        resetFlag: 'legendary.tapu-lele.graft-third-unheld',
      },
    ],
    expectedFlags: [
      'legendary.tapu-lele.life-bell-rung',
      'legendary.tapu-lele.spring-chamber-open',
    ],
    presetFlags: [],
    expectedUniqueSpawn: null,
  },
  {
    species: 'tapu-lele',
    questId: LELE,
    beatId: 'soured-outlets',
    nextBeat: 'life-spring',
    location: {
      zoneId: 'mirewood',
      subAreaId: 'drowned-bell',
      anchorId: 'at-24-14',
    },
    steps: [
      {
        interactionId: 'tapu-lele-outlet-first',
        heldFlag: 'legendary.tapu-lele.outlet-first-held',
        resetFlag: 'legendary.tapu-lele.outlet-first-unheld',
      },
      {
        interactionId: 'tapu-lele-outlet-second',
        heldFlag: 'legendary.tapu-lele.outlet-second-held',
        resetFlag: 'legendary.tapu-lele.outlet-second-unheld',
      },
      {
        interactionId: 'tapu-lele-outlet-third',
        heldFlag: 'legendary.tapu-lele.outlet-third-held',
        resetFlag: 'legendary.tapu-lele.outlet-third-unheld',
      },
    ],
    expectedFlags: ['legendary.tapu-lele.spring-steady'],
    presetFlags: [],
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

function withInstanceFriendship(
  snapshot: SaveSnapshot,
  instanceId: string,
  friendship: number,
): SaveSnapshot {
  return replaceSaveBody(snapshot, {
    party: {
      instances: snapshot.party.instances.map((instance) =>
        instance.id === instanceId ? { ...instance, friendship } : instance,
      ),
    },
    boxes: {
      boxes: snapshot.boxes.boxes.map((box) => ({
        ...box,
        instances: box.instances.map((instance) =>
          instance.id === instanceId ? { ...instance, friendship } : instance,
        ),
      })),
    },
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

describe('Gen VII-A map wiring and reachability', () => {
  for (const scenario of MAP_SCENARIOS) {
    it(`gates ${scenario.roomName}, authors the confrontation room, and keeps the lair props reachable`, async () => {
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
      expect(
        room.objects.filter((object) => object.kind === 'light').length,
      ).toBeLessThanOrEqual(10);
      expect(
        lair.objects.filter((object) => object.kind === 'light').length,
      ).toBeLessThanOrEqual(10);

      const start =
        scenario.lairReachStartAnchor === undefined
          ? lair.spawns.find((spawn) => spawn.role === 'player-start')
          : lair.spawns.find(
              (spawn) => spawn.anchorId === scenario.lairReachStartAnchor,
            );
      if (start === undefined) throw new Error('The lair needs a player start.');
      for (const objectId of scenario.lairPropIds) {
        assertPropReachable(lair, start, objectId);
      }
      for (const objectId of scenario.roomPropIds) {
        assertPropReachable(room, entry, objectId);
      }
    }, 180000);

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

describe('Gen VII-A supporting-cast leads', () => {
  for (const scenario of MAP_SCENARIOS) {
    it(`discovers ${scenario.questId} from its supporting-cast lead once and keeps the accepted talk script`, async () => {
      const { controller } = await openJourney(atLocation(scenario.npcLocation));
      await faceAndInteract(controller, scenario.npcObjectId);
      let state = controller.store.getState();
      expect(state.error).toBeNull();
      expect(state.save?.quests[scenario.questId]).toEqual({
        status: 'active',
        beatId: scenario.leadBeat,
      });
      expect(state.save?.flags).toContain(scenario.leadWorldFlag);
      expect(state.dialogue?.scriptId).toBe(scenario.talkScriptId);
      await closeDialogue(controller);
      await faceAndInteract(controller, scenario.npcObjectId);
      state = controller.store.getState();
      expect(state.save?.quests[scenario.questId]).toEqual({
        status: 'active',
        beatId: scenario.leadBeat,
      });
      await closeDialogue(controller);
      controller.dispose();
    }, 180000);
  }
});

describe('Gen VII-A lead props', () => {
  for (const scenario of MAP_SCENARIOS) {
    it(`completes the ${scenario.species} lead from the authored lair props`, async () => {
      const { controller } = await openJourney(
        seededSave({
          questId: scenario.questId,
          beatId: scenario.leadBeat,
          flags: [scenario.leadWorldFlag],
          location: scenario.leadAnchor,
        }),
      );
      for (const prop of scenario.leadProps) {
        await faceAndInteractDismissingTriggers(
          controller,
          prop.interactionId,
        );
        const state = controller.store.getState();
        expect(state.error).toBeNull();
        expect(state.save?.flags).toContain(prop.worldFlag);
        await closeDialogue(controller);
      }
      const state = controller.store.getState();
      expect(state.save?.quests[scenario.questId]).toEqual({
        status: 'active',
        beatId: scenario.secondBeat,
      });
      controller.dispose();
    }, 180000);
  }
});

describe('Gen VII-A ordered trials through production interactions', () => {
  for (const trial of TRIAL_RUNTIME) {
    it(`runs ${trial.species} ${trial.beatId} in order, resets an out-of-turn step, and advances to ${trial.nextBeat}`, async () => {
      const { controller } = await openJourney(
        seededSave({
          questId: trial.questId,
          beatId: trial.beatId,
          flags: [...trial.presetFlags],
          location: trial.location,
        }),
      );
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

      for (const step of trial.steps) {
        await faceAndInteractDismissingTriggers(controller, step.interactionId);
        state = controller.store.getState();
        expect(state.error).toBeNull();
        expect(state.save?.flags).toContain(step.heldFlag);
        expect(state.dialogue?.variantId).toBe('held');
        await closeDialogue(controller);
      }
      state = controller.store.getState();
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
      }
      controller.dispose();
    }, 180000);
  }

  it('reads the Drowned Bell stem-rings through the production interactions', async () => {
    const { controller } = await openJourney(
      seededSave({
        questId: LELE,
        beatId: 'three-bell-stems',
        flags: [],
        location: {
          zoneId: 'mirewood',
          subAreaId: 'drowned-bell',
          anchorId: 'at-24-14',
        },
      }),
    );
    for (const [interactionId, flag] of [
      ['tapu-lele-stem-ring-one', 'world.tapu-lele.stem-ring-one-read'],
      ['tapu-lele-stem-ring-two', 'world.tapu-lele.stem-ring-two-read'],
      ['tapu-lele-stem-ring-three', 'world.tapu-lele.stem-ring-three-read'],
    ] as const) {
      await faceAndInteractDismissingTriggers(controller, interactionId);
      const state = controller.store.getState();
      expect(state.error).toBeNull();
      expect(state.save?.flags).toContain(flag);
      await closeDialogue(controller);
    }
    const state = controller.store.getState();
    expect(state.save?.quests[LELE]).toEqual({
      status: 'active',
      beatId: 'three-bell-stems',
    });
    controller.dispose();
  }, 180000);
});

describe('Gen VII-A capture and retry through production content', () => {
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
      expect(
        slotFor(state.save!, scenario.species),
      ).toMatchObject({ state: 'acquired', ownerInstanceId: caught?.id });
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

describe('Gen VII-A Silvally dual route', () => {
  it('lets evolution fill the unique slot and completes the Silvally quest against the owned instance', async () => {
    const start = replaceSaveBody(FIXTURE, {
      location: {
        zoneId: 'deepreach',
        subAreaId: 'underthroat',
        anchorId: 'at-27-23',
      },
      quests: {},
      flags: [],
    });
    const typeNull = acquire(
      start,
      { kind: 'capture', instance: productionInstance('type-null', 'type-null-owner') },
      game,
    );
    if (!typeNull.ok) throw new Error(`Type: Null acquisition failed: ${typeNull.reason}`);
    const friendly = withInstanceFriendship(
      typeNull.snapshot,
      'type-null-owner',
      160,
    );
    const evolved = acquire(
      friendly,
      {
        kind: 'evolution',
        instanceId: 'type-null-owner',
        outcomeId: 'evo-silvally',
      },
      game,
    );
    if (!evolved.ok) throw new Error(`Silvally evolution failed: ${evolved.reason}`);
    const evolvedSnapshot = evolved.snapshot;
    expect(slotFor(evolvedSnapshot, 'type-null')).toMatchObject({
      state: 'acquired',
      ownerInstanceId: 'type-null-owner',
    });
    expect(slotFor(evolvedSnapshot, 'silvally')).toMatchObject({
      state: 'acquired',
      ownerInstanceId: 'type-null-owner',
    });
    expect(instancesOf(evolvedSnapshot, 'silvally')).toHaveLength(1);
    expect(instancesOf(evolvedSnapshot, 'type-null')).toHaveLength(0);

    const room = await world.loadMap('underthroat-beast-killer-station');
    const atFinal = replaceSaveBody(evolvedSnapshot, {
      quests: {
        [SILVALLY]: { status: 'active', beatId: 'underthroat-station' },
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
        zoneId: 'deepreach',
        subAreaId: 'underthroat',
        anchorId: 'at-27-23',
      },
      quests: {
        [SILVALLY]: { status: 'active', beatId: 'memory-cradle' },
      },
      flags: [
        ...evolvedSnapshot.flags,
        'legendary.silvally.crest-first-held',
        'legendary.silvally.crest-second-held',
      ],
      bag: {
        items: [{ itemId: 'master-ball', quantity: 1 }],
        keyItems: [],
        tms: [],
      },
    });
    const { controller } = await openJourney(seeded);
    await faceAndInteractDismissingTriggers(
      controller,
      'silvally-memory-cradle-third',
    );
    const state = controller.store.getState();
    expect(state.error).toBeNull();
    expect(state.save?.quests[SILVALLY]).toEqual({
      status: 'complete',
      beatId: 'underthroat-station',
    });
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'legendary.silvally.crest-third-held',
        'legendary.silvally.rks-awake',
        'legendary.silvally.station-open',
        'legendary.silvally.rks-light-wakes',
        'legendary.silvally.deep-stair-open',
      ]),
    );
    expect(state.dialogue?.variantId).toBe('owned');
    expect(instancesOf(state.save!, 'silvally')).toHaveLength(1);
    expect(instancesOf(state.save!, 'silvally')[0]?.id).toBe('type-null-owner');
    expect(instancesOf(state.save!, 'type-null')).toHaveLength(0);
    expect(slotFor(state.save!, 'silvally')).toMatchObject({
      state: 'acquired',
      ownerInstanceId: 'type-null-owner',
    });
    expect(validateSaveSnapshot(state.save!, content.facts)).toEqual([]);
    await closeDialogue(controller);
    controller.dispose();
  }, 180000);

  it('refuses the Type: Null evolution once the Silvally quest has captured its slot', () => {
    const start = replaceSaveBody(FIXTURE, {
      location: {
        zoneId: 'deepreach',
        subAreaId: 'underthroat',
        anchorId: 'at-27-23',
      },
      quests: {},
      flags: [],
    });
    const typeNull = acquire(
      start,
      { kind: 'capture', instance: productionInstance('type-null', 'type-null-owner') },
      game,
    );
    if (!typeNull.ok) throw new Error(`Type: Null acquisition failed: ${typeNull.reason}`);
    const friendly = withInstanceFriendship(
      typeNull.snapshot,
      'type-null-owner',
      160,
    );
    const silvally = acquire(
      friendly,
      {
        kind: 'capture',
        instance: productionInstance('silvally', 'silvally-owner', { level: 64 }),
      },
      game,
    );
    if (!silvally.ok) throw new Error(`Silvally acquisition failed: ${silvally.reason}`);
    expect(slotFor(silvally.snapshot, 'silvally')).toMatchObject({
      state: 'acquired',
      ownerInstanceId: 'silvally-owner',
    });
    const refused = acquire(
      silvally.snapshot,
      {
        kind: 'evolution',
        instanceId: 'type-null-owner',
        outcomeId: 'evo-silvally',
      },
      game,
    );
    expect(refused).toMatchObject({ ok: false, reason: 'unique-slot-filled' });
    expect(instancesOf(silvally.snapshot, 'type-null')).toHaveLength(1);
    expect(instancesOf(silvally.snapshot, 'silvally')).toHaveLength(1);
  });
});
