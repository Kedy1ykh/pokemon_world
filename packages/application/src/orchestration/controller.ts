import {
  playerStartSpawn,
  resolveAnchor,
  commitStarterChoice,
  createStarterPendingSnapshot,
  rollRivalStarter,
  rollStarterCandidates,
  serializeSaveFile,
  SAVE_SLOT_IDS,
  touchSaveSnapshot,
  type SaveContentFacts,
  type SaveSlotId,
  type SaveSnapshotV1,
  type StarterRandomSource,
  type GameContent,
  type LocationState,
  type MapTransitionTarget,
  type RuntimeMapObject,
  type StageAction,
} from '@pokeworld/core';
import {
  createAutosaveScheduler,
  type AutosaveScheduler,
  type AutosaveTrigger,
} from '../autosave';
import type { AudioService } from '../audio';
import type { AppCommand, AppEffect } from '../commands/commands';
import {
  createDefaultDeviceSettings,
  normalizeDeviceSettings,
  type DeviceSettings,
} from '../device-settings';
import { handleAppCommand } from '../handlers/app-handlers';
import {
  startDialogueScript,
  statementSpeakerIds,
  type DialogueCatalog,
} from '../dialogue';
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
  type WorldCatalog,
} from '../world/catalog';

export interface AutosaveOptions {
  readonly debounceMs?: number;
  readonly setTimer?: (callback: () => void, ms: number) => unknown;
  readonly clearTimer?: (handle: unknown) => void;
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
  currentSnapshot(): SaveSnapshotV1 | null;
  /** Replace the in-memory snapshot; gameplay commits it through autosave. */
  applySnapshot(snapshot: SaveSnapshotV1): void;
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
  } = options;
  const commandStore = createCommandStore<AppState, AppCommand, AppEffect>(
    createInitialAppState(),
    (state, command) => handleAppCommand(state, command, { ...(game === undefined ? {} : { game }) }),
  );
  const { store } = commandStore;
  let disposed = false;

  function dispatch(command: AppCommand): void {
    if (disposed) return;
    const effects = commandStore.dispatch(command);
    for (const effect of effects) void interpret(effect);
  }

  function payloadFilename(slotId: SaveSlotId, raw: boolean): string {
    return raw
      ? `pokeworld-save-${slotId}-raw.json`
      : `pokeworld-save-${slotId}.json`;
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
    snapshot: SaveSnapshotV1,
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
    let snapshot: SaveSnapshotV1;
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
    let snapshot: SaveSnapshotV1;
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
    let snapshot: SaveSnapshotV1;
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
        filename: payloadFilename(slotId, isRaw),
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
    snapshot: SaveSnapshotV1,
  ): Promise<void> {
    await writeAndReport(slotId, snapshot, 'import', true, true);
  }

  function failWorld(): void {
    dispatch({ type: 'internal.worldResolveFailed' });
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
        const selected = startDialogueScript(script, (condition) =>
          dialogueCatalog.conditionHolds(condition, snapshot),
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
      const interactions = await dialogueCatalog.findInteractions({
        object: effect.object as RuntimeMapObject,
        zoneId: effect.zoneId,
        subAreaId: effect.subAreaId,
        event: 'interact',
      });
      let snapshot = store.getState().save;
      if (snapshot === null) return;
      const matched = interactions.find(
        (interaction) =>
          interaction.condition === undefined ||
          dialogueCatalog.conditionHolds(
            interaction.condition,
            snapshot as SaveSnapshotV1,
          ),
      );
      if (matched === undefined) return;
      // Handler-backed interactions (quests, services, gyms) arrive in later
      // tickets. Until then the interaction fails gracefully instead of
      // pretending the handler ran.
      if (matched.handlerId !== undefined) {
        dispatch({ type: 'internal.interactionUnavailable' });
        return;
      }
      if ((matched.effects?.length ?? 0) > 0) {
        dispatch({
          type: 'internal.interactionEffects',
          effects: matched.effects ?? [],
        });
        const afterEffects = store.getState();
        if (afterEffects.error?.code === 'error.effect-failed') return;
        snapshot = afterEffects.save;
      }
      if (matched.scriptId === undefined || snapshot === null) return;
      const current = store.getState();
      if (current.phase !== 'overworld' || current.dialogue !== null) return;
      const script = await dialogueCatalog.getScript(matched.scriptId);
      const selected = startDialogueScript(script, (condition) =>
        dialogueCatalog.conditionHolds(condition, snapshot as SaveSnapshotV1),
      );
      const castNames = await dialogueCatalog.getCastNames(
        statementSpeakerIds(selected.statements),
      );
      const latest = store.getState();
      if (latest.phase !== 'overworld' || latest.dialogue !== null) return;
      dispatch({
        type: 'internal.dialogueStarted',
        scriptId: matched.scriptId,
        variantIndex: selected.variantIndex,
        variantId: selected.variantId,
        statements: selected.statements,
        castNames,
        handoffLocation: null,
      });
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
        persist: 'none',
      });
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
        case 'device.writeSettings':
          dispatch({ type: 'internal.deviceWriteFailed' });
          return;
        case 'audio.setMix':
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
