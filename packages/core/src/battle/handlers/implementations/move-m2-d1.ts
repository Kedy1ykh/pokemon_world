import type { MoveRecord } from '../../../content';
import { formFactsForGender } from '../../forms';
import { BATTLE_STAT_KEYS } from '../../stages';
import { TERRAIN_END_MESSAGES } from '../../terrain';
import type { BattleSideId, BattleStatKey } from '../../types';
import type { BattleHandlerContext } from '../context';
import type { MoveImmunityHookEvent } from '../hooks';
import type { BattleHandlerImplementation } from '../registry';
import {
  failMove,
  moveMakesContact as moveMakesContactShared,
} from './move-helpers';

/**
 * M2 remaining move handlers for batch move-d1 (issue #106).
 *
 * Behavior follows the frozen Gen IX/Showdown oracle. Where a handler needs
 * new battle state (sleep-usable moves, Snatch interception, previous-move
 * failure), the engine tracks it explicitly and the handler only consumes it.
 */

function isUsable(ctx: BattleHandlerContext, side: BattleSideId): boolean {
  const combatant = ctx.active(side);
  return !combatant.fainted && combatant.hp > 0;
}

function moveName(ctx: BattleHandlerContext, moveId: string): string {
  return ctx.content.moves[moveId]?.name ?? moveId;
}

/** Snore and Sleep Talk are usable while asleep or by Comatose. */
function isAsleepForMoves(
  ctx: BattleHandlerContext,
  side: BattleSideId,
): boolean {
  const active = ctx.active(side);
  return active.status === 'slp' || active.abilityId === 'comatose';
}

