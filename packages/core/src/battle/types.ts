import type {
  FormBaseStats,
  HandlerKind,
  MoveCategory,
  MoveHazard,
  MoveScreen,
  MoveStatKey,
  MoveTarget,
  MoveTerrain,
  MoveWeather,
  StatId,
  TypeId,
} from '../content';

/** Version of the serializable battle state shape. */
export const BATTLE_STATE_SCHEMA_VERSION = 1 as const;

export const BATTLE_SIDE_IDS = ['player', 'opponent'] as const;
export type BattleSideId = (typeof BATTLE_SIDE_IDS)[number];

export const BATTLE_KINDS = ['wild', 'trainer', 'unique'] as const;
export type BattleKind = (typeof BATTLE_KINDS)[number];

export const BATTLE_STYLES = ['shift', 'set'] as const;
export type BattleStyle = (typeof BATTLE_STYLES)[number];

export const BATTLE_PHASES = [
  'active',
  'replacement',
  'shift-prompt',
  'ended',
] as const;
export type BattlePhase = (typeof BATTLE_PHASES)[number];

export const BATTLE_OUTCOME_KINDS = [
  'victory',
  'defeat',
  'captured',
  'fled',
] as const;
export type BattleOutcomeKind = (typeof BATTLE_OUTCOME_KINDS)[number];

export const BATTLE_STATUS_IDS = [
  'brn',
  'par',
  'psn',
  'tox',
  'slp',
  'frz',
] as const;
export type BattleStatusId = (typeof BATTLE_STATUS_IDS)[number];

export type BattleStatKey = MoveStatKey;
export type BattleStatStages = Record<BattleStatKey, number>;
export type BattleStats = Record<StatId, number>;
export type BattleGender = 'male' | 'female' | 'genderless';
export type BattleWeather = MoveWeather;
export type BattleTerrain = MoveTerrain;
export type BattleHazard = MoveHazard;
export type BattleScreen = MoveScreen;
export type BattleCategory = MoveCategory;
export type BattleMoveTarget = MoveTarget;

export type HazardLayers = Record<BattleHazard, number>;
export type ScreenTurns = Record<BattleScreen, number>;

/** A battle-only condition tracked on one combatant. */
export interface VolatileCondition {
  /** Unique key on the combatant, e.g. `confusion`, `flinch`, `leech-seed`. */
  id: string;
  /** Move handler that owns persistent hook behavior for this condition. */
  handlerId?: string;
  /** Handler family that owns the condition; defaults to a move handler. */
  handlerKind?: HandlerKind;
  turnsRemaining?: number;
  /** Small numeric payload (substitute HP, toxic counter, ...). */
  data?: number;
  /** Side whose effect created the condition (Leech Seed, ...). */
  sourceSide?: BattleSideId;
  /** Instance whose effect created the condition (trapping, ...). */
  sourceInstanceId?: string;
  sourceMoveId?: string;
  /** Move this volatile intercepts an opposing voluntary switch with. */
  interceptSwitchMoveId?: string;
  /** Move flag this volatile intercepts from the opposing move (Snatch). */
  interceptMoveFlag?: string;
  /** Prevents the holder from switching out or fleeing while present. */
  traps?: boolean;
  /** Prevents forced switches (Roar, Dragon Tail, ...) while present. */
  blocksForcedSwitch?: boolean;
  /** Suppresses the holder's Ability while present (Gastro Acid). */
  suppressesAbility?: boolean;
}

/** A delayed side-level effect that expires after a number of turns. */
export interface SideFieldEffect {
  id: string;
  handlerId: string;
  /** Handler family that owns the effect; move handlers when omitted. */
  handlerKind?: HandlerKind;
  turnsRemaining: number;
  data?: number;
  sourceSide?: BattleSideId;
  /** Instance that created the effect, for delayed attacks resolved by its owner. */
  sourceInstanceId?: string;
}

/** A field-wide pseudo-weather such as Mud Sport or Ion Deluge. */
export interface BattleFieldEffect {
  id: string;
  handlerId: string;
  /** Handler family that owns the effect; move handlers when omitted. */
  handlerKind?: HandlerKind;
  turnsRemaining: number;
  sourceSide?: BattleSideId;
  sourceInstanceId?: string;
}

