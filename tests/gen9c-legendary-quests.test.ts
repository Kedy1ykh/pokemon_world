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
  waitUntil(predicate, 'The expected Gen IX-C state was not reached.');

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
  readonly lairId?: string;
  readonly seamLayer?: string;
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
  readonly trialObjects: readonly {
    readonly mapId: string;
    readonly objectIds: readonly string[];
  }[];
  readonly fieldEntranceId: string;
  readonly fieldReturnAnchor: string;
}

const held = (quest: string, steps: readonly string[]): string[] =>
  steps.map((step) => `${quest}.${step}-held`);
const unheld = (quest: string, steps: readonly string[]): string[] =>
  steps.map((step) => `${quest}.${step}-unheld`);

const P = 'mythical.pecharunt';
const K = 'legendary.koraidon';
const M = 'legendary.miraidon';
const T = 'legendary.terapagos';

const P_BOWL = held(P, ['bowl-first', 'bowl-second', 'bowl-third']);
const P_BOWL_RESET = unheld(P, ['bowl-first', 'bowl-second', 'bowl-third']);
const P_CAIRN = held(P, ['cairn-first', 'cairn-second', 'cairn-third']);
const P_CAIRN_RESET = unheld(P, ['cairn-first', 'cairn-second', 'cairn-third']);
const P_GATE = held(P, ['gate-first', 'gate-second', 'gate-third']);
const P_GATE_RESET = unheld(P, ['gate-first', 'gate-second', 'gate-third']);
const K_ECHO = held(K, ['past-echo-first', 'past-echo-second', 'past-echo-third']);
const K_ECHO_RESET = unheld(K, [
  'past-echo-first',
  'past-echo-second',
  'past-echo-third',
]);
const K_STONE = held(K, ['era-stone-first', 'era-stone-second', 'era-stone-third']);
const K_STONE_RESET = unheld(K, [
  'era-stone-first',
  'era-stone-second',
  'era-stone-third',
]);
const M_CHARGE = held(M, [
  'charge-stone-first',
  'charge-stone-second',
  'charge-stone-third',
]);
const M_CHARGE_RESET = unheld(M, [
  'charge-stone-first',
  'charge-stone-second',
  'charge-stone-third',
]);
const M_JUNCTION = held(M, ['junction-first', 'junction-second', 'junction-third']);
const M_JUNCTION_RESET = unheld(M, [
  'junction-first',
  'junction-second',
  'junction-third',
]);
const T_SHELF = held(T, ['shelf-first', 'shelf-second', 'shelf-third']);
const T_SHELF_RESET = unheld(T, ['shelf-first', 'shelf-second', 'shelf-third']);
const T_VALVE = held(T, ['valve-first', 'valve-second', 'valve-third']);
const T_VALVE_RESET = unheld(T, ['valve-first', 'valve-second', 'valve-third']);
const T_RING = held(T, ['age-ring-first', 'age-ring-second', 'age-ring-third']);
const T_RING_RESET = unheld(T, [
  'age-ring-first',
  'age-ring-second',
  'age-ring-third',
]);

