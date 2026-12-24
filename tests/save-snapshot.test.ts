import { describe, expect, it } from 'vitest';
import {
  commitStarterChoice,
  computeSaveChecksum,
  createStarterPendingSnapshot,
  rollRivalStarter,
  rollStarterCandidates,
  saveSnapshotBodyV1Schema,
  validateSaveSnapshot,
  type SaveSnapshotV1,
  type PokemonInstance,
} from '@pokeworld/core';
import {
  TEST_NATURE_IDS,
  starterFacts,
  testSaveFacts,
  testStarterPool,
  zeroRandom,
} from './support/save-facts';

const CONTENT_VERSION = `sha256-${'a'.repeat(64)}`;
const SAVED_AT = '2026-01-01T00:00:00.000Z';

function rechecksum(snapshot: SaveSnapshotV1): SaveSnapshotV1 {
  const { checksum: _checksum, ...body } = snapshot;
  const parsed = saveSnapshotBodyV1Schema.parse(body);
  return { ...parsed, checksum: computeSaveChecksum(parsed) };
}

function buildPending(facts = testSaveFacts()) {
  const starterRoll = rollStarterCandidates(
    testStarterPool(),
    TEST_NATURE_IDS,
    zeroRandom(),
  );
  return createStarterPendingSnapshot({
    facts,
    contentVersion: CONTENT_VERSION,
    playerName: 'Player',
    starterRoll,
    savedAt: SAVED_AT,
  });
}

function buildCommitted(facts = testSaveFacts(), nickname: string | null = null) {
  const pending = buildPending(facts);
  const candidate = pending.starterRoll.candidates[0]!;
  return commitStarterChoice(pending, {
    candidate,
    speciesFacts: starterFacts(candidate.speciesId),
    nickname,
    rivalStarter: rollRivalStarter(
      testStarterPool(),
      candidate.speciesId,
      TEST_NATURE_IDS,
      zeroRandom(),
    ),
    instanceId: 'instance-1',
    savedAt: SAVED_AT,
    battleRules: { ivs: 31, evs: 0, startingFriendship: 70 },
  });
}

function issueCodes(snapshot: unknown, facts = testSaveFacts()): string[] {
  return validateSaveSnapshot(snapshot, facts).map((issue) => issue.code);
}

function withBox(snapshot: SaveSnapshotV1, instance: PokemonInstance) {
  return rechecksum({
    ...snapshot,
    boxes: { boxes: [{ id: 'box-1', name: 'Box 1', instances: [instance] }] },
  });
}

function ownedInstance(id: string, speciesId: string): PokemonInstance {
  return {
    id,
    nickname: null,
    speciesId,
    formKey: speciesId,
    level: 5,
    experience: 125,
    abilityId: 'ability-a',
    nature: 'adamant',
    gender: 'male',
    friendship: 70,
    currentHp: 21,
    status: 'none',
    moves: [{ moveId: 'move-e', currentPp: 25 }],
    heldItemId: null,
    evolutionCounters: { recoilDamage: 0, partySteps: 0 },
  };
}

const chainFacts = testSaveFacts({
  uniqueEvolutionRoutes: [
    { sourceSpeciesId: 'unique-a', targetSpeciesId: 'unique-b' },
  ],
});

