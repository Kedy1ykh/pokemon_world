import {
  TIME_PHASES,
  type TimePhase,
  type ZoneRecord,
} from '../content/records/encounters';
import type { TimeState } from '../save/sections/world';

/** The accepted phase order: dawn, day, dusk, night, then dawn again. */
export function nextTimePhase(phase: TimePhase): TimePhase {
  const index = TIME_PHASES.indexOf(phase);
  return TIME_PHASES[(index + 1) % TIME_PHASES.length]!;
}

/**
 * Rest advances exactly one time phase and starts that phase's progress at
 * zero. There is no real-time clock and no random weather in the slice.
 */
export function advanceTimePhase(time: TimeState): TimeState {
  return { phase: nextTimePhase(time.phase), progress: 0 };
}

/**
 * The zone's deterministic weather for a time phase. This is the single
 * weather rule: derived from content and saved time, never stored or rolled.
 */
export function zoneWeatherForPhase(
  zone: Pick<ZoneRecord, 'weatherCycle'>,
  phase: TimePhase,
): string {
  return zone.weatherCycle[phase];
}
