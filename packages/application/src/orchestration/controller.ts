import {
  applyAction,
  applyQuestEffects,
  advanceQuests,
  conditionFactsFromSave,
  computePostBattleEvolutionOffers,
  createBattle,
  discoverQuestInSnapshot,
  encounterNodesFromMap,
  fieldLeadBattleState,
  hasBadge,
  interactionCandidates,
  leagueBattleState,
  miniBossWinFlag,
  ordinaryTrainerFlags,
  interactionLabel,
  playerStartSpawn,
  positionAnchorId,
  PRODUCTION_QUEST_HANDLER_IMPLEMENTATIONS,
  PRODUCTION_QUEST_HANDLER_REGISTRY,
  resolveVisibleSpawns,
  rivalBattleState,
  recordLeagueChampionVictory,
  runQuestHandler,
  resolveAnchor,
  zoneWeatherForPhase,
  commitStarterChoice,
  createStarterPendingSnapshot,
  rollRivalStarter,
  rollStarterCandidates,
  saveExportFilename,
  serializeSaveFile,
  SAVE_SLOT_IDS,
  touchSaveSnapshot,
  seededPrng,
  type ActiveSpawn,
  type ActiveUniqueSpawn,
  type AcquisitionMetadata,
  type BattleAction,
  type BattleBackdropArchetype,
  type BattleContent,
  type BattleInit,
  type BattleKind,
  type BattleOutcome,
  type BattleState,
  type EvolutionContext,
  type SaveContentFacts,
  type SaveSlotId,
  type SaveSnapshot,
  type StarterRandomSource,
  type GameContent,
  type Effect,
  type Interaction,
  type LocationState,
  type MapTransitionTarget,
  type RuntimeMapRecord,
  type RuntimeMapObject,
  type SpawnRuntimeState,
  type StageAction,
  type WildEntryRecord,
  type ZoneAppearanceRecord,
  type TrainerRosterRecord,
} from '@pokeworld/core';
import {
  createAutosaveScheduler,
  type AutosaveScheduler,
  type AutosaveSchedulerOptions,
  type AutosaveTrigger,
} from '../autosave';
import type { AudioService } from '../audio';
import {
  acquireUniqueInSnapshot,
  commitEvolution,
  createBattleRewardSession,
  consumeThrownBall,
  consumeUsedBagItem,
  evolutionBattleFacts,
  grantGimmighoulChestCoins,
  isGimmighoulChest,
  markObservedSpecies,
  resolveActiveUniqueSpawns,
  type BattleRewardSession,
  type GameplaySaveHost,
} from '../gameplay';
import {
  battleActionOptions,
  buildClassTrainerBattleInit,
  buildFieldLeadBattleInit,
  buildLeagueBattleInit,
  buildRivalBattleInit,
  buildTrainerBattleInit,
  buildWildBattleInit,
} from '../battle/init';
import {
  backdropArchetypeForHabitat,
  backdropArchetypeForZone,
} from '../battle/backdrops';
import { buildBattleBeats } from '../battle/presentation';
import type { MoveLearnDecision } from '@pokeworld/core';
import type { AppCommand, AppEffect } from '../commands/commands';
import {
  createDefaultDeviceSettings,
  normalizeDeviceSettings,
  type DeviceSettings,
} from '../device-settings';
import { handleAppCommand } from '../handlers/app-handlers';
import {
  selectAccessibilitySettings,
  selectBattleSettings,
} from '../selectors/settings';
import {
  startDialogueScript,
  statementSpeakerIds,
  type DialogueFactOverrides,
  type DialogueCatalog,
} from '../dialogue';
import { initialFlagIds, type QuestCatalog } from '../quests/catalog';
import type {
  Clock,
  IdGenerator,
  SaveReadResult,
  SaveService,
  SaveWriteFailureReason,
  SaveWriteResult,
} from '../ports';
import { createCommandStore, type Store } from '../store';
import {
  createInitialAppState,
  type AppState,
  type WritePurpose,
} from '../state/app-state';
import {
  starterPoolFacts,
  type StarterCatalog,
} from '../starter/catalog';
import {
  findMapIndex,
  findStartMapIndex,
  weatherForLocation,
  type WorldCatalog,
} from '../world/catalog';
import {
  findFieldTaskStepAt,
  findShopAt,
  serviceTargetFor,
  type ServiceCatalog,
} from '../world/services';
import { findGymAt, type GymCatalog } from '../world/gyms';
import {
  findFieldLeadAt,
  findLeagueAt,
  type LeagueCatalog,
} from '../world/league';
import { findRivalAt, type RivalCatalog } from '../world/rivals';
import {
  findMiniBossAt,
  miniBossBattleState,
  selectMiniBossBattle,
  type ClassTrainerBattleRef,
} from '../world/miniBosses';
import {
  findTrainerPlacementAt,
  selectOrdinaryTrainerRoster,
  type TrainerCatalog,
} from '../world/trainers';

export interface AutosaveOptions {
  readonly debounceMs?: number;
  readonly setTimer?: (callback: () => void, ms: number) => unknown;
  readonly clearTimer?: (handle: unknown) => void;
  /** Observer for settled autosave writes; the controller still owns the write. */
  readonly onSettled?: AutosaveSchedulerOptions['onSettled'];
}

export interface CreateAppControllerOptions {
  readonly save: SaveService;
  readonly catalog: StarterCatalog;
  readonly facts: SaveContentFacts;
  readonly clock: Clock;
  readonly random: StarterRandomSource;
  readonly ids: IdGenerator;
  /**
   * The map index + lazy map loader. A build without a world catalog (the
   * title/save test harnesses) keeps every world command a no-op.
   */
  readonly world?: WorldCatalog;
  /** Dialogue/interaction content lookup; absent keeps the title-only harness. */
  readonly dialogue?: DialogueCatalog;
  /**
   * The real new-game handoff: the script id and the location that completing
   * it resolves and commits. Supplied by the composition root from content.
   */
  readonly handoff?: StarterHandoffConfig;
  /** A scene-side consumer for the stage statements a dialogue crossed. */
  readonly onDialogueStage?: (
    scriptId: string,
    actions: readonly StageAction[],
  ) => void;
  /** Content facts for pure menu rules (item use, summaries). */
  readonly game?: GameContent;
  /**
   * Lazy headless battle content. The composition root passes
   * `loadBattleContent(session)`; tests may inject a fixture. Absent means
   * no battle can start.
   */
  readonly battleContent?: () => Promise<BattleContent>;
  /** Authored field services: shops and field tasks. */
  readonly services?: ServiceCatalog;
  /** Authored gym battles: fixed rosters, Boss plans, and badges. */
  readonly gyms?: GymCatalog;
  /** Authored rival battles: fixed partners, rolled starter ace, win flags. */
  readonly rivals?: RivalCatalog;
  /** Authored League gauntlet: Elite Four and Champion fixed Boss battles. */
  readonly league?: LeagueCatalog;
  /** Authored ordinary-trainer classes and rosters for class-roster battles. */
  readonly trainers?: TrainerCatalog;
  /** Authored quest family: definitions, flags, and exclusive groups. */
  readonly quests?: QuestCatalog;
  /** The device audio port; settings changes are applied here. */
  readonly audio?: AudioService;
  /** Writes the exported JSON text to a user-visible download/file. */
  readonly download?: (file: { filename: string; text: string }) => void;
  readonly autosave?: AutosaveOptions;
}

export interface StarterHandoffConfig {
  readonly scriptId: string;
  readonly location: LocationState;
}

export interface AppController {
  readonly store: Store<AppState>;
  /** Resolves after the initial slot listing settles. */
  readonly ready: Promise<void>;
  dispatch(command: AppCommand): void;
  /** The current in-memory journey snapshot, or null outside a journey. */
  currentSnapshot(): SaveSnapshot | null;
  /** Replace the in-memory snapshot; gameplay commits it through autosave. */
  applySnapshot(snapshot: SaveSnapshot): void;
  /** Gameplay code calls this after each accepted #25 trigger. */
  triggerAutosave(trigger: AutosaveTrigger): void;
  /**
   * Trigger an accepted autosave and resolve when it has been written.
   * Battle-end rewards use this before queued evolutions are offered.
   */
  commitAutosave(trigger: AutosaveTrigger): Promise<SaveWriteResult>;
  flushAutosave(): Promise<void>;
  dispose(): void;
}

function failure(
  slotId: SaveSlotId,
  reason: SaveWriteFailureReason,
  message: string,
): SaveWriteResult {
  return { ok: false, slotId, reason, message };
}

/**
 * Compose the pure command handler with the real services: content/random
 * for new-game and starter commits, the save service for persistence, the
 * clock for user-facing timestamps, and the debounced autosave scheduler.
 */
