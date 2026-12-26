import { describe, expect, it } from 'vitest';
import {
  UINT32_RANGE,
  commitStarterChoice,
  createStarterInstance,
  createStarterPendingSnapshot,
  experienceForLevel,
  maxHpAtLevel,
  randomInt,
  rollRivalStarter,
  rollStarterCandidates,
  startingMoveIds,
  startingMoveSlots,
  validateSaveSnapshot,
  verifySaveChecksum,
  type StarterCandidate,
} from '@pokeworld/core';
import {
  TEST_NATURE_IDS,
  sequenceRandom,
  starterFacts,
  testSaveFacts,
  testStarterPool,
  zeroRandom,
} from './support/save-facts';

const CONTENT_VERSION = `sha256-${'a'.repeat(64)}`;
const SAVED_AT = '2026-01-01T00:00:00.000Z';
const LATER = '2026-01-01T01:00:00.000Z';

function pendingSnapshot() {
  const facts = testSaveFacts();
  const roll = rollStarterCandidates(
    testStarterPool(),
    TEST_NATURE_IDS,
    zeroRandom(),
  );
  return {
    facts,
    roll,
    snapshot: createStarterPendingSnapshot({
      facts,
      contentVersion: CONTENT_VERSION,
      playerName: 'Player',
      starterRoll: roll,
      savedAt: SAVED_AT,
    }),
  };
}

describe('starter roll', () => {
  it('draws six distinct configured species and stores rolled values, not a seed', () => {
    const roll = rollStarterCandidates(
      testStarterPool(),
      TEST_NATURE_IDS,
      zeroRandom(),
    );
    expect(roll.candidates).toHaveLength(6);
    expect(new Set(roll.candidates.map((c) => c.speciesId)).size).toBe(6);
    expect(roll.candidates.map((c) => c.speciesId)).toEqual([
      'species-a',
      'species-b',
      'species-c',
      'species-d',
      'species-e',
      'species-f',
    ]);
    for (const candidate of roll.candidates) {
      expect(['ability-a', 'ability-b']).toContain(candidate.abilityId);
      expect(TEST_NATURE_IDS).toContain(candidate.nature);
      expect(candidate.formKey).toBe(candidate.speciesId);
      expect(candidate.gender).toBe('male');
    }
    expect(Object.keys(roll)).toEqual(['candidates']);
    expect(JSON.stringify(roll)).not.toContain('seed');
  });

  it('uses the drawn order and consumes rolls in the documented order', () => {
    const roll = rollStarterCandidates(
      testStarterPool(),
      TEST_NATURE_IDS,
      sequenceRandom([1, 0]),
    );
    expect(roll.candidates[0]?.speciesId).toBe('species-b');
    // With every following draw at index 0, the remaining pool is taken in order.
    expect(roll.candidates.map((c) => c.speciesId)).toEqual([
      'species-b',
      'species-a',
      'species-c',
      'species-d',
      'species-e',
      'species-f',
    ]);
  });

  it('never rolls hidden abilities because only standard abilities are supplied', () => {
    const pool = testStarterPool().map((fact) =>
      fact.speciesId === 'species-a'
        ? { ...fact, standardAbilityIds: ['ability-b'] }
        : fact,
    );
    const roll = rollStarterCandidates(pool, TEST_NATURE_IDS, zeroRandom());
    expect(roll.candidates[0]?.abilityId).toBe('ability-b');
  });

  it('rolls a rival from the configured pool excluding the chosen species', () => {
    const rival = rollRivalStarter(
      testStarterPool(),
      'species-a',
      TEST_NATURE_IDS,
      zeroRandom(),
    );
    expect(rival.speciesId).toBe('species-b');
    expect(rival.level).toBe(5);
    expect(rival.formKey).toBe('species-b');
    expect(TEST_NATURE_IDS).toContain(rival.nature);
    expect(() =>
      rollRivalStarter(
        [starterFacts('species-a')],
        'species-a',
        TEST_NATURE_IDS,
        zeroRandom(),
      ),
    ).toThrow(/No rival starter/);
  });

  it('rejects a pool that cannot supply six species', () => {
    expect(() =>
      rollStarterCandidates(
        testStarterPool().slice(0, 5),
        TEST_NATURE_IDS,
        zeroRandom(),
      ),
    ).toThrow(/six distinct/);
  });

  it('samples uniformly with rejection instead of modulo bias', () => {
    const calls: number[] = [];
    const values = [UINT32_RANGE - 1, 1];
    const random = {
      nextUint32: () => {
        const value = values[calls.length] ?? 0;
        calls.push(value);
        return value;
      },
    };
    expect(randomInt(random, 3)).toBe(1);
    expect(calls).toEqual([UINT32_RANGE - 1, 1]);
    expect(() => randomInt(random, 0)).toThrow(RangeError);
  });
});

