import type {
  ItemRecord,
  MoveCategory,
  MoveRecord,
  SpeciesRecord,
  TypeId,
} from '../../content';
import type {
  BattleCatchContext,
  BattleOutcomeKind,
  BattleSideId,
  BattleStatKey,
  BattleStatusId,
  BattleWeather,
  Combatant,
  DamageSource,
  HealSource,
  VolatileCondition,
} from '../types';
import type {
  BallCatchResolution,
  CatchPlayerFacts,
  CatchTargetFacts,
} from '../catch';

export const BATTLE_HOOK_NAMES = [
  'switch-in',
  'switch-out',
  'turn-start',
  'turn-end',
  'volatile-turn-end',
  'move-start',
  'check-opponent-move',
  'move-effect',
  'move-end',
  'move-observed',
  'check-move-choice',
  'check-ability-change',
  'check-take-item',
  'modify-damage',
  'modify-heal',
  'modify-trap-damage',
  'modify-accuracy',
  'modify-crit',
  'modify-speed',
  'modify-weight',
  'modify-priority',
  'move-immunity',
  'before-damage',
  'after-damage',
  'check-status',
  'check-status-immunity',
  'check-type-immunity',
  'check-heal',
  'after-status',
  'check-volatile',
  'stat-stage',
  'after-stat-stage',
  'after-stat-stage-observed',
  'modify-multi-hit',
  'modify-secondary-chance',
  'block-secondary',
  'modify-field-duration',
  'field-set',
  'check-grounded',
  'check-weather',
  'check-entry-hazard',
  'faint',
  'ball-throw',
  'ball-catch',
  'ball-fail',
  'check-item-use',
  'use-item',
  'side-effect-start',
  'side-effect-end',
  'check-run',
  'check-trap',
  'after-item-consumed',
  'check-item',
  'flinch',
  'after-faint',
  'after-status-observed',
  'after-any-faint',
  'check-drag-out',
  'after-battle',
] as const;
export type BattleHookName = (typeof BATTLE_HOOK_NAMES)[number];

export interface MoveModifiers {
  power: number | null;
  accuracy: number | null;
  type: TypeId;
  category: MoveCategory;
  /** True when the move makes contact after ability/item modifications. */
  contact: boolean;
  priority: number;
  critStage: number;
  ignoreAccuracy: boolean;
  ignoreTypeImmunity: boolean;
  /** Bypass Substitute and the target-side blocking that comes with it. */
  ignoreSubstitute: boolean;
  /** Status moves ignore type immunity by default; set to respect it. */
  respectTypeImmunity: boolean;
  /** Override which defensive stat the damage formula reads. */
  defensiveStat: 'def' | 'spd' | null;
  ignoreScreens: boolean;
  /** Ignore the attacker's stat stages (including accuracy) for this move. */
  ignoreAttackerStages: boolean;
  /** Ignore the defender's stat stages (including evasion) for this move. */
  ignoreDefenderStages: boolean;
  /** Ignore only the defender's evasion stages for this move. */
  ignoreDefenderEvasion: boolean;
  /** Unseen Fist: contact moves bypass Protect-style protection. */
  ignoreProtect: boolean;
  /** True when the move keeps its original target despite redirection. */
  tracksTarget: boolean;
  /** PP the move costs; Pressure raises this from 1 to 2. */
  ppCost: number;
  fail: boolean;
  failMessage?: string;
}

export interface MoveExecutionFlags {
  /** Mold Breaker and similar effects suppress the target's ability. */
  suppressTargetAbility: boolean;
  /** Handler asked for a self-switch after this move (Baton Pass, ...). */
  selfSwitchRequested: boolean;
  /** Self-switch carries stat stages and volatiles to the replacement. */
  selfSwitchTransfer: boolean;
  /** When set, a self-switch transfer copies only these volatiles. */
  selfSwitchVolatileIds: readonly string[] | null;
  /** Handler asked to force the target out after this move. */
  forceTargetSwitch: boolean;
  /** A target-side effect forces this move's user out after the move (Red Card). */
  forceUserSwitch: boolean;
  /** Power Herb skipped this charge move's charge turn; consume it at move end. */
  chargeSkipped: boolean;
  /** True when the engine is continuing a locked multi-turn move. */
  continued: boolean;
  /** A move-start hook blocked the move before PP was spent. */
  preventMove: boolean;
  /** The move faints its user once it has resolved, even on a miss/immunity. */
  selfDestruct: boolean;
  /** The move can be used while the user is asleep (Snore, Sleep Talk). */
  sleepUsable: boolean;
  /** The move resolved as a failure; feeds Stomping Tantrum/Temper Flare. */
  failed: boolean;
  /** Skip the accuracy/immunity gate (two-turn charge setup). */
  skipImmunity: boolean;
  /** Suppress secondary effects (Sheer Force and similar). */
  suppressSecondary: boolean;
  /** True when the move has a secondary effect (set by the engine/move). */
  hasSecondary: boolean;
  /** True when the move failed its accuracy/evasion check. */
  missed: boolean;
  /** The move called another move, which owns the battle's last-move fact. */
  calledOtherMove: boolean;
  /** Aura Break reverses any aura bonus for this move. */
  auraBroken: boolean;
  /** Infiltrator: the move bypasses Substitute and side protection. */
  infiltrates: boolean;
}

