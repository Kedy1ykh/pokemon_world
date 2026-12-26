import { describe, expect, it } from 'vitest';
import {
  acquire,
  commitStarterChoice,
  computeSaveChecksum,
  consumeBall,
  createStarterPendingSnapshot,
  markSpeciesSeen,
  saveSnapshotBodyV2Schema,
  validateSaveSnapshot,
  type BagState,
  type GameContent,
  type NewPokemonInstance,
  type ProgressionContent,
  type ProgressionFormFacts,
  type SaveContentFacts,
  type StarterRoll,
} from '@pokeworld/core';
import {
  GAME_MOVE_PP,
  gameInstance,
  gameSnapshot,
  testGameContent,
  extendGameContent,
} from './support/game-content';

function bag(
  items: readonly { readonly itemId: string; readonly quantity: number }[],
): BagState {
  return { items: [...items], keyItems: [], tms: [] };
}

function draft(
  overrides: Partial<NewPokemonInstance> & { readonly id: string },
): NewPokemonInstance {
  return {
    speciesId: 'species-d',
    level: 6,
    abilityId: 'ability-a',
    nature: 'adamant',
    gender: 'male',
    ...overrides,
  } as NewPokemonInstance;
}

function assertValid(content: GameContent, snapshot: unknown) {
  expect(validateSaveSnapshot(snapshot, content.save)).toEqual([]);
}

function uniqueAFormContent(): GameContent {
  const base = testGameContent();
  const alt: ProgressionFormFacts = {
    ...base.progression.forms['unique-a']!,
    key: 'unique-a-alt',
    label: 'Unique A Alt',
    kind: 'regional',
    variantFlag: true,
  };
  return extendGameContent(base, {
    forms: [alt],
    formsBySpecies: { 'unique-a': ['unique-a', 'unique-a-alt'] },
    variantFlagFormKeys: ['unique-a-alt'],
  });
}

