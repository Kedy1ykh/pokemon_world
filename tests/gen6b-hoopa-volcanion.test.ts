import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  advanceQuests,
  calculateInstanceStats,
  conditionFactsFromSave,
  experienceForLevel,
  formChangeOptions,
  isTileBlocked,
  objectTileBounds,
  PRODUCTION_QUEST_HANDLER_IMPLEMENTATIONS,
  PRODUCTION_QUEST_HANDLER_REGISTRY,
  questSchema,
  replaceSaveBody,
  runQuestHandler,
  stepPlayer,
  useItemOnParty,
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
  waitUntil(predicate, 'The expected Gen VI-B state was not reached.');

interface OrderedTrial {
  readonly handlerId: string;
  readonly interactionIds: readonly string[];
  readonly heldFlags: readonly string[];
  readonly resetFlags: readonly string[];
  /** Extra flags set when the ordered step is taken in the authored order. */
  readonly extraFlags?: readonly (readonly string[])[];
}

interface RuntimeTrialCase {
  readonly mapId: string;
  readonly subAreaId: string;
  readonly anchorId: string;
  readonly objectId: string;
  readonly beatId: string;
  readonly seedFlags: readonly string[];
  readonly expectedFlags: readonly string[];
  readonly variantId: string;
}

/** One authored species row for the batch, mirroring the accepted design. */
interface SpeciesCase {
  readonly questId: string;
  readonly speciesId: string;
  readonly title: string;
  readonly level: number;
  readonly site: { readonly lairId: string } | { readonly seamLayer: string };
  readonly lairId?: string;
  readonly roomId: string;
  readonly roomPrefix: string;
  readonly zoneId: string;
  readonly fieldMap: string;
  readonly fieldSubAreaId: string;
  readonly openFlag: string;
  readonly worldChangeFlag: string;
  readonly beatIds: readonly string[];
  readonly beatRoles: readonly string[];
  readonly signatureBeatId: string;
  readonly signatureId: string;
  readonly progression: readonly {
    readonly addFlags: readonly string[];
    readonly expectBeat: string;
    readonly expectFlags: readonly string[];
  }[];
  readonly finalBeatId: string;
  readonly finalTrialFlags: readonly string[];
  readonly orderedTrials: readonly OrderedTrial[];
  readonly handlerDecls: readonly {
    readonly id: string;
    readonly effectKinds: readonly string[];
    readonly flags: readonly string[];
  }[];
  readonly trialObjects: readonly {
    readonly mapId: string;
    readonly objectIds: readonly string[];
    readonly startAnchor?: string;
  }[];
  readonly runtimeTrials: readonly RuntimeTrialCase[];
  readonly entranceApproach: {
    readonly tileX: number;
    readonly tileY: number;
    readonly direction: 'up' | 'down' | 'left' | 'right';
  };
  readonly fieldEntranceId: string;
  readonly fieldReturnAnchor: string;
  readonly socialLead: {
    readonly interactionId: string;
    readonly castId: string;
    readonly flag: string;
    readonly folded: boolean;
  };
  readonly environmentalLead: {
    readonly interactionId: string;
    readonly flag: string;
  };
  readonly expectedItem?: { readonly itemId: string; readonly quantity: number };
  readonly expectedForm?: {
    readonly itemId: string;
    readonly defaultFormKey: string;
    readonly variantFormKey: string;
  };
}

const HOOPA_ANCHOR_HELD = [
  'mythical.hoopa.anchor-sinkhole-held',
  'mythical.hoopa.anchor-tombs-held',
  'mythical.hoopa.anchor-deadline-held',
] as const;
const HOOPA_ANCHOR_RESET = [
  'mythical.hoopa.anchor-sinkhole-unheld',
  'mythical.hoopa.anchor-tombs-unheld',
  'mythical.hoopa.anchor-deadline-unheld',
] as const;
const HOOPA_GATE_HELD = [
  'mythical.hoopa.gate-oasis-held',
  'mythical.hoopa.gate-works-held',
  'mythical.hoopa.gate-port-held',
] as const;
const HOOPA_GATE_RESET = [
  'mythical.hoopa.gate-oasis-unheld',
  'mythical.hoopa.gate-works-unheld',
  'mythical.hoopa.gate-port-unheld',
] as const;
const HOOPA_SEAL_PIECES = [
  'mythical.hoopa.seal-piece-oasis',
  'mythical.hoopa.seal-piece-works',
  'mythical.hoopa.seal-piece-port',
] as const;
const HOOPA_TREASURE_HELD = [
  'mythical.hoopa.treasure-oasis-held',
  'mythical.hoopa.treasure-works-held',
  'mythical.hoopa.treasure-port-held',
] as const;
const HOOPA_TREASURE_RESET = [
  'mythical.hoopa.treasure-oasis-unheld',
  'mythical.hoopa.treasure-works-unheld',
  'mythical.hoopa.treasure-port-unheld',
] as const;