export function createMoveExecutionFlags(): MoveExecutionFlags {
  return {
    suppressTargetAbility: false,
    selfSwitchRequested: false,
    selfSwitchTransfer: false,
    selfSwitchVolatileIds: null,
    forceTargetSwitch: false,
    forceUserSwitch: false,
    chargeSkipped: false,
    continued: false,
    preventMove: false,
    selfDestruct: false,
    sleepUsable: false,
    failed: false,
    skipImmunity: false,
    suppressSecondary: false,
    hasSecondary: false,
    missed: false,
    calledOtherMove: false,
    auraBroken: false,
    infiltrates: false,
  };
}

export interface ActiveMoveContext {
  side: BattleSideId;
  targetSide: BattleSideId;
  move: MoveRecord;
  modifiers: MoveModifiers;
  flags: MoveExecutionFlags;
  hitIndex: number;
  hitsPlanned: number;
  /** True once accuracy and immunity checks pass. */
  hit: boolean;
  /** True when the opposing active Substitute absorbed this move. */
  hitSubstitute: boolean;
  /** True when this execution intercepted the target's switch. */
  interceptSwitch: boolean;
  /** Total HP actually lost to this move so far. */
  damageDealt: number;
  /** True when the critical-hit roll succeeded for the current hit. */
  critical: boolean;
  /**
   * Effective type multiplier after move and item modifiers (0 for an
   * immunity, above 1 for a super-effective hit). Recorded once the damage
   * is computed, so after-damage handlers such as Weakness Policy can read
   * the hit's final effectiveness.
   */
  effectiveness?: number;
}

export interface MoveHookBase {
  readonly side: BattleSideId;
  readonly targetSide: BattleSideId;
  readonly move: MoveRecord;
  readonly current: ActiveMoveContext;
}

export interface SwitchInHookEvent {
  readonly hook: 'switch-in';
  readonly side: BattleSideId;
  readonly combatant: Combatant;
}

export interface SwitchOutHookEvent {
  readonly hook: 'switch-out';
  readonly side: BattleSideId;
  readonly combatant: Combatant;
}

export interface TurnStartHookEvent {
  readonly hook: 'turn-start';
  readonly turn: number;
}

export interface TurnEndHookEvent {
  readonly hook: 'turn-end';
  readonly turn: number;
}

export interface MoveStartHookEvent extends MoveHookBase {
  readonly hook: 'move-start';
  readonly modifiers: MoveModifiers;
  readonly flags: MoveExecutionFlags;
}

/**
 * Defender-side reaction to an incoming move, dispatched on the target's
 * volatiles before the move resolves. Imprison uses it to forbid moves the
 * opponent's Imprison user knows; setting `flags.preventMove` aborts the move
 * before PP is spent.
 */
export interface CheckOpponentMoveHookEvent extends MoveHookBase {
  readonly hook: 'check-opponent-move';
  readonly modifiers: MoveModifiers;
  readonly flags: MoveExecutionFlags;
}

export interface MoveEffectHookEvent extends MoveHookBase {
  readonly hook: 'move-effect';
  readonly modifiers: MoveModifiers;
  readonly flags: MoveExecutionFlags;
}

export interface MoveEndHookEvent extends MoveHookBase {
  readonly hook: 'move-end';
  readonly modifiers: MoveModifiers;
  readonly flags: MoveExecutionFlags;
}

