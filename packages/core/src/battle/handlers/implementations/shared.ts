import type { TypeId } from '../../../content';
import { formFactsForGender } from '../../forms';
import { moveTargetsOpponentActive } from '../../move-utils';
import { CANNOT_BE_SUPPRESSED_ABILITY_IDS } from '../../ability-suppression';
import type { BattleSideId, Combatant } from '../../types';
import type { BattleHandlerContext } from '../context';
import type {
  CheckItemUseHookEvent,
  ModifyDamageHookEvent,
  MoveStartHookEvent,
  MoveImmunityHookEvent,
  UseItemHookEvent,
} from '../hooks';
import type { BattleHandlerImplementation } from '../registry';
import { failMove } from './move-helpers';

/**
 * Helpers shared by the code-owned battle handler batches. These were copied
 * into each batch file when the batches landed independently; keeping one copy
 * avoids shipping the same guards, labels, and small factories many times in
 * the production shell.
 */

interface UsableCombatant {
  readonly fainted: boolean;
  readonly hp: number;
}

export function isUsable(combatant: UsableCombatant): boolean;
export function isUsable(
  context: BattleHandlerContext,
  side: BattleSideId,
): boolean;
export function isUsable(
  value: BattleHandlerContext | UsableCombatant,
  side?: BattleSideId,
): boolean {
  const combatant =
    side === undefined
      ? (value as UsableCombatant)
      : (value as BattleHandlerContext).active(side);
  return !combatant.fainted && combatant.hp > 0;
}

export function byHandlerId(
  left: BattleHandlerImplementation,
  right: BattleHandlerImplementation,
): number {
  return left.handlerId < right.handlerId
    ? -1
    : left.handlerId > right.handlerId
      ? 1
      : 0;
}

/** Internal marker used to stop a reflected move from bouncing twice. */
export const MAGIC_BOUNCE_MARKER = 'magic-bounce-reflecting';

/** Moves that can KO in one hit; OHKO immunity applies to their damage. */
export const OHKO_MOVE_IDS: ReadonlySet<string> = new Set([
  'fissure',
  'guillotine',
  'horn-drill',
  'sheer-cold',
]);

/** Attack-stage/volatile snapshots copied by Transform. */
export const TRANSFORM_CRIT_VOLATILES: readonly string[] = [
  'focus-energy',
  'dragon-cheer',
  'laser-focus',
];

/** Showdown's protect-like volatiles that a protect-breaking move removes. */
export const PROTECT_VOLATILE_IDS = [
  'baneful-bunker',
  'burning-bulwark',
  'kings-shield',
  'obstruct',
  'protect',
  'silk-trap',
  'spiky-shield',
] as const;

/** Held Memories and the type they grant (RKS System and Multi-Attack). */
export const MEMORY_TYPES: Readonly<Record<string, TypeId>> = {
  'bug-memory': 'bug',
  'dark-memory': 'dark',
  'dragon-memory': 'dragon',
  'electric-memory': 'electric',
  'fairy-memory': 'fairy',
  'fighting-memory': 'fighting',
  'fire-memory': 'fire',
  'flying-memory': 'flying',
  'ghost-memory': 'ghost',
  'grass-memory': 'grass',
  'ground-memory': 'ground',
  'ice-memory': 'ice',
  'normal-memory': 'normal',
  'poison-memory': 'poison',
  'psychic-memory': 'psychic',
  'rock-memory': 'rock',
  'steel-memory': 'steel',
  'water-memory': 'water',
};

/** Showdown `chainModify([4915, 4096])`: ~1.2x damage-type boosts. */
export const TYPE_BOOST_MULTIPLIER = 4915 / 4096;

export function abilityTitle(
  context: BattleHandlerContext,
  side: BattleSideId,
): string {
  const active = context.active(side);
  return context.content.abilities[active.abilityId]?.name ?? active.abilityId;
}

export function announce(
  context: BattleHandlerContext,
  message?: string,
  side: BattleSideId = context.side,
): void {
  const active = context.active(side);
  context.activateAbility(
    side,
    message ?? `${context.name(active)}'s ${abilityTitle(context, side)}!`,
  );
}

export function typeLabel(type: string): string {
  return type.charAt(0).toUpperCase() + type.slice(1);
}

export const typeDisplay = typeLabel;

export function itemName(
  context: BattleHandlerContext,
  handlerId: string,
): string {
  return context.content.items[handlerId]?.name ?? handlerId;
}

