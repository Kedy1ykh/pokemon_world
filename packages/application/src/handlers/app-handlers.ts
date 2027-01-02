import {
  COMPLETION_MARK_IDS,
  MAP_DIRECTION_OFFSETS,
  activeDialogueStatement,
  advanceDialogueCursor,
  advanceQuests,
  appendMessageLog,
  applyQuestEffects,
  buyShopItem,
  computeItemEvolutionOffers,
  computeSummaryEvolutionOffers,
  defeatVisibleSpawn,
  enteredInteractionObject,
  exploreAroundTile,
  isDialogueComplete,
  healPartyAtPoint,
  createStorageBox,
  depositInstance,
  discoverQuestInSnapshot,
  findInstance,
  findInstanceLocation,
  fieldItemEffect,
  forgetMove,
  giveHeldItem,
  interactionLabel,
  interactionTarget,
  moveBetweenBoxes,
  moveWithinParty,
  moveWithinStorage,
  ownedItemCount,
  placeSavePin,
  positionAnchorId,
  releaseInstance,
  removeSavePin,
  renameInstance,
  renameStorageBox,
  reorderMove,
  replaceInstance,
  replaceSaveBody,
  restAtHealingPoint,
  sellShopItem,
  setSaveLocation,
  startDialogueCursor,
  stepPlayer,
  takeHeldItem,
  touchSaveSnapshot,
  tossBagItem,
  useItemOnParty,
  useMoveReminder,
  validatePlayerName,
  visibleSpawnAtTile,
  visibleUniqueSpawnAtTile,
  whiteoutAtLastHealingPoint,
  validateNickname,
  withdrawInstance,
  type AppendMessage,
  type CompletionMarkId,
  type DialogueCursor,
  type DisplayNameIssue,
  type Effect,
  type EvolutionOffer,
  type GameContent,
  type LocationState,
  type QuestAdvanceEvent,
  type QuestEffectContext,
  type SaveSlotId,
  type SaveSlotStatus,
  type SaveContentFacts,
  type SaveSnapshot,
  type StageAction,
} from '@pokeworld/core';
import type { AppCommand, AppEffect } from '../commands/commands';
import { buildProgressBeats } from '../battle/presentation';
import type { SaveWriteFailureReason } from '../ports';
import {
  resetDeviceControls,
  resetDeviceTutorials,
  updateDeviceAccessibility,
  updateDeviceAudio,
  updateDeviceBattle,
  updateDeviceControls,
  updateDeviceDialogue,
  updateDeviceTutorials,
  type DeviceSettings,
} from '../device-settings';
import { setControlBinding } from '../controls';
import type { TutorialTrigger } from '../tutorial/catalog';
import { acquireUniqueInSnapshot } from '../gameplay/unique-acquire';
import { currentEvolutionContext } from '../gameplay/evolution-context';
import { initialFlagIds, type QuestCatalog } from '../quests/catalog';
import {
  appMessage,
  type AppMessageCode,
} from '../state/messages';
import type {
  AppScreen,
  AppState,
  EvolutionRuntimeState,
  EvolutionSceneState,
  MenuBlocker,
  MenuScreen,
  PendingWrite,
  WorldRuntimeState,
} from '../state/app-state';
import type { ServiceCatalog } from '../world/services';
import { weatherForLocation, type WorldCatalog } from '../world/catalog';
import {
  creditsOfferPending,
  creditsSeenPending,
} from '../selectors/completion';
import { selectWorldMusicId } from '../selectors/world';
import {
  emptyMessageLogRuntime,
  type DialogueRuntimeState,
  type MessageLogRuntimeState,
} from '../state/dialogue';

export interface CommandOutcome {
  readonly state: AppState;
  readonly effects: readonly AppEffect[];
}

/** Content the pure menu rules need; injected, never stored in AppState. */
export interface AppCommandContext {
  readonly game?: GameContent;
  readonly services?: ServiceCatalog;
  /** Authored quest family: definitions, flags, and exclusive groups. */
  readonly quests?: QuestCatalog;
  /** Content facts the pure pin rules validate against. */
  readonly facts?: SaveContentFacts;
  /** World catalog: authored zone facts such as the field-music cue. */
  readonly world?: Pick<WorldCatalog, 'zonesById'>;
}

/** The neutral title state used by a normal return and by Save & Exit. */
function toTitle(state: AppState): AppState {
  return {
    ...state,
    phase: 'title',
    screen: 'title',
    save: null,
    activeSlotId: null,
    pendingSlotId: null,
    pendingWrite: null,
    importState: null,
    busy: false,
    saveStatus: 'idle',
    error: null,
    notice: null,
    world: null,
    interaction: null,
    dialogue: null,
    battle: null,
    service: null,
    messageLog: emptyMessageLogRuntime(),
    handoffStage: 'ready',
    menuStack: [],
    menuReturnFocus: null,
    blockers: [],
    pendingEvolution: null,
    evolution: null,
    tutorialTriggers: [],
    progressBox: null,
    exitAfterSave: false,
    completionAck: null,
    completionOffer: false,
  };
}

function addedCompletionMarks(
  previous: SaveSnapshot | null,
  next: SaveSnapshot,
): readonly CompletionMarkId[] {
  if (previous === null) return [];
  const before = new Set(previous.completion.marks);
  return next.completion.marks.filter((mark) => !before.has(mark));
}

/**
 * Remember completion tracks that finished during this beat. The marks ride
 * the existing save; only the pending acknowledgement is transient runtime
 * state, so loading a save never re-offers an acknowledgement.
 */
interface CompletionAcknowledgement {
  readonly state: AppState;
  readonly added: readonly CompletionMarkId[];
}

function acknowledgeCompletionMarks(
  state: AppState,
  previous: SaveSnapshot | null,
  next: SaveSnapshot,
): CompletionAcknowledgement {
  const added = addedCompletionMarks(previous, next);
  if (added.length === 0) return { state, added };
  const marks = new Set<CompletionMarkId>([
    ...(state.completionAck ?? []),
    ...added,
  ]);
  return {
    state: {
      ...state,
      completionAck: COMPLETION_MARK_IDS.filter((mark) => marks.has(mark)),
    },
    added,
  };
}

function canPresentCompletionAcknowledgement(state: AppState): boolean {
  return (
    state.completionAck !== null &&
    state.save !== null &&
    state.phase === 'overworld' &&
    state.screen === 'overworld' &&
    state.menuStack.length === 0 &&
    state.dialogue === null &&
    state.battle === null &&
    state.progressBox === null &&
    state.evolution === null &&
    state.service === null &&
    !state.messageLog.open &&
    state.blockers.length === 0 &&
    !state.busy &&
    state.world !== null
  );
}

function presentCompletionAcknowledgement(state: AppState): AppState {
  if (!canPresentCompletionAcknowledgement(state)) return state;
  return {
    ...state,
    completionAck: null,
    completionOffer: true,
    screen: 'certificate',
    menuStack: ['certificate'],
    menuReturnFocus: null,
    interaction: null,
    error: null,
    notice: null,
  };
}

function unwindMenuScreen(state: AppState): AppState {
  const stack = state.menuStack.slice(0, -1);
  const top = stack[stack.length - 1];
  const screen: AppScreen =
    top ?? (state.phase === 'overworld' ? 'overworld' : 'title');
  return {
    ...state,
    screen,
    menuStack: stack,
    service: null,
    menuReturnFocus: state.screen,
    exitAfterSave: false,
    error: null,
    notice: null,
  };
}

/**
 * Apply a menu-driven snapshot mutation. It never writes: manual save and the
 * accepted autosave triggers remain the only reasons a snapshot reaches the
 * save service. A failed manual-save retry candidate follows the new state.
 */
function withMenuSnapshot(
  state: AppState,
  snapshot: SaveSnapshot,
  notice: AppMessageCode | null,
): AppState {
  const pendingWrite =
    state.pendingWrite !== null && state.pendingWrite.purpose === 'save'
      ? { ...state.pendingWrite, snapshot }
      : state.pendingWrite;
  return {
    ...state,
    save: snapshot,
    pendingWrite,
    saveStatus: 'idle',
    error: null,
    notice: notice === null ? null : appMessage(notice),
  };
}

function menuFailure(state: AppState, code: AppMessageCode): CommandOutcome {
  return { state: { ...state, error: appMessage(code), notice: null }, effects: [] };
}

function menuActionGuard(state: AppState): boolean {
  return (
    !state.busy &&
    state.save !== null &&
    state.activeSlotId !== null &&
    state.menuStack.length > 0 &&
    state.blockers.length === 0
  );
}

/**
 * Persist one device-settings change outside every save snapshot. The write
 * effect is best-effort: the controller reports a truthful failure but the
 * in-session value stays applied.
 */
function persistDeviceSettings(
  state: AppState,
  settings: DeviceSettings,
): CommandOutcome {
  return {
    state: { ...state, deviceSettings: settings },
    effects: [{ type: 'device.writeSettings', settings }],
  };
}

/** Add one gameplay tutorial trigger once; repeated events are coalesced. */
function withTutorialTrigger(
  state: AppState,
  trigger: TutorialTrigger,
): AppState {
  if (
    state.tutorialTriggers.some(
      (existing) =>
        existing.moment === trigger.moment &&
        existing.fieldTaskStage === trigger.fieldTaskStage &&
        existing.fieldTaskId === trigger.fieldTaskId &&
        existing.fieldTaskStepId === trigger.fieldTaskStepId,
    )
  ) {
    return state;
  }
  return {
    ...state,
    tutorialTriggers: [...state.tutorialTriggers, trigger],
  };
}

/**
 * Pin edits are playable-state actions: only from the open Map overlay in a
 * safe overworld state. Battle, cutscene, scripted beats, dialogue, the
 * message log, and transitions all refuse them.
 */
function pinSafeState(state: AppState): boolean {
  return (
    !state.busy &&
    state.phase === 'overworld' &&
    state.screen === 'map' &&
    state.save !== null &&
    state.world !== null &&
    !state.world.transitioning &&
    state.dialogue === null &&
    !state.messageLog.open &&
    state.blockers.length === 0 &&
    state.battle === null
  );
}

function pinFailureMessage(
  code: 'limit' | 'duplicate' | 'unknown-location' | 'undiscovered-location',
): AppMessageCode {
  return code === 'limit' ? 'error.pin-limit' : 'error.pin-unavailable';
}

const IDLE = (state: AppState): CommandOutcome => ({ state, effects: [] });

/** Add the battle blocker without duplicating it. */
function withBattleBlocker(state: AppState): readonly MenuBlocker[] {
  return state.blockers.includes('battle')
    ? state.blockers
    : [...state.blockers, 'battle'];
}

function withoutBattleBlocker(state: AppState): readonly MenuBlocker[] {
  return state.blockers.filter((blocker) => blocker !== 'battle');
}

function withScriptedBlocker(state: AppState): readonly MenuBlocker[] {
  return state.blockers.includes('scripted')
    ? state.blockers
    : [...state.blockers, 'scripted'];
}

function withoutScriptedBlocker(state: AppState): readonly MenuBlocker[] {
  return state.blockers.filter((blocker) => blocker !== 'scripted');
}

function defaultEvolutionSelection(offer: EvolutionOffer | undefined): string | null {
  return offer?.options.find((option) => !option.disabled)?.outcomeId ?? null;
}

function startEvolution(
  state: AppState,
  offers: readonly EvolutionOffer[],
): AppState {
  return {
    ...state,
    pendingEvolution: null,
    evolution: {
      offers,
      index: 0,
      selectedOutcomeId: defaultEvolutionSelection(offers[0]),
      scene: null,
      refusal: null,
    },
    blockers: withScriptedBlocker(state),
  };
}

/** Start an evolution from a field action: the full-screen flow owns the screen. */
function startEvolutionFromMenu(
  state: AppState,
  offers: readonly EvolutionOffer[],
): AppState {
  return startEvolution(
    {
      ...state,
      menuStack: [],
      screen: state.phase === 'overworld' ? 'overworld' : state.screen,
      menuReturnFocus: null,
      service: null,
      error: null,
      notice: null,
    },
    offers,
  );
}

