import { describe, expect, it } from 'vitest';
import {
  advanceQuests,
  type Quest,
  type SaveSnapshotV1,
} from '@pokeworld/core';
import {
  acquireUniqueInSnapshot,
  type QuestCatalog,
} from '@pokeworld/application';
import { gameSnapshot, testGameContent } from './support/game-content';

const QUEST_ID = 'mythical.test-unique';
const SPECIES_ID = 'unique-a';

const quest: Quest = {
  id: QUEST_ID,
  kind: 'legendary-mythical',
  speciesId: SPECIES_ID,
  title: 'The Test Unique',
  journal: { lead: 'A unique species waits at the test site.' },
  leads: [
    {
      id: 'social-lead',
      kind: 'social',
      source: { interactionId: 'social-lead' },
    },
    {
      id: 'environmental-lead',
      kind: 'environmental',
      source: { interactionId: 'environmental-lead' },
    },
  ],
  beats: [
    {
      id: 'confrontation',
      title: 'The Test Unique',
      goal: 'Meet the unique species.',
      objectives: [
        {
          id: 'unique-acquired',
          text: 'Acquire the unique species',
          doneWhen: {
            uniqueSlot: { speciesId: SPECIES_ID, state: 'acquired' },
          },
        },
      ],
      effects: [{ acquireUnique: { speciesId: SPECIES_ID } }],
    },
  ],
  uniqueEncounter: {
    speciesId: SPECIES_ID,
    site: { lairId: 'test-lair' },
    level: 10,
    acquisition: 'capture',
  },
};

const catalog: QuestCatalog = {
  contentVersion: 'sha256-test',
  quests: { [QUEST_ID]: quest },
  discoveries: {},
  flags: [],
  flagGroups: {},
};

function discoveredSnapshot(): SaveSnapshotV1 {
  return gameSnapshot({
    quests: { [QUEST_ID]: { status: 'active', beatId: 'confrontation' } },
    flags: [],
  });
}

function instanceIdsFor(snapshot: SaveSnapshotV1, speciesId: string): string[] {
  return [
    ...snapshot.party.instances,
    ...snapshot.boxes.boxes.flatMap((box) => box.instances),
  ]
    .filter((instance) => instance.speciesId === speciesId)
    .map((instance) => instance.id)
    .sort();
}

describe('unique encounter acquisition contract', () => {
  it('fills the unique slot through the one acquisition operation at the encounter level', () => {
    const game = testGameContent();
    const base = discoveredSnapshot();
    const acquired = acquireUniqueInSnapshot(base, SPECIES_ID, game, catalog);
    expect(
      acquired.uniqueSlots.find((slot) => slot.speciesId === SPECIES_ID),
    ).toMatchObject({ state: 'acquired' });
    expect(
      acquired.dexRecords.find((record) => record.speciesId === SPECIES_ID),
    ).toMatchObject({ seen: true, caught: true });
    const instance = [
      ...acquired.party.instances,
      ...acquired.boxes.boxes.flatMap((box) => box.instances),
    ].find((candidate) => candidate.speciesId === SPECIES_ID);
    expect(instance?.level).toBe(10);
    const ids = instanceIdsFor(acquired, SPECIES_ID);
    expect(ids).toHaveLength(1);

    // A capture-first route left the slot filled; the effect is a no-op.
    const again = acquireUniqueInSnapshot(acquired, SPECIES_ID, game, catalog);
    expect(again).toBe(acquired);
    expect(instanceIdsFor(again, SPECIES_ID)).toEqual(ids);
  });

  it('closes the final beat against an already-filled slot without a second instance', () => {
    const game = testGameContent();
    const captured = acquireUniqueInSnapshot(
      discoveredSnapshot(),
      SPECIES_ID,
      game,
      catalog,
    );
    const idsBefore = instanceIdsFor(captured, SPECIES_ID);
    const result = advanceQuests(captured, {
      questDefinitions: { [QUEST_ID]: quest },
      flagGroups: {},
      facts: game.save,
      acquireUnique: (snapshot, speciesId) =>
        acquireUniqueInSnapshot(snapshot, speciesId, game, catalog),
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.snapshot.quests[QUEST_ID]).toEqual({
      status: 'complete',
      beatId: 'confrontation',
    });
    expect(instanceIdsFor(result.snapshot, SPECIES_ID)).toEqual(idsBefore);
    expect(result.events).toEqual([
      { type: 'beat-complete', questId: QUEST_ID, beatId: 'confrontation' },
      { type: 'quest-complete', questId: QUEST_ID },
    ]);

    // The runtime does not advance before the slot is actually filled.
    const notYet = advanceQuests(discoveredSnapshot(), {
      questDefinitions: { [QUEST_ID]: quest },
      flagGroups: {},
      facts: game.save,
      acquireUnique: (snapshot, speciesId) =>
        acquireUniqueInSnapshot(snapshot, speciesId, game, catalog),
    });
    expect(notYet.ok).toBe(true);
    if (!notYet.ok) return;
    expect(notYet.events).toEqual([]);
    expect(notYet.snapshot.quests[QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'confrontation',
    });
  });
});
