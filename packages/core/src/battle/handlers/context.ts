import type { HandlerKind, TypeId } from '../../content';
import type { BattleContent } from '../content';
import type { BattleRng } from '../rng';
import type {
  BattleEvent,
  BattleSideId,
  BattleStatKey,
  BattleStatusId,
  BattleWeather,
  BattleState,
  Combatant,
  DamageSource,
  HealSource,
  VolatileCondition,
} from '../types';
import type {
  ActiveMoveContext,
  MoveExecutionFlags,
} from './hooks';

export interface HandlerDamageOptions {
  partyIndex?: number;
  source?: DamageSource;
  sourceSide?: BattleSideId;
  moveId?: string;
}

export interface HandlerHealOptions {
  partyIndex?: number;
  source?: HealSource;
  /**
   * Stable id of the healing effect when it is not the current move (drain,
   * leechseed, aquaring, ...). Big Root keys its boost off this id.
   */
  effectId?: string;
}

export interface HandlerStatusOptions {
  partyIndex?: number;
  sourceSide?: BattleSideId;
  /** Move that caused the status, for side effects such as Safeguard. */
  sourceMoveId?: string;
  /** Deterministic sleep duration for Rest and similar moves. */
  sleepTurns?: number;
}

export interface HandlerStageOptions {
  partyIndex?: number;
  sourceSide?: BattleSideId;
  /**
   * Stable id of the effect that caused the stage change, e.g. `intimidate`.
   * Abilities use it to distinguish Intimidate from other stat drops.
   */
  effectId?: string;
  silent?: boolean;
}

export interface HandlerCureOptions {
  partyIndex?: number;
  message?: string;
  silent?: boolean;
}

export interface MoveDamageResult {
  damage: number;
  critical: boolean;
  effectiveness: number;
  fainted: boolean;
}

/**
 * The code-owned handler context. Handlers are synchronous, pure with respect
 * to the outside world, and mutate only the battle draft through these
 * helpers (or the exposed serializable state).
 *
 * `side` names the side that owns the ability/item/move/volatile being
 * dispatched. For attacker-owned hooks it is the attacker; for defender-owned
 * hooks (immunity, damage taken, status checks) it is the defender.
 */
export interface BattleHandlerContext {
  readonly state: BattleState;
  readonly content: BattleContent;
  readonly rng: BattleRng;
  readonly side: BattleSideId;
  readonly currentMove: ActiveMoveContext | null;
  readonly flags: MoveExecutionFlags | null;

  active(side: BattleSideId): Combatant;
  opponent(side: BattleSideId): BattleSideId;
  combatant(side: BattleSideId, partyIndex?: number): Combatant;
  name(combatant: Combatant): string;
  emit(event: BattleEvent): void;
  message(text: string): void;

  /** Runs the full damage pipeline for the current move and applies it. */
  dealMoveDamage(): MoveDamageResult;
  /** Uses another move for this side without consuming PP (Dancer, ...). */
  useMove(moveId: string): void;
  /**
   * Makes another side use a move without consuming PP (Instruct). The move
   * resolves as a called move, so it does not replace the side's last move.
   */
  useMoveForSide(side: BattleSideId, moveId: string): void;
  applyDamage(
    side: BattleSideId,
    amount: number,
    options?: HandlerDamageOptions,
  ): number;
  /** Directly faints the active combatant on a side (Perish Song, ...). */
  faint(side: BattleSideId): void;
  applyHeal(
    side: BattleSideId,
    amount: number,
    options?: HandlerHealOptions,
  ): number;
  applyStatus(
    side: BattleSideId,
    status: BattleStatusId,
    options?: HandlerStatusOptions,
  ): boolean;
  cureStatus(side: BattleSideId, options?: HandlerCureOptions): void;
  changeStages(
    side: BattleSideId,
    boosts: Partial<Record<BattleStatKey, number>>,
    options?: HandlerStageOptions,
  ): void;

  setVolatile(side: BattleSideId, volatile: VolatileCondition): boolean;
  removeVolatile(side: BattleSideId, id: string): boolean;
  getVolatile(
    side: BattleSideId,
    id: string,
  ): VolatileCondition | undefined;
  consumeHeldItem(side: BattleSideId): boolean;
  changeForm(side: BattleSideId, formKey: string): boolean;
  /** False when a held item (Ability Shield) blocks an ability change. */
  canChangeAbility(side: BattleSideId, abilityId: string): boolean;
  /** False when the holder's item cannot be taken by `sourceSide`. */
  canTakeItem(holderSide: BattleSideId, sourceSide: BattleSideId): boolean;
  /** Residual damage from a partial-trapping volatile, before Binding Band. */
  partialTrapDamage(targetSide: BattleSideId, sourceSide: BattleSideId): number;

