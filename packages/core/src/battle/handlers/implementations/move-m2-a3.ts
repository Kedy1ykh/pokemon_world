import { formFactsForGender } from '../../forms';
import { emptyStatStages } from '../../stages';
import type { BattleSideId } from '../../types';
import type { BattleHandlerContext } from '../context';
import type { BattleHandlerImplementation } from '../registry';
import { confuseTarget, failMove } from './move-helpers';

/** M2-05/06/07 remaining move handlers for batch move-a3 (issue #103). */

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
  const user = ctx.active(ctx.side);
  const form = ctx.content.forms[user.formKey];
  if (form === undefined) return;
  user.types = formFactsForGender(form, user.gender).types;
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

/**
 * Resolves a fixed number of hits for a bespoke multi-hit move, mirroring the
 * engine's declarative multi-hit loop (per-hit index, landed count, and the
 * multi-hit event). `onHit` runs after each hit; `hadSubstitute` records
 * whether this hit struck a Substitute (so secondaries can skip it).
 */
function performFixedHits(
  ctx: BattleHandlerContext,
  targetSide: BattleSideId,
  hits: number,
  onHit?: (hadSubstitute: boolean) => void,
): void {
  if (ctx.currentMove !== null) ctx.currentMove.hitsPlanned = hits;
  let landed = 0;
  for (let index = 0; index < hits; index += 1) {
    if (!isUsable(ctx, targetSide)) break;
    const hadSubstitute =
      ctx.getVolatile(targetSide, 'substitute') !== undefined;
    if (ctx.currentMove !== null) ctx.currentMove.hitIndex = index;
    const result = ctx.dealMoveDamage();
    if (result.damage > 0) landed += 1;
    if (
      ctx.currentMove !== null &&
      ctx.currentMove.hitSubstitute &&
      ctx.getVolatile(targetSide, 'substitute') === undefined
    ) {
      // A broken Substitute no longer shields the target from later hits of
      // this multi-hit move, including their secondary effects.
      ctx.currentMove.hitSubstitute = false;
    }
    if (isUsable(ctx, targetSide)) onHit?.(hadSubstitute);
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
}

export const BATTLE_MOVE_HANDLERS_M2_A3: readonly BattleHandlerImplementation[] =
  [
    {
      kind: 'move',
      handlerId: 'double-iron-bash',
      hooks: {
        'move-start': (_ctx, event) => {
          event.flags.hasSecondary = true;
        },
        'move-effect': (ctx, event) => {
          performFixedHits(ctx, event.targetSide, 2, (hadSubstitute) => {
            if (hadSubstitute) return;
            if (!ctx.trySecondary(30)) return;
            flinchTarget(ctx, event.targetSide, 'double-iron-bash');
          });
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'double-shock',
      hooks: {
        'move-start': (ctx, event) => {
          if (!ctx.active(ctx.side).types.includes('electric')) {
            event.modifiers.fail = true;
          }
        },
        'move-effect': (ctx) => {
          ctx.dealMoveDamage();
          const user = ctx.active(ctx.side);
          if (user.fainted || user.hp <= 0) return;
          if (!user.types.includes('electric')) return;
          user.types = user.types.filter((type) => type !== 'electric');
          ctx.setVolatile(ctx.side, {
            id: 'double-shock',
            handlerId: 'double-shock',
            sourceSide: ctx.side,
            sourceMoveId: 'double-shock',
          });
        },
        'switch-out': (ctx) => {
          restoreFormTypes(ctx);
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'draco-meteor',
      hooks: {
        'move-effect': (ctx) => {
          ctx.dealMoveDamage();
          if (!isUsable(ctx, ctx.side)) return;
          ctx.changeStages(ctx.side, { spa: -2 }, { sourceSide: ctx.side });
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'dragon-ascent',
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
      handlerId: 'dragon-darts',
      hooks: {
        'move-effect': (ctx, event) => {
          performFixedHits(ctx, event.targetSide, 2);
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'dragon-energy',
      hooks: {
        'move-start': (ctx, event) => {
          const user = ctx.active(ctx.side);
          const base = event.move.basePower ?? 150;
          event.modifiers.power = Math.max(
            1,
            Math.floor((base * user.hp) / user.maxHp),
          );
        },
        'move-effect': (ctx) => {
          ctx.dealMoveDamage();
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'dream-eater',
      hooks: {
        'move-effect': (ctx, event) => {
          const target = ctx.active(event.targetSide);
          // Comatose counts as asleep unless its ability is suppressed.
          const comatose =
            target.abilityId === 'comatose' &&
            !target.volatiles.some(
              (volatile) => volatile.id === 'gastro-acid',
            ) &&
            !(
              ctx.currentMove?.flags.suppressTargetAbility === true &&
              target.heldItemId !== 'ability-shield'
            );
          if (
            target.status !== 'slp' &&
            !comatose
          ) {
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
          const result = ctx.dealMoveDamage();
          if (result.damage > 0 && isUsable(ctx, ctx.side)) {
            ctx.applyHeal(
              ctx.side,
              Math.max(1, Math.floor(result.damage / 2)),
              { source: 'drain', effectId: 'drain' },
            );
          }
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'dynamic-punch',
      hooks: {
        'move-start': (_ctx, event) => {
          event.flags.hasSecondary = true;
        },
        'move-effect': (ctx, event) => {
          ctx.dealMoveDamage();
          if (!isUsable(ctx, event.targetSide)) return;
          if (ctx.currentMove?.hitSubstitute === true) return;
          if (!ctx.trySecondary(100)) return;
          confuseTarget(ctx, event.targetSide, {
            sourceMoveId: 'dynamic-punch',
          });
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'eerie-spell',
      hooks: {
        'move-start': (_ctx, event) => {
          event.flags.hasSecondary = true;
        },
        'move-effect': (ctx, event) => {
          ctx.dealMoveDamage();
          if (!isUsable(ctx, event.targetSide)) return;
          if (ctx.currentMove?.hitSubstitute === true) return;
          if (!ctx.trySecondary(100)) return;
          const target = ctx.active(event.targetSide);
          const lastMoveId = target.lastMoveId;
          if (lastMoveId === null) return;
          const slot = target.moves.find(
            (entry) => entry.moveId === lastMoveId,
          );
          if (slot === undefined || slot.pp <= 0) return;
          const deducted = Math.min(3, slot.pp);
          slot.pp -= deducted;
          ctx.emit({
            kind: 'pp-spent',
            side: event.targetSide,
            moveId: lastMoveId,
            pp: slot.pp,
            maxPp: slot.maxPp,
          });
          const moveName =
            ctx.content.moves[lastMoveId]?.name ?? lastMoveId;
          ctx.message(
            `${ctx.name(target)}'s ${moveName} lost ${deducted} PP!`,
          );
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'electrify',
      hooks: {
        'move-start': (_ctx, event) => {
          if (event.move.id === 'electrify' || event.move.id === 'struggle') {
            return;
          }
          event.modifiers.type = 'electric';
        },
        'move-effect': (ctx, event) => {
          const target = ctx.active(event.targetSide);
          // Showdown fails only when the target has no move queued and has
          // already been active for a full turn (activeTurns !== 0). The
          // first active turn is the switch-in turn or battle turn one.
          const firstActiveTurn =
            ctx.state.turn === 1 || target.newlySwitched;
          if (
            !targetWillMove(ctx, event.targetSide) &&
            !firstActiveTurn
          ) {
            failMove(ctx);
            return;
          }
          const applied = ctx.setVolatile(event.targetSide, {
            id: 'electrify',
            handlerId: 'electrify',
            turnsRemaining: 1,
            sourceSide: ctx.side,
            sourceMoveId: 'electrify',
          });
          if (!applied) {
            failMove(ctx);
            return;
          }
          ctx.message(`${ctx.name(target)} is electrified!`);
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'electro-drift',
      hooks: {
        'move-effect': (ctx, event) => {
          if (ctx.typeEffectiveness('electric', event.targetSide) > 1) {
            event.modifiers.power = Math.floor(
              ((event.modifiers.power ?? 100) * 5461) / 4096,
            );
          }
          ctx.dealMoveDamage();
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'electro-shot',
      hooks: {
        'move-start': (ctx, event) => {
          // Showdown marks Electro Shot hasSheerForceBoost, so Sheer Force
          // boosts its damage even though its rider is an onTryMove boost.
          event.flags.hasSecondary = true;
          if (
            event.flags.continued !== true &&
            ctx.effectiveWeather() !== 'rain'
          ) {
            event.flags.skipImmunity = true;
          }
        },
        'move-effect': (ctx) => {
          if (ctx.flags?.continued === true) {
            ctx.dealMoveDamage();
            return;
          }
          ctx.changeStages(ctx.side, { spa: 1 }, { sourceSide: ctx.side });
          if (ctx.effectiveWeather() === 'rain') {
            ctx.dealMoveDamage();
            return;
          }
          ctx.setMoveLock('electro-shot', 1);
          ctx.message(
            `${ctx.name(ctx.active(ctx.side))} absorbed electricity!`,
          );
        },
        'move-end': (ctx, event) => {
          if (event.move.id !== 'electro-shot') return;
          if (event.flags.continued) return;
          if (event.current.hit) return;
          if (!isUsable(ctx, ctx.side)) return;
          // Showdown boosts Special Attack in onTryMove, before accuracy and
          // immunity; a missed or blocked first turn still gets the boost.
          ctx.changeStages(ctx.side, { spa: 1 }, { sourceSide: ctx.side });
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'endure',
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
            id: 'endure',
            handlerId: 'endure',
            turnsRemaining: 1,
            sourceSide: ctx.side,
            sourceMoveId: 'endure',
          });
          ctx.setVolatile(ctx.side, {
            id: 'stall',
            handlerId: 'endure',
            turnsRemaining: 2,
            data: counter,
            sourceSide: ctx.side,
            sourceMoveId: 'endure',
          });
          ctx.message(`${ctx.name(ctx.active(ctx.side))} braced itself!`);
        },
        'before-damage': (ctx, event) => {
          if (event.source !== 'move') return;
          if (ctx.getVolatile(ctx.side, 'endure') === undefined) return;
          if (event.amount < event.remainingHp) return;
          event.preventFaint = true;
          ctx.message(`${ctx.name(event.target)} endured the hit!`);
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'eruption',
      hooks: {
        'move-start': (ctx, event) => {
          const user = ctx.active(ctx.side);
          const base = event.move.basePower ?? 150;
          event.modifiers.power = Math.max(
            1,
            Math.floor((base * user.hp) / user.maxHp),
          );
        },
        'move-effect': (ctx) => {
          ctx.dealMoveDamage();
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'expanding-force',
      hooks: {
        'move-start': (ctx, event) => {
          if (
            ctx.state.field.terrain?.kind === 'psychic' &&
            ctx.grounded(ctx.side)
          ) {
            event.modifiers.power = Math.floor(
              ((event.modifiers.power ?? 80) * 3) / 2,
            );
          }
        },
        'move-effect': (ctx) => {
          ctx.dealMoveDamage();
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'explosion',
      hooks: {
        'move-effect': (ctx) => {
          const user = ctx.active(ctx.side);
          const status = user.status;
          const statStages = { ...user.statStages };
          if (isUsable(ctx, ctx.side)) {
            ctx.applyDamage(ctx.side, user.hp, { source: 'other' });
          }
          // handleFaint clears status and stat stages immediately; Showdown
          // queues the faint, so this move still computes damage with the
          // user's original burn and stat stages.
          user.status = status;
          user.statStages = statStages;
          try {
            ctx.dealMoveDamage();
          } finally {
            user.status = null;
            user.statStages = emptyStatStages();
          }
        },
        'move-end': (ctx) => {
          if (!isUsable(ctx, ctx.side)) return;
          ctx.applyDamage(ctx.side, ctx.active(ctx.side).hp, {
            source: 'other',
          });
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'facade',
      hooks: {
        'move-start': (ctx, event) => {
          const user = ctx.active(ctx.side);
          if (user.status !== null && user.status !== 'slp') {
            event.modifiers.power = Math.floor(
              (event.modifiers.power ?? 70) * 2,
            );
          }
        },
        'modify-damage': (_ctx, event) => {
          if (event.current.move.id !== 'facade') return;
          // Facade ignores the burn Attack drop.
          event.damage.burnApplies = false;
        },
        'move-effect': (ctx) => {
          ctx.dealMoveDamage();
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'fairy-lock',
      hooks: {
        'move-effect': (ctx) => {
          if (ctx.state.field.fairyLockTurns > 0) {
            failMove(ctx);
            return;
          }
          ctx.state.field.fairyLockTurns = 2;
          ctx.message(
            'All Pokémon are prevented from switching out or fleeing!',
          );
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'false-swipe',
      hooks: {
        'move-effect': (ctx, event) => {
          // Transient volatile gives the target-side before-damage hook the
          // move's Showdown onDamage cap (target.hp - 1) without a shared
          // engine change; it is removed even if damage resolution throws.
          ctx.setVolatile(event.targetSide, {
            id: 'false-swipe',
            handlerId: 'false-swipe',
            turnsRemaining: 1,
            sourceSide: ctx.side,
            sourceMoveId: 'false-swipe',
          });
          try {
            ctx.dealMoveDamage();
          } finally {
            ctx.removeVolatile(event.targetSide, 'false-swipe');
          }
        },
        'before-damage': (ctx, event) => {
          if (event.source !== 'move') return;
          if (event.move?.id !== 'false-swipe') return;
          if (ctx.getVolatile(ctx.side, 'false-swipe') === undefined) return;
          if (event.amount < event.remainingHp) return;
          event.preventFaint = true;
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'fell-stinger',
      hooks: {
        'move-effect': (ctx, event) => {
          ctx.dealMoveDamage();
          const target = ctx.active(event.targetSide);
          if (!target.fainted && target.hp > 0) return;
          if (!isUsable(ctx, ctx.side)) return;
          ctx.changeStages(ctx.side, { atk: 3 }, { sourceSide: ctx.side });
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'fickle-beam',
      hooks: {
        'modify-damage': (ctx, event) => {
          if (event.current.move.id !== 'fickle-beam') return;
          if (ctx.rng.nextInt(10) >= 3) return;
          event.damage.power = Math.floor(event.damage.power * 2);
        },
        'move-effect': (ctx) => {
          ctx.dealMoveDamage();
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'fillet-away',
      hooks: {
        'move-effect': (ctx) => {
          const user = ctx.active(ctx.side);
          if (user.hp * 2 <= user.maxHp || user.maxHp === 1) {
            failMove(ctx);
            return;
          }
          const before = {
            atk: user.statStages.atk,
            spa: user.statStages.spa,
            spe: user.statStages.spe,
          };
          ctx.changeStages(
            ctx.side,
            { atk: 2, spa: 2, spe: 2 },
            { sourceSide: ctx.side },
          );
          if (
            user.statStages.atk === before.atk &&
            user.statStages.spa === before.spa &&
            user.statStages.spe === before.spe
          ) {
            failMove(ctx);
            return;
          }
          ctx.applyDamage(
            ctx.side,
            Math.max(1, Math.floor(user.maxHp / 2)),
            { source: 'other' },
          );
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'final-gambit',
      hooks: {
        'move-effect': (ctx, event) => {
          const user = ctx.active(ctx.side);
          const damage = user.hp;
          // Showdown's damageCallback faints the user before applying damage.
          if (isUsable(ctx, ctx.side)) {
            ctx.applyDamage(ctx.side, damage, { source: 'other' });
          }
          ctx.applyDamage(event.targetSide, damage, {
            source: 'move',
            sourceSide: ctx.side,
            moveId: 'final-gambit',
          });
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'fire-pledge',
      hooks: {
        'move-start': (_ctx, event) => {
          // The combined 150-power form only exists with an ally Pledge in
          // doubles; singles uses the standalone 80 power.
          event.modifiers.power = 80;
        },
        'move-effect': (ctx) => {
          ctx.dealMoveDamage();
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'fire-spin',
      hooks: {
        'move-effect': (ctx, event) => {
          ctx.dealMoveDamage();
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
          const applied = ctx.setVolatile(targetSide, {
            id: 'partially-trapped',
            handlerId: 'fire-spin',
            turnsRemaining: 5 + ctx.rng.nextInt(2),
            sourceSide: ctx.side,
            sourceInstanceId: user.instanceId,
            sourceMoveId: 'fire-spin',
            ...(target.types.includes('ghost') ? {} : { traps: true }),
          });
          if (!applied) return;
          ctx.message(
            `${ctx.name(target)} was trapped in the fiery vortex!`,
          );
        },
        'volatile-turn-end': (ctx, event) => {
          if (event.volatile.id !== 'partially-trapped') return;
          if (event.volatile.handlerId !== 'fire-spin') return;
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
            { source: 'other', sourceSide },
          );
          if (damaged > 0) {
            ctx.message(`${ctx.name(active)} is hurt by Fire Spin!`);
          }
        },
      },
    },
  ];
