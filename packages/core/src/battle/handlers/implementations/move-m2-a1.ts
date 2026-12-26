import type { MoveRecord, TypeId } from '../../../content';
import { formFactsForGender } from '../../forms';
import { statStageMultiplier } from '../../stages';
import type { BattleSideId } from '../../types';
import type { BattleHandlerContext } from '../context';
import type { MoveImmunityHookEvent } from '../hooks';
import type { BattleHandlerImplementation } from '../registry';
import { confuseTarget, failMove } from './move-helpers';
import { takeAndEatBerry } from './move-b';

/** M2-05/06/07 remaining move handlers for batch move-a1 (issue #103). */

function isUsable(ctx: BattleHandlerContext, side: BattleSideId): boolean {
  const combatant = ctx.active(side);
  return !combatant.fainted && combatant.hp > 0;
}

function hasTrappingVolatile(
  ctx: BattleHandlerContext,
  side: BattleSideId,
): boolean {
  return ctx.active(side).volatiles.some((volatile) => volatile.traps === true);
}

function moveMakesContact(source: {
  heldItemId: string | null;
  abilityId: string;
}, move: MoveRecord | undefined): boolean {
  if (move === undefined || !move.flags.includes('contact')) return false;
  if (source.heldItemId === 'protective-pads') return false;
  if (source.heldItemId === 'punching-glove' && move.flags.includes('punch')) {
    return false;
  }
  if (source.abilityId === 'long-reach') return false;
  return true;
}

function restoreFormTypes(ctx: BattleHandlerContext): void {
  const user = ctx.active(ctx.side);
  const form = ctx.content.forms[user.formKey];
  if (form === undefined) return;
  user.types = formFactsForGender(form, user.gender).types;
}

function setUpProtection(
  ctx: BattleHandlerContext,
  handlerId: string,
): void {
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
    handlerId,
    turnsRemaining: 1,
    sourceSide: ctx.side,
    sourceMoveId: handlerId,
  });
  ctx.setVolatile(ctx.side, {
    id: 'stall',
    handlerId,
    turnsRemaining: 2,
    data: counter,
    sourceSide: ctx.side,
    sourceMoveId: handlerId,
  });
}

function protectMoveImmunity(
  ctx: BattleHandlerContext,
  event: MoveImmunityHookEvent,
  protectMoveId: string,
  contactStatus: 'psn' | 'brn' | null,
): void {
  if (ctx.currentMove === null || ctx.currentMove.targetSide !== ctx.side) {
    return;
  }
  if (event.miss === true || event.immune) return;
  if (ctx.getVolatile(ctx.side, 'protect') === undefined) return;
  if (!event.move.flags.includes('protect')) return;
  event.miss = true;
  event.message = `${ctx.name(ctx.active(ctx.side))} protected itself!`;
  if (contactStatus === null) return;
  const attackerSide = ctx.currentMove.side;
  if (!isUsable(ctx, attackerSide)) return;
  const attacker = ctx.active(attackerSide);
  if (!moveMakesContact(attacker, event.move)) return;
  ctx.applyStatus(attackerSide, contactStatus, {
    sourceSide: ctx.side,
    sourceMoveId: protectMoveId,
  });
}

