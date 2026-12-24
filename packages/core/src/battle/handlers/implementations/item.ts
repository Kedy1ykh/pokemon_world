import type { BattleHandlerImplementation } from '../registry';
import type { BattleHandlerContext } from '../context';
import type { CheckItemUseHookEvent, UseItemHookEvent } from '../hooks';
import { BATTLE_STAT_KEYS } from '../../stages';
import type { BattleStatKey, BattleStatusId, Combatant } from '../../types';

/**
 * Slice item handler implementations.
 *
 * Ball catch modifiers are resolved by the #75 catch helpers from the ball
 * content data; each ball still owns a registered handler so its throw/catch/
 * fail hooks resolve through the engine instead of being reported as
 * unimplemented. Ordinary balls use the engine's canonical capture lines
 * (`A critical capture!`, `Gotcha! ...`, `Oh no! ...`); the Beast Ball adds
 * its required resonance and weak-reaction lines on throw.
 */
const BALL_HANDLER_IDS = [
  'beast-ball',
  'dive-ball',
  'dream-ball',
  'dusk-ball',
  'fast-ball',
  'friend-ball',
  'great-ball',
  'heal-ball',
  'heavy-ball',
  'level-ball',
  'love-ball',
  'lure-ball',
  'luxury-ball',
  'master-ball',
  'moon-ball',
  'nest-ball',
  'net-ball',
  'poke-ball',
  'premier-ball',
  'quick-ball',
  'repeat-ball',
  'timer-ball',
  'ultra-ball',
] as const;

const BEAST_BALL: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'beast-ball',
  hooks: {
    'ball-throw': (context, event) => {
      const species = context.content.species[event.target.speciesId];
      const name = context.name(event.target);
      context.message(
        species?.isUltraBeast === true
          ? `The Beast Ball resonates with ${name}!`
          : `The Beast Ball seems to have little effect on ${name}...`,
      );
    },
  },
};

function ordinaryBallHandler(
  handlerId: string,
): BattleHandlerImplementation {
  return { kind: 'item', handlerId, hooks: {} };
}

function byHandlerId(
  left: BattleHandlerImplementation,
  right: BattleHandlerImplementation,
): number {
  return left.handlerId < right.handlerId
    ? -1
    : left.handlerId > right.handlerId
      ? 1
      : 0;
}

const BALL_HANDLERS: readonly BattleHandlerImplementation[] =
  BALL_HANDLER_IDS.map((handlerId) =>
    handlerId === 'beast-ball'
      ? BEAST_BALL
      : ordinaryBallHandler(handlerId),
  );

/**
 * Miracle Seed's Showdown oracle modifier is chainModify([4915, 4096]),
 * which raises the power of Grass-type moves to ~1.2x. Only the attacker's
 * held item modifies the attack; a seed held by the defender does nothing.
 */
const MIRACLE_SEED_MULTIPLIER = 4915 / 4096;

const MIRACLE_SEED: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'miracle-seed',
  hooks: {
    'modify-damage': (context, event) => {
      if (event.side !== event.current.side) return;
      if (event.move.type !== 'grass') return;
      event.damage.finalMultiplier *= MIRACLE_SEED_MULTIPLIER;
      context.activateItem(
        context.side,
        'The Miracle Seed boosted the power of Grass-type moves!',
      );
    },
  },
};

/**
 * Silk Scarf's Showdown oracle modifier is chainModify([4915, 4096]), which
 * raises the power of Normal-type moves to ~1.2x for the holder's attacks.
 */
const SILK_SCARF_MULTIPLIER = 4915 / 4096;

const SILK_SCARF: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'silk-scarf',
  hooks: {
    'modify-damage': (context, event) => {
      if (event.side !== event.current.side) return;
      if (event.move.type !== 'normal') return;
      event.damage.finalMultiplier *= SILK_SCARF_MULTIPLIER;
      context.activateItem(
        context.side,
        'The Silk Scarf boosted the power of Normal-type moves!',
      );
    },
  },
};