describe('full save invariants', () => {
  it('accepts the starter-pending and committed canonical snapshots', () => {
    expect(validateSaveSnapshot(buildPending(), testSaveFacts())).toEqual([]);
    expect(validateSaveSnapshot(buildCommitted(), testSaveFacts())).toEqual([]);
  });

  it('refuses a checksum that does not match the body', () => {
    const snapshot = buildCommitted();
    const tampered = { ...snapshot, playtimeSeconds: 999 };
    expect(issueCodes(tampered)).toContain('SAVE-CHECKSUM-INVALID');
  });

  it('refuses a save missing an admitted DexRecord', () => {
    const snapshot = buildPending();
    const tampered = rechecksum({
      ...snapshot,
      dexRecords: snapshot.dexRecords.slice(1),
    });
    expect(issueCodes(tampered)).toContain('SAVE-DEX-MISSING');
  });

  it('refuses a save missing a unique slot', () => {
    const snapshot = buildPending();
    const tampered = rechecksum({
      ...snapshot,
      uniqueSlots: snapshot.uniqueSlots.slice(1),
    });
    expect(issueCodes(tampered)).toContain('SAVE-UNIQUE-SLOT-MISSING');
  });

  it('refuses a party larger than six', () => {
    const snapshot = buildCommitted();
    const instance = snapshot.party.instances[0]!;
    const seven = Array.from({ length: 7 }, (_, index) => ({
      ...instance,
      id: `instance-${index + 1}`,
    }));
    expect(
      issueCodes({ ...snapshot, party: { instances: seven } }),
    ).toContain('SAVE-SNAPSHOT-SCHEMA');
  });

  it('refuses duplicate instance ids across the party and boxes', () => {
    const snapshot = buildCommitted();
    const instance = snapshot.party.instances[0]!;
    const tampered = withBox(snapshot, instance);
    expect(issueCodes(tampered)).toContain('SAVE-INSTANCE-ID-DUPLICATE');
  });

  it('refuses an owned instance whose species is not registered as caught', () => {
    const snapshot = buildCommitted();
    const tampered = rechecksum({
      ...snapshot,
      dexRecords: snapshot.dexRecords.map((record) =>
        record.speciesId === 'species-a'
          ? { ...record, seen: false, caught: false }
          : record,
      ),
    });
    expect(issueCodes(tampered)).toContain('SAVE-DEX-OWNED-NOT-CAUGHT');
  });

  it('refuses a bag over a per-save item limit', () => {
    const snapshot = buildPending();
    const tampered = rechecksum({
      ...snapshot,
      bag: {
        items: [{ itemId: 'master-ball', quantity: 2 }],
        keyItems: [],
        tms: [],
      },
    });
    expect(issueCodes(tampered)).toContain('SAVE-ITEM-LIMIT');
  });

  it('refuses an unknown bag item', () => {
    const snapshot = buildPending();
    const tampered = rechecksum({
      ...snapshot,
      bag: {
        items: [{ itemId: 'missing-item', quantity: 1 }],
        keyItems: [],
        tms: [],
      },
    });
    expect(issueCodes(tampered)).toContain('SAVE-BAG-ITEM-UNKNOWN');
  });

  it('refuses a starter-pending save that already owns an instance or a rival', () => {
    const pending = buildPending();
    const withParty = rechecksum({
      ...pending,
      party: { instances: [ownedInstance('instance-1', 'species-a')] },
    });
    expect(issueCodes(withParty)).toContain('SAVE-STARTER-PENDING-INSTANCES');
    const withRival = rechecksum({
      ...pending,
      rivalStarter: {
        speciesId: 'species-b',
        formKey: 'species-b',
        abilityId: 'ability-a',
        nature: 'adamant',
        gender: 'male',
        level: 5,
      },
    });
    expect(issueCodes(withRival)).toContain('SAVE-STARTER-RIVAL-BEFORE-CHOICE');
  });

  it('refuses a rival that mirrors the chosen starter', () => {
    const snapshot = buildCommitted();
    const tampered = rechecksum({
      ...snapshot,
      rivalStarter: {
        ...snapshot.rivalStarter!,
        speciesId: 'species-a',
        formKey: 'species-a',
      },
    });
    expect(issueCodes(tampered)).toContain('SAVE-STARTER-RIVAL-MIRROR');
  });

  it('refuses a chosen starter that was not one of the six rolled', () => {
    const snapshot = buildCommitted();
    const tampered = rechecksum({
      ...snapshot,
      chosenStarter: { instanceId: 'instance-1', speciesId: 'species-g' },
    });
    expect(issueCodes(tampered)).toContain('SAVE-STARTER-CHOSEN-NOT-ROLLED');
  });

  it('refuses a rolled starter outside the configured starter selection', () => {
    const snapshot = buildPending();
    const tampered = rechecksum({
      ...snapshot,
      starterRoll: {
        candidates: snapshot.starterRoll.candidates.map((candidate, index) =>
          index === 0
            ? {
                ...candidate,
                speciesId: 'unique-a',
                formKey: 'unique-a',
              }
            : candidate,
        ),
      },
    });
    expect(issueCodes(tampered)).toContain('SAVE-STARTER-OUTSIDE-POOL');
  });

  it('refuses a rolled starter that uses a non-default form', () => {
    const facts = testSaveFacts();
    const snapshot = buildPending(facts);
    const tampered = rechecksum({
      ...snapshot,
      starterRoll: {
        candidates: snapshot.starterRoll.candidates.map((candidate, index) =>
          index === 0 ? { ...candidate, formKey: 'unique-a' } : candidate,
        ),
      },
    });
    const codes = issueCodes(tampered, facts);
    expect(codes).toContain('SAVE-STARTER-FORM-SPECIES');
  });
});

