import {
  BASE_TABLE_FAMILY_IDS,
  BATTLE_RULES_ID,
  ContentLoader,
  MOVE_FAMILY_ID,
  battleRulesSchema,
  moveRecordSchema,
  natureSchema,
  typeChartRowSchema,
  typeRecordSchema,
  type BattleRules,
  type ChunkSource,
  type ContentRecordCodec,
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
    getBattleRules: () =>
      loader.getRecord(BASE_TABLE_FAMILY_IDS.battleRules, BATTLE_RULES_ID, battleRulesSchema),
  };
}
