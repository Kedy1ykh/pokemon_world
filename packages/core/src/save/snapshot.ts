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
  pinsStateSchema,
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
 * The current production save schema. Version 2 adds the per-save player
 * pins section to the canonical full #25/#42/#48 snapshot. Derived state
 * (weather, dex counts, completion predicates, battle forms) and device
 * settings are never stored here.
 */
export const SAVE_SCHEMA_VERSION = 2 as const;
export type SaveSchemaVersion = typeof SAVE_SCHEMA_VERSION;

/**
 * The checksum excludes these fields. `checksum` itself is appended by the
 * builder below.
 */
const saveSnapshotCommonShape = {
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
};

/**
 * The immutable schema-version-1 fixture shape. Version 1 has no pins
 * section; it is kept so old saves and fixtures can be validated and
 * migrated through the pure chain.
 */
export const saveSnapshotBodyV1Schema = z.strictObject({
  schemaVersion: z.literal(1),
  ...saveSnapshotCommonShape,
});
export type SaveSnapshotV1Body = z.infer<typeof saveSnapshotBodyV1Schema>;

export const saveSnapshotV1Schema = saveSnapshotBodyV1Schema.extend({
  checksum: saveChecksumSchema,
});
export type SaveSnapshotV1 = z.infer<typeof saveSnapshotV1Schema>;

/** The current schema. Version 2 is version 1 plus the pins section. */
export const saveSnapshotBodyV2Schema = z.strictObject({
  schemaVersion: z.literal(SAVE_SCHEMA_VERSION),
  ...saveSnapshotCommonShape,
  pins: pinsStateSchema,
});
export type SaveSnapshotV2Body = z.infer<typeof saveSnapshotBodyV2Schema>;

export const saveSnapshotV2Schema = saveSnapshotBodyV2Schema.extend({
  checksum: saveChecksumSchema,
});
export type SaveSnapshotV2 = z.infer<typeof saveSnapshotV2Schema>;

/** The canonical current save snapshot. */
export type SaveSnapshot = SaveSnapshotV2;

/** True when the starter choice has not been committed yet. */
export function isStarterPendingSave(snapshot: SaveSnapshot): boolean {
  return snapshot.chosenStarter === null;
}

/**
 * Refresh the user-facing last-saved time (and checksum) for a manual save or
 * an autosave commit. Gameplay state is otherwise untouched.
 */
export function touchSaveSnapshot(
  snapshot: SaveSnapshot,
  lastSavedAt: string,
): SaveSnapshot {
  const body = saveSnapshotBodyV2Schema.parse({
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
  snapshot: SaveSnapshot,
  location: LocationState,
): SaveSnapshot {
  const body = saveSnapshotBodyV2Schema.parse({
    ...stripSaveChecksum(snapshot),
    location,
  });
  return { ...body, checksum: computeSaveChecksum(body) };
}
