import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  CELEBI_THREEFOLD_GROVE_HANDLER_ID,
  HO_OH_QUILL_HANDLER_ID,
  HO_OH_RITE_HANDLER_ID,
  LUGIA_PARTNERS_BELL_HANDLER_ID,
  PRODUCTION_QUEST_HANDLER_IMPLEMENTATIONS,
  PRODUCTION_QUEST_HANDLER_REGISTRY,
  advanceQuests,
  applyQuestEffects,
  calculateInstanceStats,
  conditionFactsFromSave,
  createSaveExportEnvelope,
  experienceForLevel,
  isTileBlocked,
  parseSaveExport,
  questSchema,
  releaseInstance,
  replaceSaveBody,
  runQuestHandler,
  serializeSaveFile,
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
  loadQuestCatalog,
  loadWorldCatalog,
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
  expectIssuePrefix,
  repoRoot,
  runCli,
} from './support/content-fixtures';
import { gameSnapshot } from './support/game-content';
import {
  loadProductionSaveContent,
  type ProductionSaveContent,
} from './support/save-content';
import { SAVE_FIXTURE_PATH } from './support/save-fixture';
import {
  createMemorySaveService,
  type MemorySaveServiceHandle,
} from './support/memory-save-service';
import {
  faceAndInteract,
  pathToAdjacent,
  tileBounds,
} from './support/world-navigation';

const LUGIA_QUEST_ID = 'legendary.lugia';
const HO_OH_QUEST_ID = 'legendary.ho-oh';
const CELEBI_QUEST_ID = 'mythical.celebi';

const LUGIA_FRONT_PAIRS: readonly (readonly [string, string, string])[] = [
  [
    'lugia-storm-shrine-1',
    'legendary.lugia.front-island-1-held',
    'legendary.lugia.front-island-1-unheld',
  ],
  [
    'lugia-storm-shrine-2',
    'legendary.lugia.front-island-2-held',
    'legendary.lugia.front-island-2-unheld',
  ],
  [
    'lugia-storm-shrine-3',
    'legendary.lugia.front-storm-wreck-held',
    'legendary.lugia.front-storm-wreck-unheld',
  ],
];
const HO_OH_DAIS_COLORS = [
  'red',
  'orange',
  'yellow',
  'green',
  'blue',
  'indigo',
  'violet',
] as const;
const CELEBI_STEP_PAIRS: readonly (readonly [string, string, string])[] = [
  [
    'celebi-seed-altar',
    'mythical.celebi.seed-planted',
    'mythical.celebi.seed-unplanted',
  ],
  [
    'celebi-roots',
    'mythical.celebi.roots-cleared',
    'mythical.celebi.roots-uncleared',
  ],
  [
    'celebi-time-niche',
    'mythical.celebi.seed-returned',
    'mythical.celebi.seed-unreturned',
  ],
];

const LUGIA_HANDLER_FLAGS: string[] = LUGIA_FRONT_PAIRS.flatMap(
  ([, held, reset]) => [held, reset],
);
const HO_OH_HANDLER_FLAGS: string[] = [
  'legendary.ho-oh.clear-chime-rung',
  ...HO_OH_DAIS_COLORS.flatMap((color) => [
    `legendary.ho-oh.dais-${color}-held`,
    `legendary.ho-oh.dais-${color}-unheld`,
  ]),
];
const CELEBI_HANDLER_FLAGS: string[] = CELEBI_STEP_PAIRS.flatMap(
  ([, held, reset]) => [held, reset],
);

const HO_OH_DAIS_RESETS = HO_OH_DAIS_COLORS.map((color) => ({
  choose: `legendary.ho-oh.dais-${color}-unheld`,
}));

function loadQuest(fileName: string) {
  const parsed = questSchema.parse(
    JSON.parse(
      readFileSync(
        path.join(repoRoot, `content/quests/quests/${fileName}`),
        'utf8',
      ),
    ),
  );
  if (parsed.kind !== 'legendary-mythical') {
    throw new Error(`${fileName} must be a Legendary/Mythical quest.`);
  }
  return parsed;
}

const lugiaQuest = loadQuest('legendary.lugia.json');
const hoOhQuest = loadQuest('legendary.ho-oh.json');
const celebiQuest = loadQuest('mythical.celebi.json');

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

function progressionJson(quest: {
  readonly leads: readonly unknown[];
  readonly beats: readonly {
    readonly objectives: readonly unknown[];
    readonly completeWhen?: unknown;
  }[];
}): string {
  return JSON.stringify({
    leads: quest.leads,
    beats: quest.beats.map((beat) => ({
      objectives: beat.objectives,
      ...(beat.completeWhen === undefined
        ? {}
        : { completeWhen: beat.completeWhen }),
    })),
  });
}

function flagGroups(): Record<string, string> {
  const registry = JSON.parse(
    readFileSync(path.join(repoRoot, 'content/quests/flags.json'), 'utf8'),
  ) as { flags: { id: string; group?: string }[] };
  const groups: Record<string, string> = {};
  for (const flag of registry.flags) {
    if (flag.group !== undefined) groups[flag.id] = flag.group;
  }
  return groups;
}

function interactionsWithHandler(handlerId: string): string[] {
  const directory = path.join(repoRoot, 'content/quests/interactions');
  return readdirSync(directory)
    .filter((name) => name.endsWith('.json'))
    .map(
      (name) =>
        JSON.parse(readFileSync(path.join(directory, name), 'utf8')) as {
          id: string;
          handlerId?: string;
        },
    )
    .filter((interaction) => interaction.handlerId === handlerId)
    .map((interaction) => interaction.id);
}

