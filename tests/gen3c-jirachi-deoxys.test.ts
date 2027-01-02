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
  waitUntil(predicate, 'The expected Gen III-C state was not reached.');

interface OrderedTrial {
  readonly handlerId: string;
  readonly interactionIds: readonly string[];
  readonly heldFlags: readonly string[];
  readonly resetFlags: readonly string[];
}

interface FlagStep {
  readonly interactionId: string;
  readonly flags: readonly string[];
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
  readonly discoveryId: string;
  readonly discoveryProducerId: string;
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
  readonly ordered?: OrderedTrial;
  readonly flagSteps: readonly {
    readonly handlerId: string;
    readonly steps: readonly FlagStep[];
  }[];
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
}

const JIRACHI_SONG_HELD = [
  'mythical.jirachi.song-watch-held',
  'mythical.jirachi.song-lamps-held',
  'mythical.jirachi.song-lab-held',
] as const;
const JIRACHI_SONG_RESET = [
  'mythical.jirachi.song-watch-unheld',
  'mythical.jirachi.song-lamps-unheld',
  'mythical.jirachi.song-lab-unheld',
] as const;

const DEOXYS_FACES = [
  'mythical.deoxys.face-speed',
  'mythical.deoxys.face-attack',
  'mythical.deoxys.face-defense',
  'mythical.deoxys.face-wit',
] as const;
const DEOXYS_TOWERS = [
  'mythical.deoxys.tower-speed',
  'mythical.deoxys.tower-attack',
  'mythical.deoxys.tower-defense',
  'mythical.deoxys.tower-wit',
] as const;

