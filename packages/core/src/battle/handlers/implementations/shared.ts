import type { TypeId } from '../../../content';
import { formFactsForGender } from '../../forms';
import type { BattleSideId } from '../../types';
import type { BattleHandlerContext } from '../context';
import type { ModifyDamageHookEvent } from '../hooks';
import type { BattleHandlerImplementation } from '../registry';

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

export function abilityTitle(
  context: BattleHandlerContext,
  side: BattleSideId,
): string {
  const active = context.active(side);
  return context.content.abilities[active.abilityId]?.name ?? active.abilityId;
}

export function announce(
  context: BattleHandlerContext,
  side: BattleSideId = context.side,
): void {
  const active = context.active(side);
  context.activateAbility(
    side,
    `${context.name(active)}'s ${abilityTitle(context, side)}!`,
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
