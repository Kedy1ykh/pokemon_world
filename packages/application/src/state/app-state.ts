import {
  SAVE_SLOT_IDS,
  type CompletionMarkId,
  type FieldAbilityId,
  type MapPlayerPosition,
  type RuntimeMapObject,
  type RuntimeMapRecord,
  type SaveSlotId,
  type SaveSlotStatus,
  type SaveSnapshot,
  type SpawnRuntimeState,
} from '@pokeworld/core';
import {
  createDefaultDeviceSettings,
  type DeviceSettings,
} from '../device-settings';
import type { SaveImportInspectionSuccess } from '../ports';
import type { TutorialTrigger } from '../tutorial/catalog';
import type { BattleRuntimeState, PendingEvolutionState } from './battle';
export type {
  BattleRewardRuntimeState,
  BattleRuntimeState,
  PendingEvolutionState,
} from './battle';
import type { EvolutionRuntimeState, ProgressBoxState } from './evolution';
export type {
  EvolutionBeat,
  EvolutionRefusalState,
  EvolutionRuntimeState,
  EvolutionSceneState,
  ProgressBoxState,
} from './evolution';
import {
  emptyMessageLogRuntime,
  type DialogueRuntimeState,
  type HandoffStage,
  type MessageLogRuntimeState,
} from './dialogue';
import type { AppMessage, AppMessageCode } from './messages';

export const APP_PHASES = [
  'title',
  'starter-pending',
  'handoff',
  'overworld',
] as const;
export type AppPhase = (typeof APP_PHASES)[number];

export const APP_SCREENS = [
  'title',
  'save-list',
  'name-entry',
  'starter-select',
  'handoff',
  'intro',
  'recovery',
  'import',
  'confirm-overwrite',
  'confirm-delete',
  'overworld',
  'pause',
  'pokedex',
  'party',
  'bag',
  'storage',
  'save-menu',
  'exit-to-title',
  'settings',
  'download-all-content',
  'map',
  'journal',
  'message-log',
  'shop',
  'healing',
  'credits',
  'certificate',
] as const;
export type AppScreen = (typeof APP_SCREENS)[number];

/** Slice menu screens rendered as focus-trapped overlays above the world. */
export const MENU_SCREENS = [
  'pause',
  'pokedex',
  'party',
  'bag',
  'storage',
  'save-menu',
  'exit-to-title',
  'settings',
  'download-all-content',
  // #74 supplies the Map screen and #82 the discovered-entry Journal.
  'map',
  'journal',
  'message-log',
  'shop',
  'healing',
  'credits',
  'certificate',
] as const;
export type MenuScreen = (typeof MENU_SCREENS)[number];

export function isMenuScreen(screen: AppScreen): screen is MenuScreen {
  return (MENU_SCREENS as readonly string[]).includes(screen);
}

/**
 * A transient beat that owns the screen and forbids pausing/saving. Battle,
 * dialogue, cutscene, and scripted-beat orchestration set these; M1 has no
 * such beat yet, so the default is empty and the gate is already in place.
 */
export const MENU_BLOCKERS = ['battle', 'cutscene', 'scripted'] as const;
export type MenuBlocker = (typeof MENU_BLOCKERS)[number];

/**
 * Optional pause-hub entries owned by later tickets. Each entry stays visible
 * but disabled until its runtime lands and flips the feature on. The Message
 * Log feature is live from M1-05.
 */
export interface MenuFeatures {
  readonly map: boolean;
  readonly journal: boolean;
  readonly messageLog: boolean;
}

export function createDefaultMenuFeatures(): MenuFeatures {
  // #73 supplies the Message Log screen and flips its pause-footer entry on.
  // #74 supplies the Map screen, its discovery/fog data, and fast travel.
  // #82 supplies the discovered-entry Journal projection and screen.
  return { map: true, journal: true, messageLog: true };
}

export type SaveStatus = 'idle' | 'saving' | 'saved' | 'failed';

export type WritePurpose = 'create' | 'commit' | 'import' | 'save';

/**
 * A write the user has already committed to but the storage layer refused.
 * The exact snapshot is kept so a retry never rerolls the starter or re-rolls
 * the rival; the old good snapshot on disk stays untouched until it succeeds.
 */
export interface PendingWrite {
  readonly slotId: SaveSlotId;
  readonly snapshot: SaveSnapshot;
  readonly replace: boolean;
  readonly purpose: WritePurpose;
}

export interface ImportState {
  readonly inspection: SaveImportInspectionSuccess;
  /** Empty when no free slot exists and the player must pick a replacement. */
  readonly targetSlotId: SaveSlotId | null;
  readonly needsReplacement: boolean;
}

/**
 * The active map and player as the scene renders them. The map is the
 * compiled runtime record; movement rules and the scene both read the same
 * snapshot. This is transient runtime state and is never written to the save.
 */
