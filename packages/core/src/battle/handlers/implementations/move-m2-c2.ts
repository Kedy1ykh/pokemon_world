import type { BattleSideId } from '../../types';
import type { BattleHandlerContext } from '../context';
import type { BattleHandlerImplementation } from '../registry';
import { confuseTarget, failMove } from './move-helpers';

function isUsable(ctx: BattleHandlerContext, side: BattleSideId): boolean {
  const combatant = ctx.active(side);
  return !combatant.fainted && combatant.hp > 0;
}

function hasVolatile(
  ctx: BattleHandlerContext,
  side: BattleSideId,
  id: string,
): boolean {
  return ctx.active(side).volatiles.some((volatile) => volatile.id === id);
}

function removeScreens(
  ctx: BattleHandlerContext,
  side: BattleSideId,
): void {
  for (const screen of ['reflect', 'light-screen', 'aurora-veil'] as const) {
    ctx.removeScreen(side, screen);
  }
}

/**
 * Power Trick swaps the user's unboosted Attack and Defense stats while its
 * volatile is active; ending the condition swaps them back.
 */
function swapAttackDefense(ctx: BattleHandlerContext): void {
  const active = ctx.active(ctx.side);
  const attack = active.stats.atk;
  active.stats.atk = active.stats.def;
  active.stats.def = attack;
}

/**
 * Adds or restarts the shared Protect stall counter. Quick Guard adds stall
 * without running its own success roll, matching Showdown's onHitSide.
 */
function restartStall(ctx: BattleHandlerContext, moveId: string): void {
  const existing = ctx.getVolatile(ctx.side, 'stall');
  const counter =
    existing === undefined
      ? 3
      : Math.min(729, (existing.data ?? 3) * 3);
  ctx.setVolatile(ctx.side, {
    id: 'stall',
    handlerId: moveId,
    turnsRemaining: 2,
    data: counter,
    sourceSide: ctx.side,
    sourceMoveId: moveId,
  });
}

