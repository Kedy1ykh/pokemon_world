import {
  commitStarterChoice,
  createStarterPendingSnapshot,
  rollRivalStarter,
  rollStarterCandidates,
  type SaveSnapshotV1,
} from '@pokeworld/core';
import {
  TEST_CONTENT_VERSION,
  TEST_NATURE_IDS,
  starterFacts,
  testSaveFacts,
  testStarterPool,
  zeroRandom,
} from './save-facts';

export const TEST_SAVED_AT = '2026-01-01T00:00:00.000Z';

export function testPendingSnapshot(name = 'Player'): SaveSnapshotV1 {
  return createStarterPendingSnapshot({
    facts: testSaveFacts(),
    contentVersion: TEST_CONTENT_VERSION,
    playerName: name,
    starterRoll: rollStarterCandidates(
      testStarterPool(),
      TEST_NATURE_IDS,
      zeroRandom(),
    ),
    savedAt: TEST_SAVED_AT,
  });
}

export function testCommittedSnapshot(name = 'Player'): SaveSnapshotV1 {
  const pending = testPendingSnapshot(name);
  const candidate = pending.starterRoll.candidates[0]!;
  return commitStarterChoice(pending, {
    candidate,
    speciesFacts: starterFacts(candidate.speciesId),
    nickname: null,
    rivalStarter: rollRivalStarter(
      testStarterPool(),
      candidate.speciesId,
      TEST_NATURE_IDS,
      zeroRandom(),
    ),
    instanceId: 'pokemon-1',
    savedAt: TEST_SAVED_AT,
    battleRules: { ivs: 31, evs: 0, startingFriendship: 70 },
  });
}
