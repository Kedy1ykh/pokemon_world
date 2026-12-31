import { describe, expect, it } from 'vitest';
import {
  advanceQuests,
  applyQuestEffects,
  conditionFactsFromSave,
  createStarterPendingSnapshot,
  discoverQuestInSnapshot,
  evaluateQuestCondition,
  projectJournal,
  replaceSaveBody,
  rollStarterCandidates,
  runQuestHandler,
  verifySaveChecksum,
  validateSaveSnapshot,
  type Condition,
  type Effect,
  type JournalDiscovery,
  type Quest,
  type QuestHandlerDeclaration,
  type QuestHandlerImplementationRegistry,
  type QuestHandlerInvocation,
  type SaveSnapshot,
} from '@pokeworld/core';
import {
  createAppController,
  selectJournalView,
  type QuestCatalog,
} from '@pokeworld/application';
import {
  gameInstance,
  gameSnapshot,
  testGameContent,
} from './support/game-content';
import {
  TEST_CONTENT_VERSION,
  TEST_NATURE_IDS,
  testSaveFacts,
  testStarterCatalog,
  testStarterPool,
  zeroRandom,
} from './support/save-facts';
import { createMemorySaveService } from './support/memory-save-service';
import { TEST_SAVED_AT } from './support/snapshots';
import { testWorld, testWorldRuntime } from './support/world-fixtures';

const SIDE_ID = 'side.vocab';
const DONE_ID = 'side.vocab-done';

const sideQuest: Quest = {
  id: SIDE_ID,
  kind: 'side',
  shape: 'request',
  zoneId: 'hearthplain',
  title: 'Vocabulary Quest',
  journal: { lead: 'A fixture for the closed quest vocabulary.' },
  leads: [
    {
      id: 'vocab-lead',
      kind: 'social',
      source: { interactionId: 'vocab-lead' },
    },
  ],
  beats: [
    {
      id: 'one',
      title: 'First Beat',
      goal: 'Complete the first beat.',
      objectives: [
        {
          id: 'obj-one',
          text: 'Do the first thing',
          doneWhen: { flag: 'world.flag' },
        },
      ],
      effects: [{ setFlag: 'side.vocab.one' }],
    },
    {
      id: 'two',
      title: 'Second Beat',
      goal: 'Complete the second beat.',
      journalLead: 'The second beat is open.',
      objectives: [
        {
          id: 'obj-done',
          text: 'Do the second thing',
          doneWhen: { flag: 'world.flag' },
          progress: { flags: ['world.flag', 'world.flag-two'], target: 2 },
          assistHint: 'A derived hint.',
        },
      ],
      completeWhen: { flag: 'world.flag' },
      effects: [{ setFlag: 'side.vocab.two' }],
    },
  ],
  rewards: [{ grantMoney: 10 }],
};

const doneQuest: Quest = {
  id: DONE_ID,
  kind: 'side',
  shape: 'request',
  zoneId: 'hearthplain',
  title: 'Done Quest',
  journal: { lead: 'This quest is complete.' },
  leads: [
    {
      id: 'done-lead',
      kind: 'social',
      source: { interactionId: 'done-lead' },
    },
  ],
  beats: [
    {
      id: 'only',
      title: 'Only Beat',
      goal: 'Finish.',
      objectives: [
        {
          id: 'done-objective',
          text: 'Done',
          doneWhen: { flag: 'world.flag' },
        },
      ],
    },
  ],
  rewards: [],
};

const progressionQuest: Quest = {
  id: 'side.progress',
  kind: 'side',
  shape: 'request',
  zoneId: 'hearthplain',
  title: 'Progression Vocabulary',
  journal: { lead: 'Every progression condition kind.' },
  leads: [
    {
      id: 'progress-lead',
      kind: 'social',
      source: { interactionId: 'progress-lead' },
    },
  ],
  beats: [
    {
      id: 'conditions',
      title: 'Conditions',
      goal: 'Satisfy every progression condition kind.',
      objectives: [
        {
          id: 'seed',
          text: 'Set the seed flag',
          doneWhen: { flag: 'world.flag' },
        },
        {
          id: 'conditions',
          text: 'Satisfy the condition vocabulary',
          doneWhen: {
            all: [
              { flag: 'world.flag' },
              { questStatus: 'side.progress', status: 'active', beatId: 'conditions' },
              { itemAtLeast: { itemId: 'potion', count: 2 } },
              { moneyAtLeast: 3000 },
              { dex: { speciesId: 'species-a', state: 'caught' } },
              { variantFlag: { speciesId: 'species-a', formKey: 'species-a-alt' } },
              { owned: { speciesId: 'species-a' } },
              { fieldAbility: 'bike-dash' },
              { zone: 'hearthplain' },
              { subArea: { zoneId: 'hearthplain', subAreaId: 'starter-town' } },
              { timePhase: 'night' },
              { weather: 'mist' },
              { countAtLeast: { flags: ['world.flag', 'world.blocked'], n: 1 } },
              { countAtLeast: { objectives: ['seed'], n: 1 } },
              { not: { flag: 'world.blocked' } },
              {
                any: [
                  { flag: 'world.missing' },
                  { flag: 'world.flag' },
                ],
              },
            ],
          },
        },
      ],
      effects: [{ setFlag: 'side.progress.conditions' }],
    },
    {
      id: 'final',
      title: 'Final',
      goal: 'Complete the final beat.',
      objectives: [
        {
          id: 'final-objective',
          text: 'Set the final flag',
          doneWhen: { flag: 'world.final' },
        },
      ],
      completeWhen: { flag: 'world.extra' },
      effects: [{ setFlag: 'side.progress.final' }],
    },
  ],
  rewards: [
    { setFlag: 'side.progress.rewarded' },
    { grantItem: { itemId: 'potion', quantity: 1 } },
    { grantMoney: 100 },
    { discoverWaypoint: 'test-waypoint' },
    { recordDiscovery: 'vocab-note' },
  ],
};

