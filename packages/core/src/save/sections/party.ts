import { z } from 'zod';
import { pokemonInstanceSchema } from '../records';

/** Six party slots; the order is meaningful and preserved. */
export const PARTY_LIMIT = 6 as const;

export const partyStateSchema = z.strictObject({
  instances: z.array(pokemonInstanceSchema).max(PARTY_LIMIT),
});
export type PartyState = z.infer<typeof partyStateSchema>;

/** Storage is unlimited numbered boxes; a box's instance order is meaningful. */
export const storageBoxSchema = z.strictObject({
  id: z.string().min(1),
  name: z.string().min(1),
  instances: z.array(pokemonInstanceSchema),
});
export type StorageBox = z.infer<typeof storageBoxSchema>;

export const boxesStateSchema = z.strictObject({
  boxes: z.array(storageBoxSchema),
});
export type BoxesState = z.infer<typeof boxesStateSchema>;

export const EMPTY_PARTY: PartyState = Object.freeze({ instances: [] });
export const EMPTY_BOXES: BoxesState = Object.freeze({ boxes: [] });
