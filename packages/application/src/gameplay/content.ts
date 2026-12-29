import {
  type FormRuntimeRecord,
  type GameContent,
  type LearnsetRecord,
  type MoveRecord,
  type Nature,
  type ProgressionFormFacts,
  type ProgressionMoveFacts,
  type ProgressionSpeciesFacts,
} from '@pokeworld/core';
import type { ContentSession } from '../index';
import { loadSaveContentFacts } from '../save/content-facts';

/**
 * Assemble the injected progression content from the content session. The
 * pure progression rules import no loader or content directory; the
 * application is the only seam that translates session records into facts.
 */
export async function loadGameplayContent(
  session: ContentSession,
): Promise<GameContent> {
  const [
    save,
    species,
    forms,
    formIndex,
    learnsets,
    natures,
    moves,
    evolutionOutcomes,
    rules,
  ] = await Promise.all([
    loadSaveContentFacts(session),
    session.listSpecies(),
    session.listForms(),
    session.listFormIndex(),
    session.listLearnsets(),
    session.listNatures(),
    session.listMoves(),
    session.listEvolutionOutcomes(),
    session.getBattleRules(),
  ]);

  const learnsetById = new Map<string, LearnsetRecord>(
    learnsets.map((record) => [record.id, record] as const),
  );
  const formIndexByKey = new Map(
    formIndex.map((record) => [record.key, record] as const),
  );
  const speciesById: Record<string, ProgressionSpeciesFacts> = {};
  for (const record of species) {
    speciesById[record.id] = {
      id: record.id,
      name: record.name,
      growthRate: record.growthRate,
      baseExperience: record.baseExperience,
      baseFriendship: record.baseFriendship,
      defaultFormKey: record.defaultFormKey,
      formKeys: [...record.formKeys],
      genderRatio: record.genderRatio,
    };
  }

  const formFacts: Record<string, ProgressionFormFacts> = {};
  for (const form of forms) {
    const index = formIndexByKey.get(form.key);
    const defaultLearnset =
      index?.learnsetId === undefined
        ? undefined
        : learnsetById.get(index.learnsetId);
    const maleLearnsetId = index?.genderLearnsetIds?.male;
    const femaleLearnsetId = index?.genderLearnsetIds?.female;
    const maleLearnset =
      maleLearnsetId === undefined
        ? undefined
        : learnsetById.get(maleLearnsetId);
    const femaleLearnset =
      femaleLearnsetId === undefined
        ? undefined
        : learnsetById.get(femaleLearnsetId);
    formFacts[form.key] = progressionFormFacts(
      form,
      defaultLearnset,
      maleLearnset,
      femaleLearnset,
    );
  }

  const natureById: Record<string, Nature> = {};
  for (const nature of natures) natureById[nature.id] = nature;
  const moveById: Record<string, ProgressionMoveFacts> = {};
  for (const move of moves) moveById[move.id] = moveFacts(move);

  return {
    save,
    progression: {
      species: speciesById,
      forms: formFacts,
      natures: natureById,
      moves: moveById,
      evolutionOutcomes,
      rules,
    },
  };
}

function moveFacts(move: MoveRecord): ProgressionMoveFacts {
  return {
    id: move.id,
    name: move.name,
    type: move.type,
    category: move.category,
    basePower: move.basePower,
    accuracy: move.accuracy,
    pp: move.pp,
  };
}

function progressionFormFacts(
  form: FormRuntimeRecord,
  defaultLearnset: LearnsetRecord | undefined,
  maleLearnset: LearnsetRecord | undefined,
  femaleLearnset: LearnsetRecord | undefined,
): ProgressionFormFacts {
  return {
    key: form.key,
    speciesId: form.speciesId,
    label: form.label,
    types: [...form.types],
    baseStats: { ...form.baseStats },
    abilitySlots: form.abilitySlots.map((slot) => ({ ...slot })),
    learnsetEntries: defaultLearnset?.entries ?? [],
    ...(maleLearnset === undefined
      ? {}
      : { maleLearnsetEntries: maleLearnset.entries }),
    ...(femaleLearnset === undefined
      ? {}
      : { femaleLearnsetEntries: femaleLearnset.entries }),
    kind: form.design.kind,
    variantFlag: form.design.variantFlag,
    battleBaseFormKey:
      form.design.kind === 'battle'
        ? form.design.battleForm?.baseFormKey ?? null
        : null,
    switchItemIds:
      form.design.switchRule.kind === 'item'
        ? [...form.design.switchRule.itemIds]
        : [],
    formChangeItemIds:
      form.design.acquisition.kind === 'form-change'
        ? [...form.design.acquisition.itemIds]
        : [],
  };
}
