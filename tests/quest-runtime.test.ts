import { describe, expect, it } from 'vitest';
import {
  advanceQuests,
  conditionFactsFromSave,
  discoverQuestInSnapshot,
  evaluateQuestCondition,
  migrateSaveSnapshot,
  projectJournal,
  replaceSaveBody,
  validateSaveSnapshot,
  type Quest,
  type SaveSnapshotV1,
} from '@pokeworld/core';
import { createMemorySaveService } from './support/memory-save-service';
import { testCommittedSnapshot } from './support/snapshots';
import { testSaveFacts } from './support/save-facts';

const QUEST_ID = 'side.test-harvest';
const CRATE_FLAGS = ['world.test.1', 'world.test.2', 'world.test.3'] as const;

const quest: Quest = {
  id: QUEST_ID,
  kind: 'side',
  shape: 'request',
  zoneId: 'hearthplain',
  title: 'The Test Harvest',
  journal: { lead: 'A storm scattered the test crates along the river.' },
  leads: [
    {
      id: 'test-lead',
      kind: 'social',
      source: { interactionId: 'test-lead' },
    },
  ],
  beats: [
    {
      id: 'gather',
      title: 'Gather the crates',
      goal: 'Recover three test crates.',
      objectives: [
        {
          id: 'gather',
          text: 'Recover the test crates',
          doneWhen: {
            countAtLeast: { flags: [...CRATE_FLAGS], n: 3 },
          },
          progress: { flags: [...CRATE_FLAGS], target: 3 },
        },
      ],
      effects: [{ setFlag: 'side.test-harvest.gathered' }],
    },
    {
      id: 'return',
      title: 'Return them',
      goal: 'Bring the crates back.',
      objectives: [
        {
          id: 'return',
          text: 'Return the test crates',
          doneWhen: {
            all: [
              { flag: 'side.test-harvest.gathered' },
              { flag: 'world.test.returned' },
            ],
          },
        },
      ],
      effects: [{ setFlag: 'side.test-harvest.done' }],
    },
  ],
  rewards: [
    { grantMoney: 1000 },
    { grantItem: { itemId: 'potion', quantity: 1 } },
  ],
};

const definitions = { [QUEST_ID]: quest };
const options = {
  questDefinitions: definitions,
  flagGroups: {},
  facts: testSaveFacts(),
};

function withFlags(snapshot: SaveSnapshotV1, flags: readonly string[]): SaveSnapshotV1 {
  return replaceSaveBody(snapshot, { flags: [...flags] });
}

function withEmptyBag(snapshot: SaveSnapshotV1): SaveSnapshotV1 {
  return replaceSaveBody(snapshot, {
    bag: { ...snapshot.bag, items: [] },
  });
}

