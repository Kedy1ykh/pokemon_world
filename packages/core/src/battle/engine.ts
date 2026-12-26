import {
  type FormRuntimeRecord,
  type HandlerKind,
  type MoveSecondary,
  type MoveRecord,
  type TypeId,
} from '../content';
import { moveAccuracyChance } from './accuracy';
import { CANNOT_BE_SUPPRESSED_ABILITY_IDS } from './ability-suppression';
import { chooseOpponentChoice } from './ai';
import {
  resolveCatchAttempt,
  type CatchAttemptInput,
} from './catch';
import type { BattleContent } from './content';
import {
  burnDamageMultiplier,
  calculateDamage,
  criticalHitThreshold,
  screenDamageMultiplier,
  stabMultiplier,
  terrainDamageMultiplier,
  typeEffectiveness,
  weatherDamageMultiplier,
  weatherDefenseMultiplier,
} from './damage';
import { formFactsForGender, isReachableBattleForm } from './forms';
import {
  BATTLE_HANDLER_REGISTRY,
  createMoveExecutionFlags,
  runHandlerHook,
  type ActiveMoveContext,
  type BattleHandlerContext,
  type BattleHandlerImplementation,
  type BattleHandlerRegistry,
  type BattleHookEvent,
  type BattleHookName,
  type DamageModifierState,
  type ModifyAccuracyHookEvent,
  type ModifyCritHookEvent,
  type ModifyDamageHookEvent,
  type MoveDamageResult,
  type MoveModifiers,
  type MoveStartHookEvent,
} from './handlers';
import type {
  AfterDamageHookEvent,
  AfterAnyFaintHookEvent,
  AfterFaintHookEvent,
  AfterBattleHookEvent,
  AfterItemConsumedHookEvent,
  AfterStatStageHookEvent,
  AfterStatStageObservedHookEvent,
  AfterStatusHookEvent,
  AfterStatusObservedHookEvent,
  BeforeDamageHookEvent,
  BlockSecondaryHookEvent,
  CheckAbilityChangeHookEvent,
  CheckDragOutHookEvent,
  CheckEntryHazardHookEvent,
  CheckGroundedHookEvent,
  CheckHealHookEvent,
  CheckItemUseHookEvent,
  CheckItemHookEvent,
  CheckMoveChoiceHookEvent,
  CheckOpponentMoveHookEvent,
  CheckTakeItemHookEvent,
  CheckRunHookEvent,
  CheckStatusHookEvent,
  CheckStatusImmunityHookEvent,
  CheckTypeImmunityHookEvent,
  CheckTrapHookEvent,
  CheckVolatileHookEvent,
  CheckWeatherHookEvent,
  FaintHookEvent,
  FieldSetHookEvent,
  FlinchHookEvent,
  ModifyHealHookEvent,
  ModifyFieldDurationHookEvent,
  ModifyMultiHitHookEvent,
  ModifyPriorityHookEvent,
  ModifySecondaryChanceHookEvent,
  ModifySpeedHookEvent,
  ModifyWeightHookEvent,
  ModifyTrapDamageHookEvent,
  MoveEffectHookEvent,
  MoveImmunityHookEvent,
  SideEffectStartHookEvent,
  StatStageHookEvent,
  UseItemHookEvent,
  VolatileExpiryHookEvent,
} from './handlers/hooks';
import {
  HAZARD_IDS,
  emptyHazards,
  hazardClearedMessage,
  hazardSetMessage,
  hazardsAtMaximum,
  spikesDamage,
  stealthRockDamage,
  stickyWebSpeedDrop,
  toxicSpikesStatus,
} from './hazards';
import {
  DEFAULT_SCREEN_TURNS,
  emptyScreens,
  screenEndMessage,
  screenSetMessage,
} from './screens';
import {
  STRUGGLE_MOVE_ID,
  moveIsDamaging,
  moveTargetsOpponentActive,
  moveTargetsSelf,
} from './move-utils';
import type { BattleRng } from './rng';
import {
  cloneBattleState,
  getActiveCombatant,
  getSideState,
  hasUsablePokemon,
  isCombatantUsable,
  otherSide,
  usableBenchIndexes,
} from './state';
import { calculateCombatantStats } from './stats';
import {
  BATTLE_STAT_KEYS,
  applyStageDelta,
  clampStage,
  emptyStatStages,
  statStageMessage,
  statStageMultiplier,
} from './stages';
import {
  CONFUSION_POWER,
  CONFUSION_SELF_HIT_CHANCE,
  FREEZE_THAW_CHANCE,
  PARALYSIS_SKIP_CHANCE,
  nextToxicCounter,
  sleepTurnsFromRoll,
  statusAppliedMessage,
  statusBlockedByType,
  statusCuredMessage,
  statusResidualDamage,
} from './status';
import { STRUGGLE_MOVE } from './struggle';
import {
  DEFAULT_TERRAIN_TURNS,
  TERRAIN_END_MESSAGES,
  TERRAIN_SET_MESSAGES,
  isTypeGrounded,
  terrainBlocksPriority,
  terrainGrassHeal,
  terrainMovePowerMultiplier,
  terrainPreventsStatus,
} from './terrain';
import {
  DEFAULT_WEATHER_TURNS,
  WEATHER_END_MESSAGES,
  WEATHER_SET_MESSAGES,
  weatherPreventsFreeze,
  weatherResidualDamage,
} from './weather';
import {
  orderTurnEntries,
  turnActionGroup,
  type TurnOrderEntry,
} from './turn-order';
import {
  BATTLE_STATE_SCHEMA_VERSION,
  type BattleAction,
  type BattleActionOptions,
  type BattleChoice,
  type BattleDiagnostic,
  type BattleEvent,
  type BattleInit,
  type BattleOutcome,
  type BattleOutcomeKind,
  type BattleSideId,
  type BattleSideInit,
  type BattleSideState,
  type BattleState,
  type BattleStatKey,
  type BattleStatusId,
  type BattleWeather,
  type BattleTurnChoices,
  type Combatant,
  type DamageSource,
  type TrainerKind,
  type VolatileCondition,
} from './types';
import type {
  HandlerCureOptions,
  HandlerDamageOptions,
  HandlerHealOptions,
  HandlerStageOptions,
  HandlerStatusOptions,
} from './handlers';

// ---------------------------------------------------------------------------
// Init helpers
// ---------------------------------------------------------------------------

function buildCombatant(
  init: BattleSideInit['party'][number],
  content: BattleContent,
  rng: BattleRng,
): Combatant {
  const species = content.species[init.speciesId];
  if (species === undefined) {
    throw new Error(`Unknown species "${init.speciesId}".`);
  }
  const formKey = init.formKey ?? species.defaultFormKey;
  const form = content.forms[formKey];
  if (form === undefined) {
    throw new Error(`Unknown form "${formKey}".`);
  }
  const facts = formFactsForGender(form, init.gender);
  if (!facts.abilitySlots.some((slot) => slot.abilityId === init.abilityId)) {
    throw new Error(
      `Ability "${init.abilityId}" is not legal for form "${formKey}".`,
    );
  }
  if (content.abilities[init.abilityId] === undefined) {
    throw new Error(`Unknown ability "${init.abilityId}".`);
  }
  if (content.natures[init.natureId] === undefined) {
    throw new Error(`Unknown nature "${init.natureId}".`);
  }
  if (
    !Number.isInteger(init.level) ||
    init.level < 1 ||
    init.level > content.rules.levelCap
  ) {
    throw new Error(
      `Level ${init.level} is outside 1-${content.rules.levelCap}.`,
    );
  }
  const statForm: FormRuntimeRecord = { ...form, baseStats: facts.baseStats };
  const calculated = calculateCombatantStats({
    form: statForm,
    level: init.level,
    natureId: init.natureId,
    natures: content.natures,
    rules: content.rules,
  });
  const maxHp = calculated.maxHp;
  const requestedHp = init.currentHp ?? maxHp;
  if (!Number.isInteger(requestedHp) || requestedHp < 0) {
    throw new Error(`Invalid current HP ${requestedHp}.`);
  }
  const hp = Math.min(maxHp, requestedHp);
  const fainted = hp <= 0;
  const seenMoves = new Set<string>();
  const moves = init.moves.map((moveInit) => {
    if (seenMoves.has(moveInit.moveId)) {
      throw new Error(`Duplicate move "${moveInit.moveId}".`);
    }
    seenMoves.add(moveInit.moveId);
    const move = content.moves[moveInit.moveId];
    if (move === undefined) {
      throw new Error(`Unknown move "${moveInit.moveId}".`);
    }
    const maxPp = moveInit.maxPp ?? move.pp;
    if (!Number.isInteger(maxPp) || maxPp < 1) {
      throw new Error(`Invalid max PP ${maxPp} for move "${moveInit.moveId}".`);
    }
    const pp = moveInit.pp ?? maxPp;
    if (!Number.isInteger(pp) || pp < 0 || pp > maxPp) {
      throw new Error(`Invalid PP ${pp} for move "${moveInit.moveId}".`);
    }
    return { moveId: moveInit.moveId, pp, maxPp };
  });
  if (moves.length > 4) {
    throw new Error('A Pokémon can carry at most four moves.');
  }
  const status = fainted ? null : (init.status ?? null);
  let sleepTurns = 0;
  if (status === 'slp') {
    sleepTurns =
      init.sleepTurns ?? sleepTurnsFromRoll(rng.nextInt(3));
    sleepTurns = Math.max(1, sleepTurns);
  }
  const toxicCounter = status === 'tox' ? Math.max(1, init.toxicCounter ?? 1) : 0;
  const statStages = emptyStatStages();
  if (init.statStages !== undefined) {
    for (const stat of BATTLE_STAT_KEYS) {
      const value = init.statStages[stat];
      if (value !== undefined) statStages[stat] = clampStage(value);
    }
  }
  return {
    instanceId: init.instanceId,
    speciesId: init.speciesId,
    formKey,
    ...(init.nickname === undefined ? {} : { nickname: init.nickname }),
    level: init.level,
    abilityId: init.abilityId,
    natureId: init.natureId,
    gender: init.gender,
    types: facts.types,
    baseStats: facts.baseStats,
    stats: calculated.stats,
    maxHp,
    hp,
    status,
    sleepTurns,
    toxicCounter,
    statStages,
    volatiles: (init.volatiles ?? []).map((volatile) => ({ ...volatile })),
    moves,
    heldItemId: init.heldItemId ?? null,
    lastConsumedItemId: null,
    lastConsumedItemTurn: null,
    critStage: init.critStage ?? 0,
    lastMoveId: null,
    hurtThisTurn: false,
    recoilDamageTaken: 0,
    maxHitTaken: 0,
    criticalHitsLanded: 0,
    statsRaisedThisTurn: false,
    statsLoweredThisTurn: false,
    newlySwitched: false,
    damageTakenThisTurn: null,
    usedMoveIds: [],
    consumedItemIds: [],
    oncePerBattleAbilityIds: [],
    moveActions: 0,
    timesAttacked: 0,
    moveFailedThisTurn: false,
    lastMoveFailed: false,
    lockedMove: null,
    fainted,
    weightKg: facts.weightKg,
    display: init.display ?? null,
  };
}

function buildSide(
  init: BattleSideInit,
  content: BattleContent,
  rng: BattleRng,
  label: string,
): BattleSideState {
  if (init.party.length === 0) {
    throw new Error(`The ${label} side must have at least one Pokémon.`);
  }
  const party = init.party.map((entry) => buildCombatant(entry, content, rng));
  const activeIndex = init.activeIndex ?? 0;
  if (
    !Number.isInteger(activeIndex) ||
    activeIndex < 0 ||
    activeIndex >= party.length
  ) {
    throw new Error(`Invalid active index ${activeIndex} for the ${label} side.`);
  }
  if (!isCombatantUsable(party[activeIndex]!)) {
    throw new Error(`The active ${label} Pokémon must be usable.`);
  }
  return {
    trainerName: init.trainerName ?? null,
    trainerKind: init.trainerKind ?? null,
    party,
    activeIndex,
    hazards: emptyHazards(),
    screens: emptyScreens(),
    effects: [],
    actedThisTurn: false,
    faintedLastTurn: false,
    faintedThisTurn: false,
  };
}

function createInitialState(
  init: BattleInit,
  content: BattleContent,
  rng: BattleRng,
): BattleState {
  const player = buildSide(init.player, content, rng, 'player');
  const opponent = buildSide(init.opponent, content, rng, 'opponent');
  const allIds = [...player.party, ...opponent.party].map(
    (combatant) => combatant.instanceId,
  );
  if (new Set(allIds).size !== allIds.length) {
    throw new Error('Battle instance ids must be unique.');
  }
  if (
    init.kind === 'trainer' &&
    (opponent.trainerName === null || opponent.trainerName.length === 0)
  ) {
    throw new Error('A trainer battle requires an opponent trainer name.');
  }
  const bossTrainerKind =
    opponent.trainerKind === 'gym' ||
    opponent.trainerKind === 'elite-four' ||
    opponent.trainerKind === 'champion';
  const defaultTier =
    init.kind === 'trainer'
      ? bossTrainerKind
        ? 'boss'
        : 'trainer'
      : init.kind === 'unique'
        ? 'boss'
        : 'wild';
  const aiTier =
    init.ai?.tier ?? (init.ai?.plan !== undefined ? 'boss' : defaultTier);
  return {
    schemaVersion: BATTLE_STATE_SCHEMA_VERSION,
    battleId: init.battleId,
    kind: init.kind,
    style: init.style ?? 'shift',
    player,
    opponent,
    field: {
      weather: null,
      terrain: null,
      fieldEffects: [],
      trickRoomTurns: 0,
      wonderRoomTurns: 0,
      gravityTurns: 0,
    },
    turn: 0,
    phase: 'active',
    outcome: null,
    pendingTurn: null,
    pendingReplacement: null,
    shiftPrompt: null,
    switchTransfer: null,
    ai: { tier: aiTier, plan: init.ai?.plan ?? null },
    lastMoveId: null,
    lastSuccessfulMoveId: null,
    participants: [player.party[player.activeIndex]!.instanceId],
    defeatedOpponents: [],
    runAttempts: 0,
  };
}

// ---------------------------------------------------------------------------
// Engine
// ---------------------------------------------------------------------------

const FAIL_MESSAGE = 'But it failed!';
const NO_EFFECT_MESSAGE = "It won't have any effect.";

class BattleEngine {
  readonly state: BattleState;
  readonly content: BattleContent;
  readonly rng: BattleRng;
  readonly events: BattleEvent[] = [];
  readonly diagnostics: BattleDiagnostic[] = [];
  private readonly handlers: BattleHandlerRegistry;
  private readonly reportedHandlers = new Set<string>();
  private currentMove: ActiveMoveContext | null = null;
  private actionOptions: BattleActionOptions = {};
  private calledMoveDepth = 0;
  /** A move currently executing because a volatile (Snatch) stole it. */
  private moveCalledBySnatch = false;

  constructor(state: BattleState, content: BattleContent, rng: BattleRng) {
    this.state = state;
    this.content = content;
    this.rng = rng;
    this.handlers = content.handlers ?? BATTLE_HANDLER_REGISTRY;
  }

  result(): {
    state: BattleState;
    events: readonly BattleEvent[];
    diagnostics: readonly BattleDiagnostic[];
    outcome: BattleOutcome | null;
  } {
    return {
      state: this.state,
      events: this.events,
      diagnostics: this.diagnostics,
      outcome: this.state.outcome,
    };
  }

  // -- Basic accessors ------------------------------------------------------

  private active(side: BattleSideId): Combatant {
    return getActiveCombatant(this.state, side);
  }

  private side(side: BattleSideId): BattleSideState {
    return getSideState(this.state, side);
  }

  private nameOf(combatant: Combatant): string {
    if (combatant.nickname !== undefined && combatant.nickname.length > 0) {
      return combatant.nickname;
    }
    return (
      this.content.species[combatant.speciesId]?.name ?? combatant.formKey
    );
  }

  private emit(event: BattleEvent): void {
    this.events.push(event);
  }

  private emitMessage(message: string): void {
    this.emit({ kind: 'message', message });
  }

  /** True while the active combatant carries a persistent Gastro Acid. */
  private abilitySuppressedByGastroAcid(side: BattleSideId): boolean {
    return this.active(side).volatiles.some(
      (volatile) => volatile.id === 'gastro-acid',
    );
  }

  private shouldSuppressAbility(targetSide: BattleSideId): boolean {
    const suppressedByVolatile = this.abilitySuppressedByGastroAcid(targetSide);
    const suppressedByMove =
      this.currentMove !== null &&
      this.currentMove.flags.suppressTargetAbility &&
      this.currentMove.targetSide === targetSide &&
      this.currentMove.side !== targetSide;
    const suppressedByGas = this.neutralizingGasSuppresses(targetSide);
    if (!suppressedByVolatile && !suppressedByMove && !suppressedByGas) {
      return false;
    }
    const event: CheckAbilityChangeHookEvent = {
      hook: 'check-ability-change',
      side: targetSide,
      abilityId: this.active(targetSide).abilityId,
      mode: 'suppress',
      blocked: false,
    };
    this.dispatchCombatantHooks(targetSide, 'check-ability-change', event, {
      ability: false,
      volatile: false,
      sideEffects: false,
    });
    return !event.blocked;
  }

  /** True when the combatant's Ability suppresses other active Abilities. */
  private abilitySuppressesAbilities(combatant: Combatant): boolean {
    const ability = this.content.abilities[combatant.abilityId];
    if (ability?.handlerId === undefined) return false;
    return (
      this.handlers.get('ability', ability.handlerId)?.suppressesAbilities ===
      true
    );
  }

  private neutralizingGasSuppresses(targetSide: BattleSideId): boolean {
    const target = this.active(targetSide);
    if (!isCombatantUsable(target)) return false;
    if (CANNOT_BE_SUPPRESSED_ABILITY_IDS.has(target.abilityId)) return false;
    // Neutralizing Gas never suppresses itself.
    if (this.abilitySuppressesAbilities(target)) return false;
    for (const side of ['player', 'opponent'] as const) {
      if (side === targetSide) continue;
      const gas = this.active(side);
      if (!isCombatantUsable(gas)) continue;
      if (gas.volatiles.some((volatile) => volatile.id === 'gastro-acid')) {
        continue;
      }
      if (this.abilitySuppressesAbilities(gas)) return true;
    }
    return false;
  }

  private hasActiveNeutralizingGas(): boolean {
    for (const side of ['player', 'opponent'] as const) {
      const combatant = this.active(side);
      if (!isCombatantUsable(combatant)) continue;
      if (
        combatant.volatiles.some((volatile) => volatile.id === 'gastro-acid')
      ) {
        continue;
      }
      if (this.abilitySuppressesAbilities(combatant)) return true;
    }
    return false;
  }

  /**
   * Neutralizing Gas ending restarts the other active abilities (Showdown's
   * `onEnd` singleEvent('Start')). Abilities still blocked by Gastro Acid or
   * an Ability Shield are left alone, and an Ability Shield blocks still hold.
   */
  private restartAbilitiesAfterGas(gasSide: BattleSideId): void {
    if (this.hasActiveNeutralizingGas()) return;
    for (const side of ['player', 'opponent'] as const) {
      if (side === gasSide) continue;
      const active = this.active(side);
      if (!isCombatantUsable(active)) continue;
      if (CANNOT_BE_SUPPRESSED_ABILITY_IDS.has(active.abilityId)) continue;
      if (active.heldItemId === 'ability-shield') continue;
      if (this.shouldSuppressAbility(side)) continue;
      const event: BattleHookEvent = {
        hook: 'switch-in',
        side,
        combatant: active,
      };
      this.dispatchCombatantHooks(side, 'switch-in', event, {
        item: false,
        volatile: false,
        sideEffects: false,
      });
    }
  }

  private canChangeAbility(
    side: BattleSideId,
    abilityId: string,
  ): boolean {
    if (!isCombatantUsable(this.active(side))) return false;
    const event: CheckAbilityChangeHookEvent = {
      hook: 'check-ability-change',
      side,
      abilityId,
      mode: 'change',
      blocked: false,
    };
    this.dispatchCombatantHooks(side, 'check-ability-change', event, {
      volatile: false,
      sideEffects: false,
    });
    return !event.blocked;
  }

  private canTakeItem(
    holderSide: BattleSideId,
    sourceSide: BattleSideId,
  ): boolean {
    const holder = this.active(holderSide);
    if (holder.heldItemId === null) return true;
    const event: CheckTakeItemHookEvent = {
      hook: 'check-take-item',
      side: holderSide,
      holderSide,
      sourceSide,
      itemId: holder.heldItemId,
      blocked: false,
    };
    this.dispatchCombatantHooks(holderSide, 'check-take-item', event, {
      volatile: false,
      sideEffects: false,
    });
    return !event.blocked;
  }

  private bothSidesUsable(): boolean {
    return (
      hasUsablePokemon(this.state, 'player') &&
      hasUsablePokemon(this.state, 'opponent')
    );
  }

