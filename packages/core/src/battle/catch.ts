import type {
  ItemRecord,
  SpeciesRecord,
  TypeId,
} from '../content';
import type { BattleRng } from './rng';
import type {
  BattleCatchContext,
  BattleStatusId,
  VolatileCondition,
} from './types';

export interface CatchTargetFacts {
  readonly instanceId: string;
  readonly speciesId: string;
  readonly formKey: string;
  readonly level: number;
  readonly currentHp: number;
  readonly maxHp: number;
  readonly status: BattleStatusId | null;
  readonly gender: 'male' | 'female' | 'genderless';
  readonly types: readonly TypeId[];
  readonly weightKg: number;
  readonly baseSpeed: number;
  readonly abilityId: string;
  readonly volatiles: readonly VolatileCondition[];
}

export interface CatchPlayerFacts {
  readonly speciesId: string;
  readonly gender: 'male' | 'female' | 'genderless';
  readonly level: number;
}

export interface CatchAttemptInput {
  readonly species: SpeciesRecord;
  readonly target: CatchTargetFacts;
  readonly player: CatchPlayerFacts;
  readonly ball: ItemRecord;
  readonly turnsPassed: number;
  readonly context: BattleCatchContext;
  readonly rng: BattleRng;
  readonly targetEvolvesByMoonStone: boolean;
}

export interface BallCatchResolution {
  readonly guaranteed: boolean;
  readonly multiplier: number;
  readonly catchRateAdjustment: number;
}

export interface CatchAttemptResult {
  readonly caught: boolean;
  readonly critical: boolean;
  readonly shakes: number;
  readonly checks: readonly boolean[];
  readonly catchRate: number;
  readonly shakeThreshold: number;
  readonly criticalThreshold: number;
  readonly ballMultiplier: number;
  readonly ballGuaranteed: boolean;
  readonly ballCatchRateAdjustment: number;
  readonly consumed: boolean;
}

export const CATCH_STATUS_MULTIPLIERS: Readonly<
  Record<BattleStatusId, number>
> = {
  brn: 1.5,
  par: 1.5,
  psn: 1.5,
  tox: 1.5,
  slp: 2.5,
  frz: 2.5,
};

/**
 * Gen IX critical-capture Pokédex multiplier. It depends only on the number
 * of species already registered as caught.
 */
export function pokedexCriticalModifier(caughtSpeciesCount: number): number {
  if (caughtSpeciesCount > 600) return 2.5;
  if (caughtSpeciesCount > 450) return 2;
  if (caughtSpeciesCount > 300) return 1.5;
  if (caughtSpeciesCount > 150) return 1;
  if (caughtSpeciesCount > 30) return 0.5;
  return 0;
}

function isWaterOrBug(types: readonly TypeId[]): boolean {
  return types.includes('water') || types.includes('bug');
}

function isAsleepOrDrowsy(target: CatchTargetFacts): boolean {
  return (
    target.status === 'slp' ||
    target.abilityId === 'comatose' ||
    target.volatiles.some(
      (volatile) => volatile.id === 'drowsy' || volatile.id === 'yawn',
    )
  );
}

function conditionalFixedMultiplier(
  handlerId: string,
  baseValue: number,
  input: CatchAttemptInput,
  caughtSpeciesIds: readonly string[],
): number {
  const { target, player, context } = input;
  switch (handlerId) {
    case 'net-ball':
      return isWaterOrBug(target.types) ? baseValue : 1;
    case 'dive-ball':
    case 'lure-ball':
      return context.inWater === true ? baseValue : 1;
    case 'repeat-ball':
      return caughtSpeciesIds.includes(target.speciesId) ? baseValue : 1;
    case 'quick-ball':
      return input.turnsPassed === 0 ? baseValue : 1;
    case 'fast-ball':
      return target.baseSpeed >= 100 ? baseValue : 1;
    case 'dusk-ball':
      return context.inCave === true ||
        context.isNight === true ||
        context.isDusk === true
        ? baseValue
        : 1;
    case 'love-ball':
      return player.speciesId === target.speciesId &&
        player.gender !== 'genderless' &&
        target.gender !== 'genderless' &&
        player.gender !== target.gender
        ? baseValue
        : 1;
    case 'moon-ball':
      return input.targetEvolvesByMoonStone ? baseValue : 1;
    case 'dream-ball':
      return isAsleepOrDrowsy(target) ? baseValue : 1;
    case 'beast-ball':
      return input.species.isUltraBeast ? baseValue : 0.1;
    default:
      return baseValue;
  }
}

