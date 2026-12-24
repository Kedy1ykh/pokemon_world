import type { TypeId } from '../../../content';
import type {
  BallModifierHookEvent,
  BallThrowHookEvent,
} from '../hooks';
import type {
  BattleHandlerHooks,
  BattleHandlerImplementation,
} from '../registry';

/**
 * Slice ball handler implementations.
 *
 * Every ball handler declares the same `ballModifier` hook. The hook applies
 * the content's base multiplier or formula and the ball's Ultra Beast
 * modifier; a ball with a condition or formula supplies that rule here.
 * `resolveBallCatchModifier` only dispatches this hook, so no per-ball switch
 * lives in the catch rules. The authored `condition` text stays descriptive
 * and auditable in content data.
 */

interface BallFormulaResult {
  readonly multiplier: number;
  readonly catchRateAdjustment: number;
}

type BallFixedMultiplier = (
  event: BallModifierHookEvent,
  baseValue: number,
) => number;

type BallFormula = (event: BallModifierHookEvent) => BallFormulaResult;

interface BallDefinition {
  readonly handlerId: string;
  /** Conditional fixed-multiplier rule; defaults to the content base value. */
  readonly fixedMultiplier?: BallFixedMultiplier;
  /** Formula rule for a `formula` base multiplier. */
  readonly formula?: BallFormula;
  readonly hooks?: BattleHandlerHooks;
}

function isWaterOrBug(types: readonly TypeId[]): boolean {
  return types.includes('water') || types.includes('bug');
}

function isAsleepOrDrowsy(event: BallModifierHookEvent): boolean {
  const { target } = event;
  return (
    target.status === 'slp' ||
    target.abilityId === 'comatose' ||
    target.volatiles.some(
      (volatile) => volatile.id === 'drowsy' || volatile.id === 'yawn',
    )
  );
}

const beastBallThrow: NonNullable<BattleHandlerHooks['ball-throw']> = (
  context,
  event: BallThrowHookEvent,
) => {
  const species = context.content.species[event.target.speciesId];
  const name = context.name(event.target);
  context.message(
    species?.isUltraBeast === true
      ? `The Beast Ball resonates with ${name}!`
      : `The Beast Ball seems to have little effect on ${name}...`,
  );
};