export interface CombatantDisplay {
  speciesId?: string;
  formKey?: string;
  nickname?: string;
}

/**
 * Original combatant values stashed while Transform/Imposter is active. The
 * engine restores them when the combatant leaves the field or the battle ends.
 */
export interface TransformSnapshot {
  readonly abilityId: string;
  readonly types: TypeId[];
  readonly stats: BattleStats;
  readonly statStages: BattleStatStages;
  readonly moves: BattleMoveState[];
  readonly weightKg: number;
}

export interface BattleMoveState {
  moveId: string;
  pp: number;
  maxPp: number;
}

/**
 * One Pokémon's complete, serializable battle state. Every derived value
 * (types, stats, max HP) is stored so a battle can resume from a snapshot.
 */
export interface Combatant {
  instanceId: string;
  speciesId: string;
  formKey: string;
  nickname?: string;
  level: number;
  abilityId: string;
  natureId: string;
  gender: BattleGender;
  types: TypeId[];
  baseStats: FormBaseStats;
  stats: BattleStats;
  maxHp: number;
  hp: number;
  status: BattleStatusId | null;
  sleepTurns: number;
  toxicCounter: number;
  statStages: BattleStatStages;
  volatiles: VolatileCondition[];
  moves: BattleMoveState[];
  heldItemId: string | null;
  /** Last held item consumed in this battle, for Harvest-style handlers. */
  lastConsumedItemId: string | null;
  /** Turn on which the last held item was consumed, for Pickup-style handlers. */
  lastConsumedItemTurn: number | null;
  /** Volatile critical-hit stage from Focus Energy and similar effects. */
  critStage: number;
  /** Last move this combatant selected; cleared when it switches out. */
  lastMoveId: string | null;
  /** True once this combatant took damage during the current turn. */
  hurtThisTurn: boolean;
  /** Recoil damage this combatant took during the battle. */
  recoilDamageTaken?: number;
  /** Largest single move hit this combatant took during the battle. */
  maxHitTaken?: number;
  /** Critical hits this combatant landed during the battle. */
  criticalHitsLanded?: number;
  /** True once this combatant's stat stages increased during the current turn. */
  statsRaisedThisTurn: boolean;
  /** True once this combatant's stat stages decreased during the current turn. */
  statsLoweredThisTurn: boolean;
  /** True during the turn this combatant switched in. */
  newlySwitched: boolean;
  /** Last opposing damaging move that hit this combatant this turn. */
  damageTakenThisTurn: {
    amount: number;
    category: BattleCategory;
    sourceSide: BattleSideId;
  } | null;
  /** Moves selected since this combatant last switched in. */
  usedMoveIds: string[];
  /** Held items consumed or eaten during this battle, in order. */
  consumedItemIds: string[];
  /**
   * Abilities whose once-per-battle effects have already activated. Unlike
   * volatiles this survives switching out and back in.
   */
  oncePerBattleAbilityIds: string[];
  /** Move actions taken since this combatant last switched in. */
  moveActions: number;
  /** Times this combatant has been damaged by an opposing damaging move. */
  timesAttacked: number;
  /** True when the move this combatant used during this turn failed. */
  moveFailedThisTurn: boolean;
  /** True when this combatant's move on the previous turn failed. */
  lastMoveFailed: boolean;
  /** Multi-turn move this combatant is locked into, if any. */
  lockedMove: { moveId: string; turnsRemaining: number } | null;
  fainted: boolean;
  weightKg: number;
  /** Display identity used by Illusion/Transform; mechanics never read it. */
  display: CombatantDisplay | null;
  /** Original values while Transform/Imposter is active. */
  transform?: TransformSnapshot;
  /**
   * Set by Emergency Exit-style effects when the holder must switch out at
   * the next boundary (for example after residual damage).
   */
  switchOutRequested?: boolean;
}