const SPECIES: readonly SpeciesCase[] = [
  {
    questId: P,
    speciesId: 'pecharunt',
    title: 'The Never-Rotting Peach',
    lairId: 'haunted-grove-lair',
    level: 14,
    roomId: 'haunted-grove-never-rotting-grove',
    roomPrefix: 'never-rotting-grove',
    zoneId: 'glimmerwood',
    fieldMap: 'haunted-grove',
    openFlag: `${P}.grove-open`,
    worldChangeFlag: `${P}.grove-settled`,
    socialLeadInteractionId: 'pecharunt-antique-shop-keeper-talk',
    environmentalLeadInteractionId: 'pecharunt-mochi-crumbs',
    beatIds: [
      'never-rotting-peach',
      'request-table',
      'mochi-trail',
      'rolling-peach',
      'never-rotting-grove',
    ],
    beatRoles: ['lead', 'trial', 'trial', 'trial', 'confrontation'],
    signatureBeatId: 'rolling-peach',
    signatureId: `${P}.rolling-peach`,
    leadWorldFlags: [
      'world.pecharunt.antique-shop-keeper-heard',
      'world.pecharunt.display-stand-read',
      'world.pecharunt.mochi-crumbs-read',
      'world.pecharunt.orchard-path-read',
      'world.pecharunt.request-table-read',
    ],
    progression: [
      {
        addFlags: [
          'world.pecharunt.antique-shop-keeper-heard',
          'world.pecharunt.display-stand-read',
          'world.pecharunt.mochi-crumbs-read',
          'world.pecharunt.orchard-path-read',
          'world.pecharunt.request-table-read',
        ],
        expectBeat: 'request-table',
        expectFlags: [],
      },
      {
        addFlags: P_BOWL,
        expectBeat: 'mochi-trail',
        expectFlags: [`${P}.grove-path-learned`],
      },
      {
        addFlags: P_CAIRN,
        expectBeat: 'rolling-peach',
        expectFlags: [`${P}.grove-open`],
      },
      {
        addFlags: P_GATE,
        expectBeat: 'never-rotting-grove',
        expectFlags: [`${P}.shell-in-pit`],
      },
    ],
    finalBeatId: 'never-rotting-grove',
    finalTrialFlags: [
      ...P_BOWL,
      ...P_CAIRN,
      ...P_GATE,
      `${P}.grove-path-learned`,
      `${P}.grove-open`,
      `${P}.shell-in-pit`,
    ],
    ordered: [
      {
        handlerId: `${P}.request-table`,
        interactionIds: [
          'pecharunt-bowl-first',
          'pecharunt-bowl-second',
          'pecharunt-bowl-third',
        ],
        heldFlags: P_BOWL,
        resetFlags: P_BOWL_RESET,
        firstRuntime: {
          zoneId: 'harborline',
          subAreaId: 'market-port-antique-shop',
          anchorId: 'antique-shop-start',
          objectId: 'pecharunt-bowl-first',
          beatId: 'request-table',
          heldFlag: `${P}.bowl-first-held`,
        },
      },
      {
        handlerId: `${P}.mochi-trail`,
        interactionIds: [
          'pecharunt-cairn-first',
          'pecharunt-cairn-second',
          'pecharunt-cairn-third',
        ],
        heldFlags: P_CAIRN,
        resetFlags: P_CAIRN_RESET,
        firstRuntime: {
          zoneId: 'glimmerwood',
          subAreaId: 'haunted-grove',
          anchorId: 'haunted-grove-start',
          objectId: 'pecharunt-cairn-first',
          beatId: 'mochi-trail',
          heldFlag: `${P}.cairn-first-held`,
        },
      },
      {
        handlerId: `${P}.rolling-peach`,
        interactionIds: [
          'pecharunt-gate-first',
          'pecharunt-gate-second',
          'pecharunt-gate-third',
        ],
        heldFlags: P_GATE,
        resetFlags: P_GATE_RESET,
        firstRuntime: {
          zoneId: 'glimmerwood',
          subAreaId: 'haunted-grove-never-rotting-grove',
          anchorId: 'never-rotting-grove-start',
          objectId: 'pecharunt-gate-first',
          beatId: 'rolling-peach',
          heldFlag: `${P}.gate-first-held`,
        },
      },
    ],
    trialObjects: [
      {
        mapId: 'market-port-antique-shop',
        objectIds: [
          'pecharunt-display-stand',
          'pecharunt-mochi-crumbs',
          'pecharunt-request-table',
          'pecharunt-bowl-first',
          'pecharunt-bowl-second',
          'pecharunt-bowl-third',
        ],
      },
      {
        mapId: 'haunted-grove',
        objectIds: [
          'pecharunt-orchard-path',
          'pecharunt-offering-stone',
          'pecharunt-cairn-first',
          'pecharunt-cairn-second',
          'pecharunt-cairn-third',
        ],
      },
      {
        mapId: 'haunted-grove-never-rotting-grove',
        objectIds: [
          'pecharunt-gate-first',
          'pecharunt-gate-second',
          'pecharunt-gate-third',
        ],
      },
    ],
    fieldEntranceId: 'haunted-grove-never-rotting-grove-entrance',
    fieldReturnAnchor: 'haunted-grove-never-rotting-grove-exit',
  },
  {
    questId: K,
    speciesId: 'koraidon',
    title: "The Rift's Roost",
    seamLayer: 'rift',
    level: 70,
    roomId: 'seam-rift-ancient-roost',
    roomPrefix: 'ancient-roost',
    zoneId: 'seam',
    fieldMap: 'seam-rift',
    openFlag: `${K}.ancient-roost-open`,
    worldChangeFlag: `${K}.rift-loop-broken`,
    socialLeadInteractionId: 'emrys-talk',
    environmentalLeadInteractionId: 'koraidon-claw-marks',
    beatIds: ['rifts-roost', 'past-echo', 'two-kings-standoff', 'ancient-roost'],
    beatRoles: ['lead', 'trial', 'trial', 'confrontation'],
    signatureBeatId: 'two-kings-standoff',
    signatureId: `${K}.two-kings-standoff`,
    leadWorldFlags: [
      'world.koraidon.researcher-heard',
      'world.koraidon.claw-marks-read',
      'world.koraidon.nest-read',
    ],
    progression: [
      {
        addFlags: [
          'world.koraidon.researcher-heard',
          'world.koraidon.claw-marks-read',
          'world.koraidon.nest-read',
        ],
        expectBeat: 'past-echo',
        expectFlags: [],
      },
      {
        addFlags: K_ECHO,
        expectBeat: 'two-kings-standoff',
        expectFlags: [`${K}.ancient-roost-open`],
      },
      {
        addFlags: K_STONE,
        expectBeat: 'ancient-roost',
        expectFlags: [`${K}.standoff-broken`],
      },
    ],
    finalBeatId: 'ancient-roost',
    finalTrialFlags: [
      ...K_ECHO,
      ...K_STONE,
      `${K}.ancient-roost-open`,
      `${K}.standoff-broken`,
    ],
    ordered: [
      {
        handlerId: `${K}.past-echo`,
        interactionIds: [
          'koraidon-past-echo-first',
          'koraidon-past-echo-second',
          'koraidon-past-echo-third',
        ],
        heldFlags: K_ECHO,
        resetFlags: K_ECHO_RESET,
        firstRuntime: {
          zoneId: 'seam',
          subAreaId: 'rift',
          anchorId: 'seam-rift-start',
          objectId: 'koraidon-past-echo-first',
          beatId: 'past-echo',
          heldFlag: `${K}.past-echo-first-held`,
        },
      },
      {
        handlerId: `${K}.two-kings-standoff`,
        interactionIds: [
          'koraidon-era-stone-first',
          'koraidon-era-stone-second',
          'koraidon-era-stone-third',
        ],
        heldFlags: K_STONE,
        resetFlags: K_STONE_RESET,
        firstRuntime: {
          zoneId: 'seam',
          subAreaId: 'seam-rift-ancient-roost',
          anchorId: 'ancient-roost-start',
          objectId: 'koraidon-era-stone-first',
          beatId: 'two-kings-standoff',
          heldFlag: `${K}.era-stone-first-held`,
        },
      },
    ],
    trialObjects: [
      {
        mapId: 'seam-rift',
        objectIds: [
          'koraidon-claw-marks',
          'koraidon-roost-nest',
          'koraidon-past-echo-first',
          'koraidon-past-echo-second',
          'koraidon-past-echo-third',
        ],
      },
      {
        mapId: 'seam-rift-ancient-roost',
        objectIds: [
          'koraidon-era-stone-first',
          'koraidon-era-stone-second',
          'koraidon-era-stone-third',
        ],
      },
    ],
    fieldEntranceId: 'seam-rift-ancient-roost-entrance',
    fieldReturnAnchor: 'seam-rift-ancient-roost-exit',
  },
  {
    questId: M,
    speciesId: 'miraidon',
    title: 'The Iron Serpent',
    seamLayer: 'rift',
    level: 70,
    roomId: 'seam-rift-future-roost',
    roomPrefix: 'future-roost',
    zoneId: 'seam',
    fieldMap: 'seam-rift',
    openFlag: `${M}.future-roost-open`,
    worldChangeFlag: `${M}.future-side-steadied`,
    socialLeadInteractionId: 'emrys-talk',
    environmentalLeadInteractionId: 'miraidon-charge-scars',
    beatIds: ['iron-serpent', 'future-echo', 'currents-ground', 'future-roost'],
    beatRoles: ['lead', 'trial', 'trial', 'confrontation'],
    signatureBeatId: 'currents-ground',
    signatureId: `${M}.currents-ground`,
    leadWorldFlags: [
      'world.miraidon.researcher-heard',
      'world.miraidon.charge-scars-read',
      'world.miraidon.light-trails-read',
    ],
    progression: [
      {
        addFlags: [
          'world.miraidon.researcher-heard',
          'world.miraidon.charge-scars-read',
          'world.miraidon.light-trails-read',
        ],
        expectBeat: 'future-echo',
        expectFlags: [],
      },
      {
        addFlags: M_CHARGE,
        expectBeat: 'currents-ground',
        expectFlags: [`${M}.future-roost-open`],
      },
      {
        addFlags: M_JUNCTION,
        expectBeat: 'future-roost',
        expectFlags: [`${M}.roost-steady`],
      },
    ],
    finalBeatId: 'future-roost',
    finalTrialFlags: [
      ...M_CHARGE,
      ...M_JUNCTION,
      `${M}.future-roost-open`,
      `${M}.roost-steady`,
    ],
    ordered: [
      {
        handlerId: `${M}.future-echo`,
        interactionIds: [
          'miraidon-charge-stone-first',
          'miraidon-charge-stone-second',
          'miraidon-charge-stone-third',
        ],
        heldFlags: M_CHARGE,
        resetFlags: M_CHARGE_RESET,
        firstRuntime: {
          zoneId: 'seam',
          subAreaId: 'rift',
          anchorId: 'seam-rift-start',
          objectId: 'miraidon-charge-stone-first',
          beatId: 'future-echo',
          heldFlag: `${M}.charge-stone-first-held`,
        },
      },
      {
        handlerId: `${M}.currents-ground`,
        interactionIds: [
          'miraidon-junction-first',
          'miraidon-junction-second',
          'miraidon-junction-third',
        ],
        heldFlags: M_JUNCTION,
        resetFlags: M_JUNCTION_RESET,
        firstRuntime: {
          zoneId: 'seam',
          subAreaId: 'seam-rift-future-roost',
          anchorId: 'future-roost-start',
          objectId: 'miraidon-junction-first',
          beatId: 'currents-ground',
          heldFlag: `${M}.junction-first-held`,
        },
      },
    ],
    trialObjects: [
      {
        mapId: 'seam-rift',
        objectIds: [
          'miraidon-charge-scars',
          'miraidon-light-trails',
          'miraidon-charge-stone-first',
          'miraidon-charge-stone-second',
          'miraidon-charge-stone-third',
        ],
      },
      {
        mapId: 'seam-rift-future-roost',
        objectIds: [
          'miraidon-junction-first',
          'miraidon-junction-second',
          'miraidon-junction-third',
        ],
      },
    ],
    fieldEntranceId: 'seam-rift-future-roost-entrance',
    fieldReturnAnchor: 'seam-rift-future-roost-exit',
  },
  {
    questId: T,
    speciesId: 'terapagos',
    title: 'The Crystal Choir',
    lairId: 'crystal-gallery-lair',
    level: 64,
    roomId: 'crystal-gallery-sleeping-prism',
    roomPrefix: 'sleeping-prism',
    zoneId: 'deepreach',
    fieldMap: 'crystal-gallery',
    openFlag: `${T}.prism-chamber-open`,
    worldChangeFlag: `${T}.crystal-choir-settled`,
    socialLeadInteractionId: 'emrys-talk',
    environmentalLeadInteractionId: 'terapagos-singing-crystals',
    beatIds: [
      'crystal-choir',
      'crystal-steps',
      'harness',
      'long-sleeps-end',
      'sleeping-prism',
    ],
    beatRoles: ['lead', 'trial', 'trial', 'trial', 'confrontation'],
    signatureBeatId: 'long-sleeps-end',
    signatureId: `${T}.long-sleeps-end`,
    leadWorldFlags: [
      'world.terapagos.researcher-heard',
      'world.terapagos.epigrapher-heard',
      'world.terapagos.singing-crystals-read',
      'world.terapagos.old-book-read',
      'world.terapagos.hour-crystal-glints-read',
      'world.terapagos.shell-age-rings-read',
    ],
    progression: [
      {
        addFlags: [
          'world.terapagos.researcher-heard',
          'world.terapagos.epigrapher-heard',
          'world.terapagos.singing-crystals-read',
          'world.terapagos.old-book-read',
          'world.terapagos.hour-crystal-glints-read',
          'world.terapagos.shell-age-rings-read',
        ],
        expectBeat: 'crystal-steps',
        expectFlags: [],
      },
      {
        addFlags: T_SHELF,
        expectBeat: 'harness',
        expectFlags: [`${T}.prism-chamber-open`],
      },
      {
        addFlags: T_VALVE,
        expectBeat: 'long-sleeps-end',
        expectFlags: [`${T}.harness-locked`, `${T}.scholar-agreed`],
      },
      {
        addFlags: T_RING,
        expectBeat: 'sleeping-prism',
        expectFlags: [`${T}.shell-softened`],
      },
    ],
    finalBeatId: 'sleeping-prism',
    finalTrialFlags: [
      ...T_SHELF,
      ...T_VALVE,
      ...T_RING,
      `${T}.prism-chamber-open`,
      `${T}.harness-locked`,
      `${T}.scholar-agreed`,
      `${T}.shell-softened`,
    ],
    ordered: [
      {
        handlerId: `${T}.crystal-steps`,
        interactionIds: [
          'terapagos-shelf-first',
          'terapagos-shelf-second',
          'terapagos-shelf-third',
        ],
        heldFlags: T_SHELF,
        resetFlags: T_SHELF_RESET,
        firstRuntime: {
          zoneId: 'deepreach',
          subAreaId: 'crystal-gallery',
          anchorId: 'crystal-gallery-start',
          objectId: 'terapagos-shelf-first',
          beatId: 'crystal-steps',
          heldFlag: `${T}.shelf-first-held`,
        },
      },
      {
        handlerId: `${T}.harness`,
        interactionIds: [
          'terapagos-valve-first',
          'terapagos-valve-second',
          'terapagos-valve-third',
        ],
        heldFlags: T_VALVE,
        resetFlags: T_VALVE_RESET,
        firstRuntime: {
          zoneId: 'deepreach',
          subAreaId: 'crystal-gallery-sleeping-prism',
          anchorId: 'sleeping-prism-start',
          objectId: 'terapagos-valve-first',
          beatId: 'harness',
          heldFlag: `${T}.valve-first-held`,
        },
      },
      {
        handlerId: `${T}.long-sleeps-end`,
        interactionIds: [
          'terapagos-age-ring-first',
          'terapagos-age-ring-second',
          'terapagos-age-ring-third',
        ],
        heldFlags: T_RING,
        resetFlags: T_RING_RESET,
        firstRuntime: {
          zoneId: 'deepreach',
          subAreaId: 'crystal-gallery-sleeping-prism',
          anchorId: 'sleeping-prism-start',
          objectId: 'terapagos-age-ring-first',
          beatId: 'long-sleeps-end',
          heldFlag: `${T}.age-ring-first-held`,
        },
      },
    ],
    trialObjects: [
      {
        mapId: 'crystal-gallery',
        objectIds: [
          'terapagos-singing-crystals',
          'terapagos-old-book',
          'terapagos-hour-crystal-glints',
          'terapagos-shell-age-rings',
          'terapagos-shelf-first',
          'terapagos-shelf-second',
          'terapagos-shelf-third',
        ],
      },
      {
        mapId: 'crystal-gallery-sleeping-prism',
        objectIds: [
          'terapagos-valve-first',
          'terapagos-valve-second',
          'terapagos-valve-third',
          'terapagos-age-ring-first',
          'terapagos-age-ring-second',
          'terapagos-age-ring-third',
        ],
      },
    ],
    fieldEntranceId: 'crystal-gallery-sleeping-prism-entrance',
    fieldReturnAnchor: 'crystal-gallery-sleeping-prism-exit',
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

/* ------------------------------------------------------------------ */
/* Authored content                                                   */
/* ------------------------------------------------------------------ */

describe('Gen IX-C authored quest records', () => {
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
          site: species.lairId
            ? { lairId: species.lairId }
            : { seamLayer: species.seamLayer },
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
      expect(serialized).not.toContain('recordDiscovery');
      expect(serialized).not.toContain('grantMoney');
      expect(serialized).not.toContain('grantFieldAbility');
      expect(serialized).not.toContain('discoverWaypoint');
      expect(serialized).not.toContain('setCompletionMark');
      expect(quest.handlerId).toBeUndefined();
      expect(finalBeat.handlerId).toBeUndefined();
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

  it('keeps the antique-shop keeper a role-labelled one-off and reuses the existing talk interactions', () => {
    const cast = JSON.parse(
      readFileSync(path.join(repoRoot, 'content/quests/cast.json'), 'utf8'),
    ).cast as readonly {
      readonly id: string;
      readonly kind: string;
      readonly scriptId?: string;
    }[];
    expect(cast.find((entry) => entry.id === 'antique-shop-keeper')).toMatchObject({
      kind: 'one-off',
      scriptId: 'pecharunt-antique-shop-keeper-talk-script',
    });
    const emrys = readInteraction('emrys-talk');
    expect(emrys.effects).toEqual(
      expect.arrayContaining([
        { discoverQuest: K },
        { setFlag: 'world.koraidon.researcher-heard' },
        { discoverQuest: M },
        { setFlag: 'world.miraidon.researcher-heard' },
        { discoverQuest: T },
        { setFlag: 'world.terapagos.researcher-heard' },
      ]),
    );
    const quill = readInteraction('quill-talk');
    expect(quill.effects).toEqual(
      expect.arrayContaining([
        { discoverQuest: T },
        { setFlag: 'world.terapagos.epigrapher-heard' },
      ]),
    );
    const npcTargets = (castId: string): string[] => {
      const dir = path.join(repoRoot, 'content/quests/interactions');
      return readdirSync(dir)
        .filter((name) => name.endsWith('.json'))
        .map((name) => JSON.parse(readFileSync(path.join(dir, name), 'utf8')))
        .filter(
          (record: InteractionRecord) =>
            record.target.kind === 'npc' && record.target.castId === castId,
        )
        .map((record: InteractionRecord) => record.id)
        .sort();
    };
    expect(npcTargets('emrys')).toEqual(['emrys-file-log', 'emrys-talk']);
    expect(npcTargets('quill')).toEqual(['quill-fair-copy-return', 'quill-talk']);
    expect(npcTargets('antique-shop-keeper')).toEqual([
      'pecharunt-antique-shop-keeper-talk',
    ]);
  });
});

/* ------------------------------------------------------------------ */
/* Handlers                                                           */
/* ------------------------------------------------------------------ */

describe('Gen IX-C trial handlers', () => {
  for (const species of SPECIES) {
    it(`${species.speciesId} declares, implements, and scopes its content handlers`, () => {
      for (const ordered of species.ordered) {
        const declaration = PRODUCTION_QUEST_HANDLER_REGISTRY.find(
          (candidate) => candidate.id === ordered.handlerId,
        );
        expect(declaration).toMatchObject({
          scope: species.questId,
          milestone: 'M3',
          allowedEffectKinds: ['choose'],
        });
        expect([...(declaration?.allowedFlagWrites ?? [])].sort()).toEqual(
          [...ordered.heldFlags, ...ordered.resetFlags].sort(),
        );
        expect(
          typeof PRODUCTION_QUEST_HANDLER_IMPLEMENTATIONS[ordered.handlerId],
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
          const heldFlag = flagById.get(ordered.heldFlags[index]!);
          const resetFlag = flagById.get(ordered.resetFlags[index]!);
          expect(heldFlag?.initial).toBe(false);
          expect(resetFlag?.initial).toBe(false);
          expect(heldFlag?.group).toBeDefined();
          expect(heldFlag?.group).toBe(resetFlag?.group);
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
});

/* ------------------------------------------------------------------ */
/* Beat progression                                                   */
/* ------------------------------------------------------------------ */

describe('Gen IX-C beat progression', () => {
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
/* Maps and rooms                                                     */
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

function entranceApproach(
  map: RuntimeMapRecord,
  entranceId: string,
  reachable: ReadonlySet<string>,
): {
  readonly tileX: number;
  readonly tileY: number;
  readonly facing: 'up' | 'down' | 'left' | 'right';
  readonly direction: 'up' | 'down' | 'left' | 'right';
} {
  const entrance = map.objects.find((object) => object.id === entranceId);
  if (entrance === undefined || entrance.kind !== 'transition') {
    throw new Error(`Missing entrance transition ${entranceId}.`);
  }
  const bounds = objectTileBounds(map, entrance);
  for (let tileX = bounds.minX; tileX <= bounds.maxX; tileX += 1) {
    for (let tileY = bounds.minY; tileY <= bounds.maxY; tileY += 1) {
      for (const [dx, dy, direction] of [
        [1, 0, 'right'],
        [-1, 0, 'left'],
        [0, 1, 'down'],
        [0, -1, 'up'],
      ] as const) {
        const standX = tileX - dx;
        const standY = tileY - dy;
        if (!reachable.has(`${standX},${standY}`)) continue;
        const coveredByTransition = map.objects.some(
          (object) =>
            object.kind === 'transition' &&
            standX >= Math.floor(object.x / map.tileWidth) &&
            standX <= Math.ceil((object.x + object.width) / map.tileWidth) - 1 &&
            standY >= Math.floor(object.y / map.tileHeight) &&
            standY <= Math.ceil((object.y + object.height) / map.tileHeight) - 1,
        );
        if (coveredByTransition) continue;
        return { tileX: standX, tileY: standY, facing: direction, direction };
      }
    }
  }
  throw new Error(`No reachable approach to ${entranceId}.`);
}

describe('Gen IX-C confrontation rooms and lair wiring', () => {
  for (const species of SPECIES) {
    it(`${species.speciesId} gates the lair entrance and authors one interior room with the unique node`, async () => {
      const quest = questsById.get(species.questId)!;
      const field = await world.loadMap(species.fieldMap);
      const entrance = field.objects.find(
        (object) => object.id === species.fieldEntranceId,
      );
      expect(entrance).toMatchObject({
        kind: 'transition',
        trigger: 'enter',
        visibleWhenFlag: species.openFlag,
        target: {
          zoneId: species.zoneId,
          subAreaId: species.roomId,
          anchorId: `${species.roomPrefix}-entry`,
        },
      });
      if (species.lairId !== undefined) {
        expect(field.objects).toContainEqual(
          expect.objectContaining({
            kind: 'site',
            id: species.lairId,
            siteKind: 'lair',
          }),
        );
        expect(quest.uniqueEncounter.site).toEqual({
          lairId: species.lairId,
        });
      } else {
        expect(field.objects.some((object) => object.kind === 'site' && object.siteKind === 'lair')).toBe(false);
        expect(quest.uniqueEncounter.site).toEqual({
          seamLayer: species.seamLayer,
        });
      }
      expect(field.spawns).toContainEqual(
        expect.objectContaining({
          role: 'entry',
          anchorId: species.fieldReturnAnchor,
        }),
      );

      const start = field.spawns.find((spawn) => spawn.role === 'player-start')!;
      const reachable = reachableTiles(field, start);
      const approach = entranceApproach(field, species.fieldEntranceId, reachable);
      expect(
        stepPlayer(field, approach, approach.direction, new Set()).transition,
      ).toBeNull();
      expect(
        stepPlayer(
          field,
          approach,
          approach.direction,
          new Set([species.openFlag]),
        ).transition?.id,
      ).toBe(species.fieldEntranceId);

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
            subAreaId: species.seamLayer ?? species.fieldMap,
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
          object.kind === 'transition' && object.id === `${species.roomPrefix}-exit`,
      );
      if (exit === undefined || exit.kind !== 'transition') {
        throw new Error(`Missing ${species.roomPrefix}-exit transition.`);
      }
      expect(adjacentReachable(objectTileBounds(room, exit), reachable)).toBe(true);

      for (const group of species.trialObjects) {
        const map = await world.loadMap(group.mapId);
        const start = map.spawns.find((spawn) => spawn.role === 'player-start')!;
        const mapReachable = reachableTiles(map, start);
        for (const objectId of group.objectIds) {
          const object = map.objects.find((candidate) => candidate.id === objectId);
          expect(object, `${group.mapId}.${objectId}`).toBeDefined();
          if (object === undefined || object.kind === 'light') {
            throw new Error(`Missing interactable ${group.mapId}.${objectId}.`);
          }
          expect(
            adjacentReachable(objectTileBounds(map, object), mapReachable),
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
          quests: { [species.questId]: { status: 'active', beatId } },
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
          [species.questId]: { status: 'active', beatId: species.finalBeatId },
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
      const acquired = speciesSlot(confrontation, species.speciesId, 'acquired');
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

  it('authors the antique shop as a reachable Harborline interior with the keeper, stand, table, and bowls', async () => {
    const shop = await world.loadMap('market-port-antique-shop');
    expect(shop).toMatchObject({
      zoneId: 'harborline',
      subAreaId: 'market-port-antique-shop',
      environment: 'interior',
    });
    const index = world.worldIndexByMapId['market-port-antique-shop'];
    expect(index).toMatchObject({ fastTravel: 'disabled' });
    expect(index?.fastTravelReason).toBeTruthy();
    const start = shop.spawns.find((spawn) => spawn.role === 'player-start')!;
    const reachable = reachableTiles(shop, start);
    for (const objectId of [
      'pecharunt-display-stand',
      'pecharunt-mochi-crumbs',
      'pecharunt-request-table',
      'pecharunt-bowl-first',
      'pecharunt-bowl-second',
      'pecharunt-bowl-third',
    ]) {
      const object = shop.objects.find((candidate) => candidate.id === objectId);
      if (object === undefined || object.kind === 'light') {
        throw new Error(`Missing shop object ${objectId}.`);
      }
      expect(adjacentReachable(objectTileBounds(shop, object), reachable)).toBe(true);
    }
    expect(
      shop.objects.some(
        (object) => object.kind === 'npc' && object.id === 'antique-shop-keeper',
      ),
    ).toBe(true);
    const market = await world.loadMap('market-port');
    expect(
      market.objects.find(
        (object) => object.id === 'market-antique-shop-entrance',
      ),
    ).toMatchObject({
      kind: 'transition',
      trigger: 'enter',
      target: {
        zoneId: 'harborline',
        subAreaId: 'market-port-antique-shop',
        anchorId: 'antique-shop-entry',
      },
    });
    expect(market.spawns).toContainEqual(
      expect.objectContaining({
        role: 'entry',
        anchorId: 'market-antique-shop-door',
      }),
    );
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
      return state.battle !== null || state.world?.player.tileY === 10 - step;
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

describe('Gen IX-C runtime trials and capture', () => {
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
        await faceAndInteractDismissingTriggers(
          controller,
          runtime.objectId,
        );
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

/* ------------------------------------------------------------------ */
/* Validator mutations                                                */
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

describe('Gen IX-C validator mutations', () => {
  it('emits QST-UNIQUE when Pecharunt drops acquireUnique', () => {
    const contentDir = copyProductionContent();
    editJson(questPath(contentDir, P), (value) => {
      value.beats[4].effects = value.beats[4].effects.filter(
        (effect: any) => effect.acquireUnique === undefined,
      );
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-UNIQUE',
      'quests/mythical.pecharunt.json.beats[4].effects',
    );
  });

  it('emits QST-UNIQUE when Terapagos drifts from the Crystal Gallery level band', () => {
    const contentDir = copyProductionContent();
    editJson(questPath(contentDir, T), (value) => {
      value.uniqueEncounter.level = 63;
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-UNIQUE',
      'quests/legendary.terapagos.json.uniqueEncounter.level',
    );
  });

  it('emits QST-LEAD when Koraidon loses its environmental lead source', () => {
    const contentDir = copyProductionContent();
    editJson(interactionPath(contentDir, 'koraidon-claw-marks'), (value) => {
      value.effects = value.effects.filter(
        (effect: any) => effect.discoverQuest === undefined,
      );
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-LEAD',
      'quests/legendary.koraidon.json.leads[1].source',
    );
  });

  it('emits QST-HANDLER for an unregistered Miraidon trial handler', () => {
    const contentDir = copyProductionContent();
    editJson(
      interactionPath(contentDir, 'miraidon-charge-stone-first'),
      (value) => {
        value.handlerId = 'legendary.miraidon.unknown';
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-HANDLER',
      'interactions/miraidon-charge-stone-first.json.handlerId',
    );
  });

  it('emits QST-FLAG when the Terapagos shelf handler stops producing its held flags', () => {
    const contentDir = copyProductionContent();
    for (const interactionId of [
      'terapagos-shelf-first',
      'terapagos-shelf-second',
      'terapagos-shelf-third',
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

  it('emits QST-GATE when Pecharunt progression reads a badge', () => {
    const contentDir = copyProductionContent();
    editJson(questPath(contentDir, P), (value) => {
      value.beats[0].objectives[0].doneWhen = {
        all: [
          { flag: 'world.pecharunt.antique-shop-keeper-heard' },
          { badgeAtLeast: 1 },
        ],
      };
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-GATE',
      'quests/mythical.pecharunt.json.beats[0].objectives[0].doneWhen.all[1].badgeAtLeast',
    );
  });

  it('emits QST-HANDLER when a handler declares a write outside its flag owner scope', () => {
    const contentDir = copyProductionContent();
    editJson(flagsPath(contentDir), (value) => {
      const flag = value.flags.find(
        (entry: any) => entry.id === 'legendary.terapagos.shelf-first-held',
      );
      flag.owner = 'world';
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-HANDLER',
      expect.stringContaining(
        'handlers.legendary.terapagos.crystal-steps.allowedFlagWrites',
      ),
    );
  });
});
