import { z } from 'zod';

/** The accepted per-save player-pin limit. */
export const SAVE_PIN_LIMIT = 10 as const;

/** A player pin names one discovered world site (a waypoint or POI id). */
export const pinLocationIdSchema = z
  .string()
  .regex(/^[a-z][a-z0-9-]*$/, 'expected a kebab-case location id');

/**
 * Per-save player pins: up to ten site ids, at most one pin per location and
 * no custom labels. Which sites count as discovered is a content-dependent
 * invariant checked at load (`validateSaveSnapshot`).
 */
export const pinsStateSchema = z
  .array(pinLocationIdSchema)
  .max(SAVE_PIN_LIMIT, {
    message: `A save can hold at most ${SAVE_PIN_LIMIT} pins.`,
  })
  .refine((ids) => new Set(ids).size === ids.length, {
    message: 'A location may only be pinned once.',
  });
export type PinsState = z.infer<typeof pinsStateSchema>;

export const EMPTY_PINS: Readonly<PinsState> = Object.freeze([]);