function withFlags(
  snapshot: SaveSnapshot,
  added: readonly string[],
): SaveSnapshot {
  return replaceSaveBody(snapshot, {
    flags: [...new Set([...snapshot.flags, ...added])],
  });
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

describe('Gen II-B authored Legendary/Mythical content', () => {
  it('authors Lugia as three ordered beats with the Partner\'s Bell signature', () => {
    expect(lugiaQuest).toMatchObject({
      id: LUGIA_QUEST_ID,
      kind: 'legendary-mythical',
      speciesId: 'lugia',
      title: "The Partner's Bell",
      journal: {
        lead: "The boatwright says three storm-fronts have closed on the islands and the sea has risen a hand's breadth since the shrines went quiet. The storm-shrines' gauges all point to the same mark; the old warning says: no one calms the sea alone.",
      },
      uniqueEncounter: {
        speciesId: 'lugia',
        site: { lairId: 'tideglass-deep-lair' },
        level: 46,
        acquisition: 'capture',
      },
    });
    expect(lugiaQuest.leads.map((lead) => lead.kind).sort()).toEqual([
      'environmental',
      'social',
    ]);
    expect(lugiaQuest.leads.map((lead) => lead.source)).toEqual([
      { interactionId: 'tideglass-boatwright-talk' },
      { interactionId: 'lugia-tide-gauge-1' },
    ]);
    expect(lugiaQuest.beats.map((beat) => beat.id)).toEqual([
      'three-fronts',
      'partners-bell',
      'drowned-bellows',
    ]);
    expect(lugiaQuest.beats.map((beat) => beat.role)).toEqual([
      'lead',
      'trial',
      'confrontation',
    ]);
    expect(
      lugiaQuest.beats
        .filter((beat) => beat.signatureId !== undefined)
        .map((beat) => beat.signatureId),
    ).toEqual(['legendary.lugia.partners-bell']);
    expect(lugiaQuest.beats[0]?.objectives.map((objective) => objective.id)).toEqual(
      ['hear-boatwright', 'read-the-shrines'],
    );
    expect(lugiaQuest.beats[0]?.objectives[1]?.progress).toEqual({
      flags: [
        'world.lugia.tide-gauge.1',
        'world.lugia.tide-gauge.2',
        'world.lugia.bell-frame-read',
        'world.lugia.old-mark-read',
      ],
      target: 4,
    });
    expect(lugiaQuest.beats[1]?.objectives[0]?.progress).toEqual({
      flags: [
        'legendary.lugia.front-island-1-held',
        'legendary.lugia.front-island-2-held',
        'legendary.lugia.front-storm-wreck-held',
      ],
      target: 3,
    });
    expect(lugiaQuest.beats[1]?.effects).toEqual(
      expect.arrayContaining([
        { setFlag: 'legendary.lugia.still-eye-open' },
        { setFlag: 'legendary.lugia.deep-gate-open' },
      ]),
    );
    expect(lugiaQuest.beats[2]?.objectives[0]?.doneWhen).toEqual({
      uniqueSlot: { speciesId: 'lugia', state: 'acquired' },
    });
    expect(lugiaQuest.beats[2]?.effects).toEqual(
      expect.arrayContaining([
        { acquireUnique: { speciesId: 'lugia' } },
        { setFlag: 'legendary.lugia.sea-settled' },
      ]),
    );
  });

  it('authors Ho-Oh as four ordered beats with the Rite of Seven Colors signature', () => {
    expect(hoOhQuest).toMatchObject({
      id: HO_OH_QUEST_ID,
      kind: 'legendary-mythical',
      speciesId: 'ho-oh',
      title: 'The Rite of Seven Colors',
      journal: {
        lead: "The forest-keeper says the Hollowheart's rainbow bough has not leafed since the harvest failed, and that the phoenix will answer only the old seven-color rite at the Crown Shrine. The bough holds one last quill; the old mark says: the rainbow comes to the pure of heart, not to the grasping hand.",
      },
      uniqueEncounter: {
        speciesId: 'ho-oh',
        site: { lairId: 'crown-shrine-lair' },
        level: 50,
        acquisition: 'capture',
      },
    });
    expect(hoOhQuest.leads.map((lead) => lead.kind).sort()).toEqual([
      'environmental',
      'social',
    ]);
    expect(hoOhQuest.leads.map((lead) => lead.source)).toEqual([
      { interactionId: 'hollowheart-forest-keeper-talk' },
      { interactionId: 'ho-oh-rainbow-bough' },
    ]);
    expect(hoOhQuest.beats.map((beat) => beat.id)).toEqual([
      'bare-bough',
      'rite-of-seven-colors',
      'quill-returned',
      'rainbow-nave',
    ]);
    expect(hoOhQuest.beats.map((beat) => beat.role)).toEqual([
      'lead',
      'trial',
      'trial',
      'confrontation',
    ]);
    expect(
      hoOhQuest.beats
        .filter((beat) => beat.signatureId !== undefined)
        .map((beat) => beat.signatureId),
    ).toEqual(['legendary.ho-oh.rite-of-seven-colors']);
    expect(hoOhQuest.beats[0]?.objectives.map((objective) => objective.id)).toEqual(
      ['hear-forest-keeper', 'read-the-bough'],
    );
    expect(hoOhQuest.beats[1]?.objectives.map((objective) => objective.id)).toEqual(
      ['ring-clear-chime', 'step-the-daises'],
    );
    expect(hoOhQuest.beats[1]?.objectives[1]?.progress).toEqual({
      flags: HO_OH_DAIS_COLORS.map(
        (color) => `legendary.ho-oh.dais-${color}-held`,
      ),
      target: 7,
    });
    expect(hoOhQuest.beats[1]?.effects).toEqual(
      expect.arrayContaining([
        { setFlag: 'legendary.ho-oh.rite-complete' },
        { setFlag: 'legendary.ho-oh.inner-court-open' },
      ]),
    );
    expect(hoOhQuest.beats[2]?.objectives.map((objective) => objective.id)).toEqual(
      ['return-quill'],
    );
    expect(hoOhQuest.beats[2]?.effects).toEqual(
      expect.arrayContaining([
        { setFlag: 'legendary.ho-oh.purity-confirmed' },
        { setFlag: 'legendary.ho-oh.rainbow-nave-open' },
      ]),
    );
    expect(hoOhQuest.beats[3]?.objectives.map((objective) => objective.id)).toEqual(
      ['capture-ho-oh'],
    );
    expect(hoOhQuest.beats[3]?.objectives[0]?.doneWhen).toEqual({
      uniqueSlot: { speciesId: 'ho-oh', state: 'acquired' },
    });
    expect(hoOhQuest.beats[3]?.effects).toEqual(
      expect.arrayContaining([
        { acquireUnique: { speciesId: 'ho-oh' } },
        { setFlag: 'legendary.ho-oh.hollowheart-blooms' },
      ]),
    );
  });

  it('authors Celebi as three ordered beats with the Threefold Grove signature', () => {
    expect(celebiQuest).toMatchObject({
      id: CELEBI_QUEST_ID,
      kind: 'legendary-mythical',
      speciesId: 'celebi',
      title: 'The Threefold Grove',
      journal: {
        lead: "The grove-keeper says the temple's flower grove has withered out of season and the remembering stones have gone dark. One seed remains at the grove's heart; the old mark says: what the forest remembers, the forest becomes.",
      },
      uniqueEncounter: {
        speciesId: 'celebi',
        site: { lairId: 'overgrown-temple-lair' },
        level: 32,
        acquisition: 'capture',
      },
    });
    expect(celebiQuest.leads.map((lead) => lead.kind).sort()).toEqual([
      'environmental',
      'social',
    ]);
    expect(celebiQuest.leads.map((lead) => lead.source)).toEqual([
      { interactionId: 'canopy-grove-keeper-talk' },
      { interactionId: 'celebi-remembering-stone-1' },
    ]);
    expect(celebiQuest.beats.map((beat) => beat.id)).toEqual([
      'withering-hour',
      'threefold-grove',
      'grove-remembers-tomorrow',
    ]);
    expect(celebiQuest.beats.map((beat) => beat.role)).toEqual([
      'lead',
      'trial',
      'confrontation',
    ]);
    expect(
      celebiQuest.beats
        .filter((beat) => beat.signatureId !== undefined)
        .map((beat) => beat.signatureId),
    ).toEqual(['mythical.celebi.threefold-grove']);
    expect(
      celebiQuest.beats[0]?.objectives.map((objective) => objective.id),
    ).toEqual(['hear-grove-keeper', 'read-the-temple']);
    expect(celebiQuest.beats[0]?.objectives[1]?.progress).toEqual({
      flags: [
        'world.celebi.remembering-stone.1',
        'world.celebi.remembering-stone.2',
        'world.celebi.remembering-stone.3',
        'world.celebi.grove-read',
        'world.celebi.time-worn-seed',
      ],
      target: 5,
    });
    expect(celebiQuest.beats[1]?.objectives[0]?.progress).toEqual({
      flags: [
        'mythical.celebi.seed-planted',
        'mythical.celebi.roots-cleared',
        'mythical.celebi.seed-returned',
      ],
      target: 3,
    });
    expect(celebiQuest.beats[1]?.effects).toEqual(
      expect.arrayContaining([
        { setFlag: 'mythical.celebi.grove-restored' },
        { setFlag: 'mythical.celebi.grove-open' },
      ]),
    );
    expect(celebiQuest.beats[2]?.objectives[0]?.doneWhen).toEqual({
      uniqueSlot: { speciesId: 'celebi', state: 'acquired' },
    });
    expect(celebiQuest.beats[2]?.effects).toEqual(
      expect.arrayContaining([
        { acquireUnique: { speciesId: 'celebi' } },
        { setFlag: 'mythical.celebi.temple-grove-blooms' },
      ]),
    );
  });

  it('grants no inventory item, currency, form choice, or other form', () => {
    for (const quest of [lugiaQuest, hoOhQuest, celebiQuest]) {
      expect(quest.rewards ?? []).toEqual([]);
      const effects = quest.beats.flatMap((beat) => beat.effects ?? []);
      expect(effects.length).toBeGreaterThan(0);
      expect(
        effects.every((effect) => 'setFlag' in effect || 'acquireUnique' in effect),
      ).toBe(true);
      expect(
        effects.some(
          (effect) =>
            'grantItem' in effect ||
            'grantMoney' in effect ||
            'grantFieldAbility' in effect ||
            'discoverWaypoint' in effect ||
            'recordDiscovery' in effect ||
            'choose' in effect ||
            'discoverQuest' in effect ||
            'setCompletionMark' in effect,
        ),
      ).toBe(false);
      expect(quest.uniqueEncounter.formChoice).toBeUndefined();
    }
  });

  it('keeps every progression condition on its own flags and its own unique slot', () => {
    const cases = [
      {
        quest: lugiaQuest,
        others: [HO_OH_QUEST_ID, CELEBI_QUEST_ID],
        species: 'lugia',
      },
      {
        quest: hoOhQuest,
        others: [LUGIA_QUEST_ID, CELEBI_QUEST_ID],
        species: 'ho-oh',
      },
      {
        quest: celebiQuest,
        others: [LUGIA_QUEST_ID, HO_OH_QUEST_ID],
        species: 'celebi',
      },
    ];
    for (const { quest, others, species } of cases) {
      const text = progressionJson(quest);
      expect(text).not.toContain('badgeAtLeast');
      expect(text).not.toContain('"badge"');
      expect(text).not.toContain('completionMark');
      expect(text).not.toContain('questStatus');
      expect(text).not.toContain('itemAtLeast');
      expect(text).not.toContain('moneyAtLeast');
      expect(text).not.toContain('variantFlag');
      expect(text).not.toContain('fieldAbility');
      expect(text).not.toContain('"owned"');
      for (const other of others) expect(text).not.toContain(other);
      expect(
        [...text.matchAll(/"uniqueSlot":\{"speciesId":"([^"]+)"/g)].map(
          (match) => match[1],
        ),
      ).toEqual([species]);
    }
  });
});

describe('Gen II-B code-owned handlers', () => {
  it('declares and implements every species handler with scoped writes', () => {
    const expectedDeclarations: {
      id: string;
      questId: string;
      kinds: string[];
      flags: string[];
      interactions: string[];
    }[] = [
      {
        id: LUGIA_PARTNERS_BELL_HANDLER_ID,
        questId: LUGIA_QUEST_ID,
        kinds: ['choose'],
        flags: LUGIA_HANDLER_FLAGS,
        interactions: LUGIA_FRONT_PAIRS.map(([interactionId]) => interactionId),
      },
      {
        id: HO_OH_RITE_HANDLER_ID,
        questId: HO_OH_QUEST_ID,
        kinds: ['setFlag', 'choose'],
        flags: HO_OH_HANDLER_FLAGS,
        interactions: [
          'ho-oh-chime-stand',
          ...HO_OH_DAIS_COLORS.map((color) => `ho-oh-dais-${color}`),
        ],
      },
      {
        id: HO_OH_QUILL_HANDLER_ID,
        questId: HO_OH_QUEST_ID,
        kinds: ['setFlag'],
        flags: ['legendary.ho-oh.quill-returned'],
        interactions: ['ho-oh-quill-dais'],
      },
      {
        id: CELEBI_THREEFOLD_GROVE_HANDLER_ID,
        questId: CELEBI_QUEST_ID,
        kinds: ['choose'],
        flags: CELEBI_HANDLER_FLAGS,
        interactions: CELEBI_STEP_PAIRS.map(([interactionId]) => interactionId),
      },
    ];
    for (const expected of expectedDeclarations) {
      const declaration = PRODUCTION_QUEST_HANDLER_REGISTRY.find(
        (candidate) => candidate.id === expected.id,
      );
      expect(declaration, expected.id).toBeDefined();
      expect(declaration).toMatchObject({
        scope: expected.questId,
        milestone: 'M3',
        allowedEffectKinds: expected.kinds,
      });
      expect([...(declaration?.allowedFlagWrites ?? [])].sort()).toEqual(
        [...expected.flags].sort(),
      );
      for (const flagId of declaration?.allowedFlagWrites ?? []) {
        expect(flagId.startsWith(`${expected.questId}.`)).toBe(true);
      }
      expect(
        typeof PRODUCTION_QUEST_HANDLER_IMPLEMENTATIONS[expected.id],
      ).toBe('function');
      expect(interactionsWithHandler(expected.id).sort()).toEqual(
        [...expected.interactions].sort(),
      );
    }
    // Each species has at least one content-specific handler.
    const scopes = new Set(
      PRODUCTION_QUEST_HANDLER_REGISTRY.filter(
        (declaration) => declaration.milestone === 'M3',
      ).map((declaration) => declaration.scope),
    );
    expect(scopes.has(LUGIA_QUEST_ID)).toBe(true);
    expect(scopes.has(HO_OH_QUEST_ID)).toBe(true);
    expect(scopes.has(CELEBI_QUEST_ID)).toBe(true);
  });

  it('rings the three storm-shrines only with the boatwright and the twin tide-bells', () => {
    const ready = ['world.lugia.partner-joined', 'world.lugia.twin-tide-bells'];
    for (const [interactionId, heldFlag, resetFlag] of LUGIA_FRONT_PAIRS) {
      expect(
        trialResult(
          LUGIA_PARTNERS_BELL_HANDLER_ID,
          LUGIA_QUEST_ID,
          ready,
          interactionId,
        ),
      ).toMatchObject({ ok: true, effects: [{ choose: heldFlag }] });
      expect(
        trialResult(
          LUGIA_PARTNERS_BELL_HANDLER_ID,
          LUGIA_QUEST_ID,
          ['world.lugia.partner-joined'],
          interactionId,
        ),
      ).toMatchObject({ ok: true, effects: [{ choose: resetFlag }] });
      expect(
        trialResult(
          LUGIA_PARTNERS_BELL_HANDLER_ID,
          LUGIA_QUEST_ID,
          ['world.lugia.twin-tide-bells'],
          interactionId,
        ),
      ).toMatchObject({ ok: true, effects: [{ choose: resetFlag }] });
      expect(
        trialResult(
          LUGIA_PARTNERS_BELL_HANDLER_ID,
          LUGIA_QUEST_ID,
          [],
          interactionId,
        ),
      ).toMatchObject({ ok: true, effects: [{ choose: resetFlag }] });
    }
    expect(
      trialResult(
        LUGIA_PARTNERS_BELL_HANDLER_ID,
        LUGIA_QUEST_ID,
        ready,
        'lugia-unknown-shrine',
      ),
    ).toMatchObject({ ok: true, effects: [] });
  });

  it('rings the Clear Chime before the seven daises in rainbow order and resets all on a wrong step', () => {
    expect(
      trialResult(
        HO_OH_RITE_HANDLER_ID,
        HO_OH_QUEST_ID,
        [],
        'ho-oh-chime-stand',
      ),
    ).toMatchObject({
      ok: true,
      effects: [{ setFlag: 'legendary.ho-oh.clear-chime-rung' }],
    });
    expect(
      trialResult(HO_OH_RITE_HANDLER_ID, HO_OH_QUEST_ID, [], 'ho-oh-dais-red'),
    ).toMatchObject({ ok: true, effects: HO_OH_DAIS_RESETS });

    let flags = ['legendary.ho-oh.clear-chime-rung'];
    for (const color of HO_OH_DAIS_COLORS) {
      const heldFlag = `legendary.ho-oh.dais-${color}-held`;
      expect(
        trialResult(
          HO_OH_RITE_HANDLER_ID,
          HO_OH_QUEST_ID,
          flags,
          `ho-oh-dais-${color}`,
        ),
      ).toMatchObject({ ok: true, effects: [{ choose: heldFlag }] });
      flags = [...flags, heldFlag];
    }

    expect(
      trialResult(
        HO_OH_RITE_HANDLER_ID,
        HO_OH_QUEST_ID,
        [
          'legendary.ho-oh.clear-chime-rung',
          'legendary.ho-oh.dais-red-held',
          'legendary.ho-oh.dais-orange-held',
        ],
        'ho-oh-dais-green',
      ),
    ).toMatchObject({ ok: true, effects: HO_OH_DAIS_RESETS });
    expect(
      trialResult(
        HO_OH_RITE_HANDLER_ID,
        HO_OH_QUEST_ID,
        [
          'legendary.ho-oh.clear-chime-rung',
          'legendary.ho-oh.dais-red-held',
          'legendary.ho-oh.dais-orange-held',
        ],
        'ho-oh-dais-red',
      ),
    ).toMatchObject({ ok: true, effects: HO_OH_DAIS_RESETS });
  });

  it('clears held daises through their exclusive groups when a wrong step resets', () => {
    const snapshot = gameSnapshot({
      flags: [
        'legendary.ho-oh.dais-red-held',
        'legendary.ho-oh.dais-orange-held',
      ],
    });
    const applied = applyQuestEffects(snapshot, HO_OH_DAIS_RESETS, {
      flagGroups: flagGroups(),
    });
    if (!applied.ok) throw new Error('The reset effects did not apply.');
    expect(applied.snapshot.flags).toContain('legendary.ho-oh.dais-red-unheld');
    expect(applied.snapshot.flags).not.toContain(
      'legendary.ho-oh.dais-red-held',
    );
    expect(applied.snapshot.flags).toContain(
      'legendary.ho-oh.dais-orange-unheld',
    );
    expect(applied.snapshot.flags).not.toContain(
      'legendary.ho-oh.dais-orange-held',
    );
  });

  it('returns the Prism Quill only when it is carried and not already returned', () => {
    expect(
      trialResult(
        HO_OH_QUILL_HANDLER_ID,
        HO_OH_QUEST_ID,
        [],
        'ho-oh-quill-dais',
      ),
    ).toMatchObject({ ok: true, effects: [] });
    expect(
      trialResult(
        HO_OH_QUILL_HANDLER_ID,
        HO_OH_QUEST_ID,
        ['world.ho-oh.prism-quill'],
        'ho-oh-quill-dais',
      ),
    ).toMatchObject({
      ok: true,
      effects: [{ setFlag: 'legendary.ho-oh.quill-returned' }],
    });
    expect(
      trialResult(
        HO_OH_QUILL_HANDLER_ID,
        HO_OH_QUEST_ID,
        ['world.ho-oh.prism-quill', 'legendary.ho-oh.quill-returned'],
        'ho-oh-quill-dais',
      ),
    ).toMatchObject({ ok: true, effects: [] });
  });

  it('walks the threefold grove in past, present, future order and resets wrong steps', () => {
    const seed = ['world.celebi.time-worn-seed'];
    expect(
      trialResult(
        CELEBI_THREEFOLD_GROVE_HANDLER_ID,
        CELEBI_QUEST_ID,
        [],
        'celebi-seed-altar',
      ),
    ).toMatchObject({
      ok: true,
      effects: [{ choose: 'mythical.celebi.seed-unplanted' }],
    });
    expect(
      trialResult(
        CELEBI_THREEFOLD_GROVE_HANDLER_ID,
        CELEBI_QUEST_ID,
        seed,
        'celebi-roots',
      ),
    ).toMatchObject({
      ok: true,
      effects: [{ choose: 'mythical.celebi.roots-uncleared' }],
    });

    let flags = [...seed];
    for (const [interactionId, heldFlag] of CELEBI_STEP_PAIRS) {
      expect(
        trialResult(
          CELEBI_THREEFOLD_GROVE_HANDLER_ID,
          CELEBI_QUEST_ID,
          flags,
          interactionId,
        ),
      ).toMatchObject({ ok: true, effects: [{ choose: heldFlag }] });
      flags = [...flags, heldFlag];
    }

    expect(
      trialResult(
        CELEBI_THREEFOLD_GROVE_HANDLER_ID,
        CELEBI_QUEST_ID,
        [
          'world.celebi.time-worn-seed',
          'mythical.celebi.seed-planted',
          'mythical.celebi.roots-cleared',
        ],
        'celebi-seed-altar',
      ),
    ).toMatchObject({
      ok: true,
      effects: [{ choose: 'mythical.celebi.seed-unplanted' }],
    });
    expect(
      trialResult(
        CELEBI_THREEFOLD_GROVE_HANDLER_ID,
        CELEBI_QUEST_ID,
        seed,
        'celebi-unknown-stone',
      ),
    ).toMatchObject({ ok: true, effects: [] });
  });

  it('rejects a handler invocation with the wrong quest scope', () => {
    const snapshot = gameSnapshot();
    for (const [handlerId, interactionId] of [
      [LUGIA_PARTNERS_BELL_HANDLER_ID, 'lugia-storm-shrine-1'],
      [HO_OH_RITE_HANDLER_ID, 'ho-oh-dais-red'],
      [HO_OH_QUILL_HANDLER_ID, 'ho-oh-quill-dais'],
      [CELEBI_THREEFOLD_GROVE_HANDLER_ID, 'celebi-seed-altar'],
    ] as const) {
      expect(
        runQuestHandler(
          {
            handlerId,
            ownerQuestId: 'side.orchard-second-harvest',
            snapshot,
            facts: conditionFactsFromSave(snapshot),
            interactionId,
          },
          PRODUCTION_QUEST_HANDLER_IMPLEMENTATIONS,
          PRODUCTION_QUEST_HANDLER_REGISTRY,
        ),
      ).toMatchObject({ ok: false, reason: 'scope-mismatch' });
    }
  });

  it('guards undeclared effect kinds and flag writes', () => {
    const declaration = {
      id: 'legendary.lugia.test-guard',
      scope: LUGIA_QUEST_ID,
      milestone: 'M3' as const,
      allowedFlagWrites: [],
      allowedEffectKinds: [],
    };
    const snapshot = gameSnapshot();
    const invocation = {
      handlerId: declaration.id,
      ownerQuestId: LUGIA_QUEST_ID,
      snapshot,
      facts: conditionFactsFromSave(snapshot),
      interactionId: 'lugia-storm-shrine-1',
    };
    const implementation = () => [
      { setFlag: 'legendary.lugia.sea-settled' as const },
    ];
    const registry = { [declaration.id]: implementation };
    expect(runQuestHandler(invocation, registry, [declaration])).toMatchObject({
      ok: false,
      reason: 'undeclared-effect',
    });
    expect(
      runQuestHandler(invocation, registry, [
        { ...declaration, allowedEffectKinds: ['setFlag'] },
      ]),
    ).toMatchObject({ ok: false, reason: 'undeclared-flag-write' });
  });
});

describe('Gen II-B beat progression', () => {
  const definitions = {
    [LUGIA_QUEST_ID]: lugiaQuest,
    [HO_OH_QUEST_ID]: hoOhQuest,
    [CELEBI_QUEST_ID]: celebiQuest,
  };

  function beatSeed(
    questId: string,
    beatId: string,
    flags: readonly string[],
    speciesId: string,
  ): SaveSnapshot {
    const base = withUniqueSlot(gameSnapshot(), speciesId, 'unacquired');
    return replaceSaveBody(base, {
      flags: [...flags],
      quests: { [questId]: { status: 'active' as const, beatId } },
    });
  }

  it('walks Lugia from the Three Fronts through the Partner\'s Bell to the capture', () => {
    let current = beatSeed(LUGIA_QUEST_ID, 'three-fronts', [
      'world.lugia.boatwright-heard',
      'world.lugia.tide-gauge.1',
      'world.lugia.tide-gauge.2',
      'world.lugia.bell-frame-read',
      'world.lugia.old-mark-read',
    ], 'lugia');
    let result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[LUGIA_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'partners-bell',
    });

    current = withFlags(result.snapshot, [
      'legendary.lugia.front-island-1-held',
      'legendary.lugia.front-island-2-held',
      'legendary.lugia.front-storm-wreck-held',
    ]);
    result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[LUGIA_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'drowned-bellows',
    });
    expect(result.snapshot.flags).toEqual(
      expect.arrayContaining([
        'legendary.lugia.still-eye-open',
        'legendary.lugia.deep-gate-open',
      ]),
    );

    current = withUniqueSlot(result.snapshot, 'lugia', 'acquired');
    result = advanceQuests(current, {
      questDefinitions: definitions,
      acquireUnique: (snapshot) => snapshot,
    });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[LUGIA_QUEST_ID]).toEqual({
      status: 'complete',
      beatId: 'drowned-bellows',
    });
    expect(result.snapshot.flags).toContain('legendary.lugia.sea-settled');
    expect(result.events).toEqual([
      {
        type: 'beat-complete',
        questId: LUGIA_QUEST_ID,
        beatId: 'drowned-bellows',
      },
      { type: 'quest-complete', questId: LUGIA_QUEST_ID },
    ]);

    const notYet = advanceQuests(
      beatSeed(LUGIA_QUEST_ID, 'drowned-bellows', [], 'lugia'),
      {
        questDefinitions: definitions,
        acquireUnique: (snapshot) => snapshot,
      },
    );
    if (!notYet.ok) throw new Error(notYet.reason);
    expect(notYet.events).toEqual([]);
    expect(notYet.snapshot.quests[LUGIA_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'drowned-bellows',
    });
  });

  it('walks Ho-Oh from the Bare Bough through the rite and quill to the capture', () => {
    let current = beatSeed(HO_OH_QUEST_ID, 'bare-bough', [
      'world.ho-oh.forest-keeper-heard',
      'world.ho-oh.rainbow-bough-read',
      'world.ho-oh.inscription-read',
    ], 'ho-oh');
    let result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[HO_OH_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'rite-of-seven-colors',
    });

    current = withFlags(result.snapshot, [
      'legendary.ho-oh.clear-chime-rung',
      ...HO_OH_DAIS_COLORS.map(
        (color) => `legendary.ho-oh.dais-${color}-held`,
      ),
    ]);
    result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[HO_OH_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'quill-returned',
    });
    expect(result.snapshot.flags).toEqual(
      expect.arrayContaining([
        'legendary.ho-oh.rite-complete',
        'legendary.ho-oh.inner-court-open',
      ]),
    );

    current = withFlags(result.snapshot, [
      'legendary.ho-oh.quill-returned',
    ]);
    result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[HO_OH_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'rainbow-nave',
    });
    expect(result.snapshot.flags).toEqual(
      expect.arrayContaining([
        'legendary.ho-oh.purity-confirmed',
        'legendary.ho-oh.rainbow-nave-open',
      ]),
    );

    current = withUniqueSlot(result.snapshot, 'ho-oh', 'acquired');
    result = advanceQuests(current, {
      questDefinitions: definitions,
      acquireUnique: (snapshot) => snapshot,
    });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[HO_OH_QUEST_ID]).toEqual({
      status: 'complete',
      beatId: 'rainbow-nave',
    });
    expect(result.snapshot.flags).toContain(
      'legendary.ho-oh.hollowheart-blooms',
    );
    expect(result.events).toEqual([
      {
        type: 'beat-complete',
        questId: HO_OH_QUEST_ID,
        beatId: 'rainbow-nave',
      },
      { type: 'quest-complete', questId: HO_OH_QUEST_ID },
    ]);

    const notYet = advanceQuests(
      beatSeed(HO_OH_QUEST_ID, 'rainbow-nave', [], 'ho-oh'),
      {
        questDefinitions: definitions,
        acquireUnique: (snapshot) => snapshot,
      },
    );
    if (!notYet.ok) throw new Error(notYet.reason);
    expect(notYet.events).toEqual([]);
    expect(notYet.snapshot.quests[HO_OH_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'rainbow-nave',
    });
  });

  it('walks Celebi from the Withering Hour through the Threefold Grove to the capture', () => {
    let current = beatSeed(CELEBI_QUEST_ID, 'withering-hour', [
      'world.celebi.grove-keeper-heard',
      'world.celebi.remembering-stone.1',
      'world.celebi.remembering-stone.2',
      'world.celebi.remembering-stone.3',
      'world.celebi.grove-read',
      'world.celebi.time-worn-seed',
    ], 'celebi');
    let result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[CELEBI_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'threefold-grove',
    });

    current = withFlags(result.snapshot, [
      'mythical.celebi.seed-planted',
      'mythical.celebi.roots-cleared',
      'mythical.celebi.seed-returned',
    ]);
    result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[CELEBI_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'grove-remembers-tomorrow',
    });
    expect(result.snapshot.flags).toEqual(
      expect.arrayContaining([
        'mythical.celebi.grove-restored',
        'mythical.celebi.grove-open',
      ]),
    );

    current = withUniqueSlot(result.snapshot, 'celebi', 'acquired');
    result = advanceQuests(current, {
      questDefinitions: definitions,
      acquireUnique: (snapshot) => snapshot,
    });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[CELEBI_QUEST_ID]).toEqual({
      status: 'complete',
      beatId: 'grove-remembers-tomorrow',
    });
    expect(result.snapshot.flags).toContain(
      'mythical.celebi.temple-grove-blooms',
    );
    expect(result.events).toEqual([
      {
        type: 'beat-complete',
        questId: CELEBI_QUEST_ID,
        beatId: 'grove-remembers-tomorrow',
      },
      { type: 'quest-complete', questId: CELEBI_QUEST_ID },
    ]);

    const notYet = advanceQuests(
      beatSeed(CELEBI_QUEST_ID, 'grove-remembers-tomorrow', [], 'celebi'),
      {
        questDefinitions: definitions,
        acquireUnique: (snapshot) => snapshot,
      },
    );
    if (!notYet.ok) throw new Error(notYet.reason);
    expect(notYet.events).toEqual([]);
    expect(notYet.snapshot.quests[CELEBI_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'grove-remembers-tomorrow',
    });
  });
});

