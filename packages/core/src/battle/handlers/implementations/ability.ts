import type { MoveRecord } from '../../../content';
import { moveTargetsOpponentActive } from '../../move-utils';
import { BATTLE_STAT_KEYS } from '../../stages';
import type {
  BattleSideId,
  BattleStatKey,
  Combatant,
} from '../../types';
import type { BattleHandlerContext } from '../context';
import type { BattleHandlerImplementation } from '../registry';

/**
 * Slice ability handler implementations. Behavior follows the frozen Gen IX
 * Showdown oracle for the #69 slice-reachable abilities. The engine dispatches
 * every handler by `(kind:'ability', handlerId)` at the #75 hook points; this
 * file only mutates the battle draft through the handler context.
 */

const OHKO_MOVE_IDS: ReadonlySet<string> = new Set([
  'fissure',
  'guillotine',
  'horn-drill',
  'sheer-cold',
]);

const MOVES_NORMALIZE_DOES_NOT_CHANGE: ReadonlySet<string> = new Set([
  'hidden-power',
  'judgment',
  'multi-attack',
  'natural-gift',
  'revelation-dance',
  'struggle',
  'techno-blast',
  'terrain-pulse',
  'weather-ball',
]);

const MOVES_PIXILATE_DOES_NOT_CHANGE: ReadonlySet<string> = new Set([
  'judgment',
  'multi-attack',
  'natural-gift',
  'revelation-dance',
  'techno-blast',
  'terrain-pulse',
  'weather-ball',
]);

const MOODY_STATS: readonly BattleStatKey[] = [
  'atk',
  'def',
  'spa',
  'spd',
  'spe',
];

const AROMA_VEIL_VOLATILES: ReadonlySet<string> = new Set([
  'attract',
  'disable',
  'encore',
  'healblock',
  'heal-block',
  'taunt',
  'torment',
]);

/** Internal marker used to stop a reflected move from bouncing twice. */
const MAGIC_BOUNCE_MARKER = 'magic-bounce-reflecting';

function abilityTitle(
  context: BattleHandlerContext,
  side: BattleSideId,
): string {
  const active = context.active(side);
  return context.content.abilities[active.abilityId]?.name ?? active.abilityId;
}

/** Emits the authored activation line naming the active ability. */
function announce(
  context: BattleHandlerContext,
  message?: string,
  side: BattleSideId = context.side,
): void {
  const active = context.active(side);
  context.activateAbility(
    side,
    message ?? `${context.name(active)}'s ${abilityTitle(context, side)}!`,
  );
}

function isUsable(combatant: Combatant): boolean {
  return !combatant.fainted && combatant.hp > 0;
}

function isAttacker(
  context: BattleHandlerContext,
  current: { readonly side: BattleSideId },
): boolean {
  return context.side === current.side;
}

