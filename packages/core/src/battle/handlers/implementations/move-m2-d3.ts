import { formFactsForGender } from '../../forms';
import type { BattleSideId } from '../../types';
import type { BattleHandlerContext } from '../context';
import type { BattleHandlerImplementation } from '../registry';
import { confuseTarget, failMove } from './move-helpers';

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

function restoreFormTypes(ctx: BattleHandlerContext): void {
  const active = ctx.active(ctx.side);
  const form = ctx.content.forms[active.formKey];
  if (form === undefined) return;
  active.types = formFactsForGender(form, active.gender).types;
}

/** Pending move action a side still has queued later this turn. */
function pendingMoveId(
  ctx: BattleHandlerContext,
  side: BattleSideId,
): string | null {
  const pending = ctx.state.pendingTurn?.actions ?? [];
  const active = ctx.active(side);
  const action = pending.find(
    (entry) =>
      entry.side === side &&
      entry.choice.type === 'move' &&
      (entry.actorInstanceId === null ||
        entry.actorInstanceId === active.instanceId),
  );
  if (action === undefined || action.choice.type !== 'move') return null;
  return action.choice.moveId;
}

function emitMultiHit(
  ctx: BattleHandlerContext,
  landed: number,
): void {
  if (landed < 2) return;
  ctx.emit({
    kind: 'multi-hit',
    side: ctx.side,
    hits: landed,
    message: `Hit ${landed} times!`,
  });
}

/** Protects the side from spread moves for the rest of the turn. */
function beginWideGuard(ctx: BattleHandlerContext): void {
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
  ctx.addSideEffect(ctx.side, {
    id: 'wide-guard',
    handlerId: 'wide-guard',
    turnsRemaining: 1,
    sourceSide: ctx.side,
  });
  ctx.setVolatile(ctx.side, {
    id: 'stall',
    handlerId: 'wide-guard',
    turnsRemaining: 2,
    data: counter,
    sourceSide: ctx.side,
    sourceMoveId: 'wide-guard',
  });
  ctx.message(
    `${ctx.side === 'player' ? 'Your team' : 'The opposing team'} is protected by Wide Guard!`,
  );
}

function restoreTransform(ctx: BattleHandlerContext): void {
  const active = ctx.active(ctx.side);
  const origin = active.transformOrigin;
  if (origin === undefined || origin === null) return;
  active.speciesId = origin.speciesId;
  active.formKey = origin.formKey;
  active.abilityId = origin.abilityId;
  active.types = [...origin.types];
  active.baseStats = { ...origin.baseStats };
  active.stats = { ...origin.stats };
  active.maxHp = origin.maxHp;
  active.hp = Math.min(active.hp, active.maxHp);
  active.weightKg = origin.weightKg;
  active.moves = origin.moves.map((slot) => ({ ...slot }));
  active.transformOrigin = null;
}

function multiHitCount(ctx: BattleHandlerContext): number {
  const user = ctx.active(ctx.side);
  if (user.abilityId === 'skill-link') return 5;
  const roll = ctx.rng.nextInt(100);
  const hits = roll < 35 ? 2 : roll < 70 ? 3 : roll < 85 ? 4 : 5;
  if (user.heldItemId === 'loaded-dice' && hits < 4) {
    return 5 - ctx.rng.nextInt(2);
  }
  return hits;
}

