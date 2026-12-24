import type { TypeId } from '../content';
import type { BattleStatusId } from './types';

export const BURN_DAMAGE_DIVISOR = 16;
export const POISON_DAMAGE_DIVISOR = 8;
export const TOXIC_BASE_DIVISOR = 16;
export const TOXIC_MAX_COUNTER = 15;
export const PARALYSIS_SKIP_CHANCE = 25;
export const FREEZE_THAW_CHANCE = 20;
export const SLEEP_MIN_TURNS = 1;
export const SLEEP_MAX_TURNS = 3;
export const REST_SLEEP_TURNS = 2;
export const CONFUSION_MIN_TURNS = 2;
export const CONFUSION_MAX_TURNS = 5;
export const CONFUSION_SELF_HIT_CHANCE = 33;
export const CONFUSION_POWER = 40;

const STATUS_LABELS: Readonly<Record<BattleStatusId, string>> = {
  brn: 'burn',
  par: 'paralysis',
  psn: 'poison',
  tox: 'bad poison',
  slp: 'sleep',
  frz: 'freeze',
};

export function statusLabel(status: BattleStatusId): string {
  return STATUS_LABELS[status];
}

export function statusAppliedMessage(
  name: string,
  status: BattleStatusId,
): string {
  switch (status) {
    case 'brn':
      return `${name} was burned!`;
    case 'par':
      return `${name} was paralyzed!`;
    case 'psn':
      return `${name} was poisoned!`;
    case 'tox':
      return `${name} was badly poisoned!`;
    case 'slp':
      return `${name} fell asleep!`;
    case 'frz':
      return `${name} was frozen solid!`;
  }
}

export function statusCuredMessage(
  name: string,
  status: BattleStatusId,
): string {
  if (status === 'slp') return `${name} woke up!`;
  if (status === 'frz') return `${name} thawed out!`;
  return `${name} was cured of its ${statusLabel(status)}!`;
}

/** Type-based immunities to major status conditions in Gen IX. */
export function statusBlockedByType(
  status: BattleStatusId,
  types: readonly TypeId[],
): boolean {
  if (status === 'brn') return types.includes('fire');
  if (status === 'psn' || status === 'tox') {
    return types.includes('poison') || types.includes('steel');
  }
  if (status === 'par') return types.includes('electric');
  if (status === 'frz') return types.includes('ice');
  return false;
}

export function statusResidualDamage(
  status: BattleStatusId,
  maxHp: number,
  toxicCounter: number,
): number {
  if (status === 'brn') {
    return Math.max(1, Math.floor(maxHp / BURN_DAMAGE_DIVISOR));
  }
  if (status === 'psn') {
    return Math.max(1, Math.floor(maxHp / POISON_DAMAGE_DIVISOR));
  }
  if (status === 'tox') {
    const counter = Math.min(TOXIC_MAX_COUNTER, Math.max(1, toxicCounter));
    return Math.max(1, Math.floor((maxHp * counter) / TOXIC_BASE_DIVISOR));
  }
  return 0;
}

export function nextToxicCounter(current: number): number {
  return Math.min(TOXIC_MAX_COUNTER, Math.max(1, current) + 1);
}

/** Sleep lasts 1-3 turns; `roll` is an integer in [0, 3). */
export function sleepTurnsFromRoll(roll: number): number {
  return SLEEP_MIN_TURNS + Math.max(0, Math.min(2, roll));
}

/** Confusion lasts 2-5 turns; `roll` is an integer in [0, 4). */
export function confusionTurnsFromRoll(roll: number): number {
  return CONFUSION_MIN_TURNS + Math.max(0, Math.min(3, roll));
}