export interface MoveObservedHookEvent {
  readonly hook: 'move-observed';
  readonly side: BattleSideId;
  readonly targetSide: BattleSideId;
  readonly move: MoveRecord;
  readonly current: ActiveMoveContext;
  readonly flags: MoveExecutionFlags;
}

/**
 * Mutable damage inputs after the engine's base computation and before the
 * 85-100% roll. Handlers adjust power/attack/defense or any multiplier.
 * `randomPercent` is deliberately not exposed; AI and handlers cannot read or
 * steer the roll.
 */
export interface DamageModifierState {
  power: number;
  attack: number;
  defense: number;
  stab: number;
  typeEffectiveness: number;
  weather: number;
  terrain: number;
  burnApplies: boolean;
  screen: number;
  finalMultiplier: number;
  critical: boolean;
  /** An aura ability has already applied its power modifier to this damage. */
  auraApplied: boolean;
}

export interface ModifyDamageHookEvent extends MoveHookBase {
  readonly hook: 'modify-damage';
  readonly flags: MoveExecutionFlags;
  readonly critical: boolean;
  readonly attacker: Combatant;
  readonly defender: Combatant;
  readonly damage: DamageModifierState;
}

/**
 * Selection-time veto for a move the active combatant is trying to use.
 * Item handlers (Choice items, Assault Vest) block illegal selections before
 * the turn starts, so no PP is spent and the action is rejected.
 */
export interface CheckMoveChoiceHookEvent {
  readonly hook: 'check-move-choice';
  readonly side: BattleSideId;
  readonly moveId: string;
  readonly move: MoveRecord;
  blocked: boolean;
}

/**
 * An ability change or suppression of the holder's ability. Ability Shield
 * sets `blocked`; a change is blocked before the ability is rewritten, and
 * suppression (Mold Breaker and similar) is blocked before the ability stops
 * resolving.
 */
export interface CheckAbilityChangeHookEvent {
  readonly hook: 'check-ability-change';
  readonly side: BattleSideId;
  readonly abilityId: string;
  readonly mode: 'change' | 'suppress';
  blocked: boolean;
}

/**
 * Another combatant is about to take the holder's item. Items with an
 * `onTakeItem` restriction (Adamant Crystal, Memories, Drives) set `blocked`.
 */
export interface CheckTakeItemHookEvent {
  readonly hook: 'check-take-item';
  readonly side: BattleSideId;
  readonly holderSide: BattleSideId;
  readonly sourceSide: BattleSideId;
  readonly itemId: string;
  blocked: boolean;
}

/**
 * A heal about to be applied. `effectId` names the healing effect (`drain`,
 * `leechseed`, `aquaring`, `strengthsap`, ...) so Big Root can modify only
 * the heals its Showdown oracle lists.
 */
export interface ModifyHealHookEvent {
  readonly hook: 'modify-heal';
  readonly side: BattleSideId;
  readonly target: Combatant;
  readonly source: HealSource;
  readonly effectId: string;
  amount: number;
}

/**
 * A partial-trapping residual tick. The event runs on the side of the move's
 * user (the side that can hold Binding Band).
 */
export interface ModifyTrapDamageHookEvent {
  readonly hook: 'modify-trap-damage';
  readonly side: BattleSideId;
  readonly targetSide: BattleSideId;
  readonly target: Combatant;
  amount: number;
}

export interface ModifyAccuracyHookEvent extends MoveHookBase {
  readonly hook: 'modify-accuracy';
  readonly flags: MoveExecutionFlags;
  accuracy: number;
  readonly attacker: Combatant;
  readonly defender: Combatant;
}

export interface ModifyCritHookEvent extends MoveHookBase {
  readonly hook: 'modify-crit';
  readonly flags: MoveExecutionFlags;
  critStage: number;
  readonly attacker: Combatant;
  readonly defender: Combatant;
  blocked: boolean;
}

export interface ModifySpeedHookEvent {
  readonly hook: 'modify-speed';
  readonly side: BattleSideId;
  readonly combatant: Combatant;
  readonly inTrickRoom: boolean;
  speed: number;
}

/**
 * Weight as read by weight-based moves (Grass Knot, Low Kick, ...). Handlers
 * such as Light Metal modify it without rewiring the combatant's base weight,
 * so Autotomize and switching keep their own accounting.
 */
