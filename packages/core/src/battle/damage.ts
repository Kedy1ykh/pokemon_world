import type { TypeChart, TypeId } from '../content';
import type {
  BattleCategory,
  BattleScreen,
  BattleStatusId,
  BattleTerrain,
  BattleWeather,
  ScreenTurns,
} from './types';

export const CRITICAL_HIT_MULTIPLIER = 1.5;
export const STAB_MULTIPLIER = 1.5;
export const ADAPTABILITY_STAB_MULTIPLIER = 2;
export const DAMAGE_ROLL_MIN = 85;
export const DAMAGE_ROLL_MAX = 100;

/**
 * Gen IX type effectiveness for a single-type move against a defender's types.
 * Typeless moves (Struggle, confusion) skip this helper.
 */
export function typeEffectiveness(
  typeChart: TypeChart,
  moveType: TypeId,
  defenderTypes: readonly TypeId[],
  options: { readonly ignoreImmunity?: boolean } = {},
): number {
  let multiplier = 1;
  for (const defenderType of defenderTypes) {
    const row = typeChart[moveType];
    const value = row.multipliers[defenderType] ?? 1;
    if (value === 0 && options.ignoreImmunity === true) continue;
    multiplier *= value;
  }
  return multiplier;
}

export function stabMultiplier(
  moveType: TypeId,
  attackerTypes: readonly TypeId[],
): number {
  return attackerTypes.includes(moveType) ? STAB_MULTIPLIER : 1;
}

export function weatherDamageMultiplier(
  weather: BattleWeather | null,
  moveType: TypeId,
): number {
  if (weather === 'sun') {
    if (moveType === 'fire') return 1.5;
    if (moveType === 'water') return 0.5;
  }
  if (weather === 'rain') {
    if (moveType === 'water') return 1.5;
    if (moveType === 'fire') return 0.5;
  }
  return 1;
}

/**
 * Gen IX weather stat modifiers: snow raises Ice-type Defense by 50%, and
 * sandstorm raises Rock-type Sp. Def by 50%. Hail is not a weather.
 */
export function weatherDefenseMultiplier(
  weather: BattleWeather | null,
  category: BattleCategory,
  defenderTypes: readonly TypeId[],
): number {
  if (weather === 'snow' && category === 'physical' && defenderTypes.includes('ice')) {
    return 1.5;
  }
  if (
    weather === 'sandstorm' &&
    category === 'special' &&
    defenderTypes.includes('rock')
  ) {
    return 1.5;
  }
  return 1;
}

export function terrainDamageMultiplier(
  terrain: BattleTerrain | null,
  moveType: TypeId,
  attackerGrounded: boolean,
  defenderGrounded: boolean,
): number {
  if (terrain === 'electric' && moveType === 'electric' && attackerGrounded) {
    return 1.3;
  }
  if (terrain === 'grassy' && moveType === 'grass' && attackerGrounded) {
    return 1.3;
  }
  if (terrain === 'psychic' && moveType === 'psychic' && attackerGrounded) {
    return 1.3;
  }
  if (terrain === 'misty' && moveType === 'dragon' && defenderGrounded) {
    return 0.5;
  }
  return 1;
}

export function burnDamageMultiplier(
  category: BattleCategory,
  status: BattleStatusId | null,
): number {
  return status === 'brn' && category === 'physical' ? 0.5 : 1;
}

/**
 * Reflect, Light Screen, and Aurora Veil halve the matching category in a
 * single battle. Critical hits ignore screens. Gen IX Snow is not required
 * for an already-active Aurora Veil to keep reducing damage.
 */
export function screenDamageMultiplier(
  screens: ScreenTurns,
  category: BattleCategory,
  critical: boolean,
): number {
  if (critical) return 1;
  const activeScreens: readonly BattleScreen[] = ['reflect', 'light-screen', 'aurora-veil'];
  let multiplier = 1;
  for (const screen of activeScreens) {
    if (screens[screen] <= 0) continue;
    const applies =
      screen === 'reflect'
        ? category === 'physical'
        : screen === 'light-screen'
          ? category === 'special'
          : true;
    if (applies) multiplier *= 0.5;
  }
  return multiplier;
}

/** 1/24, 1/8, 1/2, or guaranteed; 0 means the hit is always critical. */
export function criticalHitThreshold(stage: number): number {
  if (stage >= 3) return 0;
  if (stage === 2) return 2;
  if (stage === 1) return 8;
  return 24;
}

export interface DamageFactors {
  level: number;
  power: number;
  attack: number;
  defense: number;
  critical: boolean;
  stab: number;
  typeEffectiveness: number;
  weather: number;
  terrain: number;
  randomPercent: number;
  burnApplies: boolean;
  screen: number;
  finalMultiplier: number;
}

/**
 * Gen IX damage formula with the accepted modifier ordering:
 * base -> weather -> critical -> 85-100% roll -> STAB -> type -> burn ->
 * screens -> final (ability/item) multiplier. Every step floors.
 */
export function calculateDamage(factors: DamageFactors): number {
  if (factors.typeEffectiveness === 0 || factors.power <= 0) return 0;
  if (factors.attack <= 0 || factors.defense <= 0) return 0;
  let damage =
    Math.floor(
      Math.floor(
        (Math.floor((2 * factors.level) / 5 + 2) *
          factors.power *
          factors.attack) /
          factors.defense,
      ) / 50,
    ) + 2;
  damage = Math.floor(damage * factors.weather);
  damage = Math.floor(damage * factors.terrain);
  if (factors.critical) {
    damage = Math.floor(damage * CRITICAL_HIT_MULTIPLIER);
  }
  damage = Math.floor((damage * factors.randomPercent) / 100);
  damage = Math.floor(damage * factors.stab);
  damage = Math.floor(damage * factors.typeEffectiveness);
  if (factors.burnApplies) damage = Math.floor(damage * 0.5);
  damage = Math.floor(damage * factors.screen);
  damage = Math.floor(damage * factors.finalMultiplier);
  return Math.max(1, damage);
}
