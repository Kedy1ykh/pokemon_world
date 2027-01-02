import {
  ABILITY_FAMILY_ID,
  ASSETS_FAMILY_ID,
  BASE_TABLE_FAMILY_IDS,
  BATTLE_RULES_ID,
  EVOLUTION_FAMILY_ID,
  EVOLUTION_GRAPH_FAMILY_ID,
  FORM_INDEX_FAMILY_ID,
  FORM_FAMILY_ID,
  GLASSHOUSE_EXHIBIT_FAMILY_ID,
  GYMS_FAMILY_ID,
  HABITAT_FAMILY_ID,
  ContentLoader,
  ContentLoaderError,
  ITEM_ECONOMY_FAMILY_ID,
  ITEM_FAMILY_ID,
  LEARNSET_FAMILY_ID,
  LEAGUE_FAMILY_ID,
  LIMITS_FAMILY_ID,
  MAPS_FAMILY_ID,
  MAP_INDEX_FAMILY_ID,
  MOVE_FAMILY_ID,
  RIVAL_BATTLES_FAMILY_ID,
  SPECIES_INDEX_FAMILY_ID,
  SPECIES_FAMILY_ID,
  STARTERS_FAMILY_ID,
  STARTER_SELECTION_FAMILY_ID,
  STARTER_SELECTION_RECORD_ID,
  TRAINER_CLASSES_FAMILY_ID,
  TRAINER_ROSTERS_FAMILY_ID,
  UNIQUE_SPECIES_FAMILY_ID,
  VARIANT_FORMS_FAMILY_ID,
  WILD_ENTRY_FAMILY_ID,
  ZONE_APPEARANCE_FAMILY_ID,
  ZONE_FAMILY_ID,
  abilityRecordSchema,
  assetEntrySchema,
  battleRulesSchema,
  canonicalEvolutionGraphRecordSchema,
  contentManifestSchema,
  evolutionOutcomeSchema,
  formIndexRecordSchema,
  formRuntimeRecordSchema,
  glasshouseExhibitRecordSchema,
  gymRecordSchema,
  leagueRecordSchema,
  habitatRecordSchema,
  itemEconomyRecordSchema,
  itemRecordSchema,
  learnsetRecordSchema,
  moveRecordSchema,
  mapIndexRecordSchema,
  natureSchema,
  rivalBattleRecordSchema,
  saveLimitRecordSchema,
  selectStarterPool,
  speciesIndexRecordSchema,
  speciesRecordSchema,
  starterPoolEntrySchema,
  starterSelectionRecordSchema,
  trainerClassRecordSchema,
  trainerRosterRecordSchema,
  runtimeMapSchema,
  typeChartRowSchema,
  typeRecordSchema,
  uniqueSpeciesFactSchema,
  variantFormFactSchema,
  wildEntryRecordSchema,
  zoneAppearanceRecordSchema,
  zoneRecordSchema,
  type BattleRules,
  type ChunkSource,
  type ContentManifest,
  type ContentRecordCodec,
  type AbilityRecord,
  type AssetEntryRecord,
  type CanonicalEvolutionGraphRecord,
  type EvolutionOutcome,
  type FormRuntimeRecord,
  type FormIndexRecord,
  type GlasshouseExhibitRecord,
  type GymRecord,
  type LeagueRecord,
  type RivalBattleRecord,
  type HabitatRecord,
  type ItemEconomyRecord,
  type ItemRecord,
  type LearnsetRecord,
  type MapIndexRecord,
  type MoveRecord,
  type Nature,
  type SaveLimitRecord,
  type SpeciesRecord,
  type RuntimeMapRecord,
  type SpeciesIndexRecord,
  type StarterPoolEntry,
  type StarterSelectionConfig,
  type TrainerClassRecord,
  type TrainerRosterRecord,
  type TypeChart,
  type TypeChartRow,
  type TypeId,
  type TypeRecord,
  type UniqueSpeciesFact,
  type VariantFormFact,
  type WildEntryRecord,
  type ZoneAppearanceRecord,
  type ZoneRecord,
} from '@pokeworld/core';

