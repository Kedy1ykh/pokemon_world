import {
  ABILITY_FAMILY_ID,
  BASE_TABLE_FAMILY_IDS,
  BATTLE_RULES_ID,
  ContentLoader,
  ITEM_ECONOMY_FAMILY_ID,
  ITEM_FAMILY_ID,
  MOVE_FAMILY_ID,
  abilityRecordSchema,
  battleRulesSchema,
  itemEconomyRecordSchema,
  itemRecordSchema,
  moveRecordSchema,
  natureSchema,
  typeChartRowSchema,
  typeRecordSchema,
  type BattleRules,
  type ChunkSource,
  type ContentRecordCodec,
  type AbilityRecord,
  type ItemEconomyRecord,
  type ItemRecord,
  type MoveRecord,
  type Nature,
  type TypeChart,
  type TypeChartRow,
  type TypeId,
  type TypeRecord,
} from '@pokeworld/core';

export interface ContentSession {
  readonly contentVersion: string;
  getRecord<T>(familyId: string, recordId: string, codec: ContentRecordCodec<T>): Promise<T>;
  listRecordIds(familyId: string): readonly string[];
  getType(id: string): Promise<TypeRecord>;
  listTypes(): Promise<readonly TypeRecord[]>;
  getTypeChart(): Promise<TypeChart>;
  getNature(id: string): Promise<Nature>;
  listNatures(): Promise<readonly Nature[]>;
  getMove(id: string): Promise<MoveRecord>;
  listMoves(): Promise<readonly MoveRecord[]>;
  getAbility(id: string): Promise<AbilityRecord>;
  listAbilities(): Promise<readonly AbilityRecord[]>;
  getItem(id: string): Promise<ItemRecord>;
  listItems(): Promise<readonly ItemRecord[]>;
  getItemEconomyRow(itemId: string): Promise<ItemEconomyRecord>;
  listItemEconomy(): Promise<readonly ItemEconomyRecord[]>;
  getBattleRules(): Promise<BattleRules>;
}

function toTypeChart(rows: readonly TypeChartRow[]): TypeChart {
  const chart = {} as Record<TypeId, TypeChartRow>;
  for (const row of rows) chart[row.id] = row;
  return chart;
}

export async function openContent(
  manifest: unknown,
  source: ChunkSource,
): Promise<ContentSession> {
  const loader = ContentLoader.create(manifest, source);
  await loader.loadBoot();

  const listFamily = async <T>(
    familyId: string,
    codec: ContentRecordCodec<T>,
  ): Promise<readonly T[]> => {
    const ids = loader.listRecordIds(familyId);
    return Promise.all(ids.map((id) => loader.getRecord(familyId, id, codec)));
  };

  return {
    contentVersion: loader.contentVersion,
    getRecord: (familyId, recordId, codec) => loader.getRecord(familyId, recordId, codec),
    listRecordIds: (familyId) => loader.listRecordIds(familyId),
    getType: (id) => loader.getRecord(BASE_TABLE_FAMILY_IDS.types, id, typeRecordSchema),
    listTypes: () => listFamily(BASE_TABLE_FAMILY_IDS.types, typeRecordSchema),
    getTypeChart: async () =>
      toTypeChart(await listFamily(BASE_TABLE_FAMILY_IDS.typeChart, typeChartRowSchema)),
    getNature: (id) => loader.getRecord(BASE_TABLE_FAMILY_IDS.natures, id, natureSchema),
    listNatures: () => listFamily(BASE_TABLE_FAMILY_IDS.natures, natureSchema),
    getMove: (id) => loader.getRecord(MOVE_FAMILY_ID, id, moveRecordSchema),
    listMoves: () => listFamily(MOVE_FAMILY_ID, moveRecordSchema),
    getAbility: (id) =>
      loader.getRecord(ABILITY_FAMILY_ID, id, abilityRecordSchema),
    listAbilities: () => listFamily(ABILITY_FAMILY_ID, abilityRecordSchema),
    getItem: (id) => loader.getRecord(ITEM_FAMILY_ID, id, itemRecordSchema),
    listItems: () => listFamily(ITEM_FAMILY_ID, itemRecordSchema),
    getItemEconomyRow: (itemId) =>
      loader.getRecord(ITEM_ECONOMY_FAMILY_ID, itemId, itemEconomyRecordSchema),
    listItemEconomy: () => listFamily(ITEM_ECONOMY_FAMILY_ID, itemEconomyRecordSchema),
    getBattleRules: () =>
      loader.getRecord(BASE_TABLE_FAMILY_IDS.battleRules, BATTLE_RULES_ID, battleRulesSchema),
  };
}
