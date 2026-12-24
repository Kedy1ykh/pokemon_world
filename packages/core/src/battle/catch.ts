import type {
  ItemRecord,
  SpeciesRecord,
  TypeId,
} from '../content';
import type { BattleHandlerRegistry } from './handlers/registry';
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
  guaranteed: boolean;
  multiplier: number;
  catchRateAdjustment: number;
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

/**
 * Resolves a ball's catch modifier through its registered handler. The
 * handler's declared `ballModifier` hook owns every conditional, formula, and
 * Ultra Beast rule, so catch resolution contains no per-ball ids. A missing
 * hook leaves the neutral 1× resolution; the handler gate rejects such a
 * stub for a ball the slice can reach.
 */
export function resolveBallCatchModifier(
  input: CatchAttemptInput,
  handlers: BattleHandlerRegistry,
): BallCatchResolution {
  const ball = input.ball;
  const data = ball.ball;
  if (data === undefined) {
    throw new Error(`Item "${ball.id}" is not a ball.`);
  }
  const resolution: BallCatchResolution = {
    guaranteed: false,
    multiplier: 1,
    catchRateAdjustment: 0,
  };
  const implementation = handlers.get('item', data.handlerId);
  implementation?.ballModifier?.({
    hook: 'ball-modifier',
    ball,
    species: input.species,
    target: input.target,
    player: input.player,
    turnsPassed: input.turnsPassed,
    context: input.context,
    targetEvolvesByMoonStone: input.targetEvolvesByMoonStone,
    resolution,
  });
  return resolution;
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
  handlers: BattleHandlerRegistry,
): CatchAttemptResult {
  const ballResolution = resolveBallCatchModifier(input, handlers);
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