export interface BattleSideState {
  trainerName: string | null;
  trainerKind: TrainerKind | null;
  party: Combatant[];
  activeIndex: number;
  hazards: HazardLayers;
  screens: ScreenTurns;
  effects: SideFieldEffect[];
  /** True once this side completed an action in the current turn. */
  actedThisTurn: boolean;
  /** True when one of this side's Pokémon fainted during the previous turn. */
  faintedLastTurn: boolean;
  /** True when one of this side's Pokémon has fainted this turn. */
  faintedThisTurn: boolean;
}

export interface BattleWeatherState {
  kind: BattleWeather;
  turnsRemaining: number;
}

export interface BattleTerrainState {
  kind: BattleTerrain;
  turnsRemaining: number;
}

export interface BattleFieldState {
  weather: BattleWeatherState | null;
  terrain: BattleTerrainState | null;
  /** Active field-wide effects such as Mud Sport and Ion Deluge. */
  fieldEffects: BattleFieldEffect[];
  /** Remaining turns of Trick Room; 0 when inactive. */
  trickRoomTurns: number;
  /** Remaining turns of Wonder Room; 0 when inactive. */
  wonderRoomTurns: number;
  /** Remaining turns of Gravity; 0 when inactive. */
  gravityTurns: number;
}

export type BattleChoice =
  | { readonly type: 'move'; readonly moveId: string }
  | { readonly type: 'switch'; readonly partyIndex: number }
  | { readonly type: 'item'; readonly itemId: string; readonly targetPartyIndex?: number }
  | { readonly type: 'catch'; readonly ballId: string }
  | { readonly type: 'run' }
  | { readonly type: 'none' };

export type BattleAction =
  | { readonly type: 'move'; readonly moveId: string }
  | { readonly type: 'switch'; readonly partyIndex: number }
  | { readonly type: 'item'; readonly itemId: string; readonly targetPartyIndex?: number }
  | { readonly type: 'catch'; readonly ballId: string }
  | { readonly type: 'run' }
  | { readonly type: 'shift'; readonly accept: boolean };

export interface BattleTurnChoices {
  readonly player: BattleChoice;
  readonly opponent: BattleChoice;
}

export type TrainerKind =
  | 'regular'
  | 'gym'
  | 'elite-four'
  | 'champion'
  | 'rival'
  | 'field-lead'
  | 'other';

export type AiTier = 'wild' | 'trainer' | 'boss';

/**
 * Authored boss plan. It may only direct the opponent's own side; it never
 * gets hidden information about the player's moves, items, or bench.
 */
export interface BossBattlePlan {
  /** Move used on the first turn when usable and sensible. */
  openingMoveId?: string;
  /** Move order the boss prefers whenever the move is usable and sensible. */
  preferredMoveIds?: readonly string[];
  /** Bag items the boss may use to heal its active Pokémon. */
  healingItemIds?: readonly string[];
  /** HP fraction at or below which a healing item is used. */
  healBelowHpFraction?: number;
  /** HP fraction at or below which the plan switches. */
  switchWhenHpBelowFraction?: number;
  /** Party slot the plan prefers when switching; falls back to best bench. */
  switchToPartyIndex?: number;
  /** Whether the boss evaluates one-step-ahead KO potential. Defaults true. */
  lookahead?: boolean;
}

export interface BattleAiConfig {
  tier: AiTier;
  plan: BossBattlePlan | null;
}

export type ReplacementReason = 'faint' | 'self-switch' | 'forced-switch';

export interface QueuedAction {
  side: BattleSideId;
  choice: BattleChoice;
  /** Active instance that made the choice; used to drop stale move choices. */
  actorInstanceId: string | null;
}

export interface PendingTurn {
  actions: QueuedAction[];
}

export interface PendingReplacement {
  side: BattleSideId;
  reason: ReplacementReason;
}

export interface ShiftPromptState {
  targetPartyIndex: number;
  targetName: string;
}

/** Baton Pass-style transfer captured when a self-switch is requested. */
export interface SwitchTransfer {
  side: BattleSideId;
  statStages: BattleStatStages;
  volatiles: VolatileCondition[];
  critStage: number;
}

export interface DefeatedOpponent {
  instanceId: string;
  speciesId: string;
  formKey: string;
  level: number;
  baseExperience: number;
}