  // -- Diagnostics and handler dispatch ------------------------------------

  private reportMissingHandler(
    kind: HandlerKind,
    handlerId: string,
    hook: string,
    side?: BattleSideId,
    moveId?: string,
  ): void {
    const key = `${kind}:${handlerId}`;
    if (this.reportedHandlers.has(key)) return;
    this.reportedHandlers.add(key);
    const declared =
      this.content.handlerDeclarations?.has(kind, handlerId) ?? true;
    this.diagnostics.push({
      code: declared ? 'BATTLE-HANDLER-UNIMPLEMENTED' : 'BATTLE-HANDLER-MISSING',
      message: declared
        ? `Battle ${kind} handler "${handlerId}" is declared but not implemented.`
        : `Battle ${kind} handler "${handlerId}" is not declared.`,
      handlerKind: kind,
      handlerId,
      hook,
      ...(moveId === undefined ? {} : { moveId }),
      ...(side === undefined ? {} : { side }),
    });
  }

  private reportMissingHook(
    kind: HandlerKind,
    handlerId: string,
    hook: string,
    side?: BattleSideId,
    moveId?: string,
  ): void {
    const key = `${kind}:${handlerId}:${hook}`;
    if (this.reportedHandlers.has(key)) return;
    this.reportedHandlers.add(key);
    this.diagnostics.push({
      code: 'BATTLE-HANDLER-UNIMPLEMENTED',
      message: `Battle ${kind} handler "${handlerId}" does not implement hook "${hook}".`,
      handlerKind: kind,
      handlerId,
      hook,
      ...(moveId === undefined ? {} : { moveId }),
      ...(side === undefined ? {} : { side }),
    });
  }

  private runHandler(
    side: BattleSideId,
    kind: HandlerKind,
    handlerId: string,
    hook: BattleHookName,
    event: BattleHookEvent,
  ): void {
    const implementation = this.handlers.get(kind, handlerId);
    if (implementation === undefined) {
      this.reportMissingHandler(kind, handlerId, hook, side);
      return;
    }
    runHandlerHook(implementation, hook, this.createContext(side), event);
  }

  private dispatchCombatantHooks(
    side: BattleSideId,
    hook: BattleHookName,
    event: BattleHookEvent,
    options: {
      ability?: boolean;
      item?: boolean;
      volatile?: boolean;
      sideEffects?: boolean;
    } = {},
  ): void {
    const combatant = this.active(side);
    if (options.ability !== false && !this.shouldSuppressAbility(side)) {
      const ability = this.content.abilities[combatant.abilityId];
      if (ability?.handlerId !== undefined) {
        this.runHandler(side, 'ability', ability.handlerId, hook, event);
      }
    }
    if (options.item !== false) {
      const heldItemId = combatant.heldItemId;
      if (
        heldItemId !== null &&
        !this.itemsSuppressed() &&
        !this.abilitySuppressesItem(side, heldItemId)
      ) {
        const item = this.content.items[heldItemId];
        if (item?.behavior.kind === 'handler') {
          this.runHandler(side, 'item', item.behavior.handlerId, hook, event);
        }
      }
    }
    if (options.volatile !== false) {
      for (const volatile of [...combatant.volatiles]) {
        if (volatile.handlerId === undefined) continue;
        this.runHandler(
          side,
          volatile.handlerKind ?? 'move',
          volatile.handlerId,
          hook,
          event,
        );
      }
    }
    if (options.sideEffects === true) {
      for (const effect of [...this.side(side).effects]) {
        this.runHandler(
          side,
          effect.handlerKind ?? 'move',
          effect.handlerId,
          hook,
          event,
        );
      }
    }
  }

  /**
   * Runs the generic `check-item` hook for abilities on both sides. Klutz
   * suppresses the holder's own item; Unnerve suppresses a foe's berries.
   * The engine knows no ability ids: every suppression is handler-driven.
   */
  private abilitySuppressesItem(
    holderSide: BattleSideId,
    itemId: string,
  ): boolean {
    if (this.itemsSuppressed()) return true;
    const item = this.content.items[itemId];
    const itemHandlerId =
      item?.behavior.kind === 'handler' ? item.behavior.handlerId : undefined;
    const ignoreKlutz =
      itemHandlerId === undefined
        ? false
        : this.handlers.get('item', itemHandlerId)?.ignoreKlutz === true;
    for (const abilitySide of ['player', 'opponent'] as const) {
      const combatant = this.active(abilitySide);
      if (!isCombatantUsable(combatant)) continue;
      if (this.abilitySuppressedByGastroAcid(abilitySide)) continue;
      const ability = this.content.abilities[combatant.abilityId];
      if (ability?.handlerId === undefined) continue;
      const implementation = this.handlers.get('ability', ability.handlerId);
      if (implementation?.hooks['check-item'] === undefined) continue;
      const event: CheckItemHookEvent = {
        hook: 'check-item',
        side: abilitySide,
        holderSide,
        itemId,
        suppressed: false,
        ignoreKlutz,
      };
      runHandlerHook(
        implementation,
        'check-item',
        this.createContext(abilitySide),
        event,
      );
      if (event.suppressed) return true;
    }
    return false;
  }

  private runCurrentMoveHandler(
    hook: BattleHookName,
    event: BattleHookEvent,
  ): void {
    const current = this.currentMove;
    if (current === null) return;
    if (current.move.effect.kind !== 'bespoke') return;
    const implementation = this.handlers.get('move', current.move.effect.handlerId);
    if (implementation === undefined) {
      this.reportMissingHandler(
        'move',
        current.move.effect.handlerId,
        hook,
        current.side,
        current.move.id,
      );
      return;
    }
    runHandlerHook(
      implementation,
      hook,
      this.createContext(current.side),
      event,
    );
  }

  /**
   * Runs a field-wide pseudo-weather handler (Mud Sport, Ion Deluge, ...).
   * The handler receives the attacking side so its context matches the move
   * whose modifiers or damage it is adjusting.
   */
  private runFieldEffectHooks(
    hook: BattleHookName,
    event: BattleHookEvent,
    side: BattleSideId,
  ): void {
    for (const effect of [...this.state.field.fieldEffects]) {
      this.runHandler(
        side,
        effect.handlerKind ?? 'move',
        effect.handlerId,
        hook,
        event,
      );
    }
  }

  private runBallHandler(
    ballHandlerId: string,
    hook: BattleHookName,
    event: BattleHookEvent,
    throwerSide: BattleSideId,
  ): void {
    const implementation = this.handlers.get('item', ballHandlerId);
    if (implementation === undefined) {
      this.reportMissingHandler('item', ballHandlerId, hook, throwerSide);
      return;
    }
    runHandlerHook(
      implementation,
      hook,
      this.createContext(throwerSide),
      event,
    );
  }

  private createContext(side: BattleSideId): BattleHandlerContext {
    const currentMove = this.currentMove;
    const flags = currentMove?.flags ?? null;
    return {
      state: this.state,
      content: this.content,
      rng: this.rng,
      side,
      currentMove,
      flags,
      active: (target) => this.active(target),
      opponent: (target) => otherSide(target),
      combatant: (target, partyIndex) => {
        const targetSide = this.side(target);
        const combatant =
          targetSide.party[partyIndex ?? targetSide.activeIndex];
        if (combatant === undefined) {
          throw new Error(`No combatant at party index ${partyIndex ?? 'active'}.`);
        }
        return combatant;
      },
      name: (combatant) => this.nameOf(combatant),
      emit: (event) => this.events.push(event),
      message: (text) => this.events.push({ kind: 'message', message: text }),
      dealMoveDamage: () => this.applyCurrentMoveDamage(),
      useMove: (moveId) => this.executeCalledMove(side, moveId),
      useMoveForSide: (targetSide, moveId) =>
        this.executeCalledMove(targetSide, moveId),
      applyDamage: (target, amount, options) =>
        this.damageCombatant(target, amount, options),
      faint: (target) => {
        const combatant = this.active(target);
        if (isCombatantUsable(combatant)) this.handleFaint(target, combatant);
      },
      applyHeal: (target, amount, options) =>
        this.targetEffectsBlocked(target)
          ? 0
          : this.healCombatant(target, amount, options),
      applyStatus: (target, status, options) =>
        this.targetEffectsBlocked(target)
          ? false
          : this.applyStatusTo(target, status, options),
      cureStatus: (target, options) => {
        if (this.targetEffectsBlocked(target)) return;
        this.cureStatusFor(target, options);
      },
      changeStages: (target, boosts, options) =>
        this.targetEffectsBlocked(target)
          ? undefined
          : this.changeStagesOn(target, boosts, options),
      setVolatile: (target, volatile) =>
        this.targetEffectsBlocked(target)
          ? false
          : this.setVolatileOn(target, volatile),
      removeVolatile: (target, id) =>
        this.targetEffectsBlocked(target)
          ? false
          : this.removeVolatileFrom(target, id),
      getVolatile: (target, id) =>
        this.active(target).volatiles.find((volatile) => volatile.id === id),
      consumeHeldItem: (target) => this.consumeHeldItemFrom(target),
      changeForm: (target, formKey) =>
        this.targetEffectsBlocked(target)
          ? false
          : this.changeCombatantForm(target, formKey),
      canChangeAbility: (target, abilityId) =>
        this.canChangeAbility(target, abilityId),
      canTakeItem: (holderSide, sourceSide) =>
        this.canTakeItem(holderSide, sourceSide),
      partialTrapDamage: (targetSide, sourceSide) =>
        this.trapDamage(targetSide, sourceSide),
      addHazard: (target, hazard) => this.addHazardToSide(target, hazard),
      removeHazard: (target, hazard) =>
        this.removeHazardFromSide(target, hazard),
      clearHazards: (target) => this.clearHazardsFromSide(target),
      addScreen: (target, screen, turns) =>
        this.addScreenToSide(target, screen, turns),
      removeScreen: (target, screen) => this.removeScreenFromSide(target, screen),
      setWeather: (weather, turns) => this.changeWeather(side, weather, turns),
      setTerrain: (terrain, turns) => this.changeTerrain(side, terrain, turns),
      setTrickRoom: (turns) => this.changeTrickRoom(turns),
      addSideEffect: (target, effect) =>
        this.addSideEffectToSide(target, effect),
      removeSideEffect: (target, id) =>
        this.removeSideEffectFromSide(target, id),
      requestSelfSwitch: (target, options) =>
        this.requestSelfSwitchFromHandler(target, options),
      forceTargetSwitch: () => {
        if (this.currentMove?.hitSubstitute === true) return;
        this.requestForcedTargetSwitchFromHandler();
      },
      requestSwitchOut: (target) => this.requestSwitchOutFromHandler(target),
      suppressTargetAbility: () => {
        if (this.currentMove !== null) {
          this.currentMove.flags.suppressTargetAbility = true;
        }
      },
      activateAbility: (target, message) =>
        this.activateAbilityFor(target, message),
      activateItem: (target, message) => this.activateItemFor(target, message),
      refreshAbility: (target) => this.refreshAbilityFor(target),
      grounded: (target) => this.grounded(target),
      rollAccuracy: () => {
        const current = this.currentMove;
        if (current === null) return true;
        return this.rollMoveAccuracy(
          this.active(current.side),
          this.active(current.targetSide),
          current,
        );
      },
      effectiveWeather: () => this.effectiveWeatherForSide(side),
      effectiveWeatherForSide: (weatherSide) =>
        this.effectiveWeatherForSide(weatherSide),
      typeEffectiveness: (moveType, targetSide) =>
        typeEffectiveness(
          this.content.typeChart,
          moveType,
          this.active(targetSide).types,
        ),
      effectiveSpeed: (target) =>
        this.effectiveSpeed(target, this.state.field.trickRoomTurns > 0),
      effectiveWeight: (target) => this.effectiveWeight(target),
      hasAbility: (target, abilityId) =>
        this.active(target).abilityId === abilityId &&
        !this.shouldSuppressAbility(target),
      setMoveLock: (moveId, turnsRemaining) => {
        this.active(side).lockedMove = {
          moveId,
          turnsRemaining: Math.max(0, Math.floor(turnsRemaining)),
        };
      },
      clearMoveLock: () => {
        this.active(side).lockedMove = null;
      },
      trySecondary: (chance, options) =>
        this.trySecondaryRoll(side, chance, options?.selfTargeted === true),
      movePriority: (targetSide, moveId) => {
        const move =
          moveId === STRUGGLE_MOVE_ID
            ? STRUGGLE_MOVE
            : this.content.moves[moveId];
        if (move === undefined) return 0;
        return this.effectiveMovePriority(targetSide, move);
      },
      resolveDelayedMoveDamage: (
        sourceSide,
        sourceInstanceId,
        targetSide,
        moveId,
      ) =>
        this.resolveDelayedMoveDamage(
          sourceSide,
          sourceInstanceId,
          targetSide,
          moveId,
        ),
    };
  }

  // -- Initialization -------------------------------------------------------

  initialize(): void {
    const opponentActive = this.active('opponent');
    const playerActive = this.active('player');
    if (this.state.kind === 'trainer') {
      const trainerName = this.state.opponent.trainerName ?? 'Trainer';
      this.emit({
        kind: 'trainer-intro',
        trainerName,
        message: `${trainerName} wants to battle!`,
      });
      this.emitSentOut('opponent', opponentActive);
    } else {
      const speciesName =
        this.content.species[opponentActive.speciesId]?.name ??
        this.content.forms[opponentActive.formKey]?.label ??
        opponentActive.formKey;
      this.emit({
        kind: 'wild-appeared',
        speciesId: opponentActive.speciesId,
        speciesName,
        formKey: opponentActive.formKey,
        message: `A wild ${speciesName} appeared!`,
      });
    }
    this.emitSentOut('player', playerActive);

    const order = this.entryAbilityOrder();
    for (const side of order) {
      const event: BattleHookEvent = {
        hook: 'switch-in',
        side,
        combatant: this.active(side),
      };
      this.dispatchCombatantHooks(side, 'switch-in', event);
    }
    this.settleBoundary(false);
  }

  private entryAbilityOrder(): BattleSideId[] {
    const playerPriority = this.switchInPriority('player');
    const opponentPriority = this.switchInPriority('opponent');
    if (playerPriority !== opponentPriority) {
      return playerPriority > opponentPriority
        ? ['player', 'opponent']
        : ['opponent', 'player'];
    }
    const playerSpeed = this.effectiveSpeed('player', false);
    const opponentSpeed = this.effectiveSpeed('opponent', false);
    return playerSpeed >= opponentSpeed
      ? ['player', 'opponent']
      : ['opponent', 'player'];
  }

  private switchInPriority(side: BattleSideId): number {
    const active = this.active(side);
    const ability = this.content.abilities[active.abilityId];
    if (ability?.handlerId === undefined) return 0;
    return (
      this.handlers.get('ability', ability.handlerId)?.switchInPriority ?? 0
    );
  }

  private emitSentOut(side: BattleSideId, combatant: Combatant): void {
    const name = this.nameOf(combatant);
    const message =
      side === 'player'
        ? `Go! ${name}!`
        : `${this.state.opponent.trainerName ?? 'The opposing trainer'} sent out ${name}!`;
    this.emit({
      kind: 'sent-out',
      side,
      instanceId: combatant.instanceId,
      name,
      speciesId: combatant.speciesId,
      formKey: combatant.formKey,
      message,
    });
  }

  // -- Public action handling ----------------------------------------------

  handleAction(action: BattleAction, options: BattleActionOptions): void {
    this.actionOptions = options;
    if (this.state.outcome !== null || this.state.phase === 'ended') return;
    if (this.state.phase === 'replacement') {
      this.handleReplacementAction(action);
      return;
    }
    if (this.state.phase === 'shift-prompt') {
      this.handleShiftAction(action);
      return;
    }
    this.handleActiveAction(action, options);
  }

  private rejectAction(
    side: BattleSideId,
    reason: string,
    message: string,
  ): void {
    this.emit({ kind: 'action-rejected', reason, side, message });
    this.diagnostics.push({
      code: 'BATTLE-ACTION-REJECTED',
      message: `Action rejected for ${side}: ${reason}.`,
      side,
    });
  }

  private normalizePlayerMoveChoice(moveId: string): BattleChoice | null {
    const active = this.active('player');
    if (!isCombatantUsable(active)) return null;
    const usableMoves = active.moves.filter(
      (slot) =>
        slot.pp > 0 && this.content.moves[slot.moveId] !== undefined,
    );
    if (usableMoves.length === 0) {
      return { type: 'move', moveId: STRUGGLE_MOVE_ID };
    }
    if (moveId === STRUGGLE_MOVE_ID) return null;
    const slot = active.moves.find((entry) => entry.moveId === moveId);
    if (slot === undefined || slot.pp <= 0) return null;
    if (this.content.moves[slot.moveId] === undefined) return null;
    return { type: 'move', moveId: slot.moveId };
  }

  private handleActiveAction(
    action: BattleAction,
    options: BattleActionOptions,
  ): void {
    this.actionOptions = options;
    if (action.type === 'shift') {
      this.rejectAction('player', 'shift-without-prompt', FAIL_MESSAGE);
      return;
    }
    let playerChoice: BattleChoice | null;
    if (action.type === 'move') {
      playerChoice = this.normalizePlayerMoveChoice(action.moveId);
    } else {
      playerChoice = action;
    }
    if (playerChoice === null) {
      this.rejectAction('player', 'invalid-move', FAIL_MESSAGE);
      return;
    }
    playerChoice = this.applyLockedChoice('player', playerChoice);
    const reason = this.validateChoice('player', playerChoice);
    if (reason !== null) {
      this.rejectAction(
        'player',
        reason,
        this.choiceRejectionMessage('player', reason),
      );
      return;
    }
    const opponentChoice = this.applyLockedChoice(
      'opponent',
      this.resolveOpponentChoice(),
    );
    this.startTurn(playerChoice, opponentChoice);
  }

  /** A locked multi-turn move overrides whatever the side tried to choose. */
  private applyLockedChoice(
    side: BattleSideId,
    choice: BattleChoice,
  ): BattleChoice {
    const locked = this.active(side).lockedMove;
    if (locked === null) return choice;
    return { type: 'move', moveId: locked.moveId };
  }

  private resolveOpponentChoice(): BattleChoice {
    const choice = chooseOpponentChoice(this.state, this.content, this.rng);
    const reason = this.validateChoice('opponent', choice);
    if (reason === null) return choice;
    this.diagnostics.push({
      code: 'BATTLE-ACTION-REJECTED',
      message: `Opponent AI returned an invalid action (${reason}).`,
      side: 'opponent',
    });
    return { type: 'none' };
  }

  private choiceRejectionMessage(side: BattleSideId, reason: string): string {
    if (reason === 'run-forbidden') return "Can't escape!";
    if (reason === 'item-no-effect') return NO_EFFECT_MESSAGE;
    if (reason === 'trapped') {
      return `${this.nameOf(this.active(side))} can't be switched out!`;
    }
    return FAIL_MESSAGE;
  }

