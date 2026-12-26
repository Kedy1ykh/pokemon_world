import { BATTLE_STAT_KEYS, emptyStatStages } from '../../stages';
import { TERRAIN_END_MESSAGES } from '../../terrain';
import type { BattleHandlerContext } from '../context';
import type { BattleHandlerImplementation, BattleHandlerHooks } from '../registry';
import type { BattleSideId } from '../../types';
import { failMove } from './move-helpers';

function clearTerrain(ctx: BattleHandlerContext): void {
  const terrain = ctx.state.field.terrain;
  if (terrain === null) return;
  ctx.state.field.terrain = null;
  ctx.emit({
    kind: 'terrain-end',
    terrain: terrain.kind,
    message: TERRAIN_END_MESSAGES[terrain.kind],
  });
}

function breakProtection(ctx: BattleHandlerContext): void {
  const targetSide = ctx.opponent(ctx.side);
  if (ctx.removeVolatile(targetSide, 'protect')) {
    ctx.message('It broke through the protection!');
  }
}

function ohkoHooks(moveId: string): BattleHandlerHooks {
  return {
    'move-start': (ctx, event) => {
      const user = ctx.active(ctx.side);
      const target = ctx.active(event.targetSide);
      if (target.level > user.level) {
        event.modifiers.fail = true;
        event.modifiers.failMessage = `It doesn't affect ${ctx.name(target)}...`;
        return;
      }
      // OHKO accuracy ignores accuracy/evasion stages: 30% plus the level
      // lead. Gravity is applied by the engine after move hooks, but OHKO
      // moves use the Accuracy event rather than ModifyAccuracy, so undo the
      // engine's Gravity multiplication here.
      const baseAccuracy = 30 + (user.level - target.level);
      event.modifiers.accuracy =
        ctx.state.field.gravityTurns > 0
          ? Math.ceil((baseAccuracy * 4096 - 2047) / 6840)
          : baseAccuracy;
      event.modifiers.ignoreAttackerStages = true;
      event.modifiers.ignoreDefenderEvasion = true;
    },
    'move-effect': (ctx, event) => {
      const targetSide = event.targetSide;
      const target = ctx.active(targetSide);
      ctx.applyDamage(targetSide, target.maxHp, {
        source: 'move',
        sourceSide: ctx.side,
        moveId,
      });
    },
  };
}

function rechargeHooks(moveId: string): BattleHandlerHooks {
  return {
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
        handlerId: moveId,
        turnsRemaining: 2,
        sourceSide: ctx.side,
        sourceMoveId: moveId,
      });
    },
  };
}

function isBerryOrGem(ctx: BattleHandlerContext, itemId: string): boolean {
  if (itemId.endsWith('-berry')) return true;
  if (!itemId.endsWith('-gem')) return false;
  // TM "Power Gem" is an item id ending in -gem, but it is a TM, not a Gem.
  return ctx.content.items[itemId]?.tm === undefined;
}

function isUsable(ctx: BattleHandlerContext, side: BattleSideId) {
  const combatant = ctx.active(side);
  return !combatant.fainted && combatant.hp > 0;
}

function hardPressPower(hp: number, maxHp: number): number {
  const scaled = Math.floor((hp * 4096) / maxHp);
  const power = Math.floor(
    Math.floor((100 * (100 * scaled) + 2048 - 1) / 4096) / 100,
  );
  return power > 0 ? power : 1;
}

function weightPower(userWeight: number, targetWeight: number): number {
  if (userWeight >= targetWeight * 5) return 120;
  if (userWeight >= targetWeight * 4) return 100;
  if (userWeight >= targetWeight * 3) return 80;
  if (userWeight >= targetWeight * 2) return 60;
  return 40;
}

function hasStatusForPowerBoost(
  ctx: BattleHandlerContext,
  side: BattleSideId,
): boolean {
  const target = ctx.active(side);
  return target.status !== null || target.abilityId === 'comatose';
}

