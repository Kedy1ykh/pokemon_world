import type { LocationState } from '../save/sections/world';
import { replaceSaveBody } from '../save/mutate';
import type { SaveSnapshotV1 } from '../save/snapshot';
import { calculateInstanceStats } from '../progression/stats';
import type { ProgressionContent } from '../progression/types';
import { advanceTimePhase } from './time';

/**
 * Restore every party Pokémon for free: full HP, no status, and full PP for
 * every known move. Boxes, money, items and experience are untouched.
 */
export function healPartySnapshot(
  snapshot: SaveSnapshotV1,
  content: ProgressionContent,
): SaveSnapshotV1 {
  const instances = snapshot.party.instances.map((instance) => {
    const maxHp = calculateInstanceStats(instance, content).maxHp;
    return {
      ...instance,
      currentHp: maxHp,
      status: 'none' as const,
      moves: instance.moves.map((slot) => ({
        ...slot,
        currentPp: content.moves[slot.moveId]?.pp ?? slot.currentPp,
      })),
    };
  });
  return replaceSaveBody(snapshot, {
    party: { ...snapshot.party, instances },
  });
}

/** Heal Party at a healing point: heals, records the point, keeps the phase. */
export function healPartyAtPoint(
  snapshot: SaveSnapshotV1,
  content: ProgressionContent,
  location: LocationState,
): SaveSnapshotV1 {
  return replaceSaveBody(healPartySnapshot(snapshot, content), {
    lastHealingPoint: location,
  });
}

/**
 * Rest at a healing point: heal fully, record the point, and advance exactly
 * one time phase. The caller refreshes respawns/rest rematches and autosaves.
 */
export interface RestOptions {
  /**
   * Content-declared rest-refreshed flags (ordinary trainer rematches). Rest
   * clears them; no other flag is ever reverted.
   */
  readonly refreshFlags?: readonly string[];
}

export function restAtHealingPoint(
  snapshot: SaveSnapshotV1,
  content: ProgressionContent,
  location: LocationState,
  options: RestOptions = {},
): { readonly snapshot: SaveSnapshotV1; readonly previousPhase: string } {
  const previousPhase = snapshot.time.phase;
  const healed = healPartyAtPoint(snapshot, content, location);
  const refresh = new Set(options.refreshFlags ?? []);
  const flags =
    refresh.size === 0
      ? healed.flags
      : healed.flags.filter((flag) => !refresh.has(flag));
  return {
    previousPhase,
    snapshot: replaceSaveBody(healed, {
      time: advanceTimePhase(healed.time),
      flags,
    }),
  };
}

export type WhiteoutResult =
  | { readonly ok: true; readonly snapshot: SaveSnapshotV1 }
  | { readonly ok: false; readonly reason: 'no-healing-point' };

/**
 * Loss returns the player to the last healing point, restores the party for
 * free, and loses no money or items (#25/#48). A whiteout is not a save point.
 */
export function whiteoutAtLastHealingPoint(
  snapshot: SaveSnapshotV1,
  content: ProgressionContent,
): WhiteoutResult {
  if (snapshot.lastHealingPoint === null) {
    return { ok: false, reason: 'no-healing-point' };
  }
  return {
    ok: true,
    snapshot: replaceSaveBody(healPartySnapshot(snapshot, content), {
      location: snapshot.lastHealingPoint,
    }),
  };
}
