import type { BattleSideId, Combatant } from '../../types';
import type { BattleHandlerContext } from '../context';
import type { BattleHandlerImplementation } from '../registry';

/** M2-05/06/07 remaining ability handlers for batch ability-c1 (issue #109). */

const OHKO_MOVE_IDS: ReadonlySet<string> = new Set([
  'fissure',
  'guillotine',
  'horn-drill',
  'sheer-cold',
]);

const SLOW_START_VOLATILE = 'slow-start';
const SPEED_BOOST_VOLATILE = 'speed-boost';
const SUPREME_OVERLORD_VOLATILE = 'supreme-overlord';
const SUPREME_OVERLORD_POWER = [4096, 4506, 4915, 5325, 5734, 6144] as const;

function isUsable(combatant: Combatant): boolean {
  return !combatant.fainted && combatant.hp > 0;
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
  context.activateAbility(
    side,
    `${context.name(context.active(side))}'s ${abilityTitle(context, side)}!`,
  );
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

function activeHasVolatile(
  context: BattleHandlerContext,
  volatileId: string,
): boolean {
  return context.getVolatile(context.side, volatileId) !== undefined;
}

export const BATTLE_ABILITY_HANDLERS_M2_C1: readonly BattleHandlerImplementation[] = [
  {
    kind: 'ability',
    handlerId: 'sand-veil',
    hooks: {
      // Showdown's onImmunity('sandstorm'): no sandstorm residual damage.
      'before-damage': (context, event) => {
        if (event.source !== 'weather') return;
        if (context.effectiveWeather() !== 'sandstorm') return;
        event.amount = 0;
      },
      'modify-accuracy': (context, event) => {
        if (!isDefender(context, event.current)) return;
        if (context.effectiveWeather() !== 'sandstorm') return;
        event.accuracy *= 3277 / 4096;
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'screen-cleaner',
    hooks: {
      'switch-in': (context) => {
        const screens = ['reflect', 'light-screen', 'aurora-veil'] as const;
        const sides = [context.side, context.opponent(context.side)] as const;
        const hasScreen = sides.some((side) =>
          screens.some((screen) => context.state[side].screens[screen] > 0),
        );
        if (!hasScreen) return;
        announce(context);
        for (const side of sides) {
          for (const screen of screens) {
            context.removeScreen(side, screen);
          }
        }
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'shadow-shield',
    hooks: {
      'modify-damage': (context, event) => {
        if (!isDefender(context, event.current)) return;
        if (event.defender.hp < event.defender.maxHp) return;
        event.damage.finalMultiplier *= 0.5;
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'shadow-tag',
    hooks: {
      'check-trap': (context, event) => {
        if (context.side === event.side) return;
        if (!isUsable(context.active(context.side))) return;
        if (!isUsable(event.combatant)) return;
        // Ghost-types cannot be trapped; another Shadow Tag also escapes it.
        if (event.combatant.types.includes('ghost')) return;
        if (context.hasAbility(event.side, 'shadow-tag')) return;
        event.trapped = true;
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'sharpness',
    hooks: {
      'modify-damage': (context, event) => {
        if (!isAttacker(context, event.current)) return;
        if (!event.move.flags.includes('slicing')) return;
        event.damage.power = Math.floor(event.damage.power * 1.5);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'shell-armor',
    hooks: {
      'modify-crit': (context, event) => {
        if (!isDefender(context, event.current)) return;
        event.blocked = true;
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'shield-dust',
    hooks: {
      'block-secondary': (context, event) => {
        if (event.side !== context.side) return;
        // Showdown keeps only `self` secondaries (selfBoosts) past Shield Dust.
        if (event.secondary?.selfBoosts !== undefined) return;
        event.blocked = true;
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'slow-start',
    hooks: {
      'switch-in': (context) => {
        if (!isUsable(context.active(context.side))) return;
        announce(context);
        const existing = context.getVolatile(context.side, SLOW_START_VOLATILE);
        context.setVolatile(context.side, {
          id: SLOW_START_VOLATILE,
          data: existing?.data ?? 0,
          turnsRemaining: 5,
        });
      },
      'turn-end': (context) => {
        const active = context.active(context.side);
        if (!isUsable(active)) return;
        const volatile = context.getVolatile(context.side, SLOW_START_VOLATILE);
        if (volatile === undefined) return;
        // Showdown's activeTurns starts at 0: the first end of turn after the
        // combatant appears does not tick the counter, which then runs for
        // five more ends of turn.
        if ((volatile.data ?? 0) === 0) {
          context.setVolatile(context.side, { ...volatile, data: 1 });
          return;
        }
        const remaining = (volatile.turnsRemaining ?? 0) - 1;
        if (remaining <= 0) {
          context.removeVolatile(context.side, SLOW_START_VOLATILE);
          return;
        }
        context.setVolatile(context.side, {
          ...volatile,
          turnsRemaining: remaining,
        });
      },
      'modify-damage': (context, event) => {
        if (!isAttacker(context, event.current)) return;
        if (!activeHasVolatile(context, SLOW_START_VOLATILE)) return;
        if (event.current.modifiers.category !== 'physical') return;
        event.damage.attack = Math.floor(event.damage.attack * 0.5);
      },
      'modify-speed': (context, event) => {
        if (!activeHasVolatile(context, SLOW_START_VOLATILE)) return;
        event.speed *= 0.5;
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'slush-rush',
    hooks: {
      'modify-speed': (context, event) => {
        if (context.effectiveWeather() !== 'snow') return;
        event.speed *= 2;
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'sniper',
    hooks: {
      'modify-damage': (context, event) => {
        if (!isAttacker(context, event.current)) return;
        if (!event.critical) return;
        event.damage.finalMultiplier *= 1.5;
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'snow-cloak',
    hooks: {
      'modify-accuracy': (context, event) => {
        if (!isDefender(context, event.current)) return;
        if (context.effectiveWeather() !== 'snow') return;
        event.accuracy *= 3277 / 4096;
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'snow-warning',
    hooks: {
      'switch-in': (context) => {
        announce(context);
        context.setWeather('snow');
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'solar-power',
    hooks: {
      'modify-damage': (context, event) => {
        if (!isAttacker(context, event.current)) return;
        if (event.current.modifiers.category !== 'special') return;
        if (context.effectiveWeather() !== 'sun') return;
        event.damage.attack = Math.floor(event.damage.attack * 1.5);
      },
      'turn-end': (context) => {
        const active = context.active(context.side);
        if (!isUsable(active)) return;
        if (context.effectiveWeather() !== 'sun') return;
        context.applyDamage(
          context.side,
          Math.max(1, Math.floor(active.maxHp / 8)),
          { source: 'ability' },
        );
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'solid-rock',
    hooks: {
      'modify-damage': (context, event) => {
        if (!isDefender(context, event.current)) return;
        if (event.damage.typeEffectiveness <= 1) return;
        event.damage.finalMultiplier *= 0.75;
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'soul-heart',
    hooks: {
      'after-any-faint': (context) => {
        if (!isUsable(context.active(context.side))) return;
        announce(context);
        context.changeStages(context.side, { spa: 1 }, {
          sourceSide: context.side,
        });
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'soundproof',
    hooks: {
      'move-immunity': (context, event) => {
        if (!isDefender(context, event.current)) return;
        if (!event.move.flags.includes('sound')) return;
        event.immune = true;
        event.silent = false;
        event.message = `${context.name(context.active(context.side))}'s Soundproof!`;
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'speed-boost',
    hooks: {
      'switch-in': (context) => {
        if (!isUsable(context.active(context.side))) return;
        if (
          context.getVolatile(context.side, SPEED_BOOST_VOLATILE) !== undefined
        ) {
          return;
        }
        context.setVolatile(context.side, {
          id: SPEED_BOOST_VOLATILE,
          data: 0,
        });
      },
      'turn-end': (context) => {
        const active = context.active(context.side);
        if (!isUsable(active)) return;
        const marker = context.getVolatile(context.side, SPEED_BOOST_VOLATILE);
        if (marker === undefined) return;
        // Showdown only boosts once activeTurns > 0, so the first end of turn
        // after switching in arms the boost without applying it.
        if ((marker.data ?? 0) === 0) {
          context.setVolatile(context.side, { ...marker, data: 1 });
          return;
        }
        announce(context);
        context.changeStages(context.side, { spe: 1 }, {
          sourceSide: context.side,
        });
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'stakeout',
    hooks: {
      'modify-damage': (context, event) => {
        if (!isAttacker(context, event.current)) return;
        // Showdown checks !defender.activeTurns, which is true for a target
        // that just switched in (and on the battle's first turn).
        if (!event.defender.newlySwitched && context.state.turn !== 1) return;
        event.damage.attack = Math.floor(event.damage.attack * 2);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'stall',
    hooks: {
      'modify-priority': (_context, event) => {
        event.priority -= 0.1;
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'stalwart',
    hooks: {
      'move-start': (context, event) => {
        if (!isAttacker(context, event.current)) return;
        if (event.move.target === 'scripted') return;
        event.modifiers.tracksTarget = true;
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'stamina',
    hooks: {
      'after-damage': (context, event) => {
        if (event.source !== 'move' || event.amount <= 0) return;
        if (event.current === undefined) return;
        if (event.current.targetSide !== context.side) return;
        if (event.sourceSide === undefined || event.sourceSide === context.side) {
          return;
        }
        if (!isUsable(context.active(context.side))) return;
        announce(context);
        context.changeStages(context.side, { def: 1 }, {
          sourceSide: context.side,
        });
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'steam-engine',
    hooks: {
      'after-damage': (context, event) => {
        if (event.source !== 'move' || event.amount <= 0) return;
        if (event.current === undefined) return;
        if (event.current.targetSide !== context.side) return;
        if (event.sourceSide === undefined || event.sourceSide === context.side) {
          return;
        }
        const type =
          event.current.modifiers.type ?? event.move?.type;
        if (type !== 'water' && type !== 'fire') return;
        if (!isUsable(context.active(context.side))) return;
        announce(context);
        context.changeStages(context.side, { spe: 6 }, {
          sourceSide: context.side,
        });
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'steelworker',
    hooks: {
      'modify-damage': (context, event) => {
        if (!isAttacker(context, event.current)) return;
        if (event.current.modifiers.type !== 'steel') return;
        event.damage.attack = Math.floor(event.damage.attack * 1.5);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'steely-spirit',
    hooks: {
      'modify-damage': (context, event) => {
        if (!isAttacker(context, event.current)) return;
        if (event.current.modifiers.type !== 'steel') return;
        event.damage.power = Math.floor(event.damage.power * 1.5);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'stench',
    hooks: {
      // Showdown adds a 10% flinch secondary to every damaging move. The
      // declarative engine has no second secondary slot, so the added roll
      // happens at move-end through the normal secondary gates.
      'move-end': (context, event) => {
        if (!isAttacker(context, event.current)) return;
        if (event.move.category === 'status') return;
        if (event.flags.suppressSecondary) return;
        const current = event.current;
        if (!current.hit || current.hitSubstitute || current.damageDealt <= 0) {
          return;
        }
        if (
          event.move.effect.kind === 'secondary' &&
          event.move.effect.secondary.flinch === true
        ) {
          return;
        }
        const targetSide = current.targetSide;
        if (!isUsable(context.active(targetSide))) return;
        if (!context.trySecondary(10)) return;
        context.setVolatile(targetSide, {
          id: 'flinch',
          turnsRemaining: 1,
        });
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'sticky-hold',
    hooks: {
      'check-take-item': (context, event) => {
        if (event.holderSide !== context.side) return;
        const holder = context.active(context.side);
        if (!isUsable(holder)) return;
        if (event.itemId === 'sticky-barb') return;
        // Knock Off probes TakeItem with the holder as both sides; Showdown
        // still blocks it by move id.
        const sourceIsOther = event.sourceSide !== context.side;
        const knockOff = context.currentMove?.move.id === 'knock-off';
        if (!sourceIsOther && !knockOff) return;
        event.blocked = true;
        announce(context);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'storm-drain',
    hooks: {
      'move-immunity': (context, event) => {
        if (!isDefender(context, event.current)) return;
        if (event.current.side === context.side) return;
        if (event.current.modifiers.type !== 'water') return;
        event.immune = true;
        event.silent = true;
        announce(context);
        context.changeStages(context.side, { spa: 1 }, {
          sourceSide: context.side,
        });
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'strong-jaw',
    hooks: {
      'modify-damage': (context, event) => {
        if (!isAttacker(context, event.current)) return;
        if (!event.move.flags.includes('bite')) return;
        event.damage.power = Math.floor(event.damage.power * 1.5);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'sturdy',
    hooks: {
      'move-immunity': (context, event) => {
        if (!isDefender(context, event.current)) return;
        if (!OHKO_MOVE_IDS.has(event.move.id)) return;
        event.immune = true;
        event.silent = false;
        event.message = `${context.name(context.active(context.side))}'s Sturdy!`;
      },
      'before-damage': (context, event) => {
        if (event.source !== 'move') return;
        if (event.target.fainted) return;
        if (event.remainingHp !== event.maxHp) return;
        if (event.amount < event.remainingHp) return;
        context.activateAbility(
          context.side,
          `${context.name(event.target)}'s Sturdy!`,
        );
        event.preventFaint = true;
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'suction-cups',
    hooks: {
      'check-drag-out': (context, event) => {
        if (event.side !== context.side) return;
        if (!isUsable(context.active(context.side))) return;
        event.blocked = true;
        announce(context);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'super-luck',
    hooks: {
      'modify-crit': (context, event) => {
        if (!isAttacker(context, event.current)) return;
        event.critStage += 1;
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'supersweet-syrup',
    hooks: {
      'switch-in': (context) => {
        const active = context.active(context.side);
        if (active.oncePerBattleAbilityIds.includes('supersweet-syrup')) return;
        active.oncePerBattleAbilityIds.push('supersweet-syrup');
        announce(context);
        const targetSide = context.opponent(context.side);
        const target = context.active(targetSide);
        if (!isUsable(target)) return;
        if (target.volatiles.some((volatile) => volatile.id === 'substitute')) {
          context.message(
            `${context.name(target)} is protected by its substitute!`,
          );
          return;
        }
        context.changeStages(targetSide, { evasion: -1 }, {
          sourceSide: context.side,
        });
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'supreme-overlord',
    hooks: {
      'switch-in': (context) => {
        const sideState = context.state[context.side];
        const fallen = Math.min(
          5,
          sideState.party.filter((combatant) => combatant.fainted).length,
        );
        if (fallen <= 0) return;
        announce(context);
        context.setVolatile(context.side, {
          id: SUPREME_OVERLORD_VOLATILE,
          data: fallen,
        });
      },
      'modify-damage': (context, event) => {
        if (!isAttacker(context, event.current)) return;
        if (event.current.modifiers.category === 'status') return;
        const fallen =
          context.getVolatile(context.side, SUPREME_OVERLORD_VOLATILE)?.data ??
          0;
        if (fallen <= 0) return;
        const modifier =
          SUPREME_OVERLORD_POWER[fallen] ??
          SUPREME_OVERLORD_POWER[SUPREME_OVERLORD_POWER.length - 1]!;
        event.damage.power = Math.floor((event.damage.power * modifier) / 4096);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'surge-surfer',
    hooks: {
      'modify-speed': (context, event) => {
        if (context.state.field.terrain?.kind !== 'electric') return;
        event.speed *= 2;
      },
    },
  },
];
