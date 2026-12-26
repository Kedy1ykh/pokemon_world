import { statStageMultiplier } from '../../stages';
import type { Combatant, BattleSideId } from '../../types';
import type { BattleHandlerContext } from '../context';
import type { MoveImmunityHookEvent } from '../hooks';
import type { BattleHandlerImplementation } from '../registry';
import { confuseTarget, failMove } from './move-helpers';

function isUsable(ctx: BattleHandlerContext, side: BattleSideId): boolean {
  const combatant = ctx.active(side);
  return !combatant.fainted && combatant.hp > 0;
}

function dealFixedDamage(
  ctx: BattleHandlerContext,
  targetSide: BattleSideId,
  amount: number,
  moveId: string,
): void {
  ctx.applyDamage(targetSide, amount, {
    source: 'move',
    sourceSide: ctx.side,
    moveId,
  });
}

function applySecondaryStatus(
  ctx: BattleHandlerContext,
  targetSide: BattleSideId,
  status: 'brn' | 'psn',
  moveId: string,
  chance: number,
): void {
  if (ctx.currentMove?.hitSubstitute === true) return;
  if (!isUsable(ctx, targetSide)) return;
  if (!ctx.trySecondary(chance)) return;
  ctx.applyStatus(targetSide, status, {
    sourceSide: ctx.side,
    sourceMoveId: moveId,
  });
}

function applyConfusionSecondary(
  ctx: BattleHandlerContext,
  targetSide: BattleSideId,
  moveId: string,
  chance: number,
): void {
  if (ctx.currentMove?.hitSubstitute === true) return;
  if (!isUsable(ctx, targetSide)) return;
  if (!ctx.trySecondary(chance)) return;
  confuseTarget(ctx, targetSide, {
    sourceSide: ctx.side,
    sourceMoveId: moveId,
  });
}

/** Recharge move: a hit sets the `mustrecharge` volatile for the next turn. */
function rechargeMove(moveId: string): BattleHandlerImplementation {
  return {
    kind: 'move',
    handlerId: moveId,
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
          handlerId: moveId,
          turnsRemaining: 2,
          sourceSide: ctx.side,
          sourceMoveId: moveId,
        });
      },
    },
  };
}

function semiInvulnerableCharge(
  ctx: BattleHandlerContext,
  moveId: string,
  prepareMessage: string,
): void {
  const applied = ctx.setVolatile(ctx.side, {
    id: 'semi-invulnerable',
    handlerId: moveId,
    sourceSide: ctx.side,
    sourceMoveId: moveId,
  });
  if (!applied) {
    failMove(ctx);
    return;
  }
  ctx.setMoveLock(moveId, 1);
  ctx.message(`${ctx.name(ctx.active(ctx.side))} ${prepareMessage}`);
}

function semiInvulnerableImmunity(
  ctx: BattleHandlerContext,
  event: MoveImmunityHookEvent,
): void {
  if (ctx.currentMove === null || ctx.currentMove.targetSide !== ctx.side) {
    return;
  }
  if (event.miss === true || event.immune) return;
  if (ctx.getVolatile(ctx.side, 'semi-invulnerable') === undefined) return;
  event.miss = true;
  event.message = `${ctx.name(ctx.active(ctx.side))} avoided the attack!`;
}

function stageAdjustedStat(
  combatant: Combatant,
  stat: 'atk' | 'def' | 'spa' | 'spd',
): number {
  return Math.floor(
    combatant.stats[stat] *
      statStageMultiplier(combatant.statStages[stat]),
  );
}

const PROTECT_VOLATILE_IDS = [
  'baneful-bunker',
  'burning-bulwark',
  'kings-shield',
  'obstruct',
  'protect',
  'silk-trap',
  'spiky-shield',
] as const;

/**
 * Role Play copies the target's Ability. Showdown refuses abilities marked
 * `failroleplay` on the target or `cantsuppress` on the user. Only the ids
 * that exist in this content set are listed.
 */
const ROLE_PLAY_FAIL_TARGET = new Set<string>([
  'as-one-glastrier',
  'as-one-spectrier',
  'battle-bond',
  'comatose',
  'commander',
  'disguise',
  'embody-aspect-cornerstone',
  'embody-aspect-hearthflame',
  'embody-aspect-teal',
  'embody-aspect-wellspring',
  'flower-gift',
  'forecast',
  'hunger-switch',
  'ice-face',
  'illusion',
  'imposter',
  'multitype',
  'neutralizing-gas',
  'poison-puppeteer',
  'power-construct',
  'power-of-alchemy',
  'protosynthesis',
  'quark-drive',
  'receiver',
  'rks-system',
  'schooling',
  'shields-down',
  'stance-change',
  'tera-form-zero',
  'tera-shell',
  'tera-shift',
  'trace',
  'wonder-guard',
  'zen-mode',
  'zero-to-hero',
]);