/** M2-05/06/07 remaining move handlers for batch move-d3 (issue #106). */
export const BATTLE_MOVE_HANDLERS_M2_D3: readonly BattleHandlerImplementation[] =
  [
    {
      kind: 'move',
      handlerId: 'toxic-thread',
      hooks: {
        'move-effect': (ctx) => {
          const targetSide = ctx.opponent(ctx.side);
          // Showdown applies the stat boost before the status, so the Speed
          // drop remains even when the target cannot be poisoned.
          ctx.changeStages(targetSide, { spe: -1 }, { sourceSide: ctx.side });
          const poisoned = ctx.applyStatus(targetSide, 'psn', {
            sourceSide: ctx.side,
            sourceMoveId: 'toxic-thread',
          });
          if (!poisoned) failMove(ctx);
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'transform',
      hooks: {
        'move-effect': (ctx, event) => {
          const user = ctx.active(ctx.side);
          const target = ctx.active(event.targetSide);
          if (
            user.transformOrigin != null ||
            ctx.getVolatile(ctx.side, 'transformed') !== undefined ||
            target.transformOrigin != null ||
            ctx.getVolatile(event.targetSide, 'transformed') !== undefined ||
            ctx.getVolatile(event.targetSide, 'substitute') !== undefined
          ) {
            failMove(ctx);
            return;
          }
          user.transformOrigin = {
            speciesId: user.speciesId,
            formKey: user.formKey,
            abilityId: user.abilityId,
            types: [...user.types],
            baseStats: { ...user.baseStats },
            stats: { ...user.stats },
            maxHp: user.maxHp,
            weightKg: user.weightKg,
            moves: user.moves.map((slot) => ({ ...slot })),
          };
          user.speciesId = target.speciesId;
          user.formKey = target.formKey;
          user.types = [...target.types];
          user.baseStats = { ...target.baseStats };
          user.stats = { ...target.stats };
          user.maxHp = target.maxHp;
          user.hp = Math.min(user.hp, user.maxHp);
          user.weightKg = target.weightKg;
          user.moves = target.moves.map((slot) => {
            const record = ctx.content.moves[slot.moveId];
            const maxPp = Math.min(5, record?.pp ?? slot.maxPp);
            return { moveId: slot.moveId, pp: maxPp, maxPp };
          });
          user.statStages = { ...target.statStages };
          user.critStage = target.critStage;
          if (ctx.canChangeAbility(ctx.side, target.abilityId)) {
            user.abilityId = target.abilityId;
          }
          ctx.setVolatile(ctx.side, {
            id: 'transformed',
            handlerId: 'transform',
            sourceSide: ctx.side,
            sourceMoveId: 'transform',
          });
          ctx.message(
            `${ctx.name(user)} transformed into ${ctx.name(target)}!`,
          );
        },
        'switch-out': (ctx) => {
          if (ctx.getVolatile(ctx.side, 'transformed') === undefined) return;
          restoreTransform(ctx);
        },
        faint: (ctx) => {
          if (ctx.getVolatile(ctx.side, 'transformed') === undefined) return;
          restoreTransform(ctx);
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'trick-or-treat',
      hooks: {
        'move-effect': (ctx, event) => {
          const target = ctx.active(event.targetSide);
          if (target.types.includes('ghost')) {
            failMove(ctx);
            return;
          }
          target.types = [...target.types, 'ghost'];
          ctx.setVolatile(event.targetSide, {
            id: 'trick-or-treat',
            handlerId: 'trick-or-treat',
            sourceSide: ctx.side,
            sourceMoveId: 'trick-or-treat',
          });
          ctx.message(
            `${ctx.name(target)} transformed into the Ghost type!`,
          );
        },
        'switch-out': (ctx) => {
          if (ctx.getVolatile(ctx.side, 'trick-or-treat') === undefined) return;
          restoreFormTypes(ctx);
        },
        faint: (ctx) => {
          if (ctx.getVolatile(ctx.side, 'trick-or-treat') === undefined) return;
          restoreFormTypes(ctx);
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'trick-room',
      hooks: {
        'move-effect': (ctx) => {
          if (ctx.state.field.trickRoomTurns > 0) {
            ctx.state.field.trickRoomTurns = 0;
            ctx.message('The twisted dimensions returned to normal!');
            return;
          }
          ctx.setTrickRoom(5);
          ctx.message('The dimensions were twisted!');
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'triple-arrows',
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
          if (ctx.trySecondary(50)) {
            ctx.changeStages(targetSide, { def: -1 }, { sourceSide: ctx.side });
          }
          if (ctx.trySecondary(30)) {
            flinchTarget(ctx, targetSide, 'triple-arrows');
          }
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'triple-axel',
      hooks: {
        'move-effect': (ctx) => {
          const current = ctx.currentMove;
          if (current === null) return;
          const targetSide = ctx.opponent(ctx.side);
          current.hitsPlanned = 3;
          let landed = 0;
          for (let index = 0; index < 3; index += 1) {
            if (!isUsable(ctx, targetSide)) break;
            if (index > 0 && !ctx.rollAccuracy()) {
              ctx.emit({
                kind: 'move-missed',
                side: ctx.side,
                moveId: current.move.id,
                message: `${ctx.name(ctx.active(ctx.side))}'s attack missed!`,
              });
              break;
            }
            current.hitIndex = index;
            current.modifiers.power = 20 * (index + 1);
            const result = ctx.dealMoveDamage();
            if (result.damage > 0) landed += 1;
            if (result.fainted) break;
          }
          current.hitIndex = 0;
          emitMultiHit(ctx, landed);
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'triple-kick',
      hooks: {
        'move-effect': (ctx) => {
          const current = ctx.currentMove;
          if (current === null) return;
          const targetSide = ctx.opponent(ctx.side);
          current.hitsPlanned = 3;
          let landed = 0;
          for (let index = 0; index < 3; index += 1) {
            if (!isUsable(ctx, targetSide)) break;
            if (index > 0 && !ctx.rollAccuracy()) {
              ctx.emit({
                kind: 'move-missed',
                side: ctx.side,
                moveId: current.move.id,
                message: `${ctx.name(ctx.active(ctx.side))}'s attack missed!`,
              });
              break;
            }
            current.hitIndex = index;
            current.modifiers.power = 10 * (index + 1);
            const result = ctx.dealMoveDamage();
            if (result.damage > 0) landed += 1;
            if (result.fainted) break;
          }
          current.hitIndex = 0;
          emitMultiHit(ctx, landed);
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'twineedle',
      hooks: {
        'move-start': (_ctx, event) => {
          event.flags.hasSecondary = true;
        },
        'move-effect': (ctx) => {
          const current = ctx.currentMove;
          if (current === null) return;
          const targetSide = ctx.opponent(ctx.side);
          current.hitsPlanned = 2;
          let landed = 0;
          for (let index = 0; index < 2; index += 1) {
            if (!isUsable(ctx, targetSide)) break;
            current.hitIndex = index;
            const result = ctx.dealMoveDamage();
            if (result.damage > 0) landed += 1;
            if (result.fainted) break;
            if (ctx.currentMove?.hitSubstitute === true) continue;
            if (isUsable(ctx, targetSide) && ctx.trySecondary(20)) {
              ctx.applyStatus(targetSide, 'psn', {
                sourceSide: ctx.side,
                sourceMoveId: 'twineedle',
              });
            }
          }
          current.hitIndex = 0;
          emitMultiHit(ctx, landed);
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'upper-hand',
      hooks: {
        'move-start': (ctx, event) => {
          event.flags.hasSecondary = true;
          const targetMoveId = pendingMoveId(ctx, event.targetSide);
          const targetMove =
            targetMoveId === null
              ? undefined
              : ctx.content.moves[targetMoveId];
          if (
            targetMoveId === null ||
            targetMove === undefined ||
            targetMove.category === 'status' ||
            ctx.movePriority(event.targetSide, targetMoveId) <= 0.1
          ) {
            event.modifiers.fail = true;
            event.modifiers.failMessage = 'But it failed!';
          }
        },
        'move-effect': (ctx) => {
          ctx.dealMoveDamage();
          const targetSide = ctx.opponent(ctx.side);
          if (
            isUsable(ctx, targetSide) &&
            ctx.currentMove?.hitSubstitute !== true &&
            ctx.trySecondary(100)
          ) {
            flinchTarget(ctx, targetSide, 'upper-hand');
          }
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'v-create',
      hooks: {
        'move-effect': (ctx) => {
          ctx.dealMoveDamage();
          if (!isUsable(ctx, ctx.side)) return;
          ctx.changeStages(
            ctx.side,
            { spe: -1, def: -1, spd: -1 },
            { sourceSide: ctx.side },
          );
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'venom-drench',
      hooks: {
        'move-effect': (ctx, event) => {
          const target = ctx.active(event.targetSide);
          if (target.status !== 'psn' && target.status !== 'tox') {
            failMove(ctx);
            return;
          }
          ctx.changeStages(
            event.targetSide,
            { atk: -1, spa: -1, spe: -1 },
            { sourceSide: ctx.side },
          );
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'venoshock',
      hooks: {
        'move-effect': (ctx, event) => {
          const target = ctx.active(event.targetSide);
          if (target.status === 'psn' || target.status === 'tox') {
            event.modifiers.power = (event.modifiers.power ?? 65) * 2;
          }
          ctx.dealMoveDamage();
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'volt-tackle',
      hooks: {
        'move-start': (_ctx, event) => {
          event.flags.hasSecondary = true;
        },
        'move-effect': (ctx) => {
          const result = ctx.dealMoveDamage();
          const targetSide = ctx.opponent(ctx.side);
          if (
            isUsable(ctx, targetSide) &&
            ctx.currentMove?.hitSubstitute !== true &&
            ctx.trySecondary(10)
          ) {
            ctx.applyStatus(targetSide, 'par', {
              sourceSide: ctx.side,
              sourceMoveId: 'volt-tackle',
            });
          }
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
              moveId: 'volt-tackle',
            });
          }
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'water-pledge',
      hooks: {
        'move-start': (_ctx, event) => {
          // The combined 150-power form needs an ally using Fire or Grass
          // Pledge in the same turn; singles only reaches the base 80.
          event.modifiers.power = 80;
        },
        'move-effect': (ctx) => {
          ctx.dealMoveDamage();
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'water-pulse',
      hooks: {
        'move-start': (_ctx, event) => {
          event.flags.hasSecondary = true;
        },
        'move-effect': (ctx) => {
          ctx.dealMoveDamage();
          const targetSide = ctx.opponent(ctx.side);
          if (
            !isUsable(ctx, targetSide) ||
            ctx.currentMove?.hitSubstitute === true ||
            !ctx.trySecondary(20)
          ) {
            return;
          }
          confuseTarget(ctx, targetSide, {
            sourceSide: ctx.side,
            sourceMoveId: 'water-pulse',
          });
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'water-shuriken',
      hooks: {
        'move-effect': (ctx) => {
          const current = ctx.currentMove;
          if (current === null) return;
          const user = ctx.active(ctx.side);
          const targetSide = ctx.opponent(ctx.side);
          const battleBondAsh =
            user.speciesId === 'greninja-ash' &&
            user.abilityId === 'battle-bond' &&
            ctx.getVolatile(ctx.side, 'transformed') === undefined;
          const hits = battleBondAsh ? 3 : multiHitCount(ctx);
          current.modifiers.power = battleBondAsh ? 20 : 15;
          current.hitsPlanned = hits;
          let landed = 0;
          for (let index = 0; index < hits; index += 1) {
            if (!isUsable(ctx, targetSide)) break;
            current.hitIndex = index;
            const result = ctx.dealMoveDamage();
            if (result.damage > 0) landed += 1;
            if (result.fainted) break;
          }
          current.hitIndex = 0;
          emitMultiHit(ctx, landed);
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'water-sport',
      hooks: {
        'move-effect': (ctx) => {
          if (
            ctx.state.field.fieldEffects.some(
              (effect) => effect.id === 'water-sport',
            )
          ) {
            failMove(ctx);
            return;
          }
          const user = ctx.active(ctx.side);
          ctx.state.field.fieldEffects.push({
            id: 'water-sport',
            handlerId: 'water-sport',
            turnsRemaining: 5,
            sourceSide: ctx.side,
            sourceInstanceId: user.instanceId,
          });
          ctx.message('The ground was covered in water!');
        },
        'modify-damage': (_ctx, event) => {
          if (event.current.modifiers.type !== 'fire') return;
          event.damage.power = Math.max(
            1,
            Math.floor((event.damage.power * 1352) / 4096),
          );
        },
        'side-effect-end': (ctx, event) => {
          if (event.effectId !== 'water-sport') return;
          ctx.message('The water sport wore off!');
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'water-spout',
      hooks: {
        'move-effect': (ctx, event) => {
          const user = ctx.active(ctx.side);
          event.modifiers.power = Math.max(
            1,
            Math.floor((150 * user.hp) / user.maxHp),
          );
          ctx.dealMoveDamage();
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'weather-ball',
      hooks: {
        'move-start': (ctx, event) => {
          const weather = ctx.effectiveWeather();
          if (weather === null) return;
          event.modifiers.power = (event.modifiers.power ?? 50) * 2;
          event.modifiers.type =
            weather === 'sun'
              ? 'fire'
              : weather === 'rain'
                ? 'water'
                : weather === 'sandstorm'
                  ? 'rock'
                  : 'ice';
        },
        'move-effect': (ctx) => {
          ctx.dealMoveDamage();
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'whirlpool',
      hooks: {
        'move-effect': (ctx) => {
          ctx.dealMoveDamage();
          if (ctx.currentMove?.hitSubstitute === true) return;
          const targetSide = ctx.opponent(ctx.side);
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
            handlerId: 'whirlpool',
            turnsRemaining: turns,
            sourceSide: ctx.side,
            sourceInstanceId: user.instanceId,
            sourceMoveId: 'whirlpool',
            traps: !target.types.includes('ghost'),
          });
          ctx.message(
            `${ctx.name(target)} was trapped in a whirlpool!`,
          );
        },
        'volatile-turn-end': (ctx, event) => {
          if (event.volatile.id !== 'partially-trapped') return;
          if (event.volatile.handlerId !== 'whirlpool') return;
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
            { source: 'other', sourceSide, moveId: 'whirlpool' },
          );
          if (dealt > 0) {
            ctx.message(`${ctx.name(target)} is hurt by Whirlpool!`);
          }
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'wicked-blow',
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
      handlerId: 'wide-guard',
      hooks: {
        'move-start': (ctx, event) => {
          if ((ctx.state.pendingTurn?.actions.length ?? 0) === 0) {
            event.modifiers.fail = true;
            event.modifiers.failMessage = 'But it failed!';
          }
        },
        'move-effect': (ctx) => {
          beginWideGuard(ctx);
        },
        'move-immunity': (ctx, event) => {
          if (ctx.currentMove === null) return;
          if (ctx.currentMove.targetSide !== ctx.side) return;
          if (event.miss === true || event.immune) return;
          if (
            event.move.target !== 'all-adjacent' &&
            event.move.target !== 'all-adjacent-foes'
          ) {
            return;
          }
          event.immune = true;
          event.silent = true;
          ctx.message(
            `${ctx.name(ctx.active(ctx.side))} is protected by Wide Guard!`,
          );
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'wildbolt-storm',
      hooks: {
        'move-start': (ctx, event) => {
          event.flags.hasSecondary = true;
          if (ctx.effectiveWeather() === 'rain') {
            event.modifiers.ignoreAccuracy = true;
          }
        },
        'move-effect': (ctx) => {
          ctx.dealMoveDamage();
          const targetSide = ctx.opponent(ctx.side);
          if (
            isUsable(ctx, targetSide) &&
            ctx.currentMove?.hitSubstitute !== true &&
            ctx.trySecondary(20)
          ) {
            ctx.applyStatus(targetSide, 'par', {
              sourceSide: ctx.side,
              sourceMoveId: 'wildbolt-storm',
            });
          }
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'wonder-room',
      hooks: {
        'move-effect': (ctx) => {
          if (ctx.state.field.wonderRoomTurns > 0) {
            ctx.state.field.wonderRoomTurns = 0;
            ctx.message('The dimensions of the room returned to normal!');
            return;
          }
          ctx.state.field.wonderRoomTurns = 5;
          ctx.message('The dimensions of the room changed!');
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'wring-out',
      hooks: {
        'move-effect': (ctx, event) => {
          const target = ctx.active(event.targetSide);
          const hpFraction = Math.floor((target.hp * 4096) / target.maxHp);
          const power =
            Math.floor(
              Math.floor((120 * (100 * hpFraction) + 2048 - 1) / 4096) / 100,
            ) || 1;
          event.modifiers.power = power;
          ctx.dealMoveDamage();
        },
      },
    },
  ];
