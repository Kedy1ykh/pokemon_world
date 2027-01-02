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
const BATCH_ITEMS = [
  'rusted-sword',
  'rusted-shield',
  'scroll-of-darkness',
  'scroll-of-waters',
] as const;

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
  waitUntil(predicate, 'The expected Gen VIII-A state was not reached.');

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
  readonly finalBeatItemId: string | null;
  readonly captureItemId: string | null;
  readonly scrollChoice: boolean;
}

const SPECIES: readonly SpeciesCase[] = [
  {
    "questId": "legendary.zacian",
    "speciesId": "zacian",
    "title": "The Empty Plinth",
    "lairId": "tanglefall-lair",
    "level": 32,
    "roomId": "tanglefall-slumbering-sword",
    "roomPrefix": "slumbering-sword",
    "zoneId": "canopy",
    "fieldMap": "tanglefall",
    "openFlag": "legendary.zacian.true-altar-open",
    "worldChangeFlag": "legendary.zacian.night-mist-breaks",
    "socialLeadInteractionId": "thistle-talk",
    "environmentalLeadInteractionId": "zacian-empty-plinth",
    "beatIds": [
      "empty-plinth",
      "three-illusion-marks",
      "heirs-quarrel",
      "weald-of-illusions",
      "slumbering-sword"
    ],
    "beatRoles": [
      "lead",
      "trial",
      "trial",
      "trial",
      "confrontation"
    ],
    "signatureBeatId": "weald-of-illusions",
    "signatureId": "legendary.zacian.weald-of-illusions",
    "leadWorldFlags": [
      "world.zacian.weald-warden-heard",
      "world.zacian.empty-plinth-read",
      "world.zacian.altar-mark-read",
      "world.zacian.illusion-marks-read",
      "world.arc.crown-wards.claim-heard"
    ],
    "progression": [
      {
        "addFlags": [
          "world.zacian.weald-warden-heard",
          "world.zacian.empty-plinth-read",
          "world.zacian.altar-mark-read",
          "world.zacian.illusion-marks-read",
          "world.arc.crown-wards.claim-heard"
        ],
        "expectBeat": "three-illusion-marks",
        "expectFlags": []
      },
      {
        "addFlags": [
          "legendary.zacian.illusion-mark-first-held",
          "legendary.zacian.illusion-mark-second-held",
          "legendary.zacian.illusion-mark-third-held"
        ],
        "expectBeat": "heirs-quarrel",
        "expectFlags": [
          "legendary.zacian.test-order-learned"
        ]
      },
      {
        "addFlags": [
          "world.zacian.sword-heir-stands",
          "world.zacian.shield-heir-stands",
          "world.zacian.weald-threat-shown"
        ],
        "expectBeat": "weald-of-illusions",
        "expectFlags": [
          "legendary.zacian.weald-path-open"
        ]
      },
      {
        "addFlags": [
          "legendary.zacian.illusion-court-first-held",
          "legendary.zacian.illusion-court-second-held",
          "legendary.zacian.illusion-court-third-held"
        ],
        "expectBeat": "slumbering-sword",
        "expectFlags": [
          "legendary.zacian.weald-of-illusions",
          "legendary.zacian.mist-dispelled",
          "legendary.zacian.true-altar-open"
        ]
      }
    ],
    "finalBeatId": "slumbering-sword",
    "finalTrialFlags": [
      "legendary.zacian.illusion-mark-first-held",
      "legendary.zacian.illusion-mark-second-held",
      "legendary.zacian.illusion-mark-third-held",
      "world.zacian.sword-heir-stands",
      "world.zacian.shield-heir-stands",
      "world.zacian.weald-threat-shown",
      "legendary.zacian.illusion-court-first-held",
      "legendary.zacian.illusion-court-second-held",
      "legendary.zacian.illusion-court-third-held",
      "legendary.zacian.test-order-learned",
      "legendary.zacian.weald-path-open",
      "legendary.zacian.weald-of-illusions",
      "legendary.zacian.mist-dispelled",
      "legendary.zacian.true-altar-open"
    ],
    "ordered": [
      {
        "handlerId": "legendary.zacian.three-illusion-marks",
        "interactionIds": [
          "zacian-illusion-mark-first",
          "zacian-illusion-mark-second",
          "zacian-illusion-mark-third"
        ],
        "heldFlags": [
          "legendary.zacian.illusion-mark-first-held",
          "legendary.zacian.illusion-mark-second-held",
          "legendary.zacian.illusion-mark-third-held"
        ],
        "resetFlags": [
          "legendary.zacian.illusion-mark-first-unheld",
          "legendary.zacian.illusion-mark-second-unheld",
          "legendary.zacian.illusion-mark-third-unheld"
        ],
        "firstRuntime": {
          "zoneId": "canopy",
          "subAreaId": "tanglefall",
          "anchorId": "tanglefall-start",
          "objectId": "zacian-illusion-mark-first",
          "beatId": "three-illusion-marks",
          "heldFlag": "legendary.zacian.illusion-mark-first-held"
        }
      },
      {
        "handlerId": "legendary.zacian.weald-of-illusions",
        "interactionIds": [
          "zacian-illusion-court-first",
          "zacian-illusion-court-second",
          "zacian-illusion-court-third"
        ],
        "heldFlags": [
          "legendary.zacian.illusion-court-first-held",
          "legendary.zacian.illusion-court-second-held",
          "legendary.zacian.illusion-court-third-held"
        ],
        "resetFlags": [
          "legendary.zacian.illusion-court-first-unheld",
          "legendary.zacian.illusion-court-second-unheld",
          "legendary.zacian.illusion-court-third-unheld"
        ],
        "firstRuntime": {
          "zoneId": "canopy",
          "subAreaId": "tanglefall",
          "anchorId": "tanglefall-start",
          "objectId": "zacian-illusion-court-first",
          "beatId": "weald-of-illusions",
          "heldFlag": "legendary.zacian.illusion-court-first-held"
        }
      }
    ],
    "handlerDecls": [
      {
        "id": "legendary.zacian.three-illusion-marks",
        "effectKinds": [
          "choose"
        ],
        "flags": [
          "legendary.zacian.illusion-mark-first-held",
          "legendary.zacian.illusion-mark-second-held",
          "legendary.zacian.illusion-mark-third-held",
          "legendary.zacian.illusion-mark-first-unheld",
          "legendary.zacian.illusion-mark-second-unheld",
          "legendary.zacian.illusion-mark-third-unheld"
        ]
      },
      {
        "id": "legendary.zacian.weald-of-illusions",
        "effectKinds": [
          "choose"
        ],
        "flags": [
          "legendary.zacian.illusion-court-first-held",
          "legendary.zacian.illusion-court-second-held",
          "legendary.zacian.illusion-court-third-held",
          "legendary.zacian.illusion-court-first-unheld",
          "legendary.zacian.illusion-court-second-unheld",
          "legendary.zacian.illusion-court-third-unheld"
        ]
      }
    ],
    "trialObjects": [
      {
        "mapId": "tanglefall",
        "objectIds": [
          "zacian-empty-plinth",
          "zacian-altar-mark",
          "zacian-illusion-marks",
          "zacian-illusion-mark-first",
          "zacian-illusion-mark-second",
          "zacian-illusion-mark-third",
          "zacian-sword-heir-watch",
          "zacian-shield-heir-watch",
          "zacian-weald-threat",
          "zacian-illusion-court-first",
          "zacian-illusion-court-second",
          "zacian-illusion-court-third"
        ]
      }
    ],
    "entranceApproach": {
      "tileX": 10,
      "tileY": 9,
      "direction": "up"
    },
    "fieldEntranceId": "tanglefall-slumbering-sword-entrance",
    "fieldReturnAnchor": "tanglefall-slumbering-sword-exit",
    "finalBeatItemId": "rusted-sword",
    "captureItemId": "rusted-sword",
    "scrollChoice": false
  },
  {
    "questId": "legendary.zamazenta",
    "speciesId": "zamazenta",
    "title": "The Gate That Would Not Yield",
    "lairId": "pass-caves-lair",
    "level": 50,
    "roomId": "pass-caves-shield-gate",
    "roomPrefix": "shield-gate",
    "zoneId": "spireward",
    "fieldMap": "pass",
    "openFlag": "legendary.zamazenta.gate-open",
    "worldChangeFlag": "legendary.zamazenta.storm-breaks",
    "socialLeadInteractionId": "kestrel-talk",
    "environmentalLeadInteractionId": "zamazenta-empty-pedestal",
    "beatIds": [
      "gate-that-would-not-yield",
      "three-gate-locks",
      "held-gate",
      "wardens-tale",
      "shield-gate"
    ],
    "beatRoles": [
      "lead",
      "trial",
      "trial",
      "trial",
      "confrontation"
    ],
    "signatureBeatId": "held-gate",
    "signatureId": "legendary.zamazenta.held-gate",
    "leadWorldFlags": [
      "world.zamazenta.gate-warden-heard",
      "world.zamazenta.empty-pedestal-read",
      "world.zamazenta.gate-mark-read",
      "world.zamazenta.star-wind-read",
      "world.arc.crown-wards.claim-heard"
    ],
    "progression": [
      {
        "addFlags": [
          "world.zamazenta.gate-warden-heard",
          "world.zamazenta.empty-pedestal-read",
          "world.zamazenta.gate-mark-read",
          "world.zamazenta.star-wind-read",
          "world.arc.crown-wards.claim-heard"
        ],
        "expectBeat": "three-gate-locks",
        "expectFlags": []
      },
      {
        "addFlags": [
          "legendary.zamazenta.gate-lock-first-held",
          "legendary.zamazenta.gate-lock-second-held",
          "legendary.zamazenta.gate-lock-third-held"
        ],
        "expectBeat": "held-gate",
        "expectFlags": [
          "legendary.zamazenta.gate-armed"
        ]
      },
      {
        "addFlags": [
          "legendary.zamazenta.wave-first-held",
          "legendary.zamazenta.wave-second-held",
          "legendary.zamazenta.wave-third-held"
        ],
        "expectBeat": "wardens-tale",
        "expectFlags": [
          "legendary.zamazenta.held-gate",
          "legendary.zamazenta.pass-folk-safe",
          "legendary.zamazenta.shield-relic-woken"
        ]
      },
      {
        "addFlags": [
          "world.zamazenta.tablet-read",
          "world.zamazenta.heir-told"
        ],
        "expectBeat": "shield-gate",
        "expectFlags": [
          "legendary.zamazenta.tale-completed",
          "legendary.zamazenta.heir-doubt-resolved",
          "legendary.zamazenta.heirs-keep-watch",
          "legendary.zamazenta.gate-open"
        ]
      }
    ],
    "finalBeatId": "shield-gate",
    "finalTrialFlags": [
      "legendary.zamazenta.gate-lock-first-held",
      "legendary.zamazenta.gate-lock-second-held",
      "legendary.zamazenta.gate-lock-third-held",
      "legendary.zamazenta.wave-first-held",
      "legendary.zamazenta.wave-second-held",
      "legendary.zamazenta.wave-third-held",
      "world.zamazenta.tablet-read",
      "world.zamazenta.heir-told",
      "legendary.zamazenta.gate-armed",
      "legendary.zamazenta.held-gate",
      "legendary.zamazenta.pass-folk-safe",
      "legendary.zamazenta.shield-relic-woken",
      "legendary.zamazenta.tale-completed",
      "legendary.zamazenta.heir-doubt-resolved",
      "legendary.zamazenta.heirs-keep-watch",
      "legendary.zamazenta.gate-open"
    ],
    "ordered": [
      {
        "handlerId": "legendary.zamazenta.three-gate-locks",
        "interactionIds": [
          "zamazenta-gate-lock-first",
          "zamazenta-gate-lock-second",
          "zamazenta-gate-lock-third"
        ],
        "heldFlags": [
          "legendary.zamazenta.gate-lock-first-held",
          "legendary.zamazenta.gate-lock-second-held",
          "legendary.zamazenta.gate-lock-third-held"
        ],
        "resetFlags": [
          "legendary.zamazenta.gate-lock-first-unheld",
          "legendary.zamazenta.gate-lock-second-unheld",
          "legendary.zamazenta.gate-lock-third-unheld"
        ],
        "firstRuntime": {
          "zoneId": "spireward",
          "subAreaId": "pass",
          "anchorId": "pass-start",
          "objectId": "zamazenta-gate-lock-first",
          "beatId": "three-gate-locks",
          "heldFlag": "legendary.zamazenta.gate-lock-first-held"
        }
      },
      {
        "handlerId": "legendary.zamazenta.held-gate",
        "interactionIds": [
          "zamazenta-wave-first",
          "zamazenta-wave-second",
          "zamazenta-wave-third"
        ],
        "heldFlags": [
          "legendary.zamazenta.wave-first-held",
          "legendary.zamazenta.wave-second-held",
          "legendary.zamazenta.wave-third-held"
        ],
        "resetFlags": [
          "legendary.zamazenta.wave-first-unheld",
          "legendary.zamazenta.wave-second-unheld",
          "legendary.zamazenta.wave-third-unheld"
        ],
        "firstRuntime": {
          "zoneId": "spireward",
          "subAreaId": "pass",
          "anchorId": "pass-start",
          "objectId": "zamazenta-wave-first",
          "beatId": "held-gate",
          "heldFlag": "legendary.zamazenta.wave-first-held"
        }
      }
    ],
    "handlerDecls": [
      {
        "id": "legendary.zamazenta.three-gate-locks",
        "effectKinds": [
          "choose"
        ],
        "flags": [
          "legendary.zamazenta.gate-lock-first-held",
          "legendary.zamazenta.gate-lock-second-held",
          "legendary.zamazenta.gate-lock-third-held",
          "legendary.zamazenta.gate-lock-first-unheld",
          "legendary.zamazenta.gate-lock-second-unheld",
          "legendary.zamazenta.gate-lock-third-unheld"
        ]
      },
      {
        "id": "legendary.zamazenta.held-gate",
        "effectKinds": [
          "choose"
        ],
        "flags": [
          "legendary.zamazenta.wave-first-held",
          "legendary.zamazenta.wave-second-held",
          "legendary.zamazenta.wave-third-held",
          "legendary.zamazenta.wave-first-unheld",
          "legendary.zamazenta.wave-second-unheld",
          "legendary.zamazenta.wave-third-unheld"
        ]
      }
    ],
    "trialObjects": [
      {
        "mapId": "pass",
        "objectIds": [
          "zamazenta-empty-pedestal",
          "zamazenta-gate-mark",
          "zamazenta-star-wind",
          "zamazenta-gate-lock-first",
          "zamazenta-gate-lock-second",
          "zamazenta-gate-lock-third",
          "zamazenta-wave-first",
          "zamazenta-wave-second",
          "zamazenta-wave-third",
          "zamazenta-gate-tablet",
          "zamazenta-heir-tale"
        ]
      }
    ],
    "entranceApproach": {
      "tileX": 14,
      "tileY": 12,
      "direction": "left"
    },
    "fieldEntranceId": "pass-shield-gate-entrance",
    "fieldReturnAnchor": "pass-shield-gate-exit",
    "finalBeatItemId": "rusted-shield",
    "captureItemId": "rusted-shield",
    "scrollChoice": false
  },
  {
    "questId": "legendary.eternatus",
    "speciesId": "eternatus",
    "title": "The Second Star-Rain",
    "lairId": "meteor-field-lair",
    "level": 58,
    "roomId": "meteor-field-star-rain-well",
    "roomPrefix": "star-rain-well",
    "zoneId": "skyreach",
    "fieldMap": "meteor-field",
    "openFlag": "legendary.eternatus.star-core-open",
    "worldChangeFlag": "legendary.eternatus.star-rain-ends",
    "socialLeadInteractionId": "nim-talk",
    "environmentalLeadInteractionId": "eternatus-star-well",
    "beatIds": [
      "second-star-rain",
      "three-star-wells",
      "star-wardens-seal",
      "star-rain-descent",
      "star-rain-well"
    ],
    "beatRoles": [
      "lead",
      "trial",
      "trial",
      "trial",
      "confrontation"
    ],
    "signatureBeatId": "star-rain-descent",
    "signatureId": "legendary.eternatus.star-rain-descent",
    "leadWorldFlags": [
      "world.eternatus.star-counter-heard",
      "world.eternatus.star-prospector-heard",
      "world.eternatus.star-well-read",
      "world.eternatus.ring-wells-read",
      "world.eternatus.star-marks-read",
      "world.eternatus.crew-rigs-read"
    ],
    "progression": [
      {
        "addFlags": [
          "world.eternatus.star-counter-heard",
          "world.eternatus.star-prospector-heard",
          "world.eternatus.star-well-read",
          "world.eternatus.ring-wells-read",
          "world.eternatus.star-marks-read",
          "world.eternatus.crew-rigs-read"
        ],
        "expectBeat": "three-star-wells",
        "expectFlags": []
      },
      {
        "addFlags": [
          "legendary.eternatus.ring-well-first-held",
          "legendary.eternatus.ring-well-second-held",
          "legendary.eternatus.ring-well-third-held"
        ],
        "expectBeat": "star-wardens-seal",
        "expectFlags": [
          "legendary.eternatus.star-rain-thins",
          "legendary.eternatus.rigs-idle"
        ]
      },
      {
        "addFlags": [
          "legendary.eternatus.crater-stone-first-held",
          "legendary.eternatus.crater-stone-second-held",
          "legendary.eternatus.crater-stone-third-held",
          "world.eternatus.star-record-read"
        ],
        "expectBeat": "star-rain-descent",
        "expectFlags": [
          "legendary.eternatus.sealing-order-learned",
          "legendary.eternatus.seal-stones-recovered"
        ]
      },
      {
        "addFlags": [
          "legendary.eternatus.shaft-seal-first-held",
          "legendary.eternatus.shaft-seal-second-held",
          "legendary.eternatus.shaft-seal-third-held"
        ],
        "expectBeat": "star-rain-well",
        "expectFlags": [
          "legendary.eternatus.star-rain-descent",
          "legendary.eternatus.star-core-capped",
          "legendary.eternatus.star-rain-stilled",
          "legendary.eternatus.star-core-open"
        ]
      }
    ],
    "finalBeatId": "star-rain-well",
    "finalTrialFlags": [
      "legendary.eternatus.ring-well-first-held",
      "legendary.eternatus.ring-well-second-held",
      "legendary.eternatus.ring-well-third-held",
      "legendary.eternatus.crater-stone-first-held",
      "legendary.eternatus.crater-stone-second-held",
      "legendary.eternatus.crater-stone-third-held",
      "legendary.eternatus.shaft-seal-first-held",
      "legendary.eternatus.shaft-seal-second-held",
      "legendary.eternatus.shaft-seal-third-held",
      "world.eternatus.star-record-read",
      "legendary.eternatus.star-rain-thins",
      "legendary.eternatus.rigs-idle",
      "legendary.eternatus.sealing-order-learned",
      "legendary.eternatus.seal-stones-recovered",
      "legendary.eternatus.star-rain-descent",
      "legendary.eternatus.star-core-capped",
      "legendary.eternatus.star-rain-stilled",
      "legendary.eternatus.star-core-open"
    ],
    "ordered": [
      {
        "handlerId": "legendary.eternatus.three-star-wells",
        "interactionIds": [
          "eternatus-ring-well-seal-first",
          "eternatus-ring-well-seal-second",
          "eternatus-ring-well-seal-third"
        ],
        "heldFlags": [
          "legendary.eternatus.ring-well-first-held",
          "legendary.eternatus.ring-well-second-held",
          "legendary.eternatus.ring-well-third-held"
        ],
        "resetFlags": [
          "legendary.eternatus.ring-well-first-unheld",
          "legendary.eternatus.ring-well-second-unheld",
          "legendary.eternatus.ring-well-third-unheld"
        ],
        "firstRuntime": {
          "zoneId": "skyreach",
          "subAreaId": "meteor-field",
          "anchorId": "meteor-field-start",
          "objectId": "eternatus-ring-well-seal-first",
          "beatId": "three-star-wells",
          "heldFlag": "legendary.eternatus.ring-well-first-held"
        }
      },
      {
        "handlerId": "legendary.eternatus.star-wardens-seal",
        "interactionIds": [
          "eternatus-crater-stone-first",
          "eternatus-crater-stone-second",
          "eternatus-crater-stone-third"
        ],
        "heldFlags": [
          "legendary.eternatus.crater-stone-first-held",
          "legendary.eternatus.crater-stone-second-held",
          "legendary.eternatus.crater-stone-third-held"
        ],
        "resetFlags": [
          "legendary.eternatus.crater-stone-first-unheld",
          "legendary.eternatus.crater-stone-second-unheld",
          "legendary.eternatus.crater-stone-third-unheld"
        ],
        "firstRuntime": {
          "zoneId": "skyreach",
          "subAreaId": "meteor-field",
          "anchorId": "meteor-field-start",
          "objectId": "eternatus-crater-stone-first",
          "beatId": "star-wardens-seal",
          "heldFlag": "legendary.eternatus.crater-stone-first-held"
        }
      },
      {
        "handlerId": "legendary.eternatus.star-rain-descent",
        "interactionIds": [
          "eternatus-shaft-seal-first",
          "eternatus-shaft-seal-second",
          "eternatus-shaft-seal-third"
        ],
        "heldFlags": [
          "legendary.eternatus.shaft-seal-first-held",
          "legendary.eternatus.shaft-seal-second-held",
          "legendary.eternatus.shaft-seal-third-held"
        ],
        "resetFlags": [
          "legendary.eternatus.shaft-seal-first-unheld",
          "legendary.eternatus.shaft-seal-second-unheld",
          "legendary.eternatus.shaft-seal-third-unheld"
        ],
        "firstRuntime": {
          "zoneId": "skyreach",
          "subAreaId": "meteor-field",
          "anchorId": "meteor-field-start",
          "objectId": "eternatus-shaft-seal-first",
          "beatId": "star-rain-descent",
          "heldFlag": "legendary.eternatus.shaft-seal-first-held"
        }
      }
    ],
    "handlerDecls": [
      {
        "id": "legendary.eternatus.three-star-wells",
        "effectKinds": [
          "choose"
        ],
        "flags": [
          "legendary.eternatus.ring-well-first-held",
          "legendary.eternatus.ring-well-second-held",
          "legendary.eternatus.ring-well-third-held",
          "legendary.eternatus.ring-well-first-unheld",
          "legendary.eternatus.ring-well-second-unheld",
          "legendary.eternatus.ring-well-third-unheld"
        ]
      },
      {
        "id": "legendary.eternatus.star-wardens-seal",
        "effectKinds": [
          "choose"
        ],
        "flags": [
          "legendary.eternatus.crater-stone-first-held",
          "legendary.eternatus.crater-stone-second-held",
          "legendary.eternatus.crater-stone-third-held",
          "legendary.eternatus.crater-stone-first-unheld",
          "legendary.eternatus.crater-stone-second-unheld",
          "legendary.eternatus.crater-stone-third-unheld"
        ]
      },
      {
        "id": "legendary.eternatus.star-rain-descent",
        "effectKinds": [
          "choose"
        ],
        "flags": [
          "legendary.eternatus.shaft-seal-first-held",
          "legendary.eternatus.shaft-seal-second-held",
          "legendary.eternatus.shaft-seal-third-held",
          "legendary.eternatus.shaft-seal-first-unheld",
          "legendary.eternatus.shaft-seal-second-unheld",
          "legendary.eternatus.shaft-seal-third-unheld"
        ]
      }
    ],
    "trialObjects": [
      {
        "mapId": "meteor-field",
        "objectIds": [
          "eternatus-star-well",
          "eternatus-ring-wells",
          "eternatus-star-marks",
          "eternatus-crew-rigs",
          "eternatus-ring-well-seal-first",
          "eternatus-ring-well-seal-second",
          "eternatus-ring-well-seal-third",
          "eternatus-crater-stone-first",
          "eternatus-crater-stone-second",
          "eternatus-crater-stone-third",
          "eternatus-shaft-seal-first",
          "eternatus-shaft-seal-second",
          "eternatus-shaft-seal-third"
        ]
      },
      {
        "mapId": "cloudspire-observatory",
        "objectIds": [
          "eternatus-star-record"
        ]
      }
    ],
    "entranceApproach": {
      "tileX": 46,
      "tileY": 6,
      "direction": "left"
    },
    "fieldEntranceId": "meteor-field-star-rain-well-entrance",
    "fieldReturnAnchor": "meteor-field-star-rain-well-exit",
    "finalBeatItemId": null,
    "captureItemId": null,
    "scrollChoice": false
  },
  {
    "questId": "legendary.kubfu",
    "speciesId": "kubfu",
    "title": "The Dojo's Trial Bell",
    "lairId": "first-marker-lair",
    "level": 50,
    "roomId": "first-marker-trial-post",
    "roomPrefix": "trial-post",
    "zoneId": "spireward",
    "fieldMap": "south-foot",
    "openFlag": "legendary.kubfu.trial-post-open",
    "worldChangeFlag": "legendary.kubfu.dojo-cubs-return",
    "socialLeadInteractionId": "kestrel-talk",
    "environmentalLeadInteractionId": "kubfu-breath-board",
    "beatIds": [
      "dojos-trial-bell",
      "three-breaths",
      "two-fists",
      "cubs-trail",
      "trial-post"
    ],
    "beatRoles": [
      "lead",
      "trial",
      "trial",
      "trial",
      "confrontation"
    ],
    "signatureBeatId": "three-breaths",
    "signatureId": "legendary.kubfu.three-breaths",
    "leadWorldFlags": [
      "world.kubfu.dojo-master-heard",
      "world.kubfu.breath-board-read",
      "world.kubfu.trial-bell-read",
      "world.kubfu.dark-niche-read",
      "world.kubfu.water-niche-read"
    ],
    "progression": [
      {
        "addFlags": [
          "world.kubfu.dojo-master-heard",
          "world.kubfu.breath-board-read",
          "world.kubfu.trial-bell-read",
          "world.kubfu.dark-niche-read",
          "world.kubfu.water-niche-read"
        ],
        "expectBeat": "three-breaths",
        "expectFlags": []
      },
      {
        "addFlags": [
          "legendary.kubfu.breath-earth-held",
          "legendary.kubfu.breath-water-held",
          "legendary.kubfu.breath-air-held"
        ],
        "expectBeat": "two-fists",
        "expectFlags": [
          "legendary.kubfu.three-breaths",
          "legendary.kubfu.trial-bell-rung",
          "legendary.kubfu.two-fists-open"
        ]
      },
      {
        "addFlags": [
          "world.kubfu.dark-scroll-read",
          "world.kubfu.water-scroll-read",
          "legendary.kubfu.scroll-darkness"
        ],
        "expectBeat": "cubs-trail",
        "expectFlags": [
          "legendary.kubfu.cub-trail-open"
        ]
      },
      {
        "addFlags": [
          "legendary.kubfu.trail-breath-held",
          "legendary.kubfu.trail-stance-held",
          "legendary.kubfu.trail-strike-held"
        ],
        "expectBeat": "trial-post",
        "expectFlags": [
          "legendary.kubfu.trail-followed",
          "legendary.kubfu.first-marker-stair-open",
          "legendary.kubfu.trial-post-open"
        ]
      }
    ],
    "finalBeatId": "trial-post",
    "finalTrialFlags": [
      "legendary.kubfu.breath-earth-held",
      "legendary.kubfu.breath-water-held",
      "legendary.kubfu.breath-air-held",
      "legendary.kubfu.trail-breath-held",
      "legendary.kubfu.trail-stance-held",
      "legendary.kubfu.trail-strike-held",
      "world.kubfu.dark-scroll-read",
      "world.kubfu.water-scroll-read",
      "legendary.kubfu.scroll-darkness",
      "legendary.kubfu.three-breaths",
      "legendary.kubfu.trial-bell-rung",
      "legendary.kubfu.two-fists-open",
      "legendary.kubfu.cub-trail-open",
      "legendary.kubfu.trail-followed",
      "legendary.kubfu.first-marker-stair-open",
      "legendary.kubfu.trial-post-open"
    ],
    "ordered": [
      {
        "handlerId": "legendary.kubfu.three-breaths",
        "interactionIds": [
          "kubfu-breath-earth",
          "kubfu-breath-water",
          "kubfu-breath-air"
        ],
        "heldFlags": [
          "legendary.kubfu.breath-earth-held",
          "legendary.kubfu.breath-water-held",
          "legendary.kubfu.breath-air-held"
        ],
        "resetFlags": [
          "legendary.kubfu.breath-earth-unheld",
          "legendary.kubfu.breath-water-unheld",
          "legendary.kubfu.breath-air-unheld"
        ],
        "firstRuntime": {
          "zoneId": "spireward",
          "subAreaId": "pass",
          "anchorId": "pass-start",
          "objectId": "kubfu-breath-earth",
          "beatId": "three-breaths",
          "heldFlag": "legendary.kubfu.breath-earth-held"
        }
      },
      {
        "handlerId": "legendary.kubfu.cubs-trail",
        "interactionIds": [
          "kubfu-trail-breath",
          "kubfu-trail-stance",
          "kubfu-trail-strike"
        ],
        "heldFlags": [
          "legendary.kubfu.trail-breath-held",
          "legendary.kubfu.trail-stance-held",
          "legendary.kubfu.trail-strike-held"
        ],
        "resetFlags": [
          "legendary.kubfu.trail-breath-unheld",
          "legendary.kubfu.trail-stance-unheld",
          "legendary.kubfu.trail-strike-unheld"
        ],
        "firstRuntime": {
          "zoneId": "spireward",
          "subAreaId": "south-foot",
          "anchorId": "south-foot-start",
          "objectId": "kubfu-trail-breath",
          "beatId": "cubs-trail",
          "heldFlag": "legendary.kubfu.trail-breath-held"
        }
      }
    ],
    "handlerDecls": [
      {
        "id": "legendary.kubfu.three-breaths",
        "effectKinds": [
          "choose"
        ],
        "flags": [
          "legendary.kubfu.breath-earth-held",
          "legendary.kubfu.breath-water-held",
          "legendary.kubfu.breath-air-held",
          "legendary.kubfu.breath-earth-unheld",
          "legendary.kubfu.breath-water-unheld",
          "legendary.kubfu.breath-air-unheld"
        ]
      },
      {
        "id": "legendary.kubfu.cubs-trail",
        "effectKinds": [
          "choose"
        ],
        "flags": [
          "legendary.kubfu.trail-breath-held",
          "legendary.kubfu.trail-stance-held",
          "legendary.kubfu.trail-strike-held",
          "legendary.kubfu.trail-breath-unheld",
          "legendary.kubfu.trail-stance-unheld",
          "legendary.kubfu.trail-strike-unheld"
        ]
      },
      {
        "id": "legendary.kubfu.deliver-scroll",
        "effectKinds": [
          "grantItem"
        ],
        "flags": []
      }
    ],
    "trialObjects": [
      {
        "mapId": "pass",
        "objectIds": [
          "kubfu-breath-board",
          "kubfu-trial-bell",
          "kubfu-scroll-niche-darkness",
          "kubfu-scroll-niche-waters",
          "kubfu-breath-earth",
          "kubfu-breath-water",
          "kubfu-breath-air",
          "kubfu-dark-scroll",
          "kubfu-water-scroll",
          "kubfu-two-fists-choice"
        ]
      },
      {
        "mapId": "south-foot",
        "objectIds": [
          "kubfu-trail-breath",
          "kubfu-trail-stance",
          "kubfu-trail-strike"
        ]
      }
    ],
    "entranceApproach": {
      "tileX": 32,
      "tileY": 15,
      "direction": "up"
    },
    "fieldEntranceId": "south-foot-trial-post-entrance",
    "fieldReturnAnchor": "south-foot-trial-post-exit",
    "finalBeatItemId": null,
    "captureItemId": "scroll-of-darkness",
    "scrollChoice": true
  }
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

describe('Gen VIII-A authored quest records', () => {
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
      if (species.finalBeatItemId !== null) {
        expect(finalBeat.effects).toEqual(
          expect.arrayContaining([
            {
              grantItem: {
                itemId: species.finalBeatItemId,
                quantity: 1,
              },
            },
          ]),
        );
      } else {
        expect(serialized).not.toContain('grantItem');
      }
      expect(serialized).not.toContain('grantMoney');
      expect(serialized).not.toContain('grantFieldAbility');
      expect(serialized).not.toContain('discoverWaypoint');
      expect(serialized).not.toContain('setCompletionMark');
      if (species.scrollChoice) {
        expect(quest.handlerId).toBe('legendary.kubfu.deliver-scroll');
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

  it('uses a role-labelled one-off star-prospector for the Meteor Field crew', () => {
    const castEntry = JSON.parse(
      readFileSync(path.join(repoRoot, 'content/quests/cast.json'), 'utf8'),
    ).cast.find(
      (entry: { id?: string }) => entry.id === 'meteor-field-star-prospector',
    );
    expect(castEntry).toMatchObject({
      id: 'meteor-field-star-prospector',
      kind: 'one-off',
      overworldSpriteRow: 5,
      scriptId: 'meteor-field-star-prospector-talk-script',
    });
    const interaction = readInteraction('meteor-field-star-prospector-talk');
    expect(interaction.target).toEqual({
      kind: 'npc',
      castId: 'meteor-field-star-prospector',
    });
    expect(interaction.scriptId).toBe(
      'meteor-field-star-prospector-talk-script',
    );
    expect(interaction.effects).toEqual(
      expect.arrayContaining([
        { discoverQuest: 'legendary.eternatus' },
        { setFlag: 'world.eternatus.star-prospector-heard' },
      ]),
    );
    const script = JSON.parse(
      readFileSync(
        path.join(
          repoRoot,
          'content/quests/dialogue',
          'meteor-field-star-prospector-talk-script.json',
        ),
        'utf8',
      ),
    );
    expect(script.variants.at(-1)?.condition).toBeUndefined();
    expect(
      script.variants.some(
        (variant: { id?: string }) => variant.id === 'world',
      ),
    ).toBe(true);
  });
});

/* ------------------------------------------------------------------ */
/* Handlers                                                           */
/* ------------------------------------------------------------------ */

describe('Gen VIII-A trial handlers', () => {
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

  it('declares and implements the Kubfu Scroll capture handler', () => {
    expect(
      PRODUCTION_QUEST_HANDLER_REGISTRY.find(
        (candidate) => candidate.id === 'legendary.kubfu.deliver-scroll',
      ),
    ).toMatchObject({
      scope: 'legendary.kubfu',
      milestone: 'M3',
      allowedFlagWrites: [],
      allowedEffectKinds: ['grantItem'],
    });
    expect(
      typeof PRODUCTION_QUEST_HANDLER_IMPLEMENTATIONS[
        'legendary.kubfu.deliver-scroll'
      ],
    ).toBe('function');
  });

  it('grants only the locked Scroll and refuses a second Scroll of either kind', () => {
    const darkness = trialResult(
      'legendary.kubfu.deliver-scroll',
      'legendary.kubfu',
      ['legendary.kubfu.scroll-darkness'],
      'kubfu-capture',
    );
    expect(darkness).toMatchObject({
      ok: true,
      effects: [{ grantItem: { itemId: 'scroll-of-darkness', quantity: 1 } }],
    });
    const waters = trialResult(
      'legendary.kubfu.deliver-scroll',
      'legendary.kubfu',
      ['legendary.kubfu.scroll-waters'],
      'kubfu-capture',
    );
    expect(waters).toMatchObject({
      ok: true,
      effects: [{ grantItem: { itemId: 'scroll-of-waters', quantity: 1 } }],
    });
    expect(
      trialResult(
        'legendary.kubfu.deliver-scroll',
        'legendary.kubfu',
        [],
        'kubfu-capture',
      ),
    ).toMatchObject({ ok: true, effects: [] });
    for (const ownedItem of ['scroll-of-darkness', 'scroll-of-waters']) {
      const owned = replaceSaveBody(fixture, {
        bag: {
          items: [...fixture.bag.items, { itemId: ownedItem, quantity: 1 }],
          keyItems: fixture.bag.keyItems,
          tms: fixture.bag.tms,
        },
      });
      const result = runQuestHandler(
        {
          handlerId: 'legendary.kubfu.deliver-scroll',
          ownerQuestId: 'legendary.kubfu',
          snapshot: owned,
          facts: conditionFactsFromSave(owned),
        },
        PRODUCTION_QUEST_HANDLER_IMPLEMENTATIONS,
        PRODUCTION_QUEST_HANDLER_REGISTRY,
      );
      expect(result, ownedItem).toMatchObject({ ok: true, effects: [] });
    }
  });

  it('rejects the Scroll handler for another scope and without an implementation', () => {
    expect(
      trialResult(
        'legendary.kubfu.deliver-scroll',
        'legendary.zamazenta',
        [],
        'kubfu-capture',
      ),
    ).toMatchObject({ ok: false, reason: 'scope-mismatch' });
    const snapshot = replaceSaveBody(fixture, {});
    expect(
      runQuestHandler(
        {
          handlerId: 'legendary.kubfu.deliver-scroll',
          ownerQuestId: 'legendary.kubfu',
          snapshot,
          facts: conditionFactsFromSave(snapshot),
        },
        {},
        PRODUCTION_QUEST_HANDLER_REGISTRY,
      ),
    ).toMatchObject({ ok: false, reason: 'handler-unimplemented' });
  });
});

describe('Gen VIII-A beat progression', () => {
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

describe('Gen VIII-A confrontation rooms and lair wiring', () => {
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

async function reachPrompt(controller: AppController) {
  for (let guard = 0; guard < 20; guard += 1) {
    const view = selectDialogueView(controller.store.getState());
    if (view === null) {
      throw new Error('The choice dialogue closed before its prompt.');
    }
    if (view.kind === 'prompt') return view;
    controller.dispatch({ type: 'dialogue.advance' });
    await until(() => !controller.store.getState().busy);
  }
  throw new Error('The choice prompt was not reached.');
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

describe('Gen VIII-A runtime trials and capture', () => {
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
      for (const itemId of BATCH_ITEMS) {
        expect(bagQuantity(state.save!, itemId)).toBe(
          itemId === species.captureItemId ? 1 : 0,
        );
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
      for (const itemId of BATCH_ITEMS) {
        expect(bagQuantity(stored!, itemId)).toBe(
          itemId === species.captureItemId ? 1 : 0,
        );
      }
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
      for (const itemId of BATCH_ITEMS) {
        expect(bagQuantity(state.save!, itemId)).toBe(0);
      }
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

  it('locks one Scroll at the Two Fists, opens the cub trail, and delivers nothing yet', async () => {
    const species = SPECIES.find((candidate) => candidate.speciesId === 'kubfu')!;
    const snapshot = boostedSave(
      species,
      'two-fists',
      ['world.kubfu.dark-scroll-read', 'world.kubfu.water-scroll-read'],
      { zoneId: 'spireward', subAreaId: 'pass', anchorId: 'pass-start' },
    );
    const { controller } = await openJourney(snapshot);
    await faceAndInteractDismissingTriggers(
      controller,
      'kubfu-two-fists-choice',
      until,
    );
    const promptView = await reachPrompt(controller);
    expect(promptView.prompt?.options.map((option) => option.label)).toEqual([
      'Scroll of Darkness (Single Strike)',
      'Scroll of Waters (Rapid Strike)',
    ]);
    controller.dispatch({ type: 'dialogue.choose', optionIndex: 0 });
    await until(
      () =>
        controller.store.getState().dialogue === null &&
        !controller.store.getState().busy,
    );
    const state = controller.store.getState();
    expect(state.save?.flags).toContain('legendary.kubfu.scroll-darkness');
    expect(state.save?.flags).not.toContain('legendary.kubfu.scroll-waters');
    expect(state.save?.flags).toContain('legendary.kubfu.cub-trail-open');
    expect(state.save?.quests['legendary.kubfu']).toEqual({
      status: 'active',
      beatId: 'cubs-trail',
    });
    for (const itemId of BATCH_ITEMS) {
      expect(bagQuantity(state.save!, itemId)).toBe(0);
    }
    controller.dispose();
  });

  it('delivers the locked Scroll only on the Kubfu capture and never on a failed attempt', async () => {
    const species = SPECIES.find((candidate) => candidate.speciesId === 'kubfu')!;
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
    for (const itemId of BATCH_ITEMS) {
      expect(bagQuantity(state.save!, itemId)).toBe(0);
    }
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
    expect(bagQuantity(state.save!, 'scroll-of-darkness')).toBe(1);
    expect(bagQuantity(state.save!, 'scroll-of-waters')).toBe(0);
    expect(state.save?.quests[species.questId]).toEqual({
      status: 'complete',
      beatId: species.finalBeatId,
    });
    const stored = memory.stored.get('slot-1')?.[0]?.snapshot;
    expect(bagQuantity(stored!, 'scroll-of-darkness')).toBe(1);
    expect(bagQuantity(stored!, 'scroll-of-waters')).toBe(0);
    expect(
      stored?.uniqueSlots.find((slot) => slot.speciesId === species.speciesId)
        ?.state,
    ).toBe('acquired');
    expect(stored && validateSaveSnapshot(stored, content.facts)).toEqual([]);
    controller.dispose();
  });

  it('does not add a second Scroll when the bag already holds the other Scroll', async () => {
    const species = SPECIES.find((candidate) => candidate.speciesId === 'kubfu')!;
    const snapshot = boostedSave(
      species,
      species.finalBeatId,
      species.finalTrialFlags,
      {
        zoneId: species.zoneId,
        subAreaId: species.roomId,
        anchorId: `${species.roomPrefix}-entry`,
      },
      [{ itemId: 'scroll-of-waters', quantity: 1 }],
    );
    const { controller } = await openJourney(snapshot);
    await walkToUnique(controller);
    await captureUnique(controller);
    const state = controller.store.getState();
    expect(state.battle?.state.outcome).toMatchObject({ kind: 'captured' });
    expect(bagQuantity(state.save!, 'scroll-of-darkness')).toBe(0);
    expect(bagQuantity(state.save!, 'scroll-of-waters')).toBe(1);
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

describe('Gen VIII-A validator mutations', () => {
  it('emits QST-UNIQUE when Zacian drops acquireUnique', () => {
    const contentDir = copyProductionContent();
    editJson(questPath(contentDir, 'legendary.zacian'), (value) => {
      value.beats[4].effects = value.beats[4].effects.filter(
        (effect: any) => effect.acquireUnique === undefined,
      );
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-UNIQUE',
      'quests/legendary.zacian.json.beats[4].effects',
    );
  });

  it('emits QST-UNIQUE when Eternatus drifts from the Meteor Field level band', () => {
    const contentDir = copyProductionContent();
    editJson(questPath(contentDir, 'legendary.eternatus'), (value) => {
      value.uniqueEncounter.level = 57;
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-UNIQUE',
      'quests/legendary.eternatus.json.uniqueEncounter.level',
    );
  });

  it('emits QST-LEAD when Zacian loses its environmental lead source', () => {
    const contentDir = copyProductionContent();
    editJson(interactionPath(contentDir, 'zacian-empty-plinth'), (value) => {
      value.effects = value.effects.filter(
        (effect: any) => effect.discoverQuest === undefined,
      );
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-LEAD',
      'quests/legendary.zacian.json.leads[1].source',
    );
  });

  it('emits QST-HANDLER for an unregistered Zamazenta trial handler', () => {
    const contentDir = copyProductionContent();
    editJson(
      interactionPath(contentDir, 'zamazenta-gate-lock-first'),
      (value) => {
        value.handlerId = 'legendary.zamazenta.unknown';
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-HANDLER',
      'interactions/zamazenta-gate-lock-first.json.handlerId',
    );
  });

  it('emits QST-HANDLER for an unregistered Kubfu quest-level Scroll handler', () => {
    const contentDir = copyProductionContent();
    editJson(questPath(contentDir, 'legendary.kubfu'), (value) => {
      value.handlerId = 'legendary.kubfu.unknown';
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-HANDLER',
      'quests/legendary.kubfu.json.handlerId',
    );
  });

  it('emits QST-FLAG when the Eternatus ring-well handler stops producing its held flags', () => {
    const contentDir = copyProductionContent();
    for (const interactionId of [
      'eternatus-ring-well-seal-first',
      'eternatus-ring-well-seal-second',
      'eternatus-ring-well-seal-third',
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

  it('emits QST-GATE when Zamazenta progression reads a badge', () => {
    const contentDir = copyProductionContent();
    editJson(questPath(contentDir, 'legendary.zamazenta'), (value) => {
      value.beats[0].objectives[0].doneWhen = {
        all: [
          { flag: 'world.zamazenta.gate-warden-heard' },
          { badgeAtLeast: 1 },
        ],
      };
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-GATE',
      'quests/legendary.zamazenta.json.beats[0].objectives[0].doneWhen.all[1].badgeAtLeast',
    );
  });

  it('emits QST-HANDLER when a handler declares a write outside its flag owner scope', () => {
    const contentDir = copyProductionContent();
    editJson(flagsPath(contentDir), (value) => {
      const flag = value.flags.find(
        (entry: any) => entry.id === 'legendary.zacian.illusion-mark-first-held',
      );
      flag.owner = 'world';
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-HANDLER',
      expect.stringContaining(
        'handlers.legendary.zacian.three-illusion-marks.allowedFlagWrites',
      ),
    );
  });
});
