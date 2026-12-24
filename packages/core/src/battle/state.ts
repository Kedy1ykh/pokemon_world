import type { BattleContent } from './content';
import type {
  BattleSideId,
  BattleSideState,
  BattleState,
  Combatant,
} from './types';

export function cloneBattleState(state: BattleState): BattleState {
  return JSON.parse(JSON.stringify(state)) as BattleState;
}

export function otherSide(side: BattleSideId): BattleSideId {
  return side === 'player' ? 'opponent' : 'player';
}

export function getSideState(
  state: BattleState,
  side: BattleSideId,
): BattleSideState {
  return side === 'player' ? state.player : state.opponent;
}

export function getActiveCombatant(
  state: BattleState,
  side: BattleSideId,
): Combatant {
  const sideState = getSideState(state, side);
  const combatant = sideState.party[sideState.activeIndex];
  if (combatant === undefined) {
    throw new Error(`Battle side "${side}" has no active combatant.`);
  }
  return combatant;
}

export function isCombatantUsable(combatant: Combatant): boolean {
  return !combatant.fainted && combatant.hp > 0;
}

export function hasUsablePokemon(
  state: BattleState,
  side: BattleSideId,
): boolean {
  return getSideState(state, side).party.some(isCombatantUsable);
}

/** Non-active, non-fainted party slots in stable party order. */
export function usableBenchIndexes(
  state: BattleState,
  side: BattleSideId,
): number[] {
  const sideState = getSideState(state, side);
  const indexes: number[] = [];
  sideState.party.forEach((combatant, index) => {
    if (index === sideState.activeIndex) return;
    if (isCombatantUsable(combatant)) indexes.push(index);
  });
  return indexes;
}

export function nextUsableBenchIndex(
  state: BattleState,
  side: BattleSideId,
): number | null {
  return usableBenchIndexes(state, side)[0] ?? null;
}

export function combatantName(
  combatant: Combatant,
  content: BattleContent,
): string {
  if (combatant.nickname !== undefined && combatant.nickname.length > 0) {
    return combatant.nickname;
  }
  const species = content.species[combatant.speciesId];
  if (species !== undefined) return species.name;
  return combatant.formKey;
}