export interface ContentSession {
  readonly contentVersion: string;
  readonly manifest: ContentManifest;
  getRecord<T>(familyId: string, recordId: string, codec: ContentRecordCodec<T>): Promise<T>;
  listRecordIds(familyId: string): readonly string[];
  /** Manifest ids of the lazy map records (loading one map loads one chunk). */
  listMapIds(): readonly string[];
  getMap(id: string): Promise<RuntimeMapRecord>;
  getMapIndex(id: string): Promise<MapIndexRecord>;
  listMapIndexes(): Promise<readonly MapIndexRecord[]>;
  getAsset(assetId: string): Promise<AssetEntryRecord>;
  listAssets(): Promise<readonly AssetEntryRecord[]>;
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
  getSpeciesIndex(id: string): Promise<SpeciesIndexRecord>;
  getSpeciesIndexByDexNumber(dexNumber: number): Promise<SpeciesIndexRecord>;
  listSpeciesIndex(): Promise<readonly SpeciesIndexRecord[]>;
  getForm(key: string): Promise<FormRuntimeRecord>;
  listForms(): Promise<readonly FormRuntimeRecord[]>;
  getFormIndex(key: string): Promise<FormIndexRecord>;
  listFormIndex(): Promise<readonly FormIndexRecord[]>;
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
  getStarter(id: string): Promise<StarterPoolEntry>;
  listStarters(): Promise<readonly StarterPoolEntry[]>;
  getStarterSelection(): Promise<StarterSelectionConfig>;
  selectStarters(
    config?: StarterSelectionConfig,
  ): Promise<readonly StarterPoolEntry[]>;
  getLimit(id: string): Promise<SaveLimitRecord>;
  listLimits(): Promise<readonly SaveLimitRecord[]>;
  getUniqueSpecies(id: string): Promise<UniqueSpeciesFact>;
  listUniqueSpecies(): Promise<readonly UniqueSpeciesFact[]>;
  getVariantForm(id: string): Promise<VariantFormFact>;
  listVariantForms(): Promise<readonly VariantFormFact[]>;
  getGym(id: string): Promise<GymRecord>;
  listGyms(): Promise<readonly GymRecord[]>;
  getLeagueRecord(id: string): Promise<LeagueRecord>;
  listLeagueRecords(): Promise<readonly LeagueRecord[]>;
  getRivalBattle(id: string): Promise<RivalBattleRecord>;
  listRivalBattles(): Promise<readonly RivalBattleRecord[]>;
  getTrainerClass(id: string): Promise<TrainerClassRecord>;
  listTrainerClasses(): Promise<readonly TrainerClassRecord[]>;
  getTrainerRoster(id: string): Promise<TrainerRosterRecord>;
  listTrainerRosters(): Promise<readonly TrainerRosterRecord[]>;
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
  const validatedManifest = contentManifestSchema.parse(manifest);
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
  const findSpeciesIndexByDexNumber = async (
    dexNumber: number,
  ): Promise<SpeciesIndexRecord> => {
    const entries = await listFamily(
      SPECIES_INDEX_FAMILY_ID,
      speciesIndexRecordSchema,
    );
    const entry = entries.find((candidate) => candidate.dexNumber === dexNumber);
    if (entry === undefined) {
      throw new ContentLoaderError(
        'CONTENT-UNKNOWN-RECORD',
        `Unknown species dex number "${dexNumber}".`,
      );
    }
    return entry;
  };