/**
 * Resolves the ball's base multiplier, condition, Heavy Ball catch-rate
 * adjustment, and the Ultra Beast override from content data. All 23 ball
 * rows are accepted as injected content; ball-specific handler messages are
 * a separate handler concern.
 */
export function resolveBallCatchModifier(
  input: CatchAttemptInput,
): BallCatchResolution {
  const ball = input.ball;
  const data = ball.ball;
  if (data === undefined) {
    throw new Error(`Item "${ball.id}" is not a ball.`);
  }
  const handlerId = data.handlerId;
  const caughtSpeciesIds = input.context.pokedexCaughtSpeciesIds ?? [];

  if (data.baseMultiplier.kind === 'guaranteed') {
    return {
      guaranteed: true,
      multiplier: 1,
      catchRateAdjustment: 0,
    };
  }

  let multiplier = 1;
  let catchRateAdjustment = 0;
  const baseKind = data.baseMultiplier.kind;

  if (handlerId === 'heavy-ball') {
    const weight = input.target.weightKg;
    catchRateAdjustment =
      weight >= 300 ? 30 : weight >= 200 ? 20 : weight >= 100 ? 0 : -20;
    multiplier = 1;
  } else if (handlerId === 'timer-ball') {
    multiplier = Math.min(4, 1 + (input.turnsPassed * 1229) / 4096);
  } else if (handlerId === 'nest-ball') {
    multiplier =
      input.target.level < 30 ? (41 - input.target.level) / 10 : 1;
  } else if (handlerId === 'level-ball') {
    const playerLevel = input.player.level;
    const targetLevel = input.target.level;
    if (Math.floor(playerLevel / 4) >= targetLevel) multiplier = 8;
    else if (Math.floor(playerLevel / 2) >= targetLevel) multiplier = 4;
    else if (playerLevel > targetLevel) multiplier = 2;
    else multiplier = 1;
  } else if (baseKind === 'fixed') {
    multiplier = conditionalFixedMultiplier(
      handlerId,
      data.baseMultiplier.value,
      input,
      caughtSpeciesIds,
    );
  } else {
    // A formula rule the engine does not know yet cannot invent a bonus.
    multiplier = 1;
  }

  if (input.species.isUltraBeast) {
    const ultraBeastModifier = data.ultraBeastModifier;
    if (ultraBeastModifier.kind === 'guaranteed') {
      return {
        guaranteed: true,
        multiplier: 1,
        catchRateAdjustment,
      };
    }
    if (ultraBeastModifier.kind === 'fixed') {
      multiplier = ultraBeastModifier.value;
    }
  }

  return {
    guaranteed: false,
    multiplier,
    catchRateAdjustment,
  };
}

/**
 * Modified catch rate X in fixed-point arithmetic, capped to 255. The HP
 * factor uses the Gen IX 4096 scale; status uses its Gen IX multiplier
 * (1.5x or 2.5x).
 */