/** M2-05/06/07 remaining move handlers for batch move-b2 (issue #104). */
export const BATTLE_MOVE_HANDLERS_M2_B2: readonly BattleHandlerImplementation[] = [
  {
    kind: 'move',
    handlerId: 'guillotine',
    hooks: ohkoHooks('guillotine'),
  },
  {
    kind: 'move',
    handlerId: 'haze',
    hooks: {
      'move-effect': (ctx) => {
        for (const side of ['player', 'opponent'] as const) {
          ctx.active(side).statStages = emptyStatStages();
        }
        ctx.message('All stat changes were eliminated!');
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'headlong-rush',
    hooks: {
      'move-effect': (ctx) => {
        ctx.dealMoveDamage();
        ctx.changeStages(ctx.side, { def: -1, spd: -1 }, {
          sourceSide: ctx.side,
        });
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'heart-swap',
    hooks: {
      'move-effect': (ctx, event) => {
        const user = ctx.active(ctx.side);
        const target = ctx.active(event.targetSide);
        for (const stat of BATTLE_STAT_KEYS) {
          const userValue = user.statStages[stat];
          user.statStages[stat] = target.statStages[stat];
          target.statStages[stat] = userValue;
        }
        ctx.message(
          `${ctx.name(user)} swapped stat changes with ${ctx.name(target)}!`,
        );
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'high-jump-kick',
    hooks: {
      'move-effect': (ctx) => {
        ctx.dealMoveDamage();
      },
      'move-end': (ctx, event) => {
        // Showdown's onMoveFail fires when the attack fails to hit (miss,
        // immunity, protection). Moves that could not be attempted (sleep,
        // flinch, Gravity) never reach finishMove and must not crash.
        if (event.current.hit) return;
        const user = ctx.active(ctx.side);
        if (user.fainted || user.hp <= 0) return;
        ctx.message(`${ctx.name(user)} kept going and crashed!`);
        ctx.applyDamage(ctx.side, Math.floor(user.maxHp / 2), {
          source: 'other',
          moveId: event.move.id,
        });
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'horn-drill',
    hooks: ohkoHooks('horn-drill'),
  },
  {
    kind: 'move',
    handlerId: 'hydro-cannon',
    hooks: rechargeHooks('hydro-cannon'),
  },
  {
    kind: 'move',
    handlerId: 'hyper-beam',
    hooks: rechargeHooks('hyper-beam'),
  },
  {
    kind: 'move',
    handlerId: 'hyperspace-fury',
    hooks: {
      'move-start': (ctx, event) => {
        const user = ctx.active(ctx.side);
        if (user.formKey !== 'hoopa-unbound') {
          event.modifiers.fail = true;
          event.modifiers.failMessage =
            'Only a Pokemon whose form is Hoopa Unbound can use this move.';
          return;
        }
        breakProtection(ctx);
      },
      'move-effect': (ctx) => {
        ctx.dealMoveDamage();
        ctx.changeStages(ctx.side, { def: -1 }, { sourceSide: ctx.side });
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'hyperspace-hole',
    hooks: {
      'move-start': (ctx) => {
        breakProtection(ctx);
      },
      'move-effect': (ctx) => {
        ctx.dealMoveDamage();
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'ice-hammer',
    hooks: {
      'move-effect': (ctx) => {
        ctx.dealMoveDamage();
        ctx.changeStages(ctx.side, { spe: -1 }, { sourceSide: ctx.side });
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'ice-spinner',
    hooks: {
      'move-effect': (ctx) => {
        ctx.dealMoveDamage();
        const user = ctx.active(ctx.side);
        if (user.fainted || user.hp <= 0) return;
        clearTerrain(ctx);
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'incinerate',
    hooks: {
      'move-effect': (ctx) => {
        ctx.dealMoveDamage();
        if (ctx.currentMove?.hitSubstitute === true) return;
        const targetSide = ctx.opponent(ctx.side);
        const target = ctx.active(targetSide);
        const itemId = target.heldItemId;
        if (itemId === null || !isBerryOrGem(ctx, itemId)) return;
        if (!ctx.canTakeItem(targetSide, ctx.side)) return;
        const itemName = ctx.content.items[itemId]?.name ?? itemId;
        if (!ctx.consumeHeldItem(targetSide)) return;
        ctx.message(`${ctx.name(target)}'s ${itemName} was burned up!`);
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'hard-press',
    hooks: {
      'move-effect': (ctx, event) => {
        const target = ctx.active(event.targetSide);
        event.modifiers.power = hardPressPower(target.hp, target.maxHp);
        ctx.dealMoveDamage();
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'heat-crash',
    hooks: {
      'move-effect': (ctx, event) => {
        const user = ctx.active(ctx.side);
        const target = ctx.active(event.targetSide);
        event.modifiers.power = weightPower(user.weightKg, target.weightKg);
        ctx.dealMoveDamage();
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'heavy-slam',
    hooks: {
      'move-effect': (ctx, event) => {
        const user = ctx.active(ctx.side);
        const target = ctx.active(event.targetSide);
        event.modifiers.power = weightPower(user.weightKg, target.weightKg);
        ctx.dealMoveDamage();
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'hex',
    hooks: {
      'move-effect': (ctx, event) => {
        event.modifiers.power = hasStatusForPowerBoost(ctx, event.targetSide)
          ? 130
          : 65;
        ctx.dealMoveDamage();
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'hydro-steam',
    hooks: {
      'move-effect': (ctx) => {
        ctx.dealMoveDamage();
      },
      'modify-damage': (ctx, event) => {
        // Showdown's Sun switches Hydro Steam from the usual 0.5x Water
        // penalty to a 1.5x boost. The engine already applied the 0.5x, so
        // undo it and apply the boost (0.5 * 3 = 1.5).
        if (ctx.effectiveWeather() !== 'sun') return;
        event.damage.weather *= 3;
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'infernal-parade',
    hooks: {
      'move-start': (_ctx, event) => {
        event.flags.hasSecondary = true;
      },
      'move-effect': (ctx, event) => {
        event.modifiers.power = hasStatusForPowerBoost(ctx, event.targetSide)
          ? 120
          : 60;
        ctx.dealMoveDamage();
        if (ctx.currentMove?.hitSubstitute === true) return;
        if (isUsable(ctx, event.targetSide) && ctx.trySecondary(30)) {
          ctx.applyStatus(event.targetSide, 'brn', {
            sourceSide: ctx.side,
            sourceMoveId: 'infernal-parade',
          });
        }
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'grudge',
    hooks: {
      'move-effect': (ctx) => {
        const user = ctx.active(ctx.side);
        if (ctx.getVolatile(ctx.side, 'grudge') !== undefined) {
          failMove(ctx);
          return;
        }
        const applied = ctx.setVolatile(ctx.side, {
          id: 'grudge',
          handlerId: 'grudge',
          sourceSide: ctx.side,
          sourceMoveId: 'grudge',
        });
        if (!applied) {
          failMove(ctx);
          return;
        }
        ctx.message(`${ctx.name(user)} is bearing a grudge!`);
      },
      'move-start': (ctx) => {
        // Showdown removes Grudge before its owner's next attack.
        if (ctx.getVolatile(ctx.side, 'grudge') === undefined) return;
        ctx.removeVolatile(ctx.side, 'grudge');
      },
      'faint': (ctx) => {
        const current = ctx.currentMove;
        if (current === null) return;
        if (current.side === ctx.side) return;
        if (current.hit !== true) return;
        if (current.move.flags.includes('futuremove')) return;
        const attacker = ctx.active(current.side);
        if (attacker.fainted || attacker.hp <= 0) return;
        const slot = attacker.moves.find(
          (entry) => entry.moveId === current.move.id,
        );
        if (slot === undefined) return;
        slot.pp = 0;
        ctx.message(
          `${ctx.name(attacker)}'s ${current.move.name} lost all its PP due to the Grudge!`,
        );
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'imprison',
    hooks: {
      'move-effect': (ctx) => {
        const user = ctx.active(ctx.side);
        if (ctx.getVolatile(ctx.side, 'imprison') !== undefined) {
          failMove(ctx);
          return;
        }
        const applied = ctx.setVolatile(ctx.side, {
          id: 'imprison',
          handlerId: 'imprison',
          sourceSide: ctx.side,
          sourceMoveId: 'imprison',
        });
        if (!applied) {
          failMove(ctx);
          return;
        }
        ctx.message(`${ctx.name(user)} sealed the opponent's moves!`);
      },
      'check-opponent-move': (ctx, event) => {
        if (event.flags.preventMove) return;
        if (event.move.id === 'struggle') return;
        const imprisoner = ctx.active(ctx.side);
        if (imprisoner.fainted || imprisoner.hp <= 0) return;
        if (!imprisoner.moves.some((slot) => slot.moveId === event.move.id)) {
          return;
        }
        ctx.emit({
          kind: 'move-blocked',
          side: event.side,
          reason: 'imprison',
          moveId: event.move.id,
          message: `${ctx.name(ctx.active(event.side))} can't use ${event.move.name} because of Imprison!`,
        });
        event.flags.preventMove = true;
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'instruct',
    hooks: {
      'move-effect': (ctx, event) => {
        const targetSide = event.targetSide;
        const target = ctx.active(targetSide);
        if (target.fainted || target.hp <= 0) {
          failMove(ctx);
          return;
        }
        const lastMoveId = target.lastMoveId;
        if (lastMoveId === null) {
          failMove(ctx);
          return;
        }
        const lastMove = ctx.content.moves[lastMoveId];
        if (lastMove === undefined) {
          failMove(ctx);
          return;
        }
        if (
          lastMove.flags.includes('failinstruct') ||
          lastMove.flags.includes('charge') ||
          lastMove.flags.includes('recharge')
        ) {
          failMove(ctx);
          return;
        }
        if (
          target.volatiles.some((volatile) =>
            ['beakblast', 'focuspunch', 'shelltrap'].includes(volatile.id),
          )
        ) {
          failMove(ctx);
          return;
        }
        const slot = target.moves.find(
          (entry) => entry.moveId === lastMoveId,
        );
        if (slot !== undefined && slot.pp <= 0) {
          failMove(ctx);
          return;
        }
        ctx.message(
          `${ctx.name(ctx.active(ctx.side))} instructed ${ctx.name(target)} to use ${lastMove.name}!`,
        );
        ctx.useMoveForSide(targetSide, lastMoveId);
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'healing-wish',
    hooks: {
      'move-start': (_ctx, event) => {
        // Showdown's selfdestruct: 'ifHit' faints the user after the move
        // resolves. Healing Wish targets the user with null accuracy, so the
        // engine's post-resolution faint matches; checks below clear it when
        // the move fails.
        event.flags.selfDestruct = true;
      },
      'move-effect': (ctx, event) => {
        const user = ctx.active(ctx.side);
        const sideState = ctx.state[ctx.side];
        const hasBench = sideState.party.some(
          (member, index) =>
            index !== sideState.activeIndex && !member.fainted && member.hp > 0,
        );
        if (
          !hasBench ||
          sideState.effects.some((effect) => effect.id === 'healing-wish')
        ) {
          event.flags.selfDestruct = false;
          failMove(ctx);
          return;
        }
        ctx.addSideEffect(ctx.side, {
          id: 'healing-wish',
          handlerId: 'healing-wish',
          // Removed when a replacement needs the heal; the Slice model has no
          // permanent slot-condition duration, so this effectively persists.
          turnsRemaining: 99_999,
          sourceSide: ctx.side,
          sourceInstanceId: user.instanceId,
        });
      },
      'switch-in': (ctx, event) => {
        const side = event.side;
        if (
          !ctx.state[side].effects.some(
            (effect) => effect.id === 'healing-wish',
          )
        ) {
          return;
        }
        const incoming = ctx.active(side);
        if (incoming.fainted || incoming.hp <= 0) return;
        if (incoming.hp >= incoming.maxHp && incoming.status === null) return;
        ctx.applyHeal(side, incoming.maxHp - incoming.hp, { source: 'move' });
        if (incoming.status !== null) {
          ctx.cureStatus(side, { silent: true });
        }
        ctx.message(`${ctx.name(incoming)} was healed by Healing Wish!`);
        ctx.removeSideEffect(side, 'healing-wish');
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'infestation',
    hooks: {
      'move-effect': (ctx, event) => {
        ctx.dealMoveDamage();
        if (ctx.currentMove?.hitSubstitute === true) return;
        const targetSide = event.targetSide;
        const target = ctx.active(targetSide);
        if (target.fainted || target.hp <= 0) return;
        if (
          target.volatiles.some(
            (volatile) => volatile.id === 'partially-trapped',
          )
        ) {
          return;
        }
        const user = ctx.active(ctx.side);
        const turns =
          user.heldItemId === 'grip-claw' ? 8 : 5 + ctx.rng.nextInt(2);
        ctx.setVolatile(targetSide, {
          id: 'partially-trapped',
          handlerId: 'infestation',
          turnsRemaining: turns,
          sourceSide: ctx.side,
          sourceInstanceId: user.instanceId,
          sourceMoveId: 'infestation',
          traps: !target.types.includes('ghost'),
        });
        ctx.message(
          `${ctx.name(target)} was infested by ${ctx.name(user)}!`,
        );
      },
      'volatile-turn-end': (ctx, event) => {
        if (event.volatile.id !== 'partially-trapped') return;
        if (event.volatile.handlerId !== 'infestation') return;
        const sourceSide = event.volatile.sourceSide;
        if (sourceSide === undefined) {
          ctx.removeVolatile(ctx.side, 'partially-trapped');
          return;
        }
        const source = ctx.active(sourceSide);
        if (
          source.fainted ||
          source.hp <= 0 ||
          (event.volatile.sourceInstanceId !== undefined &&
            source.instanceId !== event.volatile.sourceInstanceId)
        ) {
          ctx.removeVolatile(ctx.side, 'partially-trapped');
          return;
        }
        const target = ctx.active(ctx.side);
        if (target.fainted || target.hp <= 0) return;
        const dealt = ctx.applyDamage(
          ctx.side,
          ctx.partialTrapDamage(ctx.side, sourceSide),
          { source: 'other', sourceSide },
        );
        if (dealt > 0) {
          ctx.message(`${ctx.name(target)} is hurt by Infestation!`);
        }
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'ingrain',
    hooks: {
      'move-effect': (ctx) => {
        const user = ctx.active(ctx.side);
        if (ctx.getVolatile(ctx.side, 'ingrain') !== undefined) {
          failMove(ctx);
          return;
        }
        const applied = ctx.setVolatile(ctx.side, {
          id: 'ingrain',
          handlerId: 'ingrain',
          sourceSide: ctx.side,
          sourceMoveId: 'ingrain',
          traps: true,
          blocksForcedSwitch: true,
        });
        if (!applied) {
          failMove(ctx);
          return;
        }
        ctx.message(`${ctx.name(user)} planted its roots!`);
      },
      'volatile-turn-end': (ctx, event) => {
        if (event.volatile.id !== 'ingrain') return;
        const user = ctx.active(ctx.side);
        if (user.fainted || user.hp <= 0) return;
        const healed = ctx.applyHeal(
          ctx.side,
          Math.max(1, Math.floor(user.maxHp / 16)),
          { source: 'move', effectId: 'ingrain' },
        );
        if (healed > 0) {
          ctx.message(
            `${ctx.name(user)} restored a little HP using its roots!`,
          );
        }
      },
      'check-grounded': (_ctx, event) => {
        event.grounded = true;
      },
    },
  },
];
