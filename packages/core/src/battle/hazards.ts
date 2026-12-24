import type {
  BattleHazard,
  BattleSideId,
  BattleStatusId,
  HazardLayers,
} from './types';

export const HAZARD_MAX_LAYERS: Readonly<Record<BattleHazard, number>> = {
  'stealth-rock': 1,
  spikes: 3,
  'toxic-spikes': 2,
  'sticky-web': 1,
};

export const HAZARD_IDS: readonly BattleHazard[] = [
  'stealth-rock',
  'spikes',
  'toxic-spikes',
  'sticky-web',
];

export const HAZARD_LABELS: Readonly<Record<BattleHazard, string>> = {
  'stealth-rock': 'Stealth Rock',
  spikes: 'Spikes',
  'toxic-spikes': 'Toxic Spikes',
  'sticky-web': 'Sticky Web',
};

export function emptyHazards(): HazardLayers {
  return {
    'stealth-rock': 0,
    spikes: 0,
    'toxic-spikes': 0,
    'sticky-web': 0,
  };
}

export function hazardsAtMaximum(
  hazards: HazardLayers,
  hazard: BattleHazard,
): boolean {
  return hazards[hazard] >= HAZARD_MAX_LAYERS[hazard];
}

export function hazardTeamLabel(side: BattleSideId): string {
  return side === 'opponent' ? 'the opposing team' : 'your team';
}

export function hazardSetMessage(
  hazard: BattleHazard,
  side: BattleSideId,
): string {
  const team = hazardTeamLabel(side);
  if (hazard === 'stealth-rock') {
    return `Pointed stones float in the air around ${team}!`;
  }
  if (hazard === 'spikes') {
    return `Spikes were scattered on the ground all around ${team}!`;
  }
  if (hazard === 'toxic-spikes') {
    return `Poison spikes were scattered on the ground all around ${team}!`;
  }
  return `A sticky web has been laid out beneath ${team}'s feet!`;
}

export function hazardClearedMessage(
  hazard: BattleHazard,
  side: BattleSideId,
): string {
  return `${HAZARD_LABELS[hazard]} disappeared from around ${hazardTeamLabel(side)}!`;
}

export function stealthRockDamage(
  hazards: HazardLayers,
  maxHp: number,
  effectiveness: number,
): number {
  if (hazards['stealth-rock'] <= 0 || effectiveness <= 0) return 0;
  return Math.max(1, Math.floor((maxHp * effectiveness) / 8));
}

export function spikesDamage(hazards: HazardLayers, maxHp: number): number {
  const layers = hazards.spikes;
  if (layers <= 0) return 0;
  const divisor = layers === 1 ? 8 : layers === 2 ? 6 : 4;
  return Math.max(1, Math.floor(maxHp / divisor));
}

export function toxicSpikesStatus(
  hazards: HazardLayers,
): BattleStatusId | null {
  if (hazards['toxic-spikes'] <= 0) return null;
  return hazards['toxic-spikes'] >= 2 ? 'tox' : 'psn';
}

export function stickyWebSpeedDrop(hazards: HazardLayers): number {
  return hazards['sticky-web'] > 0 ? 1 : 0;
}