describe('canonical starter state', () => {
  it('derives the level-5 starting moves from the latest learnset, at most four', () => {
    const entries = starterFacts('species-a').learnsetEntries;
    expect(startingMoveIds(entries)).toEqual([
      'move-e',
      'move-f',
      'move-g',
      'move-c',
    ]);
    // The level-6 move is never a starting move.
    expect(startingMoveIds(entries)).not.toContain('move-d');
  });

  it('keeps the latest occurrence of a move and uses canonical PP', () => {
    const entries = [
      { moveId: 'move-a', methods: { 'level-up': 1 } },
      { moveId: 'move-b', methods: { 'level-up': 4 } },
      { moveId: 'move-b', methods: { 'level-up': 5 } },
    ];
    expect(startingMoveIds(entries)).toEqual(['move-a', 'move-b']);
    expect(startingMoveSlots(entries, { 'move-a': 35, 'move-b': 40 })).toEqual([
      { moveId: 'move-a', currentPp: 35 },
      { moveId: 'move-b', currentPp: 40 },
    ]);
    expect(() => startingMoveSlots(entries, { 'move-a': 35 })).toThrow(
      /no canonical PP/,
    );
  });

  it('uses the canonical experience curves', () => {
    expect(experienceForLevel('fast', 5)).toBe(100);
    expect(experienceForLevel('medium-fast', 5)).toBe(125);
    expect(experienceForLevel('medium-slow', 5)).toBe(135);
    expect(experienceForLevel('slow', 5)).toBe(156);
    expect(experienceForLevel('erratic', 5)).toBe(237);
    expect(experienceForLevel('fluctuating', 5)).toBe(65);
    expect(experienceForLevel('medium-fast', 100)).toBe(1_000_000);
    expect(experienceForLevel('medium-slow', 100)).toBe(1_059_860);
    for (const rate of [
      'fast',
      'medium-fast',
      'medium-slow',
      'slow',
      'erratic',
      'fluctuating',
    ] as const) {
      expect(experienceForLevel(rate, 1)).toBe(0);
    }
  });

  it('builds a level-5 instance with rolled ability/nature, canonical moves and PP', () => {
    const facts = starterFacts('species-a', {
      growthRate: 'medium-slow',
    });
    const roll = rollStarterCandidates(
      testStarterPool().map((entry) =>
        entry.speciesId === facts.speciesId ? facts : entry,
      ),
      TEST_NATURE_IDS,
      zeroRandom(),
    );
    const candidate = roll.candidates[0]!;
    const instance = createStarterInstance({
      instanceId: 'instance-1',
      candidate,
      facts,
      nickname: 'Mochi',
      battleRules: { ivs: 31, evs: 0, startingFriendship: 70 },
    });
    expect(instance).toMatchObject({
      id: 'instance-1',
      nickname: 'Mochi',
      speciesId: 'species-a',
      formKey: 'species-a',
      level: 5,
      experience: 135,
      abilityId: candidate.abilityId,
      nature: candidate.nature,
      gender: candidate.gender,
      friendship: 70,
      currentHp: 21,
      status: 'none',
      heldItemId: null,
      evolutionCounters: { recoilDamage: 0, partySteps: 0 },
    });
    expect(instance.moves).toEqual([
      { moveId: 'move-e', currentPp: 25 },
      { moveId: 'move-f', currentPp: 20 },
      { moveId: 'move-g', currentPp: 10 },
      { moveId: 'move-c', currentPp: 15 },
    ]);
    expect(maxHpAtLevel(108, 100, 31, 0)).toBe(357);
  });

  it('refuses a candidate whose ability is not a standard ability of the species', () => {
    const facts = starterFacts('species-a');
    const candidate: StarterCandidate = {
      speciesId: 'species-a',
      formKey: 'species-a',
      abilityId: 'hidden-ability',
      nature: 'adamant',
      gender: 'male',
    };
    expect(() =>
      createStarterInstance({
        instanceId: 'instance-1',
        candidate,
        facts,
        nickname: null,
        battleRules: { ivs: 31, evs: 0, startingFriendship: 70 },
      }),
    ).toThrow(/not a standard ability/);
  });
});

