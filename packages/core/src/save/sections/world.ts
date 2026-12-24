import { z } from 'zod';
import {
  fieldAbilityIdSchema,
  poiIdSchema,
  subAreaIdSchema,
  timePhaseSchema,
  waypointIdSchema,
  zoneIdSchema,
} from '../../content/records/quests';

/** A map anchor (waypoint, object, spawn, service point); kebab-case id. */
export const locationAnchorIdSchema = z
  .string()
  .regex(/^[a-z][a-z0-9-]*$/, 'expected a kebab-case anchor id');

/**
 * Current location and the last healing point resolve through content ids
 * (#25). `null` means the journey has not entered the world yet: a new-game
 * save is starter-pending until the #73 handoff places the player.
 */
export const locationStateSchema = z.strictObject({
  zoneId: zoneIdSchema,
  subAreaId: subAreaIdSchema,
  anchorId: locationAnchorIdSchema,
});
export type LocationState = z.infer<typeof locationStateSchema>;

/** Map id -> revealed fog-of-war cells. Cell key format belongs to the map ticket. */
export const fogStateSchema = z.record(
  z.string().regex(/^[a-z][a-z0-9-]*$/),
  z.array(z.string().min(1)),
);
export type FogState = z.infer<typeof fogStateSchema>;

export const worldStateSchema = z.strictObject({
  discoveredWaypoints: z
    .array(waypointIdSchema)
    .refine((ids) => new Set(ids).size === ids.length, {
      message: 'A discovered waypoint may only be listed once.',
    }),
  discoveredPois: z
    .array(poiIdSchema)
    .refine((ids) => new Set(ids).size === ids.length, {
      message: 'A discovered point of interest may only be listed once.',
    }),
  fieldAbilities: z
    .array(fieldAbilityIdSchema)
    .refine((ids) => new Set(ids).size === ids.length, {
      message: 'A field ability may only be unlocked once.',
    }),
  fog: fogStateSchema,
});
export type WorldState = z.infer<typeof worldStateSchema>;

export const EMPTY_WORLD: WorldState = Object.freeze({
  discoveredWaypoints: [],
  discoveredPois: [],
  fieldAbilities: [],
  fog: {},
});

/**
 * In-game time: the phase and progress within the cycle. Weather is derived
 * from the zone's deterministic cycle and is never stored.
 */
export const timeStateSchema = z.strictObject({
  phase: timePhaseSchema,
  progress: z.number().min(0).max(1),
});
export type TimeState = z.infer<typeof timeStateSchema>;

export const NEW_GAME_TIME: TimeState = Object.freeze({
  phase: 'day',
  progress: 0,
});