/**
 * Oran Berry restores 10 HP the first time its holder falls to half HP or
 * less, then is consumed. The Gen IX trigger is checked after damage; a
 * fainted holder, a holder already above half HP, and a suppressed item do
 * not activate.
 */
const ORAN_BERRY: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'oran-berry',
  hooks: {
    'after-damage': (context, event) => {
      if (event.target.heldItemId !== 'oran-berry') return;
      if (event.target.hp <= 0) return;
      if (event.target.hp > Math.floor(event.maxHp / 2)) return;
      context.activateItem(
        context.side,
        `${context.name(event.target)}'s Oran Berry restored its health!`,
      );
      context.applyHeal(context.side, 10, { source: 'item' });
      context.consumeHeldItem(context.side);
    },
  },
};

type BagItemHookEvent = CheckItemUseHookEvent | UseItemHookEvent;

function bagItemTarget(
  context: BattleHandlerContext,
  event: BagItemHookEvent,
): Combatant {
  return context.combatant(context.side, event.targetPartyIndex);
}

/**
 * Gen IX medicine amounts. Potion restores 20 HP; Super Potion restores 60
 * HP from Generation VII onward (the pre-Gen-VII value was 50).
 */
const HEALING_ITEM_AMOUNTS: readonly (readonly [string, number])[] = [
  ['potion', 20],
  ['super-potion', 60],
];

function healingItemHandler(
  handlerId: string,
  amount: number,
): BattleHandlerImplementation {
  return {
    kind: 'item',
    handlerId,
    hooks: {
      'check-item-use': (context, event) => {
        const target = bagItemTarget(context, event);
        event.usable = target.hp > 0 && target.hp < target.maxHp;
      },
      'use-item': (context, event) => {
        const target = bagItemTarget(context, event);
        const healed = context.applyHeal(context.side, amount, {
          partyIndex: event.targetPartyIndex,
          source: 'item',
        });
        context.message(
          `${context.name(target)}'s HP was restored by ${healed} point${healed === 1 ? '' : 's'}.`,
        );
      },
    },
  };
}

interface StatusCureItem {
  readonly handlerId: string;
  readonly statuses: readonly BattleStatusId[];
}

const STATUS_CURE_ITEMS: readonly StatusCureItem[] = [
  { handlerId: 'antidote', statuses: ['psn', 'tox'] },
  { handlerId: 'awakening', statuses: ['slp'] },
  { handlerId: 'burn-heal', statuses: ['brn'] },
  { handlerId: 'ice-heal', statuses: ['frz'] },
  { handlerId: 'paralyze-heal', statuses: ['par'] },
];

function statusCureItemHandler(item: StatusCureItem): BattleHandlerImplementation {
  return {
    kind: 'item',
    handlerId: item.handlerId,
    hooks: {
      'check-item-use': (context, event) => {
        const target = bagItemTarget(context, event);
        event.usable =
          target.hp > 0 &&
          target.status !== null &&
          item.statuses.includes(target.status);
      },
      'use-item': (context, event) => {
        const target = bagItemTarget(context, event);
        if (target.status === null) return;
        const name = context.name(target);
        const message =
          target.status === 'brn'
            ? `${name}'s burn was cured!`
            : target.status === 'par'
              ? `${name} was cured of paralysis!`
              : target.status === 'psn' || target.status === 'tox'
                ? `${name} was cured of its poisoning!`
                : target.status === 'slp'
                  ? `${name} woke up!`
                  : `${name} thawed out!`;
        context.cureStatus(context.side, {
          partyIndex: event.targetPartyIndex,
          message,
        });
      },
    },
  };
}

interface StatBoostItem {
  readonly handlerId: string;
  readonly stat: BattleStatKey;
}

const STAT_BOOST_ITEMS: readonly StatBoostItem[] = [
  { handlerId: 'x-accuracy', stat: 'accuracy' },
  { handlerId: 'x-attack', stat: 'atk' },
  { handlerId: 'x-defense', stat: 'def' },
  { handlerId: 'x-sp-atk', stat: 'spa' },
  { handlerId: 'x-sp-def', stat: 'spd' },
  { handlerId: 'x-speed', stat: 'spe' },
];