const mainQuest: Quest = {
  id: 'main.vocab',
  kind: 'main',
  title: 'Main Vocabulary',
  journal: { lead: 'Main journal lead.' },
  leads: [
    {
      id: 'main-lead',
      kind: 'environmental',
      source: { interactionId: 'main-lead' },
    },
  ],
  beats: [
    {
      id: 'chapter-one',
      role: 'chapter',
      title: 'Chapter One',
      goal: 'Show the main-quest journal projection.',
      journalLead: 'The chapter lead line.',
      objectives: [
        {
          id: 'main-done',
          text: 'A done main objective',
          doneWhen: { flag: 'world.flag' },
        },
        {
          id: 'main-weather',
          text: 'A weather-gated objective',
          doneWhen: { weather: 'mist' },
          assistHint: 'Look at the weather.',
        },
      ],
    },
  ],
  rewards: [],
};

const legendaryQuest: Quest = {
  id: 'legendary.vocab',
  kind: 'legendary-mythical',
  speciesId: 'unique-a',
  title: 'Legendary Vocabulary',
  journal: { lead: 'Legendary journal lead.' },
  leads: [
    {
      id: 'legendary-social',
      kind: 'social',
      source: { interactionId: 'legendary-social' },
    },
    {
      id: 'legendary-environmental',
      kind: 'environmental',
      source: { interactionId: 'legendary-environmental' },
    },
  ],
  beats: [
    {
      id: 'confrontation',
      role: 'confrontation',
      title: 'Confrontation',
      goal: 'Acquire the unique.',
      objectives: [
        {
          id: 'unique-acquired',
          text: 'Acquire the unique',
          doneWhen: {
            uniqueSlot: { speciesId: 'unique-a', state: 'acquired' },
          },
        },
      ],
      effects: [{ acquireUnique: { speciesId: 'unique-a' } }],
    },
  ],
  rewards: [],
  uniqueEncounter: {
    speciesId: 'unique-a',
    site: { seamLayer: 'warp' },
    level: 70,
    acquisition: 'capture',
  },
};

const definitions = {
  [SIDE_ID]: sideQuest,
  [DONE_ID]: doneQuest,
  [progressionQuest.id]: progressionQuest,
  [mainQuest.id]: mainQuest,
  [legendaryQuest.id]: legendaryQuest,
};

const discovery: JournalDiscovery = {
  id: 'vocab-note',
  title: 'Vocabulary Note',
  prose: 'A note that proves the discovery projection.',
};

function vocabularySnapshot(): SaveSnapshot {
  const content = testGameContent();
  const base = gameSnapshot({
    party: [
      gameInstance(content, {
        id: 'party-a',
        speciesId: 'species-a',
        formKey: 'species-a',
      }),
    ],
    boxes: [
      [
        gameInstance(content, {
          id: 'box-b',
          speciesId: 'species-b',
          formKey: 'species-b',
        }),
      ],
    ],
    bag: {
      items: [{ itemId: 'potion', quantity: 2 }],
      keyItems: [{ itemId: 'poke-ball', quantity: 1 }],
      tms: [],
    },
    flags: ['world.flag'],
    completionMarks: ['champion'],
    quests: {
      [SIDE_ID]: { status: 'active', beatId: 'two' },
      [DONE_ID]: { status: 'complete', beatId: 'only' },
    },
  });
  return replaceSaveBody(base, {
    dexRecords: base.dexRecords.map((record) => {
      if (record.speciesId === 'species-a') {
        return {
          ...record,
          seen: true,
          caught: true,
          obtainedVariantFlags: ['species-a-alt'],
        };
      }
      if (record.speciesId === 'species-c') {
        return { ...record, seen: true, caught: false };
      }
      return record;
    }),
    player: { ...base.player, money: 3000 },
    uniqueSlots: base.uniqueSlots.map((slot) =>
      slot.speciesId === 'unique-a'
        ? {
            speciesId: 'unique-a',
            state: 'acquired' as const,
            ownerInstanceId: 'party-a',
          }
        : slot,
    ),
    world: {
      ...base.world,
      discoveredWaypoints: ['test-waypoint'],
      discoveredPois: ['test-poi'],
      fieldAbilities: ['bike-dash'],
    },
    progress: { ...base.progress, badges: ['hearthplain-badge'] },
    location: {
      zoneId: 'hearthplain',
      subAreaId: 'starter-town',
      anchorId: 'start',
    },
    time: { phase: 'night', progress: 0.25 },
  });
}

