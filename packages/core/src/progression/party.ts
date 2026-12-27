import type { PokemonInstance } from '../save/records';

/**
 * The active lead is the first non-fainted party member in party order: the
 * Pokémon a battle sends out first and the one the overworld shows as the
 * follower. It is always derived from the party, never stored on its own.
 */
export function activeLeadIndex(
  instances: readonly PokemonInstance[],
): number {
  return instances.findIndex((instance) => instance.currentHp > 0);
}

export function activeLeadInstance(
  instances: readonly PokemonInstance[],
): PokemonInstance | null {
  const index = activeLeadIndex(instances);
  return index < 0 ? null : instances[index] ?? null;
}