describe('starter-pending save', () => {
  it('writes the canonical full save shape with every DexRecord and UniqueSlot', () => {
    const { snapshot, facts } = pendingSnapshot();
    expect(snapshot.schemaVersion).toBe(2);
    expect(snapshot.pins).toEqual([]);
    expect(verifySaveChecksum(snapshot)).toBe(true);
    expect(snapshot.player).toEqual({ name: 'Player', money: 3000 });
    expect(snapshot.bag).toEqual({ items: [], keyItems: [], tms: [] });
    expect(snapshot.party).toEqual({ instances: [] });
    expect(snapshot.boxes).toEqual({ boxes: [] });
    expect(snapshot.dexRecords).toHaveLength(facts.species.length);
    expect(
      snapshot.dexRecords.every(
        (record) => !record.seen && !record.caught,
      ),
    ).toBe(true);
    expect(snapshot.uniqueSlots).toHaveLength(facts.uniqueSpeciesIds.length);
    expect(
      snapshot.uniqueSlots.every((slot) => slot.state === 'unacquired'),
    ).toBe(true);
    expect(snapshot.quests).toEqual({});
    expect(snapshot.flags).toEqual([]);
    expect(snapshot.world).toEqual({
      discoveredWaypoints: [],
      discoveredPois: [],
      fieldAbilities: [],
      fog: {},
    });
    expect(snapshot.location).toBeNull();
    expect(snapshot.lastHealingPoint).toBeNull();
    expect(snapshot.time).toEqual({ phase: 'day', progress: 0 });
    expect(snapshot.chosenStarter).toBeNull();
    expect(snapshot.rivalStarter).toBeNull();
    expect(snapshot.progress).toEqual({
      badges: [],
      league: { championDefeated: false },
    });
    expect(snapshot.completion).toEqual({ marks: [], creditsSeen: false });
    expect(snapshot.playtimeSeconds).toBe(0);
    expect(validateSaveSnapshot(snapshot, facts)).toEqual([]);
    const serialized = JSON.stringify(snapshot);
    for (const derived of ['weather', 'dexCount', 'completionPredicate', 'seed']) {
      expect(serialized).not.toContain(derived);
    }
  });

  it('refuses an invalid player name at the schema boundary', () => {
    expect(() =>
      createStarterPendingSnapshot({
        facts: testSaveFacts(),
        contentVersion: CONTENT_VERSION,
        playerName: '',
        starterRoll: pendingSnapshot().roll,
        savedAt: SAVED_AT,
      }),
    ).toThrow();
  });
});