export interface ModifyWeightHookEvent {
  readonly hook: 'modify-weight';
  readonly side: BattleSideId;
  readonly combatant: Combatant;
  weightKg: number;
}

export interface ModifyPriorityHookEvent {
  readonly hook: 'modify-priority';
  readonly side: BattleSideId;
  readonly move: MoveRecord;
  readonly attacker: Combatant;
  priority: number;
}

export interface MoveImmunityHookEvent extends MoveHookBase {
  readonly hook: 'move-immunity';
  readonly flags: MoveExecutionFlags;
  immune: boolean;
  silent: boolean;
  message?: string;
  /** Repair the outcome into a missed attack with `message`. */
  miss?: boolean;
}

export interface BeforeDamageHookEvent {
  readonly hook: 'before-damage';
  readonly side: BattleSideId;
  readonly sourceSide?: BattleSideId;
  readonly move?: MoveRecord;
  readonly source: DamageSource;
  readonly current?: ActiveMoveContext;
  readonly target: Combatant;
  amount: number;
  readonly remainingHp: number;
  readonly maxHp: number;
  preventFaint: boolean;
}

export interface AfterDamageHookEvent {
  readonly hook: 'after-damage';
  readonly side: BattleSideId;
  readonly sourceSide?: BattleSideId;
  readonly move?: MoveRecord;
  readonly source: DamageSource;
  readonly current?: ActiveMoveContext;
  readonly target: Combatant;
  readonly amount: number;
  readonly remainingHp: number;
  readonly maxHp: number;
}

export interface CheckStatusHookEvent {
  readonly hook: 'check-status';
  readonly side: BattleSideId;
  readonly sourceSide?: BattleSideId;
  readonly sourceMoveId?: string;
  readonly status: BattleStatusId;
  readonly target: Combatant;
  blocked: boolean;
  message?: string;
}

/**
 * Source-side check that may bypass the target's type immunity to a status.
 * Corrosion uses it to poison Steel and Poison types.
 */
export interface CheckStatusImmunityHookEvent {
  readonly hook: 'check-status-immunity';
  /** Side of the target whose type would block the status. */
  readonly side: BattleSideId;
  /** Side applying the status. */
  readonly sourceSide: BattleSideId;
  readonly status: BattleStatusId;
  readonly target: Combatant;
  ignored: boolean;
}

export interface AfterStatusHookEvent {
  readonly hook: 'after-status';
  readonly side: BattleSideId;
  readonly sourceSide?: BattleSideId;
  readonly status: BattleStatusId;
  readonly target: Combatant;
}

/**
 * The inflicting side's view of a status condition just applied to the
 * opposing combatant. Poison Puppeteer reads it to confuse a target poisoned
 * by one of its moves; it is separate from `after-status`, which stays on the
 * combatant that received the status.
 */
export interface AfterStatusObservedHookEvent {
  readonly hook: 'after-status-observed';
  /** Side whose ability is observing (the status's source). */
  readonly side: BattleSideId;
  /** Side whose combatant received the status. */
  readonly targetSide: BattleSideId;
  readonly status: BattleStatusId;
  readonly target: Combatant;
  /** Move that applied the status, when a move is resolving. */
  readonly sourceMoveId?: string;
}

/**
 * Target-side check on whether the holder's type chart makes it immune to an
 * incoming move. Ring Target clears the type-based immunity (`onNegateImmunity:
 * false`); other immunities (abilities, items, volatiles) still resolve through
 * the later `move-immunity` hooks.
 */
export interface CheckTypeImmunityHookEvent {
  readonly hook: 'check-type-immunity';
  /** Side of the target whose type immunity may be negated. */
  readonly side: BattleSideId;
  /** Side using the move. */
  readonly sourceSide: BattleSideId;
  readonly move: MoveRecord;
  readonly target: Combatant;
  immune: boolean;
}

/**
 * Target-side gate on HP recovery. Heal Block and similar effects block all
 * healing for the active combatant while they last.
 */
export interface CheckHealHookEvent {
  readonly hook: 'check-heal';
  readonly side: BattleSideId;
  readonly target: Combatant;
  readonly amount: number;
  readonly source: HealSource;
  blocked: boolean;
}

export interface CheckVolatileHookEvent {
  readonly hook: 'check-volatile';
  readonly side: BattleSideId;
  readonly target: Combatant;
  readonly volatile: VolatileCondition;
  blocked: boolean;
}

