import type { MoveRecord, TypeId } from '../../../content';
import { formFactsForGender } from '../../forms';
import type { BattleSideId, Combatant } from '../../types';
import type { BattleHandlerContext } from '../context';
import type { MoveImmunityHookEvent } from '../hooks';
import type { BattleHandlerImplementation } from '../registry';
import { failMove } from './move-helpers';

/** M2-05/06/07 remaining move handlers for batch move-b3 (issue #104). */

const LOCK_ON_VOLATILE = 'lockon';
const MAGIC_BOUNCE_MARKER = 'magic-bounce-reflecting';
/** Slot conditions consumed on the next switch-in never expire on their own. */
const LUNAR_DANCE_TURNS = 9999;

/** Plates and the type each grants Judgment (Showdown item onPlate data). */
const PLATE_TYPES: Readonly<Record<string, TypeId>> = {
  'draco-plate': 'dragon',
  'dread-plate': 'dark',
  'earth-plate': 'ground',
  'fist-plate': 'fighting',
  'flame-plate': 'fire',
  'icicle-plate': 'ice',
  'insect-plate': 'bug',
  'iron-plate': 'steel',
  'meadow-plate': 'grass',
  'mind-plate': 'psychic',
  'pixie-plate': 'fairy',
  'sky-plate': 'flying',
  'splash-plate': 'water',
  'spooky-plate': 'ghost',
  'stone-plate': 'rock',
  'toxic-plate': 'poison',
  'zap-plate': 'electric',
};

function isUsable(ctx: BattleHandlerContext, side: BattleSideId): boolean {
  const combatant = ctx.active(side);
  return !combatant.fainted && combatant.hp > 0;
}

function hasUsableBench(
  ctx: BattleHandlerContext,
  side: BattleSideId,
): boolean {
  const sideState = ctx.state[side];
  return sideState.party.some(
    (member, index) =>
      index !== sideState.activeIndex && !member.fainted && member.hp > 0,
  );
}

/** Contact semantics shared by King's Shield's counter-attack. */
function moveMakesContact(
  ctx: BattleHandlerContext,
  attackerSide: BattleSideId,
  move: MoveRecord | undefined,
): boolean {
  if (move === undefined || !move.flags.includes('contact')) return false;
  const attacker = ctx.active(attackerSide);
  if (attacker.heldItemId === 'protective-pads') return false;
  if (
    attacker.heldItemId === 'punching-glove' &&
    move.flags.includes('punch')
  ) {
    return false;
  }
  return attacker.abilityId !== 'long-reach';
}

function restoreFormTypes(ctx: BattleHandlerContext): void {
  const active = ctx.active(ctx.side);
  const form = ctx.content.forms[active.formKey];
  if (form === undefined) return;
  active.types = formFactsForGender(form, active.gender).types;
}

/** True when held items currently have no effect for the given side. */
function itemIsIgnored(ctx: BattleHandlerContext, side: BattleSideId): boolean {
  const active = ctx.active(side);
  if (active.heldItemId === null) return true;
  if (
    ctx.state.field.fieldEffects.some((effect) => effect.id === 'magic-room')
  ) {
    return true;
  }
  const ability = ctx.content.abilities[active.abilityId];
  const abilitySuppressed =
    ctx.getVolatile(side, 'gastro-acid') !== undefined;
  return !abilitySuppressed && ability?.handlerId === 'klutz';
}

function startProtection(
  ctx: BattleHandlerContext,
  handlerId: string,
): boolean {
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
  return true;
}

/** Jungle Healing and Lunar Blessing: heal 25% and cure status. */
function healQuarterAndCure(ctx: BattleHandlerContext): void {
  if (!isUsable(ctx, ctx.side)) return;
  const target = ctx.active(ctx.side);
  const hadStatus = target.status !== null;
  const healed = ctx.applyHeal(
    ctx.side,
    Math.max(1, Math.floor(target.maxHp / 4)),
    { source: 'move' },
  );
  if (hadStatus) ctx.cureStatus(ctx.side);
  if (healed === 0 && !hadStatus) failMove(ctx);
}