  return {
    contentVersion: loader.contentVersion,
    manifest: validatedManifest,
    getRecord: (familyId, recordId, codec) => loader.getRecord(familyId, recordId, codec),
    listRecordIds: (familyId) => loader.listRecordIds(familyId),
    listMapIds: () => loader.listRecordIds(MAPS_FAMILY_ID),
    getMap: (id) => loader.getRecord(MAPS_FAMILY_ID, id, runtimeMapSchema),
    getMapIndex: (id) =>
      loader.getRecord(MAP_INDEX_FAMILY_ID, id, mapIndexRecordSchema),
    listMapIndexes: () => listFamily(MAP_INDEX_FAMILY_ID, mapIndexRecordSchema),
    getAsset: (assetId) =>
      loader.getRecord(ASSETS_FAMILY_ID, assetId, assetEntrySchema),
    listAssets: () => listFamily(ASSETS_FAMILY_ID, assetEntrySchema),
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
      const entry = await findSpeciesIndexByDexNumber(dexNumber);
      return loader.getRecord(SPECIES_FAMILY_ID, entry.id, speciesRecordSchema);
    },
    listSpecies: async () => (await loadSpeciesIndex()).sorted,
    getSpeciesIndex: (id) =>
      loader.getRecord(SPECIES_INDEX_FAMILY_ID, id, speciesIndexRecordSchema),
    getSpeciesIndexByDexNumber: findSpeciesIndexByDexNumber,
    listSpeciesIndex: () =>
      listFamily(SPECIES_INDEX_FAMILY_ID, speciesIndexRecordSchema),
    getForm: (key) => loader.getRecord(FORM_FAMILY_ID, key, formRuntimeRecordSchema),
    listForms: () => listFamily(FORM_FAMILY_ID, formRuntimeRecordSchema),
    getFormIndex: (key) =>
      loader.getRecord(FORM_INDEX_FAMILY_ID, key, formIndexRecordSchema),
    listFormIndex: () => listFamily(FORM_INDEX_FAMILY_ID, formIndexRecordSchema),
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
        FORM_INDEX_FAMILY_ID,
        formKey,
        formIndexRecordSchema,
      );
      const genderLearnset =
        gender === undefined ? undefined : form.genderLearnsetIds?.[gender];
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
    getStarter: (id) =>
      loader.getRecord(STARTERS_FAMILY_ID, id, starterPoolEntrySchema),
    listStarters: () =>
      listFamily(STARTERS_FAMILY_ID, starterPoolEntrySchema),
    getStarterSelection: async () => {
      const record = await loader.getRecord(
        STARTER_SELECTION_FAMILY_ID,
        STARTER_SELECTION_RECORD_ID,
        starterSelectionRecordSchema,
      );
      return record.selection;
    },
    selectStarters: async (config) => {
      const pool = await listFamily(STARTERS_FAMILY_ID, starterPoolEntrySchema);
      const selection =
        config ??
        (
          await loader.getRecord(
            STARTER_SELECTION_FAMILY_ID,
            STARTER_SELECTION_RECORD_ID,
            starterSelectionRecordSchema,
          )
        ).selection;
      return selectStarterPool(pool, selection);
    },
    getLimit: (id) =>
      loader.getRecord(LIMITS_FAMILY_ID, id, saveLimitRecordSchema),
    listLimits: () => listFamily(LIMITS_FAMILY_ID, saveLimitRecordSchema),
    getUniqueSpecies: (id) =>
      loader.getRecord(UNIQUE_SPECIES_FAMILY_ID, id, uniqueSpeciesFactSchema),
    listUniqueSpecies: () =>
      listFamily(UNIQUE_SPECIES_FAMILY_ID, uniqueSpeciesFactSchema),
    getVariantForm: (id) =>
      loader.getRecord(VARIANT_FORMS_FAMILY_ID, id, variantFormFactSchema),
    listVariantForms: () =>
      listFamily(VARIANT_FORMS_FAMILY_ID, variantFormFactSchema),
    getGym: (id) => loader.getRecord(GYMS_FAMILY_ID, id, gymRecordSchema),
    listGyms: () => listFamily(GYMS_FAMILY_ID, gymRecordSchema),
    getLeagueRecord: (id) =>
      loader.getRecord(LEAGUE_FAMILY_ID, id, leagueRecordSchema),
    listLeagueRecords: () =>
      listFamily(LEAGUE_FAMILY_ID, leagueRecordSchema),
    getRivalBattle: (id) =>
      loader.getRecord(RIVAL_BATTLES_FAMILY_ID, id, rivalBattleRecordSchema),
    listRivalBattles: () =>
      listFamily(RIVAL_BATTLES_FAMILY_ID, rivalBattleRecordSchema),
    getTrainerClass: (id) =>
      loader.getRecord(TRAINER_CLASSES_FAMILY_ID, id, trainerClassRecordSchema),
    listTrainerClasses: () =>
      listFamily(TRAINER_CLASSES_FAMILY_ID, trainerClassRecordSchema),
    getTrainerRoster: (id) =>
      loader.getRecord(TRAINER_ROSTERS_FAMILY_ID, id, trainerRosterRecordSchema),
    listTrainerRosters: () =>
      listFamily(TRAINER_ROSTERS_FAMILY_ID, trainerRosterRecordSchema),
  };
}