  private validateChoice(
    side: BattleSideId,
    choice: BattleChoice,
  ): string | null {
    if (choice.type === 'none') return null;
    const sideState = this.side(side);
    const active = sideState.party[sideState.activeIndex]!;
    if (choice.type === 'switch') {
      if (
        !Number.isInteger(choice.partyIndex) ||
        choice.partyIndex < 0 ||
        choice.partyIndex >= sideState.party.length ||
        choice.partyIndex === sideState.activeIndex
      ) {
        return 'invalid-switch';
      }
      if (!isCombatantUsable(sideState.party[choice.partyIndex]!)) {
        return 'invalid-switch';
      }
      const trappedByEffect =
        active.volatiles.some((volatile) => volatile.traps === true) ||
        (this.state.field.fieldEffects.some(
          (effect) => effect.id === 'fairy-lock',
        ) &&
          !active.types.includes('ghost'));
      if (isCombatantUsable(active)) {
        const trapEvent: CheckTrapHookEvent = {
          hook: 'check-trap',
          side,
          combatant: active,
          fleeing: false,
          trapped: trappedByEffect,
        };
        this.dispatchCombatantHooks(
          otherSide(side),
          'check-trap',
          trapEvent,
          { item: false, volatile: false, sideEffects: false },
        );
        // The trapped side's own item can negate trapping (Shed Shell).
        this.dispatchCombatantHooks(side, 'check-trap', trapEvent, {
          ability: false,
          volatile: false,
          sideEffects: false,
        });
        if (trapEvent.trapped) return 'trapped';
      } else if (trappedByEffect) {
        return 'trapped';
      }
      return null;
    }
    if (!isCombatantUsable(active)) return 'active-fainted';
    if (choice.type === 'move') {
      if (
        active.lockedMove !== null &&
        choice.moveId === active.lockedMove.moveId
      ) {
        return null;
      }
      const usableMoves = active.moves.filter(
        (slot) =>
          slot.pp > 0 && this.content.moves[slot.moveId] !== undefined,
      );
      if (usableMoves.length === 0) {
        return choice.moveId === STRUGGLE_MOVE_ID ? null : 'no-usable-moves';
      }
      if (choice.moveId === STRUGGLE_MOVE_ID) return 'struggle-not-needed';
      const slot = active.moves.find((entry) => entry.moveId === choice.moveId);
      if (slot === undefined || slot.pp <= 0) return 'move-unavailable';
      const move = this.content.moves[choice.moveId];
      if (move === undefined) return 'move-unavailable';
      const choiceEvent: CheckMoveChoiceHookEvent = {
        hook: 'check-move-choice',
        side,
        moveId: choice.moveId,
        move,
        blocked: false,
      };
      this.dispatchCombatantHooks(side, 'check-move-choice', choiceEvent, {
        volatile: false,
        sideEffects: false,
      });
      if (choiceEvent.blocked) return 'move-not-allowed';
      return null;
    }
    if (choice.type === 'item') {
      const item = this.content.items[choice.itemId];
      if (item === undefined) return 'unknown-item';
      if (choice.targetPartyIndex !== undefined) {
        if (
          !Number.isInteger(choice.targetPartyIndex) ||
          choice.targetPartyIndex < 0 ||
          choice.targetPartyIndex >= sideState.party.length
        ) {
          return 'invalid-item-target';
        }
      }
      const handler = this.bagItemHandler(choice.itemId);
      if (handler.implementation?.hooks['use-item'] !== undefined) {
        const event: CheckItemUseHookEvent = {
          hook: 'check-item-use',
          side,
          itemId: choice.itemId,
          itemName: item.name,
          ...(choice.targetPartyIndex === undefined
            ? {}
            : { targetPartyIndex: choice.targetPartyIndex }),
          usable: true,
        };
        runHandlerHook(
          handler.implementation,
          'check-item-use',
          this.createContext(side),
          event,
        );
        if (!event.usable) return 'item-no-effect';
      }
      return null;
    }
    if (choice.type === 'catch') {
      if (side !== 'player') return 'catch-forbidden';
      if (this.state.kind === 'trainer') return 'catch-forbidden';
      const ball = this.content.items[choice.ballId];
      if (ball === undefined || ball.ball === undefined) return 'invalid-ball';
      if (!isCombatantUsable(this.active('opponent'))) {
        return 'catch-no-target';
      }
      return null;
    }
    if (choice.type === 'run') {
      if (side !== 'player') return 'run-forbidden';
      if (this.state.kind === 'trainer') return 'run-forbidden';
      return null;
    }
    return null;
  }

  private handleReplacementAction(action: BattleAction): void {
    const pending = this.state.pendingReplacement;
    if (pending === null || pending.side !== 'player') {
      this.rejectAction('player', 'no-replacement-needed', FAIL_MESSAGE);
      return;
    }
    if (action.type !== 'switch') {
      this.rejectAction('player', 'replacement-must-switch', FAIL_MESSAGE);
      return;
    }
    const reason = this.validateChoice('player', action);
    if (reason !== null) {
      this.rejectAction('player', reason, FAIL_MESSAGE);
      return;
    }
    this.performSwitchIn('player', action.partyIndex);
    this.state.pendingReplacement = null;
    if (this.state.pendingTurn !== null) {
      this.state.phase = 'active';
      this.processPendingTurn();
    } else {
      this.settleBoundary(false);
    }
  }

  private handleShiftAction(action: BattleAction): void {
    if (action.type !== 'shift') {
      this.rejectAction('player', 'shift-prompt-requires-answer', FAIL_MESSAGE);
      return;
    }
    const prompt = this.state.shiftPrompt;
    if (prompt === null) {
      this.rejectAction('player', 'no-shift-prompt', FAIL_MESSAGE);
      return;
    }
    this.state.shiftPrompt = null;
    if (action.accept) {
      this.performSwitchIn('player', prompt.targetPartyIndex);
    }
    this.settleBoundary(false);
  }

  // -- Turn orchestration --------------------------------------------------

  resolveTurnWithChoices(
    choices: BattleTurnChoices,
    options: BattleActionOptions,
  ): void {
    this.actionOptions = options;
    if (this.state.phase !== 'active' || this.state.outcome !== null) {
      this.rejectAction('player', 'not-active', FAIL_MESSAGE);
      return;
    }
    const playerChoice = this.applyLockedChoice('player', choices.player);
    const opponentChoice = this.applyLockedChoice('opponent', choices.opponent);
    const playerReason = this.validateChoice('player', playerChoice);
    if (playerReason !== null) {
      this.rejectAction(
        'player',
        playerReason,
        this.choiceRejectionMessage('player', playerReason),
      );
      return;
    }
    const opponentReason = this.validateChoice('opponent', opponentChoice);
    if (opponentReason !== null) {
      this.rejectAction(
        'opponent',
        opponentReason,
        this.choiceRejectionMessage('opponent', opponentReason),
      );
      return;
    }
    this.startTurn(playerChoice, opponentChoice);
  }

  private startTurn(
    playerChoice: BattleChoice,
    opponentChoice: BattleChoice,
  ): void {
    this.state.turn += 1;
    this.state.lastSuccessfulMoveId = null;
    this.state.player.actedThisTurn = false;
    this.state.opponent.actedThisTurn = false;
    for (const side of ['player', 'opponent'] as const) {
      const sideState = this.side(side);
      sideState.faintedLastTurn = sideState.faintedThisTurn;
      sideState.faintedThisTurn = false;
      for (const combatant of sideState.party) {
        combatant.hurtThisTurn = false;
        combatant.statsRaisedThisTurn = false;
        combatant.statsLoweredThisTurn = false;
        combatant.newlySwitched = false;
        combatant.damageTakenThisTurn = null;
        combatant.lastMoveFailed = combatant.moveFailedThisTurn;
        combatant.moveFailedThisTurn = false;
      }
    }
    const entries: TurnOrderEntry[] = [];
    const choices: readonly [BattleSideId, BattleChoice][] = [
      ['player', playerChoice],
      ['opponent', opponentChoice],
    ];
    for (const [side, choice] of choices) {
      if (choice.type === 'none') continue;
      const active = this.active(side);
      if (choice.type === 'move') {
        const move =
          choice.moveId === STRUGGLE_MOVE_ID
            ? STRUGGLE_MOVE
            : this.content.moves[choice.moveId];
        if (move === undefined) continue;
        entries.push({
          side,
          choice,
          actorInstanceId: active.instanceId,
          group: 0,
          priority: this.effectiveMovePriority(side, move),
          speed: this.effectiveSpeed(
            side,
            this.state.field.trickRoomTurns > 0,
          ),
          randomTie: true,
        });
      } else {
        entries.push({
          side,
          choice,
          actorInstanceId: active.instanceId,
          group: turnActionGroup(choice),
          priority: 0,
          speed: 0,
          randomTie: false,
        });
      }
    }
    const ordered = orderTurnEntries(
      entries,
      this.rng,
      this.state.field.trickRoomTurns > 0,
    );
    this.state.pendingTurn = {
      actions: ordered.map((entry) => ({
        side: entry.side,
        choice: entry.choice,
        actorInstanceId: entry.actorInstanceId,
      })),
    };
    this.dispatchSelectedMoveTurnStartHooks(ordered);
    this.dispatchTurnStartHooks();
    this.processPendingTurn();
  }

  /**
   * Gives the bespoke handler of each move queued for this turn a turn-start
   * hook before any action resolves. Setup that must happen before the
   * turn's moves (e.g. Beak Blast's contact burn) uses this.
   */
  private dispatchSelectedMoveTurnStartHooks(
    ordered: readonly TurnOrderEntry[],
  ): void {
    for (const entry of ordered) {
      if (entry.choice.type !== 'move') continue;
      const moveId = entry.choice.moveId;
      const move =
        moveId === STRUGGLE_MOVE_ID ? STRUGGLE_MOVE : this.content.moves[moveId];
      if (move === undefined || move.effect.kind !== 'bespoke') continue;
      const implementation = this.handlers.get(
        'move',
        move.effect.handlerId,
      );
      if (implementation?.hooks['turn-start'] === undefined) continue;
      const event: BattleHookEvent = {
        hook: 'turn-start',
        turn: this.state.turn,
      };
      runHandlerHook(
        implementation,
        'turn-start',
        this.createContext(entry.side),
        event,
      );
    }
  }

  private dispatchTurnStartHooks(): void {
    for (const side of ['player', 'opponent'] as const) {
      const event: BattleHookEvent = {
        hook: 'turn-start',
        turn: this.state.turn,
      };
      this.dispatchCombatantHooks(side, 'turn-start', event);
    }
  }

  private processPendingTurn(): void {
    while (this.state.outcome === null) {
      if (this.state.phase !== 'active') return;
      if (!this.bothSidesUsable()) {
        this.state.pendingTurn = null;
        this.finishBattleByFaint();
        return;
      }
      const pending = this.state.pendingTurn;
      if (pending === null) return;
      if (pending.actions.length === 0) {
        this.state.pendingTurn = null;
        this.endTurn();
        return;
      }
      const action = pending.actions.shift()!;
      this.executeQueuedAction(action);
      if (this.state.outcome !== null) {
        this.state.pendingTurn = null;
        return;
      }
      if (this.state.phase !== 'active') return;
      if (!this.bothSidesUsable()) {
        this.state.pendingTurn = null;
        this.finishBattleByFaint();
        return;
      }
    }
  }

  private executeQueuedAction(action: {
    side: BattleSideId;
    choice: BattleChoice;
    actorInstanceId: string | null;
  }): void {
    const side = action.side;
    const sideState = this.side(side);
    const active = sideState.party[sideState.activeIndex]!;
    if (action.choice.type === 'move') {
      if (!isCombatantUsable(active)) return;
      if (
        action.actorInstanceId !== null &&
        action.actorInstanceId !== active.instanceId
      ) {
        return;
      }
      this.executeMove(side, action.choice.moveId, {
        locked:
          active.lockedMove !== null &&
          active.lockedMove.moveId === action.choice.moveId,
      });
      this.side(side).actedThisTurn = true;
      return;
    }
    if (action.choice.type === 'switch') {
      if (this.state.phase !== 'active') return;
      this.interceptSwitchAction(side);
      if (this.state.outcome !== null) return;
      if (this.state.phase !== 'active') return;
      if (isCombatantUsable(this.active(side))) {
        this.performSwitchIn(side, action.choice.partyIndex);
      }
      this.side(side).actedThisTurn = true;
      return;
    }
    if (action.choice.type === 'item') {
      this.useBagItem(side, action.choice.itemId, action.choice.targetPartyIndex);
      this.side(side).actedThisTurn = true;
      return;
    }
    if (action.choice.type === 'catch') {
      if (side === 'player') this.attemptCatch(action.choice.ballId);
      this.side(side).actedThisTurn = true;
      return;
    }
    if (action.choice.type === 'run') {
      if (side === 'player') this.attemptRun();
      this.side(side).actedThisTurn = true;
      return;
    }
  }

  /**
   * A volatile may declare a move that intercepts the opponent's voluntary
   * switch. Pursuit is the canonical example. The intercepting move replaces
   * its queued action and resolves before the switch.
   */
  private interceptSwitchAction(side: BattleSideId): void {
    const pending = this.state.pendingTurn;
    if (pending === null) return;
    const opponentSide = otherSide(side);
    const opponent = this.active(opponentSide);
    const intercept = opponent.volatiles.find(
      (volatile) => volatile.interceptSwitchMoveId !== undefined,
    );
    if (intercept === undefined) return;
    const moveId = intercept.interceptSwitchMoveId;
    if (moveId === undefined) return;
    const actionIndex = pending.actions.findIndex(
      (action) =>
        action.side === opponentSide &&
        action.choice.type === 'move' &&
        action.choice.moveId === moveId,
    );
    if (actionIndex < 0) return;
    pending.actions.splice(actionIndex, 1);
    const volatileIndex = opponent.volatiles.indexOf(intercept);
    if (volatileIndex >= 0) opponent.volatiles.splice(volatileIndex, 1);
    this.executeMove(opponentSide, moveId, { interceptSwitch: true });
    this.side(opponentSide).actedThisTurn = true;
  }

  private endTurn(): void {
    if (this.state.outcome !== null) return;
    this.applyEndOfTurn();
    if (this.state.outcome !== null) return;
    this.settleBoundary(true);
  }

  private speedOrder(): BattleSideId[] {
    const trickRoom = this.state.field.trickRoomTurns > 0;
    const playerSpeed = this.effectiveSpeed('player', trickRoom);
    const opponentSpeed = this.effectiveSpeed('opponent', trickRoom);
    return opponentSpeed > playerSpeed
      ? ['opponent', 'player']
      : ['player', 'opponent'];
  }

  private applyEndOfTurn(): void {
    if (!this.bothSidesUsable()) return;

    // 1. Weather/terrain expiration (fixed accepted phase order).
    const weather = this.state.field.weather;
    if (weather !== null) {
      weather.turnsRemaining -= 1;
      if (weather.turnsRemaining <= 0) {
        this.emit({
          kind: 'weather-end',
          weather: weather.kind,
          message: WEATHER_END_MESSAGES[weather.kind],
        });
        this.state.field.weather = null;
      }
    }
    const terrain = this.state.field.terrain;
    if (terrain !== null) {
      terrain.turnsRemaining -= 1;
      if (terrain.turnsRemaining <= 0) {
        this.emit({
          kind: 'terrain-end',
          terrain: terrain.kind,
          message: TERRAIN_END_MESSAGES[terrain.kind],
        });
        this.state.field.terrain = null;
      }
    }

    // 2. Weather/terrain effects.
    for (const side of this.speedOrder()) {
      if (!this.bothSidesUsable()) return;
      const active = this.active(side);
      if (!isCombatantUsable(active)) continue;
      const currentWeather = this.weatherSuppressed()
        ? null
        : this.state.field.weather;
      if (currentWeather !== null) {
        const damage = weatherResidualDamage(
          currentWeather.kind,
          active.types,
          active.maxHp,
        );
        if (damage > 0) {
          this.damageCombatant(side, damage, { source: 'weather' });
        }
        if (!isCombatantUsable(active)) continue;
      }
      const currentTerrain = this.state.field.terrain;
      if (currentTerrain !== null) {
        const heal = terrainGrassHeal(
          currentTerrain.kind,
          this.grounded(side),
          active.maxHp,
        );
        if (heal > 0 && active.hp < active.maxHp) {
          this.healCombatant(side, heal, { source: 'terrain' });
        }
      }
    }

    // 3. Status and volatile residuals.
    for (const side of this.speedOrder()) {
      if (!this.bothSidesUsable()) return;
      const active = this.active(side);
      if (!isCombatantUsable(active)) continue;
      if (
        active.status === 'brn' ||
        active.status === 'psn' ||
        active.status === 'tox'
      ) {
        const damage = statusResidualDamage(
          active.status,
          active.maxHp,
          active.toxicCounter,
        );
        const status = active.status;
        if (damage > 0) {
          this.damageCombatant(side, damage, { source: 'status' });
        }
        if (status === 'tox' && isCombatantUsable(active)) {
          active.toxicCounter = nextToxicCounter(active.toxicCounter);
        }
        if (!isCombatantUsable(active)) continue;
      }
      this.applyVolatileResiduals(side, active);
    }

    // 4. Ability residuals.
    for (const side of this.speedOrder()) {
      if (!this.bothSidesUsable()) return;
      const event: BattleHookEvent = {
        hook: 'turn-end',
        turn: this.state.turn,
      };
      this.dispatchCombatantHooks(side, 'turn-end', event, {
        ability: true,
        item: false,
        volatile: false,
        sideEffects: false,
      });
    }

    // 5. Item residuals.
    for (const side of this.speedOrder()) {
      if (!this.bothSidesUsable()) return;
      const event: BattleHookEvent = {
        hook: 'turn-end',
        turn: this.state.turn,
      };
      this.dispatchCombatantHooks(side, 'turn-end', event, {
        ability: false,
        item: true,
        volatile: false,
        sideEffects: false,
      });
    }

    // 6. Other end-of-turn effects: screens, Trick Room, delayed effects.
    this.applyOtherEndOfTurn();
  }

  private applyOtherEndOfTurn(): void {
    for (const side of this.speedOrder()) {
      const sideState = this.side(side);
      for (const screen of ['reflect', 'light-screen', 'aurora-veil'] as const) {
        if (sideState.screens[screen] <= 0) continue;
        sideState.screens[screen] -= 1;
        if (sideState.screens[screen] <= 0) {
          sideState.screens[screen] = 0;
          this.emit({
            kind: 'screen-end',
            side,
            screen,
            message: screenEndMessage(screen),
          });
        }
      }
    }
    if (this.state.field.trickRoomTurns > 0) {
      this.state.field.trickRoomTurns -= 1;
      if (this.state.field.trickRoomTurns <= 0) {
        this.state.field.trickRoomTurns = 0;
        this.emitMessage('The twisted dimensions returned to normal!');
      }
    }
    if (this.state.field.wonderRoomTurns > 0) {
      this.state.field.wonderRoomTurns -= 1;
      if (this.state.field.wonderRoomTurns <= 0) {
        this.state.field.wonderRoomTurns = 0;
        this.emitMessage('The dimensions of the room returned to normal!');
      }
    }
    for (const effect of [...this.state.field.fieldEffects]) {
      effect.turnsRemaining -= 1;
      if (effect.turnsRemaining > 0) continue;
      const index = this.state.field.fieldEffects.indexOf(effect);
      if (index >= 0) this.state.field.fieldEffects.splice(index, 1);
      const side = effect.sourceSide ?? 'player';
      const event: BattleHookEvent = {
        hook: 'side-effect-end',
        side,
        effectId: effect.id,
        handlerId: effect.handlerId,
        ...(effect.sourceSide === undefined
          ? {}
          : { sourceSide: effect.sourceSide }),
        ...(effect.sourceInstanceId === undefined
          ? {}
          : { sourceInstanceId: effect.sourceInstanceId }),
      };
      this.runHandler(
        side,
        effect.handlerKind ?? 'move',
        effect.handlerId,
        'side-effect-end',
        event,
      );
    }
    if (this.state.field.gravityTurns > 0) {
      this.state.field.gravityTurns -= 1;
      if (this.state.field.gravityTurns <= 0) {
        this.state.field.gravityTurns = 0;
        this.emitMessage('The gravity returned to normal!');
      }
    }
    for (const side of ['player', 'opponent'] as const) {
      const sideState = this.side(side);
      for (const effect of [...sideState.effects]) {
        effect.turnsRemaining -= 1;
        if (effect.turnsRemaining > 0) continue;
        const index = sideState.effects.indexOf(effect);
        if (index >= 0) sideState.effects.splice(index, 1);
        this.emit({
          kind: 'side-effect-ended',
          side,
          effectId: effect.id,
        });
        const event: BattleHookEvent = {
          hook: 'side-effect-end',
          side,
          effectId: effect.id,
          handlerId: effect.handlerId,
          ...(effect.sourceSide === undefined
            ? {}
            : { sourceSide: effect.sourceSide }),
          ...(effect.sourceInstanceId === undefined
            ? {}
            : { sourceInstanceId: effect.sourceInstanceId }),
          ...(effect.data === undefined ? {} : { data: effect.data }),
        };
        const handlerKind = effect.handlerKind ?? 'move';
        const implementation = this.handlers.get(handlerKind, effect.handlerId);
        if (implementation === undefined) {
          this.reportMissingHandler(
            handlerKind,
            effect.handlerId,
            'side-effect-end',
            side,
          );
          continue;
        }
        runHandlerHook(
          implementation,
          'side-effect-end',
          this.createContext(side),
          event,
        );
      }
    }
  }

  // -- Battle end ----------------------------------------------------------

  private shiftPromptApplies(): boolean {
    return (
      this.state.kind === 'trainer' &&
      this.state.style === 'shift' &&
      isCombatantUsable(this.active('player')) &&
      usableBenchIndexes(this.state, 'player').length > 0 &&
      usableBenchIndexes(this.state, 'opponent').length > 0
    );
  }