const ROLE_PLAY_FAIL_SOURCE = new Set<string>([
  'as-one-glastrier',
  'as-one-spectrier',
  'battle-bond',
  'comatose',
  'disguise',
  'gulp-missile',
  'ice-face',
  'lingering-aroma',
  'multitype',
  'mummy',
  'neutralizing-gas',
  'power-construct',
  'rks-system',
  'schooling',
  'shields-down',
  'stance-change',
  'tera-shift',
  'zen-mode',
  'zero-to-hero',
]);

/** M2-05/06/07 remaining move handlers for batch move-c3 (issue #105). */
export const BATTLE_MOVE_HANDLERS_M2_C3: readonly BattleHandlerImplementation[] = [
  {
    kind: 'move',
    handlerId: 'refresh',
    hooks: {
      'move-effect': (ctx) => {
        const user = ctx.active(ctx.side);
        if (
          user.status === null ||
          user.status === 'slp' ||
          user.status === 'frz'
        ) {
          failMove(ctx);
          return;
        }
        ctx.cureStatus(ctx.side);
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'revenge',
    hooks: {
      'move-effect': (ctx, event) => {
        const user = ctx.active(ctx.side);
        const taken = user.damageTakenThisTurn;
        const damagedByTarget =
          taken !== null &&
          taken.amount > 0 &&
          taken.sourceSide === ctx.opponent(ctx.side);
        event.modifiers.power = damagedByTarget ? 120 : 60;
        ctx.dealMoveDamage();
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'revival-blessing',
    hooks: {
      'move-effect': (ctx) => {
        const side = ctx.state[ctx.side];
        const faintedIndex = side.party.findIndex(
          (member) => member.fainted || member.hp <= 0,
        );
        if (faintedIndex < 0) {
          failMove(ctx);
          return;
        }
        const member = side.party[faintedIndex]!;
        const healed = ctx.applyHeal(
          ctx.side,
          Math.max(1, Math.floor(member.maxHp / 2)),
          { partyIndex: faintedIndex },
        );
        if (healed <= 0) {
          failMove(ctx);
          return;
        }
        ctx.message(`${ctx.name(member)} was revived!`);
        ctx.requestSelfSwitch(ctx.side);
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'rising-voltage',
    hooks: {
      'move-effect': (ctx, event) => {
        const targetSide = ctx.opponent(ctx.side);
        const boosted =
          ctx.state.field.terrain?.kind === 'electric' &&
          ctx.grounded(targetSide);
        event.modifiers.power = boosted ? 140 : 70;
        ctx.dealMoveDamage();
      },
    },
  },
  rechargeMove('roar-of-time'),
  {
    kind: 'move',
    handlerId: 'rock-climb',
    hooks: {
      'move-start': (_ctx, event) => {
        event.flags.hasSecondary = true;
      },
      'move-effect': (ctx) => {
        ctx.dealMoveDamage();
        applyConfusionSecondary(
          ctx,
          ctx.opponent(ctx.side),
          'rock-climb',
          20,
        );
      },
    },
  },
  rechargeMove('rock-wrecker'),
  {
    kind: 'move',
    handlerId: 'role-play',
    hooks: {
      'move-effect': (ctx) => {
        const targetSide = ctx.opponent(ctx.side);
        const user = ctx.active(ctx.side);
        const target = ctx.active(targetSide);
        if (
          target.abilityId === user.abilityId ||
          ROLE_PLAY_FAIL_TARGET.has(target.abilityId) ||
          ROLE_PLAY_FAIL_SOURCE.has(user.abilityId)
        ) {
          failMove(ctx);
          return;
        }
        if (!ctx.canChangeAbility(ctx.side, target.abilityId)) {
          failMove(ctx);
          return;
        }
        user.abilityId = target.abilityId;
        ctx.message(
          `${ctx.name(user)} copied ${ctx.name(target)}'s ${
            ctx.content.abilities[target.abilityId]?.name ?? target.abilityId
          }!`,
        );
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'ruination',
    hooks: {
      'move-effect': (ctx) => {
        const targetSide = ctx.opponent(ctx.side);
        if (!isUsable(ctx, targetSide)) return;
        const target = ctx.active(targetSide);
        dealFixedDamage(
          ctx,
          targetSide,
          Math.max(1, Math.floor(target.hp / 2)),
          'ruination',
        );
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'sacred-sword',
    hooks: {
      'move-start': (_ctx, event) => {
        event.modifiers.ignoreDefenderStages = true;
        event.modifiers.ignoreDefenderEvasion = true;
      },
      'move-effect': (ctx) => {
        ctx.dealMoveDamage();
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'salt-cure',
    hooks: {
      'move-start': (_ctx, event) => {
        event.flags.hasSecondary = true;
      },
      'move-effect': (ctx, event) => {
        ctx.dealMoveDamage();
        if (ctx.currentMove?.hitSubstitute === true) return;
        if (!isUsable(ctx, event.targetSide)) return;
        if (!ctx.trySecondary(100)) return;
        ctx.setVolatile(event.targetSide, {
          id: 'salt-cure',
          handlerId: 'salt-cure',
          sourceSide: ctx.side,
          sourceInstanceId: ctx.active(ctx.side).instanceId,
          sourceMoveId: 'salt-cure',
        });
      },
      'volatile-turn-end': (ctx, event) => {
        if (event.volatile.handlerId !== 'salt-cure') return;
        if (!isUsable(ctx, event.side)) return;
        const target = ctx.active(event.side);
        const divisor =
          target.types.includes('water') || target.types.includes('steel')
            ? 4
            : 8;
        const dealt = ctx.applyDamage(
          event.side,
          Math.max(1, Math.floor(target.maxHp / divisor)),
          { source: 'other', moveId: 'salt-cure' },
        );
        if (dealt > 0) {
          ctx.message(`${ctx.name(target)} is hurt by Salt Cure!`);
        }
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'sand-tomb',
    hooks: {
      'move-effect': (ctx, event) => {
        ctx.dealMoveDamage();
        if (ctx.currentMove?.hitSubstitute === true) return;
        const targetSide = event.targetSide;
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
        ctx.setVolatile(targetSide, {
          id: 'partially-trapped',
          handlerId: 'sand-tomb',
          sourceSide: ctx.side,
          sourceInstanceId: user.instanceId,
          sourceMoveId: 'sand-tomb',
          traps: !target.types.includes('ghost'),
          turnsRemaining: 5 + ctx.rng.nextInt(2),
        });
        ctx.message(`${ctx.name(target)} was trapped by Sand Tomb!`);
      },
      'volatile-turn-end': (ctx, event) => {
        if (event.volatile.handlerId !== 'sand-tomb') return;
        const sourceSide = event.volatile.sourceSide;
        if (sourceSide === undefined) return;
        const source = ctx.active(sourceSide);
        if (
          (event.volatile.sourceInstanceId !== undefined &&
            source.instanceId !== event.volatile.sourceInstanceId) ||
          source.fainted ||
          source.hp <= 0
        ) {
          ctx.removeVolatile(event.side, 'partially-trapped');
          return;
        }
        if (!isUsable(ctx, event.side)) return;
        const target = ctx.active(event.side);
        const dealt = ctx.applyDamage(
          event.side,
          ctx.partialTrapDamage(event.side, sourceSide),
          {
            source: 'move',
            sourceSide,
            moveId: 'sand-tomb',
          },
        );
        if (dealt > 0) {
          ctx.message(`${ctx.name(target)} is hurt by Sand Tomb!`);
        }
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'sandsear-storm',
    hooks: {
      'move-start': (ctx, event) => {
        event.flags.hasSecondary = true;
        const target = ctx.active(event.targetSide);
        // Showdown checks the target's effective weather: Utility Umbrella
        // shields its holder from rain, so the accuracy boost does not apply.
        if (
          ctx.effectiveWeather() === 'rain' &&
          target.heldItemId !== 'utility-umbrella'
        ) {
          event.modifiers.ignoreAccuracy = true;
        }
      },
      'move-effect': (ctx) => {
        ctx.dealMoveDamage();
        applySecondaryStatus(
          ctx,
          ctx.opponent(ctx.side),
          'brn',
          'sandsear-storm',
          20,
        );
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'scald',
    hooks: {
      'move-start': (_ctx, event) => {
        event.flags.hasSecondary = true;
      },
      'move-effect': (ctx) => {
        const targetSide = ctx.opponent(ctx.side);
        // Showdown thaws a frozen target after secondary effects, so a frozen
        // target hit by Scald cannot be burned on that same hit.
        const wasFrozen = ctx.active(targetSide).status === 'frz';
        ctx.dealMoveDamage();
        if (ctx.currentMove?.hitSubstitute === true) return;
        if (wasFrozen) {
          if (isUsable(ctx, targetSide)) ctx.trySecondary(30);
          return;
        }
        applySecondaryStatus(ctx, targetSide, 'brn', 'scald', 30);
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'scale-shot',
    hooks: {
      'move-effect': (ctx) => {
        const current = ctx.currentMove;
        if (current === null) return;
        const user = ctx.active(ctx.side);
        const targetSide = ctx.opponent(ctx.side);
        let hits: number;
        if (user.abilityId === 'skill-link') {
          hits = 5;
        } else {
          const roll = ctx.rng.nextInt(100);
          hits = roll < 35 ? 2 : roll < 70 ? 3 : roll < 85 ? 4 : 5;
          // Loaded Dice rerolls 2- or 3-hit results as 4 or 5 hits.
          if (user.heldItemId === 'loaded-dice' && hits < 4) {
            hits = 5 - ctx.rng.nextInt(2);
          }
        }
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
        if (landed >= 2) {
          ctx.emit({
            kind: 'multi-hit',
            side: ctx.side,
            hits: landed,
            message: `Hit ${landed} times!`,
          });
        }
        if (landed > 0 && isUsable(ctx, ctx.side)) {
          ctx.changeStages(
            ctx.side,
            { def: -1, spe: 1 },
            { sourceSide: ctx.side },
          );
        }
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'scorching-sands',
    hooks: {
      'move-start': (_ctx, event) => {
        event.flags.hasSecondary = true;
      },
      'move-effect': (ctx) => {
        const targetSide = ctx.opponent(ctx.side);
        const wasFrozen = ctx.active(targetSide).status === 'frz';
        ctx.dealMoveDamage();
        if (ctx.currentMove?.hitSubstitute === true) return;
        if (wasFrozen) {
          if (isUsable(ctx, targetSide)) ctx.trySecondary(30);
          return;
        }
        applySecondaryStatus(
          ctx,
          targetSide,
          'brn',
          'scorching-sands',
          30,
        );
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'secret-sword',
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
    handlerId: 'seismic-toss',
    hooks: {
      'move-effect': (ctx) => {
        const targetSide = ctx.opponent(ctx.side);
        if (!isUsable(ctx, targetSide)) return;
        const user = ctx.active(ctx.side);
        dealFixedDamage(ctx, targetSide, Math.max(1, user.level), 'seismic-toss');
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'self-destruct',
    hooks: {
      'move-start': (_ctx, event) => {
        event.flags.selfDestruct = true;
      },
      'move-effect': (ctx) => {
        ctx.dealMoveDamage();
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'shadow-force',
    hooks: {
      'move-start': (ctx, event) => {
        if (ctx.currentMove?.side !== ctx.side) return;
        if (event.flags.continued !== true) {
          event.flags.skipImmunity = true;
        }
      },
      'move-effect': (ctx) => {
        if (ctx.flags?.continued === true) {
          ctx.removeVolatile(ctx.side, 'semi-invulnerable');
          const targetSide = ctx.opponent(ctx.side);
          let broke = false;
          for (const id of PROTECT_VOLATILE_IDS) {
            if (ctx.removeVolatile(targetSide, id)) broke = true;
          }
          if (ctx.removeVolatile(targetSide, 'stall')) broke = true;
          if (broke) ctx.message('It broke through the protection!');
          ctx.dealMoveDamage();
          return;
        }
        semiInvulnerableCharge(ctx, 'shadow-force', 'vanished instantly!');
      },
      'move-immunity': (ctx, event) => {
        semiInvulnerableImmunity(ctx, event);
      },
      'move-end': (ctx, event) => {
        if (event.flags.continued !== true) return;
        if (ctx.getVolatile(ctx.side, 'semi-invulnerable') === undefined) {
          return;
        }
        ctx.removeVolatile(ctx.side, 'semi-invulnerable');
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'sheer-cold',
    hooks: {
      'move-start': (ctx, event) => {
        const user = ctx.active(ctx.side);
        const target = ctx.active(ctx.opponent(ctx.side));
        if (
          target.level > user.level ||
          target.types.includes('ice')
        ) {
          event.modifiers.fail = true;
          event.modifiers.failMessage = `It doesn't affect ${ctx.name(target)}...`;
          return;
        }
        const baseAccuracy = user.types.includes('ice') ? 30 : 20;
        const accuracy = baseAccuracy + (user.level - target.level);
        // Gravity is applied by the engine after move hooks. OHKO moves use
        // the Accuracy event, not ModifyAccuracy, so compensate here to keep
        // their unmodified accuracy while Gravity is active.
        event.modifiers.accuracy =
          ctx.state.field.gravityTurns > 0
            ? Math.ceil((accuracy * 4096 - 2047) / 6840)
            : accuracy;
        event.modifiers.ignoreAttackerStages = true;
        event.modifiers.ignoreDefenderEvasion = true;
      },
      'move-effect': (ctx) => {
        const targetSide = ctx.opponent(ctx.side);
        const target = ctx.active(targetSide);
        ctx.applyDamage(targetSide, target.hp, {
          source: 'move',
          sourceSide: ctx.side,
          moveId: 'sheer-cold',
        });
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'shell-side-arm',
    hooks: {
      'move-start': (_ctx, event) => {
        event.flags.hasSecondary = true;
      },
      'move-effect': (ctx, event) => {
        const user = ctx.active(ctx.side);
        const target = ctx.active(event.targetSide);
        const atk = stageAdjustedStat(user, 'atk');
        const spa = stageAdjustedStat(user, 'spa');
        const def = Math.max(1, stageAdjustedStat(target, 'def'));
        const spd = Math.max(1, stageAdjustedStat(target, 'spd'));
        const levelFactor = Math.floor((2 * user.level) / 5 + 2);
        const physical = Math.floor(
          Math.floor(Math.floor((levelFactor * 90 * atk) / def)) / 50,
        );
        const special = Math.floor(
          Math.floor(Math.floor((levelFactor * 90 * spa) / spd)) / 50,
        );
        const choosePhysical =
          physical > special ||
          (physical === special && ctx.rng.nextInt(2) === 0);
        if (choosePhysical) {
          event.modifiers.category = 'physical';
          // The physical category makes Shell Side Arm a contact move. The
          // engine exposes contact only through the move record, so swap the
          // record's flags for the synchronous damage resolution and restore
          // them before any later hook reads the move.
          const move = event.current.move;
          const originalFlags = move.flags;
          move.flags = [...originalFlags, 'contact'];
          try {
            ctx.dealMoveDamage();
          } finally {
            move.flags = originalFlags;
          }
        } else {
          ctx.dealMoveDamage();
        }
        applySecondaryStatus(
          ctx,
          event.targetSide,
          'psn',
          'shell-side-arm',
          20,
        );
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'shell-trap',
    hooks: {
      'turn-start': (ctx) => {
        if (ctx.getVolatile(ctx.side, 'shell-trap') !== undefined) return;
        ctx.setVolatile(ctx.side, {
          id: 'shell-trap',
          handlerId: 'shell-trap',
          turnsRemaining: 1,
          data: 0,
          sourceSide: ctx.side,
          sourceMoveId: 'shell-trap',
        });
        ctx.message(`${ctx.name(ctx.active(ctx.side))} set a shell trap!`);
      },
      'before-damage': (ctx, event) => {
        const volatile = ctx.getVolatile(ctx.side, 'shell-trap');
        if (volatile === undefined) return;
        if (event.source !== 'move' || event.move === undefined) return;
        const category =
          event.current?.modifiers.category ?? event.move.category;
        if (category !== 'physical') return;
        if (event.sourceSide === undefined || event.sourceSide === ctx.side) {
          return;
        }
        if (event.amount <= 0) return;
        volatile.data = 1;
      },
      'move-start': (ctx, event) => {
        if (event.move.id !== 'shell-trap') return;
        if (ctx.currentMove?.side !== ctx.side) return;
        const volatile = ctx.getVolatile(ctx.side, 'shell-trap');
        if (volatile?.data === 1) return;
        event.modifiers.fail = true;
        event.modifiers.failMessage = `${ctx.name(
          ctx.active(ctx.side),
        )} can't use Shell Trap!`;
      },
      'move-effect': (ctx) => {
        ctx.dealMoveDamage();
        ctx.removeVolatile(ctx.side, 'shell-trap');
      },
      'move-end': (ctx, event) => {
        if (event.move.id !== 'shell-trap') return;
        ctx.removeVolatile(ctx.side, 'shell-trap');
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'shore-up',
    hooks: {
      'move-effect': (ctx) => {
        const user = ctx.active(ctx.side);
        const sandstorm = ctx.effectiveWeather() === 'sandstorm';
        const amount = Math.max(
          1,
          Math.floor(
            (user.maxHp * (sandstorm ? 2 : 1)) / (sandstorm ? 3 : 2),
          ),
        );
        if (ctx.applyHeal(ctx.side, amount, { source: 'move' }) === 0) {
          failMove(ctx);
        }
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'signal-beam',
    hooks: {
      'move-start': (_ctx, event) => {
        event.flags.hasSecondary = true;
      },
      'move-effect': (ctx) => {
        ctx.dealMoveDamage();
        applyConfusionSecondary(
          ctx,
          ctx.opponent(ctx.side),
          'signal-beam',
          10,
        );
      },
    },
  },
];
