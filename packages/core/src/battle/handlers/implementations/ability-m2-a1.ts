import type { MoveRecord } from '../../../content';
import { moveTargetsOpponentActive } from '../../move-utils';
import {
  BATTLE_STAT_KEYS,
  statStageMultiplier,
} from '../../stages';
import type { BattleSideId, Combatant } from '../../types';
import type { BattleHandlerContext } from '../context';
import type {
  AfterDamageHookEvent,
  ModifyDamageHookEvent,
  MoveStartHookEvent,
} from '../hooks';
import type { BattleHandlerImplementation } from '../registry';
import { applyBerryEatEffect } from './move-b';

/** M2-05/06/07 remaining ability handlers for batch ability-a1 (issue #107). */

const SELF_DESTRUCT_MOVE_IDS: ReadonlySet<string> = new Set([
  'explosion',
  'mind-blown',
  'misty-explosion',
  'self-destruct',
]);

/** Gen IX `onFoeTryMove` exceptions for moves whose target is `all`. */
const PRIORITY_BLOCK_ALL_TARGET_EXCEPTIONS: ReadonlySet<string> = new Set([
  'flower-shield',
  'perish-song',
  'rototiller',
]);

const BEST_STAT_ORDER = ['atk', 'def', 'spa', 'spd', 'spe'] as const;

/** Internal volatile used to remember a stat drop Defiant has not answered. */
const DEFIANT_PENDING_VOLATILE = 'defiant-pending';

function isUsable(combatant: Combatant): boolean {
  return !combatant.fainted && combatant.hp > 0;
}

function abilityHandlerId(
  context: BattleHandlerContext,
  side: BattleSideId,
): string | undefined {
  const active = context.active(side);
  return context.content.abilities[active.abilityId]?.handlerId;
}

function abilityTitle(
  context: BattleHandlerContext,
  side: BattleSideId,
): string {
  const active = context.active(side);
  return context.content.abilities[active.abilityId]?.name ?? active.abilityId;
}

function announce(
  context: BattleHandlerContext,
  side: BattleSideId = context.side,
): void {
  const active = context.active(side);
  context.activateAbility(
    side,
    `${context.name(active)}'s ${abilityTitle(context, side)}!`,
  );
}

/** True when either side's usable active Pokémon has this ability handler. */
function activeHasAbility(
  context: BattleHandlerContext,
  handlerId: string,
): boolean {
  for (const side of ['player', 'opponent'] as const) {
    if (!isUsable(context.active(side))) continue;
    if (abilityHandlerId(context, side) === handlerId) return true;
  }
  return false;
}

function moveMakesContact(
  source: Combatant,
  move: MoveRecord | undefined,
): boolean {
  if (move === undefined) return false;
  if (!move.flags.includes('contact')) return false;
  if (source.heldItemId === 'protective-pads') return false;
  return true;
}

function typeDisplay(type: string): string {
  return type.charAt(0).toUpperCase() + type.slice(1);
}

/**
 * True when a damaging move's final hit brought the user from above half HP
 * to at or below half HP. Multi-hit moves are judged on their whole move,
 * matching Showdown's after-move trigger.
 */
function crossedHalf(event: AfterDamageHookEvent): boolean {
  if (event.remainingHp <= 0) return false;
  if (event.remainingHp * 2 > event.maxHp) return false;
  const current = event.current;
  if (
    current !== undefined &&
    current.hitsPlanned > 1 &&
    current.hitIndex < current.hitsPlanned - 1
  ) {
    return false;
  }
  const priorDamage = current?.damageDealt ?? 0;
  const hpBefore = event.remainingHp + event.amount + priorDamage;
  return hpBefore * 2 > event.maxHp;
}

/**
 * Armor Tail, Dazzling, and Queenly Majesty block positive-priority moves
 * aimed at the holder (plus the oracle's `all`-target exceptions).
 */
