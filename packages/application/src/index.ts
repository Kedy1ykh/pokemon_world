import {
  ABILITY_FAMILY_ID,
  BASE_TABLE_FAMILY_IDS,
  BATTLE_RULES_ID,
  EVOLUTION_FAMILY_ID,
  EVOLUTION_GRAPH_FAMILY_ID,
  FORM_FAMILY_ID,
  GLASSHOUSE_EXHIBIT_FAMILY_ID,
  HABITAT_FAMILY_ID,
  ContentLoader,
  ContentLoaderError,
  ITEM_ECONOMY_FAMILY_ID,
  ITEM_FAMILY_ID,
  LEARNSET_FAMILY_ID,
  MOVE_FAMILY_ID,
  SPECIES_FAMILY_ID,
  WILD_ENTRY_FAMILY_ID,
  ZONE_APPEARANCE_FAMILY_ID,
  ZONE_FAMILY_ID,
  abilityRecordSchema,
  battleRulesSchema,
  canonicalEvolutionGraphRecordSchema,
  evolutionOutcomeSchema,
  formRuntimeRecordSchema,
  glasshouseExhibitRecordSchema,
  habitatRecordSchema,
  itemEconomyRecordSchema,
  itemRecordSchema,
  learnsetRecordSchema,
  moveRecordSchema,
  natureSchema,
  speciesRecordSchema,
  typeChartRowSchema,
  typeRecordSchema,
  wildEntryRecordSchema,
  zoneAppearanceRecordSchema,
  zoneRecordSchema,
  type BattleRules,
  type ChunkSource,
  type ContentRecordCodec,
  type AbilityRecord,
  type CanonicalEvolutionGraphRecord,
  type EvolutionOutcome,
  type FormRuntimeRecord,
  type GlasshouseExhibitRecord,
  type HabitatRecord,
  type ItemEconomyRecord,
  type ItemRecord,
  type LearnsetRecord,
  type MoveRecord,
  type Nature,
  type SpeciesRecord,
  type TypeChart,
  type TypeChartRow,
  type TypeId,
  type TypeRecord,
  type WildEntryRecord,
  type ZoneAppearanceRecord,
  type ZoneRecord,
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
  getSpecies(id: string): Promise<SpeciesRecord>;
  getSpeciesByDexNumber(dexNumber: number): Promise<SpeciesRecord>;
  listSpecies(): Promise<readonly SpeciesRecord[]>;
  getForm(key: string): Promise<FormRuntimeRecord>;
  listForms(): Promise<readonly FormRuntimeRecord[]>;
  getItem(id: string): Promise<ItemRecord>;
  listItems(): Promise<readonly ItemRecord[]>;
  getItemEconomyRow(itemId: string): Promise<ItemEconomyRecord>;
  listItemEconomy(): Promise<readonly ItemEconomyRecord[]>;
  getLearnset(id: string): Promise<LearnsetRecord>;
  listLearnsets(): Promise<readonly LearnsetRecord[]>;
  getFormLearnset(
    formKey: string,
    gender?: 'male' | 'female',
  ): Promise<LearnsetRecord>;
  getBattleRules(): Promise<BattleRules>;
  getHabitat(id: string): Promise<HabitatRecord>;
  listHabitats(): Promise<readonly HabitatRecord[]>;
  getZone(id: string): Promise<ZoneRecord>;
  listZones(): Promise<readonly ZoneRecord[]>;
  getWildEntry(id: string): Promise<WildEntryRecord>;
  listWildEntries(): Promise<readonly WildEntryRecord[]>;
  getZoneAppearance(id: string): Promise<ZoneAppearanceRecord>;
  listZoneAppearances(): Promise<readonly ZoneAppearanceRecord[]>;
  getGlasshouseExhibit(id: string): Promise<GlasshouseExhibitRecord>;
  listGlasshouseExhibits(): Promise<readonly GlasshouseExhibitRecord[]>;
  getEvolutionOutcome(id: string): Promise<EvolutionOutcome>;
  listEvolutionOutcomes(): Promise<readonly EvolutionOutcome[]>;
  getEvolutionGraphRecord(targetFormKey: string): Promise<CanonicalEvolutionGraphRecord>;
  listEvolutionGraphRecords(): Promise<readonly CanonicalEvolutionGraphRecord[]>;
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

  let speciesIndexPromise: Promise<{
    byDexNumber: Map<number, SpeciesRecord>;
    sorted: readonly SpeciesRecord[];
  }> | null = null;
  const loadSpeciesIndex = () => {
    if (speciesIndexPromise === null) {
      speciesIndexPromise = listFamily(SPECIES_FAMILY_ID, speciesRecordSchema).then(
        (records) => {
          const sorted = [...records].sort(
            (left, right) => left.dexNumber - right.dexNumber,
          );
          const byDexNumber = new Map<number, SpeciesRecord>();
          for (const species of sorted) byDexNumber.set(species.dexNumber, species);
          return { byDexNumber, sorted };
        },
      );
    }
    return speciesIndexPromise;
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
    getSpecies: (id) =>
      loader.getRecord(SPECIES_FAMILY_ID, id, speciesRecordSchema),
    getSpeciesByDexNumber: async (dexNumber) => {
      const index = await loadSpeciesIndex();
      const species = index.byDexNumber.get(dexNumber);
      if (species === undefined) {
        throw new ContentLoaderError(
          'CONTENT-UNKNOWN-RECORD',
          `Unknown species dex number "${dexNumber}".`,
        );
      }
      return species;
    },
    listSpecies: async () => (await loadSpeciesIndex()).sorted,
    getForm: (key) => loader.getRecord(FORM_FAMILY_ID, key, formRuntimeRecordSchema),
    listForms: () => listFamily(FORM_FAMILY_ID, formRuntimeRecordSchema),
    getItem: (id) => loader.getRecord(ITEM_FAMILY_ID, id, itemRecordSchema),
    listItems: () => listFamily(ITEM_FAMILY_ID, itemRecordSchema),
    getItemEconomyRow: (itemId) =>
      loader.getRecord(ITEM_ECONOMY_FAMILY_ID, itemId, itemEconomyRecordSchema),
    listItemEconomy: () => listFamily(ITEM_ECONOMY_FAMILY_ID, itemEconomyRecordSchema),
    getLearnset: (id) =>
      loader.getRecord(LEARNSET_FAMILY_ID, id, learnsetRecordSchema),
    listLearnsets: () => listFamily(LEARNSET_FAMILY_ID, learnsetRecordSchema),
    getFormLearnset: async (formKey, gender) => {
      const form = await loader.getRecord(
        FORM_FAMILY_ID,
        formKey,
        formRuntimeRecordSchema,
      );
      const genderLearnset =
        gender === undefined ? undefined : form.genderOverrides?.[gender]?.learnsetId;
      const learnsetId = genderLearnset ?? form.learnsetId;
      if (learnsetId === undefined) {
        throw new ContentLoaderError(
          'CONTENT-LEARNSET-MISSING',
          `Form "${formKey}" has no resolved learnset.`,
        );
      }
      return loader.getRecord(
        LEARNSET_FAMILY_ID,
        learnsetId,
        learnsetRecordSchema,
      );
    },
    getBattleRules: () =>
      loader.getRecord(BASE_TABLE_FAMILY_IDS.battleRules, BATTLE_RULES_ID, battleRulesSchema),
    getHabitat: (id) =>
      loader.getRecord(HABITAT_FAMILY_ID, id, habitatRecordSchema),
    listHabitats: () => listFamily(HABITAT_FAMILY_ID, habitatRecordSchema),
    getZone: (id) => loader.getRecord(ZONE_FAMILY_ID, id, zoneRecordSchema),
    listZones: () => listFamily(ZONE_FAMILY_ID, zoneRecordSchema),
    getWildEntry: (id) =>
      loader.getRecord(WILD_ENTRY_FAMILY_ID, id, wildEntryRecordSchema),
    listWildEntries: () => listFamily(WILD_ENTRY_FAMILY_ID, wildEntryRecordSchema),
    getZoneAppearance: (id) =>
      loader.getRecord(
        ZONE_APPEARANCE_FAMILY_ID,
        id,
        zoneAppearanceRecordSchema,
      ),
    listZoneAppearances: () =>
      listFamily(ZONE_APPEARANCE_FAMILY_ID, zoneAppearanceRecordSchema),
    getGlasshouseExhibit: (id) =>
      loader.getRecord(
        GLASSHOUSE_EXHIBIT_FAMILY_ID,
        id,
        glasshouseExhibitRecordSchema,
      ),
    listGlasshouseExhibits: () =>
      listFamily(GLASSHOUSE_EXHIBIT_FAMILY_ID, glasshouseExhibitRecordSchema),
    getEvolutionOutcome: (id) =>
      loader.getRecord(EVOLUTION_FAMILY_ID, id, evolutionOutcomeSchema),
    listEvolutionOutcomes: () =>
      listFamily(EVOLUTION_FAMILY_ID, evolutionOutcomeSchema),
    getEvolutionGraphRecord: (targetFormKey) =>
      loader.getRecord(
        EVOLUTION_GRAPH_FAMILY_ID,
        targetFormKey,
        canonicalEvolutionGraphRecordSchema,
      ),
    listEvolutionGraphRecords: () =>
      listFamily(EVOLUTION_GRAPH_FAMILY_ID, canonicalEvolutionGraphRecordSchema),
  };
}
