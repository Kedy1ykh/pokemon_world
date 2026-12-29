import { describe, expect, it } from 'vitest';
import {
  ABILITY_FAMILY_ID,
  BASE_TABLE_FAMILY_IDS,
  ITEM_FAMILY_ID,
  MOVE_FAMILY_ID,
  type SpeciesRecord,
} from '@pokeworld/core';
import {
  loadGameplayContent,
  type ContentSession,
} from '@pokeworld/application';
import {
  GAME_EVOLUTION_OUTCOMES,
  GAME_LEARNSET,
  GAME_MOVE_PP,
  GAME_SPECIES_IDS,
  testGameContent,
} from './support/game-content';
import {
  REAL_NATURES,
  TEST_RULES,
  makeForm,
  makeMove,
  makeSpecies,
} from './support/battle-fixtures';
import { TEST_ABILITY_IDS, TEST_MOVE_IDS } from './support/save-facts';

function titleCase(id: string): string {
  return id
    .split('-')
    .map((part) => `${part[0]!.toUpperCase()}${part.slice(1)}`)
    .join(' ');
}

/**
 * A small ContentSession with just the reads the gameplay-content assembler
 * consumes. The production loader surface is covered by the content tests;
 * this test pins the translation into progression facts.
 */
function gameplaySession(): ContentSession {
  const content = testGameContent();
  const forms = GAME_SPECIES_IDS.map((id) => {
    const facts = content.progression.forms[id]!;
    return makeForm({
      key: id,
      speciesId: id,
      types: [...facts.types],
      baseStats: facts.baseStats,
      abilitySlots: facts.abilitySlots,
    });
  });
  const species: SpeciesRecord[] = GAME_SPECIES_IDS.map((id) =>
    makeSpecies({
      id,
      name: titleCase(id),
      catchRate: 45,
      baseExperience: 100,
      growthRate: 'medium-fast',
      isLegendary: id.startsWith('unique-'),
      formKeys: [id],
    }),
  );
  const natures = Object.values(REAL_NATURES);
  const moves = TEST_MOVE_IDS.map((id) =>
    makeMove({
      id,
      name: titleCase(id),
      pp: GAME_MOVE_PP[id]!,
      basePower: 40,
    }),
  );
  return {
    contentVersion: `sha256-${'b'.repeat(64)}`,
    listSpeciesIndex: () =>
      species.map((record, index) => ({
        id: record.id,
        dexNumber: index + 1,
        name: record.name,
        generation: 9,
        defaultFormKey: record.defaultFormKey,
        formKeys: [...record.formKeys],
      })),
    listSpecies: async () => species,
    listForms: async () => forms,
    listFormIndex: async () =>
      forms.map((form) => ({
        key: form.key,
        speciesId: form.speciesId,
        label: form.label,
        learnsetId: 'learnset-a',
      })),
    listLearnsets: async () => [
      { id: 'learnset-a', generation: 9 as const, entries: [...GAME_LEARNSET] },
    ],
    listUniqueSpecies: async () =>
      (['unique-a', 'unique-b'] as const).map((id, index) => ({
        id,
        dexNumber: index + 1,
        name: titleCase(id),
        legendary: true,
        mythical: false,
        forms: [id],
        hasEvolutionRoute: false,
        evolutionRoutes: [],
      })),
    listVariantForms: async () => [],
    listLimits: async () => [],
    selectStarters: async () =>
      GAME_SPECIES_IDS.slice(0, 7).map((id) => ({
        id,
        formKey: id,
      })) as never,
    listRecordIds: (familyId: string) => {
      if (familyId === ABILITY_FAMILY_ID) return [...TEST_ABILITY_IDS];
      if (familyId === BASE_TABLE_FAMILY_IDS.natures) {
        return natures.map((nature) => nature.id);
      }
      if (familyId === MOVE_FAMILY_ID) return [...TEST_MOVE_IDS];
      if (familyId === ITEM_FAMILY_ID) {
        return ['potion', 'master-ball', 'leftovers'];
      }
      return [];
    },
    listNatures: async () => natures,
    listMoves: async () => moves,
    listEvolutionOutcomes: async () => [...GAME_EVOLUTION_OUTCOMES],
    getBattleRules: async () => TEST_RULES,
  } as unknown as ContentSession;
}

describe('gameplay content assembly', () => {
  it('translates session records into progression and save facts', async () => {
    const content = await loadGameplayContent(gameplaySession());
    expect(content.save.species).toHaveLength(9);
    expect(content.save.uniqueSpeciesIds).toEqual(['unique-a', 'unique-b']);
    expect(Object.keys(content.progression.species)).toHaveLength(9);
    expect(content.progression.evolutionOutcomes).toHaveLength(4);
    expect(content.progression.rules).toMatchObject({
      generation: 9,
      format: 'singles',
      levelCap: 100,
      expShare: { alwaysOn: true },
      obedienceCap: null,
    });
    expect(content.progression.species['species-a']).toMatchObject({
      name: 'Species A',
      growthRate: 'medium-fast',
      baseExperience: 100,
      defaultFormKey: 'species-a',
    });
    expect(content.progression.forms['species-a']).toMatchObject({
      key: 'species-a',
      speciesId: 'species-a',
      kind: 'default',
      variantFlag: false,
      battleBaseFormKey: null,
    });
    expect(content.progression.forms['species-a']!.learnsetEntries).toEqual(
      GAME_LEARNSET,
    );
    expect(content.progression.forms['species-a']!.abilitySlots).toHaveLength(2);
    expect(content.progression.moves['move-a']).toEqual({
      id: 'move-a',
      name: 'Move A',
      type: 'normal',
      category: 'physical',
      basePower: 40,
      accuracy: 100,
      pp: 35,
    });
    expect(content.progression.natures['adamant']).toBeDefined();
  });
});