const BALL_DEFINITIONS: readonly BallDefinition[] = [
  {
    handlerId: 'beast-ball',
    // The Beast Ball is 5× on Ultra Beasts and a 0.1× penalty otherwise.
    fixedMultiplier: (event, baseValue) =>
      event.species.isUltraBeast ? baseValue : 0.1,
    hooks: { 'ball-throw': beastBallThrow },
  },
  {
    handlerId: 'dive-ball',
    fixedMultiplier: (event, baseValue) =>
      event.context.inWater === true ? baseValue : 1,
  },
  {
    handlerId: 'dream-ball',
    fixedMultiplier: (event, baseValue) =>
      isAsleepOrDrowsy(event) ? baseValue : 1,
  },
  {
    handlerId: 'dusk-ball',
    fixedMultiplier: (event, baseValue) =>
      event.context.inCave === true ||
      event.context.isNight === true ||
      event.context.isDusk === true
        ? baseValue
        : 1,
  },
  {
    handlerId: 'fast-ball',
    fixedMultiplier: (event, baseValue) =>
      event.target.baseSpeed >= 100 ? baseValue : 1,
  },
  { handlerId: 'friend-ball' },
  { handlerId: 'great-ball' },
  { handlerId: 'heal-ball' },
  {
    handlerId: 'heavy-ball',
    formula: (event) => {
      const weight = event.target.weightKg;
      return {
        multiplier: 1,
        catchRateAdjustment:
          weight >= 300 ? 30 : weight >= 200 ? 20 : weight >= 100 ? 0 : -20,
      };
    },
  },
  {
    handlerId: 'level-ball',
    formula: (event) => {
      const playerLevel = event.player.level;
      const targetLevel = event.target.level;
      let multiplier = 1;
      if (Math.floor(playerLevel / 4) >= targetLevel) multiplier = 8;
      else if (Math.floor(playerLevel / 2) >= targetLevel) multiplier = 4;
      else if (playerLevel > targetLevel) multiplier = 2;
      return { multiplier, catchRateAdjustment: 0 };
    },
  },
  {
    handlerId: 'love-ball',
    fixedMultiplier: (event, baseValue) => {
      const { target, player } = event;
      return player.speciesId === target.speciesId &&
        player.gender !== 'genderless' &&
        target.gender !== 'genderless' &&
        player.gender !== target.gender
        ? baseValue
        : 1;
    },
  },
  {
    handlerId: 'lure-ball',
    fixedMultiplier: (event, baseValue) =>
      event.context.inWater === true ? baseValue : 1,
  },
  { handlerId: 'luxury-ball' },
  { handlerId: 'master-ball' },
  {
    handlerId: 'moon-ball',
    fixedMultiplier: (event, baseValue) =>
      event.targetEvolvesByMoonStone ? baseValue : 1,
  },
  {
    handlerId: 'nest-ball',
    formula: (event) => ({
      multiplier:
        event.target.level < 30 ? (41 - event.target.level) / 10 : 1,
      catchRateAdjustment: 0,
    }),
  },
  {
    handlerId: 'net-ball',
    fixedMultiplier: (event, baseValue) =>
      isWaterOrBug(event.target.types) ? baseValue : 1,
  },
  { handlerId: 'poke-ball' },
  { handlerId: 'premier-ball' },
  {
    handlerId: 'quick-ball',
    fixedMultiplier: (event, baseValue) =>
      event.turnsPassed === 0 ? baseValue : 1,
  },
  {
    handlerId: 'repeat-ball',
    fixedMultiplier: (event, baseValue) =>
      (event.context.pokedexCaughtSpeciesIds ?? []).includes(
        event.target.speciesId,
      )
        ? baseValue
        : 1,
  },
  {
    handlerId: 'timer-ball',
    formula: (event) => ({
      multiplier: Math.min(4, 1 + (event.turnsPassed * 1229) / 4096),
      catchRateAdjustment: 0,
    }),
  },
  { handlerId: 'ultra-ball' },
];

function resolveBallModifier(
  event: BallModifierHookEvent,
  definition: BallDefinition,
): void {
  const data = event.ball.ball;
  if (data === undefined) return;
  const resolution = event.resolution;
  resolution.guaranteed = false;
  resolution.multiplier = 1;
  resolution.catchRateAdjustment = 0;

  const base = data.baseMultiplier;
  if (base.kind === 'guaranteed') {
    resolution.guaranteed = true;
  } else if (base.kind === 'fixed') {
    resolution.multiplier =
      definition.fixedMultiplier?.(event, base.value) ?? base.value;
  } else {
    // A formula rule the handler does not know yet cannot invent a bonus.
    const formula = definition.formula?.(event);
    if (formula !== undefined) {
      resolution.multiplier = formula.multiplier;
      resolution.catchRateAdjustment = formula.catchRateAdjustment;
    }
  }

  if (event.species.isUltraBeast) {
    if (data.ultraBeastModifier.kind === 'guaranteed') {
      resolution.guaranteed = true;
    } else if (data.ultraBeastModifier.kind === 'fixed') {
      resolution.multiplier = data.ultraBeastModifier.value;
    }
  }
  if (resolution.guaranteed) {
    resolution.multiplier = 1;
    resolution.catchRateAdjustment = 0;
  }
}

function ballHandler(definition: BallDefinition): BattleHandlerImplementation {
  return {
    kind: 'item',
    handlerId: definition.handlerId,
    ballModifier: (event) => resolveBallModifier(event, definition),
    hooks: definition.hooks ?? {},
  };
}

export const BATTLE_BALL_HANDLERS: readonly BattleHandlerImplementation[] =
  BALL_DEFINITIONS.map(ballHandler);