export interface StatStageHookEvent {
  readonly hook: 'stat-stage';
  readonly side: BattleSideId;
  readonly sourceSide?: BattleSideId;
  /** Stable id of the causing effect, e.g. `intimidate`. */
  readonly effectId?: string;
  readonly target: Combatant;
  readonly boosts: Partial<Record<BattleStatKey, number>>;
  blocked: boolean;
}

export interface AfterStatStageHookEvent {
  readonly hook: 'after-stat-stage';
  readonly side: BattleSideId;
  readonly sourceSide?: BattleSideId;
  readonly target: Combatant;
  readonly stat: BattleStatKey;
  readonly delta: number;
  readonly stage: number;
}

/**
 * The opposing side's view of a stat-stage change after it has been applied.
 * Opportunist copies the foe's positive boosts through it; it is separate from
 * `after-stat-stage`, which stays on the combatant whose stage changed.
 */
export interface AfterStatStageObservedHookEvent {
  readonly hook: 'after-stat-stage-observed';
  /** Side whose ability is observing (the opposite of `targetSide`). */
  readonly side: BattleSideId;
  /** Side whose combatant's stat stage changed. */
  readonly targetSide: BattleSideId;
  readonly target: Combatant;
  readonly stat: BattleStatKey;
  readonly delta: number;
  readonly stage: number;
  /** Stable id of the causing effect, when known. */
  readonly effectId?: string;
}

export interface ModifyMultiHitHookEvent extends MoveHookBase {
  readonly hook: 'modify-multi-hit';
  readonly flags: MoveExecutionFlags;
  hits: number;
}

export interface ModifySecondaryChanceHookEvent extends MoveHookBase {
  readonly hook: 'modify-secondary-chance';
  readonly flags: MoveExecutionFlags;
  chance: number;
}

export interface BlockSecondaryHookEvent extends MoveHookBase {
  readonly hook: 'block-secondary';
  readonly flags: MoveExecutionFlags;
  /** The secondary effect targets the move's user, not the opponent. */
  readonly selfTargeted: boolean;
  blocked: boolean;
}

export interface ModifyFieldDurationHookEvent {
  readonly hook: 'modify-field-duration';
  readonly side: BattleSideId;
  readonly field: 'weather' | 'terrain' | 'screen';
  readonly id: string;
  turns: number;
}

export interface CheckGroundedHookEvent {
  readonly hook: 'check-grounded';
  readonly side: BattleSideId;
  readonly combatant: Combatant;
  grounded: boolean;
}

/**
 * Whether the active combatant ignores the current field weather. Utility
 * Umbrella uses it to make its holder ignore sun and rain (Showdown's
 * `Pokemon.effectiveWeather`) without clearing or shortening the weather.
 */
export interface CheckWeatherHookEvent {
  readonly hook: 'check-weather';
  readonly side: BattleSideId;
  readonly weather: BattleWeather;
  ignored: boolean;
}

/**
 * Entry-hazard immunity check before any entry hazard applies on switch-in.
 * Heavy-Duty Boots is the canonical item; an ability or volatile may also
 * claim immunity through this hook.
 */
export interface CheckEntryHazardHookEvent {
  readonly hook: 'check-entry-hazard';
  readonly side: BattleSideId;
  readonly combatant: Combatant;
  immune: boolean;
}

/**
 * Notification that weather or terrain was set. Both sides receive it after
 * the field state changes, so setters and non-setters alike can react (Grassy
 * Seed and the other seeds use the terrain notification).
 */
export interface FieldSetHookEvent {
  readonly hook: 'field-set';
  readonly side: BattleSideId;
  readonly field: 'weather' | 'terrain' | 'trick-room';
  readonly id: string;
}

export interface FaintHookEvent {
  readonly hook: 'faint';
  readonly side: BattleSideId;
  readonly combatant: Combatant;
  /** The damage instance that caused the faint. */
  readonly source: DamageSource;
  readonly sourceSide?: BattleSideId;
  readonly move?: MoveRecord;
  /** Actual HP lost to the fatal damage instance. */
  readonly amount: number;
}

/**
 * Runs on the defeating side's active handlers after a foe faints to damage
 * from that side. Beast Boost, Chilling Neigh, and Moxie-style abilities read
 * it; `source` distinguishes a move KO from recoil or self-effects.
 */