describe('quest runtime', () => {
  it('discovers a quest once at its first beat and advances ordered beats as conditions derive true', () => {
    const base = withEmptyBag(testCommittedSnapshot());
    const discovered = discoverQuestInSnapshot(base, QUEST_ID, definitions);
    expect(discovered.quests).toEqual({
      [QUEST_ID]: { status: 'active', beatId: 'gather' },
    });
    // Discovery is idempotent and never resets a later beat.
    expect(discoverQuestInSnapshot(discovered, QUEST_ID, definitions)).toBe(
      discovered,
    );

    const idle = advanceQuests(discovered, options);
    expect(idle.ok).toBe(true);
    if (!idle.ok) return;
    expect(idle.events).toEqual([]);
    expect(idle.snapshot).toBe(discovered);

    const first = withFlags(discovered, ['world.test.1']);
    const afterFirst = advanceQuests(first, options);
    expect(afterFirst.ok).toBe(true);
    if (!afterFirst.ok) return;
    expect(afterFirst.events).toEqual([]);
    expect(afterFirst.snapshot.quests[QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'gather',
    });

    const second = withFlags(first, ['world.test.1', 'world.test.2']);
    const afterSecond = advanceQuests(second, options);
    expect(afterSecond.ok).toBe(true);
    if (!afterSecond.ok) return;
    expect(afterSecond.events).toEqual([]);

    const third = withFlags(second, [...CRATE_FLAGS]);
    const afterThird = advanceQuests(third, options);
    expect(afterThird.ok).toBe(true);
    if (!afterThird.ok) return;
    expect(afterThird.events).toEqual([
      { type: 'beat-complete', questId: QUEST_ID, beatId: 'gather' },
    ]);
    expect(afterThird.snapshot.quests[QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'return',
    });
    expect(afterThird.snapshot.flags).toEqual([
      ...CRATE_FLAGS,
      'side.test-harvest.gathered',
    ]);

    const facts = conditionFactsFromSave(afterThird.snapshot, {
      questDefinitions: definitions,
    });
    expect(facts.quests?.[QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'return',
      completedBeatIds: ['gather'],
    });
    expect(
      evaluateQuestCondition(
        { questStatus: QUEST_ID, beatId: 'gather' },
        facts,
      ),
    ).toBe(true);
    expect(facts.objectives?.has('return')).toBe(false);

    const journal = projectJournal(afterThird.snapshot, {
      questDefinitions: definitions,
      discoveries: [],
    });
    expect(journal.entries).toEqual([
      expect.objectContaining({
        kind: 'quest',
        id: QUEST_ID,
        category: 'side',
        title: 'The Test Harvest',
        prose: 'A storm scattered the test crates along the river.',
        status: 'active',
        beatId: 'return',
        objectives: [
          expect.objectContaining({
            id: 'return',
            text: 'Return the test crates',
            done: false,
          }),
        ],
      }),
    ]);
  });

  it('grants the rewards exactly once when the final beat completes', () => {
    const base = withEmptyBag(testCommittedSnapshot());
    const discovered = discoverQuestInSnapshot(base, QUEST_ID, definitions);
    const gathered = advanceQuests(withFlags(discovered, [...CRATE_FLAGS]), options);
    expect(gathered.ok).toBe(true);
    if (!gathered.ok) return;
    const before = gathered.snapshot.player.money;
    const returned = advanceQuests(
      withFlags(gathered.snapshot, [
        ...CRATE_FLAGS,
        'side.test-harvest.gathered',
        'world.test.returned',
      ]),
      options,
    );
    expect(returned.ok).toBe(true);
    if (!returned.ok) return;
    expect(returned.events).toEqual([
      { type: 'beat-complete', questId: QUEST_ID, beatId: 'return' },
      { type: 'quest-complete', questId: QUEST_ID },
    ]);
    expect(returned.snapshot.quests[QUEST_ID]).toEqual({
      status: 'complete',
      beatId: 'return',
    });
    expect(returned.snapshot.flags).toContain('side.test-harvest.done');
    expect(returned.snapshot.player.money).toBe(before + 1000);
    expect(returned.snapshot.bag.items).toContainEqual({
      itemId: 'potion',
      quantity: 1,
    });

    // Re-advancing a completed quest never repeats effects or rewards.
    const again = advanceQuests(returned.snapshot, options);
    expect(again.ok).toBe(true);
    if (!again.ok) return;
    expect(again.events).toEqual([]);
    expect(again.snapshot).toBe(returned.snapshot);
    expect(again.snapshot.player.money).toBe(before + 1000);
    expect(again.snapshot.bag.items).toContainEqual({
      itemId: 'potion',
      quantity: 1,
    });

    // Completed quests report their done state and final beat objectives.
    const journal = projectJournal(returned.snapshot, {
      questDefinitions: definitions,
      discoveries: [],
    });
    expect(journal.entries[0]).toMatchObject({
      status: 'complete',
      beatId: 'return',
      objectives: [expect.objectContaining({ done: true })],
    });
  });

  it('reports derived objective progress without storing it', () => {
    const base = withEmptyBag(testCommittedSnapshot());
    const discovered = discoverQuestInSnapshot(base, QUEST_ID, definitions);
    const twoFlags = withFlags(discovered, ['world.test.1', 'world.test.2']);
    const journal = projectJournal(twoFlags, {
      questDefinitions: definitions,
      discoveries: [],
    });
    expect(journal.entries[0]).toMatchObject({
      objectives: [
        expect.objectContaining({
          id: 'gather',
          done: false,
          current: 2,
          target: 3,
        }),
      ],
    });
    expect(twoFlags.quests[QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'gather',
    });
  });

  it('projects only discovered quests and recorded journal discoveries', () => {
    const base = withEmptyBag(testCommittedSnapshot());
    const empty = projectJournal(base, {
      questDefinitions: definitions,
      discoveries: [
        { id: 'test-note', title: 'Test Note', prose: 'A test discovery.' },
      ],
    });
    expect(empty.entries).toEqual([]);

    const discovered = discoverQuestInSnapshot(base, QUEST_ID, definitions);
    const withDiscovery = withFlags(discovered, ['discovery.test-note']);
    const view = projectJournal(withDiscovery, {
      questDefinitions: definitions,
      discoveries: [
        { id: 'test-note', title: 'Test Note', prose: 'A test discovery.' },
      ],
    });
    expect(view.entries.map((entry) => [entry.kind, entry.id])).toEqual([
      ['quest', QUEST_ID],
      ['discovery', 'test-note'],
    ]);
    expect(view.entries[1]).toMatchObject({
      kind: 'discovery',
      category: 'discoveries',
      title: 'Test Note',
      prose: 'A test discovery.',
    });
  });

  it('rejects unknown quest, beat, and flag references plus inconsistent quest state on load', () => {
    const committed = withEmptyBag(testCommittedSnapshot());
    const discovered = discoverQuestInSnapshot(committed, QUEST_ID, definitions);
    const facts = testSaveFacts({
      quests: [{ id: QUEST_ID, beatIds: quest.beats.map((beat) => beat.id) }],
      flags: [
        {
          id: 'side.test-harvest.gathered',
          owner: QUEST_ID,
          initial: false,
        },
        {
          id: 'side.test-harvest.done',
          owner: QUEST_ID,
          initial: false,
        },
        {
          id: 'world.test.returned',
          owner: 'world',
          initial: false,
        },
        { id: 'world.group.a', owner: 'world', initial: false, group: 'form' },
        { id: 'world.group.b', owner: 'world', initial: false, group: 'form' },
      ],
    });
    expect(validateSaveSnapshot(discovered, facts)).toEqual([]);

    const unknownQuest = replaceSaveBody(discovered, {
      quests: {
        'side.unknown': { status: 'active', beatId: 'gather' },
      },
    });
    expect(
      validateSaveSnapshot(unknownQuest, {
        ...facts,
        flags: undefined,
      }).map((issue) => issue.code),
    ).toContain('SAVE-QUEST-UNKNOWN');

    const unknownBeat = replaceSaveBody(discovered, {
      quests: {
        [QUEST_ID]: { status: 'active', beatId: 'missing' },
      },
    });
    expect(
      validateSaveSnapshot(unknownBeat, facts).map((issue) => issue.code),
    ).toContain('SAVE-QUEST-BEAT-UNKNOWN');

    const inconsistent = replaceSaveBody(discovered, {
      quests: {
        [QUEST_ID]: { status: 'complete', beatId: 'gather' },
      },
    });
    expect(
      validateSaveSnapshot(inconsistent, facts).map((issue) => issue.code),
    ).toContain('SAVE-QUEST-STATE-INCONSISTENT');

    const unknownFlag = withFlags(discovered, ['world.not-declared']);
    expect(
      validateSaveSnapshot(unknownFlag, facts).map((issue) => issue.code),
    ).toContain('SAVE-FLAG-UNKNOWN');

    const twoGroupMembers = withFlags(discovered, [
      'world.group.a',
      'world.group.b',
    ]);
    expect(
      validateSaveSnapshot(twoGroupMembers, facts).map((issue) => issue.code),
    ).toContain('SAVE-FLAG-GROUP-EXCLUSIVE');
  });

  it('round-trips quest state, flags, and rewards through the save service', async () => {
    const facts = testSaveFacts({
      quests: [{ id: QUEST_ID, beatIds: quest.beats.map((beat) => beat.id) }],
      flags: [
        {
          id: 'side.test-harvest.gathered',
          owner: QUEST_ID,
          initial: false,
        },
        {
          id: 'side.test-harvest.done',
          owner: QUEST_ID,
          initial: false,
        },
        {
          id: 'world.test.1',
          owner: 'world',
          initial: false,
        },
        {
          id: 'world.test.2',
          owner: 'world',
          initial: false,
        },
        {
          id: 'world.test.3',
          owner: 'world',
          initial: false,
        },
        {
          id: 'world.test.returned',
          owner: 'world',
          initial: false,
        },
      ],
    });
    const memory = createMemorySaveService({
      validate: (snapshot) => validateSaveSnapshot(snapshot, facts),
    });
    const base = withEmptyBag(testCommittedSnapshot());
    const discovered = discoverQuestInSnapshot(base, QUEST_ID, definitions);
    const gathered = advanceQuests(withFlags(discovered, [...CRATE_FLAGS]), options);
    if (!gathered.ok) throw new Error('gather did not advance');
    const returned = advanceQuests(
      withFlags(gathered.snapshot, [
        ...CRATE_FLAGS,
        'side.test-harvest.gathered',
        'world.test.returned',
      ]),
      options,
    );
    if (!returned.ok) throw new Error('return did not complete');

    const written = await memory.service.writeSnapshot(
      'slot-1',
      returned.snapshot,
      { replace: false },
    );
    expect(written.ok).toBe(true);
    const read = await memory.service.readSlot('slot-1');
    expect(read.outcome).toBe('loaded');
    if (read.outcome !== 'loaded' && read.outcome !== 'recovered') return;
    const snapshot = read.snapshot;
    if (snapshot === undefined) throw new Error('The save did not reload.');
    expect(snapshot.quests).toEqual({
      [QUEST_ID]: { status: 'complete', beatId: 'return' },
    });
    expect(snapshot.flags).toEqual(
      expect.arrayContaining([
        'world.test.1',
        'world.test.2',
        'world.test.3',
        'side.test-harvest.gathered',
        'world.test.returned',
        'side.test-harvest.done',
      ]),
    );
    expect(snapshot.player.money).toBe(
      returned.snapshot.player.money,
    );
    expect(snapshot.bag.items).toEqual(
      expect.arrayContaining([{ itemId: 'potion', quantity: 1 }]),
    );
    // The current schema needs no migration step; migration re-validates the
    // same snapshot and keeps quests/flags intact.
    const migrated = migrateSaveSnapshot(returned.snapshot);
    expect(migrated.ok).toBe(true);
    if (!migrated.ok) return;
    expect(migrated.migratedFrom).toBeNull();
    expect(migrated.snapshot.quests).toEqual(returned.snapshot.quests);
    expect(migrated.snapshot.flags).toEqual(returned.snapshot.flags);
  });

});
