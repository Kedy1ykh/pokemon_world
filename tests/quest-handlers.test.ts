import { describe, expect, it } from 'vitest';
import {
  conditionFactsFromSave,
  runQuestHandler,
  type QuestHandlerDeclaration,
  type QuestHandlerImplementationRegistry,
  type QuestHandlerInvocation,
} from '@pokeworld/core';
import { testCommittedSnapshot } from './support/snapshots';

const declarations: readonly QuestHandlerDeclaration[] = [
  {
    id: 'world.test-writer',
    scope: 'world',
    milestone: 'M1',
    allowedFlagWrites: ['world.test.allowed'],
    allowedEffectKinds: ['setFlag'],
  },
  {
    id: 'side.quest.test.trial',
    scope: 'side.quest.test',
    milestone: 'M1',
    allowedFlagWrites: ['side.quest.test.marker'],
    allowedEffectKinds: ['setFlag', 'grantItem'],
  },
];

function invocation(
  handlerId: string,
  ownerQuestId: string | null = null,
): QuestHandlerInvocation {
  const snapshot = testCommittedSnapshot();
  return {
    handlerId,
    ownerQuestId,
    snapshot,
    facts: conditionFactsFromSave(snapshot),
  };
}

describe('quest handler dispatcher', () => {
  it('returns declared effects from a scoped, registered implementation', () => {
    const implementations: QuestHandlerImplementationRegistry = {
      'world.test-writer': () => [
        { setFlag: 'world.test.allowed' },
        { setFlag: 'world.test.allowed' },
      ],
      'side.quest.test.trial': () => [
        { setFlag: 'side.quest.test.marker' },
        { grantItem: { itemId: 'potion', quantity: 1 } },
      ],
    };
    expect(
      runQuestHandler(invocation('world.test-writer'), implementations, declarations),
    ).toEqual({
      ok: true,
      handlerId: 'world.test-writer',
      effects: [
        { setFlag: 'world.test.allowed' },
        { setFlag: 'world.test.allowed' },
      ],
    });
    expect(
      runQuestHandler(
        invocation('side.quest.test.trial', 'side.quest.test'),
        implementations,
        declarations,
      ),
    ).toMatchObject({
      ok: true,
      effects: [
        { setFlag: 'side.quest.test.marker' },
        { grantItem: { itemId: 'potion', quantity: 1 } },
      ],
    });
  });

  it('refuses unknown, unimplemented, and wrong-scope handlers', () => {
    expect(
      runQuestHandler(
        invocation('world.missing'),
        {},
        declarations,
      ),
    ).toMatchObject({ ok: false, reason: 'handler-unregistered' });
    expect(
      runQuestHandler(
        invocation('world.test-writer'),
        {},
        declarations,
      ),
    ).toMatchObject({ ok: false, reason: 'handler-unimplemented' });
    const implementations: QuestHandlerImplementationRegistry = {
      'side.quest.test.trial': () => [],
    };
    expect(
      runQuestHandler(
        invocation('side.quest.test.trial', 'side.other'),
        implementations,
        declarations,
      ),
    ).toMatchObject({ ok: false, reason: 'scope-mismatch' });
  });

  it('refuses undeclared effect kinds and undeclared flag writes', () => {
    const implementations: QuestHandlerImplementationRegistry = {
      'world.test-writer': () => [
        { setFlag: 'world.test.allowed' },
        { setFlag: 'world.test.undeclared' },
      ],
    };
    expect(
      runQuestHandler(
        invocation('world.test-writer'),
        implementations,
        declarations,
      ),
    ).toEqual({
      ok: false,
      handlerId: 'world.test-writer',
      reason: 'undeclared-flag-write',
      detail:
        'Handler "world.test-writer" writes undeclared flag "world.test.undeclared".',
      effectIndex: 1,
    });

    const wrongKind: QuestHandlerImplementationRegistry = {
      'world.test-writer': () => [
        { grantMoney: 50 },
      ],
    };
    expect(
      runQuestHandler(
        invocation('world.test-writer'),
        wrongKind,
        declarations,
      ),
    ).toMatchObject({
      ok: false,
      reason: 'undeclared-effect',
      effectIndex: 0,
    });
  });
});