describe('one acquisition operation for capture and gift', () => {
  it('commits a caught instance, its Dex record, placement, and the consumed ball', () => {
    const content = testGameContent();
    const starter = gameInstance(content, {
      id: 'starter',
      speciesId: 'species-a',
      level: 5,
    });
    const base = gameSnapshot({
      party: [starter],
      bag: bag([
        { itemId: 'poke-ball', quantity: 2 },
        { itemId: 'potion', quantity: 1 },
      ]),
    });
    const consumed = consumeBall(base, 'poke-ball');
    expect(consumed.ok).toBe(true);
    if (!consumed.ok) return;
    // The engine's ball-thrown event removed one ball; the acquisition commit
    // carries that same Bag into the single save snapshot.
    const result = acquire(
      consumed.snapshot,
      {
        kind: 'capture',
        instance: draft({
          id: 'captured-1',
          currentHp: 12,
          moves: [{ moveId: 'move-a', currentPp: 5 }],
        }),
      },
      content,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.acquired).toMatchObject({
      method: 'capture',
      instanceId: 'captured-1',
      speciesId: 'species-d',
      formKey: 'species-d',
      pokedexSeenAdded: true,
      pokedexCaughtAdded: true,
      variantFlagsAdded: [],
      uniqueSlotFilled: false,
      uniqueSpeciesId: null,
      placed: 'party',
    });
    const captured = result.snapshot.party.instances.at(-1)!;
    expect(captured).toMatchObject({
      id: 'captured-1',
      nickname: null,
      speciesId: 'species-d',
      formKey: 'species-d',
      level: 6,
      experience: 216,
      abilityId: 'ability-a',
      nature: 'adamant',
      gender: 'male',
      friendship: 70,
      currentHp: 12,
      status: 'none',
      moves: [{ moveId: 'move-a', currentPp: 5 }],
      heldItemId: null,
      evolutionCounters: { recoilDamage: 0, partySteps: 0 },
    });
    expect(result.snapshot.bag).toEqual(
      bag([
        { itemId: 'poke-ball', quantity: 1 },
        { itemId: 'potion', quantity: 1 },
      ]),
    );
    expect(
      result.snapshot.dexRecords.find(
        (record) => record.speciesId === 'species-d',
      ),
    ).toMatchObject({ seen: true, caught: true, obtainedVariantFlags: [] });
    assertValid(content, result.snapshot);
  });

  it('sends a full-party catch to Storage', () => {
    const content = testGameContent();
    const party = (
      ['species-a', 'species-b', 'species-c', 'species-d', 'species-e', 'species-f'] as const
    ).map((speciesId, index) =>
      gameInstance(content, {
        id: `member-${index + 1}`,
        speciesId,
        level: 5,
      }),
    );
    const base = gameSnapshot({
      party,
      bag: bag([{ itemId: 'poke-ball', quantity: 1 }]),
    });
    const result = acquire(
      base,
      {
        kind: 'capture',
        instance: draft({ id: 'stored-catch', speciesId: 'species-g', level: 5 }),
      },
      content,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.acquired).toMatchObject({
      placed: 'storage',
      storageBoxId: 'box-1',
    });
    expect(result.snapshot.party.instances).toHaveLength(6);
    expect(result.snapshot.boxes.boxes[0]).toMatchObject({
      id: 'box-1',
      name: 'Box 1',
    });
    expect(
      result.snapshot.boxes.boxes[0]!.instances.map((instance) => instance.id),
    ).toEqual(['stored-catch']);
    assertValid(content, result.snapshot);
  });

  it('uses the canonical level-up moves when a gift omits moves', () => {
    const content = testGameContent();
    const base = gameSnapshot({ party: [] });
    const result = acquire(
      base,
      {
        kind: 'gift',
        instance: draft({
          id: 'gift-1',
          speciesId: 'species-c',
          level: 7,
        }),
      },
      content,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.snapshot.party.instances[0]!.moves).toEqual([
      { moveId: 'move-f', currentPp: GAME_MOVE_PP['move-f'] },
      { moveId: 'move-g', currentPp: GAME_MOVE_PP['move-g'] },
      { moveId: 'move-c', currentPp: GAME_MOVE_PP['move-c'] },
      { moveId: 'move-d', currentPp: GAME_MOVE_PP['move-d'] },
    ]);
    assertValid(content, result.snapshot);
  });

  it('commits caller quest, flag, and completion state in the same snapshot', () => {
    const content = testGameContent();
    const base = gameSnapshot({ party: [] });
    const result = acquire(
      base,
      {
        kind: 'gift',
        instance: draft({ id: 'gift-1', speciesId: 'species-c', level: 5 }),
        questUpdates: {
          'side.test': { status: 'active', beatId: 'one' },
        },
        flags: ['side.test.started'],
        completionMarks: ['renewed-bargain'],
      },
      content,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.snapshot.quests).toEqual({
      'side.test': { status: 'active', beatId: 'one' },
    });
    expect(result.snapshot.flags).toEqual(['side.test.started']);
    expect(result.snapshot.completion.marks).toEqual(['renewed-bargain']);
    expect(result.snapshot.party.instances[0]!.id).toBe('gift-1');
    assertValid(content, result.snapshot);
  });

  it('reports negative inputs with intended reasons and changes nothing', () => {
    const content = testGameContent();
    const base = gameSnapshot({
      party: [gameInstance(content, { id: 'starter', speciesId: 'species-a' })],
      bag: bag([{ itemId: 'poke-ball', quantity: 1 }]),
    });
    const cases: Array<{
      readonly request: Parameters<typeof acquire>[1];
      readonly reason: string;
    }> = [
      {
        request: { kind: 'gift', instance: draft({ id: 'x', speciesId: 'nope' }) },
        reason: 'unknown-species',
      },
      {
        request: {
          kind: 'gift',
          instance: draft({ id: 'x', speciesId: 'species-d', formKey: 'species-a' }),
        },
        reason: 'form-species-mismatch',
      },
      {
        request: {
          kind: 'gift',
          instance: draft({ id: 'x', abilityId: 'ability-z' }),
        },
        reason: 'unknown-ability',
      },
      {
        request: {
          kind: 'gift',
          instance: draft({ id: 'x', nature: 'not-a-nature' }),
        },
        reason: 'unknown-nature',
      },
      {
        request: {
          kind: 'gift',
          instance: draft({
            id: 'x',
            moves: [{ moveId: 'not-a-move' }],
          }),
        },
        reason: 'unknown-move',
      },
      {
        request: {
          kind: 'gift',
          instance: draft({ id: 'starter' }),
        },
        reason: 'instance-id-exists',
      },
      {
        request: {
          kind: 'gift',
          instance: draft({ id: 'x' }),
          flags: ['not-a-flag'],
        },
        reason: 'invalid-flag',
      },
      {
        request: {
          kind: 'gift',
          instance: draft({ id: 'x' }),
          questUpdates: { 'side.test': { status: 'complete', beatId: 'one' } },
          completionMarks: ['not-a-mark' as never],
        },
        reason: 'invalid-completion-mark',
      },
    ];
    for (const testCase of cases) {
      const result = acquire(base, testCase.request, content);
      expect(result).toMatchObject({ ok: false, reason: testCase.reason });
    }
    expect(base.party.instances).toHaveLength(1);
  });

  it('sets the Pokédex completion mark on the 1,025th caught species', () => {
    const targetId = 'sp-1025';
    const speciesIds = Array.from(
      { length: 1025 },
      (_, index) => `sp-${index + 1}`,
    );
    const facts: SaveContentFacts = {
      species: speciesIds.map((id) => ({
        id,
        defaultFormKey: id,
        formKeys: [id],
      })),
      forms: speciesIds.map((id) => ({
        key: id,
        speciesId: id,
        kind: 'default' as const,
      })),
      abilityIds: ['ability-a'],
      natureIds: ['adamant'],
      moveIds: ['move-a'],
      itemIds: ['poke-ball'],
      uniqueSpeciesIds: [],
      variantFlagFormKeys: [],
      perSaveAlternatives: [],
      uniqueEvolutionRoutes: [],
      itemLimits: [],
      mapSiteIds: [],
      starterPoolSpeciesIds: speciesIds.slice(0, 6),
    };
    const roll: StarterRoll = {
      candidates: speciesIds.slice(0, 6).map((id) => ({
        speciesId: id,
        formKey: id,
        abilityId: 'ability-a',
        nature: 'adamant',
        gender: 'male' as const,
      })),
    };
    const pending = createStarterPendingSnapshot({
      facts,
      contentVersion: `sha256-${'c'.repeat(64)}`,
      playerName: 'Player',
      starterRoll: roll,
      savedAt: '2026-01-01T00:00:00.000Z',
    });
    const committed = commitStarterChoice(pending, {
      candidate: roll.candidates[0]!,
      speciesFacts: {
        speciesId: 'sp-1',
        formKey: 'sp-1',
        standardAbilityIds: ['ability-a'],
        growthRate: 'medium-fast',
        baseStats: { hp: 45, atk: 49, def: 49, spa: 65, spd: 65, spe: 45 },
        genderRatio: null,
        learnsetEntries: [],
        movePpById: {},
      },
      nickname: null,
      rivalStarter: { ...roll.candidates[1]!, level: 5 },
      instanceId: 'starter-1',
      savedAt: '2026-01-01T00:00:00.000Z',
      battleRules: { ivs: 31, evs: 0, startingFriendship: 70 },
    });
    const dexRecords = committed.dexRecords.map((record) =>
      record.speciesId === targetId
        ? record
        : { ...record, seen: true, caught: true },
    );
    const { checksum: _checksum, ...rest } = committed;
    const body = saveSnapshotBodyV2Schema.parse({ ...rest, dexRecords });
    const snapshot = { ...body, checksum: computeSaveChecksum(body) };
    expect(validateSaveSnapshot(snapshot, facts)).toEqual([]);
    expect(snapshot.completion.marks).toEqual([]);

    const base = testGameContent();
    const progression: ProgressionContent = {
      species: {
        [targetId]: {
          id: targetId,
          name: 'Last Species',
          growthRate: 'medium-fast',
          baseExperience: 100,
          baseFriendship: 70,
          defaultFormKey: targetId,
          formKeys: [targetId],
        },
      },
      forms: {
        [targetId]: {
          key: targetId,
          speciesId: targetId,
          label: 'Last Species',
          types: ['normal'],
          baseStats: base.progression.forms['species-a']!.baseStats,
          abilitySlots: [
            { slot: 1, abilityId: 'ability-a', hidden: false },
          ],
          learnsetEntries: [
            { moveId: 'move-a', methods: { 'level-up': 1 } },
          ],
          kind: 'default',
          variantFlag: false,
          battleBaseFormKey: null,
        },
      },
      natures: { adamant: base.progression.natures['adamant']! },
      moves: { 'move-a': base.progression.moves['move-a']! },
      evolutionOutcomes: [],
      rules: base.progression.rules,
    };
    const result = acquire(
      snapshot,
      {
        kind: 'gift',
        instance: {
          id: 'last-species',
          speciesId: targetId,
          level: 5,
          abilityId: 'ability-a',
          nature: 'adamant',
          gender: 'male',
        },
      },
      { save: facts, progression },
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.acquired).toMatchObject({
      pokedexSeenAdded: true,
      pokedexCaughtAdded: true,
    });
    expect(result.snapshot.completion.marks).toEqual(['pokedex-complete']);
    expect(validateSaveSnapshot(result.snapshot, facts)).toEqual([]);
  });
});