  private settleBoundary(allowShiftPrompt: boolean): void {
    if (this.state.outcome !== null) return;
    for (;;) {
      if (this.state.outcome !== null) return;
      if (!hasUsablePokemon(this.state, 'opponent')) {
        this.finishBattleByFaint();
        return;
      }
      if (!hasUsablePokemon(this.state, 'player')) {
        this.finishBattleByFaint();
        return;
      }
      const playerActive = this.active('player');
      const opponentActive = this.active('opponent');
      if (!isCombatantUsable(playerActive)) {
        this.state.phase = 'replacement';
        this.state.pendingReplacement = { side: 'player', reason: 'faint' };
        this.state.shiftPrompt = null;
        this.state.pendingTurn = null;
        return;
      }
      if (!isCombatantUsable(opponentActive)) {
        if (allowShiftPrompt && this.shiftPromptApplies()) {
          const targetIndex = usableBenchIndexes(this.state, 'player')[0]!;
          const target = this.state.player.party[targetIndex]!;
          const targetName = this.nameOf(target);
          this.state.phase = 'shift-prompt';
          this.state.shiftPrompt = {
            targetPartyIndex: targetIndex,
            targetName,
          };
          this.state.pendingReplacement = null;
          this.state.pendingTurn = null;
          this.emit({
            kind: 'shift-prompt',
            targetPartyIndex: targetIndex,
            name: targetName,
            message: `Shift to ${targetName}?`,
          });
          return;
        }
        const nextIndex = usableBenchIndexes(this.state, 'opponent')[0];
        if (nextIndex === undefined) {
          this.finishBattleByFaint();
          return;
        }
        this.performSwitchIn('opponent', nextIndex);
        continue;
      }
      // Emergency Exit / Wimp Out requests that resolved outside a move.
      if (opponentActive.switchOutRequested === true) {
        opponentActive.switchOutRequested = false;
        const nextIndex = usableBenchIndexes(this.state, 'opponent')[0];
        if (nextIndex !== undefined) {
          this.performSwitchIn('opponent', nextIndex);
          continue;
        }
      }
      if (playerActive.switchOutRequested === true) {
        playerActive.switchOutRequested = false;
        if (usableBenchIndexes(this.state, 'player').length > 0) {
          this.state.phase = 'replacement';
          this.state.pendingReplacement = {
            side: 'player',
            reason: 'forced-switch',
          };
          this.state.shiftPrompt = null;
          this.state.pendingTurn = null;
          return;
        }
      }
      this.state.phase = 'active';
      this.state.pendingReplacement = null;
      this.state.shiftPrompt = null;
      this.state.pendingTurn = null;
      return;
    }
  }

  private finishBattleByFaint(): void {
    if (this.state.outcome !== null) return;
    if (!hasUsablePokemon(this.state, 'opponent')) {
      this.finishBattle('victory');
    } else {
      this.finishBattle('defeat');
    }
  }

  private finishBattle(kind: 'victory' | 'defeat'): void {
    if (this.state.outcome !== null) return;
    const opponentUsable = hasUsablePokemon(this.state, 'opponent');
    const finalKind: BattleOutcomeKind =
      kind === 'victory' && !opponentUsable
        ? 'victory'
        : kind === 'defeat'
          ? 'defeat'
          : kind;
    const trainerName = this.state.opponent.trainerName;
    const highestOpponentLevel = this.state.opponent.party.reduce(
      (highest, combatant) => Math.max(highest, combatant.level),
      0,
    );
    let prizeMoney = 0;
    if (
      finalKind === 'victory' &&
      this.state.kind === 'trainer' &&
      trainerName !== null
    ) {
      this.emit({
        kind: 'trainer-defeated',
        trainerName,
        message: `You defeated ${trainerName}!`,
      });
      const trainerKind: TrainerKind | null = this.state.opponent.trainerKind;
      const multiplier =
        trainerKind === 'gym' ||
        trainerKind === 'elite-four' ||
        trainerKind === 'champion' ||
        trainerKind === 'rival'
          ? 2
          : 1;
      prizeMoney = 50 * highestOpponentLevel * multiplier;
      this.emit({
        kind: 'prize-money',
        amount: prizeMoney,
        message: `You got ₽${prizeMoney} for winning!`,
      });
    }
    if (finalKind === 'defeat') {
      this.emit({ kind: 'defeat', message: 'You have no usable Pokémon!' });
    }
    if (this.state.kind === 'unique') {
      const retreatName = this.nameOf(this.active('opponent'));
      this.emit({
        kind: 'unique-retreat',
        name: retreatName,
        message: `${retreatName}'s presence fades... it will be there when you return.`,
      });
    }
    this.completeOutcome({
      kind: finalKind,
      winner: finalKind === 'victory' ? 'player' : 'opponent',
      uniqueRetreat: this.state.kind === 'unique',
      trainerName,
      prizeMoney,
      highestOpponentLevel,
      capture: null,
    });
  }

  private finishFlee(): void {
    if (this.state.outcome !== null) return;
    if (this.state.kind === 'unique') {
      const retreatName = this.nameOf(this.active('opponent'));
      this.emit({
        kind: 'unique-retreat',
        name: retreatName,
        message: `${retreatName}'s presence fades... it will be there when you return.`,
      });
    } else {
      this.emit({ kind: 'run-succeeded', message: 'Got away safely!' });
    }
    this.completeOutcome({
      kind: 'fled',
      winner: 'player',
      uniqueRetreat: this.state.kind === 'unique',
      trainerName: this.state.opponent.trainerName,
      prizeMoney: 0,
      highestOpponentLevel: this.state.opponent.party.reduce(
        (highest, combatant) => Math.max(highest, combatant.level),
        0,
      ),
      capture: null,
    });
  }

  private finishCapture(capture: {
    ballId: string;
    targetInstanceId: string;
    targetSpeciesId: string;
    caught: boolean;
    critical: boolean;
    shakes: number;
    checks: readonly boolean[];
    catchRate: number;
    shakeThreshold: number;
    criticalThreshold: number;
    ballMultiplier: number;
    ballGuaranteed: boolean;
    consumed: boolean;
  }): void {
    if (this.state.outcome !== null) return;
    this.completeOutcome({
      kind: 'captured',
      winner: 'player',
      uniqueRetreat: false,
      trainerName: this.state.opponent.trainerName,
      prizeMoney: 0,
      highestOpponentLevel: this.state.opponent.party.reduce(
        (highest, combatant) => Math.max(highest, combatant.level),
        0,
      ),
      capture,
    });
  }

  private completeOutcome(input: {
    kind: BattleOutcomeKind;
    winner: 'player' | 'opponent' | null;
    uniqueRetreat: boolean;
    trainerName: string | null;
    prizeMoney: number;
    highestOpponentLevel: number;
    capture: BattleOutcome['capture'];
  }): void {
    this.restoreAllTransforms();
    this.dispatchAfterBattle(input.kind);
    this.state.outcome = {
      kind: input.kind,
      winner: input.winner,
      uniqueRetreat: input.uniqueRetreat,
      turns: this.state.turn,
      trainerName: input.trainerName,
      prizeMoney: input.prizeMoney,
      highestOpponentLevel: input.highestOpponentLevel,
      defeatedOpponents: [...this.state.defeatedOpponents],
      playerParticipants: [...this.state.participants],
      capture: input.capture,
    };
    this.state.phase = 'ended';
    this.state.pendingTurn = null;
    this.state.pendingReplacement = null;
    this.state.shiftPrompt = null;
    this.state.switchTransfer = null;
  }

  // -- Switching -----------------------------------------------------------

  private performSwitchIn(side: BattleSideId, partyIndex: number): void {
    const sideState = this.side(side);
    const old = sideState.party[sideState.activeIndex];
    const incoming = sideState.party[partyIndex];
    if (
      old === undefined ||
      incoming === undefined ||
      partyIndex === sideState.activeIndex ||
      !isCombatantUsable(incoming)
    ) {
      return;
    }
    const oldFainted = !isCombatantUsable(old);
    const gasWasActive =
      !oldFainted &&
      !old.volatiles.some((volatile) => volatile.id === 'gastro-acid') &&
      this.abilitySuppressesAbilities(old);
    if (!oldFainted) {
      const switchOutEvent: BattleHookEvent = {
        hook: 'switch-out',
        side,
        combatant: old,
      };
      this.dispatchCombatantHooks(side, 'switch-out', switchOutEvent);
      if (side === 'player') {
        this.emit({
          kind: 'withdrawn',
          side,
          instanceId: old.instanceId,
          name: this.nameOf(old),
          message: `${this.nameOf(old)}, come back!`,
        });
      }
      old.statStages = emptyStatStages();
      old.volatiles = [];
      old.critStage = 0;
      old.display = null;
    }
    this.restoreTransform(old);
    old.switchOutRequested = false;
    old.lastMoveId = null;
    old.usedMoveIds = [];
    old.moveActions = 0;
    old.moveFailedThisTurn = false;
    old.lastMoveFailed = false;
    old.hurtThisTurn = false;
    old.statsRaisedThisTurn = false;
    old.statsLoweredThisTurn = false;
    old.newlySwitched = false;
    old.damageTakenThisTurn = null;
    old.lockedMove = null;
    sideState.activeIndex = partyIndex;
    incoming.statStages = emptyStatStages();
    incoming.volatiles = [];
    incoming.critStage = 0;
    incoming.lastMoveId = null;
    incoming.usedMoveIds = [];
    incoming.moveActions = 0;
    incoming.moveFailedThisTurn = false;
    incoming.lastMoveFailed = false;
    incoming.hurtThisTurn = false;
    incoming.statsRaisedThisTurn = false;
    incoming.statsLoweredThisTurn = false;
    incoming.newlySwitched = true;
    incoming.damageTakenThisTurn = null;
    incoming.lockedMove = null;
    incoming.display = null;
    incoming.switchOutRequested = false;
    const transfer = this.state.switchTransfer;
    if (transfer !== null && transfer.side === side) {
      incoming.statStages = { ...transfer.statStages };
      incoming.volatiles = transfer.volatiles.map((volatile) => ({
        ...volatile,
      }));
      incoming.critStage = transfer.critStage;
      this.state.switchTransfer = null;
    }
    this.emitSentOut(side, incoming);
    if (gasWasActive) this.restartAbilitiesAfterGas(side);
    if (
      side === 'player' &&
      !this.state.participants.includes(incoming.instanceId)
    ) {
      this.state.participants.push(incoming.instanceId);
    }
    this.applyEntryHazards(side);
    if (!isCombatantUsable(incoming)) return;
    const switchInEvent: BattleHookEvent = {
      hook: 'switch-in',
      side,
      combatant: incoming,
    };
    this.dispatchCombatantHooks(side, 'switch-in', switchInEvent, {
      sideEffects: true,
    });
  }

  private applyEntryHazards(side: BattleSideId): void {
    const sideState = this.side(side);
    const combatant = this.active(side);
    if (!isCombatantUsable(combatant)) return;
    const hazardEvent: CheckEntryHazardHookEvent = {
      hook: 'check-entry-hazard',
      side,
      combatant,
      immune: false,
    };
    this.dispatchCombatantHooks(side, 'check-entry-hazard', hazardEvent);
    if (hazardEvent.immune) return;
    const hazards = sideState.hazards;
    const rockDamage = stealthRockDamage(
      hazards,
      combatant.maxHp,
      typeEffectiveness(
        this.content.typeChart,
        'rock',
        combatant.types,
      ),
    );
    if (rockDamage > 0) {
      this.damageCombatant(side, rockDamage, { source: 'hazard' });
    }
    if (!isCombatantUsable(combatant)) return;
    if (!this.grounded(side)) return;
    const spikeDamage = spikesDamage(hazards, combatant.maxHp);
    if (spikeDamage > 0) {
      this.damageCombatant(side, spikeDamage, { source: 'hazard' });
    }
    if (!isCombatantUsable(combatant)) return;
    if (hazards['toxic-spikes'] > 0) {
      if (combatant.types.includes('poison')) {
        this.removeHazardFromSide(side, 'toxic-spikes');
      } else {
        const status = toxicSpikesStatus(hazards);
        if (status !== null) this.applyStatusTo(side, status);
      }
    }
    if (!isCombatantUsable(combatant)) return;
    const speedDrop = stickyWebSpeedDrop(hazards);
    if (speedDrop > 0) {
      this.changeStagesOn(side, { spe: -speedDrop });
    }
  }

  private triggerSelfSwitch(
    side: BattleSideId,
    transfer: boolean,
    volatileIds: readonly string[] | null = null,
  ): void {
    const active = this.active(side);
    if (!isCombatantUsable(active)) return;
    if (usableBenchIndexes(this.state, side).length === 0) return;
    if (transfer) {
      if (volatileIds === null) {
        this.state.switchTransfer = {
          side,
          statStages: { ...active.statStages },
          volatiles: active.volatiles.map((volatile) => ({ ...volatile })),
          critStage: active.critStage,
        };
      } else {
        this.state.switchTransfer = {
          side,
          statStages: emptyStatStages(),
          volatiles: active.volatiles
            .filter((volatile) => volatileIds.includes(volatile.id))
            .map((volatile) => ({ ...volatile })),
          critStage: 0,
        };
      }
    }
    if (side === 'player') {
      this.state.phase = 'replacement';
      this.state.pendingReplacement = { side: 'player', reason: 'self-switch' };
      this.state.shiftPrompt = null;
      return;
    }
    const nextIndex = usableBenchIndexes(this.state, side)[0];
    if (nextIndex !== undefined) this.performSwitchIn(side, nextIndex);
  }

  private triggerForcedSwitch(side: BattleSideId): void {
    const active = this.active(side);
    if (!isCombatantUsable(active)) return;
    if (
      active.volatiles.some(
        (volatile) => volatile.blocksForcedSwitch === true,
      )
    ) {
      return;
    }
    if (usableBenchIndexes(this.state, side).length === 0) return;
    const dragEvent: CheckDragOutHookEvent = {
      hook: 'check-drag-out',
      side,
      combatant: active,
      blocked: false,
    };
    this.dispatchCombatantHooks(side, 'check-drag-out', dragEvent, {
      volatile: false,
      sideEffects: false,
    });
    if (dragEvent.blocked) return;
    if (side === 'player') {
      this.state.phase = 'replacement';
      this.state.pendingReplacement = {
        side: 'player',
        reason: 'forced-switch',
      };
      this.state.shiftPrompt = null;
      return;
    }
    const nextIndex = usableBenchIndexes(this.state, side)[0];
    if (nextIndex !== undefined) this.performSwitchIn(side, nextIndex);
  }

  // -- Move execution ------------------------------------------------------

  private executeCalledMove(side: BattleSideId, moveId: string): void {
    const previous = this.currentMove;
    this.currentMove = null;
    this.calledMoveDepth += 1;
    if (previous !== null) previous.flags.calledOtherMove = true;
    try {
      this.executeMove(side, moveId, { called: true });
      this.side(side).actedThisTurn = true;
    } finally {
      this.calledMoveDepth -= 1;
      this.currentMove = previous;
    }
  }

  /**
   * Resolves a move-intercepting volatile such as Snatch. The intercepted
   * move's PP has already been spent; the volatile's owner uses the move
   * instead and the original action is cancelled.
   */
  private tryInterceptMove(current: ActiveMoveContext): boolean {
    if (this.moveCalledBySnatch) return false;
    const interceptorSide = otherSide(current.side);
    const interceptor = this.active(interceptorSide);
    if (!isCombatantUsable(interceptor)) return false;
    const index = interceptor.volatiles.findIndex(
      (volatile) => volatile.interceptMoveFlag !== undefined,
    );
    if (index < 0) return false;
    const volatile = interceptor.volatiles[index]!;
    const flag = volatile.interceptMoveFlag;
    if (
      flag === undefined ||
      !current.move.flags.some((entry) => entry === flag)
    ) {
      return false;
    }
    interceptor.volatiles.splice(index, 1);
    this.emit({
      kind: 'move-blocked',
      side: current.side,
      reason: 'snatch',
      moveId: current.move.id,
      message: `${this.nameOf(interceptor)} snatched ${this.nameOf(this.active(current.side))}'s ${current.move.name}!`,
    });
    if (this.calledMoveDepth === 0) {
      this.active(current.side).moveFailedThisTurn = true;
    }
    this.currentMove = null;
    this.moveCalledBySnatch = true;
    try {
      this.executeCalledMove(interceptorSide, current.move.id);
    } finally {
      this.moveCalledBySnatch = false;
    }
    this.currentMove = null;
    return true;
  }

  private substituteOn(side: BattleSideId): VolatileCondition | undefined {
    return this.active(side).volatiles.find(
      (volatile) => volatile.id === 'substitute',
    );
  }

  /**
   * A Substitute intercepts an opposing primary hit unless the move bypasses
   * substitutes (sound moves and the like). Field, side, and self-targeting
   * moves never pass through this gate.
   */
  private moveBlockedBySubstitute(
    move: MoveRecord,
    targetSide: BattleSideId,
  ): boolean {
    if (!moveTargetsOpponentActive(move)) return false;
    if (move.flags.includes('bypasssub')) return false;
    if (this.currentMove?.flags.infiltrates === true) return false;
    return this.substituteOn(targetSide) !== undefined;
  }

  /** True when a current move's target-directed effect must miss the target. */
  private targetEffectsBlocked(side: BattleSideId): boolean {
    const current = this.currentMove;
    if (current === null || !current.hitSubstitute) return false;
    return side === current.targetSide;
  }

