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
  type AcquisitionRequest,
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
  waitUntil(predicate, 'The expected Gen VIII-B state was not reached.');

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
    readonly startAnchorIds?: readonly string[];
  }[];
  readonly entranceApproach: {
    readonly tileX: number;
    readonly tileY: number;
    readonly direction: 'up' | 'down' | 'left' | 'right';
  };
  readonly fieldEntranceId: string;
  readonly fieldReturnAnchor: string;
  readonly discoveryId?: string;
  readonly stanzaRead?: {
    readonly interactionId: string;
    readonly objectId: string;
    readonly beatId: string;
    readonly readFlag: string;
    readonly sealFlag: string;
    readonly discoveryId: string;
    readonly flagsBefore: readonly string[];
  };
}

const URSHIFU_LEAD_FLAGS = [
  'world.urshifu.dojo-master-heard',
  'world.urshifu.rival-master-heard',
  'world.urshifu.challenge-board-read',
  'world.urshifu.claw-marks-read',
];
const URSHIFU_WATCH_HELD = [
  'legendary.urshifu.watch-post-one-held',
  'legendary.urshifu.watch-post-two-held',
  'legendary.urshifu.watch-post-three-held',
];
const URSHIFU_FORM_HELD = [
  'legendary.urshifu.form-advance-held',
  'legendary.urshifu.form-guard-held',
  'legendary.urshifu.form-strike-held',
];
const URSHIFU_CLIFF_HELD = [
  'legendary.urshifu.cliff-gate-one-held',
  'legendary.urshifu.cliff-gate-two-held',
  'legendary.urshifu.cliff-gate-three-held',
];
const ZARUDE_LEAD_FLAGS = [
  'world.zarude.orchard-keeper-heard',
  'world.zarude.blighted-grove-read',
  'world.zarude.vine-marks-read',
  'world.zarude.celebi-shrine-read',
];
const ZARUDE_STATION_HELD = [
  'mythical.zarude.vine-station-one-held',
  'mythical.zarude.vine-station-two-held',
  'mythical.zarude.vine-station-three-held',
];
const ZARUDE_BOUNDARY_HELD = [
  'mythical.zarude.boundary-stone-one-held',
  'mythical.zarude.boundary-stone-two-held',
  'mythical.zarude.boundary-stone-three-held',
];
const REGIELEKI_LEAD_FLAGS = [
  'world.regieleki.engineer-heard',
  'world.regieleki.drained-pylons-read',
  'world.regieleki.ring-marks-read',
  'world.regieleki.sealed-vault-read',
];
const REGIELEKI_PYLON_HELD = [
  'legendary.regieleki.pylon-one-held',
  'legendary.regieleki.pylon-two-held',
  'legendary.regieleki.pylon-three-held',
];
const REGIELEKI_RING_HELD = [
  'legendary.regieleki.ring-one-held',
  'legendary.regieleki.ring-two-held',
  'legendary.regieleki.ring-three-held',
];
const REGIDRAGO_LEAD_FLAGS = [
  'world.regidrago.fossil-apprentice-heard',
  'world.regidrago.head-core-read',
  'world.regidrago.drained-seams-read',
  'world.regidrago.dragon-script-read',
];
const REGIDRAGO_SEAM_HELD = [
  'legendary.regidrago.seam-one-held',
  'legendary.regidrago.seam-two-held',
  'legendary.regidrago.seam-three-held',
];
const REGIDRAGO_CRYSTAL_HELD = [
  'legendary.regidrago.crystal-one-held',
  'legendary.regidrago.crystal-two-held',
  'legendary.regidrago.crystal-three-held',
];

const REGIELEKI_STANZA_FLAGS = [
  ...REGIELEKI_LEAD_FLAGS,
  ...REGIELEKI_PYLON_HELD,
  ...REGIELEKI_RING_HELD,
  'legendary.regieleki.pylons-grounded',
  'legendary.regieleki.vault-current-steadied',
  'legendary.regieleki.ringed-vault-open',
  'legendary.regieleki.ringed-current',
  'legendary.regieleki.giant-awakened',
];
const REGIDRAGO_STANZA_FLAGS = [
  ...REGIDRAGO_LEAD_FLAGS,
  ...REGIDRAGO_SEAM_HELD,
  ...REGIDRAGO_CRYSTAL_HELD,
  'legendary.regidrago.crystals-gathered',
  'legendary.regidrago.crystal-order-learned',
  'legendary.regidrago.dragon-head-vault-open',
  'legendary.regidrago.unfinished-head',
  'legendary.regidrago.head-completed',
  'legendary.regidrago.giant-awakened',
];

