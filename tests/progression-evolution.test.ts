import { describe, expect, it } from 'vitest';
import {
  computePostBattleEvolutionOffers,
  computeItemEvolutionOffers,
  computeSummaryEvolutionOffers,
  evolveInstance,
  type BattleOutcome,
  type EvolutionOutcome,
  type GameContent,
  type ProgressionFormFacts,
} from '@pokeworld/core';
import {
  GAME_EVOLUTION_OUTCOMES,
  gameInstance,
  gameSnapshot,
  testGameContent,
  testGameSaveFacts,
} from './support/game-content';

function settled(
  kind: BattleOutcome['kind'],
  participants: readonly string[],
): BattleOutcome {
  return {
    kind,
    winner: kind === 'defeat' ? 'opponent' : 'player',
    uniqueRetreat: false,
    turns: 1,
    trainerName: null,
    prizeMoney: 0,
    highestOpponentLevel: 5,
    defeatedOpponents: [],
    playerParticipants: participants,
    capture: null,
  };
}

function withFormsAndOutcomes(
  content: GameContent,
  forms: readonly ProgressionFormFacts[],
  outcomes: readonly EvolutionOutcome[],
  formsBySpecies: Readonly<Record<string, readonly string[]>> = {},
): GameContent {
  return {
    save: testGameSaveFacts({
      forms: [
        ...content.save.forms,
        ...forms.map((form) => ({
          key: form.key,
          speciesId: form.speciesId,
          kind: form.kind,
        })),
      ],
      species: content.save.species.map((species) =>
        formsBySpecies[species.id] === undefined
          ? species
          : { ...species, formKeys: [...formsBySpecies[species.id]!] },
      ),
    }),
    progression: {
      ...content.progression,
      species: Object.fromEntries(
        Object.entries(content.progression.species).map(([id, species]) =>
          formsBySpecies[id] === undefined
            ? [id, species]
            : [id, { ...species, formKeys: [...formsBySpecies[id]!] }],
        ),
      ),
      forms: {
        ...content.progression.forms,
        ...Object.fromEntries(forms.map((form) => [form.key, form] as const)),
      },
      evolutionOutcomes: outcomes,
    },
  };
}