  addHazard(
    side: BattleSideId,
    hazard: 'stealth-rock' | 'spikes' | 'toxic-spikes' | 'sticky-web',
  ): boolean;
  removeHazard(
    side: BattleSideId,
    hazard: 'stealth-rock' | 'spikes' | 'toxic-spikes' | 'sticky-web',
  ): boolean;
  clearHazards(side: BattleSideId): void;
  addScreen(
    side: BattleSideId,
    screen: 'reflect' | 'light-screen' | 'aurora-veil',
    turns?: number,
  ): boolean;
  removeScreen(
    side: BattleSideId,
    screen: 'reflect' | 'light-screen' | 'aurora-veil',
  ): boolean;
  setWeather(weather: 'sun' | 'rain' | 'sandstorm' | 'snow', turns?: number): void;
  setTerrain(
    terrain: 'electric' | 'grassy' | 'misty' | 'psychic',
    turns?: number,
  ): void;
  setTrickRoom(turns?: number): void;
  addSideEffect(
    side: BattleSideId,
    effect: {
      id: string;
      handlerId: string;
      handlerKind?: HandlerKind;
      turnsRemaining: number;
      data?: number;
      sourceSide?: BattleSideId;
      sourceInstanceId?: string;
    },
  ): void;
  removeSideEffect(side: BattleSideId, id: string): boolean;

  requestSelfSwitch(
    side: BattleSideId,
    options?: {
      transfer?: boolean;
      /** Restricts a transfer to these volatile ids, without stat stages. */
      transferVolatileIds?: readonly string[];
    },
  ): void;
  forceTargetSwitch(): void;
  /**
   * Requests that `side` leave the field. During a move this becomes the
   * move's self-switch or forced-target-switch; after residual damage it is
   * resolved at the next turn boundary.
   */
  requestSwitchOut(side: BattleSideId): void;
  suppressTargetAbility(): void;

  /** Locks the active combatant into a multi-turn move for future turns. */
  setMoveLock(moveId: string, turnsRemaining: number): void;
  /** Ends a multi-turn move lock early. */
  clearMoveLock(): void;
  /** Runs the secondary-effect gates and rolls `chance` percent. */
  trySecondary(
    chance: number,
    options?: { selfTargeted?: boolean },
  ): boolean;
  /** Effective priority for a side's move, including all modifiers. */
  movePriority(side: BattleSideId, moveId: string): number;
  /**
   * Resolves a delayed move hit as if sourced by a specific combatant,
   * without PP, move-use narration, accuracy, or immunity checks.
   */
  resolveDelayedMoveDamage(
    sourceSide: BattleSideId,
    sourceInstanceId: string,
    targetSide: BattleSideId,
    moveId: string,
  ): MoveDamageResult | null;

  activateAbility(side: BattleSideId, message: string): void;
  activateItem(side: BattleSideId, message: string): void;
  /**
   * Re-runs the side's current ability switch-in behavior after that ability
   * was copied or swapped (Trace, Wandering Spirit).
   */
  refreshAbility(side: BattleSideId): void;
  grounded(side: BattleSideId): boolean;
  /**
   * Rolls the current move's accuracy again through the engine's normal
   * accuracy pipeline. Multi-accuracy moves (Triple Kick, Triple Axel,
   * Population Bomb) use it for every hit after the first.
   */
  rollAccuracy(): boolean;
  /**
   * Field weather that currently has mechanical effect. Air Lock and Cloud
   * Nine suppress it without clearing the weather or stopping its duration.
   */
  effectiveWeather(): BattleWeather | null;
  /**
   * Field weather as it applies to one side's active combatant. Accuracy
   * modifiers such as Thunder read the target's side, where Utility Umbrella
   * can ignore sun and rain.
   */
  effectiveWeatherForSide(side: BattleSideId): BattleWeather | null;
  typeEffectiveness(moveType: TypeId, targetSide: BattleSideId): number;
  effectiveSpeed(side: BattleSideId): number;
  /** Weight after ability and item modifiers such as Heavy Metal. */
  effectiveWeight(side: BattleSideId): number;
  /** True when the active combatant has this ability and it is not suppressed. */
  hasAbility(side: BattleSideId, abilityId: string): boolean;
}