/**
 * Count one overworld step for party members that have a steps-gated
 * evolution outcome. Other members keep the untouched snapshot identity.
 */
function withPartyStep(
  save: SaveSnapshot,
  game: GameContent | undefined,
): SaveSnapshot {
  if (game === undefined) return save;
  const trackedForms = new Set(
    game.progression.evolutionOutcomes
      .filter((outcome) =>
        outcome.conditions.some((condition) => condition.kind === 'steps'),
      )
      .map((outcome) => outcome.sourceFormKey),
  );
  if (trackedForms.size === 0) return save;
  let changed = false;
  const instances = save.party.instances.map((instance) => {
    if (!trackedForms.has(instance.formKey)) return instance;
    changed = true;
    return {
      ...instance,
      evolutionCounters: {
        ...instance.evolutionCounters,
        partySteps: instance.evolutionCounters.partySteps + 1,
      },
    };
  });
  return changed ? replaceSaveBody(save, { party: { instances } }) : save;
}

/**
 * Begin the queued evolution check once the battle and any post-battle GBA
 * lines have closed. A whiteout check waits for its deferred offers, and an
 * all-disabled check is already silent.
 */
function maybeStartEvolution(state: AppState): AppState {
  if (
    state.battle !== null ||
    state.progressBox !== null ||
    state.evolution !== null
  ) {
    return state;
  }
  const pending = state.pendingEvolution;
  if (
    pending === null ||
    pending.afterWhiteout ||
    pending.offers.length === 0
  ) {
    return presentCompletionAcknowledgement({
      ...state,
      pendingEvolution: pending?.afterWhiteout === true ? pending : null,
      blockers: withoutScriptedBlocker(state),
    });
  }
  return presentCompletionAcknowledgement(startEvolution(state, pending.offers));
}

function afterEvolutionOffer(
  state: AppState,
  evolution: EvolutionRuntimeState,
  effects: readonly AppEffect[],
): CommandOutcome {
  const nextIndex = evolution.index + 1;
  if (nextIndex < evolution.offers.length) {
    const nextOffer = evolution.offers[nextIndex]!;
    return {
      state: {
        ...state,
        pendingEvolution: null,
        evolution: {
          offers: evolution.offers,
          index: nextIndex,
          selectedOutcomeId: defaultEvolutionSelection(nextOffer),
          scene: null,
          refusal: null,
        },
      },
      effects,
    };
  }
  return {
    state: presentCompletionAcknowledgement({
      ...state,
      pendingEvolution: null,
      evolution: null,
      blockers: withoutScriptedBlocker(state),
    }),
    effects,
  };
}

function finishEvolutionScene(
  state: AppState,
  evolution: EvolutionRuntimeState,
  scene: EvolutionSceneState,
): CommandOutcome {
  const effects: readonly AppEffect[] = scene.uniqueSlotFilled
    ? [{ type: 'audio.playStinger', assetId: 'stinger:acquisition' }]
    : [];
  return afterEvolutionOffer(state, evolution, effects);
}

function revealEvolution(
  state: AppState,
  evolution: EvolutionRuntimeState,
  scene: EvolutionSceneState,
): CommandOutcome {
  if (scene.revealRequested) return IDLE(state);
  const nextScene: EvolutionSceneState = {
    ...scene,
    beat: 3,
    revealRequested: true,
  };
  return {
    state: {
      ...state,
      evolution: { ...evolution, scene: nextScene },
      messageLog: logMessage(state, {
        kind: 'progress',
        text: scene.endCaption,
      }),
    },
    effects: [
      { type: 'audio.playCry', formKey: scene.targetFormKey },
      {
        type: 'evolution.commit',
        instanceId: scene.instanceId,
        outcomeId: scene.outcomeId,
      },
    ],
  };
}

function slotStatus(state: AppState, slotId: SaveSlotId): SaveSlotStatus {
  const found = state.slots.find((status) => status.slotId === slotId);
  if (found !== undefined) return found;
  return {
    slotId,
    state: 'empty',
    summary: null,
    starterPending: false,
    recoveryCount: 0,
  };
}

function firstEmptySlot(state: AppState): SaveSlotId | null {
  return (
    state.slots.find((status) => status.state === 'empty')?.slotId ?? null
  );
}

function nameMessage(reason: DisplayNameIssue): AppMessageCode {
  switch (reason) {
    case 'empty':
      return 'error.name-empty';
    case 'too-long':
      return 'error.name-too-long';
    case 'invalid-character':
      return 'error.name-invalid-character';
  }
}

function saveFailureMessage(reason: SaveWriteFailureReason): AppMessageCode {
  switch (reason) {
    case 'quota':
      return 'error.save-failed-quota';
    case 'unavailable':
      return 'error.save-failed-unavailable';
    case 'aborted':
      return 'error.save-failed-aborted';
    case 'invalid':
      return 'error.save-failed-invalid';
    case 'unknown':
      return 'error.save-failed-unknown';
  }
}

const STARTER_SCREEN: AppScreen = 'starter-select';

function worldLocation(
  world: Pick<WorldRuntimeState, 'zoneId' | 'subAreaId'>,
  anchorId: string,
): LocationState {
  return { zoneId: world.zoneId, subAreaId: world.subAreaId, anchorId };
}

function logMessage(
  state: AppState,
  message: AppendMessage,
): MessageLogRuntimeState {
  const next = appendMessageLog(
    { entries: state.messageLog.entries, nextId: state.messageLog.nextId },
    message,
  );
  return {
    ...state.messageLog,
    entries: next.entries,
    nextId: next.nextId,
  };
}

function appendActiveLine(
  state: AppState,
  cursor: DialogueCursor,
  castNames: Readonly<Record<string, string>>,
): AppState {
  const statement = activeDialogueStatement(cursor);
  if (statement === null || statement.kind !== 'line') return state;
  const speaker =
    statement.speakerId === undefined
      ? null
      : castNames[statement.speakerId] ?? statement.speakerId;
  return {
    ...state,
    messageLog: logMessage(state, {
      kind: 'dialogue',
      speaker,
      text: statement.text,
    }),
  };
}

interface AppliedEffects {
  readonly ok: boolean;
  readonly state: AppState;
  readonly questEvents: readonly QuestAdvanceEvent[];
  readonly completionMarkAdded: boolean;
}

function questEffectContext(
  state: AppState,
  context: AppCommandContext,
): QuestEffectContext | null {
  if (state.save === null || context.quests === undefined) return null;
  const catalog = context.quests;
  const game = context.game;
  const acquireUnique =
    game === undefined
      ? undefined
      : (snapshot: SaveSnapshot, speciesId: string): SaveSnapshot =>
          acquireUniqueInSnapshot(snapshot, speciesId, game, catalog);
  return {
    ...(game === undefined ? {} : { facts: game.save }),
    flagGroups: catalog.flagGroups,
    ...(acquireUnique === undefined ? {} : { acquireUnique }),
    discoverQuest: (snapshot, questId) =>
      discoverQuestInSnapshot(snapshot, questId, catalog.quests),
  };
}

/**
 * The weather quest conditions read: the current zone's deterministic
 * weather for the save's time phase, falling back to the active map's
 * already-derived spawn weather when no zone catalog is available. Weather is
 * never stored in the save.
 */
function currentWeather(
  state: AppState,
  context: AppCommandContext,
): string | undefined {
  const save = state.save;
  if (save !== null && context.world !== undefined) {
    const weather = weatherForLocation(
      save,
      context.world,
      state.world?.zoneId ?? null,
    );
    if (weather !== undefined) return weather;
  }
  return state.world?.spawns.weather;
}

function applyEffectsToState(
  state: AppState,
  effects: readonly Effect[],
  context: AppCommandContext = {},
): AppliedEffects {
  if (state.save === null) {
    return { ok: true, state, questEvents: [], completionMarkAdded: false };
  }
  const effectContext = questEffectContext(state, context);
  if (effectContext === null) {
    // Without quest content the effect vocabulary still applies, but quest
    // discovery/acquisition hooks are absent and two-way effects fail.
    const result = applyQuestEffects(state.save, effects);
    if (!result.ok) {
      return {
        ok: false,
        state: {
          ...state,
          error: appMessage('error.effect-failed'),
          notice: null,
        },
        questEvents: [],
        completionMarkAdded: false,
      };
    }
    const acknowledged = acknowledgeCompletionMarks(
      state,
      state.save,
      result.snapshot,
    );
    return {
      ok: true,
      state: {
        ...acknowledged.state,
        save: result.snapshot,
        error: null,
        notice: null,
      },
      questEvents: [],
      completionMarkAdded: acknowledged.added.length > 0,
    };
  }
  const result = applyQuestEffects(state.save, effects, effectContext);
  if (!result.ok) {
    return {
      ok: false,
      state: {
        ...state,
        error: appMessage('error.effect-failed'),
        notice: null,
      },
      questEvents: [],
      completionMarkAdded: false,
    };
  }
  const catalog = context.quests!;
  const weather = currentWeather(state, context);
  const advanced = advanceQuests(result.snapshot, {
    questDefinitions: catalog.quests,
    flagGroups: catalog.flagGroups,
    initialFlags: initialFlagIds(catalog.flags),
    ...(weather === undefined ? {} : { weather }),
    ...(effectContext.facts === undefined
      ? {}
      : { facts: effectContext.facts }),
    ...(effectContext.acquireUnique === undefined
      ? {}
      : { acquireUnique: effectContext.acquireUnique }),
  });
  if (!advanced.ok) {
    return {
      ok: false,
      state: {
        ...state,
        error: appMessage('error.effect-failed'),
        notice: null,
      },
      questEvents: [],
      completionMarkAdded: false,
    };
  }
  const acknowledged = acknowledgeCompletionMarks(
    state,
    state.save,
    advanced.snapshot,
  );
  return {
    ok: true,
    state: {
      ...acknowledged.state,
      save: advanced.snapshot,
      error: null,
      notice: null,
    },
    questEvents: advanced.events,
    completionMarkAdded: acknowledged.added.length > 0,
  };
}

function finishDialogue(
  state: AppState,
  dialogue: DialogueRuntimeState,
): CommandOutcome {
  if (dialogue.handoffLocation !== null && state.save !== null) {
    const save = setSaveLocation(state.save, dialogue.handoffLocation);
    return {
      state: {
        ...state,
        save,
        dialogue: null,
        handoffStage: 'ready',
        busy: true,
        saveStatus: 'saving',
        error: null,
        notice: null,
      },
      effects: [{ type: 'save.writeCurrent' }],
    };
  }
  return {
    state: presentCompletionAcknowledgement({ ...state, dialogue: null }),
    effects: [
      ...(dialogue.battleGymId === undefined
        ? []
        : [{ type: 'battle.startGym' as const, gymId: dialogue.battleGymId }]),
      ...(dialogue.battleRivalId === undefined
        ? []
        : [
            {
              type: 'battle.startRival' as const,
              rivalId: dialogue.battleRivalId,
            },
          ]),
      ...(dialogue.battleLeagueId === undefined
        ? []
        : [
            {
              type: 'battle.startLeague' as const,
              leagueId: dialogue.battleLeagueId,
            },
          ]),
      ...(dialogue.battleFieldLeadId === undefined
        ? []
        : [
            {
              type: 'battle.startFieldLead' as const,
              fieldLeadId: dialogue.battleFieldLeadId,
            },
          ]),
      ...(dialogue.battleClassTrainer === undefined
        ? []
        : [
            {
              type: 'battle.startClassTrainer' as const,
              battle: dialogue.battleClassTrainer,
            },
          ]),
      ...(dialogue.autosaveTrigger === undefined
        ? []
        : [
            {
              type: 'save.autosave' as const,
              trigger: dialogue.autosaveTrigger,
            },
          ]),
    ],
  };
}

function withStageEffects(
  outcome: CommandOutcome,
  scriptId: string,
  actions: readonly StageAction[],
): CommandOutcome {
  if (actions.length === 0) return outcome;
  return {
    state: outcome.state,
    effects: [
      { type: 'dialogue.stage', scriptId, actions },
      ...outcome.effects,
    ],
  };
}