export function moveName(ctx: BattleHandlerContext, moveId: string): string {
  return ctx.content.moves[moveId]?.name ?? moveId;
}

export function restoreFormTypes(ctx: BattleHandlerContext): void {
  const active = ctx.active(ctx.side);
  const form = ctx.content.forms[active.formKey];
  if (form === undefined) return;
  active.types = formFactsForGender(form, active.gender).types;
}

export function flinchTarget(
  ctx: BattleHandlerContext,
  targetSide: BattleSideId,
  sourceMoveId: string,
): void {
  ctx.setVolatile(targetSide, {
    id: 'flinch',
    turnsRemaining: 1,
    sourceSide: ctx.side,
    sourceMoveId,
  });
}

export function targetWillMove(
  ctx: BattleHandlerContext,
  targetSide: BattleSideId,
): boolean {
  const target = ctx.active(targetSide);
  const pending = ctx.state.pendingTurn?.actions ?? [];
  return pending.some(
    (action) =>
      action.side === targetSide &&
      action.choice.type === 'move' &&
      (action.actorInstanceId === null ||
        action.actorInstanceId === target.instanceId),
  );
}

export function targetIsUsingDamagingMove(
  ctx: BattleHandlerContext,
  side: BattleSideId,
): boolean {
  const actions = ctx.state.pendingTurn?.actions;
  if (actions === undefined) return false;
  const target = ctx.active(side);
  if (
    target.volatiles.some(
      (volatile) =>
        volatile.id === 'mustrecharge' || volatile.id === 'recharge',
    )
  ) {
    return false;
  }
  const action = actions.find((entry) => entry.side === side);
  if (action === undefined || action.choice.type !== 'move') return false;
  if (action.choice.moveId === 'struggle') return true;
  const move = ctx.content.moves[action.choice.moveId];
  if (move === undefined) return false;
  return move.category !== 'status' || move.id === 'me-first';
}

export function hasVolatile(
  ctx: BattleHandlerContext,
  side: BattleSideId,
  id: string,
): boolean {
  return ctx.active(side).volatiles.some((volatile) => volatile.id === id);
}

export function hasTrappingVolatile(
  ctx: BattleHandlerContext,
  side: BattleSideId,
): boolean {
  return ctx.active(side).volatiles.some((volatile) => volatile.traps === true);
}

export function hasUsableBench(
  ctx: BattleHandlerContext,
  side: BattleSideId,
): boolean {
  const sideState = ctx.state[side];
  return sideState.party.some(
    (member, index) =>
      index !== sideState.activeIndex && !member.fainted && member.hp > 0,
  );
}

/** Half-trigger predicate: was above half before this damage, at/below after. */
export function crossesHalf(
  amount: number,
  remainingHp: number,
  maxHp: number,
): boolean {
  if (remainingHp <= 0) return false;
  if (remainingHp * 2 > maxHp) return false;
  return (remainingHp + amount) * 2 > maxHp;
}

export function changeAbility(
  context: BattleHandlerContext,
  side: BattleSideId,
  abilityId: string,
  refuseUnsuppressible = false,
): boolean {
  const target = context.active(side);
  if (!isUsable(target)) return false;
  if (target.abilityId === abilityId) return false;
  if (
    refuseUnsuppressible &&
    CANNOT_BE_SUPPRESSED_ABILITY_IDS.has(target.abilityId)
  ) {
    return false;
  }
  if (!context.canChangeAbility(side, abilityId)) return false;
  target.abilityId = abilityId;
  return true;
}

export function dealFixedDamage(
  context: BattleHandlerContext,
  targetSide: BattleSideId,
  amount: number,
  moveId: string | undefined = context.currentMove?.move.id,
): void {
  context.applyDamage(targetSide, amount, {
    source: 'move',
    sourceSide: context.side,
    ...(moveId === undefined ? {} : { moveId }),
  });
}

export function semiInvulnerableCharge(
  context: BattleHandlerContext,
  moveId: string,
  prepareMessage: string,
  failOnSetFailure = false,
): void {
  if (context.flags?.continued === true) {
    context.removeVolatile(context.side, 'semi-invulnerable');
    return;
  }
  const applied = context.setVolatile(context.side, {
    id: 'semi-invulnerable',
    handlerId: moveId,
    sourceSide: context.side,
    sourceMoveId: moveId,
  });
  if (!applied && failOnSetFailure) {
    failMove(context);
    return;
  }
  context.setMoveLock(moveId, 1);
  context.message(
    `${context.name(context.active(context.side))} ${prepareMessage}`,
  );
}

