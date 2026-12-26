import type {
  SaveSlotId,
  SaveSlotStatus,
} from '@pokeworld/core';
import type { AppState } from '../state/app-state';
import {
  buildStarterCandidateViews,
  type StarterCandidateView,
  type StarterCatalog,
} from '../starter/catalog';

/**
 * Pure title/new-game selectors. Overlays read these derived values instead
 * of reaching into snapshot internals, so later tickets can add views without
 * changing the stored state shape.
 */
export function selectSlots(state: AppState): readonly SaveSlotStatus[] {
  return state.slots;
}

export function selectSlot(
  state: AppState,
  slotId: SaveSlotId,
): SaveSlotStatus | undefined {
  return state.slots.find((slot) => slot.slotId === slotId);
}

export function selectIsStarterPending(state: AppState): boolean {
  return state.phase === 'starter-pending';
}

/** The six rolled candidates for the loaded save, or none outside selection. */
export function selectStarterCandidates(
  state: AppState,
  catalog: StarterCatalog,
): readonly StarterCandidateView[] {
  if (
    state.phase !== 'starter-pending' ||
    state.save === null ||
    state.save.chosenStarter !== null
  ) {
    return [];
  }
  return buildStarterCandidateViews(catalog, state.save.starterRoll);
}

/** The chosen starter's display name (nickname, else species name). */
export function selectChosenStarterName(
  state: AppState,
  catalog: StarterCatalog,
): string | null {
  const save = state.save;
  const chosen = save?.chosenStarter ?? null;
  if (save === null || chosen === null) return null;
  const instances = [
    ...save.party.instances,
    ...save.boxes.boxes.flatMap((box) => box.instances),
  ];
  const instance = instances.find((entry) => entry.id === chosen.instanceId);
  const speciesName =
    catalog.speciesById[chosen.speciesId]?.name ?? chosen.speciesId;
  return instance?.nickname ?? speciesName;
}

/** Where a pending import will be written, or null while choosing. */
export function selectImportTarget(state: AppState): SaveSlotId | null {
  return state.importState?.targetSlotId ?? null;
}

export function selectCanRetrySave(state: AppState): boolean {
  return state.pendingWrite !== null;
}