/** True when the target still has a queued move later this turn. */
function targetWillMove(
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

export const BATTLE_MOVE_HANDLERS_M2_A1: readonly BattleHandlerImplementation[] = [
  {
    kind: 'move',
    handlerId: 'alluring-voice',
    hooks: {
      'move-start': (_ctx, event) => {
        event.flags.hasSecondary = true;
      },
      'move-effect': (ctx, event) => {
        ctx.dealMoveDamage();
        if (!isUsable(ctx, event.targetSide)) return;
        if (ctx.currentMove?.hitSubstitute === true) return;
        if (!ctx.active(event.targetSide).statsRaisedThisTurn) return;
        if (!ctx.trySecondary(100)) return;
        confuseTarget(ctx, event.targetSide, { sourceMoveId: 'alluring-voice' });
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'ally-switch',
    hooks: {
      'move-effect': (ctx) => {
        // Singles has no ally position to swap with; Showdown fails the move.
        failMove(ctx);
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'anchor-shot',
    hooks: {
      'move-effect': (ctx, event) => {
        ctx.dealMoveDamage();
        if (ctx.currentMove?.hitSubstitute === true) return;
        if (!isUsable(ctx, event.targetSide)) return;
        const target = ctx.active(event.targetSide);
        if (target.types.includes('ghost')) return;
        if (hasTrappingVolatile(ctx, event.targetSide)) return;
        ctx.setVolatile(event.targetSide, {
          id: 'anchor-shot',
          sourceSide: ctx.side,
          sourceMoveId: 'anchor-shot',
          traps: true,
        });
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'armor-cannon',
    hooks: {
      'move-effect': (ctx) => {
        ctx.dealMoveDamage();
        if (!isUsable(ctx, ctx.side)) return;
        ctx.changeStages(
          ctx.side,
          { def: -1, spd: -1 },
          { sourceSide: ctx.side },
        );
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'aura-wheel',
    hooks: {
      'move-start': (ctx, event) => {
        event.flags.hasSecondary = true;
        const user = ctx.active(ctx.side);
        if (user.speciesId !== 'morpeko') {
          event.modifiers.fail = true;
          return;
        }
        event.modifiers.type =
          user.formKey === 'morpeko-hangry' ? 'dark' : 'electric';
      },
      'move-effect': (ctx) => {
        ctx.dealMoveDamage();
        if (ctx.currentMove?.hitSubstitute === true) return;
        if (!ctx.trySecondary(100, { selfTargeted: true })) return;
        ctx.changeStages(ctx.side, { spe: 1 }, { sourceSide: ctx.side });
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'aurora-veil',
    hooks: {
      'move-effect': (ctx) => {
        if (ctx.state.field.weather?.kind !== 'snow') {
          failMove(ctx);
          return;
        }
        if (!ctx.addScreen(ctx.side, 'aurora-veil')) failMove(ctx);
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'autotomize',
    hooks: {
      'move-effect': (ctx) => {
        const user = ctx.active(ctx.side);
        const atSpeedCap =
          user.abilityId === 'contrary'
            ? user.statStages.spe === -6
            : user.statStages.spe === 6;
        if (atSpeedCap) {
          failMove(ctx);
          return;
        }
        ctx.changeStages(ctx.side, { spe: 2 }, { sourceSide: ctx.side });
        if (user.weightKg > 0.1) {
          user.weightKg = Math.max(0.1, user.weightKg - 100);
        }
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'avalanche',
    hooks: {
      'move-start': (ctx, event) => {
        const taken = ctx.active(ctx.side).damageTakenThisTurn;
        event.modifiers.power =
          taken !== null &&
          taken.amount > 0 &&
          taken.sourceSide === event.targetSide
            ? 120
            : 60;
      },
      'move-effect': (ctx) => {
        ctx.dealMoveDamage();
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'axe-kick',
    hooks: {
      'move-start': (_ctx, event) => {
        event.flags.hasSecondary = true;
      },
      'move-effect': (ctx, event) => {
        ctx.dealMoveDamage();
        if (!isUsable(ctx, event.targetSide)) return;
        if (ctx.currentMove?.hitSubstitute === true) return;
        if (!ctx.trySecondary(30)) return;
        confuseTarget(ctx, event.targetSide, { sourceMoveId: 'axe-kick' });
      },
      'move-end': (ctx, event) => {
        if (event.move.id !== 'axe-kick') return;
        if (event.current.hit) return;
        if (!isUsable(ctx, ctx.side)) return;
        const user = ctx.active(ctx.side);
        ctx.applyDamage(ctx.side, Math.max(1, Math.floor(user.maxHp / 2)), {
          source: 'other',
        });
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'baneful-bunker',
    hooks: {
      'move-effect': (ctx) => {
        setUpProtection(ctx, 'baneful-bunker');
      },
      'move-immunity': (ctx, event) => {
        protectMoveImmunity(ctx, event, 'baneful-bunker', 'psn');
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'barb-barrage',
    hooks: {
      'move-start': (ctx, event) => {
        event.flags.hasSecondary = true;
        const target = ctx.active(event.targetSide);
        event.modifiers.power =
          target.status === 'psn' || target.status === 'tox' ? 120 : 60;
      },
      'move-effect': (ctx, event) => {
        ctx.dealMoveDamage();
        if (!isUsable(ctx, event.targetSide)) return;
        if (ctx.currentMove?.hitSubstitute === true) return;
        if (!ctx.trySecondary(50)) return;
        ctx.applyStatus(event.targetSide, 'psn', {
          sourceSide: ctx.side,
          sourceMoveId: 'barb-barrage',
        });
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'beat-up',
    hooks: {
      'move-effect': (ctx, event) => {
        const user = ctx.active(ctx.side);
        const attackers = ctx.state[ctx.side].party.filter(
          (member) =>
            member.instanceId === user.instanceId ||
            (!member.fainted && member.hp > 0 && member.status === null),
        );
        if (attackers.length === 0) {
          failMove(ctx);
          return;
        }
        if (ctx.currentMove !== null) {
          ctx.currentMove.hitsPlanned = attackers.length;
        }
        let landed = 0;
        for (const member of attackers) {
          if (!isUsable(ctx, event.targetSide)) break;
          event.modifiers.power = 5 + Math.floor(member.baseStats.atk / 10);
          if (ctx.dealMoveDamage().damage > 0) landed += 1;
        }
        if (landed >= 2) {
          ctx.emit({
            kind: 'multi-hit',
            side: ctx.side,
            hits: landed,
            message: `Hit ${landed} times!`,
          });
        }
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'belly-drum',
    hooks: {
      'move-effect': (ctx) => {
        const user = ctx.active(ctx.side);
        if (
          user.hp * 2 <= user.maxHp ||
          user.statStages.atk >= 6 ||
          user.maxHp === 1
        ) {
          failMove(ctx);
          return;
        }
        ctx.applyDamage(ctx.side, Math.max(1, Math.floor(user.maxHp / 2)), {
          source: 'other',
        });
        ctx.changeStages(ctx.side, { atk: 12 }, { sourceSide: ctx.side });
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'blast-burn',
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
          handlerId: 'blast-burn',
          turnsRemaining: 2,
          sourceSide: ctx.side,
          sourceMoveId: 'blast-burn',
        });
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'bleakwind-storm',
    hooks: {
      'move-start': (ctx, event) => {
        event.flags.hasSecondary = true;
        if (ctx.state.field.weather?.kind === 'rain') {
          event.modifiers.accuracy = null;
        }
      },
      'move-effect': (ctx, event) => {
        ctx.dealMoveDamage();
        if (!isUsable(ctx, event.targetSide)) return;
        if (ctx.currentMove?.hitSubstitute === true) return;
        if (!ctx.trySecondary(30)) return;
        ctx.changeStages(
          event.targetSide,
          { spe: -1 },
          { sourceSide: ctx.side },
        );
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'blizzard',
    hooks: {
      'move-start': (ctx, event) => {
        event.flags.hasSecondary = true;
        if (ctx.state.field.weather?.kind === 'snow') {
          event.modifiers.accuracy = null;
        }
      },
      'move-effect': (ctx, event) => {
        ctx.dealMoveDamage();
        if (!isUsable(ctx, event.targetSide)) return;
        if (ctx.currentMove?.hitSubstitute === true) return;
        if (!ctx.trySecondary(10)) return;
        ctx.applyStatus(event.targetSide, 'frz', {
          sourceSide: ctx.side,
          sourceMoveId: 'blizzard',
        });
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'block',
    hooks: {
      'move-effect': (ctx, event) => {
        const target = ctx.active(event.targetSide);
        if (target.types.includes('ghost')) {
          const moveId = ctx.currentMove?.move.id;
          if (moveId !== undefined) {
            ctx.emit({
              kind: 'move-immune',
              side: ctx.side,
              targetSide: event.targetSide,
              moveId,
              message: `It doesn't affect ${ctx.name(target)}...`,
            });
          }
          return;
        }
        if (hasTrappingVolatile(ctx, event.targetSide)) {
          failMove(ctx);
          return;
        }
        const applied = ctx.setVolatile(event.targetSide, {
          id: 'block',
          sourceSide: ctx.side,
          sourceMoveId: 'block',
          traps: true,
        });
        if (!applied) {
          failMove(ctx);
          return;
        }
        ctx.message(`${ctx.name(target)} can no longer escape!`);
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'body-press',
    hooks: {
      'move-effect': (ctx) => {
        ctx.dealMoveDamage();
      },
      'modify-damage': (_ctx, event) => {
        const attacker = event.attacker;
        const stage = event.current.modifiers.ignoreAttackerStages
          ? 0
          : event.critical && attacker.statStages.def < 0
            ? 0
            : attacker.statStages.def;
        event.damage.attack = Math.floor(
          attacker.stats.def * statStageMultiplier(stage),
        );
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'bolt-beak',
    hooks: {
      'move-start': (ctx, event) => {
        const target = ctx.active(event.targetSide);
        const doubled =
          target.newlySwitched || targetWillMove(ctx, event.targetSide);
        event.modifiers.power = doubled ? 170 : 85;
      },
      'move-effect': (ctx) => {
        ctx.dealMoveDamage();
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'brick-break',
    hooks: {
      'move-effect': (ctx, event) => {
        const screens = [
          'reflect',
          'light-screen',
          'aurora-veil',
        ] as const;
        for (const screen of screens) {
          ctx.removeScreen(event.targetSide, screen);
        }
        ctx.dealMoveDamage();
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'brine',
    hooks: {
      'move-start': (ctx, event) => {
        const target = ctx.active(event.targetSide);
        event.modifiers.power = target.hp * 2 <= target.maxHp ? 130 : 65;
      },
      'move-effect': (ctx) => {
        ctx.dealMoveDamage();
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'bug-bite',
    hooks: {
      'move-effect': (ctx, event) => {
        ctx.dealMoveDamage();
        if (ctx.currentMove?.hitSubstitute === true) return;
        if (!isUsable(ctx, ctx.side)) return;
        takeAndEatBerry(ctx, event.targetSide, ctx.side);
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'burn-up',
    hooks: {
      'move-start': (ctx, event) => {
        if (!ctx.active(ctx.side).types.includes('fire')) {
          event.modifiers.fail = true;
        }
      },
      'move-effect': (ctx) => {
        ctx.dealMoveDamage();
        const user = ctx.active(ctx.side);
        if (!user.types.includes('fire')) return;
        user.types = user.types.filter((type) => type !== 'fire');
        ctx.setVolatile(ctx.side, {
          id: 'burn-up',
          handlerId: 'burn-up',
          sourceSide: ctx.side,
          sourceMoveId: 'burn-up',
        });
      },
      'switch-out': (ctx) => {
        restoreFormTypes(ctx);
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'burning-bulwark',
    hooks: {
      'move-effect': (ctx) => {
        setUpProtection(ctx, 'burning-bulwark');
      },
      'move-immunity': (ctx, event) => {
        protectMoveImmunity(ctx, event, 'burning-bulwark', 'brn');
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'burning-jealousy',
    hooks: {
      'move-start': (_ctx, event) => {
        event.flags.hasSecondary = true;
      },
      'move-effect': (ctx, event) => {
        ctx.dealMoveDamage();
        if (!isUsable(ctx, event.targetSide)) return;
        if (ctx.currentMove?.hitSubstitute === true) return;
        if (!ctx.active(event.targetSide).statsRaisedThisTurn) return;
        if (!ctx.trySecondary(100)) return;
        ctx.applyStatus(event.targetSide, 'brn', {
          sourceSide: ctx.side,
          sourceMoveId: 'burning-jealousy',
        });
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'camouflage',
    hooks: {
      'move-effect': (ctx) => {
        const user = ctx.active(ctx.side);
        const terrain = ctx.state.field.terrain?.kind ?? null;
        const newType: TypeId =
          terrain === 'electric'
            ? 'electric'
            : terrain === 'grassy'
              ? 'grass'
              : terrain === 'misty'
                ? 'fairy'
                : terrain === 'psychic'
                  ? 'psychic'
                  : 'normal';
        if (user.types.length === 1 && user.types[0] === newType) {
          failMove(ctx);
          return;
        }
        user.types = [newType];
        ctx.setVolatile(ctx.side, {
          id: 'camouflage',
          handlerId: 'camouflage',
          sourceSide: ctx.side,
          sourceMoveId: 'camouflage',
        });
      },
      'switch-out': (ctx) => {
        restoreFormTypes(ctx);
      },
    },
  },
];