export interface BattleCaptureOutcome {
  ballId: string;
  targetInstanceId: string;
  targetSpeciesId: string;
  caught: boolean;
  critical: boolean;
  shakes: number;
  checks: readonly boolean[];
  /** Modified catch rate X (species, HP, ball, and status factors). */
  catchRate: number;
  /** Shake threshold Y; a check passes when its roll is below Y. */
  shakeThreshold: number;
  /** Critical-capture threshold CC; critical when roll < CC. */
  criticalThreshold: number;
  ballMultiplier: number;
  ballGuaranteed: boolean;
  consumed: boolean;
}

export interface BattleOutcome {
  kind: BattleOutcomeKind;
  winner: 'player' | 'opponent' | null;
  /** True when a unique encounter ended without being captured. */
  uniqueRetreat: boolean;
  turns: number;
  trainerName: string | null;
  /** Prize money for trainer victories; 0 otherwise. */
  prizeMoney: number;
  highestOpponentLevel: number;
  /** Opponents that fainted during the battle (EXP sources). */
  defeatedOpponents: readonly DefeatedOpponent[];
  /** Player instance ids that entered battle, in first-entry order. */
  playerParticipants: readonly string[];
  capture: BattleCaptureOutcome | null;
}

export interface BattleState {
  schemaVersion: typeof BATTLE_STATE_SCHEMA_VERSION;
  battleId: string;
  kind: BattleKind;
  style: BattleStyle;
  player: BattleSideState;
  opponent: BattleSideState;
  field: BattleFieldState;
  turn: number;
  phase: BattlePhase;
  outcome: BattleOutcome | null;
  pendingTurn: PendingTurn | null;
  pendingReplacement: PendingReplacement | null;
  shiftPrompt: ShiftPromptState | null;
  switchTransfer: SwitchTransfer | null;
  ai: BattleAiConfig;
  /** Last completed move in the battle, including a called move. */
  lastMoveId: string | null;
  /** Last successful move this turn; reset at the start of each turn. */
  lastSuccessfulMoveId: string | null;
  participants: string[];
  defeatedOpponents: DefeatedOpponent[];
  runAttempts: number;
}

export interface BattleMoveInit {
  moveId: string;
  pp?: number;
  maxPp?: number;
}

export interface BattleCombatantInit {
  instanceId: string;
  speciesId: string;
  formKey?: string;
  nickname?: string;
  level: number;
  abilityId: string;
  natureId: string;
  gender: BattleGender;
  currentHp?: number;
  status?: BattleStatusId | null;
  sleepTurns?: number;
  toxicCounter?: number;
  moves: readonly BattleMoveInit[];
  heldItemId?: string | null;
  statStages?: Partial<BattleStatStages>;
  volatiles?: readonly VolatileCondition[];
  critStage?: number;
  display?: CombatantDisplay | null;
}

export interface BattleSideInit {
  trainerName?: string | null;
  trainerKind?: TrainerKind | null;
  party: readonly BattleCombatantInit[];
  activeIndex?: number;
}

export interface BattleInit {
  battleId: string;
  kind: BattleKind;
  style?: BattleStyle;
  player: BattleSideInit;
  opponent: BattleSideInit;
  ai?: { tier?: AiTier; plan?: BossBattlePlan };
}

/**
 * Dex, world, and encounter facts the battle engine may not read from a save.
 * The caller passes them with a catch action.
 */
export interface BattleCatchContext {
  pokedexCaughtSpeciesIds?: readonly string[];
  targetEvolvesByMoonStone?: boolean;
  inWater?: boolean;
  inCave?: boolean;
  isNight?: boolean;
  isDusk?: boolean;
  catchingCharm?: boolean;
  isNewSpecies?: boolean;
  partyFull?: boolean;
}

export interface BattleActionOptions {
  capture?: BattleCatchContext;
}

export type BattleDiagnosticCode =
  | 'BATTLE-HANDLER-MISSING'
  | 'BATTLE-HANDLER-UNIMPLEMENTED'
  | 'BATTLE-ACTION-REJECTED'
  | 'BATTLE-CONTENT-MISSING';

export interface BattleDiagnostic {
  code: BattleDiagnosticCode;
  message: string;
  handlerKind?: HandlerKind;
  handlerId?: string;
  hook?: string;
  moveId?: string;
  side?: BattleSideId;
}