export * from './audio';
export * from './autosave';
export * from './gameplay';
export * from './battle';
export {
  APP_MESSAGE_CODES,
  appMessage,
  type AppMessage,
  type AppMessageCode,
} from './state/messages';
export {
  APP_PHASES,
  APP_SCREENS,
  MENU_BLOCKERS,
  MENU_SCREENS,
  createDefaultMenuFeatures,
  createInitialAppState,
  emptySlotStatuses,
  isMenuScreen,
  type AppPhase,
  type AppScreen,
  type AppState,
  type ImportState,
  type MenuBlocker,
  type MenuFeatures,
  type MenuScreen,
  type PendingWrite,
  type SaveStatus,
  type BattleRuntimeState,
  type BattleRewardRuntimeState,
  type EvolutionBeat,
  type EvolutionRefusalState,
  type EvolutionRuntimeState,
  type EvolutionSceneState,
  type PendingEvolutionState,
  type ProgressBoxState,
  type WorldInteractionState,
  type WorldRuntimeState,
  type WritePurpose,
} from './state/app-state';
export {
  HANDOFF_STAGES,
  emptyMessageLogRuntime,
  type DialogueRuntimeState,
  type HandoffStage,
  type MessageLogRuntimeState,
} from './state/dialogue';
export {
  dialogueFactsFromSave,
  loadDialogueCatalog,
  type DialogueCatalog,
  type DialogueFactOverrides,
  type DialogueInteractionQuery,
} from './dialogue/catalog';
export {
  initialFlagIds,
  loadQuestCatalog,
  uniqueEncounterLevel,
  type QuestCatalog,
} from './quests/catalog';
export {
  scriptSpeakerIds,
  startDialogueScript,
  statementSpeakerIds,
  type StartedDialogue,
} from './dialogue/runtime';
export type { AppCommand, AppEffect } from './commands/commands';
export {
  handleAppCommand,
  type AppCommandContext,
  type CommandOutcome,
} from './handlers/app-handlers';
export {
  createDefaultDeviceSettings,
  normalizeDeviceSettings,
  DIALOGUE_AUTO_ADVANCE,
  DIALOGUE_TEXT_SPEEDS,
  TEXT_SCALES,
  updateDeviceAccessibility,
  updateDeviceAudio,
  updateDeviceBattle,
  updateDeviceControls,
  updateDeviceDialogue,
  updateDeviceTutorials,
  resetDeviceTutorials,
  resetDeviceControls,
  DEVICE_SETTINGS_SCHEMA_VERSION,
  type AccessibilitySettings,
  type BattleSettings,
  type DialogueAutoAdvance,
  type DialogueSettings,
  type DialogueTextSpeed,
  type DeviceSettings,
  type TextScale,
  type TutorialSettings,
} from './device-settings';
export {
  DEFAULT_CONTROL_BINDINGS,
  DEFAULT_KEY_BINDINGS,
  FIXED_ARROW_DIRECTIONS,
  FIXED_MENU_ALIAS,
  INPUT_ACTIONS,
  actionForCode,
  actionsForCode,
  actionsForEvent,
  ariaKeyShortcut,
  controlKeyLabel,
  directionForCode,
  findControlConflict,
  fixedAliasAllowsAction,
  fixedArrowDirectionForCode,
  isFixedActivateCode,
  isFixedActivateEvent,
  isFixedAliasCode,
  isInteractCode,
  isKeyboardCode,
  isRunCode,
  keyboardCodeFromEvent,
  normalizeControlBindings,
  setControlBinding,
  type ControlBinding,
  type ControlBindingSource,
  type ControlBindings,
  type ControlConflict,
  type ControlSlot,
  type InputAction,
  type KeyBinding,
  type KeyboardLikeEvent,
  type SetControlBindingResult,
} from './controls';
export type {
  Clock,
  IdGenerator,
  SaveImportInspection,
  SaveImportInspectionFailure,
  SaveImportInspectionSuccess,
  SaveReadOutcome,
  SaveReadResult,
  SaveService,
  SaveWriteFailure,
  SaveWriteFailureReason,
  SaveWriteResult,
  SaveWriteSuccess,
} from './ports';
export {
  OfflineContentError,
  type OfflineAbortSignal,
  type OfflineContentErrorCode,
  type OfflineContentService,
  type OfflineContentSource,
  type OfflineContentStatus,
  type OfflineDownloadOptions,
  type OfflineDownloadProgress,
} from './offline';
export {
  createAppController,
  type AppController,
  type AutosaveOptions,
  type CreateAppControllerOptions,
  type StarterHandoffConfig,
} from './orchestration/controller';
export { createCommandStore, createStore, type CommandOutcome as StoreCommandOutcome, type CommandStore, type Store } from './store';
export {
  selectCanRetrySave,
  selectChosenStarterName,
  selectImportTarget,
  selectIsStarterPending,
  selectSlot,
  selectSlots,
  selectStarterCandidates,
} from './selectors/title';
export {
  selectDialogueClock,
  selectDialogueSettings,
  selectDialogueView,
  selectMessageLog,
  selectMessageLogState,
  type DialoguePresentationSettings,
  type DialoguePromptView,
  type DialogueView,
  type MessageLogView,
} from './selectors/dialogue';
export {
  selectAccessibilitySettings,
  selectBattleSettings,
  selectControlBindings,
  selectTutorialSettings,
} from './selectors/settings';
export {
  TUTORIAL_MOMENTS,
  type TutorialFieldTaskStage,
  type TutorialMoment,
  type TutorialPrompt,
  type TutorialPromptCatalog,
  type TutorialSurface,
  type TutorialTrigger,
} from './tutorial/catalog';
export { FIRST_HOUR_TUTORIAL_CATALOG } from './tutorial/first-hour';
export { selectTutorialPrompt } from './tutorial/runtime';
export {
  selectBikeDashUnlocked,
  selectAmbienceId,
  selectFieldMusicId,
  selectFollower,
  selectFollowerView,
  selectOverworldFreeControl,
  selectWorldMusicId,
  selectWorldPresentation,
  selectZoneLabel,
  type FollowerActor,
  type FollowerHideReason,
  type FollowerView,
  type WorldPresentation,
} from './selectors/world';
export {
  findMapIndex,
  findNpcMapIndex,
  findStartMapIndex,
  loadWorldCatalog,
  locationKey,
  type LoadWorldCatalogOptions,
  type WorldArt,
  type WorldCatalog,
  type WorldOverworldSprite,
} from './world/catalog';
export {
  installWorldAudioDirector,
  type WorldAudioDirectorOptions,
} from './world/audio-director';
export {
  findFieldTaskStepAt,
  findShopAt,
  loadServiceCatalog,
  serviceTargetFor,
  type ServiceCatalog,
  type ServiceTarget,
} from './world/services';
export {
  findGymAt,
  loadGymCatalog,
  type GymCatalog,
} from './world/gyms';
export {
  findLeagueAt,
  findFieldLeadAt,
  findLeagueRecordAt,
  leagueOpponents,
  loadLeagueCatalog,
  type LeagueCatalog,
} from './world/league';
export {
  findRivalAt,
  loadRivalCatalog,
  type RivalCatalog,
} from './world/rivals';
export {
  findTrainerPlacementAt,
  findTrainerRoster,
  loadTrainerCatalog,
  selectOrdinaryTrainerRoster,
  type OrdinaryTrainerBattleSelection,
  type TrainerCatalog,
} from './world/trainers';
export {
  findMiniBossAt,
  miniBossBattleState,
  miniBossTrialBeat,
  selectMiniBossBattle,
  type ClassTrainerBattleRef,
  type MiniBossBattleSelection,
  type MiniBossBattleState,
} from './world/miniBosses';
export { loadSaveContentFacts } from './save/content-facts';
export {
  buildStarterCandidateViews,
  loadStarterCatalog,
  starterPoolFacts,
  type LoadStarterCatalogOptions,
  type StarterCandidateView,
  type StarterCatalog,
  type StarterEvolutionNode,
  type StarterLocationView,
  type StarterMoveView,
  type StarterSpeciesView,
} from './starter/catalog';