function isDefender(
  context: BattleHandlerContext,
  current: { readonly targetSide: BattleSideId },
): boolean {
  return context.side === current.targetSide;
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

function isBerryItem(itemId: string): boolean {
  return itemId.endsWith('-berry');
}

function typeDisplay(type: string): string {
  return type.charAt(0).toUpperCase() + type.slice(1);
}

function sourceSideOf(
  context: BattleHandlerContext,
  sourceSide: BattleSideId | undefined,
): BattleSideId | undefined {
  if (sourceSide === undefined || sourceSide === context.side) {
    return undefined;
  }
  return sourceSide;
}

export const BATTLE_ABILITY_HANDLERS: readonly BattleHandlerImplementation[] = [
  {
    kind: 'ability',
    handlerId: 'adaptability',
    hooks: {
      'modify-damage': (context, event) => {
        if (!isAttacker(context, event.current)) return;
        if (event.move.id === 'struggle') return;
        if (event.attacker.types.includes(event.current.modifiers.type)) {
          event.damage.stab = 2;
        }
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'analytic',
    hooks: {
      'modify-damage': (context, event) => {
        if (!isAttacker(context, event.current)) return;
        const defenderSide = event.current.targetSide;
        const pending = context.state.pendingTurn;
        const defenderWillMove =
          pending?.actions.some(
            (action) =>
              action.side === defenderSide && action.choice.type === 'move',
          ) ?? false;
        if (!defenderWillMove) {
          event.damage.power = Math.floor((event.damage.power * 5325) / 4096);
        }
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'anticipation',
    hooks: {
      'switch-in': (context) => {
        const opponentSide = context.opponent(context.side);
        const opponent = context.active(opponentSide);
        for (const slot of opponent.moves) {
          const move = context.content.moves[slot.moveId];
          if (move === undefined) continue;
          if (move.category === 'status') continue;
          if (
            OHKO_MOVE_IDS.has(move.id) ||
            context.typeEffectiveness(move.type, context.side) > 1
          ) {
            announce(context);
            return;
          }
        }
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'aroma-veil',
    hooks: {
      'check-volatile': (context, event) => {
        if (!AROMA_VEIL_VOLATILES.has(event.volatile.id)) return;
        event.blocked = true;
        announce(context);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'big-pecks',
    hooks: {
      'stat-stage': (context, event) => {
        if (event.sourceSide === context.side) return;
        const defense = event.boosts.def;
        if (defense === undefined || defense >= 0) return;
        delete event.boosts.def;
        announce(context);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'bulletproof',
    hooks: {
      'move-immunity': (context, event) => {
        if (!isDefender(context, event.current)) return;
        if (!event.move.flags.includes('bullet')) return;
        event.immune = true;
        event.silent = false;
        event.message = `${context.name(context.active(context.side))}'s Bulletproof!`;
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'cheek-pouch',
    hooks: {
      'after-item-consumed': (context) => {
        const active = context.active(context.side);
        announce(context);
        context.applyHeal(
          context.side,
          Math.max(1, Math.floor(active.maxHp / 3)),
          { source: 'ability' },
        );
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'chlorophyll',
    hooks: {
      'modify-speed': (context, event) => {
        if (context.state.field.weather?.kind === 'sun') {
          event.speed *= 2;
        }
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'clear-body',
    hooks: {
      'stat-stage': (context, event) => {
        if (event.sourceSide === context.side) return;
        let blocked = false;
        for (const stat of BATTLE_STAT_KEYS) {
          const delta = event.boosts[stat];
          if (delta === undefined || delta >= 0) continue;
          delete event.boosts[stat];
          blocked = true;
        }
        if (blocked) announce(context);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'competitive',
    hooks: {
      'after-stat-stage': (context, event) => {
        if (event.delta >= 0) return;
        if (sourceSideOf(context, event.sourceSide) === undefined) return;
        announce(context);
        context.changeStages(context.side, { spa: 2 }, { sourceSide: context.side });
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'cotton-down',
    hooks: {
      'after-damage': (context, event) => {
        if (event.source !== 'move' || event.amount <= 0) return;
        const sourceSide = sourceSideOf(context, event.sourceSide);
        if (sourceSide === undefined) return;
        if (!isUsable(context.active(sourceSide))) return;
        announce(context);
        context.changeStages(sourceSide, { spe: -1 }, { sourceSide: context.side });
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'cute-charm',
    hooks: {
      'after-damage': (context, event) => {
        if (event.source !== 'move' || event.amount <= 0) return;
        const sourceSide = sourceSideOf(context, event.sourceSide);
        if (sourceSide === undefined) return;
        const source = context.active(sourceSide);
        if (!isUsable(source)) return;
        if (!moveMakesContact(source, event.move)) return;
        if (context.rng.nextInt(100) >= 30) return;
        const target = context.active(context.side);
        const oppositeGenders =
          (target.gender === 'male' && source.gender === 'female') ||
          (target.gender === 'female' && source.gender === 'male');
        if (!oppositeGenders) return;
        announce(context);
        const applied = context.setVolatile(sourceSide, {
          id: 'attract',
          // Reference to the move handler that owns the infatuation behavior
          // (implemented by the move-handler ticket); not an ability handler.
          handlerId: 'attract',
          sourceSide: context.side,
        });
        if (applied) {
          context.message(`${context.name(source)} fell in love!`);
        }
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'dancer',
    hooks: {
      'move-observed': (context, event) => {
        if (!event.move.flags.includes('dance')) return;
        announce(context);
        context.useMove(event.move.id);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'early-bird',
    hooks: {
      'after-status': (context, event) => {
        if (event.status !== 'slp') return;
        event.target.sleepTurns = Math.floor(event.target.sleepTurns / 2);
        announce(context);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'effect-spore',
    hooks: {
      'after-damage': (context, event) => {
        if (event.source !== 'move' || event.amount <= 0) return;
        const sourceSide = sourceSideOf(context, event.sourceSide);
        if (sourceSide === undefined) return;
        const source = context.active(sourceSide);
        if (!isUsable(source)) return;
        if (!moveMakesContact(source, event.move)) return;
        if (source.types.includes('grass')) return;
        if (source.abilityId === 'overcoat') return;
        const roll = context.rng.nextInt(100);
        if (roll >= 30) return;
        announce(context);
        const status = roll < 11 ? 'slp' : roll < 21 ? 'par' : 'psn';
        context.applyStatus(sourceSide, status, { sourceSide: context.side });
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'flame-body',
    hooks: {
      'after-damage': (context, event) => {
        if (event.source !== 'move' || event.amount <= 0) return;
        const sourceSide = sourceSideOf(context, event.sourceSide);
        if (sourceSide === undefined) return;
        const source = context.active(sourceSide);
        if (!isUsable(source)) return;
        if (!moveMakesContact(source, event.move)) return;
        if (context.rng.nextInt(100) >= 30) return;
        announce(context);
        context.applyStatus(sourceSide, 'brn', { sourceSide: context.side });
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'flower-veil',
    hooks: {
      'stat-stage': (context, event) => {
        if (event.sourceSide === context.side) return;
        if (!event.target.types.includes('grass')) return;
        let blocked = false;
        for (const stat of BATTLE_STAT_KEYS) {
          const value = event.boosts[stat];
          if (value === undefined || value >= 0) continue;
          delete event.boosts[stat];
          blocked = true;
        }
        if (blocked) announce(context);
      },
      'check-status': (context, event) => {
        if (event.sourceSide === context.side) return;
        if (!event.target.types.includes('grass')) return;
        event.blocked = true;
        announce(context);
      },
      'check-volatile': (context, event) => {
        if (event.volatile.id !== 'yawn') return;
        if (!event.target.types.includes('grass')) return;
        event.blocked = true;
        announce(context);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'fluffy',
    hooks: {
      'modify-damage': (context, event) => {
        if (!isDefender(context, event.current)) return;
        let modifier = 1;
        if (event.current.modifiers.type === 'fire') modifier *= 2;
        if (event.move.flags.includes('contact')) modifier *= 0.5;
        if (modifier !== 1) event.damage.finalMultiplier *= modifier;
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'forewarn',
    hooks: {
      'switch-in': (context) => {
        const opponent = context.active(context.opponent(context.side));
        let bestPower = 1;
        let candidates: MoveRecord[] = [];
        for (const slot of opponent.moves) {
          const move = context.content.moves[slot.moveId];
          if (move === undefined) continue;
          let power = move.basePower ?? 0;
          if (OHKO_MOVE_IDS.has(move.id)) power = 150;
          if (
            move.id === 'counter' ||
            move.id === 'metal-burst' ||
            move.id === 'mirror-coat'
          ) {
            power = 120;
          }
          if (power === 1) power = 80;
          if (power === 0 && move.category !== 'status') power = 80;
          if (power <= bestPower) {
            if (power < bestPower) continue;
            candidates.push(move);
            continue;
          }
          bestPower = power;
          candidates = [move];
        }
        if (candidates.length === 0) return;
        const chosen = candidates[context.rng.nextInt(candidates.length)]!;
        const active = context.active(context.side);
        announce(
          context,
          `${context.name(active)}'s Forewarn alerted it to ${chosen.name}!`,
        );
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'gale-wings',
    hooks: {
      'modify-priority': (_context, event) => {
        if (event.move.type !== 'flying') return;
        if (event.attacker.hp !== event.attacker.maxHp) return;
        event.priority += 1;
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'gluttony',
    hooks: {
      'switch-in': (context) => {
        context.setVolatile(context.side, { id: 'gluttony' });
      },
      'after-damage': (context, event) => {
        if (event.amount <= 0) return;
        context.setVolatile(context.side, { id: 'gluttony' });
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'guts',
    hooks: {
      'modify-damage': (context, event) => {
        if (!isAttacker(context, event.current)) return;
        if (event.attacker.status === null) return;
        if (event.current.modifiers.category === 'physical') {
          event.damage.attack = Math.floor(event.damage.attack * 1.5);
        }
        event.damage.burnApplies = false;
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'harvest',
    hooks: {
      'turn-end': (context) => {
        const active = context.active(context.side);
        if (!isUsable(active)) return;
        if (active.heldItemId !== null) return;
        const last = active.lastConsumedItemId;
        if (last === null || !isBerryItem(last)) return;
        const item = context.content.items[last];
        if (item === undefined) return;
        const sun = context.state.field.weather?.kind === 'sun';
        if (!sun && context.rng.nextInt(2) !== 0) return;
        active.heldItemId = last;
        active.lastConsumedItemId = null;
        active.lastConsumedItemTurn = null;
        announce(
          context,
          `${context.name(active)}'s Harvest restored its ${item.name}!`,
        );
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'huge-power',
    hooks: {
      'modify-damage': (context, event) => {
        if (!isAttacker(context, event.current)) return;
        if (event.current.modifiers.category !== 'physical') return;
        event.damage.attack = Math.floor(event.damage.attack * 2);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'hustle',
    hooks: {
      'modify-damage': (context, event) => {
        if (!isAttacker(context, event.current)) return;
        if (event.current.modifiers.category !== 'physical') return;
        event.damage.attack = Math.floor(event.damage.attack * 1.5);
      },
      'modify-accuracy': (context, event) => {
        if (!isAttacker(context, event.current)) return;
        if (event.move.category !== 'physical') return;
        event.accuracy *= 3277 / 4096;
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'illuminate',
    hooks: {
      'stat-stage': (context, event) => {
        if (event.sourceSide === context.side) return;
        const accuracy = event.boosts.accuracy;
        if (accuracy === undefined || accuracy >= 0) return;
        delete event.boosts.accuracy;
        announce(context);
      },
      'move-start': (context, event) => {
        if (!isAttacker(context, event.current)) return;
        event.modifiers.ignoreDefenderEvasion = true;
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'inner-focus',
    hooks: {
      'check-volatile': (context, event) => {
        if (event.volatile.id !== 'flinch') return;
        event.blocked = true;
        announce(context);
      },
      'stat-stage': (context, event) => {
        if (event.effectId !== 'intimidate') return;
        const attack = event.boosts.atk;
        if (attack === undefined || attack >= 0) return;
        delete event.boosts.atk;
        announce(context);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'insomnia',
    hooks: {
      'switch-in': (context) => {
        const active = context.active(context.side);
        if (active.status !== 'slp') return;
        announce(context);
        context.cureStatus(context.side);
      },
      'check-status': (context, event) => {
        if (event.status !== 'slp') return;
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
    handlerId: 'intimidate',
    hooks: {
      'switch-in': (context) => {
        announce(context);
        const targetSide = context.opponent(context.side);
        const target = context.active(targetSide);
        if (target.volatiles.some((volatile) => volatile.id === 'substitute')) {
          context.message(
            `${context.name(target)} is protected by its substitute!`,
          );
          return;
        }
        context.changeStages(
          targetSide,
          { atk: -1 },
          { sourceSide: context.side, effectId: 'intimidate' },
        );
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'keen-eye',
    hooks: {
      'stat-stage': (context, event) => {
        if (event.sourceSide === context.side) return;
        const accuracy = event.boosts.accuracy;
        if (accuracy === undefined || accuracy >= 0) return;
        delete event.boosts.accuracy;
        announce(context);
      },
      'move-start': (context, event) => {
        if (!isAttacker(context, event.current)) return;
        event.modifiers.ignoreDefenderEvasion = true;
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'klutz',
    hooks: {
      'check-item': (context, event) => {
        if (event.holderSide !== context.side) return;
        if (event.ignoreKlutz) return;
        event.suppressed = true;
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'lightning-rod',
    hooks: {
      'move-immunity': (context, event) => {
        if (!isDefender(context, event.current)) return;
        if (event.current.modifiers.type !== 'electric') return;
        event.immune = true;
        event.silent = true;
        announce(context);
        context.changeStages(context.side, { spa: 1 }, { sourceSide: context.side });
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'magic-bounce',
    hooks: {
      'move-immunity': (context, event) => {
        if (!isDefender(context, event.current)) return;
        if (!event.move.flags.includes('reflectable')) return;
        const attackerSide = event.current.side;
        const attacker = context.active(attackerSide);
        const defender = context.active(context.side);
        if (
          attacker.volatiles.some(
            (volatile) => volatile.id === MAGIC_BOUNCE_MARKER,
          ) ||
          defender.volatiles.some(
            (volatile) => volatile.id === MAGIC_BOUNCE_MARKER,
          )
        ) {
          return;
        }
        event.immune = true;
        event.silent = true;
        announce(context);
        attacker.volatiles.push({ id: MAGIC_BOUNCE_MARKER });
        defender.volatiles.push({ id: MAGIC_BOUNCE_MARKER });
        try {
          context.useMove(event.move.id);
        } finally {
          for (const combatant of [attacker, defender]) {
            const index = combatant.volatiles.findIndex(
              (volatile) => volatile.id === MAGIC_BOUNCE_MARKER,
            );
            if (index >= 0) combatant.volatiles.splice(index, 1);
          }
        }
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'mirror-armor',
    hooks: {
      'stat-stage': (context, event) => {
        const sourceSide = sourceSideOf(context, event.sourceSide);
        if (sourceSide === undefined) return;
        if (event.effectId === 'mirror-armor') return;
        const reflected: Partial<Record<BattleStatKey, number>> = {};
        for (const stat of BATTLE_STAT_KEYS) {
          const value = event.boosts[stat];
          if (value === undefined || value >= 0) continue;
          if (event.target.statStages[stat] === -6) continue;
          reflected[stat] = value;
          delete event.boosts[stat];
        }
        if (Object.keys(reflected).length === 0) return;
        announce(context);
        if (!isUsable(context.active(sourceSide))) return;
        context.changeStages(sourceSide, reflected, {
          sourceSide: context.side,
          effectId: 'mirror-armor',
        });
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'moody',
    hooks: {
      'turn-end': (context) => {
        const active = context.active(context.side);
        if (!isUsable(active)) return;
        const plusCandidates = MOODY_STATS.filter(
          (stat) => active.statStages[stat] < 6,
        );
        const plus =
          plusCandidates.length > 0
            ? plusCandidates[context.rng.nextInt(plusCandidates.length)]
            : undefined;
        const minusCandidates = MOODY_STATS.filter(
          (stat) => stat !== plus && active.statStages[stat] > -6,
        );
        const minus =
          minusCandidates.length > 0
            ? minusCandidates[context.rng.nextInt(minusCandidates.length)]
            : undefined;
        const boosts: Partial<Record<BattleStatKey, number>> = {};
        if (plus !== undefined) boosts[plus] = 2;
        if (minus !== undefined) boosts[minus] = -1;
        if (plus === undefined && minus === undefined) return;
        announce(context);
        context.changeStages(context.side, boosts, { sourceSide: context.side });
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'natural-cure',
    hooks: {
      'switch-out': (context) => {
        const active = context.active(context.side);
        if (active.status === null) return;
        announce(context);
        context.cureStatus(context.side, { silent: true });
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'normalize',
    hooks: {
      'move-start': (context, event) => {
        if (!isAttacker(context, event.current)) return;
        if (MOVES_NORMALIZE_DOES_NOT_CHANGE.has(event.move.id)) return;
        event.modifiers.type = 'normal';
      },
      'modify-damage': (context, event) => {
        if (!isAttacker(context, event.current)) return;
        if (MOVES_NORMALIZE_DOES_NOT_CHANGE.has(event.move.id)) return;
        event.damage.power = Math.floor((event.damage.power * 4915) / 4096);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'overgrow',
    hooks: {
      'modify-damage': (context, event) => {
        if (!isAttacker(context, event.current)) return;
        if (event.current.modifiers.type !== 'grass') return;
        if (event.attacker.hp * 3 > event.attacker.maxHp) return;
        event.damage.attack = Math.floor(event.damage.attack * 1.5);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'own-tempo',
    hooks: {
      'switch-in': (context) => {
        const active = context.active(context.side);
        if (!active.volatiles.some((volatile) => volatile.id === 'confusion')) {
          return;
        }
        announce(context);
        context.removeVolatile(context.side, 'confusion');
      },
      'check-volatile': (context, event) => {
        if (event.volatile.id !== 'confusion') return;
        event.blocked = true;
        announce(context);
      },
      'stat-stage': (context, event) => {
        if (event.effectId !== 'intimidate') return;
        const attack = event.boosts.atk;
        if (attack === undefined || attack >= 0) return;
        delete event.boosts.atk;
        announce(context);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'pickup',
    hooks: {
      'turn-end': (context) => {
        const active = context.active(context.side);
        if (!isUsable(active)) return;
        if (active.heldItemId !== null) return;
        const opponentSide = context.opponent(context.side);
        const opponent = context.active(opponentSide);
        if (!isUsable(opponent)) return;
        if (opponent.lastConsumedItemId === null) return;
        if (opponent.lastConsumedItemTurn !== context.state.turn) return;
        const itemId = opponent.lastConsumedItemId;
        const item = context.content.items[itemId];
        if (item === undefined) return;
        opponent.lastConsumedItemId = null;
        opponent.lastConsumedItemTurn = null;
        active.heldItemId = itemId;
        announce(
          context,
          `${context.name(active)}'s Pickup found the ${item.name}!`,
        );
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'pixilate',
    hooks: {
      'move-start': (context, event) => {
        if (!isAttacker(context, event.current)) return;
        if (event.current.modifiers.type !== 'normal') return;
        if (MOVES_PIXILATE_DOES_NOT_CHANGE.has(event.move.id)) return;
        event.modifiers.type = 'fairy';
      },
      'modify-damage': (context, event) => {
        if (!isAttacker(context, event.current)) return;
        if (event.move.type !== 'normal') return;
        if (event.current.modifiers.type !== 'fairy') return;
        if (MOVES_PIXILATE_DOES_NOT_CHANGE.has(event.move.id)) return;
        event.damage.power = Math.floor((event.damage.power * 4915) / 4096);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'pressure',
    hooks: {
      'switch-in': (context) => {
        announce(context);
      },
      'move-start': (context, event) => {
        if (!isDefender(context, event.current)) return;
        if (!moveTargetsOpponentActive(event.move)) return;
        event.modifiers.ppCost += 1;
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'protean',
    hooks: {
      'move-start': (context, event) => {
        if (!isAttacker(context, event.current)) return;
        if (event.move.flags.includes('futuremove')) return;
        const active = context.active(context.side);
        if (
          active.volatiles.some((volatile) => volatile.id === 'protean-used')
        ) {
          return;
        }
        const type = event.current.modifiers.type;
        if (active.types.length === 1 && active.types[0] === type) return;
        active.types = [type];
        context.setVolatile(context.side, { id: 'protean-used' });
        announce(context);
        context.message(
          `${context.name(active)}'s type changed to ${typeDisplay(type)}!`,
        );
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'regenerator',
    hooks: {
      'switch-out': (context) => {
        const active = context.active(context.side);
        if (active.hp <= 0 || active.hp >= active.maxHp) return;
        announce(context);
        context.applyHeal(
          context.side,
          Math.max(1, Math.floor(active.maxHp / 3)),
          { source: 'ability' },
        );
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'run-away',
    hooks: {
      'check-run': (context, event) => {
        event.success = true;
        announce(context);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'sand-rush',
    hooks: {
      'modify-speed': (context, event) => {
        if (context.state.field.weather?.kind === 'sandstorm') {
          event.speed *= 2;
        }
      },
      'before-damage': (context, event) => {
        if (event.source !== 'weather') return;
        if (context.state.field.weather?.kind !== 'sandstorm') return;
        event.amount = 0;
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'sap-sipper',
    hooks: {
      'move-immunity': (context, event) => {
        if (!isDefender(context, event.current)) return;
        if (event.current.modifiers.type !== 'grass') return;
        event.immune = true;
        event.silent = true;
        announce(context);
        context.changeStages(context.side, { atk: 1 }, { sourceSide: context.side });
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'scrappy',
    hooks: {
      'move-start': (context, event) => {
        if (!isAttacker(context, event.current)) return;
        const type = event.current.modifiers.type;
        if (type === 'normal' || type === 'fighting') {
          event.modifiers.ignoreTypeImmunity = true;
        }
      },
      'stat-stage': (context, event) => {
        if (event.effectId !== 'intimidate') return;
        const attack = event.boosts.atk;
        if (attack === undefined || attack >= 0) return;
        delete event.boosts.atk;
        announce(context);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'seed-sower',
    hooks: {
      'after-damage': (context, event) => {
        if (event.source !== 'move' || event.amount <= 0) return;
        announce(context);
        context.setTerrain('grassy');
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'serene-grace',
    hooks: {
      'modify-secondary-chance': (context, event) => {
        if (!isAttacker(context, event.current)) return;
        event.chance = Math.min(100, event.chance * 2);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'shed-skin',
    hooks: {
      'turn-end': (context) => {
        const active = context.active(context.side);
        if (active.status === null) return;
        if (context.rng.nextInt(100) >= 33) return;
        announce(context);
        context.cureStatus(context.side);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'sheer-force',
    hooks: {
      'move-start': (context, event) => {
        if (!isAttacker(context, event.current)) return;
        event.flags.suppressSecondary = true;
      },
      'modify-damage': (context, event) => {
        if (!isAttacker(context, event.current)) return;
        if (!event.flags.hasSecondary) return;
        event.damage.power = Math.floor((event.damage.power * 5325) / 4096);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'simple',
    hooks: {
      'stat-stage': (_context, event) => {
        for (const stat of BATTLE_STAT_KEYS) {
          const value = event.boosts[stat];
          if (value !== undefined) event.boosts[stat] = value * 2;
        }
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'skill-link',
    hooks: {
      'modify-multi-hit': (context, event) => {
        if (!isAttacker(context, event.current)) return;
        if (event.move.effect.kind !== 'multi-hit') return;
        event.hits = event.move.effect.max;
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'static',
    hooks: {
      'after-damage': (context, event) => {
        if (event.source !== 'move' || event.amount <= 0) return;
        const sourceSide = sourceSideOf(context, event.sourceSide);
        if (sourceSide === undefined) return;
        const source = context.active(sourceSide);
        if (!isUsable(source)) return;
        if (!moveMakesContact(source, event.move)) return;
        if (context.rng.nextInt(100) >= 30) return;
        announce(context);
        context.applyStatus(sourceSide, 'par', { sourceSide: context.side });
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'steadfast',
    hooks: {
      'flinch': (context) => {
        announce(context);
        context.changeStages(context.side, { spe: 1 }, { sourceSide: context.side });
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'sweet-veil',
    hooks: {
      'check-status': (context, event) => {
        if (event.status !== 'slp') return;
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
    handlerId: 'synchronize',
    hooks: {
      'after-status': (context, event) => {
        if (event.sourceSide === undefined || event.sourceSide === context.side) {
          return;
        }
        if (event.status === 'slp' || event.status === 'frz') return;
        announce(context);
        context.applyStatus(event.sourceSide, event.status, {
          sourceSide: context.side,
        });
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'tangled-feet',
    hooks: {
      'modify-accuracy': (context, event) => {
        if (!isDefender(context, event.current)) return;
        if (!moveTargetsOpponentActive(event.move)) return;
        const active = context.active(context.side);
        if (!active.volatiles.some((volatile) => volatile.id === 'confusion')) {
          return;
        }
        event.accuracy *= 0.5;
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'technician',
    hooks: {
      'modify-damage': (context, event) => {
        if (!isAttacker(context, event.current)) return;
        if (event.damage.power > 60) return;
        event.damage.power = Math.floor(event.damage.power * 1.5);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'thick-fat',
    hooks: {
      'modify-damage': (context, event) => {
        if (!isDefender(context, event.current)) return;
        const type = event.current.modifiers.type;
        if (type !== 'fire' && type !== 'ice') return;
        event.damage.attack = Math.floor(event.damage.attack * 0.5);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'triage',
    hooks: {
      'modify-priority': (_context, event) => {
        if (!event.move.flags.includes('heal')) return;
        event.priority += 3;
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'unaware',
    hooks: {
      'move-start': (context, event) => {
        if (isAttacker(context, event.current)) {
          event.modifiers.ignoreDefenderStages = true;
        } else if (isDefender(context, event.current)) {
          event.modifiers.ignoreAttackerStages = true;
        }
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'unburden',
    hooks: {
      'after-item-consumed': (context) => {
        if (
          context
            .active(context.side)
            .volatiles.some((volatile) => volatile.id === 'unburden')
        ) {
          return;
        }
        announce(context);
        context.setVolatile(context.side, { id: 'unburden' });
      },
      'modify-speed': (context, event) => {
        const active = context.active(context.side);
        if (active.heldItemId !== null) return;
        if (!active.volatiles.some((volatile) => volatile.id === 'unburden')) {
          return;
        }
        event.speed *= 2;
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'unnerve',
    hooks: {
      'switch-in': (context) => {
        announce(context);
      },
      'check-item': (context, event) => {
        if (event.holderSide === context.side) return;
        if (!isBerryItem(event.itemId)) return;
        event.suppressed = true;
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'vital-spirit',
    hooks: {
      'switch-in': (context) => {
        const active = context.active(context.side);
        if (active.status !== 'slp') return;
        announce(context);
        context.cureStatus(context.side);
      },
      'check-status': (context, event) => {
        if (event.status !== 'slp') return;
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
    handlerId: 'well-baked-body',
    hooks: {
      'move-immunity': (context, event) => {
        if (!isDefender(context, event.current)) return;
        if (event.current.modifiers.type !== 'fire') return;
        event.immune = true;
        event.silent = true;
        announce(context);
        context.changeStages(context.side, { def: 2 }, { sourceSide: context.side });
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'wonder-skin',
    hooks: {
      'modify-accuracy': (context, event) => {
        if (!isDefender(context, event.current)) return;
        if (!moveTargetsOpponentActive(event.move)) return;
        if (event.current.modifiers.category !== 'status') return;
        event.accuracy = 50;
      },
    },
  },
];
