import type {
  BattleContent,
  BattleRules,
  Nature,
  TypeChart,
} from '@pokeworld/core';
import type { ContentSession } from '../index';

export interface LoadedBattleContent {
  readonly content: BattleContent;
  readonly rules: BattleRules;
  readonly typeChart: TypeChart;
  readonly natures: Readonly<Record<string, Nature>>;
}

/**
 * Assemble the injected battle content from the content session. The engine
 * has no loader; every species, form, move, ability, item, nature, type chart
 * and rule record a reachable handler may read is resolved here once.
 */
export async function loadBattleContent(
  session: ContentSession,
): Promise<BattleContent> {
  const [
    rules,
    typeChart,
    natures,
    moves,
    abilities,
    items,
    species,
    forms,
    evolutionGraph,
  ] = await Promise.all([
    session.getBattleRules(),
    session.getTypeChart(),
    session.listNatures(),
    session.listMoves(),
    session.listAbilities(),
    session.listItems(),
    session.listSpecies(),
    session.listForms(),
    session.listEvolutionGraphRecords(),
  ]);
  const toRecord = <T extends { readonly id: string }>(
    records: readonly T[],
  ): Record<string, T> =>
    Object.fromEntries(records.map((record) => [record.id, record] as const));
  const formsByKey = new Map(forms.map((form) => [form.key, form] as const));
  const nfeSpeciesIds = new Set<string>();
  for (const edge of evolutionGraph) {
    const sourceForm = formsByKey.get(edge.sourceFormKey);
    if (sourceForm !== undefined) nfeSpeciesIds.add(sourceForm.speciesId);
  }
  return {
    rules,
    typeChart,
    natures: toRecord(natures),
    moves: toRecord(moves),
    abilities: toRecord(abilities),
    items: toRecord(items),
    species: toRecord(
      species.map((record) => ({
        ...record,
        isNfe: nfeSpeciesIds.has(record.id),
      })),
    ),
    forms: Object.fromEntries(
      forms.map((form) => [form.key, form] as const),
    ),
  };
}