  private executeMove(
    side: BattleSideId,
    requestedMoveId: string,
    options: {
      called?: boolean;
      locked?: boolean;
      interceptSwitch?: boolean;
    } = {},
  ): void {
    const active = this.active(side);
    if (!isCombatantUsable(active)) return;
    const targetSide = otherSide(side);
    const target = this.active(targetSide);
    if (!isCombatantUsable(target)) return;
    let move: MoveRecord;
    let moveSlot: { moveId: string; pp: number; maxPp: number } | null = null;
    let lockedContinuation = false;
    if (options.called === true) {
      const record = this.content.moves[requestedMoveId];
      if (record === undefined) return;
      move = record;
    } else if (options.locked === true) {
      const record = this.content.moves[requestedMoveId];
      if (record === undefined) return;
      move = record;
      lockedContinuation = true;
    } else {
      const usableSlots = active.moves.filter(
        (slot) =>
          slot.pp > 0 && this.content.moves[slot.moveId] !== undefined,
      );
      if (usableSlots.length === 0) {
        move = STRUGGLE_MOVE;
      } else {
        const slot = active.moves.find(
          (entry) => entry.moveId === requestedMoveId,
        );
        if (slot === undefined || slot.pp <= 0) return;
        const record = this.content.moves[slot.moveId];
        if (record === undefined) return;
        move = record;
        moveSlot = slot;
      }
    }
    if (options.called !== true) active.moveActions += 1;
    const modifiers: MoveModifiers = {
      power: move.basePower,
      accuracy: move.accuracy,
      type: move.type,
      category: move.category,
      contact: move.flags.includes('contact'),
      priority: this.effectiveMovePriority(side, move),
      critStage: move.critStage + active.critStage,
      ignoreAccuracy: false,
      ignoreTypeImmunity: false,
      ignoreSubstitute: false,
      respectTypeImmunity: false,
      defensiveStat: null,
      ignoreScreens: false,
      ignoreAttackerStages: false,
      ignoreDefenderStages: false,
      ignoreDefenderEvasion: false,
      ignoreProtect: false,
      tracksTarget: false,
      ppCost: 1,
      fail: false,
    };
    const flags = createMoveExecutionFlags();
    flags.continued = lockedContinuation;
    if (move.effect.kind === 'secondary') {
      flags.hasSecondary = true;
    }
    const current: ActiveMoveContext = {
      side,
      targetSide,
      move,
      modifiers,
      flags,
      hitIndex: 0,
      hitsPlanned: 1,
      hit: false,
      hitSubstitute: false,
      interceptSwitch: options.interceptSwitch === true,
      damageDealt: 0,
      critical: false,
    };
    this.currentMove = current;
    this.emit({
      kind: 'move-used',
      side,
      moveId: move.id,
      moveName: move.name,
      message: `${this.nameOf(active)} used ${move.name}!`,
    });
    const moveStartEvent: MoveStartHookEvent = {
      hook: 'move-start',
      side,
      targetSide,
      move,
      current,
      modifiers,
      flags,
    };
    this.dispatchCombatantHooks(side, 'move-start', moveStartEvent);
    // The target's ability may prepare for the incoming move (Unaware, ...).
    this.dispatchCombatantHooks(targetSide, 'move-start', moveStartEvent, {
      item: false,
      volatile: false,
      sideEffects: false,
    });
    this.runCurrentMoveHandler('move-start', moveStartEvent);
    this.runFieldEffectHooks('move-start', moveStartEvent, side);
    const opponentMoveEvent: CheckOpponentMoveHookEvent = {
      hook: 'check-opponent-move',
      side,
      targetSide,
      move,
      current,
      modifiers,
      flags,
    };
    this.dispatchCombatantHooks(
      targetSide,
      'check-opponent-move',
      opponentMoveEvent,
      {
        ability: false,
        item: false,
        volatile: true,
        sideEffects: false,
      },
    );

    if (flags.preventMove) {
      if (options.called !== true) active.moveFailedThisTurn = true;
      this.currentMove = null;
      return;
    }
    // Called moves (Sleep Talk, Snatch, ...) do not re-run the BeforeMove
    // checks; Showdown's useMove path is already inside the outer move.
    if (options.called !== true && !this.checkCanAct(active, side, move)) {
      active.moveFailedThisTurn = true;
      this.currentMove = null;
      return;
    }
    if (
      this.state.field.gravityTurns > 0 &&
      move.flags.includes('gravity')
    ) {
      if (options.called !== true) active.moveFailedThisTurn = true;
      this.emit({
        kind: 'move-blocked',
        side,
        reason: 'gravity',
        moveId: move.id,
        message: `${this.nameOf(active)} can't use ${move.name} because of gravity!`,
      });
      this.currentMove = null;
      return;
    }
    if (moveSlot !== null) {
      const cost = Math.max(1, Math.floor(modifiers.ppCost));
      moveSlot.pp = Math.max(0, moveSlot.pp - cost);
      if (!active.usedMoveIds.includes(move.id)) {
        active.usedMoveIds.push(move.id);
      }
      this.emit({
        kind: 'pp-spent',
        side,
        moveId: move.id,
        pp: moveSlot.pp,
        maxPp: moveSlot.maxPp,
      });
    }
    // Snatch intercepts moves flagged "snatch" after the attempted move's PP
    // is spent, then the snatcher uses the move itself.
    if (this.tryInterceptMove(current)) return;
    if (modifiers.fail) {
      current.flags.failed = true;
      this.emit({
        kind: 'move-failed',
        side,
        moveId: move.id,
        message: modifiers.failMessage ?? FAIL_MESSAGE,
      });
      flags.selfDestruct = false;
      this.finishMove(current);
      return;
    }

    const effectivePriority = Math.floor(modifiers.priority);
    if (
      moveTargetsOpponentActive(move) &&
      effectivePriority > 0 &&
      terrainBlocksPriority(
        this.state.field.terrain?.kind ?? null,
        this.grounded(targetSide),
      )
    ) {
      this.emit({
        kind: 'move-blocked',
        side,
        reason: 'psychic-terrain',
        moveId: move.id,
        message: `The Psychic Terrain protected ${this.nameOf(target)}!`,
      });
      this.finishMove(current);
      return;
    }

    if (!flags.skipImmunity) {
      const immunity = this.checkMoveImmunity(current);
      if (immunity.immune || immunity.miss === true) {
        if (immunity.miss === true) {
          this.emit({
            kind: 'move-missed',
            side,
            moveId: move.id,
            message:
              immunity.message ?? `${this.nameOf(active)}'s attack missed!`,
          });
          this.finishMove(current);
          return;
        }
        if (!immunity.silent) {
          this.emit({
            kind: 'move-immune',
            side,
            targetSide,
            moveId: move.id,
            message:
              immunity.message ??
              `It doesn't affect ${this.nameOf(target)}...`,
          });
        }
        this.finishMove(current);
        return;
      }

      if (!this.rollMoveAccuracy(active, target, current)) {
        flags.missed = true;
        this.emit({
          kind: 'move-missed',
          side,
          moveId: move.id,
          message: `${this.nameOf(active)}'s attack missed!`,
        });
        this.finishMove(current);
        return;
      }
    }
    current.hit = true;
    if (
      this.moveBlockedBySubstitute(move, targetSide) &&
      !modifiers.ignoreSubstitute
    ) {
      if (move.category === 'status') {
        current.flags.failed = true;
        this.emit({
          kind: 'move-failed',
          side,
          moveId: move.id,
          message: FAIL_MESSAGE,
        });
        this.finishMove(current);
        return;
      }
      current.hitSubstitute = true;
    }

    if (move.effect.kind === 'bespoke') {
      const implementation = this.handlers.get('move', move.effect.handlerId);
      if (implementation === undefined) {
        this.reportMissingHandler(
          'move',
          move.effect.handlerId,
          'move-effect',
          side,
          move.id,
        );
        current.flags.failed = true;
        this.emit({
          kind: 'move-failed',
          side,
          moveId: move.id,
          message: FAIL_MESSAGE,
        });
        this.finishMove(current);
        return;
      }
      if (implementation.hooks['move-effect'] === undefined) {
        this.reportMissingHook(
          'move',
          move.effect.handlerId,
          'move-effect',
          side,
          move.id,
        );
        current.flags.failed = true;
        this.emit({
          kind: 'move-failed',
          side,
          moveId: move.id,
          message: FAIL_MESSAGE,
        });
        this.finishMove(current);
        return;
      }
      const moveEffectEvent: MoveEffectHookEvent = {
        hook: 'move-effect',
        side,
        targetSide,
        move,
        current,
        modifiers,
        flags,
      };
      this.runCurrentMoveHandler('move-effect', moveEffectEvent);
    } else {
      this.executeDeclarativeEffect(current);
    }
    this.finishMove(current);
  }

  private checkCanAct(
    attacker: Combatant,
    side: BattleSideId,
    move: MoveRecord,
  ): boolean {
    const name = this.nameOf(attacker);
    const flinchIndex = attacker.volatiles.findIndex(
      (volatile) => volatile.id === 'flinch',
    );
    if (flinchIndex >= 0) {
      attacker.volatiles.splice(flinchIndex, 1);
      this.emit({
        kind: 'move-blocked',
        side,
        reason: 'flinch',
        moveId: move.id,
        message: `${name} flinched!`,
      });
      const flinchEvent: FlinchHookEvent = {
        hook: 'flinch',
        side,
        combatant: attacker,
      };
      this.dispatchCombatantHooks(side, 'flinch', flinchEvent);
      return false;
    }
    if (attacker.status === 'frz') {
      if (this.rng.nextInt(100) < FREEZE_THAW_CHANCE) {
        this.cureStatusFor(side, { message: `${name} thawed out!` });
      } else {
        this.emit({
          kind: 'move-blocked',
          side,
          reason: 'freeze',
          moveId: move.id,
          message: `${name} is frozen solid!`,
        });
        return false;
      }
    } else if (attacker.status === 'slp') {
      if (attacker.sleepTurns <= 0) {
        this.cureStatusFor(side, { message: `${name} woke up!` });
      } else {
        attacker.sleepTurns -= 1;
        this.emit({
          kind: 'move-blocked',
          side,
          reason: 'sleep',
          moveId: move.id,
          message: `${name} is fast asleep.`,
        });
        if (this.currentMove?.flags.sleepUsable !== true) return false;
      }
    } else if (attacker.status === 'par') {
      if (this.rng.nextInt(100) < PARALYSIS_SKIP_CHANCE) {
        this.emit({
          kind: 'move-blocked',
          side,
          reason: 'paralysis',
          moveId: move.id,
          message: `${name} is paralyzed! It can't move!`,
        });
        return false;
      }
    }
    if (attacker.volatiles.some((volatile) => volatile.id === 'confusion')) {
      this.emitMessage(`${name} is confused!`);
      if (this.rng.nextInt(100) < CONFUSION_SELF_HIT_CHANCE) {
        this.emit({
          kind: 'move-blocked',
          side,
          reason: 'confusion',
          moveId: move.id,
          message: 'It hurt itself in its confusion!',
        });
        const damage = this.computeConfusionDamage(attacker);
        this.damageCombatant(side, damage, { source: 'confusion' });
        return false;
      }
    }
    return true;
  }

  private computeConfusionDamage(attacker: Combatant): number {
    const attack = Math.floor(
      attacker.stats.atk * statStageMultiplier(attacker.statStages.atk),
    );
    const defense = Math.floor(
      attacker.stats.def * statStageMultiplier(attacker.statStages.def),
    );
    return calculateDamage({
      level: attacker.level,
      power: CONFUSION_POWER,
      attack,
      defense,
      critical: false,
      stab: 1,
      typeEffectiveness: 1,
      weather: 1,
      terrain: 1,
      randomPercent: this.rng.nextInt(16) + 85,
      burnApplies: attacker.status === 'brn',
      screen: 1,
      finalMultiplier: 1,
    });
  }

  private rollMoveAccuracy(
    attacker: Combatant,
    defender: Combatant,
    current: ActiveMoveContext,
  ): boolean {
    const modifiers = current.modifiers;
    if (modifiers.ignoreAccuracy || modifiers.accuracy === null) return true;
    let accuracy = moveAccuracyChance(
      modifiers.accuracy,
      modifiers.ignoreAttackerStages ? 0 : attacker.statStages.accuracy,
      modifiers.ignoreDefenderStages || modifiers.ignoreDefenderEvasion
        ? 0
        : defender.statStages.evasion,
    );
    const attackerEvent: ModifyAccuracyHookEvent = {
      hook: 'modify-accuracy',
      side: current.side,
      targetSide: current.targetSide,
      move: current.move,
      current,
      flags: current.flags,
      accuracy,
      attacker,
      defender,
    };
    this.dispatchCombatantHooks(
      current.side,
      'modify-accuracy',
      attackerEvent,
    );
    accuracy = attackerEvent.accuracy;
    const defenderEvent: ModifyAccuracyHookEvent = {
      hook: 'modify-accuracy',
      side: current.targetSide,
      targetSide: current.side,
      move: current.move,
      current,
      flags: current.flags,
      accuracy,
      attacker,
      defender,
    };
    this.dispatchCombatantHooks(
      current.targetSide,
      'modify-accuracy',
      defenderEvent,
      { ability: !this.shouldSuppressAbility(current.targetSide) },
    );
    accuracy = defenderEvent.accuracy;
    if (this.state.field.gravityTurns > 0 && Number.isFinite(accuracy)) {
      // Showdown's Gravity condition runs chainModify([6840, 4096]).
      accuracy = Math.floor((accuracy * 6840 + 2047) / 4096);
    }
    const chance = Math.max(0, Math.min(100, Math.floor(accuracy)));
    if (chance <= 0) return false;
    if (chance >= 100) return true;
    return this.rng.nextInt(100) < chance;
  }

  private checkMoveImmunity(current: ActiveMoveContext): MoveImmunityHookEvent {
    // Unseen Fist behaves like Showdown deleting the move's `protect` flag:
    // every Protect-style handler gates on that flag, so a filtered view of
    // the move is enough to bypass protection without mutating content.
    const immunityMove: MoveRecord =
      current.modifiers.ignoreProtect &&
      current.move.flags.includes('protect')
        ? {
            ...current.move,
            flags: current.move.flags.filter((flag) => flag !== 'protect'),
          }
        : current.move;
    if (!moveTargetsOpponentActive(current.move)) {
      return {
        hook: 'move-immunity',
        side: current.side,
        targetSide: current.targetSide,
        move: immunityMove,
        current,
        flags: current.flags,
        immune: false,
        silent: false,
      };
    }
    const defender = this.active(current.targetSide);
    const statusIgnoresImmunity =
      current.move.category === 'status' &&
      current.modifiers.respectTypeImmunity !== true;
    const immunityBypassed =
      current.modifiers.ignoreTypeImmunity ||
      statusIgnoresImmunity ||
      current.move.id === STRUGGLE_MOVE_ID;
    let initial = false;
    if (!immunityBypassed) {
      const rawTypeImmune =
        typeEffectiveness(
          this.content.typeChart,
          current.modifiers.type,
          this.defenderTypesForMove(
            current.modifiers.type,
            current.targetSide,
            defender.types,
          ),
        ) === 0;
      const typeEvent: CheckTypeImmunityHookEvent = {
        hook: 'check-type-immunity',
        side: current.targetSide,
        sourceSide: current.side,
        move: current.move,
        target: defender,
        immune: rawTypeImmune,
      };
      this.dispatchCombatantHooks(
        current.targetSide,
        'check-type-immunity',
        typeEvent,
        { sideEffects: true },
      );
      if (rawTypeImmune && !typeEvent.immune) {
        // Ring Target negates the holder's type immunity; the damage formula
        // then ignores only the zero entries of the type chart.
        current.modifiers.ignoreTypeImmunity = true;
      }
      initial = typeEvent.immune;
    }
    const attackerEvent: MoveImmunityHookEvent = {
      hook: 'move-immunity',
      side: current.side,
      targetSide: current.targetSide,
      move: immunityMove,
      current,
      flags: current.flags,
      immune: initial,
      silent: false,
    };
    this.dispatchCombatantHooks(
      current.side,
      'move-immunity',
      attackerEvent,
    );
    const defenderEvent: MoveImmunityHookEvent = {
      hook: 'move-immunity',
      side: current.targetSide,
      targetSide: current.side,
      move: immunityMove,
      current,
      flags: current.flags,
      immune: attackerEvent.immune,
      silent: attackerEvent.silent,
      ...(attackerEvent.miss === undefined
        ? {}
        : { miss: attackerEvent.miss }),
      ...(attackerEvent.message === undefined
        ? {}
        : { message: attackerEvent.message }),
    };
    this.dispatchCombatantHooks(
      current.targetSide,
      'move-immunity',
      defenderEvent,
      {
        ability: !this.shouldSuppressAbility(current.targetSide),
        sideEffects: true,
      },
    );
    // A bespoke move may need to override the target's ability/item immunity
    // itself (Thousand Arrows ignores Levitate and Air Balloon). The move's
    // own hook runs after the target's so it can clear that immunity.
    const moveHandlerEvent: MoveImmunityHookEvent = {
      hook: 'move-immunity',
      side: current.side,
      targetSide: current.targetSide,
      move: immunityMove,
      current,
      flags: current.flags,
      immune: defenderEvent.immune,
      silent: defenderEvent.silent,
      ...(defenderEvent.miss === undefined
        ? {}
        : { miss: defenderEvent.miss }),
      ...(defenderEvent.message === undefined
        ? {}
        : { message: defenderEvent.message }),
    };
    this.runCurrentMoveHandler('move-immunity', moveHandlerEvent);
    defenderEvent.immune = moveHandlerEvent.immune;
    defenderEvent.silent = moveHandlerEvent.silent;
    if (moveHandlerEvent.miss !== undefined) {
      defenderEvent.miss = moveHandlerEvent.miss;
    }
    if (moveHandlerEvent.message !== undefined) {
      defenderEvent.message = moveHandlerEvent.message;
    }
    return defenderEvent;
  }

  private applyCurrentMoveDamage(): MoveDamageResult {
    const current = this.currentMove;
    if (current === null) {
      throw new Error('No move is being resolved.');
    }
    const attacker = this.active(current.side);
    const defender = this.active(current.targetSide);
    if (!isCombatantUsable(defender)) {
      return {
        damage: 0,
        critical: false,
        effectiveness: 0,
        fainted: true,
      };
    }
    const move = current.move;
    const modifiers = current.modifiers;
    if (modifiers.power === null || modifiers.power <= 0) {
      return {
        damage: 0,
        critical: false,
        effectiveness: 0,
        fainted: defender.fainted,
      };
    }

    const attackerCrit: ModifyCritHookEvent = {
      hook: 'modify-crit',
      side: current.side,
      targetSide: current.targetSide,
      move,
      current,
      flags: current.flags,
      critStage: modifiers.critStage,
      attacker,
      defender,
      blocked: false,
    };
    this.dispatchCombatantHooks(current.side, 'modify-crit', attackerCrit);
    const defenderCrit: ModifyCritHookEvent = {
      hook: 'modify-crit',
      side: current.targetSide,
      targetSide: current.side,
      move,
      current,
      flags: current.flags,
      critStage: attackerCrit.critStage,
      attacker,
      defender,
      blocked: attackerCrit.blocked,
    };
    this.dispatchCombatantHooks(
      current.targetSide,
      'modify-crit',
      defenderCrit,
      {
        ability: !this.shouldSuppressAbility(current.targetSide),
        sideEffects: true,
      },
    );
    const threshold = criticalHitThreshold(defenderCrit.critStage);
    let critical = false;
    if (!defenderCrit.blocked) {
      critical = threshold === 0 || this.rng.nextInt(threshold) === 0;
    }
    current.critical = critical;

    const isStruggle = move.id === STRUGGLE_MOVE_ID;
    const moveType = modifiers.type;
    const category = modifiers.category;
    const attackStat = category === 'physical' ? 'atk' : 'spa';
    const defenseStat =
      modifiers.defensiveStat ?? (category === 'physical' ? 'def' : 'spd');
    const attackStage = modifiers.ignoreAttackerStages
      ? 0
      : critical && attacker.statStages[attackStat] < 0
        ? 0
        : attacker.statStages[attackStat];
    const defenseStage = modifiers.ignoreDefenderStages
      ? 0
      : critical && defender.statStages[defenseStat] > 0
        ? 0
        : defender.statStages[defenseStat];
    const attack = Math.floor(
      attacker.stats[attackStat] * statStageMultiplier(attackStage),
    );
    // Showdown's sun/rain damage modifier reads the defender's effective
    // weather, which Utility Umbrella can override for its holder.
    const weather = this.effectiveWeatherForSide(current.targetSide);
    const terrain = this.state.field.terrain?.kind ?? null;
    // Wonder Room swaps the stored defensive stat, but the stat stage used
    // stays the one named by the move's defensive stat.
    const wonderRoom = this.state.field.wonderRoomTurns > 0;
    const defenseValueStat = wonderRoom
      ? defenseStat === 'def'
        ? 'spd'
        : 'def'
      : defenseStat;
    let defense = Math.floor(
      defender.stats[defenseValueStat] * statStageMultiplier(defenseStage),
    );
    defense = Math.floor(
      defense *
        weatherDefenseMultiplier(
          weather,
          defenseStat === 'def' ? 'physical' : 'special',
          defender.types,
        ),
    );
    let power = modifiers.power;
    if (!isStruggle) {
      power = Math.floor(
        power *
          terrainMovePowerMultiplier(
            terrain,
            move.id,
            this.grounded(current.side),
          ),
      );
    }
    const stab = isStruggle
      ? 1
      : stabMultiplier(moveType, attacker.types);
    const rawEffectiveness = isStruggle
      ? 1
      : typeEffectiveness(
          this.content.typeChart,
          moveType,
          this.defenderTypesForMove(moveType, current.targetSide, defender.types),
          { ignoreImmunity: modifiers.ignoreTypeImmunity },
        );
    const effectiveness = rawEffectiveness;
    const weatherMultiplier = isStruggle
      ? 1
      : weatherDamageMultiplier(weather, moveType);
    const terrainMultiplier = isStruggle
      ? 1
      : terrainDamageMultiplier(
          terrain,
          moveType,
          this.grounded(current.side),
          this.grounded(current.targetSide),
        );
    const burnApplies =
      burnDamageMultiplier(category, attacker.status) !== 1;
    const screen = modifiers.ignoreScreens
      ? 1
      : screenDamageMultiplier(
          this.side(current.targetSide).screens,
          category,
          critical,
        );
    const damageState: DamageModifierState = {
      power,
      attack,
      defense,
      stab,
      typeEffectiveness: effectiveness,
      weather: weatherMultiplier,
      terrain: terrainMultiplier,
      burnApplies,
      screen,
      finalMultiplier: 1,
      critical,
      auraApplied: false,
    };
    const attackerDamage: ModifyDamageHookEvent = {
      hook: 'modify-damage',
      side: current.side,
      targetSide: current.targetSide,
      move,
      current,
      flags: current.flags,
      critical,
      attacker,
      defender,
      damage: damageState,
    };
    this.dispatchCombatantHooks(
      current.side,
      'modify-damage',
      attackerDamage,
    );
    const defenderDamage: ModifyDamageHookEvent = {
      hook: 'modify-damage',
      side: current.targetSide,
      targetSide: current.side,
      move,
      current,
      flags: current.flags,
      critical,
      attacker,
      defender,
      damage: damageState,
    };
    this.dispatchCombatantHooks(
      current.targetSide,
      'modify-damage',
      defenderDamage,
      { ability: !this.shouldSuppressAbility(current.targetSide) },
    );
    this.runCurrentMoveHandler('modify-damage', attackerDamage);
    this.runFieldEffectHooks('modify-damage', attackerDamage, current.side);
    current.effectiveness = damageState.typeEffectiveness;

    if (damageState.typeEffectiveness <= 0) {
      return {
        damage: 0,
        critical,
        effectiveness: damageState.typeEffectiveness,
        fainted: defender.fainted,
      };
    }
    const damage = calculateDamage({
      level: attacker.level,
      power: damageState.power,
      attack: damageState.attack,
      defense: damageState.defense,
      critical: damageState.critical,
      stab: damageState.stab,
      typeEffectiveness: damageState.typeEffectiveness,
      weather: damageState.weather,
      terrain: damageState.terrain,
      randomPercent: this.rng.nextInt(16) + 85,
      burnApplies: damageState.burnApplies,
      screen: damageState.screen,
      finalMultiplier: damageState.finalMultiplier,
    });
    if (damage <= 0) {
      return {
        damage: 0,
        critical,
        effectiveness: damageState.typeEffectiveness,
        fainted: defender.fainted,
      };
    }
    if (critical) {
      attacker.criticalHitsLanded = (attacker.criticalHitsLanded ?? 0) + 1;
      this.emit({
        kind: 'critical-hit',
        side: current.side,
        targetSide: current.targetSide,
        moveId: move.id,
        message: 'A critical hit!',
      });
    }
    if (damageState.typeEffectiveness > 1) {
      this.emit({
        kind: 'effectiveness',
        side: current.side,
        targetSide: current.targetSide,
        moveId: move.id,
        effectiveness: 'super-effective',
        message: "It's super effective!",
      });
    } else if (damageState.typeEffectiveness < 1) {
      this.emit({
        kind: 'effectiveness',
        side: current.side,
        targetSide: current.targetSide,
        moveId: move.id,
        effectiveness: 'not-very-effective',
        message: "It's not very effective...",
      });
    }
    const dealt = this.damageCombatant(current.targetSide, damage, {
      source: 'move',
      sourceSide: current.side,
      moveId: move.id,
    });
    current.damageDealt += dealt;
    if (
      dealt > 0 &&
      defender.status === 'frz' &&
      isCombatantUsable(defender) &&
      (moveType === 'fire' || move.flags.includes('defrost'))
    ) {
      this.cureStatusFor(current.targetSide, {
        message: statusCuredMessage(this.nameOf(defender), 'frz'),
      });
    }
    return {
      damage: dealt,
      critical,
      effectiveness: damageState.typeEffectiveness,
      fainted: defender.fainted,
    };
  }