export function createAppController(
  options: CreateAppControllerOptions,
): AppController {
  const {
    save,
    catalog,
    facts,
    clock,
    random,
    ids,
    world: worldCatalog,
    dialogue: dialogueCatalog,
    handoff,
    onDialogueStage,
    game,
    services,
    gyms,
    rivals,
    league,
    trainers,
    quests,
  } = options;
  const commandStore = createCommandStore<AppState, AppCommand, AppEffect>(
    createInitialAppState(),
    (state, command) =>
      handleAppCommand(state, command, {
        facts,
        ...(game === undefined ? {} : { game }),
        ...(services === undefined ? {} : { services }),
        ...(quests === undefined ? {} : { quests }),
        ...(worldCatalog === undefined ? {} : { world: worldCatalog }),
      }),
  );
  const { store } = commandStore;
  let disposed = false;

  function dispatch(command: AppCommand): void {
    if (disposed) return;
    const effects = commandStore.dispatch(command);
    for (const effect of effects) void interpret(effect);
  }

  interface BattleRuntime {
    readonly content: BattleContent;
    readonly rng: ReturnType<typeof seededPrng>;
    readonly spawn: ActiveSpawn | ActiveUniqueSpawn | null;
    readonly gymId: string | null;
    readonly rivalId: string | null;
    readonly leagueId: string | null;
    readonly fieldLeadId: string | null;
    readonly classTrainer: ClassTrainerBattleRef | null;
    readonly kind: BattleKind;
    readonly battleId: string;
    outcome: BattleOutcome | null;
    rewardSession: BattleRewardSession | null;
    evolutionContext: EvolutionContext;
  }
  let battleContentPromise: Promise<BattleContent> | null = null;
  let battleRuntime: BattleRuntime | null = null;
  let deferredEvolution: {
    readonly outcome: BattleOutcome;
    readonly context: EvolutionContext;
  } | null = null;

  /**
   * The narrow write surface gameplay orchestration receives. The controller
   * stays the only writer and every commit goes through the autosave path.
   */
  const host: GameplaySaveHost = {
    currentSnapshot: () => store.getState().save,
    applySnapshot: (snapshot) => {
      dispatch({ type: 'internal.gameplaySnapshot', snapshot });
    },
    commitAutosave: (trigger) => commitAutosaveInternal(trigger),
  };

  function battleSeed(): number {
    return random.nextUint32();
  }

  async function getBattleContent(): Promise<BattleContent> {
    if (options.battleContent === undefined) {
      throw new Error('No battle content provider is configured.');
    }
    if (battleContentPromise === null) {
      battleContentPromise = options.battleContent();
    }
    return battleContentPromise;
  }

  function failBattle(): void {
    battleRuntime = null;
    dispatch({ type: 'internal.battleFailed' });
  }

  function battleCueFor(kind: BattleKind): string {
    return kind === 'trainer' ? 'music:battle-trainer' : 'music:battle-wild';
  }

  interface TrainerBattleStart {
    readonly content: BattleContent;
    readonly init: BattleInit;
    readonly battleId: string;
    readonly backdrop: BattleBackdropArchetype;
    readonly gymId: string | null;
    readonly rivalId: string | null;
    readonly leagueId: string | null;
    readonly fieldLeadId: string | null;
    readonly classTrainer: ClassTrainerBattleRef | null;
    readonly observedSpeciesIds: readonly string[];
  }

  /**
   * Shared tail of every authored trainer battle start: mark the roster seen,
   * create the engine battle, publish the battle state, and start its music.
   * Returns false when the built battle has no sendable active opponent.
   */
  function startTrainerBattleRuntime(start: TrainerBattleStart): boolean {
    markObservedSpecies(host, start.observedSpeciesIds);
    const rng = seededPrng(battleSeed());
    const created = createBattle(start.init, start.content, rng);
    const activeOpponent =
      created.state.opponent.party[created.state.opponent.activeIndex];
    if (activeOpponent === undefined) return false;
    battleRuntime = {
      content: start.content,
      rng,
      spawn: null,
      gymId: start.gymId,
      rivalId: start.rivalId,
      leagueId: start.leagueId,
      fieldLeadId: start.fieldLeadId,
      classTrainer: start.classTrainer,
      kind: start.init.kind,
      battleId: start.battleId,
      outcome: null,
      rewardSession: null,
      evolutionContext: {},
    };
    dispatch({
      type: 'internal.battleStarted',
      battleId: start.battleId,
      kind: start.init.kind,
      spawnId: null,
      backdrop: start.backdrop,
      opponentSpeciesId: activeOpponent.speciesId,
      opponentFormKey: activeOpponent.formKey,
      state: created.state,
      beats: buildBattleBeats(created.events, {
        state: created.state,
        content: start.content,
        reducedMotion: selectAccessibilitySettings(store.getState()).reducedMotion,
      }),
    });
    try {
      void options.audio?.playMusic(battleCueFor(start.init.kind));
    } catch {
      // Audio is best-effort; the battle still runs.
    }
    return true;
  }

  /** Start one battle from a visible spawn; the save is not written yet. */
  async function startBattle(spawnId: string): Promise<void> {
    const state = store.getState();
    if (
      state.battle !== null ||
      state.save === null ||
      state.world === null ||
      game === undefined
    ) {
      failBattle();
      return;
    }
    const uniqueSpawn = (state.world.spawns.uniqueSpawns ?? []).find(
      (candidate) => candidate.spawnId === spawnId,
    );
    const wildSpawn = state.world.spawns.spawns.find(
      (candidate) => candidate.spawnId === spawnId,
    );
    const spawn = uniqueSpawn ?? wildSpawn;
    if (spawn === undefined) {
      failBattle();
      return;
    }
    try {
      const content = await getBattleContent();
      let abilityGuarantee: string | undefined;
      if (wildSpawn !== undefined) {
        try {
          abilityGuarantee = (
            await worldCatalog?.loadAppearance(wildSpawn.appearanceId)
          )?.abilityGuarantee;
        } catch {
          abilityGuarantee = undefined;
        }
      }
      const latest = store.getState();
      if (
        latest.save === null ||
        latest.world === null ||
        latest.battle !== null
      ) {
        failBattle();
        return;
      }
      const battleId = ids.next('battle');
      // Wild battles use the spawn's authored habitat; unique confrontations
      // use the current zone's stage.
      const backdrop =
        wildSpawn === undefined
          ? backdropArchetypeForZone(
              worldCatalog?.zonesById[latest.world.zoneId],
            )
          : backdropArchetypeForHabitat(
              worldCatalog?.habitatsById[wildSpawn.habitatId],
            );
      const init = buildWildBattleInit({
        battleId,
        save: latest.save,
        encounter: {
          spawn: {
            spawnId: spawn.spawnId,
            speciesId: spawn.speciesId,
            formKey: spawn.formKey,
            level: spawn.level,
          },
          ...(abilityGuarantee === undefined ? {} : { abilityGuarantee }),
        },
        ...(uniqueSpawn === undefined ? {} : { kind: 'unique' as const }),
        style: selectBattleSettings(latest).style,
        game,
        content,
      });
      if (init === null) {
        failBattle();
        return;
      }
      markObservedSpecies(host, [spawn.speciesId]);
      const rng = seededPrng(battleSeed());
      const created = createBattle(init, content, rng);
      battleRuntime = {
        content,
        rng,
        spawn,
        gymId: null,
        rivalId: null,
        leagueId: null,
        fieldLeadId: null,
        classTrainer: null,
        kind: init.kind,
        battleId,
        outcome: null,
        rewardSession: null,
        evolutionContext: {},
      };
      dispatch({
        type: 'internal.battleStarted',
        battleId,
        kind: init.kind,
        spawnId: spawn.spawnId,
        backdrop,
        opponentSpeciesId: spawn.speciesId,
        opponentFormKey: spawn.formKey,
        state: created.state,
        beats: buildBattleBeats(created.events, {
          state: created.state,
          content,
          reducedMotion:
            selectAccessibilitySettings(store.getState()).reducedMotion,
        }),
      });
      try {
        void options.audio?.playMusic(battleCueFor(init.kind));
      } catch {
        // Audio is best-effort; the battle still runs.
      }
    } catch {
      failBattle();
    }
  }

  /** Start one authored trainer battle from a gym interaction. */
  async function startGymBattle(gymId: string): Promise<void> {
    const state = store.getState();
    if (
      state.battle !== null ||
      state.save === null ||
      state.world === null ||
      game === undefined ||
      gyms === undefined
    ) {
      failBattle();
      return;
    }
    const gym = gyms.gyms[gymId];
    if (gym === undefined) {
      failBattle();
      return;
    }
    try {
      const content = await getBattleContent();
      const latest = store.getState();
      if (
        latest.save === null ||
        latest.world === null ||
        latest.battle !== null ||
        latest.dialogue !== null
      ) {
        failBattle();
        return;
      }
      // A badge already earned means there is no rematch in the slice.
      if (hasBadge(latest.save, gym.badgeId)) return;
      const battleId = ids.next('battle');
      const backdrop = backdropArchetypeForZone(
        worldCatalog?.zonesById[latest.world.zoneId],
      );
      const init = buildTrainerBattleInit({
        battleId,
        save: latest.save,
        gym,
        style: selectBattleSettings(latest).style,
        game,
        content,
      });
      if (init === null) {
        failBattle();
        return;
      }
      if (
        !startTrainerBattleRuntime({
          content,
          init,
          battleId,
          backdrop,
          gymId: gym.id,
          rivalId: null,
          leagueId: null,
          fieldLeadId: null,
          classTrainer: null,
          observedSpeciesIds: gym.roster.map((member) => member.speciesId),
        })
      ) {
        failBattle();
        return;
      }
    } catch {
      failBattle();
    }
  }

  /** Start one authored rival battle from a rival interaction. */
  async function startRivalBattle(rivalId: string): Promise<void> {
    const state = store.getState();
    if (
      state.battle !== null ||
      state.save === null ||
      state.world === null ||
      game === undefined ||
      rivals === undefined
    ) {
      failBattle();
      return;
    }
    const rival = rivals.rivals[rivalId];
    if (rival === undefined) {
      failBattle();
      return;
    }
    try {
      const content = await getBattleContent();
      const latest = store.getState();
      if (
        latest.save === null ||
        latest.world === null ||
        latest.battle !== null ||
        latest.dialogue !== null
      ) {
        failBattle();
        return;
      }
      // A won rival battle never rematches; the accepted badge threshold and
      // the committed rival starter are the only availability gates.
      const rivalState = rivalBattleState(latest.save, rival);
      if (!rivalState.available) return;
      const battleId = ids.next('battle');
      const backdrop = backdropArchetypeForZone(
        worldCatalog?.zonesById[latest.world.zoneId],
      );
      const init = buildRivalBattleInit({
        battleId,
        save: latest.save,
        rival,
        style: selectBattleSettings(latest).style,
        game,
        content,
      });
      if (init === null) {
        failBattle();
        return;
      }
      if (
        !startTrainerBattleRuntime({
          content,
          init,
          battleId,
          backdrop,
          gymId: null,
          rivalId: rival.id,
          leagueId: null,
          fieldLeadId: null,
          classTrainer: null,
          observedSpeciesIds: init.opponent.party.map(
            (member) => member.speciesId,
          ),
        })
      ) {
        failBattle();
        return;
      }
    } catch {
      failBattle();
    }
  }

  /** Start one authored League gauntlet battle from a Keeper/Champion talk. */
  async function startLeagueBattle(leagueId: string): Promise<void> {
    const state = store.getState();
    if (
      state.battle !== null ||
      state.save === null ||
      state.world === null ||
      game === undefined ||
      league === undefined
    ) {
      failBattle();
      return;
    }
    const opponent = league.records[leagueId];
    if (opponent === undefined) {
      failBattle();
      return;
    }
    try {
      const content = await getBattleContent();
      const latest = store.getState();
      if (
        latest.save === null ||
        latest.world === null ||
        latest.battle !== null ||
        latest.dialogue !== null
      ) {
        failBattle();
        return;
      }
      // Eight badges gate entry, the earlier Keepers' win flags enforce the
      // gauntlet order, and a win never rematches. A loss writes nothing, so
      // the same record stays open for a retry.
      const leagueState = leagueBattleState(
        latest.save,
        opponent,
        Object.values(league.records),
      );
      if (!leagueState.available) return;
      const battleId = ids.next('battle');
      const backdrop = backdropArchetypeForZone(
        worldCatalog?.zonesById[latest.world.zoneId],
      );
      const init = buildLeagueBattleInit({
        battleId,
        save: latest.save,
        opponent,
        style: selectBattleSettings(latest).style,
        game,
        content,
      });
      if (init === null) {
        failBattle();
        return;
      }
      if (
        !startTrainerBattleRuntime({
          content,
          init,
          battleId,
          backdrop,
          gymId: null,
          rivalId: null,
          leagueId: opponent.id,
          fieldLeadId: null,
          classTrainer: null,
          observedSpeciesIds: init.opponent.party.map(
            (member) => member.speciesId,
          ),
        })
      ) {
        failBattle();
        return;
      }
    } catch {
      failBattle();
    }
  }

  /** Start the main quest's one required field-lead Boss battle. */
  async function startFieldLeadBattle(fieldLeadId: string): Promise<void> {
    const state = store.getState();
    if (
      state.battle !== null ||
      state.save === null ||
      state.world === null ||
      game === undefined ||
      league === undefined
    ) {
      failBattle();
      return;
    }
    const opponent = league.records[fieldLeadId];
    if (opponent === undefined || opponent.category !== 'field-lead') {
      failBattle();
      return;
    }
    try {
      const content = await getBattleContent();
      const latest = store.getState();
      if (
        latest.save === null ||
        latest.world === null ||
        latest.battle !== null ||
        latest.dialogue !== null
      ) {
        failBattle();
        return;
      }
      // No badge, League order, or other quest gates the story battle. A win
      // never rematches; a loss writes nothing, so the same battle retries.
      if (!fieldLeadBattleState(latest.save, opponent).available) return;
      const battleId = ids.next('battle');
      const backdrop = backdropArchetypeForZone(
        worldCatalog?.zonesById[latest.world.zoneId],
      );
      const init = buildFieldLeadBattleInit({
        battleId,
        save: latest.save,
        opponent,
        style: selectBattleSettings(latest).style,
        game,
        content,
      });
      if (init === null) {
        failBattle();
        return;
      }
      if (
        !startTrainerBattleRuntime({
          content,
          init,
          battleId,
          backdrop,
          gymId: null,
          rivalId: null,
          leagueId: null,
          fieldLeadId: opponent.id,
          classTrainer: null,
          observedSpeciesIds: init.opponent.party.map(
            (member) => member.speciesId,
          ),
        })
      ) {
        failBattle();
        return;
      }
    } catch {
      failBattle();
    }
  }

  /**
   * Start one class-roster trainer battle: a Site-trial mini-boss or a placed
   * ordinary trainer. Both resolve a class/tier roster through the accepted
   * ordinary-trainer rules and share the battle-end flag plumbing.
   */
  async function startClassTrainerBattle(
    battle: ClassTrainerBattleRef,
  ): Promise<void> {
    const state = store.getState();
    if (
      state.battle !== null ||
      state.save === null ||
      state.world === null ||
      game === undefined ||
      quests === undefined ||
      trainers === undefined ||
      dialogueCatalog === undefined
    ) {
      failBattle();
      return;
    }
    try {
      const content = await getBattleContent();
      const latest = store.getState();
      if (
        latest.save === null ||
        latest.world === null ||
        latest.battle !== null ||
        latest.dialogue !== null
      ) {
        failBattle();
        return;
      }
      let setup: {
        readonly trainerName: string;
        readonly roster: TrainerRosterRecord;
        readonly level: number;
        readonly aiTier: 'trainer' | 'boss';
        readonly classTrainer: ClassTrainerBattleRef;
      };
      if (battle.kind === 'mini-boss') {
        const quest = quests.quests[battle.questId];
        if (
          quest === undefined ||
          quest.kind !== 'side' ||
          quest.shape !== 'site-trial' ||
          quest.miniBoss === undefined
        ) {
          failBattle();
          return;
        }
        const miniBoss = quest.miniBoss;
        // The battle is available only at the trial beat with its derived win
        // flag absent. A win never rematches; a loss leaves this unchanged.
        const selection = selectMiniBossBattle(latest.save, quest, trainers);
        if (selection === null) return;
        const castNames = await dialogueCatalog.getCastNames([miniBoss.castId]);
        const trainerName = castNames[miniBoss.castId];
        if (trainerName === undefined || trainerName.trim() === '') {
          failBattle();
          return;
        }
        setup = {
          trainerName,
          roster: selection.roster,
          level: selection.level,
          aiTier: miniBoss.aiTier,
          classTrainer: { kind: 'mini-boss', questId: battle.questId },
        };
      } else {
        const placement = trainers.placements[battle.placementId];
        if (placement === undefined) {
          failBattle();
          return;
        }
        const trainerClass = trainers.classes[placement.trainerClassId];
        if (trainerClass === undefined) {
          failBattle();
          return;
        }
        const zone = worldCatalog?.zonesById[placement.zoneId];
        if (zone === undefined) {
          failBattle();
          return;
        }
        // Null means the placed trainer is awaiting a rest after a win, so
        // the rematch flag is still set. No battle starts and nothing errors.
        const selection = selectOrdinaryTrainerRoster({
          catalog: trainers,
          snapshot: latest.save,
          placementId: placement.id,
          classId: placement.trainerClassId,
          tier: placement.tier,
          zoneBandHigh: zone.levelBand.max,
        });
        if (selection === null) return;
        setup = {
          trainerName: trainerClass.name,
          roster: selection.roster,
          level: selection.level,
          aiTier: 'trainer',
          classTrainer: { kind: 'ordinary', placementId: placement.id },
        };
      }
      const current = store.getState();
      if (
        current.save === null ||
        current.world === null ||
        current.battle !== null ||
        current.dialogue !== null
      ) {
        failBattle();
        return;
      }
      const battleId = ids.next('battle');
      const backdrop = backdropArchetypeForZone(
        worldCatalog?.zonesById[current.world.zoneId],
      );
      const init = buildClassTrainerBattleInit({
        battleId,
        save: current.save,
        trainerName: setup.trainerName,
        roster: setup.roster,
        level: setup.level,
        aiTier: setup.aiTier,
        style: selectBattleSettings(current).style,
        game,
        content,
      });
      if (init === null) {
        failBattle();
        return;
      }
      if (
        !startTrainerBattleRuntime({
          content,
          init,
          battleId,
          backdrop,
          gymId: null,
          rivalId: null,
          leagueId: null,
          fieldLeadId: null,
          classTrainer: setup.classTrainer,
          observedSpeciesIds: init.opponent.party.map(
            (member) => member.speciesId,
          ),
        })
      ) {
        failBattle();
        return;
      }
    } catch {
      failBattle();
    }
  }

  /** Drive one engine action, consume its ball, and start rewards at the end. */
  function actBattle(action: BattleAction): void {
    const runtime = battleRuntime;
    const state = store.getState();
    if (runtime === null || state.battle === null || state.save === null) return;
    try {
      const result = applyAction(
        state.battle.state,
        action,
        runtime.content,
        runtime.rng,
        battleActionOptions(state.save, state.battle.opponentSpeciesId),
      );
      for (const event of result.events) {
        if (event.kind === 'ball-thrown' && event.consumed) {
          consumeThrownBall(host, event.ballId);
        }
        if (
          event.kind === 'bag-item-used' &&
          event.consumed &&
          event.side === 'player'
        ) {
          consumeUsedBagItem(host, event.itemId);
        }
      }
      markObservedSpecies(
        host,
        result.state.opponent.party.map((combatant) => combatant.speciesId),
      );
      dispatch({
        type: 'internal.battleUpdated',
        state: result.state,
        beats: buildBattleBeats(result.events, {
          state: result.state,
          content: runtime.content,
          reducedMotion:
            selectAccessibilitySettings(store.getState()).reducedMotion,
        }),
      });
      if (
        result.outcome !== null &&
        runtime.rewardSession === null &&
        result.state.outcome !== null
      ) {
        beginBattleRewards(runtime, result.outcome, result.state);
      }
    } catch {
      failBattle();
    }
  }

  interface UniqueCaptureClosure {
    readonly metadata: AcquisitionMetadata;
    readonly afterCapture: (snapshot: SaveSnapshot) => SaveSnapshot;
  }

  /**
   * The one-commit unique capture payload (#78/#79/#84): the battle-end
   * acquisition fills the unique slot, records dex/variant state, closes the
   * quest at its confrontation beat, and the closure applies every final-beat
   * effect, quest reward, and capture-time handler effect through the shared
   * effect path before the same autosave commit. Nothing is queued for a
   * later write.
   */
  function uniqueCaptureClosure(
    speciesId: string,
  ): UniqueCaptureClosure | undefined {
    if (quests === undefined || game === undefined) return undefined;
    const catalog = quests;
    const content = game;
    const quest = Object.values(catalog.quests)
      .filter((candidate) => candidate.kind === 'legendary-mythical')
      .sort((left, right) =>
        left.id < right.id ? -1 : left.id > right.id ? 1 : 0,
      )
      .find((candidate) => candidate.uniqueEncounter.speciesId === speciesId);
    if (quest === undefined || quest.kind !== 'legendary-mythical') {
      return undefined;
    }
    const finalBeat = quest.beats[quest.beats.length - 1];
    if (finalBeat === undefined) return undefined;
    const flags = new Set<string>();
    for (const effect of [...(finalBeat.effects ?? []), ...(quest.rewards ?? [])]) {
      if ('setFlag' in effect) flags.add(effect.setFlag);
    }
    const handlerIds = [finalBeat.handlerId, quest.handlerId].filter(
      (handlerId): handlerId is string => handlerId !== undefined,
    );
    const effectContext = {
      facts: content.save,
      flagGroups: catalog.flagGroups,
      acquireUnique: (current: SaveSnapshot, targetSpeciesId: string) =>
        acquireUniqueInSnapshot(current, targetSpeciesId, content, catalog),
      discoverQuest: (current: SaveSnapshot, questId: string) =>
        discoverQuestInSnapshot(current, questId, catalog.quests),
    };
    const applyCaptureEffects = (
      snapshot: SaveSnapshot,
      effects: readonly Effect[],
    ): SaveSnapshot => {
      const applied = applyQuestEffects(snapshot, effects, effectContext);
      if (!applied.ok) {
        throw new Error(
          `The unique capture effects could not be applied: ${applied.reason}.`,
        );
      }
      return applied.snapshot;
    };
    return {
      metadata: {
        questUpdates: {
          [quest.id]: { status: 'complete', beatId: finalBeat.id },
        },
        ...(flags.size === 0 ? {} : { flags: [...flags].sort() }),
      },
      afterCapture: (snapshot) => {
        // The acquisition has already filled the slot and closed the quest.
        // Static completion effects and rewards land first, then the
        // declared beat and quest handlers run against the completed state
        // so a handler can read this quest's own flags and inventory.
        let current = applyCaptureEffects(snapshot, [
          ...(finalBeat.effects ?? []),
          ...(quest.rewards ?? []),
        ]);
        for (const handlerId of handlerIds) {
          const overrides = conditionOverridesFor(
            current,
            store.getState().world?.zoneId ?? null,
          );
          const result = runQuestHandler(
            {
              handlerId,
              ownerQuestId: quest.id,
              snapshot: current,
              facts: conditionFactsFromSave(current, overrides),
            },
            PRODUCTION_QUEST_HANDLER_IMPLEMENTATIONS,
            PRODUCTION_QUEST_HANDLER_REGISTRY,
          );
          if (!result.ok) {
            throw new Error(
              `The unique capture handler "${handlerId}" could not run: ${result.reason}.`,
            );
          }
          current = applyCaptureEffects(current, result.effects);
        }
        return current;
      },
    };
  }

  function beginBattleRewards(
    runtime: BattleRuntime,
    outcome: BattleOutcome,
    battleState: BattleState,
  ): void {
    if (game === undefined) {
      failBattle();
      return;
    }
    const state = store.getState();
    const zone =
      state.world === null ? undefined : worldCatalog?.zonesById[state.world.zoneId];
    const gym =
      runtime.gymId === null ? undefined : gyms?.gyms[runtime.gymId];
    const rival =
      runtime.rivalId === null ? undefined : rivals?.rivals[runtime.rivalId];
    const leagueOpponent =
      runtime.leagueId === null ? undefined : league?.records[runtime.leagueId];
    const fieldLead =
      runtime.fieldLeadId === null ? undefined : league?.records[runtime.fieldLeadId];
    const miniBossQuest =
      runtime.classTrainer?.kind === 'mini-boss'
        ? quests?.quests[runtime.classTrainer.questId]
        : undefined;
    const miniBoss =
      miniBossQuest?.kind === 'side' ? miniBossQuest.miniBoss : undefined;
    const ordinaryPlacement =
      runtime.classTrainer?.kind === 'ordinary'
        ? trainers?.placements[runtime.classTrainer.placementId]
        : undefined;
    const evolutionZoneId =
      state.world?.zoneId ?? state.save?.location?.zoneId ?? null;
    const evolutionSiteId =
      state.world?.subAreaId ?? state.save?.location?.subAreaId ?? null;
    const battleFacts = evolutionBattleFacts(
      battleState,
      outcome,
      evolutionZoneId,
      evolutionSiteId,
    );
    const evolutionContext: EvolutionContext = {
      zoneId: evolutionZoneId,
      ...(state.save === null
        ? {}
        : {
            timePhase: state.save.time.phase,
            ...(zone === undefined
              ? {}
              : { weatherState: zoneWeatherForPhase(zone, state.save.time.phase) }),
          }),
      ...(battleFacts === undefined ? {} : { battle: battleFacts }),
    };
    const uniqueCapture =
      runtime.kind === 'unique' &&
      outcome.capture !== null &&
      runtime.spawn !== null
        ? uniqueCaptureClosure(runtime.spawn.speciesId)
        : undefined;
    // A mini-boss win advances its quest's trial beat and pays the once-only
    // reward inside the same battle-end snapshot as the win flag. Validation
    // guarantees the trial beat reads the derived flag, so this cannot fail
    // for admitted content; a failure aborts the commit rather than saving a
    // half-completed trial.
    const championVictory =
      leagueOpponent?.category === 'champion'
        ? (snapshot: SaveSnapshot): SaveSnapshot =>
            recordLeagueChampionVictory(snapshot)
        : undefined;
    const advancesQuest =
      (miniBoss !== undefined || fieldLead !== undefined) &&
      quests !== undefined;
    // The accepted Gimmighoul Chest loop (#19/#28): a wild base-form chest
    // pays 100 coins on defeat or capture in the same battle-end snapshot.
    // Its ordinary wild appearance supplies the respawn rule, and the item
    // grant caps at the per-save 999-coin limit.
    const chestReward =
      runtime.kind === 'wild' &&
      runtime.spawn !== null &&
      isGimmighoulChest(runtime.spawn.speciesId, runtime.spawn.formKey)
        ? (snapshot: SaveSnapshot): SaveSnapshot =>
            grantGimmighoulChestCoins(snapshot, game)
        : undefined;
    const afterVictory =
      !advancesQuest &&
      championVictory === undefined &&
      chestReward === undefined
        ? undefined
        : (snapshot: SaveSnapshot): SaveSnapshot => {
            let current = snapshot;
            if (advancesQuest && quests !== undefined) {
              const weather =
                state.world === null || worldCatalog === undefined
                  ? undefined
                  : weatherForLocation(
                      snapshot,
                      worldCatalog,
                      state.world.zoneId,
                    );
              const advanced = advanceQuests(current, {
                questDefinitions: quests.quests,
                flagGroups: quests.flagGroups,
                initialFlags: initialFlagIds(quests.flags),
                facts: game.save,
                ...(weather === undefined ? {} : { weather }),
              });
              if (!advanced.ok) {
                throw new Error(
                  fieldLead !== undefined
                    ? `The field-lead story quest could not advance: ${advanced.reason}`
                    : `The mini-boss trial quest could not advance: ${advanced.reason}`,
                );
              }
              current = advanced.snapshot;
            }
            current =
              championVictory === undefined
                ? current
                : championVictory(current);
            return chestReward === undefined
              ? current
              : chestReward(current);
          };
    const afterCapture = uniqueCapture?.afterCapture ?? chestReward;
    const session = createBattleRewardSession({
      host,
      content: game,
      outcome,
      battleState,
      seenSpeciesIds: battleState.opponent.party.map(
        (combatant) => combatant.speciesId,
      ),
      ...(outcome.capture === null
        ? {}
        : { captureInstanceId: ids.next('pokemon') }),
      ...(uniqueCapture === undefined
        ? {}
        : {
            captureMetadata: uniqueCapture.metadata,
          }),
      ...(afterCapture === undefined ? {} : { afterCapture }),
      nickname: null,
      ...(outcome.kind === 'victory' && gym !== undefined
        ? { badgeIds: [gym.badgeId] }
        : {}),
      ...(outcome.kind === 'victory' && rival !== undefined
        ? { flagIds: [rival.winFlag] }
        : {}),
      ...(outcome.kind === 'victory' && leagueOpponent !== undefined
        ? { flagIds: [leagueOpponent.winFlag] }
        : {}),
      ...(outcome.kind === 'victory' && fieldLead !== undefined
        ? { flagIds: [fieldLead.winFlag] }
        : {}),
      ...(outcome.kind === 'victory' && miniBoss !== undefined
        ? { flagIds: [miniBossWinFlag(miniBoss.castId)] }
        : {}),
      ...(outcome.kind === 'victory' && ordinaryPlacement !== undefined
        ? { flagIds: Object.values(ordinaryTrainerFlags(ordinaryPlacement.id)) }
        : {}),
      ...(afterVictory === undefined ? {} : { afterVictory }),
      evolutionContext,
    });
    runtime.rewardSession = session;
    runtime.outcome = outcome;
    runtime.evolutionContext = evolutionContext;
    const current = session.current();
    if (current.pendingOffer !== null) {
      dispatch({
        type: 'internal.battleMoveLearn',
        offer: current.pendingOffer,
      });
      return;
    }
    void finalizeBattleRewards(runtime, session);
  }

  function resolveBattleMoveLearn(decision: MoveLearnDecision): void {
    const runtime = battleRuntime;
    if (runtime === null || runtime.rewardSession === null) return;
    if (runtime.rewardSession.current().pendingOffer === null) return;
    try {
      const current = runtime.rewardSession.resolveMoveLearn(decision);
      if (current.pendingOffer !== null) {
        dispatch({
          type: 'internal.battleMoveLearn',
          offer: current.pendingOffer,
        });
        return;
      }
      void finalizeBattleRewards(runtime, runtime.rewardSession);
    } catch {
      failBattle();
    }
  }

  async function finalizeBattleRewards(
    runtime: BattleRuntime,
    session: BattleRewardSession,
  ): Promise<void> {
    const result = await session.commit();
    runtime.rewardSession = null;
    dispatch({
      type: 'internal.battleFinished',
      lines: result.lines,
      acquisition: result.acquisition,
      deferredEvolutionCheck: result.deferredEvolutionCheck,
      leveledInstanceIds: result.leveledInstanceIds,
      evolutionOffers: result.evolutionOffers,
    });
    const outcome = runtime.outcome;
    if (outcome?.kind === 'defeat') {
      deferredEvolution = {
        outcome,
        context: runtime.evolutionContext,
      };
    }
    if (
      runtime.spawn !== null &&
      (outcome?.kind === 'victory' || outcome?.kind === 'captured') &&
      // A unique instance remains after a knockout; only a capture removes
      // its visible confrontation. Flee/defeat never reaches this branch.
      !(runtime.kind === 'unique' && outcome?.kind !== 'captured')
    ) {
      dispatch({ type: 'world.spawnDefeated', spawnId: runtime.spawn.spawnId });
    }
    try {
      if (outcome?.kind === 'captured') {
        void options.audio?.playStinger(
          runtime.kind === 'unique' ? 'stinger:acquisition' : 'stinger:victory',
        );
      } else if (outcome?.kind === 'victory') {
        void options.audio?.playStinger('stinger:victory');
      }
    } catch {
      // The stinger is best-effort.
    }
    if (outcome?.kind === 'defeat') {
      dispatch({ type: 'world.whiteout' });
    }
  }

  async function refreshSlots(): Promise<void> {
    try {
      const slots = await save.listSlots();
      dispatch({ type: 'internal.slotsLoaded', slots });
    } catch {
      dispatch({ type: 'internal.slotsLoadFailed' });
    }
  }

  async function writeAndReport(
    slotId: SaveSlotId,
    snapshot: SaveSnapshot,
    purpose: WritePurpose,
    replace: boolean,
    refreshAfter: boolean,
  ): Promise<SaveWriteResult> {
    let result: SaveWriteResult;
    try {
      result = await save.writeSnapshot(slotId, snapshot, { replace });
    } catch {
      result = failure(slotId, 'unknown', 'The save could not be written.');
    }
    if (result.ok) {
      dispatch({
        type: 'internal.writeSucceeded',
        slotId,
        snapshot,
        purpose,
        snapshotId: result.snapshotId,
      });
      if (refreshAfter) await refreshSlots();
    } else {
      dispatch({
        type: 'internal.writeFailed',
        slotId,
        snapshot,
        purpose,
        reason: result.reason,
      });
    }
    return result;
  }

  function rollFromCatalog() {
    return rollStarterCandidates(
      starterPoolFacts(catalog),
      catalog.natureIds,
      random,
    );
  }

  async function createStarterPending(
    slotId: SaveSlotId,
    playerName: string,
  ): Promise<void> {
    let snapshot: SaveSnapshot;
    try {
      snapshot = createStarterPendingSnapshot({
        facts,
        contentVersion: catalog.contentVersion,
        playerName,
        starterRoll: rollFromCatalog(),
        savedAt: clock.now().toISOString(),
      });
    } catch {
      dispatch({
        type: 'internal.writeFailed',
        slotId,
        snapshot: null,
        purpose: 'create',
        reason: 'unknown',
      });
      return;
    }
    await writeAndReport(slotId, snapshot, 'create', true, true);
  }

  async function commitStarter(
    slotId: SaveSlotId,
    speciesId: string,
    nickname: string | null,
  ): Promise<void> {
    const state = store.getState();
    const pending = state.save;
    if (pending === null || pending.chosenStarter !== null) {
      dispatch({
        type: 'internal.writeFailed',
        slotId,
        snapshot: null,
        purpose: 'commit',
        reason: 'invalid',
      });
      return;
    }
    let snapshot: SaveSnapshot;
    try {
      const candidate = pending.starterRoll.candidates.find(
        (entry) => entry.speciesId === speciesId,
      );
      if (candidate === undefined) throw new Error('Unknown starter candidate.');
      const speciesFacts = catalog.factsById[speciesId];
      if (speciesFacts === undefined) {
        throw new Error('Missing starter content facts.');
      }
      const rivalStarter = rollRivalStarter(
        starterPoolFacts(catalog),
        speciesId,
        catalog.natureIds,
        random,
      );
      snapshot = commitStarterChoice(pending, {
        candidate,
        speciesFacts,
        nickname,
        rivalStarter,
        instanceId: ids.next('pokemon'),
        savedAt: clock.now().toISOString(),
        battleRules: catalog.battleRules,
      });
    } catch {
      dispatch({
        type: 'internal.writeFailed',
        slotId,
        snapshot: null,
        purpose: 'commit',
        reason: 'unknown',
      });
      return;
    }
    await writeAndReport(slotId, snapshot, 'commit', false, true);
  }

  async function writePending(
    pending: NonNullable<AppState['pendingWrite']>,
  ): Promise<void> {
    // A retry keeps the confirmed starter/roll but refreshes the user-facing
    // save timestamp, except for imports which preserve the original time.
    let snapshot = pending.snapshot;
    if (pending.purpose !== 'import') {
      try {
        snapshot = touchSaveSnapshot(
          pending.snapshot,
          clock.now().toISOString(),
        );
      } catch {
        dispatch({
          type: 'internal.writeFailed',
          slotId: pending.slotId,
          snapshot: null,
          purpose: pending.purpose,
          reason: 'unknown',
        });
        return;
      }
    }
    await writeAndReport(
      pending.slotId,
      snapshot,
      pending.purpose,
      pending.replace,
      true,
    );
  }

  async function writeCurrentSnapshot(): Promise<SaveWriteResult> {
    const state = store.getState();
    if (state.save === null || state.activeSlotId === null) {
      return failure(
        SAVE_SLOT_IDS[0],
        'unavailable',
        'There is no active save to write.',
      );
    }
    let snapshot: SaveSnapshot;
    try {
      snapshot = touchSaveSnapshot(
        state.save,
        clock.now().toISOString(),
      );
    } catch {
      return failure(
        state.activeSlotId,
        'invalid',
        'The current save could not be prepared.',
      );
    }
    return writeAndReport(
      state.activeSlotId,
      snapshot,
      'save',
      false,
      false,
    );
  }

  function canAutosave(state: AppState): boolean {
    return (
      state.save !== null &&
      state.activeSlotId !== null &&
      state.save.chosenStarter !== null &&
      !state.busy &&
      state.dialogue === null &&
      !state.messageLog.open &&
      (state.pendingWrite === null ||
        state.pendingWrite.purpose === 'save')
    );
  }

  async function deleteSlot(slotId: SaveSlotId): Promise<void> {
    try {
      await save.deleteSlot(slotId);
      dispatch({ type: 'internal.deleted', slotId });
      await refreshSlots();
    } catch {
      dispatch({ type: 'internal.deleteFailed' });
    }
  }

  async function exportSlot(
    slotId: SaveSlotId,
    raw: boolean,
  ): Promise<void> {
    try {
      let file: unknown;
      let isRaw = raw;
      if (raw) {
        const rawExport = await save.exportRawSlot(slotId);
        if (rawExport === null) throw new Error('No raw save data.');
        file = rawExport;
      } else {
        const envelope = await save.exportSlot(slotId);
        if (envelope !== null) {
          file = envelope;
        } else {
          // A damaged active snapshot still has a raw recovery export.
          const rawExport = await save.exportRawSlot(slotId);
          if (rawExport === null) throw new Error('No exportable save data.');
          file = rawExport;
          isRaw = true;
        }
      }
      if (options.download === undefined) {
        throw new Error('No download sink is configured.');
      }
      options.download({
        filename: saveExportFilename(slotId, isRaw),
        text: serializeSaveFile(file),
      });
      dispatch({ type: 'internal.exportSucceeded', raw: isRaw });
    } catch {
      dispatch({ type: 'internal.exportFailed' });
    }
  }

  async function inspectImport(input: unknown): Promise<void> {
    try {
      const inspection = await save.inspectImport(input);
      dispatch({ type: 'internal.importInspected', inspection });
    } catch {
      dispatch({ type: 'internal.importFailed' });
    }
  }

  async function importSnapshot(
    slotId: SaveSlotId,
    snapshot: SaveSnapshot,
  ): Promise<void> {
    await writeAndReport(slotId, snapshot, 'import', true, true);
  }

  function failWorld(): void {
    dispatch({ type: 'internal.worldResolveFailed' });
  }

  /**
   * Resolve the visible spawn state for a loaded map from content: the map's
   * wild nodes, the zone appearances they reference, and the save's phase and
   * derived zone weather. No wall clock, no RNG stream, no hidden encounter.
   */
  async function resolveMapSpawns(
    map: RuntimeMapRecord,
    snapshot: SaveSnapshot,
  ): Promise<SpawnRuntimeState> {
    const nodes = encounterNodesFromMap(map);
    const timePhase = snapshot.time.phase;
    const zone = worldCatalog?.zonesById[map.zoneId];
    const weather =
      zone === undefined ? 'clear' : zoneWeatherForPhase(zone, timePhase);
    const uniqueSpawns =
      quests === undefined || game === undefined
        ? []
        : resolveActiveUniqueSpawns({ map, snapshot, catalog: quests, game });
    if (nodes.length === 0 || worldCatalog === undefined) {
      return {
        ...resolveVisibleSpawns({
          mapId: map.id,
          nodes: [],
          appearances: {},
          entries: {},
          timePhase,
          weather,
        }),
        uniqueSpawns,
      };
    }
    const appearanceIds = [...new Set(nodes.map((node) => node.appearanceId))].sort();
    const appearanceList = await Promise.all(
      appearanceIds.map((id) => worldCatalog.loadAppearance(id)),
    );
    const entryIds = [...new Set(appearanceList.map((entry) => entry.entryId))].sort();
    const entryList = await Promise.all(
      entryIds.map((id) => worldCatalog.loadWildEntry(id)),
    );
    const appearances: Record<string, ZoneAppearanceRecord> = {};
    for (const appearance of appearanceList) appearances[appearance.id] = appearance;
    const entries: Record<string, WildEntryRecord> = {};
    for (const entry of entryList) entries[entry.id] = entry;
    return {
      ...resolveVisibleSpawns({
        mapId: map.id,
        nodes,
        appearances,
        entries,
        timePhase,
        weather,
      }),
      uniqueSpawns,
    };
  }

  /** The visible fast-travel block reason of a map, from the compiled index. */
  function fastTravelDisabledReasonFor(mapId: string): string | null {
    const index = worldCatalog?.worldIndexByMapId[mapId];
    if (index === undefined || index.fastTravel !== 'disabled') return null;
    return index.fastTravelReason ?? 'Fast travel is disabled here.';
  }

  /**
   * Dialogue/quest conditions read the zone's deterministic weather derived
   * from the saved time phase, exactly like spawn gates and the HUD. Weather
   * is never stored or rolled.
   */
  function conditionOverridesFor(
    snapshot: SaveSnapshot,
    zoneId: string | null,
  ): DialogueFactOverrides {
    const overrides: {
      weather?: string;
      initialFlags?: readonly string[];
      questDefinitions?: DialogueFactOverrides['questDefinitions'];
    } = {};
    if (zoneId !== null && worldCatalog !== undefined) {
      const weather = weatherForLocation(snapshot, worldCatalog, zoneId);
      if (weather !== undefined) overrides.weather = weather;
    }
    if (quests !== undefined) {
      overrides.questDefinitions = quests.quests;
      overrides.initialFlags = initialFlagIds(quests.flags);
    }
    return overrides;
  }

  /**
   * Run the new-game handoff script. With no dialogue content (title-only
   * harnesses) the handoff is immediately ready; production always supplies a
   * catalog and the composition root's handoff config.
   */
  function startHandoff(): void {
    if (dialogueCatalog === undefined || handoff === undefined) {
      dispatch({ type: 'internal.handoffReady' });
      return;
    }
    const state = store.getState();
    if (
      state.phase !== 'handoff' ||
      state.dialogue !== null ||
      state.save === null
    ) {
      return;
    }
    dispatch({ type: 'internal.handoffStarted' });
    void (async () => {
      try {
        const current = store.getState();
        if (
          current.phase !== 'handoff' ||
          current.dialogue !== null ||
          current.save === null
        ) {
          return;
        }
        const snapshot = current.save;
        const script = await dialogueCatalog.getScript(handoff.scriptId);
        const overrides = conditionOverridesFor(
          snapshot,
          snapshot.location?.zoneId ?? null,
        );
        const selected = startDialogueScript(script, (condition) =>
          dialogueCatalog.conditionHolds(condition, snapshot, overrides),
        );
        const castNames = await dialogueCatalog.getCastNames(
          statementSpeakerIds(selected.statements),
        );
        const latest = store.getState();
        if (
          latest.phase !== 'handoff' ||
          latest.dialogue !== null ||
          latest.save === null
        ) {
          return;
        }
        dispatch({
          type: 'internal.dialogueStarted',
          scriptId: handoff.scriptId,
          variantIndex: selected.variantIndex,
          variantId: selected.variantId,
          statements: selected.statements,
          castNames,
          handoffLocation: handoff.location,
        });
      } catch {
        dispatch({ type: 'internal.handoffDialogueFailed' });
      }
    })();
  }

  async function dispatchInteraction(
    effect: Extract<AppEffect, { type: 'world.interaction' }>,
  ): Promise<void> {
    if (dialogueCatalog === undefined) return;
    const state = store.getState();
    if (
      state.phase !== 'overworld' ||
      state.dialogue !== null ||
      state.messageLog.open ||
      state.save === null
    ) {
      return;
    }
    try {
      let snapshot = store.getState().save;
      if (snapshot === null) return;
      const overrides = conditionOverridesFor(snapshot, effect.zoneId);
      const chosen = effect.object as RuntimeMapObject;
      // Accepted maps can put more than one interactable on the faced tile.
      // Their authored interaction conditions are what disambiguates them, so
      // try the prompt-ordered candidates and use the first binding that holds
      // instead of dropping a gated object only because an earlier one sits on
      // the same tile.
      const current = store.getState();
      const faced =
        current.world === null
          ? [chosen]
          : interactionCandidates(
              current.world.map,
              current.world.player,
              new Set(snapshot.flags),
            );
      const candidates = faced.includes(chosen)
        ? faced
        : [chosen, ...faced];
      let candidate = chosen;
      let matched: Interaction | undefined;
      for (const option of candidates) {
        const interactions = await dialogueCatalog.findInteractions({
          object: option,
          zoneId: effect.zoneId,
          subAreaId: effect.subAreaId,
          event: effect.event,
        });
        const binding = interactions.find(
          (interaction) =>
            interaction.condition === undefined ||
            dialogueCatalog.conditionHolds(
              interaction.condition,
              snapshot as SaveSnapshot,
              overrides,
            ),
        );
        if (binding !== undefined) {
          candidate = option;
          matched = binding;
          break;
        }
      }
      if (matched === undefined) return;
      const target = serviceTargetFor(
        candidate,
        effect.zoneId,
        effect.subAreaId,
      );
      // Field services open their own focus-trapped overlay. The shop is bound
      // to the target object by content; the heal point uses the tile the
      // player stands on, so every heal point is content, not a hardcoded id.
      if (
        matched.handlerId === 'world.shop' ||
        matched.handlerId === 'world.heal' ||
        matched.handlerId === 'world.field-heal'
      ) {
        if (services === undefined) {
          dispatch({ type: 'internal.interactionUnavailable' });
          return;
        }
        if (matched.handlerId === 'world.shop') {
          const shop = findShopAt(services, target);
          if (shop === null) {
            dispatch({ type: 'internal.interactionUnavailable' });
            return;
          }
          dispatch({ type: 'internal.openShop', shopId: shop.id });
          return;
        }
        const current = store.getState();
        if (current.world === null || current.save === null) return;
        dispatch({
          type: 'internal.openHealing',
          point: {
            zoneId: current.world.zoneId,
            subAreaId: current.world.subAreaId,
            anchorId: positionAnchorId(
              current.world.player.tileX,
              current.world.player.tileY,
            ),
            label: interactionLabel(candidate),
            objectId: candidate.id,
            siteKind:
              candidate.kind === 'site' ? candidate.siteKind : '',
            field: matched.handlerId === 'world.field-heal',
          },
        });
        return;
      }
      let scriptId = matched.scriptId;
      let autosaveTrigger: AutosaveTrigger | undefined;
      let handlerEffects: readonly Effect[] = [];
      let battleGymId: string | undefined;
      let battleRivalId: string | undefined;
      let battleLeagueId: string | undefined;
      let battleFieldLeadId: string | undefined;
      let battleClassTrainer: ClassTrainerBattleRef | undefined;
      if (matched.handlerId === 'world.gym') {
        if (gyms === undefined) {
          dispatch({ type: 'internal.interactionUnavailable' });
          return;
        }
        const gym = findGymAt(gyms, target);
        if (gym === null) {
          dispatch({ type: 'internal.interactionUnavailable' });
          return;
        }
        // After the badge is earned the badge-conditioned script shows the
        // post-battle lines; there is no rematch in the slice.
        if (!hasBadge(snapshot, gym.badgeId)) battleGymId = gym.id;
      } else if (matched.handlerId === 'world.rival') {
        if (rivals === undefined) {
          dispatch({ type: 'internal.interactionUnavailable' });
          return;
        }
        const rival = findRivalAt(rivals, target, snapshot);
        if (rival === null) {
          dispatch({ type: 'internal.interactionUnavailable' });
          return;
        }
        // A won rival battle shows the post-battle lines and never rematches;
        // an unmet badge threshold or missing starter leaves it deferred.
        if (rivalBattleState(snapshot, rival).available) {
          battleRivalId = rival.id;
        }
      } else if (matched.handlerId === 'world.league') {
        if (league === undefined) {
          dispatch({ type: 'internal.interactionUnavailable' });
          return;
        }
        const opponent = findLeagueAt(league, target);
        if (opponent === null) {
          dispatch({ type: 'internal.interactionUnavailable' });
          return;
        }
        // Eight badges and the earlier Keepers' win flags are the only gates.
        // A won battle shows its post-battle script and never rematches; a
        // loss leaves every fact unchanged so the same record stays open.
        if (
          leagueBattleState(snapshot, opponent, Object.values(league.records))
            .available
        ) {
          battleLeagueId = opponent.id;
        }
      } else if (matched.handlerId === 'world.field-lead') {
        if (league === undefined) {
          dispatch({ type: 'internal.interactionUnavailable' });
          return;
        }
        const fieldLead = findFieldLeadAt(league, target);
        if (fieldLead === null) {
          dispatch({ type: 'internal.interactionUnavailable' });
          return;
        }
        // No badge, League order, or quest gate: only a won story battle
        // closes it, and a loss leaves every fact unchanged for a retry.
        if (fieldLeadBattleState(snapshot, fieldLead).available) {
          battleFieldLeadId = fieldLead.id;
        }
      } else if (matched.handlerId === 'world.mini-boss') {
        if (quests === undefined || trainers === undefined) {
          dispatch({ type: 'internal.interactionUnavailable' });
          return;
        }
        const miniBossQuest = findMiniBossAt(quests, matched.target);
        if (miniBossQuest === null) {
          dispatch({ type: 'internal.interactionUnavailable' });
          return;
        }
        // A won trial shows its post-battle script and never rematches; a
        // loss leaves the quest active at the trial beat, so it stays open.
        if (miniBossBattleState(snapshot, miniBossQuest).available) {
          battleClassTrainer = {
            kind: 'mini-boss',
            questId: miniBossQuest.id,
          };
        }
      } else if (matched.handlerId === 'world.trainer') {
        if (trainers === undefined) {
          dispatch({ type: 'internal.interactionUnavailable' });
          return;
        }
        const placement = findTrainerPlacementAt(trainers, matched.target);
        if (placement === null) {
          dispatch({ type: 'internal.interactionUnavailable' });
          return;
        }
        // A placed trainer is available until a win sets its rest-refreshed
        // rematch flag. The battle start re-checks that state, so an awaiting
        // trainer simply stays silent rather than erroring.
        battleClassTrainer = {
          kind: 'ordinary',
          placementId: placement.id,
        };
      } else if (matched.handlerId === 'world.field-task') {
        if (services === undefined) {
          dispatch({ type: 'internal.interactionUnavailable' });
          return;
        }
        const found = findFieldTaskStepAt(services, target);
        if (found === null) {
          dispatch({ type: 'internal.interactionUnavailable' });
          return;
        }
        // The field-ability tutorial triggers are announced by the task site
        // (and its earned notice when the step grants the field ability); the
        // prompt runtime decides which authored prompt, if any, matches.
        dispatch({
          type: 'internal.tutorialTrigger',
          trigger: {
            moment: 'field-ability',
            fieldTaskStage: 'site',
            fieldTaskId: found.task.id,
            fieldTaskStepId: found.step.id,
          },
        });
        if (found.step.grantsFieldAbility !== undefined) {
          dispatch({
            type: 'internal.tutorialTrigger',
            trigger: {
              moment: 'field-ability',
              fieldTaskStage: 'earned',
              fieldTaskId: found.task.id,
              fieldTaskStepId: found.step.id,
            },
          });
        }
        scriptId = found.step.scriptId ?? matched.scriptId;
        autosaveTrigger = found.step.autosaveTrigger;
      } else if (matched.handlerId !== undefined) {
        // Quest-scoped code handlers run through the one guarded dispatcher
        // (#82/#84). The declaration fixes the scope; the invocation only
        // receives the save, facts, and the interaction that fired.
        const declaration = PRODUCTION_QUEST_HANDLER_REGISTRY.find(
          (candidate) => candidate.id === matched.handlerId,
        );
        const before = store.getState().save;
        if (declaration === undefined || before === null) {
          dispatch({ type: 'internal.interactionUnavailable' });
          return;
        }
        const result = runQuestHandler(
          {
            handlerId: matched.handlerId,
            ownerQuestId:
              declaration.scope === 'world' ? null : declaration.scope,
            snapshot: before,
            facts: conditionFactsFromSave(before, {
              ...(quests === undefined
                ? {}
                : { questDefinitions: quests.quests }),
              ...(quests === undefined
                ? {}
                : { initialFlags: initialFlagIds(quests.flags) }),
              ...(overrides.weather === undefined
                ? {}
                : { weather: overrides.weather }),
            }),
            interactionId: matched.id,
          },
          PRODUCTION_QUEST_HANDLER_IMPLEMENTATIONS,
          PRODUCTION_QUEST_HANDLER_REGISTRY,
        );
        if (!result.ok) {
          dispatch({ type: 'internal.interactionUnavailable' });
          return;
        }
        handlerEffects = result.effects;
      }
      const appliedEffects = [...(matched.effects ?? []), ...handlerEffects];
      const questsBefore = snapshot?.quests;
      let completionPending = false;
      if (appliedEffects.length > 0) {
        dispatch({
          type: 'internal.interactionEffects',
          effects: appliedEffects,
        });
        const afterEffects = store.getState();
        if (afterEffects.error?.code === 'error.effect-failed') return;
        snapshot = afterEffects.save;
        completionPending = afterEffects.completionAck !== null;
      }
      // A handler or interaction effect can close a quest beat. When a script
      // follows, defer the accepted quest-beat autosave to the dialogue close
      // (as dialogue prompt effects already do); otherwise the write would be
      // refused while the dialogue owns the screen.
      if (
        autosaveTrigger === undefined &&
        snapshot !== null &&
        ((questsBefore !== undefined &&
          JSON.stringify(snapshot.quests) !== JSON.stringify(questsBefore)) ||
          completionPending)
      ) {
        autosaveTrigger = 'quest-beat';
      }
      if (scriptId !== undefined && snapshot !== null) {
        const current = store.getState();
        if (current.phase !== 'overworld' || current.dialogue !== null) return;
        const script = await dialogueCatalog.getScript(scriptId);
        const selected = startDialogueScript(script, (condition) =>
          dialogueCatalog.conditionHolds(
            condition,
            snapshot as SaveSnapshot,
            overrides,
          ),
        );
        const castNames = await dialogueCatalog.getCastNames(
          statementSpeakerIds(selected.statements),
        );
        const latest = store.getState();
        if (latest.phase !== 'overworld' || latest.dialogue !== null) return;
        dispatch({
          type: 'internal.dialogueStarted',
          scriptId,
          variantIndex: selected.variantIndex,
          variantId: selected.variantId,
          statements: selected.statements,
          castNames,
          handoffLocation: null,
          ...(autosaveTrigger === undefined ? {} : { autosaveTrigger }),
          ...(battleGymId === undefined ? {} : { battleGymId }),
          ...(battleRivalId === undefined ? {} : { battleRivalId }),
          ...(battleLeagueId === undefined ? {} : { battleLeagueId }),
          ...(battleFieldLeadId === undefined
            ? {}
            : { battleFieldLeadId }),
          ...(battleClassTrainer === undefined
            ? {}
            : { battleClassTrainer }),
        });
        return;
      }
      if (battleGymId !== undefined) {
        await startGymBattle(battleGymId);
        return;
      }
      if (battleRivalId !== undefined) {
        await startRivalBattle(battleRivalId);
        return;
      }
      if (battleLeagueId !== undefined) {
        await startLeagueBattle(battleLeagueId);
        return;
      }
      if (battleFieldLeadId !== undefined) {
        await startFieldLeadBattle(battleFieldLeadId);
        return;
      }
      if (battleClassTrainer !== undefined) {
        await startClassTrainerBattle(battleClassTrainer);
        return;
      }
      if (autosaveTrigger !== undefined) autosave.trigger(autosaveTrigger);
      if (store.getState().completionAck !== null) {
        dispatch({ type: 'internal.completionCheck' });
      }
    } catch {
      dispatch({ type: 'internal.interactionUnavailable' });
    }
  }

  /** Resolve the handoff entry point from the content map index. */
  async function startWorld(): Promise<void> {
    const state = store.getState();
    if (state.save === null || worldCatalog === undefined) {
      failWorld();
      return;
    }
    const start = findStartMapIndex(worldCatalog);
    if (start === null || worldCatalog.startAnchorId === null) {
      failWorld();
      return;
    }
    try {
      const map = await worldCatalog.loadMap(start.id);
      const player = resolveAnchor(map, start.startAnchorId);
      if (player === null) {
        failWorld();
        return;
      }
      dispatch({
        type: 'internal.worldResolved',
        mapId: start.id,
        map,
        player,
        location: {
          zoneId: start.zoneId,
          subAreaId: start.subAreaId,
          anchorId: start.startAnchorId,
        },
        spawns: await resolveMapSpawns(map, state.save),
        fastTravelDisabledReason: fastTravelDisabledReasonFor(start.id),
        persist: 'save',
      });
    } catch {
      failWorld();
    }
  }

  /** Resume a saved location after Continue, falling back to the map start. */
  async function resumeWorld(location: LocationState): Promise<void> {
    const state = store.getState();
    if (state.save === null || worldCatalog === undefined) {
      failWorld();
      return;
    }
    const index = findMapIndex(worldCatalog, location.zoneId, location.subAreaId);
    if (index === null) {
      failWorld();
      return;
    }
    try {
      const map = await worldCatalog.loadMap(index.id);
      const resolved = resolveAnchor(map, location.anchorId);
      const fallback = resolved === null ? playerStartSpawn(map) : null;
      const player =
        resolved ??
        (fallback === null
          ? null
          : {
              tileX: fallback.tileX,
              tileY: fallback.tileY,
              facing: fallback.facing,
            });
      if (player === null) {
        failWorld();
        return;
      }
      dispatch({
        type: 'internal.worldResolved',
        mapId: index.id,
        map,
        player,
        location: {
          ...location,
          anchorId:
            resolved === null && fallback !== null
              ? fallback.anchorId
              : location.anchorId,
        },
        spawns: await resolveMapSpawns(map, state.save),
        fastTravelDisabledReason: fastTravelDisabledReasonFor(index.id),
        persist: 'none',
      });
      const deferred = deferredEvolution;
      const afterRestore = store.getState();
      if (
        deferred !== null &&
        afterRestore.pendingEvolution?.afterWhiteout === true
      ) {
        deferredEvolution = null;
        if (afterRestore.save !== null && game !== undefined) {
          const offers = computePostBattleEvolutionOffers({
            snapshot: afterRestore.save,
            outcome: deferred.outcome,
            content: game,
            context: { ...deferred.context, afterWhiteout: true },
          });
          dispatch({ type: 'internal.evolutionChecked', offers });
        }
      }
    } catch {
      failWorld();
    }
  }

  /** Commit a map transition after its target map and entry anchor load. */
  async function transitionWorld(target: MapTransitionTarget): Promise<void> {
    const state = store.getState();
    if (state.save === null || worldCatalog === undefined) {
      failWorld();
      return;
    }
    const index = findMapIndex(worldCatalog, target.zoneId, target.subAreaId);
    if (index === null) {
      failWorld();
      return;
    }
    try {
      const map = await worldCatalog.loadMap(index.id);
      const player = resolveAnchor(map, target.anchorId);
      if (player === null) {
        failWorld();
        return;
      }
      dispatch({
        type: 'internal.worldResolved',
        mapId: index.id,
        map,
        player,
        location: {
          zoneId: target.zoneId,
          subAreaId: target.subAreaId,
          anchorId: target.anchorId,
        },
        spawns: await resolveMapSpawns(map, state.save),
        fastTravelDisabledReason: fastTravelDisabledReasonFor(index.id),
        persist: 'autosave',
      });
    } catch {
      failWorld();
    }
  }

  /**
   * Fast travel to a discovered waypoint of the current zone. It resolves the
   * waypoint from the compiled world index, loads only its map, and commits
   * the same zone-transition autosave as a walked transition. It never starts
   * an encounter, applies quest effects, or touches owned/unique instances.
   */
  async function fastTravelWorld(waypointId: string): Promise<void> {
    const state = store.getState();
    if (state.save === null || worldCatalog === undefined || state.world === null) {
      failWorld();
      return;
    }
    const records = Object.values(worldCatalog.worldIndexByMapId).sort((left, right) =>
      left.id < right.id ? -1 : left.id > right.id ? 1 : 0,
    );
    let target: {
      readonly site: { readonly tileX: number; readonly tileY: number };
      readonly record: (typeof records)[number];
    } | null = null;
    for (const record of records) {
      const site = record.sites.find(
        (candidate) =>
          candidate.category === 'waypoint' && candidate.id === waypointId,
      );
      if (site !== undefined) {
        target = { site, record };
        break;
      }
    }
    if (
      target === null ||
      target.record.zoneId !== state.world.zoneId ||
      !state.save.world.discoveredWaypoints.includes(waypointId) ||
      fastTravelDisabledReasonFor(state.world.mapId) !== null
    ) {
      dispatch({ type: 'internal.worldResolveFailed' });
      return;
    }
    try {
      const map = await worldCatalog.loadMap(target.record.id);
      const anchorId = positionAnchorId(target.site.tileX, target.site.tileY);
      const player = resolveAnchor(map, anchorId);
      if (player === null) {
        failWorld();
        return;
      }
      dispatch({
        type: 'internal.worldResolved',
        mapId: target.record.id,
        map,
        player,
        location: {
          zoneId: target.record.zoneId,
          subAreaId: target.record.subAreaId,
          anchorId,
        },
        spawns: await resolveMapSpawns(map, state.save),
        fastTravelDisabledReason: fastTravelDisabledReasonFor(target.record.id),
        persist: 'autosave',
      });
    } catch {
      failWorld();
    }
  }

  async function readSlot(slotId: SaveSlotId): Promise<void> {
    let result: SaveReadResult;
    try {
      result = await save.readSlot(slotId);
    } catch {
      dispatch({ type: 'internal.slotLoadFailed' });
      return;
    }
    dispatch({ type: 'internal.slotLoaded', slotId, result });
  }

  async function interpret(effect: AppEffect): Promise<void> {
    try {
      switch (effect.type) {
        case 'save.listSlots':
          await refreshSlots();
          return;
        case 'save.readSlot':
          await readSlot(effect.slotId);
          return;
        case 'save.createStarterPending':
          await createStarterPending(effect.slotId, effect.playerName);
          return;
        case 'save.commitStarter':
          await commitStarter(
            effect.slotId,
            effect.speciesId,
            effect.nickname,
          );
          return;
        case 'save.writePending':
          await writePending(effect.pending);
          return;
        case 'save.writeCurrent':
          dispatch({ type: 'internal.saveStarted' });
          await writeCurrentSnapshot();
          return;
        case 'save.deleteSlot':
          await deleteSlot(effect.slotId);
          return;
        case 'save.exportSlot':
          await exportSlot(effect.slotId, effect.raw);
          return;
        case 'save.inspectImport':
          await inspectImport(effect.input);
          return;
        case 'save.importSnapshot':
          await importSnapshot(effect.slotId, effect.snapshot);
          return;
        case 'world.resolveStart':
          await startWorld();
          return;
        case 'world.loadLocation':
          await resumeWorld(effect.location);
          return;
        case 'world.transition':
          await transitionWorld(effect.target);
          return;
        case 'world.interaction':
          await dispatchInteraction(effect);
          return;
        case 'dialogue.startHandoff':
          startHandoff();
          return;
        case 'dialogue.stage':
          onDialogueStage?.(effect.scriptId, effect.actions);
          return;
        case 'save.autosave':
          autosave.trigger(effect.trigger);
          return;
        case 'world.fastTravel':
          await fastTravelWorld(effect.waypointId);
          return;
        case 'world.refreshSpawns': {
          const state = store.getState();
          if (state.world === null || state.save === null) return;
          const spawns = await resolveMapSpawns(state.world.map, state.save);
          dispatch({ type: 'internal.worldSpawns', spawns });
          return;
        }
        case 'device.writeSettings':
          try {
            await save.writeDeviceSettings(effect.settings);
          } catch {
            dispatch({ type: 'internal.deviceWriteFailed' });
          }
          return;
        case 'audio.setMix':
          try {
            options.audio?.setMix(effect.patch);
          } catch {
            // A bad patch must never stall settings; the stored value stays.
          }
          return;
        case 'battle.start':
          await startBattle(effect.spawnId);
          return;
        case 'battle.startGym':
          await startGymBattle(effect.gymId);
          return;
        case 'battle.startRival':
          await startRivalBattle(effect.rivalId);
          return;
        case 'battle.startLeague':
          await startLeagueBattle(effect.leagueId);
          return;
        case 'battle.startFieldLead':
          await startFieldLeadBattle(effect.fieldLeadId);
          return;
        case 'battle.startClassTrainer':
          await startClassTrainerBattle(effect.battle);
          return;
        case 'battle.act':
          actBattle(effect.action);
          return;
        case 'battle.resolveMoveLearn':
          resolveBattleMoveLearn(effect.decision);
          return;
        case 'evolution.commit': {
          if (game === undefined) {
            dispatch({
              type: 'internal.evolutionCommitted',
              ok: false,
              instanceId: effect.instanceId,
              outcomeId: effect.outcomeId,
              uniqueSlotFilled: false,
              reason: 'unavailable',
            });
            return;
          }
          const committed = await commitEvolution(host, game, {
            instanceId: effect.instanceId,
            outcomeId: effect.outcomeId,
          });
          dispatch({
            type: 'internal.evolutionCommitted',
            ok: committed.ok,
            instanceId: effect.instanceId,
            outcomeId: effect.outcomeId,
            uniqueSlotFilled: committed.ok
              ? committed.acquired.uniqueSlotFilled
              : false,
            companions: committed.ok
              ? (committed.acquired.companions ?? [])
              : [],
            ...(committed.ok ? {} : { reason: committed.reason }),
          });
          return;
        }
        case 'audio.playMusic':
          try {
            await options.audio?.playMusic(effect.assetId);
          } catch {
            // Music is best-effort.
          }
          return;
        case 'audio.playStinger':
          try {
            await options.audio?.playStinger(effect.assetId);
          } catch {
            // Stingers are best-effort.
          }
          return;
        case 'audio.playSfx':
          try {
            await options.audio?.playSfx(effect.assetId);
          } catch {
            // Cues are best-effort.
          }
          return;
        case 'audio.playCry':
          try {
            await options.audio?.playCry(effect.formKey);
          } catch {
            // Cries are best-effort.
          }
          return;
      }
    } catch {
      // Every branch handles its own domain failures; this is the last guard
      // that keeps a busy flag from sticking forever.
      switch (effect.type) {
        case 'save.listSlots':
        case 'save.readSlot':
          dispatch({ type: 'internal.slotLoadFailed' });
          return;
        case 'save.deleteSlot':
          dispatch({ type: 'internal.deleteFailed' });
          return;
        case 'save.exportSlot':
          dispatch({ type: 'internal.exportFailed' });
          return;
        case 'save.inspectImport':
        case 'save.importSnapshot':
          dispatch({ type: 'internal.importFailed' });
          return;
        case 'save.writeCurrent': {
          const state = store.getState();
          dispatch({
            type: 'internal.writeFailed',
            slotId: state.activeSlotId ?? SAVE_SLOT_IDS[0],
            snapshot: null,
            purpose: 'save',
            reason: 'unknown',
          });
          return;
        }
        case 'save.createStarterPending':
        case 'save.commitStarter':
        case 'save.writePending':
          // The specific branches already converted failures to commands.
          return;
        case 'world.resolveStart':
        case 'world.loadLocation':
        case 'world.transition':
          failWorld();
          return;
        case 'world.interaction':
          dispatch({ type: 'internal.interactionUnavailable' });
          return;
        case 'dialogue.startHandoff':
          dispatch({ type: 'internal.handoffDialogueFailed' });
          return;
        case 'dialogue.stage':
          return;
        case 'save.autosave':
          return;
        case 'world.fastTravel':
          failWorld();
          return;
        case 'world.refreshSpawns':
          return;
        case 'device.writeSettings':
          dispatch({ type: 'internal.deviceWriteFailed' });
          return;
        case 'audio.setMix':
          return;
        case 'battle.start':
          failBattle();
          return;
        case 'battle.startGym':
          failBattle();
          return;
        case 'battle.startRival':
          failBattle();
          return;
        case 'battle.startFieldLead':
          failBattle();
          return;
        case 'battle.startClassTrainer':
          failBattle();
          return;
        case 'battle.act':
          failBattle();
          return;
        case 'battle.resolveMoveLearn':
          return;
        case 'evolution.commit': {
          dispatch({
            type: 'internal.evolutionCommitted',
            ok: false,
            instanceId: effect.instanceId,
            outcomeId: effect.outcomeId,
            uniqueSlotFilled: false,
            reason: 'unknown',
          });
          return;
        }
        case 'audio.playMusic':
        case 'audio.playStinger':
        case 'audio.playSfx':
        case 'audio.playCry':
          return;
      }
    }
  }

  async function writeForAutosave(): Promise<SaveWriteResult> {
    const state = store.getState();
    if (!canAutosave(state)) {
      return failure(
        SAVE_SLOT_IDS[0],
        'unavailable',
        'There is no active journey to autosave.',
      );
    }
    dispatch({ type: 'internal.saveStarted' });
    return writeCurrentSnapshot();
  }

  async function commitAutosaveInternal(
    trigger: AutosaveTrigger,
  ): Promise<SaveWriteResult> {
    const state = store.getState();
    if (!canAutosave(state)) {
      return failure(
        state.activeSlotId ?? SAVE_SLOT_IDS[0],
        'unavailable',
        'There is no active journey to autosave.',
      );
    }
    autosave.trigger(trigger);
    const result = await autosave.flush();
    if (result !== null) return result;
    return failure(
      state.activeSlotId ?? SAVE_SLOT_IDS[0],
      'unknown',
      'The autosave did not complete.',
    );
  }

  const autosave: AutosaveScheduler = createAutosaveScheduler({
    write: () => writeForAutosave(),
    ...(options.autosave ?? {}),
  });

  async function loadDeviceSettings(): Promise<void> {
    let settings: DeviceSettings = createDefaultDeviceSettings();
    try {
      settings = normalizeDeviceSettings(await save.readDeviceSettings());
    } catch {
      // A damaged or missing settings record falls back to accepted defaults.
    }
    dispatch({ type: 'internal.deviceSettingsLoaded', settings });
    try {
      options.audio?.setMix(settings.audio);
    } catch {
      // The audio adapter validates its own mix; never block startup on it.
    }
  }

  const ready = (async () => {
    await refreshSlots();
    await loadDeviceSettings();
  })();
  void save.requestPersistentStorage().catch(() => undefined);

  return {
    store,
    ready,
    dispatch,
    currentSnapshot: () => store.getState().save,
    applySnapshot: (snapshot) => {
      dispatch({ type: 'internal.gameplaySnapshot', snapshot });
    },
    triggerAutosave: (trigger) => {
      const state = store.getState();
      if (!canAutosave(state)) return;
      autosave.trigger(trigger);
    },
    commitAutosave: async (trigger) => {
      return commitAutosaveInternal(trigger);
    },
    flushAutosave: async () => {
      await autosave.flush();
      await autosave.whenIdle();
    },
    dispose: () => {
      disposed = true;
      autosave.dispose();
    },
  };
}
