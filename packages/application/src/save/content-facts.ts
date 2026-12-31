import {
  ABILITY_FAMILY_ID,
  BASE_TABLE_FAMILY_IDS,
  ITEM_FAMILY_ID,
  MOVE_FAMILY_ID,
  QUEST_FAMILY_IDS,
  WORLD_INDEX_FAMILY_ID,
  flagDeclarationSchema,
  questSchema,
  worldIndexRecordSchema,
  type SaveContentFacts,
  type SaveFlagFact,
  type SaveItemLimitFact,
  type SaveQuestFact,
  type SaveUniqueEvolutionRouteFact,
} from '@pokeworld/core';
import type { ContentSession } from '../index';

/**
 * Assemble the pure content facts the save validators need from the content
 * session. This is the only place that translates the runtime content model
 * into save-facing facts; core/application stay free of loader access.
 */
export async function loadSaveContentFacts(
  session: ContentSession,
): Promise<SaveContentFacts> {
  const [
    speciesIndex,
    forms,
    uniqueSpecies,
    variantForms,
    limits,
    starterPool,
    questIds,
    discoveryIds,
    flagIds,
    worldIndexIds,
  ] = await Promise.all([
    session.listSpeciesIndex(),
    session.listForms(),
    session.listUniqueSpecies(),
    session.listVariantForms(),
    session.listLimits(),
    session.selectStarters(),
    Promise.resolve([...session.listRecordIds(QUEST_FAMILY_IDS.quests)].sort()),
    Promise.resolve(
      [...session.listRecordIds(QUEST_FAMILY_IDS.discoveries)].sort(),
    ),
    Promise.resolve([...session.listRecordIds(QUEST_FAMILY_IDS.flags)].sort()),
    Promise.resolve([...session.listRecordIds(WORLD_INDEX_FAMILY_ID)].sort()),
  ]);
  const [questRecords, flagRecords, worldIndexRecords] = await Promise.all([
    Promise.all(
      questIds.map((id) =>
        session.getRecord(QUEST_FAMILY_IDS.quests, id, questSchema),
      ),
    ),
    Promise.all(
      flagIds.map((id) =>
        session.getRecord(
          QUEST_FAMILY_IDS.flags,
          id,
          flagDeclarationSchema,
        ),
      ),
    ),
    Promise.all(
      worldIndexIds.map((id) =>
        session.getRecord(WORLD_INDEX_FAMILY_ID, id, worldIndexRecordSchema),
      ),
    ),
  ]);

  const formsByKey = new Map(forms.map((form) => [form.key, form] as const));
  const evolutionRoutes: SaveUniqueEvolutionRouteFact[] = [];
  for (const species of uniqueSpecies) {
    for (const route of species.evolutionRoutes) {
      const source = formsByKey.get(route.sourceFormKey);
      const target = formsByKey.get(route.targetFormKey);
      if (source !== undefined && target !== undefined) {
        evolutionRoutes.push({
          sourceSpeciesId: source.speciesId,
          targetSpeciesId: target.speciesId,
        });
      }
    }
  }
  evolutionRoutes.sort(
    (left, right) =>
      left.sourceSpeciesId.localeCompare(right.sourceSpeciesId) ||
      left.targetSpeciesId.localeCompare(right.targetSpeciesId),
  );

  const perSaveAlternatives = limits
    .filter((limit) => limit.kind === 'form-alternative')
    .map((limit) => ({
      baseFormKey: limit.baseFormKey,
      alternativeFormKey: limit.alternativeFormKey,
    }))
    .sort(
      (left, right) =>
        left.baseFormKey.localeCompare(right.baseFormKey) ||
        left.alternativeFormKey.localeCompare(right.alternativeFormKey),
    );

  const itemLimits: SaveItemLimitFact[] = limits
    .filter((limit) => limit.kind === 'item')
    .map((limit) => ({ itemIds: [...limit.itemIds], limit: limit.limit }))
    .sort((left, right) => left.itemIds.join(',').localeCompare(right.itemIds.join(',')));

  const quests: SaveQuestFact[] = questRecords
    .map((quest) => ({
      id: quest.id,
      beatIds: quest.beats.map((beat) => beat.id),
    }))
    .sort((left, right) => left.id.localeCompare(right.id));
  const flags: SaveFlagFact[] = flagRecords
    .map((flag) => ({
      id: flag.id,
      owner: flag.owner,
      initial: flag.initial,
      ...(flag.group === undefined ? {} : { group: flag.group }),
    }))
    .sort((left, right) => left.id.localeCompare(right.id));
  const mapSiteIds = [
    ...new Set(
      worldIndexRecords.flatMap((record) =>
        record.sites.map((site) => site.id),
      ),
    ),
  ].sort();

  return {
    species: speciesIndex
      .map((species) => ({
        id: species.id,
        defaultFormKey: species.defaultFormKey,
        formKeys: [...species.formKeys],
      }))
      .sort((left, right) => left.id.localeCompare(right.id)),
    forms: forms
      .map((form) => ({
        key: form.key,
        speciesId: form.speciesId,
        kind: form.design.kind,
      }))
      .sort((left, right) => left.key.localeCompare(right.key)),
    abilityIds: [...session.listRecordIds(ABILITY_FAMILY_ID)].sort(),
    natureIds: [
      ...session.listRecordIds(BASE_TABLE_FAMILY_IDS.natures),
    ].sort(),
    moveIds: [...session.listRecordIds(MOVE_FAMILY_ID)].sort(),
    itemIds: [...session.listRecordIds(ITEM_FAMILY_ID)].sort(),
    uniqueSpeciesIds: uniqueSpecies
      .map((species) => species.id)
      .sort(),
    variantFlagFormKeys: variantForms
      .map((form) => form.id)
      .sort(),
    perSaveAlternatives,
    mapSiteIds,
    uniqueEvolutionRoutes: evolutionRoutes,
    itemLimits,
    starterPoolSpeciesIds: starterPool.map((entry) => entry.id),
    quests,
    discoveryIds,
    flags,
  };
}
