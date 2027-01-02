import type {
  AcquiredCompanion,
  AcquiredSummary,
  BagPocketId,
  BattleBackdropArchetype,
  BattleKind,
  BattleState,
  Effect,
  EvolutionOffer,
  LocationState,
  MapDirection,
  MapPlayerPosition,
  MapTransitionTarget,
  MessageLogKind,
  MoveLearnDecision,
  MoveLearnOffer,
  ProgressionLine,
  RuntimeMapRecord,
  RuntimeMapObject,
  SaveSlotId,
  SaveSlotStatus,
  SaveSnapshot,
  SpawnRuntimeState,
  StageAction,
  Statement,
} from '@pokeworld/core';
import type { AudioMixPatch } from '../audio';
import type { AutosaveTrigger } from '../autosave';
import type {
  AccessibilitySettings,
  BattleSettings,
  DeviceSettings,
  DialogueSettings,
  TutorialSettings,
} from '../device-settings';
import type { ControlSlot, InputAction } from '../controls';
import type {
  SaveImportInspection,
  SaveReadResult,
  SaveWriteFailureReason,
} from '../ports';
import type { TutorialTrigger } from '../tutorial/catalog';
import type { ClassTrainerBattleRef } from '../world/miniBosses';
import type {
  HealingPointState,
  MenuBlocker,
  MenuFeatures,
  MenuScreen,
  PendingWrite,
  WritePurpose,
} from '../state/app-state';

/**
 * Semantic commands. User commands come from overlays; internal result
 * commands are dispatched by the orchestration after a port operation
 * settles. Every state transition goes through a pure handler.
 */