export function semiInvulnerableImmunity(
  context: BattleHandlerContext,
  event: MoveImmunityHookEvent,
  allowedMoves?: ReadonlySet<string>,
): void {
  if (context.currentMove === null || context.currentMove.targetSide !== context.side) {
    return;
  }
  if (context.getVolatile(context.side, 'semi-invulnerable') === undefined) {
    return;
  }
  if (event.miss === true || event.immune) return;
  if (allowedMoves?.has(context.currentMove.move.id)) return;
  event.miss = true;
  event.message = `${context.name(context.active(context.side))} avoided the attack!`;
}

export function semiInvulnerableDoubleDamage(
  context: BattleHandlerContext,
  event: { damage: { power: number } },
  moves: ReadonlySet<string>,
  requiresVolatile = false,
): void {
  if (context.currentMove === null || context.currentMove.targetSide !== context.side) {
    return;
  }
  if (
    requiresVolatile &&
    !hasVolatile(context, context.side, 'semi-invulnerable')
  ) {
    return;
  }
  if (!moves.has(context.currentMove.move.id)) return;
  event.damage.power *= 2;
}

export function immuneMove(
  ctx: BattleHandlerContext,
  targetSide: BattleSideId,
  message: string,
): void {
  const moveId = ctx.currentMove?.move.id;
  if (moveId === undefined) return;
  ctx.emit({
    kind: 'move-immune',
    side: ctx.side,
    targetSide,
    moveId,
    message,
  });
}

export function isAttacker(
  context: BattleHandlerContext,
  current: { readonly side: BattleSideId },
): boolean {
  return context.side === current.side;
}

export function isDefender(
  context: BattleHandlerContext,
  current: { readonly targetSide: BattleSideId },
): boolean {
  return context.side === current.targetSide;
}

export function applyAuraBoost(
  event: ModifyDamageHookEvent,
  normalMultiplier: number,
  brokenMultiplier: number,
): void {
  if (event.damage.auraApplied) return;
  event.damage.auraApplied = true;
  const multiplier = event.flags.auraBroken
    ? brokenMultiplier
    : normalMultiplier;
  event.damage.power = Math.floor(event.damage.power * multiplier);
}

/**
 * Type-resist Berries halve a matching super-effective hit and are consumed.
 * A substitute absorbing the hit or a non-super-effective hit leaves the
 * Berry untouched.
 */
export function resistanceBerry(
  handlerId: string,
  moveType: TypeId,
): BattleHandlerImplementation {
  return {
    kind: 'item',
    handlerId,
    hooks: {
      'modify-damage': (context, event) => {
        if (event.side === event.current.side) return;
        if (event.current.hitSubstitute) return;
        if (event.current.modifiers.type !== moveType) return;
        if (event.damage.typeEffectiveness <= 1) return;
        const active = context.active(context.side);
        context.activateItem(
          context.side,
          `${context.name(active)}'s ${itemName(context, handlerId)} weakened the damage!`,
        );
        event.damage.finalMultiplier *= 0.5;
        context.consumeHeldItem(context.side);
      },
    },
  };
}

/** Gen IX `onFoeTryMove` exceptions for moves whose target is `all`. */
export const PRIORITY_BLOCK_ALL_TARGET_EXCEPTIONS: ReadonlySet<string> = new Set([
  'flower-shield',
  'perish-song',
  'rototiller',
]);

export function blocksPriorityMove(
  context: BattleHandlerContext,
  event: MoveStartHookEvent,
): boolean {
  if (context.side !== event.current.targetSide) return false;
  if (event.current.side === context.side) return false;
  const move = event.move;
  if (move.target === 'foe-side') return false;
  if (
    move.target === 'all' &&
    !PRIORITY_BLOCK_ALL_TARGET_EXCEPTIONS.has(move.id)
  ) {
    return false;
  }
  if (move.target !== 'all' && !moveTargetsOpponentActive(move)) return false;
  return Math.floor(event.modifiers.priority) > 0;
}

export function matchesSpecies(
  context: BattleHandlerContext,
  combatant: { readonly speciesId: string },
  speciesId: string,
  dexNumber: number,
): boolean {
  return (
    combatant.speciesId === speciesId ||
    context.content.species[combatant.speciesId]?.dexNumber === dexNumber
  );
}