export type DamageSource =
  | 'move'
  | 'recoil'
  | 'status'
  | 'weather'
  | 'hazard'
  | 'confusion'
  | 'ability'
  | 'item'
  | 'other';

export type HealSource =
  | 'move'
  | 'drain'
  | 'status'
  | 'weather'
  | 'terrain'
  | 'ability'
  | 'item'
  | 'other';

export type BattleEffectivenessKind = 'super-effective' | 'not-very-effective';

export const BATTLE_EVENT_KINDS = [
  'wild-appeared',
  'trainer-intro',
  'sent-out',
  'withdrawn',
  'move-used',
  'move-blocked',
  'move-missed',
  'move-failed',
  'move-immune',
  'critical-hit',
  'effectiveness',
  'damage',
  'heal',
  'pp-spent',
  'multi-hit',
  'recoil',
  'status-applied',
  'status-cured',
  'stat-stage',
  'ability-activated',
  'item-activated',
  'item-consumed',
  'bag-item-used',
  'weather-set',
  'weather-end',
  'terrain-set',
  'terrain-end',
  'hazard-set',
  'hazard-cleared',
  'screen-set',
  'screen-end',
  'side-effect-set',
  'side-effect-ended',
  'faint',
  'form-changed',
  'shift-prompt',
  'run-succeeded',
  'run-failed',
  'ball-thrown',
  'catch-critical',
  'catch-shakes',
  'catch-succeeded',
  'catch-failed',
  'pokedex-registered',
  'sent-to-storage',
  'unique-retreat',
  'trainer-defeated',
  'prize-money',
  'defeat',
  'action-rejected',
  'message',
] as const;
export type BattleEventKind = (typeof BATTLE_EVENT_KINDS)[number];

export interface WildAppearedEvent {
  readonly kind: 'wild-appeared';
  readonly speciesId: string;
  readonly speciesName: string;
  readonly formKey: string;
  readonly message: string;
}

export interface TrainerIntroEvent {
  readonly kind: 'trainer-intro';
  readonly trainerName: string;
  readonly message: string;
}

export interface SentOutEvent {
  readonly kind: 'sent-out';
  readonly side: BattleSideId;
  readonly instanceId: string;
  readonly name: string;
  readonly speciesId: string;
  readonly formKey: string;
  readonly message: string;
}

export interface WithdrawnEvent {
  readonly kind: 'withdrawn';
  readonly side: BattleSideId;
  readonly instanceId: string;
  readonly name: string;
  readonly message: string;
}

export interface MoveUsedEvent {
  readonly kind: 'move-used';
  readonly side: BattleSideId;
  readonly moveId: string;
  readonly moveName: string;
  readonly message: string;
}

export interface MoveBlockedEvent {
  readonly kind: 'move-blocked';
  readonly side: BattleSideId;
  readonly reason: string;
  readonly moveId?: string;
  readonly message: string;
}

export interface MoveMissedEvent {
  readonly kind: 'move-missed';
  readonly side: BattleSideId;
  readonly moveId: string;
  readonly message: string;
}

export interface MoveFailedEvent {
  readonly kind: 'move-failed';
  readonly side: BattleSideId;
  readonly moveId?: string;
  readonly message: string;
}

export interface MoveImmuneEvent {
  readonly kind: 'move-immune';
  readonly side: BattleSideId;
  readonly targetSide: BattleSideId;
  readonly moveId: string;
  readonly message: string;
}

export interface CriticalHitEvent {
  readonly kind: 'critical-hit';
  readonly side: BattleSideId;
  readonly targetSide: BattleSideId;
  readonly moveId: string;
  readonly message: string;
}

export interface EffectivenessEvent {
  readonly kind: 'effectiveness';
  readonly side: BattleSideId;
  readonly targetSide: BattleSideId;
  readonly moveId: string;
  readonly effectiveness: BattleEffectivenessKind;
  readonly message: string;
}

export interface DamageEvent {
  readonly kind: 'damage';
  readonly side: BattleSideId;
  readonly amount: number;
  readonly remainingHp: number;
  readonly maxHp: number;
  readonly source: DamageSource;
  readonly moveId?: string;
}