function lockOnHandler(
  handlerId: 'lock-on' | 'mind-reader',
): BattleHandlerImplementation {
  return {
    kind: 'move',
    handlerId,
    hooks: {
      // Lock-On lets its user hit a target that went semi-invulnerable.
      'move-start': (ctx) => {
        if (ctx.currentMove === null) return;
        const targetSide = ctx.opponent(ctx.side);
        const locked = ctx.getVolatile(ctx.side, LOCK_ON_VOLATILE);
        if (locked?.sourceInstanceId === undefined) return;
        if (
          ctx.active(targetSide).instanceId !== locked.sourceInstanceId
        ) {
          return;
        }
        ctx.removeVolatile(targetSide, 'semi-invulnerable');
      },
      'move-effect': (ctx) => {
        if (ctx.getVolatile(ctx.side, LOCK_ON_VOLATILE) !== undefined) {
          failMove(ctx);
          return;
        }
        const targetSide = ctx.opponent(ctx.side);
        if (!isUsable(ctx, targetSide)) {
          failMove(ctx);
          return;
        }
        const target = ctx.active(targetSide);
        ctx.setVolatile(ctx.side, {
          id: LOCK_ON_VOLATILE,
          handlerId,
          turnsRemaining: 2,
          sourceSide: ctx.side,
          // The locked target instance; the volatile lives on the user.
          sourceInstanceId: target.instanceId,
          sourceMoveId: handlerId,
        });
        ctx.message(
          `${ctx.name(ctx.active(ctx.side))} took aim at ${ctx.name(target)}!`,
        );
      },
      'modify-accuracy': (ctx, event) => {
        if (ctx.currentMove === null || ctx.currentMove.side !== ctx.side) {
          return;
        }
        const locked = ctx.getVolatile(ctx.side, LOCK_ON_VOLATILE);
        if (locked?.sourceInstanceId === undefined) return;
        if (event.defender.instanceId !== locked.sourceInstanceId) return;
        event.accuracy = 100;
      },
    },
  };
}

function protectImmunity(
  ctx: BattleHandlerContext,
  event: MoveImmunityHookEvent,
): boolean {
  if (ctx.currentMove === null || ctx.currentMove.targetSide !== ctx.side) {
    return false;
  }
  if (event.miss === true || event.immune) return false;
  if (ctx.getVolatile(ctx.side, 'protect') === undefined) return false;
  if (!event.move.flags.includes('protect')) return false;
  event.miss = true;
  event.message = `${ctx.name(ctx.active(ctx.side))} protected itself!`;
  return true;
}

