import { describe, expect, it } from 'vitest';
import {
  computePostBattleEvolutionOffers,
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