  /**
   * Applies a move's damage as if resolved later by a specific combatant.
   * Used by delayed attacks such as Future Sight; no PP or move narration.
   */
  private resolveDelayedMoveDamage(
    sourceSide: BattleSideId,
    sourceInstanceId: string,
    targetSide: BattleSideId,
    moveId: string,
  ): MoveDamageResult | null {
    const move = this.content.moves[moveId];
    if (move === undefined) return null;
    const sourceSideState = this.side(sourceSide);
    const sourceIndex = sourceSideState.party.findIndex(
      (combatant) => combatant.instanceId === sourceInstanceId,
    );
    if (sourceIndex < 0) return null;
    const source = sourceSideState.party[sourceIndex]!;
    if (!isCombatantUsable(this.active(targetSide))) return null;
    const previousCurrent = this.currentMove;
    const previousActiveIndex = sourceSideState.activeIndex;
    const modifiers: MoveModifiers = {
      power: move.basePower,
      accuracy: move.accuracy,
      type: move.type,
      category: move.category,
      contact: move.flags.includes('contact'),
      priority: move.priority,
      critStage: move.critStage + source.critStage,
      ignoreAccuracy: true,
      ignoreTypeImmunity: false,
      ignoreSubstitute: false,
      respectTypeImmunity: false,
      defensiveStat: null,
      ignoreScreens: false,
      ignoreAttackerStages: false,
      ignoreDefenderStages: false,
      ignoreDefenderEvasion: false,
      ignoreProtect: false,
      tracksTarget: false,
      ppCost: 1,
      fail: false,
    };
    const current: ActiveMoveContext = {
      side: sourceSide,
      targetSide,
      move,
      modifiers,
      flags: createMoveExecutionFlags(),
      hitIndex: 0,
      hitsPlanned: 1,
      hit: true,
      hitSubstitute: false,
      interceptSwitch: false,
      damageDealt: 0,
      critical: false,
    };
    sourceSideState.activeIndex = sourceIndex;
    this.currentMove = current;
    try {
      return this.applyCurrentMoveDamage();
    } finally {
      sourceSideState.activeIndex = previousActiveIndex;
      this.currentMove = previousCurrent;
    }
  }

  private executeDeclarativeEffect(current: ActiveMoveContext): void {
    const move = current.move;
    const side = current.side;
    const targetSide = current.targetSide;
    const attacker = this.active(side);
    const target = this.active(targetSide);
    const effect = move.effect;
    if (effect.kind === 'secondary') current.flags.hasSecondary = true;
    if (moveIsDamaging(move)) {
      if (effect.kind === 'multi-hit') {
        let baseHits: number;
        if (effect.min === effect.max) {
          baseHits = effect.min;
        } else if (effect.min === 2 && effect.max === 5) {
          const roll = this.rng.nextInt(100);
          baseHits = roll < 35 ? 2 : roll < 70 ? 3 : roll < 85 ? 4 : 5;
        } else {
          baseHits =
            effect.min + this.rng.nextInt(effect.max - effect.min + 1);
        }
        const hitEvent: ModifyMultiHitHookEvent = {
          hook: 'modify-multi-hit',
          side,
          targetSide,
          move,
          current,
          flags: current.flags,
          hits: baseHits,
        };
        this.dispatchCombatantHooks(side, 'modify-multi-hit', hitEvent);
        const hits = Math.max(1, Math.min(10, Math.floor(hitEvent.hits)));
        current.hitsPlanned = hits;
        let landed = 0;
        for (let index = 0; index < hits; index += 1) {
          if (!isCombatantUsable(target)) break;
          current.hitIndex = index;
          const result = this.applyCurrentMoveDamage();
          if (result.damage > 0) landed += 1;
          if (target.fainted) break;
        }
        current.hitIndex = 0;
        if (landed >= 2) {
          this.emit({
            kind: 'multi-hit',
            side,
            hits: landed,
            message: `Hit ${landed} times!`,
          });
        }
        return;
      }
      const dealt = this.applyCurrentMoveDamage();
      if (dealt.damage > 0) {
        if (effect.kind === 'drain') {
          const healed = Math.max(
            1,
            Math.floor(
              (dealt.damage * effect.fraction[0]) / effect.fraction[1],
            ),
          );
          if (isCombatantUsable(attacker)) {
            this.healCombatant(side, healed, {
              source: 'drain',
              effectId: 'drain',
            });
          }
        } else if (effect.kind === 'recoil') {
          this.applyRecoil(
            side,
            dealt.damage,
            effect.fraction,
            move.id,
          );
        } else if (effect.kind === 'secondary') {
          if (isCombatantUsable(target) && !current.hitSubstitute) {
            this.applySecondaryEffect(current, effect.secondary);
          }
        }
      }
      if (effect.kind === 'self-switch') {
        current.flags.selfSwitchRequested = true;
      } else if (
        effect.kind === 'forced-switch' &&
        !current.hitSubstitute
      ) {
        current.flags.forceTargetSwitch = true;
      }
      if (move.id === STRUGGLE_MOVE_ID && dealt.damage > 0) {
        this.applyRecoil(side, dealt.damage, [1, 4], move.id);
      }
      return;
    }

    switch (effect.kind) {
      case 'status': {
        const targetForStatus = moveTargetsSelf(move) ? side : targetSide;
        const applied = this.applyStatusTo(targetForStatus, effect.condition, {
          sourceSide: side,
        });
        if (!applied) {
          current.flags.failed = true;
          this.emit({
            kind: 'move-failed',
            side,
            moveId: move.id,
            message: FAIL_MESSAGE,
          });
        }
        return;
      }
      case 'stat-stage': {
        const targetForStage = moveTargetsSelf(move) ? side : targetSide;
        const target = this.active(targetForStage);
        const before = { ...target.statStages };
        this.changeStagesOn(targetForStage, effect.boosts, {
          sourceSide: side,
        });
        const changed = BATTLE_STAT_KEYS.some(
          (stat) =>
            effect.boosts[stat] !== undefined &&
            target.statStages[stat] !== before[stat],
        );
        if (!changed) current.flags.failed = true;
        return;
      }
      case 'heal': {
        const healed = Math.max(
          1,
          Math.floor(
            (attacker.maxHp * effect.fraction[0]) / effect.fraction[1],
          ),
        );
        if (this.healCombatant(side, healed, { source: 'move' }) === 0) {
          current.flags.failed = true;
          this.emit({
            kind: 'move-failed',
            side,
            moveId: move.id,
            message: FAIL_MESSAGE,
          });
        }
        return;
      }
      case 'weather': {
        if (this.state.field.weather?.kind === effect.weather) {
          current.flags.failed = true;
          this.emit({
            kind: 'move-failed',
            side,
            moveId: move.id,
            message: FAIL_MESSAGE,
          });
          return;
        }
        this.changeWeather(side, effect.weather, DEFAULT_WEATHER_TURNS);
        return;
      }
      case 'terrain': {
        if (this.state.field.terrain?.kind === effect.terrain) {
          current.flags.failed = true;
          this.emit({
            kind: 'move-failed',
            side,
            moveId: move.id,
            message: FAIL_MESSAGE,
          });
          return;
        }
        this.changeTerrain(side, effect.terrain, DEFAULT_TERRAIN_TURNS);
        return;
      }
      case 'hazard': {
        if (!this.addHazardToSide(otherSide(side), effect.hazard)) {
          current.flags.failed = true;
          this.emit({
            kind: 'move-failed',
            side,
            moveId: move.id,
            message: FAIL_MESSAGE,
          });
        }
        return;
      }
      case 'screen': {
        if (!this.addScreenToSide(side, effect.screen, DEFAULT_SCREEN_TURNS)) {
          current.flags.failed = true;
          this.emit({
            kind: 'move-failed',
            side,
            moveId: move.id,
            message: FAIL_MESSAGE,
          });
        }
        return;
      }
      case 'self-switch': {
        current.flags.selfSwitchRequested = true;
        return;
      }
      case 'forced-switch': {
        if (
          isCombatantUsable(target) &&
          usableBenchIndexes(this.state, targetSide).length > 0
        ) {
          current.flags.forceTargetSwitch = true;
        } else {
          current.flags.failed = true;
          this.emit({
            kind: 'move-failed',
            side,
            moveId: move.id,
            message: FAIL_MESSAGE,
          });
        }
        return;
      }
      default: {
        current.flags.failed = true;
        this.emit({
          kind: 'move-failed',
          side,
          moveId: move.id,
          message: FAIL_MESSAGE,
        });
      }
    }
  }

  private applyRecoil(
    side: BattleSideId,
    damage: number,
    fraction: readonly [number, number],
    moveId: string,
  ): void {
    const attacker = this.active(side);
    if (!isCombatantUsable(attacker)) return;
    const amount = Math.max(
      1,
      Math.floor((damage * fraction[0]) / fraction[1]),
    );
    this.emit({
      kind: 'recoil',
      side,
      message: `${this.nameOf(attacker)} was hurt by recoil!`,
    });
    this.damageCombatant(side, amount, {
      source: 'recoil',
      sourceSide: otherSide(side),
      moveId,
    });
  }

  private applySecondaryEffect(
    current: ActiveMoveContext,
    secondary: MoveSecondary,
  ): void {
    if (current.flags.suppressSecondary) return;
    const target = this.active(current.targetSide);
    if (!isCombatantUsable(target)) return;
    if (
      !this.trySecondaryRoll(
        current.side,
        secondary.chance,
        secondary.selfBoosts !== undefined,
      )
    ) {
      return;
    }
    if (secondary.status !== undefined) {
      this.applyStatusTo(current.targetSide, secondary.status, {
        sourceSide: current.side,
      });
    } else if (secondary.boosts !== undefined) {
      this.changeStagesOn(current.targetSide, secondary.boosts, {
        sourceSide: current.side,
      });
    } else if (secondary.selfBoosts !== undefined) {
      this.changeStagesOn(current.side, secondary.selfBoosts, {
        sourceSide: current.side,
      });
    } else if (secondary.flinch === true) {
      this.setVolatileOn(current.targetSide, {
        id: 'flinch',
        turnsRemaining: 1,
      });
    }
  }

  /**
   * Runs the secondary-effect gates (user's chance modifiers and target's
   * blockers) and rolls the final percentage. Applicability of the effect is
   * left to the caller.
   */
  private trySecondaryRoll(
    side: BattleSideId,
    chance: number,
    selfTargeted = false,
  ): boolean {
    const current = this.currentMove;
    if (current === null) return false;
    if (current.flags.suppressSecondary) return false;
    const targetSide = otherSide(side);
    const chanceEvent: ModifySecondaryChanceHookEvent = {
      hook: 'modify-secondary-chance',
      side,
      targetSide,
      move: current.move,
      current,
      flags: current.flags,
      chance,
    };
    this.dispatchCombatantHooks(side, 'modify-secondary-chance', chanceEvent);
    const blockEvent: BlockSecondaryHookEvent = {
      hook: 'block-secondary',
      side: targetSide,
      targetSide: side,
      move: current.move,
      current,
      flags: current.flags,
      selfTargeted,
      blocked: false,
    };
    this.dispatchCombatantHooks(targetSide, 'block-secondary', blockEvent, {
      ability: !this.shouldSuppressAbility(targetSide),
    });
    if (blockEvent.blocked) return false;
    const value = Math.max(
      1,
      Math.min(100, Math.floor(chanceEvent.chance)),
    );
    return this.rng.nextInt(100) < value;
  }

  private finishMove(current: ActiveMoveContext): void {
    if (this.calledMoveDepth === 0) {
      this.active(current.side).moveFailedThisTurn =
        current.flags.failed || !current.hit || current.modifiers.fail;
    }
    const endEvent: BattleHookEvent = {
      hook: 'move-end',
      side: current.side,
      targetSide: current.targetSide,
      move: current.move,
      current,
      modifiers: current.modifiers,
      flags: current.flags,
    };
    this.dispatchCombatantHooks(current.side, 'move-end', endEvent);
    this.runCurrentMoveHandler('move-end', endEvent);
    if (this.calledMoveDepth === 0 && this.state.outcome === null) {
      const observerSide = otherSide(current.side);
      const observed: BattleHookEvent = {
        hook: 'move-observed',
        side: observerSide,
        targetSide: current.side,
        move: current.move,
        current,
        flags: current.flags,
      };
      this.dispatchCombatantHooks(observerSide, 'move-observed', observed);
    }
    if (this.calledMoveDepth === 0) {
      this.active(current.side).lastMoveId = current.move.id;
    }
    if (!current.flags.calledOtherMove) {
      this.state.lastMoveId = current.move.id;
      const succeeded =
        current.hit &&
        (current.move.category === 'status' || current.damageDealt > 0);
      this.state.lastSuccessfulMoveId = succeeded ? current.move.id : null;
    }
    if (current.flags.continued) {
      const lockedCombatant = this.active(current.side);
      const lock = lockedCombatant.lockedMove;
      if (lock !== null && lock.moveId === current.move.id) {
        lock.turnsRemaining -= 1;
        if (lock.turnsRemaining <= 0) lockedCombatant.lockedMove = null;
      }
    }
    const flags = current.flags;
    if (flags.selfDestruct) {
      // Self-destructing moves faint the user once the move has resolved.
      // Deferring until here keeps the user's stat stages and crit stage
      // during damage, while a miss, immunity, or protection still costs HP.
      const user = this.active(current.side);
      if (isCombatantUsable(user)) this.handleFaint(current.side, user);
    }
    const canSwitch =
      this.bothSidesUsable() &&
      this.state.phase === 'active' &&
      this.state.outcome === null;
    this.currentMove = null;
    if (!canSwitch) return;
    // A target-side reaction (Red Card) forces the move's user out. It wins
    // over the user's own self-switch (U-turn and similar) so the attacker is
    // only replaced once.
    if (flags.forceUserSwitch) {
      this.triggerForcedSwitch(current.side);
      return;
    }
    if (flags.selfSwitchRequested) {
      this.triggerSelfSwitch(
        current.side,
        flags.selfSwitchTransfer,
        flags.selfSwitchVolatileIds,
      );
    }
    if (flags.forceTargetSwitch) {
      this.triggerForcedSwitch(current.targetSide);
    }
  }

  private applyVolatileResiduals(
    side: BattleSideId,
    active: Combatant,
  ): void {
    for (const volatile of [...active.volatiles]) {
      if (!isCombatantUsable(active)) return;
      if (volatile.id === 'flinch') {
        this.removeVolatileFrom(side, 'flinch');
        continue;
      }
      if (volatile.id === 'confusion') {
        if (volatile.turnsRemaining !== undefined) {
          volatile.turnsRemaining -= 1;
          if (volatile.turnsRemaining <= 0) {
            this.removeVolatileFrom(side, 'confusion');
            this.emitMessage(
              `${this.nameOf(active)} snapped out of its confusion!`,
            );
          }
        }
        continue;
      }
      if (volatile.handlerId === undefined) continue;
      const volatileKind = volatile.handlerKind ?? 'move';
      const implementation = this.handlers.get(
        volatileKind,
        volatile.handlerId,
      );
      if (implementation === undefined) {
        this.reportMissingHandler(
          volatileKind,
          volatile.handlerId,
          'volatile-turn-end',
          side,
        );
      } else {
        const event: VolatileExpiryHookEvent = {
          hook: 'volatile-turn-end',
          side,
          volatile,
        };
        runHandlerHook(
          implementation,
          'volatile-turn-end',
          this.createContext(side),
          event,
        );
      }
      if (!active.volatiles.includes(volatile)) continue;
      if (volatile.turnsRemaining !== undefined) {
        volatile.turnsRemaining -= 1;
        if (volatile.turnsRemaining <= 0) {
          this.removeVolatileFrom(side, volatile.id);
        }
      }
    }
  }

  // -- Damage, healing, status, stages, forms ------------------------------

  private damageCombatant(
    side: BattleSideId,
    amount: number,
    options: HandlerDamageOptions = {},
  ): number {
    const sideState = this.side(side);
    const partyIndex = options.partyIndex ?? sideState.activeIndex;
    const target = sideState.party[partyIndex];
    if (
      target === undefined ||
      !isCombatantUsable(target) ||
      amount <= 0
    ) {
      return 0;
    }
    const source: DamageSource = options.source ?? 'other';
    const move =
      options.moveId === undefined
        ? undefined
        : options.moveId === STRUGGLE_MOVE_ID
          ? STRUGGLE_MOVE
          : this.content.moves[options.moveId];
    const isActive = partyIndex === sideState.activeIndex;
    const current = this.currentMove ?? undefined;
    if (
      isActive &&
      current !== undefined &&
      current.hitSubstitute &&
      side === current.targetSide &&
      (options.source ?? 'other') === 'move' &&
      options.sourceSide !== undefined &&
      options.sourceSide !== side
    ) {
      const substitute = target.volatiles.find(
        (volatile) => volatile.id === 'substitute',
      );
      if (substitute !== undefined) {
        const incoming = Math.max(0, Math.floor(amount));
        const substituteHp = Math.max(0, substitute.data ?? 0);
        const absorbed = Math.min(incoming, substituteHp);
        substitute.data = substituteHp - absorbed;
        if (substitute.data <= 0) {
          this.removeVolatileFrom(side, 'substitute');
          this.emitMessage(
            `${this.nameOf(target)}'s substitute faded!`,
          );
        } else {
          this.emitMessage(
            `The substitute took damage for ${this.nameOf(target)}!`,
          );
        }
        return absorbed;
      }
    }
    let damage = Math.floor(amount);
    if (isActive) {
      const before: BeforeDamageHookEvent = {
        hook: 'before-damage',
        side,
        ...(options.sourceSide === undefined
          ? {}
          : { sourceSide: options.sourceSide }),
        ...(move === undefined ? {} : { move }),
        source,
        ...(current === undefined ? {} : { current }),
        target,
        amount: damage,
        remainingHp: target.hp,
        maxHp: target.maxHp,
        preventFaint: false,
      };
      this.dispatchCombatantHooks(side, 'before-damage', before, {
        ability: !this.shouldSuppressAbility(side),
      });
      damage = before.amount;
      if (before.preventFaint) {
        damage = Math.min(damage, Math.max(0, target.hp - 1));
      }
    }
    if (damage <= 0 || !isCombatantUsable(target)) return 0;
    const actual = Math.min(damage, target.hp);
    if (actual <= 0) return 0;
    target.hp -= actual;
    target.hurtThisTurn = true;
    if (source === 'recoil') {
      target.recoilDamageTaken = (target.recoilDamageTaken ?? 0) + actual;
    }
    if (
      options.source === 'move' &&
      options.sourceSide !== undefined &&
      options.sourceSide !== side &&
      move !== undefined &&
      move.category !== 'status'
    ) {
      target.maxHitTaken = Math.max(target.maxHitTaken ?? 0, actual);
    }
    if (
      options.source === 'move' &&
      options.sourceSide !== undefined &&
      options.sourceSide !== side &&
      move !== undefined &&
      move.category !== 'status'
    ) {
      target.damageTakenThisTurn = {
        amount: actual,
        category: move.category,
        sourceSide: options.sourceSide,
      };
      target.timesAttacked += 1;
    }
    this.emit({
      kind: 'damage',
      side,
      amount: actual,
      remainingHp: target.hp,
      maxHp: target.maxHp,
      source,
      ...(options.moveId === undefined ? {} : { moveId: options.moveId }),
    });
    if (target.hp <= 0) {
      target.hp = 0;
      this.handleFaint(side, target, {
        amount: actual,
        source,
        ...(options.sourceSide === undefined
          ? {}
          : { sourceSide: options.sourceSide }),
        ...(move === undefined ? {} : { move }),
      });
      if (
        options.sourceSide !== undefined &&
        options.sourceSide !== side
      ) {
        const afterFaint: AfterFaintHookEvent = {
          hook: 'after-faint',
          side,
          sourceSide: options.sourceSide,
          target,
          source,
          ...(move === undefined ? {} : { move }),
        };
        this.dispatchCombatantHooks(
          options.sourceSide,
          'after-faint',
          afterFaint,
        );
      }
      return actual;
    }
    if (isActive) {
      const after: AfterDamageHookEvent = {
        hook: 'after-damage',
        side,
        ...(options.sourceSide === undefined
          ? {}
          : { sourceSide: options.sourceSide }),
        ...(move === undefined ? {} : { move }),
        source,
        ...(current === undefined ? {} : { current }),
        target,
        amount: actual,
        remainingHp: target.hp,
        maxHp: target.maxHp,
      };
      this.dispatchCombatantHooks(side, 'after-damage', after, {
        ability: !this.shouldSuppressAbility(side),
      });
    }
    return actual;
  }