export {
  loadMenuCatalog,
  type LoadMenuCatalogOptions,
  type MenuAbilityInfo,
  type MenuCatalog,
  type MenuItemInfo,
  type MenuSkin,
  type MenuShopStockView,
  type MenuShopView,
} from './menu/catalog';
export {
  UI_SCREEN_ART_KEYS,
  uiScreenArtAssetId,
  type UiScreenArtKey,
} from './menu/screen-art';
export {
  POKEDEX_CATEGORIES,
  loadPokedexCatalog,
  pokedexCategoryOf,
  pokedexCategoriesOf,
  type PokedexAbilityFact,
  type PokedexCatalog,
  type PokedexCategory,
  type PokedexEvolutionFact,
  type PokedexFormFact,
  type PokedexSpeciesFact,
} from './pokedex/catalog';
export {
  selectHealingScreenView,
  selectMapScreenView,
  selectShopScreenView,
  type FastTravelBlockCode,
  type HealingPartyView,
  type HealingScreenView,
  type MapFogView,
  type MapPinView,
  type MapScreenView,
  type MapSiteView,
  type MapWaypointView,
  type ShopBuyRowView,
  type ShopScreenView,
  type ShopSellRowView,
} from './selectors/services';
export {
  selectJournalView,
} from './selectors/journal';
export {
  creditsOfferPending,
  creditsSeenPending,
  selectCompletionView,
  type CompletionStatsView,
  type CompletionTrackView,
  type CompletionView,
  type CompletionViewOptions,
} from './selectors/completion';
export {
  DEFAULT_POKEDEX_FILTERS,
  POKEDEX_STATUS_FILTERS,
  pokedexNumberLabel,
  selectPokedexDetailView,
  selectPokedexIndexView,
  selectPokedexVariantChecklist,
  type PokedexDetailView,
  type PokedexEntryView,
  type PokedexFilters,
  type PokedexFormDetailView,
  type PokedexIndexView,
  type PokedexStatusFilter,
  type PokedexVariantChecklistItem,
  type PokedexVariantChecklistView,
  type PokedexVariantFlagView,
} from './selectors/pokedex';
export {
  PAUSE_ENTRY_IDS,
  PAUSE_FOOTER_ENTRY_IDS,
  menuScreenFeature,
  selectBagView,
  selectMoveLearnTargets,
  selectMoveReminderMoves,
  selectPauseAvailability,
  selectPauseEntries,
  selectPartyView,
  selectSaveAvailability,
  selectSaveScreen,
  selectStorageView,
  type BagCategoryId,
  type BagCategoryView,
  type BagItemDisabledReason,
  type BagItemView,
  type BagView,
  type MenuAvailability,
  type MenuBlockReason,
  type MenuFormChangeView,
  type MenuMonView,
  type MenuMonReleaseBlock,
  type MenuMoveView,
  type MoveLearnSource,
  type MoveLearnTargetBlock,
  type MoveLearnTargetView,
  type MoveReminderMoveView,
  type PartyView,
  type PauseEntry,
  type PauseEntryId,
  type PauseFooterEntryId,
  type SaveScreenView,
  type StorageBoxView,
  type StorageBoxTargetView,
  type StorageMonView,
  type StorageView,
} from './selectors/menus';
