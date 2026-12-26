import { moveAccuracyChance } from '../../accuracy';
import { BATTLE_STAT_KEYS } from '../../stages';
import type { BattleHandlerContext } from '../context';
import type {
  ModifyDamageHookEvent,
  MoveImmunityHookEvent,
} from '../hooks';
import type { BattleHandlerImplementation } from '../registry';
import type { BattleSideId } from '../../types';
import { confuseTarget, failMove } from './move-helpers';

function moveName(ctx: BattleHandlerContext, moveId: string): string {
  return ctx.content.moves[moveId]?.name ?? moveId;
}

function isUsable(ctx: BattleHandlerContext, side: BattleSideId): boolean {
  const combatant = ctx.active(side);
  return !combatant.fainted && combatant.hp > 0;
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

function hasBerryBeenEaten(ctx: BattleHandlerContext): boolean {
  return ctx
    .active(ctx.side)
    .consumedItemIds.some((itemId) => itemId.endsWith('-berry'));
}

const FLY_HIT_BY = new Set([
  'gust',
  'twister',
  'sky-uppercut',
  'thunder',
  'hurricane',
  'smack-down',
  'thousand-arrows',
]);

const DIG_HIT_BY = new Set(['earthquake', 'magnitude']);

function semiInvulnerableDoubleDamage(
  ctx: BattleHandlerContext,
  event: ModifyDamageHookEvent,
  moves: ReadonlySet<string>,
): void {
  if (ctx.currentMove === null || ctx.currentMove.targetSide !== ctx.side) {
    return;
  }
  if (!moves.has(ctx.currentMove.move.id)) return;
  event.damage.power *= 2;
}

function semiInvulnerableCharge(
  ctx: BattleHandlerContext,
  moveId: string,
  prepareMessage: string,
): void {
  if (ctx.flags?.continued === true) {
    ctx.removeVolatile(ctx.side, 'semi-invulnerable');
    return;
  }
  ctx.setVolatile(ctx.side, {
    id: 'semi-invulnerable',
    handlerId: moveId,
    sourceSide: ctx.side,
    sourceMoveId: moveId,
  });
  ctx.setMoveLock(moveId, 1);
  ctx.message(
    `${ctx.name(ctx.active(ctx.side))} ${prepareMessage}`,
  );
}

function semiInvulnerableImmunity(
  ctx: BattleHandlerContext,
  event: MoveImmunityHookEvent,
  allowedMoves: ReadonlySet<string>,
): void {
  if (ctx.currentMove === null || ctx.currentMove.targetSide !== ctx.side) {
    return;
  }
  if (ctx.getVolatile(ctx.side, 'semi-invulnerable') === undefined) return;
  if (event.miss === true || event.immune) return;
  const move = ctx.currentMove.move;
  if (allowedMoves.has(move.id)) return;
  event.miss = true;
  event.message = `${ctx.name(ctx.active(ctx.side))} avoided the attack!`;
}

export const BATTLE_MOVE_HANDLERS_A: readonly BattleHandlerImplementation[] = [
  // -------------------------------------------------------------------------
  // Conditional power and fixed-damage moves
  // -------------------------------------------------------------------------
  {
    kind: 'move',
    handlerId: 'acrobatics',
    hooks: {
      'move-effect': (ctx, event) => {
        event.modifiers.power =
          ctx.active(ctx.side).heldItemId === null ? 110 : 55;
        ctx.dealMoveDamage();
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'assurance',
    hooks: {
      'move-effect': (ctx, event) => {
        const target = ctx.active(ctx.opponent(ctx.side));
        event.modifiers.power = target.hurtThisTurn ? 120 : 60;
        ctx.dealMoveDamage();
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'echoed-voice',
    hooks: {
      'move-effect': (ctx, event) => {
        const existing = ctx.getVolatile(ctx.side, 'echoed-voice');
        const multiplier =
          existing === undefined
            ? 1
            : Math.min(5, (existing.data ?? 1) + 1);
        ctx.setVolatile(ctx.side, {
          id: 'echoed-voice',
          handlerId: 'echoed-voice',
          turnsRemaining: 2,
          data: multiplier,
          sourceSide: ctx.side,
          sourceMoveId: 'echoed-voice',
        });
        event.modifiers.power = 40 * multiplier;
        ctx.dealMoveDamage();
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'electro-ball',
    hooks: {
      'move-effect': (ctx, event) => {
        const userSpeed = ctx.effectiveSpeed(ctx.side);
        const targetSpeed = ctx.effectiveSpeed(ctx.opponent(ctx.side));
        let ratio = targetSpeed === 0 ? 0 : Math.floor(userSpeed / targetSpeed);
        if (!Number.isFinite(ratio)) ratio = 0;
        const powers = [40, 60, 80, 120, 150] as const;
        event.modifiers.power = powers[Math.min(ratio, 4)]!;
        ctx.dealMoveDamage();
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'flail',
    hooks: {
      'move-effect': (ctx, event) => {
        const user = ctx.active(ctx.side);
        const ratio = Math.max(
          Math.floor((user.hp * 48) / Math.max(1, user.maxHp)),
          1,
        );
        const power =
          ratio < 2
            ? 200
            : ratio < 5
              ? 150
              : ratio < 10
                ? 100
                : ratio < 17
                  ? 80
                  : ratio < 33
                    ? 40
                    : 20;
        event.modifiers.power = power;
        ctx.dealMoveDamage();
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'grass-knot',
    hooks: {
      'move-effect': (ctx, event) => {
        const weight = ctx.effectiveWeight(ctx.opponent(ctx.side));
        event.modifiers.power =
          weight >= 200
            ? 120
            : weight >= 100
              ? 100
              : weight >= 50
                ? 80
                : weight >= 25
                  ? 60
                  : weight >= 10
                    ? 40
                    : 20;
        ctx.dealMoveDamage();
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'gyro-ball',
    hooks: {
      'move-effect': (ctx, event) => {
        const userSpeed = ctx.effectiveSpeed(ctx.side);
        const targetSpeed = ctx.effectiveSpeed(ctx.opponent(ctx.side));
        let power =
          userSpeed <= 0
            ? 1
            : Math.floor((25 * targetSpeed) / userSpeed) + 1;
        if (!Number.isFinite(power)) power = 1;
        event.modifiers.power = Math.max(1, Math.min(150, power));
        ctx.dealMoveDamage();
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'counter',
    hooks: {
      'move-effect': (ctx) => {
        const taken = ctx.active(ctx.side).damageTakenThisTurn;
        if (taken === null || taken.category !== 'physical') {
          failMove(ctx);
          return;
        }
        ctx.applyDamage(ctx.opponent(ctx.side), taken.amount * 2, {
          source: 'move',
          sourceSide: ctx.side,
          moveId: 'counter',
        });
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'endeavor',
    hooks: {
      'move-effect': (ctx) => {
        const user = ctx.active(ctx.side);
        const targetSide = ctx.opponent(ctx.side);
        const target = ctx.active(targetSide);
        if (user.hp >= target.hp) {
          failMove(ctx);
          return;
        }
        ctx.applyDamage(targetSide, target.hp - user.hp, {
          source: 'move',
          sourceSide: ctx.side,
          moveId: 'endeavor',
        });
      },
    },
  },

  // -------------------------------------------------------------------------
  // Status, stat-stage, confusion, and utility moves
  // -------------------------------------------------------------------------
  {
    kind: 'move',
    handlerId: 'acupressure',
    hooks: {
      'move-effect': (ctx) => {
        const target = ctx.active(ctx.side);
        const candidates = BATTLE_STAT_KEYS.filter(
          (stat) => target.statStages[stat] < 6,
        );
        if (candidates.length === 0) {
          failMove(ctx);
          return;
        }
        const stat =
          candidates[ctx.rng.nextInt(candidates.length)] ?? candidates[0]!;
        ctx.changeStages(ctx.side, { [stat]: 2 }, { sourceSide: ctx.side });
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'after-you',
    hooks: {
      'move-effect': (ctx) => {
        // Showdown: After You always fails in a singles battle.
        failMove(ctx);
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'aqua-ring',
    hooks: {
      'move-effect': (ctx) => {
        if (ctx.getVolatile(ctx.side, 'aqua-ring') !== undefined) {
          failMove(ctx);
          return;
        }
        ctx.setVolatile(ctx.side, {
          id: 'aqua-ring',
          handlerId: 'aqua-ring',
          sourceSide: ctx.side,
          sourceMoveId: 'aqua-ring',
        });
        ctx.message(
          `${ctx.name(ctx.active(ctx.side))} surrounded itself with a veil of water!`,
        );
      },
      'volatile-turn-end': (ctx) => {
        const active = ctx.active(ctx.side);
        const healed = ctx.applyHeal(
          ctx.side,
          Math.max(1, Math.floor(active.maxHp / 16)),
          { source: 'other', effectId: 'aquaring' },
        );
        if (healed > 0) {
          ctx.message(
            `${ctx.name(active)}'s Aqua Ring restored its HP!`,
          );
        }
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'aromatherapy',
    hooks: {
      'move-effect': (ctx) => {
        ctx.message('A soothing aroma wafted through the area!');
        let cured = false;
        const party = ctx.state[ctx.side].party;
        for (let index = 0; index < party.length; index += 1) {
          if (party[index]!.status !== null) {
            ctx.cureStatus(ctx.side, { partyIndex: index });
            cured = true;
          }
        }
        if (!cured) failMove(ctx);
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'attract',
    hooks: {
      'move-effect': (ctx) => {
        const targetSide = ctx.opponent(ctx.side);
        const user = ctx.active(ctx.side);
        const target = ctx.active(targetSide);
        const compatible =
          (user.gender === 'male' && target.gender === 'female') ||
          (user.gender === 'female' && target.gender === 'male');
        if (!compatible || ctx.getVolatile(targetSide, 'attract') !== undefined) {
          failMove(ctx);
          return;
        }
        ctx.setVolatile(targetSide, {
          id: 'attract',
          handlerId: 'attract',
          sourceSide: ctx.side,
          sourceInstanceId: user.instanceId,
          sourceMoveId: 'attract',
        });
        ctx.message(`${ctx.name(target)} fell in love!`);
      },
      'move-start': (ctx, event) => {
        if (event.flags.preventMove) return;
        if (event.move.id === 'attract') return;
        const volatile = ctx.getVolatile(ctx.side, 'attract');
        if (volatile === undefined) return;
        if (volatile.sourceSide === undefined || volatile.sourceInstanceId === undefined) {
          ctx.removeVolatile(ctx.side, 'attract');
          return;
        }
        const source = ctx.active(volatile.sourceSide);
        if (source.instanceId !== volatile.sourceInstanceId) {
          ctx.removeVolatile(ctx.side, 'attract');
          return;
        }
        const active = ctx.active(ctx.side);
        ctx.message(
          `${ctx.name(active)} is in love with ${ctx.name(source)}!`,
        );
        if (ctx.rng.nextInt(2) === 0) {
          ctx.emit({
            kind: 'move-blocked',
            side: ctx.side,
            reason: 'attract',
            moveId: event.move.id,
            message: `${ctx.name(active)} is immobilized by love!`,
          });
          event.flags.preventMove = true;
        }
      },
      'volatile-turn-end': (ctx) => {
        const volatile = ctx.getVolatile(ctx.side, 'attract');
        if (
          volatile === undefined ||
          volatile.sourceSide === undefined ||
          volatile.sourceInstanceId === undefined
        ) {
          return;
        }
        if (
          ctx.active(volatile.sourceSide).instanceId !==
          volatile.sourceInstanceId
        ) {
          ctx.removeVolatile(ctx.side, 'attract');
        }
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'baton-pass',
    hooks: {
      'move-effect': (ctx) => {
        const sideState = ctx.state[ctx.side];
        const hasBench = sideState.party.some(
          (combatant, index) =>
            index !== sideState.activeIndex &&
            !combatant.fainted &&
            combatant.hp > 0,
        );
        if (!hasBench) {
          failMove(ctx);
          return;
        }
        // Baton Pass does not copy noCopy volatile conditions.
        const active = ctx.active(ctx.side);
        active.volatiles = active.volatiles.filter(
          (volatile) =>
            ![
              'attract',
              'disable',
              'encore',
              'foresight',
              'lockon',
              'magic-powder',
              'smack-down',
              'syrup-bomb',
              'torment',
              'trapped',
            ].includes(volatile.id),
        );
        ctx.requestSelfSwitch(ctx.side, { transfer: true });
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'belch',
    hooks: {
      'move-start': (ctx, event) => {
        if (!hasBerryBeenEaten(ctx)) {
          event.modifiers.fail = true;
        }
      },
      'move-effect': (ctx) => {
        ctx.dealMoveDamage();
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'captivate',
    hooks: {
      'move-effect': (ctx) => {
        const user = ctx.active(ctx.side);
        const targetSide = ctx.opponent(ctx.side);
        const target = ctx.active(targetSide);
        const compatible =
          (user.gender === 'male' && target.gender === 'female') ||
          (user.gender === 'female' && target.gender === 'male');
        if (!compatible) {
          failMove(ctx);
          return;
        }
        ctx.changeStages(targetSide, { spa: -2 }, { sourceSide: ctx.side });
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'charge',
    hooks: {
      'move-effect': (ctx) => {
        ctx.changeStages(ctx.side, { spd: 1 }, { sourceSide: ctx.side });
        ctx.setVolatile(ctx.side, {
          id: 'charge',
          handlerId: 'charge',
          sourceSide: ctx.side,
          sourceMoveId: 'charge',
        });
        ctx.message(
          `${ctx.name(ctx.active(ctx.side))} began charging power!`,
        );
      },
      'modify-damage': (ctx, event) => {
        if (ctx.currentMove === null || ctx.currentMove.side !== ctx.side) {
          return;
        }
        if (ctx.currentMove.move.type !== 'electric') return;
        if (ctx.currentMove.move.id === 'charge') return;
        if (ctx.getVolatile(ctx.side, 'charge') === undefined) return;
        event.damage.power *= 2;
      },
      'move-end': (ctx, event) => {
        if (ctx.getVolatile(ctx.side, 'charge') === undefined) return;
        if (event.move.type !== 'electric' || event.move.id === 'charge') {
          return;
        }
        ctx.removeVolatile(ctx.side, 'charge');
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'chatter',
    hooks: {
      'move-start': (_ctx, event) => {
        event.flags.hasSecondary = true;
      },
      'move-effect': (ctx) => {
        ctx.dealMoveDamage();
        const targetSide = ctx.opponent(ctx.side);
        if (isUsable(ctx, targetSide) && ctx.trySecondary(100)) {
          confuseTarget(ctx, targetSide, { sourceMoveId: 'chatter' });
        }
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'confuse-ray',
    hooks: {
      'move-effect': (ctx) => {
        const targetSide = ctx.opponent(ctx.side);
        if (!confuseTarget(ctx, targetSide, { sourceMoveId: 'confuse-ray' })) {
          failMove(ctx);
        }
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'confusion',
    hooks: {
      'move-start': (_ctx, event) => {
        event.flags.hasSecondary = true;
      },
      'move-effect': (ctx) => {
        ctx.dealMoveDamage();
        const targetSide = ctx.opponent(ctx.side);
        if (isUsable(ctx, targetSide) && ctx.trySecondary(10)) {
          confuseTarget(ctx, targetSide, { sourceMoveId: 'confusion' });
        }
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'curse',
    hooks: {
      'move-effect': (ctx) => {
        const user = ctx.active(ctx.side);
        const targetSide = ctx.opponent(ctx.side);
        if (user.types.includes('ghost')) {
          if (ctx.getVolatile(targetSide, 'curse') !== undefined) {
            failMove(ctx);
            return;
          }
          ctx.setVolatile(targetSide, {
            id: 'curse',
            handlerId: 'curse',
            sourceSide: ctx.side,
            sourceInstanceId: user.instanceId,
            sourceMoveId: 'curse',
          });
          ctx.message(`${ctx.name(ctx.active(targetSide))} has been cursed!`);
          ctx.applyDamage(ctx.side, Math.floor(user.maxHp / 2), {
            source: 'other',
          });
          return;
        }
        ctx.changeStages(
          ctx.side,
          { atk: 1, def: 1, spe: -1 },
          { sourceSide: ctx.side },
        );
      },
      'volatile-turn-end': (ctx) => {
        const active = ctx.active(ctx.side);
        const damaged = ctx.applyDamage(
          ctx.side,
          Math.max(1, Math.floor(active.maxHp / 4)),
          { source: 'other' },
        );
        if (damaged > 0) {
          ctx.message(`${ctx.name(active)} is hurt by the curse!`);
        }
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'defense-curl',
    hooks: {
      'move-effect': (ctx) => {
        ctx.changeStages(ctx.side, { def: 1 }, { sourceSide: ctx.side });
        ctx.setVolatile(ctx.side, {
          id: 'defense-curl',
          handlerId: 'defense-curl',
          sourceSide: ctx.side,
          sourceMoveId: 'defense-curl',
        });
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'detect',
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
          handlerId: 'detect',
          turnsRemaining: 1,
          sourceSide: ctx.side,
          sourceMoveId: 'detect',
        });
        ctx.setVolatile(ctx.side, {
          id: 'stall',
          handlerId: 'detect',
          turnsRemaining: 2,
          data: counter,
          sourceSide: ctx.side,
          sourceMoveId: 'detect',
        });
      },
      'move-immunity': (ctx, event) => {
        if (ctx.currentMove === null || ctx.currentMove.targetSide !== ctx.side) {
          return;
        }
        if (event.miss === true || event.immune) return;
        if (ctx.getVolatile(ctx.side, 'protect') === undefined) return;
        if (event.move === undefined || !event.move.flags.includes('protect')) {
          return;
        }
        event.miss = true;
        event.message = `${ctx.name(ctx.active(ctx.side))} protected itself!`;
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'disable',
    hooks: {
      'move-effect': (ctx) => {
        const targetSide = ctx.opponent(ctx.side);
        const target = ctx.active(targetSide);
        const lastMoveId = target.lastMoveId;
        if (
          lastMoveId === null ||
          lastMoveId === 'struggle' ||
          ctx.getVolatile(targetSide, 'disable') !== undefined
        ) {
          failMove(ctx);
          return;
        }
        const slot = target.moves.find((entry) => entry.moveId === lastMoveId);
        if (slot === undefined || slot.pp <= 0) {
          failMove(ctx);
          return;
        }
        const turnsRemaining = ctx.state[targetSide].actedThisTurn ? 5 : 4;
        ctx.setVolatile(targetSide, {
          id: 'disable',
          handlerId: 'disable',
          turnsRemaining,
          sourceSide: ctx.side,
          sourceMoveId: lastMoveId,
        });
        ctx.message(
          `${ctx.name(target)}'s ${moveName(ctx, lastMoveId)} was disabled!`,
        );
      },
      'move-start': (ctx, event) => {
        if (event.flags.preventMove) return;
        const volatile = ctx.getVolatile(ctx.side, 'disable');
        if (volatile === undefined || volatile.sourceMoveId === undefined) {
          return;
        }
        if (event.move.id !== volatile.sourceMoveId) return;
        ctx.emit({
          kind: 'move-blocked',
          side: ctx.side,
          reason: 'disable',
          moveId: event.move.id,
          message: `${ctx.name(ctx.active(ctx.side))}'s ${moveName(ctx, volatile.sourceMoveId)} is disabled!`,
        });
        event.flags.preventMove = true;
      },
      'volatile-turn-end': (ctx, event) => {
        if (event.volatile.id !== 'disable') return;
        if (event.volatile.turnsRemaining === 1) {
          ctx.message(
            `${ctx.name(ctx.active(ctx.side))}'s move is no longer disabled!`,
          );
        }
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'encore',
    hooks: {
      'move-effect': (ctx) => {
        const targetSide = ctx.opponent(ctx.side);
        const target = ctx.active(targetSide);
        const lastMoveId = target.lastMoveId;
        if (
          lastMoveId === null ||
          ctx.getVolatile(targetSide, 'encore') !== undefined
        ) {
          failMove(ctx);
          return;
        }
        const encoredMove = ctx.content.moves[lastMoveId];
        if (
          encoredMove === undefined ||
          encoredMove.flags.includes('failencore')
        ) {
          failMove(ctx);
          return;
        }
        const slot = target.moves.find((entry) => entry.moveId === lastMoveId);
        if (slot === undefined || slot.pp <= 0) {
          failMove(ctx);
          return;
        }
        const turnsRemaining = ctx.state[targetSide].actedThisTurn ? 4 : 3;
        ctx.setVolatile(targetSide, {
          id: 'encore',
          handlerId: 'encore',
          turnsRemaining,
          sourceSide: ctx.side,
          sourceMoveId: lastMoveId,
        });
        ctx.message(`${ctx.name(target)} got an encore!`);
      },
      'move-start': (ctx, event) => {
        if (event.flags.preventMove) return;
        const volatile = ctx.getVolatile(ctx.side, 'encore');
        if (volatile === undefined || volatile.sourceMoveId === undefined) {
          return;
        }
        if (event.move.id === volatile.sourceMoveId) return;
        ctx.emit({
          kind: 'move-blocked',
          side: ctx.side,
          reason: 'encore',
          moveId: event.move.id,
          message: `${ctx.name(ctx.active(ctx.side))} must use ${moveName(ctx, volatile.sourceMoveId)}!`,
        });
        event.flags.preventMove = true;
      },
      'volatile-turn-end': (ctx, event) => {
        if (event.volatile.id !== 'encore') return;
        const encoredMoveId = event.volatile.sourceMoveId;
        const active = ctx.active(ctx.side);
        const slot =
          encoredMoveId === undefined
            ? undefined
            : active.moves.find((entry) => entry.moveId === encoredMoveId);
        if (slot === undefined || slot.pp <= 0) {
          ctx.removeVolatile(ctx.side, 'encore');
          ctx.message(`${ctx.name(active)}'s encore ended!`);
          return;
        }
        if (event.volatile.turnsRemaining === 1) {
          ctx.message(`${ctx.name(active)}'s encore ended!`);
        }
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'entrainment',
    hooks: {
      'move-effect': (ctx) => {
        const targetSide = ctx.opponent(ctx.side);
        const user = ctx.active(ctx.side);
        const target = ctx.active(targetSide);
        if (target.abilityId === user.abilityId) {
          failMove(ctx);
          return;
        }
        if (!ctx.canChangeAbility(targetSide, user.abilityId)) {
          failMove(ctx);
          return;
        }
        target.abilityId = user.abilityId;
        ctx.message(
          `${ctx.name(target)} acquired ${ctx.content.abilities[user.abilityId]?.name ?? user.abilityId}!`,
        );
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'flatter',
    hooks: {
      'move-effect': (ctx) => {
        const targetSide = ctx.opponent(ctx.side);
        ctx.changeStages(targetSide, { spa: 1 }, { sourceSide: ctx.side });
        if (isUsable(ctx, targetSide)) {
          confuseTarget(ctx, targetSide, { sourceMoveId: 'flatter' });
        }
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'focus-energy',
    hooks: {
      'move-effect': (ctx) => {
        if (ctx.getVolatile(ctx.side, 'focus-energy') !== undefined) {
          failMove(ctx);
          return;
        }
        const active = ctx.active(ctx.side);
        active.critStage += 2;
        ctx.setVolatile(ctx.side, {
          id: 'focus-energy',
          handlerId: 'focus-energy',
          sourceSide: ctx.side,
          sourceMoveId: 'focus-energy',
        });
        ctx.message(`${ctx.name(active)} is getting pumped!`);
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'foresight',
    hooks: {
      'move-effect': (ctx) => {
        const targetSide = ctx.opponent(ctx.side);
        if (ctx.getVolatile(targetSide, 'foresight') !== undefined) {
          failMove(ctx);
          return;
        }
        ctx.setVolatile(targetSide, {
          id: 'foresight',
          handlerId: 'foresight',
          sourceSide: ctx.side,
          sourceMoveId: 'foresight',
        });
        ctx.message(`${ctx.name(ctx.active(targetSide))} was identified!`);
      },
      'move-immunity': (ctx, event) => {
        if (ctx.currentMove === null || ctx.currentMove.targetSide !== ctx.side) {
          return;
        }
        if (event.miss === true) return;
        const move = event.move;
        if (move === undefined) return;
        if (move.type !== 'normal' && move.type !== 'fighting') return;
        const target = ctx.active(ctx.side);
        if (!target.types.includes('ghost')) return;
        event.immune = false;
        event.silent = true;
        event.current.modifiers.ignoreTypeImmunity = true;
      },
      'modify-accuracy': (ctx, event) => {
        if (ctx.currentMove === null || ctx.currentMove.targetSide !== ctx.side) {
          return;
        }
        const defender = ctx.active(ctx.side);
        if (defender.statStages.evasion <= 0) return;
        const base = event.move.accuracy;
        if (base === null) return;
        const withEvasion = moveAccuracyChance(
          base,
          event.attacker.statStages.accuracy,
          defender.statStages.evasion,
        );
        const withoutEvasion = moveAccuracyChance(
          base,
          event.attacker.statStages.accuracy,
          0,
        );
        if (withEvasion <= 0) return;
        event.accuracy = Math.floor(
          event.accuracy * (withoutEvasion / withEvasion),
        );
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'growth',
    hooks: {
      'move-effect': (ctx) => {
        const boost = ctx.effectiveWeather() === 'sun' ? 2 : 1;
        ctx.changeStages(
          ctx.side,
          { atk: boost, spa: boost },
          { sourceSide: ctx.side },
        );
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'guard-split',
    hooks: {
      'move-effect': (ctx) => {
        const targetSide = ctx.opponent(ctx.side);
        const user = ctx.active(ctx.side);
        const target = ctx.active(targetSide);
        const defense = Math.floor((user.stats.def + target.stats.def) / 2);
        const specialDefense = Math.floor(
          (user.stats.spd + target.stats.spd) / 2,
        );
        user.stats.def = defense;
        target.stats.def = defense;
        user.stats.spd = specialDefense;
        target.stats.spd = specialDefense;
        ctx.message(
          `${ctx.name(user)} divided its guard with ${ctx.name(target)}!`,
        );
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'guard-swap',
    hooks: {
      'move-effect': (ctx) => {
        const targetSide = ctx.opponent(ctx.side);
        const user = ctx.active(ctx.side);
        const target = ctx.active(targetSide);
        for (const stat of ['def', 'spd'] as const) {
          const userStage = user.statStages[stat];
          user.statStages[stat] = target.statStages[stat];
          target.statStages[stat] = userStage;
        }
        ctx.message(
          `${ctx.name(user)} swapped its Defense and Sp. Def with ${ctx.name(target)}!`,
        );
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'heal-bell',
    hooks: {
      'move-effect': (ctx) => {
        ctx.message('A bell chimed!');
        let cured = false;
        const party = ctx.state[ctx.side].party;
        for (let index = 0; index < party.length; index += 1) {
          if (party[index]!.status !== null) {
            ctx.cureStatus(ctx.side, { partyIndex: index });
            cured = true;
          }
        }
        if (!cured) failMove(ctx);
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'heal-pulse',
    hooks: {
      'move-effect': (ctx) => {
        const targetSide = ctx.opponent(ctx.side);
        const target = ctx.active(targetSide);
        const healed = ctx.applyHeal(
          targetSide,
          Math.ceil(target.maxHp * 0.5),
          { source: 'move' },
        );
        if (healed <= 0) failMove(ctx);
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'laser-focus',
    hooks: {
      'move-effect': (ctx) => {
        const active = ctx.active(ctx.side);
        const existing = ctx.getVolatile(ctx.side, 'laser-focus');
        const previousCritStage =
          existing?.data ?? active.critStage;
        ctx.setVolatile(ctx.side, {
          id: 'laser-focus',
          handlerId: 'laser-focus',
          turnsRemaining: 2,
          data: previousCritStage,
          sourceSide: ctx.side,
          sourceMoveId: 'laser-focus',
        });
        active.critStage = 5;
        ctx.message(`${ctx.name(active)} concentrated intensely!`);
      },
      'volatile-turn-end': (ctx, event) => {
        if (event.volatile.id !== 'laser-focus') return;
        if (event.volatile.turnsRemaining === 1) {
          ctx.active(ctx.side).critStage = event.volatile.data ?? 0;
        }
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'last-resort',
    hooks: {
      'move-start': (ctx, event) => {
        const active = ctx.active(ctx.side);
        if (active.moves.length < 2) {
          event.modifiers.fail = true;
          return;
        }
        const hasLastResort = active.moves.some(
          (slot) => slot.moveId === 'last-resort',
        );
        if (!hasLastResort) {
          event.modifiers.fail = true;
          return;
        }
        for (const slot of active.moves) {
          if (slot.moveId === 'last-resort') continue;
          if (!active.usedMoveIds.includes(slot.moveId)) {
            event.modifiers.fail = true;
            return;
          }
        }
      },
      'move-effect': (ctx) => {
        ctx.dealMoveDamage();
      },
    },
  },

  // -------------------------------------------------------------------------
  // Two-turn and locked moves
  // -------------------------------------------------------------------------
  {
    kind: 'move',
    handlerId: 'bide',
    hooks: {
      'move-effect': (ctx) => {
        const active = ctx.active(ctx.side);
        if (ctx.flags?.continued !== true) {
          ctx.setVolatile(ctx.side, {
            id: 'bide',
            handlerId: 'bide',
            data: 0,
            sourceSide: ctx.side,
            sourceMoveId: 'bide',
          });
          ctx.setMoveLock('bide', 2);
          ctx.message(`${ctx.name(active)} is storing energy!`);
          return;
        }
        const lock = active.lockedMove;
        if (lock !== null && lock.turnsRemaining > 1) {
          ctx.message(`${ctx.name(active)} is storing energy!`);
          return;
        }
        const volatile = ctx.getVolatile(ctx.side, 'bide');
        const total = volatile?.data ?? 0;
        const targetSide = ctx.opponent(ctx.side);
        if (total <= 0 || !isUsable(ctx, targetSide)) {
          ctx.removeVolatile(ctx.side, 'bide');
          failMove(ctx);
          return;
        }
        ctx.message(`${ctx.name(active)} unleashed its fury!`);
        ctx.applyDamage(targetSide, total * 2, {
          source: 'move',
          sourceSide: ctx.side,
          moveId: 'bide',
        });
        ctx.removeVolatile(ctx.side, 'bide');
      },
      'after-damage': (ctx, event) => {
        if (event.source !== 'move' || event.move === undefined) return;
        const volatile = ctx.getVolatile(ctx.side, 'bide');
        if (volatile === undefined) return;
        volatile.data = (volatile.data ?? 0) + event.amount;
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'bind',
    hooks: {
      'move-effect': (ctx) => {
        ctx.dealMoveDamage();
        const targetSide = ctx.opponent(ctx.side);
        if (!isUsable(ctx, targetSide)) return;
        const target = ctx.active(targetSide);
        if (target.volatiles.some((volatile) => volatile.id === 'partially-trapped')) {
          return;
        }
        const user = ctx.active(ctx.side);
        ctx.setVolatile(targetSide, {
          id: 'partially-trapped',
          handlerId: 'bind',
          turnsRemaining: 5 + ctx.rng.nextInt(2),
          sourceSide: ctx.side,
          sourceInstanceId: user.instanceId,
          sourceMoveId: 'bind',
          traps: true,
        });
        ctx.message(
          `${ctx.name(target)} was squeezed by ${ctx.name(user)}!`,
        );
      },
      'volatile-turn-end': (ctx, event) => {
        if (event.volatile.id !== 'partially-trapped') return;
        if (event.volatile.handlerId !== 'bind') return;
        const active = ctx.active(ctx.side);
        const sourceSide = event.volatile.sourceSide;
        const sourceInstanceId = event.volatile.sourceInstanceId;
        const source =
          sourceSide === undefined ? undefined : ctx.active(sourceSide);
        if (
          source === undefined ||
          source.instanceId !== sourceInstanceId ||
          source.fainted ||
          source.hp <= 0
        ) {
          ctx.removeVolatile(ctx.side, 'partially-trapped');
          return;
        }
        if (sourceSide === undefined) {
          ctx.removeVolatile(ctx.side, 'partially-trapped');
          return;
        }
        const damaged = ctx.applyDamage(
          ctx.side,
          ctx.partialTrapDamage(ctx.side, sourceSide),
          { source: 'other', sourceSide },
        );
        if (damaged > 0) {
          ctx.message(
            `${ctx.name(active)} is hurt by ${ctx.name(source)}'s Bind!`,
          );
        }
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'bounce',
    hooks: {
      'move-start': (_ctx, event) => {
        event.flags.hasSecondary = true;
        if (event.flags.continued !== true) {
          event.flags.skipImmunity = true;
        }
      },
      'move-effect': (ctx) => {
        if (ctx.flags?.continued === true) {
          ctx.removeVolatile(ctx.side, 'semi-invulnerable');
          ctx.dealMoveDamage();
          const targetSide = ctx.opponent(ctx.side);
          if (isUsable(ctx, targetSide) && ctx.trySecondary(30)) {
            ctx.applyStatus(targetSide, 'par', {
              sourceSide: ctx.side,
              sourceMoveId: 'bounce',
            });
          }
          return;
        }
        semiInvulnerableCharge(ctx, 'bounce', 'sprang up!');
      },
      'move-immunity': (ctx, event) => {
        semiInvulnerableImmunity(ctx, event, FLY_HIT_BY);
      },
      'modify-damage': (ctx, event) => {
        semiInvulnerableDoubleDamage(
          ctx,
          event,
          new Set(['gust', 'twister']),
        );
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'dig',
    hooks: {
      'move-start': (_ctx, event) => {
        if (event.flags.continued !== true) {
          event.flags.skipImmunity = true;
        }
      },
      'move-effect': (ctx) => {
        if (ctx.flags?.continued === true) {
          ctx.removeVolatile(ctx.side, 'semi-invulnerable');
          ctx.dealMoveDamage();
          return;
        }
        semiInvulnerableCharge(
          ctx,
          'dig',
          'burrowed its way under the ground!',
        );
      },
      'move-immunity': (ctx, event) => {
        semiInvulnerableImmunity(ctx, event, DIG_HIT_BY);
      },
      'modify-damage': (ctx, event) => {
        semiInvulnerableDoubleDamage(ctx, event, DIG_HIT_BY);
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'fly',
    hooks: {
      'move-start': (_ctx, event) => {
        if (event.flags.continued !== true) {
          event.flags.skipImmunity = true;
        }
      },
      'move-effect': (ctx) => {
        if (ctx.flags?.continued === true) {
          ctx.removeVolatile(ctx.side, 'semi-invulnerable');
          ctx.dealMoveDamage();
          return;
        }
        semiInvulnerableCharge(ctx, 'fly', 'flew up high!');
      },
      'move-immunity': (ctx, event) => {
        semiInvulnerableImmunity(ctx, event, FLY_HIT_BY);
      },
      'modify-damage': (ctx, event) => {
        semiInvulnerableDoubleDamage(
          ctx,
          event,
          new Set(['gust', 'twister']),
        );
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'future-sight',
    hooks: {
      'move-start': (_ctx, event) => {
        // The scheduling attack ignores type immunity; the delayed hit does not.
        event.modifiers.ignoreTypeImmunity = true;
      },
      'move-effect': (ctx) => {
        const targetSide = ctx.opponent(ctx.side);
        if (
          ctx.state[targetSide].effects.some(
            (effect) =>
              effect.id === 'future-sight' || effect.id === 'doom-desire',
          )
        ) {
          failMove(ctx);
          return;
        }
        const user = ctx.active(ctx.side);
        ctx.addSideEffect(targetSide, {
          id: 'future-sight',
          handlerId: 'future-sight',
          turnsRemaining: 2,
          sourceSide: ctx.side,
          sourceInstanceId: user.instanceId,
        });
        ctx.message(`${ctx.name(user)} foresaw an attack!`);
      },
      'side-effect-end': (ctx, event) => {
        if (event.effectId !== 'future-sight') return;
        if (event.sourceSide === undefined || event.sourceInstanceId === undefined) {
          return;
        }
        const result = ctx.resolveDelayedMoveDamage(
          event.sourceSide,
          event.sourceInstanceId,
          ctx.side,
          'future-sight',
        );
        if (result === null) return;
        if (result.effectiveness === 0) {
          ctx.emit({
            kind: 'move-immune',
            side: event.sourceSide,
            targetSide: ctx.side,
            moveId: 'future-sight',
            message: `It doesn't affect ${ctx.name(ctx.active(ctx.side))}...`,
          });
          return;
        }
        if (result.damage > 0) {
          ctx.message(
            `${ctx.name(ctx.active(ctx.side))} took the Future Sight attack!`,
          );
        }
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'giga-impact',
    hooks: {
      'move-effect': (ctx) => {
        ctx.dealMoveDamage();
        ctx.setVolatile(ctx.side, {
          id: 'mustrecharge',
          handlerId: 'giga-impact',
          turnsRemaining: 2,
          sourceSide: ctx.side,
          sourceMoveId: 'giga-impact',
        });
      },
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
    },
  },

  // -------------------------------------------------------------------------
  // Recovery, damage, and contact-dependent moves
  // -------------------------------------------------------------------------
  {
    kind: 'move',
    handlerId: 'floral-healing',
    hooks: {
      'move-effect': (ctx) => {
        const targetSide = ctx.opponent(ctx.side);
        const target = ctx.active(targetSide);
        const amount =
          ctx.state.field.terrain?.kind === 'grassy'
            ? Math.floor(
                (Math.floor(target.maxHp * 2732) + 2047) / 4096,
              )
            : Math.ceil(target.maxHp * 0.5);
        const healed = ctx.applyHeal(targetSide, amount, { source: 'move' });
        if (healed <= 0) failMove(ctx);
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'flower-trick',
    hooks: {
      'move-start': (_ctx, event) => {
        event.modifiers.critStage = Math.max(
          event.modifiers.critStage,
          3,
        );
      },
      'move-effect': (ctx) => {
        ctx.dealMoveDamage();
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'flare-blitz',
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
        const result = ctx.dealMoveDamage();
        const user = ctx.active(ctx.side);
        if (result.damage > 0 && isUsable(ctx, ctx.side)) {
          const recoil = Math.max(
            1,
            Math.round((result.damage * 33) / 100),
          );
          ctx.emit({
            kind: 'recoil',
            side: ctx.side,
            message: `${ctx.name(user)} was hurt by recoil!`,
          });
          ctx.applyDamage(ctx.side, recoil, {
            source: 'recoil',
            sourceSide: ctx.opponent(ctx.side),
            moveId: 'flare-blitz',
          });
        }
        const targetSide = ctx.opponent(ctx.side);
        if (isUsable(ctx, targetSide) && ctx.trySecondary(10)) {
          ctx.applyStatus(targetSide, 'brn', {
            sourceSide: ctx.side,
            sourceMoveId: 'flare-blitz',
          });
        }
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'hammer-arm',
    hooks: {
      'move-effect': (ctx) => {
        ctx.dealMoveDamage();
        ctx.changeStages(ctx.side, { spe: -1 }, { sourceSide: ctx.side });
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'knock-off',
    hooks: {
      'move-effect': (ctx, event) => {
        const targetSide = ctx.opponent(ctx.side);
        const target = ctx.active(targetSide);
        const itemId = target.heldItemId;
        // Showdown's TakeItem call passes the holder as both sides for Knock
        // Off, so only the holder's species can protect the item here.
        const canTake = itemId !== null && ctx.canTakeItem(targetSide, targetSide);
        if (itemId !== null && canTake) {
          event.modifiers.power = Math.floor(65 * 1.5);
        }
        ctx.dealMoveDamage();
        if (itemId === null || !canTake) return;
        const itemName = ctx.content.items[itemId]?.name ?? itemId;
        target.heldItemId = null;
        ctx.emit({ kind: 'item-consumed', side: targetSide, itemId });
        ctx.message(
          `${ctx.name(target)}'s ${itemName} was knocked off!`,
        );
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'leaf-storm',
    hooks: {
      'move-effect': (ctx) => {
        ctx.dealMoveDamage();
        ctx.changeStages(ctx.side, { spa: -2 }, { sourceSide: ctx.side });
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'feint',
    hooks: {
      'move-effect': (ctx) => {
        const targetSide = ctx.opponent(ctx.side);
        if (ctx.removeVolatile(targetSide, 'protect')) {
          ctx.message('It broke through the protection!');
        }
        ctx.dealMoveDamage();
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'fake-out',
    hooks: {
      'move-start': (ctx, event) => {
        event.flags.hasSecondary = true;
        if (ctx.active(ctx.side).moveActions > 1) {
          event.modifiers.fail = true;
        }
      },
      'move-effect': (ctx) => {
        ctx.dealMoveDamage();
        const targetSide = ctx.opponent(ctx.side);
        if (isUsable(ctx, targetSide) && ctx.trySecondary(100)) {
          flinchTarget(ctx, targetSide, 'fake-out');
        }
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'fire-fang',
    hooks: {
      'move-start': (_ctx, event) => {
        event.flags.hasSecondary = true;
      },
      'move-effect': (ctx) => {
        ctx.dealMoveDamage();
        const targetSide = ctx.opponent(ctx.side);
        if (!isUsable(ctx, targetSide)) return;
        if (ctx.trySecondary(10)) {
          ctx.applyStatus(targetSide, 'brn', {
            sourceSide: ctx.side,
            sourceMoveId: 'fire-fang',
          });
        }
        if (ctx.trySecondary(10)) {
          flinchTarget(ctx, targetSide, 'fire-fang');
        }
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'ice-fang',
    hooks: {
      'move-start': (_ctx, event) => {
        event.flags.hasSecondary = true;
      },
      'move-effect': (ctx) => {
        ctx.dealMoveDamage();
        const targetSide = ctx.opponent(ctx.side);
        if (!isUsable(ctx, targetSide)) return;
        if (ctx.trySecondary(10)) {
          ctx.applyStatus(targetSide, 'frz', {
            sourceSide: ctx.side,
            sourceMoveId: 'ice-fang',
          });
        }
        if (ctx.trySecondary(10)) {
          flinchTarget(ctx, targetSide, 'ice-fang');
        }
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'hurricane',
    hooks: {
      'move-start': (ctx, event) => {
        event.flags.hasSecondary = true;
        // Showdown's Hurricane onModifyMove checks the target's effective
        // weather, so a Utility Umbrella on the target ignores rain and sun.
        const weather = ctx.effectiveWeatherForSide(event.targetSide);
        if (weather === 'rain') {
          event.modifiers.ignoreAccuracy = true;
        } else if (weather === 'sun') {
          event.modifiers.accuracy = 50;
        }
      },
      'move-effect': (ctx) => {
        ctx.dealMoveDamage();
        const targetSide = ctx.opponent(ctx.side);
        if (isUsable(ctx, targetSide) && ctx.trySecondary(30)) {
          confuseTarget(ctx, targetSide, { sourceMoveId: 'hurricane' });
        }
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'beak-blast',
    hooks: {
      'turn-start': (ctx) => {
        if (
          ctx.active(ctx.side).volatiles.some(
            (volatile) => volatile.id === 'beak-blast',
          )
        ) {
          return;
        }
        ctx.setVolatile(ctx.side, {
          id: 'beak-blast',
          handlerId: 'beak-blast',
          turnsRemaining: 1,
          sourceSide: ctx.side,
          sourceMoveId: 'beak-blast',
        });
        ctx.message(`${ctx.name(ctx.active(ctx.side))} is heating up!`);
      },
      'before-damage': (ctx, event) => {
        if (ctx.getVolatile(ctx.side, 'beak-blast') === undefined) return;
        if (event.source !== 'move' || event.move === undefined) return;
        if (event.current?.modifiers.contact !== true) return;
        if (event.sourceSide === undefined || event.sourceSide === ctx.side) {
          return;
        }
        ctx.applyStatus(event.sourceSide, 'brn', {
          sourceSide: ctx.side,
          sourceMoveId: 'beak-blast',
        });
      },
      'move-effect': (ctx) => {
        ctx.dealMoveDamage();
        ctx.removeVolatile(ctx.side, 'beak-blast');
      },
      'move-end': (ctx, event) => {
        if (event.move.id !== 'beak-blast') return;
        ctx.removeVolatile(ctx.side, 'beak-blast');
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'assist',
    hooks: {
      'move-effect': (ctx) => {
        const active = ctx.active(ctx.side);
        const candidates: string[] = [];
        for (const member of ctx.state[ctx.side].party) {
          if (member.instanceId === active.instanceId) continue;
          for (const slot of member.moves) {
            const move = ctx.content.moves[slot.moveId];
            if (move === undefined) continue;
            if (move.flags.includes('noassist')) continue;
            candidates.push(move.id);
          }
        }
        if (candidates.length === 0) {
          failMove(ctx);
          return;
        }
        ctx.useMove(
          candidates[ctx.rng.nextInt(candidates.length)] ?? candidates[0]!,
        );
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'copycat',
    hooks: {
      'move-effect': (ctx) => {
        const lastMoveId = ctx.state.lastMoveId;
        if (lastMoveId === null) {
          failMove(ctx);
          return;
        }
        const lastMove = ctx.content.moves[lastMoveId];
        if (lastMove === undefined || lastMove.flags.includes('failcopycat')) {
          failMove(ctx);
          return;
        }
        ctx.useMove(lastMoveId);
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'covet',
    hooks: {
      'move-effect': (ctx) => {
        ctx.dealMoveDamage();
        const targetSide = ctx.opponent(ctx.side);
        const user = ctx.active(ctx.side);
        const target = ctx.active(targetSide);
        if (user.heldItemId !== null) return;
        if (target.heldItemId === null) return;
        if (!ctx.canTakeItem(targetSide, ctx.side)) return;
        if (!isUsable(ctx, ctx.side)) return;
        const itemId = target.heldItemId;
        target.heldItemId = null;
        user.heldItemId = itemId;
        const itemName = ctx.content.items[itemId]?.name ?? itemId;
        ctx.message(
          `${ctx.name(user)} stole ${ctx.name(target)}'s ${itemName}!`,
        );
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'diamond-storm',
    hooks: {
      'move-start': (_ctx, event) => {
        event.flags.hasSecondary = true;
      },
      'move-effect': (ctx) => {
        ctx.dealMoveDamage();
        if (!ctx.trySecondary(50, { selfTargeted: true })) return;
        ctx.changeStages(ctx.side, { def: 2 }, { sourceSide: ctx.side });
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'smack-down',
    hooks: {
      'move-effect': (ctx) => {
        ctx.dealMoveDamage();
        const targetSide = ctx.opponent(ctx.side);
        if (!isUsable(ctx, targetSide)) return;
        if (ctx.grounded(targetSide)) return;
        const target = ctx.active(targetSide);
        // Hitting a Fly/Bounce user knocks it out of the air and cancels the
        // rest of its two-turn move, matching the Smack Down oracle.
        if (ctx.removeVolatile(targetSide, 'semi-invulnerable')) {
          target.lockedMove = null;
        }
        ctx.setVolatile(targetSide, {
          id: 'smack-down',
          handlerId: 'smack-down',
          sourceSide: ctx.side,
          sourceMoveId: 'smack-down',
        });
        ctx.message(`${ctx.name(target)} was knocked down!`);
      },
      'check-grounded': (_ctx, event) => {
        event.grounded = true;
      },
      'move-immunity': (ctx, event) => {
        if (event.side !== event.current.targetSide) return;
        if (event.move.type !== 'ground') return;
        if (ctx.getVolatile(ctx.side, 'smack-down') === undefined) return;
        event.immune = false;
      },
    },
  },
];