const SPECIES: readonly SpeciesCase[] = [
  {
    questId: 'legendary.urshifu',
    speciesId: 'urshifu',
    title: "The Rival School's Claim",
    lairId: 'cloudspire-lair',
    level: 58,
    roomId: 'cloudspire-fists-aerie',
    roomPrefix: 'fists-aerie',
    zoneId: 'skyreach',
    fieldMap: 'cloudspire',
    openFlag: 'legendary.urshifu.fists-aerie-open',
    worldChangeFlag: 'legendary.urshifu.cloudspire-cliffs-clear',
    socialLeadInteractionId: 'kestrel-talk',
    environmentalLeadInteractionId: 'urshifu-challenge-board',
    beatIds: [
      'rival-schools-claim',
      'armors-purpose',
      'dojo-champion-form',
      'cliff-race',
      'fists-aerie',
    ],
    beatRoles: ['lead', 'trial', 'trial', 'trial', 'confrontation'],
    signatureBeatId: 'cliff-race',
    signatureId: 'legendary.urshifu.cliff-race',
    leadWorldFlags: URSHIFU_LEAD_FLAGS,
    progression: [
      {
        addFlags: URSHIFU_LEAD_FLAGS,
        expectBeat: 'armors-purpose',
        expectFlags: [],
      },
      {
        addFlags: URSHIFU_WATCH_HELD,
        expectBeat: 'dojo-champion-form',
        expectFlags: [
          'legendary.urshifu.watch-posts-answered',
          'legendary.urshifu.rival-school-yields',
          'legendary.urshifu.cloudspire-path-open',
        ],
      },
      {
        addFlags: URSHIFU_FORM_HELD,
        expectBeat: 'cliff-race',
        expectFlags: [
          'legendary.urshifu.champion-form-learned',
          'legendary.urshifu.cliff-path-open',
        ],
      },
      {
        addFlags: URSHIFU_CLIFF_HELD,
        expectBeat: 'fists-aerie',
        expectFlags: [
          'legendary.urshifu.cliff-race',
          'legendary.urshifu.urshifu-at-summit',
          'legendary.urshifu.fists-aerie-open',
        ],
      },
    ],
    finalBeatId: 'fists-aerie',
    finalTrialFlags: [
      ...URSHIFU_WATCH_HELD,
      ...URSHIFU_FORM_HELD,
      ...URSHIFU_CLIFF_HELD,
      'legendary.urshifu.watch-posts-answered',
      'legendary.urshifu.rival-school-yields',
      'legendary.urshifu.cloudspire-path-open',
      'legendary.urshifu.champion-form-learned',
      'legendary.urshifu.cliff-path-open',
      'legendary.urshifu.cliff-race',
      'legendary.urshifu.urshifu-at-summit',
      'legendary.urshifu.fists-aerie-open',
    ],
    ordered: [
      {
        handlerId: 'legendary.urshifu.armors-purpose',
        interactionIds: [
          'urshifu-watch-post-one',
          'urshifu-watch-post-two',
          'urshifu-watch-post-three',
        ],
        heldFlags: URSHIFU_WATCH_HELD,
        resetFlags: [
          'legendary.urshifu.watch-post-one-unheld',
          'legendary.urshifu.watch-post-two-unheld',
          'legendary.urshifu.watch-post-three-unheld',
        ],
        firstRuntime: {
          zoneId: 'spireward',
          subAreaId: 'pass',
          anchorId: 'pass-start',
          objectId: 'urshifu-watch-post-one',
          beatId: 'armors-purpose',
          heldFlag: 'legendary.urshifu.watch-post-one-held',
        },
      },
      {
        handlerId: 'legendary.urshifu.champion-form',
        interactionIds: [
          'urshifu-form-advance',
          'urshifu-form-guard',
          'urshifu-form-strike',
        ],
        heldFlags: URSHIFU_FORM_HELD,
        resetFlags: [
          'legendary.urshifu.form-advance-unheld',
          'legendary.urshifu.form-guard-unheld',
          'legendary.urshifu.form-strike-unheld',
        ],
        firstRuntime: {
          zoneId: 'spireward',
          subAreaId: 'pass',
          anchorId: 'pass-start',
          objectId: 'urshifu-form-advance',
          beatId: 'dojo-champion-form',
          heldFlag: 'legendary.urshifu.form-advance-held',
        },
      },
      {
        handlerId: 'legendary.urshifu.cliff-race',
        interactionIds: [
          'urshifu-cliff-gate-one',
          'urshifu-cliff-gate-two',
          'urshifu-cliff-gate-three',
        ],
        heldFlags: URSHIFU_CLIFF_HELD,
        resetFlags: [
          'legendary.urshifu.cliff-gate-one-unheld',
          'legendary.urshifu.cliff-gate-two-unheld',
          'legendary.urshifu.cliff-gate-three-unheld',
        ],
        firstRuntime: {
          zoneId: 'skyreach',
          subAreaId: 'cloudspire',
          anchorId: 'cloudspire-from-climb',
          objectId: 'urshifu-cliff-gate-one',
          beatId: 'cliff-race',
          heldFlag: 'legendary.urshifu.cliff-gate-one-held',
        },
      },
    ],
    handlerDecls: [
      {
        id: 'legendary.urshifu.armors-purpose',
        effectKinds: ['choose'],
        flags: [
          'legendary.urshifu.watch-post-one-held',
          'legendary.urshifu.watch-post-one-unheld',
          'legendary.urshifu.watch-post-two-held',
          'legendary.urshifu.watch-post-two-unheld',
          'legendary.urshifu.watch-post-three-held',
          'legendary.urshifu.watch-post-three-unheld',
        ],
      },
      {
        id: 'legendary.urshifu.champion-form',
        effectKinds: ['choose'],
        flags: [
          'legendary.urshifu.form-advance-held',
          'legendary.urshifu.form-advance-unheld',
          'legendary.urshifu.form-guard-held',
          'legendary.urshifu.form-guard-unheld',
          'legendary.urshifu.form-strike-held',
          'legendary.urshifu.form-strike-unheld',
        ],
      },
      {
        id: 'legendary.urshifu.cliff-race',
        effectKinds: ['choose'],
        flags: [
          'legendary.urshifu.cliff-gate-one-held',
          'legendary.urshifu.cliff-gate-one-unheld',
          'legendary.urshifu.cliff-gate-two-held',
          'legendary.urshifu.cliff-gate-two-unheld',
          'legendary.urshifu.cliff-gate-three-held',
          'legendary.urshifu.cliff-gate-three-unheld',
        ],
      },
    ],
    trialObjects: [
      {
        mapId: 'pass',
        objectIds: [
          'urshifu-challenge-board',
          'rival-school-master',
          'urshifu-watch-post-one',
          'urshifu-watch-post-two',
          'urshifu-watch-post-three',
          'urshifu-form-advance',
          'urshifu-form-guard',
          'urshifu-form-strike',
        ],
      },
      {
        mapId: 'cloudspire',
        objectIds: [
          'urshifu-claw-marks',
          'urshifu-cliff-gate-one',
          'urshifu-cliff-gate-two',
          'urshifu-cliff-gate-three',
        ],
        startAnchorIds: ['cloudspire-from-climb'],
      },
    ],
    entranceApproach: { tileX: 46, tileY: 7, direction: 'down' },
    fieldEntranceId: 'cloudspire-fists-aerie-entrance',
    fieldReturnAnchor: 'cloudspire-fists-aerie-exit',
  },
  {
    questId: 'mythical.zarude',
    speciesId: 'zarude',
    title: 'The Withering Grove',
    lairId: 'overgrown-temple-lair',
    level: 32,
    roomId: 'overgrown-temple-vine-court',
    roomPrefix: 'vine-court',
    zoneId: 'canopy',
    fieldMap: 'overgrown-temple',
    openFlag: 'mythical.zarude.vine-court-open',
    worldChangeFlag: 'mythical.zarude.terraces-recovered',
    socialLeadInteractionId: 'merrin-talk',
    environmentalLeadInteractionId: 'zarude-blighted-grove',
    beatIds: ['withering-grove', 'packs-trust', 'green-pact', 'vine-court'],
    beatRoles: ['lead', 'trial', 'trial', 'confrontation'],
    signatureBeatId: 'green-pact',
    signatureId: 'mythical.zarude.green-pact',
    leadWorldFlags: ZARUDE_LEAD_FLAGS,
    progression: [
      {
        addFlags: ZARUDE_LEAD_FLAGS,
        expectBeat: 'packs-trust',
        expectFlags: [],
      },
      {
        addFlags: ZARUDE_STATION_HELD,
        expectBeat: 'green-pact',
        expectFlags: [
          'mythical.zarude.stations-tended',
          'mythical.zarude.pack-trust',
          'mythical.zarude.healing-rite-learned',
        ],
      },
      {
        addFlags: ZARUDE_BOUNDARY_HELD,
        expectBeat: 'vine-court',
        expectFlags: [
          'mythical.zarude.green-pact',
          'mythical.zarude.grove-healed',
          'mythical.zarude.boundary-set',
          'mythical.zarude.celebi-shrine-restored',
          'mythical.zarude.vine-court-open',
        ],
      },
    ],
    finalBeatId: 'vine-court',
    finalTrialFlags: [
      ...ZARUDE_STATION_HELD,
      ...ZARUDE_BOUNDARY_HELD,
      'mythical.zarude.stations-tended',
      'mythical.zarude.pack-trust',
      'mythical.zarude.healing-rite-learned',
      'mythical.zarude.green-pact',
      'mythical.zarude.grove-healed',
      'mythical.zarude.boundary-set',
      'mythical.zarude.celebi-shrine-restored',
      'mythical.zarude.vine-court-open',
    ],
    ordered: [
      {
        handlerId: 'mythical.zarude.packs-trust',
        interactionIds: [
          'zarude-vine-station-one',
          'zarude-vine-station-two',
          'zarude-vine-station-three',
        ],
        heldFlags: ZARUDE_STATION_HELD,
        resetFlags: [
          'mythical.zarude.vine-station-one-unheld',
          'mythical.zarude.vine-station-two-unheld',
          'mythical.zarude.vine-station-three-unheld',
        ],
        firstRuntime: {
          zoneId: 'canopy',
          subAreaId: 'overgrown-temple',
          anchorId: 'overgrown-temple-start',
          objectId: 'zarude-vine-station-one',
          beatId: 'packs-trust',
          heldFlag: 'mythical.zarude.vine-station-one-held',
        },
      },
      {
        handlerId: 'mythical.zarude.green-pact',
        interactionIds: [
          'zarude-boundary-stone-one',
          'zarude-boundary-stone-two',
          'zarude-boundary-stone-three',
        ],
        heldFlags: ZARUDE_BOUNDARY_HELD,
        resetFlags: [
          'mythical.zarude.boundary-stone-one-unheld',
          'mythical.zarude.boundary-stone-two-unheld',
          'mythical.zarude.boundary-stone-three-unheld',
        ],
        firstRuntime: {
          zoneId: 'canopy',
          subAreaId: 'overgrown-temple',
          anchorId: 'overgrown-temple-start',
          objectId: 'zarude-boundary-stone-one',
          beatId: 'green-pact',
          heldFlag: 'mythical.zarude.boundary-stone-one-held',
        },
      },
    ],
    handlerDecls: [
      {
        id: 'mythical.zarude.packs-trust',
        effectKinds: ['choose'],
        flags: [
          'mythical.zarude.vine-station-one-held',
          'mythical.zarude.vine-station-one-unheld',
          'mythical.zarude.vine-station-two-held',
          'mythical.zarude.vine-station-two-unheld',
          'mythical.zarude.vine-station-three-held',
          'mythical.zarude.vine-station-three-unheld',
        ],
      },
      {
        id: 'mythical.zarude.green-pact',
        effectKinds: ['choose'],
        flags: [
          'mythical.zarude.boundary-stone-one-held',
          'mythical.zarude.boundary-stone-one-unheld',
          'mythical.zarude.boundary-stone-two-held',
          'mythical.zarude.boundary-stone-two-unheld',
          'mythical.zarude.boundary-stone-three-held',
          'mythical.zarude.boundary-stone-three-unheld',
        ],
      },
    ],
    trialObjects: [
      {
        mapId: 'overgrown-temple',
        objectIds: [
          'zarude-blighted-grove',
          'zarude-vine-marks',
          'zarude-celebi-shrine',
          'zarude-vine-station-one',
          'zarude-vine-station-two',
          'zarude-vine-station-three',
          'zarude-boundary-stone-one',
          'zarude-boundary-stone-two',
          'zarude-boundary-stone-three',
        ],
      },
    ],
    entranceApproach: { tileX: 15, tileY: 11, direction: 'up' },
    fieldEntranceId: 'overgrown-temple-vine-court-entrance',
    fieldReturnAnchor: 'overgrown-temple-vine-court-exit',
  },
  {
    questId: 'legendary.regieleki',
    speciesId: 'regieleki',
    title: 'The Draining Grid',
    lairId: 'works-tunnels-lair',
    level: 22,
    roomId: 'works-tunnels-ringed-vault',
    roomPrefix: 'ringed-vault',
    zoneId: 'cinderworks',
    fieldMap: 'steamheart',
    openFlag: 'legendary.regieleki.ringed-vault-open',
    worldChangeFlag: 'legendary.regieleki.grid-steadied',
    socialLeadInteractionId: 'hollis-talk',
    environmentalLeadInteractionId: 'regieleki-drained-pylons',
    beatIds: [
      'draining-grid',
      'three-pylons',
      'ringed-current',
      'later-stanza',
      'ringed-vault',
    ],
    beatRoles: ['lead', 'trial', 'trial', 'trial', 'confrontation'],
    signatureBeatId: 'ringed-current',
    signatureId: 'legendary.regieleki.ringed-current',
    leadWorldFlags: REGIELEKI_LEAD_FLAGS,
    progression: [
      {
        addFlags: REGIELEKI_LEAD_FLAGS,
        expectBeat: 'three-pylons',
        expectFlags: [],
      },
      {
        addFlags: REGIELEKI_PYLON_HELD,
        expectBeat: 'ringed-current',
        expectFlags: [
          'legendary.regieleki.pylons-grounded',
          'legendary.regieleki.vault-current-steadied',
          'legendary.regieleki.ringed-vault-open',
        ],
      },
      {
        addFlags: REGIELEKI_RING_HELD,
        expectBeat: 'later-stanza',
        expectFlags: [
          'legendary.regieleki.ringed-current',
          'legendary.regieleki.giant-awakened',
        ],
      },
      {
        addFlags: ['legendary.regieleki.testament-read'],
        expectBeat: 'ringed-vault',
        expectFlags: [
          'legendary.regieleki.seal-released',
          'discovery.regieleki-later-stanza',
        ],
      },
    ],
    finalBeatId: 'ringed-vault',
    finalTrialFlags: [
      ...REGIELEKI_PYLON_HELD,
      ...REGIELEKI_RING_HELD,
      'legendary.regieleki.pylons-grounded',
      'legendary.regieleki.vault-current-steadied',
      'legendary.regieleki.ringed-vault-open',
      'legendary.regieleki.ringed-current',
      'legendary.regieleki.giant-awakened',
      'legendary.regieleki.testament-read',
      'legendary.regieleki.seal-released',
      'discovery.regieleki-later-stanza',
    ],
    ordered: [
      {
        handlerId: 'legendary.regieleki.three-pylons',
        interactionIds: [
          'regieleki-pylon-one',
          'regieleki-pylon-two',
          'regieleki-pylon-three',
        ],
        heldFlags: REGIELEKI_PYLON_HELD,
        resetFlags: [
          'legendary.regieleki.pylon-one-unheld',
          'legendary.regieleki.pylon-two-unheld',
          'legendary.regieleki.pylon-three-unheld',
        ],
        firstRuntime: {
          zoneId: 'cinderworks',
          subAreaId: 'steamheart',
          anchorId: 'steamheart-start',
          objectId: 'regieleki-pylon-one',
          beatId: 'three-pylons',
          heldFlag: 'legendary.regieleki.pylon-one-held',
        },
      },
      {
        handlerId: 'legendary.regieleki.ringed-current',
        interactionIds: [
          'regieleki-ring-one',
          'regieleki-ring-two',
          'regieleki-ring-three',
        ],
        heldFlags: REGIELEKI_RING_HELD,
        resetFlags: [
          'legendary.regieleki.ring-one-unheld',
          'legendary.regieleki.ring-two-unheld',
          'legendary.regieleki.ring-three-unheld',
        ],
        firstRuntime: {
          zoneId: 'cinderworks',
          subAreaId: 'works-tunnels-ringed-vault',
          anchorId: 'ringed-vault-start',
          objectId: 'regieleki-ring-one',
          beatId: 'ringed-current',
          heldFlag: 'legendary.regieleki.ring-one-held',
        },
      },
    ],
    handlerDecls: [
      {
        id: 'legendary.regieleki.three-pylons',
        effectKinds: ['choose'],
        flags: [
          'legendary.regieleki.pylon-one-held',
          'legendary.regieleki.pylon-one-unheld',
          'legendary.regieleki.pylon-two-held',
          'legendary.regieleki.pylon-two-unheld',
          'legendary.regieleki.pylon-three-held',
          'legendary.regieleki.pylon-three-unheld',
        ],
      },
      {
        id: 'legendary.regieleki.ringed-current',
        effectKinds: ['choose'],
        flags: [
          'legendary.regieleki.ring-one-held',
          'legendary.regieleki.ring-one-unheld',
          'legendary.regieleki.ring-two-held',
          'legendary.regieleki.ring-two-unheld',
          'legendary.regieleki.ring-three-held',
          'legendary.regieleki.ring-three-unheld',
        ],
      },
      {
        id: 'legendary.regieleki.later-stanza',
        effectKinds: ['setFlag'],
        flags: ['legendary.regieleki.testament-read'],
      },
    ],
    trialObjects: [
      {
        mapId: 'steamheart',
        objectIds: [
          'regieleki-drained-pylons',
          'regieleki-ring-marks',
          'regieleki-sealed-vault',
          'regieleki-pylon-one',
          'regieleki-pylon-two',
          'regieleki-pylon-three',
        ],
      },
      {
        mapId: 'works-tunnels-ringed-vault',
        objectIds: [
          'regieleki-ring-one',
          'regieleki-ring-two',
          'regieleki-ring-three',
        ],
      },
    ],
    entranceApproach: { tileX: 6, tileY: 9, direction: 'up' },
    fieldEntranceId: 'steamheart-ringed-vault-entrance',
    fieldReturnAnchor: 'steamheart-ringed-vault-exit',
    discoveryId: 'regieleki-later-stanza',
    stanzaRead: {
      interactionId: 'regieleki-testament-read',
      objectId: 'written-stair-regieleki-stanza',
      beatId: 'later-stanza',
      readFlag: 'legendary.regieleki.testament-read',
      sealFlag: 'legendary.regieleki.seal-released',
      discoveryId: 'regieleki-later-stanza',
      flagsBefore: REGIELEKI_STANZA_FLAGS,
    },
  },
  {
    questId: 'legendary.regidrago',
    speciesId: 'regidrago',
    title: 'The Humming Burial Ground',
    lairId: 'bone-quarry-lair',
    level: 26,
    roomId: 'bone-quarry-dragon-head-vault',
    roomPrefix: 'dragon-head-vault',
    zoneId: 'sunscar',
    fieldMap: 'bone-quarry',
    openFlag: 'legendary.regidrago.dragon-head-vault-open',
    worldChangeFlag: 'legendary.regidrago.burial-ground-settled',
    socialLeadInteractionId: 'tobin-talk',
    environmentalLeadInteractionId: 'regidrago-head-core',
    beatIds: [
      'humming-burial-ground',
      'three-crystal-seams',
      'unfinished-head',
      'later-stanza',
      'dragon-head-vault',
    ],
    beatRoles: ['lead', 'trial', 'trial', 'trial', 'confrontation'],
    signatureBeatId: 'unfinished-head',
    signatureId: 'legendary.regidrago.unfinished-head',
    leadWorldFlags: REGIDRAGO_LEAD_FLAGS,
    progression: [
      {
        addFlags: REGIDRAGO_LEAD_FLAGS,
        expectBeat: 'three-crystal-seams',
        expectFlags: [],
      },
      {
        addFlags: REGIDRAGO_SEAM_HELD,
        expectBeat: 'unfinished-head',
        expectFlags: [
          'legendary.regidrago.crystals-gathered',
          'legendary.regidrago.crystal-order-learned',
          'legendary.regidrago.dragon-head-vault-open',
        ],
      },
      {
        addFlags: REGIDRAGO_CRYSTAL_HELD,
        expectBeat: 'later-stanza',
        expectFlags: [
          'legendary.regidrago.unfinished-head',
          'legendary.regidrago.head-completed',
          'legendary.regidrago.giant-awakened',
        ],
      },
      {
        addFlags: ['legendary.regidrago.testament-read'],
        expectBeat: 'dragon-head-vault',
        expectFlags: [
          'legendary.regidrago.seal-released',
          'discovery.regidrago-later-stanza',
        ],
      },
    ],
    finalBeatId: 'dragon-head-vault',
    finalTrialFlags: [
      ...REGIDRAGO_SEAM_HELD,
      ...REGIDRAGO_CRYSTAL_HELD,
      'legendary.regidrago.crystals-gathered',
      'legendary.regidrago.crystal-order-learned',
      'legendary.regidrago.dragon-head-vault-open',
      'legendary.regidrago.unfinished-head',
      'legendary.regidrago.head-completed',
      'legendary.regidrago.giant-awakened',
      'legendary.regidrago.testament-read',
      'legendary.regidrago.seal-released',
      'discovery.regidrago-later-stanza',
    ],
    ordered: [
      {
        handlerId: 'legendary.regidrago.three-crystal-seams',
        interactionIds: [
          'regidrago-crystal-seam-one',
          'regidrago-crystal-seam-two',
          'regidrago-crystal-seam-three',
        ],
        heldFlags: REGIDRAGO_SEAM_HELD,
        resetFlags: [
          'legendary.regidrago.seam-one-unheld',
          'legendary.regidrago.seam-two-unheld',
          'legendary.regidrago.seam-three-unheld',
        ],
        firstRuntime: {
          zoneId: 'sunscar',
          subAreaId: 'bone-quarry',
          anchorId: 'bone-quarry-start',
          objectId: 'regidrago-crystal-seam-one',
          beatId: 'three-crystal-seams',
          heldFlag: 'legendary.regidrago.seam-one-held',
        },
      },
      {
        handlerId: 'legendary.regidrago.unfinished-head',
        interactionIds: [
          'regidrago-crystal-one',
          'regidrago-crystal-two',
          'regidrago-crystal-three',
        ],
        heldFlags: REGIDRAGO_CRYSTAL_HELD,
        resetFlags: [
          'legendary.regidrago.crystal-one-unheld',
          'legendary.regidrago.crystal-two-unheld',
          'legendary.regidrago.crystal-three-unheld',
        ],
        firstRuntime: {
          zoneId: 'sunscar',
          subAreaId: 'bone-quarry-dragon-head-vault',
          anchorId: 'dragon-head-vault-start',
          objectId: 'regidrago-crystal-one',
          beatId: 'unfinished-head',
          heldFlag: 'legendary.regidrago.crystal-one-held',
        },
      },
    ],
    handlerDecls: [
      {
        id: 'legendary.regidrago.three-crystal-seams',
        effectKinds: ['choose'],
        flags: [
          'legendary.regidrago.seam-one-held',
          'legendary.regidrago.seam-one-unheld',
          'legendary.regidrago.seam-two-held',
          'legendary.regidrago.seam-two-unheld',
          'legendary.regidrago.seam-three-held',
          'legendary.regidrago.seam-three-unheld',
        ],
      },
      {
        id: 'legendary.regidrago.unfinished-head',
        effectKinds: ['choose'],
        flags: [
          'legendary.regidrago.crystal-one-held',
          'legendary.regidrago.crystal-one-unheld',
          'legendary.regidrago.crystal-two-held',
          'legendary.regidrago.crystal-two-unheld',
          'legendary.regidrago.crystal-three-held',
          'legendary.regidrago.crystal-three-unheld',
        ],
      },
      {
        id: 'legendary.regidrago.later-stanza',
        effectKinds: ['setFlag'],
        flags: ['legendary.regidrago.testament-read'],
      },
    ],
    trialObjects: [
      {
        mapId: 'bone-quarry',
        objectIds: [
          'regidrago-head-core',
          'regidrago-drained-seams',
          'regidrago-dragon-script',
          'regidrago-crystal-seam-one',
          'regidrago-crystal-seam-two',
          'regidrago-crystal-seam-three',
        ],
      },
      {
        mapId: 'bone-quarry-dragon-head-vault',
        objectIds: [
          'regidrago-crystal-one',
          'regidrago-crystal-two',
          'regidrago-crystal-three',
        ],
      },
    ],
    entranceApproach: { tileX: 23, tileY: 13, direction: 'right' },
    fieldEntranceId: 'bone-quarry-dragon-head-vault-entrance',
    fieldReturnAnchor: 'bone-quarry-dragon-head-vault-exit',
    discoveryId: 'regidrago-later-stanza',
    stanzaRead: {
      interactionId: 'regidrago-testament-read',
      objectId: 'written-stair-regidrago-stanza',
      beatId: 'later-stanza',
      readFlag: 'legendary.regidrago.testament-read',
      sealFlag: 'legendary.regidrago.seal-released',
      discoveryId: 'regidrago-later-stanza',
      flagsBefore: REGIDRAGO_STANZA_FLAGS,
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
  slotState: 'acquired' | 'unacquired' = 'unacquired',
): SaveSnapshot {
  const base = speciesSlot(fixture, species.speciesId, slotState);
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

function productionInstanceFor(
  targetGame: GameContent,
  speciesId: string,
  id: string,
  overrides: Partial<NewPokemonInstance> = {},
): NewPokemonInstance {
  const species = targetGame.progression.species[speciesId];
  if (species === undefined) throw new Error(`Unknown species "${speciesId}".`);
  const formKey = overrides.formKey ?? species.defaultFormKey;
  const form = targetGame.progression.forms[formKey];
  if (form === undefined) throw new Error(`Unknown form "${formKey}".`);
  const abilitySlot =
    form.abilitySlots.find((slot) => !slot.hidden) ?? form.abilitySlots[0];
  if (abilitySlot === undefined) {
    throw new Error(`Form "${formKey}" has no ability slots.`);
  }
  const nature = Object.keys(targetGame.progression.natures).sort()[0];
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

function acquireOrThrow(
  targetGame: GameContent,
  snapshot: SaveSnapshot,
  request: AcquisitionRequest,
) {
  const result = acquire(snapshot, request, targetGame);
  if (!result.ok) {
    throw new Error(
      `Expected a successful acquisition, got "${result.reason}".`,
    );
  }
  return result;
}

function instancesOf(
  snapshot: SaveSnapshot,
  speciesId: string,
): SaveSnapshot['party']['instances'] {
  return [
    ...snapshot.party.instances,
    ...snapshot.boxes.boxes.flatMap((box) => box.instances),
  ].filter((instance) => instance.speciesId === speciesId);
}

function slotFor(snapshot: SaveSnapshot, speciesId: string) {
  const slot = snapshot.uniqueSlots.find(
    (candidate) => candidate.speciesId === speciesId,
  );
  if (slot === undefined) throw new Error(`Missing unique slot "${speciesId}".`);
  return slot;
}

function evolutionOutcome(sourceFormKey: string, targetFormKey: string) {
  const outcome = game.progression.evolutionOutcomes.find(
    (candidate) =>
      candidate.sourceFormKey === sourceFormKey &&
      candidate.targetFormKey === targetFormKey,
  );
  if (outcome === undefined) {
    throw new Error(`Missing ${sourceFormKey} -> ${targetFormKey} evolution.`);
  }
  return outcome;
}

function rapidStrikeOutcome() {
  return evolutionOutcome('kubfu', 'urshifu-rapid-strike');
}

function withOnlyBagItem(
  snapshot: SaveSnapshot,
  itemId: string,
): SaveSnapshot {
  return replaceSaveBody(snapshot, {
    bag: {
      items: [{ itemId, quantity: 1 }],
      keyItems: [],
      tms: [],
    },
  });
}

/* ------------------------------------------------------------------ */
/* Authored content                                                   */
/* ------------------------------------------------------------------ */

describe('Gen VIII-B authored quest records', () => {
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
      expect(quest.handlerId).toBeUndefined();
      const serialized = JSON.stringify(quest);
      expect(serialized).not.toContain('grantItem');
      expect(serialized).not.toContain('grantMoney');
      expect(serialized).not.toContain('grantFieldAbility');
      expect(serialized).not.toContain('discoverWaypoint');
      expect(serialized).not.toContain('setCompletionMark');
      const discoveryEffects = quest.beats
        .flatMap((beat) => beat.effects ?? [])
        .filter((effect) => 'recordDiscovery' in effect);
      expect(
        discoveryEffects.map((effect) => effect.recordDiscovery).sort(),
      ).toEqual(species.discoveryId === undefined ? [] : [species.discoveryId]);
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

    if (species.discoveryId !== undefined) {
      it(`${species.speciesId} records its later stanza as a journal discovery`, () => {
        const discovery = JSON.parse(
          readFileSync(
            path.join(
              repoRoot,
              'content/quests/discoveries',
              `${species.discoveryId}.json`,
            ),
            'utf8',
          ),
        );
        expect(discovery).toMatchObject({
          id: species.discoveryId,
          site: { zoneId: 'wayfarer', subAreaId: 'written-stair' },
        });
        expect(discovery.title.length).toBeGreaterThan(10);
        expect(discovery.prose.length).toBeGreaterThan(80);
      });
    }
  }

  it('uses a role-labelled one-off ambient speaker for the rival school master', async () => {
    const interaction = readInteraction('rival-school-master-talk');
    expect(interaction.target).toEqual({
      kind: 'npc',
      castId: 'rival-school-master',
    });
    expect(interaction.scriptId).toBe('rival-school-master-talk-script');
    const script = JSON.parse(
      readFileSync(
        path.join(
          repoRoot,
          'content/quests/dialogue',
          'rival-school-master-talk-script.json',
        ),
        'utf8',
      ),
    );
    expect(script.variants.at(-1)?.condition).toBeUndefined();
    expect(
      script.variants.some((variant: { id?: string }) => variant.id === 'world'),
    ).toBe(true);
    const cast = JSON.parse(
      readFileSync(path.join(repoRoot, 'content/quests/cast.json'), 'utf8'),
    ).cast as readonly { readonly id: string; readonly kind: string }[];
    expect(cast.find((entry) => entry.id === 'rival-school-master')).toMatchObject({
      kind: 'one-off',
    });
  });
});

/* ------------------------------------------------------------------ */
/* Handlers                                                           */
/* ------------------------------------------------------------------ */

describe('Gen VIII-B trial handlers', () => {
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

  for (const species of SPECIES) {
    const stanza = species.stanzaRead;
    if (stanza === undefined) continue;
    it(`${species.speciesId} records the later stanza through its scoped handler`, () => {
      expect(
        trialResult(
          `${species.questId}.later-stanza`,
          species.questId,
          [],
          stanza.interactionId,
        ),
      ).toMatchObject({
        ok: true,
        effects: [{ setFlag: stanza.readFlag }],
      });
      expect(
        trialResult(
          `${species.questId}.later-stanza`,
          species.questId,
          [],
          'some-other-object',
        ),
      ).toMatchObject({ ok: true, effects: [] });
      expect(
        trialResult(
          `${species.questId}.later-stanza`,
          'side.orchard-second-harvest',
          [],
          stanza.interactionId,
        ),
      ).toMatchObject({ ok: false, reason: 'scope-mismatch' });
    });
  }

  it('rejects a registered handler with no implementation', () => {
    const snapshot = replaceSaveBody(fixture, {});
    expect(
      runQuestHandler(
        {
          handlerId: 'legendary.urshifu.armors-purpose',
          ownerQuestId: 'legendary.urshifu',
          snapshot,
          facts: conditionFactsFromSave(snapshot),
          interactionId: 'urshifu-watch-post-one',
        },
        {},
        PRODUCTION_QUEST_HANDLER_REGISTRY,
      ),
    ).toMatchObject({ ok: false, reason: 'handler-unimplemented' });
  });
});

describe('Gen VIII-B beat progression', () => {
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

describe('Gen VIII-B confrontation rooms and lair wiring', () => {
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
        const starts = [
          map.spawns.find((spawn) => spawn.role === 'player-start')!,
          ...(group.startAnchorIds ?? []).map((anchorId) => {
            const start = map.spawns.find(
              (spawn) => spawn.anchorId === anchorId,
            );
            if (start === undefined) {
              throw new Error(
                `Missing reachability anchor ${group.mapId}.${anchorId}.`,
              );
            }
            return start;
          }),
        ];
        const fieldReachable = new Set<string>();
        for (const start of starts) {
          for (const tile of reachableTiles(map, start)) fieldReachable.add(tile);
        }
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

  it('keeps the Cloudspire pinnacle behind the existing Climb task', async () => {
    const field = await world.loadMap('cloudspire');
    expect(field.objects.find((object) => object.id === 'cloudspire-climb-up')).toMatchObject({
      kind: 'transition',
      visibleWhenFlag: 'world.climb.complete',
      target: {
        zoneId: 'skyreach',
        subAreaId: 'cloudspire',
        anchorId: 'cloudspire-from-climb',
      },
    });
    const arrival = field.spawns.find(
      (spawn) => spawn.anchorId === 'cloudspire-from-climb',
    );
    if (arrival === undefined) throw new Error('Missing climb arrival anchor.');
    const reachable = reachableTiles(field, arrival);
    const entrance = field.objects.find(
      (object) => object.id === 'cloudspire-fists-aerie-entrance',
    );
    if (entrance === undefined || entrance.kind !== 'transition') {
      throw new Error('Missing Fists Aerie entrance.');
    }
    expect(
      adjacentReachable(objectTileBounds(field, entrance), reachable),
    ).toBe(true);
    for (const objectId of [
      'urshifu-cliff-gate-one',
      'urshifu-cliff-gate-two',
      'urshifu-cliff-gate-three',
    ]) {
      const object = field.objects.find(
        (candidate) => candidate.id === objectId,
      );
      if (object === undefined || object.kind === 'light') {
        throw new Error(`Missing ${objectId}.`);
      }
      expect(
        adjacentReachable(objectTileBounds(field, object), reachable),
        `${objectId} is not reachable from the climb arrival`,
      ).toBe(true);
    }
  });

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

describe('Gen VIII-B runtime trials and capture', () => {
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

    if (species.stanzaRead !== undefined) {
      const stanza = species.stanzaRead;
      it(`${species.speciesId} reads the later stanza at the Testament Chamber and advances to the confrontation`, async () => {
        const snapshot = boostedSave(
          species,
          stanza.beatId,
          stanza.flagsBefore,
          {
            zoneId: 'wayfarer',
            subAreaId: 'written-stair',
            anchorId: 'written-stair-start',
          },
        );
        const { controller } = await openJourney(snapshot);
        await faceAndInteractDismissingTriggers(controller, stanza.objectId);
        const state = controller.store.getState();
        expect(state.error).toBeNull();
        expect(state.save?.flags).toContain(stanza.readFlag);
        expect(state.save?.quests[species.questId]).toEqual({
          status: 'active',
          beatId: species.finalBeatId,
        });
        expect(state.save?.flags).toContain(stanza.sealFlag);
        expect(state.save?.flags).toContain(`discovery.${stanza.discoveryId}`);
        expect(state.dialogue?.variantId).toBe('read');
        await advanceDialogue(controller);
        await until(() => controller.store.getState().dialogue === null);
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

describe('Urshifu dual route', () => {
  const species = SPECIES.find(
    (candidate) => candidate.speciesId === 'urshifu',
  )!;

  it('offers the direct unique as the default Single Strike form, never a form choice', async () => {
    const quest = questsById.get(species.questId)!;
    expect(quest.uniqueEncounter.formChoice).toBeUndefined();
    expect(game.progression.species['urshifu']!.defaultFormKey).toBe('urshifu');
    const room = await world.loadMap(species.roomId);
    const encounter = resolveActiveUniqueSpawns({
      map: room,
      snapshot: replaceSaveBody(
        speciesSlot(fixture, 'urshifu', 'unacquired'),
        {
          quests: {
            [species.questId]: {
              status: 'active',
              beatId: species.finalBeatId,
            },
          },
        },
      ),
      catalog: quests,
      game,
    });
    expect(encounter).toEqual([
      expect.objectContaining({
        speciesId: 'urshifu',
        formKey: game.progression.species['urshifu']!.defaultFormKey,
      }),
    ]);
    expect(encounter[0]!.formKey).not.toBe('urshifu-rapid-strike');
  });

  it('lets evolution fill the slot, hides the unique, and resolves the quest against the owned instance', async () => {
    const outcome = rapidStrikeOutcome();
    const itemId = outcome.itemUse?.itemId;
    if (itemId === undefined) {
      throw new Error('The Rapid Strike evolution must consume the Scroll of Waters.');
    }
    const kubfu = acquireOrThrow(game, fixture, {
      kind: 'gift',
      instance: productionInstanceFor(game, 'kubfu', 'kubfu-evolved', {
        level: 60,
      }),
    }).snapshot;
    const evolved = acquireOrThrow(
      game,
      withOnlyBagItem(kubfu, itemId),
      {
        kind: 'evolution',
        instanceId: 'kubfu-evolved',
        outcomeId: outcome.id,
      },
    ).snapshot;
    expect(slotFor(evolved, 'urshifu')).toMatchObject({
      state: 'acquired',
      ownerInstanceId: 'kubfu-evolved',
    });
    expect(instancesOf(evolved, 'urshifu')).toEqual([
      expect.objectContaining({
        id: 'kubfu-evolved',
        speciesId: 'urshifu',
        formKey: 'urshifu-rapid-strike',
      }),
    ]);
    expect(instancesOf(evolved, 'kubfu')).toEqual([]);

    const room = await world.loadMap(species.roomId);
    const atFinal = replaceSaveBody(evolved, {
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
        snapshot: atFinal,
        catalog: quests,
        game,
      }),
    ).toEqual([]);

    const definitions = { [species.questId]: questsById.get(species.questId)! };
    let current = replaceSaveBody(evolved, {
      flags: [...new Set([...evolved.flags, ...species.leadWorldFlags])],
      quests: {
        [species.questId]: { status: 'active', beatId: species.beatIds[0]! },
      },
    });
    for (let index = 0; index < species.progression.length; index += 1) {
      const step = species.progression[index]!;
      current = replaceSaveBody(current, {
        flags: [...new Set([...current.flags, ...step.addFlags])],
      });
      const result = advanceQuests(current, {
        questDefinitions: definitions,
        acquireUnique: (snapshot) => snapshot,
      });
      if (!result.ok) throw new Error(result.reason);
      current = result.snapshot;
      if (index < species.progression.length - 1) {
        expect(current.quests[species.questId]).toEqual({
          status: 'active',
          beatId: step.expectBeat,
        });
      } else {
        expect(current.quests[species.questId]).toEqual({
          status: 'complete',
          beatId: species.finalBeatId,
        });
      }
    }
    expect(current.flags).toContain(species.worldChangeFlag);
    expect(instancesOf(current, 'urshifu')).toHaveLength(1);
  });

  it('refuses both Kubfu evolution branches after the direct Urshifu capture fills the slot', async () => {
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
    const { controller } = await openJourney(snapshot);
    await walkToUnique(controller);
    await captureUnique(controller);
    const state = controller.store.getState();
    expect(slotFor(state.save!, 'urshifu')).toMatchObject({
      state: 'acquired',
    });

    const gifted = acquireOrThrow(game, state.save!, {
      kind: 'gift',
      instance: productionInstanceFor(game, 'kubfu', 'kubfu-reverse', {
        level: 60,
      }),
    }).snapshot;
    for (const [targetFormKey, expectedReason] of [
      ['urshifu', 'unique-slot-filled'],
      ['urshifu-rapid-strike', 'form-alternative-taken'],
    ] as const) {
      const outcome = evolutionOutcome('kubfu', targetFormKey);
      const itemId = outcome.itemUse?.itemId;
      if (itemId === undefined) {
        throw new Error(
          `The ${targetFormKey} evolution must consume its Scroll.`,
        );
      }
      const refused = acquire(
        withOnlyBagItem(gifted, itemId),
        {
          kind: 'evolution',
          instanceId: 'kubfu-reverse',
          outcomeId: outcome.id,
        },
        game,
      );
      expect(refused, targetFormKey).toMatchObject({
        ok: false,
        reason: expectedReason,
      });
    }
    expect(instancesOf(gifted, 'kubfu')).toEqual([
      expect.objectContaining({ id: 'kubfu-reverse' }),
    ]);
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

describe('Gen VIII-B validator mutations', () => {
  it('emits QST-UNIQUE when Urshifu drops acquireUnique', () => {
    const contentDir = copyProductionContent();
    editJson(questPath(contentDir, 'legendary.urshifu'), (value) => {
      value.beats[4].effects = value.beats[4].effects.filter(
        (effect: any) => effect.acquireUnique === undefined,
      );
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-UNIQUE',
      'quests/legendary.urshifu.json.beats[4].effects',
    );
  });

  it('emits QST-UNIQUE when Zarude drifts from the Overgrown Temple level band', () => {
    const contentDir = copyProductionContent();
    editJson(questPath(contentDir, 'mythical.zarude'), (value) => {
      value.uniqueEncounter.level = 31;
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-UNIQUE',
      'quests/mythical.zarude.json.uniqueEncounter.level',
    );
  });

  it('emits QST-LEAD when Regieleki loses its environmental lead source', () => {
    const contentDir = copyProductionContent();
    editJson(
      interactionPath(contentDir, 'regieleki-drained-pylons'),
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
      'quests/legendary.regieleki.json.leads[1].source',
    );
  });

  it('emits QST-HANDLER for an unregistered Urshifu trial handler', () => {
    const contentDir = copyProductionContent();
    editJson(interactionPath(contentDir, 'urshifu-watch-post-one'), (value) => {
      value.handlerId = 'legendary.urshifu.unknown';
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-HANDLER',
      'interactions/urshifu-watch-post-one.json.handlerId',
    );
  });

  it('emits QST-FLAG when the Zarude vine-station handler stops producing its held flags', () => {
    const contentDir = copyProductionContent();
    for (const interactionId of [
      'zarude-vine-station-one',
      'zarude-vine-station-two',
      'zarude-vine-station-three',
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

  it('emits QST-GATE when Regidrago progression reads a badge', () => {
    const contentDir = copyProductionContent();
    editJson(questPath(contentDir, 'legendary.regidrago'), (value) => {
      value.beats[0].objectives[0].doneWhen = {
        all: [
          { flag: 'world.regidrago.fossil-apprentice-heard' },
          { badgeAtLeast: 1 },
        ],
      };
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-GATE',
      'quests/legendary.regidrago.json.beats[0].objectives[0].doneWhen.all[1].badgeAtLeast',
    );
  });

  it('emits QST-HANDLER when a handler declares a write outside its flag owner scope', () => {
    const contentDir = copyProductionContent();
    editJson(flagsPath(contentDir), (value) => {
      const flag = value.flags.find(
        (entry: any) => entry.id === 'legendary.regieleki.pylon-one-held',
      );
      flag.owner = 'world';
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-HANDLER',
      expect.stringContaining(
        'handlers.legendary.regieleki.three-pylons.allowedFlagWrites',
      ),
    );
  });
});