const SPECIES: readonly SpeciesCase[] = [
  {
    questId: 'mythical.jirachi',
    speciesId: 'jirachi',
    title: 'The Star That Returns',
    level: 26,
    site: { lairId: 'starfall-sinkhole-lair' },
    lairId: 'starfall-sinkhole-lair',
    roomId: 'starfall-sinkhole-sleeping-star',
    roomPrefix: 'sleeping-star',
    zoneId: 'sunscar',
    fieldMap: 'starfall-sinkhole',
    fieldSubAreaId: 'starfall-sinkhole',
    openFlag: 'mythical.jirachi.sleeping-star-open',
    worldChangeFlag: 'mythical.jirachi.comet-festival-complete',
    discoveryId: 'jirachi-wish-song',
    discoveryProducerId: 'jirachi-comet-shell-read',
    beatIds: [
      'star-that-returns',
      'three-true-wishes',
      'thousand-year-song',
      'sleeping-star',
    ],
    beatRoles: ['lead', 'trial', 'trial', 'confrontation'],
    signatureBeatId: 'thousand-year-song',
    signatureId: 'mythical.jirachi.thousand-year-song',
    leadWorldFlags: [
      'world.jirachi.star-reader-heard',
      'world.jirachi.comet-shell-read',
      'world.jirachi.tag-rack-read',
    ],
    progression: [
      {
        addFlags: [
          'world.jirachi.star-reader-heard',
          'world.jirachi.comet-shell-read',
          'world.jirachi.tag-rack-read',
        ],
        expectBeat: 'three-true-wishes',
        expectFlags: [],
      },
      {
        addFlags: [
          'mythical.jirachi.wish-watch',
          'mythical.jirachi.wish-lamps',
          'mythical.jirachi.wish-lab',
        ],
        expectBeat: 'thousand-year-song',
        expectFlags: ['mythical.jirachi.wishes-written'],
      },
      {
        addFlags: [
          'mythical.jirachi.song-watch-held',
          'mythical.jirachi.song-lamps-held',
          'mythical.jirachi.song-lab-held',
        ],
        expectBeat: 'sleeping-star',
        expectFlags: [
          'mythical.jirachi.song-sung',
          'mythical.jirachi.shell-open',
          'mythical.jirachi.sleeping-star-open',
        ],
      },
    ],
    finalBeatId: 'sleeping-star',
    finalTrialFlags: [
      'world.jirachi.star-reader-heard',
      'world.jirachi.comet-shell-read',
      'world.jirachi.tag-rack-read',
      'mythical.jirachi.wish-watch',
      'mythical.jirachi.wish-lamps',
      'mythical.jirachi.wish-lab',
      'mythical.jirachi.wishes-written',
      'mythical.jirachi.song-watch-held',
      'mythical.jirachi.song-lamps-held',
      'mythical.jirachi.song-lab-held',
      'mythical.jirachi.song-sung',
      'mythical.jirachi.shell-open',
      'mythical.jirachi.sleeping-star-open',
    ],
    ordered: {
      handlerId: 'mythical.jirachi.thousand-year-song',
      interactionIds: [
        'jirachi-song-watch',
        'jirachi-song-lamps',
        'jirachi-song-lab',
      ],
      heldFlags: [...JIRACHI_SONG_HELD],
      resetFlags: [...JIRACHI_SONG_RESET],
    },
    flagSteps: [
      {
        handlerId: 'mythical.jirachi.three-true-wishes',
        steps: [
          {
            interactionId: 'jirachi-wish-watch',
            flags: ['mythical.jirachi.wish-watch'],
          },
          {
            interactionId: 'jirachi-wish-lamps',
            flags: ['mythical.jirachi.wish-lamps'],
          },
          {
            interactionId: 'jirachi-wish-tray',
            flags: ['mythical.jirachi.wish-lab'],
          },
        ],
      },
    ],
    handlerDecls: [
      {
        id: 'mythical.jirachi.three-true-wishes',
        effectKinds: ['setFlag'],
        flags: [
          'mythical.jirachi.wish-watch',
          'mythical.jirachi.wish-lamps',
          'mythical.jirachi.wish-lab',
        ],
      },
      {
        id: 'mythical.jirachi.thousand-year-song',
        effectKinds: ['choose'],
        flags: [...JIRACHI_SONG_HELD, ...JIRACHI_SONG_RESET],
      },
    ],
    trialObjects: [
      {
        mapId: 'starfall-sinkhole',
        objectIds: [
          'jirachi-comet-shell',
          'jirachi-song-watch',
          'jirachi-song-lamps',
          'jirachi-song-lab',
        ],
      },
      {
        mapId: 'oasis-town',
        objectIds: [
          'jirachi-tag-rack',
          'jirachi-wish-watch',
          'jirachi-wish-tray',
          'sunscar-lamplighter',
        ],
      },
    ],
    runtimeTrials: [
      {
        mapId: 'starfall-sinkhole',
        subAreaId: 'starfall-sinkhole',
        anchorId: 'starfall-sinkhole-start',
        objectId: 'jirachi-song-watch',
        beatId: 'thousand-year-song',
        seedFlags: [
          'mythical.jirachi.wish-watch',
          'mythical.jirachi.wish-lamps',
          'mythical.jirachi.wish-lab',
          'mythical.jirachi.wishes-written',
        ],
        expectedFlags: ['mythical.jirachi.song-watch-held'],
        variantId: 'held',
      },
      {
        mapId: 'oasis-town',
        subAreaId: 'oasis-town',
        anchorId: 'oasis-town-start',
        objectId: 'sunscar-lamplighter',
        beatId: 'three-true-wishes',
        seedFlags: [
          'world.jirachi.star-reader-heard',
          'world.jirachi.comet-shell-read',
          'world.jirachi.tag-rack-read',
        ],
        expectedFlags: ['mythical.jirachi.wish-lamps'],
        variantId: 'written',
      },
    ],
    entranceApproach: { tileX: 27, tileY: 13, direction: 'right' },
    fieldEntranceId: 'starfall-sinkhole-sleeping-star-entrance',
    fieldReturnAnchor: 'starfall-sinkhole-sleeping-star-exit',
    socialLead: {
      interactionId: 'vesper-talk',
      castId: 'vesper',
      flag: 'world.jirachi.star-reader-heard',
      folded: true,
    },
    environmentalLead: {
      interactionId: 'jirachi-comet-shell-read',
      flag: 'world.jirachi.comet-shell-read',
    },
  },
  {
    questId: 'mythical.deoxys',
    speciesId: 'deoxys',
    title: 'The Fallen Star',
    level: 70,
    site: { seamLayer: 'rift' },
    roomId: 'seam-rift-star-core',
    roomPrefix: 'star-core',
    zoneId: 'seam',
    fieldMap: 'seam-rift',
    fieldSubAreaId: 'rift',
    openFlag: 'mythical.deoxys.star-core-open',
    worldChangeFlag: 'mythical.deoxys.rift-pulse-stilled',
    discoveryId: 'deoxys-star-script',
    discoveryProducerId: 'deoxys-face-wit',
    beatIds: ['fallen-star', 'aurora-gate', 'four-faces', 'star-core'],
    beatRoles: ['lead', 'trial', 'trial', 'confrontation'],
    signatureBeatId: 'four-faces',
    signatureId: 'mythical.deoxys.four-faces',
    leadWorldFlags: [
      'world.deoxys.geologist-heard',
      'world.deoxys.star-scar-read',
      'world.deoxys.rift-pulse-read',
    ],
    progression: [
      {
        addFlags: [
          'world.deoxys.geologist-heard',
          'world.deoxys.star-scar-read',
          'world.deoxys.rift-pulse-read',
        ],
        expectBeat: 'aurora-gate',
        expectFlags: ['mythical.deoxys.aurora-sliver'],
      },
      {
        addFlags: ['mythical.deoxys.sliver-seated'],
        expectBeat: 'four-faces',
        expectFlags: ['mythical.deoxys.rift-gate-open'],
      },
      {
        addFlags: [...DEOXYS_FACES],
        expectBeat: 'star-core',
        expectFlags: ['mythical.deoxys.star-core-open'],
      },
    ],
    finalBeatId: 'star-core',
    finalTrialFlags: [
      'world.deoxys.geologist-heard',
      'world.deoxys.star-scar-read',
      'world.deoxys.rift-pulse-read',
      'mythical.deoxys.aurora-sliver',
      'mythical.deoxys.sliver-seated',
      'mythical.deoxys.rift-gate-open',
      ...DEOXYS_FACES,
      ...DEOXYS_TOWERS,
      'mythical.deoxys.star-core-open',
    ],
    flagSteps: [
      {
        handlerId: 'mythical.deoxys.aurora-gate',
        steps: [
          {
            interactionId: 'deoxys-signal-array-seat',
            flags: ['mythical.deoxys.sliver-seated'],
          },
        ],
      },
      {
        handlerId: 'mythical.deoxys.four-faces',
        steps: [
          {
            interactionId: 'deoxys-face-speed',
            flags: ['mythical.deoxys.face-speed', 'mythical.deoxys.tower-speed'],
          },
          {
            interactionId: 'deoxys-face-attack',
            flags: ['mythical.deoxys.face-attack', 'mythical.deoxys.tower-attack'],
          },
          {
            interactionId: 'deoxys-face-defense',
            flags: [
              'mythical.deoxys.face-defense',
              'mythical.deoxys.tower-defense',
            ],
          },
          {
            interactionId: 'deoxys-face-wit',
            flags: ['mythical.deoxys.face-wit', 'mythical.deoxys.tower-wit'],
          },
        ],
      },
    ],
    handlerDecls: [
      {
        id: 'mythical.deoxys.aurora-gate',
        effectKinds: ['setFlag'],
        flags: ['mythical.deoxys.sliver-seated'],
      },
      {
        id: 'mythical.deoxys.four-faces',
        effectKinds: ['setFlag'],
        flags: [...DEOXYS_FACES, ...DEOXYS_TOWERS],
      },
    ],
    trialObjects: [
      {
        mapId: 'entrance-post',
        objectIds: ['entrance-post-geologist'],
      },
      {
        mapId: 'meteor-field',
        objectIds: ['deoxys-star-scar'],
      },
      {
        mapId: 'sealed-ruin',
        objectIds: ['deoxys-rift-pulse'],
        startAnchor: 'sealed-ruin-chasm-landing',
      },
      {
        mapId: 'seam-rift',
        objectIds: [
          'deoxys-signal-array',
          'deoxys-face-speed',
          'deoxys-face-attack',
          'deoxys-face-defense',
          'deoxys-face-wit',
        ],
      },
    ],
    runtimeTrials: [
      {
        mapId: 'seam-rift',
        subAreaId: 'rift',
        anchorId: 'seam-rift-start',
        objectId: 'deoxys-face-speed',
        beatId: 'four-faces',
        seedFlags: [
          'mythical.deoxys.aurora-sliver',
          'mythical.deoxys.sliver-seated',
          'mythical.deoxys.rift-gate-open',
        ],
        expectedFlags: [
          'mythical.deoxys.face-speed',
          'mythical.deoxys.tower-speed',
        ],
        variantId: 'passed',
      },
    ],
    entranceApproach: { tileX: 33, tileY: 13, direction: 'right' },
    fieldEntranceId: 'seam-rift-star-core-entrance',
    fieldReturnAnchor: 'seam-rift-star-core-exit',
    socialLead: {
      interactionId: 'deoxys-geologist-talk',
      castId: 'entrance-post-geologist',
      flag: 'world.deoxys.geologist-heard',
      folded: false,
    },
    environmentalLead: {
      interactionId: 'deoxys-star-scar-read',
      flag: 'world.deoxys.star-scar-read',
    },
    expectedItem: { itemId: 'meteorite', quantity: 1 },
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

describe('Gen III-C authored quest records', () => {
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

  it('uses globally unique signature ids and the accepted Gen III-C sites', () => {
    const signatures = SPECIES.map((species) => species.signatureId);
    expect(new Set(signatures).size).toBe(signatures.length);
    expect(new Set(SPECIES.map((species) => species.roomId)).size).toBe(
      SPECIES.length,
    );
    expect(SPECIES.map((species) => species.site)).toEqual([
      { lairId: 'starfall-sinkhole-lair' },
      { seamLayer: 'rift' },
    ]);
  });
});

/* ------------------------------------------------------------------ */
/* Handlers and flags                                                 */
/* ------------------------------------------------------------------ */

describe('Gen III-C trial handlers', () => {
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

    if (species.ordered !== undefined) {
      it(`${species.speciesId} holds its ordered trial only in the authored order`, () => {
        const ordered = species.ordered!;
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
    }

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
          ).toEqual({
            ok: true,
            handlerId: group.handlerId,
            effects: step.flags.map((flag) => ({ setFlag: flag })),
          });
        }
      }
    });

    it(`${species.speciesId} rejects a handler invocation from another quest scope`, () => {
      for (const expected of species.handlerDecls) {
        const ordered = species.ordered;
        const orderedInteraction =
          ordered?.handlerId === expected.id
            ? ordered.interactionIds[0]
            : undefined;
        const flagStep = species.flagSteps
          .find((group) => group.handlerId === expected.id)
          ?.steps[0]?.interactionId;
        const interactionId = orderedInteraction ?? flagStep;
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

    if (species.ordered !== undefined) {
      it(`${species.speciesId} declares an exclusive group for every ordered step`, () => {
        const ordered = species.ordered!;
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
  }

  it('rejects an undeclared flag write from the Jirachi wish handler', () => {
    const snapshot = gameSnapshot();
    const result = runQuestHandler(
      {
        handlerId: 'mythical.jirachi.three-true-wishes',
        ownerQuestId: 'mythical.jirachi',
        snapshot,
        facts: conditionFactsFromSave(snapshot),
        interactionId: 'jirachi-wish-watch',
      },
      PRODUCTION_QUEST_HANDLER_IMPLEMENTATIONS,
      [
        {
          id: 'mythical.jirachi.three-true-wishes',
          scope: 'mythical.jirachi',
          milestone: 'M3',
          allowedFlagWrites: [],
          allowedEffectKinds: ['setFlag'],
        },
      ],
    );
    expect(result).toMatchObject({
      ok: false,
      reason: 'undeclared-flag-write',
    });
  });
});

describe('Gen III-C beat progression', () => {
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

describe('Gen III-C confrontation rooms and lair wiring', () => {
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

describe('Gen III-C runtime trials and capture', () => {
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
      if (species.speciesId === 'deoxys') {
        expect(caught.formKey).toBe('deoxys');
        expect(
          state.save?.dexRecords.find(
            (record) => record.speciesId === 'deoxys',
          )?.obtainedVariantFlags ?? [],
        ).toEqual([]);
        expect(
          formChangeOptions(game.progression, caught, ['meteorite']).map(
            (option) => option.formKey,
          ),
        ).toEqual(
          expect.arrayContaining([
            'deoxys-attack',
            'deoxys-defense',
            'deoxys-speed',
          ]),
        );
        const uniqueSlots = state.save!.uniqueSlots;
        const switched = useItemOnParty(
          state.save!,
          'meteorite',
          { instanceId: caught.id, formKey: 'deoxys-attack' },
          game.progression,
        );
        expect(switched.ok).toBe(true);
        if (switched.ok) {
          expect(
            switched.snapshot.dexRecords.find(
              (record) => record.speciesId === 'deoxys',
            )?.obtainedVariantFlags,
          ).toContain('deoxys-attack');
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

describe('Gen III-C leads, discoveries, and deliveries', () => {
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
      expect(
        readInteraction(species.discoveryProducerId).effects,
      ).toEqual(
        expect.arrayContaining([{ recordDiscovery: species.discoveryId }]),
      );
      expect(
        JSON.parse(
          readFileSync(
            path.join(
              repoRoot,
              'content/quests/discoveries',
              `${species.discoveryId}.json`,
            ),
            'utf8',
          ),
        ),
      ).toMatchObject({ id: species.discoveryId });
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

  it('folds the Jirachi star-reader into Vesper and keeps Tobin object-driven', () => {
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
    const vesper = interactions.filter(
      (interaction) =>
        interaction.target.kind === 'npc' &&
        interaction.target.castId === 'vesper',
    );
    expect(vesper.map((interaction) => interaction.id)).toEqual([
      'vesper-talk',
    ]);
    expect(vesper[0]!.effects).toEqual(
      expect.arrayContaining([
        { discoverQuest: 'mythical.jirachi' },
        { setFlag: 'world.jirachi.star-reader-heard' },
      ]),
    );
    const tobin = interactions.filter(
      (interaction) =>
        interaction.target.kind === 'npc' &&
        interaction.target.castId === 'tobin',
    );
    expect(tobin.map((interaction) => interaction.id).sort()).toEqual([
      'tobin-star-chart',
      'tobin-talk',
    ]);
  });

  it('delivers the Meteorite on the Deoxys final beat and never declares its system variant flags', () => {
    const quest = questsById.get('mythical.deoxys')!;
    const finalBeat = quest.beats[quest.beats.length - 1]!;
    expect(finalBeat.effects).toEqual(
      expect.arrayContaining([
        { grantItem: { itemId: 'meteorite', quantity: 1 } },
      ]),
    );
    expect(
      (finalBeat.effects ?? []).filter((effect) => 'grantItem' in effect),
    ).toEqual([{ grantItem: { itemId: 'meteorite', quantity: 1 } }]);
    const flags = JSON.parse(
      readFileSync(path.join(repoRoot, 'content/quests/flags.json'), 'utf8'),
    ) as { flags: { id: string }[] };
    for (const variantFlag of [
      'deoxys-attack',
      'deoxys-defense',
      'deoxys-speed',
    ]) {
      expect(flags.flags.some((flag) => flag.id === variantFlag)).toBe(false);
    }
    expect(JSON.stringify(quest)).not.toContain('deoxys-attack');
  });

  it('records the Jirachi wish-song discovery without granting a quest item', () => {
    const quest = questsById.get('mythical.jirachi')!;
    const finalBeat = quest.beats[quest.beats.length - 1]!;
    expect(JSON.stringify(finalBeat.effects ?? [])).not.toContain('grantItem');
    expect(JSON.stringify(quest)).not.toContain('meteorite');
    const discovery = JSON.parse(
      readFileSync(
        path.join(
          repoRoot,
          'content/quests/discoveries/jirachi-wish-song.json',
        ),
        'utf8',
      ),
    ) as { site: { zoneId: string; subAreaId: string } };
    expect(discovery.site).toEqual({
      zoneId: 'sunscar',
      subAreaId: 'starfall-sinkhole',
    });
  });

  it('keeps the Deoxys star-script discovery on the Rift Wit face', () => {
    const interaction = JSON.parse(
      readFileSync(
        path.join(
          repoRoot,
          'content/quests/interactions/deoxys-face-wit.json',
        ),
        'utf8',
      ),
    );
    expect(interaction.effects).toEqual(
      expect.arrayContaining([{ recordDiscovery: 'deoxys-star-script' }]),
    );
    const discovery = JSON.parse(
      readFileSync(
        path.join(
          repoRoot,
          'content/quests/discoveries/deoxys-star-script.json',
        ),
        'utf8',
      ),
    ) as { site: { zoneId: string; subAreaId: string } };
    expect(discovery.site).toEqual({ zoneId: 'seam', subAreaId: 'rift' });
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

describe('Gen III-C validator mutations', () => {
  it('emits QST-UNIQUE when Jirachi drops acquireUnique', () => {
    const contentDir = copyProductionContent();
    editJson(questPath(contentDir, 'mythical.jirachi'), (value) => {
      value.beats[3].effects = value.beats[3].effects.filter(
        (effect: any) => effect.acquireUnique === undefined,
      );
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-UNIQUE',
      'quests/mythical.jirachi.json.beats[3].effects',
    );
  });

  it('emits QST-UNIQUE when Deoxys drifts from the Seam level rule', () => {
    const contentDir = copyProductionContent();
    editJson(questPath(contentDir, 'mythical.deoxys'), (value) => {
      value.uniqueEncounter.level = 71;
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-UNIQUE',
      'quests/mythical.deoxys.json.uniqueEncounter.level',
    );
  });

  it('emits QST-LEAD when Deoxys loses its environmental lead source', () => {
    const contentDir = copyProductionContent();
    editJson(interactionPath(contentDir, 'deoxys-star-scar-read'), (value) => {
      value.effects = value.effects.filter(
        (effect: any) => effect.discoverQuest === undefined,
      );
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-LEAD',
      'quests/mythical.deoxys.json.leads[1].source',
    );
  });

  it('emits QST-LEAD when Jirachi loses its folded star-reader discovery', () => {
    const contentDir = copyProductionContent();
    editJson(interactionPath(contentDir, 'vesper-talk'), (value) => {
      value.effects = value.effects.filter(
        (effect: any) => effect.discoverQuest !== 'mythical.jirachi',
      );
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-LEAD',
      'quests/mythical.jirachi.json.leads[0].source',
    );
  });

  it('emits QST-HANDLER for an unregistered Jirachi trial handler', () => {
    const contentDir = copyProductionContent();
    editJson(interactionPath(contentDir, 'jirachi-song-watch'), (value) => {
      value.handlerId = 'mythical.jirachi.unknown';
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-HANDLER',
      'interactions/jirachi-song-watch.json.handlerId',
    );
  });

  it('emits QST-FLAG when the Jirachi wish handler stops producing its flags', () => {
    const contentDir = copyProductionContent();
    for (const interactionId of [
      'jirachi-wish-watch',
      'jirachi-wish-lamps',
      'jirachi-wish-tray',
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

  it('emits QST-GATE when Deoxys progression reads a badge', () => {
    const contentDir = copyProductionContent();
    editJson(questPath(contentDir, 'mythical.deoxys'), (value) => {
      value.beats[0].objectives[0].doneWhen = {
        all: [{ flag: 'world.deoxys.geologist-heard' }, { badgeAtLeast: 1 }],
      };
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-GATE',
      'quests/mythical.deoxys.json.beats[0].objectives[0].doneWhen.all[1].badgeAtLeast',
    );
  });

  it('emits QST-HANDLER when a handler declares a write outside its flag owner scope', () => {
    const contentDir = copyProductionContent();
    editJson(flagsPath(contentDir), (value) => {
      const flag = value.flags.find(
        (entry: any) => entry.id === 'mythical.jirachi.song-watch-held',
      );
      flag.owner = 'world';
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-HANDLER',
      expect.stringContaining(
        'handlers.mythical.jirachi.thousand-year-song.allowedFlagWrites[0]',
      ),
    );
  });
});