function advanceDialogue(
  state: AppState,
  dialogue: DialogueRuntimeState,
): CommandOutcome {
  const stepped = advanceDialogueCursor(dialogue.cursor);
  if (isDialogueComplete(stepped.cursor)) {
    return withStageEffects(
      finishDialogue(state, dialogue),
      dialogue.scriptId,
      stepped.stageActions,
    );
  }
  const nextDialogue: DialogueRuntimeState = {
    ...dialogue,
    cursor: stepped.cursor,
  };
  return withStageEffects(
    {
      state: appendActiveLine(
        { ...state, dialogue: nextDialogue },
        stepped.cursor,
        dialogue.castNames,
      ),
      effects: [],
    },
    dialogue.scriptId,
    stepped.stageActions,
  );
}

/**
 * Gameplay tutorial triggers are scoped to the journey and current map;
 * returning to the title/save list, starting or loading a save, and changing
 * map retire any pending event callouts in one place.
 */
function clearsTutorialTriggers(command: AppCommand): boolean {
  switch (command.type) {
    case 'title.openSaveList':
    case 'newGame.submitName':
    case 'slot.continue':
    case 'world.enter':
    case 'world.fastTravel':
    case 'internal.worldResolved':
      return true;
    default:
      return false;
  }
}

/**
 * Pure command handler for the title, save-list, and new-game flow. It never
 * touches storage, content, randomness, or the clock; anything with side
 * effects is returned as data in `effects`.
 */
export function handleAppCommand(
  state: AppState,
  command: AppCommand,
  context: AppCommandContext = {},
): CommandOutcome {
  const cleared =
    state.tutorialTriggers.length > 0 && clearsTutorialTriggers(command)
      ? { ...state, tutorialTriggers: [] }
      : state;
  return handleAppCommandFrom(cleared, command, context);
}

