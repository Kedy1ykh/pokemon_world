import type { SaveSnapshotV1 } from '@pokeworld/core';
import type { AutosaveTrigger } from '../autosave';
import type { SaveWriteResult } from '../ports';

/**
 * The narrow write surface gameplay orchestration uses. The app controller is
 * the only implementation in the running game, so the save service remains
 * the sole writer and every commit goes through the #71 autosave scheduler.
 */
export interface GameplaySaveHost {
  currentSnapshot(): SaveSnapshotV1 | null;
  /** Replace the in-memory snapshot without writing it yet. */
  applySnapshot(snapshot: SaveSnapshotV1): void;
  /** Trigger the accepted autosave and resolve after that write settles. */
  commitAutosave(trigger: AutosaveTrigger): Promise<SaveWriteResult>;
}