export interface AfterFaintHookEvent {
  readonly hook: 'after-faint';
  /** Side whose combatant fainted. */
  readonly side: BattleSideId;
  readonly sourceSide: BattleSideId;
  readonly target: Combatant;
  readonly source: DamageSource;
  readonly move?: MoveRecord;
}

/**
 * Runs on every surviving side after any active combatant faints, whatever
 * the cause. Soul-Heart reads it; `after-faint` remains the source-side
 * trigger used by Moxie-style abilities.
 */
export interface AfterAnyFaintHookEvent {
  readonly hook: 'after-any-faint';
  /** Side whose combatant fainted. */
  readonly side: BattleSideId;
  readonly target: Combatant;
  readonly source: DamageSource;
  readonly sourceSide?: BattleSideId;
  readonly move?: MoveRecord;
  /** Actual HP lost to the fatal damage instance. */
  readonly amount: number;
}

/**
 * Checks whether the holder can be forced out (Roar, Dragon Tail, Red Card,
 * Emergency Exit-style effects). Guard Dog and Suction Cups block it.
 */
export interface CheckDragOutHookEvent {
  readonly hook: 'check-drag-out';
  readonly side: BattleSideId;
  readonly combatant: Combatant;
  blocked: boolean;
}

/**
 * Runs for every usable party member when the battle outcome is settled, so
 * out-of-battle abilities such as Honey Gather can resolve.
 */
export interface AfterBattleHookEvent {
  readonly hook: 'after-battle';
  readonly side: BattleSideId;
  readonly combatant: Combatant;
  readonly partyIndex: number;
  readonly outcome: BattleOutcomeKind;
}

export interface BallThrowHookEvent {
  readonly hook: 'ball-throw';
  readonly side: BattleSideId;
  readonly targetSide: BattleSideId;
  readonly ballId: string;
  readonly ballName: string;
  readonly target: Combatant;
}

export interface BallCatchHookEvent {
  readonly hook: 'ball-catch';
  readonly side: BattleSideId;
  readonly targetSide: BattleSideId;
  readonly ballId: string;
  readonly ballName: string;
  readonly target: Combatant;
  readonly caught: boolean;
  readonly critical: boolean;
  readonly shakes: number;
}

export interface BallFailHookEvent {
  readonly hook: 'ball-fail';
  readonly side: BattleSideId;
  readonly targetSide: BattleSideId;
  readonly ballId: string;
  readonly ballName: string;
  readonly target: Combatant;
  readonly caught: boolean;
  readonly critical: boolean;
  readonly shakes: number;
}

/**
 * Ball catch-modifier hook. Unlike the engine's trigger-point hooks, this
 * runs during catch resolution before any shake roll, with the attempt facts
 * instead of a mutable battle context or RNG. A ball handler declares it as
 * `ballModifier` on the implementation and writes the resolution; a missing
 * hook leaves the neutral 1× resolution, so it can never invent a bonus.
 */
export interface BallModifierHookEvent {
  readonly hook: 'ball-modifier';
  readonly ball: ItemRecord;
  readonly species: SpeciesRecord;
  readonly target: CatchTargetFacts;
  readonly player: CatchPlayerFacts;
  readonly turnsPassed: number;
  readonly context: BattleCatchContext;
  readonly targetEvolvesByMoonStone: boolean;
  readonly resolution: BallCatchResolution;
}

export interface UseItemHookEvent {
  readonly hook: 'use-item';
  readonly side: BattleSideId;
  readonly itemId: string;
  readonly itemName: string;
  readonly targetPartyIndex?: number;
}

/**
 * Pre-turn check for a Battle Bag item. The engine rejects the action before
 * a turn starts when the handler reports no effect, so the item and turn are
 * not consumed (full-HP Potion, wrong-status heal, maxed X item, active Guard
 * Spec, already-pumped Dire Hit).
 */
export interface CheckItemUseHookEvent {
  readonly hook: 'check-item-use';
  readonly side: BattleSideId;
  readonly itemId: string;
  readonly itemName: string;
  readonly targetPartyIndex?: number;
  usable: boolean;
}

export interface SideEffectEndHookEvent {
  readonly hook: 'side-effect-end';
  readonly side: BattleSideId;
  readonly effectId: string;
  readonly handlerId: string;
  readonly sourceSide?: BattleSideId;
  readonly sourceInstanceId?: string;
  readonly data?: number;
}