export const BATTLE_MOVE_HANDLERS_M2_B3: readonly BattleHandlerImplementation[] =
  [
    {
      kind: 'move',
      handlerId: 'ivy-cudgel',
      hooks: {
        'move-start': (ctx, event) => {
          const user = ctx.active(ctx.side);
          const speciesName =
            ctx.content.species[user.speciesId]?.name.toLowerCase() ?? '';
          const identity =
            `${user.speciesId} ${user.formKey} ${speciesName}`.toLowerCase();
          if (identity.includes('wellspring')) {
            event.modifiers.type = 'water';
          } else if (identity.includes('hearthflame')) {
            event.modifiers.type = 'fire';
          } else if (identity.includes('cornerstone')) {
            event.modifiers.type = 'rock';
          }
        },
        'move-effect': (ctx) => {
          ctx.dealMoveDamage();
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'jaw-lock',
      hooks: {
        'move-effect': (ctx) => {
          const userSide = ctx.side;
          const targetSide = ctx.opponent(userSide);
          const user = ctx.active(userSide);
          const target = ctx.active(targetSide);
          ctx.dealMoveDamage();
          if (!isUsable(ctx, targetSide)) return;
          // Both sides need to be trappable, and Ghost types are immune.
          if (
            user.types.includes('ghost') ||
            target.types.includes('ghost')
          ) {
            return;
          }
          if (
            ctx.getVolatile(userSide, 'trapped') !== undefined ||
            ctx.getVolatile(targetSide, 'trapped') !== undefined
          ) {
            return;
          }
          ctx.setVolatile(userSide, {
            id: 'trapped',
            handlerId: 'jaw-lock',
            traps: true,
            sourceSide: targetSide,
            sourceInstanceId: target.instanceId,
            sourceMoveId: 'jaw-lock',
          });
          ctx.setVolatile(targetSide, {
            id: 'trapped',
            handlerId: 'jaw-lock',
            traps: true,
            sourceSide: userSide,
            sourceInstanceId: user.instanceId,
            sourceMoveId: 'jaw-lock',
          });
          ctx.message(
            `${ctx.name(target)} was locked in a jaw grip with ${ctx.name(user)}!`,
          );
        },
        'switch-out': (ctx) => {
          if (ctx.getVolatile(ctx.side, 'trapped')?.handlerId !== 'jaw-lock') {
            return;
          }
          ctx.removeVolatile(ctx.opponent(ctx.side), 'trapped');
        },
        'faint': (ctx) => {
          if (ctx.getVolatile(ctx.side, 'trapped')?.handlerId !== 'jaw-lock') {
            return;
          }
          ctx.removeVolatile(ctx.opponent(ctx.side), 'trapped');
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'judgment',
      hooks: {
        'move-start': (ctx, event) => {
          if (itemIsIgnored(ctx, ctx.side)) return;
          const itemId = ctx.active(ctx.side).heldItemId;
          if (itemId === null) return;
          const type = PLATE_TYPES[itemId];
          if (type !== undefined) event.modifiers.type = type;
        },
        'move-effect': (ctx) => {
          ctx.dealMoveDamage();
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'jungle-healing',
      hooks: {
        'move-effect': (ctx) => {
          healQuarterAndCure(ctx);
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'kings-shield',
      hooks: {
        'move-effect': (ctx) => {
          startProtection(ctx, 'kings-shield');
        },
        'move-immunity': (ctx, event) => {
          if (!protectImmunity(ctx, event)) return;
          const attackerSide = ctx.currentMove!.side;
          if (!isUsable(ctx, attackerSide)) return;
          if (!moveMakesContact(ctx, attackerSide, event.move)) return;
          ctx.changeStages(
            attackerSide,
            { atk: -1 },
            { sourceSide: ctx.side, effectId: 'kings-shield' },
          );
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'lash-out',
      hooks: {
        'move-start': (ctx, event) => {
          if (!ctx.active(ctx.side).statsLoweredThisTurn) return;
          event.modifiers.power = (event.modifiers.power ?? 75) * 2;
        },
        'move-effect': (ctx) => {
          ctx.dealMoveDamage();
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'last-respects',
      hooks: {
        'move-start': (ctx, event) => {
          const fainted = ctx.state[ctx.side].party.filter(
            (member) => member.fainted,
          ).length;
          event.modifiers.power = 50 + 50 * fainted;
        },
        'move-effect': (ctx) => {
          ctx.dealMoveDamage();
        },
      },
    },
    lockOnHandler('lock-on'),
    {
      kind: 'move',
      handlerId: 'lucky-chant',
      hooks: {
        'move-effect': (ctx) => {
          if (
            ctx.state[ctx.side].effects.some(
              (effect) => effect.id === 'lucky-chant',
            )
          ) {
            failMove(ctx);
            return;
          }
          ctx.addSideEffect(ctx.side, {
            id: 'lucky-chant',
            handlerId: 'lucky-chant',
            turnsRemaining: 5,
            sourceSide: ctx.side,
          });
          ctx.message(
            `${ctx.side === 'player' ? 'Your team' : 'The opposing team'} became protected from critical hits!`,
          );
        },
        'modify-crit': (ctx, event) => {
          if (event.side !== ctx.side) return;
          event.blocked = true;
        },
        'side-effect-end': (ctx) => {
          ctx.message(
            `${ctx.side === 'player' ? 'Your team' : "The opposing team's"} Lucky Chant wore off!`,
          );
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'lunar-blessing',
      hooks: {
        'move-effect': (ctx) => {
          healQuarterAndCure(ctx);
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'lunar-dance',
      hooks: {
        'move-effect': (ctx) => {
          if (!hasUsableBench(ctx, ctx.side)) {
            failMove(ctx);
            return;
          }
          const user = ctx.active(ctx.side);
          // A slot condition is consumed by the next switch-in and never
          // naturally expires; replacing an older one matches Showdown.
          ctx.state[ctx.side].effects = ctx.state[ctx.side].effects.filter(
            (effect) => effect.id !== 'lunar-dance',
          );
          ctx.addSideEffect(ctx.side, {
            id: 'lunar-dance',
            handlerId: 'lunar-dance',
            turnsRemaining: LUNAR_DANCE_TURNS,
            sourceSide: ctx.side,
            sourceInstanceId: user.instanceId,
          });
          if (ctx.flags !== null) ctx.flags.selfDestruct = true;
          ctx.message(
            `${ctx.name(user)} sacrificed itself for its team!`,
          );
        },
        'switch-in': (ctx, event) => {
          const effect = ctx.state[ctx.side].effects.find(
            (entry) => entry.id === 'lunar-dance',
          );
          if (effect === undefined) return;
          const incoming = event.combatant;
          if (incoming.fainted) return;
          const needsRestore =
            incoming.hp < incoming.maxHp ||
            incoming.status !== null ||
            incoming.moves.some((slot) => slot.pp < slot.maxPp);
          if (!needsRestore) return;
          if (incoming.hp < incoming.maxHp) {
            ctx.applyHeal(ctx.side, incoming.maxHp, { source: 'move' });
          }
          if (incoming.status !== null) ctx.cureStatus(ctx.side);
          for (const slot of incoming.moves) slot.pp = slot.maxPp;
          ctx.removeSideEffect(ctx.side, 'lunar-dance');
          ctx.message(
            `${ctx.name(incoming)} was restored by Lunar Dance!`,
          );
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'magic-coat',
      hooks: {
        'move-effect': (ctx) => {
          if (ctx.getVolatile(ctx.side, 'magic-coat') !== undefined) {
            failMove(ctx);
            return;
          }
          ctx.setVolatile(ctx.side, {
            id: 'magic-coat',
            handlerId: 'magic-coat',
            turnsRemaining: 1,
            sourceSide: ctx.side,
            sourceMoveId: 'magic-coat',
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
          if (!event.move.flags.includes('reflectable')) return;
          if (ctx.getVolatile(ctx.side, 'magic-coat') === undefined) return;
          const attacker = ctx.active(ctx.currentMove.side);
          const defender = ctx.active(ctx.side);
          const alreadyBounced = (combatant: Combatant): boolean =>
            combatant.volatiles.some(
              (volatile) => volatile.id === MAGIC_BOUNCE_MARKER,
            );
          if (alreadyBounced(attacker) || alreadyBounced(defender)) return;
          event.immune = true;
          event.silent = true;
          ctx.message(
            `${ctx.name(defender)} bounced the ${event.move.name} back!`,
          );
          attacker.volatiles.push({ id: MAGIC_BOUNCE_MARKER });
          defender.volatiles.push({ id: MAGIC_BOUNCE_MARKER });
          try {
            ctx.useMove(event.move.id);
          } finally {
            for (const combatant of [attacker, defender]) {
              combatant.volatiles = combatant.volatiles.filter(
                (volatile) => volatile.id !== MAGIC_BOUNCE_MARKER,
              );
            }
          }
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'magic-powder',
      hooks: {
        'move-effect': (ctx) => {
          const targetSide = ctx.opponent(ctx.side);
          const target = ctx.active(targetSide);
          if (target.types.length === 1 && target.types[0] === 'psychic') {
            failMove(ctx);
            return;
          }
          target.types = ['psychic'];
          ctx.setVolatile(targetSide, {
            id: 'magic-powder',
            handlerId: 'magic-powder',
            sourceSide: ctx.side,
            sourceMoveId: 'magic-powder',
          });
          ctx.message(`${ctx.name(target)} was turned into a Psychic type!`);
        },
        'switch-out': (ctx) => {
          if (!ctx.removeVolatile(ctx.side, 'magic-powder')) return;
          restoreFormTypes(ctx);
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'magic-room',
      suppressesItems: true,
      hooks: {
        'move-effect': (ctx) => {
          ctx.state.field.fieldEffects = ctx.state.field.fieldEffects.filter(
            (effect) => effect.id !== 'magic-room',
          );
          ctx.state.field.fieldEffects.push({
            id: 'magic-room',
            handlerId: 'magic-room',
            turnsRemaining: 5,
            sourceSide: ctx.side,
          });
          ctx.message(
            'Magic Room created a bizarre area in which held items lose their effects!',
          );
        },
        'side-effect-end': (ctx, event) => {
          if (event.effectId !== 'magic-room') return;
          ctx.message(
            'The magic room disappeared and held items regained their effects!',
          );
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'magma-storm',
      hooks: {
        'move-effect': (ctx) => {
          const user = ctx.active(ctx.side);
          const targetSide = ctx.opponent(ctx.side);
          ctx.dealMoveDamage();
          if (!isUsable(ctx, targetSide)) return;
          if (ctx.currentMove?.hitSubstitute === true) return;
          if (ctx.getVolatile(targetSide, 'partially-trapped') !== undefined) {
            return;
          }
          const target = ctx.active(targetSide);
          ctx.setVolatile(targetSide, {
            id: 'partially-trapped',
            handlerId: 'magma-storm',
            turnsRemaining: 5 + ctx.rng.nextInt(2),
            sourceSide: ctx.side,
            sourceInstanceId: user.instanceId,
            sourceMoveId: 'magma-storm',
            traps: true,
          });
          ctx.message(`${ctx.name(target)} was trapped by Magma Storm!`);
        },
        'volatile-turn-end': (ctx, event) => {
          if (event.volatile.id !== 'partially-trapped') return;
          if (event.volatile.sourceSide === undefined) return;
          const source = ctx.active(event.volatile.sourceSide);
          if (
            event.volatile.sourceInstanceId !== undefined &&
            source.instanceId !== event.volatile.sourceInstanceId
          ) {
            ctx.removeVolatile(event.side, 'partially-trapped');
            return;
          }
          if (source.fainted || source.hp <= 0) {
            ctx.removeVolatile(event.side, 'partially-trapped');
            return;
          }
          const target = ctx.active(event.side);
          if (target.fainted || target.hp <= 0) return;
          const damaged = ctx.applyDamage(
            event.side,
            ctx.partialTrapDamage(event.side, event.volatile.sourceSide),
            {
              source: 'other',
              sourceSide: event.volatile.sourceSide,
              moveId: 'magma-storm',
            },
          );
          if (damaged > 0) {
            ctx.message(
              `${ctx.name(target)} is hurt by Magma Storm!`,
            );
          }
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'magnet-rise',
      hooks: {
        'move-effect': (ctx) => {
          const user = ctx.active(ctx.side);
          if (
            ctx.getVolatile(ctx.side, 'smack-down') !== undefined ||
            ctx.getVolatile(ctx.side, 'ingrain') !== undefined ||
            ctx.getVolatile(ctx.side, 'magnet-rise') !== undefined
          ) {
            failMove(ctx);
            return;
          }
          ctx.setVolatile(ctx.side, {
            id: 'magnet-rise',
            handlerId: 'magnet-rise',
            turnsRemaining: 5,
            sourceSide: ctx.side,
            sourceMoveId: 'magnet-rise',
          });
          ctx.message(
            `${ctx.name(user)} levitated with electromagnetism!`,
          );
        },
        'check-grounded': (ctx, event) => {
          if (ctx.getVolatile(ctx.side, 'magnet-rise') === undefined) return;
          event.grounded = false;
        },
        'move-immunity': (ctx, event) => {
          if (ctx.getVolatile(ctx.side, 'magnet-rise') === undefined) return;
          if (event.side !== event.current.targetSide) return;
          if (event.current.modifiers.type !== 'ground') return;
          // Smack Down and Thousand Arrows are the accepted exceptions.
          if (
            event.move.id === 'smack-down' ||
            event.move.id === 'thousand-arrows'
          ) {
            return;
          }
          event.immune = true;
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'make-it-rain',
      hooks: {
        'move-effect': (ctx) => {
          ctx.dealMoveDamage();
          ctx.changeStages(ctx.side, { spa: -1 }, { sourceSide: ctx.side });
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'matcha-gotcha',
      hooks: {
        'move-start': (_ctx, event) => {
          event.flags.hasSecondary = true;
        },
        'move-effect': (ctx) => {
          const result = ctx.dealMoveDamage();
          if (result.damage > 0 && isUsable(ctx, ctx.side)) {
            ctx.applyHeal(
              ctx.side,
              Math.max(1, Math.floor(result.damage / 2)),
              { source: 'drain', effectId: 'drain' },
            );
          }
          const targetSide = ctx.opponent(ctx.side);
          if (
            isUsable(ctx, targetSide) &&
            ctx.currentMove?.hitSubstitute !== true &&
            ctx.trySecondary(20)
          ) {
            ctx.applyStatus(targetSide, 'brn', {
              sourceSide: ctx.side,
              sourceMoveId: 'matcha-gotcha',
            });
          }
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'memento',
      hooks: {
        'move-effect': (ctx) => {
          ctx.changeStages(
            ctx.opponent(ctx.side),
            { atk: -2, spa: -2 },
            { sourceSide: ctx.side },
          );
          if (ctx.flags !== null) ctx.flags.selfDestruct = true;
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'metal-burst',
      hooks: {
        'move-start': (ctx, event) => {
          if (ctx.active(ctx.side).damageTakenThisTurn === null) {
            event.modifiers.fail = true;
          }
        },
        'move-effect': (ctx) => {
          const user = ctx.active(ctx.side);
          const taken = user.damageTakenThisTurn;
          if (taken === null) {
            failMove(ctx);
            return;
          }
          ctx.applyDamage(
            ctx.opponent(ctx.side),
            Math.max(1, Math.floor(taken.amount * 1.5)),
            {
              source: 'move',
              sourceSide: ctx.side,
              moveId: 'metal-burst',
            },
          );
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'meteor-assault',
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
            handlerId: 'meteor-assault',
            turnsRemaining: 2,
            sourceSide: ctx.side,
            sourceMoveId: 'meteor-assault',
          });
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'meteor-beam',
      hooks: {
        'move-start': (_ctx, event) => {
          if (event.flags.continued !== true) {
            event.flags.skipImmunity = true;
          }
        },
        'move-effect': (ctx) => {
          if (ctx.flags?.continued === true) {
            ctx.dealMoveDamage();
            return;
          }
          const user = ctx.active(ctx.side);
          ctx.changeStages(ctx.side, { spa: 1 }, { sourceSide: ctx.side });
          ctx.message(
            `${ctx.name(user)} is overflowing with space energy!`,
          );
          ctx.setMoveLock('meteor-beam', 1);
        },
      },
    },
    {
      kind: 'move',
      handlerId: 'metronome',
      hooks: {
        'move-effect': (ctx) => {
          const candidates = Object.values(ctx.content.moves)
            .filter((move) => move.flags.includes('metronome'))
            .map((move) => move.id)
            .sort();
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
      handlerId: 'mind-blown',
      hooks: {
        'move-effect': (ctx) => {
          ctx.dealMoveDamage();
        },
        'move-end': (ctx, event) => {
          if (event.move.id !== 'mind-blown') return;
          if (!isUsable(ctx, ctx.side)) return;
          const user = ctx.active(ctx.side);
          ctx.emit({
            kind: 'recoil',
            side: ctx.side,
            message: `${ctx.name(user)} was hurt by recoil!`,
          });
          ctx.applyDamage(ctx.side, Math.round(user.maxHp / 2), {
            source: 'recoil',
            sourceSide: ctx.opponent(ctx.side),
            moveId: 'mind-blown',
          });
        },
      },
    },
    lockOnHandler('mind-reader'),
  ];