export interface HealEvent {
  readonly kind: 'heal';
  readonly side: BattleSideId;
  readonly amount: number;
  readonly remainingHp: number;
  readonly maxHp: number;
  readonly source: HealSource;
}

export interface PpSpentEvent {
  readonly kind: 'pp-spent';
  readonly side: BattleSideId;
  readonly moveId: string;
  readonly pp: number;
  readonly maxPp: number;
}

export interface MultiHitEvent {
  readonly kind: 'multi-hit';
  readonly side: BattleSideId;
  readonly hits: number;
  readonly message: string;
}

export interface RecoilEvent {
  readonly kind: 'recoil';
  readonly side: BattleSideId;
  readonly message: string;
}

export interface StatusAppliedEvent {
  readonly kind: 'status-applied';
  readonly side: BattleSideId;
  readonly status: BattleStatusId;
  readonly message: string;
}

export interface StatusCuredEvent {
  readonly kind: 'status-cured';
  readonly side: BattleSideId;
  readonly status: BattleStatusId;
  readonly message: string;
}

export interface StatStageEvent {
  readonly kind: 'stat-stage';
  readonly side: BattleSideId;
  readonly stat: BattleStatKey;
  readonly delta: number;
  readonly stage: number;
  readonly changed: boolean;
  readonly message: string;
}

export interface AbilityActivatedEvent {
  readonly kind: 'ability-activated';
  readonly side: BattleSideId;
  readonly abilityId: string;
  readonly message: string;
}

export interface ItemActivatedEvent {
  readonly kind: 'item-activated';
  readonly side: BattleSideId;
  readonly itemId: string;
  readonly message: string;
}

export interface ItemConsumedEvent {
  readonly kind: 'item-consumed';
  readonly side: BattleSideId;
  readonly itemId: string;
}

export interface BagItemUsedEvent {
  readonly kind: 'bag-item-used';
  readonly side: BattleSideId;
  readonly itemId: string;
  readonly itemName: string;
  readonly targetPartyIndex?: number;
  readonly consumed: boolean;
  readonly message: string;
}

export interface WeatherSetEvent {
  readonly kind: 'weather-set';
  readonly weather: BattleWeather;
  readonly turnsRemaining: number;
  readonly message: string;
}

export interface WeatherEndEvent {
  readonly kind: 'weather-end';
  readonly weather: BattleWeather;
  readonly message: string;
}

export interface TerrainSetEvent {
  readonly kind: 'terrain-set';
  readonly terrain: BattleTerrain;
  readonly turnsRemaining: number;
  readonly message: string;
}

export interface TerrainEndEvent {
  readonly kind: 'terrain-end';
  readonly terrain: BattleTerrain;
  readonly message: string;
}

export interface HazardSetEvent {
  readonly kind: 'hazard-set';
  readonly side: BattleSideId;
  readonly hazard: BattleHazard;
  readonly layers: number;
  readonly message: string;
}

export interface HazardClearedEvent {
  readonly kind: 'hazard-cleared';
  readonly side: BattleSideId;
  readonly hazard: BattleHazard;
  readonly message: string;
}

export interface ScreenSetEvent {
  readonly kind: 'screen-set';
  readonly side: BattleSideId;
  readonly screen: BattleScreen;
  readonly turnsRemaining: number;
  readonly message: string;
}

export interface ScreenEndEvent {
  readonly kind: 'screen-end';
  readonly side: BattleSideId;
  readonly screen: BattleScreen;
  readonly message: string;
}

export interface SideEffectSetEvent {
  readonly kind: 'side-effect-set';
  readonly side: BattleSideId;
  readonly effectId: string;
  readonly turnsRemaining: number;
  readonly message?: string;
}

export interface SideEffectEndedEvent {
  readonly kind: 'side-effect-ended';
  readonly side: BattleSideId;
  readonly effectId: string;
  readonly message?: string;
}

export interface FaintEvent {
  readonly kind: 'faint';
  readonly side: BattleSideId;
  readonly name: string;
  readonly message: string;
}

export interface FormChangedEvent {
  readonly kind: 'form-changed';
  readonly side: BattleSideId;
  readonly previousFormKey: string;
  readonly formKey: string;
  readonly name: string;
  readonly message: string;
}

