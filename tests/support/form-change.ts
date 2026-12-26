import type { GameContent, ProgressionFormFacts } from '@pokeworld/core';
import {
  extendGameContent,
  testGameContent,
  testGameSaveFacts,
} from './game-content';

export const FORM_CHANGE_ITEM_ID = 'crystal';
export const FORM_CHANGE_TARGET_KEY = 'species-a-origin';

/**
 * A synthetic species with one persistent item-switchable form. The target
 * form changes type, stats, ability, and learnset so preservation and
 * recomputation are both observable. The item is a reusable form-change item
 * admitted to the save content facts.
 */
export function testFormChangeGame(): GameContent {
  const base = testGameContent(
    {},
    {
      itemIds: [
        ...testGameSaveFacts().itemIds,
        FORM_CHANGE_ITEM_ID,
      ].sort(),
    },
  );
  const origin: ProgressionFormFacts = {
    key: FORM_CHANGE_TARGET_KEY,
    speciesId: 'species-a',
    label: 'Origin Forme',
    types: ['dragon'],
    baseStats: { hp: 70, atk: 80, def: 70, spa: 90, spd: 70, spe: 100 },
    abilitySlots: [{ slot: 1, abilityId: 'ability-b', hidden: false }],
    learnsetEntries: [
      { moveId: 'move-c', methods: { 'level-up': 1 } },
      { moveId: 'move-d', methods: { machine: true } },
    ],
    kind: 'persistent',
    variantFlag: true,
    battleBaseFormKey: null,
    switchItemIds: [FORM_CHANGE_ITEM_ID],
    formChangeItemIds: [FORM_CHANGE_ITEM_ID],
  };
  const baseForm: ProgressionFormFacts = {
    ...base.progression.forms['species-a']!,
    switchItemIds: [FORM_CHANGE_ITEM_ID],
  };
  const extended = extendGameContent(base, {
    forms: [origin],
    formsBySpecies: { 'species-a': ['species-a', FORM_CHANGE_TARGET_KEY] },
    variantFlagFormKeys: [FORM_CHANGE_TARGET_KEY],
  });
  return {
    ...extended,
    progression: {
      ...extended.progression,
      forms: {
        ...extended.progression.forms,
        'species-a': baseForm,
      },
    },
  };
}