/**
 * Notification that a side-condition effect (Tailwind, ...) just started on a
 * side. Wind Power and Wind Rider read it; the side effect still belongs to
 * its owner and expires through `side-effect-end`.
 */
export interface SideEffectStartHookEvent {
  readonly hook: 'side-effect-start';
  readonly side: BattleSideId;
  readonly effectId: string;
  readonly handlerId: string;
  readonly sourceSide?: BattleSideId;
  readonly sourceInstanceId?: string;
  readonly data?: number;
}

export interface CheckRunHookEvent {
  readonly hook: 'check-run';
  readonly side: BattleSideId;
  readonly combatant: Combatant;
  success: boolean;
}

/**
 * Asks the opposing active ability whether the switching or fleeing side is
 * trapped. Arena Trap, Shadow Tag, and Magnet Pull use it.
 */
export interface CheckTrapHookEvent {
  readonly hook: 'check-trap';
  /** Side attempting to switch out or flee. */
  readonly side: BattleSideId;
  readonly combatant: Combatant;
  readonly fleeing: boolean;
  trapped: boolean;
}

export interface AfterItemConsumedHookEvent {
  readonly hook: 'after-item-consumed';
  readonly side: BattleSideId;
  readonly itemId: string;
  readonly target: Combatant;
}

export interface CheckItemHookEvent {
  readonly hook: 'check-item';
  /** Side whose ability is being asked (the holder or its opponent). */
  readonly side: BattleSideId;
  /** Side that holds the item whose effect would run. */
  readonly holderSide: BattleSideId;
  readonly itemId: string;
  suppressed: boolean;
  /** True when the item ignores Klutz (Ability Shield). */
  readonly ignoreKlutz: boolean;
}

export interface FlinchHookEvent {
  readonly hook: 'flinch';
  readonly side: BattleSideId;
  readonly combatant: Combatant;
}

export interface VolatileExpiryHookEvent {
  readonly hook: 'volatile-turn-end';
  readonly side: BattleSideId;
  readonly volatile: VolatileCondition;
}

export type BattleHookEvent =
  | SwitchInHookEvent
  | SwitchOutHookEvent
  | TurnStartHookEvent
  | TurnEndHookEvent
  | VolatileExpiryHookEvent
  | MoveStartHookEvent
  | CheckOpponentMoveHookEvent
  | MoveEffectHookEvent
  | MoveEndHookEvent
  | MoveObservedHookEvent
  | CheckMoveChoiceHookEvent
  | CheckAbilityChangeHookEvent
  | CheckTakeItemHookEvent
  | ModifyDamageHookEvent
  | ModifyHealHookEvent
  | ModifyTrapDamageHookEvent
  | ModifyAccuracyHookEvent
  | ModifyCritHookEvent
  | ModifySpeedHookEvent
  | ModifyWeightHookEvent
  | ModifyPriorityHookEvent
  | MoveImmunityHookEvent
  | BeforeDamageHookEvent
  | AfterDamageHookEvent
  | CheckStatusHookEvent
  | CheckStatusImmunityHookEvent
  | CheckTypeImmunityHookEvent
  | CheckHealHookEvent
  | AfterStatusHookEvent
  | CheckVolatileHookEvent
  | StatStageHookEvent
  | AfterStatStageHookEvent
  | AfterStatStageObservedHookEvent
  | ModifyMultiHitHookEvent
  | ModifySecondaryChanceHookEvent
  | BlockSecondaryHookEvent
  | ModifyFieldDurationHookEvent
  | FieldSetHookEvent
  | CheckGroundedHookEvent
  | CheckWeatherHookEvent
  | CheckEntryHazardHookEvent
  | FaintHookEvent
  | BallThrowHookEvent
  | BallCatchHookEvent
  | BallFailHookEvent
  | CheckItemUseHookEvent
  | UseItemHookEvent
  | SideEffectEndHookEvent
  | CheckRunHookEvent
  | CheckTrapHookEvent
  | AfterItemConsumedHookEvent
  | CheckItemHookEvent
  | FlinchHookEvent
  | AfterFaintHookEvent
  | SideEffectStartHookEvent
  | AfterStatusObservedHookEvent
  | AfterAnyFaintHookEvent
  | CheckDragOutHookEvent
  | AfterBattleHookEvent;

export type HookEventFor<K extends BattleHookName> = Extract<
  BattleHookEvent,
  { hook: K }
>;