  private healCombatant(
    side: BattleSideId,
    amount: number,
    options: HandlerHealOptions = {},
  ): number {
    const sideState = this.side(side);
    const partyIndex = options.partyIndex ?? sideState.activeIndex;
    const target = sideState.party[partyIndex];
    if (target === undefined || amount <= 0) return 0;
    if (partyIndex === sideState.activeIndex) {
      const effectId =
        options.effectId ??
        this.currentMove?.move.id ??
        options.source ??
        'other';
      const event: ModifyHealHookEvent = {
        hook: 'modify-heal',
        side,
        target,
        source: options.source ?? 'other',
        effectId,
        amount,
      };
      this.dispatchCombatantHooks(side, 'modify-heal', event, {
        // The healed combatant's Ability can modify its own recovery (Ripen);
        // Liquid Ooze still runs on the source side below.
        ability: !this.shouldSuppressAbility(side),
        volatile: false,
        sideEffects: false,
      });
      amount = event.amount;
      // The heal's source-side Ability can replace the heal (Liquid Ooze).
      const sourceSideEvent: ModifyHealHookEvent = { ...event };
      this.dispatchCombatantHooks(
        otherSide(side),
        'modify-heal',
        sourceSideEvent,
        {
          item: false,
          volatile: false,
          sideEffects: false,
        },
      );
      amount = sourceSideEvent.amount;
    }
    const actual = Math.min(
      Math.floor(amount),
      target.maxHp - target.hp,
    );
    if (actual <= 0) return 0;
    if (partyIndex === sideState.activeIndex) {
      const healEvent: CheckHealHookEvent = {
        hook: 'check-heal',
        side,
        target,
        amount: actual,
        source: options.source ?? 'other',
        blocked: false,
      };
      this.dispatchCombatantHooks(side, 'check-heal', healEvent, {
        ability: !this.shouldSuppressAbility(side),
      });
      if (healEvent.blocked) return 0;
    }
    target.hp += actual;
    if (target.hp > 0) target.fainted = false;
    this.emit({
      kind: 'heal',
      side,
      amount: actual,
      remainingHp: target.hp,
      maxHp: target.maxHp,
      source: options.source ?? 'other',
    });
    return actual;
  }

  private trapDamage(
    targetSide: BattleSideId,
    sourceSide: BattleSideId,
  ): number {
    const target = this.active(targetSide);
    let amount = Math.max(1, Math.floor(target.maxHp / 8));
    const event: ModifyTrapDamageHookEvent = {
      hook: 'modify-trap-damage',
      side: sourceSide,
      targetSide,
      target,
      amount,
    };
    this.dispatchCombatantHooks(sourceSide, 'modify-trap-damage', event, {
      ability: false,
      volatile: false,
      sideEffects: false,
    });
    return Math.max(1, Math.floor(event.amount));
  }

  private applyStatusTo(
    side: BattleSideId,
    status: BattleStatusId,
    options: HandlerStatusOptions = {},
  ): boolean {
    const sideState = this.side(side);
    const partyIndex = options.partyIndex ?? sideState.activeIndex;
    const target = sideState.party[partyIndex];
    if (target === undefined || !isCombatantUsable(target)) return false;
    if (target.status !== null) return false;
    if (statusBlockedByType(status, target.types)) {
      let ignored = false;
      if (
        options.sourceSide !== undefined &&
        options.sourceSide !== side
      ) {
        const immunityEvent: CheckStatusImmunityHookEvent = {
          hook: 'check-status-immunity',
          side,
          sourceSide: options.sourceSide,
          status,
          target,
          ignored: false,
        };
        this.dispatchCombatantHooks(
          options.sourceSide,
          'check-status-immunity',
          immunityEvent,
          { item: false, volatile: false, sideEffects: false },
        );
        ignored = immunityEvent.ignored;
      }
      if (!ignored) return false;
    }
    if (
      status === 'frz' &&
      weatherPreventsFreeze(this.effectiveWeatherForSide(side))
    ) {
      return false;
    }
    const isActive = partyIndex === sideState.activeIndex;
    const grounded = isActive
      ? this.grounded(side)
      : isTypeGrounded(target.types);
    if (
      terrainPreventsStatus(
        this.state.field.terrain?.kind ?? null,
        status,
        grounded,
      )
    ) {
      return false;
    }
    if (isActive) {
      const event: CheckStatusHookEvent = {
        hook: 'check-status',
        side,
        ...(options.sourceSide === undefined
          ? {}
          : { sourceSide: options.sourceSide }),
        ...(options.sourceMoveId === undefined
          ? {}
          : { sourceMoveId: options.sourceMoveId }),
        status,
        target,
        blocked: false,
      };
      this.dispatchCombatantHooks(side, 'check-status', event, {
        ability: !this.shouldSuppressAbility(side),
        sideEffects: true,
      });
      if (event.blocked) return false;
    }
    target.status = status;
    target.sleepTurns =
      status === 'slp'
        ? Math.max(1, Math.floor(options.sleepTurns ?? sleepTurnsFromRoll(this.rng.nextInt(3))))
        : 0;
    target.toxicCounter = status === 'tox' ? 1 : 0;
    this.emit({
      kind: 'status-applied',
      side,
      status,
      message: statusAppliedMessage(this.nameOf(target), status),
    });
    if (isActive) {
      const event: AfterStatusHookEvent = {
        hook: 'after-status',
        side,
        ...(options.sourceSide === undefined
          ? {}
          : { sourceSide: options.sourceSide }),
        status,
        target,
      };
      this.dispatchCombatantHooks(side, 'after-status', event, {
        ability: !this.shouldSuppressAbility(side),
      });
      if (options.sourceSide !== undefined && options.sourceSide !== side) {
        const movingSource =
          this.currentMove !== null &&
          this.currentMove.side === options.sourceSide &&
          this.currentMove.targetSide === side;
        const sourceMoveId =
          options.sourceMoveId ??
          (movingSource ? this.currentMove?.move.id : undefined);
        if (movingSource || options.sourceMoveId !== undefined) {
          const observed: AfterStatusObservedHookEvent = {
            hook: 'after-status-observed',
            side: options.sourceSide,
            targetSide: side,
            status,
            target,
            ...(sourceMoveId === undefined ? {} : { sourceMoveId }),
          };
          this.dispatchCombatantHooks(
            options.sourceSide,
            'after-status-observed',
            observed,
            {
              ability: !this.shouldSuppressAbility(options.sourceSide),
              item: false,
              volatile: false,
              sideEffects: false,
            },
          );
        }
      }
    }
    return true;
  }

  private cureStatusFor(
    side: BattleSideId,
    options: HandlerCureOptions = {},
  ): void {
    const sideState = this.side(side);
    const partyIndex = options.partyIndex ?? sideState.activeIndex;
    const target = sideState.party[partyIndex];
    if (target === undefined || target.status === null) return;
    const status = target.status;
    const message =
      options.message ?? statusCuredMessage(this.nameOf(target), status);
    target.status = null;
    target.sleepTurns = 0;
    target.toxicCounter = 0;
    if (options.silent !== true) {
      this.emit({ kind: 'status-cured', side, status, message });
    }
  }

  private changeStagesOn(
    side: BattleSideId,
    boosts: Partial<Record<BattleStatKey, number>>,
    options: HandlerStageOptions = {},
  ): void {
    const sideState = this.side(side);
    const partyIndex = options.partyIndex ?? sideState.activeIndex;
    const target = sideState.party[partyIndex];
    if (target === undefined || !isCombatantUsable(target)) return;
    const isActive = partyIndex === sideState.activeIndex;
    const mutableBoosts: Partial<Record<BattleStatKey, number>> = {};
    for (const stat of BATTLE_STAT_KEYS) {
      const value = boosts[stat];
      if (value !== undefined && value !== 0) mutableBoosts[stat] = value;
    }
    if (Object.keys(mutableBoosts).length === 0) return;
    if (isActive) {
      const event: StatStageHookEvent = {
        hook: 'stat-stage',
        side,
        ...(options.sourceSide === undefined
          ? {}
          : { sourceSide: options.sourceSide }),
        ...(options.effectId === undefined
          ? {}
          : { effectId: options.effectId }),
        target,
        boosts: mutableBoosts,
        blocked: false,
      };
      this.dispatchCombatantHooks(side, 'stat-stage', event, {
        ability: !this.shouldSuppressAbility(side),
        sideEffects: true,
      });
      if (event.blocked) return;
    }
    for (const stat of BATTLE_STAT_KEYS) {
      const delta = mutableBoosts[stat];
      if (delta === undefined || delta === 0) continue;
      const requested = Math.trunc(delta);
      const current = target.statStages[stat];
      const nextStage = applyStageDelta(current, requested);
      const actualDelta = nextStage - current;
      target.statStages[stat] = nextStage;
      if (actualDelta > 0) target.statsRaisedThisTurn = true;
      if (actualDelta < 0) target.statsLoweredThisTurn = true;
      const message = statStageMessage(
        this.nameOf(target),
        stat,
        actualDelta,
        requested > 0,
      );
      this.emit({
        kind: 'stat-stage',
        side,
        stat,
        delta: actualDelta,
        stage: nextStage,
        changed: actualDelta !== 0,
        message,
      });
      if (isActive && actualDelta !== 0) {
        const after: AfterStatStageHookEvent = {
          hook: 'after-stat-stage',
          side,
          ...(options.sourceSide === undefined
            ? {}
            : { sourceSide: options.sourceSide }),
          target,
          stat,
          delta: actualDelta,
          stage: nextStage,
        };
        this.dispatchCombatantHooks(side, 'after-stat-stage', after, {
          ability: !this.shouldSuppressAbility(side),
        });
        const observerSide = otherSide(side);
        const observed: AfterStatStageObservedHookEvent = {
          hook: 'after-stat-stage-observed',
          side: observerSide,
          targetSide: side,
          target,
          stat,
          delta: actualDelta,
          stage: nextStage,
          ...(options.effectId === undefined
            ? {}
            : { effectId: options.effectId }),
        };
        this.dispatchCombatantHooks(
          observerSide,
          'after-stat-stage-observed',
          observed,
          { item: false, volatile: false, sideEffects: false },
        );
      }
    }
  }

  private setVolatileOn(
    side: BattleSideId,
    volatile: VolatileCondition,
  ): boolean {
    const active = this.active(side);
    if (
      volatile.id === 'confusion' &&
      this.state.field.terrain?.kind === 'misty' &&
      this.grounded(side)
    ) {
      return false;
    }
    const event: CheckVolatileHookEvent = {
      hook: 'check-volatile',
      side,
      target: active,
      volatile,
      blocked: false,
    };
    this.dispatchCombatantHooks(side, 'check-volatile', event, {
      ability: !this.shouldSuppressAbility(side),
      sideEffects: true,
    });
    if (event.blocked) return false;
    const index = active.volatiles.findIndex(
      (entry) => entry.id === volatile.id,
    );
    if (index >= 0) {
      active.volatiles[index] = { ...volatile };
    } else {
      active.volatiles.push({ ...volatile });
    }
    return true;
  }

  private removeVolatileFrom(side: BattleSideId, id: string): boolean {
    const active = this.active(side);
    const index = active.volatiles.findIndex((entry) => entry.id === id);
    if (index < 0) return false;
    active.volatiles.splice(index, 1);
    return true;
  }

  private consumeHeldItemFrom(side: BattleSideId): boolean {
    const active = this.active(side);
    if (active.heldItemId === null) return false;
    const itemId = active.heldItemId;
    active.heldItemId = null;
    active.lastConsumedItemId = itemId;
    active.consumedItemIds.push(itemId);
    active.lastConsumedItemTurn = this.state.turn;
    this.emit({ kind: 'item-consumed', side, itemId });
    const event: AfterItemConsumedHookEvent = {
      hook: 'after-item-consumed',
      side,
      itemId,
      target: active,
    };
    this.dispatchCombatantHooks(side, 'after-item-consumed', event, {
      item: false,
    });
    return true;
  }

  private changeCombatantForm(
    side: BattleSideId,
    formKey: string,
  ): boolean {
    const active = this.active(side);
    if (formKey === active.formKey) return false;
    if (!isReachableBattleForm(this.content.forms, active.formKey, formKey)) {
      return false;
    }
    const form = this.content.forms[formKey];
    if (form === undefined || form.speciesId !== active.speciesId) return false;
    const facts = formFactsForGender(form, active.gender);
    const previousForm = this.content.forms[active.formKey];
    const previousFacts =
      previousForm === undefined
        ? undefined
        : formFactsForGender(previousForm, active.gender);
    let nextAbilityId = active.abilityId;
    if (
      !facts.abilitySlots.some(
        (slot) => slot.abilityId === active.abilityId,
      )
    ) {
      const previousSlot = previousFacts?.abilitySlots.find(
        (slot) => slot.abilityId === active.abilityId,
      );
      const mappedSlot =
        previousSlot === undefined
          ? undefined
          : facts.abilitySlots.find(
              (slot) => slot.slot === previousSlot.slot,
            );
      nextAbilityId =
        mappedSlot?.abilityId ??
        facts.abilitySlots[0]?.abilityId ??
        active.abilityId;
    }
    const statForm: FormRuntimeRecord = { ...form, baseStats: facts.baseStats };
    const calculated = calculateCombatantStats({
      form: statForm,
      level: active.level,
      natureId: active.natureId,
      natures: this.content.natures,
      rules: this.content.rules,
    });
    const previousMaxHp = active.maxHp;
    const previousFormKey = active.formKey;
    active.formKey = formKey;
    active.types = facts.types;
    active.baseStats = facts.baseStats;
    active.abilityId = nextAbilityId;
    active.weightKg = facts.weightKg;
    active.stats = calculated.stats;
    active.maxHp = calculated.maxHp;
    if (active.maxHp > previousMaxHp) {
      active.hp += active.maxHp - previousMaxHp;
    }
    active.hp = Math.min(active.maxHp, active.hp);
    this.emit({
      kind: 'form-changed',
      side,
      previousFormKey,
      formKey,
      name: this.nameOf(active),
      message: `${this.nameOf(active)} changed into ${form.label}!`,
    });
    return true;
  }

  private handleFaint(
    side: BattleSideId,
    target: Combatant,
    cause: {
      amount: number;
      source: DamageSource;
      sourceSide?: BattleSideId;
      move?: MoveRecord;
    } = { amount: 0, source: 'other' },
  ): void {
    if (target.fainted) return;
    const gasWasActive =
      !target.volatiles.some((volatile) => volatile.id === 'gastro-acid') &&
      this.abilitySuppressesAbilities(target);
    target.fainted = true;
    target.hp = 0;
    this.side(side).faintedThisTurn = true;
    target.lockedMove = null;
    this.emit({
      kind: 'faint',
      side,
      name: this.nameOf(target),
      message: `${this.nameOf(target)} fainted!`,
    });
    const sideState = this.side(side);
    if (sideState.party[sideState.activeIndex] === target) {
      const event: FaintHookEvent = {
        hook: 'faint',
        side,
        combatant: target,
        source: cause.source,
        ...(cause.sourceSide === undefined
          ? {}
          : { sourceSide: cause.sourceSide }),
        ...(cause.move === undefined ? {} : { move: cause.move }),
        amount: cause.amount,
      };
      this.dispatchCombatantHooks(side, 'faint', event, {
        ability: !this.shouldSuppressAbility(side),
      });
    }
    this.restoreTransform(target);
    target.status = null;
    target.sleepTurns = 0;
    target.toxicCounter = 0;
    target.statStages = emptyStatStages();
    target.volatiles = [];
    target.critStage = 0;
    target.display = null;
    if (gasWasActive) this.restartAbilitiesAfterGas(side);
    if (
      side === 'opponent' &&
      !this.state.defeatedOpponents.some(
        (entry) => entry.instanceId === target.instanceId,
      )
    ) {
      this.state.defeatedOpponents.push({
        instanceId: target.instanceId,
        speciesId: target.speciesId,
        formKey: target.formKey,
        level: target.level,
        baseExperience:
          this.content.species[target.speciesId]?.baseExperience ?? 0,
      });
    }
    for (const observerSide of ['player', 'opponent'] as const) {
      if (!isCombatantUsable(this.active(observerSide))) continue;
      const afterAnyFaint: AfterAnyFaintHookEvent = {
        hook: 'after-any-faint',
        side,
        target,
        source: cause.source,
        ...(cause.sourceSide === undefined
          ? {}
          : { sourceSide: cause.sourceSide }),
        ...(cause.move === undefined ? {} : { move: cause.move }),
        amount: cause.amount,
      };
      this.dispatchCombatantHooks(
        observerSide,
        'after-any-faint',
        afterAnyFaint,
        {
          item: false,
          volatile: false,
          sideEffects: false,
        },
      );
    }
  }

  // -- Field state ---------------------------------------------------------

  private addHazardToSide(
    side: BattleSideId,
    hazard: 'stealth-rock' | 'spikes' | 'toxic-spikes' | 'sticky-web',
  ): boolean {
    const hazards = this.side(side).hazards;
    if (hazardsAtMaximum(hazards, hazard)) return false;
    hazards[hazard] += 1;
    this.emit({
      kind: 'hazard-set',
      side,
      hazard,
      layers: hazards[hazard],
      message: hazardSetMessage(hazard, side),
    });
    return true;
  }

  private removeHazardFromSide(
    side: BattleSideId,
    hazard: 'stealth-rock' | 'spikes' | 'toxic-spikes' | 'sticky-web',
  ): boolean {
    const hazards = this.side(side).hazards;
    if (hazards[hazard] <= 0) return false;
    hazards[hazard] = 0;
    this.emit({
      kind: 'hazard-cleared',
      side,
      hazard,
      message: hazardClearedMessage(hazard, side),
    });
    return true;
  }

  private clearHazardsFromSide(side: BattleSideId): void {
    for (const hazard of HAZARD_IDS) {
      this.removeHazardFromSide(side, hazard);
    }
  }

  private addScreenToSide(
    side: BattleSideId,
    screen: 'reflect' | 'light-screen' | 'aurora-veil',
    requestedTurns: number = DEFAULT_SCREEN_TURNS,
  ): boolean {
    const sideState = this.side(side);
    if (sideState.screens[screen] > 0) return false;
    const event: ModifyFieldDurationHookEvent = {
      hook: 'modify-field-duration',
      side,
      field: 'screen',
      id: screen,
      turns: requestedTurns,
    };
    this.dispatchCombatantHooks(side, 'modify-field-duration', event, {
      volatile: false,
    });
    const turns = Math.max(1, Math.floor(event.turns));
    sideState.screens[screen] = turns;
    this.emit({
      kind: 'screen-set',
      side,
      screen,
      turnsRemaining: turns,
      message: screenSetMessage(screen, side),
    });
    return true;
  }

  private removeScreenFromSide(
    side: BattleSideId,
    screen: 'reflect' | 'light-screen' | 'aurora-veil',
  ): boolean {
    const sideState = this.side(side);
    if (sideState.screens[screen] <= 0) return false;
    sideState.screens[screen] = 0;
    this.emit({
      kind: 'screen-end',
      side,
      screen,
      message: screenEndMessage(screen),
    });
    return true;
  }

  private changeWeather(
    setterSide: BattleSideId,
    weather: 'sun' | 'rain' | 'sandstorm' | 'snow',
    requestedTurns: number = DEFAULT_WEATHER_TURNS,
  ): void {
    const event: ModifyFieldDurationHookEvent = {
      hook: 'modify-field-duration',
      side: setterSide,
      field: 'weather',
      id: weather,
      turns: requestedTurns,
    };
    this.dispatchCombatantHooks(setterSide, 'modify-field-duration', event, {
      volatile: false,
    });
    const turns = Math.max(1, Math.floor(event.turns));
    this.state.field.weather = { kind: weather, turnsRemaining: turns };
    this.emit({
      kind: 'weather-set',
      weather,
      turnsRemaining: turns,
      message: WEATHER_SET_MESSAGES[weather],
    });
    for (const observerSide of ['player', 'opponent'] as const) {
      const event: FieldSetHookEvent = {
        hook: 'field-set',
        side: observerSide,
        field: 'weather',
        id: weather,
      };
      this.dispatchCombatantHooks(observerSide, 'field-set', event);
    }
  }

