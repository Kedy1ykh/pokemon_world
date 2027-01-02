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
}, 180000);

afterAll(cleanupTempDirs);

const until = (predicate: () => boolean): Promise<void> =>
  waitUntil(predicate, 'The expected Gen III-A state was not reached.');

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
  readonly worldChangeAtFinal: boolean;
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
  readonly ordered: {
    readonly handlerId: string;
    readonly interactionIds: readonly string[];
    readonly heldFlags: readonly string[];
    readonly resetFlags: readonly string[];
    readonly resetAll: boolean;
    readonly firstRuntime: {
      readonly zoneId: string;
      readonly subAreaId: string;
      readonly anchorId: string;
      readonly objectId: string;
      readonly beatId: string;
      readonly heldFlag: string;
    };
  };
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
    questId: 'legendary.regirock',
    speciesId: 'regirock',
    title: 'The Tomb That Sheds Stones',
    lairId: 'sun-tombs-lair',
    level: 26,
    roomId: 'sun-tombs-stonewrought-chamber',
    roomPrefix: 'stonewrought-chamber',
    zoneId: 'sunscar',
    fieldMap: 'sun-tombs',
    openFlag: 'legendary.regirock.seal-released',
    worldChangeFlag: 'legendary.regirock.tomb-settled',
    worldChangeAtFinal: true,
    discoveryId: 'regirock-stone-stanza',
    beatIds: [
      'tomb-that-sheds-stones',
      'three-borrowed-stones',
      'stonewrought-body',
      'testament-read',
      'stonewrought-chamber',
    ],
    beatRoles: ['lead', 'trial', 'trial', 'trial', 'confrontation'],
    signatureBeatId: 'stonewrought-body',
    signatureId: 'legendary.regirock.stonewrought-body',
    leadWorldFlags: [
      'world.regirock.tomb-keeper-heard',
      'world.regirock.lintel-read',
      'world.regirock.plinth-read',
    ],
    progression: [
      {
        addFlags: [
          'world.regirock.tomb-keeper-heard',
          'world.regirock.lintel-read',
          'world.regirock.plinth-read',
        ],
        expectBeat: 'three-borrowed-stones',
        expectFlags: [],
      },
      {
        addFlags: [
          'legendary.regirock.stone-one',
          'legendary.regirock.stone-two',
          'legendary.regirock.stone-three',
        ],
        expectBeat: 'stonewrought-body',
        expectFlags: ['legendary.regirock.plinth-ready'],
      },
      {
        addFlags: [
          'legendary.regirock.base-held',
          'legendary.regirock.torso-held',
          'legendary.regirock.crown-held',
        ],
        expectBeat: 'testament-read',
        expectFlags: [
          'legendary.regirock.body-assembled',
          'legendary.regirock.shrine-awakened',
        ],
      },
      {
        addFlags: ['legendary.regirock.testament-read'],
        expectBeat: 'stonewrought-chamber',
        expectFlags: [
          'legendary.regirock.seal-released',
          'discovery.regirock-stone-stanza',
        ],
      },
    ],
    finalBeatId: 'stonewrought-chamber',
    finalTrialFlags: [
      'legendary.regirock.stone-one',
      'legendary.regirock.stone-two',
      'legendary.regirock.stone-three',
      'legendary.regirock.plinth-ready',
      'legendary.regirock.base-held',
      'legendary.regirock.torso-held',
      'legendary.regirock.crown-held',
      'legendary.regirock.body-assembled',
      'legendary.regirock.shrine-awakened',
      'legendary.regirock.testament-read',
      'legendary.regirock.seal-released',
    ],
    ordered: {
      handlerId: 'legendary.regirock.stonewrought-body',
      interactionIds: [
        'regirock-socket-base',
        'regirock-socket-torso',
        'regirock-socket-crown',
      ],
      heldFlags: [
        'legendary.regirock.base-held',
        'legendary.regirock.torso-held',
        'legendary.regirock.crown-held',
      ],
      resetFlags: [
        'legendary.regirock.base-unheld',
        'legendary.regirock.torso-unheld',
        'legendary.regirock.crown-unheld',
      ],
      resetAll: false,
      firstRuntime: {
        zoneId: 'sunscar',
        subAreaId: 'sun-tombs',
        anchorId: 'sun-tombs-start',
        objectId: 'sun-tombs-socket-base',
        beatId: 'stonewrought-body',
        heldFlag: 'legendary.regirock.base-held',
      },
    },
    flagSteps: [
      {
        handlerId: 'legendary.regirock.three-borrowed-stones',
        steps: [
          {
            interactionId: 'regirock-borrowed-stone-one',
            flag: 'legendary.regirock.stone-one',
          },
          {
            interactionId: 'regirock-borrowed-stone-two',
            flag: 'legendary.regirock.stone-two',
          },
          {
            interactionId: 'regirock-borrowed-stone-three',
            flag: 'legendary.regirock.stone-three',
          },
        ],
      },
      {
        handlerId: 'legendary.regirock.testament-read',
        steps: [
          {
            interactionId: 'regirock-testament-read',
            flag: 'legendary.regirock.testament-read',
          },
        ],
      },
    ],
    handlerDecls: [
      {
        id: 'legendary.regirock.three-borrowed-stones',
        effectKinds: ['setFlag'],
        flags: [
          'legendary.regirock.stone-one',
          'legendary.regirock.stone-two',
          'legendary.regirock.stone-three',
        ],
      },
      {
        id: 'legendary.regirock.stonewrought-body',
        effectKinds: ['choose'],
        flags: [
          'legendary.regirock.base-held',
          'legendary.regirock.base-unheld',
          'legendary.regirock.torso-held',
          'legendary.regirock.torso-unheld',
          'legendary.regirock.crown-held',
          'legendary.regirock.crown-unheld',
        ],
      },
      {
        id: 'legendary.regirock.testament-read',
        effectKinds: ['setFlag'],
        flags: ['legendary.regirock.testament-read'],
      },
    ],
    trialObjects: [
      { mapId: 'oasis-town', objectIds: ['sunscar-tomb-keeper'] },
      {
        mapId: 'sun-tombs',
        objectIds: [
          'sun-tombs-fallen-lintel',
          'sun-tombs-empty-plinth',
          'sun-tombs-borrowed-stone-one',
          'sun-tombs-borrowed-stone-two',
          'sun-tombs-borrowed-stone-three',
          'sun-tombs-socket-base',
          'sun-tombs-socket-torso',
          'sun-tombs-socket-crown',
        ],
      },
      { mapId: 'written-stair', objectIds: ['written-stair-regirock-stanza'] },
    ],
    entranceApproach: { tileX: 17, tileY: 13, direction: 'left' },
    fieldEntranceId: 'sun-tombs-stonewrought-chamber-entrance',
    fieldReturnAnchor: 'sun-tombs-stonewrought-chamber-exit',
  },
  {
    questId: 'legendary.regice',
    speciesId: 'regice',
    title: 'The Melting Relic',
    lairId: 'ice-caves-lair',
    level: 36,
    roomId: 'ice-caves-everlasting-heart',
    roomPrefix: 'everlasting-heart',
    zoneId: 'frostveil',
    fieldMap: 'ice-caves',
    openFlag: 'legendary.regice.seal-released',
    worldChangeFlag: 'legendary.regice.glacier-refrozen',
    worldChangeAtFinal: true,
    discoveryId: 'regice-ice-stanza',
    beatIds: [
      'melting-relic',
      'three-melt-veins',
      'everlasting-ice',
      'testament-read',
      'everlasting-heart',
    ],
    beatRoles: ['lead', 'trial', 'trial', 'trial', 'confrontation'],
    signatureBeatId: 'everlasting-ice',
    signatureId: 'legendary.regice.everlasting-ice',
    leadWorldFlags: [
      'world.regice.keeper-heard',
      'world.regice.glacier-read',
      'world.regice.relic-read',
    ],
    progression: [
      {
        addFlags: [
          'world.regice.keeper-heard',
          'world.regice.glacier-read',
          'world.regice.relic-read',
        ],
        expectBeat: 'three-melt-veins',
        expectFlags: [],
      },
      {
        addFlags: [
          'legendary.regice.vein-one',
          'legendary.regice.vein-two',
          'legendary.regice.vein-three',
        ],
        expectBeat: 'everlasting-ice',
        expectFlags: ['legendary.regice.veins-read'],
      },
      {
        addFlags: [
          'legendary.regice.channel-one-held',
          'legendary.regice.channel-two-held',
          'legendary.regice.channel-three-held',
          'legendary.regice.heart-refrozen',
        ],
        expectBeat: 'testament-read',
        expectFlags: [
          'legendary.regice.vent-bound',
          'legendary.regice.shrine-awakened',
        ],
      },
      {
        addFlags: ['legendary.regice.testament-read'],
        expectBeat: 'everlasting-heart',
        expectFlags: [
          'legendary.regice.seal-released',
          'discovery.regice-ice-stanza',
        ],
      },
    ],
    finalBeatId: 'everlasting-heart',
    finalTrialFlags: [
      'legendary.regice.vein-one',
      'legendary.regice.vein-two',
      'legendary.regice.vein-three',
      'legendary.regice.veins-read',
      'legendary.regice.channel-one-held',
      'legendary.regice.channel-two-held',
      'legendary.regice.channel-three-held',
      'legendary.regice.heart-refrozen',
      'legendary.regice.vent-bound',
      'legendary.regice.shrine-awakened',
      'legendary.regice.testament-read',
      'legendary.regice.seal-released',
    ],
    ordered: {
      handlerId: 'legendary.regice.everlasting-ice',
      interactionIds: [
        'regice-outflow-channel-one',
        'regice-outflow-channel-two',
        'regice-outflow-channel-three',
      ],
      heldFlags: [
        'legendary.regice.channel-one-held',
        'legendary.regice.channel-two-held',
        'legendary.regice.channel-three-held',
      ],
      resetFlags: [
        'legendary.regice.channel-one-unheld',
        'legendary.regice.channel-two-unheld',
        'legendary.regice.channel-three-unheld',
      ],
      resetAll: false,
      firstRuntime: {
        zoneId: 'frostveil',
        subAreaId: 'ice-caves',
        anchorId: 'ice-caves-start',
        objectId: 'ice-caves-outflow-channel-one',
        beatId: 'everlasting-ice',
        heldFlag: 'legendary.regice.channel-one-held',
      },
    },
    flagSteps: [
      {
        handlerId: 'legendary.regice.three-melt-veins',
        steps: [
          {
            interactionId: 'regice-melt-vein-one',
            flag: 'legendary.regice.vein-one',
          },
          {
            interactionId: 'regice-melt-vein-two',
            flag: 'legendary.regice.vein-two',
          },
          {
            interactionId: 'regice-melt-vein-three',
            flag: 'legendary.regice.vein-three',
          },
        ],
      },
      {
        handlerId: 'legendary.regice.cold-socket',
        steps: [
          {
            interactionId: 'regice-cold-socket',
            flag: 'legendary.regice.heart-refrozen',
          },
        ],
      },
      {
        handlerId: 'legendary.regice.testament-read',
        steps: [
          {
            interactionId: 'regice-testament-read',
            flag: 'legendary.regice.testament-read',
          },
        ],
      },
    ],
    handlerDecls: [
      {
        id: 'legendary.regice.three-melt-veins',
        effectKinds: ['setFlag'],
        flags: [
          'legendary.regice.vein-one',
          'legendary.regice.vein-two',
          'legendary.regice.vein-three',
        ],
      },
      {
        id: 'legendary.regice.everlasting-ice',
        effectKinds: ['choose'],
        flags: [
          'legendary.regice.channel-one-held',
          'legendary.regice.channel-one-unheld',
          'legendary.regice.channel-two-held',
          'legendary.regice.channel-two-unheld',
          'legendary.regice.channel-three-held',
          'legendary.regice.channel-three-unheld',
        ],
      },
      {
        id: 'legendary.regice.cold-socket',
        effectKinds: ['setFlag'],
        flags: ['legendary.regice.heart-refrozen'],
      },
      {
        id: 'legendary.regice.testament-read',
        effectKinds: ['setFlag'],
        flags: ['legendary.regice.testament-read'],
      },
    ],
    trialObjects: [
      {
        mapId: 'ice-fishing-town',
        objectIds: [
          'ice-fishing-town-glacier-face',
          'ice-fishing-town-festival-shrine',
          'ice-fishing-town-frost-cradle',
        ],
      },
      {
        mapId: 'ice-caves',
        objectIds: [
          'ice-caves-melt-vein-one',
          'ice-caves-melt-vein-two',
          'ice-caves-melt-vein-three',
          'ice-caves-outflow-channel-one',
          'ice-caves-outflow-channel-two',
          'ice-caves-outflow-channel-three',
          'ice-caves-cold-socket',
        ],
      },
      { mapId: 'written-stair', objectIds: ['written-stair-regice-stanza'] },
    ],
    entranceApproach: { tileX: 35, tileY: 6, direction: 'left' },
    fieldEntranceId: 'ice-caves-everlasting-heart-entrance',
    fieldReturnAnchor: 'ice-caves-everlasting-heart-exit',
  },
  {
    questId: 'legendary.registeel',
    speciesId: 'registeel',
    title: 'The Drill That Broke',
    lairId: 'spoil-mines-lair',
    level: 22,
    roomId: 'spoil-mines-unbroken-chamber',
    roomPrefix: 'unbroken-chamber',
    zoneId: 'cinderworks',
    fieldMap: 'spoil-mines',
    openFlag: 'legendary.registeel.seal-released',
    worldChangeFlag: 'legendary.registeel.shaft-secured',
    worldChangeAtFinal: true,
    discoveryId: 'registeel-iron-stanza',
    beatIds: [
      'drill-that-broke',
      'ringing-shaft',
      'ringing-hammers',
      'testament-read',
      'unbroken-chamber',
    ],
    beatRoles: ['lead', 'trial', 'trial', 'trial', 'confrontation'],
    signatureBeatId: 'ringing-hammers',
    signatureId: 'legendary.registeel.ringing-hammers',
    leadWorldFlags: [
      'world.registeel.forge-master-heard',
      'world.registeel.drill-read',
      'world.registeel.plate-read',
    ],
    progression: [
      {
        addFlags: [
          'world.registeel.forge-master-heard',
          'world.registeel.drill-read',
          'world.registeel.plate-read',
        ],
        expectBeat: 'ringing-shaft',
        expectFlags: [],
      },
      {
        addFlags: [
          'legendary.registeel.timbers-braced',
          'legendary.registeel.rubble-cleared',
          'legendary.registeel.miners-freed',
        ],
        expectBeat: 'ringing-hammers',
        expectFlags: [
          'legendary.registeel.shaft-cleared',
          'legendary.registeel.plates-found',
        ],
      },
      {
        addFlags: [
          'legendary.registeel.plate-one-held',
          'legendary.registeel.plate-two-held',
          'legendary.registeel.plate-three-held',
        ],
        expectBeat: 'testament-read',
        expectFlags: [
          'legendary.registeel.plates-rung',
          'legendary.registeel.shaft-held',
          'legendary.registeel.shrine-awakened',
        ],
      },
      {
        addFlags: ['legendary.registeel.testament-read'],
        expectBeat: 'unbroken-chamber',
        expectFlags: [
          'legendary.registeel.seal-released',
          'discovery.registeel-iron-stanza',
        ],
      },
    ],
    finalBeatId: 'unbroken-chamber',
    finalTrialFlags: [
      'legendary.registeel.timbers-braced',
      'legendary.registeel.rubble-cleared',
      'legendary.registeel.miners-freed',
      'legendary.registeel.shaft-cleared',
      'legendary.registeel.plates-found',
      'legendary.registeel.plate-one-held',
      'legendary.registeel.plate-two-held',
      'legendary.registeel.plate-three-held',
      'legendary.registeel.plates-rung',
      'legendary.registeel.shaft-held',
      'legendary.registeel.shrine-awakened',
      'legendary.registeel.testament-read',
      'legendary.registeel.seal-released',
    ],
    ordered: {
      handlerId: 'legendary.registeel.ringing-hammers',
      interactionIds: [
        'registeel-plate-one',
        'registeel-plate-two',
        'registeel-plate-three',
      ],
      heldFlags: [
        'legendary.registeel.plate-one-held',
        'legendary.registeel.plate-two-held',
        'legendary.registeel.plate-three-held',
      ],
      resetFlags: [
        'legendary.registeel.plate-one-unheld',
        'legendary.registeel.plate-two-unheld',
        'legendary.registeel.plate-three-unheld',
      ],
      resetAll: true,
      firstRuntime: {
        zoneId: 'cinderworks',
        subAreaId: 'spoil-mines',
        anchorId: 'spoil-mines-start',
        objectId: 'spoil-mines-plate-one',
        beatId: 'ringing-hammers',
        heldFlag: 'legendary.registeel.plate-one-held',
      },
    },
    flagSteps: [
      {
        handlerId: 'legendary.registeel.ringing-shaft',
        steps: [
          {
            interactionId: 'registeel-brace-timbers',
            flag: 'legendary.registeel.timbers-braced',
          },
          {
            interactionId: 'registeel-clear-rubble',
            flag: 'legendary.registeel.rubble-cleared',
          },
          {
            interactionId: 'registeel-free-miners',
            flag: 'legendary.registeel.miners-freed',
          },
        ],
      },
      {
        handlerId: 'legendary.registeel.testament-read',
        steps: [
          {
            interactionId: 'registeel-testament-read',
            flag: 'legendary.registeel.testament-read',
          },
        ],
      },
    ],
    handlerDecls: [
      {
        id: 'legendary.registeel.ringing-shaft',
        effectKinds: ['setFlag'],
        flags: [
          'legendary.registeel.timbers-braced',
          'legendary.registeel.rubble-cleared',
          'legendary.registeel.miners-freed',
        ],
      },
      {
        id: 'legendary.registeel.ringing-hammers',
        effectKinds: ['choose'],
        flags: [
          'legendary.registeel.plate-one-held',
          'legendary.registeel.plate-one-unheld',
          'legendary.registeel.plate-two-held',
          'legendary.registeel.plate-two-unheld',
          'legendary.registeel.plate-three-held',
          'legendary.registeel.plate-three-unheld',
        ],
      },
      {
        id: 'legendary.registeel.testament-read',
        effectKinds: ['setFlag'],
        flags: ['legendary.registeel.testament-read'],
      },
    ],
    trialObjects: [
      {
        mapId: 'spoil-mines',
        objectIds: [
          'spoil-mines-snapped-drill',
          'spoil-mines-script-plate',
          'spoil-mines-brace-timbers',
          'spoil-mines-clear-rubble',
          'spoil-mines-trapped-miners',
          'spoil-mines-plate-one',
          'spoil-mines-plate-two',
          'spoil-mines-plate-three',
        ],
      },
      { mapId: 'written-stair', objectIds: ['written-stair-registeel-stanza'] },
    ],
    entranceApproach: { tileX: 11, tileY: 7, direction: 'left' },
    fieldEntranceId: 'spoil-mines-unbroken-chamber-entrance',
    fieldReturnAnchor: 'spoil-mines-unbroken-chamber-exit',
  },
  {
    questId: 'legendary.latias',
    speciesId: 'latias',
    title: 'The Masked Girl at the Docks',
    lairId: 'drowned-tier-lair',
    level: 18,
    roomId: 'sewers-works-drowned-roost',
    roomPrefix: 'drowned-roost',
    zoneId: 'harborline',
    fieldMap: 'sewers-works',
    openFlag: 'legendary.latias.roost-open',
    worldChangeFlag: 'legendary.latias.collector-exposed',
    worldChangeAtFinal: false,
    discoveryId: 'latias-freely-given-down',
    beatIds: [
      'masked-girl-at-the-docks',
      'collectors-net',
      'freely-given-down',
      'drowned-roost',
    ],
    beatRoles: ['lead', 'trial', 'trial', 'confrontation'],
    signatureBeatId: 'freely-given-down',
    signatureId: 'legendary.latias.freely-given-down',
    leadWorldFlags: [
      'world.latias.harbor-warden-heard',
      'world.latias.rail-read',
      'world.latias.grate-read',
    ],
    progression: [
      {
        addFlags: [
          'world.latias.harbor-warden-heard',
          'world.latias.rail-read',
          'world.latias.grate-read',
        ],
        expectBeat: 'collectors-net',
        expectFlags: [],
      },
      {
        addFlags: [
          'legendary.latias.weights-freed',
          'legendary.latias.pokemon-freed',
        ],
        expectBeat: 'freely-given-down',
        expectFlags: [
          'legendary.latias.trust-earned',
          'legendary.latias.down-obtained',
          'legendary.latias.collector-exposed',
          'discovery.latias-freely-given-down',
        ],
      },
      {
        addFlags: [
          'legendary.latias.step-one-held',
          'legendary.latias.step-two-held',
          'legendary.latias.step-three-held',
        ],
        expectBeat: 'drowned-roost',
        expectFlags: [
          'legendary.latias.path-walked',
          'legendary.latias.roost-open',
        ],
      },
    ],
    finalBeatId: 'drowned-roost',
    finalTrialFlags: [
      'legendary.latias.weights-freed',
      'legendary.latias.pokemon-freed',
      'legendary.latias.trust-earned',
      'legendary.latias.down-obtained',
      'legendary.latias.collector-exposed',
      'legendary.latias.step-one-held',
      'legendary.latias.step-two-held',
      'legendary.latias.step-three-held',
      'legendary.latias.path-walked',
      'legendary.latias.roost-open',
    ],
    ordered: {
      handlerId: 'legendary.latias.freely-given-down',
      interactionIds: [
        'latias-light-step-one',
        'latias-light-step-two',
        'latias-light-step-three',
      ],
      heldFlags: [
        'legendary.latias.step-one-held',
        'legendary.latias.step-two-held',
        'legendary.latias.step-three-held',
      ],
      resetFlags: [
        'legendary.latias.step-one-unheld',
        'legendary.latias.step-two-unheld',
        'legendary.latias.step-three-unheld',
      ],
      resetAll: false,
      firstRuntime: {
        zoneId: 'harborline',
        subAreaId: 'sewers-works',
        anchorId: 'sewers-works-start',
        objectId: 'sewers-works-light-step-one',
        beatId: 'freely-given-down',
        heldFlag: 'legendary.latias.step-one-held',
      },
    },
    flagSteps: [
      {
        handlerId: 'legendary.latias.collectors-net',
        steps: [
          {
            interactionId: 'latias-net-weights',
            flag: 'legendary.latias.weights-freed',
          },
          {
            interactionId: 'latias-net-pokemon',
            flag: 'legendary.latias.pokemon-freed',
          },
        ],
      },
    ],
    handlerDecls: [
      {
        id: 'legendary.latias.collectors-net',
        effectKinds: ['setFlag'],
        flags: [
          'legendary.latias.weights-freed',
          'legendary.latias.pokemon-freed',
        ],
      },
      {
        id: 'legendary.latias.freely-given-down',
        effectKinds: ['choose'],
        flags: [
          'legendary.latias.step-one-held',
          'legendary.latias.step-one-unheld',
          'legendary.latias.step-two-held',
          'legendary.latias.step-two-unheld',
          'legendary.latias.step-three-held',
          'legendary.latias.step-three-unheld',
        ],
      },
    ],
    trialObjects: [
      { mapId: 'market-port', objectIds: ['harbor-warden'] },
      {
        mapId: 'market-port',
        objectIds: [
          'market-port-torn-net',
          'market-port-net-weights',
          'market-port-net-pokemon',
        ],
      },
      {
        mapId: 'sewers-works',
        objectIds: [
          'sewers-works-drowned-grate',
          'sewers-works-light-step-one',
          'sewers-works-light-step-two',
          'sewers-works-light-step-three',
        ],
      },
    ],
    entranceApproach: { tileX: 35, tileY: 21, direction: 'left' },
    fieldEntranceId: 'sewers-works-drowned-roost-entrance',
    fieldReturnAnchor: 'sewers-works-drowned-roost-exit',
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

describe('Gen III-A authored quest records', () => {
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
          ...(species.worldChangeAtFinal
            ? [{ setFlag: species.worldChangeFlag }]
            : []),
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

  it('uses globally unique signature ids and the accepted Giant Testament and Eon lairs', () => {
    const signatures = SPECIES.map((species) => species.signatureId);
    expect(new Set(signatures).size).toBe(signatures.length);
    expect(new Set(SPECIES.map((species) => species.roomId)).size).toBe(
      SPECIES.length,
    );
    expect(SPECIES.map((species) => species.lairId)).toEqual([
      'sun-tombs-lair',
      'ice-caves-lair',
      'spoil-mines-lair',
      'drowned-tier-lair',
    ]);
  });

  it('reuses the existing supporting-cast talk interactions for shared roles without adding a shadowing interact', () => {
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
            effects?: { discoverQuest?: string }[];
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
    // Shared supporting-cast roles keep exactly their original interactions;
    // the lead discovery/flag effects are added to the existing talk
    // interaction rather than to a new interaction that could sort first and
    // shadow the story-return/base dialogue. Quill (the dig-camp epigrapher)
    // is not given a new interact at all.
    expect(targeting('pell')).toEqual([
      'pell-festival-lantern',
      'pell-talk',
    ]);
    expect(targeting('gorse')).toEqual(['gorse-fit-joint', 'gorse-talk']);
    expect(targeting('quill')).toEqual([
      'quill-fair-copy-return',
      'quill-talk',
    ]);
    const gorseTalk = interactions.find(
      (interaction) => interaction.id === 'gorse-talk',
    )!;
    expect(gorseTalk.effects).toEqual(
      expect.arrayContaining([
        { discoverQuest: 'legendary.terrakion' },
        { discoverQuest: 'legendary.registeel' },
      ]),
    );
    const pellTalk = interactions.find(
      (interaction) => interaction.id === 'pell-talk',
    )!;
    expect(pellTalk.effects).toEqual(
      expect.arrayContaining([{ discoverQuest: 'legendary.regice' }]),
    );
  });

  it('wires the shared Testament Chamber and the cold-socket final plug through the authored content', () => {
    const interactionsDir = path.join(repoRoot, 'content/quests/interactions');
    const readInteraction = (id: string) =>
      JSON.parse(
        readFileSync(path.join(interactionsDir, `${id}.json`), 'utf8'),
      ) as {
        target: unknown;
        condition: unknown;
        handlerId?: string;
      };
    for (const [questId, speciesId] of [
      ['legendary.regirock', 'regirock'],
      ['legendary.regice', 'regice'],
      ['legendary.registeel', 'registeel'],
    ] as const) {
      const interaction = readInteraction(`${speciesId}-testament-read`);
      expect(interaction.target).toEqual({
        kind: 'object',
        objectId: `written-stair-${speciesId}-stanza`,
        site: { zoneId: 'wayfarer', subAreaId: 'written-stair' },
      });
      expect(interaction.condition).toEqual({
        questStatus: questId,
        status: 'active',
        beatId: 'testament-read',
      });
      expect(interaction.handlerId).toBe(`${questId}.testament-read`);
    }
    // Regice's cold-socket is the final plug: it only opens once the three
    // outflow channels are frozen in the script's order.
    const coldSocket = readInteraction('regice-cold-socket');
    expect(coldSocket.condition).toEqual({
      all: [
        {
          questStatus: 'legendary.regice',
          status: 'active',
          beatId: 'everlasting-ice',
        },
        {
          countAtLeast: {
            flags: [
              'legendary.regice.channel-one-held',
              'legendary.regice.channel-two-held',
              'legendary.regice.channel-three-held',
            ],
            n: 3,
          },
        },
      ],
    });
  });
});

/* ------------------------------------------------------------------ */
/* Handlers and flags                                                 */
/* ------------------------------------------------------------------ */

describe('Gen III-A trial handlers', () => {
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

    it(`${species.speciesId} holds its ordered trial only in the authored order`, () => {
      const ordered = species.ordered;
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
        // The iron giant's wrong strike resets the plates, so every held
        // plate is cleared alongside the attempted one.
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
    });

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

    it(`${species.speciesId} rejects a handler invocation from another quest scope`, () => {
      const ordered = species.ordered;
      expect(
        trialResult(
          ordered.handlerId,
          'side.orchard-second-harvest',
          [],
          ordered.interactionIds[0]!,
        ),
      ).toMatchObject({ ok: false, reason: 'scope-mismatch' });
    });

    it(`${species.speciesId} declares an exclusive group for every ordered step`, () => {
      const ordered = species.ordered;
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
});

describe('Gen III-A beat progression', () => {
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

describe('Gen III-A confrontation rooms and lair wiring', () => {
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

describe('Gen III-A runtime trials and capture', () => {
  for (const species of SPECIES) {
    it(`${species.speciesId} runs its first ordered trial step through the production interaction and autosaves`, async () => {
      const runtime = species.ordered.firstRuntime;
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

describe('Gen III-A validator mutations', () => {
  it('emits QST-UNIQUE when Regirock drops acquireUnique', () => {
    const contentDir = copyProductionContent();
    editJson(questPath(contentDir, 'legendary.regirock'), (value) => {
      value.beats[4].effects = value.beats[4].effects.filter(
        (effect: any) => effect.acquireUnique === undefined,
      );
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-UNIQUE',
      'quests/legendary.regirock.json.beats[4].effects',
    );
  });

  it('emits QST-UNIQUE when Regice drifts from the Ice Caves level band', () => {
    const contentDir = copyProductionContent();
    editJson(questPath(contentDir, 'legendary.regice'), (value) => {
      value.uniqueEncounter.level = 35;
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-UNIQUE',
      'quests/legendary.regice.json.uniqueEncounter.level',
    );
  });

  it('emits QST-LEAD when Latias loses its environmental lead source', () => {
    const contentDir = copyProductionContent();
    editJson(interactionPath(contentDir, 'latias-rail-read'), (value) => {
      value.effects = value.effects.filter(
        (effect: any) => effect.discoverQuest === undefined,
      );
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-LEAD',
      'quests/legendary.latias.json.leads[1].source',
    );
  });

  it('emits QST-HANDLER for an unregistered Registeel trial handler', () => {
    const contentDir = copyProductionContent();
    editJson(interactionPath(contentDir, 'registeel-plate-one'), (value) => {
      value.handlerId = 'legendary.registeel.unknown';
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-HANDLER',
      'interactions/registeel-plate-one.json.handlerId',
    );
  });

  it('emits QST-FLAG when the Regirock stone handler stops producing its flags', () => {
    const contentDir = copyProductionContent();
    for (const interactionId of [
      'regirock-borrowed-stone-one',
      'regirock-borrowed-stone-two',
      'regirock-borrowed-stone-three',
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

  it('emits QST-GATE when Latias progression reads a badge', () => {
    const contentDir = copyProductionContent();
    editJson(questPath(contentDir, 'legendary.latias'), (value) => {
      value.beats[2].objectives[0].doneWhen = {
        all: [
          {
            countAtLeast: {
              flags: [
                'legendary.latias.step-one-held',
                'legendary.latias.step-two-held',
                'legendary.latias.step-three-held',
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
      'quests/legendary.latias.json.beats[2].objectives[0].doneWhen.all[1].badgeAtLeast',
    );
  });

  it('emits QST-HANDLER when a handler declares a write outside its flag owner scope', () => {
    const contentDir = copyProductionContent();
    editJson(flagsPath(contentDir), (value) => {
      const flag = value.flags.find(
        (entry: any) => entry.id === 'legendary.regice.channel-one-held',
      );
      flag.owner = 'world';
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-HANDLER',
      expect.stringContaining(
        'handlers.legendary.regice.everlasting-ice.allowedFlagWrites[0]',
      ),
    );
  });
});
