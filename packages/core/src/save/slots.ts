import { z } from 'zod';
import { countCaughtSpecies } from './validate';
import type { LocationState } from './sections';
import type { SaveSnapshotV1 } from './snapshot';

export const SAVE_SLOT_IDS = ['slot-1', 'slot-2', 'slot-3'] as const;
export type SaveSlotId = (typeof SAVE_SLOT_IDS)[number];
export const SAVE_SLOT_COUNT = SAVE_SLOT_IDS.length;
export const saveSlotIdSchema = z.enum(SAVE_SLOT_IDS);

export function isSaveSlotId(value: unknown): value is SaveSlotId {
  return (
    typeof value === 'string' &&
    (SAVE_SLOT_IDS as readonly string[]).includes(value)
  );
}

/**
 * Automatic slot labels (#25): player name, playtime, Pokédex count, current
 * location, last-saved time, and completion marks. There are no custom names.
 */
export interface SaveSlotSummary {
  readonly playerName: string;
  readonly playtimeSeconds: number;
  readonly caughtCount: number;
  readonly location: LocationState | null;
  readonly lastSavedAt: string;
  readonly completionMarks: readonly string[];
  readonly starterPending: boolean;
  readonly schemaVersion: number;
  readonly contentVersion: string;
}

export function summarizeSaveSnapshot(
  snapshot: SaveSnapshotV1,
): SaveSlotSummary {
  return {
    playerName: snapshot.player.name,
    playtimeSeconds: snapshot.playtimeSeconds,
    caughtCount: countCaughtSpecies(snapshot.dexRecords),
    location: snapshot.location,
    lastSavedAt: snapshot.lastSavedAt,
    completionMarks: [...snapshot.completion.marks],
    starterPending: snapshot.chosenStarter === null,
    schemaVersion: snapshot.schemaVersion,
    contentVersion: snapshot.contentVersion,
  };
}

/**
 * Slot state as the title list sees it. `recovery` means the active snapshot
 * is unusable but an older recovery snapshot is valid; `unrecoverable` means
 * no snapshot in the window is valid and the recovery screen must preserve
 * the raw data.
 */
export const SAVE_SLOT_STATES = [
  'empty',
  'available',
  'recovery',
  'unrecoverable',
] as const;
export type SaveSlotState = (typeof SAVE_SLOT_STATES)[number];

export interface SaveSlotStatus {
  readonly slotId: SaveSlotId;
  readonly state: SaveSlotState;
  /** The valid active (or newest valid recovery) label, when there is one. */
  readonly summary: SaveSlotSummary | null;
  readonly starterPending: boolean;
  /** Number of retained prior snapshots in the recovery window. */
  readonly recoveryCount: number;
}