export type AppCommand =
  | { readonly type: 'title.open' }
  | { readonly type: 'title.openSaveList' }
  | { readonly type: 'newGame.request'; readonly slotId: SaveSlotId }
  | { readonly type: 'newGame.confirmOverwrite' }
  | { readonly type: 'newGame.submitName'; readonly name: string }
  | { readonly type: 'newGame.cancel' }
  | { readonly type: 'save.retryPending' }
  | { readonly type: 'save.now' }
  | {
      readonly type: 'starter.confirm';
      readonly speciesId: string;
      readonly nickname: string;
    }
  | { readonly type: 'starter.back' }
  | { readonly type: 'handoff.begin' }
  /** Leave the starter handoff for the new-game intro screen. */
  | { readonly type: 'intro.begin' }
  | { readonly type: 'dialogue.advance' }
  | { readonly type: 'dialogue.choose'; readonly optionIndex: number }
  | { readonly type: 'messageLog.open' }
  | { readonly type: 'messageLog.close' }
  | {
      readonly type: 'messageLog.append';
      readonly kind: MessageLogKind;
      readonly speaker?: string | null;
      readonly text: string;
    }
  | { readonly type: 'slot.continue'; readonly slotId: SaveSlotId }
  | { readonly type: 'slot.deleteRequest'; readonly slotId: SaveSlotId }
  | { readonly type: 'slot.deleteConfirm' }
  | { readonly type: 'slot.cancelDialog' }
  | { readonly type: 'slot.exportRequest'; readonly slotId: SaveSlotId }
  | { readonly type: 'slot.exportRawRequest'; readonly slotId: SaveSlotId }
  | { readonly type: 'import.inspect'; readonly input: unknown }
  | { readonly type: 'import.chooseTarget'; readonly slotId: SaveSlotId }
  | { readonly type: 'import.confirm' }
  | { readonly type: 'import.cancel' }
  | { readonly type: 'recovery.back' }
  | { readonly type: 'ui.clearMessages' }
  | { readonly type: 'world.enter' }
  | { readonly type: 'world.step'; readonly direction: MapDirection }
  | { readonly type: 'world.interact' }
  | { readonly type: 'world.clearInteraction' }
  /** Fast travel to a discovered waypoint (Map screen only). */
  | { readonly type: 'world.fastTravel'; readonly waypointId: string }
  /** Place a player pin on one discovered map location (Map screen only). */
  | { readonly type: 'map.placePin'; readonly locationId: string }
  /** Remove one player pin from its discovered map location. */
  | { readonly type: 'map.removePin'; readonly locationId: string }
  /** Remove one visible spawn for this visit (defeated or caught). */
  | { readonly type: 'world.spawnDefeated'; readonly spawnId: string }
  /** Open the pause hub. Refused while a battle/cutscene/script blocks it. */
  | { readonly type: 'menu.open' }
  /** Push one menu screen; `settings` is also reachable from the title. */
  | { readonly type: 'menu.openScreen'; readonly screen: MenuScreen }
  /** Unwind exactly one overlay level. */
  | { readonly type: 'menu.back' }
  /** Leave the certificate or credits screen, resolving the credits offer. */
  | { readonly type: 'completion.leave' }
  /** Use a field medicine on one party Pokémon. */
  | {
      readonly type: 'item.use';
      readonly itemId: string;
      readonly instanceId: string;
      readonly moveId?: string;
      /** The known move replaced when a TM target already has four moves. */
      readonly forgetMoveId?: string;
      /** Target form for a reusable form-change item. */
      readonly formKey?: string;
    }
  /** Give one Bag item to an owned Pokémon. */
  | {
      readonly type: 'item.give';
      readonly itemId: string;
      readonly instanceId: string;
    }
  /** Take the held item off an owned Pokémon. */
  | { readonly type: 'item.take'; readonly instanceId: string }
  /** Toss items from the items pocket (key items are refused). */
  | {
      readonly type: 'item.toss';
      readonly itemId: string;
      readonly quantity: number;
      /** The Bag pocket to toss from; defaults to the items pocket. */
      readonly pocket?: BagPocketId;
    }
  /** Teach one non-machine current-form move at an open healing point. */
  | {
      readonly type: 'move.reminder';
      readonly instanceId: string;
      readonly moveId: string;
      /** The known move replaced when the target already has four moves. */
      readonly forgetMoveId?: string;
    }
  /** Direct forget move from the Party summary. */
  | {
      readonly type: 'move.forget';
      readonly instanceId: string;
      readonly moveId: string;
    }
  /** Move one known move to a new slot in the Party member's move list. */
  | {
      readonly type: 'move.reorder';
      readonly instanceId: string;
      readonly moveId: string;
      readonly toIndex: number;
    }
  /** Move one Party member to a new slot; the order is saved as shown. */
  | {
      readonly type: 'party.reorder';
      readonly instanceId: string;
      readonly toIndex: number;
    }
  /** Rename one owned Pokémon; a blank name restores the species name. */
  | {
      readonly type: 'pokemon.rename';
      readonly instanceId: string;
      readonly name: string;
    }
  /** Release one ordinary owned Pokémon; unique instances are refused. */
  | { readonly type: 'pokemon.release'; readonly instanceId: string }
  | {
      readonly type: 'storage.deposit';
      readonly instanceId: string;
      readonly boxId?: string;
    }
  | { readonly type: 'storage.withdraw'; readonly instanceId: string }
  | {
      readonly type: 'storage.move';
      readonly instanceId: string;
      readonly toBoxId: string;
      readonly toIndex?: number;
    }
  | { readonly type: 'storage.createBox' }
  /** Rename one Storage box; the label is saved with the existing box. */
  | {
      readonly type: 'storage.renameBox';
      readonly boxId: string;
      readonly name: string;
    }
  /** Change the device-level audio mix and persist it outside the save. */
  | { readonly type: 'settings.setAudio'; readonly patch: AudioMixPatch }
  /** Change dialogue speed/auto-advance; device-level, never saved. */
  | { readonly type: 'settings.setDialogue'; readonly patch: Partial<DialogueSettings> }
  /** Change text scale, motion, or hint preferences; device-level. */
  | {
      readonly type: 'settings.setAccessibility';
      readonly patch: Partial<AccessibilitySettings>;
    }
  /** Toggle tutorial prompts or record an individual dismissal. */
  | { readonly type: 'settings.setTutorials'; readonly patch: Partial<TutorialSettings> }
  /** Re-enable tutorial prompts and clear every individual dismissal. */
  | { readonly type: 'settings.resetTutorials' }
  /**
   * Dismiss one tutorial callout; the prompt ids are stored device-level in
   * one write. `alsoPromptIds` lets a decline close related prompts (the
   * guided first catch offer and its guide) atomically.
   */
  | {
      readonly type: 'tutorial.dismiss';
      readonly promptId: string;
      readonly alsoPromptIds?: readonly string[];
    }
  /** Change the Shift/Set battle style; device-level. */
  | { readonly type: 'settings.setBattle'; readonly patch: Partial<BattleSettings> }
  /** Assign or clear one remappable control binding; device-level. */
  | {
      readonly type: 'settings.setControlBinding';
      readonly action: InputAction;
      readonly slot: ControlSlot;
      readonly code: string | null;
    }
  /** Restore every remappable control binding to the accepted defaults. */
  | { readonly type: 'settings.resetControls' }
  /** Leave the pause hub for the title, optionally saving first. */
  | { readonly type: 'title.exit'; readonly save: boolean }
  /** Shop Buy/Sell confirmation; the pure handler keeps money and Bag atomic. */
  | {
      readonly type: 'shop.buy';
      readonly shopId: string;
      readonly itemId: string;
      readonly quantity: number;
    }
  | { readonly type: 'shop.sell'; readonly itemId: string; readonly quantity: number }
  /** Heal Party at the open healing point: free, no time advance. */
  | { readonly type: 'heal.healParty' }
  /** Rest at the open healing point: heal, advance one phase, autosave. */
  | { readonly type: 'heal.rest' }
  /**
   * Whiteout after a lost battle: return to the last healing point, restore
   * the party for free, lose nothing, and do not write a save (#25).
   */
  | { readonly type: 'world.whiteout' }
  /**
   * Battle commands. They never carry an engine rule: the orchestration
   * validates and drives the headless engine, then reports a new snapshot.
   */
  | { readonly type: 'battle.useMove'; readonly moveId: string }
  | { readonly type: 'battle.throwBall'; readonly ballId: string }
  | {
      readonly type: 'battle.useItem';
      readonly itemId: string;
      readonly targetPartyIndex?: number;
    }
  | { readonly type: 'battle.switch'; readonly partyIndex: number }
  | { readonly type: 'battle.run' }
  | { readonly type: 'battle.shift'; readonly accept: boolean }
  | {
      readonly type: 'battle.resolveMoveLearn';
      readonly action: 'learn' | 'decline';
      readonly moveId?: string;
    }
  /** Close a settled battle after all results were presented. */
  | { readonly type: 'battle.end' }
  /** Advance the post-battle GBA system line box. */
  | { readonly type: 'progress.advance' }
  /** Confirm the selected evolution target and start the evolution scene. */
  | { readonly type: 'evolution.confirm' }
  /** Cancel the current evolution offer; nothing changes and nothing saves. */
  | { readonly type: 'evolution.cancel' }
  /** Select one eligible evolution branch in the confirmation modal. */
  | { readonly type: 'evolution.select'; readonly outcomeId: string }
  /** Start the level-100 Party/summary Evolve action for one member. */
  | { readonly type: 'evolution.request'; readonly instanceId: string }
  /** Confirm/click/auto-advance the current evolution scene beat. */
  | { readonly type: 'evolution.advance' }
  /** Esc/Back: skip the evolution scene to the end (still reveals + commits). */
  | { readonly type: 'evolution.skip' }
  | { readonly type: 'internal.openShop'; readonly shopId: string }
  | { readonly type: 'internal.openHealing'; readonly point: HealingPointState }
  | { readonly type: 'internal.worldSpawns'; readonly spawns: SpawnRuntimeState }
  | { readonly type: 'internal.menuFeatures'; readonly features: MenuFeatures }
  | { readonly type: 'internal.menuBlockers'; readonly blockers: readonly MenuBlocker[] }
  | { readonly type: 'internal.deviceSettingsLoaded'; readonly settings: DeviceSettings }
  | {
      readonly type: 'internal.tutorialTrigger';
      readonly trigger: TutorialTrigger | null;
    }
  | { readonly type: 'internal.deviceWriteFailed' }
  | {
      /**
       * Gameplay orchestration replaces the in-memory journey snapshot. It is
       * internal: no UI dispatches it and it never writes a save by itself.
       */
      readonly type: 'internal.gameplaySnapshot';
      readonly snapshot: SaveSnapshot;
    }
  | {
      readonly type: 'internal.slotsLoaded';
      readonly slots: readonly SaveSlotStatus[];
    }
  | { readonly type: 'internal.slotsLoadFailed' }
  | { readonly type: 'internal.saveStarted' }
  | {
      readonly type: 'internal.slotLoaded';
      readonly slotId: SaveSlotId;
      readonly result: SaveReadResult;
    }
  | { readonly type: 'internal.slotLoadFailed' }
  | {
      readonly type: 'internal.writeSucceeded';
      readonly slotId: SaveSlotId;
      readonly snapshot: SaveSnapshot;
      readonly purpose: WritePurpose;
      readonly snapshotId: string;
    }
  | {
      readonly type: 'internal.writeFailed';
      readonly slotId: SaveSlotId;
      readonly snapshot: SaveSnapshot | null;
      readonly purpose: WritePurpose;
      readonly reason: SaveWriteFailureReason;
    }
  | {
      readonly type: 'internal.importInspected';
      readonly inspection: SaveImportInspection;
    }
  | { readonly type: 'internal.deleted'; readonly slotId: SaveSlotId }
  | { readonly type: 'internal.deleteFailed' }
  | { readonly type: 'internal.exportSucceeded'; readonly raw: boolean }
  | { readonly type: 'internal.exportFailed' }
  | { readonly type: 'internal.importFailed' }
  | {
      readonly type: 'internal.worldResolved';
      readonly mapId: string;
      readonly map: RuntimeMapRecord;
      readonly player: MapPlayerPosition;
      readonly location: LocationState;
      readonly spawns: SpawnRuntimeState;
      /** Set when this map disables fast travel, with the content reason. */
      readonly fastTravelDisabledReason: string | null;
      /** `save` commits the handoff entry write; `autosave` is a transition; `none` is a reload. */
      readonly persist: 'save' | 'autosave' | 'none';
    }
  | { readonly type: 'internal.worldResolveFailed' }
  | {
      readonly type: 'internal.dialogueStarted';
      readonly scriptId: string;
      readonly variantIndex: number;
      readonly variantId: string | null;
      readonly statements: readonly Statement[];
      readonly castNames: Readonly<Record<string, string>>;
      readonly handoffLocation: LocationState | null;
      /** Commit an accepted autosave when this script finishes (if any). */
      readonly autosaveTrigger?: AutosaveTrigger;
      /** Start this gym battle when the pre-battle script finishes. */
      readonly battleGymId?: string;
      /** Start this rival battle when the pre-battle script finishes. */
      readonly battleRivalId?: string;
      /** Start this League battle when the pre-battle script finishes. */
      readonly battleLeagueId?: string;
      /** Start the field-lead story battle when the pre-battle script finishes. */
      readonly battleFieldLeadId?: string;
      /** Start this class-roster battle when the pre-battle script finishes. */
      readonly battleClassTrainer?: ClassTrainerBattleRef;
    }
  | {
      readonly type: 'internal.interactionEffects';
      readonly effects: readonly Effect[];
    }
  | { readonly type: 'internal.interactionUnavailable' }
  | { readonly type: 'internal.handoffStarted' }
  | { readonly type: 'internal.handoffReady' }
  | { readonly type: 'internal.handoffDialogueFailed' }
  | {
      readonly type: 'internal.battleStarted';
      readonly battleId: string;
      readonly kind: BattleKind;
      readonly spawnId: string | null;
      readonly backdrop: BattleBackdropArchetype;
      readonly opponentSpeciesId: string;
      readonly opponentFormKey: string;
      readonly state: BattleState;
      readonly beats: readonly import('../battle/presentation').BattlePresentationBeat[];
    }
  | {
      readonly type: 'internal.battleUpdated';
      readonly state: BattleState;
      readonly beats: readonly import('../battle/presentation').BattlePresentationBeat[];
    }
  | {
      readonly type: 'internal.battleMoveLearn';
      readonly offer: MoveLearnOffer;
    }
  | {
      readonly type: 'internal.battleFinished';
      readonly lines: readonly ProgressionLine[];
      readonly acquisition: AcquiredSummary | null;
      readonly deferredEvolutionCheck: boolean;
      readonly leveledInstanceIds: readonly string[];
      readonly evolutionOffers: readonly EvolutionOffer[];
    }
  | {
      /** Whiteout restore finished; the queued check runs on the final state. */
      readonly type: 'internal.evolutionChecked';
      readonly offers: readonly EvolutionOffer[];
    }
  | {
      /** The reveal commit ran through #78's shared acquisition operation. */
      readonly type: 'internal.evolutionCommitted';
      readonly ok: boolean;
      readonly instanceId: string;
      readonly outcomeId: string;
      readonly uniqueSlotFilled: boolean;
      readonly companions?: readonly AcquiredCompanion[];
      readonly reason?: string;
    }
  | { readonly type: 'internal.battleFailed' }
  | { readonly type: 'internal.completionCheck' };