/* ------------------------------------------------------------------ */
/* Production integration: maps, leads, handlers, capture, retry      */
/* ------------------------------------------------------------------ */

const FIXED_NOW = '2026-01-02T03:04:05.000Z';

let content: ProductionSaveContent;
let game: GameContent;
let world: WorldCatalog;
let questCatalog: QuestCatalog;
let dialogue: DialogueCatalog;
let battleContent: BattleContent;

const fixture = JSON.parse(
  readFileSync(SAVE_FIXTURE_PATH, 'utf8'),
) as SaveSnapshot;

beforeAll(async () => {
  content = await loadProductionSaveContent();
  [game, world, questCatalog, dialogue, battleContent] = await Promise.all([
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

function seededSave(input: {
  readonly questId: string;
  readonly beatId: string;
  readonly flags: readonly string[];
  readonly location: LocationState;
}): SaveSnapshot {
  const party = fixture.party.instances.map((instance) => {
    if (instance.id !== 'pokemon-1') return instance;
    const species = game.progression.species[instance.speciesId];
    if (species === undefined) throw new Error('Missing Eevee species facts.');
    const leveled = {
      ...instance,
      level: 50,
      experience: experienceForLevel(species.growthRate, 50),
    };
    const maxHp = calculateInstanceStats(leveled, game.progression).maxHp;
    return { ...leveled, currentHp: maxHp };
  });
  return replaceSaveBody(fixture, {
    party: { instances: party },
    location: input.location,
    quests: { [input.questId]: { status: 'active' as const, beatId: input.beatId } },
    flags: [...input.flags],
    bag: {
      items: [{ itemId: 'master-ball', quantity: 1 }],
      keyItems: [],
      tms: [],
    },
  });
}

function atLocation(location: LocationState): SaveSnapshot {
  return replaceSaveBody(fixture, { location, quests: {}, flags: [] });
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
    quests: questCatalog,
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
  const route = pathToAdjacent(
    map,
    { tileX: start.tileX, tileY: start.tileY, facing: 'down' },
    tileBounds(map, target),
    spawnTilesOf(map),
  );
  expect(route.length).toBeGreaterThanOrEqual(0);
}

function assertSpawnApproachable(
  map: RuntimeMapRecord,
  start: { readonly tileX: number; readonly tileY: number },
  spawnId: string,
): void {
  const spawn = map.spawns.find((candidate) => candidate.id === spawnId);
  if (spawn === undefined) throw new Error(`Unknown spawn ${spawnId}.`);
  expect(isTileBlocked(map, spawn.tileX, spawn.tileY)).toBe(false);
  const route = pathToAdjacent(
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
  expect(route.length).toBeGreaterThanOrEqual(0);
}

function playerStart(map: RuntimeMapRecord) {
  const spawn = map.spawns.find((candidate) => candidate.role === 'player-start');
  if (spawn === undefined) {
    throw new Error(`${map.id} needs a player-start spawn.`);
  }
  return spawn;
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

interface UniqueScenario {
  readonly questId: string;
  readonly beatId: string;
  readonly flags: readonly string[];
  readonly zoneId: string;
  readonly subAreaId: string;
  readonly entryAnchor: string;
  readonly spawnId: string;
  readonly speciesId: string;
  readonly level: number;
  readonly worldChangeFlag: string;
}

const LUGIA_SCENARIO: UniqueScenario = {
  questId: LUGIA_QUEST_ID,
  beatId: 'drowned-bellows',
  flags: [
    'legendary.lugia.front-island-1-held',
    'legendary.lugia.front-island-2-held',
    'legendary.lugia.front-storm-wreck-held',
    'legendary.lugia.still-eye-open',
    'legendary.lugia.deep-gate-open',
  ],
  zoneId: 'tideglass',
  subAreaId: 'tideglass-deep-drowned-bellows',
  entryAnchor: 'drowned-bellows-entry',
  spawnId: 'drowned-bellows-lugia',
  speciesId: 'lugia',
  level: 46,
  worldChangeFlag: 'legendary.lugia.sea-settled',
};

const HO_OH_SCENARIO: UniqueScenario = {
  questId: HO_OH_QUEST_ID,
  beatId: 'rainbow-nave',
  flags: [
    'world.ho-oh.prism-quill',
    'legendary.ho-oh.clear-chime-rung',
    ...HO_OH_DAIS_COLORS.map(
      (color) => `legendary.ho-oh.dais-${color}-held`,
    ),
    'legendary.ho-oh.rite-complete',
    'legendary.ho-oh.inner-court-open',
    'legendary.ho-oh.quill-returned',
    'legendary.ho-oh.purity-confirmed',
    'legendary.ho-oh.rainbow-nave-open',
  ],
  zoneId: 'spireward',
  subAreaId: 'upper-range-rainbow-nave',
  entryAnchor: 'rainbow-nave-entry',
  spawnId: 'rainbow-nave-ho-oh',
  speciesId: 'ho-oh',
  level: 50,
  worldChangeFlag: 'legendary.ho-oh.hollowheart-blooms',
};

const CELEBI_SCENARIO: UniqueScenario = {
  questId: CELEBI_QUEST_ID,
  beatId: 'grove-remembers-tomorrow',
  flags: [
    'world.celebi.time-worn-seed',
    'mythical.celebi.seed-planted',
    'mythical.celebi.roots-cleared',
    'mythical.celebi.seed-returned',
    'mythical.celebi.grove-restored',
    'mythical.celebi.grove-open',
  ],
  zoneId: 'canopy',
  subAreaId: 'overgrown-temple-grove-remembers',
  entryAnchor: 'grove-remembers-entry',
  spawnId: 'grove-remembers-celebi',
  speciesId: 'celebi',
  level: 32,
  worldChangeFlag: 'mythical.celebi.temple-grove-blooms',
};

function scenarioSnapshot(scenario: UniqueScenario): SaveSnapshot {
  return seededSave({
    questId: scenario.questId,
    beatId: scenario.beatId,
    flags: scenario.flags,
    location: {
      zoneId: scenario.zoneId,
      subAreaId: scenario.subAreaId,
      anchorId: scenario.entryAnchor,
    },
  });
}

describe('Gen II-B map wiring and reachability', () => {
  it('gates the Drowned Bellows and wires the Lugia trial sites', async () => {
    const island = await world.loadMap('island-shrines');
    const islandStart = playerStart(island);
    for (const objectId of [
      'lugia-tide-gauge-1',
      'lugia-tide-gauge-2',
      'lugia-old-mark',
      'lugia-storm-shrine-1',
      'lugia-storm-shrine-2',
    ]) {
      expect(island.objects).toContainEqual(
        expect.objectContaining({
          kind: 'prop',
          id: objectId,
          interactionId: objectId,
        }),
      );
      assertPropReachable(island, islandStart, objectId);
    }

    const wreck = await world.loadMap('storm-wreck');
    const wreckStart = playerStart(wreck);
    for (const objectId of ['lugia-bell-frame', 'lugia-storm-shrine-3']) {
      expect(wreck.objects).toContainEqual(
        expect.objectContaining({
          kind: 'prop',
          id: objectId,
          interactionId: objectId,
        }),
      );
      assertPropReachable(wreck, wreckStart, objectId);
    }

    const hamlet = await world.loadMap('fishing-hamlet');
    expect(hamlet.objects).toContainEqual(
      expect.objectContaining({
        kind: 'npc',
        id: 'tideglass-boatwright',
        interactionId: 'tideglass-boatwright-talk',
      }),
    );
    assertPropReachable(hamlet, playerStart(hamlet), 'tideglass-boatwright');

    const deep = await world.loadMap('tideglass-deep');
    expect(
      deep.objects.find(
        (object) =>
          object.kind === 'transition' &&
          object.id === 'tideglass-deep-drowned-bellows-entrance',
      ),
    ).toMatchObject({
      kind: 'transition',
      trigger: 'enter',
      visibleWhenFlag: 'legendary.lugia.deep-gate-open',
      target: {
        zoneId: 'tideglass',
        subAreaId: 'tideglass-deep-drowned-bellows',
        anchorId: 'drowned-bellows-entry',
      },
    });
    expect(deep.spawns).toContainEqual(
      expect.objectContaining({
        id: 'tideglass-deep-drowned-bellows-exit',
        role: 'entry',
      }),
    );
    expect(
      stepPlayer(
        deep,
        { tileX: 42, tileY: 18, facing: 'up' },
        'up',
        new Set(),
      ).transition,
    ).toBeNull();
    expect(
      stepPlayer(
        deep,
        { tileX: 42, tileY: 18, facing: 'up' },
        'up',
        new Set(['legendary.lugia.deep-gate-open']),
      ).transition?.id,
    ).toBe('tideglass-deep-drowned-bellows-entrance');
    const deepEntry = deep.spawns.find(
      (spawn) => spawn.anchorId === 'tideglass-deep-blue-hole-landing',
    );
    if (deepEntry === undefined) {
      throw new Error('Tideglass Deep needs its blue-hole landing spawn.');
    }
    assertPropReachable(deep, deepEntry, 'drowned-bellows-partner');

    const index = world.worldIndexByMapId['tideglass-deep-drowned-bellows'];
    expect(index).toMatchObject({ fastTravel: 'disabled' });
    expect(index?.fastTravelReason).toMatch(/Drowned Bellows/);
    const room = await world.loadMap('tideglass-deep-drowned-bellows');
    expect(room).toMatchObject({
      id: 'tideglass-deep-drowned-bellows',
      zoneId: 'tideglass',
      subAreaId: 'tideglass-deep-drowned-bellows',
      environment: 'interior',
    });
    expect(room.spawns).toContainEqual(
      expect.objectContaining({
        id: 'drowned-bellows-lugia',
        role: 'unique',
        referenceId: 'lugia',
      }),
    );
    expect(room.objects).toContainEqual(
      expect.objectContaining({
        kind: 'prop',
        id: 'drowned-bellows-sea-settled',
        visibleWhenFlag: 'legendary.lugia.sea-settled',
      }),
    );
    const entry = room.spawns.find((spawn) => spawn.role === 'entry');
    if (entry === undefined) throw new Error('The room needs an entry spawn.');
    expect(
      stepPlayer(
        room,
        { tileX: entry.tileX, tileY: entry.tileY, facing: 'up' },
        'down',
        new Set(),
      ).transition?.id,
    ).toBe('drowned-bellows-exit');
    expect(
      room.objects.find(
        (object) =>
          object.kind === 'transition' && object.id === 'drowned-bellows-exit',
      ),
    ).toMatchObject({
      target: {
        zoneId: 'tideglass',
        subAreaId: 'tideglass-deep',
        anchorId: 'tideglass-deep-drowned-bellows-exit',
      },
    });
    assertSpawnApproachable(room, entry, 'drowned-bellows-lugia');
    for (const objectId of [
      'drowned-bellows-bell-west',
      'drowned-bellows-bell-east',
      'drowned-bellows-eye',
      'drowned-bellows-sea-settled',
      'drowned-bellows-storm-fronts',
    ]) {
      assertPropReachable(room, entry, objectId);
    }
    expect(
      room.objects.filter((object) => object.kind === 'light').length,
    ).toBeLessThanOrEqual(10);
  }, 240000);

  it('gates the Rainbow Nave and wires the Ho-Oh trial sites', async () => {
    const hollow = await world.loadMap('hollowheart');
    expect(hollow.objects).toContainEqual(
      expect.objectContaining({
        kind: 'npc',
        id: 'hollowheart-forest-keeper',
        interactionId: 'hollowheart-forest-keeper-talk',
      }),
    );
    for (const objectId of [
      'ho-oh-rainbow-bough',
      'ho-oh-inscription',
    ]) {
      expect(hollow.objects).toContainEqual(
        expect.objectContaining({
          kind: 'prop',
          id: objectId,
          interactionId: objectId,
        }),
      );
    }
    for (const objectId of [
      'hollowheart-forest-keeper',
      'ho-oh-rainbow-bough',
      'ho-oh-inscription',
    ]) {
      assertPropReachable(hollow, playerStart(hollow), objectId);
    }

    const range = await world.loadMap('upper-range');
    expect(range.objects).toContainEqual(
      expect.objectContaining({
        kind: 'npc',
        id: 'crown-shrine-keeper',
        interactionId: 'crown-shrine-keeper-talk',
      }),
    );
    for (const objectId of [
      'ho-oh-chime-stand',
      'crown-shrine-keeper',
      'ho-oh-quill-dais',
      ...HO_OH_DAIS_COLORS.map((color) => `ho-oh-dais-${color}`),
    ]) {
      assertPropReachable(range, playerStart(range), objectId);
    }
    for (const color of HO_OH_DAIS_COLORS) {
      expect(range.objects).toContainEqual(
        expect.objectContaining({
          kind: 'prop',
          id: `ho-oh-dais-${color}`,
          interactionId: `ho-oh-dais-${color}`,
        }),
      );
    }
    expect(
      range.objects.find(
        (object) =>
          object.kind === 'prop' && object.id === 'ho-oh-quill-dais',
      ),
    ).toMatchObject({ interactionId: 'ho-oh-quill-dais' });
    expect(
      range.objects.find(
        (object) =>
          object.kind === 'transition' &&
          object.id === 'upper-range-rainbow-nave-entrance',
      ),
    ).toMatchObject({
      kind: 'transition',
      trigger: 'enter',
      visibleWhenFlag: 'legendary.ho-oh.rainbow-nave-open',
      target: {
        zoneId: 'spireward',
        subAreaId: 'upper-range-rainbow-nave',
        anchorId: 'rainbow-nave-entry',
      },
    });
    expect(range.spawns).toContainEqual(
      expect.objectContaining({
        id: 'upper-range-rainbow-nave-exit',
        role: 'entry',
      }),
    );
    expect(
      stepPlayer(
        range,
        { tileX: 30, tileY: 11, facing: 'up' },
        'up',
        new Set(),
      ).transition,
    ).toBeNull();
    expect(
      stepPlayer(
        range,
        { tileX: 30, tileY: 11, facing: 'up' },
        'up',
        new Set(['legendary.ho-oh.rainbow-nave-open']),
      ).transition?.id,
    ).toBe('upper-range-rainbow-nave-entrance');

    const index = world.worldIndexByMapId['upper-range-rainbow-nave'];
    expect(index).toMatchObject({ fastTravel: 'disabled' });
    expect(index?.fastTravelReason).toMatch(/Rainbow Nave/);
    const room = await world.loadMap('upper-range-rainbow-nave');
    expect(room).toMatchObject({
      id: 'upper-range-rainbow-nave',
      zoneId: 'spireward',
      subAreaId: 'upper-range-rainbow-nave',
      environment: 'interior',
    });
    expect(room.spawns).toContainEqual(
      expect.objectContaining({
        id: 'rainbow-nave-ho-oh',
        role: 'unique',
        referenceId: 'ho-oh',
      }),
    );
    expect(room.objects).toContainEqual(
      expect.objectContaining({
        kind: 'prop',
        id: 'rainbow-nave-blooms',
        visibleWhenFlag: 'legendary.ho-oh.hollowheart-blooms',
      }),
    );
    const entry = room.spawns.find((spawn) => spawn.role === 'entry');
    if (entry === undefined) throw new Error('The room needs an entry spawn.');
    expect(
      stepPlayer(
        room,
        { tileX: entry.tileX, tileY: entry.tileY, facing: 'up' },
        'down',
        new Set(),
      ).transition?.id,
    ).toBe('rainbow-nave-exit');
    expect(
      room.objects.find(
        (object) =>
          object.kind === 'transition' && object.id === 'rainbow-nave-exit',
      ),
    ).toMatchObject({
      target: {
        zoneId: 'spireward',
        subAreaId: 'upper-range',
        anchorId: 'upper-range-rainbow-nave-exit',
      },
    });
    assertSpawnApproachable(room, entry, 'rainbow-nave-ho-oh');
    for (const objectId of [
      'rainbow-nave-dais-west',
      'rainbow-nave-dais-east',
      'rainbow-nave-belfry',
      'rainbow-nave-blooms',
      'rainbow-nave-purity',
    ]) {
      assertPropReachable(room, entry, objectId);
    }
  }, 240000);

  it('gates the Grove That Remembers Tomorrow and wires the Celebi trial sites', async () => {
    const camp = await world.loadMap('terraced-camp');
    expect(camp.objects).toContainEqual(
      expect.objectContaining({
        kind: 'npc',
        id: 'canopy-grove-keeper',
        interactionId: 'canopy-grove-keeper-talk',
      }),
    );
    assertPropReachable(camp, playerStart(camp), 'canopy-grove-keeper');

    const temple = await world.loadMap('overgrown-temple');
    for (const objectId of [
      'celebi-remembering-stone-1',
      'celebi-remembering-stone-2',
      'celebi-remembering-stone-3',
      'celebi-withered-grove',
      'celebi-time-worn-seed',
      'celebi-seed-altar',
      'celebi-roots',
      'celebi-time-niche',
    ]) {
      expect(temple.objects).toContainEqual(
        expect.objectContaining({
          kind: 'prop',
          id: objectId,
          interactionId: objectId,
        }),
      );
      assertPropReachable(temple, playerStart(temple), objectId);
    }
    expect(
      temple.objects.find(
        (object) =>
          object.kind === 'transition' &&
          object.id === 'overgrown-temple-grove-remembers-entrance',
      ),
    ).toMatchObject({
      kind: 'transition',
      trigger: 'enter',
      visibleWhenFlag: 'mythical.celebi.grove-open',
      target: {
        zoneId: 'canopy',
        subAreaId: 'overgrown-temple-grove-remembers',
        anchorId: 'grove-remembers-entry',
      },
    });
    expect(temple.spawns).toContainEqual(
      expect.objectContaining({
        id: 'overgrown-temple-grove-remembers-exit',
        role: 'entry',
      }),
    );
    expect(
      stepPlayer(
        temple,
        { tileX: 15, tileY: 11, facing: 'up' },
        'up',
        new Set(),
      ).transition,
    ).toBeNull();
    expect(
      stepPlayer(
        temple,
        { tileX: 15, tileY: 11, facing: 'up' },
        'up',
        new Set(['mythical.celebi.grove-open']),
      ).transition?.id,
    ).toBe('overgrown-temple-grove-remembers-entrance');

    const index =
      world.worldIndexByMapId['overgrown-temple-grove-remembers'];
    expect(index).toMatchObject({ fastTravel: 'disabled' });
    expect(index?.fastTravelReason).toMatch(/Grove That Remembers Tomorrow/);
    const room = await world.loadMap('overgrown-temple-grove-remembers');
    expect(room).toMatchObject({
      id: 'overgrown-temple-grove-remembers',
      zoneId: 'canopy',
      subAreaId: 'overgrown-temple-grove-remembers',
      environment: 'interior',
    });
    expect(room.spawns).toContainEqual(
      expect.objectContaining({
        id: 'grove-remembers-celebi',
        role: 'unique',
        referenceId: 'celebi',
      }),
    );
    expect(room.objects).toContainEqual(
      expect.objectContaining({
        kind: 'prop',
        id: 'grove-remembers-bloom',
        visibleWhenFlag: 'mythical.celebi.temple-grove-blooms',
      }),
    );
    const entry = room.spawns.find((spawn) => spawn.role === 'entry');
    if (entry === undefined) throw new Error('The room needs an entry spawn.');
    expect(
      stepPlayer(
        room,
        { tileX: entry.tileX, tileY: entry.tileY, facing: 'up' },
        'down',
        new Set(),
      ).transition?.id,
    ).toBe('grove-remembers-exit');
    expect(
      room.objects.find(
        (object) =>
          object.kind === 'transition' && object.id === 'grove-remembers-exit',
      ),
    ).toMatchObject({
      target: {
        zoneId: 'canopy',
        subAreaId: 'overgrown-temple',
        anchorId: 'overgrown-temple-grove-remembers-exit',
      },
    });
    assertSpawnApproachable(room, entry, 'grove-remembers-celebi');
    for (const objectId of [
      'grove-remembers-tree-west',
      'grove-remembers-tree-east',
      'grove-remembers-time-tree',
      'grove-remembers-bloom',
      'grove-remembers-stones',
    ]) {
      assertPropReachable(room, entry, objectId);
    }
  }, 240000);
});

describe('Gen II-B runtime quest flow', () => {
  it('discovers Lugia from the boatwright', async () => {
    const { controller } = await openJourney(
      atLocation({
        zoneId: 'tideglass',
        subAreaId: 'fishing-hamlet',
        anchorId: 'at-20-15',
      }),
    );
    await faceAndInteract(controller, 'tideglass-boatwright');
    let state = controller.store.getState();
    expect(state.error).toBeNull();
    expect(state.save?.quests[LUGIA_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'three-fronts',
    });
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'world.lugia.boatwright-heard',
        'world.lugia.partner-joined',
        'world.lugia.twin-tide-bells',
      ]),
    );
    expect(state.dialogue?.variantId).toBe('lugia-lead');
    controller.dispose();
  }, 180000);

  it('discovers Ho-Oh from the forest-keeper', async () => {
    const { controller } = await openJourney(
      atLocation({
        zoneId: 'glimmerwood',
        subAreaId: 'hollowheart',
        anchorId: 'at-28-9',
      }),
    );
    await faceAndInteract(controller, 'hollowheart-forest-keeper');
    let state = controller.store.getState();
    expect(state.error).toBeNull();
    expect(state.save?.quests[HO_OH_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'bare-bough',
    });
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'world.ho-oh.forest-keeper-heard',
        'world.ho-oh.prism-quill',
      ]),
    );
    expect(state.dialogue?.variantId).toBe('ho-oh-lead');
    controller.dispose();
  }, 180000);

  it('discovers Celebi from the grove-keeper', async () => {
    const { controller } = await openJourney(
      atLocation({
        zoneId: 'canopy',
        subAreaId: 'terraced-camp',
        anchorId: 'at-24-30',
      }),
    );
    await faceAndInteract(controller, 'canopy-grove-keeper');
    let state = controller.store.getState();
    expect(state.error).toBeNull();
    expect(state.save?.quests[CELEBI_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'withering-hour',
    });
    expect(state.save?.flags).toContain('world.celebi.grove-keeper-heard');
    expect(state.dialogue?.variantId).toBe('celebi-lead');
    controller.dispose();
  }, 180000);

  it('falls back to the ambient line when the quest is past the keeper\'s lead', async () => {
    const cases = [
      {
        questId: LUGIA_QUEST_ID,
        beatId: 'drowned-bellows',
        flags: [
          'legendary.lugia.lead-complete',
          'legendary.lugia.still-eye-open',
        ],
        zoneId: 'tideglass',
        subAreaId: 'fishing-hamlet',
        anchorId: 'at-20-15',
        npc: 'tideglass-boatwright',
      },
      {
        questId: HO_OH_QUEST_ID,
        beatId: 'rainbow-nave',
        flags: [
          'legendary.ho-oh.lead-complete',
          'legendary.ho-oh.rite-complete',
          'legendary.ho-oh.purity-confirmed',
        ],
        zoneId: 'glimmerwood',
        subAreaId: 'hollowheart',
        anchorId: 'at-28-9',
        npc: 'hollowheart-forest-keeper',
      },
      {
        questId: CELEBI_QUEST_ID,
        beatId: 'grove-remembers-tomorrow',
        flags: [
          'mythical.celebi.lead-complete',
          'mythical.celebi.grove-restored',
        ],
        zoneId: 'canopy',
        subAreaId: 'terraced-camp',
        anchorId: 'at-24-30',
        npc: 'canopy-grove-keeper',
      },
    ] as const;
    for (const entry of cases) {
      const journey = await openJourney(
        seededSave({
          questId: entry.questId,
          beatId: entry.beatId,
          flags: entry.flags,
          location: {
            zoneId: entry.zoneId,
            subAreaId: entry.subAreaId,
            anchorId: entry.anchorId,
          },
        }),
      );
      await faceAndInteract(journey.controller, entry.npc);
      expect(journey.controller.store.getState().dialogue?.variantId).toBe(
        'base',
      );
      journey.controller.dispose();
    }
  }, 180000);

  it('discovers each quest from its environmental lead as well', async () => {
    const lugia = await openJourney(
      atLocation({
        zoneId: 'tideglass',
        subAreaId: 'island-shrines',
        anchorId: 'at-11-10',
      }),
    );
    await faceAndInteract(lugia.controller, 'lugia-tide-gauge-1');
    let state = lugia.controller.store.getState();
    expect(state.error).toBeNull();
    expect(state.save?.quests[LUGIA_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'three-fronts',
    });
    expect(state.save?.flags).toContain('world.lugia.tide-gauge.1');
    lugia.controller.dispose();

    const hoOh = await openJourney(
      atLocation({
        zoneId: 'glimmerwood',
        subAreaId: 'hollowheart',
        anchorId: 'at-30-9',
      }),
    );
    await faceAndInteract(hoOh.controller, 'ho-oh-rainbow-bough');
    state = hoOh.controller.store.getState();
    expect(state.error).toBeNull();
    expect(state.save?.quests[HO_OH_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'bare-bough',
    });
    expect(state.save?.flags).toContain('world.ho-oh.rainbow-bough-read');
    hoOh.controller.dispose();

    const celebi = await openJourney(
      atLocation({
        zoneId: 'canopy',
        subAreaId: 'overgrown-temple',
        anchorId: 'at-23-21',
      }),
    );
    await faceAndInteract(celebi.controller, 'celebi-remembering-stone-1');
    state = celebi.controller.store.getState();
    expect(state.error).toBeNull();
    expect(state.save?.quests[CELEBI_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'withering-hour',
    });
    expect(state.save?.flags).toContain(
      'world.celebi.remembering-stone.1',
    );
    celebi.controller.dispose();
  }, 240000);

  it('runs the Partner\'s Bell duets through the real storm-shrines', async () => {
    const ready = ['world.lugia.partner-joined', 'world.lugia.twin-tide-bells'];
    const island = await openJourney(
      seededSave({
        questId: LUGIA_QUEST_ID,
        beatId: 'partners-bell',
        flags: ready,
        location: {
          zoneId: 'tideglass',
          subAreaId: 'island-shrines',
          anchorId: 'at-11-10',
        },
      }),
    );
    await faceAndInteract(island.controller, 'lugia-storm-shrine-1');
    let state = island.controller.store.getState();
    expect(state.error).toBeNull();
    expect(state.save?.flags).toContain(
      'legendary.lugia.front-island-1-held',
    );
    expect(state.dialogue?.variantId).toBe('held');
    expect(state.save?.quests[LUGIA_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'partners-bell',
    });
    await closeDialogue(island.controller);
    await faceAndInteract(island.controller, 'lugia-storm-shrine-2');
    state = island.controller.store.getState();
    expect(state.save?.flags).toContain(
      'legendary.lugia.front-island-2-held',
    );
    expect(state.save?.quests[LUGIA_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'partners-bell',
    });
    await closeDialogue(island.controller);
    island.controller.dispose();

    const wreck = await openJourney(
      seededSave({
        questId: LUGIA_QUEST_ID,
        beatId: 'partners-bell',
        flags: [
          ...ready,
          'legendary.lugia.front-island-1-held',
          'legendary.lugia.front-island-2-held',
        ],
        location: {
          zoneId: 'tideglass',
          subAreaId: 'storm-wreck',
          anchorId: 'at-13-12',
        },
      }),
    );
    await faceAndInteract(wreck.controller, 'lugia-storm-shrine-3');
    state = wreck.controller.store.getState();
    expect(state.save?.flags).toContain(
      'legendary.lugia.front-storm-wreck-held',
    );
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'legendary.lugia.still-eye-open',
        'legendary.lugia.deep-gate-open',
      ]),
    );
    expect(state.save?.quests[LUGIA_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'drowned-bellows',
    });
    expect(state.dialogue?.variantId).toBe('held');
    wreck.controller.dispose();
  }, 240000);

  it('refuses a storm-shrine duet until the boatwright has joined', async () => {
    const { controller } = await openJourney(
      seededSave({
        questId: LUGIA_QUEST_ID,
        beatId: 'partners-bell',
        flags: [],
        location: {
          zoneId: 'tideglass',
          subAreaId: 'island-shrines',
          anchorId: 'at-11-10',
        },
      }),
    );
    await faceAndInteract(controller, 'lugia-storm-shrine-1');
    const state = controller.store.getState();
    expect(state.save?.flags).toContain(
      'legendary.lugia.front-island-1-unheld',
    );
    expect(state.save?.flags).not.toContain(
      'legendary.lugia.front-island-1-held',
    );
    expect(state.dialogue?.variantId).not.toBe('held');
    expect(state.save?.quests[LUGIA_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'partners-bell',
    });
    controller.dispose();
  }, 180000);

  it('rings the Clear Chime, steps the seven daises, and returns the Prism Quill through production interactions', async () => {
    const { controller } = await openJourney(
      seededSave({
        questId: HO_OH_QUEST_ID,
        beatId: 'rite-of-seven-colors',
        flags: ['world.ho-oh.prism-quill'],
        location: {
          zoneId: 'spireward',
          subAreaId: 'upper-range',
          anchorId: 'at-29-10',
        },
      }),
    );
    await faceAndInteract(controller, 'ho-oh-chime-stand');
    let state = controller.store.getState();
    expect(state.error).toBeNull();
    expect(state.save?.flags).toContain('legendary.ho-oh.clear-chime-rung');
    expect(state.dialogue?.variantId).toBe('chime-rung');
    await closeDialogue(controller);
    for (const color of HO_OH_DAIS_COLORS) {
      await faceAndInteract(controller, `ho-oh-dais-${color}`);
      state = controller.store.getState();
      expect(state.save?.flags).toContain(
        `legendary.ho-oh.dais-${color}-held`,
      );
      expect(state.dialogue?.variantId).toBe('held');
      await closeDialogue(controller);
    }
    state = controller.store.getState();
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'legendary.ho-oh.rite-complete',
        'legendary.ho-oh.inner-court-open',
      ]),
    );
    expect(state.save?.quests[HO_OH_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'quill-returned',
    });
    await faceAndInteract(controller, 'ho-oh-quill-dais');
    state = controller.store.getState();
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'legendary.ho-oh.quill-returned',
        'legendary.ho-oh.purity-confirmed',
        'legendary.ho-oh.rainbow-nave-open',
      ]),
    );
    expect(state.save?.quests[HO_OH_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'rainbow-nave',
    });
    expect(state.dialogue?.variantId).toBe('quill-returned');
    controller.dispose();
  }, 240000);

  it('walks the Threefold Grove in past, present, future order through production interactions', async () => {
    const { controller } = await openJourney(
      seededSave({
        questId: CELEBI_QUEST_ID,
        beatId: 'threefold-grove',
        flags: ['world.celebi.time-worn-seed'],
        location: {
          zoneId: 'canopy',
          subAreaId: 'overgrown-temple',
          anchorId: 'at-24-25',
        },
      }),
    );
    for (const [interactionId, heldFlag] of CELEBI_STEP_PAIRS) {
      await faceAndInteract(controller, interactionId);
      const state = controller.store.getState();
      expect(state.error).toBeNull();
      expect(state.save?.flags).toContain(heldFlag);
      expect(state.dialogue?.variantId).toBe('held');
      await closeDialogue(controller);
    }
    const state = controller.store.getState();
    expect(state.save?.flags).toEqual(
      expect.arrayContaining([
        'mythical.celebi.grove-restored',
        'mythical.celebi.grove-open',
      ]),
    );
    expect(state.save?.quests[CELEBI_QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'grove-remembers-tomorrow',
    });
    controller.dispose();
  }, 180000);

  it('keeps each unique hidden until its confrontation beat', async () => {
    const hiddenSeeds = [
      {
        questId: LUGIA_QUEST_ID,
        beatId: 'partners-bell',
        flags: ['legendary.lugia.deep-gate-open'],
        location: {
          zoneId: 'tideglass',
          subAreaId: 'tideglass-deep-drowned-bellows',
          anchorId: 'drowned-bellows-entry',
        },
      },
      {
        questId: HO_OH_QUEST_ID,
        beatId: 'rite-of-seven-colors',
        flags: ['legendary.ho-oh.rainbow-nave-open'],
        location: {
          zoneId: 'spireward',
          subAreaId: 'upper-range-rainbow-nave',
          anchorId: 'rainbow-nave-entry',
        },
      },
      {
        questId: CELEBI_QUEST_ID,
        beatId: 'threefold-grove',
        flags: ['mythical.celebi.grove-open'],
        location: {
          zoneId: 'canopy',
          subAreaId: 'overgrown-temple-grove-remembers',
          anchorId: 'grove-remembers-entry',
        },
      },
    ];
    for (const seed of hiddenSeeds) {
      const journey = await openJourney(
        seededSave({
          questId: seed.questId,
          beatId: seed.beatId,
          flags: seed.flags,
          location: seed.location as LocationState,
        }),
      );
      expect(
        journey.controller.store.getState().world?.spawns.uniqueSpawns ?? [],
      ).toEqual([]);
      journey.controller.dispose();
    }
  }, 240000);

  async function captureScenario(scenario: UniqueScenario): Promise<void> {
    const { controller, memory, audio } = await openJourney(
      scenarioSnapshot(scenario),
    );
    let state = controller.store.getState();
    expect(state.world?.mapId).toBe(scenario.subAreaId);
    expect(state.world?.fastTravelDisabledReason).toBeTruthy();
    expect(
      state.world?.spawns.uniqueSpawns?.map((spawn) => spawn.spawnId),
    ).toContain(scenario.spawnId);

    await walkToUnique(controller);
    state = controller.store.getState();
    expect(state.battle?.kind).toBe('unique');
    expect(state.battle?.state.ai.tier).toBe('wild');
    expect(state.battle?.state.opponent.party[0]).toMatchObject({
      speciesId: scenario.speciesId,
      level: scenario.level,
    });
    expect(
      state.save?.dexRecords.find(
        (record) => record.speciesId === scenario.speciesId,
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
      beatId: scenario.beatId,
    });
    expect(state.save?.flags).toContain(scenario.worldChangeFlag);
    expect(
      state.save?.bag.items.some((stack) => stack.itemId === 'master-ball'),
    ).toBe(false);
    const captured = [
      ...(state.save?.party.instances ?? []),
      ...(state.save?.boxes.boxes.flatMap((box) => box.instances) ?? []),
    ].find((instance) => instance.speciesId === scenario.speciesId);
    expect(captured, scenario.speciesId).toBeDefined();
    expect(captured).toMatchObject({ level: scenario.level });
    expect(
      state.save?.uniqueSlots.find(
        (slot) => slot.speciesId === scenario.speciesId,
      ),
    ).toMatchObject({ state: 'acquired', ownerInstanceId: captured?.id });
    expect(
      state.save?.dexRecords.find(
        (record) => record.speciesId === scenario.speciesId,
      ),
    ).toMatchObject({ seen: true, caught: true });

    expect(memory.stored.get('slot-1')).toHaveLength(2);
    const stored = memory.stored.get('slot-1')?.[0]?.snapshot;
    expect(stored?.quests[scenario.questId]).toEqual({
      status: 'complete',
      beatId: scenario.beatId,
    });
    expect(stored?.flags).toContain(scenario.worldChangeFlag);
    expect(
      stored?.uniqueSlots.find(
        (slot) => slot.speciesId === scenario.speciesId,
      )?.state,
    ).toBe('acquired');
    expect(stored && validateSaveSnapshot(stored, content.facts)).toEqual([]);
    expect(
      releaseInstance(stored!, captured!.id, content.facts),
    ).toMatchObject({ ok: false, reason: 'unique-cannot-release' });

    const exported = createSaveExportEnvelope(stored!, FIXED_NOW);
    const parsed = parseSaveExport(JSON.parse(serializeSaveFile(exported)));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.snapshot).toEqual(stored);
      expect(validateSaveSnapshot(parsed.snapshot, content.facts)).toEqual([]);
    }

    const journal = selectJournalView(state, questCatalog);
    expect(
      journal.entries.find((entry) => entry.id === scenario.questId),
    ).toMatchObject({
      kind: 'quest',
      category: 'legendary-mythical',
      status: 'complete',
    });
    controller.dispose();
  }

  it('captures the level-46 Lugia and commits slot, dex, quest, world change, and stinger', async () => {
    await captureScenario(LUGIA_SCENARIO);
  }, 300000);

  it('captures the level-50 Ho-Oh and commits slot, dex, quest, world change, and stinger', async () => {
    await captureScenario(HO_OH_SCENARIO);
  }, 300000);

  it('captures the level-32 Celebi and commits slot, dex, quest, world change, and stinger', async () => {
    await captureScenario(CELEBI_SCENARIO);
  }, 300000);

  async function retreatScenario(scenario: UniqueScenario): Promise<void> {
    const { controller, memory, audio } = await openJourney(
      scenarioSnapshot(scenario),
    );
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
      beatId: scenario.beatId,
    });
    expect(
      state.save?.uniqueSlots.find(
        (slot) => slot.speciesId === scenario.speciesId,
      )?.state,
    ).toBe('unacquired');
    expect(state.save?.flags ?? []).not.toContain(scenario.worldChangeFlag);
    expect(
      state.world?.spawns.uniqueSpawns?.map((spawn) => spawn.spawnId),
    ).toContain(scenario.spawnId);
    const failed = memory.stored.get('slot-1')?.[0]?.snapshot;
    expect(failed?.quests[scenario.questId]).toEqual({
      status: 'active',
      beatId: scenario.beatId,
    });
    expect(
      failed?.uniqueSlots.find(
        (slot) => slot.speciesId === scenario.speciesId,
      )?.state,
    ).toBe('unacquired');
    expect(failed && validateSaveSnapshot(failed, content.facts)).toEqual([]);

    controller.dispatch({ type: 'battle.end' });
    await until(() => controller.store.getState().battle === null);
    state = controller.store.getState();
    expect(
      state.world?.spawns.uniqueSpawns?.map((spawn) => spawn.spawnId),
    ).toContain(scenario.spawnId);
    controller.dispose();

    const reloaded = await resumeJourney(memory);
    const reloadedState = reloaded.controller.store.getState();
    expect(reloadedState.world?.mapId).toBe(scenario.subAreaId);
    expect(reloadedState.save?.quests[scenario.questId]).toEqual({
      status: 'active',
      beatId: scenario.beatId,
    });
    expect(
      reloadedState.save?.uniqueSlots.find(
        (slot) => slot.speciesId === scenario.speciesId,
      )?.state,
    ).toBe('unacquired');
    expect(
      reloadedState.world?.spawns.uniqueSpawns?.map((spawn) => spawn.spawnId),
    ).toContain(scenario.spawnId);
    reloaded.controller.dispose();
  }

  it('retreats Lugia without acquiring and reloads before acquisition', async () => {
    await retreatScenario(LUGIA_SCENARIO);
  }, 300000);

  it('retreats Ho-Oh without acquiring and reloads before acquisition', async () => {
    await retreatScenario(HO_OH_SCENARIO);
  }, 300000);

  it('retreats Celebi without acquiring and reloads before acquisition', async () => {
    await retreatScenario(CELEBI_SCENARIO);
  }, 300000);
});