function blocksPriorityMove(
  context: BattleHandlerContext,
  event: MoveStartHookEvent,
): boolean {
  if (context.side !== event.current.targetSide) return false;
  if (event.current.side === context.side) return false;
  const move = event.move;
  if (move.target === 'foe-side') return false;
  if (
    move.target === 'all' &&
    !PRIORITY_BLOCK_ALL_TARGET_EXCEPTIONS.has(move.id)
  ) {
    return false;
  }
  if (move.target !== 'all' && !moveTargetsOpponentActive(move)) return false;
  return Math.floor(event.modifiers.priority) > 0;
}

/** Applies an aura's power modifier once per damage calculation. */
function applyAuraBoost(
  event: ModifyDamageHookEvent,
  normalMultiplier: number,
  brokenMultiplier: number,
): void {
  if (event.damage.auraApplied) return;
  event.damage.auraApplied = true;
  const multiplier = event.flags.auraBroken
    ? brokenMultiplier
    : normalMultiplier;
  event.damage.power = Math.floor(event.damage.power * multiplier);
}

export const BATTLE_ABILITY_HANDLERS_M2_A1: readonly BattleHandlerImplementation[] = [
  {
    kind: 'ability',
    handlerId: 'aftermath',
    hooks: {
      'faint': (context) => {
        const current = context.currentMove;
        if (current === null) return;
        if (current.targetSide !== context.side) return;
        if (current.side === context.side) return;
        if (!current.hit) return;
        const sourceSide = current.side;
        const source = context.active(sourceSide);
        if (!isUsable(source)) return;
        if (!moveMakesContact(source, current.move)) return;
        if (activeHasAbility(context, 'damp')) return;
        context.applyDamage(
          sourceSide,
          Math.max(1, Math.floor(source.maxHp / 4)),
          { source: 'ability', sourceSide: context.side },
        );
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'air-lock',
    suppressesWeather: true,
    hooks: {
      'switch-in': (context) => announce(context),
    },
  },
  {
    kind: 'ability',
    handlerId: 'anger-point',
    hooks: {
      'after-damage': (context, event) => {
        if (event.source !== 'move' || event.amount <= 0) return;
        if (event.sourceSide === undefined || event.sourceSide === context.side) {
          return;
        }
        if (event.current?.critical !== true) return;
        announce(context);
        context.changeStages(context.side, { atk: 12 }, {
          sourceSide: context.side,
        });
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'anger-shell',
    hooks: {
      'after-damage': (context, event) => {
        if (event.source !== 'move' || event.amount <= 0) return;
        if (event.sourceSide === undefined || event.sourceSide === context.side) {
          return;
        }
        if (!crossedHalf(event)) return;
        announce(context);
        context.changeStages(
          context.side,
          { atk: 1, spa: 1, spe: 1, def: -1, spd: -1 },
          { sourceSide: context.side },
        );
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'arena-trap',
    hooks: {
      'check-trap': (context, event) => {
        if (context.side === event.side) return;
        if (!isUsable(context.active(context.side))) return;
        if (!isUsable(event.combatant)) return;
        if (!context.grounded(event.side)) return;
        event.trapped = true;
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'armor-tail',
    hooks: {
      'move-start': (context, event) => {
        if (event.flags.preventMove) return;
        if (!blocksPriorityMove(context, event)) return;
        event.modifiers.fail = true;
        event.modifiers.failMessage = `${context.name(context.active(context.side))}'s ${abilityTitle(context, context.side)}!`;
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'aura-break',
    hooks: {
      'switch-in': (context) => announce(context),
      'move-start': (_context, event) => {
        if (event.move.category === 'status') return;
        if (!moveTargetsOpponentActive(event.move)) return;
        event.flags.auraBroken = true;
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'bad-dreams',
    hooks: {
      'turn-end': (context) => {
        if (!isUsable(context.active(context.side))) return;
        const targetSide = context.opponent(context.side);
        const target = context.active(targetSide);
        if (!isUsable(target)) return;
        if (
          target.status !== 'slp' &&
          abilityHandlerId(context, targetSide) !== 'comatose'
        ) {
          return;
        }
        context.applyDamage(
          targetSide,
          Math.max(1, Math.floor(target.maxHp / 8)),
          { source: 'ability', sourceSide: context.side },
        );
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'ball-fetch',
    hooks: {
      'ball-fail': (context, event) => {
        const holder = context.active(context.side);
        if (!isUsable(holder)) return;
        if (holder.heldItemId !== null) return;
        if (holder.oncePerBattleAbilityIds.includes('ball-fetch')) return;
        holder.oncePerBattleAbilityIds.push('ball-fetch');
        holder.heldItemId = event.ballId;
        announce(context);
        context.message(
          `${context.name(holder)} picked up the ${event.ballName}!`,
        );
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'battle-armor',
    hooks: {
      'modify-crit': (context, event) => {
        if (context.side !== event.current.targetSide) return;
        event.blocked = true;
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'beads-of-ruin',
    hooks: {
      'switch-in': (context) => announce(context),
      'modify-damage': (context, event) => {
        if (context.side !== event.current.side) return;
        if (event.current.modifiers.category !== 'special') return;
        const defenderSide = event.current.targetSide;
        if (abilityHandlerId(context, defenderSide) === 'beads-of-ruin') {
          return;
        }
        event.damage.defense = Math.floor(event.damage.defense * 0.75);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'beast-boost',
    hooks: {
      'after-faint': (context, event) => {
        if (event.source !== 'move') return;
        const source = context.active(context.side);
        if (!isUsable(source)) return;
        let best: (typeof BEST_STAT_ORDER)[number] = 'atk';
        let bestValue = 0;
        for (const stat of BEST_STAT_ORDER) {
          if (source.stats[stat] > bestValue) {
            best = stat;
            bestValue = source.stats[stat];
          }
        }
        context.changeStages(context.side, { [best]: 1 }, {
          sourceSide: context.side,
        });
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'berserk',
    hooks: {
      'after-damage': (context, event) => {
        if (event.source !== 'move' || event.amount <= 0) return;
        if (event.sourceSide === undefined || event.sourceSide === context.side) {
          return;
        }
        if (!crossedHalf(event)) return;
        announce(context);
        context.changeStages(context.side, { spa: 1 }, {
          sourceSide: context.side,
        });
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'blaze',
    hooks: {
      'modify-damage': (context, event) => {
        if (context.side !== event.current.side) return;
        if (event.current.modifiers.type !== 'fire') return;
        if (event.attacker.hp * 3 > event.attacker.maxHp) return;
        event.damage.attack = Math.floor(event.damage.attack * 1.5);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'chilling-neigh',
    hooks: {
      'after-faint': (context, event) => {
        if (event.source !== 'move') return;
        if (!isUsable(context.active(context.side))) return;
        context.changeStages(context.side, { atk: 1 }, {
          sourceSide: context.side,
        });
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'cloud-nine',
    suppressesWeather: true,
    hooks: {
      'switch-in': (context) => announce(context),
    },
  },
  {
    kind: 'ability',
    handlerId: 'color-change',
    hooks: {
      'after-damage': (context, event) => {
        if (event.source !== 'move' || event.amount <= 0) return;
        if (event.sourceSide === context.side) return;
        const current = event.current;
        if (
          current !== undefined &&
          current.hitsPlanned > 1 &&
          current.hitIndex < current.hitsPlanned - 1
        ) {
          return;
        }
        const category = current?.modifiers.category ?? event.move?.category;
        if (category === 'status') return;
        const type = current?.modifiers.type ?? event.move?.type;
        if (type === undefined) return;
        const holder = context.active(context.side);
        if (!isUsable(holder)) return;
        if (holder.types.includes(type)) return;
        holder.types = [type];
        announce(context);
        context.message(
          `${context.name(holder)}'s type changed to ${typeDisplay(type)}!`,
        );
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'comatose',
    hooks: {
      'switch-in': (context) => announce(context),
      'check-status': (context, event) => {
        event.blocked = true;
        announce(context);
      },
      'check-volatile': (context, event) => {
        if (event.volatile.id !== 'yawn') return;
        event.blocked = true;
        announce(context);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'compound-eyes',
    hooks: {
      'modify-accuracy': (context, event) => {
        if (context.side !== event.current.side) return;
        event.accuracy *= 5325 / 4096;
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'contrary',
    hooks: {
      'stat-stage': (_context, event) => {
        for (const stat of BATTLE_STAT_KEYS) {
          const value = event.boosts[stat];
          if (value !== undefined) event.boosts[stat] = -value;
        }
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'corrosion',
    hooks: {
      'check-status-immunity': (_context, event) => {
        if (event.status !== 'psn' && event.status !== 'tox') return;
        event.ignored = true;
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'cud-chew',
    hooks: {
      'after-item-consumed': (context, event) => {
        if (!event.itemId.endsWith('-berry')) return;
        if (!isUsable(context.active(context.side))) return;
        context.setVolatile(context.side, {
          id: 'cud-chew',
          data: 2,
          // Cud Chew's counter is the clock; the berry id rides in sourceMoveId.
          sourceMoveId: event.itemId,
        });
      },
      'turn-end': (context) => {
        const volatile = context.getVolatile(context.side, 'cud-chew');
        if (volatile === undefined) return;
        const remaining = (volatile.data ?? 0) - 1;
        if (remaining > 0) {
          context.setVolatile(context.side, { ...volatile, data: remaining });
          return;
        }
        const itemId = volatile.sourceMoveId;
        context.removeVolatile(context.side, 'cud-chew');
        if (itemId === undefined) return;
        const holder = context.active(context.side);
        if (!isUsable(holder)) return;
        announce(context);
        const itemName = context.content.items[itemId]?.name ?? itemId;
        context.message(`${context.name(holder)} ate the ${itemName} again!`);
        applyBerryEatEffect(context, context.side, itemId);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'cursed-body',
    hooks: {
      'after-damage': (context, event) => {
        if (event.source !== 'move' || event.amount <= 0) return;
        const sourceSide = event.sourceSide;
        if (sourceSide === undefined || sourceSide === context.side) return;
        const source = context.active(sourceSide);
        if (!isUsable(source)) return;
        const move = event.move ?? event.current?.move;
        if (move === undefined) return;
        if (move.id === 'struggle' || move.flags.includes('futuremove')) return;
        const slot = source.moves.find((entry) => entry.moveId === move.id);
        if (slot === undefined || slot.pp <= 0) return;
        if (context.getVolatile(sourceSide, 'disable') !== undefined) return;
        if (context.rng.nextInt(100) >= 30) return;
        const applied = context.setVolatile(sourceSide, {
          id: 'disable',
          handlerId: 'disable',
          turnsRemaining: 4,
          sourceSide: context.side,
          sourceMoveId: move.id,
        });
        if (!applied) return;
        announce(context);
        context.message(
          `${context.name(source)}'s ${move.name} was disabled!`,
        );
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'damp',
    hooks: {
      'move-start': (context, event) => {
        if (event.flags.preventMove) return;
        if (!SELF_DESTRUCT_MOVE_IDS.has(event.move.id)) return;
        event.modifiers.fail = true;
        event.modifiers.failMessage = `${context.name(context.active(context.side))}'s ${abilityTitle(context, context.side)}!`;
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'dark-aura',
    hooks: {
      'switch-in': (context) => announce(context),
      'modify-damage': (_context, event) => {
        if (event.current.modifiers.category === 'status') return;
        if (event.current.modifiers.type !== 'dark') return;
        if (event.attacker === event.defender) return;
        applyAuraBoost(event, 5448 / 4096, 3072 / 4096);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'dauntless-shield',
    hooks: {
      'switch-in': (context) => {
        const active = context.active(context.side);
        if (active.oncePerBattleAbilityIds.includes('dauntless-shield')) {
          return;
        }
        active.oncePerBattleAbilityIds.push('dauntless-shield');
        announce(context);
        context.changeStages(context.side, { def: 1 }, {
          sourceSide: context.side,
        });
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'dazzling',
    hooks: {
      'move-start': (context, event) => {
        if (event.flags.preventMove) return;
        if (!blocksPriorityMove(context, event)) return;
        event.modifiers.fail = true;
        event.modifiers.failMessage = `${context.name(context.active(context.side))}'s ${abilityTitle(context, context.side)}!`;
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'defeatist',
    hooks: {
      'modify-damage': (context, event) => {
        if (context.side !== event.current.side) return;
        if (event.attacker.hp * 2 > event.attacker.maxHp) return;
        event.damage.attack = Math.floor(event.damage.attack * 0.5);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'defiant',
    hooks: {
      'stat-stage': (context, event) => {
        if (event.sourceSide === undefined || event.sourceSide === context.side) {
          return;
        }
        let lowered = false;
        for (const stat of BATTLE_STAT_KEYS) {
          const value = event.boosts[stat];
          if (value !== undefined && value < 0) {
            lowered = true;
            break;
          }
        }
        if (!lowered) return;
        context.setVolatile(context.side, {
          id: DEFIANT_PENDING_VOLATILE,
          sourceSide: event.sourceSide,
        });
      },
      'after-stat-stage': (context, event) => {
        if (event.delta >= 0) return;
        if (event.sourceSide === undefined || event.sourceSide === context.side) {
          return;
        }
        if (
          context.getVolatile(context.side, DEFIANT_PENDING_VOLATILE) ===
          undefined
        ) {
          return;
        }
        context.removeVolatile(context.side, DEFIANT_PENDING_VOLATILE);
        announce(context);
        context.changeStages(context.side, { atk: 2 }, {
          sourceSide: context.side,
        });
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'download',
    hooks: {
      'switch-in': (context) => {
        const target = context.active(context.opponent(context.side));
        const defense = Math.floor(
          target.stats.def * statStageMultiplier(target.statStages.def),
        );
        const specialDefense = Math.floor(
          target.stats.spd * statStageMultiplier(target.statStages.spd),
        );
        let stat: 'atk' | 'spa' | null = null;
        if (defense > 0 && defense >= specialDefense) stat = 'spa';
        else if (specialDefense > 0) stat = 'atk';
        if (stat === null) return;
        announce(context);
        context.changeStages(context.side, { [stat]: 1 }, {
          sourceSide: context.side,
        });
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'dragons-maw',
    hooks: {
      'modify-damage': (context, event) => {
        if (context.side !== event.current.side) return;
        if (event.current.modifiers.type !== 'dragon') return;
        event.damage.attack = Math.floor(event.damage.attack * 1.5);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'drizzle',
    hooks: {
      'switch-in': (context) => {
        announce(context);
        context.setWeather('rain');
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'drought',
    hooks: {
      'switch-in': (context) => {
        announce(context);
        context.setWeather('sun');
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'dry-skin',
    hooks: {
      'move-immunity': (context, event) => {
        if (context.side !== event.current.targetSide) return;
        if (event.current.side === context.side) return;
        if (event.current.modifiers.type !== 'water') return;
        event.immune = true;
        event.silent = true;
        announce(context);
        const active = context.active(context.side);
        context.applyHeal(
          context.side,
          Math.max(1, Math.floor(active.maxHp / 4)),
          { source: 'ability' },
        );
      },
      'modify-damage': (context, event) => {
        if (context.side !== event.current.targetSide) return;
        if (event.current.modifiers.category === 'status') return;
        if (event.current.modifiers.type !== 'fire') return;
        event.damage.power = Math.floor(event.damage.power * 1.25);
      },
      'turn-end': (context) => {
        const holder = context.active(context.side);
        if (!isUsable(holder)) return;
        const weather = context.effectiveWeather();
        if (weather === 'sun') {
          context.applyDamage(
            context.side,
            Math.max(1, Math.floor(holder.maxHp / 8)),
            { source: 'ability' },
          );
        } else if (weather === 'rain') {
          context.applyHeal(
            context.side,
            Math.max(1, Math.floor(holder.maxHp / 8)),
            { source: 'ability' },
          );
        }
      },
    },
  },
];
