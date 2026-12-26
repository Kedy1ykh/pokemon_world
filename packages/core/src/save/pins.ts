import type { SaveContentFacts } from './records';
import { SAVE_PIN_LIMIT } from './sections/pins';
import { replaceSaveBody } from './mutate';
import type { SaveSnapshot } from './snapshot';

export type SavePinEditFailureCode =
  | 'limit'
  | 'duplicate'
  | 'unknown-location'
  | 'undiscovered-location';

export type SavePinEditResult =
  | { readonly ok: true; readonly snapshot: SaveSnapshot }
  | { readonly ok: false; readonly code: SavePinEditFailureCode };

function isDiscovered(snapshot: SaveSnapshot, locationId: string): boolean {
  return (
    snapshot.world.discoveredWaypoints.includes(locationId) ||
    snapshot.world.discoveredPois.includes(locationId)
  );
}

/**
 * Place one pin on a known, discovered location. Duplicate pins, the 10-pin
 * limit, unknown content ids and undiscovered sites are refused.
 */
export function placeSavePin(
  snapshot: SaveSnapshot,
  locationId: string,
  facts: SaveContentFacts,
): SavePinEditResult {
  if (!facts.mapSiteIds.includes(locationId)) {
    return { ok: false, code: 'unknown-location' };
  }
  if (!isDiscovered(snapshot, locationId)) {
    return { ok: false, code: 'undiscovered-location' };
  }
  if (snapshot.pins.includes(locationId)) {
    return { ok: false, code: 'duplicate' };
  }
  if (snapshot.pins.length >= SAVE_PIN_LIMIT) {
    return { ok: false, code: 'limit' };
  }
  return {
    ok: true,
    snapshot: replaceSaveBody(snapshot, {
      pins: [...snapshot.pins, locationId],
    }),
  };
}

/** Remove one pin; removing a pin that is not present is a no-op. */
export function removeSavePin(
  snapshot: SaveSnapshot,
  locationId: string,
): SaveSnapshot {
  if (!snapshot.pins.includes(locationId)) return snapshot;
  return replaceSaveBody(snapshot, {
    pins: snapshot.pins.filter((pin) => pin !== locationId),
  });
}