function statBoostItemHandler(item: StatBoostItem): BattleHandlerImplementation {
  return {
    kind: 'item',
    handlerId: item.handlerId,
    hooks: {
      'check-item-use': (context, event) => {
        const target = bagItemTarget(context, event);
        event.usable = target.hp > 0 && target.statStages[item.stat] < 6;
      },
      'use-item': (context, event) => {
        const boosts: Partial<Record<BattleStatKey, number>> = {};
        boosts[item.stat] = 1;
        context.changeStages(context.side, boosts, {
          partyIndex: event.targetPartyIndex,
          sourceSide: context.side,
          effectId: item.handlerId,
        });
      },
    },
  };
}

/**
 * Dire Hit sharply raises the target's critical-hit ratio by two stages
 * (Gen III onward), exactly like Focus Energy. It does not stack with Focus
 * Energy or another Dire Hit, so both share the `focus-energy` volatile and
 * the effect clears when the target leaves the field.
 */
const DIRE_HIT: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'dire-hit',
  hooks: {
    'check-item-use': (context, event) => {
      const target = bagItemTarget(context, event);
      event.usable =
        target.hp > 0 &&
        !target.volatiles.some((volatile) => volatile.id === 'focus-energy');
    },
    'use-item': (context, event) => {
      const target = bagItemTarget(context, event);
      target.critStage += 2;
      if (
        !target.volatiles.some((volatile) => volatile.id === 'focus-energy')
      ) {
        target.volatiles.push({
          id: 'focus-energy',
          handlerId: 'focus-energy',
          sourceSide: context.side,
          sourceMoveId: 'dire-hit',
        });
      }
      context.message(`${context.name(target)} is getting pumped!`);
    },
  },
};

const GUARD_SPEC_EFFECT_ID = 'guard-spec';
const GUARD_SPEC_TURNS = 5;

/**
 * Guard Spec. protects the user's side from stat reductions caused by the
 * opponent for five turns. Drops caused by the side's own moves still apply.
 */
const GUARD_SPEC: BattleHandlerImplementation = {
  kind: 'item',
  handlerId: 'guard-spec',
  hooks: {
    'check-item-use': (context, event) => {
      event.usable = !context.state[context.side].effects.some(
        (effect) => effect.id === GUARD_SPEC_EFFECT_ID,
      );
    },
    'use-item': (context) => {
      context.addSideEffect(context.side, {
        id: GUARD_SPEC_EFFECT_ID,
        handlerId: 'guard-spec',
        handlerKind: 'item',
        turnsRemaining: GUARD_SPEC_TURNS,
        sourceSide: context.side,
      });
      context.message('The Guard Spec. protected the team from stat changes!');
    },
    'stat-stage': (context, event) => {
      if (event.sourceSide === undefined || event.sourceSide === event.side) {
        return;
      }
      let blocked = false;
      for (const stat of BATTLE_STAT_KEYS) {
        const value = event.boosts[stat];
        if (value !== undefined && value < 0) {
          delete event.boosts[stat];
          blocked = true;
        }
      }
      if (blocked) {
        context.message(
          `${context.name(event.target)}'s stats were not lowered!`,
        );
      }
    },
    'side-effect-end': (context, event) => {
      if (event.effectId !== GUARD_SPEC_EFFECT_ID) return;
      context.message('The Guard Spec. wore off!');
    },
  },
};

const BAG_ITEM_HANDLERS: readonly BattleHandlerImplementation[] = [
  ...HEALING_ITEM_AMOUNTS.map(([handlerId, amount]) =>
    healingItemHandler(handlerId, amount),
  ),
  ...STATUS_CURE_ITEMS.map(statusCureItemHandler),
  ...STAT_BOOST_ITEMS.map(statBoostItemHandler),
  DIRE_HIT,
  GUARD_SPEC,
];

export const BATTLE_ITEM_HANDLERS: readonly BattleHandlerImplementation[] = [
  ...BALL_HANDLERS,
  ...BAG_ITEM_HANDLERS,
  MIRACLE_SEED,
  ORAN_BERRY,
  SILK_SCARF,
].sort(byHandlerId);