  private changeTerrain(
    setterSide: BattleSideId,
    terrain: 'electric' | 'grassy' | 'misty' | 'psychic',
    requestedTurns: number = DEFAULT_TERRAIN_TURNS,
  ): void {
    const event: ModifyFieldDurationHookEvent = {
      hook: 'modify-field-duration',
      side: setterSide,
      field: 'terrain',
      id: terrain,
      turns: requestedTurns,
    };
    this.dispatchCombatantHooks(setterSide, 'modify-field-duration', event, {
      volatile: false,
    });
    const turns = Math.max(1, Math.floor(event.turns));
    this.state.field.terrain = { kind: terrain, turnsRemaining: turns };
    this.emit({
      kind: 'terrain-set',
      terrain,
      turnsRemaining: turns,
      message: TERRAIN_SET_MESSAGES[terrain],
    });
    for (const observerSide of ['player', 'opponent'] as const) {
      const event: FieldSetHookEvent = {
        hook: 'field-set',
        side: observerSide,
        field: 'terrain',
        id: terrain,
      };
      this.dispatchCombatantHooks(observerSide, 'field-set', event);
    }
  }

  private changeTrickRoom(turns: number = 5): void {
    this.state.field.trickRoomTurns = Math.max(0, Math.floor(turns));
    if (this.state.field.trickRoomTurns <= 0) return;
    for (const observerSide of ['player', 'opponent'] as const) {
      const event: FieldSetHookEvent = {
        hook: 'field-set',
        side: observerSide,
        field: 'trick-room',
        id: 'trick-room',
      };
      this.dispatchCombatantHooks(observerSide, 'field-set', event);
    }
  }

  private addSideEffectToSide(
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
  ): void {
    const sideState = this.side(side);
    const copy = { ...effect };
    const index = sideState.effects.findIndex((entry) => entry.id === copy.id);
    if (index >= 0) {
      sideState.effects[index] = copy;
    } else {
      sideState.effects.push(copy);
    }
    this.emit({
      kind: 'side-effect-set',
      side,
      effectId: copy.id,
      turnsRemaining: copy.turnsRemaining,
    });
    const startEvent: SideEffectStartHookEvent = {
      hook: 'side-effect-start',
      side,
      effectId: copy.id,
      handlerId: copy.handlerId,
      ...(copy.sourceSide === undefined
        ? {}
        : { sourceSide: copy.sourceSide }),
      ...(copy.sourceInstanceId === undefined
        ? {}
        : { sourceInstanceId: copy.sourceInstanceId }),
      ...(copy.data === undefined ? {} : { data: copy.data }),
    };
    this.dispatchCombatantHooks(side, 'side-effect-start', startEvent, {
      item: false,
      volatile: false,
      sideEffects: false,
    });
  }

  private removeSideEffectFromSide(
    side: BattleSideId,
    id: string,
  ): boolean {
    const sideState = this.side(side);
    const index = sideState.effects.findIndex((entry) => entry.id === id);
    if (index < 0) return false;
    sideState.effects.splice(index, 1);
    this.emit({ kind: 'side-effect-ended', side, effectId: id });
    return true;
  }

  // -- Speed, priority, grounding ------------------------------------------

  private effectiveSpeed(
    side: BattleSideId,
    inTrickRoom: boolean,
  ): number {
    const active = this.active(side);
    let speed = Math.floor(
      active.stats.spe * statStageMultiplier(active.statStages.spe),
    );
    if (active.status === 'par') speed = Math.floor(speed * 0.5);
    const event: ModifySpeedHookEvent = {
      hook: 'modify-speed',
      side,
      combatant: active,
      inTrickRoom,
      speed,
    };
    this.dispatchCombatantHooks(side, 'modify-speed', event, {
      sideEffects: true,
    });
    return Math.max(0, Math.floor(event.speed));
  }

  private effectiveWeight(side: BattleSideId): number {
    const active = this.active(side);
    const event: ModifyWeightHookEvent = {
      hook: 'modify-weight',
      side,
      combatant: active,
      weightKg: active.weightKg,
    };
    this.dispatchCombatantHooks(side, 'modify-weight', event, {
      sideEffects: true,
    });
    return Math.max(0.1, event.weightKg);
  }

  private effectiveMovePriority(
    side: BattleSideId,
    move: MoveRecord,
  ): number {
    const active = this.active(side);
    const event: ModifyPriorityHookEvent = {
      hook: 'modify-priority',
      side,
      move,
      attacker: active,
      priority: move.priority,
    };
    this.dispatchCombatantHooks(side, 'modify-priority', event);
    if (move.effect.kind === 'bespoke') {
      const implementation = this.handlers.get(
        'move',
        move.effect.handlerId,
      );
      if (implementation !== undefined) {
        runHandlerHook(
          implementation,
          'modify-priority',
          this.createContext(side),
          event,
        );
      }
    }
    return event.priority;
  }

  private grounded(side: BattleSideId): boolean {
    const active = this.active(side);
    const event: CheckGroundedHookEvent = {
      hook: 'check-grounded',
      side,
      combatant: active,
      grounded: isTypeGrounded(active.types),
    };
    this.dispatchCombatantHooks(side, 'check-grounded', event, {
      ability: !this.shouldSuppressAbility(side),
    });
    return this.state.field.gravityTurns > 0 || event.grounded;
  }

  private weatherSuppressed(): boolean {
    for (const side of ['player', 'opponent'] as const) {
      const combatant = this.active(side);
      if (!isCombatantUsable(combatant)) continue;
      if (this.shouldSuppressAbility(side)) continue;
      const ability = this.content.abilities[combatant.abilityId];
      if (ability?.handlerId === undefined) continue;
      const implementation = this.handlers.get('ability', ability.handlerId);
      if (implementation?.suppressesWeather === true) return true;
    }
    return false;
  }

  /** Magic Room and similar field effects suppress every held item effect. */
  private itemsSuppressed(): boolean {
    for (const effect of this.state.field.fieldEffects) {
      const implementation = this.handlers.get(
        effect.handlerKind ?? 'move',
        effect.handlerId,
      );
      if (implementation?.suppressesItems === true) return true;
    }
    return false;
  }

  private effectiveWeatherKind(): BattleWeather | null {
    if (this.weatherSuppressed()) return null;
    return this.state.field.weather?.kind ?? null;
  }

  /**
   * Field weather as it applies to one side's active combatant. Handlers on
   * that side may ignore it (`check-weather`); Utility Umbrella ignores sun
   * and rain for its holder while the field weather itself stays in place.
   */
  private effectiveWeatherForSide(side: BattleSideId): BattleWeather | null {
    const weather = this.effectiveWeatherKind();
    if (weather === null) return null;
    const event: CheckWeatherHookEvent = {
      hook: 'check-weather',
      side,
      weather,
      ignored: false,
    };
    this.dispatchCombatantHooks(side, 'check-weather', event, {
      volatile: false,
      sideEffects: false,
    });
    return event.ignored ? null : weather;
  }

  /**
   * Ground moves ignore the Flying type's immunity while the target is
   * grounded (Smack Down, a grounded ability, ...). The type chart still
   * supplies the multiplier for the target's remaining types.
   */
  private defenderTypesForMove(
    moveType: TypeId,
    targetSide: BattleSideId,
    types: readonly TypeId[],
  ): readonly TypeId[] {
    if (moveType !== 'ground') return types;
    if (!this.grounded(targetSide)) return types;
    return types.filter((type) => type !== 'flying');
  }

  // -- Catch, run, bag items ----------------------------------------------

  private attemptRun(): void {
    if (this.state.kind === 'trainer') return;
    const active = this.active('player');
    const trappedByEffect =
      active.volatiles.some((volatile) => volatile.traps === true) ||
      (this.state.field.fieldEffects.some(
        (effect) => effect.id === 'fairy-lock',
      ) &&
        !active.types.includes('ghost'));
    if (isCombatantUsable(active)) {
      const trapEvent: CheckTrapHookEvent = {
        hook: 'check-trap',
        side: 'player',
        combatant: active,
        fleeing: true,
        trapped: trappedByEffect,
      };
      this.dispatchCombatantHooks('opponent', 'check-trap', trapEvent, {
        item: false,
        volatile: false,
        sideEffects: false,
      });
      this.dispatchCombatantHooks('player', 'check-trap', trapEvent, {
        ability: false,
        volatile: false,
        sideEffects: false,
      });
      if (trapEvent.trapped) {
        this.emit({ kind: 'run-failed', message: "Can't escape!" });
        return;
      }
    } else if (trappedByEffect) {
      this.emit({ kind: 'run-failed', message: "Can't escape!" });
      return;
    }
    this.state.runAttempts += 1;
    const runEvent: CheckRunHookEvent = {
      hook: 'check-run',
      side: 'player',
      combatant: this.active('player'),
      success: false,
    };
    this.dispatchCombatantHooks('player', 'check-run', runEvent);
    let escaped = runEvent.success;
    const trickRoom = this.state.field.trickRoomTurns > 0;
    const playerSpeed = this.effectiveSpeed('player', trickRoom);
    const opponentSpeed = this.effectiveSpeed('opponent', trickRoom);
    escaped = escaped || playerSpeed >= opponentSpeed;
    if (!escaped) {
      const odds =
        Math.floor(
          (playerSpeed * 32) /
            Math.max(1, Math.floor(opponentSpeed / 4)),
        ) +
        30 * this.state.runAttempts;
      escaped = this.rng.nextInt(256) < odds;
    }
    if (escaped) {
      this.finishFlee();
    } else {
      this.emit({ kind: 'run-failed', message: "Can't escape!" });
    }
  }

  private attemptCatch(ballId: string): void {
    if (this.state.kind === 'trainer') return;
    const target = this.active('opponent');
    if (!isCombatantUsable(target)) return;
    const ball = this.content.items[ballId];
    if (ball?.ball === undefined) return;
    const context = this.actionOptions.capture ?? {};
    const ballHandlerId = ball.ball.handlerId;
    const targetName = this.nameOf(target);
    this.emit({
      kind: 'ball-thrown',
      side: 'player',
      ballId,
      ballName: ball.name,
      consumed: true,
    });
    const throwEvent = {
      hook: 'ball-throw' as const,
      side: 'player' as const,
      targetSide: 'opponent' as const,
      ballId,
      ballName: ball.name,
      target,
    };
    this.runBallHandler(ballHandlerId, 'ball-throw', throwEvent, 'player');

    const species = this.content.species[target.speciesId];
    const playerActive = this.active('player');
    if (species === undefined) return;
    const input: CatchAttemptInput = {
      species,
      target: {
        instanceId: target.instanceId,
        speciesId: target.speciesId,
        formKey: target.formKey,
        level: target.level,
        currentHp: target.hp,
        maxHp: target.maxHp,
        status: target.status,
        gender: target.gender,
        types: target.types,
        weightKg: this.effectiveWeight('opponent'),
        baseSpeed:
          this.content.forms[target.formKey]?.baseStats.spe ??
          target.stats.spe,
        abilityId: target.abilityId,
        volatiles: target.volatiles,
      },
      player: {
        speciesId: playerActive.speciesId,
        gender: playerActive.gender,
        level: playerActive.level,
      },
      ball,
      turnsPassed: Math.max(0, this.state.turn - 1),
      context,
      rng: this.rng,
      targetEvolvesByMoonStone:
        context.targetEvolvesByMoonStone === true,
    };
    const result = resolveCatchAttempt(input, this.handlers);
    if (result.critical) {
      this.emit({ kind: 'catch-critical', message: 'A critical capture!' });
    }
    this.emit({
      kind: 'catch-shakes',
      shakes: result.shakes,
      checks: result.checks,
    });
    if (result.caught) {
      this.emit({
        kind: 'catch-succeeded',
        side: 'player',
        targetName,
        speciesId: target.speciesId,
        ballId,
        message: `Gotcha! ${targetName} was caught!`,
      });
      if (context.isNewSpecies === true) {
        this.emit({
          kind: 'pokedex-registered',
          speciesId: species.id,
          speciesName: species.name,
          message: `${species.name} was added to the Pokédex.`,
        });
      }
      if (context.partyFull === true) {
        this.emit({
          kind: 'sent-to-storage',
          name: targetName,
          message: `${targetName} was sent to Storage.`,
        });
      }
      const catchEvent = {
        hook: 'ball-catch' as const,
        side: 'player' as const,
        targetSide: 'opponent' as const,
        ballId,
        ballName: ball.name,
        target,
        caught: true,
        critical: result.critical,
        shakes: result.shakes,
      };
      this.runBallHandler(ballHandlerId, 'ball-catch', catchEvent, 'player');
      this.finishCapture({
        ballId,
        targetInstanceId: target.instanceId,
        targetSpeciesId: target.speciesId,
        caught: true,
        critical: result.critical,
        shakes: result.shakes,
        checks: result.checks,
        catchRate: result.catchRate,
        shakeThreshold: result.shakeThreshold,
        criticalThreshold: result.criticalThreshold,
        ballMultiplier: result.ballMultiplier,
        ballGuaranteed: result.ballGuaranteed,
        consumed: result.consumed,
      });
      return;
    }
    this.emit({
      kind: 'catch-failed',
      targetName,
      ballId,
      message: `Oh no! ${targetName} broke free!`,
    });
    const failEvent = {
      hook: 'ball-fail' as const,
      side: 'player' as const,
      targetSide: 'opponent' as const,
      ballId,
      ballName: ball.name,
      target,
      caught: false,
      critical: result.critical,
      shakes: result.shakes,
    };
    this.runBallHandler(ballHandlerId, 'ball-fail', failEvent, 'player');
    this.dispatchCombatantHooks('player', 'ball-fail', failEvent, {
      item: false,
      volatile: false,
      sideEffects: false,
    });
  }

  /**
   * Resolves the runtime handler for a Battle Bag item. Bag use is keyed by
   * the item id even when the item's held behavior is inert or different.
   */
  private bagItemHandler(itemId: string): {
    handlerId: string;
    implementation: BattleHandlerImplementation | undefined;
  } {
    let handlerId = itemId;
    const item = this.content.items[itemId];
    if (
      !this.handlers.has('item', handlerId) &&
      item?.behavior.kind === 'handler'
    ) {
      handlerId = item.behavior.handlerId;
    }
    return { handlerId, implementation: this.handlers.get('item', handlerId) };
  }

  private useBagItem(
    side: BattleSideId,
    itemId: string,
    targetPartyIndex?: number,
  ): void {
    const item = this.content.items[itemId];
    if (item === undefined) return;
    const sideState = this.side(side);
    const active = sideState.party[sideState.activeIndex]!;
    const target = targetPartyIndex ?? sideState.activeIndex;
    const handler = this.bagItemHandler(itemId);
    if (
      handler.implementation === undefined ||
      handler.implementation.hooks['use-item'] === undefined
    ) {
      this.reportMissingHandler('item', handler.handlerId, 'use-item', side);
      this.emitMessage(FAIL_MESSAGE);
      return;
    }
    this.emit({
      kind: 'bag-item-used',
      side,
      itemId,
      itemName: item.name,
      targetPartyIndex: target,
      consumed: true,
      message: `${this.nameOf(active)} used the ${item.name}!`,
    });
    const event: UseItemHookEvent = {
      hook: 'use-item',
      side,
      itemId,
      itemName: item.name,
      ...(targetPartyIndex === undefined
        ? {}
        : { targetPartyIndex: targetPartyIndex }),
    };
    runHandlerHook(
      handler.implementation,
      'use-item',
      this.createContext(side),
      event,
    );
  }

  private requestSelfSwitchFromHandler(
    side: BattleSideId,
    options?: {
      transfer?: boolean;
      transferVolatileIds?: readonly string[];
    },
  ): void {
    if (this.currentMove === null) return;
    if (side !== this.currentMove.side) return;
    this.currentMove.flags.selfSwitchRequested = true;
    if (options?.transferVolatileIds !== undefined) {
      this.currentMove.flags.selfSwitchTransfer = true;
      this.currentMove.flags.selfSwitchVolatileIds = [
        ...options.transferVolatileIds,
      ];
    } else if (options?.transfer === true) {
      this.currentMove.flags.selfSwitchTransfer = true;
    }
  }

  private requestForcedTargetSwitchFromHandler(): void {
    if (this.currentMove === null) return;
    this.currentMove.flags.forceTargetSwitch = true;
  }

  private requestSwitchOutFromHandler(side: BattleSideId): void {
    const current = this.currentMove;
    if (current === null) {
      this.active(side).switchOutRequested = true;
      return;
    }
    if (side === current.side) {
      current.flags.selfSwitchRequested = true;
      return;
    }
    if (side === current.targetSide) {
      current.flags.forceTargetSwitch = true;
      return;
    }
    this.active(side).switchOutRequested = true;
  }

  /** Restores the original combatant values stashed by Transform/Imposter. */
  private restoreTransform(combatant: Combatant): void {
    const snapshot = combatant.transform;
    if (snapshot === undefined) return;
    combatant.abilityId = snapshot.abilityId;
    combatant.types = [...snapshot.types];
    combatant.stats = { ...snapshot.stats };
    combatant.statStages = { ...snapshot.statStages };
    combatant.moves = snapshot.moves.map((slot) => ({ ...slot }));
    combatant.weightKg = snapshot.weightKg;
    combatant.display = null;
    delete combatant.transform;
  }

  private restoreAllTransforms(): void {
    for (const side of ['player', 'opponent'] as const) {
      for (const combatant of this.side(side).party) {
        this.restoreTransform(combatant);
      }
    }
  }

  private dispatchAfterBattle(outcome: BattleOutcomeKind): void {
    for (const side of ['player', 'opponent'] as const) {
      const sideState = this.side(side);
      for (const [partyIndex, combatant] of sideState.party.entries()) {
        if (!isCombatantUsable(combatant)) continue;
        const ability = this.content.abilities[combatant.abilityId];
        if (ability?.handlerId === undefined) continue;
        const implementation = this.handlers.get('ability', ability.handlerId);
        if (implementation?.hooks['after-battle'] === undefined) continue;
        const event: AfterBattleHookEvent = {
          hook: 'after-battle',
          side,
          combatant,
          partyIndex,
          outcome,
        };
        runHandlerHook(
          implementation,
          'after-battle',
          this.createContext(side),
          event,
        );
      }
    }
  }

  private activateAbilityFor(side: BattleSideId, message: string): void {
    const active = this.active(side);
    this.emit({
      kind: 'ability-activated',
      side,
      abilityId: active.abilityId,
      message,
    });
  }

  /**
   * Re-runs a side's current ability switch-in behavior. Trace and Wandering
   * Spirit copy or swap an ability mid-switch-in/AfterDamage, and Showdown's
   * setAbility/skillSwap immediately starts the newly acquired ability.
   */
  private refreshAbilityFor(side: BattleSideId): void {
    const event: BattleHookEvent = {
      hook: 'switch-in',
      side,
      combatant: this.active(side),
    };
    this.dispatchCombatantHooks(side, 'switch-in', event, {
      item: false,
      volatile: false,
      sideEffects: false,
    });
  }

  private activateItemFor(side: BattleSideId, message: string): void {
    const active = this.active(side);
    const itemId = active.heldItemId;
    if (itemId === null) {
      this.emitMessage(message);
      return;
    }
    this.emit({ kind: 'item-activated', side, itemId, message });
  }
}

// ---------------------------------------------------------------------------
// Public entry points
// ---------------------------------------------------------------------------

export function createBattle(
  init: BattleInit,
  content: BattleContent,
  rng: BattleRng,
): {
  state: BattleState;
  events: readonly BattleEvent[];
  diagnostics: readonly BattleDiagnostic[];
  outcome: BattleOutcome | null;
} {
  if (
    content.rules.generation !== 9 ||
    content.rules.format !== 'singles'
  ) {
    throw new Error('Only Gen IX single battles are supported.');
  }
  const state = createInitialState(init, content, rng);
  const engine = new BattleEngine(state, content, rng);
  engine.initialize();
  return engine.result();
}

export function applyAction(
  state: BattleState,
  action: BattleAction,
  content: BattleContent,
  rng: BattleRng,
  options: BattleActionOptions = {},
): {
  state: BattleState;
  events: readonly BattleEvent[];
  diagnostics: readonly BattleDiagnostic[];
  outcome: BattleOutcome | null;
} {
  const engine = new BattleEngine(cloneBattleState(state), content, rng);
  engine.handleAction(action, options);
  return engine.result();
}

export function resolveTurn(
  state: BattleState,
  choices: BattleTurnChoices,
  content: BattleContent,
  rng: BattleRng,
  options: BattleActionOptions = {},
): {
  state: BattleState;
  events: readonly BattleEvent[];
  diagnostics: readonly BattleDiagnostic[];
  outcome: BattleOutcome | null;
} {
  const engine = new BattleEngine(cloneBattleState(state), content, rng);
  engine.resolveTurnWithChoices(choices, options);
  return engine.result();
}