function conditionHolds(condition: Condition, facts = conditionFactsFromSave(vocabularySnapshot(), { questDefinitions: definitions, weather: 'mist' })): boolean {
  return evaluateQuestCondition(condition, facts);
}

describe('the closed condition vocabulary', () => {
  it('projects every save-backed fact and evaluates every condition kind', () => {
    const facts = conditionFactsFromSave(vocabularySnapshot(), {
      questDefinitions: definitions,
      weather: 'mist',
    });

    expect(conditionHolds({ all: [] }, facts)).toBe(true);
    expect(conditionHolds({ all: [{ flag: 'world.flag' }, { flag: 'world.missing' }] }, facts)).toBe(false);
    expect(conditionHolds({ any: [{ flag: 'world.missing' }, { flag: 'world.flag' }] }, facts)).toBe(true);
    expect(conditionHolds({ any: [] }, facts)).toBe(false);
    expect(conditionHolds({ not: { flag: 'world.missing' } }, facts)).toBe(true);
    expect(conditionHolds({ flag: 'world.flag' }, facts)).toBe(true);
    expect(conditionHolds({ flag: 'world.missing' }, facts)).toBe(false);

    expect(
      conditionHolds(
        { questStatus: SIDE_ID, status: 'active', beatId: 'two' },
        facts,
      ),
    ).toBe(true);
    expect(
      conditionHolds(
        { questStatus: SIDE_ID, status: 'active', beatId: 'one' },
        facts,
      ),
    ).toBe(true);
    expect(conditionHolds({ questStatus: SIDE_ID, status: 'complete' }, facts)).toBe(false);
    expect(conditionHolds({ questStatus: DONE_ID, status: 'complete' }, facts)).toBe(true);
    expect(conditionHolds({ questStatus: 'side.missing' }, facts)).toBe(false);

    expect(conditionHolds({ itemAtLeast: { itemId: 'potion', count: 2 } }, facts)).toBe(true);
    expect(conditionHolds({ itemAtLeast: { itemId: 'potion', count: 3 } }, facts)).toBe(false);
    expect(conditionHolds({ moneyAtLeast: 3000 }, facts)).toBe(true);
    expect(conditionHolds({ moneyAtLeast: 3001 }, facts)).toBe(false);

    expect(conditionHolds({ dex: { speciesId: 'species-a', state: 'caught' } }, facts)).toBe(true);
    expect(conditionHolds({ dex: { speciesId: 'species-c', state: 'seen' } }, facts)).toBe(true);
    expect(conditionHolds({ dex: { speciesId: 'species-c', state: 'caught' } }, facts)).toBe(false);
    expect(conditionHolds({ dex: { speciesId: 'species-missing', state: 'seen' } }, facts)).toBe(false);

    expect(
      conditionHolds(
        { variantFlag: { speciesId: 'species-a', formKey: 'species-a-alt' } },
        facts,
      ),
    ).toBe(true);
    expect(
      conditionHolds(
        { variantFlag: { speciesId: 'species-a', formKey: 'species-a-other' } },
        facts,
      ),
    ).toBe(false);
    expect(
      conditionHolds({ uniqueSlot: { speciesId: 'unique-a', state: 'acquired' } }, facts),
    ).toBe(true);
    expect(
      conditionHolds({ uniqueSlot: { speciesId: 'unique-b', state: 'unacquired' } }, facts),
    ).toBe(true);
    expect(
      conditionHolds({ uniqueSlot: { speciesId: 'unique-b', state: 'acquired' } }, facts),
    ).toBe(false);

    expect(conditionHolds({ owned: { speciesId: 'species-a' } }, facts)).toBe(true);
    expect(
      conditionHolds({ owned: { speciesId: 'species-a', formKey: 'species-a' } }, facts),
    ).toBe(true);
    expect(
      conditionHolds({ owned: { speciesId: 'species-a', formKey: 'species-a-alt' } }, facts),
    ).toBe(false);
    expect(conditionHolds({ owned: { speciesId: 'species-missing' } }, facts)).toBe(false);

    expect(conditionHolds({ fieldAbility: 'bike-dash' }, facts)).toBe(true);
    expect(conditionHolds({ fieldAbility: 'climb' }, facts)).toBe(false);
    expect(conditionHolds({ badgeAtLeast: 1 }, facts)).toBe(true);
    expect(conditionHolds({ badgeAtLeast: 2 }, facts)).toBe(false);
    expect(conditionHolds({ badge: 'hearthplain-badge' }, facts)).toBe(true);
    expect(conditionHolds({ badge: 'glimmerwood-badge' }, facts)).toBe(false);
    expect(conditionHolds({ completionMark: 'champion' }, facts)).toBe(true);
    expect(conditionHolds({ completionMark: 'renewed-bargain' }, facts)).toBe(false);

    expect(conditionHolds({ zone: 'hearthplain' }, facts)).toBe(true);
    expect(conditionHolds({ zone: 'glimmerwood' }, facts)).toBe(false);
    expect(
      conditionHolds(
        { subArea: { zoneId: 'hearthplain', subAreaId: 'starter-town' } },
        facts,
      ),
    ).toBe(true);
    expect(
      conditionHolds(
        { subArea: { zoneId: 'hearthplain', subAreaId: 'millrace-run' } },
        facts,
      ),
    ).toBe(false);
    expect(conditionHolds({ timePhase: 'night' }, facts)).toBe(true);
    expect(conditionHolds({ timePhase: 'day' }, facts)).toBe(false);
    expect(conditionHolds({ weather: 'mist' }, facts)).toBe(true);
    expect(conditionHolds({ weather: 'rain' }, facts)).toBe(false);
    expect(
      conditionHolds({ countAtLeast: { flags: ['world.flag'], n: 1 } }, facts),
    ).toBe(true);
    expect(
      conditionHolds(
        { countAtLeast: { flags: ['world.flag', 'world.missing'], n: 2 } },
        facts,
      ),
    ).toBe(false);
    expect(
      conditionHolds({ countAtLeast: { objectives: ['obj-done'], n: 1 } }, facts),
    ).toBe(true);
    expect(
      conditionHolds({ countAtLeast: { objectives: ['obj-one'], n: 1 } }, facts),
    ).toBe(true);
    expect(
      conditionHolds(
        { countAtLeast: { objectives: ['obj-done', 'seed'], n: 2 } },
        facts,
      ),
    ).toBe(false);
  });

  it('treats a missing fact as false except for an absent unique slot', () => {
    const empty = {};
    expect(evaluateQuestCondition({ flag: 'world.flag' }, empty)).toBe(false);
    expect(evaluateQuestCondition({ moneyAtLeast: 1 }, empty)).toBe(false);
    expect(evaluateQuestCondition({ weather: 'mist' }, empty)).toBe(false);
    expect(
      evaluateQuestCondition(
        { uniqueSlot: { speciesId: 'unique-a', state: 'unacquired' } },
        empty,
      ),
    ).toBe(true);
  });
});