/** Data-only side effects; the orchestration interprets them against ports. */
export type AppEffect =
  | { readonly type: 'save.listSlots' }
  | { readonly type: 'save.readSlot'; readonly slotId: SaveSlotId }
  | {
      readonly type: 'save.createStarterPending';
      readonly slotId: SaveSlotId;
      readonly playerName: string;
    }
  | {
      readonly type: 'save.commitStarter';
      readonly slotId: SaveSlotId;
      readonly speciesId: string;
      readonly nickname: string | null;
    }
  | { readonly type: 'save.writePending'; readonly pending: PendingWrite }
  | { readonly type: 'save.writeCurrent' }
  | { readonly type: 'save.deleteSlot'; readonly slotId: SaveSlotId }
  | {
      readonly type: 'save.exportSlot';
      readonly slotId: SaveSlotId;
      readonly raw: boolean;
    }
  | { readonly type: 'save.inspectImport'; readonly input: unknown }
  | {
      readonly type: 'save.importSnapshot';
      readonly slotId: SaveSlotId;
      readonly snapshot: SaveSnapshot;
    }
  | { readonly type: 'world.resolveStart' }
  | { readonly type: 'world.loadLocation'; readonly location: LocationState }
  | { readonly type: 'world.transition'; readonly target: MapTransitionTarget }
  | {
      readonly type: 'world.interaction';
      readonly object: RuntimeMapObject;
      readonly zoneId: string;
      readonly subAreaId: string;
      readonly event: 'interact' | 'enter';
    }
  | { readonly type: 'dialogue.startHandoff' }
  | {
      readonly type: 'dialogue.stage';
      readonly scriptId: string;
      readonly actions: readonly StageAction[];
    }
  | { readonly type: 'save.autosave'; readonly trigger: AutosaveTrigger }
  | { readonly type: 'world.fastTravel'; readonly waypointId: string }
  | { readonly type: 'world.refreshSpawns' }
  | { readonly type: 'device.writeSettings'; readonly settings: DeviceSettings }
  | { readonly type: 'audio.setMix'; readonly patch: AudioMixPatch }
  | { readonly type: 'battle.start'; readonly spawnId: string }
  | { readonly type: 'battle.startGym'; readonly gymId: string }
  | { readonly type: 'battle.startRival'; readonly rivalId: string }
  | { readonly type: 'battle.startLeague'; readonly leagueId: string }
  | { readonly type: 'battle.startFieldLead'; readonly fieldLeadId: string }
  | {
      readonly type: 'battle.startClassTrainer';
      readonly battle: ClassTrainerBattleRef;
    }
  | {
      readonly type: 'battle.act';
      readonly action: import('@pokeworld/core').BattleAction;
    }
  | {
      readonly type: 'battle.resolveMoveLearn';
      readonly decision: MoveLearnDecision;
    }
  | {
      readonly type: 'evolution.commit';
      readonly instanceId: string;
      readonly outcomeId: string;
    }
  | { readonly type: 'audio.playMusic'; readonly assetId: string }
  | { readonly type: 'audio.playStinger'; readonly assetId: string }
  | { readonly type: 'audio.playSfx'; readonly assetId: string }
  | { readonly type: 'audio.playCry'; readonly formKey: string };
