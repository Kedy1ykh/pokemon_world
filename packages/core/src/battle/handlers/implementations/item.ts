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

export const BATTLE_ITEM_HANDLERS: readonly BattleHandlerImplementation[] = [
  ...BALL_HANDLERS,
  MIRACLE_SEED,
].sort(byHandlerId);