describe('post-battle evolution eligibility', () => {
  it('uses the final post-battle state to offer at most one evolution per Pokémon', () => {
    const content = testGameContent();
    const member = gameInstance(content, {
      id: 'member',
      speciesId: 'species-a',
      level: 6,
    });
    const offers = computePostBattleEvolutionOffers({
      snapshot: gameSnapshot({ party: [member] }),
      outcome: settled('victory', ['member']),
      content,
    });
    expect(offers).toHaveLength(1);
    expect(offers[0]).toMatchObject({
      instanceId: 'member',
      sourceFormKey: 'species-a',
      instanceName: 'Species A',
      available: true,
    });
    expect(offers[0]!.options).toEqual([
      {
        outcomeId: 'evo-species-a-species-b',
        targetFormKey: 'species-b',
        targetSpeciesId: 'species-b',
        targetName: 'Species B',
        disabled: false,
        disabledReason: null,
      },
    ]);
  });

  it('lists every eligible branch in one offer and never chains into a second evolution', () => {
    const content = testGameContent();
    const member = gameInstance(content, {
      id: 'member',
      speciesId: 'species-a',
      level: 12,
    });
    const offers = computePostBattleEvolutionOffers({
      snapshot: gameSnapshot({ party: [member] }),
      outcome: settled('victory', ['member']),
      content,
    });
    expect(offers).toHaveLength(1);
    expect(offers[0]!.options.map((option) => option.targetFormKey)).toEqual([
      'species-b',
      'species-c',
    ]);
    expect(
      offers[0]!.options.some((option) => option.targetFormKey === 'species-d'),
    ).toBe(false);
  });

  it('offers no evolution after fleeing and defers defeat until the whiteout restore', () => {
    const content = testGameContent();
    const member = gameInstance(content, {
      id: 'member',
      speciesId: 'species-a',
      level: 10,
    });
    const snapshot = gameSnapshot({ party: [member] });
    expect(
      computePostBattleEvolutionOffers({
        snapshot,
        outcome: settled('fled', ['member']),
        content,
      }),
    ).toEqual([]);
    expect(
      computePostBattleEvolutionOffers({
        snapshot,
        outcome: settled('defeat', ['member']),
        content,
      }),
    ).toEqual([]);
    const afterRestore = computePostBattleEvolutionOffers({
      snapshot,
      outcome: settled('defeat', ['member']),
      content,
      context: { afterWhiteout: true },
    });
    expect(afterRestore).toHaveLength(1);
  });

  it('does not offer automatic level-up-move evolutions without a level gained', () => {
    const content = testGameContent({
      evolutionOutcomes: [
        {
          id: 'evo-a-b-level-move',
          sourceFormKey: 'species-a',
          targetFormKey: 'species-b',
          method: 'level-up-move',
          conditions: [{ kind: 'known-move', moveId: 'move-a' }],
          cancellable: true,
          designText: 'level up while knowing Move A',
        },
      ],
    });
    const member = gameInstance(content, {
      id: 'member',
      speciesId: 'species-a',
      level: 6,
      moves: [{ moveId: 'move-a' }],
    });
    const snapshot = gameSnapshot({ party: [member] });
    expect(
      computePostBattleEvolutionOffers({
        snapshot,
        outcome: settled('victory', ['member']),
        content,
      }),
    ).toEqual([]);
    expect(
      computePostBattleEvolutionOffers({
        snapshot,
        outcome: settled('victory', ['member']),
        content,
        context: { leveledInstanceIds: ['member'] },
      }),
    ).toHaveLength(1);
  });

  it('maps day to dawn and day, and night to dusk and night', () => {
    const dayContent = testGameContent({
      evolutionOutcomes: [
        {
          id: 'evo-a-b-day',
          sourceFormKey: 'species-a',
          targetFormKey: 'species-b',
          method: 'level-up',
          conditions: [
            { kind: 'level', level: 6 },
            { kind: 'time', phases: ['day'] },
          ],
          cancellable: true,
          designText: 'level up during the day',
        },
      ],
    });
    const nightContent = testGameContent({
      evolutionOutcomes: [
        {
          id: 'evo-a-b-night',
          sourceFormKey: 'species-a',
          targetFormKey: 'species-b',
          method: 'level-up',
          conditions: [
            { kind: 'level', level: 6 },
            { kind: 'time', phases: ['night'] },
          ],
          cancellable: true,
          designText: 'level up during the night',
        },
      ],
    });
    const member = gameInstance(dayContent, {
      id: 'member',
      speciesId: 'species-a',
      level: 6,
    });
    const snapshot = gameSnapshot({ party: [member] });
    const offersAt = (content: GameContent, timePhase: 'dawn' | 'day' | 'dusk' | 'night') =>
      computePostBattleEvolutionOffers({
        snapshot,
        outcome: settled('victory', ['member']),
        content,
        context: { timePhase },
      });
    expect(offersAt(dayContent, 'dawn')).toHaveLength(1);
    expect(offersAt(dayContent, 'day')).toHaveLength(1);
    expect(offersAt(dayContent, 'dusk')).toEqual([]);
    expect(offersAt(dayContent, 'night')).toEqual([]);
    expect(offersAt(nightContent, 'dusk')).toHaveLength(1);
    expect(offersAt(nightContent, 'night')).toHaveLength(1);
    expect(offersAt(nightContent, 'dawn')).toEqual([]);
    expect(offersAt(nightContent, 'day')).toEqual([]);
  });

  it('suppresses evolution only while the Pokémon holds an Everstone', () => {
    const content = testGameContent();
    const holding = gameInstance(content, {
      id: 'member',
      speciesId: 'species-a',
      level: 6,
      heldItemId: 'everstone',
    });
    expect(
      computePostBattleEvolutionOffers({
        snapshot: gameSnapshot({ party: [holding] }),
        outcome: settled('victory', ['member']),
        content,
      }),
    ).toEqual([]);
    const carrying = gameInstance(content, {
      id: 'member',
      speciesId: 'species-a',
      level: 6,
    });
    const carryingBag = {
      items: [{ itemId: 'everstone', quantity: 1 }],
      keyItems: [],
      tms: [],
    };
    const bagOffers = computePostBattleEvolutionOffers({
      snapshot: gameSnapshot({ party: [carrying], bag: carryingBag }),
      outcome: settled('victory', ['member']),
      content,
    });
    expect(bagOffers).toHaveLength(1);
    expect(bagOffers[0]!.instanceId).toBe('member');

    const holder = gameInstance(content, {
      id: 'holder',
      speciesId: 'species-a',
      level: 6,
      heldItemId: 'everstone',
    });
    const free = gameInstance(content, {
      id: 'free',
      speciesId: 'species-a',
      level: 6,
    });
    const partyOffers = computePostBattleEvolutionOffers({
      snapshot: gameSnapshot({
        party: [holder, free],
        bag: carryingBag,
      }),
      outcome: settled('victory', ['holder', 'free']),
      content,
    });
    expect(partyOffers.map((offer) => offer.instanceId)).toEqual(['free']);
  });

  it('never offers an add-on outcome as its own target', () => {
    const content = testGameContent({
      evolutionOutcomes: [
        ...GAME_EVOLUTION_OUTCOMES,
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
    });
    const member = gameInstance(content, {
      id: 'member',
      speciesId: 'species-a',
      level: 6,
    });
    const snapshot = gameSnapshot({
      party: [member],
      bag: {
        items: [{ itemId: 'poke-ball', quantity: 1 }],
        keyItems: [],
        tms: [],
      },
    });
    const offers = computePostBattleEvolutionOffers({
      snapshot,
      outcome: settled('victory', ['member']),
      content,
    });
    expect(offers[0]!.options.map((option) => option.targetFormKey)).toEqual([
      'species-b',
    ]);
    expect(
      computeItemEvolutionOffers({
        snapshot,
        itemId: 'poke-ball',
        instanceId: 'member',
        content,
      }),
    ).toEqual([]);
  });

  it('disables a filled unique target and stays silent when every target is filled', () => {
    const content = testGameContent({
      evolutionOutcomes: [
        ...GAME_EVOLUTION_OUTCOMES,
        {
          id: 'evo-species-a-unique-b',
          sourceFormKey: 'species-a',
          targetFormKey: 'unique-b',
          method: 'level-up',
          conditions: [{ kind: 'level', level: 6 }],
          cancellable: true,
          uniqueSlotRule: 'fills-if-free',
          designText: 'level up at level 6 into Unique B',
        },
      ],
    });
    const member = gameInstance(content, {
      id: 'member',
      speciesId: 'species-a',
      level: 6,
    });
    const ownedUnique = gameInstance(content, {
      id: 'owned-unique',
      speciesId: 'unique-b',
      level: 6,
    });
    const snapshot = gameSnapshot({
      party: [member],
      boxes: [[ownedUnique]],
    });
    const offers = computePostBattleEvolutionOffers({
      snapshot,
      outcome: settled('victory', ['member']),
      content,
    });
    expect(offers).toHaveLength(1);
    const uniqueOption = offers[0]!.options.find(
      (option) => option.targetFormKey === 'unique-b',
    );
    expect(uniqueOption).toMatchObject({
      disabled: true,
      disabledReason: 'unique-slot-filled',
    });

    const uniqueOnly = testGameContent({
      evolutionOutcomes: [
        {
          id: 'evo-species-a-unique-b',
          sourceFormKey: 'species-a',
          targetFormKey: 'unique-b',
          method: 'level-up',
          conditions: [{ kind: 'level', level: 6 }],
          cancellable: true,
          uniqueSlotRule: 'fills-if-free',
          designText: 'level up at level 6 into Unique B',
        },
      ],
    });
    const silent: GameContent = {
      save: content.save,
      progression: {
        ...uniqueOnly.progression,
        forms: content.progression.forms,
        species: content.progression.species,
      },
    };
    expect(
      computePostBattleEvolutionOffers({
        snapshot,
        outcome: settled('victory', ['member']),
        content: silent,
      }),
    ).toEqual([]);
  });

  it('applies Troth-zone regional precedence over the default form', () => {
    const base = testGameContent();
    const defaultForm = base.progression.forms['species-b']!;
    const regionalForm: ProgressionFormFacts = {
      ...defaultForm,
      key: 'species-b-alt',
      label: 'Species B Alt',
      kind: 'regional',
      variantFlag: true,
    };
    const content = withFormsAndOutcomes(
      base,
      [regionalForm],
      [
        {
          id: 'evo-a-b',
          sourceFormKey: 'species-a',
          targetFormKey: 'species-b',
          method: 'level-up',
          conditions: [{ kind: 'level', level: 6 }],
          cancellable: true,
          designText: 'level up at level 6',
        },
        {
          id: 'evo-a-b-alt',
          sourceFormKey: 'species-a',
          targetFormKey: 'species-b-alt',
          method: 'level-up',
          conditions: [
            { kind: 'level', level: 6 },
            { kind: 'zone', zoneId: 'test-zone' },
          ],
          cancellable: true,
          designText: 'level up in Test Zone',
        },
      ],
      { 'species-b': ['species-b', 'species-b-alt'] },
    );
    const member = gameInstance(content, {
      id: 'member',
      speciesId: 'species-a',
      level: 6,
    });
    const snapshot = gameSnapshot({ party: [member] });
    const inside = computePostBattleEvolutionOffers({
      snapshot,
      outcome: settled('victory', ['member']),
      content,
      context: { zoneId: 'test-zone' },
    });
    expect(inside[0]!.options.map((option) => option.targetFormKey)).toEqual([
      'species-b-alt',
    ]);
    const outside = computePostBattleEvolutionOffers({
      snapshot,
      outcome: settled('victory', ['member']),
      content,
      context: { zoneId: 'other-zone' },
    });
    expect(outside[0]!.options.map((option) => option.targetFormKey)).toEqual([
      'species-b',
    ]);
  });

  it('evaluates friendship conditions from the final state', () => {
    const content = testGameContent({
      evolutionOutcomes: [
        {
          id: 'evo-a-e-friendship',
          sourceFormKey: 'species-a',
          targetFormKey: 'species-e',
          method: 'friendship',
          conditions: [{ kind: 'friendship', minimum: 160 }],
          cancellable: true,
          designText: 'high friendship',
        },
      ],
    });
    const happy = gameInstance(content, {
      id: 'happy',
      speciesId: 'species-a',
      level: 6,
      friendship: 160,
    });
    const unhappy = gameInstance(content, {
      id: 'unhappy',
      speciesId: 'species-a',
      level: 6,
      friendship: 159,
    });
    expect(
      computePostBattleEvolutionOffers({
        snapshot: gameSnapshot({ party: [happy] }),
        outcome: settled('victory', ['happy']),
        content,
      }),
    ).toHaveLength(1);
    expect(
      computePostBattleEvolutionOffers({
        snapshot: gameSnapshot({ party: [unhappy] }),
        outcome: settled('victory', ['unhappy']),
        content,
      }),
    ).toEqual([]);
  });

  it('disables an evolution into a per-save form alternative already owned on the other branch', () => {
    const base = testGameContent();
    const defaultForm = base.progression.forms['species-a']!;
    const alternative: ProgressionFormFacts = {
      ...defaultForm,
      key: 'species-a-alt',
      label: 'Species A Alt',
      kind: 'regional',
      variantFlag: true,
    };
    const content = withFormsAndOutcomes(
      base,
      [alternative],
      [
        {
          id: 'evo-e-a-alt',
          sourceFormKey: 'species-e',
          targetFormKey: 'species-a-alt',
          method: 'level-up',
          conditions: [{ kind: 'level', level: 6 }],
          cancellable: true,
          designText: 'level up at level 6',
        },
        {
          id: 'evo-e-f',
          sourceFormKey: 'species-e',
          targetFormKey: 'species-f',
          method: 'level-up',
          conditions: [{ kind: 'level', level: 6 }],
          cancellable: true,
          designText: 'level up at level 6',
        },
      ],
      { 'species-a': ['species-a', 'species-a-alt'] },
    );
    const withAlternatives: GameContent = {
      ...content,
      save: {
        ...content.save,
        perSaveAlternatives: [
          {
            baseFormKey: 'species-a',
            alternativeFormKey: 'species-a-alt',
          },
        ],
      },
    };
    const evolving = gameInstance(withAlternatives, {
      id: 'evolving',
      speciesId: 'species-e',
      level: 6,
    });
    const baseOwned = gameInstance(withAlternatives, {
      id: 'base-owned',
      speciesId: 'species-a',
      level: 6,
    });
    const offers = computePostBattleEvolutionOffers({
      snapshot: gameSnapshot({ party: [evolving, baseOwned] }),
      outcome: settled('victory', ['evolving']),
      content: withAlternatives,
    });
    const option = offers.flatMap((offer) => offer.options).find(
      (entry) => entry.targetFormKey === 'species-a-alt',
    );
    expect(option).toMatchObject({
      disabled: true,
      disabledReason: 'form-alternative-taken',
    });
  });
});

describe('evolution item and summary checks', () => {
  const itemOutcome: EvolutionOutcome = {
    id: 'evo-item-a-b',
    sourceFormKey: 'species-a',
    targetFormKey: 'species-b',
    method: 'use-item',
    conditions: [],
    itemUse: { itemId: 'fire-stone', consumed: true },
    cancellable: true,
    designText: 'use a Fire Stone',
  };

  it('offers a use-item evolution only for its own item and a party target', () => {
    const content = testGameContent({ evolutionOutcomes: [itemOutcome] });
    const member = gameInstance(content, {
      id: 'member',
      speciesId: 'species-a',
      level: 6,
    });
    const boxed = gameInstance(content, {
      id: 'boxed',
      speciesId: 'species-a',
      level: 6,
    });
    const snapshot = gameSnapshot({
      party: [member],
      boxes: [[boxed]],
      bag: {
        items: [{ itemId: 'fire-stone', quantity: 1 }],
        keyItems: [],
        tms: [],
      },
    });
    const offers = computeItemEvolutionOffers({
      snapshot,
      itemId: 'fire-stone',
      instanceId: 'member',
      content,
    });
    expect(offers).toHaveLength(1);
    expect(offers[0]!.options.map((option) => option.targetFormKey)).toEqual([
      'species-b',
    ]);
    expect(
      computeItemEvolutionOffers({
        snapshot,
        itemId: 'water-stone',
        instanceId: 'member',
        content,
      }),
    ).toEqual([]);
    expect(
      computeItemEvolutionOffers({
        snapshot,
        itemId: 'fire-stone',
        instanceId: 'boxed',
        content,
      }),
    ).toEqual([]);
  });

  it('applies Troth-zone precedence to item evolutions', () => {
    const base = testGameContent();
    const defaultForm = base.progression.forms['species-b']!;
    const regionalForm: ProgressionFormFacts = {
      ...defaultForm,
      key: 'species-b-alt',
      label: 'Species B Alt',
      kind: 'regional',
      variantFlag: true,
    };
    const content = withFormsAndOutcomes(
      base,
      [regionalForm],
      [
        itemOutcome,
        {
          id: 'evo-item-a-b-alt',
          sourceFormKey: 'species-a',
          targetFormKey: 'species-b-alt',
          method: 'use-item',
          conditions: [{ kind: 'zone', zoneId: 'test-zone' }],
          itemUse: { itemId: 'fire-stone', consumed: true },
          cancellable: true,
          designText: 'use a Fire Stone in Test Zone',
        },
      ],
      { 'species-b': ['species-b', 'species-b-alt'] },
    );
    const member = gameInstance(content, {
      id: 'member',
      speciesId: 'species-a',
      level: 6,
    });
    const snapshot = gameSnapshot({
      party: [member],
      bag: {
        items: [{ itemId: 'fire-stone', quantity: 1 }],
        keyItems: [],
        tms: [],
      },
    });
    const inside = computeItemEvolutionOffers({
      snapshot,
      itemId: 'fire-stone',
      instanceId: 'member',
      content,
      context: { zoneId: 'test-zone' },
    });
    expect(inside[0]!.options.map((option) => option.targetFormKey)).toEqual([
      'species-b-alt',
    ]);
    const outside = computeItemEvolutionOffers({
      snapshot,
      itemId: 'fire-stone',
      instanceId: 'member',
      content,
      context: { zoneId: 'other-zone' },
    });
    expect(outside[0]!.options.map((option) => option.targetFormKey)).toEqual([
      'species-b',
    ]);
  });

  it('offers level-100 summary evolutions without needing a level gain', () => {
    const content = testGameContent({
      evolutionOutcomes: [
        {
          id: 'evo-level-up',
          sourceFormKey: 'species-a',
          targetFormKey: 'species-b',
          method: 'level-up',
          conditions: [{ kind: 'level', level: 6 }],
          cancellable: true,
          designText: 'level up at level 6',
        },
        {
          id: 'evo-move',
          sourceFormKey: 'species-a',
          targetFormKey: 'species-c',
          method: 'level-up-move',
          conditions: [{ kind: 'known-move', moveId: 'move-a' }],
          cancellable: true,
          designText: 'level up knowing Move A',
        },
        itemOutcome,
      ],
    });
    const member = gameInstance(content, {
      id: 'member',
      speciesId: 'species-a',
      level: 100,
      moves: [{ moveId: 'move-a' }],
    });
    const offers = computeSummaryEvolutionOffers({
      snapshot: gameSnapshot({ party: [member] }),
      content,
    });
    expect(offers).toHaveLength(1);
    expect(offers[0]!.options.map((option) => option.targetFormKey)).toEqual([
      'species-b',
      'species-c',
    ]);
    const belowCap = gameInstance(content, {
      id: 'member',
      speciesId: 'species-a',
      level: 99,
      moves: [{ moveId: 'move-a' }],
    });
    expect(
      computeSummaryEvolutionOffers({
        snapshot: gameSnapshot({ party: [belowCap] }),
        content,
      }),
    ).toEqual([]);
  });
});

describe('evolveInstance', () => {
  const outcome = GAME_EVOLUTION_OUTCOMES.find(
    (entry) => entry.id === 'evo-species-a-species-b',
  )!;

  it('keeps the same instance identity and carries every persisted field over', () => {
    const content = testGameContent();
    const member = gameInstance(content, {
      id: 'member',
      speciesId: 'species-a',
      level: 6,
      nickname: 'Mochi',
      abilityId: 'ability-b',
      nature: 'bold',
      gender: 'female',
      friendship: 123,
      heldItemId: 'leftovers',
      currentHp: 15,
      moves: [
        { moveId: 'move-a', currentPp: 11 },
        { moveId: 'move-b', currentPp: 22 },
      ],
      status: 'brn',
      evolutionCounters: { recoilDamage: 7, partySteps: 9 },
    });
    const evolved = evolveInstance(member, outcome, content.progression);
    expect(evolved.instance).toMatchObject({
      id: 'member',
      nickname: 'Mochi',
      speciesId: 'species-b',
      formKey: 'species-b',
      level: 6,
      experience: member.experience,
      abilityId: 'ability-b',
      nature: 'bold',
      gender: 'female',
      friendship: 123,
      heldItemId: 'leftovers',
      status: 'brn',
      moves: member.moves,
      evolutionCounters: { recoilDamage: 7, partySteps: 9 },
    });
    // species-a max HP at 6 is 23; species-b max HP at 6 is 25.
    expect(evolved.instance.currentHp).toBe(17);
    expect(evolved.previousSpeciesId).toBe('species-a');
    expect(evolved.previousFormKey).toBe('species-a');
    expect(evolved.targetSpeciesId).toBe('species-b');
    expect(evolved.targetFormKey).toBe('species-b');
  });

  it('keeps a fainted Pokémon fainted and the moves unchanged', () => {
    const content = testGameContent();
    const member = gameInstance(content, {
      id: 'member',
      speciesId: 'species-a',
      level: 6,
      currentHp: 0,
      moves: [{ moveId: 'move-a' }],
    });
    const evolved = evolveInstance(member, outcome, content.progression);
    expect(evolved.instance.currentHp).toBe(0);
    expect(evolved.instance.moves).toEqual(member.moves);
  });

  it('maps the ability slot where possible and falls back to the first standard ability', () => {
    const base = testGameContent();
    const target = base.progression.forms['species-b']!;
    const fallback = withFormsAndOutcomes(
      base,
      [
        {
          ...target,
          abilitySlots: [
            { slot: 1, abilityId: 'ability-a', hidden: false },
          ],
        },
      ],
      GAME_EVOLUTION_OUTCOMES,
    );
    const member = gameInstance(fallback, {
      id: 'member',
      speciesId: 'species-a',
      level: 6,
      abilityId: 'ability-b',
    });
    const evolved = evolveInstance(
      member,
      outcome,
      fallback.progression,
    );
    expect(evolved.instance.abilityId).toBe('ability-a');
  });
});
