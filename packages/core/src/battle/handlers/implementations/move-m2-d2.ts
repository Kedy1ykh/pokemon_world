import { typeEffectiveness } from '../../damage';
import { BATTLE_STAT_KEYS, statStageMultiplier } from '../../stages';
import type { BattleSideId } from '../../types';
import type { BattleHandlerContext } from '../context';
import type { BattleHandlerImplementation } from '../registry';
import { applyBerryEatEffect } from './move-b';
import { confuseTarget, failMove } from './move-helpers';

function isUsable(ctx: BattleHandlerContext, side: BattleSideId): boolean {
  const combatant = ctx.active(side);
  return !combatant.fainted && combatant.hp > 0;
}

function canSwitchOut(ctx: BattleHandlerContext, side: BattleSideId): boolean {
  const sideState = ctx.state[side];
  return sideState.party.some(
    (member, index) =>
      index !== sideState.activeIndex && !member.fainted && member.hp > 0,
  );
}

/**
 * Showdown's Sucker Punch/Thunderclap gate: the target must still be queued
 * to use a damaging move this turn. A target that already acted, is
 * recharging, switched, or selected a status move lets the move fail.
 */
function targetIsUsingDamagingMove(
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

const GROUND_HAZARDS = [
  'stealth-rock',
  'spikes',
  'toxic-spikes',
  'sticky-web',
] as const;

const OHKO_MOVE_IDS: ReadonlySet<string> = new Set([
  'fissure',
  'guillotine',
  'horn-drill',
  'sheer-cold',
]);

const TELEKINESIS_IMMUNE_SPECIES: ReadonlySet<string> = new Set([
  'diglett',
  'dugtrio',
  'palossand',
  'sandygast',
]);

function groundEffectivenessWithoutFlying(
  ctx: BattleHandlerContext,
  targetSide: BattleSideId,
): number {
  const target = ctx.active(targetSide);
  return typeEffectiveness(
    ctx.content.typeChart,
    'ground',
    target.types.filter((type) => type !== 'flying'),
  );
}

/** M2-05/06/07 remaining move handlers for batch move-d2 (issue #106). */
export const BATTLE_MOVE_HANDLERS_M2_D2: readonly BattleHandlerImplementation[] = [
  {
    kind: 'move',
    handlerId: 'storm-throw',
    hooks: {
      'move-start': (_ctx, event) => {
        // Showdown's willCrit guarantees the hit is critical.
        event.modifiers.critStage = Math.max(event.modifiers.critStage, 3);
      },
      'move-effect': (ctx) => {
        ctx.dealMoveDamage();
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'strange-steam',
    hooks: {
      'move-start': (_ctx, event) => {
        event.flags.hasSecondary = true;
      },
      'move-effect': (ctx, event) => {
        ctx.dealMoveDamage();
        if (!isUsable(ctx, event.targetSide)) return;
        if (ctx.currentMove?.hitSubstitute === true) return;
        if (ctx.trySecondary(20)) {
          confuseTarget(ctx, event.targetSide, {
            sourceMoveId: 'strange-steam',
          });
        }
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'strength-sap',
    hooks: {
      'move-effect': (ctx, event) => {
        const target = ctx.active(event.targetSide);
        // Showdown fails outright when the target's Attack is at -6, even
        // with Contrary. The heal uses the target's current Attack stat
        // before the drop.
        if (target.statStages.atk <= -6) {
          failMove(ctx);
          return;
        }
        const healAmount = Math.max(
          1,
          Math.floor(
            target.stats.atk *
              statStageMultiplier(target.statStages.atk),
          ),
        );
        const before = target.statStages.atk;
        ctx.changeStages(event.targetSide, { atk: -1 }, {
          sourceSide: ctx.side,
        });
        const lowered = target.statStages.atk !== before;
        const healed = ctx.applyHeal(ctx.side, healAmount, {
          source: 'move',
          effectId: 'strengthsap',
        });
        if (!lowered && healed <= 0) failMove(ctx);
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'substitute',
    hooks: {
      'move-effect': (ctx) => {
        const user = ctx.active(ctx.side);
        if (ctx.getVolatile(ctx.side, 'substitute') !== undefined) {
          failMove(ctx);
          return;
        }
        if (user.hp <= user.maxHp / 4 || user.maxHp === 1) {
          failMove(ctx);
          return;
        }
        const cost = Math.max(1, Math.floor(user.maxHp / 4));
        ctx.applyDamage(ctx.side, cost, { source: 'other' });
        // Showdown's Substitute condition ends partial trapping on its user.
        ctx.removeVolatile(ctx.side, 'partially-trapped');
        ctx.setVolatile(ctx.side, {
          id: 'substitute',
          data: Math.floor(user.maxHp / 4),
          sourceSide: ctx.side,
          sourceMoveId: 'substitute',
        });
        ctx.message(`${ctx.name(user)} made a substitute!`);
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'sunsteel-strike',
    hooks: {
      'move-start': (ctx) => {
        // Showdown's ignoreAbility: the target's Ability is suppressed for
        // this move (Ability Shield still blocks suppression through the
        // engine's check-ability-change hook).
        ctx.suppressTargetAbility();
      },
      'move-effect': (ctx) => {
        ctx.dealMoveDamage();
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'supercell-slam',
    hooks: {
      'move-effect': (ctx) => {
        ctx.dealMoveDamage();
      },
      'move-end': (ctx, event) => {
        // Showdown's hasCrashDamage/onMoveFail: any failed hit, including
        // misses, type immunity, and Protect, costs half the user's max HP.
        if (event.current.hit) return;
        if (!isUsable(ctx, ctx.side)) return;
        const user = ctx.active(ctx.side);
        ctx.message(`${ctx.name(user)} kept going and crashed!`);
        ctx.applyDamage(ctx.side, Math.floor(user.maxHp / 2), {
          source: 'recoil',
          sourceSide: ctx.side,
          moveId: 'supercell-slam',
        });
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'surging-strikes',
    hooks: {
      'move-start': (_ctx, event) => {
        // Showdown's willCrit plus multihit: three guaranteed critical hits.
        event.modifiers.critStage = Math.max(event.modifiers.critStage, 3);
      },
      'move-effect': (ctx, event) => {
        if (ctx.currentMove !== null) ctx.currentMove.hitsPlanned = 3;
        let landed = 0;
        for (let index = 0; index < 3; index += 1) {
          if (!isUsable(ctx, event.targetSide)) break;
          if (ctx.currentMove !== null) ctx.currentMove.hitIndex = index;
          if (ctx.dealMoveDamage().damage > 0) landed += 1;
        }
        if (ctx.currentMove !== null) ctx.currentMove.hitIndex = 0;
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
    handlerId: 'syrup-bomb',
    hooks: {
      'move-start': (_ctx, event) => {
        event.flags.hasSecondary = true;
      },
      'move-effect': (ctx, event) => {
        ctx.dealMoveDamage();
        if (!isUsable(ctx, event.targetSide)) return;
        if (ctx.currentMove?.hitSubstitute === true) return;
        if (!ctx.trySecondary(100)) return;
        const user = ctx.active(ctx.side);
        const target = ctx.active(event.targetSide);
        const applied = ctx.setVolatile(event.targetSide, {
          id: 'syrup-bomb',
          handlerId: 'syrup-bomb',
          turnsRemaining: 4,
          sourceSide: ctx.side,
          sourceInstanceId: user.instanceId,
          sourceMoveId: 'syrup-bomb',
        });
        if (applied) {
          ctx.message(`${ctx.name(target)} got covered in syrup!`);
        }
      },
      'volatile-turn-end': (ctx, event) => {
        if (event.volatile.id !== 'syrup-bomb') return;
        if (event.volatile.handlerId !== 'syrup-bomb') return;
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
          ctx.removeVolatile(ctx.side, 'syrup-bomb');
          return;
        }
        ctx.changeStages(ctx.side, { spe: -1 }, { sourceSide });
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'take-heart',
    hooks: {
      'move-effect': (ctx) => {
        const user = ctx.active(ctx.side);
        const beforeSpa = user.statStages.spa;
        const beforeSpd = user.statStages.spd;
        ctx.changeStages(ctx.side, { spa: 1, spd: 1 }, {
          sourceSide: ctx.side,
        });
        const boosted =
          user.statStages.spa !== beforeSpa ||
          user.statStages.spd !== beforeSpd;
        const hadStatus = user.status !== null;
        ctx.cureStatus(ctx.side);
        const cured = hadStatus && user.status === null;
        if (!boosted && !cured) failMove(ctx);
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'tar-shot',
    hooks: {
      'move-effect': (ctx, event) => {
        const target = ctx.active(event.targetSide);
        const before = target.statStages.spe;
        ctx.changeStages(event.targetSide, { spe: -1 }, {
          sourceSide: ctx.side,
        });
        const applied = ctx.setVolatile(event.targetSide, {
          id: 'tar-shot',
          handlerId: 'tar-shot',
          sourceSide: ctx.side,
          sourceMoveId: 'tar-shot',
        });
        if (!applied && target.statStages.spe === before) failMove(ctx);
      },
      'modify-damage': (ctx, event) => {
        if (event.move.type !== 'fire') return;
        if (event.side !== event.current.targetSide) return;
        if (ctx.getVolatile(ctx.side, 'tar-shot') === undefined) return;
        // Showdown's onEffectiveness adds one type-modifier step, which
        // doubles the final Fire effectiveness against the tarred target.
        event.damage.typeEffectiveness *= 2;
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'teatime',
    hooks: {
      'move-effect': (ctx) => {
        const eaters: { side: BattleSideId; itemId: string }[] = [];
        for (const side of ['player', 'opponent'] as const) {
          const active = ctx.active(side);
          if (!isUsable(ctx, side)) continue;
          const itemId = active.heldItemId;
          if (itemId === null || !itemId.endsWith('-berry')) continue;
          eaters.push({ side, itemId });
        }
        ctx.message('Teatime!');
        if (eaters.length === 0) {
          failMove(ctx);
          return;
        }
        for (const { side, itemId } of eaters) {
          const consumer = ctx.active(side);
          if (!ctx.consumeHeldItem(side)) continue;
          ctx.message(
            `${ctx.name(consumer)} ate the ${ctx.content.items[itemId]?.name ?? itemId}!`,
          );
          applyBerryEatEffect(ctx, side, itemId);
        }
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'techno-blast',
    hooks: {
      'move-effect': (ctx) => {
        // Drive items change this move's type from their own move-start
        // handler; without a Drive it remains Normal.
        ctx.dealMoveDamage();
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'telekinesis',
    hooks: {
      'move-effect': (ctx, event) => {
        const target = ctx.active(event.targetSide);
        if (
          TELEKINESIS_IMMUNE_SPECIES.has(target.speciesId) ||
          ctx.getVolatile(event.targetSide, 'smack-down') !== undefined ||
          ctx.getVolatile(event.targetSide, 'ingrain') !== undefined
        ) {
          failMove(ctx);
          return;
        }
        const applied = ctx.setVolatile(event.targetSide, {
          id: 'telekinesis',
          handlerId: 'telekinesis',
          turnsRemaining: 3,
          sourceSide: ctx.side,
          sourceMoveId: 'telekinesis',
        });
        if (!applied) {
          failMove(ctx);
          return;
        }
        ctx.message(
          `${ctx.name(target)} was lifted into the air by telekinesis!`,
        );
      },
      'move-immunity': (ctx, event) => {
        // Target-side hook: the lifted target is immune to Ground moves.
        if (event.side !== event.current.targetSide) return;
        if (event.current.modifiers.type !== 'ground') return;
        if (ctx.getVolatile(ctx.side, 'telekinesis') === undefined) return;
        if (event.miss === true) return;
        event.immune = true;
      },
      'modify-accuracy': (ctx, event) => {
        // Target-side hook: non-OHKO moves cannot miss a telekinetic target.
        if (event.side !== event.current.targetSide) return;
        if (ctx.getVolatile(ctx.side, 'telekinesis') === undefined) return;
        if (OHKO_MOVE_IDS.has(event.move.id)) return;
        event.accuracy = 100;
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'teleport',
    hooks: {
      'move-effect': (ctx) => {
        if (!canSwitchOut(ctx, ctx.side)) {
          failMove(ctx);
          return;
        }
        ctx.requestSelfSwitch(ctx.side);
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'temper-flare',
    hooks: {
      'move-start': (ctx, event) => {
        // Showdown's basePowerCallback doubles after a failed move last turn.
        const user = ctx.active(ctx.side);
        event.modifiers.power = user.lastMoveFailed ? 150 : 75;
      },
      'move-effect': (ctx) => {
        ctx.dealMoveDamage();
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'tera-starstorm',
    hooks: {
      'move-effect': (ctx) => {
        // The Tera Type type swap and Terapagos-Stellar branch require the
        // Tera system (not part of this engine), so the base 120 BP Normal
        // special attack is the accepted reachable behavior.
        ctx.dealMoveDamage();
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'thief',
    hooks: {
      'move-effect': (ctx) => {
        ctx.dealMoveDamage();
        if (ctx.currentMove?.hitSubstitute === true) return;
        const targetSide = ctx.opponent(ctx.side);
        const user = ctx.active(ctx.side);
        const target = ctx.active(targetSide);
        if (!isUsable(ctx, ctx.side)) return;
        if (user.heldItemId !== null) return;
        if (target.heldItemId === null) return;
        if (!ctx.canTakeItem(targetSide, ctx.side)) return;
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
    handlerId: 'thousand-arrows',
    hooks: {
      'move-start': (_ctx, event) => {
        // Showdown's ignoreImmunity bypasses the type chart's Ground
        // immunity (Flying); modify-damage restores the other type factors
        // and move-effect knocks the target down.
        event.modifiers.ignoreTypeImmunity = true;
      },
      'move-immunity': (_ctx, event) => {
        // Current-move hook: clears ability and item immunity (Levitate,
        // Air Balloon) that the type-immune flag does not suppress.
        if (event.move.id !== 'thousand-arrows') return;
        if (event.miss === true) return;
        event.immune = false;
        event.silent = true;
      },
      'move-effect': (ctx, event) => {
        ctx.dealMoveDamage();
        if (!isUsable(ctx, event.targetSide)) return;
        if (ctx.currentMove?.hitSubstitute === true) return;
        const target = ctx.active(event.targetSide);
        const applied = ctx.setVolatile(event.targetSide, {
          id: 'smack-down',
          handlerId: 'smack-down',
          sourceSide: ctx.side,
          sourceMoveId: 'thousand-arrows',
        });
        if (applied) {
          ctx.message(`${ctx.name(target)} was knocked down!`);
        }
      },
      'modify-damage': (ctx, event) => {
        if (event.move.id !== 'thousand-arrows') return;
        if (!event.defender.types.includes('flying')) return;
        event.damage.typeEffectiveness = groundEffectivenessWithoutFlying(
          ctx,
          event.current.targetSide,
        );
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'thousand-waves',
    hooks: {
      'move-effect': (ctx, event) => {
        ctx.dealMoveDamage();
        if (!isUsable(ctx, event.targetSide)) return;
        const target = ctx.active(event.targetSide);
        if (target.volatiles.some((volatile) => volatile.traps === true)) {
          return;
        }
        const user = ctx.active(ctx.side);
        const applied = ctx.setVolatile(event.targetSide, {
          id: 'thousand-waves',
          sourceSide: ctx.side,
          sourceInstanceId: user.instanceId,
          sourceMoveId: 'thousand-waves',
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
    handlerId: 'throat-chop',
    hooks: {
      'move-effect': (ctx, event) => {
        ctx.dealMoveDamage();
        if (!isUsable(ctx, event.targetSide)) return;
        if (ctx.currentMove?.hitSubstitute === true) return;
        if (!ctx.trySecondary(100)) return;
        const target = ctx.active(event.targetSide);
        const applied = ctx.setVolatile(event.targetSide, {
          id: 'throat-chop',
          handlerId: 'throat-chop',
          turnsRemaining: 2,
          sourceSide: ctx.side,
          sourceMoveId: 'throat-chop',
        });
        if (applied) {
          ctx.message(`${ctx.name(target)}'s throat was chopped!`);
        }
      },
      'move-start': (ctx, event) => {
        if (event.move.id === 'throat-chop') {
          event.flags.hasSecondary = true;
        }
        if (event.flags.preventMove) return;
        if (!event.move.flags.includes('sound')) return;
        if (ctx.getVolatile(ctx.side, 'throat-chop') === undefined) return;
        const active = ctx.active(ctx.side);
        ctx.emit({
          kind: 'move-blocked',
          side: ctx.side,
          reason: 'throat-chop',
          moveId: event.move.id,
          message: `${ctx.name(active)} can't use sound-based moves because of Throat Chop!`,
        });
        event.flags.preventMove = true;
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'thunder-cage',
    hooks: {
      'move-effect': (ctx, event) => {
        ctx.dealMoveDamage();
        if (!isUsable(ctx, event.targetSide)) return;
        const target = ctx.active(event.targetSide);
        if (
          target.volatiles.some(
            (volatile) => volatile.id === 'partially-trapped',
          )
        ) {
          return;
        }
        const user = ctx.active(ctx.side);
        const applied = ctx.setVolatile(event.targetSide, {
          id: 'partially-trapped',
          handlerId: 'thunder-cage',
          turnsRemaining: 5 + ctx.rng.nextInt(2),
          sourceSide: ctx.side,
          sourceInstanceId: user.instanceId,
          sourceMoveId: 'thunder-cage',
          traps: true,
        });
        if (applied) {
          ctx.message(
            `${ctx.name(target)} was trapped in a cage of electricity!`,
          );
        }
      },
      'volatile-turn-end': (ctx, event) => {
        if (event.volatile.id !== 'partially-trapped') return;
        if (event.volatile.handlerId !== 'thunder-cage') return;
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
            `${ctx.name(active)} is hurt by Thunder Cage!`,
          );
        }
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'thunderclap',
    hooks: {
      'move-start': (ctx, event) => {
        if (!targetIsUsingDamagingMove(ctx, event.targetSide)) {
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
    handlerId: 'tidy-up',
    hooks: {
      'move-effect': (ctx) => {
        let cleaned = false;
        for (const side of ['player', 'opponent'] as const) {
          if (ctx.removeVolatile(side, 'substitute')) cleaned = true;
        }
        for (const side of ['player', 'opponent'] as const) {
          for (const hazard of GROUND_HAZARDS) {
            if (ctx.removeHazard(side, hazard)) cleaned = true;
          }
        }
        const user = ctx.active(ctx.side);
        const beforeAtk = user.statStages.atk;
        const beforeSpe = user.statStages.spe;
        ctx.changeStages(ctx.side, { atk: 1, spe: 1 }, {
          sourceSide: ctx.side,
        });
        const boosted =
          user.statStages.atk !== beforeAtk ||
          user.statStages.spe !== beforeSpe;
        if (cleaned) {
          ctx.message(`${ctx.name(user)} tidied up the battlefield!`);
        }
        if (!cleaned && !boosted) failMove(ctx);
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'topsy-turvy',
    hooks: {
      'move-effect': (ctx, event) => {
        const target = ctx.active(event.targetSide);
        let inverted = false;
        for (const stat of BATTLE_STAT_KEYS) {
          const stage = target.statStages[stat];
          if (stage === 0) continue;
          target.statStages[stat] = -stage;
          inverted = true;
        }
        if (!inverted) {
          failMove(ctx);
          return;
        }
        ctx.message(`${ctx.name(target)}'s stat changes were reversed!`);
      },
    },
  },
  {
    kind: 'move',
    handlerId: 'torment',
    hooks: {
      'move-effect': (ctx, event) => {
        const target = ctx.active(event.targetSide);
        if (ctx.getVolatile(event.targetSide, 'torment') !== undefined) {
          failMove(ctx);
          return;
        }
        const applied = ctx.setVolatile(event.targetSide, {
          id: 'torment',
          handlerId: 'torment',
          sourceSide: ctx.side,
          sourceMoveId: 'torment',
        });
        if (!applied) {
          failMove(ctx);
          return;
        }
        ctx.message(`${ctx.name(target)} was tormented!`);
      },
      'move-start': (ctx, event) => {
        if (event.flags.preventMove) return;
        if (ctx.getVolatile(ctx.side, 'torment') === undefined) return;
        const active = ctx.active(ctx.side);
        const lastMoveId = active.lastMoveId;
        if (lastMoveId === null || lastMoveId === 'struggle') return;
        if (event.move.id !== lastMoveId) return;
        // Locked multi-turn moves keep going despite Torment.
        if (active.lockedMove?.moveId === event.move.id) return;
        ctx.emit({
          kind: 'move-blocked',
          side: ctx.side,
          reason: 'torment',
          moveId: event.move.id,
          message: `${ctx.name(active)} can't use the same move twice in a row!`,
        });
        event.flags.preventMove = true;
      },
    },
  },
];