const VOLCANION_SURVEY_HELD = [
  'mythical.volcanion.survey-south-foot-held',
  'mythical.volcanion.survey-high-marker-held',
  'mythical.volcanion.survey-cave-rim-held',
] as const;
const VOLCANION_SURVEY_RESET = [
  'mythical.volcanion.survey-south-foot-unheld',
  'mythical.volcanion.survey-high-marker-unheld',
  'mythical.volcanion.survey-cave-rim-unheld',
] as const;
const VOLCANION_CHANNEL_HELD = [
  'mythical.volcanion.vent-channel-south-foot-held',
  'mythical.volcanion.vent-channel-high-marker-held',
  'mythical.volcanion.vent-channel-cave-rim-held',
] as const;
const VOLCANION_CHANNEL_RESET = [
  'mythical.volcanion.vent-channel-south-foot-unheld',
  'mythical.volcanion.vent-channel-high-marker-unheld',
  'mythical.volcanion.vent-channel-cave-rim-unheld',
] as const;
const VOLCANION_SPRING_HELD = [
  'mythical.volcanion.spring-gate-south-foot-held',
  'mythical.volcanion.spring-gate-high-marker-held',
  'mythical.volcanion.spring-gate-cave-rim-held',
] as const;
const VOLCANION_SPRING_RESET = [
  'mythical.volcanion.spring-gate-south-foot-unheld',
  'mythical.volcanion.spring-gate-high-marker-unheld',
  'mythical.volcanion.spring-gate-cave-rim-unheld',
] as const;