describe('unique-slot acquisition invariants', () => {
  it('consumes balls on failed attempts, leaves no pending state, and stays retryable', () => {
    const content = testGameContent();
    const base = gameSnapshot({
      party: [gameInstance(content, { id: 'starter', speciesId: 'species-a' })],
      bag: bag([
        { itemId: 'poke-ball', quantity: 1 },
        { itemId: 'master-ball', quantity: 1 },
      ]),
    });
    const thrown = consumeBall(base, 'poke-ball');
    expect(thrown.ok).toBe(true);
    if (!thrown.ok) return;
    const failed = markSpeciesSeen(thrown.snapshot, 'unique-a');
    expect(failed.party.instances).toEqual(base.party.instances);
    expect(failed.uniqueSlots).toEqual(base.uniqueSlots);
    expect(
      failed.dexRecords.find((record) => record.speciesId === 'unique-a'),
    ).toMatchObject({ seen: true, caught: false });
    expect(
      failed.boxes.boxes.flatMap((box) => box.instances),
    ).toEqual([]);
    expect(
      failed.uniqueSlots.find((slot) => slot.speciesId === 'unique-a')?.state,
    ).toBe('unacquired');
    expect(Object.keys(failed)).toEqual(Object.keys(base));

    const retryBall = consumeBall(failed, 'master-ball');
    expect(retryBall.ok).toBe(true);
    if (!retryBall.ok) return;
    const retried = acquire(
      retryBall.snapshot,
      {
        kind: 'capture',
        instance: draft({
          id: 'unique-a-1',
          speciesId: 'unique-a',
          level: 10,
          gender: 'genderless',
        }),
      },
      content,
    );
    expect(retried.ok).toBe(true);
    if (!retried.ok) return;
    expect(retried.acquired.uniqueSlotFilled).toBe(true);
    expect(retried.acquired.uniqueSpeciesId).toBe('unique-a');
    expect(
      retried.snapshot.uniqueSlots.find(
        (slot) => slot.speciesId === 'unique-a',
      ),
    ).toEqual({
      speciesId: 'unique-a',
      state: 'acquired',
      ownerInstanceId: 'unique-a-1',
    });
    assertValid(content, retried.snapshot);
  });

  it('shares the species-level slot across forms and refuses a second acquisition', () => {
    const content = uniqueAFormContent();
    const base = gameSnapshot({
      party: [],
      bag: bag([{ itemId: 'master-ball', quantity: 1 }]),
    });
    const first = acquire(
      base,
      {
        kind: 'capture',
        instance: draft({
          id: 'unique-form',
          speciesId: 'unique-a',
          formKey: 'unique-a-alt',
          level: 10,
          gender: 'genderless',
        }),
      },
      content,
    );
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.acquired).toMatchObject({
      formKey: 'unique-a-alt',
      uniqueSlotFilled: true,
      uniqueSpeciesId: 'unique-a',
      variantFlagsAdded: ['unique-a-alt'],
    });
    expect(
      first.snapshot.uniqueSlots.filter(
        (slot) => slot.speciesId.startsWith('unique-a'),
      ),
    ).toEqual([
      {
        speciesId: 'unique-a',
        state: 'acquired',
        ownerInstanceId: 'unique-form',
      },
    ]);
    expect(
      first.snapshot.dexRecords.find(
        (record) => record.speciesId === 'unique-a',
      )?.obtainedVariantFlags,
    ).toEqual(['unique-a-alt']);
    assertValid(content, first.snapshot);

    const second = acquire(
      first.snapshot,
      {
        kind: 'capture',
        instance: draft({
          id: 'unique-form-2',
          speciesId: 'unique-a',
          level: 10,
          gender: 'genderless',
        }),
      },
      content,
    );
    expect(second).toMatchObject({ ok: false, reason: 'unique-slot-filled' });
  });

  it('commits a capture of a unique species and the acquisition never returns to unacquired', () => {
    const content = testGameContent();
    const base = gameSnapshot({
      party: [],
      bag: bag([{ itemId: 'master-ball', quantity: 1 }]),
    });
    const result = acquire(
      base,
      {
        kind: 'capture',
        instance: draft({
          id: 'unique-a-1',
          speciesId: 'unique-a',
          level: 10,
          gender: 'genderless',
        }),
      },
      content,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(
      result.snapshot.uniqueSlots.find((slot) => slot.speciesId === 'unique-a'),
    ).toMatchObject({ state: 'acquired', ownerInstanceId: 'unique-a-1' });
    const again = acquire(
      result.snapshot,
      {
        kind: 'gift',
        instance: draft({
          id: 'unique-a-2',
          speciesId: 'unique-a',
          level: 10,
          gender: 'genderless',
        }),
      },
      content,
    );
    expect(again).toMatchObject({ ok: false, reason: 'unique-slot-filled' });
  });
});