describe('Gen II-B negative validator mutations', () => {
  it('emits QST-UNIQUE when Lugia loses acquireUnique', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(
        path.dirname(contentDir),
        'quests/quests/legendary.lugia.json',
      ),
      (value) => {
        value.beats[2].effects = value.beats[2].effects.filter(
          (effect: any) => effect.acquireUnique === undefined,
        );
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-UNIQUE',
      'quests/legendary.lugia.json.beats[2].effects',
    );
  });

  it('emits QST-UNIQUE when the Ho-Oh encounter level drifts from the lair band', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(
        path.dirname(contentDir),
        'quests/quests/legendary.ho-oh.json',
      ),
      (value) => {
        value.uniqueEncounter.level = 49;
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-UNIQUE',
      'quests/legendary.ho-oh.json.uniqueEncounter.level',
    );
  });

  it('emits QST-LEAD when the boatwright no longer discovers the Lugia quest', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(
        path.dirname(contentDir),
        'quests/interactions/tideglass-boatwright-talk.json',
      ),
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
      expect.stringContaining('quests/legendary.lugia.json.leads[0].source'),
    );
  });

  it('emits QST-HANDLER for an unregistered Ho-Oh dais handler', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(
        path.dirname(contentDir),
        'quests/interactions/ho-oh-dais-red.json',
      ),
      (value) => {
        value.handlerId = 'legendary.ho-oh.unknown';
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-HANDLER',
      'interactions/ho-oh-dais-red.json.handlerId',
    );
  });

  it('emits QST-FLAG when the Lugia storm-shrine handler stops producing its front flags', () => {
    const contentDir = copyProductionContent();
    for (const interactionId of [
      'lugia-storm-shrine-1',
      'lugia-storm-shrine-2',
      'lugia-storm-shrine-3',
    ]) {
      editJson(
        path.join(
          path.dirname(contentDir),
          `quests/interactions/${interactionId}.json`,
        ),
        (value) => {
          delete value.handlerId;
        },
      );
    }
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-FLAG',
      expect.stringContaining('flags.json'),
    );
  });

  it('emits QST-FLAG when a quest flag is reassigned outside its owner namespace', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(path.dirname(contentDir), 'quests/flags.json'),
      (value) => {
        const flag = value.flags.find(
          (candidate: any) =>
            candidate.id === 'legendary.ho-oh.clear-chime-rung',
        );
        flag.owner = 'mythical.celebi';
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-FLAG',
      expect.stringContaining('flags.json'),
    );
  });

  it('emits QST-GATE for a badge read in a Celebi quest objective', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(
        path.dirname(contentDir),
        'quests/quests/mythical.celebi.json',
      ),
      (value) => {
        value.beats[0].objectives[0].doneWhen = {
          all: [value.beats[0].objectives[0].doneWhen, { badgeAtLeast: 1 }],
        };
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssuePrefix(
      JSON.parse(result.stdout),
      'QST-GATE',
      'quests/mythical.celebi.json',
    );
  });

  it('emits QST-GATE when a Lugia objective reads another quest state', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(
        path.dirname(contentDir),
        'quests/quests/legendary.lugia.json',
      ),
      (value) => {
        value.beats[1].objectives[0].doneWhen = {
          all: [
            value.beats[1].objectives[0].doneWhen,
            { questStatus: 'legendary.ho-oh', status: 'complete' },
          ],
        };
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssuePrefix(
      JSON.parse(result.stdout),
      'QST-GATE',
      'quests/legendary.lugia.json',
    );
  });
});