const SPECIES: readonly SpeciesCase[] = [
  {
    questId: 'mythical.hoopa',
    speciesId: 'hoopa',
    title: 'The Vanishing Hoard',
    level: 70,
    site: { seamLayer: 'inverse' },
    roomId: 'seam-inverse-hoards-heart',
    roomPrefix: 'hoards-heart',
    zoneId: 'seam',
    fieldMap: 'seam-inverse',
    fieldSubAreaId: 'inverse',
    openFlag: 'mythical.hoopa.hoard-heart-open',
    worldChangeFlag: 'mythical.hoopa.rings-closed',
    beatIds: [
      'vanishing-hoard',
      'three-ring-marks',
      'ringed-hoard',
      'hoard-returned',
      'hoards-heart',
    ],
    beatRoles: ['lead', 'trial', 'trial', 'trial', 'confrontation'],
    signatureBeatId: 'ringed-hoard',
    signatureId: 'mythical.hoopa.ringed-hoard',
    progression: [
      {
        addFlags: [
          'world.hoopa.vault-keeper-heard',
          'world.hoopa.vault-marks-read',
          'world.hoopa.dune-ring-stand-read',
        ],
        expectBeat: 'three-ring-marks',
        expectFlags: ['mythical.hoopa.riddle-learned'],
      },
      {
        addFlags: [...HOOPA_ANCHOR_HELD],
        expectBeat: 'ringed-hoard',
        expectFlags: ['mythical.hoopa.inverse-gate-attuned'],
      },
      {
        addFlags: [...HOOPA_SEAL_PIECES],
        expectBeat: 'hoard-returned',
        expectFlags: [],
      },
      {
        addFlags: [...HOOPA_TREASURE_HELD],
        expectBeat: 'hoards-heart',
        expectFlags: [
          'mythical.hoopa.bottle-formed',
          'mythical.hoopa.hoard-heart-open',
        ],
      },
    ],
    finalBeatId: 'hoards-heart',
    finalTrialFlags: [
      'world.hoopa.vault-keeper-heard',
      'world.hoopa.vault-marks-read',
      'world.hoopa.dune-ring-stand-read',
      'mythical.hoopa.riddle-learned',
      ...HOOPA_ANCHOR_HELD,
      'mythical.hoopa.inverse-gate-attuned',
      ...HOOPA_GATE_HELD,
      ...HOOPA_SEAL_PIECES,
      ...HOOPA_TREASURE_HELD,
      'mythical.hoopa.bottle-formed',
      'mythical.hoopa.hoard-heart-open',
    ],
    orderedTrials: [
      {
        handlerId: 'mythical.hoopa.three-ring-marks',
        interactionIds: [
          'hoopa-anchor-sinkhole',
          'hoopa-anchor-tombs',
          'hoopa-anchor-deadline',
        ],
        heldFlags: [...HOOPA_ANCHOR_HELD],
        resetFlags: [...HOOPA_ANCHOR_RESET],
      },
      {
        handlerId: 'mythical.hoopa.ringed-hoard',
        interactionIds: [
          'hoopa-ring-gate-oasis',
          'hoopa-ring-gate-works',
          'hoopa-ring-gate-port',
        ],
        heldFlags: [...HOOPA_GATE_HELD],
        resetFlags: [...HOOPA_GATE_RESET],
        extraFlags: HOOPA_SEAL_PIECES.map((flag) => [flag]),
      },
      {
        handlerId: 'mythical.hoopa.hoard-returned',
        interactionIds: [
          'hoopa-ring-return-port',
          'hoopa-ring-return-works',
          'hoopa-ring-return-oasis',
        ],
        heldFlags: [
          'mythical.hoopa.treasure-port-held',
          'mythical.hoopa.treasure-works-held',
          'mythical.hoopa.treasure-oasis-held',
        ],
        resetFlags: [
          'mythical.hoopa.treasure-port-unheld',
          'mythical.hoopa.treasure-works-unheld',
          'mythical.hoopa.treasure-oasis-unheld',
        ],
      },
    ],
    handlerDecls: [
      {
        id: 'mythical.hoopa.three-ring-marks',
        effectKinds: ['choose'],
        flags: [...HOOPA_ANCHOR_HELD, ...HOOPA_ANCHOR_RESET],
      },
      {
        id: 'mythical.hoopa.ringed-hoard',
        effectKinds: ['choose', 'setFlag'],
        flags: [
          ...HOOPA_GATE_HELD,
          ...HOOPA_GATE_RESET,
          ...HOOPA_SEAL_PIECES,
        ],
      },
      {
        id: 'mythical.hoopa.hoard-returned',
        effectKinds: ['choose'],
        flags: [...HOOPA_TREASURE_HELD, ...HOOPA_TREASURE_RESET],
      },
    ],
    trialObjects: [
      {
        mapId: 'oasis-town',
        objectIds: [
          'hoopa-vault-door',
          'hoopa-dune-ring-stand',
          'sunscar-vault-keeper',
        ],
      },
      {
        mapId: 'starfall-sinkhole',
        objectIds: ['hoopa-ring-anchor-sinkhole'],
      },
      {
        mapId: 'sun-tombs',
        objectIds: ['hoopa-ring-anchor-tombs'],
      },
      {
        mapId: 'dead-line',
        objectIds: ['hoopa-ring-anchor-deadline'],
      },
      {
        mapId: 'seam-inverse',
        objectIds: [
          'hoopa-ring-gate-oasis',
          'hoopa-ring-gate-works',
          'hoopa-ring-gate-port',
          'hoopa-ring-return-oasis',
          'hoopa-ring-return-works',
          'hoopa-ring-return-port',
        ],
      },
    ],
    runtimeTrials: [
      {
        mapId: 'seam-inverse',
        subAreaId: 'inverse',
        anchorId: 'seam-inverse-start',
        objectId: 'hoopa-ring-gate-oasis',
        beatId: 'ringed-hoard',
        seedFlags: [
          ...HOOPA_ANCHOR_HELD,
          'mythical.hoopa.inverse-gate-attuned',
        ],
        expectedFlags: [
          'mythical.hoopa.gate-oasis-held',
          'mythical.hoopa.seal-piece-oasis',
        ],
        variantId: 'held',
      },
    ],
    entranceApproach: { tileX: 24, tileY: 14, direction: 'right' },
    fieldEntranceId: 'seam-inverse-hoards-heart-entrance',
    fieldReturnAnchor: 'seam-inverse-hoards-heart-exit',
    socialLead: {
      interactionId: 'hoopa-vault-keeper-talk',
      castId: 'sunscar-vault-keeper',
      flag: 'world.hoopa.vault-keeper-heard',
      folded: false,
    },
    environmentalLead: {
      interactionId: 'hoopa-vault-marks-read',
      flag: 'world.hoopa.vault-marks-read',
    },
    expectedItem: { itemId: 'prison-bottle', quantity: 1 },
    expectedForm: {
      itemId: 'prison-bottle',
      defaultFormKey: 'hoopa',
      variantFormKey: 'hoopa-unbound',
    },
  },
  {
    questId: 'mythical.volcanion',
    speciesId: 'volcanion',
    title: 'The Sealed Pass Cave',
    level: 50,
    site: { lairId: 'pass-caves-lair' },
    lairId: 'pass-caves-lair',
    roomId: 'pass-caves-vents-heart',
    roomPrefix: 'vents-heart',
    zoneId: 'spireward',
    fieldMap: 'pass',
    fieldSubAreaId: 'pass',
    openFlag: 'mythical.volcanion.inner-chamber-open',
    worldChangeFlag: 'mythical.volcanion.springs-run-hot',
    beatIds: [
      'sealed-pass-cave',
      'three-survey-marks',
      'level-ground-vent',
      'springs-return',
      'vents-heart',
    ],
    beatRoles: ['lead', 'trial', 'trial', 'trial', 'confrontation'],
    signatureBeatId: 'level-ground-vent',
    signatureId: 'mythical.volcanion.level-ground-vent',
    progression: [
      {
        addFlags: [
          'world.volcanion.spring-keeper-heard',
          'world.volcanion.rockfall-read',
          'world.volcanion.survey-marks-read',
        ],
        expectBeat: 'three-survey-marks',
        expectFlags: ['mythical.volcanion.survey-identified'],
      },
      {
        addFlags: [...VOLCANION_SURVEY_HELD],
        expectBeat: 'level-ground-vent',
        expectFlags: ['mythical.volcanion.vent-order'],
      },
      {
        addFlags: [...VOLCANION_CHANNEL_HELD],
        expectBeat: 'springs-return',
        expectFlags: [
          'mythical.volcanion.rockfall-cleared',
          'mythical.volcanion.inner-chamber-open',
        ],
      },
      {
        addFlags: [...VOLCANION_SPRING_HELD],
        expectBeat: 'vents-heart',
        expectFlags: [
          'mythical.volcanion.springs-restored',
          'mythical.volcanion.pass-safe',
        ],
      },
    ],
    finalBeatId: 'vents-heart',
    finalTrialFlags: [
      'world.volcanion.spring-keeper-heard',
      'world.volcanion.rockfall-read',
      'world.volcanion.survey-marks-read',
      'mythical.volcanion.survey-identified',
      ...VOLCANION_SURVEY_HELD,
      'mythical.volcanion.vent-order',
      ...VOLCANION_CHANNEL_HELD,
      'mythical.volcanion.rockfall-cleared',
      'mythical.volcanion.inner-chamber-open',
      ...VOLCANION_SPRING_HELD,
      'mythical.volcanion.springs-restored',
      'mythical.volcanion.pass-safe',
    ],
    orderedTrials: [
      {
        handlerId: 'mythical.volcanion.three-survey-marks',
        interactionIds: [
          'volcanion-survey-south-foot',
          'volcanion-survey-high-marker',
          'volcanion-survey-cave-rim',
        ],
        heldFlags: [...VOLCANION_SURVEY_HELD],
        resetFlags: [...VOLCANION_SURVEY_RESET],
      },
      {
        handlerId: 'mythical.volcanion.level-ground-vent',
        interactionIds: [
          'volcanion-vent-channel-south-foot',
          'volcanion-vent-channel-high-marker',
          'volcanion-vent-channel-cave-rim',
        ],
        heldFlags: [...VOLCANION_CHANNEL_HELD],
        resetFlags: [...VOLCANION_CHANNEL_RESET],
      },
      {
        handlerId: 'mythical.volcanion.springs-return',
        interactionIds: [
          'volcanion-spring-gate-south-foot',
          'volcanion-spring-gate-high-marker',
          'volcanion-spring-gate-cave-rim',
        ],
        heldFlags: [...VOLCANION_SPRING_HELD],
        resetFlags: [...VOLCANION_SPRING_RESET],
      },
    ],
    handlerDecls: [
      {
        id: 'mythical.volcanion.three-survey-marks',
        effectKinds: ['choose'],
        flags: [...VOLCANION_SURVEY_HELD, ...VOLCANION_SURVEY_RESET],
      },
      {
        id: 'mythical.volcanion.level-ground-vent',
        effectKinds: ['choose'],
        flags: [...VOLCANION_CHANNEL_HELD, ...VOLCANION_CHANNEL_RESET],
      },
      {
        id: 'mythical.volcanion.springs-return',
        effectKinds: ['choose'],
        flags: [...VOLCANION_SPRING_HELD, ...VOLCANION_SPRING_RESET],
      },
    ],
    trialObjects: [
      {
        mapId: 'pass',
        objectIds: [
          'spireward-spring-keeper',
          'volcanion-cave-rockfall',
          'volcanion-survey-marks',
          'volcanion-high-marker',
          'volcanion-cave-rim',
          'volcanion-vent-channel-south-foot',
          'volcanion-vent-channel-high-marker',
          'volcanion-vent-channel-cave-rim',
          'volcanion-spring-gate-south-foot',
          'volcanion-spring-gate-high-marker',
          'volcanion-spring-gate-cave-rim',
        ],
      },
      {
        mapId: 'south-foot',
        objectIds: ['volcanion-survey-south-foot'],
      },
    ],
    runtimeTrials: [
      {
        mapId: 'south-foot',
        subAreaId: 'south-foot',
        anchorId: 'south-foot-start',
        objectId: 'volcanion-survey-south-foot',
        beatId: 'three-survey-marks',
        seedFlags: ['mythical.volcanion.survey-identified'],
        expectedFlags: ['mythical.volcanion.survey-south-foot-held'],
        variantId: 'held',
      },
    ],
    entranceApproach: { tileX: 11, tileY: 12, direction: 'right' },
    fieldEntranceId: 'pass-caves-vents-heart-entrance',
    fieldReturnAnchor: 'pass-caves-vents-heart-exit',
    socialLead: {
      interactionId: 'volcanion-spring-keeper-talk',
      castId: 'spireward-spring-keeper',
      flag: 'world.volcanion.spring-keeper-heard',
      folded: false,
    },
    environmentalLead: {
      interactionId: 'volcanion-rockfall-read',
      flag: 'world.volcanion.rockfall-read',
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

function bagQuantity(snapshot: SaveSnapshot, itemId: string): number {
  return [...snapshot.bag.items, ...snapshot.bag.keyItems]
    .filter((stack) => stack.itemId === itemId)
    .reduce((total, stack) => total + stack.quantity, 0);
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

describe('Gen VI-B authored quest records', () => {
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
          site: species.site,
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
      const expectedEffects: unknown[] = [
        { acquireUnique: { speciesId: species.speciesId } },
        { setFlag: species.worldChangeFlag },
      ];
      if (species.expectedItem !== undefined) {
        expectedEffects.push({ grantItem: species.expectedItem });
      }
      expect(finalBeat.effects).toEqual(
        expect.arrayContaining(expectedEffects),
      );
      expect(quest.rewards ?? []).toEqual([]);
      expect(quest.uniqueEncounter.formChoice).toBeUndefined();
      const serialized = JSON.stringify(quest);
      if (species.expectedItem === undefined) {
        expect(serialized).not.toContain('grantItem');
      } else {
        expect(
          (finalBeat.effects ?? []).filter((effect) => 'grantItem' in effect),
        ).toEqual([{ grantItem: species.expectedItem }]);
      }
      expect(serialized).not.toContain('grantMoney');
      expect(serialized).not.toContain('grantFieldAbility');
      expect(serialized).not.toContain('discoverWaypoint');
      expect(serialized).not.toContain('setCompletionMark');
      expect(serialized).not.toContain('recordDiscovery');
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

  it('uses globally unique signature ids and the accepted Gen VI-B sites', () => {
    const signatures = SPECIES.map((species) => species.signatureId);
    expect(new Set(signatures).size).toBe(signatures.length);
    expect(new Set(SPECIES.map((species) => species.roomId)).size).toBe(
      SPECIES.length,
    );
    expect(SPECIES.map((species) => species.site)).toEqual([
      { seamLayer: 'inverse' },
      { lairId: 'pass-caves-lair' },
    ]);
  });
});

/* ------------------------------------------------------------------ */
/* Handlers and flags                                                 */
/* ------------------------------------------------------------------ */

describe('Gen VI-B trial handlers', () => {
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
          const extra = (ordered.extraFlags?.[index] ?? []).map((flag) => ({
            setFlag: flag,
          }));
          expect(result).toMatchObject({
            ok: true,
            effects: [{ choose: ordered.heldFlags[index]! }, ...extra],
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
      for (const expected of species.handlerDecls) {
        const ordered = species.orderedTrials.find(
          (candidate) => candidate.handlerId === expected.id,
        );
        const interactionId = ordered?.interactionIds[0];
        expect(interactionId, expected.id).toBeDefined();
        expect(
          trialResult(
            expected.id,
            'side.orchard-second-harvest',
            [],
            interactionId!,
          ),
        ).toMatchObject({ ok: false, reason: 'scope-mismatch' });
      }
    });
  }

  it('rejects an undeclared flag write from the Hoopa ring-mark handler', () => {
    const snapshot = gameSnapshot();
    const result = runQuestHandler(
      {
        handlerId: 'mythical.hoopa.three-ring-marks',
        ownerQuestId: 'mythical.hoopa',
        snapshot,
        facts: conditionFactsFromSave(snapshot),
        interactionId: 'hoopa-anchor-sinkhole',
      },
      PRODUCTION_QUEST_HANDLER_IMPLEMENTATIONS,
      [
        {
          id: 'mythical.hoopa.three-ring-marks',
          scope: 'mythical.hoopa',
          milestone: 'M3',
          allowedFlagWrites: [],
          allowedEffectKinds: ['choose'],
        },
      ],
    );
    expect(result).toMatchObject({
      ok: false,
      reason: 'undeclared-flag-write',
    });
  });
});

describe('Gen VI-B beat progression', () => {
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
      if (species.expectedItem === undefined) {
        expect(completed.snapshot.bag).toEqual(acquired.bag);
      } else {
        expect(
          bagQuantity(completed.snapshot, species.expectedItem.itemId),
        ).toBe(
          bagQuantity(acquired, species.expectedItem.itemId) +
            species.expectedItem.quantity,
        );
      }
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

describe('Gen VI-B confrontation rooms and lair wiring', () => {
  for (const species of SPECIES) {
    it(`${species.speciesId} gates the confrontation entrance and authors one interior room with the unique node`, async () => {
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
      if (species.lairId !== undefined) {
        expect(field.objects).toContainEqual(
          expect.objectContaining({
            kind: 'site',
            id: species.lairId,
            siteKind: 'lair',
          }),
        );
      }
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
      expect(room).toMatchObject({
        id: species.roomId,
        zoneId: species.zoneId,
        subAreaId: species.roomId,
        environment: 'interior',
      });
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
            subAreaId: species.fieldSubAreaId,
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
          (spawn) =>
            group.startAnchor !== undefined
              ? spawn.anchorId === group.startAnchor
              : spawn.role === 'player-start',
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
      for (const beatId of species.beatIds.slice(0, -1)) {
        const intermediate = replaceSaveBody(lead, {
          quests: {
            [species.questId]: {
              status: 'active',
              beatId,
            },
          },
        });
        expect(
          resolveActiveUniqueSpawns({
            map: room,
            snapshot: intermediate,
            catalog: quests,
            game,
          }),
          beatId,
        ).toEqual([]);
      }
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

describe('Gen VI-B runtime trials and capture', () => {
  for (const species of SPECIES) {
    for (const runtime of species.runtimeTrials) {
      it(`${species.speciesId} runs the ${runtime.objectId} trial step through the production interaction and autosaves`, async () => {
        const snapshot = boostedSave(
          species,
          runtime.beatId,
          runtime.seedFlags,
          {
            zoneId: species.zoneId,
            subAreaId: runtime.subAreaId,
            anchorId: runtime.anchorId,
          },
        );
        const { controller, memory } = await openJourney(snapshot);
        await faceAndInteractDismissingTriggers(controller, runtime.objectId);
        const state = controller.store.getState();
        expect(state.error).toBeNull();
        for (const flagId of runtime.expectedFlags) {
          expect(state.save?.flags).toContain(flagId);
        }
        expect(state.save?.quests[species.questId]).toEqual({
          status: 'active',
          beatId: runtime.beatId,
        });
        expect(state.dialogue?.variantId).toBe(runtime.variantId);
        await advanceDialogue(controller);
        await until(() => controller.store.getState().dialogue === null);
        expect(await controller.commitAutosave('quest-beat')).toMatchObject({
          ok: true,
        });
        const stored = memory.stored.get('slot-1')?.[0]?.snapshot;
        for (const flagId of runtime.expectedFlags) {
          expect(stored?.flags).toContain(flagId);
        }
        controller.dispose();
      });
    }

    it(`${species.speciesId} captures the level-${species.level} unique and commits slot, dex, quest, world change, delivery, and stinger`, async () => {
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
      const expectedItem = species.expectedItem;
      if (expectedItem === undefined) {
        expect(state.save?.bag.items).toEqual([]);
        expect(state.save?.bag.keyItems).toEqual([]);
      } else {
        expect(bagQuantity(state.save!, expectedItem.itemId)).toBe(
          expectedItem.quantity,
        );
        expect(state.save?.bag.items).toContainEqual(expectedItem);
      }
      const caught = [
        ...(state.save?.party.instances ?? []),
        ...(state.save?.boxes.boxes.flatMap((box) => box.instances) ?? []),
      ].find((instance) => instance.speciesId === species.speciesId);
      expect(caught).toMatchObject({ level: species.level });
      if (caught === undefined) {
        throw new Error('Expected the captured unique instance.');
      }
      if (species.expectedForm !== undefined) {
        const expectedForm = species.expectedForm;
        expect(caught.formKey).toBe(expectedForm.defaultFormKey);
        expect(
          state.save?.dexRecords.find(
            (record) => record.speciesId === species.speciesId,
          )?.obtainedVariantFlags ?? [],
        ).toEqual([]);
        expect(
          formChangeOptions(game.progression, caught, [
            expectedForm.itemId,
          ]).map((option) => option.formKey),
        ).toContain(expectedForm.variantFormKey);
        const uniqueSlots = state.save!.uniqueSlots;
        const switched = useItemOnParty(
          state.save!,
          expectedForm.itemId,
          { instanceId: caught.id, formKey: expectedForm.variantFormKey },
          game.progression,
        );
        expect(switched.ok).toBe(true);
        if (switched.ok) {
          expect(
            switched.snapshot.dexRecords.find(
              (record) => record.speciesId === species.speciesId,
            )?.obtainedVariantFlags,
          ).toContain(expectedForm.variantFormKey);
          expect(switched.snapshot.uniqueSlots).toEqual(uniqueSlots);
        }
      }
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
      if (expectedItem === undefined) {
        expect(stored?.bag.items).toEqual([]);
      } else {
        expect(bagQuantity(stored!, expectedItem.itemId)).toBe(
          expectedItem.quantity,
        );
        expect(stored?.bag.items).toContainEqual(expectedItem);
      }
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
      if (species.expectedItem !== undefined) {
        expect(
          bagQuantity(state.save!, species.expectedItem.itemId),
        ).toBe(0);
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
      if (species.expectedItem !== undefined) {
        expect(bagQuantity(failed!, species.expectedItem.itemId)).toBe(0);
      }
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
      if (species.expectedItem !== undefined) {
        expect(
          bagQuantity(reloadedState.save!, species.expectedItem.itemId),
        ).toBe(0);
      }
      expect(
        reloadedState.world?.spawns.uniqueSpawns?.map(
          (spawn) => spawn.spawnId,
        ),
      ).toContain(`${species.roomPrefix}-${species.speciesId}`);
      reloaded.controller.dispose();
    });
  }
});

describe('Gen VI-B leads, discoveries, and deliveries', () => {
  for (const species of SPECIES) {
    it(`${species.speciesId} resolves its leads from independent, discovering sources`, () => {
      const readInteraction = (interactionId: string) =>
        JSON.parse(
          readFileSync(
            path.join(
              repoRoot,
              'content/quests/interactions',
              `${interactionId}.json`,
            ),
            'utf8',
          ),
        );
      for (const lead of [species.socialLead, species.environmentalLead]) {
        expect(
          readInteraction(lead.interactionId).effects,
          lead.interactionId,
        ).toEqual(
          expect.arrayContaining([{ discoverQuest: species.questId }]),
        );
      }
      const social = readInteraction(species.socialLead.interactionId);
      expect(social.effects).toEqual(
        expect.arrayContaining([{ setFlag: species.socialLead.flag }]),
      );
      expect(social.target).toEqual({
        kind: 'npc',
        castId: species.socialLead.castId,
      });
      expect(
        readInteraction(species.environmentalLead.interactionId).effects,
      ).toEqual(
        expect.arrayContaining([
          { setFlag: species.environmentalLead.flag },
        ]),
      );
    });

    it(`${species.speciesId} keeps one talk interaction on its social lead NPC`, () => {
      const interactions = readdirSync(
        path.join(repoRoot, 'content/quests/interactions'),
      )
        .filter((name) => name.endsWith('.json'))
        .map((name) =>
          JSON.parse(
            readFileSync(
              path.join(repoRoot, 'content/quests/interactions', name),
              'utf8',
            ),
          ),
        );
      const targeting = interactions.filter(
        (interaction) =>
          interaction.target.kind === 'npc' &&
          interaction.target.castId === species.socialLead.castId,
      );
      expect(targeting.map((interaction) => interaction.id)).toEqual([
        species.socialLead.interactionId,
      ]);
    });
  }

  it('authors the vault-keeper and spring-keeper as role-labelled one-offs', () => {
    const cast = JSON.parse(
      readFileSync(path.join(repoRoot, 'content/quests/cast.json'), 'utf8'),
    ) as { cast: { id: string; kind: string; overworldSpriteRow: number; scriptId: string }[] };
    for (const [id, scriptId] of [
      ['sunscar-vault-keeper', 'hoopa-vault-keeper-script'],
      ['spireward-spring-keeper', 'volcanion-spring-keeper-script'],
    ] as const) {
      expect(cast.cast.find((entry) => entry.id === id)).toMatchObject({
        kind: 'one-off',
        overworldSpriteRow: 5,
        scriptId,
      });
    }
    expect(
      cast.cast.filter((entry) => entry.kind === 'supporting'),
    ).toHaveLength(30);
  });

  it('records no discovery for either standalone', () => {
    const interactionsDir = path.join(repoRoot, 'content/quests/interactions');
    const addedInteractions = readdirSync(interactionsDir)
      .filter((name) => /^(hoopa|volcanion)-/.test(name))
      .map((name) =>
        JSON.parse(readFileSync(path.join(interactionsDir, name), 'utf8')),
      );
    expect(addedInteractions.length).toBeGreaterThan(0);
    for (const interaction of addedInteractions) {
      const effects = (interaction.effects ?? []) as Record<string, unknown>[];
      expect(effects.some((effect) => 'recordDiscovery' in effect)).toBe(false);
    }
    const discoveryIds = readdirSync(
      path.join(repoRoot, 'content/quests/discoveries'),
    ).filter((name) => /^(hoopa|volcanion)-/.test(name));
    expect(discoveryIds).toEqual([]);
  });

  it('delivers the Prison Bottle on the Hoopa final beat and never declares its system variant flags', () => {
    const quest = questsById.get('mythical.hoopa')!;
    const finalBeat = quest.beats[quest.beats.length - 1]!;
    expect(finalBeat.effects).toEqual(
      expect.arrayContaining([
        { grantItem: { itemId: 'prison-bottle', quantity: 1 } },
      ]),
    );
    expect(
      (finalBeat.effects ?? []).filter((effect) => 'grantItem' in effect),
    ).toEqual([{ grantItem: { itemId: 'prison-bottle', quantity: 1 } }]);
    const flags = JSON.parse(
      readFileSync(path.join(repoRoot, 'content/quests/flags.json'), 'utf8'),
    ) as { flags: { id: string }[] };
    expect(flags.flags.some((flag) => flag.id === 'hoopa-unbound')).toBe(false);
    expect(JSON.stringify(quest)).not.toContain('hoopa-unbound');
  });

  it('adds no extra item to the Volcanion quest', () => {
    const quest = questsById.get('mythical.volcanion')!;
    expect(JSON.stringify(quest)).not.toContain('grantItem');
    expect(quest.rewards ?? []).toEqual([]);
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

describe('Gen VI-B validator mutations', () => {
  it('emits QST-UNIQUE when Hoopa drops acquireUnique', () => {
    const contentDir = copyProductionContent();
    editJson(questPath(contentDir, 'mythical.hoopa'), (value) => {
      value.beats[4].effects = value.beats[4].effects.filter(
        (effect: any) => effect.acquireUnique === undefined,
      );
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-UNIQUE',
      'quests/mythical.hoopa.json.beats[4].effects',
    );
  });

  it('emits QST-UNIQUE when Volcanion drifts from the Spireward band top', () => {
    const contentDir = copyProductionContent();
    editJson(questPath(contentDir, 'mythical.volcanion'), (value) => {
      value.uniqueEncounter.level = 51;
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-UNIQUE',
      'quests/mythical.volcanion.json.uniqueEncounter.level',
    );
  });

  it('emits QST-LEAD when Hoopa loses its environmental lead source', () => {
    const contentDir = copyProductionContent();
    editJson(interactionPath(contentDir, 'hoopa-vault-marks-read'), (value) => {
      value.effects = value.effects.filter(
        (effect: any) => effect.discoverQuest === undefined,
      );
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-LEAD',
      'quests/mythical.hoopa.json.leads[1].source',
    );
  });

  it('emits QST-LEAD when Volcanion loses its social lead discovery', () => {
    const contentDir = copyProductionContent();
    editJson(interactionPath(contentDir, 'volcanion-spring-keeper-talk'), (value) => {
      value.effects = value.effects.filter(
        (effect: any) => effect.discoverQuest !== 'mythical.volcanion',
      );
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-LEAD',
      'quests/mythical.volcanion.json.leads[0].source',
    );
  });

  it('emits QST-HANDLER for an unregistered Hoopa trial handler', () => {
    const contentDir = copyProductionContent();
    editJson(interactionPath(contentDir, 'hoopa-anchor-sinkhole'), (value) => {
      value.handlerId = 'mythical.hoopa.unknown';
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-HANDLER',
      'interactions/hoopa-anchor-sinkhole.json.handlerId',
    );
  });

  it('emits QST-FLAG when the Volcanion survey handler stops producing its flags', () => {
    const contentDir = copyProductionContent();
    for (const interactionId of [
      'volcanion-survey-south-foot',
      'volcanion-survey-high-marker',
      'volcanion-survey-cave-rim',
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

  it('emits QST-GATE when Volcanion progression reads a badge', () => {
    const contentDir = copyProductionContent();
    editJson(questPath(contentDir, 'mythical.volcanion'), (value) => {
      value.beats[0].objectives[0].doneWhen = {
        all: [{ flag: 'world.volcanion.spring-keeper-heard' }, { badgeAtLeast: 1 }],
      };
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-GATE',
      'quests/mythical.volcanion.json.beats[0].objectives[0].doneWhen.all[1].badgeAtLeast',
    );
  });

  it('emits QST-HANDLER when a handler declares a write outside its flag owner scope', () => {
    const contentDir = copyProductionContent();
    editJson(flagsPath(contentDir), (value) => {
      const flag = value.flags.find(
        (entry: any) => entry.id === 'mythical.hoopa.anchor-sinkhole-held',
      );
      flag.owner = 'world';
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-HANDLER',
      expect.stringContaining(
        'handlers.mythical.hoopa.three-ring-marks.allowedFlagWrites[0]',
      ),
    );
  });
});