function handleAppCommandFrom(
  state: AppState,
  command: AppCommand,
  context: AppCommandContext = {},
): CommandOutcome {
  switch (command.type) {
    case 'title.open': {
      if (state.busy) return IDLE(state);
      return {
        state: toTitle(state),
        effects: [{ type: 'save.listSlots' }],
      };
    }
    case 'title.openSaveList': {
      if (state.busy) return IDLE(state);
      return {
        state: {
          ...state,
          screen: 'save-list',
          menuStack: [],
          menuReturnFocus: null,
          exitAfterSave: false,
          error: null,
          notice: null,
        },
        effects: [{ type: 'save.listSlots' }],
      };
    }
    case 'newGame.request': {
      if (state.busy || !state.slotsLoaded) return IDLE(state);
      const status = slotStatus(state, command.slotId);
      const needsConfirmation = status.state !== 'empty';
      return {
        state: {
          ...state,
          screen: needsConfirmation ? 'confirm-overwrite' : 'name-entry',
          pendingSlotId: command.slotId,
          pendingWrite: null,
          menuStack: [],
          menuReturnFocus: null,
          exitAfterSave: false,
          error: null,
          notice: null,
        },
        effects: [],
      };
    }
    case 'newGame.confirmOverwrite': {
      if (
        state.busy ||
        state.screen !== 'confirm-overwrite' ||
        state.pendingSlotId === null
      ) {
        return IDLE(state);
      }
      return {
        state: {
          ...state,
          screen: 'name-entry',
          error: null,
          notice: null,
        },
        effects: [],
      };
    }
    case 'newGame.submitName': {
      if (
        state.busy ||
        state.pendingWrite !== null ||
        state.screen !== 'name-entry' ||
        state.pendingSlotId === null
      ) {
        return IDLE(state);
      }
      const validation = validatePlayerName(command.name);
      if (!validation.ok) {
        return {
          state: {
            ...state,
            error: appMessage(nameMessage(validation.reason)),
            notice: null,
          },
          effects: [],
        };
      }
      return {
        state: {
          ...state,
          busy: true,
          saveStatus: 'saving',
          error: null,
          notice: null,
          dialogue: null,
          messageLog: emptyMessageLogRuntime(),
          handoffStage: 'ready',
        },
        effects: [
          {
            type: 'save.createStarterPending',
            slotId: state.pendingSlotId,
            playerName: validation.value,
          },
        ],
      };
    }
    case 'newGame.cancel': {
      if (
        state.busy ||
        (state.screen !== 'name-entry' &&
          state.screen !== 'confirm-overwrite')
      ) {
        return IDLE(state);
      }
      return {
        state: {
          ...state,
          screen: 'save-list',
          pendingSlotId: null,
          pendingWrite: null,
          saveStatus: 'idle',
          error: null,
          notice: null,
        },
        effects: [],
      };
    }
    case 'save.retryPending': {
      if (
        state.busy ||
        state.pendingWrite === null ||
        state.blockers.length > 0
      ) {
        return IDLE(state);
      }
      return {
        state: {
          ...state,
          busy: true,
          saveStatus: 'saving',
          error: null,
          notice: null,
        },
        effects: [
          { type: 'save.writePending', pending: state.pendingWrite },
        ],
      };
    }
    case 'save.now': {
      if (
        state.busy ||
        state.blockers.length > 0 ||
        (state.pendingWrite !== null &&
          state.pendingWrite.purpose !== 'save') ||
        (state.phase !== 'handoff' && state.phase !== 'overworld') ||
        state.dialogue !== null ||
        state.messageLog.open ||
        state.save === null ||
        state.activeSlotId === null
      ) {
        return IDLE(state);
      }
      return {
        state: {
          ...state,
          busy: true,
          saveStatus: 'saving',
          error: null,
          notice: null,
        },
        effects: [{ type: 'save.writeCurrent' }],
      };
    }
    case 'starter.confirm': {
      if (
        state.busy ||
        state.pendingWrite !== null ||
        state.phase !== 'starter-pending' ||
        state.screen !== STARTER_SCREEN ||
        state.save === null ||
        state.save.chosenStarter !== null ||
        state.activeSlotId === null
      ) {
        return IDLE(state);
      }
      const candidate = state.save.starterRoll.candidates.find(
        (entry) => entry.speciesId === command.speciesId,
      );
      if (candidate === undefined) {
        return {
          state: {
            ...state,
            error: appMessage('error.unknown-starter'),
            notice: null,
          },
          effects: [],
        };
      }
      const nickname = validateNickname(command.nickname);
      if (!nickname.ok) {
        return {
          state: {
            ...state,
            error: appMessage('error.nickname-invalid'),
            notice: null,
          },
          effects: [],
        };
      }
      return {
        state: {
          ...state,
          busy: true,
          saveStatus: 'saving',
          error: null,
          notice: null,
        },
        effects: [
          {
            type: 'save.commitStarter',
            slotId: state.activeSlotId,
            speciesId: command.speciesId,
            nickname: nickname.value,
          },
        ],
      };
    }
    case 'starter.back': {
      if (state.busy || state.screen !== STARTER_SCREEN) return IDLE(state);
      return {
        state: {
          ...state,
          phase: 'title',
          screen: 'save-list',
          save: null,
          activeSlotId: null,
          pendingSlotId: null,
          pendingWrite: null,
          saveStatus: 'idle',
          error: null,
          notice: null,
          world: null,
          interaction: null,
          dialogue: null,
          messageLog: emptyMessageLogRuntime(),
          handoffStage: 'ready',
          completionAck: null,
          completionOffer: false,
        },
        effects: [{ type: 'save.listSlots' }],
      };
    }
    case 'handoff.begin': {
      if (
        state.busy ||
        state.phase !== 'handoff' ||
        state.dialogue !== null ||
        state.pendingWrite !== null ||
        state.save === null ||
        state.save.chosenStarter === null
      ) {
        return IDLE(state);
      }
      return {
        state: { ...state, error: null, notice: null },
        effects: [{ type: 'dialogue.startHandoff' }],
      };
    }
    case 'intro.begin': {
      if (
        state.busy ||
        state.phase !== 'handoff' ||
        state.screen !== 'handoff' ||
        state.handoffStage !== 'ready' ||
        state.dialogue !== null ||
        state.messageLog.open ||
        state.pendingWrite !== null ||
        state.error?.code === 'error.dialogue-failed' ||
        state.save === null ||
        state.save.chosenStarter === null
      ) {
        return IDLE(state);
      }
      return {
        state: { ...state, screen: 'intro', error: null, notice: null },
        effects: [],
      };
    }
    case 'dialogue.advance': {
      if (state.messageLog.open || state.dialogue === null) return IDLE(state);
      const statement = activeDialogueStatement(state.dialogue.cursor);
      if (statement === null || statement.kind !== 'line') return IDLE(state);
      return advanceDialogue(state, state.dialogue);
    }
    case 'dialogue.choose': {
      if (state.messageLog.open || state.dialogue === null) return IDLE(state);
      const statement = activeDialogueStatement(state.dialogue.cursor);
      if (statement === null || statement.kind !== 'prompt') return IDLE(state);
      const optionIndex = command.optionIndex;
      if (
        !Number.isInteger(optionIndex) ||
        optionIndex < 0 ||
        optionIndex >= statement.options.length
      ) {
        return IDLE(state);
      }
      const option = statement.options[optionIndex]!;
      const applied = applyEffectsToState(state, option.effects, context);
      if (!applied.ok) return { state: applied.state, effects: [] };
      let nextState = applied.state;
      if (
        (applied.questEvents.some(
          (event) => event.type === 'beat-complete',
        ) ||
          applied.completionMarkAdded) &&
        nextState.dialogue !== null &&
        nextState.dialogue.autosaveTrigger === undefined
      ) {
        // A prompt can close a quest beat. The quest-beat trigger commits
        // after the player has read the result and the box has closed.
        nextState = {
          ...nextState,
          dialogue: {
            ...nextState.dialogue,
            autosaveTrigger: 'quest-beat',
          },
        };
      }
      return advanceDialogue(nextState, nextState.dialogue ?? state.dialogue);
    }
    case 'messageLog.open': {
      if (
        state.messageLog.open ||
        (state.phase !== 'handoff' && state.phase !== 'overworld')
      ) {
        return IDLE(state);
      }
      return {
        state: {
          ...state,
          messageLog: { ...state.messageLog, open: true },
        },
        effects: [],
      };
    }
    case 'messageLog.close': {
      if (!state.messageLog.open) return IDLE(state);
      return {
        state: {
          ...state,
          messageLog: { ...state.messageLog, open: false },
        },
        effects: [],
      };
    }
    case 'messageLog.append': {
      if (command.text.trim().length === 0) return IDLE(state);
      return {
        state: {
          ...state,
          messageLog: logMessage(state, {
            kind: command.kind,
            speaker: command.speaker ?? null,
            text: command.text,
          }),
        },
        effects: [],
      };
    }
    case 'slot.continue': {
      if (state.busy) return IDLE(state);
      if (slotStatus(state, command.slotId).state === 'empty') {
        return IDLE(state);
      }
      return {
        state: {
          ...state,
          busy: true,
          pendingSlotId: command.slotId,
          menuStack: [],
          menuReturnFocus: null,
          exitAfterSave: false,
          error: null,
          notice: null,
        },
        effects: [{ type: 'save.readSlot', slotId: command.slotId }],
      };
    }
    case 'slot.deleteRequest': {
      if (state.busy) return IDLE(state);
      if (slotStatus(state, command.slotId).state === 'empty') {
        return IDLE(state);
      }
      return {
        state: {
          ...state,
          screen: 'confirm-delete',
          pendingSlotId: command.slotId,
          error: null,
          notice: null,
        },
        effects: [],
      };
    }
    case 'slot.deleteConfirm': {
      if (
        state.busy ||
        state.screen !== 'confirm-delete' ||
        state.pendingSlotId === null
      ) {
        return IDLE(state);
      }
      return {
        state: { ...state, busy: true, error: null, notice: null },
        effects: [
          { type: 'save.deleteSlot', slotId: state.pendingSlotId },
        ],
      };
    }
    case 'slot.cancelDialog': {
      if (
        state.busy ||
        (state.screen !== 'confirm-delete' &&
          state.screen !== 'confirm-overwrite')
      ) {
        return IDLE(state);
      }
      return {
        state: {
          ...state,
          screen: 'save-list',
          pendingSlotId: null,
          error: null,
          notice: null,
        },
        effects: [],
      };
    }
    case 'slot.exportRequest':
    case 'slot.exportRawRequest': {
      if (state.busy) return IDLE(state);
      if (slotStatus(state, command.slotId).state === 'empty') {
        return IDLE(state);
      }
      return {
        state: {
          ...state,
          busy: true,
          error: null,
          notice: null,
        },
        effects: [
          {
            type: 'save.exportSlot',
            slotId: command.slotId,
            raw: command.type === 'slot.exportRawRequest',
          },
        ],
      };
    }
    case 'import.inspect': {
      if (state.busy) return IDLE(state);
      return {
        state: { ...state, busy: true, error: null, notice: null },
        effects: [{ type: 'save.inspectImport', input: command.input }],
      };
    }
    case 'import.chooseTarget': {
      if (
        state.busy ||
        state.importState === null ||
        !state.importState.needsReplacement
      ) {
        return IDLE(state);
      }
      return {
        state: {
          ...state,
          importState: {
            ...state.importState,
            targetSlotId: command.slotId,
          },
          error: null,
        },
        effects: [],
      };
    }
    case 'import.confirm': {
      if (
        state.busy ||
        state.importState === null ||
        state.importState.targetSlotId === null
      ) {
        return IDLE(state);
      }
      return {
        state: { ...state, busy: true, error: null, notice: null },
        effects: [
          {
            type: 'save.importSnapshot',
            slotId: state.importState.targetSlotId,
            snapshot: state.importState.inspection.snapshot,
          },
        ],
      };
    }
    case 'import.cancel': {
      if (state.busy) return IDLE(state);
      return {
        state: {
          ...state,
          screen: 'save-list',
          importState: null,
          error: null,
          notice: null,
        },
        effects: [],
      };
    }
    case 'recovery.back': {
      if (state.busy || state.screen !== 'recovery') return IDLE(state);
      return {
        state: {
          ...state,
          screen: 'save-list',
          pendingSlotId: null,
          error: null,
          notice: null,
        },
        effects: [],
      };
    }
    case 'ui.clearMessages': {
      if (state.busy) return IDLE(state);
      return {
        state: { ...state, error: null, notice: null },
        effects: [],
      };
    }
    case 'world.enter': {
      if (
        state.busy ||
        state.phase !== 'handoff' ||
        state.screen !== 'intro' ||
        state.handoffStage !== 'ready' ||
        state.dialogue !== null ||
        state.messageLog.open ||
        state.pendingWrite !== null ||
        state.error?.code === 'error.dialogue-failed' ||
        state.save === null ||
        state.save.chosenStarter === null ||
        state.activeSlotId === null
      ) {
        return IDLE(state);
      }
      const savedLocation = state.save.location;
      return {
        state: {
          ...state,
          busy: true,
          saveStatus: 'saving',
          error: null,
          notice: null,
          world: null,
          interaction: null,
          service: null,
          menuStack: [],
          menuReturnFocus: null,
          exitAfterSave: false,
        },
        effects: [
          savedLocation === null
            ? { type: 'world.resolveStart' }
            : { type: 'world.loadLocation', location: savedLocation },
        ],
      };
    }
    case 'world.step': {
      if (
        state.busy ||
        state.phase !== 'overworld' ||
        state.world === null ||
        state.save === null ||
        state.world.transitioning ||
        state.dialogue !== null ||
        state.battle !== null ||
        state.evolution !== null ||
        state.progressBox !== null ||
        state.blockers.length > 0 ||
        state.messageLog.open
      ) {
        return IDLE(state);
      }
      // A visible wild spawn is an encounter: stepping toward its tile starts
      // the battle without moving (so the overworld position is preserved).
      const offset = MAP_DIRECTION_OFFSETS[command.direction];
      const spawn = visibleSpawnAtTile(
        state.world.spawns,
        state.world.player.tileX + offset.dx,
        state.world.player.tileY + offset.dy,
      );
      const uniqueSpawn = visibleUniqueSpawnAtTile(
        state.world.spawns,
        state.world.player.tileX + offset.dx,
        state.world.player.tileY + offset.dy,
      );
      if (spawn !== null || uniqueSpawn !== null) {
        return {
          state: {
            ...state,
            world: {
              ...state.world,
              player: { ...state.world.player, facing: command.direction },
            },
            interaction: null,
            busy: true,
            blockers: withBattleBlocker(state),
            error: null,
            notice: null,
          },
          effects: [
            {
              type: 'battle.start',
              spawnId: (uniqueSpawn ?? spawn)!.spawnId,
            },
          ],
        };
      }
      const step = stepPlayer(
        state.world.map,
        state.world.player,
        command.direction,
        new Set(state.save?.flags ?? []),
      );
      if (!step.moved) {
        return {
          state: {
            ...state,
            world: { ...state.world, player: step.player },
            interaction: null,
          },
          effects: [],
        };
      }
      if (step.transition !== null) {
        const transitionSave = withPartyStep(state.save, context.game);
        return {
          state: {
            ...state,
            save: transitionSave,
            world: {
              ...state.world,
              player: step.player,
              transitioning: true,
            },
            interaction: null,
          },
          effects: [
            { type: 'world.transition', target: step.transition.target },
          ],
        };
      }
      const anchorId = positionAnchorId(step.player.tileX, step.player.tileY);
      const location = worldLocation(state.world, anchorId);
      const moved = replaceSaveBody(state.save, {
        location,
        world: exploreAroundTile(
          state.save.world,
          state.world.map,
          step.player.tileX,
          step.player.tileY,
        ),
      });
      const save = withPartyStep(moved, context.game);
      const entered = enteredInteractionObject(
        state.world.map,
        step.player.tileX,
        step.player.tileY,
        new Set(state.save.flags),
      );
      return {
        state: {
          ...state,
          save,
          world: {
            ...state.world,
            player: step.player,
            anchorId,
          },
          interaction: null,
        },
        effects:
          entered === null
            ? []
            : [
                {
                  type: 'world.interaction',
                  object: entered,
                  zoneId: state.world.zoneId,
                  subAreaId: state.world.subAreaId,
                  event: 'enter',
                },
              ],
      };
    }
    case 'world.interact': {
      if (
        state.busy ||
        state.phase !== 'overworld' ||
        state.world === null ||
        state.world.transitioning ||
        state.dialogue !== null ||
        state.battle !== null ||
        state.evolution !== null ||
        state.progressBox !== null ||
        state.blockers.length > 0 ||
        state.messageLog.open
      ) {
        return IDLE(state);
      }
      const target = interactionTarget(
        state.world.map,
        state.world.player,
        new Set(state.save?.flags ?? []),
      );
      if (target === null) {
        return {
          state: { ...state, interaction: null },
          effects: [],
        };
      }
      if (target.kind === 'transition') {
        return {
          state: {
            ...state,
            interaction: null,
            world: { ...state.world, transitioning: true },
          },
          effects: [{ type: 'world.transition', target: target.target }],
        };
      }
      return {
        state: {
          ...state,
          interaction: {
            objectId: target.id,
            kind: target.kind,
            label: interactionLabel(target),
          },
        },
        effects: [
          {
            type: 'world.interaction',
            object: target,
            zoneId: state.world.zoneId,
            subAreaId: state.world.subAreaId,
            event: 'interact',
          },
        ],
      };
    }
    case 'world.clearInteraction': {
      if (state.interaction === null) return IDLE(state);
      return { state: { ...state, interaction: null }, effects: [] };
    }
    case 'internal.dialogueStarted': {
      if (state.save === null || state.dialogue !== null) return IDLE(state);
      const started = startDialogueCursor(
        command.variantIndex,
        command.statements,
      );
      const dialogue: DialogueRuntimeState = {
        scriptId: command.scriptId,
        variantIndex: command.variantIndex,
        variantId: command.variantId,
        cursor: started.cursor,
        castNames: command.castNames,
        handoffLocation: command.handoffLocation,
        ...(command.autosaveTrigger === undefined
          ? {}
          : { autosaveTrigger: command.autosaveTrigger }),
        ...(command.battleGymId === undefined
          ? {}
          : { battleGymId: command.battleGymId }),
        ...(command.battleRivalId === undefined
          ? {}
          : { battleRivalId: command.battleRivalId }),
        ...(command.battleLeagueId === undefined
          ? {}
          : { battleLeagueId: command.battleLeagueId }),
        ...(command.battleFieldLeadId === undefined
          ? {}
          : { battleFieldLeadId: command.battleFieldLeadId }),
        ...(command.battleClassTrainer === undefined
          ? {}
          : { battleClassTrainer: command.battleClassTrainer }),
      };
      if (isDialogueComplete(started.cursor)) {
        return withStageEffects(
          finishDialogue({ ...state, dialogue }, dialogue),
          command.scriptId,
          started.stageActions,
        );
      }
      return withStageEffects(
        {
          state: appendActiveLine(
            { ...state, dialogue },
            started.cursor,
            command.castNames,
          ),
          effects: [],
        },
        command.scriptId,
        started.stageActions,
      );
    }
    case 'internal.interactionEffects': {
      if (state.save === null || command.effects.length === 0) return IDLE(state);
      const applied = applyEffectsToState(state, command.effects, context);
      return {
        state: applied.state,
        effects:
          applied.questEvents.some(
            (event) => event.type === 'beat-complete',
          ) || applied.completionMarkAdded
          ? [{ type: 'save.autosave', trigger: 'quest-beat' }]
          : [],
      };
    }
    case 'internal.interactionUnavailable': {
      return {
        state: {
          ...state,
          error: null,
          notice: appMessage('notice.interaction-unavailable'),
        },
        effects: [],
      };
    }
    case 'internal.handoffStarted': {
      if (
        state.phase !== 'handoff' ||
        state.dialogue !== null ||
        state.save === null
      ) {
        return IDLE(state);
      }
      return {
        state: {
          ...state,
          handoffStage: 'dialogue',
          error: null,
          notice: null,
        },
        effects: [],
      };
    }
    case 'internal.handoffReady': {
      if (state.phase !== 'handoff') return IDLE(state);
      return {
        state: { ...state, handoffStage: 'ready' },
        effects: [],
      };
    }
    case 'internal.handoffDialogueFailed': {
      return {
        state: {
          ...state,
          dialogue: null,
          handoffStage: 'ready',
          error: appMessage('error.dialogue-failed'),
          notice: null,
        },
        effects: [],
      };
    }
    case 'menu.open': {
      if (state.busy) return IDLE(state);
      if (state.phase !== 'overworld' || state.screen !== 'overworld') {
        return IDLE(state);
      }
      if (
        state.save === null ||
        state.blockers.length > 0 ||
        state.dialogue !== null ||
        state.messageLog.open
      ) {
        return IDLE(state);
      }
      if (state.world?.transitioning === true) return IDLE(state);
      return {
        state: {
          ...state,
          screen: 'pause',
          menuStack: ['pause'],
          menuReturnFocus: null,
          interaction: null,
          error: null,
          notice: null,
        },
        effects: [],
      };
    }
    case 'menu.openScreen': {
      if (state.busy) return IDLE(state);
      const target = command.screen;
      // Battle/cutscene/scripted beat blocks every menu screen, including
      // Settings; only the title's own Settings entry is blocker-free.
      const settingsCutsceneBlocked =
        (target === 'settings' || target === 'download-all-content') &&
        (state.dialogue !== null ||
          state.battle !== null ||
          state.evolution !== null ||
          state.progressBox !== null ||
          state.messageLog.open);
      if (state.blockers.length > 0 || settingsCutsceneBlocked) {
        return menuFailure(state, 'error.menu-unavailable');
      }
      const fromTitle =
        state.phase === 'title' &&
        state.screen === 'title' &&
        (target === 'settings' ||
          target === 'credits' ||
          target === 'download-all-content');
      const fromSettings =
        state.screen === 'settings' && target === 'download-all-content';
      const fromCertificate =
        state.screen === 'certificate' && target === 'credits';
      const pauseOpen =
        state.menuStack.length > 0 &&
        state.menuStack[0] === 'pause' &&
        state.menuStack[state.menuStack.length - 1] !== target;
      if (!fromTitle && !fromSettings && !fromCertificate && !pauseOpen) {
        return IDLE(state);
      }
      const stack: readonly MenuScreen[] = fromTitle
        ? [target]
        : [...state.menuStack, target];
      return {
        state: {
          ...state,
          screen: target,
          menuStack: stack,
          menuReturnFocus: target,
          error: null,
          notice: null,
        },
        effects: [],
      };
    }
    case 'menu.back': {
      if (state.busy || state.menuStack.length === 0) return IDLE(state);
      return {
        state: unwindMenuScreen(state),
        effects: [],
      };
    }
    case 'completion.leave': {
      if (
        state.busy ||
        state.menuStack.length === 0 ||
        (state.screen !== 'certificate' && state.screen !== 'credits')
      ) {
        return IDLE(state);
      }
      let nextSave = state.save;
      const effects: AppEffect[] = [];
      const leaving = state.screen;
      const certificateOfferPending =
        state.completionOffer || creditsOfferPending(nextSave);
      const markCreditsSeen =
        leaving === 'credits'
          ? creditsSeenPending(nextSave)
          : leaving === 'certificate' &&
            certificateOfferPending &&
            creditsSeenPending(nextSave);
      if (markCreditsSeen && nextSave !== null) {
        nextSave = replaceSaveBody(nextSave, {
          completion: { ...nextSave.completion, creditsSeen: true },
        });
        effects.push({ type: 'save.writeCurrent' });
      }
      return {
        state: unwindMenuScreen({
          ...state,
          save: nextSave,
          completionOffer: false,
        }),
        effects,
      };
    }
    case 'item.use': {
      if (!menuActionGuard(state)) return IDLE(state);
      if (context.game === undefined) {
        return menuFailure(state, 'error.menu-unavailable');
      }
      if (fieldItemEffect(command.itemId)?.kind === 'evolution') {
        const offers = computeItemEvolutionOffers({
          snapshot: state.save!,
          itemId: command.itemId,
          instanceId: command.instanceId,
          content: context.game,
          context: currentEvolutionContext(state, context.world),
        });
        if (offers.length === 0) {
          return menuFailure(state, 'error.item-use-failed');
        }
        return {
          state: startEvolutionFromMenu(state, offers),
          effects: [],
        };
      }
      const target = {
        instanceId: command.instanceId,
        ...(command.moveId === undefined ? {} : { moveId: command.moveId }),
        ...(command.forgetMoveId === undefined
          ? {}
          : { forgetMoveId: command.forgetMoveId }),
        ...(command.formKey === undefined ? {} : { formKey: command.formKey }),
      };
      let result: ReturnType<typeof useItemOnParty>;
      try {
        result = useItemOnParty(
          state.save!,
          command.itemId,
          target,
          context.game.progression,
        );
      } catch {
        return menuFailure(state, 'error.item-use-failed');
      }
      if (!result.ok) return menuFailure(state, 'error.item-use-failed');
      const effect = fieldItemEffect(command.itemId);
      const before = findInstance(state.save!, command.instanceId);
      const after = findInstance(result.snapshot, command.instanceId);
      const notice =
        before !== null &&
        after !== null &&
        before.formKey !== after.formKey
          ? 'notice.form-changed'
          : effect?.kind === 'teach-move'
            ? 'notice.move-learned'
            : 'notice.item-used';
      return {
        state: withMenuSnapshot(state, result.snapshot, notice),
        effects: [],
      };
    }
    case 'item.give': {
      if (!menuActionGuard(state)) return IDLE(state);
      const result = giveHeldItem(state.save!, command.itemId, command.instanceId);
      if (!result.ok) return menuFailure(state, 'error.item-give-failed');
      return {
        state: withMenuSnapshot(state, result.snapshot, 'notice.item-given'),
        effects: [],
      };
    }
    case 'item.take': {
      if (!menuActionGuard(state)) return IDLE(state);
      const result = takeHeldItem(state.save!, command.instanceId);
      if (!result.ok) return menuFailure(state, 'error.item-take-failed');
      return {
        state: withMenuSnapshot(state, result.snapshot, 'notice.item-taken'),
        effects: [],
      };
    }
    case 'item.toss': {
      if (!menuActionGuard(state)) return IDLE(state);
      const result = tossBagItem(
        state.save!,
        command.pocket ?? 'items',
        command.itemId,
        command.quantity,
      );
      if (!result.ok) return menuFailure(state, 'error.item-toss-failed');
      return {
        state: withMenuSnapshot(state, result.snapshot, 'notice.item-tossed'),
        effects: [],
      };
    }
    case 'move.forget': {
      if (!menuActionGuard(state)) return IDLE(state);
      const instance = findInstance(state.save!, command.instanceId);
      if (instance === null) {
        return menuFailure(state, 'error.move-forget-failed');
      }
      const updated = forgetMove(instance, command.moveId);
      if (updated === instance) {
        return menuFailure(state, 'error.move-forget-failed');
      }
      const replaced = replaceInstance(state.save!, updated);
      if (!replaced.ok) return menuFailure(state, 'error.move-forget-failed');
      return {
        state: withMenuSnapshot(state, replaced.snapshot, 'notice.move-forgotten'),
        effects: [],
      };
    }
    case 'move.reorder': {
      if (!menuActionGuard(state)) return IDLE(state);
      const instance = findInstance(state.save!, command.instanceId);
      if (instance === null) {
        return menuFailure(state, 'error.move-reorder-failed');
      }
      const updated = reorderMove(
        instance,
        command.moveId,
        command.toIndex,
      );
      if (updated === instance) {
        return menuFailure(state, 'error.move-reorder-failed');
      }
      const replaced = replaceInstance(state.save!, updated);
      if (!replaced.ok) {
        return menuFailure(state, 'error.move-reorder-failed');
      }
      return {
        state: withMenuSnapshot(state, replaced.snapshot, 'notice.move-reordered'),
        effects: [],
      };
    }
    case 'move.reminder': {
      if (
        !menuActionGuard(state) ||
        state.service?.kind !== 'healing' ||
        context.game === undefined
      ) {
        return IDLE(state);
      }
      const target = {
        instanceId: command.instanceId,
        moveId: command.moveId,
        ...(command.forgetMoveId === undefined
          ? {}
          : { forgetMoveId: command.forgetMoveId }),
      };
      const result = useMoveReminder(
        state.save!,
        target,
        context.game.progression,
      );
      if (!result.ok) return menuFailure(state, 'error.move-learn-failed');
      return {
        state: withMenuSnapshot(state, result.snapshot, 'notice.move-learned'),
        effects: [],
      };
    }
    case 'party.reorder': {
      if (!menuActionGuard(state)) return IDLE(state);
      const location = findInstanceLocation(state.save!, command.instanceId);
      if (location === null || location.area !== 'party') {
        return menuFailure(state, 'error.party-failed');
      }
      const result = moveWithinParty(
        state.save!,
        location.index,
        command.toIndex,
      );
      if (!result.ok) return menuFailure(state, 'error.party-failed');
      return {
        state: withMenuSnapshot(
          state,
          result.snapshot,
          'notice.party-reordered',
        ),
        effects: [],
      };
    }
    case 'pokemon.rename': {
      if (!menuActionGuard(state)) return IDLE(state);
      const result = renameInstance(
        state.save!,
        command.instanceId,
        command.name,
      );
      if (!result.ok) {
        return menuFailure(
          state,
          result.reason === 'invalid-name'
            ? 'error.nickname-invalid'
            : 'error.pokemon-failed',
        );
      }
      return {
        state: withMenuSnapshot(
          state,
          result.snapshot,
          'notice.pokemon-renamed',
        ),
        effects: [],
      };
    }
    case 'pokemon.release': {
      const facts = context.game?.save ?? context.facts;
      if (!menuActionGuard(state) || facts === undefined) return IDLE(state);
      const result = releaseInstance(state.save!, command.instanceId, facts);
      if (!result.ok) {
        return menuFailure(
          state,
          result.reason === 'unique-cannot-release'
            ? 'error.unique-release-refused'
            : 'error.pokemon-failed',
        );
      }
      return {
        state: withMenuSnapshot(
          state,
          result.snapshot,
          'notice.pokemon-released',
        ),
        effects: [],
      };
    }
    case 'storage.deposit': {
      if (!menuActionGuard(state)) return IDLE(state);
      const result =
        command.boxId === undefined
          ? depositInstance(state.save!, command.instanceId)
          : depositInstance(state.save!, command.instanceId, {
              boxId: command.boxId,
            });
      if (!result.ok) return menuFailure(state, 'error.storage-failed');
      return {
        state: withMenuSnapshot(state, result.snapshot, 'notice.storage-updated'),
        effects: [],
      };
    }
    case 'storage.withdraw': {
      if (!menuActionGuard(state)) return IDLE(state);
      const result = withdrawInstance(state.save!, command.instanceId);
      if (!result.ok) return menuFailure(state, 'error.storage-failed');
      return {
        state: withMenuSnapshot(state, result.snapshot, 'notice.storage-updated'),
        effects: [],
      };
    }
    case 'storage.move': {
      if (!menuActionGuard(state)) return IDLE(state);
      const location = findInstanceLocation(state.save!, command.instanceId);
      if (location === null || location.area !== 'storage') {
        return menuFailure(state, 'error.storage-failed');
      }
      const result =
        location.boxId === command.toBoxId
          ? moveWithinStorage(
              state.save!,
              command.toBoxId,
              location.index,
              command.toIndex ??
                state.save!.boxes.boxes.find(
                  (box) => box.id === command.toBoxId,
                )!.instances.length - 1,
            )
          : moveBetweenBoxes(
              state.save!,
              location.boxId,
              location.index,
              command.toBoxId,
              command.toIndex,
            );
      if (!result.ok) return menuFailure(state, 'error.storage-failed');
      return {
        state: withMenuSnapshot(state, result.snapshot, 'notice.storage-updated'),
        effects: [],
      };
    }
    case 'storage.createBox': {
      if (!menuActionGuard(state)) return IDLE(state);
      const result = createStorageBox(state.save!);
      if (!result.ok) return menuFailure(state, 'error.storage-failed');
      return {
        state: withMenuSnapshot(state, result.snapshot, 'notice.storage-updated'),
        effects: [],
      };
    }
    case 'storage.renameBox': {
      if (!menuActionGuard(state)) return IDLE(state);
      const result = renameStorageBox(
        state.save!,
        command.boxId,
        command.name,
      );
      if (!result.ok) {
        return menuFailure(
          state,
          result.reason === 'invalid-name'
            ? 'error.box-name-invalid'
            : 'error.storage-failed',
        );
      }
      return {
        state: withMenuSnapshot(state, result.snapshot, 'notice.box-renamed'),
        effects: [],
      };
    }
    case 'settings.setAudio': {
      const next = updateDeviceAudio(state.deviceSettings, command.patch);
      return {
        state: { ...state, deviceSettings: next },
        effects: [
          { type: 'audio.setMix', patch: next.audio },
          { type: 'device.writeSettings', settings: next },
        ],
      };
    }
    case 'settings.setDialogue':
      return persistDeviceSettings(
        state,
        updateDeviceDialogue(state.deviceSettings, command.patch),
      );
    case 'settings.setAccessibility':
      return persistDeviceSettings(
        state,
        updateDeviceAccessibility(state.deviceSettings, command.patch),
      );
    case 'settings.setTutorials':
      return persistDeviceSettings(
        state,
        updateDeviceTutorials(state.deviceSettings, command.patch),
      );
    case 'settings.resetTutorials':
      return persistDeviceSettings(
        state,
        resetDeviceTutorials(state.deviceSettings),
      );
    case 'tutorial.dismiss': {
      if (state.busy) return IDLE(state);
      const dismissed = state.deviceSettings.tutorials.dismissed;
      const known = new Set(dismissed);
      const added: string[] = [];
      for (const id of [command.promptId, ...(command.alsoPromptIds ?? [])]) {
        if (id.length === 0 || known.has(id)) continue;
        known.add(id);
        added.push(id);
      }
      if (added.length === 0) return IDLE(state);
      return persistDeviceSettings(
        state,
        updateDeviceTutorials(state.deviceSettings, {
          dismissed: [...dismissed, ...added],
        }),
      );
    }
    case 'settings.setBattle':
      return persistDeviceSettings(
        state,
        updateDeviceBattle(state.deviceSettings, command.patch),
      );
    case 'settings.setControlBinding': {
      const result = setControlBinding(
        state.deviceSettings.controls,
        command.action,
        command.slot,
        command.code,
      );
      if (!result.ok || result.bindings === state.deviceSettings.controls) {
        return IDLE(state);
      }
      return persistDeviceSettings(
        state,
        updateDeviceControls(state.deviceSettings, result.bindings),
      );
    }
    case 'settings.resetControls':
      return persistDeviceSettings(
        state,
        resetDeviceControls(state.deviceSettings),
      );
    case 'title.exit': {
      if (state.busy || state.menuStack.length === 0) return IDLE(state);
      if (!command.save) {
        return {
          state: toTitle(state),
          effects: [{ type: 'save.listSlots' }],
        };
      }
      if (
        state.save === null ||
        state.activeSlotId === null ||
        state.blockers.length > 0
      ) {
        return menuFailure(state, 'error.menu-unavailable');
      }
      return {
        state: {
          ...state,
          busy: true,
          saveStatus: 'saving',
          exitAfterSave: true,
          error: null,
          notice: null,
        },
        effects: [{ type: 'save.writeCurrent' }],
      };
    }
    case 'internal.openShop': {
      if (
        state.phase !== 'overworld' ||
        state.world === null ||
        state.world.transitioning ||
        state.dialogue !== null ||
        state.messageLog.open
      ) {
        return IDLE(state);
      }
      return {
        state: {
          ...state,
          screen: 'shop',
          menuStack: ['shop'],
          service: { kind: 'shop', shopId: command.shopId },
          interaction: null,
          error: null,
          notice: null,
        },
        effects: [],
      };
    }
    case 'internal.openHealing': {
      if (
        state.phase !== 'overworld' ||
        state.world === null ||
        state.world.transitioning ||
        state.dialogue !== null ||
        state.messageLog.open
      ) {
        return IDLE(state);
      }
      return {
        state: {
          ...state,
          screen: 'healing',
          menuStack: ['healing'],
          service: { kind: 'healing', point: command.point },
          interaction: null,
          error: null,
          notice: null,
        },
        effects: [],
      };
    }
    case 'shop.buy': {
      if (
        !menuActionGuard(state) ||
        state.service?.kind !== 'shop' ||
        state.service.shopId !== command.shopId ||
        context.services === undefined
      ) {
        return IDLE(state);
      }
      const shop = context.services.shops[command.shopId];
      if (shop === undefined) return menuFailure(state, 'error.shop-failed');
      const result = buyShopItem(
        state.save!,
        shop,
        command.itemId,
        command.quantity,
      );
      if (!result.ok) return menuFailure(state, 'error.shop-failed');
      return {
        state: withMenuSnapshot(state, result.snapshot, 'notice.purchased'),
        effects: [],
      };
    }
    case 'shop.sell': {
      if (
        !menuActionGuard(state) ||
        state.service?.kind !== 'shop' ||
        context.services === undefined
      ) {
        return IDLE(state);
      }
      const sellPrice = context.services.sellPrices[command.itemId];
      if (sellPrice === undefined) return menuFailure(state, 'error.shop-failed');
      const result = sellShopItem(
        state.save!,
        command.itemId,
        command.quantity,
        sellPrice,
      );
      if (!result.ok) return menuFailure(state, 'error.shop-failed');
      return {
        state: withMenuSnapshot(state, result.snapshot, 'notice.sold'),
        effects: [],
      };
    }
    case 'heal.healParty': {
      if (
        !menuActionGuard(state) ||
        state.service?.kind !== 'healing' ||
        context.game === undefined
      ) {
        return IDLE(state);
      }
      const point = state.service.point;
      const snapshot = healPartyAtPoint(
        state.save!,
        context.game.progression,
        { zoneId: point.zoneId, subAreaId: point.subAreaId, anchorId: point.anchorId },
      );
      return {
        state: withMenuSnapshot(state, snapshot, 'notice.healed'),
        effects: [{ type: 'save.autosave', trigger: 'healing-rest' }],
      };
    }
    case 'heal.rest': {
      if (
        !menuActionGuard(state) ||
        state.service?.kind !== 'healing' ||
        context.game === undefined
      ) {
        return IDLE(state);
      }
      const point = state.service.point;
      const rested = restAtHealingPoint(
        state.save!,
        context.game.progression,
        { zoneId: point.zoneId, subAreaId: point.subAreaId, anchorId: point.anchorId },
        {
          refreshFlags: context.services?.restResetFlags ?? [],
        },
      );
      return {
        state: withMenuSnapshot(state, rested.snapshot, 'notice.rested'),
        effects: [
          { type: 'save.autosave', trigger: 'healing-rest' },
          { type: 'world.refreshSpawns' },
        ],
      };
    }
    case 'world.whiteout': {
      if (
        state.save === null ||
        state.activeSlotId === null ||
        context.game === undefined
      ) {
        return IDLE(state);
      }
      const result = whiteoutAtLastHealingPoint(
        state.save,
        context.game.progression,
      );
      if (!result.ok || result.snapshot.location === null) {
        return {
          state: {
            ...state,
            error: appMessage('error.no-healing-point'),
            notice: null,
          },
          effects: [],
        };
      }
      return {
        state: {
          ...state,
          save: result.snapshot,
          screen: 'overworld',
          menuStack: [],
          menuReturnFocus: null,
          service: null,
          dialogue: null,
          interaction: null,
          world:
            state.world === null
              ? null
              : { ...state.world, transitioning: true },
          busy: true,
          saveStatus: 'idle',
          error: null,
          notice: appMessage('notice.whiteout'),
          exitAfterSave: false,
        },
        effects: [{ type: 'world.loadLocation', location: result.snapshot.location }],
      };
    }
    case 'world.fastTravel': {
      if (
        state.busy ||
        state.phase !== 'overworld' ||
        state.world === null ||
        state.save === null ||
        state.world.transitioning ||
        state.dialogue !== null ||
        state.messageLog.open ||
        state.screen !== 'map'
      ) {
        return IDLE(state);
      }
      if (
        !state.save.world.discoveredWaypoints.includes(command.waypointId) ||
        state.world.fastTravelDisabledReason !== null
      ) {
        return {
          state: {
            ...state,
            error: appMessage('error.fast-travel-unavailable'),
            notice: null,
          },
          effects: [],
        };
      }
      return {
        state: {
          ...state,
          world: { ...state.world, transitioning: true },
          error: null,
          notice: null,
        },
        effects: [{ type: 'world.fastTravel', waypointId: command.waypointId }],
      };
    }
    case 'map.placePin': {
      if (!pinSafeState(state) || state.save === null) return IDLE(state);
      if (context.facts === undefined) {
        return menuFailure(state, 'error.pin-unavailable');
      }
      const result = placeSavePin(state.save, command.locationId, context.facts);
      if (!result.ok) {
        if (result.code === 'duplicate') return IDLE(state);
        return menuFailure(state, pinFailureMessage(result.code));
      }
      return {
        state: withMenuSnapshot(state, result.snapshot, null),
        effects: [],
      };
    }
    case 'map.removePin': {
      if (!pinSafeState(state) || state.save === null) return IDLE(state);
      const snapshot = removeSavePin(state.save, command.locationId);
      if (snapshot === state.save) return IDLE(state);
      return { state: withMenuSnapshot(state, snapshot, null), effects: [] };
    }
    case 'world.spawnDefeated': {
      if (state.world === null) return IDLE(state);
      const spawns = defeatVisibleSpawn(
        state.world.spawns,
        command.spawnId,
      );
      if (spawns === state.world.spawns) return IDLE(state);
      return {
        state: { ...state, world: { ...state.world, spawns } },
        effects: [],
      };
    }
    case 'internal.worldSpawns': {
      if (state.world === null) return IDLE(state);
      return {
        state: { ...state, world: { ...state.world, spawns: command.spawns } },
        effects: [],
      };
    }
    case 'internal.menuFeatures': {
      return {
        state: { ...state, menuFeatures: { ...command.features } },
        effects: [],
      };
    }
    case 'internal.menuBlockers': {
      const blockers: readonly MenuBlocker[] = [...command.blockers];
      return { state: { ...state, blockers }, effects: [] };
    }
    case 'internal.deviceSettingsLoaded': {
      return {
        state: { ...state, deviceSettings: command.settings },
        effects: [],
      };
    }
    case 'internal.tutorialTrigger': {
      if (command.trigger === null) {
        if (state.tutorialTriggers.length === 0) return IDLE(state);
        return {
          state: { ...state, tutorialTriggers: [] },
          effects: [],
        };
      }
      const next = withTutorialTrigger(state, command.trigger);
      return next === state
        ? IDLE(state)
        : { state: next, effects: [] };
    }
    case 'internal.deviceWriteFailed': {
      return {
        state: {
          ...state,
          error: appMessage('error.settings-save-failed'),
          notice: null,
        },
        effects: [],
      };
    }
    case 'internal.worldResolved': {
      if (state.save === null || state.activeSlotId === null) {
        return IDLE(state);
      }
      const {
        mapId,
        map,
        player,
        location,
        persist,
        spawns,
        fastTravelDisabledReason,
      } = command;
      const save = replaceSaveBody(state.save, {
        location,
        world: exploreAroundTile(
          state.save.world,
          map,
          player.tileX,
          player.tileY,
        ),
      });
      const base: AppState = {
        ...state,
        save,
        busy: false,
        phase: 'overworld',
        screen: 'overworld',
        error: null,
        notice:
          state.notice?.code === 'notice.whiteout' ? state.notice : null,
        world: {
          mapId,
          map,
          zoneId: location.zoneId,
          subAreaId: location.subAreaId,
          anchorId: location.anchorId,
          player,
          transitioning: false,
          spawns,
          fastTravelDisabledReason,
        },
        interaction: null,
        service: null,
        menuStack: [],
        menuReturnFocus: null,
        exitAfterSave: false,
      };
      if (persist === 'save') {
        return {
          state: { ...base, busy: true, saveStatus: 'saving' },
          effects: [{ type: 'save.writeCurrent' }],
        };
      }
      if (persist === 'autosave') {
        return {
          state: { ...base, saveStatus: 'saving' },
          effects: [{ type: 'save.autosave', trigger: 'zone-transition' }],
        };
      }
      return { state: { ...base, saveStatus: 'idle' }, effects: [] };
    }
    case 'internal.worldResolveFailed': {
      return {
        state: {
          ...state,
          busy: false,
          saveStatus: 'idle',
          error: appMessage('error.world-failed'),
          notice: null,
          world:
            state.world === null
              ? null
              : { ...state.world, transitioning: false },
        },
        effects: [],
      };
    }
    case 'internal.gameplaySnapshot': {
      if (state.save === null || state.activeSlotId === null) {
        return IDLE(state);
      }
      const pendingWrite =
        state.pendingWrite !== null && state.pendingWrite.purpose === 'save'
          ? { ...state.pendingWrite, snapshot: command.snapshot }
          : state.pendingWrite;
      const acknowledged = acknowledgeCompletionMarks(
        state,
        state.save,
        command.snapshot,
      );
      return {
        state: presentCompletionAcknowledgement({
          ...acknowledged.state,
          save: command.snapshot,
          pendingWrite,
        }),
        effects: [],
      };
    }
    case 'internal.completionCheck': {
      return {
        state: presentCompletionAcknowledgement(state),
        effects: [],
      };
    }
    case 'internal.slotsLoaded': {
      return {
        state: {
          ...state,
          slots: command.slots,
          slotsLoaded: true,
        },
        effects: [],
      };
    }
    case 'internal.slotsLoadFailed': {
      return {
        state: {
          ...state,
          slotsLoaded: true,
          busy: false,
          error: appMessage('error.storage-unavailable'),
          notice: null,
        },
        effects: [],
      };
    }
    case 'internal.saveStarted': {
      if (state.save === null || state.activeSlotId === null) {
        return IDLE(state);
      }
      return {
        state: {
          ...state,
          saveStatus: 'saving',
          error: null,
          notice: null,
        },
        effects: [],
      };
    }
    case 'internal.slotLoaded': {
      const { result } = command;
      if (result.outcome === 'loaded' || result.outcome === 'recovered') {
        if (result.snapshot === undefined) {
          return {
            state: {
              ...state,
              busy: false,
              saveStatus: 'idle',
              error: appMessage('error.load-failed'),
              notice: null,
            },
            effects: [],
          };
        }
        const starterPending = result.snapshot.chosenStarter === null;
        const savedLocation = result.snapshot.location;
        const inWorld =
          result.snapshot.chosenStarter !== null && savedLocation !== null;
        return {
          state: {
            ...state,
            busy: inWorld,
            save: result.snapshot,
            activeSlotId: command.slotId,
            phase: inWorld
              ? 'overworld'
              : starterPending
                ? 'starter-pending'
                : 'handoff',
            screen: inWorld
              ? 'overworld'
              : starterPending
                ? 'starter-select'
                : 'handoff',
            pendingSlotId: command.slotId,
            pendingWrite: null,
            importState: null,
            saveStatus: 'idle',
            error: null,
            world: null,
            interaction: null,
            dialogue: null,
            service: null,
            pendingEvolution: null,
            evolution: null,
            progressBox: null,
            handoffStage: 'ready',
            menuStack: [],
            menuReturnFocus: null,
            exitAfterSave: false,
            completionAck: null,
            completionOffer: false,
            notice:
              result.outcome === 'recovered'
                ? appMessage('notice.recovered')
                : null,
          },
          effects:
            inWorld && savedLocation !== null
              ? [{ type: 'world.loadLocation', location: savedLocation }]
              : !inWorld && !starterPending
                ? [{ type: 'dialogue.startHandoff' }]
                : [],
        };
      }
      if (result.outcome === 'unrecoverable') {
        return {
          state: {
            ...state,
            busy: false,
            save: null,
            activeSlotId: null,
            phase: 'title',
            screen: 'recovery',
            pendingSlotId: command.slotId,
            pendingWrite: null,
            importState: null,
            saveStatus: 'idle',
            error: null,
            notice: null,
            world: null,
            interaction: null,
            dialogue: null,
            handoffStage: 'ready',
          },
          effects: [],
        };
      }
      return {
        state: {
          ...state,
          busy: false,
          save: null,
          activeSlotId: null,
          phase: 'title',
          screen: 'save-list',
          pendingSlotId: null,
          error: null,
          notice: null,
          world: null,
          interaction: null,
          dialogue: null,
          handoffStage: 'ready',
        },
        effects: [{ type: 'save.listSlots' }],
      };
    }
    case 'internal.slotLoadFailed': {
      return {
        state: {
          ...state,
          busy: false,
          saveStatus: 'idle',
          error: appMessage('error.load-failed'),
          notice: null,
        },
        effects: [],
      };
    }
    case 'internal.writeSucceeded': {
      const base: AppState = {
        ...state,
        busy: false,
        saveStatus: 'saved',
        error: null,
        notice: null,
        pendingWrite: null,
      };
      switch (command.purpose) {
        case 'create':
          return {
            state: {
              ...base,
              save: command.snapshot,
              activeSlotId: command.slotId,
              phase: 'starter-pending',
              screen: 'starter-select',
              pendingSlotId: null,
              importState: null,
              world: null,
              interaction: null,
              dialogue: null,
              messageLog: emptyMessageLogRuntime(),
              handoffStage: 'ready',
              completionAck: null,
              completionOffer: false,
            },
            effects: [],
          };
        case 'commit':
          return {
            state: {
              ...base,
              save: command.snapshot,
              activeSlotId: command.slotId,
              phase: 'handoff',
              screen: 'handoff',
              pendingSlotId: null,
              world: null,
              interaction: null,
              dialogue: null,
              messageLog: emptyMessageLogRuntime(),
              handoffStage: 'ready',
            },
            effects: [{ type: 'dialogue.startHandoff' }],
          };
        case 'import':
          return {
            state: {
              ...base,
              save: null,
              activeSlotId: null,
              phase: 'title',
              screen: 'save-list',
              importState: null,
              pendingSlotId: null,
              world: null,
              interaction: null,
              dialogue: null,
              messageLog: emptyMessageLogRuntime(),
              handoffStage: 'ready',
              completionAck: null,
              completionOffer: false,
              notice: appMessage('notice.imported'),
            },
            effects: [],
          };
        case 'save': {
          // A write can finish after gameplay has already moved on (an
          // autosave overlaps the next interaction). The written snapshot is
          // then older than the live save, so re-touch the live save with the
          // written timestamp instead of replacing newer flags/progress with
          // the stale snapshot.
          const save =
            state.save === null
              ? command.snapshot
              : touchSaveSnapshot(
                  state.save,
                  Date.parse(state.save.lastSavedAt) >
                    Date.parse(command.snapshot.lastSavedAt)
                    ? state.save.lastSavedAt
                    : command.snapshot.lastSavedAt,
                );
          if (state.exitAfterSave) {
            return {
              state: toTitle({
                ...base,
                save,
                activeSlotId: command.slotId,
              }),
              effects: [{ type: 'save.listSlots' }],
            };
          }
          return {
            state: withTutorialTrigger(
              {
                ...base,
                save,
                activeSlotId: command.slotId,
                notice: appMessage('notice.saved'),
              },
              { moment: 'pause-hub' },
            ),
            effects: [],
          };
        }
      }
    }
    case 'internal.writeFailed': {
      const failure = appMessage(saveFailureMessage(command.reason));
      const pendingWrite: PendingWrite | null =
        command.snapshot === null
          ? null
          : {
              slotId: command.slotId,
              snapshot: command.snapshot,
              replace:
                command.purpose === 'create' ||
                command.purpose === 'import',
              purpose: command.purpose,
            };
      const base: AppState = {
        ...state,
        busy: false,
        saveStatus: 'failed',
        error: failure,
        notice: null,
        pendingWrite,
      };
      if (command.snapshot === null) {
        switch (command.purpose) {
          case 'create':
            return {
              state: {
                ...base,
                phase: 'title',
                screen: 'name-entry',
                pendingSlotId: command.slotId,
                save: null,
                activeSlotId: null,
              },
              effects: [],
            };
          case 'commit':
            return {
              state: {
                ...base,
                phase: 'starter-pending',
                screen: 'starter-select',
                dialogue: null,
                handoffStage: 'ready',
              },
              effects: [],
            };
          case 'import':
            return { state: { ...base, screen: 'import' }, effects: [] };
          case 'save':
            return IDLE(base);
        }
      }
      switch (command.purpose) {
        case 'create':
          return {
            state: {
              ...base,
              phase: 'title',
              screen: 'name-entry',
              pendingSlotId: command.slotId,
              save: null,
              activeSlotId: null,
            },
            effects: [],
          };
        case 'commit':
          return {
            state: {
              ...base,
              phase: 'handoff',
              screen: 'handoff',
              save: command.snapshot,
              activeSlotId: command.slotId,
              pendingSlotId: null,
              dialogue: null,
              handoffStage: 'ready',
            },
            effects: [],
          };
        case 'import':
          return {
            state: {
              ...base,
              phase: 'title',
              screen: 'import',
              save: null,
              activeSlotId: null,
            },
            effects: [],
          };
        case 'save':
          // Keep the in-memory journey as-is; the failed snapshot is only the
          // retry candidate. Nothing was confirmed as saved.
          return { state: base, effects: [] };
      }
    }
    case 'internal.importInspected': {
      if (!command.inspection.ok) {
        return {
          state: {
            ...state,
            busy: false,
            screen: 'save-list',
            importState: null,
            error: appMessage('error.import-invalid'),
            notice: null,
          },
          effects: [],
        };
      }
      const freeSlot = firstEmptySlot(state);
      return {
        state: {
          ...state,
          busy: false,
          screen: 'import',
          importState: {
            inspection: command.inspection,
            targetSlotId: freeSlot,
            needsReplacement: freeSlot === null,
          },
          error: null,
          notice: null,
        },
        effects: [],
      };
    }
    case 'internal.deleted': {
      const cleared =
        state.activeSlotId === command.slotId
          ? {
              save: null,
              activeSlotId: null,
              phase: 'title' as const,
              saveStatus: 'idle' as const,
            }
          : {};
      return {
        state: {
          ...state,
          ...cleared,
          busy: false,
          screen: 'save-list',
          pendingSlotId: null,
          pendingWrite: null,
          importState: null,
          error: null,
          notice: appMessage('notice.deleted'),
        },
        effects: [],
      };
    }
    case 'internal.deleteFailed': {
      return {
        state: {
          ...state,
          busy: false,
          error: appMessage('error.delete-failed'),
          notice: null,
        },
        effects: [],
      };
    }
    case 'internal.exportSucceeded': {
      return {
        state: {
          ...state,
          busy: false,
          error: null,
          notice: appMessage('notice.exported'),
        },
        effects: [],
      };
    }
    case 'internal.exportFailed': {
      return {
        state: {
          ...state,
          busy: false,
          error: appMessage('error.export-failed'),
          notice: null,
        },
        effects: [],
      };
    }
    case 'internal.importFailed': {
      return {
        state: {
          ...state,
          busy: false,
          error: appMessage('error.import-failed'),
          notice: null,
        },
        effects: [],
      };
    }
    case 'battle.useMove': {
      const battle = state.battle;
      if (
        battle === null ||
        state.busy ||
        battle.finished ||
        battle.reward !== null ||
        battle.state.phase !== 'active'
      ) {
        return IDLE(state);
      }
      return {
        state: { ...state, busy: true, error: null, notice: null },
        effects: [
          { type: 'battle.act', action: { type: 'move', moveId: command.moveId } },
        ],
      };
    }
    case 'battle.throwBall': {
      const battle = state.battle;
      if (
        battle === null ||
        state.busy ||
        battle.finished ||
        battle.reward !== null ||
        battle.state.phase !== 'active' ||
        battle.kind === 'trainer' ||
        state.save === null ||
        ownedItemCount(state.save, command.ballId) <= 0
      ) {
        return IDLE(state);
      }
      return {
        state: { ...state, busy: true, error: null, notice: null },
        effects: [
          { type: 'battle.act', action: { type: 'catch', ballId: command.ballId } },
        ],
      };
    }
    case 'battle.useItem': {
      const battle = state.battle;
      if (
        battle === null ||
        state.busy ||
        battle.finished ||
        battle.reward !== null ||
        battle.state.phase !== 'active' ||
        state.save === null ||
        ownedItemCount(state.save, command.itemId) <= 0
      ) {
        return IDLE(state);
      }
      return {
        state: { ...state, busy: true, error: null, notice: null },
        effects: [
          {
            type: 'battle.act',
            action: {
              type: 'item',
              itemId: command.itemId,
              ...(command.targetPartyIndex === undefined
                ? {}
                : { targetPartyIndex: command.targetPartyIndex }),
            },
          },
        ],
      };
    }
    case 'battle.switch': {
      const battle = state.battle;
      if (
        battle === null ||
        state.busy ||
        battle.finished ||
        battle.reward !== null ||
        (battle.state.phase !== 'active' &&
          battle.state.phase !== 'replacement')
      ) {
        return IDLE(state);
      }
      return {
        state: { ...state, busy: true, error: null, notice: null },
        effects: [
          {
            type: 'battle.act',
            action: { type: 'switch', partyIndex: command.partyIndex },
          },
        ],
      };
    }
    case 'battle.run': {
      const battle = state.battle;
      if (
        battle === null ||
        state.busy ||
        battle.finished ||
        battle.reward !== null ||
        battle.state.phase !== 'active' ||
        battle.kind === 'trainer'
      ) {
        return IDLE(state);
      }
      return {
        state: { ...state, busy: true, error: null, notice: null },
        effects: [{ type: 'battle.act', action: { type: 'run' } }],
      };
    }
    case 'battle.shift': {
      const battle = state.battle;
      if (
        battle === null ||
        state.busy ||
        battle.finished ||
        battle.reward !== null ||
        battle.state.phase !== 'shift-prompt'
      ) {
        return IDLE(state);
      }
      return {
        state: { ...state, busy: true, error: null, notice: null },
        effects: [
          {
            type: 'battle.act',
            action: { type: 'shift', accept: command.accept },
          },
        ],
      };
    }
    case 'battle.resolveMoveLearn': {
      const offer = state.battle?.reward?.pendingMoveLearn ?? null;
      if (
        offer === null ||
        state.busy ||
        (command.action === 'learn' &&
          (command.moveId === undefined ||
            !offer.knownMoves.some((move) => move.moveId === command.moveId)))
      ) {
        return IDLE(state);
      }
      const decision =
        command.action === 'decline'
          ? {
              instanceId: offer.instanceId,
              level: offer.level,
              moveId: offer.moveId,
              action: 'decline' as const,
            }
          : {
              instanceId: offer.instanceId,
              level: offer.level,
              moveId: offer.moveId,
              action: 'learn' as const,
              forgetMoveId: command.moveId as string,
            };
      return {
        // No busy flag here: the reward session commits its battle-end
        // autosave from inside the resolution, and the autosave gate refuses
        // a busy state. A duplicate click is ignored by the orchestration.
        state,
        effects: [{ type: 'battle.resolveMoveLearn', decision }],
      };
    }
    case 'battle.end': {
      const battle = state.battle;
      if (
        battle === null ||
        state.busy ||
        !battle.finished ||
        battle.reward?.pendingMoveLearn !== null &&
          battle.reward?.pendingMoveLearn !== undefined
      ) {
        return IDLE(state);
      }
      const lines = (battle.reward?.lines ?? []).map((line) => line.message);
      const closed: AppState = {
        ...state,
        battle: null,
        blockers: withoutBattleBlocker(state),
        busy: false,
        interaction: null,
        error: null,
      };
      const next =
        lines.length > 0
          ? {
              ...closed,
              progressBox: { lines, index: 0 },
              blockers: withScriptedBlocker(closed),
              messageLog: logMessage(closed, {
                kind: 'progress',
                text: lines[0]!,
              }),
            }
          : maybeStartEvolution(closed);
      const fieldMusicId =
        context.world === undefined
          ? null
          : selectWorldMusicId(state, context.world);
      return {
        state: next,
        effects:
          fieldMusicId === null
            ? []
            : [{ type: 'audio.playMusic', assetId: fieldMusicId }],
      };
    }
    case 'progress.advance': {
      const box = state.progressBox;
      if (box === null || state.busy) return IDLE(state);
      const nextIndex = box.index + 1;
      if (nextIndex < box.lines.length) {
        return {
          state: {
            ...state,
            progressBox: { lines: box.lines, index: nextIndex },
            messageLog: logMessage(state, {
              kind: 'progress',
              text: box.lines[nextIndex]!,
            }),
          },
          effects: [],
        };
      }
      return {
        state: maybeStartEvolution({ ...state, progressBox: null }),
        effects: [],
      };
    }
    case 'evolution.request': {
      if (
        !menuActionGuard(state) ||
        state.evolution !== null ||
        context.game === undefined
      ) {
        return IDLE(state);
      }
      const offer = computeSummaryEvolutionOffers({
        snapshot: state.save!,
        content: context.game,
        context: currentEvolutionContext(state, context.world),
      }).find((candidate) => candidate.instanceId === command.instanceId);
      if (offer === undefined) return IDLE(state);
      return {
        state: startEvolutionFromMenu(state, [offer]),
        effects: [],
      };
    }
    case 'evolution.confirm': {
      const evolution = state.evolution;
      if (
        evolution === null ||
        evolution.scene !== null ||
        evolution.refusal !== null
      ) {
        return IDLE(state);
      }
      const offer = evolution.offers[evolution.index];
      if (offer === undefined) return IDLE(state);
      const option = offer.options.find(
        (candidate) =>
          candidate.outcomeId === evolution.selectedOutcomeId &&
          !candidate.disabled,
      );
      if (option === undefined) return IDLE(state);
      const startCaption = `What? ${offer.instanceName} is evolving!`;
      const endCaption = `${offer.instanceName} evolved into ${option.targetName}!`;
      const scene: EvolutionSceneState = {
        beat: 1,
        outcomeId: option.outcomeId,
        instanceId: offer.instanceId,
        sourceFormKey: offer.sourceFormKey,
        targetFormKey: option.targetFormKey,
        targetName: option.targetName,
        instanceName: offer.instanceName,
        startCaption,
        endCaption,
        revealRequested: false,
        committed: false,
        uniqueSlotFilled: false,
        companions: [],
        done: false,
        skipRequested: false,
      };
      return {
        state: {
          ...state,
          evolution: { ...evolution, scene },
          messageLog: logMessage(state, {
            kind: 'progress',
            text: startCaption,
          }),
        },
        effects: [{ type: 'audio.playSfx', assetId: 'sfx:evolution' }],
      };
    }
    case 'evolution.cancel': {
      const evolution = state.evolution;
      if (
        evolution === null ||
        evolution.scene !== null ||
        evolution.refusal !== null
      ) {
        return IDLE(state);
      }
      return afterEvolutionOffer(state, evolution, []);
    }
    case 'evolution.select': {
      const evolution = state.evolution;
      if (
        evolution === null ||
        evolution.scene !== null ||
        evolution.refusal !== null
      ) {
        return IDLE(state);
      }
      const offer = evolution.offers[evolution.index];
      const option = offer?.options.find(
        (candidate) =>
          candidate.outcomeId === command.outcomeId && !candidate.disabled,
      );
      if (option === undefined) return IDLE(state);
      return {
        state: {
          ...state,
          evolution: {
            ...evolution,
            selectedOutcomeId: option.outcomeId,
          },
        },
        effects: [],
      };
    }
    case 'evolution.advance': {
      const evolution = state.evolution;
      if (evolution === null) return IDLE(state);
      if (evolution.refusal !== null) {
        return afterEvolutionOffer(state, evolution, []);
      }
      const scene = evolution.scene;
      if (scene === null) return IDLE(state);
      if (scene.done) {
        return scene.committed
          ? finishEvolutionScene(state, evolution, scene)
          : IDLE(state);
      }
      if (scene.beat === 1) {
        return {
          state: {
            ...state,
            evolution: { ...evolution, scene: { ...scene, beat: 2 } },
          },
          effects: [],
        };
      }
      if (scene.beat === 2) {
        return revealEvolution(state, evolution, scene);
      }
      if (scene.committed) {
        return finishEvolutionScene(state, evolution, scene);
      }
      return {
        state: {
          ...state,
          evolution: { ...evolution, scene: { ...scene, done: true } },
        },
        effects: [],
      };
    }
    case 'evolution.skip': {
      const evolution = state.evolution;
      if (evolution === null) return IDLE(state);
      if (evolution.refusal !== null) {
        return afterEvolutionOffer(state, evolution, []);
      }
      const scene = evolution.scene;
      if (scene === null) return IDLE(state);
      if (scene.committed) {
        return finishEvolutionScene(state, evolution, scene);
      }
      if (!scene.revealRequested) {
        const revealed = revealEvolution(state, evolution, scene);
        const nextEvolution = revealed.state.evolution;
        if (nextEvolution === null || nextEvolution.scene === null) {
          return revealed;
        }
        return {
          state: {
            ...revealed.state,
            evolution: {
              ...nextEvolution,
              scene: { ...nextEvolution.scene, skipRequested: true },
            },
          },
          effects: revealed.effects,
        };
      }
      return {
        state: {
          ...state,
          evolution: {
            ...evolution,
            scene: { ...scene, done: true, skipRequested: true },
          },
        },
        effects: [],
      };
    }
    case 'internal.battleStarted': {
      return {
        state: {
          ...state,
          battle: {
            battleId: command.battleId,
            kind: command.kind,
            spawnId: command.spawnId,
            backdrop: command.backdrop,
            opponentSpeciesId: command.opponentSpeciesId,
            opponentFormKey: command.opponentFormKey,
            state: command.state,
            beats: command.beats,
            eventId: 1,
            reward: null,
            finished: false,
          },
          busy: false,
          blockers: withBattleBlocker(state),
          interaction: null,
          error: null,
          notice: null,
        },
        effects: [],
      };
    }
    case 'internal.battleUpdated': {
      if (state.battle === null) return IDLE(state);
      return {
        state: {
          ...state,
          battle: {
            ...state.battle,
            state: command.state,
            beats: command.beats,
            eventId: state.battle.eventId + 1,
          },
          busy: false,
        },
        effects: [],
      };
    }
    case 'internal.battleMoveLearn': {
      if (state.battle === null) return IDLE(state);
      return {
        state: {
          ...state,
          battle: {
            ...state.battle,
            reward: {
              pendingMoveLearn: command.offer,
              lines: [],
              resultBeats: [],
              acquisition: null,
              deferredEvolutionCheck: false,
              leveledInstanceIds: [],
            },
          },
          busy: false,
        },
        effects: [],
      };
    }
    case 'internal.battleFinished': {
      if (state.battle === null) return IDLE(state);
      return {
        state: {
          ...state,
          battle: {
            ...state.battle,
            reward: {
              pendingMoveLearn: null,
              lines: command.lines,
              resultBeats: buildProgressBeats(command.lines),
              acquisition: command.acquisition,
              deferredEvolutionCheck: command.deferredEvolutionCheck,
              leveledInstanceIds: command.leveledInstanceIds,
            },
            finished: true,
          },
          pendingEvolution:
            command.evolutionOffers.length === 0 &&
            !command.deferredEvolutionCheck
              ? null
              : {
                  offers: command.evolutionOffers,
                  afterWhiteout: command.deferredEvolutionCheck,
                },
          busy: false,
        },
        effects: [],
      };
    }
    case 'internal.battleFailed': {
      return {
        state: {
          ...state,
          battle: null,
          blockers: withoutBattleBlocker(state),
          busy: false,
          error: appMessage('error.battle-failed'),
          notice: null,
        },
        effects: [],
      };
    }
    case 'internal.evolutionChecked': {
      if (state.evolution !== null) return IDLE(state);
      return {
        state: maybeStartEvolution({
          ...state,
          pendingEvolution: {
            offers: command.offers,
            afterWhiteout: false,
          },
        }),
        effects: [],
      };
    }
    case 'internal.evolutionCommitted': {
      const evolution = state.evolution;
      const scene = evolution?.scene ?? null;
      if (evolution === null || scene === null) return IDLE(state);
      if (
        scene.instanceId !== command.instanceId ||
        scene.outcomeId !== command.outcomeId
      ) {
        return IDLE(state);
      }
      if (!command.ok) {
        const text = `${scene.instanceName} can't evolve because you already have ${scene.targetName}.`;
        return {
          state: {
            ...state,
            evolution: {
              ...evolution,
              scene: null,
              refusal: { outcomeId: scene.outcomeId, text },
            },
            messageLog: logMessage(state, { kind: 'progress', text }),
          },
          effects: [],
        };
      }
      const committed: EvolutionSceneState = {
        ...scene,
        committed: true,
        uniqueSlotFilled: command.uniqueSlotFilled,
        companions: command.companions ?? scene.companions,
      };
      if (committed.done || committed.skipRequested) {
        return finishEvolutionScene(
          state,
          { ...evolution, scene: committed },
          committed,
        );
      }
      return {
        state: {
          ...state,
          evolution: { ...evolution, scene: committed },
        },
        effects: [],
      };
    }
  }
}