describe('#43 unique-slot evolution chains', () => {
  function withChainOwner(
    snapshot: SaveSnapshotV1,
    slots: SaveSnapshotV1['uniqueSlots'],
  ): SaveSnapshotV1 {
    const withInstance = withBox(snapshot, ownedInstance('owner-1', 'unique-b'));
    return rechecksum({
      ...withInstance,
      uniqueSlots: slots,
      dexRecords: withInstance.dexRecords.map((record) =>
        record.speciesId === 'unique-b'
          ? { ...record, seen: true, caught: true }
          : record,
      ),
    });
  }

  it('accepts a descendant owner when every unique species on the chain shares it', () => {
    const snapshot = buildCommitted();
    const valid = withChainOwner(snapshot, [
      { speciesId: 'unique-a', state: 'acquired', ownerInstanceId: 'owner-1' },
      { speciesId: 'unique-b', state: 'acquired', ownerInstanceId: 'owner-1' },
    ]);
    expect(issueCodes(valid, chainFacts)).toEqual([]);
  });

  it('refuses a descendant owner when the target slot is still unacquired', () => {
    const snapshot = buildCommitted();
    const invalid = withChainOwner(snapshot, [
      { speciesId: 'unique-a', state: 'acquired', ownerInstanceId: 'owner-1' },
      { speciesId: 'unique-b', state: 'unacquired' },
    ]);
    const codes = issueCodes(invalid, chainFacts);
    expect(codes).toContain('SAVE-UNIQUE-SLOT-OWNER-SPECIES');
    expect(codes).toContain('SAVE-UNIQUE-SLOT-UNACQUIRED-OWNED');
  });

  it('refuses a descendant owner without the accepted evolution route', () => {
    const snapshot = buildCommitted();
    const invalid = withChainOwner(snapshot, [
      { speciesId: 'unique-a', state: 'acquired', ownerInstanceId: 'owner-1' },
      { speciesId: 'unique-b', state: 'acquired', ownerInstanceId: 'owner-1' },
    ]);
    // Without the unique->unique route, only same-species ownership is allowed.
    expect(issueCodes(invalid)).toContain('SAVE-UNIQUE-SLOT-OWNER-SPECIES');
  });

  it('refuses an acquired slot whose owner is missing', () => {
    const snapshot = buildCommitted();
    const invalid = rechecksum({
      ...snapshot,
      uniqueSlots: snapshot.uniqueSlots.map((slot) =>
        slot.speciesId === 'unique-a'
          ? { speciesId: 'unique-a', state: 'acquired', ownerInstanceId: 'ghost' }
          : slot,
      ),
    });
    expect(issueCodes(invalid)).toContain('SAVE-UNIQUE-SLOT-OWNER-MISSING');
  });

  it('refuses two owned instances of one unique species', () => {
    const snapshot = buildCommitted();
    const withOwner = withBox(snapshot, ownedInstance('owner-1', 'unique-b'));
    const invalid = rechecksum({
      ...withOwner,
      boxes: {
        boxes: [
          {
            id: 'box-1',
            name: 'Box 1',
            instances: [
              ownedInstance('owner-1', 'unique-b'),
              ownedInstance('owner-2', 'unique-b'),
            ],
          },
        ],
      },
      uniqueSlots: snapshot.uniqueSlots.map((slot) =>
        slot.speciesId === 'unique-b'
          ? { speciesId: 'unique-b', state: 'acquired', ownerInstanceId: 'owner-1' }
          : slot,
      ),
    });
    const codes = issueCodes(invalid);
    expect(codes).toContain('SAVE-UNIQUE-SLOT-EXTRA-INSTANCE');
  });
});