export interface ShiftPromptEvent {
  readonly kind: 'shift-prompt';
  readonly targetPartyIndex: number;
  readonly name: string;
  readonly message: string;
}

export interface RunSucceededEvent {
  readonly kind: 'run-succeeded';
  readonly message: string;
}

export interface RunFailedEvent {
  readonly kind: 'run-failed';
  readonly message: string;
}

export interface BallThrownEvent {
  readonly kind: 'ball-thrown';
  readonly side: BattleSideId;
  readonly ballId: string;
  readonly ballName: string;
  readonly consumed: boolean;
}

export interface CatchCriticalEvent {
  readonly kind: 'catch-critical';
  readonly message: string;
}

export interface CatchShakesEvent {
  readonly kind: 'catch-shakes';
  readonly shakes: number;
  readonly checks: readonly boolean[];
}

export interface CatchSucceededEvent {
  readonly kind: 'catch-succeeded';
  readonly side: BattleSideId;
  readonly targetName: string;
  readonly speciesId: string;
  readonly ballId: string;
  readonly message: string;
}

export interface CatchFailedEvent {
  readonly kind: 'catch-failed';
  readonly targetName: string;
  readonly ballId: string;
  readonly message: string;
}

export interface PokedexRegisteredEvent {
  readonly kind: 'pokedex-registered';
  readonly speciesId: string;
  readonly speciesName: string;
  readonly message: string;
}

export interface SentToStorageEvent {
  readonly kind: 'sent-to-storage';
  readonly name: string;
  readonly message: string;
}

export interface UniqueRetreatEvent {
  readonly kind: 'unique-retreat';
  readonly name: string;
  readonly message: string;
}

export interface TrainerDefeatedEvent {
  readonly kind: 'trainer-defeated';
  readonly trainerName: string;
  readonly message: string;
}

export interface PrizeMoneyEvent {
  readonly kind: 'prize-money';
  readonly amount: number;
  readonly message: string;
}

export interface DefeatEvent {
  readonly kind: 'defeat';
  readonly message: string;
}

export interface ActionRejectedEvent {
  readonly kind: 'action-rejected';
  readonly reason: string;
  readonly side?: BattleSideId;
  readonly message: string;
}

export interface MessageEvent {
  readonly kind: 'message';
  readonly message: string;
}

export type BattleEvent =
  | WildAppearedEvent
  | TrainerIntroEvent
  | SentOutEvent
  | WithdrawnEvent
  | MoveUsedEvent
  | MoveBlockedEvent
  | MoveMissedEvent
  | MoveFailedEvent
  | MoveImmuneEvent
  | CriticalHitEvent
  | EffectivenessEvent
  | DamageEvent
  | HealEvent
  | PpSpentEvent
  | MultiHitEvent
  | RecoilEvent
  | StatusAppliedEvent
  | StatusCuredEvent
  | StatStageEvent
  | AbilityActivatedEvent
  | ItemActivatedEvent
  | ItemConsumedEvent
  | BagItemUsedEvent
  | WeatherSetEvent
  | WeatherEndEvent
  | TerrainSetEvent
  | TerrainEndEvent
  | HazardSetEvent
  | HazardClearedEvent
  | ScreenSetEvent
  | ScreenEndEvent
  | SideEffectSetEvent
  | SideEffectEndedEvent
  | FaintEvent
  | FormChangedEvent
  | ShiftPromptEvent
  | RunSucceededEvent
  | RunFailedEvent
  | BallThrownEvent
  | CatchCriticalEvent
  | CatchShakesEvent
  | CatchSucceededEvent
  | CatchFailedEvent
  | PokedexRegisteredEvent
  | SentToStorageEvent
  | UniqueRetreatEvent
  | TrainerDefeatedEvent
  | PrizeMoneyEvent
  | DefeatEvent
  | ActionRejectedEvent
  | MessageEvent;

export interface BattleActionResult {
  readonly state: BattleState;
  readonly events: readonly BattleEvent[];
  readonly diagnostics: readonly BattleDiagnostic[];
  readonly outcome: BattleOutcome | null;
}