describe('evolution acquisition', () => {
  const outcomeAtoB = 'evo-species-a-species-b';

  it('evolves the same instance and updates species, Dex, and stats in one snapshot', () => {
    const content = testGameContent();
    const member = gameInstance(content, {
      id: 'member',
      speciesId: 'species-a',
      level: 6,
      nickname: 'Mochi',
      currentHp: 15,
      moves: [
        { moveId: 'move-a', currentPp: 11 },
        { moveId: 'move-b', currentPp: 22 },
      ],
    });
    const base = gameSnapshot({ party: [member] });
    const result = acquire(
      base,
      { kind: 'evolution', instanceId: 'member', outcomeId: outcomeAtoB },
      content,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.acquired).toMatchObject({
      method: 'evolution',
      instanceId: 'member',
      speciesId: 'species-b',
      formKey: 'species-b',
      previousSpeciesId: 'species-a',
      previousFormKey: 'species-a',
      pokedexSeenAdded: true,
      pokedexCaughtAdded: true,
      uniqueSlotFilled: false,
      placed: 'in-place',
    });
    expect(result.snapshot.party.instances).toHaveLength(1);
    const evolved = result.snapshot.party.instances[0]!;
    expect(evolved).toMatchObject({
      id: 'member',
      nickname: 'Mochi',
      speciesId: 'species-b',
      formKey: 'species-b',
      level: 6,
      currentHp: 17,
      moves: member.moves,
    });
    expect(
      result.snapshot.dexRecords.find(
        (record) => record.speciesId === 'species-a',
      )?.caught,
    ).toBe(true);
    expect(
      result.snapshot.dexRecords.find(
        (record) => record.speciesId === 'species-b',
      ),
    ).toMatchObject({ seen: true, caught: true });
    assertValid(content, result.snapshot);
  });

  it('refuses an evolution into an already-filled unique slot with no state change', () => {
    const baseContent = testGameContent();
    const outcome = {
      id: 'evo-a-unique-b',
      sourceFormKey: 'species-a',
      targetFormKey: 'unique-b',
      method: 'level-up' as const,
      conditions: [{ kind: 'level' as const, level: 6 }],
      cancellable: true as const,
      uniqueSlotRule: 'fills-if-free' as const,
      designText: 'level up at level 6 into Unique B',
    };
    const content = extendGameContent(baseContent, {
      evolutionOutcomes: [...baseContent.progression.evolutionOutcomes, outcome],
    });
    const evolving = gameInstance(content, {
      id: 'evolving',
      speciesId: 'species-a',
      level: 6,
    });
    const ownedUnique = gameInstance(content, {
      id: 'owned-unique',
      speciesId: 'unique-b',
      level: 6,
    });
    const base = gameSnapshot({
      party: [evolving],
      boxes: [[ownedUnique]],
    });
    const result = acquire(
      base,
      { kind: 'evolution', instanceId: 'evolving', outcomeId: outcome.id },
      content,
    );
    expect(result).toMatchObject({ ok: false, reason: 'unique-slot-filled' });
    expect(base.party.instances[0]!.speciesId).toBe('species-a');
  });

  it('fills the target unique slot with the same owner instance across an evolution chain', () => {
    const content = testGameContent();
    const unique = gameInstance(content, {
      id: 'unique-a-1',
      speciesId: 'unique-a',
      level: 20,
      gender: 'genderless',
    });
    const base = gameSnapshot({ party: [unique] });
    expect(
      base.uniqueSlots.find((slot) => slot.speciesId === 'unique-a'),
    ).toMatchObject({ state: 'acquired', ownerInstanceId: 'unique-a-1' });
    expect(
      base.uniqueSlots.find((slot) => slot.speciesId === 'unique-b')?.state,
    ).toBe('unacquired');

    const result = acquire(
      base,
      {
        kind: 'evolution',
        instanceId: 'unique-a-1',
        outcomeId: 'evo-unique-a-unique-b',
      },
      content,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.acquired).toMatchObject({
      instanceId: 'unique-a-1',
      speciesId: 'unique-b',
      previousSpeciesId: 'unique-a',
      uniqueSlotFilled: true,
      uniqueSpeciesId: 'unique-b',
    });
    expect(
      result.snapshot.uniqueSlots.find((slot) => slot.speciesId === 'unique-a'),
    ).toEqual({
      speciesId: 'unique-a',
      state: 'acquired',
      ownerInstanceId: 'unique-a-1',
    });
    expect(
      result.snapshot.uniqueSlots.find((slot) => slot.speciesId === 'unique-b'),
    ).toEqual({
      speciesId: 'unique-b',
      state: 'acquired',
      ownerInstanceId: 'unique-a-1',
    });
    expect(result.snapshot.party.instances).toHaveLength(1);
    expect(result.snapshot.party.instances[0]!.id).toBe('unique-a-1');
    expect(result.snapshot.party.instances[0]!.speciesId).toBe('unique-b');
    assertValid(content, result.snapshot);

    const reacquire = acquire(
      result.snapshot,
      {
        kind: 'gift',
        instance: draft({
          id: 'unique-a-2',
          speciesId: 'unique-a',
          level: 10,
          gender: 'genderless',
        }),
      },
      content,
    );
    expect(reacquire).toMatchObject({ ok: false, reason: 'unique-slot-filled' });
  });

  it('refuses an evolution into the other per-save form branch', () => {
    const baseContent = testGameContent();
    const defaultForm = baseContent.progression.forms['species-a']!;
    const alternative: ProgressionFormFacts = {
      ...defaultForm,
      key: 'species-a-alt',
      label: 'Species A Alt',
      kind: 'regional',
      variantFlag: true,
    };
    const content = extendGameContent(baseContent, {
      forms: [alternative],
      formsBySpecies: { 'species-a': ['species-a', 'species-a-alt'] },
      perSaveAlternatives: [
        {
          baseFormKey: 'species-a',
          alternativeFormKey: 'species-a-alt',
        },
      ],
      variantFlagFormKeys: ['species-a-alt'],
      evolutionOutcomes: [
        {
          id: 'evo-e-a-alt',
          sourceFormKey: 'species-e',
          targetFormKey: 'species-a-alt',
          method: 'level-up',
          conditions: [{ kind: 'level', level: 6 }],
          cancellable: true,
          designText: 'level up at level 6',
        },
      ],
    });
    const evolving = gameInstance(content, {
      id: 'evolving',
      speciesId: 'species-e',
      level: 6,
    });
    const baseOwned = gameInstance(content, {
      id: 'base-owned',
      speciesId: 'species-a',
      level: 6,
    });
    const base = gameSnapshot({ party: [evolving, baseOwned] });
    const result = acquire(
      base,
      { kind: 'evolution', instanceId: 'evolving', outcomeId: 'evo-e-a-alt' },
      content,
    );
    expect(result).toMatchObject({ ok: false, reason: 'form-alternative-taken' });
    expect(base.party.instances[0]!.speciesId).toBe('species-e');
  });

  it('rejects unknown, mismatched, and malformed evolution requests', () => {
    const content = testGameContent();
    const member = gameInstance(content, {
      id: 'member',
      speciesId: 'species-a',
      level: 6,
    });
    const base = gameSnapshot({ party: [member] });
    expect(
      acquire(
        base,
        { kind: 'evolution', instanceId: 'missing', outcomeId: outcomeAtoB },
        content,
      ),
    ).toMatchObject({ ok: false, reason: 'unknown-instance' });
    expect(
      acquire(
        base,
        { kind: 'evolution', instanceId: 'member', outcomeId: 'missing' },
        content,
      ),
    ).toMatchObject({ ok: false, reason: 'unknown-outcome' });
    expect(
      acquire(
        base,
        {
          kind: 'evolution',
          instanceId: 'member',
          outcomeId: 'evo-species-b-species-d',
        },
        content,
      ),
    ).toMatchObject({ ok: false, reason: 'outcome-source-mismatch' });
  });

  it('consumes the evolution item only when a use-item evolution commits', () => {
    const baseContent = testGameContent();
    const content: GameContent = {
      save: {
        ...baseContent.save,
        itemIds: [...baseContent.save.itemIds, 'fire-stone'],
      },
      progression: {
        ...baseContent.progression,
        evolutionOutcomes: [
          {
            id: 'evo-item-a-b',
            sourceFormKey: 'species-a',
            targetFormKey: 'species-b',
            method: 'use-item',
            conditions: [],
            itemUse: { itemId: 'fire-stone', consumed: true },
            cancellable: true,
            designText: 'use a Fire Stone',
          },
        ],
      },
    };
    const member = gameInstance(content, {
      id: 'member',
      speciesId: 'species-a',
      level: 6,
    });
    const base = gameSnapshot({
      party: [member],
      bag: bag([{ itemId: 'fire-stone', quantity: 2 }]),
    });
    const evolved = acquire(
      base,
      { kind: 'evolution', instanceId: 'member', outcomeId: 'evo-item-a-b' },
      content,
    );
    expect(evolved.ok).toBe(true);
    if (!evolved.ok) return;
    expect(evolved.snapshot.party.instances[0]!.speciesId).toBe('species-b');
    expect(evolved.snapshot.bag.items).toEqual([
      { itemId: 'fire-stone', quantity: 1 },
    ]);
    assertValid(content, evolved.snapshot);

    const missing = acquire(
      gameSnapshot({ party: [member] }),
      { kind: 'evolution', instanceId: 'member', outcomeId: 'evo-item-a-b' },
      content,
    );
    expect(missing).toMatchObject({ ok: false, reason: 'item-not-found' });
  });

  it('spends the full 999-coin cost of the Gholdengo evolution', () => {
    const baseContent = testGameContent();
    const content: GameContent = {
      save: {
        ...baseContent.save,
        itemIds: [...baseContent.save.itemIds, 'gimmighoul-coin'],
      },
      progression: {
        ...baseContent.progression,
        evolutionOutcomes: [
          {
            id: 'evo-coin-a-b',
            sourceFormKey: 'species-a',
            targetFormKey: 'species-b',
            method: 'use-item',
            conditions: [
              { kind: 'coins', itemId: 'gimmighoul-coin', minimum: 999 },
            ],
            itemUse: { itemId: 'gimmighoul-coin', consumed: true },
            cancellable: true,
            designText: 'use 999 coins',
          },
        ],
      },
    };
    const member = gameInstance(content, {
      id: 'member',
      speciesId: 'species-a',
      level: 6,
    });
    const base = gameSnapshot({
      party: [member],
      bag: bag([{ itemId: 'gimmighoul-coin', quantity: 999 }]),
    });
    const result = acquire(
      base,
      { kind: 'evolution', instanceId: 'member', outcomeId: 'evo-coin-a-b' },
      content,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.snapshot.bag.items).toEqual([]);
    expect(result.snapshot.party.instances[0]!.speciesId).toBe('species-b');
  });

  it('adds Shedinja beside the Ninjask evolution when a slot and a Poké Ball are free', () => {
    const baseContent = testGameContent();
    const content: GameContent = {
      save: {
        ...baseContent.save,
        itemIds: [...baseContent.save.itemIds, 'poke-ball'],
      },
      progression: {
        ...baseContent.progression,
        evolutionOutcomes: [
          ...baseContent.progression.evolutionOutcomes,
          {
            id: 'evo-addon',
            sourceFormKey: 'species-a',
            targetFormKey: 'species-g',
            method: 'special',
            conditions: [
              { kind: 'level', level: 6 },
              { kind: 'party', requirement: { kind: 'free-slot' } },
            ],
            itemUse: { itemId: 'poke-ball', consumed: true },
            cancellable: true,
            designText: 'an add-on joins when the main evolution happens',
          },
        ],
      },
    };
    const member = gameInstance(content, {
      id: 'member',
      speciesId: 'species-a',
      level: 6,
    });
    const base = gameSnapshot({
      party: [member],
      bag: bag([{ itemId: 'poke-ball', quantity: 2 }]),
    });
    const result = acquire(
      base,
      {
        kind: 'evolution',
        instanceId: 'member',
        outcomeId: 'evo-species-a-species-b',
      },
      content,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.snapshot.party.instances.map((entry) => entry.speciesId)).toEqual(
      ['species-b', 'species-g'],
    );
    expect(result.snapshot.party.instances[0]!.id).toBe('member');
    expect(result.snapshot.party.instances[1]!.id).not.toBe('member');
    expect(result.snapshot.bag.items).toEqual([
      { itemId: 'poke-ball', quantity: 1 },
    ]);
    expect(
      result.snapshot.dexRecords.find(
        (record) => record.speciesId === 'species-g',
      ),
    ).toMatchObject({ seen: true, caught: true });
    assertValid(content, result.snapshot);

    const withoutBall = acquire(
      gameSnapshot({ party: [member] }),
      {
        kind: 'evolution',
        instanceId: 'member',
        outcomeId: 'evo-species-a-species-b',
      },
      content,
    );
    expect(withoutBall.ok).toBe(true);
    if (!withoutBall.ok) return;
    expect(withoutBall.snapshot.party.instances).toHaveLength(1);
  });
});