export function modifiedCatchRate(input: {
  catchRate: number;
  maxHp: number;
  currentHp: number;
  ballMultiplier: number;
  catchRateAdjustment: number;
  status: BattleStatusId | null;
}): number {
  const catchRate = Math.max(1, input.catchRate + input.catchRateAdjustment);
  const maxHp = Math.max(1, input.maxHp);
  const currentHp = Math.max(0, Math.min(maxHp, input.currentHp));
  const ballFixed = Math.round(input.ballMultiplier * 4096);
  const baseFixed = Math.floor(
    ((3 * maxHp - 2 * currentHp) * catchRate * ballFixed) / (3 * maxHp),
  );
  const statusMultiplier =
    input.status === null ? 1 : CATCH_STATUS_MULTIPLIERS[input.status];
  const statusFixed = Math.round(statusMultiplier * 4096);
  const withStatusFixed = Math.floor(
    (baseFixed * statusFixed) / (4096 * 4096),
  );
  return Math.min(255, withStatusFixed);
}

/** Gen IX shake threshold Y in the 0-65536 scale. */
export function shakeThreshold(catchRate: number): number {
  if (catchRate <= 0) return 0;
  if (catchRate >= 255) return 65536;
  return Math.floor(65536 / Math.pow(255 / catchRate, 3 / 16));
}

export function criticalCaptureThreshold(
  catchRate: number,
  pokedexCaughtSpeciesCount: number,
  catchingCharm: boolean,
): number {
  const p = pokedexCriticalModifier(pokedexCaughtSpeciesCount);
  const ch = catchingCharm ? 2 : 1;
  return Math.floor((Math.min(255, catchRate) * p * ch) / 6);
}

/**
 * Full Gen IX catch attempt. Guaranteed balls need no roll; otherwise the
 * critical-capture roll comes first, then the three accepted shake checks
 * (one check for a critical capture). Failed checks stop the sequence at the
 * first break. No pity or guaranteed-catch override exists beyond the formula
 * itself and a Master Ball's guaranteed modifier.
 */
export function resolveCatchAttempt(
  input: CatchAttemptInput,
): CatchAttemptResult {
  const ballResolution = resolveBallCatchModifier(input);
  const catchRate = ballResolution.guaranteed
    ? 255
    : modifiedCatchRate({
        catchRate: input.species.catchRate,
        maxHp: input.target.maxHp,
        currentHp: input.target.currentHp,
        ballMultiplier: ballResolution.multiplier,
        catchRateAdjustment: ballResolution.catchRateAdjustment,
        status: input.target.status,
      });

  if (ballResolution.guaranteed || catchRate >= 255) {
    return {
      caught: true,
      critical: false,
      shakes: 3,
      checks: [true, true, true],
      catchRate,
      shakeThreshold: 65536,
      criticalThreshold: 0,
      ballMultiplier: ballResolution.multiplier,
      ballGuaranteed: ballResolution.guaranteed,
      ballCatchRateAdjustment: ballResolution.catchRateAdjustment,
      consumed: true,
    };
  }

  const caughtSpeciesIds = input.context.pokedexCaughtSpeciesIds ?? [];
  const criticalThreshold = criticalCaptureThreshold(
    catchRate,
    caughtSpeciesIds.length,
    input.context.catchingCharm === true,
  );
  let critical = false;
  if (criticalThreshold > 0) {
    critical = input.rng.nextInt(256) < criticalThreshold;
  }

  const threshold = shakeThreshold(catchRate);
  const requiredChecks = critical ? 1 : 3;
  const checks: boolean[] = [];
  let shakes = 0;
  if (threshold > 0) {
    for (let index = 0; index < requiredChecks; index += 1) {
      const passed = input.rng.nextInt(65536) < threshold;
      checks.push(passed);
      if (!passed) break;
      shakes += 1;
    }
  }
  const caught = checks.length === requiredChecks && checks.every(Boolean);
  return {
    caught,
    critical,
    shakes,
    checks,
    catchRate,
    shakeThreshold: threshold,
    criticalThreshold,
    ballMultiplier: ballResolution.multiplier,
    ballGuaranteed: ballResolution.guaranteed,
    ballCatchRateAdjustment: ballResolution.catchRateAdjustment,
    consumed: true,
  };
}