export function critStageItem(
  handlerId: string,
  critStage: number,
  species?: { readonly id: string; readonly dexNumber: number },
): BattleHandlerImplementation {
  return {
    kind: 'item',
    handlerId,
    hooks: {
      'modify-crit': (context, event) => {
        if (context.side !== event.current.side) return;
        if (
          species !== undefined &&
          !matchesSpecies(context, event.attacker, species.id, species.dexNumber)
        ) {
          return;
        }
        event.critStage += critStage;
      },
    },
  };
}

/**
 * Showdown's `onTakeItem` protection: an item with a species restriction
 * cannot be taken when either the holder or the taking Pokémon is that
 * species (Adamant Crystal / Dialga; Memories / Silvally; Drives / Genesect).
 */
export function withTakeProtectionByDex(
  handler: BattleHandlerImplementation,
  dexNumber: number,
): BattleHandlerImplementation {
  return {
    ...handler,
    hooks: {
      ...handler.hooks,
      'check-take-item': (context, event) => {
        const holder = context.active(event.holderSide);
        const source = context.active(event.sourceSide);
        const holderDex =
          context.content.species[holder.speciesId]?.dexNumber;
        const sourceDex =
          context.content.species[source.speciesId]?.dexNumber;
        if (holderDex === dexNumber || sourceDex === dexNumber) {
          event.blocked = true;
        }
      },
    },
  };
}

/**
 * Showdown's `onTakeItem` protection: an item cannot be taken when either the
 * holder or the taking Pokémon is the protected species (Arceus Plates,
 * Silvally Memories).
 */
export function withTakeProtectionBySpecies(
  handler: BattleHandlerImplementation,
  speciesId: string,
  dexNumber: number,
): BattleHandlerImplementation {
  return {
    ...handler,
    hooks: {
      ...handler.hooks,
      'check-take-item': (context, event) => {
        const holder = context.active(event.holderSide);
        const source = context.active(event.sourceSide);
        if (
          matchesSpecies(context, holder, speciesId, dexNumber) ||
          matchesSpecies(context, source, speciesId, dexNumber)
        ) {
          event.blocked = true;
        }
      },
    },
  };
}

export function typeBoostItem(
  handlerId: string,
  moveType: TypeId,
): BattleHandlerImplementation {
  return {
    kind: 'item',
    handlerId,
    hooks: {
      'modify-damage': (context, event) => {
        if (event.side !== event.current.side) return;
        if (event.current.modifiers.type !== moveType) return;
        event.damage.finalMultiplier *= TYPE_BOOST_MULTIPLIER;
        context.activateItem(
          context.side,
          `The ${itemName(context, handlerId)} boosted the power of ${typeLabel(moveType)}-type moves!`,
        );
      },
    },
  };
}

export function moveTypeOverrideItem(
  handlerId: string,
  moveId: string,
  moveType: TypeId,
): BattleHandlerImplementation {
  return {
    kind: 'item',
    handlerId,
    hooks: {
      'move-start': (context, event) => {
        if (context.side !== event.current.side) return;
        if (event.move.id !== moveId) return;
        event.modifiers.type = moveType;
      },
    },
  };
}

export function memoryItem(
  handlerId: string,
  moveType: TypeId,
): BattleHandlerImplementation {
  return moveTypeOverrideItem(handlerId, 'multi-attack', moveType);
}

type BagItemHookEvent = CheckItemUseHookEvent | UseItemHookEvent;

export function bagItemTarget(
  context: BattleHandlerContext,
  event: BagItemHookEvent,
): Combatant {
  return context.combatant(context.side, event.targetPartyIndex);
}

export function healingItemHandler(
  handlerId: string,
  amount: number | 'max',
): BattleHandlerImplementation {
  return {
    kind: 'item',
    handlerId,
    hooks: {
      'check-item-use': (context, event) => {
        const target = bagItemTarget(context, event);
        event.usable = target.hp > 0 && target.hp < target.maxHp;
      },
      'use-item': (context, event) => {
        const target = bagItemTarget(context, event);
        const healed = context.applyHeal(
          context.side,
          amount === 'max' ? target.maxHp : amount,
          {
            partyIndex: event.targetPartyIndex,
            source: 'item',
          },
        );
        context.message(
          `${context.name(target)}'s HP was restored by ${healed} point${healed === 1 ? '' : 's'}.`,
        );
      },
    },
  };
}