export interface WorldRuntimeState {
  readonly mapId: string;
  readonly map: RuntimeMapRecord;
  readonly zoneId: string;
  readonly subAreaId: string;
  readonly anchorId: string;
  readonly player: MapPlayerPosition;
  /** True while a map transition is loading; movement is ignored. */
  readonly transitioning: boolean;
  /** The visible wild spawns for this visit (transient, never saved). */
  readonly spawns: SpawnRuntimeState;
  /** Visible reason fast travel is disabled on this map, or null. */
  readonly fastTravelDisabledReason: string | null;
  /**
   * Field-ability traversal currently in use on this map, or null. This is
   * transient view state (never saved); the follower hides while it is a
   * Swim/Dive, Climb, or Glide traversal.
   */
  readonly traversal?: FieldAbilityId | null;
}

/** The location and flavour of one healing point the player is using. */
export interface HealingPointState {
  readonly zoneId: string;
  readonly subAreaId: string;
  readonly anchorId: string;
  readonly label: string;
  readonly objectId: string;
  readonly siteKind: string;
  /** True for a field-healing point (no keeper, no building). */
  readonly field: boolean;
}

/**
 * The open field service. A service screen is a focus-trapped overlay above
 * the overworld with its own menu-stack entry, so Back returns to walking.
 */
export type ServiceRuntimeState =
  | { readonly kind: 'shop'; readonly shopId: string }
  | { readonly kind: 'healing'; readonly point: HealingPointState };

/** The interactable the player currently faces, for the HUD prompt. */
export interface WorldInteractionState {
  readonly objectId: string;
  readonly kind: RuntimeMapObject['kind'];
  readonly label: string;
}

export type { AppMessage, AppMessageCode };

/**
 * The one serializable application state tree. It holds the loaded snapshot,
 * routing, transient progress, and message codes only; content, services and
 * the starter catalog stay outside it.
 */
export interface AppState {
  readonly slotsLoaded: boolean;
  readonly slots: readonly SaveSlotStatus[];
  readonly activeSlotId: SaveSlotId | null;
  readonly save: SaveSnapshot | null;
  readonly phase: AppPhase;
  readonly screen: AppScreen;
  readonly pendingSlotId: SaveSlotId | null;
  readonly pendingWrite: PendingWrite | null;
  readonly importState: ImportState | null;
  readonly busy: boolean;
  readonly saveStatus: SaveStatus;
  readonly error: AppMessage | null;
  readonly notice: AppMessage | null;
  readonly world: WorldRuntimeState | null;
  readonly interaction: WorldInteractionState | null;
  readonly dialogue: DialogueRuntimeState | null;
  /** The active wild/unique battle; null outside battle. */
  readonly battle: BattleRuntimeState | null;
  readonly service: ServiceRuntimeState | null;
  readonly messageLog: MessageLogRuntimeState;
  readonly handoffStage: HandoffStage;
  /** Current pause-hub overlay path; the last entry is the visible screen. */
  readonly menuStack: readonly MenuScreen[];
  /** The just-closed menu screen, so the opener can regain focus on Back. */
  readonly menuReturnFocus: string | null;
  readonly blockers: readonly MenuBlocker[];
  readonly menuFeatures: MenuFeatures;
  /** Device-level settings, loaded from SaveService and never saved in a slot. */
  readonly deviceSettings: DeviceSettings;
  /**
   * Transient gameplay tutorial triggers (the field-ability task sites and
   * earned notices). They are never saved and clear on title/map changes.
   */
  readonly tutorialTriggers: readonly TutorialTrigger[];
  /** Queued evolution offers from the last settled battle (#81 owns them). */
  readonly pendingEvolution: PendingEvolutionState | null;
  /** The active #44 evolution queue (confirm, scene, refusal). */
  readonly evolution: EvolutionRuntimeState | null;
  /** Post-battle GBA system lines shown before the evolution queue. */
  readonly progressBox: ProgressBoxState | null;
  /** True while an Exit-to-Title write is still awaited. */
  readonly exitAfterSave: boolean;
  /**
   * Completion marks added since the last presented acknowledgement. It is
   * transient: an acknowledgement is presented once when the beat is safe,
   * and loading a save never re-offers one.
   */
  readonly completionAck: readonly CompletionMarkId[] | null;
  /**
   * True while a certificate opened for newly acknowledged completion marks
   * is still presenting the shared credits offer. Each newly achieved mark
   * re-offers the one shared roll; this lives only in transient runtime
   * state, so it adds no save field and a reload never re-offers.
   */
  readonly completionOffer: boolean;
}

export function emptySlotStatuses(): readonly SaveSlotStatus[] {
  return SAVE_SLOT_IDS.map((slotId) => ({
    slotId,
    state: 'empty' as const,
    summary: null,
    starterPending: false,
    recoveryCount: 0,
  }));
}

export function createInitialAppState(): AppState {
  return {
    slotsLoaded: false,
    slots: emptySlotStatuses(),
    activeSlotId: null,
    save: null,
    phase: 'title',
    screen: 'title',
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
    menuFeatures: createDefaultMenuFeatures(),
    deviceSettings: createDefaultDeviceSettings(),
    tutorialTriggers: [],
    pendingEvolution: null,
    evolution: null,
    progressBox: null,
    exitAfterSave: false,
    completionAck: null,
    completionOffer: false,
  };
}
