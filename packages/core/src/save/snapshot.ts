import { z } from 'zod';
import { contentHashSchema } from '../content/manifest';
import {
  computeSaveChecksum,
  saveChecksumSchema,
  stripSaveChecksum,
} from './checksum';
import { dexRecordSchema, uniqueSlotSchema } from './records';
import {
  bagStateSchema,
  boxesStateSchema,
  completionStateSchema,
  locationStateSchema,
  partyStateSchema,
  playerStateSchema,
  progressStateSchema,
  questStateSchema,
  rivalStarterSchema,
  saveFlagsSchema,
  chosenStarterSchema,
  starterRollSchema,
  timeStateSchema,
  worldStateSchema,
} from './sections';
import type { LocationState } from './sections';

/**
 * The first production save schema. It is the canonical full #25/#42/#48
 * snapshot, not a slice-only shape: every section later milestones fill is
 * present from version 1. Derived state (weather, dex counts, completion
 * predicates, battle forms) and device settings are never stored here.
 */
export const SAVE_SCHEMA_VERSION = 1 as const;
export type SaveSchemaVersion = typeof SAVE_SCHEMA_VERSION;

/**
 * The checksum excludes these fields. `checksum` itself is appended by the
 * builder below.
 */
export const saveSnapshotBodyV1Schema = z.strictObject({
  schemaVersion: z.literal(SAVE_SCHEMA_VERSION),
  contentVersion: contentHashSchema,
  player: playerStateSchema,
  bag: bagStateSchema,
  party: partyStateSchema,
  boxes: boxesStateSchema,
  dexRecords: z.array(dexRecordSchema),
  uniqueSlots: z.array(uniqueSlotSchema),
  quests: questStateSchema,
  flags: saveFlagsSchema,
  world: worldStateSchema,
  location: locationStateSchema.nullable(),
  lastHealingPoint: locationStateSchema.nullable(),
  time: timeStateSchema,
  starterRoll: starterRollSchema,
  chosenStarter: chosenStarterSchema.nullable(),
  rivalStarter: rivalStarterSchema.nullable(),
  progress: progressStateSchema,
  completion: completionStateSchema,
  playtimeSeconds: z.number().int().nonnegative(),
  lastSavedAt: z.iso.datetime(),
});
export type SaveSnapshotV1Body = z.infer<typeof saveSnapshotBodyV1Schema>;

export const saveSnapshotV1Schema = saveSnapshotBodyV1Schema.extend({
  checksum: saveChecksumSchema,
});
export type SaveSnapshotV1 = z.infer<typeof saveSnapshotV1Schema>;

export type SaveSnapshot = SaveSnapshotV1;

/** True when the starter choice has not been committed yet. */
export function isStarterPendingSave(snapshot: SaveSnapshotV1): boolean {
  return snapshot.chosenStarter === null;
}

/**
 * Refresh the user-facing last-saved time (and checksum) for a manual save or
 * an autosave commit. Gameplay state is otherwise untouched.
 */
export function touchSaveSnapshot(
  snapshot: SaveSnapshotV1,
  lastSavedAt: string,
): SaveSnapshotV1 {
  const body = saveSnapshotBodyV1Schema.parse({
    ...stripSaveChecksum(snapshot),
    lastSavedAt,
  });
  return { ...body, checksum: computeSaveChecksum(body) };
}

/**
 * Move the saved location without touching anything else. Movement and map
 * transitions use this so the in-memory snapshot always carries a matching
 * checksum; the next write persists it through the shared snapshot path.
 */
export function setSaveLocation(
  snapshot: SaveSnapshotV1,
  location: LocationState,
): SaveSnapshotV1 {
  const body = {
    ...stripSaveChecksum(snapshot),
    location,
  } as SaveSnapshotV1Body;
  return { ...body, checksum: computeSaveChecksum(body) };
}