function flinchTarget(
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

function moveMakesContact(
  ctx: BattleHandlerContext,
  attackerSide: BattleSideId,
  move: MoveRecord,
): boolean {
  return moveMakesContactShared(
    ctx.active(attackerSide),
    move,
    ctx.currentMove?.modifiers,
  );
}

/** Shared stall check and volatile setup for Protect-like moves. */
function beginProtection(ctx: BattleHandlerContext, moveId: string): boolean {
  const existing = ctx.getVolatile(ctx.side, 'stall');
  let counter = 3;
  if (existing !== undefined) {
    counter = existing.data ?? 3;
    if (ctx.rng.nextInt(counter) !== 0) {
      ctx.removeVolatile(ctx.side, 'stall');
      failMove(ctx);
      return false;
    }
    counter = Math.min(729, counter * 3);
  }
  ctx.setVolatile(ctx.side, {
    id: 'protect',
    handlerId: moveId,
    turnsRemaining: 1,
    sourceSide: ctx.side,
    sourceMoveId: moveId,
  });
  ctx.setVolatile(ctx.side, {
    id: 'stall',
    handlerId: moveId,
    turnsRemaining: 2,
    data: counter,
    sourceSide: ctx.side,
    sourceMoveId: moveId,
  });
  return true;
}

/** True when the protected side just blocked the current move. */
function protectBlocksMove(
  ctx: BattleHandlerContext,
  event: MoveImmunityHookEvent,
  blockStatus = true,
): boolean {
  if (ctx.currentMove === null || ctx.currentMove.targetSide !== ctx.side) {
    return false;
  }
  if (event.miss === true || event.immune) return false;
  if (ctx.getVolatile(ctx.side, 'protect') === undefined) return false;
  if (!blockStatus && ctx.currentMove.move.category === 'status') {
    return false;
  }
  if (!event.move.flags.includes('protect')) return false;
  event.miss = true;
  event.message = `${ctx.name(ctx.active(ctx.side))} protected itself!`;
  return true;
}

function restoreFormTypes(ctx: BattleHandlerContext): void {
  const active = ctx.active(ctx.side);
  const form = ctx.content.forms[active.formKey];
  if (form === undefined) return;
  active.types = formFactsForGender(form, active.gender).types;
}

export const BATTLE_MOVE_HANDLERS_M2_D1: readonly BattleHandlerImplementation[] =
  [
    {
      kind: 'move',
      handlerId: 'silk-trap',
      hooks: {
        'move-effect': (ctx) => {
          beginProtection(ctx, 'silk-trap');
        },
        'move-immunity': (ctx, event) => {
          // Silk Trap only protects from damaging moves (Showdown passes
          // blockStatus=false); status moves go through.
          if (!protectBlocksMove(ctx, event, false)) return;
          const attackerSide = ctx.opponent(ctx.side);
          if (!isUsable(ctx, attackerSide)) return;
          if (!moveMakesContact(ctx, attackerSide, event.move)) return;
          ctx.changeStages(attackerSide, { spe: -1 }, { sourceSide: ctx.side });
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'sketch',
      hooks: {
        'move-effect': (ctx, event) => {
          const user = ctx.active(ctx.side);
          const target = ctx.active(event.targetSide);
          const lastMoveId = target.lastMoveId;
          const copied =
            lastMoveId === null ? undefined : ctx.content.moves[lastMoveId];
          if (
            copied === undefined ||
            copied.flags.includes('nosketch') ||
            user.moves.some((slot) => slot.moveId === copied.id)
          ) {
            failMove(ctx);
            return;
          }
          const sketchIndex = user.moves.findIndex(
            (slot) => slot.moveId === 'sketch',
          );
          if (sketchIndex < 0) {
            failMove(ctx);
            return;
          }
          user.moves[sketchIndex] = {
            moveId: copied.id,
            pp: copied.pp,
            maxPp: copied.pp,
          };
          ctx.message(`${ctx.name(user)} learned ${copied.name}!`);
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'skull-bash',
      hooks: {
        'move-start': (_ctx, event) => {
          if (event.flags.continued !== true) event.flags.skipImmunity = true;
        },
        'move-effect': (ctx) => {
          const user = ctx.active(ctx.side);
          if (ctx.flags?.continued === true) {
            ctx.dealMoveDamage();
            return;
          }
          ctx.changeStages(ctx.side, { def: 1 }, { sourceSide: ctx.side });
          ctx.message(`${ctx.name(user)} tucked in its head!`);
          ctx.setMoveLock('skull-bash', 1);
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'sky-attack',
      hooks: {
        'move-start': (_ctx, event) => {
          event.flags.hasSecondary = true;
          if (event.flags.continued !== true) event.flags.skipImmunity = true;
        },
        'move-effect': (ctx) => {
          const user = ctx.active(ctx.side);
          if (ctx.flags?.continued !== true) {
            ctx.message(
              `${ctx.name(user)} became cloaked in a harsh light!`,
            );
            ctx.setMoveLock('sky-attack', 1);
            return;
          }
          ctx.dealMoveDamage();
          const targetSide = ctx.opponent(ctx.side);
          if (
            isUsable(ctx, targetSide) &&
            ctx.currentMove?.hitSubstitute !== true &&
            ctx.trySecondary(30)
          ) {
            flinchTarget(ctx, targetSide, 'sky-attack');
          }
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'sleep-talk',
      hooks: {
        'move-start': (ctx, event) => {
          event.flags.sleepUsable = true;
          if (!isAsleepForMoves(ctx, ctx.side)) {
            event.modifiers.fail = true;
          }
        },
        'move-effect': (ctx) => {
          const user = ctx.active(ctx.side);
          if (!isAsleepForMoves(ctx, ctx.side)) {
            failMove(ctx);
            return;
          }
          const candidates: string[] = [];
          for (const slot of user.moves) {
            const candidate = ctx.content.moves[slot.moveId];
            if (candidate === undefined) continue;
            if (
              candidate.flags.includes('nosleeptalk') ||
              candidate.flags.includes('charge')
            ) {
              continue;
            }
            candidates.push(candidate.id);
          }
          if (candidates.length === 0) {
            failMove(ctx);
            return;
          }
          const picked =
            candidates[ctx.rng.nextInt(candidates.length)] ?? candidates[0]!;
          ctx.useMove(picked);
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'smelling-salts',
      hooks: {
        'move-effect': (ctx, event) => {
          const target = ctx.active(event.targetSide);
          event.modifiers.power = target.status === 'par' ? 140 : 70;
          ctx.dealMoveDamage();
          const after = ctx.active(event.targetSide);
          if (after.status === 'par') {
            ctx.cureStatus(event.targetSide);
          }
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'snap-trap',
      hooks: {
        'move-effect': (ctx) => {
          ctx.dealMoveDamage();
          const targetSide = ctx.opponent(ctx.side);
          if (!isUsable(ctx, targetSide)) return;
          const target = ctx.active(targetSide);
          if (
            target.volatiles.some(
              (volatile) => volatile.id === 'partially-trapped',
            )
          ) {
            return;
          }
          const user = ctx.active(ctx.side);
          const applied = ctx.setVolatile(targetSide, {
            id: 'partially-trapped',
            handlerId: 'snap-trap',
            turnsRemaining: 5 + ctx.rng.nextInt(2),
            sourceSide: ctx.side,
            sourceInstanceId: user.instanceId,
            sourceMoveId: 'snap-trap',
            traps: true,
          });
          if (applied) {
            ctx.message(
              `${ctx.name(target)} was squeezed by ${ctx.name(user)}!`,
            );
          }
        },
        'volatile-turn-end': (ctx, event) => {
          if (
            event.volatile.id !== 'partially-trapped' ||
            event.volatile.handlerId !== 'snap-trap'
          ) {
            return;
          }
          const active = ctx.active(ctx.side);
          const sourceSide = event.volatile.sourceSide;
          const sourceInstanceId = event.volatile.sourceInstanceId;
          const source =
            sourceSide === undefined ? undefined : ctx.active(sourceSide);
          if (
            sourceSide === undefined ||
            source === undefined ||
            source.instanceId !== sourceInstanceId ||
            source.fainted ||
            source.hp <= 0
          ) {
            ctx.removeVolatile(ctx.side, 'partially-trapped');
            return;
          }
          const damaged = ctx.applyDamage(
            ctx.side,
            ctx.partialTrapDamage(ctx.side, sourceSide),
            { source: 'other', sourceSide, moveId: 'snap-trap' },
          );
          if (damaged > 0) {
            ctx.message(
              `${ctx.name(active)} is hurt by ${ctx.name(source)}'s Snap Trap!`,
            );
          }
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'snatch',
      hooks: {
        'move-effect': (ctx) => {
          ctx.setVolatile(ctx.side, {
            id: 'snatch',
            handlerId: 'snatch',
            turnsRemaining: 1,
            sourceSide: ctx.side,
            sourceMoveId: 'snatch',
            interceptMoveFlag: 'snatch',
          });
          ctx.message(
            `${ctx.name(ctx.active(ctx.side))} is waiting for the opponent to make a move!`,
          );
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'snipe-shot',
      hooks: {
        'move-effect': (ctx) => {
          ctx.dealMoveDamage();
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'snore',
      hooks: {
        'move-start': (ctx, event) => {
          event.flags.sleepUsable = true;
          event.flags.hasSecondary = true;
          if (!isAsleepForMoves(ctx, ctx.side)) {
            event.modifiers.fail = true;
          }
        },
        'move-effect': (ctx) => {
          if (!isAsleepForMoves(ctx, ctx.side)) {
            failMove(ctx);
            return;
          }
          ctx.dealMoveDamage();
          const targetSide = ctx.opponent(ctx.side);
          if (
            isUsable(ctx, targetSide) &&
            ctx.currentMove?.hitSubstitute !== true &&
            ctx.trySecondary(30)
          ) {
            flinchTarget(ctx, targetSide, 'snore');
          }
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'soak',
      hooks: {
        'move-effect': (ctx, event) => {
          const target = ctx.active(event.targetSide);
          if (target.types.length === 1 && target.types[0] === 'water') {
            failMove(ctx);
            return;
          }
          target.types = ['water'];
          if (ctx.getVolatile(event.targetSide, 'soak') === undefined) {
            ctx.setVolatile(event.targetSide, {
              id: 'soak',
              handlerId: 'soak',
              sourceSide: ctx.side,
              sourceMoveId: 'soak',
            });
          }
          ctx.message(
            `${ctx.name(target)} transformed into the Water type!`,
          );
        },
        'switch-out': (ctx) => {
          restoreFormTypes(ctx);
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'solar-blade',
      hooks: {
        'move-start': (ctx, event) => {
          const user = ctx.active(ctx.side);
          const alreadyCharged =
            user.lockedMove?.moveId === 'solar-blade' ||
            event.flags.continued === true;
          const sun = ctx.effectiveWeather() === 'sun';
          if (!alreadyCharged && !sun) {
            event.flags.skipImmunity = true;
          }
        },
        'move-effect': (ctx, event) => {
          const user = ctx.active(ctx.side);
          const continued = ctx.flags?.continued === true;
          const sun = ctx.effectiveWeather() === 'sun';
          if (!continued && !sun) {
            ctx.setMoveLock('solar-blade', 1);
            ctx.message(`${ctx.name(user)} absorbed light!`);
            return;
          }
          const weather = ctx.effectiveWeather();
          if (
            weather === 'rain' ||
            weather === 'sandstorm' ||
            weather === 'snow'
          ) {
            event.modifiers.power = Math.floor(
              (event.modifiers.power ?? 125) / 2,
            );
          }
          ctx.dealMoveDamage();
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'sparkling-aria',
      hooks: {
        'move-start': (_ctx, event) => {
          event.flags.hasSecondary = true;
        },
        'move-effect': (ctx) => {
          ctx.dealMoveDamage();
          const targetSide = ctx.opponent(ctx.side);
          if (
            !isUsable(ctx, targetSide) ||
            ctx.currentMove?.hitSubstitute === true
          ) {
            return;
          }
          const target = ctx.active(targetSide);
          if (target.status === 'brn' && ctx.trySecondary(100)) {
            ctx.cureStatus(targetSide);
          }
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'spectral-thief',
      hooks: {
        'move-effect': (ctx, event) => {
          const user = ctx.active(ctx.side);
          const target = ctx.active(event.targetSide);
          const stolen: Partial<Record<BattleStatKey, number>> = {};
          let any = false;
          for (const stat of BATTLE_STAT_KEYS) {
            const stage = target.statStages[stat];
            if (stage > 0) {
              stolen[stat] = stage;
              target.statStages[stat] = 0;
              any = true;
            }
          }
          if (any) {
            ctx.changeStages(ctx.side, stolen, { sourceSide: ctx.side });
            ctx.message(
              `${ctx.name(user)} stole ${ctx.name(target)}'s stat boosts!`,
            );
          }
          ctx.dealMoveDamage();
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'speed-swap',
      hooks: {
        'move-effect': (ctx, event) => {
          const user = ctx.active(ctx.side);
          const target = ctx.active(event.targetSide);
          const userSpeed = user.stats.spe;
          const targetSpeed = target.stats.spe;
          user.stats.spe = targetSpeed;
          target.stats.spe = userSpeed;
          if (ctx.getVolatile(ctx.side, 'speed-swap') === undefined) {
            ctx.setVolatile(ctx.side, {
              id: 'speed-swap',
              handlerId: 'speed-swap',
              data: userSpeed,
              sourceSide: ctx.side,
              sourceMoveId: 'speed-swap',
            });
          }
          if (ctx.getVolatile(event.targetSide, 'speed-swap') === undefined) {
            ctx.setVolatile(event.targetSide, {
              id: 'speed-swap',
              handlerId: 'speed-swap',
              data: targetSpeed,
              sourceSide: ctx.side,
              sourceMoveId: 'speed-swap',
            });
          }
          ctx.message(
            `${ctx.name(user)} switched Speed with ${ctx.name(target)}!`,
          );
        },
        'switch-out': (ctx) => {
          const active = ctx.active(ctx.side);
          const volatile = ctx.getVolatile(ctx.side, 'speed-swap');
          if (volatile?.data !== undefined) {
            active.stats.spe = volatile.data;
          }
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'spiky-shield',
      hooks: {
        'move-effect': (ctx) => {
          beginProtection(ctx, 'spiky-shield');
        },
        'move-immunity': (ctx, event) => {
          if (!protectBlocksMove(ctx, event)) return;
          const attackerSide = ctx.opponent(ctx.side);
          if (!isUsable(ctx, attackerSide)) return;
          if (!moveMakesContact(ctx, attackerSide, event.move)) return;
          const attacker = ctx.active(attackerSide);
          const damage = Math.max(1, Math.floor(attacker.maxHp / 8));
          ctx.message(
            `${ctx.name(attacker)} was hurt by the spiky shield!`,
          );
          ctx.applyDamage(attackerSide, damage, {
            source: 'move',
            sourceSide: ctx.side,
            moveId: 'spiky-shield',
          });
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'spin-out',
      hooks: {
        'move-effect': (ctx) => {
          ctx.dealMoveDamage();
          ctx.changeStages(ctx.side, { spe: -2 }, { sourceSide: ctx.side });
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'spirit-shackle',
      hooks: {
        'move-start': (_ctx, event) => {
          event.flags.hasSecondary = true;
        },
        'move-effect': (ctx) => {
          ctx.dealMoveDamage();
          const targetSide = ctx.opponent(ctx.side);
          if (
            !isUsable(ctx, targetSide) ||
            ctx.currentMove?.hitSubstitute === true
          ) {
            return;
          }
          const target = ctx.active(targetSide);
          if (target.types.includes('ghost')) return;
          if (target.volatiles.some((volatile) => volatile.traps === true)) {
            return;
          }
          if (!ctx.trySecondary(100)) return;
          const applied = ctx.setVolatile(targetSide, {
            id: 'spirit-shackle',
            sourceSide: ctx.side,
            sourceMoveId: 'spirit-shackle',
            traps: true,
          });
          if (applied) {
            ctx.message(`${ctx.name(target)} can no longer escape!`);
          }
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'spite',
      hooks: {
        'move-effect': (ctx) => {
          const targetSide = ctx.opponent(ctx.side);
          const target = ctx.active(targetSide);
          const lastMoveId = target.lastMoveId;
          if (lastMoveId === null) {
            failMove(ctx);
            return;
          }
          const slot = target.moves.find(
            (entry) => entry.moveId === lastMoveId,
          );
          if (slot === undefined || slot.pp <= 0) {
            failMove(ctx);
            return;
          }
          const deducted = Math.min(4, slot.pp);
          slot.pp -= deducted;
          ctx.emit({
            kind: 'pp-spent',
            side: targetSide,
            moveId: lastMoveId,
            pp: slot.pp,
            maxPp: slot.maxPp,
          });
          ctx.message(
            `${ctx.name(target)}'s ${moveName(ctx, lastMoveId)} lost ${deducted} PP!`,
          );
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'spotlight',
      hooks: {
        'move-effect': (ctx) => {
          // Spotlight redirects in doubles; the headless engine is singles.
          failMove(ctx);
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'steam-eruption',
      hooks: {
        'move-start': (ctx, event) => {
          event.flags.hasSecondary = true;
          if (ctx.active(ctx.side).status === 'frz') {
            ctx.cureStatus(ctx.side, {
              message: `${ctx.name(ctx.active(ctx.side))} thawed out!`,
            });
          }
        },
        'move-effect': (ctx) => {
          ctx.dealMoveDamage();
          const targetSide = ctx.opponent(ctx.side);
          if (
            isUsable(ctx, targetSide) &&
            ctx.currentMove?.hitSubstitute !== true &&
            ctx.trySecondary(30)
          ) {
            ctx.applyStatus(targetSide, 'brn', {
              sourceSide: ctx.side,
              sourceMoveId: 'steam-eruption',
            });
          }
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'steel-beam',
      hooks: {
        'move-effect': (ctx) => {
          ctx.dealMoveDamage();
        },
        'move-end': (ctx, event) => {
          if (event.move.id !== 'steel-beam') return;
          const user = ctx.active(ctx.side);
          if (user.fainted || user.hp <= 0) return;
          const damage = Math.max(1, Math.round(user.maxHp / 2));
          ctx.message(`${ctx.name(user)} lost some of its HP!`);
          ctx.applyDamage(ctx.side, damage, {
            source: 'recoil',
            sourceSide: ctx.side,
            moveId: 'steel-beam',
          });
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'steel-roller',
      hooks: {
        'move-start': (ctx, event) => {
          if (ctx.state.field.terrain === null) event.modifiers.fail = true;
        },
        'move-effect': (ctx) => {
          ctx.dealMoveDamage();
          const terrain = ctx.state.field.terrain;
          if (terrain === null) return;
          ctx.state.field.terrain = null;
          ctx.emit({
            kind: 'terrain-end',
            terrain: terrain.kind,
            message: TERRAIN_END_MESSAGES[terrain.kind],
          });
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'stomping-tantrum',
      hooks: {
        'move-effect': (ctx, event) => {
          event.modifiers.power = ctx.active(ctx.side).lastMoveFailed
            ? 150
            : 75;
          ctx.dealMoveDamage();
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'stone-axe',
      hooks: {
        'move-start': (_ctx, event) => {
          event.flags.hasSecondary = true;
        },
        'move-effect': (ctx, event) => {
          ctx.dealMoveDamage();
          if (ctx.flags?.suppressSecondary === true) return;
          if (!isUsable(ctx, ctx.side)) return;
          ctx.addHazard(event.targetSide, 'stealth-rock');
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'stored-power',
      hooks: {
        'move-effect': (ctx, event) => {
          const user = ctx.active(ctx.side);
          let boosts = 0;
          for (const stat of BATTLE_STAT_KEYS) {
            if (user.statStages[stat] > 0) boosts += user.statStages[stat];
          }
          event.modifiers.power = 20 + 20 * boosts;
          ctx.dealMoveDamage();
        },
      },
    },
  ];
