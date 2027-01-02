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
  waitUntil(predicate, 'The expected Gen V-A state was not reached.');

interface OrderedTrial {
  readonly handlerId: string;
  readonly interactionIds: readonly string[];
  readonly heldFlags: readonly string[];
  readonly resetFlags: readonly string[];
  readonly firstRuntime: {
    readonly anchorId: string;
    readonly objectId: string;
    readonly beatId: string;
    readonly heldFlag: string;
  };
}

interface PromptTrial {
  readonly objectId: string;
  readonly beatId: string;
  readonly anchorId: string;
  readonly correctOptionIndex: number;
  readonly resetOptionIndex: number;
  readonly correctFlags: readonly string[];
  readonly resetFlags: readonly string[];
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
  readonly discoveryId: string | null;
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
  readonly prompt: PromptTrial | null;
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
    questId: 'mythical.victini',
    speciesId: 'victini',
    title: 'The Dimmed Harborlight',
    lairId: 'sea-caves-lair',
    level: 18,
    roomId: 'sea-caves-liberty-grotto',
    roomPrefix: 'liberty-grotto',
    zoneId: 'harborline',
    fieldMap: 'harborlight',
    openFlag: 'mythical.victini.liberty-grotto-open',
    worldChangeFlag: 'mythical.victini.festival-returned',
    discoveryId: null,
    beatIds: ['dimmed-harborlight', 'three-gifts', 'given-victory', 'liberty-grotto'],
    beatRoles: ['lead', 'trial', 'trial', 'confrontation'],
    signatureBeatId: 'given-victory',
    signatureId: 'mythical.victini.given-victory',
    leadWorldFlags: [
      'world.victini.keeper-heard',
      'world.victini.lamp-first-read',
      'world.victini.lamp-second-read',
      'world.victini.lamp-third-read',
      'world.victini.flame-niche-read',
      'world.victini.old-mark-read',
      'world.victini.pass-taken',
    ],
    progression: [
      {
        addFlags: [
          'world.victini.keeper-heard',
          'world.victini.lamp-first-read',
          'world.victini.lamp-second-read',
          'world.victini.lamp-third-read',
          'world.victini.flame-niche-read',
          'world.victini.old-mark-read',
          'world.victini.pass-taken',
        ],
        expectBeat: 'three-gifts',
        expectFlags: [],
      },
      {
        addFlags: [
          'mythical.victini.gift-first-given',
          'mythical.victini.gift-second-given',
          'mythical.victini.gift-third-given',
          'mythical.victini.lamp-first-lit',
          'mythical.victini.lamp-second-lit',
          'mythical.victini.lamp-third-lit',
        ],
        expectBeat: 'given-victory',
        expectFlags: [],
      },
      {
        addFlags: [
          'mythical.victini.return-first-held',
          'mythical.victini.return-second-held',
          'mythical.victini.return-third-held',
        ],
        expectBeat: 'liberty-grotto',
        expectFlags: [
          'mythical.victini.given-victory',
          'mythical.victini.pass-returned',
          'mythical.victini.liberty-grotto-open',
        ],
      },
    ],
    finalBeatId: 'liberty-grotto',
    finalTrialFlags: [
      'mythical.victini.gift-first-given',
      'mythical.victini.gift-second-given',
      'mythical.victini.gift-third-given',
      'mythical.victini.lamp-first-lit',
      'mythical.victini.lamp-second-lit',
      'mythical.victini.lamp-third-lit',
      'mythical.victini.return-first-held',
      'mythical.victini.return-second-held',
      'mythical.victini.return-third-held',
      'mythical.victini.given-victory',
      'mythical.victini.pass-returned',
      'mythical.victini.liberty-grotto-open',
    ],
    ordered: [
      {
        handlerId: 'mythical.victini.given-victory',
        interactionIds: [
          'victini-niche-give-first',
          'victini-niche-give-second',
          'victini-niche-give-third',
        ],
        heldFlags: [
          'mythical.victini.return-first-held',
          'mythical.victini.return-second-held',
          'mythical.victini.return-third-held',
        ],
        resetFlags: [
          'mythical.victini.return-first-unheld',
          'mythical.victini.return-second-unheld',
          'mythical.victini.return-third-unheld',
        ],
        firstRuntime: {
          anchorId: 'at-35-9',
          objectId: 'victini-niche-give-first',
          beatId: 'given-victory',
          heldFlag: 'mythical.victini.return-first-held',
        },
      },
    ],
    prompt: {
      objectId: 'victini-child-scene',
      beatId: 'three-gifts',
      anchorId: 'at-29-17',
      correctOptionIndex: 0,
      resetOptionIndex: 1,
      correctFlags: [
        'mythical.victini.gift-first-given',
        'mythical.victini.lamp-first-lit',
      ],
      resetFlags: [
        'mythical.victini.gift-first-kept',
        'mythical.victini.lamp-first-dimmed',
      ],
    },
    handlerDecls: [
      {
        id: 'mythical.victini.given-victory',
        effectKinds: ['choose'],
        flags: [
          'mythical.victini.return-first-held',
          'mythical.victini.return-first-unheld',
          'mythical.victini.return-second-held',
          'mythical.victini.return-second-unheld',
          'mythical.victini.return-third-held',
          'mythical.victini.return-third-unheld',
        ],
      },
    ],
    trialObjects: [
      {
        mapId: 'harborlight',
        objectIds: [
          'victini-old-mark',
          'victini-lamp-first',
          'victini-lamp-second',
          'victini-lamp-third',
          'victini-flame-niche',
          'victini-unnumbered-pass',
          'victini-child-scene',
          'victini-dockhand-scene',
          'victini-trail-guide-scene',
          'victini-niche-give-first',
          'victini-niche-give-second',
          'victini-niche-give-third',
          'victini-champion-lamp',
        ],
      },
    ],
    entranceApproach: { tileX: 7, tileY: 8, direction: 'up' },
    fieldEntranceId: 'harborlight-liberty-grotto-entrance',
    fieldReturnAnchor: 'harborlight-liberty-grotto-exit',
  },
  {
    questId: 'legendary.cobalion',
    speciesId: 'cobalion',
    title: 'The Herd That Will Not Rest',
    lairId: 'overgrown-temple-lair',
    level: 32,
    roomId: 'overgrown-temple-standing-hall',
    roomPrefix: 'standing-hall',
    zoneId: 'canopy',
    fieldMap: 'overgrown-temple',
    openFlag: 'legendary.cobalion.seal-released',
    worldChangeFlag: 'legendary.cobalion.herd-settled',
    discoveryId: 'overgrown-temple-moorfire-vigil',
    beatIds: [
      'herd-that-will-not-rest',
      'three-standing-marks',
      'still-command',
      'vigil-read',
      'standing-hall',
    ],
    beatRoles: ['lead', 'trial', 'trial', 'trial', 'confrontation'],
    signatureBeatId: 'still-command',
    signatureId: 'legendary.cobalion.still-command',
    leadWorldFlags: [
      'world.cobalion.grove-keeper-heard',
      'world.cobalion.vigil-stone-read',
      'world.cobalion.sanctuary-read',
    ],
    progression: [
      {
        addFlags: [
          'world.cobalion.grove-keeper-heard',
          'world.cobalion.vigil-stone-read',
          'world.cobalion.sanctuary-read',
        ],
        expectBeat: 'three-standing-marks',
        expectFlags: [],
      },
      {
        addFlags: [
          'legendary.cobalion.standing-first-held',
          'legendary.cobalion.standing-second-held',
          'legendary.cobalion.standing-third-held',
        ],
        expectBeat: 'still-command',
        expectFlags: [],
      },
      {
        addFlags: [
          'legendary.cobalion.command-stand-held',
          'legendary.cobalion.command-shelter-held',
          'legendary.cobalion.command-follow-held',
        ],
        expectBeat: 'vigil-read',
        expectFlags: [
          'legendary.cobalion.still-command',
          'legendary.cobalion.herd-sheltered',
          'legendary.cobalion.standing-hall-open',
        ],
      },
      {
        addFlags: [
          'legendary.cobalion.rubbing-first-held',
          'legendary.cobalion.rubbing-second-held',
          'legendary.cobalion.rubbing-third-held',
        ],
        expectBeat: 'standing-hall',
        expectFlags: [
          'legendary.cobalion.vigil-read',
          'legendary.cobalion.seal-released',
          'discovery.overgrown-temple-moorfire-vigil',
        ],
      },
    ],
    finalBeatId: 'standing-hall',
    finalTrialFlags: [
      'legendary.cobalion.standing-first-held',
      'legendary.cobalion.standing-second-held',
      'legendary.cobalion.standing-third-held',
      'legendary.cobalion.command-stand-held',
      'legendary.cobalion.command-shelter-held',
      'legendary.cobalion.command-follow-held',
      'legendary.cobalion.still-command',
      'legendary.cobalion.herd-sheltered',
      'legendary.cobalion.standing-hall-open',
      'legendary.cobalion.rubbing-first-held',
      'legendary.cobalion.rubbing-second-held',
      'legendary.cobalion.rubbing-third-held',
      'legendary.cobalion.vigil-read',
      'legendary.cobalion.seal-released',
    ],
    ordered: [
      {
        handlerId: 'legendary.cobalion.still-command',
        interactionIds: [
          'cobalion-command-stand',
          'cobalion-command-shelter',
          'cobalion-command-follow',
        ],
        heldFlags: [
          'legendary.cobalion.command-stand-held',
          'legendary.cobalion.command-shelter-held',
          'legendary.cobalion.command-follow-held',
        ],
        resetFlags: [
          'legendary.cobalion.command-stand-unheld',
          'legendary.cobalion.command-shelter-unheld',
          'legendary.cobalion.command-follow-unheld',
        ],
        firstRuntime: {
          anchorId: 'at-22-23',
          objectId: 'cobalion-command-stand',
          beatId: 'still-command',
          heldFlag: 'legendary.cobalion.command-stand-held',
        },
      },
      {
        handlerId: 'legendary.cobalion.vigil-read',
        interactionIds: [
          'cobalion-vigil-cup-first',
          'cobalion-vigil-cup-second',
          'cobalion-vigil-cup-third',
        ],
        heldFlags: [
          'legendary.cobalion.rubbing-first-held',
          'legendary.cobalion.rubbing-second-held',
          'legendary.cobalion.rubbing-third-held',
        ],
        resetFlags: [
          'legendary.cobalion.rubbing-first-unheld',
          'legendary.cobalion.rubbing-second-unheld',
          'legendary.cobalion.rubbing-third-unheld',
        ],
        firstRuntime: {
          anchorId: 'at-12-12',
          objectId: 'cobalion-vigil-cup-first',
          beatId: 'vigil-read',
          heldFlag: 'legendary.cobalion.rubbing-first-held',
        },
      },
    ],
    prompt: {
      objectId: 'cobalion-gate-first',
      beatId: 'three-standing-marks',
      anchorId: 'at-22-33',
      correctOptionIndex: 0,
      resetOptionIndex: 1,
      correctFlags: ['legendary.cobalion.standing-first-held'],
      resetFlags: ['legendary.cobalion.standing-first-unheld'],
    },
    handlerDecls: [
      {
        id: 'legendary.cobalion.still-command',
        effectKinds: ['choose'],
        flags: [
          'legendary.cobalion.command-stand-held',
          'legendary.cobalion.command-stand-unheld',
          'legendary.cobalion.command-shelter-held',
          'legendary.cobalion.command-shelter-unheld',
          'legendary.cobalion.command-follow-held',
          'legendary.cobalion.command-follow-unheld',
        ],
      },
      {
        id: 'legendary.cobalion.vigil-read',
        effectKinds: ['choose'],
        flags: [
          'legendary.cobalion.rubbing-first-held',
          'legendary.cobalion.rubbing-first-unheld',
          'legendary.cobalion.rubbing-second-held',
          'legendary.cobalion.rubbing-second-unheld',
          'legendary.cobalion.rubbing-third-held',
          'legendary.cobalion.rubbing-third-unheld',
        ],
      },
    ],
    trialObjects: [
      {
        mapId: 'overgrown-temple',
        objectIds: [
          'cobalion-vigil-stone',
          'cobalion-sanctuary',
          'cobalion-gate-first',
          'cobalion-gate-second',
          'cobalion-gate-third',
          'cobalion-command-stand',
          'cobalion-command-shelter',
          'cobalion-command-follow',
          'cobalion-vigil-cup-first',
          'cobalion-vigil-cup-second',
          'cobalion-vigil-cup-third',
        ],
      },
    ],
    entranceApproach: { tileX: 15, tileY: 11, direction: 'up' },
    fieldEntranceId: 'overgrown-temple-standing-hall-entrance',
    fieldReturnAnchor: 'overgrown-temple-standing-hall-exit',
  },
  {
    questId: 'legendary.terrakion',
    speciesId: 'terrakion',
    title: 'The Cave-In at the Spoil',
    lairId: 'spoil-mines-lair',
    level: 22,
    roomId: 'spoil-mines-escape-vault',
    roomPrefix: 'escape-vault',
    zoneId: 'cinderworks',
    fieldMap: 'spoil-mines',
    openFlag: 'legendary.terrakion.gate-open',
    worldChangeFlag: 'legendary.terrakion.small-returned',
    discoveryId: 'spoil-mines-moorfire-vigil',
    beatIds: [
      'cave-in-at-the-spoil',
      'three-cave-ins',
      'shielded-small',
      'old-escape-gate',
      'escape-vault',
    ],
    beatRoles: ['lead', 'trial', 'trial', 'trial', 'confrontation'],
    signatureBeatId: 'shielded-small',
    signatureId: 'legendary.terrakion.shielded-small',
    leadWorldFlags: [
      'world.terrakion.forge-master-heard',
      'world.terrakion.collapse-read',
      'world.terrakion.track-marks-read',
      'world.terrakion.oath-read',
    ],
    progression: [
      {
        addFlags: [
          'world.terrakion.forge-master-heard',
          'world.terrakion.collapse-read',
          'world.terrakion.track-marks-read',
          'world.terrakion.oath-read',
        ],
        expectBeat: 'three-cave-ins',
        expectFlags: [],
      },
      {
        addFlags: [
          'legendary.terrakion.cave-in-first-cleared',
          'legendary.terrakion.cave-in-second-cleared',
          'legendary.terrakion.cave-in-third-cleared',
        ],
        expectBeat: 'shielded-small',
        expectFlags: [
          'legendary.terrakion.small-first-freed',
          'legendary.terrakion.small-second-freed',
        ],
      },
      {
        addFlags: [
          'legendary.terrakion.shield-first-held',
          'legendary.terrakion.shield-second-held',
          'legendary.terrakion.shield-third-held',
        ],
        expectBeat: 'old-escape-gate',
        expectFlags: [
          'legendary.terrakion.shielded-small',
          'legendary.terrakion.small-last-freed',
          'legendary.terrakion.passage-opened',
        ],
      },
      {
        addFlags: [
          'legendary.terrakion.gate-shield-held',
          'legendary.terrakion.gate-break-held',
          'legendary.terrakion.gate-carry-held',
        ],
        expectBeat: 'escape-vault',
        expectFlags: [
          'legendary.terrakion.gate-open',
          'discovery.spoil-mines-moorfire-vigil',
        ],
      },
    ],
    finalBeatId: 'escape-vault',
    finalTrialFlags: [
      'legendary.terrakion.cave-in-first-cleared',
      'legendary.terrakion.cave-in-second-cleared',
      'legendary.terrakion.cave-in-third-cleared',
      'legendary.terrakion.small-first-freed',
      'legendary.terrakion.small-second-freed',
      'legendary.terrakion.shield-first-held',
      'legendary.terrakion.shield-second-held',
      'legendary.terrakion.shield-third-held',
      'legendary.terrakion.shielded-small',
      'legendary.terrakion.small-last-freed',
      'legendary.terrakion.passage-opened',
      'legendary.terrakion.gate-shield-held',
      'legendary.terrakion.gate-break-held',
      'legendary.terrakion.gate-carry-held',
      'legendary.terrakion.gate-open',
    ],
    ordered: [
      {
        handlerId: 'legendary.terrakion.shielded-small',
        interactionIds: [
          'terrakion-shield-first',
          'terrakion-shield-second',
          'terrakion-shield-third',
        ],
        heldFlags: [
          'legendary.terrakion.shield-first-held',
          'legendary.terrakion.shield-second-held',
          'legendary.terrakion.shield-third-held',
        ],
        resetFlags: [
          'legendary.terrakion.shield-first-unheld',
          'legendary.terrakion.shield-second-unheld',
          'legendary.terrakion.shield-third-unheld',
        ],
        firstRuntime: {
          anchorId: 'at-6-14',
          objectId: 'terrakion-shield-first',
          beatId: 'shielded-small',
          heldFlag: 'legendary.terrakion.shield-first-held',
        },
      },
      {
        handlerId: 'legendary.terrakion.escape-gate',
        interactionIds: [
          'terrakion-gate-shield',
          'terrakion-gate-break',
          'terrakion-gate-carry',
        ],
        heldFlags: [
          'legendary.terrakion.gate-shield-held',
          'legendary.terrakion.gate-break-held',
          'legendary.terrakion.gate-carry-held',
        ],
        resetFlags: [
          'legendary.terrakion.gate-shield-unheld',
          'legendary.terrakion.gate-break-unheld',
          'legendary.terrakion.gate-carry-unheld',
        ],
        firstRuntime: {
          anchorId: 'at-12-8',
          objectId: 'terrakion-gate-shield',
          beatId: 'old-escape-gate',
          heldFlag: 'legendary.terrakion.gate-shield-held',
        },
      },
    ],
    prompt: {
      objectId: 'terrakion-passage-first',
      beatId: 'three-cave-ins',
      anchorId: 'at-5-11',
      correctOptionIndex: 0,
      resetOptionIndex: 1,
      correctFlags: ['legendary.terrakion.cave-in-first-cleared'],
      resetFlags: ['legendary.terrakion.cave-in-first-uncleared'],
    },
    handlerDecls: [
      {
        id: 'legendary.terrakion.shielded-small',
        effectKinds: ['choose'],
        flags: [
          'legendary.terrakion.shield-first-held',
          'legendary.terrakion.shield-first-unheld',
          'legendary.terrakion.shield-second-held',
          'legendary.terrakion.shield-second-unheld',
          'legendary.terrakion.shield-third-held',
          'legendary.terrakion.shield-third-unheld',
        ],
      },
      {
        id: 'legendary.terrakion.escape-gate',
        effectKinds: ['choose'],
        flags: [
          'legendary.terrakion.gate-shield-held',
          'legendary.terrakion.gate-shield-unheld',
          'legendary.terrakion.gate-break-held',
          'legendary.terrakion.gate-break-unheld',
          'legendary.terrakion.gate-carry-held',
          'legendary.terrakion.gate-carry-unheld',
        ],
      },
    ],
    trialObjects: [
      {
        mapId: 'spoil-mines',
        objectIds: [
          'terrakion-collapse',
          'terrakion-track-marks',
          'terrakion-oath',
          'terrakion-passage-first',
          'terrakion-passage-second',
          'terrakion-passage-third',
          'terrakion-shield-first',
          'terrakion-shield-second',
          'terrakion-shield-third',
          'terrakion-gate-shield',
          'terrakion-gate-break',
          'terrakion-gate-carry',
        ],
      },
    ],
    entranceApproach: { tileX: 11, tileY: 8, direction: 'left' },
    fieldEntranceId: 'spoil-mines-escape-vault-entrance',
    fieldReturnAnchor: 'spoil-mines-escape-vault-exit',
  },
  {
    questId: 'legendary.virizion',
    speciesId: 'virizion',
    title: 'The Sparks in the Roots',
    lairId: 'root-caves-lair',
    level: 14,
    roomId: 'root-caves-gale-gallery',
    roomPrefix: 'gale-gallery',
    zoneId: 'glimmerwood',
    fieldMap: 'root-caves',
    openFlag: 'legendary.virizion.gallery-gate-open',
    worldChangeFlag: 'legendary.virizion.root-fire-out',
    discoveryId: 'root-caves-moorfire-vigil',
    beatIds: [
      'sparks-in-the-roots',
      'three-quick-paths',
      'gale-run',
      'vigil-of-green',
      'gale-gallery',
    ],
    beatRoles: ['lead', 'trial', 'trial', 'trial', 'confrontation'],
    signatureBeatId: 'gale-run',
    signatureId: 'legendary.virizion.gale-run',
    leadWorldFlags: [
      'world.virizion.grove-keeper-heard',
      'world.virizion.scorch-fans-read',
      'world.virizion.hoof-traces-read',
      'world.virizion.mark-read',
    ],
    progression: [
      {
        addFlags: [
          'world.virizion.grove-keeper-heard',
          'world.virizion.scorch-fans-read',
          'world.virizion.hoof-traces-read',
          'world.virizion.mark-read',
        ],
        expectBeat: 'three-quick-paths',
        expectFlags: [],
      },
      {
        addFlags: [
          'legendary.virizion.path-first-held',
          'legendary.virizion.path-second-held',
          'legendary.virizion.path-third-held',
        ],
        expectBeat: 'gale-run',
        expectFlags: [],
      },
      {
        addFlags: [
          'legendary.virizion.vent-first-held',
          'legendary.virizion.vent-second-held',
          'legendary.virizion.vent-third-held',
        ],
        expectBeat: 'vigil-of-green',
        expectFlags: [
          'legendary.virizion.gale-run',
          'legendary.virizion.herd-shielded',
          'legendary.virizion.gale-gallery-open',
        ],
      },
      {
        addFlags: [
          'legendary.virizion.gate-horn-held',
          'legendary.virizion.gate-leaf-held',
          'legendary.virizion.gate-hoof-held',
        ],
        expectBeat: 'gale-gallery',
        expectFlags: [
          'legendary.virizion.vigil-of-green',
          'legendary.virizion.gallery-gate-open',
          'discovery.root-caves-moorfire-vigil',
        ],
      },
    ],
    finalBeatId: 'gale-gallery',
    finalTrialFlags: [
      'legendary.virizion.path-first-held',
      'legendary.virizion.path-second-held',
      'legendary.virizion.path-third-held',
      'legendary.virizion.vent-first-held',
      'legendary.virizion.vent-second-held',
      'legendary.virizion.vent-third-held',
      'legendary.virizion.gale-run',
      'legendary.virizion.herd-shielded',
      'legendary.virizion.gale-gallery-open',
      'legendary.virizion.gate-horn-held',
      'legendary.virizion.gate-leaf-held',
      'legendary.virizion.gate-hoof-held',
      'legendary.virizion.vigil-of-green',
      'legendary.virizion.gallery-gate-open',
    ],
    ordered: [
      {
        handlerId: 'legendary.virizion.quick-paths',
        interactionIds: [
          'virizion-path-first',
          'virizion-path-second',
          'virizion-path-third',
        ],
        heldFlags: [
          'legendary.virizion.path-first-held',
          'legendary.virizion.path-second-held',
          'legendary.virizion.path-third-held',
        ],
        resetFlags: [
          'legendary.virizion.path-first-unheld',
          'legendary.virizion.path-second-unheld',
          'legendary.virizion.path-third-unheld',
        ],
        firstRuntime: {
          anchorId: 'at-12-20',
          objectId: 'virizion-path-first',
          beatId: 'three-quick-paths',
          heldFlag: 'legendary.virizion.path-first-held',
        },
      },
      {
        handlerId: 'legendary.virizion.gale-run',
        interactionIds: [
          'virizion-vent-first',
          'virizion-vent-second',
          'virizion-vent-third',
        ],
        heldFlags: [
          'legendary.virizion.vent-first-held',
          'legendary.virizion.vent-second-held',
          'legendary.virizion.vent-third-held',
        ],
        resetFlags: [
          'legendary.virizion.vent-first-unheld',
          'legendary.virizion.vent-second-unheld',
          'legendary.virizion.vent-third-unheld',
        ],
        firstRuntime: {
          anchorId: 'at-27-23',
          objectId: 'virizion-vent-first',
          beatId: 'gale-run',
          heldFlag: 'legendary.virizion.vent-first-held',
        },
      },
      {
        handlerId: 'legendary.virizion.vigil-of-green',
        interactionIds: [
          'virizion-gate-horn',
          'virizion-gate-leaf',
          'virizion-gate-hoof',
        ],
        heldFlags: [
          'legendary.virizion.gate-horn-held',
          'legendary.virizion.gate-leaf-held',
          'legendary.virizion.gate-hoof-held',
        ],
        resetFlags: [
          'legendary.virizion.gate-horn-unheld',
          'legendary.virizion.gate-leaf-unheld',
          'legendary.virizion.gate-hoof-unheld',
        ],
        firstRuntime: {
          anchorId: 'at-30-10',
          objectId: 'virizion-gate-horn',
          beatId: 'vigil-of-green',
          heldFlag: 'legendary.virizion.gate-horn-held',
        },
      },
    ],
    prompt: null,
    handlerDecls: [
      {
        id: 'legendary.virizion.quick-paths',
        effectKinds: ['choose'],
        flags: [
          'legendary.virizion.path-first-held',
          'legendary.virizion.path-first-unheld',
          'legendary.virizion.path-second-held',
          'legendary.virizion.path-second-unheld',
          'legendary.virizion.path-third-held',
          'legendary.virizion.path-third-unheld',
        ],
      },
      {
        id: 'legendary.virizion.gale-run',
        effectKinds: ['choose'],
        flags: [
          'legendary.virizion.vent-first-held',
          'legendary.virizion.vent-first-unheld',
          'legendary.virizion.vent-second-held',
          'legendary.virizion.vent-second-unheld',
          'legendary.virizion.vent-third-held',
          'legendary.virizion.vent-third-unheld',
        ],
      },
      {
        id: 'legendary.virizion.vigil-of-green',
        effectKinds: ['choose'],
        flags: [
          'legendary.virizion.gate-horn-held',
          'legendary.virizion.gate-horn-unheld',
          'legendary.virizion.gate-leaf-held',
          'legendary.virizion.gate-leaf-unheld',
          'legendary.virizion.gate-hoof-held',
          'legendary.virizion.gate-hoof-unheld',
        ],
      },
    ],
    trialObjects: [
      {
        mapId: 'root-caves',
        objectIds: [
          'virizion-scorch-fans',
          'virizion-hoof-traces',
          'virizion-mark',
          'virizion-path-first',
          'virizion-path-second',
          'virizion-path-third',
          'virizion-vent-first',
          'virizion-vent-second',
          'virizion-vent-third',
          'virizion-gate-horn',
          'virizion-gate-leaf',
          'virizion-gate-hoof',
        ],
      },
    ],
    entranceApproach: { tileX: 35, tileY: 7, direction: 'right' },
    fieldEntranceId: 'root-caves-gale-gallery-entrance',
    fieldReturnAnchor: 'root-caves-gale-gallery-exit',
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

describe('Gen V-A authored quest records', () => {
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

  it('uses globally unique signature ids, rooms, and the accepted Swords/Sea Caves lairs', () => {
    const signatures = SPECIES.map((species) => species.signatureId);
    expect(new Set(signatures).size).toBe(signatures.length);
    expect(new Set(SPECIES.map((species) => species.roomId)).size).toBe(
      SPECIES.length,
    );
    expect(SPECIES.map((species) => species.lairId)).toEqual([
      'sea-caves-lair',
      'overgrown-temple-lair',
      'spoil-mines-lair',
      'root-caves-lair',
    ]);
  });
});

/* ------------------------------------------------------------------ */
/* Handlers and flags                                                 */
/* ------------------------------------------------------------------ */

describe('Gen V-A trial handlers', () => {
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

  it('resets Victini\'s three-gift rite at the champion\'s lamp', () => {
    const snapshot = replaceSaveBody(fixture, {
      flags: [
        ...new Set([
          ...fixture.flags,
          'mythical.victini.return-first-held',
          'mythical.victini.return-second-held',
          'mythical.victini.return-third-held',
        ]),
      ],
    });
    const result = runQuestHandler(
      {
        handlerId: 'mythical.victini.given-victory',
        ownerQuestId: 'mythical.victini',
        snapshot,
        facts: conditionFactsFromSave(snapshot),
        interactionId: 'victini-champion-lamp',
      },
      PRODUCTION_QUEST_HANDLER_IMPLEMENTATIONS,
      PRODUCTION_QUEST_HANDLER_REGISTRY,
    );
    expect(result).toMatchObject({ ok: true });
    if (result.ok) {
      expect(
        result.effects.map((effect) =>
          'choose' in effect ? effect.choose : null,
        ),
      ).toEqual([
        'mythical.victini.return-first-unheld',
        'mythical.victini.return-second-unheld',
        'mythical.victini.return-third-unheld',
      ]);
    }
  });
});

describe('Gen V-A beat progression', () => {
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

describe('Gen V-A confrontation rooms and lair wiring', () => {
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

async function advanceToPrompt(controller: AppController) {
  for (let guard = 0; guard < 20; guard += 1) {
    const view = selectDialogueView(controller.store.getState());
    if (view === null) throw new Error('The dialogue closed before its prompt.');
    if (view.kind === 'prompt') return view;
    controller.dispatch({ type: 'dialogue.advance' });
  }
  throw new Error('The dialogue never reached its prompt.');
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

describe('Gen V-A runtime trials and capture', () => {
  for (const species of SPECIES) {
    for (const ordered of species.ordered) {
      it(`${species.speciesId} runs ${ordered.firstRuntime.objectId} through the production interaction and autosaves`, async () => {
        const runtime = ordered.firstRuntime;
        const snapshot = boostedSave(
          species,
          runtime.beatId,
          [],
          {
            zoneId: species.zoneId,
            subAreaId: species.fieldMap,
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

    if (species.prompt !== null) {
      it(`${species.speciesId} resolves its choice prompt and resets the scene on the wrong choice`, async () => {
        const prompt = species.prompt!;
        const snapshot = boostedSave(
          species,
          prompt.beatId,
          [],
          {
            zoneId: species.zoneId,
            subAreaId: species.fieldMap,
            anchorId: prompt.anchorId,
          },
        );
        const { controller } = await openJourney(snapshot);
        await faceAndInteractDismissingTriggers(controller, prompt.objectId);
        let state = controller.store.getState();
        expect(state.error).toBeNull();
        const firstPrompt = await advanceToPrompt(controller);
        expect(firstPrompt.kind).toBe('prompt');
        controller.dispatch({
          type: 'dialogue.choose',
          optionIndex: prompt.correctOptionIndex,
        });
        await until(() => !controller.store.getState().busy);
        state = controller.store.getState();
        for (const flag of prompt.correctFlags) {
          expect(state.save?.flags).toContain(flag);
        }
        await advanceDialogue(controller);
        await until(() => controller.store.getState().dialogue === null);

        controller.dispatch({ type: 'world.interact' });
        await until(() => controller.store.getState().dialogue !== null);
        const secondPrompt = await advanceToPrompt(controller);
        expect(secondPrompt.kind).toBe('prompt');
        controller.dispatch({
          type: 'dialogue.choose',
          optionIndex: prompt.resetOptionIndex,
        });
        await until(() => !controller.store.getState().busy);
        state = controller.store.getState();
        for (const flag of prompt.resetFlags) {
          expect(state.save?.flags).toContain(flag);
        }
        for (const flag of prompt.correctFlags) {
          expect(state.save?.flags).not.toContain(flag);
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

describe('Gen V-A validator mutations', () => {
  it('emits QST-UNIQUE when Cobalion drops acquireUnique', () => {
    const contentDir = copyProductionContent();
    editJson(questPath(contentDir, 'legendary.cobalion'), (value) => {
      value.beats[4].effects = value.beats[4].effects.filter(
        (effect: any) => effect.acquireUnique === undefined,
      );
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-UNIQUE',
      'quests/legendary.cobalion.json.beats[4].effects',
    );
  });

  it('emits QST-UNIQUE when Terrakion drifts from the Spoil Mines level band', () => {
    const contentDir = copyProductionContent();
    editJson(questPath(contentDir, 'legendary.terrakion'), (value) => {
      value.uniqueEncounter.level = 21;
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-UNIQUE',
      'quests/legendary.terrakion.json.uniqueEncounter.level',
    );
  });

  it('emits QST-LEAD when Cobalion loses its environmental lead source', () => {
    const contentDir = copyProductionContent();
    editJson(interactionPath(contentDir, 'cobalion-vigil-stone'), (value) => {
      value.effects = value.effects.filter(
        (effect: any) => effect.discoverQuest === undefined,
      );
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-LEAD',
      'quests/legendary.cobalion.json.leads[1].source',
    );
  });

  it('emits QST-HANDLER for an unregistered Cobalion command handler', () => {
    const contentDir = copyProductionContent();
    editJson(
      interactionPath(contentDir, 'cobalion-command-stand'),
      (value) => {
        value.handlerId = 'legendary.cobalion.unknown';
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-HANDLER',
      'interactions/cobalion-command-stand.json.handlerId',
    );
  });

  it('emits QST-FLAG when the Virizion path handler stops producing its held flags', () => {
    const contentDir = copyProductionContent();
    for (const interactionId of [
      'virizion-path-first',
      'virizion-path-second',
      'virizion-path-third',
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

  it('emits QST-GATE when Virizion progression reads a badge', () => {
    const contentDir = copyProductionContent();
    editJson(questPath(contentDir, 'legendary.virizion'), (value) => {
      value.beats[0].objectives[0].doneWhen = {
        all: [
          { flag: 'world.virizion.grove-keeper-heard' },
          { badgeAtLeast: 1 },
        ],
      };
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-GATE',
      'quests/legendary.virizion.json.beats[0].objectives[0].doneWhen.all[1].badgeAtLeast',
    );
  });

  it('emits QST-HANDLER when a handler declares a write outside its flag owner scope', () => {
    const contentDir = copyProductionContent();
    editJson(flagsPath(contentDir), (value) => {
      const flag = value.flags.find(
        (entry: any) => entry.id === 'legendary.cobalion.command-stand-held',
      );
      flag.owner = 'world';
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-HANDLER',
      expect.stringContaining(
        'handlers.legendary.cobalion.still-command.allowedFlagWrites[0]',
      ),
    );
  });

  it('emits QST-MANIFEST when the Terrakion vigil discovery loses its producer', () => {
    const contentDir = copyProductionContent();
    editJson(questPath(contentDir, 'legendary.terrakion'), (value) => {
      value.beats[3].effects = value.beats[3].effects.filter(
        (effect: any) => effect.recordDiscovery === undefined,
      );
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-MANIFEST',
      'discoveries/spoil-mines-moorfire-vigil.json',
    );
  });
});
