import {
  consumeBall,
  markSpeciesSeen,
  type SaveSnapshotV1,
} from '@pokeworld/core';
import type { GameplaySaveHost } from './host';

export type CaptureMutationFailure =
  | 'no-active-save'
  | 'insufficient-items'
  | 'invalid-quantity';

export type CaptureMutationResult =
  | { readonly ok: true; readonly snapshot: SaveSnapshotV1 }
  | { readonly ok: false; readonly reason: CaptureMutationFailure };

/**
 * Apply one engine `ball-thrown` event to the working save. The engine never
 * mutates the Bag; a thrown ball is consumed even when the catch fails. This
 * does not write a save; the battle-end commit includes the consumed ball.
 */
export function consumeThrownBall(
  host: GameplaySaveHost,
  ballId: string,
): CaptureMutationResult {
  const snapshot = host.currentSnapshot();
  if (snapshot === null) return { ok: false, reason: 'no-active-save' };
  const result = consumeBall(snapshot, ballId);
  if (!result.ok) return { ok: false, reason: result.reason };
  host.applySnapshot(result.snapshot);
  return { ok: true, snapshot: result.snapshot };
}

/**
 * Record observed opponent species in the working save. A failed catch, a
 * unique retreat, and an ordinary sighting all leave the species seen.
 */
export function markObservedSpecies(
  host: GameplaySaveHost,
  speciesIds: readonly string[],
): CaptureMutationResult {
  const snapshot = host.currentSnapshot();
  if (snapshot === null) return { ok: false, reason: 'no-active-save' };
  let next = snapshot;
  for (const speciesId of speciesIds) {
    next = markSpeciesSeen(next, speciesId);
  }
  if (next !== snapshot) host.applySnapshot(next);
  return { ok: true, snapshot: next };
}

