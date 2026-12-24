import type { BattleHandlerImplementation } from '../registry';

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

export const BATTLE_ITEM_HANDLERS: readonly BattleHandlerImplementation[] = [
  ...BALL_HANDLERS,
  MIRACLE_SEED,
  ORAN_BERRY,
  SILK_SCARF,
].sort(byHandlerId);