/** M2-05/06/07 remaining move handlers for batch move-c2 (issue #105). */
export const BATTLE_MOVE_HANDLERS_M2_C2: readonly BattleHandlerImplementation[] = [
  {
    kind: 'move',
    handlerId: 'poltergeist',
    hooks: {
      'move-start': (ctx, event) => {
        const target = ctx.active(ctx.opponent(ctx.side));
        if (target.heldItemId === null) event.modifiers.fail = true;
      },
      'move-effect': (ctx) => {
        ctx.dealMoveDamage();
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'population-bomb',
    hooks: {
      'move-effect': (ctx) => {
        // Loaded Dice deletes Showdown's multiaccuracy flag, so only the first
        // hit checks accuracy, and shortens the ten-hit sequence to 4..10.
        const loadedDice =
          ctx.active(ctx.side).heldItemId === 'loaded-dice';
        const maxHits = loadedDice ? 10 - ctx.rng.nextInt(7) : 10;
        let hits = 0;
        for (let index = 0; index < maxHits; index += 1) {
          const target = ctx.active(ctx.opponent(ctx.side));
          if (target.fainted || target.hp <= 0) break;
          if (index > 0 && !loadedDice && !ctx.rollAccuracy()) break;
          const result = ctx.dealMoveDamage();
          if (result.damage > 0) hits += 1;
        }
        if (hits >= 2) {
          ctx.emit({
            kind: 'multi-hit',
            side: ctx.side,
            hits,
            message: `Hit ${hits} times!`,
          });
        }
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'power-split',
    hooks: {
      'move-effect': (ctx) => {
        const targetSide = ctx.opponent(ctx.side);
        const user = ctx.active(ctx.side);
        const target = ctx.active(targetSide);
        const attack = Math.floor((user.stats.atk + target.stats.atk) / 2);
        const specialAttack = Math.floor(
          (user.stats.spa + target.stats.spa) / 2,
        );
        user.stats.atk = attack;
        target.stats.atk = attack;
        user.stats.spa = specialAttack;
        target.stats.spa = specialAttack;
        ctx.message(
          `${ctx.name(user)} shared its power with ${ctx.name(target)}!`,
        );
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'power-trick',
    hooks: {
      'move-effect': (ctx) => {
        const user = ctx.active(ctx.side);
        if (hasVolatile(ctx, ctx.side, 'powertrick')) {
          if (ctx.removeVolatile(ctx.side, 'powertrick')) {
            swapAttackDefense(ctx);
          }
          ctx.message(`${ctx.name(user)}'s Power Trick wore off!`);
          return;
        }
        const applied = ctx.setVolatile(ctx.side, {
          id: 'powertrick',
          handlerId: 'power-trick',
          sourceSide: ctx.side,
          sourceMoveId: 'power-trick',
        });
        if (!applied) {
          failMove(ctx);
          return;
        }
        swapAttackDefense(ctx);
        ctx.message(`${ctx.name(user)} swapped its Attack and Defense!`);
      },
      'switch-out': (ctx) => {
        if (!hasVolatile(ctx, ctx.side, 'powertrick')) return;
        if (ctx.removeVolatile(ctx.side, 'powertrick')) {
          swapAttackDefense(ctx);
        }
      },
      'switch-in': (ctx) => {
        if (!hasVolatile(ctx, ctx.side, 'powertrick')) return;
        swapAttackDefense(ctx);
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'present',
    hooks: {
      'move-start': (ctx, event) => {
        const roll = ctx.rng.nextInt(10);
        if (roll < 2) {
          event.modifiers.power = 0;
          // Showdown's heal branch carries infiltrates, which bypasses
          // Substitute even though Present itself does not.
          event.modifiers.ignoreSubstitute = true;
        } else if (roll < 6) {
          event.modifiers.power = 40;
        } else if (roll < 9) {
          event.modifiers.power = 80;
        } else {
          event.modifiers.power = 120;
        }
      },
      'move-effect': (ctx, event) => {
        if ((event.modifiers.power ?? 0) <= 0) {
          const targetSide = ctx.opponent(ctx.side);
          const target = ctx.active(targetSide);
          if (target.hp >= target.maxHp) {
            failMove(ctx);
            return;
          }
          ctx.applyHeal(targetSide, Math.round(target.maxHp / 4), {
            source: 'move',
          });
          return;
        }
        ctx.dealMoveDamage();
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'prismatic-laser',
    hooks: {
      'move-start': (ctx, event) => {
        if (ctx.getVolatile(ctx.side, 'mustrecharge') === undefined) return;
        ctx.removeVolatile(ctx.side, 'mustrecharge');
        ctx.emit({
          kind: 'move-blocked',
          side: ctx.side,
          reason: 'recharge',
          moveId: event.move.id,
          message: `${ctx.name(ctx.active(ctx.side))} must recharge!`,
        });
        event.flags.preventMove = true;
      },
      'move-effect': (ctx) => {
        ctx.dealMoveDamage();
        ctx.setVolatile(ctx.side, {
          id: 'mustrecharge',
          handlerId: 'prismatic-laser',
          turnsRemaining: 2,
          sourceSide: ctx.side,
          sourceMoveId: 'prismatic-laser',
        });
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'protect',
    hooks: {
      'move-effect': (ctx) => {
        const existing = ctx.getVolatile(ctx.side, 'stall');
        let counter = 3;
        if (existing !== undefined) {
          counter = existing.data ?? 3;
          if (ctx.rng.nextInt(counter) !== 0) {
            ctx.removeVolatile(ctx.side, 'stall');
            failMove(ctx);
            return;
          }
          counter = Math.min(729, counter * 3);
        }
        ctx.setVolatile(ctx.side, {
          id: 'protect',
          handlerId: 'protect',
          turnsRemaining: 1,
          sourceSide: ctx.side,
          sourceMoveId: 'protect',
        });
        ctx.setVolatile(ctx.side, {
          id: 'stall',
          handlerId: 'protect',
          turnsRemaining: 2,
          data: counter,
          sourceSide: ctx.side,
          sourceMoveId: 'protect',
        });
      },
      'move-immunity': (ctx, event) => {
        if (
          ctx.currentMove === null ||
          ctx.currentMove.targetSide !== ctx.side
        ) {
          return;
        }
        if (event.miss === true || event.immune) return;
        if (ctx.getVolatile(ctx.side, 'protect') === undefined) return;
        if (!event.move.flags.includes('protect')) return;
        event.miss = true;
        event.message = `${ctx.name(ctx.active(ctx.side))} protected itself!`;
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'psyblade',
    hooks: {
      'move-start': (ctx, event) => {
        if (ctx.state.field.terrain?.kind !== 'electric') return;
        event.modifiers.power = Math.floor(
          (event.modifiers.power ?? 80) * 1.5,
        );
      },
      'move-effect': (ctx) => {
        ctx.dealMoveDamage();
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'psychic-fangs',
    hooks: {
      'move-effect': (ctx) => {
        removeScreens(ctx, ctx.opponent(ctx.side));
        ctx.dealMoveDamage();
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'psychic-noise',
    hooks: {
      // One entry point serves both the move itself (secondary marking) and
      // the healblock volatile it leaves on a target (healing moves fail).
      'move-start': (ctx, event) => {
        if (event.move.id === 'psychic-noise') {
          event.flags.hasSecondary = true;
        }
        if (!hasVolatile(ctx, ctx.side, 'healblock')) return;
        if (!event.move.flags.includes('heal')) return;
        event.flags.preventMove = true;
        ctx.emit({
          kind: 'move-blocked',
          side: ctx.side,
          reason: 'heal-block',
          moveId: event.move.id,
          message: `${ctx.name(ctx.active(ctx.side))} can't use ${event.move.name} because of Heal Block!`,
        });
      },
      'move-effect': (ctx) => {
        ctx.dealMoveDamage();
        const targetSide = ctx.opponent(ctx.side);
        if (!isUsable(ctx, targetSide)) return;
        if (ctx.currentMove?.hitSubstitute === true) return;
        if (!ctx.trySecondary(100)) return;
        if (hasVolatile(ctx, targetSide, 'healblock')) return;
        const target = ctx.active(targetSide);
        const applied = ctx.setVolatile(targetSide, {
          id: 'healblock',
          handlerId: 'psychic-noise',
          turnsRemaining: 2,
          sourceSide: ctx.side,
          sourceMoveId: 'psychic-noise',
        });
        if (applied) {
          ctx.message(`${ctx.name(target)} was prevented from healing!`);
        }
      },
      'check-heal': (ctx, event) => {
        if (!hasVolatile(ctx, ctx.side, 'healblock')) return;
        event.blocked = true;
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'psycho-boost',
    hooks: {
      'move-effect': (ctx) => {
        ctx.dealMoveDamage();
        ctx.changeStages(ctx.side, { spa: -2 }, { sourceSide: ctx.side });
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'psycho-shift',
    hooks: {
      'move-effect': (ctx) => {
        const user = ctx.active(ctx.side);
        const targetSide = ctx.opponent(ctx.side);
        if (user.status === null) {
          failMove(ctx);
          return;
        }
        const applied = ctx.applyStatus(targetSide, user.status, {
          sourceSide: ctx.side,
          sourceMoveId: 'psycho-shift',
        });
        if (!applied) {
          failMove(ctx);
          return;
        }
        ctx.cureStatus(ctx.side);
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'psystrike',
    hooks: {
      'move-start': (_ctx, event) => {
        event.modifiers.defensiveStat = 'def';
      },
      'move-effect': (ctx) => {
        ctx.dealMoveDamage();
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'psywave',
    hooks: {
      'move-effect': (ctx) => {
        const user = ctx.active(ctx.side);
        const targetSide = ctx.opponent(ctx.side);
        const roll = 50 + ctx.rng.nextInt(101);
        const amount = Math.max(
          1,
          Math.floor((roll * user.level) / 100),
        );
        ctx.applyDamage(targetSide, amount, {
          source: 'move',
          sourceSide: ctx.side,
          moveId: 'psywave',
        });
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'purify',
    hooks: {
      'move-effect': (ctx) => {
        const targetSide = ctx.opponent(ctx.side);
        const target = ctx.active(targetSide);
        if (target.status === null) {
          failMove(ctx);
          return;
        }
        ctx.cureStatus(targetSide);
        const user = ctx.active(ctx.side);
        ctx.applyHeal(ctx.side, Math.ceil(user.maxHp / 2), {
          source: 'move',
        });
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'quash',
    hooks: {
      'move-effect': (ctx) => {
        // Showdown's onHit returns false when there is only one active
        // Pokémon per side, so Quash always fails in a single battle.
        failMove(ctx);
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'quick-guard',
    hooks: {
      'move-effect': (ctx) => {
        ctx.setVolatile(ctx.side, {
          id: 'quickguard',
          handlerId: 'quick-guard',
          turnsRemaining: 1,
          sourceSide: ctx.side,
          sourceMoveId: 'quick-guard',
        });
        restartStall(ctx, 'quick-guard');
      },
      'move-immunity': (ctx, event) => {
        if (
          ctx.currentMove === null ||
          ctx.currentMove.targetSide !== ctx.side
        ) {
          return;
        }
        if (event.miss === true || event.immune) return;
        if (ctx.getVolatile(ctx.side, 'quickguard') === undefined) return;
        if (!event.move.flags.includes('protect')) return;
        if (ctx.currentMove.modifiers.priority <= 0) return;
        event.miss = true;
        event.message = `${ctx.name(ctx.active(ctx.side))} protected itself!`;
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'rage',
    hooks: {
      'move-effect': (ctx) => {
        ctx.dealMoveDamage();
        ctx.setVolatile(ctx.side, {
          id: 'rage',
          handlerId: 'rage',
          sourceSide: ctx.side,
          sourceMoveId: 'rage',
        });
      },
      'move-start': (ctx) => {
        if (hasVolatile(ctx, ctx.side, 'rage')) {
          ctx.removeVolatile(ctx.side, 'rage');
        }
      },
      'after-damage': (ctx, event) => {
        if (event.source !== 'move') return;
        if (event.move === undefined || event.move.category === 'status') {
          return;
        }
        if (
          event.sourceSide === undefined ||
          event.sourceSide === ctx.side
        ) {
          return;
        }
        if (!hasVolatile(ctx, ctx.side, 'rage')) return;
        ctx.changeStages(ctx.side, { atk: 1 }, { sourceSide: ctx.side });
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'rage-fist',
    hooks: {
      'move-start': (ctx, event) => {
        const user = ctx.active(ctx.side);
        event.modifiers.power = Math.min(
          350,
          50 + 50 * user.timesAttacked,
        );
      },
      'move-effect': (ctx) => {
        ctx.dealMoveDamage();
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'rage-powder',
    hooks: {
      'move-effect': (ctx) => {
        // Showdown's onTry requires more than one active Pokémon per half;
        // the headless engine is a single battle, so Rage Powder fails.
        failMove(ctx);
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'raging-bull',
    hooks: {
      'move-start': (ctx, event) => {
        const formKey = ctx.active(ctx.side).formKey;
        if (formKey.startsWith('tauros-paldea-combat')) {
          event.modifiers.type = 'fighting';
        } else if (formKey.startsWith('tauros-paldea-blaze')) {
          event.modifiers.type = 'fire';
        } else if (formKey.startsWith('tauros-paldea-aqua')) {
          event.modifiers.type = 'water';
        }
      },
      'move-effect': (ctx) => {
        removeScreens(ctx, ctx.opponent(ctx.side));
        ctx.dealMoveDamage();
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'raging-fury',
    hooks: {
      'move-effect': (ctx) => {
        const continued = ctx.flags?.continued === true;
        if (!continued && !hasVolatile(ctx, ctx.side, 'raging-fury')) {
          const total = 2 + ctx.rng.nextInt(2);
          ctx.setVolatile(ctx.side, {
            id: 'raging-fury',
            handlerId: 'raging-fury',
            sourceSide: ctx.side,
            sourceMoveId: 'raging-fury',
            turnsRemaining: total,
          });
          if (ctx.active(ctx.side).lockedMove === null) {
            ctx.setMoveLock('raging-fury', total - 1);
          }
        }
        ctx.dealMoveDamage();
      },
      'volatile-turn-end': (ctx) => {
        const active = ctx.active(ctx.side);
        const volatile = ctx.getVolatile(ctx.side, 'raging-fury');
        if (volatile === undefined) return;
        if (active.status === 'slp') {
          ctx.removeVolatile(ctx.side, 'raging-fury');
          ctx.clearMoveLock();
          return;
        }
        if (
          volatile.turnsRemaining !== undefined &&
          volatile.turnsRemaining <= 1
        ) {
          if (active.hp > 0) {
            confuseTarget(ctx, ctx.side, {
              sourceSide: ctx.side,
              sourceMoveId: 'raging-fury',
            });
          }
          ctx.clearMoveLock();
        }
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'razor-wind',
    hooks: {
      'move-start': (_ctx, event) => {
        if (event.flags.continued !== true) event.flags.skipImmunity = true;
      },
      'move-effect': (ctx) => {
        if (ctx.flags?.continued !== true) {
          ctx.setMoveLock('razor-wind', 1);
          ctx.message(
            `${ctx.name(ctx.active(ctx.side))} whipped up a whirlwind!`,
          );
          return;
        }
        ctx.dealMoveDamage();
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'recycle',
    hooks: {
      'move-effect': (ctx) => {
        const user = ctx.active(ctx.side);
        if (user.heldItemId !== null || user.lastConsumedItemId === null) {
          failMove(ctx);
          return;
        }
        const itemId = user.lastConsumedItemId;
        user.heldItemId = itemId;
        user.lastConsumedItemId = null;
        user.lastConsumedItemTurn = null;
        const itemName = ctx.content.items[itemId]?.name ?? itemId;
        ctx.message(`${ctx.name(user)} found one ${itemName}!`);
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'reflect-type',
    hooks: {
      'move-effect': (ctx) => {
        const user = ctx.active(ctx.side);
        const target = ctx.active(ctx.opponent(ctx.side));
        const species = ctx.content.species[user.speciesId];
        // Showdown rejects Arceus and Silvally (Multitype/RKS System).
        if (
          species !== undefined &&
          (species.dexNumber === 493 || species.dexNumber === 773)
        ) {
          failMove(ctx);
          return;
        }
        user.types = [...target.types];
        ctx.message(
          `${ctx.name(user)} copied ${ctx.name(target)}'s type!`,
        );
      },
    },
  },
];