describe('the closed effect vocabulary', () => {
  it('applies every effect kind and keeps the save shape unchanged', () => {
    const content = testGameContent();
    const base = gameSnapshot({
      party: [
        gameInstance(content, {
          id: 'party-a',
          speciesId: 'species-a',
        }),
      ],
      bag: {
        items: [{ itemId: 'potion', quantity: 1 }],
        keyItems: [],
        tms: [],
      },
      flags: ['side.vocab.choice-a', 'world.base'],
    });
    const effects: Effect[] = [
      { setFlag: 'side.vocab.set' },
      { choose: 'side.vocab.choice-b' },
      { grantItem: { itemId: 'potion', quantity: 2 } },
      { grantMoney: 50 },
      { discoverWaypoint: 'test-waypoint' },
      { grantFieldAbility: 'bike-dash' },
      { recordDiscovery: 'vocab-note' },
      { acquireUnique: { speciesId: 'unique-b' } },
      { setCompletionMark: 'renewed-bargain' },
      { discoverQuest: SIDE_ID },
    ];
    const result = applyQuestEffects(base, effects, {
      facts: testSaveFacts(),
      flagGroups: {
        'side.vocab.choice-a': 'choice',
        'side.vocab.choice-b': 'choice',
      },
      acquireUnique: (snapshot, speciesId) =>
        replaceSaveBody(snapshot, {
          uniqueSlots: snapshot.uniqueSlots.map((slot) =>
            slot.speciesId === speciesId
              ? {
                  speciesId,
                  state: 'acquired' as const,
                  ownerInstanceId: 'owner-instance',
                }
              : slot,
          ),
        }),
      discoverQuest: (snapshot, questId) =>
        discoverQuestInSnapshot(snapshot, questId, definitions),
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const snapshot = result.snapshot;

    expect(snapshot.flags).toEqual(
      expect.arrayContaining([
        'world.base',
        'side.vocab.set',
        'side.vocab.choice-b',
        'discovery.vocab-note',
      ]),
    );
    expect(snapshot.flags).not.toContain('side.vocab.choice-a');
    expect(snapshot.flags.filter((flag) => flag === 'side.vocab.set')).toHaveLength(1);
    expect(snapshot.bag.items).toEqual([{ itemId: 'potion', quantity: 3 }]);
    expect(snapshot.player.money).toBe(3050);
    expect(snapshot.world.discoveredWaypoints).toEqual(['test-waypoint']);
    expect(snapshot.world.fieldAbilities).toEqual(['bike-dash']);
    expect(snapshot.completion.marks).toEqual(['renewed-bargain']);
    expect(
      snapshot.uniqueSlots.find((slot) => slot.speciesId === 'unique-b'),
    ).toEqual({
      speciesId: 'unique-b',
      state: 'acquired',
      ownerInstanceId: 'owner-instance',
    });
    expect(snapshot.quests[SIDE_ID]).toEqual({
      status: 'active',
      beatId: 'one',
    });
    expect(Object.keys(snapshot).sort()).toEqual(Object.keys(base).sort());
    expect(verifySaveChecksum(snapshot)).toBe(true);
  });

  it('is atomic on an unsupported effect and rejects unknown items', () => {
    const before = gameSnapshot();
    const unsupported = applyQuestEffects(before, [
      { grantMoney: 5 },
      { acquireUnique: { speciesId: 'unique-a' } },
    ]);
    expect(unsupported).toEqual({
      ok: false,
      reason: 'unsupported-effect',
      effectIndex: 1,
    });
    const unknownItem = applyQuestEffects(
      before,
      [{ grantItem: { itemId: 'not-an-item' } }],
      { facts: testSaveFacts() },
    );
    expect(unknownItem).toEqual({
      ok: false,
      reason: 'unknown-item',
      effectIndex: 0,
    });
    expect(before.player.money).toBe(3000);
    expect(before.bag.items).toEqual([]);
  });
});

describe('the quest runtime across the full condition vocabulary', () => {
  it('advances on every progression condition kind, requires weather, and rewards once', () => {
    const base = replaceSaveBody(vocabularySnapshot(), {
      quests: {
        [progressionQuest.id]: { status: 'active', beatId: 'conditions' },
      },
    });
    const options = {
      questDefinitions: { [progressionQuest.id]: progressionQuest },
      facts: testSaveFacts(),
    };

    const noWeather = advanceQuests(base, options);
    expect(noWeather.ok).toBe(true);
    if (!noWeather.ok) return;
    expect(noWeather.events).toEqual([]);
    expect(noWeather.snapshot.quests[progressionQuest.id]).toEqual({
      status: 'active',
      beatId: 'conditions',
    });

    const advanced = advanceQuests(base, { ...options, weather: 'mist' });
    expect(advanced.ok).toBe(true);
    if (!advanced.ok) return;
    expect(advanced.events).toEqual([
      {
        type: 'beat-complete',
        questId: progressionQuest.id,
        beatId: 'conditions',
      },
    ]);
    expect(advanced.snapshot.quests[progressionQuest.id]).toEqual({
      status: 'active',
      beatId: 'final',
    });
    expect(advanced.snapshot.flags).toContain('side.progress.conditions');

    const objectiveOnly = replaceSaveBody(advanced.snapshot, {
      flags: [...advanced.snapshot.flags, 'world.final'],
    });
    const stuck = advanceQuests(objectiveOnly, {
      ...options,
      weather: 'mist',
    });
    expect(stuck.ok).toBe(true);
    if (!stuck.ok) return;
    expect(stuck.events).toEqual([]);

    const moneyBefore = objectiveOnly.player.money;
    const withExtra = replaceSaveBody(objectiveOnly, {
      flags: [...objectiveOnly.flags, 'world.extra'],
    });
    const completed = advanceQuests(withExtra, {
      ...options,
      weather: 'mist',
    });
    expect(completed.ok).toBe(true);
    if (!completed.ok) return;
    expect(completed.events).toEqual([
      {
        type: 'beat-complete',
        questId: progressionQuest.id,
        beatId: 'final',
      },
      { type: 'quest-complete', questId: progressionQuest.id },
    ]);
    expect(completed.snapshot.quests[progressionQuest.id]).toEqual({
      status: 'complete',
      beatId: 'final',
    });
    expect(completed.snapshot.player.money).toBe(moneyBefore + 100);
    expect(completed.snapshot.bag.items).toContainEqual({
      itemId: 'potion',
      quantity: 3,
    });
    expect(completed.snapshot.world.discoveredWaypoints).toContain(
      'test-waypoint',
    );
    expect(completed.snapshot.flags).toEqual(
      expect.arrayContaining([
        'side.progress.final',
        'side.progress.rewarded',
        'discovery.vocab-note',
      ]),
    );
    const completedFlags = [...completed.snapshot.flags];
    const again = advanceQuests(completed.snapshot, {
      ...options,
      weather: 'mist',
    });
    expect(again.ok).toBe(true);
    if (!again.ok) return;
    expect(again.events).toEqual([]);
    expect(again.snapshot.player.money).toBe(moneyBefore + 100);
    expect(again.snapshot.flags).toEqual(completedFlags);
  });

  it('feeds the derived world weather into quest advancement through the app', async () => {
    const weatherQuest: Quest = {
      id: 'side.weather',
      kind: 'side',
      shape: 'request',
      zoneId: 'hearthplain',
      title: 'Weather Quest',
      journal: { lead: 'Wait for the mist.' },
      leads: [
        {
          id: 'weather-lead',
          kind: 'social',
          source: { interactionId: 'weather-lead' },
        },
      ],
      beats: [
        {
          id: 'one',
          title: 'Wait',
          goal: 'Wait for the mist.',
          objectives: [
            {
              id: 'mist',
              text: 'The night mist rises.',
              doneWhen: { weather: 'mist' },
            },
            {
              id: 'initial',
              text: 'The initial flag is visible.',
              doneWhen: { flag: 'world.app-initial' },
            },
          ],
        },
      ],
      rewards: [],
    };
    const quests: QuestCatalog = {
      contentVersion: TEST_CONTENT_VERSION,
      quests: { [weatherQuest.id]: weatherQuest },
      discoveries: {},
      flags: [{ id: 'world.app-initial', owner: 'world', initial: true }],
      flagGroups: {},
    };
    const snapshot = replaceSaveBody(gameSnapshot(), {
      location: {
        zoneId: 'hearthplain',
        subAreaId: 'starter-town',
        anchorId: 'town-start',
      },
      time: { phase: 'night', progress: 0 },
      quests: {
        [weatherQuest.id]: { status: 'active', beatId: 'one' },
      },
    });
    const memory = createMemorySaveService({
      validate: (candidate) => validateSaveSnapshot(candidate, testSaveFacts()),
    });
    memory.stored.set('slot-1', [{ id: 'seed', snapshot }]);
    let counter = 0;
    const controller = createAppController({
      save: memory.service,
      catalog: testStarterCatalog(),
      facts: testSaveFacts(),
      clock: { now: () => new Date(TEST_SAVED_AT) },
      random: zeroRandom(),
      ids: { next: (prefix) => `${prefix}-${++counter}` },
      world: testWorld().catalog,
      quests,
    });
    await controller.ready;
    controller.dispatch({ type: 'title.openSaveList' });
    controller.dispatch({ type: 'slot.continue', slotId: 'slot-1' });
    for (let attempt = 0; attempt < 500; attempt += 1) {
      const state = controller.store.getState();
      if (state.phase === 'overworld' && state.world !== null && !state.busy) {
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    expect(controller.store.getState().phase).toBe('overworld');
    controller.dispatch({
      type: 'internal.interactionEffects',
      effects: [{ grantMoney: 0 }],
    });
    expect(controller.store.getState().save?.quests[weatherQuest.id]).toEqual({
      status: 'complete',
      beatId: 'one',
    });
    controller.dispose();
  });

  it('never counts another quest ready objectives in countAtLeast', () => {
    const countedQuest: Quest = {
      id: 'side.counted',
      kind: 'side',
      shape: 'request',
      zoneId: 'hearthplain',
      title: 'Counted Quest',
      journal: { lead: 'Its objective is ready.' },
      leads: [
        {
          id: 'counted-lead',
          kind: 'social',
          source: { interactionId: 'counted-lead' },
        },
      ],
      beats: [
        {
          id: 'one',
          title: 'One',
          goal: 'Set the shared objective.',
          objectives: [
            {
              id: 'shared',
              text: 'Shared objective id',
              doneWhen: { flag: 'world.flag' },
            },
          ],
        },
      ],
      rewards: [],
    };
    const countingQuest: Quest = {
      id: 'side.counting',
      kind: 'side',
      shape: 'request',
      zoneId: 'hearthplain',
      title: 'Counting Quest',
      journal: { lead: 'It must count only its own objectives.' },
      leads: [
        {
          id: 'counting-lead',
          kind: 'social',
          source: { interactionId: 'counting-lead' },
        },
      ],
      beats: [
        {
          id: 'one',
          title: 'One',
          goal: 'Count the shared objective id.',
          objectives: [
            {
              id: 'other',
              text: 'Count an objective',
              doneWhen: {
                countAtLeast: { objectives: ['shared'], n: 1 },
              },
            },
          ],
        },
      ],
      rewards: [],
    };
    const snapshot = replaceSaveBody(vocabularySnapshot(), {
      flags: ['world.flag'],
      quests: {
        [countedQuest.id]: { status: 'active', beatId: 'one' },
        [countingQuest.id]: { status: 'active', beatId: 'one' },
      },
    });
    const result = advanceQuests(snapshot, {
      questDefinitions: {
        [countedQuest.id]: countedQuest,
        [countingQuest.id]: countingQuest,
      },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.snapshot.quests[countedQuest.id]).toEqual({
      status: 'complete',
      beatId: 'one',
    });
    expect(result.snapshot.quests[countingQuest.id]).toEqual({
      status: 'active',
      beatId: 'one',
    });
  });
});

describe('the journal projection', () => {
  it('orders every category, keeps completed entries, and derives objectives, hints, weather, and discoveries', () => {
    const snapshot = replaceSaveBody(vocabularySnapshot(), {
      flags: ['world.flag', 'discovery.vocab-note'],
      quests: {
        [mainQuest.id]: { status: 'active', beatId: 'chapter-one' },
        [SIDE_ID]: { status: 'active', beatId: 'two' },
        [legendaryQuest.id]: { status: 'complete', beatId: 'confrontation' },
      },
    });
    const withWeather = projectJournal(snapshot, {
      questDefinitions: definitions,
      discoveries: [discovery],
      weather: 'mist',
    });
    expect(withWeather.entries.map((entry) => [entry.kind, entry.id])).toEqual([
      ['quest', mainQuest.id],
      ['quest', SIDE_ID],
      ['quest', legendaryQuest.id],
      ['discovery', 'vocab-note'],
    ]);
    const main = withWeather.entries[0];
    expect(main).toMatchObject({
      kind: 'quest',
      category: 'main',
      status: 'active',
      beatId: 'chapter-one',
      beatJournalLead: 'The chapter lead line.',
      objectives: [
        expect.objectContaining({ id: 'main-done', done: true }),
        expect.objectContaining({
          id: 'main-weather',
          done: true,
          assistHint: 'Look at the weather.',
        }),
      ],
    });
    const side = withWeather.entries[1];
    expect(side).toMatchObject({
      kind: 'quest',
      category: 'side',
      status: 'active',
      objectives: [
        expect.objectContaining({
          id: 'obj-done',
          done: true,
          current: 1,
          target: 2,
          assistHint: 'A derived hint.',
        }),
      ],
    });
    expect(withWeather.entries[2]).toMatchObject({
      kind: 'quest',
      category: 'legendary-mythical',
      status: 'complete',
      objectives: [expect.objectContaining({ id: 'unique-acquired', done: true })],
    });
    expect(withWeather.entries[3]).toMatchObject({
      kind: 'discovery',
      category: 'discoveries',
      title: 'Vocabulary Note',
      prose: 'A note that proves the discovery projection.',
    });

    const withoutWeather = projectJournal(snapshot, {
      questDefinitions: definitions,
      discoveries: [discovery],
    });
    expect(withoutWeather.entries[0]).toMatchObject({
      objectives: [
        expect.objectContaining({ id: 'main-done', done: true }),
        expect.objectContaining({ id: 'main-weather', done: false }),
      ],
    });
    expect(
      withoutWeather.entries.some((entry) => entry.id === DONE_ID),
    ).toBe(false);
  });

  it('feeds the current world weather into the application journal selector', () => {
    const snapshot = replaceSaveBody(vocabularySnapshot(), {
      flags: [],
      quests: {
        [mainQuest.id]: { status: 'active', beatId: 'chapter-one' },
      },
    });
    const catalog: QuestCatalog = {
      contentVersion: TEST_CONTENT_VERSION,
      quests: { [mainQuest.id]: mainQuest },
      discoveries: {},
      flags: [{ id: 'world.flag', owner: 'world', initial: true }],
      flagGroups: {},
    };
    const world = testWorldRuntime();
    const view = selectJournalView(
      {
        save: snapshot,
        world: {
          ...world,
          spawns: { ...world.spawns, timePhase: 'night', weather: 'mist' },
        },
      },
      catalog,
    );
    expect(view.entries[0]).toMatchObject({
      kind: 'quest',
      id: mainQuest.id,
      objectives: [
        expect.objectContaining({ id: 'main-done', done: true }),
        expect.objectContaining({ id: 'main-weather', done: true }),
      ],
    });
    const rainView = selectJournalView(
      {
        save: snapshot,
        world: {
          ...world,
          spawns: { ...world.spawns, timePhase: 'night', weather: 'rain' },
        },
      },
      catalog,
    );
    expect(rainView.entries[0]).toMatchObject({
      objectives: [
        expect.objectContaining({ id: 'main-done', done: true }),
        expect.objectContaining({ id: 'main-weather', done: false }),
      ],
    });
  });
});

describe('quest defaults and handler contract', () => {
  it('seeds declared initial-true flags from content facts into a new save', () => {
    const roll = rollStarterCandidates(
      testStarterPool(),
      TEST_NATURE_IDS,
      zeroRandom(),
    );
    const fromFacts = createStarterPendingSnapshot({
      facts: testSaveFacts({
        flags: [
          { id: 'world.from-facts', owner: 'world', initial: true },
          { id: 'world.later', owner: 'world', initial: false },
        ],
      }),
      contentVersion: TEST_CONTENT_VERSION,
      playerName: 'Player',
      starterRoll: roll,
      savedAt: TEST_SAVED_AT,
    });
    expect(fromFacts.flags).toEqual(['world.from-facts']);
    expect(verifySaveChecksum(fromFacts)).toBe(true);
    const withoutInitial = createStarterPendingSnapshot({
      facts: testSaveFacts(),
      contentVersion: TEST_CONTENT_VERSION,
      playerName: 'Player',
      starterRoll: roll,
      savedAt: TEST_SAVED_AT,
    });
    expect(withoutInitial.flags).toEqual([]);
    expect(Object.keys(fromFacts).sort()).toEqual(
      Object.keys(withoutInitial).sort(),
    );
  });

  it('keeps initial-true flags visible on older saves that predate them', () => {
    const oldSaveQuest: Quest = {
      id: 'side.old-save',
      kind: 'side',
      shape: 'request',
      zoneId: 'hearthplain',
      title: 'Old Save Quest',
      journal: { lead: 'A flag added after this save was created.' },
      leads: [
        {
          id: 'old-save-lead',
          kind: 'social',
          source: { interactionId: 'old-save-lead' },
        },
      ],
      beats: [
        {
          id: 'one',
          title: 'One',
          goal: 'Read the initial flag.',
          objectives: [
            {
              id: 'initial-flag',
              text: 'The initial flag is set.',
              doneWhen: { flag: 'world.from-facts' },
            },
          ],
        },
      ],
      rewards: [],
    };
    const snapshot = replaceSaveBody(gameSnapshot(), {
      flags: [],
      quests: { [oldSaveQuest.id]: { status: 'active', beatId: 'one' } },
    });
    const facts = conditionFactsFromSave(snapshot, {
      questDefinitions: { [oldSaveQuest.id]: oldSaveQuest },
      initialFlags: ['world.from-facts'],
    });
    expect(facts.flags?.has('world.from-facts')).toBe(true);
    expect(
      evaluateQuestCondition({ flag: 'world.from-facts' }, facts),
    ).toBe(true);
    const advanced = advanceQuests(snapshot, {
      questDefinitions: { [oldSaveQuest.id]: oldSaveQuest },
      initialFlags: ['world.from-facts'],
    });
    expect(advanced.ok).toBe(true);
    if (!advanced.ok) return;
    expect(advanced.snapshot.quests[oldSaveQuest.id]).toEqual({
      status: 'complete',
      beatId: 'one',
    });
  });

  it('seeds initial flags through the app new-game flow', async () => {
    const flags = [
      { id: 'world.initial-a', owner: 'world' as const, initial: true },
      { id: 'world.initial-b', owner: 'world' as const, initial: true },
      { id: 'world.later', owner: 'world' as const, initial: false },
    ];
    const facts = testSaveFacts({
      flags: flags.map((flag) => ({
        id: flag.id,
        owner: flag.owner,
        initial: flag.initial,
      })),
    });
    const quests: QuestCatalog = {
      contentVersion: TEST_CONTENT_VERSION,
      quests: {},
      discoveries: {},
      flags,
      flagGroups: {},
    };
    const memory = createMemorySaveService({
      validate: (snapshot) => validateSaveSnapshot(snapshot, facts),
    });
    const controller = createAppController({
      save: memory.service,
      catalog: testStarterCatalog(),
      facts,
      clock: { now: () => new Date(TEST_SAVED_AT) },
      random: zeroRandom(),
      ids: { next: (prefix) => `${prefix}-1` },
      quests,
    });
    await controller.ready;
    controller.dispatch({ type: 'title.openSaveList' });
    controller.dispatch({ type: 'newGame.request', slotId: 'slot-1' });
    controller.dispatch({ type: 'newGame.submitName', name: 'Ash' });
    for (let attempt = 0; attempt < 200; attempt += 1) {
      if (controller.store.getState().phase === 'starter-pending') break;
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    expect(controller.store.getState().phase).toBe('starter-pending');
    expect(controller.store.getState().save?.flags).toEqual([
      'world.initial-a',
      'world.initial-b',
    ]);
    controller.dispose();
  });

  it('accepts every declared effect kind and rejects an undeclared choose write', () => {
    const declarations: readonly QuestHandlerDeclaration[] = [
      {
        id: 'world.all-effects',
        scope: 'world',
        milestone: 'M1',
        allowedFlagWrites: ['world.a', 'world.b'],
        allowedEffectKinds: [
          'setFlag',
          'choose',
          'grantItem',
          'grantMoney',
          'discoverWaypoint',
          'grantFieldAbility',
          'recordDiscovery',
          'acquireUnique',
          'setCompletionMark',
          'discoverQuest',
        ],
      },
    ];
    const effects: Effect[] = [
      { setFlag: 'world.a' },
      { choose: 'world.b' },
      { grantItem: { itemId: 'potion' } },
      { grantMoney: 1 },
      { discoverWaypoint: 'test-waypoint' },
      { grantFieldAbility: 'climb' },
      { recordDiscovery: 'vocab-note' },
      { acquireUnique: { speciesId: 'unique-a' } },
      { setCompletionMark: 'champion' },
      { discoverQuest: SIDE_ID },
    ];
    const implementations: QuestHandlerImplementationRegistry = {
      'world.all-effects': () => effects,
    };
    const snapshot = gameSnapshot();
    const invocation: QuestHandlerInvocation = {
      handlerId: 'world.all-effects',
      ownerQuestId: null,
      snapshot,
      facts: conditionFactsFromSave(snapshot),
    };
    expect(runQuestHandler(invocation, implementations, declarations)).toEqual({
      ok: true,
      handlerId: 'world.all-effects',
      effects,
    });
    expect(
      runQuestHandler(
        invocation,
        { 'world.all-effects': () => [{ choose: 'world.undeclared' }] },
        declarations,
      ),
    ).toEqual({
      ok: false,
      handlerId: 'world.all-effects',
      reason: 'undeclared-flag-write',
      detail: 'Handler "world.all-effects" writes undeclared flag "world.undeclared".',
      effectIndex: 0,
    });
  });
});
