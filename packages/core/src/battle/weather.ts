import type { TypeId } from '../content';
import type { BattleWeather } from './types';

export const DEFAULT_WEATHER_TURNS = 5;

export const WEATHER_SET_MESSAGES: Readonly<Record<BattleWeather, string>> = {
  sun: 'The sunlight turned harsh!',
  rain: 'It started to rain!',
  sandstorm: 'A sandstorm kicked up!',
  snow: 'It started to snow!',
};

export const WEATHER_END_MESSAGES: Readonly<Record<BattleWeather, string>> = {
  sun: 'The harsh sunlight faded.',
  rain: 'The rain stopped.',
  sandstorm: 'The sandstorm subsided.',
  snow: 'The snow stopped.',
};

/** Sandstorm damages every type except Rock, Ground, and Steel. */
export function weatherDamageImmune(
  weather: BattleWeather | null,
  types: readonly TypeId[],
): boolean {
  if (weather !== 'sandstorm') return true;
  return (
    types.includes('rock') ||
    types.includes('ground') ||
    types.includes('steel')
  );
}

export function weatherResidualDamage(
  weather: BattleWeather | null,
  types: readonly TypeId[],
  maxHp: number,
): number {
  if (weather !== 'sandstorm') return 0;
  if (weatherDamageImmune(weather, types)) return 0;
  return Math.max(1, Math.floor(maxHp / 16));
}

/** Gen IX harsh sunlight prevents freezing. */
export function weatherPreventsFreeze(weather: BattleWeather | null): boolean {
  return weather === 'sun';
}