describe('starter commitment', () => {
  function committedSnapshot() {
    const pending = pendingSnapshot();
    const candidate = pending.roll.candidates[0]!;
    const rivalStarter = rollRivalStarter(
      testStarterPool(),
      candidate.speciesId,
      TEST_NATURE_IDS,
      zeroRandom(),
    );
    const snapshot = commitStarterChoice(pending.snapshot, {
      candidate,
      speciesFacts: starterFacts(candidate.speciesId),
      nickname: 'Mochi',
      rivalStarter,
      instanceId: 'instance-1',
      savedAt: LATER,
      battleRules: { ivs: 31, evs: 0, startingFriendship: 70 },
    });
    return { ...pending, candidate, rivalStarter, snapshot };
  }

  it('commits the starter seen and caught, rolls the rival, and keeps the six values', () => {
    const { snapshot, facts, roll, candidate, rivalStarter } =
      committedSnapshot();
    expect(verifySaveChecksum(snapshot)).toBe(true);
    expect(snapshot.party.instances).toHaveLength(1);
    expect(snapshot.party.instances[0]).toMatchObject({
      id: 'instance-1',
      nickname: 'Mochi',
      speciesId: candidate.speciesId,
      abilityId: candidate.abilityId,
      nature: candidate.nature,
      gender: candidate.gender,
      level: 5,
    });
    expect(snapshot.chosenStarter).toEqual({
      instanceId: 'instance-1',
      speciesId: candidate.speciesId,
    });
    expect(snapshot.rivalStarter).toEqual(rivalStarter);
    expect(snapshot.starterRoll).toEqual(roll);
    const caught = snapshot.dexRecords.filter((record) => record.caught);
    expect(caught.map((record) => record.speciesId)).toEqual([
      candidate.speciesId,
    ]);
    expect(
      snapshot.dexRecords.find(
        (record) => record.speciesId === candidate.speciesId,
      ),
    ).toMatchObject({ seen: true, caught: true });
    expect(snapshot.lastSavedAt).toBe(LATER);
    expect(validateSaveSnapshot(snapshot, facts)).toEqual([]);
  });

  it('refuses a second commitment', () => {
    const { snapshot, candidate, facts } = committedSnapshot();
    expect(() =>
      commitStarterChoice(snapshot, {
        candidate,
        speciesFacts: starterFacts(candidate.speciesId),
        nickname: null,
        rivalStarter: {
          speciesId: 'species-b',
          formKey: 'species-b',
          abilityId: 'ability-a',
          nature: 'adamant',
          gender: 'male',
          level: 5,
        },
        instanceId: 'instance-2',
        savedAt: LATER,
        battleRules: { ivs: 31, evs: 0, startingFriendship: 70 },
      }),
    ).toThrow(/already committed/);
    expect(validateSaveSnapshot(snapshot, facts)).toEqual([]);
  });

  it('refuses a candidate that is not one of the stored roll values', () => {
    const { snapshot } = pendingSnapshot();
    expect(() =>
      commitStarterChoice(snapshot, {
        candidate: {
          speciesId: 'species-a',
          formKey: 'species-a',
          abilityId: 'ability-b',
          nature: 'adamant',
          gender: 'male',
        },
        speciesFacts: starterFacts('species-a'),
        nickname: null,
        rivalStarter: {
          speciesId: 'species-b',
          formKey: 'species-b',
          abilityId: 'ability-a',
          nature: 'adamant',
          gender: 'male',
          level: 5,
        },
        instanceId: 'instance-1',
        savedAt: LATER,
        battleRules: { ivs: 31, evs: 0, startingFriendship: 70 },
      }),
    ).toThrow(/not one of the stored roll values/);
  });

  it('refuses a mirror-match rival', () => {
    const { snapshot, roll } = pendingSnapshot();
    const candidate = roll.candidates[0]!;
    expect(() =>
      commitStarterChoice(snapshot, {
        candidate,
        speciesFacts: starterFacts(candidate.speciesId),
        nickname: null,
        rivalStarter: {
          speciesId: candidate.speciesId,
          formKey: candidate.formKey,
          abilityId: candidate.abilityId,
          nature: candidate.nature,
          gender: candidate.gender,
          level: 5,
        },
        instanceId: 'instance-1',
        savedAt: LATER,
        battleRules: { ivs: 31, evs: 0, startingFriendship: 70 },
      }),
    ).toThrow(/mirror/);
  });
});
